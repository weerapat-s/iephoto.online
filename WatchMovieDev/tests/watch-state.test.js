const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const W = require('../watch-state.js');
const item = {seasons:[{seasonNumber:1,episodes:[{epNumber:2,title:'สอง'},{epNumber:8,title:'แปด'}]}, {seasonNumber:3,episodes:[{epNumber:1,title:'ใหม่'}]}]};
const record = (s=1,e=8,t=80,extra={}) => ({seasonNumber:s,epNumber:e,epIndex:0,currentTime:t,duration:100,percent:t,lastPlayed:10,...extra});
test('resume follows stable episode number after catalog reorder, not stale array index',()=>{
 const target=W.resolve(item,record()); assert.equal(target.epIndex,1);assert.equal(target.resume,80);
});
test('legacy bookmarks without episode number still resolve and missing episode is safe',()=>{
 assert.equal(W.resolve(item,{seasonNumber:1,epIndex:1,currentTime:20}).episode.epNumber,8);
 const t=W.resolve(item,record(1,99));assert.equal(t.resume,0);assert.equal(t.missing,true);
});
test('actual completion selects next available season; final completion leaves Continue Watching',()=>{
 const t=W.resolve(item,record(1,8,100,{completed:true}));assert.equal(t.seasonIndex,1);assert.equal(t.epIndex,0);assert.equal(t.resume,0);assert.equal(t.next,true);
 assert.equal(W.resolve(item,record(3,1,100,{completed:true})).finished,true);
});
test('near-end playback remains resumable until actual ended; legacy completion migrates',()=>{
 assert.equal(W.resolve(item,record(1,8,99,{completed:false})).resume,99);
 assert.equal(W.resolve(item,record(1,8,99)).next,true);
});
test('metadata at zero, invalid duration and unready events cannot erase progress',()=>{
 const old=record();for(const snapshot of [{ready:true,currentTime:0,duration:100},{ready:false,currentTime:30,duration:100},{ready:true,currentTime:30,duration:NaN},{ready:true,currentTime:NaN,duration:100}]) assert.equal(W.capture(old,1,{epNumber:8},1,snapshot,20),old);
});
test('switching episodes keeps independent bookmarks and preserves legacy entry',()=>{
 const saved=W.capture(record(),1,{epNumber:2,title:'สอง'},0,{ready:true,currentTime:25,duration:100},20);
 assert.equal(W.bookmark(saved,1,8).currentTime,80);assert.equal(W.bookmark(saved,1,2).currentTime,25);
});
test('rewatching a completed episode creates fresh progress rather than resuming credits',()=>{
 const old=record(1,8,100,{completed:true});assert.equal(W.bookmark(old,1,8).completed,true);
 const next=W.capture(old,1,{epNumber:8},1,{ready:true,currentTime:5,duration:100},20);
 assert.equal(next.completed,false);assert.equal(W.resolve(item,next).resume,5);
});
test('cloud merge selects latest timestamp even if older progress is further along',()=>{
 const cloud={film:record(1,8,90,{lastPlayed:50})},local={film:record(1,8,20,{lastPlayed:60})};
 assert.equal(W.merge(cloud,local).film.currentTime,20);assert.equal(W.merge(local,cloud).film.currentTime,20);
});
test('cloud merge retains newer per-episode progress from both devices',()=>{
 const a=W.capture(record(),1,{epNumber:2},0,{ready:true,currentTime:25,duration:100},30);
 const b=record(3,1,40,{lastPlayed:40});const merged=W.merge({film:a},{film:b}).film;
 assert.equal(merged.seasonNumber,3);assert.equal(W.bookmark(merged,1,2).currentTime,25);assert.equal(W.bookmark(merged,1,8).currentTime,80);
});
function persistFixture() {
 const source=fs.readFileSync('app.js','utf8'),writes=[],cloud=[];
 const context={WatchState:W,Date,STORAGE_PROGRESS:'wm_progress:test-only',progressSavedAt:0,progressCloudAt:0,
 state:{storageUserId:'test-only',currentItem:{id:'film',seasons:item.seasons},currentSeasonIndex:0,currentEpIndex:1,watchProgress:{film:record()}},
 playback:{ready:true,ended:false,snapshot:{currentTime:0,duration:100,paused:true}},
 document:{getElementById:()=>({textContent:''}),addEventListener(){}},window:{addEventListener(){},WM_FIREBASE:{saveWatchActionToCloud:(...args)=>cloud.push(args)}},
 localStorage:{setItem:(...args)=>writes.push(args)},formatPlayerTime:t=>String(t)};
 vm.runInNewContext(source.slice(source.indexOf('    function persistPlaybackProgress('),source.indexOf('    function formatPlayerTime(')),context);
 return {context,writes,cloud};
}
test('app does not write metadata zero, saves paused position and completion under scoped key',()=>{
 const f=persistFixture();f.context.persistPlaybackProgress();assert.equal(f.writes.length,0);
 f.context.playback.snapshot.currentTime=40;f.context.persistPlaybackProgress(true);
 assert.equal(f.writes[0][0],'wm_progress:test-only');assert.equal(f.cloud.length,1);
 f.context.persistPlaybackProgress(true,true);assert.equal(f.context.state.watchProgress.film.completed,true);
});
test('signed-out app never persists a previous account playback',()=>{
 const f=persistFixture();f.context.state.storageUserId=null;f.context.playback.snapshot.currentTime=40;
 f.context.persistPlaybackProgress();assert.equal(f.writes.length,0);assert.equal(f.cloud.length,0);
});
test('guest playback persists locally under guest key without syncing to cloud',()=>{
 const f=persistFixture();f.context.state.storageUserId='guest';f.context.STORAGE_PROGRESS='wm_progress:guest';
 f.context.playback.snapshot.currentTime=45;
 f.context.persistPlaybackProgress(true);
 assert.equal(f.writes.length,1);
 assert.equal(f.writes[0][0],'wm_progress:guest');
 assert.equal(f.cloud.length,0);
});
test('storage failure preserves in-memory progress and does not throw',()=>{
 const f=persistFixture();f.context.localStorage.setItem=()=>{throw Error('QuotaExceeded');};f.context.playback.snapshot.currentTime=40;
 assert.doesNotThrow(()=>f.context.persistPlaybackProgress());assert.equal(f.context.state.watchProgress.film.currentTime,40);
});

test('legacy array-only bookmark keeps its saved time during migration',()=>{
 assert.equal(W.resolve(item,{seasonNumber:1,epIndex:1,currentTime:20,duration:100}).resume,20);
});
test('repeated unchanged media events do not create extra progress writes',()=>{
 const old=record(1,8,20,{completed:false});
 assert.equal(W.capture(old,1,{epNumber:8},1,{ready:true,currentTime:20,duration:100},30),old);
});
test('empty seasons are skipped when advancing after completion',()=>{
 const catalog={seasons:[item.seasons[0],{seasonNumber:2,episodes:[]},item.seasons[1]]};
 assert.equal(W.resolve(catalog,record(1,8,100,{completed:true})).season.seasonNumber,3);
});
function endingFixture(enabled) {
 const source=fs.readFileSync('app.js','utf8'),timers=[],actions=[];
 const labels={prompt:{},ring:{},cancel:{}};
 const context={state:{currentItem:item,currentSeasonIndex:0,currentEpIndex:0,marathonEnabled:enabled},Math,
 dom:{autoNextOverlay:{style:{},querySelector:s=>s.includes('prompt')?labels.prompt:labels.ring},cancelAutoNext:{querySelector:()=>labels.cancel},countdownNum:{},nextEpName:{},countdownRing:{style:{}}},
 setInterval:fn=>{timers.push(fn);return 1;},clearInterval(){},showToast:()=>actions.push('toast'),playNextEpisode:()=>actions.push('next')};
 vm.runInNewContext(source.slice(source.indexOf('    function triggerAutoNextCountdown('),source.indexOf('    function cancelAutoNextCountdown(')),context);
 return {context,labels,timers,actions};
}
test('ending with autoplay disabled offers next episode without scheduling playback',()=>{
 const f=endingFixture(false);f.context.triggerAutoNextCountdown();
 assert.equal(f.context.dom.autoNextOverlay.style.display,'flex');assert.equal(f.timers.length,0);assert.equal(f.labels.ring.hidden,true);assert.equal(f.actions.length,0);
});
test('opted-in autoplay waits ten seconds before advancing',()=>{
 const f=endingFixture(true);f.context.triggerAutoNextCountdown();assert.equal(f.context.state.countdownVal,10);
 for(let i=0;i<9;i++)f.timers[0]();assert.equal(f.actions.length,0);
 f.timers[0]();assert.equal(f.actions[0],'next');
});

test('pagehide flushes recent local progress even when playback time has not changed',()=>{
 const f=persistFixture();f.context.playback.snapshot.currentTime=80;
 f.context.state.watchProgress.film.completed=false;
 f.context.persistPlaybackProgress(true);assert.equal(f.cloud.length,1);
});

test('opening an external-only episode stops the previous video and clears playing UI',()=>{
 const source=fs.readFileSync('app.js','utf8'),calls=[];
 const context={state:{currentItem:item,currentSection:'detail',currentSeasonIndex:0,currentEpIndex:0,isPlaying:true},
 playback:{stop:()=>calls.push('stop')},persistPlaybackProgress:()=>calls.push('save'),cancelAutoNextCountdown(){},
 getEpisodeServers:()=>[{isPopout:true}],resetPlayerPlaceholder:()=>calls.push('placeholder'),updateDetailActionButtons(){},openPopoutCurrentEpisode:()=>calls.push('open')};
 vm.runInNewContext(source.slice(source.indexOf('    function playEpisode('),source.indexOf('    // ===== Netflix Cinema Fullscreen Watch Mode')),context);
 context.playEpisode(0,1);assert.equal(context.state.isPlaying,false);assert.deepEqual(calls,['save','stop','placeholder','open']);assert.equal(context.state.currentEpIndex,1);
});
