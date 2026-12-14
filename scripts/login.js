/* ==========================================================================
   Sign-in & Email Change Verification Page Interactions
   Authenticates against /api/auth/login and verifies email-change links.
   ========================================================================== */

(() => {
  const cardTitle = document.getElementById("auth-card-title");
  const cardSubtitle = document.getElementById("auth-card-subtitle");
  const errorBanner = document.getElementById("login-error-banner");
  const successBanner = document.getElementById("login-success-banner");

  const loginForm = document.getElementById("login-form");
  const emailInput = document.getElementById("login-email");
  const emailError = document.getElementById("login-email-error");
  const passwordInput = document.getElementById("login-password");
  const passwordError = document.getElementById("login-password-error");
  const passwordToggle = document.getElementById("login-password-toggle");
  const forgotPasswordLink = document.getElementById("forgot-password-link");
  const submitBtn = loginForm ? loginForm.querySelector('button[type="submit"]') : null;

  const forgotForm = document.getElementById("forgot-password-form");
  const forgotEmailInput = document.getElementById("forgot-email");
  const forgotEmailError = document.getElementById("forgot-email-error");
  const forgotSubmitBtn = document.getElementById("forgot-submit-btn");
  const forgotBackLink = document.getElementById("forgot-back-link");

  const resetForm = document.getElementById("reset-password-form");
  const resetNewPwInput = document.getElementById("reset-new-password");
  const resetNewPwError = document.getElementById("reset-new-password-error");
  const resetNewPwToggle = document.getElementById("reset-new-password-toggle");
  const resetConfPwInput = document.getElementById("reset-confirm-password");
  const resetConfPwError = document.getElementById("reset-confirm-password-error");
  const resetConfPwToggle = document.getElementById("reset-confirm-password-toggle");
  const resetSubmitBtn = document.getElementById("reset-submit-btn");
  const resetBackLink = document.getElementById("reset-back-link");

  const verifyEmailPanel = document.getElementById("verify-email-panel");
  const verifyEmailStatusText = document.getElementById("verify-email-status-text");
  const verifyEmailLoginBtn = document.getElementById("verify-email-login-btn");

  let activeResetToken = "";

  function wirePasswordToggle(toggleBtn, inputEl) {
    if (!toggleBtn || !inputEl) return;
    toggleBtn.addEventListener("click", () => {
      const show = inputEl.type === "password";
      inputEl.type = show ? "text" : "password";
      toggleBtn.textContent = show ? "Hide" : "Show";
      toggleBtn.setAttribute("aria-pressed", String(show));
    });
  }
  wirePasswordToggle(passwordToggle, passwordInput);
  wirePasswordToggle(resetNewPwToggle, resetNewPwInput);
  wirePasswordToggle(resetConfPwToggle, resetConfPwInput);

  function setError(input, errorEl, msg) {
    if (!input || !errorEl) return;
    if (msg) {
      input.setAttribute("aria-invalid", "true");
      errorEl.textContent = msg;
      errorEl.hidden = false;
    } else {
      input.removeAttribute("aria-invalid");
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
  }

  function clearBanners() {
    if (errorBanner) {
      errorBanner.hidden = true;
      errorBanner.textContent = "";
    }
    if (successBanner) {
      successBanner.hidden = true;
      successBanner.textContent = "";
    }
  }

  function showErrorBanner(msg) {
    if (!errorBanner) return;
    errorBanner.textContent = msg;
    errorBanner.hidden = false;
  }

  function showSuccessBanner(msg) {
    if (!successBanner) return;
    successBanner.textContent = msg;
    successBanner.hidden = false;
  }

  function switchView(mode, focusTarget) {
    clearBanners();
    if (loginForm) loginForm.hidden = mode !== "login";
    if (forgotForm) forgotForm.hidden = mode !== "forgot";
    if (resetForm) resetForm.hidden = mode !== "reset";
    if (verifyEmailPanel) verifyEmailPanel.hidden = mode !== "verify-email";

    if (mode === "login") {
      if (cardTitle) cardTitle.textContent = "Log in";
      if (cardSubtitle) cardSubtitle.textContent = "Sign in with your verified portal email to open your role workspace.";
    } else if (mode === "forgot") {
      if (cardTitle) cardTitle.textContent = "Forgot password";
      if (cardSubtitle) cardSubtitle.textContent = "Enter your registered email address to receive a time-limited single-use password reset link.";
    } else if (mode === "reset") {
      if (cardTitle) cardTitle.textContent = "Set a new password";
      if (cardSubtitle) cardSubtitle.textContent = "Choose a strong new password for your portal account.";
    } else if (mode === "verify-email") {
      if (cardTitle) cardTitle.textContent = "Verify new email";
      if (cardSubtitle) cardSubtitle.textContent = "Confirming your requested email address update.";
    }

    if (focusTarget) focusTarget.focus();
    else if (cardTitle) cardTitle.focus();
  }

  if (forgotPasswordLink) {
    forgotPasswordLink.addEventListener("click", () => {
      if (forgotEmailInput && emailInput && emailInput.value.trim()) {
        forgotEmailInput.value = emailInput.value.trim();
      }
      setError(forgotEmailInput, forgotEmailError, "");
      switchView("forgot", forgotEmailInput);
    });
  }
  if (forgotBackLink) {
    forgotBackLink.addEventListener("click", () => switchView("login", emailInput));
  }
  if (resetBackLink) {
    resetBackLink.addEventListener("click", () => {
      activeResetToken = "";
      if (resetSubmitBtn) resetSubmitBtn.hidden = false;
      switchView("login", emailInput);
    });
  }
  if (verifyEmailLoginBtn) {
    verifyEmailLoginBtn.addEventListener("click", () => switchView("login", emailInput));
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearBanners();

      let firstInvalid = null;
      const emailVal = emailInput ? emailInput.value.trim().toLowerCase() : "";
      let emailMsg = "";
      if (!emailVal) {
        emailMsg = "Email address is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        emailMsg = "Enter a valid email address.";
      }
      setError(emailInput, emailError, emailMsg);
      if (emailMsg) firstInvalid = emailInput;

      let pwMsg = "";
      if (!passwordInput || !passwordInput.value) {
        pwMsg = "Password is required.";
      }
      setError(passwordInput, passwordError, pwMsg);
      if (pwMsg && !firstInvalid) firstInvalid = passwordInput;

      if (firstInvalid) {
        showErrorBanner("Please enter your email address and password.");
        firstInvalid.focus();
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            email: emailVal,
            password: passwordInput.value
          })
        });
        const data = await res.json();
        if (!res.ok) {
          showErrorBanner(data.error || "Sign-in failed.");
          return;
        }
        if (data.user && data.user.role === "admin") {
          window.location.assign("admin.html");
        } else if (data.user && data.user.role === "student") {
          window.location.assign("student.html");
        } else if (data.user && data.user.role === "faculty") {
          window.location.assign("faculty.html");
        } else if (data.user && data.user.role === "company") {
          window.location.assign("company.html");
        } else if (data.user && data.user.role === "institution") {
          window.location.assign("institute.html");
        } else {
          window.location.assign("portal.html");
        }
      } catch {
        showErrorBanner("Could not reach the portal server. Try again when the server is running.");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  if (forgotForm) {
    forgotForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearBanners();
      const emailVal = forgotEmailInput ? forgotEmailInput.value.trim().toLowerCase() : "";
      let errMsg = "";
      if (!emailVal) {
        errMsg = "Registered email address is required.";
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        errMsg = "Enter a valid email address.";
      }
      setError(forgotEmailInput, forgotEmailError, errMsg);
      if (errMsg) {
        showErrorBanner(errMsg);
        if (forgotEmailInput) forgotEmailInput.focus();
        return;
      }

      if (forgotSubmitBtn) {
        forgotSubmitBtn.disabled = true;
        forgotSubmitBtn.textContent = "Sending reset link...";
      }
      try {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ email: emailVal })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showErrorBanner(data.error || "Unable to send password recovery email right now.");
          return;
        }
        showSuccessBanner(data.message || "If an active account matches that email address, a password reset link has been sent.");
      } catch {
        showErrorBanner("Could not reach the portal server. Try again when the server is running.");
      } finally {
        if (forgotSubmitBtn) {
          forgotSubmitBtn.disabled = false;
          forgotSubmitBtn.textContent = "Send reset link";
        }
      }
    });
  }

  if (resetForm) {
    resetForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearBanners();
      const npw = resetNewPwInput ? resetNewPwInput.value : "";
      const cpw = resetConfPwInput ? resetConfPwInput.value : "";
      let firstInvalid = null;

      let npwErr = "";
      if (!npw) npwErr = "New password is required.";
      else if (npw.length < 8) npwErr = "Password must be at least 8 characters long.";
      else if (!/[A-Za-z]/.test(npw) || !/\d/.test(npw)) npwErr = "Password must include both letters and at least one number.";
      setError(resetNewPwInput, resetNewPwError, npwErr);
      if (npwErr) firstInvalid = resetNewPwInput;

      let cpwErr = "";
      if (!cpw || npw !== cpw) cpwErr = "New password confirmation must match.";
      setError(resetConfPwInput, resetConfPwError, cpwErr);
      if (cpwErr && !firstInvalid) firstInvalid = resetConfPwInput;

      if (firstInvalid) {
        showErrorBanner("Please fix the highlighted password fields.");
        firstInvalid.focus();
        return;
      }

      if (resetSubmitBtn) {
        resetSubmitBtn.disabled = true;
        resetSubmitBtn.textContent = "Resetting password...";
      }
      try {
        const res = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            token: activeResetToken,
            newPassword: npw,
            confirmPassword: cpw
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const errs = data.errors || {};
          if (errs.newPassword) setError(resetNewPwInput, resetNewPwError, errs.newPassword);
          if (errs.confirmPassword) setError(resetConfPwInput, resetConfPwError, errs.confirmPassword);
          showErrorBanner(data.error || "Unable to reset password.");
          return;
        }
        activeResetToken = "";
        if (resetNewPwInput) resetNewPwInput.value = "";
        if (resetConfPwInput) resetConfPwInput.value = "";
        switchView("login", emailInput);
        showSuccessBanner(data.message || "Your password has been reset. You can now sign in with your new password.");
      } catch {
        showErrorBanner("Could not reach the portal server. Try again when the server is running.");
      } finally {
        if (resetSubmitBtn) {
          resetSubmitBtn.disabled = false;
          resetSubmitBtn.textContent = "Reset password";
        }
      }
    });
  }

  async function initQueryTokenModes() {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get("mode");
    const token = params.get("token") || "";
    if (!token) return;

    if (mode === "verify-email") {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      switchView("verify-email", verifyEmailLoginBtn);
      try {
        const res = await fetch("/api/account/email-change/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ token })
        });
        const data = await res.json();
        if (!res.ok) {
          if (verifyEmailStatusText) verifyEmailStatusText.textContent = "Status: Email Change Failed";
          showErrorBanner(data.error || "This email verification link is invalid or has expired.");
          return;
        }
        if (verifyEmailStatusText) verifyEmailStatusText.textContent = "Status: Email Updated";
        showSuccessBanner(data.message || "Your email address has been verified and updated.");
      } catch {
        if (verifyEmailStatusText) verifyEmailStatusText.textContent = "Status: Email Change Failed";
        showErrorBanner("Could not verify your email update. Try again when the server is running.");
      }
    } else if (mode === "reset-password") {
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      activeResetToken = token;
      switchView("reset", resetNewPwInput);
      try {
        const res = await fetch("/api/auth/reset-password/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ token })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.valid) {
          activeResetToken = "";
          if (resetSubmitBtn) resetSubmitBtn.hidden = true;
          showErrorBanner(data.error || "This password reset link is invalid or has expired.");
        }
      } catch {
        if (resetSubmitBtn) resetSubmitBtn.hidden = true;
        showErrorBanner("Could not validate your reset link right now. Try again when the server is running.");
      }
    }
  }

  initQueryTokenModes();
})();
