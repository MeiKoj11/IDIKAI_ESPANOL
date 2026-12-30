/*
  topbar.js
  ---------
  A small global bar that sits above every page's own header: a hamburger
  button on the left, the current language centered, and a notifications
  button on the right. The hamburger opens a "Change language" menu —
  picking a language always takes you to that language's home page.
  That's deliberately the ONE predictable target for every page (rather
  than trying to guess a "same page, other language" equivalent, which
  doesn't exist for a lot of pages — you're looking at one specific
  theme, or one specific passage, or one specific Speaking entry, none of
  which have an obvious Japanese/Spanish twin).

  The bell shows how many words were sent from the phone to look up later,
  and leads to new-words.html (see renderTopbarNews).

  Each page calls initTopbar(lang) once it has resolved its own language
  context, however that page normally does it (?lang=, activeTheme.language,
  currentPassage.language, etc.) — lang is "es", "ja", or null if the page
  genuinely has no language context yet (e.g. an unfiltered Vocab Bank
  list reached without ?lang=). A harmless no-op on any page that doesn't
  include the #app-topbar markup at all.
*/

const TOPBAR_LANGUAGE_NAMES = { es: "Spanish", ja: "Japanese", fr: "French" };

// Wires a trigger button + its dropdown menu: click toggles it, click
// anywhere outside closes it, and opening one closes any other menu
// registered through this same helper (so the language menu and the
// notifications menu can't both be open at once).
const TOPBAR_OPEN_MENUS = [];

function wireTopbarMenu(trigger, menu) {
  if (!trigger || !menu) return;
  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const shouldOpen = menu.hidden;
    TOPBAR_OPEN_MENUS.forEach((m) => {
      m.hidden = true;
    });
    menu.hidden = !shouldOpen;
  });
  document.addEventListener("click", (e) => {
    if (!menu.hidden && e.target !== trigger && !menu.contains(e.target)) {
      menu.hidden = true;
    }
  });
  TOPBAR_OPEN_MENUS.push(menu);
}

function initTopbar(lang) {
  const bar = document.getElementById("app-topbar");
  if (!bar) return; // this page doesn't have the topbar markup

  // The language name leads to that language's home page. Pages hold it as a
  // plain span; it becomes a link here so all of them get it.
  let label = document.getElementById("topbar-lang-label");
  if (label && lang) {
    const link = document.createElement("a");
    link.id = label.id;
    link.className = label.className;
    const root = document.getElementById("topbar-home").getAttribute("href").replace("welcome.html", "");
    link.href = `${root}language-home.html?lang=${lang}`;
    label.replaceWith(link);
    label = link;
  }
  if (label) label.textContent = lang ? TOPBAR_LANGUAGE_NAMES[lang] : "";
  if (lang) bar.classList.add(`lang-${lang}`);

  // Every page resolves and passes its own language here — hub/list
  // pages included — before app-tabs.js ever renders the tab strip, so
  // this is the one place that can reliably tell the strip which
  // language's tabs to show right now, regardless of how the user
  // actually got to this page (topbar menu, a hub tile, a bookmark,
  // clicking an existing tab, etc).
  if (lang && typeof setActiveAppTabLanguage === "function") setActiveAppTabLanguage(lang);

  // Always the title/cover page — the one predictable "take me all the
  // way back" target, same as clicking a logo would on any other site.
  const homeLink = document.getElementById("topbar-home");
  if (homeLink) homeLink.href = "welcome.html";

  wireTopbarMenu(document.getElementById("topbar-hamburger"), document.getElementById("topbar-menu"));
  wireTopbarMenu(document.getElementById("topbar-notifications"), document.getElementById("topbar-notifications-menu"));

  document.querySelectorAll(".topbar-lang-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.location.href = `language-home.html?lang=${btn.dataset.lang}`;
    });
  });

  renderTopbarNews();
  addTopbarBackupOption(document.getElementById("topbar-menu"));
  addTopbarLogoutOption(document.getElementById("topbar-menu"));
  if (typeof initVocabBox === "function") initVocabBox(lang);

  if (typeof initImmersion === "function") initImmersion(lang);
}

// Words waiting to be looked up: a count on the bell and a link in its
// menu. Called again by new-words.html as the list gets shorter.
function renderTopbarNews() {
  const bell = document.getElementById("topbar-notifications");
  const menu = document.getElementById("topbar-notifications-menu");
  if (!bell || !menu || typeof Storage === "undefined" || !Storage.getLookupLater) return;
  const count = Storage.getLookupLater().length;
  bell.querySelectorAll(".topbar-news-count").forEach((node) => node.remove());
  menu.querySelectorAll(".topbar-news-link").forEach((node) => node.remove());
  menu.querySelector(".topbar-notifications-empty").hidden = count > 0;
  bell.setAttribute("aria-label", count ? "Notifications: you have new words" : "Notifications");
  if (!count) return;
  const badge = document.createElement("span");
  badge.className = "topbar-news-count";
  badge.textContent = count;
  bell.appendChild(badge);
  const link = document.createElement("a");
  link.className = "topbar-lang-option topbar-news-link";
  link.href = "new-words.html";
  link.textContent = count === 1 ? "You have 1 new word" : `You have ${count} new words`;
  menu.appendChild(link);
}

// A one-click "download everything this account has saved" button,
// reachable from every page for the same reason addTopbarLogoutOption
// is — added here at runtime so all 18+ pages get it without another
// find-and-replace sweep. Exists as an always-available safety net
// independent of the server's own automatic backups: an off-server
// copy you can grab any time, in your own Downloads folder.
function addTopbarBackupOption(menu) {
  if (!menu || menu.querySelector(".topbar-backup-option") || typeof Storage === "undefined") return;

  const btn = document.createElement("a");
  btn.className = "topbar-lang-option topbar-backup-option";
  btn.textContent = "Download my data";
  btn.dataset.immersionKey = "downloadMyDataOption";
  btn.href = "/api/export";
  // A real download, not a navigation — the server's Content-Disposition
  // header on /api/export already forces "download" behavior, but this
  // keeps this tab from otherwise navigating away if that ever changes.
  btn.download = "";
  menu.appendChild(btn);
}

// Appended at runtime rather than baked into every page's own HTML —
// accounts came along well after the topbar markup was copy-pasted
// across 17+ pages, so adding it here means every one of those pages
// gets it for free instead of needing another find-and-replace sweep.
function addTopbarLogoutOption(menu) {
  if (!menu || menu.querySelector(".topbar-logout-option") || typeof Storage === "undefined" || !Storage.logout) return;

  const divider = document.createElement("hr");
  divider.className = "topbar-menu-divider";
  menu.appendChild(divider);

  const logoutBtn = document.createElement("button");
  logoutBtn.type = "button";
  logoutBtn.className = "topbar-lang-option topbar-logout-option";
  logoutBtn.textContent = "Log out";
  logoutBtn.dataset.immersionKey = "logOut";
  logoutBtn.addEventListener("click", () => Storage.logout());

  const accountLink = document.createElement("a");
  accountLink.className = "topbar-lang-option";
  accountLink.href = "account.html";
  accountLink.textContent = "Your account";
  menu.appendChild(accountLink);
  menu.appendChild(logoutBtn);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { initTopbar };
} else {
  window.initTopbar = initTopbar;
}
