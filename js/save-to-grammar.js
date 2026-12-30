/*
  save-to-grammar.js
  ------------------
  The "Save to Grammar" box: files a phrase from Reading, Writing or the
  Unknown grammar list as an example of a structure, as a new pattern, as a
  new structure, or in Unknown grammar for later. Load after
  structures-data.js.

    SaveToGrammar.open({ phrase, sentence, language, source, unknownId, onDone })
*/

const SaveToGrammar = (() => {
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v === null || v === undefined || v === false) return;
      if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else if (k === "class") node.className = v;
      else if (k === "value") node.value = v;
      else node.setAttribute(k, v === true ? "" : v);
    });
    node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== undefined && kid !== false));
    return node;
  }

  const button = (label, onclick, cls) => el("button", { type: "button", class: cls || "gb", onclick }, label);
  const own = (text, tag, cls) => el(tag || "span", { class: `own-text ${cls || ""}`.trim() }, text);

  function open({ phrase, sentence, language, source, unknownId, onDone }) {
    const lang = language || "es";
    const structures = Structures.all(lang);
    const returnTo = document.activeElement;
    let guess = null; // { structure, pattern } once the match is back
    let translation = "";
    let closed = false;

    const sentenceInput = el("input", { type: "text", value: sentence || phrase, id: "stg-sentence", maxlength: 400 });
    const guessBox = el("div", { class: "gmodal-body" });
    const chooser = el("div", { class: "gmodal-body", hidden: true });
    const status = el("p", { class: "gstatus", role: "status" });
    const body = el("div", { class: "gmodal-body" });
    const box = el("div", { class: "howto-modal gbox-burg gmodal", role: "dialog", "aria-modal": "true", "aria-labelledby": "stg-title" }, body);
    const overlay = el("div", { class: "howto-overlay", onclick: (e) => e.target === overlay && close() }, box);

    function close() {
      closed = true;
      overlay.remove();
      document.removeEventListener("keydown", onKey, true);
      if (returnTo && returnTo.isConnected) returnTo.focus();
    }
    function onKey(e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      } else if (e.key === "Tab") {
        const stops = [...box.querySelectorAll("button, input, select, a")].filter((n) => !n.disabled && n.offsetParent);
        const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
        if (document.activeElement === edge || !box.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
        }
      }
    }

    // Saved: say where, and offer to go and look.
    function finish(message, href) {
      if (unknownId && href) Storage.deleteUnknownGrammar(unknownId);
      const done = button("Done", close);
      body.replaceChildren(
        el("h2", { id: "stg-title" }, "Saved"),
        el("p", { role: "status" }, ...message),
        el("div", { class: "gs-actions" }, done, href && el("a", { class: "gb gb-line", href }, "Open it"))
      );
      done.focus();
      if (onDone) onDone();
    }

    // The translation is of the sentence as found, so not once it's edited.
    const edited = () => sentenceInput.value.trim() !== (sentence || phrase).trim();
    const example = () => ({ target: sentenceInput.value.trim() || phrase, translation: edited() ? "" : translation });
    const link = (id) => `grammar-structures.html?lang=${lang}&id=${encodeURIComponent(id)}`;

    // The translation may still be on its way when the learner saves.
    function addTo(structure, pattern) {
      const ex = Structures.addExample(lang, structure.id, pattern.id, example());
      if (ex && !ex.translation && !edited()) pendingTranslation = { structure, pattern, ex };
      finish(["Added to ", own(Structures.show(structure, "name"), "strong"), "."], link(structure.id));
    }
    let pendingTranslation = null;

    function newPattern(structure) {
      const form = el("input", { type: "text", id: "stg-form", value: phrase, maxlength: 200 });
      const meaning = el("input", { type: "text", id: "stg-meaning", maxlength: 200 });
      const save = async () => {
        if (!form.value.trim()) return form.focus();
        const pattern = { form: form.value, meaning: meaning.value, examples: [example()] };
        saveBtn.disabled = true;
        status.textContent = "Saving…";
        await Structures.fillSpanish({ patterns: [pattern] });
        Structures.addPattern(lang, structure.id, pattern);
        finish(["Added a new pattern to ", own(Structures.show(structure, "name"), "strong"), "."], link(structure.id));
      };
      const saveBtn = button("Save pattern", save);
      guessBox.hidden = true;
      chooser.hidden = false;
      chooser.replaceChildren(
        el("p", {}, "New pattern in ", own(Structures.show(structure, "name"), "strong")),
        el("label", { class: "gfield", for: "stg-form" }, "Pattern", form),
        el("label", { class: "gfield", for: "stg-meaning" }, "What it means", meaning),
        el("div", { class: "gs-actions" }, saveBtn, button("Back", showStart, "gb gb-line"))
      );
      form.focus();
    }

    function choose() {
      const which = el("select", { id: "stg-structure" }, structures.map((s) => el("option", { value: s.id, class: "own-text" }, Structures.show(s, "name"))));
      const where = el("select", { id: "stg-pattern" });
      const current = () => structures.find((s) => s.id === which.value);
      const fill = () =>
        where.replaceChildren(
          ...current().patterns.map((p, i) => el("option", { value: p.id, class: "own-text" }, `${i + 1}. ${Structures.show(p, "form")}`)),
          el("option", { value: "" }, "+ New pattern")
        );
      which.addEventListener("change", fill);
      fill();
      guessBox.hidden = true;
      chooser.hidden = false;
      chooser.replaceChildren(
        el("label", { class: "gfield", for: "stg-structure" }, "Structure", which),
        el("label", { class: "gfield", for: "stg-pattern" }, "Pattern", where),
        el(
          "div",
          { class: "gs-actions" },
          button("Add", () => {
            const s = current();
            const p = s.patterns.find((x) => x.id === where.value);
            if (p) addTo(s, p);
            else newPattern(s);
          }),
          button("Back", showStart, "gb gb-line")
        )
      );
      which.focus();
    }

    function makeNew() {
      sessionStorage.setItem("idikai.newStructure", JSON.stringify({ name: phrase, example: example(), unknownId: unknownId || null }));
      window.location.href = `grammar-structures.html?lang=${lang}&new=1`;
    }

    function showStart() {
      chooser.hidden = true;
      guessBox.hidden = false;
      const rows = [];
      if (guess && guess.structure) {
        const { structure, pattern } = guess;
        rows.push(el("p", {}, el("span", {}, "This looks like"), " ", own(Structures.show(structure, "name"), "strong")));
        if (pattern) {
          const n = structure.patterns.indexOf(pattern) + 1;
          rows.push(el("p", { class: "own-text" }, `${n}. ${Structures.show(pattern, "form")}`));
          rows.push(button(`Add to pattern ${n}`, () => addTo(structure, pattern)));
        }
        rows.push(button("Add as a new pattern", () => newPattern(structure), pattern ? "gb gb-line" : "gb"));
      } else if (guess) rows.push(el("p", {}, "This doesn't match a structure you have yet."));
      else rows.push(el("p", { role: "status" }, "Looking for a matching structure…"));
      if (structures.length) rows.push(button(guess && guess.structure ? "Choose another structure" : "Choose a structure", choose, "gb gb-line"));
      rows.push(button("Make a new structure", makeNew, "gb gb-line"));
      guessBox.replaceChildren(...rows);
    }

    body.append(
      el(
        "div",
        { class: "ghead-row" },
        el("h2", { id: "stg-title" }, unknownId ? "Add to a structure" : "Save to Grammar"),
        el("button", { type: "button", class: "gx", "aria-label": "Close", onclick: close }, "×")
      ),
      el("label", { class: "gfield", for: "stg-sentence" }, "Example sentence", sentenceInput),
      guessBox,
      chooser,
      status
    );
    if (!unknownId) {
      body.append(
        el("hr"),
        el("p", {}, "Not sure what it is?"),
        button("Save to Unknown grammar", () => {
          Storage.addUnknownGrammar({ language: lang, phrase, sentence: example().target, source: source || null });
          finish(["It's in Unknown grammar for when you're ready."], null);
          body.querySelector(".gs-actions").append(el("a", { class: "gb gb-line", href: `grammar-structures.html?lang=${lang}&unknown=1` }, "Open Unknown grammar"));
        })
      );
    }
    showStart();
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey, true);
    box.querySelector(".gx").focus();

    Structures.ask("/structure-match", {
      phrase,
      sentence: sentence || phrase,
      structures: structures.map((s) => ({ name: s.name, patterns: s.patterns.map((p) => `${p.form} (${p.meaning}) e.g. ${(p.examples[0] || {}).target || ""}`) })),
    }).then((out) => {
      if (!out.error) translation = out.translation;
      if (pendingTranslation && translation) {
        const { structure, pattern, ex } = pendingTranslation;
        Structures.setTranslation(lang, structure.id, pattern.id, ex.id, translation);
      }
      if (closed || !guessBox.isConnected) return;
      const structure = !out.error && out.structure !== null ? structures[out.structure] : null;
      guess = { structure, pattern: structure && out.pattern !== null ? structure.patterns[out.pattern] : null };
      const picking = !chooser.hidden;
      showStart();
      if (picking) {
        chooser.hidden = false;
        guessBox.hidden = true;
      }
    });
  }

  return { open, el, button, own };
})();
