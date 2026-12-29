/*
  notebook-links.js
  -----------------
  Shared by the Class Notebook and the writing page: the link icon that sits
  inside a notebook page, and the book button on a writing entry that puts
  one there. A link lives in the page's own saved HTML (its data-*
  attributes say where it goes), so "which pages link to this entry" is
  answered by looking through the pages. Writing links show as a small book
  (CSS, by data-section).
*/

function escapeHtmlAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildNotebookLinkIconHTML(linkData) {
  const linkId = `nblink_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const name = escapeHtmlAttr(linkData.name);
  // The trailing zero-width space gives the caret somewhere to land
  // right after the icon -- without it, typing immediately after a
  // contenteditable="false" island is awkward/inconsistent across
  // browsers.
  return (
    `<span class="notebook-link-icon" contenteditable="false" data-link-id="${linkId}" ` +
    `data-section="${linkData.section}" data-target-type="${linkData.targetType}" ` +
    `data-target-id="${escapeHtmlAttr(linkData.targetId)}" data-lang="${linkData.lang || ""}" ` +
    `data-name="${name}" title="${name}">🔗</span>\u200B`
  );
}

(function () {
  const pageDoc = (page) => new DOMParser().parseFromString(page.content || "", "text/html");

  function linksTo(page, entryId) {
    if (!(page.content || "").includes("notebook-link-icon")) return false;
    return Array.from(pageDoc(page).querySelectorAll('.notebook-link-icon[data-section="writing"]')).some(
      (icon) => icon.dataset.targetId === entryId
    );
  }

  function pageIsBlank(page) {
    const body = pageDoc(page).body;
    return !body.textContent.replace(/\u200B/g, "").trim() && !body.querySelector("img, table");
  }

  function firstWords(page) {
    const text = pageDoc({ content: (page.content || "").replace(/<br\s*\/?>|<\/(div|p|li|tr)>/gi, "\n") })
      .body.textContent.replace(/[\u200B🔗]/gu, "")
      .trim()
      .split("\n")[0]
      .trim();
    return text.length > 34 ? `${text.slice(0, 34).trim()}…` : text;
  }

  // The first empty page after everything written so far, or a new one.
  function nextBlankPage(lang) {
    const pages = Storage.getClassNotebookPages(lang);
    let last = pages.length - 1;
    while (last >= 0 && pageIsBlank(pages[last])) last -= 1;
    return pages[last + 1] || Storage.addClassNotebookPage(lang);
  }

  // getEntry() returns the saved entry, saving it first if needed, or null
  // when there is nothing written yet.
  function initWritingNotebookLink(lang, getEntry) {
    const button = document.getElementById("entry-notebook-btn");
    const panel = document.getElementById("entry-notebook-panel");
    const where = document.getElementById("entry-notebook-links");
    const select = document.getElementById("entry-notebook-page");
    const status = document.getElementById("entry-notebook-status");
    const addBtn = document.getElementById("entry-notebook-add");
    if (!button || !panel) return;

    function render(entry) {
      const pages = Storage.getClassNotebookPages(lang);
      where.innerHTML = "";
      pages.forEach((page, i) => {
        if (!entry || !linksTo(page, entry.id)) return;
        const a = document.createElement("a");
        a.className = "wlink";
        a.href = `class-notebook.html?lang=${lang}&page=${encodeURIComponent(page.id)}`;
        a.textContent = `Open page ${i + 1}`;
        where.appendChild(a);
      });
      button.classList.toggle("is-linked", where.children.length > 0);

      const place = Storage.getClassNotebookPlace(lang);
      const keep = select.value;
      select.innerHTML = "";
      select.add(new Option("New page", "new"));
      pages.forEach((page, i) => {
        if (pageIsBlank(page) && !(place && place.pageId === page.id)) return;
        const words = firstWords(page);
        const option = new Option(words ? `${i + 1}. ${words}` : `Page ${i + 1}`, page.id);
        select.add(option);
      });
      const wanted = keep || (place && place.pageId);
      if (Array.from(select.options).some((o) => o.value === wanted)) select.value = wanted;
    }

    button.addEventListener("click", () => {
      const open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
      status.textContent = "";
      if (open) render(getEntry());
    });

    addBtn.addEventListener("click", async () => {
      const entry = getEntry();
      if (!entry) {
        status.textContent = "Write something first, then add it to your notebook.";
        return;
      }
      addBtn.disabled = true;
      // The notebook may be open in another tab: start from its latest pages.
      await Storage.refreshFromServer();
      addBtn.disabled = false;
      const page =
        (select.value !== "new" && Storage.getClassNotebookPages(lang).find((p) => p.id === select.value)) || nextBlankPage(lang);
      const number = Storage.getClassNotebookPages(lang).findIndex((p) => p.id === page.id) + 1;
      if (linksTo(page, entry.id)) {
        status.textContent = `Already on page ${number}.`;
        return;
      }
      const name = entry.title || "Untitled entry";
      const icon = buildNotebookLinkIconHTML({ section: "writing", targetType: "entry", targetId: entry.id, lang, name });
      const content = pageIsBlank(page) ? "" : page.content;
      Storage.updateClassNotebookPage(page.id, `${content}<div>${icon} ${escapeHtmlAttr(name)}</div>`);
      render(entry);
      select.value = page.id;
      status.textContent = `Added to page ${number}.`;
    });

    render(getEntry(true));
  }

  window.initWritingNotebookLink = initWritingNotebookLink;
})();
