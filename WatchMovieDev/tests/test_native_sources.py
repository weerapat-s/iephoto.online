import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

import server

ROOT = Path(__file__).resolve().parents[1]
PAGE = 'function mainv() { $.ajax({url: "/read?u=abc%3D"}); }'
FRAME = '<iframe src="https://anifume.com/player/s=a15&amp;e=9999"></iframe>'
PLAYER = ('{"sources":[{"file":"https://a17.rukoluo.com/f/GATE-01.mp4?m=new&e=9999","label":"720p"},'
          '{"file":"https://a17.rukoluo.com/f/GATE-01-q360.mp4?m=new&e=9999","label":"360p"}]}')
EPISODE = 'https://anifume.com/907/Jnk5sSZgsH9APAiI3TVP1g'


class NativeSourceTests(unittest.TestCase):
    def test_gate_refreshes_page_and_selects_requested_quality(self):
        for quality in ['720', '360']:
            with patch.object(server, 'fetch_source_page', side_effect=[PAGE, FRAME, PLAYER]) as fetch, patch.object(server.time, 'time', return_value=42):
                url = server.resolve_anifume_media(EPISODE, quality)
                self.assertEqual(fetch.call_args_list[0].args[0], EPISODE + '?wm_refresh=42')
                self.assertIn('-q360.mp4' if quality == '360' else 'GATE-01.mp4', url)
                self.assertIn('m=new', url)

    def test_gate_rejects_other_origins_before_requesting(self):
        with patch.object(server, 'fetch_source_page') as fetch:
            for url in ['https://evil.example/907/id', 'https://anifume.com/907/id?redirect=x', 'file:///tmp/video']:
                with self.assertRaises(ValueError):
                    server.resolve_anifume_media(url)
            fetch.assert_not_called()

    def test_seriesday_database_error_is_not_a_video_id(self):
        for body in ['<iframe src="https://main.24playerhd.com/index_th.php?id=Failed to connect to MySQL - Too many connections"></iframe>', '<!--No Cache-->']:
            with self.assertRaises(RuntimeError):
                server.parse_seriesday_stream(body)
        body = '<iframe src="https://main.24playerhd.com/index_th.php?id=92a39e6429bc942e5daa44e3&b=123"></iframe>'
        self.assertEqual(server.parse_seriesday_stream(body), 'https://main.24playerhd.com/newplaylist/92a39e6429bc942e5daa44e3/92a39e6429bc942e5daa44e3.m3u8')

    def test_strip_only_a_webp_image_followed_by_verified_ts_packets(self):
        image = b'RIFF' + (34).to_bytes(4, 'little') + b'WEBP' + b'\0' * 30
        video = (b'G' + b'\0' * 187) * 3
        self.assertEqual(server.unwrap_ts_image(image + video), video)
        self.assertEqual(server.unwrap_ts_image(image), image)
        self.assertEqual(server.unwrap_ts_image(video), video)
        self.assertEqual(server.unwrap_ts_image(image + b'not a video' * 60), image + b'not a video' * 60)

    def test_png_container_ends_at_its_iend_chunk_before_video(self):
        # An IEND string inside another chunk is not the end of the PNG.
        image = b'\x89PNG\r\n\x1a\n' + (4).to_bytes(4,'big') + b'IDAT' + b'IEND' + b'crc0' + b'\0\0\0\0IENDcrc1'
        video = (b'G' + b'\0' * 187) * 3
        self.assertEqual(server.unwrap_ts_image(image + video), video)
        self.assertEqual(server.unwrap_ts_image(image), image)
        self.assertEqual(server.unwrap_ts_image(image[:20]), image[:20])

    def test_mee_migration_maps_both_video_and_audio_without_rewriting_other_hosts(self):
        for uid in ['744aa59a9cdd83dfa4d43f291dd42320', '39ad4310d4c439c9dc7fa485aae16e7b6bf']:
            for path in ['720/index','audio/audio_0']:
                self.assertEqual(server.normalize_mee_media_url(f'https://meeplayer.com/filesr2/{uid}/{path}'),
                                 f'https://cdn.meeplayerv2.com/files/{uid}/{path}.m3u8')
        foreign = 'https://example.com/filesr2/744aa59a9cdd83dfa4d43f291dd42320/720/index'
        self.assertEqual(server.normalize_mee_media_url(foreign), foreign)

    def test_php_resolver_uses_fresh_player_instead_of_saved_expired_url(self):
        source = (ROOT / 'proxy.php').read_text()
        functions = source[source.index('function resolve_anifume_media('):source.index('function resolve_seriesday_media(')]
        script = ('$responses = ' + json.dumps([PAGE, FRAME, PLAYER], ensure_ascii=False) + ';'
                  'function fetch_source_page($url, $referer="", $post=null) {global $responses;return array_shift($responses);}'
                  + functions + 'echo json_encode(resolve_anifume_media(' + json.dumps(EPISODE) + ', "360"));')
        result = subprocess.run(['php', '-r', script], capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(result.stdout), 'https://a17.rukoluo.com/f/GATE-01-q360.mp4?m=new&e=9999')


if __name__ == '__main__':
    unittest.main()
