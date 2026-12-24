let loading;
function api(){
  if(window.YT?.Player)return Promise.resolve();
  if(!loading)loading=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const timeout=setTimeout(()=>reject(Error('YouTube 連線逾時，請檢查網路後重試')),15000);
    window.onYouTubeIframeAPIReady=()=>{clearTimeout(timeout);resolve()};
    script.onerror=()=>{clearTimeout(timeout);reject(Error('無法連線至 YouTube'))};
    script.src='https://www.youtube.com/iframe_api';
    document.head.append(script);
  }).catch(error=>{loading=null;throw error});
  return loading;
}
export async function createPlayer(target,events){
  await api();
  if(!target.isConnected)return;
  return new YT.Player(target,{
    width:'100%',height:'100%',host:'https://www.youtube-nocookie.com',
    playerVars:{playsinline:1,controls:0,origin:location.origin,rel:0,disablekb:1,fs:0},
    events
  });
}

export function loadSong(player,videoId,startSeconds){
  player.unMute?.();
  player.setVolume?.(100);
  player.loadVideoById({videoId,startSeconds});
}

// Use the least delayed iframe reading in a rolling 2.5 second window.
export class Clock{
  constructor(){this.reset()}
  reset(resumeAt){
    this.raw=this.last=this.pending=undefined;
    this.resumeAt=resumeAt;
    this.samples=[];
  }
  sample(raw,now){
    if(!Number.isFinite(raw))return 'wait';
    const first=this.raw===undefined;
    const elapsed=first?0:(now-this.last)/1000;
    const delta=raw-(this.raw??this.resumeAt??raw);
    // A stall may advance less than wall time. Check excess progress or rewind.
    const direction=delta < -2 ? -1 : delta>elapsed+2 ? 1 : 0;
    if(direction){
      if(this.pending?.direction!==direction)this.pending={direction,since:now};
      if(now-this.pending.since<250)return 'verify';
    }
    this.pending=undefined;
    if(!first&&delta===0)return elapsed>1.2?'stall':'wait';
    if(first||elapsed>1.2||Math.abs(delta-elapsed)>.5)this.samples.length=0;
    this.raw=raw;
    this.last=now;
    this.samples.push({at:now,offset:raw-now/1000});
    return direction?'seek':first?'wait':'play';
  }
  read(now){
    while(this.samples.length>1&&now-this.samples[0].at>=2500)this.samples.shift();
    let offset=-Infinity;
    for(const sample of this.samples)offset=Math.max(offset,sample.offset);
    return offset+Math.min(now,this.last+1200)/1000;
  }
}

// Loopback preview only. Uses the existing full video, never a separate audio track.
export function localPreview(target,events,videoId){
  const video=document.createElement('video');
  video.id='yt';video.playsInline=true;video.controls=true;
  target.replaceWith(video);
  let status=-1;
  function change(data){status=data;events.onStateChange({data,target:adapter})}
  const adapter={
    getPlayerState:()=>status,
    getCurrentTime:()=>video.currentTime,
    loadVideoById({startSeconds}){
      video.currentTime=startSeconds;
      adapter.playVideo();
    },
    playVideo:()=>video.play().catch(()=>events.onAutoplayBlocked()),
    pauseVideo:()=>video.pause(),
    destroy(){video.pause();video.removeAttribute('src');video.load()}
  };
  video.onloadedmetadata=()=>events.onReady({target:adapter});
  video.onplaying=()=>change(1);
  video.onpause=()=>change(2);
  video.onwaiting=()=>change(3);
  video.onended=()=>change(0);
  video.onratechange=()=>events.onPlaybackRateChange({data:video.playbackRate});
  video.onerror=()=>events.onError({data:video.error?.code});
  video.src='preview/'+videoId;
  return adapter;
}
