/*
  vocab-box.js
  ------------
  The "V" in the banner: a small box for saving a word to the Vocab Bank from
  any page. Started by initTopbar(). It can be dragged by its top edge, and
  stays open, in the same place and with whatever was typed, from page to page
  until it is closed. Type both words, or one and have the other looked up.

  It saves through Storage like the rest of the page does (quick-add.html, for
  the phone, has to go through the server instead). Pages that show words can
  listen for "idikai:word-added".
*/

(function () {
  const STATE_KEY = "vocabBox.state"; // this browser tab: open, and what was typed
  const POS_KEY = "vocabBox.pos";
  const THEME_KEY = "quickAdd.theme"; // shared with quick-add.html
  const DEFAULT_THEME = "On the go"; // made when first needed, as on the phone
  const NEW_THEME = "__new__";
  const LANGUAGES = { es: "Spanish", ja: "Japanese", fr: "French" };

  let lang = "es";
  let panel, button;
  let verb = null; // what the look-up knew: { word, ...details }
  let found = ""; // the side the look-up filled in, "target" or "english"
  let busy = false;
  let lookup = 0; // so an old answer can't fill in a newer word

  const $ = (name) => panel.querySelector(`[data-vb="${name}"]`);
  const text = (name) => $(name).value.trim();
  const other = (name) => (name === "target" ? "english" : "target");

  function read(store, key) {
    try {
      return JSON.parse(store.getItem(key) || "null");
    } catch (e) {
      return null;
    }
  }
  function remember() {
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ open: !panel.hidden, target: $("target").value, english: $("english").value }));
    } catch (e) {}
  }

  // Both words typed: save them. One typed: offer to look up the other.
  function setButtons() {
    const one = !!text("target") !== !!text("english");
    $("find").hidden = !one;
    $("save").hidden = one;
  }

  function status(message, saved) {
    $("status").textContent = message;
    $("status").classList.toggle("is-saved", !!saved);
  }

  // Typing in one box: what the look-up put in the other no longer fits.
  function typed(name) {
    lookup++;
    if (found === other(name)) $(found).value = "";
    found = "";
    status("");
    setButtons();
    remember();
  }

  function renderThemes(chosen) {
    const themes = Storage.getThemes().filter((t) => (t.language || "es") === lang && t.type !== "folder");
    const usual = themes.find((t) => t.name.trim().toLowerCase() === DEFAULT_THEME.toLowerCase());
    const select = $("theme");
    select.replaceChildren();
    if (!usual) select.add(new Option(DEFAULT_THEME, ""));
    themes.forEach((t) => select.add(new Option(t.name, t.id)));
    const add = new Option("+ New theme…", NEW_THEME);
    add.dataset.immersionKey = "newThemeOption";
    select.add(add);
    const last = chosen || localStorage.getItem(THEME_KEY);
    select.value = themes.some((t) => t.id === last) ? last : usual ? usual.id : "";
    select.dataset.last = select.value;
  }

  function chooseTheme() {
    const select = $("theme");
    if (select.value !== NEW_THEME) {
      select.dataset.last = select.value;
      return;
    }
    const name = (prompt("Name for the new theme:") || "").trim();
    if (name) renderThemes(Storage.addTheme(name, lang).id);
    else select.value = select.dataset.last;
  }

  async function findOther() {
    const given = text("target") ? "target" : "english";
    const word = text(given);
    const from = given === "target" ? lang : "en";
    const mine = ++lookup;
    status("Looking up…");
    let answer = null;
    try {
      answer = await Translate.lookupTranslation(word, from, from === "en" ? lang : "en");
    } catch (e) {
      console.warn("Look-up failed:", e);
    }
    if (mine !== lookup) return;
    let meaning = (answer && answer.translation) || "";
    if (!meaning) {
      status("No meaning found. Write it yourself.");
      $(other(given)).focus();
      return;
    }
    if (from === "en" && answer.article) meaning = `${answer.article} ${meaning}`;
    if (answer.partOfSpeech === "verb" && answer.verbType) {
      const info = answer.conjugationInfo;
      verb = {
        word: (from === "en" ? meaning : word).toLowerCase(),
        details: {
          partOfSpeech: "verb",
          verbType: answer.verbType,
          ...(info && info.infinitive ? { infinitive: `${info.infinitive} (${info.infinitiveEnglish || ""})` } : {}),
        },
      };
    }
    found = other(given);
    $(found).value = meaning;
    setButtons();
    remember();
    status("Check it, then save.");
  }

  function save() {
    const target = text("target");
    const english = text("english");
    let themeId = $("theme").value;
    if (!themeId) themeId = Storage.addTheme(DEFAULT_THEME, lang).id;
    const details = verb && verb.word === target.toLowerCase() ? verb.details : {};
    const saved = Storage.addWordIfNotDuplicate(themeId, { english, targetLang: target, furigana: "", notes: "", ...details });
    localStorage.setItem(THEME_KEY, themeId);
    renderThemes(themeId);
    $("target").value = $("english").value = found = "";
    verb = null;
    setButtons();
    remember();
    status(saved ? `Saved: ${target}, ${english}` : `Already saved: ${target}`, true);
    $("target").focus();
    if (saved) window.dispatchEvent(new CustomEvent("idikai:word-added", { detail: { word: saved } }));
  }

  // Return does whichever button is showing.
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!text("target") && !text("english")) return $("target").focus();
    busy = true;
    $("find").disabled = $("save").disabled = true;
    try {
      await (text("target") && text("english") ? save() : findOther());
    } finally {
      busy = false;
      $("find").disabled = $("save").disabled = false;
    }
  }

  // ---- Where it sits ----

  function place(left, top) {
    const gap = 8;
    const x = Math.max(gap, Math.min(left, window.innerWidth - panel.offsetWidth - gap));
    const y = Math.max(gap, Math.min(top, window.innerHeight - panel.offsetHeight - gap));
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
  }

  function placeAsBefore() {
    const pos = read(localStorage, POS_KEY);
    if (pos) return place(pos.left, pos.top);
    const box = button.getBoundingClientRect();
    place(box.right - panel.offsetWidth, box.bottom + 14);
  }

  function wireDrag(handle) {
    let from = null;
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const box = panel.getBoundingClientRect();
      from = { x: e.clientX - box.left, y: e.clientY - box.top };
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    handle.addEventListener("pointermove", (e) => {
      if (from) place(e.clientX - from.x, e.clientY - from.y);
    });
    const end = () => {
      if (!from) return;
      from = null;
      const box = panel.getBoundingClientRect();
      localStorage.setItem(POS_KEY, JSON.stringify({ left: box.left, top: box.top }));
    };
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  // ---- Opening and closing ----

  function show(focus) {
    renderThemes();
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    placeAsBefore();
    if (focus) $("target").focus();
    remember();
  }

  function hide() {
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
    remember();
  }

  function build() {
    button = document.createElement("button");
    button.type = "button";
    button.id = "vocab-box-toggle";
    button.className = "topbar-todo topbar-vocab";
    button.title = "Add a word";
    button.setAttribute("aria-label", "Add a word");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = '<span aria-hidden="true">V</span>';

    panel = document.createElement("section");
    panel.id = "vocab-box";
    panel.className = "vocab-box";
    panel.setAttribute("aria-label", "Add a word");
    panel.hidden = true;
    panel.innerHTML = `
      <div class="vocab-box-head" data-vb="head">
        <h2>Add a word</h2>
        <button type="button" class="vocab-box-close" data-vb="close" aria-label="Close">×</button>
      </div>
      <form class="qa-form" data-vb="form" autocomplete="off">
        <label for="vb-target">${LANGUAGES[lang]}</label>
        <input type="text" id="vb-target" class="qa-input" data-vb="target" maxlength="300" autocapitalize="none" autocorrect="off" spellcheck="false" />
        <label for="vb-english">English</label>
        <input type="text" id="vb-english" class="qa-input" data-vb="english" maxlength="300" autocapitalize="none" spellcheck="false" />
        <label for="vb-theme">Save in</label>
        <select id="vb-theme" data-vb="theme"></select>
        <button type="submit" class="vocab-box-submit" data-vb="find" hidden>Look up the other one</button>
        <button type="submit" class="vocab-box-submit" data-vb="save">Save word</button>
        <p class="qa-status" data-vb="status" role="status"></p>
      </form>`;
    document.body.appendChild(panel);

    button.addEventListener("click", () => (panel.hidden ? show(true) : hide()));
    $("close").addEventListener("click", () => {
      hide();
      button.focus();
    });
    panel.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      hide();
      button.focus();
    });
    $("form").addEventListener("submit", submit);
    $("theme").addEventListener("change", chooseTheme);
    ["target", "english"].forEach((name) => $(name).addEventListener("input", () => typed(name)));
    wireDrag($("head"));
    window.addEventListener("resize", () => !panel.hidden && placeAsBefore());
  }

  window.initVocabBox = function (language) {
    const home = document.getElementById("topbar-home");
    if (!home || button || typeof Storage === "undefined" || typeof Translate === "undefined") return;
    lang = LANGUAGES[language] ? language : "es";
    build();
    home.before(button);
    const was = read(sessionStorage, STATE_KEY);
    if (was) {
      $("target").value = was.target || "";
      $("english").value = was.english || "";
    }
    setButtons();
    if (was && was.open) show(false);
  };
})();
