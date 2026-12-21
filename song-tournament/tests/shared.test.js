import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { artists, catalog } from "../shared/catalog.js";
import { draw, matchup, progress } from "../shared/tournament.js";

const read = async path => JSON.parse(await readFile(new URL("../" + path, import.meta.url)));
test("published catalog requests inherit the module version", async t => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url);
    return {ok:true, json:() => read(url.pathname.split("/song-tournament/").at(-1))};
  });
  const published = await import("../shared/catalog.js?v=123abc");
  await published.catalog("rescene");
  assert.deepEqual(requests.map(url=>url.pathname.split("/").at(-1)), ["artists.json","config.json","songs.json"]);
  assert.ok(requests.every(url=>url.search === "?v=123abc"));
});
test("every registered catalog supports its configured draws", async () => {
  for (const id of await artists(read)) {
    const { songs, config } = await catalog(id, read);
    for (const size of config.rounds) {
      const game = draw(songs.map(s => s.id), size);
      const n = size === "all" ? songs.length : size;
      assert.equal(game.seed.length, n);
      const eliminated = new Set();
      for (let i = 1; i < n; i++) {
        const { pair } = matchup(game);
        assert.ok(pair.every(song => !eliminated.has(song)));
        game.picks.push(pair[0]);
        eliminated.add(pair[1]);
      }
      assert.deepEqual(game.seed.filter(song => !eliminated.has(song)), [matchup(game).champion]);
    }
  }
});

test("31 entries give one bye and 15 first-round matches", () => {
  const game = {seed: Array.from({length:31}, (_,i) => i), picks: []};
  for (let i=0; i<15; i++) {
    const {pair} = matchup(game);
    assert.deepEqual(pair, [2*i+1,2*i+2]);
    game.picks.push(pair[0]);
  }
  assert.deepEqual(matchup(game), {remaining:16,pair:[0,1]});
});

test("separate catalogs, saves and versions even with identical song ids", async () => {
  const db = new Map();
  const storage = {getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
  const fixture = async path => {
    if (path === "artists.json") return ["one","two"];
    const [id, file] = path.split("/");
    if (file === "config.json") return {id,name:id,rounds:[2],defaultRound:2,catalogVersion:1};
    return ["a","b"].map(key=>({id:key,title:id+key,sources:{audio:{videoId:"abcdefghij"+key}}}));
  };
  await assert.rejects(catalog("../x", fixture));
  const stores = [];
  for (const id of await artists(fixture)) {
    const {config,songs} = await catalog(id,fixture);
    assert.equal(songs[0].title,id+"a");
    const store = progress(config,songs,storage);
    assert.equal(store.load(), null);
    store.save({seed:["a","b"],picks:[id==="one"?"a":"b"]});
    assert.equal(progress({...config,catalogVersion:2},songs,storage).load(),null);
    stores.push(store);
  }
  assert.deepEqual(stores.map(s=>matchup(s.load()).champion),["a","b"]);
  stores[0].save(null);
  assert.equal(stores[1].load().picks[0],"b");
  stores[1].save({seed:["a","b"],picks:["missing"]});
  assert.equal(stores[1].load(),null);
});
