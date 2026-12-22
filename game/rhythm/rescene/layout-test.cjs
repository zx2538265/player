const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge'});
try{
 const p=await browser.newPage({viewport:{width:320,height:568}});
 p.on('pageerror',err=>console.error(err));
 await p.route('**/game.mjs', async route=>{
   const res=await route.fetch();
   await route.fulfill({response:res,body:await res.text()+`
    window.playing=()=>state==="play";
    window.inspectCue=()=>{
      if(!window.playing())throw Error("Expected active game");
      combo=123;
      const overlaps=[];
      for(const cue of cues){
        const t=cue.taps[0]+.05;
        feedback={t,grade:0};
        g.clearRect(0,0,w,h);
        const text=[];
        const draw=g.fillText.bind(g);
        g.fillText=(s,x,y)=>{
          if(x===w/2&&y>68){
            const m=g.measureText(s);
            text.push([s,y-m.actualBoundingBoxAscent,y+m.actualBoundingBoxDescent]);
          }
          draw(s,x,y);
        };
        stage(t);
        g.fillText=draw;
        const rect=call.getBoundingClientRect();
        const offset=canvas.getBoundingClientRect().top;
        text.push(['cue',rect.top-offset,rect.bottom-offset]);
        text.sort((a,b)=>a[1]-b[1]);
        if(rect.top-offset<67||text.some((row,i)=>i&&row[1]<text[i-1][2]+8))overlaps.push([cue.text,text]);
      }
      return {count:overlaps.length,example:overlaps[0]};
    };
   `});
 });
 await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/'+(process.argv.includes('--youtube')?'':'#local'));
 await p.click('.choices button:last-child',{timeout:5000});
 await p.waitForSelector('#countdown',{timeout:5000});
 const errors=[];
 for(let cycle=0;cycle<2;cycle++){
  if(cycle){await p.click('#pause');await p.click('#resume')}
  const flash=await p.evaluate(async()=>{
    const q=s=>document.querySelector(s);
    let white=0,started=false;
    for(let i=0;i<400;i++){
      await new Promise(requestAnimationFrame);
      if(!q('#overlay').hidden||getComputedStyle(q('main>canvas')).visibility==='hidden')white++;
      if(window.playing()){started=true;break}
    }
    if(!started)throw Error('Playback did not start');return white;
  });
  console.log('flash frames',flash);errors.push(flash);
 }
 for(const [width,height] of [[320,540],[320,671],[320,741],[320,568],[375,667],[390,844],[1366,768],[1920,1080]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(100);
  const result=await p.evaluate(()=>inspectCue());
  console.log(width,height,JSON.stringify(result));errors.push(result.count);
 }
 assert.equal(errors.reduce((a,b)=>a+b),0);
}finally{await browser.close()}
})();
