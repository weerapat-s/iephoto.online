<?php
/**
 * จุดช่วยเหลือและการเดินทางช่วงน้ำท่วม — ศูนย์พักพิง ที่จอดรถ และเหตุบนถนน
 *
 *   ?src=shelters    สถานที่ที่ กทม. กำหนดไว้เป็นศูนย์พักพิงชั่วคราว ~260 แห่ง (โรงเรียน วัด ศูนย์กีฬา) พร้อมความจุและสิ่งอำนวยความสะดวก
 *                    จากแผนที่ความเสี่ยงกรุงเทพมหานคร (BKK Risk Map) — แคช 1 วัน
 *                    เป็นรายชื่อสถานที่ที่เตรียมไว้ ไม่ได้ยืนยันว่าแต่ละแห่งเปิดรับอยู่ขณะนี้ — โทรสอบถามก่อนเดินทาง
 *   ?src=parking     ที่ตั้งอาคาร/ลานจอดรถในกรุงเทพฯ ~590 แห่ง จากแผนที่ความเสี่ยงกรุงเทพมหานคร — แคช 7 วัน
 *                    เป็นที่ตั้งที่จอดรถทั่วไป ไม่ได้ยืนยันว่าเปิดให้จอดฟรีช่วงน้ำท่วม
 *   ?src=trafficcams ทะเบียนกล้องจราจรตามทางแยกของ กทม. ~590 ตัว (ชื่อแยก ทิศที่กล้องหัน พิกัด และลิงก์เปิดดูที่ระบบ BMA Traffic) — แคช 7 วัน
 *                    ระบบนี้ไม่ดึงภาพจากกล้องชุดนี้ — ผู้ใช้เปิดดูที่เว็บของ กทม. โดยตรง
 *   ?src=incidents   เหตุบนถนนที่ยังไม่สิ้นสุด: น้ำท่วม อุบัติเหตุ ปิดถนน เบี่ยงจราจร ฝนตก รถเสีย
 *                    จาก Longdo Traffic (ผู้รายงานส่วนใหญ่คือมูลนิธิศูนย์ข้อมูลจราจรอัจฉริยะไทย iTIC) — แคช 2 นาที
 *
 * ศูนย์พักพิงที่ผู้ใช้เพิ่มเองจากหน้าแผนที่ (api/report.php?action=shelter) รวมอยู่ใน src=shelters ด้วย (user: true)
 * รายการที่เทศบาลยืนยันเอง (ศูนย์พักพิงที่เปิดแล้ว จุดจอดรถหนีน้ำที่ประกาศให้จอดฟรี) เพิ่มได้ในไฟล์ config/help-places.json
 * รายการเหล่านั้นจะมี curated: true และแสดงก่อนรายการจากฐานข้อมูลของ กทม.
 *
 * ทุกผลลัพธ์มี fetchedAt และ credit · ถ้ารอบล่าสุดดึงไม่สำเร็จจะตอบผลเดิมพร้อม stale: true
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Bangkok');

const HELP_UA = 'WaterWatch69/1.0 (server-side cache; one request per refresh window)';
const BMA_RISK = 'https://bmagis.bangkok.go.th/arcgis/rest/services/riskbkk/';

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);

$ttls = ['shelters' => 86400, 'parking' => 7 * 86400, 'trafficcams' => 7 * 86400, 'incidents' => 120];
$src = (string) ($_GET['src'] ?? '');
if (!isset($ttls[$src])) {
    http_response_code(400);
    echo json_encode(['error' => 'ระบุ src=shelters, parking, trafficcams หรือ incidents'], JSON_UNESCAPED_UNICODE);
    exit;
}
$ttl = $ttls[$src];
$file = "$cacheDir/help_$src.json";

function helpGet(string $url, int $timeout = 30): ?array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => HELP_UA, CURLOPT_HTTPHEADER => ['Accept: application/json'],
    ]);
    $body = curl_exec($ch);
    $ok = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && is_string($body);
    unset($ch);
    $json = $ok ? json_decode($body, true) : null;
    return is_array($json) ? $json : null;
}

/** รายการที่เทศบาลยืนยันเอง จาก config/help-places.json (type = shelter | parking) */
function helpCurated(string $type): array {
    $json = json_decode((string) @file_get_contents(__DIR__ . '/../config/help-places.json'), true);
    $out = [];
    foreach ($json['places'] ?? [] as $i => $p) {
        if (($p['type'] ?? '') !== $type || !is_numeric($p['lat'] ?? null) || !is_numeric($p['lng'] ?? null) || trim((string) ($p['name'] ?? '')) === '') continue;
        $url = (string) ($p['sourceUrl'] ?? '');
        $out[] = [
            'id' => 'c' . $i, 'curated' => true, 'name' => trim((string) $p['name']),
            'lat' => round((float) $p['lat'], 5), 'lng' => round((float) $p['lng'], 5),
            'district' => (string) ($p['district'] ?? ''), 'province' => (string) ($p['province'] ?? ''),
            'address' => (string) ($p['address'] ?? ''), 'capacity' => isset($p['capacity']) ? (int) $p['capacity'] : null,
            'tel' => (string) ($p['tel'] ?? ''), 'note' => (string) ($p['note'] ?? ''),
            'status' => in_array($p['status'] ?? '', ['open', 'full', 'closed'], true) ? $p['status'] : null,
            'free' => !empty($p['free']), 'updated' => (string) ($p['updated'] ?? ''),
            'source' => (string) ($p['source'] ?? ''), 'sourceUrl' => str_starts_with($url, 'https://') ? $url : '',
        ];
    }
    return $out;
}

/** ทุกแถวของชั้นข้อมูลจุดบน ArcGIS (แบ่งหน้า 1,000 แถว) — คืน null เมื่อดึงไม่ได้ */
function helpArcgis(string $service, string $fields, string $orderBy = 'OBJECTID'): ?array {
    $rows = [];
    for ($offset = 0; $offset < 5000; $offset += 1000) {
        $json = helpGet(BMA_RISK . $service . '/FeatureServer/0/query?where=1%3D1&outFields=' . rawurlencode($fields)
            . "&outSR=4326&geometryPrecision=5&orderByFields=$orderBy&resultOffset=$offset&resultRecordCount=1000&f=json", 40);
        if (!$json || !isset($json['features'])) return $rows ?: null;
        foreach ($json['features'] as $f) $rows[] = $f;
        if (count($json['features']) < 1000 && empty($json['exceededTransferLimit'])) break;
    }
    return $rows;
}
$clean = fn($v) => trim(preg_replace('/\s+/u', ' ', (string) ($v ?? '')), " \t-");
$inBangkokArea = fn(float $lat, float $lng) => $lat > 13.4 && $lat < 14.2 && $lng > 100.2 && $lng < 101.0;

/* ---------------------------------------------------------------- สร้างผลลัพธ์ */
function helpBuild(string $src, callable $clean, callable $inBangkokArea): ?array {
    if ($src === 'shelters') {
        $rows = helpArcgis('RISK_ADMIN_shelter', 'OBJECTID,NAME,ROAD,SUBDISTRICT,DISTRICT,CAPACITY,POSITION,TEL,ELECTRICITY,PLUMBING,TOILET,COMMUNICATION,TRANSPORTATION,WASTE,GROUPS_FACILITIES');
        if (!$rows) return null;
        $items = [];
        foreach ($rows as $f) {
            $a = $f['attributes'] ?? []; $g = $f['geometry'] ?? null;
            if (!$g || !$inBangkokArea((float) $g['y'], (float) $g['x']) || $clean($a['NAME'] ?? '') === '') continue;
            // ชื่อผู้ประสานงานไม่นำมาแสดง — เก็บเฉพาะตำแหน่งและเบอร์ติดต่อของสถานที่
            $tels = array_values(array_filter(array_map(fn($t) => preg_replace('/[^0-9]/', '', $t), preg_split('/[,\/]| หรือ /u', (string) ($a['TEL'] ?? ''))), fn($t) => strlen($t) >= 9 && strlen($t) <= 10));
            $items[] = [
                'id' => 's' . (int) $a['OBJECTID'], 'name' => $clean($a['NAME']),
                'lat' => round((float) $g['y'], 5), 'lng' => round((float) $g['x'], 5),
                'district' => $clean($a['DISTRICT'] ?? ''), 'subdistrict' => $clean($a['SUBDISTRICT'] ?? ''), 'road' => $clean($a['ROAD'] ?? ''),
                'capacity' => is_numeric($a['CAPACITY'] ?? null) && $a['CAPACITY'] > 0 ? (int) $a['CAPACITY'] : null,
                'contact' => $clean($a['POSITION'] ?? ''), 'tel' => implode(', ', array_slice($tels, 0, 2)),
                'has' => array_keys(array_filter([
                    'ไฟฟ้า' => !empty($a['ELECTRICITY']), 'น้ำประปา' => !empty($a['PLUMBING']), 'ห้องน้ำ' => !empty($a['TOILET']),
                    'การสื่อสาร' => !empty($a['COMMUNICATION']), 'รถเข้าถึง' => !empty($a['TRANSPORTATION']), 'จัดการขยะ' => !empty($a['WASTE']),
                    'รองรับกลุ่มเปราะบาง' => !empty($a['GROUPS_FACILITIES']),
                ])),
            ];
        }
        if (count($items) < 20) return null;
        $curated = helpCurated('shelter');
        return [
            'count' => count($items) + count($curated), 'curated' => count($curated),
            'capacity' => array_sum(array_map(fn($it) => (int) ($it['capacity'] ?? 0), $items)),
            'items' => array_merge($curated, $items),
            'note' => 'สถานที่ที่ กทม. กำหนดไว้เป็นศูนย์พักพิงชั่วคราว ไม่ได้ยืนยันว่าแต่ละแห่งเปิดรับอยู่ขณะนี้ — โทรสอบถามก่อนเดินทาง หรือสายด่วน กทม. 1555',
            'credit' => 'ศูนย์พักพิงชั่วคราว: แผนที่ความเสี่ยงกรุงเทพมหานคร (BKK Risk Map) สำนักป้องกันและบรรเทาสาธารณภัย กทม.', 'creditUrl' => 'https://bmagis.bangkok.go.th/',
        ];
    }
    if ($src === 'parking') {
        $rows = helpArcgis('RISK_ADMIN_ParkingPlace', 'OBJECTID,NAMT,BRANCHT,LOCATION_T,AMP_NAMT,TAM_NAMT,VERSION');
        if (!$rows) return null;
        $items = [];
        foreach ($rows as $f) {
            $a = $f['attributes'] ?? []; $g = $f['geometry'] ?? null;
            if (!$g || !$inBangkokArea((float) $g['y'], (float) $g['x']) || $clean($a['NAMT'] ?? '') === '') continue;
            $items[] = [
                'id' => 'p' . (int) $a['OBJECTID'], 'name' => trim($clean($a['NAMT']) . ' ' . $clean($a['BRANCHT'] ?? '')),
                'lat' => round((float) $g['y'], 5), 'lng' => round((float) $g['x'], 5),
                'district' => $clean($a['AMP_NAMT'] ?? ''), 'subdistrict' => $clean($a['TAM_NAMT'] ?? ''), 'address' => $clean($a['LOCATION_T'] ?? ''),
                'building' => (bool) preg_match('/อาคารจอดรถ/u', (string) $a['NAMT']),
            ];
        }
        if (count($items) < 50) return null;
        $curated = helpCurated('parking');
        return [
            'count' => count($items) + count($curated), 'curated' => count($curated),
            'buildings' => count(array_filter($items, fn($it) => $it['building'])),
            'items' => array_merge($curated, $items),
            'note' => 'ที่ตั้งที่จอดรถทั่วไปจากฐานข้อมูล กทม. (สำรวจปี 2561) ไม่ได้ยืนยันว่าเปิดให้จอดฟรีช่วงน้ำท่วม — ตรวจประกาศของสถานที่ก่อนนำรถไปจอด · อาคารจอดรถอยู่สูงกว่าระดับถนน',
            'credit' => 'ที่จอดรถ: แผนที่ความเสี่ยงกรุงเทพมหานคร (BKK Risk Map) กทม.', 'creditUrl' => 'https://bmagis.bangkok.go.th/',
        ];
    }

    if ($src === 'trafficcams') {
        $rows = helpArcgis('cctv_road', 'CID,LOCATION,XSECTION_TH,DIRECTION_EN', 'OBJECTID_1');
        if (!$rows) return null;
        $items = [];
        foreach ($rows as $f) {
            $a = $f['attributes'] ?? []; $g = $f['geometry'] ?? null;
            $cid = (int) ($a['CID'] ?? 0);
            if (!$g || $cid < 1 || !$inBangkokArea((float) $g['y'], (float) $g['x'])) continue;
            $items[] = [
                'id' => 't' . $cid, 'name' => $clean($a['XSECTION_TH'] ?? '') ?: $clean(preg_replace('/^[A-Z]{1,3}-\d+-\d+\s*/', '', (string) ($a['LOCATION'] ?? ''))),
                'dir' => $clean($a['DIRECTION_EN'] ?? ''),
                'lat' => round((float) $g['y'], 5), 'lng' => round((float) $g['x'], 5),
                'url' => 'http://www.bmatraffic.com/',
            ];
        }
        if (count($items) < 50) return null;
        return [
            'count' => count($items), 'items' => $items,
            'note' => 'กล้องจราจรตามทางแยกของ กทม. — ระบบนี้แสดงตำแหน่งและลิงก์ ภาพเปิดดูที่ระบบ BMA Traffic ของ กทม. โดยตรง',
            'credit' => 'กล้องจราจร กทม.: สำนักการจราจรและขนส่ง กรุงเทพมหานคร (BKK Risk Map / BMA Traffic)', 'creditUrl' => 'http://www.bmatraffic.com/',
        ];
    }

    /* ---- เหตุบนถนน (Longdo Traffic / iTIC) ---- */
    $rows = helpGet('https://event.longdo.com/feed/json', 25);
    if (!is_array($rows) || !isset($rows[0]['eid'])) return null;
    $kinds = [
        'flood' => 'น้ำท่วม', 'accident' => 'อุบัติเหตุ', 'roadclosed' => 'ปิดถนน', 'diversion' => 'เบี่ยงจราจร', 'rain' => 'ฝนตก',
        'carbreakdown' => 'รถเสีย', 'construction' => 'ก่อสร้าง/ซ่อมถนน', 'fire' => 'ไฟไหม้', 'information' => 'ประกาศ', 'event' => 'กิจกรรม/การชุมนุม',
    ];
    $now = time(); $items = []; $count = [];
    foreach ($rows as $e) {
        $kind = (string) ($e['icon'] ?? '');
        if (!isset($kinds[$kind])) continue;                          // ร้องเรียนทั่วไป ฯลฯ ไม่เกี่ยวกับการเดินทาง
        $lat = (float) ($e['latitude'] ?? 0); $lng = (float) ($e['longitude'] ?? 0);
        if ($lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
        $start = strtotime((string) ($e['start'] ?? '')); $stop = strtotime((string) ($e['stop'] ?? ''));
        if (!$start || ($stop && $stop < $now)) continue;             // สิ้นสุดแล้ว
        // เหตุชั่วคราว (น้ำท่วม ฝน อุบัติเหตุ รถเสีย) ที่แจ้งไว้เกิน 2 วันถือว่าเก่าเกินไป
        if (in_array($kind, ['flood', 'rain', 'accident', 'carbreakdown', 'fire'], true) && $now - $start > 2 * 86400) continue;
        $items[] = [
            'id' => 'e' . preg_replace('/\D/', '', (string) ($e['eid'] ?? '')), 'kind' => $kind, 'kindTh' => $kinds[$kind],
            'title' => trim((string) ($e['title'] ?? '')), 'place' => trim(preg_replace('/\s*รายงานโดย.*$/us', '', (string) ($e['description'] ?? ''))),   // ตัดชื่อผู้รายงานออก
            'lat' => round($lat, 5), 'lng' => round($lng, 5),
            't' => date('c', $start), 'until' => $stop ? date('c', $stop) : null,
            'official' => str_starts_with((string) ($e['contributor'] ?? ''), 'itic'),   // ไม่ส่งชื่อบัญชีผู้รายงานออกไป
        ];
        $count[$kind] = ($count[$kind] ?? 0) + 1;
    }
    usort($items, fn($a, $b) => strcmp($b['t'], $a['t']));
    arsort($count);
    return [
        'count' => count($items), 'kinds' => $kinds, 'byKind' => $count, 'items' => $items,
        'note' => 'เหตุที่ผู้ใช้ถนนและเจ้าหน้าที่ iTIC รายงานเข้ามา ยังไม่สิ้นสุดตามเวลาที่ผู้รายงานระบุ — สภาพจริงอาจเปลี่ยนไปแล้ว',
        'credit' => 'เหตุบนถนน: Longdo Traffic · มูลนิธิศูนย์ข้อมูลจราจรอัจฉริยะไทย (iTIC)', 'creditUrl' => 'https://traffic.longdo.com/',
    ];
}

/* ---------------------------------------------------------------- ตอบ */
/** ศูนย์พักพิงที่ผู้ใช้เว็บนี้เพิ่มเอง (api/report.php?action=shelter) — อ่านสดทุกครั้ง ไม่รอแคชของรายการจาก กทม. */
function helpUserShelters(): array {
    $db = json_decode((string) @file_get_contents(__DIR__ . '/../cache/site_reports.json'), true);
    $out = [];
    foreach (is_array($db['shelters'] ?? null) ? $db['shelters'] : [] as $it) {
        if (!empty($it['hidden']) || ($it['time'] ?? 0) < time() - 14 * 86400) continue;
        $out[] = ['id' => (string) $it['id'], 'user' => true, 'curated' => !empty($it['admin']), 'status' => !empty($it['admin']) ? 'open' : null,
            'name' => (string) $it['name'], 'lat' => (float) $it['lat'], 'lng' => (float) $it['lng'], 'district' => '', 'province' => '',
            'capacity' => $it['capacity'] ?? null, 'tel' => (string) ($it['tel'] ?? ''), 'note' => (string) ($it['note'] ?? ''),
            'updated' => date('Y-m-d H:i', (int) $it['time']), 'confirms' => count($it['same'] ?? []),
            'source' => !empty($it['admin']) ? 'ผู้ดูแลเว็บเพิ่ม' : 'ผู้ใช้เว็บนี้เพิ่ม', 'sourceUrl' => ''];
    }
    return array_reverse($out);
}
function helpRespond(string $file, int $ttl, bool $stale): void {
    $data = json_decode((string) @file_get_contents($file), true);
    if (!is_array($data)) return;
    if ($stale) $data['stale'] = true;
    $age = time() - filemtime($file);
    if (($GLOBALS['src'] ?? '') === 'shelters') {
        $user = helpUserShelters();
        $data['userAdded'] = count($user);
        $data['count'] = (int) ($data['count'] ?? 0) + count($user);
        $data['items'] = array_merge($user, $data['items'] ?? []);
        $ttl = 30;   // รายการที่ผู้ใช้เพิ่มต้องขึ้นเร็ว — ไม่ให้เบราว์เซอร์เก็บผลไว้นาน
        $age = 0;
    }
    header('Cache-Control: public, max-age=' . ($stale ? 30 : max(10, min(600, $ttl - $age))));
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// แก้ config/help-places.json แล้วให้มีผลทันที ไม่ต้องรอแคชหมดอายุ
$curatedFile = __DIR__ . '/../config/help-places.json';
$curatedNewer = in_array($src, ['shelters', 'parking'], true) && is_file($file) && is_file($curatedFile) && filemtime($curatedFile) > filemtime($file);
if (is_file($file) && time() - filemtime($file) < $ttl && !$curatedNewer) helpRespond($file, $ttl, false);

$lock = fopen($file . '.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
    if (is_file($file)) helpRespond($file, $ttl, false);
    flock($lock, LOCK_EX);
    if (is_file($file) && time() - filemtime($file) < $ttl) helpRespond($file, $ttl, false);
}
@set_time_limit(120);
$data = helpBuild($src, $clean, $inBangkokArea);
if (!$data) {
    if (is_file($file)) { @touch($file, time() - $ttl + min(300, (int) ($ttl / 2))); helpRespond($file, $ttl, true); }
    http_response_code(502);
    echo json_encode(['error' => 'ดึงข้อมูลจากต้นทางไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
    exit;
}
$data = ['fetchedAt' => date('c')] + $data;
@file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
helpRespond($file, $ttl, false);
