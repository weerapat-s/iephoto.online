<?php
/**
 * เครื่องบินที่กำลังบินอยู่เหนือประเทศไทยและประเทศรอบข้าง (ตำแหน่งจากสัญญาณ ADS-B ที่เครือข่ายอาสาสมัครรับได้)
 *
 *   ?src=live   ทุกลำที่รับสัญญาณได้ในรัศมี 250 ไมล์ทะเลรอบ 4 จุด (กรุงเทพฯ เหนือ อีสาน ใต้): รหัส ICAO (hex) ชื่อเรียกขาน ทะเบียน แบบเครื่อง
 *               พิกัด ความสูง (ฟุต) ความเร็วเทียบพื้น (กม./ชม.) ทิศ (องศา) อัตราไต่/ลด รหัส squawk · emergency = เครื่องแจ้งเหตุฉุกเฉิน
 *               (squawk 7500 / 7600 / 7700 หรือสถานะฉุกเฉินของ ADS-B) — แคช 20 วินาที
 *   ?src=detail&hex=&callsign=   เที่ยวบินเดียว: สนามบินต้นทาง–ปลายทางและสายการบิน (ฐานข้อมูลชื่อเรียกขานของ adsbdb.com)
 *               เส้นทางที่บินมาจริงของเที่ยวนี้ (track = [lat, lng, ความสูงฟุต] จากบันทึกตำแหน่งของ adsb.lol · สำรอง OpenSky)
 *               ระยะที่บินมา/ที่เหลือ (กม. ตามแนววงกลมใหญ่) และข้อมูล/ภาพของเครื่องลำนั้นถ้าฐานข้อมูลมี — แคช 60 วินาทีต่อลำ
 *               routeUncertain = ตำแหน่งปัจจุบันอยู่ห่างแนวต้นทาง–ปลายทางมาก (ชื่อเรียกขานเดียวกันอาจใช้กับหลายเส้นทาง)
 *
 * ต้นทาง: adsb.lol (ข้อมูลเปิด ODbL) · สำรอง adsb.fi · OpenSky Network — เครื่องที่ปิดเครื่องส่งหรืออยู่นอกระยะเครื่องรับจะไม่ปรากฏ
 * สัญญาณ ADS-B ไม่มีต้นทาง/ปลายทาง — ค่าที่แสดงมาจากฐานข้อมูลเส้นทางตามชื่อเรียกขาน อาจไม่ตรงกับเที่ยวบินจริงของวันนี้
 * ไม่ใช่ข้อมูลของหน่วยงานควบคุมการจราจรทางอากาศ ห้ามใช้เพื่อการเดินอากาศ
 */
@ini_set('display_errors', '0');
date_default_timezone_set('Asia/Bangkok');
require_once __DIR__ . '/../includes/api-cache.php';

$src = (string) ($_GET['src'] ?? 'live');

/** ระยะตามแนววงกลมใหญ่ (กม.) */
function flKm(float $lat1, float $lng1, float $lat2, float $lng2): float {
    $p1 = deg2rad($lat1); $p2 = deg2rad($lat2);
    $a = sin(($p2 - $p1) / 2) ** 2 + cos($p1) * cos($p2) * sin(deg2rad($lng2 - $lng1) / 2) ** 2;
    return 12742 * asin(min(1, sqrt($a)));
}

if ($src === 'detail') {
    $hex = strtolower((string) ($_GET['hex'] ?? ''));
    $callsign = strtoupper(trim((string) ($_GET['callsign'] ?? '')));
    if (!preg_match('/^[0-9a-f]{6}$/', $hex) || ($callsign !== '' && !preg_match('/^[A-Z0-9]{2,8}$/', $callsign))) apiFail(400, 'ระบุ hex (ICAO 6 หลัก) และ callsign');
    $dir = __DIR__ . '/../cache/flights';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    apiCached("$dir/$hex" . ($callsign !== '' ? "_$callsign" : '') . '.json', 60, function () use ($hex, $callsign, $dir) {
        $sub = substr($hex, -2);
        $urls = ['full' => "https://adsb.lol/data/traces/$sub/trace_full_$hex.json", 'recent' => "https://adsb.lol/data/traces/$sub/trace_recent_$hex.json", 'ac' => "https://api.adsbdb.com/v0/aircraft/$hex"];
        if ($callsign !== '') $urls['route'] = "https://api.adsbdb.com/v0/callsign/$callsign";
        $res = apiFetch($urls, 15);

        /* ---- เส้นทางที่บินมา: รวมบันทึกของวันกับช่วงล่าสุด แล้วเอาเฉพาะเที่ยวปัจจุบัน ---- */
        $pts = [];
        foreach (['full', 'recent'] as $k) {
            $t = json_decode($res[$k] ?? '', true);
            if (!is_array($t['trace'] ?? null) || !is_numeric($t['timestamp'] ?? null)) continue;
            // แต่ละจุด = [วินาทีจาก timestamp, lat, lon, ความสูงหรือ "ground", ความเร็ว, ทิศ, ธง (2 = เริ่มเที่ยวใหม่), …]
            foreach ($t['trace'] as $p) if (is_numeric($p[1] ?? null) && is_numeric($p[2] ?? null)) $pts[(int) round(($t['timestamp'] + $p[0]) * 10)] = [$t['timestamp'] + $p[0], (float) $p[1], (float) $p[2], $p[3] ?? null, (int) ($p[6] ?? 0)];
        }
        ksort($pts);
        $leg = []; $prev = null;
        foreach ($pts as $p) {
            $ground = $p[3] === 'ground';
            // เที่ยวใหม่: ธงของต้นทาง · เคยอยู่บนพื้นแล้วขึ้นบิน · หรือสัญญาณหายเกิน 3 ชม.
            if ($prev && (($p[4] & 2) || $p[0] - $prev[0] > 3 * 3600 || ($prev[3] === 'ground' && !$ground && $p[0] - $prev[0] > 600))) $leg = [];
            $leg[] = $p; $prev = $p;
        }
        $track = []; $source = $leg ? 'adsb.lol' : null;
        if (!$leg) {
            // สำรอง: OpenSky (เส้นทางของเที่ยวล่าสุด)
            $os = json_decode(apiFetch(['o' => "https://opensky-network.org/api/tracks/all?icao24=$hex&time=0"], 12)['o'] ?? '', true);
            foreach ($os['path'] ?? [] as $p) if (is_numeric($p[1] ?? null) && is_numeric($p[2] ?? null)) $leg[] = [(float) $p[0], (float) $p[1], (float) $p[2], is_numeric($p[3] ?? null) ? $p[3] * 3.28084 : null, 0];
            if ($leg) $source = 'opensky';
        }
        $step = max(1, (int) ceil(count($leg) / 260));
        foreach ($leg as $i => $p) if ($i % $step === 0 || $i === count($leg) - 1) $track[] = [round($p[1], 4), round($p[2], 4), is_numeric($p[3]) ? (int) round($p[3]) : 0];
        $flown = 0.0;
        for ($i = 1; $i < count($track); $i++) $flown += flKm($track[$i - 1][0], $track[$i - 1][1], $track[$i][0], $track[$i][1]);
        $here = $track ? $track[count($track) - 1] : null;

        /* ---- ต้นทาง–ปลายทาง จากชื่อเรียกขาน ---- */
        $route = json_decode($res['route'] ?? '', true)['response']['flightroute'] ?? null;
        $airport = function ($a) {
            if (!is_array($a) || !is_numeric($a['latitude'] ?? null) || !is_numeric($a['longitude'] ?? null)) return null;
            $clean = fn($v, int $n = 80) => mb_substr(trim(strip_tags((string) ($v ?? ''))), 0, $n);
            return ['iata' => $clean($a['iata_code'] ?? '', 4), 'icao' => $clean($a['icao_code'] ?? '', 4), 'name' => $clean($a['name'] ?? ''), 'city' => $clean($a['municipality'] ?? '', 60),
                'country' => $clean($a['country_name'] ?? '', 60), 'lat' => round((float) $a['latitude'], 4), 'lng' => round((float) $a['longitude'], 4)];
        };
        $origin = $airport($route['origin'] ?? null); $dest = $airport($route['destination'] ?? null);
        $out = ['hex' => $hex, 'callsign' => $callsign ?: null, 'airline' => is_array($route['airline'] ?? null) ? mb_substr(strip_tags((string) ($route['airline']['name'] ?? '')), 0, 80) : null,
            'flightNo' => isset($route['callsign_iata']) ? mb_substr(strip_tags((string) $route['callsign_iata']), 0, 10) : null,
            'origin' => $origin, 'destination' => $dest, 'track' => $track, 'trackSource' => $source, 'flownKm' => $track ? (int) round($flown) : null,
            'remainingKm' => null, 'totalKm' => null, 'progress' => null, 'routeUncertain' => false];
        if ($origin && $dest) {
            $total = flKm($origin['lat'], $origin['lng'], $dest['lat'], $dest['lng']);
            $out['totalKm'] = (int) round($total);
            if ($here) {
                $toDest = flKm($here[0], $here[1], $dest['lat'], $dest['lng']); $fromOrigin = flKm($origin['lat'], $origin['lng'], $here[0], $here[1]);
                $out['remainingKm'] = (int) round($toDest);
                $out['progress'] = $fromOrigin + $toDest > 0 ? (int) round($fromOrigin / ($fromOrigin + $toDest) * 100) : null;
                // อยู่ห่างแนวต้นทาง–ปลายทางเกินควร (ทางอ้อมรวมยาวกว่าเส้นตรงเกิน 35% และเกิน 300 กม.) = เส้นทางในฐานข้อมูลอาจไม่ใช่ของเที่ยวนี้
                $out['routeUncertain'] = $fromOrigin + $toDest > $total * 1.35 && $fromOrigin + $toDest - $total > 300;
            }
        }
        /* ---- ข้อมูลของเครื่องลำนี้ (มีเฉพาะลำที่ฐานข้อมูลรู้จัก) ---- */
        $ac = json_decode($res['ac'] ?? '', true)['response']['aircraft'] ?? null;
        if (is_array($ac)) {
            $photo = fn($u) => is_string($u) && preg_match('#^https://[A-Za-z0-9.-]+/[^\s"<>]+\.(jpe?g|png|webp)$#i', $u) ? $u : null;
            $out['aircraft'] = ['type' => mb_substr(strip_tags((string) ($ac['type'] ?? '')), 0, 60) ?: null, 'manufacturer' => mb_substr(strip_tags((string) ($ac['manufacturer'] ?? '')), 0, 60) ?: null,
                'owner' => mb_substr(strip_tags((string) ($ac['registered_owner'] ?? '')), 0, 80) ?: null, 'reg' => mb_substr(strip_tags((string) ($ac['registration'] ?? '')), 0, 12) ?: null,
                'photo' => $photo($ac['url_photo'] ?? null), 'photoThumb' => $photo($ac['url_photo_thumbnail'] ?? null)];
        } else $out['aircraft'] = null;
        if (!$track && !$origin && !$dest) return null;
        if (random_int(1, 25) === 1) foreach (glob("$dir/*.json*") ?: [] as $old) if (time() - filemtime($old) > 1800) @unlink($old);
        return $out + ['note' => 'ต้นทาง–ปลายทางมาจากฐานข้อมูลเส้นทางตามชื่อเรียกขาน อาจไม่ตรงกับเที่ยวบินจริงของวันนี้ · เส้นทางที่บินมาจากตำแหน่งที่เครื่องรับ ADS-B บันทึกได้ (ช่วงที่ไม่มีเครื่องรับจะเป็นเส้นตรง) · ระยะที่เหลือวัดตามแนววงกลมใหญ่',
            'credit' => 'เส้นทาง: adsbdb.com · ตำแหน่งที่บินมา: adsb.lol (ODbL) / OpenSky Network', 'creditUrl' => 'https://www.adsbdb.com/'];
    }, 'ดึงรายละเอียดเที่ยวบินไม่สำเร็จ');
}
if ($src !== 'live') apiFail(400, 'ระบุ src=live หรือ src=detail&hex=&callsign=');

apiCached(__DIR__ . '/../cache/flights_live.json', 20, function () {
    $points = [[13.7, 100.6], [18.3, 99.5], [16.0, 103.6], [8.3, 99.5]];
    $num = fn($v, int $dp = 0) => is_numeric($v) ? round((float) $v, $dp) : null;
    $via = 'adsb.lol';
    $urls = [];
    foreach ($points as $i => [$lat, $lng]) $urls[$i] = "https://api.adsb.lol/v2/point/$lat/$lng/250";
    $bodies = apiFetch($urls, 12);
    $rows = [];
    foreach ($bodies as $body) foreach (json_decode($body, true)['ac'] ?? [] as $a) $rows[] = $a;
    if (!$bodies) {
        // สำรอง 1: adsb.fi (รูปแบบเดียวกัน · จำกัด 1 คำขอ/วินาที จึงขอเฉพาะ 2 จุดหลัก)
        $via = 'adsb.fi';
        foreach ([$points[0], $points[2]] as $n => [$lat, $lng]) {
            if ($n) usleep(1100000);
            $body = apiFetch(['a' => "https://opendata.adsb.fi/api/v2/lat/$lat/lon/$lng/dist/250"], 12)['a'] ?? null;
            foreach (json_decode((string) $body, true)['aircraft'] ?? [] as $a) $rows[] = $a;
        }
    }
    $items = [];
    foreach ($rows as $a) {
        $hex = strtolower(trim((string) ($a['hex'] ?? '')));
        if (!preg_match('/^~?[0-9a-f]{6}$/', $hex) || !is_numeric($a['lat'] ?? null) || !is_numeric($a['lon'] ?? null) || isset($items[$hex])) continue;
        if (($a['seen_pos'] ?? 0) > 90) continue;                                    // ตำแหน่งเก่าเกิน 90 วินาที
        $ground = ($a['alt_baro'] ?? null) === 'ground';
        $squawk = preg_match('/^\d{4}$/', (string) ($a['squawk'] ?? '')) ? $a['squawk'] : null;
        $em = (string) ($a['emergency'] ?? '');
        $emergency = in_array($squawk, ['7500', '7600', '7700'], true) || ($em !== '' && $em !== 'none');
        $items[$hex] = ['hex' => ltrim($hex, '~'), 'flight' => trim((string) ($a['flight'] ?? '')) ?: null, 'reg' => trim((string) ($a['r'] ?? '')) ?: null, 'type' => trim((string) ($a['t'] ?? '')) ?: null,
            'lat' => round((float) $a['lat'], 4), 'lng' => round((float) $a['lon'], 4), 'ground' => $ground, 'alt' => $ground ? 0 : $num($a['alt_baro'] ?? $a['alt_geom'] ?? null),
            'kmh' => is_numeric($a['gs'] ?? null) ? (int) round($a['gs'] * 1.852) : null, 'track' => $num($a['track'] ?? $a['true_heading'] ?? $a['mag_heading'] ?? null),
            'vrate' => $num($a['baro_rate'] ?? $a['geom_rate'] ?? null), 'squawk' => $squawk, 'cat' => preg_match('/^[A-D][0-7]$/', (string) ($a['category'] ?? '')) ? $a['category'] : null,
            'emergency' => $emergency, 'emergencyKind' => $emergency ? ($squawk === '7500' ? 'hijack' : ($squawk === '7600' ? 'radio' : ($em !== '' && $em !== 'none' ? $em : 'general'))) : null];
    }
    if (!$items) {
        // สำรอง 2: OpenSky Network (ไม่มีทะเบียน/แบบเครื่อง · โควตาผู้ใช้ทั่วไปจำกัด)
        $body = apiFetch(['o' => 'https://opensky-network.org/api/states/all?lamin=4&lomin=96&lamax=22&lomax=108'], 12)['o'] ?? null;
        $states = json_decode((string) $body, true)['states'] ?? null;
        if (!is_array($states)) return null;
        $via = 'opensky';
        foreach ($states as $s) {
            if (!is_numeric($s[5] ?? null) || !is_numeric($s[6] ?? null)) continue;
            $sq = preg_match('/^\d{4}$/', (string) ($s[14] ?? '')) ? $s[14] : null;
            $items[(string) $s[0]] = ['hex' => (string) $s[0], 'flight' => trim((string) ($s[1] ?? '')) ?: null, 'reg' => null, 'type' => null, 'lat' => round((float) $s[6], 4), 'lng' => round((float) $s[5], 4),
                'ground' => !empty($s[8]), 'alt' => !empty($s[8]) ? 0 : (is_numeric($s[7] ?? null) ? (int) round($s[7] * 3.28084) : null), 'kmh' => is_numeric($s[9] ?? null) ? (int) round($s[9] * 3.6) : null,
                'track' => $num($s[10] ?? null), 'vrate' => is_numeric($s[11] ?? null) ? (int) round($s[11] * 196.85) : null, 'squawk' => $sq, 'cat' => null,
                'emergency' => in_array($sq, ['7500', '7600', '7700'], true), 'emergencyKind' => in_array($sq, ['7500', '7600', '7700'], true) ? 'general' : null];
        }
    }
    $items = array_values($items);
    $air = array_values(array_filter($items, fn($it) => !$it['ground']));
    $em = array_values(array_filter($items, fn($it) => $it['emergency']));
    return ['via' => $via, 'count' => count($items), 'airborne' => count($air), 'ground' => count($items) - count($air),
        'emergencies' => array_map(fn($it) => ['hex' => $it['hex'], 'flight' => $it['flight'], 'squawk' => $it['squawk'], 'kind' => $it['emergencyKind'], 'lat' => $it['lat'], 'lng' => $it['lng']], $em),
        'items' => $items,
        'note' => 'ตำแหน่งจากสัญญาณ ADS-B ที่เครื่องรับของอาสาสมัครรับได้ — เครื่องที่ไม่ส่งสัญญาณหรืออยู่นอกระยะจะไม่ปรากฏ · ไม่ใช่ข้อมูลทางการของวิทยุการบินฯ ห้ามใช้เพื่อการเดินอากาศ',
        'credit' => 'ตำแหน่งเครื่องบิน: adsb.lol (ODbL) · สำรอง adsb.fi · OpenSky Network', 'creditUrl' => 'https://adsb.lol/'];
}, 'ดึงตำแหน่งเครื่องบินไม่สำเร็จ');
