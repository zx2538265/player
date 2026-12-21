const root = new URL("../", import.meta.url);
const version = new URL(import.meta.url).searchParams.get("v");

async function json(path) {
  const url = new URL(path, root);
  if (version) url.searchParams.set("v", version);
  const response = await fetch(url);
  if (!response.ok) throw new Error("無法載入 " + path);
  return response.json();
}

export async function artists(read = json) {
  const ids = await read("artists.json");
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(id))) {
    throw new Error("請檢查團體清單");
  }
  return ids;
}

export async function catalog(id, read = json) {
  if (!(await artists(read)).includes(id)) throw new Error("找不到這個團體");
  const [config, songs] = await Promise.all([read(id + "/config.json"), read(id + "/songs.json")]);
  if (config.id !== id || !config.name || !Number.isInteger(config.catalogVersion) ||
      !Array.isArray(config.rounds) || !config.rounds.includes(config.defaultRound) ||
      !Array.isArray(songs) || songs.length < 2 ||
      config.rounds.some(n => n !== "all" && !(Number.isInteger(n) && n >= 2 && n <= songs.length))) {
    throw new Error("請檢查團體設定或賽制");
  }
  const ids = new Set();
  for (const song of songs) {
    const {audio, mv} = song.sources ?? {};
    const valid = source => typeof source?.videoId === "string" && /^[\w-]{11}$/.test(source.videoId);
    if (!song.title || !song.id || ids.has(song.id) || !valid(audio) || (mv && !valid(mv))) {
      throw new Error("曲目或播放來源有誤：" + song.id);
    }
    ids.add(song.id);
  }
  return {config, songs};
}
