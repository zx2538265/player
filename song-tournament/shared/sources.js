/** Ordered candidates for initial playback and fallback after a player error. */
export function playbackSources(song, { audioOnly = false } = {}) {
  const { mv, audio } = song.sources;
  return !audioOnly && mv ? [mv, audio] : [audio];
}

// YouTube iframe states, also available before the asynchronous API loads.
const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3;

// Independent playheads for the current matchup across mobile and desktop.
export function auditionPositions(storage, key, match) {
  const seconds = new Map();
  let active;
  try {
    const saved = JSON.parse(storage?.getItem(key) ?? "null");
    if (saved && saved.match === match) {
      active = saved.active;
      for (const [id,time] of Object.entries(saved.times)) {
        if (Number.isFinite(time) && time > 0) seconds.set(id,time);
      }
    }
  } catch { /* A private tab can still resume in memory. */ }
  function persist() {
    try { storage?.setItem(key, JSON.stringify({match,active,times:Object.fromEntries(seconds)})); }
    catch { /* Storage unavailable. */ }
  }
  return {
    get active() { return active; },
    select(id) { active = id; persist(); },
    clear() {
      seconds.clear();
      active = undefined;
      try { storage?.removeItem(key); } catch { /* Storage unavailable. */ }
    },
    get: id => seconds.get(id) ?? 0,
    save(player, id, {buffering = false} = {}) {
      // During a quick switch the iframe may still report the previous video.
      const loaded = player.getVideoData?.()?.video_id;
      if (loaded && loaded !== id) return;
      const state = player.getPlayerState();
      if (state === ENDED) { seconds.delete(id); persist(); return; }
      const interrupted = buffering && state === BUFFERING;
      if (state !== PLAYING && state !== PAUSED && !interrupted) return;
      const time = player.getCurrentTime();
      if (interrupted && !time) return;
      if (Number.isFinite(time) && time >= 0) { seconds.set(id, time); persist(); }
    }
  };
}
