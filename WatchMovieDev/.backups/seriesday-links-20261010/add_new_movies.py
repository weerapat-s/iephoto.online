#!/usr/bin/env python3
import urllib.request, urllib.parse, ssl, re, json, time, os, http.cookiejar
from pathlib import Path

ROOT = Path('/Users/wasuratsomdet/Downloads/WatchMovieDev')
CTX = ssl._create_unverified_context()
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
}

CJ = http.cookiejar.CookieJar()
OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CJ), urllib.request.HTTPSHandler(context=CTX))

def fetch_url(url, referer=None, is_ajax=False):
    h = dict(HEADERS)
    if referer:
        h['Referer'] = referer
    if is_ajax:
        h['X-Requested-With'] = 'XMLHttpRequest'
    req = urllib.request.Request(url, headers=h)
    return OPENER.open(req, timeout=20).read().decode('utf-8', errors='ignore')

def download_image(url, rel_path):
    if not url:
        return ''
    target = ROOT / rel_path
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists() and target.stat().st_size > 1000:
        return rel_path
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'WatchMovie artwork cache/1.0'})
        data = urllib.request.urlopen(req, context=CTX, timeout=15).read()
        target.write_bytes(data)
        print(f"  Downloaded {rel_path} ({len(data)} bytes)")
        return rel_path
    except Exception as e:
        print(f"  Warning: Failed to download {url}: {e}")
        return url

# 1. TVmaze Show Metadata Helper
def get_tvmaze_show(query):
    url = f"https://api.tvmaze.com/singlesearch/shows?q={urllib.parse.quote(query)}&embed[]=images&embed[]=episodes"
    try:
        req = urllib.request.Request(url, headers=HEADERS)
        data = json.loads(urllib.request.urlopen(req, timeout=10, context=CTX).read().decode('utf-8'))
        poster = data.get('image', {}).get('original', '')
        images = data.get('_embedded', {}).get('images', [])
        bgs = [im for im in images if im.get('type') == 'background']
        backdrop = bgs[0]['resolutions']['original']['url'] if bgs else poster
        episodes = data.get('_embedded', {}).get('episodes', [])
        return {
            'data': data,
            'poster': poster,
            'backdrop': backdrop,
            'episodes': {(ep.get('season'), ep.get('number')): ep for ep in episodes if ep.get('number') is not None}
        }
    except Exception as e:
        print(f"TVmaze lookup failed for '{query}': {e}")
        return None

# 2. Animegojos List Scraper
def fetch_animegojos_list(list_id):
    url = f'https://animegojos.com/list/{list_id}/'
    print(f"Fetching Animegojos list {list_id}...")
    html = fetch_url(url)
    
    title_m = re.search(r'<title>([^<]+)</title>', html)
    raw_title = title_m.group(1).replace(' - ANIMEGOJO', '').strip() if title_m else f'Anime {list_id}'
    
    og_img = re.search(r'property=[\"\']og:image[\"\']\s*content=[\"\']([^\"\']+)[\"\']', html)
    poster = og_img.group(1) if og_img else ''
    if poster.startswith('/'):
        poster = 'https://animegojos.com' + poster
        
    og_desc = re.search(r'property=[\"\']og:description[\"\']\s*content=[\"\']([^\"\']+)[\"\']', html)
    desc = og_desc.group(1).strip() if og_desc else ''
    
    eps_dict = {}
    matches = re.findall(r'var\s+(_[a-zA-Z0-9]+a)\s*=\s*\[([\d,]+)\]', html)
    for varname, arr_str in matches:
        base = varname[:-1]
        m_k = re.search(rf'{base}k\s*=\s*(\d+)', html)
        if m_k:
            k = int(m_k.group(1))
            arr = [int(x) for x in arr_str.split(',')]
            decoded = ''.join(chr(x - k) for x in arr)
            if 'PVEPS' in decoded:
                pveps_m = re.search(r'var\s+PVEPS\s*=\s*(\{[\s\S]*?\});', decoded)
                if pveps_m:
                    eps_dict = json.loads(pveps_m.group(1))
                    break

    ep_items = []
    found_links = re.findall(r'<a[^>]*class=[\"\'][^\"\']*ep-item[^\"\']*[\"\'][^>]*data-no=[\"\'](\d+)[\"\'][^>]*>(.*?)</a>', html)
    if found_links:
        for ep_no, ep_title in found_links:
            clean_title = re.sub(r'<[^>]+>', '', ep_title).strip()
            ep_data = eps_dict.get(ep_no, {})
            u = ep_data.get('u', '')
            if u.startswith('//'):
                u = 'https:' + u
            ep_items.append({
                'epNumber': len(ep_items) + 1,
                'dataNo': ep_no,
                'title': clean_title if clean_title else f'ตอนที่ {len(ep_items)+1}',
                'playerUrl': u,
                'label': ep_data.get('l', str(len(ep_items)+1))
            })
    else:
        for idx, (ep_no, ep_data) in enumerate(eps_dict.items(), 1):
            u = ep_data.get('u', '')
            if u.startswith('//'):
                u = 'https:' + u
            ep_items.append({
                'epNumber': idx,
                'dataNo': ep_no,
                'title': f'ตอนที่ {ep_data.get("l", idx)}',
                'playerUrl': u,
                'label': ep_data.get('l', str(idx))
            })

    print(f"  Animegojos {list_id}: {len(ep_items)} episodes found")
    return {
        'listId': list_id,
        'title': raw_title,
        'poster': poster,
        'description': desc,
        'episodes': ep_items,
        'sourceUrl': url
    }

# 3. Build Twenty Five Twenty One
def build_item_twenty_five_twenty_one():
    print("\n--- Building Twenty Five Twenty One ---")
    url = "https://goseries4k.com/twenty-five-twenty-one-2022-%E0%B8%A2%E0%B8%B5%E0%B9%88%E0%B8%AA%E0%B8%B4%E0%B8%9A%E0%B8%AB%E0%B9%89%E0%B8%B2-%E0%B8%A2%E0%B8%B5%E0%B9%88%E0%B8%AA%E0%B8%B4%E0%B8%9A%E0%B9%80%E0%B8%AD%E0%B9%87/"
    html = fetch_url(url)
    
    m = re.search(r'window\.miru_ep_cache\s*=\s*(\{[\s\S]*?\});', html)
    cache = json.loads(m.group(1)) if m else {}
    btn_matches = re.findall(r'<button[^>]*class=["\'][^"\']*mp-ep-btn[^"\']*["\'][^>]*data-id=["\'](\d+)["\'][^>]*>(.*?)</button>', html)
    
    tv = get_tvmaze_show("Twenty-Five Twenty-One")
    poster_src = tv['poster'] if tv else 'https://static.tvmaze.com/uploads/images/original_untouched/390/977086.jpg'
    backdrop_src = tv['backdrop'] if tv else 'https://static.tvmaze.com/uploads/images/original_untouched/389/972627.jpg'
    
    poster_path = download_image(poster_src, 'assets/posters/twenty-five-twenty-one.jpg')
    backdrop_path = download_image(backdrop_src, 'assets/backdrops/twenty-five-twenty-one.jpg')
    
    episodes = []
    for idx, (bid, btext) in enumerate(btn_matches, 1):
        clean_btext = re.sub(r'<[^>]+>', '', btext).strip()
        html_content = cache.get(bid, "")
        
        iframes = re.findall(r'<iframe[^>]+src=["\']([^"\']+)["\']', html_content)
        sl_items = re.findall(r'class=["\'][^"\']*mp-s-sl[^"\']*["\'][^>]*data-id=["\']([^"\']+)["\']', html_content)
        server_names = re.findall(r'<span class=["\']sl-src[^"\']*["\']>(.*?)</span>', html_content)
        clean_servers = [re.sub(r'<[^>]+>', '', s).strip() for s in server_names]
        
        servers = []
        for sname, surl in zip(clean_servers, sl_items):
            servers.append({'name': sname, 'embedUrl': surl})
            
        primary_player = iframes[0] if iframes else (servers[0]['embedUrl'] if servers else '')
        
        episodes.append({
            'epNumber': idx,
            'title': f"ตอนที่ {idx}" + (" (จบ)" if idx == 16 else ""),
            'playerUrl': primary_player,
            'servers': servers,
            'duration': "70 นาที",
            'thumbnail': backdrop_path,
            'thumbnailKind': 'series-backdrop'
        })
        
    return {
        'id': 'twenty-five-twenty-one',
        'type': 'series',
        'title': 'Twenty Five Twenty One',
        'thaiTitle': 'ยี่สิบห้า ยี่สิบเอ็ด (Twenty Five Twenty One)',
        'year': '2022',
        'rating': '8.7',
        'quality': 'Full HD',
        'status': 'จบแล้ว (16 ตอนครบ)',
        'tags': ['Romance', 'Drama', 'Youth', 'Comedy', 'ซับไทย', 'ซีรีส์เกาหลี'],
        'poster': poster_path,
        'backdrop': backdrop_path,
        'synopsis': 'ในยุคที่ความฝันดูเหมือนจะไกลเกินเอื้อม นาฮีโด เด็กสาวนักกีฬาฟันดาบวัย 18 ปี ผู้เปี่ยมด้วยความมุ่งมั่น และ แพคอีจิน ชายหนุ่มวัย 22 ปีที่ชีวิตพลิกผันจากวิกฤตเศรษฐกิจ IMF ทั้งสองได้พบกันและเติบโตไปด้วยกันผ่านช่วงเวลาที่ยากลำบาก จนกลายมาเป็นความรักและความทรงจำที่ตราตรึงใจเมื่ออายุ 25 และ 21 ปี',
        'seasons': [
            {
                'seasonNumber': 1,
                'seasonName': 'ซีซั่น 1 (16 ตอนจบ)',
                'sourceUrl': url,
                'episodes': episodes
            }
        ]
    }

# 4. Build Oh Boy, Was I Wrong About Her
def build_item_oh_boy():
    print("\n--- Building Oh Boy, Was I Wrong About Her ---")
    res = fetch_animegojos_list(3098)
    tv = get_tvmaze_show("Oh Boy Was I Wrong")
    
    poster_src = tv['poster'] if tv and tv['poster'] else res['poster']
    backdrop_src = tv['backdrop'] if tv and tv['backdrop'] else poster_src
    
    poster_path = download_image(poster_src, 'assets/posters/oh-boy-was-i-wrong-about-her.jpg')
    backdrop_path = download_image(backdrop_src, 'assets/backdrops/oh-boy-was-i-wrong-about-her.jpg')
    
    episodes = []
    for ep in res['episodes']:
        ep_num = ep['epNumber']
        match = tv['episodes'].get((1, ep_num)) if tv else None
        
        ep_title = f"ตอนที่ {ep_num}"
        orig_title = ""
        duration = "30 นาที"
        thumb_path = backdrop_path
        
        if match:
            orig_title = match.get('name', '')
            if orig_title:
                ep_title = f"ตอนที่ {ep_num}: {orig_title}"
            if match.get('runtime'):
                duration = f"{match['runtime']} นาที"
            if match.get('image', {}).get('medium'):
                thumb_path = download_image(match['image']['medium'], f'assets/episodes/oh-boy-was-i-wrong-about-her/s01e{ep_num:02d}.jpg')
                
        episodes.append({
            'epNumber': ep_num,
            'dataNo': ep.get('dataNo', ''),
            'title': ep_title,
            'originalTitle': orig_title,
            'playerUrl': ep['playerUrl'],
            'label': ep.get('label', str(ep_num)),
            'duration': duration,
            'thumbnail': thumb_path,
            'thumbnailKind': 'episode-still' if thumb_path != backdrop_path else 'series-poster'
        })
        
    return {
        'id': 'oh-boy-was-i-wrong-about-her',
        'type': 'anime',
        'title': 'Oh Boy, Was I Wrong About Her',
        'thaiTitle': 'เพื่อนสมัยเด็กที่เคยคิดว่าเป็นผู้ชายดันกลายเป็นสาวสวยในโรงเรียนใหม่',
        'year': '2024',
        'rating': '8.2',
        'quality': 'Full HD',
        'status': 'จบแล้ว (11 ตอนครบ)',
        'tags': ['Romance', 'Comedy', 'School', 'พากย์ไทย'],
        'poster': poster_path,
        'backdrop': backdrop_path,
        'synopsis': 'เรื่องราวความรักสุดอลเวง เมื่อเพื่อนสมัยเด็กที่เคยคิดว่าเป็นเด็กผู้ชายมาตลอด กลับกลายมาเป็นสาวสวยสุดน่ารักในโรงเรียนมัธยมปลายแห่งใหม่ ความสัมพันธ์สุดน่ารักและชวนใจเต้นจึงเริ่มต้นขึ้น',
        'seasons': [
            {
                'seasonNumber': 1,
                'seasonName': 'ซีซั่น 1 (พากย์ไทย)',
                'listId': 3098,
                'sourceUrl': res['sourceUrl'],
                'episodes': episodes
            }
        ]
    }

# 5. Build Rich Girl Caretaker
def build_item_rich_girl():
    print("\n--- Building Rich Girl Caretaker ---")
    res = fetch_animegojos_list(3027)
    tv = get_tvmaze_show("Saijo no Osewa")
    
    poster_src = tv['poster'] if tv and tv['poster'] else res['poster']
    backdrop_src = tv['backdrop'] if tv and tv['backdrop'] else poster_src
    
    poster_path = download_image(poster_src, 'assets/posters/rich-girl-caretaker.jpg')
    backdrop_path = download_image(backdrop_src, 'assets/backdrops/rich-girl-caretaker.jpg')
    
    episodes = []
    for ep in res['episodes']:
        ep_num = ep['epNumber']
        match = tv['episodes'].get((1, ep_num)) if tv else None
        
        ep_title = f"ตอนที่ {ep_num}"
        orig_title = ""
        duration = "30 นาที"
        thumb_path = backdrop_path
        
        if match:
            orig_title = match.get('name', '')
            if orig_title:
                ep_title = f"ตอนที่ {ep_num}: {orig_title}"
            if match.get('runtime'):
                duration = f"{match['runtime']} นาที"
            if match.get('image', {}).get('medium'):
                thumb_path = download_image(match['image']['medium'], f'assets/episodes/rich-girl-caretaker/s01e{ep_num:02d}.jpg')
                
        episodes.append({
            'epNumber': ep_num,
            'dataNo': ep.get('dataNo', ''),
            'title': ep_title,
            'originalTitle': orig_title,
            'playerUrl': ep['playerUrl'],
            'label': ep.get('label', str(ep_num)),
            'duration': duration,
            'thumbnail': thumb_path,
            'thumbnailKind': 'episode-still' if thumb_path != backdrop_path else 'series-poster'
        })
        
    return {
        'id': 'rich-girl-caretaker',
        'type': 'anime',
        'title': "Rich Girl Caretaker: I'm Secretly the Caregiver of the Most Popular Girl in This Rich Kid School",
        'thaiTitle': 'ผู้ดูแลเด็กสาว: ผมกลายเป็นผู้ดูแลแบบลับ ๆ ของคุณหนู ฯ',
        'year': '2024',
        'rating': '8.3',
        'quality': 'Full HD',
        'status': 'จบแล้ว (12 ตอนครบ)',
        'tags': ['Romance', 'Comedy', 'School', 'ซับไทย'],
        'poster': poster_path,
        'backdrop': backdrop_path,
        'synopsis': 'เรื่องราวของชายหนุ่มธรรมดาที่ต้องกลายมาเป็นผู้ดูแลแบบลับๆ ให้กับคุณหนูสาวสวยผู้โด่งดังและสมบูรณ์แบบที่สุดในโรงเรียนของเหล่าลูกคนรวย ความใกล้ชิดนำไปสู่ความผูกพันและเรื่องราวสุดโรแมนติกคอมเมดี้',
        'seasons': [
            {
                'seasonNumber': 1,
                'seasonName': 'ซีซั่น 1 (ซับไทย)',
                'listId': 3027,
                'sourceUrl': res['sourceUrl'],
                'episodes': episodes
            }
        ]
    }

# 6. Build The Angel Next Door Spoils Me Rotten (Seasons 1 & 2)
def build_item_angel_next_door():
    print("\n--- Building The Angel Next Door Spoils Me Rotten ---")
    s1_res = fetch_animegojos_list(2135)
    s2_res = fetch_animegojos_list(2875)
    
    tv = get_tvmaze_show("The Angel Next Door Spoils Me Rotten")
    poster_src = tv['poster'] if tv and tv['poster'] else s1_res['poster']
    backdrop_src = tv['backdrop'] if tv and tv['backdrop'] else s1_res['poster']
    
    poster_path = download_image(poster_src, 'assets/posters/the-angel-next-door.jpg')
    backdrop_path = download_image(backdrop_src, 'assets/backdrops/the-angel-next-door.jpg')
    
    def process_season(res_data, season_num, season_name):
        eps = []
        for ep in res_data['episodes']:
            ep_num = ep['epNumber']
            match = tv['episodes'].get((season_num, ep_num)) if tv else None
            
            ep_title = f"ตอนที่ {ep_num}"
            orig_title = ""
            duration = "24 นาที"
            thumb_path = backdrop_path
            
            if match:
                orig_title = match.get('name', '')
                if orig_title:
                    ep_title = f"ตอนที่ {ep_num}: {orig_title}"
                if match.get('runtime'):
                    duration = f"{match['runtime']} นาที"
                if match.get('image', {}).get('medium'):
                    thumb_path = download_image(match['image']['medium'], f'assets/episodes/the-angel-next-door/s{season_num:02d}e{ep_num:02d}.jpg')
                    
            eps.append({
                'epNumber': ep_num,
                'dataNo': ep.get('dataNo', ''),
                'title': ep_title,
                'originalTitle': orig_title,
                'playerUrl': ep['playerUrl'],
                'label': ep.get('label', str(ep_num)),
                'duration': duration,
                'thumbnail': thumb_path,
                'thumbnailKind': 'episode-still' if thumb_path != backdrop_path else 'series-poster'
            })
        return {
            'seasonNumber': season_num,
            'seasonName': season_name,
            'listId': res_data['listId'],
            'sourceUrl': res_data['sourceUrl'],
            'episodes': eps
        }
        
    seasons = [
        process_season(s1_res, 1, 'ซีซั่น 1 (ซับไทย)'),
        process_season(s2_res, 2, 'ซีซั่น 2 (ซับไทย)')
    ]
    
    return {
        'id': 'the-angel-next-door',
        'type': 'anime',
        'title': 'The Angel Next Door Spoils Me Rotten',
        'thaiTitle': 'ขาดคุณนางฟ้าข้างห้องไป ผมคงมีชีวิตต่อไปไม่ได้อีกแล้ว',
        'year': '2023-2024',
        'rating': '8.8',
        'quality': 'Full HD',
        'status': '2 ซีซั่นจบ (24 ตอนครบ)',
        'tags': ['Romance', 'School', 'Slice of Life', 'ซับไทย'],
        'poster': poster_path,
        'backdrop': backdrop_path,
        'synopsis': 'ฟูจิมิยะ อามาเนะ เด็กหนุ่มมัธยมปลายผู้ใช้ชีวิตคนเดียวอย่างซอมซ่อ ได้แบ่งร่มให้นางฟ้าประจำโรงเรียน ชิอินะ มาฮิรุ ในวันที่ฝนตกหนัก นับจากวันนั้นความสัมพันธ์แปลกๆ ที่เธอเข้ามาช่วยดูแลอาหารการกินและทำความสะอาดห้องให้เขาก็ค่อยๆ เริ่มต้นขึ้น กลายเป็นเรื่องราวความรักสุดหวานละมุนที่ทำให้หัวใจพองโต',
        'seasons': seasons
    }

# 7. Build GATE (Anifume 907)
def build_item_gate():
    print("\n--- Building GATE (Anifume 907) ---")
    with open('/tmp/anifume_gate_episodes.json') as f:
        ep_data = json.load(f)
        
    tv = get_tvmaze_show("Gate")
    poster_src = tv['poster'] if tv and tv['poster'] else 'https://static.tvmaze.com/uploads/images/original_untouched/13/33958.jpg'
    backdrop_src = tv['backdrop'] if tv and tv['backdrop'] else 'https://static.tvmaze.com/uploads/images/original_untouched/220/551501.jpg'
    
    poster_path = download_image(poster_src, 'assets/posters/gate-jieitai.jpg')
    backdrop_path = download_image(backdrop_src, 'assets/backdrops/gate-jieitai.jpg')
    
    episodes = []
    for ep in ep_data:
        ep_num = ep['epNumber']
        match = tv['episodes'].get((1, ep_num)) if tv else None
        
        ep_title = f"ตอนที่ {ep_num}"
        orig_title = ""
        duration = "25 นาที"
        thumb_path = backdrop_path
        
        if match:
            orig_title = match.get('name', '')
            if orig_title:
                ep_title = f"ตอนที่ {ep_num}: {orig_title}"
            if match.get('runtime'):
                duration = f"{match['runtime']} นาที"
            if match.get('image', {}).get('medium'):
                thumb_path = download_image(match['image']['medium'], f'assets/episodes/gate-jieitai/s01e{ep_num:02d}.jpg')
                
        episodes.append({
            'epNumber': ep_num,
            'title': ep_title,
            'thaiTitle': ep.get('thaiTitle', f'ตอนที่ {ep_num}'),
            'originalTitle': orig_title,
            'playerUrl': ep['playerUrl'],
            'servers': ep.get('servers', []),
            'sourceUrl': ep['sourceUrl'],
            'duration': duration,
            'thumbnail': thumb_path,
            'thumbnailKind': 'episode-still' if thumb_path != backdrop_path else 'series-poster'
        })
        
    return {
        'id': 'gate-jieitai',
        'type': 'anime',
        'title': 'GATE: Jieitai Kanochi nite, Kaku Tatakaeri',
        'thaiTitle': 'GATE หน่วยรบตะลุยโลกต่างมิติ',
        'year': '2015-2016',
        'rating': '8.4',
        'quality': 'Full HD',
        'status': 'จบแล้ว (24 ตอนครบ)',
        'tags': ['Action', 'Adventure', 'Fantasy', 'Military', 'Isekai', 'ซับไทย'],
        'poster': poster_path,
        'backdrop': backdrop_path,
        'synopsis': 'ประตูมิติปริศนาสู่โลกแฟนตาซีได้เปิดขึ้นใจกลางย่านกินซ่า กรุงโตเกียว นำพากองทัพสัตว์ประหลาดและอัศวินจากต่างโลกเข้ามารุกราน กองกำลังป้องกันตนเองญี่ปุ่น (JSDF) นำโดยนายทหารหนุ่มโอตาคุ อิตามิ โยจิ จึงถูกส่งข้ามประตูมิติเพื่อสำรวจและสร้างความสัมพันธ์กับผู้คนในโลกใหม่ ท่ามกลางเวทมนตร์ มังกร และเอลฟ์',
        'seasons': [
            {
                'seasonNumber': 1,
                'seasonName': 'ซีซั่น 1 (24 ตอนจบ)',
                'sourceUrl': 'https://anifume.com/907',
                'episodes': episodes
            }
        ]
    }

# 8. Build Wednesday (Hubseries 2729 & 4083)
def build_item_wednesday():
    print("\n--- Building Wednesday (Hubseries) ---")
    with open('/tmp/wednesday_seasons.json') as f:
        wed_data = json.load(f)
        
    tv = get_tvmaze_show("Wednesday")
    poster_src = tv['poster'] if tv and tv['poster'] else 'https://hubserieshds.com/img/Wednesday-Season-1.webp'
    backdrop_src = tv['backdrop'] if tv and tv['backdrop'] else 'https://static.tvmaze.com/uploads/images/original_untouched/423/1059627.jpg'
    
    poster_path = download_image(poster_src, 'assets/posters/wednesday.jpg')
    backdrop_path = download_image(backdrop_src, 'assets/backdrops/wednesday.jpg')
    
    def process_season(raw_season, s_num, s_name):
        eps = []
        for ep in raw_season['episodes']:
            ep_num = ep['epNumber']
            match = tv['episodes'].get((s_num, ep_num)) if tv else None
            
            ep_title = f"ตอนที่ {ep_num}"
            orig_title = ""
            duration = "50 นาที"
            thumb_path = backdrop_path
            
            if match:
                orig_title = match.get('name', '')
                if orig_title:
                    ep_title = f"ตอนที่ {ep_num}: {orig_title}"
                if match.get('runtime'):
                    duration = f"{match['runtime']} นาที"
                if match.get('image', {}).get('medium'):
                    thumb_path = download_image(match['image']['medium'], f'assets/episodes/wednesday/s{s_num:02d}e{ep_num:02d}.jpg')
                    
            link_m = re.search(r'link=([^&]+)', ep['playerUrl'])
            link_uid = link_m.group(1) if link_m else ''
            servers = [
                {
                    'name': 'เซิร์ฟเวอร์หลัก (Native Full HD)',
                    'mediaUrl': f'nano-proxy/play2.php?uid={link_uid}' if link_uid else '',
                    'type': 'hls'
                },
                {
                    'name': 'เซิร์ฟเวอร์สำรอง (Proxy Embed)',
                    'embedUrl': f"proxy-player?url={urllib.parse.quote(ep['playerUrl'], safe='')}",
                    'isProxy': True
                },
                {
                    'name': 'ตัวเล่นสำรอง 2',
                    'embedUrl': f"proxy-player?url={urllib.parse.quote(f'https://nanoplayer.zip/video/sv2.php?link={link_uid}', safe='')}",
                    'isProxy': True
                }
            ] if link_uid else ep.get('servers', [])

            eps.append({
                'epNumber': ep_num,
                'dataNo': ep.get('dataNo', ''),
                'title': ep_title,
                'originalTitle': orig_title,
                'playerUrl': ep['playerUrl'],
                'mediaUrl': f'nano-proxy/play2.php?uid={link_uid}' if link_uid else '',
                'mediaType': 'hls' if link_uid else None,
                'servers': servers,
                'duration': duration,
                'thumbnail': thumb_path,
                'thumbnailKind': 'episode-still' if thumb_path != backdrop_path else 'series-poster'
            })
        return {
            'seasonNumber': s_num,
            'seasonName': s_name,
            'sourceUrl': raw_season['sourceUrl'],
            'episodes': eps
        }
        
    seasons = [
        process_season(wed_data['s1'], 1, 'ซีซั่น 1 (พากย์ไทย)'),
        process_season(wed_data['s2'], 2, 'ซีซั่น 2 (พากย์ไทย)')
    ]
    
    return {
        'id': 'wednesday',
        'type': 'series',
        'title': 'Wednesday',
        'thaiTitle': 'เวนส์เดย์ (Wednesday)',
        'year': '2022-2025',
        'rating': '8.8',
        'quality': 'Full HD',
        'status': '2 ซีซั่น (16 ตอน)',
        'tags': ['Mystery', 'Fantasy', 'Comedy', 'Supernatural', 'พากย์ไทย', 'ซีรีส์ฝรั่ง'],
        'poster': poster_path,
        'backdrop': backdrop_path,
        'synopsis': 'เรื่องราวการเติบโตและการสืบสวนคดีปริศนาของ เวนส์เดย์ แอดดัมส์ ทายาทสาวสุดแปลกแยกแห่งตระกูลแอดดัมส์ ในช่วงเวลาที่เธอเข้าเรียนที่สถาบันเนเวอร์มอร์ อคาเดมี่ เธอต้องควบคุมพลังจิตที่เพิ่งตื่นขึ้น ขัดขวางการสังหารหมู่อันน่าสะพรึงกลัว และไขปริศนาเหนือธรรมชาติที่พัวพันกับพ่อแม่ของเธอเมื่อ 25 ปีก่อน',
        'seasons': seasons
    }

if __name__ == '__main__':
    print("=== STARTING FULL ADDITION PIPELINE ===")
    
    # 1. Load existing data.js
    data_js_path = ROOT / 'data.js'
    source = data_js_path.read_text(encoding='utf-8')
    existing_data = json.JSONDecoder().raw_decode(source[source.index('['):])[0]
    print(f"Loaded existing dataset with {len(existing_data)} items")
    
    # Filter out existing entries if their IDs match our new items (for idempotency)
    new_ids = {
        'twenty-five-twenty-one', 
        'oh-boy-was-i-wrong-about-her', 
        'rich-girl-caretaker', 
        'the-angel-next-door', 
        'gate-jieitai', 
        'wednesday'
    }
    cleaned_existing = [it for it in existing_data if it['id'] not in new_ids]
    
    # Build new items
    i1 = build_item_twenty_five_twenty_one()
    i2 = build_item_oh_boy()
    i3 = build_item_rich_girl()
    i4 = build_item_angel_next_door()
    i5 = build_item_gate()
    i6 = build_item_wednesday()
    
    new_items = [i1, i2, i3, i4, i5, i6]
    
    # Insert new items at beginning or right after first flagship anime
    # Let's place them nicely in the catalog
    final_data = []
    # keep anime before HP movies
    non_hp = [it for it in cleaned_existing if not it['id'].startswith('harry-potter')]
    hp_items = [it for it in cleaned_existing if it['id'].startswith('harry-potter')]
    
    final_data = non_hp + new_items + hp_items
    print(f"\nFinal catalog items: {len(final_data)} items total")
    
    # Write to data.js
    header_comment = """/* ==========================================================================
   WatchMovie — Complete Content Database
   All Anime & Movie data scraped & structured for Dev wasurat
   Generated without database dependency
   ========================================================================== */
"""
    output_js = header_comment + f"const WATCH_DATA = {json.dumps(final_data, ensure_ascii=False, indent=2)};\n\nif (typeof window !== 'undefined') {{\n    window.WATCH_DATA = WATCH_DATA;\n}}\n"
    
    data_js_path.write_text(output_js, encoding='utf-8')
    print("SUCCESS: data.js updated successfully! File size:", data_js_path.stat().st_size)
