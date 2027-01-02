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

test("播放器在外部腳本載入前即可返回原搜尋與篩選", () => {
  for (const prefix of ["", "test/"]) {
    const html = fs.readFileSync(require.resolve("../"+prefix+"index.html"), "utf8");
    const initial = html.split("<script src=")[0];
    const back = {};
    const page = {
      URLSearchParams,
      window: {location:{search:"?v=-glMdOcqLEo&view=q%3Dabc%26artist%3Da%26artist%3Db"}},
      document: {querySelector: () => back}
    };
    for (const match of initial.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInNewContext(match[1],page);
    assert.equal(back.href,prefix+"library.html?q=abc&artist=a&artist=b");
  }
});

test("Library 分列原片與中字日期，原片換算台灣日期，缺值時僅顯示中字", () => {
  const dates = uploadedAt => context.libraryDates({ uploadedAt, date: "2026-12-11" });
  assert.equal(dates("2025-08-12T16:01:00Z"), "原片 2025/08/13 · 中字 2026/12/11");
  assert.equal(dates("2025-08-13"), "原片 2025/08/13 · 中字 2026/12/11");
  for (const value of [undefined, null, "invalid"]) assert.equal(dates(value), "中字 2026/12/11");
});

test("清單優先用繁中縮圖，缺圖或載入失敗時沿用 YouTube，兩者都失敗才顯示文字", () => {
  const js = fs.readFileSync(require.resolve("../library.js"), "utf8");
  const page = {
    ...context, location: {href:"https://allenka.com/library.html"},
    libraryState: {read:()=>null},
    Image: class { replaceWith(item) { this.replacement = item; } },
    document: { createElement: tag => ({
      tag, children: [], append(...items) { this.children.push(...items); },
      setAttribute() {}, addEventListener(event, fn) { this[event] = fn; },
      replaceWith(item) { this.replacement = item; }
    }) }
  };
  vm.runInNewContext(js.slice(0, js.indexOf("function card(")) + "\ndurations = {};", page);
  const image = "https://i.ytimg.com/vi/-glMdOcqLEo/hqdefault.jpg";
  const libraryThumbnail = "data/covers/test.webp";
  const card = fields => page.cover({ ...work, ...fields }, work.url).children[0];
  const preview = card({ image, libraryThumbnail }, 4);
  assert.equal(preview.loading, "lazy");
  assert.equal(preview.src, libraryThumbnail);
  preview.onerror();
  assert.equal(preview.src, image);
  preview.onerror();
  assert.equal(preview.replacement.className, "cover-fallback");
  assert.equal(card({ image }, 0).src, image);
  assert.equal(card({}, 0).className, "cover-fallback");
});

function libraryPage(prefix) {
  const js = fs.readFileSync(require.resolve("../"+prefix+"library.js"), "utf8");
  const elements = new Map();
  const element = () => ({
    value: "", querySelectorAll: () => [], setAttribute() {}, replaceChildren() {},
    classList: { toggle() {} }
  });
  const document = {
    ...element(), createElement: element, querySelector: element,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    }
  };
  const items = ["2026-02-01", null, "2026-01-01", "2026-02-01"].map((uploadedAt,i) =>
    ({...work, date: "2026-03-01", uploadedAt, vid: String(i).repeat(11)}));
  const location = {search: "?playlist=精選"};
  const cards = [];
  const page = {
    ...context, document, URLSearchParams, location, items, cards, matchMedia: () => ({}),
    history: {replaceState(state, title, url) { location.search = url; }}
  };
  vm.runInNewContext(js.slice(0, js.lastIndexOf("initHeader();")), page);
  Object.assign(page, {
    section: () => ({append() {}}),
    card: (w, queue) => cards.push([w.vid, queue]),
    listTools: (rows, queue) => { page.start = rows[0].vid; page.queue = queue; }
  });
  vm.runInNewContext('works = items; lists = new Map([["精選",{name:"精選",items}]]); restore();', page);
  return page;
}

test("影片和直播分頁、舊網址、跨分類搜尋及字幕台詞", async () => {
  for (const prefix of ["", "test/"]) {
    const page = libraryPage(prefix);
    page.items[1].type = "直播";
    page.items[2].type = "";
    page.json = async () => ({[page.items[1].vid]: [[10,"舞台"]]});
    const sections = [];
    page.section = title => { sections.push(title); return {append() {}}; };
    page.listCards = () => {};
    const ids = [];
    page.card = w => ids.push(page.items.indexOf(w));
    async function check(query, expected, tab) {
      ids.length = sections.length = 0;
      page.location.search = query;
      page.restore();
      await page.render();
      assert.deepEqual(ids, expected);
      assert.equal(new URLSearchParams(page.location.search).get("tab"), tab);
      assert.equal(page.document.getElementById("type-control").hidden, tab!=="videos");
    }
    await check("", [0,2,3], "videos");
    await check("?tab=home", [0,2,3], "videos");
    await check("?tab=home&type=直播", [1], "live");
    await check("?tab=live&q=舞台", [0,2,3,1,1], "live");
    assert.deepEqual(sections, ["影片","直播","字幕台詞 · 點選提前 3 秒播放"]);
    await check("?tab=videos&q=舞台&mode=直播", [1], "videos");
    await check("?tab=live", [1], "live");
  }
});

test("系列卡片預設最新，播放佇列固定最早，同時上傳維持原順序且缺日期排最後", async () => {
  for (const prefix of ["", "test/"]) {
    const page = libraryPage(prefix);
    const {items,document,location,cards} = page;
    items[1].type = "直播";
    const queue = [2,0,3,1].map(i=>items[i].vid).join(",");
    for (const order of [[0,3,2,1], [2,0,3,1]]) {
      cards.length = 0;
      await page.render();
      assert.deepEqual(cards, order.map(i=>[items[i].vid, queue]));
      assert.equal(page.start, items[2].vid);
      assert.equal(page.queue, queue);
      document.getElementById("list-sort").value = "oldest";
    }
    assert.equal(new URLSearchParams(location.search).get("listSort"), "oldest");
  }
});

test("清單未指定影片時選最新上傳，保留清單順序與指定影片", async () => {
  const html = fs.readFileSync(require.resolve("../index.html"), "utf8");
  const start = html.slice(html.indexOf("    async function startPlayer()"), html.indexOf("    startPlayer();"));
  const works = [
    ["BBBBBBBBBBB", "2026-03-01"], ["AAAAAAAAAAA", "2026-01-01"],
    ["CCCCCCCCCCC", "2026-02-01"], ["DDDDDDDDDDD", null]
  ].map(([id, uploadedAt]) => ({ ...work, uploadedAt, url: "https://allenka.com/?v=" + id }));
  async function open(params = {}) {
    const page = {
      ...context, query: new URLSearchParams(params), queueName: "精選",
      initialVideoId: params.v || "", queueIds: params.queue?.split(",") || [], queueIndex: -1,
      loadCatalog: async () => ({ works }),
      document: { createElement: () => ({}), head: { appendChild() {} } },
      Option: function () {}, queueSelect: { add() {} }, videoIdInput: {}, infoEl: {},
      renderQueue() {}, updateVideoShare() {}
    };
    vm.runInNewContext(start, page);
    await page.startPlayer();
    assert.equal(page.infoEl.textContent, undefined);
    assert.equal(page.queueIds[page.queueIndex], page.videoIdInput.value);
    return page;
  }
  const page = await open();
  assert.deepEqual(page.queueIds, ["AAAAAAAAAAA", "CCCCCCCCCCC", "BBBBBBBBBBB", "DDDDDDDDDDD"]);
  assert.equal(page.initialVideoId, "BBBBBBBBBBB");
  assert.equal((await open({ v: "AAAAAAAAAAA" })).initialVideoId, "AAAAAAAAAAA");
  assert.equal((await open({ sort: "upload-newest" })).queueIndex, 0);
  assert.equal((await open({ queue: "AAAAAAAAAAA,CCCCCCCCCCC" })).initialVideoId, "CCCCCCCCCCC");
});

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
