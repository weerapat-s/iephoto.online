import importlib.util
import threading
import unittest
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

spec = importlib.util.spec_from_file_location('watchmovie_server', Path(__file__).resolve().parents[1] / 'server.py')
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)

class Upstream(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.do_GET(head=True)
    def do_GET(self, head=False):
        body = b'0123456789'
        partial = self.headers.get('Range') == 'bytes=2-5'
        if partial:
            body = body[2:6]
        self.send_response(206 if partial else 200)
        self.send_header('Content-Type', 'video/mp4')
        self.send_header('Content-Length', str(len(body)))
        if partial:
            self.send_header('Content-Range', 'bytes 2-5/10')
        self.end_headers()
        if not head:
            self.wfile.write(body)
    def log_message(self, *_):
        pass

class StreamingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.upstream = ThreadingHTTPServer(('127.0.0.1', 0), Upstream)
        cls.proxy = ThreadingHTTPServer(('127.0.0.1', 0), server.WatchMovieProxyHandler)
        for httpd in (cls.upstream, cls.proxy):
            threading.Thread(target=httpd.serve_forever, daemon=True).start()
        target = f'http://127.0.0.1:{cls.upstream.server_port}/movie.mp4'
        cls.url = f'http://127.0.0.1:{cls.proxy.server_port}/media-proxy?url=' + urllib.parse.quote(target, safe='')
    @classmethod
    def tearDownClass(cls):
        for httpd in (cls.upstream, cls.proxy):
            httpd.shutdown()
            httpd.server_close()
    def test_relative_playlist_segments_and_keys(self):
        original = b'#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="../key.bin?token=x"\n#EXT-X-MAP:URI="init.mp4"\nchunk.ts?token=a\n/absolute.ts\nhttps://cdn.example/child.m3u8\n'
        output = server.rewrite_playlist(original, 'https://media.example/show/master.m3u8').decode()
        for target in ['https://media.example/key.bin?token=x','https://media.example/show/init.mp4','https://media.example/show/chunk.ts?token=a','https://media.example/absolute.ts','https://cdn.example/child.m3u8']:
            self.assertIn('/media-proxy?url=' + urllib.parse.quote(target, safe=''), output)
        self.assertTrue(output.startswith('#EXTM3U\n'))
    def test_player_referer_is_preserved_for_shared_cdn(self):
        original = b'#EXTM3U\nhttps://anime2.nanoproxy1.world/anime/segment.html\n'
        output = server.rewrite_playlist(original, 'https://youtube.anccplayer.cyou/child.php',
                                         base_prefix='/WatchMovieDev', referer=server.ANCC_REF).decode()
        self.assertIn('/WatchMovieDev/media-proxy?ref=ancc&url=', output)
        self.assertEqual(server.get_media_referer('https://anime2.nanoproxy1.world/anime/segment.html',
                                                'ref=ancc'), server.ANCC_REF)
        self.assertEqual(server.get_media_referer('https://main.nanoplayer.zip/hls2.php',
                                                'ref=untrusted'), 'https://nanoplayer.zip/')

    def test_data_uri_is_preserved(self):
        output = server.rewrite_playlist(b'#EXTM3U\n#EXT-X-KEY:URI="data:text/plain;base64,AAAA"', 'https://media.example/master.m3u8')
        self.assertIn(b'data:text/plain;base64,AAAA', output)
    def test_binary_stream_and_length(self):
        with urllib.request.urlopen(self.url) as response:
            self.assertEqual(response.read(), b'0123456789')
            self.assertEqual(response.headers['Content-Length'], '10')
    def test_range_seek(self):
        request = urllib.request.Request(self.url, headers={'Range': 'bytes=2-5'})
        with urllib.request.urlopen(request) as response:
            self.assertEqual(response.status, 206)
            self.assertEqual(response.headers['Content-Range'], 'bytes 2-5/10')
            self.assertEqual(response.read(), b'2345')
    def test_head_no_body_and_correct_length(self):
        with urllib.request.urlopen(urllib.request.Request(self.url, method='HEAD')) as response:
            self.assertEqual(response.read(), b'')
            self.assertEqual(response.headers['Content-Length'], '10')
    def test_non_http_target_rejected(self):
        with self.assertRaises(urllib.error.HTTPError) as error:
            urllib.request.urlopen(self.url.split('?')[0] + '?url=file:///etc/passwd')
        self.assertEqual(error.exception.code, 400)

    def test_local_direct_byte_range_streaming_and_bounds(self):
        self.assertEqual(server.parse_byte_range(None, 1000), (200, 0, 999))
        self.assertEqual(server.parse_byte_range('bytes=100-199', 1000), (206, 100, 199))
        self.assertEqual(server.parse_byte_range('bytes=900-', 1000), (206, 900, 999))
        self.assertEqual(server.parse_byte_range('bytes=-50', 1000), (206, 950, 999))
        with self.assertRaises(ValueError):
            server.parse_byte_range('bytes=1000-1050', 1000)
        with self.assertRaises(ValueError):
            server.resolve_local_media_file('../etc/passwd')

        for movie_id in ('swapped-2026', 'zootopia-2', 'the-polar-express'):
            local_url = f'http://127.0.0.1:{self.proxy.server_port}/proxy.php?action=local&id={movie_id}'
            req = urllib.request.Request(local_url, headers={'Range': 'bytes=0-31'})
            with urllib.request.urlopen(req) as resp:
                self.assertEqual(resp.status, 206)
                self.assertEqual(resp.headers['X-WatchMovie-Engine'], 'DirectRangeStream/2.0')
                self.assertTrue(resp.headers['Content-Range'].startswith('bytes 0-31/'))
                chunk = resp.read()
                self.assertEqual(len(chunk), 32)
                self.assertIn(b'ftyp', chunk)

if __name__ == '__main__':
    unittest.main()
