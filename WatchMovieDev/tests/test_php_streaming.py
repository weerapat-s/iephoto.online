"""Exercise the hosted PHP route against a deterministic upstream, without real CDNs."""
import json
import shutil
import socket
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class PlaylistUpstream(BaseHTTPRequestHandler):
    requests = []

    def do_HEAD(self):
        self.do_GET(head=True)

    def do_GET(self, head=False):
        type(self).requests.append((self.path, self.headers.get('Referer')))
        path = urllib.parse.urlsplit(self.path).path
        if path == '/redirect.php':
            self.send_response(302)
            self.send_header('Location', '/show/master.php')
            self.end_headers()
            return
        if path == '/show/master.php':
            body = b'#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\nchild.php\n'
            mime = 'application/x-mpegurl'
        elif path == '/show/child.php':
            body = (b'#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="../key.bin?token=x"\n'
                    b'#EXT-X-MAP:URI="/init.mp4"\n#EXT-X-KEY:URI="data:text/plain;base64,AAAA"\n'
                    b'#EXT-X-MEDIA:URI="//cdn.example/audio.m3u8"\n'
                    b'#EXT-X-PART:URI="?part=1"\n#EXTINF:10,\n../anime/segment.html\n')
            # Some extensionless playlists are served without a playlist MIME type.
            mime = 'application/octet-stream'
        elif path == '/file/hls9/video.webp':
            image = b'RIFF' + (34).to_bytes(4, 'little') + b'WEBP' + b'\0' * 30
            body, mime = image + (b'G' + b'\0' * 187) * 3, 'image/webp'
        elif path == '/files/video.jpg':
            image = b'\x89PNG\r\n\x1a\n' + b'\0\0\0\0IENDcrc1'
            body, mime = image + (b'G' + b'\0' * 187) * 3, 'image/png'
        else:
            body, mime = b'0123456789', 'text/plain'
        partial = self.headers.get('Range') == 'bytes=2-5'
        if partial:
            body = body[2:6]
        self.send_response(206 if partial else 200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Accept-Ranges', 'bytes')
        if partial:
            self.send_header('Content-Range', 'bytes 2-5/10')
        self.end_headers()
        if not head:
            self.wfile.write(body)

    def log_message(self, *_):
        pass


class PHPStreamingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        php = shutil.which('php')
        if not php:
            raise unittest.SkipTest('PHP runtime is unavailable')
        modules = subprocess.run([php, '-m'], capture_output=True, text=True, check=True).stdout
        if 'curl' not in modules.splitlines():
            raise unittest.SkipTest('PHP cURL extension is unavailable')
        cls.upstream = ThreadingHTTPServer(('127.0.0.1', 0), PlaylistUpstream)
        threading.Thread(target=cls.upstream.serve_forever, daemon=True).start()
        cls.temp = tempfile.TemporaryDirectory()
        Path(cls.temp.name, 'WatchMovieDev').symlink_to(ROOT, target_is_directory=True)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        cls.base = f'http://127.0.0.1:{port}'
        cls.target = f'http://127.0.0.1:{cls.upstream.server_port}'
        cls.process = subprocess.Popen(
            [php, '-S', f'127.0.0.1:{port}', '-t', cls.temp.name],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                with urllib.request.urlopen(cls.base + '/WatchMovieDev/proxy.php?action=health', timeout=1) as r:
                    json.load(r)
                break
            except (OSError, ValueError):
                time.sleep(.05)
        else:
            cls.tearDownClass()
            raise RuntimeError('PHP server did not start')

    @classmethod
    def tearDownClass(cls):
        cls.process.terminate()
        cls.process.wait(timeout=5)
        cls.upstream.shutdown()
        cls.upstream.server_close()
        cls.temp.cleanup()

    def media_url(self, path, ref='ancc'):
        return self.base + '/WatchMovieDev/proxy.php?action=media&ref=' + ref + '&url=' + urllib.parse.quote(self.target + path, safe='')

    def test_nested_playlist_redirect_and_player_referer(self):
        with urllib.request.urlopen(self.media_url('/redirect.php')) as response:
            master = response.read().decode()
            self.assertTrue(master.startswith('#EXTM3U\n'))
        child = next(line for line in master.splitlines() if line and not line.startswith('#'))
        self.assertTrue(child.startswith('/WatchMovieDev/proxy.php?action=media&ref=ancc&url='))
        self.assertIn(urllib.parse.quote(self.target + '/show/child.php', safe=''), child)
        with urllib.request.urlopen(self.base + child) as response:
            body = response.read().decode()
            self.assertEqual(response.headers['Content-Type'], 'application/vnd.apple.mpegurl')
            self.assertEqual(int(response.headers['Content-Length']), len(body.encode()))
        for target in ['/key.bin?token=x', '/init.mp4', '/anime/segment.html', '/show/child.php?part=1']:
            self.assertIn(urllib.parse.quote(self.target + target, safe=''), body)
        self.assertIn('data:text/plain;base64,AAAA', body)
        self.assertIn(urllib.parse.quote('http://cdn.example/audio.m3u8', safe=''), body)
        segment = next(line for line in body.splitlines() if line and not line.startswith('#'))
        with urllib.request.urlopen(self.base + segment) as response:
            self.assertEqual(response.read(), b'0123456789')
            self.assertEqual(response.headers['Content-Type'], 'video/mp2t')
        self.assertEqual(PlaylistUpstream.requests[-1], ('/anime/segment.html', 'https://anccplayer.cyou/'))


    def test_new_player_referers_survive_child_playlists(self):
        for ref, origin in [('mee', 'https://finplayer.meeplayer.com/'), ('24player', 'https://main.24playerhd.com/')]:
            with urllib.request.urlopen(self.media_url('/show/master.php', ref)) as response:
                body = response.read().decode()
            child = next(line for line in body.splitlines() if line and not line.startswith('#'))
            self.assertIn('ref=' + ref, child)
            with urllib.request.urlopen(self.base + child) as response:
                response.read()
            self.assertEqual(PlaylistUpstream.requests[-1], ('/show/child.php', origin))

    def test_webp_segment_returns_decoded_video_bytes_and_length(self):
        request = urllib.request.Request(self.media_url('/file/hls9/video.webp', '24player'), headers={'Range':'bytes=2-5'})
        with urllib.request.urlopen(request) as response:
            body = response.read()
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers['Content-Type'], 'video/mp2t')
            self.assertEqual(body, (b'G' + b'\0' * 187) * 3)
            self.assertEqual(response.headers['Content-Length'], str(len(body)))
            self.assertIsNone(response.headers['Content-Range'])

    def test_mee_media_refreshes_optimized_images_and_returns_video(self):
        with urllib.request.urlopen(self.media_url('/files/video.jpg', 'mee')) as response:
            body = response.read()
            self.assertEqual(response.headers['Content-Type'], 'video/mp2t')
            self.assertEqual(body, (b'G' + b'\0' * 187) * 3)
            self.assertEqual(response.headers['Content-Length'], str(len(body)))
        self.assertIn('wm_refresh=', PlaylistUpstream.requests[-1][0])
        self.assertEqual(PlaylistUpstream.requests[-1][1], 'https://finplayer.meeplayer.com/')

    def test_mee_master_is_local_and_supports_head_without_network(self):
        masters = json.loads((ROOT / 'assets/metadata/harry-potter-playlists.json').read_text())
        uid = next(iter(masters))
        url = self.base + '/WatchMovieDev/proxy.php?action=mee&uid=' + uid
        before = len(PlaylistUpstream.requests)
        with urllib.request.urlopen(url) as response:
            body = response.read()
            self.assertTrue(body.startswith(b'#EXTM3U'))
            self.assertIn(b'/WatchMovieDev/proxy.php?action=media&ref=mee', body)
            self.assertEqual(response.headers['Content-Length'], str(len(body)))
        with urllib.request.urlopen(urllib.request.Request(url, method='HEAD')) as response:
            self.assertEqual(response.read(), b'')
            self.assertEqual(response.headers['Content-Length'], str(len(body)))
        self.assertEqual(len(PlaylistUpstream.requests), before)

    def test_range_and_head(self):
        url = self.media_url('/anime/segment.html')
        for method in ['GET', 'HEAD']:
            with urllib.request.urlopen(urllib.request.Request(url, method=method, headers={'Range': 'bytes=2-5'})) as response:
                self.assertEqual(response.status, 206)
                self.assertEqual(response.headers['Content-Range'], 'bytes 2-5/10')
                self.assertEqual(response.headers['Content-Length'], '4')
                self.assertEqual(response.read(), b'2345' if method == 'GET' else b'')

    def test_transport_failure_and_invalid_scheme(self):
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            unavailable = f'http://127.0.0.1:{sock.getsockname()[1]}/'
        endpoint = self.base + '/WatchMovieDev/proxy.php?action=media&url='
        for target, status in [(unavailable, 502), ('file:///etc/passwd', 400)]:
            with self.assertRaises(urllib.error.HTTPError) as error:
                urllib.request.urlopen(endpoint + urllib.parse.quote(target, safe=''))
            self.assertEqual(error.exception.code, status)


if __name__ == '__main__':
    unittest.main()
