import {
  SHARED_KEYS,
  DEFAULT_PREFS,
  normalizeHost,
  readFileAsText,
  applyThemeToDocument,
  applyFontToDocument,
  enableSheetDrag
} from "./shared.mjs";

const $ = (id) => document.getElementById(id);
const PAGE_SIZE = 50;
const MAX_PREVIEW_CHARS = 500;
let toastTimer = null;
const state = {
  prefs: { ...DEFAULT_PREFS },
  lockSets: { cookies: new Set(), localStorage: new Set() },
  cookies: [],
  localStorageEntries: [],
  renderedEntries: [],
  readableTabIds: new Set(),
  searchQuery: "",
  renderLimit: PAGE_SIZE,
  editingContext: null,
  lastStatus: "",
  lastDiagnostics: ""
};

const el = {
  mainTabs: Array.from(document.querySelectorAll(".main-tab")),
  subTabs: Array.from(document.querySelectorAll(".sub-tab")),
  customThemeStyle: $("custom-theme-style"),
  customFontStyle: $("custom-font-style")
};
for (const id of [
  "advancedOptionsBtn", "advancedOptionsPanel", "hideLockedCheckbox", "targetSiteInput",
  "useOpenTabBtn", "refreshBtn", "diagnosticsBox", "copyLogsBtn", "searchInput",
  "subTabAll", "cookiesCountBadge", "lsCountBadge", "entriesContainer", "addEntryBtn",
  "exportBtn", "importFileInput", "lockSummaryText", "deleteAllBtn", "entryModal",
  "entryForm", "modalTitle", "closeModalBtn", "cancelModalBtn", "modalDomainLabel",
  "modalDomainInput", "modalNameLabel", "modalNameInput", "modalValueInput",
  "cookieExtraFields", "modalPathInput", "modalSameSiteInput", "modalSecureInput",
  "modalHttpOnlyInput", "modalLockInput", "tabPickerModal", "closeTabPickerBtn", "openTabsList", "valueFormatBar", "toastPill"
]) el[id] = $(id);

const showStatus = (message, isError = false) => {
  state.lastStatus = message ? `${isError ? "[ERROR]" : "[STATUS]"} ${message}` : "";
  if (el.diagnosticsBox) {
    el.diagnosticsBox.textContent = state.lastStatus
      ? `${state.lastStatus}\n\n${state.lastDiagnostics}`
      : state.lastDiagnostics;
    el.diagnosticsBox.style.borderColor = isError ? "var(--danger)" : "var(--border-color)";
  }
};

const getLockKey = (type, item) =>
  type === "cookies"
    ? `${(item.domain || "").replace(/^\./, "").toLowerCase()}|${item.path || "/"}|${item.name}`
    : `${(item.origin || "").toLowerCase()}|${item.key}`;

const saveLocks = () =>
  chrome.storage.local.set({
    [SHARED_KEYS.locks]: {
      cookies: Array.from(state.lockSets.cookies),
      localStorage: Array.from(state.lockSets.localStorage)
    }
  });

const setLocked = (type, lockId, locked) => {
  const set = state.lockSets[type === "cookies" ? "cookies" : "localStorage"];
  locked ? set.add(lockId) : set.delete(lockId);
  return saveLocks();
};

const savePrefs = () => chrome.storage.local.set({ [SHARED_KEYS.prefs]: state.prefs });

const cookieUrlFromParts = (domain, path, secure) =>
  `${secure ? "https" : "http"}://${domain.replace(/^\./, "")}${path?.startsWith("/") ? path : "/"}`;

async function loadCookies() {
  const all = await chrome.cookies.getAll({});
  state.cookies = all.map((c) => {
    const domain = (c.domain || "").replace(/^\./, "").toLowerCase();
    const path = c.path || "/";
    return { ...c, domain, path, _search: `${domain} ${path} ${c.name} ${c.value ?? ""}`.toLowerCase() };
  });
}

function readPageLocalStorage() {
  const items = [];
  let storageError = "";
  try {
    const storage = window.localStorage;
    if (!storage) {
      storageError = "window.localStorage is unavailable";
    } else {
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key === null) continue;
        try {
          items.push({ key, value: String(storage.getItem(key) ?? "") });
        } catch (err) {
          items.push({ key, value: `[Unreadable value: ${err instanceof Error ? err.message : String(err)}]` });
        }
      }
    }
  } catch (err) {
    storageError = err instanceof Error ? err.message : String(err);
  }
  return { origin: window.location.origin, host: window.location.hostname.toLowerCase(), items, storageError };
}
async function loadLocalStorageFromTabs({ allowWake = false, allowPermissionPrompt = false } = {}) {
  const waitForTabComplete = async (tabId, timeoutMs = 3000) => {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (!tab || tab.status === "complete") return tab;
    } catch {
      return null;
    }
    return new Promise((resolve) => {
      let settled = false;
      const done = (res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(onUpdated);
        resolve(res);
      };
      const timer = setTimeout(async () => done(await chrome.tabs.get(tabId).catch(() => null)), timeoutMs);
      const onUpdated = (id, info, updatedTab) => id === tabId && info.status === "complete" && done(updatedTab);
      chrome.tabs.onUpdated.addListener(onUpdated);
    });
  };

  const tryReadTab = async (tabId) => {
    let payload = null, isoErr = "", mainErr = "";
    try {
      payload = (await chrome.scripting.executeScript({ target: { tabId }, func: readPageLocalStorage }))?.[0]?.result || null;
    } catch (err) {
      isoErr = err instanceof Error ? err.message : String(err);
    }
    if (!payload || payload.storageError || !payload.items?.length) {
      try {
        const mainPayload = (await chrome.scripting.executeScript({ target: { tabId }, func: readPageLocalStorage, world: "MAIN" }))?.[0]?.result || null;
        if (mainPayload && !mainPayload.storageError && (mainPayload.items?.length || !payload || payload.storageError)) {
          payload = mainPayload;
          isoErr = "";
        } else if (!payload && mainPayload) {
          payload = mainPayload;
        }
      } catch (err) {
        mainErr = err instanceof Error ? err.message : String(err);
      }
    }
    return { payload, isoErr, mainErr };
  };

  const ERROR_HINTS = [
    [/cannot access contents|manifest must request permission/i, "Host access is restricted or the tab needs waking. Click Refresh to prompt for site access, or enable 'Allow on all sites' in browser extension settings."],
    [/cannot access.*(chrome:\/\/|extension:\/\/|about:)/i, "Internal browser and extension pages cannot be inspected."],
    [/frame was removed|no tab with id|tab was closed/i, "The tab navigated or closed mid-scan—click Refresh to rescan."],
    [/securityerror|access is denied|unavailable/i, "Site or browser privacy settings may be blocking localStorage on this page."]
  ];

  const tabs = await chrome.tabs.query({});
  const webTabs = tabs.filter((t) => typeof t.id === "number" && /^https?:\/\//i.test(t.url || ""));

  const scanAll = () =>
    Promise.all(
      webTabs.map(async (rawTab) => {
        let tab = rawTab.status === "loading" ? (await waitForTabComplete(rawTab.id)) || rawTab : rawTab;
        const tabUrl = tab.url || rawTab.url;
        let result = await tryReadTab(tab.id);
        if (allowWake && tab.discarded && (!result.payload || result.payload.storageError)) {
          try {
            await chrome.tabs.reload(tab.id);
            tab = (await waitForTabComplete(tab.id)) || tab;
            result = await tryReadTab(tab.id);
          } catch {}
        }
        return { tab, tabUrl, ...result };
      })
    );

  let perTabResults = await scanAll();

  if (allowPermissionPrompt && chrome.permissions?.request) {
    const origins = new Set();
    for (const r of perTabResults) {
      const err = r.payload?.storageError || (!r.payload ? (r.mainErr || r.isoErr) : "");
      if (err.toLowerCase().includes("manifest must request permission")) {
        try { origins.add(`${new URL(r.tabUrl).origin}/*`); } catch {}
      }
    }
    if (origins.size > 0) {
      try {
        if (await chrome.permissions.request({ origins: Array.from(origins) })) {
          perTabResults = await scanAll();
        }
      } catch {}
    }
  }

  const collected = [], seenOriginKeys = new Set(), readableIds = new Set();
  const diagLines = [`Browser UA: ${navigator.userAgent}`, `Total tabs: ${tabs.length} | HTTP(S) tabs: ${webTabs.length}`];
  let scriptErrors = 0;

  for (const { tab, tabUrl, payload, isoErr, mainErr } of perTabResults) {
    const hostLabel = normalizeHost(tabUrl) || tabUrl;
    const errText = payload?.storageError || (!payload ? (mainErr || isoErr) : "");

    if (errText) {
      scriptErrors += 1;
      const msg = String(errText || "Unknown error").trim();
      const hint = tab?.discarded
        ? "Tab is sleeping/discarded—click Refresh to auto-wake it, or open the tab directly."
        : ERROR_HINTS.find(([re]) => re.test(msg))?.[1] || "Try opening and refreshing this tab, then click Refresh.";
      diagLines.push(`• [ERR] ${hostLabel}: ${msg} \nSuggestion: ${hint}`);
    } else {
      readableIds.add(tab.id);
      const suffix = isoErr && mainErr ? ` (isolated: ${isoErr}; main: ${mainErr})` : "";
      diagLines.push(`• [OK] ${hostLabel}: ${payload?.items?.length || 0} key(s)${suffix}`);
    }

    if (Array.isArray(payload?.items)) {
      let parsedUrl = null;
      try { parsedUrl = new URL(tabUrl); } catch {}
      const origin = payload.origin || parsedUrl?.origin || "";
      const host = (payload.host || parsedUrl?.hostname || "").toLowerCase();

      for (const item of payload.items) {
        const dedupeKey = `${origin}\0${item.key}`;
        if (seenOriginKeys.has(dedupeKey)) continue;
        seenOriginKeys.add(dedupeKey);
        collected.push({ origin, host, tabId: tab.id, key: item.key, value: item.value, _search: `${origin} ${item.key} ${item.value ?? ""}`.toLowerCase() });
      }
    }
  }

  state.readableTabIds = readableIds;
  state.localStorageEntries = collected;
  diagLines.push(`Total LS entries read: ${collected.length}`);
  state.lastDiagnostics = diagLines.join("\n");
  if (el.diagnosticsBox) {
    el.diagnosticsBox.textContent = state.lastStatus ? `${state.lastStatus}\n\n${state.lastDiagnostics}` : state.lastDiagnostics;
  }
  if (collected.length === 0 && webTabs.length > 0 && scriptErrors > 0) {
    showStatus("Some tabs could not be read. Tap Refresh to auto-wake/request site access, or check Diagnostics.", true);
  }
}

async function runOnOriginTabs(origin, func, args, cachedTabs = null, requireMatch = false) {
  const tabs = cachedTabs || (await chrome.tabs.query({}));
  const matching = tabs.filter((t) => {
    if (!t.id || !/^https?:\/\//i.test(t.url || "")) return false;
    try { return new URL(t.url).origin === origin; } catch { return false; }
  });
  if (requireMatch && matching.length === 0) {
    throw new Error(`Open a tab on ${origin} first so Local Storage can be written.`);
  }
  await Promise.all(
    matching.map((tab) =>
      chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args }).catch((err) => {
        if (requireMatch) throw err;
      })
    )
  );
}

function getVisibleAndLockCount() {
  const isCookies = state.prefs.mainTab === "cookies";
  const type = isCookies ? "cookies" : "localStorage";
  const entries = isCookies ? state.cookies : state.localStorageEntries;
  const lockSet = state.lockSets[type];
  const subTab = state.prefs.subTab;
  const targetHost = normalizeHost(el.advancedOptionsPanel && !el.advancedOptionsPanel.hidden ? state.prefs.targetSite : "");
  const q = state.searchQuery.trim().toLowerCase();
  const hideLocked = Boolean(state.prefs.hideLocked);

  let baseDomain = "";
  if (targetHost) {
    const parts = targetHost.split(".").filter(Boolean);
    baseDomain = parts.length <= 2
      ? targetHost
      : parts.length >= 3 && parts[parts.length - 1].length === 2 && ["co", "com", "org", "net", "gov", "ac"].includes(parts[parts.length - 2])
        ? parts.slice(-3).join(".")
        : parts.slice(-2).join(".");
  }

  const visible = [];
  let lockedCount = 0;

  for (const item of entries) {
    if (subTab !== "all") {
      if (!targetHost) continue;
      const itemHost = (isCookies ? item.domain : item.host) || "";
      const isMatch = itemHost === targetHost || itemHost.endsWith(`.${targetHost}`) || (baseDomain && (itemHost === baseDomain || itemHost.endsWith(`.${baseDomain}`)));
      if ((subTab === "current" && !isMatch) || (subTab === "subdomains" && (!isMatch || itemHost === targetHost || itemHost === baseDomain))) continue;
    }
    if (q && !item._search.includes(q)) continue;

    const lockId = getLockKey(type, item);
    const locked = lockSet.has(lockId);
    if (locked) {
      lockedCount += 1;
      if (hideLocked) continue;
    }
    visible.push({ item, lockId, locked });
  }

  return { isCookies, visible, lockedCount };
}
function renderEntries() {
  const { isCookies, visible, lockedCount } = getVisibleAndLockCount();
  const serviceMode = Boolean(state.prefs.serviceMode);

  el.mainTabs.forEach((b) => {
    const active = b.dataset.mainTab === state.prefs.mainTab;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });
  el.subTabs.forEach((b) => {
    const active = b.dataset.subTab === state.prefs.subTab;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
  });

  el.subTabAll.textContent = isCookies ? "All Cookies" : "All Local Storage";
  el.addEntryBtn.textContent = isCookies ? "+ Add Cookie" : "+ Add Local Storage";
  el.cookiesCountBadge.textContent = String(state.cookies.length);
  el.lsCountBadge.textContent = String(state.localStorageEntries.length);
  el.lockSummaryText.textContent = `${lockedCount} locked`;

  el.targetSiteInput?.classList.toggle("service-blur", serviceMode);
  if (!serviceMode) el.targetSiteInput?.classList.remove("revealed");

  const slice = visible.slice(0, state.renderLimit);
  state.renderedEntries = slice;

  if (slice.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const hasHost = Boolean(normalizeHost(el.advancedOptionsPanel && !el.advancedOptionsPanel.hidden ? state.prefs.targetSite : ""));
    empty.textContent =
      state.prefs.subTab !== "all" && !hasHost
        ? "No Localstorage Entries / Cookies found with these filters."
        : state.prefs.hideLocked && lockedCount > 0
          ? `All ${lockedCount} matching entry/entries are locked and currently hidden.`
          : "No matching entries found for this view.";
    el.entriesContainer.replaceChildren(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  const blurClass = serviceMode ? " service-blur" : "";
  const makeBtn = (action, label, cls = "btn-secondary", disabled = false, title = "") => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn ${cls} btn-sm`;
    btn.dataset.action = action;
    btn.textContent = label;
    btn.disabled = disabled;
    if (title) btn.title = title;
    return btn;
  };

  slice.forEach(({ item, locked }, index) => {
    const titleText = isCookies ? item.name : item.key;
    const scopeText = isCookies ? `${item.domain}${item.path}` : item.origin;

    const card = document.createElement("article");
    card.className = `entry-card${locked ? " is-locked" : ""}`;
    card.dataset.idx = String(index);

    const top = document.createElement("div");
    top.className = "entry-top";

    const meta = document.createElement("div");
    meta.className = "entry-meta";

    const nameEl = document.createElement("span");
    nameEl.className = `entry-name${blurClass}`;
    nameEl.textContent = titleText;
    nameEl.title = titleText;

    const domainBadge = document.createElement("span");
    domainBadge.className = `badge${blurClass}`;
    domainBadge.textContent = scopeText;
    domainBadge.title = scopeText;

    meta.append(nameEl, domainBadge);
    if (locked) {
      const lockBadge = document.createElement("span");
      lockBadge.className = "badge badge-lock";
      lockBadge.textContent = "🔐";
      meta.appendChild(lockBadge);
    }

    const actions = document.createElement("div");
    actions.className = "entry-actions";
    actions.append(
      makeBtn("copy", "Copy Value"),
      makeBtn("edit", "Edit"),
      makeBtn("lock", locked ? "Unlock" : "Lock"),
      makeBtn("delete", "Delete", "btn-danger", locked, locked ? "Locked entries cannot be deleted" : "Delete entry")
    );

    const rawVal = String(item.value ?? "");
    const valPre = document.createElement("pre");
    valPre.className = `entry-value${blurClass}`;
    valPre.textContent =
      rawVal.length > MAX_PREVIEW_CHARS
        ? `${rawVal.slice(0, MAX_PREVIEW_CHARS)}… (${(rawVal.length / 1024).toFixed(1)} KB)`
        : rawVal;

    top.append(meta, actions);
    card.append(top, valPre);
    frag.appendChild(card);
  });

  if (visible.length > slice.length) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "btn btn-secondary";
    moreBtn.textContent = `Show More (${visible.length - slice.length} remaining)`;
    moreBtn.addEventListener("click", () => {
      state.renderLimit += PAGE_SIZE;
      renderEntries();
    });
    frag.appendChild(moreBtn);
  }

  el.entriesContainer.replaceChildren(frag);
}

function openEntryModal(mode, existing = null, existingLocked = false) {
  const isCookies = state.prefs.mainTab === "cookies";
  state.editingContext = { mode, type: isCookies ? "cookies" : "localStorage", original: existing };

  el.modalTitle.textContent = `${mode === "edit" ? "Edit" : "Add"} ${isCookies ? "Cookie" : "Local Storage Entry"}`;
  el.modalDomainLabel.textContent = isCookies ? "Domain" : "Origin URL";
  el.modalNameLabel.textContent = isCookies ? "Cookie Name" : "Key";
  el.cookieExtraFields.style.display = isCookies ? "grid" : "none";

  const defaultHost = normalizeHost(state.prefs.targetSite) || "example.com";
  el.modalDomainInput.value = existing ? (isCookies ? existing.domain : existing.origin) : (isCookies ? defaultHost : `https://${defaultHost}`);
  el.modalNameInput.value = existing ? (isCookies ? existing.name : existing.key) : "";
  el.modalValueInput.value = existing?.value ?? "";
  state.rawModalValue = el.modalValueInput.value;
  updateAvailableFormats();
  setModalFormat("raw");
  el.modalLockInput.checked = Boolean(existingLocked);

  if (isCookies) {
    el.modalPathInput.value = existing?.path || "/";
    el.modalSameSiteInput.value = existing?.sameSite || "lax";
    el.modalSecureInput.checked = existing ? Boolean(existing.secure) : true;
    el.modalHttpOnlyInput.checked = Boolean(existing?.httpOnly);
  }
  el.entryModal.showModal();
}
function showToast(message) {
  if (!el.toastPill) return;
  el.toastPill.textContent = message;
  el.toastPill.hidden = false;
  try { el.toastPill.showPopover?.(); } catch {}
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    try { el.toastPill.hidePopover?.(); } catch {}
    el.toastPill.hidden = true;
  }, 2600);
}

const decodeB64 = (str) => {
  const norm = str.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
  const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
};

function updateAvailableFormats() {
  const src = (state.rawModalValue || "").trim();
  let canJson = false;
  let canJwt = false;
  let canBase64 = false;

  if (src) {
    try {
      const parsed = JSON.parse(src);
      canJson = typeof parsed === "object" && parsed !== null;
    } catch {}

    const parts = src.split(".");
    if (parts.length === 3 && parts[0] && parts[1]) {
      try {
        JSON.parse(decodeB64(parts[0]));
        JSON.parse(decodeB64(parts[1]));
        canJwt = true;
      } catch {}
    }

    if (!canJwt && src.length >= 4 && /^[A-Za-z0-9+/_-]+={0,2}$/.test(src)) {
      try {
        const decoded = decodeB64(src);
        canBase64 = decoded.length > 0 && !/[\x00-\x08\x0E-\x1F]/.test(decoded);
      } catch {}
    }
  }

  const anyExtra = canJson || canJwt || canBase64;
  el.valueFormatBar.hidden = !anyExtra;
  el.valueFormatBar.querySelector('[data-format="json"]').hidden = !canJson;
  el.valueFormatBar.querySelector('[data-format="jwt"]').hidden = !canJwt;
  el.valueFormatBar.querySelector('[data-format="base64"]').hidden = !canBase64;
}

function setModalFormat(mode) {
  const chips = el.valueFormatBar.querySelectorAll(".format-chip");
  chips.forEach((b) => b.classList.toggle("active", b.dataset.format === mode));

  if (mode === "raw") {
    el.modalValueInput.value = state.rawModalValue;
    return;
  }

  try {
    const src = state.rawModalValue;
    if (mode === "json") {
      el.modalValueInput.value = JSON.stringify(JSON.parse(src), null, 2);
    } else if (mode === "jwt") {
      const parts = src.trim().split(".");
      if (parts.length !== 3) throw new Error("Invalid JWT structure");
      el.modalValueInput.value = JSON.stringify({
        header: JSON.parse(decodeB64(parts[0])),
        payload: JSON.parse(decodeB64(parts[1])),
        signature: parts[2]
      }, null, 2);
    } else if (mode === "base64") {
      el.modalValueInput.value = decodeB64(src);
    }
  } catch (err) {
    console.error("[CookieManager] Value decode error:", err);
    showToast("Could not decode value — see browser console.");
    chips.forEach((b) => b.classList.toggle("active", b.dataset.format === "raw"));
    el.modalValueInput.value = state.rawModalValue;
  }
}

async function handleEntryFormSubmit(event) {
  event.preventDefault();
  if (!state.editingContext) return;

  const { mode, type, original } = state.editingContext;
  const domainOrOrigin = el.modalDomainInput.value.trim();
  const nameOrKey = el.modalNameInput.value.trim();
  const value = el.modalValueInput.value;
  const wantLocked = el.modalLockInput.checked;

  if (!domainOrOrigin || !nameOrKey) {
    showStatus("Domain/Origin and Name/Key are required.", true);
    return;
  }

  try {
    if (type === "cookies") {
      const host = normalizeHost(domainOrOrigin);
      const path = el.modalPathInput.value.trim() || "/";
      const sameSite = el.modalSameSiteInput.value;
      const secure = sameSite === "no_restriction" ? true : el.modalSecureInput.checked;

      if (mode === "edit" && original && (original.name !== nameOrKey || original.domain !== host || original.path !== path)) {
        await chrome.cookies.remove({ url: cookieUrlFromParts(original.domain, original.path, original.secure), name: original.name });
      }
      await chrome.cookies.set({
        url: cookieUrlFromParts(host, path, secure),
        name: nameOrKey,
        value,
        path,
        secure,
        httpOnly: el.modalHttpOnlyInput.checked,
        sameSite
      });
      await setLocked("cookies", getLockKey("cookies", { domain: host, path, name: nameOrKey }), wantLocked);
    } else {
      const origin = /^https?:\/\//i.test(domainOrOrigin) ? new URL(domainOrOrigin).origin : `https://${normalizeHost(domainOrOrigin)}`;
      if (mode === "edit" && original && (original.key !== nameOrKey || original.origin !== origin)) {
        await runOnOriginTabs(original.origin, (k) => window.localStorage.removeItem(k), [original.key]);
      }
      await runOnOriginTabs(origin, (k, v) => window.localStorage.setItem(k, v), [nameOrKey, value], null, true);
      await setLocked("localStorage", getLockKey("localStorage", { origin, key: nameOrKey }), wantLocked);
    }

    el.entryModal.close();
    showStatus(`Saved "${nameOrKey}".`);
    await refreshAllData();
  } catch (err) {
    showStatus(err instanceof Error ? err.message : "Failed to save entry.", true);
  }
}

async function handleDeleteAllUnlocked() {
  const { isCookies, visible } = getVisibleAndLockCount();
  const unlocked = visible.filter((e) => !e.locked);
  const skipped = visible.length - unlocked.length;

  if (isCookies) {
    await Promise.all(unlocked.map(({ item }) => chrome.cookies.remove({ url: cookieUrlFromParts(item.domain, item.path, item.secure), name: item.name })));
  } else {
    const cachedTabs = await chrome.tabs.query({});
    await Promise.all(unlocked.map(({ item }) => runOnOriginTabs(item.origin, (k) => window.localStorage.removeItem(k), [item.key], cachedTabs)));
  }

  await refreshAllData();
  showStatus(`Deleted ${unlocked.length} unlocked ${isCookies ? "cookie(s)" : "local storage entry/entries"}.${skipped > 0 ? ` ${skipped} locked item(s) preserved.` : ""}`);
}

function handleExport() {
  const blob = new Blob([JSON.stringify({
    exportedAt: new Date().toISOString(),
    targetSite: state.prefs.targetSite,
    locks: { cookies: Array.from(state.lockSets.cookies), localStorage: Array.from(state.lockSets.localStorage) },
    cookies: state.cookies,
    localStorage: state.localStorageEntries
  }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: `storage-cookie-export-${Date.now()}.json` }).click();
  URL.revokeObjectURL(url);
  showStatus("Exported JSON snapshot.");
}

async function handleImportFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await readFileAsText(file));
    if (data.locks && typeof data.locks === "object") {
      for (const id of data.locks.cookies || []) state.lockSets.cookies.add(id);
      for (const id of data.locks.localStorage || []) state.lockSets.localStorage.add(id);
      await saveLocks();
    }

    const tasks = (Array.isArray(data.cookies) ? data.cookies : [])
      .filter((c) => c?.domain && c?.name)
      .map((c) => {
        const host = normalizeHost(c.domain);
        const path = c.path || "/";
        const secure = c.sameSite === "no_restriction" ? true : Boolean(c.secure);
        return chrome.cookies.set({
          url: cookieUrlFromParts(host, path, secure),
          name: c.name,
          value: String(c.value ?? ""),
          path,
          secure,
          httpOnly: Boolean(c.httpOnly),
          sameSite: c.sameSite || "lax"
        });
      });

    if (Array.isArray(data.localStorage) && data.localStorage.length > 0) {
      const cachedTabs = await chrome.tabs.query({});
      for (const ls of data.localStorage) {
        if (!ls?.origin || !ls?.key) continue;
        const origin = /^https?:\/\//i.test(ls.origin) ? new URL(ls.origin).origin : `https://${normalizeHost(ls.origin)}`;
        tasks.push(runOnOriginTabs(origin, (k, v) => window.localStorage.setItem(k, v), [ls.key, String(ls.value ?? "")], cachedTabs, true).catch(() => {}));
      }
    }

    await Promise.all(tasks);
    await refreshAllData();
    showStatus("Imported entries and lock states.");
  } catch (err) {
    showStatus(err instanceof Error ? err.message : "Invalid import file.", true);
  } finally {
    el.importFileInput.value = "";
  }
}

async function openTabPicker() {
  if (state.readableTabIds.size === 0) await loadLocalStorageFromTabs();
  const webTabs = (await chrome.tabs.query({})).filter((t) => t.id && /^https?:\/\//i.test(t.url || "") && state.readableTabIds.has(t.id));
  const frag = document.createDocumentFragment();

  const makeItem = (titleText, urlText, onClick) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tab-pick-item";
    const t = document.createElement("div");
    t.className = "tab-pick-title";
    t.textContent = titleText;
    const u = document.createElement("div");
    u.className = "tab-pick-url";
    u.textContent = urlText;
    btn.append(t, u);
    btn.addEventListener("click", onClick);
    return btn;
  };

  const selectSite = async (url, msg) => {
    state.prefs.targetSite = url;
    if (url) state.prefs.subTab = "current";
    el.targetSiteInput.value = url;
    await savePrefs();
    await chrome.runtime.sendMessage({ action: "setLastActiveTabUrl", url });
    el.tabPickerModal.close();
    await refreshAllData();
    showStatus(msg);
  };

  frag.appendChild(makeItem("Default (Clear Target Site)", "Unset active site URL / domain", () => selectSite("", "Cleared target site back to default.")));

  if (webTabs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No readable open HTTP/HTTPS tabs found.";
    frag.appendChild(empty);
  } else {
    for (const tab of webTabs) {
      const btn = makeItem(tab.title || tab.url, tab.url, () => selectSite(tab.url, `Selected site: ${normalizeHost(tab.url)}`));
      btn.title = `${tab.title || tab.url} — ${tab.url}`;
      frag.appendChild(btn);
    }
  }

  el.openTabsList.replaceChildren(frag);
  el.tabPickerModal.showModal();
}

async function refreshAllData(options = {}) {
  state.renderLimit = PAGE_SIZE;
  await Promise.all([loadCookies(), loadLocalStorageFromTabs(options)]);
  renderEntries();
}

function bindEvents() {
  el.advancedOptionsBtn.addEventListener("click", () => {
    const isOpen = !el.advancedOptionsPanel.hidden;
    el.advancedOptionsPanel.hidden = isOpen;
    el.advancedOptionsBtn.setAttribute("aria-expanded", String(!isOpen));
    el.advancedOptionsBtn.textContent = !isOpen ? "Advanced Options ▴" : "Advanced Options ▾";
    state.renderLimit = PAGE_SIZE;
    renderEntries();
  });
  enableSheetDrag(el.entryModal);
  enableSheetDrag(el.tabPickerModal);

  el.modalValueInput.addEventListener("input", () => {
    if (el.valueFormatBar?.querySelector(".format-chip.active")?.dataset.format === "raw") {
      state.rawModalValue = el.modalValueInput.value;
      updateAvailableFormats();
    }
  });

  el.valueFormatBar?.addEventListener("click", (e) => {
    const btn = e.target.closest(".format-chip");
    if (btn?.dataset.format) setModalFormat(btn.dataset.format);
  });



  el.entryModal.querySelector(".value-format-bar")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".format-chip");
    if (btn?.dataset.format) setModalFormat(btn.dataset.format);
  });

  el.copyLogsBtn?.addEventListener("click", async () => {
    const text = el.diagnosticsBox?.textContent || "";
    if (!text) return;
    await navigator.clipboard.writeText(text);
    showStatus("Copied diagnostic logs to clipboard.");
  });

  el.hideLockedCheckbox.addEventListener("change", () => {
    state.prefs.hideLocked = el.hideLockedCheckbox.checked;
    state.renderLimit = PAGE_SIZE;
    void savePrefs();
    renderEntries();
  });

  el.targetSiteInput.addEventListener("click", () => {
    if (state.prefs.serviceMode) el.targetSiteInput.classList.add("revealed");
  });
  el.targetSiteInput.addEventListener("change", () => {
    state.prefs.targetSite = el.targetSiteInput.value.trim();
    state.renderLimit = PAGE_SIZE;
    void savePrefs();
    renderEntries();
  });

  el.useOpenTabBtn.addEventListener("click", openTabPicker);
  el.closeTabPickerBtn.addEventListener("click", () => el.tabPickerModal.close());
  el.refreshBtn.addEventListener("click", () => refreshAllData({ allowWake: true, allowPermissionPrompt: true }));

  let searchTimer = null;
  el.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = el.searchInput.value;
      state.renderLimit = PAGE_SIZE;
      renderEntries();
    }, 120);
  });

  document.querySelector(".tabs-container")?.addEventListener("click", (e) => {
    const mainBtn = e.target.closest(".main-tab");
    const subBtn = e.target.closest(".sub-tab");
    if (mainBtn) state.prefs.mainTab = mainBtn.dataset.mainTab;
    else if (subBtn) state.prefs.subTab = subBtn.dataset.subTab;
    else return;
    state.renderLimit = PAGE_SIZE;
    void savePrefs();
    renderEntries();
  });

  el.entriesContainer.addEventListener("click", async (e) => {
    const blurTarget = e.target.closest(".service-blur");
    if (blurTarget && state.prefs.serviceMode) {
      blurTarget.classList.add("revealed");
      return;
    }

    const actionBtn = e.target.closest("button[data-action]");
    const card = e.target.closest(".entry-card");
    if (!actionBtn || !card) return;

    const entry = state.renderedEntries[Number(card.dataset.idx)];
    if (!entry) return;

    const { item, lockId, locked } = entry;
    const isCookies = state.prefs.mainTab === "cookies";
    const type = isCookies ? "cookies" : "localStorage";
    const titleText = isCookies ? item.name : item.key;

    if (actionBtn.dataset.action === "copy") {
      await navigator.clipboard.writeText(String(item.value ?? ""));
      showStatus(`Copied value for "${titleText}".`);
    } else if (actionBtn.dataset.action === "edit") {
      openEntryModal("edit", item, locked);
    } else if (actionBtn.dataset.action === "lock") {
      await setLocked(type, lockId, !locked);
      showStatus(`${!locked ? "Locked" : "Unlocked"} "${titleText}".`);
      renderEntries();
    } else if (actionBtn.dataset.action === "delete") {
      if (locked) return showStatus(`Blocked: "${titleText}" is locked and cannot be deleted.`, true);
      if (isCookies) {
        await chrome.cookies.remove({ url: cookieUrlFromParts(item.domain, item.path, item.secure), name: item.name });
      } else {
        await runOnOriginTabs(item.origin, (k) => window.localStorage.removeItem(k), [item.key]);
      }
      showStatus(`Deleted "${titleText}".`);
      await refreshAllData();
    }
  });

  el.addEntryBtn.addEventListener("click", () => openEntryModal("add"));
  el.closeModalBtn.addEventListener("click", () => el.entryModal.close());
  el.cancelModalBtn.addEventListener("click", () => el.entryModal.close());
  el.entryForm.addEventListener("submit", handleEntryFormSubmit);
  el.deleteAllBtn.addEventListener("click", handleDeleteAllUnlocked);
  el.exportBtn.addEventListener("click", handleExport);
  el.importFileInput.addEventListener("change", (e) => handleImportFile(e.target.files?.[0]));
}

async function init() {
  const querySite = new URLSearchParams(window.location.search).get("site") || "";
  const stored = await chrome.storage.local.get([
    SHARED_KEYS.prefs,
    SHARED_KEYS.locks,
    SHARED_KEYS.customCss,
    SHARED_KEYS.fontLibrary,
    SHARED_KEYS.selectedFontId
  ]);

  state.prefs = { ...DEFAULT_PREFS, ...(stored[SHARED_KEYS.prefs] || {}) };
  if (querySite) state.prefs.targetSite = querySite;

  state.lockSets = {
    cookies: new Set(Array.isArray(stored[SHARED_KEYS.locks]?.cookies) ? stored[SHARED_KEYS.locks].cookies : []),
    localStorage: new Set(Array.isArray(stored[SHARED_KEYS.locks]?.localStorage) ? stored[SHARED_KEYS.locks].localStorage : [])
  };

  el.targetSiteInput.value = state.prefs.targetSite || "";
  el.hideLockedCheckbox.checked = Boolean(state.prefs.hideLocked);
  applyThemeToDocument(state.prefs.theme, stored[SHARED_KEYS.customCss] || "");
  applyFontToDocument(stored[SHARED_KEYS.fontLibrary], stored[SHARED_KEYS.selectedFontId]);
  bindEvents();
  await refreshAllData();
}

init();
