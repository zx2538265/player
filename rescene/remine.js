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
