// Live embed smoke test. Requires the loopback preview server and Internet access.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const songs=require('../../../rescene/songs.json').filter(s=>s.hasChant);
(async()=>{
  const browser=await chromium.launch({channel:process.argv[2]||'msedge'});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/game.mjs',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:await response.text()+`
        window.inspect=()=>({state,previous,id:player?.getVideoData?.()?.video_id,start,needsGesture});
        window.cueLayout=()=>{
          const bad=[];
          for(const c of cues){
            drawCue(c.taps[0]+.01);
            const r=call.getBoundingClientRect();
            if(call.hidden||r.top<68||r.bottom>h*.50-14||call.scrollWidth>call.clientWidth+1)
              bad.push([c.text,Math.round(r.top),Math.round(r.bottom)]);
          }
          return bad;
        };
      `});
    });
    if(process.argv.includes('--standard'))await p.route('**/youtube.mjs',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:(await response.text()).replace('www.youtube-nocookie.com','www.youtube.com')});
    });
    await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/?song=pinball');
    await p.waitForSelector('.choices button');
    assert.equal(await p.textContent('#home h1'),'Pinball');
    assert.equal(await p.locator('#songs option').count(),songs.length);
    await p.selectOption('#songs','love-attack');
    const seen=new Set();
    for(const i of songs.keys()){
      if(i)await p.tap('#next');
      const title=await p.textContent('#home h1');
      const current=songs.find(s=>s.title===title);
      seen.add(title);
      assert.equal(await p.inputValue('#songs'),current.slug);
      const local=await p.isVisible('#restricted');
      if(local){
        assert.equal(await p.getAttribute('#restricted a','href'),'https://www.youtube.com/watch?v='+current.chant.videoId);
        if(!await p.isVisible('#tryLocal')){console.log(title,'restricted');continue}
        await p.tap('#tryLocal');
      }
      assert.equal(await p.locator('.choices button').count(),3);
      await p.tap('.choices button:nth-child(2)');
      try{
        await p.waitForFunction(()=>inspect().state==='play'||inspect().state==='error'||inspect().needsGesture,null,{timeout:16000});
        if(await p.evaluate(()=>inspect().needsGesture))await p.tap('#yt');
        await p.waitForFunction(()=>inspect().state==='error'||(inspect().state==='play'&&inspect().previous>inspect().start+.4),null,{timeout:9000});
        const info=await p.evaluate(()=>inspect());
        assert.equal(info.state,'play',await p.innerText('#details'));
        if(local)assert.ok((await p.getAttribute('video','src')).endsWith(current.chant.videoId));
        else assert.equal(info.id,current.chant.videoId);
        await p.setViewportSize({width:320,height:540});
        await p.waitForTimeout(150);
        const bad=await p.evaluate(()=>cueLayout());
        console.log(title,info.id??"local",info.previous.toFixed(2),'layout',bad.length,bad[0]??'');
        if(bad.length)errors.push(title+' layout');
      }catch(e){console.log(title,e.message,await p.evaluate(()=>inspect()));errors.push(title)}
      await p.setViewportSize({width:390,height:844});
      await p.tap(await p.isVisible('#exit')?'#exit':'#menu');
    }
    assert.equal(seen.size,songs.length);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})();
