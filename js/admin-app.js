/*
  admin-app.js
  ------------
  The entire "invite-only" account system's admin side: lets an admin
  account (currently just Mei) create a login for someone else without
  any public signup form existing anywhere in the app. Not linked from
  anywhere in the normal nav — reached by typing the URL directly.
*/

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function smallButton(label, onClick) {
  const btn = el("button", "auth-small-btn", label);
  btn.type = "button";
  btn.addEventListener("click", onClick);
  return btn;
}

function copyText(text, btn) {
  const done = () => {
    btn.textContent = "Copied";
    setTimeout(() => (btn.textContent = "Copy"), 1500);
  };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => {});
}

function signupLink(code) {
  return `${window.location.origin}/signup.html?code=${encodeURIComponent(code)}`;
}

function loadUserList() {
  fetch("/api/admin/users")
    .then((res) => res.json())
    .then(({ users, aiLimit }) => {
      const list = document.getElementById("admin-user-list");
      list.innerHTML = "";
      (users || []).forEach((u) => {
        const li = el("li");
        const created = new Date(u.created_at).toLocaleDateString();
        li.appendChild(el("span", "grow", `${u.email}${u.is_admin ? " (you)" : ""} · joined ${created}`));
        li.appendChild(el("span", "hint", u.is_admin ? `${u.aiThisMonth || 0} AI credits this month` : `${u.aiThisMonth || 0} of ${aiLimit} AI credits this month`));
        if (!u.is_admin) li.appendChild(smallButton("Reset password", () => makeResetCode(u)));
        list.appendChild(li);
      });
    })
    .catch(() => {
      // Non-critical.
    });
}

function makeResetCode(user) {
  if (!window.confirm(`Make a one-time password reset code for ${user.email}?`)) return;
  fetch("/api/admin/reset-code", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: user.id }),
  })
    .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
    .then(({ ok, body }) => {
      const box = document.getElementById("admin-reset-result");
      box.hidden = false;
      box.innerHTML = "";
      if (!ok) {
        box.textContent = body.error || "Couldn't make a reset code.";
        return;
      }
      const link = `${window.location.origin}/reset-password.html`;
      const message = `Your Idikai password reset code is ${body.code}. Go to ${link}, enter your email, this code and a new password. It works once, for 7 days.`;
      box.append(
        el("p", "", `Reset code for ${body.email} (shown only now, works once, lasts 7 days):`),
        el("p", "auth-code", body.code)
      );
      const copy = smallButton("Copy", () => copyText(message, copy));
      copy.title = "Copies a message with the code and instructions";
      box.appendChild(copy);
    });
}

function loadInviteList() {
  fetch("/api/admin/invites")
    .then((res) => res.json())
    .then(({ invites }) => {
      const list = document.getElementById("admin-invite-list");
      list.innerHTML = "";
      (invites || []).forEach((inv) => {
        const li = el("li");
        li.appendChild(el("span", "auth-code", inv.code));
        li.appendChild(
          el(
            "span",
            "grow hint",
            `${inv.note ? `${inv.note} · ` : ""}${inv.used_at ? `used by ${inv.used_by_email || "a deleted account"}` : "not used yet"}`
          )
        );
        if (!inv.used_at) {
          const copy = smallButton("Copy", () => copyText(signupLink(inv.code), copy));
          copy.title = "Copies a sign-up link with the code filled in";
          li.appendChild(copy);
          li.appendChild(
            smallButton("Delete", () => {
              if (!window.confirm(`Delete invite code ${inv.code}? It will stop working.`)) return;
              fetch(`/api/admin/invites?code=${encodeURIComponent(inv.code)}`, { method: "DELETE" }).then(loadInviteList);
            })
          );
        }
        list.appendChild(li);
      });
    })
    .catch(() => {});
}

// Sizes like "2.3 MB" instead of a raw byte count — matters here since
// this list can realistically grow into the hundreds of entries.
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadBackupList() {
  fetch("/api/admin/backups")
    .then((res) => res.json())
    .then(({ backups }) => {
      const list = document.getElementById("admin-backup-list");
      if (!list) return;
      list.innerHTML = "";
      if (!backups || backups.length === 0) {
        const li = document.createElement("li");
        li.textContent = "No backups yet — one gets taken automatically within a few hours, or click “Back up right now” above.";
        list.appendChild(li);
        return;
      }
      backups.forEach((b) => {
        const li = document.createElement("li");
        const link = document.createElement("a");
        link.href = `/api/admin/backups/${encodeURIComponent(b.name)}`;
        link.download = b.name;
        link.textContent = b.name;
        li.appendChild(link);
        const when = new Date(b.createdAt).toLocaleString();
        li.appendChild(document.createTextNode(` — ${when} — ${formatBytes(b.size)}`));
        list.appendChild(li);
      });
    })
    .catch(() => {
      // Non-critical — the rest of the admin page still works without this list.
    });
}

document.addEventListener("DOMContentLoaded", () => {
  fetch("/api/me")
    .then((res) => {
      if (res.status === 401) {
        window.location.href = "login.html?return=" + encodeURIComponent(window.location.pathname);
        return null;
      }
      return res.json();
    })
    .then((body) => {
      if (!body) return;
      if (!body.user.isAdmin) {
        document.getElementById("admin-not-authorized").hidden = false;
        return;
      }
      document.getElementById("admin-panel").hidden = false;
      loadUserList();
      loadInviteList();
      loadBackupList();
    });

  const backupNowBtn = document.getElementById("admin-backup-now-btn");
  const backupStatus = document.getElementById("admin-backup-status");
  if (backupNowBtn) {
    backupNowBtn.addEventListener("click", () => {
      backupNowBtn.disabled = true;
      backupStatus.hidden = false;
      backupStatus.textContent = "Backing up…";
      fetch("/api/admin/backups", { method: "POST" })
        .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
        .then(({ ok, body }) => {
          backupNowBtn.disabled = false;
          backupStatus.textContent = ok ? "Backup saved." : body.error || "Backup failed.";
          if (ok) loadBackupList();
        })
        .catch(() => {
          backupNowBtn.disabled = false;
          backupStatus.textContent = "Could not reach the server.";
        });
    });
  }

  const inviteForm = document.getElementById("admin-invite-form");
  inviteForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const note = document.getElementById("admin-invite-note").value.trim();
    fetch("/api/admin/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    })
      .then((res) => res.json())
      .then(({ code }) => {
        const box = document.getElementById("admin-invite-result");
        box.hidden = false;
        box.innerHTML = "";
        box.append(el("p", "", `New invite code${note ? ` for ${note}` : ""}:`), el("p", "auth-code", code));
        const copy = smallButton("Copy", () => copyText(signupLink(code), copy));
        box.append(copy, el("p", "hint", "Copy sends a sign-up link with the code already filled in. It works once."));
        inviteForm.reset();
        loadInviteList();
      });
  });

  const form = document.getElementById("admin-create-form");
  const errorEl = document.getElementById("admin-create-error");
  const successEl = document.getElementById("admin-create-success");
  const submitBtn = document.getElementById("admin-create-submit");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    successEl.hidden = true;
    submitBtn.disabled = true;

    const email = document.getElementById("admin-new-email").value.trim();
    const password = document.getElementById("admin-new-password").value;

    fetch("/api/admin/create-user", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    })
      .then((res) => res.json().then((body) => ({ ok: res.ok, body })))
      .then(({ ok, body }) => {
        submitBtn.disabled = false;
        if (!ok) {
          errorEl.textContent = body.error || "Could not create that account.";
          errorEl.hidden = false;
          return;
        }
        successEl.textContent = `Created an account for ${body.user.email}. Share the email + password with them directly.`;
        successEl.hidden = false;
        form.reset();
        loadUserList();
      })
      .catch(() => {
        submitBtn.disabled = false;
        errorEl.textContent = "Could not reach the server. Try again.";
        errorEl.hidden = false;
      });
  });
});
