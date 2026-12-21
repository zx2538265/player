import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { playbackSources } from "../sources.mjs";

const read = name => JSON.parse(readFileSync(new URL("../rescene/" + name, import.meta.url)));
const songs = read("songs.json");
const evidence = read("metadata.json");

test("RESCENE catalog and source selection", () => {
  assert.equal(songs.length, 31);
  assert.equal(new Set(songs.map(s => s.id)).size, songs.length);
  assert.equal(songs.filter(s => s.sources.mv).length, 16);
  const videos = {
    "pretty-girl": ["qZlu2j2SiBA", "YVjcmz9sBIs"],
    "mood": ["v5we0mJpoDM", "5rFDUT1DoBM"],
    "love-frequency": ["Ihsh9VRZLlo", "39gg4Su8MI8"],
    "busy-boy": ["ewubELWBMaE", "c70TkZH7fr0"]
  };
  for (const [id, expected] of Object.entries(videos)) {
    const track = songs.find(song => song.id === id);
    assert.deepEqual(playbackSources(track).map(s => s.videoId), expected);
    assert.ok(evidence[expected[0]].title.endsWith(track.sources.mv.label));
  }
  const seen = new Set();
  for (const song of songs) {
    const { audio, mv } = song.sources;
    assert.ok(song.title && song.album && song.artist === "RESCENE");
    assert.equal(audio.channel, "RESCENE - Topic");
    assert.equal(song.defaultSource, mv ? "mv" : "audio");
    assert.deepEqual(playbackSources(song), mv ? [mv, audio] : [audio]);
    assert.deepEqual(playbackSources(song, {audioOnly: true}), [audio]);
    for (const source of playbackSources(song)) {
      const id = source.videoId;
      assert.match(id, /^[\w-]{11}$/);
      assert.ok(!seen.has(id), id);
      seen.add(id);
      const entry = evidence[id];
      const title = id === "Ihsh9VRZLlo" ? "고백주파수" : song.title;
      assert.ok(entry.title.toLowerCase().includes(title.toLowerCase()), song.title);
      assert.equal(entry.author, source.channel);
      assert.equal(+entry.duration, source.durationSeconds);
      assert.ok(source.durationSeconds > 0);
      if (source === mv && !videos[song.id]) assert.match(entry.title, /\bMV\b/);
    }
  }
  assert.equal(seen.size, Object.keys(evidence).length);
});
