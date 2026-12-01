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

export function enableSheetDrag(dialog) {
  if (!dialog || dialog.dataset.sheetDragBound) return;
  dialog.dataset.sheetDragBound = "1";

  const card = dialog.querySelector(".modal-card, .about-modal-card");
  if (!card) return;

  let startY = 0;
  let currentY = 0;
  let dragging = false;

  card.addEventListener("touchstart", (e) => {
    if (window.innerWidth >= 680 || e.touches.length !== 1) return;
    if (e.target.closest("textarea, input, select, button, a") && card.scrollTop > 0) return;
    if (e.target.closest("textarea")) return;

    startY = e.touches[0].clientY;
    currentY = 0;
    dragging = true;
    dialog.style.transition = "none";
  }, { passive: true });

  card.addEventListener("touchmove", (e) => {
    if (!dragging) return;
    const deltaY = e.touches[0].clientY - startY;

    // Only intercept downward drag when scrolled to top, or upward drag to expand
    if (deltaY > 0 && card.scrollTop <= 0) {
      currentY = deltaY;
      dialog.style.transform = `translateY(${deltaY}px)`;
    } else if (deltaY < -30 && !dialog.classList.contains("is-expanded")) {
      currentY = deltaY;
      dialog.style.transform = `translateY(${Math.max(deltaY * 0.25, -24)}px)`;
    }
  }, { passive: true });

  card.addEventListener("touchend", () => {
    if (!dragging) return;
    dragging = false;
    dialog.style.transition = "transform 0.2s ease";

    if (currentY > 90) {
      if (dialog.classList.contains("is-expanded")) {
        dialog.classList.remove("is-expanded");
        dialog.style.transform = "translateY(0)";
      } else {
        dialog.style.transform = "translateY(100%)";
        setTimeout(() => {
          dialog.close();
          dialog.style.transform = "";
          dialog.style.transition = "";
        }, 180);
      }
    } else if (currentY < -45) {
      dialog.classList.add("is-expanded");
      dialog.style.transform = "translateY(0)";
    } else {
      dialog.style.transform = "translateY(0)";
    }
  });

  dialog.addEventListener("close", () => {
    dialog.classList.remove("is-expanded");
    dialog.style.transform = "";
    dialog.style.transition = "";
  });
}
