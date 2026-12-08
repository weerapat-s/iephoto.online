<?php
/**
 * ชั้นข้อมูลน้ำท่วมของ กทม. สำหรับหน้าแผนที่ (ย่อข้อมูลและแคชฝั่งเซิร์ฟเวอร์)
 *
 *   ?src=traffy&hours=24|72   เรื่องร้องเรียน "น้ำท่วม" จาก Traffy Fondue (API สาธารณะ) ล่าสุดไม่เกิน 3,000 เรื่อง — แคช 3 นาที
 *   ?src=bma_risk             พื้นที่เสี่ยงน้ำท่วมคาบอุบัติ 10/25/100 ปี (สำนักการวางผังและพัฒนาเมือง กทม.) — แคช 7 วัน
 *   ?src=bma_sensors          เซนเซอร์วัดน้ำท่วมถนน/อุโมงค์ กทม. (สำนักการระบายน้ำ ผ่าน floodbangkok.bangkok.go.th · ต้นทางล่มใช้ POPNIX Flood แทน) — แคช 1 นาที
 *   ?src=thaiwater            ระดับน้ำ + อัตราการไหลของสถานีโทรมาตรทั่วประเทศ (คลังข้อมูลน้ำแห่งชาติ ThaiWater สสน.) — แคช 5 นาที
 *   ?src=news                 ข่าวน้ำท่วม 2 วันล่าสุด (RSS สำนักข่าวใน config/news-feeds.json + Bing News + Google News + ข่าวที่ Floodboard ระบุพิกัด)
 *                             พร้อมตำแหน่งโดยประมาณและ URL ภาพตัวอย่างของต้นทาง — แคช 5 นาที
 *   ?src=crowd                รายงานระดับน้ำจากประชาชน/ผู้ใช้ถนน พร้อมความลึก (ซม.) — ข้อมูลเปิด Floodboard (CC BY 4.0) + รายงานผู้ใช้ POPNIX Flood — แคช 1 นาที
 *   ?src=bma_infra            สถานีสูบน้ำ ประตูระบายน้ำ คันป้องกันน้ำท่วม อุโมงค์ระบายน้ำ ของ กทม. (สำนักการวางผังและพัฒนาเมือง) — แคช 7 วัน
 */
@ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);
$src = (string) ($_GET['src'] ?? '');

function fetchJson(string $url, int $timeout = 30): ?array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_FOLLOWLOCATION => false, CURLOPT_HTTPHEADER => ['Accept: application/json', 'User-Agent: WaterWatch/1.0'],
    ]);
    $body = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    unset($ch);
    $json = $status === 200 && is_string($body) ? json_decode($body, true) : null;
    return is_array($json) ? $json : null;
}
function serveCache(string $file, int $ttl, bool $evenIfStale = false): void {
    if (!is_file($file)) return;
    $age = time() - filemtime($file);
    if ($age >= $ttl && !$evenIfStale) return;
    $data = json_decode((string) file_get_contents($file), true);
    if (!is_array($data)) return;
    if ($age >= $ttl) $data['stale'] = true;
    header('Cache-Control: public, max-age=' . ($age >= $ttl ? 30 : min(300, max(10, $ttl - $age))));
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * รายงานทั้งหมดจาก Floodboard (open data, CC BY 4.0) เป็นแถว ๆ ตามหัวคอลัมน์ — แคชไฟล์ดิบ 1 นาที ใช้ร่วมกันทั้งชั้นข่าวและชั้นรายงานระดับน้ำ
 * คืน null เมื่อดึงไม่ได้และไม่มีไฟล์เดิม · $stale = true เมื่อใช้ไฟล์เดิมที่เกินอายุ
 */
function floodboardReports(string $cacheDir, ?bool &$stale = null): ?array {
    $file = "$cacheDir/floodboard_reports.csv";
    $stale = false;
    $csv = is_file($file) && time() - filemtime($file) < 60 ? (string) file_get_contents($file) : null;
    if ($csv === null) {
        $ch = curl_init('https://www.floodboard.org/api/export/reports.csv');
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 25, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_USERAGENT => 'Mozilla/5.0 WaterWatch']);
        $body = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE); unset($ch);
        if ($status === 200 && is_string($body) && strpos($body, 'time_utc') !== false) {
            $csv = $body;
            @file_put_contents($file, $csv, LOCK_EX);
        } elseif (is_file($file)) {
            $csv = (string) file_get_contents($file); $stale = true;
        } else {
            return null;
        }
    }
    $fh = fopen('php://memory', 'r+'); fwrite($fh, preg_replace('/^\xEF\xBB\xBF/', '', $csv)); rewind($fh);
    $head = fgetcsv($fh, null, ',', '"', '');
    $rows = [];
    if (is_array($head) && in_array('source', $head, true) && in_array('lat', $head, true) && in_array('lon', $head, true)) {
        $n = count($head);
        while (($row = fgetcsv($fh, null, ',', '"', '')) !== false) {
            if (count($row) === $n) $rows[] = array_combine($head, $row);
        }
    }
    fclose($fh);
    return $rows;
}

/**
 * คืนฟังก์ชันหาเขต/อำเภอจากพิกัด — ใช้รูปขอบเขตใน assets/data/boundaries.json (เส้นถูกลดจุดแล้ว จุดที่อยู่ชิดแนวเขตอาจได้ชื่อข้างเคียง)
 * รู้จักเฉพาะกรุงเทพฯ ปทุมธานี นนทบุรี สมุทรปราการ และฉะเชิงเทรา นอกนั้นคืน ''
 */
function amphoeLocator(): callable {
    $data = json_decode((string) @file_get_contents(__DIR__ . '/../assets/data/boundaries.json'), true);
    $shapes = array_values(array_filter($data['amphoe'] ?? [], fn($a) => ($a['name'] ?? '') !== '' && !empty($a['bbox'])));
    return function (float $lat, float $lng) use ($shapes): string {
        foreach ($shapes as $a) {
            [$lat0, $lng0, $lat1, $lng1] = $a['bbox'];
            if ($lat < $lat0 || $lat > $lat1 || $lng < $lng0 || $lng > $lng1) continue;
            foreach ($a['rings'] as $ring) {
                $hit = false;
                for ($i = 0, $n = count($ring), $j = $n - 1; $i < $n; $j = $i++) {
                    [$yi, $xi] = $ring[$i]; [$yj, $xj] = $ring[$j];
                    if (($yi > $lat) !== ($yj > $lat) && $lng < ($xj - $xi) * ($lat - $yi) / ($yj - $yi) + $xi) $hit = !$hit;
                }
                if ($hit) return $a['province'] === 'กรุงเทพมหานคร' ? 'เขต' . $a['name'] : 'อ.' . $a['name'] . ' จ.' . $a['province'];
            }
        }
        return '';
    };
}

/* ---------------------------------------------------------------- Traffy Fondue */
if ($src === 'traffy') {
    $hours = (int) ($_GET['hours'] ?? 24);
    if (!in_array($hours, [24, 72], true)) $hours = 24;
    $file = "$cacheDir/traffy_flood_{$hours}h.json";
    serveCache($file, 180);

    @set_time_limit(90);
    $tz = new DateTimeZone('Asia/Bangkok');
    $now = new DateTime('now', $tz);
    $cutoff = (clone $now)->modify("-$hours hours");
    $base = 'https://publicapi.traffy.in.th/teamchadchart-stat-api/geojson/v1?output_format=json'
        . '&problem_type_abdul=' . rawurlencode('น้ำท่วม')
        . '&start=' . $cutoff->format('Y-m-d') . '&end=' . (clone $now)->modify('+1 day')->format('Y-m-d');
    $items = []; $total = null; $inPeriod = 0; $states = []; $more = false;
    for ($page = 0; $page < 3; $page++) {
        $json = fetchJson($base . '&limit=1000&offset=' . ($page * 1000), 35);
        if (!$json || !isset($json['features'])) break;
        $total = (int) ($json['total'] ?? 0);
        $reachedCutoff = false;
        foreach ($json['features'] as $f) {
            $p = $f['properties'] ?? [];
            $c = $f['geometry']['coordinates'] ?? null;
            if (!is_array($c) || count($c) < 2) continue;
            $when = DateTime::createFromFormat('Y-m-d H:i:s', (string) ($p['timestamp'] ?? ''), $tz);
            if (!$when) continue;
            if ($when < $cutoff) { $reachedCutoff = true; continue; }   // ผลเรียงใหม่ → เก่า
            $type = (string) ($p['state_type_latest'] ?? '');
            if ($type === 'irrelevant') continue;
            $inPeriod++;
            $states[$type] = ($states[$type] ?? 0) + 1;
            $photo = (string) ($p['photo_url'] ?? '');
            $desc = trim(preg_replace('/\s+/u', ' ', (string) ($p['description'] ?? '')));
            $items[] = [
                'id' => (string) ($p['ticket_id'] ?? ''),
                'lat' => round((float) $c[1], 5), 'lng' => round((float) $c[0], 5),
                't' => $when->format('c'),
                'st' => $type, 'state' => (string) ($p['state'] ?? ''),
                'desc' => mb_strlen($desc) > 260 ? mb_substr($desc, 0, 260) . '…' : $desc,
                'photo' => strpos($photo, 'https://storage.googleapis.com/traffy_public_bucket/') === 0 ? $photo : '',
                'addr' => (string) ($p['address'] ?? ''), 'district' => (string) ($p['district'] ?? ''),
            ];
        }
        if ($reachedCutoff || count($json['features']) < 1000) break;
        if ($page === 2) $more = true;
    }
    if (!$items) {
        serveCache($file, 300, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข้อมูล Traffy Fondue ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    // เรื่องที่รับทางสายด่วน 1555 ไม่มีรูปจริง ต้นทางใส่ภาพโลโก้เดียวกันให้ทุกเรื่อง — รูปที่ซ้ำกันตั้งแต่ 3 เรื่องขึ้นไปจึงไม่นับเป็นรูปเหตุการณ์
    $photoUse = array_count_values(array_filter(array_column($items, 'photo')));
    foreach ($items as &$it) {
        if ($it['photo'] !== '' && $photoUse[$it['photo']] >= 3) $it['photo'] = '';
    }
    unset($it);
    $out = [
        'hours' => $hours, 'fetchedAt' => $now->format('c'), 'shown' => count($items), 'truncated' => $more,
        'states' => $states, 'items' => $items,
        'source' => 'Traffy Fondue (กรุงเทพมหานคร) — เรื่องที่ประชาชนแจ้ง ยังไม่ได้แปลว่าตรวจสอบแล้ว',
    ];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    header('Cache-Control: public, max-age=120');
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/* ---------------------------------------------------------------- BMA flood risk (return periods) */
if ($src === 'bma_risk') {
    $file = "$cacheDir/bma_flood_risk.json";
    serveCache($file, 7 * 86400);
    $out = ['fetchedAt' => date('c'), 'source' => 'สำนักการวางผังและพัฒนาเมือง กรุงเทพมหานคร (cpudgiportal.bangkok.go.th)', 'layers' => []];
    foreach ([10 => 28, 25 => 29, 100 => 30] as $years => $layerId) {
        $json = fetchJson('https://cpudgiportal.bangkok.go.th/arcgis/rest/services/Hosted/Map10/FeatureServer/' . $layerId
            . '/query?where=1%3D1&outFields=arearai,areakm&outSR=4326&maxAllowableOffset=0.0002&geometryPrecision=5&f=geojson', 40);
        if ($json && !empty($json['features'])) {
            $out['layers'][(string) $years] = ['type' => 'FeatureCollection', 'features' => $json['features']];
        }
    }
    if (!$out['layers']) {
        serveCache($file, 0, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข้อมูลพื้นที่เสี่ยงของ กทม. ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    header('Cache-Control: public, max-age=3600');
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
    exit;
}

/* ---------------------------------------------------------------- BMA road flood sensors */
if ($src === 'bma_sensors') {
    $file = "$cacheDir/bma_flood_sensors.json";
    serveCache($file, 60);
    $api = 'https://floodbangkok.bangkok.go.th/bkk/dds/services/api/floods/v1/items/';
    $profiles = fetchJson($api . 'sensor_profile?limit=-1', 12);
    // เหตุน้ำท่วมที่ยังไม่สิ้นสุด — ให้ระดับน้ำ (ซม.) ของจุดที่กำลังท่วม
    $active = $profiles ? fetchJson($api . 'flood_notification?limit=100&fields=*.*&filter[is_noti][_eq]=true&filter[value][_neq]=0&filter[end_flood][_eq]=null&sort=-date_created', 12) : null;
    if (!$profiles || empty($profiles['data'])) {
        // ต้นทางของ กทม. ตอบช้า/ปฏิเสธเป็นช่วง ๆ — ใช้จุดวัดชุดเดียวกันจากข้อมูลเปิดของ POPNIX Flood แทน (เวลาไทย → ISO 8601)
        $pop = fetchJson('https://flood.pop.in.th/api_roads.php', 10);
        if ($pop && !empty($pop['roads'])) {
            $level = ['flood' => 'flooding', 'slight' => 'minor_flood', 'dry' => 'normal', 'off' => 'malfunction'];
            $items = [];
            foreach ($pop['roads'] as $r) {
                $lat = (float) ($r['lat'] ?? 0); $lng = (float) ($r['lng'] ?? 0);
                if ($lat < 13 || $lat > 14.5 || $lng < 100 || $lng > 101.2) continue;
                $wet = in_array($r['level'] ?? '', ['flood', 'slight'], true);
                $items[] = [
                    'code' => (string) ($r['code'] ?? ''), 'name' => trim((string) ($r['name'] ?? '')), 'road' => (string) ($r['road'] ?? ''),
                    'district' => (string) ($r['district'] ?? ''), 'lat' => round($lat, 5), 'lng' => round($lng, 5),
                    'status' => $level[$r['level'] ?? ''] ?? 'malfunction', 'tunnel' => (int) ($r['kind'] ?? 1) === 2,
                    'cm' => $wet && isset($r['depth']) ? (float) $r['depth'] : null,
                    'maxCm' => $wet && isset($r['flood_max']) ? (float) $r['flood_max'] : null,
                    'since' => $wet && !empty($r['since']) ? str_replace(' ', 'T', $r['since']) . '+07:00' : null,
                ];
            }
            $out = ['fetchedAt' => date('c'), 'activeKnown' => true, 'items' => $items, 'via' => 'popnix',
                'source' => 'ระบบตรวจวัดน้ำท่วมถนน สำนักการระบายน้ำ กรุงเทพมหานคร ผ่าน POPNIX Flood (flood.pop.in.th)'];
            @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
            header('Cache-Control: public, max-age=30');
            echo json_encode($out, JSON_UNESCAPED_UNICODE);
            exit;
        }
        serveCache($file, 0, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข้อมูลเซนเซอร์น้ำท่วมถนนของ กทม. ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $depth = [];
    foreach ($active['data'] ?? [] as $n) {
        $sid = $n['sensor_profile']['id'] ?? null;
        if ($sid === null || isset($depth[$sid])) continue;   // เรียงใหม่ → เก่า เก็บรายการล่าสุดของแต่ละจุด
        $depth[$sid] = ['cm' => (float) ($n['value'] ?? 0), 'maxCm' => (float) ($n['heighest_value'] ?? 0), 'since' => $n['start_flood'] ?? null];
    }
    $items = [];
    foreach ($profiles['data'] as $p) {
        $lat = (float) ($p['lat'] ?? 0); $lng = (float) ($p['long'] ?? 0);
        if ($lat < 13 || $lat > 14.5 || $lng < 100 || $lng > 101.2) continue;
        $d = $depth[$p['id']] ?? null;
        $items[] = [
            'code' => (string) ($p['code'] ?? ''), 'name' => trim((string) ($p['name'] ?? '')), 'road' => (string) ($p['road'] ?? ''),
            'district' => (string) ($p['district'] ?? ''), 'lat' => round($lat, 5), 'lng' => round($lng, 5),
            'status' => (string) ($p['device_status'] ?? ''), 'tunnel' => strpos((string) ($p['code'] ?? ''), 'TN') === 0,
            'cm' => $d['cm'] ?? null, 'maxCm' => $d['maxCm'] ?? null, 'since' => $d['since'] ?? null,
        ];
    }
    $out = ['fetchedAt' => date('c'), 'activeKnown' => $active !== null, 'items' => $items,
        'source' => 'ระบบตรวจวัดน้ำท่วมถนน สำนักการระบายน้ำ กรุงเทพมหานคร'];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    header('Cache-Control: public, max-age=30');
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
    exit;
}

/* ---------------------------------------------------------------- ThaiWater water level + discharge */
if ($src === 'thaiwater') {
    $file = "$cacheDir/thaiwater_waterlevel.json";
    serveCache($file, 300);
    $json = fetchJson('https://api-v3.thaiwater.net/api/v1/thaiwater30/public/waterlevel_load', 40);
    $rows = $json['waterlevel_data']['data'] ?? null;
    if (!is_array($rows) || !$rows) {
        serveCache($file, 0, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข้อมูลจาก ThaiWater ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $num = fn($v) => ($v === null || $v === '') ? null : (float) $v;
    $items = [];
    foreach ($rows as $r) {
        $st = $r['station'] ?? [];
        $lat = (float) ($st['tele_station_lat'] ?? 0); $lng = (float) ($st['tele_station_long'] ?? 0);
        if ($lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
        $items[] = [
            'id' => (int) ($st['id'] ?? 0),
            'code' => (string) ($st['tele_station_oldcode'] ?? ''),
            'name' => trim((string) ($st['tele_station_name']['th'] ?? '')),
            'river' => trim((string) ($r['river_name'] ?? '')),
            'basin' => (string) ($r['basin']['basin_name']['th'] ?? ''),
            'province' => (string) ($r['geocode']['province_name']['th'] ?? ''),
            'amphoe' => (string) ($r['geocode']['amphoe_name']['th'] ?? ''),
            'agency' => trim((string) ($r['agency']['agency_shortname']['th'] ?? '')),
            'lat' => round($lat, 5), 'lng' => round($lng, 5),
            'level' => $r['situation_level'] ?? null,            // 1 น้อยวิกฤต … 5 ล้นตลิ่ง (เกณฑ์ สสน.)
            'msl' => $num($r['waterlevel_msl'] ?? null), 'prev' => $num($r['waterlevel_msl_previous'] ?? null),
            'pct' => $num($r['storage_percent'] ?? null),
            'q' => $num($r['discharge'] ?? null), 'qmax' => $num($st['qmax'] ?? null),
            'bank' => $num($r['diff_wl_bank'] ?? null), 'bankText' => (string) ($r['diff_wl_bank_text'] ?? ''),
            'time' => (string) ($r['waterlevel_datetime'] ?? ''),
        ];
    }
    $out = ['fetchedAt' => date('c'), 'items' => $items,
        'source' => 'คลังข้อมูลน้ำแห่งชาติ (ThaiWater) สถาบันสารสนเทศทรัพยากรน้ำ — รวมสถานีของ สสน. กรมชลประทาน กฟผ. และหน่วยงานอื่น'];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    header('Cache-Control: public, max-age=120');
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
    exit;
}

/* ---------------------------------------------------------------- flood news with approximate locations + preview images */

/**
 * ดึงหลาย URL พร้อมกัน (https เท่านั้น) — คืน [key => เนื้อหา] เฉพาะที่ตอบ 200
 * $maxBytes > 0 = หยุดรับเมื่อได้ครบจำนวนนั้น (ใช้กับหน้าเว็บที่ต้องการแค่ส่วนหัว)
 */
function fetchMany(array $urls, int $timeout = 12, int $maxBytes = 0, bool $follow = true): array {
    $mh = curl_multi_init();
    $handles = []; $bodies = [];
    foreach ($urls as $key => $url) {
        $bodies[$key] = '';
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_ENCODING => '',
            CURLOPT_FOLLOWLOCATION => $follow, CURLOPT_MAXREDIRS => 3,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; WaterWatch/1.0; flood news index)',
            CURLOPT_HTTPHEADER => ['Accept: application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5', 'Accept-Language: th,en;q=0.8'],
            CURLOPT_WRITEFUNCTION => function ($ch, string $chunk) use (&$bodies, $key, $maxBytes) {
                $bodies[$key] .= $chunk;
                return $maxBytes > 0 && strlen($bodies[$key]) >= $maxBytes ? 0 : strlen($chunk);   // คืน 0 = ให้ curl หยุดรับ
            },
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }
    do {
        $state = curl_multi_exec($mh, $running);
        if ($running) curl_multi_select($mh, 1.0);
    } while ($running && $state === CURLM_OK);
    $out = [];
    foreach ($handles as $key => $ch) {
        if ((int) curl_getinfo($ch, CURLINFO_HTTP_CODE) === 200 && $bodies[$key] !== '') $out[$key] = $bodies[$key];
        curl_multi_remove_handle($mh, $ch);
    }
    curl_multi_close($mh);
    return $out;
}

/** URL ที่ปลอดภัยพอให้เซิร์ฟเวอร์ไปเปิด: https ชื่อโดเมนจริง และไม่ชี้เข้าเครือข่ายภายใน */
function isPublicHttpsUrl(string $url): bool {
    $p = parse_url($url);
    if (($p['scheme'] ?? '') !== 'https' || empty($p['host']) || isset($p['user']) || isset($p['port'])) return false;
    $host = $p['host'];
    if (filter_var($host, FILTER_VALIDATE_IP) || strpos($host, '.') === false) return false;
    $ips = @gethostbynamel($host);
    if (!$ips) return false;
    foreach ($ips as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
    }
    return true;
}

/** ทำ URL ภาพจาก feed ให้ใช้ในหน้า https ได้ — คืน null ถ้าไม่ใช่ URL ภาพที่ใช้ได้ */
function newsImageUrl(string $raw): ?string {
    $url = trim(html_entity_decode($raw, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    if (strpos($url, '//') === 0) $url = 'https:' . $url;
    $url = preg_replace('#^http://#i', 'https://', $url);
    if (!preg_match('#^https://[a-z0-9.-]+\.[a-z]{2,}/[^\s"\'<>]{3,700}$#i', $url)) return null;
    if (preg_match('#^https://www\.bing\.com/th\?id=[\w.\-]+&pid=News$#', $url)) $url .= '&w=640&h=360&c=14';   // ภาพย่อของ Bing News ระบุขนาดเอง
    $url = preg_replace('#^(https://ichef\.bbci\.co\.uk/ace/ws/)\d+/#', '${1}640/', $url);                       // BBC ให้ภาพย่อกว้าง 240
    return $url;
}

/** แยกรายการใน RSS: title, link, time, desc (ข้อความ), source, img — ไม่พึ่ง namespace ของแต่ละ feed */
function rssItems(string $xml): array {
    if (!preg_match_all('/<item\b[^>]*>(.*?)<\/item>/su', $xml, $m)) return [];
    $plain = function (string $raw): string {
        $raw = preg_replace('/<!\[CDATA\[(.*?)\]\]>/su', '$1', $raw);
        $raw = html_entity_decode(strip_tags(html_entity_decode($raw, ENT_QUOTES | ENT_HTML5, 'UTF-8')), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        return trim(preg_replace('/\s+/u', ' ', $raw));
    };
    $out = [];
    foreach ($m[1] as $block) {
        $get = fn(string $tag) => preg_match('/<' . $tag . '\b[^>]*>(.*?)<\/' . $tag . '>/su', $block, $x) ? $x[1] : '';
        $img = null;
        if (preg_match('/<enclosure\b[^>]*\burl=["\']([^"\']+)["\'][^>]*>/iu', $block, $x) && !preg_match('/type=["\'](?!image)/i', $x[0])) $img = $x[1];
        elseif (preg_match('/<media:(?:content|thumbnail)\b[^>]*\burl=["\']([^"\']+)["\']/iu', $block, $x)) $img = $x[1];
        elseif (($bing = $get('News:Image')) !== '') $img = $bing;
        else {
            $html = html_entity_decode(preg_replace('/<!\[CDATA\[(.*?)\]\]>/su', '$1', $get('description') . ' ' . $get('content:encoded')), ENT_QUOTES | ENT_HTML5, 'UTF-8');
            if (preg_match('/<img\b[^>]*\bsrc=["\']([^"\']+)["\']/iu', $html, $x)) $img = $x[1];
        }
        $out[] = [
            'title' => $plain($get('title')), 'link' => $plain($get('link')), 'time' => strtotime($plain($get('pubDate'))) ?: null,
            'desc' => mb_substr($plain($get('description')), 0, 400),
            'source' => $plain($get('source')) ?: $plain($get('News:Source')),
            'img' => $img !== null ? newsImageUrl($img) : null,
        ];
    }
    return $out;
}

/** วิดีโอล่าสุดจาก feed ทางการของช่อง YouTube (Atom) — รูปแบบเดียวกับ rssItems พร้อมภาพปกวิดีโอ */
function youtubeItems(string $xml): array {
    if (!preg_match_all('/<entry\b[^>]*>(.*?)<\/entry>/su', $xml, $m)) return [];
    $plain = fn(string $raw) => trim(preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($raw), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
    $out = [];
    foreach ($m[1] as $block) {
        $get = fn(string $tag) => preg_match('/<' . $tag . '\b[^>]*>(.*?)<\/' . $tag . '>/su', $block, $x) ? $x[1] : '';
        $id = $plain($get('yt:videoId'));
        if (!preg_match('/^[A-Za-z0-9_-]{11}$/', $id)) continue;
        $out[] = ['title' => $plain($get('title')), 'link' => 'https://www.youtube.com/watch?v=' . $id, 'time' => strtotime($plain($get('published'))) ?: null,
            'desc' => mb_substr($plain($get('media:description')), 0, 400), 'source' => '', 'img' => "https://i.ytimg.com/vi/$id/hqdefault.jpg"];
    }
    return $out;
}
/** แพลตฟอร์มของรายการข่าวจากที่อยู่/ชื่อแหล่ง — ใช้กรองในแผงข่าว */
function newsVia(string $url, string $source = ''): string {
    $host = strtolower((string) parse_url($url, PHP_URL_HOST));
    $hay = $host . ' ' . strtolower($source);
    foreach (['facebook' => 'facebook', 'instagram' => 'instagram', 'tiktok' => 'tiktok', 'youtube' => 'youtu', 'pantip' => 'pantip', 'linetoday' => 'today.line.me', 'x' => 'twitter.com'] as $via => $needle) {
        if (str_contains($hay, $needle)) return $via;
    }
    if (preg_match('/(^|\.)x\.com$/', $host) || trim(strtolower($source)) === 'x.com') return 'x';
    return str_contains(strtolower($source), 'line today') ? 'linetoday' : 'news';
}

if ($src === 'news') {
    $file = "$cacheDir/flood_news.json";
    // รายการข่าวหลายร้อยเรื่อง (~0.5 MB) — บีบอัดเมื่อเบราว์เซอร์รับได้
    if (extension_loaded('zlib') && !ini_get('zlib.output_compression')) ob_start('ob_gzhandler');
    // ?since=<เวลา ISO> = ขอเฉพาะรายการที่ใหม่กว่านั้น (หน้าเว็บใช้ถามทุก 3 นาทีว่ามีข่าวใหม่ไหม โดยไม่ต้องโหลดทั้งชุด)
    $since = isset($_GET['since']) ? strtotime((string) $_GET['since']) : null;
    $newsOut = function (array $data) use ($since): string {
        if ($since) {
            $fresh = array_values(array_filter($data['items'] ?? [], fn($it) => !empty($it['t']) && strtotime((string) $it['t']) > $since));
            $data = ['fetchedAt' => $data['fetchedAt'] ?? null, 'since' => date('c', $since), 'total' => count($data['items'] ?? []), 'newCount' => count($fresh),
                'items' => array_slice($fresh, 0, 40), 'kinds' => $data['kinds'] ?? [], 'vias' => $data['vias'] ?? [], 'stale' => !empty($data['stale'])];
        }
        return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    };
    if (is_file($file) && time() - filemtime($file) < 180) {
        $cachedNews = json_decode((string) file_get_contents($file), true);
        if (is_array($cachedNews)) { header('Cache-Control: public, max-age=60'); echo $newsOut($cachedNews); exit; }
    }
    $gaz = json_decode((string) @file_get_contents(__DIR__ . '/../config/gazetteer.json'), true) ?: [];
    $provinces = $gaz['provinces'] ?? [];
    uksort($provinces, fn($a, $b) => mb_strlen($b) <=> mb_strlen($a));   // ชื่อยาวก่อน กันชื่อสั้นไปตรงกับส่วนของชื่อยาว
    $districts = $gaz['bangkokDistricts'] ?? [];
    uksort($districts, fn($a, $b) => mb_strlen($b) <=> mb_strlen($a));
    $needPrefix = $gaz['needPrefix'] ?? [];

    /** หาชื่อพื้นที่ในพาดหัว: เขต กทม. → ชื่อเรียกเมือง → จังหวัด; คืน [ชื่อที่แสดง, ระดับ, lat, lng] หรือ null */
    $locate = function (string $text) use ($provinces, $districts, $gaz, $needPrefix): ?array {
        foreach ($gaz['places'] ?? [] as $name => $ll) {
            if (mb_strpos($text, $name) !== false) return [$name, 'area', $ll[0], $ll[1]];
        }
        foreach ($districts as $name => $ll) {
            if (mb_strlen($name) >= 4 && mb_strpos($text, $name) !== false) return ['เขต' . $name, 'district', $ll[0], $ll[1]];
        }
        foreach ($gaz['aliases'] ?? [] as $name => $ll) {
            if (is_array($ll) && mb_strpos($text, $name) !== false) return [$name, in_array($name, ['กรุงเทพ', 'กทม'], true) ? 'province' : 'district', $ll[0], $ll[1]];
        }
        foreach ($provinces as $name => $ll) {
            if (in_array($name, $needPrefix, true)) {
                // ชื่อจังหวัดที่ซ้ำกับคำทั่วไป (เลย ตาก แพร่ น่าน) ต้องมีคำนำหน้าบอกว่าเป็นสถานที่
                if (!preg_match('/(จ\.|จังหวัด|เมือง|ท่วม|ชาว)\s*' . preg_quote($name, '/') . '(?![ก-๙])/u', $text)) continue;
            } elseif (mb_strpos($text, $name) === false) continue;
            return ['จ.' . $name, 'province', $ll[0], $ll[1]];
        }
        // ข่าวภัยพิบัติในประเทศรอบข้าง — ปักที่เมืองหลัก ระดับประเทศ
        static $countries = [
            'เมียนมา' => [19.75, 96.10], 'พม่า' => [19.75, 96.10], 'สปป.ลาว' => [17.97, 102.63], 'ประเทศลาว' => [17.97, 102.63], 'เวียงจันทน์' => [17.97, 102.63],
            'กัมพูชา' => [11.56, 104.92], 'เวียดนาม' => [16.05, 108.20], 'มาเลเซีย' => [3.14, 101.69], 'สิงคโปร์' => [1.35, 103.82],
            'ฟิลิปปินส์' => [14.60, 120.98], 'อินโดนีเซีย' => [-6.21, 106.85], 'ไต้หวัน' => [25.03, 121.57], 'ญี่ปุ่น' => [35.68, 139.69],
            'ฮานอย' => [21.03, 105.85], 'โฮจิมินห์' => [10.82, 106.63], 'ย่างกุ้ง' => [16.84, 96.17], 'มัณฑะเลย์' => [21.96, 96.09], 'พนมเปญ' => [11.56, 104.92],
            'มะนิลา' => [14.60, 120.98], 'จาการ์ตา' => [-6.21, 106.85], 'ฮ่องกง' => [22.32, 114.17], 'ประเทศจีน' => [23.13, 113.26], 'บังกลาเทศ' => [23.81, 90.41], 'อินเดีย' => [22.57, 88.36], 'เนปาล' => [27.72, 85.32],
        ];
        foreach ($countries as $name => $ll) {
            if (mb_strpos($text, $name) !== false) return [preg_replace('/^(สปป\.|ประเทศ)/u', '', $name), 'country', $ll[0], $ll[1]];
        }
        return null;
    };

    $items = []; $seen = []; $seenUrl = []; $origins = [];
    $add = function (array $it) use (&$items, &$seen, &$seenUrl) {
        // พาดหัวเดียวกันจากหลายแหล่ง (หรือพาดหัวที่ถูกตัดท้าย) นับเป็นข่าวเดียว — แหล่งที่เพิ่มก่อนชนะ
        $key = mb_substr(preg_replace('/[\s\p{P}\p{S}]+/u', '', $it['title']), 0, 40);
        $urlKey = preg_replace('/[?#].*$/', '', $it['url']);
        if ($key === '' || isset($seen[$key]) || isset($seenUrl[$urlKey])) return;
        $seen[$key] = true; $seenUrl[$urlKey] = true; $items[] = $it;
    };
    $now = time();
    $fresh = fn(?int $time) => $time && $time >= $now - 2 * 86400 && $time <= $now + 3600;
    /**
     * ประเภทภัยของข่าว — เรียงจากเฉพาะเจาะจงไปกว้าง (ประเภทแรกที่ตรงเป็นประเภทหลักของข่าว)
     * ข่าวนับว่าเป็นเรื่องนั้นเมื่อพาดหัวมีคำ หรือคำโปรยพูดถึงอย่างน้อย 2 ครั้ง (กันข่าวอื่นที่เอ่ยถึงผ่าน ๆ)
     */
    $hazards = [
        'hail'      => ['th' => 'ลูกเห็บ',          're' => '/ลูกเห็บ|\bhail/iu'],
        'quake'     => ['th' => 'แผ่นดินไหว',       're' => '/แผ่นดินไหว|อาฟเตอร์ช็อก|(?:คลื่น|เตือน|เกิด|เฝ้าระวัง)สึนามิ|earthquake|tsunami (?:warning|alert)/iu'],
        'landslide' => ['th' => 'ดินถล่ม',          're' => '/ดินถล่ม|ดินสไลด์|ดินโคลนถล่ม|โคลนถล่ม|หินถล่ม|ถนนทรุด|ตลิ่งทรุด|หลุมยุบ|landslide/iu'],
        'fire'      => ['th' => 'ไฟไหม้ · ไฟป่า',   're' => '/ไฟไหม้|เพลิงไหม้|ไฟป่า|หมอกควัน|โกดังระเบิด|โรงงานระเบิด|ถังแก๊สระเบิด|สารเคมีรั่ว|wildfire/iu'],
        'flood'     => ['th' => 'น้ำท่วม',          're' => '/น้ำท่วม|อุทกภัย|น้ำหลาก|น้ำป่า|น้ำล้น|น้ำทะลัก|ระบายน้ำ|สูบน้ำ|น้ำลด|ผู้ประสบภัย|ศูนย์พักพิง|เขื่อนแตก|flood/iu'],
        'storm'     => ['th' => 'พายุ · ฝนหนัก',    're' => '/พายุ|ฝนตกหนัก|ฝนถล่ม|ฝนกระหน่ำ|ลมกระโชก|วาตภัย|ฟ้าผ่า|ไต้ฝุ่น|ดีเปรสชัน|มรสุม|ลมงวง|typhoon|cyclone/iu'],
        'cold'      => ['th' => 'หนาว · ร้อนจัด',   're' => '/ลมหนาว|อากาศหนาว|หนาวจัด|หนาวเย็น|อุณหภูมิลด|แม่คะนิ้ง|เหมยขาบ|ร้อนจัด|คลื่นความร้อน|ฮีทสโตรก|ลมแดด/iu'],
        'drought'   => ['th' => 'ภัยแล้ง',          're' => '/ภัยแล้ง|ขาดแคลนน้ำ|น้ำเค็มรุก|แล้งหนัก/iu'],
        'accident'  => ['th' => 'อุบัติเหตุ',       're' => '/(?<!ไร้|ลด|ป้องกัน|ประกัน)อุบัติเหตุ|รถชน|ชนท้าย|ชนประสานงา|รถคว่ำ|พลิกคว่ำ|เสียหลัก|เรือล่ม|ตกราง|เครื่องบินตก|รถไฟชน/iu'],
    ];
    $kindsOf = function (string $title, string $desc = '') use ($hazards): array {
        $out = [];
        foreach ($hazards as $kind => $h) {
            if (preg_match($h['re'], $title) || ($desc !== '' && preg_match_all($h['re'], $desc) >= 2)) $out[] = $kind;
        }
        return $out;
    };

    // ดึงทุก feed พร้อมกัน: สำนักข่าว (มีภาพ) · Bing News (มีภาพย่อ) · Google News (พาดหัวอย่างเดียว)
    $feedConf = json_decode((string) @file_get_contents(__DIR__ . '/../config/news-feeds.json'), true)['feeds'] ?? [];
    // คำค้นแยกตามกลุ่มภัย — Bing News ไม่รองรับ OR ในคำค้นภาษาไทย จึงค้นทีละคำ · Google News รวมหลายคำในคำค้นเดียวได้
    $bingQueries = ['น้ำท่วม', 'ลูกเห็บ', 'พายุ ฝนตกหนัก', 'แผ่นดินไหว', 'ดินถล่ม', 'ไฟไหม้', 'อุบัติเหตุ'];
    $gnewsQueries = ['น้ำท่วม', 'ลูกเห็บ OR พายุฤดูร้อน OR วาตภัย OR "ฝนตกหนัก"', 'แผ่นดินไหว OR ดินถล่ม OR สึนามิ', 'ไฟป่า OR ไฟไหม้ OR ภัยแล้ง OR "อากาศหนาว"', 'อุบัติเหตุ รถชน'];
    $urls = [];
    foreach ($bingQueries as $i => $q) $urls['bing' . $i] = 'https://www.bing.com/news/search?q=' . rawurlencode($q) . '&format=rss&setlang=th&cc=TH&qft=' . rawurlencode('sortbydate="1"');
    foreach ($gnewsQueries as $i => $q) $urls['gnews' . $i] = 'https://news.google.com/rss/search?q=' . rawurlencode($q . ' when:2d') . '&hl=th&gl=TH&ceid=TH:th';
    foreach ($feedConf as $i => $feed) {
        if (is_string($feed['url'] ?? null) && strpos($feed['url'], 'https://') === 0) $urls['feed' . $i] = $feed['url'];
    }
    // ช่องข่าวบน YouTube (feed ทางการของช่อง มีภาพปก) และโพสต์สาธารณะบนเว็บสังคมที่ Google News จัดทำดัชนี (ค้นแบบระบุเว็บ ไม่มีภาพ)
    $newsConf = json_decode((string) @file_get_contents(__DIR__ . '/../config/news-feeds.json'), true) ?: [];
    $ytConf = array_values(array_filter($newsConf['youtube'] ?? [], fn($c) => preg_match('/^UC[A-Za-z0-9_-]{22}$/', (string) ($c['channelId'] ?? ''))));
    foreach ($ytConf as $i => $c) $urls['yt' . $i] = 'https://www.youtube.com/feeds/videos.xml?channel_id=' . $c['channelId'];
    $socialConf = array_values(array_filter($newsConf['social'] ?? [], fn($c) => preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/', (string) ($c['site'] ?? '')) && preg_match('/^[a-z]+$/', (string) ($c['via'] ?? ''))));
    $socialQuery = 'น้ำท่วม OR ลูกเห็บ OR พายุ OR "ฝนตกหนัก" OR แผ่นดินไหว OR ดินถล่ม OR ไฟไหม้';
    foreach ($socialConf as $i => $c) $urls['soc' . $i] = 'https://news.google.com/rss/search?q=' . rawurlencode("$socialQuery site:{$c['site']} when:2d") . '&hl=th&gl=TH&ceid=TH:th';
    // ค้นอัตโนมัติตามสถานการณ์ขณะนี้: จังหวัดที่ฝนหนัก (จาก api/rain.php) และแผ่นดินไหวล่าสุดในไทย/รอบข้าง (จาก api/hazards.php) — ไม่เกิน 4 คำค้นต่อรอบ
    $autoQueries = [];
    $rainNow = json_decode((string) @file_get_contents("$cacheDir/rain_now.json"), true);
    if (is_array($rainNow) && time() - strtotime((string) ($rainNow['fetchedAt'] ?? '')) < 1800) {
        foreach ($rainNow['provinces'] ?? [] as $p) {
            if (($p['level'] ?? 0) >= 3 && count($autoQueries) < 3 && preg_match('/^[ก-๙]{3,30}$/u', (string) $p['name'])) $autoQueries[] = '"' . $p['name'] . '" ฝนตกหนัก OR น้ำท่วม OR ลูกเห็บ OR พายุ';
        }
    }
    $quakes = json_decode((string) @file_get_contents("$cacheDir/hazard_quakes.json"), true);
    $q = $quakes['strongest24h'] ?? null;
    if (is_array($q) && ($q['mag'] ?? 0) >= 4 && in_array($q['region'] ?? '', ['th', 'near'], true)) $autoQueries[] = 'แผ่นดินไหว ' . preg_replace('/[^ก-๙A-Za-z ]/u', ' ', mb_substr((string) $q['place'], 0, 40));
    foreach ($autoQueries as $i => $query) $urls['auto' . $i] = 'https://news.google.com/rss/search?q=' . rawurlencode($query . ' when:1d') . '&hl=th&gl=TH&ceid=TH:th';
    $bodies = fetchMany($urls, 12);

    // 1) RSS ของสำนักข่าว — คัดเฉพาะข่าวที่พาดหัว/คำโปรยเกี่ยวกับน้ำท่วม
    foreach ($feedConf as $i => $feed) {
        if (!isset($bodies['feed' . $i])) continue;
        $base = parse_url($feed['url'], PHP_URL_SCHEME) . '://' . parse_url($feed['url'], PHP_URL_HOST);
        foreach (rssItems($bodies['feed' . $i]) as $r) {
            $link = strpos($r['link'], '/') === 0 ? $base . $r['link'] : $r['link'];
            if ($r['title'] === '' || strpos($link, 'https://') !== 0 || !$fresh($r['time'])) continue;
            $kinds = $kindsOf($r['title'], $r['desc']);
            if (!$kinds) continue;
            $origins['feeds'] = true;
            $loc = $locate($r['title']) ?? $locate($r['desc']);
            $add(['title' => $r['title'], 'source' => (string) ($feed['name'] ?? parse_url($link, PHP_URL_HOST)), 'url' => $link, 't' => date('c', $r['time']),
                'place' => $loc[0] ?? null, 'level' => $loc[1] ?? null, 'lat' => $loc[2] ?? null, 'lng' => $loc[3] ?? null, 'origin' => 'feed', 'img' => $r['img'], 'kinds' => $kinds,
                'via' => preg_match('/^[a-z]+$/', (string) ($feed['via'] ?? '')) ? $feed['via'] : 'news']);
        }
    }

    // 2) Bing News — ลิงก์จริงอยู่ในพารามิเตอร์ url ของลิงก์ติดตาม
    foreach ($bingQueries as $qi => $query) foreach (rssItems($bodies['bing' . $qi] ?? '') as $r) {
        parse_str((string) parse_url($r['link'], PHP_URL_QUERY), $q);
        $link = is_string($q['url'] ?? null) ? $q['url'] : '';
        if ($r['title'] === '' || strpos($link, 'https://') !== 0 || !$fresh($r['time'])) continue;
        // ผลค้น "น้ำท่วม" เชื่อคำค้นได้ · คำค้นอื่นต้องมีคำของภัยนั้นในพาดหัว/คำโปรยจริง (ผลค้นมักปนข่าวที่ไม่เกี่ยว)
        $kinds = $kindsOf($r['title'], $r['desc']) ?: ($qi === 0 ? ['flood'] : []);
        if (!$kinds) continue;
        $origins['bing'] = true;
        $loc = $locate($r['title']) ?? $locate($r['desc']);
        $add(['title' => $r['title'], 'source' => $r['source'] ?: preg_replace('/^www\./', '', (string) parse_url($link, PHP_URL_HOST)), 'url' => $link, 't' => date('c', $r['time']),
            'place' => $loc[0] ?? null, 'level' => $loc[1] ?? null, 'lat' => $loc[2] ?? null, 'lng' => $loc[3] ?? null, 'origin' => 'bing', 'img' => $r['img'], 'kinds' => $kinds, 'via' => newsVia($link, (string) $r['source'])]);
    }

    // 3) ข่าวที่ Floodboard ระบุพิกัดไว้ (open data) — พิกัดเป็นของ Floodboard
    $rows = floodboardReports($cacheDir);
    if ($rows) {
        $origins['floodboard'] = true;
        foreach ($rows as $row) {
            if (($row['source'] ?? '') !== 'news') continue;
            $text = trim((string) ($row['text'] ?? ''));
            $title = trim(preg_split('/\s\|\s|\.\s/u', $text, 2)[0] ?? $text);
            $url = (string) ($row['url'] ?? '');
            $lat = (float) $row['lat']; $lng = (float) $row['lon'];
            $time = strtotime((string) ($row['time_utc'] ?? ''));
            if ($title === '' || strpos($url, 'https://') !== 0 || $lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
            $host = preg_replace('/^www\./', '', (string) parse_url($url, PHP_URL_HOST));
            $add(['title' => mb_strlen($title) > 160 ? mb_substr($title, 0, 160) . '…' : $title, 'source' => $host === 'news.google.com' ? 'ผ่าน Floodboard' : $host, 'url' => $url,
                't' => $time ? date('c', $time) : null, 'place' => 'ตำแหน่งที่ Floodboard ระบุ', 'level' => 'point', 'lat' => round($lat, 5), 'lng' => round($lng, 5), 'origin' => 'floodboard', 'img' => null, 'kinds' => $kindsOf($title) ?: ['flood'], 'via' => 'news']);
        }
    }

    // 4) Google News — พาดหัว + ลิงก์ (ลิงก์เป็นของ Google จึงไม่มีภาพ) เติมข่าวที่แหล่งด้านบนไม่มี
    foreach ($gnewsQueries as $qi => $query) foreach (rssItems($bodies['gnews' . $qi] ?? '') as $r) {
        $title = $r['title'];
        if ($r['source'] !== '' && mb_substr($title, -mb_strlen(' - ' . $r['source'])) === ' - ' . $r['source']) $title = mb_substr($title, 0, -mb_strlen(' - ' . $r['source']));
        if ($title === '' || !$fresh($r['time']) || strpos($r['link'], 'https://') !== 0) continue;
        $kinds = $kindsOf($title) ?: ($qi === 0 ? ['flood'] : []);
        if (!$kinds) continue;
        $origins['gnews'] = true;
        $loc = $locate($title);
        $add(['title' => $title, 'source' => $r['source'], 'url' => $r['link'], 't' => date('c', $r['time']),
            'place' => $loc[0] ?? null, 'level' => $loc[1] ?? null, 'lat' => $loc[2] ?? null, 'lng' => $loc[3] ?? null, 'origin' => 'gnews', 'img' => null, 'kinds' => $kinds, 'via' => newsVia('', (string) $r['source'])]);
    }

    // 4.5) ผลค้นอัตโนมัติตามสถานการณ์ (จังหวัดที่ฝนหนัก · แผ่นดินไหวล่าสุด)
    foreach ($autoQueries as $qi => $query) foreach (rssItems($bodies['auto' . $qi] ?? '') as $r) {
        $title = $r['title'];
        if ($r['source'] !== '' && mb_substr($title, -mb_strlen(' - ' . $r['source'])) === ' - ' . $r['source']) $title = mb_substr($title, 0, -mb_strlen(' - ' . $r['source']));
        if ($title === '' || !$fresh($r['time']) || strpos($r['link'], 'https://') !== 0) continue;
        $kinds = $kindsOf($title);
        if (!$kinds) continue;
        $origins['auto'] = true;
        $loc = $locate($title);
        $add(['title' => $title, 'source' => $r['source'], 'url' => $r['link'], 't' => date('c', $r['time']),
            'place' => $loc[0] ?? null, 'level' => $loc[1] ?? null, 'lat' => $loc[2] ?? null, 'lng' => $loc[3] ?? null, 'origin' => 'auto', 'img' => null, 'kinds' => $kinds, 'via' => newsVia('', (string) $r['source'])]);
    }

    // 5) ช่องข่าวบน YouTube — feed ทางการของแต่ละช่อง (15 วิดีโอล่าสุด) มีภาพปก
    foreach ($ytConf as $i => $c) {
        foreach (youtubeItems($bodies['yt' . $i] ?? '') as $r) {
            if ($r['title'] === '' || !$fresh($r['time'])) continue;
            $kinds = $kindsOf($r['title'], $r['desc']);
            if (!$kinds) continue;
            $origins['youtube'] = true;
            $loc = $locate($r['title']) ?? $locate($r['desc']);
            $add(['title' => $r['title'], 'source' => 'YouTube · ' . (string) ($c['name'] ?? 'ช่องข่าว'), 'url' => $r['link'], 't' => date('c', $r['time']),
                'place' => $loc[0] ?? null, 'level' => $loc[1] ?? null, 'lat' => $loc[2] ?? null, 'lng' => $loc[3] ?? null, 'origin' => 'youtube', 'img' => $r['img'], 'kinds' => $kinds, 'via' => 'youtube']);
        }
    }

    // 6) โพสต์สาธารณะบน Facebook · Instagram · TikTok · YouTube · Pantip · LINE TODAY · X ที่ Google News จัดทำดัชนี — ต้องมีคำของภัยในข้อความจริง
    foreach ($socialConf as $i => $c) {
        foreach (rssItems($bodies['soc' . $i] ?? '') as $r) {
            $title = $r['title'];
            if ($r['source'] !== '' && mb_substr($title, -mb_strlen(' - ' . $r['source'])) === ' - ' . $r['source']) $title = mb_substr($title, 0, -mb_strlen(' - ' . $r['source']));
            if (mb_strlen($title) < 12 || !$fresh($r['time']) || strpos($r['link'], 'https://') !== 0) continue;
            $kinds = $kindsOf($title);
            if (!$kinds) continue;
            $origins['social'] = true;
            $loc = $locate($title);
            $add(['title' => mb_strlen($title) > 220 ? mb_substr($title, 0, 220) . '…' : $title, 'source' => $r['source'] ?: $c['site'], 'url' => $r['link'], 't' => date('c', $r['time']),
                'place' => $loc[0] ?? null, 'level' => $loc[1] ?? null, 'lat' => $loc[2] ?? null, 'lng' => $loc[3] ?? null, 'origin' => 'social', 'img' => null, 'kinds' => $kinds, 'via' => $c['via']]);
        }
    }

    if (!$items) {
        serveCache($file, 0, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข่าวไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    usort($items, fn($a, $b) => strcmp((string) $b['t'], (string) $a['t']));
    // ข่าวอุบัติเหตุมีมากทุกวัน — เก็บเฉพาะ 40 เรื่องล่าสุด ไม่ให้กลบข่าวภัยอื่น
    // และเว็บสังคมแต่ละแห่งเก็บ 60 รายการล่าสุด สำนักข่าว 300 เรื่อง
    $accidents = 0; $byKind = []; $byVia = []; $perVia = [];
    $items = array_values(array_filter($items, function ($it) use (&$accidents, &$perVia) {
        if ($it['kinds'][0] === 'accident' && ++$accidents > 40) return false;
        $perVia[$it['via']] = ($perVia[$it['via']] ?? 0) + 1;
        return $perVia[$it['via']] <= ($it['via'] === 'news' ? 300 : 60);
    }));
    foreach ($items as &$it) { $it['kind'] = $it['kinds'][0]; $byVia[$it['via']] = ($byVia[$it['via']] ?? 0) + 1; foreach ($it['kinds'] as $k) $byKind[$k] = ($byKind[$k] ?? 0) + 1; }
    unset($it);

    // ข่าวที่ feed ไม่ให้ภาพ: อ่านภาพตัวอย่าง (og:image) จากหน้าข่าวต้นทาง — จำผลไว้ 5 วัน และอ่านใหม่ไม่เกิน 20 หน้าต่อรอบ
    $ogFile = "$cacheDir/news_og.json";
    $og = json_decode((string) @file_get_contents($ogFile), true) ?: [];
    $need = [];
    foreach ($items as $i => $it) {
        if ($it['img'] || parse_url($it['url'], PHP_URL_HOST) === 'news.google.com') continue;
        if (isset($og[$it['url']])) { $items[$i]['img'] = $og[$it['url']]['img'] ?: null; continue; }
        if (count($need) < 20 && isPublicHttpsUrl($it['url'])) $need[$i] = $it['url'];
    }
    if ($need) {
        $pages = fetchMany($need, 8, 250000, false);
        foreach ($need as $i => $url) {
            $img = null;
            $head = $pages[$i] ?? '';
            if (preg_match('/<meta\b[^>]*\b(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image)["\'][^>]*\bcontent=["\']([^"\']+)["\']/iu', $head, $x)
                || preg_match('/<meta\b[^>]*\bcontent=["\']([^"\']+)["\'][^>]*\b(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image)["\']/iu', $head, $x)) {
                $img = newsImageUrl($x[1]);
            }
            $og[$url] = ['img' => $img ?? '', 't' => $now];
            $items[$i]['img'] = $img;
        }
        $og = array_filter($og, fn($e) => ($e['t'] ?? 0) > $now - 5 * 86400);
        @file_put_contents($ogFile, json_encode($og, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    }

    $out = ['fetchedAt' => date('c'), 'origins' => array_keys($origins), 'items' => $items,
        'autoQueries' => $autoQueries,
        'kinds' => array_map(fn($h) => $h['th'], $hazards), 'byKind' => $byKind,
        'vias' => ['news' => 'สำนักข่าว', 'facebook' => 'Facebook', 'instagram' => 'Instagram', 'tiktok' => 'TikTok', 'youtube' => 'YouTube', 'pantip' => 'Pantip', 'linetoday' => 'LINE TODAY', 'x' => 'X'], 'byVia' => $byVia,
        'withImage' => count(array_filter($items, fn($it) => !empty($it['img']))),
        'note' => 'ตำแหน่งข่าวประมาณจากชื่อจังหวัด/เขตในพาดหัว ไม่ใช่จุดเกิดเหตุที่แน่นอน · ภาพเป็นภาพตัวอย่างของสำนักข่าวต้นทาง โหลดจากเว็บต้นทางโดยตรง'];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    header('Cache-Control: public, max-age=60');
    echo $newsOut($out);
    exit;
}

/* ---------------------------------------------------------------- crowd water-depth reports (Floodboard open data) */
if ($src === 'crowd') {
    $file = "$cacheDir/flood_crowd.json";
    serveCache($file, 60);
    $stale = false;
    $rows = floodboardReports($cacheDir, $stale);
    if ($rows === null) {
        serveCache($file, 0, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงรายงานระดับน้ำจาก Floodboard ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    // ข้อความที่ระบบต้นทางเติมให้เมื่อผู้ใช้กดยืนยันสถานะของจุดเดิม
    $notes = ['verify: still flooded' => 'ยืนยัน: ยังท่วมอยู่', 'verify: water gone' => 'ยืนยัน: น้ำลดแล้ว',
        'nav: water here' => 'แจ้งระหว่างนำทาง: มีน้ำตรงนี้', 'nav: no water here' => 'แจ้งระหว่างนำทาง: ไม่มีน้ำตรงนี้'];
    $items = []; $bySource = [];
    $placeOf = amphoeLocator();
    foreach ($rows as $row) {
        $source = (string) ($row['source'] ?? '');
        $bySource[$source] = ($bySource[$source] ?? 0) + 1;
        // Traffy / เซนเซอร์ กทม. / ข่าว มีชั้นของตัวเองอยู่แล้ว — ชั้นนี้เอาเฉพาะรายงานจากผู้ใช้โดยตรง
        if ($source !== 'crowd' && $source !== 'longdo') continue;
        $lat = (float) $row['lat']; $lng = (float) $row['lon'];
        $time = strtotime((string) ($row['time_utc'] ?? ''));
        if (!$time || $lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
        $depth = trim((string) ($row['depth_cm'] ?? ''));
        $text = trim((string) ($row['text'] ?? ''));
        $text = $notes[$text] ?? (mb_strlen($text) > 200 ? mb_substr($text, 0, 200) . '…' : $text);
        $items[] = [
            'id' => substr(md5((string) ($row['id'] ?? ($lat . $lng . $time))), 0, 10),
            'lat' => round($lat, 5), 'lng' => round($lng, 5), 't' => date('c', $time), 'src' => $source,
            'cm' => $depth !== '' && is_numeric($depth) ? (int) round((float) $depth) : null,
            'cleared' => ($row['cleared'] ?? '') === 'true',
            'closedAll' => ($row['closed_all'] ?? '') === 'true',
            'closedSmall' => ($row['closed_small_cars'] ?? '') === 'true',
            'text' => $text,
            'place' => $placeOf($lat, $lng),
        ];
    }
    // รายงานจากผู้ใช้ POPNIX Flood (ข้อมูลเปิด) — ต้นทางรวมเป็นช่องพื้นที่และบอกความลึกเป็นช่วง จึงใช้ค่าบนของช่วงเป็นค่าประมาณ
    $pop = fetchJson('https://flood.pop.in.th/api_reports.php', 8);
    $popDepth = [1 => 10, 2 => 25, 3 => 50, 4 => 60];   // ข้อเท้า ≤10 · ครึ่งน่อง 10–25 · เข่า 25–50 · เอวขึ้นไป >50
    $popText = [0 => 'ผู้รายงานบอกว่าแห้ง', 1 => 'ระดับข้อเท้า (ไม่เกิน 10 ซม.)', 2 => 'ครึ่งน่อง (10–25 ซม.)', 3 => 'ระดับเข่า (25–50 ซม.)', 4 => 'ระดับเอวขึ้นไป (เกิน 50 ซม.)'];
    foreach ($pop['cells'] ?? [] as $c) {
        $lat = (float) ($c['lat'] ?? 0); $lng = (float) ($c['lng'] ?? 0);
        $time = strtotime(str_replace(' ', 'T', (string) ($c['last'] ?? '')) . '+07:00');
        $d = (int) ($c['depth'] ?? -1);
        if (!$time || !isset($popText[$d]) || $lat < 13 || $lat > 14.5 || $lng < 100 || $lng > 101.2) continue;
        $bySource['popnix'] = ($bySource['popnix'] ?? 0) + 1;
        $items[] = [
            'id' => 'p' . substr(md5((string) ($c['cell'] ?? ($lat . $lng))), 0, 9),
            'lat' => round($lat, 5), 'lng' => round($lng, 5), 't' => date('c', $time), 'src' => 'popnix',
            'cm' => $popDepth[$d] ?? null, 'cleared' => $d === 0, 'closedAll' => false, 'closedSmall' => false,
            'text' => $popText[$d] . ' · ' . (int) ($c['n'] ?? 1) . ' รายงาน' . (!empty($c['unconfirmed']) ? ' (ยังไม่มีผู้ยืนยัน)' : ''),
            'place' => !empty($c['district']) ? 'เขต' . $c['district'] : $placeOf($lat, $lng),
        ];
    }
    // รายงานที่ผู้ใช้เว็บนี้แจ้งผ่านปุ่ม "รายงานน้ำท่วม" (api/report.php) — 24 ชั่วโมงล่าสุด ยังไม่ได้ตรวจสอบ
    $site = json_decode((string) @file_get_contents("$cacheDir/site_reports.json"), true);
    $siteDepth = ['ankle' => [10, 'ระดับข้อเท้า'], 'shin' => [25, 'ครึ่งแข้ง'], 'knee' => [45, 'ระดับเข่า'], 'waist' => [80, 'ระดับเอว'], 'chest' => [120, 'ระดับอกขึ้นไป']];
    $sitePass = ['all' => 'รถทุกชนิดผ่านได้', 'big' => 'รถเล็กผ่านไม่ได้', 'none' => 'รถผ่านไม่ได้'];
    foreach (is_array($site['items'] ?? null) ? $site['items'] : [] as $r) {
        if (($r['time'] ?? 0) < time() - 86400 || !isset($siteDepth[$r['depth'] ?? ''])) continue;
        $bySource['site'] = ($bySource['site'] ?? 0) + 1;
        $confirms = count($r['same'] ?? []);
        $items[] = [
            'id' => (string) $r['id'], 'lat' => (float) $r['lat'], 'lng' => (float) $r['lng'], 't' => date('c', (int) $r['time']), 'src' => 'site',
            'cm' => $siteDepth[$r['depth']][0], 'cleared' => !empty($r['cleared']),
            'closedAll' => ($r['pass'] ?? '') === 'none', 'closedSmall' => ($r['pass'] ?? '') === 'big',
            'text' => implode(' · ', array_filter([$siteDepth[$r['depth']][1], $sitePass[$r['pass'] ?? ''] ?? '', $confirms ? "มีผู้ยืนยันอีก $confirms คน" : '', (string) ($r['note'] ?? '')])),
            'place' => $placeOf((float) $r['lat'], (float) $r['lng']),
        ];
    }
    usort($items, fn($a, $b) => strcmp($b['t'], $a['t']));
    $out = ['fetchedAt' => date('c'), 'items' => array_slice($items, 0, 3000), 'total' => count($items), 'bySource' => $bySource,
        'source' => 'Floodboard (floodboard.org) — ข้อมูลเปิด CC BY 4.0 · รายงานผู้ใช้ POPNIX Flood (flood.pop.in.th) · ยังไม่ผ่านการตรวจสอบโดยหน่วยงาน',
        'coverage' => [13.45, 100.25, 14.15, 100.95]];
    if ($stale) $out['stale'] = true;
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
    if ($stale) @touch($file, time() - 40);   // ไฟล์ดิบเก่า → ให้รอบถัดไปลองดึงใหม่เร็วขึ้น
    header('Cache-Control: public, max-age=30');
    echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/* ---------------------------------------------------------------- BMA drainage infrastructure */
if ($src === 'bma_infra') {
    $file = "$cacheDir/bma_infra.json";
    serveCache($file, 7 * 86400);
    $base = 'https://cpudgiportal.bangkok.go.th/arcgis/rest/services/Hosted/Map10/FeatureServer/';
    $out = ['fetchedAt' => date('c'), 'source' => 'สำนักการวางผังและพัฒนาเมือง กรุงเทพมหานคร (cpudgiportal.bangkok.go.th)',
        'pumps' => [], 'gates' => [], 'dykes' => [], 'tunnels' => []];
    foreach (['pumps' => 3, 'gates' => 4] as $key => $layerId) {
        $json = fetchJson($base . $layerId . '/query?where=1%3D1&outFields=name&outSR=4326&geometryPrecision=5&f=geojson', 40);
        foreach ($json['features'] ?? [] as $f) {
            $c = $f['geometry']['coordinates'] ?? null;
            if (!is_array($c) || !isset($c[0], $c[1])) continue;
            $out[$key][] = [round((float) $c[1], 5), round((float) $c[0], 5), trim((string) ($f['properties']['name'] ?? ''))];
        }
    }
    foreach (['dykes' => 8, 'tunnels' => 11] as $key => $layerId) {
        $json = fetchJson($base . $layerId . '/query?where=1%3D1&outFields=name&outSR=4326&maxAllowableOffset=0.00005&geometryPrecision=5&f=geojson', 40);
        foreach ($json['features'] ?? [] as $f) {
            $g = $f['geometry'] ?? null;
            if (!$g || empty($g['coordinates'])) continue;
            $lines = $g['type'] === 'MultiLineString' ? $g['coordinates'] : [$g['coordinates']];
            // ตัดค่าความสูง (z) ออก เก็บเป็น [lat, lng]
            $lines = array_map(fn($line) => array_map(fn($p) => [round((float) $p[1], 5), round((float) $p[0], 5)], $line), $lines);
            $out[$key][] = ['name' => trim((string) ($f['properties']['name'] ?? '')), 'lines' => $lines];
        }
    }
    if (!$out['pumps'] && !$out['gates'] && !$out['dykes'] && !$out['tunnels']) {
        serveCache($file, 0, true);
        http_response_code(502);
        echo json_encode(['error' => 'ดึงข้อมูลระบบระบายน้ำของ กทม. ไม่สำเร็จ'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    header('Cache-Control: public, max-age=3600');
    echo json_encode($out, JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(400);
echo json_encode(['error' => 'ระบุ src=traffy, bma_risk, bma_sensors, thaiwater, news, crowd หรือ bma_infra'], JSON_UNESCAPED_UNICODE);
