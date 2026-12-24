// Run with preview.mjs and the LOVE ATTACK recording.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const cdp=await p.context().newCDPSession(p);
    const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/game.mjs',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:await response.text()+`
        window.live=()=>state==='play';
        window.first=()=>notes.slice(0,16);
        window.results=()=>counts;
        // Isolate the media clock while keeping real pointer capture and cancellation.
        window.beginHold=()=>{
          state='play';held.clear();counts=[0,0,0,0];
          notes=[0,1].map(lane=>({lane,t:10,end:11,index:null,kind:3}));
          window.holdTime=10;
          clock.last=0;clock.read=()=>window.holdTime;
          player.getCurrentTime=()=>window.holdTime;
          clock.sample=()=> 'play';
        };
        window.moveClock=t=>{window.holdTime=t;update(t)};
        window.grips=()=>notes.map(n=>n.hold?.id!=null);
        window.checkInput=()=>{
          const cases=[];
          function reset(hold=false){
            notes=[{lane:0,t:10,end:hold?11:null,index:null,kind:hold?3:0}];
            counts=[0,0,0,0];held.clear();feedback=null;
            touchPlay=true;flashUntil.fill(0);
          }
          function at(t,lag=0){
            clock.reset();clock.sample(t+lag/1000,performance.now());
            return {pointerType:'touch',timeStamp:clock.last-lag};
          }
          for(const delta of [-171,-170,-105,-55,55,105,170,171]){
            reset();press(1,0,at(10+delta/1000));release(1,at(10+delta/1000));
            update(10.26);
            cases.push([feedback.grade,feedback.direction]);
          }
          reset();update(10.22);press(1,0,at(10.15,70));
          const queued=feedback.grade;
          reset();press(1,0,at(9.6));release(1,at(9.62));
          const flash=flashUntil[0]>performance.now()&&!held.size&&!notes[0].done;
          const holds=[];
          for(const gap of [.1,.13]){
            reset(true);press(1,0,at(10));release(1,at(10.3));
            press(2,0,at(10.3+gap));update(11);holds.push(feedback.grade);
          }
          reset();at(10.15);press('ArrowLeft',0);update(10.16);
          return {cases,queued,flash,holds,keyboard:feedback.grade};
        };`});
    });
    if(process.env.SILENT_TEST_VIDEO){
      await p.route('**/preview/*',route=>route.fulfill({path:process.env.SILENT_TEST_VIDEO,contentType:'video/webm'}));
    }
    await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/?song=love-attack'+
      (process.argv.includes('--youtube')?'':'#local'));
    await p.tap('[data-slug=love-attack]');
    await p.waitForFunction(()=>live(),null,{timeout:15000});
    const notes=await p.evaluate(()=>first());
    // Time the browser's actual touch events against the player, independently of judgement.
    for(const t of new Set(notes.map(n=>n.t))){
      await p.waitForFunction(t=>{
        const video=document.querySelector('video#yt');
        return (video?video.currentTime:YT.get('yt').getCurrentTime())>=t-.012;
      },t,{timeout:8000});
      await touch('touchStart',notes.filter(n=>n.t===t).map(n=>({x:n.lane?324:66,y:648,id:n.lane+1})));
      await touch('touchEnd',[]);
    }
    await p.waitForTimeout(300);
    const counts=await p.evaluate(()=>results());
    console.log('Playback [perfect, great, good, miss]',counts);
    assert.equal(counts[3],0);
    assert.equal(counts.reduce((a,b)=>a+b),16);
    const result=await p.evaluate(()=>checkInput());
    assert.deepEqual(result,{
      cases:[[3,null],[2,'FAST'],[1,'FAST'],[0,null],[0,null],[1,'LATE'],[2,'LATE'],[3,null]],
      queued:2,flash:true,holds:[0,3],keyboard:3
    });
    const pair=[{x:66,y:648,id:1},{x:324,y:648,id:2}];
    for(const [gap,expected] of [[.1,[2,0,0,0]],[.13,[0,0,0,2]]]){
      await p.evaluate(()=>beginHold());
      await touch('touchStart',pair);
      assert.deepEqual(await p.evaluate(()=>grips()),[true,true]);
      await p.evaluate(()=>moveClock(10.3));
      await touch('touchCancel',[]);
      assert.deepEqual(await p.evaluate(()=>grips()),[false,false]);
      await p.evaluate(gap=>moveClock(10.3+gap),gap);
      await touch('touchStart',pair);
      await p.evaluate(()=>moveClock(11));
      await touch('touchEnd',[]);
      assert.deepEqual(await p.evaluate(()=>results()),expected);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS touch limits, queued input, flash, hold recovery and keyboard');
  }finally{await browser.close()}
})();
