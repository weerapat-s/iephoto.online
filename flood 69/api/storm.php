<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Storm & Typhoon Tracking API (พายุ / เมฆ / ลม)
 *
 * Endpoints:
 *   ?endpoint=satellite          - ภาพถ่ายดาวเทียม Himawari-9 ช่องอินฟราเรด (Band 13) จาก NASA GIBS
 *                                  ใช้ติดตามกลุ่มเมฆหนา ยอดพายุเย็นจัด และตำแหน่งพายุหมุนเขตร้อน
 *   ?endpoint=wind&level=10m     - สนามลมผิวพื้น 10 เมตร (Open-Meteo) สำหรับ Wind particle layer
 *   ?endpoint=wind&level=250hPa  - สนามลมชั้นบน 250 hPa (เจ็ตสตรีม) ใช้ดูทิศทางพัดพาพายุ
 *   ?endpoint=cyclones           - เส้นทางพายุหมุนเขตร้อน (อดีต + พยากรณ์) และกรวยความไม่แน่นอน + ระยะห่างจากไทย
 *
 * Data sources (ฟรี ไม่ต้องใช้ API Key):
 *   - NASA EOSDIS GIBS / Himawari-9 AHI Band 13 Clean Infrared (10.3 µm) 10-minute frames
 *   - Open-Meteo (ICON / GFS best-match) wind speed + direction grid
 *   - GDACS (JRC/UN) Tropical Cyclone events — track, forecast track และ uncertainty cone
 *
 * หมายเหตุสำคัญ: บริการ GIBS ให้ค่า zoom สูงสุด 6 (GoogleMapsCompatible_Level6)
 * ไคลเอนต์ต้องใช้ maxNativeZoom = 6 เพื่อไม่ให้เกิดปัญหา "Zoom Level Not Supported"
 */

require_once __DIR__ . '/../config/config.php';

define('STORM_SAT_HOST', 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best');
define('STORM_SAT_LAYER', 'Himawari_AHI_Band13_Clean_Infrared');
define('STORM_SAT_TMS', 'GoogleMapsCompatible_Level6');
define('STORM_SAT_MAX_NATIVE_ZOOM', 6);
define('STORM_SAT_PROBE_Z', 6);
define('STORM_SAT_PROBE_Y', 2);   // ไทล์เล็กมาก (~300 ไบต์) แต่มีอยู่เฉพาะเวลาที่ข้อมูลพร้อม
define('STORM_SAT_PROBE_X', 3);
define('STORM_SAT_INTERVAL', 600);      // เฟรมละ 10 นาที
define('STORM_SAT_FRAME_COUNT', 13);    // ย้อนหลัง 2 ชั่วโมง
define('STORM_SAT_FRESH_WINDOW', 900);  // ถือว่าเฟรมใหม่ ถ้าใหม่กว่า 15 นาที

define('STORM_WIND_LAT_N', 21.0);
define('STORM_WIND_LAT_S', 3.0);
define('STORM_WIND_LON_W', 94.0);
define('STORM_WIND_LON_E', 108.0);
define('STORM_WIND_STEP', 2.0);define('STORM_WIND_FRAME_HOURS', 3);    // ห่างกัน 3 ชั่วโมง

define('STORM_WIND_FRAME_COUNT', 9);    // ปัจจุบัน + ล่วงหน้า 24 ชั่วโมง

define('STORM_GDACS_TC_URL', 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP?eventtype=TC');
define('STORM_CYCLONE_NEAR_KM', 1500.0);   // ถือว่า "ใกล้ไทย" เมื่อห่างไม่เกิน 1,500 กม.

// จุดอ้างอิงประเทศไทย (ใช้หาค่าระยะห่างต่ำสุด) — กรุงเทพฯ หาดใหญ่ ภูเก็ต เชียงใหม่ ขอนแก่น อุบลฯ
$GLOBALS['STORM_THAI_REFS'] = [
    ['lat' => 13.75, 'lng' => 100.50],
    ['lat' => 7.20, 'lng' => 100.60],
    ['lat' => 7.88, 'lng' => 98.39],
    ['lat' => 18.79, 'lng' => 98.98],
    ['lat' => 16.43, 'lng' => 102.83],
    ['lat' => 15.23, 'lng' => 104.86]
];

// เผื่อเวลาให้เพียงพอสำหรับการดึงข้อมูลดาวเทียม/ลม (มี cache กันไว้แล้ว)
@set_time_limit(45);

$endpoint = isset($_GET['endpoint']) ? strtolower(trim((string)$_GET['endpoint'])) : 'satellite';
$forceRefresh = isset($_GET['refresh']) && $_GET['refresh'] === 'true';
$windLevel = isset($_GET['level']) ? strtolower(trim((string)$_GET['level'])) : '10m';
if ($windLevel === 'jet' || $windLevel === '250hpa' || $windLevel === 'upper') {
    $windLevel = '250hPa';
} else {
    $windLevel = '10m';
}

$cacheDir = __DIR__ . '/../cache';
if (!file_exists($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: public, max-age=120');

switch ($endpoint) {
    case 'satellite':
        echo json_encode(fetchStormSatellite($cacheDir, 300, $forceRefresh), JSON_UNESCAPED_UNICODE);
        exit;

    case 'wind':
        echo json_encode(fetchStormWind($cacheDir, $windLevel, 1800, $forceRefresh), JSON_UNESCAPED_UNICODE);
        exit;

    case 'cyclones':
    case 'cyclone':
        echo json_encode(fetchStormCyclones($cacheDir, 1200, $forceRefresh), JSON_UNESCAPED_UNICODE);
        exit;

    case 'all':
        echo json_encode([
            'status' => 'success',
            'satellite' => fetchStormSatellite($cacheDir, 300, $forceRefresh),
            'wind10m' => fetchStormWind($cacheDir, '10m', 1800, $forceRefresh),
            'wind250hPa' => fetchStormWind($cacheDir, '250hPa', 1800, $forceRefresh),
            'cyclones' => fetchStormCyclones($cacheDir, 1200, $forceRefresh)
        ], JSON_UNESCAPED_UNICODE);
        exit;

    default:
        sendJsonResponse([
            'status' => 'error',
            'message' => 'Unknown storm endpoint',
            'validEndpoints' => ['satellite', 'wind', 'cyclones', 'all']
        ], 400);
}

/**
 * HTTP GET helper (ทำงานได้ทั้งบน shared hosting ที่ไม่มี CA bundle ใหม่)
 */
function stormHttpGet(string $url, int $timeout = 15): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'User-Agent: Mozilla/5.0 (compatible; PathumThani-StormTracker/1.0)',
            'Accept: application/json,image/png,*/*'
        ],
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 8
    ]);

    $body = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);

    return ['code' => $code, 'body' => is_string($body) ? $body : ''];
}

/**
 * อ่าน cache JSON ที่ยังไม่หมดอายุ (หรือส่ง stale กลับเมื่อจำเป็น)
 */
function stormReadCache(string $cacheFile, int $ttl): ?array
{
    if (!file_exists($cacheFile)) {
        return null;
    }
    $age = time() - filemtime($cacheFile);
    if ($age >= $ttl) {
        return null;
    }
    $data = json_decode((string)@file_get_contents($cacheFile), true);
    if (!is_array($data) || empty($data['status']) || $data['status'] !== 'success') {
        return null;
    }
    $data['_cached'] = true;
    $data['_cacheAgeSec'] = $age;
    return $data;
}

function stormReadStale(string $cacheFile): ?array
{
    if (!file_exists($cacheFile)) {
        return null;
    }
    $data = json_decode((string)@file_get_contents($cacheFile), true);
    if (!is_array($data)) {
        return null;
    }
    $data['_cached'] = true;
    $data['_stale'] = true;
    $data['_cacheAgeSec'] = time() - filemtime($cacheFile);
    return $data;
}

function stormWriteCache(string $cacheFile, array $data): void
{
    @file_put_contents($cacheFile, json_encode($data, JSON_UNESCAPED_UNICODE));
}

/* =========================================================================
 * 1. ดาวเทียมอินฟราเรด Himawari-9 (NASA GIBS)
 * ========================================================================= */

function stormSatelliteTileUrl(int $unixTime, int $z = STORM_SAT_PROBE_Z, int $y = STORM_SAT_PROBE_Y, int $x = STORM_SAT_PROBE_X): string
{
    $iso = gmdate('Y-m-d\TH:i:00\Z', $unixTime);
    return STORM_SAT_HOST . '/' . STORM_SAT_LAYER . '/default/' . $iso . '/' . STORM_SAT_TMS . '/' . $z . '/' . $y . '/' . $x . '.png';
}

/**
 * URL ระดับ tile layer สำหรับ Leaflet (แทน {time} ด้วยเวลาของเฟรม แต่คง {z}/{x}/{y} ไว้)
 */
function stormSatelliteLayerUrl(int $unixTime): string
{
    $iso = gmdate('Y-m-d\TH:i:00\Z', $unixTime);
    return STORM_SAT_HOST . '/' . STORM_SAT_LAYER . '/default/' . $iso . '/' . STORM_SAT_TMS . '/{z}/{y}/{x}.png';
}

/**
 * ตรวจว่ามีเฟรมของเวลานั้นจริงหรือไม่ (GIBS ตอบ 404 เมื่อยังไม่มีข้อมูล)
 * ใช้ไทล์ทดสอบขนาดเล็กมาก เพื่อประหยัดแบนด์วิดท์
 */
function stormSatelliteFrameExists(int $unixTime): bool
{
    $res = stormHttpGet(stormSatelliteTileUrl($unixTime), 6);
    return $res['code'] === 200 && strlen($res['body']) > 100;
}

/**
 * หาเวลาล่าสุดที่มีภาพดาวเทียมจริง
 * - ถ้ามี anchor เดิมใน cache จะลองขยับไปข้างหน้าทีละ 10 นาที (ประหยัด request)
 * - ถ้ายังไม่มี จะย้อนหลังจากเมื่อ 10 นาทีที่แล้ว (หน่วงข้อมูลจริงประมาณ 15-25 นาที)
 */
function stormFindLatestSatelliteTime(string $cacheFile): ?int
{
    $now = time();
    $floor10 = intdiv($now, STORM_SAT_INTERVAL) * STORM_SAT_INTERVAL;

    $previousAnchor = null;
    if (file_exists($cacheFile)) {
        $cached = json_decode((string)@file_get_contents($cacheFile), true);
        if (is_array($cached) && !empty($cached['latest']['time'])) {
            $previousAnchor = (int)$cached['latest']['time'];
        }
    }

    // 1) ขยับจาก anchor เดิมไปข้างหน้า (สูงสุด 3 ก้าว = 30 นาที)
    if ($previousAnchor) {
        $probe = $previousAnchor;
        for ($i = 0; $i < 3; $i++) {
            $probe += STORM_SAT_INTERVAL;
            if ($probe > $floor10) {
                break;
            }
            if (stormSatelliteFrameExists($probe)) {
                $previousAnchor = $probe;
            } else {
                break;
            }
        }
        if ($previousAnchor + STORM_SAT_FRESH_WINDOW > $now || $previousAnchor >= $floor10 - STORM_SAT_INTERVAL * 3) {
            return $previousAnchor;
        }
    }

    // 2) ยังไม่มี anchor หรือ anchor เก่าเกินไป -> ย้อนหาจากเวลาปัจจุบัน
    $candidate = $floor10 - STORM_SAT_INTERVAL;
    for ($i = 0; $i < 6; $i++) {
        if (stormSatelliteFrameExists($candidate)) {
            return $candidate;
        }
        $candidate -= STORM_SAT_INTERVAL;
    }

    return $previousAnchor;
}

function fetchStormSatellite(string $cacheDir, int $ttl = 300, bool $force = false): array
{
    $cacheFile = $cacheDir . '/storm_satellite.json';

    if (!$force) {
        $cached = stormReadCache($cacheFile, $ttl);
        if ($cached) {
            return $cached;
        }
    }

    $anchor = stormFindLatestSatelliteTime($cacheFile);

    if (!$anchor) {
        $stale = stormReadStale($cacheFile);
        if ($stale) {
            return $stale;
        }
        return [
            'status' => 'error',
            'endpoint' => 'satellite',
            'message' => 'ไม่สามารถเชื่อมต่อภาพถ่ายดาวเทียม GIBS ได้ในขณะนี้',
            'frames' => [],
            'generated' => time()
        ];
    }

    $frames = [];
    for ($i = 0; $i < STORM_SAT_FRAME_COUNT; $i++) {
        $t = $anchor - ($i * STORM_SAT_INTERVAL);
        $frames[] = [
            'time' => $t,
            'iso' => gmdate('c', $t),
            'timeTh' => gmdate('H:i', $t + 7 * 3600),
            'dateTh' => gmdate('d/m/Y H:i', $t + 7 * 3600),
            'tileUrl' => stormSatelliteLayerUrl($t),
            'type' => 'satellite'
        ];
    }
    // เรียงจากเก่าไปใหม่ เพื่อให้ timeline เดินหน้าซ้าย -> ขวา
    $frames = array_reverse($frames);
    $latest = end($frames);

    $result = [
        'status' => 'success',
        'endpoint' => 'satellite',
        'product' => [
            'title' => 'เมฆ & พายุ (ดาวเทียมอินฟราเรด)',
            'subtitle' => 'Himawari-9 AHI Band 13 · 10.3 µm · 10 นาที/เฟรม',
            'layer' => STORM_SAT_LAYER,
            'satellite' => 'Himawari-9 (AHI)',
            'maxNativeZoom' => STORM_SAT_MAX_NATIVE_ZOOM,
            'tileTemplate' => STORM_SAT_HOST . '/' . STORM_SAT_LAYER . '/default/{time}/' . STORM_SAT_TMS . '/{z}/{y}/{x}.png',
            'bounds' => [[-58, 78], [55, 158]],
            'attribution' => 'Cloud IR &copy; NASA EOSDIS GIBS / JMA Himawari-9'
        ],
        'frames' => $frames,
        'latest' => $latest,
        'frameIntervalSec' => STORM_SAT_INTERVAL,
        'generated' => time(),
        'source' => 'NASA GIBS (Himawari-9 AHI Clean Infrared Band 13)',
        '_cached' => false
    ];

    stormWriteCache($cacheFile, $result);
    return $result;
}

/* =========================================================================
 * 2. สนามลม (Open-Meteo) สำหรับ Animated Wind Layer
 * ========================================================================= */

function stormWindGridAxes(): array
{
    $lats = [];
    for ($la = STORM_WIND_LAT_N; $la >= STORM_WIND_LAT_S - 0.001; $la -= STORM_WIND_STEP) {
        $lats[] = round($la, 2);
    }
    $lons = [];
    for ($lo = STORM_WIND_LON_W; $lo <= STORM_WIND_LON_E + 0.001; $lo += STORM_WIND_STEP) {
        $lons[] = round($lo, 2);
    }
    return [$lats, $lons];
}

function stormWindSpeedKey(string $level): string
{
    return $level === '250hPa' ? 'wind_speed_250hPa' : 'wind_speed_10m';
}

function stormWindDirKey(string $level): string
{
    return $level === '250hPa' ? 'wind_direction_250hPa' : 'wind_direction_10m';
}

function stormWindLabel(string $level): string
{
    return $level === '250hPa'
        ? 'ลมชั้นบน 250 hPa (เจ็ตสตรีม / ทางพายุ)'
        : 'ลมผิวพื้น 10 เมตร';
}

function fetchStormWind(string $cacheDir, string $level = '10m', int $ttl = 1800, bool $force = false): array
{
    $level = $level === '250hPa' ? '250hPa' : '10m';
    $cacheFile = $cacheDir . '/storm_wind_' . strtolower(str_replace('hPa', '', $level)) . '.json';

    if (!$force) {
        $cached = stormReadCache($cacheFile, $ttl);
        if ($cached) {
            return $cached;
        }
    }

    [$lats, $lons] = stormWindGridAxes();
    $nx = count($lons);
    $ny = count($lats);

    // Open-Meteo ต้องการให้จำนวน latitude และ longitude เท่ากัน -> ส่งเป็นคู่พิกัด (row-major จากเหนือลงใต้)
    $latList = [];
    $lonList = [];
    foreach ($lats as $la) {
        foreach ($lons as $lo) {
            $latList[] = $la;
            $lonList[] = $lo;
        }
    }

    $url = 'https://api.open-meteo.com/v1/forecast?latitude=' . implode(',', $latList)
        . '&longitude=' . implode(',', $lonList)
        . '&hourly=' . stormWindSpeedKey('10m') . ',' . stormWindDirKey('10m') . ',' . stormWindSpeedKey('250hPa') . ',' . stormWindDirKey('250hPa')
        . '&wind_speed_unit=ms&forecast_days=2&timezone=UTC';

    $res = stormHttpGet($url, 25);

    if ($res['code'] !== 200 || $res['body'] === '') {
        $stale = stormReadStale($cacheFile);
        if ($stale) {
            return $stale;
        }
        return [
            'status' => 'error',
            'endpoint' => 'wind',
            'level' => $level,
            'message' => 'ไม่สามารถดึงข้อมูลลมจาก Open-Meteo ได้ในขณะนี้',
            'frames' => [],
            'grid' => ['nx' => $nx, 'ny' => $ny, 'lo1' => $lons[0], 'la1' => $lats[0], 'dx' => STORM_WIND_STEP, 'dy' => -STORM_WIND_STEP],
            'generated' => time()
        ];
    }

    $json = json_decode($res['body'], true);
    $points = [];
    if (is_array($json) && isset($json['hourly'])) {
        $points = [$json]; // กรณีส่งพิกัดเดียว
    } elseif (is_array($json)) {
        $points = $json;
    }

    if (count($points) < ($nx * $ny)) {
        $stale = stormReadStale($cacheFile);
        if ($stale) {
            return $stale;
        }
        return [
            'status' => 'error',
            'endpoint' => 'wind',
            'level' => $level,
            'message' => 'ข้อมูลลมที่ได้ไม่ครบตามตารางกริด',
            'frames' => [],
            'generated' => time()
        ];
    }

    // หา index ของชั่วโมงปัจจุบันในชุด hourly
    $speedKey = stormWindSpeedKey($level);
    $dirKey = stormWindDirKey($level);
    $hour0 = $points[0]['hourly']['time'][0] ?? null;
    $baseIndex = 0;
    if ($hour0) {
        $startTs = strtotime($hour0 . ' UTC');
        $nowHourTs = intdiv(time(), 3600) * 3600;
        $baseIndex = max(0, intdiv($nowHourTs - $startTs, 3600));
    }

    $frames = [];
    for ($f = 0; $f < STORM_WIND_FRAME_COUNT; $f++) {
        $offsetHours = $f * STORM_WIND_FRAME_HOURS;
        $hourIndex = $baseIndex + $offsetHours;

        $u = [];
        $v = [];
        $maxSpeed = 0.0;
        $maxLat = null;
        $maxLon = null;

        for ($iy = 0; $iy < $ny; $iy++) {
            for ($ix = 0; $ix < $nx; $ix++) {
                $p = $points[$iy * $nx + $ix] ?? null;
                $speed = 0.0;
                $dir = 0.0;
                if ($p && isset($p['hourly'][$speedKey][$hourIndex])) {
                    $speed = (float)$p['hourly'][$speedKey][$hourIndex];
                    $dir = (float)($p['hourly'][$dirKey][$hourIndex] ?? 0.0);
                }
                if (!is_finite($speed)) {
                    $speed = 0.0;
                }
                $rad = deg2rad($dir);
                $u[] = round(-$speed * sin($rad), 3);
                $v[] = round(-$speed * cos($rad), 3);

                if ($speed > $maxSpeed) {
                    $maxSpeed = $speed;
                    $maxLat = $lats[$iy];
                    $maxLon = $lons[$ix];
                }
            }
        }

        $frameTs = intdiv(time(), 3600) * 3600 + $offsetHours * 3600;
        $frames[] = [
            'time' => $frameTs,
            'timeTh' => gmdate('H:i', $frameTs + 7 * 3600),
            'dateTh' => gmdate('d/m/Y H:i', $frameTs + 7 * 3600),
            'label' => $f === 0 ? 'ปัจจุบัน' : '+' . $offsetHours . ' ชม.',
            'offsetHours' => $offsetHours,
            'isForecast' => $f > 0,
            'speedUnit' => 'ms',
            'u' => $u,
            'v' => $v,
            'maxSpeedMs' => round($maxSpeed, 2),
            'maxSpeedKmh' => round($maxSpeed * 3.6, 1),
            'maxWind' => $maxLat !== null ? ['lat' => $maxLat, 'lon' => $maxLon] : null
        ];
    }

    $result = [
        'status' => 'success',
        'endpoint' => 'wind',
        'level' => $level,
        'levelLabel' => stormWindLabel($level),
        'unit' => 'm/s',
        'grid' => [
            'nx' => $nx,
            'ny' => $ny,
            'lo1' => $lons[0],
            'la1' => $lats[0],
            'dx' => STORM_WIND_STEP,
            'dy' => -STORM_WIND_STEP
        ],
        'frames' => $frames,
        'current' => $frames[0],
        'frameHoursStep' => STORM_WIND_FRAME_HOURS,
        'generated' => time(),
        'source' => 'Open-Meteo · ' . stormWindLabel($level),
        '_cached' => false
    ];

    stormWriteCache($cacheFile, $result);
    return $result;
}

/* =========================================================================
 * 3. เส้นทางพายุหมุนเขตร้อน (GDACS) — track / forecast track / uncertainty cone
 * ========================================================================= */

/**
 * ระยะทางแบบ haversine (กม.)
 */
function stormHaversineKm(float $lat1, float $lng1, float $lat2, float $lng2): float
{
    $r = 6371.0;
    $dLat = deg2rad($lat2 - $lat1);
    $dLng = deg2rad($lng2 - $lng1);
    $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * sin($dLng / 2) ** 2;
    return $r * 2 * atan2(sqrt($a), sqrt(max(0.0, 1 - $a)));
}

/**
 * ระยะห่างจากจุดหนึ่งถึงประเทศไทย (ใช้จุดอ้างอิงหลายจุด เอาค่าน้อยสุด)
 */
function stormDistanceToThailandKm(float $lat, float $lng): float
{
    $best = null;
    foreach ($GLOBALS['STORM_THAI_REFS'] as $ref) {
        $d = stormHaversineKm($lat, $lng, $ref['lat'], $ref['lng']);
        if ($best === null || $d < $best) {
            $best = $d;
        }
    }
    return (float)$best;
}

/**
 * ย่อจำนวนจุดของ polygon ขนาดใหญ่ (กรวยพายุ) เพื่อประหยัดแบนด์วิดท์
 */
function stormSimplifyRing(array $ring, int $maxPoints = 72): array
{
    $n = count($ring);
    if ($n <= $maxPoints) {
        return $ring;
    }
    $step = (int)ceil($n / $maxPoints);
    $out = [];
    for ($i = 0; $i < $n; $i += $step) {
        $pt = $ring[$i];
        if (is_array($pt) && count($pt) >= 2) {
            $out[] = [round((float)$pt[0], 2), round((float)$pt[1], 2)];
        }
    }
    $first = $ring[0];
    if (is_array($first) && !empty($out) && $out[0] !== [round((float)$first[0], 2), round((float)$first[1], 2)]) {
        array_unshift($out, [round((float)$first[0], 2), round((float)$first[1], 2)]);
    }
    return $out;
}

/**
 * แปลงป้ายเวลาแบบ GDACS เช่น "27/09 06:00 UTC" เป็น unix timestamp (UTC)
 */
function stormParseGdacsTime(string $label, int $nowTs): ?int
{
    if (!preg_match('#(\d{2})/(\d{2})\s+(\d{2}):(\d{2})#', $label, $m)) {
        return null;
    }
    $day = (int)$m[1];
    $month = (int)$m[2];
    $hour = (int)$m[3];
    $minute = (int)$m[4];

    $year = (int)gmdate('Y', $nowTs);
    $monthNow = (int)gmdate('n', $nowTs);
    if ($month - $monthNow > 6) {
        $year -= 1;
    } elseif ($monthNow - $month > 6) {
        $year += 1;
    }

    $ts = gmmktime($hour, $minute, 0, $month, $day, $year);
    return $ts === false ? null : $ts;
}

function stormCycloneCategory(float $windKmh): array
{
    if ($windKmh >= 185) return ['th' => 'ซุปเปอร์ไต้ฝุ่น', 'en' => 'Super Typhoon', 'color' => '#a855f7'];
    if ($windKmh >= 118) return ['th' => 'ไต้ฝุ่น / ไซโคลน', 'en' => 'Typhoon/Cyclone', 'color' => '#ef4444'];
    if ($windKmh >= 89) return ['th' => 'พายุโซนร้อนกำลังแรง', 'en' => 'Severe Tropical Storm', 'color' => '#f97316'];
    if ($windKmh >= 63) return ['th' => 'พายุโซนร้อน', 'en' => 'Tropical Storm', 'color' => '#eab308'];
    return ['th' => 'พายุดีเปรสชันเขตร้อน', 'en' => 'Tropical Depression', 'color' => '#38bdf8'];
}

function stormAlertLabel(string $level): array
{
    $l = strtolower($level);
    if ($l === 'red') return ['th' => 'เตือนภัยระดับสูง', 'color' => '#ef4444'];
    if ($l === 'orange') return ['th' => 'เฝ้าระวัง', 'color' => '#f97316'];
    return ['th' => 'ติดตามสถานการณ์', 'color' => '#30d158'];
}

/**
 * รวมฟีเจอร์ทั้งหมดของพายุ 1 ลูกให้เป็นโครงสร้างเดียว (ตำแหน่งปัจจุบัน + เส้นทาง + กรวย)
 */
function stormBuildCyclone(array $features): array
{
    $now = time();
    $props = $features[0]['properties'] ?? [];
    $name = (string)($props['eventname'] ?? $props['name'] ?? 'TC');
    $reportUrl = (string)($props['url']['report'] ?? '');
    $alert = stormAlertLabel((string)($props['alertlevel'] ?? 'Green'));
    $windKmh = (float)($props['severitydata']['severity'] ?? 0);
    $category = stormCycloneCategory($windKmh);

    $current = null;
    $track = [];
    $cone = [];
    $bounds = ['south' => 90.0, 'west' => 180.0, 'north' => -90.0, 'east' => -180.0];

    $expand = function (float $lat, float $lng) use (&$bounds) {
        $bounds['south'] = min($bounds['south'], $lat);
        $bounds['north'] = max($bounds['north'], $lat);
        $bounds['west'] = min($bounds['west'], $lng);
        $bounds['east'] = max($bounds['east'], $lng);
    };

    foreach ($features as $feature) {
        $class = (string)($feature['properties']['Class'] ?? '');
        $geom = $feature['geometry'] ?? null;
        if (!$geom) {
            continue;
        }

        if ($class === 'Point_Centroid' && $geom['type'] === 'Point') {
            $current = [
                'lat' => round((float)$geom['coordinates'][1], 3),
                'lng' => round((float)$geom['coordinates'][0], 3)
            ];
            $expand($current['lat'], $current['lng']);
            continue;
        }

        // จุดบนเส้นทาง (polygon วงเล็ก ๆ ที่ตำแหน่งพายุ) — ใช้ค่ากลางวงเป็นตำแหน่ง
        if (strpos($class, 'Point_Polygon_Point') === 0 && $geom['type'] === 'Polygon') {
            $ring = $geom['coordinates'][0] ?? [];
            if (count($ring) < 3) {
                continue;
            }
            $ts = stormParseGdacsTime((string)($feature['properties']['polygonlabel'] ?? ''), $now);
            if ($ts === null) {
                continue;
            }
            $latSum = 0.0;
            $lngSum = 0.0;
            foreach ($ring as $pt) {
                $lngSum += (float)$pt[0];
                $latSum += (float)$pt[1];
            }
            $lat = round($latSum / count($ring), 3);
            $lng = round($lngSum / count($ring), 3);
            $expand($lat, $lng);
            $track[$ts] = ['lat' => $lat, 'lng' => $lng, 'ts' => $ts];
            continue;
        }

        if ($class === 'Poly_Cones') {
            if ($geom['type'] === 'Polygon') {
                $cone[] = stormSimplifyRing($geom['coordinates'][0] ?? []);
            } elseif ($geom['type'] === 'MultiPolygon') {
                foreach ($geom['coordinates'] as $poly) {
                    $cone[] = stormSimplifyRing($poly[0] ?? []);
                }
            }
        }
    }

    if (!$track && $current) {
        $track[$now] = ['lat' => $current['lat'], 'lng' => $current['lng'], 'ts' => $now];
    }
    ksort($track);

    $past = [];
    $forecast = [];
    $closest = null;
    foreach ($track as $point) {
        $dist = stormDistanceToThailandKm($point['lat'], $point['lng']);
        $isFuture = $point['ts'] > $now;
        $item = [
            'lat' => $point['lat'],
            'lng' => $point['lng'],
            'time' => $point['ts'],
            'timeTh' => gmdate('d/m H:i', $point['ts'] + 7 * 3600),
            'distanceKm' => round($dist)
        ];
        if ($isFuture) {
            $forecast[] = $item;
        } else {
            $past[] = $item;
        }

        if ($closest === null || $dist < $closest['km']) {
            $closest = [
                'km' => $dist,
                'lat' => $point['lat'],
                'lng' => $point['lng'],
                'time' => $point['ts'],
                'timeTh' => gmdate('d/m H:i', $point['ts'] + 7 * 3600),
                'hoursFromNow' => round(($point['ts'] - $now) / 3600)
            ];
        }
    }

    // ตัดอดีตให้เหลือเฉพาะช่วงหลัง (ไม่ต้องแสดงไกลเกินไป)
    if (count($past) > 12) {
        $past = array_slice($past, -12);
    }

    $currentDist = $current ? stormDistanceToThailandKm($current['lat'], $current['lng']) : null;
    $approaching = $closest !== null && $closest['km'] <= STORM_CYCLONE_NEAR_KM;
    $closestTimeTh = $closest ? $closest['timeTh'] : null;

    $summary = $approaching
        ? sprintf('%s — ใกล้ไทยที่สุด %.0f กม. %s', $name, $closest['km'], $closest['hoursFromNow'] > 0 ? ('ในอีก ' . max(1, $closest['hoursFromNow']) . ' ชม.') : 'ขณะนี้')
        : sprintf('%s — ห่างจากไทย %.0f กม.', $name, $closest['km'] ?? 0);

    return [
        'id' => (int)($props['eventid'] ?? 0),
        'episodeId' => (int)($props['episodeid'] ?? 0),
        'name' => $name,
        'title' => (string)($props['name'] ?? $name),
        'alertLevel' => (string)($props['alertlevel'] ?? 'Green'),
        'alertTh' => $alert['th'],
        'alertColor' => $alert['color'],
        'windKmh' => round($windKmh),
        'categoryTh' => $category['th'],
        'categoryEn' => $category['en'],
        'color' => $category['color'],
        'country' => (string)($props['country'] ?? ''),
        'reportUrl' => $reportUrl,
        'current' => $current ? array_merge($current, ['time' => $now, 'distanceKm' => round((float)$currentDist)]) : null,
        'distanceKm' => $currentDist !== null ? round((float)$currentDist) : null,
        'closest' => $closest ? array_merge($closest, ['km' => round($closest['km']), 'timeTh' => $closestTimeTh]) : null,
        'approachingThailand' => $approaching,
        'summary' => $summary,
        'trackPast' => $past,
        'trackForecast' => $forecast,
        'cone' => $cone,
        'bounds' => [
            [round($bounds['south'], 2), round($bounds['west'], 2)],
            [round($bounds['north'], 2), round($bounds['east'], 2)]
        ],
        'fromDate' => (string)($props['fromdate'] ?? ''),
        'toDate' => (string)($props['todate'] ?? '')
    ];
}

function fetchStormCyclones(string $cacheDir, int $ttl = 1200, bool $force = false): array
{
    $cacheFile = $cacheDir . '/storm_cyclones.json';

    if (!$force) {
        $cached = stormReadCache($cacheFile, $ttl);
        if ($cached) {
            return $cached;
        }
    }

    $res = stormHttpGet(STORM_GDACS_TC_URL, 25);
    if ($res['code'] !== 200 || $res['body'] === '') {
        $stale = stormReadStale($cacheFile);
        if ($stale) {
            return $stale;
        }
        return [
            'status' => 'error',
            'endpoint' => 'cyclones',
            'message' => 'ไม่สามารถดึงข้อมูลเส้นทางพายุจาก GDACS ได้ในขณะนี้',
            'storms' => [],
            'generated' => time()
        ];
    }

    $json = json_decode($res['body'], true);
    $features = (is_array($json) && isset($json['features'])) ? $json['features'] : [];

    // จัดกลุ่มฟีเจอร์ตามพายุ (1 ลูก = หลายฟีเจอร์: จุดปัจจุบัน/จุดเส้นทาง/กรวยพายุ)
    $grouped = [];
    foreach ($features as $feature) {
        $p = $feature['properties'] ?? null;
        if (!$p || ($p['eventtype'] ?? '') !== 'TC') {
            continue;
        }
        $key = (int)($p['eventid'] ?? 0) . '-' . (int)($p['episodeid'] ?? 0);
        if (!isset($grouped[$key])) {
            $grouped[$key] = [];
        }
        $grouped[$key][] = $feature;
    }

    $storms = [];
    foreach ($grouped as $group) {
        if (empty($group)) {
            continue;
        }
        $storm = stormBuildCyclone($group);
        if ($storm['current'] || $storm['trackForecast'] || $storm['trackPast']) {
            $storms[] = $storm;
        }
    }

    // ใกล้ประเทศไทยก่อน แล้วค่อยดูลูกที่ห่างออกไป
    usort($storms, function ($a, $b) {
        $da = $a['closest']['km'] ?? PHP_INT_MAX;
        $db = $b['closest']['km'] ?? PHP_INT_MAX;
        return $da <=> $db;
    });

    $near = array_values(array_filter($storms, function ($s) {
        return !empty($s['approachingThailand']);
    }));

    $summary = $near
        ? sprintf('มีพายุ %d ลูกที่ควรจับตา (ใกล้ไทย ≤ %s กม.)', count($near), number_format(STORM_CYCLONE_NEAR_KM))
        : ($storms
            ? sprintf('ยังไม่มีพายุที่ใกล้ไทย — มีพายุในระบบทั้งหมด %d ลูก', count($storms))
            : 'ขณะนี้ไม่มีการแจ้งเตือนพายุหมุนเขตร้อนในระบบ GDACS');

    $result = [
        'status' => 'success',
        'endpoint' => 'cyclones',
        'storms' => $storms,
        'total' => count($storms),
        'nearThailand' => $near,
        'nearRadiusKm' => STORM_CYCLONE_NEAR_KM,
        'summary' => $summary,
        'generated' => time(),
        'source' => 'GDACS (JRC/UN) Tropical Cyclone events',
        '_cached' => false
    ];

    stormWriteCache($cacheFile, $result);
    return $result;
}
