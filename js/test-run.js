/*
  test-run.js
  -----------
  The two screens every test shares: answer everything first, then see all the
  answers in one go. Used by the vocab test, the Spanish and French verb tests,
  sentence structures, "retest your mistakes" and the Grammar practice boxes.
  (The Japanese verb test and the sentence tests work the same way with screens
  of their own.)

  TestRun.ask(host, questions, { onDone(answers) })
    One question at a time with Back, Skip and Next. A question is
    { prompt, label, hint: { button, text }, placeholder, lang, rows }.
    `answers` has one trimmed string per question, "" when left blank.

  TestRun.results(host, items, { onMark(index, right), actions, message })
    The score, then every question. An item is
    { prompt, label, answer, correct, right, why, lang }; `right` is true, false,
    or null when the learner has to judge it. onMark is called when they do, or
    when they change a mark. An action is { label, onClick, line }.
*/

(function () {
  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (value === undefined || value === false) return;
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    });
    node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }
  const button = (label, onclick, line) => el("button", { type: "button", class: line ? "gb gb-line" : "gb", onclick }, label);

  // Some practice boxes sit inside cards that open and close when clicked.
  function frame(host) {
    const box = el("div", { class: "trun", onclick: (e) => e.stopPropagation() });
    host.replaceChildren(box);
    return box;
  }

  function ask(host, questions, { onDone }) {
    const box = frame(host);
    const answers = questions.map(() => "");
    const seen = new Set();
    let at = 0;

    function finish() {
      const blank = answers.filter((a) => !a).length;
      if (blank && !confirm(blank === 1 ? "You left 1 question blank. Finish anyway?" : `You left ${blank} questions blank. Finish anyway?`)) return;
      onDone(answers.slice());
    }

    function show(index) {
      at = index;
      seen.add(at);
      const q = questions[at];
      const last = at === questions.length - 1;
      const field = el(q.rows ? "textarea" : "input", {
        class: "trun-field own-text",
        type: q.rows ? undefined : "text",
        rows: q.rows,
        maxlength: 600,
        lang: q.lang,
        placeholder: q.placeholder,
        "aria-label": "Your answer",
        autocomplete: "off",
        autocapitalize: "off",
        autocorrect: "off",
        spellcheck: "false",
      });
      field.value = answers[at];
      const keep = () => (answers[at] = field.value.trim());
      const next = () => {
        keep();
        if (last) finish();
        else show(at + 1);
      };
      field.addEventListener("input", keep);
      field.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        if (field.value.trim()) next();
      });

      const hintText = q.hint && el("p", { class: "trun-hint own-text", hidden: true }, q.hint.text);
      const hint = q.hint && el("button", { type: "button", class: "gt", onclick: () => {
        hintText.hidden = false;
        hint.hidden = true;
        field.focus();
      } }, q.hint.button);

      const dots = el("div", { class: "trun-dots", role: "group", "aria-label": "Questions" });
      questions.forEach((_, i) => {
        const state = i === at ? " is-here" : answers[i] ? " is-done" : seen.has(i) ? " is-blank" : "";
        dots.append(el("button", { type: "button", class: `trun-dot${state}`, "aria-label": `Question ${i + 1}`, "aria-current": i === at ? "step" : undefined, onclick: () => (keep(), show(i)) }));
      });

      box.replaceChildren(
        el("p", { class: "trun-count" }, `Question ${at + 1} of ${questions.length}`),
        ...(questions.length <= 40 ? [dots] : []),
        ...(q.label ? [el("p", { class: "trun-label" }, q.label)] : []),
        el("p", { class: "trun-prompt own-text" }, q.prompt),
        ...(hint ? [hint, hintText] : []),
        field,
        el(
          "div",
          { class: "trun-actions" },
          at > 0 && button("Back", () => (keep(), show(at - 1)), true),
          !last && button("Skip", () => {
            answers[at] = "";
            show(at + 1);
          }, true),
          button(last ? "Finish and see answers" : "Next", next)
        )
      );
      field.focus();
    }
    show(0);
  }

  function results(host, items, { onMark, actions, message } = {}) {
    const box = frame(host);
    const marks = items.map((item) => item.right);
    const score = el("h2", { class: "trun-score", tabindex: "-1" });
    const waiting = el("p", { class: "trun-waiting", role: "status" });

    function drawScore() {
      score.textContent = `${marks.filter((m) => m === true).length} out of ${marks.length}`;
      const left = marks.filter((m) => m === null).length;
      waiting.textContent = left ? "Compare each answer with yours, then mark it." : "";
      waiting.hidden = !left;
    }

    const rows = items.map((item, i) => {
      const row = el("li", {});
      const mark = (right) => {
        marks[i] = right;
        if (onMark) onMark(i, right);
        draw();
        drawScore();
        const first = row.querySelector("button");
        if (first) first.focus();
      };
      const draw = () => {
        const right = marks[i];
        row.className = `trun-row ${right === null ? "is-open" : right ? "is-right" : "is-wrong"}`;
        const own = (cls, text) => el("span", { class: `${cls} own-text`, lang: item.lang }, text);
        row.replaceChildren(
          el(
            "div",
            { class: "trun-row-main" },
            el("p", { class: "trun-row-prompt" }, el("span", { class: "own-text" }, item.prompt), item.label && el("span", { class: "trun-row-label" }, " ", el("span", {}, item.label))),
            el("p", {}, el("span", { class: "trun-tag" }, "You:"), " ", item.answer ? own("trun-yours", item.answer) : el("em", {}, "Left blank")),
            // Always shown, as marking forgives missing accents.
            el("p", {}, el("span", { class: "trun-tag" }, "Answer:"), " ", own("trun-correct", item.correct)),
            item.why && el("p", { class: "trun-why own-text" }, item.why)
          ),
          el(
            "div",
            { class: "trun-row-side" },
            right !== null && el("strong", {}, right ? "Right" : "Not quite"),
            right === null && button("I was right", () => mark(true)),
            right === null && button("Not quite", () => mark(false), true),
            right === false && item.answer && button("Mine was right too", () => mark(true), true),
            right === true && item.right !== true && button("Undo", () => mark(item.right), true)
          )
        );
      };
      draw();
      return row;
    });

    drawScore();
    box.append(
      el("div", { class: "trun-top" }, el("div", {}, score, waiting, message && el("p", {}, message)), el("div", { class: "trun-actions" }, ...(actions || []).map((a) => button(a.label, a.onClick, a.line)))),
      el("ol", { class: "trun-list" }, ...rows)
    );
    score.focus({ preventScroll: true });
    box.scrollIntoView({ block: "nearest" });
  }

  function wait(host, text, onCancel) {
    frame(host).append(el("p", { class: "trun-count", role: "status" }, text), ...(onCancel ? [button("Cancel", onCancel, true)] : []));
  }

  // The same words, whatever the capitals, accents, spacing and punctuation.
  const plain = (s) =>
    String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase()
      .replace(/[‘’]/g, "'").replace(/[¿?¡!.,;:"“”«»…。、！？（）()]/g, " ").replace(/\s+/g, " ").trim();
  const bare = (s) => plain(s).replace(/^(to|the|a|an|el|la|los|las|un|una|unos|unas|le|les|l'|une|des) ?(?=\S)/, (m) => (/(l'| )$/.test(m) ? "" : m));

  // Is `typed` one of the ways to say `correct`? A saved word can hold several:
  // "car, automobile", "tired / sleepy", "you (informal)".
  function matches(typed, correct) {
    const said = plain(typed);
    if (!said) return false;
    const whole = String(correct);
    const options = [whole, whole.replace(/[(（][^)）]*[)）]/g, " ")];
    options.slice().forEach((o) => {
      options.push(...o.split(/[\/;]|\bor\b/));
      // A comma can also belong to a sentence, so only short lists are split.
      const parts = o.split(",");
      if (parts.every((p) => p.trim().split(/\s+/).length <= 3)) options.push(...parts);
    });
    return options.some((o) => plain(o) && (plain(o) === said || bare(o) === bare(typed)));
  }

  // Runs `work` over the list a few at a time, keeping the order.
  async function mapFew(list, work) {
    const out = [];
    let next = 0;
    const worker = async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await work(list[i], i);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return out;
  }

  // "Retest your mistakes" on the sentence tests. Whatever was right leaves the
  // saved list, and comes back if the mark is undone.
  function retestMistakes(host, language, placeholder, onLeave) {
    const mistakes = Storage.getConjugationMistakes(language).slice();
    for (let i = mistakes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [mistakes[i], mistakes[j]] = [mistakes[j], mistakes[i]];
    }
    ask(host, mistakes.map((m) => ({ prompt: m.translation, placeholder, lang: language })), {
      onDone(answers) {
        const kept = mistakes.map((m) => m.id);
        const onMark = (i, right) => {
          if (right) {
            Storage.deleteConjugationMistake(kept[i]);
            kept[i] = null;
          } else if (!kept[i]) {
            const { id, ...rest } = mistakes[i];
            kept[i] = Storage.addConjugationMistake(rest).id;
          }
        };
        const items = mistakes.map((m, i) => ({
          prompt: m.translation,
          answer: answers[i],
          correct: m.furigana ? `${m.targetForm}（${m.furigana}）` : m.targetForm,
          right: matches(answers[i], m.targetForm) || (!!m.furigana && matches(answers[i], m.furigana)),
          lang: language,
        }));
        items.forEach((item, i) => item.right && onMark(i, true));
        results(host, items, {
          onMark,
          message: "The ones you got right are cleared from your saved mistakes.",
          actions: [{ label: "Finish", onClick: onLeave }],
        });
      },
    });
  }

  const TestRun = { retestMistakes, ask, results, wait, matches, mapFew };
  if (typeof module !== "undefined" && module.exports) module.exports = TestRun;
  else window.TestRun = TestRun;
})();
