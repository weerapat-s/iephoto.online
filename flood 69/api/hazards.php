<?php
/**
 * ภัยพิบัติอื่นนอกจากน้ำท่วม — แผ่นดินไหว อุณหภูมิ/ลมหนาว และน้ำในเขื่อน ของไทยและประเทศรอบข้าง
 *
 *   ?src=quakes   แผ่นดินไหว 7 วันล่าสุด — แคช 3 นาที
 *                 กองเฝ้าระวังแผ่นดินไหว กรมอุตุนิยมวิทยา (ไทยและใกล้เคียง ทุกขนาด ชื่อสถานที่ภาษาไทย)
 *                 + USGS (เอเชียตะวันออกเฉียงใต้และรอบข้าง ขนาด 2.5 ขึ้นไป · ทั่วโลก ขนาด 6.0 ขึ้นไป)
 *                 region: "th" = ในประเทศไทย · "near" = ประเทศรอบข้าง/ทะเลอันดามัน · "world" = ที่อื่น
 *   ?src=temps    สภาพอากาศ: อุณหภูมิ ลม ฝน เมฆ ความกดอากาศ ความชื้น และอุณหภูมิต่ำสุด/สูงสุดวันนี้–พรุ่งนี้ ของ 77 จังหวัดและเมืองหลักประเทศรอบข้าง — แคช 30 นาที
 *                 จากแบบจำลองสภาพอากาศ (Open-Meteo) ไม่ใช่ค่าที่สถานีวัดได้ · เกณฑ์อากาศตามกรมอุตุนิยมวิทยา:
 *                 หนาวจัด < 8 · หนาว 8–15.9 · เย็น 16–22.9 · ร้อน 35–39.9 · ร้อนจัด ≥ 40 °C
 *   ?src=dams     น้ำในเขื่อนขนาดใหญ่ ~50 แห่ง และอ่างขนาดกลาง ~860 แห่ง ทั่วประเทศ (ปริมาณ % ของความจุ น้ำไหลเข้า ระบาย) — แคช 1 ชม.
 *                 จากคลังข้อมูลน้ำแห่งชาติ (ThaiWater) ข้อมูลของกรมชลประทานและ กฟผ.
 *
 * เวลาเป็น ISO 8601 (เวลาไทย) · null = ไม่มีค่า · ถ้ารอบล่าสุดดึงไม่สำเร็จจะตอบผลเดิมพร้อม stale: true
 * ไม่ใช่ประกาศเตือนภัยทางการ — แผ่นดินไหวและสึนามิให้ยึดประกาศของกรมอุตุนิยมวิทยาและศูนย์เตือนภัยพิบัติแห่งชาติ
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
date_default_timezone_set('Asia/Bangkok');

const HZ_UA = 'WaterWatch69/1.0 (server-side cache; one request per refresh window)';

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);

$ttls = ['quakes' => 180, 'temps' => 1800, 'dams' => 3600];
$src = (string) ($_GET['src'] ?? '');
if (!isset($ttls[$src])) {
    http_response_code(400);
    echo json_encode(['error' => 'ระบุ src=quakes, temps หรือ dams'], JSON_UNESCAPED_UNICODE);
    exit;
}
$ttl = $ttls[$src];
$file = "$cacheDir/hazard_$src.json";

function hzRespond(string $file, int $ttl, bool $stale): void {
    $body = (string) @file_get_contents($file);
    if ($body === '' || $body[0] !== '{') return;
    if ($stale) $body = '{"stale":true,' . substr($body, 1);
    $age = time() - filemtime($file);
    header('Cache-Control: public, max-age=' . ($stale ? 30 : max(10, min(600, $ttl - $age))));
    if (function_exists('gzencode') && !ini_get('zlib.output_compression') && str_contains((string) ($_SERVER['HTTP_ACCEPT_ENCODING'] ?? ''), 'gzip')) {
        header('Content-Encoding: gzip');
        header('Vary: Accept-Encoding');
        $body = gzencode($body, 6);
    }
    echo $body;
    exit;
}
/** ดึงหลาย URL พร้อมกัน — คืนเฉพาะที่ตอบ 200 */
function hzFetch(array $urls, int $timeout = 25): array {
    $mh = curl_multi_init(); $handles = [];
    foreach ($urls as $key => $url) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_ENCODING => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_USERAGENT => HZ_UA]);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }
    do { $state = curl_multi_exec($mh, $running); if ($running) curl_multi_select($mh, 1.0); } while ($running && $state === CURLM_OK);
    $out = [];
    foreach ($handles as $key => $ch) {
        if ((int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200) $out[$key] = (string) curl_multi_getcontent($ch);
        curl_multi_remove_handle($mh, $ch);
    }
    curl_multi_close($mh);
    return $out;
}
function hzKm(float $lat1, float $lng1, float $lat2, float $lng2): float {
    $p = M_PI / 180;
    $a = 0.5 - cos(($lat2 - $lat1) * $p) / 2 + cos($lat1 * $p) * cos($lat2 * $p) * (1 - cos(($lng2 - $lng1) * $p)) / 2;
    return 12742 * asin(sqrt($a));
}
/** รูปขอบเขตจังหวัด + ฟังก์ชันหาจังหวัดจากพิกัด */
function hzProvinces(): array {
    static $shapes = null;
    if ($shapes === null) $shapes = json_decode((string) @file_get_contents(__DIR__ . '/../assets/data/boundaries.json'), true)['provinces'] ?? [];
    return $shapes;
}
function hzProvinceAt(float $lat, float $lng): string {
    foreach (hzProvinces() as $p) {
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
}

/* ================================================================ แผ่นดินไหว */
function hzQuakes(): ?array {
    $since = gmdate('Y-m-d\TH:i:s', time() - 7 * 86400);
    $bodies = hzFetch([
        'tmd' => 'https://earthquake.tmd.go.th/feed/rss_tmd.xml',
        'region' => "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=$since&minlatitude=-12&maxlatitude=35&minlongitude=85&maxlongitude=130&minmagnitude=2.5&orderby=time",
        'world' => 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson',
    ]);
    if (!$bodies) return null;
    $now = time(); $items = [];
    $regionOf = function (float $lat, float $lng): string {
        if ($lat > 5.5 && $lat < 20.6 && $lng > 97.3 && $lng < 105.7 && hzProvinceAt($lat, $lng) !== '') return 'th';
        return ($lat > -1 && $lat < 29 && $lng > 90 && $lng < 111) ? 'near' : 'world';
    };

    // 1) กรมอุตุนิยมวิทยา — ชื่อสถานที่ภาษาไทย มีเหตุขนาดเล็กในประเทศที่ USGS ไม่รายงาน
    if (isset($bodies['tmd']) && ($xml = @simplexml_load_string($bodies['tmd'], 'SimpleXMLElement', LIBXML_NOCDATA | LIBXML_NONET))) {
        foreach ($xml->channel->item ?? [] as $it) {
            $geo = $it->children('http://www.w3.org/2003/01/geo/'); $tmd = $it->children('http://www.earthquake.tmd.go.th');
            $lat = (float) $geo->lat; $lng = (float) $geo->long; $mag = (float) $tmd->magnitude;
            $time = strtotime((string) $tmd->time);
            if (!$time || $now - $time > 7 * 86400 || $mag <= 0 || ($lat == 0 && $lng == 0)) continue;
            $title = trim((string) $it->title);
            $link = (string) $it->link;
            $items[] = [
                'id' => 'tmd' . preg_replace('/\D/', '', strrchr($link, '=') ?: (string) $time), 'src' => 'tmd',
                'mag' => round($mag, 1), 'depth' => is_numeric((string) $tmd->depth) ? (float) $tmd->depth : null,
                'lat' => round($lat, 3), 'lng' => round($lng, 3), 't' => date('c', $time),
                'place' => trim(preg_replace('/\s*\([^()]*\)\s*$/u', '', $title)), 'url' => str_starts_with($link, 'https://') ? $link : 'https://earthquake.tmd.go.th/',
                'tsunami' => false, 'felt' => null, 'region' => $regionOf($lat, $lng), '_time' => $time,
            ];
        }
    }

    // 2) USGS — รอบไทย (ขนาด 2.5+) และทั่วโลก (ขนาด 6.0+)
    static $dirTh = ['N' => 'เหนือ', 'NNE' => 'เหนือค่อนตะวันออก', 'NE' => 'ตะวันออกเฉียงเหนือ', 'ENE' => 'ตะวันออกค่อนเหนือ', 'E' => 'ตะวันออก', 'ESE' => 'ตะวันออกค่อนใต้',
        'SE' => 'ตะวันออกเฉียงใต้', 'SSE' => 'ใต้ค่อนตะวันออก', 'S' => 'ใต้', 'SSW' => 'ใต้ค่อนตะวันตก', 'SW' => 'ตะวันตกเฉียงใต้', 'WSW' => 'ตะวันตกค่อนใต้',
        'W' => 'ตะวันตก', 'WNW' => 'ตะวันตกค่อนเหนือ', 'NW' => 'ตะวันตกเฉียงเหนือ', 'NNW' => 'เหนือค่อนตะวันตก'];
    static $countryTh = ['Thailand' => 'ไทย', 'Myanmar' => 'เมียนมา', 'Burma' => 'เมียนมา', 'Laos' => 'ลาว', 'Cambodia' => 'กัมพูชา', 'Vietnam' => 'เวียดนาม', 'Malaysia' => 'มาเลเซีย',
        'Indonesia' => 'อินโดนีเซีย', 'Philippines' => 'ฟิลิปปินส์', 'China' => 'จีน', 'India' => 'อินเดีย', 'Japan' => 'ญี่ปุ่น', 'Taiwan' => 'ไต้หวัน', 'Bangladesh' => 'บังกลาเทศ',
        'Nepal' => 'เนปาล', 'Papua New Guinea' => 'ปาปัวนิวกินี', 'Timor Leste' => 'ติมอร์-เลสเต', 'Singapore' => 'สิงคโปร์', 'Bhutan' => 'ภูฏาน', 'Sri Lanka' => 'ศรีลังกา',
        'Russia' => 'รัสเซีย', 'Chile' => 'ชิลี', 'Mexico' => 'เม็กซิโก', 'Turkey' => 'ตุรกี', 'Iran' => 'อิหร่าน', 'Afghanistan' => 'อัฟกานิสถาน', 'New Zealand' => 'นิวซีแลนด์',
        'Tonga' => 'ตองกา', 'Fiji' => 'ฟิจิ', 'Peru' => 'เปรู', 'Alaska' => 'อะแลสกา', 'Vanuatu' => 'วานูอาตู', 'Solomon Islands' => 'หมู่เกาะโซโลมอน', 'Pakistan' => 'ปากีสถาน'];
    $placeTh = function (string $place) use ($dirTh, $countryTh): string {
        // "38 km WSW of Palimbang, Philippines" → "ห่าง Palimbang 38 กม. ทางทิศตะวันตกค่อนใต้ · ฟิลิปปินส์"
        if (preg_match('/^(\d+)\s*km\s+([NSEW]{1,3})\s+of\s+(.+?)(?:,\s*([^,]+))?$/', $place, $m)) {
            $country = isset($m[4]) ? ($countryTh[trim($m[4])] ?? trim($m[4])) : '';
            return sprintf('ห่าง %s %s กม. ทางทิศ%s%s', trim($m[3]), $m[1], $dirTh[$m[2]] ?? $m[2], $country !== '' ? ' · ' . $country : '');
        }
        $parts = array_map('trim', explode(',', $place));
        $last = end($parts);
        if (isset($countryTh[$last])) { $parts[count($parts) - 1] = $countryTh[$last]; return implode(' · ', $parts); }
        return $place;
    };
    foreach (['region' => 2.5, 'world' => 6.0] as $key => $minMag) {
        $json = isset($bodies[$key]) ? json_decode($bodies[$key], true) : null;
        foreach ($json['features'] ?? [] as $f) {
            $p = $f['properties'] ?? []; $c = $f['geometry']['coordinates'] ?? null;
            if (!$c || ($p['type'] ?? '') !== 'earthquake' || !is_numeric($p['mag'] ?? null) || $p['mag'] < $minMag) continue;
            $time = (int) round(($p['time'] ?? 0) / 1000);
            if ($now - $time > 7 * 86400) continue;
            $url = (string) ($p['url'] ?? '');
            $items[] = [
                'id' => 'us' . preg_replace('/[^a-z0-9]/i', '', (string) ($f['id'] ?? $time)), 'src' => 'usgs',
                'mag' => round((float) $p['mag'], 1), 'depth' => isset($c[2]) ? round((float) $c[2], 1) : null,
                'lat' => round((float) $c[1], 3), 'lng' => round((float) $c[0], 3), 't' => date('c', $time),
                'place' => $placeTh((string) ($p['place'] ?? '')), 'url' => str_starts_with($url, 'https://') ? $url : 'https://earthquake.usgs.gov/',
                'tsunami' => !empty($p['tsunami']), 'felt' => isset($p['felt']) ? (int) $p['felt'] : null,
                'region' => $regionOf((float) $c[1], (float) $c[0]), '_time' => $time,
            ];
        }
    }
    if (!$items) return null;

    // เหตุเดียวกันจากสองหน่วยงาน (เวลาต่างกันไม่เกิน 90 วินาที และห่างกันไม่เกิน 150 กม.) — ใช้ของกรมอุตุฯ และเก็บธงสึนามิของ USGS
    usort($items, fn($a, $b) => [$a['src'] === 'tmd' ? 0 : 1, -$a['_time']] <=> [$b['src'] === 'tmd' ? 0 : 1, -$b['_time']]);
    $out = [];
    foreach ($items as $it) {
        $dup = false;
        foreach ($out as &$kept) {
            if ($kept['id'] === $it['id'] || (abs($kept['_time'] - $it['_time']) <= 90 && hzKm($kept['lat'], $kept['lng'], $it['lat'], $it['lng']) <= 150)) {
                if ($it['tsunami']) $kept['tsunami'] = true;
                if ($kept['src'] !== $it['src']) { $kept['also'] = $it['src'] === 'usgs' ? 'USGS M ' . $it['mag'] : 'กรมอุตุฯ M ' . $it['mag']; if ($kept['depth'] === null) $kept['depth'] = $it['depth']; }
                $dup = true; break;
            }
        }
        unset($kept);
        if (!$dup) $out[] = $it;
    }
    usort($out, fn($a, $b) => $b['_time'] <=> $a['_time']);
    $count = ['th' => 0, 'near' => 0, 'world' => 0]; $maxDay = null; $latestTh = null;
    foreach ($out as &$it) {
        $count[$it['region']]++;
        $it['kmBangkok'] = (int) round(hzKm($it['lat'], $it['lng'], 13.7563, 100.5018));
        if ($now - $it['_time'] <= 86400 && $it['region'] !== 'world' && (!$maxDay || $it['mag'] > $maxDay['mag'])) $maxDay = $it;
        if ($it['region'] === 'th' && !$latestTh) $latestTh = $it;
        unset($it['_time']);
    }
    unset($it);
    if ($maxDay) unset($maxDay['_time']);
    if ($latestTh) unset($latestTh['_time']);
    return [
        'count' => count($out), 'byRegion' => $count, 'strongest24h' => $maxDay, 'latestThailand' => $latestTh, 'items' => $out,
        'sources' => array_keys($bodies),
        'note' => 'ขนาดและตำแหน่งเป็นค่าเบื้องต้นจากหน่วยงานต้นทาง อาจถูกปรับภายหลัง · แผ่นดินไหวและสึนามิให้ยึดประกาศของกรมอุตุนิยมวิทยาและศูนย์เตือนภัยพิบัติแห่งชาติ',
        'credit' => 'แผ่นดินไหว: กองเฝ้าระวังแผ่นดินไหว กรมอุตุนิยมวิทยา · U.S. Geological Survey (USGS)', 'creditUrl' => 'https://earthquake.tmd.go.th/',
    ];
}

/* ================================================================ อุณหภูมิและลม */
function hzTempClass(?float $t): string {
    if ($t === null) return 'none';
    return $t < 8 ? 'vcold' : ($t < 16 ? 'cold' : ($t < 23 ? 'cool' : ($t < 35 ? 'normal' : ($t < 40 ? 'hot' : 'vhot'))));
}
function hzTemps(): ?array {
    // จุดกลางของแต่ละจังหวัด (เฉลี่ยจุดยอดของรูปขอบเขตชิ้นใหญ่สุด) + เมืองหลักประเทศรอบข้าง
    $points = [];
    foreach (hzProvinces() as $p) {
        $ring = [];
        foreach ($p['rings'] as $r) if (count($r) > count($ring)) $ring = $r;
        if (!$ring) continue;
        $points[] = ['name' => $p['name'], 'country' => 'ไทย', 'lat' => round(array_sum(array_column($ring, 0)) / count($ring), 3), 'lng' => round(array_sum(array_column($ring, 1)) / count($ring), 3)];
    }
    foreach ([
        ['เวียงจันทน์', 'ลาว', 17.97, 102.63], ['หลวงพระบาง', 'ลาว', 19.89, 102.14], ['ปากเซ', 'ลาว', 15.12, 105.80],
        ['ย่างกุ้ง', 'เมียนมา', 16.84, 96.17], ['เนปยีดอ', 'เมียนมา', 19.75, 96.10], ['มัณฑะเลย์', 'เมียนมา', 21.96, 96.09], ['ท่าขี้เหล็ก', 'เมียนมา', 20.45, 99.88], ['ทวาย', 'เมียนมา', 14.08, 98.20],
        ['พนมเปญ', 'กัมพูชา', 11.56, 104.92], ['เสียมราฐ', 'กัมพูชา', 13.36, 103.86],
        ['ฮานอย', 'เวียดนาม', 21.03, 105.85], ['ดานัง', 'เวียดนาม', 16.05, 108.20], ['โฮจิมินห์', 'เวียดนาม', 10.82, 106.63],
        ['กัวลาลัมเปอร์', 'มาเลเซีย', 3.14, 101.69], ['ปีนัง', 'มาเลเซีย', 5.41, 100.33], ['สิงคโปร์', 'สิงคโปร์', 1.35, 103.82],
        ['คุนหมิง', 'จีน', 25.04, 102.71], ['เชียงรุ่ง', 'จีน', 22.01, 100.80],
    ] as [$name, $country, $lat, $lng]) $points[] = compact('name', 'country', 'lat', 'lng');
    if (count($points) < 20) return null;

    $url = 'https://api.open-meteo.com/v1/forecast?latitude=' . implode(',', array_column($points, 'lat')) . '&longitude=' . implode(',', array_column($points, 'lng'))
        . '&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,cloud_cover,precipitation,pressure_msl,relative_humidity_2m'
        . '&daily=temperature_2m_min,temperature_2m_max,precipitation_sum&forecast_days=2&timezone=Asia%2FBangkok';
    $json = json_decode(hzFetch(['om' => $url], 40)['om'] ?? '', true);
    if (!is_array($json) || !isset($json[0]['current'])) return null;

    $num = fn($v) => is_numeric($v) ? round((float) $v, 1) : null;
    $items = []; $count = [];
    foreach ($points as $i => $p) {
        $r = $json[$i] ?? null;
        if (!$r || !isset($r['current'])) continue;
        $c = $r['current']; $d = $r['daily'] ?? [];
        $it = $p + [
            'temp' => $num($c['temperature_2m'] ?? null), 'feels' => $num($c['apparent_temperature'] ?? null),
            'wind' => $num($c['wind_speed_10m'] ?? null), 'gust' => $num($c['wind_gusts_10m'] ?? null), 'windDir' => is_numeric($c['wind_direction_10m'] ?? null) ? (int) $c['wind_direction_10m'] : null,
            'code' => is_numeric($c['weather_code'] ?? null) ? (int) $c['weather_code'] : null,
            // เมฆ (% ของท้องฟ้า) · ฝนในชั่วโมงล่าสุด (มม.) · ความกดอากาศที่ระดับน้ำทะเล (hPa) · ความชื้นสัมพัทธ์ (%) · ฝนรวมของวันนี้/พรุ่งนี้ (มม.)
            'cloud' => is_numeric($c['cloud_cover'] ?? null) ? (int) $c['cloud_cover'] : null, 'rain' => $num($c['precipitation'] ?? null),
            'pressure' => $num($c['pressure_msl'] ?? null), 'humidity' => is_numeric($c['relative_humidity_2m'] ?? null) ? (int) $c['relative_humidity_2m'] : null,
            'rainToday' => $num($d['precipitation_sum'][0] ?? null), 'rainTomorrow' => $num($d['precipitation_sum'][1] ?? null),
            'min' => $num($d['temperature_2m_min'][0] ?? null), 'max' => $num($d['temperature_2m_max'][0] ?? null),
            'minTomorrow' => $num($d['temperature_2m_min'][1] ?? null), 'maxTomorrow' => $num($d['temperature_2m_max'][1] ?? null),
            't' => isset($c['time']) ? $c['time'] . ':00+07:00' : null,
        ];
        $it['cls'] = hzTempClass($it['temp']);
        // เกณฑ์อากาศหนาวของกรมอุตุฯ ใช้อุณหภูมิต่ำสุดของวัน
        $it['minCls'] = hzTempClass($it['min']);
        // ลมหนาวกำลังมา: อุณหภูมิต่ำสุดพรุ่งนี้ลดลงจากวันนี้ตั้งแต่ 3 °C
        $it['cooling'] = $it['min'] !== null && $it['minTomorrow'] !== null && $it['min'] - $it['minTomorrow'] >= 3;
        $count[$it['cls']] = ($count[$it['cls']] ?? 0) + 1;
        $items[] = $it;
    }
    if (!$items) return null;
    $thai = array_values(array_filter($items, fn($it) => $it['country'] === 'ไทย' && $it['temp'] !== null));
    $pick = function (array $list, string $key, bool $max) {
        $best = null;
        foreach ($list as $it) if ($it[$key] !== null && (!$best || ($max ? $it[$key] > $best[$key] : $it[$key] < $best[$key]))) $best = $it;
        return $best ? ['name' => $best['name'], 'value' => $best[$key], 'lat' => $best['lat'], 'lng' => $best['lng']] : null;
    };
    return [
        'count' => count($items), 'byClass' => $count,
        'coldest' => $pick($thai, 'temp', false), 'hottest' => $pick($thai, 'temp', true), 'windiest' => $pick($thai, 'gust', true), 'lowestMin' => $pick($thai, 'min', false),
        'wettest' => $pick($thai, 'rainToday', true), 'lowestPressure' => $pick($thai, 'pressure', false), 'cloudiest' => $pick($thai, 'cloud', true),
        'cooling' => array_values(array_map(fn($it) => $it['name'], array_filter($thai, fn($it) => $it['cooling']))),
        'classes' => ['vcold' => 'หนาวจัด (< 8 °C)', 'cold' => 'หนาว (8–15.9)', 'cool' => 'เย็น (16–22.9)', 'normal' => 'ปกติ (23–34.9)', 'hot' => 'ร้อน (35–39.9)', 'vhot' => 'ร้อนจัด (≥ 40)'],
        'items' => $items,
        'note' => 'ค่าจากแบบจำลองสภาพอากาศ ณ จุดกลางจังหวัด ไม่ใช่ค่าที่สถานีวัดได้ — บนดอยและยอดเขาจะต่ำกว่านี้ · ไม่ใช่พยากรณ์ของกรมอุตุนิยมวิทยา',
        'credit' => 'สภาพอากาศ (อุณหภูมิ ลม ฝน เมฆ ความกดอากาศ): Open-Meteo (CC BY 4.0)', 'creditUrl' => 'https://open-meteo.com/',
    ];
}

/* ================================================================ เขื่อนและอ่างเก็บน้ำ */
function hzDams(): ?array {
    $json = json_decode(hzFetch(['dam' => 'https://api-v3.thaiwater.net/api/v1/thaiwater30/analyst/dam'], 45)['dam'] ?? '', true);
    $data = $json['data'] ?? null;
    if (!is_array($data)) return null;
    $now = time(); $items = [];
    $num = fn($v, int $dp = 1) => is_numeric($v) ? round((float) $v, $dp) : null;
    foreach (['dam_daily' => 'large', 'dam_medium' => 'medium'] as $key => $size) {
        foreach ($data[$key] ?? [] as $r) {
            $dam = $r['dam'] ?? [];
            $lat = (float) ($dam['dam_lat'] ?? 0); $lng = (float) ($dam['dam_long'] ?? 0);
            $time = strtotime((string) ($r['dam_date'] ?? ''));
            $name = trim((string) ($dam['dam_name']['th'] ?? ''));
            if ($lat < 5 || $lat > 21 || $lng < 97 || $lng > 106 || !$time || $now - $time > 4 * 86400 || $name === '') continue;
            $pct = $num($r['dam_storage_percent'] ?? null);
            if ($pct === null || $pct < 0 || $pct > 250) continue;
            $items[] = [
                'id' => ($size === 'large' ? 'L' : 'M') . (int) ($dam['id'] ?? 0), 'size' => $size,
                'name' => ($size === 'large' && !preg_match('/^(เขื่อน|อ่าง)/u', $name) ? 'เขื่อน' : '') . $name,
                'lat' => round($lat, 4), 'lng' => round($lng, 4),
                'pct' => $pct, 'storage' => $num($r['dam_storage'] ?? null, 2), 'capacity' => $num($dam['normal_storage'] ?? null, 2),
                'inflow' => $num($r['dam_inflow'] ?? null, 2), 'released' => $num($r['dam_released'] ?? null, 2),
                'province' => (string) ($r['geocode']['province_name']['th'] ?? ''), 'agency' => (string) ($r['agency']['agency_shortname']['th'] ?? ''),
                'date' => date('Y-m-d', $time),
                // น้ำมาก = เสี่ยงต้องเร่งระบาย/ล้นทางระบายน้ำล้น · น้ำน้อย = เสี่ยงขาดแคลนน้ำ
                'status' => $pct >= 100 ? 'over' : ($pct >= 80 ? 'high' : ($pct >= 30 ? 'ok' : 'low')),
            ];
        }
    }
    if (count($items) < 20) return null;
    usort($items, fn($a, $b) => [$a['size'] === 'large' ? 0 : 1, -$a['pct']] <=> [$b['size'] === 'large' ? 0 : 1, -$b['pct']]);
    $large = array_values(array_filter($items, fn($it) => $it['size'] === 'large'));
    $count = ['over' => 0, 'high' => 0, 'ok' => 0, 'low' => 0];
    foreach ($items as $it) $count[$it['status']]++;
    return [
        'count' => count($items), 'large' => count($large), 'medium' => count($items) - count($large), 'byStatus' => $count,
        'largeStorage' => round(array_sum(array_column($large, 'storage'))), 'largeCapacity' => round(array_sum(array_column($large, 'capacity'))),
        'statuses' => ['over' => 'เกินความจุ (≥ 100%)', 'high' => 'น้ำมาก (80–99%)', 'ok' => 'ปกติ (30–79%)', 'low' => 'น้ำน้อย (< 30%)'],
        'items' => $items,
        'note' => 'ปริมาณน้ำเทียบระดับเก็บกักปกติ หน่วยล้านลูกบาศก์เมตร รายงานวันละครั้ง · น้ำไหลเข้า/ระบาย หน่วยล้าน ลบ.ม./วัน',
        'credit' => 'เขื่อนและอ่างเก็บน้ำ: กรมชลประทาน · กฟผ. ผ่านคลังข้อมูลน้ำแห่งชาติ (ThaiWater)', 'creditUrl' => 'https://www.thaiwater.net/water/dam/large',
    ];
}

/* ---------------------------------------------------------------- ตอบ */
if (is_file($file) && time() - filemtime($file) < $ttl) hzRespond($file, $ttl, false);
$lock = fopen($file . '.lock', 'c');
if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) {
    if (is_file($file)) hzRespond($file, $ttl, false);
    flock($lock, LOCK_EX);
    if (is_file($file) && time() - filemtime($file) < $ttl) hzRespond($file, $ttl, false);
}
@set_time_limit(90);
$data = $src === 'quakes' ? hzQuakes() : ($src === 'temps' ? hzTemps() : hzDams());
if (!$data) {
    if (is_file($file)) { @touch($file, time() - $ttl + min(300, (int) ($ttl / 3))); hzRespond($file, $ttl, true); }
    http_response_code(502);
    echo json_encode(['error' => 'ดึงข้อมูลจากต้นทางไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
    exit;
}
$data = ['fetchedAt' => date('c')] + $data;
@file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
hzRespond($file, $ttl, false);
