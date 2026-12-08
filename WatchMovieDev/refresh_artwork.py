"""Cache sourced artwork and match episode metadata by show, season and episode."""
from pathlib import Path
import concurrent.futures
import hashlib
import json
import re
import ssl
import time
import urllib.request
import certifi

ROOT = Path(__file__).resolve().parent
CONTEXT = ssl.create_default_context(cafile=certifi.where())
source = (ROOT / 'data.js').read_text()
data = json.JSONDecoder().raw_decode(source[source.index('['):])[0]
manifest = {'provider': 'TVmaze', 'attribution': 'https://www.tvmaze.com/', 'license': 'https://creativecommons.org/licenses/by-sa/4.0/', 'images': [], 'matches': []}
tasks = []
known_sources = {im['path']: im['sourceUrl'] for im in json.loads((ROOT / 'assets/artwork-manifest.json').read_text()).get('images', [])} if (ROOT / 'assets/artwork-manifest.json').exists() else {}

def image_job(url, relative):
    target = ROOT / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    if url.startswith('/'):
        url = known_sources.get(relative, url)
    tasks.append((url, relative))
    return relative

for item in data:
    key = item['id']
    meta_path = ROOT / f'assets/metadata/{key}.json'
    if not meta_path.exists():
        continue
    meta = json.loads(meta_path.read_text())
    item['artworkSource'] = meta['url']
    item['poster'] = image_job(meta['image']['original'], f'assets/posters/{key}.jpg')
    images = json.loads((ROOT / f'assets/metadata/{key}-images.json').read_text())
    backgrounds = [im for im in images if im['type'] == 'background']
    # A true landscape image is preferable to cropping a portrait poster.
    if backgrounds:
        bg = next((im for im in backgrounds if 1.65 < im['resolutions']['original']['width'] / im['resolutions']['original']['height'] < 1.95), backgrounds[0])
        item['backdrop'] = image_job(bg['resolutions']['original']['url'], f'assets/backdrops/{key}.jpg')
    else:
        # Use a verified still from this exact show, not another show's backdrop.
        first_still = next((ep['image']['original'] for ep in meta['_embedded']['episodes'] if ep.get('image')), None)
        item['backdrop'] = image_job(first_still or meta['image']['original'], f'assets/backdrops/{key}.jpg')
    item['year'] = meta['premiered'][:4] if key in ('chainsmoker-cat', 'hanaori-san') else item['year']
    lookup = {(ep['season'], ep['number']): ep for ep in meta['_embedded']['episodes'] if ep['number'] is not None}
    for season in item['seasons']:
        for ep in season['episodes']:
            match = lookup.get((season['seasonNumber'], ep['epNumber']))
            if match:
                ep['originalTitle'] = match['name']
                ep['title'] = f"ตอนที่ {ep['epNumber']}: {match['name']}"
                ep['metadataSource'] = match['url']
                if match.get('runtime'):
                    ep['duration'] = f"{match['runtime']} นาที"
                if match.get('image'):
                    ep['thumbnail'] = image_job(match['image']['medium'], f"assets/episodes/{key}/s{season['seasonNumber']:02d}e{ep['epNumber']:02d}.jpg")
                    ep['thumbnailKind'] = 'episode-still'
                else:
                    ep['thumbnail'] = item['poster']
                    ep['thumbnailKind'] = 'series-poster'
                manifest['matches'].append({'itemId': key, 'showId': meta['id'], 'season': season['seasonNumber'], 'episode': ep['epNumber'], 'name': match['name'], 'source': match['url'], 'image': ep['thumbnail'], 'kind': ep['thumbnailKind']})
            else:
                ep['thumbnail'] = item['poster']
                ep['thumbnailKind'] = 'series-poster'

# Preserve and verify the individual film artworks. The collection uses collection artwork.
films = {int(item['id'].split('-')[-1]): item for item in data if re.fullmatch(r'harry-potter-\d+', item['id'])}
for number, film in films.items():
    poster_url = {2: 'https://www.kino-bochum.de/images/Breite_400px_RGB/p_25732.jpg', 8: 'https://image.tmdb.org/t/p/w500/c54HpQmuwXjHq2C9wmoACjxoom3.jpg'}.get(number, film['poster'])
    film['poster'] = image_job(poster_url, f'assets/posters/harry-potter-{number}.jpg')
    film['backdrop'] = image_job(film['backdrop'], f'assets/backdrops/harry-potter-{number}.jpg')
    film['seasons'][0]['episodes'][0]['thumbnail'] = film['backdrop']
    film['seasons'][0]['episodes'][0]['thumbnailKind'] = 'movie-backdrop'
collection = next(item for item in data if item['id'] == 'harry-potter')
collection['poster'] = image_job('https://image.tmdb.org/t/p/w500/eM6f6kdb12XDmZfkEzqTWQ14SHF.jpg', 'assets/posters/harry-potter.jpg')
collection['artworkSource'] = 'https://www.themoviedb.org/collection/1241-harry-potter-collection/images/posters'
collection['backdrop'] = films[1]['backdrop']
for number, ep in enumerate(collection['seasons'][0]['episodes'], 1):
    ep['thumbnail'] = films[number]['backdrop']
    ep['thumbnailKind'] = 'movie-backdrop'

failed = []
def fetch(job):
    url, relative = job
    target = ROOT / relative
    for attempt in range(3):
        try:
            if target.exists() and target.stat().st_size > 500:
                content = target.read_bytes()
            else:
                req = urllib.request.Request(url, headers={'User-Agent': 'WatchMovie artwork cache/1.0', 'Referer': 'https://www.tvmaze.com/'})
                with urllib.request.urlopen(req, context=CONTEXT, timeout=20) as response:
                    if not response.headers.get('Content-Type', '').startswith('image/'):
                        raise ValueError('Not an image')
                    content = response.read()
                target.write_bytes(content)
            return {'path': relative, 'sourceUrl': url, 'sha256': hashlib.sha256(content).hexdigest()}
        except Exception as error:
            if attempt == 2:
                failed.append({'path': relative, 'error': str(error)}); return None
            time.sleep(1 + attempt)

with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    manifest['images'] = [result for result in pool.map(fetch, tasks) if result]
# Only use files that were retrieved successfully. Failed URLs fall back visibly to the correct poster.
valid_paths = {'/' + image['path'] for image in manifest['images']}
for item in data:
    for season in item['seasons']:
        for ep in season['episodes']:
            if ep.get('thumbnail') not in valid_paths:
                ep['thumbnail'] = item['poster']
                ep['thumbnailKind'] = 'series-poster'
manifest['failed'] = failed
(ROOT / 'assets/artwork-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
(ROOT / 'data.js').write_text('// Sourced artwork: assets/artwork-manifest.json. TVmaze metadata is attributed in the footer.\nconst WATCH_DATA = ' + json.dumps(data, ensure_ascii=False, indent=2) + ';\nif (typeof window !== "undefined") window.WATCH_DATA = WATCH_DATA;\n')
print(json.dumps({'downloaded':len(manifest['images']), 'episodeMatches':len(manifest['matches']), 'failed':failed}, ensure_ascii=False))
