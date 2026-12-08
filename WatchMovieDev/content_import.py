#!/usr/bin/env python3
"""Build a reviewed import payload from source-recipes.json. Never writes data.js.
Usage: python3 content_import.py --out .cache/incoming.json [--offline]
Then review and run catalog_manager.py import, which owns backups and changelogs.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timezone
import hashlib
import json
from pathlib import Path
import re
import urllib.parse
import urllib.request
from source_intake import ROOT,CACHE,Fetcher,Document,canonical_url,inspect_page

PLAYER_HOSTS={'overmovies.nanaplayer.net','meeplayer.com','finplayer.meeplayer.com','video1.meeplayer.com'}
IMAGE_HOSTS={'www.overmovies.com','anifume.com','fairyanime.net','animeruka.com','image.tmdb.org','xn--62c1aesu6a0cxa4bdu9d.com','image.movie2freehd.com'}

def episode_identity(title, recipe, url=''):
    if recipe.get('episodePattern')=='demon':
        match=re.search(r'-(\d+)x(\d+)/',urllib.parse.unquote(url))
        if not match or int(match[1])!=recipe['seasonNumber']:raise ValueError('Unrecognized Demon Slayer episode')
        return int(match[2])
    if 'Road to Hero' in title:return 'ova-road-to-hero'
    special=re.search(r'\b(OVA|SP)\s*(?:ตอนที่\s*)?(\d+)',title,re.I)
    if special:return special[1].lower()+'-'+str(int(special[2]))
    match=re.search(r'ตอนที่\s*(\d+)',title)
    if not match:raise ValueError('Missing explicit episode number: '+title)
    number=int(match[1])+recipe.get('episodeOffset',0)
    if recipe.get('part2Offset') and re.search(r'Part\s*2',title,re.I):number+=recipe['part2Offset']
    return number

def option_embed(page,option,fetcher):
    origin='https://'+urllib.parse.urlsplit(page['url']).hostname
    form={'action':'doo_player_ajax','post':option['post'],'type':option['type'],'nume':option['number']}
    key=hashlib.sha256((page['url']+json.dumps(form,sort_keys=True)).encode()).hexdigest()[:16]
    file=fetcher.cache/(key+'.embed.json')
    if file.exists() and not fetcher.refresh:result=json.loads(file.read_text())
    else:
        if fetcher.offline:raise ValueError('Player response is not cached: '+page['url'])
        request=urllib.request.Request(origin+'/wp-admin/admin-ajax.php',data=urllib.parse.urlencode(form).encode(),headers={'User-Agent':'Mozilla/5.0','Referer':page['url'],'X-Requested-With':'XMLHttpRequest'})
        with urllib.request.urlopen(request,context=fetcher.context,timeout=30) as response:result=json.loads(response.read(128*1024))
        target=result.get('embed_url','');host=urllib.parse.urlsplit(target).hostname
        if host not in PLAYER_HOSTS or not target.startswith('https://'):raise ValueError('Unsupported player origin: '+str(host))
        # Store only public player identity, never response headers/cookies.
        result={'embed_url':target,'type':result.get('type')};file.write_text(json.dumps(result,ensure_ascii=False)+'\n')
    target=result.get('embed_url','')
    if urllib.parse.urlsplit(target).hostname not in PLAYER_HOSTS or not target.startswith('https://'):raise ValueError('Unsupported cached player origin')
    return target

def fairy_embed(episode_url,fetcher):
    video_id=re.fullmatch(r'/watch/([A-Za-z0-9]+)\.html',urllib.parse.urlsplit(episode_url).path)
    if not video_id:raise ValueError('Invalid FairyAnime watch page')
    body,_=fetcher.get('https://fairyanime.net/base/'+video_id[1]+'/')
    root=re.search(r"var\s+webmainapp\s*=\s*['\"](https://streaming\.tonytonychopper\.com/)['\"]",body)
    slug=re.search(r'var\s+slug\s*=\s*"([A-Za-z0-9]+)"',body)
    if not root or not slug:raise ValueError('Unknown FairyAnime player format')
    return root[1]+'playback/f/'+slug[1]+'/'

def image_file(url,item_id,fetcher):
    parts=urllib.parse.urlsplit(url)
    if parts.scheme!='https' or parts.hostname not in IMAGE_HOSTS:raise ValueError('Unreviewed image origin')
    prefix=ROOT/'assets'/'posters'/item_id
    for suffix in ['.jpg','.png','.webp']:
        candidate=prefix.with_suffix(suffix)
        if candidate.exists():return str(candidate.relative_to(ROOT))
    if fetcher.offline:raise ValueError('Image is not cached: '+item_id)
    request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0','Referer':'https://'+parts.hostname+'/'})
    with urllib.request.urlopen(request,context=fetcher.context,timeout=30) as response:
        data=response.read(8*1024*1024+1)
    if len(data)>8*1024*1024:raise ValueError('Image too large')
    suffix='.jpg' if data.startswith(b'\xff\xd8\xff') else '.png' if data.startswith(b'\x89PNG\r\n\x1a\n') else '.webp' if data.startswith(b'RIFF') and data[8:12]==b'WEBP' else None
    if not suffix:raise ValueError('Image response is not JPEG, PNG or WebP')
    prefix.parent.mkdir(parents=True,exist_ok=True);target=prefix.with_suffix(suffix);target.write_bytes(data)
    return str(target.relative_to(ROOT))

def native_server(episode_url,adapter,language,quality='720'):
    name='พากย์ไทย' if language.startswith('th') else 'ญี่ปุ่น / ซับไทย'
    if adapter=='anifume':
        query={'action':'anifume','episode':episode_url}
        if quality=='360':query['quality']='360'
        return {'name':name+' · '+quality+'p','mediaUrl':'proxy.php?'+urllib.parse.urlencode(query),'type':'mp4','sourceUrl':episode_url,'language':language}
    return {'name':name,'mediaUrl':'proxy.php?'+urllib.parse.urlencode({'action':'animeruka','episode':episode_url}),'type':'hls','sourceUrl':episode_url,'language':language}

def build_item(recipe,fetcher):
    item={k:v for k,v in recipe.items() if k!='collections'};seasons={};sources=[];artwork=[];issues=[]
    for collection in recipe['collections']:
        page=inspect_page(collection['url'],fetcher);artwork.append(page['image']);number=collection['seasonNumber'];adapter=collection['adapter']
        source={'provider':urllib.parse.urlsplit(page['url']).hostname,'url':page['url'],'verifiedAt':page['verifiedAt'],'status':'embedding-blocked' if recipe.get('availability')=='source-only' else 'listed'}
        sources.append(source)
        season=seasons.setdefault(number,{'seasonNumber':number,'seasonName':collection['seasonName'],'sourceUrl':page['url'],'episodes':[]})
        if item['type']=='movie':links=[{'url':page['url'],'title':'ภาพยนตร์เต็มเรื่อง'}]
        else:links=page['episodes']
        if not links:raise ValueError('Collection has no explicit episodes: '+page['url'])
        by_number={str(e['epNumber']):e for e in season['episodes']}
        for link in links:
            episode_url=link['url'];ep_no=1 if item['type']=='movie' else episode_identity(link['title'],collection,episode_url)
            language=collection['language']
            if language=='auto':language='th' if 'พากย์ไทย' in link['title'] else 'ja'
            if recipe.get('availability')=='source-only':
                servers=[{'name':'เปิดหน้าต้นทาง ↗','isPopout':True,'sourceUrl':episode_url,'language':language}]
            elif adapter in ('anifume','animeruka'):
                if adapter=='animeruka':
                    episode_page=inspect_page(episode_url,fetcher)
                    if not episode_page['players']:raise ValueError('Episode lacks player options: '+episode_url)
                servers=[native_server(episode_url,adapter,language)]
                if adapter=='anifume':servers.append(native_server(episode_url,adapter,language,'360'))
            elif adapter=='fairy-embed':servers=[{'name':'พากย์ไทย · FairyAnime','embedUrl':fairy_embed(episode_url,fetcher),'sourceUrl':episode_url,'language':language}]
            else:
                episode_page=page if item['type']=='movie' else inspect_page(episode_url,fetcher)
                if not episode_page['players']:raise ValueError('Episode lacks player options: '+episode_url)
                opt=episode_page['players'][0]
                embed_url=option_embed(episode_page,opt,fetcher)
                servers=[]
                mee_match=re.search(r'/play/([0-9a-f]{32,40})',embed_url)
                if collection.get('meeUid') or (adapter=='mee-hls' and mee_match):
                    uid=collection.get('meeUid') or mee_match[1]
                    servers.append({'name':(opt.get('title') or 'พากย์ไทย')+' · Native HLS','mediaUrl':'proxy.php?'+urllib.parse.urlencode({'action':'mee','uid':uid}),'type':'hls','sourceUrl':episode_url,'language':language})
                servers.append({'name':opt.get('title') or 'ตัวเล่นต้นทาง','embedUrl':embed_url,'sourceUrl':episode_url,'language':language})
            key=str(ep_no)
            if key not in by_number:
                title='ภาพยนตร์เต็มเรื่อง' if item['type']=='movie' else ('OVA: Road to Hero' if ep_no=='ova-road-to-hero' else str(ep_no).upper().replace('-',' ') if isinstance(ep_no,str) else 'ตอนที่ '+str(ep_no))
                ep={'epNumber':ep_no,'title':title,'sourceUrl':episode_url,'playerUrl':episode_url,'servers':[]}
                by_number[key]=ep;season['episodes'].append(ep)
            ep=by_number[key]
            for server in servers:
                if not any((s.get('mediaUrl') or s.get('embedUrl'))==(server.get('mediaUrl') or server.get('embedUrl')) for s in ep['servers']):ep['servers'].append(server)
        season['episodes'].sort(key=lambda e:(isinstance(e['epNumber'],str),e['epNumber'] if isinstance(e['epNumber'],int) else e['epNumber']))
    for season in seasons.values():
        for ep in season['episodes']:
            ep['servers'].sort(key=lambda s:(not s.get('language','').startswith('th'), '360' in s['name']))
    item['seasons']=list(seasons.values());item['sourceUrl']=sources[0]['url'];item['sources']=sources
    image=next((u for u in reversed(artwork) if u),'') if item['id']=='mushoku-tensei' else next((u for u in artwork if u),'')
    if not image:raise ValueError('Source has no artwork: '+item['id'])
    item['poster']=image_file(image,item['id'],fetcher);item['backdrop']=item['poster']
    count=sum(len(s['episodes']) for s in item['seasons'])
    unit='ช่วงเรื่อง' if item['id']=='demon-slayer' else 'ซีซั่น'
    item['status']=recipe.get('playbackNote') or (f"{len(seasons)} {unit} · {count} ตอนที่พบในต้นทาง" if item['type']!='movie' else 'ภาพยนตร์ · แหล่งเล่นจากต้นทาง')
    return item

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--manifest',type=Path,default=ROOT/'assets/metadata/source-recipes.json');p.add_argument('--out',type=Path,required=True);p.add_argument('--cache',type=Path,default=CACHE);p.add_argument('--offline',action='store_true');p.add_argument('--refresh',action='store_true');args=p.parse_args()
    manifest=json.loads(args.manifest.read_text());fetcher=Fetcher(args.cache,args.offline,args.refresh)
    ids=[r['id'] for r in manifest['items']]
    if any(not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',i) for i in ids):raise ValueError('Invalid canonical title ID')
    if len(ids)!=len(set(ids)):raise ValueError('Duplicate canonical title ID in manifest')
    # A failed collection aborts the staging file; never silently import a shortened scrape.
    with ThreadPoolExecutor(max_workers=3) as pool:items=list(pool.map(lambda recipe:build_item(recipe,fetcher),manifest['items']))
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(items,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps([{'id':i['id'],'seasons':len(i['seasons']),'episodes':sum(len(s['episodes']) for s in i['seasons']),'languages':sorted(set(s['language'] for season in i['seasons'] for ep in season['episodes'] for s in ep['servers']))} for i in items],ensure_ascii=False,indent=2))
if __name__=='__main__':main()
