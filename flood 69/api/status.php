<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * System Status & Unified Water Level API Endpoint
 * Fully backward-compatible with pathumthani-water-level-api-main Flask API
 * Supports multi-station query: /status?station={station_id}
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../config/config.php';

$requestedStation = preg_replace('/[^a-zA-Z0-9_\-]/', '', $_GET['station'] ?? 'pathumthani');
$stationsConfigFile = __DIR__ . '/../config/stations.json';
$stationMeta = null;

if (file_exists($stationsConfigFile)) {
    $allStations = @json_decode(file_get_contents($stationsConfigFile), true)['stations'] ?? [];
    foreach ($allStations as $s) {
        if ($s['id'] === $requestedStation) {
            $stationMeta = $s;
            break;
        }
    }
}

if (!$stationMeta) {
    $requestedStation = 'pathumthani';
}

$calFile = __DIR__ . '/../cache/calibration.json';
$currentWaterLevel = $stationMeta['ground_truth'] ?? 2.36;
$warningLevel = $stationMeta['warning_level'] ?? 2.20;
$criticalLevel = $stationMeta['critical_level'] ?? 2.50;
$cameraId = $stationMeta['id'] ?? CCTV_DEFAULT_ID;
$cameraName = $stationMeta['name']['th'] ?? CCTV_DEFAULT_NAME;
$calPoints = [];

// Load calibration
$stCalFile = __DIR__ . '/../cache/stations/' . $requestedStation . '_calibration.json';
if (file_exists($stCalFile)) {
    $stCalJson = @json_decode(file_get_contents($stCalFile), true);
    if (!empty($stCalJson['points'])) {
        $calPoints = $stCalJson['points'];
    }
} elseif (file_exists($calFile) && $requestedStation === 'pathumthani') {
    $calJson = @json_decode(file_get_contents($calFile), true);
    if ($calJson) {
        $calPoints = $calJson['points'] ?? [];
    }
}

// Load recent level from cache
$recentFile = __DIR__ . '/../cache/stations/' . $requestedStation . '_recent.json';
$latestImageUrl = null;
if (file_exists($recentFile)) {
    $recentData = @json_decode(file_get_contents($recentFile), true);
    if (is_array($recentData) && count($recentData) > 0) {
        $lastShot = end($recentData);
        if (isset($lastShot['level']) && is_numeric($lastShot['level'])) {
            $currentWaterLevel = floatval($lastShot['level']);
            $latestImageUrl = $lastShot['image_url'] ?? null;
        }
    }
}

// Check live reading cache if available for default station
if ($requestedStation === 'pathumthani') {
    $liveCacheFile = __DIR__ . '/../cache/live_level.json';
    if (file_exists($liveCacheFile)) {
        $liveData = @json_decode(file_get_contents($liveCacheFile), true);
        if (isset($liveData['level']) && is_numeric($liveData['level'])) {
            $currentWaterLevel = round(floatval($liveData['level']), 2);
        }
    }
}

$status = 'NORMAL';
if ($currentWaterLevel >= $criticalLevel) {
    $status = 'CRITICAL';
} elseif ($currentWaterLevel >= $warningLevel) {
    $status = 'WARNING';
}

$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
$baseUri = preg_replace('#/api(/.*)?$#', '', $scriptDir);
$scheme = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') ? 'https' : 'http';
$host = $scheme . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
$baseUrl = rtrim($host . $baseUri, '/');

$originalImg = $latestImageUrl ?: ($baseUrl . '/assets/images/cctv_reference.jpg');
$processedImg = $baseUrl . '/assets/images/water_level_grid_reference.jpg';

$response = [
    // Compatible fields with pathumthani-water-level-api-main Flask API
    'water_level' => $currentWaterLevel,
    'original_image_url' => $originalImg,
    'processed_image_url' => $processedImg,
    'water_level_line_image_url' => $processedImg,
    'timestamp' => time(),
    'camera_id' => $cameraId,
    'camera_name' => $cameraName,
    'station_id' => $requestedStation,
    'water_status' => $status,
    'warning_level' => $warningLevel,
    'critical_level' => $criticalLevel,

    // Extended system health & architecture status
    'status' => 'online',
    'system' => SYSTEM_NAME,
    'system_th' => SYSTEM_NAME_TH,
    'version' => SYSTEM_VERSION,
    'server_time' => date('c'),
    'timezone' => TIMEZONE,
    'php_version' => PHP_VERSION,
    'station_info' => $stationMeta,
    'checks' => [
        'cctv_configured' => !empty($stationMeta['stream_url'] ?? CCTV_STREAM_URL),
        'cctv_url' => $stationMeta['stream_url'] ?? CCTV_STREAM_URL,
        'cctv_mode' => CCTV_STREAM_MODE,
        'weather_provider' => WEATHER_PROVIDER,
        'cache_writable' => is_writable(__DIR__ . '/../cache') || @mkdir(__DIR__ . '/../cache', 0755, true),
        'firebase_project' => $FIREBASE_CONFIG['projectId'] ?? null,
    ],
    'calibration' => [
        'method' => 'piecewise_linear',
        'points_count' => count($calPoints),
        'points' => $calPoints
    ]
];

echo json_encode($response, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
