const libraryState = (() => {
  // Keep existing playback keys so returning viewers can resume without migration.
  const keyFor = key => key.startsWith("yt-srt-progress-v1:") ? key : "library-v1:" + key;
  const storage = {
    getItem(key) { return localStorage.getItem(keyFor(key)); },
    setItem(key, value) { localStorage.setItem(keyFor(key), value); },
    removeItem(key) { localStorage.removeItem(keyFor(key)); }
  };
  function read(key) {
    try { return JSON.parse(storage.getItem(key)); }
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
