/*
  class-notebook-app.js
  ----------------------
  The Class Notebook: a full-page, book-styled note-taking view meant
  for live in-class notetaking — open it, write freely, flip to a new
  page whenever you want. One continuous notebook per language: pages
  just keep accumulating over time, like carrying one physical
  notebook to every lesson (see storage.js's Class Notebook block for
  the schema).

  Deliberately NOT auto-paginating: each page is a plain scrollable
  ruled writing area with no fixed capacity — you decide when to click
  "Next page," nothing splits your text for you. Sorting useful notes
  out into Grammar/Vocab afterward is a manual, separate step (copy,
  not move) and isn't part of this file at all.
*/

const CLASS_NOTEBOOK_LANGUAGE_NAMES = { es: "Spanish", ja: "Japanese", fr: "French" };
const CLASS_NOTEBOOK_SAVE_DELAY_MS = 600;

// Text size works like a word processor's: one size for the whole notebook,
// remembered per device. The ruled lines are drawn from the same number
// (line height = 1.5 x size, rounded) so text always sits ON a line and
// never gets cut through by one, whatever size is picked.
const NOTEBOOK_FONT_SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28];
const NOTEBOOK_FONT_SIZE_KEY = "idikai.classNotebookFontSize";
const NOTEBOOK_FOCUS_KEY = "idikai.classNotebookFocusMode";
// Zoom makes the whole page bigger or smaller (lines, margin, text and
// pictures together); text size only changes the writing.
const NOTEBOOK_ZOOMS = [0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2];
const NOTEBOOK_TOOLS_KEY = "idikai.classNotebookMoreTools";
const NOTEBOOK_ZOOM_KEY = "idikai.classNotebookZoom";
const NOTEBOOK_MAX_PICTURE_BYTES = 25 * 1024 * 1024;

let classNotebookLang = "es";
let currentSpreadIndex = 0;
let leftPageId = null;
let rightPageId = null;
let leftSaveTimeout = null;
let rightSaveTimeout = null;
let notebookFontSize = 14;
let notebookZoom = 1;
// While the textbook panel is open the book narrows to ONE page at a time
// (notebookShowSide says which); closed, it's the normal two-page spread.
let notebookTextbookOpen = false;
let notebookShowSide = "left";
let pendingPictureRange = null;
let pendingPictureSide = null;

function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

document.addEventListener("DOMContentLoaded", () => {
  const book = document.getElementById("notebook-book");
  if (!book) return; // not this page

  const langParam = getQueryParam("lang");
  classNotebookLang = SUPPORTED_LANGUAGES.includes(langParam) ? langParam : "es";
  const langName = CLASS_NOTEBOOK_LANGUAGE_NAMES[classNotebookLang];

  // ?page=<id> opens that page (links from a writing entry). Dropped from the
  // address straight away, so the open tab stays plain "Class Notebook".
  const pageParam = getQueryParam("page");
  if (pageParam) window.history.replaceState(null, "", `class-notebook.html?lang=${classNotebookLang}`);

  const heading = document.getElementById("class-notebook-heading");
  if (heading) heading.textContent = `${langName} Class Notebook`;
  const backLink = document.getElementById("class-notebook-back-link");
  if (backLink) backLink.href = `personal-hub.html?lang=${classNotebookLang}`;
  const header = document.getElementById("class-notebook-header");
  if (header) header.classList.add(`lang-${classNotebookLang}`);

  initTopbar(classNotebookLang);
  if (typeof initHubTasks === "function") initHubTasks(classNotebookLang);
  initAppTabs({
    section: "class-notebook",
    language: classNotebookLang,
    label: `${langName} Class Notebook`,
    href: `class-notebook.html?lang=${classNotebookLang}`,
  });

  const leftTextarea = document.getElementById("notebook-left-textarea");
  const rightTextarea = document.getElementById("notebook-right-textarea");
  leftTextarea.addEventListener("input", () => scheduleClassNotebookSave("left"));
  rightTextarea.addEventListener("input", () => scheduleClassNotebookSave("right"));
  [leftTextarea, rightTextarea].forEach((el) => el.addEventListener("paste", handleNotebookPaste));
  leftTextarea.addEventListener("focus", () => { lastFocusedNotebookPage = "left"; saveNotebookPlace(); });
  rightTextarea.addEventListener("focus", () => { lastFocusedNotebookPage = "right"; saveNotebookPlace(); });

  loadNotebookFontSize();
  initNotebookToolbar();
  initNotebookFormatting();
  initNotebookDates();
  initNotebookFocusMode();
  initNotebookMoreTools();
  initNotebookLinking();

  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  };
  bind("notebook-prev-btn", goToPrevPage);
  bind("notebook-prev-btn-right", goToPrevPage);
  bind("notebook-next-btn", goToNextPage);
  bind("notebook-next-btn-left", goToNextPage);

  // storage.js's own unload flush has already run by the time these fire
  // (it registered first), so flush again after saving the last keystrokes.
  const saveBeforeLeaving = () => {
    flushClassNotebookSaves();
    Storage.flushPendingWrites();
  };
  window.addEventListener("beforeunload", saveBeforeLeaving);
  window.addEventListener("pagehide", saveBeforeLeaving);

  openNotebookWhereLeftOff(pageParam);

  // Another tab changed the pages on screen (e.g. a writing entry added its
  // link): show them as they are now. Never while something is unsaved.
  window.addEventListener("idikai:refreshed", (e) => {
    const modal = document.getElementById("notebook-link-modal");
    if (leftSaveTimeout || rightSaveTimeout || (modal && !modal.hidden)) return;
    const old = e.detail.previous["mainHub.classNotebookPages"] || [];
    const contentIn = (pages, id) => (pages.find((p) => p.id === id) || {}).content || "";
    const now = Storage.getClassNotebookPages(classNotebookLang);
    if ([leftPageId, rightPageId].some((id) => contentIn(old, id) !== contentIn(now, id))) {
      renderClassNotebookSpread(currentSpreadIndex, getCurrentNotebookPageInfo().side);
    }
  });
});

// Reopens the pages that were on screen last time. With nothing
// remembered yet, opens the page most recently written on -- never just
// the newest page, which is often a blank one flipped past.
function openNotebookWhereLeftOff(pageId) {
  const pages = Storage.getClassNotebookPages(classNotebookLang);
  const asked = pages.findIndex((p) => p.id === pageId);
  if (asked >= 0) {
    renderClassNotebookSpread(Math.floor(asked / 2), asked % 2 ? "right" : "left");
    return;
  }
  const place = Storage.getClassNotebookPlace(classNotebookLang);
  let index = place ? pages.findIndex((p) => p.id === place.pageId) : -1;
  let side = index >= 0 ? place.side : null;
  if (index < 0) {
    let latest = 0;
    pages.forEach((p, i) => {
      if (p.content && (p.updatedAt || p.createdAt) > latest) {
        latest = p.updatedAt || p.createdAt;
        index = i;
      }
    });
  }
  index = Math.max(index, 0);
  side = side || (index % 2 ? "right" : "left");
  lastFocusedNotebookPage = side;
  renderClassNotebookSpread(Math.floor(index / 2), side);
}

function saveNotebookPlace() {
  const { id, side } = getCurrentNotebookPageInfo();
  if (id) Storage.saveClassNotebookPlace(classNotebookLang, { pageId: id, side });
}

// ---- Pasting ----
// Text pasted from a website or document arrives wrapped in its own boxes
// with spacing, fonts and sizes. That pushes lines off the ruled lines and
// stops Backspace joining them back up. Only the words come in, plus bold,
// italic, underline and highlight; lines become plain line breaks.
const NOTEBOOK_HIGHLIGHT = "#ffe066";
const NOTEBOOK_BLOCK_TAGS = /^(P|DIV|LI|H[1-6]|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|UL|OL|TABLE)$/;

function notebookPasteHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let out = "";
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += esc(node.textContent.replace(/[\r\n\t]+/g, " "));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName;
    if (/^(SCRIPT|STYLE|META|TITLE|HEAD)$/.test(tag)) return;
    if (tag === "BR") { out += "<br>"; return; }
    const style = node.getAttribute("style") || "";
    const bold = tag === "B" || tag === "STRONG" || /font-weight:\s*(bold|[6-9]00)/i.test(style);
    const italic = tag === "I" || tag === "EM" || /font-style:\s*italic/i.test(style);
    const under = tag === "U" || /text-decoration[^;]*underline/i.test(style);
    const marked = tag === "MARK" || /background(-color)?:\s*(?!transparent|#?fff|white|rgba?\(255,\s*255,\s*255)/i.test(style);
    const block = NOTEBOOK_BLOCK_TAGS.test(tag);
    if (block && out && !out.endsWith("<br>")) out += "<br>";
    const open = (bold ? "<b>" : "") + (italic ? "<i>" : "") + (under ? "<u>" : "") + (marked ? `<span style="background-color: ${NOTEBOOK_HIGHLIGHT};">` : "");
    const close = (marked ? "</span>" : "") + (under ? "</u>" : "") + (italic ? "</i>" : "") + (bold ? "</b>" : "");
    out += open;
    node.childNodes.forEach(walk);
    out += close;
    if (block && !out.endsWith("<br>")) out += "<br>";
  };
  walk(doc.body);
  return out.replace(/(<br>)+$/, "");
}

function handleNotebookPaste(e) {
  const data = e.clipboardData;
  if (!data) return;
  e.preventDefault();
  const html = data.getData("text/html");
  const text = data.getData("text/plain");
  const clean = html
    ? notebookPasteHtml(html)
    : text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");
  document.execCommand("insertHTML", false, clean);
}

// Tidies what earlier pastes left on a page: drops their spacing, fonts
// and sizes (keeping highlight colour), so lines sit back on the rules.
function tidyNotebookHtml(container) {
  container.querySelectorAll("[style]").forEach((el) => {
    if (el.closest(".notebook-pic")) return;
    const bg = el.style.backgroundColor;
    const weight = el.style.fontWeight;
    el.removeAttribute("style");
    if (bg && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(bg)) el.style.backgroundColor = bg;
    if (weight && /bold|[6-9]00/.test(weight)) el.style.fontWeight = "bold";
  });
  container.querySelectorAll("font").forEach((el) => el.replaceWith(...el.childNodes));
}

// Makes sure both page slots of a spread exist, creating blank ones as
// needed — this is the ONLY place new pages ever get created, whether
// that's the notebook's very first spread or extending it further.
function ensureClassNotebookSpreadPages(spreadIndex) {
  let pages = Storage.getClassNotebookPages(classNotebookLang);
  const leftIdx = spreadIndex * 2;
  const rightIdx = spreadIndex * 2 + 1;
  while (pages.length <= rightIdx) {
    Storage.addClassNotebookPage(classNotebookLang);
    pages = Storage.getClassNotebookPages(classNotebookLang);
  }
  return { left: pages[leftIdx], right: pages[rightIdx] };
}

// A page has no date until the learner picks one (page.date, "YYYY-MM-DD").
function pageDateValue(page) {
  return page.date || "";
}

function formatNotebookDate(value) {
  const [y, m, d] = String(value).split("-").map(Number);
  if (!y || !m || !d) return "";
  const text = new Date(y, m - 1, d).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function setNotebookPageDateDisplay(side, page) {
  const value = pageDateValue(page);
  const label = document.getElementById(`notebook-${side}-date`);
  const input = document.getElementById(`notebook-${side}-date-input`);
  if (label) {
    label.textContent = value ? formatNotebookDate(value) : "Add date";
    label.classList.toggle("notebook-date-empty", !value);
  }
  if (input) input.value = value;
}

function initNotebookDates() {
  ["left", "right"].forEach((side) => {
    const label = document.getElementById(`notebook-${side}-date`);
    const input = document.getElementById(`notebook-${side}-date-input`);
    if (!label || !input) return;
    label.addEventListener("click", () => {
      if (typeof input.showPicker === "function") {
        try { input.showPicker(); return; } catch (e) { /* fall through */ }
      }
      input.focus();
      input.click();
    });
    input.addEventListener("change", () => {
      const pageId = side === "left" ? leftPageId : rightPageId;
      if (!pageId) return; // an emptied date is saved too, back to blank
      const page = Storage.updateClassNotebookPageMeta(pageId, { date: input.value });
      if (page) setNotebookPageDateDisplay(side, page);
    });
  });
}

function renderClassNotebookSpread(spreadIndex, side) {
  // Switching spreads replaces both pages' DOM wholesale, so any
  // link-placement mode or popover referring to the old DOM would be
  // left dangling -- clear both defensively before the swap.
  disarmLinkPlacement();
  closeNotebookLinkPopover();
  pendingLinkRange = null;
  pendingLinkSide = null;
  pendingPictureRange = null;
  pendingPictureSide = null;

  currentSpreadIndex = spreadIndex;
  if (side) {
    notebookShowSide = side;
    lastFocusedNotebookPage = side;
  } else {
    lastFocusedNotebookPage = "left";
  }
  const { left, right } = ensureClassNotebookSpreadPages(spreadIndex);
  leftPageId = left.id;
  rightPageId = right.id;

  const leftTextarea = document.getElementById("notebook-left-textarea");
  const rightTextarea = document.getElementById("notebook-right-textarea");
  leftTextarea.innerHTML = left.content || "";
  rightTextarea.innerHTML = right.content || "";
  tidyNotebookHtml(leftTextarea);
  tidyNotebookHtml(rightTextarea);
  refreshNotebookLinkStatuses(leftTextarea);
  refreshNotebookLinkStatuses(rightTextarea);
  snapNotebookPictures(leftTextarea);
  snapNotebookPictures(rightTextarea);

  const leftNumber = document.getElementById("notebook-left-page-number");
  const rightNumber = document.getElementById("notebook-right-page-number");
  if (leftNumber) leftNumber.textContent = `Page ${spreadIndex * 2 + 1}`;
  if (rightNumber) rightNumber.textContent = `Page ${spreadIndex * 2 + 2}`;

  setNotebookPageDateDisplay("left", left);
  setNotebookPageDateDisplay("right", right);

  applyNotebookLayout();
  setClassNotebookSaveStatus("");
}

// Shows/hides the right bits for the current mode: two pages side by
// side normally, one page at a time with the textbook open. Also tells
// the textbook code which notebook page is now in front.
function applyNotebookLayout() {
  const book = document.getElementById("notebook-book");
  if (book) {
    book.classList.toggle("book-single", notebookTextbookOpen);
    book.classList.toggle("book-show-left", notebookTextbookOpen && notebookShowSide === "left");
    book.classList.toggle("book-show-right", notebookTextbookOpen && notebookShowSide === "right");
  }
  // "Previous" on the very first page has nowhere to go.
  const prevLeft = document.getElementById("notebook-prev-btn");
  if (prevLeft) prevLeft.hidden = currentSpreadIndex === 0;
  const prevRight = document.getElementById("notebook-prev-btn-right");
  if (prevRight) prevRight.hidden = notebookTextbookOpen && currentSpreadIndex === 0 && notebookShowSide === "left";
  if (typeof window.refreshNotebookBookTags === "function") window.refreshNotebookBookTags();
  if (typeof window.refreshNotebookExtras === "function") window.refreshNotebookExtras();
  saveNotebookPlace();
}

// Called by class-notebook-textbook.js when the panel opens or closes.
function setNotebookTextbookMode(open) {
  notebookTextbookOpen = !!open;
  if (open) notebookShowSide = lastFocusedNotebookPage === "right" ? "right" : "left";
  applyNotebookLayout();
}

// The notebook page currently in front (the right one when the book is
// showing both pages is only "current" in single-page mode).
function getCurrentNotebookPageInfo() {
  const side = notebookTextbookOpen ? notebookShowSide : lastFocusedNotebookPage;
  return {
    side,
    id: side === "right" ? rightPageId : leftPageId,
    number: currentSpreadIndex * 2 + (side === "right" ? 2 : 1),
  };
}

function scheduleClassNotebookSave(which) {
  setClassNotebookSaveStatus("Saving…");
  if (which === "left") {
    if (leftSaveTimeout) clearTimeout(leftSaveTimeout);
    leftSaveTimeout = setTimeout(() => {
      const textarea = document.getElementById("notebook-left-textarea");
      Storage.updateClassNotebookPage(leftPageId, textarea.innerHTML);
      leftSaveTimeout = null;
      setClassNotebookSaveStatus("Saved");
    }, CLASS_NOTEBOOK_SAVE_DELAY_MS);
  } else {
    if (rightSaveTimeout) clearTimeout(rightSaveTimeout);
    rightSaveTimeout = setTimeout(() => {
      const textarea = document.getElementById("notebook-right-textarea");
      Storage.updateClassNotebookPage(rightPageId, textarea.innerHTML);
      rightSaveTimeout = null;
      setClassNotebookSaveStatus("Saved");
    }, CLASS_NOTEBOOK_SAVE_DELAY_MS);
  }
}

// Saves immediately rather than waiting for the debounce timer —
// called before navigating to another spread (or the tab/page
// closing) so nothing typed in the last half-second is ever lost.
function flushClassNotebookSaves() {
  const leftTextarea = document.getElementById("notebook-left-textarea");
  const rightTextarea = document.getElementById("notebook-right-textarea");
  if (leftSaveTimeout) {
    clearTimeout(leftSaveTimeout);
    leftSaveTimeout = null;
    if (leftTextarea && leftPageId) Storage.updateClassNotebookPage(leftPageId, leftTextarea.innerHTML);
  }
  if (rightSaveTimeout) {
    clearTimeout(rightSaveTimeout);
    rightSaveTimeout = null;
    if (rightTextarea && rightPageId) Storage.updateClassNotebookPage(rightPageId, rightTextarea.innerHTML);
  }
}

function setClassNotebookSaveStatus(text) {
  const el = document.getElementById("notebook-save-status");
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = "";
    return;
  }
  el.hidden = false;
  el.textContent = text;
}

// One page at a time with the textbook open, a whole spread otherwise.
function goToPrevPage() {
  flushClassNotebookSaves();
  if (notebookTextbookOpen && notebookShowSide === "right") {
    notebookShowSide = "left";
    lastFocusedNotebookPage = "left";
    applyNotebookLayout();
    return;
  }
  if (currentSpreadIndex === 0) return;
  renderClassNotebookSpread(currentSpreadIndex - 1, notebookTextbookOpen ? "right" : undefined);
}

function goToNextPage() {
  flushClassNotebookSaves();
  if (notebookTextbookOpen && notebookShowSide === "left") {
    notebookShowSide = "right";
    lastFocusedNotebookPage = "right";
    applyNotebookLayout();
    return;
  }
  renderClassNotebookSpread(currentSpreadIndex + 1, notebookTextbookOpen ? "left" : undefined);
}

// ---- Full screen ("focus mode"): just the toolbar and the notebook ----
// Not the browser's own fullscreen API -- a class on <body> hides the
// site chrome (top bar, tab strip, heading) and lets the book fill the
// window, so nothing else about the page changes. Remembered per device.
function setNotebookFocusMode(on, remember) {
  document.body.classList.toggle("notebook-focus", on);
  const btn = document.getElementById("notebook-fullscreen-btn");
  const label = document.getElementById("notebook-fullscreen-label");
  if (btn) {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.classList.toggle("active", on);
    btn.title = on ? "Exit full screen (Esc)" : "Full screen: just the notebook";
  }
  if (label) label.textContent = on ? "Exit" : "Full screen";
  if (remember) {
    try {
      window.localStorage.setItem(NOTEBOOK_FOCUS_KEY, on ? "1" : "0");
    } catch (e) {
      // Not remembered -- still applies for this visit.
    }
  }
  // Page height changed, so re-measure pictures against the lines.
  snapNotebookPictures(document.getElementById("notebook-left-textarea"));
  snapNotebookPictures(document.getElementById("notebook-right-textarea"));
}

// The second row of tools stays folded away unless asked for, to leave the
// pages more room. Remembered per device.
function initNotebookMoreTools() {
  const btn = document.getElementById("notebook-more-btn");
  const row = document.getElementById("notebook-more-tools");
  if (!btn || !row) return;
  const show = (open) => {
    row.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    document.getElementById("notebook-more-label").textContent = open ? "Fewer tools" : "More tools";
  };
  let saved = false;
  try {
    saved = window.localStorage.getItem(NOTEBOOK_TOOLS_KEY) === "1";
  } catch (e) {
    // default: folded away
  }
  show(saved);
  btn.addEventListener("mousedown", (e) => e.preventDefault());
  btn.addEventListener("click", () => {
    show(row.hidden);
    try {
      window.localStorage.setItem(NOTEBOOK_TOOLS_KEY, row.hidden ? "0" : "1");
    } catch (e) {
      // still applies for this visit
    }
  });
}

function initNotebookFocusMode() {
  const btn = document.getElementById("notebook-fullscreen-btn");
  if (btn) {
    btn.addEventListener("click", () => setNotebookFocusMode(!document.body.classList.contains("notebook-focus"), true));
  }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !document.body.classList.contains("notebook-focus")) return;
    // Escape already closes link placement and the pickers first.
    const modalOpen = ["notebook-link-modal", "textbook-picker"].some((id) => {
      const el = document.getElementById(id);
      return el && !el.hidden;
    });
    if (modalOpen || linkPlacementArmed) return;
    setNotebookFocusMode(false, true);
  });
  let saved = false;
  try {
    saved = window.localStorage.getItem(NOTEBOOK_FOCUS_KEY) === "1";
  } catch (e) {
    // default: off
  }
  setNotebookFocusMode(saved, false);
}

// ---- Text size, undo/redo and pictures ----

function notebookLineHeight() {
  return Math.round(notebookFontSize * 1.5 * notebookZoom);
}

function loadNotebookFontSize() {
  try {
    const saved = parseInt(window.localStorage.getItem(NOTEBOOK_FONT_SIZE_KEY), 10);
    if (NOTEBOOK_FONT_SIZES.includes(saved)) notebookFontSize = saved;
    const zoom = parseFloat(window.localStorage.getItem(NOTEBOOK_ZOOM_KEY));
    if (NOTEBOOK_ZOOMS.includes(zoom)) notebookZoom = zoom;
  } catch (e) {
    // localStorage unavailable -- keep the default size.
  }
}

function applyNotebookFontSize() {
  const book = document.getElementById("notebook-book");
  if (book) {
    book.style.setProperty("--fs", `${Math.round(notebookFontSize * notebookZoom * 10) / 10}px`);
    book.style.setProperty("--lh", `${notebookLineHeight()}px`);
    book.style.setProperty("--z", String(notebookZoom));
  }
  const zoomLabel = document.getElementById("notebook-zoom-label");
  if (zoomLabel) zoomLabel.textContent = `${Math.round(notebookZoom * 100)}%`;
  const select = document.getElementById("notebook-size-select");
  if (select) select.value = String(notebookFontSize);
  snapNotebookPictures(document.getElementById("notebook-left-textarea"));
  snapNotebookPictures(document.getElementById("notebook-right-textarea"));
  if (typeof window.refreshNotebookExtras === "function") window.refreshNotebookExtras();
}

function setNotebookFontSize(size) {
  if (!NOTEBOOK_FONT_SIZES.includes(size)) return;
  notebookFontSize = size;
  try {
    window.localStorage.setItem(NOTEBOOK_FONT_SIZE_KEY, String(size));
  } catch (e) {
    // Not remembered this time -- still applies for this visit.
  }
  applyNotebookFontSize();
}

function stepNotebookZoom(delta) {
  const i = Math.max(0, Math.min(NOTEBOOK_ZOOMS.length - 1, NOTEBOOK_ZOOMS.indexOf(notebookZoom) + delta));
  notebookZoom = NOTEBOOK_ZOOMS[i];
  try {
    window.localStorage.setItem(NOTEBOOK_ZOOM_KEY, String(notebookZoom));
  } catch (e) {
    // still applies for this visit
  }
  applyNotebookFontSize();
}

function stepNotebookFontSize(delta) {
  const i = NOTEBOOK_FONT_SIZES.indexOf(notebookFontSize) + delta;
  const clamped = Math.max(0, Math.min(NOTEBOOK_FONT_SIZES.length - 1, i));
  setNotebookFontSize(NOTEBOOK_FONT_SIZES[clamped]);
}

function initNotebookFormatting() {
  const select = document.getElementById("notebook-size-select");
  if (select) {
    NOTEBOOK_FONT_SIZES.forEach((size) => {
      const opt = document.createElement("option");
      opt.value = String(size);
      opt.textContent = `${size} pt`;
      select.appendChild(opt);
    });
    select.addEventListener("change", () => setNotebookFontSize(parseInt(select.value, 10)));
  }
  const down = document.getElementById("notebook-size-down-btn");
  const up = document.getElementById("notebook-size-up-btn");
  if (down) down.addEventListener("click", () => stepNotebookFontSize(-1));
  if (up) up.addEventListener("click", () => stepNotebookFontSize(1));

  const undoBtn = document.getElementById("notebook-undo-btn");
  const redoBtn = document.getElementById("notebook-redo-btn");
  [undoBtn, redoBtn].forEach((btn) => {
    if (btn) btn.addEventListener("mousedown", (e) => e.preventDefault());
  });
  if (undoBtn) undoBtn.addEventListener("click", () => document.execCommand("undo"));
  if (redoBtn) redoBtn.addEventListener("click", () => document.execCommand("redo"));

  const pictureBtn = document.getElementById("notebook-picture-btn");
  const pictureInput = document.getElementById("notebook-picture-input");
  if (pictureBtn && pictureInput) {
    pictureBtn.addEventListener("mousedown", (e) => e.preventDefault());
    pictureBtn.addEventListener("click", () => {
      // Remember where the cursor was -- the file dialog takes focus away.
      const info = getCurrentNotebookPageInfo();
      const editable = document.getElementById(info.side === "right" ? "notebook-right-textarea" : "notebook-left-textarea");
      const sel = window.getSelection();
      pendingPictureRange = null;
      if (sel && sel.rangeCount && editable.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        pendingPictureRange = sel.getRangeAt(0).cloneRange();
      }
      pendingPictureSide = info.side;
      pictureInput.click();
    });
    pictureInput.addEventListener("change", () => {
      const file = pictureInput.files && pictureInput.files[0];
      pictureInput.value = "";
      if (file) uploadNotebookPicture(file);
    });
  }

  applyNotebookFontSize();
}

// Pictures are uploaded to the same private file storage as the Storage
// Locker (so the notebook's saved text stays small -- only a link to the
// picture lives in the page). The picture sits in a box whose height is
// always rounded UP to a whole number of ruled lines, so the lines below
// it stay lined up with the margin and each other.
function uploadNotebookPicture(file) {
  if (!/^image\//.test(file.type)) {
    window.alert("Please choose an image file (PNG, JPG, GIF or WebP).");
    return;
  }
  if (file.size > NOTEBOOK_MAX_PICTURE_BYTES) {
    window.alert("That picture is larger than the 25 MB limit.");
    return;
  }
  setClassNotebookSaveStatus("Uploading picture…");
  fetch("/api/storage-locker-upload", {
    method: "POST",
    headers: {
      "Content-Type": file.type,
      "X-File-Name": encodeURIComponent(file.name),
    },
    body: file,
  })
    .then((res) =>
      res.json().then((body) => {
        if (!res.ok) throw new Error(body.error || "Upload failed.");
        return body;
      })
    )
    .then((result) => insertNotebookPicture(result))
    .catch((err) => {
      console.error(err);
      setClassNotebookSaveStatus("");
      window.alert(err.message || "Couldn't upload that picture — please try again.");
    });
}

function insertNotebookPicture(result) {
  const side = pendingPictureSide || lastFocusedNotebookPage;
  const editable = document.getElementById(side === "right" ? "notebook-right-textarea" : "notebook-left-textarea");
  if (!editable) return;
  const src =
    `/api/storage-locker-download?key=${encodeURIComponent(result.fileKey)}` +
    `&name=${encodeURIComponent(result.fileName || "picture")}`;
  const html =
    `<div class="notebook-pic" contenteditable="false"><img src="${escapeHtmlAttr(src)}" alt="">` +
    `<button type="button" class="notebook-pic-remove" contenteditable="false" aria-label="Remove picture">&times;</button></div>` +
    `<div><br></div>`;
  if (pendingPictureRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(pendingPictureRange);
    document.execCommand("insertHTML", false, html);
  } else {
    editable.insertAdjacentHTML("beforeend", html);
  }
  pendingPictureRange = null;
  pendingPictureSide = null;
  snapNotebookPictures(editable);
  persistNotebookSide(side);
}

function snapNotebookPictures(container) {
  if (!container) return;
  if (typeof window.addNotebookPictureHandles === "function") window.addNotebookPictureHandles(container);
  container.querySelectorAll(".notebook-pic").forEach((pic) => {
    const img = pic.querySelector("img");
    if (!img) return;
    const snap = () => {
      const lh = notebookLineHeight();
      pic.style.height = "";
      const h = img.getBoundingClientRect().height;
      if (h > 0) pic.style.height = `${Math.ceil(h / lh) * lh}px`;
    };
    if (img.complete) snap();
    else img.addEventListener("load", snap, { once: true });
  });
}


let lastFocusedNotebookPage = "left";

function getNotebookThemeId(getThemes, addTheme) {
  const themes = getThemes(classNotebookLang);
  const existing = themes.find((t) => (t.name || "").trim().toLowerCase() === "from class notebook");
  if (existing) return existing.id;
  return addTheme("From Class Notebook", classNotebookLang).id;
}

function initNotebookToolbar() {
  const boldBtn = document.getElementById("notebook-bold-btn");
  const underlineBtn = document.getElementById("notebook-underline-btn");
  const highlightBtn = document.getElementById("notebook-highlight-btn");
  const newVocabBtn = document.getElementById("notebook-new-vocab-btn");
  const newGrammarBtn = document.getElementById("notebook-new-grammar-btn");

  // mousedown + preventDefault keeps the caret/selection inside the
  // contenteditable page intact, so execCommand still has something
  // to act on once the click actually fires.
  [boldBtn, underlineBtn, highlightBtn].forEach((btn) => {
    if (btn) btn.addEventListener("mousedown", (e) => e.preventDefault());
  });

  if (boldBtn) boldBtn.addEventListener("click", () => document.execCommand("bold"));
  if (underlineBtn) underlineBtn.addEventListener("click", () => document.execCommand("underline"));
  if (highlightBtn) highlightBtn.addEventListener("click", () => document.execCommand("hiliteColor", false, window.notebookHighlightColour || "#ffe066"));

  if (newVocabBtn) {
    newVocabBtn.addEventListener("click", () => {
      const english = window.prompt("English word / meaning:");
      if (!english) return;
      const targetLang = window.prompt("Word in the target language:");
      if (!targetLang) return;
      const themeId = getNotebookThemeId(
        () => Storage.getThemes().filter((t) => (t.language || "es") === classNotebookLang),
        Storage.addTheme
      );
      Storage.addWordIfNotDuplicate(themeId, { english, targetLang, furigana: "", notes: "" });
      window.alert("Saved to Vocab Bank — From Class Notebook.");
    });
  }

  if (newGrammarBtn) {
    newGrammarBtn.addEventListener("click", () => {
      const header = window.prompt("Grammar point (short title):");
      if (!header) return;
      const explanation = window.prompt("Explanation:") || "";
      const themeId = getNotebookThemeId(Storage.getGrammarThemes, Storage.addGrammarTheme);
      Storage.addGrammarNote({ themeId, header, explanation, examples: [], variants: [], tags: [] });
      window.alert("Saved to Grammar — From Class Notebook.");
    });
  }
}


// =========================================================================
// Notebook links -- inline "jump to another section" icons
// =========================================================================
// Design: a link icon is a real DOM node -- <span class="notebook-link-icon"
// contenteditable="false" data-...> -- inserted straight into the page's
// contenteditable HTML at the exact spot it was placed. Because it's part
// of the page's own saved content (page.content, the same innerHTML this
// file already persists via Storage.updateClassNotebookPage), it needs no
// separate storage schema at all, and it naturally stays attached to the
// right point in the text as more gets written around it -- typing before
// or after it just pushes it along like any other inline element would.
// All the data a link needs to resolve and render itself (which section,
// what kind of target, its id, its language, its display name) lives on
// that one node's data-* attributes.

const NOTEBOOK_LINK_SECTIONS = [
  { id: "vocab", label: "Vocab Bank" },
  { id: "reading", label: "Reading" },
  { id: "writing", label: "Writing" },
  { id: "speaking", label: "Speaking" },
  { id: "listening", label: "Listening" },
];

// "+ New ..." in each section: what Storage.createLinkTarget should make.
const NOTEBOOK_LINK_NEW = {
  vocab: { type: "vocabTheme", label: "+ New vocab theme" },
  reading: { type: "passage", label: "+ New reading passage" },
  writing: { type: "writing", label: "+ New writing entry" },
  speaking: { type: "speaking", label: "+ New speaking entry" },
};

let linkPlacementArmed = false;
let pendingLinkRange = null;
let pendingLinkSide = null; // "left" | "right" -- which page the click landed on
let openLinkPopoverIcon = null;
let notebookLinkWizard = null;

function initNotebookLinking() {
  const linkBtn = document.getElementById("notebook-link-btn");
  const leftTextarea = document.getElementById("notebook-left-textarea");
  const rightTextarea = document.getElementById("notebook-right-textarea");

  if (linkBtn) {
    // Same trick as the Bold/Underline/Highlight buttons -- keeps the
    // contenteditable selection/caret intact through the button click.
    linkBtn.addEventListener("mousedown", (e) => e.preventDefault());
    linkBtn.addEventListener("click", () => {
      if (linkPlacementArmed) {
        disarmLinkPlacement();
      } else {
        armLinkPlacement();
      }
    });
  }

  if (leftTextarea) leftTextarea.addEventListener("click", (e) => handleNotebookTextareaClick(e, "left"));
  if (rightTextarea) rightTextarea.addEventListener("click", (e) => handleNotebookTextareaClick(e, "right"));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && linkPlacementArmed) disarmLinkPlacement();
  });

  // A click anywhere else on the page closes an open popover -- the
  // popover's own clicks are stopped from bubbling this far (see
  // toggleNotebookLinkPopover), so this only ever fires for an
  // outside click.
  document.addEventListener("click", () => closeNotebookLinkPopover());
}

function armLinkPlacement() {
  linkPlacementArmed = true;
  const linkBtn = document.getElementById("notebook-link-btn");
  const book = document.getElementById("notebook-book");
  if (linkBtn) linkBtn.classList.add("active");
  if (book) book.classList.add("link-armed");
}

function disarmLinkPlacement() {
  linkPlacementArmed = false;
  const linkBtn = document.getElementById("notebook-link-btn");
  const book = document.getElementById("notebook-book");
  if (linkBtn) linkBtn.classList.remove("active");
  if (book) book.classList.remove("link-armed");
}

function handleNotebookTextareaClick(e, side) {
  const removePic = e.target.closest(".notebook-pic-remove");
  if (removePic) {
    e.preventDefault();
    const pic = removePic.closest(".notebook-pic");
    if (pic) pic.remove();
    persistNotebookSide(side);
    return;
  }

  const icon = e.target.closest(".notebook-link-icon");
  if (icon) {
    e.preventDefault();
    e.stopPropagation();
    toggleNotebookLinkPopover(icon);
    return;
  }

  closeNotebookLinkPopover();
  if (!linkPlacementArmed) return;

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return;
  pendingLinkRange = selection.getRangeAt(0).cloneRange();
  pendingLinkSide = side;
  disarmLinkPlacement();
  openNotebookLinkModal();
}

function iconSideOf(icon) {
  const leftTextarea = document.getElementById("notebook-left-textarea");
  return leftTextarea && leftTextarea.contains(icon) ? "left" : "right";
}

function persistNotebookSide(side) {
  const textarea = document.getElementById(side === "left" ? "notebook-left-textarea" : "notebook-right-textarea");
  const pageId = side === "left" ? leftPageId : rightPageId;
  if (!textarea || !pageId) return;
  // Programmatic changes (inserting/editing/deleting a link icon) don't
  // fire the contenteditable's native "input" event the way typing
  // does, so they bypass scheduleClassNotebookSave's debounce entirely
  // and save straight away instead.
  Storage.updateClassNotebookPage(pageId, textarea.innerHTML);
  setClassNotebookSaveStatus("Saved");
}

// ---- Resolving a link icon to somewhere it can actually go ----

function resolveNotebookLinkTarget(ds) {
  const section = ds.section;
  const targetType = ds.targetType;
  const targetId = ds.targetId || null;
  const lang = ds.lang || "es";
  try {
    switch (section) {
      case "vocab": {
        if (targetType === "section") return { url: `vocab.html?lang=${lang}` };
        const theme = Storage.getTheme(targetId);
        if (!theme) return null;
        return { url: `theme.html?id=${encodeURIComponent(theme.id)}` };
      }
      case "reading": {
        if (targetType === "section") return { url: `reading.html?lang=${lang}` };
        if (targetType === "folder") {
          const folder = Storage.getReadingFolder(targetId);
          if (!folder) return null;
          return { url: `reading-saved.html?lang=${folder.language}&folder=${encodeURIComponent(folder.id)}` };
        }
        const passage = Storage.getPassage(targetId);
        if (!passage) return null;
        return { url: `passage.html?id=${encodeURIComponent(passage.id)}` };
      }
      case "speaking": {
        if (targetType === "section") return { url: `speaking.html?lang=${lang}` };
        const entry = Storage.getSpeakingEntry(targetId);
        if (!entry) return null;
        return { url: `speaking-entry.html?id=${encodeURIComponent(entry.id)}&lang=${entry.language}` };
      }
      case "writing": {
        if (targetType === "section") return { url: `writing.html?lang=${lang}` };
        const entry = Storage.getWritingEntry(targetId);
        if (!entry) return null;
        return { url: `writing-entry.html?id=${encodeURIComponent(entry.id)}&lang=${entry.language}` };
      }
      default:
        // "listening" has no real section built yet -- and anything
        // unrecognized -- is always treated as unresolved.
        return null;
    }
  } catch (err) {
    return null;
  }
}

function refreshNotebookLinkStatuses(container) {
  if (!container) return;
  container.querySelectorAll(".notebook-link-icon").forEach((icon) => {
    const resolved = resolveNotebookLinkTarget(icon.dataset);
    icon.classList.toggle("notebook-link-broken", !resolved);
    icon.title = icon.dataset.name || "";
  });
}

// ---- The popover on an existing icon: Go to link / Edit link / Delete ----

function toggleNotebookLinkPopover(icon) {
  if (openLinkPopoverIcon === icon) {
    closeNotebookLinkPopover();
    return;
  }
  closeNotebookLinkPopover();
  openLinkPopoverIcon = icon;

  const resolved = resolveNotebookLinkTarget(icon.dataset);
  const popover = document.createElement("div");
  popover.className = "notebook-link-popover";
  popover.addEventListener("click", (e) => e.stopPropagation());

  if (resolved) {
    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.textContent = "Go to link";
    goBtn.addEventListener("click", () => {
      window.open(resolved.url, "_blank", "noopener");
      closeNotebookLinkPopover();
    });
    popover.appendChild(goBtn);
  }

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.textContent = "Edit link";
  editBtn.addEventListener("click", () => {
    closeNotebookLinkPopover();
    openNotebookLinkModal({ editingIcon: icon });
  });
  popover.appendChild(editBtn);

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "danger-option";
  deleteBtn.textContent = "Delete link";
  deleteBtn.addEventListener("click", () => {
    const side = iconSideOf(icon);
    closeNotebookLinkPopover();
    icon.remove();
    persistNotebookSide(side);
  });
  popover.appendChild(deleteBtn);

  document.body.appendChild(popover);
  const rect = icon.getBoundingClientRect();
  popover.style.top = `${rect.bottom + 4}px`;
  popover.style.left = `${Math.min(rect.left, window.innerWidth - 160)}px`;
}

function closeNotebookLinkPopover() {
  if (!openLinkPopoverIcon) return;
  document.querySelectorAll(".notebook-link-popover").forEach((p) => p.remove());
  openLinkPopoverIcon = null;
}

// ---- Building/inserting/editing the icon itself ----

// escapeHtmlAttr and buildNotebookLinkIconHTML are in notebook-links.js.

function insertNotebookLinkAtPendingRange(linkData) {
  if (!pendingLinkRange || !pendingLinkSide) return;
  const textarea = document.getElementById(
    pendingLinkSide === "left" ? "notebook-left-textarea" : "notebook-right-textarea"
  );
  if (!textarea) return;
  const side = pendingLinkSide;
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(pendingLinkRange);
  document.execCommand("insertHTML", false, buildNotebookLinkIconHTML(linkData));
  refreshNotebookLinkStatuses(textarea);
  persistNotebookSide(side);
  pendingLinkRange = null;
  pendingLinkSide = null;
}

function applyNotebookLinkEdit(icon, linkData) {
  icon.dataset.section = linkData.section;
  icon.dataset.targetType = linkData.targetType;
  icon.dataset.targetId = linkData.targetId || "";
  icon.dataset.lang = linkData.lang || "";
  icon.dataset.name = linkData.name;
  icon.title = linkData.name;
  const container = icon.closest(".notebook-page-editable");
  refreshNotebookLinkStatuses(container);
  persistNotebookSide(iconSideOf(icon));
}

// ---- The destination-picker wizard modal ----

function getNotebookLinkChildren(section, lang, parentId) {
  switch (section) {
    case "vocab": {
      const themes = Storage.getChildThemes(parentId, lang);
      return {
        folders: themes.filter((t) => t.type === "folder").map((t) => ({ id: t.id, name: t.name })),
        entries: themes.filter((t) => t.type !== "folder").map((t) => ({ id: t.id, name: t.name })),
      };
    }
    case "reading": {
      if (parentId === null) {
        return {
          folders: Storage.getReadingFolders(lang).map((f) => ({ id: f.id, name: f.name })),
          entries: Storage.getPassages()
            .filter((p) => p.language === lang && !p.folderId)
            .map((p) => ({ id: p.id, name: p.title || "Untitled passage" })),
        };
      }
      // One level of folders only -- a folder's own contents are just
      // passages, never further sub-folders.
      return {
        folders: [],
        entries: Storage.getPassages()
          .filter((p) => p.folderId === parentId)
          .map((p) => ({ id: p.id, name: p.title || "Untitled passage" })),
      };
    }
    case "speaking":
      return {
        folders: [],
        entries: Storage.getSpeakingEntries(lang).map((e) => ({ id: e.id, name: e.title || "Untitled entry" })),
      };
    case "writing":
      return {
        folders: [],
        entries: Storage.getWritingEntries(lang).map((e) => ({ id: e.id, name: e.title || "Untitled entry" })),
      };
    default:
      return { folders: [], entries: [] };
  }
}

function openNotebookLinkModal(opts = {}) {
  notebookLinkWizard = {
    editingIcon: opts.editingIcon || null,
    step: "section",
    section: null,
    lang: null,
    path: [], // [{ type: "root"|"folder", id, name }] -- current position is the last entry
    chosenTarget: null, // { type: "section"|"folder"|"entry", id, name }
  };
  renderNotebookLinkModal();
  const modal = document.getElementById("notebook-link-modal");
  if (modal) {
    modal.hidden = false;
    // Assigning (not addEventListener) so re-opening the modal later
    // safely replaces this instead of stacking up duplicate handlers.
    modal.onclick = closeNotebookLinkModal;
  }
}

function closeNotebookLinkModal() {
  const modal = document.getElementById("notebook-link-modal");
  if (modal) {
    modal.hidden = true;
    modal.innerHTML = "";
  }
  notebookLinkWizard = null;
  // If placement was armed and a spot was clicked but the wizard got
  // cancelled before Save, nothing should actually get inserted.
  pendingLinkRange = null;
  pendingLinkSide = null;
}

function renderNotebookLinkModal() {
  const modal = document.getElementById("notebook-link-modal");
  if (!modal || !notebookLinkWizard) return;
  modal.innerHTML = "";

  const box = document.createElement("div");
  box.className = "notebook-link-modal-box";
  box.addEventListener("click", (e) => e.stopPropagation());

  if (notebookLinkWizard.step === "section") renderNotebookLinkSectionStep(box);
  else if (notebookLinkWizard.step === "language") renderNotebookLinkLanguageStep(box);
  else if (notebookLinkWizard.step === "browse") renderNotebookLinkBrowseStep(box);
  else if (notebookLinkWizard.step === "new") renderNotebookLinkNewStep(box);
  else if (notebookLinkWizard.step === "name") renderNotebookLinkNameStep(box);

  modal.appendChild(box);
  // The name steps start with the cursor in their box.
  const input = box.querySelector('input[type="text"]');
  if (input) {
    input.focus();
    input.select();
  }
}

function addNotebookLinkBackButton(box, onBack) {
  const back = document.createElement("button");
  back.type = "button";
  back.className = "notebook-link-back-btn";
  back.textContent = "← Back";
  back.addEventListener("click", onBack);
  box.appendChild(back);
}

function renderNotebookLinkSectionStep(box) {
  const heading = document.createElement("h2");
  heading.textContent = notebookLinkWizard.editingIcon ? "Edit link — where should it go?" : "Add a link — where should it go?";
  box.appendChild(heading);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Pick a section to link to.";
  box.appendChild(hint);

  const list = document.createElement("div");
  list.className = "link-option-list";
  NOTEBOOK_LINK_SECTIONS.forEach((sec) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-option";
    btn.textContent = sec.label;
    btn.addEventListener("click", () => {
      notebookLinkWizard.section = sec.id;
      if (sec.id === "listening") {
        // Nothing exists to browse yet -- go straight to naming it,
        // and it will always show up broken (see resolveNotebookLinkTarget).
        notebookLinkWizard.chosenTarget = { type: "section", id: null, name: "Listening" };
        notebookLinkWizard.step = "name";
      } else if (SUPPORTED_LANGUAGES.length === 1) {
        startNotebookLinkBrowse(SUPPORTED_LANGUAGES[0]);
      } else {
        notebookLinkWizard.step = "language";
      }
      renderNotebookLinkModal();
    });
    list.appendChild(btn);
  });
  box.appendChild(list);

  const actions = document.createElement("div");
  actions.className = "link-modal-actions";
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "secondary";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", closeNotebookLinkModal);
  actions.appendChild(cancelBtn);
  box.appendChild(actions);
}

function startNotebookLinkBrowse(lang) {
  const { label } = NOTEBOOK_LINK_SECTIONS.find((sec) => sec.id === notebookLinkWizard.section);
  const name = SUPPORTED_LANGUAGES.length === 1 ? label : `${label} (${CLASS_NOTEBOOK_LANGUAGE_NAMES[lang]})`;
  notebookLinkWizard.lang = lang;
  notebookLinkWizard.path = [{ type: "root", id: null, name }];
  notebookLinkWizard.step = "browse";
}

function renderNotebookLinkLanguageStep(box) {
  addNotebookLinkBackButton(box, () => {
    notebookLinkWizard.step = "section";
    notebookLinkWizard.section = null;
    renderNotebookLinkModal();
  });

  const sectionLabel = NOTEBOOK_LINK_SECTIONS.find((s) => s.id === notebookLinkWizard.section).label;
  const heading = document.createElement("h2");
  heading.textContent = sectionLabel;
  box.appendChild(heading);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Which language?";
  box.appendChild(hint);

  const list = document.createElement("div");
  list.className = "link-option-list";
  SUPPORTED_LANGUAGES.forEach((lang) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-option";
    btn.textContent = CLASS_NOTEBOOK_LANGUAGE_NAMES[lang];
    btn.addEventListener("click", () => {
      startNotebookLinkBrowse(lang);
      renderNotebookLinkModal();
    });
    list.appendChild(btn);
  });
  box.appendChild(list);

  const actions = document.createElement("div");
  actions.className = "link-modal-actions";
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "secondary";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", closeNotebookLinkModal);
  actions.appendChild(cancelBtn);
  box.appendChild(actions);
}

function renderNotebookLinkBrowseStep(box) {
  const path = notebookLinkWizard.path;
  const current = path[path.length - 1];

  addNotebookLinkBackButton(box, () => {
    if (path.length > 1) {
      path.pop();
    } else {
      notebookLinkWizard.step = SUPPORTED_LANGUAGES.length === 1 ? "section" : "language";
      notebookLinkWizard.path = [];
    }
    renderNotebookLinkModal();
  });

  const heading = document.createElement("h2");
  heading.textContent = current.name;
  box.appendChild(heading);

  if (path.length > 1) {
    const crumb = document.createElement("p");
    crumb.className = "hint";
    crumb.textContent = path.map((p) => p.name).join(" › ");
    box.appendChild(crumb);
  }

  const linkHereBtn = document.createElement("button");
  linkHereBtn.type = "button";
  linkHereBtn.className = "link-option link-option-primary";
  linkHereBtn.textContent =
    current.type === "root" ? `Link here — ${current.name}` : `Link to this folder — ${current.name}`;
  linkHereBtn.addEventListener("click", () => {
    notebookLinkWizard.chosenTarget = {
      type: current.type === "root" ? "section" : "folder",
      id: current.id,
      name: current.name,
    };
    notebookLinkWizard.step = "name";
    renderNotebookLinkModal();
  });
  box.appendChild(linkHereBtn);

  const newBtn = document.createElement("button");
  newBtn.type = "button";
  newBtn.className = "link-option link-option-primary";
  newBtn.textContent = NOTEBOOK_LINK_NEW[notebookLinkWizard.section].label;
  newBtn.addEventListener("click", () => {
    notebookLinkWizard.step = "new";
    renderNotebookLinkModal();
  });
  box.appendChild(newBtn);

  const children = getNotebookLinkChildren(notebookLinkWizard.section, notebookLinkWizard.lang, current.id);
  const list = document.createElement("div");
  list.className = "link-option-list";

  children.folders.forEach((folder) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-option";
    btn.textContent = `📁 ${folder.name}`;
    btn.addEventListener("click", () => {
      path.push({ type: "folder", id: folder.id, name: folder.name });
      renderNotebookLinkModal();
    });
    list.appendChild(btn);
  });

  children.entries.forEach((entry) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-option";
    btn.textContent = entry.name;
    btn.addEventListener("click", () => {
      notebookLinkWizard.chosenTarget = { type: "entry", id: entry.id, name: entry.name };
      notebookLinkWizard.step = "name";
      renderNotebookLinkModal();
    });
    list.appendChild(btn);
  });

  if (children.folders.length === 0 && children.entries.length === 0) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Nothing in here yet.";
    list.appendChild(empty);
  }

  box.appendChild(list);

  const actions = document.createElement("div");
  actions.className = "link-modal-actions";
  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "secondary";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", closeNotebookLinkModal);
  actions.appendChild(cancelBtn);
  box.appendChild(actions);
}

// Makes a new, empty page in the section and links to it in one go.
function renderNotebookLinkNewStep(box) {
  const { section, lang, path } = notebookLinkWizard;
  const parent = path[path.length - 1];
  addNotebookLinkBackButton(box, () => {
    notebookLinkWizard.step = "browse";
    renderNotebookLinkModal();
  });

  const heading = document.createElement("h2");
  heading.textContent = NOTEBOOK_LINK_NEW[section].label.replace("+ ", "");
  box.appendChild(heading);

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.maxLength = 200;
  nameInput.placeholder = "Name";
  nameInput.setAttribute("aria-label", "Name");
  box.appendChild(nameInput);

  const create = async (open) => {
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      return;
    }
    const item = Storage.createLinkTarget(NOTEBOOK_LINK_NEW[section].type, name, lang, parent.id);
    const linkData = { section, targetType: "entry", targetId: item.id, lang, name };
    if (notebookLinkWizard.editingIcon) applyNotebookLinkEdit(notebookLinkWizard.editingIcon, linkData);
    else insertNotebookLinkAtPendingRange(linkData);
    closeNotebookLinkModal();
    if (open) {
      // The other tab loads from the server, so the new page must be there.
      await Storage.whenSaved();
      window.open(resolveNotebookLinkTarget(linkData).url, "_blank", "noopener");
    }
  };

  const actions = document.createElement("div");
  actions.className = "link-modal-actions";
  [
    ["Cancel", "secondary", closeNotebookLinkModal],
    ["Create link", "secondary", () => create(false)],
    ["Create and open", "primary", () => create(true)],
  ].forEach(([label, className, onClick]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    btn.addEventListener("click", onClick);
    actions.appendChild(btn);
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") create(false);
  });
  box.appendChild(actions);
}

function renderNotebookLinkNameStep(box) {
  const editingIcon = notebookLinkWizard.editingIcon;

  addNotebookLinkBackButton(box, () => {
    if (notebookLinkWizard.section === "listening") {
      notebookLinkWizard.step = "section";
      notebookLinkWizard.section = null;
    } else if (notebookLinkWizard.path.length > 0) {
      notebookLinkWizard.step = "browse";
    } else {
      notebookLinkWizard.step = "language";
    }
    renderNotebookLinkModal();
  });

  const heading = document.createElement("h2");
  heading.textContent = "Name this link";
  box.appendChild(heading);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = `Links to: ${notebookLinkWizard.chosenTarget.name}`;
  box.appendChild(hint);

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.placeholder = "Link name";
  nameInput.value = (editingIcon && editingIcon.dataset.name) || notebookLinkWizard.chosenTarget.name;
  box.appendChild(nameInput);

  const actions = document.createElement("div");
  actions.className = "link-modal-actions";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "secondary";
  cancelBtn.textContent = "Cancel";
  cancelBtn.addEventListener("click", closeNotebookLinkModal);
  actions.appendChild(cancelBtn);

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "primary";
  saveBtn.textContent = "Save link";
  saveBtn.addEventListener("click", () => {
    const name = nameInput.value.trim() || notebookLinkWizard.chosenTarget.name;
    const linkData = {
      section: notebookLinkWizard.section,
      targetType: notebookLinkWizard.chosenTarget.type,
      targetId: notebookLinkWizard.chosenTarget.id,
      lang: notebookLinkWizard.lang,
      name,
    };
    if (editingIcon) {
      applyNotebookLinkEdit(editingIcon, linkData);
    } else {
      insertNotebookLinkAtPendingRange(linkData);
    }
    closeNotebookLinkModal();
  });
  actions.appendChild(saveBtn);

  box.appendChild(actions);
}
