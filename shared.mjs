let lastFontLibrary = null;
let lastSelectedFontId = null;
let lastStyleEl = null;
let storageListenerAttached = false;

export const SHARED_KEYS = {
  prefs: "pcsm_ui_prefs_v1",
  locks: "pcsm_locks_v1",
  customCss: "pcsm_custom_css_v1",
  fontLibrary: "pcsm_font_library_v1",
  selectedFontId: "pcsm_selected_font_id_v1"
};

export const DEFAULT_PREFS = Object.freeze({
  theme: "mocha",
  mainTab: "cookies",
  subTab: "current",
  targetSite: "",
  hideLocked: false,
  serviceMode: false
});

export const CATPPUCCIN_THEMES = Object.freeze(["mocha", "macchiato", "frappe", "latte"]);

export function normalizeHost(input) {
  if (!input || typeof input !== "string") return "";
  const trimmed = input.trim();
  if (!trimmed) return "";
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).hostname.toLowerCase().replace(/^\.+/, "");
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, "")
      .split("/")[0]
      .split(":")[0]
      .toLowerCase()
      .replace(/^\.+/, "");
  }
}

export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read "${file.name}"`));
    reader.readAsText(file);
  });
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error(`Could not read "${file.name}"`));
    reader.readAsDataURL(file);
  });
}

export function applyThemeToDocument(themeName, customCssText = "", styleEl = null, themeSelectEl = null) {
  const targetStyle = styleEl || document.getElementById("custom-theme-style");
  const hasCustomCss = Boolean(customCssText);

  if (themeSelectEl) {
    const customOption = themeSelectEl.querySelector('option[value="custom-css"]');
    if (customOption) {
      customOption.disabled = !hasCustomCss;
    }
  }

  if (targetStyle) {
    targetStyle.textContent = hasCustomCss ? customCssText : "";
  }

  let resolved = CATPPUCCIN_THEMES.includes(themeName) ? themeName : "mocha";
  if (themeName === "custom-css") {
    resolved = hasCustomCss ? "custom-css" : "mocha";
  }

  document.documentElement.setAttribute("data-theme", resolved);
  if (themeSelectEl) {
    themeSelectEl.value = resolved;
  }
  return resolved;
}


function ensureStorageListener() {
  if (storageListenerAttached || typeof chrome === "undefined" || !chrome.storage?.onChanged) {
    return;
  }
  storageListenerAttached = true;

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    const libraryChanged = Boolean(changes[SHARED_KEYS.fontLibrary]);
    const selectedChanged = Boolean(changes[SHARED_KEYS.selectedFontId]);
    if (!libraryChanged && !selectedChanged) return;

    if (libraryChanged) {
      const nextLib = changes[SHARED_KEYS.fontLibrary].newValue;
      lastFontLibrary = Array.isArray(nextLib) ? nextLib : [];
    }
    if (selectedChanged) {
      lastSelectedFontId = changes[SHARED_KEYS.selectedFontId].newValue || "";
    }

    if (lastFontLibrary !== null && lastSelectedFontId !== null) {
      void applyFontToDocument(lastFontLibrary, lastSelectedFontId, lastStyleEl);
    }
  });
}

export async function applyFontToDocument(library, selectedId, styleEl = null) {
  ensureStorageListener();
  if (styleEl) {
    lastStyleEl = styleEl;
  }

  const hasExplicitArgs = library !== undefined || selectedId !== undefined;

  if (hasExplicitArgs) {
    lastFontLibrary = Array.isArray(library) ? library : [];
    lastSelectedFontId = selectedId ?? "";
  } else if (lastFontLibrary === null || lastSelectedFontId === null) {
    const stored = await chrome.storage.local.get([
      SHARED_KEYS.fontLibrary,
      SHARED_KEYS.selectedFontId
    ]);
    lastFontLibrary = Array.isArray(stored[SHARED_KEYS.fontLibrary])
      ? stored[SHARED_KEYS.fontLibrary]
      : [];
    lastSelectedFontId = stored[SHARED_KEYS.selectedFontId] || "";
  }

  const targetStyle = styleEl || lastStyleEl || document.getElementById("custom-font-style");
  if (!targetStyle) return;

  if (!lastSelectedFontId) {
    targetStyle.textContent = "";
    return;
  }

  const active = Array.isArray(lastFontLibrary)
    ? lastFontLibrary.find((font) => font && font.id === lastSelectedFontId)
    : null;

  if (active && active.dataUrl) {
    const safeFamily = `CustomFont_${String(active.id).replace(/[^a-zA-Z0-9_]/g, "")}`;
    targetStyle.textContent = `
      @font-face {
        font-family: "${safeFamily}";
        src: url("${active.dataUrl}");
        font-display: swap;
      }
      :root, [data-theme] {
        --font-family: "${safeFamily}", system-ui, -apple-system, sans-serif;
      }
    `;
  } else {
    targetStyle.textContent = "";
  }
}
