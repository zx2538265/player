// Run with the loopback preview and the local LOVE ATTACK recording.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    for(const mobile of [false,true]){
      const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},hasTouch:mobile,isMobile:mobile});
      p.setDefaultTimeout(10000);
      const downloads=[];
      p.on('download',file=>downloads.push(file));
      await p.addInitScript(()=>{
        window.calls=[];
        Object.defineProperty(navigator,'canShare',{value:data=>data.files[0].type==='image/png'});
        Object.defineProperty(navigator,'share',{value:async data=>{
          calls.push(data.files[0].name);
          if(window.failure)throw new DOMException('test',failure);
        }});
      });
      await p.route('**/game.mjs',async route=>{
        const response=await route.fetch();
        await route.fulfill({response,body:await response.text()+`
          window.playing=()=>state==='play';
          window.finishTest=()=>{
            for(const n of notes)if(!n.done)judge(n,0,n.t);
            finish();
          };`});
      });
      await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/?song=love-attack#local');
      await p.click('[data-slug=love-attack]');
      await p.waitForFunction(()=>playing());
      await p.evaluate(()=>finishTest());
      await p.waitForSelector('#share:enabled');
      await p.waitForTimeout(400);
      const label=()=>p.innerText('#share');
      assert.equal(await label(),mobile?'分享成績圖':'下載成績圖');
      if(process.env.REPLAY_PREVIEW)await p.locator('#overlay').screenshot({path:process.env.REPLAY_PREVIEW+'/'+(mobile?'phone':'desktop')+'-share.png'});
      if(mobile){
        await p.tap('#share');
        await p.evaluate(()=>window.failure='AbortError');
        await p.tap('#share');
        assert.equal(await p.innerText('#shareStatus'),'');
        assert.equal(downloads.length,0);
        await p.evaluate(()=>window.failure='NotAllowedError');
      }else{
        await p.setViewportSize({width:600,height:780});
        await p.waitForSelector('#share.canShare');
        await p.setViewportSize({width:1366,height:768});
        await p.waitForSelector('#share:not(.canShare)');
      }
      const download=p.waitForEvent('download');
      await p.click('#share');
      const file=await download;
      assert.match(file.suggestedFilename(),/love-attack-HARD-1000000\.png/);
      const png=await fs.readFile(await file.path());
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1080,1920]);
      assert.equal(downloads.length,1);
      assert.equal(await p.evaluate(()=>calls.length),mobile?3:0);
      if(mobile)assert.match(await p.innerText('#shareStatus'),/PNG/);
      console.log(mobile?'Mobile share, cancellation and download fallback passed':'Desktop download and resize passed');
      await p.close();
    }
  }finally{await browser.close()}
})();
