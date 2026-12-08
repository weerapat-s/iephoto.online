<?php
/**
 * ตัวช่วยของปลายทาง API ที่ดึงข้อมูลจากต้นทางแล้วจำผลไว้ในโฟลเดอร์ cache/
 *
 *   apiFetch($urls)                       ดึงหลาย URL พร้อมกัน (https เท่านั้น ไม่ตาม redirect) — คืนเฉพาะที่ตอบ 200
 *   apiCached($file, $ttl, $load, $msg)   ตอบจากไฟล์ที่จำไว้ถ้ายังไม่เกิน $ttl วินาที ไม่งั้นเรียก $load() (คืน array หรือ null)
 *                                         ดึงไม่สำเร็จ = ตอบผลเดิมพร้อม stale: true · มีคำขออื่นกำลังดึงอยู่ = ตอบผลเดิมไม่รอ
 *   apiSwr($file, $ttl, $load, $msg, $seed)  เหมือน apiCached แต่เมื่อผลเดิมหมดอายุ จะตอบผลเดิมให้ผู้ใช้ก่อน แล้วจึงดึงใหม่หลังปิดคำตอบ
 *                                         (สำหรับต้นทางที่ช้าหรือต้องดึงหลายรอบ) · $seed = ไฟล์ตั้งต้นที่มากับโค้ด ใช้เมื่อยังไม่เคยดึงสำเร็จ
 */
const API_UA = 'WaterWatch69/1.0 (server-side cache; one request per refresh window)';

function apiFetch(array $urls, int $timeout = 25, array $headers = []): array {
    $mh = curl_multi_init(); $handles = [];
    foreach ($urls as $key => $url) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => API_UA, CURLOPT_HTTPHEADER => $headers]);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }
    do { $state = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $state === CURLM_OK);
    $out = [];
    foreach ($handles as $key => $ch) {
        $body = curl_multi_getcontent($ch);
        if ((int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && is_string($body) && $body !== '') $out[$key] = $body;
        curl_multi_remove_handle($mh, $ch);
    }
    curl_multi_close($mh);
    return $out;
}

function apiRespond(string $file, int $ttl, bool $stale): void {
    $body = (string) @file_get_contents($file);
    if ($body === '' || $body[0] !== '{') return;
    if ($stale) $body = '{"stale":true,' . substr($body, 1);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=' . ($stale ? 30 : max(10, min(600, $ttl - (time() - filemtime($file))))));
    if (function_exists('gzencode') && !ini_get('zlib.output_compression') && str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip')) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        $body = gzencode($body, 6);
    }
    echo $body;
    exit;
}

function apiFail(int $status, string $message): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => $message], JSON_UNESCAPED_UNICODE);
    exit;
}

function apiCached(string $file, int $ttl, callable $load, string $errorMessage): void {
    if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
    if (is_file($file) && time() - filemtime($file) < $ttl) apiRespond($file, $ttl, false);
    $lock = fopen($file . '.lock', 'c');
    if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
        if (is_file($file)) apiRespond($file, $ttl, false);
        flock($lock, LOCK_EX);
        if (is_file($file) && time() - filemtime($file) < $ttl) apiRespond($file, $ttl, false);
    }
    @set_time_limit(90);
    $data = $load();
    if (!is_array($data)) {
        // ต้นทางล่ม: ใช้ผลเดิมต่อ และลองใหม่ในอีกไม่เกิน 5 นาที (ไม่ยิงต้นทางทุกคำขอ)
        if (is_file($file)) { @touch($file, time() - $ttl + min(300, max(30, (int) ($ttl / 3)))); apiRespond($file, $ttl, true); }
        apiFail(502, $errorMessage);
    }
    $data = ['fetchedAt' => date('c')] + $data;
    @file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    apiRespond($file, $ttl, false);
}

/** ส่งไฟล์ที่จำไว้ให้ผู้ใช้แล้วปิดคำตอบ โดยสคริปต์ยังทำงานต่อได้ (ไม่ exit) */
function apiSendAndContinue(string $file): bool {
    $body = (string) @file_get_contents($file);
    if ($body === '' || $body[0] !== '{') return false;
    ignore_user_abort(true);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=60');
    if (function_exists('gzencode') && !ini_get('zlib.output_compression') && str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip')) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        $body = gzencode($body, 6);
    }
    header('Content-Length: ' . strlen($body));
    header('Connection: close');
    echo $body;
    while (ob_get_level() > 0) @ob_end_flush();
    flush();
    if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
    elseif (function_exists('litespeed_finish_request')) litespeed_finish_request();
    return true;
}

function apiSwr(string $file, int $ttl, callable $load, string $errorMessage, ?string $seed = null): void {
    if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
    // ยังไม่เคยดึงสำเร็จ: เริ่มจากไฟล์ตั้งต้น โดยถือว่าเก่าเท่าวันที่สร้างไฟล์นั้น (หมดอายุแล้วจะถูกดึงใหม่เอง)
    if (!is_file($file) && $seed !== null && is_file($seed) && @copy($seed, $file)) @touch($file, filemtime($seed));
    if (!is_file($file)) { apiCached($file, $ttl, $load, $errorMessage); return; }
    if (time() - filemtime($file) < $ttl) apiRespond($file, $ttl, false);
    $lock = fopen($file . '.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) apiRespond($file, $ttl, false);   // มีคำขออื่นกำลังดึงอยู่
    if (!apiSendAndContinue($file)) { apiCached($file, $ttl, $load, $errorMessage); return; }
    @set_time_limit(170);
    $data = $load();
    if (is_array($data)) {
        $data = ['fetchedAt' => date('c')] + $data;
        @file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    } else {
        @touch($file, time() - $ttl + min(1800, max(60, (int) ($ttl / 6))));   // ต้นทางล่ม: ใช้ผลเดิมต่อ แล้วลองใหม่ภายหลัง
    }
    exit;
}
