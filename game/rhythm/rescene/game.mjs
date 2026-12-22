import {videoId,start,end,beat,levels,build} from './chart.mjs';
import {createPlayer,localPreview,Clock} from './youtube.mjs';
const $ = selector => document.querySelector(selector);
const canvas = $('canvas'), g = canvas.getContext('2d');
const colors = ['#fcfcf3','#ffcf83','#ffa7bf','#85ebce'];
const keyLanes = new Map([['ArrowLeft',0],['ArrowRight',1],['KeyF',0],['KeyJ',1]]);
const storageKey=key=>'replay.chant.'+(key==='delay'?'v2':'v3')+'.'+videoId+'.'+key;
const mem = {
  read(key){ try{return Number(localStorage.getItem(storageKey(key)))||0}catch{return 0} },
  save(key,value){ try{localStorage.setItem(storageKey(key),value)}catch{} }
};
let mode=1, state='home', player, notes, points, combo, maxCombo, counts;
let w,h, feedback, bursts=[], held=new Map();
const stars=Array.from({length:95},()=>[Math.random(),Math.random(),Math.random()]);
const slider=$('input[type=range]');
slider.value=mem.read('delay');
slider.oninput=()=>{
  $('output').textContent=slider.value+' ms';
  mem.save('delay',slider.value);
};
slider.oninput();
function resize(){
  const scale=Math.min(2,devicePixelRatio);
  if(w===canvas.clientWidth&&h===canvas.clientHeight&&canvas.width===Math.floor(w*scale))return;
  w=canvas.clientWidth; h=canvas.clientHeight;
  canvas.width=w*scale; canvas.height=h*scale;
  g.setTransform(scale,0,0,scale,0,0);
}
window.onresize=resize;
resize();

function judge(n,grade,t){
  n.done=true; n.grade=grade;
  counts[grade]++;
  combo=grade===3?0:combo+1;
  maxCombo=Math.max(maxCombo,combo);
  points+=[10,8,5,0][grade];
  feedback={grade,t};
  if(grade!==3)bursts.push({lane:n.lane,t});
}
function press(id,lane){
  if(state!=='play'||held.has(id))return;
  const t=time();
  held.set(id,lane);
  const pending=notes.find(n=>!n.done&&n.lane===lane&&n.hold?.id===null);
  if(pending&&t<=pending.hold.regrabBy){pending.hold.id=id;return}
  const n=notes.filter(n=>n.lane===lane&&!n.done&&!n.hold&&Math.abs(n.t-t)<=.14)
    .sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0];
  if(!n)return;
  const error=Math.abs(n.t-t);
  const grade=error<=.045?0:error<=.09?1:2;
  if(n.end)n.hold={id,grade};
  else judge(n,grade,t);
}
function release(id){
  held.delete(id);
  if(state!=='play')return;
  const t=time();
  for(const n of notes)if(!n.done&&n.hold?.id===id)judge(n,t<n.end-.12?3:n.hold.grade,t);
}
window.onkeydown=e=>{
  if(state!=='play')return;
  const lane=keyLanes.get(e.code);
  if(lane!==undefined)e.preventDefault();
  if(e.repeat)return;
  if(e.key==='Escape'){pause();return}
  if(lane!==undefined)press(e.code,lane);
};
window.onkeyup=e=>release(e.code);
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);
  press(e.pointerId,Number(e.offsetX>=w/2));
};
canvas.onpointerup=canvas.onpointercancel=e=>release(e.pointerId);
function update(t){
  for(const n of notes){
    if(n.done)continue;
    if(!n.hold){
      if(t>n.t+.14)judge(n,3,t);
    }else if(n.hold.id===null){
      if(t>n.hold.regrabBy)judge(n,3,t);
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
    const color=colors[n.kind];
    ctx.shadowColor=color;ctx.shadowBlur=Math.min(12,r*.35);
    if(n.end){
      const tail=cy-length;
      boxIn(ctx,cx-r*.38,tail,r*.76,cy-tail,r*.38,n.hold?color:color+'aa');
      boxIn(ctx,cx-2,tail,4,cy-tail,2,'#ffffffba');
      circleIn(ctx,cx,tail,r*.36,color,'white',2);
    }
    if(n.index!==null)circleIn(ctx,cx,cy,r*.91,'transparent','#ffedae',2);
    circleIn(ctx,cx,cy,r*.76,color,'white',1.5);
    ctx.shadowBlur=0;
    labelIn(ctx,n.index!==null&&n.kind<2?'★':['✦','♪','♥','Ⅱ'][n.kind],cx,cy+r*.23,r*.68,'#274e57');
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
function bottle(x,y,r,active,key){
  g.save();g.translate(x,y);g.scale(r/40,r/40);
  const glass=g.createLinearGradient(-44,0,44,0);
  for(const [pos,c] of [[0,'#f5ffffba'],[.1,'#96e2dc44'],[.55,'#35777f55'],[.85,'#ffffff77'],[1,'#dcffffdd']])glass.addColorStop(pos,c);
  box(-18,34,36,23,4,glass);
  box(-23,42,46,6,2,'#f8dda9');
  box(-44,53,88,65,15,glass);
  box(-39,68,78,44,10,active?'#a4f3dc':'#89d5ce87');
  box(-27,66,54,36,2,'#f9faf0');
  label(key,0,91,21,'#244a53');
  box(-36,61,3,39,2,'#ffffffad');
  circle(0,0,40,active?'#bbf6ed':'#0c2835ed','#f3fff9',3);
  circle(0,0,33,'transparent','#abdfd4aa');
  label('✦',0,8,23,active?'#264457':'#cefff1');
  g.restore();
}
function stage(t){
  const r=Math.min(w*.102,h*.049),line=h*.745;
  const x=i=>w*(i?.78:.22);
  const y=at=>line-(at-t)*(line-75)/[1.8,1.5,1.28][mode];
  [score().toLocaleString(),combo,accuracy()].forEach((value,i)=>{
    if(hud[i].textContent!==String(value))hud[i].textContent=value;
  });
  box(0,64,w,3,0,'#ffffff22');
  box(0,64,w*Math.max(0,Math.min(1,(t-from)/(to-from))),3,0,'#a6eadc');
  const pressed=[...held.values()];
  for(let i=0;i<2;i++){
    const cx=x(i);
    const grad=g.createLinearGradient(0,70,0,line);
    grad.addColorStop(0,'#ffffff02');grad.addColorStop(1,pressed.includes(i)?'#b8ffec55':'#9ae9da1f');
    box(cx-r*1.34,68,r*2.68,line-68,r,grad);
    box(cx,80,1,line-80,0,'#defcff25');
    bottle(cx,line,r,pressed.includes(i),i===0?'←':'→');
  }
  g.save();
  g.beginPath();g.rect(0,68,w,h-68);g.clip();
  for(const n of notes){
    const cy=n.hold?line:y(n.t),cx=x(n.lane);
    if(n.done||cy<68-r)continue;
    drawNote(g,n,cx,cy,r,n.end?Math.max(0,cy-y(n.end)):0);
  }
  bursts=bursts.filter(b=>t-b.t<.4);
  for(const b of bursts){
    g.save();
    g.beginPath();
    g.rect(b.lane?w*.67:0,0,w*.33,h);
    g.clip();
    const f=(t-b.t)/.4;
    g.globalAlpha=1-f;
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5;
      g.beginPath();g.ellipse(x(b.lane)+Math.cos(a)*r*(.8+f),line+Math.sin(a)*r*(.8+f)-f*36,4,9,a+f*3,0,Math.PI*2);
      g.fillStyle=i%2?'#ffdfeb':'#ffedc7';g.fill();
    }
    g.restore();
  }
  g.restore();
  if(state==='countdown')return;
  drawCue(t);
  // Keep the HUD counter on compact screens instead of repeating it over the chant.
  if(combo>1&&(h>=500||call.hidden)){
    label(combo,w/2,h*.50,Math.min(36,h*.068));label('COMBO',w/2,h*.50+16,10,'#c4dedc');
  }
  if(feedback&&t-feedback.t<.42)label(labels[feedback.grade],w/2,h*.61,Math.min(21,w*.048),['#fff2ad','#a5ffef','#fff','#ffa7bf'][feedback.grade]);
  if(h>440)label('LOVE ATTACK',w/2,h-16,13);
  label(Math.max(0,Math.ceil(to-t))+'s',w/2,line+6,15,'#bddbdc');
}


const labels=['PERFECT','GREAT','GOOD','MISS'];
const clock=new Clock();
let charts, cues, from, to, focus=null, generation=0, deadline, previous, lastCue, lastStep;
const time=()=>clock.read(performance.now())-Number(slider.value)/1000;
const score=()=>Math.round(points*100000/notes.length);
const call=$('#call');
function drawCue(t){
  const cue=cues.find((c,i)=>t>=c.taps[0]-beat*2&&t<c.until&&
    (!cues[i+1]||t<cues[i+1].taps[0]-.18));
  const step=cue?.taps.filter(at=>t>=at).length;
  if(cue===lastCue&&step===lastStep)return;
  lastCue=cue;lastStep=step;
  call.hidden=!cue;
  if(!cue)return;
  call.classList.toggle('now',step>0);
  $('#call small').textContent=step?'一起喊':'準備';
  $('#call b').textContent=cue.text;
  $('#call span').textContent=$('#reading').checked?cue.phoneticZh||'':'';
  $('#call div').replaceChildren(...cue.taps.map((_,i)=>{
    const dot=document.createElement('i');
    if(i<step)dot.className='lit';
    return dot;
  }));
}
function showTracks(){
  const choices=$('.choices');
  choices.replaceChildren();
  charts.forEach(({notes},i)=>{
    const button=document.createElement('button'),best=mem.read(i);
    button.innerHTML='<em>0'+(i+1)+'</em><b>'+levels[i]+'</b><small>'+notes.length+' 音符</small><span>'+(best?'最佳 '+best.toLocaleString():'尚未挑戰')+'</span> ▶';
    button.onclick=()=>{mode=i;startRound()};
    choices.append(button);
  });
}
function panel(title,msg,resume=false){
  $('#sync').hidden=true;
  $('#countdown').hidden=true;
  $('#pause').hidden=call.hidden=true;
  $('#overlay').hidden=false;
  $('h2').textContent=title;
  $('#details').textContent=msg;
  $('#resume').hidden=!resume;
  $('#practice').hidden=true;
  lastCue=null;
}
function disconnect(){
  generation++;clearTimeout(deadline);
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
let waitingSince;
function waitForPlay(message){
  if(state!=='waiting')waitingSince=performance.now();
  state='waiting';
  clock.reset();
  clearTimeout(deadline);
  // Keep the frozen lanes visible until the first advancing playback sample.
  $('#countdown').hidden=true;
  $('#sync').hidden=true;
  deadline=setTimeout(()=>{
    if(state!=='waiting')return;
    $('#sync').textContent=message+' · 點此播放';
    $('#sync').hidden=false;
  },800);
}
let countdownEnd, retryAt, retryCount, retryAnchor;
function countdown(){
  clearTimeout(deadline);
  state='countdown';
  $('#overlay').hidden=true;
  $('#pause').hidden=false;
  $('#countdown').hidden=false;
  $('#countdown span').textContent=retryAt!==undefined?'重新連線成功':previous===undefined?'準備開始':'準備繼續';
  $('#countdown b').textContent='3';
  resize();
  // Show the frozen lanes so the player can see which side comes next.
  g.clearRect(0,0,w,h);
  stage(previous===undefined?(retryAt??from)-1.6:previous-Number(slider.value)/1000);
  countdownEnd=performance.now()+3000;
  if(document.hidden)pause();
}
function playVideo(){
  waitForPlay('影片同步中');
  player.playVideo();
}
function freeze(){
  held.clear();
  for(const n of notes)if(!n.done&&n.hold){
    n.hold.id=null;
    n.hold.regrabBy=previous-Number(slider.value)/1000+.45;
  }
}
function pause(){
  if(!['play','waiting','countdown'].includes(state))return;
  state='paused';freeze();player.pauseVideo();
  panel('PAUSED',notes.some(n=>n.hold&&!n.done)?'繼續後請再按住長條':'已暫停，準備好就繼續',true);
  $('#resume').textContent='繼續遊戲';
}
function changed(event){
  if(!['play','waiting','paused'].includes(state)){
    if(event.data===1)event.target.pauseVideo();
    return;
  }
  if(event.data===0){
    if(previous>=to-.45&&notes.every(n=>n.done))finish();
    else fail('影片提前結束');
  }else if(event.data===2&&state==='play')pause();
  else if(event.data===3&&state==='play'){
    freeze();waitForPlay('影片緩衝中，判定已暫停');
  }else if(event.data===1&&state==='paused'){
    event.target.pauseVideo();
    countdown();
  }
}
function retryStream(){
  if(!['play','waiting'].includes(state)||previous===undefined||retryCount>=5||
     previous<retryAnchor+5)return false;
  retryCount++;
  retryAnchor=previous;
  // Replay the lead-in without rejudging completed notes. Restart an unfinished hold.
  const pending=notes.find(n=>!n.done);
  retryAt=Math.min(previous,pending?.t??previous);
  for(const n of notes)if(!n.done)delete n.hold;
  startRound(focus,true);
  return true;
}
async function startRound(practice=null,reconnecting=false){
  disconnect();
  const token=generation;
  focus=practice;
  const track=charts[mode];
  from=start;
  to=end;
  if(!reconnecting){
    retryAt=undefined;retryCount=0;retryAnchor=-Infinity;
  }
  const seek=retryAt??(practice?practice.at-beat*4:from);
  cues=track.cues;
  if(!reconnecting){
    notes=track.notes.map(n=>({...n}));
    counts=[0,0,0,0];points=combo=maxCombo=0;
    // Rebuild the score up to the replay boundary. Never count the lead-in twice.
    if(practice?.saved){
      for(const [i,n] of practice.saved.entries())judge(notes[i],n.grade,n.t);
    }
  }
  previous=undefined;feedback=null;bursts=[];held.clear();clock.reset();
  state='loading';
  $('#home').hidden=true;$('aside').hidden=false;
  $('#status').textContent=practice?'應援練習':levels[mode];
  const local=$('#source').value==='local';
  panel('LOVE ATTACK',reconnecting?'正在重新連接 YouTube，已保留成績':local?'載入本機影片…':'正在連接 YouTube…');
  $('#again').textContent=practice?'再練這段':'重新開始';
  deadline=setTimeout(()=>{if(state==='loading')fail('影片載入逾時')},20000);
  const guard=fn=>event=>{if(token===generation)fn(event)};
  try{
    const connect=local?localPreview:createPlayer;
    player=await connect($('#yt'),{
      onReady:guard(e=>{
        if(state!=='loading')return;
        clearTimeout(deadline);
        e.target.cueVideoById({videoId,startSeconds:seek-1.6});
        countdown();
      }),
      onStateChange:guard(changed),
      onPlaybackRateChange:guard(e=>{if(e.data!==1)fail('請以正常速度播放')}),
      onAutoplayBlocked:guard(()=>{if(state==='waiting')waitForPlay('自動播放受阻')}),
      onError:guard(e=>{
        if(!local&&e.data===5&&retryStream())return;
        fail(local?'無法播放本機影片':e.data===5?'YouTube 播放失敗（5）'+($('#backup').hidden?'，請重試或換瀏覽器':'，可回選單選本機同版影片'):'YouTube 播放錯誤 '+e.data+'，請確認影片可嵌入及網路連線');
      })
    });
  }catch(error){if(token===generation)fail(error.message)}
}
function finish(){
  state='result';player.pauseVideo();held.clear();
  const total=score();
  if(focus===null)mem.save(mode,Math.max(total,mem.read(mode)));
  const chant=notes.filter(n=>n.index!==null);
  const missed=chant.filter(n=>n.grade===3);
  const mistakes=new Set(missed.map(n=>n.index));
  const rank=total===1000000?'ALL PERFECT':!counts[3]?'FULL COMBO':total>=950000?'S':total>=850000?'A':total>=700000?'B':'C';
  panel(focus===null?rank:'接續練習',[
    levels[mode]+'　✦　'+total.toLocaleString(),
    'MAX COMBO '+maxCombo+'　'+accuracy(),
    '應援命中 '+(chant.length-missed.length)+' / '+chant.length+'　完整 '+(cues.length-mistakes.size)+' / '+cues.length+' 句',
    labels.map((s,i)=>s+' '+counts[i]).join('　')
  ].join('\n'));
}
$('#pause').onclick=pause;
$('#sync').onclick=playVideo;
$('#resume').onclick=()=>state==='paused'?countdown():playVideo();
$('#again').onclick=()=>startRound(focus);
$('#menu').onclick=()=>{
  state='home';disconnect();
  $('aside').hidden=$('#overlay').hidden=true;
  $('#home').hidden=false;$('#status').textContent='REPLAY　/　DUO';
  showTracks();
};
document.onvisibilitychange=()=>{if(document.hidden)pause()};
new ResizeObserver(resize).observe(canvas);

function frame(now){
  requestAnimationFrame(frame);
  if(state==='countdown'){
    const left=Math.ceil((countdownEnd-now)/1000);
    if(left<=0)playVideo();
    else if($('#countdown b').textContent!==String(left))$('#countdown b').textContent=left;
    return;
  }
  if(state==='waiting'&&now-waitingSince>12000&&$('#source').value!=='local'){
    if(!retryStream())fail('YouTube 緩衝逾時，請確認網路後重試');
    return;
  }
  if(!['waiting','play'].includes(state)||player?.getPlayerState?.()!==1)return;
  const raw=player.getCurrentTime();
  const expected=retryAt??(focus?focus.at-beat*4:from);
  if(previous===undefined&&raw<expected-6)return;
  if(previous===undefined&&raw>expected+.6)return fail('播放起點與應援譜不符');
  if(previous!==undefined&&state==='waiting'&&Math.abs(raw-previous)>.65)return fail('播放位置已變更');
  const status=clock.sample(raw,now);
  if(status==='jump')return fail('播放位置已變更，請重新開始');
  if(status==='stall'){
    if(state==='play'){freeze();waitForPlay('等待影片繼續播放')}
    return;
  }
  if(status==='play'){
    retryAt=undefined;
    previous=raw;
    if(state!=='play'){
      clearTimeout(deadline);
      state='play';$('#sync').hidden=$('#overlay').hidden=true;$('#pause').hidden=false;
      $('#pause').focus({preventScroll:true});
      resize();
    }
  }
  if(state!=='play')return;
  const t=time();
  update(t);
  if(t>=to&&raw>=to-.1)return finish();
  g.clearRect(0,0,w,h);
  for(const [x,y,s] of stars){
    g.globalAlpha=.52+.4*Math.sin(now*.002+s*55);
    box(x*w,y*h,s*2,s*2,1,'white');
  }
  g.globalAlpha=1;stage(t);
}
requestAnimationFrame(frame);
if(location.host==='127.0.0.1:4179'){
  try{
    const response=await fetch('preview.webm',{method:'HEAD'});
    if(response.ok){
      $('#backup').hidden=false;
      if(location.hash==='#local')$('#source').value='local';
    }
  }catch{/* The optional local video is absent. */}
}
try{
  const songs=await (await fetch('../../../rescene/songs.json')).json();
  const song=songs.find(s=>s.chant?.videoId===videoId);
  charts=levels.map((_,i)=>build(song,i));
  showTracks();
}catch(err){$('.choices').textContent='無法載入應援譜面 · '+err.message}
