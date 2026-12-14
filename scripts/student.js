/* ==========================================================================
   Student Module Workspace Application
   Connected to /api/auth/me, /api/catalog, and /api/student/* endpoints.
   ========================================================================== */

(() => {
  const V = window.PortalValidation;

  const NAV_ITEMS = [
    { key: "overview", label: "Overview", icon: "home" },
    { key: "profile", label: "My Profile", icon: "user" },
    { key: "skills", label: "Skills & Certificates", icon: "award" },
    { key: "opportunities", label: "Opportunities", icon: "briefcase" },
    { key: "training", label: "Training", icon: "book" },
    { key: "applications", label: "Applications", icon: "file" },
    { key: "internships", label: "Internships", icon: "compass" },
    { key: "events", label: "Events & Collaboration", icon: "calendar" },
    { key: "portfolio", label: "Portfolio", icon: "layers" },
    { key: "notifications", label: "Notifications", icon: "bell" }
  ];

  const PAGE_META = {
    overview: {
      title: "Student Overview",
      subtitle: "Your next steps, profile progress, certificates, and institution-approved updates."
    },
    profile: {
      title: "My Profile & Documents",
      subtitle: "Manage your personal details, academic records, career preferences, projects, and uploaded documents."
    },
    skills: {
      title: "Skills & Certificates",
      subtitle: "Add skills with an accompanying certificate. No extra test, quiz, or endorsement is required."
    },
    opportunities: {
      title: "Approved Opportunities",
      subtitle: "Active jobs, internships, apprenticeships, and projects approved by your institution for student access."
    },
    training: {
      title: "Training Programs",
      subtitle: "Institution-approved free and transparently priced training programs for students."
    },
    applications: {
      title: "My Applications",
      subtitle: "Track your submitted applications and recruiter-provided status updates."
    },
    internships: {
      title: "My Internships",
      subtitle: "Follow active and completed internship milestones, mentor feedback, and completion records."
    },
    events: {
      title: "Events & Collaboration",
      subtitle: "Guest lectures, workshops, mentorship sessions, innovation challenges, and live projects approved for students."
    },
    portfolio: {
      title: "Digital Portfolio",
      subtitle: "Built from your verified and pending skills, education, projects, training, internships, and achievements."
    },
    notifications: {
      title: "Notifications",
      subtitle: "Status updates on verification, certificates, applications, registrations, and upcoming deadlines."
    },
    "account-settings": {
      title: "Account Settings",
      subtitle: "Update your sign-in email address with verification or change your account password."
    }
  };

  const state = {
    user: null,
    catalog: null,
    route: { view: "overview", id: null },
    profileTab: "details",
    unreadCount: 0,
    oppFilters: {
      q: "",
      type: "",
      mode: "",
      skill: "",
      eligibility: "",
      openOnly: false,
      sort: "newest"
    }
  };

  // DOM References
  const desktopNavList = document.getElementById("desktop-nav-list");
  const mobileNavList = document.getElementById("mobile-nav-list");
  const drawerBackdrop = document.getElementById("student-mobile-drawer");
  const drawerToggle = document.getElementById("student-drawer-toggle");
  const drawerCloseBtn = document.getElementById("drawer-close-btn");
  const drawerPanel = drawerBackdrop ? drawerBackdrop.querySelector(".drawer-panel") : null;

  const headerNotifBtn = document.getElementById("header-notifications-btn");
  const headerUnreadBadge = document.getElementById("header-unread-badge");
  const accountMenuBtn = document.getElementById("account-menu-btn");
  const accountMenuPanel = document.getElementById("account-menu-panel");
  const headerAvatar = document.getElementById("header-avatar");
  const headerStudentName = document.getElementById("header-student-name");
  const menuStudentName = document.getElementById("menu-student-name");
  const menuStudentEmail = document.getElementById("menu-student-email");
  const menuStudentInst = document.getElementById("menu-student-inst");
  const menuVerificationPill = document.getElementById("menu-verification-pill");
  const logoutBtn = document.getElementById("logout-btn");

  const breadcrumbsEl = document.getElementById("student-breadcrumbs");
  const pageTitleEl = document.getElementById("page-title");
  const pageSubtitleEl = document.getElementById("page-subtitle");
  const pageHeaderActions = document.getElementById("page-header-actions");
  const verificationGateBanner = document.getElementById("verification-gate-banner");
  const errorBanner = document.getElementById("student-error-banner");
  const successBanner = document.getElementById("student-success-banner");
  const viewRoot = document.getElementById("student-view-root");

  const modalBackdrop = document.getElementById("student-modal-backdrop");
  const modalDialog = modalBackdrop ? modalBackdrop.querySelector(".modal-dialog") : null;
  const modalTitle = document.getElementById("student-modal-title");
  const modalBody = document.getElementById("student-modal-body");
  const modalCloseBtn = document.getElementById("student-modal-close");
  let lastModalTrigger = null;

  // ---------- Utility & SVG Icon Helpers ----------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function createIconSvg(name, size) {
    const px = size || 17;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", String(px));
    svg.setAttribute("height", String(px));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const paths = {
      home: ["M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V9.5Z"],
      user: ["M20 21a8 8 0 0 0-16 0", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"],
      award: ["M12 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z", "M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"],
      briefcase: ["M2 7h20v14H2z", "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"],
      book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
      file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z", "M14 2v6h6", "M8 13h8", "M8 17h5"],
      compass: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12Z"],
      calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M3 6h18v14H3z"],
      layers: ["m12 2 10 5-10 5L2 7l10-5Z", "m2 12 10 5 10-5", "m2 17 10 5 10-5"],
      bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
      check: ["M22 11.08V12a10 10 0 1 1-5.93-9.14", "m9 11 3 3L22 4"],
      circle: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"],
      info: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 16v-4", "M12 8h.01"]
    };

    (paths[name] || paths.info).forEach((d) => {
      const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    });
    return svg;
  }

  function statusPill(status) {
    const span = el("span");
    const st = String(status || "");
    if (st === "Verified" || st === "Eligible" || st === "Selected" || st === "Completed" || st === "Approved" || st === "Registered") {
      span.className = "status-pill status-pill--verified";
    } else if (st === "Action Required" || st === "Needs correction" || st === "Awaiting information" || st === "Missing") {
      span.className = "status-pill status-pill--correction";
    } else if (st === "Rejected" || st === "Not eligible" || st === "Cancelled") {
      span.className = "status-pill status-pill--rejected";
    } else {
      span.className = "status-pill status-pill--pending";
    }
    span.textContent = st;
    return span;
  }

  function showError(msg) {
    if (!errorBanner) return;
    if (!msg) {
      errorBanner.hidden = true;
      errorBanner.textContent = "";
    } else {
      errorBanner.textContent = msg;
      errorBanner.hidden = false;
    }
  }

  function showSuccess(msg) {
    if (!successBanner) return;
    if (!msg) {
      successBanner.hidden = true;
      successBanner.textContent = "";
    } else {
      successBanner.textContent = msg;
      successBanner.hidden = false;
    }
  }

  function clearAlerts() {
    showError("");
    showSuccess("");
  }

  function formatDate(val) {
    if (!val) return "Not specified";
    const raw = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split("-").map(Number);
      const dt = new Date(y, m - 1, d);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
      }
    }
    if (/^\d{4}-\d{2}$/.test(raw)) {
      const [y, m] = raw.split("-").map(Number);
      const dt = new Date(y, m - 1, 1);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleDateString(undefined, { year: "numeric", month: "short" });
      }
    }
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function formatCgpaDisplay(cgpa, cgpaNotApplicable) {
    if (cgpaNotApplicable) return "Not applicable";
    if (cgpa === null || cgpa === undefined || cgpa === "") return "Not provided";
    const num = Number(cgpa);
    return Number.isNaN(num) ? String(cgpa) : num.toFixed(2);
  }

  function summarizeFieldErrors(errors, fallback) {
    const entries = Object.entries(errors || {}).filter(([, msg]) => typeof msg === "string" && msg.trim());
    if (entries.length === 0) return fallback || "Please fix the highlighted fields.";
    if (entries.length === 1) return entries[0][1];
    return `Please fix the highlighted fields: ${entries.slice(0, 3).map(([, msg]) => msg).join(" ")}`;
  }

  function formatDateTime(val) {
    if (!val) return "Not specified";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function formatFileSize(bytes) {
    if (!bytes && bytes !== 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  async function apiFetch(url, options) {
    const res = await fetch(url, {
      headers: { Accept: "application/json", ...(options && options.headers ? options.headers : {}) },
      ...options
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    if (res.status === 401) {
      window.location.assign("login.html");
      throw new Error("Authentication required.");
    }
    if (!res.ok) {
      const err = new Error(data.error || "Request failed.");
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function createEmptyState(title, desc, actionLabel, onAction) {
    const box = el("div", "empty-state");
    box.appendChild(el("h2", "empty-state__title", title));
    box.appendChild(el("p", "empty-state__desc", desc));
    if (actionLabel && onAction) {
      const btn = el("button", "btn btn--primary btn--sm", actionLabel);
      btn.type = "button";
      btn.addEventListener("click", onAction);
      box.appendChild(btn);
    }
    return box;
  }

  // ---------- Modal Helpers ----------
  function openModal(title, renderContent, triggerEl) {
    lastModalTrigger = triggerEl || document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = "";
    renderContent(modalBody);
    modalBackdrop.hidden = false;
    modalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    modalDialog.focus();
  }

  function closeModal() {
    modalBackdrop.hidden = true;
    modalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
    lastModalTrigger = null;
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeModal);
  if (modalBackdrop) {
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  // ---------- Form Helper Builders ----------
  function makeFormField(config) {
    const wrap = el("div", config.fullWidth ? "form-field form-grid__full" : "form-field");
    const label = el("label", "form-label");
    label.setAttribute("for", config.id);
    label.textContent = config.label + " ";
    if (config.required) {
      const req = el("span", "form-label__required", "*");
      req.setAttribute("aria-hidden", "true");
      label.appendChild(req);
    }
    wrap.appendChild(label);

    let input;
    if (config.type === "textarea") {
      input = el("textarea", "form-textarea");
    } else if (config.type === "select") {
      input = el("select", "form-select");
      (config.options || []).forEach((opt) => {
        const o = document.createElement("option");
        o.value = typeof opt === "string" ? opt : opt.value;
        o.textContent = typeof opt === "string" ? opt : opt.label;
        input.appendChild(o);
      });
    } else if (config.type === "file") {
      input = el("input", "file-input-control");
      input.type = "file";
      if (config.accept) input.accept = config.accept;
    } else {
      input = el("input", "form-input");
      input.type = config.type || "text";
      if (input.type === "tel") {
        input.inputMode = "numeric";
        input.maxLength = 10;
        input.pattern = "\\d{10}";
        if (!config.placeholder) input.placeholder = "10-digit number";
      } else if (input.type === "date") {
        input.min = "1900-01-01";
        input.max = "9999-12-31";
      }
    }

    input.id = config.id;
    input.name = config.name;
    if (config.required) input.required = true;
    if (config.placeholder) input.placeholder = config.placeholder;
    if (config.value !== undefined && config.value !== null && config.type !== "file") {
      input.value = String(config.value);
    }
    if (config.step) input.step = config.step;
    if (config.min !== undefined) input.min = String(config.min);
    if (config.max !== undefined) input.max = String(config.max);
    if (config.maxLength !== undefined) input.maxLength = config.maxLength;
    if (config.inputMode) input.inputMode = config.inputMode;
    if (config.pattern) input.pattern = config.pattern;
    if (config.disabled) input.disabled = true;

    const errId = `${config.id}-error`;
    const hintId = `${config.id}-hint`;
    const described = [];
    if (config.hint) described.push(hintId);
    described.push(errId);
    input.setAttribute("aria-describedby", described.join(" "));

    wrap.appendChild(input);

    if (Array.isArray(config.suggestions) && config.suggestions.length > 0 && config.type !== "textarea" && config.type !== "select") {
      const dl = document.createElement("datalist");
      dl.id = `${config.id}-list`;
      config.suggestions.forEach((s) => {
        const o = document.createElement("option");
        o.value = s;
        dl.appendChild(o);
      });
      input.setAttribute("list", dl.id);
      wrap.appendChild(dl);
    }

    if (config.hint) {
      const hint = el("span", "form-hint", config.hint);
      hint.id = hintId;
      wrap.appendChild(hint);
    }
    const err = el("span", "form-error");
    err.id = errId;
    err.hidden = true;
    wrap.appendChild(err);

    return { wrap, input, err };
  }

  function applyInlineErrors(form, errors) {
    form.querySelectorAll("[aria-invalid='true']").forEach((n) => n.removeAttribute("aria-invalid"));
    form.querySelectorAll(".form-error").forEach((n) => {
      n.hidden = true;
      n.textContent = "";
    });
    let firstInvalid = null;
    Object.entries(errors || {}).forEach(([fieldName, message]) => {
      const input = form.querySelector(`[name="${fieldName}"]`);
      const errEl = input ? document.getElementById(`${input.id}-error`) : null;
      if (input) input.setAttribute("aria-invalid", "true");
      if (errEl) {
        errEl.textContent = message;
        errEl.hidden = false;
      }
      if (input && !firstInvalid) firstInvalid = input;
    });
    if (firstInvalid) firstInvalid.focus();
  }

  // ---------- Navigation & Chrome ----------
  function parseHash() {
    const raw = window.location.hash.replace(/^#\/?/, "");
    if (!raw) return { view: "overview", id: null };
    const [view, ...rest] = raw.split("/");
    const valid = NAV_ITEMS.some((n) => n.key === view) || view === "account-settings";
    return {
      view: valid ? view : "overview",
      id: rest.length > 0 ? decodeURIComponent(rest.join("/")) : null
    };
  }

  function navigateTo(view, id) {
    const targetHash = id ? `#/${view}/${encodeURIComponent(id)}` : `#/${view}`;
    if (window.location.hash === targetHash) {
      renderCurrentRoute();
    } else {
      window.location.hash = targetHash;
    }
    closeMobileDrawer();
    closeAccountMenu();
  }

  function renderNavLists() {
    [desktopNavList, mobileNavList].forEach((listEl) => {
      if (!listEl) return;
      listEl.innerHTML = "";
      NAV_ITEMS.forEach((item) => {
        const li = document.createElement("li");
        const btn = el("button", "nav-link");
        btn.type = "button";
        btn.dataset.nav = item.key;
        if (state.route.view === item.key) {
          btn.setAttribute("aria-current", "page");
        }
        const left = el("span", "nav-link__left");
        left.appendChild(createIconSvg(item.icon, 17));
        left.appendChild(el("span", "", item.label));
        btn.appendChild(left);

        if (item.key === "notifications" && state.unreadCount > 0) {
          btn.appendChild(el("span", "nav-link__pill", String(state.unreadCount)));
        }

        btn.addEventListener("click", () => navigateTo(item.key));
        li.appendChild(btn);
        listEl.appendChild(li);
      });
    });

    if (headerUnreadBadge) {
      headerUnreadBadge.textContent = String(state.unreadCount);
      headerUnreadBadge.hidden = state.unreadCount <= 0;
    }
  }

  function updateHeaderAndGate() {
    const u = state.user;
    if (!u) return;
    const initial = (u.fullName || u.email || "S").trim().charAt(0).toUpperCase();
    headerAvatar.textContent = initial;
    headerStudentName.textContent = u.fullName || u.email;
    if (accountMenuBtn) {
      accountMenuBtn.setAttribute("aria-label", `${u.fullName || u.email} account menu`);
    }
    menuStudentName.textContent = u.fullName || u.email;
    menuStudentEmail.textContent = u.email;
    menuStudentInst.textContent = [u.institutionName, u.enrollmentNumber].filter(Boolean).join(" · ");
    menuVerificationPill.className = statusPill(u.verificationStatus).className;
    menuVerificationPill.textContent = u.verificationStatus;

    if (u.verificationStatus !== "Verified") {
      verificationGateBanner.hidden = false;
      verificationGateBanner.innerHTML = "";
      const icon = createIconSvg("info", 18);
      icon.classList.add("notice-banner__icon");
      verificationGateBanner.appendChild(icon);
      const textWrap = el("div");
      const strong = el("strong", "", `Institutional verification status: ${u.verificationStatus}. `);
      textWrap.appendChild(strong);
      const statusMsg =
        u.verificationStatus === "Rejected" || u.verificationStatus === "Needs correction"
          ? "Review any verifier feedback in My Profile, update your profile details, and resend your profile for institutional approval."
          : "You can complete your profile, upload academic documents, and attach skill certificates now. Access to institution-approved opportunities, training registrations, and student events is unlocked once your institution verifies your affiliation.";
      textWrap.appendChild(document.createTextNode(statusMsg));
      verificationGateBanner.appendChild(textWrap);
    } else {
      verificationGateBanner.hidden = true;
    }
  }

  function renderPageChrome(extraBreadcrumbLabel) {
    const meta = PAGE_META[state.route.view] || PAGE_META.overview;
    pageTitleEl.textContent = meta.title;
    pageSubtitleEl.textContent = meta.subtitle;
    pageHeaderActions.innerHTML = "";

    breadcrumbsEl.innerHTML = "";
    const rootLink = el("button", "", "Student Workspace");
    rootLink.type = "button";
    rootLink.addEventListener("click", () => navigateTo("overview"));
    breadcrumbsEl.appendChild(rootLink);
    breadcrumbsEl.appendChild(el("span", "", "/"));

    if (extraBreadcrumbLabel) {
      const sectionBtn = el("button", "", meta.title);
      sectionBtn.type = "button";
      sectionBtn.addEventListener("click", () => navigateTo(state.route.view));
      breadcrumbsEl.appendChild(sectionBtn);
      breadcrumbsEl.appendChild(el("span", "", "/"));
      breadcrumbsEl.appendChild(el("span", "", extraBreadcrumbLabel));
    } else {
      breadcrumbsEl.appendChild(el("span", "", meta.title));
    }
  }

  // Mobile Drawer & Account Menu Events
  function openMobileDrawer() {
    if (!drawerBackdrop || !drawerToggle) return;
    drawerBackdrop.hidden = false;
    drawerBackdrop.setAttribute("aria-hidden", "false");
    drawerToggle.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
    if (drawerPanel) drawerPanel.focus();
  }

  function closeMobileDrawer() {
    if (!drawerBackdrop || !drawerToggle || drawerBackdrop.hidden) return;
    drawerBackdrop.hidden = true;
    drawerBackdrop.setAttribute("aria-hidden", "true");
    drawerToggle.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  }

  function closeAccountMenu() {
    if (!accountMenuPanel || !accountMenuBtn) return;
    accountMenuPanel.hidden = true;
    accountMenuBtn.setAttribute("aria-expanded", "false");
  }

  if (drawerToggle) {
    drawerToggle.addEventListener("click", () => {
      if (drawerBackdrop.hidden) openMobileDrawer();
      else closeMobileDrawer();
    });
  }
  if (drawerCloseBtn) drawerCloseBtn.addEventListener("click", closeMobileDrawer);
  if (drawerBackdrop) {
    drawerBackdrop.addEventListener("click", (e) => {
      if (e.target === drawerBackdrop) closeMobileDrawer();
    });
  }

  if (headerNotifBtn) {
    headerNotifBtn.addEventListener("click", () => navigateTo("notifications"));
  }

  if (accountMenuBtn && accountMenuPanel) {
    accountMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const opening = accountMenuPanel.hidden;
      accountMenuPanel.hidden = !opening;
      accountMenuBtn.setAttribute("aria-expanded", String(opening));
    });
    accountMenuPanel.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAccountMenu();
        navigateTo(btn.getAttribute("data-nav"));
      });
    });
    document.addEventListener("click", (e) => {
      if (!accountMenuPanel.hidden && !accountMenuPanel.contains(e.target) && e.target !== accountMenuBtn) {
        closeAccountMenu();
      }
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.assign("login.html");
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modalBackdrop && !modalBackdrop.hidden) closeModal();
      else if (drawerBackdrop && !drawerBackdrop.hidden) closeMobileDrawer();
      else if (accountMenuPanel && !accountMenuPanel.hidden) closeAccountMenu();
    }
  });

  // ========================================================================
  // VIEW 1: OVERVIEW
  // ========================================================================
  async function renderOverview() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading overview...</div>`;
    try {
      const data = await apiFetch("/api/student/overview");
      state.unreadCount = data.unreadNotificationsCount || 0;
      renderNavLists();

      const container = el("div");
      container.style.display = "flex";
      container.style.flexDirection = "column";
      container.style.gap = "var(--space-5)";

      // 1. Profile Completion & Next Actions Checklist
      const checklistPanel = el("section", "panel");
      const chHead = el("div", "panel__header");
      chHead.appendChild(el("h2", "panel__title", "What to do next"));
      const incompleteCount = (data.profileChecklist || []).filter((i) => !i.done).length;
      chHead.appendChild(
        el(
          "span",
          "chip " + (incompleteCount === 0 ? "chip--mint" : ""),
          incompleteCount === 0
            ? "All onboarding steps complete"
            : `${incompleteCount} step${incompleteCount === 1 ? "" : "s"} remaining`
        )
      );
      checklistPanel.appendChild(chHead);

      const ul = el("ul", "checklist");
      (data.profileChecklist || []).forEach((item) => {
        const li = el("li", "checklist__item" + (item.done ? " checklist__item--done" : ""));
        const left = el("div", "checklist__left");
        const icon = createIconSvg(item.done ? "check" : "circle", 18);
        icon.classList.add("checklist__icon");
        left.appendChild(icon);
        const text = el("div");
        text.appendChild(el("strong", "", item.label));
        text.appendChild(el("div", "item-card__subtitle", item.detail));
        left.appendChild(text);
        li.appendChild(left);

        if (!item.done) {
          const btn = el("button", "btn btn--secondary btn--sm", "Continue");
          btn.type = "button";
          btn.addEventListener("click", () => navigateTo(item.targetView));
          li.appendChild(btn);
        } else {
          li.appendChild(statusPill("Completed"));
        }
        ul.appendChild(li);
      });
      checklistPanel.appendChild(ul);
      container.appendChild(checklistPanel);

      // 2. Certificates & Documents Needing Attention + Application Updates
      const midGrid = el("div", "grid-2");

      const certPanel = el("section", "panel");
      const certHead = el("div", "panel__header");
      certHead.appendChild(el("h2", "panel__title", "Certificates & documents"));
      const goSkills = el("button", "text-action", "Manage skills");
      goSkills.type = "button";
      goSkills.addEventListener("click", () => navigateTo("skills"));
      certHead.appendChild(goSkills);
      certPanel.appendChild(certHead);

      const attentionItems = [
        ...(data.skillsAttention || []).map((s) => ({
          title: `${s.skillName} (${s.certificateTitle})`,
          status: s.verificationStatus,
          note: s.actionReason || "Awaiting verification review.",
          view: "skills"
        })),
        ...(data.documentsAttention || []).map((d) => ({
          title: `${d.title} (${d.documentType})`,
          status: d.status,
          note: d.actionReason || "Document verification status.",
          view: "profile"
        }))
      ];

      if (attentionItems.length === 0) {
        certPanel.appendChild(
          createEmptyState(
            "No pending certificate or document actions",
            "Add skills with certificates or upload academic documents so they are ready for opportunity applications.",
            "Add skill with certificate",
            () => navigateTo("skills")
          )
        );
      } else {
        const list = el("div", "grid-cards");
        attentionItems.forEach((it) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", it.title));
          info.appendChild(el("p", "item-card__subtitle", it.note));
          top.appendChild(info);
          top.appendChild(statusPill(it.status));
          card.appendChild(top);
          const act = el("button", "text-action", "Open");
          act.type = "button";
          act.addEventListener("click", () => navigateTo(it.view));
          card.appendChild(act);
          list.appendChild(card);
        });
        certPanel.appendChild(list);
      }
      midGrid.appendChild(certPanel);

      const appPanel = el("section", "panel");
      const appHead = el("div", "panel__header");
      appHead.appendChild(el("h2", "panel__title", "Application status updates"));
      const goApps = el("button", "text-action", "All applications");
      goApps.type = "button";
      goApps.addEventListener("click", () => navigateTo("applications"));
      appHead.appendChild(goApps);
      appPanel.appendChild(appHead);

      if (!data.recentApplications || data.recentApplications.length === 0) {
        appPanel.appendChild(
          createEmptyState(
            "No applications submitted yet",
            "Browse institution-approved opportunities and apply once you meet mandatory criteria.",
            "Browse opportunities",
            () => navigateTo("opportunities")
          )
        );
      } else {
        const list = el("div", "grid-cards");
        data.recentApplications.forEach((a) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", a.opportunityTitle));
          info.appendChild(el("p", "item-card__subtitle", `${a.companyName}${a.opportunityType ? ` · ${a.opportunityType}` : ""}`));
          top.appendChild(info);
          top.appendChild(statusPill(a.status));
          card.appendChild(top);
          card.appendChild(el("div", "item-card__subtitle", `Updated ${formatDateTime(a.updatedAt || a.submittedAt)}`));
          list.appendChild(card);
        });
        appPanel.appendChild(list);
      }
      midGrid.appendChild(appPanel);
      container.appendChild(midGrid);

      // 3. Approved Opportunities & Upcoming Training / Internships / Events
      const oppPanel = el("section", "panel");
      const oppHead = el("div", "panel__header");
      oppHead.appendChild(el("h2", "panel__title", "Institution-approved opportunities"));
      const goOpp = el("button", "text-action", "Explore all");
      goOpp.type = "button";
      goOpp.addEventListener("click", () => navigateTo("opportunities"));
      oppHead.appendChild(goOpp);
      oppPanel.appendChild(oppHead);

      if (data.verificationStatus !== "Verified") {
        oppPanel.appendChild(
          createEmptyState(
            "Awaiting institutional verification",
            "Approved opportunities for your institution will appear here after your institution verifies your student account.",
            "Review my profile",
            () => navigateTo("profile")
          )
        );
      } else if (!data.relevantOpportunities || data.relevantOpportunities.length === 0) {
        oppPanel.appendChild(
          createEmptyState(
            "No approved opportunities available right now",
            "Your institution has not approved any active student opportunities yet. Check back or explore training and events.",
            "View training programs",
            () => navigateTo("training")
          )
        );
      } else {
        const grid = el("div", "grid-cards grid-cards--2");
        data.relevantOpportunities.forEach((opp) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const left = el("div");
          left.appendChild(el("h3", "item-card__title", opp.title));
          left.appendChild(el("p", "item-card__subtitle", `${opp.companyName} · ${opp.type} · ${opp.deliveryMode || ""}`));
          top.appendChild(left);
          top.appendChild(statusPill(opp.eligibilityAssessment.status));
          card.appendChild(top);
          card.appendChild(el("div", "item-card__subtitle", `Skills match: ${opp.skillMatch.summary}`));
          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", opp.deadline ? `Deadline: ${formatDate(opp.deadline)}` : "Open"));
          const btn = el("button", "btn btn--secondary btn--sm", "View details");
          btn.type = "button";
          btn.addEventListener("click", () => navigateTo("opportunities", opp.id));
          foot.appendChild(btn);
          card.appendChild(foot);
          grid.appendChild(card);
        });
        oppPanel.appendChild(grid);
      }
      container.appendChild(oppPanel);

      const bottomGrid = el("div", "grid-2");

      // Trainings & Internships
      const trPanel = el("section", "panel");
      const trHead = el("div", "panel__header");
      trHead.appendChild(el("h2", "panel__title", "Training & internships"));
      const goTr = el("button", "text-action", "Open training");
      goTr.type = "button";
      goTr.addEventListener("click", () => navigateTo("training"));
      trHead.appendChild(goTr);
      trPanel.appendChild(trHead);

      if ((!data.upcomingTrainings || data.upcomingTrainings.length === 0) && (!data.activeInternships || data.activeInternships.length === 0)) {
        trPanel.appendChild(
          createEmptyState(
            "No upcoming training or active internships",
            "Approved training programs and selected internships will appear here.",
            "Browse training",
            () => navigateTo("training")
          )
        );
      } else {
        const list = el("div", "grid-cards");
        (data.activeInternships || []).forEach((i) => {
          const c = el("article", "item-card item-card--muted");
          const t = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", `Internship: ${i.title}`));
          info.appendChild(el("p", "item-card__subtitle", i.companyName));
          t.appendChild(info);
          t.appendChild(statusPill(i.progressStatus));
          c.appendChild(t);
          const btn = el("button", "text-action", "View internship");
          btn.type = "button";
          btn.addEventListener("click", () => navigateTo("internships", i.id));
          c.appendChild(btn);
          list.appendChild(c);
        });
        (data.upcomingTrainings || []).forEach((tr) => {
          const c = el("article", "item-card item-card--muted");
          const t = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", tr.title));
          info.appendChild(el("p", "item-card__subtitle", `${tr.companyName} · ${tr.priceDisplay}`));
          t.appendChild(info);
          t.appendChild(statusPill(tr.myRegistration ? tr.myRegistration.status : "Open"));
          c.appendChild(t);
          list.appendChild(c);
        });
        trPanel.appendChild(list);
      }
      bottomGrid.appendChild(trPanel);

      // Events
      const evPanel = el("section", "panel");
      const evHead = el("div", "panel__header");
      evHead.appendChild(el("h2", "panel__title", "Upcoming student events"));
      const goEv = el("button", "text-action", "Open events");
      goEv.type = "button";
      goEv.addEventListener("click", () => navigateTo("events"));
      evHead.appendChild(goEv);
      evPanel.appendChild(evHead);

      if (!data.upcomingEvents || data.upcomingEvents.length === 0) {
        evPanel.appendChild(
          createEmptyState(
            "No upcoming approved events",
            "Student-facing guest lectures, workshops, mentorships, and innovation challenges approved by your institution will appear here.",
            "Check events",
            () => navigateTo("events")
          )
        );
      } else {
        const list = el("div", "grid-cards");
        data.upcomingEvents.forEach((ev) => {
          const c = el("article", "item-card item-card--muted");
          const t = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", ev.title));
          info.appendChild(el("p", "item-card__subtitle", `${ev.type || "Event"} · ${formatDateTime(ev.dateTime)}`));
          t.appendChild(info);
          t.appendChild(statusPill(ev.myRegistration ? ev.myRegistration.status : "Approved"));
          c.appendChild(t);
          list.appendChild(c);
        });
        evPanel.appendChild(list);
      }
      bottomGrid.appendChild(evPanel);
      container.appendChild(bottomGrid);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(container);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load overview.");
    }
  }

  // ========================================================================
  // VIEW 2: MY PROFILE & DOCUMENTS
  // ========================================================================
  async function renderProfile() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading profile and documents...</div>`;
    try {
      const data = await apiFetch("/api/student/profile");
      const u = data.user;
      const p = data.profile;
      const docs = data.documents || [];
      const uploadCfg = data.uploadConfig;
      const docTypes = data.documentTypes || [];
      const history = data.verificationHistory || [];
      const isVerified = u.verificationStatus === "Verified";
      const canResubmit = u.verificationStatus === "Rejected" || u.verificationStatus === "Needs correction";

      const wrap = el("div");
      const tabs = el("div", "subnav-tabs");
      tabs.setAttribute("role", "tablist");
      const tabDefs = [
        { key: "details", label: "Personal, Academic & Preferences" },
        { key: "education", label: `Education (${(p.education || []).length})` },
        { key: "experience", label: `Projects & Experience (${(p.experienceAndProjects || []).length})` },
        { key: "achievements", label: `Achievements (${(p.achievements || []).length})` },
        { key: "documents", label: `Documents (${docs.length})` }
      ];
      tabDefs.forEach((t) => {
        const btn = el("button", "subnav-tab", t.label);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(state.profileTab === t.key));
        btn.addEventListener("click", () => {
          state.profileTab = t.key;
          clearAlerts();
          renderProfile();
        });
        tabs.appendChild(btn);
      });
      wrap.appendChild(tabs);

      const panel = el("section", "panel");

      if (state.profileTab === "details") {
        const summaryCard = el("div", "panel panel--lavender");
        summaryCard.style.marginBottom = "var(--space-5)";
        const sumHdr = el("div", "panel__header");
        const sumTitleWrap = el("div");
        sumTitleWrap.appendChild(el("h2", "panel__title", u.fullName || "Student Profile"));
        sumTitleWrap.appendChild(
          el(
            "p",
            "item-card__subtitle",
            isVerified
              ? "Institution and roll or enrollment number are locked to your verified institutional registration record."
              : "Your institution affiliation is locked. While verification is pending or rejected, you can correct your profile details (including roll number) and resend for approval."
          )
        );
        sumHdr.appendChild(sumTitleWrap);
        sumHdr.appendChild(statusPill(u.verificationStatus));
        summaryCard.appendChild(sumHdr);

        if (canResubmit && history.length > 0 && history[0].reason) {
          const revBanner = el("div", "notice-banner notice-banner--lavender");
          revBanner.style.marginTop = "var(--space-3)";
          revBanner.textContent = `Latest reviewer note (${history[0].outcome}): ${history[0].reason}`;
          summaryCard.appendChild(revBanner);
        }

        const sumMeta = el("div", "meta-grid");
        const addSumMeta = (lbl, val) => {
          const item = el("div");
          item.appendChild(el("strong", "", `${lbl}: `));
          item.appendChild(document.createTextNode(val || "Not provided"));
          sumMeta.appendChild(item);
        };
        addSumMeta("Institution", u.institutionName);
        addSumMeta("Roll / Enrollment No.", u.enrollmentNumber);
        addSumMeta("Email", u.email);
        addSumMeta("Current CGPA", formatCgpaDisplay(p.cgpa, p.cgpaNotApplicable));
        addSumMeta("Available From", p.availability || "Optional (not set)");
        summaryCard.appendChild(sumMeta);
        panel.appendChild(summaryCard);

        const form = el("form", "auth-form");
        form.noValidate = true;
        const grid = el("div", "form-grid form-grid--2col");

        const cgpaField = makeFormField({
          id: "prof-cgpa",
          name: "cgpa",
          label: "Current CGPA (greater than 1, up to 10)",
          type: "number",
          required: !p.cgpaNotApplicable,
          step: "0.01",
          min: 1.01,
          max: 10,
          value: !p.cgpaNotApplicable && p.cgpa !== null && p.cgpa !== undefined ? p.cgpa : "",
          disabled: Boolean(p.cgpaNotApplicable),
          hint: "Required when CGPA applies (must be greater than 1 and up to 10; do not enter 0 for N/A). Check 'CGPA does not apply' below if not applicable."
        });

        const cgpaNaWrap = el("label", "checkbox-row");
        cgpaNaWrap.style.marginTop = "var(--space-2)";
        const cgpaNaCb = document.createElement("input");
        cgpaNaCb.type = "checkbox";
        cgpaNaCb.id = "prof-cgpaNotApplicable";
        cgpaNaCb.name = "cgpaNotApplicable";
        cgpaNaCb.checked = Boolean(p.cgpaNotApplicable);
        cgpaNaWrap.appendChild(cgpaNaCb);
        cgpaNaWrap.appendChild(el("span", "", "CGPA does not apply to my program or current academic stage"));
        cgpaField.wrap.insertBefore(cgpaNaWrap, cgpaField.err);

        const syncCgpaControl = () => {
          const isNa = cgpaNaCb.checked;
          cgpaField.input.disabled = isNa;
          cgpaField.input.required = !isNa;
          if (isNa) {
            cgpaField.input.value = "";
            cgpaField.input.removeAttribute("aria-invalid");
            cgpaField.err.hidden = true;
            cgpaField.err.textContent = "";
          }
          const reqStar = cgpaField.wrap.querySelector(".form-label__required");
          if (reqStar) reqStar.hidden = isNa;
        };
        cgpaNaCb.addEventListener("change", syncCgpaControl);
        syncCgpaControl();

        const eduNaField = el("div", "form-field form-grid__full");
        const eduNaWrap = el("label", "checkbox-row");
        const eduNaCb = document.createElement("input");
        eduNaCb.type = "checkbox";
        eduNaCb.id = "prof-educationNotApplicable";
        eduNaCb.name = "educationNotApplicable";
        eduNaCb.checked = Boolean(p.educationNotApplicable);
        eduNaWrap.appendChild(eduNaCb);
        eduNaWrap.appendChild(
          el("span", "", "Additional post-registration education records are not applicable to me (optional Education tab)")
        );
        eduNaField.appendChild(eduNaWrap);

        const fields = [
          makeFormField({ id: "prof-fullName", name: "fullName", label: "Full Name", required: true, value: u.fullName }),
          makeFormField({
            id: "prof-enrollmentNumber",
            name: "enrollmentNumber",
            label: "Roll / Enrollment Number",
            required: true,
            value: u.enrollmentNumber || "",
            disabled: isVerified,
            hint: isVerified ? "Locked after institutional verification." : "Digits only (can be corrected before approval or after rejection)."
          }),
          makeFormField({ id: "prof-phone", name: "phone", label: "Phone Number", required: true, type: "tel", value: u.phone, hint: "Enter a 10-digit phone number (digits only)." }),
          makeFormField({
            id: "prof-department",
            name: "department",
            label: "Department",
            required: true,
            value: u.department,
            suggestions: state.catalog ? state.catalog.departments : []
          }),
          makeFormField({
            id: "prof-program",
            name: "program",
            label: "Course or Program",
            required: true,
            value: u.program,
            suggestions: state.catalog ? state.catalog.courses : []
          }),
          makeFormField({
            id: "prof-studyYear",
            name: "studyYear",
            label: "Study Year",
            required: true,
            value: u.studyYear,
            suggestions: state.catalog ? state.catalog.studyYears : []
          }),
          cgpaField,
          makeFormField({
            id: "prof-city",
            name: "city",
            label: "Current City / Location (optional)",
            value: p.city
          }),
          makeFormField({
            id: "prof-availability",
            name: "availability",
            label: "Available From (optional)",
            placeholder: "e.g. May 2027 (6 months)",
            value: p.availability,
            hint: "Optional. Does not block profile completion, browsing, or applications unless a specific opportunity requires it."
          }),
          makeFormField({
            id: "prof-headline",
            name: "headline",
            label: "Profile Headline (optional)",
            fullWidth: true,
            placeholder: "e.g. Third-year B.Tech Computer Science student focusing on embedded systems",
            value: p.headline
          }),
          makeFormField({
            id: "prof-bio",
            name: "bio",
            label: "About / Career Summary (optional)",
            type: "textarea",
            fullWidth: true,
            value: p.bio
          }),
          makeFormField({
            id: "prof-interests",
            name: "interests",
            label: "Academic & Technical Interests (optional)",
            fullWidth: true,
            placeholder: "Comma-separated (e.g. Data Engineering, Cloud Architecture, Robotics)",
            value: (p.interests || []).join(", "),
            hint: "Separate multiple interests with commas."
          }),
          makeFormField({
            id: "prof-preferredRoles",
            name: "preferredRoles",
            label: "Preferred Opportunity Roles (optional)",
            placeholder: "Comma-separated (e.g. Software Intern, QA Trainee)",
            value: (p.preferredRoles || []).join(", ")
          }),
          makeFormField({
            id: "prof-preferredLocations",
            name: "preferredLocations",
            label: "Preferred Locations (optional)",
            placeholder: "Comma-separated (e.g. Bengaluru, Remote)",
            value: (p.preferredLocations || []).join(", ")
          }),
          makeFormField({
            id: "prof-preferredModes",
            name: "preferredModes",
            label: "Preferred Work / Delivery Modes (optional)",
            fullWidth: true,
            placeholder: "Comma-separated (e.g. Remote, Hybrid, On-site)",
            value: (p.preferredModes || []).join(", ")
          }),
          makeFormField({
            id: "prof-linkedinUrl",
            name: "linkedinUrl",
            label: "LinkedIn or External Profile URL (optional)",
            type: "url",
            placeholder: "https://...",
            value: p.linkedinUrl
          }),
          makeFormField({
            id: "prof-githubUrl",
            name: "githubUrl",
            label: "GitHub or Work Showcase URL (optional)",
            type: "url",
            placeholder: "https://...",
            value: p.githubUrl
          })
        ];

        fields.forEach((f) => grid.appendChild(f.wrap));
        grid.appendChild(eduNaField);
        form.appendChild(grid);

        const actions = el("div", "btn-row");
        const saveBtn = el("button", canResubmit ? "btn btn--secondary" : "btn btn--primary", canResubmit ? "Save changes only" : "Save profile");
        saveBtn.type = "button";
        actions.appendChild(saveBtn);
        let resendBtn = null;
        if (canResubmit) {
          resendBtn = el("button", "btn btn--primary", "Save changes & resend for approval");
          resendBtn.type = "button";
          actions.appendChild(resendBtn);
        }
        form.appendChild(actions);

        async function submitStudentProfile(resubmitForApproval) {
          clearAlerts();
          const fd = new FormData(form);
          const payload = {};
          fd.forEach((v, k) => {
            payload[k] = typeof v === "string" ? v : "";
          });
          if (!isVerified) {
            payload.enrollmentNumber = form.querySelector("#prof-enrollmentNumber")?.value || "";
          }
          payload.cgpaNotApplicable = cgpaNaCb.checked;
          payload.educationNotApplicable = eduNaCb.checked;
          payload.resubmitForApproval = Boolean(resubmitForApproval);
          if (cgpaNaCb.checked) payload.cgpa = "";
          const check = V.validateStudentProfileUpdate(payload, { lockRollNumber: isVerified });
          if (!check.valid) {
            showError(summarizeFieldErrors(check.errors, "Please fix the highlighted profile fields."));
            applyInlineErrors(form, check.errors);
            return;
          }
          saveBtn.disabled = true;
          if (resendBtn) resendBtn.disabled = true;
          try {
            const res = await apiFetch("/api/student/profile", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            state.user = res.user;
            updateHeaderAndGate();
            showSuccess(res.message || "Profile saved.");
            await renderProfile();
          } catch (err) {
            const fieldErrs = (err.data && err.data.errors) || {};
            showError(summarizeFieldErrors(fieldErrs, err.message || "Unable to save profile."));
            if (Object.keys(fieldErrs).length > 0) applyInlineErrors(form, fieldErrs);
          } finally {
            saveBtn.disabled = false;
            if (resendBtn) resendBtn.disabled = false;
          }
        }

        form.addEventListener("submit", (e) => {
          e.preventDefault();
          submitStudentProfile(canResubmit);
        });
        saveBtn.addEventListener("click", () => submitStudentProfile(false));
        if (resendBtn) resendBtn.addEventListener("click", () => submitStudentProfile(true));

        panel.appendChild(form);

        if (history.length > 0) {
          const histCard = el("div", "panel");
          histCard.style.marginTop = "var(--space-5)";
          histCard.appendChild(el("h3", "panel__title", "Verification Decision History"));
          const ul = el("ul", "company-list-compact");
          ul.style.marginTop = "var(--space-3)";
          history.forEach((h) => {
            const li = el("li", "company-list-compact__item");
            const left = el("div");
            left.appendChild(el("strong", "", `${h.outcome} — ${h.decidedByName || h.decidedByRole}`));
            left.appendChild(el("div", "item-card__subtitle", `${formatDateTime(h.decidedAt)}${h.reason ? ` · ${h.reason}` : ""}`));
            li.appendChild(left);
            ul.appendChild(li);
          });
          histCard.appendChild(ul);
          panel.appendChild(histCard);
        }
      } else if (state.profileTab === "education") {
        panel.appendChild(el("h2", "panel__title", "Education Records (Optional)"));
        panel.appendChild(
          el(
            "p",
            "item-card__subtitle",
            "Adding prior or additional education records is optional. Configure which fields apply to your entry below."
          )
        );

        const eduOptNotice = el("div", "notice-banner notice-banner--lavender");
        eduOptNotice.style.marginTop = "var(--space-3)";
        eduOptNotice.style.marginBottom = "var(--space-4)";
        eduOptNotice.appendChild(createIconSvg("info", 17));
        const eduOptWrap = el("div");
        eduOptWrap.style.display = "flex";
        eduOptWrap.style.flexWrap = "wrap";
        eduOptWrap.style.alignItems = "center";
        eduOptWrap.style.justifyContent = "space-between";
        eduOptWrap.style.gap = "var(--space-3)";
        eduOptWrap.style.width = "100%";
        eduOptWrap.appendChild(
          el(
            "span",
            "",
            p.educationNotApplicable
              ? "Additional education records are marked as not applicable. You can still add records anytime."
              : "You can complete your profile without adding education records here if none apply."
          )
        );
        const toggleEduNaBtn = el(
          "button",
          "btn btn--secondary btn--sm",
          p.educationNotApplicable ? "Mark education records applicable" : "Education records not applicable"
        );
        toggleEduNaBtn.type = "button";
        toggleEduNaBtn.addEventListener("click", async () => {
          clearAlerts();
          toggleEduNaBtn.disabled = true;
          try {
            const updatePayload = {
              fullName: u.fullName,
              phone: u.phone,
              department: u.department,
              program: u.program,
              studyYear: u.studyYear,
              headline: p.headline || "",
              bio: p.bio || "",
              city: p.city || "",
              availability: p.availability || "",
              cgpa: p.cgpaNotApplicable ? "" : (p.cgpa !== null && p.cgpa !== undefined ? p.cgpa : ""),
              cgpaNotApplicable: Boolean(p.cgpaNotApplicable),
              educationNotApplicable: !p.educationNotApplicable,
              interests: p.interests || [],
              preferredRoles: p.preferredRoles || [],
              preferredLocations: p.preferredLocations || [],
              preferredModes: p.preferredModes || [],
              linkedinUrl: p.linkedinUrl || "",
              githubUrl: p.githubUrl || ""
            };
            if (!updatePayload.cgpaNotApplicable && (updatePayload.cgpa === "" || updatePayload.cgpa === null)) {
              updatePayload.cgpaNotApplicable = true;
            }
            await apiFetch("/api/student/profile", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(updatePayload)
            });
            showSuccess(
              !p.educationNotApplicable
                ? "Marked additional education records as not applicable."
                : "Additional education records enabled."
            );
            await renderProfile();
          } catch (err) {
            showError(err.message || "Unable to update education preference.");
          } finally {
            toggleEduNaBtn.disabled = false;
          }
        });
        eduOptWrap.appendChild(toggleEduNaBtn);
        eduOptNotice.appendChild(eduOptWrap);
        panel.appendChild(eduOptNotice);

        const form = el("form", "auth-form");
        form.style.marginTop = "var(--space-4)";
        form.noValidate = true;

        // Configurable optional field toggles
        const cfgBox = el("div", "notice-banner notice-banner--mint");
        cfgBox.style.marginBottom = "var(--space-4)";
        cfgBox.style.flexDirection = "column";
        cfgBox.style.alignItems = "flex-start";
        cfgBox.style.gap = "var(--space-2)";
        cfgBox.appendChild(el("strong", "", "Configure fields for this education record (Required: Degree, Institution, Start Year)"));
        const cfgRow = el("div", "btn-row");
        const mkCfg = (id, labelTxt, checked) => {
          const lbl = el("label", "checkbox-row");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.id = id;
          cb.checked = checked;
          lbl.appendChild(cb);
          lbl.appendChild(el("span", "", labelTxt));
          cfgRow.appendChild(lbl);
          return cb;
        };
        const showFieldCb = mkCfg("edu-cfg-field", "Include Field of Study (optional)", true);
        const showGradeCb = mkCfg("edu-cfg-grade", "Include Grade / Score (optional)", true);
        const ongoingCb = mkCfg("edu-isOngoing", "Currently studying here (End Year = Present)", false);
        cfgBox.appendChild(cfgRow);
        form.appendChild(cfgBox);

        const grid = el("div", "form-grid form-grid--2col");
        const fDeg = makeFormField({ id: "edu-degree", name: "degree", label: "Degree / Qualification", required: true, placeholder: "e.g. B.Tech Computer Science" });
        const fInst = makeFormField({ id: "edu-inst", name: "institution", label: "School or Institution", required: true });
        const fField = makeFormField({ id: "edu-field", name: "fieldOfStudy", label: "Field of Study (optional)", placeholder: "e.g. Artificial Intelligence" });
        const fGrade = makeFormField({ id: "edu-grade", name: "grade", label: "Grade / Percentage / CGPA (optional)", placeholder: "e.g. 8.6 CGPA or 91%" });
        const fStart = makeFormField({
          id: "edu-start",
          name: "startYear",
          label: "Start Year (4-digit calendar year)",
          required: true,
          inputMode: "numeric",
          maxLength: 4,
          pattern: "\\d{4}",
          placeholder: "2023",
          hint: "Required 4-digit year (e.g. 2023)."
        });
        const fEnd = makeFormField({
          id: "edu-end",
          name: "endYear",
          label: "End / Expected Year (optional, 4-digit year)",
          inputMode: "numeric",
          maxLength: 4,
          placeholder: "2027",
          hint: "Optional 4-digit year, or check 'Currently studying here' above."
        });

        const syncEduConfig = () => {
          fField.wrap.hidden = !showFieldCb.checked;
          if (!showFieldCb.checked) fField.input.value = "";
          fGrade.wrap.hidden = !showGradeCb.checked;
          if (!showGradeCb.checked) fGrade.input.value = "";
          fEnd.input.disabled = ongoingCb.checked;
          if (ongoingCb.checked) {
            fEnd.input.value = "Present";
            fEnd.input.removeAttribute("aria-invalid");
            fEnd.err.hidden = true;
          } else if (fEnd.input.value === "Present") {
            fEnd.input.value = "";
          }
        };
        [showFieldCb, showGradeCb, ongoingCb].forEach((cb) => cb.addEventListener("change", syncEduConfig));
        syncEduConfig();

        [fDeg, fInst, fField, fGrade, fStart, fEnd].forEach((f) => grid.appendChild(f.wrap));
        form.appendChild(grid);

        const addBtn = el("button", "btn btn--primary btn--sm", "Add education record");
        addBtn.type = "submit";
        form.appendChild(el("div", "btn-row")).appendChild(addBtn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          clearAlerts();
          const payload = Object.fromEntries(new FormData(form).entries());
          payload.isOngoing = ongoingCb.checked;
          payload.gradeNotApplicable = !showGradeCb.checked;
          if (!showFieldCb.checked) payload.fieldOfStudy = "";
          if (ongoingCb.checked) payload.endYear = "Present";
          const check = V.validateEducationEntry(payload);
          if (!check.valid) {
            showError(summarizeFieldErrors(check.errors, "Please fix the highlighted education fields."));
            applyInlineErrors(form, check.errors);
            return;
          }
          addBtn.disabled = true;
          try {
            await apiFetch("/api/student/profile/education", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            showSuccess("Education record added.");
            await renderProfile();
          } catch (err) {
            const fieldErrs = (err.data && err.data.errors) || {};
            showError(summarizeFieldErrors(fieldErrs, err.message));
            if (Object.keys(fieldErrs).length > 0) applyInlineErrors(form, fieldErrs);
          } finally {
            addBtn.disabled = false;
          }
        });
        panel.appendChild(form);

        const listWrap = el("div", "grid-cards");
        listWrap.style.marginTop = "var(--space-6)";
        if (!p.education || p.education.length === 0) {
          listWrap.appendChild(
            createEmptyState(
              p.educationNotApplicable ? "Marked as not applicable" : "No education records added",
              p.educationNotApplicable
                ? "You have indicated that additional education records are not applicable."
                : "Add your degree, diploma, or school qualifications above if applicable."
            )
          );
        } else {
          p.education.forEach((item) => {
            const c = el("article", "item-card item-card--muted");
            const top = el("div", "item-card__top");
            const info = el("div");
            info.appendChild(el("h3", "item-card__title", `${item.degree}${item.fieldOfStudy ? ` — ${item.fieldOfStudy}` : ""}`));
            info.appendChild(el("p", "item-card__subtitle", `${item.institution} · ${item.startYear}–${item.endYear || "Present"}`));
            if (item.grade) info.appendChild(el("div", "item-card__subtitle", `Grade: ${item.grade}`));
            top.appendChild(info);
            const del = el("button", "btn btn--ghost btn--sm", "Remove");
            del.type = "button";
            del.addEventListener("click", async () => {
              await apiFetch(`/api/student/profile/education/${encodeURIComponent(item.id)}`, { method: "DELETE" });
              showSuccess("Education record removed.");
              await renderProfile();
            });
            top.appendChild(del);
            c.appendChild(top);
            listWrap.appendChild(c);
          });
        }
        panel.appendChild(listWrap);
      } else if (state.profileTab === "experience") {
        panel.appendChild(el("h2", "panel__title", "Projects & Experience"));
        panel.appendChild(el("p", "item-card__subtitle", "Document academic projects, research work, or prior experience to display in your portfolio."));

        const form = el("form", "auth-form");
        form.style.marginTop = "var(--space-4)";
        form.noValidate = true;
        const grid = el("div", "form-grid form-grid--2col");
        [
          makeFormField({
            id: "exp-kind",
            name: "kind",
            label: "Entry type",
            type: "select",
            required: true,
            options: [
              { value: "project", label: "Project" },
              { value: "experience", label: "Experience" }
            ]
          }),
          makeFormField({ id: "exp-title", name: "title", label: "Title", required: true }),
          makeFormField({ id: "exp-org", name: "organization", label: "Organization or lab / course" }),
          makeFormField({ id: "exp-skills", name: "skillsUsed", label: "Skills used (comma-separated)" }),
          makeFormField({ id: "exp-start", name: "startDate", label: "Start date (YYYY-MM)", required: true, placeholder: "2026-01" }),
          makeFormField({ id: "exp-end", name: "endDate", label: "End date (YYYY-MM, optional)", placeholder: "2026-05" }),
          makeFormField({ id: "exp-url", name: "referenceUrl", label: "Project or reference URL (optional)", type: "url", fullWidth: true, placeholder: "https://..." }),
          makeFormField({ id: "exp-desc", name: "description", label: "Description", type: "textarea", required: true, fullWidth: true })
        ].forEach((f) => grid.appendChild(f.wrap));
        form.appendChild(grid);

        const addBtn = el("button", "btn btn--primary btn--sm", "Add entry");
        addBtn.type = "submit";
        form.appendChild(el("div", "btn-row")).appendChild(addBtn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          clearAlerts();
          const payload = Object.fromEntries(new FormData(form).entries());
          const check = V.validateExperienceOrProject(payload);
          if (!check.valid) {
            showError(summarizeFieldErrors(check.errors, "Please fix the highlighted project or experience fields."));
            applyInlineErrors(form, check.errors);
            return;
          }
          addBtn.disabled = true;
          try {
            await apiFetch("/api/student/profile/experience", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            showSuccess("Project or experience added.");
            await renderProfile();
          } catch (err) {
            showError(err.message);
            if (err.data && err.data.errors) applyInlineErrors(form, err.data.errors);
          } finally {
            addBtn.disabled = false;
          }
        });
        panel.appendChild(form);

        const listWrap = el("div", "grid-cards");
        listWrap.style.marginTop = "var(--space-6)";
        if (!p.experienceAndProjects || p.experienceAndProjects.length === 0) {
          listWrap.appendChild(createEmptyState("No projects or experience added", "Add an academic project or prior role above."));
        } else {
          p.experienceAndProjects.forEach((item) => {
            const c = el("article", "item-card item-card--muted");
            const top = el("div", "item-card__top");
            const info = el("div");
            info.appendChild(el("h3", "item-card__title", item.title));
            info.appendChild(el("p", "item-card__subtitle", `${item.kind === "experience" ? "Experience" : "Project"} · ${item.organization || "Independent"} · ${formatDate(item.startDate)}${item.endDate ? ` to ${formatDate(item.endDate)}` : ""}`));
            top.appendChild(info);
            const del = el("button", "btn btn--ghost btn--sm", "Remove");
            del.type = "button";
            del.addEventListener("click", async () => {
              await apiFetch(`/api/student/profile/experience/${encodeURIComponent(item.id)}`, { method: "DELETE" });
              showSuccess("Entry removed.");
              await renderProfile();
            });
            top.appendChild(del);
            c.appendChild(top);
            c.appendChild(el("p", "", item.description));
            if (item.skillsUsed && item.skillsUsed.length > 0) {
              const chips = el("div", "chip-list");
              item.skillsUsed.forEach((sk) => chips.appendChild(el("span", "chip chip--neutral", sk)));
              c.appendChild(chips);
            }
            listWrap.appendChild(c);
          });
        }
        panel.appendChild(listWrap);
      } else if (state.profileTab === "achievements") {
        panel.appendChild(el("h2", "panel__title", "Achievements"));
        panel.appendChild(el("p", "item-card__subtitle", "Record academic honors, hackathon awards, or recognitions and optionally attach a certificate for your portfolio."));

        const form = el("form", "auth-form");
        form.style.marginTop = "var(--space-4)";
        form.noValidate = true;
        const grid = el("div", "form-grid form-grid--2col");
        const certField = makeFormField({
          id: "ach-file",
          name: "certificateFile",
          label: "Attach certificate (optional)",
          type: "file",
          fullWidth: true,
          accept: uploadCfg ? uploadCfg.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg",
          hint: uploadCfg ? `Optional. ${uploadCfg.description}` : "Optional. PDF, PNG, or JPG up to 5 MB."
        });
        [
          makeFormField({ id: "ach-title", name: "title", label: "Achievement title", required: true }),
          makeFormField({ id: "ach-issuer", name: "issuer", label: "Issued by or event", required: true }),
          makeFormField({ id: "ach-date", name: "date", label: "Date (YYYY-MM)", required: true, placeholder: "2026-03" }),
          makeFormField({ id: "ach-desc", name: "description", label: "Summary (optional)", type: "textarea", fullWidth: true }),
          certField
        ].forEach((f) => grid.appendChild(f.wrap));
        form.appendChild(grid);
        const addBtn = el("button", "btn btn--primary btn--sm", "Add achievement");
        addBtn.type = "submit";
        form.appendChild(el("div", "btn-row")).appendChild(addBtn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          clearAlerts();
          const fd = new FormData(form);
          const payload = Object.fromEntries(fd.entries());
          const check = V.validateAchievementEntry(payload);
          const file = certField.input && certField.input.files ? certField.input.files[0] : null;
          const errors = { ...check.errors };
          if (file && uploadCfg && file.size > uploadCfg.maxFileSizeBytes) {
            errors.certificateFile = `File exceeds ${uploadCfg.maxFileSizeLabel} limit.`;
          }
          if (Object.keys(errors).length > 0) {
            showError(summarizeFieldErrors(errors, "Please fix the highlighted achievement fields."));
            applyInlineErrors(form, errors);
            return;
          }
          addBtn.disabled = true;
          try {
            if (file) {
              const res = await fetch("/api/student/profile/achievements", { method: "POST", body: fd });
              const json = await res.json();
              if (!res.ok) {
                showError(json.error || "Unable to add achievement.");
                if (json.errors) applyInlineErrors(form, json.errors);
                return;
              }
            } else {
              await apiFetch("/api/student/profile/achievements", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
              });
            }
            showSuccess(file ? "Achievement and certificate added." : "Achievement added.");
            await renderProfile();
          } catch (err) {
            showError(err.message || "Unable to add achievement.");
            if (err.data && err.data.errors) applyInlineErrors(form, err.data.errors);
          } finally {
            addBtn.disabled = false;
          }
        });
        panel.appendChild(form);

        const openAchievementCertModal = (item, triggerEl) => {
          const hasCert = Boolean(item.certificate && item.certificate.fileName);
          openModal(`${hasCert ? "Replace" : "Add"} certificate — ${item.title}`, (body) => {
            const mForm = el("form", "auth-form");
            mForm.noValidate = true;
            const fileField = makeFormField({
              id: "ach-modal-file",
              name: "certificateFile",
              label: "Certificate file",
              type: "file",
              required: true,
              accept: uploadCfg ? uploadCfg.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg",
              hint: uploadCfg ? uploadCfg.description : "PDF, PNG, or JPG up to 5 MB."
            });
            mForm.appendChild(fileField.wrap);
            const saveBtn = el("button", "btn btn--primary btn--sm", hasCert ? "Replace certificate" : "Upload certificate");
            saveBtn.type = "submit";
            mForm.appendChild(el("div", "btn-row")).appendChild(saveBtn);

            mForm.addEventListener("submit", async (ev) => {
              ev.preventDefault();
              clearAlerts();
              const chosen = fileField.input && fileField.input.files ? fileField.input.files[0] : null;
              if (!chosen) {
                applyInlineErrors(mForm, { certificateFile: "Select a PDF, PNG, or JPG certificate file." });
                fileField.input.focus();
                return;
              }
              if (uploadCfg && chosen.size > uploadCfg.maxFileSizeBytes) {
                applyInlineErrors(mForm, { certificateFile: `File exceeds ${uploadCfg.maxFileSizeLabel} limit.` });
                fileField.input.focus();
                return;
              }
              saveBtn.disabled = true;
              try {
                const fd = new FormData();
                fd.append("certificateFile", chosen);
                const res = await fetch(`/api/student/profile/achievements/${encodeURIComponent(item.id)}/certificate`, {
                  method: "POST",
                  body: fd
                });
                const json = await res.json();
                if (!res.ok) {
                  showError(json.error || "Unable to upload achievement certificate.");
                  if (json.errors) applyInlineErrors(mForm, json.errors);
                  return;
                }
                closeModal();
                showSuccess(json.message || "Achievement certificate uploaded.");
                await renderProfile();
              } catch {
                showError("Unable to upload achievement certificate.");
              } finally {
                saveBtn.disabled = false;
              }
            });
            body.appendChild(mForm);
          }, triggerEl);
        };

        const listWrap = el("div", "grid-cards");
        listWrap.style.marginTop = "var(--space-6)";
        if (!p.achievements || p.achievements.length === 0) {
          listWrap.appendChild(createEmptyState("No achievements added yet", "Add honors or awards above to include them in your Digital Portfolio."));
        } else {
          p.achievements.forEach((item) => {
            const c = el("article", "item-card item-card--muted");
            const top = el("div", "item-card__top");
            const info = el("div");
            info.appendChild(el("h3", "item-card__title", item.title));
            info.appendChild(el("p", "item-card__subtitle", `${item.issuer} · ${formatDate(item.date)}`));
            top.appendChild(info);
            const del = el("button", "btn btn--ghost btn--sm", "Remove");
            del.type = "button";
            del.addEventListener("click", async () => {
              await apiFetch(`/api/student/profile/achievements/${encodeURIComponent(item.id)}`, { method: "DELETE" });
              showSuccess("Achievement removed.");
              await renderProfile();
            });
            top.appendChild(del);
            c.appendChild(top);
            if (item.description) c.appendChild(el("p", "", item.description));

            const certRow = el("div", "btn-row");
            certRow.style.marginTop = "var(--space-3)";
            if (item.certificate && item.certificate.fileName) {
              const certNote = el("p", "item-card__subtitle", `Certificate: ${item.certificate.fileName} (${formatFileSize(item.certificate.fileSize)})`);
              certNote.style.marginTop = "var(--space-2)";
              c.appendChild(certNote);

              const viewLink = el("a", "btn btn--secondary btn--sm", "View certificate");
              const rawUrl = `/api/student/profile/achievements/${encodeURIComponent(item.id)}/certificate`;
              viewLink.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawUrl) : rawUrl;
              viewLink.target = "_blank";
              viewLink.rel = "noopener noreferrer";
              certRow.appendChild(viewLink);

              const repBtn = el("button", "btn btn--secondary btn--sm", "Replace certificate");
              repBtn.type = "button";
              repBtn.addEventListener("click", (ev) => openAchievementCertModal(item, ev.currentTarget));
              certRow.appendChild(repBtn);

              const rmCertBtn = el("button", "btn btn--ghost btn--sm", "Remove certificate");
              rmCertBtn.type = "button";
              rmCertBtn.addEventListener("click", async () => {
                await apiFetch(`/api/student/profile/achievements/${encodeURIComponent(item.id)}/certificate`, { method: "DELETE" });
                showSuccess("Certificate removed from achievement.");
                await renderProfile();
              });
              certRow.appendChild(rmCertBtn);
            } else {
              const addCertBtn = el("button", "btn btn--secondary btn--sm", "Add certificate");
              addCertBtn.type = "button";
              addCertBtn.addEventListener("click", (ev) => openAchievementCertModal(item, ev.currentTarget));
              certRow.appendChild(addCertBtn);
            }
            c.appendChild(certRow);
            listWrap.appendChild(c);
          });
        }
        panel.appendChild(listWrap);
      } else if (state.profileTab === "documents") {
        panel.appendChild(el("h2", "panel__title", "Academic & Opportunity Documents"));
        const reqBanner = el("div", "notice-banner notice-banner--mint");
        reqBanner.style.marginTop = "var(--space-3)";
        reqBanner.style.marginBottom = "var(--space-5)";
        reqBanner.appendChild(createIconSvg("info", 18));
        reqBanner.appendChild(
          el(
            "span",
            "",
            `Upload requirements: ${uploadCfg ? uploadCfg.description : "PDF, PNG, or JPG up to 5 MB."} Uploading a document stores it privately for you and authorized opportunity reviewers—it does not automatically mark the document as Verified.`
          )
        );
        panel.appendChild(reqBanner);

        const form = el("form", "auth-form");
        form.noValidate = true;
        const grid = el("div", "form-grid form-grid--2col");
        [
          makeFormField({
            id: "doc-type",
            name: "documentType",
            label: "Document type",
            type: "select",
            required: true,
            options: docTypes
          }),
          makeFormField({
            id: "doc-title",
            name: "title",
            label: "Document title",
            required: true,
            placeholder: "e.g. Semester 5 Consolidated Marksheet"
          }),
          makeFormField({
            id: "doc-file",
            name: "file",
            label: "Select document file",
            type: "file",
            required: true,
            fullWidth: true,
            accept: uploadCfg ? uploadCfg.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg",
            hint: uploadCfg ? `Allowed: ${uploadCfg.allowedExtensions.join(", ")} · Max size: ${uploadCfg.maxFileSizeLabel}` : ""
          }),
          makeFormField({
            id: "doc-notes",
            name: "notes",
            label: "Optional notes",
            fullWidth: true
          })
        ].forEach((f) => grid.appendChild(f.wrap));
        form.appendChild(grid);

        const submitChkLabel = el("label", "checkbox-row");
        const submitChk = document.createElement("input");
        submitChk.type = "checkbox";
        submitChk.name = "submitForVerification";
        submitChk.checked = true;
        submitChkLabel.appendChild(submitChk);
        submitChkLabel.appendChild(
          el("span", "", "Submit immediately for verification (status starts as Verification Pending instead of Uploaded).")
        );
        form.appendChild(submitChkLabel);

        const uploadBtn = el("button", "btn btn--primary btn--sm", "Upload document");
        uploadBtn.type = "submit";
        form.appendChild(el("div", "btn-row")).appendChild(uploadBtn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          clearAlerts();
          const fileInput = form.querySelector('input[type="file"]');
          const selectedFile = fileInput && fileInput.files ? fileInput.files[0] : null;
          if (!selectedFile) {
            applyInlineErrors(form, { file: `Select a file (${uploadCfg.description}).` });
            showError("Select a file to upload.");
            return;
          }
          if (uploadCfg && selectedFile.size > uploadCfg.maxFileSizeBytes) {
            applyInlineErrors(form, { file: `File exceeds ${uploadCfg.maxFileSizeLabel} limit.` });
            showError(`File exceeds the ${uploadCfg.maxFileSizeLabel} size limit.`);
            return;
          }

          const fd = new FormData(form);
          fd.set("submitForVerification", String(submitChk.checked));
          uploadBtn.disabled = true;
          try {
            const res = await fetch("/api/student/documents", {
              method: "POST",
              body: fd
            });
            const json = await res.json();
            if (!res.ok) {
              showError(json.error || "Document upload failed.");
              if (json.errors) applyInlineErrors(form, json.errors);
              return;
            }
            showSuccess(json.message);
            await renderProfile();
          } catch {
            showError("Could not upload document.");
          } finally {
            uploadBtn.disabled = false;
          }
        });

        panel.appendChild(form);

        const docList = el("div", "grid-cards");
        docList.style.marginTop = "var(--space-6)";
        if (docs.length === 0) {
          docList.appendChild(
            createEmptyState(
              "No documents uploaded yet",
              "Upload academic transcripts, enrollment letters, or resumes so you are ready when an opportunity requires them."
            )
          );
        } else {
          docs.forEach((doc) => {
            const card = el("article", "item-card item-card--muted");
            const top = el("div", "item-card__top");
            const info = el("div");
            info.appendChild(el("h3", "item-card__title", doc.title));
            info.appendChild(el("p", "item-card__subtitle", `${doc.documentType} · ${doc.fileName} (${formatFileSize(doc.sizeBytes)})`));
            top.appendChild(info);
            top.appendChild(statusPill(doc.status));
            card.appendChild(top);

            if (doc.actionReason) {
              const warn = el("div", "auth-alert auth-alert--error");
              warn.style.marginBottom = "0";
              warn.textContent = `Action required: ${doc.actionReason}`;
              card.appendChild(warn);
            }

            const foot = el("div", "item-card__footer");
            foot.appendChild(el("span", "item-card__subtitle", `Updated ${formatDateTime(doc.updatedAt || doc.uploadedAt)}`));
            const actions = el("div", "btn-row");

            const viewLink = el("a", "btn btn--secondary btn--sm", "View file");
            const rawDocUrl = `/api/student/documents/${encodeURIComponent(doc.id)}/file`;
            viewLink.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawDocUrl) : rawDocUrl;
            viewLink.target = "_blank";
            viewLink.rel = "noopener noreferrer";
            actions.appendChild(viewLink);

            if (doc.status === "Uploaded") {
              const subBtn = el("button", "btn btn--green btn--sm", "Submit for verification");
              subBtn.type = "button";
              subBtn.addEventListener("click", async () => {
                await apiFetch(`/api/student/documents/${encodeURIComponent(doc.id)}/submit`, { method: "POST" });
                showSuccess("Document submitted for verification.");
                await renderProfile();
              });
              actions.appendChild(subBtn);
            }

            if (doc.status !== "Verified") {
              const repBtn = el("button", "btn btn--secondary btn--sm", "Replace file");
              repBtn.type = "button";
              repBtn.addEventListener("click", () => {
                openModal(`Replace document — ${doc.title}`, (body) => {
                  const mForm = el("form", "auth-form");
                  mForm.noValidate = true;
                  const fTitle = makeFormField({ id: "rep-doc-title", name: "title", label: "Document title", required: true, value: doc.title });
                  const fFile = makeFormField({
                    id: "rep-doc-file",
                    name: "file",
                    label: "New file",
                    type: "file",
                    required: true,
                    accept: uploadCfg ? uploadCfg.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg",
                    hint: uploadCfg ? uploadCfg.description : ""
                  });
                  mForm.appendChild(fTitle.wrap);
                  mForm.appendChild(fFile.wrap);
                  const mErr = el("div", "auth-alert auth-alert--error");
                  mErr.hidden = true;
                  mForm.appendChild(mErr);
                  const btn = el("button", "btn btn--primary", "Save replacement");
                  btn.type = "submit";
                  mForm.appendChild(btn);

                  mForm.addEventListener("submit", async (ev) => {
                    ev.preventDefault();
                    mErr.hidden = true;
                    const fd = new FormData(mForm);
                    btn.disabled = true;
                    try {
                      const res = await fetch(`/api/student/documents/${encodeURIComponent(doc.id)}`, {
                        method: "PUT",
                        body: fd
                      });
                      const json = await res.json();
                      if (!res.ok) {
                        mErr.textContent = json.error || "Replacement failed.";
                        mErr.hidden = false;
                        return;
                      }
                      closeModal();
                      showSuccess(json.message);
                      await renderProfile();
                    } catch {
                      mErr.textContent = "Could not replace document.";
                      mErr.hidden = false;
                    } finally {
                      btn.disabled = false;
                    }
                  });
                  body.appendChild(mForm);
                }, repBtn);
              });
              actions.appendChild(repBtn);

              const delBtn = el("button", "btn btn--ghost btn--sm", "Delete");
              delBtn.type = "button";
              delBtn.addEventListener("click", async () => {
                await apiFetch(`/api/student/documents/${encodeURIComponent(doc.id)}`, { method: "DELETE" });
                showSuccess("Document deleted.");
                await renderProfile();
              });
              actions.appendChild(delBtn);
            }

            foot.appendChild(actions);
            card.appendChild(foot);
            docList.appendChild(card);
          });
        }
        panel.appendChild(docList);
      }

      wrap.appendChild(panel);
      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load profile.");
    }
  }

  // ========================================================================
  // VIEW 3: SKILLS & CERTIFICATES (Strict Simple Certificate Workflow)
  // ========================================================================
  async function renderSkills() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading skills and certificates...</div>`;
    try {
      const data = await apiFetch("/api/student/skills");
      const skills = data.skills || [];
      const uploadCfg = data.uploadConfig;

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      const ruleNotice = el("div", "notice-banner notice-banner--mint");
      ruleNotice.appendChild(createIconSvg("award", 18));
      ruleNotice.appendChild(
        el(
          "span",
          "",
          "To add a skill, attach an accompanying certificate. No skill test, quiz, interview, code sample, or endorsement is required. Certificates begin in Verification Pending until reviewed."
        )
      );
      wrap.appendChild(ruleNotice);

      // Add Skill Form
      const addPanel = el("section", "panel");
      addPanel.appendChild(el("h2", "panel__title", "Add a skill with certificate"));
      const form = el("form", "auth-form");
      form.style.marginTop = "var(--space-4)";
      form.noValidate = true;

      const grid = el("div", "form-grid form-grid--2col");
      [
        makeFormField({ id: "skl-name", name: "skillName", label: "Skill name", required: true, placeholder: "e.g. Python Programming" }),
        makeFormField({ id: "skl-certTitle", name: "certificateTitle", label: "Certificate title", required: true, placeholder: "e.g. Applied Python Certification" }),
        makeFormField({ id: "skl-issuer", name: "issuer", label: "Issuing organization", required: true, placeholder: "e.g. NPTEL / Coursera / Industry Partner" }),
        makeFormField({ id: "skl-issueDate", name: "issueDate", label: "Issue date (YYYY-MM or YYYY-MM-DD)", required: true, placeholder: "2026-08" }),
        makeFormField({ id: "skl-credId", name: "credentialId", label: "Credential ID (optional)" }),
        makeFormField({ id: "skl-credUrl", name: "credentialUrl", label: "Credential verification URL (optional)", type: "url", placeholder: "https://..." }),
        makeFormField({
          id: "skl-file",
          name: "certificateFile",
          label: "Attach certificate file",
          type: "file",
          required: true,
          fullWidth: true,
          accept: uploadCfg ? uploadCfg.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg",
          hint: uploadCfg ? `Required. ${uploadCfg.description}` : "Required."
        })
      ].forEach((f) => grid.appendChild(f.wrap));
      form.appendChild(grid);

      const submitBtn = el("button", "btn btn--primary", "Add skill & attach certificate");
      submitBtn.type = "submit";
      form.appendChild(el("div", "btn-row")).appendChild(submitBtn);

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAlerts();
        const fd = new FormData(form);
        const metaCheck = V.validateSkillCertificatePayload(Object.fromEntries(fd.entries()));
        const fileInput = form.querySelector('input[type="file"]');
        const file = fileInput && fileInput.files ? fileInput.files[0] : null;
        const errors = { ...metaCheck.errors };
        if (!file) {
          errors.certificateFile = "Attach a certificate file to add this skill.";
        } else if (uploadCfg && file.size > uploadCfg.maxFileSizeBytes) {
          errors.certificateFile = `File exceeds ${uploadCfg.maxFileSizeLabel} limit.`;
        }
        if (Object.keys(errors).length > 0) {
          showError(summarizeFieldErrors(errors, "Please fix the highlighted skill and certificate fields."));
          applyInlineErrors(form, errors);
          return;
        }
        submitBtn.disabled = true;
        try {
          const res = await fetch("/api/student/skills", { method: "POST", body: fd });
          const json = await res.json();
          if (!res.ok) {
            showError(json.error || "Unable to add skill.");
            if (json.errors) applyInlineErrors(form, json.errors);
            return;
          }
          showSuccess(json.message);
          await renderSkills();
        } catch {
          showError("Could not upload certificate.");
        } finally {
          submitBtn.disabled = false;
        }
      });

      addPanel.appendChild(form);
      wrap.appendChild(addPanel);

      // Existing Skills List
      const listPanel = el("section", "panel");
      listPanel.appendChild(el("h2", "panel__title", `Your certificate-backed skills (${skills.length})`));
      if (skills.length === 0) {
        const empty = createEmptyState(
          "No skills added yet",
          "Use the form above to add a skill along with its certificate. Verified certificates are visually distinguished from pending ones."
        );
        empty.style.marginTop = "var(--space-4)";
        listPanel.appendChild(empty);
      } else {
        const gridList = el("div", "grid-cards grid-cards--2");
        gridList.style.marginTop = "var(--space-4)";
        skills.forEach((sk) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", sk.skillName));
          info.appendChild(el("p", "item-card__subtitle", `${sk.certificateTitle} · ${sk.issuer}`));
          top.appendChild(info);
          top.appendChild(statusPill(sk.verificationStatus));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Issued: ${sk.issueDate}`));
          meta.appendChild(el("div", "", `File: ${sk.certificateFileName} (${formatFileSize(sk.certificateSizeBytes)})`));
          if (sk.credentialId) meta.appendChild(el("div", "", `Credential ID: ${sk.credentialId}`));
          card.appendChild(meta);

          if (sk.verificationStatus === "Action Required") {
            const actBox = el("div", "auth-alert auth-alert--error");
            actBox.style.marginBottom = "0";
            actBox.textContent = `Action required: ${sk.actionReason || "Update or replace your certificate so it can be re-reviewed."}`;
            card.appendChild(actBox);
          } else if (sk.verificationStatus === "Verification Pending") {
            card.appendChild(
              el("p", "item-card__subtitle", "Unverified: awaiting certificate verification. You can still update or replace the certificate.")
            );
          }

          const foot = el("div", "item-card__footer");
          const leftBtns = el("div", "btn-row");

          const viewCert = el("button", "btn btn--secondary btn--sm", "Certificate details");
          viewCert.type = "button";
          viewCert.addEventListener("click", () => {
            openModal(`${sk.skillName} — Certificate Details`, (body) => {
              const details = el("div", "meta-grid");
              details.style.marginBottom = "var(--space-4)";
              details.appendChild(el("div", "", `Skill: ${sk.skillName}`));
              details.appendChild(el("div", "", `Certificate: ${sk.certificateTitle}`));
              details.appendChild(el("div", "", `Issuer: ${sk.issuer}`));
              details.appendChild(el("div", "", `Issue date: ${sk.issueDate}`));
              details.appendChild(el("div", "", `Status: ${sk.verificationStatus}`));
              if (sk.credentialId) details.appendChild(el("div", "", `Credential ID: ${sk.credentialId}`));
              body.appendChild(details);
              if (sk.credentialUrl) {
                const uRow = el("p");
                const link = el("a", "", sk.credentialUrl);
                link.href = sk.credentialUrl;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                uRow.appendChild(el("strong", "", "Verification URL: "));
                uRow.appendChild(link);
                body.appendChild(uRow);
              }
              const row = el("div", "btn-row");
              const openFile = el("a", "btn btn--primary btn--sm", "Open attached certificate");
              const rawCertUrl = `/api/student/skills/${encodeURIComponent(sk.id)}/certificate`;
              openFile.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawCertUrl) : rawCertUrl;
              openFile.target = "_blank";
              openFile.rel = "noopener noreferrer";
              row.appendChild(openFile);
              body.appendChild(row);
            }, viewCert);
          });
          leftBtns.appendChild(viewCert);

          if (sk.verificationStatus !== "Verified") {
            const replaceBtn = el("button", "btn btn--secondary btn--sm", "Update / replace");
            replaceBtn.type = "button";
            replaceBtn.addEventListener("click", () => {
              openModal(`Update certificate — ${sk.skillName}`, (body) => {
                const mForm = el("form", "auth-form");
                mForm.noValidate = true;
                [
                  makeFormField({ id: "upd-skl-title", name: "certificateTitle", label: "Certificate title", required: true, value: sk.certificateTitle }),
                  makeFormField({ id: "upd-skl-issuer", name: "issuer", label: "Issuing organization", required: true, value: sk.issuer }),
                  makeFormField({ id: "upd-skl-date", name: "issueDate", label: "Issue date", required: true, value: sk.issueDate }),
                  makeFormField({ id: "upd-skl-id", name: "credentialId", label: "Credential ID", value: sk.credentialId }),
                  makeFormField({ id: "upd-skl-url", name: "credentialUrl", label: "Credential verification URL", type: "url", value: sk.credentialUrl }),
                  makeFormField({
                    id: "upd-skl-file",
                    name: "certificateFile",
                    label: "Replace certificate file (optional)",
                    type: "file",
                    accept: uploadCfg ? uploadCfg.allowedExtensions.join(",") : ".pdf,.png,.jpg,.jpeg",
                    hint: uploadCfg ? uploadCfg.description : ""
                  })
                ].forEach((f) => mForm.appendChild(f.wrap));
                const mErr = el("div", "auth-alert auth-alert--error");
                mErr.hidden = true;
                mForm.appendChild(mErr);
                const btn = el("button", "btn btn--primary", "Save certificate update");
                btn.type = "submit";
                mForm.appendChild(btn);

                mForm.addEventListener("submit", async (ev) => {
                  ev.preventDefault();
                  mErr.hidden = true;
                  const fd = new FormData(mForm);
                  btn.disabled = true;
                  try {
                    const res = await fetch(`/api/student/skills/${encodeURIComponent(sk.id)}/certificate`, {
                      method: "PUT",
                      body: fd
                    });
                    const json = await res.json();
                    if (!res.ok) {
                      mErr.textContent = json.error || "Update failed.";
                      mErr.hidden = false;
                      return;
                    }
                    closeModal();
                    showSuccess(json.message);
                    await renderSkills();
                  } catch {
                    mErr.textContent = "Could not update certificate.";
                    mErr.hidden = false;
                  } finally {
                    btn.disabled = false;
                  }
                });
                body.appendChild(mForm);
              }, replaceBtn);
            });
            leftBtns.appendChild(replaceBtn);
          }

          const removeBtn = el("button", "btn btn--ghost btn--sm", "Remove");
          removeBtn.type = "button";
          removeBtn.addEventListener("click", async () => {
            await apiFetch(`/api/student/skills/${encodeURIComponent(sk.id)}`, { method: "DELETE" });
            showSuccess("Skill removed.");
            await renderSkills();
          });
          leftBtns.appendChild(removeBtn);

          foot.appendChild(leftBtns);
          card.appendChild(foot);
          gridList.appendChild(card);
        });
        listPanel.appendChild(gridList);
      }
      wrap.appendChild(listPanel);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load skills and certificates.");
    }
  }

  // ========================================================================
  // VIEW 4: OPPORTUNITIES (LIST + DETAIL + APPLICATION SUBMISSION)
  // ========================================================================
  async function renderOpportunities(detailId) {
    if (detailId) {
      return renderOpportunityDetail(detailId);
    }
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading institution-approved opportunities...</div>`;

    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      const panel = el("section", "panel");
      panel.appendChild(
        createEmptyState(
          "Opportunities require institutional verification",
          `Your student account is currently "${state.user.verificationStatus}". Only verified students can access opportunities approved by ${state.user.institutionName}.`,
          "Go to My Profile",
          () => navigateTo("profile")
        )
      );
      viewRoot.appendChild(panel);
      return;
    }

    const wrap = el("div");
    const filterPanel = el("section", "panel");
    const bar = el("form", "filter-bar");

    const qInput = el("input", "form-input");
    qInput.type = "search";
    qInput.placeholder = "Search title, company, or skill...";
    qInput.setAttribute("aria-label", "Search opportunities");
    qInput.value = state.oppFilters.q;

    const typeSel = el("select", "form-select");
    typeSel.setAttribute("aria-label", "Filter by opportunity type");
    [["", "All types"], ...((state.catalog && state.catalog.opportunityTypes) || ["Job", "Internship", "Apprenticeship", "Project"]).map((t) => [t, t])].forEach(
      ([v, l]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = l;
        typeSel.appendChild(o);
      }
    );
    typeSel.value = state.oppFilters.type;

    const modeSel = el("select", "form-select");
    modeSel.setAttribute("aria-label", "Filter by delivery mode");
    [["", "All modes"], ...((state.catalog && state.catalog.deliveryModes) || ["On-site", "Remote", "Hybrid"]).map((m) => [m, m])].forEach(
      ([v, l]) => {
        const o = document.createElement("option");
        o.value = v;
        o.textContent = l;
        modeSel.appendChild(o);
      }
    );
    modeSel.value = state.oppFilters.mode;

    const eligSel = el("select", "form-select");
    eligSel.setAttribute("aria-label", "Filter by eligibility");
    [
      ["", "All eligibility"],
      ["Eligible", "Eligible"],
      ["Awaiting information", "Awaiting information"],
      ["Not eligible", "Not eligible"]
    ].forEach(([v, l]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = l;
      eligSel.appendChild(o);
    });
    eligSel.value = state.oppFilters.eligibility;

    const sortSel = el("select", "form-select");
    sortSel.setAttribute("aria-label", "Sort opportunities");
    [
      ["newest", "Newest approved"],
      ["deadline", "Soonest deadline"]
    ].forEach(([v, l]) => {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = l;
      sortSel.appendChild(o);
    });
    sortSel.value = state.oppFilters.sort;

    bar.appendChild(qInput);
    bar.appendChild(typeSel);
    bar.appendChild(modeSel);
    bar.appendChild(eligSel);
    bar.appendChild(sortSel);
    filterPanel.appendChild(bar);

    const barFooter = el("div", "filter-bar__footer");
    const openChkWrap = el("label", "checkbox-row");
    const openChk = document.createElement("input");
    openChk.type = "checkbox";
    openChk.checked = state.oppFilters.openOnly;
    openChkWrap.appendChild(openChk);
    openChkWrap.appendChild(el("span", "", "Hide past-deadline opportunities"));

    const applyFilterBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyFilterBtn.type = "submit";
    bar.appendChild(applyFilterBtn);

    const resultsArea = el("div");
    resultsArea.innerHTML = `<div class="loading-box">Fetching opportunities...</div>`;

    async function loadFilteredOpportunities() {
      state.oppFilters = {
        q: qInput.value.trim(),
        type: typeSel.value,
        mode: modeSel.value,
        skill: "",
        eligibility: eligSel.value,
        openOnly: openChk.checked,
        sort: sortSel.value
      };
      const params = new URLSearchParams();
      if (state.oppFilters.q) params.set("q", state.oppFilters.q);
      if (state.oppFilters.type) params.set("type", state.oppFilters.type);
      if (state.oppFilters.mode) params.set("mode", state.oppFilters.mode);
      if (state.oppFilters.eligibility) params.set("eligibility", state.oppFilters.eligibility);
      if (state.oppFilters.openOnly) params.set("openOnly", "1");
      if (state.oppFilters.sort) params.set("sort", state.oppFilters.sort);

      resultsArea.innerHTML = `<div class="loading-box">Loading approved opportunities...</div>`;
      try {
        const data = await apiFetch(`/api/student/opportunities?${params.toString()}`);
        const opps = data.opportunities || [];
        resultsArea.innerHTML = "";

        if (opps.length === 0) {
          resultsArea.appendChild(
            createEmptyState(
              "No matching approved opportunities found",
              "Only active opportunities approved by your institution for student access appear here. Try adjusting filters or check back later."
            )
          );
          return;
        }

        const grid = el("div", "grid-cards grid-cards--2");
        opps.forEach((opp) => {
          const card = el("article", "item-card");
          card.style.cursor = "pointer";
          card.addEventListener("click", (ev) => {
            if (ev.target && ev.target.closest("button, a")) return;
            navigateTo("opportunities", opp.id);
          });
          const top = el("div", "item-card__top");
          const info = el("div");
          const titleBtn = el("button", "text-action", opp.title);
          titleBtn.type = "button";
          titleBtn.style.fontSize = "var(--text-lg)";
          titleBtn.style.fontWeight = "700";
          titleBtn.style.textAlign = "left";
          titleBtn.style.padding = "0";
          titleBtn.addEventListener("click", () => navigateTo("opportunities", opp.id));
          const titleHeading = el("h2", "item-card__title");
          titleHeading.appendChild(titleBtn);
          info.appendChild(titleHeading);
          info.appendChild(el("p", "item-card__subtitle", `${opp.companyName} · ${opp.type}`));
          top.appendChild(info);

          const pills = el("div", "btn-row");
          pills.appendChild(statusPill("Approved"));
          if (opp.eligibilityAssessment) pills.appendChild(statusPill(opp.eligibilityAssessment.status));
          const existingApp = opp.application || opp.myApplication;
          if (existingApp) pills.appendChild(statusPill(existingApp.status));
          top.appendChild(pills);
          card.appendChild(top);

          if (opp.description) {
            const desc = el("p", "item-card__subtitle", opp.description.slice(0, 180) + (opp.description.length > 180 ? "..." : ""));
            card.appendChild(desc);
          }

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Mode: ${opp.deliveryMode || "Not specified"}`));
          meta.appendChild(el("div", "", `Location: ${opp.location || "Not specified"}`));
          meta.appendChild(el("div", "", `Deadline: ${opp.deadline ? formatDate(opp.deadline) : "Open"}`));
          card.appendChild(meta);

          if (opp.skillMatch && opp.skillMatch.summary) {
            card.appendChild(el("div", "item-card__subtitle", `Skills match: ${opp.skillMatch.summary}`));
          }

          if (opp.requiredSkills && opp.requiredSkills.length > 0) {
            const chips = el("div", "chip-list");
            opp.requiredSkills.forEach((sk) => chips.appendChild(el("span", "chip", sk)));
            card.appendChild(chips);
          }

          const foot = el("div", "item-card__footer");
          foot.appendChild(
            el(
              "span",
              "item-card__subtitle",
              existingApp ? `Application: ${existingApp.status}` : opp.deadlinePassed ? "Deadline passed" : "Approved for students"
            )
          );
          const btn = el("button", "btn btn--primary btn--sm", "View details");
          btn.type = "button";
          btn.addEventListener("click", () => navigateTo("opportunities", opp.id));
          foot.appendChild(btn);
          card.appendChild(foot);
          grid.appendChild(card);
        });
        resultsArea.appendChild(grid);
      } catch (err) {
        resultsArea.innerHTML = "";
        showError(err.message || "Unable to load opportunities.");
      }
    }

    bar.addEventListener("submit", (e) => {
      e.preventDefault();
      clearAlerts();
      loadFilteredOpportunities();
    });
    [typeSel, modeSel, eligSel, sortSel, openChk].forEach((ctrl) => {
      ctrl.addEventListener("change", () => {
        clearAlerts();
        loadFilteredOpportunities();
      });
    });

    barFooter.appendChild(openChkWrap);
    const resetBtn = el("button", "btn btn--ghost btn--sm", "Reset filters");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      qInput.value = "";
      typeSel.value = "";
      modeSel.value = "";
      eligSel.value = "";
      sortSel.value = "newest";
      openChk.checked = false;
      loadFilteredOpportunities();
    });
    barFooter.appendChild(resetBtn);
    filterPanel.appendChild(barFooter);
    filterPanel.appendChild(resultsArea);

    wrap.appendChild(filterPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
    await loadFilteredOpportunities();
  }

  async function renderOpportunityDetail(oppId) {
    viewRoot.innerHTML = `<div class="panel loading-box">Loading opportunity details...</div>`;
    try {
      const data = await apiFetch(`/api/student/opportunities/${encodeURIComponent(oppId)}`);
      const opp = data.opportunity;
      const sm = opp.skillMatch || {};
      const elig = opp.eligibilityAssessment || { status: "Eligible", checks: [], documentStatuses: [] };
      const existingApp = opp.application || opp.myApplication || null;
      const canApply = opp.canApply !== undefined ? Boolean(opp.canApply) : Boolean(elig.eligible && !existingApp && !opp.deadlinePassed);
      renderPageChrome(opp.title);

      const backBtn = el("button", "btn btn--secondary btn--sm", "← Back to opportunities");
      backBtn.type = "button";
      backBtn.addEventListener("click", () => navigateTo("opportunities"));
      pageHeaderActions.appendChild(backBtn);

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      const topBackRow = el("div", "btn-row");
      const inlineBackLink = el("button", "text-action", "← Back to opportunities");
      inlineBackLink.type = "button";
      inlineBackLink.addEventListener("click", () => navigateTo("opportunities"));
      topBackRow.appendChild(inlineBackLink);
      wrap.appendChild(topBackRow);

      // Summary card
      const mainPanel = el("section", "panel");
      const top = el("div", "item-card__top");
      const info = el("div");
      info.appendChild(el("h2", "panel__title", opp.title));
      info.appendChild(el("p", "item-card__subtitle", `${opp.companyName} · ${opp.type}`));
      top.appendChild(info);
      const pills = el("div", "btn-row");
      pills.appendChild(statusPill("Approved for students"));
      pills.appendChild(statusPill(elig.status));
      if (existingApp) pills.appendChild(statusPill(existingApp.status));
      top.appendChild(pills);
      mainPanel.appendChild(top);

      if (opp.description) {
        const desc = el("p");
        desc.style.marginTop = "var(--space-4)";
        desc.textContent = opp.description;
        mainPanel.appendChild(desc);
      }

      const meta = el("div", "meta-grid");
      meta.style.marginTop = "var(--space-4)";
      meta.appendChild(el("div", "", `Delivery mode: ${opp.deliveryMode || "Not specified"}`));
      meta.appendChild(el("div", "", `Location: ${opp.location || "Not specified"}`));
      if (opp.duration) meta.appendChild(el("div", "", `Duration: ${opp.duration}`));
      const compVal = opp.stipendOrSalary || opp.stipendOrCompensation;
      if (compVal) meta.appendChild(el("div", "", `Compensation: ${compVal}`));
      if (opp.startDate) meta.appendChild(el("div", "", `Start date: ${formatDate(opp.startDate)}`));
      meta.appendChild(el("div", "", `Application deadline: ${opp.deadline ? formatDate(opp.deadline) : "Open"}`));
      mainPanel.appendChild(meta);
      wrap.appendChild(mainPanel);

      // Separate Skills Match & Eligibility Panels
      const split = el("div", "grid-2");

      // Skills match
      const skillPanel = el("section", "panel");
      skillPanel.appendChild(el("h2", "panel__title", "Skills match"));
      skillPanel.appendChild(el("p", "item-card__subtitle", sm.summary || "Skill comparison summary"));

      const smWrap = el("div");
      smWrap.style.marginTop = "var(--space-4)";
      smWrap.style.display = "flex";
      smWrap.style.flexDirection = "column";
      smWrap.style.gap = "var(--space-3)";

      const matchedVerified = sm.matchedVerifiedRequired || [];
      const matchedUnverified = sm.matchedUnverifiedRequired || [];
      const missingReq = sm.missingRequired || sm.missing || [];
      const prefSkills = opp.preferredSkills || [];

      if (matchedVerified.length > 0) {
        smWrap.appendChild(el("strong", "", "Matched required skills (verified certificate):"));
        const chips = el("div", "chip-list");
        matchedVerified.forEach((s) => chips.appendChild(el("span", "chip chip--mint", s)));
        smWrap.appendChild(chips);
      }
      if (matchedUnverified.length > 0) {
        smWrap.appendChild(el("strong", "", "Matched required skills (certificate verification pending/required):"));
        const chips = el("div", "chip-list");
        matchedUnverified.forEach((s) => chips.appendChild(el("span", "chip chip--warn", `${s.skill} (${s.status})`)));
        smWrap.appendChild(chips);
      }
      if (missingReq.length > 0) {
        smWrap.appendChild(el("strong", "", "Missing required skills:"));
        const chips = el("div", "chip-list");
        missingReq.forEach((s) => chips.appendChild(el("span", "chip chip--neutral", s)));
        smWrap.appendChild(chips);
        const addSkillLink = el("button", "btn btn--secondary btn--sm", "Add missing skill with certificate");
        addSkillLink.type = "button";
        addSkillLink.addEventListener("click", () => navigateTo("skills"));
        smWrap.appendChild(addSkillLink);
      }
      if (prefSkills.length > 0) {
        smWrap.appendChild(el("strong", "", "Preferred skills:"));
        const chips = el("div", "chip-list");
        prefSkills.forEach((s) => chips.appendChild(el("span", "chip", s)));
        smWrap.appendChild(chips);
      }
      skillPanel.appendChild(smWrap);
      split.appendChild(skillPanel);

      // Eligibility & Required Documents
      const eligPanel = el("section", "panel");
      const eligHead = el("div", "panel__header");
      eligHead.appendChild(el("h2", "panel__title", "Eligibility & required documents"));
      eligHead.appendChild(statusPill(elig.status));
      eligPanel.appendChild(eligHead);

      const checksUl = el("ul", "checklist");
      (elig.checks || []).forEach((chk) => {
        const li = el("li", "checklist__item" + (chk.status === "met" ? " checklist__item--done" : ""));
        const left = el("div", "checklist__left");
        const icon = createIconSvg(chk.status === "met" ? "check" : "info", 17);
        icon.classList.add("checklist__icon");
        left.appendChild(icon);
        const txt = el("div");
        txt.appendChild(el("strong", "", chk.criterion));
        txt.appendChild(el("div", "item-card__subtitle", chk.detail));
        left.appendChild(txt);
        li.appendChild(left);
        li.appendChild(statusPill(chk.status === "met" ? "Eligible" : chk.status === "awaiting" ? "Awaiting information" : "Not eligible"));
        checksUl.appendChild(li);
      });
      eligPanel.appendChild(checksUl);

      if (elig.documentStatuses && elig.documentStatuses.some((d) => d.status !== "Verified")) {
        const docBtn = el("button", "btn btn--secondary btn--sm", "Upload or review documents in My Profile");
        docBtn.type = "button";
        docBtn.style.marginTop = "var(--space-4)";
        docBtn.addEventListener("click", () => {
          state.profileTab = "documents";
          navigateTo("profile");
        });
        eligPanel.appendChild(docBtn);
      }
      split.appendChild(eligPanel);
      wrap.appendChild(split);

      // Application submission panel
      const applyPanel = el("section", "panel");
      applyPanel.appendChild(el("h2", "panel__title", "Apply to this opportunity"));

      if (existingApp) {
        const box = el("div", "notice-banner notice-banner--mint");
        box.style.marginTop = "var(--space-3)";
        box.appendChild(createIconSvg("check", 18));
        box.appendChild(
          el(
            "span",
            "",
            `You applied on ${formatDateTime(existingApp.submittedAt)}. Current recruiter status: ${existingApp.status}.`
          )
        );
        applyPanel.appendChild(box);
        const viewApps = el("button", "btn btn--secondary btn--sm", "Track in My Applications");
        viewApps.type = "button";
        viewApps.style.marginTop = "var(--space-3)";
        viewApps.addEventListener("click", () => navigateTo("applications"));
        applyPanel.appendChild(viewApps);
      } else if (opp.deadlinePassed) {
        const box = el("div", "auth-alert auth-alert--error");
        box.style.marginTop = "var(--space-3)";
        box.textContent = "The application deadline for this opportunity has passed.";
        applyPanel.appendChild(box);
      } else if (!canApply) {
        const box = el("div", "auth-alert auth-alert--error");
        box.style.marginTop = "var(--space-3)";
        box.textContent = "Resolve the mandatory eligibility or required document blockers above before submitting an application.";
        applyPanel.appendChild(box);
      } else {
        const form = el("form", "auth-form");
        form.style.marginTop = "var(--space-4)";
        form.noValidate = true;
        const noteField = makeFormField({
          id: "apply-coverNote",
          name: "coverNote",
          label: "Application note (optional)",
          type: "textarea",
          placeholder: "Share relevant context about your interest, academic background, or project work."
        });
        form.appendChild(noteField.wrap);

        const applyBtn = el("button", "btn btn--primary", "Submit application");
        applyBtn.type = "submit";
        form.appendChild(el("div", "btn-row")).appendChild(applyBtn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          clearAlerts();
          applyBtn.disabled = true;
          try {
            const payload = { coverNote: noteField.input.value };
            const res = await apiFetch(`/api/student/opportunities/${encodeURIComponent(opp.id)}/apply`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            showSuccess(res.message || "Application submitted.");
            await renderOpportunityDetail(opp.id);
          } catch (err) {
            showError(err.message || "Unable to submit application.");
            if (err.data && err.data.errors) applyInlineErrors(form, err.data.errors);
          } finally {
            applyBtn.disabled = false;
          }
        });
        applyPanel.appendChild(form);
      }
      wrap.appendChild(applyPanel);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      const backBtn = el("button", "btn btn--secondary btn--sm", "← Back to opportunities");
      backBtn.type = "button";
      backBtn.addEventListener("click", () => navigateTo("opportunities"));
      pageHeaderActions.appendChild(backBtn);
      showError(err.message || "Opportunity not found.");
      viewRoot.appendChild(
        createEmptyState(
          "Unable to open opportunity details",
          err.message || "This opportunity may no longer be available.",
          "Back to opportunities",
          () => navigateTo("opportunities")
        )
      );
    }
  }

  // ========================================================================
  // VIEW 5: TRAINING PROGRAMS & PAID TRAINING
  // ========================================================================
  async function renderTraining() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading approved training programs...</div>`;

    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      const panel = el("section", "panel");
      panel.appendChild(
        createEmptyState(
          "Training listings require institutional verification",
          `Your student account is "${state.user.verificationStatus}". Institution-approved training programs will unlock once verified.`,
          "Go to Overview",
          () => navigateTo("overview")
        )
      );
      viewRoot.appendChild(panel);
      return;
    }

    try {
      const data = await apiFetch("/api/student/trainings");
      const trainings = data.trainings || [];

      const panel = el("section", "panel");
      if (trainings.length === 0) {
        panel.appendChild(
          createEmptyState(
            "No approved training programs available",
            "Active training programs approved by your institution for student participation will appear here."
          )
        );
      } else {
        const list = el("div", "grid-cards");
        trainings.forEach((tr) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", tr.title));
          info.appendChild(el("p", "item-card__subtitle", `${tr.companyName} · ${tr.deliveryMode || ""}${tr.location ? ` · ${tr.location}` : ""}`));
          top.appendChild(info);

          const right = el("div", "btn-row");
          right.appendChild(el("span", tr.isPaid ? "price-badge price-badge--paid" : "price-badge", tr.priceDisplay));
          if (tr.myRegistration) right.appendChild(statusPill(tr.myRegistration.status));
          else right.appendChild(statusPill(tr.eligibilityStatus));
          top.appendChild(right);
          card.appendChild(top);

          if (tr.description) card.appendChild(el("p", "", tr.description));

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Dates: ${tr.scheduleText || `${formatDate(tr.startDate)} – ${formatDate(tr.endDate)}`}`));
          meta.appendChild(el("div", "", `Registration deadline: ${tr.registrationDeadline ? formatDate(tr.registrationDeadline) : "Open"}`));
          if (tr.capacity) {
            meta.appendChild(el("div", "", `Seats: ${tr.seatsRemaining} of ${tr.capacity} remaining`));
          }
          card.appendChild(meta);

          if (tr.topics && tr.topics.length > 0) {
            const chips = el("div", "chip-list");
            tr.topics.forEach((t) => chips.appendChild(el("span", "chip", t)));
            card.appendChild(chips);
          }

          if (tr.isPaid) {
            const termsBox = el("div", "notice-banner notice-banner--lavender");
            const termsText = [
              `Fee: ${tr.priceDisplay}`,
              tr.feeIncludes ? `Includes: ${tr.feeIncludes}` : "",
              tr.paymentTerms ? `Payment terms: ${tr.paymentTerms}` : "",
              tr.cancellationTerms ? `Cancellation terms: ${tr.cancellationTerms}` : ""
            ]
              .filter(Boolean)
              .join(" · ");
            termsBox.appendChild(createIconSvg("info", 17));
            termsBox.appendChild(el("span", "", termsText));
            card.appendChild(termsBox);
          }

          if (tr.eligibilityBlockers && tr.eligibilityBlockers.length > 0) {
            card.appendChild(el("p", "form-error", tr.eligibilityBlockers.join(" ")));
          }

          const foot = el("div", "item-card__footer");
          foot.appendChild(
            el(
              "span",
              "item-card__subtitle",
              tr.myRegistration
                ? `Registered on ${formatDate(tr.myRegistration.registeredAt)}`
                : tr.isFull
                  ? "Program full"
                  : tr.deadlinePassed
                    ? "Registration closed"
                    : "Approved for students"
            )
          );
          const btnRow = el("div", "btn-row");
          if (tr.myRegistration && tr.myRegistration.status !== "Completed") {
            const cancelBtn = el("button", "btn btn--secondary btn--sm", "Cancel registration");
            cancelBtn.type = "button";
            cancelBtn.addEventListener("click", async () => {
              clearAlerts();
              await apiFetch(`/api/student/trainings/${encodeURIComponent(tr.id)}/cancel`, { method: "POST" });
              showSuccess("Training registration cancelled.");
              await renderTraining();
            });
            btnRow.appendChild(cancelBtn);
          } else if (!tr.myRegistration) {
            const regBtn = el("button", "btn btn--primary btn--sm", tr.isPaid ? `Register (${tr.priceDisplay})` : "Register (Free)");
            regBtn.type = "button";
            regBtn.disabled = !tr.canRegister;
            regBtn.addEventListener("click", async () => {
              clearAlerts();
              regBtn.disabled = true;
              try {
                const res = await apiFetch(`/api/student/trainings/${encodeURIComponent(tr.id)}/register`, { method: "POST" });
                showSuccess(res.message);
                await renderTraining();
              } catch (err) {
                showError(err.message);
                regBtn.disabled = false;
              }
            });
            btnRow.appendChild(regBtn);
          }
          foot.appendChild(btnRow);
          card.appendChild(foot);
          list.appendChild(card);
        });
        panel.appendChild(list);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(panel);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load training programs.");
    }
  }

  // ========================================================================
  // VIEW 6: APPLICATIONS
  // ========================================================================
  async function renderApplications() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading applications...</div>`;
    try {
      const data = await apiFetch("/api/student/applications");
      const apps = data.applications || [];

      const panel = el("section", "panel");
      if (apps.length === 0) {
        panel.appendChild(
          createEmptyState(
            "No applications yet",
            "When you apply to an institution-approved opportunity, your application and recruiter status history will be tracked here.",
            "Browse opportunities",
            () => navigateTo("opportunities")
          )
        );
      } else {
        const notice = el("div", "notice-banner notice-banner--lavender");
        notice.style.marginBottom = "var(--space-5)";
        notice.appendChild(createIconSvg("info", 17));
        notice.appendChild(
          el("span", "", "Selection stages (Applied, Under Review, Shortlisted, Interview, Selected, Rejected) are updated by company recruiters.")
        );
        panel.appendChild(notice);

        const list = el("div", "grid-cards");
        apps.forEach((app) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", app.opportunity ? app.opportunity.title : "Opportunity"));
          info.appendChild(
            el(
              "p",
              "item-card__subtitle",
              `${app.opportunity ? app.opportunity.companyName : ""}${app.opportunity && app.opportunity.type ? ` · ${app.opportunity.type}` : ""}`
            )
          );
          top.appendChild(info);
          top.appendChild(statusPill(app.status));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Submitted: ${formatDateTime(app.submittedAt)}`));
          meta.appendChild(el("div", "", `Last updated: ${formatDateTime(app.updatedAt || app.submittedAt)}`));
          card.appendChild(meta);

          if (app.coverNote) {
            card.appendChild(el("p", "item-card__subtitle", `Your note: ${app.coverNote}`));
          }

          if (Array.isArray(app.statusHistory) && app.statusHistory.length > 0) {
            const histTitle = el("strong", "", "Status history");
            histTitle.style.fontSize = "var(--text-sm)";
            card.appendChild(histTitle);
            const tl = el("ul", "timeline");
            app.statusHistory.forEach((h) => {
              const li = el("li", "timeline__item");
              li.appendChild(el("strong", "", `${h.status} `));
              li.appendChild(el("span", "item-card__subtitle", `· ${formatDateTime(h.updatedAt)}`));
              if (h.note) li.appendChild(el("div", "item-card__subtitle", h.note));
              tl.appendChild(li);
            });
            card.appendChild(tl);
          }

          const foot = el("div", "item-card__footer");
          const openOpp = el("button", "text-action", "Open opportunity");
          openOpp.type = "button";
          openOpp.addEventListener("click", () => navigateTo("opportunities", app.opportunityId));
          foot.appendChild(openOpp);
          card.appendChild(foot);
          list.appendChild(card);
        });
        panel.appendChild(list);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(panel);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load applications.");
    }
  }

  // ========================================================================
  // VIEW 7: INTERNSHIPS
  // ========================================================================
  async function renderInternships(detailId) {
    renderPageChrome(detailId ? "Internship Details" : null);
    viewRoot.innerHTML = `<div class="panel loading-box">Loading internships...</div>`;
    try {
      const data = await apiFetch("/api/student/internships");
      const internships = data.internships || [];

      const panel = el("section", "panel");
      if (internships.length === 0) {
        panel.appendChild(
          createEmptyState(
            "No active or completed internships recorded",
            "When you are selected into an approved internship, its dates, mentor details, progress updates, and completion record will appear here.",
            "Explore internship opportunities",
            () => {
              state.oppFilters.type = "Internship";
              navigateTo("opportunities");
            }
          )
        );
      } else {
        const list = el("div", "grid-cards");
        internships.forEach((item) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", item.title));
          info.appendChild(el("p", "item-card__subtitle", `${item.companyName} · ${item.deliveryMode || ""}${item.location ? ` · ${item.location}` : ""}`));
          top.appendChild(info);
          top.appendChild(statusPill(item.progressStatus));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Start date: ${formatDate(item.startDate)}`));
          meta.appendChild(el("div", "", `End date: ${formatDate(item.endDate)}`));
          if (item.mentorName) {
            meta.appendChild(el("div", "", `Mentor: ${item.mentorName}${item.mentorTitle ? ` (${item.mentorTitle})` : ""}`));
          }
          if (item.mentorContactAuthorized) {
            meta.appendChild(el("div", "", `Authorized contact: ${item.mentorContactAuthorized}`));
          }
          card.appendChild(meta);

          if (Array.isArray(item.mentorFeedback) && item.mentorFeedback.length > 0) {
            card.appendChild(el("strong", "", "Mentor feedback"));
            const ul = el("ul", "timeline");
            item.mentorFeedback.forEach((fb) => {
              const li = el("li", "timeline__item");
              li.appendChild(el("strong", "", fb.author || item.mentorName || "Mentor"));
              if (fb.date) li.appendChild(el("span", "item-card__subtitle", ` · ${formatDate(fb.date)}`));
              li.appendChild(el("div", "", fb.comment));
              ul.appendChild(li);
            });
            card.appendChild(ul);
          }

          if (item.completionRecord) {
            const compBox = el("div", "notice-banner notice-banner--mint");
            compBox.appendChild(createIconSvg("check", 17));
            compBox.appendChild(
              el(
                "span",
                "",
                `Completion record (${formatDate(item.completionRecord.completedAt)}): ${item.completionRecord.summary || "Completed and linked to your Digital Portfolio."}`
              )
            );
            card.appendChild(compBox);
            const portBtn = el("button", "btn btn--secondary btn--sm", "View in Portfolio");
            portBtn.type = "button";
            portBtn.addEventListener("click", () => navigateTo("portfolio"));
            card.appendChild(el("div", "btn-row")).appendChild(portBtn);
          }

          list.appendChild(card);
        });
        panel.appendChild(list);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(panel);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load internships.");
    }
  }

  // ========================================================================
  // VIEW 8: EVENTS & COLLABORATION
  // ========================================================================
  async function renderEvents() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading approved student events...</div>`;

    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      const panel = el("section", "panel");
      panel.appendChild(
        createEmptyState(
          "Events require institutional verification",
          `Your student account is "${state.user.verificationStatus}". Student-facing events approved by ${state.user.institutionName} will appear once verified.`,
          "Go to Overview",
          () => navigateTo("overview")
        )
      );
      viewRoot.appendChild(panel);
      return;
    }

    try {
      const data = await apiFetch("/api/student/events");
      const events = data.events || [];

      const panel = el("section", "panel");
      if (events.length === 0) {
        panel.appendChild(
          createEmptyState(
            "No approved student events available",
            "Guest lectures, workshops, mentorship sessions, innovation challenges, and live projects approved for students will appear here."
          )
        );
      } else {
        const list = el("div", "grid-cards");
        events.forEach((ev) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", ev.title));
          info.appendChild(el("p", "item-card__subtitle", `${ev.type || "Event"}${ev.companyName ? ` · ${ev.companyName}` : ""}`));
          top.appendChild(info);
          top.appendChild(statusPill(ev.myRegistration ? ev.myRegistration.status : "Approved"));
          card.appendChild(top);

          if (ev.topic) card.appendChild(el("div", "", `Topic: ${ev.topic}`));
          if (ev.description) card.appendChild(el("p", "", ev.description));

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Date & time: ${formatDateTime(ev.dateTime)}`));
          meta.appendChild(el("div", "", `Mode / venue: ${ev.venueOrMode || "Not specified"}${ev.locationOrLink ? ` (${ev.locationOrLink})` : ""}`));
          if (ev.intendedAudience) meta.appendChild(el("div", "", `Audience: ${ev.intendedAudience}`));
          if (ev.capacity) meta.appendChild(el("div", "", `Seats: ${ev.seatsRemaining} of ${ev.capacity} remaining`));
          if (ev.representativeInfo && ev.representativeInfo.name) {
            meta.appendChild(
              el(
                "div",
                "",
                `Representative: ${ev.representativeInfo.name}${ev.representativeInfo.title ? `, ${ev.representativeInfo.title}` : ""}${ev.representativeInfo.organization ? ` (${ev.representativeInfo.organization})` : ""}`
              )
            );
          }
          card.appendChild(meta);

          if (ev.registrationDetails) {
            card.appendChild(el("p", "item-card__subtitle", ev.registrationDetails));
          }

          const foot = el("div", "item-card__footer");
          foot.appendChild(
            el(
              "span",
              "item-card__subtitle",
              ev.registrationDeadline ? `Register by ${formatDate(ev.registrationDeadline)}` : "Open"
            )
          );
          const btnRow = el("div", "btn-row");
          if (ev.myRegistration) {
            const cancelBtn = el("button", "btn btn--secondary btn--sm", "Cancel");
            cancelBtn.type = "button";
            cancelBtn.addEventListener("click", async () => {
              clearAlerts();
              await apiFetch(`/api/student/events/${encodeURIComponent(ev.id)}/cancel`, { method: "POST" });
              showSuccess("Event registration cancelled.");
              await renderEvents();
            });
            btnRow.appendChild(cancelBtn);
          } else {
            const regBtn = el("button", "btn btn--primary btn--sm", "Register");
            regBtn.type = "button";
            regBtn.disabled = !ev.canRegister;
            regBtn.addEventListener("click", async () => {
              clearAlerts();
              regBtn.disabled = true;
              try {
                const res = await apiFetch(`/api/student/events/${encodeURIComponent(ev.id)}/register`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "register" })
                });
                showSuccess(res.message);
                await renderEvents();
              } catch (err) {
                showError(err.message);
                regBtn.disabled = false;
              }
            });

            const intBtn = el("button", "btn btn--secondary btn--sm", "Express interest");
            intBtn.type = "button";
            intBtn.disabled = !ev.canRegister;
            intBtn.addEventListener("click", async () => {
              clearAlerts();
              intBtn.disabled = true;
              try {
                const res = await apiFetch(`/api/student/events/${encodeURIComponent(ev.id)}/register`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "interest" })
                });
                showSuccess(res.message);
                await renderEvents();
              } catch (err) {
                showError(err.message);
                intBtn.disabled = false;
              }
            });

            btnRow.appendChild(regBtn);
            btnRow.appendChild(intBtn);
          }
          foot.appendChild(btnRow);
          card.appendChild(foot);
          list.appendChild(card);
        });
        panel.appendChild(list);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(panel);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load events.");
    }
  }

  // ========================================================================
  // VIEW 9: DIGITAL PORTFOLIO
  // ========================================================================
  async function renderPortfolio() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Building portfolio from your records...</div>`;
    try {
      const data = await apiFetch("/api/student/portfolio");
      const p = data.portfolio;
      const settings = p.settings || {};

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      // Visibility & Sharing Controls
      const visPanel = el("section", "panel panel--lavender");
      visPanel.appendChild(el("h2", "panel__title", "Visibility & sharing controls"));
      visPanel.appendChild(
        el(
          "p",
          "item-card__subtitle",
          "Control who can view your digital portfolio. Uploaded personal documents are never exposed via portfolio sharing, and unverified skills are always clearly labeled."
        )
      );

      const visForm = el("form", "auth-form");
      visForm.style.marginTop = "var(--space-4)";
      const visSelectField = makeFormField({
        id: "port-vis",
        name: "visibility",
        label: "Portfolio visibility",
        type: "select",
        options: [
          { value: "private", label: "Private (only you)" },
          { value: "institution", label: "Institution & authorized reviewers" },
          { value: "link", label: "Anyone with shareable link" }
        ]
      });
      visSelectField.input.value = settings.visibility || "institution";
      visForm.appendChild(visSelectField.wrap);

      const togglesGrid = el("div", "form-grid form-grid--2col");
      const toggleDefs = [
        ["showContact", "Include email and phone on shared view"],
        ["showEducation", "Include Education section"],
        ["showProjects", "Include Projects & Experience section"],
        ["showTrainings", "Include Completed Training section"],
        ["showInternships", "Include Completed Internships section"],
        ["showAchievements", "Include Achievements section"]
      ];
      toggleDefs.forEach(([key, labelText]) => {
        const lbl = el("label", "checkbox-row");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.name = key;
        cb.checked = Boolean(settings[key]);
        lbl.appendChild(cb);
        lbl.appendChild(el("span", "", labelText));
        togglesGrid.appendChild(lbl);
      });
      visForm.appendChild(togglesGrid);

      const visBtns = el("div", "btn-row");
      const saveVisBtn = el("button", "btn btn--primary btn--sm", "Save sharing settings");
      saveVisBtn.type = "submit";
      visBtns.appendChild(saveVisBtn);

      if (settings.visibility === "link" && settings.shareToken) {
        const shareUrl = `${window.location.origin}/portfolio.html?token=${encodeURIComponent(settings.shareToken)}`;
        const openShare = el("a", "btn btn--secondary btn--sm", "Open shared portfolio");
        openShare.href = shareUrl;
        openShare.target = "_blank";
        openShare.rel = "noopener noreferrer";
        visBtns.appendChild(openShare);

        const copyBtn = el("button", "btn btn--secondary btn--sm", "Copy share link");
        copyBtn.type = "button";
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(shareUrl);
            showSuccess("Shareable portfolio link copied.");
          } catch {
            showSuccess(`Share link: ${shareUrl}`);
          }
        });
        visBtns.appendChild(copyBtn);
      }

      visForm.appendChild(visBtns);
      visForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearAlerts();
        const payload = {
          visibility: visSelectField.input.value
        };
        toggleDefs.forEach(([k]) => {
          payload[k] = Boolean(visForm.querySelector(`[name="${k}"]`).checked);
        });
        saveVisBtn.disabled = true;
        try {
          const res = await apiFetch("/api/student/portfolio/settings", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          showSuccess(res.message);
          await renderPortfolio();
        } catch (err) {
          showError(err.message);
        } finally {
          saveVisBtn.disabled = false;
        }
      });
      visPanel.appendChild(visForm);
      wrap.appendChild(visPanel);

      // Portfolio Content Preview
      const hasAnyItems =
        p.skills.length > 0 ||
        p.education.length > 0 ||
        p.experienceAndProjects.length > 0 ||
        p.completedTrainings.length > 0 ||
        p.internships.length > 0 ||
        p.achievements.length > 0;

      if (!hasAnyItems) {
        const emptyPanel = el("section", "panel");
        emptyPanel.appendChild(
          createEmptyState(
            "Your digital portfolio has no items yet",
            "Add skills with certificates, education, projects, or complete training and internships to build your portfolio from real records.",
            "Add a skill with certificate",
            () => navigateTo("skills")
          )
        );
        wrap.appendChild(emptyPanel);
      } else {
        // Skills (Verified vs Unverified clearly separated)
        const skPanel = el("section", "panel");
        skPanel.appendChild(el("h2", "panel__title", "Skills & certificates"));
        if (p.skills.length === 0) {
          skPanel.appendChild(el("p", "item-card__subtitle", "No skills added yet."));
        } else {
          const verified = p.skills.filter((s) => s.verificationStatus === "Verified");
          const unverified = p.skills.filter((s) => s.verificationStatus !== "Verified");

          if (verified.length > 0) {
            skPanel.appendChild(el("h3", "item-card__title", "Verified skills"));
            const g1 = el("div", "grid-cards grid-cards--2");
            g1.style.marginBottom = "var(--space-4)";
            verified.forEach((s) => {
              const c = el("article", "item-card item-card--muted");
              const t = el("div", "item-card__top");
              const i = el("div");
              i.appendChild(el("strong", "", s.skillName));
              i.appendChild(el("div", "item-card__subtitle", `${s.certificateTitle} · ${s.issuer} (${formatDate(s.issueDate)})`));
              t.appendChild(i);
              t.appendChild(statusPill("Verified"));
              c.appendChild(t);
              g1.appendChild(c);
            });
            skPanel.appendChild(g1);
          }

          if (unverified.length > 0) {
            skPanel.appendChild(el("h3", "item-card__title", "Unverified / pending certificate skills"));
            const g2 = el("div", "grid-cards grid-cards--2");
            unverified.forEach((s) => {
              const c = el("article", "item-card item-card--muted");
              const t = el("div", "item-card__top");
              const i = el("div");
              i.appendChild(el("strong", "", s.skillName));
              i.appendChild(el("div", "item-card__subtitle", `${s.certificateTitle} · ${s.issuer} (${formatDate(s.issueDate)})`));
              t.appendChild(i);
              t.appendChild(statusPill(s.verificationStatus));
              c.appendChild(t);
              g2.appendChild(c);
            });
            skPanel.appendChild(g2);
          }
        }
        wrap.appendChild(skPanel);

        function addPortfolioList(title, items, renderCard) {
          if (!items || items.length === 0) return;
          const sec = el("section", "panel");
          sec.appendChild(el("h2", "panel__title", title));
          const list = el("div", "grid-cards");
          list.style.marginTop = "var(--space-4)";
          items.forEach((it) => list.appendChild(renderCard(it)));
          sec.appendChild(list);
          wrap.appendChild(sec);
        }

        addPortfolioList("Education", p.education, (e) => {
          const c = el("article", "item-card item-card--muted");
          c.appendChild(el("h3", "item-card__title", `${e.degree}${e.fieldOfStudy ? ` — ${e.fieldOfStudy}` : ""}`));
          c.appendChild(el("p", "item-card__subtitle", `${e.institution} · ${e.startYear}–${e.endYear || "Present"}${e.grade ? ` · ${e.grade}` : ""}`));
          return c;
        });

        addPortfolioList("Projects & Experience", p.experienceAndProjects, (x) => {
          const c = el("article", "item-card item-card--muted");
          c.appendChild(el("h3", "item-card__title", `${x.title} (${x.kind === "experience" ? "Experience" : "Project"})`));
          c.appendChild(el("p", "item-card__subtitle", `${x.organization || "Independent"} · ${formatDate(x.startDate)}${x.endDate ? ` to ${formatDate(x.endDate)}` : ""}`));
          c.appendChild(el("p", "", x.description));
          return c;
        });

        addPortfolioList("Completed Training", p.completedTrainings, (t) => {
          const c = el("article", "item-card item-card--muted");
          c.appendChild(el("h3", "item-card__title", t.title));
          c.appendChild(el("p", "item-card__subtitle", `${t.companyName}${t.completedAt ? ` · Completed ${formatDate(t.completedAt)}` : ""}`));
          return c;
        });

        addPortfolioList("Internships & Completion Records", p.internships, (i) => {
          const c = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const left = el("div");
          left.appendChild(el("h3", "item-card__title", i.title));
          left.appendChild(el("p", "item-card__subtitle", `${i.companyName} · ${formatDate(i.startDate)} – ${formatDate(i.endDate)}`));
          top.appendChild(left);
          top.appendChild(statusPill(i.progressStatus));
          c.appendChild(top);
          if (i.completionRecord && i.completionRecord.summary) {
            c.appendChild(el("p", "", i.completionRecord.summary));
          }
          return c;
        });

        addPortfolioList("Achievements", p.achievements, (a) => {
          const c = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", a.title));
          info.appendChild(el("p", "item-card__subtitle", `${a.issuer} · ${formatDate(a.date)}`));
          top.appendChild(info);
          if (a.certificate && a.certificate.fileName) {
            top.appendChild(el("span", "chip chip--mint", "Certificate attached"));
          }
          c.appendChild(top);
          if (a.description) c.appendChild(el("p", "", a.description));
          if (a.certificate && a.certificate.fileName) {
            const row = el("div", "btn-row");
            row.style.marginTop = "var(--space-2)";
            const viewLink = el("a", "btn btn--secondary btn--sm", "View certificate");
            const rawUrl = `/api/student/profile/achievements/${encodeURIComponent(a.id)}/certificate`;
            viewLink.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawUrl) : rawUrl;
            viewLink.target = "_blank";
            viewLink.rel = "noopener noreferrer";
            row.appendChild(viewLink);
            c.appendChild(row);
          }
          return c;
        });
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load portfolio.");
    }
  }

  // ========================================================================
  // VIEW 10: NOTIFICATIONS
  // ========================================================================
  async function renderNotifications() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading notifications...</div>`;
    try {
      const data = await apiFetch("/api/student/notifications");
      const notifications = data.notifications || [];
      const deadlines = data.upcomingDeadlines || [];
      state.unreadCount = data.unreadCount || 0;
      renderNavLists();

      if (state.unreadCount > 0) {
        const markAllBtn = el("button", "btn btn--secondary btn--sm", "Mark all read");
        markAllBtn.type = "button";
        markAllBtn.addEventListener("click", async () => {
          await apiFetch("/api/student/notifications/read-all", { method: "POST" });
          await renderNotifications();
        });
        pageHeaderActions.appendChild(markAllBtn);
      }

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      // Real status notifications
      const notifPanel = el("section", "panel");
      notifPanel.appendChild(el("h2", "panel__title", "Account & activity updates"));
      if (notifications.length === 0) {
        const empty = createEmptyState(
          "No notifications yet",
          "Updates on institutional verification, certificates, applications, training, and events will appear here as they happen."
        );
        empty.style.marginTop = "var(--space-4)";
        notifPanel.appendChild(empty);
      } else {
        const list = el("div", "grid-cards");
        list.style.marginTop = "var(--space-4)";
        notifications.forEach((n) => {
          const card = el("article", "item-card" + (n.isRead ? " item-card--muted" : " notification-item--unread"));
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", n.title));
          if (n.message) info.appendChild(el("p", "item-card__subtitle", n.message));
          top.appendChild(info);
          if (!n.isRead) top.appendChild(statusPill("Unread"));
          card.appendChild(top);

          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", formatDateTime(n.createdAt)));
          const actions = el("div", "btn-row");
          if (!n.isRead) {
            const readBtn = el("button", "btn btn--secondary btn--sm", "Mark read");
            readBtn.type = "button";
            readBtn.addEventListener("click", async () => {
              await apiFetch(`/api/student/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
              await renderNotifications();
            });
            actions.appendChild(readBtn);
          }
          if (n.targetView) {
            const openBtn = el("button", "btn btn--primary btn--sm", "Open record");
            openBtn.type = "button";
            openBtn.addEventListener("click", async () => {
              if (!n.isRead) {
                await apiFetch(`/api/student/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
              }
              const targetId = n.targetView === "opportunities" || n.targetView === "internships" ? n.targetId : null;
              navigateTo(n.targetView, targetId);
            });
            actions.appendChild(openBtn);
          }
          foot.appendChild(actions);
          card.appendChild(foot);
          list.appendChild(card);
        });
        notifPanel.appendChild(list);
      }
      wrap.appendChild(notifPanel);

      // Derived real upcoming deadlines (next 14 days)
      const dlPanel = el("section", "panel");
      dlPanel.appendChild(el("h2", "panel__title", "Upcoming deadlines (next 14 days)"));
      if (deadlines.length === 0) {
        const empty = createEmptyState(
          "No upcoming deadlines in the next 14 days",
          "Deadlines from active, institution-approved opportunities, trainings, and events will appear here."
        );
        empty.style.marginTop = "var(--space-4)";
        dlPanel.appendChild(empty);
      } else {
        const list = el("div", "grid-cards");
        list.style.marginTop = "var(--space-4)";
        deadlines.forEach((d) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", d.title));
          info.appendChild(el("p", "item-card__subtitle", `${d.kind} · ${d.subtitle || ""} · Due ${formatDate(d.date)}`));
          top.appendChild(info);
          const openBtn = el("button", "btn btn--secondary btn--sm", "View");
          openBtn.type = "button";
          openBtn.addEventListener("click", () => {
            navigateTo(d.targetView, d.targetView === "opportunities" ? d.id : null);
          });
          top.appendChild(openBtn);
          card.appendChild(top);
          list.appendChild(card);
        });
        dlPanel.appendChild(list);
      }
      wrap.appendChild(dlPanel);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load notifications.");
    }
  }

  // ---------- Router & Init ----------
  async function renderCurrentRoute() {
    clearAlerts();
    state.route = parseHash();
    renderNavLists();

    switch (state.route.view) {
      case "profile":
        await renderProfile();
        break;
      case "skills":
        await renderSkills();
        break;
      case "opportunities":
        await renderOpportunities(state.route.id);
        break;
      case "training":
        await renderTraining();
        break;
      case "applications":
        await renderApplications();
        break;
      case "internships":
        await renderInternships(state.route.id);
        break;
      case "events":
        await renderEvents();
        break;
      case "portfolio":
        await renderPortfolio();
        break;
      case "notifications":
        await renderNotifications();
        break;
      case "account-settings":
        renderPageChrome();
        await window.PortalAccountSettings.render(viewRoot, {
          user: state.user,
          clearAlerts,
          showError,
          showSuccess,
          onEmailUpdated: (nextEmail) => {
            if (state.user && nextEmail) {
              state.user.email = nextEmail;
              updateHeaderAndGate();
            }
          }
        });
        break;
      case "overview":
      default:
        state.route.view = "overview";
        renderNavLists();
        await renderOverview();
        break;
    }
  }

  window.addEventListener("hashchange", renderCurrentRoute);

  async function init() {
    try {
      const [meData, catData] = await Promise.all([
        apiFetch("/api/auth/me"),
        apiFetch("/api/catalog").catch(() => null)
      ]);
      state.user = meData.user;
      state.catalog = catData;

      if (!state.user) {
        window.location.assign("login.html");
        return;
      }
      if (state.user.role !== "student") {
        window.location.replace("portal.html");
        return;
      }

      updateHeaderAndGate();
      await renderCurrentRoute();
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Could not load Student Workspace.");
    }
  }

  init();
})();
