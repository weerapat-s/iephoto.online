<?php
/**
 * WatchMovie — PHP Streaming Reverse Proxy & HLS Engine
 * Developed by wasurat
 * 
 * Provides native proxy capabilities for PHP web hostings (e.g. cPanel, DirectAdmin, Nginx+PHP)
 * allowing WatchMovie to stream Full HD videos without requiring a local Python process.
 */

// Allow Cross-Origin & Set basic headers
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS, HEAD");
header("Access-Control-Allow-Headers: *");
header("Cache-Control: no-cache, no-store, must-revalidate");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$action = $_GET['action'] ?? '';
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

// 1. Health check endpoint
if ($action === 'health' || str_ends_with($path, '/api/health') || str_ends_with($path, '/api/ping')) {
    header("Content-Type: application/json; charset=utf-8");
    echo json_encode([
        "status" => "online",
        "service" => "WatchMovie Streaming Engine (PHP Cloud Proxy)",
        "version" => "4.2.0",
        "uptime_seconds" => 9999,
        "proxy_active" => true,
        "hls_playlist_proxy" => true,
        "timestamp" => round(microtime(true) * 1000)
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$user_agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

function get_upstream_referer($url) {
    if (str_contains($url, 'nanoplayer.zip') || str_contains($url, 'nanoproxy') || str_contains($url, 'sv7b')) {
        return "https://nanoplayer.zip/";
    }
    if (str_contains($url, 'anccplayer.cyou') || str_contains($url, 'youtube.anccplayer.cyou')) {
        return "https://anccplayer.cyou/";
    }
    return "https://animegojos.com/";
}

// 2. Media Proxy (highest priority for segments & ts chunks)
if ($action === 'media' || str_ends_with($path, '/media-proxy')) {
    $target_url = $_GET['url'] ?? '';
    if (!$target_url) {
        http_response_code(400);
        echo "Missing url";
        exit;
    }
    forward_stream($target_url, get_media_referer($target_url));
    exit;
}

// 3. Proxy Player
if ($action === 'player' || str_ends_with($path, '/proxy-player')) {
    $target_url = $_GET['url'] ?? '';
    if (!$target_url) {
        http_response_code(400);
        echo "Missing url";
        exit;
    }
    
    // Clean HLS player for nanoplayer.zip
    if (str_contains($target_url, 'nanoplayer.zip')) {
        preg_match('/(?:link|uid)=([^&]+)/', $target_url, $lm);
        $uid = $lm[1] ?? '';
        if ($uid) {
            header("Content-Type: text/html; charset=utf-8");
            echo <<<HTML
<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WatchMovie Player</title>
<script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.7/dist/hls.min.js"></script>
<script defer src="player-bridge.js?v=4.0"></script>
<style>
* { margin:0; padding:0; box-sizing:border-box; }
html, body { width:100%; height:100%; overflow:hidden; background:#000; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }
#video { width:100%; height:100%; object-fit:contain; background:#000; outline:none; }
.loading-box { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:#bdc9dd; font-size:14px; background:rgba(0,0,0,0.8); z-index:10; pointer-events:none; transition:opacity .3s; }
.loading-box.hidden { opacity:0; pointer-events:none; }
.spinner { width:36px; height:36px; border:3px solid rgba(255,255,255,0.2); border-top-color:#e50914; border-radius:50%; animation:spin .8s linear infinite; margin-right:12px; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
</head>
<body>
<div id="loading" class="loading-box"><div class="spinner"></div>กำลังเชื่อมต่อวิดีโอ Full HD...</div>
<video id="video" playsinline controls preload="auto"></video>
<script>
(function() {
    var video = document.getElementById('video');
    var loading = document.getElementById('loading');
    var streamUrl = 'proxy.php?action=nano&sub=play2.php&uid=' + encodeURIComponent('{$uid}');
    function hideLoading() { if (loading) loading.classList.add('hidden'); }
    if (Hls.isSupported()) {
        var hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        hls.loadSource(streamUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, function() { hideLoading(); video.play().catch(function(){}); });
        hls.on(Hls.Events.ERROR, function(e, data) { if (data.fatal) hideLoading(); });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = streamUrl;
        video.addEventListener('loadedmetadata', function() { hideLoading(); video.play().catch(function(){}); });
    }
})();
</script>
</body>
</html>
HTML;
            exit;
        }
    }
    
    // For other embeds, fetch and strip SAMEORIGIN
    forward_html_embed($target_url, get_upstream_referer($target_url));
    exit;
}

// 4. Nano HLS Stream Proxy
if ($action === 'nano' || (str_contains($path, '/nano-proxy/') && !str_ends_with($path, 'proxy.php'))) {
    $sub = $_GET['sub'] ?? '';
    if (!$sub && preg_match('#/nano-proxy/(.+)#', $path, $m)) {
        $sub = $m[1];
    }
    $uid = $_GET['uid'] ?? '';
    $target_url = "https://main.nanoplayer.zip/" . ltrim($sub, '/');
    if ($uid) {
        $target_url .= (str_contains($target_url, '?') ? '&' : '?') . "uid=" . urlencode($uid);
    }
    forward_stream($target_url, "https://nanoplayer.zip/");
    exit;
}

// 5. YouTube/Ancc HLS Stream Proxy
if ($action === 'yt' || (str_contains($path, '/yt-proxy/') && !str_ends_with($path, 'proxy.php'))) {
    $sub = $_GET['sub'] ?? '';
    if (!$sub && preg_match('#/yt-proxy/(.+)#', $path, $m)) {
        $sub = $m[1];
    }
    $uid = $_GET['uid'] ?? '';
    $target_url = "https://youtube.anccplayer.cyou/" . ltrim($sub, '/');
    if ($uid) {
        $target_url .= (str_contains($target_url, '?') ? '&' : '?') . "uid=" . urlencode($uid);
    }
    forward_stream($target_url, "https://anccplayer.cyou/");
    exit;
}

// Carry the player origin through child playlists, keys and segments. Shared CDNs
// reject a Referer inferred from their hostname (ANCC streams also use Nano CDNs).
function get_media_referer($url) {
    $refs = ['ancc' => 'https://anccplayer.cyou/', 'nano' => 'https://nanoplayer.zip/'];
    return $refs[$_GET['ref'] ?? ''] ?? get_upstream_referer($url);
}

function resolve_media_uri($base, $uri) {
    if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $uri)) return $uri;
    $parts = parse_url($base);
    if (str_starts_with($uri, '//')) return $parts['scheme'] . ':' . $uri;
    $origin = $parts['scheme'] . '://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');
    $base_path = $parts['path'] ?? '/';
    if (str_starts_with($uri, '?')) return $origin . $base_path . $uri;
    if ($uri === '' || str_starts_with($uri, '#')) {
        return $origin . $base_path . (isset($parts['query']) ? '?' . $parts['query'] : '') . $uri;
    }
    $relative = parse_url($uri);
    $path = $relative['path'] ?? '';
    if (!str_starts_with($path, '/')) $path = substr($base_path, 0, strrpos($base_path, '/') + 1) . $path;
    $segments = [];
    foreach (explode('/', $path) as $segment) {
        if ($segment === '..') { if (count($segments) > 1) array_pop($segments); }
        elseif ($segment !== '.') $segments[] = $segment;
    }
    return $origin . implode('/', $segments)
        . (isset($relative['query']) ? '?' . $relative['query'] : '')
        . (isset($relative['fragment']) ? '#' . $relative['fragment'] : '');
}

function rewrite_media_playlist($body, $url, $referer) {
    $app_base = rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? ''), '/\\');
    if ($app_base === '.' || $app_base === '/') $app_base = '';
    $ref = $referer === 'https://anccplayer.cyou/' ? 'ancc' : ($referer === 'https://nanoplayer.zip/' ? 'nano' : '');
    $endpoint = $app_base . '/proxy.php?action=media' . ($ref ? '&ref=' . $ref : '') . '&url=';
    $rewrite = function($uri) use ($url, $endpoint) {
        $resolved = resolve_media_uri($url, $uri);
        // Data URIs and DRM schemes must remain intact.
        return preg_match('#^https?://#i', $resolved) ? $endpoint . rawurlencode($resolved) : $uri;
    };
    $lines = preg_split('/\r?\n/', preg_replace('/^\xEF\xBB\xBF/', '', $body));
    foreach ($lines as &$line) {
        if (str_starts_with(ltrim($line), '#')) {
            $line = preg_replace_callback('/URI="([^"]+)"/', fn($m) => 'URI="' . $rewrite($m[1]) . '"', $line);
        } elseif (trim($line) !== '') {
            $line = $rewrite(trim($line));
        }
    }
    unset($line);
    return implode("\n", $lines);
}

function forward_stream($url, $referer) {
    global $user_agent;
    if (!in_array(strtolower(parse_url($url, PHP_URL_SCHEME) ?? ''), ['http', 'https'], true)) {
        http_response_code(400);
        echo 'Only HTTP media URLs are supported';
        return;
    }
    $is_head = $_SERVER['REQUEST_METHOD'] === 'HEAD';
    $upstream_headers = [];
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => $user_agent,
        CURLOPT_REFERER => $referer,
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_NOBODY => $is_head,
        CURLOPT_HEADERFUNCTION => function($ch, $line) use (&$upstream_headers) {
            if (preg_match('#^HTTP/#i', $line)) $upstream_headers = [];
            elseif (str_contains($line, ':')) {
                [$name, $value] = explode(':', $line, 2);
                $upstream_headers[strtolower(trim($name))] = trim($value);
            }
            return strlen($line);
        }
    ]);
    if (isset($_SERVER['HTTP_RANGE'])) curl_setopt($ch, CURLOPT_HTTPHEADER, ['Range: ' . $_SERVER['HTTP_RANGE']]);
    $response = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $content_type = curl_getinfo($ch, CURLINFO_CONTENT_TYPE) ?: 'application/octet-stream';
    $final_url = curl_getinfo($ch, CURLINFO_EFFECTIVE_URL) ?: $url;
    unset($ch);
    if ($response === false || !$http_code) {
        http_response_code(502);
        header('Content-Type: text/plain; charset=utf-8');
        if (!$is_head) echo 'เชื่อมต่อแหล่งวิดีโอไม่ได้ กรุณาลองใหม่หรือเปลี่ยนเซิร์ฟเวอร์';
        return;
    }
    http_response_code($http_code);
    $success = $http_code >= 200 && $http_code < 300;
    $is_m3u8 = $success && (str_contains(strtolower($content_type), 'mpegurl')
        || str_ends_with(strtolower(parse_url($final_url, PHP_URL_PATH) ?? ''), '.m3u8')
        || str_starts_with(ltrim($response, "\xEF\xBB\xBF\r\n\t "), '#EXTM3U'));
    if ($is_m3u8) {
        $content_type = 'application/vnd.apple.mpegurl';
        // This applies to every media request, including extensionless child playlists.
        if (!$is_head) $response = rewrite_media_playlist($response, $final_url, $referer);
    } elseif ($success && preg_match('#/(?:anime|hls)/.*\.html$#', parse_url($final_url, PHP_URL_PATH) ?? '')
        && !str_contains(strtolower($content_type), 'text/html')) {
        $content_type = 'video/mp2t';
    }
    header('Content-Type: ' . $content_type);
    foreach (['content-range', 'accept-ranges'] as $name) {
        if (isset($upstream_headers[$name])) header($name . ': ' . $upstream_headers[$name]);
    }
    if ($is_head) {
        if (isset($upstream_headers['content-length'])) header('Content-Length: ' . $upstream_headers['content-length']);
    } else {
        header('Content-Length: ' . strlen($response));
        echo $response;
    }
}

// 6. Subresource proxies for anccplayer assets (/source/*)
if ($action === 'source' || (str_contains($path, '/source/') && !str_ends_with($path, 'proxy.php'))) {
    $sub = $_GET['sub'] ?? '';
    if (!$sub && preg_match('#/source/(.+)#', $path, $m)) $sub = $m[1];
    if (basename($sub) === 'player-bridge.js' || str_contains($sub, 'player-bridge.js')) {
        header("Content-Type: application/javascript; charset=utf-8");
        if (file_exists(__DIR__ . '/player-bridge.js')) {
            readfile(__DIR__ . '/player-bridge.js');
            exit;
        }
    }
    $target_url = "https://anccplayer.cyou/source/" . ltrim($sub, '/');
    forward_stream($target_url, "https://anccplayer.cyou/");
    exit;
}

// 7. Subresource proxies for nanoplayer assets (/video/*)
if ($action === 'video' || (str_contains($path, '/video/') && !str_ends_with($path, 'proxy.php'))) {
    $sub = $_GET['sub'] ?? '';
    if (!$sub && preg_match('#/video/(.+)#', $path, $m)) $sub = $m[1];
    if (basename($sub) === 'player-bridge.js' || str_contains($sub, 'player-bridge.js')) {
        header("Content-Type: application/javascript; charset=utf-8");
        if (file_exists(__DIR__ . '/player-bridge.js')) {
            readfile(__DIR__ . '/player-bridge.js');
            exit;
        }
    }
    $target_url = "https://nanoplayer.zip/video/" . ltrim($sub, '/');
    forward_stream($target_url, "https://nanoplayer.zip/");
    exit;
}

function forward_html_embed($url, $referer) {
    global $user_agent;
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_USERAGENT, $user_agent);
    curl_setopt($ch, CURLOPT_REFERER, $referer);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    $html = curl_exec($ch);
    unset($ch);

    header("Content-Type: text/html; charset=utf-8");
    $app_base = rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? ''), '/\\');
    if ($app_base === '/' || $app_base === '\\') $app_base = '';
    $bridge_url = ($app_base ? $app_base : '') . "/player-bridge.js?v=4.0";
    $base_href = ($app_base ? $app_base : '') . (str_contains($url, 'nanoplayer.zip') ? "/video/" : "/source/");
    $inject = "<head><base href='{$base_href}'><script defer src='{$bridge_url}'></script><style>html,body{width:100%!important;height:100%!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#000!important;}#video,#video>div,#video iframe{position:absolute!important;top:0!important;left:0!important;width:100%!important;height:100%!important;border:none!important;background:#000!important;z-index:99!important;}#reserve1,#reserve2,#reserve3,#reserve4{display:none!important;}</style>";
    $html = str_replace("<head>", $inject, $html);
    echo $html;
}
