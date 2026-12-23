const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'msedge'});
try{
 const p=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true});
 p.on('pageerror',err=>console.error(err));
 await p.addInitScript(()=>{
   for(const key of ['sound','reading'])localStorage.setItem('replay.chant.v3.xn12KH78Dx4.'+key,'0');
 });
 await p.route('**/game.mjs', async route=>{
   const res=await route.fetch();
   await route.fulfill({response:res,body:await res.text()+`
    window.lanes=()=>[...held.values()];
    window.finishTest=()=>{
      for(const n of notes)if(!n.done)judge(n,0,n.t);
      finish();
    };
    window.playing=()=>state==="play";
    window.checkDefaults=()=>{
      const cue=cues.find(c=>c.phoneticZh);
      drawCue(cue.taps[0]+.05);
      let sounded=false;
      const create=audioCtx.createOscillator;
      audioCtx.createOscillator=function(){sounded=true;return create.call(this)};
      try{hitSound()}finally{delete audioCtx.createOscillator}
      return [sounded,$('#call span').textContent===cue.phoneticZh];
    };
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
 await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/?song=love-attack'+(process.argv.includes('--youtube')?'':'#local'));
 const warmed=process.argv.includes('--youtube')?await p.waitForSelector('iframe#yt',{state:'attached'}):null;
 await p.waitForSelector('.song');
 assert.equal(await p.locator('.song').count(),13);
 await p.tap('#how');
 assert.equal(await p.locator('#rules canvas:visible').count(),5);
 await p.tap('#rules button');
 await p.tap('#settings');
 assert.equal(await p.locator('#position,#sound,#reading').count(),0);
 await p.tap('#options button');
 await p.evaluate(()=>{
   window.flashFrames=0;
   function watch(){
     if(document.querySelector('#home').hidden&&
        (!document.querySelector('#overlay').hidden||!document.querySelector('main.active')))window.flashFrames++;
     if(!window.playing())requestAnimationFrame(watch);
   }
   watch();
 });
 await p.tap('[data-slug=love-attack]');

 await p.waitForFunction(()=>window.playing(),null,{timeout:15000});
 assert.deepEqual(await p.evaluate(()=>checkDefaults()),[true,true]);
 assert.equal(await p.evaluate(()=>window.flashFrames),0);
 assert.equal(await p.locator('#pause,#countdown,#resume').count(),0);
 const errors=[];
 const cdp=await p.context().newCDPSession(p);
 const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 for(const [width,height] of [[320,540],[320,671],[320,741],[320,568],[375,667],[390,844],[430,740],[412,915],[1366,768],[1920,1080]]){
  await p.setViewportSize({width,height});await p.waitForTimeout(100);
  if(width<=430){
    const area=await p.locator('main>canvas').boundingBox();
    assert.equal(area.width,width);
    const player=await p.locator('.player').boundingBox();
    assert.ok(Math.abs(area.height+player.height-height)<1);
    assert.ok(player.height<=112.5&&player.width<=200);
    assert.ok(Math.abs(player.y+player.height-height)<1);
    const ringY=area.height*.89;
    const points=(x,y)=>[{x,y,id:1},{x:width-x,y,id:2}];
    await touch('touchStart',points(width*.17,ringY));
    assert.deepEqual(await p.evaluate(()=>lanes().sort()),[0,1]);
    await touch('touchMove',points(24,area.height*.32));
    await touch('touchMove',points(120,area.height*.95));
    assert.deepEqual(await p.evaluate(()=>lanes().sort()),[0,1]);
    assert.deepEqual(await p.evaluate(()=>[scrollX,scrollY,visualViewport.scale]),[0,0,1]);
    await touch('touchEnd',[]);
    assert.deepEqual(await p.evaluate(()=>lanes()),[]);
    const footerY=player.y+player.height/2;
    await touch('touchStart',points(player.x/2,footerY));
    assert.deepEqual(await p.evaluate(()=>lanes().sort()),[0,1]);
    await touch('touchMove',points(width*.17,ringY));
    assert.deepEqual(await p.evaluate(()=>lanes().sort()),[0,1]);
    await touch('touchCancel',[]);
    assert.deepEqual(await p.evaluate(()=>lanes()),[]);
  }
  const result=await p.evaluate(()=>inspectCue());
  console.log(width,height,JSON.stringify(result));errors.push(result.count);
 }
 assert.equal(errors.reduce((a,b)=>a+b),0);
 await p.setViewportSize({width:390,height:844});
 await p.tap('#exit');
 await p.waitForSelector('#home:not([hidden])',{timeout:2000});
 assert.equal(await p.locator('.song:visible').count(),13);
 assert.equal(await p.locator('iframe:visible,video:visible,main.active,#exit:visible,#call:visible').count(),0);
 await p.tap('[data-slug=love-attack]');
 await p.waitForFunction(()=>window.playing(),null,{timeout:15000});
 assert.equal(await p.locator('#hud b').nth(1).innerText(),'0');
 await p.evaluate(()=>finishTest());
 assert.equal(await p.innerText('#overlay h2'),'ALL PERFECT');
 assert.ok(await p.isVisible('#share'));
 assert.equal(await p.isVisible('aside'),false);
 assert.equal(await p.innerText('#totalScore'),'1,000,000');
 assert.equal(await p.locator('#grades b').count(),4);
 if(warmed){
   await p.tap('#again');
   await p.waitForFunction(()=>window.playing(),null,{timeout:15000});
   assert.ok(await warmed.evaluate(el=>el===document.querySelector('iframe#yt')));
   await p.evaluate(()=>finishTest());
 }
 await p.tap('#menu');
 assert.match(await p.innerText('[data-slug=love-attack] .record'),/1,000,000/);
 await p.tap('#settings');
 assert.equal(await p.innerText('#options h2'),'遊戲設定');
}finally{await browser.close()}
})();
