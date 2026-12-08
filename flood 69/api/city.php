<?php
/**
 * ข้อมูลประกอบภาพเมืองเคลื่อนไหว (features/city.js) — ทั้งหมดจาก OpenStreetMap ผ่าน Overpass จำไว้นาน เพื่อไม่ถามต้นทางซ้ำ
 *
 *   ?src=units&x=&y=   สถานีตำรวจ · โรงพยาบาล (ที่ไม่ได้ระบุว่าไม่มีห้องฉุกเฉิน) · สถานีดับเพลิง ในแผ่นซูม 10 (~38 กม.) — จำไว้ 30 วัน
 *   ?src=roads&x=&y=   ถนนสายหลัก (motorway–secondary) ในแผ่นซูม 12 รูปแบบเดียวกับ api/longdo.php?src=flow แต่ไม่มีระดับความเร็ว
 *                      — ใช้แทนเมื่อ Longdo ใช้ไม่ได้ · จำไว้ 14 วัน
 *   ?src=net&level=main&x=&y=   โครงข่ายถนนสำหรับรถจำลอง (แผ่นซูม 12): motorway–tertiary + ทางรถไฟ/รถไฟฟ้า + แม่น้ำ — จำไว้ 14 วัน
 *   ?src=net&level=minor&x=&y=  ถนนซอย/ถนนในชุมชน (residential · unclassified · living_street) ของแผ่นซูม 14 — จำไว้ 14 วัน
 *                      ways[] = [ชั้นถนน, ทางเดียว (1 = ตามลำดับจุด · -1 = สวนลำดับ · 0 = สองทาง), ชื่อ, รหัสเส้น OSM, [รหัสจุด OSM…], lat, lng, lat, lng, …]
 *                      (เส้นที่ข้ามขอบแผ่นมาทั้งเส้นในทุกแผ่นที่ผ่าน — หน้าเว็บตัดซ้ำด้วยรหัสเส้น) · บีบอัด gzip เมื่อเบราว์เซอร์รับได้
 *                      รหัสจุดของ OSM ใช้ร่วมกันระหว่างถนนที่ตัดกัน → หน้าเว็บต่อเป็นโครงข่ายเดียว (ทางแยกจริง) ได้
 *
 * ถามต้นทางใหม่ (แผ่นที่ยังไม่เคยจำ) ไม่เกิน 90 ครั้ง/ชม. รวมทั้งระบบ · เฉพาะกรอบไทยและประเทศรอบข้าง
 * ตำแหน่งรถสายตรวจ/รถพยาบาลบนแผนที่เป็นการจำลองฝั่งหน้าเว็บ — ปลายทางนี้ให้เฉพาะตำแหน่งสถานที่และเส้นถนนจริง
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/region.php';

$src = (string) ($_GET['src'] ?? '');
$x = (int) ($_GET['x'] ?? -1); $y = (int) ($_GET['y'] ?? -1);
$level = (string) ($_GET['level'] ?? 'main');
$z = $src === 'units' ? 10 : ($src === 'net' && $level === 'minor' ? 14 : 12);
if (!in_array($src, ['units', 'roads', 'net'], true)) apiFail(400, 'ระบุ src=units | roads | net');
if ($src === 'net' && !in_array($level, ['main', 'minor'], true)) apiFail(400, 'ระบุ level=main | minor');
if ($x < 0 || $y < 0 || $x >= (1 << $z) || $y >= (1 << $z)) apiFail(400, "ระบุ x y ของแผ่นซูม $z");
$tile2ll = fn(float $tx, float $ty) => [rad2deg(atan(sinh(M_PI * (1 - 2 * $ty / (1 << $z))))), $tx / (1 << $z) * 360 - 180];
[$n, $w] = $tile2ll($x, $y); [$s, $e] = $tile2ll($x + 1, $y + 1);
if ($n < REGION_S || $s > REGION_N || $e < REGION_W || $w > REGION_E) apiFail(404, 'นอกพื้นที่ที่ให้บริการ (ไทยและประเทศรอบข้าง)');

$dir = __DIR__ . '/../cache/city';
if (!is_dir($dir)) @mkdir($dir, 0755, true);
$file = "$dir/{$src}" . ($src === 'net' ? "_$level" : '') . "_{$z}_{$x}_{$y}.json";
$ttl = $src === 'units' ? 30 * 86400 : 14 * 86400;
$send = function (array $data, int $maxAge) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=' . $maxAge);
    header('Vary: Accept-Encoding');
    $body = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    // โครงข่ายถนนของแผ่นใหญ่ได้หลายร้อย KB — บีบอัดเองเมื่อเบราว์เซอร์รับ gzip (โฮสต์บางแห่งไม่ได้เปิด mod_deflate)
    if (strlen($body) > 20000 && function_exists('gzencode') && str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip') && !ini_get('zlib.output_compression')) {
        header('Content-Encoding: gzip');
        $body = gzencode($body, 6);
    }
    echo $body;
    exit;
};
$have = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
if (is_array($have) && time() - filemtime($file) < $ttl) $send($have, 3600);

// จำกัดการถามต้นทางใหม่ทั้งระบบ
$rateFile = "$dir/rate.json";
$calls = array_values(array_filter(json_decode((string) @file_get_contents($rateFile), true) ?: [], fn($t) => $t > time() - 3600));
if (count($calls) >= 90) { if (is_array($have)) $send($have + ['stale' => true], 600); apiFail(429, 'ถามข้อมูลแผนที่ใหม่ถี่เกินไป — ลองใหม่ภายหลัง'); }
$calls[] = time();
@file_put_contents($rateFile, json_encode($calls), LOCK_EX);

$bbox = sprintf('%.5F,%.5F,%.5F,%.5F', $s, $w, $n, $e);
if ($src === 'units') {
    $els = regionOverpass("[out:json][timeout:25];(nwr[\"amenity\"=\"police\"]($bbox);nwr[\"amenity\"=\"hospital\"][\"emergency\"!=\"no\"]($bbox);nwr[\"amenity\"=\"fire_station\"]($bbox););out center tags;", 30);
    if (!is_array($els)) { if (is_array($have)) $send($have + ['stale' => true], 600); apiFail(502, 'ดึงตำแหน่งหน่วยฉุกเฉินจาก OpenStreetMap ไม่สำเร็จ'); }
    $kind = ['police' => 'police', 'hospital' => 'hospital', 'fire_station' => 'fire'];
    $items = [];
    foreach ($els as $el) {
        $la = $el['lat'] ?? $el['center']['lat'] ?? null; $lo = $el['lon'] ?? $el['center']['lon'] ?? null;
        $k = $kind[$el['tags']['amenity'] ?? ''] ?? null;
        if ($la === null || $lo === null || $k === null) continue;
        $t = $el['tags'] ?? [];
        $items[] = ['kind' => $k, 'name' => trim((string) ($t['name:th'] ?? $t['name'] ?? '')) ?: ['police' => 'สถานีตำรวจ', 'hospital' => 'โรงพยาบาล', 'fire' => 'สถานีดับเพลิง'][$k],
            'lat' => round((float) $la, 5), 'lng' => round((float) $lo, 5), 'er' => ($t['emergency'] ?? '') === 'yes'];
    }
    $data = ['x' => $x, 'y' => $y, 'z' => $z, 'count' => count($items), 'items' => $items, 'fetchedAt' => date('c'), 'credit' => '© OpenStreetMap contributors (ODbL)',
        'note' => 'ตำแหน่งตามที่บันทึกใน OpenStreetMap — อาจไม่ครบหรือไม่เป็นปัจจุบัน · ไม่มีเบอร์โทรของหน่วย (โทรฉุกเฉิน 191 ตำรวจ · 1669 การแพทย์ · 199 ดับเพลิง)'];
} elseif ($src === 'net') {
    $q = $level === 'main'
        ? "[out:json][timeout:40];(way[\"highway\"~\"^(motorway|trunk|primary|secondary|tertiary)(_link)?$\"]($bbox);way[\"railway\"~\"^(rail|subway|light_rail|monorail)$\"][\"service\"!~\".\"]($bbox);way[\"waterway\"=\"river\"]($bbox););out body geom qt;"
        : "[out:json][timeout:40];way[\"highway\"~\"^(residential|unclassified|living_street|road)$\"][\"access\"!~\"^(private|no)$\"]($bbox);out body geom qt;";
    $els = regionOverpass($q, 45);
    if (!is_array($els)) { if (is_array($have)) $send($have + ['stale' => true], 600); apiFail(502, 'ดึงโครงข่ายถนนจาก OpenStreetMap ไม่สำเร็จ'); }
    $cls = ['motorway' => 1, 'trunk' => 2, 'primary' => 3, 'secondary' => 4, 'tertiary' => 5, 'unclassified' => 6, 'road' => 6, 'residential' => 7, 'living_street' => 8];
    $ways = []; $rails = []; $rivers = [];
    foreach ($els as $el) {
        $t = $el['tags'] ?? []; $g = $el['geometry'] ?? []; $nodes = $el['nodes'] ?? [];
        if (count($g) < 2 || count($g) !== count($nodes)) continue;
        $flat = [];
        foreach ($g as $pt) { $flat[] = round($pt['lat'], 5); $flat[] = round($pt['lon'], 5); }
        $name = trim((string) ($t['name:th'] ?? $t['name'] ?? $t['ref'] ?? ''));
        if (isset($t['highway'])) {
            $hw = preg_replace('/_link$/', '', (string) $t['highway']);
            if (!isset($cls[$hw])) continue;
            $ow = (string) ($t['oneway'] ?? '');
            $oneway = $ow === '-1' ? -1 : (in_array($ow, ['yes', '1', 'true'], true) || ($hw === 'motorway' && $ow !== 'no') || ($t['junction'] ?? '') === 'roundabout' ? 1 : 0);
            $ways[] = array_merge([$cls[$hw], $oneway, mb_substr($name, 0, 60), (int) $el['id'], $nodes], $flat);
        } elseif (isset($t['railway'])) {
            $rails[] = array_merge([(string) $t['railway'], mb_substr($name, 0, 60)], $flat);
        } elseif (($t['waterway'] ?? '') === 'river') {
            $rivers[] = array_merge([mb_substr($name, 0, 60)], $flat);
        }
    }
    $data = ['x' => $x, 'y' => $y, 'z' => $z, 'level' => $level, 'ways' => $ways, 'rails' => $rails, 'rivers' => $rivers, 'fetchedAt' => date('c'),
        'classes' => ['1 motorway', '2 trunk', '3 primary', '4 secondary', '5 tertiary', '6 unclassified/road', '7 residential', '8 living_street'],
        'credit' => 'ถนน ทางรถไฟ แม่น้ำ: © OpenStreetMap contributors (ODbL)'];
} else {
    $els = regionOverpass("[out:json][timeout:25];way[\"highway\"~\"^(motorway|trunk|primary|secondary)(_link)?$\"]($bbox);out tags geom;", 30);
    if (!is_array($els)) { if (is_array($have)) $send($have + ['stale' => true], 600); apiFail(502, 'ดึงเส้นถนนจาก OpenStreetMap ไม่สำเร็จ'); }
    $rank = ['motorway' => 1, 'trunk' => 1, 'primary' => 2, 'secondary' => 3];
    $lines = [];
    foreach ($els as $el) {
        $cls = preg_replace('/_link$/', '', (string) ($el['tags']['highway'] ?? ''));
        if (!isset($rank[$cls]) || count($el['geometry'] ?? []) < 2) continue;
        $oneway = in_array($el['tags']['oneway'] ?? '', ['yes', '1', 'true'], true) || in_array($cls, ['motorway'], true);
        $row = [$rank[$cls], 'n', $oneway ? '' : 'n'];
        foreach ($el['geometry'] as $g) { $row[] = round($g['lat'], 5); $row[] = round($g['lon'], 5); }
        $lines[] = $row;
    }
    $data = ['x' => $x, 'y' => $y, 'z' => $z, 'lines' => $lines, 'classes' => ['n' => 'ไม่มีข้อมูลความเร็ว (ใช้ความเร็วตามชั้นถนน)'], 'fetchedAt' => date('c'), 'credit' => 'ถนน: © OpenStreetMap contributors (ODbL)'];
}
@file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
$send($data, 3600);
