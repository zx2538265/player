// node --test game/rhythm/rescene/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build,levels,videoId,start,end,trackInfo} from './chart.mjs';
import {Clock} from './youtube.mjs';
const songs=JSON.parse(readFileSync(new URL('../../../rescene/songs.json',import.meta.url)));
const song=songs.find(s=>s.chant?.videoId===videoId);
const reviewed={
  with:[27,82,4],'inside-out':[34,87,1],runaway:[31,122,4],
  'deja-vu':[46,133,1],'pretty-girl':[52,199,2],yoyo:[29,130,3],
  pinball:[35,86,4],uhuh:[49,181,0],'glow-up':[34,114,1],
  'heart-drop':[28,116,2],bloom:[30,77,2],'busy-boy':[48,100,4]
};
for(const [slug,[calls,attacks,holds]] of Object.entries(reviewed)){
  test(slug+' keeps the reviewed calls and releases on all levels',()=>{
    const entry=songs.find(s=>s.slug===slug);
    const range=trackInfo(entry);
    assert.ok(range.calibrated);
    const timeline=build(entry,2).cues.map(c=>c.attacks);
    assert.equal(timeline.length,calls);
    assert.equal(timeline.flat().length,attacks);
    for(const level of [0,1,2]){
      const {cues,notes}=build(entry,level);
      assert.deepEqual(cues.map(c=>c.attacks),timeline);
      assert.equal(notes.filter(n=>n.end).length,level===2?2*(slug==='uhuh'?1:holds):holds);
      for(const [i,c] of cues.entries()){
        assert.equal(c.taps[0],c.attacks[0]);
        assert.ok(c.attacks.every((t,j)=>!j||t>c.attacks[j-1]));
        assert.ok(c.until>c.attacks.at(-1));
        if(i+1<cues.length)assert.ok(c.attacks.at(-1)<cues[i+1].attacks[0]);
        if(c.text==='busy')assert.equal(notes.filter(n=>n.index===i).length,1);
        if(c.text==='（歡呼）'){
          const release=Math.min(c.until,c.taps[0]+4);
          assert.ok(notes.some(n=>n.index===i&&n.end===release));
        }
      }
    }
    const changed=structuredClone(entry);
    changed.chant.cues[0].start+=.1;
    assert.throws(()=>build(changed,1),/應援句已變更/);
  });
}
test('repeated voices are distinct from caption spacing',()=>{
  const calls=slug=>build(songs.find(s=>s.slug===slug),1).cues;
  assert.deepEqual(calls('with')[20].attacks,[170.795,171.155,171.515]);
  assert.deepEqual(calls('inside-out')[26].attacks,[195,195.32]);
  assert.equal(calls('runaway').at(-1).attacks.at(-1),213.97);
  assert.equal(calls('deja-vu')[2].attacks.length,2);
  assert.equal(calls('pretty-girl')[11].attacks.length,4);
  assert.equal(calls('yoyo')[0].taps[0],4.07);
  assert.deepEqual(calls('yoyo').filter(c=>c.text==='（歡呼）').map(c=>c.taps[0]),[85.185,160.725,208.68]);
  assert.deepEqual(calls('pinball')[2].attacks,[35.61,35.975]);
  assert.deepEqual(calls('uhuh').slice(5,7).map(c=>c.taps[0]),[57.255,59.455]);
  assert.equal(calls('glow-up').filter(c=>c.text==='Glow Up'&&c.taps.length===6).length,4);
  assert.ok(calls('bloom').filter(c=>c.text==='ah ah').every(c=>c.taps[1]-c.taps[0]<.33));
  assert.equal(calls('heart-drop')[24].taps[1],191.61);
});
for(const entry of songs.filter(s=>s.hasChant&&s!==song))test(entry.title+' covers every call across three levels',()=>{
  const range=trackInfo(entry);
  const {cues:source}=entry.chant;
  let total=0;
  for(const level of [0,1,2]){
    const {notes,cues}=build(entry,level);
    assert.equal(cues.length,source.length);
    assert.ok(notes.length>total);
    total=notes.length;
    assert.equal(notes.at(-1).t,cues.at(-1).taps.at(-1));
    assert.ok(notes.filter(n=>n.index!==null).length>notes.length/2);
    const free=[range.start,range.start];
    for(const n of notes){
      assert.ok(n.t-free[n.lane]>.24);
      free[n.lane]=n.end??n.t;
      assert.ok(free[n.lane]<range.end-.4);
      if(n.index===null){
        assert.ok(level>0);
        assert.ok(!cues.some(c=>n.t>=c.taps[0]-.5&&n.t<=c.until+.35));
      }else assert.ok(cues[n.index].attacks.includes(n.t));
    }
    for(const [i,c] of cues.entries()){
      assert.ok(c.taps.length&&c.taps.every(t=>notes.some(n=>n.index===i&&n.t===t)));
      assert.equal(c.text,source[i].text);
      assert.equal(c.phoneticZh,source[i].phoneticZh);
    }
  }
});
for(const [level,name] of levels.entries())test(name+' covers the official track, with playable spacing',()=>{
  const {notes,cues}=build(song,level);
  assert.equal(notes.length,[99,195,300][level]);
  assert.equal(notes.at(-1).t,cues.at(-1).taps.at(-1));
  assert.equal(cues.length,42);
  assert.equal(new Set(notes.map(n=>n.index).filter(i=>i!==null)).size,42);
  assert.equal(cues.filter(c=>c.text==='I am all you need').length,4);
  assert.equal(notes.filter(n=>n.end).length,level===2?2:1);
  if(!level)assert.ok(notes.every(n=>n.index!==null));
  const chant=notes.filter(n=>n.index!==null);
  assert.equal(chant.length,[99,151,171][level]);
  assert.ok(chant.length>notes.length/2);
  assert.equal(cues.reduce((sum,c)=>sum+c.taps.length,0),[99,135,141][level]);
  const release=[start,start];
  for(const n of notes){
    assert.ok(n.t>start&&(n.end??n.t)<end);
    assert.ok(n.t-release[n.lane]>.24,'conflict at '+n.t);
    release[n.lane]=n.end??n.t;
    if(n.index!==null)assert.ok(cues[n.index].taps.includes(n.t));
  }
  for(const c of cues){
    assert.ok(c.taps.every(t=>c.attacks.includes(t)));
    assert.ok(c.attacks.every((t,i)=>!i||t>c.attacks[i-1]));
    if(c.text==='1234')assert.equal(c.taps.length,4);
    if(c.text==='RESCENE!')assert.equal(c.taps.length,3);
  }
});
test('difficulty selects vocal attacks without moving them or adding backing beats over calls',()=>{
  const hard=build(song,2).cues;
  for(const level of levels.keys()){
    const {notes,cues}=build(song,level);
    const backing=notes.filter(n=>n.index===null);
    for(const [i,c] of cues.entries()){
      assert.ok(c.taps.every(t=>hard[i].taps.includes(t)),c.text);
      assert.ok(!backing.some(n=>n.t>=c.taps[0]&&n.t<=c.until),c.text);
      if(i)assert.ok(cues[i-1].taps.at(-1)<c.taps[0]-.18,c.text);
    }
    const hold=notes.find(n=>n.end);
    assert.deepEqual([hold.t,hold.end],[160.76,163.705]);
    assert.ok(cues[hold.index].until>=hold.end);
  }
});
test('chorus and alternating calls retain the guide recording timing',()=>{
  const {cues}=build(song,1);
  const taps=id=>cues.find(c=>c.sourceIds.includes(videoId+'-'+id)).taps;
  assert.deepEqual(taps(158),[64.285,64.545,64.825]);
  assert.deepEqual(taps(161),[72.86,73.145,73.425]);
  assert.deepEqual(cues.filter(c=>c.text==='I am all you need').map(c=>c.taps[0]),
    [152.14,154.28,156.44,158.575]);
});
test('all levels highlight the full chant even when some notes are skipped',()=>{
  const timelines=levels.map((_,i)=>build(song,i).cues.map(c=>c.attacks));
  assert.deepEqual(timelines[0],timelines[1]);
  assert.deepEqual(timelines[1],timelines[2]);
  assert.equal(timelines[0][0].length,5);
});
test('rejects drift and missing cue',()=>{
  const changed=structuredClone(song);
  changed.chant.cues[15].start+=1;
  assert.throws(()=>build(changed,1));
  changed.chant.cues.pop();
  assert.throws(()=>build(changed,1));
});
test('a delayed frame with matching media progress is not a seek',()=>{
  const c=new Clock();
  c.sample(10,0);
  assert.equal(c.sample(10.1,100),'play');
  assert.equal(c.sample(11.7,1700),'play');
  assert.equal(c.sample(15,3300),'play'); // correction under two seconds
  assert.equal(c.read(3300),15);
});

test('iframe time advances through brief stalls and freezes at 1.2 seconds',()=>{
  const c=new Clock();
  assert.equal(c.sample(20,0),'wait');
  assert.equal(c.sample(20.1,100),'play');
  assert.equal(c.sample(20.1,500),'wait');
  assert.equal(c.read(500),20.5);
  assert.equal(c.sample(20.1,1400),'stall');
  assert.equal(c.read(1500),21.3);
  assert.equal(c.sample(20.2,1600),'play');
  assert.equal(c.read(1600),20.2);
});

test('best offset expires after 2.5 seconds and resets on a discontinuity',()=>{
  const c=new Clock();
  c.sample(10,0);
  c.sample(10.8,1000);
  c.sample(11.8,2000);
  assert.equal(c.read(2499),12.499);
  assert.equal(c.read(2500),12.3);
  c.sample(11.9,2800);
  assert.ok(Math.abs(c.read(2800)-11.9)<1e-9);
});

test('transient readings recover, confirmed seeks resync even across pause',()=>{
  const c=new Clock();
  c.sample(10,0);
  assert.equal(c.sample(0,50),'verify');
  assert.equal(c.sample(10.2,200),'play');
  assert.equal(c.sample(45,220),'verify');
  assert.equal(c.sample(45.3,520),'seek');
  assert.equal(c.read(520),45.3);
  c.reset(45.3);
  assert.equal(c.sample(12,600),'verify');
  assert.equal(c.sample(12.3,900),'seek');
  assert.equal(c.sample(12.4,1000),'play');
});

test('LOVE ATTACK pairs both holds, highlights alternating runs and finishes on the chant',()=>{
  const {notes,cues}=build(song,2);
  assert.deepEqual(notes.filter(n=>n.end).map(n=>[n.lane,n.t,n.end]),[[0,160.76,163.705],[1,160.76,163.705]]);
  assert.equal(notes.filter(n=>n.gem).length,24);
  assert.equal(notes.filter(n=>n.rush).length,43);
  for(const [i,c] of cues.entries()){
    const run=notes.filter(n=>n.index===i&&n.rush);
    if(c.rush)assert.ok(run.length>=4);
    assert.ok(run.every((n,j)=>!j||n.lane!==run[j-1].lane));
    if(c.gem)assert.equal(notes.filter(n=>n.index===i&&n.gem&&n.t===c.taps.at(-1)).length,2);
  }
});

for(const entry of songs.filter(s=>s.hasChant))test(entry.slug+' supports rushes, gold chords and synchronized holds',()=>{
  const {notes,cues}=build(entry,2);
  const pairs=notes.filter(n=>n.gem||n.end);
  assert.ok(pairs.some(n=>n.gem)&&pairs.some(n=>n.end));
  for(const n of pairs){
    assert.ok(notes.some(m=>m.lane!==n.lane&&m.t===n.t&&m.end===n.end&&m.gem===n.gem));
    if(n.end)assert.ok(n.end>n.t+.5&&n.end<=n.t+4);
  }
  assert.ok(cues.some(c=>c.rush));
  for(const [index,cue] of cues.entries()){
    const phrase=notes.filter(n=>n.index===index);
    assert.equal(!!cue.dual,phrase.some(n=>!!n.end));
    assert.equal(!!cue.gem,phrase.some(n=>!!n.gem));
    const run=phrase.filter(n=>n.rush);
    if(cue.rush)assert.ok(run.length>=4&&run.every((n,i)=>!i||n.lane!==run[i-1].lane));
  }
});
