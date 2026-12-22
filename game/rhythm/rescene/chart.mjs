export const videoId='xn12KH78Dx4', beat=60/112;
export const start=19.1, end=201;
export const levels=['EASY','NORMAL','HARD'];

// Official guide, absolute milliseconds. Source suffix, vocal attacks, EASY, NORMAL,
// optional HARD, optional release. Each character selects one attack, not a beat:
// l/r = one hand, * = both hands, . = skip. Never derive timing from caption display.
const phrases=[
  ['133',[22235,22355,22505,22775,23075],'l.r.l','lrlr*'],
  ['135',[26790,27065,27325],'lrl','lr*'],
  ['137',[31065,31340,31640],'l.r','rl*'],
  ['139',[34025],'r','l'],
  ['140',[35380,35920],'lr','rl'],
  ['143',[39620,40185],'lr','lr'],
  ['145',[43965,44275,44510],'l.r','rlr'],
  ['146',[45585,45875],'r.','lr'],
  ['147',[46630,46905],'l.','rl'],
  ['155',[55730,56285,56810,57335],'lrlr','lrlr'],

  ['158',[64285,64545,64825],'lrl','lr*'],
  ['161',[72860,73145,73425],'l.r','rl*'],
  ['162',[75550],'l','*'],
  ['163',[77140,77405,77695],'lrl','rl*'],
  ['166',[83345,83815,84110,84610],'l.r.','lrlr','l*r*'],
  ['169',[90795,90935,91075,91345,91645],'l.r.l','rlrl*'],

  ['178',[106055,106325,106670],'l.r','lrl'],
  ['179',[108240,108475,108775],'l.r','rlr'],
  ['180',[109350,109630,109860],'l.r','lrl','*rl'],
  ['182',[111440,111760,112010],'l.r','rlr','rl*'],
  ['184',[113580,113880,114145],'lrl','lrl'],
  ['186',[115735,116280,116820,117345],'lrlr','lrlr'],

  ['189',[124300,124560,124845],'lrl','lr*'],
  ['192',[132850,133130,133425],'l.r','rl*'],
  ['193',[135570],'l','*'],
  ['194',[137165,137410,137695],'lrl','rl*'],
  ['197',[143335,143825,144105,144625],'l.r.','lrlr','l*r*'],
  ['200',[150795,150925,151075,151355,151640],'l.r.l','rlrl*'],

  // The long and short pickups alternate. Put the hard chord on “I” to leave
  // both hands free for the tightly spaced final syllables.
  ['201',[152140,152665,153410,153655,153805],'lr..l','lrl.r','*rlrl'],
  ['201-repeat',[154280,154565,154835,155080,155235],'l.r.l','rlr.l','*lrlr'],
  ['203',[156440,156990,157700,157940,158095],'lr..l','lrl.r','*rlrl'],
  ['203-repeat',[158575,158865,159115,159365,159525],'l.r.l','rlr.l','*lrlr'],
  ['205',[160760],'l','l','l',163705],

  ['208',[169305,169570,169860],'lrl','lr*'],
  ['211',[177850,178120,178415],'l.r','rl*'],
  ['212',[179470,179725,179890],'l.r','lrl'],
  ['214',[181620,181845,182080],'l.r','rlr'],
  ['216',[183755,183975,184150],'l.r','lrl'],
  ['217',[185350,185610,185875,186015,186320],'l.r.l','rlr.l','rlrlr'],
  ['218',[188340,188825,189105,189600],'l.r.','lrlr','l*r*'],
  ['220',[192625,193105,193375,193655,193940,194495,194750],'l..r..l','lr.lrlr','lrlrlr*'],
  ['221',[195790,195925,196065,196335,196625],'l.r.l','rlrl*']
];

// Only accompaniment notes use the fixed beat grid.
const at=tick=>19.84+tick*beat/2;
export function build(song,level){
  const src=song.sources.find(s=>s.videoId===videoId);
  if(song.chant.videoId!==videoId||src?.startSeconds!==start||src.endSeconds!==end||
     song.chant.cues.length!==phrases.length)throw Error('教學影片或應援資料版本不符');
  const notes=[], cues=[];
  function add(t,side,index,offbeat=false,release=null){
    for(const lane of side==='*'?[0,1]:[side==='l'?0:1]){
      notes.push({t,lane,index,kind:release?3:side==='*'?2:offbeat?1:0,end:release});
    }
  }
  for(const [index,[id,ms,easy,normal,hard=normal,releaseMs]] of phrases.entries()){
    const cue=song.chant.cues[index];
    const pattern=[easy,normal,hard][level];
    if(!cue.sourceIds.includes(videoId+'-'+id)||Math.abs(ms[0]/1000-cue.start)>.45||
       pattern.length!==ms.length||!/^[lr*][lr*.]*$/.test(pattern))
      throw Error('請重新核對應援卡 '+id);
    const taps=[];
    const release=releaseMs?releaseMs/1000:null;
    for(const [i,side] of [...pattern].entries()){
      if(side==='.')continue;
      const t=ms[i]/1000;
      add(t,side,index,Math.round((t-at(0))*2/beat)%2!==0,release);
      taps.push(t);
    }
    cues.push({...cue,attacks:ms.map(t=>t/1000),taps,until:Math.max(cue.end,taps.at(-1)+.18,release??0)});
  }
  // Reserve the complete vocal phrase at all levels, including the cheer tail.
  if(level){
    // Let the final chant close the chart, even while the video continues.
    const lastTap=cues.at(-1).taps.at(-1);
    for(let tick=2;at(tick)<lastTap;tick++){
      if(level===1&&tick%8!==0)continue;
      if(level===2&&![0,2,4,7,8,12].includes(tick%16))continue;
      const t=at(tick);
      if(cues.some(c=>t>=c.taps[0]-.55&&t<=c.until+.33))continue;
      add(t,level===1?'lrrl'[tick/8%4]:'l.r.l..rl...r...'[tick%16],null,tick%2);
    }
  }
  notes.sort((a,b)=>a.t-b.t);
  return {notes,cues};
}
