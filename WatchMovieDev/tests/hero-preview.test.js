const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const HeroTrailerPlayer = require('../hero-preview.js');

function fixture(t, deferred = false) {
    const events = [], players = [], calls = [];
    let resolveAPI;
    const container = {children: [], ownerDocument: {createElement: () => ({})}, replaceChildren(...children) { this.children = children; }};
    const api = {Player: class {
        constructor(mount, options) { this.options = options; players.push(this); }
        getIframe() { return {setAttribute() {}}; }
        playVideo() { calls.push('play'); } pauseVideo() { calls.push('pause'); }
        mute() { calls.push('mute'); } unMute() { calls.push('unmute'); }
        seekTo(time) { calls.push(['seek', time]); } destroy() { calls.push('destroy'); }
    }};
    const promise = deferred ? new Promise(resolve => {resolveAPI = resolve;}) : Promise.resolve(api);
    const preview = new HeroTrailerPlayer(container, status => events.push(status), () => promise);
    t.after(() => preview.stop());
    return {preview, players, calls, events, container, resolve: () => resolveAPI(api)};
}

test('preview starts muted, confirms playback from YouTube and controls real audio', async t => {
    const f = fixture(t); await f.preview.load('Q7o7jkOlZMA');
    const player = f.players[0], callbacks = player.options.events;
    assert.equal(player.options.playerVars.mute, 1);
    assert.equal(player.options.playerVars.loop, 1);
    assert.equal(player.options.playerVars.playlist, 'Q7o7jkOlZMA');
    assert.equal(f.events.includes('playing'), false);
    callbacks.onReady({target: player});
    assert.deepEqual(f.calls, ['mute', 'play']);
    callbacks.onStateChange({target: player, data: 1});
    assert.equal(f.events.at(-1), 'playing');
    f.preview.setMuted(false); assert.equal(f.calls.at(-1), 'unmute');
    f.preview.pause(); assert.equal(f.calls.at(-1), 'pause');
    callbacks.onStateChange({target: player, data: 0});
    assert.equal(f.calls.at(-1), 'pause'); // A paused background cannot restart itself.
});
test('changing slides while API loads cannot resurrect a stale iframe', async t => {
    const f = fixture(t, true);
    const oldLoad = f.preview.load('Q7o7jkOlZMA');
    f.preview.stop(); f.resolve(); await oldLoad;
    assert.equal(f.players.length, 0); assert.equal(f.container.children.length, 0);
});
test('leaving the page before ready keeps the late player paused and rejects late playing', async t => {
    const f = fixture(t); await f.preview.load('Q7o7jkOlZMA');
    f.preview.pause(); const player = f.players[0];
    player.options.events.onReady({target: player});
    assert.equal(f.calls.at(-1), 'pause');
    player.options.events.onStateChange({target: player, data: 1});
    assert.equal(f.calls.at(-1), 'pause'); assert.equal(f.events.includes('playing'), false);
});
test('blocked autoplay and provider errors retain a poster fallback and ignore old callbacks', async t => {
    const f = fixture(t); await f.preview.load('Q7o7jkOlZMA');
    const player = f.players[0]; player.options.events.onAutoplayBlocked();
    assert.equal(f.events.at(-1), 'blocked');
    player.options.events.onError(); assert.equal(f.events.at(-1), 'unavailable');
    assert.equal(f.container.children.length, 0);
    player.options.events.onStateChange({target: player, data: 1});
    assert.equal(f.events.at(-1), 'unavailable');
});
test('completed preview loops but stopped preview never reloads', async t => {
    const f = fixture(t); await f.preview.load('Q7o7jkOlZMA');
    const player = f.players[0]; player.options.events.onReady({target: player});
    player.options.events.onStateChange({target: player, data: 0});
    assert.deepEqual(f.calls.slice(-2), [['seek', 0], 'play']);
    f.preview.stop(); const count = f.calls.length;
    player.options.events.onStateChange({target: player, data: 0});
    assert.equal(f.calls.length, count);
});

function carouselFixture() {
    const source = fs.readFileSync('app.js', 'utf8');
    const start = source.indexOf('    function syncHeroPlayback(');
    const timers = new Map(), calls = []; let token = 0;
    const context = { state: {heroItems:[{heroPreview:true,trailerUrl:'Q7o7jkOlZMA'},{id:'image'}],heroIndex:0,
        heroPaused:false, heroMuted:true, heroInView:true, currentSection:'home',
        heroPreview: {load:id=>calls.push(['load',id]), play:()=>calls.push('play'), pause:()=>calls.push('pause'), stop:()=>calls.push('stop'),setMuted:()=>{}}},
        document: {hidden:false,body:{classList:{contains:()=>false}}},
        dom:{trailerDialog:{open:false},splash:{classList:{contains:()=>true}}},
        clearTimeout:id=>timers.delete(id), setTimeout:(fn,ms)=>{timers.set(++token,{fn,ms});return token;},
        getTrailerVideoId:id=>id, updateHeroPreviewControls(){},
        showHeroIndex(items,index){context.state.heroIndex=index;context.syncHeroPlayback();}
    };
    vm.createContext(context); vm.runInContext(source.slice(start,source.indexOf('    function setupHero(', start)),context);
    return {context,timers,calls,tick(){const [id,task]=timers.entries().next().value;timers.delete(id);task.fn();}};
}
test('carousel alternates trailer and artwork and wraps back with only one timer', () => {
    const f=carouselFixture(); f.context.syncHeroPlayback();
    assert.equal([...f.timers.values()][0].ms,26000);
    f.tick(); assert.equal(f.context.state.heroIndex,1); assert.equal([...f.timers.values()][0].ms,8000);
    f.tick(); assert.equal(f.context.state.heroIndex,0); assert.equal([...f.timers.values()][0].ms,26000);
    f.context.syncHeroPlayback(); assert.equal(f.timers.size,1);
});
test('paused, offscreen, hidden, modal and non-home states never keep an active carousel', () => {
    for (const disable of [c=>c.state.heroPaused=true,c=>c.state.heroInView=false,c=>c.document.hidden=true,c=>c.dom.trailerDialog.open=true,c=>c.state.currentSection='detail']) {
        const f=carouselFixture(); f.context.syncHeroPlayback(); disable(f.context); f.context.syncHeroPlayback();
        assert.equal(f.timers.size,0); assert.equal(f.calls.at(-1),'pause');
    }
});
test('sign-out unloads the background trailer and clears its timer', () => {
    const f=carouselFixture(); f.context.syncHeroPlayback();
    f.context.document.body.classList.contains=()=>true; f.context.syncHeroPlayback();
    assert.equal(f.timers.size,0); assert.ok(f.calls.includes('stop'));
});
