import {guides} from './guides.mjs';
export const videoId='xn12KH78Dx4', beat=60/112;
export const start=19.1, end=201;
export const levels=['EASY','NORMAL','HARD'];
export const isCalibrated=id=>id===videoId||guides[id]?.calibrated===true;

export function trackInfo(song){
  const id=song.chant.videoId;
  if(id===videoId)return {start,end,bpm:112};
  const guide=guides[id];
  if(!guide)return null;
  const source=song.sources.find(s=>s.videoId===id);
  if(!source||(source.startSeconds??0)!==guide.start||
      (source.endSeconds??guide.end)!==guide.end||song.chant.cues.length!==guide.rows.length)
    throw Error('應援影片或曲長已變更');
  return guide;
}

// Use the existing two-hand accents on names and hook words. Do not move the attacks.
const hooks={
  runaway:/run ?away|런어웨이/i,
  'deja-vu':/deja vu|기억해줘/i,
  pinball:/pinball/i,
  'pretty-girl':/pretty girl|^girl$/i,
  uhuh:/uh ?uh|scent of scene/i,
  'glow-up':/glow up|가득해/i,
  'heart-drop':/heart drop/i,
  bloom:/날 깨워내|피어나지/,
  yoyo:/let.s play go|up down, up down$/i,
  'busy-boy':/busy boy|비 지 보 이/i,
  with:/맘을 던져|it.s all/i,
  'inside-out':/inside out/i
};
function buildGuide(song,level){
  const {rows,bpm,origin,start,end,calibrated,releases}=trackInfo(song);
  const period=60/bpm;
  const notes=[],free=[start,start];
  let hand=0;
  function tap(t,index,double=false,release=null){
    if(t-free[hand]<.245)hand=1-hand;
    if(t-free[hand]<.245)return false;
    const both=double&&t-free[1-hand]>=.28;
    const half=Math.round((t-origin/1000)*2/period)%2!==0;
    for(const lane of both?[0,1]:[hand]){
      notes.push({lane,t,index,end:release,kind:release?3:both?2:half?1:0});
      free[lane]=release??t;
    }
    hand=1-hand;
    return true;
  }
  const cues=rows.map(([id,...ms],index)=>{
    const cue=song.chant.cues[index];
    // Caption and call can be almost a second apart. Check the caption independently.
    const anchor=calibrated?ms.shift():ms[0];
    const drift=calibrated?Math.round(cue.start*1000)!==anchor:Math.abs(cue.start-anchor/1000)>.45;
    if(!cue.sourceIds.includes(song.chant.videoId+'-'+id)||drift)
      throw Error('應援句已變更 '+id);
    const attacks=ms.map(n=>n/1000);
    const next=rows[index+1]?.[calibrated?2:1]/1000||end;
    const cheer=cue.text.includes('歡呼');
    const tail=calibrated?(cheer?releases[id]/1000:attacks.at(-1)+.42):cue.end;
    const until=Math.min(tail,next-.34,end-.55);
    const release=cheer&&until-attacks[0]>.5?Math.min(until,attacks[0]+4):null;
    if(calibrated&&cheer&&!release)throw Error('請核對歡呼結束時間 '+id);
    const taps=[];
    const firstNote=notes.length;
    const hitEnd=calibrated
      ? cue.text!=='busy'&&(level===2||/^(RESCENE!|리센느!|Pinball!|Busy boy|Glow Up|heart drop|리! 센! 느!|비! 지! 보! 이!)$/i.test(cue.text))
      : level===2||/[!！]$/.test(cue.text);
    for(const [j,t] of attacks.entries()){
      const last=taps.at(-1)??-1;
      if(t>=next-.25||t>=end-.5)continue;
      if(calibrated){
        // Keep the stressed "make" when "can make" is too fast for two inputs.
        if(j>0&&ms[j+1]-ms[j]<125)continue;
        if(ms[j]-Math.round(last*1000)<[350,185,125][level])continue;
      }else if(t-last<[.36,.215,.135][level])continue;
      const accent=level>0&&!cheer&&hitEnd&&j===attacks.length-1&&
        next-t>.42&&t-last>(calibrated ? .245 : .29);
      if(tap(t,index,accent||!!release&&level===2,release))taps.push(t);
    }
    if(!taps.length)throw Error('應援拍點過密 '+id);
    const lastSound=calibrated?attacks.at(-1):taps.at(-1);
    const phrase=notes.slice(firstNote);
    const words=cue.text.replace(/[!！]/g,'').replace(/\s+/g,' ').trim();
    const gem=level===2&&phrase.at(-1).kind===2&&
      (/리 *센 *느|리마인|rescene/i.test(words)||hooks[song.slug]?.test(words));
    const dual=!!release&&phrase.length===2;
    const run=phrase.filter(n=>n.kind<2);
    const rush=level===2&&run.length>=4&&run.every((n,i)=>!i||n.lane!==run[i-1].lane);
    if(gem)for(const n of phrase.slice(-2))n.gem=true;
    if(rush)for(const n of run)n.rush=true;
    return {...cue,calibrated,taps,attacks,dual,rush,gem,until:Math.max(until,lastSound+.15)};
  });
  // Fill instrumental gaps only. Leave the final chant as the last input.
  if(level){
    const last=cues.at(-1).taps.at(-1);
    let side=0;
    const stride=(level===1?4:2)*(bpm>=160?2:1);
    for(let tick=0;tick*period<last;tick++){
      const t=origin/1000+tick*period;
      if(t<start+1||t>=last||tick%stride)continue;
      // UhUh has no cheer cue. Sustain the last bar of the bridge before the name chant.
      if(level===2&&song.slug==='uhuh'&&tick>=368&&tick<=372){
        if(tick===368)for(const lane of [0,1])notes.push({t,lane,index:null,kind:3,end:t+4*period});
        continue;
      }
      if(calibrated&&level===2&&(tick/stride)%4===3)continue;
      if(cues.some(c=>t>=c.taps[0]-.52&&t<=c.until+.38))continue;
      notes.push({t,lane:side,index:null,kind:0,end:null});
      side=1-side;
    }
  }
  return {notes:notes.sort((a,b)=>a.t-b.t),cues};
}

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
  ['205',[160760],'l','l','*',163705],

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
  if(guides[song.chant.videoId])return buildGuide(song,level);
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
    const rush=level===2&&ms.length>=5;
    const gem=level===2&&/^(RESCENE|LOVE ATTACK|SCENE)!$/.test(cue.text);
    if(!cue.sourceIds.includes(videoId+'-'+id)||Math.abs(ms[0]/1000-cue.start)>.45||
       pattern.length!==ms.length||!/^[lr*][lr*.]*$/.test(pattern))
      throw Error('請重新核對應援卡 '+id);
    const taps=[];
    const release=releaseMs?releaseMs/1000:null;
    for(const [i,side] of [...pattern].entries()){
      if(side==='.')continue;
      const t=ms[i]/1000;
      add(t,side,index,Math.round((t-at(0))*2/beat)%2!==0,release);
      if(rush&&side!=='*')notes.at(-1).rush=true;
      if(gem&&side==='*'){
        notes.at(-1).gem=true;
        notes.at(-2).gem=true;
      }
      taps.push(t);
    }
    cues.push({...cue,rush,gem,dual:!!release&&pattern==='*',attacks:ms.map(t=>t/1000),taps,until:Math.max(cue.end,taps.at(-1)+.18,release??0)});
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
      // Leave breathing room in the break, then mirror the backing pattern in the finale.
      if(level===2&&t>94&&t<105&&tick%4)continue;
      const pattern=t<164?'l.r.l..rl...r...':'r.l.r..lr...l...';
      add(t,level===1?'lrrl'[tick/8%4]:pattern[tick%16],null,tick%2);
    }
  }
  notes.sort((a,b)=>a.t-b.t);
  return {notes,cues};
}
