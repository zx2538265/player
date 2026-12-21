import test from "node:test";
import assert from "node:assert/strict";
import {paint, savePoster} from "../shared/result.js";
import {bracket} from "../shared/bracket.js";
import {matchup} from "../shared/tournament.js";

test("sidebar thumbnails keep their full source crop across poster rotations", t => {
  const game = {seed:Array.from({length:31}, (_,i)=>"track-"+i),picks:[]};
  while (game.picks.length < 30) game.picks.push(matchup(game).pair[1]);
  const tree = bracket(game);
  assert.equal(tree.opponents.length,5);
  const tracks = new Map(game.seed.map(id=>[id,{title:id}]));
  const images = new Map(game.seed.map(id=>{
    const [width,height] = id === tree.champion ? [480,360] : [320,180];
    return [id,{id,width,height,naturalWidth:width,naturalHeight:height}];
  }));
  const crops = new Map();
  const ctx = new Proxy({
    createRadialGradient:()=>({addColorStop(){}}),
    drawImage(img,x,y,w,h){crops.set(img.id,[x,y,w,h]);}
  },{get:(target,key)=>target[key] ?? (()=>{})});
  const canvas = {getContext:()=>ctx};
  globalThis.getComputedStyle = ()=>({getPropertyValue:()=>""});
  t.after(()=>{delete globalThis.getComputedStyle;});
  for (const wide of [true,false,true]) {
    crops.clear();
    paint(canvas,tree,tracks,images,{name:"RESCENE"},wide);
    assert.deepEqual([canvas.width,canvas.height],wide ? [3200,2160] : [2400,3000]);
    assert.equal(crops.size,31);
    for (const [id,crop] of crops) {
      assert.deepEqual(crop,id === tree.champion ? [0,45,480,270] : [0,0,320,180],id);
    }
    // The same images are inserted in the 62px opponent list after the first draw.
    for (const id of tree.opponents) Object.assign(images.get(id),{width:62,height:35});
  }
});

const image = new Blob(["poster"], {type:"image/png"});
const name = "rescene-winner-tall.png";

test("mobile shares just the PNG immediately on tap", async () => {
  let payload;
  const task = savePoster(image, name, true, {
    canShare: data => data.files.length === 1,
    share: data => { payload = data; }
  });
  assert.deepEqual(Object.keys(payload), ["files"]);
  const [file] = payload.files;
  assert.equal(file.type, "image/png");
  assert.equal(file.name, name);
  assert.equal(await file.text(), await image.text());
  assert.equal(await task, "shared");
});

test("cancelling the share sheet does not start a download", async () => {
  const result = await savePoster(image, name, true, {
    canShare: () => true,
    share: async () => { throw new DOMException("Cancelled", "AbortError"); }
  });
  assert.equal(result, "cancelled");
});

test("desktop, missing support and blocked sharing download the same PNG", async t => {
  const downloads = [];
  t.mock.timers.enable({apis:["setTimeout"]});
  globalThis.document = {createElement: () => ({click(){downloads.push(this.download);}})};
  t.after(() => { delete globalThis.document; });
  const blocked = {canShare:()=>true, share:async()=>{throw new DOMException("Blocked","NotAllowedError");}};
  assert.equal(await savePoster(image, name, false, {canShare:()=>true,share:()=>{}}), "download");
  assert.equal(await savePoster(image, name, true, {}), "download");
  assert.equal(await savePoster(image, name, true, {canShare:()=>false,share:()=>{}}), "download");
  assert.equal(await savePoster(image, name, true, blocked), "download");
  assert.deepEqual(downloads, [name,name,name,name]);
  t.mock.timers.tick(60000);
});
