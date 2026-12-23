// Run with the loopback preview on port 4179.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge'});
 try{
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  await p.addInitScript(()=>{
    const key='replay.chant.v3.xn12KH78Dx4.';
    for(const [i,value] of [900000,800000,750000].entries())localStorage.setItem(key+i,value);
    window.YT={Player:class{
      constructor(el,{events}){
        window.mock=this;
        this.events=events;
        this.loads=[];
        this.seeks=[];
        setTimeout(()=>events.onReady({target:this}),0);
      }
      unMute(){this.muted=false}
      setVolume(v){this.volume=v}
      getPlayerState(){return this.status}
      getCurrentTime(){return this.raw}
      playVideo(){this.status=window.scenario;this.raw=0}
      loadVideoById({startSeconds}){
        this.loads.push(startSeconds);
        this.playVideo();
        if(startSeconds!==17.5)this.raw=startSeconds;
      }
      pauseVideo(){this.status=2}
      destroy(){}
      seekTo(t){this.seeks.push(t);this.raw=t}
    }};
  });
  await p.route('**/game.mjs',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:await response.text()+'\nwindow.playing=()=>state==="play";'});
  });
  await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/');
  await p.waitForFunction(()=>window.mock!==undefined);
  await p.waitForSelector('.song');
  assert.deepEqual(await p.locator('.song').evaluateAll(rows=>rows.map(r=>r.dataset.slug)),
    ['with','inside-out','love-attack','runaway','deja-vu','pinball','pretty-girl','uhuh','glow-up','heart-drop','bloom','yoyo','busy-boy']);
  assert.equal(await p.isVisible('#difficulty'),false);
  assert.equal(await p.innerText('[data-slug=love-attack] .record b'),'750,000');
  assert.deepEqual(await p.evaluate(()=>[0,1,2].map(i=>localStorage.getItem('replay.chant.v3.xn12KH78Dx4.'+i))),[null,null,'750000']);
  assert.deepEqual(await p.evaluate(()=>mock.loads),[]);
  for(const status of [1,3,2]){
    await p.evaluate(s=>{window.scenario=s;mock.seeks=[]},status);
    await p.tap('[data-slug=love-attack]');
    assert.equal(new URL(p.url()).searchParams.get('song'),'love-attack');
    assert.deepEqual(await p.evaluate(()=>[mock.muted,mock.volume,mock.loads.at(-1)]),[false,100,17.5]);
    if(status===1){
      await p.waitForFunction(()=>mock.seeks.length,{},{timeout:3000});
      assert.deepEqual(await p.evaluate(()=>mock.seeks),[17.5]);
    }else{
      await p.waitForTimeout(6000);
      assert.equal(await p.isVisible('#sync'),false);
      await p.waitForSelector('#sync:visible',{timeout:2500});
      assert.equal(await p.innerText('#sync'),status===3?'影片緩衝中…':'請點擊下方影片開始');
    }
    await p.evaluate(()=>{mock.raw=17.5;mock.status=1});
    await p.waitForTimeout(150);
    await p.evaluate(()=>mock.raw=17.6);
    await p.waitForFunction(()=>playing(),null,{timeout:1000});
    assert.equal(await p.isVisible('#sync'),false);
    await p.evaluate(()=>mock.raw=17.7);
    await p.waitForTimeout(100);
    assert.equal(await p.innerText('#hud b'),'0');
    assert.equal(await p.isVisible('#overlay'),false);
    if(status===1){
      await p.evaluate(()=>{
        for(const data of [-1,5]){
          mock.status=data;
          mock.events.onStateChange({data,target:mock});
        }
      });
      await p.waitForFunction(()=>mock.loads.length===2,null,{timeout:1500});
      assert.deepEqual(await p.evaluate(()=>mock.loads),[17.5,17.7]);
      await p.waitForTimeout(100);
      await p.evaluate(()=>mock.raw=17.8);
      await p.waitForFunction(()=>playing(),null,{timeout:1000});
    }
    await p.tap('#exit');
    console.log('Recovered from player state',status);
  }
  for(const song of require('../../../rescene/songs.json').filter(s=>s.hasChant)){
    const row=p.locator('[data-slug="'+song.slug+'"]');
    await row.scrollIntoViewIfNeeded();
    const scroll=await p.locator('#songs').evaluate(el=>el.scrollTop);
    await row.tap();
    assert.equal(await p.innerText('#status'),'HARD');
    assert.equal(await p.inputValue('#source'),'yt');
    await p.waitForFunction(()=>mock.loads.length>0);
    await p.evaluate(()=>mock.events.onError({data:150}));
    await p.waitForSelector('#guideLink:visible');
    assert.equal(await p.getAttribute('#guideLink','href'),'https://www.youtube.com/watch?v='+song.chant.videoId);
    await p.tap('#menu');
    assert.equal(await p.isVisible('#difficulty'),false);
    assert.equal(await p.locator('#songs').evaluate(el=>el.scrollTop),scroll);
    assert.equal(await p.getAttribute('.song[aria-current]','data-slug'),song.slug);
  }
 }finally{await browser.close()}
})();
