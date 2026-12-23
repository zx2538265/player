// Run with node preview.mjs. Serve only this game's public assets on loopback.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
const base='/game/rhythm/rescene/';
const previews=new Map();
for(const file of ['xn12KH78Dx4/source.webm','RX592yMx7P0/source.webm','cLtl2aFq_6M/source.mp4',
  'cL_B5W4gBRU/source.mp4','replay/7DZlkZ4bMpU.mp4','replay/9FlQOv6-Mjc.mp4','replay/ykVJo0wFlQ4.webm']){
  const path=new URL('../../../video/'+file,import.meta.url);
  const id=file.replace('replay/','').slice(0,11);
  if((await stat(path).catch(()=>null))?.isFile())previews.set(id,path);
}
const files=new Map(['index.html','game.mjs','chart.mjs','guides.mjs','youtube.mjs','style.css'].map(f=>[base+f,f]));
files.set(base,'index.html');
for(const f of ['songs.json','pulse-banner.webp'])files.set('/rescene/'+f,'../../../rescene/'+f);
const types={mjs:'text/javascript',html:'text/html',css:'text/css',webp:'image/webp',json:'application/json'};
createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:4179'||req.headers['sec-fetch-site']==='cross-site'){
    res.writeHead(403).end();return;
  }
  if(req.url===base+'previews'){
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify([...previews.keys()]));
    return;
  }
  const path=previews.get(req.url.slice((base+'preview/').length));
  if(req.url.startsWith(base+'preview/')&&path){
    const size=(await stat(path).catch(()=>null))?.size;
    if(!size){res.writeHead(404).end();return}
    const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
    const start=Number(range?.[1]||0),end=Math.min(Number(range?.[2]||size-1),size-1);
    if(start>end){res.writeHead(416).end();return}
    if(range)res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
    res.writeHead(range?206:200,{'Content-Type':path.pathname.endsWith('.mp4')?'video/mp4':'video/webm','Accept-Ranges':'bytes',
      'Cross-Origin-Resource-Policy':'same-origin','Content-Length':end-start+1});
    if(req.method==='HEAD'){res.end();return}
    const stream=createReadStream(path,{start,end});
    res.on('close',()=>stream.destroy());
    stream.on('error',()=>res.destroy()).pipe(res);
    return;
  }
  const file=files.get(req.url.split('?')[0]);
  if(!file){res.writeHead(404).end();return}
  try{
    const data=await readFile(new URL(file,import.meta.url));
    res.writeHead(200,{'Content-Type':types[file.split('.').pop()],'Cache-Control':'no-store'}).end(data);
  }catch{res.writeHead(404).end()}
}).listen(4179,'127.0.0.1',()=>console.log('http://127.0.0.1:4179'+base));
