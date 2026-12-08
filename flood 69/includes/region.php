<?php
/**
 * ข้อมูลระดับภูมิภาค CLMTV (กัมพูชา ลาว เมียนมา ไทย เวียดนาม) — ใช้ร่วมกันระหว่าง api/region.php และ tools/build-region.php
 *
 *   regionMekong()            ระดับน้ำแม่น้ำโขงสายหลัก 24 สถานี + พยากรณ์ 5 วัน (MRC Regional Flood and Drought Management Centre)
 *   regionTrade($dir)         การค้าชายแดนไทยรายเดือนแยกประเทศ (กรมการค้าต่างประเทศ) + การค้ารวมรายคู่ประเทศ (UN Comtrade)
 *   regionInfra()             โรงไฟฟ้า เขื่อน ด่านพรมแดน โรงผลิตน้ำประปา จาก OpenStreetMap
 *   regionLinesCountry($cc)   สายส่งไฟฟ้าแรงสูง ≥ 100 kV ของประเทศหนึ่ง จาก OpenStreetMap
 *   regionCorridors()         แนวทางหลวงเอเชีย (ระเบียงเศรษฐกิจ) จาก OpenStreetMap
 *   regionSettlements()       จำนวนเมือง/หมู่บ้านต่อช่องกริด จาก OpenStreetMap (ตัวแทนของการมีผู้อยู่อาศัย)
 *   regionNight($dir, ...)    แสงไฟกลางคืนรายวันต่อช่องกริด (NASA Black Marble ผ่าน GIBS) + ดัชนีแสงลด/ไม่นิ่ง/ชุมชนที่มืด
 *
 * ทุกฟังก์ชันคืน array หรือ null เมื่อต้นทางใช้ไม่ได้ · ต้องโหลด includes/api-cache.php มาก่อน
 */
const REGION_S = 5.5, REGION_W = 92.0, REGION_N = 28.75, REGION_E = 110.0;
const REGION_CELL = 0.25;                                   // องศาต่อช่องกริด (~27 กม.)
const REGION_COLS = 72, REGION_ROWS = 93;                   // (110-92)/0.25 · (28.75-5.5)/0.25
const REGION_COUNTRIES = ['KH' => 'กัมพูชา', 'LA' => 'ลาว', 'MM' => 'เมียนมา', 'TH' => 'ไทย', 'VN' => 'เวียดนาม'];
const REGION_OSM_CREDIT = '© ผู้ร่วมสร้าง OpenStreetMap (ODbL)';

/* ------------------------------------------------------------------ ตัวช่วย ------------------------------------------------------------------ */

function regionCell(float $lat, float $lng): int {
    if ($lat < REGION_S || $lat >= REGION_N || $lng < REGION_W || $lng >= REGION_E) return -1;
    return (int) floor(($lat - REGION_S) / REGION_CELL) * REGION_COLS + (int) floor(($lng - REGION_W) / REGION_CELL);
}

/**
 * ขอบเขตประเทศจาก config/region-countries.json (สร้างด้วย php tools/build-region.php countries)
 * ใช้บอกว่าจุดอยู่ในประเทศใด — คำถาม Overpass ทั้งหมดใช้กรอบสี่เหลี่ยม ไม่ใช้ area ของ Overpass (ซึ่งมักแน่นและบางเซิร์ฟเวอร์ไม่มี)
 */
function regionCountries(): array {
    static $data = null;
    if ($data === null) $data = json_decode((string) @file_get_contents(__DIR__ . '/../config/region-countries.json'), true)['countries'] ?? [];
    return $data;
}

function regionCountryOf(float $lat, float $lng): ?string {
    foreach (regionCountries() as $cc => $c) {
        [$s, $w, $n, $e] = $c['bbox'];
        if ($lat < $s || $lat > $n || $lng < $w || $lng > $e) continue;
        foreach ($c['polys'] as $poly) {
            $in = false;
            for ($i = 0, $j = count($poly) - 2; $i < count($poly); $i += 2) {       // poly = [lat, lng, lat, lng, ...]
                $yi = $poly[$i]; $xi = $poly[$i + 1]; $yj = $poly[$j]; $xj = $poly[$j + 1];
                if ((($yi > $lat) !== ($yj > $lat)) && ($lng < ($xj - $xi) * ($lat - $yi) / ($yj - $yi) + $xi)) $in = !$in;
                $j = $i;
            }
            if ($in) return $cc;
        }
    }
    return null;
}

/** กรอบสี่เหลี่ยมของประเทศ ตัดให้อยู่ในกรอบภูมิภาค — "ใต้,ตะวันตก,เหนือ,ตะวันออก" สำหรับ Overpass */
function regionBbox(array $c): string {
    [$s, $w, $n, $e] = $c['bbox'];
    return implode(',', [max(REGION_S, $s), max(REGION_W, $w), min(REGION_N, $n), min(REGION_E, $e)]);
}

/** ขอบเขตประเทศจาก Nominatim (รูปหลายเหลี่ยมที่ลดจุดแล้ว) — ใช้ตอนสร้างไฟล์ config/region-countries.json */
function regionBuildCountries(): ?array {
    $names = ['KH' => 'Cambodia', 'LA' => 'Laos', 'MM' => 'Myanmar', 'TH' => 'Thailand', 'VN' => 'Vietnam'];
    $out = [];
    foreach ($names as $cc => $name) {
        $url = 'https://nominatim.openstreetmap.org/search?' . http_build_query(['country' => $name, 'countrycodes' => strtolower($cc), 'featuretype' => 'country',
            'polygon_geojson' => 1, 'polygon_threshold' => 0.01, 'format' => 'jsonv2', 'limit' => 1]);
        $res = json_decode(apiFetch(['n' => $url], 40)['n'] ?? '', true);
        $g = $res[0]['geojson'] ?? null;
        if (!$g || ($res[0]['osm_type'] ?? '') !== 'relation') return null;
        $polys = [];
        foreach ($g['type'] === 'Polygon' ? [$g['coordinates']] : $g['coordinates'] as $poly) {
            $ring = $poly[0];                                                           // วงนอกเท่านั้น
            if (count($ring) < 12) continue;                                            // เกาะเล็ก
            $flat = [];
            foreach ($ring as $p) { $flat[] = round($p[1], 3); $flat[] = round($p[0], 3); }
            $polys[] = $flat;
        }
        if (!$polys) return null;
        $lats = []; $lngs = [];
        foreach ($polys as $flat) for ($i = 0; $i < count($flat); $i += 2) { $lats[] = $flat[$i]; $lngs[] = $flat[$i + 1]; }
        $out[$cc] = ['name' => $name, 'osm' => 'relation/' . $res[0]['osm_id'], 'bbox' => [min($lats), min($lngs), max($lats), max($lngs)], 'polys' => $polys];
        sleep(2);                                                                       // Nominatim: ไม่เกิน 1 คำขอต่อวินาที
    }
    return ['builtAt' => date('c'), 'countries' => $out,
        'note' => 'ขอบเขตประเทศแบบลดจุด (~1 กม.) รวมน่านน้ำอาณาเขตตามความสัมพันธ์ใน OpenStreetMap · polys = [[lat, lng, lat, lng, ...], ...] · bbox = [ใต้, ตะวันตก, เหนือ, ตะวันออก] · ใช้จัดจุดเข้าประเทศเท่านั้น ไม่ใช่เส้นเขตแดนทางการ',
        'credit' => REGION_OSM_CREDIT . ' ผ่าน Nominatim'];
}

/** จำนวนครั้งที่ลองเรียก Overpass ต่อคำถาม (เว็บ = 1 · สคริปต์บรรทัดคำสั่งตั้งให้มากขึ้นได้) */
function regionTries(?int $set = null): int {
    static $tries = 1;
    if ($set !== null) $tries = max(1, $set);
    return $tries;
}

/** เรียก Overpass API (เซิร์ฟเวอร์หลัก แล้วสลับไปเซิร์ฟเวอร์สำรองเมื่อแน่น) — คืน elements หรือ null · $csv = true คืนข้อความดิบ (ผลแบบ out:csv) */
function regionOverpass(string $query, int $timeout = 170, bool $csv = false): array|string|null {
    $hosts = ['https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter'];
    for ($try = 0; $try < regionTries() * count($hosts); $try++) {
        if ($try >= count($hosts)) sleep(15);
        $ch = curl_init($hosts[$try % count($hosts)]);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query(['data' => $query]),
            CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => API_UA]);
        $raw = curl_exec($ch);
        $ok = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && is_string($raw) && $raw !== '';
        unset($ch);
        if (!$ok) continue;
        if ($csv) { if (!str_starts_with(ltrim($raw), '<')) return $raw; continue; }
        $json = json_decode($raw, true);
        unset($raw);
        if (is_array($json['elements'] ?? null) && !str_contains((string) ($json['remark'] ?? ''), 'error')) return $json['elements'];
    }
    return null;
}

/** ลดจุดของเส้นด้วย Douglas–Peucker (ไม่เรียกซ้ำ) · $pts = [[lat, lng], ...] · $tol หน่วยองศา */
function regionSimplify(array $pts, float $tol): array {
    $n = count($pts);
    if ($n < 3) return $pts;
    $keep = array_fill(0, $n, false);
    $keep[0] = $keep[$n - 1] = true;
    $stack = [[0, $n - 1]];
    while ($stack) {
        [$a, $b] = array_pop($stack);
        if ($b - $a < 2) continue;
        [$ay, $ax] = $pts[$a]; [$by, $bx] = $pts[$b];
        $dx = $bx - $ax; $dy = $by - $ay; $len2 = $dx * $dx + $dy * $dy;
        $max = 0.0; $at = -1;
        for ($i = $a + 1; $i < $b; $i++) {
            [$py, $px] = $pts[$i];
            if ($len2 == 0.0) $d = hypot($px - $ax, $py - $ay);
            else {
                $t = max(0.0, min(1.0, (($px - $ax) * $dx + ($py - $ay) * $dy) / $len2));
                $d = hypot($px - ($ax + $t * $dx), $py - ($ay + $t * $dy));
            }
            if ($d > $max) { $max = $d; $at = $i; }
        }
        if ($max > $tol && $at > 0) { $keep[$at] = true; $stack[] = [$a, $at]; $stack[] = [$at, $b]; }
    }
    $out = [];
    foreach ($pts as $i => $p) if ($keep[$i]) $out[] = $p;
    return $out;
}

/** ต่อท่อนเส้นที่ปลายชนกันให้เป็นเส้นยาว (ปลายตรงกันที่ทศนิยม 5 ตำแหน่ง) */
function regionMergeLines(array $lines): array {
    $key = fn($p) => sprintf('%.5f,%.5f', $p[0], $p[1]);
    $ends = [];
    foreach ($lines as $i => $l) { $ends[$key($l[0])][] = $i; $ends[$key($l[count($l) - 1])][] = $i; }
    $used = []; $out = [];
    foreach ($lines as $i => $l) {
        if (isset($used[$i])) continue;
        $used[$i] = true;
        $chain = $l;
        foreach ([false, true] as $front) {
            while (true) {
                $tip = $front ? $chain[0] : $chain[count($chain) - 1];
                $next = null;
                foreach ($ends[$key($tip)] ?? [] as $j) if (!isset($used[$j])) { $next = $j; break; }
                if ($next === null) break;
                $used[$next] = true;
                $seg = $lines[$next];
                if ($key($seg[0]) !== $key($tip)) $seg = array_reverse($seg);     // ให้ท่อนใหม่เริ่มที่ปลายของเส้นเดิม
                array_shift($seg);
                if ($front) $chain = array_merge(array_reverse($seg), $chain); else $chain = array_merge($chain, $seg);
            }
        }
        $out[] = $chain;
    }
    return $out;
}

function regionFlat(array $pts, int $dp = 4): array {
    $flat = [];
    foreach ($pts as $p) { $flat[] = round($p[0], $dp); $flat[] = round($p[1], $dp); }
    return $flat;
}

/** ชื่อของสิ่งใน OSM: ไทย → อังกฤษ → ชื่อท้องถิ่น */
function regionName(array $tags): array {
    $local = trim((string) ($tags['name'] ?? ''));
    $name = trim((string) ($tags['name:th'] ?? '')) ?: (trim((string) ($tags['name:en'] ?? '')) ?: $local);
    return [$name !== '' ? mb_substr($name, 0, 90) : null, $local !== '' && $local !== $name ? mb_substr($local, 0, 90) : null];
}

/* ------------------------------------------------------------------ แม่น้ำโขง (MRC) ------------------------------------------------------------------ */

/**
 * สถานีมาจาก config/mekong-stations.json (พิกัดและรหัสตามทะเบียนของ MRC) · ระดับน้ำและพยากรณ์ดึงทีละสถานี ครั้งละ 6 สถานี
 * ต้นทางเผยแพร่ค่าที่วัดเวลา 07:00 น. วันละครั้ง พร้อมพยากรณ์ 5 วัน (ฤดูน้ำหลาก มิ.ย.–ต.ค.) ระดับเตือน/ระดับท่วมเป็นของแต่ละสถานี
 */
function regionMekong(): ?array {
    $stations = json_decode((string) @file_get_contents(__DIR__ . '/../config/mekong-stations.json'), true)['stations'] ?? null;
    if (!is_array($stations) || !$stations) return null;
    $raw = [];
    foreach (array_chunk($stations, 6) as $chunk) {
        $urls = [];
        foreach ($chunk as $s) $urls[$s['code']] = 'https://ffw.mrcmekong.org/fetch_stforecast.php?StCode=' . rawurlencode($s['code']);
        $raw += apiFetch($urls, 20);
    }
    if (count($raw) < 6) return null;
    $num = fn($v) => is_numeric($v) ? round((float) $v, 2) : null;
    $items = []; $count = ['flood' => 0, 'alarm' => 0, 'near' => 0, 'normal' => 0, 'none' => 0]; $latest = '';
    foreach ($stations as $s) {
        $obs = []; $fc = []; $flood = $num($s['flood'] ?? null); $alarm = $num($s['alarm'] ?? null); $avg = null; $today = null;
        if (preg_match_all('/\{([^{}]*)\}/', $raw[$s['code']] ?? '', $rows)) {
            foreach ($rows[1] as $row) {
                if (!preg_match('/date_gmt:\s*"(\d{4}-\d{2}-\d{2})"/', $row, $d)) continue;
                $get = fn($k) => preg_match('/(?:^|,)\s*' . $k . ':\s*(-?[\d.]+)/', $row, $m) ? (float) $m[1] : null;
                $val = $get('val');
                if ($get('ft') > 0) $flood = $num($get('ft'));
                if ($get('as') > 0) $alarm = $num($get('as'));
                if ($val === null || $val == 0.0) continue;                         // 0 = ต้นทางไม่มีค่า
                $isToday = $get('P') !== null;
                $forecast = !$isToday && $today !== null;                           // แถวหลังค่าของวันนี้ = พยากรณ์
                if ($forecast) $fc[] = ['d' => $d[1], 'v' => $num($val)];
                else { $obs[] = ['d' => $d[1], 'v' => $num($val)]; $avg = $get('av') > 0 ? $num($get('av')) : $avg; }
                if ($isToday) $today = $d[1];
            }
        }
        $last = $obs ? $obs[count($obs) - 1] : null;
        $level = $last['v'] ?? null;
        $status = 'none'; $hazard = null; $peak = null;
        if ($level !== null && $flood !== null && $alarm !== null && $flood > $alarm) {
            $hazard = round(max(0, min(1.5, ($level - $alarm) / ($flood - $alarm))), 2);
            foreach ($fc as $f) if ($peak === null || $f['v'] > $peak['v']) $peak = $f;
            $status = $level >= $flood ? 'flood' : ($level >= $alarm ? 'alarm' : ((($alarm - $level) <= 1.0 || ($peak && $peak['v'] >= $alarm)) ? 'near' : 'normal'));
        } elseif ($level !== null) $status = 'normal';
        $count[$status]++;
        if ($last && $last['d'] > $latest) $latest = $last['d'];
        $prev = count($obs) > 1 ? $obs[count($obs) - 2]['v'] : null;
        $items[] = ['code' => $s['code'], 'name' => $s['th'], 'nameEn' => $s['name'], 'country' => $s['country'], 'river' => $s['river'] ?? 'โขง', 'order' => (int) $s['order'],
            'lat' => (float) $s['lat'], 'lng' => (float) $s['lng'], 'level' => $level, 'date' => $last['d'] ?? null, 'datum' => $s['datum'] ?? 'gauge',
            'alarm' => $alarm, 'flood' => $flood, 'toAlarm' => $level !== null && $alarm !== null ? round($alarm - $level, 2) : null, 'hazard' => $hazard, 'status' => $status,
            'avg' => $avg, 'vsAvg' => $level !== null && $avg !== null ? round($level - $avg, 2) : null,
            'change' => $level !== null && $prev !== null ? round($level - $prev, 2) : null,
            'peak' => $peak, 'obs' => $obs, 'forecast' => $fc,
            'sourceUrl' => 'https://ffw.mrcmekong.org/stations.php?StCode=' . rawurlencode($s['code']) . '&StName=' . rawurlencode($s['name'])];
    }
    if ($count['none'] === count($items)) return null;
    return ['count' => count($items), 'latest' => $latest ?: null, 'byStatus' => $count, 'items' => $items,
        'statuses' => ['flood' => 'ถึงระดับท่วม', 'alarm' => 'ถึงระดับเตือน', 'near' => 'ใกล้ระดับเตือน', 'normal' => 'ปกติ', 'none' => 'ไม่มีค่า'],
        'note' => 'ระดับน้ำวัดเวลา 07:00 น. วันละครั้ง หน่วยเมตรเทียบศูนย์เสาวัดของแต่ละสถานี (สถานีในจีนเป็นเมตรเหนือระดับน้ำทะเล) — เทียบข้ามสถานีด้วยระยะถึงระดับเตือน ไม่ใช่ค่าเมตร · "ใกล้ระดับเตือน" = ต่ำกว่าระดับเตือนไม่เกิน 1 ม. หรือพยากรณ์ 5 วันถึงระดับเตือน · ไม่ใช่ประกาศเตือนภัยทางการ',
        'credit' => 'ระดับน้ำและพยากรณ์แม่น้ำโขง: Mekong River Commission — Regional Flood and Drought Management Centre', 'creditUrl' => 'https://ffw.mrcmekong.org/'];
}

/* ------------------------------------------------------------------ การค้า ------------------------------------------------------------------ */

const REGION_TH_MONTHS = ['มกราคม' => 1, 'กุมภาพันธ์' => 2, 'มีนาคม' => 3, 'เมษายน' => 4, 'พฤษภาคม' => 5, 'มิถุนายน' => 6, 'กรกฎาคม' => 7, 'สิงหาคม' => 8, 'กันยายน' => 9, 'ตุลาคม' => 10, 'พฤศจิกายน' => 11, 'ธันวาคม' => 12];
const REGION_PARTNERS = [116 => 'KH', 418 => 'LA', 104 => 'MM', 704 => 'VN', 458 => 'MY', 156 => 'CN'];

/** แปลงไฟล์ CSV การค้าชายแดนรายเดือนของกรมการค้าต่างประเทศ (มีสองรูปแบบตาราง และมีทั้ง UTF-8 กับ TIS-620) → ล้านบาทต่อประเทศ */
function regionDftCsv(string $csv): ?array {
    if (!mb_check_encoding($csv, 'UTF-8')) $csv = (string) @iconv('TIS-620', 'UTF-8//IGNORE', $csv);
    $csv = preg_replace('/^\xEF\xBB\xBF/', '', $csv);
    $country = function (string $name): ?string {
        $name = trim($name);
        if ($name === '') return null;
        if (str_contains($name, 'มาเลเซีย')) return 'MY';
        if (str_contains($name, 'ลาว')) return 'LA';
        if (str_contains($name, 'เมียนมา') || str_contains($name, 'พม่า')) return 'MM';
        if (str_contains($name, 'กัมพูชา')) return 'KH';
        if (str_contains($name, 'การค้าชายแดน')) return 'ALL';
        return null;
    };
    $val = fn($v) => is_numeric($n = str_replace([',', ' '], '', (string) $v)) ? round((float) $n, 2) : null;
    $lines = array_values(array_filter(array_map(fn($l) => str_getcsv($l, ',', '"', ''), preg_split('/\r\n|\r|\n/', trim($csv))), fn($r) => is_array($r) && count($r) >= 3));
    if (count($lines) < 3) return null;
    $head = $lines[0]; $out = [];
    if (str_contains((string) ($head[1] ?? ''), 'ประเภท')) {                          // รูปแบบยาว: ประเทศ, ประเภทการค้า, มูลค่า
        foreach (array_slice($lines, 1) as $r) {
            $c = $country((string) $r[0]); $v = $val($r[2]);
            if ($c === null || $v === null) continue;
            $type = trim((string) $r[1]);
            $k = str_contains($type, 'ส่งออก') ? 'export' : (str_contains($type, 'นำเข้า') ? 'import' : (str_contains($type, 'รวม') ? 'total' : null));
            if ($k) $out[$c][$k] = $v;
        }
    } else {                                                                          // รูปแบบกว้าง: ประเทศ, รวม, รวมสะสม, ส่งออก, ส่งออกสะสม, นำเข้า, นำเข้าสะสม, ...
        foreach (array_slice($lines, 1) as $r) {
            $c = $country((string) $r[0]);
            if ($c === null || count($r) < 6) continue;
            [$t, $e, $i] = [$val($r[1]), $val($r[3]), $val($r[5])];
            if ($t === null || $e === null || $i === null) continue;
            $out[$c] = ['total' => $t, 'export' => $e, 'import' => $i];
        }
    }
    foreach ($out as $c => $row) if (!isset($row['total'], $row['export'], $row['import'])) unset($out[$c]);
    // ตรวจผลรวม: ส่งออก + นำเข้า ต้องใกล้กับมูลค่ารวม ไม่งั้นถือว่าอ่านคอลัมน์ผิด
    foreach ($out as $row) if (abs($row['export'] + $row['import'] - $row['total']) > max(1.0, $row['total'] * 0.01)) return null;
    return count($out) >= 3 ? $out : null;
}

/**
 * $dir = โฟลเดอร์แคชย่อย · รอบหนึ่งดึงไฟล์ของกรมการค้าต่างประเทศไม่เกิน 1 ไฟล์ (ต้นทางกำหนด Crawl-delay 10 วินาที)
 * และ UN Comtrade ไม่เกิน 2 เดือน (ช่องทางสาธารณะรับได้ครั้งละเดือนเดียว ราว 1 คำขอต่อวินาที) — เดือนที่ได้แล้วจำถาวร
 */
function regionTrade(string $dir): ?array {
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $pending = 0;

    /* --- การค้าชายแดนรายเดือน (ล้านบาท) --- */
    $pkgFile = "$dir/dft_package.json";
    if (!is_file($pkgFile) || time() - filemtime($pkgFile) > 6 * 3600) {
        $pkg = json_decode(apiFetch(['p' => 'https://data.go.th/api/3/action/package_show?id=mt7'], 25)['p'] ?? '', true);
        if (is_array($pkg['result']['resources'] ?? null)) @file_put_contents($pkgFile, json_encode($pkg['result'], JSON_UNESCAPED_UNICODE), LOCK_EX);
        elseif (is_file($pkgFile)) @touch($pkgFile);
    }
    $pkg = json_decode((string) @file_get_contents($pkgFile), true) ?: [];
    $border = []; $fetched = false;
    $resources = $pkg['resources'] ?? [];
    usort($resources, fn($a, $b) => strcmp((string) ($b['created'] ?? ''), (string) ($a['created'] ?? '')));
    foreach ($resources as $r) {
        $id = (string) ($r['id'] ?? ''); $url = (string) ($r['url'] ?? '');
        if (!preg_match('/^[a-f0-9-]{36}$/', $id) || !preg_match('#^https://gdcatalog\.dft\.go\.th/dataset/[a-f0-9-]+/resource/[a-f0-9-]+/download/[^/?\#]+$#', $url)) continue;
        if (!preg_match('/(' . implode('|', array_keys(REGION_TH_MONTHS)) . ')\s*(25\d\d)/u', (string) ($r['name'] ?? ''), $m)) continue;
        $period = sprintf('%04d-%02d', (int) $m[2] - 543, REGION_TH_MONTHS[$m[1]]);
        $stamp = (string) ($r['last_modified'] ?? $r['created'] ?? '');
        $file = "$dir/dft_$id.json";
        $have = json_decode((string) @file_get_contents($file), true);
        if (!is_array($have) || ($have['stamp'] ?? '') !== $stamp) {
            if ($fetched) { $pending++; if (!is_array($have)) continue; }
            else {
                $fetched = true;
                $rows = regionDftCsv(apiFetch(['c' => $url], 25)['c'] ?? '');
                if ($rows) { $have = ['period' => $period, 'stamp' => $stamp, 'rows' => $rows]; @file_put_contents($file, json_encode($have, JSON_UNESCAPED_UNICODE), LOCK_EX); }
                elseif (!is_array($have)) { $pending++; continue; }
            }
        }
        $border[$period] = $have['rows'];
    }
    ksort($border);

    /* --- การค้ารวมรายคู่ประเทศ (ดอลลาร์สหรัฐ) ผู้รายงาน: ไทย --- */
    $bilateral = []; $calls = 0;
    for ($i = 2; $i <= 16; $i++) {
        $period = date('Ym', strtotime("first day of -$i month"));
        $file = "$dir/ct_764_$period.json";
        $have = json_decode((string) @file_get_contents($file), true);
        $emptyFresh = is_array($have) && !empty($have['empty']) && time() - (int) ($have['at'] ?? 0) < 86400;
        if (!is_array($have) || (!empty($have['empty']) && !$emptyFresh)) {
            if ($calls >= 2) { if (!is_array($have)) $pending++; continue; }
            if ($calls++ > 0) usleep(2500000);
            $res = json_decode(apiFetch(['c' => "https://comtradeapi.un.org/public/v1/preview/C/M/HS?reporterCode=764&period=$period&partnerCode=" . implode(',', array_keys(REGION_PARTNERS)) . '&cmdCode=TOTAL&flowCode=X,M'], 25)['c'] ?? '', true);
            if (!is_array($res['data'] ?? null)) { $pending++; continue; }                // ต้นทางไม่ตอบ/เกินอัตรา — รอบหน้าลองใหม่
            $rows = [];
            foreach ($res['data'] as $d) {
                $c = REGION_PARTNERS[(int) ($d['partnerCode'] ?? 0)] ?? null; $flow = (string) ($d['flowCode'] ?? '');
                if ($c === null || !in_array($flow, ['X', 'M'], true) || !is_numeric($d['primaryValue'] ?? null)) continue;
                if ((int) ($d['partner2Code'] ?? 0) !== 0 || (int) ($d['motCode'] ?? 0) !== 0 || (string) ($d['customsCode'] ?? 'C00') !== 'C00') continue;
                $rows[$c][$flow === 'X' ? 'export' : 'import'] = round((float) $d['primaryValue'] / 1e6, 2);   // ล้านดอลลาร์
            }
            $have = $rows ? ['period' => $period, 'rows' => $rows] : ['empty' => true, 'at' => time()];
            @file_put_contents($file, json_encode($have), LOCK_EX);
        }
        if (!empty($have['rows'])) $bilateral[substr($period, 0, 4) . '-' . substr($period, 4)] = $have['rows'];
    }
    ksort($bilateral);
    if (!$border && !$bilateral) return null;

    $periods = array_keys($border); $lastP = $periods ? $periods[count($periods) - 1] : null;
    $yoy = [];
    if ($lastP) {
        $prevP = ((int) substr($lastP, 0, 4) - 1) . substr($lastP, 4);
        foreach ($border[$lastP] as $c => $row) {
            $before = $border[$prevP][$c]['total'] ?? null;
            $yoy[$c] = $before ? round(($row['total'] - $before) / $before * 100, 1) : null;
        }
    }
    return ['pending' => $pending,
        'border' => ['unit' => 'ล้านบาท', 'latest' => $lastP, 'yoy' => $yoy, 'months' => $border,
            'credit' => 'มูลค่าการค้าชายแดน: กรมการค้าต่างประเทศ (รวบรวมจากข้อมูลกรมศุลกากร) ผ่าน data.go.th', 'creditUrl' => 'https://data.go.th/dataset/mt7'],
        'bilateral' => ['unit' => 'ล้านดอลลาร์สหรัฐ', 'reporter' => 'TH', 'latest' => $bilateral ? array_key_last($bilateral) : null, 'months' => $bilateral,
            'credit' => 'การค้าระหว่างประเทศรายเดือน: UN Comtrade (ไทยเป็นผู้รายงาน · ส่งออก FOB นำเข้า CIF)', 'creditUrl' => 'https://comtradeplus.un.org/'],
        'countries' => REGION_COUNTRIES + ['MY' => 'มาเลเซีย', 'CN' => 'จีน', 'ALL' => 'รวมทุกประเทศ'],
        'note' => 'การค้าชายแดน = สินค้าที่ผ่านด่านศุลกากรชายแดนทางบกของไทย แยกตามประเทศเพื่อนบ้าน (ยังไม่มีข้อมูลเปิดรายด่านที่ครอบคลุมทุกจังหวัด) · การค้าระหว่างประเทศ = การค้าทั้งหมดทุกช่องทาง ข้อมูลช้ากว่าปัจจุบัน 2–6 เดือน'
            . ($pending ? " · กำลังทยอยดึงข้อมูลย้อนหลังอีก $pending รายการ" : '')];
}

/* ------------------------------------------------------------------ การค้ารายด่าน / รายจังหวัด (ชุดข้อมูลเปิดของจังหวัดชายแดน) ------------------------------------------------------------------ */

const REGION_TH_MONTH_ABBR = ['ม.ค.' => 1, 'ก.พ.' => 2, 'มี.ค.' => 3, 'เม.ย.' => 4, 'พ.ค.' => 5, 'มิ.ย.' => 6, 'ก.ค.' => 7, 'ส.ค.' => 8, 'ก.ย.' => 9, 'ต.ค.' => 10, 'พ.ย.' => 11, 'ธ.ค.' => 12];

function regionThaiMonth(string $s): ?int {
    $s = str_replace(['ฏ', ' ', "\u{00a0}"], ['ฎ', '', ''], trim($s));              // บางไฟล์สะกด "กรกฏาคม"
    foreach (REGION_TH_MONTHS as $name => $n) if (str_starts_with($s, $name)) return $n;
    return REGION_TH_MONTH_ABBR[$s] ?? null;
}

/** CSV (UTF-8 หรือ TIS-620) → [หัวคอลัมน์ที่ตัดช่องว่างแล้ว, แถวข้อมูล] */
function regionCsvTable(string $csv): ?array {
    if (!mb_check_encoding($csv, 'UTF-8')) $csv = (string) @iconv('TIS-620', 'UTF-8//IGNORE', $csv);
    $csv = preg_replace('/^\xEF\xBB\xBF/', '', $csv);
    $rows = array_map(fn($l) => str_getcsv($l, ',', '"', ''), preg_split('/\r\n|\r|\n/', trim($csv)));
    foreach ($rows as $i => $r) {
        if (count(array_filter($r, fn($v) => trim((string) $v) !== '')) < 2) continue;
        return [array_map(fn($h) => str_replace([' ', "\u{00a0}", "\u{feff}"], '', (string) $h), $r), array_slice($rows, $i + 1)];
    }
    return null;
}

function regionFlow(string $t): ?string {
    if (str_contains($t, 'ดุล')) return null;
    if (str_contains($t, 'ส่งออก') || str_contains($t, 'ขาออก') || str_contains($t, 'แดนออก')) return 'export';
    if (str_contains($t, 'นำเข้า') || str_contains($t, 'ขาเข้า') || str_contains($t, 'แดนเข้า')) return 'import';
    return str_contains($t, 'รวม') ? 'total' : null;
}

/**
 * ไฟล์หนึ่งของแหล่งหนึ่ง → รายการข้อเท็จจริง [place, period, cat (border|transit), flow (total|export|import), ล้านบาท, lat, lng]
 * $src = รายการใน config/border-trade-sources.json · $res = ทรัพยากรของแหล่งนั้น (กำหนด type/place ตายตัวได้เมื่อไฟล์ไม่มีคอลัมน์บอก)
 */
function regionCpFacts(array $src, array $res, string $csv): ?array {
    $table = regionCsvTable($csv);
    if (!$table) return null;
    [$head, $rows] = $table;
    $col = function (?string $needle) use ($head): ?int {
        if ($needle === null) return null;
        $n = str_replace(' ', '', $needle);
        foreach ($head as $i => $h) if ($h === $n) return $i;                           // ตรงทั้งคำก่อน ("ประเภท" ไม่ใช่ "ประเภทการค้า")
        foreach ($head as $i => $h) if ($n !== '' && mb_stripos($h, $n) !== false) return $i;
        return null;
    };
    $c = $src['cols'] ?? [];
    $iy = $col($c['year'] ?? null);
    if ($iy === null) return null;
    $im = $col($c['month'] ?? null); $ip = $col($c['place'] ?? null); $it = $col($c['type'] ?? null); $ic = $col($c['cat'] ?? null);
    $ilat = $col($c['lat'] ?? null); $ilng = $col($c['lng'] ?? null);
    $wide = [];
    foreach (['total', 'export', 'import'] as $flow) if (($i = $col($c[$flow] ?? null)) !== null) $wide[$flow] = $i;
    $iv = $col($c['value'] ?? null);
    if (!$wide && $iv === null) return null;
    if (isset($c['month']) && $im === null) return null;                                // โครงตารางเปลี่ยน — ไม่เดาคอลัมน์
    $scale = ($src['unit'] ?? 'mbaht') === 'baht' ? 1e-6 : 1.0;
    $num = fn($v) => is_numeric($n = str_replace([',', ' ', "\u{00a0}"], '', (string) $v)) ? (float) $n : null;
    $facts = [];
    foreach ($rows as $r) {
        if (!preg_match('/(2[45]\d\d|20\d\d)/', (string) ($r[$iy] ?? ''), $m)) continue;
        $year = (int) $m[1];
        if ($year > 2400) $year -= 543;
        $month = null;
        if ($im !== null) {
            $month = regionThaiMonth((string) ($r[$im] ?? ''));
            if ($month === null) continue;
            if (($src['yearType'] ?? '') === 'fiscal' && $month >= 10) $year--;            // ปีงบประมาณเริ่มตุลาคมของปีก่อน
        }
        $period = $month !== null ? sprintf('%04d-%02d', $year, $month) : (string) $year;
        $place = $res['place'] ?? ($ip !== null ? trim((string) ($r[$ip] ?? '')) : '*');
        if ($place === '') continue;
        $typeText = $it !== null ? (string) ($r[$it] ?? '') : '';
        $cat = ($ic !== null && str_contains((string) ($r[$ic] ?? ''), 'ผ่านแดน')) || str_contains($typeText, 'ผ่านแดน') ? 'transit' : 'border';
        $lat = $ilat !== null ? $num($r[$ilat] ?? null) : null; $lng = $ilng !== null ? $num($r[$ilng] ?? null) : null;
        if ($wide) {
            foreach ($wide as $flow => $i) if (($v = $num($r[$i] ?? null)) !== null) $facts[] = [$place, $period, $cat, $flow, $v * $scale, $lat, $lng];
            continue;
        }
        $flow = $res['type'] ?? ($it !== null ? regionFlow($typeText) : 'total');
        $v = $num($r[$iv] ?? null);
        if ($flow === null || $v === null) continue;
        $facts[] = [$place, $period, $cat, $flow, $v * $scale, $lat, $lng];
    }
    return $facts ?: null;
}

/** ข้อเท็จจริงของแหล่งหนึ่ง → รายการจุด (ด่านหรือจังหวัด) พร้อมอนุกรมรายปี/รายเดือน ค่าล่าสุด และการเปลี่ยนแปลงเทียบปีก่อน */
function regionCpAssemble(array $src, array $facts, array $meta): array {
    $byPlace = [];
    foreach ($facts as [$place, $period, $cat, $flow, $v, $lat, $lng]) {
        $byPlace[$place]['p'][$period][$cat][$flow] = round(($byPlace[$place]['p'][$period][$cat][$flow] ?? 0) + $v, 3);
        if ($lat !== null && $lng !== null) $byPlace[$place]['ll'] = [round($lat, 5), round($lng, 5)];
    }
    // ช่วงรายปีถือว่าครบเมื่อไฟล์ถูกปรับปรุงหลังวันสิ้นช่วง (ปีปฏิทิน 31 ธ.ค. · ปีงบประมาณ 30 ก.ย.) — ไม่รู้วันปรับปรุง = ใช้วันนี้แทน
    $asOf = substr((string) ($meta['modified'] ?? ''), 0, 10) ?: date('Y-m-d');
    $fiscalYear = ($src['yearType'] ?? '') === 'fiscal';
    $complete = fn(string $year): bool => $asOf > ($fiscalYear ? "$year-09-30" : "$year-12-31");
    $out = [];
    foreach ($byPlace as $key => $data) {
        $cfg = ($src['places'][$key] ?? []) + ($src['placeDefault'] ?? []);
        if (!isset($src['places'][$key]) && !isset($src['placeDefault']) && !isset($data['ll'])) $cfg = ['lat' => null, 'lng' => null, 'coord' => 'ชื่อจุดนี้ยังไม่อยู่ในรายการพิกัดของระบบ'];
        $transitOnly = true;
        foreach ($data['p'] as $cats) if (isset($cats['border'])) { $transitOnly = false; break; }
        $main = $transitOnly ? 'transit' : 'border';
        $periods = []; $dropped = 0;
        ksort($data['p']);
        foreach ($data['p'] as $period => $cats) {
            $b = $cats[$main] ?? null;
            if (!$b) continue;
            $e = $b['export'] ?? null; $i = $b['import'] ?? null; $t = $b['total'] ?? null;
            if ($t === null && $e !== null && $i !== null) $t = $e + $i;
            // ตรวจผลรวม และตัดค่าที่เป็นไปไม่ได้ (เกิน 8 แสนล้านบาทต่อช่วง หรือติดลบ)
            if ($t !== null && $e !== null && $i !== null && abs($e + $i - $t) > max(1.0, $t * 0.02)) { $dropped++; continue; }
            foreach ([$t, $e, $i] as $v) if ($v !== null && ($v < 0 || $v > 800000)) { $dropped++; continue 2; }
            if ($t === null && $e === null && $i === null) continue;
            $row = ['p' => (string) $period, 'total' => $t !== null ? round($t, 2) : null, 'export' => $e !== null ? round($e, 2) : null, 'import' => $i !== null ? round($i, 2) : null];
            if (!$transitOnly && isset($cats['transit'])) $row['transit'] = round(($cats['transit']['export'] ?? 0) + ($cats['transit']['import'] ?? 0), 2);
            $periods[$period] = $row;
        }
        if (!$periods) continue;
        $monthly = strlen((string) array_key_first($periods)) === 7;
        $value = fn(?array $r) => $r === null ? null : ($r['total'] ?? $r['import'] ?? $r['export']);
        // อนุกรมรายปี (แหล่งรายเดือน: รวมเดือนของปีปฏิทิน · n = จำนวนเดือนที่มี)
        $annual = [];
        if ($monthly) {
            foreach ($periods as $period => $r) {
                $y = substr($period, 0, 4);
                $annual[$y] ??= ['p' => (string) $y, 'total' => null, 'export' => null, 'import' => null, 'n' => 0];
                foreach (['total', 'export', 'import'] as $k) if ($r[$k] !== null) $annual[$y][$k] = round(($annual[$y][$k] ?? 0) + $r[$k], 2);
                $annual[$y]['n']++;
            }
        } else {
            foreach ($periods as $period => $r) $annual[$period] = $r + ['partial' => !$complete((string) $period)];
        }
        $full = array_filter($annual, fn($r) => $monthly ? $r['n'] === 12 : !$r['partial']);
        $lastFull = $full ? end($full) : null;
        $last = end($periods); $lastKey = (string) array_key_last($periods);
        $prevKey = $monthly ? ((int) substr($lastKey, 0, 4) - 1) . substr($lastKey, 4) : (string) ((int) $lastKey - 1);
        $before = $value($periods[$prevKey] ?? null); $now = $value($last);
        $ll = $data['ll'] ?? ((isset($cfg['lat'], $cfg['lng'])) ? [(float) $cfg['lat'], (float) $cfg['lng']] : null);
        $name = $cfg['name'] ?? ($key === '*' ? 'จังหวัด' . $src['province'] : $key);
        $out[] = ['id' => $src['id'] . ':' . substr(md5($key), 0, 6), 'src' => $src['id'], 'name' => $name, 'province' => $src['province'],
            'neighbor' => $cfg['neighbor'] ?? $src['neighbor'], 'scope' => $src['scope'], 'kind' => $main,
            'lat' => $ll[0] ?? null, 'lng' => $ll[1] ?? null, 'approx' => !empty($cfg['approx']), 'coord' => $cfg['coord'] ?? null,
            'freq' => $monthly ? 'month' : 'year', 'fiscal' => !$monthly && ($src['yearType'] ?? '') === 'fiscal',
            // ช่วงรายปีที่ยังไม่ครบเป็นยอดสะสม — ไม่นำไปเทียบกับปีก่อน
            'latest' => $last + ['partial' => !$monthly && !$complete($lastKey)],
            // ฐานต่ำกว่า 5 ล้านบาท: ร้อยละไม่มีความหมาย · แหล่งที่ตัวเลขปีก่อนน่าสงสัย (noYoy ใน config) ไม่คำนวณ
            'yoy' => empty($src['noYoy']) && $before >= 5 && $now !== null && ($monthly || $complete($lastKey)) ? round(($now - $before) / $before * 100, 1) : null,
            'size' => $lastFull ? round((float) $value($lastFull), 2) : null, 'sizeYear' => $lastFull['p'] ?? null,
            'annual' => array_values(array_slice($annual, -10)), 'monthly' => $monthly ? array_values(array_slice($periods, -24)) : null,
            'dropped' => $dropped, 'note' => $src['note'] ?? null,
            'source' => ['org' => $src['org'], 'title' => $meta['title'] ?? '', 'url' => 'https://data.go.th/dataset/' . rawurlencode((string) ($src['resources'][0]['package'] ?? '')), 'modified' => $meta['modified'] ?? null]];
    }
    return $out;
}

/**
 * $dir = โฟลเดอร์แคชย่อย · $prev = ผลรอบก่อน (หรือไฟล์ตั้งต้น) ใช้แทนแหล่งที่รอบนี้ยังไม่ได้ตรวจ
 * รอบหนึ่งทำงานกับแหล่งเดียว (แหล่งที่ตรวจนานที่สุด): ถามรายการไฟล์จาก data.go.th ไม่เกิน 1 ครั้ง และดึงไฟล์ไม่เกิน 1 ไฟล์ต่อเครื่องต้นทาง
 * (ต้นทางทุกแห่งกำหนด Crawl-delay 10 วินาที) · แหล่งที่ตรวจครบแล้วถูกตรวจใหม่ทุก 7 วัน
 */
function regionCheckpoints(string $dir, ?array $prev): ?array {
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $cfg = json_decode((string) @file_get_contents(__DIR__ . '/../config/border-trade-sources.json'), true);
    $sources = $cfg['sources'] ?? null;
    if (!is_array($sources) || !$sources) return null;
    $read = fn(string $f) => json_decode((string) @file_get_contents($f), true);
    $cpFile = fn(array $s) => "$dir/cp_" . preg_replace('/[^a-z0-9-]/', '', $s['id']) . '.json';
    // สถานะการลอง: try = ครั้งล่าสุดที่ลอง · fails = ล้มเหลวติดกันกี่ครั้ง · next = ลองใหม่ได้เมื่อไร (แหล่งที่ล้มเหลวซ้ำถูกเว้นระยะ ไม่ถ่วงแหล่งอื่น)
    $stateFile = "$dir/cp_state.json";
    $state = $read($stateFile) ?: [];
    $isDue = function (array $s) use ($read, $cpFile, $state): bool {
        $have = $read($cpFile($s));
        return time() - (int) ($have['checkedAt'] ?? 0) > 7 * 86400 && time() >= (int) ($state[$s['id']]['next'] ?? 0);
    };
    $due = [];
    foreach ($sources as $i => $s) if ($isDue($s)) $due[$i] = (int) ($state[$s['id']]['try'] ?? 0);
    asort($due);
    if ($due) {
        $s = $sources[array_key_first($due)];
        $calledCatalog = false; $hosts = []; $ready = true; $progress = false; $facts = []; $meta = ['title' => '', 'modified' => null];
        foreach ($s['resources'] as $res) {
            $pkgName = preg_replace('/[^A-Za-z0-9_-]/', '', (string) $res['package']); $rid = preg_replace('/[^a-f0-9-]/', '', (string) $res['id']);
            $pkgFile = "$dir/pkg_$pkgName.json";
            if (!is_file($pkgFile) || time() - filemtime($pkgFile) > 6 * 86400) {
                if ($calledCatalog) { $ready = false; continue; }
                $calledCatalog = true;
                $pkg = json_decode(apiFetch(['p' => 'https://data.go.th/api/3/action/package_show?id=' . rawurlencode($pkgName)], 25)['p'] ?? '', true);
                if (is_array($pkg['result']['resources'] ?? null)) {
                    $slim = ['title' => (string) ($pkg['result']['title'] ?? ''), 'resources' => array_map(fn($r) => ['id' => $r['id'] ?? '', 'url' => $r['url'] ?? '', 'stamp' => $r['last_modified'] ?? $r['created'] ?? ''], $pkg['result']['resources'])];
                    @file_put_contents($pkgFile, json_encode($slim, JSON_UNESCAPED_UNICODE), LOCK_EX);
                    $progress = true;
                } elseif (is_file($pkgFile)) @touch($pkgFile);                               // สารบัญไม่ตอบ: ใช้รายการเดิมต่อ
            }
            $pkg = $read($pkgFile);
            $entry = null;
            foreach ($pkg['resources'] ?? [] as $r) if ($r['id'] === $rid) $entry = $r;
            $url = (string) ($entry['url'] ?? $res['url']); $stamp = (string) ($entry['stamp'] ?? '');
            if (!preg_match('#^https://[a-z0-9-]+\.gdcatalog\.go\.th/dataset/[a-f0-9-]+/resource/[a-f0-9-]+/download/[^?\#]+$#', $url)) { $ready = false; continue; }
            $url = preg_replace_callback('/[^\x21-\x7e]+/', fn($m) => rawurlencode($m[0]), $url);   // ชื่อไฟล์ภาษาไทยใน URL
            $resFile = "$dir/res_$rid.json";
            $have = $read($resFile);
            if (!is_array($have) || ($stamp !== '' && ($have['stamp'] ?? '') !== $stamp)) {
                $host = (string) parse_url($url, PHP_URL_HOST);
                if (isset($hosts[$host])) { $ready = false; continue; }
                $hosts[$host] = true;
                $csv = apiFetch(['c' => $url], 25)['c'] ?? '';
                $f = $csv !== '' ? regionCpFacts($s, $res, $csv) : null;
                if ($f) { $have = ['stamp' => $stamp, 'facts' => $f]; @file_put_contents($resFile, json_encode($have, JSON_UNESCAPED_UNICODE), LOCK_EX); $progress = true; }
                elseif (!is_array($have)) { $ready = false; continue; }                        // ดึงไม่ได้หรือโครงตารางเปลี่ยน: ใช้ผลเดิมของแหล่งนี้ต่อ
            }
            foreach ($have['facts'] as $f) $facts[] = $f;
            if ($meta['title'] === '') $meta['title'] = (string) ($pkg['title'] ?? $res['title'] ?? '');
            if ($stamp > (string) $meta['modified']) $meta['modified'] = $stamp;
        }
        $st = ['try' => time(), 'fails' => 0, 'next' => 0];
        if ($ready && $facts) @file_put_contents($cpFile($s), json_encode(['checkedAt' => time(), 'places' => regionCpAssemble($s, $facts, $meta)], JSON_UNESCAPED_UNICODE), LOCK_EX);
        elseif (!$progress) {                                                                 // รอบนี้ไม่คืบหน้าเลย: เว้นระยะ 6 ชม. → 12 → 24 … ไม่เกิน 7 วัน
            $st['fails'] = (int) ($state[$s['id']]['fails'] ?? 0) + 1;
            $st['next'] = time() + min(7 * 86400, 6 * 3600 * (2 ** ($st['fails'] - 1)));
        }
        $state[$s['id']] = $st;
        @file_put_contents($stateFile, json_encode($state), LOCK_EX);
    }
    // ประกอบผล: แหล่งที่ตรวจแล้วใช้ผลใหม่ ที่เหลือใช้ผลรอบก่อน
    $places = []; $pending = 0; $seen = [];
    foreach ($sources as $s) {
        $have = $read($cpFile($s));
        if (is_array($have['places'] ?? null)) { foreach ($have['places'] as $pl) $places[] = $pl; $seen[$s['id']] = true; }
        if ($isDue($s)) $pending++;
    }
    foreach ($prev['places'] ?? [] as $pl) if (!isset($seen[$pl['src'] ?? ''])) $places[] = $pl;
    if (!$places) return null;
    usort($places, fn($a, $b) => ($b['size'] ?? -1) <=> ($a['size'] ?? -1));
    $provinces = array_values(array_unique(array_column($places, 'province')));
    return ['pending' => $pending, 'unit' => 'ล้านบาท', 'count' => count($places), 'pinned' => count(array_filter($places, fn($p) => $p['lat'] !== null)), 'provinces' => $provinces,
        'places' => $places, 'skipped' => $cfg['skipped'] ?? [], 'missing' => $cfg['missing'] ?? '', 'countries' => REGION_COUNTRIES + ['MY' => 'มาเลเซีย', 'CN' => 'จีน'],
        'note' => 'ตัวเลขจากชุดข้อมูลเปิดของแต่ละจังหวัด ซึ่งจัดทำต่างรูปแบบ ต่างช่วงเวลา และปรับปรุงไม่พร้อมกัน — เทียบข้ามจังหวัดได้เพียงคร่าว ๆ · scope = province คือยอดของทั้งจังหวัด (ปักหมุดที่ด่านหลัก) · kind = transit คือการค้าผ่านแดนเท่านั้น · size = มูลค่าของปีเต็มล่าสุด · แถวที่ส่งออก + นำเข้าไม่เท่ากับยอดรวมถูกตัดออก (dropped)'
            . ($pending ? " · กำลังทยอยตรวจแหล่งข้อมูลอีก $pending แหล่ง" : ''),
        'credit' => 'การค้ารายด่าน: สำนักงานพาณิชย์จังหวัดและด่านศุลกากรในพื้นที่ ผ่านระบบบัญชีข้อมูลจังหวัด (gdcatalog.go.th) และ data.go.th · พิกัดด่าน: ชุดข้อมูลของจังหวัดและ ' . REGION_OSM_CREDIT, 'creditUrl' => 'https://data.go.th/'];
}

/* ------------------------------------------------------------------ OpenStreetMap: จุดโครงสร้างพื้นฐาน ------------------------------------------------------------------ */

function regionPlantSource(string $v): string {
    $v = strtolower($v);
    foreach (['hydro' => 'hydro', 'solar' => 'solar', 'wind' => 'wind', 'coal' => 'coal', 'gas' => 'gas', 'oil' => 'oil', 'diesel' => 'oil', 'biomass' => 'bio', 'biogas' => 'bio', 'waste' => 'bio', 'nuclear' => 'nuclear', 'geothermal' => 'geo'] as $k => $src) {
        if (str_contains($v, $k)) return $src;
    }
    return 'other';
}

/** "1,285 MW" / "500 kW" / "1.2 GW" → เมกะวัตต์ */
function regionMw(string $v): ?float {
    if (!preg_match('/([\d.,]+)\s*([kMG]?)W/i', $v, $m)) return null;
    $n = (float) str_replace(',', '', $m[1]);
    $n *= ['K' => 0.001, 'M' => 1, 'G' => 1000, '' => 1e-6][strtoupper($m[2])];
    return $n > 0 && $n < 30000 ? round($n, $n < 10 ? 2 : 1) : null;
}

function regionInfra(): ?array {
    if (!regionCountries()) return null;
    $els = regionOverpass('[out:json][timeout:160][bbox:' . REGION_S . ',' . REGION_W . ',' . REGION_N . ',' . REGION_E . '];'
        . '(nwr["power"="plant"];nwr["waterway"="dam"]["name"];nwr["barrier"="border_control"];nwr["man_made"="water_works"];);out center tags;');
    if (!is_array($els)) return null;
    $seen = []; $items = []; $count = [];
    foreach ($els as $e) {
        $t = $e['tags'] ?? [];
        $lat = $e['lat'] ?? $e['center']['lat'] ?? null; $lng = $e['lon'] ?? $e['center']['lon'] ?? null;
        $id = ($e['type'] ?? '') . '/' . ($e['id'] ?? '');
        if ($lat === null || $lng === null || isset($seen[$id])) continue;
        $seen[$id] = true;
        $cc = regionCountryOf((float) $lat, (float) $lng);
        if ($cc === null) continue;                                                     // นอกห้าประเทศ
        [$name, $local] = regionName($t);
        $base = ['id' => $id, 'c' => $cc, 'lat' => round((float) $lat, 5), 'lng' => round((float) $lng, 5), 'name' => $name];
        if ($local) $base['local'] = $local;
        if (($t['power'] ?? '') === 'plant') {
            $mw = regionMw((string) ($t['plant:output:electricity'] ?? ''));
            if ($name === null && $mw === null) continue;                               // ไม่มีทั้งชื่อและกำลังผลิต — ไม่พอจะแสดง
            $it = $base + ['k' => 'plant', 'src' => regionPlantSource((string) ($t['plant:source'] ?? '')), 'mw' => $mw];
            if (!empty($t['operator'])) $it['op'] = mb_substr(trim((string) $t['operator']), 0, 60);
        } elseif (($t['waterway'] ?? '') === 'dam') {
            $it = $base + ['k' => 'dam'];
        } elseif (($t['barrier'] ?? '') === 'border_control') {
            if ($name === null) continue;
            $it = $base + ['k' => 'border'];
        } elseif (($t['man_made'] ?? '') === 'water_works') {
            if ($name === null) continue;
            $it = $base + ['k' => 'water'];
        } else continue;
        $items[] = $it;
        $count[$it['k']][$cc] = ($count[$it['k']][$cc] ?? 0) + 1;
    }
    if (count($items) < 500) return null;
    // โรงไฟฟ้าเดียวกันที่ถูกบันทึกซ้ำ (เช่นตัวเขื่อนกับโรงไฟฟ้าพลังน้ำ): เชื้อเพลิงและกำลังผลิตเท่ากัน ห่างกันไม่เกิน ~5 กม. — เก็บรายการแรก
    $plants = [];
    foreach ($items as $i => $it) {
        if ($it['k'] !== 'plant' || !$it['mw']) continue;
        foreach ($plants as $j) {
            $o = $items[$j];
            if ($o['src'] === $it['src'] && abs($o['mw'] - $it['mw']) < 0.5 && abs($o['lat'] - $it['lat']) < 0.045 && abs($o['lng'] - $it['lng']) < 0.045) {
                $count['plant'][$it['c']]--;
                unset($items[$i]);
                continue 2;
            }
        }
        $plants[] = $i;
    }
    $items = array_values($items);
    $mw = [];
    foreach ($items as $it) if ($it['k'] === 'plant' && $it['mw']) $mw[$it['c']][$it['src']] = round(($mw[$it['c']][$it['src']] ?? 0) + $it['mw'], 1);
    return ['count' => count($items), 'byKind' => $count, 'mwBySource' => $mw, 'countries' => REGION_COUNTRIES, 'items' => $items,
        'note' => 'ตำแหน่งและคุณสมบัติตามที่อาสาสมัครบันทึกใน OpenStreetMap — ความครบถ้วนต่างกันตามประเทศ (ลาวและเมียนมามีน้อยกว่า) กำลังผลิตมีเฉพาะโรงที่ระบุไว้ ผลรวมจึงต่ำกว่าความจริง',
        'credit' => 'โรงไฟฟ้า เขื่อน ด่านพรมแดน โรงผลิตน้ำประปา: ' . REGION_OSM_CREDIT, 'creditUrl' => 'https://www.openstreetmap.org/copyright'];
}

/* ------------------------------------------------------------------ OpenStreetMap: สายส่ง ------------------------------------------------------------------ */

/** สายส่งของประเทศหนึ่ง → [[ชั้นแรงดัน (5 = ≥400 kV · 2 = 200–399 · 1 = 100–199), lat, lng, lat, lng, ...], ...] */
function regionLinesCountry(string $cc): ?array {
    $c = regionCountries()[$cc] ?? null;
    if (!$c) return null;
    $els = regionOverpass('[out:json][timeout:160][bbox:' . regionBbox($c) . '];way["power"="line"]["voltage"];out tags geom;');
    if (!is_array($els)) return null;
    $lines = [];
    foreach ($els as $e) {
        $volt = 0;
        foreach (preg_split('/[;,\/]/', (string) ($e['tags']['voltage'] ?? '')) as $v) {
            $v = (float) preg_replace('/[^\d.]/', '', $v);
            if ($v > 0 && $v < 1500) $v *= 1000;                                        // บางเส้นบันทึกเป็น kV
            $volt = max($volt, $v);
        }
        $cls = $volt >= 400000 ? 5 : ($volt >= 200000 ? 2 : ($volt >= 100000 ? 1 : 0));
        $geom = $e['geometry'] ?? [];
        if (!$cls || count($geom) < 2) continue;
        $mid = $geom[intdiv(count($geom), 2)];
        if (regionCountryOf((float) $mid['lat'], (float) $mid['lon']) !== $cc) continue;   // กรอบสี่เหลี่ยมของประเทศคาบเกี่ยวเพื่อนบ้าน — เก็บเฉพาะเส้นที่จุดกลางอยู่ในประเทศนี้
        $pts = regionSimplify(array_map(fn($g) => [(float) $g['lat'], (float) $g['lon']], $geom), 0.003);
        $lines[] = array_merge([$cls], regionFlat($pts));
    }
    return $lines ? $lines : null;
}

/* ------------------------------------------------------------------ OpenStreetMap: ระเบียงเศรษฐกิจ (ทางหลวงเอเชีย) ------------------------------------------------------------------ */

// [ชื่อ, เส้นทาง, กรอบที่เก็บ (ใต้, ตะวันตก, เหนือ, ตะวันออก) หรือ null = เก็บเฉพาะส่วนที่อยู่ในห้าประเทศ]
const REGION_CORRIDORS = [
    'AH3'   => ['R3A · ระเบียงเหนือ–ใต้', 'เชียงราย – เชียงของ – ห้วยทราย – บ่อเต็น – จิ่งหง – คุนหมิง', [19.0, 99.0, 25.6, 103.2]],
    'AH16'  => ['R9 · ระเบียงตะวันออก–ตะวันตก', 'ตาก – พิษณุโลก – ขอนแก่น – มุกดาหาร – สะหวันนะเขต – ลาวบาว – ดงฮา', null],
    'AH131' => ['R12 (ช่วงเวียดนาม)', 'จาลอ – หวุงอ๋าง · ช่วงท่าแขก – นาเพ้าในลาวยังไม่อยู่ในความสัมพันธ์ของ OpenStreetMap', null],
    'AH15'  => ['R8 · AH15', 'อุดรธานี – นครพนม – ท่าแขก – หลักซาว – วินห์', null],
    'AH12'  => ['R13 · AH12', 'สระบุรี – ขอนแก่น – หนองคาย – เวียงจันทน์ – หลวงพระบาง – นาเตย', null],
    'AH1'   => ['ระเบียงใต้ · AH1', 'เมียวดี – แม่สอด – กรุงเทพฯ – อรัญประเทศ – พนมเปญ – โฮจิมินห์ – ฮานอย', null],
    'AH2'   => ['AH2', 'แม่สาย – เชียงราย – ตาก – กรุงเทพฯ – หาดใหญ่ – สะเดา', null],
];

function regionCorridors(): ?array {
    $q = '[out:json][timeout:170][bbox:' . REGION_S . ',' . REGION_W . ',' . REGION_N . ',' . REGION_E . '];';
    foreach (array_keys(REGION_CORRIDORS) as $ref) $q .= 'make c code="' . $ref . '";out;relation["route"="road"]["ref"="' . $ref . '"];way(r);out geom;';
    $els = regionOverpass($q);
    if (!is_array($els)) return null;
    $ways = []; $ref = null;
    foreach ($els as $e) {
        if (($e['type'] ?? '') === 'c') { $ref = (string) ($e['tags']['code'] ?? ''); continue; }
        if (!$ref || count($e['geometry'] ?? []) < 2) continue;
        $geom = $e['geometry']; $mid = $geom[intdiv(count($geom), 2)];
        $clip = REGION_CORRIDORS[$ref][2];
        if ($clip ? ($mid['lat'] < $clip[0] || $mid['lon'] < $clip[1] || $mid['lat'] > $clip[2] || $mid['lon'] > $clip[3]) : regionCountryOf((float) $mid['lat'], (float) $mid['lon']) === null) continue;
        $ways[$ref][$e['id']] = array_map(fn($g) => [(float) $g['lat'], (float) $g['lon']], $geom);
    }
    $items = [];
    foreach (REGION_CORRIDORS as $ref => [$label, $route, ]) {
        if (empty($ways[$ref])) continue;
        $lines = []; $km = 0.0;
        foreach (regionMergeLines(array_values($ways[$ref])) as $line) {
            $line = regionSimplify($line, 0.004);
            $len = 0.0;
            for ($i = 1; $i < count($line); $i++) $len += hypot(($line[$i][0] - $line[$i - 1][0]) * 110.6, ($line[$i][1] - $line[$i - 1][1]) * 111.3 * cos(deg2rad($line[$i][0])));
            if ($len < 1.0) continue;                                                     // ทางเชื่อม/ทางแยกสั้น ๆ
            $km += $len;
            $lines[] = regionFlat($line);
        }
        if ($lines) $items[] = ['ref' => $ref, 'label' => $label, 'route' => $route, 'km' => round($km), 'lines' => $lines];
    }
    return $items ? ['builtAt' => date('c'), 'items' => $items,
        'note' => 'แนวเส้นทางตามความสัมพันธ์ทางหลวงเอเชีย (Asian Highway) ใน OpenStreetMap เฉพาะส่วนที่อยู่ในห้าประเทศ (R3A รวมช่วงจีนถึงคุนหมิง) · km นับทั้งสองฝั่งของถนนที่แยกทิศ จึงมากกว่าระยะทางจริง',
        'credit' => 'แนวระเบียงเศรษฐกิจ: ' . REGION_OSM_CREDIT] : null;
}

/* ------------------------------------------------------------------ OpenStreetMap: ชุมชนต่อช่องกริด ------------------------------------------------------------------ */

function regionSettlements(): ?array {
    $cells = []; $seen = [];
    foreach (regionCountries() as $cc => $c) {
        $csv = regionOverpass('[out:csv(::id,::lat,::lon,place;false)][timeout:170][bbox:' . regionBbox($c) . '];node["place"~"^(city|town|village)$"];out;', 240, true);
        if (!is_string($csv) || substr_count($csv, "\n") < 50) return null;
        foreach (explode("\n", $csv) as $row) {
            $p = explode("\t", $row);
            if (count($p) < 4 || isset($seen[$p[0]])) continue;
            $lat = (float) $p[1]; $lng = (float) $p[2];
            $idx = regionCell($lat, $lng);
            if ($idx < 0 || regionCountryOf($lat, $lng) !== $cc) continue;
            $seen[$p[0]] = true;
            $cells[$idx] ??= ['c' => [], 'v' => 0, 't' => 0];
            $cells[$idx]['c'][$cc] = ($cells[$idx]['c'][$cc] ?? 0) + 1;
            $cells[$idx][trim($p[3]) === 'village' ? 'v' : 't']++;
        }
        sleep(3);
    }
    $out = [];
    foreach ($cells as $idx => $c) { arsort($c['c']); $out[$idx] = [array_key_first($c['c']), $c['v'], $c['t']]; }
    ksort($out);
    return ['builtAt' => date('c'), 'cell' => REGION_CELL, 'south' => REGION_S, 'west' => REGION_W, 'cols' => REGION_COLS, 'rows' => REGION_ROWS, 'cells' => $out,
        'note' => 'ต่อช่องกริด: [ประเทศที่มีชุมชนมากที่สุดในช่อง, จำนวนหมู่บ้าน, จำนวนเมือง] จากจุด place ใน OpenStreetMap — เป็นตัวแทนของการมีผู้อยู่อาศัย ไม่ใช่จำนวนประชากร',
        'credit' => REGION_OSM_CREDIT];
}

/* ------------------------------------------------------------------ แสงไฟกลางคืน (NASA Black Marble ผ่าน GIBS) ------------------------------------------------------------------ */

const NIGHT_LAYER = 'VIIRS_NOAA20_GapFilled_BRDF_Corrected_DayNightBand_Radiance';
const NIGHT_BASE = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const NIGHT_Z = 6, NIGHT_X0 = 48, NIGHT_X1 = 51, NIGHT_Y0 = 26, NIGHT_Y1 = 31;     // tile ซูม 6 ที่ครอบกรอบภูมิภาค (24 แผ่น)
const NIGHT_DAYS = 21;                                                               // จำนวนวันที่ใช้เป็นค่าฐาน
const NIGHT_LIT = 0.7;                                                               // radiance ของพิกเซล (~2.4 กม.) ที่นับว่ามีแหล่งแสง — สูงกว่าพื้นหลังของภาพซึ่งอยู่ราว 0.05–0.3

/** ตารางสีของชั้นข้อมูล: ค่าสีเทา (0–255) → ค่ากลางของช่วง radiance (nW·cm⁻²·sr⁻¹) */
function regionNightColormap(string $dir): ?array {
    $file = "$dir/colormap.json";
    $have = json_decode((string) @file_get_contents($file), true);
    if (is_array($have) && count($have) > 100 && time() - filemtime($file) < 30 * 86400) return $have;
    $xml = apiFetch(['c' => 'https://gibs.earthdata.nasa.gov/colormaps/v1.3/VIIRS_DayNightBand_At_Sensor_Radiance.xml'], 25)['c'] ?? '';
    $map = [];
    if (preg_match_all('/<ColorMapEntry rgb="(\d+),(\d+),(\d+)"[^>]*sourceValue="[\[(]([-\d.]+),([-\d.A-Z+]+)[\])]"[^>]*>/', $xml, $m, PREG_SET_ORDER)) {
        foreach ($m as $e) {
            if ($e[1] !== $e[2] || $e[2] !== $e[3] || str_contains($e[0], 'nodata="true"')) continue;   // ช่องสีเทาเท่านั้น
            $lo = (float) $e[4]; $hi = is_numeric($e[5]) && (float) $e[5] - $lo <= 2 ? (float) $e[5] : $lo;   // ช่วงสุดท้ายปลายเปิด — ใช้ขอบล่าง
            $map[(int) $e[1]] = round(($lo + $hi) / 2, 3);
        }
    }
    if (count($map) > 100) { @file_put_contents($file, json_encode($map), LOCK_EX); return $map; }
    return is_array($have) && count($have) > 100 ? $have : null;
}

/** วันล่าสุดที่ชั้นข้อมูลมีภาพ (WMTS DescribeDomains) */
function regionNightLatest(): ?string {
    $from = date('Y-m-d', time() - 25 * 86400); $to = date('Y-m-d', time() + 86400);
    $xml = apiFetch(['d' => NIGHT_BASE . '/1.0.0/' . NIGHT_LAYER . "/default/GoogleMapsCompatible_Level8/all/$from--$to.xml"], 20)['d'] ?? '';
    $latest = null;
    if (preg_match_all('#<Domain>[^<]*?(\d{4}-\d{2}-\d{2})/P1D</Domain>#', $xml, $m)) foreach ($m[1] as $d) if ($latest === null || $d > $latest) $latest = $d;
    return $latest;
}

/** ของวันหนึ่งต่อช่องกริด: m = radiance เฉลี่ย ×100 (จำนวนเต็ม · -1 = ไม่มีข้อมูล) · l = จำนวนพิกเซลที่สว่างถึง NIGHT_LIT (แหล่งแสงที่มองเห็นได้) */
function regionNightDay(string $date, array $cmap): ?array {
    $urls = [];
    for ($x = NIGHT_X0; $x <= NIGHT_X1; $x++) for ($y = NIGHT_Y0; $y <= NIGHT_Y1; $y++) $urls["$x,$y"] = NIGHT_BASE . '/' . NIGHT_LAYER . "/default/$date/GoogleMapsCompatible_Level8/" . NIGHT_Z . "/$y/$x.png";
    $tiles = apiFetch($urls, 40);
    if (count($tiles) < count($urls) * 0.8) return null;
    $n = 1 << NIGHT_Z;
    $sum = array_fill(0, REGION_ROWS * REGION_COLS, 0.0); $cnt = array_fill(0, REGION_ROWS * REGION_COLS, 0); $lit = array_fill(0, REGION_ROWS * REGION_COLS, 0);
    foreach ($tiles as $key => $png) {
        [$x, $y] = array_map('intval', explode(',', $key));
        $im = @imagecreatefromstring($png);
        if (!$im || imageistruecolor($im)) continue;
        // ดัชนีสีของแผ่นนี้ → radiance (แต่ละแผ่นมีตารางสีของตัวเอง)
        $rad = [];
        for ($i = 0, $total = imagecolorstotal($im); $i < $total; $i++) {
            $c = imagecolorsforindex($im, $i);
            $rad[$i] = ($c['red'] === $c['green'] && $c['green'] === $c['blue'] && $c['alpha'] === 0 && isset($cmap[$c['red']])) ? $cmap[$c['red']] : -1.0;
        }
        $col = []; $row = [];
        for ($p = 0; $p < 256; $p++) {
            $lng = ($x + ($p + 0.5) / 256) / $n * 360 - 180;
            $lat = rad2deg(atan(sinh(M_PI * (1 - 2 * ($y + ($p + 0.5) / 256) / $n))));
            $col[$p] = ($lng >= REGION_W && $lng < REGION_E) ? (int) floor(($lng - REGION_W) / REGION_CELL) : -1;
            $row[$p] = ($lat >= REGION_S && $lat < REGION_N) ? (int) floor(($lat - REGION_S) / REGION_CELL) : -1;
        }
        for ($py = 0; $py < 256; $py++) {
            if ($row[$py] < 0) continue;
            $base = $row[$py] * REGION_COLS;
            for ($px = 0; $px < 256; $px++) {
                if ($col[$px] < 0) continue;
                $v = $rad[imagecolorat($im, $px, $py)] ?? -1.0;
                if ($v < 0) continue;
                $sum[$base + $col[$px]] += $v; $cnt[$base + $col[$px]]++;
                if ($v >= NIGHT_LIT) $lit[$base + $col[$px]]++;
            }
        }
        unset($im);
    }
    $out = []; $valid = 0;
    foreach ($sum as $i => $s) { if ($cnt[$i] >= 20) { $out[$i] = (int) round($s / $cnt[$i] * 100); $valid++; } else { $out[$i] = -1; $lit[$i] = 0; } }
    return $valid > 500 ? ['m' => $out, 'l' => $lit] : null;
}

/**
 * $dir = โฟลเดอร์แคชย่อย · $settle = ผลของ regionSettlements() · $lines = [[cls, lat, lng, ...], ...] ของทุกประเทศ
 * รอบหนึ่งประมวลผลวันใหม่ไม่เกิน 3 วัน (วันล่าสุดก่อน แล้วย้อนหลังจนครบ NIGHT_DAYS วัน)
 */
function regionNight(string $dir, ?array $settle, array $lines): ?array {
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    if (!function_exists('imagecreatefromstring')) return null;
    $cmap = regionNightColormap($dir);
    $latest = regionNightLatest();
    if (!$cmap || !$latest) return null;
    $dates = []; $done = 0; $pending = 0;
    for ($i = 0; $i < NIGHT_DAYS; $i++) {
        $d = date('Y-m-d', strtotime("$latest -$i day"));
        $file = "$dir/n_$d.json";
        if (!is_file($file)) {
            if ($done >= 3) { $pending++; continue; }
            $done++;
            $grid = regionNightDay($d, $cmap);
            if (!$grid) { if ($i === 0) return null; continue; }
            @file_put_contents($file, json_encode($grid), LOCK_EX);
        }
        $dates[] = $d;
    }
    foreach (glob("$dir/[dn]_*.json") ?: [] as $old) if ($old[strlen($dir) + 1] === 'd' || substr(basename($old), 2, 10) < date('Y-m-d', strtotime("$latest -" . (NIGHT_DAYS + 10) . ' day'))) @unlink($old);
    if (!$dates || $dates[0] !== $latest) return null;
    $series = [];
    foreach ($dates as $d) { $g = json_decode((string) @file_get_contents("$dir/n_$d.json"), true); if (is_array($g['m'] ?? null)) $series[$d] = $g; }
    $now = $series[$latest] ?? null;
    if (!$now) return null;

    // ช่องที่มีสายส่งผ่าน: บิต 1 = 100–199 kV · บิต 2 = ≥ 200 kV (ไล่จุดตามเส้นทุก ~0.1°)
    $grid = [];
    foreach ($lines as $l) {
        $bit = $l[0] >= 2 ? 2 : 1;
        for ($i = 1; $i + 3 < count($l); $i += 2) {
            [$aLat, $aLng, $bLat, $bLng] = [$l[$i], $l[$i + 1], $l[$i + 2], $l[$i + 3]];
            $steps = max(1, (int) ceil(max(abs($bLat - $aLat), abs($bLng - $aLng)) / 0.1));
            for ($s = 0; $s <= $steps; $s++) {
                $idx = regionCell($aLat + ($bLat - $aLat) * $s / $steps, $aLng + ($bLng - $aLng) * $s / $steps);
                if ($idx >= 0) $grid[$idx] = ($grid[$idx] ?? 0) | $bit;
            }
        }
    }
    $around = function (int $idx, int $reach, callable $fn): void {                    // เรียก $fn กับช่องนี้และช่องรอบข้างในระยะ $reach ช่อง
        $r = intdiv($idx, REGION_COLS); $c = $idx % REGION_COLS;
        for ($dr = -$reach; $dr <= $reach; $dr++) for ($dc = -$reach; $dc <= $reach; $dc++) {
            $rr = $r + $dr; $cc = $c + $dc;
            if ($rr >= 0 && $rr < REGION_ROWS && $cc >= 0 && $cc < REGION_COLS) $fn($rr * REGION_COLS + $cc);
        }
    };
    $median = function (array $v): float { sort($v); return $v ? $v[intdiv(count($v), 2)] : 0.0; };

    // รอบแรก: ค่าของแต่ละช่องที่มีชุมชน
    $cells = $settle['cells'] ?? [];
    $stat = [];
    $history = count($series) - 1;
    foreach ($now['m'] as $idx => $raw) {
        $cell = $cells[$idx] ?? null;
        if ($raw < 0 || !$cell || !isset(REGION_COUNTRIES[$cell[0]])) continue;       // นับเฉพาะช่องบนบกที่มีชุมชนใน OSM
        $rad = $raw / 100;
        $past = []; $litDays = [];
        foreach ($series as $d => $g) {
            if (($g['m'][$idx] ?? -1) < 0) continue;
            $litDays[] = (float) ($g['l'][$idx] ?? 0);
            if ($d !== $latest) $past[] = $g['m'][$idx] / 100;
        }
        $base = $past ? $median($past) : $rad;
        $all = array_merge([$rad], $past);
        $mean = array_sum($all) / count($all);
        $cv = 0.0;
        if (count($all) >= 5 && $mean >= 0.5) { $var = 0.0; foreach ($all as $v) $var += ($v - $mean) ** 2; $cv = sqrt($var / count($all)) / $mean; }
        $stat[$idx] = ['rad' => $rad, 'base' => $base, 'cv' => $cv, 'chg' => $base >= 0.5 ? ($rad - $base) / $base : null, 'lit' => $median($litDays), 'cell' => $cell];
    }

    // รอบสอง: จัดชั้น — แสงลดต้องต่างจากช่องรอบข้างด้วย (เมฆ หมอกควัน และแสงจันทร์ทำให้ทั้งแถบลดพร้อมกัน ซึ่งไม่ใช่ไฟดับ)
    $items = []; $byCountry = [];
    foreach (array_keys(REGION_COUNTRIES) as $cc) $byCountry[$cc] = ['sum' => 0.0, 'base' => 0.0, 'lit' => 0, 'settled' => 0, 'dark' => 0, 'darkNear' => 0, 'darkFar' => 0, 'drop' => 0, 'unstable' => 0];
    foreach ($stat as $idx => $st) {
        [$cc, $villages, $towns] = $st['cell'];
        $b = &$byCountry[$cc];
        $b['sum'] += $st['rad']; $b['base'] += $st['base']; $b['settled']++;
        if ($st['lit'] >= 1) $b['lit']++;
        $nb = [];
        if ($st['chg'] !== null) $around($idx, 2, function (int $j) use (&$nb, $stat, $idx) { if ($j !== $idx && isset($stat[$j]) && $stat[$j]['chg'] !== null) $nb[] = $stat[$j]['chg']; });
        $local = $st['chg'] !== null ? $st['chg'] - (count($nb) >= 4 ? $median($nb) : 0.0) : 0.0;
        $bits = 0;
        $around($idx, 1, function (int $j) use (&$bits, $grid) { $bits |= $grid[$j] ?? 0; });
        $cls = null;
        if ($history >= 5 && $st['chg'] !== null && $st['chg'] <= -0.3 && $local <= -0.2 && ($st['base'] - $st['rad']) >= 0.4) $cls = 'drop';
        elseif ($history >= 5 && $st['base'] >= 1.0 && $st['cv'] >= 0.35) $cls = 'unstable';
        elseif ($st['lit'] < 1 && ($villages >= 5 || $towns >= 1)) $cls = ($bits & 2) ? 'darkNear' : 'darkFar';
        if ($cls === null) { unset($b); continue; }
        $b[$cls]++;
        if (str_starts_with($cls, 'dark')) $b['dark']++;
        unset($b);
        $r = intdiv($idx, REGION_COLS); $c = $idx % REGION_COLS;
        $items[] = ['i' => $idx, 'lat' => round(REGION_S + ($r + 0.5) * REGION_CELL, 3), 'lng' => round(REGION_W + ($c + 0.5) * REGION_CELL, 3), 'c' => $cc, 'cls' => $cls,
            'rad' => round($st['rad'], 2), 'base' => round($st['base'], 2), 'chg' => $st['chg'] !== null ? (int) round($st['chg'] * 100) : null, 'local' => (int) round($local * 100),
            'cv' => round($st['cv'], 2), 'v' => $villages, 't' => $towns, 'grid' => $bits];
    }
    foreach ($byCountry as $cc => &$b) {
        $b['chg'] = $b['base'] > 0 ? round(($b['sum'] - $b['base']) / $b['base'] * 100, 1) : null;
        $b['sum'] = round($b['sum'], 1); $b['base'] = round($b['base'], 1);
    }
    unset($b);
    // สรุปรายช่องของทุกช่องที่มีชุมชน — ให้การวิเคราะห์อื่น (โปรไฟล์ระเบียงเศรษฐกิจ) ใช้ต่อโดยไม่ต้องอ่านภาพซ้ำ: ดัชนีช่อง → [ประเทศ, แสงล่าสุด ×100, ค่าฐาน ×100, มีแหล่งแสง 0/1]
    $summary = [];
    foreach ($stat as $idx => $st) $summary[$idx] = [$st['cell'][0], (int) round($st['rad'] * 100), (int) round($st['base'] * 100), $st['lit'] >= 1 ? 1 : 0];
    @file_put_contents("$dir/cells.json", json_encode(['date' => $latest, 'days' => count($series), 'cells' => $summary]), LOCK_EX);
    // ช่องที่แสงลด/ไม่นิ่งขึ้นก่อน แล้วตามด้วยชุมชนที่ไม่เห็นแสงเรียงตามจำนวนชุมชน
    usort($items, fn($a, $b) => [$a['cls'] === 'drop' ? 0 : ($a['cls'] === 'unstable' ? 1 : 2), -$a['v'] - $a['t'] * 20] <=> [$b['cls'] === 'drop' ? 0 : ($b['cls'] === 'unstable' ? 1 : 2), -$b['v'] - $b['t'] * 20]);
    return ['date' => $latest, 'days' => count($series), 'pending' => $pending, 'cell' => REGION_CELL, 'layer' => NIGHT_LAYER,
        'tiles' => NIGHT_BASE . '/' . NIGHT_LAYER . "/default/$latest/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png", 'tileMaxZoom' => 8,
        'byCountry' => $byCountry, 'countries' => REGION_COUNTRIES, 'count' => count($items), 'items' => array_slice($items, 0, 1500),
        'classes' => ['drop' => 'แสงลดผิดปกติ', 'unstable' => 'แสงไม่นิ่ง', 'darkNear' => 'ชุมชนที่ไม่เห็นแสง ใกล้สายส่ง', 'darkFar' => 'ชุมชนที่ไม่เห็นแสง ไกลสายส่ง'],
        'rules' => ['drop' => 'ค่าฐาน ≥ 0.5 · คืนล่าสุดต่ำกว่าค่าฐานอย่างน้อย 30% และ 0.4 หน่วย · และลดมากกว่าค่ากลางของช่องรอบข้าง (ระยะ 2 ช่อง) อย่างน้อย 20 จุดร้อยละ',
            'unstable' => 'ค่าฐาน ≥ 1.0 และสัมประสิทธิ์การแปรผันในช่วงที่มีข้อมูล ≥ 0.35',
            'dark' => 'ไม่มีพิกเซลใดในช่องสว่างถึง ' . NIGHT_LIT . ' (ค่ากลางของทุกคืนที่มีข้อมูล) ทั้งที่ OpenStreetMap มีหมู่บ้าน ≥ 5 แห่งหรือเมือง ≥ 1 แห่ง', 'near' => 'มีสายส่ง ≥ 200 kV ในช่องนั้นหรือช่องติดกัน (ราว 40 กม.)'],
        'note' => 'ค่า radiance (nW·cm⁻²·sr⁻¹) อ่านจากภาพที่ลงสีแล้ว (ซูม 6 ราว 2.4 กม./พิกเซล) จึงหยาบกว่าข้อมูลต้นฉบับ 500 ม. — หมู่บ้านเล็กที่มีไฟฟ้าแต่แสงน้อยอาจไม่ถึงเกณฑ์ที่มองเห็น · ผลิตภัณฑ์นี้เติมช่องเมฆด้วยค่าดีล่าสุด แสงที่ลดจึงอาจปรากฏช้ากว่าเหตุจริง · แสงรวมรายประเทศขึ้นลงตามเมฆ หมอกควัน และแสงจันทร์ได้ · ดาวเทียมผ่านราว 01:30 น. · เกณฑ์ทั้งหมดเป็นค่าเริ่มต้นที่ยังไม่ได้สอบเทียบ — เป็นตัวชี้ให้ตรวจต่อ ไม่ใช่การวัดไฟดับหรือการเข้าถึงไฟฟ้า'
            . ($history < 5 ? ' · ยังมีข้อมูลย้อนหลังไม่ถึง 5 วัน จึงยังไม่ประเมินแสงลด/ไม่นิ่ง' : '') . ($pending ? " · กำลังทยอยประมวลผลย้อนหลังอีก $pending วัน" : ''),
        'credit' => 'แสงไฟกลางคืน: NASA Black Marble (VIIRS NOAA-20) ผ่าน NASA GIBS · ชุมชนและสายส่ง: ' . REGION_OSM_CREDIT, 'creditUrl' => 'https://blackmarble.gsfc.nasa.gov/'];
}

/* ------------------------------------------------------------------ โปรไฟล์ระเบียงเศรษฐกิจ (เชื่อมข้ามชั้นข้อมูลตามแนวเส้นทาง) ------------------------------------------------------------------ */

/** ระยะจากจุดถึงเส้น (กม.) แบบระนาบ — พอสำหรับระยะไม่กี่สิบกิโลเมตร · $flat = [lat, lng, lat, lng, ...] */
function regionDistToLine(float $lat, float $lng, array $flat): float {
    $kx = 111.3 * cos(deg2rad($lat)); $ky = 110.6; $best = INF;
    for ($i = 0; $i + 3 < count($flat); $i += 2) {
        $ax = ($flat[$i + 1] - $lng) * $kx; $ay = ($flat[$i] - $lat) * $ky; $bx = ($flat[$i + 3] - $lng) * $kx; $by = ($flat[$i + 2] - $lat) * $ky;
        $dx = $bx - $ax; $dy = $by - $ay; $len2 = $dx * $dx + $dy * $dy;
        $t = $len2 > 0 ? max(0.0, min(1.0, -($ax * $dx + $ay * $dy) / $len2)) : 0.0;
        $d = hypot($ax + $t * $dx, $ay + $t * $dy);
        if ($d < $best) $best = $d;
    }
    return $best;
}

/**
 * ต่อระเบียง: แสงไฟกลางคืนของช่องที่มีชุมชนตามแนว (รวมและแยกประเทศ) · การค้าของด่านในระยะ 15 กม. · ด่านอื่นบนแนวที่ไม่มีข้อมูลการค้า
 * · โรงไฟฟ้าในระยะ 25 กม. · สถานีแม่น้ำโขงในระยะ 30 กม.
 * ไม่รวมเป็นคะแนนเดียว: ข้อมูลการค้ามีไม่ครบทุกด่าน (ไม่มีสงขลา ตาก นครพนม ฯลฯ) คะแนนรวมจะจัดอันดับผิด — แสงไฟเป็นตัวเดียวที่เทียบข้ามระเบียงได้
 */
function regionCorridorProfiles(?array $corridors, ?array $night, ?array $checkpoints, ?array $infra, ?array $mekong): ?array {
    if (!is_array($corridors['items'] ?? null)) return null;
    $cells = $night['cells'] ?? [];
    $items = [];
    foreach ($corridors['items'] as $c) {
        // กรอบของระเบียง (เผื่อ 0.4°) ใช้คัดจุดก่อนคำนวณระยะจริง · ช่องกริดที่เส้นผ่าน (ไล่จุดทุก ~0.05°)
        $box = [90.0, 180.0, -90.0, -180.0]; $on = [];
        foreach ($c['lines'] as $l) {
            for ($i = 0; $i + 1 < count($l); $i += 2) {
                $box = [min($box[0], $l[$i]), min($box[1], $l[$i + 1]), max($box[2], $l[$i]), max($box[3], $l[$i + 1])];
                if ($i + 3 >= count($l)) { $idx = regionCell($l[$i], $l[$i + 1]); if ($idx >= 0) $on[$idx] = true; continue; }
                $steps = max(1, (int) ceil(max(abs($l[$i + 2] - $l[$i]), abs($l[$i + 3] - $l[$i + 1])) / 0.05));
                for ($s = 0; $s < $steps; $s++) {
                    $idx = regionCell($l[$i] + ($l[$i + 2] - $l[$i]) * $s / $steps, $l[$i + 1] + ($l[$i + 3] - $l[$i + 1]) * $s / $steps);
                    if ($idx >= 0) $on[$idx] = true;
                }
            }
        }
        $near = function (float $lat, float $lng, float $km) use ($c, $box): ?float {
            if ($lat < $box[0] - 0.4 || $lat > $box[2] + 0.4 || $lng < $box[1] - 0.4 || $lng > $box[3] + 0.4) return null;
            $best = INF;
            foreach ($c['lines'] as $l) $best = min($best, regionDistToLine($lat, $lng, $l));
            return $best <= $km ? round($best, 1) : null;
        };

        // แสงไฟกลางคืนของช่องที่มีชุมชนตามแนว
        $light = null;
        if ($cells) {
            $by = []; $n = 0; $lit = 0; $rad = 0.0; $base = 0.0;
            foreach (array_keys($on) as $idx) {
                $cell = $cells[$idx] ?? null;
                if (!$cell) continue;
                [$cc, $r, $b, $hasLight] = $cell;
                $n++; $lit += $hasLight; $rad += $r / 100; $base += $b / 100;
                $by[$cc] ??= ['c' => $cc, 'n' => 0, 'lit' => 0, 'rad' => 0.0];
                $by[$cc]['n']++; $by[$cc]['lit'] += $hasLight; $by[$cc]['rad'] += $r / 100;
            }
            if ($n) {
                foreach ($by as &$b2) { $b2['litShare'] = round($b2['lit'] / $b2['n'] * 100); $b2['meanRad'] = round($b2['rad'] / $b2['n'], 2); unset($b2['rad']); }
                unset($b2);
                usort($by, fn($x, $y) => $y['n'] <=> $x['n']);
                $light = ['cells' => $n, 'lit' => $lit, 'litShare' => round($lit / $n * 100), 'meanRad' => round($rad / $n, 2),
                    'chg' => $base > 0 ? round(($rad - $base) / $base * 100, 1) : null, 'byCountry' => array_values($by)];
            }
        }

        // การค้าของด่านในระยะ 15 กม. (มูลค่าของปีเต็มล่าสุดของแต่ละด่าน — คนละปีกันได้) · ยอดรายอำเภอ/นำเข้าอย่างเดียวนับตามที่มี
        $trade = ['total' => 0.0, 'places' => []]; $withData = [];
        foreach ($checkpoints['places'] ?? [] as $pl) {
            if ($pl['lat'] === null) continue;
            $km = $near((float) $pl['lat'], (float) $pl['lng'], 15);
            if ($km === null) continue;
            $v = $pl['size'] ?? null;
            $trade['places'][] = ['id' => $pl['id'], 'name' => $pl['name'], 'province' => $pl['province'], 'neighbor' => $pl['neighbor'], 'size' => $v, 'sizeYear' => $pl['sizeYear'] ?? null,
                'scope' => $pl['scope'], 'kind' => $pl['kind'], 'importOnly' => ($pl['latest']['total'] ?? null) === null, 'km' => $km];
            if ($v !== null) $trade['total'] += $v;
            $withData[] = [(float) $pl['lat'], (float) $pl['lng']];
        }
        $trade['total'] = round($trade['total'], 1);
        usort($trade['places'], fn($x, $y) => ($y['size'] ?? 0) <=> ($x['size'] ?? 0));

        // จุดจาก OpenStreetMap: ด่านบนแนว (ไม่เกิน 5 กม.) ที่ไม่มีข้อมูลการค้าใกล้ ๆ · โรงไฟฟ้าในระยะ 25 กม.
        $noData = []; $plants = ['count' => 0, 'mw' => 0.0, 'bySource' => []];
        foreach ($infra['items'] ?? [] as $it) {
            if ($it['k'] === 'border' && ($it['name'] ?? null) !== null && $it['c'] === 'TH') {
                if ($near((float) $it['lat'], (float) $it['lng'], 5) === null) continue;
                foreach ($withData as [$la, $lo]) if (abs($la - $it['lat']) < 0.2 && abs($lo - $it['lng']) < 0.2) continue 2;
                $noData[$it['name']] = true;
            } elseif ($it['k'] === 'plant' && $near((float) $it['lat'], (float) $it['lng'], 25) !== null) {
                $plants['count']++;
                if (!empty($it['mw'])) { $plants['mw'] += $it['mw']; $plants['bySource'][$it['src']] = round(($plants['bySource'][$it['src']] ?? 0) + $it['mw'], 1); }
            }
        }
        $plants['mw'] = round($plants['mw']); arsort($plants['bySource']);

        $gauges = [];
        foreach ($mekong['items'] ?? [] as $g) {
            $km = $near((float) $g['lat'], (float) $g['lng'], 30);
            if ($km !== null) $gauges[] = ['code' => $g['code'], 'name' => $g['name'], 'country' => $g['country'], 'status' => $g['status'], 'toAlarm' => $g['toAlarm'], 'vsAvg' => $g['vsAvg'], 'km' => $km];
        }
        $items[] = ['ref' => $c['ref'], 'label' => $c['label'], 'route' => $c['route'], 'light' => $light, 'trade' => $trade,
            'bordersNoData' => array_slice(array_keys($noData), 0, 12), 'plants' => $plants, 'gauges' => $gauges];
    }
    return ['count' => count($items), 'nightDate' => $night['date'] ?? null, 'items' => $items, 'countries' => REGION_COUNTRIES + ['MY' => 'มาเลเซีย', 'CN' => 'จีน'],
        'rules' => ['light' => 'ช่องกริด 0.25° ที่เส้นทางผ่านและ OpenStreetMap มีชุมชน · litShare = ร้อยละของช่องที่เห็นแหล่งแสง · chg = แสงรวมคืนล่าสุดเทียบค่าฐาน',
            'trade' => 'ด่านที่มีข้อมูลการค้าและอยู่ห่างแนวเส้นทางไม่เกิน 15 กม. — มูลค่าของปีเต็มล่าสุดของแต่ละด่าน (คนละปีกันได้)',
            'bordersNoData' => 'ด่านฝั่งไทยใน OpenStreetMap ที่อยู่ห่างแนวไม่เกิน 5 กม. และไม่มีข้อมูลการค้าในระบบ', 'plants' => 'โรงไฟฟ้าใน OpenStreetMap ห่างแนวไม่เกิน 25 กม.', 'gauges' => 'สถานีแม่น้ำโขงของ MRC ห่างแนวไม่เกิน 30 กม.'],
        'note' => 'ไม่รวมเป็นคะแนนเดียว: ข้อมูลการค้ามีไม่ครบทุกด่าน (ไม่มีสงขลา ตาก นครพนม ฯลฯ) และไม่มีข้อมูลปริมาณรถบรรทุก — ตัวเลขการค้าของระเบียงจึงเป็นขั้นต่ำ ไม่ใช่ยอดรวมจริง · แสงไฟเป็นตัวชี้เดียวที่เทียบข้ามระเบียงได้ · ระยะและเกณฑ์ทั้งหมดเป็นค่าเริ่มต้นที่ยังไม่ได้สอบเทียบ',
        'credit' => 'แนวเส้นทาง ชุมชน โรงไฟฟ้า ด่าน: ' . REGION_OSM_CREDIT . ' · แสงไฟ: NASA Black Marble · การค้า: ชุดข้อมูลของจังหวัด · ระดับน้ำ: MRC'];
}

/* =====================================================================
 * จุดความร้อน (ไฟป่า / เผาในที่โล่ง) — NASA FIRMS VIIRS 375 ม. 24 ชม. ล่าสุด (ไฟล์เปิดของภูมิภาคเอเชียตะวันออกเฉียงใต้)
 * 3 ดาวเทียม (NOAA-20 · NOAA-21 · Suomi NPP) ผ่านวันละ ~2 รอบต่อดวง · ต้นทางอัปเดตทุก ~3 ชม. · ตัดเฉพาะกรอบภูมิภาค
 * ===================================================================== */
const REGION_FIRMS = [
    'NOAA-20' => 'noaa-20-viirs-c2/csv/J1_VIIRS_C2_SouthEast_Asia_24h.csv',
    'NOAA-21' => 'noaa-21-viirs-c2/csv/J2_VIIRS_C2_SouthEast_Asia_24h.csv',
    'Suomi NPP' => 'suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_SouthEast_Asia_24h.csv',
];
function regionFires(): ?array {
    $urls = [];
    foreach (REGION_FIRMS as $sat => $path) $urls[$sat] = 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/' . $path;
    $bodies = apiFetch($urls, 45);
    $items = []; $sats = []; $byCountry = []; $cells = [];
    $utc = new DateTimeZone('UTC'); $bkk = new DateTimeZone('Asia/Bangkok');
    foreach ($bodies as $sat => $csv) {
        if (!is_string($csv) || !str_starts_with($csv, 'latitude')) continue;
        $lines = explode("\n", trim($csv));
        $ix = array_flip(str_getcsv(array_shift($lines), ',', '"', ''));
        if (!isset($ix['latitude'], $ix['longitude'], $ix['frp'], $ix['acq_date'], $ix['acq_time'])) continue;
        $sats[] = $sat;
        foreach ($lines as $ln) {
            $r = str_getcsv($ln, ',', '"', '');
            $lat = (float) ($r[$ix['latitude']] ?? 0); $lng = (float) ($r[$ix['longitude']] ?? 0);
            if ($lat < REGION_S || $lat > REGION_N || $lng < REGION_W || $lng > REGION_E) continue;
            $t = DateTime::createFromFormat('Y-m-d Hi', ($r[$ix['acq_date']] ?? '') . ' ' . str_pad((string) ($r[$ix['acq_time']] ?? ''), 4, '0', STR_PAD_LEFT), $utc);
            if (!$t) continue;
            $cc = regionCountryOf($lat, $lng) ?? 'XX';
            $frp = round((float) ($r[$ix['frp']] ?? 0), 1);
            $conf = substr((string) ($r[$ix['confidence']] ?? 'n'), 0, 1);
            $items[] = [round($lat, 4), round($lng, 4), $frp, $conf, $t->setTimezone($bkk)->format('Y-m-d\TH:i'), $sat === 'Suomi NPP' ? 'S' : ($sat === 'NOAA-20' ? '20' : '21'), $cc, ($r[$ix['daynight']] ?? 'D') === 'N' ? 'N' : 'D'];
            $byCountry[$cc] = ($byCountry[$cc] ?? 0) + 1;
            $key = (floor($lat / REGION_CELL) * REGION_CELL + REGION_CELL / 2) . ',' . (floor($lng / REGION_CELL) * REGION_CELL + REGION_CELL / 2);
            $cells[$key] ??= [0, 0.0];
            $cells[$key][0]++; $cells[$key][1] += $frp;
        }
    }
    if (!$sats) return null;
    usort($items, fn($a, $b) => $b[2] <=> $a[2]);
    $cellOut = [];
    foreach ($cells as $k => [$n, $f]) { [$la, $lo] = array_map('floatval', explode(',', $k)); $cellOut[] = [$la, $lo, $n, round($f)]; }
    usort($cellOut, fn($a, $b) => $b[2] <=> $a[2]);
    arsort($byCountry);
    return ['count' => count($items), 'satellites' => $sats, 'byCountry' => $byCountry, 'countries' => REGION_COUNTRIES + ['XX' => 'นอก 5 ประเทศ (จีน มาเลเซีย ทะเล)'],
        'fields' => ['lat', 'lng', 'frp (MW)', 'confidence l/n/h', 'เวลาที่ดาวเทียมผ่าน (ไทย)', 'ดาวเทียม', 'ประเทศ', 'กลางวัน/กลางคืน'],
        'items' => array_slice($items, 0, 8000), 'cells' => $cellOut,
        'note' => 'จุดความร้อนจากดาวเทียม VIIRS (ความละเอียด ~375 ม.) ใน 24 ชม. ล่าสุด — คือจุดที่ร้อนผิดปกติ เช่น ไฟป่า การเผาในที่โล่ง ไฟในโรงงาน ไม่ได้ยืนยันว่าเป็นไฟป่าทุกจุด · เมฆหนาบังได้ · FRP = กำลังการแผ่รังสีของไฟ (MW) ยิ่งสูงยิ่งไหม้แรง',
        'credit' => 'NASA FIRMS (VIIRS 375 m NRT) — NASA LANCE / ข้อมูลเปิด'];
}

/* =====================================================================
 * ฝุ่น PM2.5 ของเมืองในประเทศเพื่อนบ้าน — Open-Meteo Air Quality (แบบจำลอง CAMS ไม่ใช่สถานีวัด) ย้อน 24 ชม. + พยากรณ์ 24 ชม.
 * (ประเทศไทยใช้สถานีวัดจริงของ Air4Thai ในชั้น "คุณภาพอากาศ")
 * ===================================================================== */
const REGION_AQ_CITIES = [
    ['เวียงจันทน์', 'LA', 17.966, 102.613], ['หลวงพระบาง', 'LA', 19.885, 102.135], ['ปากเซ', 'LA', 15.120, 105.799], ['สะหวันนะเขต', 'LA', 16.557, 104.752], ['ท่าแขก', 'LA', 17.410, 104.830],
    ['หลวงน้ำทา', 'LA', 20.948, 101.402], ['โพนสะหวัน', 'LA', 19.450, 103.190], ['ห้วยทราย', 'LA', 20.276, 100.412], ['อุดมไซ', 'LA', 20.692, 101.986],
    ['พนมเปญ', 'KH', 11.556, 104.928], ['เสียมราฐ', 'KH', 13.362, 103.860], ['พระตะบอง', 'KH', 13.095, 103.202], ['สีหนุวิลล์', 'KH', 10.627, 103.522], ['ปอยเปต', 'KH', 13.659, 102.563],
    ['เกาะกง', 'KH', 11.615, 102.984], ['สตึงแตรง', 'KH', 13.525, 105.968], ['กำปงจาม', 'KH', 11.993, 105.464],
    ['ย่างกุ้ง', 'MM', 16.840, 96.173], ['มัณฑะเลย์', 'MM', 21.959, 96.089], ['เนปิดอว์', 'MM', 19.763, 96.079], ['ท่าขี้เหล็ก', 'MM', 20.448, 99.881], ['เมียวดี', 'MM', 16.688, 98.508],
    ['เกาะสอง', 'MM', 9.982, 98.551], ['ทวาย', 'MM', 14.080, 98.195], ['เมาะลำเลิง', 'MM', 16.491, 97.628], ['ตองยี', 'MM', 20.789, 97.038], ['ล่าเสี้ยว', 'MM', 22.936, 97.749], ['มิตจีนา', 'MM', 25.383, 97.396],
    ['ฮานอย', 'VN', 21.028, 105.854], ['โฮจิมินห์', 'VN', 10.823, 106.630], ['ดานัง', 'VN', 16.054, 108.202], ['เว้', 'VN', 16.463, 107.590], ['เกิ่นเทอ', 'VN', 10.045, 105.746],
    ['วิญ', 'VN', 18.679, 105.681], ['หล่าวกาย', 'VN', 22.486, 103.970], ['เดียนเบียนฟู', 'VN', 21.386, 103.016], ['บวนมาถวต', 'VN', 12.667, 108.038],
    ['อลอร์สตาร์', 'MY', 6.121, 100.367], ['โกตาบารู', 'MY', 6.125, 102.238], ['ปีนัง', 'MY', 5.414, 100.329],
    ['คุนหมิง', 'CN', 25.040, 102.712], ['เชียงรุ่ง (จิ่งหง)', 'CN', 22.008, 100.797],
];
function regionAq(): ?array {
    $q = ['latitude' => implode(',', array_column(REGION_AQ_CITIES, 2)), 'longitude' => implode(',', array_column(REGION_AQ_CITIES, 3)),
        'current' => 'pm2_5,pm10,us_aqi', 'hourly' => 'pm2_5', 'past_hours' => 24, 'forecast_hours' => 24, 'timezone' => 'Asia/Bangkok'];
    $body = apiFetch(['aq' => 'https://air-quality-api.open-meteo.com/v1/air-quality?' . http_build_query($q)], 25)['aq'] ?? null;
    $rows = is_string($body) ? json_decode($body, true) : null;
    if (!is_array($rows) || !isset($rows[0]['current'])) return null;
    $items = [];
    foreach (REGION_AQ_CITIES as $i => [$name, $cc, $lat, $lng]) {
        $r = $rows[$i] ?? null;
        if (!$r || !isset($r['current']['pm2_5'])) continue;
        $series = array_map(fn($v) => $v === null ? null : round((float) $v, 1), (array) ($r['hourly']['pm2_5'] ?? []));
        $items[] = ['name' => $name, 'cc' => $cc, 'lat' => $lat, 'lng' => $lng, 'pm25' => round((float) $r['current']['pm2_5'], 1), 'pm10' => isset($r['current']['pm10']) ? round((float) $r['current']['pm10'], 1) : null,
            'aqi' => isset($r['current']['us_aqi']) ? (int) $r['current']['us_aqi'] : null, 'time' => (string) ($r['current']['time'] ?? ''),
            'series' => $series, 'seriesStart' => (string) ($r['hourly']['time'][0] ?? ''), 'max24' => $series ? max(array_filter(array_slice($series, 25), fn($v) => $v !== null) ?: [0]) : null];
    }
    if (!$items) return null;
    usort($items, fn($a, $b) => $b['pm25'] <=> $a['pm25']);
    return ['count' => count($items), 'items' => $items, 'countries' => REGION_COUNTRIES + ['MY' => 'มาเลเซีย', 'CN' => 'จีน'],
        'note' => 'ค่าจากแบบจำลองคุณภาพอากาศ CAMS ผ่าน Open-Meteo (ความละเอียด ~10–40 กม.) ไม่ใช่ค่าที่สถานีวัดได้ — ใช้ดูภาพรวมฝุ่นข้ามพรมแดน · series = PM2.5 รายชั่วโมง ย้อน 24 ชม. และพยากรณ์ 24 ชม. · max24 = ค่าสูงสุดที่พยากรณ์ใน 24 ชม. ข้างหน้า',
        'credit' => 'Open-Meteo Air Quality API (CC BY 4.0) · Copernicus Atmosphere Monitoring Service (CAMS)'];
}
