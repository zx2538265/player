import { matchup } from "./tournament.js";

// Build only from recorded choices. Empty slots never count as wins.
export function liveBracket(game) {
  const history = [];
  const {pair, champion} = matchup(game, history);
  const levels = [];
  const rounds = [];
  let offset = 0;
  for (const {round, byes} of history) {
    const entries = [];
    const slots = [];
    for (let i = 0; i < round.length;) {
      const bye = i < byes;
      const a = round[i++];
      const b = bye ? null : round[i++];
      const id = bye ? a : game.picks[offset++] ?? null;
      const current = !id && offset === game.picks.length + 1;
      entries.push({id:a, bye, current}, bye ? null : {id:b, current});
      slots.push({id, bye, current, opponent:id && !bye ? (id === a ? b : a) : null});
    }
    levels.unshift(entries);
    rounds.push({count:round.length, slots});
  }
  let row = rounds.at(-1).slots.map(({id}) => ({id}));
  levels.unshift(row);
  while (row.length > 1) {
    row = Array.from({length:row.length/2}, () => ({id:null}));
    levels.unshift(row);
  }
  return {levels, rounds, pair, champion, completed:game.picks.length};
}

// Preserve the original slot for each bye without counting it as a victory.
export function bracket(game) {
  const rounds = [];
  const { champion } = matchup(game, rounds);
  if (!champion) throw new Error("賽事尚未結束");
  const levels = [[{id:champion}]];
  const opponents = [];
  for (const {round, byes} of rounds.reverse()) {
    const children = [];
    levels.at(-1).forEach(({id}, i) => {
      if (i < byes) {
        children.push({id, bye:true}, null);
      } else {
        const start = 2*i - byes;
        const pair = round.slice(start,start+2);
        children.push(...pair.map(song => ({id:song})));
        if (id === champion) opponents.unshift(pair.find(song => song !== id));
      }
    });
    levels.push(children);
  }
  return {champion, levels, opponents};
}

export function layout(levels, wide) {
  const width = wide ? 3200 : 2400;
  const height = wide ? 2160 : 3000;
  const cx = width/2, cy = height/2 + 85;
  const depth = levels.length-1;
  const nodes = [];
  const rows = [];
  levels.forEach((level,d) => {
    // Reserve the centre for the winner and place finalists along the long axis.
    const radius = d ? (d+1.75)/(depth+1.75) : 0;
    rows[d] = level.map((entry,i) => {
      if (!entry) return null;
      const angle = Math.PI*2*(i+0.5)/level.length - (wide ? Math.PI/2 : 0);
      const parent = d ? rows[d-1][Math.floor(i/2)] : null;
      const node = {...entry, parent, d,
        x: cx + Math.cos(angle)*radius*(cx-185),
        y: cy + Math.sin(angle)*radius*(height/2-320),
        size: d ? Math.min(308, 930/depth + (depth-d)*14) : 780};
      nodes.push(node);
      return node;
    });
  });
  // Keep every horizontal label inside its own space even on the narrow axis.
  for (let i=0;i<nodes.length;i++) {
    const a = nodes[i];
    for (const b of nodes.slice(i+1)) {
      const space = Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)/0.86)-14;
      const ratio = Math.min(1,2*space/(a.size+b.size));
      a.size *= ratio;
      b.size *= ratio;
    }
  }
  return {width,height,nodes};
}
