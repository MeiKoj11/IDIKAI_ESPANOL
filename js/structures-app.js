/*
  structures-app.js
  -----------------
  grammar-structures.html. One page, several screens, chosen by the address:
    (nothing)        the list of sentence structures
    ?id=...          one structure: its rule, patterns and examples
    ?new=1           a new one, from pasted notes or by hand (&like=<id> copies a layout)
    ?edit=...        change one of your own
    ?unknown=1       Unknown grammar: phrases kept for later
    ?test=all | <id> the translation test
  Data comes from structures-data.js. Learners' own words carry .own-text so
  immersion mode leaves them alone.
*/

(function () {
  const { el, button, own } = SaveToGrammar;
  const params = new URLSearchParams(window.location.search);
  const lang = SUPPORTED_LANGUAGES.includes(params.get("lang")) ? params.get("lang") : "es";
  const root = document.getElementById("gs-root");
  const show = Structures.show;
  const EXAMPLES_SHOWN = 3;

  const url = (query) => `grammar-structures.html?lang=${lang}${query ? `&${query}` : ""}`;
  const idUrl = (id) => url(`id=${encodeURIComponent(id)}`);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const linkButton = (label, href, cls) => el("a", { class: cls || "gb", href }, label);
  const status = () => el("p", { class: "gstatus", role: "status" });

  function setHead({ title, titleOwn, sub, subOwn, back, backHref, actions }) {
    const h1 = document.getElementById("gs-title");
    h1.textContent = title;
    h1.classList.toggle("own-text", !!titleOwn);
    const subEl = document.getElementById("gs-sub");
    subEl.textContent = sub || "";
    subEl.classList.toggle("own-text", !!subOwn);
    const link = document.getElementById("gs-back");
    link.textContent = `← ${back}`;
    link.href = backHref;
    document.getElementById("gs-top-actions").replaceChildren(...(actions || []));
    document.title = title;
  }

  // ---- The list ----

  function lastTestText(s) {
    if (s.patterns.some(Structures.isWeak)) return el("span", {}, el("span", { class: "gtag gtag-brown" }, "Practise more"));
    return el("span", {}, s.lastTest ? `Last test ${s.lastTest.right}/${s.lastTest.total}` : "Not tested yet");
  }

  function renderList() {
    const everything = Structures.all(lang, true);
    const examples = everything.filter((s) => s.builtin);
    const mine = everything.filter((s) => !s.builtin);
    setHead({
      title: "Sentence structures",
      sub: "Patterns you meet in real Spanish. Save one here, then test yourself.",
      back: "Back to Grammar",
      backHref: `grammar.html?lang=${lang}`,
      actions: [linkButton("Mixed test", url("test=all"), "gb gb-line"), linkButton("New structure", url("new=1"))],
    });

    const stack = el("div", { class: "gs-stack" });
    examples
      .filter((s) => !s.hidden)
      .forEach((s) =>
        stack.append(
          el(
            "section",
            { class: "gbox gbox-wine gfeature" },
            el("div", {}, el("span", { class: "gtag" }, "Example"), own(show(s, "name"), "h2"), own(show(s, "meaning"), "p")),
            el(
              "div",
              { class: "gs-actions" },
              el("p", {}, `${plural(s.patterns.length, "pattern")}, ${plural(Structures.countExamples([s]), "example")}`),
              linkButton("Open", idUrl(s.id)),
              button("Hide", () => (Structures.hide(s.id, true), renderList()), "gb gb-line")
            )
          )
        )
      );

    const box = el("section", { class: "gbox" }, el("h2", {}, "Your structures"));
    const rows = el("div", {});
    mine.forEach((s) =>
      rows.append(
        el("a", { class: "grow", href: idUrl(s.id) }, own(show(s, "name"), "h3"), own(show(s, "meaning")), el("span", { class: "gmuted" }, plural(Structures.countExamples([s]), "example")), lastTestText(s))
      )
    );
    if (!mine.length) rows.append(el("p", { style: "margin-top:12px" }, "None yet. Open the example to see how one can look, then make your own."));
    box.append(rows);
    stack.append(box);

    examples
      .filter((s) => s.hidden)
      .forEach((s) => stack.append(el("div", {}, button("Show the hidden example", () => (Structures.hide(s.id, false), renderList()), "gt"))));
    root.replaceChildren(stack);
  }

  // ---- One structure ----

  const opened = new Set(); // patterns showing all their examples

  function renderStructure(id) {
    const s = Structures.get(lang, id);
    if (!s) {
      setHead({ title: "Structure not found", back: "Back to Sentence structures", backHref: url() });
      root.replaceChildren(el("p", {}, "It may have been deleted."));
      return;
    }
    const again = () => renderStructure(id);
    setHead({
      title: show(s, "name"),
      titleOwn: true,
      sub: show(s, "meaning"),
      subOwn: true,
      back: "Back to Sentence structures",
      backHref: url(),
      actions: [
        s.builtin ? linkButton("Make my own like this", url(`new=1&like=${encodeURIComponent(id)}`), "gb gb-line") : linkButton("Edit", url(`edit=${encodeURIComponent(id)}`), "gb gb-line"),
        linkButton("Test me", url(`test=${encodeURIComponent(id)}`)),
      ],
    });

    const stack = el("div", { class: "gs-stack" });
    if (s.rule) stack.append(el("section", { class: "grule" }, el("strong", {}, s.older ? "Notes" : "Quick rule"), "\n", own(show(s, "rule"))));

    if (!s.builtin && Structures.inSpanish() && needsSpanish(s)) {
      const msg = status();
      const btn = button("Put this in Spanish", async () => {
        btn.disabled = true;
        msg.textContent = "Translating…";
        if (await Structures.fillSpanish(s)) {
          Structures.save(lang, s);
          again();
        } else {
          btn.disabled = false;
          msg.textContent = "That didn't work. Try again in a moment.";
        }
      }, "gb gb-line");
      stack.append(el("div", { class: "gs-actions" }, btn, msg));
    }

    s.patterns.forEach((p, i) => stack.append(patternBox(s, p, i, again)));
    stack.append(addPatternBox(s, again));
    if (!s.builtin) {
      stack.append(
        el(
          "div",
          {},
          button("Delete this structure", () => {
            if (!confirm(`Delete "${s.name}"? This can't be undone.`)) return;
            Storage.deleteGrammarNote(s.id);
            window.location.href = url();
          }, "gt")
        )
      );
    }
    root.replaceChildren(stack);
  }

  const needsSpanish = (s) =>
    [[s, "name"], [s, "meaning"], [s, "rule"], ...s.patterns.flatMap((p) => [[p, "form"], [p, "meaning"]])].some(([o, f]) => o[f] && !o[`${f}Es`]);

  function patternBox(s, p, i, again) {
    const side = el(
      "div",
      { class: "gpat-side" },
      el(
        "div",
        { class: "ghead-row" },
        own(`${i + 1}. ${show(p, "form")}`, "h3"),
        p.own &&
          s.patterns.length > 1 &&
          el("button", { type: "button", class: "gx", "aria-label": `Delete pattern ${i + 1}`, onclick: () => {
            if (!confirm("Delete this pattern and its examples? This can't be undone.")) return;
            Structures.removePattern(lang, s.id, p.id);
            again();
          } }, "×")
      ),
      show(p, "meaning") && own(show(p, "meaning"), "p"),
      Structures.isWeak(p) && el("span", { class: "gtag" }, "Practise more")
    );

    const main = el("div", { class: "gpat-main" });
    const all = opened.has(p.id);
    const rows = p.examples.map((ex, k) =>
      el(
        "div",
        { class: "gex", hidden: !all && k >= EXAMPLES_SHOWN },
        el("p", { class: "own-text", lang: null }, el("span", { lang }, ex.target), " ", !Structures.inSpanish() && ex.translation && el("span", { class: "gmuted" }, ex.translation)),
        ex.own &&
          el("button", { type: "button", class: "gx", "aria-label": "Delete this example", onclick: () => {
            if (!confirm("Delete this example?")) return;
            Structures.removeExample(lang, s.id, p.id, ex.id);
            again();
          } }, "×")
      )
    );
    main.append(...rows);
    if (!rows.length) main.append(el("p", { class: "gmuted" }, "No examples yet."));

    const links = el("div", { class: "gs-actions", style: "gap:4px 22px" });
    const extra = p.examples.length - EXAMPLES_SHOWN;
    if (extra > 0) {
      const more = button(all ? "See fewer examples ▴" : `See ${plural(extra, "more example")} ▾`, () => {
        if (all) opened.delete(p.id);
        else opened.add(p.id);
        again();
        const box = document.getElementById(`gpat-${p.id}`);
        if (box) box.querySelector("[aria-expanded]").focus();
      }, "gt");
      more.setAttribute("aria-expanded", String(all));
      links.append(more);
    }
    const addBtn = button("+ Add example", () => {
      form.hidden = false;
      addBtn.hidden = true;
      target.focus();
    }, "gt");
    links.append(addBtn);

    const target = el("input", { type: "text", maxlength: 400, id: `ex-${p.id}`, lang });
    const translation = el("input", { type: "text", maxlength: 400, id: `tr-${p.id}` });
    const msg = status();
    const form = el(
      "form",
      { class: "gmini", hidden: true, onsubmit: async (e) => {
        e.preventDefault();
        if (!target.value.trim()) return target.focus();
        const submit = form.querySelector("[type=submit]");
        submit.disabled = true;
        if (!translation.value.trim()) {
          msg.textContent = "Adding the English…";
          const found = await Translate.lookupTranslation(target.value.trim(), lang, "en").catch(() => null);
          translation.value = (found && found.translation) || "";
        }
        Structures.addExample(lang, s.id, p.id, { target: target.value, translation: translation.value });
        opened.add(p.id);
        again();
      } },
      el("label", { class: "gfield", for: target.id }, "Example in Spanish", target),
      el("label", { class: "gfield", for: translation.id }, "In English (leave empty to have it filled in)", translation),
      el("div", { class: "gs-actions" }, el("button", { type: "submit", class: "gb" }, "Save example"), button("Cancel", () => again(), "gb gb-line")),
      msg
    );
    main.append(links, form);
    return el("section", { class: "gbox gpat", id: `gpat-${p.id}` }, side, main);
  }

  function addPatternBox(s, again) {
    const n = s.patterns.length + 1;
    const box = el("section", { class: "gadd" });
    const start = () =>
      box.replaceChildren(
        button(`+ Add pattern ${n}`, open, "gt"),
        el("p", { class: "gmuted" }, "Found another way to use it? Add it here at any time.")
      );
    function open() {
      const field = (label, id) => {
        const input = el("input", { type: "text", maxlength: 400, id });
        return { input, node: el("label", { class: "gfield", for: id }, label, input) };
      };
      const form = field("Pattern", "np-form");
      const meaning = field("What it means", "np-meaning");
      const target = field("Example in Spanish", "np-target");
      const translation = field("Example in English", "np-translation");
      const msg = status();
      box.replaceChildren(
        el(
          "form",
          { class: "gmini", onsubmit: async (e) => {
            e.preventDefault();
            if (!form.input.value.trim()) return form.input.focus();
            box.querySelector("[type=submit]").disabled = true;
            msg.textContent = "Saving…";
            const p = { form: form.input.value, meaning: meaning.input.value, examples: [{ target: target.input.value, translation: translation.input.value }] };
            await Structures.fillSpanish({ patterns: [p] });
            Structures.addPattern(lang, s.id, p);
            again();
          } },
          form.node, meaning.node, target.node, translation.node,
          el("div", { class: "gs-actions" }, el("button", { type: "submit", class: "gb" }, "Save pattern"), button("Cancel", start, "gb gb-line")),
          msg
        )
      );
      form.input.focus();
    }
    start();
    return box;
  }

  // ---- New / edit ----

  function renderForm(editId) {
    const editing = editId ? Structures.get(lang, editId) : null;
    if (editId && (!editing || editing.builtin)) return renderStructure(editId);
    const like = params.get("like") ? Structures.get(lang, params.get("like")) : null;
    let handed = null;
    if (!editId) {
      try {
        handed = JSON.parse(sessionStorage.getItem("idikai.newStructure"));
      } catch (e) {
        handed = null;
      }
      sessionStorage.removeItem("idikai.newStructure");
    }

    setHead({
      title: editing ? "Edit structure" : "New structure",
      sub: editing ? "" : "Paste your notes and Idikai sorts them, or fill it in yourself.",
      back: editing ? "Back" : "Back to Sentence structures",
      backHref: editing ? idUrl(editId) : url(),
    });

    let dirty = false;
    let count = 0;
    const input = (value, placeholder, label, tag) =>
      el(tag || "input", { type: tag ? null : "text", rows: tag ? 3 : null, maxlength: tag ? 800 : 300, value: value || "", placeholder: placeholder || null, class: "own-text", id: `gf-${++count}`, "aria-label": label || null });
    const field = (label, node) => el("label", { class: "gfield", for: node.id }, label, node);

    const formBox = el("section", { class: "gbox gbox-burg" });
    let read = null;

    function drawForm(data) {
      const example = like || { patterns: [] };
      const name = input(data.name, show(example, "name") || "e.g. acabar de + verb");
      const meaning = input(data.meaning, show(example, "meaning") || "e.g. to have just done something");
      const rule = input(data.rule, show(example, "rule"), null, "textarea");
      const nameEs = input(data.nameEs);
      const meaningEs = input(data.meaningEs);
      const ruleEs = input(data.ruleEs, "", null, "textarea");
      const patternList = el("div", { class: "gform" });
      const patterns = [];

      function addPattern(p, focus) {
        const sample = example.patterns[patterns.length] || {};
        const row = { data: p, examples: [] };
        const form = input(p.form, show(sample, "form") || "e.g. acabo de + infinitive");
        const what = input(p.meaning, show(sample, "meaning") || "e.g. just did");
        const formEs = input(p.formEs);
        const whatEs = input(p.meaningEs);
        const exList = el("div", { class: "gform", style: "gap:8px" });
        function addExample(ex, focusIt) {
          const k = row.examples.length;
          const hint = (sample.examples || [])[k] || {};
          const target = input(ex.target, hint.target || "Spanish", "Example in Spanish");
          const translation = input(ex.translation, hint.translation || "English", "Example in English");
          const item = { id: ex.id, target, translation };
          const line = el("div", { class: "gform-ex" }, target, translation, el("button", { type: "button", class: "gx", "aria-label": "Remove this example", onclick: () => {
            row.examples.splice(row.examples.indexOf(item), 1);
            line.remove();
            dirty = true;
          } }, "×"));
          row.examples.push(item);
          exList.append(line);
          if (focusIt) target.focus();
        }
        (p.examples && p.examples.length ? p.examples : [{}]).forEach((ex) => addExample(ex));
        const heading = el("strong", {});
        const node = el(
          "div",
          { class: "gform-pat" },
          el("div", { class: "ghead-row" }, heading, el("button", { type: "button", class: "gt", onclick: () => {
            patterns.splice(patterns.indexOf(row), 1);
            node.remove();
            dirty = true;
            number();
          } }, "Remove pattern")),
          field("Pattern", form),
          field("What it means", what),
          el("p", {}, "Examples"),
          exList,
          el("div", {}, button("+ Add example", () => addExample({}, true), "gt")),
          el("details", {}, el("summary", {}, "In Spanish, for immersion"), el("div", { class: "gpair" }, field("Pattern in Spanish", formEs), field("Meaning in Spanish", whatEs)))
        );
        row.heading = heading;
        row.read = () => ({
          ...row.data,
          form: form.value,
          meaning: what.value,
          formEs: formEs.value,
          meaningEs: whatEs.value,
          examples: row.examples.map((ex) => ({ id: ex.id, target: ex.target.value, translation: ex.translation.value })),
        });
        patterns.push(row);
        patternList.append(node);
        number();
        if (focus) form.focus();
      }
      const number = () => patterns.forEach((row, i) => (row.heading.textContent = `Pattern ${i + 1}`));
      (data.patterns.length ? data.patterns : [{}]).forEach((p) => addPattern(p));

      const msg = status();
      const save = el("button", { type: "submit", class: "gb" }, "Save");
      const form = el(
        "form",
        { class: "gform", oninput: () => (dirty = true), onsubmit: async (e) => {
          e.preventDefault();
          const s = read();
          if (!s.name.trim()) {
            msg.textContent = "Give the structure a name.";
            return name.focus();
          }
          const empty = s.patterns.find((p) => !p.form.trim() && p.examples.some((ex) => ex.target.trim()));
          if (empty) {
            msg.textContent = "Every pattern with examples needs a name.";
            return;
          }
          s.patterns = s.patterns.filter((p) => p.form.trim());
          if (!s.patterns.length) {
            msg.textContent = "Add at least one pattern.";
            return;
          }
          save.disabled = true;
          msg.textContent = "Saving…";
          await Structures.fillSpanish(s); // if this fails, the English shows
          const id = Structures.save(lang, s);
          if (handed && handed.unknownId) Storage.deleteUnknownGrammar(handed.unknownId);
          dirty = false;
          await Storage.whenSaved();
          window.location.href = idUrl(id);
        } },
        el("h2", {}, editing ? "Your structure" : "Check before saving"),
        field("Structure", name),
        field("What it means", meaning),
        field("Quick rule (optional)", rule),
        el("details", {}, el("summary", {}, "In Spanish, for immersion"), el("p", { class: "gmuted" }, "Leave these empty and Idikai writes them when you save."), el("div", { class: "gpair" }, field("Structure in Spanish", nameEs), field("Meaning in Spanish", meaningEs), field("Quick rule in Spanish", ruleEs))),
        patternList,
        el("div", { class: "gs-actions" }, button("+ Add pattern", () => addPattern({}, true), "gb gb-line"), save),
        msg
      );
      read = () => ({
        ...(editing || {}),
        name: name.value,
        meaning: meaning.value,
        rule: rule.value,
        nameEs: nameEs.value,
        meaningEs: meaningEs.value,
        ruleEs: ruleEs.value,
        patterns: patterns.map((row) => row.read()),
      });
      formBox.replaceChildren(form);
    }

    const blank = { patterns: like ? like.patterns.filter((p) => !p.compare).map(() => ({})) : [] };
    drawForm(editing || (handed ? { name: handed.name, patterns: [{ form: handed.name, examples: [handed.example] }] } : blank));

    if (editing) root.replaceChildren(formBox);
    else {
      const notes = el("textarea", { id: "gs-notes", rows: 14, maxlength: 12000, class: "own-text", placeholder: "1. Volver a + infinitive: to do again\n* Volví a leer el libro.\n* ¿Vuelves a trabajar hoy?" });
      const msg = status();
      const sort = button("Sort my notes", async () => {
        if (!notes.value.trim()) return notes.focus();
        if (dirty && !confirm("Replace what you've filled in with the sorted notes?")) return;
        sort.disabled = true;
        msg.textContent = "Sorting… this can take up to a minute.";
        const out = await Structures.ask("/structure-sort", { notes: notes.value });
        sort.disabled = false;
        if (out.error) {
          msg.textContent = out.error;
          return;
        }
        msg.textContent = "Sorted. Check it, then save.";
        drawForm(out);
        dirty = true;
        formBox.scrollIntoView({ block: "nearest" });
      });
      root.replaceChildren(
        el("div", { class: "gs-two" }, el("section", { class: "gbox gform" }, el("h2", {}, el("label", { for: "gs-notes" }, "Paste your notes")), notes, el("div", {}, sort), msg), formBox)
      );
    }
    window.addEventListener("beforeunload", (e) => {
      if (dirty) e.preventDefault();
    });
  }

  // ---- Unknown grammar ----

  function renderUnknown() {
    const items = Storage.getUnknownGrammar(lang).sort((a, b) => b.createdAt - a.createdAt);
    const form = el(
      "form",
      { class: "gbox gform", hidden: true, onsubmit: (e) => {
        e.preventDefault();
        const phrase = form.querySelector("#gu-phrase").value.trim();
        if (!phrase) return form.querySelector("#gu-phrase").focus();
        Storage.addUnknownGrammar({ language: lang, phrase, sentence: form.querySelector("#gu-sentence").value.trim(), source: null });
        renderUnknown();
      } },
      el("label", { class: "gfield", for: "gu-phrase" }, "Words you're not sure about", el("input", { type: "text", id: "gu-phrase", maxlength: 300 })),
      el("label", { class: "gfield", for: "gu-sentence" }, "The sentence you found it in (optional)", el("input", { type: "text", id: "gu-sentence", maxlength: 400 })),
      el("div", { class: "gs-actions" }, el("button", { type: "submit", class: "gb" }, "Save"), button("Cancel", () => (form.hidden = true), "gb gb-line"))
    );
    setHead({
      title: "Unknown grammar",
      sub: "You don't need to understand these yet. They're kept here until you do.",
      back: "Back to Grammar",
      backHref: `grammar.html?lang=${lang}`,
      actions: [button("Add one myself", () => ((form.hidden = false), form.querySelector("input").focus()))],
    });

    const stack = el("div", { class: "gs-stack" }, form);
    items.forEach((u) => {
      const from = u.source && u.source.type;
      const tag = from === "passage" ? "From Reading" : from === "writing" ? "From Writing" : "Added by you";
      const page = from === "passage" ? "passage.html" : "writing-entry.html";
      stack.append(
        el(
          "section",
          { class: "gbox gform" },
          el("div", { class: "ghead-row" }, el("div", {}, own(u.phrase, "h3"), u.sentence && u.sentence !== u.phrase && own(u.sentence, "p", "gmuted")),
            from ? el("a", { class: "gtag gtag-brown", href: `${page}?id=${encodeURIComponent(u.source.id)}` }, tag) : el("span", { class: "gtag gtag-brown" }, tag)),
          el(
            "div",
            { class: "gs-actions" },
            button("Add to a structure", () => SaveToGrammar.open({ phrase: u.phrase, sentence: u.sentence, language: lang, unknownId: u.id, onDone: renderUnknown })),
            button("Make a new structure", () => {
              sessionStorage.setItem("idikai.newStructure", JSON.stringify({ name: u.phrase, example: { target: u.sentence || u.phrase }, unknownId: u.id }));
              window.location.href = url("new=1");
            }, "gb gb-line"),
            button("Delete", () => {
              if (!confirm(`Delete "${u.phrase}"? This can't be undone.`)) return;
              Storage.deleteUnknownGrammar(u.id);
              renderUnknown();
            }, "gt")
          )
        )
      );
    });
    if (!items.length) stack.append(el("p", {}, "Nothing here. Select words in Reading or Writing and save them for later."));
    root.replaceChildren(stack);
  }

  // ---- Test ----

  function renderTest(which) {
    const one = which === "all" ? null : Structures.get(lang, which);
    const structures = one ? [one] : Structures.all(lang).filter((s) => Structures.testable(s).length);
    setHead({
      title: one ? "Test yourself" : "Mixed test",
      sub: one ? show(one, "name") : "Questions from several structures. Work out which one fits.",
      subOwn: !!one,
      back: one ? "Back" : "Back to Sentence structures",
      backHref: one ? idUrl(one.id) : url(),
    });

    const themes = new Set(Storage.getThemes().filter((t) => (t.language || "es") === lang).map((t) => t.id));
    const saved = Storage.getWords().filter((w) => themes.has(w.themeId) && w.targetLang);
    const choices = one ? Structures.testable(one).map((p) => ({ id: p.id, label: show(p, "form"), picks: [{ structure: one, pattern: p }] })) : structures.map((s) => ({ id: s.id, label: show(s, "name"), picks: Structures.testable(s).map((pattern) => ({ structure: s, pattern })) }));
    const chosen = new Set(choices.map((c) => c.id));
    const state = { words: saved.length ? "both" : "basic", count: 10, weak: true };

    const toggle = (label, isOn, onclick, mine) => {
      const b = button(label, () => {
        onclick();
        setup();
      });
      b.setAttribute("aria-pressed", String(isOn));
      if (mine) b.classList.add("own-text");
      return b;
    };
    const group = (title, ...buttons) => el("div", { role: "group", "aria-label": title, class: "gform", style: "gap:8px" }, el("p", {}, title), el("div", { class: "gs-actions" }, buttons));

    let setupMessage = "";
    function setup() {
      const focused = document.activeElement && document.activeElement.textContent;
      const everything = chosen.size === choices.length;
      const box = el(
        "section",
        { class: "gbox gform gq" },
        el("h2", {}, "Set up"),
        group(
          one ? "Which patterns?" : "Which structures?",
          toggle("All of them", everything, () => (everything ? chosen.clear() : choices.forEach((c) => chosen.add(c.id)))),
          choices.map((c) => toggle(c.label, !everything && chosen.has(c.id), () => {
            if (everything) chosen.clear();
            if (chosen.has(c.id)) chosen.delete(c.id);
            else chosen.add(c.id);
          }, true))
        ),
        group("Which words?", [["basic", "Basic Spanish"], ["saved", "My saved words"], ["both", "Both"]].map(([id, label]) => toggle(label, state.words === id, () => {
          setupMessage = id !== "basic" && !saved.length ? "You haven't saved any words yet, so this uses basic Spanish." : "";
          state.words = saved.length ? id : "basic";
        }))),
        group("How many?", [5, 10, 20].map((n) => toggle(String(n), state.count === n, () => (state.count = n)))),
        group("Patterns you get wrong", toggle("Ask these more often", state.weak, () => (state.weak = !state.weak))),
        el("p", { class: "gstatus", role: "status" }, setupMessage),
        el("div", {}, button("Start", start))
      );
      root.replaceChildren(box);
      if (focused) {
        const same = [...box.querySelectorAll("button")].find((b) => b.textContent === focused);
        if (same) same.focus();
      }
    }

    const some = (list, n) => list.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]);
    function wordList() {
      const verbs = (window.SpanishCommonVerbs || []).map((v) => v[0]);
      const basic = [...some(BASIC_SPANISH_WORDS, 24), ...some(verbs, 16)];
      const mine = some(saved, 40).map((w) => w.infinitive || w.targetLang);
      return state.words === "basic" ? basic : state.words === "saved" ? mine : [...some(basic, 20), ...some(mine, 30)];
    }

    let running = 0; // so a cancelled load can't start a test later
    async function start() {
      const picks = choices.filter((c) => chosen.has(c.id)).flatMap((c) => c.picks);
      if (!picks.length) {
        setupMessage = one ? "Choose at least one pattern." : "Choose at least one structure.";
        return setup();
      }
      const mine = ++running;
      const plan = Structures.shareOut(picks, state.count, state.weak);
      root.replaceChildren(
        el("section", { class: "gbox gq" }, el("h2", {}, "Writing your questions…"), el("p", { role: "status" }, "This can take up to a minute."), el("div", {}, button("Cancel", () => (running++, setup()), "gb gb-line")))
      );
      const out = await Structures.ask("/structure-test", {
        patterns: plan.map(({ structure, pattern, count }) => ({ structure: structure.name, form: pattern.form, meaning: pattern.meaning, count, examples: pattern.examples.slice(-6).map((ex) => ex.target) })),
        words: wordList(),
      }, 180);
      if (mine !== running) return;
      if (out.error) {
        setupMessage = out.error;
        return setup();
      }
      setupMessage = "";
      run(out.items.map((item) => ({ ...item, structure: plan[item.pattern].structure, pattern: plan[item.pattern].pattern })));
    }

    // Same sentence, whatever the capitals, spacing and end punctuation.
    const plain = (s) => s.normalize("NFC").toLowerCase().replace(/[¿?¡!.,;:"“”«»…]/g, " ").replace(/\s+/g, " ").trim();

    function run(questions) {
      const results = [];
      const ask = (i) => {
        if (i >= questions.length) return finish(questions, results);
        const q = questions[i];
        const answer = el("textarea", { id: "gt-answer", rows: 2, maxlength: 600, class: "own-text", lang, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
        const msg = status();
        const verdictBox = el("div", { role: "status" });
        const actions = el("div", { class: "gs-actions" });

        const next = (right) => {
          results.push({ q, answer: answer.value.trim(), right });
          Structures.recordAnswer(lang, q.structure.id, q.pattern.id, right);
          ask(i + 1);
        };
        const reveal = ({ verdict, corrected, why }) => {
          answer.readOnly = true;
          msg.textContent = "";
          const words = { right: "Right", nearly: "Nearly", wrong: "Not quite", shown: "The answer" };
          verdictBox.replaceChildren(
            el("div", { class: "gverdict" }, el("strong", {}, words[verdict]), own(corrected, "p"), why && own(why, "p"),
              el("p", {}, el("span", {}, "Pattern:"), " ", own(show(q.pattern, "form"))))
          );
          const go = button(i + 1 < questions.length ? "Next" : "See your score", () => next(verdict === "right"));
          actions.replaceChildren(go);
          if (verdict === "nearly" || verdict === "wrong") actions.append(button("Mine was right too", () => next(true), "gb gb-line"));
          go.focus();
        };
        const check = async () => {
          const said = plain(answer.value);
          if (!said) return answer.focus();
          const good = [q.spanish, ...q.alternatives].find((s) => plain(s) === said);
          if (good) return reveal({ verdict: "right", corrected: good });
          actions.querySelectorAll("button").forEach((b) => (b.disabled = true));
          answer.readOnly = true;
          msg.textContent = "Marking…";
          const out = await Structures.ask("/structure-mark", { form: q.pattern.form, meaning: q.pattern.meaning, english: q.english, spanish: q.spanish, answer: answer.value, explainIn: Structures.inSpanish() ? "es" : "en" });
          if (!out.error) return reveal(out);
          answer.readOnly = false;
          actions.querySelectorAll("button").forEach((b) => (b.disabled = false));
          msg.textContent = out.error;
        };
        actions.append(button("Check", check), button("I don't know", () => reveal({ verdict: "shown", corrected: q.spanish }), "gb gb-line"));
        answer.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            if (!answer.readOnly) check();
          }
        });
        root.replaceChildren(
          el("section", { class: "gbox gq" }, el("p", { class: "gmuted" }, `Question ${i + 1} of ${questions.length}`), own(q.english, "h2"), el("label", { class: "gfield", for: "gt-answer" }, "Your Spanish", answer), verdictBox, msg, actions)
        );
        answer.focus();
      };
      ask(0);
    }

    function finish(questions, results) {
      const right = results.filter((r) => r.right).length;
      const missed = results.filter((r) => !r.right);
      new Set(questions.map((q) => q.structure.id)).forEach((id) => {
        const mine = results.filter((r) => r.q.structure.id === id);
        Structures.recordTest(lang, id, mine.filter((r) => r.right).length, mine.length);
      });
      const again = button("Test again", () => renderTest(which));
      root.replaceChildren(
        el(
          "div",
          { class: "gs-stack gq" },
          el("section", { class: "gbox gbox-wine gfeature" }, el("h2", {}, `${right} out of ${results.length}`), el("div", { class: "gs-actions" }, again, linkButton("Finish", one ? idUrl(one.id) : url(), "gb gb-line"))),
          missed.length > 0 &&
            el("section", { class: "gbox" }, el("h2", {}, "To look at again"), missed.map(({ q, answer }) =>
              el("div", { class: "gex" }, el("p", {}, own(q.english, "span", "gmuted"), el("br"), answer && own(`${answer} → `), own(q.spanish, "strong"), el("br"), own(`${show(q.structure, "name")}: ${show(q.pattern, "form")}`, "span", "gmuted")))))
        )
      );
      again.focus();
    }

    setup();
  }

  // ---- Which screen ----

  const screen = params.get("new")
    ? { draw: () => renderForm(null), label: "New structure", keep: false }
    : params.get("edit")
      ? { draw: () => renderForm(params.get("edit")), label: "Edit structure", keep: false }
      : params.get("unknown")
        ? { draw: renderUnknown, label: "Unknown grammar", keep: true, redraw: true, query: "unknown=1" }
        : params.get("test")
          ? { draw: () => renderTest(params.get("test")), label: "Test", keep: false }
          : params.get("id")
            ? { draw: () => renderStructure(params.get("id")), label: show(Structures.get(lang, params.get("id")) || {}, "name") || "Structure", keep: true, redraw: true, query: `id=${encodeURIComponent(params.get("id"))}` }
            : { draw: renderList, label: "Sentence structures", keep: true, redraw: true, query: "" };

  initTopbar(lang);
  if (typeof initHubTasks === "function") initHubTasks(lang);
  initAppTabs(screen.keep ? { section: "grammar", language: lang, label: screen.label, href: url(screen.query) } : null);
  screen.draw();
  if (screen.redraw) {
    window.addEventListener("idikai:immersion", screen.draw);
    // Saved from another tab, e.g. an example added while reading.
    window.addEventListener("idikai:refreshed", () => {
      if (!root.contains(document.activeElement) || !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) screen.draw();
    });
  }
})();
