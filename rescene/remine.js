// A cached entry page can still point at a complete older set of assets.
// Check once on arrival, never during an active session or after a reload.
(async () => {
  const src = document.currentScript?.src;
  if (!src) return;
  const current = new URL(src).searchParams.get("v");
  if (!current || performance.getEntriesByType("navigation")[0]?.type !== "navigate") return;
  try {
    const manifest = new URL("version.json", src);
    manifest.searchParams.set("check", Date.now());
    const response = await fetch(manifest, {cache:"no-store"});
    if (!response.ok) return;
    const {version} = await response.json();
    if (!/^[a-f0-9]{16}$/.test(version) || version === current) return;
    if (performance.now() < 5000 && !navigator.userActivation?.hasBeenActive &&
        !document.hidden && document.activeElement?.tagName !== "IFRAME") {
      location.reload();
    }
  } catch { /* Keep the current page usable even if the version check fails. */ }
})();

// Share the public entry point, without a local preview URL or personal state.
(() => {
  const trigger = document.querySelector("#invite");
  const url = document.querySelector('link[rel="canonical"]').href;
  const dialog = document.createElement("dialog");
  dialog.id = "invite-dialog";
  dialog.setAttribute("aria-labelledby", "invite-title");
  dialog.innerHTML = `
    <h2 id="invite-title"></h2>
    <p></p>
    <input type="text" readonly aria-label="分享網址">
    <p role="status"></p>
    <button data-copy>複製連結</button>
    <button data-close>關閉</button>`;
  document.body.append(dialog);
  dialog.querySelector("h2").textContent = trigger.dataset.title;
  dialog.querySelector("p").textContent = trigger.dataset.description;
  const input = dialog.querySelector("input");
  const status = dialog.querySelector('[role="status"]');
  input.value = url;
  trigger.onclick = () => {
    status.textContent = "";
    dialog.showModal();
  };
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-copy]").onclick = async () => {
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = "已複製連結";
    } catch {
      input.focus();
      input.select();
      status.textContent = "已選取網址，請手動複製";
    }
  };
})();
