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

function localVideoId(work) {
  const url = new URL(work.url);
  const site = url.hostname === "allenka.com" && /^\/(index\.html)?$/.test(url.pathname);
  const github = url.hostname === "zx2538265.github.io" && /^\/player(?:\/index\.html|\/)?$/.test(url.pathname);
  const id = url.searchParams.get("v");
  return (site || github) && /^[\w-]{11}$/.test(id || "") ? id : "";
}
