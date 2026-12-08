const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('app.js', 'utf8');
function functionSource(name, next) {
    return source.slice(source.indexOf(`    function ${name}(`), source.indexOf(next, source.indexOf(`    function ${name}(`)));
}
function authFixture({ uid = 'same-account', section = 'detail', locked = false, hash = '#detail' } = {}) {
    const calls = [], elements = new Map();
    const classList = {
        contains: () => locked,
        toggle(_, value) { locked = value; }
    };
    const context = {
        state: { storageUserId: uid, currentSection: section, isPlaying: true },
        document: { body: { classList }, getElementById(id) {
            if (!elements.has(id)) elements.set(id, { value: 'password' });
            return elements.get(id);
        }, querySelector: () => ({}) },
        location: { pathname: '/WatchMovieDev/', hash },
        history: { replaceState: (...args) => calls.push(['hash', ...args]) },
        activateAccountStorage(user) { if (context.state.storageUserId !== user.uid) { calls.push(['account']); context.state.storageUserId = user.uid; } },
        switchSection: section => calls.push(['section', section]),
        persistPlaybackProgress: () => calls.push(['persist']),
        playback: { stop: () => calls.push(['stop']) },
        cancelAutoNextCountdown: () => calls.push(['countdown']),
        closeEpisodeDropdown() {}, exitCinemaMode() {}
    };
    vm.createContext(context);
    vm.runInContext(functionSource('applyLoginState', '    function showLoginMessage'), context);
    return { context, calls };
}
test('repeated Firebase notification for current account keeps the player open', () => {
    const f = authFixture();
    f.context.applyLoginState({uid:'same-account'});
    f.context.applyLoginState({uid:'same-account'});
    assert.deepEqual(f.calls, []);
    assert.equal(f.context.state.currentSection, 'detail');
    assert.equal(f.context.state.isPlaying, true);
});
test('sign-in and account switch still return to home', () => {
    for (const options of [{uid:null,locked:true,hash:'#login'}, {uid:'other-account'}]) {
        const f = authFixture(options); f.context.applyLoginState({uid:'same-account'});
        assert.ok(f.calls.some(c => c[0] === 'account'));
        assert.ok(f.calls.some(c => c[0] === 'section' && c[1] === 'home'));
    }
});
test('sign-out stops playback and locks the page', () => {
    const f = authFixture(); f.context.applyLoginState(null);
    assert.ok(f.calls.some(c => c[0] === 'stop'));
    assert.equal(f.context.state.storageUserId, null);
    assert.equal(f.context.state.isPlaying, false);
    assert.equal(f.context.document.getElementById('mainContent').inert, true);
});
test('new arrivals deep link survives sign-in and is consumed once', () => {
    const f = authFixture({ uid: null, locked: true, hash: '#new' });
    f.context.state.pendingSection = 'new';
    f.context.applyLoginState(null);
    assert.equal(f.context.state.pendingSection, 'new');
    f.context.applyLoginState({ uid: 'same-account' });
    assert.ok(f.calls.some(c => c[0] === 'section' && c[1] === 'new'));
    assert.equal(f.context.state.pendingSection, null);
});
test('guest mode unlocks the page and scopes local storage without requiring login', () => {
    const f = authFixture({ uid: null, locked: true, hash: '' });
    f.context.applyLoginState({ uid: 'guest', isGuest: true });
    assert.equal(f.context.state.storageUserId, 'guest');
    assert.equal(f.context.document.getElementById('loginScreen').hidden, true);
    assert.equal(f.context.document.getElementById('mainContent').inert, false);
    assert.equal(f.context.document.body.classList.contains('auth-required'), false);
    assert.ok(f.calls.some(c => c[0] === 'account'));
});
function artworkFixture() {
    const images = [], listeners = {};
    const context = { URL, location:{href:'https://example.com/WatchMovieDev/',origin:'https://example.com'}, getAppPath:p=>'/WatchMovieDev/'+p,
        Image: class { constructor() { images.push(this); } },
        document:{addEventListener:(type,callback)=>listeners[type]=callback} };
    vm.createContext(context);
    vm.runInContext(functionSource('artworkCandidates', '    // ===== Load Dataset ====='), context);
    return {context, images, listeners};
}
test('failed hero image retries once then uses poster, without stale slides overwriting it', () => {
    const f = artworkFixture(), element={style:{}};
    f.context.setArtworkBackground(element,'assets/broken.jpg','assets/poster.jpg');
    f.images[0].onerror(); assert.match(f.images[1].src,/wm_artwork_retry=1/);
    f.images[1].onerror(); assert.match(f.images[2].src,/poster.jpg$/);
    f.images[2].onload(); assert.match(element.style.backgroundImage,/poster.jpg/);
    f.context.setArtworkBackground(element,'assets/next.jpg','assets/poster.jpg');
    f.images[3].onload(); f.images[2].onload();
    assert.match(element.style.backgroundImage,/next.jpg/);
});
test('tile image recovery retries and falls back without an error loop', () => {
    const f=artworkFixture(); f.context.setupArtworkRecovery();
    const image={tagName:'IMG',src:'https://example.com/WatchMovieDev/assets/broken.jpg',dataset:{}};
    f.listeners.error({target:image}); assert.match(image.src,/wm_artwork_retry=1/);
    f.listeners.error({target:image}); assert.match(image.src,/artwork-fallback.svg$/);
    const fallback=image.src; f.listeners.error({target:image}); assert.equal(image.src,fallback);
});
test('episode pop-out opens the exact episode page before the series page', () => {
    const opened = [];
    const context = { state:{currentItem:{seasons:[{sourceUrl:'https://old.example/series/',episodes:[{epNumber:7,title:'ตอนที่ 7',sourceUrl:'https://www.seriedayz.com/twenty-five-twenty-one-ep-7/'}]}]},currentSeasonIndex:0,currentEpIndex:0},
        window:{screen:{width:1280,height:720},open:(...args)=>{opened.push(args);return {};}},showToast(){},getEpisodeServers:ep=>ep.servers||[] };
    vm.createContext(context);
    vm.runInContext(functionSource('openPopoutCurrentEpisode','    function showTroubleshootBanner'),context);
    context.openPopoutCurrentEpisode();
    assert.equal(opened[0][0],'https://www.seriedayz.com/twenty-five-twenty-one-ep-7/');
});

test('blocked episode pop-out opens the exact source in the current tab', () => {
    const navigated = [];
    const context = { state:{currentItem:{seasons:[{episodes:[{epNumber:16,title:'ตอนที่ 16',sourceUrl:'https://www.seriedayz.com/twenty-five-twenty-one-ep-16/'}]}]},currentSeasonIndex:0,currentEpIndex:0},
        window:{screen:{width:1280,height:720},open:()=>null,location:{assign:url=>navigated.push(url)}},showToast(){},getEpisodeServers:ep=>ep.servers||[] };
    vm.createContext(context);
    vm.runInContext(functionSource('openPopoutCurrentEpisode','    function showTroubleshootBanner'),context);
    context.openPopoutCurrentEpisode();
    assert.deepEqual(navigated,['https://www.seriedayz.com/twenty-five-twenty-one-ep-16/']);
});

function serverFixture() {
    const context = { URL, location:{href:'https://example.com/WatchMovieDev/'}, getAppPath:p=>'/WatchMovieDev/'+p };
    vm.createContext(context);
    vm.runInContext(functionSource('getEpisodePlayerId','    function openPopoutCurrentEpisode'),context);
    return context;
}
test('native Nano source ID cannot absorb the following server JSON', () => {
    const f = serverFixture(), uid='ZKCvX5XBrWmq2YZZjZKlpLmFgImsd5uxh5yQv7eWqY-6';
    const ep={mediaUrl:`nano-proxy/play2.php?uid=${uid}`,playerUrl:`https://nanoplayer.zip/video/playerads1.php?link=${uid}`,servers:[{name:'ตัวเล่นสำรอง',embedUrl:'https://nanoplayer.zip/video/sv2.php?link=backup'}]};
    const resolved = f.getEpisodeServers(ep,{});
    assert.equal(new URL(resolved[0].mediaUrl,f.location.href).searchParams.get('uid'),uid);
    assert.equal(f.getEpisodePlayerId({playerUrl:`https://nanoplayer.zip/video/playerads1.php?link=${uid}`,servers:ep.servers},['link','uid']),uid);
});
test('ANCC skips empty link and unwraps encoded proxy URLs', () => {
    const f=serverFixture();
    const embedded='https://anccplayer.cyou/source/playeradsg.php?link=&link2=correct_video_id';
    const servers=f.getEpisodeServers({playerUrl:'proxy-player?url='+encodeURIComponent(embedded)},{});
    assert.equal(new URL(servers[0].mediaUrl,f.location.href).searchParams.get('uid'),'correct_video_id');
    assert.equal(f.getEpisodePlayerId({playerUrl:'https://nanoplayer.zip/?link=invalid%20%5B%7B'},['link']), '');
});

test('YouTube sources resolve to embed player and popout options', () => {
    const f = serverFixture();
    const ep = {
        title: 'ตอนที่ 1',
        playerUrl: 'https://youtu.be/4koVEtOP6A0?si=LfCUXgSgCj114aoX',
        sourceUrl: 'https://youtu.be/4koVEtOP6A0?si=LfCUXgSgCj114aoX'
    };
    const servers = f.getEpisodeServers(ep, {});
    assert.equal(servers.length, 2);
    assert.match(servers[0].embedUrl, /https:\/\/www\.youtube\.com\/embed\/4koVEtOP6A0/);
    assert.equal(servers[1].isPopout, true);
});


test('opening the source preserves the selected language variant', () => {
    const f=serverFixture(),opened=[];
    f.state={currentItem:{seasons:[{episodes:[{epNumber:0,title:'ตอนที่ 0',sourceUrl:'https://animeruka.com/ep/sub/',servers:[{name:'ญี่ปุ่น',sourceUrl:'https://animeruka.com/ep/sub/',mediaUrl:'proxy.php?action=animeruka&episode=sub'},{name:'ไทย',sourceUrl:'https://animeruka.com/ep/thai/',mediaUrl:'proxy.php?action=animeruka&episode=thai'}]}]}]},currentSeasonIndex:0,currentEpIndex:0,currentServerIndex:1};
    f.window={screen:{width:1280,height:720},open:(url)=>{opened.push(url);return {};}};f.showToast=()=>{};
    vm.runInContext(functionSource('openPopoutCurrentEpisode','    function showTroubleshootBanner'),f);
    f.openPopoutCurrentEpisode();assert.equal(opened[0],'https://animeruka.com/ep/thai/');
});
test('new catalog cards never invent a score when the source has none', () => {
    const f={ICONS:{star:'STAR',play:'PLAY'},state:{myList:[]},isRecentlyAdded:()=>false,catalogTimestamp:()=>null};vm.createContext(f);
    vm.runInContext(functionSource('escapeHTML','    // Netflix Landscape Card'),f);
    const html=f.createCardHTML({id:'test',type:'anime',title:'ชื่อ <script>',poster:'assets/cover.jpg'});
    assert.ok(!html.includes('8.5'));assert.ok(!html.includes('STAR'));assert.match(html,/&lt;script&gt;/);
});
