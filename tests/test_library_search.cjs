const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const test = require("node:test");

const context = { URL };
vm.runInNewContext(fs.readFileSync(require.resolve("../playlist.js"), "utf8"), context);
const work = {
  title: "舞台幕後", artist: "RESCENE", tags: ["RESCENE"], type: "花絮",
  playlists: ["精選"], url: "https://allenka.com/?v=-glMdOcqLEo"
};
const link = "https://youtu.be/-glMdOcqLEo?si=abc&t=15";
function search(query, artists = [], types = [], list = "") {
  return context.selectWorks([work], query, artists, types, "curated", list);
}

test("不同 YouTube 連結格式以大小寫相符的影片 ID 搜尋", () => {
  for (const query of [
    link, " https://www.youtube.com/watch?list=123&v=-glMdOcqLEo&t=1 ",
    "youtube.com/shorts/-glMdOcqLEo?feature=share",
    "https://m.youtube.com/live/-glMdOcqLEo#t=5",
    "https://www.youtube.com/embed/-glMdOcqLEo"
  ]) assert.deepEqual(search(query), [work], query);
  for (const query of [link.toLowerCase(), "https://youtu.be/-glMdOcqLEoX", "https://example.org/watch?v=-glMdOcqLEo"]) {
    assert.deepEqual(search(query), []);
  }
});

test("原片連結也可命中，並保留篩選與關鍵字搜尋", () => {
  const external = { ...work, url: "https://www.threads.com/post/1", sourceUrl: link };
  assert.deepEqual(context.selectWorks([external], "youtube.com/watch?v=-glMdOcqLEo", [], [], "curated"), [external]);
  assert.deepEqual(search(link, ["RESCENE"], ["花絮"], "精選"), [work]);
  assert.deepEqual(search(link, ["其他"]), []);
  assert.deepEqual(search(link, [], ["其他"]), []);
  assert.deepEqual(search(link, [], [], "其他"), []);
  assert.deepEqual(search("rescene 幕後"), [work]);
  assert.deepEqual(search(""), [work]);
});
