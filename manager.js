import {
  SHARED_KEYS,
  DEFAULT_PREFS,
  normalizeHost,
  readFileAsText,
  applyThemeToDocument,
  applyFontToDocument
} from "./shared.mjs";

const state = {
  prefs: { ...DEFAULT_PREFS },
  locks: {
    cookies: [],
    localStorage: []
  },
  cookies: [],
  localStorageEntries: [],
  readableTabIds: new Set(),
  searchQuery: "",
  editingContext: null
};

const el = {
  customThemeStyle: document.getElementById("custom-theme-style"),
  customFontStyle: document.getElementById("custom-font-style"),
  advancedOptionsBtn: document.getElementById("advancedOptionsBtn"),
  advancedOptionsPanel: document.getElementById("advancedOptionsPanel"),
  hideLockedCheckbox: document.getElementById("hideLockedCheckbox"),
  targetSiteInput: document.getElementById("targetSiteInput"),
  useOpenTabBtn: document.getElementById("useOpenTabBtn"),
  refreshBtn: document.getElementById("refreshBtn"),
  statusBanner: document.getElementById("statusBanner"),
  diagnosticsBox: document.getElementById("diagnosticsBox"),
  searchInput: document.getElementById("searchInput"),
  mainTabs: Array.from(document.querySelectorAll(".main-tab")),
  subTabs: Array.from(document.querySelectorAll(".sub-tab")),
  subTabAll: document.getElementById("subTabAll"),
  cookiesCountBadge: document.getElementById("cookiesCountBadge"),
  lsCountBadge: document.getElementById("lsCountBadge"),
  entriesContainer: document.getElementById("entriesContainer"),
  addEntryBtn: document.getElementById("addEntryBtn"),
  exportBtn: document.getElementById("exportBtn"),
  importFileInput: document.getElementById("importFileInput"),
  lockSummaryText: document.getElementById("lockSummaryText"),
  deleteAllBtn: document.getElementById("deleteAllBtn"),
  entryModal: document.getElementById("entryModal"),
  entryForm: document.getElementById("entryForm"),
  modalTitle: document.getElementById("modalTitle"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  cancelModalBtn: document.getElementById("cancelModalBtn"),
  modalDomainLabel: document.getElementById("modalDomainLabel"),
  modalDomainInput: document.getElementById("modalDomainInput"),
  modalNameLabel: document.getElementById("modalNameLabel"),
  modalNameInput: document.getElementById("modalNameInput"),
  modalValueInput: document.getElementById("modalValueInput"),
  cookieExtraFields: document.getElementById("cookieExtraFields"),
  modalPathInput: document.getElementById("modalPathInput"),
  modalSameSiteInput: document.getElementById("modalSameSiteInput"),
  modalSecureInput: document.getElementById("modalSecureInput"),
  modalHttpOnlyInput: document.getElementById("modalHttpOnlyInput"),
  modalLockInput: document.getElementById("modalLockInput"),
  tabPickerModal: document.getElementById("tabPickerModal"),
  closeTabPickerBtn: document.getElementById("closeTabPickerBtn"),
  openTabsList: document.getElementById("openTabsList")
};

function showStatus(message, isError = false) {
  if (!el.statusBanner) return;
  if (!message) {
    el.statusBanner.textContent = "";
    el.statusBanner.classList.remove("visible");
    return;
  }
  el.statusBanner.textContent = message;
  el.statusBanner.style.borderColor = isError ? "var(--danger)" : "var(--border-color)";
  el.statusBanner.style.color = isError ? "var(--danger)" : "var(--text-secondary)";
  el.statusBanner.classList.add("visible");
}

function setDiagnostics(text) {
  if (el.diagnosticsBox) {
    el.diagnosticsBox.textContent = text;
  }
}

function attachTapToReveal(element) {
  if (!element) return;
  element.classList.remove("revealed");
  element.classList.add("service-blur");
  if (!element.dataset.blurBound) {
    element.dataset.blurBound = "1";
    element.addEventListener("click", () => {
      if (state.prefs.serviceMode && element.classList.contains("service-blur")) {
        element.classList.add("revealed");
      }
    });
  }
}

function clearBlur(element) {
  if (!element) return;
  element.classList.remove("service-blur", "revealed");
}

function applyServiceModeBlur() {
  const enabled = Boolean(state.prefs.serviceMode);
  if (enabled) {
    attachTapToReveal(el.targetSiteInput);
  } else {
    clearBlur(el.targetSiteInput);
  }
}

function getBaseDomain(host) {
  if (!host) return "";
  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 2) return host;
  const last = parts[parts.length - 1];
  const secondLast = parts[parts.length - 2];
  if (
    last.length === 2 &&
    ["co", "com", "org", "net", "gov", "ac"].includes(secondLast) &&
    parts.length >= 3
  ) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

function cookieLockKey(cookie) {
  const domain = (cookie.domain || "").replace(/^\./, "").toLowerCase();
  const path = cookie.path || "/";
  return `${domain}|${path}|${cookie.name}`;
}

function lsLockKey(entry) {
  return `${(entry.origin || "").toLowerCase()}|${entry.key}`;
}

function isLocked(type, lockId) {
  const list = type === "cookies" ? state.locks.cookies : state.locks.localStorage;
  return list.includes(lockId);
}

async function setLocked(type, lockId, locked) {
  const key = type === "cookies" ? "cookies" : "localStorage";
  const currentSet = new Set(state.locks[key]);
  if (locked) {
    currentSet.add(lockId);
  } else {
    currentSet.delete(lockId);
  }
  state.locks[key] = Array.from(currentSet);
  await chrome.storage.local.set({ [SHARED_KEYS.locks]: state.locks });
}

async function savePrefs() {
  await chrome.storage.local.set({ [SHARED_KEYS.prefs]: state.prefs });
}

async function loadCookies() {
  const all = await chrome.cookies.getAll({});
  state.cookies = all.map((c) => ({
    ...c,
    domain: (c.domain || "").replace(/^\./, "").toLowerCase(),
    path: c.path || "/"
  }));
}

function readPageLocalStorage() {
  const items = [];
  let storageError = "";
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k !== null) {
        items.push({
          key: k,
          value: String(storage.getItem(k) ?? "")
        });
      }
    }
  } catch (err) {
    storageError = err instanceof Error ? err.message : String(err);
  }
  return {
    origin: window.location.origin,
    host: window.location.hostname.toLowerCase(),
    items,
    storageError
  };
}

async function loadLocalStorageFromTabs() {
  const tabs = await chrome.tabs.query({});
  const webTabs = tabs.filter((t) => t.id && t.url && /^https?:\/\//i.test(t.url));
  const collected = [];
  const readableIds = new Set();
  const diagLines = [
    `Browser UA: ${navigator.userAgent}`,
    `Total tabs: ${tabs.length} | HTTP(S) tabs: ${webTabs.length}`
  ];
  let scriptErrors = 0;

  for (const tab of webTabs) {
    let payload = null;
    let isoErr = "";
    let mainErr = "";

    try {
      const isoRes = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: readPageLocalStorage
      });
      payload = isoRes && isoRes[0] ? isoRes[0].result : null;
    } catch (err) {
      isoErr = err instanceof Error ? err.message : String(err);
      scriptErrors += 1;
    }

    if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
      try {
        const mainRes = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: "MAIN",
          func: readPageLocalStorage
        });
        const mainPayload = mainRes && mainRes[0] ? mainRes[0].result : null;
        if (mainPayload && Array.isArray(mainPayload.items) && mainPayload.items.length > 0) {
          payload = mainPayload;
          isoErr = "";
        } else if (!payload && mainPayload) {
          payload = mainPayload;
        }
      } catch (err) {
        mainErr = err instanceof Error ? err.message : String(err);
      }
    }

    const itemCount = payload && Array.isArray(payload.items) ? payload.items.length : 0;
    const hostLabel = normalizeHost(tab.url) || tab.url;
    const errText = payload?.storageError || mainErr || isoErr;

    if (errText) {
      diagLines.push(`• [ERR] ${hostLabel}: ${errText}`);
    } else {
      if (payload) {
        readableIds.add(tab.id);
      }
      diagLines.push(`• [OK] ${hostLabel}: ${itemCount} key(s)`);
    }

    if (payload && Array.isArray(payload.items)) {
      for (const item of payload.items) {
        collected.push({
          origin: payload.origin || new URL(tab.url).origin,
          host: (payload.host || new URL(tab.url).hostname).toLowerCase(),
          tabId: tab.id,
          key: item.key,
          value: item.value
        });
      }
    }
  }

  state.readableTabIds = readableIds;
  state.localStorageEntries = collected;
  diagLines.push(`Total LS entries read: ${collected.length}`);
  setDiagnostics(diagLines.join("\n"));

  if (collected.length === 0 && webTabs.length > 0 && scriptErrors > 0) {
    showStatus("Some tabs could not be read due to browser script restrictions. Check Diagnostics.", true);
  }
}
function matchesDomainScope(itemHost, targetHost, baseDomain, subTab) {
  if (subTab === "all") return true;
  if (!targetHost) return false;

  const isDirectOrRootMatch =
    itemHost === targetHost ||
    itemHost.endsWith(`.${targetHost}`) ||
    (baseDomain && (itemHost === baseDomain || itemHost.endsWith(`.${baseDomain}`)));

  if (subTab === "current") {
    return isDirectOrRootMatch;
  }
  if (subTab === "subdomains") {
    return isDirectOrRootMatch && itemHost !== targetHost && itemHost !== baseDomain;
  }
  return true;
}

function filterBySubTab(entries, getHostFn, type) {
  const targetHost = normalizeHost(getEffectiveTargetSite());
  const baseDomain = getBaseDomain(targetHost);
  const q = state.searchQuery.trim().toLowerCase();

  return entries.filter((item) => {
    const itemHost = (getHostFn(item) || "").toLowerCase();
    if (!matchesDomainScope(itemHost, targetHost, baseDomain, state.prefs.subTab)) {
      return false;
    }

    if (state.prefs.hideLocked) {
      const lockId = type === "cookies" ? cookieLockKey(item) : lsLockKey(item);
      if (isLocked(type, lockId)) {
        return false;
      }
    }

    if (!q) return true;
    return JSON.stringify(item).toLowerCase().includes(q);
  });
}

function getVisibleEntries() {
  if (state.prefs.mainTab === "cookies") {
    return filterBySubTab(state.cookies, (c) => c.domain, "cookies");
  }
  return filterBySubTab(state.localStorageEntries, (ls) => ls.host, "localStorage");
}

function cookieUrlFromParts(domain, path, secure) {
  const cleanHost = domain.replace(/^\./, "");
  const cleanPath = path && path.startsWith("/") ? path : "/";
  const scheme = secure ? "https" : "http";
  return `${scheme}://${cleanHost}${cleanPath}`;
}

async function deleteCookieSafe(cookie) {
  const lockId = cookieLockKey(cookie);
  if (isLocked("cookies", lockId)) {
    showStatus(`Blocked: Cookie "${cookie.name}" is locked and cannot be deleted.`, true);
    return false;
  }
  const url = cookieUrlFromParts(cookie.domain, cookie.path, cookie.secure);
  await chrome.cookies.remove({ url, name: cookie.name });
  return true;
}

async function deleteLocalStorageSafe(entry) {
  const lockId = lsLockKey(entry);
  if (isLocked("localStorage", lockId)) {
    showStatus(`Blocked: Local Storage key "${entry.key}" is locked and cannot be deleted.`, true);
    return false;
  }

  const tabs = await chrome.tabs.query({});
  const matchingTabs = tabs.filter((t) => {
    if (!t.id || !t.url || !/^https?:\/\//i.test(t.url)) return false;
    try {
      return new URL(t.url).origin === entry.origin;
    } catch {
      return false;
    }
  });

  for (const tab of matchingTabs) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (k) => {
          window.localStorage.removeItem(k);
        },
        args: [entry.key]
      });
    } catch {
      // Ignore inaccessible tab
    }
  }
  return true;
}

async function upsertLocalStorageEntry(originInput, key, value) {
  const normalizedOrigin = /^https?:\/\//i.test(originInput.trim())
    ? new URL(originInput.trim()).origin
    : `https://${normalizeHost(originInput)}`;

  const tabs = await chrome.tabs.query({});
  const matchingTabs = tabs.filter((t) => {
    if (!t.id || !t.url || !/^https?:\/\//i.test(t.url)) return false;
    try {
      return new URL(t.url).origin === normalizedOrigin;
    } catch {
      return false;
    }
  });

  if (matchingTabs.length === 0) {
    throw new Error(`Open a tab on ${normalizedOrigin} first so Local Storage can be written.`);
  }

  for (const tab of matchingTabs) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (k, v) => {
        window.localStorage.setItem(k, v);
      },
      args: [key, value]
    });
  }
}

function updateTabLabels() {
  const isCookies = state.prefs.mainTab === "cookies";
  el.mainTabs.forEach((btn) => {
    const active = btn.dataset.mainTab === state.prefs.mainTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  el.subTabs.forEach((btn) => {
    const active = btn.dataset.subTab === state.prefs.subTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  el.subTabAll.textContent = isCookies ? "All Cookies" : "All Local Storage";
  el.addEntryBtn.textContent = isCookies ? "+ Add Cookie" : "+ Add Local Storage";
  el.cookiesCountBadge.textContent = String(state.cookies.length);
  el.lsCountBadge.textContent = String(state.localStorageEntries.length);
}

function renderEntries() {
  updateTabLabels();
  applyServiceModeBlur();

  const isCookies = state.prefs.mainTab === "cookies";
  const allScopeEntries = isCookies
    ? filterBySubTab(state.cookies, (c) => c.domain, "cookies")
    : filterBySubTab(state.localStorageEntries, (ls) => ls.host, "localStorage");

  const lockedCount = allScopeEntries.filter((item) =>
    isCookies
      ? isLocked("cookies", cookieLockKey(item))
      : isLocked("localStorage", lsLockKey(item))
  ).length;

  const visible = getVisibleEntries();
  el.lockSummaryText.textContent = `${lockedCount} locked`;
  el.entriesContainer.innerHTML = "";

  if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    if (state.prefs.subTab !== "all" && !normalizeHost(getEffectiveTargetSite())) {
      empty.textContent = "Open Advanced Options to enter a site URL/domain or pick an open tab.";
    } else if (state.prefs.hideLocked && lockedCount > 0) {
      empty.textContent = `All ${lockedCount} matching entry/entries are locked and currently hidden.`;
    } else {
      empty.textContent = "No matching entries found for this view.";
    }
    el.entriesContainer.appendChild(empty);
    return;
  }

  for (const item of visible) {
    const lockId = isCookies ? cookieLockKey(item) : lsLockKey(item);
    const locked = isLocked(isCookies ? "cookies" : "localStorage", lockId);
    const titleText = isCookies ? item.name : item.key;
    const scopeText = isCookies ? `${item.domain}${item.path}` : item.origin;

    const card = document.createElement("article");
    card.className = `entry-card${locked ? " is-locked" : ""}`;

    const top = document.createElement("div");
    top.className = "entry-top";

    const meta = document.createElement("div");
    meta.className = "entry-meta";

    const nameEl = document.createElement("span");
    nameEl.className = "entry-name";
    nameEl.textContent = titleText;
    nameEl.title = titleText;

    const domainBadge = document.createElement("span");
    domainBadge.className = "badge";
    domainBadge.textContent = scopeText;
    domainBadge.title = scopeText;

    meta.appendChild(nameEl);
    meta.appendChild(domainBadge);

    if (locked) {
      const lockBadge = document.createElement("span");
      lockBadge.className = "badge badge-lock";
      lockBadge.textContent = "LOCKED";
      meta.appendChild(lockBadge);
    }

    const actions = document.createElement("div");
    actions.className = "entry-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-secondary btn-sm";
    copyBtn.textContent = "Copy Value";
    copyBtn.addEventListener("click", async () => {
      await navigator.clipboard.writeText(String(item.value ?? ""));
      showStatus(`Copied value for "${titleText}".`);
    });

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openEntryModal("edit", item, locked));

    const lockBtn = document.createElement("button");
    lockBtn.type = "button";
    lockBtn.className = "btn btn-secondary btn-sm";
    lockBtn.textContent = locked ? "Unlock" : "Lock";
    lockBtn.addEventListener("click", async () => {
      await setLocked(isCookies ? "cookies" : "localStorage", lockId, !locked);
      showStatus(`${!locked ? "Locked" : "Unlocked"} "${titleText}".`);
      renderEntries();
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-sm";
    deleteBtn.textContent = "Delete";
    deleteBtn.disabled = locked;
    deleteBtn.title = locked ? "Locked entries cannot be deleted" : "Delete entry";
    deleteBtn.addEventListener("click", async () => {
      if (locked) {
        showStatus(`Blocked: "${titleText}" is locked and cannot be deleted.`, true);
        return;
      }
      const removed = isCookies ? await deleteCookieSafe(item) : await deleteLocalStorageSafe(item);
      if (removed) {
        showStatus(`Deleted "${titleText}".`);
        await refreshAllData();
      }
    });

    actions.appendChild(copyBtn);
    actions.appendChild(editBtn);
    actions.appendChild(lockBtn);
    actions.appendChild(deleteBtn);

    const valPre = document.createElement("pre");
    valPre.className = "entry-value";
    valPre.textContent = String(item.value ?? "");

    if (state.prefs.serviceMode) {
      attachTapToReveal(nameEl);
      attachTapToReveal(domainBadge);
      attachTapToReveal(valPre);
    }

    top.appendChild(meta);
    top.appendChild(actions);
    card.appendChild(top);
    card.appendChild(valPre);
    el.entriesContainer.appendChild(card);
  }
}

function openEntryModal(mode, existing = null, existingLocked = false) {
  const isCookies = state.prefs.mainTab === "cookies";
  state.editingContext = {
    mode,
    type: isCookies ? "cookies" : "localStorage",
    original: existing
  };

  el.modalTitle.textContent =
    mode === "edit"
      ? isCookies ? "Edit Cookie" : "Edit Local Storage Entry"
      : isCookies ? "Add Cookie" : "Add Local Storage Entry";

  el.modalDomainLabel.textContent = isCookies ? "Domain" : "Origin URL";
  el.modalNameLabel.textContent = isCookies ? "Cookie Name" : "Key";
  el.cookieExtraFields.style.display = isCookies ? "grid" : "none";

  if (mode === "edit" && existing) {
    el.modalDomainInput.value = isCookies ? existing.domain : existing.origin;
    el.modalNameInput.value = isCookies ? existing.name : existing.key;
    el.modalValueInput.value = existing.value ?? "";
    el.modalLockInput.checked = Boolean(existingLocked);
    if (isCookies) {
      el.modalPathInput.value = existing.path || "/";
      el.modalSameSiteInput.value = existing.sameSite || "lax";
      el.modalSecureInput.checked = Boolean(existing.secure);
      el.modalHttpOnlyInput.checked = Boolean(existing.httpOnly);
    }
  } else {
    const defaultHost = normalizeHost(state.prefs.targetSite) || "example.com";
    el.modalDomainInput.value = isCookies ? defaultHost : `https://${defaultHost}`;
    el.modalNameInput.value = "";
    el.modalValueInput.value = "";
    el.modalLockInput.checked = false;
    if (isCookies) {
      el.modalPathInput.value = "/";
      el.modalSameSiteInput.value = "lax";
      el.modalSecureInput.checked = true;
      el.modalHttpOnlyInput.checked = false;
    }
  }

  el.entryModal.showModal();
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
      const secure = el.modalSecureInput.checked;
      const httpOnly = el.modalHttpOnlyInput.checked;
      const sameSite = el.modalSameSiteInput.value;

      if (mode === "edit" && original && (original.name !== nameOrKey || original.domain !== host || original.path !== path)) {
        const oldUrl = cookieUrlFromParts(original.domain, original.path, original.secure);
        await chrome.cookies.remove({ url: oldUrl, name: original.name });
      }

      const setDetails = {
        url: cookieUrlFromParts(host, path, secure),
        name: nameOrKey,
        value,
        path,
        secure,
        httpOnly,
        sameSite
      };
      if (sameSite === "no_restriction") {
        setDetails.secure = true;
      }

      await chrome.cookies.set(setDetails);
      const newLockId = cookieLockKey({ domain: host, path, name: nameOrKey });
      await setLocked("cookies", newLockId, wantLocked);
    } else {
      const normalizedOrigin = /^https?:\/\//i.test(domainOrOrigin)
        ? new URL(domainOrOrigin).origin
        : `https://${normalizeHost(domainOrOrigin)}`;

      if (mode === "edit" && original && (original.key !== nameOrKey || original.origin !== normalizedOrigin)) {
        await deleteLocalStorageSafe(original);
      }

      await upsertLocalStorageEntry(normalizedOrigin, nameOrKey, value);
      const newLockId = lsLockKey({ origin: normalizedOrigin, key: nameOrKey });
      await setLocked("localStorage", newLockId, wantLocked);
    }

    el.entryModal.close();
    showStatus(`Saved "${nameOrKey}".`);
    await refreshAllData();
  } catch (err) {
    showStatus(err instanceof Error ? err.message : "Failed to save entry.", true);
  }
}

async function handleDeleteAllUnlocked() {
  const isCookies = state.prefs.mainTab === "cookies";
  const visible = getVisibleEntries();
  let deleted = 0;
  let skippedLocked = 0;

  for (const item of visible) {
    const lockId = isCookies ? cookieLockKey(item) : lsLockKey(item);
    if (isLocked(isCookies ? "cookies" : "localStorage", lockId)) {
      skippedLocked += 1;
      continue;
    }
    const ok = isCookies ? await deleteCookieSafe(item) : await deleteLocalStorageSafe(item);
    if (ok) deleted += 1;
  }

  await refreshAllData();
  showStatus(
    `Deleted ${deleted} unlocked ${isCookies ? "cookie(s)" : "local storage entry/entries"}. ${
      skippedLocked > 0 ? `${skippedLocked} locked item(s) preserved.` : ""
    }`
  );
}
function handleExport() {
  const payload = {
    exportedAt: new Date().toISOString(),
    targetSite: state.prefs.targetSite,
    locks: state.locks,
    cookies: state.cookies,
    localStorage: state.localStorageEntries
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `storage-cookie-export-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showStatus("Exported JSON snapshot.");
}

async function handleImportFile(file) {
  if (!file) return;
  try {
    const text = await readFileAsText(file);
    const data = JSON.parse(text);

    if (data.locks && typeof data.locks === "object") {
      state.locks = {
        cookies: Array.from(new Set([...(state.locks.cookies || []), ...(data.locks.cookies || [])])),
        localStorage: Array.from(new Set([...(state.locks.localStorage || []), ...(data.locks.localStorage || [])]))
      };
      await chrome.storage.local.set({ [SHARED_KEYS.locks]: state.locks });
    }

    if (Array.isArray(data.cookies)) {
      for (const c of data.cookies) {
        if (!c || !c.domain || !c.name) continue;
        const host = normalizeHost(c.domain);
        const path = c.path || "/";
        const secure = Boolean(c.secure);
        await chrome.cookies.set({
          url: cookieUrlFromParts(host, path, secure),
          name: c.name,
          value: String(c.value ?? ""),
          path,
          secure,
          httpOnly: Boolean(c.httpOnly),
          sameSite: c.sameSite || "lax"
        });
      }
    }

    if (Array.isArray(data.localStorage)) {
      for (const ls of data.localStorage) {
        if (!ls || !ls.origin || !ls.key) continue;
        try {
          await upsertLocalStorageEntry(ls.origin, ls.key, String(ls.value ?? ""));
        } catch {
          // Ignore tabs that aren't open
        }
      }
    }

    await refreshAllData();
    showStatus("Imported entries and lock states.");
  } catch (err) {
    showStatus(err instanceof Error ? err.message : "Invalid import file.", true);
  } finally {
    el.importFileInput.value = "";
  }
}

async function openTabPicker() {
  if (state.readableTabIds.size === 0) {
    await loadLocalStorageFromTabs();
  }

  const tabs = await chrome.tabs.query({});
  const webTabs = tabs.filter(
    (t) => t.id && t.url && /^https?:\/\//i.test(t.url) && state.readableTabIds.has(t.id)
  );
  el.openTabsList.innerHTML = "";

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "tab-pick-item";

  const resetTitle = document.createElement("div");
  resetTitle.className = "tab-pick-title";
  resetTitle.textContent = "Default (Clear Target Site)";

  const resetSub = document.createElement("div");
  resetSub.className = "tab-pick-url";
  resetSub.textContent = "Unset active site URL / domain";

  resetBtn.append(resetTitle, resetSub);
  resetBtn.addEventListener("click", async () => {
    state.prefs.targetSite = "";
    el.targetSiteInput.value = "";
    applyServiceModeBlur();
    await savePrefs();
    await chrome.runtime.sendMessage({ action: "setLastActiveTabUrl", url: "" });
    el.tabPickerModal.close();
    await refreshAllData();
    showStatus("Cleared target site back to default.");
  });

  el.openTabsList.append(resetBtn);

  if (webTabs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No readable open HTTP/HTTPS tabs found.";
    el.openTabsList.appendChild(empty);
  } else {
    for (const tab of webTabs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab-pick-item";
      btn.title = `${tab.title || tab.url} — ${tab.url}`;

      const titleDiv = document.createElement("div");
      titleDiv.className = "tab-pick-title";
      titleDiv.textContent = tab.title || tab.url;

      const urlDiv = document.createElement("div");
      urlDiv.className = "tab-pick-url";
      urlDiv.textContent = tab.url;

      btn.append(titleDiv, urlDiv);

      btn.addEventListener("click", async () => {
        state.prefs.targetSite = tab.url;
        state.prefs.subTab = "current";
        el.targetSiteInput.value = tab.url;
        applyServiceModeBlur();
        await savePrefs();
        await chrome.runtime.sendMessage({ action: "setLastActiveTabUrl", url: tab.url });
        el.tabPickerModal.close();
        await refreshAllData();
        showStatus(`Selected site: ${normalizeHost(tab.url)}`);
      });
      el.openTabsList.appendChild(btn);
    }
  }

  el.tabPickerModal.showModal();
}

function getEffectiveTargetSite() {
  const isAdvancedOpen = Boolean(el.advancedOptionsPanel && !el.advancedOptionsPanel.hidden);
  return isAdvancedOpen ? state.prefs.targetSite : "";
}

function toggleAdvancedOptions() {
  const isOpen = !el.advancedOptionsPanel.hidden;
  el.advancedOptionsPanel.hidden = isOpen;
  el.advancedOptionsBtn.setAttribute("aria-expanded", String(!isOpen));
  el.advancedOptionsBtn.textContent = !isOpen ? "Advanced Options ▴" : "Advanced Options ▾";
  renderEntries();
}

async function refreshAllData() {
  await Promise.all([loadCookies(), loadLocalStorageFromTabs()]);
  renderEntries();
}

function bindEvents() {
  el.advancedOptionsBtn.addEventListener("click", toggleAdvancedOptions);

  el.hideLockedCheckbox.addEventListener("change", async () => {
    state.prefs.hideLocked = el.hideLockedCheckbox.checked;
    await savePrefs();
    renderEntries();
  });

  el.targetSiteInput.addEventListener("change", async () => {
    state.prefs.targetSite = el.targetSiteInput.value.trim();
    applyServiceModeBlur();
    await savePrefs();
    renderEntries();
  });

  el.useOpenTabBtn.addEventListener("click", openTabPicker);
  el.closeTabPickerBtn.addEventListener("click", () => el.tabPickerModal.close());
  el.refreshBtn.addEventListener("click", refreshAllData);

  el.searchInput.addEventListener("input", () => {
    state.searchQuery = el.searchInput.value;
    renderEntries();
  });

  el.mainTabs.forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.prefs.mainTab = btn.dataset.mainTab;
      await savePrefs();
      renderEntries();
    });
  });

  el.subTabs.forEach((btn) => {
    btn.addEventListener("click", async () => {
      state.prefs.subTab = btn.dataset.subTab;
      await savePrefs();
      renderEntries();
    });
  });

  el.addEntryBtn.addEventListener("click", () => openEntryModal("add"));
  el.closeModalBtn.addEventListener("click", () => el.entryModal.close());
  el.cancelModalBtn.addEventListener("click", () => el.entryModal.close());
  el.entryForm.addEventListener("submit", handleEntryFormSubmit);

  el.deleteAllBtn.addEventListener("click", handleDeleteAllUnlocked);
  el.exportBtn.addEventListener("click", handleExport);
  el.importFileInput.addEventListener("change", (e) => handleImportFile(e.target.files && e.target.files[0]));
}

async function init() {
  const urlParams = new URLSearchParams(window.location.search);
  const querySite = urlParams.get("site") || "";

  const stored = await chrome.storage.local.get([
    SHARED_KEYS.prefs,
    SHARED_KEYS.locks,
    SHARED_KEYS.customCss,
    SHARED_KEYS.fontLibrary,
    SHARED_KEYS.selectedFontId
  ]);

  state.prefs = {
    ...DEFAULT_PREFS,
    ...(stored[SHARED_KEYS.prefs] || {})
  };
  if (querySite) {
    state.prefs.targetSite = querySite;
  }

  state.locks = {
    cookies: Array.isArray(stored[SHARED_KEYS.locks]?.cookies) ? stored[SHARED_KEYS.locks].cookies : [],
    localStorage: Array.isArray(stored[SHARED_KEYS.locks]?.localStorage) ? stored[SHARED_KEYS.locks].localStorage : []
  };

  el.targetSiteInput.value = state.prefs.targetSite || "";
  el.hideLockedCheckbox.checked = Boolean(state.prefs.hideLocked);
  applyServiceModeBlur();
  applyThemeToDocument(state.prefs.theme, stored[SHARED_KEYS.customCss] || "");
  applyFontToDocument(stored[SHARED_KEYS.fontLibrary], stored[SHARED_KEYS.selectedFontId]);
  bindEvents();
  await refreshAllData();
}

init();
