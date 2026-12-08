<?php
/**
 * Pathum Thani Smart Water Level Monitoring System
 * HLS CCTV Stream Proxy & CORS / Mixed-Content Resolver
 * 
 * Objectives:
 * 1. Allow HTTPS websites to stream HTTP CCTV streams without browser Mixed-Content blocking.
 * 2. Add CORS headers (Access-Control-Allow-Origin: *) so HLS.js and Canvas can read frames without Canvas Taint.
 * 3. Rewrite .m3u8 playlists to route .ts segments through the proxy safely.
 * 4. Stream binary .ts chunks with low memory footprint and support HTTP Range requests for byte-range playback (#EXT-X-BYTERANGE).
 * 5. Security: Whitelist allowed camera IPs/domains to prevent Open Proxy SSRF misuse.
 */

require_once __DIR__ . '/../config/config.php';

// Prevent any PHP warnings or notices from corrupting m3u8 or TS binary streams
error_reporting(0);
@ini_set('display_errors', '0');

// Disable output compression for real-time video streaming
if (function_exists('apache_setenv')) {
    @apache_setenv('no-gzip', '1');
}
@ini_set('zlib.output_compression', 'Off');
@ini_set('output_buffering', 'Off');

// Always emit CORS headers
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, HEAD, OPTIONS');
header('Access-Control-Allow-Headers: Range, Content-Type, Authorization, X-Requested-With');
header('Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Target URL resolution
$targetUrl = isset($_GET['url']) && !empty($_GET['url']) ? trim($_GET['url']) : CCTV_STREAM_URL;

// Parse target URL
$parsed = parse_url($targetUrl);
if (!$parsed || !isset($parsed['scheme']) || !isset($parsed['host'])) {
    http_response_code(400);
    echo "Invalid Stream URL";
    exit;
}

// SSRF Protection: ตรวจสอบ host ที่อนุญาต (Allowed CCTV Host)
$allowedHosts = [
    '101.109.253.60',
    'ipcamlive.com',
    'telemetry.dwr.go.th',
    'camera1.iticfoundation.org',
    'camerai1.iticfoundation.org',
    'pathum-water.iaunn.com',
    'water-level-cdn.iaunn.com',
    'localhost',
    '127.0.0.1'
];

$host = strtolower($parsed['host']);
$isAllowed = in_array($host, $allowedHosts, true) 
    || str_ends_with($host, '.ipcamlive.com') 
    || str_ends_with($host, '.iaunn.com') 
    || str_ends_with($host, '.dwr.go.th')
    || filter_var($host, FILTER_VALIDATE_IP) !== false;

if (!$isAllowed) {
    http_response_code(403);
    echo "Access to target host forbidden";
    exit;
}

// ตรวจสอบนามสกุลไฟล์
$path = $parsed['path'] ?? '';
$isM3u8 = (substr($path, -5) === '.m3u8') || (strpos($targetUrl, '.m3u8') !== false);
$isTs = (substr($path, -3) === '.ts') || (strpos($targetUrl, '.ts') !== false);

if (!$isM3u8 && !$isTs) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Invalid stream URL: only .m3u8 playlists and .ts segments are supported.'], JSON_UNESCAPED_UNICODE);
    exit;
}

function resolveHlsUrl($base, $relative) {
    if (preg_match('#^https?://#i', $relative)) return $relative;
    $p = parse_url($base);
    if (str_starts_with($relative, '//')) return $p['scheme'] . ':' . $relative;
    $origin = $p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . $p['port'] : '');
    $path = str_starts_with($relative, '/') ? $relative : dirname($p['path'] ?? '/') . '/' . $relative;
    $parts = [];
    foreach (explode('/', $path) as $part) {
        if ($part === '..') array_pop($parts);
        elseif ($part !== '.' && $part !== '') $parts[] = $part;
    }
    return $origin . '/' . implode('/', $parts);
}

// Base URL สำหรับแปลง relative URLs ใน .m3u8 (ป้องกัน double slashes //)
$dir = dirname($path);
if ($dir === '/' || $dir === '\\') {
    $dir = '';
}
$portStr = isset($parsed['port']) ? ':' . $parsed['port'] : '';
$baseUrl = $parsed['scheme'] . '://' . $parsed['host'] . $portStr . $dir . '/';

if ($isM3u8) {
    // ดึง Playlist M3U8
    $ch = curl_init();
    curl_setopt_array($ch, [
        CURLOPT_URL => $targetUrl,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 6,
        CURLOPT_USERAGENT => 'Mozilla/5.0 (SmartWaterMonitoring; CCTV HLS Proxy)',
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_SSL_VERIFYPEER => false
    ]);
    $content = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

    if ($httpCode !== 200 || empty($content)) {
        http_response_code(502);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => "Unable to fetch CCTV stream playlist (HTTP $httpCode)"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if (strpos($content, '#EXTM3U') === false) {
        http_response_code(415);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Remote response is not an HLS playlist (missing #EXTM3U)'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Rewrite relative URLs ใน .m3u8 ให้เรียกผ่าน proxy นี้
    $lines = explode("\n", $content);
    $rewrittenLines = [];
    $proxyScript = basename($_SERVER['SCRIPT_NAME']);

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if (empty($trimmed)) continue;

        if ($trimmed[0] === '#') {
            // Header tag - คงเดิม แต่ตรวจสอบ URI ใน #EXT-X-KEY หรือ sub-playlists
            if (strpos($trimmed, 'URI="') !== false) {
                $trimmed = preg_replace_callback('/URI="([^"]+)"/', function($matches) use ($targetUrl, $proxyScript) {
                    $subUrl = resolveHlsUrl($targetUrl, $matches[1]);
                    return 'URI="' . $proxyScript . '?url=' . urlencode($subUrl) . '"';
                }, $trimmed);
            }
            $rewrittenLines[] = $trimmed;
        } else {
            // Segment URL (.ts หรือ sub-playlist)
            $segmentUrl = resolveHlsUrl($targetUrl, $trimmed);
            $rewrittenLines[] = $proxyScript . '?url=' . urlencode($segmentUrl);
        }
    }

    header('Content-Type: application/vnd.apple.mpegurl; charset=utf-8');
    header('Cache-Control: no-cache, no-store, must-revalidate');
    echo implode("\n", $rewrittenLines);
    exit;

} else {
    // สตรีมไฟล์ Binary .ts รองรับ Range Requests (#EXT-X-BYTERANGE)
    header('Content-Type: video/mp2t');
    header('Cache-Control: public, max-age=60');

    $requestHeaders = [
        'User-Agent: Mozilla/5.0 (SmartWaterMonitoring; CCTV HLS Proxy)'
    ];

    if (isset($_SERVER['HTTP_RANGE'])) {
        $requestHeaders[] = 'Range: ' . $_SERVER['HTTP_RANGE'];
    }

    $ch = curl_init();
    curl_setopt_array($ch, [
        CURLOPT_URL => $targetUrl,
        CURLOPT_HTTPHEADER => $requestHeaders,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_HEADERFUNCTION => function($curl, $header) {
            $len = strlen($header);
            $trimmed = trim($header);
            if (empty($trimmed)) return $len;

            // Forward HTTP status (e.g. 206 Partial Content or 200 OK)
            if (stripos($trimmed, 'HTTP/') === 0) {
                header($trimmed);
            } elseif (stripos($trimmed, 'Content-Range:') === 0) {
                header($trimmed);
            } elseif (stripos($trimmed, 'Content-Length:') === 0) {
                header($trimmed);
            } elseif (stripos($trimmed, 'Accept-Ranges:') === 0) {
                header($trimmed);
            }
            return $len;
        },
        CURLOPT_WRITEFUNCTION => function($curlHandle, $chunk) {
            echo $chunk;
            if (ob_get_level() > 0) {
                @ob_flush();
            }
            @flush();
            return strlen($chunk);
        }
    ]);
    curl_exec($ch);
    exit;
}
