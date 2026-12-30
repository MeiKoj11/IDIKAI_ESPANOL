/*
  new-words.js
  ------------
  new-words.html: Spanish words sent from the phone without a meaning
  (Storage.getLookupLater). Each one is looked up or filled in here, then
  saved to a theme like any other word.
*/

(function () {
  const $ = (id) => document.getElementById(id);
  const DEFAULT_THEME = "On the go"; // same name the phone saves into
  const isDefault = (t) => t.name.trim().toLowerCase() === DEFAULT_THEME.toLowerCase();
  let lastThemeId = null;

  const spanishThemes = () => Storage.getThemes().filter((t) => (t.language || "es") === "es" && t.type !== "folder");

  function status(text) {
    $("nw-status").textContent = text;
  }

  function fillThemes(select) {
    const themes = spanishThemes();
    const usual = themes.find(isDefault);
    if (!usual) select.add(new Option(DEFAULT_THEME, ""));
    themes.forEach((t) => select.add(new Option(t.name, t.id)));
    select.value = themes.some((t) => t.id === lastThemeId) ? lastThemeId : usual ? usual.id : "";
  }

  function field(label, control) {
    const wrap = document.createElement("label");
    wrap.className = "wfield";
    const text = document.createElement("span");
    text.textContent = label;
    wrap.append(text, control);
    return wrap;
  }

  function button(label, className, onClick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;
    if (onClick) btn.addEventListener("click", onClick);
    return btn;
  }

  function textInput(value) {
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 300;
    input.required = true;
    input.autocomplete = "off";
    input.value = value;
    return input;
  }

  // Takes the word off the waiting list and its row off the page. Other
  // rows stay as they are, so half-typed meanings aren't lost.
  function finish(item, row) {
    Storage.removeLookupLater(item.id);
    row.remove();
    $("nw-empty").hidden = $("nw-list").children.length > 0;
    renderTopbarNews();
  }

  function renderRow(item) {
    const row = document.createElement("li");
    const form = document.createElement("form");
    form.className = "nw-row";
    const spanish = textInput(item.spanish); // editable: typed in a hurry on the phone
    spanish.lang = "es";
    const english = textInput("");
    const theme = document.createElement("select");
    fillThemes(theme);
    let verb = null; // { word, ...details } from the look-up

    const lookUp = button("Look it up", "vbtn", async () => {
      const word = spanish.value.trim();
      if (!word) return;
      lookUp.disabled = true;
      status("Looking up…");
      const found = await Translate.lookupTranslation(word, "es", "en");
      lookUp.disabled = false;
      if (!found || !found.translation) {
        status("No meaning found. Write it yourself.");
        english.focus();
        return;
      }
      english.value = found.translation;
      const info = found.conjugationInfo;
      verb =
        found.partOfSpeech === "verb" && found.verbType
          ? {
              word: word.toLowerCase(),
              partOfSpeech: "verb",
              verbType: found.verbType,
              infinitive: info && info.infinitive ? `${info.infinitive} (${info.infinitiveEnglish || ""})` : "",
            }
          : null;
      status("Check it, then save.");
    });
    const save = button("Save word", "vbtn vbtn-red");
    save.type = "submit";
    const remove = button("Remove", "vbtn vbtn-plain", () => {
      if (confirm(`Remove this word: ${item.spanish}?`)) {
        finish(item, row);
        status("");
      }
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const targetLang = spanish.value.trim();
      const meaning = english.value.trim();
      if (!targetLang || !meaning) return;
      const chosen =
        spanishThemes().find((t) => t.id === theme.value) ||
        spanishThemes().find(isDefault) ||
        Storage.addTheme(DEFAULT_THEME, "es", null);
      lastThemeId = chosen.id;
      const word = { english: meaning, targetLang, furigana: "", exampleSentence: "" };
      if (verb && verb.word === targetLang.toLowerCase()) {
        word.partOfSpeech = verb.partOfSpeech;
        word.verbType = verb.verbType;
        word.infinitive = verb.infinitive;
      }
      const saved = Storage.addWordIfNotDuplicate(chosen.id, word);
      finish(item, row);
      status(saved ? `Saved: ${targetLang}, ${meaning}` : `Already saved: ${targetLang}`);
    });

    const actions = document.createElement("div");
    actions.className = "nw-actions";
    actions.append(lookUp, save, remove);
    form.append(field("Spanish word", spanish), field("Meaning in English", english), field("Save in", theme), actions);
    row.appendChild(form);
    return row;
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTopbar("es");
    initAppTabs(null);
    const waiting = Storage.getLookupLater();
    waiting.forEach((item) => $("nw-list").appendChild(renderRow(item)));
    $("nw-empty").hidden = waiting.length > 0;
  });
})();
