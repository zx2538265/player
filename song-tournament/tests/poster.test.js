import test from "node:test";
import assert from "node:assert/strict";
import {savePoster} from "../shared/result.js";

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
