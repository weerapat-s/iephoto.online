const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const W=require('../watch-state.js');
const source=fs.readFileSync('firebase-service.js','utf8');
function fixture(remote={}) {
 const events=[],writes=[];let dbState={watchData:{watchProgress:remote}};
 const snapshot=()=>({exists:()=>true,data:()=>structuredClone(dbState)});
 const context={currentUser:{uid:'a'},syncingUsers:new Set(),db:{},console:{log(){},error(){}},doc:(_,c,id)=>id,getDoc:async()=>snapshot(),
  setDoc:async(ref,patch)=>writes.push({ref,patch}),serverTimestamp:()=>'<server-time>',
  CustomEvent:class{constructor(type,{detail}){Object.assign(this,{type,detail});}},
  window:{WatchState:W,dispatchEvent:event=>events.push(event)},
  runTransaction:async(_,fn)=>fn({get:async()=>snapshot(),set:(ref,patch)=>{writes.push({ref,patch});dbState={...dbState,...patch,watchData:{...dbState.watchData,...patch.watchData}};}})};
 vm.createContext(context);
 const start=source.indexOf('async function syncUserDataWithCloud');const end=source.indexOf('/**\n * Perform Google Sign-In',start);
 vm.runInContext(source.slice(start,end),context);
 return {context,writes,events,get data(){return dbState;}};
}
const rec=(time,stamp)=>({seasonNumber:1,epNumber:2,currentTime:time,duration:100,percent:time,lastPlayed:stamp,completed:false});
test('initial cloud sync preserves newer remote progress and tags the returned account',async()=>{
 const f=fixture({film:rec(70,50)});const result=await f.context.syncUserDataWithCloud({uid:'a'},{watchProgress:{film:rec(20,10)}});
 assert.equal(result.watchProgress.film.currentTime,70);assert.equal(f.events.find(e=>e.type==='wm:cloud-sync-complete').detail.uid,'a');
});
test('transaction rereads a concurrent bookmark instead of committing the earlier fetch',async()=>{
 const f=fixture({film:rec(70,50)});f.context.getDoc=async()=>({exists:()=>true,data:()=>({watchData:{watchProgress:{film:rec(10,1)}}})});
 const result=await f.context.syncUserDataWithCloud({uid:'a'},{watchProgress:{film:rec(20,10)}});
 assert.equal(result.watchProgress.film.currentTime,70);
});
test('account switch during initial read never writes or publishes the previous account',async()=>{
 const f=fixture();f.context.getDoc=async()=>{f.context.currentUser={uid:'b'};return {exists:()=>false};};
 assert.equal(await f.context.syncUserDataWithCloud({uid:'a'},{}),null);assert.equal(f.writes.length,0);assert.equal(f.events.filter(e=>e.type==='wm:cloud-sync-complete').length,0);
});
test('progress writes capture their payload and merge newer remote bookmarks atomically',async()=>{
 const f=fixture({other:rec(60,90)}),payload={film:rec(20,10)};
 const pending=f.context.saveWatchActionToCloud('watchProgress',payload);payload.film.currentTime=99;await pending;
 assert.equal(f.data.watchData.watchProgress.film.currentTime,20);assert.equal(f.data.watchData.watchProgress.other.currentTime,60);
 assert.equal(f.events.at(-1).detail.saved,true);
});
test('queued writes cannot follow a changed account or report cloud success after failure',async()=>{
 const f=fixture();const pending=f.context.saveWatchActionToCloud('watchProgress',{film:rec(20,10)});f.context.currentUser={uid:'b'};await pending;assert.equal(f.writes.length,0);
 f.context.runTransaction=async()=>{throw Error('offline');};await f.context.saveWatchActionToCloud('watchProgress',{film:rec(20,10)});
 assert.equal(f.events.at(-1).detail.saved,false);assert.equal(f.events.at(-1).detail.uid,'b');
});
