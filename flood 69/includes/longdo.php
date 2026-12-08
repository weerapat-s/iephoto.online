<?php
/**
 * Longdo Map API (ฝั่งเซิร์ฟเวอร์เท่านั้น) พร้อมทางสำรองเมื่อ key หมดอายุหรือใช้ไม่ได้
 *
 *   longdoStatus()                     สถานะ: active · reason · expires · daysLeft (ไม่เปิดเผย key)
 *   longdoSearch($keyword, $lat, $lng) ค้นหาสถานที่ (POI ไทย ซอย จุดสังเกต)           สำรอง: Nominatim (includes/geocode.php)
 *   placeReverse($lat, $lng)           ที่อยู่จากพิกัด                                   สำรอง: Nominatim reverse
 *   routeBetween($from, $to)           เส้นทางรถยนต์ (Longdo หลีกเลี่ยงรถติดตามสภาพจริง)   สำรอง: OSRM (ไม่รู้สภาพจราจร)
 *   longdoSpeed($lat, $lng)            ความเร็วจริงของถนนใกล้จุด                          สำรอง: ไม่มี (คืน null)
 *   longdoTrafficTile($z, $x, $y)      ภาพสีสภาพจราจรจาก vector tile ของ Longdo Traffic   สำรอง: ไม่มี (ชั้นนี้ปิด)
 *
 * key และวันหมดอายุอยู่ใน includes/ai-secret.php (longdo_api_key, longdo_key_expires) — ห้ามส่ง key ออกไปกับผลลัพธ์หรือบันทึกลง log
 * Longdo ผูก key กับโดเมน: ส่ง Referer เป็นที่อยู่ของเว็บนี้เอง (longdo_referer ในไฟล์เดียวกัน หรือจากชื่อโฮสต์ของคำขอ)
 * — โดเมนที่ไม่ได้ลงทะเบียนกับ key จะได้ "API Key Error" แล้วระบบสลับไปทางสำรองเอง
 * ตรวจจับ key ใช้ไม่ได้: ต้นทางตอบ "API Key Error" หรือ HTTP 401/403 → หยุดเรียก Longdo 6 ชม. แล้วลองใหม่ (เผื่อเพิ่มโดเมน/ต่ออายุแล้ว)
 */
const LONGDO_UA = 'WaterWatch69/1.0 (Longdo Map API client; cached)';

function longdoConfig(): array {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $file = __DIR__ . '/ai-secret.php';
    $s = is_file($file) ? (array) (include $file) : [];
    $host = preg_replace('/[^A-Za-z0-9.:-]/', '', (string) ($_SERVER['HTTP_HOST'] ?? ''));
    // เปิดเว็บผ่าน 127.0.0.1 / [::1] = เครื่องเดียวกับ localhost — ส่งชื่อ localhost (key ที่ผูกกับ localhost จึงไม่ถูกปฏิเสธจนพักไป 6 ชม.)
    $host = preg_replace('/^(127\.0\.0\.1|\[::1\])(?=:|$)/', 'localhost', $host);
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' ? 'https' : 'http';
    return $cfg = ['key' => trim((string) ($s['longdo_api_key'] ?? '')), 'expires' => trim((string) ($s['longdo_key_expires'] ?? '')),
        'referer' => trim((string) ($s['longdo_referer'] ?? '')) ?: ($host !== '' ? "$scheme://$host/" : 'http://localhost/')];
}

function longdoStateFile(): string {
    $dir = __DIR__ . '/../cache/longdo';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    return "$dir/state.json";
}

/** สถานะการใช้งาน — active = เรียก Longdo ได้ตอนนี้ */
function longdoStatus(): array {
    $c = longdoConfig();
    $st = json_decode((string) @file_get_contents(longdoStateFile()), true) ?: [];
    $tz = new DateTimeZone('Asia/Bangkok');
    $end = $c['expires'] !== '' ? strtotime($c['expires'] . ' 23:59:59 Asia/Bangkok') : null;
    $daysLeft = $end ? (int) floor(($end - time()) / 86400) : null;
    $reason = null;
    if ($c['key'] === '') $reason = 'nokey';
    elseif ($end && time() > $end) $reason = 'expired';
    elseif ((int) ($st['failUntil'] ?? 0) > time()) $reason = 'rejected';
    return ['active' => $reason === null, 'reason' => $reason, 'expires' => $c['expires'] ?: null, 'daysLeft' => $daysLeft,
        'expiresSoon' => $daysLeft !== null && $daysLeft >= 0 && $daysLeft <= 7, 'lastOk' => $st['lastOk'] ?? null, 'lastFail' => $st['lastFail'] ?? null,
        'retryAt' => (int) ($st['failUntil'] ?? 0) > time() ? date('c', (int) $st['failUntil']) : null,
        'reasons' => ['nokey' => 'ยังไม่ได้ตั้งค่า key', 'expired' => 'key หมดอายุแล้ว', 'rejected' => 'Longdo ตอบว่า key ใช้กับเว็บนี้ไม่ได้ (โดเมนยังไม่ได้ลงทะเบียน หรือ key ถูกยกเลิก) — ลองใหม่อัตโนมัติทุก 6 ชม.'],
        'today' => (new DateTime('now', $tz))->format('Y-m-d')];
}

function longdoMark(bool $ok, string $why = ''): void {
    $file = longdoStateFile();
    $st = json_decode((string) @file_get_contents($file), true) ?: [];
    if ($ok) { $st['lastOk'] = date('c'); unset($st['failUntil']); }
    else { $st['lastFail'] = date('c') . ($why !== '' ? ' ' . $why : ''); $st['failUntil'] = time() + 6 * 3600; }
    @file_put_contents($file, json_encode($st), LOCK_EX);
}

/** เรียก Longdo (จำผลไว้ $ttl วินาที) — คืนข้อความดิบ หรือ null เมื่อ key ใช้ไม่ได้/ต้นทางล่ม */
function longdoFetch(string $url, array $q, int $ttl, int $timeout = 12): ?string {
    if (!longdoStatus()['active']) return null;
    $dir = __DIR__ . '/../cache/longdo';
    $cacheFile = "$dir/c_" . md5($url . '?' . http_build_query($q)) . '.txt';
    if ($ttl > 0 && is_file($cacheFile) && time() - filemtime($cacheFile) < $ttl) return (string) file_get_contents($cacheFile);
    $c = longdoConfig();
    $ch = curl_init($url . '?' . http_build_query($q + ['key' => $c['key']]));
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_USERAGENT => LONGDO_UA, CURLOPT_HTTPHEADER => ['Referer: ' . $c['referer']], CURLOPT_ENCODING => '']);
    $body = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    unset($ch);
    if (!is_string($body)) return null;                                                // เครือข่ายขัดข้อง — ไม่ถือว่า key เสีย
    if (stripos($body, 'API Key Error') !== false || $status === 401 || $status === 403) { longdoMark(false, "HTTP $status"); return null; }
    if ($status !== 200) return null;
    longdoMark(true);
    if ($ttl > 0) @file_put_contents($cacheFile, $body, LOCK_EX);
    if (random_int(1, 200) === 1) foreach (glob("$dir/c_*.txt") ?: [] as $old) if (time() - filemtime($old) > 31 * 86400) @unlink($old);
    return $body;
}

/* ---------------------------------------------------------------- ค้นหาสถานที่ ---------------------------------------------------------------- */

/**
 * ค้นหาสถานที่ด้วย Longdo — $lat/$lng = จุดอ้างอิงเพื่อจัดลำดับผลใกล้ก่อน (เช่นจุดกลางจังหวัด) · คืน [['name','lat','lng','address','type'], ...] หรือ null
 * (null = ใช้ Longdo ไม่ได้ ให้ผู้เรียกใช้ทางสำรอง · [] = ค้นแล้วไม่พบ)
 */
function longdoSearch(string $keyword, ?float $lat = null, ?float $lng = null, int $limit = 5): ?array {
    $keyword = trim(preg_replace('/\s+/u', ' ', $keyword));
    if (mb_strlen($keyword) < 3) return [];
    $q = ['keyword' => $keyword, 'limit' => $limit, 'locale' => 'th'];
    if ($lat !== null && $lng !== null) { $q['lat'] = round($lat, 3); $q['lon'] = round($lng, 3); $q['span'] = '150km'; }
    $body = longdoFetch('https://search.longdo.com/mapsearch/json/search', $q, 14 * 86400);
    if ($body === null) return null;
    $out = [];
    foreach (json_decode($body, true)['data'] ?? [] as $d) {
        if (!is_numeric($d['lat'] ?? null) || !is_numeric($d['lon'] ?? null)) continue;
        $out[] = ['name' => (string) ($d['name'] ?? ''), 'lat' => round((float) $d['lat'], 6), 'lng' => round((float) $d['lon'], 6), 'address' => (string) ($d['address'] ?? ''), 'type' => (string) ($d['type'] ?? '')];
    }
    return $out;
}

/** เลือกผลค้นหาที่ตรงที่สุด: ชื่อมีคำค้น · ที่อยู่อยู่ในจังหวัด/เขตที่ระบุ · ชื่อสั้นกว่า (ตัวสถานที่เอง ไม่ใช่ร้านในสถานที่) */
function longdoBest(array $hits, string $keyword, string $district = '', string $province = ''): ?array {
    $kw = mb_strtolower(str_replace(' ', '', $keyword)); $best = null; $bestScore = -INF;
    foreach ($hits as $i => $h) {
        $name = mb_strtolower(str_replace(' ', '', $h['name']));
        $score = -$i * 0.5;
        if ($kw !== '' && mb_strpos($name, $kw) !== false) $score += 4 - min(3, (mb_strlen($name) - mb_strlen($kw)) / 6);
        if ($province !== '') $score += mb_strpos($h['address'], $province) !== false || ($province === 'กรุงเทพมหานคร' && mb_strpos($h['address'], 'กรุงเทพ') !== false) ? 3 : -6;
        if ($district !== '' && mb_strpos($h['address'], $district) !== false) $score += 2;
        if ($score > $bestScore) { $bestScore = $score; $best = $h; }
    }
    return $best && $bestScore > 0 ? $best : null;
}

/* ---------------------------------------------------------------- ที่อยู่จากพิกัด ---------------------------------------------------------------- */

function placeReverse(float $lat, float $lng): ?array {
    $lat = round($lat, 4); $lng = round($lng, 4);
    $body = longdoFetch('https://api.longdo.com/map/services/address', ['lat' => $lat, 'lon' => $lng, 'noelevation' => 1, 'locale' => 'th'], 30 * 86400);
    if ($body !== null) {
        $d = json_decode($body, true);
        if (is_array($d) && !empty($d['province'])) {
            $parts = array_values(array_filter([$d['road'] ?? '', $d['subdistrict'] ?? '', $d['district'] ?? '', $d['province'] ?? '']));
            return ['label' => implode(' ', $parts), 'road' => $d['road'] ?? null, 'aoi' => $d['aoi'] ?? null, 'subdistrict' => $d['subdistrict'] ?? null,
                'district' => $d['district'] ?? null, 'province' => $d['province'], 'postcode' => $d['postcode'] ?? null, 'provider' => 'longdo'];
        }
    }
    // สำรอง: Nominatim (ไม่เกิน 1 คำขอ/วินาที · จำผล 30 วัน)
    $dir = __DIR__ . '/../cache/longdo';
    $file = "$dir/rev_" . md5("$lat,$lng") . '.json';
    if (is_file($file) && time() - filemtime($file) < 30 * 86400) return json_decode((string) file_get_contents($file), true);
    $lock = fopen("$dir/nominatim.lock", 'c');
    if ($lock) { flock($lock, LOCK_EX); $wait = 1.1 - (microtime(true) - (float) @filemtime("$dir/nominatim.lock")); if ($wait > 0 && $wait < 2) usleep((int) ($wait * 1e6)); }
    $res = apiFetch(['r' => "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=th&lat=$lat&lon=$lng"], 10);
    if ($lock) { @touch("$dir/nominatim.lock"); flock($lock, LOCK_UN); }
    $a = json_decode($res['r'] ?? '', true)['address'] ?? null;
    if (!is_array($a)) return null;
    $out = ['label' => implode(' ', array_values(array_filter([$a['road'] ?? '', $a['suburb'] ?? $a['quarter'] ?? '', $a['city_district'] ?? $a['county'] ?? $a['town'] ?? $a['city'] ?? '', $a['state'] ?? $a['province'] ?? '']))),
        'road' => $a['road'] ?? null, 'aoi' => null, 'subdistrict' => $a['suburb'] ?? $a['quarter'] ?? null, 'district' => $a['city_district'] ?? $a['county'] ?? $a['town'] ?? null,
        'province' => $a['state'] ?? $a['province'] ?? $a['city'] ?? null, 'postcode' => $a['postcode'] ?? null, 'provider' => 'nominatim'];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return $out;
}

/* ---------------------------------------------------------------- เส้นทาง ---------------------------------------------------------------- */

/**
 * เส้นทางรถยนต์ $from → $to ([lat, lng]) — คืน ['line' => [[lat,lng],...], 'km', 'min', 'provider', 'traffic' (bool = เวลาคิดสภาพจราจรจริง), 'steps' => [...]]
 * Longdo mode t = ใช้ถนนสายหลัก หลีกเลี่ยงรถติด (ตามสภาพจราจรขณะนั้น) · สำรอง OSRM (เวลาจากความเร็วจำกัดของถนน ไม่รู้รถติด)
 */
function routeBetween(array $from, array $to): ?array {
    $q = ['flon' => round($from[1], 5), 'flat' => round($from[0], 5), 'tlon' => round($to[1], 5), 'tlat' => round($to[0], 5), 'mode' => 't', 'type' => 1 | 16, 'locale' => 'th'];
    $body = longdoFetch('https://api.longdo.com/RouteService/geojson/route', $q, 300, 20);
    $j = $body !== null ? json_decode($body, true) : null;
    if (is_array($j['features'] ?? null) && $j['features']) {
        $line = []; $m = 0.0; $s = 0.0; $steps = [];
        foreach ($j['features'] as $f) {
            foreach ($f['geometry']['coordinates'] ?? [] as $xy) {
                $p = [round((float) $xy[1], 5), round((float) $xy[0], 5)];
                if (!$line || $line[count($line) - 1] !== $p) $line[] = $p;
            }
            $m += (float) ($f['properties']['distance'] ?? 0); $s += (float) ($f['properties']['interval'] ?? 0);
            if (($f['properties']['distance'] ?? 0) >= 300 && count($steps) < 12) $steps[] = ['road' => (string) ($f['properties']['name'] ?? ''), 'km' => round(($f['properties']['distance'] ?? 0) / 1000, 1)];
        }
        if (count($line) >= 2) return ['line' => $line, 'km' => round($m / 1000, 1), 'min' => (int) round($s / 60), 'provider' => 'longdo', 'traffic' => true, 'steps' => $steps];
    }
    // สำรอง: OSRM สาธิต (router.project-osrm.org) — ใช้เฉพาะเมื่อผู้ใช้ขอ จำผลไว้ 10 นาที
    $key = md5(json_encode([$from, $to]));
    $file = __DIR__ . "/../cache/longdo/osrm_$key.json";
    if (is_file($file) && time() - filemtime($file) < 600) return json_decode((string) file_get_contents($file), true);
    $url = sprintf('https://router.project-osrm.org/route/v1/driving/%F,%F;%F,%F?overview=full&geometries=geojson&steps=true', $from[1], $from[0], $to[1], $to[0]);
    $r = json_decode(apiFetch(['o' => $url], 15)['o'] ?? '', true)['routes'][0] ?? null;
    if (!is_array($r)) return null;
    $line = array_map(fn($xy) => [round((float) $xy[1], 5), round((float) $xy[0], 5)], $r['geometry']['coordinates'] ?? []);
    $steps = [];
    foreach ($r['legs'][0]['steps'] ?? [] as $st) if (($st['distance'] ?? 0) >= 300 && count($steps) < 12 && !empty($st['name'])) $steps[] = ['road' => (string) $st['name'], 'km' => round($st['distance'] / 1000, 1)];
    $out = ['line' => $line, 'km' => round(($r['distance'] ?? 0) / 1000, 1), 'min' => (int) round(($r['duration'] ?? 0) / 60), 'provider' => 'osrm', 'traffic' => false, 'steps' => $steps];
    if (count($line) >= 2) @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    return count($line) >= 2 ? $out : null;
}

/* ---------------------------------------------------------------- ความเร็วจราจร ---------------------------------------------------------------- */

/** ความเร็วจริงของถนนที่ใกล้จุดที่สุด (รัศมี ~100 ม.) — ['road', 'kmh', 'source'] หรือ null (ไม่มีข้อมูล หรือใช้ Longdo ไม่ได้) */
function longdoSpeed(float $lat, float $lng): ?array {
    $body = longdoFetch('https://api.longdo.com/RouteService/json/traffic/speed', ['lat' => round($lat, 5), 'lon' => round($lng, 5), 'range' => 0.001, 'locale' => 'th'], 180);
    $d = $body !== null ? json_decode($body, true) : null;
    if (!is_array($d) || !is_numeric($d['speed'] ?? null) || (float) $d['speed'] <= 0) return null;
    return ['road' => (string) ($d['road'] ?? ''), 'kmh' => (float) $d['speed'], 'source' => (string) ($d['source'] ?? ''), 'lat' => (float) ($d['lat'] ?? $lat), 'lng' => (float) ($d['lon'] ?? $lng)];
}

/* ---------------------------------------------------------------- ภาพสีสภาพจราจร (จาก vector tile) ---------------------------------------------------------------- */

/** อ่าน varint จาก protobuf */
function mvtVarint(string $b, int &$i): int {
    $v = 0; $shift = 0;
    while ($i < strlen($b)) { $c = ord($b[$i++]); $v |= ($c & 0x7f) << $shift; if ($c < 0x80) break; $shift += 7; }
    return $v;
}

/** ถอด Mapbox Vector Tile เฉพาะที่ใช้: ชั้นแรก → [extent, [[tags (key => value), geometry (คำสั่ง)], ...]] */
function mvtDecode(string $b): ?array {
    $i = 0; $n = strlen($b); $layer = null;
    while ($i < $n) {
        $key = mvtVarint($b, $i); $field = $key >> 3; $wire = $key & 7;
        if ($wire !== 2) return null;
        $len = mvtVarint($b, $i);
        if ($field === 3 && $layer === null) $layer = substr($b, $i, $len);
        $i += $len;
    }
    if ($layer === null) return null;
    $keys = []; $vals = []; $raw = []; $extent = 4096; $i = 0; $n = strlen($layer);
    while ($i < $n) {
        $key = mvtVarint($layer, $i); $field = $key >> 3; $wire = $key & 7;
        if ($wire === 0) { $v = mvtVarint($layer, $i); if ($field === 5) $extent = $v; continue; }
        if ($wire !== 2) return null;
        $len = mvtVarint($layer, $i); $chunk = substr($layer, $i, $len); $i += $len;
        if ($field === 3) $keys[] = $chunk;
        elseif ($field === 2) $raw[] = $chunk;
        elseif ($field === 4) {                                                       // Value: string 1 · float 2 · double 3 · int 4 · uint 5 · sint 6 · bool 7
            $j = 0; $k = mvtVarint($chunk, $j); $f = $k >> 3; $val = null;
            if ($f === 1) { $l = mvtVarint($chunk, $j); $val = substr($chunk, $j, $l); }
            elseif ($f === 2) $val = unpack('g', substr($chunk, $j, 4))[1];
            elseif ($f === 3) $val = unpack('e', substr($chunk, $j, 8))[1];
            elseif ($f === 6) { $u = mvtVarint($chunk, $j); $val = ($u >> 1) ^ -($u & 1); }
            else $val = mvtVarint($chunk, $j);
            $vals[] = $val;
        }
    }
    $features = [];
    foreach ($raw as $fb) {
        $j = 0; $m = strlen($fb); $tags = []; $geom = [];
        while ($j < $m) {
            $key = mvtVarint($fb, $j); $field = $key >> 3; $wire = $key & 7;
            if ($wire === 0) { mvtVarint($fb, $j); continue; }
            $len = mvtVarint($fb, $j); $end = $j + $len; $arr = [];
            while ($j < $end) $arr[] = mvtVarint($fb, $j);
            if ($field === 2) for ($t = 0; $t + 1 < count($arr); $t += 2) $tags[$keys[$arr[$t]] ?? ''] = $vals[$arr[$t + 1]] ?? null;
            elseif ($field === 4) $geom = $arr;
        }
        $features[] = [$tags, $geom];
    }
    return [$extent, $features];
}

/** คำสั่ง geometry ของ MVT → เส้น (พิกัดในหน่วยของ extent) */
function mvtLines(array $cmds): array {
    $lines = []; $cur = []; $x = 0; $y = 0; $i = 0; $n = count($cmds);
    while ($i < $n) {
        $c = $cmds[$i++]; $id = $c & 7; $count = $c >> 3;
        if ($id === 7) continue;
        for ($k = 0; $k < $count && $i + 1 < $n + 1; $k++) {
            $dx = $cmds[$i++] ?? 0; $dy = $cmds[$i++] ?? 0;
            $x += ($dx >> 1) ^ -($dx & 1); $y += ($dy >> 1) ^ -($dy & 1);
            if ($id === 1) { if (count($cur) > 1) $lines[] = $cur; $cur = [[$x, $y]]; } else $cur[] = [$x, $y];
        }
    }
    if (count($cur) > 1) $lines[] = $cur;
    return $lines;
}

/**
 * PNG 256 พิกเซลของสภาพจราจรที่ซูม $z (8–18) — วาดจาก vector tile ซูม ≤ 12 ของ Longdo Traffic (ซูมสูงกว่านั้นใช้ข้อมูลซูม 12 ขยาย)
 * สีตามที่ Longdo กำหนดต่อทิศทาง (fillcolor = ทิศตามเส้น · fillcolor_r = ทิศสวน) แยกเลนสองทิศด้วยการเลื่อนเส้นเล็กน้อย · คืน null เมื่อใช้ Longdo ไม่ได้
 */
/** แผ่นข้อมูลจราจรของ Longdo (vector tile ซูม ≤ 12) — จำไว้ 2 นาที · คืน null เมื่อใช้ Longdo ไม่ได้และไม่มีของเดิม */
function longdoTrafficPbf(int $sz, int $sx, int $sy): ?string {
    $dir = __DIR__ . '/../cache/longdo/traffic';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $pbfFile = "$dir/{$sz}_{$sx}_{$sy}.pbf";
    if (!is_file($pbfFile) || time() - filemtime($pbfFile) > 120) {
        $c = longdoConfig();
        $ch = curl_init("https://msv.longdo.com/maps/traffic/$sz/$sx/$sy.pbf?key=" . rawurlencode($c['key']));
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_USERAGENT => LONGDO_UA, CURLOPT_HTTPHEADER => ['Referer: ' . $c['referer']], CURLOPT_ENCODING => '']);
        $pbf = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        unset($ch);
        if (is_string($pbf) && $status === 200) @file_put_contents($pbfFile, $pbf, LOCK_EX);
        elseif ($status === 204 || $status === 404) @file_put_contents($pbfFile, '', LOCK_EX);   // ไม่มีถนนที่มีข้อมูลในแผ่นนี้
        elseif (!is_file($pbfFile)) return null;
    }
    return (string) @file_get_contents($pbfFile);
}

/**
 * เส้นถนนพร้อมระดับความเร็วจริงของแผ่นซูม 12 (ใช้ทำภาพเคลื่อนไหวของรถบนแผนที่) — ถนนสายหลัก (r_char ≤ 4) · detail = รวมถนนรอง (r_char 5)
 * คืน [[rank, ระดับขาไป, ระดับขากลับ, lat, lng, lat, lng, …], …] ระดับ g = คล่อง · y = หนาแน่น · r = ติด · '' = ไม่มีข้อมูล/ทางเดียว
 */
function longdoFlow(int $x, int $y, bool $detail = false): ?array {
    if (!longdoStatus()['active'] || $x < 0 || $y < 0 || $x >= 4096 || $y >= 4096) return null;
    $pbf = longdoTrafficPbf(12, $x, $y);
    if ($pbf === null) return null;
    $tile = mvtDecode($pbf);
    if (!$tile) return [];
    [$extent, $features] = $tile;
    $cls = ['54c00c' => 'g', 'fede04' => 'y', 'ff2020' => 'r'];
    $n = 4096 * $extent;
    $out = [];
    foreach ($features as [$tags, $geom]) {
        $rank = (int) ($tags['r_char'] ?? 9);
        if ($rank > ($detail ? 5 : 4)) continue;
        $f = $cls[strtolower((string) ($tags['fillcolor'] ?? ''))] ?? ''; $b = $cls[strtolower((string) ($tags['fillcolor_r'] ?? ''))] ?? '';
        if ($f === '' && $b === '' && $rank > 3) continue;
        foreach (mvtLines($geom) as $line) {
            if (count($line) < 2) continue;
            $row = [$rank, $f, $b];
            foreach ($line as [$cx, $cy]) {
                $px = ($x * $extent + $cx) / $n; $py = ($y * $extent + $cy) / $n;
                $row[] = round(rad2deg(atan(sinh(M_PI * (1 - 2 * $py)))), 5); $row[] = round($px * 360 - 180, 5);
            }
            $out[] = $row;
        }
    }
    return $out;
}

function longdoTrafficTile(int $z, int $x, int $y): ?string {
    if (!longdoStatus()['active'] || $z < 8 || $z > 18) return null;
    $sz = min($z, 12); $shift = $z - $sz;
    $sx = $x >> $shift; $sy = $y >> $shift;
    $pbf = longdoTrafficPbf($sz, $sx, $sy);
    if ($pbf === null) return null;
    $tile = mvtDecode($pbf);
    $im = imagecreatetruecolor(256, 256);
    imagealphablending($im, false); imagesavealpha($im, true);
    imagefill($im, 0, 0, imagecolorallocatealpha($im, 0, 0, 0, 127));
    imagealphablending($im, true);
    if ($tile) {
        [$extent, $features] = $tile;
        $scale = 256 * (1 << $shift) / $extent;
        $ox = ($x - ($sx << $shift)) * 256; $oy = ($y - ($sy << $shift)) * 256;
        $colors = [];
        // ถนนเล็กก่อน ถนนใหญ่ทับ (r_char น้อย = ถนนสายหลัก)
        usort($features, fn($a, $b) => ((int) ($b[0]['r_char'] ?? 9)) <=> ((int) ($a[0]['r_char'] ?? 9)));
        foreach ($features as [$tags, $geom]) {
            $rank = (int) ($tags['r_char'] ?? 6);
            if ($z <= 10 && $rank > 4) continue;                                          // ซูมไกล: เฉพาะถนนสายหลัก
            $width = max(1, (int) round(($rank <= 2 ? 3.2 : ($rank <= 4 ? 2.6 : 1.8)) * ($z >= 15 ? 1.6 : ($z >= 13 ? 1.25 : 1))));
            foreach (mvtLines($geom) as $line) {
                foreach (['fillcolor' => 1, 'fillcolor_r' => -1] as $field => $side) {
                    $hex = strtolower((string) ($tags[$field] ?? ''));
                    if (!preg_match('/^[0-9a-f]{6}$/', $hex)) continue;
                    $col = $colors[$hex] ??= imagecolorallocatealpha($im, hexdec(substr($hex, 0, 2)), hexdec(substr($hex, 2, 2)), hexdec(substr($hex, 4, 2)), 12);
                    imagesetthickness($im, $width);
                    $off = ($z >= 13 ? $width * 0.75 : $width * 0.5) * $side;             // สองทิศ: เลื่อนไปคนละฝั่งของแนวถนน
                    for ($k = 1; $k < count($line); $k++) {
                        $ax = $line[$k - 1][0] * $scale - $ox; $ay = $line[$k - 1][1] * $scale - $oy;
                        $bx = $line[$k][0] * $scale - $ox; $by = $line[$k][1] * $scale - $oy;
                        if (max($ax, $bx) < -8 || min($ax, $bx) > 264 || max($ay, $by) < -8 || min($ay, $by) > 264) continue;
                        $len = hypot($bx - $ax, $by - $ay);
                        if ($len < 0.01) continue;
                        $nx = -($by - $ay) / $len * $off; $ny = ($bx - $ax) / $len * $off;
                        imageline($im, (int) round($ax + $nx), (int) round($ay + $ny), (int) round($bx + $nx), (int) round($by + $ny), $col);
                    }
                }
            }
        }
    }
    ob_start(); imagepng($im, null, 6); $png = (string) ob_get_clean();
    return $png;
}
