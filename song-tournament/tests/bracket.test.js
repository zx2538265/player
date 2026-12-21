import test from "node:test";
import assert from "node:assert/strict";
import { bracket, layout, liveBracket } from "../shared/bracket.js";
import { matchup } from "../shared/tournament.js";

for (const count of [8,16,31]) test("result route and layout for "+count, () => {
  const game = {seed:Array.from({length:count},(_,i)=>"song-"+i),picks:[]};
  const matches = [];
  while (game.picks.length < count-1) {
    const {pair} = matchup(game);
    matches.push(pair);
    game.picks.push(pair[game.picks.length%2]);
  }
  const tree = bracket(game);
  assert.deepEqual(tree.opponents,matches.filter(p=>p.includes(tree.champion))
    .map(p=>p.find(id=>id!==tree.champion)));
  assert.deepEqual(tree.levels.at(-1).filter(Boolean).map(n=>n.id),game.seed);
  assert.deepEqual(tree.levels.slice(0,-1).reverse().flatMap((level,i)=>
    level.slice(i===0 && count===31 ? 1 : 0).map(n=>n.id)),game.picks);
  for (const wide of [true,false]) {
    const {nodes,width,height}=layout(tree.levels,wide);
    for (const [i,n] of nodes.entries()) {
      assert.ok(n.x>=n.size/2 && n.x+n.size/2<=width);
      assert.ok(n.y-n.size*.42>280 && n.y+n.size*.42<height-80);
      for(const m of nodes.slice(i+1)) {
        assert.ok(Math.abs(n.x-m.x)>(n.size+m.size)/2 || Math.abs(n.y-m.y)>(n.size+m.size)*.42);
      }
    }
  }
  game.picks.pop();
  assert.throws(()=>bracket(game));
});



for (const count of [8,16,31]) test("live choices and undo for "+count, () => {
  const game = {seed:Array.from({length:count},(_,i)=>"track-"+i),picks:[]};
  while (game.picks.length < count-1) {
    const tree = liveBracket(game);
    const slots = tree.rounds.flatMap(r=>r.slots);
    assert.deepEqual(slots.filter(s=>s.id && !s.bye).map(s=>s.id),game.picks);
    assert.equal(slots.filter(s=>s.bye).length,count===31?1:0);
    assert.equal(slots.filter(s=>s.current).length,1);
    assert.deepEqual(tree.levels.flat().filter(n=>n?.current).map(n=>n.id),matchup(game).pair);
    assert.equal(tree.levels[0][0].id,null);
    layout(tree.levels,false);
    game.picks.push(tree.pair[1]);
    const roundIndex = tree.rounds.length - 1;
    const matchIndex = tree.rounds[roundIndex].slots.findIndex(s=>s.current);
    const last = liveBracket(game).rounds[roundIndex].slots[matchIndex];
    assert.equal(last.opponent,tree.pair[0]);
    game.picks.pop();
    assert.deepEqual(liveBracket(game),tree);
    game.picks.push(tree.pair[1]);
  }
  assert.equal(liveBracket(game).champion,bracket(game).champion);
});
