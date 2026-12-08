<?php
/**
 * ข้อมูลเปิดของ POPNIX Flood (https://flood.pop.in.th/api/) — ระดับน้ำคลอง น้ำท่วมถนน แม่น้ำ และฝนของกรุงเทพฯ
 *
 * เงื่อนไขของต้นทาง: ใช้ได้ฟรีโดยให้เครดิต · ไม่ใช่ประกาศทางการ · จำกัด 30 ครั้ง/นาที/IP ·
 * เว็บที่มีผู้ใช้มากให้ดึงที่เซิร์ฟเวอร์แล้วแคช — ไฟล์นี้จึงเรียกต้นทางไม่เกินรอบละครั้งต่อปลายทาง แล้วให้ทุกคนใช้ผลเดียวกัน
 *
 *   ?src=canals          ระดับน้ำคลอง ~200 จุดวัด เทียบเกณฑ์ แนวโน้ม กราฟ 6 ชม. และน้ำขึ้นลงวันนี้ — แคช 60 วิ
 *   ?src=roads           ความลึกน้ำบนถนน/อุโมงค์ ~247 จุดวัด — แคช 60 วิ
 *   ?src=rain            ฝนสะสม 1/3/24 ชม. ~168 สถานี (กทม. สสน. อต. ทน.) — แคช 120 วิ
 *   ?src=river           แม่น้ำเจ้าพระยา นครสวรรค์ → กรุงเทพฯ อัตราการไหล และการระบายท้ายเขื่อนเจ้าพระยา — แคช 120 วิ
 *   ?src=reports         รายงานน้ำท่วมจากผู้ใช้ (รวมเป็นช่องพื้นที่ ยังไม่ได้ตรวจสอบ) — แคช 60 วิ
 *   ?src=history&id=125&h=24|72|168   ระดับน้ำย้อนหลังของจุดวัดคลองหนึ่งจุด — แคช 5 นาที
 *
 * เวลาในผลลัพธ์เป็นเวลาไทย (UTC+7) รูปแบบ "YYYY-MM-DD HH:MM:SS" ตามต้นทาง · null = ไม่มีค่า (ไม่ใช่ 0)
 * ทุกผลลัพธ์เติม fetchedAt (ISO 8601) และ credit · ถ้ารอบล่าสุดดึงไม่สำเร็จจะตอบผลเดิมพร้อม stale: true
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');

const POPNIX_BASE = 'https://flood.pop.in.th';
const POPNIX_CREDIT = 'ข้อมูล: สำนักการระบายน้ำ กรุงเทพมหานคร ผ่าน POPNIX Flood (flood.pop.in.th)';

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);

$sources = [
    'canals'  => ['path' => '/api_overview.php', 'ttl' => 60,  'key' => 'stations'],
    'roads'   => ['path' => '/api_roads.php',    'ttl' => 60,  'key' => 'roads'],
    'rain'    => ['path' => '/api_rain.php',     'ttl' => 120, 'key' => 'stations', 'credit' => POPNIX_CREDIT . ' · ฝน: สถาบันสารสนเทศทรัพยากรน้ำ (สสน.)'],
    'river'   => ['path' => '/api_river.php',    'ttl' => 120, 'key' => 'stations', 'credit' => POPNIX_CREDIT . ' · แม่น้ำเจ้าพระยา: สถาบันสารสนเทศทรัพยากรน้ำ (สสน.)'],
    'reports' => ['path' => '/api_reports.php',  'ttl' => 60,  'key' => 'cells',    'credit' => 'รายงานจากผู้ใช้ POPNIX Flood (flood.pop.in.th) — ยังไม่ได้ตรวจสอบ'],
    'history' => ['path' => '/api_history.php',  'ttl' => 300, 'key' => 'points'],
];

$src = (string) ($_GET['src'] ?? '');
if (!isset($sources[$src])) {
    http_response_code(400);
    echo json_encode(['error' => 'ระบุ src=canals, roads, rain, river, reports หรือ history'], JSON_UNESCAPED_UNICODE);
    exit;
}
$conf = $sources[$src];
$query = '';
$file = "$cacheDir/popnix_$src.json";
if ($src === 'history') {
    $id = (int) ($_GET['id'] ?? 0);
    $hours = in_array((int) ($_GET['h'] ?? 24), [24, 72, 168], true) ? (int) $_GET['h'] : 24;
    if ($id < 1 || $id > 99999) {
        http_response_code(400);
        echo json_encode(['error' => 'ระบุ id ของจุดวัด (จาก src=canals)'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $query = "?id=$id&h=$hours";
    $file = "$cacheDir/popnix_history_{$id}_{$hours}.json";
}

/** ตอบจากไฟล์แคช (เติม stale เมื่อเกินอายุ) */
function respond(string $file, int $ttl, bool $stale): void {
    $data = json_decode((string) file_get_contents($file), true);
    if (!is_array($data)) return;
    if ($stale) $data['stale'] = true;
    $age = time() - filemtime($file);
    header('Cache-Control: public, max-age=' . ($stale ? 15 : max(5, min($ttl, $ttl - $age))));
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (is_file($file) && time() - filemtime($file) < $conf['ttl']) respond($file, $conf['ttl'], false);

// ให้คำขอเดียวไปดึงต้นทาง ที่เหลือใช้ผลเดิมไปก่อน (ไม่ให้หลายคำขอพร้อมกันกินโควตาของต้นทาง)
$lock = fopen($file . '.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
    if (is_file($file)) respond($file, $conf['ttl'], false);
    flock($lock, LOCK_EX);   // ยังไม่มีผลเดิมให้ตอบ — รอคำขอแรกดึงเสร็จ
    if (is_file($file) && time() - filemtime($file) < $conf['ttl']) respond($file, $conf['ttl'], false);
}

$ch = curl_init(POPNIX_BASE . $conf['path'] . $query);
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_ENCODING => '', CURLOPT_HTTPHEADER => ['Accept: application/json'],
    CURLOPT_USERAGENT => 'WaterWatch69/1.0 (server-side cache; one request per refresh window)',
]);
$body = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
unset($ch);
$json = $status === 200 && is_string($body) ? json_decode($body, true) : null;

if (!is_array($json) || !isset($json[$conf['key']]) || !is_array($json[$conf['key']])) {
    if (is_file($file)) {
        // ต้นทางเงียบ/จำกัดความถี่ — ตอบผลเดิม และเว้นช่วงก่อนลองใหม่ (ไม่ยิงซ้ำทุกคำขอ)
        @touch($file, time() - $conf['ttl'] + 20);
        respond($file, $conf['ttl'], true);
    }
    http_response_code(502);
    echo json_encode(['error' => 'ดึงข้อมูลจาก POPNIX Flood ไม่สำเร็จ' . ($status === 429 ? ' (ต้นทางจำกัดความถี่)' : '')], JSON_UNESCAPED_UNICODE);
    exit;
}

$json['fetchedAt'] = date('c');
$json['credit'] = $conf['credit'] ?? POPNIX_CREDIT;
$json['creditUrl'] = POPNIX_BASE;
@file_put_contents($file, json_encode($json, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
if ($src === 'history' && random_int(1, 40) === 1) {
    // ไฟล์กราฟย้อนหลังสร้างตามจุดวัดที่มีคนเปิด — ลบไฟล์ที่เก่ากว่า 1 วัน
    foreach (glob("$cacheDir/popnix_history_*.json") ?: [] as $old) {
        if (time() - filemtime($old) > 86400) @unlink($old);
    }
}
header('Cache-Control: public, max-age=' . $conf['ttl']);
echo json_encode($json, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
