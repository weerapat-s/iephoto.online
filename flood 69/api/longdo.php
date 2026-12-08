<?php
/**
 * บริการแผนที่ของ Longdo Map ผ่านเซิร์ฟเวอร์ (key อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น) พร้อมทางสำรองเมื่อ key หมดอายุ/ใช้ไม่ได้ — ดู includes/longdo.php
 *
 *   ?src=status                    สถานะ: active · reason · expires · daysLeft · บริการไหนใช้ทางสำรองอยู่
 *   ?src=reverse&lat=&lng=         ที่อยู่จากพิกัด                     (สำรอง: OpenStreetMap Nominatim)
 *   ?src=search&q=&lat=&lng=       ค้นหาสถานที่ในไทย                  (สำรอง: OpenStreetMap Nominatim)
 *   ?src=route&from=lat,lng&to=lat,lng   เส้นทางรถยนต์ คิดสภาพจราจรจริง   (สำรอง: OSRM ไม่รู้สภาพจราจร)
 *   ?src=emergency&lat=&lng=       เส้นทางรถฉุกเฉิน: โรงพยาบาลและสถานีดับเพลิงที่ใกล้ที่สุด → จุดเกิดเหตุ
 *   ?src=traffic&z=&x=&y=          ภาพสีสภาพจราจร (PNG 256) จาก Longdo Traffic — ใช้ Longdo ไม่ได้ = 204 (หน้าเว็บซ่อนชั้นนี้เอง)
 *   ?src=flow&x=&y=[&detail=1]     เส้นถนนของแผ่นซูม 12 พร้อมระดับความเร็วจริงแต่ละทิศ (JSON) สำหรับภาพรถเคลื่อนไหว — ใช้ Longdo ไม่ได้ = 204
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/longdo.php';

$src = (string) ($_GET['src'] ?? '');
$num = fn(string $k, float $min, float $max) => is_numeric($_GET[$k] ?? null) && (float) $_GET[$k] >= $min && (float) $_GET[$k] <= $max ? (float) $_GET[$k] : null;
$pair = function (string $k) { $p = explode(',', (string) ($_GET[$k] ?? '')); return count($p) === 2 && is_numeric($p[0]) && is_numeric($p[1]) && abs((float) $p[0]) <= 90 && abs((float) $p[1]) <= 180 ? [(float) $p[0], (float) $p[1]] : null; };
$json = function (array $data, int $maxAge = 60): void {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=' . $maxAge);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};
$fallbackNote = fn(array $st) => $st['active'] ? null : ($st['reasons'][$st['reason']] ?? 'ใช้ Longdo ไม่ได้ขณะนี้') . ' — ใช้ข้อมูลสำรองแทน';

if ($src === 'status') {
    $st = longdoStatus();
    $json(array_diff_key($st, ['reasons' => 1]) + ['message' => $st['active'] ? null : $st['reasons'][$st['reason']],
        'services' => ['search' => $st['active'] ? 'longdo' : 'nominatim', 'reverse' => $st['active'] ? 'longdo' : 'nominatim', 'route' => $st['active'] ? 'longdo' : 'osrm',
            'speed' => $st['active'] ? 'longdo' : null, 'traffic' => $st['active'] ? 'longdo' : null],
        'note' => 'key ของ Longdo อยู่ฝั่งเซิร์ฟเวอร์เท่านั้น · หมดอายุหรือ Longdo ปฏิเสธ = สลับไปทางสำรองเอง (ค้นหา/ที่อยู่: OpenStreetMap Nominatim · เส้นทาง: OSRM ไม่คิดสภาพจราจร · ความเร็วและภาพจราจร: ไม่มีทางสำรองแบบเปิด)'], 120);
}

if ($src === 'reverse') {
    $lat = $num('lat', 4, 24); $lng = $num('lng', 90, 112);
    if ($lat === null || $lng === null) apiFail(400, 'ระบุ lat และ lng');
    $r = placeReverse($lat, $lng);
    if (!$r) apiFail(502, 'หาที่อยู่ของจุดนี้ไม่ได้');
    $json($r + ['fallback' => $fallbackNote(longdoStatus())], 3600);
}

if ($src === 'search') {
    $q = trim((string) ($_GET['q'] ?? ''));
    if (mb_strlen($q) < 3 || mb_strlen($q) > 80) apiFail(400, 'ระบุคำค้น q 3–80 ตัวอักษร');
    $lat = $num('lat', 4, 24); $lng = $num('lng', 90, 112);
    $hits = longdoSearch($q, $lat, $lng, 8);
    $provider = 'longdo';
    if ($hits === null) {                                                               // สำรอง: Nominatim (ผลเดียว จำไว้ 30 วัน)
        require_once __DIR__ . '/../includes/geocode.php';
        geoSearchBudget(1);
        $hit = geoSearch($q);
        $hits = $hit ? [['name' => $q, 'lat' => $hit[0], 'lng' => $hit[1], 'address' => '', 'type' => $hit[2]]] : [];
        $provider = 'nominatim';
    }
    $json(['provider' => $provider, 'count' => count($hits), 'items' => $hits, 'fallback' => $fallbackNote(longdoStatus())], 3600);
}

if ($src === 'route') {
    $from = $pair('from'); $to = $pair('to');
    if (!$from || !$to) apiFail(400, 'ระบุ from=lat,lng และ to=lat,lng');
    $r = routeBetween($from, $to);
    if (!$r) apiFail(502, 'หาเส้นทางไม่ได้ในขณะนี้');
    $json($r + ['fallback' => $fallbackNote(longdoStatus())], 120);
}

if ($src === 'emergency') {
    $lat = $num('lat', 4, 24); $lng = $num('lng', 90, 112);
    if ($lat === null || $lng === null) apiFail(400, 'ระบุ lat และ lng');
    // หน่วยฉุกเฉินรอบจุด (OpenStreetMap ผ่าน Overpass) — จำต่อช่อง ~2 กม. นาน 7 วัน
    $dir = __DIR__ . '/../cache/longdo';
    $cell = sprintf('%d_%d', (int) round($lat * 50), (int) round($lng * 50));
    $unitsFile = "$dir/units2_$cell.json";
    $units = is_file($unitsFile) && time() - filemtime($unitsFile) < 7 * 86400 ? json_decode((string) file_get_contents($unitsFile), true) : null;
    if (!is_array($units)) {
        require_once __DIR__ . '/../includes/region.php';
        $q = sprintf('[out:json][timeout:25];(nwr["amenity"="hospital"]["emergency"!="no"](around:15000,%F,%F);nwr["amenity"="fire_station"](around:15000,%F,%F););out center tags;', $lat, $lng, $lat, $lng);
        $els = regionOverpass($q, 30);
        if (!is_array($els)) apiFail(502, 'หาโรงพยาบาลและสถานีดับเพลิงรอบจุดนี้ไม่ได้ในขณะนี้');
        $units = [];
        foreach ($els as $e) {
            $la = $e['lat'] ?? $e['center']['lat'] ?? null; $lo = $e['lon'] ?? $e['center']['lon'] ?? null;
            if ($la === null || $lo === null) continue;
            $t = $e['tags'] ?? [];
            $units[] = ['kind' => ($t['amenity'] ?? '') === 'fire_station' ? 'fire' : 'hospital', 'er' => ($t['emergency'] ?? '') === 'yes', 'name' => trim((string) ($t['name:th'] ?? $t['name'] ?? '')) ?: (($t['amenity'] ?? '') === 'fire_station' ? 'สถานีดับเพลิง' : 'โรงพยาบาล'),
                'lat' => round((float) $la, 5), 'lng' => round((float) $lo, 5), 'id' => ($e['type'] ?? '') . '/' . ($e['id'] ?? '')];
        }
        @file_put_contents($unitsFile, json_encode($units, JSON_UNESCAPED_UNICODE), LOCK_EX);
    }
    $km = fn($u) => hypot(($u['lat'] - $lat) * 110.6, ($u['lng'] - $lng) * 111.3 * cos(deg2rad($lat)));
    $out = [];
    foreach (['hospital', 'fire'] as $kind) {
        $cands = array_values(array_filter($units, fn($u) => $u['kind'] === $kind));
        // โรงพยาบาล: เลือกแห่งที่ OpenStreetMap ระบุว่ามีห้องฉุกเฉินก่อน (คลินิกเฉพาะทางที่ติดป้ายโรงพยาบาลมักไม่รับเคสฉุกเฉิน)
        if ($kind === 'hospital' && array_filter($cands, fn($u) => !empty($u['er']))) $cands = array_values(array_filter($cands, fn($u) => !empty($u['er'])));
        usort($cands, fn($a, $b) => $km($a) <=> $km($b));
        if (!$cands) continue;
        $u = $cands[0];
        $r = routeBetween([$u['lat'], $u['lng']], [$lat, $lng]);
        $out[] = $u + ['straightKm' => round($km($u), 1), 'route' => $r];
    }
    $st = longdoStatus();
    $json(['lat' => $lat, 'lng' => $lng, 'units' => $out, 'provider' => $st['active'] ? 'longdo' : 'osrm', 'fallback' => $fallbackNote($st),
        'note' => 'หน่วยที่ใกล้ที่สุดตามระยะเส้นตรงจาก OpenStreetMap (รัศมี 15 กม.) — ไม่ใช่หน่วยที่จะถูกสั่งการจริง · เวลาเดินทาง' . ($st['active'] ? 'คิดสภาพจราจรขณะนี้ (Longdo)' : 'จากความเร็วจำกัดของถนน ไม่รู้สภาพจราจร (OSRM)') . ' · รถฉุกเฉินจริงใช้สิทธิ์ทางและเร็วกว่านี้',
        'credit' => 'หน่วยฉุกเฉิน: © OpenStreetMap · เส้นทาง: ' . ($st['active'] ? 'Longdo Map' : 'OSRM / © OpenStreetMap')], 120);
}

if ($src === 'traffic') {
    $z = (int) ($_GET['z'] ?? -1); $x = (int) ($_GET['x'] ?? -1); $y = (int) ($_GET['y'] ?? -1);
    if ($z < 8 || $z > 18 || $x < 0 || $y < 0 || $x >= (1 << $z) || $y >= (1 << $z)) apiFail(400, 'ระบุ z (8–18) x y ของแผ่นภาพ');
    // นอกประเทศไทย: ไม่มีข้อมูล
    $lng = $x / (1 << $z) * 360 - 180; $lat = rad2deg(atan(sinh(M_PI * (1 - 2 * $y / (1 << $z)))));
    $png = $lng > 96 && $lng < 106.5 && $lat > 5 && $lat < 21.5 ? longdoTrafficTile($z, $x, $y) : null;
    if ($png === null) { http_response_code(204); header('Cache-Control: public, max-age=300'); exit; }
    header('Content-Type: image/png');
    header('Cache-Control: public, max-age=110');
    echo $png;
    exit;
}

if ($src === 'flow') {
    // เส้นถนน + ระดับความเร็วจริงของแผ่นซูม 12 สำหรับภาพเคลื่อนไหวของรถ (features/city.js) — ใช้ Longdo ไม่ได้/นอกไทย = 204 (หน้าเว็บใช้ถนนจาก OSM แทน)
    $x = (int) ($_GET['x'] ?? -1); $y = (int) ($_GET['y'] ?? -1);
    if ($x < 0 || $y < 0 || $x >= 4096 || $y >= 4096) apiFail(400, 'ระบุ x y ของแผ่นซูม 12');
    $lng = $x / 4096 * 360 - 180; $lat = rad2deg(atan(sinh(M_PI * (1 - 2 * $y / 4096))));
    $lines = $lng > 96 && $lng < 106.5 && $lat > 5 && $lat < 21.5 ? longdoFlow($x, $y, !empty($_GET['detail'])) : null;
    if ($lines === null) { http_response_code(204); header('Cache-Control: public, max-age=300'); exit; }
    $json(['x' => $x, 'y' => $y, 'lines' => $lines, 'classes' => ['g' => 'คล่องตัว', 'y' => 'หนาแน่น', 'r' => 'ติดขัด', '' => 'ไม่มีข้อมูล'],
        'credit' => 'สภาพจราจร: Longdo Traffic'], 110);
}

apiFail(400, 'ระบุ src=status | reverse | search | route | emergency | traffic | flow');
