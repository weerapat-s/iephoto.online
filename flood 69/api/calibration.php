<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Calibration API Endpoint (Compatible with pathumthani-water-level-api-main)
 * 
 * Routes:
 * - GET  /api/calibration       -> Return current calibration points (public)
 * - POST /api/calibration      -> Save updated calibration points (admin session only, see includes/admin-auth.php)
 * - GET  /api/calibration/frame -> Return latest CCTV reference frame URL (public)
 */

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

header('Content-Type: application/json; charset=utf-8');
// Reading is open to any origin. Saving is same-origin only, so the POST answer carries no CORS headers.
if ($method !== 'POST') {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Accept');
}

if ($method === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/../config/config.php';

$calFile = __DIR__ . '/../cache/calibration.json';
$stationCalFile = __DIR__ . '/../cache/stations/pathumthani_calibration.json';
$action = isset($_GET['action']) ? trim($_GET['action']) : '';

// Dynamic base URL detection
$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? ''));
$baseUri = preg_replace('#/api(/.*)?$#', '', $scriptDir);
$baseUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on' ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . $baseUri;

// Frame action
if ($action === 'frame') {
    $frameUrl = $baseUrl . '/assets/images/cctv_reference.jpg';
    echo json_encode([
        'image_url' => $frameUrl,
        'width' => 640,
        'height' => 480,
        'timestamp' => time()
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($method === 'POST') {
    // Answers 401/403 JSON and stops unless the request comes from a logged-in admin on this site.
    require_once __DIR__ . '/../includes/admin-auth.php';
    adminRequireWrite();

    $rawInput = file_get_contents('php://input');
    $payload = json_decode($rawInput, true);

    if (!$payload || !is_array($payload)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid JSON payload.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $existing = file_exists($calFile) ? @json_decode(file_get_contents($calFile), true) : [];
    if (!is_array($existing)) $existing = [];

    // If points are provided, sort and validate
    if (isset($payload['points']) && is_array($payload['points']) && count($payload['points']) > 0) {
        usort($payload['points'], function($a, $b) {
            return floatval($a[0]) <=> floatval($b[0]);
        });
        $existing['points'] = $payload['points'];

        // Also sync to station cache
        @file_put_contents($stationCalFile, json_encode(['points' => $payload['points']], JSON_UNESCAPED_UNICODE));
    }

    $allowedKeys = [
        'poleXMin', 'poleXMax', 'roiYMin', 'roiYMax',
        'yReference', 'referenceLevel', 'pixelsPerMeter',
        'warningLevel', 'criticalLevel', 'currentWaterLevel',
        'waterlineY', 'saturationThreshold', 'emaAlpha', 'method'
    ];

    foreach ($allowedKeys as $k) {
        if (isset($payload[$k])) {
            $existing[$k] = is_numeric($payload[$k]) ? (is_float($payload[$k]) ? floatval($payload[$k]) : intval($payload[$k])) : $payload[$k];
        }
    }

    $existing['updatedAt'] = date('c');

    if (@file_put_contents($calFile, json_encode($existing, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE), LOCK_EX) === false) {
        http_response_code(500);
        echo json_encode(['error' => 'write_failed', 'message' => 'เซิร์ฟเวอร์เขียนไฟล์ค่าสอบเทียบไม่ได้'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    echo json_encode([
        'status' => 'success',
        'message' => 'Calibration data saved successfully',
        'data' => $existing
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// GET calibration points
if (file_exists($calFile)) {
    $data = @json_decode(file_get_contents($calFile), true);
    if ($data && !empty($data['points'])) {
        echo json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        exit;
    }
}

// Verified 25-point physical ground truth calibration fallback
echo json_encode([
    'points' => [
        [59, 3.8], [80, 3.7], [102, 3.6], [123, 3.5], [145, 3.4],
        [166, 3.3], [186, 3.2], [205, 3.1], [227, 3.0], [246, 2.9],
        [265, 2.8], [284, 2.7], [301, 2.6], [318, 2.5], [334, 2.4],
        [349, 2.3], [363, 2.2], [381, 2.1], [396, 2.0], [411, 1.9],
        [425, 1.8], [438, 1.7], [450, 1.6], [466, 1.5], [478, 1.4]
    ],
    'poleXMin' => 286,
    'poleXMax' => 308,
    'roiYMin' => 210,
    'roiYMax' => 440,
    'warningLevel' => 2.20,
    'criticalLevel' => 2.50,
    'currentWaterLevel' => 2.20,
    'waterlineY' => 363,
    'method' => 'piecewise_linear'
], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
