/* ==========================================================================
   Faculty Module Workspace Application
   Connected to /api/auth/me, /api/catalog, and /api/faculty/* endpoints.
   ========================================================================== */

(() => {
  const V = window.PortalValidation;

  const NAV_ITEMS = [
    { key: "overview", label: "Overview", icon: "home" },
    { key: "profile", label: "My Profile", icon: "user" },
    { key: "opportunities", label: "Opportunities", icon: "briefcase" },
    { key: "training", label: "Training & FDPs", icon: "book" },
    { key: "collaborations", label: "Collaboration Requests", icon: "repeat" },
    { key: "research", label: "Research & Projects", icon: "compass" },
    { key: "events", label: "Events & Workshops", icon: "calendar" },
    { key: "activities", label: "My Activities", icon: "layers" },
    { key: "notifications", label: "Notifications", icon: "bell" }
  ];

  const PAGE_META = {
    overview: {
      title: "Faculty Overview",
      subtitle: "Current opportunities, collaboration requests, upcoming FDPs and events, and active industry engagements."
    },
    profile: {
      title: "My Profile",
      subtitle: "Manage your academic identity, areas of expertise, technologies, collaboration interests, and partner sharing controls."
    },
    opportunities: {
      title: "Approved Opportunities",
      subtitle: "Active faculty internships, industrial training, FDPs, workshops, research, consultancy, mentorship, and live industry projects approved by your institution."
    },
    training: {
      title: "Training & FDPs",
      subtitle: "Institution-approved Faculty Development Programs, courses, workshops, seminars, and emerging-technology training."
    },
    collaborations: {
      title: "Collaboration Requests",
      subtitle: "Initiate Faculty → Company collaboration proposals and respond to Company → Faculty requests with shared status history."
    },
    research: {
      title: "Research & Projects",
      subtitle: "Discover approved research, consultancy, mentorship, and live project opportunities and track active engagements."
    },
    events: {
      title: "Events & Workshops",
      subtitle: "Institution-coordinated company events, seminars, and workshops approved for faculty participation."
    },
    activities: {
      title: "My Activities",
      subtitle: "Chronological record of your applications, FDP registrations, collaborations, projects, events, feedback, and completions."
    },
    notifications: {
      title: "Notifications",
      subtitle: "Real-time updates on collaboration requests, responses, opportunity statuses, upcoming programs, and completions."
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
    unreadCount: 0,
    oppFilters: {
      q: "",
      type: "",
      mode: "",
      organizer: "",
      expertise: "",
      status: "",
      openOnly: false
    },
    activityFilter: "all",
    collabTab: "all"
  };

  // DOM References
  const desktopNavList = document.getElementById("desktop-nav-list");
  const mobileNavList = document.getElementById("mobile-nav-list");
  const drawerBackdrop = document.getElementById("faculty-mobile-drawer");
  const drawerToggle = document.getElementById("faculty-drawer-toggle");
  const drawerCloseBtn = document.getElementById("drawer-close-btn");
  const drawerPanel = drawerBackdrop ? drawerBackdrop.querySelector(".drawer-panel") : null;

  const headerNotifBtn = document.getElementById("header-notifications-btn");
  const headerUnreadBadge = document.getElementById("header-unread-badge");
  const accountMenuBtn = document.getElementById("account-menu-btn");
  const accountMenuPanel = document.getElementById("account-menu-panel");
  const headerAvatar = document.getElementById("header-avatar");
  const headerFacultyName = document.getElementById("header-faculty-name");
  const menuFacultyName = document.getElementById("menu-faculty-name");
  const menuFacultyEmail = document.getElementById("menu-faculty-email");
  const menuFacultyInst = document.getElementById("menu-faculty-inst");
  const menuVerificationPill = document.getElementById("menu-verification-pill");
  const logoutBtn = document.getElementById("logout-btn");

  const breadcrumbsEl = document.getElementById("faculty-breadcrumbs");
  const pageTitleEl = document.getElementById("page-title");
  const pageSubtitleEl = document.getElementById("page-subtitle");
  const pageHeaderActions = document.getElementById("page-header-actions");
  const verificationGateBanner = document.getElementById("verification-gate-banner");
  const errorBanner = document.getElementById("faculty-error-banner");
  const successBanner = document.getElementById("faculty-success-banner");
  const viewRoot = document.getElementById("faculty-view-root");

  const modalBackdrop = document.getElementById("faculty-modal-backdrop");
  const modalDialog = modalBackdrop ? modalBackdrop.querySelector(".modal-dialog") : null;
  const modalTitle = document.getElementById("faculty-modal-title");
  const modalBody = document.getElementById("faculty-modal-body");
  const modalCloseBtn = document.getElementById("faculty-modal-close");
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
      briefcase: ["M2 7h20v14H2z", "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"],
      book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
      repeat: ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"],
      compass: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12Z"],
      calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M3 6h18v14H3z"],
      layers: ["m12 2 10 5-10 5L2 7l10-5Z", "m2 12 10 5 10-5", "m2 17 10 5 10-5"],
      bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
      check: ["M22 11.08V12a10 10 0 1 1-5.93-9.14", "m9 11 3 3L22 4"],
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
    if (
      ["Verified", "Eligible", "Accepted", "Selected", "Completed", "Approved", "Registered", "Active"].includes(st)
    ) {
      span.className = "status-pill status-pill--verified";
    } else if (
      ["Clarification Requested", "Changes Requested", "Needs correction", "Awaiting information", "Pending Fee Confirmation", "Milestone Review"].includes(st)
    ) {
      span.className = "status-pill status-pill--correction";
    } else if (["Rejected", "Not eligible", "Cancelled", "Withdrawn"].includes(st)) {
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
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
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

  function addMetaItem(parent, label, value) {
    if (value === undefined || value === null || value === "") return;
    const div = el("div");
    const strong = el("strong", "", `${label}: `);
    div.appendChild(strong);
    div.appendChild(document.createTextNode(String(value)));
    parent.appendChild(div);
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

  // ---------- Form Builders ----------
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
    if (config.value !== undefined && config.value !== null) {
      input.value = String(config.value);
    }
    if (config.min !== undefined) input.min = String(config.min);
    if (config.max !== undefined) input.max = String(config.max);
    if (config.maxLength !== undefined) input.maxLength = config.maxLength;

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

  function summarizeFieldErrors(errors, fallback) {
    const entries = Object.entries(errors || {}).filter(([, msg]) => typeof msg === "string" && msg.trim());
    if (entries.length === 0) return fallback || "Please fix the highlighted fields.";
    if (entries.length === 1) return entries[0][1];
    return `Please fix the highlighted fields: ${entries.slice(0, 3).map(([, msg]) => msg).join(" ")}`;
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
      if (errEl && typeof message === "string") {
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
    const initial = (u.fullName || u.email || "F").trim().charAt(0).toUpperCase();
    headerAvatar.textContent = initial;
    headerFacultyName.textContent = u.fullName || u.email;
    if (accountMenuBtn) {
      accountMenuBtn.setAttribute("aria-label", `${u.fullName || u.email} account menu`);
    }
    menuFacultyName.textContent = u.fullName || u.email;
    menuFacultyEmail.textContent = u.email;
    menuFacultyInst.textContent = [u.institutionName, u.department].filter(Boolean).join(" · ");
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
          : "You can complete your Faculty Profile (expertise, technologies, collaboration interests, and preferences) now. Access to approved opportunities, FDPs, events, and company collaborations is unlocked once your institution verifies your affiliation.";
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
    const rootLink = el("button", "", "Faculty Workspace");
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
  if (accountMenuBtn && accountMenuPanel) {
    accountMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = accountMenuPanel.hidden;
      accountMenuPanel.hidden = !willOpen;
      accountMenuBtn.setAttribute("aria-expanded", String(willOpen));
    });
    accountMenuPanel.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeAccountMenu();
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
  document.addEventListener("click", (e) => {
    if (accountMenuPanel && !accountMenuPanel.hidden && !accountMenuPanel.contains(e.target) && e.target !== accountMenuBtn) {
      closeAccountMenu();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (modalBackdrop && !modalBackdrop.hidden) closeModal();
      else if (drawerBackdrop && !drawerBackdrop.hidden) closeMobileDrawer();
      else if (accountMenuPanel && !accountMenuPanel.hidden) closeAccountMenu();
    }
  });

  function renderVerificationRequiredPanel(featureLabel) {
    return createEmptyState(
      `Institutional verification required for ${featureLabel}`,
      `Your account is currently "${state.user.verificationStatus}". Your institution must verify your affiliation before you can view approved ${featureLabel.toLowerCase()} or interact with company partners.`,
      "Complete My Profile meanwhile",
      () => navigateTo("profile")
    );
  }

  // ========================================================================
  // Shared Opportunity Detail & Application Modal
  // ========================================================================
  function openOpportunityModal(opp, onApplied, triggerEl) {
    openModal(opp.title, (bodyEl) => {
      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-4)";

      const topRow = el("div", "item-card__top");
      const org = el("div");
      org.appendChild(el("strong", "", `${opp.companyName} · ${opp.type}`));
      org.appendChild(el("div", "item-card__subtitle", `${opp.deliveryMode || ""}${opp.location ? ` · ${opp.location}` : ""}`));
      topRow.appendChild(org);
      const badges = el("div", "btn-row");
      if (opp.priceDisplay) {
        badges.appendChild(el("span", "price-badge price-badge--paid", opp.priceDisplay));
      } else if (["Training / Certification", "FDP", "Industrial Training", "Workshop", "Seminar"].includes(opp.type)) {
        badges.appendChild(el("span", "price-badge", "Free"));
      }
      badges.appendChild(statusPill(opp.eligibilityAssessment.status));
      topRow.appendChild(badges);
      wrap.appendChild(topRow);

      wrap.appendChild(el("p", "faculty-prose", opp.description));

      const meta = el("div", "meta-grid");
      addMetaItem(meta, "Duration", opp.duration);
      addMetaItem(meta, "Start date", opp.startDate ? formatDate(opp.startDate) : null);
      addMetaItem(meta, "Deadline", opp.deadline ? formatDate(opp.deadline) : "Open");
      addMetaItem(meta, "Compensation / Stipend", opp.stipendOrSalary);
      if (opp.capacity !== null && opp.capacity !== undefined) {
        addMetaItem(meta, "Capacity", `${opp.applicationCount || 0} / ${opp.capacity}`);
      }
      if (opp.audience && opp.audience.length) {
        addMetaItem(meta, "Intended audience", opp.audience.join(", "));
      }
      wrap.appendChild(meta);

      if ((opp.requiredSkills || []).length > 0) {
        const skSec = el("div");
        skSec.appendChild(el("strong", "", "Relevant skills & expertise"));
        const chips = el("div", "chip-list");
        chips.style.marginTop = "var(--space-2)";
        opp.requiredSkills.forEach((s) => chips.appendChild(el("span", "chip", s)));
        skSec.appendChild(chips);
        if (opp.expertiseMatch && opp.expertiseMatch.summary) {
          skSec.appendChild(el("p", "form-hint", opp.expertiseMatch.summary));
        }
        wrap.appendChild(skSec);
      }

      if ((opp.requiredDocuments || []).length > 0) {
        const docSec = el("div");
        docSec.appendChild(el("strong", "", "Mentioned documents / prerequisites"));
        const chips = el("div", "chip-list");
        chips.style.marginTop = "var(--space-2)";
        opp.requiredDocuments.forEach((d) => chips.appendChild(el("span", "chip chip--neutral", d)));
        docSec.appendChild(chips);
        wrap.appendChild(docSec);
      }

      const checksBox = el("div", "panel panel--lavender");
      checksBox.appendChild(el("strong", "", "Eligibility assessment"));
      const ul = el("ul", "checklist");
      ul.style.marginTop = "var(--space-3)";
      (opp.eligibilityAssessment.checks || []).forEach((c) => {
        const li = el("li", "checklist__item");
        const left = el("div", "checklist__left");
        left.appendChild(el("div", "", `${c.criterion}: ${c.detail}`));
        li.appendChild(left);
        li.appendChild(statusPill(c.status === "met" ? "Eligible" : c.status === "awaiting" ? "Awaiting information" : "Not eligible"));
        ul.appendChild(li);
      });
      checksBox.appendChild(ul);
      wrap.appendChild(checksBox);

      if (opp.application) {
        const appBox = el("div", "panel panel--mint");
        const hdr = el("div", "item-card__top");
        hdr.appendChild(el("strong", "", "Your application / registration"));
        hdr.appendChild(statusPill(opp.application.status));
        appBox.appendChild(hdr);
        if (opp.application.coverNote) {
          const p = el("p", "faculty-prose", opp.application.coverNote);
          p.style.marginTop = "var(--space-2)";
          appBox.appendChild(p);
        }
        if ((opp.application.statusHistory || []).length > 0) {
          const tl = el("ul", "timeline");
          tl.style.marginTop = "var(--space-3)";
          opp.application.statusHistory.forEach((h) => {
            const li = el("li", "timeline__item", `${h.status} · ${formatDateTime(h.createdAt)}${h.note ? ` — ${h.note}` : ""}`);
            tl.appendChild(li);
          });
          appBox.appendChild(tl);
        }
        wrap.appendChild(appBox);
      } else if (opp.canApply) {
        const form = el("form", "auth-form");
        form.noValidate = true;
        const errBox = el("div", "auth-alert auth-alert--error");
        errBox.hidden = true;
        form.appendChild(errBox);

        const noteField = makeFormField({
          id: "fac-apply-note",
          name: "coverNote",
          label: "Application / interest note",
          type: "textarea",
          required: true,
          fullWidth: true,
          placeholder: "Describe your relevant academic expertise, availability, and goals for this opportunity."
        });
        const contribField = makeFormField({
          id: "fac-apply-contrib",
          name: "proposedContribution",
          label: "Proposed contribution or deliverables (optional)",
          type: "textarea",
          required: false,
          fullWidth: true,
          placeholder: "Optional outline of research direction, curriculum alignment, or mentorship plan."
        });
        form.appendChild(noteField.wrap);
        form.appendChild(contribField.wrap);

        const actions = el("div", "modal-dialog__footer");
        const cancel = el("button", "btn btn--secondary", "Close");
        cancel.type = "button";
        cancel.addEventListener("click", closeModal);
        const submit = el("button", "btn btn--primary", "Submit application");
        submit.type = "submit";
        actions.appendChild(cancel);
        actions.appendChild(submit);
        form.appendChild(actions);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          errBox.hidden = true;
          const cover = noteField.input.value.trim();
          const contrib = contribField.input.value.trim();
          const localErrs = {};
          const coverRes = V.validateTextLength(cover, "Application / interest note", { required: true, min: 10, max: 2000, requireLetters: true });
          if (!coverRes.valid) localErrs.coverNote = coverRes.error;
          if (contrib) {
            const cRes = V.validateTextLength(contrib, "Proposed contribution", { required: false, min: 5, max: 1500 });
            if (!cRes.valid) localErrs.proposedContribution = cRes.error;
          }
          if (Object.keys(localErrs).length > 0) {
            errBox.textContent = summarizeFieldErrors(localErrs, "Please fix the highlighted application fields.");
            errBox.hidden = false;
            applyInlineErrors(form, localErrs);
            return;
          }
          submit.disabled = true;
          try {
            const res = await apiFetch(`/api/faculty/opportunities/${encodeURIComponent(opp.id)}/apply`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ coverNote: cover, proposedContribution: contrib })
            });
            closeModal();
            showSuccess(res.message || "Faculty application submitted.");
            if (onApplied) await onApplied();
          } catch (err) {
            errBox.textContent = err.message || "Unable to submit application.";
            errBox.hidden = false;
            if (err.data && err.data.errors) applyInlineErrors(form, err.data.errors);
          } finally {
            submit.disabled = false;
          }
        });
        wrap.appendChild(form);
      } else {
        const notice = el("div", "notice-banner notice-banner--lavender");
        notice.textContent = opp.deadlinePassed
          ? "The deadline for this opportunity has passed."
          : opp.isFull
            ? "This opportunity has reached capacity."
            : "Complete the unmet eligibility requirements above to apply.";
        wrap.appendChild(notice);
      }

      bodyEl.appendChild(wrap);
    }, triggerEl);
  }

  // ========================================================================
  // VIEW 1: OVERVIEW
  // ========================================================================
  async function renderOverview() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading Faculty Overview...</div>`;
    try {
      const data = await apiFetch("/api/faculty/overview");
      state.user = data.user;
      state.unreadCount = data.unreadNotificationsCount || 0;
      updateHeaderAndGate();
      renderNavLists();

      const profile = data.profile || {};
      const collabs = data.collaborations || [];
      const awaitingMyResponse = collabs.filter((c) => c.initiatedByRole === "company" && c.status === "Pending");
      const sentRequests = collabs.filter((c) => c.initiatedByRole === "faculty");
      const opps = data.approvedOpportunities || [];
      const trainings = data.approvedTrainings || [];
      const events = data.approvedEvents || [];
      const registeredTrainings = trainings.filter((t) => t.myRegistration);
      const registeredEvents = events.filter((e) => e.myRegistration);
      const engagements = data.engagements || [];
      const feedback = data.recentFeedback || [];

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      // Profile completeness prompt if expertise/subjects missing
      const hasProfileDetails = Boolean((profile.expertise || "").trim() || (profile.subjectsTechnologies || []).length > 0);
      if (!hasProfileDetails) {
        const guide = el("section", "panel panel--lavender");
        const hdr = el("div", "panel__header");
        hdr.appendChild(el("h2", "panel__title", "Complete your professional Faculty Profile"));
        const btn = el("button", "btn btn--primary btn--sm", "Update My Profile");
        btn.type = "button";
        btn.addEventListener("click", () => navigateTo("profile"));
        hdr.appendChild(btn);
        guide.appendChild(hdr);
        guide.appendChild(
          el("p", "faculty-prose", "Add your areas of expertise, subjects or emerging technologies, and collaboration interests (FDPs, industrial training, research, consultancy, mentorship, or live projects) so partner companies and your institution can match relevant collaborations.")
        );
        wrap.appendChild(guide);
      }

      // Live summary grid (strictly computed from real returned records)
      const grid = el("div", "faculty-summary-grid");

      // Card 1: Collaboration requests awaiting my response & sent requests
      const colCard = el("section", "faculty-summary-card faculty-summary-card--lavender");
      const colHdr = el("div", "item-card__top");
      colHdr.appendChild(el("h2", "panel__title", "Collaboration Requests"));
      const colBtn = el("button", "btn btn--secondary btn--sm", "Open Requests");
      colBtn.type = "button";
      colBtn.addEventListener("click", () => navigateTo("collaborations"));
      colHdr.appendChild(colBtn);
      colCard.appendChild(colHdr);

      if (awaitingMyResponse.length === 0 && sentRequests.length === 0) {
        colCard.appendChild(el("p", "item-card__subtitle", "No collaboration requests yet. You can initiate a proposal with a verified company once your account is verified."));
      } else {
        const ul = el("ul", "faculty-list-compact");
        awaitingMyResponse.slice(0, 3).forEach((c) => {
          const li = el("li", "faculty-list-compact__item");
          const left = el("div");
          left.appendChild(el("strong", "", c.title));
          left.appendChild(el("div", "item-card__subtitle", `Incoming from ${c.companyName} · ${c.collaborationType}`));
          li.appendChild(left);
          li.appendChild(statusPill("Awaiting your response"));
          ul.appendChild(li);
        });
        sentRequests.slice(0, 3).forEach((c) => {
          const li = el("li", "faculty-list-compact__item");
          const left = el("div");
          left.appendChild(el("strong", "", c.title));
          left.appendChild(el("div", "item-card__subtitle", `Sent to ${c.companyName} · ${c.collaborationType}`));
          li.appendChild(left);
          li.appendChild(statusPill(c.status));
          ul.appendChild(li);
        });
        colCard.appendChild(ul);
      }
      grid.appendChild(colCard);

      // Card 2: Upcoming registered FDPs, training, workshops, and events
      const upCard = el("section", "faculty-summary-card faculty-summary-card--mint");
      const upHdr = el("div", "item-card__top");
      upHdr.appendChild(el("h2", "panel__title", "Upcoming FDPs, Training & Events"));
      const upBtn = el("button", "btn btn--secondary btn--sm", "Browse Training & FDPs");
      upBtn.type = "button";
      upBtn.addEventListener("click", () => navigateTo("training"));
      upHdr.appendChild(upBtn);
      upCard.appendChild(upHdr);

      const upcomingItems = [
        ...registeredTrainings.map((t) => ({
          title: t.title,
          sub: `${t.companyName} · ${t.startDate ? formatDate(t.startDate) : "Date TBA"} · ${t.priceDisplay}`,
          status: t.myRegistration.status,
          view: "training"
        })),
        ...registeredEvents.map((e) => ({
          title: e.title,
          sub: `${e.companyName} · ${e.eventDate ? formatDate(e.eventDate) : ""} ${e.startTime || ""}`,
          status: e.myRegistration.status,
          view: "events"
        }))
      ];
      if (upcomingItems.length === 0) {
        upCard.appendChild(el("p", "item-card__subtitle", "You have not registered for any upcoming FDPs, training programs, or events yet."));
      } else {
        const ul = el("ul", "faculty-list-compact");
        upcomingItems.slice(0, 4).forEach((item) => {
          const li = el("li", "faculty-list-compact__item");
          const left = el("div");
          left.appendChild(el("strong", "", item.title));
          left.appendChild(el("div", "item-card__subtitle", item.sub));
          li.appendChild(left);
          li.appendChild(statusPill(item.status));
          ul.appendChild(li);
        });
        upCard.appendChild(ul);
      }
      grid.appendChild(upCard);
      wrap.appendChild(grid);

      // Active engagements & recent mentor feedback / completions
      const engPanel = el("section", "panel");
      const engHdr = el("div", "panel__header");
      engHdr.appendChild(el("h2", "panel__title", "Active Faculty Internships, Research & Projects"));
      const engBtn = el("button", "btn btn--secondary btn--sm", "View Research & Projects");
      engBtn.type = "button";
      engBtn.addEventListener("click", () => navigateTo("research"));
      engHdr.appendChild(engBtn);
      engPanel.appendChild(engHdr);

      if (engagements.length === 0 && feedback.length === 0) {
        engPanel.appendChild(
          createEmptyState(
            "No active internships, research, or project engagements yet",
            "Approved opportunities or accepted collaboration requests will appear here once initiated.",
            "Explore Research & Projects",
            () => navigateTo("research")
          )
        );
      } else {
        if (engagements.length > 0) {
          const ul = el("ul", "faculty-list-compact");
          engagements.slice(0, 4).forEach((eng) => {
            const li = el("li", "faculty-list-compact__item");
            const left = el("div");
            left.appendChild(el("strong", "", `${eng.title} (${eng.engagementType})`));
            left.appendChild(el("div", "item-card__subtitle", `${eng.companyName} · ${eng.deliveryMode}${eng.mentorName ? ` · Mentor: ${eng.mentorName}` : ""}`));
            li.appendChild(left);
            li.appendChild(statusPill(eng.progressStatus));
            ul.appendChild(li);
          });
          engPanel.appendChild(ul);
        }
        if (feedback.length > 0) {
          const fbHdr = el("h3", "item-card__title", "Recent feedback & completion updates");
          fbHdr.style.marginTop = "var(--space-4)";
          engPanel.appendChild(fbHdr);
          const tl = el("ul", "timeline");
          feedback.slice(0, 4).forEach((f) => {
            tl.appendChild(el("li", "timeline__item", `${f.authorName} (${f.authorRole}) · ${formatDateTime(f.createdAt)}: ${f.comment}`));
          });
          engPanel.appendChild(tl);
        }
      }
      wrap.appendChild(engPanel);

      // Approved Opportunities highlight
      const oppPanel = el("section", "panel");
      const oppHdr = el("div", "panel__header");
      oppHdr.appendChild(el("h2", "panel__title", "Approved Faculty Opportunities"));
      const oppBtn = el("button", "btn btn--primary btn--sm", "Browse All Opportunities");
      oppBtn.type = "button";
      oppBtn.addEventListener("click", () => navigateTo("opportunities"));
      oppHdr.appendChild(oppBtn);
      oppPanel.appendChild(oppHdr);

      if (state.user.verificationStatus !== "Verified") {
        oppPanel.appendChild(renderVerificationRequiredPanel("Opportunities"));
      } else if (opps.length === 0) {
        oppPanel.appendChild(
          createEmptyState(
            "No active approved faculty opportunities right now",
            "Only active, institution-approved opportunities intended for faculty appear here.",
            "Initiate a Collaboration Request",
            () => navigateTo("collaborations")
          )
        );
      } else {
        const list = el("div", "grid-cards grid-cards--2");
        opps.slice(0, 4).forEach((o) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", o.title));
          info.appendChild(el("p", "item-card__subtitle", `${o.companyName} · ${o.type} · ${o.deliveryMode}`));
          top.appendChild(info);
          top.appendChild(statusPill(o.application ? o.application.status : o.eligibilityAssessment.status));
          card.appendChild(top);
          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", o.deadline ? `Deadline: ${formatDate(o.deadline)}` : "Open deadline"));
          const viewBtn = el("button", "btn btn--secondary btn--sm", "View details");
          viewBtn.type = "button";
          viewBtn.addEventListener("click", () => openOpportunityModal(o, renderOverview, viewBtn));
          foot.appendChild(viewBtn);
          card.appendChild(foot);
          list.appendChild(card);
        });
        oppPanel.appendChild(list);
      }
      wrap.appendChild(oppPanel);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load Faculty Overview.");
    }
  }

  // ========================================================================
  // VIEW 2: MY PROFILE
  // ========================================================================
  async function renderProfile() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading Faculty Profile...</div>`;
    try {
      const data = await apiFetch("/api/faculty/profile");
      state.user = data.user;
      updateHeaderAndGate();

      const p = data.profile;
      const disc = data.sharingDisclosure;
      const history = data.verificationHistory || [];
      const canResubmit = state.user.verificationStatus === "Rejected" || state.user.verificationStatus === "Needs correction";
      const interestOptions =
        (state.catalog && state.catalog.facultyCollaborationInterests) || [
          "FDPs",
          "Industrial Training",
          "Workshops & Seminars",
          "Emerging-Technology Training",
          "Research Collaboration",
          "Consultancy",
          "Mentorship",
          "Live Industry Projects"
        ];
      const modeOptions = (state.catalog && state.catalog.deliveryModes) || ["On-site", "Remote", "Hybrid"];

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      // Account summary card (non-self-editable fields shown clearly)
      const idPanel = el("section", "panel panel--lavender");
      const idHdr = el("div", "panel__header");
      idHdr.appendChild(el("h2", "panel__title", "Institutional Affiliation & Verification"));
      idHdr.appendChild(statusPill(state.user.verificationStatus));
      idPanel.appendChild(idHdr);
      const idMeta = el("div", "meta-grid");
      addMetaItem(idMeta, "Institution", p.institutionName);
      addMetaItem(idMeta, "Institutional email", p.email);
      addMetaItem(idMeta, "Department", p.department);
      addMetaItem(idMeta, "Designation", p.designation);
      idPanel.appendChild(idMeta);
      if (canResubmit && history.length > 0 && history[0].reason) {
        const revBanner = el("div", "notice-banner notice-banner--lavender");
        revBanner.style.marginTop = "var(--space-3)";
        revBanner.textContent = `Latest reviewer note (${history[0].outcome}): ${history[0].reason}`;
        idPanel.appendChild(revBanner);
      }
      wrap.appendChild(idPanel);

      // Editable Profile Form
      const formPanel = el("section", "panel");
      formPanel.appendChild(el("h2", "panel__title", "Professional Profile & Collaboration Preferences"));
      const subP = el("p", "item-card__subtitle", "Keep your academic expertise and collaboration preferences current.");
      subP.style.marginTop = "var(--space-1)";
      subP.style.marginBottom = "var(--space-5)";
      formPanel.appendChild(subP);

      const form = el("form", "auth-form");
      form.noValidate = true;
      const grid = el("div", "form-grid form-grid--2col");

      const fName = makeFormField({ id: "fp-name", name: "fullName", label: "Full Name", required: true, value: p.fullName });
      const fPhone = makeFormField({
        id: "fp-phone",
        name: "phone",
        label: "Contact Phone (optional)",
        type: "tel",
        required: false,
        value: p.phone,
        hint: "Optional. Kept private unless you opt in below to share with partner companies."
      });
      const fDept = makeFormField({
        id: "fp-dept",
        name: "department",
        label: "Department",
        required: true,
        value: p.department,
        suggestions: state.catalog ? state.catalog.departments : []
      });
      const fDesig = makeFormField({
        id: "fp-desig",
        name: "designation",
        label: "Designation",
        required: true,
        value: p.designation,
        suggestions: state.catalog ? state.catalog.facultyDesignations : []
      });
      const fHeadline = makeFormField({
        id: "fp-headline",
        name: "headline",
        label: "Academic Headline (optional)",
        fullWidth: true,
        value: p.headline,
        placeholder: "e.g. Associate Professor of Embedded Systems & Edge AI"
      });
      const fBio = makeFormField({
        id: "fp-bio",
        name: "bio",
        label: "Professional Bio (optional)",
        type: "textarea",
        fullWidth: true,
        value: p.bio,
        placeholder: "Summarize your teaching focus, lab leadership, and industry collaboration background."
      });
      const fExpertise = makeFormField({
        id: "fp-expertise",
        name: "expertise",
        label: "Areas of Expertise (optional)",
        type: "textarea",
        fullWidth: true,
        value: p.expertise,
        placeholder: "e.g. Industrial IoT, Embedded Linux, Predictive Maintenance, Curriculum Design"
      });
      const fSubjects = makeFormField({
        id: "fp-subjects",
        name: "subjectsTechnologies",
        label: "Subjects & Technologies (optional, comma-separated)",
        fullWidth: true,
        value: (p.subjectsTechnologies || []).join(", "),
        placeholder: "e.g. RTOS, Python, Cloud Telemetry, VLSI"
      });
      const fResearch = makeFormField({
        id: "fp-research",
        name: "researchInterests",
        label: "Research Focus Areas (optional, comma-separated)",
        fullWidth: true,
        value: (p.researchInterests || []).join(", "),
        placeholder: "e.g. Edge Inference, Renewable Microgrids"
      });
      const fAvail = makeFormField({
        id: "fp-avail",
        name: "availability",
        label: "Availability for FDPs, Training, or Consultancy (optional)",
        value: p.availability,
        placeholder: "e.g. Summer recess & Friday afternoons"
      });
      const fLinkedin = makeFormField({
        id: "fp-linkedin",
        name: "linkedinUrl",
        label: "LinkedIn or Faculty Page URL (optional)",
        type: "url",
        value: p.linkedinUrl,
        placeholder: "https://..."
      });
      const fScholar = makeFormField({
        id: "fp-scholar",
        name: "scholarUrl",
        label: "Google Scholar or ORCID URL (optional)",
        type: "url",
        value: p.scholarUrl,
        placeholder: "https://..."
      });

      [fName, fPhone, fDept, fDesig, fHeadline, fBio, fExpertise, fSubjects, fResearch, fAvail, fLinkedin, fScholar].forEach(
        (f) => grid.appendChild(f.wrap)
      );

      // Collaboration Interests checkboxes
      const intField = el("div", "form-field form-grid__full");
      intField.appendChild(el("span", "form-label", "Collaboration & program interests"));
      const intGrid = el("div", "faculty-checkbox-grid");
      const currentInterests = new Set(p.collaborationInterests || []);
      interestOptions.forEach((opt, i) => {
        const lbl = el("label", "checkbox-row");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.name = "collaborationInterests";
        cb.value = opt;
        cb.id = `fp-int-${i}`;
        cb.checked = currentInterests.has(opt);
        lbl.appendChild(cb);
        lbl.appendChild(el("span", "", opt));
        intGrid.appendChild(lbl);
      });
      intField.appendChild(intGrid);
      grid.appendChild(intField);

      // Preferred Delivery Modes checkboxes
      const modeField = el("div", "form-field form-grid__full");
      modeField.appendChild(el("span", "form-label", "Preferred delivery modes"));
      const modeGrid = el("div", "faculty-checkbox-grid");
      const currentModes = new Set(p.preferredModes || []);
      modeOptions.forEach((opt, i) => {
        const lbl = el("label", "checkbox-row");
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.name = "preferredModes";
        cb.value = opt;
        cb.id = `fp-mode-${i}`;
        cb.checked = currentModes.has(opt);
        lbl.appendChild(cb);
        lbl.appendChild(el("span", "", opt));
        modeGrid.appendChild(lbl);
      });
      modeField.appendChild(modeGrid);
      grid.appendChild(modeField);

      // Contact sharing consent checkbox
      const shareField = el("div", "form-field form-grid__full");
      const shareLbl = el("label", "checkbox-row");
      const shareCb = document.createElement("input");
      shareCb.type = "checkbox";
      shareCb.name = "shareContactWithPartners";
      shareCb.checked = Boolean(p.shareContactWithPartners);
      shareLbl.appendChild(shareCb);
      shareLbl.appendChild(
        el("span", "", "Allow partner companies to view my contact phone number when I apply to an opportunity or collaborate.")
      );
      shareField.appendChild(shareLbl);
      grid.appendChild(shareField);

      form.appendChild(grid);

      const submitRow = el("div", "btn-row");
      const saveBtn = el("button", canResubmit ? "btn btn--secondary" : "btn btn--primary", canResubmit ? "Save changes only" : "Save profile");
      saveBtn.type = "button";
      submitRow.appendChild(saveBtn);
      let resendBtn = null;
      if (canResubmit) {
        resendBtn = el("button", "btn btn--primary", "Save changes & resend for approval");
        resendBtn.type = "button";
        submitRow.appendChild(resendBtn);
      }
      form.appendChild(submitRow);

      async function submitFacultyProfile(resubmitForApproval) {
        clearAlerts();
        const payload = {
          fullName: fName.input.value,
          phone: fPhone.input.value,
          department: fDept.input.value,
          designation: fDesig.input.value,
          headline: fHeadline.input.value,
          bio: fBio.input.value,
          expertise: fExpertise.input.value,
          subjectsTechnologies: fSubjects.input.value,
          researchInterests: fResearch.input.value,
          availability: fAvail.input.value,
          linkedinUrl: fLinkedin.input.value,
          scholarUrl: fScholar.input.value,
          collaborationInterests: Array.from(form.querySelectorAll('input[name="collaborationInterests"]:checked')).map((c) => c.value),
          preferredModes: Array.from(form.querySelectorAll('input[name="preferredModes"]:checked')).map((c) => c.value),
          shareContactWithPartners: shareCb.checked,
          resubmitForApproval: Boolean(resubmitForApproval)
        };
        const check = V.validateFacultyProfileUpdate(payload);
        if (!check.valid) {
          applyInlineErrors(form, check.errors);
          showError(summarizeFieldErrors(check.errors, "Please fix the highlighted profile fields."));
          return;
        }
        saveBtn.disabled = true;
        if (resendBtn) resendBtn.disabled = true;
        try {
          const res = await apiFetch("/api/faculty/profile", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          if (res.user) {
            state.user = res.user;
            updateHeaderAndGate();
          }
          showSuccess(res.message || "Faculty profile saved.");
          await renderProfile();
        } catch (err) {
          showError(err.message || "Unable to save profile.");
          if (err.data && err.data.errors) applyInlineErrors(form, err.data.errors);
        } finally {
          saveBtn.disabled = false;
          if (resendBtn) resendBtn.disabled = false;
        }
      }

      form.addEventListener("submit", (e) => {
        e.preventDefault();
        submitFacultyProfile(canResubmit);
      });
      saveBtn.addEventListener("click", () => submitFacultyProfile(false));
      if (resendBtn) resendBtn.addEventListener("click", () => submitFacultyProfile(true));

      formPanel.appendChild(form);
      wrap.appendChild(formPanel);

      if (history.length > 0) {
        const histPanel = el("section", "panel");
        histPanel.appendChild(el("h2", "panel__title", "Verification Decision History"));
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
        histPanel.appendChild(ul);
        wrap.appendChild(histPanel);
      }

      // Data Sharing Disclosure Panel
      if (disc) {
        const discPanel = el("section", "panel");
        discPanel.appendChild(el("h2", "panel__title", "What Information Is Shared & What Stays Private"));
        const dGrid = el("div", "faculty-disclosure-grid");
        dGrid.style.marginTop = "var(--space-4)";

        const makeCol = (title, items) => {
          const box = el("div", "faculty-disclosure-card");
          box.appendChild(el("strong", "", title));
          const ul = document.createElement("ul");
          (items || []).forEach((t) => ul.appendChild(el("li", "", t)));
          box.appendChild(ul);
          return box;
        };
        dGrid.appendChild(makeCol("Visible to your institution", disc.sharedWithInstitution));
        dGrid.appendChild(makeCol("Shared with companies on applications/collaborations", disc.sharedWithCompaniesOnAction));
        dGrid.appendChild(makeCol("Kept private", disc.keptPrivate));
        discPanel.appendChild(dGrid);
        wrap.appendChild(discPanel);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load profile.");
    }
  }

  // ========================================================================
  // VIEW 3: OPPORTUNITIES
  // ========================================================================
  async function renderOpportunities(focusOppId) {
    renderPageChrome();
    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      viewRoot.appendChild(renderVerificationRequiredPanel("Opportunities"));
      return;
    }
    viewRoot.innerHTML = `<div class="panel loading-box">Loading approved faculty opportunities...</div>`;
    try {
      const data = await apiFetch("/api/faculty/opportunities");
      const allOpps = data.opportunities || [];

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      const filterPanel = el("section", "panel");
      const fBar = el("div", "filter-bar--6");

      const qInput = el("input", "form-input");
      qInput.type = "search";
      qInput.placeholder = "Search title, description, or skill...";
      qInput.setAttribute("aria-label", "Search opportunities");
      qInput.value = state.oppFilters.q;

      const uniqueTypes = Array.from(new Set(allOpps.map((o) => o.type).filter(Boolean))).sort();
      const typeSelect = el("select", "form-select");
      typeSelect.setAttribute("aria-label", "Filter by opportunity type");
      typeSelect.innerHTML = `<option value="">All types</option>`;
      uniqueTypes.forEach((t) => {
        const o = document.createElement("option");
        o.value = t;
        o.textContent = t;
        typeSelect.appendChild(o);
      });
      typeSelect.value = state.oppFilters.type;

      const modeSelect = el("select", "form-select");
      modeSelect.setAttribute("aria-label", "Filter by delivery mode");
      modeSelect.innerHTML = `<option value="">All modes</option><option value="On-site">On-site</option><option value="Remote">Remote</option><option value="Hybrid">Hybrid</option>`;
      modeSelect.value = state.oppFilters.mode;

      const uniqueOrgs = Array.from(new Set(allOpps.map((o) => o.companyName).filter(Boolean))).sort();
      const orgSelect = el("select", "form-select");
      orgSelect.setAttribute("aria-label", "Filter by organizer");
      orgSelect.innerHTML = `<option value="">All organizers</option>`;
      uniqueOrgs.forEach((org) => {
        const o = document.createElement("option");
        o.value = org;
        o.textContent = org;
        orgSelect.appendChild(o);
      });
      orgSelect.value = state.oppFilters.organizer;

      const expertiseInput = el("input", "form-input");
      expertiseInput.type = "text";
      expertiseInput.placeholder = "Filter by expertise/topic...";
      expertiseInput.setAttribute("aria-label", "Filter by expertise");
      expertiseInput.value = state.oppFilters.expertise;

      const statusSelect = el("select", "form-select");
      statusSelect.setAttribute("aria-label", "Filter by application or eligibility status");
      statusSelect.innerHTML = `<option value="">All statuses</option><option value="applied">Already applied</option><option value="not_applied">Not yet applied</option><option value="eligible">Eligible</option>`;
      statusSelect.value = state.oppFilters.status;

      fBar.appendChild(qInput);
      fBar.appendChild(typeSelect);
      fBar.appendChild(modeSelect);
      fBar.appendChild(orgSelect);
      fBar.appendChild(expertiseInput);
      fBar.appendChild(statusSelect);
      filterPanel.appendChild(fBar);

      const fFoot = el("div", "filter-bar__footer");
      const openOnlyLbl = el("label", "checkbox-row");
      const openOnlyCb = document.createElement("input");
      openOnlyCb.type = "checkbox";
      openOnlyCb.checked = state.oppFilters.openOnly;
      openOnlyLbl.appendChild(openOnlyCb);
      openOnlyLbl.appendChild(el("span", "", "Hide closed / past-deadline opportunities"));

      const clearFiltersBtn = el("button", "btn btn--ghost btn--sm", "Clear filters");
      clearFiltersBtn.type = "button";
      fFoot.appendChild(openOnlyLbl);
      fFoot.appendChild(clearFiltersBtn);
      filterPanel.appendChild(fFoot);
      wrap.appendChild(filterPanel);

      const resultsContainer = el("div");
      wrap.appendChild(resultsContainer);

      function renderFiltered() {
        const q = state.oppFilters.q.trim().toLowerCase();
        const tp = state.oppFilters.type.toLowerCase();
        const md = state.oppFilters.mode.toLowerCase();
        const og = state.oppFilters.organizer.toLowerCase();
        const ex = state.oppFilters.expertise.trim().toLowerCase();
        const st = state.oppFilters.status;

        const filtered = allOpps.filter((o) => {
          if (q) {
            const hay = `${o.title} ${o.companyName} ${o.description} ${(o.requiredSkills || []).join(" ")}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          if (tp && String(o.type || "").toLowerCase() !== tp) return false;
          if (md && String(o.deliveryMode || "").toLowerCase() !== md) return false;
          if (og && String(o.companyName || "").toLowerCase() !== og) return false;
          if (ex) {
            const skillsHay = `${(o.requiredSkills || []).join(" ")} ${(o.preferredSkills || []).join(" ")} ${o.description}`.toLowerCase();
            if (!skillsHay.includes(ex)) return false;
          }
          if (st === "applied" && !o.application) return false;
          if (st === "not_applied" && o.application) return false;
          if (st === "eligible" && o.eligibilityAssessment.status !== "Eligible") return false;
          if (state.oppFilters.openOnly && (o.deadlinePassed || o.isFull)) return false;
          return true;
        });

        resultsContainer.innerHTML = "";
        if (allOpps.length === 0) {
          resultsContainer.appendChild(
            createEmptyState(
              "No approved faculty opportunities are currently listed",
              "Opportunities submitted by verified companies appear here only after institutional approval for faculty access.",
              "Explore Collaboration Requests",
              () => navigateTo("collaborations")
            )
          );
          return;
        }
        if (filtered.length === 0) {
          resultsContainer.appendChild(
            createEmptyState(
              "No opportunities match your current filters",
              "Try clearing or broadening one or more filters.",
              "Reset filters",
              () => {
                state.oppFilters = { q: "", type: "", mode: "", organizer: "", expertise: "", status: "", openOnly: false };
                qInput.value = "";
                typeSelect.value = "";
                modeSelect.value = "";
                orgSelect.value = "";
                expertiseInput.value = "";
                statusSelect.value = "";
                openOnlyCb.checked = false;
                renderFiltered();
              }
            )
          );
          return;
        }

        const grid = el("div", "grid-cards grid-cards--2");
        filtered.forEach((o) => {
          const card = el("article", "item-card");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", o.title));
          info.appendChild(el("p", "item-card__subtitle", `${o.companyName} · ${o.type}`));
          top.appendChild(info);
          const pills = el("div", "btn-row");
          if (o.priceDisplay) pills.appendChild(el("span", "price-badge price-badge--paid", o.priceDisplay));
          pills.appendChild(statusPill(o.application ? o.application.status : o.eligibilityAssessment.status));
          top.appendChild(pills);
          card.appendChild(top);

          card.appendChild(el("p", "faculty-prose", o.description));

          const meta = el("div", "meta-grid");
          addMetaItem(meta, "Mode", `${o.deliveryMode}${o.location ? ` (${o.location})` : ""}`);
          addMetaItem(meta, "Duration", o.duration);
          addMetaItem(meta, "Deadline", o.deadline ? formatDate(o.deadline) : "Open");
          addMetaItem(meta, "Audience", (o.audience || []).join(", "));
          card.appendChild(meta);

          if ((o.requiredSkills || []).length > 0) {
            const chips = el("div", "chip-list");
            o.requiredSkills.forEach((sk) => chips.appendChild(el("span", "chip", sk)));
            card.appendChild(chips);
          }

          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", o.expertiseMatch ? o.expertiseMatch.summary : ""));
          const btn = el("button", o.application ? "btn btn--secondary btn--sm" : "btn btn--primary btn--sm", o.application ? "View application" : "View & apply");
          btn.type = "button";
          btn.addEventListener("click", () => openOpportunityModal(o, () => renderOpportunities(), btn));
          foot.appendChild(btn);
          card.appendChild(foot);
          grid.appendChild(card);
        });
        resultsContainer.appendChild(grid);
      }

      qInput.addEventListener("input", () => { state.oppFilters.q = qInput.value; renderFiltered(); });
      typeSelect.addEventListener("change", () => { state.oppFilters.type = typeSelect.value; renderFiltered(); });
      modeSelect.addEventListener("change", () => { state.oppFilters.mode = modeSelect.value; renderFiltered(); });
      orgSelect.addEventListener("change", () => { state.oppFilters.organizer = orgSelect.value; renderFiltered(); });
      expertiseInput.addEventListener("input", () => { state.oppFilters.expertise = expertiseInput.value; renderFiltered(); });
      statusSelect.addEventListener("change", () => { state.oppFilters.status = statusSelect.value; renderFiltered(); });
      openOnlyCb.addEventListener("change", () => { state.oppFilters.openOnly = openOnlyCb.checked; renderFiltered(); });
      clearFiltersBtn.addEventListener("click", () => {
        state.oppFilters = { q: "", type: "", mode: "", organizer: "", expertise: "", status: "", openOnly: false };
        qInput.value = "";
        typeSelect.value = "";
        modeSelect.value = "";
        orgSelect.value = "";
        expertiseInput.value = "";
        statusSelect.value = "";
        openOnlyCb.checked = false;
        renderFiltered();
      });

      renderFiltered();
      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);

      if (focusOppId) {
        const match = allOpps.find((o) => o.id === focusOppId);
        if (match) openOpportunityModal(match, () => renderOpportunities());
      }
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load opportunities.");
    }
  }

  // ========================================================================
  // VIEW 4: TRAINING & FDPs
  // ========================================================================
  async function renderTraining() {
    renderPageChrome();
    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      viewRoot.appendChild(renderVerificationRequiredPanel("Training & FDPs"));
      return;
    }
    viewRoot.innerHTML = `<div class="panel loading-box">Loading approved FDPs and training programs...</div>`;
    try {
      const data = await apiFetch("/api/faculty/trainings");
      const trainings = data.trainings || [];

      if (trainings.length === 0) {
        viewRoot.innerHTML = "";
        viewRoot.appendChild(
          createEmptyState(
            "No approved faculty FDPs or training programs available right now",
            "Approved FDPs, workshops, seminars, and emerging-technology training intended for faculty will appear here.",
            "Browse Opportunities",
            () => navigateTo("opportunities")
          )
        );
        return;
      }

      const grid = el("div", "grid-cards grid-cards--2");
      trainings.forEach((tr) => {
        const card = el("article", "item-card");
        const top = el("div", "item-card__top");
        const info = el("div");
        info.appendChild(el("h2", "item-card__title", tr.title));
        info.appendChild(el("p", "item-card__subtitle", `${tr.companyName} · ${tr.deliveryMode}${tr.location ? ` (${tr.location})` : ""}`));
        top.appendChild(info);
        const badges = el("div", "btn-row");
        badges.appendChild(el("span", tr.isPaid ? "price-badge price-badge--paid" : "price-badge", tr.priceDisplay));
        if (tr.myRegistration) badges.appendChild(statusPill(tr.myRegistration.status));
        else badges.appendChild(statusPill(tr.programStatus));
        top.appendChild(badges);
        card.appendChild(top);

        card.appendChild(el("p", "faculty-prose", tr.description));

        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Dates", `${formatDate(tr.startDate)} – ${formatDate(tr.endDate)}`);
        addMetaItem(meta, "Duration", tr.duration);
        addMetaItem(meta, "Registration deadline", tr.registrationDeadline ? formatDate(tr.registrationDeadline) : "Open");
        if (tr.capacity !== null && tr.capacity !== undefined) {
          addMetaItem(meta, "Live availability", `${tr.seatsRemaining} of ${tr.capacity} seats remaining`);
        }
        addMetaItem(meta, "Eligibility", tr.eligibilityStatus);
        card.appendChild(meta);

        if (tr.eligibilityBlockers && tr.eligibilityBlockers.length > 0) {
          const warn = el("div", "notice-banner notice-banner--lavender");
          warn.textContent = tr.eligibilityBlockers.join(" ");
          card.appendChild(warn);
        }

        if (tr.isPaid) {
          const feeBox = el("div", "notice-banner notice-banner--lavender");
          const lines = [`Program fee: ${tr.priceDisplay}.`];
          if (tr.feeIncludes) lines.push(`Includes: ${tr.feeIncludes}.`);
          if (tr.paymentTerms) lines.push(`Payment terms: ${tr.paymentTerms}.`);
          if (tr.cancellationTerms) lines.push(`Cancellation: ${tr.cancellationTerms}.`);
          feeBox.textContent = lines.join(" ");
          card.appendChild(feeBox);
        }

        if ((tr.topics || []).length > 0) {
          const chips = el("div", "chip-list");
          tr.topics.forEach((t) => chips.appendChild(el("span", "chip chip--mint", t)));
          card.appendChild(chips);
        }

        if (tr.myRegistration && tr.myRegistration.completionSummary) {
          const compBox = el("div", "panel panel--mint");
          compBox.appendChild(el("strong", "", "Completion / Certification Record"));
          compBox.appendChild(el("p", "faculty-prose", tr.myRegistration.completionSummary));
          if (tr.myRegistration.completedAt) {
            compBox.appendChild(el("span", "form-hint", `Completed on ${formatDate(tr.myRegistration.completedAt)}`));
          }
          card.appendChild(compBox);
        }

        if ((tr.feedback || []).length > 0) {
          const fbBox = el("div", "panel panel--lavender");
          fbBox.appendChild(el("strong", "", "Recorded feedback"));
          const ul = el("ul", "timeline");
          ul.style.marginTop = "var(--space-2)";
          tr.feedback.forEach((f) => ul.appendChild(el("li", "timeline__item", `${f.authorName} · ${formatDateTime(f.createdAt)}: ${f.comment}`)));
          fbBox.appendChild(ul);
          card.appendChild(fbBox);
        }

        const foot = el("div", "item-card__footer");
        foot.appendChild(el("span", "item-card__subtitle", tr.scheduleText || ""));
        const actions = el("div", "btn-row");
        if (tr.myRegistration) {
          if (tr.myRegistration.status !== "Completed") {
            const cancelBtn = el("button", "btn btn--secondary btn--sm", "Cancel registration");
            cancelBtn.type = "button";
            cancelBtn.addEventListener("click", async () => {
              clearAlerts();
              cancelBtn.disabled = true;
              try {
                const res = await apiFetch(`/api/faculty/trainings/${encodeURIComponent(tr.id)}/cancel`, { method: "POST" });
                showSuccess(res.message);
                await renderTraining();
              } catch (err) {
                showError(err.message);
                cancelBtn.disabled = false;
              }
            });
            actions.appendChild(cancelBtn);
          }
          const fbBtn = el("button", "btn btn--ghost btn--sm", "Add feedback");
          fbBtn.type = "button";
          fbBtn.addEventListener("click", () => openFeedbackModal("training", tr.id, tr.title, renderTraining, fbBtn));
          actions.appendChild(fbBtn);
        } else if (tr.canRegister) {
          const regBtn = el("button", "btn btn--primary btn--sm", tr.isPaid ? `Register (${tr.priceDisplay})` : "Register (Free)");
          regBtn.type = "button";
          regBtn.addEventListener("click", async () => {
            clearAlerts();
            regBtn.disabled = true;
            try {
              const res = await apiFetch(`/api/faculty/trainings/${encodeURIComponent(tr.id)}/register`, { method: "POST" });
              showSuccess(res.message);
              await renderTraining();
            } catch (err) {
              showError(err.message);
              regBtn.disabled = false;
            }
          });
          actions.appendChild(regBtn);
        } else {
          const reason = tr.isFull
            ? "Full"
            : tr.deadlinePassed
              ? "Deadline passed"
              : tr.eligibilityStatus !== "Eligible"
                ? "Not eligible"
                : "Unavailable";
          actions.appendChild(el("span", "item-card__subtitle", reason));
        }
        foot.appendChild(actions);
        card.appendChild(foot);
        grid.appendChild(card);
      });

      viewRoot.innerHTML = "";
      viewRoot.appendChild(grid);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load Training & FDPs.");
    }
  }

  // ========================================================================
  // Shared Brief Feedback Modal
  // ========================================================================
  function openFeedbackModal(targetType, targetId, titleText, onSaved, triggerEl) {
    openModal(`Feedback — ${titleText}`, (bodyEl) => {
      const form = el("form", "auth-form");
      form.noValidate = true;
      const errBox = el("div", "auth-alert auth-alert--error");
      errBox.hidden = true;
      form.appendChild(errBox);

      const commentField = makeFormField({
        id: "fac-fb-comment",
        name: "comment",
        label: "Your feedback or reflection",
        type: "textarea",
        required: true,
        fullWidth: true,
        placeholder: "Share practical takeaways, outcomes, or suggestions (5–1000 characters)."
      });
      form.appendChild(commentField.wrap);

      const foot = el("div", "modal-dialog__footer");
      const closeBtn = el("button", "btn btn--secondary", "Cancel");
      closeBtn.type = "button";
      closeBtn.addEventListener("click", closeModal);
      const saveBtn = el("button", "btn btn--primary", "Submit feedback");
      saveBtn.type = "submit";
      foot.appendChild(closeBtn);
      foot.appendChild(saveBtn);
      form.appendChild(foot);

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.hidden = true;
        const val = commentField.input.value.trim();
        const chk = V.validateTextLength(val, "Feedback", { required: true, min: 5, max: 1000, requireLetters: true });
        if (!chk.valid) {
          applyInlineErrors(form, { comment: chk.error });
          return;
        }
        saveBtn.disabled = true;
        try {
          const res = await apiFetch("/api/faculty/feedback", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetType, targetId, comment: val })
          });
          closeModal();
          showSuccess(res.message || "Feedback recorded.");
          if (onSaved) await onSaved();
        } catch (err) {
          errBox.textContent = err.message || "Unable to save feedback.";
          errBox.hidden = false;
        } finally {
          saveBtn.disabled = false;
        }
      });

      bodyEl.appendChild(form);
    }, triggerEl);
  }

  // ========================================================================
  // VIEW 5: COLLABORATION REQUESTS (Bidirectional)
  // ========================================================================
  function openNewCollaborationModal(companies, collabTypes, onCreated, triggerEl) {
    openModal("New Collaboration Request (Faculty → Company)", (bodyEl) => {
      if (!companies || companies.length === 0) {
        bodyEl.appendChild(
          createEmptyState(
            "No verified partner companies available",
            "Verified companies appear here once approved by the Platform Admin."
          )
        );
        return;
      }

      const form = el("form", "auth-form");
      form.noValidate = true;
      const errBox = el("div", "auth-alert auth-alert--error");
      errBox.hidden = true;
      form.appendChild(errBox);

      const grid = el("div", "form-grid form-grid--2col");
      const fCompany = makeFormField({
        id: "col-company",
        name: "companyId",
        label: "Partner company",
        type: "select",
        required: true,
        options: [{ value: "", label: "Select a verified company..." }, ...companies.map((c) => ({ value: c.id, label: c.name }))]
      });
      const fType = makeFormField({
        id: "col-type",
        name: "collaborationType",
        label: "Collaboration type",
        type: "select",
        required: true,
        options: (collabTypes || []).map((t) => ({ value: t, label: t }))
      });
      const fTitle = makeFormField({
        id: "col-title",
        name: "title",
        label: "Collaboration title",
        required: true,
        fullWidth: true,
        placeholder: "e.g. Joint FDP on Edge AI & Industrial Telemetry"
      });
      const fDesc = makeFormField({
        id: "col-desc",
        name: "description",
        label: "Proposal details & objectives",
        type: "textarea",
        required: true,
        fullWidth: true,
        placeholder: "Describe the scope, expected outcomes, and how your department and the company will collaborate."
      });
      const fStart = makeFormField({ id: "col-start", name: "proposedStartDate", label: "Proposed start date", type: "date" });
      const fEnd = makeFormField({ id: "col-end", name: "proposedEndDate", label: "Proposed end date", type: "date" });
      const fPart = makeFormField({
        id: "col-part",
        name: "participantsNeeded",
        label: "Participants / audience",
        placeholder: "e.g. 25 faculty members or 2 researchers"
      });
      const fExp = makeFormField({
        id: "col-exp",
        name: "expertiseNeeded",
        label: "Expertise needed",
        placeholder: "e.g. Embedded Linux, ML Ops"
      });

      [fCompany, fType, fTitle, fDesc, fStart, fEnd, fPart, fExp].forEach((f) => grid.appendChild(f.wrap));
      form.appendChild(grid);

      const foot = el("div", "modal-dialog__footer");
      const cancelBtn = el("button", "btn btn--secondary", "Cancel");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const sendBtn = el("button", "btn btn--primary", "Send collaboration request");
      sendBtn.type = "submit";
      foot.appendChild(cancelBtn);
      foot.appendChild(sendBtn);
      form.appendChild(foot);

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.hidden = true;
        const payload = {
          companyId: fCompany.input.value,
          collaborationType: fType.input.value,
          title: fTitle.input.value,
          description: fDesc.input.value,
          proposedStartDate: fStart.input.value,
          proposedEndDate: fEnd.input.value,
          participantsNeeded: fPart.input.value,
          expertiseNeeded: fExp.input.value
        };
        const chk = V.validateCollaborationPayload(payload);
        if (!chk.valid) {
          applyInlineErrors(form, chk.errors);
          errBox.textContent = summarizeFieldErrors(chk.errors, "Please fix the highlighted collaboration fields.");
          errBox.hidden = false;
          return;
        }
        sendBtn.disabled = true;
        try {
          const res = await apiFetch("/api/faculty/collaborations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          closeModal();
          showSuccess(res.message || "Collaboration request sent.");
          if (onCreated) await onCreated();
        } catch (err) {
          errBox.textContent = err.message || "Unable to send collaboration request.";
          errBox.hidden = false;
          if (err.data && err.data.errors) applyInlineErrors(form, err.data.errors);
        } finally {
          sendBtn.disabled = false;
        }
      });

      bodyEl.appendChild(form);
    }, triggerEl);
  }

  async function renderCollaborations() {
    renderPageChrome();
    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      viewRoot.appendChild(renderVerificationRequiredPanel("Collaboration Requests"));
      return;
    }
    viewRoot.innerHTML = `<div class="panel loading-box">Loading collaboration requests...</div>`;
    try {
      const data = await apiFetch("/api/faculty/collaborations");
      const collabs = data.collaborations || [];
      const companies = data.verifiedCompanies || [];
      const collabTypes = data.collaborationTypes || [];

      const newBtn = el("button", "btn btn--primary btn--sm", "New collaboration request");
      newBtn.type = "button";
      newBtn.addEventListener("click", () => openNewCollaborationModal(companies, collabTypes, renderCollaborations, newBtn));
      pageHeaderActions.appendChild(newBtn);

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      const tabs = el("div", "subnav-tabs");
      tabs.setAttribute("role", "tablist");
      [
        { key: "all", label: "All requests" },
        { key: "incoming", label: "Incoming (Company → Faculty)" },
        { key: "outgoing", label: "Sent (Faculty → Company)" }
      ].forEach((t) => {
        const b = el("button", "subnav-tab", t.label);
        b.type = "button";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-selected", String(state.collabTab === t.key));
        b.addEventListener("click", () => {
          state.collabTab = t.key;
          renderCollaborations();
        });
        tabs.appendChild(b);
      });
      wrap.appendChild(tabs);

      const filtered = collabs.filter((c) => {
        if (state.collabTab === "incoming") return c.initiatedByRole === "company";
        if (state.collabTab === "outgoing") return c.initiatedByRole === "faculty";
        return true;
      });

      if (filtered.length === 0) {
        wrap.appendChild(
          createEmptyState(
            "No collaboration requests in this view",
            "Start a Faculty → Company request for an FDP, workshop, research, consultancy, mentorship, or live industry project.",
            "Create collaboration request",
            () => openNewCollaborationModal(companies, collabTypes, renderCollaborations)
          )
        );
      } else {
        const list = el("div", "grid-cards");
        filtered.forEach((c) => {
          const card = el("article", "item-card");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", c.title));
          info.appendChild(el("p", "item-card__subtitle", `${c.companyName} · ${c.collaborationType}`));
          top.appendChild(info);

          const badges = el("div", "btn-row");
          const dirLabel = c.initiatedByRole === "company" ? "Company → Faculty" : "Faculty → Company";
          badges.appendChild(el("span", c.initiatedByRole === "company" ? "faculty-direction-pill faculty-direction-pill--incoming" : "faculty-direction-pill", dirLabel));
          badges.appendChild(statusPill(c.status));
          top.appendChild(badges);
          card.appendChild(top);

          card.appendChild(el("p", "faculty-prose", c.description));

          const meta = el("div", "meta-grid");
          addMetaItem(meta, "Proposed dates", c.proposedStartDate ? `${formatDate(c.proposedStartDate)}${c.proposedEndDate ? ` – ${formatDate(c.proposedEndDate)}` : ""}` : "Flexible");
          addMetaItem(meta, "Participants needed", c.participantsNeeded);
          addMetaItem(meta, "Expertise needed", c.expertiseNeeded);
          addMetaItem(meta, "Updated", formatDateTime(c.updatedAt));
          card.appendChild(meta);

          if ((c.statusHistory || []).length > 0) {
            const histWrap = el("div");
            histWrap.appendChild(el("strong", "", "Status history"));
            const tl = el("ul", "timeline");
            tl.style.marginTop = "var(--space-2)";
            c.statusHistory.forEach((h) => {
              tl.appendChild(el("li", "timeline__item", `${h.status} (${h.actorRole}) · ${formatDateTime(h.createdAt)}${h.note ? ` — ${h.note}` : ""}`));
            });
            histWrap.appendChild(tl);
            card.appendChild(histWrap);
          }

          // Recipient actions for Company -> Faculty requests
          if (c.initiatedByRole === "company" && ["Pending", "Clarification Requested"].includes(c.status)) {
            const respWrap = el("div", "panel panel--mint");
            respWrap.appendChild(el("strong", "", "Respond to company request"));
            const noteIn = el("input", "form-input");
            noteIn.type = "text";
            noteIn.placeholder = "Response note (required when rejecting or requesting clarification)";
            noteIn.style.marginTop = "var(--space-2)";
            noteIn.setAttribute("aria-label", `Response note for ${c.title}`);
            respWrap.appendChild(noteIn);

            const btns = el("div", "btn-row");
            btns.style.marginTop = "var(--space-3)";
            [
              { dec: "Accepted", label: "Accept", cls: "btn btn--green btn--sm" },
              { dec: "Clarification Requested", label: "Request clarification", cls: "btn btn--secondary btn--sm" },
              { dec: "Rejected", label: "Reject", cls: "btn btn--ghost btn--sm" }
            ].forEach((act) => {
              const b = el("button", act.cls, act.label);
              b.type = "button";
              b.addEventListener("click", async () => {
                clearAlerts();
                b.disabled = true;
                try {
                  const res = await apiFetch(`/api/faculty/collaborations/${encodeURIComponent(c.id)}/respond`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ decision: act.dec, note: noteIn.value })
                  });
                  showSuccess(res.message);
                  await renderCollaborations();
                } catch (err) {
                  showError(err.message);
                  b.disabled = false;
                }
              });
              btns.appendChild(b);
            });
            respWrap.appendChild(btns);
            card.appendChild(respWrap);
          } else if (c.initiatedByRole === "faculty" && c.status === "Clarification Requested") {
            const clarWrap = el("div", "panel panel--lavender");
            clarWrap.appendChild(el("strong", "", "Company requested clarification — send reply"));
            const noteIn = el("input", "form-input");
            noteIn.type = "text";
            noteIn.placeholder = "Provide requested clarification details (min 5 characters)";
            noteIn.style.marginTop = "var(--space-2)";
            clarWrap.appendChild(noteIn);
            const sendBtn = el("button", "btn btn--primary btn--sm", "Submit clarification");
            sendBtn.type = "button";
            sendBtn.style.marginTop = "var(--space-3)";
            sendBtn.addEventListener("click", async () => {
              clearAlerts();
              sendBtn.disabled = true;
              try {
                const res = await apiFetch(`/api/faculty/collaborations/${encodeURIComponent(c.id)}/respond`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ decision: "Clarification Provided", note: noteIn.value })
                });
                showSuccess(res.message);
                await renderCollaborations();
              } catch (err) {
                showError(err.message);
                sendBtn.disabled = false;
              }
            });
            clarWrap.appendChild(sendBtn);
            card.appendChild(clarWrap);
          }

          list.appendChild(card);
        });
        wrap.appendChild(list);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load collaboration requests.");
    }
  }

  // ========================================================================
  // VIEW 6: RESEARCH & PROJECTS
  // ========================================================================
  async function renderResearchAndProjects() {
    renderPageChrome();
    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      viewRoot.appendChild(renderVerificationRequiredPanel("Research & Projects"));
      return;
    }
    viewRoot.innerHTML = `<div class="panel loading-box">Loading research, consultancy, mentorship, and live projects...</div>`;
    try {
      const data = await apiFetch("/api/faculty/research-projects");
      const opps = data.opportunities || [];
      const acceptedCollabs = data.acceptedCollaborations || [];
      const engagements = data.engagements || [];

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      // 1. Active & Completed Faculty Engagements (Internships, Industrial Training, Research, Consultancy, Live Projects)
      const engPanel = el("section", "panel");
      engPanel.appendChild(el("h2", "panel__title", "Active & Completed Faculty Engagements"));
      if (engagements.length === 0) {
        const empty = createEmptyState(
          "No active engagements recorded yet",
          "Engagements appear here once a faculty internship, research project, consultancy, or mentorship application is selected or a collaboration is activated.",
          "View Collaboration Requests",
          () => navigateTo("collaborations")
        );
        empty.style.marginTop = "var(--space-4)";
        engPanel.appendChild(empty);
      } else {
        const list = el("div", "grid-cards");
        list.style.marginTop = "var(--space-4)";
        engagements.forEach((eng) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", eng.title));
          info.appendChild(el("p", "item-card__subtitle", `${eng.companyName} · ${eng.engagementType} · ${eng.deliveryMode}${eng.location ? ` (${eng.location})` : ""}`));
          top.appendChild(info);
          top.appendChild(statusPill(eng.progressStatus));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          addMetaItem(meta, "Dates", `${formatDate(eng.startDate)} – ${formatDate(eng.endDate)}`);
          addMetaItem(meta, "Industry mentor", eng.mentorName ? `${eng.mentorName}${eng.mentorTitle ? ` (${eng.mentorTitle})` : ""}` : "Not assigned");
          addMetaItem(meta, "Authorized mentor contact", eng.mentorContactAuthorized);
          card.appendChild(meta);

          if ((eng.milestones || []).length > 0) {
            const mBox = el("div");
            mBox.appendChild(el("strong", "", "Milestones & progress"));
            const tl = el("ul", "timeline");
            tl.style.marginTop = "var(--space-2)";
            eng.milestones.forEach((m) => tl.appendChild(el("li", "timeline__item", `${m.title} (${m.status}) · ${formatDate(m.date)}`)));
            mBox.appendChild(tl);
            card.appendChild(mBox);
          }

          if (eng.completionSummary) {
            const comp = el("div", "panel panel--mint");
            comp.appendChild(el("strong", "", "Completion record"));
            comp.appendChild(el("p", "faculty-prose", eng.completionSummary));
            if (eng.completedAt) comp.appendChild(el("span", "form-hint", `Completed on ${formatDateTime(eng.completedAt)}`));
            card.appendChild(comp);
          }

          if ((eng.feedback || []).length > 0) {
            const fb = el("div", "panel panel--lavender");
            fb.appendChild(el("strong", "", "Mentor & faculty feedback"));
            const tl = el("ul", "timeline");
            tl.style.marginTop = "var(--space-2)";
            eng.feedback.forEach((f) => tl.appendChild(el("li", "timeline__item", `${f.authorName} (${f.authorRole}) · ${formatDateTime(f.createdAt)}: ${f.comment}`)));
            fb.appendChild(tl);
            card.appendChild(fb);
          }

          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", "Shared with authorized institution staff"));
          const btns = el("div", "btn-row");
          if (eng.progressStatus !== "Completed" && eng.progressStatus !== "Withdrawn") {
            const msBtn = el("button", "btn btn--secondary btn--sm", "Log milestone");
            msBtn.type = "button";
            msBtn.addEventListener("click", () => openEngagementModal(eng, "milestone", renderResearchAndProjects, msBtn));
            const compBtn = el("button", "btn btn--green btn--sm", "Record completion");
            compBtn.type = "button";
            compBtn.addEventListener("click", () => openEngagementModal(eng, "complete", renderResearchAndProjects, compBtn));
            btns.appendChild(msBtn);
            btns.appendChild(compBtn);
          }
          const fbBtn = el("button", "btn btn--ghost btn--sm", "Add feedback");
          fbBtn.type = "button";
          fbBtn.addEventListener("click", () => openFeedbackModal("engagement", eng.id, eng.title, renderResearchAndProjects, fbBtn));
          btns.appendChild(fbBtn);
          foot.appendChild(btns);
          card.appendChild(foot);
          list.appendChild(card);
        });
        engPanel.appendChild(list);
      }
      wrap.appendChild(engPanel);

      // 2. Confirmed / Accepted Collaborations
      if (acceptedCollabs.length > 0) {
        const colPanel = el("section", "panel");
        colPanel.appendChild(el("h2", "panel__title", "Confirmed Industry Collaborations"));
        const list = el("div", "grid-cards grid-cards--2");
        list.style.marginTop = "var(--space-4)";
        acceptedCollabs.forEach((c) => {
          const card = el("article", "item-card item-card--muted");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", c.title));
          info.appendChild(el("p", "item-card__subtitle", `${c.companyName} · ${c.collaborationType}`));
          top.appendChild(info);
          top.appendChild(statusPill(c.status));
          card.appendChild(top);
          card.appendChild(el("p", "faculty-prose", c.description));
          list.appendChild(card);
        });
        colPanel.appendChild(list);
        wrap.appendChild(colPanel);
      }

      // 3. Approved Research, Consultancy, Mentorship & Live Project Opportunities
      const oppPanel = el("section", "panel");
      oppPanel.appendChild(el("h2", "panel__title", "Approved Research, Consultancy, Mentorship & Project Opportunities"));
      if (opps.length === 0) {
        const empty = createEmptyState(
          "No approved research or project opportunities listed right now",
          "Approved research, consultancy, mentorship, faculty internship, and live project opportunities appear here.",
          "Initiate a proposal",
          () => navigateTo("collaborations")
        );
        empty.style.marginTop = "var(--space-4)";
        oppPanel.appendChild(empty);
      } else {
        const list = el("div", "grid-cards grid-cards--2");
        list.style.marginTop = "var(--space-4)";
        opps.forEach((o) => {
          const card = el("article", "item-card");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h3", "item-card__title", o.title));
          info.appendChild(el("p", "item-card__subtitle", `${o.companyName} · ${o.type} · ${o.deliveryMode}`));
          top.appendChild(info);
          top.appendChild(statusPill(o.application ? o.application.status : o.eligibilityAssessment.status));
          card.appendChild(top);
          card.appendChild(el("p", "faculty-prose", o.description));
          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", o.deadline ? `Deadline: ${formatDate(o.deadline)}` : "Open"));
          const btn = el("button", "btn btn--primary btn--sm", o.application ? "View application" : "View & apply");
          btn.type = "button";
          btn.addEventListener("click", () => openOpportunityModal(o, renderResearchAndProjects, btn));
          foot.appendChild(btn);
          card.appendChild(foot);
          list.appendChild(card);
        });
        oppPanel.appendChild(list);
      }
      wrap.appendChild(oppPanel);

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load Research & Projects.");
    }
  }

  function openEngagementModal(eng, mode, onSaved, triggerEl) {
    const title = mode === "complete" ? `Record Completion — ${eng.title}` : `Log Milestone — ${eng.title}`;
    openModal(title, (bodyEl) => {
      const form = el("form", "auth-form");
      form.noValidate = true;
      const errBox = el("div", "auth-alert auth-alert--error");
      errBox.hidden = true;
      form.appendChild(errBox);

      const field = makeFormField(
        mode === "complete"
          ? {
              id: "eng-comp-sum",
              name: "completionSummary",
              label: "Completion summary & outcomes",
              type: "textarea",
              required: true,
              fullWidth: true,
              placeholder: "Summarize completed deliverables, outcomes, or industrial training takeaways."
            }
          : {
              id: "eng-ms-title",
              name: "milestoneTitle",
              label: "Milestone description",
              required: true,
              fullWidth: true,
              placeholder: "e.g. Completed Phase 1 dataset validation with mentor"
            }
      );
      form.appendChild(field.wrap);

      const foot = el("div", "modal-dialog__footer");
      const cancelBtn = el("button", "btn btn--secondary", "Cancel");
      cancelBtn.type = "button";
      cancelBtn.addEventListener("click", closeModal);
      const saveBtn = el("button", "btn btn--primary", mode === "complete" ? "Record completion" : "Save milestone");
      saveBtn.type = "submit";
      foot.appendChild(cancelBtn);
      foot.appendChild(saveBtn);
      form.appendChild(foot);

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.hidden = true;
        const val = field.input.value.trim();
        const chk = V.validateTextLength(val, mode === "complete" ? "Completion summary" : "Milestone", {
          required: true,
          min: mode === "complete" ? 10 : 3,
          max: mode === "complete" ? 1500 : 200,
          requireLetters: true
        });
        if (!chk.valid) {
          applyInlineErrors(form, { [field.input.name]: chk.error });
          return;
        }
        saveBtn.disabled = true;
        try {
          const payload = mode === "complete" ? { action: "complete", completionSummary: val } : { action: "milestone", milestoneTitle: val };
          const res = await apiFetch(`/api/faculty/engagements/${encodeURIComponent(eng.id)}/progress`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          closeModal();
          showSuccess(res.message);
          if (onSaved) await onSaved();
        } catch (err) {
          errBox.textContent = err.message || "Unable to update engagement.";
          errBox.hidden = false;
        } finally {
          saveBtn.disabled = false;
        }
      });

      bodyEl.appendChild(form);
    }, triggerEl);
  }

  // ========================================================================
  // VIEW 7: EVENTS & WORKSHOPS
  // ========================================================================
  async function renderEvents() {
    renderPageChrome();
    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      viewRoot.appendChild(renderVerificationRequiredPanel("Events & Workshops"));
      return;
    }
    viewRoot.innerHTML = `<div class="panel loading-box">Loading institution-coordinated events...</div>`;
    try {
      const data = await apiFetch("/api/faculty/events");
      const events = data.events || [];

      if (events.length === 0) {
        viewRoot.innerHTML = "";
        viewRoot.appendChild(
          createEmptyState(
            "No approved events or workshops for faculty yet",
            "Institution-coordinated company events approved for faculty visibility will appear here."
          )
        );
        return;
      }

      const grid = el("div", "grid-cards grid-cards--2");
      events.forEach((ev) => {
        const card = el("article", "item-card");
        const top = el("div", "item-card__top");
        const info = el("div");
        info.appendChild(el("h2", "item-card__title", ev.title));
        info.appendChild(el("p", "item-card__subtitle", `${ev.companyName} · ${ev.type} · Topic: ${ev.topic}`));
        top.appendChild(info);
        if (ev.myRegistration) top.appendChild(statusPill(ev.myRegistration.status));
        card.appendChild(top);

        card.appendChild(el("p", "faculty-prose", ev.description));

        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Date", formatDate(ev.eventDate));
        addMetaItem(meta, "Time", `${ev.startTime || ""}${ev.endTime ? ` – ${ev.endTime}` : ""} (${ev.timezone || "UTC"})`);
        addMetaItem(meta, "Mode / Venue", `${ev.deliveryMode}${ev.venueOrAccess ? ` · ${ev.venueOrAccess}` : ""}`);
        addMetaItem(meta, "Intended audience", ev.intendedAudience);
        if (ev.capacity !== null && ev.capacity !== undefined) {
          addMetaItem(meta, "Seats", `${ev.seatsRemaining} of ${ev.capacity} remaining`);
        }
        if (ev.registrationDeadline) addMetaItem(meta, "RSVP deadline", formatDate(ev.registrationDeadline));
        card.appendChild(meta);

        if (ev.representativeInfo) {
          const rep = ev.representativeInfo;
          const repBox = el("div", "panel panel--lavender");
          repBox.appendChild(el("strong", "", `Company representative: ${rep.name}${rep.title ? ` (${rep.title})` : ""}`));
          const details = [];
          if (rep.expertise) details.push(`Expertise: ${rep.expertise}`);
          if (rep.experience) details.push(`Experience: ${rep.experience}`);
          if (details.length) repBox.appendChild(el("p", "item-card__subtitle", details.join(" · ")));
          if (rep.biography) {
            const bioP = el("p", "faculty-prose", rep.biography);
            bioP.style.marginTop = "var(--space-2)";
            repBox.appendChild(bioP);
          }
          card.appendChild(repBox);
        }

        const foot = el("div", "item-card__footer");
        foot.appendChild(el("span", "item-card__subtitle", (ev.audience || []).join(", ")));
        const actions = el("div", "btn-row");
        if (ev.myRegistration) {
          const cancelBtn = el("button", "btn btn--secondary btn--sm", "Cancel registration");
          cancelBtn.type = "button";
          cancelBtn.addEventListener("click", async () => {
            clearAlerts();
            cancelBtn.disabled = true;
            try {
              const res = await apiFetch(`/api/faculty/events/${encodeURIComponent(ev.id)}/cancel`, { method: "POST" });
              showSuccess(res.message);
              await renderEvents();
            } catch (err) {
              showError(err.message);
              cancelBtn.disabled = false;
            }
          });
          actions.appendChild(cancelBtn);

          const fbBtn = el("button", "btn btn--ghost btn--sm", "Add feedback");
          fbBtn.type = "button";
          fbBtn.addEventListener("click", () => openFeedbackModal("event", ev.id, ev.title, renderEvents, fbBtn));
          actions.appendChild(fbBtn);
        } else if (ev.canRegister) {
          const regBtn = el("button", "btn btn--primary btn--sm", "Register");
          regBtn.type = "button";
          regBtn.addEventListener("click", async () => {
            clearAlerts();
            regBtn.disabled = true;
            try {
              const res = await apiFetch(`/api/faculty/events/${encodeURIComponent(ev.id)}/register`, {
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
          actions.appendChild(regBtn);
        } else {
          actions.appendChild(el("span", "item-card__subtitle", ev.isFull ? "Full" : "Closed"));
        }
        foot.appendChild(actions);
        card.appendChild(foot);
        grid.appendChild(card);
      });

      viewRoot.innerHTML = "";
      viewRoot.appendChild(grid);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load events.");
    }
  }

  // ========================================================================
  // VIEW 8: MY ACTIVITIES
  // ========================================================================
  async function renderActivities() {
    renderPageChrome();
    if (state.user.verificationStatus !== "Verified") {
      viewRoot.innerHTML = "";
      viewRoot.appendChild(renderVerificationRequiredPanel("My Activities"));
      return;
    }
    viewRoot.innerHTML = `<div class="panel loading-box">Loading your activity history...</div>`;
    try {
      const data = await apiFetch("/api/faculty/activities");
      const all = data.activities || [];

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      const tabs = el("div", "subnav-tabs");
      [
        { key: "all", label: "All activities" },
        { key: "Opportunity Application", label: "Opportunities" },
        { key: "Training & FDP", label: "Training & FDPs" },
        { key: "Collaboration Request", label: "Collaborations" },
        { key: "Research & Project", label: "Research & Projects" },
        { key: "Event & Workshop", label: "Events" }
      ].forEach((tab) => {
        const b = el("button", "subnav-tab", tab.label);
        b.type = "button";
        b.setAttribute("aria-selected", String(state.activityFilter === tab.key));
        b.addEventListener("click", () => {
          state.activityFilter = tab.key;
          renderActivities();
        });
        tabs.appendChild(b);
      });
      wrap.appendChild(tabs);

      const items = state.activityFilter === "all" ? all : all.filter((a) => a.category === state.activityFilter);
      if (items.length === 0) {
        wrap.appendChild(
          createEmptyState(
            "No recorded activities yet",
            "Your opportunity applications, training/FDP registrations, collaboration requests, projects, and events will appear here chronologically.",
            "Explore Opportunities",
            () => navigateTo("opportunities")
          )
        );
      } else {
        const list = el("div", "grid-cards");
        items.forEach((act) => {
          const card = el("article", "item-card");
          const top = el("div", "item-card__top");
          const info = el("div");
          info.appendChild(el("h2", "item-card__title", act.title));
          info.appendChild(el("p", "item-card__subtitle", `${act.category}${act.subType ? ` · ${act.subType}` : ""}${act.partnerName ? ` · ${act.partnerName}` : ""}`));
          top.appendChild(info);
          top.appendChild(statusPill(act.status));
          card.appendChild(top);

          if (act.summary) card.appendChild(el("p", "faculty-prose", act.summary));
          if ((act.feedback || []).length > 0) {
            const tl = el("ul", "timeline");
            act.feedback.forEach((f) => tl.appendChild(el("li", "timeline__item", `${f.authorName} (${f.authorRole}) · ${formatDateTime(f.createdAt)}: ${f.comment}`)));
            card.appendChild(tl);
          }

          const foot = el("div", "item-card__footer");
          foot.appendChild(el("span", "item-card__subtitle", formatDateTime(act.activityDate)));
          const actions = el("div", "btn-row");
          if (act.canGiveFeedback) {
            const fbBtn = el("button", "btn btn--ghost btn--sm", "Add feedback");
            fbBtn.type = "button";
            fbBtn.addEventListener("click", () => openFeedbackModal(act.targetType, act.targetId, act.title, renderActivities, fbBtn));
            actions.appendChild(fbBtn);
          }
          if (act.targetView) {
            const openBtn = el("button", "btn btn--secondary btn--sm", "Open section");
            openBtn.type = "button";
            openBtn.addEventListener("click", () => navigateTo(act.targetView));
            actions.appendChild(openBtn);
          }
          foot.appendChild(actions);
          card.appendChild(foot);
          list.appendChild(card);
        });
        wrap.appendChild(list);
      }

      viewRoot.innerHTML = "";
      viewRoot.appendChild(wrap);
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Unable to load activities.");
    }
  }

  // ========================================================================
  // VIEW 9: NOTIFICATIONS
  // ========================================================================
  async function renderNotifications() {
    renderPageChrome();
    viewRoot.innerHTML = `<div class="panel loading-box">Loading notifications...</div>`;
    try {
      const data = await apiFetch("/api/faculty/notifications");
      const notifications = data.notifications || [];
      const deadlines = data.upcomingDeadlines || [];
      state.unreadCount = data.unreadCount || 0;
      renderNavLists();

      if (state.unreadCount > 0) {
        const markAllBtn = el("button", "btn btn--secondary btn--sm", "Mark all read");
        markAllBtn.type = "button";
        markAllBtn.addEventListener("click", async () => {
          await apiFetch("/api/faculty/notifications/read-all", { method: "POST" });
          await renderNotifications();
        });
        pageHeaderActions.appendChild(markAllBtn);
      }

      const wrap = el("div");
      wrap.style.display = "flex";
      wrap.style.flexDirection = "column";
      wrap.style.gap = "var(--space-5)";

      const notifPanel = el("section", "panel");
      notifPanel.appendChild(el("h2", "panel__title", "Account & Collaboration Updates"));
      if (notifications.length === 0) {
        const empty = createEmptyState(
          "No notifications yet",
          "Updates on collaboration requests, responses, opportunity statuses, training registrations, and completions will appear here."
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
              await apiFetch(`/api/faculty/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
              await renderNotifications();
            });
            actions.appendChild(readBtn);
          }
          if (n.targetView) {
            const openBtn = el("button", "btn btn--primary btn--sm", "Open record");
            openBtn.type = "button";
            openBtn.addEventListener("click", async () => {
              if (!n.isRead) {
                await apiFetch(`/api/faculty/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
              }
              const targetView = NAV_ITEMS.some((item) => item.key === n.targetView) ? n.targetView : "overview";
              const targetId = targetView === "opportunities" ? n.targetId : null;
              navigateTo(targetView, targetId);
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

      const dlPanel = el("section", "panel");
      dlPanel.appendChild(el("h2", "panel__title", "Upcoming Deadlines (Next 14 Days)"));
      if (deadlines.length === 0) {
        const empty = createEmptyState(
          "No upcoming deadlines in the next 14 days",
          "Deadlines from active, institution-approved opportunities, trainings, and events for faculty will appear here."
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
      case "opportunities":
        await renderOpportunities(state.route.id);
        break;
      case "training":
        await renderTraining();
        break;
      case "collaborations":
        await renderCollaborations();
        break;
      case "research":
        await renderResearchAndProjects();
        break;
      case "events":
        await renderEvents();
        break;
      case "activities":
        await renderActivities();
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
      if (state.user.role !== "faculty") {
        window.location.replace(state.user.role === "student" ? "student.html" : "portal.html");
        return;
      }

      updateHeaderAndGate();
      await renderCurrentRoute();
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Could not load Faculty Workspace.");
    }
  }

  init();
})();
