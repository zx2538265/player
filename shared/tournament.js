export function draw(ids, size, random = Math.random) {
  const pool = [...ids];
  const count = size === "all" ? pool.length : size;
  if (!Number.isInteger(count) || count < 2 || count > pool.length || new Set(pool).size !== pool.length)
    throw new Error("參賽名單有誤");
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return {seed: pool.slice(0, count), picks: []};
}

// Replay choices so undo and resume follow the same draw, including first-round byes.
export function matchup({seed, picks}, history) {
  let round = seed;
  let offset = 0;
  while (round.length > 1) {
    const capacity = 2 ** Math.ceil(Math.log2(round.length));
    const byes = capacity - round.length;
    history?.push({round, byes});
    const next = round.slice(0, byes);
    for (let i = byes; i < round.length; i += 2) {
      const pair = round.slice(i, i + 2);
      if (offset === picks.length) return {pair, remaining: round.length};
      const winner = picks[offset++];
      if (!pair.includes(winner)) throw new Error("對決紀錄有誤");
      next.push(winner);
    }
    round = next;
  }
  if (offset !== picks.length) throw new Error("對決已結束");
  return {champion: round[0]};
}

export function progress(config, songs, storage) {
  const key = "song-tournament:" + config.id + ":v" + config.catalogVersion;
  const ids = new Set(songs.map(s => s.id));
  return {
    load() {
      try {
        const game = JSON.parse(storage.getItem(key));
        if (!Array.isArray(game?.seed) || !Array.isArray(game.picks) ||
            game.seed.length < 2 || new Set(game.seed).size !== game.seed.length ||
            !game.seed.every(id => ids.has(id))) return null;
        matchup(game);
        return game;
      } catch { return null; }
    },
    save(game) {
      try {
        if (game) storage.setItem(key, JSON.stringify(game));
        else storage.removeItem(key);
        return true;
      } catch { return false; }
    }
  };
}
