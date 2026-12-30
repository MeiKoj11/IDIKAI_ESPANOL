/*
  vocab-box.js
  ------------
  The "V" in the banner: a small box for saving a word to the Vocab Bank from
  any page. Started by initTopbar(). It can be dragged by its top edge, and
  stays open, in the same place and with whatever was typed, from page to page
  until it is closed.

  It saves through Storage like the rest of the page does (quick-add.html, for
  the phone, has to go through the server instead). Pages that show words can
  listen for "idikai:word-added".
*/

(function () {
  const STATE_KEY = "vocabBox.state"; // this browser tab: open, side, word
  const POS_KEY = "vocabBox.pos";
  const THEME_KEY = "quickAdd.theme"; // shared with quick-add.html
  const DEFAULT_THEME = "On the go"; // made when first needed, as on the phone
  const NEW_THEME = "__new__";
  const LANGUAGES = { es: "Spanish", ja: "Japanese", fr: "French" };

  let lang = "es";
  let panel, button;
  let verb = null; // what the look-up knew: { word, ...details }
  let busy = false;
  let lookup = 0; // so an old answer can't fill in a newer word

  const $ = (name) => panel.querySelector(`[data-vb="${name}"]`);
  const side = () => panel.querySelector('input[name="vb-side"]:checked').value;
  const asking = () => !$("meaning-wrap").hidden;

  function read(store, key) {
    try {
      return JSON.parse(store.getItem(key) || "null");
    } catch (e) {
      return null;
    }
  }
  function remember() {
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ open: !panel.hidden, side: side(), word: $("word").value }));
    } catch (e) {}
  }

  function setLabels() {
    $("submit").textContent = asking() ? "Save word" : "Find the meaning";
    $("meaning-label").textContent = side() === "target" ? "Meaning in English" : `In ${LANGUAGES[lang]}`;
  }

  function status(text, saved) {
    $("status").textContent = text;
    $("status").classList.toggle("is-saved", !!saved);
  }

  function hideMeaning() {
    lookup++;
    $("meaning-wrap").hidden = true;
    $("meaning").value = "";
    $("meaning").required = false;
    verb = null;
    setLabels();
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

  async function findMeaning() {
    const word = $("word").value.trim();
    const from = side() === "target" ? lang : "en";
    const mine = ++lookup;
    status("Looking up…");
    let found = null;
    try {
      found = await Translate.lookupTranslation(word, from, from === "en" ? lang : "en");
    } catch (e) {
      console.warn("Look-up failed:", e);
    }
    if (mine !== lookup) return;
    let meaning = (found && found.translation) || "";
    if (meaning && from === "en" && found.article) meaning = `${found.article} ${meaning}`;
    if (found && found.partOfSpeech === "verb" && found.verbType) {
      const info = found.conjugationInfo;
      verb = {
        word: (from === "en" ? meaning : word).toLowerCase(),
        details: {
          partOfSpeech: "verb",
          verbType: found.verbType,
          ...(info && info.infinitive ? { infinitive: `${info.infinitive} (${info.infinitiveEnglish || ""})` } : {}),
        },
      };
    }
    $("meaning-wrap").hidden = false;
    $("meaning").value = meaning;
    $("meaning").required = true;
    setLabels();
    status(meaning ? "Check it, then save." : "No meaning found. Write it yourself.");
    const box = panel.getBoundingClientRect(); // taller now: keep it on the screen
    place(box.left, box.top);
    if (!meaning) $("meaning").focus();
  }

  function save() {
    const typed = $("word").value.trim();
    const meaning = $("meaning").value.trim();
    if (!meaning) return $("meaning").focus();
    const target = side() === "target" ? typed : meaning;
    const english = side() === "target" ? meaning : typed;
    let themeId = $("theme").value;
    if (!themeId) themeId = Storage.addTheme(DEFAULT_THEME, lang).id;
    const details = verb && verb.word === target.toLowerCase() ? verb.details : {};
    const saved = Storage.addWordIfNotDuplicate(themeId, { english, targetLang: target, furigana: "", notes: "", ...details });
    localStorage.setItem(THEME_KEY, themeId);
    renderThemes(themeId);
    $("word").value = "";
    hideMeaning();
    remember();
    status(saved ? `Saved: ${target}, ${english}` : `Already saved: ${target}`, true);
    $("word").focus();
    if (saved) window.dispatchEvent(new CustomEvent("idikai:word-added", { detail: { word: saved } }));
  }

  async function submit(e) {
    e.preventDefault();
    if (busy || !$("word").value.trim()) return;
    busy = true;
    $("submit").disabled = true;
    try {
      await (asking() ? save() : findMeaning());
    } finally {
      busy = false;
      $("submit").disabled = false;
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
    if (focus) $("word").focus();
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
        <fieldset class="qa-sides">
          <legend class="sr-only">Which language is your word in?</legend>
          <label><input type="radio" name="vb-side" value="target" checked /><span>${LANGUAGES[lang]} word</span></label>
          <label><input type="radio" name="vb-side" value="en" /><span>English word</span></label>
        </fieldset>
        <input type="text" class="qa-input" data-vb="word" maxlength="300" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="Your word" placeholder="Your word" required />
        <div data-vb="meaning-wrap" hidden>
          <label for="vb-meaning" data-vb="meaning-label"></label>
          <input type="text" id="vb-meaning" class="qa-input" data-vb="meaning" maxlength="300" autocapitalize="none" spellcheck="false" />
          <label for="vb-theme">Save in</label>
          <select id="vb-theme" data-vb="theme"></select>
        </div>
        <button type="submit" class="vocab-box-submit" data-vb="submit"></button>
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
    // A different word needs its own look-up.
    $("word").addEventListener("input", () => {
      hideMeaning();
      status("");
      remember();
    });
    panel.querySelectorAll('input[name="vb-side"]').forEach((radio) =>
      radio.addEventListener("change", () => {
        hideMeaning();
        status("");
        remember();
        $("word").focus();
      })
    );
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
      $("word").value = was.word || "";
      panel.querySelector(`input[name="vb-side"][value="${was.side === "en" ? "en" : "target"}"]`).checked = true;
    }
    setLabels();
    if (was && was.open) show(false);
  };
})();
