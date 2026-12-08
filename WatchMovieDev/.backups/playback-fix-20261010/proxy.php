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
    forward_stream($target_url, get_upstream_referer($target_url), false);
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
    forward_stream($target_url, "https://nanoplayer.zip/", true);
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
    forward_stream($target_url, "https://anccplayer.cyou/", true);
    exit;
}

function forward_stream($url, $referer, $rewrite_m3u8 = false) {
    global $user_agent;
    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    curl_setopt($ch, CURLOPT_USERAGENT, $user_agent);
    curl_setopt($ch, CURLOPT_REFERER, $referer);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_HEADER, false);

    if (isset($_SERVER['HTTP_RANGE'])) {
        curl_setopt($ch, CURLOPT_RANGE, str_replace('bytes=', '', $_SERVER['HTTP_RANGE']));
    }

    $response = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $content_type = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    curl_close($ch);

    http_response_code($http_code ?: 200);
    
    $is_m3u8 = str_contains($content_type, 'mpegurl') || str_contains($url, '.m3u8') || str_starts_with($response, '#EXTM3U');
    if ($is_m3u8 && $rewrite_m3u8) {
        header("Content-Type: application/vnd.apple.mpegurl");
        $lines = explode("\n", $response);
        $out = [];
        $app_base = rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? ''), '/\\');
        if ($app_base === '/' || $app_base === '\\') $app_base = '';
        $media_endpoint = ($app_base ? $app_base : '') . "/proxy.php?action=media&url=";

        $rewrite_uri = function($raw) use ($url, $media_endpoint) {
            $raw = trim($raw);
            if (!str_starts_with($raw, 'http://') && !str_starts_with($raw, 'https://')) {
                $base_dir = substr($url, 0, strrpos($url, '/') + 1);
                $raw = $base_dir . $raw;
            }
            return $media_endpoint . urlencode($raw);
        };

        foreach ($lines as $line) {
            $t = trim($line);
            if ($t !== '' && !str_starts_with($t, '#')) {
                $out[] = $rewrite_uri($t);
            } elseif (str_starts_with($t, '#') && str_contains($t, 'URI="')) {
                $out[] = preg_replace_callback('/URI="([^"]+)"/', function($m) use ($rewrite_uri) {
                    return 'URI="' . $rewrite_uri($m[1]) . '"';
                }, $line);
            } else {
                $out[] = $line;
            }
        }
        echo implode("\n", $out);
    } else {
        header("Content-Type: " . ($content_type ?: "video/mp2t"));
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
    forward_stream($target_url, "https://anccplayer.cyou/", false);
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
    forward_stream($target_url, "https://nanoplayer.zip/", false);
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
    curl_close($ch);

    header("Content-Type: text/html; charset=utf-8");
    $app_base = rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? ''), '/\\');
    if ($app_base === '/' || $app_base === '\\') $app_base = '';
    $bridge_url = ($app_base ? $app_base : '') . "/player-bridge.js?v=4.0";
    $base_href = ($app_base ? $app_base : '') . (str_contains($url, 'nanoplayer.zip') ? "/video/" : "/source/");
    $inject = "<head><base href='{$base_href}'><script defer src='{$bridge_url}'></script><style>html,body{width:100%!important;height:100%!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#000!important;}#video,#video>div,#video iframe{position:absolute!important;top:0!important;left:0!important;width:100%!important;height:100%!important;border:none!important;background:#000!important;z-index:99!important;}#reserve1,#reserve2,#reserve3,#reserve4{display:none!important;}</style>";
    $html = str_replace("<head>", $inject, $html);
    echo $html;
}
