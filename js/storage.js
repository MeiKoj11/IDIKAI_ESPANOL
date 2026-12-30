/*
  storage.js
  ----------
  Everything the app remembers — themes (folders), words, conjugation
  tables, journal entries, and so on — is synced through the server to
  a real per-user account, so the same data shows up on any device you
  log into. Every function below (getThemes, addWord, etc.) keeps the
  exact same signature it always had; only the two low-level
  readJSON/writeJSON primitives changed, from talking to localStorage
  to talking to an in-memory cache backed by the server.

  How the sync actually works:
    - On page load, a (deliberately synchronous) request to GET
      /api/data fetches this account's entire data blob before any
      other script on the page runs, so every Storage.* call made
      during page setup sees real data immediately — no flash of
      empty state, no need to make every page wait on a promise.
      A synchronous XMLHttpRequest is what makes that possible; it's
      old and technically deprecated, but still works fine for a
      same-origin call like this one, and keeps every other file in
      the app completely unchanged.
    - If that request comes back 401 (not logged in / session
      expired), the browser is redirected straight to login.html
      instead of showing a broken, empty app.
    - Every write (writeJSON) updates the in-memory cache immediately
      (so the rest of the page keeps behaving synchronously, exactly
      like localStorage did) and separately fires off a POST to
      /api/data in the background to persist it. If that fails it keeps
      trying, and a notice says the change isn't saved yet.
*/

let _dataCache = {};
// When the server handed over that data. Sent back with every save, so the
// server can keep words added elsewhere since (see quick-add.html).
let _dataLoadedAt = null;
// Whose data it is, so a page left open can never save into the account of
// someone who has logged in since.
let _account = null;

// Set to true only if every load attempt below fails. This is the
// single most important safety flag in the whole sync system: it used
// to be that a failed load silently left _dataCache as {} and the page
// carried on as if the account had no data at all — meaning the very
// next save (adding one word, one entry, anything) would overwrite the
// real server-side value for that key with just the new item, quietly
// destroying everything else that used to be there. writeJSON() below
// refuses to run at all while this flag is set, so a broken load can
// no longer turn into a destructive write.
let _dataLoadFailed = false;

(function loadAccountData() {
  // A single dropped connection or a brief server restart (e.g. the
  // moment a deploy restarts the service) used to be enough to trigger
  // the data-loss bug described above, so this retries a few times —
  // synchronously, matching the rest of this function's already-
  // documented tradeoff — before concluding the load really failed.
  const MAX_ATTEMPTS = 4;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", "/api/data", false); // synchronous, on purpose — see file header
      xhr.send(null);

      if (xhr.status === 401) {
        const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace(`login.html?return=${returnTo}`);
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        _dataCache = JSON.parse(xhr.responseText || "{}");
        _dataLoadedAt = Number(xhr.getResponseHeader("X-Loaded-At")) || null;
        _account = xhr.getResponseHeader("X-Account");
        return; // success — nothing more to do
      }

      console.warn(`Attempt ${attempt}/${MAX_ATTEMPTS}: could not load your synced data (server returned ${xhr.status}).`);
    } catch (e) {
      console.warn(`Attempt ${attempt}/${MAX_ATTEMPTS}: could not reach the server to load your data.`, e);
    }
  }

  // Every attempt failed. Do NOT let the page continue on with an
  // empty cache — that's exactly what used to silently wipe accounts.
  // Block the page instead and make the failure impossible to miss.
  _dataLoadFailed = true;
  console.error("Could not load your synced data after several attempts — refusing to continue, to protect your saved data.");
  if (typeof document !== "undefined") {
    document.title = "Couldn't load your data";
    document.documentElement.innerHTML =
      '<body style="font-family: system-ui, sans-serif; max-width: 34em; margin: 4em auto; padding: 0 1.5em; line-height: 1.6; color: #221E1C;">' +
      "<h1>Couldn't load your saved data</h1>" +
      "<p>To protect your account, nothing was loaded or changed. This is usually a brief, temporary problem " +
      "(like the server restarting) — waiting a few seconds and reloading almost always fixes it.</p>" +
      '<button onclick="window.location.reload()" style="font-size: 1rem; padding: 0.6em 1.2em; cursor: pointer;">Reload</button>' +
      "</body>";
  }
})();

// Single source of truth for "which languages does this app support" —
// every page's own ?lang= validity check (`langParam === "es" ||
// langParam === "ja"`, scattered across vocab-app.js, writing-app.js,
// grammar-app.js, reading-app.js, speaking-app.js, personal-hub.js)
// should use this instead of its own hardcoded list, so adding a new
// language later is a one-line change here rather than a hunt across
// the whole codebase.
// Spanish-only build: Japanese/French code is kept but switched off here.
// To bring them back, restore ["es", "ja", "fr"].
const SUPPORTED_LANGUAGES = ["es"];

const STORAGE_KEYS = {
  themes: "vocabBank.themes",
  themeTrash: "vocabBank.themeTrash",
  words: "vocabBank.words",
  conjugationTables: "vocabBank.conjugationTables",
  srs: "vocabBank.srs",
  passages: "reading.passages",
  readingFolders: "reading.folders",
  grammarThemes: "grammar.themes",
  grammarNotes: "grammar.notes",
  grammarUnknown: "grammar.unknown",
  grammarBuiltins: "grammar.builtins",
  grammarStarterSeeded: "grammar.starterSeeded",
  conjugationCardsSeeded: "grammar.conjugationCardsSeeded",
  speakingEntries: "speaking.entries",
  writingEntries: "writing.entries",
  writingBooks: "writing.books",
  writingHelperWords: "writing.helperWords",
  writingMistakes: "writing.mistakes",
  personalNotes: "personalHub.notes",
  hubTasks: "hub.tasks",
  hubTaskFolders: "hub.taskFolders",
  hubReminders: "hub.reminders",
  hubNotesText: "hub.notesText",
  quickNotes: "hub.quickNotes",
  meaningOverrides: "vocab.meaningOverrides",
  lookupLater: "vocab.lookupLater",
  sectionLinks: "sections.links",
  sentenceTestSaved: "sentenceTest.saved",
  sentenceTestConjugationMistakes: "sentenceTest.conjugationMistakes",
  conjugationTestSaved: "conjugationTest.saved",
  storageLockerItems: "mainHub.storageLocker",
  classNotebookPages: "mainHub.classNotebookPages",
  classNotebookPlace: "mainHub.classNotebookPlace",
};

function readJSON(key, fallback) {
  return Object.prototype.hasOwnProperty.call(_dataCache, key) ? _dataCache[key] : fallback;
}

// Tracks writes that have been handed to fetch() but not yet confirmed
// saved. This is what makes it safe to click straight to another page
// right after a write (e.g. the starter-folders seeding on Grammar's
// list page, which writes the new folders and then immediately writes
// a separate "already set up" flag) — without this, a fast enough
// navigation could carry the browser away before the first write's
// network request finished, silently losing it while the second write
// (and the page after it) sail through fine.
let _pendingWrites = {}; // key -> { value, failed }
let _failedTries = 0;
let _retryTimer = null;

function writeJSON(key, value) {
  // Belt-and-suspenders on top of the load-retry/hard-block above: if
  // somehow a write is ever attempted while the initial load never
  // actually succeeded, refuse it outright rather than risk persisting
  // a value computed from an incomplete/empty cache.
  if (_dataLoadFailed) {
    console.error(`Refusing to save "${key}" — your data never finished loading, so saving now could overwrite it.`);
    return;
  }
  _dataCache[key] = value;
  _pendingWrites[key] = { value, failed: false };
  _writeCount += 1;
  sendWrite(key);
}

function writeBody(key) {
  return JSON.stringify({ key, value: _pendingWrites[key].value, loadedAt: _dataLoadedAt, account: _account });
}

async function sendWrite(key) {
  const write = _pendingWrites[key];
  let status = 0; // 0 = the server never answered
  try {
    const res = await fetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: writeBody(key),
      signal: AbortSignal.timeout(60000),
    });
    status = res.status;
  } catch (e) {
    console.warn(`Could not save "${key}":`, e);
  }
  if (_pendingWrites[key] !== write) return; // a newer save is on its way
  if (status >= 200 && status < 300) {
    delete _pendingWrites[key];
    if (_failedTries && !hasFailedWrites()) {
      _failedTries = 0;
      clearTimeout(_retryTimer);
      if (document.getElementById("site-notice-save")) showSiteNotice("save", "Everything is saved now.", { closeAfter: 4000 });
    }
    return;
  }
  write.failed = true;
  saveFailed(status);
}

// ---- Saves that failed ----
// Tried again after 2 seconds, then less and less often, for as long as the
// page is open. From the second failure on, a notice says so.
function hasFailedWrites() {
  return Object.values(_pendingWrites).some((write) => write.failed);
}

function retryFailedWrites() {
  clearTimeout(_retryTimer);
  _retryTimer = null;
  Object.keys(_pendingWrites).forEach((key) => {
    if (!_pendingWrites[key].failed) return;
    _pendingWrites[key].failed = false;
    sendWrite(key);
  });
}

function saveFailed(status) {
  if (status === 409) {
    showSiteNotice("save", "Someone else is logged in now, so your last change can't be saved here. Copy anything you need, then reload the page.");
    return;
  }
  if (!_retryTimer) {
    _failedTries += 1;
    _retryTimer = setTimeout(retryFailedWrites, [2000, 5000, 15000][_failedTries - 1] || 30000);
  }
  if (status === 401) {
    showSiteNotice("save", "You've been logged out, so your last change isn't saved. Keep this page open and log in again in a new tab.", {
      label: "Log in",
      run: () => window.open("/login.html", "_blank"),
    });
  } else if (_failedTries > 1) {
    showSiteNotice("save", "Your last change isn't saved yet. Keep this page open: it will keep trying.", { label: "Try now", run: retryFailedWrites });
  }
}

// ---- Notices along the bottom of the page ----
// One per `id`. options: { label, run } for a button, closeAfter in ms.
function showSiteNotice(id, text, options = {}) {
  const old = document.getElementById(`site-notice-${id}`);
  if (old && old.dataset.text === text) return;
  if (old) old.remove();
  const notice = document.createElement("div");
  notice.id = `site-notice-${id}`;
  notice.className = "site-notice";
  notice.dataset.text = text;
  notice.setAttribute("role", options.closeAfter ? "status" : "alert");
  const words = document.createElement("p");
  words.textContent = text;
  notice.appendChild(words);
  const add = (label, className, run) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", run);
    notice.appendChild(btn);
    return btn;
  };
  if (options.run) add(options.label, "site-notice-btn", options.run);
  else add("×", "site-notice-close", () => notice.remove()).setAttribute("aria-label", "Close");
  document.body.appendChild(notice);
  if (options.closeAfter) setTimeout(() => notice.remove(), options.closeAfter);
}

// fetch() for anything that uses AI: says so when this month's is used up,
// since many callers just carry on without an answer.
async function aiFetch(url, options) {
  const res = await fetch(url, options);
  if (res.status === 429 && res.headers.get("X-AI-Limit")) {
    showSiteNotice("ai", "You've used all your AI for this month. It starts again on the 1st. Everything else still works.");
  }
  return res;
}

// ---- Several tabs open at once ----
// Each tab keeps its own copy of the data and saves whole lists back, so a
// tab left open would undo what another one saved. Coming back to a tab
// therefore fetches the latest first. Skipped while this tab still has
// something unsaved, and the answer is dropped if it saved meanwhile.
// Pages can listen for "idikai:refreshed" (detail.previous = the old data).
let _writeCount = 0;

async function refreshFromServer() {
  if (_dataLoadFailed || !(await whenSaved())) return false;
  const before = _writeCount;
  try {
    const res = await fetch("/api/data", { cache: "no-store" });
    if (!res.ok) return false;
    if (_account && res.headers.get("X-Account") !== _account) {
      window.location.reload(); // someone else has logged in since
      return false;
    }
    const fresh = await res.json();
    if (_writeCount !== before) return false;
    const previous = _dataCache;
    _dataCache = fresh;
    _dataLoadedAt = Number(res.headers.get("X-Loaded-At")) || _dataLoadedAt;
    window.dispatchEvent(new CustomEvent("idikai:refreshed", { detail: { previous } }));
    return true;
  } catch (e) {
    return false; // offline: carry on with what this tab has
  }
}

// Resolves true once every save has reached the server, false after 5 s.
async function whenSaved() {
  for (let i = 0; i < 50 && Object.keys(_pendingWrites).length; i++) {
    await new Promise((done) => setTimeout(done, 100));
  }
  return !Object.keys(_pendingWrites).length;
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    retryFailedWrites(); // perhaps after logging in again in another tab
    refreshFromServer();
  });
  window.addEventListener("online", retryFailedWrites);
}

// Last-resort safety net: if the page is being navigated away from or
// closed while a write is still in flight, sendBeacon fires a
// best-effort background request the browser guarantees to actually
// attempt (unlike a normal fetch, which can get cut off mid-navigation).
function flushPendingWrites() {
  Object.keys(_pendingWrites).forEach((key) => {
    try {
      const blob = new Blob([writeBody(key)], { type: "application/json" });
      navigator.sendBeacon("/api/data", blob);
    } catch (e) {
      // Nothing more we can do at this point — the retry-on-fetch-
      // failure path above is the main defense; this is only for the
      // "navigated away mid-request" edge case specifically.
    }
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPendingWrites);
  window.addEventListener("beforeunload", (e) => {
    flushPendingWrites();
    if (_failedTries && Object.keys(_pendingWrites).length) {
      e.preventDefault(); // the browser asks "Leave page?"
      e.returnValue = "";
    }
  });
}

// Called from the topbar's "Log out" button (see topbar.js).
function logout() {
  fetch("/api/logout", { method: "POST" }).finally(() => {
    window.location.href = "login.html";
  });
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---- Themes ----

function getThemes() {
  return readJSON(STORAGE_KEYS.themes, []);
}

function getTheme(themeId) {
  return getThemes().find((t) => t.id === themeId) || null;
}

function addTheme(name, language, parentId, type) {
  const themes = getThemes();
  const normalizedParent = parentId || null;
  // New themes/folders sort to the end of their sibling group by
  // default -- order is just a sort key, renumbered wholesale on drag
  // reorder (see reorderThemes) or nudged by a fraction to slot next
  // to a specific sibling (see copyTheme).
  const siblingOrders = getThemes()
    .filter((t) => (t.parentId || null) === normalizedParent)
    .map((t) => (typeof t.order === "number" ? t.order : 0));
  const nextOrder = siblingOrders.length ? Math.max(...siblingOrders) + 1 : 0;
  const theme = {
    id: uid(),
    name,
    language,
    parentId: normalizedParent,
    type: type || "theme", // "theme" holds vocab directly; "folder" (from
    // the Sort-mode drag "Create a folder" action) only ever groups
    // other themes/folders and has no vocab of its own.
    order: nextOrder,
  };
  themes.push(theme);
  writeJSON(STORAGE_KEYS.themes, themes);
  return theme;
}

function updateTheme(themeId, updates) {
  const themes = getThemes();
  const theme = themes.find((t) => t.id === themeId);
  if (!theme) return null;
  Object.assign(theme, updates);
  writeJSON(STORAGE_KEYS.themes, themes);
  return theme;
}

// Persists a drag-reorder: `orderedIds` is every sibling under
// `parentId`, in its new left-to-right/top-to-bottom order -- each one
// just gets its array index as its new sort key.
function reorderThemes(parentId, orderedIds) {
  const themes = getThemes();
  orderedIds.forEach((id, index) => {
    const theme = themes.find((t) => t.id === id);
    if (theme) theme.order = index;
  });
  writeJSON(STORAGE_KEYS.themes, themes);
}

// ---- Theme folders (nesting) ----
// A theme is both a vocab collection AND a folder that can hold other
// themes underneath it -- parentId is null for a top-level theme (what
// every theme was before nesting existed, so old data needs no
// migration) or another theme's id otherwise. getThemes() itself stays
// a flat list of everything, on purpose -- callers that don't care
// about hierarchy (duplicate-word checks, quiz checkboxes, verb-word
// scanning) still see every theme regardless of depth.

function getChildThemes(parentId, language) {
  const themes = getThemes().filter((t) => (t.parentId || null) === (parentId || null));
  const filtered = language ? themes.filter((t) => t.language === language) : themes;
  return filtered.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
}

// Root-first list of this theme's parent folders, for a breadcrumb trail.
function getThemeAncestors(themeId) {
  const ancestors = [];
  let current = getTheme(themeId);
  const seen = new Set();
  while (current && current.parentId && !seen.has(current.parentId)) {
    seen.add(current.parentId);
    const parent = getTheme(current.parentId);
    if (!parent) break;
    ancestors.unshift(parent);
    current = parent;
  }
  return ancestors;
}

// True if `candidateId` IS `ancestorId`, or lives anywhere underneath
// it -- the check that stops a folder being moved/copied into itself
// or into one of its own sub-folders.
function isThemeDescendantOf(candidateId, ancestorId) {
  let current = getTheme(candidateId);
  const seen = new Set();
  while (current) {
    if (current.id === ancestorId) return true;
    if (!current.parentId || seen.has(current.parentId)) break;
    seen.add(current.parentId);
    current = getTheme(current.parentId);
  }
  return false;
}

function moveTheme(themeId, targetParentId) {
  const normalizedTarget = targetParentId || null;
  if (themeId === normalizedTarget) return { success: false, theme: null, reason: "into-own-descendant" };
  if (normalizedTarget && isThemeDescendantOf(normalizedTarget, themeId)) {
    return { success: false, theme: null, reason: "into-own-descendant" };
  }
  const themes = getThemes();
  const theme = themes.find((t) => t.id === themeId);
  if (!theme) return { success: false, theme: null, reason: "not-found" };
  if ((theme.parentId || null) === normalizedTarget) return { success: false, theme: null, reason: "same-folder" };
  const previousParentId = theme.parentId || null;
  const newSiblingOrders = themes
    .filter((t) => (t.parentId || null) === normalizedTarget && t.id !== theme.id)
    .map((t) => (typeof t.order === "number" ? t.order : 0));
  theme.parentId = normalizedTarget;
  theme.order = newSiblingOrders.length ? Math.max(...newSiblingOrders) + 1 : 0;
  writeJSON(STORAGE_KEYS.themes, themes);
  return { success: true, theme, reason: null, previousParentId };
}

// Deep copy: the theme itself, every word directly inside it, and
// (recursively) every sub-theme underneath with its own words -- so
// copying a folder brings everything inside it along, same as
// duplicating a folder in Finder.
function copyTheme(themeId, targetParentId) {
  const normalizedTarget = targetParentId || null;
  const source = getTheme(themeId);
  if (!source) return { success: false, theme: null, reason: "not-found" };
  if (normalizedTarget && isThemeDescendantOf(normalizedTarget, themeId)) {
    return { success: false, theme: null, reason: "into-own-descendant" };
  }

  function cloneRecursive(theme, newParentId, type) {
    const copy = addTheme(theme.name, theme.language, newParentId, type || theme.type);
    getWords(theme.id).forEach((w) => {
      const { id, createdAt, themeId, ...rest } = w;
      addWord({ themeId: copy.id, ...rest });
    });
    getChildThemes(theme.id).forEach((child) => cloneRecursive(child, copy.id));
    return copy;
  }

  const copy = cloneRecursive(source, normalizedTarget);
  // Placed right next to the original: a small fractional bump on the
  // original's own order sorts it immediately after, without needing
  // to renumber every other sibling.
  if ((source.parentId || null) === normalizedTarget) {
    updateTheme(copy.id, { order: (source.order || 0) + 0.5 });
  }
  return { success: true, theme: copy, reason: null };
}

function renameTheme(themeId, newName) {
  const themes = getThemes();
  const theme = themes.find((t) => t.id === themeId);
  if (!theme) return null;
  theme.name = newName;
  writeJSON(STORAGE_KEYS.themes, themes);
  return theme;
}

// Collects a theme's id plus every sub-theme nested underneath it (at
// any depth) -- the same "everything inside this folder" set that both
// deleting and soft-deleting need.
function collectThemeAndDescendantIds(themeId) {
  const allThemes = getThemes();
  const ids = [themeId];
  for (let i = 0; i < ids.length; i++) {
    allThemes.filter((t) => t.parentId === ids[i]).forEach((child) => ids.push(child.id));
  }
  return ids;
}

// Permanent, immediate removal -- no Recently Removed entry. Used for
// undoing a Copy or a Create-folder from earlier in this same session
// (reversing something that was only just created shouldn't leave 30
// days of trash behind it) -- everyday folder deletion goes through
// deleteTheme/softDeleteTheme below instead.
function hardDeleteTheme(themeId) {
  const deleteSet = new Set(collectThemeAndDescendantIds(themeId));
  const themes = getThemes().filter((t) => !deleteSet.has(t.id));
  writeJSON(STORAGE_KEYS.themes, themes);
  const words = readJSON(STORAGE_KEYS.words, []).filter((w) => !deleteSet.has(w.themeId));
  writeJSON(STORAGE_KEYS.words, words);
}

const THEME_TRASH_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

// Reading the trash also purges anything past its 30-day hold, so
// there's no separate background job needed to actually forget it.
function getThemeTrash() {
  const trash = readJSON(STORAGE_KEYS.themeTrash, []);
  const now = Date.now();
  const kept = trash.filter((entry) => now - entry.removedAt < THEME_TRASH_MAX_AGE_MS);
  if (kept.length !== trash.length) writeJSON(STORAGE_KEYS.themeTrash, kept);
  return kept;
}

// Moves a theme (and everything nested inside it) into the Recently
// Removed area instead of discarding it outright -- restorable for
// about 30 days. Used for both an explicit Delete and a Merge's two
// now-folded-in originals ("reason" distinguishes them for display).
function softDeleteTheme(themeId, reason) {
  const idsToRemove = collectThemeAndDescendantIds(themeId);
  const removeSet = new Set(idsToRemove);

  const allThemes = getThemes();
  const removedThemes = allThemes.filter((t) => removeSet.has(t.id));
  if (removedThemes.length === 0) return { success: false, reason: "not-found" };

  const allWords = readJSON(STORAGE_KEYS.words, []);
  const removedWords = allWords.filter((w) => removeSet.has(w.themeId));

  const trash = readJSON(STORAGE_KEYS.themeTrash, []);
  const entry = {
    id: uid(),
    removedAt: Date.now(),
    reason: reason || "deleted",
    themes: removedThemes,
    words: removedWords,
  };
  trash.push(entry);
  writeJSON(STORAGE_KEYS.themeTrash, trash);

  writeJSON(STORAGE_KEYS.themes, allThemes.filter((t) => !removeSet.has(t.id)));
  writeJSON(STORAGE_KEYS.words, allWords.filter((w) => !removeSet.has(w.themeId)));
  return { success: true, entryId: entry.id };
}

// Delete (the edit-icon menu action) is a soft delete -- restorable
// from Recently Removed, same as a merged-away theme.
function deleteTheme(themeId) {
  softDeleteTheme(themeId, "deleted");
}

// Restores every theme + word a trash entry holds back to the live
// lists, then removes the entry. `targetParentId` (optional) re-homes
// just the top-level restored theme -- its own nested sub-themes keep
// pointing at each other exactly as they did before removal. Left
// unset, it restores under its original parent, or to the top level if
// that parent no longer exists.
function restoreThemeTrashEntry(entryId, targetParentId) {
  const trash = readJSON(STORAGE_KEYS.themeTrash, []);
  const idx = trash.findIndex((e) => e.id === entryId);
  if (idx === -1) return { success: false, reason: "not-found" };
  const entry = trash[idx];

  const themes = getThemes();
  const existingIds = new Set(themes.map((t) => t.id));
  const restoredBatchIds = new Set(entry.themes.map((t) => t.id));
  const topLevelId = entry.themes.length ? entry.themes[0].id : null;

  entry.themes.forEach((t) => {
    if (existingIds.has(t.id)) return; // already present somehow -- don't duplicate
    const restored = { ...t };
    if (t.id === topLevelId && targetParentId !== undefined) {
      restored.parentId = targetParentId || null;
    } else if (restored.parentId && !existingIds.has(restored.parentId) && !restoredBatchIds.has(restored.parentId)) {
      restored.parentId = null; // its original parent is gone and isn't part of this restore
    }
    themes.push(restored);
  });
  writeJSON(STORAGE_KEYS.themes, themes);

  const words = readJSON(STORAGE_KEYS.words, []);
  entry.words.forEach((w) => words.push(w));
  writeJSON(STORAGE_KEYS.words, words);

  trash.splice(idx, 1);
  writeJSON(STORAGE_KEYS.themeTrash, trash);
  return { success: true };
}

// Skips the 30-day wait and forgets a trash entry for good.
function permanentlyDeleteThemeTrashEntry(entryId) {
  const trash = readJSON(STORAGE_KEYS.themeTrash, []).filter((e) => e.id !== entryId);
  writeJSON(STORAGE_KEYS.themeTrash, trash);
}

// Combines two themes (same language, same folder) into one new theme
// holding both their words (exact duplicates skipped), then soft-
// deletes both originals so they're still recoverable from Recently
// Removed -- Merge never touches the session Undo stack, only Recently
// Removed, since it collapses real data rather than just repositioning
// it.
function mergeThemes(themeIdA, themeIdB, mergedName) {
  const a = getTheme(themeIdA);
  const b = getTheme(themeIdB);
  if (!a || !b) return { success: false, reason: "not-found" };
  if (a.language !== b.language) return { success: false, reason: "language-mismatch" };

  const parentId = a.parentId || null;
  const merged = addTheme(mergedName || `${a.name} + ${b.name}`, a.language, parentId);
  updateTheme(merged.id, { order: a.order });

  getWords(a.id).forEach((w) => {
    const { id, createdAt, themeId, ...rest } = w;
    addWord({ themeId: merged.id, ...rest });
  });
  getWords(b.id).forEach((w) => {
    const { id, createdAt, themeId, ...rest } = w;
    if (!isDuplicateWord(merged.id, rest)) addWord({ themeId: merged.id, ...rest });
  });

  softDeleteTheme(a.id, "merged");
  softDeleteTheme(b.id, "merged");

  return { success: true, theme: merged };
}

// ---- Words ----

function getWords(themeId) {
  const words = readJSON(STORAGE_KEYS.words, []);
  return themeId ? words.filter((w) => w.themeId === themeId) : words;
}

function addWord(word) {
  const words = readJSON(STORAGE_KEYS.words, []);
  const entry = { id: uid(), createdAt: Date.now(), ...word };
  words.push(entry);
  writeJSON(STORAGE_KEYS.words, words);
  return entry;
}

function updateWord(wordId, updates) {
  const words = readJSON(STORAGE_KEYS.words, []);
  const word = words.find((w) => w.id === wordId);
  if (!word) return null;
  Object.assign(word, updates);
  writeJSON(STORAGE_KEYS.words, words);
  return word;
}

// Several words changed at once, saved in one write: { wordId: updates }.
function updateWords(updatesById) {
  const words = readJSON(STORAGE_KEYS.words, []);
  words.forEach((w) => {
    if (updatesById[w.id]) Object.assign(w, updatesById[w.id]);
  });
  writeJSON(STORAGE_KEYS.words, words);
}

function deleteWord(wordId) {
  const words = readJSON(STORAGE_KEYS.words, []).filter((w) => w.id !== wordId);
  writeJSON(STORAGE_KEYS.words, words);
}

// Every saved word tagged as a verb with a known conjugation
// class/type — the pool the Grammar conjugation-practice quizzes (and
// the Conjugation Test's "your saved verbs" option) draw from, alongside
// each language's own built-in common-verb list. Japanese words carry
// "verbClass" (godan/ichidan/irregular-*); Spanish/French words carry
// "verbType" (ar/er/ir/re/irregular) — see vocab-app.js's
// pendingVerbInfo. Only words saved (or re-saved) after the relevant
// verb-tagging feature shipped will have these set; older saves are
// silently excluded rather than guessed at.
function getVerbWords(language) {
  const words = readJSON(STORAGE_KEYS.words, []);
  const themeIds = new Set(getThemes().filter((t) => t.language === language).map((t) => t.id));
  return words.filter((w) => themeIds.has(w.themeId) && w.partOfSpeech === "verb" && (w.verbClass || w.verbType));
}

// A flashcard counts as an exact duplicate if both sides match an
// existing word in the same theme, case-insensitively. excludeId lets
// editing a word skip matching against itself.
function isDuplicateWord(themeId, word, excludeId) {
  if (!themeId) return false;
  return getWords(themeId).some(
    (w) =>
      w.id !== excludeId &&
      w.english.trim().toLowerCase() === word.english.trim().toLowerCase() &&
      w.targetLang.trim().toLowerCase() === word.targetLang.trim().toLowerCase()
  );
}

// Returns the saved word, or null if it was a duplicate — callers decide
// how to tell the user (an alert in the Vocab Bank UI, inline text in
// the Reading UI, etc). Used by both the Vocab Bank add-word form and
// the Reading page's "add this looked-up word" button.
function addWordIfNotDuplicate(themeId, word, excludeId) {
  if (isDuplicateWord(themeId, word, excludeId)) return null;
  const saved = addWord({ themeId, ...word });
  // Every "save to vocab" in the app comes through here, so this is where
  // a Spanish verb gets recognised (see verb-recognition.js).
  if (typeof VerbRecognition !== "undefined") VerbRecognition.checkLater(saved.id);
  return saved;
}

// Moves a word to a different theme (e.g. it was filed under the wrong
// one). Refuses if the word would end up an exact duplicate of one
// already in the destination theme. Returns { success, word, reason }
// so the caller can show a clear message either way.
function moveWordToTheme(wordId, targetThemeId) {
  const words = readJSON(STORAGE_KEYS.words, []);
  const word = words.find((w) => w.id === wordId);
  if (!word) return { success: false, word: null, reason: "not-found" };
  if (word.themeId === targetThemeId) return { success: false, word: null, reason: "same-theme" };
  if (isDuplicateWord(targetThemeId, word)) return { success: false, word: null, reason: "duplicate" };
  word.themeId = targetThemeId;
  writeJSON(STORAGE_KEYS.words, words);
  return { success: true, word, reason: null };
}

// Same idea, but leaves the original word in place and adds a new copy
// under the destination theme instead. Same duplicate protection.
function copyWordToTheme(wordId, targetThemeId) {
  const words = readJSON(STORAGE_KEYS.words, []);
  const word = words.find((w) => w.id === wordId);
  if (!word) return { success: false, word: null, reason: "not-found" };
  if (isDuplicateWord(targetThemeId, word)) return { success: false, word: null, reason: "duplicate" };
  const { id, createdAt, themeId, ...rest } = word;
  const entry = addWord({ themeId: targetThemeId, ...rest });
  return { success: true, word: entry, reason: null };
}

// ---- Conjugation tables ----
// One merged table per verb infinitive, so re-saving the same verb
// (e.g. adding more tenses later) updates the existing table instead
// of creating a duplicate.

function getConjugationTables() {
  return readJSON(STORAGE_KEYS.conjugationTables, []);
}

function getConjugationTable(infinitive) {
  return getConjugationTables().find((t) => t.infinitive === infinitive) || null;
}

function saveConjugationTable(newTable) {
  const tables = getConjugationTables();
  const existing = tables.find((t) => t.infinitive === newTable.infinitive);
  if (existing) {
    // Merge: keep any previously-saved tenses/persons, add the new ones.
    existing.forms = Object.assign({}, existing.forms, newTable.forms);
  } else {
    tables.push(newTable);
  }
  writeJSON(STORAGE_KEYS.conjugationTables, tables);
  return getConjugationTable(newTable.infinitive);
}

// ---- Spaced repetition stats ----
// Keyed by an arbitrary "card id" string the app assigns (a word's id,
// or a made-up key like "verb:comer:present:yo" for conjugation drills).

function getSrsStats(cardId) {
  const all = readJSON(STORAGE_KEYS.srs, {});
  return all[cardId] || null;
}

// Spanish words sent from the phone without a meaning: [{ id, spanish, createdAt }]
function getLookupLater() {
  return readJSON(STORAGE_KEYS.lookupLater, []);
}

function removeLookupLater(id) {
  writeJSON(STORAGE_KEYS.lookupLater, getLookupLater().filter((w) => w.id !== id));
}

function getAllSrsStats() {
  return readJSON(STORAGE_KEYS.srs, {});
}

function saveSrsStats(cardId, stats) {
  const all = readJSON(STORAGE_KEYS.srs, {});
  all[cardId] = stats;
  writeJSON(STORAGE_KEYS.srs, all);
}

// ---- Reading passages ----

function getPassages() {
  return readJSON(STORAGE_KEYS.passages, []);
}

function getPassage(passageId) {
  return getPassages().find((p) => p.id === passageId) || null;
}

function addPassage(passage) {
  const passages = readJSON(STORAGE_KEYS.passages, []);
  const entry = { id: uid(), createdAt: Date.now(), ...passage };
  passages.push(entry);
  writeJSON(STORAGE_KEYS.passages, passages);
  return entry;
}

function deletePassage(passageId) {
  const passages = readJSON(STORAGE_KEYS.passages, []).filter((p) => p.id !== passageId);
  writeJSON(STORAGE_KEYS.passages, passages);
}

// Generic merge-update, mirroring updateWord — used so far only by the
// furigana-review feature (persisting the growing list of looked-up
// words/readings onto the passage itself), but written generically in
// case something else needs to patch a passage later.
function updatePassage(passageId, updates) {
  const passages = readJSON(STORAGE_KEYS.passages, []);
  const passage = passages.find((p) => p.id === passageId);
  if (!passage) return null;
  Object.assign(passage, updates);
  writeJSON(STORAGE_KEYS.passages, passages);
  return passage;
}

// ---- Reading folders ----
// Purely organizational — a passage without a folderId is just an
// uncategorized/"random" passage, same as today, so this is additive
// and doesn't change anything for passages saved before folders existed.

function getReadingFolders(language) {
  const folders = readJSON(STORAGE_KEYS.readingFolders, []);
  return language ? folders.filter((f) => f.language === language) : folders;
}

function getReadingFolder(folderId) {
  return getReadingFolders().find((f) => f.id === folderId) || null;
}

function addReadingFolder(name, language) {
  const folders = getReadingFolders();
  const folder = { id: uid(), name, language };
  folders.push(folder);
  writeJSON(STORAGE_KEYS.readingFolders, folders);
  return folder;
}

// ---- Grammar notes ----
// A separate folder/note system from Vocab Bank — folders here are
// grammar concepts ("Reflexive idioms", "Sequence of tenses") rather
// than vocabulary categories, so they get their own namespace instead
// of reusing vocabBank.themes.
//
// Grammar started Spanish-only, so folders saved before the language
// field existed have no "language" property at all — getGrammarThemes()
// treats a missing language as "es" so that old data still shows up
// exactly where it always did instead of vanishing from both lists.

function getGrammarThemes(language) {
  const themes = readJSON(STORAGE_KEYS.grammarThemes, []);
  return language ? themes.filter((t) => (t.language || "es") === language) : themes;
}

function getGrammarTheme(themeId) {
  return getGrammarThemes().find((t) => t.id === themeId) || null;
}

// practiceConcept (optional) tags a folder as matching a recognized
// grammar concept from grammar-concepts.js (e.g. "verb-transitivity") —
// that's what unlocks the "Practice this grammar point" option on the
// folder page. Left null for ordinary, hand-created folders.
function addGrammarTheme(name, language, practiceConcept) {
  const themes = getGrammarThemes();
  const theme = { id: uid(), name, language: language || "es", practiceConcept: practiceConcept || null };
  themes.push(theme);
  writeJSON(STORAGE_KEYS.grammarThemes, themes);
  return theme;
}

function updateGrammarTheme(themeId, updates) {
  const themes = readJSON(STORAGE_KEYS.grammarThemes, []);
  const theme = themes.find((t) => t.id === themeId);
  if (!theme) return null;
  Object.assign(theme, updates);
  writeJSON(STORAGE_KEYS.grammarThemes, themes);
  return theme;
}

// Cascades to every note saved under this folder too, so deleting a
// folder doesn't leave orphaned notes with no folder behind (mirrors
// deleteTheme for Vocab Bank).
function deleteGrammarTheme(themeId) {
  const themes = getGrammarThemes().filter((t) => t.id !== themeId);
  writeJSON(STORAGE_KEYS.grammarThemes, themes);

  const notes = readJSON(STORAGE_KEYS.grammarNotes, []).filter((n) => n.themeId !== themeId);
  writeJSON(STORAGE_KEYS.grammarNotes, notes);
}

// ---- Default "starter" grammar folders ----
// A brand-new Grammar section for a language starts as an intimidating
// blank list — these two always-present starter folders give it some
// initial shape without forcing a rigid taxonomy on everything else;
// the learner can still rename, delete, or add anything on top. Same
// two names for both languages, seeded once per language ever —
// tracked separately from the folders themselves so deleting one on
// purpose doesn't bring it back on the next visit.
const GRAMMAR_STARTER_THEME_NAMES = ["Sentence structures", "Tenses and verb conjugations"];

function ensureDefaultGrammarThemes(language) {
  if (!language) return;
  const seeded = readJSON(STORAGE_KEYS.grammarStarterSeeded, []);
  if (seeded.includes(language)) return;

  const existingNames = new Set(getGrammarThemes(language).map((t) => (t.name || "").toLowerCase()));
  GRAMMAR_STARTER_THEME_NAMES.forEach((name) => {
    if (!existingNames.has(name.toLowerCase())) {
      addGrammarTheme(name, language);
    }
  });

  seeded.push(language);
  writeJSON(STORAGE_KEYS.grammarStarterSeeded, seeded);
}

// ---- Default conjugation-pattern cards (Japanese only) ----
// Four always-present structure cards seeded into "Tenses and verb
// conjugations" the first time a Japanese Grammar folder list loads —
// the four forms building on 言う/思う (and, for potential, a mix of
// irregular/ichidan/godan verbs) so the progression reads as one
// coherent worked example: 言う "to say" -> 言われる "is said" ->
// 言わせる "make someone say" -> 言わせられる "made to say". Unlike a
// normal structure card, these carry practiceType/conjugationForm
// instead of an AI-classified grammarLabel — grammar-app.js uses that
// pair to render the dedicated local conjugation-practice panel
// (ja-conjugator.js) instead of the generic AI "Test me" panel.
function verbExample(target, translation) {
  return { id: uid(), target, translation, checked: true, corrected: target, note: "" };
}

const CONJUGATION_STARTER_CARDS = [
  {
    header: "Potential (可能形)",
    explanation:
      "The \"can do X\" form — says you're able to do something, not that you're doing it. " +
      "Godan verbs shift their final kana to the e-row and add る (飲む -> 飲める); ichidan verbs " +
      "drop る and add られる (食べる -> 食べられる); する becomes できる and 来る becomes 来られる.",
    examples: [
      verbExample("できる", "can do (potential of する)"),
      verbExample("食べられる", "can eat (potential of 食べる)"),
      verbExample("飲める", "can drink (potential of 飲む)"),
    ],
    conjugationForm: "potential",
    level: "Intermediate",
    oneLineSummary: "You're able to do something \u2014 capability, not the act of doing it.",
    meaningNuance:
      "For ichidan verbs the potential form and the passive form are identical (\u98df\u3079\u3089\u308c\u308b can mean either " +
      "\"can eat\" or \"is eaten\") \u2014 only context tells them apart. Godan verbs don't have this problem: " +
      "the e-row shift (\u98f2\u3081\u308b) is unambiguously potential, since passive uses the a-row instead (\u98f2\u307e\u308c\u308b).",
    commonMistakes: [
      "Shifting a godan verb to the wrong row \u2014 e-row (\u3081\u308b) is potential, a-row (\u307e\u308c\u308b) is passive.",
      "Assuming ichidan \u3089\u308c\u308b is always potential when the sentence actually means passive.",
      "Treating \u3059\u308b/\u6765\u308b as regular ichidan verbs instead of using their irregular \u3067\u304d\u308b/\u6765\u3089\u308c\u308b.",
    ],
    formationTable: [
      { group: "Godan", rule: "final -u kana \u2192 e-row + \u308b", example: "\u98f2\u3080 \u2192 \u98f2\u3081\u308b" },
      { group: "Ichidan", rule: "drop \u308b, add \u3089\u308c\u308b", example: "\u98df\u3079\u308b \u2192 \u98df\u3079\u3089\u308c\u308b" },
      { group: "Irregular", rule: "\u3059\u308b \u2192 \u3067\u304d\u308b; \u6765\u308b(\u304f\u308b) \u2192 \u6765\u3089\u308c\u308b(\u3053\u3089\u308c\u308b)", example: "\u3059\u308b \u2192 \u3067\u304d\u308b" },
    ],
    relatedForms: ["passive"],
  },
  {
    header: "Passive (受身形)",
    explanation:
      "Something happens to the subject rather than the subject doing it — e.g. この本は昔書かれた " +
      "(\"this book was written long ago\", no one implied). It can ALSO imply the action affected " +
      "the speaker, often negatively (\"suffering passive\", 迷惑の受身) — e.g. 友達に日記を読まれた " +
      "(\"my friend read my diary [and I'm annoyed]\"). Godan verbs shift to the a-row and add れる " +
      "(言う -> 言われる); ichidan verbs drop る and add られる (the same ending as potential — " +
      "context tells them apart).",
    examples: [verbExample("言われる", "is said (passive of 言う)"), verbExample("思われる", "is thought / it seems (passive of 思う)")],
    conjugationForm: "passive",
    level: "Intermediate",
    oneLineSummary: "Something happens to the subject \u2014 plain passive, or the \"suffering passive\" when it affects them negatively.",
    meaningNuance:
      "Ichidan verbs share the exact \u3089\u308c\u308b ending with Potential (\u98df\u3079\u3089\u308c\u308b = \"can eat\" or \"is eaten\") \u2014 only " +
      "context tells them apart. Passive also has two readings of its own: plain (\u3053\u306e\u672c\u306f\u6614\u66f8\u304b\u308c\u305f, no one implied) " +
      "and \"suffering\" (\u8ff7\u60d1\u306e\u53d7\u8eab), where the subject is negatively affected by someone else's action " +
      "(\u53cb\u9054\u306b\u65e5\u8a18\u3092\u8aad\u307e\u308c\u305f \u2014 \"my friend read my diary [and I'm annoyed]\").",
    commonMistakes: [
      "Reading every ichidan \u3089\u308c\u308b as potential by default instead of checking whether passive fits better.",
      "Missing the suffering-passive reading and translating it as neutral \"was done\" with no implied annoyance.",
      "Mixing up the godan a-row+\u308c\u308b passive ending with causative's a-row+\u305b\u308b ending.",
    ],
    formationTable: [
      { group: "Godan", rule: "final -u kana \u2192 a-row + \u308c\u308b", example: "\u8a00\u3046 \u2192 \u8a00\u308f\u308c\u308b" },
      { group: "Ichidan", rule: "drop \u308b, add \u3089\u308c\u308b", example: "\u98df\u3079\u308b \u2192 \u98df\u3079\u3089\u308c\u308b" },
      { group: "Irregular", rule: "\u3059\u308b \u2192 \u3055\u308c\u308b; \u6765\u308b(\u304f\u308b) \u2192 \u6765\u3089\u308c\u308b(\u3053\u3089\u308c\u308b)", example: "\u3059\u308b \u2192 \u3055\u308c\u308b" },
    ],
    relatedForms: ["potential", "causative", "causativePassive"],
  },
  {
    header: "Causative (使役形)",
    explanation:
      "\"Make/let someone do X\" — the subject causes or permits someone else to act. Godan verbs " +
      "shift to the a-row and add せる (言う -> 言わせる); ichidan verbs drop る and add させる; する " +
      "becomes させる and 来る becomes 来させる.",
    examples: [verbExample("言わせる", "make/let (someone) say (causative of 言う)"), verbExample("思わせる", "make (someone) think (causative of 思う)")],
    conjugationForm: "causative",
    level: "Intermediate",
    oneLineSummary: "The subject makes or lets someone else do the action.",
    meaningNuance:
      "The same \u305b\u308b/\u3055\u305b\u308b form covers both \"make\" (forcing) and \"let\" (permitting) \u2014 context and the verb's " +
      "meaning decide which reading fits. It's easy to confuse with Passive, since both attach to the a-row " +
      "stem: causative adds \u305b\u308b (\u8a00\u308f\u305b\u308b, \"make say\"), passive adds \u308c\u308b (\u8a00\u308f\u308c\u308b, \"is said\") \u2014 same stem, " +
      "different ending.",
    commonMistakes: [
      "Swapping causative \u305b\u308b/\u3055\u305b\u308b with passive \u308c\u308b/\u3089\u308c\u308b \u2014 check who's doing the causing vs. who's affected.",
      "Dropping the \u306b marking the person being made to act (X\u306b\u301c\u3055\u305b\u308b).",
      "Treating \u3059\u308b/\u6765\u308b as regular verbs instead of using their irregular \u3055\u305b\u308b/\u6765\u3055\u305b\u308b.",
    ],
    formationTable: [
      { group: "Godan", rule: "final -u kana \u2192 a-row + \u305b\u308b", example: "\u8a00\u3046 \u2192 \u8a00\u308f\u305b\u308b" },
      { group: "Ichidan", rule: "drop \u308b, add \u3055\u305b\u308b", example: "\u98df\u3079\u308b \u2192 \u98df\u3079\u3055\u305b\u308b" },
      { group: "Irregular", rule: "\u3059\u308b \u2192 \u3055\u305b\u308b; \u6765\u308b(\u304f\u308b) \u2192 \u6765\u3055\u305b\u308b(\u3053\u3055\u305b\u308b)", example: "\u3059\u308b \u2192 \u3055\u305b\u308b" },
    ],
    relatedForms: ["passive", "causativePassive"],
  },
  {
    header: "Causative-passive (使役受身形)",
    explanation:
      "\"Made to do X\" — combines causative + passive: someone was forced/made to do something, " +
      "usually against their will. Add られる to the causative stem (言わせる -> 言わせられる); godan " +
      "verbs not ending in す commonly contract this to される (言わせられる -> 言わされる, both correct).",
    examples: [
      verbExample("言わせられる（言わされる）", "was made to say (causative-passive of 言う)"),
      verbExample("思わせられる", "was made to think (causative-passive of 思う)"),
    ],
    conjugationForm: "causativePassive",
    level: "Advanced",
    oneLineSummary: "The subject was made to do something, usually against their will.",
    meaningNuance:
      "Causative + passive stacked: someone forced the subject to act, and the subject is on the receiving " +
      "end of that. Godan verbs not ending in \u3059 commonly contract \u3089\u308c\u308b down to \u3055\u308c\u308b (\u8a00\u308f\u305b\u3089\u308c\u308b \u2192 " +
      "\u8a00\u308f\u3055\u308c\u308b, both correct) \u2014 but this \u3055\u308c\u308b looks identical to plain irregular \u3059\u308b-passive, so the verb " +
      "itself is what tells them apart, not the ending.",
    commonMistakes: [
      "Contracting -\u3059 verbs the same way as others (\u8a71\u3059 should stay \u8a71\u3055\u305b\u3089\u308c\u308b, never \u8a71\u3055\u3055\u308c\u308b).",
      "Using causative-passive when plain causative (a willing \"let\") was actually meant.",
      "Reading contracted \u3055\u308c\u308b as irregular \u3059\u308b's passive instead of a contracted causative-passive.",
    ],
    formationTable: [
      { group: "Godan (not -\u3059)", rule: "causative stem + \u3089\u308c\u308b, often contracts to \u3055\u308c\u308b", example: "\u8a00\u308f\u305b\u308b \u2192 \u8a00\u308f\u305b\u3089\u308c\u308b\uff08\u8a00\u308f\u3055\u308c\u308b\uff09" },
      { group: "Godan (-\u3059)", rule: "causative stem + \u3089\u308c\u308b, no contraction", example: "\u8a71\u3055\u305b\u308b \u2192 \u8a71\u3055\u305b\u3089\u308c\u308b" },
      { group: "Ichidan", rule: "causative stem + \u3089\u308c\u308b", example: "\u98df\u3079\u3055\u305b\u308b \u2192 \u98df\u3079\u3055\u305b\u3089\u308c\u308b" },
      { group: "Irregular", rule: "\u3059\u308b \u2192 \u3055\u305b\u3089\u308c\u308b; \u6765\u308b(\u304f\u308b) \u2192 \u6765\u3055\u305b\u3089\u308c\u308b(\u3053\u3055\u305b\u3089\u308c\u308b)", example: "\u3059\u308b \u2192 \u3055\u305b\u3089\u308c\u308b" },
    ],
    relatedForms: ["causative", "passive"],
  },
];

// One-time content fix: the Passive card originally described passive
// as "is done (to me)" — misleading, since that's only the "suffering/
// indirect passive" reading, not plain passive (e.g. "this book was
// written long ago" has no implied "me"). Patches any already-seeded
// note still carrying that exact old text, regardless of the
// conjugationCardsSeeded gate below (which would otherwise skip it
// entirely once seeding has already happened once).
const STALE_PASSIVE_EXPLANATION_PREFIX = '"Is/was done (to me)"';
function fixStalePassiveExplanation() {
  const notes = readJSON(STORAGE_KEYS.grammarNotes, []);
  let changed = false;
  notes.forEach((n) => {
    if (n.conjugationForm === "passive" && (n.explanation || "").startsWith(STALE_PASSIVE_EXPLANATION_PREFIX)) {
      const fresh = CONJUGATION_STARTER_CARDS.find((c) => c.conjugationForm === "passive");
      if (fresh) {
        n.explanation = fresh.explanation;
        changed = true;
      }
    }
  });
  if (changed) writeJSON(STORAGE_KEYS.grammarNotes, notes);
}

// Adds any of the four conjugation-pattern cards not already present in
// a "Tenses and verb conjugations" folder — shared by the one-time seed
// below and by the unconditional backfill fix that follows it.
// One-time-per-load patch (same reasoning as fixStalePassiveExplanation
// above): the new grammar-note template (oneLineSummary/meaningNuance/
// commonMistakes/formationTable/relatedForms) is data carried on
// CONJUGATION_STARTER_CARDS, but a note already seeded into someone's
// account before these fields existed won't pick them up on its own --
// Object.assign in addGrammarNote only ever runs once, at creation.
// Runs unconditionally (not gated by conjugationCardsSeeded) so an
// already-seeded account still gets the new fields the next time it
// loads, same as fixStalePassiveExplanation/backfillMissingConjugationCards.
function backfillConjugationTemplateFields(language) {
  if (language !== "ja") return;
  const notes = readJSON(STORAGE_KEYS.grammarNotes, []);
  let changed = false;
  const templateFields = ["level", "oneLineSummary", "meaningNuance", "commonMistakes", "formationTable", "relatedForms"];
  notes.forEach((n) => {
    if (!n.conjugationForm) return;
    const source = CONJUGATION_STARTER_CARDS.find((c) => c.conjugationForm === n.conjugationForm);
    if (!source) return;
    templateFields.forEach((field) => {
      if (source[field] !== undefined && n[field] === undefined) {
        n[field] = source[field];
        changed = true;
      }
    });
  });
  if (changed) writeJSON(STORAGE_KEYS.grammarNotes, notes);
}

function addMissingConjugationCards(folder) {
  const existingForms = new Set(
    getGrammarNotes(folder.id)
      .map((n) => n.conjugationForm)
      .filter(Boolean)
  );
  CONJUGATION_STARTER_CARDS.forEach((card) => {
    if (existingForms.has(card.conjugationForm)) return;
    addGrammarNote({
      themeId: folder.id,
      header: card.header,
      explanation: card.explanation,
      examples: card.examples,
      variants: [],
      tags: ["conjugation"],
      practiceType: "conjugation",
      conjugationForm: card.conjugationForm,
      grammarLabel: null,
      grammarLabelNote: "",
    });
  });
}

// One-time content fix, same idea as fixStalePassiveExplanation above:
// an account that first loaded this feature before a later form was
// added to CONJUGATION_STARTER_CARDS (e.g. causative-passive), or that
// had a card removed afterward, would otherwise be stuck missing it
// forever — the conjugationCardsSeeded gate below skips re-running
// entirely once it's been set once, regardless of which specific cards
// actually exist. This runs unconditionally, independent of that gate,
// and only touches a folder that already has at least one conjugation
// card seeded (a brand-new account with none yet is left to the normal
// seed path below instead, so this can't race ahead of it).
function backfillMissingConjugationCards(language) {
  if (language !== "ja") return;
  const themes = getGrammarThemes(language);
  const folder = themes.find((t) => (t.name || "").toLowerCase() === "tenses and verb conjugations");
  if (!folder) return;
  if (!getGrammarNotes(folder.id).some((n) => n.conjugationForm)) return;
  addMissingConjugationCards(folder);
}

function ensureDefaultConjugationCards(language) {
  if (language !== "ja") return; // this feature is Japanese-specific
  fixStalePassiveExplanation();
  backfillMissingConjugationCards(language);
  backfillConjugationTemplateFields(language);

  const seeded = readJSON(STORAGE_KEYS.conjugationCardsSeeded, []);
  if (seeded.includes(language)) return;

  ensureDefaultGrammarThemes(language); // guarantees the target folder exists
  const themes = getGrammarThemes(language);
  const folder = themes.find((t) => (t.name || "").toLowerCase() === "tenses and verb conjugations");
  if (!folder) return; // shouldn't happen, but don't crash if it somehow does

  addMissingConjugationCards(folder);

  seeded.push(language);
  writeJSON(STORAGE_KEYS.conjugationCardsSeeded, seeded);
}

// A grammar note is free-form (no fixed schema — see addGrammarNote/
// updateGrammarNote below), but the "structure card" flow (grammar-add-
// note.html + buildGrammarNoteCard in grammar-app.js) reads/writes these
// fields specifically:
//   header       — short name for the pattern, e.g. "Intention" (string)
//   explanation  — the pattern described in the learner's own words
//   examples     — [{ id, target, translation, checked, corrected, note }]
//                  target/translation are what the learner wrote; once
//                  checked via /check-example-sentence, "checked" is true
//                  and "corrected"/"note" hold the AI's result (corrected
//                  === target when nothing needed fixing).
//   variants     — [{ id, label, examples: [ ...same shape as above ] }]
//                  a related-but-different form of the same pattern
//                  (e.g. the 1st-person vs 3rd-person てほしい/てほしがる
//                  split) nested under the same card instead of living
//                  as its own folder entry.
// A note created through the older single-sentence flows (Reading's
// phrase-select handoff, Writing's "Add to Grammar") has none of these —
// buildGrammarNoteCard falls back to its original sentence/translation/
// pattern rendering when "header" is absent, so old notes keep working
// unchanged.

function getGrammarNotes(themeId) {
  const notes = readJSON(STORAGE_KEYS.grammarNotes, []);
  return themeId ? notes.filter((n) => n.themeId === themeId) : notes;
}

function getGrammarNote(noteId) {
  return getGrammarNotes().find((n) => n.id === noteId) || null;
}

function addGrammarNote(note) {
  const notes = readJSON(STORAGE_KEYS.grammarNotes, []);
  const entry = { id: uid(), createdAt: Date.now(), ...note };
  notes.push(entry);
  writeJSON(STORAGE_KEYS.grammarNotes, notes);
  return entry;
}

function updateGrammarNote(noteId, updates) {
  const notes = readJSON(STORAGE_KEYS.grammarNotes, []);
  const note = notes.find((n) => n.id === noteId);
  if (!note) return null;
  Object.assign(note, updates);
  writeJSON(STORAGE_KEYS.grammarNotes, notes);
  return note;
}

function deleteGrammarNote(noteId) {
  const notes = readJSON(STORAGE_KEYS.grammarNotes, []).filter((n) => n.id !== noteId);
  writeJSON(STORAGE_KEYS.grammarNotes, notes);
}

// ---- Unknown grammar: phrases kept for later ----
// { id, language, phrase, sentence, source: { type, id, title } | null, createdAt }
function getUnknownGrammar(language) {
  return readJSON(STORAGE_KEYS.grammarUnknown, []).filter((u) => !language || (u.language || "es") === language);
}

function addUnknownGrammar(item) {
  const list = readJSON(STORAGE_KEYS.grammarUnknown, []);
  const entry = { id: uid(), createdAt: Date.now(), ...item };
  list.push(entry);
  writeJSON(STORAGE_KEYS.grammarUnknown, list);
  return entry;
}

function deleteUnknownGrammar(id) {
  writeJSON(STORAGE_KEYS.grammarUnknown, readJSON(STORAGE_KEYS.grammarUnknown, []).filter((u) => u.id !== id));
}

// What a learner added to a built-in structure (see structures-data.js).
function getGrammarBuiltins() {
  return readJSON(STORAGE_KEYS.grammarBuiltins, {});
}

function saveGrammarBuiltin(id, data) {
  writeJSON(STORAGE_KEYS.grammarBuiltins, { ...getGrammarBuiltins(), [id]: data });
}

// ---- Speaking entries ----
// A short journal-style entry with a recorded-audio clip, optionally
// linked to something to read aloud while recording (currently a
// Reading passage — a Writing entry will slot in as another linkable
// type once that section exists, hence the generic linkedType/linkedId
// pair instead of a passage-only field).
//
// The recording itself lives in IndexedDB (see audio-store.js), not
// here — localStorage can't hold binary audio well. Entries here only
// keep the title/date/link; deleting one is the caller's job to pair
// with AudioStore.deleteRecording(entryId) so the audio doesn't become
// an orphan.
//
// isPublic is unused for now (reserved for a future "your teacher can
// see this" feature) — every entry is private until that's built.

function getSpeakingEntries(language) {
  const entries = readJSON(STORAGE_KEYS.speakingEntries, []);
  return language ? entries.filter((e) => e.language === language) : entries;
}

function getSpeakingEntry(entryId) {
  return getSpeakingEntries().find((e) => e.id === entryId) || null;
}

function addSpeakingEntry(entry) {
  const entries = readJSON(STORAGE_KEYS.speakingEntries, []);
  const record = { id: uid(), createdAt: Date.now(), isPublic: false, ...entry };
  entries.push(record);
  writeJSON(STORAGE_KEYS.speakingEntries, entries);
  return record;
}

function updateSpeakingEntry(entryId, updates) {
  const entries = readJSON(STORAGE_KEYS.speakingEntries, []);
  const entry = entries.find((e) => e.id === entryId);
  if (!entry) return null;
  Object.assign(entry, updates);
  writeJSON(STORAGE_KEYS.speakingEntries, entries);
  return entry;
}

function deleteSpeakingEntry(entryId) {
  const entries = readJSON(STORAGE_KEYS.speakingEntries, []).filter((e) => e.id !== entryId);
  writeJSON(STORAGE_KEYS.speakingEntries, entries);
}

// ---- Writing entries ----
// A dated, titled diary-style entry — you type the entry text itself
// (the `text` field), same journal shape as Speaking's entries but
// written instead of recorded. Also optionally linkable to a Reading
// passage so you can pull that text up alongside the editor to
// reference while you write.
//
// isPublic is unused for now (reserved for a future "your teacher can
// see this" feature) — every entry is private until that's built.

function getWritingEntries(language) {
  const entries = readJSON(STORAGE_KEYS.writingEntries, []);
  return language ? entries.filter((e) => e.language === language) : entries;
}

function getWritingEntry(entryId) {
  return getWritingEntries().find((e) => e.id === entryId) || null;
}

function addWritingEntry(entry) {
  const entries = readJSON(STORAGE_KEYS.writingEntries, []);
  const record = { id: uid(), createdAt: Date.now(), isPublic: false, text: "", ...entry };
  // Frozen at creation, on purpose — this is "what I actually first
  // wrote," never touched again by later edits or Vocab checks, so
  // there's always a way to see the very original.
  record.originalText = record.text;
  entries.push(record);
  writeJSON(STORAGE_KEYS.writingEntries, entries);
  return record;
}

function updateWritingEntry(entryId, updates) {
  const entries = readJSON(STORAGE_KEYS.writingEntries, []);
  const entry = entries.find((e) => e.id === entryId);
  if (!entry) return null;
  // Made empty from a link: the first text saved is the original.
  if (!entry.text && !entry.originalText && updates.text) entry.originalText = updates.text;
  Object.assign(entry, updates);
  writeJSON(STORAGE_KEYS.writingEntries, entries);
  return entry;
}

function deleteWritingEntry(entryId) {
  const entries = readJSON(STORAGE_KEYS.writingEntries, []).filter((e) => e.id !== entryId);
  writeJSON(STORAGE_KEYS.writingEntries, entries);
}

// ---- Writing books (collections) ----
// { id, language, title, cover, createdAt, entries: [{ sourceId, title,
// date, text }] }. The entries are copies made when the book is bound, so
// editing or deleting an original never changes a book.
function getWritingBooks(language) {
  const books = readJSON(STORAGE_KEYS.writingBooks, []);
  return language ? books.filter((b) => b.language === language) : books;
}

function addWritingBook(book) {
  const record = { id: uid(), createdAt: Date.now(), ...book };
  writeJSON(STORAGE_KEYS.writingBooks, getWritingBooks().concat(record));
  return record;
}

function updateWritingBook(bookId, updates) {
  writeJSON(STORAGE_KEYS.writingBooks, getWritingBooks().map((b) => (b.id === bookId ? { ...b, ...updates } : b)));
}

function deleteWritingBook(bookId) {
  writeJSON(STORAGE_KEYS.writingBooks, getWritingBooks().filter((b) => b.id !== bookId));
}

// ---- Writing Helper Notebook ----
// A per-language backlog of English words you've bracketed (<word>) in
// Writing entries because you didn't know the target-language word yet.
// The moment you type a closed bracket, addOrTouchHelperWord logs a
// bare English note here — no lookup, no AI call, just a local record
// that this word came up. Vocab Check later enriches that SAME record
// (via recordHelperWordLookup) with the looked-up target word — and,
// for Japanese, its reading — rather than creating a second entry.
// Deduped per language by the English word (case-insensitive), so the
// same word coming up in multiple entries only ever has one record.

function getHelperWords(language) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []);
  return language ? words.filter((w) => w.language === language) : words;
}

function findHelperWord(language, english) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []);
  const key = english.trim().toLowerCase();
  return words.find((w) => w.language === language && w.english.trim().toLowerCase() === key) || null;
}

function addOrTouchHelperWord({ language, english, sourceEntryId, sourceEntryTitle }) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []);
  const key = english.trim().toLowerCase();
  const existing = words.find((w) => w.language === language && w.english.trim().toLowerCase() === key);
  if (existing) {
    existing.lastSeenAt = Date.now();
    existing.sourceEntryId = sourceEntryId;
    existing.sourceEntryTitle = sourceEntryTitle;
    writeJSON(STORAGE_KEYS.writingHelperWords, words);
    return existing;
  }
  const record = {
    id: uid(),
    language,
    english: english.trim(),
    targetWord: null,
    furigana: null,
    checked: false,
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    sourceEntryId,
    sourceEntryTitle,
  };
  words.push(record);
  writeJSON(STORAGE_KEYS.writingHelperWords, words);
  return record;
}

function recordHelperWordLookup(language, english, { targetWord, furigana }) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []);
  const key = english.trim().toLowerCase();
  let record = words.find((w) => w.language === language && w.english.trim().toLowerCase() === key);
  if (!record) {
    record = { id: uid(), language, english: english.trim(), createdAt: Date.now() };
    words.push(record);
  }
  record.targetWord = targetWord || null;
  record.furigana = furigana || null;
  record.checked = true;
  record.lastSeenAt = Date.now();
  writeJSON(STORAGE_KEYS.writingHelperWords, words);
  return record;
}

function deleteHelperWord(wordId) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []).filter((w) => w.id !== wordId);
  writeJSON(STORAGE_KEYS.writingHelperWords, words);
}

// ---- Writing Mistakes (per-sentence grammar-check saves) ----
// A flat, per-language list — unlike Grammar notes, mistakes aren't
// organised into folders/themes, just the plain English + AI-corrected
// sentence pair, saved one at a time from the sentence-by-sentence
// grammar check on a writing entry.

function getWritingMistakes(language) {
  const mistakes = readJSON(STORAGE_KEYS.writingMistakes, []);
  return language ? mistakes.filter((m) => m.language === language) : mistakes;
}

function addWritingMistake({
  language,
  english,
  corrected,
  mistakeNote,
  flagged,
  original,
  aiCorrected,
  sourceEntryId,
  sourceEntryTitle,
}) {
  const mistakes = readJSON(STORAGE_KEYS.writingMistakes, []);
  const record = {
    id: uid(),
    language,
    // english/corrected are the learner's OWN retyped translation pair
    // (see the "add note" form on a Writing entry) — deliberately
    // manual, not auto-filled from the AI, so saving one means actually
    // writing it out again rather than just clicking a button.
    english: english || "",
    corrected: corrected || "",
    mistakeNote: mistakeNote || "",
    flagged: !!flagged,
    // original/aiCorrected are read-only context (what the AI's grammar
    // check actually produced for this sentence) — kept alongside the
    // learner's own pair for reference, not shown as the main content.
    original: original || "",
    aiCorrected: aiCorrected || "",
    sourceEntryId: sourceEntryId || null,
    sourceEntryTitle: sourceEntryTitle || "",
    createdAt: Date.now(),
  };
  mistakes.push(record);
  writeJSON(STORAGE_KEYS.writingMistakes, mistakes);
  return record;
}

function deleteWritingMistake(mistakeId) {
  const mistakes = readJSON(STORAGE_KEYS.writingMistakes, []).filter((m) => m.id !== mistakeId);
  writeJSON(STORAGE_KEYS.writingMistakes, mistakes);
}

function updateWritingMistake(mistakeId, updates) {
  const mistakes = readJSON(STORAGE_KEYS.writingMistakes, []);
  const mistake = mistakes.find((m) => m.id === mistakeId);
  if (!mistake) return null;
  Object.assign(mistake, updates);
  writeJSON(STORAGE_KEYS.writingMistakes, mistakes);
  return mistake;
}

// Saving a word into a real Vocab Bank theme no longer removes it from
// the Helper Notebook — it stays as a visible record of everything
// you've looked up, just marked so "Add to Vocab" doesn't get offered
// again for it. Deleting is a separate, manual action (deleteHelperWord).
function markHelperWordAddedToVocab(wordId, themeId) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []);
  const word = words.find((w) => w.id === wordId);
  if (!word) return null;
  word.addedToVocab = true;
  word.addedThemeId = themeId || null;
  writeJSON(STORAGE_KEYS.writingHelperWords, words);
  return word;
}

// A free-form personal note/question on a Helper Notebook word — "why
// is this the right word", a usage question, a reminder — separate from
// the looked-up translation. Written by the learner now; the field is
// generic enough that a future teacher-notes feature could add to the
// same record without a schema change.
function updateHelperWordNotes(wordId, notes) {
  const words = readJSON(STORAGE_KEYS.writingHelperWords, []);
  const word = words.find((w) => w.id === wordId);
  if (!word) return null;
  word.notes = notes || "";
  writeJSON(STORAGE_KEYS.writingHelperWords, words);
  return word;
}

// ---- Main Hub ----
// The "make your own bubble" space — freeform note cards (a title plus
// a block of text) with no imposed structure, so a to-do list, a random
// idea, or anything else all fit the same simple shape. Per-language,
// same as everything else in a language's hub.

function getPersonalNotes(language) {
  const notes = readJSON(STORAGE_KEYS.personalNotes, []);
  return language ? notes.filter((n) => n.language === language) : notes;
}

function getPersonalNote(noteId) {
  return getPersonalNotes().find((n) => n.id === noteId) || null;
}

function addPersonalNote(note) {
  const notes = readJSON(STORAGE_KEYS.personalNotes, []);
  const entry = { id: uid(), createdAt: Date.now(), ...note };
  notes.push(entry);
  writeJSON(STORAGE_KEYS.personalNotes, notes);
  return entry;
}

function updatePersonalNote(noteId, updates) {
  const notes = readJSON(STORAGE_KEYS.personalNotes, []);
  const note = notes.find((n) => n.id === noteId);
  if (!note) return null;
  Object.assign(note, updates);
  writeJSON(STORAGE_KEYS.personalNotes, notes);
  return note;
}

function deletePersonalNote(noteId) {
  const notes = readJSON(STORAGE_KEYS.personalNotes, []).filter((n) => n.id !== noteId);
  writeJSON(STORAGE_KEYS.personalNotes, notes);
}

// ---- Main Hub storage locker ----
// A saved title + URL — click opens the link in a new tab. Phase 1 of
// the storage locker: just links (to a PDF hosted on Drive/Dropbox/
// wherever, or any other page worth keeping handy), not file uploads —
// see the in-chat discussion of why real file storage needs its own
// infrastructure decision before building. Same per-language shape as
// Personal Notes, for the same reason (a language's own homework/
// resources don't belong mixed in with another language's).

function getStorageLockerItems(language) {
  const items = readJSON(STORAGE_KEYS.storageLockerItems, []);
  return language ? items.filter((i) => i.language === language) : items;
}

function addStorageLockerItem(item) {
  const items = readJSON(STORAGE_KEYS.storageLockerItems, []);
  const entry = { id: uid(), createdAt: Date.now(), ...item };
  items.push(entry);
  writeJSON(STORAGE_KEYS.storageLockerItems, items);
  return entry;
}

function updateStorageLockerItem(itemId, updates) {
  const items = readJSON(STORAGE_KEYS.storageLockerItems, []);
  const item = items.find((i) => i.id === itemId);
  if (!item) return null;
  Object.assign(item, updates);
  writeJSON(STORAGE_KEYS.storageLockerItems, items);
  return item;
}

function deleteStorageLockerItem(itemId) {
  const items = readJSON(STORAGE_KEYS.storageLockerItems, []).filter((i) => i.id !== itemId);
  writeJSON(STORAGE_KEYS.storageLockerItems, items);
}

// ---- Main Hub class notebook ----
// One continuous notebook per language — a plain-text page per entry,
// always sorted oldest-first so page order matches the order they were
// created in (createdAt is never touched again after creation, so this
// stays stable even though editing a page's content updates updatedAt).
// Meant for live in-class notetaking; sorting it out into Grammar/Vocab
// afterward is a manual, separate step (copy, not move) — not part of
// this schema at all.
function getClassNotebookPages(language) {
  const pages = readJSON(STORAGE_KEYS.classNotebookPages, []);
  return pages.filter((p) => p.language === language).sort((a, b) => a.createdAt - b.createdAt);
}

function addClassNotebookPage(language) {
  const pages = readJSON(STORAGE_KEYS.classNotebookPages, []);
  const entry = { id: uid(), language, content: "", createdAt: Date.now() };
  pages.push(entry);
  writeJSON(STORAGE_KEYS.classNotebookPages, pages);
  return entry;
}

function updateClassNotebookPage(pageId, content) {
  const pages = readJSON(STORAGE_KEYS.classNotebookPages, []);
  const page = pages.find((p) => p.id === pageId);
  if (!page) return null;
  page.content = content;
  page.updatedAt = Date.now();
  writeJSON(STORAGE_KEYS.classNotebookPages, pages);
  return page;
}

// Non-content page fields (currently just bookLink: { itemId, page } —
// which textbook page this notebook page goes with). Kept separate from
// updateClassNotebookPage so a link change never touches the page text,
// and pass bookLink: null to remove one.
function updateClassNotebookPageMeta(pageId, updates) {
  const pages = readJSON(STORAGE_KEYS.classNotebookPages, []);
  const page = pages.find((p) => p.id === pageId);
  if (!page) return null;
  Object.assign(page, updates);
  page.updatedAt = Date.now();
  writeJSON(STORAGE_KEYS.classNotebookPages, pages);
  return page;
}

// Where the learner left each notebook: { [language]: { pageId, side } },
// so it reopens on that page, on any device.
function getClassNotebookPlace(language) {
  return readJSON(STORAGE_KEYS.classNotebookPlace, {})[language] || null;
}

function saveClassNotebookPlace(language, place) {
  const all = readJSON(STORAGE_KEYS.classNotebookPlace, {});
  const current = all[language];
  if (current && current.pageId === place.pageId && current.side === place.side) return;
  writeJSON(STORAGE_KEYS.classNotebookPlace, { ...all, [language]: place });
}

// ---- Saved sentence tests ----
// A completed, self-marked sentence-test run the learner chose to keep
// (saving is always optional — see spanish-sentence-test-app.js's
// "Save test" button). Read-only once saved: just the question list
// (English prompt, the learner's own typed answer, the accurate
// translation) plus however each question was self-marked, so it can
// be reopened later as a simple review — no re-grading, no editing.

function getSavedSentenceTests(language) {
  const tests = readJSON(STORAGE_KEYS.sentenceTestSaved, []);
  return language ? tests.filter((t) => t.language === language) : tests;
}

function getSavedSentenceTest(testId) {
  return getSavedSentenceTests().find((t) => t.id === testId) || null;
}

function addSavedSentenceTest(test) {
  const tests = readJSON(STORAGE_KEYS.sentenceTestSaved, []);
  const record = { id: uid(), createdAt: Date.now(), ...test };
  tests.push(record);
  writeJSON(STORAGE_KEYS.sentenceTestSaved, tests);
  return record;
}

function deleteSavedSentenceTest(testId) {
  const tests = readJSON(STORAGE_KEYS.sentenceTestSaved, []).filter((t) => t.id !== testId);
  writeJSON(STORAGE_KEYS.sentenceTestSaved, tests);
}

// ---- Conjugation-mistake flashcards ----
// A single, purely-conjugation slip (right tense/person, wrong ending)
// saved from the sentence test's "Conjugation error" mini-form — just
// the correct target-language form plus its English translation, so it
// can be quizzed EN->TL exactly like the regular vocab quiz (see
// spanish-sentence-test-app.js's "Retest your mistakes"). Deliberately
// separate from the free-form Mistakes grammar notes: this is quiz
// data, not something meant to be browsed/edited as a note. Getting one
// right in the retest quiz deletes it — the pool is meant to shrink as
// the learner masters each form, not accumulate forever.

function getConjugationMistakes(language) {
  const mistakes = readJSON(STORAGE_KEYS.sentenceTestConjugationMistakes, []);
  return language ? mistakes.filter((m) => m.language === language) : mistakes;
}

function addConjugationMistake(mistake) {
  const mistakes = readJSON(STORAGE_KEYS.sentenceTestConjugationMistakes, []);
  const record = { id: uid(), createdAt: Date.now(), ...mistake };
  mistakes.push(record);
  writeJSON(STORAGE_KEYS.sentenceTestConjugationMistakes, mistakes);
  return record;
}

function deleteConjugationMistake(mistakeId) {
  const mistakes = readJSON(STORAGE_KEYS.sentenceTestConjugationMistakes, []).filter((m) => m.id !== mistakeId);
  writeJSON(STORAGE_KEYS.sentenceTestConjugationMistakes, mistakes);
}

// ---- Saved conjugation tests ----
// A completed, COMPUTER-graded conjugation-test run (see
// japanese-conjugation-test-app.js) the learner chose to keep — same
// "saving is always optional" shape as addSavedSentenceTest, but for a
// test that's graded locally against a deterministic answer rather than
// self-marked. Read-only once saved: the question list (verb/form, the
// English cue, the learner's typed answer, the correct answer(s), and
// whether it was marked right or wrong) plus the overall score.

function getSavedConjugationTests(language) {
  const tests = readJSON(STORAGE_KEYS.conjugationTestSaved, []);
  return language ? tests.filter((t) => t.language === language) : tests;
}

function getSavedConjugationTest(testId) {
  return getSavedConjugationTests().find((t) => t.id === testId) || null;
}

function addSavedConjugationTest(test) {
  const tests = readJSON(STORAGE_KEYS.conjugationTestSaved, []);
  const record = { id: uid(), createdAt: Date.now(), ...test };
  tests.push(record);
  writeJSON(STORAGE_KEYS.conjugationTestSaved, tests);
  return record;
}

function deleteSavedConjugationTest(testId) {
  const tests = readJSON(STORAGE_KEYS.conjugationTestSaved, []).filter((t) => t.id !== testId);
  writeJSON(STORAGE_KEYS.conjugationTestSaved, tests);
}

// ---- Hub to-do widget ----
// A small task list that lives directly on a language's hub page (not
// tucked inside a bubble) — quick things like "finish reading" or "do
// homework" you want visible at a glance without navigating anywhere.
// Two independent booleans per task (not one "status" enum) because a
// task can be started-but-not-finished, which a single done/not-done
// flag can't represent.

function getTasks(language) {
  const tasks = readJSON(STORAGE_KEYS.hubTasks, []);
  return language ? tasks.filter((t) => t.language === language) : tasks;
}

function addTask(task) {
  const tasks = readJSON(STORAGE_KEYS.hubTasks, []);
  const entry = { id: uid(), createdAt: Date.now(), started: false, completed: false, folderId: null, ...task };
  tasks.push(entry);
  writeJSON(STORAGE_KEYS.hubTasks, tasks);
  return entry;
}

function updateTask(taskId, updates) {
  const tasks = readJSON(STORAGE_KEYS.hubTasks, []);
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return null;
  Object.assign(task, updates);
  writeJSON(STORAGE_KEYS.hubTasks, tasks);
  return task;
}

function deleteTask(taskId) {
  const tasks = readJSON(STORAGE_KEYS.hubTasks, []).filter((t) => t.id !== taskId);
  writeJSON(STORAGE_KEYS.hubTasks, tasks);
}

// ---- Hub to-do folders ----
// Purely organizational grouping for the to-do widget's tasks, same
// additive pattern as Reading's passage folders — a task without a
// folderId is just "Unfiled", same as every task before folders existed.

function getTaskFolders(language) {
  const folders = readJSON(STORAGE_KEYS.hubTaskFolders, []);
  return language ? folders.filter((f) => f.language === language) : folders;
}

function getTaskFolder(folderId) {
  return getTaskFolders().find((f) => f.id === folderId) || null;
}

function addTaskFolder(name, language) {
  const folders = getTaskFolders();
  const folder = { id: uid(), name, language };
  folders.push(folder);
  writeJSON(STORAGE_KEYS.hubTaskFolders, folders);
  return folder;
}

function deleteTaskFolder(folderId) {
  const folders = readJSON(STORAGE_KEYS.hubTaskFolders, []).filter((f) => f.id !== folderId);
  writeJSON(STORAGE_KEYS.hubTaskFolders, folders);
  // Tasks in the deleted folder fall back to Unfiled rather than
  // vanishing or pointing at a folder that no longer exists.
  const tasks = readJSON(STORAGE_KEYS.hubTasks, []);
  let changed = false;
  tasks.forEach((t) => {
    if (t.folderId === folderId) {
      t.folderId = null;
      changed = true;
    }
  });
  if (changed) writeJSON(STORAGE_KEYS.hubTasks, tasks);
}

// ---- Helper Notebook hub panel (Main Hub) ----
// Two quick-add reminder lists ("late" and "homework" — just short
// lines, no started/completed tracking like the to-do widget has) plus
// a standing pair of notes fields. Distinct from Writing's own Helper
// Notebook (bracketed vocab words) and from the hub to-do widget above
// — this is its own simple thing, per-language like everything else.

function getHubReminders(language, category) {
  const reminders = readJSON(STORAGE_KEYS.hubReminders, []);
  return reminders.filter((r) => (!language || r.language === language) && (!category || r.category === category));
}

function addHubReminder(reminder) {
  const reminders = readJSON(STORAGE_KEYS.hubReminders, []);
  const entry = { id: uid(), createdAt: Date.now(), ...reminder };
  reminders.push(entry);
  writeJSON(STORAGE_KEYS.hubReminders, reminders);
  return entry;
}

function deleteHubReminder(reminderId) {
  const reminders = readJSON(STORAGE_KEYS.hubReminders, []).filter((r) => r.id !== reminderId);
  writeJSON(STORAGE_KEYS.hubReminders, reminders);
}

// Notes to self / notes to teacher — one standing pair per language,
// not a list of entries (unlike Main Hub's freeform bubbles below),
// so it's always the same two boxes rather than something you create.
function getHubNotesText(language) {
  const all = readJSON(STORAGE_KEYS.hubNotesText, {});
  return all[language] || { selfNote: "", teacherNote: "" };
}

function updateHubNotesText(language, updates) {
  const all = readJSON(STORAGE_KEYS.hubNotesText, {});
  all[language] = { ...(all[language] || { selfNote: "", teacherNote: "" }), ...updates };
  writeJSON(STORAGE_KEYS.hubNotesText, all);
  return all[language];
}

// Quick notes — one free-form notepad for the whole account (not per
// language), opened from the topbar's Notes button on any page and shown
// under the to-do list on the language home page.
function getQuickNotes() {
  const v = readJSON(STORAGE_KEYS.quickNotes, "");
  return typeof v === "string" ? v : "";
}

function setQuickNotes(text) {
  writeJSON(STORAGE_KEYS.quickNotes, String(text || ""));
}

// ---- Meaning overrides ----
// When the learner corrects an AI translation (e.g. "programar" = "to plan",
// not "to program"), that meaning wins from then on: every lookup returns it
// (see translate.js) and any vocab cards for that word are updated, so tests
// only ever use the learner's meaning. Stored per language, keyed by the
// lowercased word/phrase without surrounding punctuation.
function normalizeOverrideKey(text) {
  return String(text || "").trim().toLowerCase().replace(/^[\s"'“”‘’¡¿.,;:!?()«»\-]+|[\s"'“”‘’¡¿.,;:!?()«»\-]+$/g, "");
}

function getMeaningOverride(language, text) {
  const all = readJSON(STORAGE_KEYS.meaningOverrides, {});
  const key = normalizeOverrideKey(text);
  return (key && all[language] && all[language][key]) || null;
}

function setMeaningOverride(language, text, meaning) {
  const key = normalizeOverrideKey(text);
  const value = String(meaning || "").trim();
  if (!key || !value) return;
  const all = { ...readJSON(STORAGE_KEYS.meaningOverrides, {}) };
  all[language] = { ...(all[language] || {}), [key]: value };
  writeJSON(STORAGE_KEYS.meaningOverrides, all);

  const themeIds = new Set(getThemes().filter((t) => t.language === language).map((t) => t.id));
  const words = readJSON(STORAGE_KEYS.words, []);
  let changed = false;
  const updated = words.map((w) => {
    if (themeIds.has(w.themeId) && normalizeOverrideKey(w.targetLang) === key && w.english !== value) {
      changed = true;
      return { ...w, english: value };
    }
    return w;
  });
  if (changed) writeJSON(STORAGE_KEYS.words, updated);
}

// ---- Section links ----
// Generic two-way links between any two items in the app, e.g. a Reading
// passage <-> a Vocab Bank theme. type is "passage" | "vocabTheme" |
// "grammarTheme" | "writing"; see js/section-links.js for the UI.
function getSectionLinks(type, id) {
  return readJSON(STORAGE_KEYS.sectionLinks, [])
    .filter((l) => (l.aType === type && l.aId === id) || (l.bType === type && l.bId === id))
    .map((l) => (l.aType === type && l.aId === id ? { linkId: l.id, type: l.bType, id: l.bId } : { linkId: l.id, type: l.aType, id: l.aId }));
}

function addSectionLink(aType, aId, bType, bId) {
  if (getSectionLinks(aType, aId).some((l) => l.type === bType && l.id === bId)) return;
  const links = readJSON(STORAGE_KEYS.sectionLinks, []).slice();
  links.push({ id: uid(), aType, aId, bType, bId, createdAt: Date.now() });
  writeJSON(STORAGE_KEYS.sectionLinks, links);
}

function removeSectionLink(linkId) {
  writeJSON(STORAGE_KEYS.sectionLinks, readJSON(STORAGE_KEYS.sectionLinks, []).filter((l) => l.id !== linkId));
}

// A new, empty page to link to. type as in section links, plus "speaking";
// parentId is a vocab or reading folder.
function createLinkTarget(type, name, language, parentId) {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  switch (type) {
    case "vocabTheme":
      return addTheme(name, language, parentId || null);
    case "passage":
      return addPassage({ title: name, text: "", language, folderId: parentId || null });
    case "grammarTheme":
      return addGrammarTheme(name, language);
    case "writing":
      return addWritingEntry({ title: name, date, language, linkedPassageId: null, correctedWords: [], grammarCorrectedWords: [] });
    case "speaking":
      return addSpeakingEntry({ title: name, date, language, linkedPassageId: null });
    default:
      return null;
  }
}

const Storage = {
  refreshFromServer,
  whenSaved,
  createLinkTarget,
  getMeaningOverride,
  setMeaningOverride,
  getSectionLinks,
  addSectionLink,
  removeSectionLink,
  getQuickNotes,
  setQuickNotes,
  getThemes,
  getTheme,
  addTheme,
  getChildThemes,
  getThemeAncestors,
  isThemeDescendantOf,
  moveTheme,
  copyTheme,
  updateTheme,
  reorderThemes,
  mergeThemes,
  hardDeleteTheme,
  softDeleteTheme,
  getThemeTrash,
  restoreThemeTrashEntry,
  permanentlyDeleteThemeTrashEntry,
  renameTheme,
  deleteTheme,
  getWords,
  addWord,
  updateWord,
  deleteWord,
  getVerbWords,
  updateWords,
  isDuplicateWord,
  addWordIfNotDuplicate,
  moveWordToTheme,
  copyWordToTheme,
  getConjugationTables,
  getConjugationTable,
  saveConjugationTable,
  getSrsStats,
  getAllSrsStats,
  getLookupLater,
  removeLookupLater,
  saveSrsStats,
  getPassages,
  getPassage,
  addPassage,
  deletePassage,
  updatePassage,
  getReadingFolders,
  getReadingFolder,
  addReadingFolder,
  getGrammarThemes,
  getGrammarTheme,
  addGrammarTheme,
  updateGrammarTheme,
  deleteGrammarTheme,
  ensureDefaultGrammarThemes,
  ensureDefaultConjugationCards,
  getGrammarNotes,
  getGrammarNote,
  addGrammarNote,
  updateGrammarNote,
  deleteGrammarNote,
  getUnknownGrammar,
  addUnknownGrammar,
  deleteUnknownGrammar,
  getGrammarBuiltins,
  saveGrammarBuiltin,
  getSavedSentenceTests,
  getSavedSentenceTest,
  addSavedSentenceTest,
  deleteSavedSentenceTest,
  getConjugationMistakes,
  addConjugationMistake,
  deleteConjugationMistake,
  getSavedConjugationTests,
  getSavedConjugationTest,
  addSavedConjugationTest,
  deleteSavedConjugationTest,
  getSpeakingEntries,
  getSpeakingEntry,
  addSpeakingEntry,
  updateSpeakingEntry,
  deleteSpeakingEntry,
  getWritingEntries,
  getWritingBooks,
  addWritingBook,
  updateWritingBook,
  deleteWritingBook,
  getWritingEntry,
  addWritingEntry,
  updateWritingEntry,
  deleteWritingEntry,
  getHelperWords,
  findHelperWord,
  addOrTouchHelperWord,
  recordHelperWordLookup,
  markHelperWordAddedToVocab,
  updateHelperWordNotes,
  deleteHelperWord,
  getWritingMistakes,
  addWritingMistake,
  updateWritingMistake,
  deleteWritingMistake,
  getPersonalNotes,
  getPersonalNote,
  addPersonalNote,
  updatePersonalNote,
  deletePersonalNote,
  getStorageLockerItems,
  addStorageLockerItem,
  updateStorageLockerItem,
  deleteStorageLockerItem,
  getClassNotebookPages,
  addClassNotebookPage,
  getClassNotebookPlace,
  saveClassNotebookPlace,
  flushPendingWrites,
  updateClassNotebookPage,
  updateClassNotebookPageMeta,
  getTasks,
  addTask,
  updateTask,
  deleteTask,
  getTaskFolders,
  getTaskFolder,
  addTaskFolder,
  deleteTaskFolder,
  getHubReminders,
  addHubReminder,
  deleteHubReminder,
  getHubNotesText,
  updateHubNotesText,
  uid,
  logout,
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = Storage;
} else {
  window.Storage = Storage;
}
