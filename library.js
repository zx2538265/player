"use strict";

let libraryWorks = [];

const searchInput = document.getElementById("search");
const sortSelect = document.getElementById("sort");
const playlist = document.getElementById("playlist");
const uploadFormat = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
for (const [value, label] of [["upload-oldest", "YT 上傳：舊到新"], ["upload-newest", "YT 上傳：新到舊"]]) {
  sortSelect.add(new Option(label, value));
}

function defaultOrder() {
  return playlist.value ? "upload-oldest" : "curated";
}

function updateAddress() {
  const url = new URL(location.href);
  if (playlist.value) url.searchParams.set("playlist", playlist.value);
  else url.searchParams.delete("playlist");
  if (sortSelect.value === "curated" && !playlist.value) url.searchParams.delete("sort");
  else url.searchParams.set("sort", sortSelect.value);
  history.replaceState(null, "", url);
}
const grid = document.getElementById("grid");
const artistSelect = document.getElementById("artist-filter");
const typeFilters = document.getElementById("type-filters");
const clearButton = document.getElementById("clear");
let selectedArtist = [];
let selectedType = [];

function selectWorks(works, query, artist, type, order, list) {
  const terms = query.trim().normalize("NFKC").toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const result = works.filter(work => {
    const text = [work.title, work.artist, work.type, work.keywords].join(" ").normalize("NFKC").toLocaleLowerCase();
    return (!list || work.playlists?.includes(list)) && (!artist.length || artist.some(name => work.tags.includes(name))) &&
      (!type.length || type.includes(work.type || "待分類")) && terms.every(term => text.includes(term));
  });
  if (order === "newest") result.sort((a, b) => b.date.localeCompare(a.date));
  if (order === "oldest") result.sort((a, b) => a.date.localeCompare(b.date));
  if (order.startsWith("upload-")) result.sort((a, b) => {
    const first = Date.parse(a.uploadedAt);
    const second = Date.parse(b.uploadedAt);
    if (!Number.isFinite(first) || !Number.isFinite(second)) return Number.isFinite(second) - Number.isFinite(first);
    return order === "upload-oldest" ? first - second : second - first;
  });
  return result;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function localVideoId(work) {
  const url = new URL(work.url);
  const site = url.hostname === "allenka.com" && /^\/(index\.html)?$/.test(url.pathname);
  const github = url.hostname === "zx2538265.github.io" && /^\/player(?:\/index\.html|\/)?$/.test(url.pathname);
  const id = url.searchParams.get("v");
  return (site || github) && /^[\w-]{11}$/.test(id || "") ? id : "";
}

function makeCard(work, index, queueParams) {
  const url = new URL(work.url);
  const id = localVideoId(work);
  if (id && queueParams) {
    for (const [key, value] of queueParams) url.searchParams.set(key, value);
  }
  const playerUrl = id ? "./index.html" + url.search + url.hash : work.url;
  const article = makeElement("article", "work");
  const cover = makeElement("a", "cover-link");
  cover.href = playerUrl;
  cover.setAttribute("aria-label", `觀看翻譯：${work.title}`);
  const image = makeElement("img");
  image.alt = "";
  image.width = 640;
  image.height = 360;
  image.loading = index < 3 ? "eager" : "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => {
    image.replaceWith(makeElement("span", "cover-fallback", `${work.artist} · 影片封面暫無法載入`));
  }, { once: true });
  if (work.image) { image.src = work.image; cover.append(image); }
  else cover.append(makeElement("span", "cover-fallback", work.artist));
  if (work.type) cover.append(makeElement("span", "cover-type", work.type));
  const content = makeElement("div", "work-content");
  const meta = makeElement("div", "work-meta");
  const date = makeElement("time", "", `${work.dateLabel} ${work.date.replaceAll("-", "/")}`);
  date.dateTime = work.date;
  if (playlist.value || sortSelect.value.startsWith("upload-")) {
    if (Number.isFinite(Date.parse(work.uploadedAt))) {
      date.dateTime = work.uploadedAt;
      date.textContent = "YT 上傳 " + uploadFormat.format(new Date(work.uploadedAt));
    } else {
      date.removeAttribute("datetime");
      date.textContent = "YT 上傳日期未提供";
    }
  }
  meta.append(makeElement("span", "artist", work.artist), date);
  const title = makeElement("h3");
  const titleLink = makeElement("a", "", work.title);
  titleLink.href = playerUrl;
  title.append(titleLink);
  content.append(meta, title);
  article.append(cover, content);
  return article;
}

function render() {
  const result = selectWorks(libraryWorks, searchInput.value, selectedArtist, selectedType, sortSelect.value, playlist.value);
  document.getElementById("works").textContent = playlist.value || "作品一覽";
  const ids = playlist.value ? [...new Set(result.map(localVideoId).filter(Boolean))] : [];
  const params = ids.length ? new URLSearchParams({ playlist: playlist.value, sort: sortSelect.value, queue: ids.join(",") }) : null;
  grid.replaceChildren(...result.map((work, index) => makeCard(work, index, params)));
  const start = document.getElementById("play-list");
  start.hidden = !params;
  if (params) {
    params.set("v", ids[0]);
    params.set("t", "0");
    start.href = "./index.html?" + params;
  } else start.removeAttribute("href");
  document.getElementById("count").textContent = `顯示 ${result.length} / ${libraryWorks.length} 部作品`;
  document.getElementById("empty").hidden = result.length !== 0;
  clearButton.hidden = searchInput.value.length === 0;
  document.getElementById("artist-summary").textContent = selectedArtist.length ? selectedArtist.join("、") : "全部藝人／團體";
  artistSelect.querySelectorAll("input").forEach(input => { input.checked = selectedArtist.includes(input.value); });
  document.getElementById("type-summary").textContent = selectedType.length ? selectedType.join("、") : "全部內容類型";
  typeFilters.querySelectorAll("input").forEach(input => { input.checked = selectedType.includes(input.value); });
}

function renderFilters() {
artistSelect.replaceChildren();
for (const artist of new Set(libraryWorks.flatMap(work => work.tags))) {
  const label = makeElement("label", "artist-option");
  const input = makeElement("input");
  input.type = "checkbox";
  input.value = artist;
  input.addEventListener("change", () => {
    selectedArtist = input.checked ? [...selectedArtist, artist] : selectedArtist.filter(name => name !== artist);
    render();
  });
  label.append(input, makeElement("span", "", artist));
  artistSelect.append(label);
}
typeFilters.replaceChildren();
for (const type of new Set(libraryWorks.map(work => work.type || "待分類"))) {
  const label = makeElement("label", "artist-option");
  const input = makeElement("input");
  input.type = "checkbox";
  input.value = type;
  input.addEventListener("change", () => {
    selectedType = input.checked ? [...selectedType, type] : selectedType.filter(name => name !== type);
    render();
  });
  label.append(input, makeElement("span", "", type));
  typeFilters.append(label);
}
}
document.querySelector(".search-form").addEventListener("submit", event => event.preventDefault());
searchInput.addEventListener("input", render);
sortSelect.addEventListener("change", () => { updateAddress(); render(); });
playlist.addEventListener("change", () => { sortSelect.value = defaultOrder(); updateAddress(); render(); });
document.getElementById("artist-all").addEventListener("click", () => { selectedArtist = []; render(); });
document.getElementById("type-all").addEventListener("click", () => { selectedType = []; render(); });
for (const picker of document.querySelectorAll(".filter-picker")) {
  document.addEventListener("click", event => { if (!picker.contains(event.target)) picker.open = false; });
  picker.addEventListener("keydown", event => {
    if (event.key === "Escape") { picker.open = false; picker.querySelector("summary").focus(); }
  });
}
clearButton.addEventListener("click", () => { searchInput.value = ""; render(); searchInput.focus(); });
document.getElementById("reset").addEventListener("click", () => {
  searchInput.value = "";
  selectedArtist = [];
  selectedType = [];
  playlist.value = "";
  sortSelect.value = "curated";
  updateAddress();
  render();
  searchInput.focus();
});
async function loadLibrary() {
  document.getElementById("count").textContent = "讀取作品中…";
  try {
    const response = await fetch("data/library.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("Catalog unavailable");
    const data = await response.json();
    const safeUrl = value => { try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } };
    if (data.version !== 1 || !["notion", "preview"].includes(data.source) || !Array.isArray(data.works) || !data.works.length || !data.works.every(work =>
      typeof work.id === "string" && typeof work.title === "string" && work.title &&
      [work.artist, work.type, work.keywords, work.dateLabel].every(value => typeof value === "string") &&
      typeof work.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(work.date) &&
      Array.isArray(work.tags) && work.tags.every(tag => typeof tag === "string") && safeUrl(work.url) &&
      (!work.sourceUrl || safeUrl(work.sourceUrl)) && (!work.image || /^data\/covers\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/.test(work.image) || safeUrl(work.image)))) throw new Error("Invalid catalog");
    libraryWorks = data.works;
    const counts = new Map();
    for (const work of libraryWorks) {
      for (const name of new Set(work.playlists || [])) counts.set(name, (counts.get(name) || 0) + 1);
    }
    for (const [name, count] of counts) playlist.add(new Option(name + "（" + count + "）", name));
    const params = new URLSearchParams(location.search);
    if (counts.has(params.get("playlist"))) playlist.value = params.get("playlist");
    const requestedOrder = params.get("sort");
    sortSelect.value = [...sortSelect.options].some(option => option.value === requestedOrder) ? requestedOrder : defaultOrder();
    const isPreview = data.source === "preview";
    sortSelect.options[0].textContent = data.orderSource === "notion-view" ? "Notion 排序" : (isPreview ? "清單順序" : "最近加入");
    sortSelect.options[1].textContent = isPreview ? "原片日期：新到舊" : "加入日期：新到舊";
    sortSelect.options[2].textContent = isPreview ? "原片日期：舊到新" : "加入日期：舊到新";
    renderFilters();
    render();
  } catch {
    document.getElementById("count").textContent = "作品清單暫時無法載入，請重新整理，或開啟上方 Notion 清單。";
    searchInput.disabled = true;
    sortSelect.disabled = true;
    playlist.disabled = true;
    document.getElementById("artist-all").disabled = true;
    document.getElementById("type-all").disabled = true;
  }
}
loadLibrary();
