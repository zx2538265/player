import {videoId} from './chart.mjs';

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

export function loadSong(player,startSeconds){
  player.unMute?.();
  player.setVolume?.(100);
  player.loadVideoById({videoId,startSeconds});
}

// Keep the host clock anchored to successive iframe readings, even across stalls.
export class Clock{
  reset(){this.raw=undefined;this.last=undefined}
  sample(raw,now){
    if(!Number.isFinite(raw))return 'wait';
    if(this.raw===undefined){this.raw=raw;this.last=now;return 'wait'}
    const delta=raw-this.raw,elapsed=(now-this.last)/1000;
    if(delta<-.2||delta>elapsed+.65||elapsed>1.5&&delta>.5)return 'jump';
    if(delta<=0)return elapsed>.32?'stall':'wait';
    this.last=now;this.raw=raw;
    return 'play';
  }
  read(now){
    return this.raw+Math.max(0,Math.min(.085,(now-this.last)/1000));
  }
}

// Loopback preview only. Uses the existing full video, never a separate audio track.
export function localPreview(target,events){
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
  video.src='preview.webm';
  return adapter;
}
