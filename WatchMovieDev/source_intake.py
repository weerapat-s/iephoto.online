#!/usr/bin/env python3
"""Inspect reviewed source pages once; emit compact, portable JSON, never execute page scripts.
This tool stages evidence only. Use catalog_manager.py import for catalog mutations.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
import hashlib
import json
from pathlib import Path
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / '.cache' / 'source-import-20261020'
HOSTS = {'anifume.com', 'fairyanime.net', 'animeruka.com', 'www.overmovies.com', 'xn--62c1aesu6a0cxa4bdu9d.com', 'movie2freehd.com'}
USER_AGENT = 'Mozilla/5.0 (compatible; WatchMovieSourceReview/1.0)'
VOID = {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}

def canonical_url(url):
    parts = urllib.parse.urlsplit(str(url).strip())
    if parts.scheme != 'https' or parts.username or parts.password or parts.port:
        raise ValueError('Source must be an HTTPS page without credentials or custom port')
    host = (parts.hostname or '').encode('idna').decode().lower()
    path = urllib.parse.quote(urllib.parse.unquote(parts.path or '/'), safe='/-._~')
    query = urllib.parse.urlencode([(k,v) for k,v in urllib.parse.parse_qsl(parts.query) if k.lower() not in {'fbclid','gclid'} and not k.lower().startswith('utm_')])
    return urllib.parse.urlunsplit(('https',host,path,query,''))

class Element:
    def __init__(self, tag='', attrs=(), parent=None): self.tag=tag; self.attrs=dict(attrs); self.parent=parent; self.children=[]
    def all(self, tag=None, class_name=None):
        result=[]
        for child in self.children:
            if isinstance(child, Element):
                if (not tag or child.tag==tag) and (not class_name or class_name in child.attrs.get('class','').split()): result.append(child)
                result.extend(child.all(tag,class_name))
        return result
    def text(self):
        if self.tag in {'script','style','noscript'}:return ''
        return re.sub(r'\s+',' ',' '.join(c.text() if isinstance(c,Element) else c for c in self.children)).strip()
    def first(self, tag=None, class_name=None):return next(iter(self.all(tag,class_name)),None)

class Document(HTMLParser):
    def __init__(self, body):
        super().__init__(convert_charrefs=True); self.root=Element();self.current=self.root;self.feed(body)
    def handle_starttag(self,tag,attrs):
        node=Element(tag,attrs,self.current);self.current.children.append(node)
        if tag not in VOID:self.current=node
    def handle_startendtag(self,tag,attrs): self.handle_starttag(tag,attrs); self.handle_endtag(tag)
    def handle_endtag(self,tag):
        node=self.current
        while node.parent is not None:
            if node.tag==tag:self.current=node.parent;return
            node=node.parent
    def handle_data(self,data):self.current.children.append(data)

class Fetcher:
    def __init__(self, cache=CACHE, offline=False, refresh=False):
        self.cache=Path(cache);self.cache.mkdir(parents=True,exist_ok=True);self.offline=offline;self.refresh=refresh
        try:
            import certifi
            self.context=ssl.create_default_context(cafile=certifi.where())
        except ImportError:self.context=ssl.create_default_context()
    def get(self,url):
        url=canonical_url(url)
        if urllib.parse.urlsplit(url).hostname not in HOSTS:raise ValueError('Unreviewed source host')
        key=hashlib.sha256(url.encode()).hexdigest()[:16];file=self.cache/(key+'.html');meta=self.cache/(key+'.json')
        if file.exists() and meta.exists() and not self.refresh:
            info=json.loads(meta.read_text());return file.read_text(),info
        if self.offline:raise ValueError('Page is not cached: '+url)
        request=urllib.request.Request(url,headers={'User-Agent':USER_AGENT})
        try:
            with urllib.request.urlopen(request,context=self.context,timeout=30) as response:
                if urllib.parse.urlsplit(response.url).hostname not in HOSTS:raise ValueError('Unexpected source redirect')
                raw=response.read(4*1024*1024+1)
                if len(raw)>4*1024*1024:raise ValueError('Source page exceeds size limit')
                content_type=response.headers.get('Content-Type','');body=raw.decode('utf-8',errors='replace')
                info={'url':url,'finalUrl':canonical_url(response.url),'status':response.status,'fetchedAt':datetime.now(timezone.utc).isoformat(timespec='seconds'),'contentType':content_type,'sha256':hashlib.sha256(raw).hexdigest()}
                file.write_text(body);meta.write_text(json.dumps(info,ensure_ascii=False,indent=2)+'\n');return body,info
        except urllib.error.HTTPError as error:raise ValueError(f'HTTP {error.code}: {url}') from error

def text_of(node):return node.text() if node else ''
def inspect_page(url,fetcher):
    body,info=fetcher.get(url);url=info['finalUrl'];host=urllib.parse.urlsplit(url).hostname
    tree=Document(body).root
    meta={n.attrs.get('property') or n.attrs.get('name'):n.attrs.get('content','') for n in tree.all('meta')}
    links=[]
    for anchor in tree.all('a'):
        raw=anchor.attrs.get('href','')
        if not raw or raw.startswith(('#','javascript:','mailto:')):continue
        try:target=canonical_url(urllib.parse.urljoin(url,raw))
        except ValueError:continue
        if urllib.parse.urlsplit(target).hostname!=host:continue
        links.append({'url':target,'title':anchor.text()})
    result={'url':url,'title':text_of(tree.first('h1')) or meta.get('og:title') or text_of(tree.first('title')),'description':meta.get('og:description') or meta.get('description') or '',
            'image':meta.get('og:image') or '', 'episodes':[],'collections':[],'players':[],'verifiedAt':info.get('fetchedAt'),'pageHash':info.get('sha256')}
    if host=='anifume.com':
        title=tree.first(class_name='post-title');result['title']=text_of(title) or result['title']
        picture=tree.first(class_name='post-content-img');image=picture.first('img') if picture else None
        if image:result['image']=urllib.parse.urljoin(url,image.attrs.get('src',''))
        result['description']=text_of(tree.first(class_name='content-des')) or result['description']
        series=re.fullmatch(r'/([0-9]+)/?',urllib.parse.urlsplit(url).path)
        for link in links:
            path=urllib.parse.urlsplit(link['url']).path
            if series and re.fullmatch('/'+series[1]+r'/[A-Za-z0-9_-]+',path):result['episodes'].append(link)
            elif re.fullmatch(r'/[0-9]+',path) and link['title'] and ('ตอนที่' in link['title']):result['collections'].append(link)
    elif host=='fairyanime.net':
        result['episodes']=[link for link in links if re.fullmatch(r'/watch/[A-Za-z0-9]+\.html',urllib.parse.urlsplit(link['url']).path)]
        result['frames']=[urllib.parse.urljoin(url,n.attrs.get('src') or n.attrs.get('data-src') or '') for n in tree.all('iframe')]
    elif host=='animeruka.com':
        result['collections']=[link for link in links if '/anime/' in urllib.parse.urlsplit(link['url']).path]
        result['episodes']=[link for link in links if '/ep/' in urllib.parse.urlsplit(link['url']).path]
    elif host=='xn--62c1aesu6a0cxa4bdu9d.com':
        result['collections']=[link for link in links if re.search(r'/(seasons|movie)/.+',urllib.parse.urlsplit(link['url']).path)]
        result['episodes']=[link for link in links if re.search(r'/(ep|episode|episodes)/',urllib.parse.urlsplit(link['url']).path)]
    for n in tree.all(class_name='dooplay_player_option'):
        post=str(n.attrs.get('data-post',''));nume=str(n.attrs.get('data-nume',''))
        if not post.isdigit():continue
        if nume=='trailer':
            result.setdefault('trailers',[]).append({'post':post,'number':nume,'type':n.attrs.get('data-type'),'title':text_of(n.first(class_name='title'))})
            continue
        if not nume.isdigit():continue
        result['players'].append({'post':post,'number':nume,'type':n.attrs.get('data-type'),'title':text_of(n.first(class_name='title'))})
    for field in ['episodes','collections']:
        dedup={}
        for link in result[field]:
            # Keep the first non-empty label; duplicated poster/title links share one identity.
            if link['url'] not in dedup or not dedup[link['url']]['title']:dedup[link['url']]=link
        result[field]=list(dedup.values())
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('urls',nargs='*');p.add_argument('--urls-file',type=Path);p.add_argument('--out',type=Path,required=True);p.add_argument('--cache',type=Path,default=CACHE);p.add_argument('--offline',action='store_true');p.add_argument('--refresh',action='store_true');args=p.parse_args()
    urls=args.urls+(json.loads(args.urls_file.read_text()) if args.urls_file else [])
    urls=list(dict.fromkeys(canonical_url(u) for u in urls));fetcher=Fetcher(args.cache,args.offline,args.refresh)
    def inspect(url):
        try:return inspect_page(url,fetcher)
        except Exception as error:return {'url':url,'error':str(error)}
    with ThreadPoolExecutor(max_workers=3) as pool:results=list(pool.map(inspect,urls))
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps([{'url':r['url'],'title':r.get('title'),'episodes':len(r.get('episodes',[])),'collections':len(r.get('collections',[])),'players':len(r.get('players',[])),**({'error':r['error']} if 'error'in r else {})} for r in results],ensure_ascii=False,indent=2))
if __name__=='__main__':main()
