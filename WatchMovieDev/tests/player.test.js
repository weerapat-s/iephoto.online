const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
function fixture({ nativeHls = false, mseHls = false } = {}) {
    const listeners = new Map(), videoEvents = new Map(), sent = [], states = [], statuses = [];
    let ended = 0;
    const video = {
        currentTime: 0, duration: 120, paused: true, volume: 1, muted: false, playbackRate: 1,
        buffered: { length: 0 }, hidden: true,
        addEventListener: (type, fn) => videoEvents.set(type, fn),
        play() { this.paused = false; videoEvents.get('play')(); return Promise.resolve(); },
        pause() { this.paused = true; videoEvents.get('pause')?.(); },
        load() {}, removeAttribute() {}, canPlayType() { return nativeHls ? 'probably' : ''; }
    };
    const iframe = { style: {}, contentWindow: { postMessage: (data, origin) => sent.push({data, origin}) } };
    const hlsCalls = [];
    class HlsStub {
        static isSupported() { return mseHls; }
        static Events = {ERROR:'error'};
        loadSource(url) { hlsCalls.push(['load',url]); }
        attachMedia(video) { hlsCalls.push(['attach',video]); }
        on() {} destroy() {}
    }
    const context = { URL, location: {href:'http://localhost:8090/',origin:'http://localhost:8090'}, setTimeout: () => 1, clearTimeout() {}, window: {addEventListener: (type, fn) => listeners.set(type, fn)} };
    context.Hls = HlsStub;
    if (mseHls) context.window.Hls = HlsStub;
    vm.runInNewContext(fs.readFileSync('player.js','utf8'), context);
    const player = new context.window.MoviePlayer({video, iframe, onState: s => states.push(s), onStatus: (...s) => statuses.push(s), onEnded: () => ended++});
    const message = (overrides={}) => listeners.get('message')({source:iframe.contentWindow,origin:'http://localhost:8090',data:{channel:'watchmovie-player',session:player.session,type:'STATE',state:{currentTime:15,duration:120,paused:false}},...overrides});
    return {player,video,iframe,sent,states,statuses,message,videoEvents,hlsCalls,get ended(){return ended;}};
}
test('rejects spoofed iframe events and old episode sessions', () => {
    const f=fixture(); f.player.load('/embed'); const count=f.states.length;
    f.message({source:{}}); f.message({origin:'https://untrusted.example'}); f.message({data:{channel:'watchmovie-player',session:'old',type:'STATE',state:{currentTime:99,duration:120}}});
    assert.equal(f.states.length,count); f.message(); assert.equal(f.player.snapshot.currentTime,15);
});
test('relative seek uses current absolute position and clamps to duration', () => {
    const f=fixture(); f.player.load('/embed'); f.message(); f.player.relative(10);
    assert.equal(f.sent.at(-1).data.time,25); f.player.relative(-99); assert.equal(f.sent.at(-1).data.time,0);
    f.player.seek(999); assert.equal(f.sent.at(-1).data.time,120);
});
test('volume uses 0..1 units and speed is sent to the current origin', () => {
    const f=fixture(); f.player.load('/embed'); f.player.setVolume(.35); assert.equal(f.sent.at(-1).data.volume,.35);
    f.player.setVolume(100); assert.equal(f.sent.at(-1).data.volume,1); f.player.setSpeed(1.5); assert.equal(f.sent.at(-1).data.speed,1.5);
    assert.equal(f.sent.at(-1).origin,'http://localhost:8090');
});
test('native pause and play are confirmed from video events', () => {
    const f=fixture(); f.player.load('/movie.mp4'); f.videoEvents.get('loadedmetadata')(); f.player.toggle();
    assert.equal(f.video.paused,false); assert.equal(f.states.at(-1).paused,false); f.player.toggle(); assert.equal(f.states.at(-1).paused,true);
});
test('no duration means playback controls remain unavailable', () => {
    const f=fixture(); f.player.load('/embed'); f.message({data:{channel:'watchmovie-player',session:f.player.session,type:'STATE',state:{currentTime:0,duration:0,paused:true}}});
    assert.equal(f.player.ready,false); f.player.seek(50); assert.equal(f.sent.length,0);
});
test('completed video triggers auto next exactly once per load', () => {
    const f=fixture(); f.player.load('/movie.mp4'); f.videoEvents.get('ended')(); f.videoEvents.get('ended')(); assert.equal(f.ended,1);
    f.player.load('/next.mp4'); f.videoEvents.get('ended')(); assert.equal(f.ended,2);
});
test('stopping an embed rejects late state messages', () => {
    const f=fixture(); f.player.load('/embed'); f.player.stop(); const count=f.states.length; f.message(); assert.equal(f.states.length,count); assert.equal(f.iframe.src,'about:blank');
});

test('provider preference uses hls.js when native HLS and MediaSource are both available', () => {
    const f=fixture({nativeHls:true,mseHls:true});
    f.player.load('/proxy.php?action=media', {hls:true,preferHls:true});
    assert.equal(f.hlsCalls[0][0],'load');
    assert.equal(f.hlsCalls[1][0],'attach');
    assert.equal(f.video.disableRemotePlayback,true);
});
test('HLS preference keeps native playback on devices without MediaSource support', () => {
    const f=fixture({nativeHls:true,mseHls:false});
    f.player.load('/proxy.php?action=media', {hls:true,preferHls:true});
    assert.equal(f.hlsCalls.length,0);
    assert.equal(f.video.src,'http://localhost:8090/proxy.php?action=media');
});

test('YouTube watch and youtu.be URLs are normalized to embed URL in MoviePlayer.load', () => {
    const f = fixture();
    f.player.load('https://youtu.be/4koVEtOP6A0?si=test');
    assert.match(f.iframe.src, /^https:\/\/www\.youtube\.com\/embed\/4koVEtOP6A0/);
});

test('resume handshake ignores initial zero and stale seek state until saved time is reached', () => {
 const f=fixture();f.player.load('/embed',{resume:80});
 f.message({data:{channel:'watchmovie-player',session:f.player.session,type:'STATE',state:{currentTime:0,duration:120,paused:true}}});
 assert.equal(f.player.ready,false);assert.equal(f.player.snapshot.currentTime,0);
 f.message({data:{channel:'watchmovie-player',session:f.player.session,type:'STATE',state:{currentTime:80,duration:120,paused:false}}});
 assert.equal(f.player.ready,true);assert.equal(f.player.snapshot.currentTime,80);
});
