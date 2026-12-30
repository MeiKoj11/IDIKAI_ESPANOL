/*
  db.js
  -----
  Tiny persistence layer for accounts + cross-device sync, built on
  Node's own built-in `node:sqlite` module (Node 22.5+) — no npm
  dependency, no native compile step, nothing extra to install locally
  or on Render.

  Three tables:
    users      - one row per account (email + password hash/salt)
    sessions   - one row per logged-in session token (cookie value)
    user_data  - one row per (user, storage key) pair — this is the
                 server-side mirror of what used to be a browser's
                 localStorage. Each row's `value` is a JSON string,
                 exactly the same shape storage.js used to hand to
                 localStorage.setItem, just persisted server-side and
                 scoped to whichever account is logged in instead of
                 whichever browser happens to be open.

  DB_PATH picks where the .sqlite file lives:
    - Locally, defaults to server/data.db (gitignored).
    - On Render, set DB_PATH to a path on the attached persistent disk
      (e.g. /var/data/app.db) so the data survives redeploys — without
      that, Render's filesystem resets on every deploy and every
      account/entry would vanish.
*/

const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "data.db");
const db = new DatabaseSync(DB_PATH);

// ---- Backups ----
// A second line of defense on top of the persistent disk itself: a
// full, consistent snapshot of the whole database, taken periodically
// and on every boot, kept in a backups/ folder right next to the live
// .db file (so it's on the same persistent disk and survives redeploys
// too). This exists specifically so a bug, a bad deploy, or a mistake
// can never be the ONLY copy of anyone's data — there's always a
// recent point to restore from.
const BACKUP_DIR = path.join(path.dirname(DB_PATH), "backups");
// Deliberately generous — these are small text-only databases (a few
// MB at most), so keeping a long history costs almost nothing, and
// "nothing important ever gets deleted" is the whole point of this
// feature. Only prunes once there are MORE than this many, and only
// the oldest beyond that count.
const MAX_BACKUPS_TO_KEEP = 500;

function backupFileName(date) {
  const pad = (n, len) => String(n).padStart(len || 2, "0");
  const y = date.getFullYear();
  const mo = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const s = pad(date.getSeconds());
  return `app-${y}${mo}${d}-${h}${mi}${s}.db`;
}

// Uses SQLite's own VACUUM INTO rather than copying the file with fs —
// VACUUM INTO produces a single, consistent, valid database file even
// while the live one is open and in use, which a plain file copy can't
// safely guarantee.
function backupDatabase() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const dest = path.join(BACKUP_DIR, backupFileName(new Date()));
    // The filename is generated entirely by this function (not from any
    // user input), so it's safe to inline directly into the SQL string —
    // node:sqlite doesn't support bound parameters inside VACUUM INTO.
    const escaped = dest.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    pruneOldBackups();
    return dest;
  } catch (e) {
    console.error("Database backup failed:", e);
    return null;
  }
}

function listBackups() {
  try {
    return fs
      .readdirSync(BACKUP_DIR)
      .filter((name) => /^app-\d{8}-\d{6}\.db$/.test(name))
      .map((name) => {
        const full = path.join(BACKUP_DIR, name);
        const stat = fs.statSync(full);
        return { name, size: stat.size, createdAt: stat.mtime.toISOString() };
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)); // newest first
  } catch (e) {
    return [];
  }
}

// Only ever deletes the OLDEST backups, and only once there are more
// than MAX_BACKUPS_TO_KEEP — never touches anything recent.
function pruneOldBackups() {
  const backups = listBackups(); // newest first
  if (backups.length <= MAX_BACKUPS_TO_KEEP) return;
  backups.slice(MAX_BACKUPS_TO_KEEP).forEach((b) => {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, b.name));
    } catch (e) {
      // Non-fatal — worst case a few extra old backups stick around.
    }
  });
}

function getBackupPath(name) {
  // Whitelist the exact filename shape backupFileName() produces —
  // blocks any path-traversal attempt via a crafted "name".
  if (!/^app-\d{8}-\d{6}\.db$/.test(name)) return null;
  const full = path.join(BACKUP_DIR, name);
  return fs.existsSync(full) ? full : null;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    used_by INTEGER,
    used_at TEXT
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    code_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  );

  CREATE TABLE IF NOT EXISTS ai_usage (
    user_id INTEGER NOT NULL,
    month TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, month)
  );

  CREATE TABLE IF NOT EXISTS phone_keys (
    user_id INTEGER PRIMARY KEY,
    key_hash TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT
  );

  CREATE TABLE IF NOT EXISTS quick_adds (
    user_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    item_id TEXT NOT NULL,
    item TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, key, item_id)
  );

  CREATE TABLE IF NOT EXISTS user_data (
    user_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, key)
  );
`);

const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// ---- Passwords ----
// scrypt (Node built-in, no bcrypt dependency) with a random per-user
// salt. 64-byte derived key, constant-time compare on verification.

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}

function verifyPassword(password, salt, expectedHash) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ---- Users ----

function createUser(email, password, isAdmin) {
  const normalizedEmail = email.trim().toLowerCase();
  const { hash, salt } = hashPassword(password);
  const stmt = db.prepare(
    "INSERT INTO users (email, password_hash, password_salt, is_admin, created_at) VALUES (?, ?, ?, ?, ?)"
  );
  const info = stmt.run(normalizedEmail, hash, salt, isAdmin ? 1 : 0, new Date().toISOString());
  return findUserById(Number(info.lastInsertRowid));
}

function findUserByEmail(email) {
  const normalizedEmail = email.trim().toLowerCase();
  return db.prepare("SELECT * FROM users WHERE email = ?").get(normalizedEmail) || null;
}

function findUserById(id) {
  return db.prepare("SELECT * FROM users WHERE id = ?").get(id) || null;
}

function anyUsersExist() {
  const row = db.prepare("SELECT COUNT(*) AS count FROM users").get();
  return row.count > 0;
}

function listUsers() {
  return db.prepare("SELECT id, email, is_admin, created_at FROM users ORDER BY created_at ASC").all();
}

function setPassword(userId, password) {
  const { hash, salt } = hashPassword(password);
  db.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").run(hash, salt, userId);
}

// ---- Invite codes (single use, one per person) ----
// Easy to read out loud: no 0/O or 1/I/L.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function randomCode() {
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

// What the person typed, in the stored shape ("abcd efgh" -> "ABCD-EFGH").
function normalizeCode(raw) {
  const clean = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return clean.length === 8 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

function createInviteCode(note) {
  const code = randomCode();
  db.prepare("INSERT INTO invite_codes (code, note, created_at) VALUES (?, ?, ?)").run(
    code,
    String(note || "").slice(0, 80),
    new Date().toISOString()
  );
  return code;
}

function listInviteCodes() {
  return db
    .prepare(
      `SELECT c.code, c.note, c.created_at, c.used_at, u.email AS used_by_email
       FROM invite_codes c LEFT JOIN users u ON u.id = c.used_by ORDER BY c.created_at DESC`
    )
    .all();
}

function deleteInviteCode(code) {
  db.prepare("DELETE FROM invite_codes WHERE code = ? AND used_by IS NULL").run(normalizeCode(code));
}

// Creates the account and uses up the code in one go. Returns the user,
// or an { error } the sign-up page can show.
function signUpWithCode(rawCode, email, password) {
  const code = normalizeCode(rawCode);
  const row = db.prepare("SELECT * FROM invite_codes WHERE code = ?").get(code);
  if (!row) return { error: "That invite code isn't right. Check it and try again." };
  if (row.used_by) return { error: "That invite code has already been used." };
  if (findUserByEmail(email)) return { error: "That email already has an account. Try logging in." };
  db.exec("BEGIN");
  try {
    const user = createUser(email, password, false);
    const result = db
      .prepare("UPDATE invite_codes SET used_by = ?, used_at = ? WHERE code = ? AND used_by IS NULL")
      .run(user.id, new Date().toISOString(), code);
    if (Number(result.changes) !== 1) throw new Error("code already used");
    db.exec("COMMIT");
    return { user };
  } catch (e) {
    db.exec("ROLLBACK");
    return { error: "That invite code has already been used." };
  }
}

// ---- Password resets ----
// The admin makes a one-time code and passes it on; only its hash is kept.
const RESET_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const hashCode = (code) => crypto.createHash("sha256").update(normalizeCode(code)).digest("hex");

function createPasswordReset(userId) {
  const code = randomCode();
  const now = Date.now();
  db.prepare("INSERT INTO password_resets (code_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    hashCode(code),
    userId,
    new Date(now).toISOString(),
    new Date(now + RESET_LIFETIME_MS).toISOString()
  );
  return code;
}

function usePasswordReset(email, rawCode, newPassword) {
  const user = findUserByEmail(email);
  const row = db.prepare("SELECT * FROM password_resets WHERE code_hash = ?").get(hashCode(rawCode));
  if (!user || !row || row.user_id !== user.id || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    return { error: "That email and reset code don't match, or the code has expired." };
  }
  setPassword(user.id, newPassword);
  db.prepare("UPDATE password_resets SET used_at = ? WHERE code_hash = ?").run(new Date().toISOString(), row.code_hash);
  // Anyone still logged in with the old password is logged out.
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
  deletePhoneKey(user.id);
  return { user };
}

// ---- AI use, counted per person per month ----

function aiUsedThisMonth(userId) {
  const row = db.prepare("SELECT count FROM ai_usage WHERE user_id = ? AND month = ?").get(userId, new Date().toISOString().slice(0, 7));
  return row ? row.count : 0;
}

function recordAiUse(userId, credits) {
  const month = new Date().toISOString().slice(0, 7);
  db.prepare(
    `INSERT INTO ai_usage (user_id, month, count) VALUES (?, ?, ?)
     ON CONFLICT(user_id, month) DO UPDATE SET count = count + excluded.count`
  ).run(userId, month, credits);
}

function aiUsageForMonth(month) {
  const rows = db.prepare("SELECT user_id, count FROM ai_usage WHERE month = ?").all(month);
  const byUser = {};
  rows.forEach((r) => (byUser[r.user_id] = r.count));
  return byUser;
}

// ---- Sessions ----

function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_LIFETIME_MS);
  db.prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    token,
    userId,
    now.toISOString(),
    expires.toISOString()
  );
  return { token, expiresAt: expires };
}

// Returns the logged-in user (or null), and quietly deletes the
// session row if it's expired rather than leaving it to rot.
function findUserBySessionToken(token) {
  if (!token) return null;
  const session = db.prepare("SELECT * FROM sessions WHERE token = ?").get(token);
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return findUserById(session.user_id);
}

function deleteSession(token) {
  db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

// ---- Per-user data (the localStorage mirror) ----

function getAllUserData(userId) {
  const rows = db.prepare("SELECT key, value FROM user_data WHERE user_id = ?").all(userId);
  const result = {};
  rows.forEach((row) => {
    try {
      result[row.key] = JSON.parse(row.value);
    } catch (e) {
      // Corrupt row shouldn't take down the whole sync payload.
      console.warn(`Could not parse stored value for user ${userId}, key "${row.key}" — skipping.`);
    }
  });
  return result;
}

function setUserData(userId, key, value) {
  const json = JSON.stringify(value);
  db.prepare(
    `INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(userId, key, json, new Date().toISOString());
}

// Bulk import used by the one-time "bring my old browser data into my
// new account" migration flow. overwrite=false (the default) only
// fills in keys the account doesn't already have a value for, so
// re-running the migration page by accident can't clobber anything
// written since.
function importUserData(userId, blob, overwrite) {
  const existingKeys = new Set(Object.keys(getAllUserData(userId)));
  let imported = 0;
  let skipped = 0;
  Object.keys(blob || {}).forEach((key) => {
    if (!overwrite && existingKeys.has(key)) {
      skipped++;
      return;
    }
    setUserData(userId, key, blob[key]);
    imported++;
  });
  return { imported, skipped };
}

// ---- Quick add (one word at a time, straight into the saved list) ----
// Pages load everything once and later save whole lists back, so a page
// opened before a quick add would erase it with its next save. Quick adds
// are therefore also noted here, and setUserDataFromPage() puts back any
// the page can't have known about. Notes are dropped after 60 days.
const QUICK_THEME_NAME = "On the go";
const QUICK_KEEP_MS = 60 * 24 * 60 * 60 * 1000;

function readUserList(userId, key) {
  const row = db.prepare("SELECT value FROM user_data WHERE user_id = ? AND key = ?").get(userId, key);
  const list = row ? JSON.parse(row.value) : [];
  // Never build on something unreadable: that would overwrite it.
  if (!Array.isArray(list)) throw new Error("Couldn't read your saved words.");
  return list;
}

function appendQuickItem(userId, key, item) {
  setUserData(userId, key, [...readUserList(userId, key), item]);
  db.prepare("INSERT INTO quick_adds (user_id, key, item_id, item, added_at) VALUES (?, ?, ?, ?, ?)").run(
    userId, key, item.id, JSON.stringify(item), Date.now()
  );
}

// `word` has english and targetLang plus optional verb details. Saved in
// the chosen Spanish theme, or in "On the go" (made when first needed).
function quickAddWord(userId, word, themeId) {
  const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
  const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM quick_adds WHERE added_at < ?").run(Date.now() - QUICK_KEEP_MS);
    const themes = readUserList(userId, "vocabBank.themes").filter(
      (t) => (t.language || "es") === "es" && t.type !== "folder"
    );
    let theme = themes.find((t) => t.id === themeId) || themes.find((t) => same(t.name, QUICK_THEME_NAME));
    if (!theme) {
      const orders = readUserList(userId, "vocabBank.themes").map((t) => (typeof t.order === "number" ? t.order : 0));
      theme = { id: newId(), name: QUICK_THEME_NAME, language: "es", parentId: null, type: "theme", order: Math.max(-1, ...orders) + 1 };
      appendQuickItem(userId, "vocabBank.themes", theme);
    }
    const duplicate = readUserList(userId, "vocabBank.words").some(
      (w) => w.themeId === theme.id && same(w.english, word.english) && same(w.targetLang, word.targetLang)
    );
    const saved = { id: newId(), createdAt: Date.now(), themeId: theme.id, ...word };
    if (!duplicate) appendQuickItem(userId, "vocabBank.words", saved);
    db.exec("COMMIT");
    return { theme: { id: theme.id, name: theme.name }, word: duplicate ? null : saved, duplicate };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// `loadedAt`: when the page doing the saving fetched its data.
function setUserDataFromPage(userId, key, value, loadedAt) {
  if (Array.isArray(value) && Number.isFinite(loadedAt)) {
    const known = new Set(value.map((item) => item && item.id));
    const missed = db
      .prepare("SELECT item_id, item FROM quick_adds WHERE user_id = ? AND key = ? AND added_at >= ?")
      .all(userId, key, loadedAt)
      .filter((row) => !known.has(row.item_id));
    if (missed.length) value = [...value, ...missed.map((row) => JSON.parse(row.item))];
  }
  setUserData(userId, key, value);
}

// A word whose meaning isn't known yet: kept aside for the bell and
// new-words.html. Returns false if it is already waiting.
const LOOKUP_LATER_KEY = "vocab.lookupLater";

function addLookupLater(userId, spanish) {
  const waiting = readUserList(userId, LOOKUP_LATER_KEY);
  if (waiting.some((w) => String(w.spanish).toLowerCase() === spanish.toLowerCase())) return false;
  const id = Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
  appendQuickItem(userId, LOOKUP_LATER_KEY, { id, spanish, createdAt: Date.now() });
  return true;
}

// ---- Phone key ----
// Lets the phone's widgets add words and read the practice list, nothing
// else (only the /api/phone/ routes accept it). One per person: a new one
// replaces the old. Only its hash is kept.
const hashPhoneKey = (key) => crypto.createHash("sha256").update(key).digest("hex");

function createPhoneKey(userId) {
  const key = "idikai_" + crypto.randomBytes(32).toString("base64url");
  deletePhoneKey(userId);
  db.prepare("INSERT INTO phone_keys (user_id, key_hash, created_at) VALUES (?, ?, ?)").run(
    userId, hashPhoneKey(key), new Date().toISOString()
  );
  return key;
}

function deletePhoneKey(userId) {
  db.prepare("DELETE FROM phone_keys WHERE user_id = ?").run(userId);
}

function getPhoneKeyInfo(userId) {
  const row = db.prepare("SELECT created_at, last_used_at FROM phone_keys WHERE user_id = ?").get(userId);
  return row ? { active: true, createdAt: row.created_at, lastUsedAt: row.last_used_at } : { active: false };
}

function findUserByPhoneKey(key) {
  const row = db.prepare("SELECT user_id FROM phone_keys WHERE key_hash = ?").get(hashPhoneKey(key));
  if (!row) return null;
  db.prepare("UPDATE phone_keys SET last_used_at = ? WHERE user_id = ?").run(new Date().toISOString(), row.user_id);
  return findUserById(row.user_id);
}

module.exports = {
  readUserList,
  addLookupLater,
  createPhoneKey,
  deletePhoneKey,
  getPhoneKeyInfo,
  findUserByPhoneKey,
  quickAddWord,
  setUserDataFromPage,
  createUser,
  setPassword,
  createInviteCode,
  listInviteCodes,
  deleteInviteCode,
  signUpWithCode,
  createPasswordReset,
  usePasswordReset,
  recordAiUse,
  aiUsedThisMonth,
  aiUsageForMonth,
  findUserByEmail,
  findUserById,
  anyUsersExist,
  listUsers,
  createSession,
  findUserBySessionToken,
  deleteSession,
  getAllUserData,
  setUserData,
  importUserData,
  verifyPassword,
  backupDatabase,
  listBackups,
  getBackupPath,
  BACKUP_DIR,
};
