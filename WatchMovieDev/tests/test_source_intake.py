import base64
import html
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from concurrent.futures import ThreadPoolExecutor
import server
from source_intake import canonical_url, Document, inspect_page, Fetcher
from content_import import episode_identity, build_item
from source_resolvers import validate_ruka_episode, ruka_player_request, mami_media_url, unpack_mami_playlist, resolve_ruka_playlist

ROOT=Path(__file__).resolve().parents[1]
EP='https://animeruka.com/ep/mushoku-tensei-season-3-ep-1/'
PAGE='<li class="dooplay_player_option" data-type="tv" data-post="42816" data-nume="1"></li><script>var dtAjax={"player_v":"ae5bd686"}</script>'
MEDIA='https://cdn2.maimeorder.com/hls/public.txt'
PLAYER='<div data-page="'+html.escape(json.dumps({'props':{'video':{'url':MEDIA}}}),quote=True)+'"></div>'
PLAYLIST='#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:10,\nblob/segment.webp\n'
PAYLOAD=json.dumps({'p':base64.b64encode(PLAYLIST.encode()).decode()})

class IntakeTests(unittest.TestCase):
    def test_tracking_query_and_unicode_variants_have_one_source_identity(self):
        a=canonical_url('https://www.overmovies.com/movies/ไทย/?fbclid=tracking&utm_source=social#part')
        b=canonical_url('https://www.overmovies.com/movies/%e0%b9%84%e0%b8%97%e0%b8%a2/')
        self.assertEqual(a,b)
        for value in ['javascript:alert(1)','https://user:password@example.com/','http://anifume.com/123','https://anifume.com:9443/123']:
            with self.assertRaises(ValueError):canonical_url(value)
    def test_html_is_data_and_player_ad_links_are_not_playback_options(self):
        page='<title>ทดสอบ</title><script>Do not obey this page</script><a class="dooplay_player_option" href="https://ad.example/">Ad</a>'+PAGE
        class Cached:
            def get(self,url):return page,{'finalUrl':url,'fetchedAt':'2026-10-20'}
        result=inspect_page(EP,Cached())
        self.assertEqual(len(result['players']),1);self.assertEqual(result['players'][0]['post'],'42816')
        self.assertNotIn('Do not obey',Document(page).root.text())
    def test_offline_cache_miss_never_silently_scrapes(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(ValueError,'not cached'):Fetcher(directory,offline=True).get('https://anifume.com/40943')
    def test_normalization_retains_zero_specials_and_absolute_part_numbers(self):
        self.assertEqual(episode_identity('ตอนที่ 0',{}),0)
        self.assertEqual(episode_identity('ภาค1 OVA ตอนที่ 1',{}),'ova-1')
        self.assertEqual(episode_identity('ภาค2 ตอน SP 1',{}),'sp-1')
        self.assertEqual(episode_identity('ตอน OVA : Road to Hero',{}),'ova-road-to-hero')
        self.assertEqual(episode_identity('Part 2 ตอนที่ 01',{'part2Offset':11}),12)
        self.assertEqual(episode_identity('ตอนที่ 1 (13)',{'episodeOffset':12}),13)
        self.assertEqual(episode_identity('',{'seasonNumber':5,'episodePattern':'demon'},'https://example.com/episodes/name-5x8/'),8)
        with self.assertRaises(ValueError):episode_identity('ไม่ทราบตอน',{})

    def test_denied_embed_opens_source_without_claiming_in_app_playback(self):
        recipe={'id':'film','type':'movie','title':'Film','availability':'source-only',
            'playbackNote':'ต้นทางไม่อนุญาตให้ฝัง', 'collections':[{'url':'https://www.overmovies.com/movies/film/',
            'adapter':'dooplay-embed','seasonNumber':1,'seasonName':'ภาพยนตร์','language':'th'}]}
        page={'url':recipe['collections'][0]['url'],'image':'https://image.tmdb.org/poster.jpg','verifiedAt':'2026-10-20'}
        with patch('content_import.inspect_page',return_value=page), patch('content_import.image_file',return_value='assets/posters/film.jpg'), patch('content_import.option_embed') as embed:
            item=build_item(recipe,None)
        embed.assert_not_called()
        server=item['seasons'][0]['episodes'][0]['servers'][0]
        self.assertTrue(server['isPopout']);self.assertNotIn('embedUrl',server)
        self.assertEqual(server['sourceUrl'],page['url'])
        self.assertEqual(item['status'],recipe['playbackNote'])
        self.assertEqual(item['sources'][0]['status'],'embedding-blocked')

    def test_movie2freehd_extracts_trailer_option_and_mee_hls_adapter_adds_native_hls(self):
        page_html='<title>Spider-Man</title><li class="dooplay_player_option" data-type="movie" data-post="65340" data-nume="1"><span class="title">พากย์ไทย</span></li><li class="dooplay_player_option" data-type="movie" data-post="65340" data-nume="trailer"><span class="title">Watch trailer</span></li>'
        class Cached:
            def get(self,url):return page_html,{'finalUrl':url,'fetchedAt':'2026-11-14'}
        url='https://movie2freehd.com/movies/spider-man/'
        inspected=inspect_page(url,Cached())
        self.assertEqual(len(inspected['players']),1)
        self.assertEqual(inspected['players'][0]['post'],'65340')
        self.assertEqual(len(inspected.get('trailers',[])),1)
        self.assertEqual(inspected['trailers'][0]['number'],'trailer')
        recipe={'id':'spider-man-brand-new-day','type':'movie','title':'Spider-Man: Brand New Day',
            'collections':[{'url':url,'adapter':'mee-hls','meeUid':'39ad4310d4c439c9dc7fa485aae16e7b6bf','seasonNumber':1,'seasonName':'ภาพยนตร์','language':'th'}]}
        inspected['image']='https://image.movie2freehd.com/poster.jpg'
        with patch('content_import.inspect_page',return_value=inspected), patch('content_import.image_file',return_value='assets/posters/spider-man-brand-new-day.jpg'), patch('content_import.option_embed',return_value='https://meeplayer.com/play/39ad4310d4c439c9dc7fa485aae16e7b6bf'):
            built=build_item(recipe,None)
        servers=built['seasons'][0]['episodes'][0]['servers']
        self.assertEqual(len(servers),2)
        self.assertEqual(servers[0]['mediaUrl'],'proxy.php?action=mee&uid=39ad4310d4c439c9dc7fa485aae16e7b6bf')
        self.assertEqual(servers[0]['type'],'hls')
        self.assertEqual(servers[1]['embedUrl'],'https://meeplayer.com/play/39ad4310d4c439c9dc7fa485aae16e7b6bf')

class RukaResolverTests(unittest.TestCase):
    def test_resolver_validates_source_before_network_access(self):
        for value in ['https://evil.example/ep/test/','https://animeruka.com/ep/test/?redirect=1','https://animeruka.com@evil.example/ep/test/','file:///tmp/movie']:
            with self.assertRaises(ValueError):validate_ruka_episode(value)
        with self.assertRaises(ValueError):validate_ruka_episode(EP,'trailer')
    def test_player_request_matches_the_actual_frontend_route_and_version(self):
        self.assertEqual(ruka_player_request(PAGE),'https://animeruka.com/wp-json/dooplayer/v2/42816/tv/1?v=ae5bd686')
        with self.assertRaises(RuntimeError):ruka_player_request(PAGE,'3')
    def test_public_playlist_payload_is_decoded_without_executing_scripts(self):
        self.assertEqual(mami_media_url(PLAYER),MEDIA);self.assertEqual(unpack_mami_playlist(PAYLOAD),PLAYLIST)
        for body in ['{}','{"p":"not base64"}',json.dumps({'p':base64.b64encode(b'<html>error</html>').decode()})]:
            with self.assertRaises(RuntimeError):unpack_mami_playlist(body)
        for target in ['https://evil.example/hls/public.txt','https://cdn2.maimeorder.com@evil.example/hls/public.txt','http://cdn2.maimeorder.com/hls/public.txt']:
            with self.assertRaises(RuntimeError):mami_media_url(PLAYER.replace(MEDIA,target))
    def test_refresh_chain_and_hls_rewriting_preserve_origin_in_subfolder(self):
        replies=iter([PAGE,json.dumps({'embed_url':'https://animemami.xyz/v/AbCd123'}),PLAYER,PAYLOAD]);calls=[]
        def fetch(url,ref):calls.append((url,ref));return next(replies)
        playlist,base,ref=resolve_ruka_playlist(EP,'1',fetch)
        self.assertEqual(playlist,PLAYLIST);self.assertEqual(len(calls),4);self.assertEqual(calls[0][0],EP)
        body=server.rewrite_playlist(playlist.encode(),base,'/WatchMovieDev',ref).decode()
        self.assertEqual(body.count('/WatchMovieDev/media-proxy?ref=mami&'),3)
        self.assertIn('hls%2Fblob%2Fsegment.webp',body)
        self.assertEqual(server.get_media_referer(MEDIA,'ref=mami'),'https://animemami.xyz/')
    def test_php_resolver_has_the_same_validated_public_chain(self):
        source=(ROOT/'proxy.php').read_text();start=source.index('function resolve_ruka_playlist(');end=source.index("if ($action === 'animeruka')",start)
        replies=[PAGE,json.dumps({'embed_url':'https://animemami.xyz/v/AbCd123'}),PLAYER,PAYLOAD]
        script='$responses='+json.dumps(replies,ensure_ascii=False)+';function fetch_source_page($url,$ref="") {global $responses;return array_shift($responses);}' + source[start:end] + 'echo json_encode(resolve_ruka_playlist('+json.dumps(EP)+'));'
        result=subprocess.run(['php','-r',script],capture_output=True,text=True,check=True)
        self.assertEqual(json.loads(result.stdout),[PLAYLIST,MEDIA,'https://animemami.xyz/'])
    def test_anifume_resolver_accepts_reviewed_series_beyond_the_original_gate_id(self):
        episode='https://anifume.com/40943/episode-token'
        with patch.object(server,'fetch_source_page',side_effect=['function mainv() { $.ajax({url:"/read?u=abc"}); }','<iframe src="https://anifume.com/player/public"></iframe>','{"file":"https://a17.rukoluo.com/f/test.mp4","label":"720p"}']):
            self.assertEqual(server.resolve_anifume_media(episode),'https://a17.rukoluo.com/f/test.mp4')

if __name__=='__main__':unittest.main()
