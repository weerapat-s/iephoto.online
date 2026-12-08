<?php
/**
 * คาดการณ์ฝนล่วงหน้า 3 ชั่วโมง (nowcast) จากเรดาร์รวมของกรมอุตุนิยมวิทยา — ระบบของสำนักงานทรัพยากรน้ำแห่งชาติ (สทนช.) ร่วมกับกรมอุตุนิยมวิทยา
 * ต้นทาง: https://clpp-radar.onwr.go.th/ · รอบใหม่ทุก 15 นาที
 *
 *   ?src=provinces           ทุกจังหวัด: ความแรงฝนสูงสุดในจังหวัด (มม./ชม.) ตอนนี้ และใน 1 / 2 / 3 ชม. ข้างหน้า, ฝนสะสมที่คาดใน 3 ชม.
 *                            + frames: รายการภาพเรดาร์ (ย้อนหลัง 1 ชม. → ล่วงหน้า 3 ชม. ทุก 15 นาที) และขอบเขตภาพ — แคช 5 นาที
 *   ?src=point&lat=&lng=     ความแรงฝนที่จุดเดียว รายช่วง 15 นาที ย้อนหลัง 1 ชม. ถึงล่วงหน้า 3 ชม. (พิกัดปัดเป็น 0.02°) — แคช 5 นาที
 *
 * เวลา: ต้นทางนับ "ตอนนี้" จากรอบข้อมูลของตัวเอง ซึ่งมักช้ากว่าเวลาจริง 1–3 ชม. — ปลายทางนี้นับจากนาฬิกาจริงเสมอ (now, h1–h3, startIn)
 * radarAt = เวลาของภาพเรดาร์จริงล่าสุดของต้นทาง · lagMin = ภาพนั้นเก่ากี่นาที · horizonMin = ผลคาดการณ์ที่ยังเป็นอนาคตเหลืออีกกี่นาที · timeline[].t / frames[].t = เวลา unix ของช่วงนั้น
 *   ?frame=<เวลา unix>&w=    ภาพเรดาร์ของรอบนั้น (PNG โปร่งใส) ย่อเหลือกว้าง w พิกเซล (512–1536, ปกติ 1024) — ใช้กับ frames[].bounds
 *
 * ระดับฝน (มม./ชม.): 1 เบา < 2.5 · 2 ปานกลาง 2.5–10 · 3 หนัก 10–50 · 4 หนักมาก > 50 — ชุดเดียวกับ api/rain.php
 * เป็นผลคาดการณ์จากการเคลื่อนที่ของกลุ่มฝนบนเรดาร์ ไม่ใช่ประกาศของกรมอุตุนิยมวิทยา
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';

const NC_BASE = 'https://clpp-radar.onwr.go.th';
const NC_CREDIT = ['credit' => 'คาดการณ์ฝน 3 ชม.: สำนักงานทรัพยากรน้ำแห่งชาติ (สทนช.) · กรมอุตุนิยมวิทยา', 'creditUrl' => 'https://clpp-radar.onwr.go.th/'];
$cacheDir = __DIR__ . '/../cache';
$rainLevel = fn(float $mm): int => $mm < 0.1 ? 0 : ($mm < 2.5 ? 1 : ($mm < 10 ? 2 : ($mm <= 50 ? 3 : 4)));

/* ---------------------------------------------------------------- ภาพเรดาร์ */
if (isset($_GET['frame'])) {
    $ts = (string) $_GET['frame'];
    $w = max(512, min(1536, (int) ($_GET['w'] ?? 1024)));
    $w = (int) (round($w / 256) * 256);
    // รับเฉพาะเวลาที่อยู่ในช่วงของรอบปัจจุบัน (ย้อนหลัง 2 ชม. ถึงล่วงหน้า 4 ชม.) และลงตัว 15 นาที
    if (!preg_match('/^\d{10}$/', $ts) || (int) $ts % 900 !== 0 || (int) $ts < time() - 3 * 3600 || (int) $ts > time() + 4 * 3600) apiFail(400, 'frame ไม่ถูกต้อง');
    $dir = "$cacheDir/nowcast";
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $file = "$dir/{$ts}_$w.png";
    // ภาพคาดการณ์ของเวลาเดียวกันเปลี่ยนเมื่อมีรอบใหม่ (ทุก 15 นาที) — ภาพที่เป็นอดีตแล้วไม่เปลี่ยน
    $maxAge = (int) $ts > time() ? 600 : 6 * 3600;
    if (!is_file($file) || time() - filemtime($file) > $maxAge) {
        $png = apiFetch(['f' => NC_BASE . "/api/frames/$ts.png"], 20)['f'] ?? null;
        $src = $png !== null ? @imagecreatefromstring($png) : false;
        if (!$src) { if (!is_file($file)) apiFail(502, 'ดึงภาพเรดาร์ไม่สำเร็จ'); }
        else {
            imagepalettetotruecolor($src); imagealphablending($src, false);
            $dst = imagecreatetruecolor($w, $w);
            imagealphablending($dst, false); imagesavealpha($dst, true);
            imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
            imagecopyresized($dst, $src, 0, 0, 0, 0, $w, $w, imagesx($src), imagesy($src));   // ไม่เกลี่ยสี: สีของภาพคือระดับฝน
            imagepng($dst, $file, 9);                                                          // คงช่องโปร่งใส (ไม่แปลงเป็นภาพจานสี — พื้นหลังจะทึบ)
            // ล้างภาพเก่ากว่า 8 ชม. (ทำเป็นครั้งคราว)
            if (random_int(1, 20) === 1) foreach (glob("$dir/*.png") ?: [] as $old) if (time() - filemtime($old) > 8 * 3600) @unlink($old);
        }
    }
    header('Content-Type: image/png');
    header('Cache-Control: public, max-age=' . ((int) $ts > time() ? 300 : 3600));
    readfile($file);
    exit;
}

$src = (string) ($_GET['src'] ?? '');

/* ---------------------------------------------------------------- รายจังหวัด */
if ($src === 'provinces') {
    apiCached("$cacheDir/nowcast_provinces.json", 300, function () use ($rainLevel) {
        $res = apiFetch(['z' => NC_BASE . '/api/zones?level=province', 'f' => NC_BASE . '/api/frames'], 30);
        $z = json_decode($res['z'] ?? '', true); $f = json_decode($res['f'] ?? '', true);
        if (!is_array($z['zones'] ?? null) || !is_array($z['frames'] ?? null) || count($z['zones']) < 70) return null;
        $names = [];
        foreach ($z['zones'] as $zone) $names[(string) $zone['pcode']] = trim((string) ($zone['name_th'] ?? ''));
        // ต้นทางนับ offset จากรอบข้อมูลของตัวเอง ซึ่งมักช้ากว่าเวลาจริง 1–3 ชม. — ที่นี่นับจากนาฬิกาจริง:
        // now = ภาพที่ใกล้เวลาปัจจุบันที่สุด (ห่างไม่เกิน 22 นาที) · h1/h2/h3 = ชั่วโมงที่ 1/2/3 นับจากตอนนี้ · ช่วงที่ต้นทางไม่มีภาพ = null
        $clock = time(); $nowFrame = null; $present = null; $horizon = null;
        foreach ($z['frames'] as $i => $frame) {
            if (!is_numeric($frame['time'] ?? null)) continue;
            $ro = ((int) $frame['time'] - $clock) / 60;
            $z['frames'][$i]['ro'] = $ro;
            if (abs($ro) <= 22 && ($nowFrame === null || abs($ro) < abs($z['frames'][$nowFrame]['ro']))) $nowFrame = $i;
            if ((int) ($frame['offset_min'] ?? -1) === 0) $present = (int) $frame['time'];
            $horizon = $horizon === null ? $ro : max($horizon, $ro);
        }
        $have = ['h1' => false, 'h2' => false, 'h3' => false];
        $rows = [];
        foreach ($names as $code => $name) $rows[$code] = ['code' => $code, 'name' => $name, 'now' => null, 'h1' => null, 'h2' => null, 'h3' => null, 'peakIn' => null, 'startIn' => null];
        foreach ($z['frames'] as $i => $frame) {
            if (!isset($frame['ro'])) continue;
            $ro = $frame['ro'];
            $bucket = $i === $nowFrame ? 'now' : ($ro > 7.5 && $ro <= 67.5 ? 'h1' : ($ro > 67.5 && $ro <= 127.5 ? 'h2' : ($ro > 127.5 && $ro <= 187.5 ? 'h3' : null)));
            if ($bucket === null) continue;
            if ($bucket !== 'now') $have[$bucket] = true;
            foreach ($frame['zones'] ?? [] as $cell) {
                $code = (string) ($cell['pcode'] ?? '');
                if (!isset($rows[$code])) continue;
                $mm = round((float) ($cell['max_mm_hr'] ?? 0), 1);
                $r = &$rows[$code];
                if ($bucket === 'now') { $r['now'] = $mm; unset($r); continue; }
                $r[$bucket] = max((float) $r[$bucket], $mm);
                $in = (int) (round($ro / 5) * 5);
                if ($mm >= 0.5 && $r['startIn'] === null && (float) $r['now'] < 0.5) $r['startIn'] = $in;   // ฝนเริ่มในอีกกี่นาที (ตอนนี้ยังไม่ตก)
                if ($mm > max((float) $r['now'], $r['peak'] ?? 0)) { $r['peak'] = $mm; $r['peakIn'] = $in; }
                unset($r);
            }
        }
        foreach ($rows as &$r) foreach ($have as $k => $ok) if (!$ok) $r[$k] = null;
        unset($r);
        foreach ($z['accum']['zones'] ?? [] as $a) {
            $code = (string) ($a['pcode'] ?? '');
            if (isset($rows[$code])) { $rows[$code]['accum'] = round((float) ($a['max_mm'] ?? 0), 1); $rows[$code]['accumMean'] = round((float) ($a['mean_mm'] ?? 0), 1); }
        }
        $items = [];
        foreach ($rows as $r) {
            $next = max((float) $r['h1'], (float) $r['h2'], (float) $r['h3']);
            $r['next'] = $next; $r['levelNow'] = $rainLevel((float) $r['now']); $r['levelNext'] = $rainLevel($next);
            unset($r['peak']);
            $items[] = $r;
        }
        usort($items, fn($a, $b) => [$b['next'], $b['now']] <=> [$a['next'], $a['now']]);
        $frames = []; $imagePresent = null;
        foreach ($f['frames'] ?? [] as $frame) {
            if (!is_numeric($frame['time'] ?? null)) continue;
            $frames[] = ['t' => (int) $frame['time'], 'offset' => (int) ($frame['offset_min'] ?? 0), 'kind' => (string) ($frame['kind'] ?? '')];
            if ((int) ($frame['offset_min'] ?? -1) === 0) $imagePresent = (int) $frame['time'];
        }
        $lag = $present !== null ? max(0, (int) round(($clock - $present) / 60)) : null;
        $horizonMin = $horizon !== null ? (int) (floor($horizon / 15) * 15) : null;
        $b = $f['bounds'] ?? null;
        return [
            'base' => isset($f['base_time_local']) ? (string) $f['base_time_local'] : null, 'ageMin' => is_numeric($f['age_min'] ?? null) ? round((float) $f['age_min']) : null,
            'upstreamStale' => !empty($f['stale']),
            // lagMin = เรดาร์ล่าสุดของต้นทางเก่ากี่นาที · horizonMin = ผลคาดการณ์ครอบคลุมอีกกี่นาทีนับจากตอนนี้ · asOf = เวลาของภาพที่ใช้เป็น "ตอนนี้" (null = ไม่มีภาพใกล้เวลาปัจจุบัน)
            'radarAt' => $present !== null ? date('c', $present) : null, 'lagMin' => $lag, 'imageLagMin' => $imagePresent !== null ? max(0, (int) round(($clock - $imagePresent) / 60)) : null, 'horizonMin' => $horizonMin,
            'asOf' => $nowFrame !== null ? date('c', (int) $z['frames'][$nowFrame]['time']) : null, 'hours' => $have,
            'count' => count($items),
            'rainingNow' => count(array_filter($items, fn($it) => $it['levelNow'] >= 1)),
            'rainNext' => count(array_filter($items, fn($it) => $it['levelNext'] >= 1)),
            'heavyNext' => array_values(array_map(fn($it) => $it['name'], array_filter($items, fn($it) => $it['levelNext'] >= 3))),
            'starting' => array_values(array_map(fn($it) => ['name' => $it['name'], 'in' => $it['startIn'], 'mm' => $it['next']], array_filter($items, fn($it) => $it['startIn'] !== null && $it['levelNext'] >= 2))),
            'items' => $items, 'frames' => $frames,
            'bounds' => is_array($b) && count($b) === 2 ? [[round((float) $b[0][0], 5), round((float) $b[0][1], 5)], [round((float) $b[1][0], 5), round((float) $b[1][1], 5)]] : null,
            'levels' => [1 => 'ฝนเบา (< 2.5 มม./ชม.)', 2 => 'ฝนปานกลาง (2.5–10)', 3 => 'ฝนหนัก (10–50)', 4 => 'ฝนหนักมาก (> 50)'],
            'note' => 'ความแรงฝนสูงสุดในเขตจังหวัดจากภาพเรดาร์ (ไม่ใช่ทั้งจังหวัด) · "ตอนนี้" และชั่วโมงที่ 1–3 นับจากเวลาจริง ไม่ใช่จากรอบข้อมูลของต้นทาง — เมื่อต้นทางล่าช้า ช่วงปลายจะไม่มีค่า (null) · ช่วงล่วงหน้าเป็นผลคาดการณ์จากการเคลื่อนที่ของกลุ่มฝน คลาดเคลื่อนได้เมื่อฝนก่อตัวใหม่หรือสลายตัว · ไม่ใช่ประกาศของกรมอุตุนิยมวิทยา',
        ] + NC_CREDIT;
    }, 'ดึงผลคาดการณ์ฝนไม่สำเร็จ');
}

/* ---------------------------------------------------------------- จุดเดียว */
if ($src === 'point') {
    $lat = round((float) ($_GET['lat'] ?? 0) / 0.02) * 0.02; $lng = round((float) ($_GET['lng'] ?? 0) / 0.02) * 0.02;
    if ($lat < 4.1 || $lat > 22.4 || $lng < 90.8 || $lng > 110.4) apiFail(400, 'พิกัดอยู่นอกพื้นที่ของเรดาร์');
    $key = sprintf('%05d_%05d', (int) round($lat * 50), (int) round($lng * 50));
    apiCached("$cacheDir/nowcast/pt_$key.json", 300, function () use ($lat, $lng, $rainLevel, $cacheDir) {
        $d = json_decode(apiFetch(['p' => NC_BASE . '/api/forecast?lat=' . $lat . '&lon=' . $lng], 20)['p'] ?? '', true);
        if (!is_array($d['timeline'] ?? null)) return null;
        // เวลาของแต่ละช่วงมาจาก time_utc ของต้นทาง · "ตอนนี้" = ช่วงที่ใกล้นาฬิกาจริงที่สุด (ห่างไม่เกิน 22 นาที) ไม่ใช่ offset 0 ของต้นทาง
        $clock = time(); $line = []; $now = null; $nowT = null; $next = 0.0; $startIn = null; $present = null; $last = null;
        foreach ($d['timeline'] as $p) {
            $t = strtotime((string) ($p['time_utc'] ?? ''));
            if (!$t) continue;
            $mm = round((float) ($p['mm_hr'] ?? 0), 1);
            $line[] = ['t' => $t, 'offset' => (int) ($p['offset_min'] ?? 0), 'mm' => $mm, 'level' => $rainLevel($mm)];
            if ((int) ($p['offset_min'] ?? -1) === 0) $present = $t;
            if (abs($t - $clock) <= 22 * 60 && ($nowT === null || abs($t - $clock) < abs($nowT - $clock))) { $nowT = $t; $now = $mm; }
            $last = $last === null ? $t : max($last, $t);
        }
        if (!$line) return null;
        foreach ($line as $x) {
            if ($x['t'] - $clock <= 7.5 * 60) continue;
            $next = max($next, $x['mm']);
            if ($startIn === null && $x['mm'] >= 0.5) $startIn = (int) (round(($x['t'] - $clock) / 300) * 5);
        }
        if (random_int(1, 30) === 1) foreach (glob("$cacheDir/nowcast/pt_*.json*") ?: [] as $old) if (time() - filemtime($old) > 3600) @unlink($old);
        return ['lat' => $lat, 'lng' => $lng, 'now' => $now, 'next' => $next, 'levelNow' => $rainLevel((float) $now), 'levelNext' => $rainLevel($next),
            'startIn' => (float) $now < 0.5 ? $startIn : null,
            'radarAt' => $present !== null ? date('c', $present) : null,
            'lagMin' => $present !== null ? max(0, (int) round(($clock - $present) / 60)) : null, 'horizonMin' => max(0, (int) (floor(($last - $clock) / 900) * 15)),
            'timeline' => $line,
            'note' => 'ความแรงฝนที่จุดนี้จากภาพเรดาร์และผลคาดการณ์ 3 ชม. — ไม่ใช่ประกาศของกรมอุตุนิยมวิทยา'] + NC_CREDIT;
    }, 'ดึงผลคาดการณ์ฝนของจุดนี้ไม่สำเร็จ');
}

apiFail(400, 'ระบุ src=provinces, src=point&lat=&lng= หรือ frame=<เวลา>');
