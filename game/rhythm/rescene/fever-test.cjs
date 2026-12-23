// Run with preview.mjs. Simulate the media clock, not the judgement or scoring.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const p=await browser.newPage({viewport:{width:320,height:540}});
    p.setDefaultTimeout(8000);
    await p.addInitScript(()=>{
      window.YT={Player:class{
        constructor(el,{events}){setTimeout(()=>events.onReady({target:this}),0)}
        loadVideoById(){}
        getPlayerState(){return 0}
        pauseVideo(){}
      }};
      window.AudioContext=undefined;
      Object.defineProperty(navigator,'canShare',{value:undefined});
    });
    await p.route('**/game.mjs',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:await response.text()+`
        window.simulate=(miss)=>{
          state='play';
          let now=0;
          clock.read=()=>now;
          const events=notes.flatMap(n=>[{n,t:n.t},...(n.end?[{n,t:n.end,up:true}]:[])]);
          events.sort((a,b)=>a.t-b.t);
          let activations=0;
          for(const {n,t,up} of events){
            now=t;
            update(t);
            if(up)release(n.lane);
            else if(!miss||n.index!==0){
              press(n.lane,n.lane);
              if(!n.end)release(n.lane);
            }
            if(fever.count!==activations){
              if(Math.abs(fever.until-t-32*beat)>.001)throw Error('FEVER duration');
              activations=fever.count;
              stage(t);
              if(activations===1){
                const footerAlpha=x=>footerCtx.getImageData(x,5,1,1).data[3];
                for(const x of [3,footer.width-4]){
                  const edge=g.getImageData(x,canvas.height-1,1,1).data[3];
                  if(!footerAlpha(x)||Math.abs(edge-footerAlpha(x))>6)throw Error('FEVER footer seam');
                }
                const area=footer.getBoundingClientRect();
                if(getComputedStyle(footer).visibility!=='visible')throw Error('Hidden FEVER footer');
                for(const x of [area.left+4,area.right-4]){
                  if(document.elementFromPoint(x,area.top+12)!==$('aside'))throw Error('Blocked footer input');
                }
                stage(fever.until);
                if(footerAlpha(3))throw Error('FEVER footer did not clear');
              }
            }
            if(n.end&&!up&&n.lane===1)stage((t+n.end)/2);
          }
          update(end);
          finish();
          return {activations,perfect:counts[0],total:notes.length,award:$('#award').textContent};
        };`});
    });
    await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/');
    await p.waitForSelector('.song');
    const slugs=await p.locator('.song').evaluateAll(items=>items.map(el=>el.dataset.slug));
    assert.equal(slugs.length,13);
    for(const [index,name] of [...slugs,slugs[0]].entries()){
      const miss=index===slugs.length;
      await p.click('[data-slug="'+name+'"]');
      const res=await p.evaluate(miss=>window.simulate(miss),miss);
      assert.ok(res.activations>0);
      if(miss)assert.match(res.award,/REMINE　·　FEVER/);
      else{
        assert.equal(res.perfect,res.total);
        assert.match(res.award,/RESCENE MASTER/);
      }
      await p.waitForSelector('#share:enabled');
      await p.waitForFunction(()=>document.querySelector('#resultCover img').complete);
      await p.waitForTimeout(150);
      const download=p.waitForEvent('download');
      await p.click('#share');
      const file=await download;
      const png=await fs.readFile(await file.path());
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1080,1920]);
      if(process.env.REPLAY_PREVIEW)await file.saveAs(process.env.REPLAY_PREVIEW+'/'+name+'-fever.png');
      console.log(name,res.perfect,res.total,res.award);
      await p.click('#menu');
    }
  }finally{await browser.close()}
})();
