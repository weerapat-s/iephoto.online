<?php
/**
 * รายงานจากผู้ใช้เว็บนี้ — จุด/ช่วงถนนน้ำท่วม และศูนย์พักพิงที่ผู้ใช้เพิ่มเอง
 *
 * รายงานน้ำท่วมถือเป็นข้อมูลที่ใช้ได้ทันที: ขึ้นแผนที่ทันที และถ้าจุดที่แจ้งอยู่บนถนน (ห่างไม่เกิน 120 ม.)
 * ระบบจับเข้ากับถนนเส้นนั้นแล้วบันทึกเป็น "ช่วงถนนน้ำท่วม" ยาวไม่เกิน ~400 ม. รอบจุดที่แจ้ง (รูปถนนจาก OpenStreetMap)
 *
 *   POST  api/report.php                     แจ้งน้ำท่วม — JSON { lat, lng, depth, pass?, note? }
 *                                            depth: ankle | shin | knee | waist | chest  (~10 · 25 · 45 · 80 · 120 ซม.)
 *                                            pass:  all (รถทุกชนิดผ่านได้) | big (รถเล็กผ่านไม่ได้) | none (ผ่านไม่ได้)
 *   POST  api/report.php?action=clear        แจ้งว่าจุดนั้นน้ำลดแล้ว — JSON { id } (ผู้แจ้งเดิมหรือผู้ดูแล = ปิดทันที · คนอื่นต้องแจ้งตรงกัน 2 คน)
 *   POST  api/report.php?action=shelter      เพิ่มศูนย์พักพิง — JSON { lat, lng, name, capacity?, tel?, note? } (อยู่บนแผนที่ 14 วัน)
 *   POST  api/report.php?action=shelter-gone แจ้งว่าศูนย์พักพิงนั้นปิดแล้ว/ไม่ถูกต้อง — JSON { id } (ผู้เพิ่มหรือผู้ดูแล = ลบทันที · คนอื่น 2 คน)
 *   GET   api/report.php                     รายงานน้ำท่วมที่ยังไม่หมดอายุ (24 ชม.)
 *   GET   api/report.php?format=roads        ช่วงถนนน้ำท่วมจากรายงาน เป็น GeoJSON (คุณสมบัติแบบเดียวกับชั้นถนนน้ำท่วม)
 *   GET   api/report.php?format=shelters     ศูนย์พักพิงที่ผู้ใช้เพิ่ม
 *
 * กันการใช้ในทางที่ผิด: รับเฉพาะ POST แบบ JSON จากหน้าเว็บนี้ (ตรวจ Origin) · 3 ครั้ง/10 นาที และ 12 ครั้ง/วัน ต่อ IP (นับทุกการส่ง) ·
 * ช่องล่อบอต · ตัดลิงก์ออกจากข้อความ · ไม่เก็บหมายเลข IP (เก็บค่าแฮชผสมกุญแจของเซิร์ฟเวอร์ ใช้จำกัดความถี่และจำผู้ส่งเท่านั้น)
 * ผู้ดูแลที่เข้าสู่ระบบ (api/admin-auth.php) ปิด/ลบรายการใดก็ได้ และศูนย์พักพิงที่ผู้ดูแลเพิ่มจะมีป้าย "ยืนยันแล้ว"
 * ข้อมูลอยู่ในไฟล์ cache/site_reports.json — ไม่ใช่ช่องทางแจ้งเหตุฉุกเฉิน (191 · 199 · 1669 · กทม. 1555 · ปภ. 1784)
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
date_default_timezone_set('Asia/Bangkok');

const REPORT_TTL = 86400;
const SHELTER_TTL = 14 * 86400;
const REPORT_DEPTH = ['ankle' => 10, 'shin' => 25, 'knee' => 45, 'waist' => 80, 'chest' => 120];
const REPORT_DEPTH_TH = ['ankle' => 'ระดับข้อเท้า', 'shin' => 'ครึ่งแข้ง', 'knee' => 'ระดับเข่า', 'waist' => 'ระดับเอว', 'chest' => 'ระดับอกขึ้นไป'];
const REPORT_UA = 'DisasterWatch69/1.0 (flood report road snapping; server-side, one lookup per report)';
const ROAD_MAX_DIST_M = 120;     // จุดที่แจ้งต้องอยู่ห่างถนนไม่เกินนี้ จึงบันทึกเป็นช่วงถนน
const ROAD_HALF_LEN_M = 200;     // ความยาวช่วงถนนด้านละเท่านี้จากจุดที่แจ้ง

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);
$file = "$cacheDir/site_reports.json";

function reportFail(string $msg, int $code = 400): void {
    http_response_code($code);
    echo json_encode(['error' => $msg], JSON_UNESCAPED_UNICODE);
    exit;
}
/** ค่าแฮชของ IP ผู้ส่ง ผสมกุญแจที่สุ่มเก็บไว้บนเซิร์ฟเวอร์ (ย้อนกลับเป็น IP ไม่ได้ และเทียบข้ามเว็บไม่ได้) */
function reportWho(string $cacheDir): string {
    $keyFile = "$cacheDir/report_key.txt";
    $key = (string) @file_get_contents($keyFile);
    if (strlen($key) < 32) { $key = bin2hex(random_bytes(32)); @file_put_contents($keyFile, $key, LOCK_EX); }
    return substr(hash_hmac('sha256', (string) ($_SERVER['REMOTE_ADDR'] ?? ''), $key), 0, 20);
}
/** ผู้ดูแลที่เข้าสู่ระบบแล้ว และส่ง CSRF token ของเซสชันมาด้วย */
function reportIsAdmin(): bool {
    static $admin = null;
    if ($admin !== null) return $admin;
    $admin = false;
    $lib = __DIR__ . '/../includes/admin-auth.php';
    if (empty($_COOKIE['PTTFLOODADMIN']) || !is_file($lib)) return false;
    require_once $lib;
    $token = (string) ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if (adminIsAuthenticated() && $token !== '' && hash_equals(adminCsrfToken(), $token)) $admin = true;
    if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
    return $admin;
}
/** ตัดรายการที่หมดอายุออก */
function reportPrune(?array $all): array {
    $now = time();
    $items = array_values(array_filter(is_array($all['items'] ?? null) ? $all['items'] : [], fn($it) => ($it['time'] ?? 0) > $now - REPORT_TTL));
    $shelters = array_values(array_filter(is_array($all['shelters'] ?? null) ? $all['shelters'] : [], fn($it) => ($it['time'] ?? 0) > $now - SHELTER_TTL));
    $hits = [];
    foreach (is_array($all['hits'] ?? null) ? $all['hits'] : [] as $who => $times) {
        $times = array_values(array_filter((array) $times, fn($t) => $t > $now - 86400));
        if ($times) $hits[$who] = $times;
    }
    return ['items' => $items, 'shelters' => $shelters, 'hits' => $hits];
}
function reportRead(string $file): array {
    return reportPrune(json_decode((string) @file_get_contents($file), true));
}
/** เปิดไฟล์แบบล็อก แก้ข้อมูลด้วย $change แล้วบันทึก — คืนค่าที่ $change คืน */
function reportUpdate(string $file, string $cacheDir, callable $change) {
    $fh = fopen($file, 'c+');
    if (!$fh) reportFail('เซิร์ฟเวอร์บันทึกข้อมูลไม่ได้ในขณะนี้', 500);
    flock($fh, LOCK_EX);
    $db = reportPrune(json_decode((string) stream_get_contents($fh), true));
    $result = $change($db);
    $db['items'] = array_slice($db['items'], -800);
    $db['shelters'] = array_slice($db['shelters'], -300);
    ftruncate($fh, 0); rewind($fh);
    fwrite($fh, json_encode($db, JSON_UNESCAPED_UNICODE));
    fflush($fh); flock($fh, LOCK_UN); fclose($fh);
    // ให้ชั้นข้อมูลที่ใช้ไฟล์นี้สร้างใหม่ในคำขอถัดไป (รายการใหม่ขึ้นแผนที่ทันที)
    $crowd = "$cacheDir/flood_crowd.json";
    if (is_file($crowd)) @touch($crowd, time() - 120);
    return $result;
}
/** จำกัดความถี่ต่อคน (ทุกการส่ง) — คืนข้อความเมื่อเกิน, null เมื่อผ่าน (และนับครั้งนี้) */
function reportLimit(array &$hits, string $who): ?string {
    $now = time();
    $mine = $hits[$who] ?? [];
    if (count(array_filter($mine, fn($t) => $t > $now - 600)) >= 3) return 'ส่งบ่อยเกินไป — ลองใหม่ในอีก 10 นาที';
    if (count($mine) >= 12) return 'ส่งครบจำนวนต่อวันแล้ว — ขอบคุณที่ช่วยรายงาน';
    $hits[$who][] = $now;
    return null;
}
function reportKm(float $lat1, float $lng1, float $lat2, float $lng2): float {
    $p = M_PI / 180;
    $a = 0.5 - cos(($lat2 - $lat1) * $p) / 2 + cos($lat1 * $p) * cos($lat2 * $p) * (1 - cos(($lng2 - $lng1) * $p)) / 2;
    return 12742 * asin(sqrt($a));
}
/** ข้อความจากผู้ใช้: ตัดลิงก์ อักขระควบคุม และช่องว่างซ้ำ — แสดงเป็นข้อความธรรมดาเท่านั้น */
function reportText($value, int $max): string {
    $text = trim(preg_replace('/\s+/u', ' ', preg_replace('~(?:https?://|www\.)\S+~iu', '', preg_replace('/[\x00-\x1F\x7F]/u', ' ', (string) ($value ?? '')))));
    return mb_strlen($text) > $max ? mb_substr($text, 0, $max) : $text;
}

/* =====================================================================
 * จับจุดที่แจ้งเข้ากับถนน (OpenStreetMap)
 * ===================================================================== */
function reportHttp(string $url, ?string $postJson = null, int $timeout = 8): ?array {
    $ch = curl_init($url);
    $opt = [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_ENCODING => '', CURLOPT_USERAGENT => REPORT_UA, CURLOPT_HTTPHEADER => ['Accept: application/json', 'Accept-Language: th,en;q=0.7']];
    if ($postJson !== null) { $opt[CURLOPT_POSTFIELDS] = $postJson; $opt[CURLOPT_HTTPHEADER][] = 'Content-Type: application/json'; }
    curl_setopt_array($ch, $opt);
    $body = curl_exec($ch);
    $ok = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && is_string($body);
    unset($ch);
    $json = $ok ? json_decode($body, true) : null;
    return is_array($json) ? $json : null;
}
/** ถอดรหัสเส้นแบบ encoded polyline (ความละเอียด 6 ตำแหน่ง) → [[lat, lng], …] */
function reportDecodePolyline(string $str): array {
    $out = []; $lat = 0; $lng = 0; $i = 0; $n = strlen($str);
    while ($i < $n) {
        foreach ([0, 1] as $which) {
            $shift = 0; $result = 0;
            do { if ($i >= $n) return $out; $b = ord($str[$i++]) - 63; $result |= ($b & 0x1f) << $shift; $shift += 5; } while ($b >= 0x20);
            $delta = ($result & 1) ? ~($result >> 1) : ($result >> 1);
            if ($which === 0) $lat += $delta; else $lng += $delta;
        }
        $out[] = [$lat / 1e6, $lng / 1e6];
    }
    return $out;
}
/**
 * ตัดช่วงถนนรอบจุดที่แจ้ง: หาจุดบนเส้นที่ใกล้ที่สุด แล้วเอาด้านละ ROAD_HALF_LEN_M เมตร
 * $line = [[lat, lng], …] · คืน ['line' => …, 'dist' => ระยะจากจุดถึงถนน (ม.), 'm' => ความยาวช่วง (ม.)] หรือ null
 */
function reportCutRoad(array $line, float $lat, float $lng): ?array {
    if (count($line) < 2) return null;
    $kx = cos(deg2rad($lat)) * 111320; $ky = 110540;
    $pts = array_map(fn($p) => [($p[1] - $lng) * $kx, ($p[0] - $lat) * $ky], $line);   // เมตร โดยจุดที่แจ้งเป็นจุดกำเนิด
    $best = INF; $bestS = 0; $cum = [0];
    for ($i = 1, $n = count($pts); $i < $n; $i++) {
        [$x1, $y1] = $pts[$i - 1]; [$x2, $y2] = $pts[$i];
        $dx = $x2 - $x1; $dy = $y2 - $y1; $len2 = $dx * $dx + $dy * $dy;
        $t = $len2 > 0 ? max(0, min(1, -($x1 * $dx + $y1 * $dy) / $len2)) : 0;
        $d = hypot($x1 + $t * $dx, $y1 + $t * $dy);
        $segLen = sqrt($len2);
        if ($d < $best) { $best = $d; $bestS = $cum[$i - 1] + $t * $segLen; }
        $cum[$i] = $cum[$i - 1] + $segLen;
    }
    if ($best > ROAD_MAX_DIST_M) return null;
    $from = max(0, $bestS - ROAD_HALF_LEN_M); $to = min(end($cum), $bestS + ROAD_HALF_LEN_M);
    if ($to - $from < 15) return null;                                 // ถนนสั้นเกินไปจะเป็นแค่จุด
    $at = function (float $s) use ($line, $cum): array {
        for ($i = 1, $n = count($cum); $i < $n; $i++) {
            if ($s <= $cum[$i] || $i === $n - 1) {
                $seg = $cum[$i] - $cum[$i - 1];
                $t = $seg > 0 ? max(0, min(1, ($s - $cum[$i - 1]) / $seg)) : 0;
                return [round($line[$i - 1][0] + ($line[$i][0] - $line[$i - 1][0]) * $t, 5), round($line[$i - 1][1] + ($line[$i][1] - $line[$i - 1][1]) * $t, 5)];
            }
        }
        return [round($line[0][0], 5), round($line[0][1], 5)];
    };
    $cut = [$at($from)];
    foreach ($cum as $i => $s) if ($s > $from && $s < $to) $cut[] = [round($line[$i][0], 5), round($line[$i][1], 5)];
    $cut[] = $at($to);
    return ['line' => $cut, 'dist' => (int) round($best), 'm' => (int) round($to - $from)];
}
/**
 * ถนนที่ใกล้จุดที่สุด — Nominatim (OpenStreetMap) ก่อน, Valhalla ของ FOSSGIS เป็นตัวสำรอง
 * Nominatim อนุญาตไม่เกิน 1 คำขอ/วินาที: ใช้ไฟล์ล็อกเว้นจังหวะระหว่างคำขอของทั้งเซิร์ฟเวอร์
 * คืน ['name', 'osm', 'line', 'm', 'dist'] หรือ null เมื่อไม่มีถนนใกล้จุดนั้น · false เมื่อบริการค้นถนนใช้ไม่ได้ (ลองใหม่ภายหลังได้)
 */
function reportSnapRoad(float $lat, float $lng, string $cacheDir) {
    $skip = ['steps', 'corridor', 'platform', 'construction', 'proposed', 'elevator', 'bus_stop', 'rest_area', 'services'];
    $reached = false;

    $gate = fopen("$cacheDir/nominatim.lock", 'c+');
    if ($gate) {
        flock($gate, LOCK_EX);
        $wait = 1.1 - (microtime(true) - (float) stream_get_contents($gate));
        if ($wait > 0 && $wait < 2) usleep((int) ($wait * 1e6));
    }
    $json = reportHttp(sprintf('https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=%.6f&lon=%.6f&zoom=17&polygon_geojson=1&layer=address', $lat, $lng), null, 7);
    if ($gate) { ftruncate($gate, 0); rewind($gate); fwrite($gate, (string) microtime(true)); flock($gate, LOCK_UN); fclose($gate); }
    if ($json) {
        $reached = true;
        $geo = $json['geojson'] ?? null;
        if (($json['category'] ?? '') === 'highway' && !in_array($json['type'] ?? '', $skip, true) && ($geo['type'] ?? '') === 'LineString') {
            $cut = reportCutRoad(array_map(fn($c) => [(float) $c[1], (float) $c[0]], $geo['coordinates']), $lat, $lng);
            if ($cut) return ['name' => reportText($json['name'] ?? '', 80), 'osm' => (int) ($json['osm_id'] ?? 0)] + $cut;
        }
    }

    // ตัวสำรอง: Valhalla ตอบเส้นของช่วงถนนที่ใกล้ที่สุดพร้อมชื่อ
    $val = reportHttp('https://valhalla1.openstreetmap.de/locate', json_encode(['locations' => [['lat' => $lat, 'lon' => $lng]], 'costing' => 'auto', 'verbose' => true]), 7);
    if ($val) {
        $reached = true;
        foreach ($val[0]['edges'] ?? [] as $edge) {
            $shape = (string) ($edge['edge_info']['shape'] ?? '');
            if ($shape === '' || ($edge['edge']['use'] ?? 'road') === 'steps') continue;
            $cut = reportCutRoad(reportDecodePolyline($shape), $lat, $lng);
            if ($cut) return ['name' => reportText($edge['edge_info']['names'][0] ?? '', 80), 'osm' => (int) ($edge['edge_info']['way_id'] ?? 0)] + $cut;
        }
    }
    return $reached ? null : false;
}

/* =====================================================================
 * รูปแบบที่ส่งออก (ไม่มีค่าแฮชของผู้ส่ง)
 * ===================================================================== */
/** รถแต่ละชนิดผ่านได้ไหม จากระดับน้ำและคำตอบของผู้แจ้ง — ok | caution | risky | blocked */
function reportVerdict(array $it): array {
    $cm = REPORT_DEPTH[$it['depth']] ?? 25;
    $by = fn(int $caution, int $risky, int $blocked) => $cm >= $blocked ? 'blocked' : ($cm >= $risky ? 'risky' : ($cm >= $caution ? 'caution' : 'ok'));
    $v = ['motorbike' => $by(10, 20, 35), 'sedan' => $by(10, 25, 40), 'pickup' => $by(25, 45, 70), 'truck' => $by(45, 80, 110)];
    $pass = $it['pass'] ?? null;
    if ($pass === 'none') $v = array_fill_keys(array_keys($v), 'blocked');
    elseif ($pass === 'big') { $v['motorbike'] = $v['sedan'] = 'blocked'; if ($v['pickup'] === 'ok') $v['pickup'] = 'caution'; }
    elseif ($pass === 'all') { foreach (['motorbike', 'sedan', 'pickup'] as $k) if (in_array($v[$k], ['risky', 'blocked'], true)) $v[$k] = 'caution'; if ($v['truck'] !== 'ok') $v['truck'] = 'caution'; }
    return $v;
}
function reportPublic(array $it): array {
    return ['id' => $it['id'], 'lat' => $it['lat'], 'lng' => $it['lng'], 't' => date('c', $it['time']), 'depth' => $it['depth'], 'cm' => REPORT_DEPTH[$it['depth']] ?? null,
        'pass' => $it['pass'] ?? null, 'note' => $it['note'] ?? '', 'cleared' => !empty($it['cleared']), 'confirms' => count($it['same'] ?? []),
        'road' => !empty($it['road']['line']) ? ['name' => $it['road']['name'] ?? '', 'm' => $it['road']['m'] ?? null] : null];
}
function shelterPublic(array $it): array {
    return ['id' => $it['id'], 'user' => true, 'verified' => !empty($it['admin']), 'name' => $it['name'], 'lat' => $it['lat'], 'lng' => $it['lng'],
        'capacity' => $it['capacity'] ?? null, 'tel' => $it['tel'] ?? '', 'note' => $it['note'] ?? '', 'added' => date('c', $it['time']), 'confirms' => count($it['same'] ?? [])];
}

/* =====================================================================
 * GET
 * ===================================================================== */
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    $format = (string) ($_GET['format'] ?? '');
    $db = reportRead($file);
    if ($format === 'shelters') {
        $list = array_values(array_filter($db['shelters'], fn($it) => empty($it['hidden'])));
        echo json_encode(['fetchedAt' => date('c'), 'count' => count($list), 'items' => array_map('shelterPublic', array_reverse($list)),
            'note' => 'ศูนย์พักพิงที่ผู้ใช้เว็บนี้เพิ่มเอง อยู่บนแผนที่ 14 วัน — โทรสอบถามก่อนเดินทาง'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($format === 'roads') {
        // รายงานที่ตอนแจ้งค้นถนนไม่สำเร็จ (บริการแผนที่ล่ม): ลองใหม่ทีละรายการ ไม่เกิน 3 ครั้ง ห่างกันอย่างน้อย 2 นาที
        $now = time();
        foreach ($db['items'] as $it) {
            $pending = !array_key_exists('road', $it) || !empty($it['snapPending']);   // ไม่มีคีย์ road = รายงานจากรุ่นก่อนที่ยังไม่เคยค้นถนน
            if (!$pending || !empty($it['cleared']) || ($it['snapTries'] ?? 0) >= 3 || ($it['snapAt'] ?? 0) > $now - 120) continue;
            $road = reportSnapRoad((float) $it['lat'], (float) $it['lng'], $cacheDir);
            $db = reportUpdate($file, $cacheDir, function (array &$db) use ($it, $road, $now) {
                foreach ($db['items'] as &$x) {
                    if ($x['id'] !== $it['id']) continue;
                    $x['snapTries'] = ($x['snapTries'] ?? 0) + 1; $x['snapAt'] = $now;
                    if ($road !== false) { $x['road'] = $road; unset($x['snapPending']); }
                }
                unset($x);
                return $db;
            });
            break;
        }
        $features = [];
        foreach ($db['items'] as $it) {
            if (empty($it['road']['line'])) continue;
            $features[] = ['type' => 'Feature',
                'geometry' => ['type' => 'LineString', 'coordinates' => array_map(fn($p) => [$p[1], $p[0]], $it['road']['line'])],
                'properties' => [
                    'id' => $it['id'], 'site' => true, 'name' => ($it['road']['name'] ?? '') !== '' ? $it['road']['name'] : 'ถนนไม่ทราบชื่อ',
                    'depthCm' => REPORT_DEPTH[$it['depth']] ?? null, 'depthTh' => REPORT_DEPTH_TH[$it['depth']] ?? '',
                    'closedAll' => ($it['pass'] ?? '') === 'none', 'closedSmall' => ($it['pass'] ?? '') === 'big', 'cleared' => !empty($it['cleared']),
                    'conf' => 1, 'updated' => $it['time'] * 1000, 'verdict' => !empty($it['cleared']) ? array_fill_keys(['motorbike', 'sedan', 'pickup', 'truck'], 'ok') : reportVerdict($it),
                    'sources' => ['site'], 'note' => $it['note'] ?? '', 'confirms' => count($it['same'] ?? []), 'lengthM' => $it['road']['m'] ?? null,
                ]];
        }
        echo json_encode(['type' => 'FeatureCollection', 'fetchedAt' => date('c'), 'features' => $features,
            'credit' => 'รายงานจากผู้ใช้เว็บนี้ · รูปถนน © ผู้ร่วมสร้าง OpenStreetMap (ODbL)'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    echo json_encode(['fetchedAt' => date('c'), 'count' => count($db['items']), 'items' => array_map('reportPublic', array_reverse($db['items'])),
        'note' => 'รายงานน้ำท่วมจากผู้ใช้เว็บนี้ หมดอายุใน 24 ชั่วโมง'], JSON_UNESCAPED_UNICODE);
    exit;
}
if ($method !== 'POST') reportFail('ใช้ GET หรือ POST', 405);

/* =====================================================================
 * POST
 * ===================================================================== */
// ไม่รับคำขอจากเว็บอื่น (เบราว์เซอร์ส่ง Origin มากับ POST ข้ามเว็บเสมอ)
$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin !== '' && strcasecmp((string) parse_url($origin, PHP_URL_HOST) . (parse_url($origin, PHP_URL_PORT) ? ':' . parse_url($origin, PHP_URL_PORT) : ''), (string) ($_SERVER['HTTP_HOST'] ?? '')) !== 0) reportFail('ไม่รับคำขอจากเว็บอื่น', 403);
if (stripos((string) ($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== 0) reportFail('ส่งเป็น JSON (Content-Type: application/json)', 415);
$in = json_decode((string) file_get_contents('php://input', false, null, 0, 4096), true);
if (!is_array($in)) reportFail('รูปแบบข้อมูลไม่ถูกต้อง');
if (!empty($in['website'])) { echo json_encode(['ok' => true]); exit; }   // ช่องล่อบอต — คนจริงไม่เห็นช่องนี้

$who = reportWho($cacheDir);
$admin = reportIsAdmin();
$action = (string) ($_GET['action'] ?? '');
$now = time();

// นับความถี่ก่อนทำอย่างอื่น (ผู้ดูแลไม่ถูกจำกัด)
if (!$admin) {
    $limited = reportUpdate($file, $cacheDir, fn(array &$db) => reportLimit($db['hits'], $who));
    if ($limited) reportFail($limited, 429);
}

/* ---------------- แจ้งว่าน้ำลดแล้ว / ศูนย์พักพิงปิดแล้ว ---------------- */
if ($action === 'clear' || $action === 'shelter-gone') {
    $id = (string) ($in['id'] ?? '');
    $key = $action === 'clear' ? 'items' : 'shelters';
    $flag = $action === 'clear' ? 'cleared' : 'hidden';
    $out = reportUpdate($file, $cacheDir, function (array &$db) use ($id, $key, $flag, $who, $admin) {
        foreach ($db[$key] as $i => &$it) {
            if ($it['id'] !== $id) continue;
            if ($admin || $it['who'] === $who) $it[$flag] = true;
            else {
                $it['gone'] = array_values(array_unique(array_merge($it['gone'] ?? [], [$who])));
                if (count($it['gone']) >= 2) $it[$flag] = true;
            }
            $done = !empty($it[$flag]);
            $need = $done ? 0 : 2 - count($it['gone'] ?? []);
            if ($done && $key === 'shelters') array_splice($db['shelters'], $i, 1);   // ศูนย์พักพิงที่ปิดแล้ว ลบออกเลย
            return ['ok' => true, 'done' => $done, 'cleared' => $done, 'need' => $need];
        }
        return null;
    });
    if (!$out) reportFail('ไม่พบรายการนี้ (อาจหมดอายุแล้ว)', 404);
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
    exit;
}

$lat = is_numeric($in['lat'] ?? null) ? round((float) $in['lat'], 5) : null;
$lng = is_numeric($in['lng'] ?? null) ? round((float) $in['lng'], 5) : null;
if ($lat === null || $lng === null || $lat < 5.5 || $lat > 20.6 || $lng < 97.3 || $lng > 105.7) reportFail('ตำแหน่งต้องอยู่ในประเทศไทย');
$note = reportText($in['note'] ?? '', 160);

/* ---------------- เพิ่มศูนย์พักพิง ---------------- */
if ($action === 'shelter') {
    $name = reportText($in['name'] ?? '', 80);
    if (mb_strlen($name) < 3) reportFail('ใส่ชื่อสถานที่อย่างน้อย 3 ตัวอักษร');
    $capacity = is_numeric($in['capacity'] ?? null) && $in['capacity'] > 0 && $in['capacity'] <= 50000 ? (int) $in['capacity'] : null;
    // เบอร์โทร: ตัวเลข 9–10 หลัก (ไม่บังคับ)
    $tel = preg_replace('/\D/', '', (string) ($in['tel'] ?? ''));
    if ($tel !== '' && (strlen($tel) < 9 || strlen($tel) > 10)) reportFail('เบอร์โทรต้องเป็นตัวเลข 9–10 หลัก (หรือเว้นว่าง)');
    $saved = reportUpdate($file, $cacheDir, function (array &$db) use ($lat, $lng, $name, $capacity, $tel, $note, $who, $admin, $now) {
        // จุดเดิม (ภายใน 100 ม.) ที่ชื่อเดียวกัน หรือผู้เพิ่มคนเดิม = แก้รายการเดิม · คนอื่นเพิ่มซ้ำ = ยืนยัน
        foreach ($db['shelters'] as &$it) {
            if (reportKm($lat, $lng, $it['lat'], $it['lng']) > 0.1) continue;
            if ($it['who'] === $who || $admin) {
                $it = array_merge($it, ['lat' => $lat, 'lng' => $lng, 'name' => $name, 'capacity' => $capacity, 'tel' => $tel, 'note' => $note, 'time' => $now, 'admin' => $admin || !empty($it['admin']), 'gone' => []]);
            } else {
                $it['same'] = array_values(array_unique(array_merge($it['same'] ?? [], [$who])));
                $it['time'] = $now;
            }
            return $it;
        }
        unset($it);
        $new = ['id' => 'h' . bin2hex(random_bytes(5)), 'lat' => $lat, 'lng' => $lng, 'name' => $name, 'capacity' => $capacity, 'tel' => $tel, 'note' => $note, 'time' => $now, 'who' => $who, 'admin' => $admin];
        $db['shelters'][] = $new;
        return $new;
    });
    echo json_encode(['ok' => true, 'shelter' => shelterPublic($saved), 'note' => 'เพิ่มศูนย์พักพิงแล้ว — อยู่บนแผนที่ 14 วัน'], JSON_UNESCAPED_UNICODE);
    exit;
}
if ($action !== '') reportFail('ไม่รู้จัก action นี้');

/* ---------------- แจ้งน้ำท่วม ---------------- */
$depth = (string) ($in['depth'] ?? '');
$pass = in_array($in['pass'] ?? null, ['all', 'big', 'none'], true) ? $in['pass'] : null;
if (!isset(REPORT_DEPTH[$depth])) reportFail('เลือกระดับน้ำ');

$saved = reportUpdate($file, $cacheDir, function (array &$db) use ($lat, $lng, $depth, $pass, $note, $who, $now) {
    // 1) คนเดิมแจ้งจุดเดิม (150 ม.) ภายใน 30 นาที = แก้รายงานเดิม
    foreach ($db['items'] as &$it) {
        if ($it['who'] === $who && $now - $it['time'] < 1800 && reportKm($lat, $lng, $it['lat'], $it['lng']) < 0.15) {
            $moved = reportKm($lat, $lng, $it['lat'], $it['lng']) > 0.03;
            $it = array_merge($it, ['lat' => $lat, 'lng' => $lng, 'time' => $now, 'depth' => $depth, 'pass' => $pass, 'note' => $note, 'cleared' => false, 'gone' => []]);
            if ($moved || empty($it['road'])) { unset($it['road']); $it['snapPending'] = true; $it['snapTries'] = 0; }
            return $it;
        }
    }
    unset($it);
    // 2) คนอื่นแจ้งจุดเดียวกันที่ยังไม่ปิด = ยืนยันรายงานเดิม และปรับระดับน้ำเป็นค่าล่าสุด
    foreach ($db['items'] as &$it) {
        if (empty($it['cleared']) && $it['who'] !== $who && reportKm($lat, $lng, $it['lat'], $it['lng']) < 0.15) {
            $it['same'] = array_values(array_unique(array_merge($it['same'] ?? [], [$who])));
            $it['time'] = $now; $it['depth'] = $depth; $it['pass'] = $pass ?? ($it['pass'] ?? null);
            if ($note !== '') $it['note'] = $note;
            return $it;
        }
    }
    unset($it);
    $new = ['id' => 'w' . bin2hex(random_bytes(5)), 'lat' => $lat, 'lng' => $lng, 'time' => $now, 'depth' => $depth, 'pass' => $pass, 'note' => $note, 'who' => $who, 'cleared' => false, 'snapPending' => true];
    $db['items'][] = $new;
    return $new;
});

// จับเข้ากับถนน (เรียกบริการแผนที่ภายนอก ทำนอกช่วงล็อกไฟล์) — ไม่มีถนนใกล้ = เก็บเป็นจุด · บริการล่ม = ลองใหม่ตอนมีคนเปิดชั้นถนน
if (!empty($saved['snapPending'])) {
    $road = reportSnapRoad($lat, $lng, $cacheDir);
    $saved = reportUpdate($file, $cacheDir, function (array &$db) use ($saved, $road, $now) {
        foreach ($db['items'] as &$it) {
            if ($it['id'] !== $saved['id']) continue;
            $it['snapTries'] = ($it['snapTries'] ?? 0) + 1; $it['snapAt'] = $now;
            if ($road !== false) { $it['road'] = $road; unset($it['snapPending']); }
            return $it;
        }
        return $saved;
    });
}
$roadOut = !empty($saved['road']['line']) ? ['name' => $saved['road']['name'], 'm' => $saved['road']['m']] : null;
echo json_encode(['ok' => true, 'report' => reportPublic($saved), 'depthTh' => REPORT_DEPTH_TH[$depth], 'road' => $roadOut,
    'note' => $roadOut ? 'บันทึกเป็นช่วงถนนน้ำท่วมแล้ว' : (!empty($saved['snapPending']) ? 'บันทึกเป็นจุดแล้ว — ระบบจะลองจับเข้ากับถนนอีกครั้ง' : 'บันทึกเป็นจุดแล้ว (ไม่พบถนนใกล้จุดนี้)')], JSON_UNESCAPED_UNICODE);
