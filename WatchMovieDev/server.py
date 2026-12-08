#!/usr/bin/env python3
"""
WatchMovie Custom Streaming Server & Reverse Proxy
Developed by wasurat
Eliminates "anccplayer.cyou refused to connect" (X-Frame-Options SAMEORIGIN / Referer blocks)
and CORS / 403 Forbidden blocks on HLS stream segments (nanoproxy*.world / youtube.anccplayer.cyou).
"""

import sys
import os
import re
import ssl
import time
import json
import html
import urllib.request
import urllib.parse
import http.server
from source_resolvers import resolve_ruka_playlist

PORT = int(sys.argv[1]) if __name__ == "__main__" and len(sys.argv) > 1 else 8080
SERVER_START_TIME = time.time()

# SSL context that allows secure fetching without cert verification failure
SSL_CTX = ssl._create_unverified_context()

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

ANIMEGOJO_REF = "https://animegojos.com/"
ANCC_REF = "https://anccplayer.cyou/"

def get_referer_for_url(target_url):
    """Return appropriate Referer header for upstream target domains."""
    if "meeplayer.com" in target_url or "meeplayerv" in target_url:
        return "https://finplayer.meeplayer.com/"
    if "24playerhd.com" in target_url:
        return "https://main.24playerhd.com/"
    if "nanoplayer.zip" in target_url or "nanoproxy" in target_url:
        return "https://nanoplayer.zip/"
    elif "anifume.com" in target_url or "rukoluo.com" in target_url:
        return "https://anifume.com/"
    elif "hubserieshds.com" in target_url:
        return "https://hubserieshds.com/"
    elif "torbo007.com" in target_url or "goseries4k.com" in target_url or "ok-nah.com" in target_url:
        return "https://goseries4k.com/"
    elif "anccplayer.cyou" in target_url:
        return ANCC_REF
    return ANCC_REF

def fetch_source_page(url, referer="https://anifume.com/", post=None):
    headers = {"User-Agent": USER_AGENT, "Referer": referer, "X-Requested-With": "XMLHttpRequest"}
    body = urllib.parse.urlencode(post).encode() if post is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=headers), context=SSL_CTX, timeout=20) as response:
        return response.read().decode("utf-8")


def resolve_anifume_media(episode, quality="720"):
    if not re.fullmatch(r"https://anifume\.com/[0-9]+/[A-Za-z0-9_-]+", episode):
        raise ValueError("Invalid episode URL")
    page = fetch_source_page(episode + "?wm_refresh=" + str(int(time.time())))
    ajax = re.search(r'function mainv\s*\([\s\S]*?url:\s*"([^"\r\n]+)"', page)
    if not ajax or not re.fullmatch(r"/[A-Za-z0-9]+\?u=[A-Za-z0-9%/+_=.-]+", ajax[1]):
        raise RuntimeError("Episode player not found")
    fragment = fetch_source_page("https://anifume.com" + ajax[1], episode)
    match = re.search(r'<iframe[^>]+src="([^"]+)"', fragment)
    player = html.unescape(match[1]) if match else ""
    if not player.startswith("https://anifume.com/player/"):
        raise RuntimeError("Episode player unavailable")
    body = fetch_source_page(player)
    sources = re.findall(r'"file"\s*:\s*"([^"]+)"\s*,\s*"label"\s*:\s*"([^"]+)"', body)
    valid = [(html.unescape(url), label) for url, label in sources
             if urllib.parse.urlsplit(html.unescape(url)).scheme == "https"
             and re.fullmatch(r"a\d+\.rukoluo\.com", urllib.parse.urlsplit(html.unescape(url)).hostname or "")
             and urllib.parse.urlsplit(html.unescape(url)).path.endswith(".mp4")]
    if not valid:
        raise RuntimeError("Video source unavailable")
    return next((url for url, label in valid if label == quality + "p"), valid[0][0])


def parse_seriesday_stream(body):
    match = re.search(r'https://main\.24playerhd\.com/[^"\x27]*?[?&]id=([0-9a-f]{24})(?:&|["\x27])', body)
    if not match:
        raise RuntimeError("SeriesDAY video source unavailable")
    uid = match[1]
    return f"https://main.24playerhd.com/newplaylist/{uid}/{uid}.m3u8"


def resolve_seriesday_media(episode, language):
    if not re.fullmatch(r"(?:[1-9]|1[0-6])", str(episode)):
        raise ValueError("Invalid episode")
    page = f"https://www.seriedayz.com/twenty-five-twenty-one-ep-{episode}/"
    body = fetch_source_page("https://www.seriedayz.com/api/get.php", page,
                             {"action":"halim_ajax_player", "nonce":"", "episode":episode, "postid":"15528",
                              "server":"1", "lang":"Sound Track" if language == "sub" else "Thai", "title":""})
    return parse_seriesday_stream(body)


def normalize_mee_media_url(url):
    parts = urllib.parse.urlsplit(url)
    match = re.fullmatch(r"/filesr2/([0-9a-f]{32,40})/(\d{3,4}|audio)/([a-z0-9_]+)", parts.path)
    if parts.hostname in ("meeplayer.com", "finplayer.meeplayer.com") and match:
        return f"https://cdn.meeplayerv2.com/files/{match[1]}/{match[2]}/{match[3]}.m3u8"
    return url


def resolve_local_media_file(media_id, manifest_path=None):
    if not isinstance(media_id, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", media_id):
        raise ValueError("Invalid local media ID")
    base_dir = os.path.dirname(os.path.abspath(__file__))
    manifest_file = manifest_path or os.path.join(base_dir, "assets", "metadata", "local-media.json")
    with open(manifest_file, encoding="utf-8") as stream:
        manifest = json.load(stream)
    entry = (manifest.get("files") or {}).get(media_id)
    if not isinstance(entry, dict):
        raise ValueError("Unknown local media ID")
    candidates = []
    if entry.get("path"):
        candidates.append(entry["path"])
    if entry.get("fallbackPath"):
        candidates.append(os.path.join(base_dir, entry["fallbackPath"]))
    for candidate in candidates:
        if candidate and os.path.isfile(candidate):
            return candidate, entry.get("mimeType") or "video/mp4"
    raise FileNotFoundError(f"Local media file not found on disk: {media_id}")


def parse_byte_range(range_header, file_size):
    if file_size <= 0:
        return 200, 0, -1
    if not range_header or not str(range_header).startswith("bytes="):
        return 200, 0, file_size - 1
    spec = str(range_header)[6:].split(",")[0].strip()
    if "-" not in spec:
        raise ValueError("Malformed Range header")
    start_str, end_str = spec.split("-", 1)
    start_str, end_str = start_str.strip(), end_str.strip()
    if start_str == "":
        if not end_str.isdigit():
            raise ValueError("Invalid suffix range")
        suffix = int(end_str)
        if suffix <= 0:
            raise ValueError("Empty suffix range")
        start = max(0, file_size - suffix)
        end = file_size - 1
    else:
        if not start_str.isdigit():
            raise ValueError("Invalid range start")
        start = int(start_str)
        end = int(end_str) if end_str.isdigit() else file_size - 1
        if end_str and not end_str.isdigit():
            raise ValueError("Invalid range end")
    if start >= file_size:
        raise ValueError("Range start exceeds file size")
    end = min(end, file_size - 1)
    if start > end:
        raise ValueError("Range start exceeds range end")
    return 206, start, end


def unwrap_ts_image(body):
    offset = 0
    if body[:4] == b"RIFF" and body[8:12] == b"WEBP":
        offset = int.from_bytes(body[4:8], "little") + 8
    elif body[:8] == b"\x89PNG\r\n\x1a\n":
        position = 8
        while position + 12 <= len(body) and position < 65536:
            length = int.from_bytes(body[position:position+4], "big")
            end = position + 12 + length
            if end > len(body) or end > 65536:
                return body
            if body[position+4:position+8] == b"IEND" and length == 0:
                offset = end
                break
            position = end
    if 12 <= offset <= 65536 and offset + 376 < len(body) and all(body[offset + n * 188] == 0x47 for n in range(3)):
        return body[offset:]
    return body


class WatchMovieProxyHandler(http.server.SimpleHTTPRequestHandler):
    """
    Serves static assets while proxying third-party player streams
    and video segments with appropriate Referer headers, Range support,
    and stripped anti-embed / CORS barriers.
    """

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_HEAD(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path.startswith("/WatchMovieDev"):
            self.base_prefix = "/WatchMovieDev"
            path = path[len("/WatchMovieDev"):] or "/"
        else:
            self.base_prefix = ""

        qs = urllib.parse.parse_qs(parsed.query)
        if path in ("/api/ping", "/api/health") or (path == "/proxy.php" and qs.get("action", [""])[0] in ("health", "ping")):
            uptime_sec = round(time.time() - SERVER_START_TIME, 2)
            data = {
                "status": "online",
                "service": "WatchMovie Custom Streaming Engine",
                "version": "4.0.0",
                "port": PORT,
                "uptime_seconds": uptime_sec,
                "proxy_active": True,
                "hls_playlist_proxy": True,
                "timestamp": int(time.time() * 1000)
            }
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.end_headers()
            return

        if path.endswith("/proxy.php") and qs.get("action", [""])[0] in ("anifume", "seriesday", "mee", "animeruka", "local"):
            self.handle_native_source(qs, is_head=True)
            return

        local_match = re.fullmatch(r"/assets/local-media/([a-z0-9]+(?:-[a-z0-9]+)*)\.mp4", path)
        if local_match:
            self.serve_local_media(local_match.group(1), is_head=True)
            return

        if path == "/proxy.php" or path.endswith("/proxy.php"):
            action = qs.get("action", [""])[0]
            if action == "player":
                self.handle_player_proxy(parsed, is_head=True)
                return
            elif action == "media":
                target = qs.get("url", [None])[0]
                if not target:
                    self.send_error(400, "Missing target url")
                    return
                self.forward_proxy_request(target, referer=get_media_referer(target, parsed.query), is_head=True)
                return

        if path == "/proxy-player":
            self.handle_player_proxy(parsed, is_head=True)
            return

        if path == "/media-proxy":
            target = urllib.parse.parse_qs(parsed.query).get("url", [None])[0]
            if not target:
                self.send_error(400, "Missing target url")
                return
            self.forward_proxy_request(target, referer=get_media_referer(target, parsed.query), is_head=True)
            return

        if path.startswith("/nano-seg/"):
            subpath = path[len("/nano-seg/"):].lstrip("/")
            target_url = "https://" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=get_referer_for_url(target_url), is_head=True)
            return

        if path.startswith("/nano-seg-http/"):
            subpath = path[len("/nano-seg-http/"):].lstrip("/")
            target_url = "http://" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=get_referer_for_url(target_url), is_head=True)
            return

        if path.startswith("/source/"):
            target_url = "https://anccplayer.cyou" + path
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_html=True, is_head=True)
            return

        if path.startswith("/yt-proxy/"):
            subpath = path[len("/yt-proxy/"):]
            target_url = "https://youtube.anccplayer.cyou/" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_m3u8=True, is_head=True)
            return

        if path.startswith("/nano-proxy/"):
            subpath = path[len("/nano-proxy/"):]
            target_url = "https://main.nanoplayer.zip/" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer="https://nanoplayer.zip/", rewrite_m3u8=True, is_head=True)
            return

        if path.startswith("/video/"):
            target_url = "https://nanoplayer.zip" + path
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer="https://nanoplayer.zip/", rewrite_html=True, is_head=True)
            return

        if self.path.startswith("/WatchMovieDev"):
            self.path = (path + ("?" + parsed.query if parsed.query else ""))
        super().do_HEAD()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path.startswith("/WatchMovieDev"):
            self.base_prefix = "/WatchMovieDev"
            path = path[len("/WatchMovieDev"):] or "/"
        else:
            self.base_prefix = ""

        qs = urllib.parse.parse_qs(parsed.query)
        # 0. Real API health & ping endpoints for monitoring
        if path in ("/api/ping", "/api/health") or (path == "/proxy.php" and qs.get("action", [""])[0] in ("health", "ping")):
            uptime_sec = round(time.time() - SERVER_START_TIME, 2)
            data = {
                "status": "online",
                "service": "WatchMovie Custom Streaming Engine",
                "version": "4.0.0",
                "port": PORT,
                "uptime_seconds": uptime_sec,
                "proxy_active": True,
                "hls_playlist_proxy": True,
                "timestamp": int(time.time() * 1000)
            }
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.end_headers()
            self.wfile.write(body)
            return

        if path.endswith("/proxy.php") and qs.get("action", [""])[0] in ("anifume", "seriesday", "mee", "animeruka", "local"):
            self.handle_native_source(qs, is_head=False)
            return

        local_match = re.fullmatch(r"/assets/local-media/([a-z0-9]+(?:-[a-z0-9]+)*)\.mp4", path)
        if local_match:
            self.serve_local_media(local_match.group(1), is_head=False)
            return

        if path == "/proxy.php" or path.endswith("/proxy.php"):
            action = qs.get("action", [""])[0]
            if action == "player":
                self.handle_player_proxy(parsed)
                return
            elif action == "media":
                target_url = qs.get("url", [None])[0]
                if target_url:
                    self.forward_proxy_request(target_url, referer=get_media_referer(target_url, parsed.query))
                    return
            elif action == "nano":
                sub = qs.get("sub", [""])[0]
                uid = qs.get("uid", [""])[0]
                target_url = f"https://main.nanoplayer.zip/{sub.lstrip('/')}"
                if uid:
                    target_url += f"?uid={urllib.parse.quote(uid)}"
                self.forward_proxy_request(target_url, referer="https://nanoplayer.zip/", rewrite_m3u8=True)
                return
            elif action == "yt":
                sub = qs.get("sub", [""])[0]
                uid = qs.get("uid", [""])[0]
                target_url = f"https://youtube.anccplayer.cyou/{sub.lstrip('/')}"
                if uid:
                    target_url += f"?uid={urllib.parse.quote(uid)}"
                self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_m3u8=True)
                return

        # 1. Main player proxy endpoint: /proxy-player?url=...
        if path == "/proxy-player":
            self.handle_player_proxy(parsed)
            return

        # 2. HLS video segment proxy for https:// targets (/nano-seg/host/path)
        if path.startswith("/nano-seg/"):
            subpath = path[len("/nano-seg/"):].lstrip("/")
            target_url = "https://" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=get_referer_for_url(target_url))
            return

        # 3. HLS video segment proxy for http:// targets (/nano-seg-http/host/path)
        if path.startswith("/nano-seg-http/"):
            subpath = path[len("/nano-seg-http/"):].lstrip("/")
            target_url = "http://" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=get_referer_for_url(target_url))
            return

        # 4. Universal media proxy endpoint: /media-proxy?url=...
        if path == "/media-proxy":
            query = urllib.parse.parse_qs(parsed.query)
            target_url = query.get("url", [None])[0]
            if target_url:
                self.forward_proxy_request(target_url, referer=get_media_referer(target_url, parsed.query))
                return

        # 5. Subresource proxies for anccplayer assets (/source/*)
        if path.startswith("/source/"):
            target_url = "https://anccplayer.cyou" + path
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_html=True)
            return

        # 6. Stream proxies for youtube.anccplayer.cyou (/yt-proxy/*)
        if path.startswith("/yt-proxy/"):
            subpath = path[len("/yt-proxy/"):]
            target_url = "https://youtube.anccplayer.cyou/" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_m3u8=True)
            return

        # 7. Stream proxies for main.nanoplayer.zip (/nano-proxy/*)
        if path.startswith("/nano-proxy/"):
            subpath = path[len("/nano-proxy/"):]
            target_url = "https://main.nanoplayer.zip/" + subpath
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer="https://nanoplayer.zip/", rewrite_m3u8=True)
            return

        # 8. Subresource proxies for nanoplayer assets (/video/*)
        if path.startswith("/video/"):
            target_url = "https://nanoplayer.zip" + path
            if parsed.query:
                target_url += "?" + parsed.query
            self.forward_proxy_request(target_url, referer="https://nanoplayer.zip/", rewrite_html=True)
            return

        # 9. Standard static file serving (index.html, style.css, app.js, data.js, etc.)
        if self.path.startswith("/WatchMovieDev"):
            self.path = (path + ("?" + parsed.query if parsed.query else ""))
        super().do_GET()

    def serve_clean_hls_player(self, uid, is_head=False):
        prefix = getattr(self, "base_prefix", "")
        stream_url = f"{prefix}/nano-proxy/play2.php?uid={urllib.parse.quote(uid)}"
        bridge_url = f"{prefix}/player-bridge.js?v=4.0"
        html_content = f"""<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WatchMovie Player</title>
<script src="https://cdn.jsdelivr.net/npm/hls.js@1.5.7/dist/hls.min.js"></script>
<script defer src="{bridge_url}"></script>
<style>
* {{ margin:0; padding:0; box-sizing:border-box; }}
html, body {{ width:100%; height:100%; overflow:hidden; background:#000; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }}
#video {{ width:100%; height:100%; object-fit:contain; background:#000; outline:none; }}
.loading-box {{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:#bdc9dd; font-size:14px; background:rgba(0,0,0,0.8); z-index:10; pointer-events:none; transition:opacity .3s; }}
.loading-box.hidden {{ opacity:0; pointer-events:none; }}
.spinner {{ width:36px; height:36px; border:3px solid rgba(255,255,255,0.2); border-top-color:#e50914; border-radius:50%; animation:spin .8s linear infinite; margin-right:12px; }}
@keyframes spin {{ to {{ transform:rotate(360deg); }} }}
</style>
</head>
<body>
<div id="loading" class="loading-box"><div class="spinner"></div>กำลังเชื่อมต่อวิดีโอ Full HD...</div>
<video id="video" playsinline controls preload="auto"></video>
<script>
(function() {{
    var video = document.getElementById('video');
    var loading = document.getElementById('loading');
    var streamUrl = '{stream_url}';
    
    function hideLoading() {{
        if (loading) loading.classList.add('hidden');
    }}
    
    video.addEventListener('playing', hideLoading);
    video.addEventListener('canplay', hideLoading);
    video.addEventListener('loadedmetadata', hideLoading);
    
    if (window.Hls && Hls.isSupported()) {{
        var hls = new Hls({{
            enableWorker: true,
            lowLatencyMode: false,
            backBufferLength: 90
        }});
        hls.loadSource(streamUrl);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, function() {{
            video.play().catch(function() {{}});
        }});
        hls.on(Hls.Events.ERROR, function(e, data) {{
            if (data.fatal) {{
                switch(data.type) {{
                    case Hls.ErrorTypes.NETWORK_ERROR:
                        hls.startLoad();
                        break;
                    case Hls.ErrorTypes.MEDIA_ERROR:
                        hls.recoverMediaError();
                        break;
                    default:
                        hls.destroy();
                        break;
                }}
            }}
        }});
    }} else if (video.canPlayType('application/vnd.apple.mpegurl')) {{
        video.src = streamUrl;
        video.play().catch(function() {{}});
    }}
}})();
</script>
</body>
</html>"""
        body = html_content.encode('utf-8')
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.end_headers()
        if not is_head:
            self.wfile.write(body)

    def handle_player_proxy(self, parsed, is_head=False):
        query = urllib.parse.parse_qs(parsed.query)
        target_url = query.get("url", [None])[0]
        if not target_url:
            self.send_error(400, "Missing target url")
            return

        # Clean target URL
        if target_url.startswith("//"):
            target_url = "https:" + target_url

        # Direct clean HLS embed for nanoplayer.zip URLs (eliminates all X-Frame-Options & e404 blocks)
        if "nanoplayer.zip" in target_url:
            link_m = re.search(r'(?:link|uid)=([^&]+)', target_url)
            uid = link_m.group(1) if link_m else ""
            if uid:
                self.serve_clean_hls_player(uid, is_head=is_head)
                return

        ref = get_referer_for_url(target_url)
        self.forward_proxy_request(target_url, referer=ref, rewrite_html=True, is_head=is_head)

    def serve_local_media(self, media_id, is_head=False):
        try:
            file_path, mime_type = resolve_local_media_file(media_id)
            file_size = os.path.getsize(file_path)
        except ValueError:
            self.send_error(400, "Invalid local media ID")
            return
        except FileNotFoundError:
            self.send_error(404, "Local media file not found")
            return

        try:
            status_code, start, end = parse_byte_range(self.headers.get("Range"), file_size)
        except ValueError:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{file_size}")
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        length = max(0, end - start + 1)
        self.send_response(status_code)
        self.send_header("Content-Type", mime_type)
        self.send_header("Accept-Ranges", "bytes")
        if status_code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.send_header("Content-Length", str(length))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "public, max-age=3600")
        self.send_header("X-WatchMovie-Engine", "DirectRangeStream/2.0")
        self.end_headers()

        if is_head or length == 0:
            return

        chunk_size = 512 * 1024
        try:
            with open(file_path, "rb") as stream:
                stream.seek(start)
                remaining = length
                while remaining > 0:
                    data = stream.read(min(chunk_size, remaining))
                    if not data:
                        break
                    self.wfile.write(data)
                    remaining -= len(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def handle_native_source(self, qs, is_head=False):
        try:
            if qs["action"][0] == "local":
                self.serve_local_media(qs.get("id", [""])[0], is_head=is_head)
                return
            if qs["action"][0] == "mee":
                uid = qs.get("uid", [""])[0]
                file = os.path.join(os.path.dirname(__file__), "assets", "metadata", "harry-potter-playlists.json")
                with open(file, encoding="utf-8") as stream:
                    masters = json.load(stream)
                if not re.fullmatch(r"[0-9a-f]{32,40}", uid) or uid not in masters:
                    raise ValueError("Invalid stream ID")
                body = rewrite_playlist(masters[uid].encode(), f"https://meeplayer.com/hlsr2/{uid}/master",
                                        base_prefix=getattr(self, "base_prefix", ""), referer="https://finplayer.meeplayer.com/")
                self.send_response(200)
                self.send_header("Content-Type", "application/vnd.apple.mpegurl")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                if not is_head:
                    self.wfile.write(body)
            elif qs["action"][0] == "animeruka":
                playlist, upstream, referer = resolve_ruka_playlist(qs.get("episode", [""])[0], qs.get("server", ["1"])[0], fetch_source_page)
                body = rewrite_playlist(playlist.encode(), upstream, base_prefix=getattr(self, "base_prefix", ""), referer=referer)
                self.send_response(200)
                self.send_header("Content-Type", "application/vnd.apple.mpegurl")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                if not is_head: self.wfile.write(body)
            elif qs["action"][0] == "anifume":
                media = resolve_anifume_media(qs.get("episode", [""])[0], "360" if qs.get("quality", [""])[0] == "360" else "720")
                self.forward_proxy_request(media, referer="https://anifume.com/", is_head=is_head)
            else:
                media = resolve_seriesday_media(qs.get("episode", [""])[0], qs.get("lang", ["thai"])[0])
                self.forward_proxy_request(media, referer="https://main.24playerhd.com/", is_head=is_head)
        except ValueError:
            self.send_error(400, "Invalid episode")
        except Exception:
            self.send_error(502, "Video source unavailable; please try again later")

    def forward_proxy_request(self, target_url, referer=ANIMEGOJO_REF, rewrite_html=False, rewrite_m3u8=False, is_head=False):
        if urllib.parse.urlparse(target_url).scheme not in ("http", "https"):
            self.send_error(400, "Only HTTP media URLs are supported")
            return
        try:
            if referer == "https://finplayer.meeplayer.com/":
                target_url = normalize_mee_media_url(target_url)
            req_headers = {
                "User-Agent": USER_AGENT,
                "Referer": referer,
                "Accept": "*/*"
            }

            # Forward client Range header (essential for HLS video player buffer & seeking)
            image_segment = referer == "https://main.24playerhd.com/" and urllib.parse.urlsplit(target_url).path.endswith(".webp")
            mee_segment = referer == "https://finplayer.meeplayer.com/" and urllib.parse.urlsplit(target_url).path.endswith(".jpg")
            mami_segment = referer == "https://animemami.xyz/" and urllib.parse.urlsplit(target_url).path.endswith((".webp", ".jpg"))
            image_segment = image_segment or mee_segment or mami_segment
            if mee_segment:
                target_url += ("&" if "?" in target_url else "?") + "wm_refresh=" + str(time.time_ns())
            if image_segment:
                req_headers["Cache-Control"] = "no-cache, no-transform"
            client_range = self.headers.get("Range")
            if client_range and not image_segment:
                req_headers["Range"] = client_range

            req = urllib.request.Request(target_url, headers=req_headers, method="HEAD" if is_head else "GET")
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=20) as upstream:
                status_code = getattr(upstream, "status", 200)
                content_type = upstream.headers.get("Content-Type", "application/octet-stream")
                content_range = upstream.headers.get("Content-Range")
                content_len = upstream.headers.get("Content-Length")

                # Detect video segment files
                if target_url.endswith(".html") and ("/anime/" in target_url or "/nano-seg/" in self.path or "/hls/" in target_url):
                    content_type = "video/mp2t"
                elif target_url.endswith(".ts"):
                    content_type = "video/mp2t"
                elif target_url.endswith(".m3u8") or "mpegurl" in content_type.lower():
                    content_type = "application/vnd.apple.mpegurl"

                # Keep large media responses streaming rather than holding a movie in RAM.
                is_text = any(t in content_type.lower() for t in ("html", "javascript", "mpegurl", "text/")) or urllib.parse.urlparse(target_url).path.endswith(".m3u8")
                content = upstream.read() if (is_text or image_segment) and not is_head else b""
                if image_segment and not is_head:
                    decoded = unwrap_ts_image(content)
                    if decoded != content or (mami_segment and len(decoded) > 376 and all(decoded[n * 188] == 0x47 for n in range(3))):
                        content, content_type, content_range = decoded, "video/mp2t", None
                    is_text = True

                # Determine if this is an HLS playlist (m3u8)
                is_playlist = (
                    "mpegurl" in content_type.lower() or 
                    urllib.parse.urlparse(target_url).path.endswith(".m3u8") or 
                    content.startswith(b"#EXTM3U")
                )

                prefix = getattr(self, "base_prefix", "")
                if is_playlist and not is_head:
                    content = rewrite_playlist(content, upstream.geturl(), base_prefix=prefix, referer=referer)
                    content_type = "application/vnd.apple.mpegurl"

                # Perform HTML / JS DOM rewrites
                elif ("html" in content_type.lower() or "javascript" in content_type.lower() ) and not is_head:
                    base_tag = f"<base href='{prefix}/video/'>".encode() if "nanoplayer.zip" in target_url else f"<base href='{prefix}/source/'>".encode()
                    head_injection = (
                        b"<head>" + base_tag + f"<script defer src='{prefix}/player-bridge.js?v=4.0'></script>".encode() +
                        b"<style>"
                        b"html, body { width: 100% !important; height: 100% !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; background: #000 !important; }"
                        b"#video, #video > div, #video iframe { position: absolute !important; top: 0 !important; left: 0 !important; width: 100% !important; height: 100% !important; padding-bottom: 0 !important; margin: 0 !important; border: none !important; background: #000 !important; z-index: 99 !important; }"
                        b"#reserve1, #reserve2, #reserve3, #reserve4, [onclick*='reserve'] { display: none !important; visibility: hidden !important; }"
                        b"div:has(> #reserve1), div:has(> #reserve3) { display: none !important; }"
                        b"</style>"
                        b"<script>"
                        b"window.addEventListener('unhandledrejection',function(e){if(e&&e.reason&&(String(e.reason.message||e.reason).includes('connection')||String(e.reason.message||e.reason).includes('Receiving end')))e.preventDefault();});"
                        b"window.addEventListener('error',function(e){if(e&&(String(e.message||e).includes('connection')||String(e.message||e).includes('Receiving end')))return true;});"
                        b"</script>"
                    )
                    if b"<head>" in content:
                        content = content.replace(b"<head>", head_injection, 1)

                    content = content.replace(b"https://anccplayer.cyou/source/", f"{prefix}/source/".encode())
                    content = content.replace(b"http://anccplayer.cyou/source/", f"{prefix}/source/".encode())
                    content = content.replace(b"//anccplayer.cyou/source/", f"{prefix}/source/".encode())
                    content = content.replace(b"https://youtube.anccplayer.cyou/", f"{prefix}/yt-proxy/".encode())
                    content = content.replace(b"http://youtube.anccplayer.cyou/", f"{prefix}/yt-proxy/".encode())
                    content = content.replace(b"//youtube.anccplayer.cyou/", f"{prefix}/yt-proxy/".encode())
                    content = content.replace(b"https://main.nanoplayer.zip/", f"{prefix}/nano-proxy/".encode())
                    content = content.replace(b"http://main.nanoplayer.zip/", f"{prefix}/nano-proxy/".encode())
                    content = content.replace(b"//main.nanoplayer.zip/", f"{prefix}/nano-proxy/".encode())
                    content = content.replace(b"https://nanoplayer.zip/video/", f"{prefix}/video/".encode())
                    content = content.replace(b"http://nanoplayer.zip/video/", f"{prefix}/video/".encode())
                    content = content.replace(b"//nanoplayer.zip/video/", f"{prefix}/video/".encode())

                    # Deobfuscate and patch sv2.php script for nanoplayer.zip
                    m_obf = re.search(rb'var (_[0-9a-f]+)=\[([0-9, ]+)\]', content)
                    if m_obf:
                        try:
                            nums = [int(x.strip()) for x in m_obf.group(2).decode('ascii').split(',')]
                            decoded = ''.join(chr(x - 13) for x in nums)
                            decoded = decoded.replace("isValid=new RegExp", "isValid=true; var _noop=new RegExp")
                            decoded = decoded.replace("https://main.nanoplayer.zip/", "/nano-proxy/")
                            content = content.replace(m_obf.group(0), b"var " + m_obf.group(1) + b"=[];" + decoded.encode('utf-8'))
                        except Exception:
                            pass

                    # Eliminate player2.php 56.25% padding squish and backup buttons
                    content = content.replace(b"padding-bottom:56.25%;", b"padding-bottom:0;width:100%;height:100%;")
                    content = content.replace(b'<body style="margin:0;height:0;">', b'<body style="margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000;">')
                    content = re.sub(rb'<div style="margin-top:10px;text-align:center;">\s*<span id="reserve1".*?</div>', b'', content, flags=re.DOTALL)

                    # Prevent videojs('my-video') exception on pages where my-video isn't mounted yet
                    content = content.replace(b"videojs('my-video')", b"(document.getElementById('my-video')&&videojs('my-video'))")

                    # In playerproxy2.php, patch the isValid referer check so JWPlayer always initializes
                    if b"isValid" in content:
                        content = content.replace(b"var isValid = new RegExp", b"var isValid = true; var _noop = new RegExp")

                self.send_response(status_code)
                self.send_header("Content-Type", content_type)
                if content_range:
                    self.send_header("Content-Range", content_range)
                if is_head and content_len:
                    self.send_header("Content-Length", content_len)
                elif is_text:
                    self.send_header("Content-Length", str(len(content)))
                elif content_len:
                    self.send_header("Content-Length", content_len)

                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")
                self.send_header("Access-Control-Allow-Headers", "*")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
                # Intentionally omit X-Frame-Options and Content-Security-Policy to permit iframe embedding
                self.end_headers()

                if not is_head:
                    if is_text:
                        self.wfile.write(content)
                    else:
                        while True:
                            chunk = upstream.read(256 * 1024)
                            if not chunk:
                                break
                            self.wfile.write(chunk)

        except (BrokenPipeError, ConnectionResetError):
            pass  # Viewers can cancel a request by seeking or changing episodes.
        except urllib.error.HTTPError as e:
            self.send_player_error(e.code, "เซิร์ฟเวอร์ต้นทางไม่สามารถให้บริการวิดีโอนี้ได้", is_head)
        except Exception:
            self.send_player_error(502, "เชื่อมต่อแหล่งวิดีโอไม่ได้ กรุณาลองใหม่หรือเปลี่ยนเซิร์ฟเวอร์", is_head)

    def send_player_error(self, status, message, is_head=False):
        session = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("_wm_session", [""])[0]
        payload = json.dumps({"channel": "watchmovie-player", "session": session, "type": "STATUS", "status": "error", "message": message}, ensure_ascii=True).replace("<", "\\u003c")
        body = ("<!doctype html><html lang='th'><meta charset='utf-8'>"
                "<style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#080d16;color:#bdc9dd;font:14px sans-serif;text-align:center}p{max-width:420px;padding:24px;line-height:1.8}</style>"
                f"<p>{html.escape(message)}</p><script>parent.postMessage({payload},location.origin)</script></html>").encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not is_head:
            self.wfile.write(body)


def get_media_referer(target_url, query):
    refs = {"ancc": ANCC_REF, "nano": "https://nanoplayer.zip/", "24player": "https://main.24playerhd.com/", "mee": "https://finplayer.meeplayer.com/", "mami": "https://animemami.xyz/"}
    ref = urllib.parse.parse_qs(query).get("ref", [""])[0]
    return refs.get(ref, get_referer_for_url(target_url))


def rewrite_playlist(content, upstream_url, base_prefix="", referer=""):
    """Resolve segments, child playlists, encryption keys and maps against the final upstream URL."""
    def local_url(uri):
        resolved = urllib.parse.urljoin(upstream_url, uri)
        if urllib.parse.urlparse(resolved).scheme not in ("http", "https"):
            return uri
        ref = {ANCC_REF: "ancc", "https://nanoplayer.zip/": "nano", "https://main.24playerhd.com/": "24player", "https://finplayer.meeplayer.com/": "mee", "https://animemami.xyz/": "mami"}.get(referer, "")
        endpoint = f"{base_prefix}/media-proxy?" + (f"ref={ref}&" if ref else "")
        return endpoint + "url=" + urllib.parse.quote(resolved, safe="")
    lines = []
    for line in content.decode("utf-8").splitlines():
        if line.startswith("#"):
            line = re.sub(r'URI="([^"]+)"', lambda m: 'URI="' + local_url(m.group(1)) + '"', line)
        elif line.strip():
            line = local_url(line.strip())
        lines.append(line)
    return ("\n".join(lines) + "\n").encode("utf-8")


def run():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    server_address = ("127.0.0.1", PORT)
    httpd = http.server.ThreadingHTTPServer(server_address, WatchMovieProxyHandler)
    print(f"==================================================")
    print(f" WatchMovie Streaming Server & Proxy Active")
    print(f" Developed by wasurat")
    print(f" URL: http://localhost:{PORT}/")
    print(f" Proxy: http://localhost:{PORT}/proxy-player?url=")
    print(f" NanoSeg Proxy: http://localhost:{PORT}/nano-seg/")
    print(f"==================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        httpd.server_close()

if __name__ == "__main__":
    run()
