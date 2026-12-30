# Idikai — project reference

Personal language-learning web app (Spanish / Japanese / French) built for Mei.
Read this file first in any new session before touching code — it replaces
needing to re-read past chat history.

## Stack & deployment

- Static HTML/CSS/vanilla JS frontend + a small Node server (`server/`) with
  SQLite for accounts/sync and Cloudflare R2 for file storage (Storage Locker).
- Deployed on Render from GitHub repo `MeiKoj11/IDIKAI`, single instance,
  owner's Claude API key used server-side for all AI calls.
- No build step — pages are plain `.html` files at the repo root, shared JS in
  `js/`, shared CSS in `css/style.css` (legacy dark theme, still loaded first
  on every page) + `css/idikai-refresh.css` (newer visual-refresh layer,
  loaded second, overrides style.css page by page — see below).

## Sandbox quirks (every session)

- Stale `.git/index.lock` / `.git/HEAD.lock` files routinely block git
  commands. Before every `git add`/`git commit`, `mv` them aside with a
  timestamp suffix:
  ```
  ts=$(date +%s)
  [ -f .git/index.lock ] && mv .git/index.lock ".git/index.lock.bak.$ts"
  [ -f .git/HEAD.lock ] && mv .git/HEAD.lock ".git/HEAD.lock.bak.$ts"
  ```
- `git push` cannot run from this sandbox (no network credentials). Mei must
  run it herself from her own Mac Terminal — remind her whenever there are
  unpushed local commits.
- Bash tool paths differ from Read/Write/Edit tool paths — see the session's
  own path-mapping note (`/sessions/<name>/mnt/...` in bash vs the real
  `/Users/meikoj/...` path for file tools). Read/Write/Edit are usually
  preferable; use bash for `node --check`, python verification scripts, and
  git.

## Design system: idikai-refresh.css

**Look since December 2026: wine and beige.** Page `#E8D8C4`, deep burgundy `#4B0A14`
(`--wine`: headings, outlines, buttons, bubbles, tall top banner), dark burgundy
`#6B0F1A` (`--wine-2`: hover, and second-colour boxes with beige writing), tan
`#CCB093` (hairlines, small text on wine only -- too faint on beige), text
`#111111`, muted `#5C4A44`. Brown `--brown` `#452018` is only an edge or underline
(under the banner, bubbles, open tab, page titles, notebook); yellow cream
`--cream` `#F2E4C4` is ONLY the notebook's paper and toolbar, never anywhere else (Mei was
firm about this). Both are set in the "Brown edges and notebook cream" block near the end. No white anywhere, no per-section colours, no other offset
shadows, no uppercase labels. Cormorant Garamond for display, EB Garamond
for the rest. The "Wine and beige (December 2026)" block at the end of
`idikai-refresh.css` holds the banner, buttons and the section home pages, whose
classes are scoped to `<body class="wb">` (language home, Reading, Writing,
Speaking, Grammar, Vocab Bank, Main Hub); `welcome.html` keeps its
original dark brown look (Mei's wish) and its own styles, apart from everything above. The banner scrolls away with the page. The passages list now lives on the
Reading home itself (`reading-saved.html` still works but nothing links to it).

A single shared stylesheet applying a redesigned visual language
(card/pill-based components) on top of the
legacy `style.css`, loaded on every page via:
```html
<link rel="stylesheet" href="css/style.css" />
<link rel="stylesheet" href="css/idikai-refresh.css" />
```
Built by porting class primitives out of a series of **Claude-Design mockup
exports** Mei produces externally and re-imports as zip files (look for a
`*redesign discussion*.zip` in the repo root or Downloads — unzip and check
for a `mockups/` + `css/mockup.css` (+ possibly `css/test-mockup.css`)
folder). Established primitives already ported: `.pagehead`, `.card`/
`.card-red`/`.card-ruled`/`.card-lift`/`.card-dashed`, `.chip`/`.chip-strong`,
`.pill-tag`, `.pill-row`/`.pill-add`, `.cols`/`.col-main`/`.col-side`,
`.dot`/`.dot-sm`, `.btn`/`.btn-ghost`/`.link-btn`, `.card-mistakes`,
`.grid-tiles`/`.grid-folders`, and (most recently) a full **test-mode**
section — `.wrap-focus`, `.focus-card`, `.select-pill`, `.source-row`,
`.progress-row`, `.dot-row`/`.q-dot`, `.score-panel`, `.mark-card`,
`.judge`, `.lookup-strip`, `.theme-chip`, `.loading-main`/`.spinner` — ported
from a `test-mockup.css` covering conjugation-test/sentence-test screens.

**Vocab Bank: slim list + side view** (replaced the old parchment tiles,
2026-11): `vocab.html` is one slim list of themes with search; opening one
(`theme.html`) shows a folder tree (`#theme-tree`) beside its sub-folders and
word list. "Test" / "Test this" open `quiz.html` (a folder includes everything
inside). Styles are the "Vocab Bank: slim list and side-by-side view" block at
the end of `idikai-refresh.css` (`.vbtn`, `#theme-list.slim-list`, `.vtree-*`,
`.vwords`). Both lists are built by `js/vocab-app.js` (`renderThemeList`,
`renderThemeTree`); drag-sorting only combines neighbours (same parent). The
app tab strip is now plain underline tabs on every page (see "Tabs" below).

### The recurring CSS bug — READ THIS BEFORE ADDING A NEW BUTTON-BASED CLASS

`style.css` has a **global `button { background: #221712; color: #ECE6D3; }`
rule**. CSS cascades property-by-property, not rule-by-rule: if a new class
used on a real `<button>` doesn't explicitly set its own `background` (even
if it sets `color`), the dark global background survives underneath —
producing dark-text-on-dark-background, i.e. **invisible button text**. This
has bitten three separate times already (`.chip`, `.back-link`, `.btn-ghost`
when used standalone on a `<button>` instead of an `<a>`/paired with `.btn`).//
**Rule going forward: any class applied to a `<button>` must explicitly
declare `background` (and ideally `border`, `padding`, `border-radius`,
`font-family`, `font-size`, `cursor`) rather than relying on a parent/sibling
class to supply the rest — don't assume a mockup's own CSS is safe to port
verbatim, since the mockup pages don't have this competing global button
rule.** Also watch for the same pattern with `position`/`top`/`left`/
`transform` — a similar bug hit the topbar (`e57eaba`) where a newer flexbox
`.app-topbar` rule never reset the old `.topbar-hamburger` etc.'s leftover
`position: absolute` corner-pinning.

## Restyling pages going forward: direct, no new export (decided this session)

Mei decided explicitly (to save Claude Design credits + tokens) that **new
mockup exports are no longer the default** for remaining un-restyled pages.
idikai-refresh.css now covers the vast majority of layout/component needs
already (cards, pills, chips, grids, buttons, the test-mode focus/mark-card
system, dashed cards, etc.) — `writing.html`'s full rebuild (see below)
needed only 3 small new CSS additions on top of entirely-existing
primitives, which is the proof this works. **Default going forward: restyle
a page directly by applying existing idikai-refresh.css classes to its old
markup, without waiting for a new Claude Design export.** Only fall back to
asking Mei for a fresh export if a page genuinely needs a layout/component
idikai-refresh.css has nothing close to yet. When in doubt about a specific
page's intended look, ask rather than invent.

## Mockup-integration workflow (for when Mei DOES send a new export)

Two export formats have shown up so far — check which one you've got before
doing anything else:

- **Flat mockup.css zips** (the original format — `mockups/*.html` +
  `css/mockup.css`, readable static markup, no JS). Workflow below.
- **Claude Design canvas "Bundled Page" single-file exports** (e.g.
  `newwriting.html`) — a self-extracting `<div id="dc-root">…data-dc-tpl…`
  page with everything (fonts, assets) packed inline; the raw file is NOT
  readable source, it's a JS unpacker. **You must render it to see it**:
  Playwright/Chromium is preinstalled in the cloud sandbox
  (`/opt/pw-browsers/chromium-*/chrome-linux/chrome`) — `page.goto('file://…')`,
  wait for `#__bundler_loading` to detach, then `page.content()` (for markup/
  inline-style values) and a full-page screenshot (for the actual visual
  reference — more reliable than parsing the unpacked DOM, since it's all
  inline styles with generated `data-dc-tpl` ids, no semantic classes to
  read off). These land in `Downloads/` (unzipped exports also sometimes
  land there, not just the repo root) — check both locations when Mei says
  one's ready and you don't see it in the repo root.

Once you can see the mockup (either format):
1. Find/unzip or render it as above. Read any `README*.txt` inside a zip —
   recent exports have included one explaining what each file corresponds to.
2. Port any genuinely new CSS classes from the mockup's own `css/*.css` into
   `idikai-refresh.css` (check for name collisions with existing classes
   first — grep before adding). Apply the button-background fix proactively
   for anything used on a `<button>`.
3. Rebuild the **real, JS-driven page** to match the mockup's markup/classes
   — but preserve every existing element `id` the page's own JS references
   (cross-check with a script — see Verification below) and preserve all
   real functionality. Where the mockup shows something the real app can't
   literally reproduce (e.g. a fictitious page/link, or a data shape that
   was never persisted), find the *real* equivalent rather than silently
   dropping the element — dropping/simplifying mockup elements unilaterally
   has caused rework before (see grammar-theme.html history in git log:
   `1e20f0a` was an intentionally-reduced first pass that Mei explicitly
   rejected; `19ace60` rebuilt it to match the mockup fully, including a
   pill-row note list, a real Mistakes-folder side card, and a tag-filter
   row). **Default to matching the mockup exactly and asking only if something
   is genuinely impossible, not scoping down pre-emptively.**
4. If a mockup shows a different *interaction flow* (not just visual style —
   e.g. "one question at a time with Back/Skip/Next and a dot-row" replacing
   an old "all N questions on one scrolling page" layout), that's a real
   flow change to implement, not just CSS. See
   `js/japanese-conjugation-test-app.js` (commit `3aaefc9`) for a worked
   example: setup/answering/marked as three distinct screens, `currentIndex`
   navigation, grading still deferred to the end (matches the setup screen's
   own "answer everything first" copy).
5. When a page has rich, already-hardened interactive behavior that a
   *static* mockup can't fully depict (the mockups' own READMEs say as much:
   "interactive states are shown in place rather than wired up") — e.g.
   japanese-sentence-test.html's character-level click-to-lookup, drag-select
   phrase lookup, mistake-flagging panel with furigana auto-prefill, and
   conjugation-error retest quiz — keep the deeper real functionality
   intact and just restyle its visual chrome to match the mockup's language,
   rather than replacing it with the mockup's simplified static version.
   That's different from unilaterally *dropping* something the mockup shows
   (not allowed, see point 3) — it's *keeping something the mockup doesn't
   show at all*, which is fine as long as the visible parts match.

## Verification checklist (run before every commit)

```bash
node --check js/<file>.js                       # every touched JS file
python3 -c "<brace-balance script>"              # css files
python3 -c "<tag-balance + id-uniqueness script>" # html files
python3 -c "<cross-check getElementById ids exist in the HTML>"
```
(Exact scripts have been used throughout this project's history — regex-scan
`<tag>`/`</tag>` pairs for balance, regex-scan `id="..."` for duplicates,
regex-scan `getElementById("...")` in JS vs `id="..."` in HTML for orphaned
references.) Then commit with a message explaining *why*, not just *what* —
this file and `git log` are the project's shared memory across sessions.

## Grammar: sentence structures and Unknown grammar

- `grammar-structures.html` + `js/structures-app.js`: one page, screens chosen by the
  address (list, `id=`, `new=1`, `edit=`, `unknown=1`, `test=all|<id>`). Styles: the
  "Grammar:" block at the end of `idikai-refresh.css` (`.gbox`, `.gpat`, `.gb`...).
- `js/structures-data.js` (`Structures`) is the only way to read or save them. The built-in
  acabar example is static there, so everyone has it; what a person adds to it is private,
  in `grammar.builtins`. Their own are grammar notes with `patterns` in the "Sentence
  structures" section (`kind: "structures"`); older notes are read as they are.
  `...Es` fields are the Spanish shown in immersion mode.
- `js/save-to-grammar.js` is the "Save to Grammar" box used by Reading, Writing and Unknown
  grammar (`grammar.unknown`). AI routes and prompts: `server/structures.js`.
- Not designed yet, ask Mei first: Tenses, Prepositions, Object pronouns, and how
  self-made sections should look.

## Spanish verb dictionary

- `server/verbs/es.json` (served per verb by `GET /api/verbs`) and
  `js/spanish-common-verbs.js` (the everyday verbs) are GENERATED by
  `scripts/build-spanish-verbs.js <download folder>` -- never hand-edit.
  Common verbs and their English meanings are listed inside that script.
- A verb is kept only if a second check agrees; unknown verbs are left out of
  tests, never guessed. After any change run `node scripts/check-spanish-verbs.js`.
- The original hand-picked verbs still use the rules in `spanish-conjugator.js`;
  form detection while adding vocab uses only those.
- `js/verb-recognition.js` (loaded after storage.js on every page) records a
  saved word's infinitive: `Storage.addWordIfNotDuplicate` calls it, and older
  words are checked on page load. It asks when unsure; `word.verbCheck` is
  "yes" / "no" / "none", unset = still to check. Rules are in `decide()`;
  check them with `node scripts/check-verb-recognition.js`. New save paths
  must go through `addWordIfNotDuplicate`.
- `js/spanish-verb-picker.js` is the "which verbs?" section on both Spanish
  tests (common / saved themes / both, regular / irregular, single verbs).
  French and Japanese tests don't use it.

## Writing books, Storage Locker files, notebook dates

- `js/writing-books.js` (writing.html): "Make a book" copies ticked entries into
  `writing.books` (originals untouched); "Show collections" shows them as journals.
- `storage-locker.html` documents are real uploads (`fileKey`; needs R2 env
  vars). The Class Notebook textbook panel lists the ones ending `.pdf`.
- Class Notebook pages have no date until the learner picks one.
- Class Notebook extras live in `js/class-notebook-extras.js`: margin notes
  (`page.marginNotes [{line,text}]`, 4 chars), bookmarks (`page.bookmark`),
  Pages panel (go to / search / contents), checklists (`.nb-check`), vocab
  tables (`.nb-table`, rows exactly one line tall), highlight colours, picture
  resize, notebook zoom (`--z`, scales lines + margin + text) and printing.
  Textbook: "Fix page" saves `pageOffset` on the Locker item (PDF page +
  offset = printed page; links still store the PDF page), a draggable divider
  (`idikai.textbookPanelRatio`), and zoom inside the panel only.
- **Nothing on a notebook line may be taller than `--lh`**, or all later writing
  slips off the rules (inline = `line-height: 0`, icons = negative margins).
- Toolbar: `#notebook-more-tools` is the fold-away second row (`idikai.classNotebookMoreTools`).
- `js/notebook-links.js`: the in-page link icon (writing links look like a book)
  and the "Notebook" button on `writing-entry.html`, which adds a link to a
  chosen or new page; `class-notebook.html?page=<id>` opens a page.
  `Storage.createLinkTarget` makes the empty item for "+ New ..." links.
- `Storage.refreshFromServer` refetches when a browser tab is shown again, so two
  open tabs don't overwrite each other ("idikai:refreshed" event).
- `.app-tab-strip` must not scroll or clip: only `.app-tab-strip-tabs` does,
  otherwise the "+" picker disappears.

## Quick add and words to practise (first steps of a phone widget)

- `quick-add.html` + `js/quick-add.js`: one word at a time, made for a phone (it
  can be put on the iPhone Home Screen from Safari). Saves through
  `POST /api/quick-add`, by default into a theme called "On the go".
- **Stale pages:** every page loads all data once and saves whole lists back, so
  an old open page would erase a quick add. `/api/data` therefore sends
  `X-Loaded-At`, storage.js returns it as `loadedAt` with each save, and
  `db.setUserDataFromPage` puts back quick adds that page can't have seen (table
  `quick_adds`). Anything else that adds items outside Storage must use
  `appendQuickItem` in `server/db.js`.
- `Srs.pickPractice` (js/srs.js, also loadable from Node) picks missed and nearly
  learnt words from the vocab test's results.
- **Phone key** (`account.html`, table `phone_keys`, hash only, one per person):
  sent as `Authorization: Bearer ...`, accepted ONLY by `/api/phone/` (`GET themes`,
  `GET words`, `POST add {spanish, english?, theme?}`; see `handlePhoneRoute`).
  Never let it open anything else. A password reset turns it off.
- No English given = `vocab.lookupLater`: the bell counts these
  (`renderTopbarNews` in topbar.js) and `new-words.html` looks them up and saves.
- `Srs.pickForPhone` = words to practise plus untested new ones.
- `phone/idikai-widget.js`: script Mei pastes into the free app Scriptable. One
  script does both: Lock Screen shows a word, Home Screen opens an "Add a word" box
  (iOS allows no typing inside a widget). The key lives in the iPhone Keychain,
  never in this file.

## Tabs, the V box and test screens

- `js/app-tabs.js`: tabs work like Safari's. Following a link stays in the tab; only "+"
  and right-click > Duplicate make one. A tab is `{id, language, stack, pos}`; `a.back-link`
  steps back through `stack` (and says "← Back"), or uses its own address when nothing came
  before. Every page with the strip must call `initAppTabs` (null = own address and title);
  never pass another page's address, or Back skips a step. The browser's own back arrow
  can't follow one tab; it switches tab to match.
- `js/vocab-box.js`: the "V" in the banner, started by `initTopbar`, on every page with the
  banner (needs `translate.js`). Two boxes, Spanish and English: with one filled it offers
  a look-up, with both it saves. It alone uses the lighter burgundy. Fires `idikai:word-added`.
- `js/test-run.js` (`TestRun.ask` / `TestRun.results`): every test answers everything first
  and shows all the answers at the end (Mei's rule: no answer is shown mid-test). Use it for
  any new test. Work marks out from the state BEFORE the test, since a mark can be changed.
  Typed vocab answers: `TestRun.matches`, checked by `node scripts/check-test-run.js`.

## Accounts for friends

- Sign-up is by single-use invite code only (`signup.html`, `/api/signup`;
  codes made on `admin.html`, table `invite_codes`). Forgotten passwords: the
  admin makes a one-time reset code (`password_resets`, stored hashed, 7 days)
  used on `reset-password.html`. `account.html` changes a password.
- Everyone's AI calls still use the owner's key. `ai_usage` counts credits per person per
  month (look-up 1, larger-model routes 10: add new ones to `AI_BIG_ROUTES`). Everyone but
  the admin stops at `AI_MONTHLY_CREDITS` (Render setting, 2000 if unset). Pages call AI
  through `aiFetch` (storage.js), which shows the "used up" notice. A per-person key is
  planned later.
- Wrong passwords and codes: 10 tries per 15 minutes, per connection and per email.
- `handleRequest` in server.js is wrapped so an error in one request can't stop the site.
- Saves that fail are retried while the page is open and shown with `showSiteNotice`
  (storage.js; use it for any other site-wide notice). Each save says whose page it is
  (`account`), and the server refuses one from another account.

## File-naming conventions worth knowing

- Per-language triplets: `spanish-*`/`japanese-*`/`french-*` (e.g.
  `*-tenses.html`, `*-sentence-test.html`, `*-conjugation-test.html`) — when
  changing one, check whether the other two languages need the same change
  (ask, don't assume — Japanese conjugation works structurally differently
  from Spanish/French, see `js/japanese-conjugation-test-app.js`'s own header
  comment).
- `js/storage.js` is the single localStorage-shaped (but actually
  server-synced) data layer — all reads/writes go through `Storage.*`.
- `js/immersion.js` holds the UI-chrome translation dictionary
  (`data-immersion-key` attributes + `IMMERSION_STRINGS`), es/ja/fr per key.
  Not every existing key has translations for every page yet — this is a
  known, pre-existing gap, not something to silently "fix" as a side effect
  of an unrelated task unless asked.
- `js/immersion-phrases.js` (loaded right after immersion.js on every page) is the
  safety net for Spanish immersion: it matches the app's own English wording
  (text, placeholders, tooltips, alert/confirm/prompt) and swaps in Spanish, so
  text without a `data-immersion-key`, or with a key missing from the dictionary,
  is still translated. **New UI text: add a key, or one "English => Spanish" line
  there.** The learner's own words must never match: see OWN_CONTENT / OWN_NAMES
  (one-word phrases only count on buttons, labels and headings). Pages without
  the banner use `<div id="immersion-slot">` for the switch.
- Never put an element a script needs (e.g. a count `<span id>`) inside a
  `data-immersion-key` element: translating it replaces everything inside.
- Shared chrome markup (topbar, app-tab-strip, hub-todo panel) is duplicated
  literally into every page's `<body>` rather than templated — when adding a
  new page, copy it from an existing similar page rather than writing fresh.

## Current state / in-progress work

As of the most recent session, done and committed:
- **Conjugation test** (`japanese-conjugation-test.html`, `3aaefc9`).
- **Sentence test** (`japanese-sentence-test.html` + `js/japanese-sentence-
  test-app.js`, `a22cc17`) — matches the test-mockup screens (sentence-
  test-setup/-loading/-answering/-marking.html): pill/source-row setup;
  one-sentence-at-a-time answering reusing the *same* per-card DOM (just
  toggling `hidden`) rather than re-rendering, so the flagged-word/drag-
  select state is never at risk; marking restyled into `.score-panel`/
  `.mark-card` reusing the same `userAnswerEl`/`correctAnswerEl`/`tickBtn`/
  `crossBtn` refs; `#lookup-panel`/`#mistake-panel`/`#vocab-drawer` kept as
  floating panels (now `position:fixed` centered near the bottom, restyled
  to `.lookup-strip`/`.theme-chip`) rather than moved inline. Neither test
  has been extended to Spanish/French yet — Mei asked specifically for "the
  japanese grammar tests," ask before doing the other two languages.
- **Writing entry list** (`writing.html` + the list-page half of
  `js/writing-app.js`, `3583fd1`) — matches a Claude Design canvas export
  (`newwriting.html`, the new single-file "Bundled Page" format, see above).
  This page is shared across all three languages (no per-language triplet),
  so one rebuild covers Spanish/Japanese/French together. New per-card
  info (date pill, snippet, bracketed-word count, CHECKED/DRAFT status) is
  derived from existing entry fields, not new storage — see that function's
  comments for exactly how "CHECKED" is defined. **`writing-entry.html`
  (the actual editor) still has no mockup/visual rebuild** — but see below,
  it did get a non-visual fix pass this session.
- **Writing entry immersion + color fixes** (`js/immersion.js`,
  `js/writing-app.js`, `css/idikai-refresh.css`, `cd80859`) — NOT a mockup
  rebuild, a direct fix pass from Mei's feedback on the real running page
  (screenshots of `writing-entry.html`). Three things:
  1. Immersion coverage: `js/immersion.js`'s translation engine used to
     only handle *static* text (`data-immersion-key` + a MutationObserver
     for freshly-created nodes). Extended it with `data-immersion-vars`
     (JSON, for `{token}` substitution) + `retranslateImmersionElement(el)`
     (for text a page rebuilds on an *existing* node — a word count, an
     autosave status — where the observer never fires) + a `t(key,
     fallbackEnglish, vars)` helper (for one-off `alert()`/`confirm()`/
     `prompt()` strings). ~30 new `IMMERSION_STRINGS` keys added, covering
     writing-entry's page heading, Helper Notebook empty-state/badges,
     word counts, autosave status, and every Vocab-check/Grammar-check
     alert. `writing-app.js` got a `displayLanguageName(langCode)` helper
     so language-name-in-a-sentence strings ("New ___ entry") use the
     learner's own language name, not the English one. **This pattern
     (vars + retranslateImmersionElement + t()) is now the template for
     closing the same "known gap" on any other page** — grep a page's JS
     for `.textContent = "` / `alert(`/`confirm(`/`prompt(` with English
     text and no `data-immersion-key` nearby to find candidates.
  2. Helper Notebook vocab-list word info (English word / resolved target
     word / furigana) was inheriting style.css's old dark-theme color
     (`#C0BFB2`, meant for light-on-dark) — read as washed-out gray on the
     new light card. Recolored to `.corrected-word`'s red (`#B3261E`) so a
     word here and its match in the entry text read as the same thing.
     Add to Vocab/+Note/Delete deliberately left alone.
  3. "Reference while you write" panel (`#entry-reading-panel`/
     `#entry-tab-strip`/`#entry-tab-content`) was still the legacy dark tab
     strip (`#221712`) + maroon content box (`#5F0D0E`) — recolored to the
     same paper/ink look as the entry's own text box
     (`.writing-view-text-box`), heading in `var(--red)`. Same ids are used
     by `speaking-entry.html`'s "Read while you speak" panel, so that page
     picked up the same fix for free without being touched directly.

- **"How to use" help modals** (`css/idikai-refresh.css`, `js/howto.js`
  (new), `js/immersion.js`, `personal-hub.html`, `writing.html`,
  `grammar.html`, `vocab.html`, `reading.html`, `f462000`) — a small red
  pill button (`.howto-btn`) next to each of these five pages' `<h1>`,
  labelled "How to use". Clicking it opens a centered, in-front-of-page
  modal (`.howto-overlay` / `.howto-modal` — beige card, thick red
  border, black text; no navigation) with Mei's own explanation of that
  section. `js/howto.js` is a small generic controller (matches any
  `data-howto-trigger="<overlay-id>"` button to its overlay, closes on
  ×/backdrop/Escape) — reuse it for any future page that wants the same
  pattern rather than writing new JS. All button/title/body text has
  `data-immersion-key`s with real es/ja/fr translations already added.

- **Class Notebook rebuild** (`class-notebook.html`, `js/class-notebook-app.js`,
  new `js/class-notebook-textbook.js`, `css/idikai-refresh.css`, `js/storage.js`,
  `server/server.js`) — ported from a Claude Design canvas (not yet committed).
  Tight ruled lines (line height = 1.5 x font size, set via `--fs`/`--lh` on
  `#notebook-book`; every block inside a page must be a whole number of `--lh`
  tall or text gets cut by a rule), red margin, Word-style text size,
  undo/redo, pictures (uploaded through `/api/storage-locker-upload`, which now
  also accepts images; the page stores only a link). **Textbook panel**: opens a
  Locker PDF (items with a `.pdf` `fileKey`) beside the notes via pdf.js (CDN),
  streamed same-origin from the new `/api/storage-locker-file-data` route (the
  normal download route redirects to R2, which pdf.js can't read cross-origin).
  While the panel is open the book shows ONE page at a time. A notebook page can
  be tied to a textbook page (`bookLink: {itemId, page}` via
  `Storage.updateClassNotebookPageMeta`), shown as a "Book p. N" tag. New UI
  strings have no `data-immersion-key` yet (known gap). Not yet tested in a
  browser against the real server.

Backlog: a growing stack of local commits not yet pushed (`git log
--oneline` vs `git log origin/main..HEAD` if a remote is configured) — always
remind Mei to `git push` from her own Terminal, then check the Render deploy.
As of this session: 8 local commits ahead of `origin/main`.
