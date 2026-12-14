/* ==========================================================================
   Shared Account Settings Module (Email Change + Password Update)
   Reused by Student, Faculty, Company, Institute, and Platform Admin workspaces.
   ========================================================================== */

(() => {
  "use strict";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function statusPill(status) {
    const st = String(status || "Active");
    const span = el("span", "status-pill");
    if (["Verification Pending", "Pending setup"].includes(st)) {
      span.className = "status-pill status-pill--pending";
    } else if (["Email Change Failed"].includes(st)) {
      span.className = "status-pill status-pill--rejected";
    } else {
      span.className = "status-pill status-pill--verified";
    }
    span.textContent = st;
    return span;
  }

  function validateEmailSyntax(raw) {
    const clean = String(raw || "").trim().toLowerCase();
    if (!clean) return { valid: false, value: clean, error: "New email address is required." };
    if (clean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return { valid: false, value: clean, error: "Enter a valid email address." };
    }
    return { valid: true, value: clean, error: "" };
  }

  function checkPasswordRules(newPw, currentPw, confirmPw) {
    const pw = String(newPw || "");
    return {
      hasLength: pw.length >= 8,
      hasAlnum: /[A-Za-z]/.test(pw) && /\d/.test(pw),
      notSameAsCurrent: pw !== "" && pw !== String(currentPw || ""),
      matchesConfirm: pw !== "" && pw === String(confirmPw || "")
    };
  }

  function buildPasswordInputField(id, name, labelText, autocomplete) {
    const wrap = el("div", "form-field");
    const lbl = el("label", "form-label");
    lbl.setAttribute("for", id);
    lbl.textContent = labelText + " ";
    const req = el("span", "form-label__required", "*");
    req.setAttribute("aria-hidden", "true");
    lbl.appendChild(req);
    wrap.appendChild(lbl);

    const pwWrap = el("div", "password-wrap");
    const input = el("input", "form-input");
    input.id = id;
    input.name = name;
    input.type = "password";
    input.required = true;
    if (autocomplete) input.autocomplete = autocomplete;
    input.setAttribute("aria-describedby", `${id}-error`);

    const toggle = el("button", "password-toggle", "Show");
    toggle.type = "button";
    toggle.setAttribute("aria-pressed", "false");
    toggle.setAttribute("aria-label", `Show ${labelText}`);
    toggle.addEventListener("click", () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.textContent = show ? "Hide" : "Show";
      toggle.setAttribute("aria-pressed", String(show));
      toggle.setAttribute("aria-label", `${show ? "Hide" : "Show"} ${labelText}`);
    });

    pwWrap.appendChild(input);
    pwWrap.appendChild(toggle);
    wrap.appendChild(pwWrap);

    const err = el("span", "form-error");
    err.id = `${id}-error`;
    err.hidden = true;
    wrap.appendChild(err);

    return { wrap, input, err };
  }

  function setFieldError(input, errEl, msg) {
    if (!input || !errEl) return;
    if (msg) {
      input.setAttribute("aria-invalid", "true");
      errEl.textContent = msg;
      errEl.hidden = false;
    } else {
      input.removeAttribute("aria-invalid");
      errEl.textContent = "";
      errEl.hidden = true;
    }
  }

  async function apiJson(url, options) {
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        ...((options && options.headers) || {})
      },
      ...options
    });
    if (res.status === 401) {
      window.location.assign("login.html");
      throw new Error("Authentication required.");
    }
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function formatDateTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  async function renderAccountSettings(viewRoot, ctx) {
    const opts = ctx || {};
    const clearAlerts = opts.clearAlerts || (() => {});
    const showError = opts.showError || (() => {});
    const showSuccess = opts.showSuccess || (() => {});
    const onEmailUpdated = opts.onEmailUpdated || (() => {});

    viewRoot.innerHTML = "";
    viewRoot.appendChild(el("div", "panel loading-box", "Loading account settings..."));

    let settingsData;
    try {
      const resp = await apiJson("/api/account/settings");
      settingsData = resp.settings || {};
    } catch (err) {
      viewRoot.innerHTML = "";
      const errPanel = el("section", "panel");
      errPanel.appendChild(el("h2", "panel__title", "Unable to load account settings"));
      errPanel.appendChild(el("p", "item-card__subtitle", err.message || "Try reloading the page."));
      viewRoot.appendChild(errPanel);
      showError(err.message || "Unable to load account settings.");
      return;
    }

    function paint(settings) {
      const shell = el("div", "portal-shell");
      shell.style.maxWidth = "100%";

      if (settings.mailConfigured === false) {
        const mailWarn = el("div", "notice-banner notice-banner--lavender");
        mailWarn.appendChild(
          el(
            "span",
            "",
            "Email verification delivery for changing email addresses requires outbound SMTP settings in backend/.env. Changing your password while signed in works without email configuration."
          )
        );
        shell.appendChild(mailWarn);
      }

      const grid = el("div", "account-settings-grid");

      // ------------------------------------------------------------------
      // Panel 1: Change Email
      // ------------------------------------------------------------------
      const emailPanel = el("section", "panel");
      emailPanel.appendChild(el("h2", "panel__title", "Email Address & Verification"));
      emailPanel.appendChild(
        el(
          "p",
          "item-card__subtitle",
          "Confirm your current password and verify the new email link before your sign-in address changes."
        )
      );

      const metaBox = el("div", "account-settings-meta");
      metaBox.style.marginTop = "var(--space-4)";

      const row1 = el("div", "account-settings-meta__row");
      row1.appendChild(el("strong", "", "Current sign-in email"));
      row1.appendChild(el("span", "", settings.email || ""));
      metaBox.appendChild(row1);

      const row2 = el("div", "account-settings-meta__row");
      row2.appendChild(el("strong", "", "Email status"));
      const pillLabel = settings.emailChangeStatus && settings.emailChangeStatus !== "None"
        ? settings.emailChangeStatus
        : "Active";
      row2.appendChild(statusPill(pillLabel));
      metaBox.appendChild(row2);

      if (settings.emailChangeStatus === "Verification Pending" && settings.pendingEmail) {
        const row3 = el("div", "account-settings-meta__row");
        row3.appendChild(el("strong", "", "Pending email"));
        row3.appendChild(el("span", "", settings.pendingEmail));
        metaBox.appendChild(row3);
      }

      if (settings.emailChangeDetail) {
        const det = el("div", "item-card__subtitle", settings.emailChangeDetail);
        if (settings.emailChangeExpiresAt && settings.emailChangeStatus === "Verification Pending") {
          det.textContent += ` Expires: ${formatDateTime(settings.emailChangeExpiresAt)}.`;
        }
        metaBox.appendChild(det);
      }

      if (["Verification Pending", "Email Change Failed"].includes(settings.emailChangeStatus)) {
        const clearBtn = el(
          "button",
          "btn btn--secondary btn--sm",
          settings.emailChangeStatus === "Verification Pending" ? "Cancel pending change" : "Dismiss status"
        );
        clearBtn.type = "button";
        clearBtn.style.alignSelf = "flex-start";
        clearBtn.addEventListener("click", async () => {
          clearAlerts();
          clearBtn.disabled = true;
          try {
            const resp = await apiJson("/api/account/email-change/cancel", { method: "POST" });
            showSuccess(resp.message || "Email change state cleared.");
            paint(resp.settings || settings);
          } catch (err) {
            showError(err.message || "Unable to cancel email change.");
            clearBtn.disabled = false;
          }
        });
        metaBox.appendChild(clearBtn);
      }

      emailPanel.appendChild(metaBox);

      const emailForm = el("form", "auth-form");
      emailForm.noValidate = true;

      const newEmailWrap = el("div", "form-field");
      const newEmailLbl = el("label", "form-label", "New email address ");
      newEmailLbl.setAttribute("for", "acct-new-email");
      const reqStar = el("span", "form-label__required", "*");
      reqStar.setAttribute("aria-hidden", "true");
      newEmailLbl.appendChild(reqStar);
      newEmailWrap.appendChild(newEmailLbl);
      const newEmailInp = el("input", "form-input");
      newEmailInp.id = "acct-new-email";
      newEmailInp.name = "newEmail";
      newEmailInp.type = "email";
      newEmailInp.autocomplete = "email";
      newEmailInp.required = true;
      newEmailInp.placeholder = "name@institution.edu";
      newEmailInp.setAttribute("aria-describedby", "acct-new-email-error");
      newEmailWrap.appendChild(newEmailInp);
      const newEmailErr = el("span", "form-error");
      newEmailErr.id = "acct-new-email-error";
      newEmailErr.hidden = true;
      newEmailWrap.appendChild(newEmailErr);

      const emailCurPw = buildPasswordInputField(
        "acct-email-cur-pw",
        "currentPassword",
        "Current password",
        "current-password"
      );

      emailForm.appendChild(newEmailWrap);
      emailForm.appendChild(emailCurPw.wrap);

      const emailBtn = el("button", "btn btn--primary btn--md", "Send verification link");
      emailBtn.type = "submit";
      emailForm.appendChild(el("div", "btn-row")).appendChild(emailBtn);

      emailForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAlerts();
        setFieldError(newEmailInp, newEmailErr, "");
        setFieldError(emailCurPw.input, emailCurPw.err, "");

        const check = validateEmailSyntax(newEmailInp.value);
        let firstInvalid = null;
        if (!check.valid) {
          setFieldError(newEmailInp, newEmailErr, check.error);
          firstInvalid = newEmailInp;
        } else if (check.value === String(settings.email || "").toLowerCase()) {
          setFieldError(newEmailInp, newEmailErr, "New email address must differ from your current email.");
          firstInvalid = newEmailInp;
        }
        if (!emailCurPw.input.value) {
          setFieldError(emailCurPw.input, emailCurPw.err, "Current password is required.");
          if (!firstInvalid) firstInvalid = emailCurPw.input;
        }

        if (firstInvalid) {
          showError("Please fix the highlighted email change fields.");
          firstInvalid.focus();
          return;
        }

        emailBtn.disabled = true;
        emailBtn.textContent = "Sending verification...";
        try {
          const resp = await apiJson("/api/account/email-change/request", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              newEmail: check.value,
              currentPassword: emailCurPw.input.value
            })
          });
          emailCurPw.input.value = "";
          showSuccess(resp.message || "Verification link sent. Your current email stays active until verified.");
          if (resp.settings) {
            paint(resp.settings);
          }
          onEmailUpdated(resp.settings ? resp.settings.email : settings.email);
        } catch (err) {
          emailCurPw.input.value = "";
          const errs = (err.data && err.data.errors) || {};
          if (errs.newEmail) setFieldError(newEmailInp, newEmailErr, errs.newEmail);
          if (errs.currentPassword) setFieldError(emailCurPw.input, emailCurPw.err, errs.currentPassword);
          showError(err.message || "Unable to initiate email update.");
          if (err.data && err.data.settings) {
            paint(err.data.settings);
            showError(err.message || "Email change failed.");
          }
        } finally {
          emailBtn.disabled = false;
          emailBtn.textContent = "Send verification link";
        }
      });

      emailPanel.appendChild(emailForm);
      grid.appendChild(emailPanel);

      // ------------------------------------------------------------------
      // Panel 2: Change Password
      // ------------------------------------------------------------------
      const pwPanel = el("section", "panel");
      pwPanel.appendChild(el("h2", "panel__title", "Change Password"));
      pwPanel.appendChild(
        el(
          "p",
          "item-card__subtitle",
          "Verify your current password and choose a strong replacement password. Other active sessions will be signed out."
        )
      );

      const pwForm = el("form", "auth-form");
      pwForm.noValidate = true;
      pwForm.style.marginTop = "var(--space-4)";

      const curPwField = buildPasswordInputField("acct-pw-current", "currentPassword", "Current password", "current-password");
      const newPwField = buildPasswordInputField("acct-pw-new", "newPassword", "New password", "new-password");
      const confPwField = buildPasswordInputField("acct-pw-confirm", "confirmPassword", "Confirm new password", "new-password");

      const rulesUl = el("ul", "pw-rules-list");
      const ruleLen = el("li", "pw-rules-item--unmet", "• At least 8 characters");
      const ruleAlnum = el("li", "pw-rules-item--unmet", "• Includes both letters and at least one number");
      const ruleDiff = el("li", "pw-rules-item--unmet", "• Different from current password");
      const ruleMatch = el("li", "pw-rules-item--unmet", "• Matches password confirmation");
      rulesUl.append(ruleLen, ruleAlnum, ruleDiff, ruleMatch);
      newPwField.wrap.insertBefore(rulesUl, newPwField.err);

      function syncRuleList() {
        const res = checkPasswordRules(newPwField.input.value, curPwField.input.value, confPwField.input.value);
        ruleLen.className = res.hasLength ? "pw-rules-item--met" : "pw-rules-item--unmet";
        ruleLen.textContent = `${res.hasLength ? "✓" : "•"} At least 8 characters`;
        ruleAlnum.className = res.hasAlnum ? "pw-rules-item--met" : "pw-rules-item--unmet";
        ruleAlnum.textContent = `${res.hasAlnum ? "✓" : "•"} Includes both letters and at least one number`;
        ruleDiff.className = res.notSameAsCurrent ? "pw-rules-item--met" : "pw-rules-item--unmet";
        ruleDiff.textContent = `${res.notSameAsCurrent ? "✓" : "•"} Different from current password`;
        ruleMatch.className = res.matchesConfirm ? "pw-rules-item--met" : "pw-rules-item--unmet";
        ruleMatch.textContent = `${res.matchesConfirm ? "✓" : "•"} Matches password confirmation`;
      }
      [curPwField.input, newPwField.input, confPwField.input].forEach((inp) => {
        inp.addEventListener("input", syncRuleList);
      });

      pwForm.append(curPwField.wrap, newPwField.wrap, confPwField.wrap);

      const pwBtn = el("button", "btn btn--primary btn--md", "Update password");
      pwBtn.type = "submit";
      pwForm.appendChild(el("div", "btn-row")).appendChild(pwBtn);

      pwForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAlerts();
        setFieldError(curPwField.input, curPwField.err, "");
        setFieldError(newPwField.input, newPwField.err, "");
        setFieldError(confPwField.input, confPwField.err, "");

        const cur = curPwField.input.value;
        const npw = newPwField.input.value;
        const cpw = confPwField.input.value;
        const rules = checkPasswordRules(npw, cur, cpw);

        let firstInvalid = null;
        if (!cur) {
          setFieldError(curPwField.input, curPwField.err, "Current password is required.");
          firstInvalid = curPwField.input;
        }
        if (!npw) {
          setFieldError(newPwField.input, newPwField.err, "New password is required.");
          if (!firstInvalid) firstInvalid = newPwField.input;
        } else if (!rules.hasLength) {
          setFieldError(newPwField.input, newPwField.err, "New password must be at least 8 characters long.");
          if (!firstInvalid) firstInvalid = newPwField.input;
        } else if (!rules.hasAlnum) {
          setFieldError(newPwField.input, newPwField.err, "New password must include both letters and at least one number.");
          if (!firstInvalid) firstInvalid = newPwField.input;
        } else if (!rules.notSameAsCurrent) {
          setFieldError(newPwField.input, newPwField.err, "New password must be different from your current password.");
          if (!firstInvalid) firstInvalid = newPwField.input;
        }
        if (!cpw || !rules.matchesConfirm) {
          setFieldError(confPwField.input, confPwField.err, "New password confirmation must match.");
          if (!firstInvalid) firstInvalid = confPwField.input;
        }

        if (firstInvalid) {
          showError("Please fix the highlighted password fields.");
          firstInvalid.focus();
          return;
        }

        pwBtn.disabled = true;
        pwBtn.textContent = "Updating password...";
        try {
          const resp = await apiJson("/api/account/change-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentPassword: cur,
              newPassword: npw,
              confirmPassword: cpw
            })
          });
          curPwField.input.value = "";
          newPwField.input.value = "";
          confPwField.input.value = "";
          syncRuleList();
          showSuccess(resp.message || "Password updated successfully.");
        } catch (err) {
          const errs = (err.data && err.data.errors) || {};
          if (errs.currentPassword) setFieldError(curPwField.input, curPwField.err, errs.currentPassword);
          if (errs.newPassword) setFieldError(newPwField.input, newPwField.err, errs.newPassword);
          if (errs.confirmPassword) setFieldError(confPwField.input, confPwField.err, errs.confirmPassword);
          showError(err.message || "Unable to update password.");
        } finally {
          pwBtn.disabled = false;
          pwBtn.textContent = "Update password";
        }
      });

      pwPanel.appendChild(pwForm);
      grid.appendChild(pwPanel);

      shell.appendChild(grid);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(shell);
    }

    paint(settingsData);
  }

  window.PortalAccountSettings = {
    render: renderAccountSettings
  };
})();
