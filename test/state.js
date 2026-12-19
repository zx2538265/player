const previewState = (() => {
  // Fall back to existing progress until this preview has its own position.
  const storage = {
    getItem(key) { return localStorage.getItem("preview:" + key) ?? localStorage.getItem(key); },
    setItem(key, value) { localStorage.setItem("preview:" + key, value); },
    removeItem(key) { this.setItem(key, "null"); }
  };
  function read(key) {
    try { return JSON.parse(localStorage.getItem("preview:" + key)); }
    catch { return null; }
  }
  function save(key, value) {
    try { storage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  function position(id) {
    try {
      const p = JSON.parse(storage.getItem("yt-srt-progress-v1:" + id));
      if (id === "1BC-953eVP4" && p?.duration > 8300) {
        p.seconds -= 3098.48;
        p.duration = 5144.451;
      }
      if (p?.seconds > 0 && p.duration > p.seconds) return p;
    } catch {}
  }
  function record(id, done) {
    if (/^[\w-]{11}$/.test(id)) save("history:" + id, { done, time: Date.now() });
  }
  return { storage, read, save, position, record };
})();
