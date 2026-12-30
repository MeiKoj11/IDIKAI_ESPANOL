/*
  app-tabs.js
  -----------
  The tab strip under the topbar. It works like Safari's tabs:
    - following links stays in the tab you are in, whatever the page;
    - only "+" and right-click > Duplicate make another tab;
    - every tab remembers the pages it has been through, and the page's own
      "Back" link steps back through them. A duplicate gets its own copy.

  Each tab is { id, language, stack: [{ href, label, section }], pos }, where
  stack[pos] is the page it shows. Tabs live in sessionStorage: they survive
  reloads and clear when the browser tab closes. Addresses are kept relative
  to the site root ("theme.html?id=1", "Grammer_New/grammar-note.html?...").

  Clicking a tab is a real page load. What it was meant to do (which tab, which
  page of its history, or "a new tab") is left in APP_TABS_GOTO_KEY for the
  page that opens; with nothing there, the page is an ordinary step onwards in
  the active tab.

  Every page calls initAppTabs(current) once it knows its language and title:
    - { section, language, label, href } names the page;
    - null uses the page's own address and title.
  Calling it again on the same page (a rename, a first save) only relabels it.

  Only tabs in the current language are shown (set by initTopbar on each page);
  the others are kept.

  section is one of: "vocab", "grammar", "writing", "speaking", "reading",
  "personal-hub", "listening" (not built yet, only a "coming soon" choice).
*/

const APP_TABS_SESSION_KEY = "appTabs.tabs";
const APP_TABS_ACTIVE_SESSION_KEY = "appTabs.activeId";
const APP_TABS_ACTIVE_LANG_KEY = "appTabs.activeLanguage";
const APP_TABS_GOTO_KEY = "appTabs.goto";
const APP_TABS_MAX_HISTORY = 50;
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
    const tabs = JSON.parse(sessionStorage.getItem(APP_TABS_SESSION_KEY) || "[]");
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

function getActiveAppTabId() {
  try {
    return sessionStorage.getItem(APP_TABS_ACTIVE_SESSION_KEY);
  } catch (e) {
    return null;
  }
}

function setActiveAppTabId(id) {
  try {
    if (id) sessionStorage.setItem(APP_TABS_ACTIVE_SESSION_KEY, id);
    else sessionStorage.removeItem(APP_TABS_ACTIVE_SESSION_KEY);
  } catch (e) {}
}

function setAppTabGoto(goto) {
  try {
    if (goto) sessionStorage.setItem(APP_TABS_GOTO_KEY, JSON.stringify(goto));
    else sessionStorage.removeItem(APP_TABS_GOTO_KEY);
  } catch (e) {}
}

function takeAppTabGoto() {
  try {
    const goto = JSON.parse(sessionStorage.getItem(APP_TABS_GOTO_KEY) || "null");
    sessionStorage.removeItem(APP_TABS_GOTO_KEY);
    return goto;
  } catch (e) {
    return null;
  }
}

function newAppTabId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

// Any address -> relative to the site root, without a "#...".
function appTabHref(href) {
  const url = new URL(href, `${window.location.origin}/`);
  return url.pathname.slice(1) + url.search;
}

function currentPageHref() {
  return appTabHref(window.location.pathname + window.location.search) || "index.html";
}

function currentAppTabPage(tab) {
  return tab.stack[tab.pos];
}

// The tab this page is shown in, fixed once the page has opened. Autosave can
// call initAppTabs while the page is being left, when another tab may already
// be the active one.
let appTabOfThisPage = null;

// The single entry point every page calls. See the top of the file.
function initAppTabs(current) {
  if (!document.getElementById("app-tab-strip")) return; // no tab strip here
  if (current && current.language) setActiveAppTabLanguage(current.language);

  const page = {
    href: current && current.href ? appTabHref(current.href) : currentPageHref(),
    label: (current && current.label) || document.title.split(" — ")[0] || "Idikai",
    section: (current && current.section) || null,
  };
  const language = getActiveAppTabLanguage();
  const tabs = getOpenAppTabs();

  if (appTabOfThisPage) {
    const mine = tabs.find((t) => t.id === appTabOfThisPage);
    if (!mine) return; // it has just been closed
    mine.stack[mine.pos] = page;
    saveOpenAppTabs(tabs);
  } else {
    const tab = enterAppTab(tabs, page, language);
    tab.language = language;
    appTabOfThisPage = tab.id;
    saveOpenAppTabs(tabs);
    setActiveAppTabId(tab.id);
    rememberAppTabInHistory(tab);
  }

  renderAppTabStrip();
  wireAppTabPicker();
  // Pages set their back link's address around now, so look once they have.
  setTimeout(refreshAppTabBackLinks, 0);
}

// Works out which tab the page that just opened belongs to, and where in its
// history. Changes `tabs` in place and returns the tab.
function enterAppTab(tabs, page, language) {
  const goto = takeAppTabGoto();
  const open = () => {
    const tab = { id: newAppTabId(), language, stack: [page], pos: 0 };
    tabs.push(tab);
    return tab;
  };
  if (goto && goto.newTab) return open();

  if (goto) {
    const tab = tabs.find((t) => t.id === goto.id);
    if (tab) {
      tab.pos = Math.max(0, Math.min(goto.pos, tab.stack.length - 1));
      // Replaced, not added: if the page was deleted and sent us elsewhere,
      // Back would otherwise lead to it again and again.
      tab.stack[tab.pos] = page;
      return tab;
    }
  }

  // The browser's own back and forward arrows: return to the tab, and the
  // place in it, that the page was shown in.
  const nav = performance.getEntriesByType("navigation")[0];
  const was = history.state && history.state.appTab;
  if (nav && nav.type === "back_forward" && was) {
    const tab = tabs.find((t) => t.id === was.id);
    const at = !tab ? -1 : tab.stack[was.pos] && tab.stack[was.pos].href === page.href ? was.pos : tab.stack.findIndex((p) => p.href === page.href);
    if (at !== -1) {
      tab.pos = at;
      tab.stack[at] = page;
      return tab;
    }
  }

  const active = tabs.find((t) => t.id === getActiveAppTabId());
  if (!active) return open();
  if (currentAppTabPage(active).href !== page.href) {
    active.stack = active.stack.slice(0, active.pos + 1).concat([page]).slice(-APP_TABS_MAX_HISTORY);
    active.pos = active.stack.length - 1;
  } else {
    active.stack[active.pos] = page;
  }
  return active;
}

function rememberAppTabInHistory(tab) {
  history.replaceState({ ...(history.state || {}), appTab: { id: tab.id, pos: tab.pos } }, "");
}

// A page the browser kept whole and shows again doesn't run its scripts anew.
window.addEventListener("pageshow", (e) => {
  if (!e.persisted || !appTabOfThisPage) return;
  const tabs = getOpenAppTabs();
  const tab = tabs.find((t) => t.id === appTabOfThisPage);
  if (!tab) return window.location.reload(); // its tab was closed since
  const was = history.state && history.state.appTab;
  if (was && tab.stack[was.pos] && tab.stack[was.pos].href === currentPageHref()) tab.pos = was.pos;
  setAppTabGoto(null);
  saveOpenAppTabs(tabs);
  setActiveAppTabId(tab.id);
  renderAppTabStrip();
});

// Opens a tab at one of the pages in its history.
function goToAppTab(tab, pos) {
  setAppTabGoto({ id: tab.id, pos });
  window.location.href = `/${tab.stack[pos].href}`;
}

const isPlainClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

// If leaving was cancelled ("stay on this page"), what it was for is dropped
// at the next click.
document.addEventListener("click", () => setAppTabGoto(null), true);

// ---- Back links: the page you were on before in this tab ----

function previousAppTabPage() {
  const tab = getOpenAppTabs().find((t) => t.id === appTabOfThisPage);
  return tab && tab.pos > 0 ? { tab, page: tab.stack[tab.pos - 1] } : null;
}

document.addEventListener("click", (e) => {
  const link = e.target.closest && e.target.closest("a.back-link");
  if (!link || e.defaultPrevented || !isPlainClick(e)) return;
  const previous = previousAppTabPage();
  if (!previous) return; // nothing before this: the link goes up a level
  e.preventDefault();
  goToAppTab(previous.tab, previous.tab.pos - 1);
});

// "Back to Grammar" would be wrong when Back leads somewhere else.
function refreshAppTabBackLinks() {
  const previous = previousAppTabPage();
  if (!previous) return;
  document.querySelectorAll("a.back-link").forEach((link) => {
    if (appTabHref(link.href) === previous.page.href || link.dataset.immersionKey === "backPlain") return;
    link.textContent = "← Back";
    link.dataset.immersionKey = "backPlain";
    if (typeof retranslateImmersionElement === "function") retranslateImmersionElement(link);
  });
}

// ---- The strip ----

let draggedAppTabId = null;

function buildAppTabElement(tab) {
  const page = currentAppTabPage(tab);
  const isActive = tab.id === appTabOfThisPage;
  const a = document.createElement("a");
  a.href = `/${page.href}`;
  a.className = "app-tab" + (tab.language ? ` lang-${tab.language}` : "") + (isActive ? " active" : "");
  if (isActive) a.setAttribute("aria-current", "page");
  a.title = page.label;
  a.draggable = true;

  const label = document.createElement("span");
  label.className = "app-tab-label";
  label.textContent = page.label;
  a.appendChild(label);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "app-tab-close";
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", `Close ${page.label} tab`);
  closeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeAppTab(tab.id);
  });
  a.appendChild(closeBtn);

  a.addEventListener("click", (e) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    if (!isActive) goToAppTab(tab, tab.pos);
  });
  a.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openAppTabMenu(tab, a, e);
  });

  a.addEventListener("dragstart", (e) => {
    draggedAppTabId = tab.id;
    a.classList.add("app-tab-dragging");
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", page.label); // Firefox needs some data to start a drag
    }
  });
  a.addEventListener("dragover", (e) => {
    if (!draggedAppTabId || draggedAppTabId === tab.id) return;
    e.preventDefault(); // required to allow a drop
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  });
  a.addEventListener("drop", (e) => {
    if (!draggedAppTabId || draggedAppTabId === tab.id) return;
    e.preventDefault();
    reorderAppTabs(draggedAppTabId, tab.id);
  });
  a.addEventListener("dragend", () => {
    draggedAppTabId = null;
    a.classList.remove("app-tab-dragging");
  });

  return a;
}

// Tabs in another language stay saved, just not shown.
function visibleAppTabs(tabs) {
  const activeLang = getActiveAppTabLanguage();
  if (!activeLang) return tabs;
  return tabs.filter((t) => !t.language || t.language === activeLang);
}

function renderAppTabStrip() {
  const tabsContainer = document.getElementById("app-tab-strip-tabs");
  if (!tabsContainer) return;
  closeAppTabMenu();
  tabsContainer.replaceChildren(...visibleAppTabs(getOpenAppTabs()).map(buildAppTabElement));
}

// Moves the dragged tab to where the other one is, shifting the rest over.
function reorderAppTabs(draggedId, targetId) {
  const tabs = getOpenAppTabs();
  const fromIdx = tabs.findIndex((t) => t.id === draggedId);
  const toIdx = tabs.findIndex((t) => t.id === targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
  const [moved] = tabs.splice(fromIdx, 1);
  tabs.splice(toIdx, 0, moved);
  saveOpenAppTabs(tabs);
  renderAppTabStrip();
}

// ---- Right-click on a tab: Duplicate, Close ----

function closeAppTabMenu() {
  const menu = document.getElementById("app-tab-menu");
  if (menu) menu.remove();
}

function openAppTabMenu(tab, tabEl, e) {
  closeAppTabMenu();
  const menu = document.createElement("div");
  menu.id = "app-tab-menu";
  menu.className = "app-tab-menu";
  menu.setAttribute("role", "menu");
  [
    ["Duplicate tab", () => duplicateAppTab(tab.id)],
    ["Close tab", () => closeAppTab(tab.id)],
  ].forEach(([label, action]) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.textContent = label;
    item.addEventListener("click", () => {
      closeAppTabMenu();
      action();
    });
    menu.appendChild(item);
  });
  document.body.appendChild(menu);

  // Opened from the keyboard there is no pointer, so use the tab itself.
  const box = tabEl.getBoundingClientRect();
  const x = e.clientX || box.left;
  const y = e.clientY || box.bottom;
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;

  const items = [...menu.children];
  items[0].focus();
  menu.addEventListener("keydown", (k) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[k.key];
    if (step) {
      k.preventDefault();
      items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    } else if (k.key === "Escape") {
      closeAppTabMenu();
      tabEl.focus();
    }
  });
}

document.addEventListener("pointerdown", (e) => {
  if (!(e.target.closest && e.target.closest("#app-tab-menu"))) closeAppTabMenu();
});
window.addEventListener("scroll", closeAppTabMenu, { passive: true });

// The copy sits beside the original, on the same page, with the same pages
// behind it, and becomes the tab you are in.
function duplicateAppTab(id) {
  const tabs = getOpenAppTabs();
  const at = tabs.findIndex((t) => t.id === id);
  if (at === -1) return;
  const copy = { ...tabs[at], id: newAppTabId(), stack: tabs[at].stack.map((p) => ({ ...p })) };
  tabs.splice(at + 1, 0, copy);
  saveOpenAppTabs(tabs);
  if (id !== appTabOfThisPage) return goToAppTab(copy, copy.pos);
  // Already looking at this very page, so nothing needs to load.
  appTabOfThisPage = copy.id;
  setActiveAppTabId(copy.id);
  rememberAppTabInHistory(copy);
  renderAppTabStrip();
}

// A page can ask to be checked before its own tab is closed by setting
// appTabDirtyCheck() (anything unsaved?) and appTabDirtySave() (save it), as
// writing-app.js does. Other tabs saved themselves when they were left.
function closeAppTab(id) {
  const isThisPage = id === appTabOfThisPage;
  if (isThisPage && typeof window.appTabDirtyCheck === "function" && window.appTabDirtyCheck()) {
    const save = confirm("You have unsaved changes here. Click OK to save before closing this tab, or Cancel to keep editing.");
    if (!save) return; // stay put — nothing closed, nothing lost
    if (typeof window.appTabDirtySave === "function") window.appTabDirtySave();
  }

  const before = getOpenAppTabs();
  const shown = visibleAppTabs(before);
  const at = shown.findIndex((t) => t.id === id);
  saveOpenAppTabs(before.filter((t) => t.id !== id));
  if (!isThisPage) return renderAppTabStrip();

  // Like Safari: the neighbour on the right, or else on the left.
  const next = shown[at + 1] || shown[at - 1];
  setActiveAppTabId(next ? next.id : null);
  if (next) goToAppTab(next, next.pos);
  else window.location.href = "/index.html";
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
  setAppTabGoto({ newTab: true });
  // Already on exactly that page (e.g. "+ New entry" while on a blank new
  // entry): going to the same address again looks like nothing happened, so
  // force a real reload.
  if (href === currentPageHref()) window.location.reload();
  else window.location.href = `/${href}`;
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
