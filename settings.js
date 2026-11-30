import {
  SHARED_KEYS,
  DEFAULT_PREFS,
  readFileAsText,
  applyFontToDocument,
  applyThemeToDocument
} from "./shared.mjs";


const el = {
  serviceModeCheckbox: document.getElementById("serviceModeCheckbox"),
  themeSelect: document.getElementById("themeSelect"),
  cssFileInput: document.getElementById("cssFileInput"),
  clearCssBtn: document.getElementById("clearCssBtn"),
  customThemeStyle: document.getElementById("custom-theme-style"),
  fontSelect: document.getElementById("fontSelect"),
  fontFolderInput: document.getElementById("fontFolderInput"),
  clearFontsBtn: document.getElementById("clearFontsBtn"),
  customFontStyle: document.getElementById("custom-font-style"),
  iconSelect: document.getElementById("iconSelect"),
  iconFileInput: document.getElementById("iconFileInput"),
  resetIconBtn: document.getElementById("resetIconBtn"),
  iconPreviewBadge: document.getElementById("iconPreviewBadge"),
  iconPreviewLabel: document.getElementById("iconPreviewLabel"),
  iconThumbnails: document.getElementById("iconThumbnails"),
  toolbarTitleInput: document.getElementById("toolbarTitleInput"),
  saveToolbarTitleBtn: document.getElementById("saveToolbarTitleBtn"),
  contextMenuCheckbox: document.getElementById("contextMenuCheckbox"),
  openAboutBtn: document.getElementById("openAboutBtn"),
  closeAboutBtn: document.getElementById("closeAboutBtn"),
  aboutDialog: document.getElementById("aboutDialog"),
  aboutVersionValue: document.getElementById("aboutVersionValue"),
  settingsVersionBadge: document.getElementById("settingsVersionBadge"),
  aboutGithubLink: document.getElementById("aboutGithubLink")
};

let prefs = { ...DEFAULT_PREFS };
let fontLibrary = [];
let selectedFontId = "";
let iconLibrary = [];
let selectedIconId = "default";

function getManifestDefaultTitle() {
  const manifest = chrome.runtime.getManifest();
  return (
    manifest?.action?.default_title ||
    manifest?.browser_action?.default_title ||
    manifest?.name ||
    "Extension"
  );
}

function formatFontLabel(rawPathOrName) {
  let clean = String(rawPathOrName || "")
    .split("/")
    .pop()
    .split("\\")
    .pop()
    .replace(/\.ttf$/i, "")
    .replace(/_[0-9]+$/, "");

  // Normalize JetBrains Mono naming cleanly
  clean = clean.replace(/^JetBrainsMono(NL)?/i, (_, nl) =>
    nl ? "JetBrains Mono NL" : "JetBrains Mono"
  );

  // Separate known compound style/weight tokens before general camelCase splitting
  const tokens = [
    "ExtraLightItalic",
    "SemiBoldItalic",
    "ExtraBoldItalic",
    "LightItalic",
    "MediumItalic",
    "BlackItalic",
    "ExtraLight",
    "SemiBold",
    "ExtraBold",
    "Regular",
    "Italic",
    "Medium",
    "Light",
    "Bold",
    "Black",
    "Thin"
  ];

  for (const token of tokens) {
    clean = clean.replace(new RegExp(`([a-z0-9])(${token})`, "g"), "$1 $2");
  }

  clean = clean
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[-_]+/g, " — ")
    .replace(/\s+/g, " ")
    .trim();

  return clean || "Custom Font";
}

function createDefaultCupIconSvg() {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("xmlns", svgNS);
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("class", "bi bi-cup-hot-fill");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");

  const path1 = document.createElementNS(svgNS, "path");
  path1.setAttribute("fill-rule", "evenodd");
  path1.setAttribute(
    "d",
    "M.5 6a.5.5 0 0 0-.488.608l1.652 7.434A2.5 2.5 0 0 0 4.104 16h5.792a2.5 2.5 0 0 0 2.44-1.958l.131-.59a3 3 0 0 0 1.3-5.854l.221-.99A.5.5 0 0 0 13.5 6zM13 12.5a2 2 0 0 1-.316-.025l.867-3.898A2.001 2.001 0 0 1 13 12.5"
  );

  const path2 = document.createElementNS(svgNS, "path");
  path2.setAttribute(
    "d",
    "m4.4.8-.003.004-.014.019a4 4 0 0 0-.204.31 2 2 0 0 0-.141.267c-.026.06-.034.092-.037.103v.004a.6.6 0 0 0 .091.248c.075.133.178.272.308.445l.01.012c.118.158.26.347.37.543.112.2.22.455.22.745 0 .188-.065.368-.119.494a3 3 0 0 1-.202.388 5 5 0 0 1-.253.382l-.018.025-.005.008-.002.002A.5.5 0 0 1 3.6 4.2l.003-.004.014-.019a4 4 0 0 0 .204-.31 2 2 0 0 0 .141-.267c.026-.06.034-.092.037-.103a.6.6 0 0 0-.09-.252A4 4 0 0 0 3.6 2.8l-.01-.012a5 5 0 0 1-.37-.543A1.53 1.53 0 0 1 3 1.5c0-.188.065-.368.119-.494.059-.138.134-.274.202-.388a6 6 0 0 1 .253-.382l.025-.035A.5.5 0 0 1 4.4.8m3 0-.003.004-.014.019a4 4 0 0 0-.204.31 2 2 0 0 0-.141.267c-.026.06-.034.092-.037.103v.004a.6.6 0 0 0 .091.248c.075.133.178.272.308.445l.01.012c.118.158.26.347.37.543.112.2.22.455.22.745 0 .188-.065.368-.119.494a3 3 0 0 1-.202.388 5 5 0 0 1-.253.382l-.018.025-.005.008-.002.002A.5.5 0 0 1 6.6 4.2l.003-.004.014-.019a4 4 0 0 0 .204-.31 2 2 0 0 0 .141-.267c.026-.06.034-.092.037-.103a.6.6 0 0 0-.09-.252A4 4 0 0 0 6.6 2.8l-.01-.012a5 5 0 0 1-.37-.543A1.53 1.53 0 0 1 6 1.5c0-.188.065-.368.119-.494.059-.138.134-.274.202-.388a6 6 0 0 1 .253-.382l.025-.035A.5.5 0 0 1 7.4.8m3 0-.003.004-.014.019a4 4 0 0 0-.204.31 2 2 0 0 0-.141.267c-.026.06-.034.092-.037.103v.004a.6.6 0 0 0 .091.248c.075.133.178.272.308.445l.01.012c.118.158.26.347.37.543.112.2.22.455.22.745 0 .188-.065.368-.119.494a3 3 0 0 1-.202.388 5 5 0 0 1-.252.382l-.019.025-.005.008-.002.002A.5.5 0 0 1 9.6 4.2l.003-.004.014-.019a4 4 0 0 0 .204-.31 2 2 0 0 0 .141-.267c.026-.06.034-.092.037-.103a.6.6 0 0 0-.09-.252A4 4 0 0 0 9.6 2.8l-.01-.012a5 5 0 0 1-.37-.543A1.53 1.53 0 0 1 9 1.5c0-.188.065-.368.119-.494.059-.138.134-.274.202-.388a6 6 0 0 1 .253-.382l.025-.035A.5.5 0 0 1 10.4.8"
  );

  svg.append(path1, path2);
  return svg;
}

async function savePrefs() {
  await chrome.storage.local.set({ [SHARED_KEYS.prefs]: prefs });
}

function renderFontDropdown() {
  el.fontSelect.innerHTML = "";
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "Default System Font";
  el.fontSelect.appendChild(defaultOpt);

  for (const font of fontLibrary) {
    const opt = document.createElement("option");
    opt.value = font.id;
    opt.textContent = font.label || formatFontLabel(font.name || font.id);
    el.fontSelect.appendChild(opt);
  }

  el.fontSelect.value = fontLibrary.some((f) => f.id === selectedFontId) ? selectedFontId : "";
}


function renderIconPreviews() {
  if (!el.iconPreviewBadge || !el.iconPreviewLabel || !el.iconThumbnails) return;

  const active = iconLibrary.find((item) => item.id === selectedIconId);
  el.iconPreviewBadge.innerHTML = "";
  el.iconThumbnails.innerHTML = "";

  if (active && active.dataUrl) {
    const img = document.createElement("img");
    img.src = active.dataUrl;
    img.alt = active.name;
    el.iconPreviewBadge.appendChild(img);
    el.iconPreviewLabel.textContent = active.name;
  } else {
    el.iconPreviewBadge.appendChild(createDefaultCupIconSvg());
    el.iconPreviewLabel.textContent = "Default Icon";
  }

  for (const item of iconLibrary) {
    if (!item.dataUrl) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `icon-thumb-btn${item.id === selectedIconId ? " active" : ""}`;
    btn.title = item.name;
    btn.setAttribute("aria-label", `Select icon ${item.name}`);

    const thumbImg = document.createElement("img");
    thumbImg.src = item.dataUrl;
    thumbImg.alt = item.name;
    btn.appendChild(thumbImg);

    btn.addEventListener("click", () => {
      el.iconSelect.value = item.id;
      el.iconSelect.dispatchEvent(new Event("change"));
    });

    el.iconThumbnails.appendChild(btn);
  }
}

function renderIconDropdown() {
  el.iconSelect.innerHTML = "";
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "default";
  defaultOpt.textContent = "Default Icon";
  el.iconSelect.appendChild(defaultOpt);

  for (const item of iconLibrary) {
    const opt = document.createElement("option");
    opt.value = item.id;
    opt.textContent = item.name;
    el.iconSelect.appendChild(opt);
  }

  el.iconSelect.value =
    selectedIconId === "default" || iconLibrary.some((i) => i.id === selectedIconId)
      ? selectedIconId
      : "default";

  renderIconPreviews();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read "${file.name}"`));
    reader.readAsDataURL(file);
  });
}


function bindEvents() {
  el.serviceModeCheckbox.addEventListener("change", async () => {
    prefs.serviceMode = el.serviceModeCheckbox.checked;
    await savePrefs();
  });

  el.themeSelect.addEventListener("change", async () => {
    const stored = await chrome.storage.local.get([SHARED_KEYS.customCss]);
    applyThemeToDocument(el.themeSelect.value, stored[SHARED_KEYS.customCss] || "");
    await savePrefs();
  });

  el.cssFileInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const cssText = await readFileAsText(file);
    await chrome.storage.local.set({ [SHARED_KEYS.customCss]: cssText });
    applyThemeToDocument("custom-css", cssText);
    await savePrefs();
    e.target.value = "";
  });

  el.clearCssBtn.addEventListener("click", async () => {
    await chrome.storage.local.remove([SHARED_KEYS.customCss]);
    const fallbackTheme = prefs.theme === "custom-css" ? "mocha" : prefs.theme;
    applyThemeToDocument(fallbackTheme, "");
    await savePrefs();
  });

  el.fontFolderInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []).filter(
      (f) => f.name.toLowerCase().endsWith(".ttf") || f.type === "font/ttf"
    );
    if (files.length === 0) {
      e.target.value = "";
      return;
    }

    try {
      const added = [];
      for (const file of files) {
        const dataUrl = await readFileAsDataUrl(file);
        const relPath = file.webkitRelativePath || file.name;
        const id = `${relPath}_${file.size}`;
        added.push({
          id,
          label: formatFontLabel(relPath),
          name: file.name,
          dataUrl
        });
      }

      const byId = new Map(fontLibrary.map((f) => [f.id, f]));
      for (const item of added) {
        byId.set(item.id, item);
      }
      fontLibrary = Array.from(byId.values());
      selectedFontId = added[0].id;

      await chrome.storage.local.set({
        [SHARED_KEYS.fontLibrary]: fontLibrary,
        [SHARED_KEYS.selectedFontId]: selectedFontId
      });

      renderFontDropdown();
      applyFontToDocument();
    } catch {
      // Ignored after removing status banner
    } finally {
      e.target.value = "";
    }
  });

  el.fontSelect.addEventListener("change", async () => {
    selectedFontId = el.fontSelect.value;
    await chrome.storage.local.set({ [SHARED_KEYS.selectedFontId]: selectedFontId });
    applyFontToDocument();
  });

  el.clearFontsBtn.addEventListener("click", async () => {
    fontLibrary = [];
    selectedFontId = "";
    await chrome.storage.local.set({
      [SHARED_KEYS.fontLibrary]: [],
      [SHARED_KEYS.selectedFontId]: ""
    });
    renderFontDropdown();
    applyFontToDocument();
  });

  el.iconFileInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      const newItems = [];
      for (const file of files) {
        const dataUrl = await readFileAsDataUrl(file);
        newItems.push({
          id: `icon_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          dataUrl
        });
      }

      const res = await chrome.runtime.sendMessage({
        action: "addIcons",
        items: newItems,
        selectId: newItems[newItems.length - 1].id
      });

      if (res && res.ok) {
        iconLibrary = res.iconLibrary || [];
        selectedIconId = res.selectedIconId || "default";
        renderIconDropdown();
      }
    } catch {
      // Ignored after removing status banner
    } finally {
      e.target.value = "";
    }
  });

  el.iconSelect.addEventListener("change", async () => {
    const nextId = el.iconSelect.value;
    const res = await chrome.runtime.sendMessage({
      action: "selectIcon",
      iconId: nextId
    });
    if (res && res.ok) {
      selectedIconId = res.selectedIconId;
      iconLibrary = res.iconLibrary || iconLibrary;
      renderIconDropdown();
    }
  });

  el.resetIconBtn.addEventListener("click", async () => {
    const res = await chrome.runtime.sendMessage({
      action: "selectIcon",
      iconId: "default"
    });
    if (res && res.ok) {
      selectedIconId = "default";
      renderIconDropdown();
    }
  });

  el.saveToolbarTitleBtn.addEventListener("click", async () => {
    const title = el.toolbarTitleInput.value.trim();
    const res = await chrome.runtime.sendMessage({
      action: "setToolbarTitle",
      title
    });
    if (res && res.ok) {
      el.toolbarTitleInput.value = res.toolbarTitle;
    }
  });

  el.contextMenuCheckbox.addEventListener("change", async () => {
    await chrome.runtime.sendMessage({
      action: "setContextMenu",
      enabled: el.contextMenuCheckbox.checked
    });
  });

  if (el.openAboutBtn && el.aboutDialog) {
    el.openAboutBtn.addEventListener("click", () => {
      el.aboutDialog.showModal();
    });
  }

  if (el.closeAboutBtn && el.aboutDialog) {
    el.closeAboutBtn.addEventListener("click", () => {
      el.aboutDialog.close();
    });
  }

  if (el.aboutDialog) {
    el.aboutDialog.addEventListener("click", (e) => {
      if (e.target === el.aboutDialog) {
        el.aboutDialog.close();
      }
    });
  }
}


async function init() {
  const stored = await chrome.storage.local.get([
    SHARED_KEYS.prefs,
    SHARED_KEYS.customCss,
    SHARED_KEYS.fontLibrary,
    SHARED_KEYS.selectedFontId
  ]);

  prefs = {
    ...DEFAULT_PREFS,
    ...(stored[SHARED_KEYS.prefs] || {})
  };
  fontLibrary = Array.isArray(stored[SHARED_KEYS.fontLibrary])
    ? stored[SHARED_KEYS.fontLibrary].map((font) => ({
        ...font,
        label: formatFontLabel(font.name || font.label || font.id)
      }))
    : [];

  selectedFontId = stored[SHARED_KEYS.selectedFontId] || "";

  el.serviceModeCheckbox.checked = Boolean(prefs.serviceMode);
  applyThemeToDocument(prefs.theme, stored[SHARED_KEYS.customCss] || "");
  renderFontDropdown();
  applyFontToDocument();

  const manifestTitle = getManifestDefaultTitle();
  el.toolbarTitleInput.placeholder = manifestTitle;

  const bgState = await chrome.runtime.sendMessage({ action: "getSettings" });
  if (bgState && bgState.ok) {
    iconLibrary = Array.isArray(bgState.iconLibrary) ? bgState.iconLibrary : [];
    selectedIconId = bgState.selectedIconId || "default";
    el.toolbarTitleInput.value = bgState.toolbarTitle || manifestTitle;
    if (typeof bgState.settings?.contextMenuEnabled === "boolean") {
      el.contextMenuCheckbox.checked = bgState.settings.contextMenuEnabled;
    }
    renderIconDropdown();
  }
  {
      const manifest = chrome.runtime.getManifest();
      const rawVersion = String(manifest?.version || "").trim();
      const formattedVersion = rawVersion
        ? rawVersion.startsWith("v")
          ? rawVersion
          : `v${rawVersion}`
        : "v0.0.0";
    
      if (el.aboutVersionValue) {
        el.aboutVersionValue.textContent = formattedVersion;
      }
      if (el.settingsVersionBadge) {
        el.settingsVersionBadge.textContent = formattedVersion;
      }
    }
    bindEvents();
}

init();
