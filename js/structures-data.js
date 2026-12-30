/*
  structures-data.js
  ------------------
  Grammar's sentence structures: the built-in acabar example everyone gets,
  a short list of basic words for tests, and `Structures`, which every page
  uses to read and save them. Load after storage.js.

  One structure, however it is stored:
    { id, builtin, name, nameEs, meaning, meaningEs, rule, ruleEs, lastTest,
      patterns: [{ id, form, formEs, meaning, meaningEs, compare, own,
                   recent: [true/false], examples: [{ id, target, translation, own }] }] }

  - The learner's own are grammar notes in the "Sentence structures" section
    (header = name, explanation = meaning, plus the fields above). Notes from
    before December 2026 have no `patterns`; fromNote() reads them as they are
    and nothing is rewritten until the learner adds to one.
  - A built-in one lives in this file, so corrections reach everybody. What a
    learner adds to it (examples, patterns, test results, hidden) is kept in
    "grammar.builtins" and never seen by anyone else.
  - "...Es" is the Spanish shown in immersion mode.
*/

const BUILTIN_STRUCTURES = [
  {
    id: "builtin-acabar",
    language: "es",
    name: "acabar de + verb",
    nameEs: "acabar de + verbo",
    meaning: "to have just done something",
    meaningEs: "haber hecho algo hace muy poco",
    rule: "For “just”, use acabar de in the present or imperfect. Acabé de and había acabado de mean “finished”.",
    ruleEs: "Para algo muy reciente, usa acabar de en presente o imperfecto. Acabé de y había acabado de indican que algo se terminó.",
    patterns: [
      {
        id: "p1",
        form: "acabo de + infinitive",
        formEs: "acabo de + infinitivo",
        meaning: "just did",
        meaningEs: "algo que pasó hace un momento",
        examples: [
          { id: "e1", target: "Acabo de llegar.", translation: "I just arrived." },
          { id: "e2", target: "Acaba de contarme algo.", translation: "He just told me something." },
          { id: "e3", target: "Acabo de comer esto.", translation: "I just ate this." },
        ],
      },
      {
        id: "p2",
        form: "acababa de + infinitive, then a preterite",
        formEs: "acababa de + infinitivo, y luego un pretérito",
        meaning: "had just done, when something interrupted",
        meaningEs: "algo muy reciente cuando pasó otra cosa",
        examples: [{ id: "e1", target: "Acababa de salir cuando empezó a llover.", translation: "I had just left when it started to rain." }],
      },
      {
        id: "p3",
        form: "with a pronoun",
        formEs: "con un pronombre",
        meaning: "before acabar, or joined to the infinitive: same meaning",
        meaningEs: "delante de acabar o unido al infinitivo: significa lo mismo",
        examples: [{ id: "e1", target: "Me lo acaba de decir. = Acaba de decírmelo.", translation: "He just told me." }],
      },
      {
        id: "p4",
        form: "no acabo de + infinitive",
        formEs: "no acabo de + infinitivo",
        meaning: "I don’t quite…",
        meaningEs: "algo que no consigo del todo",
        examples: [{ id: "e1", target: "No acabo de entenderlo.", translation: "I don’t quite understand it." }],
      },
      {
        id: "p5",
        compare: true,
        form: "Compare: perfect tense",
        formEs: "Compara: pretérito perfecto",
        meaning: "has done, less “just now”",
        meaningEs: "algo que ha pasado, sin decir que sea tan reciente",
        examples: [{ id: "e1", target: "Me ha contado algo.", translation: "He has told me something." }],
      },
    ],
  },
];

// Everyday nouns, adjectives and time words; verbs come from
// spanish-common-verbs.js.
const BASIC_SPANISH_WORDS =
  "la casa, el coche, la mesa, la puerta, la ventana, el libro, el teléfono, la llave, la cocina, la calle, la tienda, el mercado, el trabajo, la oficina, la escuela, la clase, el tren, el autobús, el aeropuerto, el billete, la playa, la montaña, la ciudad, el pueblo, el parque, el perro, el gato, la madre, el padre, la hermana, el hermano, el hijo, la hija, la abuela, el amigo, la vecina, el profesor, el médico, el jefe, el niño, el agua, el café, el pan, la leche, la fruta, la carne, el pescado, el arroz, la cena, el desayuno, la cuenta, el dinero, la ropa, los zapatos, la chaqueta, el regalo, la película, la música, la canción, el partido, el viaje, la foto, la carta, el correo, la noticia, el problema, la pregunta, la respuesta, la idea, el mensaje, el tiempo, la lluvia, el sol, el frío, el calor, la mañana, la tarde, la noche, la semana, el año, hoy, ayer, mañana, ahora, siempre, nunca, temprano, tarde, grande, pequeño, nuevo, viejo, bueno, malo, fácil, difícil, cansado, contento, triste, ocupado, caro, barato, bonito, feo, rápido, lento, limpio, sucio, caliente, frío, abierto, cerrado"
    .split(", ");

const Structures = (() => {
  const SECTION_NAME = "sentence structures";
  const clean = (s) => String(s || "").trim();
  const isSection = (theme) => !!theme && (theme.kind === "structures" || clean(theme.name).toLowerCase() === SECTION_NAME);

  function section(language) {
    const themes = Storage.getGrammarThemes(language);
    return themes.find((t) => t.kind === "structures") || themes.find(isSection) || null;
  }

  function makeSection(language) {
    const found = section(language) || Storage.addGrammarTheme("Sentence structures", language);
    if (found.kind !== "structures") Storage.updateGrammarTheme(found.id, { kind: "structures" });
    return found;
  }

  const readExample = (ex) => ({
    id: ex.id || Storage.uid(),
    target: clean(ex.corrected || ex.target),
    translation: clean(ex.translation),
    own: true,
  });

  function fromNote(note) {
    const base = {
      id: note.id,
      builtin: false,
      createdAt: note.createdAt || 0,
      name: clean(note.header) || clean(note.sentence) || "Untitled",
      nameEs: clean(note.nameEs),
      meaning: clean(note.explanation) || clean(note.translation),
      meaningEs: clean(note.meaningEs),
      rule: clean(note.rule),
      ruleEs: clean(note.ruleEs),
      lastTest: note.lastTest || null,
    };
    if (Array.isArray(note.patterns)) {
      return { ...base, patterns: note.patterns.map((p) => ({ ...p, own: true, examples: (p.examples || []).map(readExample) })) };
    }
    // An older note: its examples become pattern 1, its variants the rest.
    const first = (note.examples || []).filter((ex) => ex && ex.target).map(readExample);
    if (note.sentence) first.unshift({ id: "sentence", target: clean(note.sentence), translation: clean(note.translation), own: true });
    const patterns = [
      { id: "first", form: clean(note.structureTemplate) || clean(note.grammarLabel) || base.name, meaning: "", own: true, examples: first },
      ...(note.variants || []).map((v, i) => ({
        id: v.id || `variant${i}`,
        form: clean(v.label) || `${base.name} (${i + 2})`,
        meaning: "",
        own: true,
        examples: (v.examples || []).filter((ex) => ex && ex.target).map(readExample),
      })),
    ];
    const extra = [note.pattern, note.sentence && note.header ? "" : note.notes, note.personalNotes].map(clean).filter(Boolean);
    return { ...base, rule: base.rule || extra.join("\n"), older: true, patterns };
  }

  function withLearnerParts(built) {
    const mine = Storage.getGrammarBuiltins()[built.id] || {};
    const recent = mine.recent || {};
    const added = mine.examples || {};
    const patterns = [...built.patterns, ...(mine.patterns || []).map((p) => ({ ...p, own: true }))].map((p) => ({
      ...p,
      recent: recent[p.id] || [],
      examples: [...p.examples.map((ex) => (p.own ? readExample(ex) : ex)), ...(p.own ? [] : (added[p.id] || []).map(readExample))],
    }));
    return { ...built, builtin: true, hidden: !!mine.hidden, lastTest: mine.lastTest || null, patterns };
  }

  const builtins = (language) => BUILTIN_STRUCTURES.filter((s) => s.language === language).map(withLearnerParts);

  // The example first, then the learner's own, newest first.
  function all(language, includeHidden) {
    const own = section(language);
    return [
      ...builtins(language).filter((s) => includeHidden || !s.hidden),
      ...(own ? Storage.getGrammarNotes(own.id) : [])
        .filter((n) => !n.conjugationForm)
        .map(fromNote)
        .sort((a, b) => b.createdAt - a.createdAt),
    ];
  }

  const get = (language, id) => all(language, true).find((s) => s.id === id) || null;

  function updateBuiltin(id, change) {
    const mine = { ...(Storage.getGrammarBuiltins()[id] || {}) };
    change(mine);
    Storage.saveGrammarBuiltin(id, mine);
  }

  const bare = (patterns) =>
    patterns.map(({ id, form, formEs, meaning, meaningEs, compare, recent, examples }) => ({
      id: id || Storage.uid(),
      form: clean(form),
      formEs: clean(formEs),
      meaning: clean(meaning),
      meaningEs: clean(meaningEs),
      compare: !!compare,
      recent: recent || [],
      examples: (examples || []).filter((ex) => clean(ex.target)).map((ex) => ({ id: ex.id || Storage.uid(), target: clean(ex.target), translation: clean(ex.translation) })),
    }));

  // Saves a learner's own structure, new (no id) or changed.
  function save(language, s) {
    const fields = {
      header: clean(s.name),
      nameEs: clean(s.nameEs),
      explanation: clean(s.meaning),
      meaningEs: clean(s.meaningEs),
      rule: clean(s.rule),
      ruleEs: clean(s.ruleEs),
      patterns: bare(s.patterns),
      lastTest: s.lastTest || null,
    };
    if (s.id && Storage.getGrammarNote(s.id)) return Storage.updateGrammarNote(s.id, fields).id;
    return Storage.addGrammarNote({ themeId: makeSection(language).id, language, examples: [], variants: [], tags: [], ...fields }).id;
  }

  function changeOwn(language, id, change) {
    const s = get(language, id);
    if (!s) return;
    change(s);
    save(language, s);
  }

  function addExample(language, id, patternId, example) {
    const ex = { id: Storage.uid(), target: clean(example.target), translation: clean(example.translation) };
    const s = get(language, id);
    if (!s || !ex.target) return null;
    if (!s.builtin) changeOwn(language, id, (o) => o.patterns.find((p) => p.id === patternId).examples.push(ex));
    else
      updateBuiltin(id, (mine) => {
        const own = (mine.patterns || []).find((p) => p.id === patternId);
        if (own) mine.patterns = mine.patterns.map((p) => (p === own ? { ...p, examples: [...p.examples, ex] } : p));
        else mine.examples = { ...mine.examples, [patternId]: [...((mine.examples || {})[patternId] || []), ex] };
      });
    return ex;
  }

  function changeExamples(language, id, patternId, fn) {
    const s = get(language, id);
    if (!s) return;
    if (!s.builtin) changeOwn(language, id, (o) => o.patterns.forEach((p) => p.id === patternId && (p.examples = fn(p.examples))));
    else
      updateBuiltin(id, (mine) => {
        mine.patterns = (mine.patterns || []).map((p) => (p.id === patternId ? { ...p, examples: fn(p.examples) } : p));
        if ((mine.examples || {})[patternId]) mine.examples = { ...mine.examples, [patternId]: fn(mine.examples[patternId]) };
      });
  }
  const removeExample = (language, id, patternId, exampleId) =>
    changeExamples(language, id, patternId, (list) => list.filter((ex) => ex.id !== exampleId));
  const setTranslation = (language, id, patternId, exampleId, translation) =>
    changeExamples(language, id, patternId, (list) => list.map((ex) => (ex.id === exampleId && !ex.translation ? { ...ex, translation } : ex)));

  function addPattern(language, id, pattern) {
    const [p] = bare([{ ...pattern, id: Storage.uid() }]);
    const s = get(language, id);
    if (!s || !p.form) return null;
    if (!s.builtin) changeOwn(language, id, (o) => o.patterns.push(p));
    else updateBuiltin(id, (mine) => (mine.patterns = [...(mine.patterns || []), p]));
    return p;
  }

  function removePattern(language, id, patternId) {
    const s = get(language, id);
    if (!s) return;
    if (!s.builtin) changeOwn(language, id, (o) => (o.patterns = o.patterns.filter((p) => p.id !== patternId)));
    else updateBuiltin(id, (mine) => (mine.patterns = (mine.patterns || []).filter((p) => p.id !== patternId)));
  }

  // Test results: the last 6 answers per pattern, and the last score.
  // The last few results of each pattern: { patternId: [true, false, ...] }.
  function recentOf(language, id) {
    const s = get(language, id);
    return s ? Object.fromEntries(s.patterns.map((p) => [p.id, (p.recent || []).slice()])) : {};
  }
  // Saves one test. `before` is recentOf() from before it, so that saving the
  // same test again with a changed mark replaces what was saved.
  function recordTest(language, id, before, answers) {
    const recent = { ...before };
    answers.forEach(({ patternId, right }) => (recent[patternId] = [...(recent[patternId] || []), !!right].slice(-6)));
    const lastTest = { right: answers.filter((a) => a.right).length, total: answers.length, at: Date.now() };
    const s = get(language, id);
    if (!s) return;
    if (!s.builtin) {
      changeOwn(language, id, (o) => {
        o.lastTest = lastTest;
        o.patterns.forEach((p) => recent[p.id] && recent[p.id].length && (p.recent = recent[p.id]));
      });
    } else {
      updateBuiltin(id, (mine) => {
        mine.lastTest = lastTest;
        mine.recent = { ...mine.recent, ...Object.fromEntries(Object.entries(recent).filter(([, r]) => r.length)) };
      });
    }
  }

  const rate = (p) => ((p.recent || []).length ? p.recent.filter(Boolean).length / p.recent.length : null);
  const isWeak = (p) => (p.recent || []).length >= 2 && rate(p) < 0.6;
  const testable = (s) => s.patterns.filter((p) => !p.compare);

  // Shares `count` questions between patterns; weak and untested ones get more.
  function shareOut(picks, count, favourWeak) {
    const weight = ({ pattern }) => (!favourWeak ? 1 : rate(pattern) === null ? 1.5 : 1 + 3 * (1 - rate(pattern)));
    const rows = picks.map((pick) => ({ pick, weight: weight(pick), count: 0, tie: Math.random() }));
    for (let i = 0; i < count && rows.length; i++) {
      rows.sort((a, b) => b.weight / (b.count + 1) - a.weight / (a.count + 1) || a.tie - b.tie);
      rows[0].count += 1;
    }
    return rows.filter((r) => r.count).map((r) => ({ ...r.pick, count: r.count }));
  }

  const countExamples = (list) => list.reduce((sum, s) => sum + s.patterns.reduce((n, p) => n + p.examples.length, 0), 0);
  const hide = (id, hidden) => updateBuiltin(id, (mine) => (mine.hidden = hidden));

  // The Spanish to show, when immersion is on and there is some.
  const inSpanish = () => typeof isImmersionEnabled === "function" && isImmersionEnabled();
  const show = (obj, field) => (inSpanish() && obj[`${field}Es`]) || obj[field] || "";

  // Fills in missing Spanish labels. Best effort: false if it couldn't.
  async function fillSpanish(s) {
    const gaps = [];
    const look = (obj, field) => clean(obj[field]) && !clean(obj[`${field}Es`]) && gaps.push([obj, field]);
    ["name", "meaning", "rule"].forEach((f) => look(s, f));
    s.patterns.forEach((p) => ["form", "meaning"].forEach((f) => look(p, f)));
    if (!gaps.length) return true;
    const out = await ask("/structure-spanish", { texts: gaps.map(([obj, f]) => obj[f]) });
    if (out.error) return false;
    gaps.forEach(([obj, f], i) => (obj[`${f}Es`] = out.texts[i]));
    return true;
  }

  // One AI request. Always resolves; `error` is a sentence to show.
  async function ask(route, body, seconds) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), (seconds || 120) * 1000);
    try {
      const res = await aiFetch(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: stop.signal });
      const out = await res.json().catch(() => null);
      if (res.ok && out) return out;
      return { error: (out && out.error) || "That didn't work. Try again in a moment." };
    } catch (e) {
      return { error: "Couldn't connect. Check your connection and try again." };
    } finally {
      clearTimeout(timer);
    }
  }

  // The sentence of `text` that holds `phrase`.
  function sentenceAround(text, phrase) {
    const at = (text || "").indexOf(phrase);
    if (at < 0) return phrase;
    const start = Math.max(...[".", "!", "?", "…", "\n"].map((c) => text.lastIndexOf(c, at - 1))) + 1;
    const rest = text.slice(at + phrase.length);
    const end = /[.!?…]$/.test(phrase) ? 0 : rest.search(/[.!?…\n]/);
    const tail = end < 0 ? rest : rest.slice(0, end + (/[.!?…]/.test(rest[end] || "") && !/[.!?…]$/.test(phrase) ? 1 : 0));
    return (text.slice(start, at) + phrase + tail).replace(/\s+/g, " ").trim();
  }

  return {
    isSection, section, all, get, save, addExample, removeExample, setTranslation, addPattern, removePattern, recentOf, recordTest,
    isWeak, testable, shareOut, countExamples, hide, show, inSpanish, fillSpanish, ask, sentenceAround,
  };
})();
