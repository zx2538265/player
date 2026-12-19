"use strict";
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const filters = ["artist", "type", "playlist", "sort"];
const tabs = {home:"首頁", saved:"我的收藏", history:"觀看紀錄"};
let tab = Object.hasOwn(tabs, params.get("tab")) ? params.get("tab") : "home";
let dialogue = params.has("lines");
let works = [], lines, request, revision = 0, slide = 0;
let limit = Number(history.state?.limit) || 24;
let saved = new Set(previewState.read("saved") || []);
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
const stamp = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)]
  .slice(seconds >= 3600 ? 0 : 1).map(n => String(n).padStart(2,"0")).join(":");
const normalize = text => text.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
async function getJSON(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error(path);
  return response.json();
}
function updateURL() {
  const view = new URLSearchParams({tab});
  for (const id of [...filters, "q"]) if ($(id).value) view.set(id, $(id).value);
  if (dialogue) view.set("lines","1");
  history.replaceState({limit}, "", "?" + view);
  return view.toString();
}
function playerLink(work, at, queue) {
  if (!work.vid) return work.url;
  const p = new URLSearchParams({v:work.vid, view:location.search.slice(1)});
  if (at != null) p.set("t", Math.max(0, at));
  if (queue) {
    p.set("playlist", $("playlist").value);
    p.set("queue", queue);
  }
  return "index.html?" + p;
}
function favorite(work) {
  const btn = node("button", null, "heart");
  btn.dataset.key = work.id;
  btn.onclick = () => {
    const next = new Set(saved);
    if (next.has(work.id)) next.delete(work.id);
    else next.add(work.id);
    if (!previewState.save("saved", [...next])) return alert("無法儲存收藏，請確認瀏覽器允許網站儲存資料");
    saved = next;
    if (tab === "saved") render();
    else syncHearts();
  };
  return btn;
}
function syncHearts() {
  document.querySelectorAll(".heart").forEach(btn => {
    const on = saved.has(btn.dataset.key);
    btn.textContent = on ? "♥" : "♡";
    btn.title = on ? "取消收藏" : "加入收藏";
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-pressed", on);
  });
}
function cover(work, href, big) {
  const link = node("a", null, "cover");
  link.href = href;
  link.setAttribute("aria-label", work.title);
  const img = new Image();
  img.alt = "";
  img.loading = big ? "eager" : "lazy";
  const src = big ? work.shareImage || work.libraryThumbnail : work.libraryThumbnail || work.shareImage;
  img.onerror = () => {
    if (work.image && img.src !== new URL(work.image, location.href).href) img.src = work.image;
    else link.replaceChildren(node("span",work.artist));
  };
  if (src || work.image) img.src = src ? "../" + src : work.image;
  link.append(img);
  if (work.pos) {
    const bar = node("progress");
    bar.max = work.pos.duration;
    bar.value = work.pos.seconds;
    link.append(bar, node("small","看到 " + stamp(work.pos.seconds)));
  } else if (work.done) link.append(node("small","已看完"));
  return link;
}
function card(work, queue, hits) {
  const href = playerLink(work, hits ? hits[0][0] - 3 : null, queue);
  const el = node("article");
  const title = node("a", work.title, "name");
  title.href = href;
  const meta = node("div", work.artist, "meta");
  meta.append(node("span", [work.type,work.date.replaceAll("-","/")].filter(Boolean).join(" · ")));
  el.append(cover(work, href), favorite(work), meta, title);
  if (hits) {
    let shown = 0;
    const more = node("button", null, "extra");
    function add() {
      more.remove();
      for (const [time,text] of hits.slice(shown,shown+4)) {
        const link = node("a", null, "hit");
        link.href = playerLink(work,time-3,queue);
        link.append(node("b", stamp(time)), text);
        el.append(link);
        shown++;
      }
      if (shown < hits.length) {
        more.textContent = "還有 " + (hits.length - shown) + " 句 ›";
        el.append(more);
      }
    }
    more.onclick = add;
    add();
  }
  return el;
}
function feature(items) {
  const work = items[slide % items.length];
  const href = playerLink(work);
  const details = node("div",null,"intro");
  const title = node("a",work.title,"headline");
  title.href = href;
  const go = node("a",work.pos ? "▶　繼續觀看" : "▶　立即觀看","go");
  go.href = href;
  const actions = node("div",null,"actions");
  actions.append(go, favorite(work));
  const pager = node("div",null,"pager");
  items.forEach((item,n) => {
    const button = node("button");
    button.setAttribute("aria-label",item.title);
    button.setAttribute("aria-current",String(item === work));
    button.onclick = () => { slide = n; feature(items); };
    pager.append(button);
  });
  details.append(node("strong","本期精選　 /　" + work.artist), title, actions, pager);
  $("feature").replaceChildren(cover(work,href,true),details);
  syncHearts();
}
function refreshProgress() {
  for (const work of works) {
    const entry = previewState.read("history:" + work.vid);
    work.pos = previewState.position(work.vid);
    work.done = entry?.done;
    work.time = Math.max(entry?.time || 0,work.pos?.updatedAt || 0);
  }
}
async function render() {
  const current = ++revision;
  updateURL();
  const q = $("q").value.trim(), artist = $("artist").value, type = $("type").value, list = $("playlist").value;
  const home = tab === "home" && !q && !artist && !type && !list && !dialogue && $("sort").value === "newest";
  document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-current",String(b.dataset.tab === tab)));
  $("mode").setAttribute("aria-pressed",String(dialogue));
  $("mode").textContent = dialogue ? "搜尋作品" : "搜尋台詞";
  $("q").placeholder = dialogue ? "輸入台詞，例如「低配版 Karina」" : "搜尋作品、藝人或 YouTube 連結";
  $("reset").hidden = !(q || artist || type || list || dialogue);
  $("sort").hidden = tab === "history";
  $("title").textContent = tab !== "home" ? tabs[tab] : dialogue ? "台詞搜尋" : home ? "最新翻譯" : list || "作品一覽";
  for (const id of ["grid","resume","feature"]) $(id).replaceChildren();
  $("more").hidden = $("play").hidden = true;
  let result = selectWorks(works,dialogue ? "" : q,artist ? [artist] : [],type ? [type] : [],$("sort").value,list);
  if (tab === "saved") result = result.filter(w => saved.has(w.id));
  if (tab === "history") result = result.filter(w => w.time).sort((a,b) => b.time-a.time);
  const hits = new Map();
  if (dialogue) {
    if (!q) { $("count").textContent = "輸入台詞，點選結果可提前 3 秒播放"; return; }
    $("count").textContent = "搜尋字幕中…";
    try {
      request ??= getJSON("lines.json");
      lines = await request;
    } catch {
      request = null;
      if (current === revision) $("count").textContent = "字幕索引載入失敗，請重新搜尋";
      return;
    }
    if (current !== revision) return;
    const term = normalize(q);
    for (const w of result) {
      const matches = lines[w.vid]?.filter(([,text]) => normalize(text).includes(term));
      if (matches?.length) hits.set(w,matches);
    }
    result = result.filter(w => hits.has(w));
  }
  if (home && result.length) {
    const recent = result.filter(w => w.pos).sort((a,b) => b.time-a.time).slice(0,6);
    if (recent.length) {
      const row = node("div",null,"row");
      row.append(...recent.map(w => card(w)));
      $("resume").append(node("h2","繼續觀看"),row);
    }
    feature(result.slice(0,5));
  }
  const queue = list ? [...new Set(result.map(w => w.vid).filter(Boolean))].join(",") : "";
  if (queue) {
    $("play").hidden = false;
    $("play").href = playerLink(result.find(w => w.vid),0,queue);
  }
  $("count").textContent = result.length ? result.length + " 部" : $("reset").hidden && tab !== "home" ?
    (tab === "saved" ? "點選封面愛心即可收藏" : "播放影片後，會在這裡留下紀錄") : "沒有符合的結果";
  $("grid").append(...result.slice(0,limit).map(w => card(w,queue,hits.get(w))));
  $("more").hidden = result.length <= limit;
  syncHearts();
}
async function init() {
  const data = await getJSON("../data/library.json");
  works = data.works.filter(w => /^https:\/\//.test(w.url)).map(w => ({...w,vid:localVideoId(w)}));
  refreshProgress();
  for (const [id,label,values] of [
    ["artist","全部藝人",works.flatMap(w => w.tags)],
    ["type","全部類型",works.map(w => w.type || "待分類")],
    ["playlist","所有系列",works.flatMap(w => w.playlists || [])]
  ]) {
    $(id).add(new Option(label,""));
    for (const value of new Set(values)) $(id).add(new Option(value,value));
  }
  $("q").value = params.get("q") || "";
  const change = () => { limit = 24; render(); };
  for (const id of filters) {
    if ([...$(id).options].some(o => o.value === params.get(id))) $(id).value = params.get(id);
    $(id).onchange = () => {
      if (id === "playlist") $("sort").value = $("playlist").value ? "upload-oldest" : "newest";
      change();
    };
  }
  $("reset").onclick = () => {
    for (const id of filters) $(id).selectedIndex = 0;
    $("q").value = "";
    dialogue = false;
    change();
  };
  document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => {
    tab = b.dataset.tab;
    $("reset").click();
    window.scrollTo(0,0);
  });
  let timer;
  $("q").oninput = () => { clearTimeout(timer); timer = setTimeout(change,180); };
  $("mode").onclick = () => { dialogue = !dialogue; change(); $("q").focus(); };
  $("more").onclick = () => { limit += 24; render(); };
  window.addEventListener("pageshow", e => {
    if (e.persisted) {
      saved = new Set(previewState.read("saved") || []);
      refreshProgress();
      render();
    }
  });
  window.addEventListener("pagehide", () => {
    try { sessionStorage.setItem("preview:scroll",JSON.stringify([location.search,scrollY,limit])); } catch {}
  });
  let last;
  try { last = JSON.parse(sessionStorage.getItem("preview:scroll")); } catch {}
  if (last && last[0] === location.search) limit = last[2];
  await render();
  if (last && last[0] === location.search) window.scrollTo(0,last[1]);
}
init().catch(() => { $("count").textContent = "暫時無法載入作品，請重新整理"; });
