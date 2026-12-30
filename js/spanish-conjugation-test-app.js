/*
  spanish-conjugation-test-app.js
  --------------------------------
  spanish-conjugation-test.html — the "design your own or random" verb
  conjugation quiz, split out from spanish-tenses.html into its own
  page (it grew too large for a modal). Pick verbs (default list + your
  own saved-as-vocab verbs), persons, tenses, and a direction, then a
  card-style local quiz (no AI call) grades against SpanishConjugator's
  case+accent-insensitive normalizeForMatch (EN -> ES) or
  ConjugationTestPrompts' local English-sentence match (ES -> EN).
*/

// Same mood/tense grouping as spanish-tenses-app.js's TENSES_GRID_GROUPS
// — duplicated here (rather than shared) since this page doesn't load
// the tenses-overview grid at all.
const TENSES_GRID_GROUPS = [
  {
    mood: "Indicative",
    rows: [
      { label: "Past", tenses: ["imperfect", "preterite", "pluperfect"] },
      { label: "Present", tenses: ["present", "presentPerfect"] },
      { label: "Future", tenses: ["future", "futurePerfect"] },
      { label: "Conditional", tenses: ["conditional", "conditionalPerfect"] },
    ],
  },
  {
    mood: "Subjunctive",
    rows: [
      { label: "Past", tenses: ["subjImperfect", "subjPluperfect"] },
      { label: "Present", tenses: ["subjPresent", "subjPresentPerfect"] },
      { label: "Future", tenses: ["subjFuture"] },
    ],
  },
  {
    mood: "Imperative",
    rows: [{ label: "Commands", tenses: ["imperativeAffirmative", "imperativeNegative"] }],
  },
];

function personsForTense(tense) {
  return SpanishConjugator.IMPERATIVE_TENSE_KEYS.includes(tense)
    ? SpanishConjugator.IMPERATIVE_PERSON_KEYS
    : SpanishConjugator.PERSON_KEYS;
}

// Spanish's own person keys map 1:1 onto conjugation-test-prompts.js's
// generic subject keys used to build English cue sentences.
const PERSON_TO_SUBJECT_KEY = { yo: "i", tu: "you", el: "heShe", nosotros: "we", vosotros: "youAll", ellos: "they" };

// The common verbs, plus any verb the user has saved to their own Vocab
// Bank BY ITSELF (not as part of a saved phrase) that the verb dictionary
// knows -- regular or irregular. Unknown ones are left out rather than
// guessed at, since a wrong conjugation is worse than a smaller pool.
function buildSpanishVerbPool() {
  const common = SpanishConjugator.VERBS.slice();
  const seen = new Set(common.map((v) => v.infinitive));
  const savedWords = typeof Storage !== "undefined" && Storage.getVerbWords ? Storage.getVerbWords("es") : [];
  const fromVocab = SpanishConjugator.verbsForSavedWords(savedWords).filter((v) => !seen.has(v.infinitive));
  return common.concat(fromVocab);
}

// The shared "which verbs?" section (see spanish-verb-picker.js).
let verbPicker = null;

function populateTestPersonCheckboxes() {
  const wrap = document.getElementById("tenses-test-person-checkboxes");
  if (!wrap) return;
  wrap.innerHTML = "";
  SpanishConjugator.PERSON_KEYS.forEach((person) => {
    const label = document.createElement("label");
    label.className = "tenses-test-checkbox";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = person;
    input.checked = true;
    label.appendChild(input);
    label.appendChild(document.createTextNode(` ${SpanishConjugator.PERSON_LABELS[person]}`));
    wrap.appendChild(label);
  });
}

function selectedTestPersons() {
  const wrap = document.getElementById("tenses-test-person-checkboxes");
  if (!wrap) return [];
  return Array.from(wrap.querySelectorAll("input[type=checkbox]:checked")).map((i) => i.value);
}

function selectedTestDirection() {
  const checked = document.querySelector('input[name="tenses-test-direction"]:checked');
  return checked ? checked.value : "enToTl";
}

function populateTestCheckboxes() {
  const wrap = document.getElementById("tenses-test-checkboxes");
  if (!wrap) return;
  wrap.innerHTML = "";
  TENSES_GRID_GROUPS.forEach((group) => {
    const groupWrap = document.createElement("div");
    groupWrap.className = "tenses-test-group";
    const heading = document.createElement("p");
    heading.className = "tenses-test-group-heading";
    heading.textContent = group.mood;
    groupWrap.appendChild(heading);

    group.rows.forEach((row) => {
      row.tenses.forEach((tense) => {
        const label = document.createElement("label");
        label.className = "tenses-test-checkbox";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = tense;
        input.checked = true;
        label.appendChild(input);
        label.appendChild(document.createTextNode(SpanishConjugator.ALL_TENSE_LABELS[tense] || tense));
        groupWrap.appendChild(label);
      });
    });
    wrap.appendChild(groupWrap);
  });
}

function selectedTestTenses() {
  const wrap = document.getElementById("tenses-test-checkboxes");
  if (!wrap) return [];
  return Array.from(wrap.querySelectorAll("input[type=checkbox]:checked")).map((i) => i.value);
}

// Every person can come up; yo/tú just show up a bit more often.
const TEST_PERSON_WEIGHTS = { yo: 0.24, tu: 0.24, el: 0.15, nosotros: 0.13, vosotros: 0.11, ellos: 0.13 };
const TEST_IMPERATIVE_PERSON_WEIGHTS = { tu: 0.32, el: 0.22, nosotros: 0.16, vosotros: 0.12, ellos: 0.18 };

function weightedPick(weights) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [key, w] of entries) {
    r -= w;
    if (r <= 0) return key;
  }
  return entries[entries.length - 1][0];
}

// 70% regular / 30% irregular — reuses the data's own "irregular: true"
// split rather than inventing a new classification. Only used by the
// one-click Random test (the custom path uses whatever verbs were
// checked, picked uniformly).
function pickWeightedRandomVerb(verbs) {
  const irregular = verbs.filter((v) => v.irregular);
  const regular = verbs.filter((v) => !v.irregular);
  const pool = Math.random() < 0.3 && irregular.length ? irregular : regular.length ? regular : verbs;
  return pool[Math.floor(Math.random() * pool.length)];
}

function pickTestPerson(tense, persons, weighted) {
  const validPersons = persons.filter((p) => personsForTense(tense).includes(p));
  if (!validPersons.length) return null;
  if (!weighted) return validPersons[Math.floor(Math.random() * validPersons.length)];
  const fullWeights = SpanishConjugator.IMPERATIVE_TENSE_KEYS.includes(tense) ? TEST_IMPERATIVE_PERSON_WEIGHTS : TEST_PERSON_WEIGHTS;
  const weights = {};
  validPersons.forEach((p) => {
    if (fullWeights[p]) weights[p] = fullWeights[p];
  });
  return Object.keys(weights).length ? weightedPick(weights) : validPersons[Math.floor(Math.random() * validPersons.length)];
}

// config = { verbs, persons, tenses, direction, weighted }. `weighted`
// is only true for the one-click Random test (keeps the old "yo/tú
// come up a bit more" feel); the custom path is uniform across
// whatever was explicitly checked.
function buildTestQuestion(config, guard) {
  const safeGuard = guard || 0;
  if (safeGuard > 40) return null;
  const tense = config.tenses[Math.floor(Math.random() * config.tenses.length)];
  const person = pickTestPerson(tense, config.persons, config.weighted);
  if (!person) return buildTestQuestion(config, safeGuard + 1);
  const verb = config.weighted ? pickWeightedRandomVerb(config.verbs) : config.verbs[Math.floor(Math.random() * config.verbs.length)];
  const answer = SpanishConjugator.conjugate(verb, tense, person);
  if (!answer) return buildTestQuestion(config, safeGuard + 1);
  const direction = config.direction === "mixed" ? (Math.random() < 0.5 ? "enToTl" : "tlToEn") : config.direction;
  return { tense, verb, person, answer, direction };
}

function selectedQuestionCount() {
  const checked = document.querySelector('input[name="tenses-test-count"]:checked');
  return checked ? Number(checked.value) : 10;
}

// As many different questions as were asked for, or as the selection has.
function buildTestQuestions(config, count) {
  const questions = [];
  const seen = new Set();
  for (let tries = 0; questions.length < count && tries < count * 30; tries++) {
    const q = buildTestQuestion(config);
    if (!q) continue;
    const key = [q.verb.infinitive, q.tense, q.person].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    questions.push(q);
  }
  return questions;
}

// Answer everything first, then see all the answers (see test-run.js).
function startTensesTestWithConfig(config) {
  if (!config.verbs.length || !config.persons.length || !config.tenses.length) return;
  const questions = buildTestQuestions(config, selectedQuestionCount());
  if (!questions.length) {
    alert("Couldn't build a question from this selection — try picking more verbs/persons/tenses.");
    return;
  }
  document.getElementById("tenses-test-setup").hidden = true;
  document.getElementById("tenses-test-quiz").hidden = false;
  const host = document.getElementById("tenses-test-run");
  const shown = questions.map(testQuestionForDisplay);
  TestRun.ask(host, shown, {
    onDone: (answers) =>
      TestRun.results(host, questions.map((q, i) => ({ prompt: shown[i].prompt, answer: answers[i], ...markTestAnswer(q, answers[i]) })), {
        actions: [
          { label: "Test again", onClick: () => startTensesTestWithConfig(config) },
          { label: "Change setup", onClick: backToSetup, line: true },
        ],
      }),
  });
}

function startTensesTest() {
  const verbs = verbPicker.verbs();
  const persons = selectedTestPersons();
  const tenses = selectedTestTenses();
  const direction = selectedTestDirection();
  startTensesTestWithConfig({ verbs, persons, tenses, direction, weighted: false });
}

function startRandomTensesTest() {
  startTensesTestWithConfig({
    verbs: buildSpanishVerbPool(),
    persons: SpanishConjugator.PERSON_KEYS.slice(),
    tenses: SpanishConjugator.ALL_TENSE_KEYS.slice(),
    direction: "enToTl",
    weighted: true,
  });
}

function testQuestionForDisplay({ verb, tense, person, answer, direction }) {
  if (direction === "tlToEn") return { prompt: `${answer}  (${verb.infinitive})`, placeholder: "Type it in English…" };
  const subjectKey = PERSON_TO_SUBJECT_KEY[person] || "heShe";
  const cue = ConjugationTestPrompts.buildEnglishCue(verb.english, tense, subjectKey);
  return {
    prompt: cue || `${verb.infinitive} (${verb.english}) — ${SpanishConjugator.ALL_TENSE_LABELS[tense] || tense}, ${SpanishConjugator.PERSON_LABELS[person]}`,
    placeholder: "Type it in Spanish…",
    lang: "es",
    // The English deliberately hides which verb it is, so offer a peek.
    hint: { button: "Show infinitive", text: `${verb.infinitive} (${verb.english})` },
  };
}

// { right, correct } for one typed answer; a blank one is wrong.
function markTestAnswer({ tense, verb, person, answer, direction }, typed) {
  if (direction === "tlToEn") {
    const subjectKey = PERSON_TO_SUBJECT_KEY[person] || "heShe";
    const result = ConjugationTestPrompts.checkReverseAnswer(typed, verb.english, tense, subjectKey);
    return { right: !!typed && result.correct, correct: result.expected };
  }
  const acceptable = [answer];
  if (tense === "subjImperfect") {
    const alt = SpanishConjugator.conjugate(verb, "subjImperfectSe", person);
    if (alt) acceptable.push(alt);
  }
  const said = SpanishConjugator.normalizeForMatch(typed);
  return { right: !!said && acceptable.some((a) => SpanishConjugator.normalizeForMatch(a) === said), correct: acceptable.join(" / ") };
}

function backToSetup() {
  document.getElementById("tenses-test-setup").hidden = false;
  document.getElementById("tenses-test-quiz").hidden = true;
}

document.addEventListener("DOMContentLoaded", () => {
  const setup = document.getElementById("tenses-test-setup");
  if (!setup) return; // not this page

  const lang = "es"; // Spanish-only page
  initTopbar(lang);
  if (typeof initHubTasks === "function") initHubTasks(lang);
  initAppTabs({
    section: "grammar",
    language: lang,
    label: "Spanish conjugation test",
    href: "spanish-conjugation-test.html",
  });

  populateTestCheckboxes();
  verbPicker = SpanishVerbPicker.mount(document.getElementById("tenses-test-verb-picker"));
  populateTestPersonCheckboxes();

  document.getElementById("tenses-test-select-all").addEventListener("click", () => {
    document.querySelectorAll("#tenses-test-checkboxes input[type=checkbox]").forEach((i) => (i.checked = true));
  });
  document.getElementById("tenses-test-clear").addEventListener("click", () => {
    document.querySelectorAll("#tenses-test-checkboxes input[type=checkbox]").forEach((i) => (i.checked = false));
  });
  document.getElementById("tenses-test-random-btn").addEventListener("click", startRandomTensesTest);
  document.getElementById("tenses-test-start-btn").addEventListener("click", startTensesTest);
  document.getElementById("tenses-test-restart-btn").addEventListener("click", backToSetup);
});
