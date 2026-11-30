const STORAGE_KEYS = {
  settings: "pcsm_settings",
  iconLibrary: "pcsm_icon_library_v1",
  selectedIconId: "pcsm_selected_icon_id_v1",
  toolbarTitle: "pcsm_toolbar_title_v1"
};

const DEFAULT_SETTINGS = {
  contextMenuEnabled: true,
  lastActiveTabUrl: ""
};

const CONTEXT_MENU_ID = "pcsm-open-manager";

let settingsCache = { ...DEFAULT_SETTINGS };

function getManifestDefaultTitle() {
  const manifest = chrome.runtime.getManifest();
  return (
    manifest?.action?.default_title ||
    manifest?.browser_action?.default_title ||
    manifest?.name ||
    "Extension"
  );
}

async function loadSettings() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.settings]);
  settingsCache = {
    ...DEFAULT_SETTINGS,
    ...(data[STORAGE_KEYS.settings] || {})
  };
  return settingsCache;
}

async function saveSettings(partial) {
  settingsCache = {
    ...settingsCache,
    ...partial
  };
  await chrome.storage.local.set({
    [STORAGE_KEYS.settings]: settingsCache
  });
  return settingsCache;
}

function createContextMenu() {
  chrome.contextMenus.remove(CONTEXT_MENU_ID, () => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create(
      {
        id: CONTEXT_MENU_ID,
        title: "Open Storage & Cookie Manager",
        contexts: ["page", "selection"]
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
  });
}

function removeContextMenu() {
  chrome.contextMenus.remove(CONTEXT_MENU_ID, () => {
    void chrome.runtime.lastError;
  });
}

async function renderImageDataToImageData(dataUrl, size) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl || ""));
  if (!match) {
    throw new Error("Invalid icon image data URL");
  }

  const mimeType = match[1] || "application/octet-stream";
  const isBase64 = Boolean(match[2]);
  const rawBody = match[3] || "";

  let bytes;
  if (isBase64) {
    const binary = atob(rawBody);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
  } else {
    const decoded = decodeURIComponent(rawBody);
    bytes = new TextEncoder().encode(decoded);
  }

  const blob = new Blob([bytes], { type: mimeType });
  const bitmap = await createImageBitmap(blob);

  try {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable");
    }
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(bitmap, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size);
  } finally {
    bitmap.close();
  }
}


async function createFallbackIconImageData(size) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.42, 0, Math.PI * 2);
  ctx.fill();

  const iconSize = size * 0.56;
  const offset = (size - iconSize) / 2;
  const scale = iconSize / 16;

  ctx.save();
  ctx.translate(offset, offset);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";

  const cupBody = new Path2D(
    "M.5 6a.5.5 0 0 0-.488.608l1.652 7.434A2.5 2.5 0 0 0 4.104 16h5.792a2.5 2.5 0 0 0 2.44-1.958l.131-.59a3 3 0 0 0 1.3-5.854l.221-.99A.5.5 0 0 0 13.5 6zM13 12.5a2 2 0 0 1-.316-.025l.867-3.898A2.001 2.001 0 0 1 13 12.5"
  );
  const steamPaths = new Path2D(
    "m4.4.8-.003.004-.014.019a4 4 0 0 0-.204.31 2 2 0 0 0-.141.267c-.026.06-.034.092-.037.103v.004a.6.6 0 0 0 .091.248c.075.133.178.272.308.445l.01.012c.118.158.26.347.37.543.112.2.22.455.22.745 0 .188-.065.368-.119.494a3 3 0 0 1-.202.388 5 5 0 0 1-.253.382l-.018.025-.005.008-.002.002A.5.5 0 0 1 3.6 4.2l.003-.004.014-.019a4 4 0 0 0 .204-.31 2 2 0 0 0 .141-.267c.026-.06.034-.092.037-.103a.6.6 0 0 0-.09-.252A4 4 0 0 0 3.6 2.8l-.01-.012a5 5 0 0 1-.37-.543A1.53 1.53 0 0 1 3 1.5c0-.188.065-.368.119-.494.059-.138.134-.274.202-.388a6 6 0 0 1 .253-.382l.025-.035A.5.5 0 0 1 4.4.8m3 0-.003.004-.014.019a4 4 0 0 0-.204.31 2 2 0 0 0-.141.267c-.026.06-.034.092-.037.103v.004a.6.6 0 0 0 .091.248c.075.133.178.272.308.445l.01.012c.118.158.26.347.37.543.112.2.22.455.22.745 0 .188-.065.368-.119.494a3 3 0 0 1-.202.388 5 5 0 0 1-.253.382l-.018.025-.005.008-.002.002A.5.5 0 0 1 6.6 4.2l.003-.004.014-.019a4 4 0 0 0 .204-.31 2 2 0 0 0 .141-.267c.026-.06.034-.092.037-.103a.6.6 0 0 0-.09-.252A4 4 0 0 0 6.6 2.8l-.01-.012a5 5 0 0 1-.37-.543A1.53 1.53 0 0 1 6 1.5c0-.188.065-.368.119-.494.059-.138.134-.274.202-.388a6 6 0 0 1 .253-.382l.025-.035A.5.5 0 0 1 7.4.8m3 0-.003.004-.014.019a4 4 0 0 0-.204.31 2 2 0 0 0-.141.267c-.026.06-.034.092-.037.103v.004a.6.6 0 0 0 .091.248c.075.133.178.272.308.445l.01.012c.118.158.26.347.37.543.112.2.22.455.22.745 0 .188-.065.368-.119.494a3 3 0 0 1-.202.388 5 5 0 0 1-.252.382l-.019.025-.005.008-.002.002A.5.5 0 0 1 9.6 4.2l.003-.004.014-.019a4 4 0 0 0 .204-.31 2 2 0 0 0 .141-.267c.026-.06.034-.092.037-.103a.6.6 0 0 0-.09-.252A4 4 0 0 0 9.6 2.8l-.01-.012a5 5 0 0 1-.37-.543A1.53 1.53 0 0 1 9 1.5c0-.188.065-.368.119-.494.059-.138.134-.274.202-.388a6 6 0 0 1 .253-.382l.025-.035A.5.5 0 0 1 10.4.8"
  );

  ctx.fill(cupBody, "evenodd");
  ctx.fill(steamPaths);
  ctx.restore();

  return ctx.getImageData(0, 0, size, size);
}


async function applyDefaultFallbackIcon() {
  const [icon16, icon32] = await Promise.all([
    createFallbackIconImageData(16),
    createFallbackIconImageData(32)
  ]);
  await chrome.action.setIcon({
    imageData: {
      16: icon16,
      32: icon32
    }
  });
}


async function applyCustomIconFromDataUrl(dataUrl) {
  const [icon16, icon32] = await Promise.all([
    renderImageDataToImageData(dataUrl, 16),
    renderImageDataToImageData(dataUrl, 32)
  ]);
  await chrome.action.setIcon({
    imageData: {
      16: icon16,
      32: icon32
    }
  });
}

async function applyToolbarTitle(title) {
  const fallbackTitle = getManifestDefaultTitle();
  const resolved =
    typeof title === "string" && title.trim() ? title.trim() : fallbackTitle;
  await chrome.action.setTitle({ title: resolved });
  return resolved;
}

async function restoreIconAndTitleState() {
  const stored = await chrome.storage.local.get([
    STORAGE_KEYS.iconLibrary,
    STORAGE_KEYS.selectedIconId,
    STORAGE_KEYS.toolbarTitle
  ]);

  const iconLibrary = Array.isArray(stored[STORAGE_KEYS.iconLibrary]) ? stored[STORAGE_KEYS.iconLibrary] : [];
  let selectedIconId = stored[STORAGE_KEYS.selectedIconId] || "default";

  if (selectedIconId !== "default") {
    const chosen = iconLibrary.find((item) => item.id === selectedIconId);
    if (chosen && chosen.dataUrl) {
      try {
        await applyCustomIconFromDataUrl(chosen.dataUrl);
      } catch {
        selectedIconId = "default";
        await chrome.storage.local.set({ [STORAGE_KEYS.selectedIconId]: "default" });
        await applyDefaultFallbackIcon();
      }
    } else {
      selectedIconId = "default";
      await chrome.storage.local.set({ [STORAGE_KEYS.selectedIconId]: "default" });
      await applyDefaultFallbackIcon();
    }
  } else {
    await applyDefaultFallbackIcon();
  }

  await applyToolbarTitle(stored[STORAGE_KEYS.toolbarTitle] || getManifestDefaultTitle());
}

async function openManagerTab(sourceTab) {
  const current = await loadSettings();
  let targetUrl = current.lastActiveTabUrl || "";

  if (sourceTab && sourceTab.url && /^https?:\/\//i.test(sourceTab.url)) {
    targetUrl = sourceTab.url;
    await saveSettings({ lastActiveTabUrl: targetUrl });
  } else {
    const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const candidate = activeTabs.find((t) => t.url && /^https?:\/\//i.test(t.url));
    if (candidate) {
      targetUrl = candidate.url;
      await saveSettings({ lastActiveTabUrl: targetUrl });
    }
  }

  const managerUrl = new URL(chrome.runtime.getURL("manager.html"));
  if (targetUrl) {
    managerUrl.searchParams.set("site", targetUrl);
  }

  await chrome.tabs.create({ url: managerUrl.toString() });
}

chrome.action.onClicked.addListener((tab) => {
  openManagerTab(tab);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === CONTEXT_MENU_ID) {
    openManagerTab(tab);
  }
});

chrome.runtime.onInstalled.addListener(async (details) => {
  const current = await loadSettings();
  if (details.reason === "install") {
    await saveSettings({ contextMenuEnabled: true });
    await chrome.storage.local.set({
      [STORAGE_KEYS.iconLibrary]: [],
      [STORAGE_KEYS.selectedIconId]: "default",
      [STORAGE_KEYS.toolbarTitle]: getManifestDefaultTitle()
    });
  }
  if (current.contextMenuEnabled) {
    createContextMenu();
  } else {
    removeContextMenu();
  }
  await restoreIconAndTitleState();
});

chrome.runtime.onStartup.addListener(async () => {
  const current = await loadSettings();
  if (current.contextMenuEnabled) {
    createContextMenu();
  } else {
    removeContextMenu();
  }
  await restoreIconAndTitleState();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.action !== "string") {
    return false;
  }

  (async () => {
    try {
      await loadSettings();
      switch (message.action) {
        case "getSettings": {
          const stored = await chrome.storage.local.get([
            STORAGE_KEYS.iconLibrary,
            STORAGE_KEYS.selectedIconId,
            STORAGE_KEYS.toolbarTitle
          ]);
          sendResponse({
            ok: true,
            settings: settingsCache,
            iconLibrary: Array.isArray(stored[STORAGE_KEYS.iconLibrary]) ? stored[STORAGE_KEYS.iconLibrary] : [],
            selectedIconId: stored[STORAGE_KEYS.selectedIconId] || "default",
            toolbarTitle: stored[STORAGE_KEYS.toolbarTitle] || getManifestDefaultTitle()
          });
          break;
        }
        case "addIcons": {
          const stored = await chrome.storage.local.get([STORAGE_KEYS.iconLibrary]);
          const existing = Array.isArray(stored[STORAGE_KEYS.iconLibrary]) ? stored[STORAGE_KEYS.iconLibrary] : [];
          const incoming = Array.isArray(message.items) ? message.items : [];
          const merged = [...existing, ...incoming];
          const nextSelectedId = message.selectId || (incoming[0] ? incoming[0].id : "default");

          await chrome.storage.local.set({
            [STORAGE_KEYS.iconLibrary]: merged,
            [STORAGE_KEYS.selectedIconId]: nextSelectedId
          });

          const selectedObj = merged.find((i) => i.id === nextSelectedId);
          if (selectedObj && selectedObj.dataUrl) {
            await applyCustomIconFromDataUrl(selectedObj.dataUrl);
          }

          sendResponse({
            ok: true,
            iconLibrary: merged,
            selectedIconId: nextSelectedId
          });
          break;
        }
        case "selectIcon": {
          const iconId = message.iconId || "default";
          const stored = await chrome.storage.local.get([STORAGE_KEYS.iconLibrary]);
          const merged = Array.isArray(stored[STORAGE_KEYS.iconLibrary]) ? stored[STORAGE_KEYS.iconLibrary] : [];

          if (iconId === "default") {
            await chrome.storage.local.set({ [STORAGE_KEYS.selectedIconId]: "default" });
            await applyDefaultFallbackIcon();
            sendResponse({ ok: true, iconLibrary: merged, selectedIconId: "default" });
          } else {
            const chosen = merged.find((i) => i.id === iconId);
            if (!chosen) {
              throw new Error("Selected icon not found");
            }
            await applyCustomIconFromDataUrl(chosen.dataUrl);
            await chrome.storage.local.set({ [STORAGE_KEYS.selectedIconId]: iconId });
            sendResponse({ ok: true, iconLibrary: merged, selectedIconId: iconId });
          }
          break;
        }
        case "setToolbarTitle": {
          const appliedTitle = await applyToolbarTitle(message.title);
          await chrome.storage.local.set({ [STORAGE_KEYS.toolbarTitle]: appliedTitle });
          sendResponse({ ok: true, toolbarTitle: appliedTitle });
          break;
        }
        case "setContextMenu": {
          const enabled = Boolean(message.enabled);
          await saveSettings({ contextMenuEnabled: enabled });
          if (enabled) {
            createContextMenu();
          } else {
            removeContextMenu();
          }
          sendResponse({ ok: true, contextMenuEnabled: enabled });
          break;
        }
        case "setLastActiveTabUrl": {
          const url = typeof message.url === "string" ? message.url : "";
          await saveSettings({ lastActiveTabUrl: url });
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: "Unknown action" });
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Background error"
      });
    }
  })();

  return true;
});
