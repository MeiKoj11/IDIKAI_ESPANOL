/*
  language-home.js
  -----------------
  The language home page (language-home.html?lang=es): six bubbles, one per
  section, all in the same colours. Listening isn't built yet, so it is only
  a line of text at the foot of the page. To-do list, notes and teacher
  updates are the icons in the banner, as on every other page.
*/

const LANGUAGE_LABELS = { es: "Spanish", ja: "Japanese", fr: "French" };

// Two large bubbles (reading and writing come first), then four small ones.
const HOME_BUBBLES = [
  { title: "Reading", titleKey: "sectionReading", sub: "Passages, with every word a click away", subKey: "homeReadingSub", page: "reading.html", big: true },
  { title: "Writing", titleKey: "sectionWriting", sub: "Your diary, a little every day", subKey: "homeWritingSub", page: "writing.html", big: true },
  { title: "Speaking", titleKey: "sectionSpeaking", sub: "Record yourself", subKey: "homeSpeakingSub", page: "speaking.html" },
  { title: "Grammar", titleKey: "sectionGrammar", sub: "Your own notes", subKey: "homeGrammarSub", page: "grammar.html" },
  { title: "Vocab Bank", titleKey: "sectionVocab", sub: "Themes and tests", subKey: "homeVocabSub", page: "vocab.html" },
  { title: "Main Hub", titleKey: "sectionPersonalHub", sub: "Notebook and files", subKey: "homeMainHubSub", page: "personal-hub.html" },
];

function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

document.addEventListener("DOMContentLoaded", () => {
  const lang = getQueryParam("lang");
  const colMain = document.getElementById("lang-home-col-main");

  if (!SUPPORTED_LANGUAGES.includes(lang)) {
    initTopbar(null);
    initAppTabs(null);
    if (colMain) {
      colMain.innerHTML = "";
      const msg = document.createElement("p");
      msg.className = "empty-hint";
      msg.textContent = "Language not found — go back and pick Spanish or Japanese.";
      colMain.appendChild(msg);
    }
    return;
  }

  document.title = LANGUAGE_LABELS[lang];
  document.body.classList.add(`lang-${lang}`);
  initTopbar(lang);
  initAppTabs(null); // a picker hub, not a single addressable unit
  if (typeof initHubTasks === "function") initHubTasks(lang);

  if (!colMain) return;

  [true, false].forEach((big) => {
    const row = document.createElement("div");
    row.className = "bub-row";
    HOME_BUBBLES.filter((b) => !!b.big === big).forEach((b) => {
      const link = document.createElement("a");
      link.className = big ? "bub bub-big" : "bub bub-sm";
      link.href = `${b.page}?lang=${lang}`;
      const title = document.createElement("h2");
      title.textContent = b.title;
      title.dataset.immersionKey = b.titleKey;
      const sub = document.createElement("span");
      sub.className = "bub-sub";
      sub.textContent = b.sub;
      sub.dataset.immersionKey = b.subKey;
      link.append(title, sub);
      row.appendChild(link);
    });
    colMain.appendChild(row);
  });
});
