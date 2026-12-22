// node --test game/rhythm/rescene/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build,levels,videoId,start,end} from './chart.mjs';
import {Clock} from './youtube.mjs';
const songs=JSON.parse(readFileSync(new URL('../../../rescene/songs.json',import.meta.url)));
const song=songs.find(s=>s.chant?.videoId===videoId);
for(const [level,name] of levels.entries())test(name+' covers the official track, with playable spacing',()=>{
  const {notes,cues}=build(song,level);
  assert.equal(notes.length,[99,195,304][level]);
  assert.equal(notes.at(-1).t,cues.at(-1).taps.at(-1));
  assert.equal(cues.length,42);
  assert.equal(new Set(notes.map(n=>n.index).filter(i=>i!==null)).size,42);
  assert.equal(cues.filter(c=>c.text==='I am all you need').length,4);
  assert.equal(notes.filter(n=>n.end).length,1);
  if(!level)assert.ok(notes.every(n=>n.index!==null));
  const chant=notes.filter(n=>n.index!==null);
  assert.equal(chant.length,[99,151,170][level]);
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
test('iframe clock detects stalled playback and seeks',()=>{
  const c=new Clock();
  assert.equal(c.sample(20,0),'wait');
  assert.equal(c.sample(20.1,100),'play');
  assert.equal(c.sample(20.1,500),'stall');
  assert.ok(c.read(500)<20.19);
  assert.equal(c.sample(45,515),'jump');
  c.reset();
  assert.equal(c.sample(12,600),'wait');
  assert.equal(c.sample(10,630),'jump');
});
