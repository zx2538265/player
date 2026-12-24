import {videoId as loveId,levels,build,trackInfo} from './chart.mjs';
import {loadSong,createPlayer,localPreview,Clock} from './youtube.mjs';
const $ = selector => document.querySelector(selector);
const canvas = $('canvas'), g = canvas.getContext('2d');
const footer=$('aside>canvas'),footerCtx=footer.getContext('2d');
const colors = ['#fcfcf3','#ffcf83','#ffa7bf','#85ebce'];
const keyLanes = new Map([['ArrowLeft',0],['ArrowRight',1],['KeyF',0],['KeyJ',1]]);
let videoId=loveId,start,end,beat,title;
const storageKey=(key,id=videoId)=>'replay.chant.'+(key==='delay'?'v2':'v3')+'.'+(typeof key==='number'?id:loveId)+'.'+key;
const mem = {
  read(key,id){ try{return Number(localStorage.getItem(storageKey(key,id)))||0}catch{return 0} },
  save(key,value){ try{localStorage.setItem(storageKey(key),value)}catch{} }
};
const hard=levels.indexOf('HARD');
let state='home', player, notes, points, combo, maxCombo, counts;
let w,h, feedback, bursts=[], held=new Map();
const stars=Array.from({length:95},()=>[Math.random(),Math.random(),Math.random()]);
const slider=$('input[type=range]');
slider.value=mem.read('delay');
slider.oninput=()=>{
  $('#options output').textContent=slider.value+' ms';
  mem.save('delay',slider.value);
};
slider.oninput();
const speed=$('#speed'),vibrate=$('#vibrate');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
for(const control of [speed,vibrate]){
  const toggle=control.type==='checkbox';
  const saved=mem.read(control.id);
  if(toggle)control.checked=saved===1;
  else if([...control.options].some(o=>Number(o.value)===saved))control.value=String(saved);
  control.onchange=()=>mem.save(control.id,toggle?Number(control.checked):control.value);
}
if(!navigator.vibrate)vibrate.parentElement.hidden=true;
$('#settings').onclick=()=>$('#options').showModal();
$('#how').onclick=()=>$('#rules').showModal();
let audioCtx,lock;
async function keepAwake(){
  if(lock||!navigator.wakeLock||document.hidden||state!=='play')return;
  try{
    const handle=await navigator.wakeLock.request('screen');
    if(state!=='play'||lock){handle.release();return}
    lock=handle;
    handle.onrelease=()=>{if(lock===handle)lock=null};
  }catch{/* Power saving may disable wake locks. */}
}
function hitSound(){
  if(vibrate.checked)navigator.vibrate?.(12);
  if(audioCtx?.state!=='running')return;
  const osc=audioCtx.createOscillator(),gain=audioCtx.createGain(),t=audioCtx.currentTime;
  osc.frequency.setValueAtTime(1160,t);
  osc.frequency.exponentialRampToValueAtTime(570,t+.055);
  gain.gain.setValueAtTime(.045,t);
  gain.gain.exponentialRampToValueAtTime(.0001,t+.065);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t);osc.stop(t+.07);
}
function resize(){
  const scale=Math.min(2,devicePixelRatio);
  if(footer.width!==Math.floor(footer.clientWidth*scale)||footer.height!==Math.floor(footer.clientHeight*scale)){
    footer.width=footer.clientWidth*scale;
    footer.height=footer.clientHeight*scale;
    footerCtx.setTransform(scale,0,0,scale,0,0);
  }
  if(w===canvas.clientWidth&&h===canvas.clientHeight&&canvas.width===Math.floor(w*scale))return;
  w=canvas.clientWidth; h=canvas.clientHeight;
  canvas.width=w*scale; canvas.height=h*scale;
  g.setTransform(scale,0,0,scale,0,0);
}
window.onresize=resize;
resize();

// Drive the meter from song time so buffering freezes it too.
const fever={charge:0,until:0,count:0,link:-10};
const feverBeats=8*4;
const standard={perfect:.045,great:.09,good:.14};
const touchWindow={perfect:.055,great:.105,good:.17};
const flashUntil=[0,0];
const dispatchGrace=.08;
let touchPlay=false;
// Pointer timestamps and the playback sample share the performance time origin.
// A new video sample may already have arrived while a touch was queued.
function touchTime(stamp){
  const now=performance.now();
  if(!Number.isFinite(stamp)||stamp<=0||stamp>now)return time();
  const at=Math.max(stamp,now-dispatchGrace*1000);
  const media=clock.read(at);
  return media-Number(slider.value)/1000;
}
function judge(n,grade,t){
  n.done=true; n.grade=grade;
  counts[grade]++;
  combo=grade===3?0:combo+1;
  maxCombo=Math.max(maxCombo,combo);
  points+=[10,8,5,0][grade];
  feedback={grade,t,direction:grade===1||grade===2?n.direction:null};
  if(state!=='play')return;
  const duo=n.kind===2||n.end;
  if(duo&&grade!==3&&notes.some(m=>m!==n&&m.t===n.t&&m.done&&m.grade!==3))fever.link=t;
  if(n.index!==null&&grade===3)fever.charge=0;
  bursts.push({lane:n.lane,t,grade});
  if([10,30,50,100].includes(combo))celebration={t,combo};
  if(n.index!==null&&grade!==3&&notes.every(other=>other.index!==n.index||(other.done&&other.grade!==3))){
    completeAt=cues[n.index];
    bursts.at(-1).heart=true;
    if(t>=fever.until&&++fever.charge===5){
      fever.charge=0;
      fever.until=t+feverBeats*beat;
      fever.count++;
    }
    if(n.index===cues.length-1)celebration={t,final:true};
  }
}
function press(id,lane,event){
  if(state!=='play'||held.has(id))return;
  const touch=event?.pointerType==='touch';
  touchPlay=touch;
  const limits=touch?touchWindow:standard;
  const t=touch?touchTime(event.timeStamp):time();
  flashUntil[lane]=performance.now()+100;
  held.set(id,lane);
  const pending=notes.find(n=>!n.done&&n.lane===lane&&n.hold?.id===null);
  if(pending&&t<=pending.hold.regrabBy){pending.hold.id=id;return}
  let n, error=limits.good+1e-9;
  for(const note of notes){
    if(note.lane!==lane||note.done||note.hold)continue;
    const distance=Math.abs(note.t-t);
    if(distance<error){n=note;error=distance}
  }
  if(!n)return;
  const grade=error<=limits.perfect+1e-9?0:error<=limits.great+1e-9?1:2;
  n.direction=t<n.t?'FAST':'LATE';
  hitSound();
  if(n.end)n.hold={id,grade};
  else judge(n,grade,t);
}
function release(id,event){
  if(!held.delete(id)||state!=='play')return;
  const touch=event?.pointerType==='touch';
  const t=touch?touchTime(event.timeStamp):time();
  for(const n of notes)if(!n.done&&n.hold?.id===id){
    if(t>=n.end-.12)judge(n,n.hold.grade,t);
    else if(touch){
      n.hold.id=null;
      n.hold.regrabBy=t+.12;
    }else judge(n,3,t);
  }
}
window.onkeydown=e=>{
  if(state!=='play')return;
  const lane=keyLanes.get(e.code);
  if(lane!==undefined)e.preventDefault();
  if(e.repeat)return;
  if(lane!==undefined)press(e.code,lane);
};
window.onkeyup=e=>release(e.code);
// Keep two independent pointers even when fingers slide across the lane boundary.
for(const name of ['touchmove','gesturestart','gesturechange','gestureend']){
  document.addEventListener(name,e=>{
    if($('main').classList.contains('active')&&e.cancelable)e.preventDefault();
  },{passive:false});
}
for(const zone of [canvas,$('aside')]){
  zone.oncontextmenu=e=>{if(e.target===zone)e.preventDefault()};
  zone.onpointerdown=e=>{
    // Leave the embedded video itself available for native playback.
    if(e.target!==zone)return;
    e.preventDefault();
    zone.setPointerCapture(e.pointerId);
    press(e.pointerId,Number(e.offsetX>=zone.clientWidth/2),e);
  };
  zone.onpointerup=zone.onpointercancel=zone.onlostpointercapture=e=>release(e.pointerId,e);
}
function update(t){
  const grace=touchPlay?dispatchGrace:0;
  const timeout=touchPlay?touchWindow.good+grace:standard.good;
  for(const n of notes){
    if(n.done)continue;
    if(!n.hold){
      if(t>n.t+timeout)judge(n,3,t);
    }else if(n.hold.id===null){
      if(t>n.hold.regrabBy+grace)judge(n,3,t);
    }else if(t>=n.end)judge(n,n.hold.grade,t);
  }
}
const box=boxIn.bind(null,g);
function boxIn(g,x,y,width,height,r,color){
  g.fillStyle=color;
  g.beginPath();g.roundRect(x,y,width,height,r);g.fill();
}
const label=labelIn.bind(null,g);
function labelIn(g,text,x,y,size,color='white'){
  g.fillStyle=color;
  g.font='600 '+size+'px Arial';
  g.textAlign='center';g.fillText(text,x,y);
}
const hud=[...document.querySelectorAll('#hud b')];
function accuracy(){
  const played=counts.reduce((a,b)=>a+b,0);
  return (played?(10*points/played).toFixed(1):'100')+'%';
}
const circle=circleIn.bind(null,g);
function circleIn(g,x,y,r,fill,stroke,width=1){
  g.beginPath();g.arc(x,y,r,0,2*Math.PI);
  g.fillStyle=fill;g.fill();
  if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
}
function drawNote(ctx,n,cx,cy,r,length){
    const color=n.rush?'#cfacff':n.gem?'#ffde88':colors[n.kind];
    ctx.shadowColor=color;ctx.shadowBlur=Math.min(12,r*.35);
    if(n.end){
      const tail=cy-length;
      boxIn(ctx,cx-r*.38,tail,r*.76,cy-tail,r*.38,n.hold?color:color+'aa');
      boxIn(ctx,cx-2,tail,4,cy-tail,2,'#ffffffba');
      circleIn(ctx,cx,tail,r*.36,color,'white',2);
    }
    if(n.index!==null)circleIn(ctx,cx,cy,r*.91,'transparent','#ffedae',2);
    const pearl=ctx.createRadialGradient(cx-r*.23,cy-r*.36,0,cx,cy,r*.8);
    pearl.addColorStop(0,'#ffffff');pearl.addColorStop(.48,color);pearl.addColorStop(1,color+'ca');
    circleIn(ctx,cx,cy,r*.76,pearl,'white',1.5);
    ctx.shadowBlur=0;
    labelIn(ctx,n.rush?'»':n.gem?'◆':n.index!==null&&n.kind<2?'★':['✦','♪','♥','Ⅱ'][n.kind],cx,cy+r*.23,r*.68,'#274e57');
}
function drawLegend(){
  ['正拍','半拍','雙押','長按','應援'].forEach((title,i)=>{
    const item=document.createElement('div'), icon=document.createElement('canvas');
    icon.width=144;icon.height=126;
    const ctx=icon.getContext('2d');
    ctx.scale(3,3);
    const symbol={kind:i===4?0:i,index:i>=2?0:null,end:i===3};
    if(i===2){
      for(const x of [13,35])drawNote(ctx,symbol,x,22,11,0);
    }else drawNote(ctx,symbol,24,i===3?28:22,i===3?12:16,20);
    item.append(icon,title);
    $('.legend').append(item);
  });
}
drawLegend();
function target(x,y,r,active){
  g.save();
  g.shadowColor=active?'#85ebce':'#061d26';
  if(active&&!reduce.matches)r*=.93;
  g.shadowBlur=active?20:5+Math.min(combo,100)*.12;
  if(combo>=10&&!active)g.shadowColor=combo>=50?'#ffbfce':'#99e9d8';
  circle(x,y,r,active?'#a9f4df':'#0a2029','#f5fffc',Math.max(3,r*.075));
  g.shadowBlur=0;
  circle(x,y,r-6,'transparent',active?'#387969':'#78b8b999',1.5);
  g.restore();
}
let footerLit=false;
function drawFever(t,active){
  const fraction=active?(fever.until-t)/(feverBeats*beat):fever.charge/5;
  const width=Math.min(w*.31,140),left=(w-width)/2,top=h*.735;
  const color=active?'#ffbfde':'#a2f3dd';
  if(footerLit)footerCtx.clearRect(0,0,footer.width,footer.height);
  footerLit=active&&footer.height>0;
  if(active){
    const wave=reduce.matches?0:Math.sin(t*Math.PI/beat)*.07;
    const aura=g.createLinearGradient(0,68,w,h);
    aura.addColorStop(0,'#8f68f985');
    aura.addColorStop(.5+wave,'#805fa22e');
    aura.addColorStop(1,'#fd81b877');
    box(0,68,w,h-68,0,aura);
    // Continue the same animated gradient below the playfield, behind the video.
    if(footerLit){
      footerCtx.save();
      footerCtx.translate(0,-h);
      footerCtx.fillStyle=aura;
      footerCtx.fillRect(0,h,w,footer.height);
      footerCtx.restore();
    }
  }
  label(active?'✦ FEVER ✦':'FEVER  '+fever.charge+' / 5',w/2,top-8,11,color);
  for(let i=0;i<5;i++){
    const widthOfBar=width/5-3,x=left+width*i/5;
    box(x,top,widthOfBar,5,2,'#ffffff2d');
    const fill=Math.min(1,fraction*5-i);
    if(fill>0)box(x,top,widthOfBar*fill,5,2,color);
  }
}
function stage(t){
  const line=h*.89;
  const radius=Math.min(w*.12,h*.09);
  // Keep closely spaced notes distinct on short screens.
  const r=Math.min(radius*.84,(line-75)*.095*Number(speed.value));
  const x=i=>w*(i?.83:.17);
  const y=at=>line-(at-t)*Number(speed.value)*(line-75)/1.28;
  [score().toLocaleString(),combo,accuracy()].forEach((value,i)=>{
    if(hud[i].textContent!==String(value))hud[i].textContent=value;
  });
  box(0,64,w,3,0,'#ffffff22');
  const progress=g.createLinearGradient(0,0,w,0);
  progress.addColorStop(0,'#90eacf');progress.addColorStop(1,'#ffa7bf');
  box(0,64,w*Math.max(0,Math.min(1,(t-from)/(to-from))),3,0,progress);
  if(!reduce.matches){
    const cx=w*(.5+.32*Math.sin(t*.52)),cy=h*.44;
    const glow=g.createRadialGradient(cx,cy,0,cx,cy,h*.55);
    glow.addColorStop(0,notes.some(n=>n.hold&&!n.done)?'#77efc761':'#a3c8e71c');
    glow.addColorStop(1,'#abcfff00');box(0,68,w,h-68,0,glow);
  }
  const activeFever=t<fever.until;
  drawFever(t,activeFever);
  const pressed=[...held.values()];
  for(let i=0;i<2;i++){
    const cx=x(i);
    const active=pressed.includes(i)||performance.now()<flashUntil[i];
    const laneWidth=w*.27;
    const grad=g.createLinearGradient(0,68,0,line);
    grad.addColorStop(0,'#a1d9dd10');
    grad.addColorStop(1,active?'#85ebce55':'#9ae9da24');
    box(cx-laneWidth/2,68,laneWidth,line-68+radius,radius,grad);
    box(cx,80,1,line-80,0,'#defcff25');
    target(cx,line,radius,active);
    if(activeFever)circle(cx,line,radius+5,'transparent',i?'#ffb7db':'#c2a3ff',2);
    const hold=notes.find(n=>n.lane===i&&n.hold&&!n.done);
    if(hold){
      const ratio=Math.max(0,Math.min(1,(t-hold.t)/(hold.end-hold.t)));
      g.beginPath();g.arc(cx,line,radius+5,-Math.PI/2,Math.PI*(2*ratio-.5));
      g.strokeStyle='#83ffe1';g.lineWidth=5;g.stroke();
    }
  }
  g.save();
  g.beginPath();g.rect(0,68,w,h-68);g.clip();
  for(const n of notes){
    const cy=n.hold?line:y(n.t),cx=x(n.lane);
    if(n.done||cy<68-r)continue;
    if(activeFever&&!reduce.matches&&!n.end&&cy>=68){
      const tail=g.createLinearGradient(cx,cy-r*1.9,cx,cy);
      tail.addColorStop(0,'#ffc4ec00');tail.addColorStop(1,'#ffc4ec85');
      box(cx-r*.35,cy-r*1.9,r*.7,r*1.9,r*.35,tail);
    }
    if((n.kind===2||n.end)&&n.lane===0){
      const link=g.createLinearGradient(cx,0,x(1),0);
      const tint=n.gem?'#ffe8a1':n.end?'#90fadd':'#ffa7bf';
      link.addColorStop(0,tint+'b0');link.addColorStop(.27,tint+'00');
      link.addColorStop(.73,tint+'00');link.addColorStop(1,tint+'b0');
      box(cx,cy-1,x(1)-cx,2,1,link);
    }
    drawNote(g,n,cx,cy,r,n.end?Math.max(0,cy-y(n.end)):0);
  }
  if(!reduce.matches&&t>=fever.link&&t-fever.link<.32){
    const f=(t-fever.link)/.32;
    g.save();g.globalAlpha=1-f;
    g.shadowColor='#ff88cb';g.shadowBlur=12;
    for(const y of [-1,1]){
      g.beginPath();g.moveTo(x(0)+radius,line);
      g.quadraticCurveTo(w/2,line+y*radius*1.25,x(1)-radius,line);
      g.lineWidth=2;g.strokeStyle='#ffd2ec';g.stroke();
    }
    g.restore();
  }
  const palette=['#9affdf','#96daff','#ffdfa6','#ff91ab'];
  bursts=bursts.filter(b=>t-b.t<.42);
  for(const b of bursts){
    const f=Math.max(0,(t-b.t)/.42),color=palette[b.grade];
    g.save();
    g.beginPath();g.rect(b.lane?w*.68:0,68,w*.32,h-68);g.clip();
    g.globalAlpha=(1-f)*.9;
    if(b.grade===3)circle(x(b.lane),line,radius*.9,'#061619a6');
    if(b.heart&&!reduce.matches)label('♥',x(b.lane),line-radius*(1.35+f),20,'#ffabd6');
    circle(x(b.lane),line,radius*(reduce.matches?1:.91+f*.55),'transparent',color,3);
    if(!reduce.matches&&b.grade!==3){
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4,d=radius*(.83+f*.76);
        label(b.grade===0?'✦':'·',x(b.lane)+Math.cos(a)*d,line+Math.sin(a)*d+4,15,color);
      }
    }
    g.restore();
  }
  g.restore();
  drawCue(t);
  // UhUh has an instrumental hold rather than a vocal cue.
  if(call.hidden&&notes.some(n=>n.index===null&&n.end&&!n.done&&t>=n.t-beat*2)){
    label('雙手長按',w/2,h*.33,14,'#a2f3dd');
  }
  const age=t-celebration?.t;
  if(age>=0&&age<(celebration.final?2.5:.85)&&!reduce.matches){
    g.save();
    g.globalAlpha=1-age/(celebration.final?2.5:.85);
    for(let i=0;i<(celebration.final?44:12);i++){
      const [a,b,c]=stars[i];
      label('✦',w*a,70+((b+age*.21)%1)*(h-70),9+c*16,i%2?'#ffdda4':'#ffafc5');
    }
    g.restore();
  }
  if(combo>1&&(h>=500||call.hidden)){
    const glow=age>=0&&age<.6&&!reduce.matches;
    label(combo,w/2,h*.50,Math.min(36,h*.068)*(glow?1+.14*Math.sin(age*5):1),glow?'#ffdf92':'white');
    label('COMBO',w/2,h*.50+16,10,'#c4dedc');
  }
  if(feedback&&t-feedback.t<.42){
    label(labels[feedback.grade],w/2,h*.61,Math.min(21,w*.048),palette[feedback.grade]);
    if(feedback.direction)label(feedback.direction,w/2,h*.61+Math.min(17,h*.045),11,
      feedback.direction==='FAST'?'#aee5ff':'#ffd2a6');
  }
  if(h>440)label(title,w/2,h-16,Math.min(13,w*.62/title.length));
  label(Math.max(0,Math.ceil(to-t))+'s',w/2,line+6,15,'#bddbdc');
}


const labels=['PERFECT','GREAT','GOOD','MISS'];
const clock=new Clock();
let track, cues, from, to, focus=null, generation=0, deadline, previous, lastCue, lastStep;
const time=()=>clock.read(performance.now())-Number(slider.value)/1000;
const score=()=>Math.round(points*100000/notes.length);
const call=$('#call');
// Group written syllables by vocal attack. Notes can omit attacks on easier levels.
const phrases={
  'Feeling love attack!':['Feel','ing ','love ','at','tack!'],
  'RESCENE!':['RE','SCE','NE!'],
  'LOVE ATTACK!':['LOVE ','AT','TACK!'],
  'started':['star','ted'],'waiting for':['waiting ','for'],
  'With me, With me':['With ','me, ','With ','me'],
  'Ambergris':['Am','ber','gris'],'Beautiful':['Beau','ti','ful'],
  'Fabulous':['Fa','bu','lous'],'On and on':['On ','and ','on'],
  'I am all you need':['I ','am ','all ','you ','need'],
  'One, two, three, four':['One, ','two, ','three, ','four']
};
const syllables={
  rescene:'re|sce|ne',pinball:'pin|ball',heartbeat:'heart|beat',closer:'clo|ser',
  attention:'at|ten|tion',tension:'ten|sion',even:'e|ven',baby:'ba|by',gonna:'gon|na',
  wanna:'wan|na',follow:'fol|low',flower:'flow|er',bararam:'ba|ra|ram',uhuh:'uh|uh',
  burning:'burn|ing',lately:'late|ly',curious:'cu|ri|ous',vibin:'vi|bin',
  away:'a|way',hypersonic:'hy|per|son|ic',delight:'de|light',melody:'mel|o|dy',
  behind:'be|hind',emoji:'e|mo|ji',dizzy:'diz|zy'
};
function chantParts(text){
  const parts=[];
  for(const token of text.match(/[a-z]+(?:'[a-z]+)?|./gis)??[]){
    const split=syllables[token.toLowerCase()];
    if(split){
      let offset=0;
      for(const part of split.split('|')){
        parts.push(token.slice(offset,offset+part.length));
        offset+=part.length;
      }
    }else if(parts.length&&/[\s!(),’]/.test(token))parts[parts.length-1]+=token;
    else parts.push(token);
  }
  return parts;
}
function highlight(el,text,count,step,calibrated){
  const units=calibrated?chantParts(text):phrases[text]??text.match(/\S\s*/gu)??[];
  const parts=units.length===count?units:[text];
  el.replaceChildren(...parts.map((part,i)=>{
    const unit=document.createElement('em');
    unit.textContent=part;
    if(i<step)unit.className='sung';
    return unit;
  }));
}
let lastFlash,completeAt,celebration;
function drawCue(t){
  const cue=cues.find((c,i)=>t>=c.taps[0]-beat*2&&t<c.until&&
    (!cues[i+1]||t<cues[i+1].taps[0]-.18));
  const step=cue?.attacks.filter(at=>t>=at).length;
  const done=cue&&completeAt===cue;
  if(cue===lastCue&&step===lastStep&&done===lastFlash)return;
  lastCue=cue;lastStep=step;lastFlash=done;
  call.hidden=!cue;
  if(!cue)return;
  call.classList.toggle('done',done);
  call.classList.toggle('rush',!!cue.rush&&!done);
  $('#call small').textContent=done?'♥ 完整應援':cue.dual?'雙手長按':cue.gem&&step>=cue.attacks.length-1?'◆ 金色雙押':cue.rush?'» 交替連打':cue.gem?'◆ 金色雙押':step?'一起喊':'準備';
  const repeat=cue.calibrated&&cue.text==='Glow Up'&&cue.attacks.length===6;
  const current=repeat&&step?(step-1)%2+1:step;
  highlight($('#call b'),cue.text,repeat?2:cue.attacks.length,current,cue.calibrated);
  const reading=cue.phoneticZh||(cue.text==='RESCENE!'?'李 森 呢':'');
  highlight($('#call span'),reading,cue.attacks.length,step,cue.calibrated);
  $('#call div').replaceChildren(...cue.taps.map(at=>{
    const dot=document.createElement('i');
    if(at<=t)dot.className='lit';
    return dot;
  }));
}
let catalog=[],trackIndex=0,scrollTopAtLaunch=0;
let targetScore=null;
const formatScore=value=>value.toLocaleString('en-US');
const list=$('#songs');
function duration(info){
  const seconds=Math.round(info.end-info.start);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
function updateBest(row,id){
  const best=mem.read(hard,id);
  const record=row.querySelector('.record');
  record.textContent=best?'最佳':'未挑戰';
  if(best){
    const value=document.createElement('b');
    value.textContent=best.toLocaleString();
    record.append(value);
  }
}
function songRow(song,index){
  const row=$('#songRow').content.firstElementChild.cloneNode(true);
  row.dataset.slug=song.slug;
  row.querySelector('.num').textContent=String(index+1).padStart(2,'0');
  row.querySelector('.copy b').textContent=song.slug==='inside-out'?'Inside Out':song.title;
  const img=row.querySelector('img');
  const id=song.chant.videoId;
  img.onload=()=>{if(img.naturalWidth<200)img.onerror()};
  img.onerror=()=>{
    img.onload=img.onerror=null;
    img.src=img.dataset.src;
  };
  img.src='https://i.ytimg.com/vi/'+id+'/mqdefault.jpg';
  // Retire only the two discontinued score keys for this guide.
  try{
    for(const key of [0,1])localStorage.removeItem(storageKey(key,id));
  }catch{/* Storage may be unavailable in private browsing. */}
  updateBest(row,id);
  const subtitle=row.querySelector('small');
  try{
    subtitle.textContent=song.chant.cues.length+' 句應援　·　'+duration(trackInfo(song));
  }catch{
    subtitle.textContent='譜面暫時無法使用';
    row.disabled=true;
  }
  row.onclick=()=>{
    if(state!=='home')return;
    scrollTopAtLaunch=list.scrollTop;
    if(selectSong(index))startRound();
  };
  return row;
}
function selectSong(index){
  if(index!==trackIndex&&$('#source').value==='local'){
    $('#source').value='yt';
    prepareHome();
  }
  trackIndex=index;
  const song=catalog[index];
  list.querySelector('[aria-current]')?.removeAttribute('aria-current');
  list.children[index].setAttribute('aria-current','true');
  const url=new URL(location.href);
  url.searchParams.set('song',song.slug);
  if(url.searchParams.has('challenge')&&list.children[index].dataset.challenge!=='true'){
    url.searchParams.delete('challenge');
    url.searchParams.delete('score');
    targetScore=null;
    list.querySelector('.challengeLabel')?.remove();
    list.querySelector('[data-challenge]')?.removeAttribute('data-challenge');
  }
  if(url.href!==location.href)history.replaceState(null,'',url);
  title=song.title;
  document.title=title+' ✦ RESCENE REPLAY';
  try{
    const info=trackInfo(song);
    track=build(song,hard);
    videoId=song.chant.videoId;
    start=info.start;
    end=info.end;
    beat=60/info.bpm;
    $('#backup').hidden=!localFiles.has(videoId);
    return true;
  }catch(err){
    list.children[index].querySelector('small').textContent='譜面暫時無法使用';
    return false;
  }
}
function panel(title,msg){
  $('#resultCover').hidden=true;
  $('#resultCover').replaceChildren();
  lock?.release();lock=null;
  $('#share').hidden=state!=='result';
  $('#challenge').hidden=state!=='result';
  $('#overlay').classList.toggle('result',state==='result');
  $('#sync').hidden=true;
  $('main').classList.remove('active');
  call.hidden=true;
  $('#overlay').hidden=false;
  $('#overlay h2').textContent=title;
  $('#details').textContent=msg;
  $('#guideLink').hidden=state!=='error';
  $('#guideLink').href='https://www.youtube.com/watch?v='+videoId;
  $('#practice').hidden=true;
  lastCue=null;
}
let resumeOnReturn=false;
function disconnect(){
  resumeOnReturn=false;
  connection=null;clearTimeout(deadline);
  player?.destroy();player=null;
  $('.player').replaceChildren(Object.assign(document.createElement('div'),{id:'yt'}));
}
function fail(msg){
  if(state==='result'||state==='home'||state==='error')return;
  state='error';
  clearTimeout(deadline);
  held.clear();
  player?.pauseVideo?.();
  panel('播放中斷',msg+'\n這局不計入最佳紀錄');
  if(previous>start+6&&previous<end-2){
    const checkpoint=Math.max(previous,focus?.at||0);
    const at=checkpoint-beat*4;
    const saved=notes.filter(n=>n.done&&(n.end??n.t)<at);
    $('#practice').hidden=false;
    $('#practice').textContent='保留成績，從前一小節繼續練習';
    $('#practice').onclick=()=>startRound({at:checkpoint,saved});
  }
}
let waitingSince, promptAt, firstPlayingAt, correctedStart, recovering=false;
let unranked=false,waitingForSample=false;
let rebuiltAtStart=false,bufferingSince,loadedFraction;
function waitForPlay(delay=7000,keepClock=false){
  bufferingSince=loadedFraction=undefined;
  needsGesture=false;
  if(state!=='waiting')waitingSince=performance.now();
  promptAt=performance.now()+delay;
  firstPlayingAt=undefined;
  state='waiting';
  waitingForSample=keepClock;
  if(!keepClock)clock.reset(previous);
  clearTimeout(deadline);
  // Keep the frozen lanes visible until the first advancing playback sample.
  $('#sync').hidden=true;
}
const reloadVideo=document.createElement('button');
reloadVideo.textContent='重新載入影片';
reloadVideo.onclick=()=>{
  if(state!=='waiting'||connection.local)return;
  if(previous===undefined)rebuildPlayer();
  else retryStream(true);
};
function rebuildPlayer(){
  // A new iframe drops the stalled session. Preserve the selected song and URL.
  rebuiltAtStart=true;
  disconnect();
  state='loading';
  correctedStart=false;
  syncPrompt('正在重新連線…');
  deadline=setTimeout(()=>{if(state==='loading')fail('影片載入逾時')},20000);
  connectPlayer(false);
}
function syncPrompt(message,canReload=false){
  const hint=$('#sync');
  if(hint.firstChild?.textContent!==message)hint.textContent=message;
  if(canReload&&!hint.contains(reloadVideo))hint.append(reloadVideo);
  if(!canReload&&hint.contains(reloadVideo))reloadVideo.remove();
  hint.hidden=false;
}
let retryAt, retryCount, retryAnchor;
function playVideo(){
  waitingSince=performance.now();
  waitForPlay();
  player.playVideo();
}
function freeze(){
  held.clear();
  for(const n of notes)if(!n.done&&n.hold){
    n.hold.id=null;
    n.hold.regrabBy=previous-Number(slider.value)/1000+.45;
  }
}
function changed(event){
  if(!['play','waiting'].includes(state)){
    if(event.data===1)event.target.pauseVideo();
    return;
  }
  if(event.data===1&&document.hidden){
    resumeOnReturn=true;
    event.target.pauseVideo();
    return;
  }
  if(event.data===0){
    if(previous>=to-.45&&notes.every(n=>n.done))finish();
    else fail('影片提前結束');
  }else if((event.data===-1||event.data===5)&&previous!==undefined&&!recovering&&!document.hidden){
    if(state==='play')freeze();
    recovering=true;
    waitForPlay();
    syncPrompt('正在接續播放…');
    const round=generation;
    const at=previous;
    deadline=setTimeout(()=>{
      if(round!==generation||state!=='waiting'||document.hidden||![-1,5].includes(player.getPlayerState()))return;
      loadSong(player,videoId,at);
    },400);
  }else if((event.data===2||event.data===3)&&(state==='play'||waitingForSample)){
    if(state==='play')freeze();
    waitForPlay(event.data===2?0:7000);
  }
}
function retryStream(manual=false){
  if(!['play','waiting'].includes(state)||previous===undefined)return false;
  if(!manual&&(retryCount>=5||previous<retryAnchor+5))return false;
  retryCount++;
  retryAnchor=previous;
  // Replay the lead-in without rejudging completed notes. Restart an unfinished hold.
  const pending=notes.find(n=>!n.done);
  // Repeated retries during the lead-in must not walk backwards through the video.
  retryAt=Math.max(focus?focus.at-beat*4:from,Math.min(previous,pending?.t??previous));
  for(const n of notes)if(!n.done)delete n.hold;
  startRound(focus,true);
  return true;
}
function startRound(practice=null,reconnecting=false){
  const local=$('#source').value==='local';
  generation++;
  clearTimeout(deadline);
  resumeOnReturn=false;
  if(reconnecting||state==='error'||local||connection?.local)disconnect();
  if(window.AudioContext){
    try{audioCtx??=new AudioContext();audioCtx.resume().catch(()=>{})}catch{}
  }
  completeAt=celebration=null;
  focus=practice;
  from=start;
  to=end;
  if(!reconnecting){
    rebuiltAtStart=false;
    unranked=false;
    retryAt=undefined;retryCount=0;retryAnchor=-Infinity;
  }
  const seek=retryAt??(practice?practice.at-beat*4:from);
  cues=track.cues;
  if(!reconnecting){
    Object.assign(fever,{charge:0,until:0,count:0,link:-10});
    notes=track.notes.map(n=>({...n}));
    counts=[0,0,0,0];points=combo=maxCombo=0;
    // Rebuild the score up to the replay boundary. Never count the lead-in twice.
    if(practice?.saved){
      for(const [i,n] of practice.saved.entries())judge(notes[i],n.grade,n.t);
    }
  }
  previous=undefined;feedback=null;bursts=[];held.clear();clock.reset();
  flashUntil.fill(0);
  touchPlay=matchMedia('(pointer: coarse)').matches;
  state='loading';
  $('#home').hidden=true;$('aside').hidden=false;
  $('#overlay .meta').textContent='RESCENE　 /　 '+title;
  $('#status').textContent=unranked?'不計最佳紀錄':practice?'應援練習':levels[hard];
  // Draw the game before awaiting the player, including on restart and reconnect.
  $('#overlay').hidden=$('#sync').hidden=call.hidden=true;
  $('#overlay').classList.remove('result');
  resetCard();
  lastCue=null;
  $('main').classList.add('active');
  resize();
  g.clearRect(0,0,w,h);
  startSeconds=Math.max(0,seek-1.6);
  stage(startSeconds);
  $('#again').textContent=practice?'再練這段':'重新開始';
  deadline=setTimeout(()=>{if(state==='loading')fail('影片載入逾時')},20000);
  correctedStart=recovering=false;
  // Keep this call synchronous when the player is ready: the tap is still active.
  if(connection?.ready)launchVideo();
  else if(!connection)connectPlayer(local);
}
let connection, startSeconds, needsGesture=false;
const enablePlayback=document.createElement('button');
enablePlayback.textContent='點一下播放';
enablePlayback.onclick=()=>{
  if(state==='waiting'&&connection.blocked){
    connection.blocked=false;
    playVideo();
  }
};
function launchVideo(){
  connection.blocked=false;
  waitForPlay();
  loadSong(player,videoId,startSeconds);
}
function prepareHome(){
  if($('#source').value==='local'){
    if(connection)disconnect();
    return;
  }
  if(!connection)connectPlayer(false);
  else if(connection.ready)player.pauseVideo();
}
async function connectPlayer(local){
  const current=connection={local,ready:false};
  const guard=fn=>event=>{if(current===connection)fn(event)};
  try{
    const connect=local?localPreview:createPlayer;
    const connected=await connect($('#yt'),{
      onReady:guard(e=>{
        player=e.target;
        current.ready=true;
        if(state==='loading')launchVideo();
      }),
      onStateChange:guard(changed),
      onPlaybackRateChange:guard(e=>{if(e.data!==1)fail('請以正常速度播放')}),
      onAutoplayBlocked:guard(()=>{
        if(state!=='waiting')return;
        current.blocked=true;
        needsGesture=true;
      }),
      onError:guard(e=>{
        if(state==='home'){disconnect();return}
        if(!local&&[101,150].includes(e.data)){
          fail('YouTube 目前無法嵌入播放（'+e.data+'），請重試或查看原片');
          return;
        }
        if(!local&&e.data===5&&retryStream())return;
        fail(local?'無法播放本機影片':e.data===5?'YouTube 播放失敗（5）'+($('#backup').hidden?'，請重試或換瀏覽器':'，可回選單選本機同版影片'):'YouTube 播放錯誤 '+e.data+'，請確認影片可嵌入及網路連線');
      })
    },videoId);
    if(current===connection)player=connected;
    else connected?.destroy();
  }catch(error){
    if(current!==connection)return;
    if(state==='home')disconnect();
    else fail(error.message);
  }
}
// Match the World Cup poster flow even when desktop browsers expose Web Share.
const mobileShare=matchMedia('(max-width: 720px), (pointer: coarse) and (hover: none)');
let noticeTimer;
async function shareLink(song,total){
  const url=new URL('./',location.href);
  if(song){
    url.searchParams.set('song',song.slug);
    url.searchParams.set('challenge','1');
    url.searchParams.set('score',total);
  }
  const data={title:'RESCENE REPLAY',url:url.href,
    text:song?'我在 RESCENE《'+song.title+'》拿到 '+formatScore(total)+' 分，換你來挑戰！':
      'REMINE，你的應援有多精準？跟著 13 首 RESCENE 應援曲，挑戰 FULL COMBO！'};
  if(matchMedia('(pointer: coarse)').matches&&navigator.share){
    try{
      await navigator.share(data);
      return;
    }catch(error){
      if(error.name==='AbortError')return;
    }
  }
  try{
    await navigator.clipboard.writeText(data.url);
    const notice=$(song?'#linkStatus':'#homeStatus');
    $('#linkStatus').textContent=$('#homeStatus').textContent='';
    notice.textContent=song?'已複製挑戰連結 · '+formatScore(total)+' 分':'已複製遊戲網址';
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>notice.textContent='',2000);
  }catch{
    const input=$('#copyLink input');
    input.value=data.url;
    $('#copyLink').showModal();
    input.select();
  }
}
$('#shareGame').onclick=()=>shareLink();
const share=$('#share'),shareStatus=$('#shareStatus');
let poster=null;
function resetCard(){
  poster=null;
  shareStatus.textContent='';
  share.disabled=true;
}
function updateShare(){
  if(!poster)return;
  let native=false;
  try{
    native=!!(mobileShare.matches&&poster.data&&navigator.share&&navigator.canShare?.(poster.data));
  }catch{/* Some embedded browsers block file sharing. */}
  poster.native=native;
  share.classList.toggle('canShare',native);
  share.querySelector('span').textContent=native?'分享成績圖':'下載成績圖';
}
mobileShare.addEventListener('change',updateShare);
share.onclick=async()=>{
  const current=poster,round=generation;
  if(!current||share.disabled)return;
  const native=current.native;
  share.disabled=true;
  shareStatus.textContent='';
  try{
    if(native){
      try{
        await navigator.share(current.data);
        return;
      }catch(error){
        if(error.name==='AbortError'||generation!==round||state!=='result')return;
      }
    }
    const link=document.createElement('a');
    const url=URL.createObjectURL(current.blob);
    link.href=url;
    link.download=current.filename;
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    link.click();
    if(native)shareStatus.textContent='無法開啟分享選單，已改用 PNG 下載。';
  }catch{
    if(generation===round&&state==='result')shareStatus.textContent='無法儲存圖片，請再試一次。';
  }finally{
    if(generation===round&&state==='result')share.disabled=false;
  }
};
function drawFeverCard(ctx,cover,rank,total,complete){
  function write(str,x,y,size,color='#fffaf2',width=940,font='bold'){
    ctx.fillStyle=color;
    ctx.font=font+' '+size+'px '+(font.includes('italic')?'Georgia':'Arial');
    ctx.textAlign='center';
    ctx.fillText(str,x,y,width);
  }
  write('RESCENE',540,112,70,'#fff',940,'italic');
  write('REMINE     /     F A N C H A N T',540,169,25,'#a9ebdc');
  ctx.save();
  ctx.beginPath();ctx.roundRect(76,225,928,522,46);ctx.clip();
  if(cover)ctx.drawImage(cover,76,225,928,522);
  const tint=ctx.createLinearGradient(0,410,0,747);
  tint.addColorStop(0,cover?'#0e252c00':'#766291');tint.addColorStop(1,'#0e252cf8');
  ctx.fillStyle=tint;ctx.fillRect(76,225,928,522);
  if(!cover)write('✦',540,500,105,'#ffe2b7');
  write(title,540,694,89,'white',850,'italic bold');
  ctx.restore();
  write('✦   '+rank+'   ✦',540,842,42,'#ffe3aa');
  write(total.toLocaleString(),540,1020,166);
  if(!$('#award').hidden)write($('#award').textContent,540,1100,33,'#ffcada');
  const stats=[['準確率',accuracy()],['最高連擊',maxCombo],['完整應援',complete+' / '+cues.length]];
  stats.forEach(([label,value],i)=>{
    write(label,230+310*i,1210,32,'#bde2dd');
    write(value,230+310*i,1280,54);
  });
  boxIn(ctx,76,1345,928,145,32,'#ffffff12');
  write('應援命中   '+$('#hits b').textContent,540,1412,38,'#ccf5e7');
  const fill=ctx.createLinearGradient(128,0,952,0);
  fill.addColorStop(0,'#92ebd1');fill.addColorStop(1,'#faadb9');
  boxIn(ctx,128,1443,824,14,7,'#ffffff24');
  boxIn(ctx,128,1443,824*$('#hits progress').position,14,7,fill);
  labels.forEach((name,i)=>{
    write(name,192+i*232,1597,29,['#ffe3a6','#9ff4db','#aedcfa','#ffb7c5'][i]);
    write(counts[i],192+i*232,1664,54);
  });
  write('✦',540,1770,38,'#ffcada');
  write('allenka.com/game/rhythm/rescene/',540,1835,34,'#9cded0');
}
function offerCard(rank,total,complete,cover=null){
  const filename=catalog[trackIndex].slug+'-'+levels[hard]+'-'+total+'.png';
  const round=generation;
  if(!cover){
    resetCard();
    share.classList.remove('canShare');
    share.querySelector('span').textContent='產生成績圖中…';
  }
  const card=document.createElement('canvas');
  card.width=1080;card.height=1920;
  const ctx=card.getContext('2d');
  const bg=ctx.createLinearGradient(0,0,1080,1920);
  bg.addColorStop(0,'#101f2b');bg.addColorStop(.55,'#305962');bg.addColorStop(1,'#122834');
  ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1920);
  for(const [x,y,s] of stars)circleIn(ctx,x*1080,y*1920,s*3,'#fffbe076');
  drawFeverCard(ctx,cover,rank,total,complete);
  card.toBlob(blob=>{
    if(state!=='result'||round!==generation||(!cover&&poster))return;
    if(!blob){
      if(!poster)share.querySelector('span').textContent='無法產生成績圖';
      return;
    }
    const data=typeof File==='undefined'?null:{files:[new File([blob],filename,{type:'image/png'})]};
    // A late thumbnail can replace the image while the system share sheet is open.
    if(!poster)share.disabled=false;
    poster={filename,blob,data};
    updateShare();
  },'image/png');
}
function finish(){
  state='result';player.pauseVideo();held.clear();
  $('aside').hidden=true;
  const total=score();
  const song=catalog[trackIndex];
  $('#challenge').onclick=()=>shareLink(song,total);
  const difference=total-targetScore;
  $('#comparison').textContent=targetScore===null?'':'好友 '+formatScore(targetScore)+' 分 · '+
    (difference===0?'平手':(difference>0?'超越 ':'落後 ')+formatScore(Math.abs(difference))+' 分');
  if(focus===null&&!unranked)mem.save(hard,Math.max(total,mem.read(hard)));
  const chant=notes.filter(n=>n.index!==null);
  const missed=chant.filter(n=>n.grade===3);
  const mistakes=new Set(missed.map(n=>n.index));
  const rank=total===1000000?'ALL PERFECT':!counts[3]?'FULL COMBO':total>=950000?'S':total>=850000?'A':total>=700000?'B':'C';
  const title=focus===null?rank:'接續練習';
  const complete=cues.length-mistakes.size;
  panel(title,'');
  $('#resultSong').textContent=catalog[trackIndex].title;
  const award=$('#award');
  award.hidden=focus!==null;
  if(!award.hidden){
    const badge=total===1000000?'RESCENE MASTER':chant.every(n=>n.grade===0)?'PERFECT CHANT':
      complete===cues.length?'FULL CHANT':'REMINE';
    award.textContent=unranked?'播放位置已變更，這局不計入最佳紀錄':'✦ '+badge+'　·　FEVER × '+fever.count;
  }
  $('#totalScore').textContent=total.toLocaleString();
  $('#rate').textContent=accuracy();
  $('#streak').textContent=maxCombo;
  $('#phrases').textContent=complete+' / '+cues.length;
  const hits=chant.length-missed.length;
  $('#hits b').textContent=hits+' / '+chant.length;
  $('#hits progress').max=chant.length;
  $('#hits progress').value=hits;
  $('#grades').replaceChildren(...labels.map((label,i)=>{
    const item=document.createElement('span'),value=document.createElement('b');
    value.textContent=counts[i];
    item.append(label,value);
    return item;
  }));
  offerCard(title,total,complete);
  const slot=$('#resultCover'),cover=new Image();
  cover.alt=catalog[trackIndex].title+' 應援影片縮圖';
  cover.crossOrigin='anonymous';
  cover.onload=()=>{
    if(state!=='result'||cover.parentNode!==slot||cover.naturalWidth<200)return;
    slot.hidden=false;
    if(cover.crossOrigin)offerCard(title,total,complete,cover);
  };
  cover.onerror=()=>{
    if(state!=='result'||cover.parentNode!==slot||!cover.crossOrigin)return;
    // Display-only fallback if the CDN does not allow canvas export.
    cover.removeAttribute('crossorigin');
    cover.src=cover.src;
  };
  slot.replaceChildren(cover);
  cover.src='https://i.ytimg.com/vi/'+videoId+'/mqdefault.jpg';
}
$('#again').onclick=()=>startRound(focus);
$('#exit').onclick=$('#menu').onclick=returnHome;
function returnHome(){
  lock?.release();lock=null;
  $('#overlay').classList.remove('result');
  resetCard();
  const reset=state==='error'||connection?.local;
  state='home';generation++;clearTimeout(deadline);
  resumeOnReturn=needsGesture=false;
  if(reset)disconnect();
  prepareHome();
  held.clear();
  $('main').classList.remove('active');
  $('#sync').hidden=call.hidden=true;
  $('aside').hidden=$('#overlay').hidden=true;
  $('#home').hidden=false;$('#status').textContent='REPLAY　/　DUO';
  const row=list.children[trackIndex];
  updateBest(row,videoId);
  list.scrollTop=scrollTopAtLaunch;
  row.focus({preventScroll:true});
  checkVersion();
}
// Suspend scoring when the browser backgrounds the video.
document.onvisibilitychange=()=>{
  if(!document.hidden&&state==='home')return checkVersion();
  if(document.hidden&&!needsGesture&&(state==='play'||state==='waiting')){
    resumeOnReturn=true;
    if(state==='play')freeze();
    waitForPlay();player.pauseVideo();
  }else if(!document.hidden&&resumeOnReturn&&state==='waiting'){
    resumeOnReturn=false;waitingSince=performance.now();playVideo();
  }
};
new ResizeObserver(resize).observe(canvas);
new ResizeObserver(resize).observe(footer);

function frame(now){
  requestAnimationFrame(frame);
  if(document.hidden)return;
  if(!['waiting','play'].includes(state))return;
  const playback=player?.getPlayerState?.();
  if(state==='play'&&playback===3){freeze();waitForPlay()}
  if(state==='waiting'){
    if(connection.blocked&&playback!==1){
      const hint=$('#sync');
      if(!hint.contains(enablePlayback))hint.replaceChildren(enablePlayback);
      hint.hidden=false;
      return;
    }
    connection.blocked=false;
    if(!connection.local&&playback===3){
      const fraction=player.getVideoLoadedFraction?.();
      if(bufferingSince===undefined||fraction>loadedFraction)bufferingSince=now;
      loadedFraction=fraction;
      // A nonzero download can stall too. Keep a progressing iframe intact.
      if(now-bufferingSince>=9000){
        if(previous===undefined&&retryAt===undefined&&!rebuiltAtStart){
          rebuildPlayer();
          return;
        }
        if(previous!==undefined&&retryStream())return;
      }
    }else bufferingSince=loadedFraction=undefined;
    if(playback===1||playback===3){
      if(needsGesture){needsGesture=false;waitingSince=now}
      const canReload=!connection.local&&now-waitingSince>=(playback===3?4000:12000);
      if(now>=promptAt||canReload)syncPrompt(playback===3?'影片緩衝中…':'正在同步播放時間…',canReload);
      else if(!recovering&&!$('#sync').hidden)$('#sync').hidden=true;
    }else if(now>=promptAt){
      needsGesture=true;
      syncPrompt(previous===undefined?'請點擊下方影片開始':'請點擊下方影片繼續');
    }
  }
  if(playback!==1){firstPlayingAt=undefined;return}
  const raw=player.getCurrentTime();
  const expected=retryAt??(focus?focus.at-beat*4:from);
  if(previous===undefined){
    // YouTube may briefly report zero or the previous round's position.
    firstPlayingAt??=now;
    const outside=raw<expected-6||raw>expected+.6;
    if(!connection.local&&!correctedStart&&now-firstPlayingAt>(outside?800:4000)){
      correctedStart=true;
      waitingSince=now;
      clock.reset();
      player.seekTo(startSeconds,true);
      return;
    }
    if(outside)return;
  }
  const status=clock.sample(raw,now);
  if(status==='verify')return;
  if(status==='seek'){
    unranked=true;
    $('#status').textContent='不計最佳紀錄';
    held.clear();
    for(const n of notes)if(!n.done)delete n.hold;
    fever.until=0;
    feedback=celebration=completeAt=null;
    bursts=[];
  }
  if(status==='stall'){
    // Still PLAYING. Measure the next update from the last advancing sample.
    if(state==='play'){freeze();waitForPlay(7000,true)}
    return;
  }
  if(status==='play'||status==='seek'){
    waitingForSample=false;
    retryAt=undefined;
    previous=raw;
    if(state!=='play'){
      clearTimeout(deadline);
      state='play';recovering=needsGesture=false;keepAwake();$('#sync').hidden=$('#overlay').hidden=true;
      resize();
    }
  }
  if(state!=='play')return;
  const t=time();
  update(t);
  if(t>=to&&raw>=to-.1)return finish();
  g.clearRect(0,0,w,h);
  for(const [x,y,s] of stars){
    g.globalAlpha=.52+.4*Math.sin((reduce.matches?0:now*.002)+s*55);
    box(x*w,y*h,s*2,s*2,1,'white');
  }
  g.globalAlpha=1;stage(t);
}
requestAnimationFrame(frame);
// Check the published build only at the menu. Never interrupt a round.
const buildVersion=new URL(import.meta.url).searchParams.get('v');
async function checkVersion(){
  if(!buildVersion||state!=='home'||document.hidden)return;
  const token=generation;
  try{
    const url=new URL('version.json',import.meta.url);
    url.searchParams.set('check',Date.now());
    const response=await fetch(url,{cache:'no-store'});
    if(!response.ok)return;
    const {version}=await response.json();
    const entry=new URL(location.href);
    if(!/^[a-f0-9]{16}$/.test(version)||version===buildVersion||
       entry.searchParams.get('v')===version||token!==generation||
       state!=='home'||document.hidden||$('dialog[open]'))return;
    entry.searchParams.set('v',version);
    location.replace(entry);
  }catch{/* The current game remains usable offline. */}
}
window.addEventListener('pageshow',e=>{if(e.persisted)checkVersion()});
checkVersion();
const localFiles=new Set();
if(location.host==='127.0.0.1:4179'){
  try{
    const response=await fetch('previews',{cache:'no-store'});
    if(response.ok)for(const id of await response.json())localFiles.add(id);
  }catch{/* The optional local video is absent. */}
}
try{
  $('#source').onchange=prepareHome;
  prepareHome();
  const songs=await (await fetch('../../../rescene/songs.json')).json();
  // Match the pinned songs in rescene/practice.js and preserve catalog order after them.
  const firstSlugs=['with','inside-out'];
  const playable=songs.filter(s=>s.hasChant&&s.chant?.cues?.length);
  catalog=[...firstSlugs.flatMap(slug=>playable.filter(s=>s.slug===slug)),
    ...playable.filter(s=>!firstSlugs.includes(s.slug))];
  const params=new URL(location.href).searchParams;
  const slug=params.get('song');
  $('#number').textContent='FANCHANT　/　'+catalog.length;
  list.replaceChildren(...catalog.map(songRow));
  const index=catalog.findIndex(s=>s.slug===slug);
  if(index>=0||location.hash==='#local'){
    const selected=Math.max(0,index);
    const row=list.children[selected];
    if(index>=0&&params.get('challenge')==='1'){
      row.dataset.challenge='true';
      const raw=params.get('score');
      if(/^(?:0|[1-9]\d{0,5}|1000000)$/.test(raw))targetScore=Number(raw);
      const label=document.createElement('span');
      label.className='challengeLabel';
      label.textContent='好友挑戰'+(targetScore===null?'':' '+formatScore(targetScore)+' 分');
      row.querySelector('.copy').prepend(label);
    }
    row.scrollIntoView({block:row.dataset.challenge?'center':'nearest'});
    if(!row.disabled)selectSong(selected);
  }
  if(location.hash==='#local'&&localFiles.has(videoId)){
    $('#source').value='local';
    prepareHome();
  }
}catch(err){list.textContent='無法載入應援譜面 · '+err.message}
