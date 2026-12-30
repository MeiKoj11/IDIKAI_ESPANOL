/*
  reading-app.js
  --------------
  The Reading bubble: save passages, then read them with click-to-look-up
  (reusing the same Claude/MyMemory backend as Vocab Bank) and a
  one-click "add to a Vocab Bank theme" from the lookup result.

  Spanish passages are tokenized into whitespace-delimited words, each
  individually clickable. Japanese has no spaces, so real word
  segmentation is a much harder problem — instead, each individual KANJI
  character is made clickable, and the backend figures out (from
  context) what word/compound it's actually part of. Hiragana/katakana
  aren't individually interactive yet. See handleKanjiClick() below.
*/

const NEW_THEME_VALUE = "__new_theme__";
const GRAMMAR_NEW_THEME_VALUE = "__new_grammar_theme__";
const READING_NEW_FOLDER_VALUE = "__new_reading_folder__";
const READING_NO_FOLDER_VALUE = ""; // "no folder" in the create form — just an uncategorized/random passage
const READING_FILTER_NO_FOLDER_VALUE = "__no_folder__"; // "only uncategorized" in the filter dropdown
const READING_FILTER_ALL_VALUE = ""; // "all folders" in the filter dropdown

let currentPassage = null;
let selectedWord = null; // the word currently shown in the lookup panel
// AI-generated example sentences currently pending a save — cleared/replaced
// whenever a lookup panel is reopened for a new word, and attached to the
// word record only if "Save to vocab"/"Add to theme" is actually clicked.
let pendingVocabExamples = null;
let pendingLookupExamples = null;
// Whether the passage reader is currently showing the static "furigana
// review" view (built from currentPassage.furiganaLookups) instead of
// the normal interactive click-to-lookup view.
let furiganaReviewActive = false;
// The language context for reading.html (from ?lang=es|ja) — filters the
// passage list, sets the new-passage default language, and picks the
// OCR language pack. passage.html doesn't need this: it reads the
// language straight off the loaded passage instead (authoritative).
let activeReadingLang = null;
// Which folder the passage list is currently filtered to — purely
// organizational, same idea as Vocab Bank themes / Grammar folders, but
// optional (a passage without a folder is just uncategorized).
let activeFolderFilter = READING_FILTER_ALL_VALUE;

const READING_LANGUAGE_NAMES = { es: "Spanish", ja: "Japanese", fr: "French" };

document.addEventListener("DOMContentLoaded", () => {
  const langParam = new URLSearchParams(window.location.search).get("lang");
  if (SUPPORTED_LANGUAGES.includes(langParam)) {
    activeReadingLang = langParam;
    const backLink = document.getElementById("reading-back-link");
    if (backLink) backLink.href = `language-home.html?lang=${langParam}`;
    const header = document.getElementById("reading-header");
    if (header) header.classList.add(`lang-${langParam}`);
  }

  renderPassageFolderSelect();
  initReadingHome();

  const folderSelect = document.getElementById("passage-folder-select");
  if (folderSelect) folderSelect.addEventListener("change", handlePassageFolderSelectChange);

  const newFolderBtn = document.getElementById("passage-new-folder-btn");
  if (newFolderBtn) newFolderBtn.addEventListener("click", createPassageFolder);

  const form = document.getElementById("new-passage-form");
  if (form) form.addEventListener("submit", handleNewPassageSubmit);

  const imageInput = document.getElementById("passage-image-input");
  if (imageInput) imageInput.addEventListener("change", handlePassageImageSelected);

  const dropzone = document.getElementById("image-dropzone");
  if (dropzone) {
    // dragover must be prevented for drop to fire at all.
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("dragover");
    });
    dropzone.addEventListener("drop", handlePassageImageDrop);
  }

  const escalateBtn = document.getElementById("escalate-to-claude-ocr");
  if (escalateBtn) escalateBtn.addEventListener("click", handleEscalateToClaudeOcr);

  const passageId = new URLSearchParams(window.location.search).get("id");

// A passage made from a link starts empty: ask for its text here.
function showEmptyPassageForm() {
  const display = document.getElementById("passage-text-display");
  const form = document.createElement("form");
  form.className = "passage-empty-form";
  const text = document.createElement("textarea");
  text.rows = 14;
  text.required = true;
  text.placeholder = "Paste or type the text here";
  text.setAttribute("aria-label", "Paste or type the text here");
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "vbtn vbtn-red";
  save.textContent = "Save text";
  form.append(text, save);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!text.value.trim()) return;
    save.disabled = true;
    Storage.updatePassage(currentPassage.id, { text: text.value.trim() });
    if (await Storage.whenSaved()) window.location.reload();
    else {
      save.disabled = false;
      alert("Couldn't save. Check your connection and try again.");
    }
  });
  display.hidden = true;
  display.after(form);
}

// ---------------------------------------------------------------------
// Reading progress — powers the "45% read" / "Finished" state shown on
// the Saved Passages list (reading-saved.js). Tracked as a simple
// whole-page scroll percentage rather than isolating the text block,
// since the reader page is essentially just the passage from top to
// bottom; debounced so scrolling doesn't spam writes to storage.
function initReadingProgressTracking(passage) {
  if (!passage) return;
  let saveTimer = null;

  function computeAndSave() {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const pct = scrollable > 4 ? Math.min(100, Math.max(0, Math.round((window.scrollY / scrollable) * 100))) : 100;
    const updates = { readProgress: pct, lastReadAt: Date.now() };
    if (pct >= 97 && !passage.finishedAt) {
      updates.finishedAt = Date.now();
    }
    Object.assign(passage, updates);
    Storage.updatePassage(passage.id, updates);
  }

  window.addEventListener(
    "scroll",
    () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(computeAndSave, 400);
    },
    { passive: true }
  );
  // Record an initial data point so simply opening a passage registers
  // as "started" even before any scrolling happens.
  setTimeout(computeAndSave, 300);
}

  if (passageId) {
    currentPassage = Storage.getPassage(passageId);
    if (currentPassage) {
      document.getElementById("passage-title-heading").textContent = currentPassage.title;
      // Passage reader had no language indicator at all — just the
      // passage's own title — so it was impossible to tell which
      // language you were reading in at a glance. A small badge next
      // to the title fixes that, and the back link now carries the
      // language through too so going back doesn't lose it.
      const langBadge = document.getElementById("passage-lang-badge");
      if (langBadge) langBadge.textContent = (READING_LANGUAGE_NAMES[currentPassage.language] || currentPassage.language).toUpperCase();
      const passageBackLink = document.getElementById("passage-back-link");
      if (passageBackLink) passageBackLink.href = `reading.html?lang=${currentPassage.language}`;
      const passageHeader = document.getElementById("passage-header");
      if (passageHeader) passageHeader.classList.add(`lang-${currentPassage.language}`);
      if (typeof initSectionLinks === "function") {
        initSectionLinks(document.getElementById("passage-links"), { type: "passage", id: currentPassage.id, language: currentPassage.language });
      }
      const readerHint = document.getElementById("reader-hint");
      if (readerHint) {
        readerHint.textContent =
          currentPassage.language === "ja"
            ? "Click any kanji to look it up. Drag to select a phrase or sentence to save a grammar note."
            : "Click any word to look it up. Drag to select a phrase or sentence to save a grammar note.";
      }
      renderPassageReader();
      if (!(currentPassage.text || "").trim()) showEmptyPassageForm();
      renderThemeOptions(linkedVocabThemeId());
      renderSideNotesList();
      updateGrammarNoteCount();
      updateVocabNoteCount();

      // The furigana-review toggle only makes sense for Japanese, and
      // only once at least one lookup's been recorded on this passage —
      // recordFuriganaLookup() unhides it as soon as the first one
      // happens, but a passage revisited later may already have some
      // saved from a previous session.
      const reviewBtn = document.getElementById("toggle-furigana-review");
      if (reviewBtn) {
        reviewBtn.hidden = !(currentPassage.language === "ja" && Array.isArray(currentPassage.furiganaLookups) && currentPassage.furiganaLookups.length > 0);
      }
      if ((currentPassage.text || "").trim()) initReadingProgressTracking(currentPassage);
    } else {
      const notFoundEl = document.getElementById("passage-text-display");
      notFoundEl.textContent = "Passage not found.";
      notFoundEl.dataset.immersionKey = "passageNotFoundText";
    }
  }

  const addBtn = document.getElementById("add-looked-up-word");
  if (addBtn) addBtn.addEventListener("click", handleAddLookedUpWord);

  const saveWordGrammarBtn = document.getElementById("save-word-as-grammar-note");
  if (saveWordGrammarBtn) saveWordGrammarBtn.addEventListener("click", handleSaveWordAsGrammarNoteClick);

  const lookupExamplesBtn = document.getElementById("lookup-generate-examples-btn");
  if (lookupExamplesBtn) lookupExamplesBtn.addEventListener("click", handleGenerateLookupExamplesClick);

  const vocabExamplesBtn = document.getElementById("vocab-generate-examples-btn");
  if (vocabExamplesBtn) vocabExamplesBtn.addEventListener("click", handleGenerateVocabExamplesClick);

  const vocabFuriganaToggleBtn = document.getElementById("vocab-examples-toggle-furigana");
  if (vocabFuriganaToggleBtn) vocabFuriganaToggleBtn.addEventListener("click", () => toggleExamplesFurigana("vocab-examples-list", "vocab-examples-toggle-furigana"));

  const lookupFuriganaToggleBtn = document.getElementById("lookup-examples-toggle-furigana");
  if (lookupFuriganaToggleBtn) lookupFuriganaToggleBtn.addEventListener("click", () => toggleExamplesFurigana("lookup-examples-list", "lookup-examples-toggle-furigana"));

  const deleteBtn = document.getElementById("delete-passage");
  if (deleteBtn) deleteBtn.addEventListener("click", handleDeletePassage);

  const toggleVocabNotesBtn = document.getElementById("toggle-vocab-notes-panel");
  if (toggleVocabNotesBtn) toggleVocabNotesBtn.addEventListener("click", toggleVocabNotesPanel);

  const toggleFuriganaReviewBtn = document.getElementById("toggle-furigana-review");
  if (toggleFuriganaReviewBtn) toggleFuriganaReviewBtn.addEventListener("click", toggleFuriganaReviewView);

  const themeSelect = document.getElementById("add-to-theme-select");
  if (themeSelect) themeSelect.addEventListener("change", handleThemeSelectChange);

  const newThemeBtn = document.getElementById("add-to-theme-new-theme-btn");
  if (newThemeBtn) newThemeBtn.addEventListener("click", createReadingLookupTheme);

  const readerContainer = document.getElementById("passage-text-display");
  if (readerContainer) readerContainer.addEventListener("mouseup", handlePassageSelection);

  const saveGrammarBtn = document.getElementById("save-grammar-note");
  if (saveGrammarBtn) saveGrammarBtn.addEventListener("click", handleSaveGrammarNoteClick);

  const saveStructureBtn = document.getElementById("save-to-structure");
  if (saveStructureBtn) {
    saveStructureBtn.addEventListener("click", () => {
      const phrase = document.getElementById("grammar-phrase").textContent;
      document.getElementById("grammar-panel").hidden = true;
      SaveToGrammar.open({
        phrase,
        sentence: Structures.sentenceAround(currentPassage.text, phrase),
        language: currentPassage.language,
        source: { type: "passage", id: currentPassage.id, title: currentPassage.title },
      });
    });
  }

  const saveGrammarPhraseAsVocabBtn = document.getElementById("save-grammar-phrase-as-vocab");
  if (saveGrammarPhraseAsVocabBtn) saveGrammarPhraseAsVocabBtn.addEventListener("click", handleSaveGrammarPhraseAsVocabClick);

  const toggleBtn = document.getElementById("toggle-grammar-panel");
  if (toggleBtn) toggleBtn.addEventListener("click", toggleGrammarSidePanel);

  const closeBtn = document.getElementById("close-grammar-panel");
  if (closeBtn) closeBtn.addEventListener("click", closeGrammarSidePanel);

  const cancelBtn = document.getElementById("cancel-side-note");
  if (cancelBtn) cancelBtn.addEventListener("click", hideSideNoteForm);

  const sideForm = document.getElementById("side-grammar-note-form");
  if (sideForm) sideForm.addEventListener("submit", handleSideNoteFormSubmit);

  const revealKanjiBtn = document.getElementById("reveal-kanji-meaning");
  if (revealKanjiBtn) revealKanjiBtn.addEventListener("click", handleRevealKanjiMeaning);

  const lookupChangeMeaningBtn = document.getElementById("lookup-change-meaning");
  if (lookupChangeMeaningBtn) lookupChangeMeaningBtn.addEventListener("click", () => handleChangeMeaningClick("lookup"));
  const grammarChangeMeaningBtn = document.getElementById("grammar-change-meaning");
  if (grammarChangeMeaningBtn) grammarChangeMeaningBtn.addEventListener("click", () => handleChangeMeaningClick("grammar"));
  const lookupSaveInfBtn = document.getElementById("lookup-save-infinitive");
  if (lookupSaveInfBtn) lookupSaveInfBtn.addEventListener("click", () => handleSaveInfinitiveClick(lookupSaveInfBtn, "lookup-panel"));
  const grammarSaveInfBtn = document.getElementById("grammar-save-infinitive");
  if (grammarSaveInfBtn) grammarSaveInfBtn.addEventListener("click", () => handleSaveInfinitiveClick(grammarSaveInfBtn, "grammar-panel"));

  const addKanjiBtn = document.getElementById("add-kanji-to-vocab");
  if (addKanjiBtn) addKanjiBtn.addEventListener("click", handleAddKanjiToVocabClick);

  const showKanjiBtn = document.getElementById("show-kanji-in-vocab");
  if (showKanjiBtn) showKanjiBtn.addEventListener("click", handleShowKanjiInVocabClick);

  const vocabAddForm = document.getElementById("vocab-add-form");
  if (vocabAddForm) vocabAddForm.addEventListener("submit", handleVocabAddFormSubmit);

  const vocabThemeSelect = document.getElementById("vocab-add-theme-select");
  if (vocabThemeSelect) vocabThemeSelect.addEventListener("change", handleVocabAddThemeSelectChange);

  const newVocabThemeBtn = document.getElementById("vocab-add-new-theme-btn");
  if (newVocabThemeBtn) newVocabThemeBtn.addEventListener("click", createVocabAddTheme);

  const cancelVocabBtn = document.getElementById("cancel-vocab-add");
  if (cancelVocabBtn) cancelVocabBtn.addEventListener("click", handleCancelVocabAdd);

  const sideThemeSelect = document.getElementById("side-note-theme-select");
  if (sideThemeSelect) sideThemeSelect.addEventListener("change", handleSideThemeSelectChange);

  const newSideFolderBtn = document.getElementById("side-note-new-folder-btn");
  if (newSideFolderBtn) newSideFolderBtn.addEventListener("click", createGrammarSideFolder);

  initSplitResize();

  // Global topbar — reading.html's list uses activeReadingLang (from
  // ?lang=), passage.html has no such filter but knows its own passage's
  // language directly once loaded.
  initTopbar(activeReadingLang || (currentPassage ? currentPassage.language : null));
  if (typeof initHubTasks === "function") {
    initHubTasks(activeReadingLang || (currentPassage ? currentPassage.language : null));
  }

  if (currentPassage) {
    initAppTabs({
      section: "reading",
      language: currentPassage.language,
      label: currentPassage.title || "Untitled passage",
      href: `passage.html?id=${encodeURIComponent(currentPassage.id)}`,
    });
  } else if (document.getElementById("new-passage-form") && activeReadingLang) {
    initAppTabs({
      section: "reading",
      language: activeReadingLang,
      label: `${READING_LANGUAGE_NAMES[activeReadingLang]} Reading`,
      href: `reading.html?lang=${activeReadingLang}`,
    });
  } else {
    initAppTabs(null);
  }
});

// ---------------------------------------------------------------------
// Passage list + creation
// ---------------------------------------------------------------------

// Whitespace word-counting doesn't mean much for Japanese (no spaces),
// so that shows a character count instead.
function wordCount(text, lang) {
  if (lang === "ja") return text.replace(/\s+/g, "").length;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const readingPassages = () =>
  Storage.getPassages().filter((p) => !activeReadingLang || p.language === activeReadingLang);

const passageHref = (p) => `passage.html?id=${encodeURIComponent(p.id)}`;

function readingEl(tag, className, text, key) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  if (key) el.dataset.immersionKey = key;
  return el;
}

function initReadingHome() {
  const form = document.getElementById("new-passage-form");
  if (!form) return; // passage.html
  const toggle = document.getElementById("add-passage-toggle");
  const show = (open) => {
    form.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) document.getElementById("passage-title").focus();
  };
  toggle.addEventListener("click", () => show(form.hidden));
  document.getElementById("cancel-passage-btn").addEventListener("click", () => {
    show(false);
    toggle.focus();
  });
  if (new URLSearchParams(window.location.search).get("add")) show(true);
  renderContinueReading();
  renderPassageFolderPills();
  renderPassageList();
}

// The bubble at the top: whichever passage was read last and isn't finished
// yet, or the newest one if everything is finished.
function renderContinueReading() {
  const box = document.getElementById("continue-reading");
  const newest = (a, b) => (b.lastReadAt || b.createdAt || 0) - (a.lastReadAt || a.createdAt || 0);
  const all = readingPassages().sort(newest);
  const passage = all.find((p) => !p.finishedAt) || all[0];
  box.hidden = !passage;
  if (!passage) return;
  box.innerHTML = "";
  const text = readingEl("div", "read-bub-text");
  text.appendChild(readingEl("h2", "", passage.title));
  const plain = (passage.text || "").replace(/\s+/g, " ").trim();
  let excerpt = plain.slice(0, 160);
  if (plain.length > 160) excerpt = `${passage.language === "ja" ? excerpt : excerpt.replace(/\s+\S*$/, "")}…`;
  const p = readingEl("p", "own-text", excerpt);
  p.lang = passage.language;
  text.appendChild(p);
  const [label, key] = passage.finishedAt
    ? ["Re-read", "reReadButton"]
    : passage.readProgress > 0
      ? ["Continue reading", "continueReadingHome"]
      : ["Start reading", "startReadingHome"];
  const link = readingEl("a", "wbtn", label, key);
  link.href = passageHref(passage);
  box.append(text, link);
}

// Folder filter: All, each real folder, then No folder. Hidden until there
// is at least one folder to choose between.
function renderPassageFolderPills() {
  const box = document.getElementById("passage-folder-pills");
  if (!box) return;
  const folders = Storage.getReadingFolders(activeReadingLang || undefined);
  box.hidden = folders.length === 0;
  box.innerHTML = "";
  const add = (value, label, key) => {
    const pill = readingEl("button", "wpill", label, key);
    pill.type = "button";
    pill.setAttribute("aria-pressed", String(value === activeFolderFilter));
    pill.addEventListener("click", () => {
      activeFolderFilter = value;
      box.querySelectorAll(".wpill").forEach((b) => b.setAttribute("aria-pressed", String(b === pill)));
      renderPassageList();
    });
    box.appendChild(pill);
  };
  add(READING_FILTER_ALL_VALUE, "All", "allFilter");
  folders.forEach((f) => add(f.id, f.name));
  add(READING_FILTER_NO_FOLDER_VALUE, "No folder", "todoNoFolder");
}

function renderPassageList() {
  const list = document.getElementById("reading-home-list");
  if (!list) return;
  list.innerHTML = "";
  const passages = readingPassages()
    .filter((p) => {
      if (activeFolderFilter === READING_FILTER_NO_FOLDER_VALUE) return !p.folderId;
      return !activeFolderFilter || p.folderId === activeFolderFilter;
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (!passages.length) {
    list.appendChild(readingEl("p", "wempty", "No saved passages yet.", "noSavedPassagesYetText"));
    return;
  }
  passages.forEach((p) => {
    const row = readingEl("a", "wrow");
    row.href = passageHref(p);
    const title = readingEl("h3", "", p.title);
    title.lang = p.language;
    const folder = p.folderId ? Storage.getReadingFolder(p.folderId) : null;
    const count = wordCount(p.text || "", p.language);
    const progress = p.finishedAt
      ? readingEl("span", "wrow-meta read-progress", "Finished", "finishedStatus")
      : p.readProgress > 0
        ? readingEl("span", "wrow-meta read-progress", `${p.readProgress}% read`)
        : readingEl("span", "wrow-meta read-progress", "Not started", "notStartedStatus");
    row.append(
      title,
      folder
        ? readingEl("span", "wrow-meta read-folder own-text", folder.name)
        : readingEl("span", "wrow-meta read-folder", "No folder", "todoNoFolder"),
      readingEl("span", "wrow-meta read-count", p.language === "ja" ? `${count} characters` : `${count} words`),
      progress
    );
    list.appendChild(row);
  });
}

// The folder select on the CREATE form — "No folder (random passage)" is
// the default so passage creation works exactly as it always has if you
// don't care about organizing this one, plus "+ New folder…" to set one
// up inline without leaving this page.
function renderPassageFolderSelect(selectedId) {
  const select = document.getElementById("passage-folder-select");
  if (!select) return;
  select.innerHTML = "";

  const noneOpt = document.createElement("option");
  noneOpt.value = READING_NO_FOLDER_VALUE;
  noneOpt.textContent = "No folder (random passage)";
  noneOpt.dataset.immersionKey = "noFolderRandomPassageOption";
  select.appendChild(noneOpt);

  const folders = Storage.getReadingFolders(activeReadingLang || undefined);
  folders.forEach((folder) => {
    const opt = document.createElement("option");
    opt.value = folder.id;
    opt.textContent = folder.name;
    select.appendChild(opt);
  });

  const newOpt = document.createElement("option");
  newOpt.value = READING_NEW_FOLDER_VALUE;
  newOpt.textContent = "+ New folder…";
  newOpt.dataset.immersionKey = "newFolderOption";
  select.appendChild(newOpt);

  select.value = selectedId || READING_NO_FOLDER_VALUE;
}

// Does the actual prompt+save+re-render — called both from the select's
// "change" event (picking "+ New folder…" when other folders already
// exist) AND directly from a dedicated "+ New" button (see
// #passage-new-folder-btn) that works no matter what the select's
// current value is. That button exists specifically because a <select>
// with only ONE option (cold start, no folders yet) never fires "change"
// when you "pick" the option that was already selected by default — the
// button sidesteps that entirely instead of relying on a submit-time
// fallback.
function createPassageFolder() {
  const name = prompt("Name for the new folder:");
  if (!name || !name.trim()) {
    renderPassageFolderSelect(READING_NO_FOLDER_VALUE);
    return;
  }

  const folder = Storage.addReadingFolder(name.trim(), activeReadingLang || "es");
  renderPassageFolderSelect(folder.id);
  renderPassageFolderPills();
}

function handlePassageFolderSelectChange(e) {
  if (e.target.value !== READING_NEW_FOLDER_VALUE) return;
  createPassageFolder();
}

function handleNewPassageSubmit(e) {
  e.preventDefault();
  const titleInput = document.getElementById("passage-title");
  const textInput = document.getElementById("passage-text");
  const title = titleInput.value.trim();
  const text = textInput.value.trim();

  if (!title || !text) {
    alert("Give the passage a title and paste some text.");
    return;
  }

  const folderSelect = document.getElementById("passage-folder-select");
  let folderId = folderSelect ? folderSelect.value : READING_NO_FOLDER_VALUE;
  if (folderId === READING_NEW_FOLDER_VALUE) {
    // Same cold-start case as the other folder/theme selects: if
    // "+ New folder…" is somehow still selected at submit time (e.g. the
    // prompt above was cancelled), just treat this passage as
    // uncategorized rather than blocking the save.
    folderId = READING_NO_FOLDER_VALUE;
  }

  const passage = Storage.addPassage({
    title,
    text,
    language: activeReadingLang || "es",
    folderId: folderId || null,
  });
  window.location.href = `passage.html?id=${encodeURIComponent(passage.id)}`;
}

// Reads a File as a data URL and splits it into the raw base64 payload
// plus its MIME type — what the backend's vision call needs.
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result; // "data:image/png;base64,AAAA..."
      const commaIndex = dataUrl.indexOf(",");
      resolve({ base64: dataUrl.slice(commaIndex + 1), mediaType: file.type || "image/png" });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Screenshot -> text runs in two tiers:
//   1. Local OCR (Tesseract.js, in-browser, free, works on anything
//      including copyrighted book pages since nothing leaves your
//      computer) runs first, always.
//   2. If Tesseract's own confidence score comes back low (a messy,
//      angled, or low-res screenshot), we keep its best-effort text but
//      offer a button to re-read it with Claude's vision model instead,
//      which is far more accurate but costs a small amount of API usage
//      and can't be used for verbatim copyrighted text.
// This keeps the common case (clean screenshots of things you're
// allowed to reproduce) free and fast, while still making the more
// accurate option one click away when it's actually needed.
const LOCAL_OCR_CONFIDENCE_THRESHOLD = 70; // Tesseract's 0-100 mean-confidence score.

let tesseractWorker = null; // lazy singleton, reused across uploads on this page
let tesseractWorkerLang = null; // which OCR language pack it was created with
let lastUploadedImageFile = null; // so the "try Claude instead" button can reuse it

const TESSERACT_LANG_CODES = { es: "spa", ja: "jpn", fr: "fra" };

async function getTesseractWorker() {
  if (typeof Tesseract === "undefined") {
    throw new Error("Local text reader didn't load (check your internet connection).");
  }
  const wantedLang = TESSERACT_LANG_CODES[activeReadingLang] || "spa";
  if (!tesseractWorker || tesseractWorkerLang !== wantedLang) {
    tesseractWorker = await Tesseract.createWorker(wantedLang);
    tesseractWorkerLang = wantedLang;
  }
  return tesseractWorker;
}

// Returns { text, confidence } — confidence is Tesseract's own 0-100
// mean-confidence score for the recognition.
async function runLocalOcr(file) {
  const worker = await getTesseractWorker();
  const { data } = await worker.recognize(file);
  return {
    text: (data.text || "").trim(),
    confidence: typeof data.confidence === "number" ? data.confidence : 0,
  };
}

// Returns { text, error } — the existing Claude vision backend call.
async function runClaudeOcr(file) {
  const { base64, mediaType } = await fileToBase64(file);
  return Translate.extractTextFromImage(base64, mediaType);
}

function setImageStatus(message) {
  const status = document.getElementById("image-extract-status");
  if (status) {
    status.hidden = false;
    status.textContent = message;
  }
}

function showEscalateButton(show) {
  const btn = document.getElementById("escalate-to-claude-ocr");
  if (btn) btn.hidden = !show;
}

function fillPassageTextarea(text, { replace } = {}) {
  const textarea = document.getElementById("passage-text");
  if (!textarea) return;
  if (replace || !textarea.value.trim()) {
    textarea.value = text;
  } else {
    textarea.value = `${textarea.value.trim()}\n\n${text}`;
  }
}

// Shared by both the file-picker input and drag-and-drop.
async function processImageFile(file) {
  if (!file) return;
  if (!file.type || !file.type.startsWith("image/")) {
    setImageStatus("That doesn't look like an image — drop or choose a screenshot instead.");
    return;
  }

  lastUploadedImageFile = file;
  showEscalateButton(false);
  setImageStatus("Reading text locally…");

  try {
    const { text, confidence } = await runLocalOcr(file);
    if (!text) {
      setImageStatus("Couldn't find any readable text locally — you can try Claude's more accurate reader instead.");
      showEscalateButton(true);
      return;
    }

    fillPassageTextarea(text);
    if (confidence >= LOCAL_OCR_CONFIDENCE_THRESHOLD) {
      setImageStatus("Text read locally — check it over before saving.");
    } else {
      setImageStatus(
        "This screenshot looks a bit tricky to read, so the text above is a best-effort local guess — " +
          "want a more accurate pass?"
      );
      showEscalateButton(true);
    }
  } catch (err) {
    console.error("Local OCR failed:", err);
    setImageStatus(`Local text reading failed (${err.message || "unknown error"}) — try Claude's reader instead.`);
    showEscalateButton(true);
  }
}

// Manually-triggered second pass using Claude's vision model — more
// accurate, but costs a small amount of API usage and won't work on
// verbatim copyrighted text (e.g. book excerpts).
async function handleEscalateToClaudeOcr() {
  if (!lastUploadedImageFile) return;
  showEscalateButton(false);
  setImageStatus("Asking Claude to read the image (more accurate, small API cost)…");

  try {
    const { text, error } = await runClaudeOcr(lastUploadedImageFile);
    if (!text) {
      setImageStatus(`Claude couldn't read it either — ${error || "unknown error"}`);
      showEscalateButton(true);
      return;
    }
    fillPassageTextarea(text, { replace: true });
    setImageStatus("Text filled in below using Claude's reader — check it over before saving.");
  } catch (err) {
    console.error("Claude OCR failed:", err);
    setImageStatus(`Claude couldn't read it either — ${err.message || "unknown error"}`);
    showEscalateButton(true);
  }
}

async function handlePassageImageSelected(e) {
  const file = e.target.files && e.target.files[0];
  await processImageFile(file);
  e.target.value = ""; // allow re-selecting the same file later
}

async function handlePassageImageDrop(e) {
  e.preventDefault();
  const dropzone = document.getElementById("image-dropzone");
  if (dropzone) dropzone.classList.remove("dragover");
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  await processImageFile(file);
}

function handleDeletePassage() {
  if (!currentPassage) return;
  if (!confirm(`Delete "${currentPassage.title}"? This can't be undone.`)) return;
  Storage.deletePassage(currentPassage.id);
  window.location.href = "reading.html";
}

// ---------------------------------------------------------------------
// Reader — click any word to look it up
// ---------------------------------------------------------------------

// Text pasted from PDFs, apps, or websites often has a hard line break
// at every wrapped line, not just at actual paragraph breaks — rendered
// verbatim that looks like the passage randomly breaks mid-sentence.
// This collapses those "fake" single line breaks into spaces while
// keeping real paragraph breaks (a blank line) intact.
function normalizeWhitespace(text, lang) {
  // Spanish: wrapped lines get joined back with a space. Japanese has no
  // spaces between words at all, so a "line wrap" and a real line break
  // look identical — joining with "" (nothing) is the only option that
  // doesn't invent spaces in the middle of words.
  const joiner = lang === "ja" ? "" : " ";
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((para) => para.replace(/\s*\n\s*/g, joiner).replace(/[ \t]+/g, lang === "ja" ? "" : " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

// Splits a single paragraph into alternating whitespace / non-whitespace
// tokens so it can be re-joined exactly, while still making each word
// (letters, plus any attached punctuation) individually clickable.
function tokenizePassage(text) {
  return text.split(/(\s+)/);
}

// Strips leading/trailing punctuation so "hablo." looks up "hablo".
// \p{L} = any Unicode letter, so accented Spanish letters count.
function stripPunctuation(token) {
  return token.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
}

// Kanji (CJK Unified Ideographs, plus the Extension A block used for
// some rarer ones) — this is what's individually clickable in Japanese
// passages. Hiragana/katakana fall outside these ranges and are left as
// plain (non-interactive) text alongside the kanji spans.
function isKanji(char) {
  return /[一-鿿㐀-䶿]/.test(char);
}

// The backend needs a sentence, not the whole passage, to correctly
// identify which compound a clicked kanji belongs to. Since Japanese
// doesn't reliably space-delimit anything, this just walks outward from
// the click to the nearest sentence-ending punctuation (。！？, or a
// paragraph edge) on either side.
function extractJapaneseSentenceContext(paragraphText, charIndex) {
  const enders = "。！？";
  let start = 0;
  for (let i = charIndex - 1; i >= 0; i--) {
    if (enders.includes(paragraphText[i])) {
      start = i + 1;
      break;
    }
  }
  let end = paragraphText.length;
  for (let i = charIndex; i < paragraphText.length; i++) {
    if (enders.includes(paragraphText[i])) {
      end = i + 1;
      break;
    }
  }
  return paragraphText.slice(start, end).trim();
}

// Japanese paragraphs render character-by-character: every kanji becomes
// its own clickable span (context resolved per-click via the backend,
// see handleKanjiClick), everything else (hiragana, katakana, punctuation)
// is plain text.
function renderJapaneseParagraph(paragraphText) {
  const p = document.createElement("p");
  Array.from(paragraphText).forEach((char, index) => {
    if (!isKanji(char)) {
      p.appendChild(document.createTextNode(char));
      return;
    }
    const span = document.createElement("span");
    span.className = "clickable-word clickable-kanji";
    span.textContent = char;
    span.dataset.kanji = char;
    const context = extractJapaneseSentenceContext(paragraphText, index);
    span.addEventListener("click", () => handleKanjiClick(span, char, context));
    p.appendChild(span);
  });
  return p;
}

function renderPassageReader() {
  const container = document.getElementById("passage-text-display");
  if (!container || !currentPassage) return;

  container.innerHTML = "";
  const lang = currentPassage.language;
  const paragraphs = normalizeWhitespace(currentPassage.text, lang).split(/\n\n/);

  paragraphs.forEach((paragraphText) => {
    if (lang === "ja") {
      container.appendChild(renderJapaneseParagraph(paragraphText));
      return;
    }
    const p = document.createElement("p");
    tokenizePassage(paragraphText).forEach((token) => {
      const core = stripPunctuation(token);
      if (!token || !core) {
        p.appendChild(document.createTextNode(token));
        return;
      }
      const span = document.createElement("span");
      span.className = "clickable-word";
      span.textContent = token;
      span.dataset.word = core;
      span.addEventListener("click", () => handleWordClick(span, core));
      p.appendChild(span);
    });
    container.appendChild(p);
  });
  refreshSavedHighlights();
}

// Yellow highlights on everything saved from this passage (see
// saved-highlights.js) — re-run whenever a word/note is saved or removed.
function refreshSavedHighlights() {
  if (furiganaReviewActive || !currentPassage || typeof applySavedHighlights !== "function") return;
  applySavedHighlights(document.getElementById("passage-text-display"), currentPassage.id);
}

// ---------------------------------------------------------------------
// Furigana review — after clicking/selecting kanji around a passage, the
// readings looked up along the way are remembered on the passage itself
// (currentPassage.furiganaLookups) so the learner can later switch to a
// static, non-interactive view of the same text with "(furigana)"
// written in brackets right after every word they had to look up —
// useful as a quick re-read/review pass once they're done working
// through a passage the first time.
// ---------------------------------------------------------------------

function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Records (or updates) one {text, furigana} pair on the current passage.
// "text" must be the literal substring as it actually appears in the
// passage — callers are responsible for that guarantee (see
// recordFuriganaLookupFromKanjiResult below for the kanji-panel case,
// where the AI's resolved "word" doesn't always literally match what's
// in the text, e.g. a conjugated verb vs. its dictionary form).
function recordFuriganaLookup(text, furigana) {
  if (!currentPassage || !text || !furigana) return;
  const list = Array.isArray(currentPassage.furiganaLookups) ? currentPassage.furiganaLookups.slice() : [];
  const existingIdx = list.findIndex((entry) => entry.text === text);
  if (existingIdx !== -1) {
    list[existingIdx] = { text, furigana };
  } else {
    list.push({ text, furigana });
  }
  currentPassage.furiganaLookups = list;
  Storage.updatePassage(currentPassage.id, { furiganaLookups: list });

  const reviewBtn = document.getElementById("toggle-furigana-review");
  if (reviewBtn && reviewBtn.hidden && currentPassage.language === "ja") reviewBtn.hidden = false;
}

// The kanji-panel's "word" is the DICTIONARY form of whatever the
// clicked/selected kanji turned out to be part of — for an unconjugated
// word (most nouns, place names, etc.) that's identical to what's
// literally in the passage, but for a conjugated verb/adjective it can
// differ (e.g. clicking 食 inside 食べた returns dictionary form 食べる,
// which never literally appears in that text). Only ever record a
// literal, verifiable substring of the passage — falling back to just
// the clicked/selected characters themselves when the fuller resolved
// word doesn't check out, and skipping entirely rather than guessing
// when even that can't be confirmed.
function recordFuriganaLookupFromKanjiResult(kanji, result) {
  if (!result || !result.furigana || !currentPassage) return;
  if (result.word === kanji || !result.word) {
    recordFuriganaLookup(kanji, result.furigana);
    return;
  }
  const normalized = normalizeWhitespace(currentPassage.text, "ja");
  if (normalized.includes(result.word)) {
    recordFuriganaLookup(result.word, result.furigana);
  }
  // else: dictionary form doesn't literally appear (conjugated form) —
  // skip rather than annotate the wrong text.
}

// Greedy longest-match-first scan — checked against every recorded pair
// at each position rather than a single combined regex, since pairs can
// themselves contain regex-special characters and this stays simple.
function annotateParagraph(paragraphText, pairs) {
  let result = "";
  let i = 0;
  while (i < paragraphText.length) {
    const match = pairs.find((pair) => paragraphText.startsWith(pair.text, i));
    if (match) {
      result += `${escapeHtml(match.text)}<span class="furigana-annotation">(${escapeHtml(match.furigana)})</span>`;
      i += match.text.length;
    } else {
      result += escapeHtml(paragraphText[i]);
      i += 1;
    }
  }
  return result;
}

function renderFuriganaAnnotatedView() {
  const container = document.getElementById("passage-text-display");
  if (!container || !currentPassage) return;

  const pairs = (currentPassage.furiganaLookups || [])
    .filter((p) => p.text && p.furigana)
    .slice()
    .sort((a, b) => b.text.length - a.text.length);

  const paragraphs = normalizeWhitespace(currentPassage.text, currentPassage.language).split(/\n\n/);
  container.innerHTML = paragraphs.map((paragraphText) => `<p>${annotateParagraph(paragraphText, pairs)}</p>`).join("");
}

function toggleFuriganaReviewView() {
  furiganaReviewActive = !furiganaReviewActive;
  const btn = document.getElementById("toggle-furigana-review");
  if (furiganaReviewActive) {
    renderFuriganaAnnotatedView();
    if (btn) {
      btn.textContent = "Show original";
      btn.dataset.immersionKey = "showOriginalPassageButton";
    }
  } else {
    renderPassageReader();
    if (btn) {
      btn.textContent = "Show furigana for looked-up words";
      btn.dataset.immersionKey = "showFuriganaReviewButton";
    }
  }
}

// Builds the "grammar" caption for a recognized conjugated verb form,
// e.g. "saber (to know) — imperfect subjunctive, yo".
function formatConjugationInfo(ci) {
  const parts = [`${ci.infinitive} (${ci.infinitiveEnglish})`, ci.tense];
  if (ci.person) parts[1] = `${ci.tense}, ${ci.person}`;
  return parts.join(" — ");
}

async function handleWordClick(span, word) {
  document.querySelectorAll(".clickable-word.selected").forEach((el) => el.classList.remove("selected"));
  span.classList.add("selected");
  selectedWord = word;

  const grammarPanel = document.getElementById("grammar-panel");
  if (grammarPanel) grammarPanel.hidden = true;

  const panel = document.getElementById("lookup-panel");
  panel.hidden = false;
  document.getElementById("lookup-word").textContent = word;
  const lookupResultEl = document.getElementById("lookup-result");
  lookupResultEl.textContent = "Looking up…";
  lookupResultEl.dataset.immersionKey = "lookingUpStatus";
  document.getElementById("lookup-grammar").textContent = "";
  document.getElementById("add-looked-up-word").hidden = true;
  setInfinitiveButton("lookup-save-infinitive", null, null, null);
  const lookupChangeBtn = document.getElementById("lookup-change-meaning");
  if (lookupChangeBtn) {
    lookupChangeBtn.hidden = true;
    lookupChangeBtn.dataset.text = word;
  }
  const saveWordGrammarResetBtn = document.getElementById("save-word-as-grammar-note");
  if (saveWordGrammarResetBtn) saveWordGrammarResetBtn.hidden = true;

  // A fresh lookup invalidates any examples generated for whatever word
  // was shown here before.
  pendingLookupExamples = null;
  const examplesBtn = document.getElementById("lookup-generate-examples-btn");
  const examplesStatus = document.getElementById("lookup-examples-status");
  const examplesList = document.getElementById("lookup-examples-list");
  if (examplesBtn) examplesBtn.hidden = true;
  if (examplesStatus) {
    examplesStatus.hidden = true;
    examplesStatus.textContent = "";
    delete examplesStatus.dataset.immersionKey;
  }
  if (examplesList) {
    examplesList.hidden = true;
    examplesList.innerHTML = "";
  }

  // Was hardcoded to "es" — harmless while Spanish was the only non-
  // Japanese language, but wrong for any other passage language (e.g.
  // French), so it now reads the passage's own language.
  const wordClickLang = (currentPassage && currentPassage.language) || "es";
  const result = await Translate.lookupTranslation(word, wordClickLang, "en");
  if (!result || !result.translation) {
    const noResultEl = document.getElementById("lookup-result");
    noResultEl.textContent = "No translation found — you can still add it manually from Vocab Bank.";
    noResultEl.dataset.immersionKey = "noTranslationFoundHint";
    if (lookupChangeBtn) lookupChangeBtn.hidden = false;
    return;
  }
  if (lookupChangeBtn) lookupChangeBtn.hidden = false;

  // This is the actual looked-up translation (dynamic, user-facing data,
  // not app UI chrome) — must NOT carry over the "lookingUpStatus" key
  // from above, or immersion mode would incorrectly overwrite it.
  const finalResultEl = document.getElementById("lookup-result");
  delete finalResultEl.dataset.immersionKey;
  finalResultEl.textContent = result.translation;
  document.getElementById("add-looked-up-word").dataset.english = result.translation;
  document.getElementById("add-looked-up-word").hidden = false;
  if (examplesBtn) examplesBtn.hidden = false;

  // A single clicked word can just as easily be worth a grammar note
  // (an inflected verb form, an odd usage) as a vocab entry — offer
  // both here too, same as the drag-select phrase flow already does,
  // instead of only ever offering "Add to theme".
  const saveWordGrammarBtn = document.getElementById("save-word-as-grammar-note");
  if (saveWordGrammarBtn) {
    saveWordGrammarBtn.dataset.word = word;
    saveWordGrammarBtn.dataset.translation = result.translation;
    saveWordGrammarBtn.hidden = false;
  }

  if (result.conjugationInfo) {
    document.getElementById("lookup-grammar").textContent = formatConjugationInfo(result.conjugationInfo);
    document.getElementById("add-looked-up-word").dataset.grammar = formatConjugationInfo(result.conjugationInfo);
    document.getElementById("add-looked-up-word").dataset.infinitive = result.conjugationInfo.infinitive || "";
    document.getElementById("add-looked-up-word").dataset.infinitiveEnglish = result.conjugationInfo.infinitiveEnglish || "";
    setInfinitiveButton("lookup-save-infinitive", result.conjugationInfo.infinitive, result.conjugationInfo.infinitiveEnglish, word);
  } else {
    delete document.getElementById("add-looked-up-word").dataset.grammar;
    delete document.getElementById("add-looked-up-word").dataset.infinitive;
    delete document.getElementById("add-looked-up-word").dataset.infinitiveEnglish;
  }
}

async function handleGenerateLookupExamplesClick() {
  if (!selectedWord) return;
  const status = document.getElementById("lookup-examples-status");
  const list = document.getElementById("lookup-examples-list");
  const meaning = document.getElementById("add-looked-up-word").dataset.english || "";
  list.hidden = true;
  list.innerHTML = "";
  status.hidden = false;
  status.textContent = "Generating…";
  status.dataset.immersionKey = "generatingExamplesStatus";

  const examplesLang = (currentPassage && currentPassage.language) || "es";
  const { examples, error } = await Translate.generateExampleSentences(selectedWord, examplesLang, meaning);

  if (!examples) {
    console.error("generate-examples failed:", error);
    status.textContent = "Couldn't generate examples — try again.";
    status.dataset.immersionKey = "generateExamplesFailedHint";
    pendingLookupExamples = null;
    return;
  }

  status.hidden = true;
  status.textContent = "";
  delete status.dataset.immersionKey;
  pendingLookupExamples = examples;
  renderExamplesList(list, examples);
}

// ---------------------------------------------------------------------
// Kanji lookup (Japanese passages only) — click any kanji for its
// furigana/meaning (resolved as part of whatever word/compound it's
// actually in, via the surrounding sentence), then either add it
// straight to the Vocab Bank or, if it's already saved, jump to it.
// ---------------------------------------------------------------------

// Scans every saved word in every Japanese theme for one whose target-
// language side is (or contains) this word/compound — used both to show
// the "you already know this!" notice and to power "show in vocab".
function findExistingJapaneseWord(word) {
  if (!word) return null;
  const japaneseThemeIds = new Set(Storage.getThemes().filter((t) => t.language === "ja").map((t) => t.id));
  const match = Storage.getWords().find(
    (w) => japaneseThemeIds.has(w.themeId) && w.targetLang && w.targetLang.trim() === word.trim()
  );
  if (!match) return null;
  return { word: match, theme: Storage.getTheme(match.themeId) };
}

// Fills in the furigana/meaning text for a lookup result — split out
// from runKanjiLookup so the "already in your deck" path can call this
// only once the learner asks to reveal it (see handleRevealKanjiMeaning)
// instead of immediately.
//
// When exactly one kanji was clicked and it turned out to be part of a
// larger compound, the character's own standalone meaning (kanjiMeaning)
// is genuinely different information from the compound's combined
// meaning — showing only the compound meaning made it look like that
// was the character's own meaning, which it usually isn't. Both get
// shown, clearly labeled apart.
function displayKanjiResult(kanji, result) {
  const charMeaningEl = document.getElementById("kanji-char-meaning");
  const meaningEl = document.getElementById("kanji-meaning");
  // Always dynamic, looked-up content from here on — clear any leftover
  // "lookingUpStatus" key so immersion mode doesn't mistranslate it.
  delete meaningEl.dataset.immersionKey;
  document.getElementById("kanji-furigana").textContent = result.furigana || "";

  const isSingleChar = Array.from(kanji).length === 1;
  const isPartOfLargerWord = result.word && result.word !== kanji;

  if (isSingleChar && isPartOfLargerWord && result.kanjiMeaning) {
    charMeaningEl.hidden = false;
    charMeaningEl.textContent = `${kanji} by itself: ${result.kanjiMeaning}`;
    meaningEl.textContent = `As part of ${result.word}: ${result.meaning || ""}`;
  } else {
    charMeaningEl.hidden = true;
    charMeaningEl.textContent = "";
    meaningEl.textContent = result.meaning || "";
  }

  const dictFormEl = document.getElementById("kanji-dictionary-form");
  if (dictFormEl) {
    if (result.dictionaryForm) {
      dictFormEl.hidden = false;
      dictFormEl.textContent = result.dictionaryFormEnglish
        ? `Dictionary form: ${result.dictionaryForm} (${result.dictionaryFormEnglish})`
        : `Dictionary form: ${result.dictionaryForm}`;
    }
    if (result.dictionaryForm) setInfinitiveButton("grammar-save-infinitive", result.dictionaryForm, result.dictionaryFormEnglish, phrase); else {
      dictFormEl.hidden = true;
      dictFormEl.textContent = "";
    }
  }
}

// Shared by both a single-kanji click and a drag-selected kanji
// compound (see handleKanjiSelectionLookup below) — "kanji" here can be
// one character or a short run of them, "context" is the sentence
// they're part of.
async function runKanjiLookup(kanji, context) {
  const grammarPanel = document.getElementById("grammar-panel");
  if (grammarPanel) grammarPanel.hidden = true;
  const wordPanel = document.getElementById("lookup-panel");
  if (wordPanel) wordPanel.hidden = true;

  const panel = document.getElementById("kanji-panel");
  if (!panel) return;
  panel.hidden = false;
  document.getElementById("kanji-char").textContent = kanji;
  document.getElementById("kanji-furigana").textContent = "";
  document.getElementById("kanji-char-meaning").hidden = true;
  const dictFormResetEl = document.getElementById("kanji-dictionary-form");
  if (dictFormResetEl) { dictFormResetEl.hidden = true; dictFormResetEl.textContent = ""; }
  const kanjiMeaningEl = document.getElementById("kanji-meaning");
  kanjiMeaningEl.textContent = "Looking up…";
  kanjiMeaningEl.dataset.immersionKey = "lookingUpStatus";
  const notice = document.getElementById("kanji-deck-notice");
  notice.hidden = true;
  document.getElementById("add-kanji-to-vocab").hidden = true;
  document.getElementById("show-kanji-in-vocab").hidden = true;
  const revealBtn = document.getElementById("reveal-kanji-meaning");
  revealBtn.hidden = true;

  const result = await Translate.lookupKanji(kanji, context);
  if (!result || !result.word) {
    // Show the real reason when we have one (server unreachable, server
    // error, empty result, etc) instead of always blaming the server —
    // the server can easily be running fine and this endpoint still
    // failed for its own reason.
    const failedMeaningEl = document.getElementById("kanji-meaning");
    delete failedMeaningEl.dataset.immersionKey;
    failedMeaningEl.textContent = (result && result.error) || "No lookup found — check the server is running.";
    return;
  }

  const addBtn = document.getElementById("add-kanji-to-vocab");
  const showBtn = document.getElementById("show-kanji-in-vocab");
  addBtn.dataset.word = result.word;
  addBtn.dataset.furigana = result.furigana || "";
  addBtn.dataset.meaning = result.meaning || "";
  addBtn.dataset.sourceExcerpt = kanji;
  addBtn.dataset.infinitive = result.dictionaryForm || "";
  addBtn.dataset.infinitiveEnglish = result.dictionaryFormEnglish || "";
  showBtn.dataset.word = kanji;

  recordFuriganaLookupFromKanjiResult(kanji, result);

  // Deliberately checked against "kanji" (exactly what was clicked or
  // selected) rather than "result.word" (the backend's contextually-
  // resolved compound). Clicking one kanji that's merely PART OF a
  // compound you've saved isn't the same as knowing that compound — e.g.
  // clicking 言 alone shouldn't say "you know this" just because 言葉 is
  // in your deck. Only an exact match — the same combination of kanji
  // you actually saved — counts as "already known".
  const existing = findExistingJapaneseWord(kanji);
  if (existing) {
    // Already-known word: don't hand over the answer straight away —
    // show only the "you know this" nudge and a "Show meaning" button,
    // so the learner has to try recalling it first.
    notice.hidden = false;
    notice.textContent = "You should know this kanji — it's in your deck! Try to recall it before revealing.";
    notice.dataset.immersionKey = "kanjiInDeckNotice";
    showBtn.hidden = false;
    addBtn.hidden = true;
    const clearedMeaningEl = document.getElementById("kanji-meaning");
    delete clearedMeaningEl.dataset.immersionKey;
    clearedMeaningEl.textContent = "";
    revealBtn.hidden = false;
    revealBtn.dataset.kanji = kanji;
    revealBtn.dataset.word = result.word;
    revealBtn.dataset.furigana = result.furigana || "";
    revealBtn.dataset.meaning = result.meaning || "";
    revealBtn.dataset.kanjiMeaning = result.kanjiMeaning || "";
    revealBtn.dataset.dictionaryForm = result.dictionaryForm || "";
    revealBtn.dataset.dictionaryFormEnglish = result.dictionaryFormEnglish || "";
  } else {
    // New word: nothing to test yet, so just show it.
    displayKanjiResult(kanji, result);
    addBtn.hidden = false;
    showBtn.hidden = true;
  }
}

function handleRevealKanjiMeaning() {
  const btn = document.getElementById("reveal-kanji-meaning");
  displayKanjiResult(btn.dataset.kanji || "", {
    word: btn.dataset.word || "",
    furigana: btn.dataset.furigana || "",
    meaning: btn.dataset.meaning || "",
    kanjiMeaning: btn.dataset.kanjiMeaning || "",
    dictionaryForm: btn.dataset.dictionaryForm || "",
    dictionaryFormEnglish: btn.dataset.dictionaryFormEnglish || "",
  });
  btn.hidden = true;
}

function handleKanjiClick(span, kanji, context) {
  document.querySelectorAll(".clickable-kanji.selected").forEach((el) => el.classList.remove("selected"));
  span.classList.add("selected");
  return runKanjiLookup(kanji, context);
}

// Drag-selecting a run of kanji (one character or a whole compound) is
// the same lookup as clicking a single kanji, just resolved directly
// from the selected text instead of guessed from a one-character click
// — see handlePassageSelection below for how this gets routed to here
// vs. the grammar-note phrase flow.
function handleKanjiSelectionLookup(text) {
  document.querySelectorAll(".clickable-kanji.selected").forEach((el) => el.classList.remove("selected"));
  const normalized = normalizeWhitespace(currentPassage.text, "ja");
  const idx = normalized.indexOf(text);
  const context = idx === -1 ? text : extractJapaneseSentenceContext(normalized, idx);
  return runKanjiLookup(text, context);
}

function handleAddKanjiToVocabClick() {
  const addBtn = document.getElementById("add-kanji-to-vocab");
  openGrammarSidePanel("vocab");
  showVocabAddForm({
    word: addBtn.dataset.word || "",
    furigana: addBtn.dataset.furigana || "",
    meaning: addBtn.dataset.meaning || "",
    sourceExcerpt: addBtn.dataset.sourceExcerpt || addBtn.dataset.word || "",
    infinitive: addBtn.dataset.infinitive
      ? `${addBtn.dataset.infinitive}${addBtn.dataset.infinitiveEnglish ? ` (${addBtn.dataset.infinitiveEnglish})` : ""}`
      : "",
  });

  const bottomPanel = document.getElementById("kanji-panel");
  if (bottomPanel) bottomPanel.hidden = true;
}

function handleShowKanjiInVocabClick() {
  const showBtn = document.getElementById("show-kanji-in-vocab");
  const existing = findExistingJapaneseWord(showBtn.dataset.word || "");
  if (!existing) return;

  openGrammarSidePanel("vocab");
  showVocabExisting(existing);

  const bottomPanel = document.getElementById("kanji-panel");
  if (bottomPanel) bottomPanel.hidden = true;
}

// ---------------------------------------------------------------------
// Phrase selection — drag-select a phrase/sentence for a grammar note
// ---------------------------------------------------------------------

// Every character in the selection is kanji (isKanji, imported from the
// character-tokenization section above) — a drag-select over a whole
// compound like 言葉, as opposed to a phrase/sentence that also has
// hiragana/particles mixed in.
function isAllKanji(text) {
  return text.length > 0 && Array.from(text).every((ch) => isKanji(ch));
}

// A plain click (no drag) leaves the browser selection collapsed, so
// this only fires for an actual multi-character drag-select — normal
// single-word clicks keep working through each span's own listener
// above, untouched.
function handlePassageSelection() {
  const selection = window.getSelection ? window.getSelection() : null;
  if (!selection || selection.isCollapsed) return;

  const text = selection.toString().trim();
  if (!text) return;

  const container = document.getElementById("passage-text-display");
  if (!container || !container.contains(selection.anchorNode)) return;

  // Japanese: highlighting a run of pure kanji (one character or a
  // whole compound, e.g. 言葉) is a vocabulary lookup, not a grammar
  // note — same destination as clicking a single kanji, just resolved
  // directly from the selected text instead of guessed from context.
  // A selection with any hiragana/katakana/punctuation mixed in (a real
  // phrase or sentence) falls through to the grammar-note flow below.
  if (currentPassage && currentPassage.language === "ja" && isAllKanji(text)) {
    handleKanjiSelectionLookup(text);
    return;
  }

  // Word-count doesn't work for Japanese (no spaces to split on — the
  // whole selection would count as "1 word" and always get rejected),
  // so this requires a minimum number of actual characters instead,
  // which works for either language.
  if (text.replace(/\s+/g, "").length < 3) return;

  showGrammarPanel(text);
}

// ---- Learner-corrected meanings + saving infinitives ----

function readingLang() {
  return (currentPassage && currentPassage.language) || "es";
}

// explainGrammar has no language argument, so overrides are applied here
// (Translate.lookupTranslation applies them itself for single words).
function applyReadingMeaningOverrides(result, phrase) {
  if (!Storage.getMeaningOverride) return result;
  const lang = readingLang();
  const own = Storage.getMeaningOverride(lang, phrase);
  if (!result && !own) return result;
  const out = result ? { ...result } : { translation: own, furigana: "", dictionaryForm: "", dictionaryFormEnglish: "", structure: "", explanation: "" };
  if (own) out.translation = own;
  if (out.dictionaryForm) {
    const infOwn = Storage.getMeaningOverride(lang, out.dictionaryForm);
    if (infOwn) out.dictionaryFormEnglish = infOwn;
  }
  return out;
}

function setInfinitiveButton(btnId, infinitive, infinitiveEnglish, sourceExcerpt) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  if (!infinitive) {
    btn.hidden = true;
    return;
  }
  btn.dataset.infinitive = infinitive;
  btn.dataset.infinitiveEnglish = infinitiveEnglish || "";
  btn.dataset.sourceExcerpt = sourceExcerpt || infinitive;
  btn.textContent = `Save infinitive: ${infinitive}`;
  btn.dataset.immersionKey = "saveInfinitiveButton";
  btn.dataset.immersionVars = JSON.stringify({ word: infinitive });
  if (typeof retranslateImmersionElement === "function") retranslateImmersionElement(btn);
  btn.hidden = false;
}

function handleSaveInfinitiveClick(btn, panelId) {
  openGrammarSidePanel("vocab");
  showVocabAddForm({
    word: btn.dataset.infinitive || "",
    meaning: btn.dataset.infinitiveEnglish || "",
    sourceExcerpt: btn.dataset.sourceExcerpt || "",
  });
  const form = document.getElementById("vocab-add-form");
  if (form) form.dataset.isVerb = "1";
  const panel = document.getElementById(panelId);
  if (panel) panel.hidden = true;
}

// Replaces the AI meaning with the learner's own. From then on this is the
// only meaning used: future lookups return it and any saved vocab cards for
// the word are updated (Storage.setMeaningOverride).
function handleChangeMeaningClick(which) {
  const isLookup = which === "lookup";
  const btn = document.getElementById(isLookup ? "lookup-change-meaning" : "grammar-change-meaning");
  const resultEl = document.getElementById(isLookup ? "lookup-result" : "grammar-translation");
  const text = btn && btn.dataset.text;
  if (!text || !resultEl) return;
  const current = Storage.getMeaningOverride(readingLang(), text) || resultEl.textContent || "";
  const meaning = prompt(immT("meaningOfPrompt", `Meaning of "${text}":`, { word: text }), current);
  if (!meaning || !meaning.trim()) return;
  const value = meaning.trim();
  Storage.setMeaningOverride(readingLang(), text, value);

  delete resultEl.dataset.immersionKey;
  resultEl.textContent = value;
  if (isLookup) {
    const addBtn = document.getElementById("add-looked-up-word");
    addBtn.dataset.english = value;
    addBtn.hidden = false;
    const gBtn = document.getElementById("save-word-as-grammar-note");
    if (gBtn) {
      gBtn.dataset.word = text;
      gBtn.dataset.translation = value;
      gBtn.hidden = false;
    }
    // If this word IS an infinitive shown on the save button, keep it in sync.
    const infBtn = document.getElementById("lookup-save-infinitive");
    if (infBtn && !infBtn.hidden && infBtn.dataset.infinitive.toLowerCase() === text.toLowerCase()) infBtn.dataset.infinitiveEnglish = value;
  } else {
    const saveBtn = document.getElementById("save-grammar-note");
    if (saveBtn) {
      saveBtn.dataset.translation = value;
      saveBtn.hidden = false;
    }
    const vocabBtn = document.getElementById("save-grammar-phrase-as-vocab");
    if (vocabBtn) {
      vocabBtn.dataset.word = text;
      vocabBtn.dataset.meaning = value;
      vocabBtn.hidden = false;
    }
  }
  updateVocabNoteCount();
  renderVocabNotesList();
}

async function showGrammarPanel(phrase) {
  const wordPanel = document.getElementById("lookup-panel");
  if (wordPanel) wordPanel.hidden = true;

  const panel = document.getElementById("grammar-panel");
  if (!panel) return;
  panel.hidden = false;

  document.getElementById("grammar-phrase").textContent = phrase;
  document.getElementById("grammar-furigana").textContent = "";
  const grammarTranslationEl = document.getElementById("grammar-translation");
  grammarTranslationEl.textContent = "Looking up…";
  grammarTranslationEl.dataset.immersionKey = "lookingUpStatus";
  const dictFormEl = document.getElementById("grammar-dictionary-form");
  if (dictFormEl) {
    dictFormEl.hidden = true;
    dictFormEl.textContent = "";
  }
  document.getElementById("grammar-structure-text").textContent = "";
  document.getElementById("grammar-hint-text").textContent = "";
  document.getElementById("save-grammar-note").hidden = true;
  const vocabBtn = document.getElementById("save-grammar-phrase-as-vocab");
  if (vocabBtn) vocabBtn.hidden = true;
  setInfinitiveButton("grammar-save-infinitive", null, null, null);
  const grammarChangeBtn = document.getElementById("grammar-change-meaning");
  if (grammarChangeBtn) {
    grammarChangeBtn.hidden = true;
    grammarChangeBtn.dataset.text = phrase;
  }

  const context = currentPassage ? currentPassage.text : "";
  const result = applyReadingMeaningOverrides(await Translate.explainGrammar(phrase, context), phrase);
  if (grammarChangeBtn) grammarChangeBtn.hidden = false;

  const saveBtn = document.getElementById("save-grammar-note");
  saveBtn.dataset.phrase = phrase;

  if (!result || !result.translation) {
    const failedTranslationEl = document.getElementById("grammar-translation");
    failedTranslationEl.textContent = "Couldn't look this up automatically — you can still save it and write your own notes.";
    failedTranslationEl.dataset.immersionKey = "grammarLookupFailedHint";
    saveBtn.dataset.translation = "";
    saveBtn.dataset.structure = "";
    saveBtn.dataset.explanation = "";
  } else {
    const successTranslationEl = document.getElementById("grammar-translation");
    delete successTranslationEl.dataset.immersionKey;
    successTranslationEl.textContent = result.translation;
    document.getElementById("grammar-furigana").textContent = result.furigana || "";
    if (result.furigana) recordFuriganaLookup(phrase, result.furigana);
    document.getElementById("grammar-structure-text").textContent = result.structure || "";
    document.getElementById("grammar-hint-text").textContent = result.explanation || "";
    saveBtn.dataset.translation = result.translation;
    saveBtn.dataset.structure = result.structure || "";
    saveBtn.dataset.explanation = result.explanation || "";

    // Only filled in when the phrase turned out to be a single inflected
    // verb (see GRAMMAR_EXPLAIN_PROMPT) — a full phrase/sentence leaves
    // this null, so the row just stays hidden for those.
    if (dictFormEl && result.dictionaryForm) {
      dictFormEl.hidden = false;
      dictFormEl.textContent = result.dictionaryFormEnglish
        ? `Dictionary form: ${result.dictionaryForm} (${result.dictionaryFormEnglish})`
        : `Dictionary form: ${result.dictionaryForm}`;
    }

    // The same phrase can just as easily be a vocab item as a grammar
    // note (a single conjugated word dragged/selected, not just a full
    // sentence pattern) — offering both lets the learner pick whichever
    // actually fits instead of forcing everything through "grammar note".
    if (vocabBtn) {
      vocabBtn.dataset.word = phrase;
      vocabBtn.dataset.furigana = result.furigana || "";
      vocabBtn.dataset.meaning = result.translation;
      vocabBtn.dataset.infinitive = result.dictionaryForm || "";
      vocabBtn.dataset.infinitiveEnglish = result.dictionaryFormEnglish || "";
      vocabBtn.hidden = false;
    }
  }
  saveBtn.hidden = false;
}

function handleSaveWordAsGrammarNoteClick() {
  const btn = document.getElementById("save-word-as-grammar-note");
  openGrammarSidePanel("grammar");
  showSideNoteForm({
    sentence: btn.dataset.word || "",
    translation: btn.dataset.translation || "",
    structure: "",
    explanation: "",
  });

  const bottomPanel = document.getElementById("lookup-panel");
  if (bottomPanel) bottomPanel.hidden = true;
}

function handleSaveGrammarPhraseAsVocabClick() {
  const btn = document.getElementById("save-grammar-phrase-as-vocab");
  openGrammarSidePanel("vocab");
  showVocabAddForm({
    word: btn.dataset.word || "",
    furigana: btn.dataset.furigana || "",
    meaning: btn.dataset.meaning || "",
    infinitive: btn.dataset.infinitive ? `${btn.dataset.infinitive}${btn.dataset.infinitiveEnglish ? ` (${btn.dataset.infinitiveEnglish})` : ""}` : "",
  });

  const bottomPanel = document.getElementById("grammar-panel");
  if (bottomPanel) bottomPanel.hidden = true;
}

// Opens the in-page grammar notes panel with a form pre-filled from the
// phrase you just looked up — no page navigation, so the passage stays
// visible on the right the whole time.
function handleSaveGrammarNoteClick() {
  const btn = document.getElementById("save-grammar-note");
  openGrammarSidePanel("grammar");
  showSideNoteForm({
    sentence: btn.dataset.phrase || "",
    translation: btn.dataset.translation || "",
    structure: btn.dataset.structure || "",
    explanation: btn.dataset.explanation || "",
  });

  const bottomPanel = document.getElementById("grammar-panel");
  if (bottomPanel) bottomPanel.hidden = true;
}

// ---------------------------------------------------------------------
// Grammar side panel — in-page notes form + list, resizable against the
// passage reader instead of navigating to a separate page.
// ---------------------------------------------------------------------

// Swaps the side panel between its content modes without touching the
// open/close/resize mechanics (same panel element, same divider, same
// remembered width) — "grammar" is the notes form/list, "vocab" is the
// kanji/word add-or-existing display, "vocab-notes" is the saved-from-
// this-passage vocab list (mirrors "grammar"'s saved-notes list).
function showPanelMode(mode) {
  const panel = document.getElementById("grammar-side-panel");
  const title = document.getElementById("side-panel-title");
  const grammarContent = document.getElementById("grammar-mode-content");
  const vocabContent = document.getElementById("vocab-panel-content");
  const vocabNotesContent = document.getElementById("vocab-notes-content");
  if (panel) panel.dataset.mode = mode;
  if (title) {
    const headingKey = mode === "vocab" ? "vocabHeading" : mode === "vocab-notes" ? "vocabNotesHeading" : "grammarNotesHeading";
    title.dataset.immersionKey = headingKey;
    title.textContent = mode === "vocab" ? "Vocab" : mode === "vocab-notes" ? "Vocab notes" : "Grammar notes";
  }
  if (grammarContent) grammarContent.hidden = mode !== "grammar";
  if (vocabContent) vocabContent.hidden = mode !== "vocab";
  if (vocabNotesContent) vocabNotesContent.hidden = mode !== "vocab-notes";
  if (mode === "vocab-notes") renderVocabNotesList();
}

function openGrammarSidePanel(mode) {
  const panel = document.getElementById("grammar-side-panel");
  const divider = document.getElementById("split-divider");
  const main = document.getElementById("reading-main");
  if (panel) panel.hidden = false;
  if (divider) divider.hidden = false;
  if (main) main.classList.add("main-wide");
  showPanelMode(mode || "grammar");
}

function closeGrammarSidePanel() {
  const panel = document.getElementById("grammar-side-panel");
  const divider = document.getElementById("split-divider");
  const main = document.getElementById("reading-main");
  if (panel) panel.hidden = true;
  if (divider) divider.hidden = true;
  if (main) main.classList.remove("main-wide");
  hideSideNoteForm();
  hideVocabPanelContent();
}

// Shared by both header toggle buttons ("Grammar notes" and "Vocab
// notes"): if the panel's closed, open it straight to that mode; if
// it's already open showing that same mode, close it; if it's open
// showing something else, just switch to that mode without closing.
function togglePanelMode(mode) {
  const panel = document.getElementById("grammar-side-panel");
  if (!panel) return;
  if (!panel.hidden && panel.dataset.mode === mode) {
    closeGrammarSidePanel();
  } else {
    openGrammarSidePanel(mode);
  }
}

function toggleGrammarSidePanel() {
  togglePanelMode("grammar");
}

function toggleVocabNotesPanel() {
  togglePanelMode("vocab-notes");
}

function showSideNoteForm(prefill) {
  const form = document.getElementById("side-grammar-note-form");
  if (!form) return;
  form.hidden = false;

  document.getElementById("side-note-sentence-display").textContent = prefill.sentence || "";
  document.getElementById("side-note-translation-display").textContent = prefill.translation || "";

  const details = document.getElementById("side-note-hint-details");
  document.getElementById("side-note-structure-text").textContent = prefill.structure || "";
  document.getElementById("side-note-explanation-text").textContent = prefill.explanation || "";
  if (details) details.hidden = !(prefill.structure || prefill.explanation);

  document.getElementById("side-note-notes").value = "";
  document.getElementById("side-note-tags").value = "";
  renderSideThemeOptions();

  form.dataset.sentence = prefill.sentence || "";
  form.dataset.translation = prefill.translation || "";
}

function hideSideNoteForm() {
  const form = document.getElementById("side-grammar-note-form");
  if (form) form.hidden = true;
}

function renderSideThemeOptions(selectId) {
  const select = document.getElementById("side-note-theme-select");
  if (!select) return;
  select.innerHTML = "";

  const noteLang = currentPassage ? currentPassage.language : "es";
  const themes = Storage.getGrammarThemes(noteLang);
  themes.forEach((theme) => {
    const opt = document.createElement("option");
    opt.value = theme.id;
    opt.textContent = theme.name;
    select.appendChild(opt);
  });

  const newOpt = document.createElement("option");
  newOpt.value = GRAMMAR_NEW_THEME_VALUE;
  newOpt.textContent = "+ New folder…";
  newOpt.dataset.immersionKey = "newFolderOption";
  select.appendChild(newOpt);

  if (selectId) {
    select.value = selectId;
  } else if (themes.length === 0) {
    select.value = GRAMMAR_NEW_THEME_VALUE;
  }
}

// See createPassageFolder() above for why this also has a dedicated
// button (#side-note-new-folder-btn) instead of relying only on the
// select's "change" event.
function createGrammarSideFolder() {
  const name = prompt("Name for the new folder:");
  const noteLang = currentPassage ? currentPassage.language : "es";
  const existingThemes = Storage.getGrammarThemes(noteLang);
  if (!name || !name.trim()) {
    renderSideThemeOptions(existingThemes.length ? existingThemes[0].id : null);
    return;
  }

  const theme = Storage.addGrammarTheme(name.trim(), noteLang);
  renderSideThemeOptions(theme.id);
}

function handleSideThemeSelectChange(e) {
  if (e.target.value !== GRAMMAR_NEW_THEME_VALUE) return;
  createGrammarSideFolder();
}

function handleSideNoteFormSubmit(e) {
  e.preventDefault();
  const form = document.getElementById("side-grammar-note-form");
  const themeSelect = document.getElementById("side-note-theme-select");
  let themeId = themeSelect.value;

  if (!themeId || themeId === GRAMMAR_NEW_THEME_VALUE) {
    // Covers the case where "+ New folder…" was the ONLY option (no
    // folders exist yet) and was already selected by default — a
    // <select>'s change event never fires for "picking" a value that
    // was already selected, so this is the reliable fallback rather
    // than depending on handleSideThemeSelectChange having run.
    const name = prompt("Name for the new folder:");
    if (!name || !name.trim()) return;
    const theme = Storage.addGrammarTheme(name.trim(), currentPassage ? currentPassage.language : "es");
    renderSideThemeOptions(theme.id);
    themeId = theme.id;
  }

  Storage.addGrammarNote({
    themeId,
    sentence: form.dataset.sentence || "",
    translation: form.dataset.translation || "",
    notes: document.getElementById("side-note-notes").value.trim(),
    tags: document
      .getElementById("side-note-tags")
      .value.trim()
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    sourcePassageId: currentPassage ? currentPassage.id : null,
    sourcePassageTitle: currentPassage ? currentPassage.title : null,
  });

  hideSideNoteForm();
  renderSideNotesList();
  updateGrammarNoteCount();
}

// ---------------------------------------------------------------------
// Vocab mode of the side panel — either shows a kanji/word that's
// already saved (with a link to open it in the full Vocab Bank), or a
// form to add a newly-looked-up kanji straight into a theme.
// ---------------------------------------------------------------------

function hideVocabPanelContent() {
  const existing = document.getElementById("vocab-existing-display");
  if (existing) existing.hidden = true;
  const form = document.getElementById("vocab-add-form");
  if (form) form.hidden = true;
}

function showVocabExisting(match) {
  hideVocabPanelContent();
  const existing = document.getElementById("vocab-existing-display");
  if (!existing) return;
  existing.hidden = false;

  const vocabDeckNoticeEl = document.getElementById("vocab-deck-notice-detail");
  vocabDeckNoticeEl.textContent = "You should know this kanji — it's in your deck!";
  vocabDeckNoticeEl.dataset.immersionKey = "kanjiInDeckNoticeShort";
  document.getElementById("vocab-existing-word").textContent = match.word.targetLang;
  document.getElementById("vocab-existing-furigana").textContent = match.word.furigana || "";
  document.getElementById("vocab-existing-meaning").textContent = match.word.english;
  document.getElementById("vocab-existing-theme").textContent = match.theme ? `Folder: ${match.theme.name}` : "";

  const link = document.getElementById("open-full-vocab-link");
  if (link && match.theme) link.href = `theme.html?id=${encodeURIComponent(match.theme.id)}`;
}

function showVocabAddForm(prefill) {
  hideVocabPanelContent();
  const form = document.getElementById("vocab-add-form");
  if (!form) return;
  form.hidden = false;

  document.getElementById("vocab-add-word").value = (prefill && prefill.word) || "";
  document.getElementById("vocab-add-furigana").value = (prefill && prefill.furigana) || "";
  document.getElementById("vocab-add-meaning").value = (prefill && prefill.meaning) || "";
  document.getElementById("vocab-add-infinitive").value = (prefill && prefill.infinitive) || "";
  // Kanji/furigana only apply to Japanese — French/Spanish just get Word + Meaning.
  const isJa = readingLang() === "ja";
  const furiganaLabel = document.getElementById("vocab-add-furigana-label");
  if (furiganaLabel) furiganaLabel.hidden = !isJa;
  const wordLabel = document.getElementById("vocab-add-word-label");
  if (wordLabel) {
    wordLabel.textContent = isJa ? "Word / kanji" : "Word";
    wordLabel.dataset.immersionKey = isJa ? "wordKanjiLabel" : "wordOnlyLabel";
  }
  delete form.dataset.isVerb;
  // Not a visible field — carried through to handleVocabAddFormSubmit so
  // the saved word can be located back in the passage later (the "word"
  // field above is sometimes a dictionary form that doesn't literally
  // appear in the text, e.g. from the kanji panel, so this is tracked
  // separately rather than reusing it).
  form.dataset.sourceExcerpt = (prefill && (prefill.sourceExcerpt || prefill.word)) || "";
  renderVocabAddThemeOptions(linkedVocabThemeId());

  // Each time this panel is (re)opened for a word, any example sentences
  // generated for a PREVIOUS word are stale — clear them out rather than
  // risk saving the wrong word's examples if the learner forgets to
  // regenerate before hitting save.
  pendingVocabExamples = null;
  const status = document.getElementById("vocab-examples-status");
  const list = document.getElementById("vocab-examples-list");
  if (status) {
    status.hidden = true;
    status.textContent = "";
    delete status.dataset.immersionKey;
  }
  if (list) {
    list.hidden = true;
    list.innerHTML = "";
  }
}

async function handleGenerateVocabExamplesClick() {
  const word = document.getElementById("vocab-add-word").value.trim();
  const meaning = document.getElementById("vocab-add-meaning").value.trim();
  if (!word) return;

  const status = document.getElementById("vocab-examples-status");
  const list = document.getElementById("vocab-examples-list");
  list.hidden = true;
  list.innerHTML = "";
  status.hidden = false;
  status.textContent = "Generating…";
  status.dataset.immersionKey = "generatingExamplesStatus";

  const examplesLang = currentPassage ? currentPassage.language : "es";
  const { examples, error } = await Translate.generateExampleSentences(word, examplesLang, meaning);

  if (!examples) {
    console.error("generate-examples failed:", error);
    status.textContent = "Couldn't generate examples — try again.";
    status.dataset.immersionKey = "generateExamplesFailedHint";
    pendingVocabExamples = null;
    return;
  }

  status.hidden = true;
  status.textContent = "";
  delete status.dataset.immersionKey;
  pendingVocabExamples = examples;
  renderExamplesList(list, examples);
}

// Shared by the vocab-add panel and the word-lookup panel — a plain
// bulleted list, target-language sentence first, an optional hiragana
// reading (Japanese only, hidden until the "See hiragana" toggle next to
// the list is clicked — see toggleExamplesFurigana), then the English
// translation underneath in smaller, muted text.
function renderExamplesList(listEl, examples) {
  listEl.innerHTML = "";
  listEl.classList.remove("show-furigana");
  let hasFurigana = false;

  examples.forEach((ex) => {
    const li = document.createElement("li");
    const textLine = document.createElement("div");
    textLine.className = "example-text";
    textLine.textContent = ex.text || "";
    li.appendChild(textLine);

    if (ex.furigana) {
      hasFurigana = true;
      const furiganaLine = document.createElement("div");
      furiganaLine.className = "example-furigana";
      furiganaLine.textContent = ex.furigana;
      li.appendChild(furiganaLine);
    }

    const translationLine = document.createElement("div");
    translationLine.className = "example-translation";
    translationLine.textContent = ex.translation || "";
    li.appendChild(translationLine);
    listEl.appendChild(li);
  });
  listEl.hidden = false;

  // The toggle button lives just outside the <ul> (same id prefix, see
  // markup) so it survives listEl.innerHTML resets above.
  const toggleBtn = document.getElementById(listEl.id === "vocab-examples-list" ? "vocab-examples-toggle-furigana" : "lookup-examples-toggle-furigana");
  if (toggleBtn) {
    toggleBtn.hidden = !hasFurigana;
    toggleBtn.textContent = "See hiragana";
    toggleBtn.dataset.immersionKey = "seeHiraganaButton";
  }
}

function toggleExamplesFurigana(listId, toggleBtnId) {
  const listEl = document.getElementById(listId);
  const toggleBtn = document.getElementById(toggleBtnId);
  if (!listEl || !toggleBtn) return;
  const showing = listEl.classList.toggle("show-furigana");
  toggleBtn.textContent = showing ? "Hide hiragana" : "See hiragana";
  toggleBtn.dataset.immersionKey = showing ? "hideHiraganaButton" : "seeHiraganaButton";
}

function renderVocabAddThemeOptions(selectId) {
  const select = document.getElementById("vocab-add-theme-select");
  if (!select) return;
  select.innerHTML = "";

  const vocabAddLang = currentPassage ? currentPassage.language : "es";
  const themes = Storage.getThemes().filter((t) => t.language === vocabAddLang);
  themes.forEach((theme) => {
    const opt = document.createElement("option");
    opt.value = theme.id;
    opt.textContent = theme.name;
    select.appendChild(opt);
  });

  const newOpt = document.createElement("option");
  newOpt.value = NEW_THEME_VALUE;
  newOpt.textContent = "+ Create new theme…";
  newOpt.dataset.immersionKey = "createNewThemeOption";
  select.appendChild(newOpt);

  if (selectId) {
    select.value = selectId;
  } else if (themes.length === 0) {
    select.value = NEW_THEME_VALUE;
  }
}

// See createPassageFolder() above for why this also has a dedicated
// button (#vocab-add-new-theme-btn) instead of relying only on the
// select's "change" event.
function createVocabAddTheme() {
  const name = prompt("Name for the new theme:");
  const vocabAddLang = currentPassage ? currentPassage.language : "es";
  const existingThemes = Storage.getThemes().filter((t) => t.language === vocabAddLang);
  if (!name || !name.trim()) {
    renderVocabAddThemeOptions(existingThemes.length ? existingThemes[0].id : null);
    return;
  }

  const theme = Storage.addTheme(name.trim(), vocabAddLang);
  renderVocabAddThemeOptions(theme.id);
}

function handleVocabAddThemeSelectChange(e) {
  if (e.target.value !== NEW_THEME_VALUE) return;
  createVocabAddTheme();
}

function handleVocabAddFormSubmit(e) {
  e.preventDefault();
  const themeSelect = document.getElementById("vocab-add-theme-select");
  let themeId = themeSelect.value;

  if (!themeId || themeId === NEW_THEME_VALUE) {
    // Same cold-start case as the grammar folder select: if no themes in
    // this passage's language exist yet, "+ Create new theme…" is the
    // only, pre-selected option, so its change event never fires — handle
    // it here instead.
    const name = prompt("Name for the new theme:");
    if (!name || !name.trim()) return;
    const theme = Storage.addTheme(name.trim(), currentPassage ? currentPassage.language : "es");
    renderVocabAddThemeOptions(theme.id);
    themeId = theme.id;
  }

  const word = document.getElementById("vocab-add-word").value.trim();
  const furigana = document.getElementById("vocab-add-furigana").value.trim();
  const meaning = document.getElementById("vocab-add-meaning").value.trim();
  const infinitive = document.getElementById("vocab-add-infinitive").value.trim();
  if (!word || !meaning) return;

  const form = document.getElementById("vocab-add-form");
  const isVerb = form && form.dataset.isVerb === "1";
  const saved = Storage.addWordIfNotDuplicate(themeId, {
    english: meaning,
    targetLang: word,
    furigana,
    notes: "",
    infinitive,
    exampleSentences: pendingVocabExamples || undefined,
    sourcePassageId: currentPassage ? currentPassage.id : undefined,
    sourceExcerpt: (form && form.dataset.sourceExcerpt) || word,
  });
  updateVocabNoteCount();
  renderVocabNotesList();
  if (saved && isVerb) tagSavedInfinitiveAsVerb(saved);

  if (saved) {
    const theme = Storage.getTheme(themeId);
    showVocabUndoToast(saved, immT("addedToThemeToast", `${word} — added to ${theme ? theme.name : "your vocab deck"}.`, { word, theme: theme ? theme.name : "" }));
  } else {
    showVocabUndoToast(null, immT("alreadyInThemeToast", `${word} is already in that theme.`, { word }));
  }
  closeGrammarSidePanel();
}

// A saved infinitive needs partOfSpeech + verbType/verbClass so the
// conjugation tests pick it up and can test it in every tense.
async function tagSavedInfinitiveAsVerb(word) {
  const lang = readingLang();
  const updates = { partOfSpeech: "verb" };
  const inf = (word.targetLang || "").trim().toLowerCase();
  if (lang === "es" || lang === "fr") {
    const ending = inf.replace(/^se\s+|^s'/, "").slice(-2);
    if (["ar", "er", "ir", "re"].includes(ending)) updates.verbType = ending;
  }
  try {
    const info = await Translate.lookupTranslation(word.targetLang, lang, "en");
    if (info && info.verbType) updates.verbType = info.verbType;
    if (info && info.verbClass) updates.verbClass = info.verbClass;
  } catch (e) {
    // ending-based guess above is good enough offline
  }
  Storage.updateWord(word.id, updates);
}

function linkedVocabThemeId() {
  if (!currentPassage || typeof getFirstLinkedId !== "function") return null;
  return getFirstLinkedId("passage", currentPassage.id, "vocabTheme");
}

// ---- Undo for vocab saves ----
// Saving to the wrong theme used to be undoable only from Vocab Bank. Now
// every save shows a toast with Undo, and each word in "Vocab notes" has a
// Remove button (both delete the saved card; Undo on a removal restores it).

function immT(key, fallback, vars) {
  return typeof t === "function" ? t(key, fallback, vars) : fallback;
}

let vocabToastTimer = null;

function showVocabUndoToast(savedWord, message, onUndo) {
  let toast = document.getElementById("vocab-undo-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "vocab-undo-toast";
    toast.className = "vocab-undo-toast";
    document.body.appendChild(toast);
  }
  toast.innerHTML = "";
  const msg = document.createElement("span");
  msg.textContent = message;
  toast.appendChild(msg);

  if (savedWord || onUndo) {
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.textContent = immT("undoButton", "Undo");
    undoBtn.addEventListener("click", () => {
      if (onUndo) onUndo();
      else Storage.deleteWord(savedWord.id);
      updateVocabNoteCount();
      renderVocabNotesList();
      toast.hidden = true;
    });
    toast.appendChild(undoBtn);
  }
  toast.hidden = false;
  clearTimeout(vocabToastTimer);
  vocabToastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 10000);
}

function removeSavedVocabWord(word) {
  const { id, ...copy } = word;
  Storage.deleteWord(id);
  updateVocabNoteCount();
  renderVocabNotesList();
  showVocabUndoToast(null, immT("removedFromVocabToast", `${word.targetLang} — removed from vocab.`, { word: word.targetLang }), () => {
    Storage.addWord(copy);
  });
}

function handleCancelVocabAdd() {
  hideVocabPanelContent();
}

function updateGrammarNoteCount() {
  const badge = document.getElementById("grammar-note-count");
  if (!badge || !currentPassage) return;
  const count = Storage.getGrammarNotes().filter((n) => n.sourcePassageId === currentPassage.id).length;
  badge.textContent = String(count);
  refreshSavedHighlights();
}

function updateVocabNoteCount() {
  const badge = document.getElementById("vocab-note-count");
  if (!badge || !currentPassage) return;
  const count = Storage.getWords().filter((w) => w.sourcePassageId === currentPassage.id).length;
  badge.textContent = String(count);
  refreshSavedHighlights();
}

function renderVocabNotesList() {
  const list = document.getElementById("vocab-notes-list");
  if (!list || !currentPassage) return;

  const words = Storage.getWords().filter((w) => w.sourcePassageId === currentPassage.id);
  list.innerHTML = "";

  if (words.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-hint";
    li.textContent = "No vocab saved from this passage yet.";
    li.dataset.immersionKey = "noVocabSavedFromPassageText";
    list.appendChild(li);
    return;
  }

  words
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .forEach((word) => list.appendChild(buildSideVocabNoteCard(word)));
}

function buildSideVocabNoteCard(word) {
  const li = document.createElement("li");
  li.className = "word-item vocab-note-item";
  li.tabIndex = 0;

  const main = document.createElement("div");
  main.className = "word-main";

  const text = document.createElement("span");
  text.className = "word-label";
  let label = `${word.english} — ${word.targetLang}`;
  if (word.furigana) label += ` (${word.furigana})`;
  text.textContent = label;
  main.appendChild(text);

  li.appendChild(main);

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "secondary";
  removeBtn.textContent = "Remove from vocab";
  removeBtn.dataset.immersionKey = "removeFromVocabButton";
  removeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    removeSavedVocabWord(word);
  });
  li.appendChild(removeBtn);

  const locate = () => scrollToPassageExcerpt(word.sourceExcerpt || word.targetLang);
  li.addEventListener("click", locate);
  li.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      locate();
    }
  });

  return li;
}

// Finds the exact occurrence of "excerpt" inside paragraphEl (which can
// be split across several text nodes and spans — Japanese kanji render
// one span per character, everything else renders one span per token,
// with plain text nodes for whitespace/punctuation/hiragana in between)
// and wraps just that text in a <mark>, returning it. Works by walking
// every text node to build one concatenated string alongside a lookup
// back to (node, offset), finding the excerpt in that string, then
// pointing a Range at the matching real DOM positions — this is exact
// regardless of how the surrounding markup is chopped up, unlike trying
// to match against individual spans one at a time.
function highlightExcerptInParagraph(paragraphEl, excerpt) {
  const walker = document.createTreeWalker(paragraphEl, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let fullText = "";
  let node;
  while ((node = walker.nextNode())) {
    textNodes.push({ node, start: fullText.length });
    fullText += node.textContent;
  }

  const idx = fullText.indexOf(excerpt);
  if (idx === -1) return null;
  const endIdx = idx + excerpt.length;

  const locate = (offset) => {
    for (let i = textNodes.length - 1; i >= 0; i--) {
      if (offset >= textNodes[i].start) return { node: textNodes[i].node, offset: offset - textNodes[i].start };
    }
    return null;
  };
  const startLoc = locate(idx);
  const endLoc = locate(endIdx);
  if (!startLoc || !endLoc) return null;

  const range = document.createRange();
  try {
    range.setStart(startLoc.node, startLoc.offset);
    range.setEnd(endLoc.node, endLoc.offset);
    const mark = document.createElement("mark");
    mark.className = "flash-highlight-word";
    range.surroundContents(mark);
    return mark;
  } catch (e) {
    // surroundContents throws if the range only partially selects an
    // element it doesn't fully contain — rare, but fall back cleanly
    // rather than leaving a half-wrapped DOM behind.
    return null;
  }
}

// Removes a highlight <mark> added above without losing anything it
// wrapped (including any click listeners still attached to the original
// spans inside it — surroundContents moves nodes into the mark, it
// doesn't clone them, so unwrapping restores them exactly as they were).
function unwrapHighlightMark(mark) {
  const parent = mark.parentNode;
  if (!parent) return;
  while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
  parent.removeChild(mark);
}

// Used by the vocab notes list (click a saved word to jump to where it
// appears in the passage) — scrolls to and briefly highlights the exact
// saved text if it can be pinpointed, falling back to flashing the whole
// containing paragraph if not (e.g. the excerpt no longer appears
// verbatim because the passage text was edited after the word was
// saved).
function scrollToPassageExcerpt(excerpt) {
  if (!excerpt) return;
  const container = document.getElementById("passage-text-display");
  if (!container) return;

  const paragraphs = Array.from(container.querySelectorAll("p"));
  const match = paragraphs.find((p) => p.textContent.includes(excerpt));
  if (!match) {
    alert("Couldn't find that word in the current passage text.");
    return;
  }

  const mark = highlightExcerptInParagraph(match, excerpt);
  if (mark) {
    mark.scrollIntoView({ behavior: "smooth", block: "center" });
    void mark.offsetWidth;
    mark.classList.add("flash-highlight-word");
    setTimeout(() => unwrapHighlightMark(mark), 1700);
    return;
  }

  // Fallback: exact wrap failed (e.g. straddled a partially-selected
  // element) — still flash the paragraph so the word isn't a total dead
  // end.
  match.scrollIntoView({ behavior: "smooth", block: "center" });
  match.classList.remove("flash-highlight");
  void match.offsetWidth;
  match.classList.add("flash-highlight");
  setTimeout(() => match.classList.remove("flash-highlight"), 1700);
}

function renderSideNotesList() {
  const list = document.getElementById("side-grammar-notes-list");
  if (!list || !currentPassage) return;

  const notes = Storage.getGrammarNotes().filter((n) => n.sourcePassageId === currentPassage.id);
  list.innerHTML = "";

  if (notes.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-hint";
    li.textContent = "No notes saved from this passage yet.";
    li.dataset.immersionKey = "noNotesSavedFromPassageText";
    list.appendChild(li);
    return;
  }

  notes
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .forEach((note) => list.appendChild(buildSideNoteCard(note)));
}

function buildSideNoteCard(note) {
  const li = document.createElement("li");
  li.className = "word-item grammar-note-item";

  const sentenceEl = document.createElement("div");
  sentenceEl.className = "grammar-note-sentence";
  sentenceEl.textContent = note.sentence;
  li.appendChild(sentenceEl);

  if (note.notes) {
    const notesEl = document.createElement("p");
    notesEl.textContent = note.notes;
    li.appendChild(notesEl);
  }

  if (note.tags && note.tags.length) {
    const tagsRow = document.createElement("div");
    tagsRow.className = "tag-row";
    note.tags.forEach((tag) => {
      const pill = document.createElement("span");
      pill.className = "tag-pill";
      pill.textContent = tag;
      tagsRow.appendChild(pill);
    });
    li.appendChild(tagsRow);
  }

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "secondary delete-note-btn";
  deleteBtn.textContent = "Delete";
  deleteBtn.dataset.immersionKey = "btnDelete";
  deleteBtn.addEventListener("click", () => {
    if (!confirm("Delete this note? This can't be undone.")) return;
    Storage.deleteGrammarNote(note.id);
    renderSideNotesList();
    updateGrammarNoteCount();
  });
  li.appendChild(deleteBtn);

  return li;
}

// Drag the divider to resize the grammar panel against the reader.
// Width is clamped and remembered across passages via localStorage.
function initSplitResize() {
  const divider = document.getElementById("split-divider");
  const panel = document.getElementById("grammar-side-panel");
  const container = document.getElementById("split-container");
  if (!divider || !panel || !container) return;

  const savedWidth = localStorage.getItem("reading.splitPanelWidth");
  if (savedWidth) panel.style.flexBasis = `${savedWidth}px`;

  let dragging = false;

  divider.addEventListener("mousedown", (e) => {
    dragging = true;
    divider.classList.add("dragging");
    e.preventDefault();
  });

  document.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const rect = container.getBoundingClientRect();
    let newWidth = e.clientX - rect.left;
    const min = 220;
    const max = rect.width * 0.7;
    newWidth = Math.max(min, Math.min(max, newWidth));
    panel.style.flexBasis = `${newWidth}px`;
    localStorage.setItem("reading.splitPanelWidth", String(Math.round(newWidth)));
  });

  document.addEventListener("mouseup", () => {
    if (!dragging) return;
    dragging = false;
    divider.classList.remove("dragging");
  });
}

function renderThemeOptions(selectId) {
  const select = document.getElementById("add-to-theme-select");
  if (!select) return;
  select.innerHTML = "";

  const passageLang = currentPassage ? currentPassage.language : "es";
  const themes = Storage.getThemes().filter((t) => t.language === passageLang);
  themes.forEach((theme) => {
    const opt = document.createElement("option");
    opt.value = theme.id;
    opt.textContent = theme.name;
    select.appendChild(opt);
  });

  const newOpt = document.createElement("option");
  newOpt.value = NEW_THEME_VALUE;
  newOpt.textContent = "+ Create new theme…";
  newOpt.dataset.immersionKey = "createNewThemeOption";
  select.appendChild(newOpt);

  if (selectId) {
    select.value = selectId;
  } else if (themes.length === 0) {
    select.value = NEW_THEME_VALUE;
  }
}

// Lets you create a theme right from the lookup panel instead of having
// to leave Reading and go set one up in Vocab Bank first. Also exposed
// as a dedicated button (#add-to-theme-new-theme-btn) — see
// createPassageFolder() above for why.
function createReadingLookupTheme() {
  const name = prompt("Name for the new theme:");
  const passageLang = currentPassage ? currentPassage.language : "es";
  const existingThemes = Storage.getThemes().filter((t) => t.language === passageLang);
  if (!name || !name.trim()) {
    renderThemeOptions(existingThemes.length ? existingThemes[0].id : null);
    return;
  }

  const theme = Storage.addTheme(name.trim(), passageLang);
  renderThemeOptions(theme.id);
}

function handleThemeSelectChange(e) {
  if (e.target.value !== NEW_THEME_VALUE) return;
  createReadingLookupTheme();
}

function handleAddLookedUpWord() {
  const select = document.getElementById("add-to-theme-select");
  let themeId = select.value;
  if (!themeId || themeId === NEW_THEME_VALUE) {
    // Covers the case where "+ Create new theme…" was the ONLY option
    // (no themes in this passage's language exist yet) and was already
    // selected by default — a <select>'s change event never fires for
    // "picking" a value that was already selected, so this is the
    // reliable fallback rather than depending on handleThemeSelectChange.
    const name = prompt("Name for the new theme:");
    if (!name || !name.trim()) return;
    const theme = Storage.addTheme(name.trim(), currentPassage ? currentPassage.language : "es");
    renderThemeOptions(theme.id);
    themeId = theme.id;
  }

  const addBtn = document.getElementById("add-looked-up-word");
  const english = addBtn.dataset.english;
  const grammar = addBtn.dataset.grammar || "";
  const saved = Storage.addWordIfNotDuplicate(themeId, {
    english,
    targetLang: selectedWord,
    furigana: "",
    notes: grammar,
    infinitive: addBtn.dataset.infinitive || "",
    exampleSentences: pendingLookupExamples || undefined,
    sourcePassageId: currentPassage ? currentPassage.id : undefined,
    sourceExcerpt: selectedWord,
  });
  updateVocabNoteCount();
  renderVocabNotesList();

  const resultEl = document.getElementById("lookup-result");
  if (saved) {
    resultEl.textContent = `${english} — added.`;
    addBtn.hidden = true;
    const theme = Storage.getTheme(themeId);
    showVocabUndoToast(saved, immT("addedToThemeToast", `${selectedWord} — added to ${theme ? theme.name : "your vocab deck"}.`, { word: selectedWord, theme: theme ? theme.name : "" }));
  } else {
    resultEl.textContent = `${english} (already in that theme).`;
  }
}
