/*
  writing-books.js
  -----------------
  Writing "books" (collections), on writing.html. "Make a book" lets you
  tick several entries and bind COPIES of them into one book; the entries
  themselves stay exactly where they are, and later edits to them don't
  change the book. "Show collections" shows every book as a journal;
  opening one reads it through, oldest entry first.

  Loaded after writing-app.js (uses its formatEntryDate and
  renderEntryList).
*/

(function () {
  const COVERS = ["#4B0A14", "#CCB093", "#111111", "#6B0F1A"];

  // Covers follow the order the books were made in, so older books pick up
  // the site's colours too.
  const coverOf = (book) => {
    const order = Storage.getWritingBooks(lang).slice().sort((a, b) => a.createdAt - b.createdAt);
    return Math.max(0, order.findIndex((b) => b.id === book.id)) % COVERS.length;
  };

  let lang = "es";
  let selecting = false;
  let showingCollections = false;
  const picked = new Set();

  const $ = (id) => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, className, onClick) {
    const node = el("button", className, label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const books = () => Storage.getWritingBooks(lang).slice().sort((a, b) => b.createdAt - a.createdAt);

  function dateRange(entries) {
    const dates = entries.map((e) => e.date).filter(Boolean).sort();
    if (!dates.length) return "";
    const first = formatEntryDate(dates[0]);
    const last = formatEntryDate(dates[dates.length - 1]);
    return first === last ? first : `${first} – ${last}`;
  }

  // ---- Ticking entries to bind into a book ----

  function markCards() {
    $("entry-list").querySelectorAll(".entry-card").forEach((card) => {
      const on = picked.has(card.dataset.entryId);
      card.classList.toggle("entry-card-pickable", selecting);
      card.classList.toggle("entry-card-picked", selecting && on);
      if (selecting) card.setAttribute("aria-pressed", String(on));
      else card.removeAttribute("aria-pressed");
    });
    $("book-count").textContent = plural(picked.size, "entry ticked", "entries ticked");
    $("book-create-btn").disabled = picked.size === 0;
  }

  function setSelecting(on) {
    selecting = on;
    picked.clear();
    $("book-bar").hidden = !on;
    $("book-title-input").value = "";
    markCards();
  }

  function createBook(e) {
    e.preventDefault();
    if (!picked.size) return;
    const title = $("book-title-input").value.trim() || "My journal";
    const entries = Storage.getWritingEntries(lang)
      .filter((entry) => picked.has(entry.id))
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || a.createdAt - b.createdAt)
      // A copy of what's written now, not a pointer to the entry.
      .map((entry) => ({ sourceId: entry.id, title: entry.title || "", date: entry.date || "", text: entry.text || "" }));
    Storage.addWritingBook({ language: lang, title, entries, cover: COVERS[books().length % COVERS.length] });
    setSelecting(false);
    setView(true);
  }

  // ---- Book spines beside the entries: a quick way in ----

  function renderSpines() {
    const box = $("book-spines");
    if (!box) return;
    box.innerHTML = "";
    const all = books();
    box.hidden = !all.length;
    all.slice(0, 6).forEach((book, i) => {
      const n = coverOf(book);
      const spine = button("", `wspine${["", " wspine-tan", " wspine-black", ""][n]}`, () => openBook(book.id));
      spine.style.width = `${[48, 40, 44, 50][i % 4]}px`;
      spine.style.height = `${[210, 172, 194, 182][i % 4]}px`;
      spine.appendChild(el("span", "own-text", book.title));
      spine.title = book.title;
      box.appendChild(spine);
    });
  }

  // ---- The shelf of journals ----

  function renderShelf() {
    renderSpines();
    const shelf = $("book-shelf");
    shelf.innerHTML = "";
    const all = books();
    if (!all.length) {
      shelf.appendChild(el("p", "wempty", "No books yet. Use “Make a book” to bind some entries together."));
      return;
    }
    all.forEach((book) => {
      const journal = button("", "journal", () => openBook(book.id));
      journal.style.setProperty("--cover", COVERS[coverOf(book)]);
      journal.setAttribute("aria-label", `Open ${book.title}`);
      const label = el("span", "journal-label");
      label.append(el("span", "journal-title", book.title), el("span", "journal-dates", dateRange(book.entries)));
      journal.append(label, el("span", "journal-count", plural(book.entries.length, "entry", "entries")));
      shelf.appendChild(journal);
    });
  }

  function openBook(bookId) {
    const book = Storage.getWritingBooks(lang).find((b) => b.id === bookId);
    if (!book) return;
    const reader = $("book-reader");
    const pages = $("book-reader-pages");
    $("book-reader-title").textContent = book.title;
    pages.innerHTML = "";
    book.entries.forEach((entry) => {
      const page = el("article", "book-page");
      page.append(
        el("p", "book-page-date", formatEntryDate(entry.date)),
        el("h3", "book-page-title", entry.title || "Untitled entry"),
        el("p", "book-page-text", entry.text)
      );
      pages.appendChild(page);
    });
    reader.dataset.bookId = book.id;
    reader.hidden = false;
    $("book-reader-close").focus();
  }

  const closeBook = () => {
    $("book-reader").hidden = true;
  };

  function renameBook() {
    const id = $("book-reader").dataset.bookId;
    const book = Storage.getWritingBooks(lang).find((b) => b.id === id);
    const title = book && (prompt("Rename this book:", book.title) || "").trim();
    if (!title) return;
    Storage.updateWritingBook(id, { title });
    $("book-reader-title").textContent = title;
    renderShelf();
  }

  function removeBook() {
    if (!confirm("Delete this book? Your original entries are not affected.")) return;
    Storage.deleteWritingBook($("book-reader").dataset.bookId);
    closeBook();
    renderShelf();
  }

  function setView(collections) {
    showingCollections = collections;
    if (collections) setSelecting(false);
    $("entry-list").hidden = collections;
    $("book-shelf").hidden = !collections;
    $("show-collections-btn").textContent = collections ? "Show entries" : "Show collections";
    $("show-collections-btn").setAttribute("aria-pressed", String(collections));
    $("make-book-btn").hidden = collections;
    const title = $("entries-title");
    title.textContent = collections ? "Collections" : "Entries";
    title.dataset.immersionKey = collections ? "collectionsHeading" : "entriesHeading";
    if (typeof retranslateImmersionElement === "function") retranslateImmersionElement(title);
    if (collections) renderShelf();
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!$("book-shelf")) return;
    const param = new URLSearchParams(window.location.search).get("lang");
    lang = SUPPORTED_LANGUAGES.includes(param) ? param : "es";

    renderSpines();
    $("make-book-btn").addEventListener("click", () => setSelecting(!selecting));
    $("show-collections-btn").addEventListener("click", () => setView(!showingCollections));
    $("book-bar").addEventListener("submit", createBook);
    $("book-cancel-btn").addEventListener("click", () => setSelecting(false));
    // While ticking, an entry card selects instead of opening.
    $("entry-list").addEventListener("click", (e) => {
      const card = e.target.closest(".entry-card");
      if (!selecting || !card) return;
      e.preventDefault();
      const id = card.dataset.entryId;
      if (picked.has(id)) picked.delete(id);
      else picked.add(id);
      markCards();
    });
    $("book-reader-close").addEventListener("click", closeBook);
    $("book-rename-btn").addEventListener("click", renameBook);
    $("book-delete-btn").addEventListener("click", removeBook);
    $("book-reader").addEventListener("click", (e) => {
      if (e.target === $("book-reader")) closeBook();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeBook();
    });
  });
})();
