/*
  app-tabs.js
  -----------
  A site-wide tab strip that sits just under the topbar, on every page
  that has one. Lets you keep several corners of the app open at once —
  one tab pinned to a Vocab theme, another to a Writing entry, another
  to a Grammar folder — and jump between them without losing your place.
  This is real page navigation on click (window.location.href), not an
  in-page content swap, so browser back/forward and cmd-click still work
  normally.

  This REPLACES Vocab Bank's own add-vocab.html-only tab strip, which
  did the same job but only within that one page.

  State (which tabs are open, which one is active) lives in
  sessionStorage — same tradeoff Vocab Bank's own tabs already made:
  survives reloads and in-app navigation, clears when the browser tab
  closes.

  The strip only ever DISPLAYS tabs matching the "active language" (see
  getActiveAppTabLanguage/setActiveAppTabLanguage) — everything else you
  had open in another language stays saved, right where you left it,
  just hidden until you switch back. The active language itself is set
  from initTopbar(lang) on every single page load (see topbar.js), so
  simply navigating to a page in a different language — via the
  topbar's "Change language" menu, a hub tile, or any other link — is
  what does the switching; there's no separate toggle to manage here.

  Every page that has the #app-tab-strip markup calls initAppTabs(current)
  once, after it has resolved its own language/title — mirroring the
  established initTopbar(lang) pattern. `current` is either:
    - null/undefined  — this page isn't a addressable "unit" worth
      pinning (a list/hub/picker page like theme.html or quiz.html) —
      the strip still renders whatever's already open, just doesn't add
      a new tab for the page itself.
    - { section, language, label, href } — this page IS a unit worth
      remembering (e.g. one specific Writing entry) — it's added to the
      open tabs (or brought to the front / relabeled if already open)
      and marked active.

  section is one of: "vocab", "grammar", "writing", "speaking",
  "reading", "personal-hub", "listening" (listening has no content page
  yet, it only ever appears as a "coming soon" option in the picker).
*/

const APP_TABS_SESSION_KEY = "appTabs.open";
const APP_TABS_ACTIVE_SESSION_KEY = "appTabs.activeHref";
const APP_TABS_ACTIVE_LANG_KEY = "appTabs.activeLanguage";
// Set by the "+" picker just before it navigates, so the page it lands
// on opens as a NEW tab even when that page isn't an addressable unit
// (e.g. "+ New entry", a list page) — without this, the landing page
// re-pointed the tab you were already in, so "+" looked like it did
// nothing / replaced your current tab.
const APP_TABS_OPEN_NEW_KEY = "appTabs.openNew";
const APP_TAB_LANGUAGE_NAMES = { es: "Spanish", ja: "Japanese", fr: "French" };

const APP_TAB_SECTION_LABELS = {
  vocab: "Vocab Bank",
  grammar: "Grammar",
  writing: "Writing",
  speaking: "Speaking",
  reading: "Reading",
  "personal-hub": "Main Hub",
  listening: "Listening",
};

// Which language's tabs the strip currently shows — every OTHER
// language's tabs stay saved in sessionStorage untouched, just hidden
// from the render until you switch back. Kept in sessionStorage (not a
// plain JS variable) so it survives normal in-app navigation the same
// way the open-tabs list itself does; set from initTopbar(lang) on
// every single page load (see topbar.js), since that's called with a
// resolved language on every page — hub/list pages included — well
// before initAppTabs ever renders anything.
function getActiveAppTabLanguage() {
  try {
    return sessionStorage.getItem(APP_TABS_ACTIVE_LANG_KEY);
  } catch (e) {
    return null;
  }
}

function setActiveAppTabLanguage(lang) {
  if (!lang) return;
  try {
    sessionStorage.setItem(APP_TABS_ACTIVE_LANG_KEY, lang);
  } catch (e) {}
}

function getOpenAppTabs() {
  try {
    const raw = sessionStorage.getItem(APP_TABS_SESSION_KEY);
    const tabs = raw ? JSON.parse(raw) : [];
    return Array.isArray(tabs) ? tabs : [];
  } catch (e) {
    return [];
  }
}

function saveOpenAppTabs(tabs) {
  try {
    sessionStorage.setItem(APP_TABS_SESSION_KEY, JSON.stringify(tabs));
  } catch (e) {}
}

function getActiveAppTabHref() {
  try {
    return sessionStorage.getItem(APP_TABS_ACTIVE_SESSION_KEY);
  } catch (e) {
    return null;
  }
}

function setActiveAppTabHref(href) {
  try {
    if (href) sessionStorage.setItem(APP_TABS_ACTIVE_SESSION_KEY, href);
    else sessionStorage.removeItem(APP_TABS_ACTIVE_SESSION_KEY);
  } catch (e) {}
}

// A page that isn't an addressable "unit" (current === null, e.g. a
// hub/list/picker page) still has its own real URL — used below so
// navigating there re-points whichever tab you were in, rather than
// leaving that tab stuck on the page you clicked away from. Only ever
// the bare filename + query string (no directory), matching how every
// other tab's href is already built by hand elsewhere in the app.
function currentPageHref() {
  const file = window.location.pathname.split("/").pop() || "index.html";
  return file + window.location.search;
}

// The single entry point every page calls once. See file header for
// what `current` should be.
function initAppTabs(current) {
  const strip = document.getElementById("app-tab-strip");
  if (!strip) return; // this page doesn't have the tab-strip markup

  if (current && current.language) setActiveAppTabLanguage(current.language);

  let tabs = getOpenAppTabs();
  let activeHref = getActiveAppTabHref();
  let openNew = false;
  try {
    openNew = sessionStorage.getItem(APP_TABS_OPEN_NEW_KEY) === "1";
    sessionStorage.removeItem(APP_TABS_OPEN_NEW_KEY);
  } catch (e) {}

  if (openNew && !(current && current.href)) {
    const here = currentPageHref();
    if (!tabs.some((t) => t.href === here)) {
      tabs = tabs.concat([{ href: here, label: document.title || here, language: getActiveAppTabLanguage(), section: null }]);
      saveOpenAppTabs(tabs);
    }
    activeHref = here;
    setActiveAppTabHref(activeHref);
  } else if (current && current.href) {
    const existingIdx = tabs.findIndex((t) => t.href === current.href);
    const tabRecord = {
      href: current.href,
      label: current.label || current.href,
      language: current.language || null,
      section: current.section || null,
    };
    // The tab you're in points at this very page under its old URL
    // (e.g. a "+ New entry" tab that has just been saved and now has a
    // real id) — turn that tab into this one instead of adding a twin.
    const sameTabIdx = tabs.findIndex((t) => t.href === activeHref && activeHref === currentPageHref());
    if (existingIdx === -1 && sameTabIdx !== -1) {
      tabs = tabs.slice();
      tabs[sameTabIdx] = tabRecord;
    } else if (existingIdx === -1) {
      tabs = tabs.concat([tabRecord]);
    } else {
      // Keep the label fresh — a theme/entry may have been renamed
      // since this tab was first opened.
      tabs = tabs.slice();
      tabs[existingIdx] = tabRecord;
    }
    saveOpenAppTabs(tabs);
    activeHref = current.href;
    setActiveAppTabHref(activeHref);
  } else if (activeHref) {
    // Landed on a non-addressable page (hub/list/picker) — e.g. via a
    // Grammar/Vocab folder's "Back" link — while some tab was active.
    // Re-point THAT tab at here instead of leaving it referencing the
    // page you just navigated away from, so switching tabs away and
    // back returns you to where you actually are now, not somewhere
    // stale. Only touches the tab you were already in; every other
    // open tab is untouched.
    const existingIdx = tabs.findIndex((t) => t.href === activeHref);
    if (existingIdx !== -1) {
      const here = currentPageHref();
      if (tabs[existingIdx].href !== here) {
        tabs = tabs.slice();
        tabs[existingIdx] = { ...tabs[existingIdx], href: here, label: document.title || here };
        saveOpenAppTabs(tabs);
        activeHref = here;
        setActiveAppTabHref(activeHref);
      }
    }
  }

  renderAppTabStrip(tabs, activeHref);
  wireAppTabPicker();
}

// Reordering open tabs (drag one onto another to swap its place, same
// gesture as Safari/Chrome's own browser tabs) — native HTML5 drag and
// drop rather than a pointer-tracking implementation, since these are
// plain flex-row siblings and the browser already knows how to do this.
let draggedAppTabHref = null;

function buildAppTabElement(tab, activeHref) {
  const a = document.createElement("a");
  a.href = tab.href;
  a.className = "app-tab" + (tab.language ? ` lang-${tab.language}` : "") + (tab.href === activeHref ? " active" : "");
  a.title = tab.label;
  a.draggable = true;

  const label = document.createElement("span");
  label.className = "app-tab-label";
  label.textContent = tab.label;
  a.appendChild(label);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "app-tab-close";
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", `Close ${tab.label} tab`);
  closeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeAppTab(tab.href);
  });
  a.appendChild(closeBtn);

  a.addEventListener("dragstart", (e) => {
    draggedAppTabHref = tab.href;
    a.classList.add("app-tab-dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      // Some browsers (Firefox) require data to be set for the drag to
      // actually start — the value itself isn't used, reordering reads
      // draggedAppTabHref instead.
      e.dataTransfer.setData("text/plain", tab.href);
    }
  });

  a.addEventListener("dragover", (e) => {
    if (!draggedAppTabHref || draggedAppTabHref === tab.href) return;
    e.preventDefault(); // required to allow a drop
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  });

  a.addEventListener("drop", (e) => {
    if (!draggedAppTabHref || draggedAppTabHref === tab.href) return;
    e.preventDefault();
    reorderAppTabs(draggedAppTabHref, tab.href);
  });

  a.addEventListener("dragend", () => {
    draggedAppTabHref = null;
    a.classList.remove("app-tab-dragging");
  });

  return a;
}

// Only tabs matching the currently active language are shown — every
// other open tab stays exactly as it was in sessionStorage (still
// there, in order, with whatever page it was left on), just filtered
// out of THIS render. A tab with no language (shouldn't normally
// happen — every call site always passes one — but kept as a safe
// fallback) is never hidden, rather than silently disappearing.
function visibleAppTabs(tabs) {
  const activeLang = getActiveAppTabLanguage();
  if (!activeLang) return tabs;
  return tabs.filter((t) => !t.language || t.language === activeLang);
}

function renderAppTabStrip(tabs, activeHref) {
  const tabsContainer = document.getElementById("app-tab-strip-tabs");
  if (!tabsContainer) return;
  tabsContainer.innerHTML = "";
  visibleAppTabs(tabs).forEach((tab) => tabsContainer.appendChild(buildAppTabElement(tab, activeHref)));
}

// Moves the dragged tab to sit where the target tab currently is,
// shifting the rest over — a plain array move, not a swap.
function reorderAppTabs(draggedHref, targetHref) {
  const tabs = getOpenAppTabs();
  const fromIdx = tabs.findIndex((t) => t.href === draggedHref);
  const toIdx = tabs.findIndex((t) => t.href === targetHref);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

  const [moved] = tabs.splice(fromIdx, 1);
  tabs.splice(toIdx, 0, moved);
  saveOpenAppTabs(tabs);
  renderAppTabStrip(tabs, getActiveAppTabHref());
}

// A page can opt in to being asked before its own tab is closed by
// setting these two globals (writing-app.js does, for its edit-mode
// autosave): appTabDirtyCheck() reports whether there's anything not
// yet saved, appTabDirtySave() saves it. Only relevant for the tab
// matching the page you're actually looking at right now — a
// background tab is a different page load with its own autosave
// already keeping itself safe independently.
function currentAppTabHref() {
  return window.location.pathname.split("/").pop() + window.location.search;
}

function closeAppTab(href) {
  const wasActive = getActiveAppTabHref() === href;
  const isCurrentPage = href === currentAppTabHref();

  if (isCurrentPage && typeof window.appTabDirtyCheck === "function" && window.appTabDirtyCheck()) {
    const save = confirm("You have unsaved changes here. Click OK to save before closing this tab, or Cancel to keep editing.");
    if (!save) return; // stay put — nothing closed, nothing lost
    if (typeof window.appTabDirtySave === "function") window.appTabDirtySave();
  }

  let tabs = getOpenAppTabs();
  tabs = tabs.filter((t) => t.href !== href);
  saveOpenAppTabs(tabs);

  if (wasActive) {
    // Land on another tab in the SAME language, not just whichever tab
    // happens to be last overall — jumping into a different language's
    // tab here would be exactly the cross-language mixing this filter
    // exists to avoid.
    const candidates = visibleAppTabs(tabs);
    const next = candidates[candidates.length - 1];
    setActiveAppTabHref(next ? next.href : null);
    window.location.href = next ? next.href : "index.html";
    return;
  }
  renderAppTabStrip(tabs, getActiveAppTabHref());
}

// ---- the "+" picker: choose a section, then (for most sections) a
// specific unit within it, then Open navigates there for real. ----

function wireAppTabPicker() {
  const plusBtn = document.getElementById("app-tab-plus");
  const panel = document.getElementById("app-tab-picker-panel");
  const sectionSelect = document.getElementById("app-tab-section-select");
  const unitSelect = document.getElementById("app-tab-unit-select");
  const openBtn = document.getElementById("app-tab-open-btn");
  const cancelBtn = document.getElementById("app-tab-picker-cancel");
  if (!plusBtn || !panel || plusBtn.dataset.wired === "true") return;
  plusBtn.dataset.wired = "true";

  plusBtn.addEventListener("click", () => {
    panel.hidden = false;
    plusBtn.hidden = true;
    sectionSelect.value = "";
    unitSelect.hidden = true;
    unitSelect.innerHTML = "";
    openBtn.hidden = true;
  });

  cancelBtn.addEventListener("click", () => resetAppTabPicker());

  sectionSelect.addEventListener("change", () => {
    const section = sectionSelect.value;
    if (section === "listening") {
      alert("Listening isn't built yet — nothing to open there.");
      sectionSelect.value = "";
      unitSelect.hidden = true;
      openBtn.hidden = true;
      return;
    }
    if (section === "personal-hub") {
      unitSelect.hidden = true;
      unitSelect.innerHTML = "";
      openBtn.hidden = false;
      return;
    }
    populateAppTabUnitSelect(section, unitSelect);
    unitSelect.hidden = false;
    openBtn.hidden = false;
  });

  openBtn.addEventListener("click", () => {
    const section = sectionSelect.value;
    if (!section) return;
    const lang = getActiveAppTabLanguage() || "es";

    if (section === "personal-hub") {
      openAppTabFromPicker(`personal-hub.html?lang=${lang}`);
      return;
    }

    const opt = unitSelect.options[unitSelect.selectedIndex];
    if (!opt || !opt.value) return;

    if (opt.value === "__new_vocab__" || opt.value === "__new_grammar__") {
      const isVocab = opt.value === "__new_vocab__";
      const name = (prompt(`Name for the new ${isVocab ? "theme" : "folder"}:`) || "").trim();
      if (!name) return; // stay on the picker — nothing created, nothing to open
      const created = isVocab ? Storage.addTheme(name, lang) : Storage.addGrammarTheme(name, lang);
      const href = isVocab
        ? `add-vocab.html?id=${encodeURIComponent(created.id)}`
        : `grammar-theme.html?id=${encodeURIComponent(created.id)}`;
      openAppTabFromPicker(href);
      return;
    }

    openAppTabFromPicker(opt.value);
  });
}

function openAppTabFromPicker(href) {
  resetAppTabPicker();
  try {
    sessionStorage.setItem(APP_TABS_OPEN_NEW_KEY, "1");
  } catch (e) {}
  // Already on exactly that page (e.g. "+ New entry" while on a blank
  // new entry): a same-URL navigation looks like nothing happened, so
  // force a real reload.
  if (href === currentPageHref()) window.location.reload();
  else window.location.href = href;
}

function resetAppTabPicker() {
  const plusBtn = document.getElementById("app-tab-plus");
  const panel = document.getElementById("app-tab-picker-panel");
  if (panel) panel.hidden = true;
  if (plusBtn) plusBtn.hidden = false;
}

function appTabAddUnitOption(select, href, label, immersionKey) {
  const opt = document.createElement("option");
  opt.value = href;
  opt.textContent = label;
  if (immersionKey) opt.dataset.immersionKey = immersionKey;
  select.appendChild(opt);
}

function populateAppTabUnitSelect(section, unitSelect) {
  const lang = getActiveAppTabLanguage() || "es";
  const langName = APP_TAB_LANGUAGE_NAMES[lang] || "";
  unitSelect.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.disabled = true;
  placeholder.selected = true;
  placeholder.textContent = "Which one?";
  placeholder.dataset.immersionKey = "whichOneLabel";
  unitSelect.appendChild(placeholder);

  // Every section always offers a way to create something new and open
  // it directly, even when nothing exists yet for this language — not
  // just a list of what's already there.
  if (section === "vocab") {
    Storage.getThemes()
      .filter((t) => t.language === lang)
      .forEach((t) => appTabAddUnitOption(unitSelect, `add-vocab.html?id=${encodeURIComponent(t.id)}`, t.name));
    appTabAddUnitOption(unitSelect, "__new_vocab__", "+ New theme…", "newThemeOption");
  } else if (section === "grammar") {
    Storage.getGrammarThemes(lang).forEach((t) =>
      appTabAddUnitOption(unitSelect, `grammar-theme.html?id=${encodeURIComponent(t.id)}`, t.name)
    );
    appTabAddUnitOption(unitSelect, `grammar-structures.html?lang=${lang}&unknown=1`, "Unknown grammar");
    appTabAddUnitOption(unitSelect, "__new_grammar__", "+ New folder…", "newFolderOption");
  } else if (section === "writing") {
    appTabAddUnitOption(unitSelect, `writing.html?lang=${lang}`, `${langName} Writing (list)`);
    appTabAddUnitOption(unitSelect, `writing-entry.html?lang=${lang}`, "+ New entry", "newEntryOption");
    Storage.getWritingEntries(lang).forEach((e) =>
      appTabAddUnitOption(unitSelect, `writing-entry.html?id=${encodeURIComponent(e.id)}`, e.title || "Untitled entry")
    );
  } else if (section === "speaking") {
    appTabAddUnitOption(unitSelect, `speaking.html?lang=${lang}`, `${langName} Speaking (list)`);
    appTabAddUnitOption(unitSelect, `speaking-entry.html?lang=${lang}`, "+ New entry", "newEntryOption");
    Storage.getSpeakingEntries(lang).forEach((e) =>
      appTabAddUnitOption(unitSelect, `speaking-entry.html?id=${encodeURIComponent(e.id)}`, e.title || "Untitled entry")
    );
  } else if (section === "reading") {
    appTabAddUnitOption(unitSelect, `reading.html?lang=${lang}`, `${langName} Reading (list)`);
    Storage.getPassages()
      .filter((p) => p.language === lang)
      .forEach((p) => appTabAddUnitOption(unitSelect, `passage.html?id=${encodeURIComponent(p.id)}`, p.title || "Untitled passage"));
  }
}
