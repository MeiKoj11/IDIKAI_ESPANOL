/*
  class-notebook-extras.js
  -------------------------
  Extra Class Notebook tools, loaded after class-notebook-app.js (uses its
  globals: classNotebookLang, leftPageId/rightPageId, notebookLineHeight,
  notebookZoom, renderClassNotebookSpread, persistNotebookSide, ...).

  - Margin notes: click the red margin beside a line to write up to 4
    characters there. Saved on the page as marginNotes: [{ line, text }].
  - Bookmarks: a ribbon on a page, saved as bookmark: { label }.
  - Pages panel: go to a page, search every page, and a contents list made
    from the bookmarks.
  - Checklists, two-column vocab tables, highlight colours, picture
    resizing, notebook zoom and printing / saving as PDF.

  The notebook core calls window.refreshNotebookExtras() whenever a page is
  shown or the size changes.
*/

(function () {
  const MARGIN_WIDTH = 62; // px at 100% zoom, matches the red line in the CSS
  const FIRST_WRITING_LINE = 3; // the date strip takes the lines above
  const MARGIN_MAX = 4;
  const HIGHLIGHTS = [
    { name: "Yellow", colour: "#ffe066" },
    { name: "Pink", colour: "#ffb3c7" },
    { name: "Green", colour: "#bfe8a8" },
    { name: "Blue", colour: "#b8daff" },
  ];

  const $ = (id) => document.getElementById(id);
  const sides = ["left", "right"];
  const editableOf = (side) => $(`notebook-${side}-textarea`);
  const scrollOf = (side) => editableOf(side).closest(".notebook-page-scroll");
  const pageIdOf = (side) => (side === "right" ? rightPageId : leftPageId);
  const allPages = () => Storage.getClassNotebookPages(classNotebookLang);
  const pageById = (id) => allPages().find((p) => p.id === id) || null;
  const sideOfElement = (el) => (el.closest("#notebook-page-right") ? "right" : "left");

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function changed(side) {
    editableOf(side).dispatchEvent(new Event("input", { bubbles: true }));
  }

  // The caret's range, if it's inside one of the two pages.
  function caretRange() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const host = (node.nodeType === 1 ? node : node.parentNode).closest(".notebook-page-editable");
    return host ? { range, side: sideOfElement(host), editable: host } : null;
  }

  function placeCaret(node, offset) {
    const range = document.createRange();
    range.setStart(node, offset || 0);
    range.collapse(true);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // The line (a direct child of the page) the caret is on.
  function lineOf(node, editable) {
    let n = node;
    while (n && n.parentNode !== editable) n = n.parentNode;
    return n;
  }

  // ---- Margin notes ------------------------------------------------------

  function marginWidth() {
    return Math.round(MARGIN_WIDTH * notebookZoom);
  }

  function lineAt(scroll, clientY) {
    const rect = scroll.getBoundingClientRect();
    return Math.floor((clientY - rect.top + scroll.scrollTop) / notebookLineHeight());
  }

  function saveMarginNote(side, line, text) {
    const id = pageIdOf(side);
    const page = pageById(id);
    if (!page) return;
    const notes = (page.marginNotes || []).filter((n) => n.line !== line);
    const clean = text.trim().slice(0, MARGIN_MAX);
    if (clean) notes.push({ line, text: clean });
    Storage.updateClassNotebookPageMeta(id, { marginNotes: notes });
    renderMarginNotes(side);
  }

  function renderMarginNotes(side) {
    const scroll = scrollOf(side);
    scroll.querySelectorAll(".nb-margin-note, .nb-margin-input").forEach((n) => n.remove());
    const page = pageById(pageIdOf(side));
    const lh = notebookLineHeight();
    ((page && page.marginNotes) || []).forEach((note) => {
      const btn = el("button", "nb-margin-note", note.text);
      btn.type = "button";
      btn.style.top = `${note.line * lh}px`;
      btn.style.height = `${lh}px`;
      btn.style.width = `${marginWidth() - 4}px`;
      btn.title = "Margin note: click to change";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openMarginEditor(side, note.line, note.text);
      });
      scroll.appendChild(btn);
    });
  }

  function openMarginEditor(side, line, current) {
    const scroll = scrollOf(side);
    scroll.querySelectorAll(".nb-margin-input").forEach((n) => n.remove());
    const lh = notebookLineHeight();
    const input = el("input", "nb-margin-input");
    input.type = "text";
    input.maxLength = MARGIN_MAX;
    input.value = current || "";
    input.placeholder = "★ ? !";
    input.setAttribute("aria-label", "Margin note, up to 4 characters");
    input.style.top = `${line * lh}px`;
    input.style.height = `${lh}px`;
    input.style.width = `${marginWidth() - 4}px`;
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      if (save) saveMarginNote(side, line, input.value);
      else renderMarginNotes(side);
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true);
      if (e.key === "Escape") finish(false);
      e.stopPropagation();
    });
    input.addEventListener("blur", () => finish(true));
    scroll.appendChild(input);
    input.focus();
    input.select();
  }

  function initMarginNotes() {
    sides.forEach((side) => {
      const scroll = scrollOf(side);
      const ghost = el("span", "nb-margin-ghost", "+");
      ghost.setAttribute("aria-hidden", "true");
      ghost.hidden = true;
      scroll.appendChild(ghost);
      const inMargin = (e) => e.clientX - scroll.getBoundingClientRect().left < marginWidth();
      scroll.addEventListener("mousemove", (e) => {
        const line = lineAt(scroll, e.clientY);
        const show = inMargin(e) && line >= FIRST_WRITING_LINE && !e.target.closest(".nb-margin-note, .nb-margin-input");
        ghost.hidden = !show;
        scroll.classList.toggle("nb-in-margin", show);
        if (show) {
          const lh = notebookLineHeight();
          ghost.style.top = `${line * lh}px`;
          ghost.style.height = `${lh}px`;
          ghost.style.lineHeight = `${lh}px`;
          ghost.style.width = `${marginWidth() - 4}px`;
        }
      });
      scroll.addEventListener("mouseleave", () => {
        ghost.hidden = true;
        scroll.classList.remove("nb-in-margin");
      });
      scroll.addEventListener(
        "mousedown",
        (e) => {
          if (e.button !== 0 || !inMargin(e) || e.target.closest(".nb-margin-note, .nb-margin-input")) return;
          const line = lineAt(scroll, e.clientY);
          if (line < FIRST_WRITING_LINE) return;
          e.preventDefault();
          const page = pageById(pageIdOf(side));
          const existing = ((page && page.marginNotes) || []).find((n) => n.line === line);
          openMarginEditor(side, line, existing ? existing.text : "");
        },
        true
      );
    });
  }

  // ---- Bookmarks ---------------------------------------------------------

  function firstLine(page) {
    const text = pageText(page).trim().split(/\n/)[0] || "";
    return text.length > 40 ? `${text.slice(0, 40).trim()}…` : text;
  }

  function currentSide() {
    return getCurrentNotebookPageInfo().side === "right" ? "right" : "left";
  }

  function toggleBookmark() {
    const info = getCurrentNotebookPageInfo();
    const page = pageById(info.id);
    if (!page) return;
    if (page.bookmark) {
      if (!window.confirm(`Remove the bookmark on page ${info.number}?`)) return;
      Storage.updateClassNotebookPageMeta(page.id, { bookmark: null });
    } else {
      const label = window.prompt("Bookmark name:", firstLine(page) || `Page ${info.number}`);
      if (label === null) return;
      Storage.updateClassNotebookPageMeta(page.id, { bookmark: { label: label.trim() || `Page ${info.number}` } });
    }
    refreshNotebookExtras();
  }

  function renderBookmarks() {
    sides.forEach((side) => {
      const pageEl = $(`notebook-page-${side}`);
      pageEl.querySelectorAll(".nb-ribbon").forEach((n) => n.remove());
      const page = pageById(pageIdOf(side));
      if (!page || !page.bookmark) return;
      const ribbon = el("button", "nb-ribbon");
      ribbon.type = "button";
      ribbon.title = `Bookmark: ${page.bookmark.label}. Click to rename or remove.`;
      ribbon.setAttribute("aria-label", `Bookmark: ${page.bookmark.label}`);
      ribbon.addEventListener("click", () => {
        const label = window.prompt("Rename this bookmark, or clear the name to remove it:", page.bookmark.label);
        if (label === null) return;
        Storage.updateClassNotebookPageMeta(page.id, { bookmark: label.trim() ? { label: label.trim() } : null });
        refreshNotebookExtras();
      });
      pageEl.appendChild(ribbon);
    });
    const btn = $("notebook-bookmark-btn");
    if (btn) {
      const page = pageById(getCurrentNotebookPageInfo().id);
      const on = !!(page && page.bookmark);
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }

  // ---- Pages panel: go to, search, contents -------------------------------

  function pageText(page) {
    const html = (page && page.content) || "";
    const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>|<\/(div|p|li|tr)>/gi, "\n"), "text/html");
    doc.querySelectorAll(".notebook-pic, .nb-pic-resize").forEach((n) => n.remove());
    return doc.body.textContent.replace(/​/g, "").replace(/[ \t]+/g, " ");
  }

  // Same length as the original, so match positions line up.
  const fold = (text) => Array.from(text, (c) => c.normalize("NFD")[0].toLowerCase()).join("");

  function goToPage(index) {
    const pages = allPages();
    const i = Math.max(0, Math.min(pages.length, index));
    flushClassNotebookSaves();
    renderClassNotebookSpread(Math.floor(i / 2), i % 2 ? "right" : "left");
    closePagesPanel();
  }

  function dateLabel(page) {
    return page && page.date && typeof formatNotebookDate === "function" ? formatNotebookDate(page.date) : "";
  }

  function pageButton(index, title, sub, match) {
    const btn = el("button", "link-option nb-pages-row");
    btn.type = "button";
    const head = el("strong", "", title);
    btn.appendChild(head);
    if (sub) btn.appendChild(el("span", "nb-pages-sub", sub));
    if (match) {
      const snippet = el("span", "nb-pages-snippet");
      snippet.append(match.before, el("mark", "", match.hit), match.after);
      btn.appendChild(snippet);
    }
    btn.addEventListener("click", () => goToPage(index));
    return btn;
  }

  function renderSearch(query, list) {
    list.innerHTML = "";
    const q = fold(query.trim());
    if (!q) return;
    let found = 0;
    allPages().forEach((page, index) => {
      if (found >= 60) return;
      const text = Array.from(pageText(page).replace(/\n+/g, " "));
      const at = fold(text.join("")).indexOf(q);
      if (at === -1) return;
      found += 1;
      const start = Math.max(0, at - 30);
      list.appendChild(
        pageButton(index, `Page ${index + 1}`, dateLabel(page), {
          before: (start > 0 ? "…" : "") + text.slice(start, at).join(""),
          hit: text.slice(at, at + q.length).join(""),
          after: text.slice(at + q.length, at + q.length + 40).join("") + "…",
        })
      );
    });
    if (!found) list.appendChild(el("p", "hint", "No pages contain that."));
  }

  function openPagesPanel() {
    const modal = $("notebook-pages-modal");
    modal.innerHTML = "";
    const box = el("div", "notebook-link-modal-box nb-pages-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Pages");
    box.addEventListener("click", (e) => e.stopPropagation());
    const pages = allPages();

    const head = el("div", "nb-pages-head");
    head.append(el("h2", "", "Pages"));
    const close = el("button", "secondary", "Close");
    close.type = "button";
    close.addEventListener("click", closePagesPanel);
    head.appendChild(close);
    box.appendChild(head);

    const go = el("form", "nb-pages-go");
    const goLabel = el("label", "", "Go to page ");
    const goInput = el("input");
    goInput.type = "number";
    goInput.min = "1";
    goInput.max = String(Math.max(1, pages.length));
    goInput.value = String(getCurrentNotebookPageInfo().number);
    goLabel.appendChild(goInput);
    const goBtn = el("button", "", "Go");
    goBtn.type = "submit";
    go.append(goLabel, el("span", "hint", `of ${pages.length}`), goBtn);
    go.addEventListener("submit", (e) => {
      e.preventDefault();
      const n = parseInt(goInput.value, 10);
      if (!isNaN(n)) goToPage(n - 1);
    });
    box.appendChild(go);

    const search = el("input", "nb-pages-search");
    search.type = "search";
    search.placeholder = "Search every page…";
    search.setAttribute("aria-label", "Search every page");
    const results = el("div", "link-option-list nb-pages-results");
    search.addEventListener("input", () => renderSearch(search.value, results));
    box.append(search, results);

    box.appendChild(el("h3", "nb-pages-subhead", "Contents (your bookmarks)"));
    const contents = el("div", "link-option-list");
    let marks = 0;
    pages.forEach((page, index) => {
      if (!page.bookmark) return;
      marks += 1;
      contents.appendChild(pageButton(index, page.bookmark.label, `Page ${index + 1}${dateLabel(page) ? ` · ${dateLabel(page)}` : ""}`));
    });
    if (!marks) contents.appendChild(el("p", "hint", "No bookmarks yet. Use the Bookmark button on a page to add one."));
    box.appendChild(contents);

    modal.appendChild(box);
    modal.hidden = false;
    search.focus();
  }

  function closePagesPanel() {
    const modal = $("notebook-pages-modal");
    modal.hidden = true;
    modal.innerHTML = "";
  }

  // ---- Checklists -----------------------------------------------------------

  function checkLineHtml() {
    return '<div class="nb-check"><span class="nb-box" contenteditable="false">☐</span> </div>';
  }

  function insertChecklist() {
    const at = caretRange();
    const side = at ? at.side : currentSide();
    const editable = editableOf(side);
    const holder = document.createElement("div");
    holder.innerHTML = checkLineHtml();
    const line = holder.firstChild;
    const current = at ? lineOf(at.range.startContainer, editable) : null;
    if (current && current.nodeType === 1 && !current.textContent.trim() && !current.querySelector("img, table")) {
      current.replaceWith(line);
    } else if (current) {
      current.after(line);
    } else {
      editable.appendChild(line);
    }
    placeCaret(line.lastChild, 1);
    changed(side);
  }

  function handleCheckKey(e, side, editable) {
    if (e.key !== "Enter" || e.shiftKey) return false;
    const at = caretRange();
    if (!at) return false;
    const line = lineOf(at.range.startContainer, editable);
    if (!line || !line.classList || !line.classList.contains("nb-check")) return false;
    e.preventDefault();
    const words = line.textContent.replace(/[☐☑ \s]/g, "");
    if (!words) {
      // Enter on an empty item ends the list.
      const plain = document.createElement("div");
      plain.innerHTML = "<br>";
      line.replaceWith(plain);
      placeCaret(plain, 0);
    } else {
      const holder = document.createElement("div");
      holder.innerHTML = checkLineHtml();
      const next = holder.firstChild;
      line.after(next);
      placeCaret(next.lastChild, 1);
    }
    changed(side);
    return true;
  }

  function toggleCheck(box) {
    const line = box.closest(".nb-check");
    const done = !line.classList.contains("nb-done");
    line.classList.toggle("nb-done", done);
    box.textContent = done ? "☑" : "☐";
    persistNotebookSide(sideOfElement(line));
  }

  // ---- Two-column vocab tables -----------------------------------------------

  function insertTable() {
    const at = caretRange();
    const side = at ? at.side : currentSide();
    const editable = editableOf(side);
    const row = "<tr><td><br></td><td><br></td></tr>";
    const holder = document.createElement("div");
    holder.innerHTML =
      `<table class="nb-table"><tbody><tr><td><b>Español</b></td><td><b>English</b></td></tr>${row}${row}</tbody></table>` +
      "<div><br></div>";
    const current = at ? lineOf(at.range.startContainer, editable) : null;
    const nodes = Array.from(holder.childNodes);
    if (current) current.after(...nodes);
    else editable.append(...nodes);
    const firstEmpty = nodes[0].querySelectorAll("td")[2];
    placeCaret(firstEmpty, 0);
    changed(side);
  }

  // Tab moves along the cells; Tab in the last cell adds a row.
  function handleTableKey(e, side) {
    if (e.key !== "Tab") return false;
    const at = caretRange();
    if (!at) return false;
    const start = at.range.startContainer;
    const cell = (start.nodeType === 1 ? start : start.parentNode).closest(".nb-table td");
    if (!cell) return false;
    e.preventDefault();
    const cells = Array.from(cell.closest("table").querySelectorAll("td"));
    let i = cells.indexOf(cell) + (e.shiftKey ? -1 : 1);
    if (i >= cells.length) {
      const tr = document.createElement("tr");
      tr.innerHTML = "<td><br></td><td><br></td>";
      cell.closest("tbody").appendChild(tr);
      changed(side);
      placeCaret(tr.firstChild, 0);
      return true;
    }
    i = Math.max(0, i);
    const target = cells[i];
    const range = document.createRange();
    range.selectNodeContents(target);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  // ---- Highlight colours -------------------------------------------------------

  function setHighlightSample(colour) {
    const sample = document.querySelector("#notebook-highlight-btn .notebook-hl-sample");
    if (sample) sample.style.background = colour;
  }

  function initHighlightMenu() {
    const btn = $("notebook-hl-colour-btn");
    const menu = $("notebook-hl-menu");
    if (!btn || !menu) return;
    try {
      const saved = window.localStorage.getItem("idikai.notebookHighlight");
      if (HIGHLIGHTS.some((h) => h.colour === saved)) window.notebookHighlightColour = saved;
    } catch (e) {
      // default yellow
    }
    setHighlightSample(window.notebookHighlightColour || HIGHLIGHTS[0].colour);
    const keep = (node) => node.addEventListener("mousedown", (e) => e.preventDefault());
    keep(btn);
    HIGHLIGHTS.concat([{ name: "No highlight", colour: "transparent" }]).forEach((h) => {
      const option = el("button", "nb-hl-option");
      option.type = "button";
      const swatch = el("span", "nb-hl-swatch");
      swatch.style.background = h.colour;
      option.append(swatch, h.name);
      keep(option);
      option.addEventListener("click", () => {
        document.execCommand("hiliteColor", false, h.colour);
        if (h.colour !== "transparent") {
          window.notebookHighlightColour = h.colour;
          setHighlightSample(h.colour);
          try {
            window.localStorage.setItem("idikai.notebookHighlight", h.colour);
          } catch (e) {
            // still used for this visit
          }
        }
        menu.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      });
      menu.appendChild(option);
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
      btn.setAttribute("aria-expanded", String(!menu.hidden));
    });
    document.addEventListener("click", (e) => {
      if (!menu.hidden && !menu.contains(e.target)) {
        menu.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  // ---- Picture resizing -------------------------------------------------------

  window.addNotebookPictureHandles = function (container) {
    container.querySelectorAll(".notebook-pic").forEach((pic) => {
      if (pic.querySelector(".nb-pic-resize")) return;
      const handle = el("span", "nb-pic-resize");
      handle.contentEditable = "false";
      handle.title = "Drag to resize";
      pic.appendChild(handle);
    });
  };

  function initPictureResize() {
    let drag = null;
    document.addEventListener("pointerdown", (e) => {
      const handle = e.target.closest && e.target.closest(".nb-pic-resize");
      if (!handle) return;
      const pic = handle.closest(".notebook-pic");
      const img = pic.querySelector("img");
      const editable = pic.closest(".notebook-page-editable");
      if (!img || !editable) return;
      e.preventDefault();
      const style = getComputedStyle(editable);
      const room = editable.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      drag = { pic, img, editable, x: e.clientX, width: img.getBoundingClientRect().width, room };
      try { handle.setPointerCapture(e.pointerId); } catch (err) { /* drag still works without it */ }
    });
    document.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const width = Math.max(60, Math.min(drag.room, drag.width + (e.clientX - drag.x)));
      drag.img.style.width = `${Math.round(width)}px`;
      drag.img.style.maxHeight = "none";
      drag.pic.style.height = "";
    });
    document.addEventListener("pointerup", () => {
      if (!drag) return;
      const { editable } = drag;
      drag = null;
      snapNotebookPictures(editable);
      persistNotebookSide(sideOfElement(editable));
    });
  }

  // ---- Printing / saving as PDF -----------------------------------------------

  function printPages(from, to) {
    const pages = allPages();
    let area = $("notebook-print-area");
    if (!area) {
      area = el("div");
      area.id = "notebook-print-area";
      document.body.appendChild(area);
    }
    area.innerHTML = "";
    for (let i = from; i <= to && i < pages.length; i += 1) {
      const page = pages[i];
      const section = el("section", "nb-print-page");
      const title = el("h2", "", `Page ${i + 1}${dateLabel(page) ? ` · ${dateLabel(page)}` : ""}`);
      section.appendChild(title);
      if (page.bookmark) section.appendChild(el("p", "nb-print-mark", `Bookmark: ${page.bookmark.label}`));
      const body = el("div", "nb-print-body");
      body.innerHTML = page.content || "";
      body.querySelectorAll(".notebook-pic-remove, .nb-pic-resize").forEach((n) => n.remove());
      section.appendChild(body);
      if (page.marginNotes && page.marginNotes.length) {
        const notes = page.marginNotes
          .slice()
          .sort((a, b) => a.line - b.line)
          .map((n) => `line ${n.line - FIRST_WRITING_LINE + 1}: ${n.text}`)
          .join(" · ");
        section.appendChild(el("p", "nb-print-mark", `Margin notes: ${notes}`));
      }
      area.appendChild(section);
    }
    document.body.classList.add("printing-notebook");
    const done = () => {
      document.body.classList.remove("printing-notebook");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  }

  function openPrintPanel() {
    flushClassNotebookSaves();
    const modal = $("notebook-pages-modal");
    modal.innerHTML = "";
    const pages = allPages();
    const current = getCurrentNotebookPageInfo().number;
    const box = el("form", "notebook-link-modal-box nb-pages-box");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Print or save as PDF");
    box.addEventListener("click", (e) => e.stopPropagation());
    box.appendChild(el("h2", "", "Print or save as PDF"));
    box.appendChild(el("p", "hint", "In the print window, choose “Save as PDF” to keep a copy."));
    const range = el("div", "nb-print-range");
    const from = el("input");
    const to = el("input");
    [from, to].forEach((input) => {
      input.type = "number";
      input.min = "1";
      input.max = String(Math.max(1, pages.length));
    });
    const spread = currentSpreadIndex * 2 + 1;
    from.value = String(notebookTextbookOpen ? current : spread);
    to.value = String(notebookTextbookOpen ? current : Math.min(pages.length, spread + 1));
    const fromLabel = el("label", "", "Pages ");
    fromLabel.appendChild(from);
    const toLabel = el("label", "", " to ");
    toLabel.appendChild(to);
    range.append(fromLabel, toLabel);
    box.appendChild(range);
    const actions = el("div", "link-modal-actions");
    const all = el("button", "secondary", "All pages");
    all.type = "button";
    all.addEventListener("click", () => {
      from.value = "1";
      to.value = String(pages.length);
    });
    const cancel = el("button", "secondary", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", closePagesPanel);
    const go = el("button", "", "Print");
    go.type = "submit";
    actions.append(all, cancel, go);
    box.appendChild(actions);
    box.addEventListener("submit", (e) => {
      e.preventDefault();
      const a = parseInt(from.value, 10) || 1;
      const b = parseInt(to.value, 10) || a;
      closePagesPanel();
      printPages(Math.min(a, b) - 1, Math.max(a, b) - 1);
    });
    modal.appendChild(box);
    modal.hidden = false;
  }

  // ---- Wiring ---------------------------------------------------------------

  function refreshNotebookExtras() {
    if (!leftPageId) return;
    sides.forEach((side) => {
      renderMarginNotes(side);
      window.addNotebookPictureHandles(editableOf(side));
    });
    renderBookmarks();
  }
  window.refreshNotebookExtras = refreshNotebookExtras;

  document.addEventListener("DOMContentLoaded", () => {
    if (!$("notebook-book")) return;
    const on = (id, fn) => {
      const node = $(id);
      if (node) node.addEventListener("click", fn);
    };
    // Keep the caret where it is when these toolbar buttons are pressed.
    ["notebook-checklist-btn", "notebook-table-btn"].forEach((id) => {
      const node = $(id);
      if (node) node.addEventListener("mousedown", (e) => e.preventDefault());
    });
    on("notebook-checklist-btn", insertChecklist);
    on("notebook-table-btn", insertTable);
    on("notebook-bookmark-btn", toggleBookmark);
    on("notebook-pages-btn", openPagesPanel);
    on("notebook-print-btn", openPrintPanel);
    on("notebook-zoom-out-btn", () => stepNotebookZoom(-1));
    on("notebook-zoom-in-btn", () => stepNotebookZoom(1));
    $("notebook-pages-modal").addEventListener("click", closePagesPanel);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("notebook-pages-modal").hidden) closePagesPanel();
    });

    sides.forEach((side) => {
      const editable = editableOf(side);
      editable.addEventListener("keydown", (e) => {
        if (handleTableKey(e, side)) return;
        handleCheckKey(e, side, editable);
      });
      editable.addEventListener("click", (e) => {
        const box = e.target.closest(".nb-box");
        if (box) {
          e.preventDefault();
          toggleCheck(box);
        }
      });
      editable.addEventListener("focus", renderBookmarks);
    });

    initMarginNotes();
    initHighlightMenu();
    initPictureResize();
    refreshNotebookExtras();
  });
})();
