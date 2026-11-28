async function getConfig() {
  const data = await chrome.storage.local.get({
    port: 18765,
    token: "",
  });
  return data;
}

async function reportTab(tab) {
  if (!tab) return;
  const { port, token } = await getConfig();
  if (!token) return;

  const payload = tab.incognito
    ? {
        incognito: true,
        media_playing: false,
      }
    : {
        url: tab.url || "",
        title: tab.title || "",
        incognito: false,
        media_playing: Boolean(tab.audible),
      };

  try {
    await fetch(`http://127.0.0.1:${port}/v1/browser/event`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // DriftGuard desktop daemon may not be running; fail silently.
  }
}

async function reportActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await reportTab(tab);
  } catch {
    // Ignore transient query errors.
  }
}

chrome.tabs.onActivated.addListener(() => {
  void reportActiveTab();
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.url || changeInfo.title || changeInfo.audible !== undefined)) {
    void reportTab(tab);
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== chrome.windows.WINDOW_ID_NONE) {
    void reportActiveTab();
  }
});
