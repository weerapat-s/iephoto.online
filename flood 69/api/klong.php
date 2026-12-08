<?php
/**
 * แผนผังคลองของสำนักการระบายน้ำ กรุงเทพมหานคร (weather.bangkok.go.th/KlongMap) — ต้นทางทางการของระดับน้ำคลอง กทม.
 *
 *   ?src=stations   จุดวัด ~200 จุด: ระดับน้ำด้านใน/ด้านนอก เกณฑ์เฝ้าระวัง/วิกฤต ตลิ่ง จำนวนเครื่องสูบน้ำและประตูระบายน้ำ
 *                   + flows: อัตราการไหลในคลอง (ลบ.ม./วินาที ความเร็ว ระดับน้ำ) · pumps: สถานะเครื่องสูบของสถานีสูบน้ำที่รายงาน
 *                   + tide: น้ำขึ้น–ลงของแม่น้ำเจ้าพระยาวันนี้ — แคช 2 นาที
 *
 * ใช้เติมข้อมูลที่ชั้น "ระดับน้ำคลอง กทม." (POPNIX Flood) ไม่มี: เครื่องสูบ ประตูน้ำ ระดับน้ำด้านนอกประตู อัตราการไหล
 * และเป็นทางสำรองเมื่อ POPNIX Flood ดึงไม่ได้ · ระดับน้ำหน่วยเมตร (ม.รทก.) · -99 ของต้นทาง = ไม่มีค่า (ส่งเป็น null) · เวลาเป็น ISO 8601
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Bangkok');

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);
$file = "$cacheDir/bma_klong.json";
$ttl = 120;

if (($_GET['src'] ?? 'stations') !== 'stations') {
    http_response_code(400);
    echo json_encode(['error' => 'ระบุ src=stations'], JSON_UNESCAPED_UNICODE);
    exit;
}
function klongRespond(string $file, int $ttl, bool $stale): void {
    $body = (string) @file_get_contents($file);
    if ($body === '' || $body[0] !== '{') return;
    if ($stale) $body = '{"stale":true,' . substr($body, 1);
    header('Cache-Control: public, max-age=' . ($stale ? 20 : max(10, $ttl - (time() - filemtime($file)))));
    if (function_exists('gzencode') && !ini_get('zlib.output_compression') && str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip')) {
        header('Content-Encoding: gzip'); header('Vary: Accept-Encoding');
        $body = gzencode($body, 6);
    }
    echo $body;
    exit;
}
if (is_file($file) && time() - filemtime($file) < $ttl) klongRespond($file, $ttl, false);
$lock = fopen($file . '.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
    if (is_file($file)) klongRespond($file, $ttl, false);
    flock($lock, LOCK_EX);
    if (is_file($file) && time() - filemtime($file) < $ttl) klongRespond($file, $ttl, false);
}

$ch = curl_init('https://weather.bangkok.go.th/Klongmap/GetDataForUpdate');
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false, CURLOPT_ENCODING => '',
    CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => 'WaterWatch69/1.0 (server-side cache; one request per refresh window)', CURLOPT_HTTPHEADER => ['Accept: application/json']]);
$body = curl_exec($ch);
$ok = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && is_string($body);
unset($ch);
$json = $ok ? json_decode($body, true) : null;
unset($body);
if (!is_array($json) || !is_array($json['waterStation'] ?? null)) {
    if (is_file($file)) { @touch($file, time() - $ttl + 30); klongRespond($file, $ttl, true); }
    http_response_code(502);
    echo json_encode(['error' => 'ดึงข้อมูลแผนผังคลองของ กทม. ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
    exit;
}

/** "/Date(1790881800000)/" → ISO 8601 */
$when = fn($v) => is_string($v) && preg_match('/\/Date\((\d{10,13})\)\//', $v, $m) ? date('c', (int) round($m[1] / 1000)) : null;
$val = fn($v, int $dp = 2) => is_numeric($v) && $v > -90 ? round((float) $v, $dp) : null;
$inBkk = fn($lat, $lng) => is_numeric($lat) && is_numeric($lng) && $lat > 13.4 && $lat < 14.2 && $lng > 100.2 && $lng < 101.0;

$stations = []; $flows = []; $pumps = []; $seenFlow = []; $seenPump = [];
foreach ($json['waterStation'] as $w) {
    $info = $w['water_station_info'] ?? null; $last = $w['water_level_last'] ?? null;
    if (is_array($info) && $inBkk($info['latitude'] ?? null, $info['longitude'] ?? null) && !isset($stations[(int) $info['water_id']])) {
        $stations[(int) $info['water_id']] = [
            'id' => (int) $info['water_id'], 'code' => (string) ($info['water_code'] ?? ''), 'name' => (string) ($info['water_shortname'] ?? $info['water_name'] ?? ''),
            'fullName' => (string) ($info['water_name'] ?? ''), 'river' => (string) ($info['river_name'] ?? ''),
            'lat' => round((float) $info['latitude'], 5), 'lng' => round((float) $info['longitude'], 5),
            'pumps' => (int) ($info['pump_count'] ?? 0), 'gates' => (int) ($info['water_gate_count'] ?? 0),
            'warn' => $val($info['warning'] ?? null), 'crit' => $val($info['critical'] ?? null), 'bed' => $val($info['bed_bank'] ?? null),
            'bank' => $val(min(array_filter([$info['left_bank'] ?? null, $info['right_bank'] ?? null], 'is_numeric') ?: [null])),
            'wl' => $val($last['wl_in'] ?? null), 'wlOut' => $val($last['wl_out01'] ?? null), 'warnOut' => $val($info['warning_out01'] ?? null), 'critOut' => $val($info['critical_out01'] ?? null),
            'maxDay' => $val($last['max_in_day'] ?? null), 'maxYesterday' => $val($last['max_in_yesterday'] ?? null), 't' => $when($last['site_timestamp'] ?? null),
        ];
    }
    $fi = $w['flow_station_info'] ?? null; $fl = $w['flow_level_last'] ?? null;
    if (is_array($fi) && is_array($fl) && $inBkk($fi['latitude'] ?? null, $fi['longitude'] ?? null) && !isset($seenFlow[$fi['flow_id']])) {
        $seenFlow[$fi['flow_id']] = true;
        $flows[] = ['id' => (int) $fi['flow_id'], 'name' => (string) ($fi['flow_name'] ?? ''), 'short' => (string) ($fi['flow_shortname'] ?? ''),
            'lat' => round((float) $fi['latitude'], 5), 'lng' => round((float) $fi['longitude'], 5),
            // ค่าลบ = น้ำไหลย้อนทิศอ้างอิงของจุดวัด
            'flow' => $val($fl['flow'] ?? null), 'velocity' => $val($fl['mean_velocity'] ?? null), 'wl' => $val($fl['wl'] ?? null), 't' => $when($fl['site_timestamp'] ?? null)];
    }
    $ps = $w['pumpstation_last'] ?? null;
    if (is_array($ps) && $inBkk($ps['latitude'] ?? null, $ps['longitude'] ?? null) && !isset($seenPump[$ps['pumpStation_id']])) {
        $seenPump[$ps['pumpStation_id']] = true;
        $running = 0; $known = 0;
        for ($i = 1; $i <= 12; $i++) { $st = $ps["pump_status$i"] ?? null; if ($st !== null) { $known++; if ((int) $st === 1) $running++; } }
        $pumps[] = ['id' => (int) $ps['pumpStation_id'], 'name' => (string) ($ps['pumpStation_name'] ?? ''), 'district' => (string) ($ps['district_name'] ?? ''),
            'lat' => round((float) $ps['latitude'], 5), 'lng' => round((float) $ps['longitude'], 5),
            'pumps' => (int) ($ps['pump_count'] ?? $known), 'running' => $running, 't' => $when($ps['site_timestamp_last'] ?? null)];
    }
}
$tide = $json['dailyheightwater'] ?? [];
$out = [
    'fetchedAt' => date('c'), 'count' => count($stations),
    'withPumps' => count(array_filter($stations, fn($s) => $s['pumps'] > 0)), 'withGates' => count(array_filter($stations, fn($s) => $s['gates'] > 0)),
    'stations' => array_values($stations), 'flows' => $flows, 'pumps' => $pumps,
    'tide' => $tide ? ['high' => $val($tide['hight_water'] ?? null), 'highAt' => $when($tide['daily_time'] ?? null), 'low' => $val($tide['low_water'] ?? null), 'lowAt' => $when($tide['daily_time_low'] ?? null),
        'highNight' => $val($tide['hight_water_pm'] ?? null), 'highNightAt' => $when($tide['night_time'] ?? null)] : null,
    'credit' => 'สำนักการระบายน้ำ กรุงเทพมหานคร (แผนผังคลอง weather.bangkok.go.th/KlongMap)', 'creditUrl' => 'https://weather.bangkok.go.th/KlongMap',
];
@file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
klongRespond($file, $ttl, false);
