const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'msedge'});
 try{
 const p=await b.newPage({viewport:{width:480,height:900},isMobile:true,hasTouch:true});
 await p.goto('http://127.0.0.1:4179/game/rhythm/rescene/');
 await p.tap('.choices button:nth-child(2)',{timeout:5000});
 await p.waitForSelector('main.active',{timeout:12000});
 const failures=[];
 async function check(name){
   await p.waitForTimeout(500);
   const box=await p.locator('.player').boundingBox(),frame=await p.locator('iframe').boundingBox();
   const main=await p.locator('main').boundingBox();
   assert.ok(box.height<=132.1&&Math.abs(box.width/box.height-1.78)<.01);
   assert.ok(box.width<=236&&box.y>=main.y+main.height-1);
   const video=await p.frameLocator('iframe').locator('video').first().boundingBox({timeout:3000}).catch(()=>null);
   const sizes=[box,frame,video].map(v=>v&&[v.width,v.height,v.x,v.y].map(Math.round));
   console.log(name,JSON.stringify(sizes));
   if(Math.abs(box.width-frame.width)>1||Math.abs(box.height-frame.height)>1||video&&video.width<box.width*.9)failures.push(name);
   if(process.env.CAPTURE_YT)await p.locator('.player').screenshot({path:'video/replay/yt-'+name+'.png'});
 }
 await check('start');
 await p.waitForTimeout(3700);
 await check('playing');

 // Simulate inline dimensions and width limits left over from a smaller embed.
 const frame=p.locator('iframe');
 await frame.evaluate(el=>{el.style.width='200px';el.style.height='112.5px';el.style.minHeight='0'});
 await check('fixed');
 await frame.evaluate(el=>{el.style.width='';el.style.height='';el.style.minHeight='';el.style.maxWidth='200px';el.style.maxHeight='112.5px'});
 await check('limited');
 await frame.evaluate(el=>{el.style.maxWidth='';el.style.maxHeight=''});
 await p.setViewportSize({width:320,height:568});
 await frame.evaluate(el=>{el.width='320';el.height='200'});

 for(const [width,height] of [[320,568],[480,900],[1366,768],[1920,1080]]){
   await p.setViewportSize({width,height});await check('size'+width);
 }
 assert.deepEqual(failures,[]);
 }finally{await b.close()}
})();
