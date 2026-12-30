# Small fixes, 30 December 2026: design and plan

Approved by Mei in chat ("Build all three"). Why: less stopping and less clutter while studying.

## What was agreed
1. **Tests give every answer at the end.** One question at a time with Back, Skip and Next; nothing is
   marked until Finish; then a score and each question with your answer beside the right one. Applies to
   the vocab test (answers are now typed), verb tests (10, 20 or 30 questions; Spanish and French),
   sentence structure tests, "retest your mistakes" and the practice boxes in Grammar (short rounds).
   "Mine was right too" corrects a mark.
2. **V button** in the top bar of every page that has one: a small box to look up and save a word. It can be
   dragged, and stays open in the same place across pages until closed.
3. **Tabs like Safari.** Following links stays in one tab; only "+" and Duplicate make one. Right-click:
   Duplicate, Close. Each tab remembers its own pages; "← Back" steps back through them.
   Limit: the browser's own back arrow walks through everything in order, switching tab to match.

## Approaches considered
- Tests: patch each test separately, or one shared question-and-results screen. Shared: same behaviour everywhere.
- Tabs: keep tabs keyed by address, or give each an id and its own list of pages. The second is needed for
  Duplicate (two tabs on one page) and Back.

## Plan
1. `js/app-tabs.js`: tabs are `{id, language, stack, pos}` in sessionStorage.
2. `js/vocab-box.js`: started by `initTopbar`.
3. `js/test-run.js` (`TestRun.ask`, `TestRun.results`), used by every test above.
4. Spanish immersion lines, `CLAUDE.md`, checks, then a run through in the browser on a throwaway database.

## Easy to get wrong
- Autosave runs while leaving a page: it must not rename the tab being opened.
- A page that was deleted redirects: Back must not loop.
- Changing a mark must not count a word twice in spaced repetition.
- Leaving a question blank is wrong, not an error; marking offline must not lose answers.
