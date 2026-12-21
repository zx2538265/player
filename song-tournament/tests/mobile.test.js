import test from "node:test";
import assert from "node:assert/strict";

// Exercise the real mobile buttons and YouTube callbacks without streaming media.
async function duel(t) {
  const elements = [];
  function element() {
    const el = {
      isConnected:true, classList:{toggle(){},add(){}}, append(){}, replaceChildren(){},
      add(){}, setAttribute(){}, contains:()=>false, querySelector:element,
      closest:selector=>selector==="article" ? el : null
    };
    elements.push(el);
    return el;
  }
  const calls = [];
  const songs = ["a","b"].map(id=>({id,title:id,sources:{audio:{videoId:id.repeat(11)}}}));
  const data = [["rescene"],{name:"RESCENE",id:"rescene",catalogVersion:1,rounds:[2],defaultRound:2},songs];
  let events;
  const player = {
    id:songs[0].sources.audio.videoId, time:32, state:1,
    getPlayerState(){return this.state;}, getCurrentTime(){return this.time;},
    getVideoData(){return {video_id:this.id};},
    emit(state){this.state=state;events.onStateChange({target:this,data:state});},
    loadVideoById(id,time){calls.push(["load",id,time]);},
    playVideo(){calls.push(["play"]);}, pauseVideo(){calls.push(["pause"]);},
    destroy(){}
  };
  const YT = {PlayerState:{PLAYING:1,PAUSED:2,BUFFERING:3,ENDED:0},
    Player:class { constructor(frame,options){ events=options.events;return player; } }};
  const globals = {
    YT, Option:class {}, document:{createElement:element,querySelector:element,addEventListener(){}},
    window:{YT,addEventListener(){},localStorage:{getItem:()=>JSON.stringify({seed:["a","b"],picks:[]})}},
    matchMedia:()=>({matches:true,addEventListener(){}}),
    location:new URL("https://example.org/song-tournament/rescene/"),
    fetch:async()=>({ok:true,json:()=>data.shift()})
  };
  for (const [key,value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  }
  t.mock.timers.enable({apis:["setTimeout"]});
  await import("../shared/app.js?test="+encodeURIComponent(t.name));
  await new Promise(resolve=>setImmediate(resolve));
  events.onReady({target:player});
  player.emit(1);
  const [a,b] = elements.filter(el=>el.className==="audition");
  return {a,b,player,events,calls};
}

test("tapping resume while the switch buffers never pauses playback",async t=>{
  const {a,b,player,calls}=await duel(t);
  b.onclick();
  player.id="bbbbbbbbbbb"; player.time=12; player.emit(1);
  a.onclick();
  player.id="aaaaaaaaaaa"; player.time=0; player.emit(3);
  a.onclick();
  assert.deepEqual(calls,[["load","bbbbbbbbbbb",0],["load","aaaaaaaaaaa",32]]);
});

test("buffering midway keeps the latest time and still allows switching",async t=>{
  const {a,b,player,calls}=await duel(t);
  player.time=74; player.emit(3);
  assert.equal(a.disabled,true);
  assert.equal(b.disabled,false);
  b.onclick();
  player.id="bbbbbbbbbbb"; player.time=4; player.emit(1);
  a.onclick();
  assert.deepEqual(calls.at(-1),["load","aaaaaaaaaaa",74]);
});

test("a stalled switch can be retried at the saved time",async t=>{
  const {a,b,player,calls}=await duel(t);
  b.onclick();
  player.id="bbbbbbbbbbb"; player.time=12; player.emit(1);
  a.onclick();
  player.id="aaaaaaaaaaa"; player.time=0; player.emit(3);
  t.mock.timers.tick(10000);
  assert.match(a.textContent,/重試/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["load","aaaaaaaaaaa",32]);
  assert.equal(calls.length,3);
});

test("late events from the previous video cannot change the new button",async t=>{
  const {a,b,player,calls}=await duel(t);
  b.onclick();
  player.emit(1);
  assert.match(b.textContent,/載入/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["load","aaaaaaaaaaa",32]);
  player.emit(1);
  assert.match(a.textContent,/暫停/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["pause"]);
});

test("blocked playback and a transient zero pause preserve the resume point",async t=>{
  const {a,b,player,events,calls}=await duel(t);
  b.onclick();
  player.id="bbbbbbbbbbb"; player.time=12; player.emit(1);
  a.onclick();
  player.id="aaaaaaaaaaa"; player.time=0; player.emit(2);
  events.onAutoplayBlocked?.({target:player});
  assert.match(a.textContent,/重試.*0:32/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["load","aaaaaaaaaaa",32]);
  player.time=33; player.emit(1);
  t.mock.timers.tick(10000);
  assert.match(a.textContent,/暫停/);
  player.emit(2);
  assert.match(a.textContent,/續播 0:33/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["play"]);
});
