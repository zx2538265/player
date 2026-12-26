function youtubeVideoId(value) {
  if (!/^(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(value)) return "";
  const url = new URL(/^https?:\/\//i.test(value) ? value : "https://" + value);
  if (url.hostname.endsWith("youtu.be")) return url.pathname.match(/^\/([\w-]{11})\/?$/)?.[1] || "";
  if (/^\/watch\/?$/.test(url.pathname)) {
    const id = url.searchParams.get("v");
    return /^[\w-]{11}$/.test(id || "") ? id : "";
  }
  return url.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/)?.[1] || "";
}

const taipeiDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit"
});
function libraryDates({uploadedAt, date}) {
  const original = Date.parse(uploadedAt);
  const subtitle = "中字 " + date.replaceAll("-", "/");
  if (!Number.isFinite(original)) return subtitle;
  const day = taipeiDate.format(original).split("/").reverse().join("/");
  return "原片 " + day + " · " + subtitle;
}

function selectWorks(works, query, artist, type, order, list) {
  const search = query.trim().normalize("NFKC");
  const videoId = youtubeVideoId(search);
  const terms = search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const result = works.filter(work => {
    if (list && !work.playlists?.includes(list)) return false;
    if (artist.length && !artist.some(name => work.tags.includes(name))) return false;
    if (type.length && !type.includes(work.type || "待分類")) return false;
    if (videoId) return localVideoId(work) === videoId || youtubeVideoId(work.sourceUrl) === videoId;
    const text = [work.title, work.artist, work.type, work.keywords].join(" ").normalize("NFKC").toLocaleLowerCase();
    return terms.every(term => text.includes(term));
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

function localVideoId(work) {
  const url = new URL(work.url);
  const site = url.hostname === "allenka.com" && /^\/(index\.html)?$/.test(url.pathname);
  const github = url.hostname === "zx2538265.github.io" && /^\/player(?:\/index\.html|\/)?$/.test(url.pathname);
  const id = url.searchParams.get("v");
  return (site || github) && /^[\w-]{11}$/.test(id || "") ? id : "";
}
