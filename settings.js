import {
  SHARED_KEYS,
  DEFAULT_PREFS,
  readFileAsText,
  readFileAsDataUrl,
  applyFontToDocument,
  applyThemeToDocument,
  enableSheetDrag
} from "./shared.mjs";


const $ = (id) => document.getElementById(id);

const el = {
  serviceModeCheckbox: $("serviceModeCheckbox"),
  themeSelect: $("themeSelect"),
  cssFileInput: $("cssFileInput"),
  clearCssBtn: $("clearCssBtn"),
  customThemeStyle: $("custom-theme-style"),
  fontSelect: $("fontSelect"),
  fontFolderInput: $("fontFolderInput"),
  fontUploadProgressRow: $("fontUploadProgressRow"),
  fontUploadProgress: $("fontUploadProgress"),
  fontUploadProgressText: $("fontUploadProgressText"),
  customFontStyle: $("custom-font-style"),
  iconSelect: $("iconSelect"),
  iconFileInput: $("iconFileInput"),
  iconUploadProgressRow: $("iconUploadProgressRow"),
  iconUploadProgress: $("iconUploadProgress"),
  iconUploadProgressText: $("iconUploadProgressText"),
  iconPreviewBadge: $("iconPreviewBadge"),
  iconPreviewLabel: $("iconPreviewLabel"),
  iconThumbnails: $("iconThumbnails"),
  toolbarTitleInput: $("toolbarTitleInput"),
  saveToolbarTitleBtn: $("saveToolbarTitleBtn"),
  contextMenuCheckbox: $("contextMenuCheckbox"),
  openDeleteDataBtn: $("openDeleteDataBtn"),
  closeDeleteDataBtn: $("closeDeleteDataBtn"),
  deleteDataDialog: $("deleteDataDialog"),
  deleteIconsCheckbox: $("deleteIconsCheckbox"),
  deleteFontsCheckbox: $("deleteFontsCheckbox"),
  deleteThemesCheckbox: $("deleteThemesCheckbox"),
  deleteAllDataCheckbox: $("deleteAllDataCheckbox"),
  deleteDataBtn: $("deleteDataBtn"),
  deleteDataStatus: $("deleteDataStatus"),
  openAboutBtn: $("openAboutBtn"),
  closeAboutBtn: $("closeAboutBtn"),
  aboutDialog: $("aboutDialog"),
  aboutVersionValue: $("aboutVersionValue"),
  settingsVersionBadge: $("settingsVersionBadge")
};

let prefs = { ...DEFAULT_PREFS };
let customCssText = "";
let fontLibrary = [];
let selectedFontId = "";
let iconLibrary = [];
let selectedIconId = "default";

const FONT_STYLE_TOKENS = [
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
const FONT_TOKEN_REGEX = new RegExp(`([a-z0-9])(${FONT_STYLE_TOKENS.join("|")})`, "g");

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
    .split(/[\\/]/)
    .pop()
    .replace(/\.ttf$/i, "")
    .replace(/_[0-9]+$/, "")
    .replace(/^JetBrainsMono(NL)?/i, (_, nl) =>
      nl ? "JetBrains Mono NL" : "JetBrains Mono"
    )
    .replace(FONT_TOKEN_REGEX, "$1 $2")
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

function updateUploadProgress(rowEl, barEl, textEl, completed, total) {
  if (!rowEl || !barEl || !textEl) return;
  rowEl.hidden = false;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  barEl.value = pct;
  textEl.textContent = `${completed} / ${total} (${pct}%)`;
}

function hideUploadProgressLater(rowEl, delayMs = 800) {
  if (!rowEl) return;
  setTimeout(() => {
    rowEl.hidden = true;
  }, delayMs);
}

async function savePrefs() {
  await chrome.storage.local.set({ [SHARED_KEYS.prefs]: prefs });
}

async function applyAndSaveTheme(themeName, cssText = customCssText) {
  customCssText = cssText;
  prefs.theme = applyThemeToDocument(
    themeName,
    customCssText,
    el.customThemeStyle,
    el.themeSelect
  );
  await savePrefs();

  if (selectedIconId === "default") {
    await chrome.runtime.sendMessage({ action: "selectIcon", iconId: "default" });
  }
}

function renderFontDropdown() {
  const frag = document.createDocumentFragment();
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "";
  defaultOpt.textContent = "Default System Font";
  frag.appendChild(defaultOpt);

  for (const font of fontLibrary) {
    const opt = document.createElement("option");
    opt.value = font.id;
    opt.textContent = font.label || formatFontLabel(font.name || font.id);
    frag.appendChild(opt);
  }

  el.fontSelect.replaceChildren(frag);
  el.fontSelect.value = fontLibrary.some((f) => f.id === selectedFontId) ? selectedFontId : "";
}

function renderIconPreviews() {
  if (!el.iconPreviewBadge || !el.iconPreviewLabel || !el.iconThumbnails) return;

  const active = iconLibrary.find((item) => item.id === selectedIconId);
  if (active?.dataUrl) {
    const img = document.createElement("img");
    img.src = active.dataUrl;
    img.alt = active.name;
    el.iconPreviewBadge.classList.remove("is-default");
    el.iconPreviewBadge.replaceChildren(img);
    el.iconPreviewLabel.textContent = active.name;
  } else {
    el.iconPreviewBadge.classList.add("is-default");
    el.iconPreviewBadge.replaceChildren(createDefaultCupIconSvg());
    el.iconPreviewLabel.textContent = "Default Icon";
  }

  const frag = document.createDocumentFragment();

  for (const item of iconLibrary) {
    if (!item.dataUrl) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.iconId = item.id;
    btn.className = `icon-thumb-btn${item.id === selectedIconId ? " active" : ""}`;
    btn.title = item.name;
    btn.setAttribute("aria-label", `Select icon ${item.name}`);

    const thumbImg = document.createElement("img");
    thumbImg.src = item.dataUrl;
    thumbImg.alt = item.name;
    btn.appendChild(thumbImg);
    frag.appendChild(btn);
  }

  const defaultBtn = document.createElement("button");
  defaultBtn.type = "button";
  defaultBtn.dataset.iconId = "default";
  defaultBtn.className = `icon-thumb-btn${selectedIconId === "default" ? " active" : ""}`;
  defaultBtn.title = "Default Icon";
  defaultBtn.setAttribute("aria-label", "Select Default Icon");
  defaultBtn.appendChild(createDefaultCupIconSvg());
  frag.appendChild(defaultBtn);

  el.iconThumbnails.replaceChildren(frag);
}

function renderIconDropdown() {
  const frag = document.createDocumentFragment();

  for (const item of iconLibrary) {
    const opt = document.createElement("option");
    opt.value = item.id;
    opt.textContent = item.name;
    frag.appendChild(opt);
  }

  const defaultOpt = document.createElement("option");
  defaultOpt.value = "default";
  defaultOpt.textContent = "Default Icon";
  frag.appendChild(defaultOpt);

  el.iconSelect.replaceChildren(frag);
  el.iconSelect.value =
    selectedIconId === "default" || iconLibrary.some((i) => i.id === selectedIconId)
      ? selectedIconId
      : "default";

  renderIconPreviews();
}

function syncDeleteDataControls() {
  const allChecked = el.deleteAllDataCheckbox.checked;
  const subBoxes = [
    el.deleteIconsCheckbox,
    el.deleteFontsCheckbox,
    el.deleteThemesCheckbox
  ];

  for (const box of subBoxes) {
    if (allChecked) {
      box.checked = true;
    }
    box.disabled = allChecked;
  }

  el.deleteDataBtn.disabled = !(allChecked || subBoxes.some((b) => b.checked));
}

function resetDeleteDataCheckboxes() {
  el.deleteAllDataCheckbox.checked = false;
  el.deleteIconsCheckbox.checked = false;
  el.deleteFontsCheckbox.checked = false;
  el.deleteThemesCheckbox.checked = false;
  syncDeleteDataControls();
}

async function clearSavedFonts() {
  fontLibrary = [];
  selectedFontId = "";
  await chrome.storage.local.set({
    [SHARED_KEYS.fontLibrary]: [],
    [SHARED_KEYS.selectedFontId]: ""
  });
  renderFontDropdown();
  applyFontToDocument(fontLibrary, selectedFontId, el.customFontStyle);
}

async function handleDeleteSelectedData() {
  const clearAll = el.deleteAllDataCheckbox.checked;
  const clearIcons = clearAll || el.deleteIconsCheckbox.checked;
  const clearFonts = clearAll || el.deleteFontsCheckbox.checked;
  const clearThemes = clearAll || el.deleteThemesCheckbox.checked;

  if (!clearAll && !clearIcons && !clearFonts && !clearThemes) {
    return;
  }

  const clearedLabels = [];

  if (clearAll) {
    await chrome.storage.local.remove([
      SHARED_KEYS.prefs,
      SHARED_KEYS.locks,
      SHARED_KEYS.customCss,
      SHARED_KEYS.fontLibrary,
      SHARED_KEYS.selectedFontId
    ]);

    prefs = { ...DEFAULT_PREFS };
    customCssText = "";
    fontLibrary = [];
    selectedFontId = "";

    el.serviceModeCheckbox.checked = Boolean(prefs.serviceMode);
    applyThemeToDocument(prefs.theme, "", el.customThemeStyle, el.themeSelect);
    renderFontDropdown();
    applyFontToDocument(fontLibrary, selectedFontId, el.customFontStyle);

    const res = await chrome.runtime.sendMessage({ action: "clearData", all: true });
    if (res?.ok) {
      iconLibrary = [];
      selectedIconId = "default";
      el.toolbarTitleInput.value = res.toolbarTitle || getManifestDefaultTitle();
      el.contextMenuCheckbox.checked = Boolean(res.contextMenuEnabled);
      renderIconDropdown();
    }
    clearedLabels.push("All saved data");
  } else {
    if (clearIcons) {
      const res = await chrome.runtime.sendMessage({ action: "clearData", icons: true });
      if (res?.ok) {
        iconLibrary = [];
        selectedIconId = "default";
        renderIconDropdown();
      }
      clearedLabels.push("Icons");
    }

    if (clearFonts) {
      await clearSavedFonts();
      clearedLabels.push("Fonts");
    }

    if (clearThemes) {
      await chrome.storage.local.remove([SHARED_KEYS.customCss]);
      await applyAndSaveTheme("mocha", "");
      clearedLabels.push("Themes & Custom CSS");
    }
  }

  resetDeleteDataCheckboxes();
  el.deleteDataDialog?.close();
  el.deleteDataStatus.textContent = `Cleared: ${clearedLabels.join(", ")}.`;
}

function bindEvents() {
  el.serviceModeCheckbox.addEventListener("change", () => {
    prefs.serviceMode = el.serviceModeCheckbox.checked;
    void savePrefs();
  });

  el.themeSelect.addEventListener("change", () => {
    void applyAndSaveTheme(el.themeSelect.value);
  });

  el.cssFileInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const cssText = await readFileAsText(file);
      await chrome.storage.local.set({ [SHARED_KEYS.customCss]: cssText });
      await applyAndSaveTheme("custom-css", cssText);
    } finally {
      e.target.value = "";
    }
  });

  el.clearCssBtn.addEventListener("click", async () => {
    await chrome.storage.local.remove([SHARED_KEYS.customCss]);
    const fallbackTheme = prefs.theme === "custom-css" ? "mocha" : prefs.theme;
    await applyAndSaveTheme(fallbackTheme, "");
  });

  el.fontFolderInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []).filter(
      (f) => f.name.toLowerCase().endsWith(".ttf") || f.type === "font/ttf"
    );
    if (files.length === 0) {
      e.target.value = "";
      return;
    }

    let completed = 0;
    const total = files.length;
    updateUploadProgress(
      el.fontUploadProgressRow,
      el.fontUploadProgress,
      el.fontUploadProgressText,
      0,
      total
    );

    try {
      const added = await Promise.all(
        files.map(async (file) => {
          const dataUrl = await readFileAsDataUrl(file);
          completed += 1;
          updateUploadProgress(
            el.fontUploadProgressRow,
            el.fontUploadProgress,
            el.fontUploadProgressText,
            completed,
            total
          );
          const relPath = file.webkitRelativePath || file.name;
          return {
            id: `${relPath}_${file.size}`,
            label: formatFontLabel(relPath),
            name: file.name,
            dataUrl
          };
        })
      );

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
      applyFontToDocument(fontLibrary, selectedFontId, el.customFontStyle);
    } catch {
      // Ignore unreadable font files
    } finally {
      hideUploadProgressLater(el.fontUploadProgressRow);
      e.target.value = "";
    }
  });

  el.fontSelect.addEventListener("change", async () => {
    selectedFontId = el.fontSelect.value;
    await chrome.storage.local.set({ [SHARED_KEYS.selectedFontId]: selectedFontId });
    applyFontToDocument(fontLibrary, selectedFontId, el.customFontStyle);
  });

  el.iconFileInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    let completed = 0;
    const total = files.length;
    updateUploadProgress(
      el.iconUploadProgressRow,
      el.iconUploadProgress,
      el.iconUploadProgressText,
      0,
      total
    );

    try {
      const newItems = await Promise.all(
        files.map(async (file, idx) => {
          const dataUrl = await readFileAsDataUrl(file);
          completed += 1;
          updateUploadProgress(
            el.iconUploadProgressRow,
            el.iconUploadProgress,
            el.iconUploadProgressText,
            completed,
            total
          );
          return {
            id: `icon_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            dataUrl
          };
        })
      );

      const res = await chrome.runtime.sendMessage({
        action: "addIcons",
        items: newItems,
        selectId: newItems[newItems.length - 1].id
      });

      if (res?.ok) {
        iconLibrary = res.iconLibrary || [];
        selectedIconId = res.selectedIconId || "default";
        renderIconDropdown();
      }
    } catch {
      // Ignore unreadable icon files
    } finally {
      hideUploadProgressLater(el.iconUploadProgressRow);
      e.target.value = "";
    }
  });

  el.iconThumbnails.addEventListener("click", (e) => {
    const btn = e.target.closest(".icon-thumb-btn");
    if (!btn?.dataset.iconId) return;
    el.iconSelect.value = btn.dataset.iconId;
    el.iconSelect.dispatchEvent(new Event("change"));
  });

  el.iconSelect.addEventListener("change", async () => {
    const res = await chrome.runtime.sendMessage({
      action: "selectIcon",
      iconId: el.iconSelect.value
    });
    if (res?.ok) {
      selectedIconId = res.selectedIconId;
      iconLibrary = res.iconLibrary || iconLibrary;
      renderIconDropdown();
    }
  });

  el.saveToolbarTitleBtn.addEventListener("click", async () => {
    const res = await chrome.runtime.sendMessage({
      action: "setToolbarTitle",
      title: el.toolbarTitleInput.value.trim()
    });
    if (res?.ok) {
      el.toolbarTitleInput.value = res.toolbarTitle;
    }
  });

  el.contextMenuCheckbox.addEventListener("change", () => {
    void chrome.runtime.sendMessage({
      action: "setContextMenu",
      enabled: el.contextMenuCheckbox.checked
    });
  });
  enableSheetDrag(el.aboutDialog);
  enableSheetDrag(el.deleteDataDialog);
  el.openDeleteDataBtn?.addEventListener("click", () => {
    resetDeleteDataCheckboxes();
    el.deleteDataStatus.textContent = "";
    el.deleteDataDialog?.showModal();
  });

  el.closeDeleteDataBtn?.addEventListener("click", () => el.deleteDataDialog?.close());
  el.deleteDataDialog?.addEventListener("click", (e) => {
    if (e.target === el.deleteDataDialog) {
      el.deleteDataDialog.close();
    }
  });

  [
    el.deleteIconsCheckbox,
    el.deleteFontsCheckbox,
    el.deleteThemesCheckbox,
    el.deleteAllDataCheckbox
  ].forEach((checkbox) => {
    checkbox.addEventListener("change", syncDeleteDataControls);
  });

  el.deleteDataBtn.addEventListener("click", () => {
    void handleDeleteSelectedData();
  });

  el.openAboutBtn?.addEventListener("click", () => el.aboutDialog?.showModal());
  el.closeAboutBtn?.addEventListener("click", () => el.aboutDialog?.close());
  el.aboutDialog?.addEventListener("click", (e) => {
    if (e.target === el.aboutDialog) {
      el.aboutDialog.close();
    }
  });
}

async function init() {
  const [stored, bgState] = await Promise.all([
    chrome.storage.local.get([
      SHARED_KEYS.prefs,
      SHARED_KEYS.customCss,
      SHARED_KEYS.fontLibrary,
      SHARED_KEYS.selectedFontId
    ]),
    chrome.runtime.sendMessage({ action: "getSettings" })
  ]);

  prefs = {
    ...DEFAULT_PREFS,
    ...(stored[SHARED_KEYS.prefs] || {})
  };
  customCssText = stored[SHARED_KEYS.customCss] || "";

  fontLibrary = Array.isArray(stored[SHARED_KEYS.fontLibrary])
    ? stored[SHARED_KEYS.fontLibrary].map((font) => ({
        ...font,
        label: font.label || formatFontLabel(font.name || font.id)
      }))
    : [];
  selectedFontId = stored[SHARED_KEYS.selectedFontId] || "";

  el.serviceModeCheckbox.checked = Boolean(prefs.serviceMode);
  prefs.theme = applyThemeToDocument(
    prefs.theme,
    customCssText,
    el.customThemeStyle,
    el.themeSelect
  );
  renderFontDropdown();
  applyFontToDocument(fontLibrary, selectedFontId, el.customFontStyle);

  const manifest = chrome.runtime.getManifest();
  const manifestTitle = getManifestDefaultTitle();
  el.toolbarTitleInput.placeholder = manifestTitle;

  if (bgState?.ok) {
    iconLibrary = Array.isArray(bgState.iconLibrary) ? bgState.iconLibrary : [];
    selectedIconId = bgState.selectedIconId || "default";
    el.toolbarTitleInput.value = bgState.toolbarTitle || manifestTitle;
    if (typeof bgState.settings?.contextMenuEnabled === "boolean") {
      el.contextMenuCheckbox.checked = bgState.settings.contextMenuEnabled;
    }
    renderIconDropdown();
  }

  const rawVersion = String(manifest?.version || "").trim();
  const formattedVersion = rawVersion
    ? rawVersion.startsWith("v")
      ? rawVersion
      : `v${rawVersion}`
    : "v0.0.0";

  if (el.aboutVersionValue) el.aboutVersionValue.textContent = formattedVersion;
  if (el.settingsVersionBadge) el.settingsVersionBadge.textContent = formattedVersion;

  syncDeleteDataControls();
  bindEvents();
}

init();