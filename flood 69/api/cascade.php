<?php
/**
 * คาดการณ์รถติดลามจากจุดเกิดเหตุใน 15 / 30 / 60 นาที ตามโครงข่ายถนนจริง (แผนที่ 2 มิติ)
 *
 *   ?id=<รหัสเหตุการณ์จาก api/events.php>
 *
 * วิธีคิด (แบบจำลองอย่างง่าย อธิบายได้ ไม่ใช่โมเดลที่ฝึกจากข้อมูล):
 *   1) แถวรถสะสมลามย้อนทิศการเดินทาง (ต้นน้ำของจุดเกิดเหตุ) ด้วยความเร็วคงที่ v กม./ชม. ตามทฤษฎีคลื่นกระแทกของการจราจร
 *      v ขึ้นกับประเภทและขนาดของเหตุ (ปิดถนนทั้งเส้นลามเร็วกว่ากีดขวางบางช่องทาง) × ชั่วโมงเร่งด่วน/กลางคืน × ความเร็วจริงที่จุดเกิดเหตุ (ถ้ามี)
 *   2) ระยะที่แถวรถลามถึงเวลา t = v × t · เดินตามถนนสายหลักจาก OpenStreetMap ย้อนทิศเดินรถ (ถนนเดินรถทางเดียวลามได้ทางเดียว)
 *      ลามเข้าถนนรองช้ากว่า (ตัวคูณชั้นถนน) และช้าลงเมื่อเลี้ยวเข้าถนนสายอื่น (รถแยกไปหลายทาง) · ความเร็วการลามไม่เกิน 10 กม./ชม.
 *   3) ความยาวถนนที่ติดรวมทุกทิศมีจำกัด ≤ v × t × 2.5 กม. — เติมท่อนถนนตามลำดับระยะจากจุดเกิดเหตุ (ถนนหลัก/เส้นเดิมก่อน) จนเต็ม
 *   4) ถนนแต่ละช่วงได้ช่วงเวลาที่แถวรถคาดว่าจะมาถึง: ภายใน 15 · 30 · 60 นาที (reachKm = ระยะเส้นตรงไกลสุดที่ถึง)
 * ค่าความเร็วการลามเป็นค่าตั้งต้นที่ยังไม่ได้สอบเทียบกับข้อมูลจราจรจริง — ใช้ดูทิศทางและลำดับของถนนที่น่าจะได้รับผล ไม่ใช่เวลาที่แม่นยำ
 * แคช: ถนนรอบจุด 1 วัน · ผลคาดการณ์ 5 นาที
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';
require_once __DIR__ . '/../includes/region.php';                                     // regionOverpass (สลับเซิร์ฟเวอร์สำรองเมื่อแน่น)

// ความเร็วการลามของแถวรถ (กม./ชม.) ตามประเภท และตัวคูณตามขนาด 1–4
const CS_SPEED = ['closure' => 8, 'accident' => 6, 'fire' => 5, 'protest' => 6, 'festival' => 4, 'concert' => 4, 'transport' => 2.5, 'meeting' => 2.5, 'outage' => 3, 'other' => 2.5];
const CS_SCALE = [1 => 0.6, 2 => 0.85, 3 => 1.0, 4 => 1.2];
const CS_MAX_SPEED = 10.0;                                                          // กม./ชม. — แถวรถยาวขึ้นเร็วกว่านี้ไม่ได้แม้ปิดถนนสายหลักช่วงเร่งด่วน
// แถวรถลามเข้าถนนรองช้ากว่าถนนหลัก (รถแยกไปหลายทาง) และช้าลงอีกเมื่อเลี้ยวเข้าถนนสายอื่น
const CS_CLASS = ['motorway' => 1.0, 'trunk' => 1.0, 'primary' => 0.9, 'secondary' => 0.7, 'tertiary' => 0.5];
const CS_TURN = 1.5;
const CS_STAGES = [15, 30, 60];
const CS_MAX_KM = 6.0;

$id = (string) ($_GET['id'] ?? '');
if (!preg_match('/^[a-f0-9]{10}$/', $id)) apiFail(400, 'ระบุ id ของเหตุการณ์');
$cacheDir = __DIR__ . '/../cache';
$events = json_decode((string) @file_get_contents("$cacheDir/events.json"), true);
$ev = null;
foreach ($events['items'] ?? [] as $it) if ($it['id'] === $id) { $ev = $it; break; }
if (!$ev) {
    // เหตุที่ค้นเจอ/อยู่ในคลัง (api/events.php?src=search) — ไม่เห็นในรอบรวบรวมเกิน 6 ชม. = ถือว่าจบแล้ว (ไม่คาดการณ์การลามจากข่าวเก่า)
    $arc = json_decode((string) @file_get_contents("$cacheDir/events_archive.json"), true);
    $ev = $arc['items'][$id] ?? null;
    if ($ev && time() - strtotime((string) ($ev['lastSeen'] ?? $ev['t'])) > 6 * 3600) $ev['phase'] = 'ended';
}
if (!$ev) apiFail(404, 'ไม่พบเหตุการณ์นี้ (อาจหมดช่วงเวลาไปแล้ว) — โหลดรายการเหตุการณ์ใหม่');

apiCached("$cacheDir/cascade/$id.json", 300, function () use ($ev, $cacheDir) {
    $note = 'แบบจำลองอย่างง่าย: แถวรถลามย้อนทิศเดินรถตามถนนสายหลักด้วยความเร็วคงที่ตามประเภทของเหตุ — ค่าตั้งต้นที่ยังไม่ได้สอบเทียบ ใช้ดูทิศทางและลำดับถนนที่น่าจะได้รับผล ไม่ใช่เวลาที่แม่นยำ';
    $base = ['id' => $ev['id'], 'title' => $ev['title'], 'lat' => $ev['lat'], 'lng' => $ev['lng'], 'note' => $note,
        'credit' => 'ถนน: © OpenStreetMap (Overpass)' . (!empty($ev['speed']) ? ' · ความเร็วจริง: Longdo Traffic' : '')];
    if ($ev['phase'] === 'ended') return $base + ['speedKmh' => 0, 'segments' => [], 'stages' => [], 'factors' => [['เหตุการณ์จบแล้ว — ไม่คาดการณ์การลาม', '']]];
    if ($ev['precision'] === 'province' || $ev['precision'] === 'district') return $base + ['speedKmh' => 0, 'segments' => [], 'stages' => [], 'factors' => [['ตำแหน่งไม่ละเอียดพอ (รู้ระดับ' . ($ev['precision'] === 'province' ? 'จังหวัด' : 'เขต/อำเภอ') . ') — ไม่คาดการณ์การลาม', '']]];

    // 1) ความเร็วการลาม
    $factors = [];
    $v = (float) (CS_SPEED[$ev['cat']] ?? 3); $factors[] = ['ประเภท: ' . ($ev['catTh'] ?? $ev['cat']), $v . ' กม./ชม.'];
    $k = CS_SCALE[max(1, min(4, (int) $ev['scale']))]; $v *= $k; $factors[] = ['ขนาดของเหตุ (ระดับ ' . (int) $ev['scale'] . ')', '×' . $k];
    $hour = (int) date('G');
    if (($hour >= 7 && $hour < 9) || ($hour >= 16 && $hour < 20)) { $v *= 1.25; $factors[] = ['ชั่วโมงเร่งด่วน (รถเข้ามาต่อแถวมาก)', '×1.25']; }
    elseif ($hour >= 22 || $hour < 5) { $v *= 0.5; $factors[] = ['กลางคืน (รถน้อย)', '×0.5']; }
    if (!empty($ev['speed']['live']) && $ev['speed']['kmh'] <= 10) { $v *= 1.15; $factors[] = ['ความเร็วจริงที่จุดเกิดเหตุ ' . $ev['speed']['kmh'] . ' กม./ชม. (Longdo Traffic)', '×1.15']; }
    elseif (!empty($ev['speed']['live']) && $ev['speed']['kmh'] >= 45) { $v *= 0.5; $factors[] = ['รถยังวิ่งได้ ' . $ev['speed']['kmh'] . ' กม./ชม. ที่จุดเกิดเหตุ', '×0.5']; }
    $pk = max(0.4, min(1.0, $ev['prob'] / 80)); $v *= $pk; $factors[] = ['โอกาสรถติดของเหตุนี้ ' . $ev['prob'] . '%', '×' . round($pk, 2)];
    if ($v > CS_MAX_SPEED) { $factors[] = ['จำกัดความเร็วการลามสูงสุด', CS_MAX_SPEED . ' กม./ชม.']; $v = CS_MAX_SPEED; }
    $v = round($v, 1);
    $reach = []; foreach (CS_STAGES as $t) $reach[$t] = min(CS_MAX_KM, $v * $t / 60);
    $maxKm = $reach[60];

    // 2) ถนนสายหลักรอบจุด (เผื่อ 400 ม.) — จำไว้ 1 วันต่อจุดและรัศมี
    $radiusM = (int) (ceil(($maxKm * 1000 + 400) / 500) * 500);
    $dir = "$cacheDir/cascade";
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $roadFile = sprintf('%s/roads_%.4f_%.4f_%d.json', $dir, $ev['lat'], $ev['lng'], $radiusM);
    $ways = is_file($roadFile) && time() - filemtime($roadFile) < 86400 ? json_decode((string) file_get_contents($roadFile), true) : null;
    if (!is_array($ways)) {
        $els = regionOverpass(sprintf('[out:json][timeout:30];way(around:%d,%F,%F)["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"];out body geom;', $radiusM, $ev['lat'], $ev['lng']), 40);
        if (!is_array($els)) return null;
        $ways = [];
        foreach ($els as $e) {
            if (count($e['nodes'] ?? []) < 2 || count($e['nodes']) !== count($e['geometry'] ?? [])) continue;
            $t = $e['tags'] ?? [];
            $hw = (string) ($t['highway'] ?? '');
            $one = (string) ($t['oneway'] ?? '');
            $oneway = in_array($one, ['yes', '1', 'true'], true) || ($one === '' && (in_array($hw, ['motorway', 'motorway_link'], true) || ($t['junction'] ?? '') === 'roundabout')) ? 1 : ($one === '-1' ? -1 : 0);
            $ways[] = ['n' => trim((string) ($t['name'] ?? $t['ref'] ?? '')), 'c' => $hw, 'o' => $oneway, 'id' => $e['nodes'],
                'p' => array_map(fn($g) => [round((float) $g['lat'], 6), round((float) $g['lon'], 6)], $e['geometry'])];
        }
        @file_put_contents($roadFile, json_encode($ways, JSON_UNESCAPED_UNICODE), LOCK_EX);
    }
    if (!$ways) return $base + ['speedKmh' => $v, 'segments' => [], 'stages' => [], 'factors' => array_merge($factors, [['ไม่พบถนนสายหลักรอบจุดนี้ใน OpenStreetMap', '']])];

    // 3) กราฟย้อนทิศเดินรถ: ทางเดินรถ a→b = แถวรถที่ b ลามไปถึง a
    $km = fn(array $a, array $b) => hypot(($a[0] - $b[0]) * 110.6, ($a[1] - $b[1]) * 111.3 * cos(deg2rad($a[0])));
    $pos = []; $up = [];
    foreach ($ways as $wi => $w) {
        for ($i = 0; $i < count($w['id']); $i++) $pos[$w['id'][$i]] = $w['p'][$i];
        for ($i = 1; $i < count($w['id']); $i++) {
            $a = $w['id'][$i - 1]; $b = $w['id'][$i]; $len = $km($w['p'][$i - 1], $w['p'][$i]);
            if ($w['o'] >= 0) $up[$b][] = [$a, $len, $wi];                            // เดินรถ a→b · แถวลามจาก b ไป a
            if ($w['o'] <= 0) $up[$a][] = [$b, $len, $wi];                            // เดินรถ b→a (ถนนสองทาง หรือทางเดียวกลับทิศ)
        }
    }
    // จุดเริ่ม: โหนดถนนในระยะ 150 ม. จากจุดเกิดเหตุ (ไม่มี = โหนดที่ใกล้ที่สุดไม่เกิน 500 ม.)
    $dist = []; $nearest = null;
    foreach ($pos as $node => $p) {
        $d = $km([$ev['lat'], $ev['lng']], $p);
        if ($d <= 0.15) $dist[$node] = $d;
        if ($nearest === null || $d < $nearest[1]) $nearest = [$node, $d];
    }
    if (!$dist && $nearest && $nearest[1] <= 0.5) $dist[$nearest[0]] = $nearest[1];
    if (!$dist) return $base + ['speedKmh' => $v, 'segments' => [], 'stages' => [], 'factors' => array_merge($factors, [['จุดเกิดเหตุไม่อยู่บนถนนสายหลัก (ห่างเกิน 500 ม.)', '']])];
    // Dijkstra แบบคิวลำดับความสำคัญ — ระยะ "มีผล" = ระยะจริง ÷ ตัวคูณชั้นถนน × ค่าปรับเมื่อเปลี่ยนสายถนน
    $queue = new SplPriorityQueue();
    foreach ($dist as $node => $d) $queue->insert($node, -$d);
    $done = []; $segs = []; $via = [];
    while (!$queue->isEmpty()) {
        $u = $queue->extract();
        if (isset($done[$u])) continue;
        $done[$u] = true;
        if ($dist[$u] > $maxKm) continue;
        foreach ($up[$u] ?? [] as [$w, $len, $wi]) {
            $cls = preg_replace('/_link$/', '', $ways[$wi]['c']);
            $cost = $len / (CS_CLASS[$cls] ?? 0.5) * (isset($via[$u]) && $via[$u] !== $wi ? CS_TURN : 1.0);
            $nd = $dist[$u] + $cost;
            if ($dist[$u] < $maxKm && !isset($segs["$w-$u"])) $segs["$u-$w"] = [$dist[$u], $len, $wi, $pos[$u], $pos[$w]];
            if (!isset($dist[$w]) || $nd < $dist[$w]) { $dist[$w] = $nd; $via[$w] = $wi; $queue->insert($w, -$nd); }
        }
    }
    // แถวรถรวมมีจำกัด: ความยาวถนนที่ติดรวมทุกทิศ ≤ v × t × 2.5 (แถวยาวหลักหนึ่งเส้นกับแถวรองตามทางแยกใหญ่ไม่กี่ทาง)
    // เติมท่อนถนนตามลำดับระยะมีผลจากจุดเกิดเหตุ (ถนนหลักและเส้นเดิมมาก่อน) จนเต็มงบของแต่ละช่วงเวลา — ย่านถนนถี่จึงไม่ลามทุกซอกทุกมุม
    uasort($segs, fn($x, $y) => $x[0] <=> $y[0]);
    $budget = []; foreach (CS_STAGES as $t) $budget[$t] = $v * $t / 60 * 2.5;
    $total = 0.0; $staged = []; $reachDone = [15 => 0.0, 30 => 0.0, 60 => 0.0];
    foreach ($segs as [$d0, $len, $wi, $a, $b]) {
        $total += $len;
        $stage = $total <= $budget[15] ? 15 : ($total <= $budget[30] ? 30 : ($total <= $budget[60] ? 60 : null));
        if ($stage === null) break;
        $staged[] = [$stage, $wi, $a, $b, round($d0, 3)];
        $reachDone[$stage] = max($reachDone[$stage], $km([$ev['lat'], $ev['lng']], $b));
    }
    // รวมผลรายช่วงเวลา: ถนนที่ถึง ความยาวรวม · ส่งท่อนเส้นเป็น [ช่วง, ระยะจากจุดเกิดเหตุ, lat, lng, lat, lng]
    $stages = []; $out = [];
    foreach ($staged as [$stage, $wi, $a, $b, $d0]) {
        $len = $km($a, $b);
        $name = $ways[$wi]['n'] ?: 'ถนนไม่ทราบชื่อ';
        $stages[$stage]['km'] = ($stages[$stage]['km'] ?? 0) + $len;
        $stages[$stage]['roads'][$name] = ($stages[$stage]['roads'][$name] ?? 0) + $len;
        $out[] = [$stage, $d0, $a[0], $a[1], $b[0], $b[1]];
    }
    usort($out, fn($x, $y) => $x[1] <=> $y[1]);
    $summary = [];
    foreach (CS_STAGES as $t) {
        $s = $stages[$t] ?? ['km' => 0, 'roads' => []];
        arsort($s['roads']);
        $far = 0.0; foreach (CS_STAGES as $t2) if ($t2 <= $t) $far = max($far, $reachDone[$t2]);
        $summary[] = ['min' => $t, 'reachKm' => round($far, 2), 'roadKm' => round($s['km'], 1), 'budgetKm' => round($budget[$t], 1),
            'roads' => array_map(fn($n, $l) => ['name' => $n, 'km' => round($l, 1)], array_keys(array_slice($s['roads'], 0, 6, true)), array_slice($s['roads'], 0, 6, true))];
    }
    return $base + ['speedKmh' => $v, 'factors' => $factors, 'stages' => $summary, 'segments' => array_slice($out, 0, 6000),
        'upcoming' => $ev['phase'] === 'upcoming' ? $ev['start'] : null];
}, 'ดึงถนนรอบจุดเกิดเหตุไม่สำเร็จ');
