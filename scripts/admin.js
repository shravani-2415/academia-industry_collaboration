/* ==========================================================================
   Platform Admin Workspace Application
   Connected to /api/auth/me, /api/catalog, and /api/admin/* endpoints.
   ========================================================================== */

(() => {
  const NAV_ITEMS = [
    { key: "overview", label: "Overview", icon: "home" },
    { key: "users", label: "Users & Access", icon: "users" },
    { key: "institutions", label: "Institutions", icon: "building" },
    { key: "companies", label: "Companies", icon: "briefcase" },
    { key: "opportunities", label: "Opportunities", icon: "layers" },
    { key: "applications", label: "Applications & Placements", icon: "check-square" },
    { key: "trainings", label: "Training Programs", icon: "book" },
    { key: "events", label: "Events & Collaboration", icon: "calendar" },
    { key: "documents", label: "Documents & Records", icon: "folder" },
    { key: "audit-log", label: "Audit Log", icon: "shield" },
    { key: "reports", label: "Reports", icon: "chart" }
  ];

  const PAGE_META = {
    overview: {
      title: "Platform Overview",
      subtitle: "Live platform operations, access alerts, pending organization verifications, and recent security events."
    },
    users: {
      title: "Users & Access Management",
      subtitle: "Search accounts, inspect permitted profiles and role permissions, and manage account states with audited re-authentication."
    },
    institutions: {
      title: "Institution Records",
      subtitle: "Verify institution registrations, inspect connected users and offerings, and manage institutional account access."
    },
    companies: {
      title: "Company Records",
      subtitle: "Verify company partner registrations, inspect connected recruiters and activity, and manage company account access."
    },
    opportunities: {
      title: "Opportunities & Review Records",
      subtitle: "Monitor opportunities across modules without bypassing institutional review gates. Administrative interventions require a reason and audit record."
    },
    applications: {
      title: "Applications & Placements",
      subtitle: "Monitor student applications, recruiter-updated pipeline statuses, and internship completion records from shared data."
    },
    trainings: {
      title: "Training Programs",
      subtitle: "Monitor approved and pending training offerings, actual fee/currency disclosures, and seat capacity utilization."
    },
    events: {
      title: "Events & Collaboration Records",
      subtitle: "Read-only oversight of institution-to-company event requests, assigned representatives, and faculty–company collaborations."
    },
    documents: {
      title: "Documents & Records Governance",
      subtitle: "Least-privilege metadata oversight of verification states and access policies. Raw private documents remain protected."
    },
    "audit-log": {
      title: "Immutable Audit Log",
      subtitle: "Append-only security and administrative history across role changes, access decisions, verifications, and sign-in events."
    },
    reports: {
      title: "Platform Oversight Reports",
      subtitle: "Role-based account and organization oversight reports computed directly from live MySQL records."
    },
    notifications: {
      title: "Security Alerts & Notifications",
      subtitle: "Real system alerts for privileged sign-in failures, pending verifications, and access updates."
    },
    "account-settings": {
      title: "Account Settings",
      subtitle: "Update your sign-in email address with verification or change your account password."
    }
  };

  const state = {
    user: null,
    catalog: null,
    route: { view: "overview" },
    unreadCount: 0,
    overviewData: null,
    userFilters: { q: "", role: "", state: "", verification: "" },
    instFilters: { q: "", verification: "", state: "" },
    compFilters: { q: "", verification: "", state: "" },
    oppFilters: { q: "", type: "", approval: "", status: "" },
    appFilters: { q: "", status: "", tab: "applications" },
    trainingFilters: { q: "" },
    eventFilters: { q: "", status: "", tab: "events" },
    docFilters: { q: "", status: "" },
    auditFilters: { actor: "", action: "", targetUser: "", org: "", period: "all", fromDate: "", toDate: "" },
    reportState: {
      selectedRole: "",
      filterOptions: { institutions: [], companies: [] },
      byRole: {
        student: { fromDate: "", toDate: "", status: "", institutionId: "" },
        faculty: { fromDate: "", toDate: "", status: "", institutionId: "" },
        institution: { fromDate: "", toDate: "", status: "", institutionId: "" },
        company: { fromDate: "", toDate: "", status: "", companyId: "" }
      },
      activeReport: null,
      loadingRole: "",
      reportError: ""
    }
  };

  // DOM References
  const desktopNavList = document.getElementById("desktop-nav-list");
  const mobileNavList = document.getElementById("mobile-nav-list");
  const drawerBackdrop = document.getElementById("admin-mobile-drawer");
  const drawerToggle = document.getElementById("admin-drawer-toggle");
  const drawerCloseBtn = document.getElementById("drawer-close-btn");
  const drawerPanel = drawerBackdrop ? drawerBackdrop.querySelector(".drawer-panel") : null;

  const headerNotifBtn = document.getElementById("header-notifications-btn");
  const headerUnreadBadge = document.getElementById("header-unread-badge");
  const accountMenuBtn = document.getElementById("account-menu-btn");
  const accountMenuPanel = document.getElementById("account-menu-panel");
  const headerAvatar = document.getElementById("header-avatar");
  const headerAdminName = document.getElementById("header-admin-name");
  const menuAdminName = document.getElementById("menu-admin-name");
  const menuAdminEmail = document.getElementById("menu-admin-email");
  const logoutBtn = document.getElementById("logout-btn");

  const breadcrumbsEl = document.getElementById("admin-breadcrumbs");
  const pageTitleEl = document.getElementById("page-title");
  const pageSubtitleEl = document.getElementById("page-subtitle");
  const pageHeaderActions = document.getElementById("page-header-actions");
  const securityBanner = document.getElementById("admin-security-banner");
  const errorBanner = document.getElementById("admin-error-banner");
  const successBanner = document.getElementById("admin-success-banner");
  const viewRoot = document.getElementById("admin-view-root");

  const modalBackdrop = document.getElementById("admin-modal-backdrop");
  const modalDialog = modalBackdrop ? modalBackdrop.querySelector(".modal-dialog") : null;
  const modalTitle = document.getElementById("admin-modal-title");
  const modalBody = document.getElementById("admin-modal-body");
  const modalCloseBtn = document.getElementById("admin-modal-close");
  let lastModalTrigger = null;

  // ---------- Helpers ----------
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
      users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
      building: ["M3 21h18", "M5 21V10", "M9 21V10", "M15 21V10", "M19 21V10", "M2 10l10-6 10 6z"],
      briefcase: ["M2 7h20v14H2z", "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"],
      layers: ["m12 2 10 5-10 5L2 7l10-5Z", "m2 12 10 5 10-5", "m2 17 10 5 10-5"],
      "check-square": ["M9 11l3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"],
      book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
      calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M3 6h18v14H3z"],
      folder: ["M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"],
      shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"],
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
    if (["Verified", "Active", "Approved", "Selected", "Completed", "Accepted", "success"].includes(st)) {
      span.className = "status-pill status-pill--verified";
    } else if (["Needs correction", "Returned", "Clarification Requested", "Paused", "Under Review", "Shortlisted", "Interview", "Upcoming", "Ongoing", "In Progress", "Milestone Review", "Action Required"].includes(st)) {
      span.className = "status-pill status-pill--correction";
    } else if (["Rejected", "Restricted", "Deactivated", "Restricted / Inactive", "Withdrawn", "Closed", "Expired", "Cancelled", "failed", "blocked", "denied"].includes(st)) {
      span.className = "status-pill status-pill--rejected";
    } else {
      span.className = "status-pill status-pill--pending";
    }
    span.textContent = st || "Not available";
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
    if (!val) return "Not available";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function formatDateTime(val) {
    if (!val) return "Not available";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  async function apiFetch(url, options) {
    const res = await fetch(url, {
      headers: { Accept: "application/json", ...((options && options.headers) || {}) },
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

  function buildEmptyState(title, desc) {
    const box = el("div", "empty-state");
    box.appendChild(el("h2", "empty-state__title", title));
    box.appendChild(el("p", "empty-state__desc", desc));
    return box;
  }

  function buildField(labelText, control) {
    const wrap = el("div", "form-field");
    const lbl = el("label", "form-label", labelText);
    if (control.id) lbl.setAttribute("for", control.id);
    wrap.appendChild(lbl);
    wrap.appendChild(control);
    return wrap;
  }

  function makeInput(id, type, value, placeholder) {
    const inp = document.createElement("input");
    inp.id = id;
    inp.type = type || "text";
    inp.className = "form-input";
    if (inp.type === "date") {
      inp.min = "1900-01-01";
      inp.max = "9999-12-31";
    }
    if (value !== undefined && value !== null) inp.value = String(value);
    if (placeholder) inp.placeholder = placeholder;
    return inp;
  }

  function makeSelect(id, options, currentVal) {
    const sel = document.createElement("select");
    sel.id = id;
    sel.className = "form-select";
    options.forEach((opt) => {
      const o = document.createElement("option");
      o.value = opt.value;
      o.textContent = opt.label;
      if (opt.value === currentVal) o.selected = true;
      sel.appendChild(o);
    });
    return sel;
  }

  function makeKpiCard(label, value, hint, variant) {
    const card = el("article", `institute-kpi-card${variant ? ` institute-kpi-card--${variant}` : ""}`);
    card.appendChild(el("div", "institute-kpi-card__label", label));
    card.appendChild(el("div", "institute-kpi-card__value", value !== undefined && value !== null ? String(value) : "Not available"));
    if (hint) card.appendChild(el("div", "institute-kpi-card__hint", hint));
    return card;
  }

  // ---------- Modal & Re-authentication Confirmation Dialog ----------
  function openModal(titleText, contentEl, triggerEl) {
    lastModalTrigger = triggerEl || document.activeElement;
    modalTitle.textContent = titleText;
    modalBody.innerHTML = "";
    modalBody.appendChild(contentEl);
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

  function openSensitiveActionModal({
    title,
    summaryText,
    confirmLabel,
    requirePassword = true,
    requireReason = true,
    reasonLabel = "Administrative reason (recorded in immutable audit log)",
    reasonPlaceholder = "Explain why this action is being taken (minimum 5 characters)",
    extraFieldsBuilder = null,
    onSubmit,
    triggerEl
  }) {
    const box = el("form", "admin-confirm-box");
    box.noValidate = true;

    const summary = el("div", "admin-confirm-summary");
    summary.textContent = summaryText;
    box.appendChild(summary);

    const errBox = el("div", "auth-alert auth-alert--error");
    errBox.hidden = true;
    errBox.setAttribute("role", "alert");
    box.appendChild(errBox);

    let extraState = null;
    if (typeof extraFieldsBuilder === "function") {
      extraState = extraFieldsBuilder(box);
    }

    const reasonInput = document.createElement("textarea");
    reasonInput.id = "modal-action-reason";
    reasonInput.className = "form-textarea";
    reasonInput.placeholder = reasonPlaceholder;
    if (requireReason) {
      box.appendChild(buildField(`${reasonLabel} *`, reasonInput));
    } else {
      box.appendChild(buildField(`${reasonLabel} (optional for approval)`, reasonInput));
    }

    const pwInput = makeInput("modal-confirm-password", "password", "", "Enter your current Platform Admin password");
    pwInput.autocomplete = "current-password";
    if (requirePassword) {
      box.appendChild(buildField("Re-authenticate with your current administrator password *", pwInput));
    }

    const footer = el("div", "modal-dialog__footer");
    const cancelBtn = el("button", "btn btn--secondary", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", closeModal);

    const submitBtn = el("button", "btn btn--primary", confirmLabel || "Confirm action");
    submitBtn.type = "submit";

    footer.appendChild(cancelBtn);
    footer.appendChild(submitBtn);
    box.appendChild(footer);

    box.addEventListener("submit", async (e) => {
      e.preventDefault();
      errBox.hidden = true;
      const reason = reasonInput.value.trim();
      const confirmPassword = pwInput.value;
      if (requireReason && reason.length < 5) {
        errBox.textContent = "Please enter a clear reason (at least 5 characters).";
        errBox.hidden = false;
        reasonInput.focus();
        return;
      }
      if (requirePassword && !confirmPassword) {
        errBox.textContent = "Please enter your current administrator password to confirm.";
        errBox.hidden = false;
        pwInput.focus();
        return;
      }
      submitBtn.disabled = true;
      try {
        await onSubmit({ reason, confirmPassword, extraState });
        closeModal();
      } catch (err) {
        errBox.textContent = err.message || "Action failed.";
        errBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
      }
    });

    openModal(title, box, triggerEl);
  }

  // ---------- Navigation & Chrome ----------
  function renderNav() {
    [desktopNavList, mobileNavList].forEach((listEl) => {
      if (!listEl) return;
      listEl.innerHTML = "";
      NAV_ITEMS.forEach((item) => {
        const li = document.createElement("li");
        const btn = el("button", "nav-link");
        btn.type = "button";
        if (state.route.view === item.key) {
          btn.setAttribute("aria-current", "page");
        }
        const left = el("span", "nav-link__left");
        left.appendChild(createIconSvg(item.icon, 17));
        left.appendChild(el("span", "", item.label));
        btn.appendChild(left);

        const summary = state.overviewData && state.overviewData.summary;
        const att = state.overviewData && state.overviewData.attentionItems;
        const pendingInstCount = summary && typeof summary.pendingInstitutesCount === "number"
          ? summary.pendingInstitutesCount
          : (att && Array.isArray(att.pendingInstitutes) ? att.pendingInstitutes.length : 0);
        const pendingCompCount = summary && typeof summary.pendingCompaniesCount === "number"
          ? summary.pendingCompaniesCount
          : (att && Array.isArray(att.pendingCompanies) ? att.pendingCompanies.length : 0);

        if (item.key === "institutions" && pendingInstCount > 0) {
          btn.appendChild(el("span", "nav-link__pill", String(pendingInstCount)));
        } else if (item.key === "companies" && pendingCompCount > 0) {
          btn.appendChild(el("span", "nav-link__pill", String(pendingCompCount)));
        }

        btn.addEventListener("click", () => {
          closeDrawer();
          navigateTo(item.key);
        });
        li.appendChild(btn);
        listEl.appendChild(li);
      });
    });
  }

  function renderChrome() {
    if (headerUnreadBadge) {
      if (state.unreadCount > 0) {
        headerUnreadBadge.textContent = state.unreadCount > 99 ? "99+" : String(state.unreadCount);
        headerUnreadBadge.hidden = false;
      } else {
        headerUnreadBadge.hidden = true;
      }
    }
    const meta = PAGE_META[state.route.view] || PAGE_META.overview;
    pageTitleEl.textContent = meta.title;
    pageSubtitleEl.textContent = meta.subtitle;

    breadcrumbsEl.innerHTML = "";
    const homeBtn = el("button", "", "Admin Workspace");
    homeBtn.type = "button";
    homeBtn.addEventListener("click", () => navigateTo("overview"));
    breadcrumbsEl.appendChild(homeBtn);
    breadcrumbsEl.appendChild(el("span", "", "/"));
    breadcrumbsEl.appendChild(el("span", "", meta.title));
  }

  function openDrawer() {
    if (!drawerBackdrop) return;
    drawerBackdrop.hidden = false;
    drawerBackdrop.setAttribute("aria-hidden", "false");
    drawerToggle.setAttribute("aria-expanded", "true");
    if (drawerPanel) drawerPanel.focus();
  }

  function closeDrawer() {
    if (!drawerBackdrop) return;
    drawerBackdrop.hidden = true;
    drawerBackdrop.setAttribute("aria-hidden", "true");
    drawerToggle.setAttribute("aria-expanded", "false");
  }

  if (drawerToggle) drawerToggle.addEventListener("click", openDrawer);
  if (drawerCloseBtn) drawerCloseBtn.addEventListener("click", closeDrawer);
  if (drawerBackdrop) {
    drawerBackdrop.addEventListener("click", (e) => {
      if (e.target === drawerBackdrop) closeDrawer();
    });
  }

  if (accountMenuBtn && accountMenuPanel) {
    accountMenuBtn.addEventListener("click", () => {
      const open = accountMenuBtn.getAttribute("aria-expanded") === "true";
      accountMenuBtn.setAttribute("aria-expanded", String(!open));
      accountMenuPanel.hidden = open;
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

  if (headerNotifBtn) {
    headerNotifBtn.addEventListener("click", () => navigateTo("notifications"));
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.assign("login.html");
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!modalBackdrop.hidden) closeModal();
      else if (!drawerBackdrop.hidden) closeDrawer();
      else if (accountMenuPanel && !accountMenuPanel.hidden) {
        accountMenuPanel.hidden = true;
        accountMenuBtn.setAttribute("aria-expanded", "false");
      }
    }
  });

  function navigateTo(view) {
    window.location.hash = `#/${view}`;
  }

  function parseRoute() {
    const raw = (window.location.hash || "#/overview").replace(/^#\/?/, "");
    const view = raw.split("/")[0] || "overview";
    state.route = { view: PAGE_META[view] ? view : "overview" };
  }

  // ---------- View Renderers ----------
  async function renderOverview() {
    const data = await apiFetch("/api/admin/overview");
    state.overviewData = data;
    state.unreadCount = data.summary ? data.summary.unreadNotifications || 0 : 0;
    renderNav();
    renderChrome();

    const s = data.summary || {};
    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    // Security transparency notice (never pretend missing MFA/recovery integration exists)
    const secCard = el("div", "notice-banner notice-banner--mint");
    secCard.appendChild(createIconSvg("shield", 18));
    const secText = el("div");
    secText.appendChild(el("strong", "", "Protected Admin Session & Provisioning: "));
    secText.appendChild(
      document.createTextNode(
        "Public Admin registration is disabled. Sensitive access, role, and intervention actions require current password re-authentication and write immutable audit entries. Note: Multi-factor authentication (MFA) and automated email password recovery are not provided by the base authentication system."
      )
    );
    secCard.appendChild(secText);
    wrap.appendChild(secCard);

    // Live KPI Grid
    const kpiGrid = el("div", "admin-kpi-grid");
    kpiGrid.appendChild(makeKpiCard("Active Users", `${s.activeUsers ?? "Not available"} / ${s.totalUsers ?? "0"}`, `${s.restrictedUsers ?? 0} restricted · ${s.period || "Live"}`, "lavender"));
    kpiGrid.appendChild(makeKpiCard("Pending Org Reviews", s.pendingOrgVerifications ?? "Not available", `${s.verifiedInstitutes ?? 0} verified institutes · ${s.verifiedCompanies ?? 0} verified companies`, "mint"));
    kpiGrid.appendChild(makeKpiCard("Opportunities", s.totalOpportunities ?? "Not available", `${s.activePublishedOpportunities ?? 0} active published · ${s.pendingOpportunityReviews ?? 0} pending institute review`, "lavender"));
    kpiGrid.appendChild(makeKpiCard("Failed Admin Sign-ins", s.failedAdminSignIns ?? "0", `${s.totalApplications ?? 0} applications · ${s.totalInternships ?? 0} internships`, "mint"));
    wrap.appendChild(kpiGrid);

    // Attention Queue
    const att = data.attentionItems || {};
    const attPanel = el("section", "panel");
    const attHdr = el("div", "panel__header");
    attHdr.appendChild(el("h2", "panel__title", "Attention Required"));
    const refreshBtn = el("button", "btn btn--secondary btn--sm", "Refresh live data");
    refreshBtn.type = "button";
    refreshBtn.addEventListener("click", () => loadCurrentView());
    attHdr.appendChild(refreshBtn);
    attPanel.appendChild(attHdr);

    const pendingOrgs = [
      ...(att.pendingInstitutes || []).map((i) => ({ ...i, targetType: "institute" })),
      ...(att.pendingCompanies || []).map((c) => ({ ...c, targetType: "company" }))
    ];

    if (pendingOrgs.length === 0 && (!att.restrictedAccounts || att.restrictedAccounts.length === 0) && (!att.failedAdminSignIns || att.failedAdminSignIns.length === 0)) {
      attPanel.appendChild(buildEmptyState("No urgent account or verification issues", "All submitted institutions and companies are reviewed and no failed privileged sign-ins or restricted account alerts are active."));
    } else {
      const list = el("div", "queue-list");
      pendingOrgs.forEach((org) => {
        const card = el("article", "item-card");
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", `${org.name} (${org.targetType === "institute" ? "Institution" : "Company"})`));
        left.appendChild(el("p", "item-card__subtitle", `${org.officialEmail} · Submitted ${formatDate(org.createdAt)}`));
        top.appendChild(left);
        top.appendChild(statusPill(org.verificationStatus));
        card.appendChild(top);

        const actions = el("div", "btn-row");
        [
          { label: "Verify", outcome: "Verified", cls: "btn btn--green btn--sm", reqReason: false },
          { label: "Needs correction", outcome: "Needs correction", cls: "btn btn--secondary btn--sm", reqReason: true },
          { label: "Reject", outcome: "Rejected", cls: "btn btn--ghost btn--sm", reqReason: true }
        ].forEach((act) => {
          const btn = el("button", act.cls, act.label);
          btn.type = "button";
          btn.addEventListener("click", (e) => {
            openSensitiveActionModal({
              title: `${act.label} ${org.targetType === "institute" ? "Institution" : "Company"}`,
              summaryText: `You are about to set verification status for "${org.name}" (${org.officialEmail}) to "${act.outcome}".`,
              confirmLabel: `Confirm ${act.outcome}`,
              requirePassword: true,
              requireReason: act.reqReason,
              triggerEl: e.currentTarget,
              onSubmit: async ({ reason, confirmPassword }) => {
                await apiFetch("/api/admin/verify", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    targetType: org.targetType,
                    targetId: org.id,
                    outcome: act.outcome,
                    reason,
                    confirmPassword
                  })
                });
                showSuccess(`${org.name} updated to ${act.outcome}.`);
                await loadCurrentView();
              }
            });
          });
          actions.appendChild(btn);
        });
        card.appendChild(actions);
        list.appendChild(card);
      });

      (att.restrictedAccounts || []).forEach((u) => {
        const card = el("article", "item-card item-card--muted");
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", `Restricted Account: ${u.fullName} (${u.roleName})`));
        left.appendChild(el("p", "item-card__subtitle", `${u.email} · Reason: ${u.restrictedReason || "Not specified"}`));
        top.appendChild(left);
        top.appendChild(statusPill("Restricted / Inactive"));
        card.appendChild(top);
        const btn = el("button", "btn btn--secondary btn--sm", "Manage in Users & Access");
        btn.type = "button";
        btn.addEventListener("click", () => navigateTo("users"));
        card.appendChild(btn);
        list.appendChild(card);
      });

      (att.failedAdminSignIns || []).forEach((ev) => {
        const card = el("article", "item-card item-card--muted");
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", "Failed Privileged Sign-In Attempt"));
        left.appendChild(el("p", "item-card__subtitle", `${ev.actorName || ev.targetLabel || "Admin account"} · ${formatDateTime(ev.createdAt)} · IP: ${ev.ipAddress || "Not available"}`));
        top.appendChild(left);
        top.appendChild(statusPill("failed"));
        card.appendChild(top);
        list.appendChild(card);
      });

      attPanel.appendChild(list);
    }
    wrap.appendChild(attPanel);

    // Recent Security & Platform Activity
    const secPanel = el("section", "panel");
    const secHdr = el("div", "panel__header");
    secHdr.appendChild(el("h2", "panel__title", "Recent Security & Governance Events"));
    const viewAuditBtn = el("button", "btn btn--secondary btn--sm", "Open full Audit Log");
    viewAuditBtn.type = "button";
    viewAuditBtn.addEventListener("click", () => navigateTo("audit-log"));
    secHdr.appendChild(viewAuditBtn);
    secPanel.appendChild(secHdr);

    const events = data.recentSecurityEvents || [];
    if (events.length === 0) {
      secPanel.appendChild(buildEmptyState("No audit events recorded yet", "Privileged actions, sign-in attempts, and verification decisions appear here automatically."));
    } else {
      const ul = el("ul", "institute-timeline");
      events.forEach((l) => {
        const li = el("li", "institute-timeline__item");
        const head = el("div", "institute-timeline__head");
        head.appendChild(el("strong", "", `${l.action} · ${l.targetLabel || l.targetType || ""}`));
        head.appendChild(el("span", "", formatDateTime(l.createdAt)));
        li.appendChild(head);
        li.appendChild(el("div", "", `Actor: ${l.actorName || l.actorRole || "System"} · ${l.reason || "Recorded event"}`));
        ul.appendChild(li);
      });
      secPanel.appendChild(ul);
    }
    wrap.appendChild(secPanel);

    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderUsers() {
    const params = new URLSearchParams();
    Object.entries(state.userFilters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const data = await apiFetch(`/api/admin/users?${params.toString()}`);
    const users = data.users || [];
    const rolesModel = data.rolesModel || [];
    const permDescriptions = data.permissionDescriptions || {};

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    // Filter Bar
    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("usr-q", "search", state.userFilters.q, "Name, email, contact, org, ID");
    const roleSel = makeSelect("usr-role", [
      { value: "", label: "All roles" },
      { value: "student", label: "Student" },
      { value: "faculty", label: "Faculty Member" },
      { value: "company", label: "Company Recruiter" },
      { value: "institution", label: "Institution Staff" },
      { value: "admin", label: "Platform Admin" }
    ], state.userFilters.role);
    const stateSel = makeSelect("usr-state", [
      { value: "", label: "All account states" },
      { value: "active", label: "Active" },
      { value: "restricted", label: "Restricted / Inactive" }
    ], state.userFilters.state);
    const verSel = makeSelect("usr-ver", [
      { value: "", label: "All verification states" },
      { value: "Verified", label: "Verified" },
      { value: "Pending verification", label: "Pending verification" },
      { value: "Needs correction", label: "Needs correction" },
      { value: "Rejected", label: "Rejected" }
    ], state.userFilters.verification);

    grid.appendChild(buildField("Search users", qInp));
    grid.appendChild(buildField("Role", roleSel));
    grid.appendChild(buildField("Account state", stateSel));
    grid.appendChild(buildField("Verification", verSel));
    filterPanel.appendChild(grid);

    const fActions = el("div", "btn-row");
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.userFilters = {
        q: qInp.value.trim(),
        role: roleSel.value,
        state: stateSel.value,
        verification: verSel.value
      };
      renderUsers();
    });
    const resetBtn = el("button", "btn btn--secondary btn--sm", "Reset");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      state.userFilters = { q: "", role: "", state: "", verification: "" };
      renderUsers();
    });
    fActions.appendChild(applyBtn);
    fActions.appendChild(resetBtn);
    filterPanel.appendChild(fActions);
    wrap.appendChild(filterPanel);

    // Least-privilege policy note
    const policy = el("div", "admin-security-note");
    policy.textContent =
      "Least-privilege access model: Roles and permissions are validated server-side against the configured role model. Privilege escalation to Platform Admin via web controls is blocked; Admin accounts are provisioned solely through approved setup scripts.";
    wrap.appendChild(policy);

    // Table
    const listPanel = el("section", "panel");
    listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `User Accounts (${users.length})`));

    if (users.length === 0) {
      listPanel.appendChild(buildEmptyState("No matching user accounts", "Try clearing filters or wait for users to register."));
    } else {
      const tblWrap = el("div", "institute-table-wrap");
      const tbl = el("table", "institute-table institute-table--responsive");
      const thead = document.createElement("thead");
      const trH = document.createElement("tr");
      ["User & Contact", "Role & Permissions", "Affiliation", "Status", "Actions"].forEach((h) => {
        const th = document.createElement("th");
        th.textContent = h;
        trH.appendChild(th);
      });
      thead.appendChild(trH);
      tbl.appendChild(thead);

      const tbody = document.createElement("tbody");
      users.forEach((u) => {
        const tr = document.createElement("tr");

        const tdUser = document.createElement("td");
        tdUser.setAttribute("data-label", "User & Contact");
        tdUser.appendChild(el("strong", "", u.fullName));
        tdUser.appendChild(el("div", "item-card__subtitle", u.email));
        if (u.verifiedContact && u.verifiedContact !== u.email) {
          tdUser.appendChild(el("div", "item-card__subtitle", `Verified contact: ${u.verifiedContact}`));
        }
        tr.appendChild(tdUser);

        const tdRole = document.createElement("td");
        tdRole.setAttribute("data-label", "Role & Permissions");
        tdRole.appendChild(el("strong", "", u.roleName));
        const permList = el("div", "admin-permission-list");
        permList.style.marginTop = "0.25rem";
        (u.permissions || []).forEach((p) => permList.appendChild(el("span", "admin-code-tag", p)));
        tdRole.appendChild(permList);
        tr.appendChild(tdRole);

        const tdOrg = document.createElement("td");
        tdOrg.setAttribute("data-label", "Affiliation");
        tdOrg.appendChild(el("div", "", u.organizationName || "Platform-level"));
        if (u.department) tdOrg.appendChild(el("div", "item-card__subtitle", u.department));
        if (u.designation) tdOrg.appendChild(el("div", "item-card__subtitle", u.designation));
        tr.appendChild(tdOrg);

        const accountState = u.accountState || u.accountStatus || (u.isActive ? "Active" : "Restricted / Inactive");

        const tdSt = document.createElement("td");
        tdSt.setAttribute("data-label", "Status");
        const pills = el("div", "btn-row");
        pills.appendChild(statusPill(u.verificationStatus));
        pills.appendChild(statusPill(accountState));
        tdSt.appendChild(pills);
        if (u.restrictedReason) {
          tdSt.appendChild(el("div", "item-card__subtitle", `Reason: ${u.restrictedReason}`));
        }
        tr.appendChild(tdSt);

        const tdAct = document.createElement("td");
        tdAct.setAttribute("data-label", "Actions");
        const actRow = el("div", "btn-row");

        const detailBtn = el("button", "btn btn--secondary btn--sm", "History & Profile");
        detailBtn.type = "button";
        detailBtn.addEventListener("click", (e) => {
          const dBox = el("div", "admin-confirm-box");
          const meta = el("div", "meta-grid");
          [
            ["Account ID", u.id],
            ["Full Name", u.fullName],
            ["Email", u.email],
            ["Verified Contact", u.verifiedContact || u.email || "Not available"],
            ["Role", u.roleName],
            ["Organization", u.organizationName || "None"],
            ["Department", u.department || "Not applicable"],
            ["Designation", u.designation || "Not applicable"],
            ["Account State", accountState],
            ["Verification", u.verificationStatus],
            ["Created", formatDateTime(u.createdAt)]
          ].forEach(([k, v]) => {
            const cell = el("div");
            cell.appendChild(el("strong", "", `${k}: `));
            cell.appendChild(document.createTextNode(v));
            meta.appendChild(cell);
          });
          dBox.appendChild(meta);

          const pBox = el("div", "company-section-box");
          pBox.appendChild(el("h3", "company-section-box__title", "Assigned Permissions"));
          const pUl = el("ul", "company-list-compact");
          (u.permissions || []).forEach((p) => {
            const li = el("li", "company-list-compact__item");
            li.appendChild(el("span", "admin-code-tag", p));
            li.appendChild(el("span", "item-card__subtitle", permDescriptions[p] || ""));
            pUl.appendChild(li);
          });
          pBox.appendChild(pUl);
          dBox.appendChild(pBox);

          const hBox = el("div", "company-section-box");
          hBox.appendChild(el("h3", "company-section-box__title", "Account Action & Status History"));
          const actionsList = u.actionHistory || [];
          if (actionsList.length === 0) {
            hBox.appendChild(el("p", "item-card__subtitle", "No administrative account actions recorded for this user."));
          } else {
            const hUl = el("ul", "institute-timeline");
            actionsList.forEach((a) => {
              const li = el("li", "institute-timeline__item");
              const head = el("div", "institute-timeline__head");
              head.appendChild(el("strong", "", `${a.action} (${a.result || "success"})`));
              head.appendChild(el("span", "", formatDateTime(a.createdAt)));
              li.appendChild(head);
              li.appendChild(el("div", "", `By: ${a.actorName || a.actorRole || "Admin"} · Reason: ${a.reason || "Not provided"}`));
              hUl.appendChild(li);
            });
            hBox.appendChild(hUl);
          }
          dBox.appendChild(hBox);
          openModal(`User Details — ${u.fullName}`, dBox, e.currentTarget);
        });
        actRow.appendChild(detailBtn);

        if (u.id !== state.user.id) {
          const toggleAction = u.isActive ? "restrict" : "restore";
          const toggleLabel = u.isActive ? "Restrict / Deactivate" : "Restore / Activate";
          const accessBtn = el("button", u.isActive ? "btn btn--secondary btn--sm" : "btn btn--green btn--sm", toggleLabel);
          accessBtn.type = "button";
          accessBtn.addEventListener("click", (e) => {
            openSensitiveActionModal({
              title: `${toggleLabel} Account`,
              summaryText: `Target account: ${u.fullName} (${u.email}, Role: ${u.roleName}). ${u.isActive ? "Restricting this account will block sign-in and invalidate active sessions." : "Restoring this account will re-enable permitted portal access."}`,
              confirmLabel: `Confirm ${toggleAction}`,
              requirePassword: true,
              requireReason: true,
              extraFieldsBuilder: (formEl) => {
                const actionSel = makeSelect("modal-access-action", u.isActive
                  ? [
                      { value: "restrict", label: "Restrict access" },
                      { value: "deactivate", label: "Deactivate account" }
                    ]
                  : [
                      { value: "restore", label: "Restore access" },
                      { value: "activate", label: "Activate account" }
                    ],
                  toggleAction
                );
                formEl.appendChild(buildField("Access action", actionSel));
                return { actionSel };
              },
              triggerEl: e.currentTarget,
              onSubmit: async ({ reason, confirmPassword, extraState }) => {
                const chosen = extraState.actionSel.value;
                const resp = await apiFetch(`/api/admin/users/${encodeURIComponent(u.id)}/access`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: chosen, reason, confirmPassword })
                });
                showSuccess(resp.message || "User access updated.");
                await renderUsers();
              }
            });
          });
          actRow.appendChild(accessBtn);

          if (u.role !== "admin") {
            const roleBtn = el("button", "btn btn--secondary btn--sm", "Role & Permissions");
            roleBtn.type = "button";
            roleBtn.addEventListener("click", (e) => {
              openSensitiveActionModal({
                title: `Role & Permission Scope — ${u.fullName}`,
                summaryText: `Manage permitted role and least-privilege permissions for ${u.email}. Platform Admin escalation is disabled on the web interface.`,
                confirmLabel: "Save Role & Permissions",
                requirePassword: true,
                requireReason: true,
                extraFieldsBuilder: (formEl) => {
                  const compatibleRoles = rolesModel.filter((r) => r.code !== "admin");
                  const rSel = makeSelect(
                    "modal-role-select",
                    compatibleRoles.map((r) => ({ value: r.code, label: `${r.name} (${r.code})` })),
                    u.role
                  );
                  formEl.appendChild(buildField("Assigned Role (least-privilege)", rSel));

                  const permWrap = el("div", "company-section-box");
                  permWrap.appendChild(el("strong", "", "Permitted Scope for Selected Role"));
                  const boxes = [];
                  function renderCheckboxesForRole(roleCode) {
                    permWrap.querySelectorAll(".checkbox-row").forEach((n) => n.remove());
                    boxes.length = 0;
                    const def = rolesModel.find((r) => r.code === roleCode);
                    const allowed = def ? def.permissions : [];
                    allowed.forEach((pCode) => {
                      const lbl = el("label", "checkbox-row");
                      const cb = document.createElement("input");
                      cb.type = "checkbox";
                      cb.value = pCode;
                      cb.checked = roleCode === u.role ? (u.permissions || []).includes(pCode) : true;
                      boxes.push(cb);
                      lbl.appendChild(cb);
                      lbl.appendChild(el("span", "", `${pCode} — ${permDescriptions[pCode] || ""}`));
                      permWrap.appendChild(lbl);
                    });
                  }
                  renderCheckboxesForRole(u.role);
                  rSel.addEventListener("change", () => renderCheckboxesForRole(rSel.value));
                  formEl.appendChild(permWrap);
                  return { rSel, boxes };
                },
                triggerEl: e.currentTarget,
                onSubmit: async ({ reason, confirmPassword, extraState }) => {
                  const selectedPerms = extraState.boxes.filter((b) => b.checked).map((b) => b.value);
                  const resp = await apiFetch(`/api/admin/users/${encodeURIComponent(u.id)}/role`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      role: extraState.rSel.value,
                      permissions: selectedPerms,
                      reason,
                      confirmPassword
                    })
                  });
                  showSuccess(resp.message || "Role and permissions updated.");
                  await renderUsers();
                }
              });
            });
            actRow.appendChild(roleBtn);
          }
        }

        tdAct.appendChild(actRow);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      listPanel.appendChild(tblWrap);
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderOrganizations(kind) {
    const isInst = kind === "institute";
    const filters = isInst ? state.instFilters : state.compFilters;
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const endpoint = isInst ? "/api/admin/institutions" : "/api/admin/companies";
    const data = await apiFetch(`${endpoint}?${params.toString()}`);
    const items = (isInst ? data.institutions : data.companies) || [];

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("org-q", "search", filters.q, isInst ? "Institution name, email, city, ID" : "Company name, email, industry, ID");
    const verSel = makeSelect("org-ver", [
      { value: "", label: "All verification states" },
      { value: "Pending verification", label: "Pending verification" },
      { value: "Needs correction", label: "Needs correction" },
      { value: "Verified", label: "Verified" },
      { value: "Rejected", label: "Rejected" }
    ], filters.verification);
    const stSel = makeSelect("org-st", [
      { value: "", label: "All account states" },
      { value: "active", label: "Active" },
      { value: "restricted", label: "Restricted / Inactive" }
    ], filters.state);

    grid.appendChild(buildField(isInst ? "Search institutions" : "Search companies", qInp));
    grid.appendChild(buildField("Verification status", verSel));
    grid.appendChild(buildField("Account state", stSel));
    filterPanel.appendChild(grid);

    const btnRow = el("div", "btn-row");
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      const next = { q: qInp.value.trim(), verification: verSel.value, state: stSel.value };
      if (isInst) state.instFilters = next;
      else state.compFilters = next;
      renderOrganizations(kind);
    });
    const resetBtn = el("button", "btn btn--secondary btn--sm", "Reset");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      const empty = { q: "", verification: "", state: "" };
      if (isInst) state.instFilters = empty;
      else state.compFilters = empty;
      renderOrganizations(kind);
    });
    btnRow.appendChild(applyBtn);
    btnRow.appendChild(resetBtn);
    filterPanel.appendChild(btnRow);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `${isInst ? "Institutions" : "Companies"} (${items.length})`));

    if (items.length === 0) {
      listPanel.appendChild(buildEmptyState(`No ${isInst ? "institutions" : "companies"} match your filters`, "Registered organizations appear here with connected user and activity counts."));
    } else {
      const tblWrap = el("div", "institute-table-wrap");
      const tbl = el("table", "institute-table institute-table--responsive");
      const thead = document.createElement("thead");
      const trH = document.createElement("tr");
      ["Organization", "Connected Records", "Verification & Access", "Actions"].forEach((h) => {
        const th = document.createElement("th");
        th.textContent = h;
        trH.appendChild(th);
      });
      thead.appendChild(trH);
      tbl.appendChild(thead);

      const tbody = document.createElement("tbody");
      items.forEach((org) => {
        const tr = document.createElement("tr");

        const tdOrg = document.createElement("td");
        tdOrg.setAttribute("data-label", "Organization");
        tdOrg.appendChild(el("strong", "", org.name));
        tdOrg.appendChild(el("div", "item-card__subtitle", org.officialEmail));
        if (isInst && org.city) tdOrg.appendChild(el("div", "item-card__subtitle", `City: ${org.city}`));
        if (!isInst && (org.industry || org.location)) {
          tdOrg.appendChild(el("div", "item-card__subtitle", [org.industry, org.location].filter(Boolean).join(" · ")));
        }
        tr.appendChild(tdOrg);

        const tdCounts = document.createElement("td");
        tdCounts.setAttribute("data-label", "Connected Records");
        const c = org.counts || {};
        if (isInst) {
          tdCounts.appendChild(el("div", "", `Staff: ${c.staff ?? 0} · Students: ${c.students ?? 0} · Faculty: ${c.faculty ?? 0}`));
          tdCounts.appendChild(el("div", "item-card__subtitle", `Opportunities: ${c.opportunities ?? 0} · Trainings: ${c.trainings ?? 0} · Events: ${c.events ?? 0}`));
        } else {
          tdCounts.appendChild(el("div", "", `Recruiters: ${c.recruiters ?? 0} · Opportunities: ${c.opportunities ?? 0} · Applications: ${c.applications ?? 0}`));
          tdCounts.appendChild(el("div", "item-card__subtitle", `Trainings: ${c.trainings ?? 0} · Events: ${c.events ?? 0} · Collaborations: ${c.collaborations ?? 0}`));
        }
        tr.appendChild(tdCounts);

        const tdSt = document.createElement("td");
        tdSt.setAttribute("data-label", "Verification & Access");
        const pills = el("div", "btn-row");
        pills.appendChild(statusPill(org.verificationStatus));
        pills.appendChild(statusPill(org.isActive ? "Active" : "Restricted / Inactive"));
        tdSt.appendChild(pills);
        if (org.restrictedReason) tdSt.appendChild(el("div", "item-card__subtitle", `Reason: ${org.restrictedReason}`));
        tr.appendChild(tdSt);

        const tdAct = document.createElement("td");
        tdAct.setAttribute("data-label", "Actions");
        const actRow = el("div", "btn-row");

        const viewBtn = el("button", "btn btn--secondary btn--sm", "Connected Details");
        viewBtn.type = "button";
        viewBtn.addEventListener("click", async (e) => {
          const trigger = e.currentTarget;
          const detail = await apiFetch(`${endpoint}/${encodeURIComponent(org.id)}`);
          const dBox = el("div", "admin-confirm-box");
          const meta = el("div", "meta-grid");
          const record = isInst ? detail.institution : detail.company;
          [
            ["Record ID", record.id],
            ["Name", record.name],
            ["Official Email", record.officialEmail],
            ["Website", record.website || "Not provided"],
            ["Verification", record.verificationStatus],
            ["Account State", record.isActive ? "Active" : "Restricted / Inactive"],
            ["Registered", formatDateTime(record.createdAt)]
          ].forEach(([k, v]) => {
            const cell = el("div");
            cell.appendChild(el("strong", "", `${k}: `));
            cell.appendChild(document.createTextNode(v));
            meta.appendChild(cell);
          });
          dBox.appendChild(meta);

          if (!isInst && record.businessDetails) {
            const bBox = el("div", "company-section-box");
            bBox.appendChild(el("h3", "company-section-box__title", "Business Summary"));
            bBox.appendChild(el("p", "company-prose", record.businessDetails));
            dBox.appendChild(bBox);
          }

          const uBox = el("div", "company-section-box");
          uBox.appendChild(el("h3", "company-section-box__title", `Linked Accounts (${(detail.users || []).length})`));
          if (!detail.users || detail.users.length === 0) {
            uBox.appendChild(el("p", "item-card__subtitle", "No linked user accounts found."));
          } else {
            const ul = el("ul", "company-list-compact");
            detail.users.slice(0, 12).forEach((lu) => {
              const li = el("li", "company-list-compact__item");
              li.appendChild(el("span", "", `${lu.fullName} (${lu.roleName}) · ${lu.email}`));
              li.appendChild(statusPill(lu.verificationStatus));
              ul.appendChild(li);
            });
            uBox.appendChild(ul);
          }
          dBox.appendChild(uBox);

          const hBox = el("div", "company-section-box");
          hBox.appendChild(el("h3", "company-section-box__title", "Verification & Audit History"));
          const allHist = [...(detail.verificationHistory || []), ...(detail.auditHistory || [])];
          if (allHist.length === 0) {
            hBox.appendChild(el("p", "item-card__subtitle", "No verification or audit history yet."));
          } else {
            const hUl = el("ul", "institute-timeline");
            allHist.slice(0, 12).forEach((h) => {
              const li = el("li", "institute-timeline__item");
              li.textContent = h.outcome
                ? `${h.outcome} by ${h.decidedByName} on ${formatDateTime(h.decidedAt)} — ${h.reason}`
                : `${h.action} on ${formatDateTime(h.createdAt)} — ${h.reason || ""}`;
              hUl.appendChild(li);
            });
            hBox.appendChild(hUl);
          }
          dBox.appendChild(hBox);
          openModal(`${isInst ? "Institution" : "Company"} Record — ${org.name}`, dBox, trigger);
        });
        actRow.appendChild(viewBtn);

        if (["Pending verification", "Needs correction"].includes(org.verificationStatus)) {
          const verBtn = el("button", "btn btn--green btn--sm", "Review Verification");
          verBtn.type = "button";
          verBtn.addEventListener("click", (e) => {
            openSensitiveActionModal({
              title: `Verification Decision — ${org.name}`,
              summaryText: `Review "${org.name}" (${org.officialEmail}). Verification grants portal capabilities for this organization.`,
              confirmLabel: "Submit Decision",
              requirePassword: true,
              requireReason: false,
              extraFieldsBuilder: (formEl) => {
                const decSel = makeSelect("modal-ver-outcome", [
                  { value: "Verified", label: "Verified (Approve)" },
                  { value: "Needs correction", label: "Needs correction" },
                  { value: "Rejected", label: "Rejected" }
                ], "Verified");
                formEl.appendChild(buildField("Verification decision", decSel));
                return { decSel };
              },
              triggerEl: e.currentTarget,
              onSubmit: async ({ reason, confirmPassword, extraState }) => {
                const outcome = extraState.decSel.value;
                if (outcome !== "Verified" && reason.length < 5) {
                  throw new Error("Provide a clear reason (at least 5 characters) when requesting correction or rejecting.");
                }
                await apiFetch("/api/admin/verify", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    targetType: kind,
                    targetId: org.id,
                    outcome,
                    reason,
                    confirmPassword
                  })
                });
                showSuccess(`${org.name} updated to ${outcome}.`);
                await renderOrganizations(kind);
              }
            });
          });
          actRow.appendChild(verBtn);
        }

        const accessAct = org.isActive ? "restrict" : "restore";
        const accessLabel = org.isActive ? "Restrict" : "Restore";
        const accBtn = el("button", org.isActive ? "btn btn--ghost btn--sm" : "btn btn--green btn--sm", accessLabel);
        accBtn.type = "button";
        accBtn.addEventListener("click", (e) => {
          openSensitiveActionModal({
            title: `${accessLabel} ${isInst ? "Institution" : "Company"}`,
            summaryText: `Update access state for "${org.name}" and its linked ${isInst ? "institution staff" : "company recruiter"} accounts.`,
            confirmLabel: `Confirm ${accessAct}`,
            requirePassword: true,
            requireReason: true,
            triggerEl: e.currentTarget,
            onSubmit: async ({ reason, confirmPassword }) => {
              const resp = await apiFetch(`${endpoint}/${encodeURIComponent(org.id)}/access`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: accessAct, reason, confirmPassword })
              });
              showSuccess(resp.message || "Organization access updated.");
              await renderOrganizations(kind);
            }
          });
        });
        actRow.appendChild(accBtn);

        tdAct.appendChild(actRow);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      listPanel.appendChild(tblWrap);
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderOpportunities() {
    const params = new URLSearchParams();
    Object.entries(state.oppFilters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const data = await apiFetch(`/api/admin/opportunities?${params.toString()}`);
    const opps = data.opportunities || [];

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const gateNotice = el("div", "notice-banner notice-banner--lavender");
    gateNotice.appendChild(createIconSvg("info", 18));
    gateNotice.appendChild(
      el(
        "span",
        "",
        "Institutional review gate preserved: Platform Admin monitoring never makes Pending, Returned, or Rejected opportunities visible to students. Administrative intervention is limited to safety pauses/withdrawals with an audited reason."
      )
    );
    wrap.appendChild(gateNotice);

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("opp-q", "search", state.oppFilters.q, "Title, company, institution, ID");
    const typeOpts = [{ value: "", label: "All types" }].concat(
      ((state.catalog && state.catalog.opportunityTypes) || ["Job", "Internship", "Apprenticeship", "Project", "Training / Certification", "Workshop", "Mentorship"]).map((t) => ({ value: t, label: t }))
    );
    const typeSel = makeSelect("opp-type", typeOpts, state.oppFilters.type);
    const appSel = makeSelect("opp-app", [
      { value: "", label: "All institution reviews" },
      { value: "Pending", label: "Pending" },
      { value: "Approved", label: "Approved" },
      { value: "Returned", label: "Returned" },
      { value: "Rejected", label: "Rejected" }
    ], state.oppFilters.approval);
    const stSel = makeSelect("opp-st", [
      { value: "", label: "All publication states" },
      { value: "Active", label: "Active" },
      { value: "Paused", label: "Paused" },
      { value: "Withdrawn", label: "Withdrawn" },
      { value: "Closed", label: "Closed" },
      { value: "Expired", label: "Expired" }
    ], state.oppFilters.status);

    grid.appendChild(buildField("Search opportunities", qInp));
    grid.appendChild(buildField("Opportunity type", typeSel));
    grid.appendChild(buildField("Institution review", appSel));
    grid.appendChild(buildField("Publication state", stSel));
    filterPanel.appendChild(grid);

    const fBtns = el("div", "btn-row");
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.oppFilters = { q: qInp.value.trim(), type: typeSel.value, approval: appSel.value, status: stSel.value };
      renderOpportunities();
    });
    const resetBtn = el("button", "btn btn--secondary btn--sm", "Reset");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      state.oppFilters = { q: "", type: "", approval: "", status: "" };
      renderOpportunities();
    });
    fBtns.appendChild(applyBtn);
    fBtns.appendChild(resetBtn);
    filterPanel.appendChild(fBtns);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Opportunities (${opps.length})`));

    if (opps.length === 0) {
      listPanel.appendChild(buildEmptyState("No opportunities found", "Company opportunities submitted to verified institutions appear here."));
    } else {
      const tblWrap = el("div", "institute-table-wrap");
      const tbl = el("table", "institute-table institute-table--responsive");
      const thead = document.createElement("thead");
      const trH = document.createElement("tr");
      ["Opportunity & Company", "Audience & Dates", "Review & Publication", "Applications", "Actions"].forEach((h) => {
        const th = document.createElement("th");
        th.textContent = h;
        trH.appendChild(th);
      });
      thead.appendChild(trH);
      tbl.appendChild(thead);

      const tbody = document.createElement("tbody");
      opps.forEach((o) => {
        const tr = document.createElement("tr");

        const tdTitle = document.createElement("td");
        tdTitle.setAttribute("data-label", "Opportunity & Company");
        tdTitle.appendChild(el("strong", "", o.title));
        tdTitle.appendChild(el("div", "item-card__subtitle", `${o.companyName} · ${o.type}`));
        tdTitle.appendChild(el("div", "item-card__subtitle", `Institution: ${o.institutionName || "Not specified"}`));
        tr.appendChild(tdTitle);

        const formatAudience = (aud) => (Array.isArray(aud) ? aud.join(", ") : String(aud || "Not specified"));

        const tdMeta = document.createElement("td");
        tdMeta.setAttribute("data-label", "Audience & Dates");
        tdMeta.appendChild(el("div", "", `Audience: ${formatAudience(o.audience)}`));
        tdMeta.appendChild(el("div", "item-card__subtitle", `Mode: ${o.deliveryMode || "Not specified"} · Deadline: ${formatDate(o.deadline)}`));
        tr.appendChild(tdMeta);

        const tdSt = document.createElement("td");
        tdSt.setAttribute("data-label", "Review & Publication");
        const pills = el("div", "btn-row");
        pills.appendChild(statusPill(o.institutionApprovalStatus));
        pills.appendChild(statusPill(o.effectiveStatus || o.status));
        tdSt.appendChild(pills);
        tr.appendChild(tdSt);

        const tdApps = document.createElement("td");
        tdApps.setAttribute("data-label", "Applications");
        tdApps.textContent = `${o.studentApplicationCount || 0} student · ${o.facultyApplicationCount || 0} faculty`;
        tr.appendChild(tdApps);

        const tdAct = document.createElement("td");
        tdAct.setAttribute("data-label", "Actions");
        const actRow = el("div", "btn-row");

        const detBtn = el("button", "btn btn--secondary btn--sm", "Inspect");
        detBtn.type = "button";
        detBtn.addEventListener("click", async (e) => {
          const trigger = e.currentTarget;
          const detail = await apiFetch(`/api/admin/opportunities/${encodeURIComponent(o.id)}`);
          const opp = detail.opportunity;
          const dBox = el("div", "admin-confirm-box");
          const meta = el("div", "meta-grid");
          [
            ["Company", opp.companyName],
            ["Institution", opp.institutionName || "Not specified"],
            ["Type", opp.type],
            ["Audience", formatAudience(opp.audience)],
            ["Delivery Mode", opp.deliveryMode || "Not specified"],
            ["Location", opp.location || "Not specified"],
            ["Duration", opp.duration || "Not specified"],
            ["Stipend / Salary", opp.stipendOrSalary || "Not specified"],
            ["Start Date", formatDate(opp.startDate)],
            ["Deadline", formatDate(opp.deadline)],
            ["Institution Review", opp.institutionApprovalStatus],
            ["Publication Status", opp.effectiveStatus || opp.status]
          ].forEach(([k, v]) => {
            const cell = el("div");
            cell.appendChild(el("strong", "", `${k}: `));
            cell.appendChild(document.createTextNode(v ?? "Not specified"));
            meta.appendChild(cell);
          });
          dBox.appendChild(meta);

          if (opp.reviewReason) {
            const rBox = el("div", "company-section-box company-section-box--lavender");
            rBox.appendChild(el("h3", "company-section-box__title", "Institution Review Note"));
            rBox.appendChild(el("p", "company-prose", opp.reviewReason));
            dBox.appendChild(rBox);
          }

          const hBox = el("div", "company-section-box");
          hBox.appendChild(el("h3", "company-section-box__title", "Status History"));
          const hist = detail.statusHistory || [];
          if (hist.length === 0) {
            hBox.appendChild(el("p", "item-card__subtitle", "No status transitions recorded yet."));
          } else {
            const ul = el("ul", "institute-timeline");
            hist.forEach((h) => {
              const li = el("li", "institute-timeline__item");
              li.textContent = `${h.approvalStatus} / ${h.status} — ${h.actorName || h.actorRole} (${formatDateTime(h.createdAt)})${h.note ? `: ${h.note}` : ""}`;
              ul.appendChild(li);
            });
            hBox.appendChild(ul);
          }
          dBox.appendChild(hBox);
          openModal(`Opportunity Details — ${opp.title}`, dBox, trigger);
        });
        actRow.appendChild(detBtn);

        if (!["Withdrawn", "Closed"].includes(o.effectiveStatus)) {
          const intBtn = el("button", "btn btn--ghost btn--sm", "Intervene");
          intBtn.type = "button";
          intBtn.addEventListener("click", (e) => {
            openSensitiveActionModal({
              title: `Administrative Intervention — ${o.title}`,
              summaryText: "Administrative intervention pauses, withdraws, or closes an opportunity for policy or safety compliance. It cannot approve or publish unapproved listings.",
              confirmLabel: "Apply Intervention",
              requirePassword: true,
              requireReason: true,
              extraFieldsBuilder: (formEl) => {
                const actSel = makeSelect("modal-opp-act", [
                  { value: "pause", label: "Pause listing" },
                  { value: "withdraw", label: "Withdraw listing" },
                  { value: "close", label: "Close listing" }
                ], "pause");
                formEl.appendChild(buildField("Intervention action", actSel));
                return { actSel };
              },
              triggerEl: e.currentTarget,
              onSubmit: async ({ reason, confirmPassword, extraState }) => {
                const resp = await apiFetch(`/api/admin/opportunities/${encodeURIComponent(o.id)}/intervene`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: extraState.actSel.value, reason, confirmPassword })
                });
                showSuccess(resp.message || "Opportunity intervention recorded.");
                await renderOpportunities();
              }
            });
          });
          actRow.appendChild(intBtn);
        }

        tdAct.appendChild(actRow);
        tr.appendChild(tdAct);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      listPanel.appendChild(tblWrap);
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderApplicationsPlacements() {
    const params = new URLSearchParams();
    if (state.appFilters.q) params.set("q", state.appFilters.q);
    if (state.appFilters.status) params.set("status", state.appFilters.status);
    const data = await apiFetch(`/api/admin/applications-placements?${params.toString()}`);

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const tabs = el("div", "institute-tabs");
    [
      { key: "applications", label: `Student Applications (${(data.applications || []).length})` },
      { key: "internships", label: `Internships & Placements (${(data.internships || []).length})` }
    ].forEach((t) => {
      const b = el("button", "institute-tab", t.label);
      b.type = "button";
      b.setAttribute("aria-selected", String(state.appFilters.tab === t.key));
      b.addEventListener("click", () => {
        state.appFilters.tab = t.key;
        renderApplicationsPlacements();
      });
      tabs.appendChild(b);
    });
    wrap.appendChild(tabs);

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("ap-q", "search", state.appFilters.q, "Student, opportunity, company, institution");
    const stOpts = [{ value: "", label: "All statuses" }].concat(
      ((state.catalog && state.catalog.applicationStatuses) || ["Applied", "Under Review", "Shortlisted", "Interview", "Selected", "Rejected"]).map((s) => ({ value: s, label: s }))
    );
    const stSel = makeSelect("ap-st", stOpts, state.appFilters.status);
    grid.appendChild(buildField("Search records", qInp));
    if (state.appFilters.tab === "applications") {
      grid.appendChild(buildField("Recruiter status", stSel));
    }
    filterPanel.appendChild(grid);
    const fBtns = el("div", "btn-row");
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.appFilters.q = qInp.value.trim();
      state.appFilters.status = stSel.value;
      renderApplicationsPlacements();
    });
    fBtns.appendChild(applyBtn);
    filterPanel.appendChild(fBtns);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    if (state.appFilters.tab === "applications") {
      const apps = data.applications || [];
      listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Shared Student Applications (${apps.length})`));
      if (apps.length === 0) {
        listPanel.appendChild(buildEmptyState("No student applications recorded", "Shared student applications and recruiter status updates appear here."));
      } else {
        const tblWrap = el("div", "institute-table-wrap");
        const tbl = el("table", "institute-table institute-table--responsive");
        tbl.innerHTML = "<thead><tr><th>Student &amp; Department</th><th>Opportunity</th><th>Company &amp; Institution</th><th>Recruiter Status</th><th>Updated</th></tr></thead>";
        const tbody = document.createElement("tbody");
        apps.forEach((a) => {
          const tr = document.createElement("tr");
          const td1 = el("td"); td1.setAttribute("data-label", "Student & Department");
          td1.appendChild(el("strong", "", a.studentName));
          if (a.department) td1.appendChild(el("div", "item-card__subtitle", a.department));
          const td2 = el("td"); td2.setAttribute("data-label", "Opportunity");
          td2.appendChild(el("strong", "", a.opportunityTitle));
          if (a.opportunityType) td2.appendChild(el("div", "item-card__subtitle", a.opportunityType));
          const td3 = el("td"); td3.setAttribute("data-label", "Company & Institution");
          td3.textContent = `${a.companyName || "Company"} · ${a.institutionName || "Institution"}`;
          const td4 = el("td"); td4.setAttribute("data-label", "Recruiter Status");
          td4.appendChild(statusPill(a.status));
          if (a.interviewStage) td4.appendChild(el("div", "item-card__subtitle", a.interviewStage));
          const td5 = el("td"); td5.setAttribute("data-label", "Updated");
          td5.textContent = formatDateTime(a.updatedAt || a.submittedAt);
          tr.append(td1, td2, td3, td4, td5);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        tblWrap.appendChild(tbl);
        listPanel.appendChild(tblWrap);
      }
    } else {
      const interns = data.internships || [];
      listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Internship Participation & Placements (${interns.length})`));
      if (interns.length === 0) {
        listPanel.appendChild(buildEmptyState("No internship records yet", "Confirmed student internships and completion milestones appear here."));
      } else {
        const tblWrap = el("div", "institute-table-wrap");
        const tbl = el("table", "institute-table institute-table--responsive");
        tbl.innerHTML = "<thead><tr><th>Internship &amp; Student</th><th>Company &amp; Institution</th><th>Dates &amp; Mentor</th><th>Progress</th></tr></thead>";
        const tbody = document.createElement("tbody");
        interns.forEach((it) => {
          const tr = document.createElement("tr");
          const td1 = el("td"); td1.setAttribute("data-label", "Internship & Student");
          td1.appendChild(el("strong", "", it.title));
          td1.appendChild(el("div", "item-card__subtitle", `${it.studentName}${it.department ? ` · ${it.department}` : ""}`));
          const td2 = el("td"); td2.setAttribute("data-label", "Company & Institution");
          td2.textContent = `${it.companyName || "Company"} · ${it.institutionName || "Institution"}`;
          const td3 = el("td"); td3.setAttribute("data-label", "Dates & Mentor");
          td3.appendChild(el("div", "", `${formatDate(it.startDate)} – ${formatDate(it.endDate)}`));
          if (it.mentorName) td3.appendChild(el("div", "item-card__subtitle", `Mentor: ${it.mentorName}${it.mentorTitle ? ` (${it.mentorTitle})` : ""}`));
          const td4 = el("td"); td4.setAttribute("data-label", "Progress");
          td4.appendChild(statusPill(it.progressStatus));
          tr.append(td1, td2, td3, td4);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        tblWrap.appendChild(tbl);
        listPanel.appendChild(tblWrap);
      }
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderTrainings() {
    const params = new URLSearchParams();
    if (state.trainingFilters.q) params.set("q", state.trainingFilters.q);
    const data = await apiFetch(`/api/admin/applications-placements?${params.toString()}`);
    const trainings = data.trainings || [];

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("trn-q", "search", state.trainingFilters.q, "Training title, company, institution, category");
    grid.appendChild(buildField("Search training programs", qInp));
    filterPanel.appendChild(grid);
    const applyBtn = el("button", "btn btn--primary btn--sm", "Search");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.trainingFilters.q = qInp.value.trim();
      renderTrainings();
    });
    filterPanel.appendChild(applyBtn);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Training Programs & Capacity (${trainings.length})`));

    if (trainings.length === 0) {
      listPanel.appendChild(buildEmptyState("No training programs recorded", "Company training programs and registration capacities appear here."));
    } else {
      const tblWrap = el("div", "institute-table-wrap");
      const tbl = el("table", "institute-table institute-table--responsive");
      tbl.innerHTML = "<thead><tr><th>Program &amp; Company</th><th>Fee &amp; Currency</th><th>Capacity &amp; Registrations</th><th>Status</th></tr></thead>";
      const tbody = document.createElement("tbody");
      trainings.forEach((t) => {
        const tr = document.createElement("tr");
        const td1 = el("td"); td1.setAttribute("data-label", "Program & Company");
        td1.appendChild(el("strong", "", t.title));
        td1.appendChild(el("div", "item-card__subtitle", `${t.companyName} · ${t.programType} · ${t.deliveryMode}`));
        td1.appendChild(el("div", "item-card__subtitle", `Institution: ${t.institutionName || "Not specified"}`));

        const td2 = el("td"); td2.setAttribute("data-label", "Fee & Currency");
        const feeText = t.isPaid ? `${t.currency || "INR"} ${Number(t.price || 0).toLocaleString()}` : "Free";
        const badge = el("span", `price-badge${t.isPaid ? " price-badge--paid" : ""}`, feeText);
        td2.appendChild(badge);

        const td3 = el("td"); td3.setAttribute("data-label", "Capacity & Registrations");
        const capLabel = t.capacity !== null && t.capacity !== undefined ? `${t.registeredCount} / ${t.capacity} seats` : `${t.registeredCount} registered (No seat cap set)`;
        td3.appendChild(el("div", "", capLabel));
        td3.appendChild(el("div", "item-card__subtitle", `Completed: ${t.completedCount || 0}`));

        const td4 = el("td"); td4.setAttribute("data-label", "Status");
        const pills = el("div", "btn-row");
        pills.appendChild(statusPill(t.institutionApprovalStatus));
        pills.appendChild(statusPill(t.programStatus));
        td4.appendChild(pills);

        tr.append(td1, td2, td3, td4);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      listPanel.appendChild(tblWrap);
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderEventsCollaborations() {
    const params = new URLSearchParams();
    if (state.eventFilters.q) params.set("q", state.eventFilters.q);
    if (state.eventFilters.status) params.set("status", state.eventFilters.status);
    const data = await apiFetch(`/api/admin/events-collaborations?${params.toString()}`);

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const roNotice = el("div", "notice-banner notice-banner--mint");
    roNotice.appendChild(createIconSvg("info", 18));
    roNotice.appendChild(
      el(
        "span",
        "",
        "Read-only oversight: Platform Admin monitoring displays shared event requests, company responses, assigned representative professional details, and faculty–company collaborations without overwriting participant decisions or exposing private institutional notes."
      )
    );
    wrap.appendChild(roNotice);

    const tabs = el("div", "institute-tabs");
    [
      { key: "events", label: `Event Requests (${(data.events || []).length})` },
      { key: "collaborations", label: `Faculty Collaborations (${(data.collaborations || []).length})` }
    ].forEach((t) => {
      const b = el("button", "institute-tab", t.label);
      b.type = "button";
      b.setAttribute("aria-selected", String(state.eventFilters.tab === t.key));
      b.addEventListener("click", () => {
        state.eventFilters.tab = t.key;
        renderEventsCollaborations();
      });
      tabs.appendChild(b);
    });
    wrap.appendChild(tabs);

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("ev-q", "search", state.eventFilters.q, "Title, company, institution, faculty");
    const stSel = makeSelect("ev-st", [
      { value: "", label: "All statuses" },
      { value: "Pending", label: "Pending" },
      { value: "Accepted", label: "Accepted" },
      { value: "Clarification Requested", label: "Clarification Requested" },
      { value: "Rejected", label: "Rejected" },
      { value: "Active", label: "Active" },
      { value: "Completed", label: "Completed" }
    ], state.eventFilters.status);
    grid.appendChild(buildField("Search", qInp));
    grid.appendChild(buildField("Status", stSel));
    filterPanel.appendChild(grid);
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.eventFilters.q = qInp.value.trim();
      state.eventFilters.status = stSel.value;
      renderEventsCollaborations();
    });
    filterPanel.appendChild(applyBtn);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    if (state.eventFilters.tab === "events") {
      const events = data.events || [];
      listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Institution–Company Event Requests (${events.length})`));
      if (events.length === 0) {
        listPanel.appendChild(buildEmptyState("No event requests recorded", "Guest lectures, workshops, seminars, and training event requests appear here."));
      } else {
        const cards = el("div", "grid-cards grid-cards--2");
        events.forEach((ev) => {
          const card = el("article", "item-card");
          const top = el("div", "item-card__top");
          const left = el("div");
          left.appendChild(el("h3", "item-card__title", `${ev.title} (${ev.eventType})`));
          left.appendChild(el("p", "item-card__subtitle", `${ev.institutionName} → ${ev.companyName}`));
          top.appendChild(left);
          top.appendChild(statusPill(ev.requestStatus));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          meta.appendChild(el("div", "", `Date: ${formatDate(ev.eventDate)} (${ev.startTime}${ev.endTime ? `–${ev.endTime}` : ""} ${ev.timezone})`));
          meta.appendChild(el("div", "", `Mode: ${ev.deliveryMode}`));
          if (ev.intendedAudience) meta.appendChild(el("div", "", `Audience: ${ev.intendedAudience}`));
          card.appendChild(meta);

          if (ev.companyResponseNote) {
            const respBox = el("div", "company-section-box");
            respBox.appendChild(el("strong", "", "Company Response"));
            respBox.appendChild(el("p", "company-prose", ev.companyResponseNote));
            card.appendChild(respBox);
          }

          if (ev.representativeInfo) {
            const repBox = el("div", "institute-rep-card");
            repBox.appendChild(el("strong", "", `Assigned Representative: ${ev.representativeInfo.name} (${ev.representativeInfo.title})`));
            if (ev.representativeInfo.expertise) repBox.appendChild(el("div", "", `Expertise: ${ev.representativeInfo.expertise}`));
            if (ev.representativeInfo.experience) repBox.appendChild(el("div", "", `Experience: ${ev.representativeInfo.experience}`));
            if (ev.representativeInfo.biography) repBox.appendChild(el("div", "", ev.representativeInfo.biography));
            card.appendChild(repBox);
          }

          cards.appendChild(card);
        });
        listPanel.appendChild(cards);
      }
    } else {
      const collabs = data.collaborations || [];
      listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Faculty–Company Collaborations (${collabs.length})`));
      if (collabs.length === 0) {
        listPanel.appendChild(buildEmptyState("No collaboration requests recorded", "Faculty FDP, research, consultancy, mentorship, and live project requests appear here."));
      } else {
        const cards = el("div", "grid-cards grid-cards--2");
        collabs.forEach((c) => {
          const card = el("article", "item-card");
          const top = el("div", "item-card__top");
          const left = el("div");
          left.appendChild(el("h3", "item-card__title", `${c.title} (${c.collaborationType})`));
          left.appendChild(el("p", "item-card__subtitle", `${c.facultyName} (${c.institutionName}) ↔ ${c.companyName} · Initiated by ${c.initiatedByRole}`));
          top.appendChild(left);
          top.appendChild(statusPill(c.status));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          if (c.department) meta.appendChild(el("div", "", `Department: ${c.department}`));
          meta.appendChild(el("div", "", `Proposed dates: ${formatDate(c.proposedStartDate)} – ${formatDate(c.proposedEndDate)}`));
          card.appendChild(meta);

          if (Array.isArray(c.statusHistory) && c.statusHistory.length > 0) {
            const ul = el("ul", "institute-timeline");
            c.statusHistory.slice(-4).forEach((h) => {
              const li = el("li", "institute-timeline__item");
              li.textContent = `${h.status} (${h.actorRole}) on ${formatDateTime(h.createdAt)}${h.note ? ` — ${h.note}` : ""}`;
              ul.appendChild(li);
            });
            card.appendChild(ul);
          }
          cards.appendChild(card);
        });
        listPanel.appendChild(cards);
      }
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderDocuments() {
    const params = new URLSearchParams();
    if (state.docFilters.q) params.set("q", state.docFilters.q);
    if (state.docFilters.status) params.set("status", state.docFilters.status);
    const data = await apiFetch(`/api/admin/documents?${params.toString()}`);
    const records = data.records || [];

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const policyBanner = el("div", "notice-banner notice-banner--lavender");
    policyBanner.appendChild(createIconSvg("shield", 18));
    policyBanner.appendChild(el("span", "", data.policyNotice || "Document access follows least-privilege permissions."));
    wrap.appendChild(policyBanner);

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid");
    const qInp = makeInput("doc-q", "search", state.docFilters.q, "Title, document type, owner, institution");
    const stSel = makeSelect("doc-st", [
      { value: "", label: "All verification states" },
      { value: "Uploaded", label: "Uploaded" },
      { value: "Verification Pending", label: "Verification Pending" },
      { value: "Verified", label: "Verified" },
      { value: "Action Required", label: "Action Required" }
    ], state.docFilters.status);
    grid.appendChild(buildField("Search document governance metadata", qInp));
    grid.appendChild(buildField("Verification state", stSel));
    filterPanel.appendChild(grid);
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply filters");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.docFilters = { q: qInp.value.trim(), status: stSel.value };
      renderDocuments();
    });
    filterPanel.appendChild(applyBtn);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Governed Document & Certificate Records (${records.length})`));

    if (records.length === 0) {
      listPanel.appendChild(buildEmptyState("No document metadata records found", "Student verification documents and skill certificate metadata appear here according to permission scope."));
    } else {
      const tblWrap = el("div", "institute-table-wrap");
      const tbl = el("table", "institute-table institute-table--responsive");
      tbl.innerHTML = "<thead><tr><th>Record &amp; Type</th><th>Owner &amp; Institution</th><th>Verification State</th></tr></thead>";
      const tbody = document.createElement("tbody");
      records.forEach((r) => {
        const tr = document.createElement("tr");
        const td1 = el("td"); td1.setAttribute("data-label", "Record & Type");
        td1.appendChild(el("strong", "", r.title));
        td1.appendChild(el("div", "item-card__subtitle", `${r.recordKind} · ${r.documentType} · ${r.relatedRecord}`));
        const td2 = el("td"); td2.setAttribute("data-label", "Owner & Institution");
        td2.textContent = `${r.ownerLabel} · ${r.institutionName || "Not available"}`;
        const td3 = el("td"); td3.setAttribute("data-label", "Verification State");
        td3.appendChild(statusPill(r.verificationState));
        tr.append(td1, td2, td3);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      listPanel.appendChild(tblWrap);
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderAuditLog() {
    const params = new URLSearchParams();
    Object.entries(state.auditFilters).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });
    const data = await apiFetch(`/api/admin/audit-logs?${params.toString()}`);
    const logs = data.auditLogs || [];

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const immNotice = el("div", "notice-banner notice-banner--mint");
    immNotice.appendChild(createIconSvg("shield", 18));
    immNotice.appendChild(el("span", "", "Audit log entries are append-only and protected in the backend data layer. Entries cannot be edited or deleted through administrative controls."));
    wrap.appendChild(immNotice);

    const filterPanel = el("section", "panel");
    const grid = el("div", "admin-filter-grid--5");
    const actorInp = makeInput("aud-actor", "text", state.auditFilters.actor, "Actor name, role, or ID");
    const actionInp = makeInput("aud-action", "text", state.auditFilters.action, "e.g. user.restrict, institute.verified");
    const targetInp = makeInput("aud-target", "text", state.auditFilters.targetUser, "Affected user or record ID");
    const orgInp = makeInput("aud-org", "text", state.auditFilters.org, "Institution or company");
    const periodSel = makeSelect("aud-period", [
      { value: "all", label: "All time" },
      { value: "7d", label: "Last 7 days" },
      { value: "30d", label: "Last 30 days" },
      { value: "90d", label: "Last 90 days" }
    ], state.auditFilters.period);

    grid.appendChild(buildField("Actor", actorInp));
    grid.appendChild(buildField("Action type", actionInp));
    grid.appendChild(buildField("Affected record", targetInp));
    grid.appendChild(buildField("Organization", orgInp));
    grid.appendChild(buildField("Time period", periodSel));
    filterPanel.appendChild(grid);

    const btnRow = el("div", "btn-row");
    const applyBtn = el("button", "btn btn--primary btn--sm", "Filter audit log");
    applyBtn.type = "button";
    applyBtn.addEventListener("click", () => {
      state.auditFilters = {
        ...state.auditFilters,
        actor: actorInp.value.trim(),
        action: actionInp.value.trim(),
        targetUser: targetInp.value.trim(),
        org: orgInp.value.trim(),
        period: periodSel.value
      };
      renderAuditLog();
    });
    const resetBtn = el("button", "btn btn--secondary btn--sm", "Reset");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      state.auditFilters = { actor: "", action: "", targetUser: "", org: "", period: "all", fromDate: "", toDate: "" };
      renderAuditLog();
    });
    btnRow.appendChild(applyBtn);
    btnRow.appendChild(resetBtn);
    filterPanel.appendChild(btnRow);
    wrap.appendChild(filterPanel);

    const listPanel = el("section", "panel");
    listPanel.appendChild(el("div", "panel__header")).appendChild(el("h2", "panel__title", `Audit Entries (${logs.length})`));

    if (logs.length === 0) {
      listPanel.appendChild(buildEmptyState("No audit entries match your filters", "Privileged actions and security events appear here chronologically."));
    } else {
      const tblWrap = el("div", "institute-table-wrap");
      const tbl = el("table", "institute-table institute-table--responsive");
      tbl.innerHTML = "<thead><tr><th>Timestamp</th><th>Actor</th><th>Action &amp; Result</th><th>Affected Record</th><th>Reason</th></tr></thead>";
      const tbody = document.createElement("tbody");
      logs.forEach((l) => {
        const tr = document.createElement("tr");
        const td1 = el("td"); td1.setAttribute("data-label", "Timestamp");
        td1.textContent = formatDateTime(l.createdAt);
        const td2 = el("td"); td2.setAttribute("data-label", "Actor");
        td2.appendChild(el("strong", "", l.actorName || l.actorRole || "System"));
        td2.appendChild(el("div", "item-card__subtitle", `${l.actorRole || "system"}${l.ipAddress ? ` · ${l.ipAddress}` : ""}`));
        const td3 = el("td"); td3.setAttribute("data-label", "Action & Result");
        td3.appendChild(el("span", "admin-code-tag", l.action));
        const resWrap = el("div");
        resWrap.style.marginTop = "0.25rem";
        resWrap.appendChild(statusPill(l.result || "success"));
        td3.appendChild(resWrap);
        const td4 = el("td"); td4.setAttribute("data-label", "Affected Record");
        td4.textContent = `${l.targetType || "record"}: ${l.targetLabel || l.targetId || "Not specified"}`;
        const td5 = el("td"); td5.setAttribute("data-label", "Reason");
        td5.textContent = l.reason || "Not provided";
        tr.append(td1, td2, td3, td4, td5);
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      listPanel.appendChild(tblWrap);
    }

    wrap.appendChild(listPanel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  function renderReportMetricCard(label, value, tone = "") {
    const card = el("div", `admin-report-stat${tone ? ` admin-report-stat--${tone}` : ""}`);
    card.appendChild(el("div", "admin-report-stat__label", label));
    card.appendChild(el("div", "admin-report-stat__value", String(value)));
    return card;
  }

  function renderGeneratedRoleReport(container, report) {
    container.innerHTML = "";
    const panel = el("section", "panel admin-generated-report");

    const head = el("div", "admin-report-header");
    const headLeft = el("div");
    headLeft.appendChild(el("h2", "panel__title", `${report.roleLabel} Report`));
    const f = report.filters || {};
    const scopeParts = [`Period: ${f.periodLabel || "All recorded time"}`, `Status: ${f.status || "All statuses"}`];
    if (f.institutionLabel) scopeParts.push(`Institution: ${f.institutionLabel}`);
    if (f.companyLabel) scopeParts.push(`Company: ${f.companyLabel}`);
    scopeParts.push(`Generated: ${formatDateTime(report.generatedAt)}`);
    headLeft.appendChild(el("p", "item-card__subtitle", scopeParts.join(" · ")));
    head.appendChild(headLeft);

    const roleTag = el("span", "status-pill status-pill--verified", `Role: ${report.roleLabel}`);
    head.appendChild(roleTag);
    panel.appendChild(head);

    const privacyNote = el("div", "admin-security-note");
    privacyNote.style.marginTop = "var(--space-3)";
    privacyNote.textContent =
      "Aggregate report computed directly from live MySQL records. Private documents, phone numbers, academic scores, and unrelated role records are excluded.";
    panel.appendChild(privacyNote);

    const s = report.summary || {};
    const statsGrid = el("div", "admin-report-kpis");
    statsGrid.appendChild(renderReportMetricCard("Total Registered Accounts", s.totalRegistered ?? 0));
    statsGrid.appendChild(renderReportMetricCard("Active Accounts", s.active ?? 0, "mint"));
    statsGrid.appendChild(renderReportMetricCard("Verified Accounts", s.verified ?? 0, "mint"));
    statsGrid.appendChild(renderReportMetricCard("Pending Verification", s.pendingVerification ?? 0, "lavender"));
    statsGrid.appendChild(renderReportMetricCard("Needs Correction", s.needsCorrection ?? 0));
    statsGrid.appendChild(renderReportMetricCard("Rejected Accounts", s.rejected ?? 0));
    if (s.deactivated !== null && s.deactivated !== undefined) {
      statsGrid.appendChild(renderReportMetricCard("Deactivated Accounts", s.deactivated));
      statsGrid.appendChild(renderReportMetricCard("Restricted Accounts", s.restricted ?? 0));
      statsGrid.appendChild(renderReportMetricCard("Inactive / Restricted Total", s.inactiveOrRestricted ?? 0));
    } else {
      statsGrid.appendChild(renderReportMetricCard("Inactive / Restricted (is_active = 0)", s.inactiveOrRestricted ?? 0));
      statsGrid.appendChild(renderReportMetricCard("Deactivated vs. Restricted", "Not stored separately"));
    }
    panel.appendChild(statsGrid);

    if ((report.missingFields || []).length > 0) {
      const mBox = el("div", "admin-formula-note");
      mBox.style.marginTop = "var(--space-4)";
      mBox.appendChild(el("strong", "", "Database field availability notes"));
      const ul = el("ul", "admin-note-list");
      report.missingFields.forEach((msg) => {
        ul.appendChild(el("li", "", msg));
      });
      mBox.appendChild(ul);
      panel.appendChild(mBox);
    }

    if ((s.totalRegistered ?? 0) === 0) {
      const emptyWrap = el("div");
      emptyWrap.style.marginTop = "var(--space-4)";
      emptyWrap.appendChild(
        buildEmptyState(
          `No ${report.roleLabel.toLowerCase()} records match these filters`,
          "Adjust the date range, status, or organization filter and select Generate Report again."
        )
      );
      panel.appendChild(emptyWrap);
      container.appendChild(panel);
      return;
    }

    // Registration & Status-change Dates / Trends
    const d = report.dates || {};
    const trendGrid = el("div", "admin-report-grid");
    trendGrid.style.marginTop = "var(--space-4)";

    const regCard = el("div", "company-section-box");
    regCard.appendChild(el("h3", "company-section-box__title", "Registration Dates & Trend"));
    const regMeta = el("div", "meta-grid");
    [
      ["Earliest registration", d.earliestRegistrationAt ? formatDateTime(d.earliestRegistrationAt) : "Not available"],
      ["Latest registration", d.latestRegistrationAt ? formatDateTime(d.latestRegistrationAt) : "Not available"],
      ["Latest review timestamp", d.latestReviewedAt ? formatDateTime(d.latestReviewedAt) : "Not recorded yet"]
    ].forEach(([k, v]) => {
      const cell = el("div");
      cell.appendChild(el("strong", "", `${k}: `));
      cell.appendChild(document.createTextNode(v));
      regMeta.appendChild(cell);
    });
    regCard.appendChild(regMeta);

    const regTrend = d.registrationTrend || [];
    if (regTrend.length > 0) {
      const tw = el("div", "institute-table-wrap");
      tw.style.marginTop = "var(--space-3)";
      const tbl = el("table", "institute-table");
      tbl.innerHTML = "<thead><tr><th>Registration Date</th><th>Accounts Registered</th></tr></thead>";
      const tb = document.createElement("tbody");
      regTrend.forEach((pt) => {
        const tr = document.createElement("tr");
        tr.appendChild(el("td", "", formatDate(pt.date)));
        tr.appendChild(el("td", "", String(pt.count)));
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      tw.appendChild(tbl);
      regCard.appendChild(tw);
    }
    trendGrid.appendChild(regCard);

    const chCard = el("div", "company-section-box");
    chCard.appendChild(el("h3", "company-section-box__title", "Status-Change Dates & History"));
    const changes = d.statusChanges || [];
    if (changes.length === 0) {
      chCard.appendChild(
        el("p", "item-card__subtitle", "No verification or account access status changes are recorded for these accounts in the selected period.")
      );
    } else {
      const tw = el("div", "institute-table-wrap");
      tw.style.marginTop = "var(--space-2)";
      const tbl = el("table", "institute-table institute-table--responsive");
      tbl.innerHTML = "<thead><tr><th>Date &amp; Time</th><th>Record</th><th>Status / Action</th><th>Source</th></tr></thead>";
      const tb = document.createElement("tbody");
      changes.forEach((ch) => {
        const tr = document.createElement("tr");
        const td1 = el("td", "", formatDateTime(ch.changedAt)); td1.setAttribute("data-label", "Date & Time");
        const td2 = el("td", "", ch.targetName); td2.setAttribute("data-label", "Record");
        const td3 = el("td"); td3.setAttribute("data-label", "Status / Action");
        td3.appendChild(statusPill(ch.statusLabel));
        const td4 = el("td", "", `${ch.source} (${ch.actorRole})`); td4.setAttribute("data-label", "Source");
        tr.append(td1, td2, td3, td4);
        tb.appendChild(tr);
      });
      tbl.appendChild(tb);
      tw.appendChild(tbl);
      chCard.appendChild(tw);
    }
    trendGrid.appendChild(chCard);
    panel.appendChild(trendGrid);

    // Privacy-safe administrative summary table
    const recBox = el("div", "company-section-box");
    recBox.style.marginTop = "var(--space-4)";
    recBox.appendChild(el("h3", "company-section-box__title", `${report.roleLabel} Administrative Summary (${report.records.length})`));
    const recWrap = el("div", "institute-table-wrap");
    const recTbl = el("table", "institute-table institute-table--responsive");
    const col2Header = report.role === "institution"
      ? "City"
      : report.role === "company"
        ? "Industry & Location"
        : "Affiliated Institution";
    recTbl.innerHTML = `<thead><tr><th>Account</th><th>${col2Header}</th><th>Verification</th><th>Account State</th><th>Registered</th><th>Last Reviewed</th></tr></thead>`;
    const recBody = document.createElement("tbody");
    report.records.forEach((rec) => {
      const tr = document.createElement("tr");
      const td1 = el("td"); td1.setAttribute("data-label", "Account");
      td1.appendChild(el("strong", "", rec.displayName));
      if (rec.detail) td1.appendChild(el("div", "item-card__subtitle", rec.detail));
      const td2 = el("td", "", rec.affiliation || "Not specified"); td2.setAttribute("data-label", col2Header);
      const td3 = el("td"); td3.setAttribute("data-label", "Verification");
      td3.appendChild(statusPill(rec.verificationStatus));
      const td4 = el("td"); td4.setAttribute("data-label", "Account State");
      td4.appendChild(statusPill(rec.accountState));
      const td5 = el("td", "", formatDateTime(rec.registeredAt)); td5.setAttribute("data-label", "Registered");
      const td6 = el("td", "", rec.lastReviewedAt ? formatDateTime(rec.lastReviewedAt) : "Not recorded"); td6.setAttribute("data-label", "Last Reviewed");
      tr.append(td1, td2, td3, td4, td5, td6);
      recBody.appendChild(tr);
    });
    recTbl.appendChild(recBody);
    recWrap.appendChild(recTbl);
    recBox.appendChild(recWrap);
    panel.appendChild(recBox);

    container.appendChild(panel);
  }

  async function renderReports() {
    const rs = state.reportState;
    if (rs.filterOptions.institutions.length === 0 && rs.filterOptions.companies.length === 0) {
      const meta = await apiFetch("/api/admin/reports");
      if (meta && meta.filterOptions) {
        rs.filterOptions = meta.filterOptions;
      }
    }

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const instOptions = [{ value: "", label: "All institutions" }].concat(
      (rs.filterOptions.institutions || []).map((i) => ({ value: i.id, label: i.name }))
    );
    const compOptions = [{ value: "", label: "All companies" }].concat(
      (rs.filterOptions.companies || []).map((c) => ({ value: c.id, label: c.name }))
    );

    const userStatusOpts = [
      { value: "", label: "All statuses" },
      { value: "Active", label: "Active" },
      { value: "Verified", label: "Verified" },
      { value: "Pending verification", label: "Pending verification" },
      { value: "Needs correction", label: "Needs correction" },
      { value: "Rejected", label: "Rejected" },
      { value: "Deactivated", label: "Deactivated" },
      { value: "Restricted", label: "Restricted" },
      { value: "Restricted / Inactive", label: "Restricted / Inactive" }
    ];
    const orgStatusOpts = [
      { value: "", label: "All statuses" },
      { value: "Active", label: "Active" },
      { value: "Verified", label: "Verified" },
      { value: "Pending verification", label: "Pending verification" },
      { value: "Needs correction", label: "Needs correction" },
      { value: "Rejected", label: "Rejected" },
      { value: "Restricted / Inactive", label: "Restricted / Inactive" }
    ];

    const roleConfigs = [
      {
        role: "student",
        title: "Students",
        subtitle: "Registered student accounts, verification states, account access states, and registration trends.",
        statusOptions: userStatusOpts,
        orgFilterType: "institution"
      },
      {
        role: "faculty",
        title: "Faculty",
        subtitle: "Registered faculty accounts, institutional verification states, access states, and trends.",
        statusOptions: userStatusOpts,
        orgFilterType: "institution"
      },
      {
        role: "institution",
        title: "Institutions",
        subtitle: "Registered academic institution profiles, verification outcomes, active/inactive states, and review dates.",
        statusOptions: orgStatusOpts,
        orgFilterType: "institution"
      },
      {
        role: "company",
        title: "Companies",
        subtitle: "Registered industry company profiles, verification outcomes, active/inactive states, and review dates.",
        statusOptions: orgStatusOpts,
        orgFilterType: "company"
      }
    ];

    const cardsGrid = el("div", "admin-report-grid");
    const outputContainer = el("div");
    outputContainer.id = "admin-role-report-output";

    function renderOutputArea() {
      if (rs.loadingRole) {
        outputContainer.innerHTML = "";
        const loadPanel = el("section", "panel");
        const cfg = roleConfigs.find((c) => c.role === rs.loadingRole);
        loadPanel.appendChild(el("h2", "panel__title", `Generating ${cfg ? cfg.title : "Role"} Report...`));
        loadPanel.appendChild(el("p", "item-card__subtitle", "Fetching filtered counts, status history, and date trends from MySQL."));
        outputContainer.appendChild(loadPanel);
        return;
      }
      if (rs.reportError) {
        outputContainer.innerHTML = "";
        const errPanel = el("section", "panel");
        errPanel.appendChild(buildEmptyState("Unable to generate report", rs.reportError));
        outputContainer.appendChild(errPanel);
        return;
      }
      if (rs.activeReport) {
        renderGeneratedRoleReport(outputContainer, rs.activeReport);
        return;
      }
      outputContainer.innerHTML = "";
      const promptPanel = el("section", "panel");
      promptPanel.appendChild(
        buildEmptyState(
          "Select a role and generate a report",
          "Choose optional role-relevant filters in Students, Faculty, Institutions, or Companies above and click Generate Report."
        )
      );
      outputContainer.appendChild(promptPanel);
    }

    roleConfigs.forEach((cfg) => {
      const fState = rs.byRole[cfg.role];
      const isActiveCard = rs.selectedRole === cfg.role;
      const card = el("section", `panel admin-role-report-card${isActiveCard ? " admin-role-report-card--active" : ""}`);

      const head = el("div", "admin-role-report-card__head");
      head.appendChild(el("h2", "panel__title", cfg.title));
      head.appendChild(el("p", "item-card__subtitle", cfg.subtitle));
      card.appendChild(head);

      const fGrid = el("div", "admin-role-filter-grid");
      const fromInp = makeInput(`rep-${cfg.role}-from`, "date", fState.fromDate, "");
      const toInp = makeInput(`rep-${cfg.role}-to`, "date", fState.toDate, "");
      const statusSel = makeSelect(`rep-${cfg.role}-status`, cfg.statusOptions, fState.status);

      fGrid.appendChild(buildField("From date", fromInp));
      fGrid.appendChild(buildField("To date", toInp));
      fGrid.appendChild(buildField("Status", statusSel));

      let entitySel = null;
      if (cfg.orgFilterType === "institution") {
        entitySel = makeSelect(`rep-${cfg.role}-inst`, instOptions, fState.institutionId || "");
        fGrid.appendChild(buildField("Institution", entitySel));
      } else if (cfg.orgFilterType === "company") {
        entitySel = makeSelect(`rep-${cfg.role}-cmp`, compOptions, fState.companyId || "");
        fGrid.appendChild(buildField("Company", entitySel));
      }
      card.appendChild(fGrid);

      const btnRow = el("div", "btn-row");
      const genBtn = el("button", "btn btn--primary btn--sm", rs.loadingRole === cfg.role ? "Generating..." : "Generate Report");
      genBtn.type = "button";
      genBtn.disabled = rs.loadingRole !== "";
      genBtn.addEventListener("click", async () => {
        clearAlerts();
        fState.fromDate = fromInp.value.trim();
        fState.toDate = toInp.value.trim();
        fState.status = statusSel.value;
        if (cfg.orgFilterType === "institution" && entitySel) {
          fState.institutionId = entitySel.value;
        } else if (cfg.orgFilterType === "company" && entitySel) {
          fState.companyId = entitySel.value;
        }

        if ((fromInp.validity && fromInp.validity.badInput) || (toInp.validity && toInp.validity.badInput)) {
          rs.reportError = "Enter a valid complete date with a 4-digit year (YYYY-MM-DD).";
          rs.selectedRole = cfg.role;
          renderOutputArea();
          showError(rs.reportError);
          return;
        }
        const dateYearInvalid = (val) => {
          if (!val) return false;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return true;
          const y = Number(val.slice(0, 4));
          return y < 1900 || y > 9999;
        };
        if (dateYearInvalid(fState.fromDate) || dateYearInvalid(fState.toDate)) {
          rs.reportError = "Date year must be a valid 4-digit year between 1900 and 9999.";
          rs.selectedRole = cfg.role;
          renderOutputArea();
          showError(rs.reportError);
          return;
        }
        if (fState.fromDate && fState.toDate && fState.fromDate > fState.toDate) {
          rs.reportError = "Start date cannot be later than end date.";
          rs.selectedRole = cfg.role;
          renderOutputArea();
          showError(rs.reportError);
          return;
        }

        rs.selectedRole = cfg.role;
        rs.loadingRole = cfg.role;
        rs.reportError = "";
        renderOutputArea();

        try {
          const params = new URLSearchParams();
          params.set("role", cfg.role);
          if (fState.fromDate) params.set("fromDate", fState.fromDate);
          if (fState.toDate) params.set("toDate", fState.toDate);
          if (fState.status) params.set("status", fState.status);
          if (cfg.orgFilterType === "institution" && fState.institutionId) {
            params.set("institutionId", fState.institutionId);
          }
          if (cfg.orgFilterType === "company" && fState.companyId) {
            params.set("companyId", fState.companyId);
          }
          const resp = await apiFetch(`/api/admin/reports?${params.toString()}`);
          if (resp && resp.filterOptions) {
            rs.filterOptions = resp.filterOptions;
          }
          rs.activeReport = resp.report || null;
          rs.loadingRole = "";
          await renderReports();
          const outEl = document.getElementById("admin-role-report-output");
          if (outEl) outEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch (err) {
          rs.loadingRole = "";
          rs.activeReport = null;
          rs.reportError = err.message || "Unable to generate role report.";
          renderOutputArea();
          showError(rs.reportError);
        }
      });

      const resetBtn = el("button", "btn btn--secondary btn--sm", "Reset");
      resetBtn.type = "button";
      resetBtn.addEventListener("click", () => {
        clearAlerts();
        fState.fromDate = "";
        fState.toDate = "";
        fState.status = "";
        if (cfg.orgFilterType === "institution") fState.institutionId = "";
        if (cfg.orgFilterType === "company") fState.companyId = "";
        fromInp.value = "";
        toInp.value = "";
        statusSel.value = "";
        if (entitySel) entitySel.value = "";
        if (rs.selectedRole === cfg.role) {
          rs.selectedRole = "";
          rs.activeReport = null;
          rs.reportError = "";
          renderOutputArea();
        }
      });

      btnRow.appendChild(genBtn);
      btnRow.appendChild(resetBtn);
      card.appendChild(btnRow);
      cardsGrid.appendChild(card);
    });

    wrap.appendChild(cardsGrid);
    renderOutputArea();
    wrap.appendChild(outputContainer);

    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function renderNotifications() {
    const data = await apiFetch("/api/admin/notifications");
    const items = data.notifications || [];
    state.unreadCount = data.unreadCount || 0;
    renderChrome();

    const wrap = el("div", "portal-shell");
    wrap.style.maxWidth = "100%";

    const panel = el("section", "panel");
    const hdr = el("div", "panel__header");
    hdr.appendChild(el("h2", "panel__title", `System & Security Alerts (${items.length})`));
    const markAllBtn = el("button", "btn btn--secondary btn--sm", "Mark all read");
    markAllBtn.type = "button";
    markAllBtn.addEventListener("click", async () => {
      await apiFetch("/api/admin/notifications/read-all", { method: "POST" });
      await renderNotifications();
    });
    hdr.appendChild(markAllBtn);
    panel.appendChild(hdr);

    if (items.length === 0) {
      panel.appendChild(buildEmptyState("No security or operational alerts", "Real system notifications and failed privileged sign-in alerts appear here."));
    } else {
      const list = el("div", "queue-list");
      items.forEach((n) => {
        const card = el("article", `item-card${!n.isRead ? " notification-item--unread" : ""}`);
        const top = el("div", "item-card__top");
        const left = el("div");
        left.appendChild(el("h3", "item-card__title", n.title));
        left.appendChild(el("p", "item-card__subtitle", `${n.message} · ${formatDateTime(n.createdAt)}`));
        top.appendChild(left);
        top.appendChild(statusPill(n.isRead ? "Verified" : "Pending verification"));
        card.appendChild(top);

        const row = el("div", "btn-row");
        if (n.targetView && PAGE_META[n.targetView]) {
          const goBtn = el("button", "btn btn--primary btn--sm", "Open related section");
          goBtn.type = "button";
          goBtn.addEventListener("click", () => navigateTo(n.targetView));
          row.appendChild(goBtn);
        }
        if (!n.isRead && n.source === "system") {
          const readBtn = el("button", "btn btn--secondary btn--sm", "Mark read");
          readBtn.type = "button";
          readBtn.addEventListener("click", async () => {
            await apiFetch(`/api/admin/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
            await renderNotifications();
          });
          row.appendChild(readBtn);
        }
        if (row.children.length > 0) card.appendChild(row);
        list.appendChild(card);
      });
      panel.appendChild(list);
    }

    wrap.appendChild(panel);
    viewRoot.innerHTML = "";
    viewRoot.appendChild(wrap);
  }

  async function loadCurrentView() {
    clearAlerts();
    parseRoute();
    renderNav();
    renderChrome();
    viewRoot.innerHTML = '<div class="panel loading-box">Loading authorized records...</div>';

    try {
      const view = state.route.view;
      if (view === "overview") await renderOverview();
      else if (view === "users") await renderUsers();
      else if (view === "institutions") await renderOrganizations("institute");
      else if (view === "companies") await renderOrganizations("company");
      else if (view === "opportunities") await renderOpportunities();
      else if (view === "applications") await renderApplicationsPlacements();
      else if (view === "trainings") await renderTrainings();
      else if (view === "events") await renderEventsCollaborations();
      else if (view === "documents") await renderDocuments();
      else if (view === "audit-log") await renderAuditLog();
      else if (view === "reports") await renderReports();
      else if (view === "notifications") await renderNotifications();
      else if (view === "account-settings") {
        await window.PortalAccountSettings.render(viewRoot, {
          user: state.user,
          clearAlerts,
          showError,
          showSuccess,
          onEmailUpdated: (nextEmail) => {
            if (state.user && nextEmail) {
              state.user.email = nextEmail;
              if (menuAdminEmail) menuAdminEmail.textContent = nextEmail;
            }
          }
        });
      }
    } catch (err) {
      showError(err.message || "Unable to load admin view.");
      viewRoot.innerHTML = "";
      viewRoot.appendChild(buildEmptyState("Unable to load data", err.message || "Check your administrator session and try again."));
    }
  }

  async function init() {
    try {
      const [meData, catData] = await Promise.all([
        apiFetch("/api/auth/me"),
        apiFetch("/api/catalog").catch(() => null)
      ]);
      const user = meData.user;
      if (!user || user.role !== "admin") {
        const dest = user && user.role === "student" ? "student.html"
          : user && user.role === "faculty" ? "faculty.html"
          : user && user.role === "company" ? "company.html"
          : user && user.role === "institution" ? "institute.html"
          : "login.html";
        showError("Platform Admin authorization is required to access this workspace.");
        viewRoot.innerHTML = "";
        const denied = buildEmptyState("Access restricted", "Your account does not have Platform Admin permissions.");
        const link = el("a", "btn btn--primary btn--sm", "Return to your workspace");
        link.href = dest;
        denied.appendChild(link);
        viewRoot.appendChild(denied);
        return;
      }

      state.user = user;
      state.catalog = catData;

      const displayName = user.fullName || user.email || "Platform Admin";
      if (headerAdminName) headerAdminName.textContent = displayName;
      if (menuAdminName) menuAdminName.textContent = displayName;
      if (menuAdminEmail) menuAdminEmail.textContent = user.email || "";
      if (headerAvatar) headerAvatar.textContent = displayName.charAt(0).toUpperCase();

      window.addEventListener("hashchange", loadCurrentView);
      await loadCurrentView();
    } catch (err) {
      if (!String(err.message).includes("Authentication required")) {
        showError(err.message || "Unable to initialize Platform Admin workspace.");
      }
    }
  }

  init();
})();
