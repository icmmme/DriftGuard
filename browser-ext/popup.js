const portEl = document.getElementById("port");
const tokenEl = document.getElementById("token");
const saveBtn = document.getElementById("save");
const statusEl = document.getElementById("status");

chrome.storage.local.get({ port: 18765, token: "" }).then((cfg) => {
  portEl.value = String(cfg.port);
  tokenEl.value = cfg.token;
});

saveBtn.addEventListener("click", async () => {
  const port = Number(portEl.value) || 18765;
  const token = tokenEl.value.trim();
  await chrome.storage.local.set({ port, token });
  statusEl.textContent = "已保存，将在下次切标签页时生效。";
});
