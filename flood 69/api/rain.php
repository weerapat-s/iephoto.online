<?php
/**
 * ฝนทั่วประเทศ — สถานีวัดฝนอัตโนมัติ และการตรวจ "ตอนนี้ฝนตกที่ไหน" จากสถานี + เรดาร์
 *
 *   ?src=stations   ฝนสะสม 1 ชม. / 24 ชม. ของสถานีโทรมาตรทั่วประเทศ ~4,600 สถานี (คลังข้อมูลน้ำแห่งชาติ ThaiWater: ทน. สสน. ปภ. ชป. อต. กฟผ. ฯลฯ)
 *                   รวมสถานีของ กทม. (ผ่าน POPNIX Flood ซึ่งมีค่า 3 ชม. ด้วย) — แคช 5 นาที
 *                   ผลลัพธ์เป็นตารางแบบย่อ: fields = ชื่อคอลัมน์, rows = ค่าตามลำดับคอลัมน์ ·
 *                   คอลัมน์ t / prov / ag เป็นเลขลำดับในอาร์เรย์ times / provinces / agencies
 *   ?src=now        ฝนที่กำลังตกขณะนี้ — แคช 2 นาที
 *                   gauges: สถานีที่วัดฝนได้ในชั่วโมงล่าสุด · radar: ช่องพื้นที่ 0.1° (~11 กม.) ที่เรดาร์พบกลุ่มฝน ·
 *                   provinces: จังหวัดที่มีฝน เรียงจากหนักไปเบา
 *
 * ระดับความแรง (level) ใช้เกณฑ์เดียวกันทั้งสถานีและเรดาร์:
 *   1 ฝนเบา (< 2.5 มม./ชม.) · 2 ปานกลาง (2.5–10) · 3 หนัก (10–50) · 4 หนักมาก (> 50)
 *
 * ข้อควรรู้: สถานีรายงานเป็นรอบ (ส่วนใหญ่ทุกชั่วโมง) จึงช้ากว่าฝนจริงได้ถึง 1 ชม. · เรดาร์อัปเดตทุก 10 นาทีแต่เป็นภาพประมาณ
 * อาจมีสัญญาณรบกวนใกล้ที่ตั้งเรดาร์ · null = ไม่มีค่า (ไม่ใช่ 0) · เวลาเป็นเวลาไทย · ไม่ใช่ประกาศเตือนภัยของกรมอุตุนิยมวิทยา
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Bangkok');

const RAIN_CREDIT = 'ฝนรายสถานี: คลังข้อมูลน้ำแห่งชาติ (ThaiWater) สถาบันสารสนเทศทรัพยากรน้ำ · สถานี กทม.: สำนักการระบายน้ำ ผ่าน POPNIX Flood · เรดาร์: RainViewer';
const RAIN_UA = 'WaterWatch69/1.0 (server-side cache; one request per refresh window)';
/** ขอบเขตที่วิเคราะห์เรดาร์ (ครอบประเทศไทย) และขนาดช่อง */
const RAIN_BOX = [5.5, 97.3, 20.6, 105.7];
const RAIN_STEP = 0.1;
const RAIN_LEVEL_TH = [1 => 'ฝนเบา', 2 => 'ฝนปานกลาง', 3 => 'ฝนหนัก', 4 => 'ฝนหนักมาก'];

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);

$src = (string) ($_GET['src'] ?? '');
$ttls = ['stations' => 300, 'now' => 120];
if (!isset($ttls[$src])) {
    http_response_code(400);
    echo json_encode(['error' => 'ระบุ src=stations หรือ now'], JSON_UNESCAPED_UNICODE);
    exit;
}
$ttl = $ttls[$src];
$file = "$cacheDir/rain_$src.json";

/** ส่งไฟล์แคชออกไปตรง ๆ (บีบอัดเมื่อเบราว์เซอร์รับได้ — ตารางสถานีทั้งประเทศใหญ่ ~500 KB) */
function rainRespond(string $file, int $ttl, bool $stale): void {
    $body = (string) @file_get_contents($file);
    if ($body === '' || $body[0] !== '{') return;
    if ($stale) $body = '{"stale":true,' . substr($body, 1);
    $age = time() - filemtime($file);
    header('Cache-Control: public, max-age=' . ($stale ? 15 : max(5, min($ttl, $ttl - $age))));
    if (function_exists('gzencode') && !ini_get('zlib.output_compression') && str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip')) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        $body = gzencode($body, 6);
    }
    echo $body;
    exit;
}

function rainGet(string $url, int $timeout = 25): ?string {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => RAIN_UA,
    ]);
    $body = curl_exec($ch);
    $ok = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && is_string($body) && $body !== '';
    unset($ch);
    return $ok ? $body : null;
}

/** ความแรงจากฝน 1 ชั่วโมง (มม.) — 0 = ไม่นับว่าฝนตก (ต่ำกว่า 0.5 มม. อาจเป็นน้ำค้าง/ค่ากระตุกของเครื่องวัด) */
function rainLevel(?float $mm): int {
    if ($mm === null || $mm < 0.5) return 0;
    return $mm < 2.5 ? 1 : ($mm < 10 ? 2 : ($mm < 50 ? 3 : 4));
}

/** สถานี กทม. จาก POPNIX Flood — ใช้ไฟล์แคชเดียวกับ api/popnix.php?src=rain เพื่อไม่เรียกต้นทางซ้ำ */
function rainBmaStations(string $cacheDir): array {
    $file = "$cacheDir/popnix_rain.json";
    if (!is_file($file) || time() - filemtime($file) > 600) {
        $json = json_decode((string) rainGet('https://flood.pop.in.th/api_rain.php', 12), true);
        if (is_array($json) && is_array($json['stations'] ?? null)) {
            $json['fetchedAt'] = date('c');
            $json['credit'] = 'ข้อมูล: สำนักการระบายน้ำ กรุงเทพมหานคร ผ่าน POPNIX Flood (flood.pop.in.th) · ฝน: สถาบันสารสนเทศทรัพยากรน้ำ (สสน.)';
            $json['creditUrl'] = 'https://flood.pop.in.th';
            @file_put_contents($file, json_encode($json, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
        }
    }
    $data = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
    // สถานีของหน่วยงานอื่นในชุดนี้ซ้ำกับคลังข้อมูลน้ำแห่งชาติ จึงเก็บเฉพาะของ กทม.
    return array_values(array_filter($data['stations'] ?? [], fn($st) => ($st['agency'] ?? '') === 'กทม.' && ($st['online'] ?? true)));
}

/** สร้างตารางสถานีทั่วประเทศ — คืน null เมื่อต้นทางหลักดึงไม่ได้ */
function rainBuildStations(string $cacheDir): ?array {
    $json = json_decode((string) rainGet('https://api-v3.thaiwater.net/api/v1/thaiwater30/public/rain_24h', 40), true);
    $rows = $json['data'] ?? null;
    if (!is_array($rows) || count($rows) < 100) return null;

    $times = []; $provinces = []; $agencies = [];
    $index = function (array &$list, string $value): int {
        if (!isset($list[$value])) $list[$value] = count($list);
        return $list[$value];
    };
    $num = fn($v) => is_numeric($v) ? round((float) $v, 1) : null;
    $out = []; $latest = ''; $wet = 0; $now = time();
    foreach ($rows as $r) {
        $st = $r['station'] ?? [];
        $lat = (float) ($st['tele_station_lat'] ?? 0); $lng = (float) ($st['tele_station_long'] ?? 0);
        if ($lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
        $t = (string) ($r['rainfall_datetime'] ?? '');
        $ts = $t !== '' ? strtotime($t) : false;
        if (!$ts || $now - $ts > 86400) continue;                    // ค่าที่ค้างเกิน 1 วันไม่นับเป็นข้อมูลปัจจุบัน
        if ($t > $latest && $ts <= $now + 900) $latest = $t;
        $r1 = $num($r['rain_1h'] ?? null); $r24 = $num($r['rain_24h'] ?? null);
        if ($r1 !== null && $r1 < 0) $r1 = null;
        if ($r24 !== null && $r24 < 0) $r24 = null;
        if ($r1 === null && $r24 === null) continue;
        if ($r1 >= 0.5 && $now - $ts <= 6000) $wet++;
        $geo = $r['geocode'] ?? [];
        $out[] = [
            'tw' . (int) ($st['id'] ?? 0),
            trim((string) ($st['tele_station_name']['th'] ?? $st['tele_station_name']['en'] ?? '')),
            round($lat, 4), round($lng, 4), $r1, null, $r24,
            $index($times, $t),
            $index($provinces, (string) ($geo['province_name']['th'] ?? '')),
            (string) ($geo['amphoe_name']['th'] ?? ''),
            $index($agencies, (string) ($r['agency']['agency_shortname']['th'] ?? '')),
        ];
    }
    $bma = 0;
    foreach (rainBmaStations($cacheDir) as $st) {
        if (!is_numeric($st['lat'] ?? null) || !is_numeric($st['lng'] ?? null)) continue;
        $t = substr((string) ($st['measured_at'] ?? ''), 0, 16);
        $ts = $t !== '' ? strtotime($t) : false;
        if (!$ts || $now - $ts > 86400) continue;
        if ($t > $latest && $ts <= $now + 900) $latest = $t;
        $r1 = $num($st['r1h'] ?? null);
        if ($r1 >= 0.5 && $now - $ts <= 6000) $wet++;
        $out[] = [
            str_contains((string) $st['code'], ':') ? (string) $st['code'] : 'bma:' . $st['code'], (string) $st['name'], round((float) $st['lat'], 4), round((float) $st['lng'], 4),
            $r1, $num($st['r3h'] ?? null), $num($st['r24h'] ?? null),
            $index($times, $t), $index($provinces, (string) ($st['province'] ?? 'กรุงเทพมหานคร')), (string) ($st['district'] ?? ''), $index($agencies, 'กทม.'),
        ];
        $bma++;
    }
    return [
        'fetchedAt' => date('c'), 'latest' => $latest, 'count' => count($out), 'wet1h' => $wet, 'bmaStations' => $bma,
        'fields' => ['code', 'name', 'lat', 'lng', 'r1h', 'r3h', 'r24h', 't', 'prov', 'amp', 'ag'],
        'times' => array_keys($times), 'provinces' => array_keys($provinces), 'agencies' => array_keys($agencies),
        'rows' => $out,
        'credit' => RAIN_CREDIT, 'creditUrl' => 'https://www.thaiwater.net/',
    ];
}

/** ตารางสถานี (จากแคช หรือสร้างใหม่เมื่อเกินอายุ) — ใช้ทั้ง src=stations และ src=now */
function rainStations(string $cacheDir, int $ttl): ?array {
    $file = "$cacheDir/rain_stations.json";
    if (is_file($file) && time() - filemtime($file) < $ttl) return json_decode((string) file_get_contents($file), true);
    $data = rainBuildStations($cacheDir);
    if ($data) { @file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX); return $data; }
    if (!is_file($file)) return null;
    @touch($file, time() - $ttl + 60);                               // ต้นทางเงียบ — เว้น 1 นาทีก่อนลองใหม่
    $old = json_decode((string) file_get_contents($file), true);
    if (is_array($old)) $old['stale'] = true;
    return $old;
}

/**
 * ความแรงของฝนจากสีของจุดภาพเรดาร์ — เทียบกับตารางสี "Universal Blue" ของ RainViewer (rainviewer.com/api/color-schemes.html)
 * แปลง dBZ เป็นอัตราฝนโดยประมาณด้วยสูตร Marshall–Palmer: 30 dBZ ≈ 2.7 · 40 ≈ 11.5 · 50 ≈ 49 มม./ชม.
 * ต่ำกว่า 15 dBZ (สีเบจโปร่งแสง) เป็นเมฆ/ละออง ไม่นับเป็นฝน
 */
function radarLevel(int $r, int $g, int $b): int {
    static $anchors = [   // [สี, ระดับ] เรียงตาม dBZ: 10 · 15 18 20 23 25 28 · 30 33 35 38 · 40 43 45 48 50 · 53 55 58 60 65
        [0xcec087, 0],
        [0x88ddee, 1], [0x36bae5, 1], [0x00a3e0, 1], [0x0088bf, 1], [0x0077aa, 1], [0x006295, 1],
        [0x005588, 2], [0x004a70, 2], [0xffee00, 2], [0xffc500, 2],
        [0xffaa00, 3], [0xff8b00, 3], [0xff4400, 3], [0xd91b00, 3], [0xc10000, 3],
        [0x760000, 4], [0xffaaff, 4], [0xff8bff, 4], [0xff77ff, 4], [0xffffff, 4],
    ];
    static $seen = [];
    $key = ($r << 16) | ($g << 8) | $b;
    if (isset($seen[$key])) return $seen[$key];
    $best = 0; $bestD = PHP_INT_MAX;
    foreach ($anchors as [$c, $lv]) {
        $d = ($r - ($c >> 16)) ** 2 + ($g - (($c >> 8) & 0xFF)) ** 2 + ($b - ($c & 0xFF)) ** 2;
        if ($d < $bestD) { $bestD = $d; $best = $lv; }
    }
    return $seen[$key] = $best;
}

/** ช่องพื้นที่ที่เรดาร์พบฝน: ['time' => epoch, 'cells' => ["y:x" => level]] โดย y, x = floor(พิกัด / RAIN_STEP) */
function rainRadarCells(): ?array {
    $meta = json_decode((string) rainGet('https://api.rainviewer.com/public/weather-maps.json', 12), true);
    $past = $meta['radar']['past'] ?? [];
    $frame = $past ? end($past) : null;
    if (!$frame || empty($frame['path']) || !function_exists('imagecreatefromstring')) return null;
    $host = rtrim((string) ($meta['host'] ?? 'https://tilecache.rainviewer.com'), '/');
    if (!str_starts_with($host, 'https://')) return null;

    // ซูม 5 ภาพขนาด 512 จุด: 1 จุด ≈ 2.4 กม. — ประเทศไทยอยู่ในไทล์ x 24–25, y 14–15
    $z = 5; $size = 512; $world = $size * (1 << $z);
    $mh = curl_multi_init(); $handles = [];
    foreach ([24, 25] as $tx) foreach ([14, 15] as $ty) {
        $ch = curl_init("$host{$frame['path']}/$size/$z/$tx/$ty/2/0_0.png");
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => RAIN_UA]);
        curl_multi_add_handle($mh, $ch);
        $handles["$tx:$ty"] = $ch;
    }
    do { $state = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $state === CURLM_OK);

    [$south, $west, $north, $east] = RAIN_BOX;
    $px = fn(float $lng) => ($lng + 180) / 360 * $world;
    $py = fn(float $lat) => (1 - asinh(tan(deg2rad($lat))) / M_PI) / 2 * $world;
    $x0 = (int) floor($px($west)); $x1 = (int) ceil($px($east));
    $y0 = (int) floor($py($north)); $y1 = (int) ceil($py($south));
    $counts = []; $got = 0;
    foreach ($handles as $key => $ch) {
        $body = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 ? curl_multi_getcontent($ch) : '';
        curl_multi_remove_handle($mh, $ch);
        $img = $body ? @imagecreatefromstring($body) : false;
        if (!$img) continue;
        $got++;
        [$tx, $ty] = array_map('intval', explode(':', $key));
        $ox = $tx * $size; $oy = $ty * $size;
        $true = imageistruecolor($img);
        for ($y = max($y0, $oy), $yEnd = min($y1, $oy + $size); $y < $yEnd; $y++) {
            $lat = rad2deg(atan(sinh(M_PI * (1 - 2 * ($y + 0.5) / $world))));
            $cy = (int) floor($lat / RAIN_STEP);
            for ($x = max($x0, $ox), $xEnd = min($x1, $ox + $size); $x < $xEnd; $x++) {
                $c = imagecolorat($img, $x - $ox, $y - $oy);
                if ($true) { $a = ($c >> 24) & 0x7F; if ($a > 40) continue; $lv = radarLevel(($c >> 16) & 0xFF, ($c >> 8) & 0xFF, $c & 0xFF); }
                else { $rgba = imagecolorsforindex($img, $c); if ($rgba['alpha'] > 40) continue; $lv = radarLevel($rgba['red'], $rgba['green'], $rgba['blue']); }
                if (!$lv) continue;
                $cell = $cy . ':' . (int) floor((($x + 0.5) / $world * 360 - 180) / RAIN_STEP);
                $counts[$cell][$lv] = ($counts[$cell][$lv] ?? 0) + 1;
            }
        }
    }
    curl_multi_close($mh);
    if ($got < 4) return null;                                       // ภาพไม่ครบ — ไม่สรุปจากภาพบางส่วน

    // ช่องหนึ่งมี ~20 จุดภาพ: นับเป็นฝนเมื่อมีอย่างน้อย 4 จุด · ระดับ = ระดับสูงสุดที่มีอย่างน้อย 2 จุด (กันจุดรบกวนเดี่ยว ๆ)
    $cells = [];
    foreach ($counts as $cell => $by) {
        if (array_sum($by) < 4) continue;
        $level = 1;
        for ($lv = 4, $acc = 0; $lv >= 2; $lv--) { $acc += $by[$lv] ?? 0; if ($acc >= 2) { $level = $lv; break; } }
        $cells[$cell] = $level;
    }
    return ['time' => (int) $frame['time'], 'cells' => $cells];
}

/** ฟังก์ชันหาจังหวัดจากพิกัด (รูปขอบเขตจาก assets/data/boundaries.json) */
function rainProvinceLocator(): callable {
    $data = json_decode((string) @file_get_contents(__DIR__ . '/../assets/data/boundaries.json'), true);
    $shapes = $data['provinces'] ?? [];
    return function (float $lat, float $lng) use ($shapes): string {
        foreach ($shapes as $p) {
            [$lat0, $lng0, $lat1, $lng1] = $p['bbox'];
            if ($lat < $lat0 || $lat > $lat1 || $lng < $lng0 || $lng > $lng1) continue;
            foreach ($p['rings'] as $ring) {
                $hit = false;
                for ($i = 0, $n = count($ring), $j = $n - 1; $i < $n; $j = $i++) {
                    [$yi, $xi] = $ring[$i]; [$yj, $xj] = $ring[$j];
                    if (($yi > $lat) !== ($yj > $lat) && $lng < ($xj - $xi) * ($lat - $yi) / ($yj - $yi) + $xi) $hit = !$hit;
                }
                if ($hit) return (string) $p['name'];
            }
        }
        return '';
    };
}

function rainBuildNow(string $cacheDir): ?array {
    $now = time();
    $stations = rainStations($cacheDir, 300);
    $radar = rainRadarCells();
    if (!$stations && !$radar) return null;

    $prov = [];   // ชื่อจังหวัด => สถิติ
    $touch = function (string $name) use (&$prov): void {
        if (!isset($prov[$name])) $prov[$name] = ['name' => $name, 'level' => 0, 'cells' => 0, 'heavyCells' => 0, 'stations' => 0, 'max1h' => null, 'top' => null, 'lat' => null, 'lng' => null, '_w' => 0, '_lat' => 0, '_lng' => 0];
    };

    /* ---- สถานี: วัดฝนได้ในชั่วโมงล่าสุด และค่ายังไม่เก่าเกิน 100 นาที ---- */
    $gauges = ['latest' => null, 'total' => 0, 'fresh' => 0, 'wet' => 0, 'top' => [], 'stale' => true];
    if ($stations) {
        $F = array_flip($stations['fields']);
        $gauges['latest'] = $stations['latest'] ?? null;
        $gauges['total'] = count($stations['rows']);
        $gauges['stale'] = !empty($stations['stale']) || !$gauges['latest'] || $now - strtotime((string) $gauges['latest']) > 3 * 3600;
        $wet = [];
        foreach ($stations['rows'] as $row) {
            $ts = strtotime((string) ($stations['times'][$row[$F['t']]] ?? ''));
            if (!$ts || $now - $ts > 6000) continue;
            $gauges['fresh']++;
            $mm = $row[$F['r1h']];
            $lv = rainLevel($mm === null ? null : (float) $mm);
            if (!$lv) continue;
            $name = (string) ($stations['provinces'][$row[$F['prov']]] ?? '');
            $item = ['code' => $row[$F['code']], 'name' => $row[$F['name']], 'province' => $name, 'amphoe' => $row[$F['amp']], 'lat' => $row[$F['lat']], 'lng' => $row[$F['lng']],
                'r1h' => (float) $mm, 'level' => $lv, 't' => $stations['times'][$row[$F['t']]]];
            $wet[] = $item;
            if ($name === '') continue;
            $touch($name);
            $p = &$prov[$name];
            $p['stations']++;
            if ($p['max1h'] === null || $mm > $p['max1h']) { $p['max1h'] = (float) $mm; $p['top'] = $item['name']; $p['lat'] = $item['lat']; $p['lng'] = $item['lng']; }
            $p['level'] = max($p['level'], $lv);
            unset($p);
        }
        usort($wet, fn($a, $b) => $b['r1h'] <=> $a['r1h']);
        $gauges['wet'] = count($wet);
        // ทุกสถานีที่ฝนกำลังตก ให้เบราว์เซอร์ใช้หาฝนใกล้ตำแหน่งผู้ใช้ (คำนวณในเครื่องผู้ใช้ ตำแหน่งไม่ถูกส่งมาที่เซิร์ฟเวอร์)
        $gauges['top'] = array_slice($wet, 0, 400);
    }

    /* ---- เรดาร์: ช่องที่พบฝน แยกตามจังหวัด ---- */
    $radarOut = ['time' => null, 'ageMin' => null, 'stale' => true, 'step' => RAIN_STEP, 'cells' => []];
    if ($radar) {
        $age = (int) round(($now - $radar['time']) / 60);
        $radarOut['time'] = date('c', $radar['time']); $radarOut['ageMin'] = $age;
        $radarOut['stale'] = $age > 40;
        if (!$radarOut['stale']) {
            $locate = rainProvinceLocator();
            foreach ($radar['cells'] as $cell => $lv) {
                [$cy, $cx] = array_map('intval', explode(':', $cell));
                $lat = ($cy + 0.5) * RAIN_STEP; $lng = ($cx + 0.5) * RAIN_STEP;
                $name = $locate($lat, $lng);
                if ($name === '') continue;                           // นอกประเทศ (ทะเล/ประเทศเพื่อนบ้าน)
                $radarOut['cells'][] = [$cy, $cx, $lv];
                $touch($name);
                $p = &$prov[$name];
                $p['cells']++;
                if ($lv >= 3) $p['heavyCells']++;
                if ($lv >= 4) $p['_very'] = ($p['_very'] ?? 0) + 1;
                $w = $lv * $lv; $p['_w'] += $w; $p['_lat'] += $lat * $w; $p['_lng'] += $lng * $w;
                $p['_max'] = max($p['_max'] ?? 0, $lv);
                unset($p);
            }
        }
    }

    /* ---- รวมเป็นรายจังหวัด ---- */
    $list = [];
    foreach ($prov as $p) {
        // เรดาร์อย่างเดียว: ต้องพบอย่างน้อย 3 ช่อง (~360 ตร.กม.) หรือมีช่องระดับปานกลางขึ้นไป — กันสัญญาณรบกวนจุดเดียว
        $radarSays = $p['cells'] >= 3 || ($p['cells'] > 0 && ($p['_max'] ?? 0) >= 2);
        if (!$p['stations'] && !$radarSays) continue;
        if ($radarSays) {
            // ระดับจากเรดาร์อย่างเดียว: "หนัก" ต้องพบอย่างน้อย 2 ช่อง · "หนักมาก" อย่างน้อย 3 ช่อง (เรดาร์มักประเมินสูงกว่าที่สถานีวัดได้)
            $radarLevel = min(2, $p['_max'] ?? 1);
            if ($p['heavyCells'] >= 2) $radarLevel = 3;
            if (($p['_very'] ?? 0) >= 3) $radarLevel = 4;
            $p['level'] = max($p['level'], $radarLevel);
            if ($p['lat'] === null && $p['_w'] > 0) { $p['lat'] = round($p['_lat'] / $p['_w'], 3); $p['lng'] = round($p['_lng'] / $p['_w'], 3); }
        }
        $p['level'] = max(1, $p['level']);
        $p['source'] = $p['stations'] && $radarSays ? 'both' : ($p['stations'] ? 'gauge' : 'radar');
        unset($p['_w'], $p['_lat'], $p['_lng'], $p['_max'], $p['_very']);
        $list[] = $p;
    }
    usort($list, fn($a, $b) => [$b['level'], $b['max1h'] ?? 0, $b['cells']] <=> [$a['level'], $a['max1h'] ?? 0, $a['cells']]);

    $level = $list ? max(array_column($list, 'level')) : 0;
    if (!$list) $summary = ($gauges['stale'] && $radarOut['stale']) ? 'ยังไม่มีข้อมูลฝนล่าสุด' : 'ขณะนี้ไม่พบฝนในประเทศไทย';
    else {
        $names = array_map(fn($p) => $p['name'], array_slice($list, 0, 4));
        $summary = 'ฝนกำลังตกใน ' . count($list) . ' จังหวัด' . ($level >= 3 ? ' — ' . RAIN_LEVEL_TH[$level] . 'ที่ ' . $list[0]['name'] : '')
            . ' · ' . implode(' ', $names) . (count($list) > 4 ? ' และอีก ' . (count($list) - 4) . ' จังหวัด' : '');
    }
    return [
        'fetchedAt' => date('c'), 'raining' => (bool) $list, 'level' => $level, 'levelTh' => RAIN_LEVEL_TH[$level] ?? 'ไม่มีฝน', 'summary' => $summary,
        'provinces' => $list, 'gauges' => $gauges, 'radar' => $radarOut,
        'levels' => RAIN_LEVEL_TH,
        'note' => 'สถานีรายงานเป็นรอบ จึงช้ากว่าฝนจริงได้ถึง 1 ชั่วโมง · เรดาร์เป็นภาพประมาณ · ไม่ใช่ประกาศเตือนภัยของกรมอุตุนิยมวิทยา',
        'credit' => RAIN_CREDIT,
    ];
}

/* ---------------------------------------------------------------- ตอบ */
if (is_file($file) && time() - filemtime($file) < $ttl) rainRespond($file, $ttl, false);

// ให้คำขอเดียวไปดึงต้นทาง ที่เหลือใช้ผลเดิมไปก่อน
$lock = fopen($file . '.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
    if (is_file($file)) rainRespond($file, $ttl, false);
    flock($lock, LOCK_EX);
    if (is_file($file) && time() - filemtime($file) < $ttl) rainRespond($file, $ttl, false);
}
@set_time_limit(90);

if ($src === 'stations') {
    $data = rainStations($cacheDir, $ttl);
    if (!$data) {
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข้อมูลฝนจากคลังข้อมูลน้ำแห่งชาติไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    rainRespond($file, $ttl, !empty($data['stale']));
}

$data = rainBuildNow($cacheDir);
if (!$data) {
    if (is_file($file)) { @touch($file, time() - $ttl + 30); rainRespond($file, $ttl, true); }
    http_response_code(502);
    echo json_encode(['error' => 'ดึงข้อมูลฝนไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
    exit;
}
@file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
rainRespond($file, $ttl, false);
