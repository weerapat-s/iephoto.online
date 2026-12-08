"""Public AnimeRuka player resolver. All origins/paths are constrained; scripts are never executed."""
import base64
import html
import json
import re
import urllib.parse

RUKA = 'https://animeruka.com'
MAMI = 'https://animemami.xyz/'

def validate_ruka_episode(episode, number='1'):
    if not re.fullmatch(r'https://animeruka\.com/ep/[a-z0-9-]+/', episode) or not re.fullmatch(r'[1-3]', str(number)):
        raise ValueError('Invalid AnimeRuka episode or server')

def ruka_player_request(page, number='1'):
    for tag in re.findall(r'<li\b[^>]*>', page, re.I):
        attrs = dict(re.findall(r'([a-z-]+)=["\x27]([^"\x27]*)["\x27]', tag, re.I))
        if attrs.get('data-nume') == str(number) and 'dooplay_player_option' in attrs.get('class', '').split():
            post, kind = attrs.get('data-post', ''), attrs.get('data-type', '')
            if not post.isdigit() or kind not in ('tv','movie'): break
            version = re.search(r'"player_v"\s*:\s*"([a-z0-9]+)"', page)
            return f'{RUKA}/wp-json/dooplayer/v2/{post}/{kind}/{number}' + (f'?v={version[1]}' if version else '')
    raise RuntimeError('AnimeRuka player option unavailable')

def mami_media_url(body):
    match = re.search(r'\bdata-page=["\x27](.*?)["\x27]', body, re.S)
    if not match: raise RuntimeError('Player metadata unavailable')
    try: video = json.loads(html.unescape(match[1])).get('props', {}).get('video') or {}
    except (ValueError, TypeError, AttributeError) as error: raise RuntimeError('Invalid player metadata') from error
    url = video.get('url', '')
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != 'https' or parts.username or parts.password or parts.port or not re.fullmatch(r'cdn[0-9]+\.maimeorder\.com', parts.hostname or '') or not parts.path.startswith('/hls/') or not parts.path.endswith('.txt'):
        raise RuntimeError('Unsupported player media origin')
    return url

def unpack_mami_playlist(body):
    try:
        value = json.loads(body)
        playlist = base64.b64decode(value['p'], validate=True).decode('utf-8')
    except (KeyError,ValueError,TypeError,UnicodeError) as error:
        raise RuntimeError('Invalid player playlist') from error
    if not playlist.startswith('#EXTM3U') or len(playlist) > 2*1024*1024:
        raise RuntimeError('Invalid HLS playlist')
    return playlist

def resolve_ruka_playlist(episode, number, fetch):
    validate_ruka_episode(episode,number)
    page = fetch(episode, RUKA+'/')
    endpoint = ruka_player_request(page,number)
    try: response = json.loads(fetch(endpoint,episode))
    except ValueError as error: raise RuntimeError('Invalid player response') from error
    player = response.get('embed_url', '')
    if not re.fullmatch(r'https://animemami\.xyz/v/[A-Za-z0-9]+',player):
        raise RuntimeError('Unsupported AnimeRuka player; use source page')
    media = mami_media_url(fetch(player,episode))
    playlist = unpack_mami_playlist(fetch(media,MAMI))
    return playlist,media,MAMI
