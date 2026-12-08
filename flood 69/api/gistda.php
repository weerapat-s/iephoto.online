<?php
/**
 * GISTDA proxy สำหรับหน้าแผนที่ (API key อยู่ฝั่งเซิร์ฟเวอร์)
 *
 *   ?tile=<layer>&z=&x=&y=[&s=b] ภาพ PNG 512px ของชั้น WMS (flood1|flood3|flood7|flood30|freq) พร้อมแคชบนดิสก์ · s=b = เร่งสีให้สว่างสำหรับแผนที่ฐานมืด
 *   ?summary=<flood1|3|7|30>     พื้นที่น้ำท่วมรายจังหวัด (สรุปรายตำบลของ GISTDA; สำรอง: รวมจากทุกแปลง เรียกซ้ำจน done=true)
 *   ?count=1                     จำนวนแปลงและเวลาข้อมูลของทุกชั้น (แคช 15 นาที)
 *   ?identify=<flood*>&lat=&lng= คุณสมบัติของแปลงน้ำท่วมที่ตำแหน่งที่คลิก (ไม่ส่งรูปหลายเหลี่ยม; ไม่รองรับ freq)
 *   ?hyacinth=1                  จุดสิ่งกีดขวางทางน้ำ (ผักตบชวา) แบบย่อ (แคช 1 วัน)
 */
@ini_set('display_errors', '0');
require_once __DIR__ . '/../includes/gistda.php';

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) @mkdir($cacheDir, 0755, true);
$layers = gistdaLayers();

function jsonOut($data, int $maxAge = 0): void {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: ' . ($maxAge ? 'public, max-age=' . $maxAge : 'no-store'));
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function emptyTile(int $maxAge): void {
    header('Content-Type: image/png');
    header('Cache-Control: public, max-age=' . $maxAge);
    // PNG 1×1 โปร่งใสทั้งจุด (RGBA 0,0,0,0)
    echo base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=');
    exit;
}

/* ---------------------------------------------------------------- tile */
if (isset($_GET['tile'])) {
    $key = (string) $_GET['tile'];
    $z = (int) ($_GET['z'] ?? -1); $x = (int) ($_GET['x'] ?? -1); $y = (int) ($_GET['y'] ?? -1);
    if (!isset($layers[$key]) || $z < 4 || $z > 16 || $x < 0 || $y < 0 || $x >= (1 << $z) || $y >= (1 << $z)) { http_response_code(400); exit; }
    $ttl = $layers[$key]['ttl'];
    $browserAge = min($ttl, 3600);

    // ขอบเขต tile (EPSG:3857) และตัดส่วนที่อยู่นอกประเทศไทยออกโดยไม่ถามต้นทาง
    $world = 20037508.342789244;
    $size = 2 * $world / (1 << $z);
    $minx = -$world + $x * $size; $maxx = $minx + $size;
    $maxy = $world - $y * $size;  $miny = $maxy - $size;
    $lonMin = $minx / $world * 180; $lonMax = $maxx / $world * 180;
    $lat = fn($my) => rad2deg(atan(sinh($my / $world * M_PI)));
    if ($lonMax < 97 || $lonMin > 106 || $lat($maxy) < 5 || $lat($miny) > 21) emptyTile(86400);

    // s=b: เร่งสีน้ำเงินเข้มของต้นทางให้สว่างสำหรับแผนที่ฐานมืด (ทำที่เซิร์ฟเวอร์ครั้งเดียวต่อ tile แทน CSS filter ในเบราว์เซอร์)
    $bright = ($_GET['s'] ?? '') === 'b' && $key !== 'freq' && function_exists('imagecreatefromstring');
    $file = "$cacheDir/gistda_tiles/$key" . ($bright ? '_b' : '') . "/$z/{$x}_{$y}.png";
    if (is_file($file) && time() - filemtime($file) < $ttl) {
        header('Content-Type: image/png');
        header('Cache-Control: public, max-age=' . $browserAge);
        readfile($file); exit;
    }
    $name = gistdaWmsLayerName($key, $cacheDir);
    $query = http_build_query([
        'service' => 'WMS', 'version' => '1.1.1', 'request' => 'GetMap', 'layers' => $name, 'styles' => '',
        'format' => 'image/png', 'transparent' => 'true', 'srs' => 'EPSG:3857',
        'bbox' => "$minx,$miny,$maxx,$maxy", 'width' => 512, 'height' => 512,
    ]);
    [$status, $png, $type] = gistdaGet('maps/' . $layers[$key]['path'] . '/wms?' . $query, 25);
    if ($status === 200 && stripos($type, 'image/') === 0 && strlen($png) > 60) {
        if ($bright && ($im = @imagecreatefromstring($png))) {
            imagealphablending($im, false);
            imagesavealpha($im, true);
            // ทำทุกจุดเป็นสีฟ้าสว่างสีเดียว (64,164,255) โดยคงค่าโปร่งใสเดิม: ดันเป็นขาวก่อนแล้วลดลง — ไฟล์เล็กกว่าต้นฉบับเพราะเหลือแต่ช่องโปร่งใสที่ต่างกัน
            imagefilter($im, IMG_FILTER_COLORIZE, 255, 255, 255);
            imagefilter($im, IMG_FILTER_COLORIZE, -191, -91, 0);
            ob_start(); imagepng($im, null, 7); $png = (string) ob_get_clean();
            unset($im);
        }
        if (!is_dir(dirname($file))) @mkdir(dirname($file), 0755, true);
        @file_put_contents($file, $png, LOCK_EX);
        header('Content-Type: image/png');
        header('Cache-Control: public, max-age=' . $browserAge);
        echo $png; exit;
    }
    // ต้นทางล้ม: ใช้ภาพเดิมถ้ามี มิฉะนั้นบอกตามจริงว่าไม่ได้ (ไม่ส่งภาพว่างที่ดูเหมือน "ไม่มีน้ำท่วม")
    if (is_file($file)) { header('Content-Type: image/png'); header('Cache-Control: public, max-age=120'); header('X-Tile-Stale: true'); readfile($file); exit; }
    http_response_code(502); exit;
}

/* ---------------------------------------------------------------- summary */
if (isset($_GET['summary'])) {
    $key = (string) $_GET['summary'];
    if (!in_array($key, ['flood1', 'flood3', 'flood7', 'flood30'], true)) { http_response_code(400); jsonOut(['error' => 'summary รองรับ flood1, flood3, flood7, flood30']); }
    @set_time_limit(60);
    // บริการสรุปรายตำบลของ GISTDA ก่อน (เร็ว ครบทุกช่วง) — ถ้าใช้ไม่ได้ ช่วง 1 และ 3 วันรวมจากทุกแปลงแทน
    $dash = gistdaDashboardSummary($key, $cacheDir);
    if ($dash) jsonOut($dash);
    if (in_array($key, ['flood1', 'flood3'], true)) jsonOut(gistdaFloodSummary($key, $cacheDir));
    http_response_code(502);
    jsonOut(['error' => 'บริการสรุปของ GISTDA ไม่ตอบ']);
}

/* ---------------------------------------------------------------- count */
if (isset($_GET['count'])) {
    $file = $cacheDir . '/gistda_counts.json';
    if (is_file($file) && time() - filemtime($file) < 900) { header('X-Cache: hit'); jsonOut(json_decode((string) file_get_contents($file), true), 300); }
    $out = ['fetchedAt' => date('c'), 'layers' => []];
    foreach ($layers + ['hyacinth' => ['path' => 'water_hyacinth', 'label' => 'ผักตบชวา']] as $key => $info) {
        $path = $key === 'hyacinth' ? 'features/water_hyacinth' : 'features/' . $info['path'];
        [$status, $body] = gistdaGet($path . '?limit=1', 15);
        $json = $status === 200 ? json_decode($body, true) : null;
        $out['layers'][$key] = is_array($json)
            ? ['label' => $info['label'], 'count' => (int) ($json['numberMatched'] ?? 0), 'updatedAt' => $json['features'][0]['properties']['_updatedAt'] ?? null]
            : ['label' => $info['label'], 'error' => true];
    }
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    jsonOut($out, 300);
}

/* ---------------------------------------------------------------- identify */
if (isset($_GET['identify'])) {
    $key = (string) $_GET['identify'];
    $lat = (float) ($_GET['lat'] ?? 0); $lng = (float) ($_GET['lng'] ?? 0);
    // flood-freq (7.8 ล้านแปลง) ค้นตาม bbox ที่ต้นทางใช้เกิน 60 วินาที จึงไม่เปิดให้ identify
    if (!isset($layers[$key]) || $key === 'freq' || $lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) { http_response_code(400); jsonOut(['error' => 'bad request']); }
    $d = 0.0012; // ~130 ม. รอบจุดที่คลิก
    $bbox = implode(',', [$lng - $d, $lat - $d, $lng + $d, $lat + $d]);
    [$status, $body] = gistdaGet('features/' . $layers[$key]['path'] . '?limit=6&bbox=' . $bbox, 28);
    $json = $status === 200 ? json_decode($body, true) : null;
    if (!is_array($json)) { http_response_code(502); jsonOut(['error' => 'GISTDA ไม่ตอบ']); }
    $keep = ['f_area', 'tb_tn', 'ap_tn', 'pv_tn', 'population', 'building', 'hospital', 'school', 'file_name', '_updatedAt'];
    $items = [];
    foreach ($json['features'] ?? [] as $f) {
        $p = $f['properties'] ?? [];
        $items[] = array_intersect_key($p, array_flip($keep));
    }
    jsonOut(['layer' => $key, 'matched' => (int) ($json['numberMatched'] ?? count($items)), 'items' => $items], 120);
}

/* ---------------------------------------------------------------- water hyacinth */
if (isset($_GET['hyacinth'])) {
    $file = $cacheDir . '/gistda_hyacinth.json';
    if (is_file($file) && time() - filemtime($file) < 86400) jsonOut(json_decode((string) file_get_contents($file), true), 3600);
    $points = []; $offset = 0; $total = null; $latest = null;
    @set_time_limit(90);
    while ($offset < 12000) {
        [$status, $body] = gistdaGet('features/water_hyacinth?limit=1000&offset=' . $offset, 30);
        $json = $status === 200 ? json_decode($body, true) : null;
        unset($body);
        if (!is_array($json) || !isset($json['features'])) break;
        $total = (int) ($json['numberMatched'] ?? 0);
        foreach ($json['features'] as $f) {
            $p = $f['properties'] ?? [];
            $lat = (float) ($p['lat'] ?? 0); $lng = (float) ($p['long'] ?? 0);
            if ($lat < 5 || $lat > 21 || $lng < 97 || $lng > 106) continue;
            // source_name เช่น LS8_20250921_553331 → วันที่ภาพดาวเทียม
            $date = preg_match('/_(\d{4})(\d{2})(\d{2})_/', (string) ($p['source_name'] ?? ''), $m) ? "$m[1]-$m[2]-$m[3]" : null;
            if ($date && (!$latest || $date > $latest)) $latest = $date;
            $points[] = [round($lat, 5), round($lng, 5), (string) ($p['namt'] ?? $p['name'] ?? ''), (string) ($p['pv_tn'] ?? ''), (string) ($p['ap_tn'] ?? ''), round((float) ($p['shape_area'] ?? 0)), $date];
        }
        $got = count($json['features']);
        unset($json);
        $offset += $got;
        if ($got < 1000 || $offset >= $total) break;
    }
    if (!$points && is_file($file)) jsonOut(json_decode((string) file_get_contents($file), true) + ['stale' => true]);
    if (!$points) { http_response_code(502); jsonOut(['error' => 'ดึงข้อมูลผักตบชวาไม่สำเร็จ']); }
    $out = ['fields' => ['lat', 'lng', 'name', 'province', 'district', 'areaSqm', 'imageDate'], 'total' => $total, 'latestImage' => $latest, 'fetchedAt' => date('c'), 'points' => $points];
    @file_put_contents($file, json_encode($out, JSON_UNESCAPED_UNICODE), LOCK_EX);
    jsonOut($out, 3600);
}

http_response_code(400);
jsonOut(['error' => 'ระบุ tile, summary, count, identify หรือ hyacinth']);
