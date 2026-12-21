import test from "node:test";
import assert from "node:assert/strict";
import { frameScale } from "../shared/frame-scale.js";

test("compensate fractional emulation scales independently of screen pixel ratio", () => {
  const box = {width:188.8,height:200};
  for (const ratio of [1.25, 2, 2.4, 3]) {
    const size = {width:Math.round(box.width/ratio),height:Math.round(box.height/ratio)};
    assert.ok(Math.abs(frameScale(box,size)-ratio)<0.02);
  }
  for (const size of [undefined,box,{width:189,height:200},{width:0,height:0},{width:189,height:90}])
    assert.equal(frameScale(box,size),1);
});
