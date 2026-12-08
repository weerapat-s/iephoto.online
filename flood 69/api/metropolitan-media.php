<?php
@ini_set('display_errors', '0');
require_once __DIR__.'/../includes/cctv-sources.php';
$cameraId = $_GET['id'] ?? '';
if (!is_string($cameraId)) { http_response_code(400); exit; }
if (!is_dir(__DIR__.'/../cache')) @mkdir(__DIR__.'/../cache',0755,true);
$provider = explode('-', $cameraId)[0];
if (!in_array($provider, METRO_MEDIA_PROVIDERS, true)) { http_response_code(404); exit; }
$camera = null;
foreach (metroDirectory($provider)['cameras'] as $candidate) {
    if ($candidate['id'] === $cameraId) { $camera = $candidate; break; }
}
if (!$camera) { http_response_code(404); exit; }
$video = ($_GET['mode'] ?? '') === 'video';
$url = $camera[$video ? 'videoUrl' : 'snapshotUrl'] ?? '';
$host = parse_url($url, PHP_URL_HOST) ?: '';
$allowed = ['floodbangkok.bangkok.go.th','cctv.disaster.go.th','www.bmatraffic.com','hatyaicityclimate.org','egatwater.egat.co.th','www.thaiclouderp.com','cdp.rangsitcity.go.th','rtc-bkk-bma-ba-2-164.larry-cctv.com','rtc-bkk-bma-ba-2-165.larry-cctv.com','rtc-bkk-bma-bk-1-11.larry-cctv.com','rtc-bkk-bma-bk-1-12.larry-cctv.com','rtc-bkk-bma-ct-1-13.larry-cctv.com','rtc-bkk-bma-ct-1-14.larry-cctv.com','rtc-bkk-bma-hk-1-11.larry-cctv.com','rtc-bkk-bma-hk-1-12.larry-cctv.com','rtc-bkk-bma-kl-1-11.larry-cctv.com','rtc-bkk-bma-kl-1-12.larry-cctv.com','rtc-bkk-bma-rn-1-11.larry-cctv.com','rtc-bkk-bma-rn-1-12.larry-cctv.com','rtc.multiinno.com'];
// กล้องจากทะเบียนคลังข้อมูลน้ำแห่งชาติอยู่บนเครื่องของหลายหน่วยงาน (ไม่มีรายชื่อตายตัว) — รับเฉพาะเครื่องที่อยู่บนอินเทอร์เน็ตสาธารณะ
// และผูกการเชื่อมต่อกับ IP ที่ตรวจแล้ว (ชื่อเครื่องเปลี่ยนไปชี้ที่อื่นระหว่างทางไม่ได้)
$pin = null;
if ($provider === 'thaiwater') {
    $pin = !$video ? metroPublicTarget($url) : null;
    if (!$pin) { http_response_code(422); exit; }
} elseif (!$url || !in_array($host, $allowed, true) || ($video && $provider === 'bmatraffic')) { http_response_code(422); exit; }
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if (!$video) {
    $cache = __DIR__.'/../cache/metro_snap_'.preg_replace('/[^a-z0-9-]/i','',$cameraId).'.jpg';
    $serve = function ($stale) use ($cache, $provider) {
        header('Content-Type: image/jpeg');
        header('X-Snapshot-Time-Kind: '.($provider === 'rangsit' ? 'capture' : 'retrieved'));
        header('X-Snapshot-Stale: '.($stale ? 'true' : 'false'));
        header('X-Snapshot-At: '.gmdate('c',filemtime($cache)));
        readfile($cache); exit;
    };
    $force = ($_GET['refresh'] ?? '') === 'true';
    if (is_file($cache) && time()-filemtime($cache)<15 && !$force) $serve(false);
    // กล้องที่เพิ่งดึงไม่สำเร็จ: ไม่ยิงต้นทางซ้ำภายใน 45 วินาที (ผู้ใช้กด "ลองใหม่" = refresh=true ข้ามได้)
    $failMark = $cache.'.fail';
    if (!$force && is_file($failMark) && time()-filemtime($failMark)<45) {
        if (is_file($cache)) $serve(true);
        http_response_code(503);header('Content-Type: application/json; charset=utf-8');header('Retry-After: 45');
        echo json_encode(['error'=>'ต้นทางไม่ส่งภาพเมื่อสักครู่ ลองใหม่อีกครั้งภายหลัง'],JSON_UNESCAPED_UNICODE);exit;
    }
    // proxy ของ Flood Bangkok ดึงเฟรมจากกล้องภายใน กทม. ใช้ ~8–10 วินาที และหมดเวลาเอง (504) บ่อย จึงลองซ้ำหนึ่งครั้ง
    $attempts = $provider === 'floodbangkok' ? 2 : 1;
    $status = 0; $bytes = false; $snapshotAt = null;
    // กล้องจราจร กทม. ต้องขอภาพผ่านเซสชันของระบบต้นทาง (ดู metroBmaTrafficFrame)
    if ($provider === 'bmatraffic') { $bytes = metroBmaTrafficFrame((int) substr($cameraId, 11)); $status = $bytes !== null ? 200 : 502; $attempts = 0; }
    for ($try = 0; $try < $attempts; $try++) {
        $ch=curl_init($url.(str_contains($url,'?')?'&':'?').'timestamp='.round(microtime(true)*1000));
        if ($pin) curl_setopt_array($ch,[CURLOPT_RESOLVE=>[$pin[0].':'.$pin[1].':'.$pin[2]],CURLOPT_PROTOCOLS=>CURLPROTO_HTTP|CURLPROTO_HTTPS,
            // ภาพกล้องไม่ควรเกิน 6 MB — เกินนั้นหยุดรับ
            CURLOPT_NOPROGRESS=>false,CURLOPT_PROGRESSFUNCTION=>fn($c,$total,$now)=>$now>6*1024*1024 ? 1 : 0]);
        curl_setopt_array($ch,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_TIMEOUT=>13,CURLOPT_CONNECTTIMEOUT=>4,
            CURLOPT_USERAGENT=>'Mozilla/5.0 WaterWatch',CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,
            CURLOPT_HEADERFUNCTION=>function($curl,$line) use (&$snapshotAt) {
                if (stripos($line,'x-snapshot-at:')===0) $snapshotAt=trim(substr($line,14)); return strlen($line);
            }]);
        $bytes=curl_exec($ch);$status=curl_getinfo($ch,CURLINFO_HTTP_CODE);unset($ch);
        if ($status===200 || connection_aborted()) break;
    }
    // ภาพเต็มขนาดจากกล้องบางแหล่งหนักเกิน 1 MB (หาดใหญ่) — ย่อเหลือกว้างไม่เกิน 1280 px ก่อนเก็บ (แผงกล้องโหลดภาพใหม่ทุก 30 วินาที)
    if ($status===200 && is_string($bytes) && strlen($bytes)>350000 && function_exists('imagecreatefromstring') && ($size=@getimagesizefromstring($bytes)) && $size[0]>1280 && $size[0]*$size[1]<=40000000) {
        $im=@imagecreatefromstring($bytes);
        if ($im) {
            $small=imagescale($im,1280,-1,IMG_BILINEAR_FIXED);
            if ($small) { ob_start(); imagejpeg($small,null,80); $out=ob_get_clean(); if (is_string($out) && strlen($out)>1000) $bytes=$out; }
        }
        unset($im,$small);
    }
    if ($status===200 && is_string($bytes) && @getimagesizefromstring($bytes)!==false) {
        @unlink($failMark);
        if (file_put_contents($cache,$bytes,LOCK_EX) === false) {
            header('Content-Type: image/jpeg');
            header('X-Snapshot-Stale: false');
            header('X-Snapshot-Time-Kind: retrieved');
            header('X-Snapshot-At: '.gmdate('c'));
            echo $bytes; exit;
        }
        $at=$snapshotAt ? strtotime($snapshotAt) : time();
        if ($at !== false && $at<=time()) touch($cache,$at);
        $serve(time()-filemtime($cache)>60);
    }
    @touch($failMark);
    if (is_file($cache)) $serve(true);
    http_response_code(503);header('Content-Type: application/json; charset=utf-8');header('Retry-After: 45');
    echo json_encode(['error'=>'ภาพกล้องไม่พร้อมใช้งาน เปิดระบบต้นทางเพื่อตรวจสอบ'],JSON_UNESCAPED_UNICODE);exit;
}
// BMA public fMP4 stream. Flush bounded requests and stop immediately when the viewer closes.
@ini_set('zlib.output_compression','Off');
while (ob_get_level()>0) ob_end_clean();
$ready=false;
$ch=curl_init($url);
curl_setopt_array($ch,[CURLOPT_FOLLOWLOCATION=>false,CURLOPT_TIMEOUT=>120,CURLOPT_CONNECTTIMEOUT=>5,
    CURLOPT_USERAGENT=>'Mozilla/5.0 WaterWatch',CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,
    CURLOPT_HEADERFUNCTION=>function($curl,$line) use (&$ready) {
        if (stripos($line,'Content-Type:')===0) {
            $type=trim(substr($line,13)); $ready=stripos($type,'video/')===0;
            if ($ready) header('Content-Type: '.$type);
        } return strlen($line);
    },CURLOPT_WRITEFUNCTION=>function($curl,$bytes) use (&$ready) {
        if (!$ready || connection_aborted()) return 0;
        echo $bytes;flush();return strlen($bytes);
    }]);
curl_exec($ch);unset($ch);
if (!$ready) { http_response_code(503);header('Content-Type: application/json');echo '{"error":"Camera stream unavailable"}'; }
