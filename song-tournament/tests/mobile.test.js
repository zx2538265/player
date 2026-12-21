import test from "node:test";
import assert from "node:assert/strict";

// Exercise the real mobile buttons and YouTube callbacks without streaming media.
async function duel(t, {mobile=true, ids=["a","b"], picks=[]}={}) {
  const elements = [];
  function element() {
    const el = {
      isConnected:true, children:[], classList:{toggle(){},add(){}}, append(...children){for(const child of children) child.parentElement=this;this.children.push(...children);}, replaceChildren(){this.children=[];},
      showModal(){this.open=true;}, close(){this.open=false;}, remove(){this.isConnected=false;},
      add(){}, setAttribute(){}, contains:()=>false, querySelector:element,
      closest:selector=>selector==="article" ? el : null
    };
    elements.push(el);
    return el;
  }
  const calls = [];
  const songs = ids.map(id=>({id,title:id,sources:{audio:{videoId:id.repeat(11)}}}));
  const data = [["rescene"],{name:"RESCENE",id:"rescene",catalogVersion:1,rounds:[2],defaultRound:2},songs];
  const devices = [];
  const YT = {PlayerState:{PLAYING:1,PAUSED:2,BUFFERING:3,ENDED:0},
    Player:class {
      constructor(frame,{events}) {
        this.frame=frame;
        this.events=events;
        this.id=frame.src.split("embed/")[1].split("?")[0];
        this.time=0;
        this.state=-1;
        devices.push(this);
      }
      getPlayerState(){return this.state;}
      getCurrentTime(){return this.time;}
      getVideoData(){return {video_id:this.id};}
      emit(state){this.state=state;this.events.onStateChange({target:this,data:state});}
      loadVideoById(id,time){calls.push(["load",id,time]);}
      playVideo(){calls.push(["play",this.id]);}
      pauseVideo(){calls.push(["pause",this.id]);}
      destroy(){}
    }};
  const key="song-tournament:rescene:v1";
  const db=new Map([[key,JSON.stringify({seed:ids,picks})]]);
  const storage={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
  const globals = {
    YT, Image:class {}, Option:class {}, document:{createElement:element,querySelector:element,addEventListener(){}},
    window:{YT,addEventListener(){},localStorage:storage,sessionStorage:storage},
    matchMedia:()=>({matches:mobile,addEventListener(){}}),
    location:new URL("https://example.org/song-tournament/rescene/"),
    fetch:async()=>({ok:true,json:()=>data.shift()})
  };
  for (const [key,value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  }
  t.mock.timers.enable({apis:["setTimeout","setInterval"]});
  await import("../shared/app.js?test="+encodeURIComponent(t.name));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(devices.length,2);
  const [left,right]=devices;
  for (const player of devices) player.events.onReady({target:player});
  left.time=32;
  left.emit(1);
  calls.length=0;
  const [a,b] = elements.filter(el=>el.className==="audition");
  const button=text=>elements.findLast(el=>el.textContent===text);
  return {a,b,left,right,calls,button,db,key};
}

test("desktop pauses the first song when the second starts buffering",async t=>{
  const {left,right,calls}=await duel(t,{mobile:false});
  right.emit(3);
  assert.deepEqual(calls,[["pause",left.id]]);
});

test("rapid taps and stale cards cannot advance a second match",async t=>{
  const {button,db,key}=await duel(t,{ids:["a","b","c","d","e","f","g","h"]});
  const vote=button("選這首");
  vote.onclick();
  button("選這首").onclick();
  assert.equal(JSON.parse(db.get(key)).picks.length,1);
  t.mock.timers.tick(500);
  vote.onclick();
  assert.equal(JSON.parse(db.get(key)).picks.length,1);
  button("選這首").onclick();
  assert.equal(JSON.parse(db.get(key)).picks.length,2);
});

test("reset can be cancelled or confirmed without a native prompt",async t=>{
  const {button,db,key}=await duel(t,{ids:["a","b","c","d"],picks:["a"]});
  button("重選賽制").onclick();
  button("取消").onclick();
  assert.ok(db.has(key));
  button("重選賽制").onclick();
  button("清除進度").onclick();
  assert.equal(db.has(key),false);
  assert.equal(db.has("song-tournament:rescene:audition"),false);
  assert.ok(button("哪一首是你的本命曲？"));
});

test("switching keeps both frames mounted and pauses before revealing the next",async t=>{
  const {a,b,left,right,calls}=await duel(t);
  const frames=[left.frame.src,right.frame.src];
  b.onclick();
  assert.deepEqual(calls,[["pause",left.id],["play",right.id]]);
  assert.equal(left.frame.parentElement.inert,true);
  assert.equal(right.frame.parentElement.inert,false);
  right.time=12;right.emit(1);
  a.onclick();
  assert.deepEqual(calls.slice(-2),[["pause",right.id],["play",left.id]]);
  assert.deepEqual([left.frame.src,right.frame.src],frames);
  assert.equal(left.frame.parentElement.inert,false);
  assert.equal(right.frame.parentElement.inert,true);
  assert.match(b.textContent,/0:12/);
});

test("late playback from the hidden frame cannot interrupt the active song",async t=>{
  const {a,b,left,right,calls}=await duel(t);
  b.onclick();
  right.emit(1);
  calls.length=0;
  left.emit(1);
  left.events.onError();
  assert.deepEqual(calls,[["pause",left.id]]);
  assert.match(b.textContent,/暫停/);
  assert.match(a.textContent,/續播 0:32/);
});

test("tapping while buffering never pauses and the other button stays enabled",async t=>{
  const {a,b,left,right,calls}=await duel(t);
  left.time=74; left.emit(3);
  assert.equal(a.disabled,true);
  assert.equal(b.disabled,false);
  a.onclick();
  assert.deepEqual(calls,[]);
  b.onclick();
  right.emit(1);
  assert.match(a.textContent,/1:14/);
});

for (const scenario of ["buffering","frozen","alternating"]) {
  test("stalled resume allows retry at saved time: "+scenario,async t=>{
    const {a,b,left,right,calls}=await duel(t);
    b.onclick(); right.emit(1);
    a.onclick();
    left.emit(scenario==="frozen"?1:3);
    for(let i=0;i<10;i++){
      if(scenario==="alternating" && i<7) left.emit(i%2 ? 1 : 3);
      t.mock.timers.tick(1000);
    }
    assert.match(a.textContent,/重試.*0:32/);
    a.onclick();
    assert.deepEqual(calls.at(-1),["load",left.id,32]);
  });
}

test("blocked playback and a transient zero pause preserve the resume point",async t=>{
  const {a,b,left,right,calls}=await duel(t);
  b.onclick();right.emit(1);
  a.onclick();
  left.time=0;left.emit(2);
  left.events.onAutoplayBlocked({target:left});
  assert.match(a.textContent,/重試.*0:32/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["load",left.id,32]);
  left.time=33;left.emit(1);
  for(let i=0;i<12;i++){left.time++;t.mock.timers.tick(1000);}
  assert.match(a.textContent,/暫停/);
  left.emit(2);
  assert.match(a.textContent,/續播 0:45/);
  a.onclick();
  assert.deepEqual(calls.at(-1),["play",left.id]);
});
