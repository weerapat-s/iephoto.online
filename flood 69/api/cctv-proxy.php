<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * DWR Telemetry CCTV Proxy & Streaming Service
 * 
 * Supports:
 * - HD Snapshot fetching via direct Axis camera URLs with HTTP Digest Auth
 * - MJPEG Video Stream Proxy via direct camera URLs with HTTP Digest Auth
 * - Fallback to DWR Telemetry mjpegStream API
 * - 60-second local disk cache for snapshots
 * - Full CCTV Station Registry & Directory
 * 
 * Camera Auth: DWR cameras use Axis network cameras with HTTP Digest Auth
 * Credentials are embedded in the cctvSnapshotLink/cctvVideoLink from DWR API
 */

// Error handling - never corrupt video/image output
error_reporting(0);
@ini_set('display_errors', '0');

// Disable output compression & buffering for continuous streaming
if (function_exists('apache_setenv')) {
    @apache_setenv('no-gzip', '1');
}
@ini_set('zlib.output_compression', 'Off');
@ini_set('output_buffering', 'Off');

// CORS Headers
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Range, Authorization, X-Requested-With');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$cacheDir = __DIR__ . '/../cache';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}

$action = isset($_GET['action']) ? trim($_GET['action']) : 'snapshot';
$code   = isset($_GET['code']) ? trim($_GET['code']) : '';
$stnId  = isset($_GET['stnId']) ? trim($_GET['stnId']) : '';

/**
 * Load DWR CCTV camera registry from cache
 * Returns array of cameras with directSnapshotUrl and directVideoUrl
 */
function loadCameraRegistry($cacheDir) {
    $cctvListFile = $cacheDir . '/dwr_cctv.json';
    if (file_exists($cctvListFile)) {
        $cachedList = json_decode(@file_get_contents($cctvListFile), true);
        if ($cachedList && isset($cachedList['cameras'])) {
            return $cachedList['cameras'];
        }
    }
    return [];
}

/**
 * Find camera by code or station ID
 */
function findCamera($cameras, $code, $stnId) {
    foreach ($cameras as $cam) {
        if (!empty($code) && strcasecmp($cam['code'] ?? '', $code) === 0) {
            return $cam;
        }
        if (!empty($stnId) && ($cam['id'] ?? '') === $stnId) {
            return $cam;
        }
    }
    return null;
}

/**
 * Parse credentials from a camera URL like:
 * http://user:pass@hostname:port/path
 * Returns: ['url' => clean_url, 'user' => user, 'pass' => pass]
 */
function parseAuthUrl($rawUrl) {
    if (empty($rawUrl)) return null;
    
    $parsed = parse_url($rawUrl);
    if (!$parsed || !isset($parsed['host'])) return null;
    
    $user = $parsed['user'] ?? '';
    $pass = $parsed['pass'] ?? '';
    
    // Rebuild URL without credentials
    $scheme = $parsed['scheme'] ?? 'http';
    $host = $parsed['host'];
    $port = isset($parsed['port']) ? ':' . $parsed['port'] : '';
    $path = $parsed['path'] ?? '/';
    $query = isset($parsed['query']) ? '?' . $parsed['query'] : '';
    
    $cleanUrl = $scheme . '://' . $host . $port . $path . $query;
    
    return [
        'url' => $cleanUrl,
        'user' => $user,
        'pass' => $pass
    ];
}

/**
 * Fetch image from camera URL with Digest Auth support
 */
function fetchWithDigestAuth($url, $user, $pass, $timeout = 15) {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPAUTH => CURLAUTH_DIGEST | CURLAUTH_BASIC,
        CURLOPT_USERPWD => $user . ':' . $pass,
        CURLOPT_HTTPHEADER => [
            'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) SmartWaterMonitor/1.0',
            'Accept: image/jpeg, image/*, */*'
        ],
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_SSL_VERIFYHOST => 0,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 8
    ]);
    
    $data = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $contentType = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    $error = curl_error($ch);
    curl_close($ch);
    
    return [
        'data' => $data,
        'httpCode' => $httpCode,
        'contentType' => $contentType,
        'error' => $error,
        'size' => strlen($data ?: '')
    ];
}

// ================================================================
// 1. MJPEG Live Stream Proxy
// ================================================================
if ($action === 'stream') {
    if (empty($code) && empty($stnId)) {
        http_response_code(400);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Station code required for streaming'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $cameras = loadCameraRegistry($cacheDir);
    $cam = findCamera($cameras, $code, $stnId);
    
    // Try direct camera video URL first (has auth credentials embedded)
    $directVideoUrl = $cam['directVideoUrl'] ?? '';
    $authInfo = parseAuthUrl($directVideoUrl);
    
    if ($authInfo && !empty($authInfo['user'])) {
        // Set streaming headers
        header('Content-Type: multipart/x-mixed-replace; boundary=frame');
        header('Cache-Control: no-cache, no-store, must-revalidate');
        header('Pragma: no-cache');
        header('Connection: close');

        $ch = curl_init($authInfo['url']);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => false,
            CURLOPT_HTTPAUTH => CURLAUTH_DIGEST | CURLAUTH_BASIC,
            CURLOPT_USERPWD => $authInfo['user'] . ':' . $authInfo['pass'],
            CURLOPT_WRITEFUNCTION => function($cp, $data) {
                echo $data;
                if (ob_get_level() > 0) {
                    ob_flush();
                }
                flush();
                return strlen($data);
            },
            CURLOPT_HTTPHEADER => [
                'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) SmartWaterMonitor/1.0',
                'Accept: multipart/x-mixed-replace, image/*'
            ],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
            CURLOPT_TIMEOUT => 0, // Keep stream open
            CURLOPT_CONNECTTIMEOUT => 10
        ]);

        curl_exec($ch);
        exit;
    }
    
    // Fallback: Try DWR Telemetry MJPEG stream API
    $streamCode = $code ?: ($cam['code'] ?? '');
    if (!empty($streamCode)) {
        $streamUrl = 'https://telemetry.dwr.go.th/api/public/cctv/mjpegStream?stnCode=' . urlencode($streamCode);

        header('Content-Type: multipart/x-mixed-replace; boundary=frame');
        header('Cache-Control: no-cache, no-store, must-revalidate');
        header('Pragma: no-cache');
        header('Connection: close');

        $ch = curl_init($streamUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => false,
            CURLOPT_WRITEFUNCTION => function($cp, $data) {
                echo $data;
                if (ob_get_level() > 0) {
                    ob_flush();
                }
                flush();
                return strlen($data);
            },
            CURLOPT_HTTPHEADER => [
                'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) SmartWaterMonitor/1.0',
                'Accept: multipart/x-mixed-replace, image/*'
            ],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
            CURLOPT_TIMEOUT => 0,
            CURLOPT_CONNECTTIMEOUT => 8
        ]);

        curl_exec($ch);
        exit;
    }
    
    // No stream source available
    outputPlaceholderImage("กล้องไม่มีสัญญาณสตรีม", $code);
    exit;
}

// ================================================================
// 2. Real-time Camera Snapshot
// ================================================================
if ($action === 'snapshot') {
    $cameras = loadCameraRegistry($cacheDir);
    $cam = findCamera($cameras, $code, $stnId);
    
    // Resolve code/stnId from found camera
    if ($cam) {
        if (empty($code)) $code = $cam['code'] ?? '';
        if (empty($stnId)) $stnId = $cam['id'] ?? '';
    }

    if (empty($code) && empty($stnId)) {
        outputPlaceholderImage("ระบุรหัสสถานี CCTV");
        exit;
    }

    // Cache file names
    $safeCode = preg_replace('/[^a-zA-Z0-9_\-]/', '', $code ?: $stnId);
    $snapFile = $cacheDir . '/cctv_snap_' . $safeCode . '.jpg';
    $forceRefresh = isset($_GET['refresh']) && $_GET['refresh'] === 'true';

    // Check disk cache (TTL 60s for live snapshots)
    if (!$forceRefresh && file_exists($snapFile) && (time() - filemtime($snapFile) < 60)) {
        header('Content-Type: image/jpeg');
        header('Cache-Control: public, max-age=60');
        header('X-Snapshot-Cached: true');
        $capturedAt = @file_get_contents($snapFile . '.at');
        header('X-Snapshot-At: ' . ($capturedAt ?: gmdate('c', filemtime($snapFile))));
        header('X-Snapshot-Time-Kind: ' . ($capturedAt ? 'capture' : 'retrieved'));
        header('X-Camera-Code: ' . $safeCode);
        readfile($snapFile);
        exit;
    }

    // === Strategy 1: Try DWR Telemetry reportCctv/snapshot (Reliable & Fast) ===
    if (!empty($stnId)) {
        $snapMetaUrl = 'https://telemetry.dwr.go.th/api/public/reportCctv/snapshot/' . urlencode($stnId);
        $ch = curl_init($snapMetaUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => [
                'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) SmartWaterMonitor/1.0',
                'Accept: application/json'
            ],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_SSL_VERIFYHOST => 0,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT => 5,
            CURLOPT_CONNECTTIMEOUT => 3
        ]);
        $metaRes = curl_exec($ch);
        $metaJson = json_decode($metaRes, true);
        $imagePath = $metaJson['value'] ?? null;
        curl_close($ch);

        if ($imagePath) {
            $imgUrl = 'https://telemetry.dwr.go.th/api/file/image/cctv';
            $ch2 = curl_init($imgUrl);
            curl_setopt_array($ch2, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => json_encode(['path' => $imagePath]),
                CURLOPT_HTTPHEADER => [
                    'Content-Type: application/json',
                    'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) SmartWaterMonitor/1.0'
                ],
                CURLOPT_SSL_VERIFYPEER => false,
                CURLOPT_SSL_VERIFYHOST => 0,
                CURLOPT_FOLLOWLOCATION => true,
                CURLOPT_TIMEOUT => 8,
                CURLOPT_CONNECTTIMEOUT => 4
            ]);
            $imgBytes = curl_exec($ch2);
            $httpCode = curl_getinfo($ch2, CURLINFO_HTTP_CODE);
            curl_close($ch2);

            if ($httpCode === 200 && is_string($imgBytes) && @getimagesizefromstring($imgBytes) !== false) {
                @file_put_contents($snapFile, $imgBytes);
                // DWR image paths encode the capture time in Thai time: /TC020106/2026/9/26/7_17.jpg
                $capturedAt = null;
                if (preg_match('#/(\d{4})/(\d{1,2})/(\d{1,2})/(\d{1,2})_(\d{1,2})\.jpe?g$#i', $imagePath, $pm)
                    && checkdate((int)$pm[2], (int)$pm[3], (int)$pm[1]) && (int)$pm[4] < 24 && (int)$pm[5] < 60) {
                    $capturedAt = sprintf('%04d-%02d-%02dT%02d:%02d:00+07:00', $pm[1], $pm[2], $pm[3], $pm[4], $pm[5]);
                }
                if ($capturedAt) @file_put_contents($snapFile . '.at', $capturedAt); else @unlink($snapFile . '.at');
                header('Content-Type: image/jpeg');
                header('Cache-Control: public, max-age=60');
                header('X-Snapshot-At: ' . ($capturedAt ?: gmdate('c')));
                header('X-Snapshot-Time-Kind: ' . ($capturedAt ? 'capture' : 'retrieved'));
                header('X-Snapshot-Source: dwr-telemetry');
                echo $imgBytes;
                exit;
            }
        }
    }

    // === Strategy 2: Direct Axis Camera URL with Digest Auth ===
    $directSnapUrl = $cam['directSnapshotUrl'] ?? '';
    $authInfo = parseAuthUrl($directSnapUrl);
    
    if ($authInfo && !empty($authInfo['user'])) {
        $result = fetchWithDigestAuth($authInfo['url'], $authInfo['user'], $authInfo['pass'], 6);
        
        if ($result['httpCode'] === 200 && @getimagesizefromstring($result['data']) !== false) {
            @file_put_contents($snapFile, $result['data']);
            @unlink($snapFile . '.at');
            header('Content-Type: image/jpeg');
            header('Cache-Control: public, max-age=60');
            header('X-Snapshot-At: ' . gmdate('c'));
            header('X-Snapshot-Time-Kind: retrieved');
            header('X-Snapshot-Source: direct-axis');
            header('X-Camera-Code: ' . $safeCode);
            echo $result['data'];
            exit;
        }
    }
    
    // === Strategy 3: Construct Axis URL from station code pattern ===
    // DWR cameras follow the pattern: http://live:Live2025!@{CODE}.dyndns.info:5001/axis-cgi/jpg/image.cgi
    // $code comes from the query string and becomes a hostname here: accept station codes only (e.g. TC020106),
    // otherwise a caller could point this request, and the camera login, at any host (SSRF).
    if (!empty($code) && preg_match('/^[A-Za-z0-9\-]{1,32}$/', $code)) {
        $codeLC = strtolower($code);
        $constructedUrl = "http://{$codeLC}.dyndns.info:5001/axis-cgi/jpg/image.cgi";
        $result = fetchWithDigestAuth($constructedUrl, 'live', 'Live2025!', 6);
        
        if ($result['httpCode'] === 200 && @getimagesizefromstring($result['data']) !== false) {
            @file_put_contents($snapFile, $result['data']);
            @unlink($snapFile . '.at');
            header('Content-Type: image/jpeg');
            header('Cache-Control: public, max-age=60');
            header('X-Snapshot-At: ' . gmdate('c'));
            header('X-Snapshot-Time-Kind: retrieved');
            header('X-Snapshot-Source: axis-constructed');
            header('X-Camera-Code: ' . $safeCode);
            echo $result['data'];
            exit;
        }
    }

    // === Fallback: Serve last known good snapshot ===
    if (file_exists($snapFile)) {
        header('Content-Type: image/jpeg');
        header('Cache-Control: public, max-age=30');
        header('X-Snapshot-Stale: true');
        $capturedAt = @file_get_contents($snapFile . '.at');
        header('X-Snapshot-At: ' . ($capturedAt ?: gmdate('c', filemtime($snapFile))));
        header('X-Snapshot-Time-Kind: ' . ($capturedAt ? 'capture' : 'retrieved'));
        readfile($snapFile);
        exit;
    }

    // === Last resort: Placeholder ===
    outputPlaceholderImage("กล้อง " . ($code ?: 'ไม่ทราบ') . " ออฟไลน์ / ไม่พร้อมเชื่อมต่อ", $code);
    exit;
}

// ================================================================
// 3. List all DWR CCTV Cameras
// ================================================================
if ($action === 'list') {
    // waterwatch.php อ่าน endpoint จาก query — ไม่ระบุจะเอา action=list ไปใช้แล้วตอบ 400
    $_GET['endpoint'] = 'dwr_cctv';
    require_once __DIR__ . '/waterwatch.php';
    exit;
}

// ================================================================
// 4. Highway/Longdo Camera Proxy
// ================================================================
if ($action === 'highway_snap' || $action === 'highway_stream') {
    $camUrl = isset($_GET['url']) ? trim($_GET['url']) : '';
    $camId = isset($_GET['id']) ? trim($_GET['id']) : '';
    $field = $action === 'highway_stream' ? 'vdoUrl' : 'imgUrl';

    // Only proxy URLs that exist in the highway camera registry (never arbitrary URLs: SSRF).
    $registry = json_decode(@file_get_contents($cacheDir . '/longdo_highway_cctv.json'), true);
    $allowedUrl = '';
    foreach ($registry['cameras'] ?? [] as $hwCam) {
        if (($camId !== '' && ($hwCam['id'] ?? '') === $camId) || ($camUrl !== '' && ($hwCam[$field] ?? '') === $camUrl)) {
            $allowedUrl = $hwCam[$field] ?? '';
            break;
        }
    }
    $camUrl = $allowedUrl;
    if (empty($camUrl) || !filter_var($camUrl, FILTER_VALIDATE_URL) || strpos($camUrl, 'X.X.X.X') !== false) {
        outputPlaceholderImage("ไม่พบ URL ของกล้องทางหลวง");
        exit;
    }

    if ($action === 'highway_stream') {
        header('Content-Type: multipart/x-mixed-replace; boundary=frame');
        header('Cache-Control: no-cache, no-store, must-revalidate');
        header('Pragma: no-cache');
        header('Connection: close');
        
        $ch = curl_init($camUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => false,
            CURLOPT_WRITEFUNCTION => function($cp, $data) {
                echo $data;
                if (ob_get_level() > 0) ob_flush();
                flush();
                return strlen($data);
            },
            CURLOPT_HTTPHEADER => [
                'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                'Accept: multipart/x-mixed-replace, image/*'
            ],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_TIMEOUT => 0,
            CURLOPT_CONNECTTIMEOUT => 10
        ]);
        curl_exec($ch);
        exit;
    } else {
        // Snapshot
        $ch = curl_init($camUrl);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_HTTPHEADER => [
                'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                'Accept: image/jpeg, image/*, */*'
            ],
            CURLOPT_SSL_VERIFYPEER => false,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_CONNECTTIMEOUT => 8
        ]);
        $imgData = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        
        if ($httpCode === 200 && is_string($imgData) && @getimagesizefromstring($imgData) !== false) {
            header('Content-Type: image/jpeg');
            header('Cache-Control: public, max-age=15');
            header('X-Snapshot-At: ' . gmdate('c'));
            header('X-Snapshot-Time-Kind: retrieved');
            echo $imgData;
            exit;
        }
        
        outputPlaceholderImage("กล้องทางหลวงไม่สามารถเชื่อมต่อได้");
        exit;
    }
}

// ================================================================
// Helper: Output SVG Placeholder Image
// ================================================================
function outputPlaceholderImage($message = 'กำลังโหลดกล้อง CCTV', $code = '') {
    header('X-Camera-Status: offline');
    $svgFile = __DIR__ . '/../assets/images/cctv-offline.svg';
    if (file_exists($svgFile)) {
        header('Content-Type: image/svg+xml; charset=utf-8');
        header('Cache-Control: no-cache, must-revalidate');
        readfile($svgFile);
        exit;
    }

    header('Content-Type: image/svg+xml; charset=utf-8');
    header('Cache-Control: no-cache');
    echo '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
        <rect width="640" height="360" fill="#0f172a"/>
        <circle cx="320" cy="140" r="44" fill="#1e293b" stroke="#334155" stroke-width="2"/>
        <path d="M305 128 h22 a4 4 0 0 1 4 4 v16 a4 4 0 0 1 -4 4 h-22 a4 4 0 0 1 -4 -4 v-16 a4 4 0 0 1 4 -4 z M331 136 l12 -8 v24 l-12 -8 z" fill="#38bdf8"/>
        <text x="320" y="225" fill="#f87171" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="16" text-anchor="middle" font-weight="700">' . htmlspecialchars($message, ENT_QUOTES, 'UTF-8') . ($code ? ' (' . htmlspecialchars($code, ENT_QUOTES, 'UTF-8') . ')' : '') . '</text>
        <text x="320" y="255" fill="#94a3b8" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="13" text-anchor="middle">ระบบติดตามสถานการณ์น้ำทางไกลอัตโนมัติ กรมทรัพยากรน้ำ</text>
    </svg>';
    exit;
}
