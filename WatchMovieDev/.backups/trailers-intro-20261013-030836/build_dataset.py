import urllib.request, urllib.parse, re, ssl, json, time, os

ctx = ssl._create_unverified_context()

def fetch_anime_list(list_id):
    url = f'https://animegojos.com/list/{list_id}/'
    print(f'Fetching Anime {list_id}...')
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
        html = urllib.request.urlopen(req, timeout=15, context=ctx).read().decode('utf-8', errors='ignore')
    except Exception as e:
        print(f'Error fetching {list_id}: {e}')
        return None

    title_m = re.search(r'<title>([^<]+)</title>', html)
    raw_title = title_m.group(1).replace(' - ANIMEGOJO', '').strip() if title_m else f'Anime {list_id}'
    
    og_img = re.search(r'property=[\"\']og:image[\"\']\s*content=[\"\']([^\"\']+)[\"\']', html)
    poster = og_img.group(1) if og_img else ''
    if poster.startswith('/'):
        poster = 'https://animegojos.com' + poster
        
    og_desc = re.search(r'property=[\"\']og:description[\"\']\s*content=[\"\']([^\"\']+)[\"\']', html)
    desc = og_desc.group(1).strip() if og_desc else ''

    # decode PVEPS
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

    print(f'   Anime {list_id}: {len(ep_items)} episodes found')
    return {
        'listId': list_id,
        'title': raw_title,
        'poster': poster,
        'description': desc,
        'episodes': ep_items,
        'sourceUrl': url
    }

def fetch_hp_movie(url, num):
    print(f'Fetching HP Movie {num}: {url}...')
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        html = urllib.request.urlopen(req, timeout=15, context=ctx).read().decode('utf-8', errors='ignore')
    except Exception as e:
        print(f'Error fetching HP {num}: {e}')
        return None

    title_m = re.search(r'<title>([^<]+)</title>', html)
    raw_title = title_m.group(1).replace(' - ดูหนังออนไลน์', '').strip() if title_m else f'Harry Potter {num}'
    
    poster_m = re.search(r'<div class=[\"\']poster[\"\']>\s*<img[^>]*src=[\"\']([^\"\']+)[\"\']', html)
    og_img = re.search(r'property=[\"\']og:image[\"\']\s*content=[\"\']([^\"\']+)[\"\']', html)
    og_desc = re.search(r'property=[\"\']og:description[\"\']\s*content=[\"\']([^\"\']+)[\"\']', html)
    
    poster = poster_m.group(1) if poster_m else (og_img.group(1) if og_img else '')
    backdrop = og_img.group(1) if og_img else poster
    desc = og_desc.group(1).strip() if og_desc else ''
    
    post_m = re.search(r'data-post=[\"\'](\d+)[\"\']', html)
    post_id = post_m.group(1) if post_m else None
    
    options = []
    opt_matches = re.findall(r'<li[^>]*class=[\"\'][^\"\']*dooplay_player_option[^\"\']*[\"\'][^>]*data-nume=[\"\'](\d+)[\"\'][^>]*>([\s\S]*?)</li>', html)
    for nume, opt_html in opt_matches:
        title_tag = re.search(r'<span class=[\"\']title[\"\']>([^<]+)</span>', opt_html)
        opt_name = title_tag.group(1).strip() if title_tag else f'Server {nume}'
        try:
            ajax_data = urllib.parse.urlencode({
                'action': 'doo_player_ajax',
                'post': post_id,
                'nume': nume,
                'type': 'movie'
            }).encode('utf-8')
            ajax_req = urllib.request.Request('https://xn--m3caztad1ecc6e8fe9g7bk.com/wp-admin/admin-ajax.php', 
                                              data=ajax_data, 
                                              headers={'User-Agent': 'Mozilla/5.0', 'Referer': url})
            ajax_res = urllib.request.urlopen(ajax_req, timeout=10, context=ctx).read().decode('utf-8', errors='ignore')
            res_json = json.loads(ajax_res)
            embed_url = res_json.get('embed_url')
            if embed_url:
                options.append({
                    'server': nume,
                    'name': opt_name,
                    'embedUrl': embed_url
                })
        except Exception as e:
            pass
            
    print(f'   HP {num}: {len(options)} options')
    return {
        'num': num,
        'postId': post_id,
        'title': raw_title,
        'poster': poster,
        'backdrop': backdrop,
        'description': desc,
        'options': options,
        'url': url
    }

print("=== STARTING FULL HARVEST ===")

anime_groups = [
    {
        'id': 'rick-and-morty',
        'type': 'anime',
        'title': 'Rick and Morty',
        'thaiTitle': 'ริค แอนด์ มอร์ตี้',
        'year': '2013-2023',
        'rating': '9.1',
        'quality': 'Full HD',
        'status': 'จบแล้ว (7 ซีซั่นครบทุกตอน)',
        'tags': ['Sci-Fi', 'Comedy', 'Adventure', 'Animation', 'พากย์ไทย'],
        'backdrop': 'https://image.tmdb.org/t/p/w1280/8t3rM949Qqv1T8mIStXW9v5U0qf.jpg',
        'synopsis': 'การผจญภัยสุดบ้าคลั่งข้ามมิติของ ริค ซานเชซ นักวิทยาศาสตร์อัจฉริยะขี้เมาผู้เห็นแก่ตัว กับ มอร์ตี้ สมิธ หลานชายขี้กังวลของเขา ทั้งคู่ต้องเดินทางท่องอวกาศและมิติคู่ขนาน พบเจอกับสิ่งมีชีวิตประหลาดและปัญหาความวุ่นวายระดับจักรวาล',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 2003),
            (2, 'ซีซั่น 2 (พากย์ไทย)', 2004),
            (3, 'ซีซั่น 3 (พากย์ไทย)', 2005),
            (4, 'ซีซั่น 4 (พากย์ไทย)', 2006),
            (5, 'ซีซั่น 5 (พากย์ไทย)', 2007),
            (6, 'ซีซั่น 6 (พากย์ไทย)', 2008),
            (7, 'ซีซั่น 7 (พากย์ไทย)', 2009)
        ]
    },
    {
        'id': 'kaiju-no-8',
        'type': 'anime',
        'title': 'Kaiju No. 8',
        'thaiTitle': 'ไคจูหมายเลข 8 (Kaijuu 8-gou)',
        'year': '2024-2025',
        'rating': '8.6',
        'quality': 'Full HD',
        'status': '2 ซีซั่นจบ',
        'tags': ['Action', 'Sci-Fi', 'Supernatural', 'พากย์ไทย', 'ซับไทย'],
        'backdrop': 'https://image.tmdb.org/t/p/w1280/299vP50m421H3XvGf3zIu33gJ4T.jpg',
        'synopsis': 'ในประเทศญี่ปุ่นที่ถูกคุกคามด้วยเหล่าไคจู คาฟคา ฮิบิโนะ ชายวัย 32 ปีผู้มีความฝันอยากเข้าร่วมกองกำลังป้องกันไคจูแต่ล้มเหลว จนกระทั่งวันหนึ่งเกิดเหตุการณ์ไม่คาดฝันเมื่อมีไคจูขนาดเล็กบินเข้าไปในปากของเขา ทำให้เขากลายร่างเป็นไคจูที่มีพลังมหาศาล และกลายเป็นไคจูหมายเลข 8!',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 2019),
            (2, 'ซีซั่น 2 (ซับไทย)', 2548)
        ]
    },
    {
        'id': 'jigokuraku',
        'type': 'anime',
        'title': 'Hell’s Paradise (Jigokuraku)',
        'thaiTitle': 'สุขาวดีอเวจี',
        'year': '2023-2024',
        'rating': '8.4',
        'quality': 'Full HD',
        'status': '2 ซีซั่นจบ',
        'tags': ['Action', 'Fantasy', 'Dark Fantasy', 'พากย์ไทย'],
        'backdrop': 'https://image.tmdb.org/t/p/w1280/yYl2iU889o8Q2G0b0T4J8i1o8G1.jpg',
        'synopsis': 'กาบิมารุ นินจาผู้ว่างเปล่าแห่งอิวะงาคุเระ ผู้ถูกตัดสินประหารชีวิตแต่กลับไม่มีอาวุธใดสังหารเขาได้ เขาได้รับข้อเสนอให้เดินทางไปยังเกาะลึกลับชินเซนเคียวเพื่อค้นหายาอายุวัฒนะแลกกับการอภัยโทษ แต่ทว่าเกาะแห่งนั้นเต็มไปด้วยสิ่งมีชีวิตวิปลาสและความตายที่รอคอยอยู่',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 2678),
            (2, 'ซีซั่น 2 (พากย์ไทย)', 2774)
        ]
    },
    {
        'id': 'spy-x-family',
        'type': 'anime',
        'title': 'SPY x FAMILY',
        'thaiTitle': 'สปาย × แฟมิลี',
        'year': '2022-2024',
        'rating': '8.7',
        'quality': 'Full HD',
        'status': '3 ซีซั่นครบ',
        'tags': ['Action', 'Comedy', 'Shounen', 'พากย์ไทย'],
        'backdrop': 'https://image.tmdb.org/t/p/w1280/nTvM4mhqZlwhIlMCiCjg6m4oWpZ.jpg',
        'synopsis': 'สุดยอดสปายรหัส ทไวไลท์ ได้รับภารกิจลับสุดยอดสร้างครอบครัวปลอมๆ เพื่อเข้าถึงเป้าหมาย แต่ลูกสาวที่เขารับเลี้ยงดันเป็นผู้มีพลังจิตอ่านใจคนได้ และภรรยาที่แต่งงานด้วยกลับเป็นมือสังหารมืออาชีพ! เรื่องราวครอบครัวจอมปลอมสุดฮาและอบอุ่นจึงเริ่มต้นขึ้น',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 2666),
            (2, 'ซีซั่น 2 (พากย์ไทย)', 2667),
            (3, 'ซีซั่น 3 (พากย์ไทย)', 2665)
        ]
    },
    {
        'id': 'kusuriya-no-hitorigoto',
        'type': 'anime',
        'title': 'The Apothecary Diaries',
        'thaiTitle': 'สืบคดีปริศนา หมอยาตำรับโคมแดง',
        'year': '2023-2025',
        'rating': '8.8',
        'quality': 'Full HD',
        'status': '3 ซีซั่น (ซีซั่น 3 กำลังอัปเดต)',
        'tags': ['Mystery', 'Historical', 'Drama', 'พากย์ไทย'],
        'backdrop': 'https://image.tmdb.org/t/p/w1280/vGv6e3g7M0m0L3m3r3h7x1k0f9P.jpg',
        'synopsis': 'เมาเมา หญิงสาวนักปรุงยาจากย่านโคมแดง ถูกลักพาตัวเข้ามาทำงานเป็นนางกำนัลในวังหลัง ด้วยความอยากรู้อยากเห็นและความรอบรู้เรื่องสมุนไพรและยาพิษ เธอได้เข้าไปพัวพันกับการคลี่คลายปริศนาการลอบวางยาและความลับอันดำมืดในวัง จนเตะตา จินชิ ขันทีหนุ่มรูปงาม',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 2197),
            (2, 'ซีซั่น 2 (พากย์ไทย)', 2579),
            (3, 'ซีซั่น 3 (พากย์ไทย - รอต่อ)', 3121)
        ]
    },
    {
        'id': 'chainsmoker-cat',
        'type': 'anime',
        'title': 'Chainsmoker Cat',
        'thaiTitle': 'แมวสาวอมควัน (Chainsmoker Cat)',
        'year': '2024',
        'rating': '8.0',
        'quality': 'Full HD',
        'status': 'จบแล้ว (11 ตอน)',
        'tags': ['Comedy', 'Slice of Life', 'พากย์ไทย'],
        'backdrop': 'https://animegojos.com/img/3081-chainsmoker-cat.webp',
        'synopsis': 'เรื่องราวสุดชิลล์และน่ารักปนกวนของแมวสาวผู้มีเอกลักษณ์ประจำตัวในการอมควัน กับมิตรภาพและชีวิตประจำวันสุดฮาที่จะทำให้คุณตกหลุมรัก',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 3081)
        ]
    },
    {
        'id': 'hanaori-san',
        'type': 'anime',
        'title': 'Hanaori-san Still Wants to Fight in the Next Life',
        'thaiTitle': 'คุณฮานาโอริเกิดใหม่ครั้งนี้ก็ขอมีเรื่อง',
        'year': '2024',
        'rating': '8.1',
        'quality': 'Full HD',
        'status': 'จบแล้ว (12 ตอน)',
        'tags': ['Action', 'Comedy', 'Isekai', 'ซับไทย'],
        'backdrop': 'https://animegojos.com/img/3067-hanaori-san-still-wants-to-fight-in-the-next-life.webp',
        'synopsis': 'Hanaori-san wa Tensei shitemo Kenka ga Shitai เมื่ออดีตนักสู้เลือดร้อนได้มาเกิดใหม่ในโลกปัจจุบัน แต่สัญชาตญาณความชอบมีเรื่องและความแข็งแกร่งยังคงอยู่ นำพาไปสู่เรื่องราวการต่อสู้สุดมันส์และความตลกขบขัน',
        'lists': [
            (1, 'ซีซั่น 1 (ซับไทย)', 3067)
        ]
    },
    {
        'id': 'oh-boy-was-i-wrong-about-her',
        'type': 'anime',
        'title': 'Oh Boy, Was I Wrong About Her',
        'thaiTitle': 'เพื่อนสมัยเด็กที่เคยคิดว่าเป็นผู้ชายดันกลายเป็นสาวสวยในโรงเรียนใหม่',
        'year': '2024',
        'rating': '8.2',
        'quality': 'Full HD',
        'status': 'จบแล้ว (11 ตอนครบ)',
        'tags': ['Romance', 'Comedy', 'School', 'พากย์ไทย'],
        'backdrop': 'assets/backdrops/oh-boy-was-i-wrong-about-her.jpg',
        'synopsis': 'เรื่องราวความรักสุดอลเวง เมื่อเพื่อนสมัยเด็กที่เคยคิดว่าเป็นเด็กผู้ชายมาตลอด กลับกลายมาเป็นสาวสวยสุดน่ารักในโรงเรียนมัธยมปลายแห่งใหม่ ความสัมพันธ์สุดน่ารักและชวนใจเต้นจึงเริ่มต้นขึ้น',
        'lists': [
            (1, 'ซีซั่น 1 (พากย์ไทย)', 3098)
        ]
    },
    {
        'id': 'rich-girl-caretaker',
        'type': 'anime',
        'title': "Rich Girl Caretaker: I'm Secretly the Caregiver of the Most Popular Girl in This Rich Kid School",
        'thaiTitle': 'ผู้ดูแลเด็กสาว: ผมกลายเป็นผู้ดูแลแบบลับ ๆ ของคุณหนู ฯ',
        'year': '2024',
        'rating': '8.3',
        'quality': 'Full HD',
        'status': 'จบแล้ว (12 ตอนครบ)',
        'tags': ['Romance', 'Comedy', 'School', 'ซับไทย'],
        'backdrop': 'assets/backdrops/rich-girl-caretaker.jpg',
        'synopsis': 'เรื่องราวของชายหนุ่มธรรมดาที่ต้องกลายมาเป็นผู้ดูแลแบบลับๆ ให้กับคุณหนูสาวสวยผู้โด่งดังและสมบูรณ์แบบที่สุดในโรงเรียนของเหล่าลูกคนรวย ความใกล้ชิดนำไปสู่ความผูกพันและเรื่องราวสุดโรแมนติกคอมเมดี้',
        'lists': [
            (1, 'ซีซั่น 1 (ซับไทย)', 3027)
        ]
    },
    {
        'id': 'the-angel-next-door',
        'type': 'anime',
        'title': 'The Angel Next Door Spoils Me Rotten',
        'thaiTitle': 'ขาดคุณนางฟ้าข้างห้องไป ผมคงมีชีวิตต่อไปไม่ได้อีกแล้ว',
        'year': '2023-2024',
        'rating': '8.8',
        'quality': 'Full HD',
        'status': '2 ซีซั่นจบ (24 ตอนครบ)',
        'tags': ['Romance', 'School', 'Slice of Life', 'ซับไทย'],
        'backdrop': 'assets/backdrops/the-angel-next-door.jpg',
        'synopsis': 'ฟูจิมิยะ อามาเนะ เด็กหนุ่มมัธยมปลายผู้ใช้ชีวิตคนเดียวอย่างซอมซ่อ ได้แบ่งร่มให้นางฟ้าประจำโรงเรียน ชิอินะ มาฮิรุ ในวันที่ฝนตกหนัก นับจากวันนั้นความสัมพันธ์แปลกๆ ที่เธอเข้ามาช่วยดูแลอาหารการกินและทำความสะอาดห้องให้เขาก็ค่อยๆ เริ่มต้นขึ้น กลายเป็นเรื่องราวความรักสุดหวานละมุนที่ทำให้หัวใจพองโต',
        'lists': [
            (1, 'ซีซั่น 1 (ซับไทย)', 2135),
            (2, 'ซีซั่น 2 (ซับไทย)', 2875)
        ]
    }
]

DATA_OUTPUT = []

for group in anime_groups:
    print(f"\nProcessing {group['title']}...")
    seasons_data = []
    main_poster = None
    
    for s_num, s_name, list_id in group['lists']:
        res = fetch_anime_list(list_id)
        if res:
            if not main_poster and res['poster']:
                main_poster = res['poster']
            seasons_data.append({
                'seasonNumber': s_num,
                'seasonName': s_name,
                'listId': list_id,
                'sourceUrl': res['sourceUrl'],
                'episodes': res['episodes']
            })
        time.sleep(0.3)
        
    group_entry = {
        'id': group['id'],
        'type': 'anime',
        'title': group['title'],
        'thaiTitle': group['thaiTitle'],
        'year': group['year'],
        'rating': group['rating'],
        'quality': group['quality'],
        'status': group['status'],
        'tags': group['tags'],
        'poster': main_poster if main_poster else f"https://animegojos.com/img/{group['lists'][0][2]}.webp",
        'backdrop': group['backdrop'],
        'synopsis': group['synopsis'],
        'seasons': seasons_data
    }
    DATA_OUTPUT.append(group_entry)

# Now Process Harry Potter movies
hp_urls = [
    (1, 'ภาค 1: แฮร์รี่ พอตเตอร์กับศิลาอาถรรพ์ (2001)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-philosophers-stone/', '2001'),
    (2, 'ภาค 2: แฮร์รี่ พอตเตอร์กับห้องแห่งความลับ (2002)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-chamber-of-secrets/', '2002'),
    (3, 'ภาค 3: แฮร์รี่ พอตเตอร์กับนักโทษแห่งอัซคาบัน (2004)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-prisoner-of-azkaban/', '2004'),
    (4, 'ภาค 4: แฮร์รี่ พอตเตอร์กับถ้วยอัคนี (2005)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-goblet-of-fire/', '2005'),
    (5, 'ภาค 5: แฮร์รี่ พอตเตอร์กับภาคีนกฟีนิกซ์ (2007)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-order-of-the-phoenix/', '2007'),
    (6, 'ภาค 6: แฮร์รี่ พอตเตอร์กับเจ้าชายเลือดผสม (2009)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-half-blood-prince/', '2009'),
    (7, 'ภาค 7.1: แฮร์รี่ พอตเตอร์กับเครื่องรางยมทูต ภาค 1 (2010)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-deathly-hallows-part-1/', '2010'),
    (8, 'ภาค 7.2: แฮร์รี่ พอตเตอร์กับเครื่องรางยมทูต ภาค 2 (2011)', 'https://xn--m3caztad1ecc6e8fe9g7bk.com/movie/harry-potter-and-the-deathly-hallows-part-2/', '2011')
]

hp_movies_data = []
hp_episodes = []

for num, title, url, year in hp_urls:
    res = fetch_hp_movie(url, num)
    if res:
        hp_movies_data.append(res)
        primary_player = res['options'][0]['embedUrl'] if res['options'] else ''
        hp_episodes.append({
            'epNumber': num,
            'title': title,
            'playerUrl': primary_player,
            'servers': res['options'],
            'poster': res['poster'],
            'backdrop': res['backdrop'],
            'description': res['description'],
            'sourceUrl': url,
            'year': year
        })
    time.sleep(0.3)

# 1. Create the unified Harry Potter Collection franchise (for seamless marathon play Part 1 -> Part 8)
hp_collection = {
    'id': 'harry-potter',
    'type': 'movie',
    'title': 'Harry Potter (Complete 1-8 Collection)',
    'thaiTitle': 'แฮร์รี่ พอตเตอร์ (ภาค 1 - 7.2 ครบทุกภาค)',
    'year': '2001-2011',
    'rating': '8.9',
    'quality': '4K / Full HD',
    'status': 'ครบทั้ง 8 ภาคจบ',
    'tags': ['Fantasy', 'Adventure', 'Magic', 'Family', 'พากย์ไทย', 'ซับไทย'],
    'poster': hp_movies_data[0]['poster'] if hp_movies_data else 'https://xn--m3caztad1ecc6e8fe9g7bk.com/wp-content/uploads/2001/11/Harry-Potter-season-1.jpg.webp',
    'backdrop': 'https://image.tmdb.org/t/p/w1280/hziiv14OpD73u9gAak4XDDfBKa2.jpg',
    'synopsis': 'มหากาพย์เวทมนตร์แห่งยุค แฮร์รี่ พอตเตอร์ เด็กชายผู้รอดชีวิตจากการโจมตีของลอร์ดโวลเดอมอร์ ได้รับจดหมายเชิญเข้าเรียนที่โรงเรียนคาถาพ่อมดแม่มดและเวทมนตร์ศาสตร์ฮอกวอตส์ และร่วมผจญภัยอันตรายกับเพื่อนรัก รอน วีสลีย์ และ เฮอร์ไมโอนี่ เกรนเจอร์ ตลอดทั้ง 8 ภาคตั้งแต่ปี 1 จนถึงสงครามฮอกวอตส์ครั้งสุดท้าย!',
    'seasons': [
        {
            'seasonNumber': 1,
            'seasonName': 'ภาพยนตร์ภาค 1 - 7.2 (8 ภาคจบ)',
            'episodes': hp_episodes
        }
    ]
}
DATA_OUTPUT.append(hp_collection)

# 2. Also add each individual Harry Potter movie to the catalogue for quick direct viewing
for ep in hp_episodes:
    num = ep['epNumber']
    hp_single = {
        'id': f'harry-potter-{num}',
        'type': 'movie',
        'title': f'Harry Potter {num}',
        'thaiTitle': ep['title'],
        'year': ep['year'],
        'rating': '8.5',
        'quality': 'Full HD',
        'status': 'ภาพยนตร์เต็มเรื่อง',
        'tags': ['Fantasy', 'Adventure', 'พากย์ไทย', 'ซับไทย'],
        'poster': ep['poster'],
        'backdrop': ep['backdrop'],
        'synopsis': ep['description'] if ep['description'] else hp_collection['synopsis'],
        'seasons': [
            {
                'seasonNumber': 1,
                'seasonName': 'ตัวเล่น & เซิร์ฟเวอร์',
                'episodes': [
                    {
                        'epNumber': 1,
                        'title': ep['title'],
                        'playerUrl': ep['playerUrl'],
                        'servers': ep['servers'],
                        'sourceUrl': ep['sourceUrl']
                    }
                ]
            }
        ]
    }
    DATA_OUTPUT.append(hp_single)

# 3. Add newly added series & anime: Twenty Five Twenty One, GATE, and Wednesday
try:
    from add_new_movies import (
        build_item_twenty_five_twenty_one,
        build_item_gate,
        build_item_wednesday
    )
    print("\nProcessing Twenty Five Twenty One, GATE, and Wednesday...")
    DATA_OUTPUT.append(build_item_twenty_five_twenty_one())
    DATA_OUTPUT.append(build_item_gate())
    DATA_OUTPUT.append(build_item_wednesday())
except Exception as e:
    print("Notice: Error building extra items:", e)

print(f"\nTotal Catalog Items: {len(DATA_OUTPUT)}")

# Output data.js
js_code = f"""/* ==========================================================================
   WatchMovie — Complete Content Database
   All Anime & Movie data scraped & structured for Dev wasurat
   Generated without database dependency
   ========================================================================== */

const WATCH_DATA = {json.dumps(DATA_OUTPUT, ensure_ascii=False, indent=2)};

// Expose globally
if (typeof window !== 'undefined') {{
    window.WATCH_DATA = WATCH_DATA;
}}
"""

with open('/Users/wasuratsomdet/Downloads/WatchMovieDev/data.js', 'w', encoding='utf-8') as f:
    f.write(js_code)

print("SUCCESS: data.js written successfully! Size:", os.path.getsize('/Users/wasuratsomdet/Downloads/WatchMovieDev/data.js'))
