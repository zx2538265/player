import test from "node:test";
import assert from "node:assert/strict";
import { auditionPositions } from "../shared/sources.js";

test("reload restores both playheads and active video only for the same match", () => {
  const db = new Map();
  const storage = {getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
  const load = match => auditionPositions(storage,"rescene",match);
  const positions = load("first");
  for (const [id,time] of [["a",35.5],["b",81]]) {
    positions.select(id);
    positions.save({getPlayerState:()=>1,getCurrentTime:()=>time},id);
  }
  const restored = load("first");
  assert.equal(restored.active,"b");
  assert.equal(restored.get("a"),35.5);
  assert.equal(restored.get("b"),81);
  assert.equal(load("next").get("b"),0);
  restored.clear();
  assert.equal(load("first").get("a"),0);
});

test("switching songs remembers each playhead only for the current matchup", () => {
  const positions = auditionPositions();
  const save = (id, state, time, loaded = id) => positions.save({
    getVideoData: () => ({video_id: loaded}),
    getPlayerState: () => state,
    getCurrentTime: () => time
  }, id);
  save("a", 1, 43.25);
  save("b", 2, 15);
  save("a", 3, 0);
  save("b", 1, 43.25, "a");
  assert.equal(positions.get("a"), 43.25);
  assert.equal(positions.get("b"), 15);
  save("a", 0, 180);
  assert.equal(positions.get("a"), 0);
  assert.equal(auditionPositions().get("b"), 0);
});
