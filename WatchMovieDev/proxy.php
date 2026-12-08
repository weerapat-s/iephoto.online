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
    if (str_contains($url, "meeplayer.com") || str_contains($url, "meeplayerv")) return "https://finplayer.meeplayer.com/";
    if (str_contains($url, "24playerhd.com")) return "https://main.24playerhd.com/";
    if (str_contains($url, 'nanoplayer.zip') || str_contains($url, 'nanoproxy') || str_contains($url, 'sv7b')) {
        return "https://nanoplayer.zip/";
    }
    if (str_contains($url, 'anccplayer.cyou') || str_contains($url, 'youtube.anccplayer.cyou')) {
        return "https://anccplayer.cyou/";
    }
    return "https://animegojos.com/";
}

// Refresh expiring Anifume URLs when the viewer starts an episode.
function fetch_source_page($url, $referer = 'https://anifume.com/', $post = null) {
    global $user_agent;
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => $user_agent, CURLOPT_REFERER => $referer,
        CURLOPT_HTTPHEADER => ['X-Requested-With: XMLHttpRequest'],
        CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 20]);
    if ($post !== null) {
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($post));
    }
    $body = curl_exec($ch);
    $status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    unset($ch);
    if ($body === false || $status < 200 || $status >= 300) throw new RuntimeException('Source unavailable');
    return $body;
}

function resolve_anifume_media($episode, $quality = '720') {
    if (!preg_match('#^https://anifume\.com/[0-9]+/[A-Za-z0-9_-]+$#', $episode)) {
        throw new InvalidArgumentException('Invalid episode URL');
    }
    // Avoid receiving an old page containing an expired signed player URL.
    $page = fetch_source_page($episode . '?wm_refresh=' . time());
    if (!preg_match('/function mainv\s*\([\s\S]*?url:\s*"([^"\r\n]+)"/', $page, $ajax)) {
        throw new RuntimeException('Episode player not found');
    }
    if (!preg_match('#^/[A-Za-z0-9]+\?u=[A-Za-z0-9%/+_=.-]+$#', $ajax[1])) {
        throw new RuntimeException('Invalid player request');
    }
    $fragment = fetch_source_page('https://anifume.com' . $ajax[1], $episode);
    if (!preg_match('/<iframe[^>]+src="([^"]+)"/i', $fragment, $iframe)) {
        throw new RuntimeException('Episode player unavailable');
    }
    $player = html_entity_decode($iframe[1], ENT_QUOTES);
    if (!str_starts_with($player, 'https://anifume.com/player/')) throw new RuntimeException('Invalid player origin');
    $body = fetch_source_page($player);
    preg_match_all('/"file"\s*:\s*"([^"]+)"\s*,\s*"label"\s*:\s*"([^"]+)"/', $body, $sources, PREG_SET_ORDER);
    $fallback = '';
    foreach ($sources as $source) {
        $url = html_entity_decode($source[1], ENT_QUOTES);
        $parts = parse_url($url);
        if (($parts['scheme'] ?? '') !== 'https' || !preg_match('/^a\d+\.rukoluo\.com$/', $parts['host'] ?? '')
            || !str_ends_with($parts['path'] ?? '', '.mp4')) continue;
        if (!$fallback) $fallback = $url;
        if ($source[2] === $quality . 'p') return $url;
    }
    if ($fallback) return $fallback;
    throw new RuntimeException('Video source unavailable');
}

function parse_seriesday_stream($body) {
    if (!preg_match('#https://main\.24playerhd\.com/[^"\x27]*?[?&]id=([0-9a-f]{24})(?:&|["\x27])#', $body, $match)) {
        throw new RuntimeException('SeriesDAY video source unavailable');
    }
    $id = $match[1];
    return "https://main.24playerhd.com/newplaylist/$id/$id.m3u8";
}

function resolve_seriesday_media($episode, $language) {
    if (!preg_match('/^(?:[1-9]|1[0-6])$/', (string)$episode)) throw new InvalidArgumentException('Invalid episode');
    $language = $language === 'sub' ? 'Sound Track' : 'Thai';
    $page = "https://www.seriedayz.com/twenty-five-twenty-one-ep-$episode/";
    $body = fetch_source_page('https://www.seriedayz.com/api/get.php', $page,
        ['action' => 'halim_ajax_player', 'nonce' => '', 'episode' => $episode,
            'postid' => '15528', 'server' => '1', 'lang' => $language, 'title' => '']);
    return parse_seriesday_stream($body);
}

// Resolve only public AnimeRuka episodes and the inspected AnimeMami playlist format.
function resolve_ruka_playlist($episode, $number = '1') {
    if (!preg_match('#^https://animeruka\.com/ep/[a-z0-9-]+/$#', $episode)
        || !preg_match('/^[1-3]$/', (string)$number)) throw new InvalidArgumentException('Invalid AnimeRuka episode or server');
    $page = fetch_source_page($episode, 'https://animeruka.com/');
    preg_match_all('/<li\b[^>]*>/i', $page, $tags);
    $endpoint = '';
    foreach ($tags[0] as $tag) {
        preg_match_all('/([a-z-]+)=["\x27]([^"\x27]*)["\x27]/i', $tag, $matches, PREG_SET_ORDER);
        $attrs = [];
        foreach ($matches as $match) $attrs[$match[1]] = $match[2];
        if (($attrs['data-nume'] ?? '') !== (string)$number || !in_array('dooplay_player_option', explode(' ', $attrs['class'] ?? ''), true)) continue;
        if (!ctype_digit($attrs['data-post'] ?? '') || !in_array($attrs['data-type'] ?? '', ['tv','movie'], true)) break;
        $endpoint = 'https://animeruka.com/wp-json/dooplayer/v2/' . $attrs['data-post'] . '/' . $attrs['data-type'] . '/' . $number;
        if (preg_match('/"player_v"\s*:\s*"([a-z0-9]+)"/', $page, $version)) $endpoint .= '?v=' . $version[1];
        break;
    }
    if (!$endpoint) throw new RuntimeException('AnimeRuka player option unavailable');
    $response = json_decode(fetch_source_page($endpoint, $episode), true);
    $player = $response['embed_url'] ?? '';
    if (!preg_match('#^https://animemami\.xyz/v/[A-Za-z0-9]+$#', $player)) throw new RuntimeException('Unsupported AnimeRuka player');
    $body = fetch_source_page($player, $episode);
    if (!preg_match('/\bdata-page=["\x27](.*?)["\x27]/s', $body, $match)) throw new RuntimeException('Player metadata unavailable');
    $page_data = json_decode(html_entity_decode($match[1], ENT_QUOTES | ENT_HTML5), true);
    $media = $page_data['props']['video']['url'] ?? '';
    $parts = parse_url($media);
    if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass']) || isset($parts['port'])
        || !preg_match('/^cdn[0-9]+\.maimeorder\.com$/', $parts['host'] ?? '')
        || !str_starts_with($parts['path'] ?? '', '/hls/') || !str_ends_with($parts['path'] ?? '', '.txt')) throw new RuntimeException('Unsupported player media origin');
    $payload = json_decode(fetch_source_page($media, 'https://animemami.xyz/'), true);
    $playlist = base64_decode($payload['p'] ?? '', true);
    if ($playlist === false || !str_starts_with($playlist, '#EXTM3U') || strlen($playlist) > 2*1024*1024) throw new RuntimeException('Invalid HLS playlist');
    return [$playlist, $media, 'https://animemami.xyz/'];
}

if ($action === 'animeruka') {
    try {
        [$playlist, $upstream, $referer] = resolve_ruka_playlist($_GET['episode'] ?? '', $_GET['server'] ?? '1');
        $body = rewrite_media_playlist($playlist, $upstream, $referer);
        header('Content-Type: application/vnd.apple.mpegurl');
        header('Content-Length: ' . strlen($body));
        if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') echo $body;
    } catch (InvalidArgumentException $error) {
        http_response_code(400); echo 'Invalid episode';
    } catch (RuntimeException $error) {
        http_response_code(502); echo 'ต้นทางของตอนนี้ไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง';
    }
    exit;
}

if ($action === 'local') {
    $id = $_GET['id'] ?? '';
    $manifestFile = __DIR__ . '/assets/metadata/local-media.json';
    $manifest = is_file($manifestFile) ? json_decode(file_get_contents($manifestFile), true) : null;
    $entry = $manifest['files'][$id] ?? null;
    if (!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $id) || !is_array($entry)) {
        http_response_code(400);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'รหัสไฟล์วิดีโอในเครื่องไม่ถูกต้อง';
        exit;
    }
    $candidates = [];
    if (!empty($entry['fallbackPath'])) $candidates[] = __DIR__ . '/' . ltrim($entry['fallbackPath'], '/');
    if (!empty($entry['serverPath'])) $candidates[] = __DIR__ . '/' . ltrim($entry['serverPath'], '/');
    if (!empty($entry['path'])) {
        $candidates[] = __DIR__ . '/assets/local-media/' . basename($entry['path']);
        $candidates[] = $entry['path'];
    }
    $filePath = null;
    foreach ($candidates as $cand) {
        if ($cand && @is_file($cand)) { $filePath = $cand; break; }
    }
    if ($filePath === null) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'ไม่พบไฟล์วิดีโอในเครื่อง กรุณาตรวจสอบโฟลเดอร์หนังที่ดาวน์โหลด';
        exit;
    }
    $size = filesize($filePath);
    $mime = $entry['mimeType'] ?? 'video/mp4';
    $start = 0;
    $end = max(0, $size - 1);
    $status = 200;
    $rangeHeader = $_SERVER['HTTP_RANGE'] ?? '';
    if (strpos($rangeHeader, 'bytes=') === 0 && $size > 0) {
        $spec = trim(explode(',', substr($rangeHeader, 6))[0]);
        $parts = explode('-', $spec, 2);
        if (count($parts) === 2) {
            if ($parts[0] === '' && ctype_digit($parts[1])) {
                $suffix = (int)$parts[1];
                $start = max(0, $size - $suffix);
                $end = $size - 1;
                $status = 206;
            } elseif (ctype_digit($parts[0])) {
                $start = (int)$parts[0];
                $end = ($parts[1] !== '' && ctype_digit($parts[1])) ? min($size - 1, (int)$parts[1]) : ($size - 1);
                if ($start >= $size || $start > $end) {
                    http_response_code(416);
                    header("Content-Range: bytes */$size");
                    header('Accept-Ranges: bytes');
                    exit;
                }
                $status = 206;
            }
        }
    }
    $length = max(0, $end - $start + 1);
    http_response_code($status);
    header("Content-Type: $mime");
    header('Accept-Ranges: bytes');
    if ($status === 206) {
        header("Content-Range: bytes $start-$end/$size");
    }
    header("Content-Length: $length");
    header('Cache-Control: public, max-age=3600');
    header('X-WatchMovie-Engine: DirectRangeStream/2.0');
    if ($_SERVER['REQUEST_METHOD'] !== 'HEAD' && $length > 0) {
        @set_time_limit(0);
        while (ob_get_level() > 0) {
            @ob_end_clean();
        }
        $fp = fopen($filePath, 'rb');
        if ($fp) {
            fseek($fp, $start);
            $remaining = $length;
            while ($remaining > 0 && !feof($fp)) {
                $chunk = fread($fp, min(524288, $remaining));
                if ($chunk === false || $chunk === '') break;
                echo $chunk;
                $remaining -= strlen($chunk);
                flush();
            }
            fclose($fp);
        }
    }
    exit;
}

if ($action === 'mee') {
    $uid = $_GET['uid'] ?? '';
    $file = __DIR__ . '/assets/metadata/harry-potter-playlists.json';
    $masters = is_file($file) ? json_decode(file_get_contents($file), true) : null;
    if (!preg_match('/^[0-9a-f]{32,40}$/', $uid) || !is_array($masters) || !isset($masters[$uid])) {
        http_response_code(is_array($masters) ? 400 : 503);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'ไม่พบข้อมูลสตรีม กรุณาอัปโหลดไฟล์ข้อมูลตัวเล่นให้ครบ';
        exit;
    }
    $body = rewrite_media_playlist($masters[$uid], "https://meeplayer.com/hlsr2/$uid/master", 'https://finplayer.meeplayer.com/');
    header('Content-Type: application/vnd.apple.mpegurl');
    header('Content-Length: ' . strlen($body));
    if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') echo $body;
    exit;
}

if ($action === 'seriesday') {
    try {
        $media = resolve_seriesday_media($_GET['episode'] ?? '', $_GET['lang'] ?? 'thai');
        forward_stream($media, 'https://main.24playerhd.com/');
    } catch (InvalidArgumentException $error) {
        http_response_code(400);
        echo 'Invalid episode';
    } catch (RuntimeException $error) {
        http_response_code(502);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'ต้นทางของตอนนี้ไม่พร้อมใช้งาน กรุณาลองใหม่ภายหลัง';
    }
    exit;
}

function forward_video_file($url, $referer) {
    global $user_agent;
    $head = $_SERVER['REQUEST_METHOD'] === 'HEAD';
    $status = 502;
    $headers = [];
    $response_started = false;
    $ch = curl_init($url);
    curl_setopt_array($ch, [CURLOPT_FOLLOWLOCATION => true, CURLOPT_USERAGENT => $user_agent,
        CURLOPT_REFERER => $referer, CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
        CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 0,
        CURLOPT_LOW_SPEED_LIMIT => 1024, CURLOPT_LOW_SPEED_TIME => 30, CURLOPT_NOBODY => $head,
        CURLOPT_HEADERFUNCTION => function($handle, $line) use (&$status, &$headers, &$response_started) {
            if (preg_match('#^HTTP/\S+\s+(\d+)#', $line, $match)) { $status = (int)$match[1]; $headers = []; }
            elseif (str_contains($line, ':')) {
                [$name, $value] = explode(':', $line, 2);
                $headers[strtolower(trim($name))] = trim($value);
            } elseif (trim($line) === '' && ($status < 300 || $status >= 400)) {
                http_response_code($status);
                foreach (['content-type', 'content-length', 'content-range', 'accept-ranges'] as $name) {
                    if (isset($headers[$name])) header($name . ': ' . $headers[$name]);
                }
                if (!isset($headers['accept-ranges'])) header('Accept-Ranges: bytes');
                header('X-Accel-Buffering: no');
                $response_started = true;
            }
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION => function($handle, $chunk) {
            if (connection_aborted()) return 0;
            echo $chunk;
            flush();
            return strlen($chunk);
        }]);
    if (isset($_SERVER['HTTP_RANGE'])) curl_setopt($ch, CURLOPT_HTTPHEADER, ['Range: ' . $_SERVER['HTTP_RANGE']]);
    $ok = curl_exec($ch);
    unset($ch);
    if ($ok === false && !$response_started && !headers_sent()) {
        http_response_code(502);
        header('Content-Type: text/plain; charset=utf-8');
        if (!$head) echo 'เชื่อมต่อไฟล์วิดีโอไม่ได้ กรุณาลองใหม่';
    }
}

if ($action === 'anifume') {
    try {
        $media = resolve_anifume_media($_GET['episode'] ?? '', ($_GET['quality'] ?? '') === '360' ? '360' : '720');
        forward_video_file($media, 'https://anifume.com/');
    } catch (InvalidArgumentException $error) {
        http_response_code(400);
        echo 'Invalid episode URL';
    } catch (RuntimeException $error) {
        http_response_code(502);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'แหล่งวิดีโอไม่พร้อมใช้งาน กรุณาโหลดใหม่';
    }
    exit;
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
    $refs = ['ancc' => 'https://anccplayer.cyou/', 'nano' => 'https://nanoplayer.zip/', '24player' => 'https://main.24playerhd.com/', 'mee' => 'https://finplayer.meeplayer.com/', 'mami' => 'https://animemami.xyz/'];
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
    $ref = ['https://anccplayer.cyou/' => 'ancc', 'https://nanoplayer.zip/' => 'nano', 'https://main.24playerhd.com/' => '24player', 'https://finplayer.meeplayer.com/' => 'mee', 'https://animemami.xyz/' => 'mami'][$referer] ?? '';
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

function normalize_mee_media_url($url) {
    $parts = parse_url($url);
    if (in_array($parts['host'] ?? '', ['meeplayer.com', 'finplayer.meeplayer.com'], true)
        && preg_match('#^/filesr2/([0-9a-f]{32,40})/(\d{3,4}|audio)/([a-z0-9_]+)$#', $parts['path'] ?? '', $match)) {
        return "https://cdn.meeplayerv2.com/files/$match[1]/$match[2]/$match[3].m3u8";
    }
    return $url;
}

function unwrap_ts_image($body) {
    $size = strlen($body);
    if ($size < 12) return $body;
    $offset = 0;
    if (substr($body, 0, 4) === 'RIFF' && substr($body, 8, 4) === 'WEBP') {
        $offset = unpack('V', substr($body, 4, 4))[1] + 8;
    } elseif (substr($body, 0, 8) === "\x89PNG\r\n\x1a\n") {
        $position = 8;
        while ($position + 12 <= $size && $position < 65536) {
            $length = unpack('N', substr($body, $position, 4))[1];
            $end = $position + 12 + $length;
            if ($end > $size || $end > 65536) return $body;
            if (substr($body, $position + 4, 4) === 'IEND' && $length === 0) { $offset = $end; break; }
            $position = $end;
        }
    }
    if ($offset < 12 || $offset > 65536 || $offset + 376 >= $size) return $body;
    if ($body[$offset] !== "\x47" || $body[$offset + 188] !== "\x47" || $body[$offset + 376] !== "\x47") return $body;
    return substr($body, $offset);
}

function forward_stream($url, $referer) {
    global $user_agent;
    if (!in_array(strtolower(parse_url($url, PHP_URL_SCHEME) ?? ''), ['http', 'https'], true)) {
        http_response_code(400);
        echo 'Only HTTP media URLs are supported';
        return;
    }
    if ($referer === 'https://finplayer.meeplayer.com/') $url = normalize_mee_media_url($url);
    $is_head = $_SERVER['REQUEST_METHOD'] === 'HEAD';
    $image_segment = $referer === 'https://main.24playerhd.com/'
        && str_ends_with(strtolower(parse_url($url, PHP_URL_PATH) ?? ''), '.webp');
    $mee_segment = $referer === 'https://finplayer.meeplayer.com/'
        && str_ends_with(strtolower(parse_url($url, PHP_URL_PATH) ?? ''), '.jpg');
    $mami_segment = $referer === 'https://animemami.xyz/' && preg_match('/\.(webp|jpg)$/', strtolower(parse_url($url, PHP_URL_PATH) ?? ''));
    $image_segment = $image_segment || $mee_segment || $mami_segment;
    if ($mee_segment) {
        // Get the original polyglot asset before an image optimizer drops its video payload.
        $url .= (str_contains($url, '?') ? '&' : '?') . 'wm_refresh=' . sprintf('%.6f', microtime(true));
    }
    $upstream_headers = [];
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_USERAGENT => $user_agent,
        CURLOPT_REFERER => $referer,
        CURLOPT_HTTP_VERSION => CURL_HTTP_VERSION_1_1,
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
    $request_headers = $image_segment ? ['Cache-Control: no-cache, no-transform'] : [];
    if (!$image_segment && isset($_SERVER['HTTP_RANGE'])) $request_headers[] = 'Range: ' . $_SERVER['HTTP_RANGE'];
    if ($request_headers) curl_setopt($ch, CURLOPT_HTTPHEADER, $request_headers);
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
    if ($success && $image_segment && !$is_head) {
        $decoded = unwrap_ts_image($response);
        if ($decoded !== $response || ($mami_segment && strlen($decoded) > 376 && ord($decoded[0]) === 0x47 && ord($decoded[188]) === 0x47 && ord($decoded[376]) === 0x47)) {
            $response = $decoded;
            $content_type = 'video/mp2t';
            unset($upstream_headers['content-range']);
        }
    }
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
