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
import urllib.request
import urllib.parse
import http.server

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8089
SERVER_START_TIME = time.time()

# SSL context that allows secure fetching without cert verification failure
SSL_CTX = ssl._create_unverified_context()

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

ANIMEGOJO_REF = "https://animegojos.com/"
ANCC_REF = "https://anccplayer.cyou/"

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

        if parsed.path == "/proxy-player":
            self.handle_player_proxy(parsed)
            return

        if parsed.path.startswith("/nano-seg/"):
            subpath = self.path[len("/nano-seg/"):].lstrip("/")
            target_url = "https://" + subpath
            self.forward_proxy_request(target_url, referer=ANCC_REF, is_head=True)
            return

        if parsed.path.startswith("/nano-seg-http/"):
            subpath = self.path[len("/nano-seg-http/"):].lstrip("/")
            target_url = "http://" + subpath
            self.forward_proxy_request(target_url, referer=ANCC_REF, is_head=True)
            return

        if parsed.path.startswith("/source/"):
            target_url = "https://anccplayer.cyou" + self.path
            self.forward_proxy_request(target_url, referer=ANCC_REF, is_head=True)
            return

        if parsed.path.startswith("/yt-proxy/"):
            subpath = self.path[len("/yt-proxy/"):]
            target_url = "https://youtube.anccplayer.cyou/" + subpath
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_m3u8=True, is_head=True)
            return

        super().do_HEAD()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        # 0. Real API health & ping endpoints for monitoring
        if parsed.path in ("/api/ping", "/api/health"):
            uptime_sec = round(time.time() - SERVER_START_TIME, 2)
            data = {
                "status": "online",
                "service": "WatchMovie Custom Streaming Engine",
                "version": "2.4.0",
                "port": PORT,
                "uptime_seconds": uptime_sec,
                "proxy_active": True,
                "hls_transcoder": True,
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

        # 1. Main player proxy endpoint: /proxy-player?url=...
        if parsed.path == "/proxy-player":
            self.handle_player_proxy(parsed)
            return

        # 2. HLS video segment proxy for https:// targets (/nano-seg/host/path)
        if parsed.path.startswith("/nano-seg/"):
            subpath = self.path[len("/nano-seg/"):].lstrip("/")
            target_url = "https://" + subpath
            self.forward_proxy_request(target_url, referer=ANCC_REF)
            return

        # 3. HLS video segment proxy for http:// targets (/nano-seg-http/host/path)
        if parsed.path.startswith("/nano-seg-http/"):
            subpath = self.path[len("/nano-seg-http/"):].lstrip("/")
            target_url = "http://" + subpath
            self.forward_proxy_request(target_url, referer=ANCC_REF)
            return

        # 4. Universal media proxy endpoint: /media-proxy?url=...
        if parsed.path == "/media-proxy":
            query = urllib.parse.parse_qs(parsed.query)
            target_url = query.get("url", [None])[0]
            if target_url:
                self.forward_proxy_request(target_url, referer=ANCC_REF)
                return

        # 5. Subresource proxies for anccplayer assets (/source/*)
        if parsed.path.startswith("/source/"):
            target_url = "https://anccplayer.cyou" + self.path
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_html=True)
            return

        # 6. Stream proxies for youtube.anccplayer.cyou (/yt-proxy/*)
        if parsed.path.startswith("/yt-proxy/"):
            subpath = self.path[len("/yt-proxy/"):]
            target_url = "https://youtube.anccplayer.cyou/" + subpath
            self.forward_proxy_request(target_url, referer=ANCC_REF, rewrite_m3u8=True)
            return

        # 7. Standard static file serving (index.html, style.css, app.js, data.js, etc.)
        super().do_GET()

    def handle_player_proxy(self, parsed):
        query = urllib.parse.parse_qs(parsed.query)
        target_url = query.get("url", [None])[0]
        if not target_url:
            self.send_error(400, "Missing target url")
            return

        # Clean target URL
        if target_url.startswith("//"):
            target_url = "https:" + target_url

        self.forward_proxy_request(target_url, referer=ANIMEGOJO_REF, rewrite_html=True)

    def forward_proxy_request(self, target_url, referer=ANIMEGOJO_REF, rewrite_html=False, rewrite_m3u8=False, is_head=False):
        try:
            req_headers = {
                "User-Agent": USER_AGENT,
                "Referer": referer,
                "Accept": "*/*"
            }

            # Forward client Range header (essential for HLS video player buffer & seeking)
            client_range = self.headers.get("Range")
            if client_range:
                req_headers["Range"] = client_range

            req = urllib.request.Request(target_url, headers=req_headers)
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=20) as upstream:
                status_code = getattr(upstream, "status", 200)
                content_type = upstream.headers.get("Content-Type", "application/octet-stream")
                content_range = upstream.headers.get("Content-Range")
                content_len = upstream.headers.get("Content-Length")

                # Detect video segment files
                if target_url.endswith(".html") and ("/anime/" in target_url or "/nano-seg/" in self.path):
                    content_type = "video/mp2t"
                elif target_url.endswith(".ts"):
                    content_type = "video/mp2t"
                elif target_url.endswith(".m3u8") or "mpegurl" in content_type.lower():
                    content_type = "application/vnd.apple.mpegurl"

                content = b""
                if not is_head:
                    content = upstream.read()

                # Determine if this is an HLS playlist (m3u8)
                is_playlist = (
                    rewrite_m3u8 or 
                    "mpegurl" in content_type.lower() or 
                    target_url.endswith(".m3u8") or 
                    content.startswith(b"#EXTM3U")
                )

                if is_playlist and not is_head:
                    # 1. Rewrite internal YouTube proxy URLs
                    content = content.replace(b"https://youtube.anccplayer.cyou/", b"/yt-proxy/")
                    content = content.replace(b"http://youtube.anccplayer.cyou/", b"/yt-proxy/")
                    content = content.replace(b"//youtube.anccplayer.cyou/", b"/yt-proxy/")

                    # 2. Transparently rewrite all external HLS segments to local proxy
                    content = re.sub(
                        rb'https://([a-zA-Z0-9_\-\.]+\.[a-zA-Z]{2,})(/[^ \r\n\t"\'<>]*)',
                        rb'/nano-seg/\1\2',
                        content
                    )
                    content = re.sub(
                        rb'http://([a-zA-Z0-9_\-\.]+\.[a-zA-Z]{2,})(/[^ \r\n\t"\'<>]*)',
                        rb'/nano-seg-http/\1\2',
                        content
                    )

                # Perform HTML / JS DOM rewrites
                elif ("html" in content_type.lower() or "javascript" in content_type.lower() or rewrite_html) and not is_head:
                    head_injection = (
                        b"<head><base href='/source/'>"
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

                    content = content.replace(b"https://anccplayer.cyou/source/", b"/source/")
                    content = content.replace(b"http://anccplayer.cyou/source/", b"/source/")
                    content = content.replace(b"//anccplayer.cyou/source/", b"/source/")
                    content = content.replace(b"https://youtube.anccplayer.cyou/", b"/yt-proxy/")
                    content = content.replace(b"http://youtube.anccplayer.cyou/", b"/yt-proxy/")
                    content = content.replace(b"//youtube.anccplayer.cyou/", b"/yt-proxy/")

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
                if not is_playlist and content_len and not rewrite_html:
                    self.send_header("Content-Length", content_len)
                else:
                    self.send_header("Content-Length", str(len(content)))

                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")
                self.send_header("Access-Control-Allow-Headers", "*")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
                # Intentionally omit X-Frame-Options and Content-Security-Policy to permit iframe embedding
                self.end_headers()

                if not is_head:
                    self.wfile.write(content)

        except urllib.error.HTTPError as e:
            self.send_response(e.code)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            err_html = f"""<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Stream Error</title>
<style>body{{background:#0f0f15;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}}
.box{{background:rgba(255,255,255,0.05);padding:24px;border-radius:12px;border:1px solid #ff4500;text-align:center;max-width:480px;}}
a{{color:#ff7700;text-decoration:none;font-weight:bold;display:inline-block;margin-top:12px;padding:8px 16px;background:rgba(255,69,0,0.2);border-radius:6px;}}
</style>
</head>
<body>
<div class="box">
    <h3>ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ต้นทาง ({e.code})</h3>
    <p>เซิร์ฟเวอร์สตรีมภายนอกอาจกำลังปรับปรุง กรุณาใช้ตัวเลือกเปิดในหน้าต่างแยก</p>
    <a href="{target_url}" target="_blank">เปิดดูบนหน้าต่างใหม่</a>
</div>
</body>
</html>"""
            self.wfile.write(err_html.encode("utf-8"))
        except Exception as e:
            self.send_response(500)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(f"Proxy internal error: {e}".encode("utf-8"))

def run():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    server_address = ("", PORT)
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
