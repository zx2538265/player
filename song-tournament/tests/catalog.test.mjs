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
  assert.equal(songs.filter(s => s.sources.mv).length, 12);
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
      assert.ok(entry.title.toLowerCase().includes(song.title.toLowerCase()), song.title);
      assert.equal(entry.author, source.channel);
      assert.equal(+entry.duration, source.durationSeconds);
      assert.ok(source.durationSeconds > 0);
      if (source === mv) assert.match(entry.title, /\bMV\b/);
    }
  }
  assert.equal(seen.size, Object.keys(evidence).length);
});
