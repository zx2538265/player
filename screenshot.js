// Only read frames from this instance of the player.
(() => {
  const devices = navigator.mediaDevices;
  if (!devices?.getDisplayMedia || !devices.setCaptureHandleConfig || window.top !== window || location.origin === "null" ||
      !matchMedia("(any-pointer: fine)").matches || navigator.userAgentData?.mobile) return;
  const handle = crypto.randomUUID();
  devices.setCaptureHandleConfig({handle, permittedOrigins: [location.origin]});

  const byId = id => document.getElementById(id);
  const take = byId("takeShotBtn");
  const stop = byId("stopCaptureBtn");
  const dialog = byId("shotDialog");
  const preview = byId("shotPreview");
  const actions = byId("shotActions");
  const captions = byId("shotCaptions");
  const status = byId("shotStatus");
  const guide = playerSurfaceEl.querySelector(".video-content-guide");
  const frame = document.createElement("canvas");
  const overlay = document.createElement("canvas");
  const video = document.createElement("video");
  video.muted = true;
  const preference = "player.shotCaptions";
  let track;
  let filename;
  let include = true;
  try { include = localStorage.getItem(preference) !== "false"; } catch {}
  take.hidden = false;

  function endCapture() {
    track?.stop();
    video.srcObject = null;
    track = null;
    stop.hidden = true;
    if (dialog.open && !preview.hidden) status.textContent = "已停止分頁擷取";
  }
  stop.onclick = endCapture;
  window.addEventListener("pagehide", endCapture);
  byId("closeShot").onclick = () => dialog.close();
  dialog.onclose = () => {
    for (const canvas of [frame, overlay, preview]) canvas.width = canvas.height = 0;
    preview.hidden = actions.hidden = true;
    byId("shotTime").textContent = "";
  };

  async function startCapture() {
    const stream = await devices.getDisplayMedia({
      video: { displaySurface: "browser" }, audio: false,
      preferCurrentTab: true, selfBrowserSurface: "include",
      surfaceSwitching: "exclude", monitorTypeSurfaces: "exclude"
    });
    track = stream.getVideoTracks()[0];
    track.onended = () => {
      if (track === stream.getVideoTracks()[0]) endCapture();
    };
    if (track.getSettings().displaySurface !== "browser") throw new Error("請選擇這個播放器所在的分頁");
    if (track.getCaptureHandle?.()?.handle !== handle) {
      throw new Error("請重新按截圖，並選擇這個播放器所在的分頁");
    }
    track.oncapturehandlechange = endCapture;
    stop.hidden = false;
    video.srcObject = new MediaStream([track]);
  }

  // Paused tabs may produce only a few frames per second. Wait for a frame
  // captured after the overlays were hidden, even if an old frame was queued.
  function waitForCleanFrame(after) {
    return new Promise(resolve => {
      function check(now, metadata) {
        if (!video.srcObject) return;
        const fresh = (metadata.captureTime ?? now - 100) >= after;
        const fits = Math.abs(video.videoWidth / video.videoHeight - innerWidth / innerHeight) < 0.03;
        if (fresh && fits) resolve();
        else video.requestVideoFrameCallback(check);
      }
      video.requestVideoFrameCallback(check);
    });
  }

  // Measure the browser's actual line breaks, including wrapped CJK text.
  function drawCaption(ctx, el, bounds) {
    if (!el.textContent.trim()) return false;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    ctx.fillStyle = style.backgroundColor;
    ctx.beginPath();
    ctx.roundRect(box.left - bounds.left, box.top - bounds.top, box.width, box.height,
      parseFloat(style.borderTopLeftRadius));
    ctx.fill();
    ctx.fillStyle = style.color;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const range = document.createRange();
    const lines = new Map();
    let offset = 0;
    for (const char of el.textContent) {
      range.setStart(el.firstChild, offset);
      offset += char.length;
      range.setEnd(el.firstChild, offset);
      if (char === "\n") continue;
      const rect = range.getBoundingClientRect();
      const lineHeight = parseFloat(style.lineHeight);
      const start = box.top + parseFloat(style.paddingTop);
      const row = Math.floor(((rect.top + rect.bottom) / 2 - start) / lineHeight);
      const y = start + (row + 0.5) * lineHeight - bounds.top;
      lines.set(y, (lines.get(y) || "") + char);
    }
    ctx.save();
    ctx.shadowColor = "black";
    for (const [y, line] of lines) {
      for (const blur of [12, 8, 4, 2]) {
        ctx.shadowBlur = blur * ctx.getTransform().a;
        ctx.fillText(line, (box.left + box.right) / 2 - bounds.left, y, box.width);
      }
    }
    ctx.restore();
    return true;
  }

  function render() {
    const ctx = preview.getContext("2d");
    ctx.drawImage(frame, 0, 0);
    if (captions.checked) ctx.drawImage(overlay, 0, 0);
    status.textContent = track ? "分頁擷取中，可按播放器右側的「停止」結束" : "已停止分頁擷取";
  }
  captions.onchange = () => {
    include = captions.checked;
    try { localStorage.setItem(preference, String(include)); } catch {}
    render();
  };

  function freeze(video, id) {
    const bounds = guide.getBoundingClientRect();
    if (track?.getCaptureHandle()?.handle !== handle || id !== player.getVideoData().video_id || !subtitleLoadingEl.hidden ||
        bounds.left < -1 || bounds.top < -1 || bounds.right > innerWidth + 1 ||
        bounds.bottom > innerHeight + 1 || !video.videoWidth) {
      throw new Error("請將完整影片移至畫面內，或放大後再試");
    }
    const sx = video.videoWidth / innerWidth;
    const sy = video.videoHeight / innerHeight;
    const y = Math.ceil(Math.max(bounds.top, playerWrapEl.getBoundingClientRect().top + 2) * sy);
    const height = Math.floor(bounds.bottom * sy) - y;
    const width = Math.min(Math.round(height * bounds.width / bounds.height), Math.floor(bounds.width * sx));
    const x = Math.round((bounds.left + bounds.right) * sx / 2 - width / 2);
    for (const canvas of [frame, overlay, preview]) {
      canvas.width = width;
      canvas.height = height;
    }
    frame.getContext("2d").drawImage(video, -x, -y);
    const time = Math.floor(player.getCurrentTime());
    const stamp = [Math.floor(time / 3600), Math.floor(time / 60) % 60, time % 60]
      .map(n => String(n).padStart(2, "0"));
    filename = id + "_" + stamp.join("-") + ".png";
    byId("shotTime").textContent = stamp.join(":");
    syncSubtitle();
    const ctx = overlay.getContext("2d");
    ctx.scale(frame.width / bounds.width, frame.height / bounds.height);
    const top = drawCaption(ctx, subtitleTopEl, bounds);
    const bottom = drawCaption(ctx, subtitleEl, bounds);
    captions.disabled = !top && !bottom;
    captions.checked = !captions.disabled && include;
    render();
    preview.hidden = actions.hidden = false;
    dialog.showModal();
  }

  take.onclick = async () => {
    const id = player?.getVideoData?.()?.video_id;
    if (!id || !videoCover.hidden || !subtitleLoadingEl.hidden || ![1, 2].includes(player.getPlayerState())) {
      status.textContent = "請先播放影片，再按截圖";
      dialog.showModal();
      return;
    }
    take.disabled = true;
    let timer;
    try {
      if (!track) await startCapture();
      const ready = async () => {
        await video.play();
        await new Promise(resolve => requestAnimationFrame(resolve));
        playerWrapEl.classList.add("taking-shot");
        await new Promise(resolve => requestAnimationFrame(resolve));
        await waitForCleanFrame(performance.now());
      };
      await Promise.race([ready(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("擷取逾時，請重新選擇目前分頁")), 5000);
      })]);
      freeze(video, id);
    } catch (error) {
      endCapture();
      if (error.name !== "NotAllowedError" && error.name !== "AbortError") {
        status.textContent = error.name === "Error" ? error.message : "無法截圖，請重新選擇目前分頁";
        dialog.showModal();
      }
    } finally {
      clearTimeout(timer);
      playerWrapEl.classList.remove("taking-shot");
      take.disabled = false;
    }
  };

  function png() {
    return new Promise((resolve, reject) => preview.toBlob(blob => blob ? resolve(blob) : reject(), "image/png"));
  }
  byId("copyShot").onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]);
      status.textContent = "已複製圖片";
    } catch {
      status.textContent = "無法複製，請允許剪貼簿存取或改用下載圖片";
    }
  };
  byId("saveShot").onclick = async () => {
    try {
      const link = document.createElement("a");
      link.download = filename;
      link.href = URL.createObjectURL(await png());
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      status.textContent = "圖片產生失敗，請重新截圖";
    }
  };
})();
