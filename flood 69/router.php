<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * Built-in PHP CLI Web Server Router
 * Handles all clean URLs: /s/{station}, /api/stations, /api/{station}/{action}, /status
 */

$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
$filePath = __DIR__ . $uri;

// 0. Server-side only folders (เหมือนกฎ .htaccess ในโฟลเดอร์นั้นบนเซิร์ฟเวอร์จริง)
if (preg_match('#^/(cache|includes)(/|$)#', $uri)) {
    http_response_code(403);
    exit('Forbidden');
}

// 1. If static file exists, let PHP serve it directly
if ($uri !== '/' && file_exists($filePath) && !is_dir($filePath)) {
    // Set appropriate MIME types for video & media if needed
    $ext = pathinfo($filePath, PATHINFO_EXTENSION);
    if ($ext === 'm3u8') {
        header('Content-Type: application/vnd.apple.mpegurl');
        readfile($filePath);
        exit;
    } elseif ($ext === 'ts') {
        header('Content-Type: video/mp2t');
        readfile($filePath);
        exit;
    }
    return false;
}

// 1.4 เอกสาร API: /api-docs (HTML) และ /api-docs.json
if (preg_match('#^/api-docs(\.json)?/?$#', $uri, $m)) {
    if (!empty($m[1])) $_GET['format'] = 'json';
    require __DIR__ . '/api-docs.php';
    exit;
}

// 1.5 Camera Hub (แผนที่กล้องเต็มจอ): /map
if (preg_match('#^/map/?$#', $uri)) {
    require __DIR__ . '/map.php';
    exit;
}

// 2. Station Monitor URL: /s/{station}
if (preg_match('#^/s/([a-zA-Z0-9_\-]+)/?$#', $uri, $matches)) {
    $_GET['station'] = $matches[1];
    require __DIR__ . '/monitor.php';
    exit;
}

// 3. Stations Discovery API: /api/stations
if (preg_match('#^/api/stations/?$#', $uri)) {
    require __DIR__ . '/api/stations.php';
    exit;
}

// 4. Station Sub-Resource API: /api/{station}/{action}
if (preg_match('#^/api/([a-zA-Z0-9_\-]+)/([a-zA-Z0-9_\-]+)/?$#', $uri, $matches)) {
    $_GET['station'] = $matches[1];
    $_GET['action'] = $matches[2];
    require __DIR__ . '/api/station.php';
    exit;
}

// 5. System Status API: /status (pathumthani-water-level-api-main compatibility)
if (preg_match('#^/status/?$#', $uri)) {
    require __DIR__ . '/api/status.php';
    exit;
}

// 6. ThaiWater National Standard Runoff API: /Runoff or /api/Runoff
if (preg_match('#^/(api/)?Runoff/?$#i', $uri)) {
    require __DIR__ . '/api/thaiwater.php';
    exit;
}

// 7. Calibration API
if (preg_match('#^/api/calibration/frame/?$#', $uri)) {
    $_GET['action'] = 'frame';
    require __DIR__ . '/api/calibration.php';
    exit;
}
if (preg_match('#^/api/calibration/?$#', $uri)) {
    require __DIR__ . '/api/calibration.php';
    exit;
}
if (preg_match('#^/calibrate/?$#', $uri)) {
    require __DIR__ . '/admin/calibration.php';
    exit;
}

// หน้าแรก = แผนที่กล้องและสถานการณ์น้ำ (map.php) · ศูนย์ควบคุม /dashboard · แดชบอร์ดสถานีเดิม /stations (และ /index.php)
if ($uri === '/') {
    require __DIR__ . '/map.php';
    exit;
}
if ($uri === '/dashboard' || $uri === '/dashboard/') {
    require __DIR__ . '/dashboard.php';
    exit;
}
if ($uri === '/stations' || $uri === '/index.php') {
    require __DIR__ . '/index.php';
    exit;
}

// Fallback to PHP default handling
return false;
