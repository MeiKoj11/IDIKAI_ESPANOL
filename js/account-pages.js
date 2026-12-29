/*
  account-pages.js
  -----------------
  signup.html (invite code -> new account), reset-password.html (reset
  code from the admin -> new password) and account.html (change your
  password). Each page has one form; this file works out which.
*/

(function () {
  const $ = (id) => document.getElementById(id);

  function show(id, text) {
    const node = $(id);
    node.textContent = text || "";
    node.hidden = !text;
  }

  function post(url, body) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((res) => res.json().then((data) => ({ ok: res.ok, data })));
  }

  // Wires a form: checks the two passwords match, sends `build()` to
  // `url`, then runs `done()` on success.
  function wire(formId, url, build, done) {
    const form = $(formId);
    if (!form) return;
    const button = $("account-submit");
    const label = button.textContent;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      show("account-error", "");
      show("account-success", "");
      if ($("account-password").value !== $("account-password2").value) {
        show("account-error", "The two new passwords don't match.");
        return;
      }
      button.disabled = true;
      button.textContent = "One moment…";
      post(url, build())
        .then(({ ok, data }) => {
          if (!ok) throw new Error(data.error || "Something went wrong. Please try again.");
          done(form);
        })
        .catch((err) => {
          show("account-error", err.message === "Failed to fetch" ? "Could not reach the server. Check your connection." : err.message);
        })
        .finally(() => {
          button.disabled = false;
          button.textContent = label;
        });
    });
  }

  // account.html: the key the phone's widgets use (shown once, when made).
  function wirePhoneKey() {
    const call = (method) =>
      fetch("/api/phone-key", { method }).then((res) => {
        if (!res.ok) throw new Error("phone key: " + res.status);
        return res.json();
      });
    const say = (text) => ($("phone-key-status").textContent = text);
    const failed = () => say("Something went wrong. Please try again.");
    let active = false;
    function render(on) {
      active = on;
      say(on ? "A phone key is on." : "No phone key yet.");
      $("phone-key-make").textContent = on ? "Make a new one" : "Make a phone key";
      $("phone-key-make").hidden = false;
      $("phone-key-off").hidden = !on;
    }
    $("phone-key-make").addEventListener("click", () => {
      if (active && !confirm("Make a new phone key? The old one will stop working.")) return;
      call("POST")
        .then(({ key }) => {
          render(true);
          $("phone-key-value").value = key;
          $("phone-key-new").hidden = false;
        })
        .catch(failed);
    });
    $("phone-key-off").addEventListener("click", () => {
      if (!confirm("Turn off the phone key? Your phone's widgets will stop working.")) return;
      call("DELETE")
        .then(() => {
          $("phone-key-value").value = "";
          $("phone-key-new").hidden = true;
          render(false);
        })
        .catch(failed);
    });
    $("phone-key-copy").addEventListener("click", () => {
      $("phone-key-value").select();
      navigator.clipboard.writeText($("phone-key-value").value).then(() => say("Copied."), () => say("Press and hold the key to copy it."));
    });
    call("GET").then((info) => render(info.active)).catch(failed);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = $("account-show");
    if (toggle) {
      toggle.addEventListener("change", () => {
        document.querySelectorAll('input[type="password"], input[data-was-password]').forEach((input) => {
          input.dataset.wasPassword = "1";
          input.type = toggle.checked ? "text" : "password";
        });
      });
    }

    // An invite link can carry the code: signup.html?code=ABCD-EFGH
    const codeFromLink = new URLSearchParams(window.location.search).get("code");
    if (codeFromLink && $("signup-form")) $("account-code").value = codeFromLink;

    wire(
      "signup-form",
      "/api/signup",
      () => ({ code: $("account-code").value, email: $("account-email").value.trim(), password: $("account-password").value }),
      () => {
        window.location.href = "index.html";
      }
    );

    wire(
      "reset-form",
      "/api/reset-password",
      () => ({ email: $("account-email").value.trim(), code: $("account-code").value, password: $("account-password").value }),
      () => {
        window.location.href = "index.html";
      }
    );

    if ($("change-form")) {
      wirePhoneKey();
      fetch("/api/me")
        .then((res) => {
          if (res.status === 401) {
            window.location.href = "login.html?return=" + encodeURIComponent("/account.html");
            return null;
          }
          return res.json();
        })
        .then((body) => {
          if (body) $("account-current-email").textContent = body.user.email;
        });
      wire(
        "change-form",
        "/api/change-password",
        () => ({ current: $("account-current").value, password: $("account-password").value }),
        (form) => {
          form.reset();
          show("account-success", "Password changed. Use the new one next time you log in.");
        }
      );
    }
  });
})();
