import { bracket, layout, liveBracket } from "./bracket.js";
import { playbackSources } from "./sources.js";

function cover(song, large) {
  const [{videoId}] = playbackSources(song);
  return new Promise(resolve => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 7000);
    img.crossOrigin = "anonymous";
    img.onload = img.onerror = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth ? img : null);
    };
    img.src = "https://i.ytimg.com/vi/" + videoId + (large ? "/hqdefault.jpg" : "/mqdefault.jpg");
  });
}

export function paint(canvas, tree, tracks, images, config, wide) {
  const {width,height,nodes} = layout(tree.levels,wide);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const style = getComputedStyle(canvas);
  const tone = (name, fallback) => style.getPropertyValue("--chart-"+name).trim() || fallback;
  const pink = tone("pick","#ffa6cd"), ivory = "#fff6ed", gold = tone("win","#ffe19d");
  const panel = tone("node","#211925");
  const gradient = ctx.createRadialGradient(width/2,height/2,0,width/2,height/2,width*.65);
  gradient.addColorStop(0,tone("center","#532640"));
  gradient.addColorStop(.6,tone("mid","#281927"));
  gradient.addColorStop(1,tone("edge","#160e1a"));
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,width,height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  function text(value,x,y,size,color,max,weight=700) {
    ctx.font = size === 94 ? "italic 94px Georgia, serif" : weight + " " + size + "px system-ui, sans-serif";
    ctx.fillStyle = color;
    ctx.fillText(value,x,y,max);
  }
  text(config.name + "    /    SONG TOURNAMENT",width/2,68,38,pink,width*.9);
  if (tree.pair) {
    text("目前晉級圖",width/2,162,76,ivory,width*.86);
    text("已完成 " + tree.completed + " / " + (images.size-1) + " 場對決",width/2,252,36,ivory,width*.86);
    text("金色  對決中      /      亮色  已晉級      /      灰色  止步或待定",width/2,height-57,30,ivory,width*.9);
  } else {
  text(tracks.get(tree.champion).title,width/2,166,94,ivory,width*.86,800);
  text("我的本命曲    ✦    " + images.size + " 首參賽    ·    " + (images.size-1) + " 場對決",width/2,258,32,ivory,width*.86,500);
  text("金色  冠軍路線      /      亮色  我的選擇      /      灰色  止步",width/2,height-57,30,ivory,width*.9,500);
  }

  function color(n) {
    if (!n.id) return "#756575";
    if (n.current || n.id === tree.champion) return gold;
    return n.parent?.id === n.id ? pink : "#756575";
  }
  for (const n of nodes) {
    if (!n.parent) continue;
    ctx.strokeStyle = color(n);
    ctx.lineWidth = n.id === tree.champion ? 12 : n.id && n.id === n.parent.id ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(n.x,n.y);
    ctx.lineTo(n.parent.x,n.parent.y);
    ctx.stroke();
  }
  for (const n of nodes) {
    const {x,y,size:w,id} = n;
    const h = w*.84, top = y-h/2, left = x-w/2;
    if (!id) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(left,top,w,h,w*.075);
      ctx.fillStyle = panel;
      ctx.fill();
      ctx.strokeStyle = "#ffffff65";
      ctx.lineWidth = 3;
      ctx.setLineDash([10,9]);
      ctx.stroke();
      text(n.d ? "?" : "冠軍待定",x,y,n.d ? w*.24 : w*.12,ivory,w*.9);
      ctx.restore();
      continue;
    }
    const image = images.get(id);
    const title = tracks.get(id).title;
    const active = !n.parent?.id || n.parent.id === id || id === tree.champion;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(left,top,w,h,w*.075);
    ctx.fillStyle = !n.d ? gold : panel;
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (image) {
      // The opponent list resizes these same images. Canvas reads source pixels.
      const {naturalWidth, naturalHeight} = image;
      const crop = naturalWidth*9/16;
      ctx.globalAlpha = active ? 1 : .52;
      ctx.drawImage(image,0,(naturalHeight-crop)/2,naturalWidth,crop,left,top,w,w*9/16);
    } else {
      text("♫",x,top+w*.28,w*.26,color(n),w);
    }
    if (n.bye) {
      ctx.fillStyle = panel;
      ctx.fillRect(left,top,w*.4,w*.18);
      text("輪空",left+w*.21,top+w*.095,w*.1,ivory,w*.34);
    }
    ctx.restore();
    ctx.strokeStyle = color(n);
    ctx.lineWidth = active ? 6 : 2;
    ctx.stroke();
    const label = title.replace(/\s+\(.+\)$/, "");
    text(label,x,top+w*.7,w*.124,!n.d ? panel : active ? ivory : "#ddcfd9",w*.92);
    ctx.restore();
  }
}

export async function savePoster(blob, filename, mobile, browser = navigator) {
  if (mobile && browser.share && browser.canShare && typeof File !== "undefined") {
    try {
      const file = new File([blob], filename, {type:"image/png"});
      const data = {files:[file]};
      if (browser.canShare(data)) {
        await browser.share(data);
        return "shared";
      }
    } catch (error) {
      if (error.name === "AbortError") return "cancelled";
      // Embedded browsers can deny file sharing even after canShare succeeds.
    }
  }
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return "download";
}

export function showResult(host, game, config, tracks, {play, back, restart}) {
  const tree = bracket(game);
  const winner = tracks.get(tree.champion);
  host.innerHTML = `
    <header class="victory">
      <div><small>✦　我的冠軍歌曲</small><h2 tabindex="-1"></h2><p></p></div>
      <nav><button>↶ 回到決賽</button><button>再玩一次</button></nav>
    </header>
    <section class="poster">
      <div class="tools">
        <h3>我的晉級圖</h3>
        <div class="formats" role="group" aria-label="圖片方向"><button>橫式</button><button>直式</button></div>
        <button class="primary" disabled>載入封面中…</button>
      </div>
      <button class="chart" aria-label="放大晉級圖"><canvas role="img"></canvas><span>⤢ 放大</span></button>
      <footer><span>冠軍路線</span><span>其他晉級</span><output></output></footer>
      <p class="feedback" role="status"></p>
    </section>
    <aside>
      <div class="listen"><h3>冠軍重播</h3><a target="_blank" rel="noopener">在 YouTube 開啟 ↗</a></div>
      <div class="media"></div>
      <h3 class="path-heading">奪冠路上擊敗的歌曲</h3><ol></ol>
    </aside>
    <details><summary></summary><div class="rounds"></div></details>
    <dialog aria-label="晉級圖預覽">
    </dialog>`;
  const find = selector => host.querySelector(selector);
  const name = id => tracks.get(id).title;
  find("h2").textContent = winner.title;
  find(".victory p").textContent = [winner.album,game.seed.length+" 首參賽",tree.opponents.length+" 場勝利"].join("　·　");
  find("nav button").onclick = back;
  find("nav button:last-child").onclick = () => {
    if (confirm("這次結果將被清除。確定要重新選擇賽制嗎？")) restart();
  };
  find("a").href = "https://www.youtube.com/watch?v="+playbackSources(winner)[0].videoId;
  const media = find(".media");
  play(media,winner,() => {
    if (!media.isConnected) return;
    const link = document.createElement("a");
    link.className = "external-replay";
    link.href = find(".listen a").href;
    link.target = "_blank";
    link.rel = "noopener";
    const image = new Image();
    image.alt = "";
    image.src = "https://i.ytimg.com/vi/"+playbackSources(winner)[0].videoId+"/hqdefault.jpg";
    const label = document.createElement("span");
    label.textContent = "▶　前往 YouTube 播放";
    link.append(image,label);
    media.replaceChildren(link);
  });
  find("summary").textContent = "全部對決紀錄　"+game.picks.length+" 場";
  for (let d=tree.levels.length-1;d>0;d--) {
    const row = tree.levels[d];
    const round = d === 1 ? "決賽" : row.filter(Boolean).length+" 強";
    const section = document.createElement("section");
    const heading = document.createElement("h4");
    heading.textContent = round;
    section.append(heading);
    for (let i=0;i<row.length;i+=2) {
      const id = tree.levels[d-1][i/2].id;
      const opponent = row[i].id === id ? row[i+1]?.id : row[i].id;
      const entry = document.createElement("p");
      entry.innerHTML = "<b></b><span></span>";
      entry.firstChild.textContent = name(id);
      entry.lastChild.textContent = opponent ? "勝過 "+name(opponent) : "輪空";
      section.append(entry);
      if (id !== tree.champion) continue;
      const item = document.createElement("li");
      item.innerHTML = "<span></span><strong></strong>";
      item.firstChild.textContent = round;
      item.lastChild.textContent = opponent ? name(opponent) : "輪空";
      if (opponent) item.dataset.opponent = opponent;
      find("ol").append(item);
    }
    find(".rounds").append(section);
  }
  const canvas = find("canvas");
  canvas.setAttribute("aria-label",winner.title+" 依序擊敗 "+tree.opponents.map(name).join("、"));
  const [wide,tall,save] = host.querySelectorAll(".tools button");
  const images = new Map(game.seed.map(id=>[id,null]));
  const feedback = find(".feedback");
  let landscape, coversReady = false, revision = 0, poster;
  function preparePoster() {
    const current = ++revision;
    const filename = [config.id,tree.champion,landscape ? "wide" : "tall"].join("-")+".png";
    poster = null;
    save.disabled = true;
    save.textContent = "產生圖片中…";
    // Prepare before the tap so the share sheet opens within the user gesture.
    canvas.toBlob(blob => {
      if (!host.isConnected || current !== revision) return;
      if (blob) poster = {blob,filename};
      save.disabled = false;
      save.textContent = blob ? "儲存圖片" : "重新產生圖片";
      feedback.textContent = !blob ? "圖片產生失敗，請再試一次" :
        [...images.values()].includes(null) ? "部分封面未載入，已用音符代替" : "";
    }, "image/png");
  }
  function draw(horizontal) {
    landscape = horizontal;
    wide.setAttribute("aria-pressed",String(horizontal));
    tall.setAttribute("aria-pressed",String(!horizontal));
    paint(canvas,tree,tracks,images,config,horizontal);
    find("output").textContent = "PNG · "+canvas.width+" × "+canvas.height;
    if (coversReady) preparePoster();
  }
  tall.onclick = () => draw(false);
  wide.onclick = () => draw(true);
  draw(true);
  enableZoom(find("dialog"),find(".chart"),canvas);
  Promise.all(game.seed.map(async id => {
    images.set(id,await cover(tracks.get(id),id === tree.champion));
  })).then(() => {
    if (!host.isConnected) return;
    coversReady = true;
    draw(landscape);
    for (const item of host.querySelectorAll("[data-opponent]")) {
      const img = images.get(item.dataset.opponent);
      if (img) {
        img.alt = "";
        item.firstChild.after(img);
      }
    }
  });
  save.onclick = async () => {
    if (!poster) return preparePoster();
    const current = poster;
    const mobile = matchMedia("(max-width: 720px), (pointer: coarse) and (hover: none)").matches;
    save.disabled = true;
    try {
      const result = await savePoster(current.blob, current.filename, mobile);
      if (poster === current && mobile && result === "download") {
        feedback.textContent = "無法開啟分享選單，已改用 PNG 下載。";
      }
    } catch {
      if (poster === current) feedback.textContent = "無法儲存圖片，請再試一次。";
    } finally {
      if (poster === current) save.disabled = false;
    }
  };
  find("h2").focus({preventScroll:true});
  window.scrollTo(0,0);
}

function enableZoom(dialog, chart, canvas, onOpen) {
  const embedded = chart.contains(canvas);
  dialog.innerHTML = `
    <div class="zoom-tools">
      <button data-minus aria-label="縮小">−</button><button data-fit>適合視窗</button>
      <button data-plus aria-label="放大">＋</button><button data-close>關閉 ✕</button>
    </div>
    <div class="viewport" tabindex="0"></div>`;
  const view = dialog.querySelector(".viewport");
  const minus = dialog.querySelector("[data-minus]");
  const plus = dialog.querySelector("[data-plus]");
  let zoom;
  function resize(value) {
    const x = (view.scrollLeft+view.clientWidth/2)/view.scrollWidth;
    const y = (view.scrollTop+view.clientHeight/2)/view.scrollHeight;
    zoom = Math.max(1,Math.min(6,value));
    canvas.style.width = Math.min(view.clientWidth,view.clientHeight*canvas.width/canvas.height)*zoom+"px";
    view.scrollLeft = x*view.scrollWidth-view.clientWidth/2;
    view.scrollTop = y*view.scrollHeight-view.clientHeight/2;
    minus.disabled = zoom === 1;
    plus.disabled = zoom === 6;
  }
  chart.onclick = () => {
    dialog.showModal();
    view.append(canvas);
    onOpen?.();
    resize(1);
    view.focus();
  };
  plus.onclick = () => resize(zoom+1);
  minus.onclick = () => resize(zoom-1);
  dialog.querySelector("[data-fit]").onclick = () => resize(1);
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.onclose = () => {
    canvas.style.removeProperty("width");
    if (embedded) chart.prepend(canvas);
    else canvas.remove();
    chart.focus({preventScroll:true});
  };
}

export function showPicks(host, game, config, tracks) {
  const tree = liveBracket(game);
  const block = document.createElement("section");
  block.className = "picks";
  block.innerHTML = `
    <header><h2>我的選擇</h2><select aria-label="查看輪次"></select><span></span></header>
    <div class="slots"></div>
    <p role="status" hidden></p>
    <button class="open-tree" aria-haspopup="dialog">查看目前晉級圖　↗</button>
    <dialog aria-label="目前晉級圖">
    </dialog>`;
  host.append(block);
  const select = block.querySelector("select");
  const slots = block.querySelector(".slots");
  const info = block.querySelector("p");
  const name = id => tracks.get(id).title;
  for (const {count} of tree.rounds) select.add(new Option(count === 2 ? "決賽" : count+" 強"));
  select.selectedIndex = tree.rounds.length-1;
  function display() {
    const {slots:entries} = tree.rounds[select.selectedIndex];
    const total = entries.filter(slot => slot.id).length;
    block.querySelector("header span").textContent = "已晉級 "+total+" / "+entries.length;
    slots.replaceChildren();
    info.hidden = true;
    for (const {id,bye,opponent,current} of entries) {
      if (!id) {
        const empty = document.createElement("div");
        empty.className = current ? "pending current" : "pending";
        empty.textContent = current ? "對決中" : "?";
        slots.append(empty);
        continue;
      }
      const button = document.createElement("button");
      const detail = name(id)+(bye ? " 首輪輪空，直接晉級" : " 勝過 "+name(opponent));
      button.setAttribute("aria-label",detail);
      button.title = detail;
      button.className = "pick";
      if (!bye && slots.children.length === total-1) button.classList.add("latest");
      const img = new Image();
      img.alt = "";
      img.src = "https://i.ytimg.com/vi/"+playbackSources(tracks.get(id))[0].videoId+"/mqdefault.jpg";
      const title = document.createElement("span");
      title.textContent = name(id);
      button.append(img,title);
      if (bye) {
        const badge = document.createElement("b");
        badge.textContent = "輪空";
        button.append(badge);
      }
      button.onclick = () => {
        info.textContent = detail;
        info.hidden = false;
      };
      slots.append(button);
    }
  }
  select.onchange = display;
  display();

  const open = block.querySelector(".open-tree");
  const dialog = block.querySelector("dialog");
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label",tree.pair.map(name).join(" 對決 "));
  const images = new Map(game.seed.map(id=>[id,null]));
  let loaded = false;
  enableZoom(dialog, open, canvas, () => {
    const draw = () => paint(canvas,tree,tracks,images,config,matchMedia("(orientation: landscape)").matches);
    draw();
    if (loaded) return;
    loaded = true;
    Promise.all(game.seed.map(async id => images.set(id,await cover(tracks.get(id),false))))
      .then(() => { if (dialog.open) draw(); });
  });
}
