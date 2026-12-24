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
      playVideo(){this.status=window.scenario}
      loadVideoById({startSeconds}){
        this.loads.push(startSeconds);
        this.playVideo();
        this.raw=startSeconds===17.5?0:startSeconds;
      }
      pauseVideo(){this.status=2}
      destroy(){this.destroyed=true}
      getVideoLoadedFraction(){return this.fraction??0}
      seekTo(t){this.seeks.push(t);this.raw=t}
    }};
  });
  await p.route('**/game.mjs',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,body:await response.text()+`
      window.playing=()=>state==="play";
      window.sampled=()=>state==="waiting"&&clock.raw===mock.raw;
      window.shortRound=()=>{to=mock.raw+.3};
      window.ageBuffer=ms=>{bufferingSince=waitingSince=performance.now()-ms;promptAt=waitingSince+7000};
    `});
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
  // Playback can briefly advance before the first note, then buffer twice.
  await p.evaluate(()=>window.scenario=1);
  await p.tap('[data-slug=with]');
  await p.waitForFunction(()=>sampled(),null,{timeout:2500});
  await p.evaluate(()=>mock.raw+=.1);
  await p.waitForFunction(()=>playing(),null,{timeout:1800});
  await p.evaluate(()=>{
    window.firstPlayer=mock;
    window.scenario=mock.status=3;
    mock.events.onStateChange({data:3,target:mock});
    ageBuffer(13000);
  });
  await p.waitForFunction(()=>mock!==firstPlayer&&mock.status===3,null,{timeout:2000});
  await p.evaluate(()=>{window.secondPlayer=mock;ageBuffer(13000)});
  await p.waitForTimeout(300);
  assert.equal(await p.isVisible('#overlay'),false,await p.textContent('#details'));
  assert.equal(await p.isVisible('#sync button'),true);
  await p.evaluate(()=>window.scenario=1);
  await p.tap('#sync button');
  await p.waitForFunction(()=>mock!==secondPlayer&&mock.status===1,null,{timeout:2000});
  assert.deepEqual(await p.evaluate(()=>mock.loads),await p.evaluate(()=>secondPlayer.loads));
  await p.waitForTimeout(150);
  await p.evaluate(()=>mock.raw+=.15);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  // Another stall within five seconds must not end the round or loop reloads.
  await p.evaluate(()=>{
    window.thirdPlayer=mock;
    mock.status=3;
    mock.events.onStateChange({data:3,target:mock});
    ageBuffer(14000);
  });
  await p.waitForSelector('#sync button',{timeout:1500});
  assert.equal(await p.evaluate(()=>mock===thirdPlayer),true);
  await p.evaluate(()=>{mock.status=1;ageBuffer(18000)});
  await p.waitForTimeout(150);
  await p.evaluate(()=>mock.raw+=.15);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  await p.tap('#exit');
  console.log('PASS consecutive buffering and checkpoint recovery');
  await p.evaluate(()=>window.scenario=3);
  await p.tap('[data-slug=with]');
  await p.waitForFunction(()=>mock.status===3);
  await p.evaluate(()=>{
    window.blockedPlayer=mock;
    mock.events.onAutoplayBlocked();
    ageBuffer(15000);
    window.scenario=1;
  });
  await p.getByRole('button',{name:'點一下播放'}).tap({timeout:2000});
  assert.equal(await p.evaluate(()=>mock===blockedPlayer&&mock.status===1),true);
  await p.waitForTimeout(150);
  await p.evaluate(()=>mock.raw+=.1);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  await p.tap('#exit');
  console.log('PASS blocked autoplay with one touch on the existing player');
  await p.evaluate(()=>window.scenario=3);
  await p.tap('[data-slug=with]');
  await p.waitForFunction(()=>mock.status===3);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.evaluate(()=>{window.stuck=mock;mock.fraction=.12;window.scenario=1});
  await p.waitForTimeout(11000);
  assert.equal(await p.locator('#overlay').evaluate(el=>el.hidden),true,await p.textContent('#details'));
  assert.equal(await p.evaluate(()=>mock!==stuck&&stuck.destroyed),true,'stuck player was not replaced');
  assert.deepEqual(await p.evaluate(()=>mock.loads),[30.4]);
  await p.evaluate(()=>stuck.events.onError({data:150}));
  await p.evaluate(()=>mock.raw+=.1);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  assert.equal(await p.isVisible('#sync'),false);
  await p.tap('#exit');
  await p.evaluate(()=>window.scenario=3);
  await p.tap('[data-slug=with]');
  await p.waitForFunction(()=>mock.status===3);
  await p.waitForTimeout(150);
  await p.evaluate(()=>{window.slow=mock;mock.fraction=.2;ageBuffer(30000)});
  await p.waitForSelector('#sync button',{timeout:2000});
  assert.equal(await p.evaluate(()=>mock===slow),true);
  await p.tap('#sync button',{timeout:2000});
  await p.waitForFunction(()=>mock!==slow&&mock.status===3,null,{timeout:1500});
  assert.deepEqual(await p.evaluate(()=>mock.loads),[30.4]);
  await p.evaluate(()=>{window.replacement=mock;ageBuffer(30000)});
  await p.waitForSelector('#sync button',{timeout:2000});
  assert.equal(await p.evaluate(()=>mock===replacement&&mock.status===3),true);
  await p.evaluate(()=>mock.status=1);
  await p.waitForTimeout(150);
  await p.evaluate(()=>mock.raw+=.15);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  assert.deepEqual(errors,[]);
  console.log('PASS With slow start, automatic recovery and touch reload');
  await p.tap('#exit');
  await p.evaluate(()=>mock.loads=[]);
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
      assert.equal(await p.isVisible('#sync'),status===3);
      await p.waitForSelector('#sync:visible',{timeout:2500});
      assert.equal(await p.locator('#sync').evaluate(el=>el.firstChild.textContent),status===3?'影片緩衝中…':'請點擊下方影片開始');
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
      // Stale iframe time followed by a normal catch-up, then a transient zero.
      await p.waitForTimeout(900);
      await p.evaluate(()=>mock.raw=18.7);
      await p.waitForTimeout(80);
      assert.equal(await p.evaluate(()=>playing()),true,await p.innerText('#overlay'));
      await p.evaluate(()=>mock.raw=0);
      await p.waitForTimeout(60);
      await p.evaluate(()=>mock.raw=18.85);
      await p.waitForTimeout(100);
      assert.equal(await p.evaluate(()=>playing()),true,await p.innerText('#overlay'));
      assert.equal(await p.innerText('#status'),'HARD');
      await p.waitForFunction(()=>!playing(),null,{timeout:2000});
      await p.evaluate(()=>mock.raw=20.2);
      await p.waitForFunction(()=>playing(),null,{timeout:1000});
      for(const data of [2,3]){
        await p.evaluate(data=>{mock.status=data;mock.events.onStateChange({data,target:mock})},data);
        assert.equal(await p.evaluate(()=>playing()),false);
        await p.evaluate(()=>mock.status=1);
        await p.waitForTimeout(80);
        await p.evaluate(()=>mock.raw+=.1);
        await p.waitForFunction(()=>playing(),null,{timeout:1000});
      }
      assert.equal(await p.innerText('#status'),'HARD');
      await p.evaluate(()=>{
        localStorage.removeItem('replay.chant.v3.xn12KH78Dx4.2');
        mock.raw=40;
      });
      await p.waitForFunction(()=>document.querySelector('#status').textContent==='不計最佳紀錄',null,{timeout:1500});
      assert.equal(await p.evaluate(()=>playing()),true);
      await p.evaluate(()=>mock.raw=205);
      await p.waitForSelector('#overlay.result:visible',{timeout:1800});
      assert.match(await p.innerText('#award'),/不計入最佳紀錄/);
      assert.equal(await p.evaluate(()=>localStorage.getItem('replay.chant.v3.xn12KH78Dx4.2')),null);
      console.log('PASS delayed samples, pause, buffering, seek and unranked result');
      await p.tap('#menu');
      continue;
    }
    await p.tap('#exit');
    console.log('Recovered from player state',status);
  }
  await p.evaluate(()=>window.scenario=1);
  await p.tap('[data-slug=with]');
  await p.waitForTimeout(150);
  await p.evaluate(()=>mock.raw+=.15);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  await p.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.deepEqual(await p.evaluate(()=>[mock.status,playing()]),[2,false]);
  await p.waitForTimeout(1300);
  await p.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForTimeout(100);
  await p.evaluate(()=>mock.raw+=.1);
  await p.waitForFunction(()=>playing(),null,{timeout:1500});
  assert.equal(await p.innerText('#status'),'HARD');
  await p.evaluate(()=>shortRound());
  await p.waitForTimeout(350);
  await p.evaluate(()=>mock.raw+=.35);
  await p.waitForSelector('#overlay.result:visible',{timeout:1500});
  assert.notEqual(await p.evaluate(()=>localStorage.getItem('replay.chant.v3.cLtl2aFq_6M.2')),null);
  await p.tap('#menu');
  console.log('PASS With background, resume and ranked result in a shortened round');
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
