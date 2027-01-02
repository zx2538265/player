"use strict";
const $ = id => document.getElementById(id);
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
function button(text, action, cls) {
  const b = node("button",text,cls);
  b.onclick = action;
  return b;
}
function link(text, href, cls) {
  const a = node("a",text,cls);
  a.href = href;
  return a;
}
async function json(path) {
  const res = await fetch(path,{cache:"no-cache"});
  if (!res.ok) throw Error(path);
  return res.json();
}
const stamp = s => [Math.floor(s/3600), Math.floor(s/60)%60, Math.floor(s%60)]
  .slice(s>=3600 ? 0 : 1).map(n => String(n).padStart(2,"0")).join(":");
const normalize = s => s.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
const localLists = {later:"稍後觀看"};
function watchLater() {
  const merged = libraryState.read("watch-later");
  if (Array.isArray(merged)) return new Set(merged);
  return new Set();
}
// Membership keeps insertion order. Reordering never changes when an item was added.
function manualIds(ids) {
  const saved = libraryState.read("watch-later-order");
  const known = new Set(Array.isArray(saved) ? saved.filter(id=>ids.has(id)) : []);
  return [...[...ids].reverse().filter(id=>!known.has(id)), ...known];
}
function orderedLater(items,order) {
  const ids = order==="manual" ? manualIds(later) : [...later];
  if (order!=="manual" && order!=="first") ids.reverse();
  const byId = new Map(items.map(w=>[w.id,w]));
  return ids.map(id=>byId.get(id)).filter(Boolean);
}
let works, durations, slugs, lists, later, subtitleRequest;
let tab, list, mode, limit, revision = 0, appendMore;
const artists = new Set(), types = new Set();
const filters = {artist:artists,type:types};
let toastTimer, searchTimer;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").hidden = true,2300);
}
function refresh() {
  later = watchLater();
  for (const w of works) {
    const h = libraryState.read("history:" + w.vid);
    w.pos = libraryState.position(w.vid);
    w.time = Math.max(h?.time || 0, w.pos?.updatedAt || 0);
    w.done = h?.done;
  }
  lists = new Map(Object.entries(localLists).map(([key,name]) =>
    [key,{key,name,items:works.filter(w => later.has(w.id))}]));
  for (const w of works) for (const name of w.playlists || []) {
    if (!lists.has(name)) lists.set(name,{key:name,name,items:[]});
    lists.get(name).items.push(w);
  }
}
function restore() {
  const p = new URLSearchParams(location.search);
  const requested = p.get("tab");
  if (requested === "history") tab = "history";
  else if (["lists","saved"].includes(requested) || p.has("playlist")) tab = "lists";
  else tab = requested === "live" || ((!requested || requested === "home") && p.getAll("type").join() === "直播") ? "live" : "videos";
  list = p.get("tab") === "saved" || p.get("playlist") === "saved" ? "later" : lists.has(p.get("playlist")) ? p.get("playlist") : "";
  for (const [key,selected] of Object.entries(filters)) {
    selected.clear();
    if (key==="type" && tab!=="videos") continue;
    const names = new Set([...$(key+"-filter").querySelectorAll("input")].map(input=>input.value));
    for (const value of p.getAll(key)) if (names.has(value)) selected.add(value);
  }
  mode = p.has("lines") ? "字幕台詞" : p.get("mode") || "全部";
  $("q").value = p.get("q") || "";
  $("sort").value = p.get("sort") || "newest";
  $("list-sort").value = p.get("listSort")==="oldest" ? "oldest" : "newest";
  $("later-sort").value = p.get("laterSort") || "recent";
  if (!$("later-sort").value) $("later-sort").value = "recent";
  limit = history.state?.limit || 24;
  setSearchOpen(!!$("q").value || mode==="字幕台詞");
}
function address(push) {
  const p = new URLSearchParams({tab});
  if (list) p.set("playlist",list);
  if (list && !Object.hasOwn(localLists,list) && $("list-sort").value==="oldest") p.set("listSort","oldest");
  if (list==="later") p.set("laterSort",$("later-sort").value);
  for (const [key,selected] of Object.entries(filters)) for (const value of selected) p.append(key,value);
  for (const key of ["q","sort"]) if ($(key).value) p.set(key,$(key).value);
  if (mode !== "全部") p.set("mode",mode);
  history[push ? "pushState" : "replaceState"]({limit},"","?"+p);
}
function go(next, key="") {
  clearTimeout(searchTimer);
  tab = next;
  list = key;
  artists.clear();
  types.clear();
  $("q").value = "";
  $("sort").value = "newest";
  $("list-sort").value = "newest";
  $("later-sort").value = "recent";
  mode = "全部";
  setSearchOpen(false);
  change(true);
}
function change(push=false) {
  limit = 24;
  window.scrollTo(0,0);
  render(push);
}
function player(w,queue,at) {
  if (!w.vid) return w.url;
  const p = new URLSearchParams({v:w.vid,view:location.search.slice(1)});
  if (at != null) p.set("t",Math.max(0,Math.floor(at)));
  if (queue) {
    p.set("playlist",localLists[list] || list);
    p.set("queue",queue);
  }
  return "index.html?"+p;
}
async function share(url) {
  try { await navigator.clipboard.writeText(url); toast("已複製分享連結"); }
  catch { window.prompt("複製分享連結",url); }
}
function updateLaterButton(el) {
  const added = later.has(el.dataset.id);
  el.textContent = added ? "已加入 ✓" : "＋ 稍後觀看";
  el.setAttribute("aria-pressed",String(added));
  el.title = added ? "從稍後觀看移除" : "加入稍後觀看";
}
function toggleLater(w) {
  const next = watchLater();
  const remove = next.has(w.id);
  if (remove) next.delete(w.id);
  else next.add(w.id);
  if (!libraryState.save("watch-later",[...next])) return toast("瀏覽器無法儲存稍後觀看清單");
  if (remove && libraryState.read("watch-later-order")) libraryState.save("watch-later-order",manualIds(next));
  toast((remove ? "已移出" : "已加入") + localLists.later);
  refresh();
  if (list==="later") render();
  else document.querySelectorAll(".watch-later").forEach(updateLaterButton);
}
function forget(items, all=false) {
  if (all && !confirm("清除這個瀏覽器的所有觀看紀錄和續看進度？")) return;
  try {
    for (const w of items) {
      libraryState.storage.removeItem("yt-srt-progress-v1:"+w.vid);
      libraryState.storage.removeItem("history:"+w.vid);
    }
  } catch { return toast("無法清除紀錄"); }
  refresh();
  render();
}
function actions(w) {
  const box = node("div",null,"actions");
  const save = button("",()=>toggleLater(w),"watch-later");
  save.dataset.id = w.id;
  updateLaterButton(save);
  box.append(save,button("分享",()=>share(w.vid ? "https://allenka.com/share/"+w.vid+"/" : w.url)));
  const yt = w.sourceUrl || (w.vid && "https://youtu.be/"+w.vid);
  if (yt && /^https:\/\/(?:[\w.-]+\.)?(youtube\.com|youtu\.be)\//i.test(yt)) {
    const a = link("YouTube ↗",yt);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    box.append(a);
  }
  if (tab === "history") box.append(button("移除紀錄",()=>forget([w])));
  return box;
}
function cover(w,href,badge) {
  const a = link(null,href,"cover");
  a.setAttribute("aria-label",w.title);
  const img = new Image();
  img.alt = "";
  img.loading = "lazy";
  const src = w.libraryThumbnail || w.shareImage || w.image;
  img.onerror = () => {
    if (w.image && img.src !== new URL(w.image,location.href).href) img.src = w.image;
    else img.replaceWith(node("span",w.artist,"cover-fallback"));
  };
  if (src) img.src = src;
  a.append(src ? img : node("span",w.artist,"cover-fallback"));
  const seconds = libraryState.read("duration:"+w.vid) || w.pos?.duration || durations[w.vid];
  if (badge || seconds) a.append(node("small",badge || stamp(seconds)));
  if (!badge && (w.pos || w.done)) {
    const bar = node("progress");
    bar.max = 1;
    bar.value = w.done ? 1 : w.pos.seconds/w.pos.duration;
    a.append(bar);
  }
  return a;
}
function card(w,queue,hits) {
  const href = player(w,queue,hits ? hits[0][0]-3 : null);
  const article = node("article");
  const info = node("div",null,"info");
  const title = link(w.title,href,"name");
  title.title = w.title;
  info.append(title,node("div",[w.artist,w.type].filter(Boolean).join(" · "),"meta"),
    node("div",libraryDates(w),"meta dates"));
  if (tab === "history") info.append(node("strong",w.done ? "已看完" : w.pos ? "上次看到 "+stamp(w.pos.seconds) : "已觀看"));
  article.append(cover(w,href),info);
  article.append(actions(w));
  if (hits) {
    let shown = 0;
    const more = button("",add,"extra");
    function add() {
      more.remove();
      for (const [time,text] of hits.slice(shown,shown+4)) {
        const a = link(null,player(w,queue,time-3),"hit");
        a.append(node("b",stamp(time)),text);
        article.append(a);
        shown++;
      }
      if (shown < hits.length) {
        more.textContent = "還有 "+(hits.length-shown)+" 句 ›";
        article.append(more);
      }
    }
    add();
  }
  return article;
}
function section(title,cls="grid") {
  if (title) $("results").append(node("h2",title));
  const grid = node("div",null,cls);
  $("results").append(grid);
  return grid;
}
function listCards(items) {
  for (const personal of [true,false]) {
    const group = items.filter(l => Object.hasOwn(localLists,l.key) === personal);
    if (!group.length) continue;
    const grid = section(personal ? "我的播放清單" : "系列播放清單");
    for (const l of group) {
      const a = link(null,"?tab=lists&playlist="+encodeURIComponent(l.key),"collection");
      a.onclick = e => {
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); go("lists",l.key); }
      };
      const latest = selectWorks(l.items,"",[],[],"upload-newest","")[0];
      if (personal) a.append(node("i","◷",l.key));
      else {
        const pic = cover(latest,a.href,"☷  "+l.items.length+" 部");
        const div = node("div",null,"cover");
        div.append(...pic.childNodes);
        a.append(div);
      }
      a.append(node("div",l.name,"name"),node("span",l.items.length+" 部影片","meta"));
      grid.append(a);
    }
  }
}
function moveLater(items,from,to) {
  if (from===to || to<0 || to>=items.length) return;
  const visible = items.map(w=>w.id);
  const slots = new Set(visible);
  visible.splice(to,0,visible.splice(from,1)[0]);
  // Only reorder the matching slots when searching within the list.
  let index = 0;
  const next = manualIds(later).map(id=>slots.has(id) ? visible[index++] : id);
  if (!libraryState.save("watch-later-order",next)) return toast("無法儲存手動排序");
  limit = Math.max(limit,to+1);
  render();
  document.querySelectorAll(".grip")[to]?.focus({preventScroll:true});
  toast("已移至第 "+(to+1)+" 部");
}
function addReorderControls(article,items,index) {
  const controls = node("div",null,"reorder");
  const grip = button("⠿",null,"grip");
  grip.setAttribute("aria-label","拖曳排序，或按上下方向鍵移動第 "+(index+1)+" 部影片");
  grip.onkeydown = e=>{
    if (!["ArrowUp","ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    moveLater(items,index,index+(e.key==="ArrowUp" ? -1 : 1));
  };
  grip.onpointerdown = e=>{
    if (!e.isPrimary || e.button!==0) return;
    const grid = article.parentElement;
    grip.setPointerCapture(e.pointerId);
    article.classList.add("moving");
    let y = e.clientY, target = article, frame;
    function update() {
      if (!grid.isConnected || !grid.children.length) return cleanup();
      const edge = innerWidth<=720 ? 100 : 48;
      if (y<edge || y>innerHeight-48) window.scrollBy(0,y<edge ? -10 : 10);
      const rows = [...grid.children];
      const next = rows.find(row=>row.getBoundingClientRect().bottom>=y) || rows.at(-1);
      if (next!==target) {
        target.classList.remove("before","after");
        target = next;
        if (target!==article) target.classList.add(rows.indexOf(target)<index ? "before" : "after");
      }
      frame = requestAnimationFrame(update);
    }
    grip.onpointermove = event=>{ y=event.clientY; };
    function cleanup() {
      cancelAnimationFrame(frame);
      article.classList.remove("moving");
      target.classList.remove("before","after");
      grip.onpointermove = grip.onpointerup = grip.onlostpointercapture = null;
    }
    grip.onlostpointercapture = cleanup;
    grip.onpointerup = event=>{
      y=event.clientY;
      cancelAnimationFrame(frame);
      update();
      const to = [...grid.children].indexOf(target);
      cleanup();
      moveLater(items,index,to);
    };
    update();
  };
  controls.append(grip);
  for (const step of [-1,1]) {
    const b = button(step<0 ? "↑" : "↓",()=>moveLater(items,index,index+step));
    b.setAttribute("aria-label",step<0 ? "上移" : "下移");
    b.disabled = index+step<0 || index+step>=items.length;
    controls.append(b);
  }
  article.prepend(controls);
}
function listTools(items,queue) {
  const bar = $("toolbar");
  bar.append(button("‹ 播放清單",()=>go("lists")),node("h1",lists.get(list).name));
  if (queue) {
    bar.append(link("▶ 全部播放",player(items.find(w=>w.vid),queue,0),"play"));
    const resume = items.filter(w=>w.pos).sort((a,b)=>b.time-a.time)[0];
    if (resume) bar.append(link("繼續播放",player(resume,queue),"play"));
  }
  if (!Object.hasOwn(localLists,list)) {
    const url = slugs[list] ? "https://allenka.com/p/"+slugs[list]+"/" :
      new URL("?tab=lists&playlist="+encodeURIComponent(list),location.href).href;
    bar.append(button("分享清單",()=>share(url)));
  }
}
function day(time) {
  const now = new Date(), d = new Date(time);
  if (now.toDateString() === d.toDateString()) return "今天";
  now.setDate(now.getDate()-1);
  return now.toDateString() === d.toDateString() ? "昨天" : d.toLocaleDateString("zh-TW",{dateStyle:"long"});
}
function control(text,active,fn) {
  const el = button(text,fn);
  el.setAttribute("aria-pressed",String(active));
  return el;
}
function category(work) {
  return work.type==="直播" ? "直播" : "影片";
}
async function render(push=false) {
  const id = ++revision;
  address(push);
  const q = $("q").value.trim(), catalog = tab==="videos" || tab==="live", historyTab = tab==="history";
  const bar = $("toolbar"), status = $("status");
  $("results").replaceChildren();
  bar.replaceChildren();
  status.textContent = "";
  $("more").hidden = true;
  $("filters").hidden = !catalog;
  $("type-control").hidden = tab!=="videos";
  const manual = list==="later" && $("later-sort").value==="manual";
  const series = list && !Object.hasOwn(localLists,list);
  $("list-sort").hidden = !series;
  $("later-tools").hidden = list!=="later";
  $("manual-help").hidden = !manual;
  const dialogue = catalog && mode==="字幕台詞";
  $("dialogue").hidden = !catalog;
  $("dialogue").setAttribute("aria-pressed",String(dialogue));
  $("dialogue").textContent = dialogue ? "一般搜尋" : "搜尋台詞";
  $("modes").hidden = !catalog || !q;
  updateSearchHint();
  document.querySelectorAll("[data-tab]").forEach(el=>el.setAttribute("aria-current",String(tab===el.dataset.tab)));
  for (const [key,selected] of Object.entries(filters)) {
    $(key+"-summary").textContent = selected.size ? [...selected].join("、") : "全部"+$(key+"-label").textContent;
    for (const input of $(key+"-filter").querySelectorAll("input")) input.checked = selected.has(input.value);
  }
  $("modes").replaceChildren(...["全部","影片","直播","播放清單","字幕台詞"].map(label =>
    control(label,mode===label,()=>{mode=label;change();})));
  const base = selectWorks(works,"",[...artists],[...types],$("sort").value,"");
  const matching = [...lists.values()].filter(l=>normalize(l.name).includes(normalize(q)) &&
    (!(artists.size || types.size) || l.items.some(w=>base.includes(w))));
  if (tab==="lists" && !list) {
    listCards(matching);
    if (!matching.length) status.textContent = "找不到播放清單";
    return;
  }
  const order = list==="later" ? $("later-sort").value : list ? "upload-oldest" : $("sort").value;
  const items = list==="later" ? orderedLater(lists.get(list).items,order) : list ? lists.get(list).items : base;
  let result = selectWorks(items,q,[],[],order,"");
  if (historyTab) {
    result = result.filter(w=>w.time).sort((a,b)=>b.time-a.time);
    const all = works.filter(w=>w.time);
    bar.append(node("h1","觀看紀錄"));
    if (all.length) bar.append(button("清除全部紀錄",()=>forget(all,true)));
  }
  const queue = list ? [...new Set(result.map(w=>w.vid).filter(Boolean))].join(",") : "";
  if (list) listTools(result,queue);
  // Only the cards follow the series sort. Playback always starts with the oldest upload.
  const visible = series && $("list-sort").value==="newest"
    ? selectWorks(result,"",[],[],"upload-newest","") : result;
  const search = catalog && !!q;
  const include = name => search && (mode==="全部" || mode===name);
  const entries = [];
  if (search) {
    for (const label of ["影片","直播"]) {
      if (!include(label)) continue;
      for (const w of visible) if (category(w)===label) entries.push({w,title:label});
    }
  } else {
    for (const w of visible) {
      if (catalog && category(w)!==(tab==="live" ? "直播" : "影片")) continue;
      entries.push({w,title:historyTab ? day(w.time) : ""});
    }
  }
  if (include("播放清單")) listCards(matching);
  let offset = 0, grid, group;
  appendMore = () => {
    while (offset < Math.min(limit,entries.length)) {
      const {w,title,hits} = entries[offset++];
      if (title!==group) {
        grid = section(title,manual ? "manual" : historyTab ? "history" : "grid");
        group = title;
      }
      const article = card(w,queue,hits);
      if (manual) addReorderControls(article,result,offset-1);
      grid.append(article);
    }
    $("more").hidden = offset>=entries.length;
  };
  appendMore();
  if (include("字幕台詞")) {
    status.textContent = "搜尋字幕中…";
    try {
      subtitleRequest ??= json("lines.json");
      const lines = await subtitleRequest;
      if (id!==revision) return;
      const term = normalize(q);
      for (const w of base) {
        const hits = lines[w.vid]?.filter(([,text])=>normalize(text).includes(term));
        if (hits?.length) entries.push({w,hits,title:"字幕台詞 · 點選提前 3 秒播放"});
      }
      appendMore();
      status.textContent = "";
    } catch {
      subtitleRequest = null;
      if (id===revision) status.textContent = "字幕台詞載入失敗，請重新搜尋";
      return;
    }
  }
  if (!$("results").childElementCount) status.textContent = q ? "沒有符合的結果" :
    historyTab ? "播放影片後，會在這裡留下紀錄" : list ? "點選影片下方的「＋ 稍後觀看」即可加入" : "沒有符合的作品";
}
function initPicker(key,names) {
  const selected = filters[key];
  const picker = $(key+"-picker");
  for (const name of names) {
    const label = node("label");
    const input = node("input");
    input.type = "checkbox";
    input.value = name;
    input.onchange = () => {
      if (input.checked) selected.add(name);
      else selected.delete(name);
      change();
    };
    label.append(input,node("span",name));
    $(key+"-filter").append(label);
  }
  $(key+"-all").onclick = () => { selected.clear(); change(); };
  document.addEventListener("click", e => { if (!picker.contains(e.target)) picker.open = false; });
  picker.onkeydown = e => {
    if (e.key==="Escape") { picker.open=false; picker.querySelector("summary").focus(); }
  };
}
function updateSearchHint() {
  const compact = matchMedia("(max-width:475px), (min-width:721px) and (max-width:1020px)").matches;
  const hint = compact ? "搜尋影片或直播" : "搜尋影片、直播、藝人或 YouTube 連結";
  $("q").placeholder = tab==="history" ? "搜尋觀看紀錄" : tab==="lists" ? list ? "搜尋清單內的影片" : "搜尋播放清單" : mode==="字幕台詞" ? "輸入台詞" : hint;
}
function setSearchOpen(open) {
  document.querySelector("header").classList.toggle("open",open);
  $("toggle").setAttribute("aria-expanded",String(open));
}
function initHeader() {
  const menu = $("resources");
  const notion = document.querySelector(".notion-link");
  const mobile = matchMedia("(max-width:720px)");
  function layout() {
    menu.open = false;
    if (mobile.matches) menu.querySelector(".resource-menu").append(notion);
    else menu.after(notion);
    setSearchOpen(!!$("q").value || mode==="字幕台詞");
  }
  layout();
  mobile.addEventListener("change",layout);
  window.addEventListener("resize",updateSearchHint);
  document.addEventListener("click",e=>{
    if (!menu.contains(e.target) || e.target.closest("a")) menu.open=false;
  });
  document.addEventListener("keydown",e=>{
    if (e.key!=="Escape") return;
    if (menu.open) {
      menu.open=false;
      menu.querySelector("summary").focus();
    } else if (mobile.matches && $("search").contains(e.target)) {
      e.preventDefault();
      $("close-search").click();
    }
  });
  $("toggle").onclick = ()=>{
    setSearchOpen(true);
    $("q").focus();
  };
  $("close-search").onclick = ()=>{
    clearTimeout(searchTimer);
    setSearchOpen(false);
    $("q").value="";
    mode="全部";
    change();
    $("toggle").focus();
  };
}
async function init() {
  const [data,times] = await Promise.all([json("data/library.json"),json("durations.json").catch(()=>({}))]);
  durations = times;
  slugs = data.playlistSlugs || {};
  const safeUrl = value => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } };
  if (data.version !== 1 || !["notion", "preview"].includes(data.source) || !Array.isArray(data.works) || !data.works.length || !data.works.every(work =>
      typeof work.id === "string" && typeof work.title === "string" && work.title &&
      [work.artist, work.type, work.keywords, work.dateLabel].every(value => typeof value === "string") &&
      typeof work.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(work.date) &&
      Array.isArray(work.tags) && work.tags.every(tag => typeof tag === "string") && safeUrl(work.url) &&
      (!work.sourceUrl || safeUrl(work.sourceUrl)) && (!work.image || /^data\/covers\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(work.image) || safeUrl(work.image)))) throw new Error("Invalid catalog");
  works = data.works.map(w=>({...w,vid:localVideoId(w)}));
  refresh();
  initPicker("artist",new Set(works.flatMap(w=>w.tags)));
  initPicker("type",new Set(works.filter(w=>category(w)==="影片").map(w=>w.type || "待分類")));
  restore();
  for (const el of document.querySelectorAll("[data-tab]")) el.onclick=()=>go(el.dataset.tab);
  $("list-sort").onchange = $("later-sort").onchange = $("sort").onchange = ()=>change();
  $("dialogue").onclick = ()=>{
    clearTimeout(searchTimer);
    mode = mode==="字幕台詞" ? "全部" : "字幕台詞";
    change();
    $("q").focus();
  };
  $("q").oninput = ()=>{
    clearTimeout(searchTimer);
    if (!$("q").value) mode="全部";
    searchTimer = setTimeout(()=>change(),200);
  };
  $("q").form.onsubmit = e=>{e.preventDefault();clearTimeout(searchTimer);change();$("q").blur();};
  $("more").onclick = ()=>{
    if ($("more").hidden) return;
    limit+=24;
    address(false);
    appendMore();
  };
  if ("IntersectionObserver" in window) new IntersectionObserver(([e])=>{
    if(e.isIntersecting) $("more").click();
  },{rootMargin:"450px"}).observe($("more"));
  window.onpopstate = ()=>{refresh();restore();render();};
  window.addEventListener("pageshow",e=>{ if(e.persisted){refresh();render();} });
  window.addEventListener("pagehide",()=>{
    try {sessionStorage.setItem("library-v1:scroll",JSON.stringify([location.search,scrollY,limit]));} catch {}
  });
  let last;
  try { last=JSON.parse(sessionStorage.getItem("library-v1:scroll")); } catch {}
  if (last && last[0]===location.search) limit=last[2];
  await render();
  if (last && last[0]===location.search) window.scrollTo(0,last[1]);
}
initHeader();
init().catch(()=>{ $("status").textContent="暫時無法載入作品，請重新整理"; });
