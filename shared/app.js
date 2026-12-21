import { frameScale } from "./frame-scale.js";
// Some embedded viewports report only a fraction of the CSS box on high-DPI screens.
// Compensate only when YouTube confirms the mismatch on both axes.
function fitPlayer(frame, player) {
  const size = player.getSize?.();
  if (!size?.width || !size.height || !frame.isConnected) return;
  const box = frame.parentElement.getBoundingClientRect();
  const scale = frameScale(box, size);
  if (scale > 1) {
    frame.style.setProperty("--frame-scale", scale);
    // In device emulation the iframe's hit area can diverge from the painted
    // viewport. Handle taps on the visible box only in this case.
    const surface = frame.parentElement;
    if (!surface.closest(".pair") || !player.playVideo) return;
    frame.style.pointerEvents = "none";
    frame.tabIndex = -1;
    surface.classList.add("tap-player");
    surface.setAttribute("role", "button");
    surface.setAttribute("aria-label", "播放 " + frame.title);
    surface.tabIndex = 0;
    surface.onclick = () => {
      if ([YT.PlayerState.PLAYING, YT.PlayerState.BUFFERING].includes(player.getPlayerState())) {
        player.pauseVideo();
      } else {
        player.playVideo();
      }
    };
    surface.onkeydown = event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) surface.click();
      }
    };
  }
}
import { showResult } from "./result.js";
import { catalog } from "./catalog.js";
import { draw, matchup, progress } from "./tournament.js";
import { playbackSources } from "./sources.js";

const stage = document.querySelector("#stage");
const notice = document.querySelector("#notice");
function add(parent, tag, text, action) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (action) el.onclick = action;
  parent.append(el);
  return el;
}

const players = new Set();
let apiReady;
function connectPlayer(frame, onError) {
  if (!apiReady) {
    apiReady = new Promise(resolve => {
      if (window.YT?.Player) return resolve();
      window.onYouTubeIframeAPIReady = resolve;
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      document.head.append(script);
    });
  }
  apiReady.then(() => {
    if (!frame.isConnected) return;
    const player = new YT.Player(frame, {
      events: {
        onReady: ({target}) => fitPlayer(frame, target),
        onError: () => onError?.(),
        onStateChange({target, data}) {
          const surface = frame.closest(".tap-player");
          if (surface) {
            const playing = data === YT.PlayerState.PLAYING;
            surface.setAttribute("aria-label", (playing ? "暫停 " : "播放 ") + frame.title);
            surface.classList.toggle("playing", playing);
          }
          if (data !== YT.PlayerState.PLAYING || !players.has(target)) return;
          for (const other of players) {
            if (other !== target) other.pauseVideo?.();
          }
        }
      }
    });
    players.add(player);
  });
}

function start({config, songs}) {
  document.title = config.name + " 歌曲世界盃";
  document.querySelector("h1").textContent = config.name;
  document.querySelector("#label").textContent = [config.fandom, "SONG TOURNAMENT"].filter(Boolean).join("  /  ");
  const tracks = new Map(songs.map(s => [s.id, s]));
  let storage;
  try { storage = window.localStorage; } catch { /* private browsing */ }
  const store = progress(config, songs, storage);
  let game = store.load();

  function update(next) {
    game = next;
    notice.textContent = store.save(game) ? "" : "此瀏覽器無法儲存進度";
    render();
  }

  function play(panel, song, onError) {
    const [source] = playbackSources(song);
    const box = add(panel, "div");
    box.className = "video-box";
    const player = add(box, "iframe");
    player.title = song.title + (source === song.sources.mv ? " MV" : " 正式音源");
    player.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    player.src = "https://www.youtube.com/embed/" + source.videoId +
      "?enablejsapi=1&playsinline=1&origin=" + encodeURIComponent(location.origin);
    connectPlayer(player, onError);
  }

  function card(parent, id) {
    const song = tracks.get(id);
    const panel = add(parent, "article");
    add(panel, "small", song.album);
    add(panel, "h2", song.title);
    play(panel, song);
    add(panel, "button", "選這首", () =>
      update({...game, picks: [...game.picks, id]})).className = "primary";
  }

  function clearPlayers() {
    for (const player of players) player.destroy();
    players.clear();
  }

  function render() {
    clearPlayers();
    stage.replaceChildren();
    if (!game) {
      add(stage, "h2", "哪一首是你的本命曲？");
      add(stage, "p", songs.length + " 首歌，選一個賽制開始對決");
      for (const n of config.rounds) {
        const button = add(stage, "button", n === "all" ? "全曲挑戰" : n + " 強",
          () => update(draw(tracks.keys(), n)));
        if (n === config.defaultRound) button.className = "primary";
      }
      return;
    }
    const {champion, pair, remaining} = matchup(game);
    if (champion) {
      const result = add(stage, "div");
      result.className = "finish";
      showResult(result, game, config, tracks, {
        play,
        back: () => update({...game, picks: game.picks.slice(0, -1)}),
        restart: () => update(null)
      });
      return;
    } else {
      const round = remaining === 2 ? "決賽" : remaining + " 強";
      add(stage, "p", round + "　·　第 " + (game.picks.length + 1) + " / " + (game.seed.length - 1) + " 場");
      const cards = add(stage, "div");
      cards.className = "pair";
      pair.forEach(id => card(cards, id));
    }
    if (game.picks.length) add(stage, "button", "上一步", () =>
      update({...game, picks: game.picks.slice(0, -1)}));
    add(stage, "button", "重選賽制", () => {
      if (!game.picks.length || confirm("放棄本次進度並重新抽籤？")) update(null);
    });
  }
  render();
}

const id = new URL(".", location.href).pathname.split("/").at(-2);
catalog(id).then(start).catch(error => { stage.textContent = error.message; });
