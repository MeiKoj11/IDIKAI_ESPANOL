/*
  quick-add.js
  ------------
  quick-add.html: one word at a time, made for a phone. Type a word, check
  the meaning that was found, save. It saves through /api/quick-add rather
  than Storage, because this page can sit open for days: Storage would save
  back the whole list as it was when the page opened.
*/

(function () {
  const $ = (id) => document.getElementById(id);
  const DEFAULT_THEME = "On the go"; // made by the server when first needed
  const THEME_KEY = "quickAdd.theme";
  let verb = null; // what the look-up knew about the word: { word, ...details }
  let busy = false;

  const side = () => document.querySelector('input[name="qa-side"]:checked').value;
  const asking = () => !$("qa-meaning-wrap").hidden;

  function setLabels() {
    $("qa-submit").textContent = asking() ? "Save word" : "Find the meaning";
    $("qa-meaning-label").textContent = side() === "es" ? "Meaning in English" : "In Spanish";
  }

  function status(text, saved) {
    $("qa-status").textContent = text;
    $("qa-status").classList.toggle("is-saved", !!saved);
  }

  function hideMeaning() {
    $("qa-meaning-wrap").hidden = true;
    $("qa-meaning").value = "";
    $("qa-meaning").required = false;
    verb = null;
    setLabels();
  }

  function renderThemes() {
    const themes = Storage.getThemes().filter((t) => (t.language || "es") === "es" && t.type !== "folder");
    const select = $("qa-theme");
    select.innerHTML = "";
    if (!themes.some((t) => t.name.trim().toLowerCase() === DEFAULT_THEME.toLowerCase())) {
      select.add(new Option(DEFAULT_THEME, ""));
    }
    themes.forEach((t) => select.add(new Option(t.name, t.id)));
    const fallback = themes.find((t) => t.name.trim().toLowerCase() === DEFAULT_THEME.toLowerCase());
    const last = localStorage.getItem(THEME_KEY);
    select.value = themes.some((t) => t.id === last) ? last : fallback ? fallback.id : "";
  }

  async function findMeaning() {
    const word = $("qa-word").value.trim();
    const from = side();
    status("Looking up…");
    const found = await Translate.lookupTranslation(word, from, from === "es" ? "en" : "es");
    let meaning = (found && found.translation) || "";
    if (meaning && from === "en" && found.article) meaning = `${found.article} ${meaning}`;
    if (found && found.partOfSpeech === "verb" && found.verbType) {
      const info = found.conjugationInfo;
      verb = {
        word: (from === "es" ? word : meaning).toLowerCase(),
        partOfSpeech: "verb",
        verbType: found.verbType,
        infinitive: info && info.infinitive ? `${info.infinitive} (${info.infinitiveEnglish || ""})` : "",
      };
    }
    $("qa-meaning-wrap").hidden = false;
    $("qa-meaning").value = meaning;
    $("qa-meaning").required = true;
    setLabels();
    status(meaning ? "Check it, then save." : "No meaning found. Write it yourself.");
    if (!meaning) $("qa-meaning").focus();
  }

  async function save() {
    const typed = $("qa-word").value.trim();
    const meaning = $("qa-meaning").value.trim();
    const spanish = side() === "es" ? typed : meaning;
    const english = side() === "es" ? meaning : typed;
    const details = verb && verb.word === spanish.toLowerCase() ? verb : {};
    status("Saving…");
    const res = await fetch("/api/quick-add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        english,
        targetLang: spanish,
        themeId: $("qa-theme").value,
        partOfSpeech: details.partOfSpeech,
        verbType: details.verbType,
        infinitive: details.infinitive,
      }),
    });
    if (res.status === 401) {
      window.location.href = "login.html?return=" + encodeURIComponent("/quick-add.html");
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    const select = $("qa-theme");
    if (!select.value) {
      select.options[select.selectedIndex].value = data.theme.id; // "On the go" exists now
    }
    localStorage.setItem(THEME_KEY, data.theme.id);
    $("qa-word").value = "";
    hideMeaning();
    status(data.duplicate ? `Already saved: ${spanish}` : `Saved: ${spanish}, ${english}`, true);
    $("qa-word").focus();
  }

  async function submit(e) {
    e.preventDefault();
    if (busy || !$("qa-word").value.trim()) return;
    busy = true;
    $("qa-submit").disabled = true;
    try {
      await (asking() ? save() : findMeaning());
    } catch (err) {
      console.warn("Quick add failed:", err);
      status("Couldn't save. Check your connection and try again.");
    } finally {
      busy = false;
      $("qa-submit").disabled = false;
    }
  }

  function renderPractice() {
    const themes = new Set(Storage.getThemes().filter((t) => (t.language || "es") === "es").map((t) => t.id));
    const words = Storage.getWords().filter((w) => themes.has(w.themeId));
    const picked = Srs.pickPractice(words, Storage.getAllSrsStats(), 5);
    const list = $("qa-practice-list");
    list.innerHTML = "";
    picked.forEach(({ word, kind }) => {
      const li = document.createElement("li");
      const text = document.createElement("div");
      text.className = "own-text";
      const spanish = document.createElement("strong");
      spanish.lang = "es";
      spanish.textContent = word.targetLang;
      const english = document.createElement("span");
      english.textContent = word.english;
      text.append(spanish, english);
      const label = document.createElement("em");
      label.textContent = kind === "missed" ? "Missed before" : "Nearly learnt";
      li.append(text, label);
      list.appendChild(li);
    });
    $("qa-practice-empty").hidden = picked.length > 0;
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderThemes();
    renderPractice();
    setLabels();
    $("qa-form").addEventListener("submit", submit);
    // A different word needs its own look-up.
    $("qa-word").addEventListener("input", () => {
      if (asking()) hideMeaning();
      status("");
    });
    document.querySelectorAll('input[name="qa-side"]').forEach((radio) =>
      radio.addEventListener("change", () => {
        hideMeaning();
        status("");
        $("qa-word").focus();
      })
    );
  });
})();
