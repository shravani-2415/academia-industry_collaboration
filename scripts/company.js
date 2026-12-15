/* ==========================================================================
   Company Module Workspace Application
   Connected to /api/auth/me, /api/catalog, and /api/company/* endpoints.
   ========================================================================== */

(() => {
  const V = window.PortalValidation;

  const NAV_ITEMS = [
    { key: "overview", label: "Overview", icon: "home" },
    { key: "profile", label: "Company Profile", icon: "building" },
    { key: "opportunities", label: "Opportunities", icon: "briefcase" },
    { key: "applications", label: "Applications", icon: "users" },
    { key: "trainings", label: "Training Programs", icon: "book" },
    { key: "events", label: "Institution Event Requests", icon: "calendar" },
    { key: "collaborations", label: "Faculty Collaborations", icon: "repeat" },
    { key: "reports", label: "Reports", icon: "chart" },
    { key: "notifications", label: "Notifications", icon: "bell" }
  ];

  const PAGE_META = {
    overview: {
      title: "Company Overview",
      subtitle: "Live snapshot of your opportunities, applicant reviews, training capacity, event requests, and faculty collaborations."
    },
    profile: {
      title: "Company Profile",
      subtitle: "Manage your organization details, recruiter contact information, verification status, and data sharing controls."
    },
    opportunities: {
      title: "Opportunities",
      subtitle: "Create guided posts, submit to verified institutions for review, and manage active, paused, closed, or withdrawn listings."
    },
    applications: {
      title: "Applications",
      subtitle: "Review student and faculty applicants, verify mandatory eligibility and shared documents, and record hiring decisions."
    },
    trainings: {
      title: "Training Programs",
      subtitle: "Publish courses, certifications, workshops, and mentorship programs with transparent pricing and live seat tracking."
    },
    events: {
      title: "Institution Event Requests",
      subtitle: "Respond to institution-coordinated guest lectures, workshops, and seminars and assign company representatives."
    },
    collaborations: {
      title: "Faculty Collaborations",
      subtitle: "Initiate Company → Faculty proposals, respond to Faculty → Company requests, and track active engagements."
    },
    reports: {
      title: "Reports",
      subtitle: "Filterable recruitment, training, event, collaboration, and skill demand outcomes computed from live company records."
    },
    notifications: {
      title: "Notifications",
      subtitle: "Real-time updates on institutional reviews, applications, registrations, events, collaborations, and upcoming deadlines."
    },
    "account-settings": {
      title: "Account Settings",
      subtitle: "Update your sign-in email address with verification or change your account password."
    }
  };

  const state = {
    user: null,
    catalog: null,
    overview: null,
    route: { view: "overview", id: null },
    unreadCount: 0,
    oppFilters: { q: "", approval: "", status: "", type: "", audience: "" },
    oppFormOpen: false,
    editingOpp: null,
    oppDraft: null,
    appFilters: { q: "", opportunityId: "", applicantType: "", status: "", eligibility: "" },
    trainingFormOpen: false,
    editingTraining: null,
    trainingDraft: null,
    collabTab: "all",
    reportFilters: { period: "all", institutionId: "", department: "", type: "", status: "" }
  };

  // DOM References
  const desktopNavList = document.getElementById("desktop-nav-list");
  const mobileNavList = document.getElementById("mobile-nav-list");
  const drawerBackdrop = document.getElementById("company-mobile-drawer");
  const drawerToggle = document.getElementById("company-drawer-toggle");
  const drawerCloseBtn = document.getElementById("drawer-close-btn");
  const drawerPanel = drawerBackdrop ? drawerBackdrop.querySelector(".drawer-panel") : null;

  const headerNotifBtn = document.getElementById("header-notifications-btn");
  const headerUnreadBadge = document.getElementById("header-unread-badge");
  const accountMenuBtn = document.getElementById("account-menu-btn");
  const accountMenuPanel = document.getElementById("account-menu-panel");
  const headerAvatar = document.getElementById("header-avatar");
  const headerCompanyName = document.getElementById("header-company-name");
  const menuCompanyName = document.getElementById("menu-company-name");
  const menuRecruiterName = document.getElementById("menu-recruiter-name");
  const menuCompanyEmail = document.getElementById("menu-company-email");
  const menuVerificationPill = document.getElementById("menu-verification-pill");
  const logoutBtn = document.getElementById("logout-btn");

  const breadcrumbsEl = document.getElementById("company-breadcrumbs");
  const pageTitleEl = document.getElementById("page-title");
  const pageSubtitleEl = document.getElementById("page-subtitle");
  const pageHeaderActions = document.getElementById("page-header-actions");
  const verificationGateBanner = document.getElementById("verification-gate-banner");
  const errorBanner = document.getElementById("company-error-banner");
  const successBanner = document.getElementById("company-success-banner");
  const viewRoot = document.getElementById("company-view-root");

  const modalBackdrop = document.getElementById("company-modal-backdrop");
  const modalDialog = modalBackdrop ? modalBackdrop.querySelector(".modal-dialog") : null;
  const modalTitle = document.getElementById("company-modal-title");
  const modalBody = document.getElementById("company-modal-body");
  const modalCloseBtn = document.getElementById("company-modal-close");
  let lastModalTrigger = null;

  // ---------- Utility Helpers ----------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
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
      building: ["M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z", "M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2", "M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2", "M10 6h4", "M10 10h4", "M10 14h4"],
      briefcase: ["M2 7h20v14H2z", "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"],
      users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
      book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
      calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M3 6h18v14H3z"],
      repeat: ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"],
      chart: ["M3 3v18h18", "M18 17V9", "M13 17V5", "M8 17v-3"],
      bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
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
    const st = String(status || "");
    const span = el("span");
    if (["Verified", "Eligible", "Accepted", "Approved", "Selected", "Completed", "Registered", "Active"].includes(st)) {
      span.className = "status-pill status-pill--verified";
    } else if (["Clarification Requested", "Needs correction", "Returned", "Awaiting information", "Pending Fee Confirmation", "Milestone Review", "Paused", "Interview", "Shortlisted"].includes(st)) {
      span.className = "status-pill status-pill--correction";
    } else if (["Rejected", "Not eligible", "Cancelled", "Withdrawn", "Closed", "Expired"].includes(st)) {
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
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function formatDateTime(val) {
    if (!val) return "Not specified";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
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
    box.appendChild(el("h3", "empty-state__title", title));
    box.appendChild(el("p", "empty-state__desc", desc));
    if (actionLabel && typeof onAction === "function") {
      const btn = el("button", "btn btn--primary btn--sm", actionLabel);
      btn.type = "button";
      btn.addEventListener("click", onAction);
      box.appendChild(btn);
    }
    return box;
  }

  function createFormField(id, labelText, opts) {
    const o = opts || {};
    const wrap = el("div", o.fullWidth ? "form-field form-grid__full" : "form-field");
    const label = el("label", "form-label");
    label.setAttribute("for", id);
    label.textContent = labelText + " ";
    if (o.required) {
      const req = el("span", "form-label__required", "*");
      req.setAttribute("aria-hidden", "true");
      label.appendChild(req);
    }
    wrap.appendChild(label);

    let input;
    if (o.type === "textarea") {
      input = document.createElement("textarea");
      input.className = "form-textarea";
      input.rows = o.rows || 4;
    } else if (o.type === "select") {
      input = document.createElement("select");
      input.className = "form-select";
      (o.options || []).forEach((opt) => {
        const option = document.createElement("option");
        if (typeof opt === "object") {
          option.value = opt.value;
          option.textContent = opt.label;
        } else {
          option.value = opt;
          option.textContent = opt;
        }
        input.appendChild(option);
      });
    } else {
      input = document.createElement("input");
      input.className = "form-input";
      input.type = o.type || "text";
      if (input.type === "tel") {
        input.inputMode = "numeric";
        input.maxLength = 10;
        input.pattern = "\\d{10}";
        if (!o.placeholder) input.placeholder = "10-digit number";
      } else if (input.type === "date") {
        input.min = "1900-01-01";
        input.max = "9999-12-31";
      }
      if (o.min !== undefined) input.min = String(o.min);
      if (o.max !== undefined) input.max = String(o.max);
      if (o.step !== undefined) input.step = String(o.step);
    }
    input.id = id;
    if (o.name) input.name = o.name;
    if (o.placeholder) input.placeholder = o.placeholder;
    if (o.value !== undefined && o.value !== null) input.value = String(o.value);
    if (o.disabled) input.disabled = true;
    wrap.appendChild(input);

    if (o.hint) {
      const hint = el("span", "form-hint", o.hint);
      hint.id = `${id}-hint`;
      wrap.appendChild(hint);
    }
    const err = el("span", "form-error");
    err.id = `${id}-error`;
    err.hidden = true;
    wrap.appendChild(err);

    return { wrap, input, err };
  }

  function summarizeFieldErrors(errors, fallback) {
    const entries = Object.entries(errors || {}).filter(([, msg]) => typeof msg === "string" && msg.trim());
    if (entries.length === 0) return fallback || "Please fix the highlighted fields.";
    if (entries.length === 1) return entries[0][1];
    return `Please fix the highlighted fields: ${entries.slice(0, 3).map(([, msg]) => msg).join(" ")}`;
  }

  function applyFieldErrors(container, errors, idPrefix) {
    container.querySelectorAll("[aria-invalid='true']").forEach((n) => n.removeAttribute("aria-invalid"));
    container.querySelectorAll(".form-error").forEach((n) => {
      n.textContent = "";
      n.hidden = true;
    });
    let firstInvalid = null;
    Object.entries(errors || {}).forEach(([key, msg]) => {
      const input = document.getElementById(`${idPrefix}${key}`);
      const errEl = document.getElementById(`${idPrefix}${key}-error`);
      if (input) {
        input.setAttribute("aria-invalid", "true");
        if (!firstInvalid) firstInvalid = input;
      }
      if (errEl) {
        errEl.textContent = msg;
        errEl.hidden = false;
      }
    });
    if (firstInvalid) firstInvalid.focus();
  }

  // ---------- Modal & Drawer Controls ----------
  function openModal(title, renderFn, triggerEl, extraWide) {
    lastModalTrigger = triggerEl || document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = "";
    if (modalDialog) {
      modalDialog.className = extraWide ? "modal-dialog modal-dialog--xl" : "modal-dialog modal-dialog--wide";
    }
    renderFn(modalBody);
    modalBackdrop.hidden = false;
    modalBackdrop.setAttribute("aria-hidden", "false");
    if (modalDialog) modalDialog.focus();
  }

  function closeModal() {
    modalBackdrop.hidden = true;
    modalBackdrop.setAttribute("aria-hidden", "true");
    modalBody.innerHTML = "";
    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener("click", closeModal);
  if (modalBackdrop) {
    modalBackdrop.addEventListener("click", (e) => {
      if (e.target === modalBackdrop) closeModal();
    });
  }

  function openDrawer() {
    if (!drawerBackdrop) return;
    drawerBackdrop.hidden = false;
    drawerBackdrop.setAttribute("aria-hidden", "false");
    if (drawerToggle) drawerToggle.setAttribute("aria-expanded", "true");
    if (drawerPanel) drawerPanel.focus();
  }

  function closeDrawer() {
    if (!drawerBackdrop) return;
    drawerBackdrop.hidden = true;
    drawerBackdrop.setAttribute("aria-hidden", "true");
    if (drawerToggle) drawerToggle.setAttribute("aria-expanded", "false");
  }

  if (drawerToggle) drawerToggle.addEventListener("click", openDrawer);
  if (drawerCloseBtn) drawerCloseBtn.addEventListener("click", closeDrawer);
  if (drawerBackdrop) {
    drawerBackdrop.addEventListener("click", (e) => {
      if (e.target === drawerBackdrop) closeDrawer();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modalBackdrop && !modalBackdrop.hidden) closeModal();
      if (drawerBackdrop && !drawerBackdrop.hidden) closeDrawer();
      if (accountMenuPanel && !accountMenuPanel.hidden) {
        accountMenuPanel.hidden = true;
        if (accountMenuBtn) accountMenuBtn.setAttribute("aria-expanded", "false");
      }
    }
  });

  if (accountMenuBtn && accountMenuPanel) {
    accountMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = accountMenuPanel.hidden;
      accountMenuPanel.hidden = !willOpen;
      accountMenuBtn.setAttribute("aria-expanded", String(willOpen));
    });
    document.addEventListener("click", (e) => {
      if (!accountMenuPanel.hidden && !accountMenuPanel.contains(e.target) && !accountMenuBtn.contains(e.target)) {
        accountMenuPanel.hidden = true;
        accountMenuBtn.setAttribute("aria-expanded", "false");
      }
    });
    accountMenuPanel.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        accountMenuPanel.hidden = true;
        accountMenuBtn.setAttribute("aria-expanded", "false");
        navigateTo(btn.getAttribute("data-nav"));
      });
    });
  }

  if (headerNotifBtn) headerNotifBtn.addEventListener("click", () => navigateTo("notifications"));

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } catch {
        // Ignore network errors on logout
      }
      window.location.assign("login.html");
    });
  }

  // ---------- Navigation & Shell Updates ----------
  function parseHash() {
    const raw = (window.location.hash || "#/overview").replace(/^#\/?/, "");
    const parts = raw.split("/").filter(Boolean);
    const view = NAV_ITEMS.some((n) => n.key === parts[0]) || parts[0] === "account-settings" ? parts[0] : "overview";
    const id = parts[1] ? decodeURIComponent(parts[1]) : null;
    return { view, id };
  }

  function navigateTo(view, id) {
    clearAlerts();
    const targetHash = id ? `#/${view}/${encodeURIComponent(id)}` : `#/${view}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      state.route = { view, id: id || null };
      renderCurrentView();
    }
  }

  function renderNavLists() {
    const lists = [desktopNavList, mobileNavList].filter(Boolean);
    lists.forEach((list) => {
      list.innerHTML = "";
      NAV_ITEMS.forEach((item) => {
        const li = document.createElement("li");
        const btn = el("button", "nav-link");
        btn.type = "button";
        btn.setAttribute("data-nav-key", item.key);
        if (state.route.view === item.key) btn.setAttribute("aria-current", "page");

        const left = el("span", "nav-link__left");
        left.appendChild(createIconSvg(item.icon, 17));
        left.appendChild(el("span", "", item.label));
        btn.appendChild(left);

        if (item.key === "notifications" && state.unreadCount > 0) {
          btn.appendChild(el("span", "nav-link__pill", String(state.unreadCount)));
        }

        btn.addEventListener("click", () => {
          closeDrawer();
          navigateTo(item.key);
        });
        li.appendChild(btn);
        list.appendChild(li);
      });
    });
  }

  function updateHeaderAndGate() {
    const u = state.user;
    if (!u) return;
    const compName = (state.overview && state.overview.companyProfile && state.overview.companyProfile.company.name) || u.companyName || "Company";
    const recName = u.recruiterName || u.fullName || u.email;
    const initials = compName.trim().slice(0, 1).toUpperCase() || "C";

    if (headerAvatar) headerAvatar.textContent = initials;
    if (headerCompanyName) headerCompanyName.textContent = compName;
    if (menuCompanyName) menuCompanyName.textContent = compName;
    if (menuRecruiterName) menuRecruiterName.textContent = u.recruiterRole ? `${recName} · ${u.recruiterRole}` : recName;
    if (menuCompanyEmail) menuCompanyEmail.textContent = u.email;

    if (menuVerificationPill) {
      menuVerificationPill.replaceWith(statusPill(u.verificationStatus));
      const newPill = accountMenuPanel.querySelector(".status-pill");
      if (newPill) newPill.id = "menu-verification-pill";
    }

    if (headerUnreadBadge) {
      if (state.unreadCount > 0) {
        headerUnreadBadge.textContent = state.unreadCount > 99 ? "99+" : String(state.unreadCount);
        headerUnreadBadge.hidden = false;
      } else {
        headerUnreadBadge.hidden = true;
      }
    }

    if (verificationGateBanner) {
      if (u.verificationStatus !== "Verified") {
        verificationGateBanner.hidden = false;
        verificationGateBanner.innerHTML = "";
        verificationGateBanner.appendChild(createIconSvg("info", 18));
        const box = el("div");
        const strong = el("strong", "", `Organization status: ${u.verificationStatus}. `);
        const span = el(
          "span",
          "",
          u.verificationStatus === "Needs correction" || u.verificationStatus === "Rejected"
            ? "Review verification feedback in Company Profile, update your company and recruiter details, and resend for Platform Admin approval. Creating opportunities, managing applicants, trainings, events, and collaborations is unlocked after verification."
            : "While Platform Admin verification is pending, complete your Company Profile. Creating opportunities, reviewing applications, publishing training, responding to events, and initiating collaborations unlock once verified."
        );
        box.appendChild(strong);
        box.appendChild(span);
        verificationGateBanner.appendChild(box);
      } else {
        verificationGateBanner.hidden = true;
      }
    }
  }

  function renderBreadcrumbs() {
    if (!breadcrumbsEl) return;
    breadcrumbsEl.innerHTML = "";
    const homeBtn = el("button", "", "Company Workspace");
    homeBtn.type = "button";
    homeBtn.addEventListener("click", () => navigateTo("overview"));
    breadcrumbsEl.appendChild(homeBtn);
    breadcrumbsEl.appendChild(el("span", "", "/"));
    const meta = PAGE_META[state.route.view] || PAGE_META.overview;
    breadcrumbsEl.appendChild(el("span", "", meta.title));
  }

  function isVerifiedCompany() {
    return Boolean(state.user && state.user.verificationStatus === "Verified");
  }

  function renderVerifiedRequiredNotice(featureName) {
    return createEmptyState(
      `${featureName} requires Platform Admin verification`,
      "Your company account is currently pending verification or needs correction. Complete your Company Profile first, and check Verification History for reviewer notes.",
      "Open Company Profile",
      () => navigateTo("profile")
    );
  }

  // ---------- 1. OVERVIEW ----------
  async function renderOverview() {
    const data = await apiFetch("/api/company/overview");
    state.overview = data;
    state.unreadCount = data.unreadNotificationsCount || 0;
    renderNavLists();
    updateHeaderAndGate();

    pageHeaderActions.innerHTML = "";
    if (isVerifiedCompany()) {
      const btn = el("button", "btn btn--primary btn--sm", "Create opportunity");
      btn.type = "button";
      btn.addEventListener("click", () => {
        state.oppFormOpen = true;
        state.editingOpp = null;
        navigateTo("opportunities");
      });
      pageHeaderActions.appendChild(btn);
    }

    viewRoot.innerHTML = "";

    const opps = data.opportunities || [];
    const apps = data.applications || [];
    const trns = data.trainings || [];
    const events = data.eventRequests || [];
    const collabs = data.collaborations || [];
    const deadlines = data.upcomingDeadlines || [];

    const draftOpps = opps.filter((o) => o.institutionApprovalStatus === "Draft").length;
    const pendingOpps = opps.filter((o) => o.institutionApprovalStatus === "Pending").length;
    const returnedOpps = opps.filter((o) => o.institutionApprovalStatus === "Returned").length;
    const approvedActiveOpps = opps.filter((o) => o.institutionApprovalStatus === "Approved" && o.effectiveStatus === "Active").length;
    const pausedOrClosedOpps = opps.filter((o) => ["Paused", "Closed", "Withdrawn", "Expired"].includes(o.effectiveStatus)).length;

    const needsReviewApps = apps.filter((a) => ["Applied", "Under Review"].includes(a.status));
    const pendingEvents = events.filter((e) => ["Pending", "Clarification Requested"].includes(e.requestStatus));
    const pendingCollabs = collabs.filter((c) => ["Pending", "Clarification Requested"].includes(c.status));

    // Real-data KPI summary cards
    const statsGrid = el("div", "company-stats-grid");
    const addStat = (label, value, hint, tone, targetView) => {
      const card = el("div", `company-stat-card ${tone || ""}`);
      card.appendChild(el("div", "company-stat-card__label", label));
      card.appendChild(el("div", "company-stat-card__value", String(value)));
      card.appendChild(el("div", "company-stat-card__hint", hint));
      if (targetView) {
        const link = el("button", "text-action", "Open section");
        link.type = "button";
        link.style.alignSelf = "flex-start";
        link.addEventListener("click", () => navigateTo(targetView));
        card.appendChild(link);
      }
      statsGrid.appendChild(card);
    };

    addStat(
      "Active Approved Opportunities",
      approvedActiveOpps,
      `${pendingOpps} pending review · ${returnedOpps} returned · ${draftOpps} draft · ${pausedOrClosedOpps} paused/closed`,
      "company-stat-card--mint",
      "opportunities"
    );
    addStat(
      "Applications Needing Review",
      needsReviewApps.length,
      `${apps.length} total applications received across your opportunities`,
      "company-stat-card--lavender",
      "applications"
    );
    addStat(
      "Training Programs",
      trns.length,
      `${trns.reduce((acc, t) => acc + (t.registeredCount || 0), 0)} active registrations across your programs`,
      "",
      "trainings"
    );
    addStat(
      "Events & Collaborations",
      pendingEvents.length + pendingCollabs.length,
      `${pendingEvents.length} event request(s) awaiting response · ${pendingCollabs.length} active/pending collaboration(s)`,
      "",
      pendingEvents.length > 0 ? "events" : "collaborations"
    );
    viewRoot.appendChild(statsGrid);

    // Two-column operational sections
    const grid = el("div", "grid-2");

    // Left: Applications needing review + Opportunities by state
    const leftPanel = el("section", "panel");
    const lpHead = el("div", "panel__header");
    lpHead.appendChild(el("h2", "panel__title", "Applications needing recruiter review"));
    const lpBtn = el("button", "btn btn--ghost btn--sm", "View all");
    lpBtn.type = "button";
    lpBtn.addEventListener("click", () => navigateTo("applications"));
    lpHead.appendChild(lpBtn);
    leftPanel.appendChild(lpHead);

    if (!isVerifiedCompany()) {
      leftPanel.appendChild(createEmptyState("Verification pending", "Complete your Company Profile while the Platform Admin reviews your company account.", "Complete Company Profile", () => navigateTo("profile")));
    } else if (needsReviewApps.length === 0) {
      leftPanel.appendChild(createEmptyState("No applications awaiting review", "When students or faculty apply to your institution-approved opportunities, they appear here.", "Manage opportunities", () => navigateTo("opportunities")));
    } else {
      const ul = el("ul", "company-list-compact");
      needsReviewApps.slice(0, 5).forEach((app) => {
        const li = el("li", "company-list-compact__item");
        const info = el("div");
        info.appendChild(el("strong", "", `${app.candidate.fullName} (${app.applicantType})`));
        info.appendChild(el("div", "item-card__subtitle", `${app.opportunityTitle} · ${app.institutionName}`));
        li.appendChild(info);
        const right = el("div", "btn-row");
        right.appendChild(statusPill(app.eligibilityAssessment.status));
        right.appendChild(statusPill(app.status));
        li.appendChild(right);
        ul.appendChild(li);
      });
      leftPanel.appendChild(ul);
    }
    grid.appendChild(leftPanel);

    // Right: Training seats & Event / Collaboration queue
    const rightPanel = el("section", "panel");
    const rpHead = el("div", "panel__header");
    rpHead.appendChild(el("h2", "panel__title", "Training seats & pending requests"));
    const rpBtn = el("button", "btn btn--ghost btn--sm", "Training programs");
    rpBtn.type = "button";
    rpBtn.addEventListener("click", () => navigateTo("trainings"));
    rpHead.appendChild(rpBtn);
    rightPanel.appendChild(rpHead);

    if (trns.length === 0 && pendingEvents.length === 0 && collabs.length === 0) {
      rightPanel.appendChild(createEmptyState("No training programs, events, or collaborations yet", "Publish a training program or initiate a faculty collaboration request.", "Create training program", () => {
        state.trainingFormOpen = true;
        navigateTo("trainings");
      }));
    } else {
      const ul = el("ul", "company-list-compact");
      trns.slice(0, 3).forEach((t) => {
        const li = el("li", "company-list-compact__item");
        const info = el("div");
        info.appendChild(el("strong", "", t.title));
        const seatText = t.capacity !== null ? `${t.registeredCount} / ${t.capacity} registered (${t.seatsRemaining} left)` : `${t.registeredCount} registered (Unlimited seats)`;
        info.appendChild(el("div", "item-card__subtitle", `${t.priceDisplay} · ${seatText}`));
        li.appendChild(info);
        li.appendChild(statusPill(t.institutionApprovalStatus));
        ul.appendChild(li);
      });
      pendingEvents.slice(0, 3).forEach((ev) => {
        const li = el("li", "company-list-compact__item");
        const info = el("div");
        info.appendChild(el("strong", "", `Event Request: ${ev.title}`));
        info.appendChild(el("div", "item-card__subtitle", `${ev.institutionName} · ${formatDate(ev.eventDate)}`));
        li.appendChild(info);
        li.appendChild(statusPill(ev.requestStatus));
        ul.appendChild(li);
      });
      collabs.slice(0, 3).forEach((col) => {
        const li = el("li", "company-list-compact__item");
        const info = el("div");
        info.appendChild(el("strong", "", `Collaboration: ${col.title}`));
        info.appendChild(el("div", "item-card__subtitle", `${col.facultyName} (${col.institutionName})`));
        li.appendChild(info);
        li.appendChild(statusPill(col.status));
        ul.appendChild(li);
      });
      rightPanel.appendChild(ul);
    }
    grid.appendChild(rightPanel);
    viewRoot.appendChild(grid);

    // Deadlines & Recent updates
    const bottomGrid = el("div", "grid-2");
    const dlPanel = el("section", "panel panel--mint");
    dlPanel.appendChild(el("h2", "panel__title", "Upcoming deadlines & scheduled events (14 days)"));
    dlPanel.style.marginBottom = "0";
    if (deadlines.length === 0) {
      dlPanel.appendChild(el("p", "item-card__subtitle", "No upcoming opportunity deadlines, training dates, or accepted events in the next 14 days."));
    } else {
      const ul = el("ul", "company-list-compact");
      ul.style.marginTop = "var(--space-3)";
      deadlines.forEach((d) => {
        const li = el("li", "company-list-compact__item");
        const info = el("div");
        info.appendChild(el("strong", "", d.title));
        info.appendChild(el("div", "item-card__subtitle", `${d.kind} · ${formatDate(d.date)}`));
        li.appendChild(info);
        const go = el("button", "btn btn--secondary btn--sm", "Open");
        go.type = "button";
        go.addEventListener("click", () => navigateTo(d.targetView));
        li.appendChild(go);
        ul.appendChild(li);
      });
      dlPanel.appendChild(ul);
    }
    bottomGrid.appendChild(dlPanel);

    const nPanel = el("section", "panel panel--lavender");
    const nHead = el("div", "panel__header");
    nHead.appendChild(el("h2", "panel__title", "Recent notifications"));
    const nBtn = el("button", "btn btn--ghost btn--sm", "All notifications");
    nBtn.type = "button";
    nBtn.addEventListener("click", () => navigateTo("notifications"));
    nHead.appendChild(nBtn);
    nPanel.appendChild(nHead);
    const recNotifs = data.recentNotifications || [];
    if (recNotifs.length === 0) {
      nPanel.appendChild(el("p", "item-card__subtitle", "No notifications yet. System events appear here automatically."));
    } else {
      const ul = el("ul", "company-list-compact");
      recNotifs.slice(0, 4).forEach((n) => {
        const li = el("li", `company-list-compact__item ${n.isRead ? "" : "notification-item--unread"}`);
        const info = el("div");
        info.appendChild(el("strong", "", n.title));
        if (n.message) info.appendChild(el("div", "item-card__subtitle", n.message));
        info.appendChild(el("div", "item-card__subtitle", formatDateTime(n.createdAt)));
        li.appendChild(info);
        if (!n.isRead) li.appendChild(statusPill("Unread"));
        ul.appendChild(li);
      });
      nPanel.appendChild(ul);
    }
    bottomGrid.appendChild(nPanel);
    viewRoot.appendChild(bottomGrid);
  }

  // ---------- 2. COMPANY PROFILE ----------
  async function renderProfile() {
    const data = await apiFetch("/api/company/profile");
    const comp = data.company || {};
    const rec = data.recruiter || {};
    const history = data.verificationHistory || [];
    const disc = data.sharingDisclosure || {};
    const isVerified = comp.verificationStatus === "Verified";
    const canResubmit = comp.verificationStatus === "Rejected" || comp.verificationStatus === "Needs correction";

    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    // Status Summary
    const statusCard = el("section", "panel panel--lavender");
    const stHead = el("div", "panel__header");
    const stLeft = el("div");
    stLeft.appendChild(el("h2", "panel__title", comp.name || "Company Profile"));
    stLeft.appendChild(el("p", "item-card__subtitle", `Official verified business email: ${comp.officialEmail || rec.email}`));
    stHead.appendChild(stLeft);
    stHead.appendChild(statusPill(comp.verificationStatus));
    statusCard.appendChild(stHead);
    statusCard.appendChild(
      el(
        "p",
        "company-prose",
        isVerified
          ? "Your company identity is verified by the Platform Admin. Verified company name and official contact email remain locked to your organization verification record."
          : canResubmit
            ? "Your profile requires updates before approval. Edit the required organization or recruiter fields below and click Save changes & resend for approval."
            : "Your company verification status is controlled by the Platform Admin. Complete your organization and recruiter profile details below."
      )
    );
    if (canResubmit && history.length > 0 && history[0].reason) {
      const revBanner = el("div", "notice-banner notice-banner--lavender");
      revBanner.style.marginTop = "var(--space-3)";
      revBanner.textContent = `Latest reviewer note (${history[0].outcome}): ${history[0].reason}`;
      statusCard.appendChild(revBanner);
    }
    viewRoot.appendChild(statusCard);

    // Editable Form
    const formPanel = el("section", "panel");
    formPanel.appendChild(el("h2", "panel__title", "Company & Recruiter Details"));
    const form = document.createElement("form");
    form.noValidate = true;
    form.style.marginTop = "var(--space-4)";

    const grid = el("div", "form-grid form-grid--2col");
    const fCompanyName = createFormField("prof-companyName", "Company name", {
      required: true,
      value: comp.name || "",
      disabled: isVerified,
      hint: isVerified ? "Locked after Platform Admin verification." : "Editable while pending verification."
    });
    const fOfficialEmail = createFormField("prof-officialEmail", "Official company email", {
      value: comp.officialEmail || rec.email || "",
      disabled: true,
      hint: "Tied to account sign-in and organization verification."
    });
    const fIndustry = createFormField("prof-industry", "Industry", {
      value: comp.industry || "",
      placeholder: "e.g. Robotics, Cloud Software, FinTech"
    });
    const fLocation = createFormField("prof-location", "Headquarters / Location", {
      value: comp.location || "",
      placeholder: "e.g. Bengaluru, India"
    });
    const fWebsite = createFormField("prof-website", "Company website", {
      type: "url",
      value: comp.website || "",
      placeholder: "https://example.com",
      fullWidth: true
    });
    const fBiz = createFormField("prof-businessDetails", "Company description & business details", {
      type: "textarea",
      required: true,
      value: comp.businessDetails || "",
      fullWidth: true,
      hint: "20 to 2000 characters describing your organization and industry focus."
    });

    const fRecName = createFormField("prof-recruiterName", "Recruiter name", {
      required: true,
      value: rec.recruiterName || rec.name || ""
    });
    const fRecRole = createFormField("prof-recruiterRole", "Recruiter role or title", {
      required: true,
      value: rec.recruiterRole || rec.role || ""
    });
    const fRecPhone = createFormField("prof-recruiterPhone", "Recruiter contact phone", {
      type: "tel",
      required: true,
      value: rec.recruiterPhone || rec.phone || "",
      hint: "Kept restricted to relevant institutions and authorized workflows."
    });

    [fCompanyName, fOfficialEmail, fIndustry, fLocation, fWebsite, fBiz, fRecName, fRecRole, fRecPhone].forEach((f) => grid.appendChild(f.wrap));
    form.appendChild(grid);

    const actions = el("div", "auth-actions-row");
    actions.style.marginTop = "var(--space-5)";
    const saveBtn = el("button", canResubmit ? "btn btn--secondary" : "btn btn--primary", canResubmit ? "Save changes only" : "Save company profile");
    saveBtn.type = "button";
    actions.appendChild(saveBtn);
    let resendBtn = null;
    if (canResubmit) {
      resendBtn = el("button", "btn btn--primary", "Save changes & resend for approval");
      resendBtn.type = "button";
      actions.appendChild(resendBtn);
    }
    form.appendChild(actions);

    async function submitCompanyProfile(resubmitForApproval) {
      clearAlerts();
      const payload = {
        companyName: fCompanyName.input.value,
        industry: fIndustry.input.value,
        location: fLocation.input.value,
        website: fWebsite.input.value,
        businessDetails: fBiz.input.value,
        recruiterName: fRecName.input.value,
        recruiterRole: fRecRole.input.value,
        recruiterPhone: fRecPhone.input.value,
        resubmitForApproval: Boolean(resubmitForApproval)
      };
      const check = V.validateCompanyProfileUpdate(payload, { lockCompanyIdentity: isVerified });
      if (!check.valid) {
        applyFieldErrors(form, check.errors, "prof-");
        showError(summarizeFieldErrors(check.errors, "Please fix the highlighted profile fields."));
        return;
      }
      saveBtn.disabled = true;
      if (resendBtn) resendBtn.disabled = true;
      try {
        const res = await apiFetch("/api/company/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (state.user) {
          if (res.company) {
            state.user.companyName = res.company.name || state.user.companyName;
            if (res.company.verificationStatus) state.user.verificationStatus = res.company.verificationStatus;
          }
          if (res.recruiter) {
            state.user.recruiterName = res.recruiter.recruiterName || res.recruiter.name || state.user.recruiterName;
            state.user.recruiterRole = res.recruiter.recruiterRole || res.recruiter.role || state.user.recruiterRole;
            state.user.recruiterPhone = res.recruiter.recruiterPhone || res.recruiter.phone || state.user.recruiterPhone;
          }
        }
        if (state.overview && res.company) state.overview.companyProfile = res;
        updateHeaderAndGate();
        showSuccess(res.message || "Company profile saved.");
        renderProfile();
      } catch (err) {
        const fieldErrs = (err.data && err.data.errors) || {};
        if (Object.keys(fieldErrs).length > 0) applyFieldErrors(form, fieldErrs, "prof-");
        showError(summarizeFieldErrors(fieldErrs, err.message));
      } finally {
        saveBtn.disabled = false;
        if (resendBtn) resendBtn.disabled = false;
      }
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submitCompanyProfile(canResubmit);
    });
    saveBtn.addEventListener("click", () => submitCompanyProfile(false));
    if (resendBtn) resendBtn.addEventListener("click", () => submitCompanyProfile(true));

    formPanel.appendChild(form);
    viewRoot.appendChild(formPanel);

    // Privacy & Sharing Disclosure
    const discPanel = el("section", "panel");
    discPanel.appendChild(el("h2", "panel__title", "Data visibility & contact privacy"));
    const discGrid = el("div", "company-disclosure-grid");
    discGrid.style.marginTop = "var(--space-4)";
    const addDiscCard = (title, items) => {
      const c = el("div", "company-disclosure-card");
      c.appendChild(el("strong", "", title));
      const ul = document.createElement("ul");
      (items || []).forEach((it) => ul.appendChild(el("li", "", it)));
      c.appendChild(ul);
      discGrid.appendChild(c);
    };
    addDiscCard("Visible to verified institutions", disc.sharedWithInstitutions);
    addDiscCard("Visible to approved applicants", disc.sharedWithApplicants);
    addDiscCard("Kept private & restricted", disc.keptPrivate);
    discPanel.appendChild(discGrid);
    viewRoot.appendChild(discPanel);

    // Verification History
    const histPanel = el("section", "panel");
    histPanel.appendChild(el("h2", "panel__title", "Verification decision history"));
    if (history.length === 0) {
      histPanel.appendChild(el("p", "item-card__subtitle", "No verification decisions recorded yet."));
    } else {
      const ul = el("ul", "timeline");
      ul.style.marginTop = "var(--space-4)";
      history.forEach((h) => {
        const li = el("li", "timeline__item");
        li.appendChild(el("strong", "", `${h.outcome} — ${h.decidedByName || "Platform Admin"}`));
        li.appendChild(el("div", "item-card__subtitle", `${formatDateTime(h.decidedAt)} · ${h.reason}`));
        ul.appendChild(li);
      });
      histPanel.appendChild(ul);
    }
    viewRoot.appendChild(histPanel);
  }

  // ---------- 3. OPPORTUNITIES ----------
  function buildDefaultOppDraft(opp) {
    if (opp) {
      return {
        institutionIds: opp.institutionId ? [opp.institutionId] : [],
        title: opp.title || "",
        type: opp.type || (state.catalog ? state.catalog.opportunityTypes[0] : "Internship"),
        description: opp.description || "",
        companyContact: opp.companyContact || "",
        audience: Array.isArray(opp.audience) && opp.audience.length > 0 ? [...opp.audience] : ["student"],
        deliveryMode: opp.deliveryMode || "Hybrid",
        location: opp.location || "",
        duration: opp.duration || "",
        stipendOrSalary: opp.stipendOrSalary || "",
        startDate: opp.startDate || "",
        deadline: opp.deadline || "",
        capacity: opp.capacity !== null && opp.capacity !== undefined ? String(opp.capacity) : "",
        requiredSkills: (opp.requiredSkills || []).join(", "),
        preferredSkills: (opp.preferredSkills || []).join(", "),
        expectedProficiency: opp.expectedProficiency || "",
        requiredDocuments: Array.isArray(opp.requiredDocuments) ? [...opp.requiredDocuments] : [],
        eligibility: {
          allowedDepartments: (opp.eligibility && opp.eligibility.allowedDepartments) || [],
          allowedPrograms: (opp.eligibility && opp.eligibility.allowedPrograms) || [],
          allowedStudyYears: (opp.eligibility && opp.eligibility.allowedStudyYears) || [],
          allowedDesignations: (opp.eligibility && opp.eligibility.allowedDesignations) || [],
          minCgpa: opp.eligibility && opp.eligibility.minCgpa !== null && opp.eligibility.minCgpa !== undefined ? String(opp.eligibility.minCgpa) : "",
          backlogRule: (opp.eligibility && opp.eligibility.backlogRule) || "No backlog restriction",
          experienceRequirements: (opp.eligibility && opp.eligibility.experienceRequirements) || "",
          preferredCriteria: (opp.eligibility && opp.eligibility.preferredCriteria) || "",
          notes: (opp.eligibility && opp.eligibility.notes) || "",
          requireVerifiedDocuments: Boolean(opp.eligibility && opp.eligibility.requireVerifiedDocuments),
          requireExpertise: Boolean(opp.eligibility && opp.eligibility.requireExpertise)
        }
      };
    }
    const u = state.user || {};
    return {
      institutionIds: [],
      title: "",
      type: state.catalog ? state.catalog.opportunityTypes[1] || "Internship" : "Internship",
      description: "",
      companyContact: u.recruiterName ? `${u.recruiterName} (${u.email})` : u.email || "",
      audience: ["student"],
      deliveryMode: "Hybrid",
      location: "",
      duration: "",
      stipendOrSalary: "",
      startDate: "",
      deadline: "",
      capacity: "",
      requiredSkills: "",
      preferredSkills: "",
      expectedProficiency: "Intermediate",
      requiredDocuments: [],
      eligibility: {
        allowedDepartments: [],
        allowedPrograms: [],
        allowedStudyYears: [],
        allowedDesignations: [],
        minCgpa: "",
        backlogRule: "No backlog restriction",
        experienceRequirements: "",
        preferredCriteria: "",
        notes: "",
        requireVerifiedDocuments: false,
        requireExpertise: false
      }
    };
  }

  function renderCheckboxGroup(idPrefix, labelText, options, selectedValues, onChange) {
    const wrap = el("div", "form-field form-grid__full");
    wrap.appendChild(el("span", "form-label", labelText));
    const grid = el("div", "company-checkbox-grid");
    const selectedSet = new Set(selectedValues || []);
    options.forEach((opt, idx) => {
      const val = typeof opt === "object" ? opt.value : opt;
      const text = typeof opt === "object" ? opt.label : opt;
      const lbl = el("label", "checkbox-row");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.id = `${idPrefix}-${idx}`;
      cb.value = val;
      cb.checked = selectedSet.has(val);
      cb.addEventListener("change", () => {
        if (cb.checked) selectedSet.add(val);
        else selectedSet.delete(val);
        onChange(Array.from(selectedSet));
      });
      lbl.appendChild(cb);
      lbl.appendChild(el("span", "", text));
      grid.appendChild(lbl);
    });
    wrap.appendChild(grid);
    return wrap;
  }

  function openOpportunityPreviewModal(payload, instNames, onConfirmSubmit) {
    openModal(
      "Opportunity Preview (Before Submission)",
      (bodyEl) => {
        bodyEl.appendChild(
          el(
            "div",
            "notice-banner notice-banner--lavender",
            "Review how institutions and approved applicants will see this listing. Submitting sends it to the selected institution(s) for review before any student or faculty access."
          )
        );
        const box = el("div", "company-section-box");
        box.style.marginTop = "var(--space-4)";
        box.appendChild(el("h3", "item-card__title", `${payload.title} (${payload.type})`));
        box.appendChild(el("p", "company-prose", payload.description));

        const meta = el("div", "meta-grid");
        const addM = (k, v) => {
          const d = el("div");
          d.appendChild(el("strong", "", `${k}: `));
          d.appendChild(document.createTextNode(v || "Not specified"));
          meta.appendChild(d);
        };
        addM("Target Institution(s)", instNames.join(", ") || "Selected institution");
        addM("Intended Audience", payload.audience.join(", "));
        addM("Mode & Location", `${payload.deliveryMode}${payload.location ? ` · ${payload.location}` : ""}`);
        addM("Duration & Compensation", `${payload.duration || "Flexible"}${payload.stipendOrSalary ? ` · ${payload.stipendOrSalary}` : ""}`);
        addM("Start & Deadline", `${payload.startDate || "TBD"} · Deadline: ${payload.deadline || "Open"}`);
        addM("Capacity", payload.capacity ? String(payload.capacity) : "Not capped");
        addM("Company Contact", payload.companyContact || "Default recruiter contact");
        box.appendChild(meta);

        const mandBox = el("div", "company-section-box company-section-box--lavender");
        mandBox.appendChild(el("h4", "company-section-box__title", "Mandatory Criteria & Required Skills / Documents"));
        mandBox.appendChild(el("p", "item-card__subtitle", `Required Skills (${payload.expectedProficiency || "Standard"}): ${(payload.requiredSkills || []).join(", ") || "None"}`));
        mandBox.appendChild(el("p", "item-card__subtitle", `Required Documents: ${(payload.requiredDocuments || []).join(", ") || "None"}${payload.eligibility.requireVerifiedDocuments ? " (Verified documents required)" : ""}`));
        mandBox.appendChild(el("p", "item-card__subtitle", `Departments: ${(payload.eligibility.allowedDepartments || []).join(", ") || "All"} · Min CGPA: ${payload.eligibility.minCgpa ?? "None"} · Backlogs: ${payload.eligibility.backlogRule || "No restriction"}`));
        if (payload.eligibility.experienceRequirements) {
          mandBox.appendChild(el("p", "item-card__subtitle", `Experience / Project requirements: ${payload.eligibility.experienceRequirements}`));
        }
        box.appendChild(mandBox);

        const prefBox = el("div", "company-section-box company-section-box--mint");
        prefBox.appendChild(el("h4", "company-section-box__title", "Preferred Criteria (Comparison Only)"));
        prefBox.appendChild(el("p", "item-card__subtitle", `Preferred Skills: ${(payload.preferredSkills || []).join(", ") || "None"}`));
        if (payload.eligibility.preferredCriteria) {
          prefBox.appendChild(el("p", "item-card__subtitle", payload.eligibility.preferredCriteria));
        }
        box.appendChild(prefBox);

        bodyEl.appendChild(box);

        const row = el("div", "auth-actions-row");
        row.style.marginTop = "var(--space-5)";
        const editMoreBtn = el("button", "btn btn--secondary", "Back to edit");
        editMoreBtn.type = "button";
        editMoreBtn.addEventListener("click", closeModal);
        const confirmBtn = el("button", "btn btn--primary", "Confirm & submit for review");
        confirmBtn.type = "button";
        confirmBtn.addEventListener("click", async () => {
          confirmBtn.disabled = true;
          await onConfirmSubmit();
          closeModal();
        });
        row.appendChild(editMoreBtn);
        row.appendChild(confirmBtn);
        bodyEl.appendChild(row);
      },
      null,
      true
    );
  }

  function renderOpportunityFormPanel(approvedInstitutes, onDone) {
    const isEdit = Boolean(state.editingOpp);
    const draft = state.oppDraft || buildDefaultOppDraft(state.editingOpp);
    state.oppDraft = draft;
    const cat = state.catalog || {};

    const panel = el("section", "panel panel--lavender");
    const head = el("div", "panel__header");
    head.appendChild(el("h2", "panel__title", isEdit ? `Edit Opportunity: ${state.editingOpp.title}` : "Create Guided Opportunity"));
    const cancelBtn = el("button", "btn btn--ghost btn--sm", "Close form");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", () => {
      state.oppFormOpen = false;
      state.editingOpp = null;
      state.oppDraft = null;
      renderOpportunities();
    });
    head.appendChild(cancelBtn);
    panel.appendChild(head);

    if (isEdit && state.editingOpp.institutionApprovalStatus === "Approved") {
      panel.appendChild(
        el(
          "div",
          "notice-banner notice-banner--mint",
          "Note: Material edits to an approved post (audience, eligibility criteria, required/preferred skills, required documents, deadline, type, or delivery mode) automatically return the post to Pending institutional review."
        )
      );
    }

    const form = document.createElement("form");
    form.noValidate = true;
    form.style.marginTop = "var(--space-4)";
    form.style.display = "flex";
    form.style.flexDirection = "column";
    form.style.gap = "var(--space-5)";

    // Section A: Core & Audience & Institutions
    const coreBox = el("div", "company-section-box");
    coreBox.appendChild(el("h3", "company-section-box__title", "1. Core details, audience & target institutions"));
    const g1 = el("div", "form-grid form-grid--2col");

    const fTitle = createFormField("opp-title", "Opportunity title", { required: true, value: draft.title, placeholder: "e.g. Cloud Backend Engineering Intern" });
    const fType = createFormField("opp-type", "Opportunity type", { type: "select", required: true, options: cat.opportunityTypes || ["Internship", "Job"], value: draft.type });
    const fMode = createFormField("opp-deliveryMode", "Delivery mode", { type: "select", required: true, options: cat.deliveryModes || ["On-site", "Remote", "Hybrid"], value: draft.deliveryMode });
    const fLoc = createFormField("opp-location", "Location (required if On-site)", { value: draft.location, placeholder: "e.g. Pune / Hybrid" });
    const fDur = createFormField("opp-duration", "Duration", { value: draft.duration, placeholder: "e.g. 6 months" });
    const fComp = createFormField("opp-stipendOrSalary", "Stipend / Salary / Honorarium", { value: draft.stipendOrSalary, placeholder: "e.g. INR 25,000 / month" });
    const fStart = createFormField("opp-startDate", "Start date", { type: "date", value: draft.startDate });
    const fDeadline = createFormField("opp-deadline", "Application deadline", { type: "date", value: draft.deadline });
    const fCap = createFormField("opp-capacity", "Capacity (optional)", { type: "number", min: 1, value: draft.capacity, placeholder: "Leave blank if uncapped" });
    const fContact = createFormField("opp-companyContact", "Authorized company contact", { value: draft.companyContact, placeholder: "Recruiter name & official email" });
    const fDesc = createFormField("opp-description", "Role / opportunity description", { type: "textarea", required: true, value: draft.description, fullWidth: true, hint: "Include responsibilities, deliverables, and program overview (20–4000 chars)." });

    [fTitle, fType, fMode, fLoc, fDur, fComp, fStart, fDeadline, fCap, fContact, fDesc].forEach((f) => g1.appendChild(f.wrap));

    // Audience checkboxes
    const audWrap = el("div", "form-field form-grid__full");
    audWrap.appendChild(el("span", "form-label", "Intended audience *"));
    const audGrid = el("div", "company-checkbox-grid");
    [
      { value: "student", label: "Students (Jobs, Internships, Apprenticeships, Live Projects, Workshops)" },
      { value: "faculty", label: "Faculty (Faculty Internships, FDPs, Consultancy, Research, Mentorship)" }
    ].forEach((opt, i) => {
      const lbl = el("label", "checkbox-row");
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.id = `opp-audience-${i}`;
      cb.checked = draft.audience.includes(opt.value);
      cb.addEventListener("change", () => {
        if (cb.checked && !draft.audience.includes(opt.value)) draft.audience.push(opt.value);
        if (!cb.checked) draft.audience = draft.audience.filter((a) => a !== opt.value);
        updateAudienceVisibility();
      });
      lbl.appendChild(cb);
      lbl.appendChild(el("span", "", opt.label));
      audGrid.appendChild(lbl);
    });
    audWrap.appendChild(audGrid);
    const audErr = el("span", "form-error");
    audErr.id = "opp-audience-error";
    audErr.hidden = true;
    audWrap.appendChild(audErr);
    g1.appendChild(audWrap);

    // Institutions checkboxes (create) or read-only (edit)
    if (!isEdit) {
      const instWrap = renderCheckboxGroup(
        "opp-inst",
        "Submit to verified institution(s) *",
        approvedInstitutes.map((i) => ({ value: i.id, label: i.name })),
        draft.institutionIds,
        (vals) => { draft.institutionIds = vals; }
      );
      const instErr = el("span", "form-error");
      instErr.id = "opp-institutionIds-error";
      instErr.hidden = true;
      instWrap.appendChild(instErr);
      g1.appendChild(instWrap);
    } else {
      const instRead = createFormField("opp-inst-ro", "Target institution", {
        value: state.editingOpp.institutionName || state.editingOpp.institutionId,
        disabled: true
      });
      g1.appendChild(instRead.wrap);
    }

    coreBox.appendChild(g1);
    form.appendChild(coreBox);

    // Section B: Mandatory Criteria
    const mandBox = el("div", "company-section-box");
    mandBox.appendChild(el("h3", "company-section-box__title", "2. Mandatory Criteria & Required Skills / Documents (determines Eligible vs Not Eligible)"));
    const g2 = el("div", "form-grid form-grid--2col");

    const fReqSkills = createFormField("opp-requiredSkills", "Required skills (comma-separated)", { value: draft.requiredSkills, placeholder: "e.g. Python, SQL, REST APIs" });
    const fProf = createFormField("opp-expectedProficiency", "Expected skill proficiency", {
      type: "select",
      options: ["", ...(cat.proficiencyLevels || ["Foundational", "Intermediate", "Advanced", "Production / Research"])],
      value: draft.expectedProficiency
    });
    g2.appendChild(fReqSkills.wrap);
    g2.appendChild(fProf.wrap);

    g2.appendChild(renderCheckboxGroup("opp-dept", "Eligible departments (leave all unchecked for all departments)", cat.departments || [], draft.eligibility.allowedDepartments, (vals) => { draft.eligibility.allowedDepartments = vals; }));

    const studentEligContainer = el("div", "form-grid form-grid--2col form-grid__full");
    studentEligContainer.appendChild(renderCheckboxGroup("opp-prog", "Eligible courses / programs (Students)", cat.courses || [], draft.eligibility.allowedPrograms, (vals) => { draft.eligibility.allowedPrograms = vals; }));
    studentEligContainer.appendChild(renderCheckboxGroup("opp-year", "Eligible study years (Students)", cat.studyYears || [], draft.eligibility.allowedStudyYears, (vals) => { draft.eligibility.allowedStudyYears = vals; }));
    const fMinCgpa = createFormField("opp-minCgpa", "Minimum CGPA (0–10 scale, optional)", { type: "number", min: 0, max: 10, step: "0.1", value: draft.eligibility.minCgpa });
    const fBacklog = createFormField("opp-backlogRule", "Backlog rule", { type: "select", options: cat.backlogRules || ["No backlog restriction", "No active backlogs"], value: draft.eligibility.backlogRule });
    studentEligContainer.appendChild(fMinCgpa.wrap);
    studentEligContainer.appendChild(fBacklog.wrap);
    g2.appendChild(studentEligContainer);

    const facultyEligContainer = el("div", "form-grid form-grid--2col form-grid__full");
    facultyEligContainer.appendChild(renderCheckboxGroup("opp-desig", "Eligible faculty designations (Faculty)", cat.facultyDesignations || [], draft.eligibility.allowedDesignations, (vals) => { draft.eligibility.allowedDesignations = vals; }));
    const reqExpWrap = el("div", "form-field form-grid__full");
    const reqExpLbl = el("label", "checkbox-row");
    const reqExpCb = document.createElement("input");
    reqExpCb.type = "checkbox";
    reqExpCb.checked = draft.eligibility.requireExpertise;
    reqExpCb.addEventListener("change", () => { draft.eligibility.requireExpertise = reqExpCb.checked; });
    reqExpLbl.appendChild(reqExpCb);
    reqExpLbl.appendChild(el("span", "", "Require faculty profile expertise / subjects to be filled before applying"));
    reqExpWrap.appendChild(reqExpLbl);
    facultyEligContainer.appendChild(reqExpWrap);
    g2.appendChild(facultyEligContainer);

    const fExpReq = createFormField("opp-experienceRequirements", "Experience or project requirements (optional)", {
      value: draft.eligibility.experienceRequirements,
      fullWidth: true,
      placeholder: "e.g. At least 1 deployed backend or embedded systems project"
    });
    g2.appendChild(fExpReq.wrap);

    g2.appendChild(renderCheckboxGroup("opp-docs", "Required supporting documents / certificates", cat.documentTypes || [], draft.requiredDocuments, (vals) => { draft.requiredDocuments = vals; }));

    const verDocWrap = el("div", "form-field form-grid__full");
    const verDocLbl = el("label", "checkbox-row");
    const verDocCb = document.createElement("input");
    verDocCb.type = "checkbox";
    verDocCb.checked = draft.eligibility.requireVerifiedDocuments;
    verDocCb.addEventListener("change", () => { draft.eligibility.requireVerifiedDocuments = verDocCb.checked; });
    verDocLbl.appendChild(verDocCb);
    verDocLbl.appendChild(el("span", "", "Require uploaded documents to be institution-verified before student can apply"));
    verDocWrap.appendChild(verDocLbl);
    g2.appendChild(verDocWrap);

    mandBox.appendChild(g2);
    form.appendChild(mandBox);

    // Section C: Preferred Criteria
    const prefBox = el("div", "company-section-box company-section-box--mint");
    prefBox.appendChild(el("h3", "company-section-box__title", "3. Preferred Criteria (helps compare candidates without blocking eligibility)"));
    const g3 = el("div", "form-grid form-grid--2col");
    const fPrefSkills = createFormField("opp-preferredSkills", "Preferred / bonus skills (comma-separated)", { value: draft.preferredSkills, placeholder: "e.g. Docker, TypeScript, Linux" });
    const fPrefCrit = createFormField("opp-preferredCriteria", "Additional preferred criteria", { value: draft.eligibility.preferredCriteria, placeholder: "e.g. Open-source contributions or hackathon experience" });
    const fEligNotes = createFormField("opp-notes", "Notes for institutions and applicants (optional)", { value: draft.eligibility.notes, fullWidth: true });
    [fPrefSkills, fPrefCrit, fEligNotes].forEach((f) => g3.appendChild(f.wrap));
    prefBox.appendChild(g3);
    form.appendChild(prefBox);

    function updateAudienceVisibility() {
      studentEligContainer.hidden = !draft.audience.includes("student");
      facultyEligContainer.hidden = !draft.audience.includes("faculty");
    }
    updateAudienceVisibility();

    function collectPayload(submitForReview) {
      return {
        institutionIds: isEdit ? [state.editingOpp.institutionId] : draft.institutionIds,
        institutionId: isEdit ? state.editingOpp.institutionId : draft.institutionIds[0] || "",
        title: fTitle.input.value,
        type: fType.input.value,
        description: fDesc.input.value,
        companyContact: fContact.input.value,
        audience: draft.audience,
        deliveryMode: fMode.input.value,
        location: fLoc.input.value,
        duration: fDur.input.value,
        stipendOrSalary: fComp.input.value,
        startDate: fStart.input.value,
        deadline: fDeadline.input.value,
        capacity: fCap.input.value === "" ? null : Number(fCap.input.value),
        requiredSkills: V.parseTagList(fReqSkills.input.value, 25),
        preferredSkills: V.parseTagList(fPrefSkills.input.value, 25),
        expectedProficiency: fProf.input.value,
        requiredDocuments: draft.requiredDocuments,
        eligibility: {
          allowedDepartments: draft.eligibility.allowedDepartments,
          allowedPrograms: draft.eligibility.allowedPrograms,
          allowedStudyYears: draft.eligibility.allowedStudyYears,
          allowedDesignations: draft.eligibility.allowedDesignations,
          minCgpa: fMinCgpa.input.value === "" ? null : Number(fMinCgpa.input.value),
          backlogRule: fBacklog.input.value,
          experienceRequirements: fExpReq.input.value,
          preferredCriteria: fPrefCrit.input.value,
          notes: fEligNotes.input.value,
          requireVerifiedDocuments: draft.eligibility.requireVerifiedDocuments,
          requireExpertise: draft.eligibility.requireExpertise
        },
        submitForReview
      };
    }

    async function saveOpportunity(submitForReview) {
      clearAlerts();
      const payload = collectPayload(submitForReview);
      const check = V.validateOpportunityPayload(payload, {
        opportunityTypes: cat.opportunityTypes || [],
        deliveryModes: cat.deliveryModes || [],
        skipInstitutionCheck: isEdit
      });
      if (!check.valid) {
        applyFieldErrors(form, check.errors, "opp-");
        showError(summarizeFieldErrors(check.errors, "Please fix the highlighted opportunity fields."));
        return false;
      }
      try {
        const res = isEdit
          ? await apiFetch(`/api/company/opportunities/${encodeURIComponent(state.editingOpp.id)}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            })
          : await apiFetch("/api/company/opportunities", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
        state.oppFormOpen = false;
        state.editingOpp = null;
        state.oppDraft = null;
        showSuccess(res.message || "Opportunity saved.");
        await onDone();
        return true;
      } catch (err) {
        if (err.data && err.data.errors) applyFieldErrors(form, err.data.errors, "opp-");
        showError(err.message);
        return false;
      }
    }

    const actions = el("div", "auth-actions-row");
    const draftBtn = el("button", "btn btn--secondary", isEdit ? "Save changes" : "Save as draft");
    draftBtn.type = "button";
    draftBtn.addEventListener("click", () => saveOpportunity(false));

    const previewBtn = el("button", "btn btn--primary", isEdit ? "Preview & save / submit" : "Preview & submit for review");
    previewBtn.type = "button";
    previewBtn.addEventListener("click", () => {
      clearAlerts();
      const payload = collectPayload(true);
      const check = V.validateOpportunityPayload(payload, {
        opportunityTypes: cat.opportunityTypes || [],
        deliveryModes: cat.deliveryModes || [],
        skipInstitutionCheck: isEdit
      });
      if (!check.valid) {
        applyFieldErrors(form, check.errors, "opp-");
        showError(summarizeFieldErrors(check.errors, "Please fix the highlighted fields before previewing."));
        return;
      }
      const instNames = isEdit
        ? [state.editingOpp.institutionName]
        : approvedInstitutes.filter((i) => payload.institutionIds.includes(i.id)).map((i) => i.name);
      openOpportunityPreviewModal(payload, instNames, () => saveOpportunity(true));
    });

    actions.appendChild(draftBtn);
    actions.appendChild(previewBtn);
    form.appendChild(actions);

    panel.appendChild(form);
    return panel;
  }

  async function renderOpportunities() {
    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    if (!isVerifiedCompany()) {
      viewRoot.appendChild(renderVerifiedRequiredNotice("Opportunity management"));
      return;
    }

    const [ovData, oppsData] = await Promise.all([
      state.overview ? Promise.resolve(state.overview) : apiFetch("/api/company/overview"),
      apiFetch("/api/company/opportunities")
    ]);
    state.overview = ovData;
    const approvedInstitutes = ovData.approvedInstitutes || [];
    const allOpps = oppsData.opportunities || [];

    const createBtn = el("button", "btn btn--primary btn--sm", state.oppFormOpen ? "Hide form" : "Create opportunity");
    createBtn.type = "button";
    createBtn.addEventListener("click", () => {
      state.oppFormOpen = !state.oppFormOpen;
      state.editingOpp = null;
      state.oppDraft = state.oppFormOpen ? buildDefaultOppDraft(null) : null;
      renderOpportunities();
    });
    pageHeaderActions.appendChild(createBtn);

    if (state.oppFormOpen) {
      viewRoot.appendChild(renderOpportunityFormPanel(approvedInstitutes, renderOpportunities));
    }

    // Filter Bar
    const filterPanel = el("section", "panel");
    const fBar = el("div", "company-filter-bar");
    const fQ = createFormField("filter-opp-q", "Search", { value: state.oppFilters.q, placeholder: "Title, skill, institution..." });
    const fApp = createFormField("filter-opp-approval", "Approval status", {
      type: "select",
      options: [{ value: "", label: "All approvals" }, "Draft", "Pending", "Returned", "Approved", "Rejected"],
      value: state.oppFilters.approval
    });
    const fSt = createFormField("filter-opp-status", "Lifecycle status", {
      type: "select",
      options: [{ value: "", label: "All statuses" }, "Draft", "Active", "Paused", "Closed", "Withdrawn", "Expired"],
      value: state.oppFilters.status
    });
    const fType = createFormField("filter-opp-type", "Type", {
      type: "select",
      options: [{ value: "", label: "All types" }, ...((state.catalog && state.catalog.opportunityTypes) || [])],
      value: state.oppFilters.type
    });
    const fAud = createFormField("filter-opp-aud", "Audience", {
      type: "select",
      options: [{ value: "", label: "All audiences" }, { value: "student", label: "Students" }, { value: "faculty", label: "Faculty" }],
      value: state.oppFilters.audience
    });
    [fQ, fApp, fSt, fType, fAud].forEach((f) => fBar.appendChild(f.wrap));
    filterPanel.appendChild(fBar);

    const listWrap = el("div", "grid-cards");
    function renderFilteredList() {
      listWrap.innerHTML = "";
      const q = state.oppFilters.q.trim().toLowerCase();
      const filtered = allOpps.filter((o) => {
        if (q) {
          const hay = `${o.title} ${o.institutionName} ${o.description} ${(o.requiredSkills || []).join(" ")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (state.oppFilters.approval && o.institutionApprovalStatus !== state.oppFilters.approval) return false;
        if (state.oppFilters.status && o.effectiveStatus !== state.oppFilters.status) return false;
        if (state.oppFilters.type && o.type !== state.oppFilters.type) return false;
        if (state.oppFilters.audience && !(o.audience || []).includes(state.oppFilters.audience)) return false;
        return true;
      });

      if (filtered.length === 0) {
        listWrap.appendChild(
          createEmptyState(
            allOpps.length === 0 ? "No opportunities created yet" : "No matching opportunities",
            allOpps.length === 0
              ? "Create your first opportunity as a draft or submit it to an institution for review."
              : "Try clearing or adjusting your filters.",
            allOpps.length === 0 ? "Create opportunity" : null,
            () => {
              state.oppFormOpen = true;
              state.editingOpp = null;
              state.oppDraft = buildDefaultOppDraft(null);
              renderOpportunities();
            }
          )
        );
        return;
      }

      filtered.forEach((opp) => {
        const card = el("article", "item-card");
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", opp.title));
        left.appendChild(el("p", "item-card__subtitle", `${opp.type} · ${opp.institutionName} · Audience: ${(opp.audience || []).join(", ")}`));
        top.appendChild(left);

        const pills = el("div", "btn-row");
        pills.appendChild(statusPill(opp.institutionApprovalStatus));
        pills.appendChild(statusPill(opp.effectiveStatus));
        top.appendChild(pills);
        card.appendChild(top);

        card.appendChild(el("p", "company-prose", opp.description));

        if (opp.reviewReason) {
          card.appendChild(
            el(
              "div",
              `notice-banner ${opp.institutionApprovalStatus === "Rejected" ? "auth-alert--error" : "notice-banner--lavender"}`,
              `Institution review note: ${opp.reviewReason}`
            )
          );
        }

        const meta = el("div", "meta-grid");
        const addM = (k, v) => {
          const d = el("div");
          d.appendChild(el("strong", "", `${k}: `));
          d.appendChild(document.createTextNode(v));
          meta.appendChild(d);
        };
        addM("Mode", `${opp.deliveryMode}${opp.location ? ` (${opp.location})` : ""}`);
        addM("Deadline", opp.deadline ? formatDate(opp.deadline) : "Not set");
        addM("Applications", `${opp.applicationCount} (${opp.studentApplicationCount} student, ${opp.facultyApplicationCount} faculty)`);
        addM("Compensation", opp.stipendOrSalary || "Not specified");
        card.appendChild(meta);

        if ((opp.requiredSkills || []).length > 0 || (opp.preferredSkills || []).length > 0) {
          const chips = el("div", "chip-list");
          (opp.requiredSkills || []).forEach((s) => chips.appendChild(el("span", "chip", `Required: ${s}`)));
          (opp.preferredSkills || []).forEach((s) => chips.appendChild(el("span", "chip chip--mint", `Preferred: ${s}`)));
          card.appendChild(chips);
        }

        const footer = el("div", "item-card__footer");
        const btns = el("div", "btn-row");

        const editBtn = el("button", "btn btn--secondary btn--sm", "Edit");
        editBtn.type = "button";
        editBtn.addEventListener("click", () => {
          state.editingOpp = opp;
          state.oppDraft = buildDefaultOppDraft(opp);
          state.oppFormOpen = true;
          renderOpportunities();
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
        btns.appendChild(editBtn);

        if (["Draft", "Returned"].includes(opp.institutionApprovalStatus)) {
          const subBtn = el("button", "btn btn--primary btn--sm", "Submit for review");
          subBtn.type = "button";
          subBtn.addEventListener("click", () => performOppAction(opp.id, "submit"));
          btns.appendChild(subBtn);
        }

        if (opp.effectiveStatus === "Active" && opp.institutionApprovalStatus === "Approved") {
          const pauseBtn = el("button", "btn btn--secondary btn--sm", "Pause");
          pauseBtn.type = "button";
          pauseBtn.addEventListener("click", () => performOppAction(opp.id, "pause"));
          btns.appendChild(pauseBtn);
        } else if (opp.status === "Paused" && opp.institutionApprovalStatus === "Approved") {
          const resumeBtn = el("button", "btn btn--green btn--sm", "Resume");
          resumeBtn.type = "button";
          resumeBtn.addEventListener("click", () => performOppAction(opp.id, "resume"));
          btns.appendChild(resumeBtn);
        }

        if (!["Closed", "Withdrawn"].includes(opp.status)) {
          const closeBtn = el("button", "btn btn--ghost btn--sm", "Close");
          closeBtn.type = "button";
          closeBtn.addEventListener("click", () => performOppAction(opp.id, "close"));
          btns.appendChild(closeBtn);

          const wdBtn = el("button", "btn btn--ghost btn--sm", "Withdraw");
          wdBtn.type = "button";
          wdBtn.addEventListener("click", () => performOppAction(opp.id, "withdraw"));
          btns.appendChild(wdBtn);
        }

        const appsBtn = el("button", "btn btn--primary btn--sm", `Review applicants (${opp.applicationCount})`);
        appsBtn.type = "button";
        appsBtn.addEventListener("click", () => {
          state.appFilters.opportunityId = opp.id;
          navigateTo("applications");
        });
        btns.appendChild(appsBtn);

        const histBtn = el("button", "btn btn--ghost btn--sm", "History");
        histBtn.type = "button";
        histBtn.addEventListener("click", () => {
          openModal("Opportunity Status History", (b) => {
            if (!opp.statusHistory || opp.statusHistory.length === 0) {
              b.appendChild(el("p", "item-card__subtitle", "No status transitions recorded."));
              return;
            }
            const ul = el("ul", "timeline");
            opp.statusHistory.forEach((h) => {
              const li = el("li", "timeline__item");
              li.appendChild(el("strong", "", `${h.approvalStatus} / ${h.status}`));
              li.appendChild(el("div", "item-card__subtitle", `${formatDateTime(h.createdAt)} · ${h.actorName || h.actorRole} · ${h.note || ""}`));
              ul.appendChild(li);
            });
            b.appendChild(ul);
          }, histBtn);
        });
        btns.appendChild(histBtn);

        footer.appendChild(btns);
        card.appendChild(footer);
        listWrap.appendChild(card);
      });
    }

    async function performOppAction(oppId, action) {
      clearAlerts();
      try {
        const res = await apiFetch(`/api/company/opportunities/${encodeURIComponent(oppId)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action })
        });
        showSuccess(res.message || "Opportunity updated.");
        renderOpportunities();
      } catch (err) {
        showError(err.message);
      }
    }

    [fQ.input, fApp.input, fSt.input, fType.input, fAud.input].forEach((inp) => {
      inp.addEventListener("input", () => {
        state.oppFilters = {
          q: fQ.input.value,
          approval: fApp.input.value,
          status: fSt.input.value,
          type: fType.input.value,
          audience: fAud.input.value
        };
        renderFilteredList();
      });
    });

    filterPanel.appendChild(listWrap);
    viewRoot.appendChild(filterPanel);
    renderFilteredList();
  }

  // ---------- 4. APPLICATIONS & RECRUITMENT PIPELINE ----------
  function openApplicationPipelineModal(app, onUpdated) {
    openModal(
      `Review Application — ${app.candidate.fullName}`,
      (bodyEl) => {
        const summaryBox = el("div", "company-section-box company-section-box--lavender");
        summaryBox.appendChild(el("h3", "item-card__title", `${app.opportunityTitle} (${app.applicantType === "faculty" ? "Faculty" : "Student"})`));
        const meta = el("div", "meta-grid");
        const addM = (k, v) => {
          const d = el("div");
          d.appendChild(el("strong", "", `${k}: `));
          d.appendChild(document.createTextNode(v));
          meta.appendChild(d);
        };
        addM("Institution", app.institutionName);
        addM("Department", app.candidate.department || "Not specified");
        if (app.applicantType === "student") {
          addM("Program / Year", [app.candidate.program, app.candidate.studyYear].filter(Boolean).join(" · ") || "Not specified");
          addM(
            "CGPA",
            app.candidate.cgpaNotApplicable
              ? "Not applicable"
              : app.candidate.cgpa !== null && app.candidate.cgpa !== undefined
                ? Number(app.candidate.cgpa).toFixed(2)
                : "Not provided"
          );
        } else {
          addM("Designation", app.candidate.designation || "Not specified");
          addM("Contact Phone", app.candidate.sharedPhone || "Private (not shared)");
        }
        addM("Email", app.candidate.email || "Not provided");
        summaryBox.appendChild(meta);
        if (app.coverNote) {
          summaryBox.appendChild(el("p", "company-prose", `Applicant note: ${app.coverNote}`));
        }
        if (app.proposedContribution) {
          summaryBox.appendChild(el("p", "company-prose", `Proposed contribution: ${app.proposedContribution}`));
        }
        bodyEl.appendChild(summaryBox);

        // Mandatory Eligibility vs Skill Compatibility (strictly separated)
        const grid = el("div", "grid-2");
        grid.style.marginTop = "var(--space-4)";

        const eligBox = el("div", "company-section-box");
        const eHead = el("div", "panel__header");
        eHead.style.marginBottom = "0";
        eHead.appendChild(el("h4", "company-section-box__title", "Mandatory Eligibility Checks"));
        eHead.appendChild(statusPill(app.eligibilityAssessment.status));
        eligBox.appendChild(eHead);
        const eList = el("ul", "company-list-compact");
        (app.eligibilityAssessment.checks || []).forEach((chk) => {
          const li = el("li", "company-list-compact__item");
          li.appendChild(el("span", "", `${chk.criterion}: ${chk.detail}`));
          li.appendChild(statusPill(chk.status === "met" ? "Verified" : chk.status === "unmet" ? "Rejected" : "Awaiting information"));
          eList.appendChild(li);
        });
        eligBox.appendChild(eList);
        grid.appendChild(eligBox);

        const skillBox = el("div", "company-section-box company-section-box--mint");
        skillBox.appendChild(el("h4", "company-section-box__title", "Skill & Preferred Criteria Match"));
        skillBox.appendChild(el("p", "item-card__subtitle", app.skillMatch.summary));
        const chips = el("div", "chip-list");
        (app.skillMatch.matchedVerifiedRequired || []).forEach((s) => chips.appendChild(el("span", "chip chip--mint", `Verified: ${s}`)));
        (app.skillMatch.matchedUnverifiedRequired || []).forEach((s) => chips.appendChild(el("span", "chip chip--warn", `Unverified: ${s.skill}`)));
        (app.skillMatch.missingRequired || []).forEach((s) => chips.appendChild(el("span", "chip chip--neutral", `Missing: ${s}`)));
        (app.skillMatch.matchedPreferred || []).forEach((s) => chips.appendChild(el("span", "chip", `Preferred matched: ${s.skill}`)));
        skillBox.appendChild(chips);
        grid.appendChild(skillBox);
        bodyEl.appendChild(grid);

        // Shared Documents (only for student applications)
        if ((app.sharedDocuments || []).length > 0) {
          const docBox = el("div", "company-section-box");
          docBox.style.marginTop = "var(--space-4)";
          docBox.appendChild(el("h4", "company-section-box__title", "Documents Shared With This Application"));
          const ul = el("ul", "company-list-compact");
          app.sharedDocuments.forEach((d) => {
            const li = el("li", "company-list-compact__item");
            const left = el("div");
            left.appendChild(el("strong", "", `${d.title} (${d.documentType})`));
            left.appendChild(el("div", "item-card__subtitle", `${d.fileName} · ${d.status}`));
            li.appendChild(left);
            const links = el("div", "btn-row");
            const viewA = el("a", "btn btn--secondary btn--sm", "View");
            const rawViewUrl = `/api/company/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(d.id)}/file`;
            viewA.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawViewUrl) : rawViewUrl;
            viewA.target = "_blank";
            viewA.rel = "noopener noreferrer";
            const dlA = el("a", "btn btn--ghost btn--sm", "Download");
            const rawDlUrl = `/api/company/applications/${encodeURIComponent(app.id)}/documents/${encodeURIComponent(d.id)}/file?download=1`;
            dlA.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawDlUrl) : rawDlUrl;
            links.appendChild(viewA);
            links.appendChild(dlA);
            li.appendChild(links);
            ul.appendChild(li);
          });
          docBox.appendChild(ul);
          bodyEl.appendChild(docBox);
        }

        // Recruiter Decision Form
        const form = document.createElement("form");
        form.noValidate = true;
        form.className = "company-section-box";
        form.style.marginTop = "var(--space-4)";
        form.appendChild(el("h4", "company-section-box__title", "Update Recruitment Stage & Decision"));
        const fg = el("div", "form-grid form-grid--2col");
        const fSt = createFormField("app-status", "Pipeline stage", {
          type: "select",
          required: true,
          options: (state.catalog && state.catalog.applicationStatuses) || ["Applied", "Under Review", "Shortlisted", "Interview", "Selected", "Rejected"],
          value: app.status
        });
        const fStage = createFormField("app-interviewStage", "Interview stage / round (optional)", {
          value: app.interviewStage || "",
          placeholder: "e.g. Technical Round 1"
        });
        const fDate = createFormField("app-interviewDate", "Interview date & time (optional)", {
          type: "datetime-local",
          value: app.interviewDate ? String(app.interviewDate).slice(0, 16) : ""
        });
        const fNotes = createFormField("app-interviewNotes", "Interview / evaluation notes (optional)", {
          value: app.interviewNotes || ""
        });
        const fDecisionNote = createFormField("app-note", "Decision note (shared in status history)", {
          type: "textarea",
          rows: 2,
          fullWidth: true,
          placeholder: "Record rationale or next instructions for the candidate"
        });
        [fSt, fStage, fDate, fNotes, fDecisionNote].forEach((f) => fg.appendChild(f.wrap));
        form.appendChild(fg);

        const saveBtn = el("button", "btn btn--primary", "Save recruiter decision");
        saveBtn.type = "submit";
        form.appendChild(saveBtn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          saveBtn.disabled = true;
          try {
            const endpoint =
              app.applicantType === "faculty"
                ? `/api/company/faculty-applications/${encodeURIComponent(app.id)}/status`
                : `/api/company/applications/${encodeURIComponent(app.id)}/status`;
            const res = await apiFetch(endpoint, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                status: fSt.input.value,
                note: fDecisionNote.input.value,
                interviewStage: fStage.input.value,
                interviewDate: fDate.input.value,
                interviewNotes: fNotes.input.value
              })
            });
            showSuccess(res.message || "Application status updated.");
            closeModal();
            await onUpdated();
          } catch (err) {
            showError(err.message);
          } finally {
            saveBtn.disabled = false;
          }
        });
        bodyEl.appendChild(form);

        // Status History
        const histBox = el("div", "company-section-box");
        histBox.style.marginTop = "var(--space-4)";
        histBox.appendChild(el("h4", "company-section-box__title", "Shared Status History"));
        const ul = el("ul", "timeline");
        (app.statusHistory || []).forEach((h) => {
          const li = el("li", "timeline__item");
          li.appendChild(el("strong", "", h.status));
          li.appendChild(
            el(
              "div",
              "item-card__subtitle",
              `${formatDateTime(h.createdAt || h.updatedAt)} · ${h.actorName || h.actorRole || h.updatedByRole || ""} · ${h.note || ""}`
            )
          );
          ul.appendChild(li);
        });
        histBox.appendChild(ul);
        bodyEl.appendChild(histBox);
      },
      null,
      true
    );
  }

  function openInitiateEngagementModal(app, onCreated) {
    const isFaculty = app.applicantType === "faculty";
    openModal(
      isFaculty ? `Initiate Faculty Engagement — ${app.candidate.fullName}` : `Initiate Internship Tracking — ${app.candidate.fullName}`,
      (bodyEl) => {
        const form = document.createElement("form");
        form.noValidate = true;
        const fg = el("div", "form-grid form-grid--2col");
        const fStart = createFormField("eng-startDate", "Start date", { type: "date" });
        const fEnd = createFormField("eng-endDate", "End date", { type: "date" });
        const fMentor = createFormField("eng-mentorName", "Company mentor name", { required: true, value: (state.user && state.user.recruiterName) || "" });
        const fTitle = createFormField("eng-mentorTitle", "Mentor role / title", { value: (state.user && state.user.recruiterRole) || "" });
        const fContact = createFormField("eng-mentorContactAuthorized", "Authorized mentor contact (shared with participant)", { fullWidth: true, value: (state.user && state.user.email) || "" });
        [fStart, fEnd, fMentor, fTitle, fContact].forEach((f) => fg.appendChild(f.wrap));
        form.appendChild(fg);

        const btn = el("button", "btn btn--primary", "Create tracking record");
        btn.type = "submit";
        btn.style.marginTop = "var(--space-4)";
        form.appendChild(btn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const mCheck = V.validatePersonName(fMentor.input.value, "Company mentor name");
          if (!mCheck.valid) {
            applyFieldErrors(form, { mentorName: mCheck.error }, "eng-");
            showError(mCheck.error);
            return;
          }
          applyFieldErrors(form, {}, "eng-");
          btn.disabled = true;
          try {
            const endpoint = isFaculty ? "/api/company/faculty-engagements" : "/api/company/internships";
            const payload = isFaculty
              ? { facultyApplicationId: app.id, startDate: fStart.input.value || null, endDate: fEnd.input.value || null, mentorName: fMentor.input.value, mentorTitle: fTitle.input.value, mentorContactAuthorized: fContact.input.value }
              : { applicationId: app.id, startDate: fStart.input.value || null, endDate: fEnd.input.value || null, mentorName: fMentor.input.value, mentorTitle: fTitle.input.value, mentorContactAuthorized: fContact.input.value };
            const res = await apiFetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            showSuccess(res.message || "Engagement initiated.");
            closeModal();
            await onCreated();
          } catch (err) {
            showError(err.message);
          } finally {
            btn.disabled = false;
          }
        });
        bodyEl.appendChild(form);
      }
    );
  }

  async function renderApplications() {
    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    if (!isVerifiedCompany()) {
      viewRoot.appendChild(renderVerifiedRequiredNotice("Application review"));
      return;
    }

    const [oppsRes, appsRes] = await Promise.all([
      apiFetch("/api/company/opportunities"),
      apiFetch("/api/company/applications")
    ]);
    const opps = oppsRes.opportunities || [];
    const allApps = appsRes.applications || [];

    const panel = el("section", "panel");
    const fBar = el("div", "company-filter-bar");
    const fQ = createFormField("app-f-q", "Search candidate", { value: state.appFilters.q, placeholder: "Name, institution, skill..." });
    const fOpp = createFormField("app-f-opp", "Opportunity", {
      type: "select",
      options: [{ value: "", label: "All opportunities" }, ...opps.map((o) => ({ value: o.id, label: `${o.title} (${o.institutionName})` }))],
      value: state.appFilters.opportunityId
    });
    const fType = createFormField("app-f-type", "Applicant type", {
      type: "select",
      options: [{ value: "", label: "All applicants" }, { value: "student", label: "Students" }, { value: "faculty", label: "Faculty" }],
      value: state.appFilters.applicantType
    });
    const fSt = createFormField("app-f-status", "Pipeline stage", {
      type: "select",
      options: [{ value: "", label: "All stages" }, ...((state.catalog && state.catalog.applicationStatuses) || [])],
      value: state.appFilters.status
    });
    const fElig = createFormField("app-f-elig", "Mandatory eligibility", {
      type: "select",
      options: [{ value: "", label: "All eligibility" }, "Eligible", "Not eligible", "Awaiting information"],
      value: state.appFilters.eligibility
    });
    [fQ, fOpp, fType, fSt, fElig].forEach((f) => fBar.appendChild(f.wrap));
    panel.appendChild(fBar);

    const listWrap = el("div", "grid-cards");
    function renderFiltered() {
      listWrap.innerHTML = "";
      const q = state.appFilters.q.trim().toLowerCase();
      const filtered = allApps.filter((a) => {
        if (q) {
          const hay = `${a.candidate.fullName} ${a.institutionName} ${a.opportunityTitle} ${(a.candidate.department || "")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (state.appFilters.opportunityId && a.opportunityId !== state.appFilters.opportunityId) return false;
        if (state.appFilters.applicantType && a.applicantType !== state.appFilters.applicantType) return false;
        if (state.appFilters.status && a.status !== state.appFilters.status) return false;
        if (state.appFilters.eligibility && a.eligibilityAssessment.status !== state.appFilters.eligibility) return false;
        return true;
      });

      if (filtered.length === 0) {
        listWrap.appendChild(
          createEmptyState(
            allApps.length === 0 ? "No applications received yet" : "No applications match your filters",
            allApps.length === 0
              ? "Once institutions approve your opportunities and candidates apply, you can review eligibility, shared documents, and pipeline stages here."
              : "Adjust or clear the filter controls above.",
            allApps.length === 0 ? "View opportunities" : null,
            () => navigateTo("opportunities")
          )
        );
        return;
      }

      filtered.forEach((app) => {
        const card = el("article", "item-card");
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", `${app.candidate.fullName} — ${app.opportunityTitle}`));
        left.appendChild(el("p", "item-card__subtitle", [app.applicantType === "faculty" ? "Faculty" : "Student", app.institutionName, app.candidate.department].filter(Boolean).join(" · ")));
        top.appendChild(left);
        const pills = el("div", "btn-row");
        pills.appendChild(statusPill(app.eligibilityAssessment.status));
        pills.appendChild(statusPill(app.status));
        top.appendChild(pills);
        card.appendChild(top);

        const meta = el("div", "meta-grid");
        const addM = (k, v) => {
          const d = el("div");
          d.appendChild(el("strong", "", `${k}: `));
          d.appendChild(document.createTextNode(v));
          meta.appendChild(d);
        };
        addM("Skill match", app.skillMatch.summary);
        addM("Shared documents", String((app.sharedDocuments || []).length));
        addM("Submitted", formatDateTime(app.submittedAt));
        if (app.interviewDate) addM("Interview", `${app.interviewStage || "Scheduled"} · ${formatDateTime(app.interviewDate)}`);
        card.appendChild(meta);

        const footer = el("div", "item-card__footer");
        const btns = el("div", "btn-row");
        const revBtn = el("button", "btn btn--primary btn--sm", "Review & update status");
        revBtn.type = "button";
        revBtn.addEventListener("click", () => openApplicationPipelineModal(app, renderApplications));
        btns.appendChild(revBtn);

        if (app.status === "Selected" && !app.linkedEngagement) {
          const initBtn = el("button", "btn btn--green btn--sm", app.applicantType === "faculty" ? "Initiate engagement" : "Initiate internship");
          initBtn.type = "button";
          initBtn.addEventListener("click", () => openInitiateEngagementModal(app, renderApplications));
          btns.appendChild(initBtn);
        } else if (app.linkedEngagement) {
          btns.appendChild(statusPill(`Engagement: ${app.linkedEngagement.progressStatus}`));
        }

        footer.appendChild(btns);
        card.appendChild(footer);
        listWrap.appendChild(card);
      });
    }

    [fQ.input, fOpp.input, fType.input, fSt.input, fElig.input].forEach((inp) => {
      inp.addEventListener("input", () => {
        state.appFilters = {
          q: fQ.input.value,
          opportunityId: fOpp.input.value,
          applicantType: fType.input.value,
          status: fSt.input.value,
          eligibility: fElig.input.value
        };
        renderFiltered();
      });
    });

    panel.appendChild(listWrap);
    viewRoot.appendChild(panel);
    renderFiltered();
  }

  // ---------- 5. TRAINING PROGRAMS ----------
  function buildDefaultTrainingDraft(tr) {
    if (tr) {
      return {
        institutionIds: tr.institutionId ? [tr.institutionId] : [],
        title: tr.title || "",
        programType: tr.programType || "Training / Certification",
        description: tr.description || "",
        topics: (tr.topics || []).join(", "),
        audience: Array.isArray(tr.audience) && tr.audience.length > 0 ? [...tr.audience] : ["student"],
        deliveryMode: tr.deliveryMode || "Hybrid",
        location: tr.location || "",
        duration: tr.duration || "",
        scheduleText: tr.scheduleText || "",
        startDate: tr.startDate || "",
        endDate: tr.endDate || "",
        registrationDeadline: tr.registrationDeadline || "",
        capacity: tr.capacity !== null && tr.capacity !== undefined ? String(tr.capacity) : "",
        isPaid: Boolean(tr.isPaid),
        price: tr.isPaid ? String(tr.price || "") : "",
        currency: tr.currency || "INR",
        feeIncludes: tr.feeIncludes || "",
        paymentTerms: tr.paymentTerms || "",
        cancellationTerms: tr.cancellationTerms || "",
        eligibility: {
          allowedDepartments: (tr.eligibility && tr.eligibility.allowedDepartments) || [],
          allowedPrograms: (tr.eligibility && tr.eligibility.allowedPrograms) || [],
          allowedStudyYears: (tr.eligibility && tr.eligibility.allowedStudyYears) || [],
          allowedDesignations: (tr.eligibility && tr.eligibility.allowedDesignations) || [],
          notes: (tr.eligibility && tr.eligibility.notes) || ""
        }
      };
    }
    return {
      institutionIds: [],
      title: "",
      programType: "Certification",
      description: "",
      topics: "",
      audience: ["student"],
      deliveryMode: "Hybrid",
      location: "",
      duration: "",
      scheduleText: "",
      startDate: "",
      endDate: "",
      registrationDeadline: "",
      capacity: "30",
      isPaid: false,
      price: "",
      currency: "INR",
      feeIncludes: "",
      paymentTerms: "",
      cancellationTerms: "",
      eligibility: {
        allowedDepartments: [],
        allowedPrograms: [],
        allowedStudyYears: [],
        allowedDesignations: [],
        notes: ""
      }
    };
  }

  function openTrainingRegistrationsModal(tr, onChanged) {
    openModal(
      `Training Registrations — ${tr.title}`,
      async (bodyEl) => {
        bodyEl.appendChild(el("div", "loading-box", "Loading participant registrations..."));
        try {
          const data = await apiFetch(`/api/company/trainings/${encodeURIComponent(tr.id)}/registrations`);
          const regs = data.registrations || [];
          bodyEl.innerHTML = "";
          const info = el("div", "notice-banner notice-banner--mint");
          info.textContent = `Pricing: ${tr.priceDisplay} · Registered: ${tr.registeredCount}${tr.capacity !== null ? ` / ${tr.capacity} (${tr.seatsRemaining} remaining)` : " (Unlimited seats)"}`;
          bodyEl.appendChild(info);

          if (regs.length === 0) {
            bodyEl.appendChild(el("p", "item-card__subtitle", "No participants have registered yet."));
            return;
          }
          const list = el("ul", "company-list-compact");
          list.style.marginTop = "var(--space-4)";
          regs.forEach((r) => {
            const li = el("li", "company-list-compact__item");
            const left = el("div");
            left.appendChild(el("strong", "", `${r.participantName} (${r.userRole})`));
            left.appendChild(el("div", "item-card__subtitle", `${r.institutionName} · ${r.participantEmail} · Registered ${formatDate(r.registeredAt)}`));
            if (r.completionSummary) left.appendChild(el("div", "item-card__subtitle", `Summary: ${r.completionSummary}`));
            li.appendChild(left);

            const controls = el("div", "btn-row");
            controls.appendChild(statusPill(r.status));
            if (r.status === "Pending Fee Confirmation") {
              const confBtn = el("button", "btn btn--green btn--sm", "Confirm fee");
              confBtn.type = "button";
              confBtn.addEventListener("click", async () => {
                await apiFetch(`/api/company/trainings/${encodeURIComponent(tr.id)}/registrations/${encodeURIComponent(r.id)}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ status: "Registered" })
                });
                closeModal();
                await onChanged();
              });
              controls.appendChild(confBtn);
            }
            if (["Registered", "Pending Fee Confirmation"].includes(r.status)) {
              const compBtn = el("button", "btn btn--primary btn--sm", "Mark completed");
              compBtn.type = "button";
              compBtn.addEventListener("click", async () => {
                await apiFetch(`/api/company/trainings/${encodeURIComponent(tr.id)}/registrations/${encodeURIComponent(r.id)}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ status: "Completed", completionSummary: "Completed all training modules." })
                });
                closeModal();
                await onChanged();
              });
              controls.appendChild(compBtn);
            }
            li.appendChild(controls);
            list.appendChild(li);
          });
          bodyEl.appendChild(list);
        } catch (err) {
          bodyEl.innerHTML = "";
          bodyEl.appendChild(el("div", "auth-alert auth-alert--error", err.message));
        }
      },
      null,
      true
    );
  }

  async function renderTrainings() {
    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    if (!isVerifiedCompany()) {
      viewRoot.appendChild(renderVerifiedRequiredNotice("Training program management"));
      return;
    }

    const [ovData, trData] = await Promise.all([
      state.overview ? Promise.resolve(state.overview) : apiFetch("/api/company/overview"),
      apiFetch("/api/company/trainings")
    ]);
    state.overview = ovData;
    const approvedInstitutes = ovData.approvedInstitutes || [];
    const trainings = trData.trainings || [];
    const cat = state.catalog || {};

    const createBtn = el("button", "btn btn--primary btn--sm", state.trainingFormOpen ? "Hide form" : "Create training program");
    createBtn.type = "button";
    createBtn.addEventListener("click", () => {
      state.trainingFormOpen = !state.trainingFormOpen;
      state.editingTraining = null;
      state.trainingDraft = state.trainingFormOpen ? buildDefaultTrainingDraft(null) : null;
      renderTrainings();
    });
    pageHeaderActions.appendChild(createBtn);

    if (state.trainingFormOpen) {
      const isEdit = Boolean(state.editingTraining);
      const draft = state.trainingDraft || buildDefaultTrainingDraft(state.editingTraining);
      state.trainingDraft = draft;
      const panel = el("section", "panel panel--lavender");
      const head = el("div", "panel__header");
      head.appendChild(el("h2", "panel__title", isEdit ? `Edit Training: ${state.editingTraining.title}` : "Create Training Program"));
      const closeF = el("button", "btn btn--ghost btn--sm", "Close form");
      closeF.type = "button";
      closeF.addEventListener("click", () => {
        state.trainingFormOpen = false;
        state.editingTraining = null;
        state.trainingDraft = null;
        renderTrainings();
      });
      head.appendChild(closeF);
      panel.appendChild(head);

      const form = document.createElement("form");
      form.noValidate = true;
      const fg = el("div", "form-grid form-grid--2col");

      const fTitle = createFormField("trn-title", "Program title", { required: true, value: draft.title });
      const fCat = createFormField("trn-programType", "Category", { type: "select", options: cat.trainingCategories || ["Course", "Certification", "Workshop", "Mentorship", "FDP"], value: draft.programType });
      const fMode = createFormField("trn-deliveryMode", "Delivery mode", { type: "select", required: true, options: cat.deliveryModes || ["On-site", "Remote", "Hybrid"], value: draft.deliveryMode });
      const fLoc = createFormField("trn-location", "Location (required if On-site)", { value: draft.location });
      const fDur = createFormField("trn-duration", "Duration", { value: draft.duration, placeholder: "e.g. 5 days / 4 weeks" });
      const fSched = createFormField("trn-scheduleText", "Schedule notes", { value: draft.scheduleText, placeholder: "e.g. Weekends 10:00–13:00 IST" });
      const fStart = createFormField("trn-startDate", "Start date", { type: "date", value: draft.startDate });
      const fEnd = createFormField("trn-endDate", "End date", { type: "date", value: draft.endDate });
      const fDead = createFormField("trn-registrationDeadline", "Registration deadline", { type: "date", value: draft.registrationDeadline });
      const fCap = createFormField("trn-capacity", "Seat capacity", { type: "number", min: 1, value: draft.capacity, hint: "Leave blank if uncapped." });
      const fTopics = createFormField("trn-topics", "Topics & skills covered (comma-separated)", { value: draft.topics, fullWidth: true });
      const fDesc = createFormField("trn-description", "Program description", { type: "textarea", required: true, value: draft.description, fullWidth: true });

      [fTitle, fCat, fMode, fLoc, fDur, fSched, fStart, fEnd, fDead, fCap, fTopics, fDesc].forEach((f) => fg.appendChild(f.wrap));

      // Audience
      const audWrap = el("div", "form-field form-grid__full");
      audWrap.appendChild(el("span", "form-label", "Intended audience *"));
      const audGrid = el("div", "company-checkbox-grid");
      ["student", "faculty"].forEach((val, idx) => {
        const lbl = el("label", "checkbox-row");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.id = `trn-aud-${idx}`;
        cb.checked = draft.audience.includes(val);
        cb.addEventListener("change", () => {
          if (cb.checked && !draft.audience.includes(val)) draft.audience.push(val);
          if (!cb.checked) draft.audience = draft.audience.filter((a) => a !== val);
        });
        lbl.appendChild(cb);
        lbl.appendChild(el("span", "", val === "student" ? "Students" : "Faculty"));
        audGrid.appendChild(lbl);
      });
      audWrap.appendChild(audGrid);
      const audErr = el("span", "form-error");
      audErr.id = "trn-audience-error";
      audErr.hidden = true;
      audWrap.appendChild(audErr);
      fg.appendChild(audWrap);

      if (!isEdit) {
        const instWrap = renderCheckboxGroup("trn-inst", "Submit to verified institution(s) *", approvedInstitutes.map((i) => ({ value: i.id, label: i.name })), draft.institutionIds, (vals) => { draft.institutionIds = vals; });
        const iErr = el("span", "form-error");
        iErr.id = "trn-institutionIds-error";
        iErr.hidden = true;
        instWrap.appendChild(iErr);
        fg.appendChild(instWrap);
      }

      // Pricing Section
      const priceBox = el("div", "company-section-box company-section-box--mint form-grid__full");
      priceBox.appendChild(el("h3", "company-section-box__title", "Transparent Pricing & Terms (shown upfront before registration)"));
      const paidLbl = el("label", "checkbox-row");
      const paidCb = document.createElement("input");
      paidCb.type = "checkbox";
      paidCb.checked = draft.isPaid;
      paidLbl.appendChild(paidCb);
      paidLbl.appendChild(el("span", "", "This is a paid training program (unchecked programs are clearly labeled Free)"));
      priceBox.appendChild(paidLbl);

      const pGrid = el("div", "form-grid form-grid--2col");
      const fPrice = createFormField("trn-price", "Program fee *", { type: "number", min: 1, step: "0.01", value: draft.price });
      const fCurr = createFormField("trn-currency", "Currency", { type: "select", options: cat.currencies || ["INR", "USD", "EUR", "GBP"], value: draft.currency });
      const fInc = createFormField("trn-feeIncludes", "What the fee includes", { value: draft.feeIncludes, fullWidth: true, placeholder: "e.g. Lab access, assessment, and completion certificate" });
      const fPay = createFormField("trn-paymentTerms", "Payment terms (no online checkout connected)", { value: draft.paymentTerms, placeholder: "e.g. Institute invoice or NEFT prior to start date" });
      const fCan = createFormField("trn-cancellationTerms", "Cancellation terms", { value: draft.cancellationTerms, placeholder: "e.g. Full refund up to 48 hours before cohort start" });
      [fPrice, fCurr, fInc, fPay, fCan].forEach((f) => pGrid.appendChild(f.wrap));
      priceBox.appendChild(pGrid);
      pGrid.hidden = !paidCb.checked;
      paidCb.addEventListener("change", () => {
        draft.isPaid = paidCb.checked;
        pGrid.hidden = !paidCb.checked;
      });
      fg.appendChild(priceBox);

      fg.appendChild(renderCheckboxGroup("trn-dept", "Eligible departments (optional)", cat.departments || [], draft.eligibility.allowedDepartments, (vals) => { draft.eligibility.allowedDepartments = vals; }));

      form.appendChild(fg);

      const row = el("div", "auth-actions-row");
      row.style.marginTop = "var(--space-5)";
      const dBtn = el("button", "btn btn--secondary", isEdit ? "Save changes" : "Save as draft");
      dBtn.type = "button";
      const sBtn = el("button", "btn btn--primary", "Submit for institutional review");
      sBtn.type = "button";

      async function saveTraining(submitForReview) {
        clearAlerts();
        form.querySelectorAll("[aria-invalid='true']").forEach((inp) => inp.removeAttribute("aria-invalid"));
        form.querySelectorAll(".form-error").forEach((errEl) => {
          errEl.textContent = "";
          errEl.hidden = true;
        });

        const payload = {
          institutionIds: isEdit ? [state.editingTraining.institutionId] : draft.institutionIds,
          institutionId: isEdit ? state.editingTraining.institutionId : draft.institutionIds[0] || "",
          title: fTitle.input.value,
          programType: fCat.input.value,
          description: fDesc.input.value,
          topics: V.parseTagList(fTopics.input.value, 25),
          audience: draft.audience,
          deliveryMode: fMode.input.value,
          location: fLoc.input.value,
          duration: fDur.input.value,
          scheduleText: fSched.input.value,
          startDate: fStart.input.value,
          endDate: fEnd.input.value,
          registrationDeadline: fDead.input.value,
          capacity: fCap.input.value === "" ? null : Number(fCap.input.value),
          isPaid: paidCb.checked,
          price: paidCb.checked ? Number(fPrice.input.value) : 0,
          currency: fCurr.input.value,
          feeIncludes: fInc.input.value,
          paymentTerms: fPay.input.value,
          cancellationTerms: fCan.input.value,
          eligibility: draft.eligibility,
          submitForReview
        };

        // Preserve user-entered values on draft in case submission fails
        Object.assign(draft, {
          title: fTitle.input.value,
          programType: fCat.input.value,
          description: fDesc.input.value,
          topics: fTopics.input.value,
          deliveryMode: fMode.input.value,
          location: fLoc.input.value,
          duration: fDur.input.value,
          scheduleText: fSched.input.value,
          startDate: fStart.input.value,
          endDate: fEnd.input.value,
          registrationDeadline: fDead.input.value,
          capacity: fCap.input.value,
          isPaid: paidCb.checked,
          price: fPrice.input.value,
          currency: fCurr.input.value,
          feeIncludes: fInc.input.value,
          paymentTerms: fPay.input.value,
          cancellationTerms: fCan.input.value
        });

        const check = V.validateTrainingPayload(payload, { deliveryModes: cat.deliveryModes || [], skipInstitutionCheck: isEdit });
        if (!check.valid) {
          applyFieldErrors(form, check.errors, "trn-");
          showError(summarizeFieldErrors(check.errors, "Please fix the highlighted training fields."));
          return;
        }
        dBtn.disabled = true;
        sBtn.disabled = true;
        try {
          const res = isEdit
            ? await apiFetch(`/api/company/trainings/${encodeURIComponent(state.editingTraining.id)}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
              })
            : await apiFetch("/api/company/trainings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
              });
          state.trainingFormOpen = false;
          state.editingTraining = null;
          state.trainingDraft = null;
          showSuccess(res.message || "Training program saved.");
          renderTrainings();
        } catch (err) {
          if (err.data && err.data.errors) applyFieldErrors(form, err.data.errors, "trn-");
          showError(summarizeFieldErrors((err.data && err.data.errors) || {}, err.message || "Unable to save training program."));
        } finally {
          dBtn.disabled = false;
          sBtn.disabled = false;
        }
      }

      dBtn.addEventListener("click", () => saveTraining(false));
      sBtn.addEventListener("click", () => saveTraining(true));
      row.appendChild(dBtn);
      row.appendChild(sBtn);
      form.appendChild(row);

      panel.appendChild(form);
      viewRoot.appendChild(panel);
    }

    if (trainings.length === 0) {
      viewRoot.appendChild(
        createEmptyState(
          "No training programs yet",
          "Create courses, certifications, workshops, or mentorship cohorts with transparent Free or Paid pricing and live seat limits.",
          "Create training program",
          () => {
            state.trainingFormOpen = true;
            state.editingTraining = null;
            state.trainingDraft = buildDefaultTrainingDraft(null);
            renderTrainings();
          }
        )
      );
      return;
    }

    const grid = el("div", "grid-cards grid-cards--2");
    trainings.forEach((tr) => {
      const card = el("article", "item-card");
      const top = el("div", "item-card__top");
      const left = el("div");
      left.appendChild(el("h3", "item-card__title", tr.title));
      left.appendChild(el("p", "item-card__subtitle", `${tr.programType || "Training"} · ${tr.institutionName} · Audience: ${(tr.audience || []).join(", ")}`));
      top.appendChild(left);
      const pills = el("div", "btn-row");
      pills.appendChild(el("span", tr.isPaid ? "price-badge price-badge--paid" : "price-badge", tr.priceDisplay));
      pills.appendChild(statusPill(tr.institutionApprovalStatus));
      pills.appendChild(statusPill(tr.programStatus));
      top.appendChild(pills);
      card.appendChild(top);

      card.appendChild(el("p", "company-prose", tr.description));
      if (tr.reviewReason) {
        card.appendChild(el("div", "notice-banner notice-banner--lavender", `Institution note: ${tr.reviewReason}`));
      }

      const meta = el("div", "meta-grid");
      const addM = (k, v) => {
        const d = el("div");
        d.appendChild(el("strong", "", `${k}: `));
        d.appendChild(document.createTextNode(v));
        meta.appendChild(d);
      };
      addM("Live seats", tr.capacity !== null ? `${tr.registeredCount} / ${tr.capacity} (${tr.seatsRemaining} remaining)` : `${tr.registeredCount} registered (Uncapped)`);
      addM("Mode", `${tr.deliveryMode}${tr.location ? ` (${tr.location})` : ""}`);
      addM("Dates", `${formatDate(tr.startDate)} – ${formatDate(tr.endDate)}`);
      addM("Deadline", formatDate(tr.registrationDeadline));
      if (tr.isPaid) {
        addM("Fee includes", tr.feeIncludes || "Not specified");
        addM("Payment / Cancellation", `${tr.paymentTerms || "Standard"} · ${tr.cancellationTerms || "Not specified"}`);
      }
      card.appendChild(meta);

      const footer = el("div", "item-card__footer");
      const btns = el("div", "btn-row");

      const regBtn = el("button", "btn btn--primary btn--sm", `Registrations (${tr.registeredCount})`);
      regBtn.type = "button";
      regBtn.addEventListener("click", () => openTrainingRegistrationsModal(tr, renderTrainings));
      btns.appendChild(regBtn);

      const editBtn = el("button", "btn btn--secondary btn--sm", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", () => {
        state.editingTraining = tr;
        state.trainingDraft = buildDefaultTrainingDraft(tr);
        state.trainingFormOpen = true;
        renderTrainings();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
      btns.appendChild(editBtn);

      if (["Draft", "Returned"].includes(tr.institutionApprovalStatus)) {
        const subBtn = el("button", "btn btn--primary btn--sm", "Submit for review");
        subBtn.type = "button";
        subBtn.addEventListener("click", async () => {
          await apiFetch(`/api/company/trainings/${encodeURIComponent(tr.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "submit" })
          });
          showSuccess("Training program submitted for institutional review.");
          renderTrainings();
        });
        btns.appendChild(subBtn);
      }

      if (tr.programStatus !== "Cancelled") {
        const nextProg = tr.programStatus === "Upcoming" ? "Ongoing" : tr.programStatus === "Ongoing" ? "Completed" : null;
        if (nextProg) {
          const stBtn = el("button", "btn btn--green btn--sm", `Mark ${nextProg}`);
          stBtn.type = "button";
          stBtn.addEventListener("click", async () => {
            await apiFetch(`/api/company/trainings/${encodeURIComponent(tr.id)}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "status", programStatus: nextProg })
            });
            showSuccess(`Training marked ${nextProg}.`);
            renderTrainings();
          });
          btns.appendChild(stBtn);
        }
        const canBtn = el("button", "btn btn--ghost btn--sm", "Cancel program");
        canBtn.type = "button";
        canBtn.addEventListener("click", async () => {
          await apiFetch(`/api/company/trainings/${encodeURIComponent(tr.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "cancel" })
          });
          showSuccess("Training program cancelled.");
          renderTrainings();
        });
        btns.appendChild(canBtn);
      }

      footer.appendChild(btns);
      card.appendChild(footer);
      grid.appendChild(card);
    });
    viewRoot.appendChild(grid);
  }

  // ---------- 6. INSTITUTION EVENT REQUESTS ----------
  function openEventResponseModal(ev, decision, onDone) {
    openModal(
      `${decision} Event Request — ${ev.title}`,
      (bodyEl) => {
        const form = document.createElement("form");
        form.noValidate = true;
        const fNote = createFormField("ev-resp-note", decision === "Accepted" ? "Confirmation note (optional)" : "Explanation / clarification needed", {
          type: "textarea",
          required: decision !== "Accepted",
          placeholder: decision === "Accepted" ? "Optional note for the institution coordinator" : "Explain the reason or what details need clarification (min 5 characters)"
        });
        form.appendChild(fNote.wrap);
        const btn = el("button", decision === "Accepted" ? "btn btn--green" : "btn btn--primary", `Confirm: ${decision}`);
        btn.type = "submit";
        btn.style.marginTop = "var(--space-4)";
        form.appendChild(btn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
                            const noteVal = fNote.input.value.trim();
          if (decision !== "Accepted" && noteVal.length < 5) {
            applyFieldErrors(form, { note: "Provide an explanation or clarification note (min 5 characters)." }, "ev-resp-");
            showError("Provide an explanation or clarification note (min 5 characters).");
            return;
          }
          applyFieldErrors(form, {}, "ev-resp-");
          btn.disabled = true;
          try {
            const res = await apiFetch(`/api/company/events/${encodeURIComponent(ev.id)}/respond`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ decision, note: fNote.input.value })
            });
            showSuccess(res.message);
            closeModal();
            await onDone();
          } catch (err) {
            if (err.data && err.data.errors) applyFieldErrors(form, err.data.errors, "ev-resp-");
            showError(err.message);
          } finally {
            btn.disabled = false;
          }
        });
        bodyEl.appendChild(form);
      }
    );
  }

  function openRepresentativeModal(ev, onDone) {
    const rep = ev.representativeInfo || {};
    openModal(
      rep.name ? `Update Representative — ${ev.title}` : `Assign Company Representative — ${ev.title}`,
      (bodyEl) => {
        bodyEl.appendChild(
          el(
            "div",
            "notice-banner notice-banner--lavender",
            "Only professional details (name, position, expertise, experience, and short biography) are shared with the institution. Private contact details are not exposed."
          )
        );
        const form = document.createElement("form");
        form.noValidate = true;
        form.style.marginTop = "var(--space-4)";
        const fg = el("div", "form-grid form-grid--2col");
        const fName = createFormField("rep-name", "Representative name", { required: true, value: rep.name || "" });
        const fTitle = createFormField("rep-title", "Company position / title", { required: true, value: rep.title || "" });
        const fExp = createFormField("rep-expertise", "Relevant expertise", { required: true, value: rep.expertise || "" });
        const fYears = createFormField("rep-experience", "Relevant experience", { required: true, value: rep.experience || "", placeholder: "e.g. 8 years in distributed cloud systems" });
        const fBio = createFormField("rep-biography", "Short professional biography", { type: "textarea", required: true, value: rep.biography || "", fullWidth: true });
        [fName, fTitle, fExp, fYears, fBio].forEach((f) => fg.appendChild(f.wrap));
        form.appendChild(fg);

        const btn = el("button", "btn btn--primary", "Save representative details");
        btn.type = "submit";
        btn.style.marginTop = "var(--space-4)";
        form.appendChild(btn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const payload = {
            name: fName.input.value,
            title: fTitle.input.value,
            expertise: fExp.input.value,
            experience: fYears.input.value,
            biography: fBio.input.value
          };
          const check = V.validateEventRepresentativePayload(payload);
          if (!check.valid) {
            applyFieldErrors(form, check.errors, "rep-");
            return;
          }
          btn.disabled = true;
          try {
            const res = await apiFetch(`/api/company/events/${encodeURIComponent(ev.id)}/representative`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            showSuccess(res.message);
            closeModal();
            await onDone();
          } catch (err) {
            if (err.data && err.data.errors) applyFieldErrors(form, err.data.errors, "rep-");
            showError(err.message);
          } finally {
            btn.disabled = false;
          }
        });
        bodyEl.appendChild(form);
      }
    );
  }

  async function renderEvents() {
    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    if (!isVerifiedCompany()) {
      viewRoot.appendChild(renderVerifiedRequiredNotice("Institution event requests"));
      return;
    }

    const data = await apiFetch("/api/company/events");
    const events = data.eventRequests || [];

    if (events.length === 0) {
      viewRoot.appendChild(
        createEmptyState(
          "No institution event requests yet",
          "When verified institutions invite your company for guest lectures, workshops, seminars, technical events, or training sessions, requests appear here."
        )
      );
      return;
    }

    const grid = el("div", "grid-cards");
    events.forEach((ev) => {
      const card = el("article", "item-card");
      const top = el("div", "item-card__top");
      const left = el("div");
      left.appendChild(el("h3", "item-card__title", `${ev.title} (${ev.eventType})`));
      left.appendChild(el("p", "item-card__subtitle", `${ev.institutionName} · Topic: ${ev.topic}`));
      top.appendChild(left);
      top.appendChild(statusPill(ev.requestStatus));
      card.appendChild(top);

      card.appendChild(el("p", "company-prose", ev.description));

      const meta = el("div", "meta-grid");
      const addM = (k, v) => {
        const d = el("div");
        d.appendChild(el("strong", "", `${k}: `));
        d.appendChild(document.createTextNode(v || "Not specified"));
        meta.appendChild(d);
      };
      addM("Date & Time", `${formatDate(ev.eventDate)} · ${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ""} (${ev.timezone || "UTC"})`);
      addM("Mode & Venue / Access", `${ev.deliveryMode} · ${ev.venueOrAccess}`);
      addM("Intended Audience", `${ev.intendedAudience} (${ev.expectedParticipants ? `${ev.expectedParticipants} expected` : "Count TBD"})`);
      addM("Facilities Required", ev.facilitiesRequired || "None listed");
      addM("Institution Coordinator", `${ev.coordinatorName} · ${ev.coordinatorEmail}${ev.coordinatorPhone ? ` · ${ev.coordinatorPhone}` : ""}`);
      card.appendChild(meta);

      if (ev.companyResponseNote) {
        card.appendChild(el("div", "notice-banner notice-banner--lavender", `Company response note: ${ev.companyResponseNote}`));
      }

      if (ev.representativeInfo) {
        const repBox = el("div", "company-section-box company-section-box--mint");
        repBox.appendChild(el("h4", "company-section-box__title", `Assigned Representative: ${ev.representativeInfo.name} (${ev.representativeInfo.title})`));
        repBox.appendChild(el("p", "item-card__subtitle", `Expertise: ${ev.representativeInfo.expertise} · Experience: ${ev.representativeInfo.experience}`));
        repBox.appendChild(el("p", "company-prose", ev.representativeInfo.biography));
        card.appendChild(repBox);
      }

      const footer = el("div", "item-card__footer");
      const btns = el("div", "btn-row");
      if (["Pending", "Clarification Requested"].includes(ev.requestStatus)) {
        const acc = el("button", "btn btn--green btn--sm", "Accept");
        acc.type = "button";
        acc.addEventListener("click", () => openEventResponseModal(ev, "Accepted", renderEvents));
        const clar = el("button", "btn btn--secondary btn--sm", "Request clarification");
        clar.type = "button";
        clar.addEventListener("click", () => openEventResponseModal(ev, "Clarification Requested", renderEvents));
        const rej = el("button", "btn btn--ghost btn--sm", "Reject");
        rej.type = "button";
        rej.addEventListener("click", () => openEventResponseModal(ev, "Rejected", renderEvents));
        btns.appendChild(acc);
        btns.appendChild(clar);
        btns.appendChild(rej);
      }
      if (ev.requestStatus === "Accepted") {
        const repBtn = el("button", "btn btn--primary btn--sm", ev.representativeInfo ? "Update representative" : "Assign representative");
        repBtn.type = "button";
        repBtn.addEventListener("click", () => openRepresentativeModal(ev, renderEvents));
        btns.appendChild(repBtn);
      }
      footer.appendChild(btns);
      card.appendChild(footer);
      grid.appendChild(card);
    });
    viewRoot.appendChild(grid);
  }

  // ---------- 7. FACULTY COLLABORATIONS ----------
  async function renderCollaborations() {
    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    if (!isVerifiedCompany()) {
      viewRoot.appendChild(renderVerifiedRequiredNotice("Faculty collaborations"));
      return;
    }

    const [colData, engData] = await Promise.all([
      apiFetch("/api/company/collaborations"),
      apiFetch("/api/company/faculty-engagements")
    ]);
    const collaborations = colData.collaborations || [];
    const verifiedFaculty = colData.verifiedFaculty || [];
    const engagements = engData.engagements || [];
    const cat = state.catalog || {};

    const createBtn = el("button", "btn btn--primary btn--sm", "Initiate Company → Faculty request");
    createBtn.type = "button";
    createBtn.addEventListener("click", () => {
      openModal("Initiate Faculty Collaboration Request", (bodyEl) => {
        if (verifiedFaculty.length === 0) {
          bodyEl.appendChild(createEmptyState("No verified faculty members available", "Verified faculty members from approved institutions appear here once verified by their institutions."));
          return;
        }
        const form = document.createElement("form");
        form.noValidate = true;
        const fg = el("div", "form-grid form-grid--2col");
        const fFac = createFormField("col-facultyUserId", "Faculty recipient", {
          type: "select",
          required: true,
          options: verifiedFaculty.map((f) => ({ value: f.id, label: `${f.fullName} — ${f.department} (${f.institutionName})` }))
        });
        const fType = createFormField("col-collaborationType", "Collaboration type", {
          type: "select",
          required: true,
          options: cat.collaborationTypes || ["FDP", "Training", "Workshop", "Research", "Consultancy", "Mentorship", "Live Industry Project"]
        });
        const fTitle = createFormField("col-title", "Proposal title", { required: true, fullWidth: true });
        const fStart = createFormField("col-proposedStartDate", "Proposed start date", { type: "date" });
        const fEnd = createFormField("col-proposedEndDate", "Proposed end date", { type: "date" });
        const fPart = createFormField("col-participantsNeeded", "Participants / audience", { placeholder: "e.g. 25 faculty members or final-year lab team" });
        const fExp = createFormField("col-expertiseNeeded", "Expertise needed", { placeholder: "e.g. Embedded Linux, ML Telemetry" });
        const fDesc = createFormField("col-description", "Proposal description & objectives", { type: "textarea", required: true, fullWidth: true });
        [fFac, fType, fTitle, fStart, fEnd, fPart, fExp, fDesc].forEach((f) => fg.appendChild(f.wrap));
        form.appendChild(fg);

        const btn = el("button", "btn btn--primary", "Send collaboration request");
        btn.type = "submit";
        btn.style.marginTop = "var(--space-4)";
        form.appendChild(btn);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const payload = {
            facultyUserId: fFac.input.value,
            collaborationType: fType.input.value,
            title: fTitle.input.value,
            description: fDesc.input.value,
            proposedStartDate: fStart.input.value || null,
            proposedEndDate: fEnd.input.value || null,
            participantsNeeded: fPart.input.value,
            expertiseNeeded: fExp.input.value
          };
          const check = V.validateCollaborationPayload(payload, { skipCompanyCheck: true });
          if (!check.valid) {
            applyFieldErrors(form, check.errors, "col-");
            return;
          }
          btn.disabled = true;
          try {
            const res = await apiFetch("/api/company/collaborations", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });
            showSuccess(res.message);
            closeModal();
            renderCollaborations();
          } catch (err) {
            if (err.data && err.data.errors) applyFieldErrors(form, err.data.errors, "col-");
            showError(err.message);
          } finally {
            btn.disabled = false;
          }
        });
        bodyEl.appendChild(form);
      }, createBtn, true);
    });
    pageHeaderActions.appendChild(createBtn);

    // Tabs
    const tabs = el("div", "subnav-tabs");
    [
      { key: "all", label: `All (${collaborations.length})` },
      { key: "incoming", label: `Faculty → Company (${collaborations.filter((c) => c.initiatedByRole === "faculty").length})` },
      { key: "outgoing", label: `Company → Faculty (${collaborations.filter((c) => c.initiatedByRole === "company").length})` }
    ].forEach((t) => {
      const btn = el("button", "subnav-tab", t.label);
      btn.type = "button";
      btn.setAttribute("aria-selected", String(state.collabTab === t.key));
      btn.addEventListener("click", () => {
        state.collabTab = t.key;
        renderCollaborations();
      });
      tabs.appendChild(btn);
    });
    viewRoot.appendChild(tabs);

    const filtered = collaborations.filter((c) => {
      if (state.collabTab === "incoming") return c.initiatedByRole === "faculty";
      if (state.collabTab === "outgoing") return c.initiatedByRole === "company";
      return true;
    });

    if (filtered.length === 0) {
      viewRoot.appendChild(
        createEmptyState(
          "No faculty collaboration requests in this view",
          "Initiate a Company → Faculty collaboration proposal or respond to incoming requests from verified faculty.",
          "Initiate collaboration",
          () => createBtn.click()
        )
      );
    } else {
      const grid = el("div", "grid-cards");
      filtered.forEach((col) => {
        const card = el("article", "item-card");
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", `${col.title} (${col.collaborationType})`));
        left.appendChild(el("p", "item-card__subtitle", `${col.facultyName} · ${col.facultyDepartment || ""} · ${col.institutionName}`));
        top.appendChild(left);
        const pills = el("div", "btn-row");
        const dirPill = el("span", `company-direction-pill ${col.initiatedByRole === "faculty" ? "company-direction-pill--incoming" : ""}`, col.initiatedByRole === "faculty" ? "Faculty → Company" : "Company → Faculty");
        pills.appendChild(dirPill);
        pills.appendChild(statusPill(col.status));
        top.appendChild(pills);
        card.appendChild(top);

        card.appendChild(el("p", "company-prose", col.description));

        const meta = el("div", "meta-grid");
        const addM = (k, v) => {
          const d = el("div");
          d.appendChild(el("strong", "", `${k}: `));
          d.appendChild(document.createTextNode(v || "Not specified"));
          meta.appendChild(d);
        };
        addM("Proposed dates", `${formatDate(col.proposedStartDate)} – ${formatDate(col.proposedEndDate)}`);
        addM("Participants needed", col.participantsNeeded);
        addM("Expertise needed", col.expertiseNeeded);
        card.appendChild(meta);

        const footer = el("div", "item-card__footer");
        const btns = el("div", "btn-row");
        if (col.initiatedByRole === "faculty" && ["Pending", "Clarification Requested"].includes(col.status)) {
          ["Accepted", "Clarification Requested", "Rejected"].forEach((dec) => {
            const b = el("button", dec === "Accepted" ? "btn btn--green btn--sm" : dec === "Rejected" ? "btn btn--ghost btn--sm" : "btn btn--secondary btn--sm", dec === "Clarification Requested" ? "Request clarification" : dec);
            b.type = "button";
            b.addEventListener("click", () => {
              openModal(`${dec} Collaboration — ${col.title}`, (bodyEl) => {
                const form = document.createElement("form");
                const fNote = createFormField("cr-note", dec === "Accepted" ? "Response note (optional)" : "Explanation", { type: "textarea", required: dec !== "Accepted" });
                form.appendChild(fNote.wrap);
                const sub = el("button", "btn btn--primary", `Confirm ${dec}`);
                sub.type = "submit";
                sub.style.marginTop = "var(--space-4)";
                form.appendChild(sub);
                form.addEventListener("submit", async (e) => {
                  e.preventDefault();
                  sub.disabled = true;
                  try {
                    const res = await apiFetch(`/api/company/collaborations/${encodeURIComponent(col.id)}/respond`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ decision: dec, note: fNote.input.value })
                    });
                    showSuccess(res.message);
                    closeModal();
                    renderCollaborations();
                  } catch (err) {
                    showError(err.message);
                  } finally {
                    sub.disabled = false;
                  }
                });
                bodyEl.appendChild(form);
              });
            });
            btns.appendChild(b);
          });
        } else if (col.initiatedByRole === "company" && col.status === "Clarification Requested") {
          const clarBtn = el("button", "btn btn--primary btn--sm", "Provide clarification");
          clarBtn.type = "button";
          clarBtn.addEventListener("click", () => {
            openModal(`Provide Clarification — ${col.title}`, (bodyEl) => {
              const form = document.createElement("form");
              const fNote = createFormField("cp-note", "Clarification details", { type: "textarea", required: true });
              form.appendChild(fNote.wrap);
              const sub = el("button", "btn btn--primary", "Send clarification");
              sub.type = "submit";
              sub.style.marginTop = "var(--space-4)";
              form.appendChild(sub);
              form.addEventListener("submit", async (e) => {
                e.preventDefault();
                try {
                  const res = await apiFetch(`/api/company/collaborations/${encodeURIComponent(col.id)}/respond`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ decision: "Clarification Provided", note: fNote.input.value })
                  });
                  showSuccess(res.message);
                  closeModal();
                  renderCollaborations();
                } catch (err) {
                  showError(err.message);
                }
              });
              bodyEl.appendChild(form);
            });
          });
          btns.appendChild(clarBtn);
        }

        if (col.status === "Accepted" && !col.engagementId) {
          const startEngBtn = el("button", "btn btn--green btn--sm", "Launch active engagement");
          startEngBtn.type = "button";
          startEngBtn.addEventListener("click", async () => {
            try {
              const res = await apiFetch("/api/company/faculty-engagements", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  collaborationId: col.id,
                  mentorName: (state.user && state.user.recruiterName) || "",
                  mentorTitle: (state.user && state.user.recruiterRole) || "",
                  mentorContactAuthorized: (state.user && state.user.email) || ""
                })
              });
              showSuccess(res.message);
              renderCollaborations();
            } catch (err) {
              showError(err.message);
            }
          });
          btns.appendChild(startEngBtn);
        }

        const histBtn = el("button", "btn btn--ghost btn--sm", "History");
        histBtn.type = "button";
        histBtn.addEventListener("click", () => {
          openModal("Collaboration Status History", (b) => {
            const ul = el("ul", "timeline");
            (col.statusHistory || []).forEach((h) => {
              const li = el("li", "timeline__item");
              li.appendChild(el("strong", "", `${h.status} (${h.actorRole})`));
              li.appendChild(el("div", "item-card__subtitle", `${formatDateTime(h.createdAt)} · ${h.note || ""}`));
              ul.appendChild(li);
            });
            b.appendChild(ul);
          });
        });
        btns.appendChild(histBtn);

        footer.appendChild(btns);
        card.appendChild(footer);
        grid.appendChild(card);
      });
      viewRoot.appendChild(grid);
    }

    // Active Faculty Engagements section
    if (engagements.length > 0) {
      const engPanel = el("section", "panel");
      engPanel.appendChild(el("h2", "panel__title", "Active & Completed Faculty Engagements"));
      const ul = el("ul", "company-list-compact");
      ul.style.marginTop = "var(--space-4)";
      engagements.forEach((eng) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", `${eng.title} (${eng.engagementType})`));
        left.appendChild(el("div", "item-card__subtitle", `${eng.facultyName} · ${eng.institutionName}`));
        li.appendChild(left);
        const right = el("div", "btn-row");
        right.appendChild(statusPill(eng.progressStatus));
        const updBtn = el("button", "btn btn--secondary btn--sm", "Update progress / feedback");
        updBtn.type = "button";
        updBtn.addEventListener("click", () => {
          openModal(`Update Engagement — ${eng.title}`, (bodyEl) => {
            const form = document.createElement("form");
            const fg = el("div", "form-grid");
            const fSt = createFormField("eng-upd-status", "Progress status", {
              type: "select",
              options: cat.internshipProgressStatuses || ["Active", "In Progress", "Milestone Review", "Completed", "Withdrawn"],
              value: eng.progressStatus
            });
            const fFb = createFormField("eng-upd-fb", "Mentor feedback (optional)", { type: "textarea", rows: 2 });
            const fSum = createFormField("eng-upd-sum", "Completion summary (optional)", { type: "textarea", rows: 2, value: eng.completionSummary || "" });
            [fSt, fFb, fSum].forEach((f) => fg.appendChild(f.wrap));
            form.appendChild(fg);
            const sub = el("button", "btn btn--primary", "Save update");
            sub.type = "submit";
            sub.style.marginTop = "var(--space-4)";
            form.appendChild(sub);
            form.addEventListener("submit", async (e) => {
              e.preventDefault();
              try {
                const res = await apiFetch("/api/company/faculty-engagements", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    engagementId: eng.id,
                    progressStatus: fSt.input.value,
                    mentorFeedback: fFb.input.value,
                    completionSummary: fSum.input.value
                  })
                });
                showSuccess(res.message);
                closeModal();
                renderCollaborations();
              } catch (err) {
                showError(err.message);
              }
            });
            bodyEl.appendChild(form);
          });
        });
        right.appendChild(updBtn);
        li.appendChild(right);
        ul.appendChild(li);
      });
      engPanel.appendChild(ul);
      viewRoot.appendChild(engPanel);
    }
  }

  // ---------- 8. REPORTS ----------
  function renderMetricRateCard(title, metricObj, tone) {
    const card = el("div", `company-stat-card ${tone || ""}`);
    card.appendChild(el("div", "company-stat-card__label", title));
    card.appendChild(el("div", "company-stat-card__value", metricObj.value));
    card.appendChild(el("div", "company-stat-card__hint", `${metricObj.definition} Formula: ${metricObj.formula}. Period: ${metricObj.period}.`));
    return card;
  }

  function renderBreakdownPanel(title, countsMap, total, barMint) {
    const panel = el("section", "panel");
    panel.appendChild(el("h2", "panel__title", `${title} (Total: ${total})`));
    const entries = Object.entries(countsMap || {});
    if (total === 0 || entries.length === 0) {
      panel.appendChild(el("p", "item-card__subtitle", "Not enough data for the selected filters."));
      return panel;
    }
    const list = el("div", "company-list-compact");
    list.style.marginTop = "var(--space-4)";
    entries.forEach(([label, count]) => {
      const row = el("div", "company-bar-row");
      const top = el("div", "company-bar-row__top");
      top.appendChild(el("strong", "", label));
      top.appendChild(el("span", "", `${count} (${Math.round((count / total) * 100)}%)`));
      row.appendChild(top);
      const track = el("div", "company-bar-track");
      const fill = el("div", `company-bar-fill ${barMint ? "company-bar-fill--mint" : ""}`);
      fill.style.width = `${Math.max(0, Math.min(100, (count / total) * 100))}%`;
      track.appendChild(fill);
      row.appendChild(track);
      list.appendChild(row);
    });
    panel.appendChild(list);
    return panel;
  }

  async function renderReports() {
    pageHeaderActions.innerHTML = "";
    viewRoot.innerHTML = "";

    if (!isVerifiedCompany()) {
      viewRoot.appendChild(renderVerifiedRequiredNotice("Company reports"));
      return;
    }

    const ovData = state.overview || (await apiFetch("/api/company/overview"));
    state.overview = ovData;
    const cat = state.catalog || {};
    const insts = ovData.approvedInstitutes || [];

    const qs = new URLSearchParams();
    Object.entries(state.reportFilters).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const rep = await apiFetch(`/api/company/reports?${qs.toString()}`);

    const filterPanel = el("section", "panel");
    filterPanel.appendChild(el("h2", "panel__title", "Filter Reports"));
    const fBar = el("div", "company-filter-bar");
    fBar.style.marginTop = "var(--space-3)";
    const fPer = createFormField("rep-f-period", "Time period", {
      type: "select",
      options: [
        { value: "all", label: "All recorded activity" },
        { value: "7d", label: "Last 7 days" },
        { value: "30d", label: "Last 30 days" },
        { value: "90d", label: "Last 90 days" }
      ],
      value: state.reportFilters.period
    });
    const fInst = createFormField("rep-f-inst", "Institution", {
      type: "select",
      options: [{ value: "", label: "All institutions" }, ...insts.map((i) => ({ value: i.id, label: i.name }))],
      value: state.reportFilters.institutionId
    });
    const fDept = createFormField("rep-f-dept", "Department", {
      type: "select",
      options: [{ value: "", label: "All departments" }, ...(cat.departments || [])],
      value: state.reportFilters.department
    });
    const fType = createFormField("rep-f-type", "Opportunity type", {
      type: "select",
      options: [{ value: "", label: "All types" }, ...(cat.opportunityTypes || [])],
      value: state.reportFilters.type
    });
    const fStat = createFormField("rep-f-status", "Status", {
      type: "select",
      options: [{ value: "", label: "All statuses" }, "Draft", "Pending", "Returned", "Approved", "Rejected", "Active", "Paused", "Closed", "Selected", "Shortlisted"],
      value: state.reportFilters.status
    });
    [fPer, fInst, fDept, fType, fStat].forEach((f) => {
      fBar.appendChild(f.wrap);
      f.input.addEventListener("change", () => {
        state.reportFilters = {
          period: fPer.input.value,
          institutionId: fInst.input.value,
          department: fDept.input.value,
          type: fType.input.value,
          status: fStat.input.value
        };
        renderReports();
      });
    });
    filterPanel.appendChild(fBar);
    viewRoot.appendChild(filterPanel);

    // Rate Cards with explicit formulas & periods
    const rateGrid = el("div", "company-stats-grid");
    rateGrid.appendChild(renderMetricRateCard("Shortlist Rate", rep.shortlistRate, "company-stat-card--lavender"));
    rateGrid.appendChild(renderMetricRateCard("Selection Rate", rep.selectionRate, "company-stat-card--mint"));
    rateGrid.appendChild(renderMetricRateCard("Training Seat Utilization", rep.trainingUtilization, ""));
    const sumCard = el("div", "company-stat-card");
    sumCard.appendChild(el("div", "company-stat-card__label", "Active Placements & Engagements"));
    sumCard.appendChild(el("div", "company-stat-card__value", String((rep.internshipsTotal || 0) + (rep.facultyEngagementsTotal || 0))));
    sumCard.appendChild(el("div", "company-stat-card__hint", `${rep.internshipsTotal || 0} student internship(s) · ${rep.facultyEngagementsTotal || 0} faculty engagement(s)`));
    rateGrid.appendChild(sumCard);
    viewRoot.appendChild(rateGrid);

    const g1 = el("div", "grid-2");
    g1.appendChild(renderBreakdownPanel("Opportunity Institutional Review Status", rep.opportunitiesByApprovalStatus, rep.opportunitiesTotal, false));
    g1.appendChild(renderBreakdownPanel("Applications by Recruitment Stage", rep.applicationsByStage, rep.applicationsTotal, true));
    viewRoot.appendChild(g1);

    const g2 = el("div", "grid-2");
    g2.appendChild(renderBreakdownPanel("Institution Event Requests", rep.eventRequestsByStatus, rep.eventRequestsTotal, false));
    g2.appendChild(renderBreakdownPanel("Faculty Collaborations by Status", rep.collaborationsByStatus, rep.collaborationsTotal, true));
    viewRoot.appendChild(g2);

    // Skill Demand Trends Table
    const skPanel = el("section", "panel");
    skPanel.appendChild(el("h2", "panel__title", "Skill Demand Trends (from company opportunity requirements)"));
    const trends = rep.skillDemandTrends || [];
    if (trends.length === 0) {
      skPanel.appendChild(el("p", "item-card__subtitle", "Not enough data — add required or preferred skills to your opportunities to track demand."));
    } else {
      const tblWrap = el("div", "company-table-wrap");
      tblWrap.style.marginTop = "var(--space-4)";
      const tbl = document.createElement("table");
      tbl.className = "company-table";
      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      ["Skill", "Required in Posts", "Preferred in Posts", "Total Mentions"].forEach((h) => hr.appendChild(el("th", "", h)));
      thead.appendChild(hr);
      tbl.appendChild(thead);
      const tbody = document.createElement("tbody");
      trends.forEach((t) => {
        const tr = document.createElement("tr");
        tr.appendChild(el("td", "", t.skill));
        tr.appendChild(el("td", "", String(t.requiredCount)));
        tr.appendChild(el("td", "", String(t.preferredCount)));
        tr.appendChild(el("td", "", String(t.requiredCount + t.preferredCount)));
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      skPanel.appendChild(tblWrap);
    }
    viewRoot.appendChild(skPanel);
  }

  // ---------- 9. NOTIFICATIONS ----------
  async function renderNotifications() {
    const data = await apiFetch("/api/company/notifications");
    const notifications = data.notifications || [];
    const deadlines = data.upcomingDeadlines || [];
    state.unreadCount = data.unreadCount || 0;
    renderNavLists();
    updateHeaderAndGate();

    pageHeaderActions.innerHTML = "";
    if (notifications.some((n) => !n.isRead)) {
      const markAll = el("button", "btn btn--secondary btn--sm", "Mark all read");
      markAll.type = "button";
      markAll.addEventListener("click", async () => {
        await apiFetch("/api/company/notifications/read-all", { method: "POST" });
        renderNotifications();
      });
      pageHeaderActions.appendChild(markAll);
    }

    viewRoot.innerHTML = "";

    const panel = el("section", "panel");
    panel.appendChild(el("h2", "panel__title", "Company Notifications"));
    if (notifications.length === 0) {
      panel.appendChild(
        createEmptyState(
          "No notifications yet",
          "Institutional reviews, new applications, training registrations, event requests, and collaboration responses appear here automatically."
        )
      );
    } else {
      const ul = el("ul", "company-list-compact");
      ul.style.marginTop = "var(--space-4)";
      notifications.forEach((n) => {
        const li = el("li", `company-list-compact__item ${n.isRead ? "" : "notification-item--unread"}`);
        const left = el("div");
        left.appendChild(el("strong", "", n.title));
        if (n.message) left.appendChild(el("div", "item-card__subtitle", n.message));
        left.appendChild(el("div", "item-card__subtitle", formatDateTime(n.createdAt)));
        li.appendChild(left);

        const btns = el("div", "btn-row");
        if (n.targetView && NAV_ITEMS.some((x) => x.key === n.targetView)) {
          const openBtn = el("button", "btn btn--secondary btn--sm", "Open record");
          openBtn.type = "button";
          openBtn.addEventListener("click", async () => {
            if (!n.isRead) {
              await apiFetch(`/api/company/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
            }
            navigateTo(n.targetView);
          });
          btns.appendChild(openBtn);
        }
        if (!n.isRead) {
          const readBtn = el("button", "btn btn--ghost btn--sm", "Mark read");
          readBtn.type = "button";
          readBtn.addEventListener("click", async () => {
            await apiFetch(`/api/company/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
            renderNotifications();
          });
          btns.appendChild(readBtn);
        }
        li.appendChild(btns);
        ul.appendChild(li);
      });
      panel.appendChild(ul);
    }
    viewRoot.appendChild(panel);

    if (deadlines.length > 0) {
      const dlPanel = el("section", "panel panel--mint");
      dlPanel.appendChild(el("h2", "panel__title", "Upcoming Deadlines & Events (Next 14 Days)"));
      const ul = el("ul", "company-list-compact");
      ul.style.marginTop = "var(--space-3)";
      deadlines.forEach((d) => {
        const li = el("li", "company-list-compact__item");
        const info = el("div");
        info.appendChild(el("strong", "", d.title));
        info.appendChild(el("div", "item-card__subtitle", `${d.kind} · ${formatDate(d.date)}`));
        li.appendChild(info);
        const go = el("button", "btn btn--secondary btn--sm", "Open");
        go.type = "button";
        go.addEventListener("click", () => navigateTo(d.targetView));
        li.appendChild(go);
        ul.appendChild(li);
      });
      dlPanel.appendChild(ul);
      viewRoot.appendChild(dlPanel);
    }
  }

  // ---------- Router & Initialization ----------
  async function renderCurrentView() {
    state.route = parseHash();
    const meta = PAGE_META[state.route.view] || PAGE_META.overview;
    if (pageTitleEl) pageTitleEl.textContent = meta.title;
    if (pageSubtitleEl) pageSubtitleEl.textContent = meta.subtitle;
    renderBreadcrumbs();
    renderNavLists();
    updateHeaderAndGate();

    viewRoot.innerHTML = "";
    viewRoot.appendChild(el("div", "panel loading-box", "Loading workspace data..."));

    try {
      if (state.route.view === "overview") await renderOverview();
      else if (state.route.view === "profile") await renderProfile();
      else if (state.route.view === "opportunities") await renderOpportunities();
      else if (state.route.view === "applications") await renderApplications();
      else if (state.route.view === "trainings") await renderTrainings();
      else if (state.route.view === "events") await renderEvents();
      else if (state.route.view === "collaborations") await renderCollaborations();
      else if (state.route.view === "reports") await renderReports();
      else if (state.route.view === "notifications") await renderNotifications();
      else if (state.route.view === "account-settings") {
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
      }
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load this section.");
    }
  }

  async function init() {
    try {
      const [meData, catData] = await Promise.all([
        apiFetch("/api/auth/me"),
        apiFetch("/api/catalog")
      ]);
      const u = meData.user;
      if (!u) {
        window.location.assign("login.html");
        return;
      }
      if (u.role === "student") {
        window.location.replace("student.html");
        return;
      }
      if (u.role === "faculty") {
        window.location.replace("faculty.html");
        return;
      }
      if (u.role !== "company") {
        window.location.replace("portal.html");
        return;
      }
      state.user = u;
      state.catalog = catData;
      updateHeaderAndGate();

      window.addEventListener("hashchange", renderCurrentView);
      await renderCurrentView();
    } catch (err) {
      showError(err.message || "Could not initialize Company Workspace.");
    }
  }

  init();
})();
