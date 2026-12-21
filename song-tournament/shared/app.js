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
    if (!surface.closest(".pair, .duel-player") || !player.playVideo) return;
    frame.style.pointerEvents = "none";
    frame.tabIndex = -1;
    surface.classList.add("tap-player");
    surface.setAttribute("role", "button");
    surface.setAttribute("aria-label", "播放 " + frame.title);
    surface.tabIndex = 0;
    surface.onclick = () => {
      if (player.getPlayerState() === YT.PlayerState.BUFFERING) return;
      if (player.getPlayerState() === YT.PlayerState.PLAYING) {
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
import { showResult, showPicks } from "./result.js";
import { catalog } from "./catalog.js";
import { draw, matchup, progress } from "./tournament.js";
import { playbackSources, auditionPositions } from "./sources.js";

const stage = document.querySelector("#stage");
const notice = document.querySelector("#notice");

function videoTitle(song, source) {
  return song.title + " " + (source.label ?? (source === song.sources.mv ? "MV" : "正式音源"));
}

function add(parent, tag, text, action) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (action) el.onclick = action;
  parent.append(el);
  return el;
}

const players = new Set();
function pauseOthers(target) {
  for (const other of players) {
    if (other !== target) other.pauseVideo?.();
  }
}
let apiReady;
function connectPlayer(frame, onError, controls) {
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
        onReady: ({target}) => {
          if (!frame.isConnected) return;
          fitPlayer(frame, target);
          controls?.ready(target);
          // A user may have pressed the iframe's play button before API setup.
          if (target.getPlayerState?.() === YT.PlayerState.PLAYING) {
            if (controls?.state(YT.PlayerState.PLAYING) !== false) pauseOthers(target);
          }
        },
        onError: () => { if (frame.isConnected) onError?.(); },
        onAutoplayBlocked: () => { if (frame.isConnected) controls?.blocked?.(); },
        onStateChange({target, data}) {
          if (!frame.isConnected || !players.has(target)) return;
          if (controls?.state(data) === false) return;
          const surface = frame.closest(".tap-player");
          if (surface) {
            const playing = data === YT.PlayerState.PLAYING;
            surface.setAttribute("aria-label", (playing ? "暫停 " : "播放 ") + frame.title);
            surface.classList.toggle("playing", playing);
          }
          if (data === YT.PlayerState.PLAYING ||
              (data === YT.PlayerState.BUFFERING && controls?.desktop)) {
            pauseOthers(target);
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
  let session;
  try { session = window.sessionStorage; } catch { /* private browsing */ }
  const positionKey = "song-tournament:" + config.id + ":audition";
  const playheads = new Map();
  let positions;
  function remember() {
    for (const [player, currentId] of playheads) {
      const id = currentId();
      if (id) positions.save(player, id);
    }
  }
  window.addEventListener("pagehide", remember);
  document.addEventListener("visibilitychange", () => { if (document.hidden) remember(); });

  function update(next) {
    positions?.clear();
    positions = null;
    game = next;
    notice.textContent = store.save(game) ? "" : game ? "此瀏覽器無法儲存進度" : "無法清除瀏覽器中的進度，重新整理後可能會恢復";
    render();
  }

  function requestReset() {
    if (!game) return;
    if (!game.picks.length) return update(null);
    const dialog = add(stage, "dialog");
    dialog.className = "reset-game";
    dialog.setAttribute("aria-labelledby", "reset-title");
    add(dialog, "h3", "確定要清除進度嗎？").id = "reset-title";
    add(dialog, "p", "這局的選擇和結果將會清除，並回到賽制選擇頁。");
    add(dialog, "button", "取消", () => dialog.close()).autofocus = true;
    add(dialog, "button", "清除進度", () => {
      dialog.close();
      update(null);
    }).className = "primary";
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }

  const compact = matchMedia("(max-width: 720px)");
  compact.addEventListener("change", () => {
    if (stage.querySelector(".pair")) {
      remember();
      render();
    }
  });

  function play(panel, song, onError, controls) {
    const [source] = playbackSources(song);
    const box = add(panel, "div");
    box.className = "video-box";
    const player = add(box, "iframe");
    player.title = videoTitle(song, source);
    player.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    const startAt = Math.floor(positions?.get(source.videoId) ?? 0);
    player.src = "https://www.youtube.com/embed/" + source.videoId +
      "?enablejsapi=1&playsinline=1&origin=" + encodeURIComponent(location.origin) +
      (startAt ? "&start=" + startAt : "");
    connectPlayer(player, onError, controls);
    return player;
  }

  function mobilePlayer(pair) {
    const panel = add(stage, "div");
    panel.className = "duel-player";
    const slots = pair.map(id => ({
      id, videoId:playbackSources(tracks.get(id))[0].videoId, phase:"idle"
    }));
    let active = slots.find(slot => slot.videoId === positions.active) ?? slots[0];
    const hint = add(panel, "div");
    hint.className = "playback-hint";
    hint.setAttribute("role", "status");
    const fallback = add(panel, "a", "在 YouTube 開啟 ↗");
    fallback.target = "_blank";
    fallback.rel = "noopener";

    // Keep both iframe documents mounted. Only the visible player may play.
    function redraw() {
      const failed = active.phase === "retry";
      hint.hidden = fallback.hidden = !failed;
      hint.textContent = failed ? "播放未開始，請點影片中的播放鍵或按重試。" : "";
      fallback.href = "https://www.youtube.com/watch?v=" + active.videoId;
      for (const slot of slots) {
        const selected = slot === active;
        slot.box.inert = !selected;
        slot.box.setAttribute("aria-hidden", String(!selected));
        const button = slot.button;
        if (!button) continue;
        const time = Math.floor(positions.get(slot.videoId));
        const clock = Math.floor(time / 60) + ":" + String(time % 60).padStart(2, "0");
        const loading = selected && slot.phase === "loading";
        const playing = selected && slot.phase === "playing";
        let label = time ? "續播 " + clock : "試聽";
        if (playing) label = "暫停";
        if (loading) label = "載入中…";
        if (slot.phase === "retry") label = time ? "重試 " + clock : "重試";
        button.disabled = loading;
        button.textContent = (loading ? "" : playing ? "Ⅱ " : "▶ ") + label;
        button.setAttribute("aria-label", label + " " + tracks.get(slot.id).title);
        button.closest("article").classList.toggle("listening", selected);
      }
    }

    function stopWatching(slot) {
      clearInterval(slot.timer);
      slot.timer = null;
    }
    function retry(slot) {
      stopWatching(slot);
      slot.phase = "retry";
      redraw();
    }
    // PLAYING can alternate with BUFFERING while the clock stays frozen.
    // Only real progress, not another state event, resets the stall counter.
    function watch(slot) {
      if (slot.timer != null) return;
      let last = slot.player?.getCurrentTime() ?? 0;
      let stalled = 0;
      slot.timer = setInterval(() => {
        if (!panel.isConnected || active !== slot) return stopWatching(slot);
        const time = slot.player?.getCurrentTime() ?? 0;
        if (time > last + 0.05) stalled = 0;
        else stalled++;
        last = time;
        if (stalled >= 8) retry(slot);
      }, 1000);
    }

    for (const slot of slots) {
      const frame = play(panel, tracks.get(slot.id), () => {
        if (slot === active) retry(slot);
      }, {
        ready(player) {
          slot.player = player;
          playheads.set(player, () => slot === active && slot.phase === "playing" ? slot.videoId : null);
          if (slot === active && slot.phase === "loading") player.playVideo();
          redraw();
        },
        blocked() {
          if (slot === active && slot.phase === "loading") retry(slot);
        },
        state(value) {
          const player = slot.player;
          if (!player) return false;
          const {PLAYING, BUFFERING, PAUSED, ENDED} = YT.PlayerState;
          if (slot !== active) {
            if (value === PLAYING || value === BUFFERING) player.pauseVideo();
            return false;
          }
          if (value === PLAYING) {
            slot.phase = "playing";
            positions.select(slot.videoId);
            watch(slot);
          } else if (value === BUFFERING) {
            if (slot.phase === "retry") return false;
            if (slot.phase === "playing") positions.save(player, slot.videoId, {buffering:true});
            slot.phase = "loading";
            watch(slot);
          } else if (value === PAUSED || value === ENDED) {
            if (slot.phase === "retry" || (slot.phase === "loading" && value === PAUSED)) return false;
            stopWatching(slot);
            slot.phase = "idle";
            positions.save(player, slot.videoId);
          }
          redraw();
        }
      });
      slot.box = frame.parentElement;
    }

    function toggle(slot) {
      if (slot !== active) {
        const previous = active;
        stopWatching(previous);
        if (previous.phase === "playing") positions.save(previous.player, previous.videoId);
        if (previous.phase !== "retry") previous.phase = "idle";
        previous.player?.pauseVideo();
        active = slot;
        positions.select(slot.videoId);
      } else if (slot.phase === "loading") {
        return;
      } else if (slot.phase === "playing" && slot.player.getPlayerState() === YT.PlayerState.PLAYING) {
        slot.player.pauseVideo();
        return;
      }
      const reload = slot.phase === "retry";
      slot.phase = "loading";
      redraw();
      watch(slot);
      if (!slot.player) return; // onReady will handle the pending request.
      if (reload) slot.player.loadVideoById(slot.videoId, positions.get(slot.videoId));
      else slot.player.playVideo();
    }

    return (card, id) => {
      const slot = slots.find(item => item.id === id);
      slot.button = add(card, "button", "▶ 試聽", () => toggle(slot));
      slot.button.className = "audition";
      redraw();
    };
  }

  let voteLocked = false;
  function card(parent, id, audition) {
    const song = tracks.get(id);
    const panel = add(parent, "article");
    add(panel, "small", song.album);
    add(panel, "h2", song.title);
    if (audition) audition(panel, id);
    else {
      const [{videoId}] = playbackSources(song);
      const media = add(panel, "div");
      media.className = "duel-media";
      let player;
      play(media, song, () => {
        link.textContent = "無法播放？在 YouTube 開啟 ↗";
        link.classList.add("unavailable");
      }, {
        desktop:true,
        ready(target) {
          player = target;
          playheads.set(target, () => videoId);
        },
        state(value) {
          if (value === YT.PlayerState.PLAYING) positions.select(videoId);
          if (player && (value === YT.PlayerState.PAUSED || value === YT.PlayerState.ENDED)) {
            positions.save(player, videoId);
          }
        }
      });
      const link = add(media, "a", "YouTube ↗");
      link.href = "https://www.youtube.com/watch?v=" + videoId;
      link.target = "_blank";
      link.rel = "noopener";
      link.setAttribute("aria-label", "在 YouTube 開啟 " + song.title);
    }
    const match = game;
    add(panel, "button", "選這首", () => {
      if (voteLocked || game !== match || !panel.isConnected) return;
      voteLocked = true;
      setTimeout(() => { voteLocked = false; }, 400);
      update({...game, picks: [...game.picks, id]});
    }).className = "primary";
  }

  function clearPlayers() {
    playheads.clear();
    for (const player of players) {
      players.delete(player);
      try { player.destroy(); } catch { /* render removes the iframe as well */ }
    }
  }

  function showRules() {
    const rules = add(stage, "details");
    rules.className = "game-rules";
    add(rules, "summary", "賽制與輪空說明");
    function explain(title, description) {
      const line = add(rules, "p");
      add(line, "strong", title);
      add(line, "span", description);
    }
    const sizes = config.rounds.map(n => n === "all" ? songs.length : n);
    const partial = sizes.filter(n => n < songs.length);
    if (partial.length) {
      explain("隨機抽歌", "選 " + partial.join(" 首或 ") + " 首時，系統會從全部 " +
        songs.length + " 首中隨機抽出指定數量，每首歌被抽中的機會相同。");
    }
    explain("單淘汰", "每局隨機排出對戰順序。每場選一首晉級，另一首淘汰，直到選出冠軍。");
    for (const count of sizes) {
      const next = 2 ** (Math.ceil(Math.log2(count)) - 1);
      const byes = 2 * next - count;
      if (!byes) continue;
      explain(count + " 首參賽時，誰會輪空？", "首輪隨機抽出 " + byes + " 首直接晉級 " + next +
        " 強，其餘 " + (count - byes) + " 首兩兩對決，決定剩下的 " + (count - next) +
        " 個名額。輪空不算勝場。");
    }
  }

  function showCatalog() {
    const section = add(stage, "section");
    section.className = "song-list";
    const heading = add(section, "h3", "全部歌曲");
    const count = add(heading, "span", songs.length + " 首");
    const search = add(section, "input");
    search.type = "search";
    search.placeholder = "搜尋歌名或專輯";
    search.setAttribute("aria-label", search.placeholder);
    const list = add(section, "ol");
    const empty = add(section, "p", "找不到符合的歌曲，試試其他關鍵字。");
    empty.hidden = true;
    const normalize = value => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
    const keywords = songs.map(song => normalize(song.title + " " + song.album));
    search.oninput = () => {
      const query = normalize(search.value);
      let found = 0;
      keywords.forEach((value,i) => {
        list.children[i].hidden = !value.includes(query);
        if (!list.children[i].hidden) found++;
      });
      count.textContent = (query ? found + " / " : "") + songs.length + " 首";
      empty.hidden = found > 0;
    };
    for (const song of songs) {
      const item = add(list, "li");
      const [{videoId}] = playbackSources(song);
      const link = add(item, "a");
      link.href = "https://www.youtube.com/watch?v=" + videoId;
      link.target = "_blank";
      link.rel = "noopener";
      link.setAttribute("aria-label", song.title + "，在 YouTube 開啟（新分頁）");
      const image = add(link, "img");
      image.alt = "";
      image.loading = "lazy";
      image.src = "https://i.ytimg.com/vi/" + videoId + "/mqdefault.jpg";
      const info = add(link, "div");
      add(info, "strong", song.title);
      if (song.album !== song.title) add(info, "span", song.album);
      add(link, "span", "YouTube ↗");
    }
  }

  function render() {
    clearPlayers();
    stage.replaceChildren();
    if (!game) {
      add(stage, "h2", "哪一首是你的本命曲？");
      add(stage, "p", "選擇參賽歌曲數量，兩兩對決選出你的最愛").className = "size-hint";
      const choices = add(stage, "div");
      choices.className = "size-choices";
      for (const n of config.rounds) {
        const count = n === "all" ? songs.length : n;
        const button = add(choices, "button", (n === "all" ? "全部 " : "") + count + " 首",
          () => update(draw(tracks.keys(), n)));
        add(button, "span", (count - 1) + " 場對決");
        if (n === config.defaultRound) button.className = "primary";
      }
      showRules();
      showCatalog();
      return;
    }
    const {champion, pair, remaining} = matchup(game);
    if (champion) {
      const result = add(stage, "div");
      result.className = "finish";
      showResult(result, game, config, tracks, {
        play,
        back: () => update({...game, picks: game.picks.slice(0, -1)}),
        restart: requestReset
      });
      return;
    } else {
      const round = remaining === 2 ? "決賽" : remaining + " 強";
      add(stage, "p", round + "　·　第 " + (game.picks.length + 1) + " / " + (game.seed.length - 1) + " 場");
      const meter = add(stage, "progress");
      meter.max = game.seed.length - 1;
      meter.value = game.picks.length;
      meter.setAttribute("aria-label", "已完成的對決");
      positions ??= auditionPositions(session, positionKey, JSON.stringify([game.seed,game.picks]));
      const audition = compact.matches ? mobilePlayer(pair) : null;
      const cards = add(stage, "div");
      cards.className = "pair";
      pair.forEach(id => card(cards, id, audition));
    }
    if (game.picks.length) add(stage, "button", "上一步", () =>
      update({...game, picks: game.picks.slice(0, -1)}));
    add(stage, "button", "重選賽制", requestReset);
    showPicks(stage, game, config, tracks);
  }
  render();
}

const id = new URL(".", location.href).pathname.split("/").at(-2);
catalog(id).then(start).catch(error => { stage.textContent = error.message; });
