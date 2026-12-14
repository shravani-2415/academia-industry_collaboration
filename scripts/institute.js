/* ==========================================================================
   Institute Module Workspace Application
   Connected to /api/auth/me, /api/catalog, and /api/institute/* endpoints.
   ========================================================================== */

(() => {
  const V = window.PortalValidation;

  const NAV_ITEMS = [
    { key: "overview", label: "Overview", icon: "home" },
    { key: "opportunities", label: "Opportunity Review", icon: "check-square" },
    { key: "applications", label: "Student Applications & Placements", icon: "users" },
    { key: "internships", label: "Internships", icon: "briefcase" },
    { key: "faculty-activities", label: "Faculty Activities", icon: "book" },
    { key: "events", label: "Company Event Requests", icon: "calendar" },
    { key: "collaborations", label: "Collaborations", icon: "repeat" },
    { key: "reports", label: "Reports & Analytics", icon: "chart" },
    { key: "profile", label: "Institution Profile", icon: "building" },
    { key: "notifications", label: "Notifications", icon: "bell" }
  ];

  const PAGE_META = {
    overview: {
      title: "Institute Overview",
      subtitle: "Review pending company submissions, monitor student applications and internships, and coordinate faculty and event activities."
    },
    opportunities: {
      title: "Opportunity Review & Routing",
      subtitle: "Inspect company opportunities and training programs, approve and route to the right campus audience, or return and reject with recorded reasons."
    },
    applications: {
      title: "Student Applications & Placements",
      subtitle: "Monitor student recruitment pipelines across companies and departments, and send follow-up reminders on stale updates."
    },
    internships: {
      title: "Internship Monitoring",
      subtitle: "Track student internship placements, dates, progress milestones, mentor feedback, and completion records from shared company records."
    },
    "faculty-activities": {
      title: "Faculty Activities",
      subtitle: "View faculty FDPs, industrial training, research, consultancy, mentorship, and opportunity participation at your institution."
    },
    events: {
      title: "Company Event Requests",
      subtitle: "Request guest lectures, workshops, seminars, and training sessions from verified companies and view assigned representative details."
    },
    collaborations: {
      title: "Company–Faculty Collaborations",
      subtitle: "Monitor bidirectional collaboration requests initiated by faculty or verified companies and inspect full status histories."
    },
    reports: {
      title: "Reports & Analytics",
      subtitle: "Institution-level placement, review turnaround, internship completion, faculty activity, event, and skill demand metrics from live records."
    },
    profile: {
      title: "Institution Profile & Verifications",
      subtitle: "Manage permitted institutional office details and review affiliated member accounts and student credentials."
    },
    notifications: {
      title: "Notifications",
      subtitle: "System notifications for opportunity submissions, event responses, representative updates, placements, and upcoming deadlines."
    },
    "account-settings": {
      title: "Account Settings",
      subtitle: "Update your sign-in email address with verification or change your account password."
    }
  };

  const state = {
    user: null,
    profileData: null,
    catalog: null,
    overview: null,
    route: { view: "overview", id: null },
    unreadCount: 0,
    oppTab: "opportunities",
    oppFilters: { q: "", company: "", type: "", audience: "", department: "", status: "", mode: "", deadline: "" },
    appFilters: { q: "", department: "", company: "", opportunityId: "", status: "", period: "all", outcome: "" },
    internFilters: { q: "", department: "", company: "", status: "" },
    facFilters: { q: "", department: "", company: "", activityType: "all", status: "", period: "all" },
    collabFilters: { q: "", direction: "", type: "", status: "" },
    eventFormOpen: false,
    eventDraft: null,
    eventFieldErrors: {},
    reportFilters: { period: "all", fromDate: "", toDate: "", department: "", companyId: "", type: "", status: "" },
    profileTab: "details",
    notifFilter: "all"
  };

  // DOM References
  const desktopNavList = document.getElementById("desktop-nav-list");
  const mobileNavList = document.getElementById("mobile-nav-list");
  const drawerBackdrop = document.getElementById("institute-mobile-drawer");
  const drawerToggle = document.getElementById("institute-drawer-toggle");
  const drawerCloseBtn = document.getElementById("drawer-close-btn");
  const drawerPanel = drawerBackdrop ? drawerBackdrop.querySelector(".drawer-panel") : null;

  const headerNotifBtn = document.getElementById("header-notifications-btn");
  const headerUnreadBadge = document.getElementById("header-unread-badge");
  const accountMenuBtn = document.getElementById("account-menu-btn");
  const accountMenuPanel = document.getElementById("account-menu-panel");
  const headerAvatar = document.getElementById("header-avatar");
  const headerInstituteName = document.getElementById("header-institute-name");
  const menuInstituteName = document.getElementById("menu-institute-name");
  const menuStaffName = document.getElementById("menu-staff-name");
  const menuStaffOffice = document.getElementById("menu-staff-office");
  const menuInstituteEmail = document.getElementById("menu-institute-email");
  const menuVerificationPill = document.getElementById("menu-verification-pill");
  const logoutBtn = document.getElementById("logout-btn");

  const breadcrumbsEl = document.getElementById("institute-breadcrumbs");
  const pageTitleEl = document.getElementById("page-title");
  const pageSubtitleEl = document.getElementById("page-subtitle");
  const pageHeaderActions = document.getElementById("page-header-actions");
  const verificationGateBanner = document.getElementById("verification-gate-banner");
  const errorBanner = document.getElementById("institute-error-banner");
  const successBanner = document.getElementById("institute-success-banner");
  const viewRoot = document.getElementById("institute-view-root");

  const modalBackdrop = document.getElementById("institute-modal-backdrop");
  const modalDialog = modalBackdrop ? modalBackdrop.querySelector(".modal-dialog") : null;
  const modalTitle = document.getElementById("institute-modal-title");
  const modalBody = document.getElementById("institute-modal-body");
  const modalCloseBtn = document.getElementById("institute-modal-close");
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
      "check-square": ["M9 11l3 3L22 4", "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"],
      users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
      briefcase: ["M2 7h20v14H2z", "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"],
      book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
      calendar: ["M8 2v4", "M16 2v4", "M3 10h18", "M3 6h18v14H3z"],
      repeat: ["m17 2 4 4-4 4", "M3 11v-1a4 4 0 0 1 4-4h14", "m7 22-4-4 4-4", "M21 13v1a4 4 0 0 1-4 4H3"],
      chart: ["M3 3v18h18", "M18 17V9", "M13 17V5", "M8 17v-3"],
      building: ["M3 21h18", "M5 21V10", "M9 21V10", "M15 21V10", "M19 21V10", "M2 10l10-6 10 6z"],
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
    if (["Verified", "Eligible", "Accepted", "Approved", "Selected", "Completed", "Registered", "Active", "Matched"].includes(st)) {
      span.className = "status-pill status-pill--verified";
    } else if (["Clarification Requested", "Needs correction", "Returned", "Action Required", "Milestone Review", "Paused", "Interview", "Shortlisted", "In Progress"].includes(st)) {
      span.className = "status-pill status-pill--correction";
    } else if (["Rejected", "Not eligible", "Cancelled", "Withdrawn", "Closed", "Expired", "Conflict"].includes(st)) {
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
    const err = el("span", "form-error", o.error || "");
    err.id = `${id}-error`;
    err.hidden = !o.error;
    if (o.error) input.setAttribute("aria-invalid", "true");
    wrap.appendChild(err);
    return { wrap, input, err };
  }

  function setFieldError(input, errEl, msg) {
    if (!errEl) return;
    if (msg) {
      if (input) input.setAttribute("aria-invalid", "true");
      errEl.textContent = msg;
      errEl.hidden = false;
    } else {
      if (input) input.removeAttribute("aria-invalid");
      errEl.textContent = "";
      errEl.hidden = true;
    }
  }

  function summarizeFieldErrors(errors, fallback) {
    const entries = Object.entries(errors || {}).filter(([, msg]) => typeof msg === "string" && msg.trim());
    if (entries.length === 0) return fallback || "Please fix the highlighted fields.";
    if (entries.length === 1) return entries[0][1];
    return `Please fix the highlighted fields: ${entries.slice(0, 3).map(([, msg]) => msg).join(" ")}`;
  }

  function getKnownDepartments(extraList) {
    const pool = [
      ...((state.catalog && state.catalog.departments) || []),
      ...(state.knownDepartments || []),
      ...(extraList || [])
    ];
    const map = new Map();
    pool.forEach((d) => {
      const clean = String(d || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }

  function createSearchableDepartmentFilter(id, labelText, departments, currentValue, onChange) {
    const deptList = getKnownDepartments(departments);
    const wrap = el("div", "form-field");
    const label = el("label", "form-label", labelText);
    label.setAttribute("for", id);
    wrap.appendChild(label);

    const combobox = el("div", "combobox");
    const inputWrap = el("div", "combobox__input-wrap");
    const input = document.createElement("input");
    input.type = "search";
    input.id = id;
    input.className = "form-input combobox__input";
    input.placeholder = "Search departments...";
    input.value = currentValue || "";
    input.autocomplete = "off";
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", `${id}-listbox`);

    const listbox = document.createElement("ul");
    listbox.id = `${id}-listbox`;
    listbox.className = "combobox__listbox";
    listbox.setAttribute("role", "listbox");
    listbox.hidden = true;

    let activeIndex = -1;
    let matches = [];

    function closeList() {
      listbox.hidden = true;
      input.setAttribute("aria-expanded", "false");
    }

    function renderMatches(query) {
      const q = String(query || "").trim().toLowerCase();
      matches = q ? deptList.filter((d) => d.toLowerCase().includes(q)) : deptList;
      listbox.innerHTML = "";
      activeIndex = -1;

      const allOpt = document.createElement("li");
      allOpt.className = "combobox__option";
      allOpt.setAttribute("role", "option");
      allOpt.textContent = "All departments";
      allOpt.addEventListener("mousedown", (e) => {
        e.preventDefault();
        input.value = "";
        closeList();
        if (onChange) onChange("");
      });
      listbox.appendChild(allOpt);

      if (matches.length === 0) {
        const empty = document.createElement("li");
        empty.className = "combobox__empty";
        empty.textContent = "No matching departments found.";
        listbox.appendChild(empty);
      } else {
        matches.forEach((dept, idx) => {
          const li = document.createElement("li");
          li.id = `${id}-opt-${idx}`;
          li.className = "combobox__option";
          li.setAttribute("role", "option");
          li.textContent = dept;
          li.addEventListener("mousedown", (e) => {
            e.preventDefault();
            input.value = dept;
            closeList();
            if (onChange) onChange(dept);
          });
          listbox.appendChild(li);
        });
      }
      listbox.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    input.addEventListener("focus", () => renderMatches(input.value));
    input.addEventListener("input", () => {
      renderMatches(input.value);
      if (onChange) onChange(input.value.trim());
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeList();
      } else if (e.key === "ArrowDown" && matches.length > 0) {
        e.preventDefault();
        activeIndex = (activeIndex + 1) % matches.length;
        listbox.querySelectorAll(".combobox__option").forEach((elOpt, idx) => {
          elOpt.classList.toggle("combobox__option--active", idx === activeIndex + 1);
        });
      } else if (e.key === "ArrowUp" && matches.length > 0) {
        e.preventDefault();
        activeIndex = (activeIndex - 1 + matches.length) % matches.length;
        listbox.querySelectorAll(".combobox__option").forEach((elOpt, idx) => {
          elOpt.classList.toggle("combobox__option--active", idx === activeIndex + 1);
        });
      } else if (e.key === "Enter" && !listbox.hidden && activeIndex >= 0 && matches[activeIndex]) {
        e.preventDefault();
        input.value = matches[activeIndex];
        closeList();
        if (onChange) onChange(matches[activeIndex]);
      }
    });
    input.addEventListener("blur", () => setTimeout(closeList, 120));

    inputWrap.appendChild(input);
    combobox.appendChild(inputWrap);
    combobox.appendChild(listbox);
    wrap.appendChild(combobox);
    return { wrap, input };
  }

  function createSearchableDepartmentPicker(idPrefix, labelText, initialSelected, availableDepartments) {
    const allDepts = getKnownDepartments([...(availableDepartments || []), ...(initialSelected || [])]);
    const selectedSet = new Set((initialSelected || []).map((d) => String(d).trim()).filter(Boolean));
    const wrap = el("div", "form-field form-grid__full institute-dept-picker");

    const hdrRow = el("div", "item-card__top");
    const label = el("label", "form-label", labelText);
    label.setAttribute("for", `${idPrefix}-search`);
    hdrRow.appendChild(label);
    const countBadge = el("span", "chip", selectedSet.size > 0 ? `${selectedSet.size} selected` : "None selected");
    hdrRow.appendChild(countBadge);
    wrap.appendChild(hdrRow);

    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.id = `${idPrefix}-search`;
    searchInput.className = "form-input";
    searchInput.placeholder = "Search departments by name...";
    searchInput.setAttribute("aria-label", "Search departments");
    wrap.appendChild(searchInput);

    const listEl = el("div", "institute-dept-picker__list");
    wrap.appendChild(listEl);

    let isDisabled = false;
    function renderItems() {
      const q = searchInput.value.trim().toLowerCase();
      const visible = q ? allDepts.filter((d) => d.toLowerCase().includes(q)) : allDepts;
      listEl.innerHTML = "";
      if (visible.length === 0) {
        listEl.appendChild(el("div", "institute-dept-picker__empty", "No departments match your search."));
      } else {
        visible.forEach((dept, idx) => {
          const itemLbl = el("label", "institute-dept-picker__item");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.id = `${idPrefix}-cb-${idx}`;
          cb.value = dept;
          cb.checked = selectedSet.has(dept);
          cb.disabled = isDisabled;
          cb.addEventListener("change", () => {
            if (cb.checked) selectedSet.add(dept);
            else selectedSet.delete(dept);
            countBadge.textContent = selectedSet.size > 0 ? `${selectedSet.size} selected` : "None selected";
          });
          itemLbl.appendChild(cb);
          itemLbl.appendChild(el("span", "", dept));
          listEl.appendChild(itemLbl);
        });
      }
    }

    searchInput.addEventListener("input", renderItems);
    renderItems();

    return {
      wrap,
      getSelected: () => Array.from(selectedSet),
      setDisabled: (disabled) => {
        isDisabled = Boolean(disabled);
        searchInput.disabled = isDisabled;
        listEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
          cb.disabled = isDisabled;
        });
      }
    };
  }

  function addMetaItem(container, label, value) {
    if (value === undefined || value === null || value === "") return;
    const item = el("div", "meta-item");
    const strong = el("strong", "", `${label}: `);
    item.appendChild(strong);
    item.appendChild(document.createTextNode(String(value)));
    container.appendChild(item);
  }

  function renderChips(items, variant) {
    const row = el("div", "chip-row");
    (items || []).forEach((t) => {
      row.appendChild(el("span", variant ? `chip ${variant}` : "chip", t));
    });
    return row;
  }

  function isVerifiedInstitute() {
    return (
      state.user &&
      state.user.verificationStatus === "Verified" &&
      state.profileData &&
      state.profileData.institute &&
      state.profileData.institute.verificationStatus === "Verified" &&
      state.profileData.institute.isActive
    );
  }

  // ---------- Modal & Drawer ----------
  function openModal(title, renderFn, triggerEl, wideXl) {
    if (!modalBackdrop || !modalBody || !modalTitle) return;
    lastModalTrigger = triggerEl || document.activeElement;
    modalTitle.textContent = title;
    modalBody.innerHTML = "";
    if (modalDialog) {
      modalDialog.classList.toggle("modal-dialog--xl", Boolean(wideXl));
    }
    renderFn(modalBody);
    modalBackdrop.hidden = false;
    modalBackdrop.setAttribute("aria-hidden", "false");
    if (modalDialog) modalDialog.focus();
  }

  function closeModal() {
    if (!modalBackdrop) return;
    modalBackdrop.hidden = true;
    modalBackdrop.setAttribute("aria-hidden", "true");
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
    if (!drawerBackdrop || !drawerToggle) return;
    drawerBackdrop.hidden = false;
    drawerBackdrop.setAttribute("aria-hidden", "false");
    drawerToggle.setAttribute("aria-expanded", "true");
    if (drawerPanel) drawerPanel.focus();
  }

  function closeDrawer() {
    if (!drawerBackdrop || !drawerToggle) return;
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

  // ---------- Header & Navigation ----------
  function renderNav() {
    [desktopNavList, mobileNavList].forEach((listEl) => {
      if (!listEl) return;
      listEl.innerHTML = "";
      NAV_ITEMS.forEach((item) => {
        const li = document.createElement("li");
        const btn = el("button", "nav-link");
        btn.type = "button";
        btn.setAttribute("data-view", item.key);
        if (state.route.view === item.key) {
          btn.setAttribute("aria-current", "page");
        }
        const left = el("span", "nav-link__left");
        left.appendChild(createIconSvg(item.icon, 16));
        left.appendChild(el("span", "", item.label));
        btn.appendChild(left);

        if (item.key === "notifications" && state.unreadCount > 0) {
          btn.appendChild(el("span", "nav-badge", state.unreadCount));
        } else if (
          item.key === "opportunities" &&
          state.overview &&
          state.overview.counts &&
          state.overview.counts.pendingReviewPosts > 0
        ) {
          btn.appendChild(el("span", "nav-badge", state.overview.counts.pendingReviewPosts));
        }

        btn.addEventListener("click", () => {
          navigate(item.key);
          closeDrawer();
        });
        li.appendChild(btn);
        listEl.appendChild(li);
      });
    });
  }

  function updateHeaderSummary() {
    const inst = (state.profileData && state.profileData.institute) || {};
    const staff = (state.profileData && state.profileData.staff) || {};
    const instName = inst.name || (state.user && state.user.institutionName) || "Institution";
    const staffName = staff.fullName || (state.user && state.user.fullName) || "";
    const office = staff.officeDetails || (state.user && state.user.officeDetails) || "";
    const desig = staff.staffDesignation || (state.user && state.user.staffDesignation) || "";
    const verStatus = (state.user && state.user.verificationStatus) || "Pending verification";

    if (headerAvatar) headerAvatar.textContent = instName.charAt(0).toUpperCase() || "I";
    if (headerInstituteName) headerInstituteName.textContent = instName;
    if (menuInstituteName) menuInstituteName.textContent = instName;
    if (menuStaffName) {
      menuStaffName.textContent = staffName
        ? desig
          ? `${staffName} — ${desig}`
          : staffName
        : desig || "Authorized Institute Staff";
    }
    if (menuStaffOffice) menuStaffOffice.textContent = office ? `Office: ${office}` : "";
    if (menuInstituteEmail) menuInstituteEmail.textContent = (state.user && state.user.email) || "";

    if (menuVerificationPill) {
      const p = statusPill(verStatus);
      menuVerificationPill.className = p.className;
      menuVerificationPill.textContent = p.textContent;
    }

    if (headerUnreadBadge) {
      if (state.unreadCount > 0) {
        headerUnreadBadge.textContent = String(state.unreadCount);
        headerUnreadBadge.hidden = false;
      } else {
        headerUnreadBadge.hidden = true;
      }
    }

    if (verificationGateBanner) {
      if (!isVerifiedInstitute()) {
        const st = (state.user && state.user.verificationStatus) || "Pending verification";
        verificationGateBanner.textContent =
          st === "Rejected" || st === "Needs correction"
            ? `Account verification status: ${st}. Review any feedback in Institution Profile, update your profile details, and resend your institution profile for Platform Admin approval.`
            : `Account verification status: ${st}. Your institution account must be verified by the Platform Admin before reviewing company posts, monitoring student/faculty records, or sending event requests. You can update your Institution Profile and view Notifications below.`;
        verificationGateBanner.hidden = false;
      } else {
        verificationGateBanner.hidden = true;
      }
    }
  }

  function renderBreadcrumbs(view) {
    if (!breadcrumbsEl) return;
    breadcrumbsEl.innerHTML = "";
    const homeBtn = el("button", "text-action", "Institute");
    homeBtn.type = "button";
    homeBtn.addEventListener("click", () => navigate("overview"));
    breadcrumbsEl.appendChild(homeBtn);
    if (view !== "overview") {
      breadcrumbsEl.appendChild(el("span", "breadcrumbs__sep", "/"));
      const meta = PAGE_META[view] || { title: view };
      breadcrumbsEl.appendChild(el("span", "", meta.title));
    }
  }

  function parseRoute() {
    const hash = window.location.hash || "#/overview";
    const clean = hash.replace(/^#\/?/, "");
    const [rawView, id] = clean.split("/");
    const valid = NAV_ITEMS.some((i) => i.key === rawView) || rawView === "account-settings" ? rawView : "overview";
    return { view: valid, id: id || null };
  }

  function navigate(view, id) {
    const target = id ? `#/${view}/${encodeURIComponent(id)}` : `#/${view}`;
    if (window.location.hash !== target) {
      window.location.hash = target;
    } else {
      handleRouteChange();
    }
  }

  if (accountMenuBtn && accountMenuPanel) {
    accountMenuBtn.addEventListener("click", () => {
      const open = accountMenuPanel.hidden;
      accountMenuPanel.hidden = !open;
      accountMenuBtn.setAttribute("aria-expanded", String(open));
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
        navigate(btn.getAttribute("data-nav"));
      });
    });
  }

  if (headerNotifBtn) headerNotifBtn.addEventListener("click", () => navigate("notifications"));
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.assign("login.html");
    });
  }

  // ---------- Verification Gate Helper ----------
  function renderVerificationBlockedCard(featureName) {
    const panel = el("section", "panel");
    panel.appendChild(
      createEmptyState(
        `${featureName} requires Platform Admin verification`,
        `Your institution account is currently "${(state.user && state.user.verificationStatus) || "Pending verification"}". Once the Platform Admin approves your institution, ${featureName.toLowerCase()} unlocks automatically.`,
        "View Institution Profile",
        () => navigate("profile")
      )
    );
    viewRoot.appendChild(panel);
  }

  // ---------- 1. OVERVIEW ----------
  async function renderOverview() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Institute Overview");
      return;
    }
    const ov = await apiFetch("/api/institute/overview");
    state.overview = ov;
    state.unreadCount = ov.unreadNotificationsCount || 0;
    updateHeaderSummary();
    renderNav();

    const c = ov.counts || {};
    if (ov.periodLabel) {
      const scopeNote = el("div", "panel__subtitle");
      scopeNote.style.marginBottom = "var(--space-3)";
      scopeNote.textContent = `Live metrics (${ov.periodLabel}) · Scoped strictly to ${
        (state.profileData && state.profileData.institute && state.profileData.institute.name) ||
        (state.user && state.user.institutionName) ||
        "your institution"
      }.`;
      viewRoot.appendChild(scopeNote);
    }

    const kpiGrid = el("div", "institute-kpi-grid");
    const kpis = [
      {
        label: "Awaiting Review",
        value: c.pendingReviewPosts || 0,
        hint: `${c.returnedPosts || 0} returned awaiting company edits (all time)`,
        tone: "lavender",
        view: "opportunities"
      },
      {
        label: "Approved Active",
        value: c.approvedActiveOpportunities || 0,
        hint: `${c.closingSoonOpportunities || 0} closing within 7d · ${c.pausedOpportunities || 0} paused · ${c.expiredOpportunities || 0} expired`,
        tone: "mint",
        view: "opportunities"
      },
      {
        label: "Applications & Placements",
        value: c.applicationsTotal || 0,
        hint: `${c.selectedPlacements || 0} selected · ${c.applicationsNeedingFollowUp || 0} stale (7d+ no update)`,
        tone: "",
        view: "applications"
      },
      {
        label: "Internships & Events",
        value: `${c.internshipsInProgress || 0} / ${c.internshipsCompleted || 0}`,
        hint: `Active / Completed internships · ${c.eventRequestsPending || 0} pending · ${c.eventRequestsAccepted || 0} accepted event(s)`,
        tone: "mint",
        view: "internships"
      }
    ];

    kpis.forEach((k) => {
      const card = el(
        "button",
        `institute-kpi-card ${k.tone ? `institute-kpi-card--${k.tone}` : ""}`
      );
      card.type = "button";
      card.style.cursor = "pointer";
      card.appendChild(el("span", "institute-kpi-card__label", k.label));
      card.appendChild(el("span", "institute-kpi-card__value", k.value));
      card.appendChild(el("span", "institute-kpi-card__hint", k.hint));
      card.addEventListener("click", () => navigate(k.view));
      kpiGrid.appendChild(card);
    });
    viewRoot.appendChild(kpiGrid);

    // Verification & Credentials Attention Bar (from Phase 1/2)
    if ((c.pendingMemberVerifications || 0) > 0 || (c.pendingCredentialReviews || 0) > 0) {
      const alertPanel = el("section", "panel");
      alertPanel.style.marginTop = "var(--space-5)";
      const hdr = el("div", "panel__header");
      const left = el("div");
      left.appendChild(el("h2", "panel__title", "Institutional Verification Actions"));
      left.appendChild(
        el(
          "p",
          "panel__subtitle",
          `${c.pendingMemberVerifications || 0} student/faculty account affiliation(s) and ${c.pendingCredentialReviews || 0} student document/certificate(s) are awaiting review.`
        )
      );
      hdr.appendChild(left);
      const actBtn = el("button", "btn btn--primary btn--sm", "Open Verification Queues");
      actBtn.type = "button";
      actBtn.addEventListener("click", () => {
        state.profileTab = c.pendingMemberVerifications > 0 ? "members" : "credentials";
        navigate("profile");
      });
      hdr.appendChild(actBtn);
      alertPanel.appendChild(hdr);
      viewRoot.appendChild(alertPanel);
    }

    const split = el("div", "institute-split-grid");
    split.style.marginTop = "var(--space-5)";

    // Left: Pending & Returned Company Submissions
    const revPanel = el("section", "panel");
    const revHdr = el("div", "panel__header");
    revHdr.appendChild(el("h2", "panel__title", "Company Posts Requiring Attention"));
    const revLink = el("button", "text-action", "Open Review Queue");
    revLink.type = "button";
    revLink.addEventListener("click", () => navigate("opportunities"));
    revHdr.appendChild(revLink);
    revPanel.appendChild(revHdr);

    const pendingAll = [
      ...(ov.pendingOpportunities || []).map((o) => ({ kind: "opportunities", item: o })),
      ...(ov.pendingTrainings || []).map((t) => ({ kind: "trainings", item: t }))
    ];
    if (pendingAll.length === 0 && (ov.returnedPosts || []).length === 0) {
      revPanel.appendChild(
        createEmptyState(
          "No pending or returned company posts",
          "When verified companies submit opportunities or training programs to your institution, they will appear here for review.",
          "Inspect All Posts",
          () => navigate("opportunities")
        )
      );
    } else {
      const list = el("ul", "company-list-compact");
      pendingAll.forEach(({ kind, item }) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", item.title));
        left.appendChild(
          el(
            "div",
            "panel__subtitle",
            `${item.companyName} · ${kind === "opportunities" ? item.type : "Training"} · Audience: ${(item.audience || []).join(", ")}`
          )
        );
        const right = el("div", "inline-actions");
        right.appendChild(statusPill("Pending"));
        const btn = el("button", "btn btn--primary btn--sm", "Review");
        btn.type = "button";
        btn.addEventListener("click", () => {
          state.oppTab = kind;
          navigate("opportunities");
        });
        right.appendChild(btn);
        li.appendChild(left);
        li.appendChild(right);
        list.appendChild(li);
      });
      (ov.returnedPosts || []).forEach((rp) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", rp.title));
        left.appendChild(el("div", "panel__subtitle", `${rp.companyName} · Awaiting company edits`));
        li.appendChild(left);
        li.appendChild(statusPill("Returned"));
        list.appendChild(li);
      });
      revPanel.appendChild(list);
    }
    split.appendChild(revPanel);

    // Right: Stale Applications & Internship Updates
    const appPanel = el("section", "panel");
    const appHdr = el("div", "panel__header");
    appHdr.appendChild(el("h2", "panel__title", "Placement Follow-ups & Internships"));
    const appLink = el("button", "text-action", "View Applications");
    appLink.type = "button";
    appLink.addEventListener("click", () => navigate("applications"));
    appHdr.appendChild(appLink);
    appPanel.appendChild(appHdr);

    if ((ov.staleApplications || []).length === 0 && (ov.recentPlacements || []).length === 0 && (ov.recentInternships || []).length === 0) {
      appPanel.appendChild(
        createEmptyState(
          "No placements or internship updates yet",
          "Selected student placements, applications awaiting recruiter review for 7+ days, and internship milestones will appear here.",
          "View Applications",
          () => navigate("applications")
        )
      );
    } else {
      const list = el("ul", "company-list-compact");
      (ov.staleApplications || []).forEach((a) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", `${a.studentName} — ${a.opportunityTitle}`));
        left.appendChild(
          el("div", "panel__subtitle", `${a.companyName} · ${a.daysSinceUpdate} day(s) without recruiter update`)
        );
        const right = el("div", "inline-actions");
        right.appendChild(statusPill(a.status));
        const fBtn = el("button", "btn btn--secondary btn--sm", "Follow up");
        fBtn.type = "button";
        fBtn.addEventListener("click", (e) => openFollowUpModal(a, e.currentTarget, renderOverviewView));
        right.appendChild(fBtn);
        li.appendChild(left);
        li.appendChild(right);
        list.appendChild(li);
      });
      (ov.recentPlacements || []).slice(0, 3).forEach((p) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", `${p.studentName} — ${p.opportunityTitle}`));
        left.appendChild(el("div", "panel__subtitle", `${p.companyName} · Placement selected`));
        li.appendChild(left);
        li.appendChild(statusPill(p.status));
        list.appendChild(li);
      });
      (ov.recentInternships || []).slice(0, 3).forEach((i) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", `${i.studentName} — ${i.title}`));
        left.appendChild(el("div", "panel__subtitle", `${i.companyName} · Internship progress`));
        li.appendChild(left);
        li.appendChild(statusPill(i.progressStatus));
        list.appendChild(li);
      });
      appPanel.appendChild(list);
    }
    split.appendChild(appPanel);

    // Second row: Faculty Collaborations & Events / Deadlines
    const facPanel = el("section", "panel");
    const facHdr = el("div", "panel__header");
    const facTitleWrap = el("div");
    facTitleWrap.appendChild(el("h2", "panel__title", "Faculty Collaborations & Events"));
    facTitleWrap.appendChild(
      el(
        "div",
        "panel__subtitle",
        `Faculty collaborations: ${c.facultyCollaborationsTotal || 0} (${c.facultyCollaborationsActive || 0} active/accepted) · Faculty opp/training activity: ${(c.facultyApplicationsCount || 0) + (c.facultyTrainingsCount || 0)} · Events: ${c.eventRequestsPending || 0} pending, ${c.eventRequestsAccepted || 0} accepted`
      )
    );
    facHdr.appendChild(facTitleWrap);
    const evLink = el("button", "text-action", "Manage Event Requests");
    evLink.type = "button";
    evLink.addEventListener("click", () => navigate("events"));
    facHdr.appendChild(evLink);
    facPanel.appendChild(facHdr);

    const comboItems = [
      ...(ov.eventRequestsAttention || []).map((e) => ({
        title: `Event: ${e.title}`,
        sub: `${e.companyName || e.company_name || ""} · ${formatDate(e.eventDate || e.event_date)}`,
        status: e.requestStatus || e.request_status,
        view: "events"
      })),
      ...(ov.recentFacultyCollaborations || []).map((fc) => ({
        title: `Collaboration: ${fc.title}`,
        sub: `${fc.facultyName || fc.faculty_name || ""} ↔ ${fc.companyName || fc.company_name || ""}`,
        status: fc.status,
        view: "collaborations"
      }))
    ];
    if (comboItems.length === 0) {
      facPanel.appendChild(
        createEmptyState(
          "No event requests or faculty collaborations yet",
          "Request a guest lecture, workshop, or seminar from a verified company, or monitor faculty-company collaborations here.",
          "Request an Event",
          () => {
            state.eventFormOpen = true;
            navigate("events");
          }
        )
      );
    } else {
      const list = el("ul", "company-list-compact");
      comboItems.slice(0, 6).forEach((it) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", it.title));
        left.appendChild(el("div", "panel__subtitle", it.sub));
        li.appendChild(left);
        const right = el("div", "inline-actions");
        right.appendChild(statusPill(it.status));
        const goBtn = el("button", "btn btn--ghost btn--sm", "Open");
        goBtn.type = "button";
        goBtn.addEventListener("click", () => navigate(it.view));
        right.appendChild(goBtn);
        li.appendChild(right);
        list.appendChild(li);
      });
      facPanel.appendChild(list);
    }
    split.appendChild(facPanel);

    // Deadlines & Closing Soon
    const dlPanel = el("section", "panel");
    const dlHdr = el("div", "panel__header");
    dlHdr.appendChild(el("h2", "panel__title", "Upcoming Deadlines & Closing Listings"));
    const dlLink = el("button", "text-action", "Notifications");
    dlLink.type = "button";
    dlLink.addEventListener("click", () => navigate("notifications"));
    dlHdr.appendChild(dlLink);
    dlPanel.appendChild(dlHdr);

    const deadlines = ov.upcomingDeadlines || [];
    if (deadlines.length === 0) {
      dlPanel.appendChild(
        createEmptyState(
          "No deadlines in the next 14 days",
          "Upcoming opportunity deadlines, training registration cutoffs, and scheduled events will appear here."
        )
      );
    } else {
      const list = el("ul", "company-list-compact");
      deadlines.slice(0, 6).forEach((d) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", d.title));
        left.appendChild(el("div", "panel__subtitle", `${d.kind}${d.subtitle ? ` · ${d.subtitle}` : ""}`));
        li.appendChild(left);
        const right = el("div", "inline-actions");
        right.appendChild(statusPill(formatDate(d.date)));
        const b = el("button", "btn btn--ghost btn--sm", "View");
        b.type = "button";
        b.addEventListener("click", () => navigate(d.targetView || "overview"));
        right.appendChild(b);
        li.appendChild(right);
        list.appendChild(li);
      });
      dlPanel.appendChild(list);
    }
    split.appendChild(dlPanel);

    viewRoot.appendChild(split);
  }

  function renderOverviewView() {
    renderRoute("overview");
  }

  // ---------- 2. OPPORTUNITY REVIEW & ROUTING ----------
  function openOpportunityReviewModal(kind, item, staffMembers, triggerEl) {
    const isOpp = kind === "opportunities";
    openModal(
      `Review ${isOpp ? "Opportunity" : "Training"}: ${item.title}`,
      (body) => {
        const detailsBox = el("div", "company-section-box company-section-box--lavender");
        detailsBox.style.marginBottom = "var(--space-4)";
        detailsBox.appendChild(el("h3", "company-section-box__title", "Submission Details"));
        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Company", item.companyName);
        addMetaItem(meta, "Type", isOpp ? item.type : item.programType || "Training");
        addMetaItem(meta, "Submitted", formatDateTime(item.createdAt));
        addMetaItem(meta, "Approval status", item.institutionApprovalStatus);
        addMetaItem(meta, "Lifecycle status", isOpp ? item.effectiveStatus : item.programStatus);
        addMetaItem(meta, "Delivery mode", `${item.deliveryMode}${item.location ? ` (${item.location})` : ""}`);
        addMetaItem(meta, "Intended audience (company)", (item.audience || []).join(", "));
        if (isOpp) {
          addMetaItem(meta, "Start date", formatDate(item.startDate));
          addMetaItem(meta, "Application deadline", formatDate(item.deadline));
          addMetaItem(meta, "Duration", item.duration);
          addMetaItem(meta, "Compensation", item.stipendOrSalary);
          addMetaItem(meta, "Capacity", item.capacity);
        } else {
          addMetaItem(meta, "Start / End", `${formatDate(item.startDate)} – ${formatDate(item.endDate)}`);
          addMetaItem(meta, "Registration deadline", formatDate(item.registrationDeadline));
          addMetaItem(meta, "Fee", item.priceDisplay);
          addMetaItem(meta, "Capacity", item.capacity);
        }
        addMetaItem(meta, "Assigned reviewer", item.assignedReviewerName || "Unassigned");
        detailsBox.appendChild(meta);

        const desc = el("p", "company-prose", item.description);
        desc.style.marginTop = "var(--space-2)";
        detailsBox.appendChild(desc);

        const elig = item.eligibility || {};
        const eligSummary = [];
        if ((elig.allowedDepartments || []).length) eligSummary.push(`Departments: ${elig.allowedDepartments.join(", ")}`);
        if ((elig.allowedPrograms || []).length) eligSummary.push(`Programs: ${elig.allowedPrograms.join(", ")}`);
        if ((elig.allowedStudyYears || []).length) eligSummary.push(`Study years: ${elig.allowedStudyYears.join(", ")}`);
        if ((elig.allowedDesignations || []).length) eligSummary.push(`Faculty designations: ${elig.allowedDesignations.join(", ")}`);
        if (elig.minCgpa !== null && elig.minCgpa !== undefined && elig.minCgpa !== "") eligSummary.push(`Min CGPA: ${elig.minCgpa}`);
        if (elig.backlogRule) eligSummary.push(`Backlogs: ${elig.backlogRule}`);
        if (elig.notes) eligSummary.push(`Criteria notes: ${elig.notes}`);
        if (eligSummary.length > 0) {
          const eDiv = el("div", "panel__subtitle");
          eDiv.textContent = `Eligibility criteria: ${eligSummary.join(" · ")}`;
          detailsBox.appendChild(eDiv);
        }
        if ((item.requiredSkills || []).length > 0) {
          const skWrap = el("div");
          skWrap.appendChild(el("strong", "", "Required skills: "));
          skWrap.appendChild(renderChips(item.requiredSkills, "chip--lavender"));
          detailsBox.appendChild(skWrap);
        }
        if ((item.requiredDocuments || []).length > 0) {
          const docWrap = el("div");
          docWrap.appendChild(el("strong", "", "Required documents: "));
          docWrap.appendChild(renderChips(item.requiredDocuments, "chip--mint"));
          detailsBox.appendChild(docWrap);
        }
        body.appendChild(detailsBox);

        // Reviewer assignment (opportunities)
        if (isOpp && Array.isArray(staffMembers) && staffMembers.length > 0) {
          const assignBox = el("div", "company-section-box");
          assignBox.style.marginBottom = "var(--space-4)";
          assignBox.appendChild(el("h3", "company-section-box__title", "Review Responsibility"));
          const row = el("div", "inline-actions");
          const sel = document.createElement("select");
          sel.className = "form-select";
          sel.style.maxWidth = "18rem";
          sel.setAttribute("aria-label", "Assign reviewer");
          staffMembers.forEach((st) => {
            const opt = document.createElement("option");
            opt.value = st.id;
            opt.textContent = st.staffDesignation ? `${st.fullName} (${st.staffDesignation})` : st.fullName;
            if (st.id === (item.assignedReviewerUserId || (state.user && state.user.id))) {
              opt.selected = true;
            }
            sel.appendChild(opt);
          });
          const assignBtn = el("button", "btn btn--secondary btn--sm", "Assign Reviewer");
          assignBtn.type = "button";
          assignBtn.addEventListener("click", async () => {
            try {
              const r = await apiFetch(`/api/institute/opportunities/${encodeURIComponent(item.id)}/assign`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reviewerUserId: sel.value })
              });
              showSuccess(r.message);
              closeModal();
              await handleRouteChange();
            } catch (err) {
              showError(err.message);
            }
          });
          row.appendChild(sel);
          row.appendChild(assignBtn);
          assignBox.appendChild(row);
          body.appendChild(assignBox);
        }

        // Decision & Routing Form
        const decisionBox = el("div", "company-section-box company-section-box--mint");
        decisionBox.style.marginBottom = "var(--space-4)";
        decisionBox.appendChild(el("h3", "company-section-box__title", "Decision & Audience Routing"));

        const errBox = el("div", "auth-alert auth-alert--error");
        errBox.hidden = true;
        decisionBox.appendChild(errBox);

        const audLabel = el("div", "form-label", "Approved Audience Access");
        decisionBox.appendChild(audLabel);
        const audGrid = el("div", "company-checkbox-grid");
        const currentAud = new Set((item.audience || ["student"]).map((a) => a.toLowerCase()));
        const stuCb = document.createElement("input");
        stuCb.type = "checkbox";
        stuCb.checked = currentAud.has("student");
        const facCb = document.createElement("input");
        facCb.type = "checkbox";
        facCb.checked = currentAud.has("faculty");
        [
          { cb: stuCb, text: "Students (student access)" },
          { cb: facCb, text: "Faculty (faculty access)" }
        ].forEach((row) => {
          const lbl = document.createElement("label");
          lbl.style.display = "flex";
          lbl.style.alignItems = "center";
          lbl.style.gap = "0.5rem";
          lbl.style.fontSize = "var(--text-sm)";
          lbl.appendChild(row.cb);
          lbl.appendChild(document.createTextNode(row.text));
          audGrid.appendChild(lbl);
        });
        decisionBox.appendChild(audGrid);

        // Institutional routing scope
        const curScope = item.routingScope || { campusWide: true, departments: [], programs: [], studyYears: [], facultyGroups: [] };
        const campusWrap = document.createElement("label");
        campusWrap.style.display = "flex";
        campusWrap.style.alignItems = "center";
        campusWrap.style.gap = "0.5rem";
        campusWrap.style.fontSize = "var(--text-sm)";
        campusWrap.style.fontWeight = "600";
        const campusCb = document.createElement("input");
        campusCb.type = "checkbox";
        campusCb.checked = curScope.campusWide !== false;
        campusWrap.appendChild(campusCb);
        campusWrap.appendChild(document.createTextNode("Route campus-wide (all eligible students/faculty in selected audience)"));
        decisionBox.appendChild(campusWrap);

        const scopeFields = el("div", "form-grid form-grid--2col");
        const deptPicker = createSearchableDepartmentPicker(
          "route-depts",
          "Restrict to Departments (search and select)",
          curScope.departments || [],
          state.knownDepartments || []
        );
        const progField = createFormField("route-progs", "Restrict to Courses / Programs", {
          value: (curScope.programs || []).join(", "),
          placeholder: "e.g. B.Tech / B.E., MCA"
        });
        const yearField = createFormField("route-years", "Restrict to Study Years", {
          value: (curScope.studyYears || []).join(", "),
          placeholder: "e.g. Third Year, Fourth Year"
        });
        const facGroupField = createFormField("route-fac", "Restrict to Faculty Groups / Designations", {
          value: (curScope.facultyGroups || []).join(", "),
          placeholder: "e.g. Associate Professor, Assistant Professor"
        });
        scopeFields.appendChild(deptPicker.wrap);
        scopeFields.appendChild(progField.wrap);
        scopeFields.appendChild(yearField.wrap);
        scopeFields.appendChild(facGroupField.wrap);

        const syncScopeDisabled = () => {
          const cw = campusCb.checked;
          deptPicker.setDisabled(cw);
          [progField.input, yearField.input, facGroupField.input].forEach((inp) => {
            inp.disabled = cw;
          });
        };
        campusCb.addEventListener("change", syncScopeDisabled);
        syncScopeDisabled();
        decisionBox.appendChild(scopeFields);

        const reasonField = createFormField("review-reason-input", "Review note / reason for return or rejection", {
          type: "textarea",
          rows: 3,
          fullWidth: true,
          value: item.reviewReason || "",
          placeholder: "Optional when approving; required (min 5 characters) when returning for edits, rejecting, pausing, or withdrawing."
        });
        decisionBox.appendChild(reasonField.wrap);

        const btnRow = el("div", "inline-actions");
        const submitReview = async (decision) => {
          errBox.hidden = true;
          setFieldError(reasonField.input, reasonField.err, "");
          const audience = [];
          if (stuCb.checked) audience.push("student");
          if (facCb.checked) audience.push("faculty");
          if (decision === "Approved" && audience.length === 0) {
            errBox.textContent = "Approved Audience Access is required: select Students, Faculty, or both before approving.";
            errBox.hidden = false;
            return;
          }
          const reasonVal = reasonField.input.value.trim();
          if (decision !== "Approved" && reasonVal.length < 5) {
            const msg = "Review note / reason is required (at least 5 characters) when returning or rejecting.";
            setFieldError(reasonField.input, reasonField.err, msg);
            errBox.textContent = msg;
            errBox.hidden = false;
            reasonField.input.focus();
            return;
          }
          const routingScope = campusCb.checked
            ? { campusWide: true, departments: [], programs: [], studyYears: [], facultyGroups: [] }
            : {
                campusWide: false,
                departments: deptPicker.getSelected(),
                programs: V.parseTagList(progField.input.value, 20),
                studyYears: V.parseTagList(yearField.input.value, 15),
                facultyGroups: V.parseTagList(facGroupField.input.value, 20)
              };

          try {
            const res = await apiFetch(`/api/institute/${kind}/${encodeURIComponent(item.id)}/review`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ decision, reason: reasonVal, audience, routingScope })
            });
            showSuccess(res.message);
            closeModal();
            await handleRouteChange();
          } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
        };

        const approveBtn = el("button", "btn btn--green btn--sm", "Approve & Route");
        approveBtn.type = "button";
        approveBtn.addEventListener("click", () => submitReview("Approved"));

        const returnBtn = el("button", "btn btn--secondary btn--sm", "Return for Edits");
        returnBtn.type = "button";
        returnBtn.addEventListener("click", () => submitReview("Returned"));

        const rejectBtn = el("button", "btn btn--ghost btn--sm", "Reject");
        rejectBtn.type = "button";
        rejectBtn.addEventListener("click", () => submitReview("Rejected"));

        btnRow.appendChild(approveBtn);
        btnRow.appendChild(returnBtn);
        btnRow.appendChild(rejectBtn);

        if (item.institutionApprovalStatus === "Approved") {
          const isPaused = isOpp ? item.effectiveStatus === "Paused" : !item.isActive;
          const runLifecycle = async (action) => {
            errBox.hidden = true;
            const reasonVal = reasonField.input.value.trim();
            if ((action === "pause" || action === "withdraw") && reasonVal.length < 5) {
              errBox.textContent = "Provide a recorded reason (at least 5 characters) when pausing or withdrawing.";
              errBox.hidden = false;
              return;
            }
            try {
              const res = await apiFetch(`/api/institute/${kind}/${encodeURIComponent(item.id)}/lifecycle`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, reason: reasonVal })
              });
              showSuccess(res.message);
              closeModal();
              await handleRouteChange();
            } catch (err) {
              errBox.textContent = err.message;
              errBox.hidden = false;
            }
          };

          if (isPaused) {
            const resumeBtn = el("button", "btn btn--primary btn--sm", "Resume Listing");
            resumeBtn.type = "button";
            resumeBtn.addEventListener("click", () => runLifecycle("resume"));
            btnRow.appendChild(resumeBtn);
          } else {
            const pauseBtn = el("button", "btn btn--secondary btn--sm", "Pause Approved Post");
            pauseBtn.type = "button";
            pauseBtn.addEventListener("click", () => runLifecycle("pause"));
            btnRow.appendChild(pauseBtn);
          }
          const withdrawBtn = el("button", "btn btn--ghost btn--sm", "Withdraw Post");
          withdrawBtn.type = "button";
          withdrawBtn.addEventListener("click", () => runLifecycle("withdraw"));
          btnRow.appendChild(withdrawBtn);
        }

        decisionBox.appendChild(btnRow);
        body.appendChild(decisionBox);

        // Status History
        const hist = item.statusHistory || [];
        if (hist.length > 0) {
          const histBox = el("div", "company-section-box");
          histBox.appendChild(el("h3", "company-section-box__title", "Review & Status History"));
          const ul = el("ul", "institute-timeline");
          hist.slice().reverse().forEach((h) => {
            const li = el("li", "institute-timeline__item");
            const top = el("div", "institute-timeline__head");
            top.appendChild(el("strong", "", `${h.approvalStatus || h.status} (${h.status || ""})`));
            top.appendChild(el("span", "panel__subtitle", `${h.actorName || h.actorRole || "System"} · ${formatDateTime(h.createdAt)}`));
            li.appendChild(top);
            if (h.note) li.appendChild(el("div", "", h.note));
            ul.appendChild(li);
          });
          histBox.appendChild(ul);
          body.appendChild(histBox);
        }
      },
      triggerEl,
      true
    );
  }

  async function renderOpportunityReview() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Opportunity Review");
      return;
    }

    const data = await apiFetch("/api/institute/posts");
    if (Array.isArray(data.departments)) state.knownDepartments = data.departments;
    const opportunities = data.opportunities || [];
    const trainings = data.trainings || [];
    const staffMembers = data.staffMembers || [];

    // Tabs: Company Opportunities vs Training Programs
    const tabBar = el("div", "institute-tabs");
    tabBar.setAttribute("role", "tablist");
    [
      { key: "opportunities", label: `Opportunities (${opportunities.length})` },
      { key: "trainings", label: `Training & Certification Programs (${trainings.length})` }
    ].forEach((tb) => {
      const btn = el("button", "institute-tab", tb.label);
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(state.oppTab === tb.key));
      btn.addEventListener("click", () => {
        state.oppTab = tb.key;
        renderOpportunityReviewView(data);
      });
      tabBar.appendChild(btn);
    });
    viewRoot.appendChild(tabBar);
    renderOpportunityReviewBody(data, opportunities, trainings, staffMembers);
  }

  function renderOpportunityReviewView(cachedData) {
    clearAlerts();
    viewRoot.innerHTML = "";
    const opportunities = cachedData.opportunities || [];
    const trainings = cachedData.trainings || [];
    const staffMembers = cachedData.staffMembers || [];

    const tabBar = el("div", "institute-tabs");
    tabBar.setAttribute("role", "tablist");
    [
      { key: "opportunities", label: `Opportunities (${opportunities.length})` },
      { key: "trainings", label: `Training & Certification Programs (${trainings.length})` }
    ].forEach((tb) => {
      const btn = el("button", "institute-tab", tb.label);
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(state.oppTab === tb.key));
      btn.addEventListener("click", () => {
        state.oppTab = tb.key;
        renderOpportunityReviewView(cachedData);
      });
      tabBar.appendChild(btn);
    });
    viewRoot.appendChild(tabBar);
    renderOpportunityReviewBody(cachedData, opportunities, trainings, staffMembers);
  }

  function renderOpportunityReviewBody(cachedData, opportunities, trainings, staffMembers) {
    const isOpp = state.oppTab === "opportunities";
    const sourceList = isOpp ? opportunities : trainings;

    const filterPanel = el("section", "panel");
    filterPanel.style.marginBottom = "var(--space-5)";
    const fBar = el("div", "institute-filter-bar institute-filter-bar--wide");

    const qField = createFormField("opp-f-q", "Search", {
      value: state.oppFilters.q,
      placeholder: "Title, company, skill..."
    });
    const uniqueCompanies = [...new Set(sourceList.map((i) => i.companyName).filter(Boolean))].sort();
    const compField = createFormField("opp-f-comp", "Company", {
      type: "select",
      options: [{ value: "", label: "All companies" }, ...uniqueCompanies.map((c) => ({ value: c, label: c }))],
      value: state.oppFilters.company
    });
    const typesList = isOpp
      ? (state.catalog && state.catalog.opportunityTypes) || []
      : (state.catalog && state.catalog.trainingCategories) || [];
    const typeField = createFormField("opp-f-type", "Type", {
      type: "select",
      options: [{ value: "", label: "All types" }, ...typesList.map((t) => ({ value: t, label: t }))],
      value: state.oppFilters.type
    });
    const audField = createFormField("opp-f-aud", "Audience", {
      type: "select",
      options: [
        { value: "", label: "All audiences" },
        { value: "student", label: "Students" },
        { value: "faculty", label: "Faculty" }
      ],
      value: state.oppFilters.audience
    });
    const deptField = createSearchableDepartmentFilter(
      "opp-f-dept",
      "Department",
      state.knownDepartments || [],
      state.oppFilters.department,
      () => applyFilter()
    );
    const stField = createFormField("opp-f-st", "Status", {
      type: "select",
      options: [
        { value: "", label: "All statuses" },
        { value: "Pending", label: "Pending Review" },
        { value: "Returned", label: "Returned" },
        { value: "Approved", label: "Approved" },
        { value: "Rejected", label: "Rejected" },
        { value: "Paused", label: "Paused" },
        { value: "Withdrawn", label: "Withdrawn" },
        { value: "Expired", label: "Expired" }
      ],
      value: state.oppFilters.status
    });

    fBar.appendChild(qField.wrap);
    fBar.appendChild(compField.wrap);
    fBar.appendChild(typeField.wrap);
    fBar.appendChild(audField.wrap);
    fBar.appendChild(deptField.wrap);
    fBar.appendChild(stField.wrap);
    filterPanel.appendChild(fBar);

    const fBar2 = el("div", "institute-filter-bar");
    const modeField = createFormField("opp-f-mode", "Mode / Location", {
      value: state.oppFilters.mode,
      placeholder: "Hybrid, Remote, Bengaluru..."
    });
    const dlField = createFormField("opp-f-dl", "Deadline", {
      type: "select",
      options: [
        { value: "", label: "Any deadline" },
        { value: "closing_7d", label: "Closing within 7 days" },
        { value: "open", label: "Open (not expired)" },
        { value: "expired", label: "Expired" }
      ],
      value: state.oppFilters.deadline
    });
    const resetWrap = el("div", "form-field");
    resetWrap.style.justifyContent = "flex-end";
    const resetBtn = el("button", "btn btn--ghost btn--sm", "Clear Filters");
    resetBtn.type = "button";
    resetBtn.addEventListener("click", () => {
      state.oppFilters = { q: "", company: "", type: "", audience: "", department: "", status: "", mode: "", deadline: "" };
      renderOpportunityReviewView(cachedData);
    });
    resetWrap.appendChild(resetBtn);
    fBar2.appendChild(modeField.wrap);
    fBar2.appendChild(dlField.wrap);
    fBar2.appendChild(resetWrap);
    filterPanel.appendChild(fBar2);

    const listContainer = el("div", "queue-list");
    const applyFilter = () => {
      state.oppFilters = {
        q: qField.input.value.trim(),
        company: compField.input.value,
        type: typeField.input.value,
        audience: audField.input.value,
        department: deptField.input.value.trim(),
        status: stField.input.value,
        mode: modeField.input.value.trim(),
        deadline: dlField.input.value
      };
      renderFilteredPosts();
    };
    [qField.input, modeField.input].forEach((i) => i.addEventListener("input", applyFilter));
    [compField.input, typeField.input, audField.input, stField.input, dlField.input].forEach((i) =>
      i.addEventListener("change", applyFilter)
    );

    const renderFilteredPosts = () => {
      listContainer.innerHTML = "";
      const f = state.oppFilters;
      const nowMs = Date.now();
      const weekMs = nowMs + 7 * 86400000;
      const filtered = sourceList.filter((item) => {
        if (f.q) {
          const needle = f.q.toLowerCase();
          const hay = `${item.title} ${item.companyName} ${item.description} ${(item.requiredSkills || item.topics || []).join(" ")}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        if (f.company && item.companyName !== f.company) return false;
        if (f.type && String(isOpp ? item.type : item.programType || "").toLowerCase() !== f.type.toLowerCase()) return false;
        if (f.audience && !(item.audience || []).map((a) => a.toLowerCase()).includes(f.audience.toLowerCase())) return false;
        if (f.department) {
          const needle = f.department.toLowerCase();
          const elig = item.eligibility || {};
          const scope = item.routingScope || {};
          const pool = [
            ...(elig.allowedDepartments || []),
            ...(elig.allowedPrograms || []),
            ...(scope.departments || []),
            ...(scope.programs || [])
          ];
          if (pool.length > 0 && !pool.some((x) => String(x).toLowerCase().includes(needle))) return false;
        }
        if (f.status) {
          const stLow = f.status.toLowerCase();
          const matchApproval = String(item.institutionApprovalStatus || "").toLowerCase() === stLow;
          const matchLife = String(isOpp ? item.effectiveStatus : item.programStatus || "").toLowerCase() === stLow;
          if (!matchApproval && !matchLife) return false;
        }
        if (f.mode) {
          const mNeed = f.mode.toLowerCase();
          if (!`${item.deliveryMode} ${item.location || ""}`.toLowerCase().includes(mNeed)) return false;
        }
        if (f.deadline) {
          const dlStr = isOpp ? item.deadline : item.registrationDeadline;
          const ms = dlStr ? Date.parse(dlStr) : NaN;
          if (f.deadline === "expired" && !item.deadlinePassed) return false;
          if (f.deadline === "open" && item.deadlinePassed) return false;
          if (f.deadline === "closing_7d" && (Number.isNaN(ms) || ms < nowMs || ms > weekMs)) return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        listContainer.appendChild(
          createEmptyState(
            sourceList.length === 0 ? `No company ${isOpp ? "opportunities" : "training programs"} submitted yet` : "No posts match your current filters",
            sourceList.length === 0
              ? "Verified companies select your institution when submitting posts for institutional approval."
              : "Adjust or clear your filter criteria to see more submissions.",
            sourceList.length > 0 ? "Clear Filters" : null,
            sourceList.length > 0 ? () => resetBtn.click() : null
          )
        );
        return;
      }

      filtered.forEach((item) => {
        const card = el("article", "data-card");
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("h3", "data-card__title", item.title));
        left.appendChild(
          el(
            "p",
            "data-card__subtitle",
            `${item.companyName} · ${isOpp ? item.type : item.programType || "Training"} · Audience: ${(item.audience || []).join(", ")}`
          )
        );
        const badges = el("div", "inline-actions");
        badges.appendChild(statusPill(item.institutionApprovalStatus));
        if (isOpp && item.effectiveStatus) badges.appendChild(statusPill(item.effectiveStatus));
        if (!isOpp && item.programStatus) badges.appendChild(statusPill(item.programStatus));
        top.appendChild(left);
        top.appendChild(badges);
        card.appendChild(top);

        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Mode / Location", `${item.deliveryMode}${item.location ? ` (${item.location})` : ""}`);
        addMetaItem(meta, isOpp ? "Deadline" : "Reg. Deadline", formatDate(isOpp ? item.deadline : item.registrationDeadline));
        addMetaItem(meta, "Submitted", formatDate(item.createdAt));
        addMetaItem(meta, "Reviewer", item.assignedReviewerName || "Unassigned");
        if (item.routingScope && !item.routingScope.campusWide) {
          const sc = item.routingScope;
          const parts = [];
          if (sc.departments.length) parts.push(`Depts: ${sc.departments.join(", ")}`);
          if (sc.programs.length) parts.push(`Programs: ${sc.programs.join(", ")}`);
          if (sc.studyYears.length) parts.push(`Years: ${sc.studyYears.join(", ")}`);
          if (sc.facultyGroups.length) parts.push(`Faculty: ${sc.facultyGroups.join(", ")}`);
          addMetaItem(meta, "Routed to", parts.join(" · ") || "Scoped");
        } else if (item.institutionApprovalStatus === "Approved") {
          addMetaItem(meta, "Routed to", "Campus-wide (eligible audience)");
        }
        if (isOpp) {
          addMetaItem(meta, "Applications", `${item.applicationCount || 0}`);
        } else {
          addMetaItem(meta, "Fee / Seats", `${item.priceDisplay} · ${item.registeredCount || 0}${item.capacity ? ` / ${item.capacity}` : ""} registered`);
        }
        card.appendChild(meta);

        if (item.reviewReason) {
          const note = el("div", "notice-banner notice-banner--lavender");
          note.textContent = `Review note: ${item.reviewReason}`;
          card.appendChild(note);
        }

        const actions = el("div", "inline-actions");
        const revBtn = el("button", "btn btn--primary btn--sm", "Review & Manage Routing");
        revBtn.type = "button";
        revBtn.addEventListener("click", (e) =>
          openOpportunityReviewModal(state.oppTab, item, staffMembers, e.currentTarget)
        );
        actions.appendChild(revBtn);
        card.appendChild(actions);

        listContainer.appendChild(card);
      });
    };

    viewRoot.appendChild(filterPanel);
    viewRoot.appendChild(listContainer);
    renderFilteredPosts();
  }

  // ---------- 3. STUDENT APPLICATIONS & PLACEMENTS ----------
  function openFollowUpModal(app, triggerEl, onSaved) {
    openModal(
      `Send Recruiter Follow-up — ${app.studentName}`,
      (body) => {
        const info = el("div", "company-section-box company-section-box--lavender");
        info.style.marginBottom = "var(--space-4)";
        info.appendChild(el("p", "company-prose", `Opportunity: ${app.opportunityTitle} (${app.companyName})`));
        info.appendChild(el("p", "company-prose", `Current recruiter status: ${app.status} · Last updated: ${formatDateTime(app.updatedAt || app.submittedAt)} (${app.daysSinceUpdate} day(s) ago)`));
        info.appendChild(
          el(
            "p",
            "panel__subtitle",
            "Note: Institutional follow-ups notify the recruiter for a status update. Institution staff cannot overwrite company recruitment decisions."
          )
        );
        body.appendChild(info);

        const errBox = el("div", "auth-alert auth-alert--error");
        errBox.hidden = true;
        body.appendChild(errBox);

        const noteField = createFormField("followup-note", "Follow-up message to company recruiter", {
          type: "textarea",
          rows: 3,
          required: true,
          fullWidth: true,
          placeholder: "e.g. Requesting an updated interview or shortlisting timeline for our eligible applicant."
        });
        body.appendChild(noteField.wrap);

        const btn = el("button", "btn btn--primary btn--sm", "Send Follow-up Notification");
        btn.type = "button";
        btn.addEventListener("click", async () => {
          errBox.hidden = true;
          setFieldError(noteField.input, noteField.err, "");
          const noteVal = noteField.input.value.trim();
          if (noteVal.length < 5) {
            const msg = "Follow-up message is required (enter at least 5 characters explaining what update you need).";
            setFieldError(noteField.input, noteField.err, msg);
            errBox.textContent = msg;
            errBox.hidden = false;
            noteField.input.focus();
            return;
          }
          try {
            const res = await apiFetch(`/api/institute/applications/${encodeURIComponent(app.id)}/follow-up`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ note: noteVal })
            });
            showSuccess(res.message);
            closeModal();
            if (onSaved) await onSaved();
          } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
        });
        body.appendChild(btn);
      },
      triggerEl
    );
  }

  function openApplicationHistoryModal(app, triggerEl) {
    openModal(
      `Application Record — ${app.studentName}`,
      (body) => {
        const meta = el("div", "meta-grid");
        meta.style.marginBottom = "var(--space-4)";
        addMetaItem(meta, "Student", `${app.studentName} (${app.enrollmentNumber || "No roll"})`);
        addMetaItem(meta, "Department / Program", `${app.department}${app.program ? ` · ${app.program}` : ""}`);
        addMetaItem(meta, "Company", app.companyName);
        addMetaItem(meta, "Opportunity", `${app.opportunityTitle} (${app.opportunityType})`);
        addMetaItem(meta, "Recruiter status", app.status);
        if (app.interviewStage) addMetaItem(meta, "Interview stage", app.interviewStage);
        if (app.interviewDate) addMetaItem(meta, "Interview date", formatDateTime(app.interviewDate));
        if (app.interviewNotes) addMetaItem(meta, "Interview notes", app.interviewNotes);
        if (app.linkedInternship) addMetaItem(meta, "Internship tracking", app.linkedInternship.progressStatus);
        body.appendChild(meta);

        const hBox = el("div", "company-section-box");
        hBox.style.marginBottom = "var(--space-4)";
        hBox.appendChild(el("h3", "company-section-box__title", "Shared Application Status History"));
        const ul = el("ul", "institute-timeline");
        (app.statusHistory || []).forEach((h) => {
          const li = el("li", "institute-timeline__item");
          const top = el("div", "institute-timeline__head");
          top.appendChild(el("strong", "", h.status));
          top.appendChild(el("span", "panel__subtitle", `${h.actorName || h.actorRole || h.updatedByRole || "System"} · ${formatDateTime(h.createdAt || h.updatedAt)}`));
          li.appendChild(top);
          if (h.note) li.appendChild(el("div", "", h.note));
          ul.appendChild(li);
        });
        hBox.appendChild(ul);
        body.appendChild(hBox);

        if ((app.followUpLogs || []).length > 0) {
          const fBox = el("div", "company-section-box company-section-box--lavender");
          fBox.appendChild(el("h3", "company-section-box__title", "Institutional Follow-up Reminders"));
          const fUl = el("ul", "institute-timeline");
          app.followUpLogs.forEach((f) => {
            const li = el("li", "institute-timeline__item");
            const top = el("div", "institute-timeline__head");
            top.appendChild(el("strong", "", f.actorName || "Institution Staff"));
            top.appendChild(el("span", "panel__subtitle", formatDateTime(f.createdAt)));
            li.appendChild(top);
            li.appendChild(el("div", "", f.note));
            fUl.appendChild(li);
          });
          fBox.appendChild(fUl);
          body.appendChild(fBox);
        }
      },
      triggerEl
    );
  }

  async function renderApplications() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Student Applications & Placements");
      return;
    }
    const data = await apiFetch("/api/institute/applications");
    const apps = data.applications || [];
    const summary = data.summary || {};

    const kpis = el("div", "institute-kpi-grid");
    kpis.style.marginBottom = "var(--space-5)";
    const selectedCnt = (summary.byStatus && summary.byStatus.Selected) || 0;
    const interviewCnt = ((summary.byStatus && summary.byStatus.Shortlisted) || 0) + ((summary.byStatus && summary.byStatus.Interview) || 0);
    [
      { label: "Total Applications", value: summary.total || 0, hint: "Shared institution student applications", tone: "lavender" },
      { label: "Selected / Placed", value: selectedCnt, hint: "Recruiter-confirmed selections", tone: "mint" },
      { label: "Shortlisted / Interview", value: interviewCnt, hint: "Active recruitment pipeline", tone: "" },
      { label: "Needing Follow-up", value: summary.staleCount || 0, hint: "Unchanged 7+ days in Applied/Under Review", tone: "lavender" }
    ].forEach((k) => {
      const c = el("div", `institute-kpi-card ${k.tone ? `institute-kpi-card--${k.tone}` : ""}`);
      c.appendChild(el("span", "institute-kpi-card__label", k.label));
      c.appendChild(el("span", "institute-kpi-card__value", k.value));
      c.appendChild(el("span", "institute-kpi-card__hint", k.hint));
      kpis.appendChild(c);
    });
    viewRoot.appendChild(kpis);

    // Filter Bar
    const filterPanel = el("section", "panel");
    filterPanel.style.marginBottom = "var(--space-5)";
    const fBar = el("div", "institute-filter-bar institute-filter-bar--wide");
    const uniqueDepts = [...new Set(apps.map((a) => a.department).filter(Boolean))].sort();
    const uniqueComps = [...new Set(apps.map((a) => a.companyName).filter(Boolean))].sort();
    const uniqueOpps = [...new Map(apps.map((a) => [a.opportunityId, a.opportunityTitle])).entries()];

    const qF = createFormField("app-f-q", "Student / Search", { value: state.appFilters.q, placeholder: "Name, roll no, email..." });
    const dF = createSearchableDepartmentFilter("app-f-dept", "Department", uniqueDepts, state.appFilters.department, () => onFilter());
    const cF = createFormField("app-f-comp", "Company", {
      type: "select",
      options: [{ value: "", label: "All companies" }, ...uniqueComps.map((c) => ({ value: c, label: c }))],
      value: state.appFilters.company
    });
    const oF = createFormField("app-f-opp", "Opportunity", {
      type: "select",
      options: [{ value: "", label: "All opportunities" }, ...uniqueOpps.map(([id, t]) => ({ value: id, label: t }))],
      value: state.appFilters.opportunityId
    });
    const sF = createFormField("app-f-st", "Status", {
      type: "select",
      options: [{ value: "", label: "All statuses" }, ...((state.catalog && state.catalog.applicationStatuses) || ["Applied", "Under Review", "Shortlisted", "Interview", "Selected", "Rejected"]).map((s) => ({ value: s, label: s }))],
      value: state.appFilters.status
    });
    const pF = createFormField("app-f-period", "Time Period", {
      type: "select",
      options: [
        { value: "all", label: "All time" },
        { value: "7d", label: "Last 7 days" },
        { value: "30d", label: "Last 30 days" },
        { value: "90d", label: "Last 90 days" }
      ],
      value: state.appFilters.period
    });

    fBar.appendChild(qF.wrap);
    fBar.appendChild(dF.wrap);
    fBar.appendChild(cF.wrap);
    fBar.appendChild(oF.wrap);
    fBar.appendChild(sF.wrap);
    fBar.appendChild(pF.wrap);
    filterPanel.appendChild(fBar);

    const fBar2 = el("div", "institute-filter-bar");
    const outF = createFormField("app-f-outcome", "Outcome / Follow-up", {
      type: "select",
      options: [
        { value: "", label: "All outcomes" },
        { value: "selected", label: "Selected" },
        { value: "placed_internship", label: "Internship Initiated" },
        { value: "stale", label: "Stale (7+ days no update)" },
        { value: "rejected", label: "Rejected" }
      ],
      value: state.appFilters.outcome
    });
    fBar2.appendChild(outF.wrap);
    filterPanel.appendChild(fBar2);
    viewRoot.appendChild(filterPanel);

    const tablePanel = el("section", "panel");
    const renderTable = () => {
      tablePanel.innerHTML = "";
      const f = state.appFilters;
      const cutoff =
        f.period === "7d"
          ? Date.now() - 7 * 86400000
          : f.period === "30d"
            ? Date.now() - 30 * 86400000
            : f.period === "90d"
              ? Date.now() - 90 * 86400000
              : 0;

      const filtered = apps.filter((a) => {
        if (f.q) {
          const need = f.q.toLowerCase();
          if (!`${a.studentName} ${a.enrollmentNumber} ${a.studentEmail} ${a.program}`.toLowerCase().includes(need)) return false;
        }
        if (f.department && !String(a.department || "").toLowerCase().includes(f.department.toLowerCase())) return false;
        if (f.company && a.companyName !== f.company) return false;
        if (f.opportunityId && a.opportunityId !== f.opportunityId) return false;
        if (f.status && a.status !== f.status) return false;
        if (cutoff && Date.parse(a.submittedAt || a.updatedAt || 0) < cutoff) return false;
        if (f.outcome === "selected" && a.status !== "Selected") return false;
        if (f.outcome === "placed_internship" && !a.linkedInternship) return false;
        if (f.outcome === "stale" && !a.isStale) return false;
        if (f.outcome === "rejected" && a.status !== "Rejected") return false;
        return true;
      });

      if (filtered.length === 0) {
        tablePanel.appendChild(
          createEmptyState(
            apps.length === 0 ? "No student applications recorded yet" : "No applications match the active filters",
            apps.length === 0
              ? "Once students apply to institution-approved opportunities, their shared application and placement progress appears here."
              : "Clear or adjust your filters to inspect other student applications."
          )
        );
        return;
      }

      const wrap = el("div", "institute-table-wrap");
      const table = el("table", "institute-table institute-table--responsive");
      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      ["Student", "Department & Program", "Company & Opportunity", "Recruiter Status", "Outcome / Internship", "Actions"].forEach((h) => {
        hr.appendChild(el("th", "", h));
      });
      thead.appendChild(hr);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      filtered.forEach((a) => {
        const tr = document.createElement("tr");

        const tdStu = document.createElement("td");
        tdStu.setAttribute("data-label", "Student");
        tdStu.appendChild(el("strong", "", a.studentName));
        tdStu.appendChild(el("div", "panel__subtitle", a.enrollmentNumber || a.studentEmail));
        tr.appendChild(tdStu);

        const tdDept = document.createElement("td");
        tdDept.setAttribute("data-label", "Department & Program");
        tdDept.appendChild(el("div", "", a.department || "—"));
        tdDept.appendChild(el("div", "panel__subtitle", [a.program, a.studyYear].filter(Boolean).join(" · ") || "—"));
        tr.appendChild(tdDept);

        const tdOpp = document.createElement("td");
        tdOpp.setAttribute("data-label", "Company & Opportunity");
        tdOpp.appendChild(el("strong", "", a.opportunityTitle));
        tdOpp.appendChild(el("div", "panel__subtitle", `${a.companyName} · ${a.opportunityType}`));
        tr.appendChild(tdOpp);

        const tdSt = document.createElement("td");
        tdSt.setAttribute("data-label", "Recruiter Status");
        tdSt.appendChild(statusPill(a.status));
        if (a.interviewStage) {
          tdSt.appendChild(el("div", "panel__subtitle", `Stage: ${a.interviewStage}`));
        }
        tdSt.appendChild(
          el("div", "panel__subtitle", `Updated ${formatDate(a.updatedAt || a.submittedAt)}${a.isStale ? " (Stale)" : ""}`)
        );
        tr.appendChild(tdSt);

        const tdOut = document.createElement("td");
        tdOut.setAttribute("data-label", "Outcome / Internship");
        if (a.linkedInternship) {
          tdOut.appendChild(statusPill(a.linkedInternship.progressStatus));
          tdOut.appendChild(el("div", "panel__subtitle", "Internship tracked"));
        } else {
          tdOut.textContent = a.status === "Selected" ? "Selected (awaiting internship record)" : "—";
        }
        tr.appendChild(tdOut);

        const tdAct = document.createElement("td");
        tdAct.setAttribute("data-label", "Actions");
        const actBox = el("div", "inline-actions");
        const histBtn = el("button", "btn btn--secondary btn--sm", "History");
        histBtn.type = "button";
        histBtn.addEventListener("click", (e) => openApplicationHistoryModal(a, e.currentTarget));
        const fuBtn = el("button", "btn btn--ghost btn--sm", "Follow up");
        fuBtn.type = "button";
        fuBtn.addEventListener("click", (e) => openFollowUpModal(a, e.currentTarget, () => handleRouteChange()));
        actBox.appendChild(histBtn);
        actBox.appendChild(fuBtn);
        tdAct.appendChild(actBox);
        tr.appendChild(tdAct);

        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      tablePanel.appendChild(wrap);
    };

    const onFilter = () => {
      state.appFilters = {
        q: qF.input.value.trim(),
        department: dF.input.value,
        company: cF.input.value,
        opportunityId: oF.input.value,
        status: sF.input.value,
        period: pF.input.value,
        outcome: outF.input.value
      };
      renderTable();
    };
    qF.input.addEventListener("input", onFilter);
    [dF.input, cF.input, oF.input, sF.input, pF.input, outF.input].forEach((i) => i.addEventListener("change", onFilter));

    viewRoot.appendChild(tablePanel);
    renderTable();
  }

  // ---------- 4. INTERNSHIPS ----------
  async function renderInternships() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Internship Monitoring");
      return;
    }
    const data = await apiFetch("/api/institute/internships");
    const list = data.internships || [];

    const filterPanel = el("section", "panel");
    filterPanel.style.marginBottom = "var(--space-5)";
    const fBar = el("div", "institute-filter-bar");
    const uniqueDepts = [...new Set(list.map((i) => i.department).filter(Boolean))].sort();
    const uniqueComps = [...new Set(list.map((i) => i.companyName).filter(Boolean))].sort();
    const qF = createFormField("int-f-q", "Search", { value: state.internFilters.q, placeholder: "Student, role, mentor..." });
    const dF = createSearchableDepartmentFilter("int-f-dept", "Department", uniqueDepts, state.internFilters.department, () => onFilter());
    const cF = createFormField("int-f-comp", "Company", {
      type: "select",
      options: [{ value: "", label: "All companies" }, ...uniqueComps.map((c) => ({ value: c, label: c }))],
      value: state.internFilters.company
    });
    const sF = createFormField("int-f-st", "Progress Status", {
      type: "select",
      options: [
        { value: "", label: "All statuses" },
        ...((state.catalog && state.catalog.internshipProgressStatuses) || ["Active", "In Progress", "Milestone Review", "Completed", "Withdrawn"]).map((s) => ({ value: s, label: s }))
      ],
      value: state.internFilters.status
    });
    fBar.appendChild(qF.wrap);
    fBar.appendChild(dF.wrap);
    fBar.appendChild(cF.wrap);
    fBar.appendChild(sF.wrap);
    filterPanel.appendChild(fBar);
    viewRoot.appendChild(filterPanel);

    const outWrap = el("div", "queue-list");
    const renderCards = () => {
      outWrap.innerHTML = "";
      const f = state.internFilters;
      const filtered = list.filter((i) => {
        if (f.q && !`${i.studentName} ${i.enrollmentNumber} ${i.title} ${i.companyName} ${i.mentorName || ""}`.toLowerCase().includes(f.q.toLowerCase())) return false;
        if (f.department && !String(i.department || "").toLowerCase().includes(f.department.toLowerCase())) return false;
        if (f.company && i.companyName !== f.company) return false;
        if (f.status && i.progressStatus !== f.status) return false;
        return true;
      });

      if (filtered.length === 0) {
        outWrap.appendChild(
          createEmptyState(
            list.length === 0 ? "No student internships recorded yet" : "No internships match the current filters",
            "Internships appear from the shared records created when companies initiate tracking for selected student applicants."
          )
        );
        return;
      }

      filtered.forEach((i) => {
        const card = el("article", "data-card");
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("h3", "data-card__title", `${i.studentName} — ${i.title}`));
        left.appendChild(
          el("p", "data-card__subtitle", [i.companyName, i.department, i.program].filter(Boolean).join(" · "))
        );
        top.appendChild(left);
        top.appendChild(statusPill(i.progressStatus));
        card.appendChild(top);

        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Enrollment", i.enrollmentNumber);
        addMetaItem(meta, "Application status", i.applicationStatus || "Selected");
        addMetaItem(meta, "Dates", `${formatDate(i.startDate)} – ${formatDate(i.endDate)}`);
        addMetaItem(meta, "Mode / Location", `${i.deliveryMode}${i.location ? ` (${i.location})` : ""}`);
        addMetaItem(meta, "Mentor", i.mentorName ? `${i.mentorName}${i.mentorTitle ? ` (${i.mentorTitle})` : ""}` : "Not assigned");
        if (i.completedAt) addMetaItem(meta, "Completed", formatDate(i.completedAt));
        card.appendChild(meta);

        if (i.completionSummary) {
          const sum = el("div", "notice-banner notice-banner--mint");
          sum.textContent = `Completion record: ${i.completionSummary}`;
          card.appendChild(sum);
        }

        if ((i.feedback || []).length > 0) {
          const fbBox = el("div", "company-section-box");
          fbBox.appendChild(el("h4", "company-section-box__title", `Mentor Feedback (${i.feedback.length})`));
          i.feedback.forEach((fb) => {
            const p = el("p", "company-prose", `${fb.authorName || "Mentor"} (${formatDate(fb.createdAt)}): ${fb.comment}`);
            fbBox.appendChild(p);
          });
          card.appendChild(fbBox);
        }
        outWrap.appendChild(card);
      });
    };

    const onFilter = () => {
      state.internFilters = {
        q: qF.input.value.trim(),
        department: dF.input.value,
        company: cF.input.value,
        status: sF.input.value
      };
      renderCards();
    };
    qF.input.addEventListener("input", onFilter);
    [dF.input, cF.input, sF.input].forEach((x) => x.addEventListener("change", onFilter));

    viewRoot.appendChild(outWrap);
    renderCards();
  }

  // ---------- 5. FACULTY ACTIVITIES ----------
  async function renderFacultyActivities() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Faculty Activities");
      return;
    }
    const data = await apiFetch("/api/institute/faculty-activities");
    const apps = data.facultyApplications || [];
    const trainings = data.facultyTrainings || [];
    const collabs = data.facultyCollaborations || [];
    const engs = data.facultyEngagements || [];

    const notice = el("div", "notice-banner notice-banner--lavender");
    notice.style.marginBottom = "var(--space-5)";
    notice.textContent = "Faculty activity records are isolated to your institution and kept separate from student records by default.";
    viewRoot.appendChild(notice);

    const allDepts = [
      ...new Set(
        [...apps, ...trainings, ...collabs, ...engs].map((x) => x.department).filter(Boolean)
      )
    ].sort();
    const allComps = [
      ...new Set(
        [...apps, ...trainings, ...collabs, ...engs].map((x) => x.companyName || x.company_name).filter(Boolean)
      )
    ].sort();

    const filterPanel = el("section", "panel");
    filterPanel.style.marginBottom = "var(--space-5)";
    const fBar = el("div", "institute-filter-bar institute-filter-bar--wide");
    const qF = createFormField("fac-f-q", "Faculty / Title", { value: state.facFilters.q, placeholder: "Name, topic, title..." });
    const dF = createSearchableDepartmentFilter("fac-f-dept", "Department", allDepts, state.facFilters.department, () => onFilter());
    const cF = createFormField("fac-f-comp", "Company", {
      type: "select",
      options: [{ value: "", label: "All companies" }, ...allComps.map((c) => ({ value: c, label: c }))],
      value: state.facFilters.company
    });
    const tF = createFormField("fac-f-type", "Activity Type", {
      type: "select",
      options: [
        { value: "all", label: "All faculty activities" },
        { value: "collaborations", label: "Collaborations" },
        { value: "engagements", label: "Projects / Industrial Training / Mentorship" },
        { value: "trainings", label: "FDPs & Workshops" },
        { value: "applications", label: "Opportunity Applications" }
      ],
      value: state.facFilters.activityType
    });
    const sF = createFormField("fac-f-st", "Status", { value: state.facFilters.status, placeholder: "Pending, Accepted, Completed..." });
    const pF = createFormField("fac-f-period", "Period", {
      type: "select",
      options: [
        { value: "all", label: "All dates" },
        { value: "30d", label: "Last 30 days" },
        { value: "90d", label: "Last 90 days" }
      ],
      value: state.facFilters.period
    });
    fBar.appendChild(qF.wrap);
    fBar.appendChild(dF.wrap);
    fBar.appendChild(cF.wrap);
    fBar.appendChild(tF.wrap);
    fBar.appendChild(sF.wrap);
    fBar.appendChild(pF.wrap);
    filterPanel.appendChild(fBar);
    viewRoot.appendChild(filterPanel);

    const listWrap = el("div", "queue-list");
    const renderItems = () => {
      listWrap.innerHTML = "";
      const f = state.facFilters;
      const cutoff = f.period === "30d" ? Date.now() - 30 * 86400000 : f.period === "90d" ? Date.now() - 90 * 86400000 : 0;

      const unified = [
        ...collabs.map((c) => ({
          kind: "collaborations",
          badge: `Collaboration (${c.collaborationType || c.collaboration_type})`,
          title: c.title,
          facultyName: c.facultyName || c.faculty_name,
          department: c.department,
          designation: c.designation,
          companyName: c.companyName || c.company_name,
          status: c.status,
          date: c.updatedAt || c.createdAt,
          detail: `${c.initiatedByRole === "company" ? "Company → Faculty" : "Faculty → Company"}${c.proposedStartDate ? ` · Start: ${formatDate(c.proposedStartDate)}` : ""}`
        })),
        ...engs.map((e) => ({
          kind: "engagements",
          badge: `Engagement (${e.engagementType || e.engagement_type})`,
          title: e.title,
          facultyName: e.facultyName,
          department: e.department,
          designation: e.designation,
          companyName: e.companyName,
          status: e.progressStatus || e.progress_status,
          date: e.updatedAt || e.createdAt,
          detail: `${e.deliveryMode || ""}${e.completionSummary ? ` · Completion: ${e.completionSummary}` : ""}`
        })),
        ...trainings.map((t) => ({
          kind: "trainings",
          badge: `FDP / Training (${t.programType || "Training"})`,
          title: t.trainingTitle || t.training_title,
          facultyName: t.facultyName || t.faculty_name,
          department: t.department,
          designation: t.designation,
          companyName: t.companyName || t.company_name,
          status: t.status,
          date: t.updatedAt || t.registeredAt,
          detail: `${t.startDate ? `${formatDate(t.startDate)} – ${formatDate(t.endDate)}` : "Registered"}${t.completionSummary ? ` · ${t.completionSummary}` : ""}`
        })),
        ...apps.map((a) => ({
          kind: "applications",
          badge: `Opportunity (${a.opportunityType || a.opportunity_type})`,
          title: a.opportunityTitle || a.opportunity_title,
          facultyName: a.facultyName || a.faculty_name,
          department: a.department,
          designation: a.designation,
          companyName: a.companyName || a.company_name,
          status: a.status,
          date: a.updatedAt || a.submittedAt,
          detail: a.proposedContribution || "Faculty opportunity application"
        }))
      ].filter((item) => {
        if (f.activityType !== "all" && item.kind !== f.activityType) return false;
        if (f.q && !`${item.facultyName} ${item.title} ${item.companyName} ${item.badge}`.toLowerCase().includes(f.q.toLowerCase())) return false;
        if (f.department && !String(item.department || "").toLowerCase().includes(f.department.toLowerCase())) return false;
        if (f.company && item.companyName !== f.company) return false;
        if (f.status && !String(item.status || "").toLowerCase().includes(f.status.toLowerCase())) return false;
        if (cutoff && Date.parse(item.date || 0) < cutoff) return false;
        return true;
      });

      if (unified.length === 0) {
        listWrap.appendChild(
          createEmptyState(
            "No faculty activity records found",
            "Faculty FDPs, workshops, research collaborations, engagements, and applications for your institution appear here."
          )
        );
        return;
      }

      unified.forEach((it) => {
        const card = el("article", "data-card");
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("h3", "data-card__title", it.title));
        left.appendChild(
          el(
            "p",
            "data-card__subtitle",
            [`${it.facultyName}${it.designation ? ` (${it.designation})` : ""}`, it.department, it.companyName].filter(Boolean).join(" · ")
          )
        );
        const right = el("div", "inline-actions");
        right.appendChild(el("span", "chip chip--lavender", it.badge));
        right.appendChild(statusPill(it.status));
        top.appendChild(left);
        top.appendChild(right);
        card.appendChild(top);
        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Details", it.detail);
        addMetaItem(meta, "Last activity", formatDateTime(it.date));
        card.appendChild(meta);
        listWrap.appendChild(card);
      });
    };

    const onFilter = () => {
      state.facFilters = {
        q: qF.input.value.trim(),
        department: dF.input.value,
        company: cF.input.value,
        activityType: tF.input.value,
        status: sF.input.value.trim(),
        period: pF.input.value
      };
      renderItems();
    };
    [qF.input, sF.input].forEach((x) => x.addEventListener("input", onFilter));
    [dF.input, cF.input, tF.input, pF.input].forEach((x) => x.addEventListener("change", onFilter));

    viewRoot.appendChild(listWrap);
    renderItems();
  }

  // ---------- 6. COMPANY EVENT REQUESTS ----------
  function openEventClarificationModal(ev, triggerEl) {
    openModal(
      `Respond to Company Clarification — ${ev.title}`,
      (body) => {
        if (ev.companyResponseNote) {
          const noteBox = el("div", "notice-banner notice-banner--lavender");
          noteBox.style.marginBottom = "var(--space-4)";
          noteBox.textContent = `Company request: ${ev.companyResponseNote}`;
          body.appendChild(noteBox);
        }
        const errBox = el("div", "auth-alert auth-alert--error");
        errBox.hidden = true;
        body.appendChild(errBox);

        const grid = el("div", "form-grid form-grid--2col");
        const dateF = createFormField("ev-clar-date", "Updated Proposed Date", { type: "date", value: ev.eventDate || "" });
        const stF = createFormField("ev-clar-start", "Start Time", { type: "time", value: ev.startTime || "" });
        const etF = createFormField("ev-clar-end", "End Time", { type: "time", value: ev.endTime || "" });
        const venF = createFormField("ev-clar-venue", "Venue / Access Details", { value: ev.venueOrAccess || "" });
        const msgF = createFormField("ev-clar-note", "Clarification response", {
          type: "textarea",
          rows: 3,
          required: true,
          fullWidth: true,
          placeholder: "Address the company's questions or confirm updated logistics."
        });
        grid.appendChild(dateF.wrap);
        grid.appendChild(stF.wrap);
        grid.appendChild(etF.wrap);
        grid.appendChild(venF.wrap);
        grid.appendChild(msgF.wrap);
        body.appendChild(grid);

        const btn = el("button", "btn btn--primary btn--sm", "Send Clarification");
        btn.type = "button";
        btn.style.marginTop = "var(--space-4)";
        btn.addEventListener("click", async () => {
          errBox.hidden = true;
          try {
            const res = await apiFetch(`/api/institute/events/${encodeURIComponent(ev.id)}/clarify`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                note: msgF.input.value.trim(),
                eventDate: dateF.input.value,
                startTime: stF.input.value,
                endTime: etF.input.value,
                venueOrAccess: venF.input.value.trim()
              })
            });
            showSuccess(res.message);
            closeModal();
            await handleRouteChange();
          } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
          }
        });
        body.appendChild(btn);
      },
      triggerEl
    );
  }

  async function renderEvents() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Company Event Requests");
      return;
    }

    const data = await apiFetch("/api/institute/events-collaborations");
    const events = data.events || [];
    const companies = data.verifiedCompanies || [];

    const topBtn = el("button", "btn btn--primary btn--sm", state.eventFormOpen ? "Close Event Request Form" : "Send New Event Request");
    topBtn.type = "button";
    topBtn.addEventListener("click", () => {
      state.eventFormOpen = !state.eventFormOpen;
      state.eventFieldErrors = {};
      renderEventsView(data);
    });
    pageHeaderActions.appendChild(topBtn);

    renderEventsBody(data, events, companies);
  }

  function renderEventsView(cachedData) {
    clearAlerts();
    viewRoot.innerHTML = "";
    pageHeaderActions.innerHTML = "";
    const topBtn = el("button", "btn btn--primary btn--sm", state.eventFormOpen ? "Close Event Request Form" : "Send New Event Request");
    topBtn.type = "button";
    topBtn.addEventListener("click", () => {
      state.eventFormOpen = !state.eventFormOpen;
      state.eventFieldErrors = {};
      renderEventsView(cachedData);
    });
    pageHeaderActions.appendChild(topBtn);
    renderEventsBody(cachedData, cachedData.events || [], cachedData.verifiedCompanies || []);
  }

  function renderEventsBody(cachedData, events, companies) {
    if (state.eventFormOpen) {
      const formPanel = el("section", "panel");
      formPanel.style.marginBottom = "var(--space-6)";
      formPanel.appendChild(el("h2", "panel__title", "Request a Company Event"));
      formPanel.appendChild(
        el("p", "panel__subtitle", "Send a complete guest lecture, workshop, seminar, technical event, or training session request to a verified company.")
      );

      if (companies.length === 0) {
        formPanel.appendChild(
          createEmptyState(
            "No verified companies available yet",
            "Verified company accounts appear here once approved by the Platform Admin."
          )
        );
      } else {
        const staff = (state.profileData && state.profileData.staff) || {};
        const d = state.eventDraft || {
          companyId: companies[0].id,
          eventType: "Guest Lecture",
          title: "",
          topic: "",
          eventDate: "",
          startTime: "10:00",
          endTime: "11:30",
          timezone: "IST",
          deliveryMode: "Hybrid",
          venueOrAccess: "",
          description: "",
          audienceStudent: true,
          audienceFaculty: false,
          intendedAudience: "",
          expectedParticipants: "",
          capacity: "",
          registrationDeadline: "",
          facilitiesRequired: "",
          coordinatorName: staff.fullName || (state.user && state.user.fullName) || "",
          coordinatorEmail: (state.user && state.user.email) || "",
          coordinatorPhone: staff.phone || (state.user && state.user.phone) || "",
          privateInstitutionNotes: ""
        };
        const errs = state.eventFieldErrors || {};
        const form = document.createElement("form");
        form.className = "auth-form";
        form.style.marginTop = "var(--space-4)";
        form.noValidate = true;

        const grid = el("div", "form-grid form-grid--2col");
        const compF = createFormField("ev-company", "Target Verified Company", {
          type: "select",
          required: true,
          options: companies.map((c) => ({ value: c.id, label: c.name })),
          value: d.companyId,
          error: errs.companyId
        });
        const typeF = createFormField("ev-type", "Event Type", {
          type: "select",
          required: true,
          options: (state.catalog && state.catalog.eventTypes) || ["Guest Lecture", "Workshop", "Seminar", "Technical Event", "Training Session"],
          value: d.eventType,
          error: errs.eventType
        });
        const titleF = createFormField("ev-title", "Event Title", { required: true, value: d.title, placeholder: "e.g. Cloud Reliability at Scale", error: errs.title });
        const topicF = createFormField("ev-topic", "Topic / Focus Area", { required: true, value: d.topic, placeholder: "e.g. SLO Engineering & Telemetry", error: errs.topic });
        const dateF = createFormField("ev-date", "Proposed Date", { type: "date", required: true, value: d.eventDate, error: errs.eventDate });
        const tzF = createFormField("ev-tz", "Time Zone", { required: true, value: d.timezone, placeholder: "e.g. IST, UTC, EST", error: errs.timezone });
        const stF = createFormField("ev-start", "Start Time", { type: "time", required: true, value: d.startTime, error: errs.startTime });
        const etF = createFormField("ev-end", "End Time", { type: "time", required: true, value: d.endTime, error: errs.endTime });
        const modeF = createFormField("ev-mode", "Delivery Mode", {
          type: "select",
          required: true,
          options: (state.catalog && state.catalog.deliveryModes) || ["On-site", "Remote", "Hybrid"],
          value: d.deliveryMode,
          error: errs.deliveryMode
        });
        const venF = createFormField("ev-venue", "Venue / Address or Online Access Details", {
          required: true,
          value: d.venueOrAccess,
          placeholder: "e.g. Main Auditorium, Block B + Zoom link shared upon confirmation",
          error: errs.venueOrAccess
        });
        const descF = createFormField("ev-desc", "Event Description", {
          type: "textarea",
          rows: 3,
          required: true,
          fullWidth: true,
          value: d.description,
          placeholder: "Describe session objectives, key takeaways, and session format.",
          error: errs.description
        });

        // Audience checkboxes
        const audWrap = el("div", "form-field form-grid__full");
        audWrap.appendChild(el("label", "form-label", "Target Participant Groups *"));
        const audGrid = el("div", "company-checkbox-grid");
        const stuCb = document.createElement("input");
        stuCb.type = "checkbox";
        stuCb.checked = Boolean(d.audienceStudent);
        const facCb = document.createElement("input");
        facCb.type = "checkbox";
        facCb.checked = Boolean(d.audienceFaculty);
        [
          { cb: stuCb, text: "Students (visible when accepted & routed)" },
          { cb: facCb, text: "Faculty" }
        ].forEach((row) => {
          const lbl = document.createElement("label");
          lbl.style.display = "flex";
          lbl.style.alignItems = "center";
          lbl.style.gap = "0.5rem";
          lbl.style.fontSize = "var(--text-sm)";
          lbl.appendChild(row.cb);
          lbl.appendChild(document.createTextNode(row.text));
          audGrid.appendChild(lbl);
        });
        audWrap.appendChild(audGrid);
        const audErr = el("span", "form-error", errs.audience || "");
        audErr.hidden = !errs.audience;
        audWrap.appendChild(audErr);

        const intAudF = createFormField("ev-int-aud", "Intended Audience Details", {
          required: true,
          value: d.intendedAudience,
          placeholder: "e.g. B.Tech CSE 3rd & 4th Year Students",
          error: errs.intendedAudience
        });
        const expF = createFormField("ev-exp", "Expected Participant Count", {
          type: "number",
          min: 1,
          required: true,
          value: d.expectedParticipants,
          placeholder: "e.g. 120",
          error: errs.expectedParticipants
        });
        const capF = createFormField("ev-cap", "Registration Capacity (optional)", {
          type: "number",
          min: 1,
          value: d.capacity,
          placeholder: "Leave blank if open",
          error: errs.capacity
        });
        const rdF = createFormField("ev-rd", "Registration Deadline (optional)", {
          type: "date",
          value: d.registrationDeadline,
          error: errs.registrationDeadline
        });
        const facReqF = createFormField("ev-facreq", "Facilities / Equipment Requirements", {
          fullWidth: true,
          value: d.facilitiesRequired,
          placeholder: "e.g. Projector, wireless microphones, whiteboard, live stream setup",
          error: errs.facilitiesRequired
        });
        const coordNameF = createFormField("ev-cname", "Institution Coordinator Name", { required: true, value: d.coordinatorName, error: errs.coordinatorName });
        const coordEmailF = createFormField("ev-cemail", "Coordinator Email", { type: "email", required: true, value: d.coordinatorEmail, error: errs.coordinatorEmail });
        const coordPhoneF = createFormField("ev-cphone", "Coordinator Contact Phone", { type: "tel", required: true, value: d.coordinatorPhone, error: errs.coordinatorPhone });
        const privF = createFormField("ev-priv", "Internal Institution Notes (private, never shared with company)", {
          type: "textarea",
          rows: 2,
          fullWidth: true,
          value: d.privateInstitutionNotes,
          error: errs.privateInstitutionNotes
        });

        [compF, typeF, titleF, topicF, dateF, tzF, stF, etF, modeF, venF, descF].forEach((f) => grid.appendChild(f.wrap));
        grid.appendChild(audWrap);
        [intAudF, expF, capF, rdF, facReqF, coordNameF, coordEmailF, coordPhoneF, privF].forEach((f) => grid.appendChild(f.wrap));
        form.appendChild(grid);

        const actions = el("div", "inline-actions");
        const submitBtn = el("button", "btn btn--primary", "Send Event Request");
        submitBtn.type = "submit";
        const cancelBtn = el("button", "btn btn--ghost", "Cancel");
        cancelBtn.type = "button";
        cancelBtn.addEventListener("click", () => {
          state.eventFormOpen = false;
          state.eventFieldErrors = {};
          renderEventsView(cachedData);
        });
        actions.appendChild(submitBtn);
        actions.appendChild(cancelBtn);
        form.appendChild(actions);

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          clearAlerts();
          const audience = [];
          if (stuCb.checked) audience.push("student");
          if (facCb.checked) audience.push("faculty");

          const draft = {
            companyId: compF.input.value,
            eventType: typeF.input.value,
            title: titleF.input.value,
            topic: topicF.input.value,
            eventDate: dateF.input.value,
            startTime: stF.input.value,
            endTime: etF.input.value,
            timezone: tzF.input.value,
            deliveryMode: modeF.input.value,
            venueOrAccess: venF.input.value,
            description: descF.input.value,
            audience,
            audienceStudent: stuCb.checked,
            audienceFaculty: facCb.checked,
            intendedAudience: intAudF.input.value,
            expectedParticipants: expF.input.value,
            capacity: capF.input.value,
            registrationDeadline: rdF.input.value,
            facilitiesRequired: facReqF.input.value,
            coordinatorName: coordNameF.input.value,
            coordinatorEmail: coordEmailF.input.value,
            coordinatorPhone: coordPhoneF.input.value,
            privateInstitutionNotes: privF.input.value
          };
          // Preserve draft in case validation fails!
          state.eventDraft = draft;

          const val = V.validateEventRequestPayload(draft, {
            eventTypes: (state.catalog && state.catalog.eventTypes) || [],
            deliveryModes: (state.catalog && state.catalog.deliveryModes) || ["On-site", "Remote", "Hybrid"]
          });
          if (!val.valid) {
            state.eventFieldErrors = val.errors;
            showError(summarizeFieldErrors(val.errors, "Please fix the highlighted event request fields."));
            renderEventsView(cachedData);
            return;
          }

          submitBtn.disabled = true;
          try {
            const res = await apiFetch("/api/institute/events", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(val.sanitized)
            });
            state.eventDraft = null;
            state.eventFieldErrors = {};
            state.eventFormOpen = false;
            showSuccess(res.message);
            await handleRouteChange();
          } catch (err) {
            state.eventFieldErrors = (err.data && err.data.errors) || {};
            showError(err.message);
            renderEventsView(cachedData);
          } finally {
            submitBtn.disabled = false;
          }
        });

        formPanel.appendChild(form);
      }
      viewRoot.appendChild(formPanel);
    }

    const listWrap = el("div", "queue-list");
    if (events.length === 0) {
      listWrap.appendChild(
        createEmptyState(
          "No event requests sent yet",
          "Invite verified companies to deliver guest lectures, workshops, seminars, or technical sessions.",
          "Send New Event Request",
          () => {
            state.eventFormOpen = true;
            renderEventsView(cachedData);
          }
        )
      );
    } else {
      events.forEach((ev) => {
        const card = el("article", "data-card");
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("h3", "data-card__title", ev.title));
        left.appendChild(
          el("p", "data-card__subtitle", `${ev.companyName} · ${ev.eventType} · Topic: ${ev.topic}`)
        );
        top.appendChild(left);
        top.appendChild(statusPill(ev.requestStatus || ev.responseStatus || "Pending"));
        card.appendChild(top);

        const meta = el("div", "meta-grid");
        const evStart = ev.startTime || ev.eventTime || "";
        addMetaItem(meta, "Schedule", `${formatDate(ev.eventDate)}${evStart ? ` · ${evStart}` : ""}${ev.endTime ? `–${ev.endTime}` : ""} ${ev.timezone || ""}`.trim());
        addMetaItem(meta, "Mode / Venue", `${ev.deliveryMode} · ${ev.venueOrAccess}`);
        addMetaItem(meta, "Intended audience", `${ev.intendedAudience} (${(ev.audience || []).join(", ")})`);
        addMetaItem(meta, "Expected participants", ev.expectedParticipants);
        if (ev.facilitiesRequired) addMetaItem(meta, "Facilities", ev.facilitiesRequired);
        addMetaItem(meta, "Coordinator", `${ev.coordinatorName} (${ev.coordinatorEmail}, ${ev.coordinatorPhone})`);
        card.appendChild(meta);

        if (ev.companyResponseNote) {
          const note = el("div", "notice-banner notice-banner--lavender");
          note.textContent = `Company response: ${ev.companyResponseNote}`;
          card.appendChild(note);
        }

        if (ev.representativeInfo) {
          const rep = ev.representativeInfo;
          const repCard = el("div", "institute-rep-card");
          repCard.appendChild(el("strong", "", `Assigned Company Representative: ${rep.name} — ${rep.title}`));
          repCard.appendChild(el("div", "panel__subtitle", `Expertise: ${rep.expertise} · Experience: ${rep.experience}`));
          repCard.appendChild(el("p", "company-prose", rep.biography));
          card.appendChild(repCard);
        } else if (ev.requestStatus === "Accepted") {
          const warn = el("div", "notice-banner notice-banner--lavender");
          warn.textContent = "Accepted by company. Awaiting company representative professional profile details.";
          card.appendChild(warn);
        }

        if ((ev.statusHistory || []).length > 0) {
          const histWrap = el("div", "company-section-box");
          histWrap.appendChild(el("h4", "company-section-box__title", "Event Response History"));
          const ul = el("ul", "institute-timeline");
          ev.statusHistory.slice().reverse().forEach((h) => {
            const li = el("li", "institute-timeline__item");
            const head = el("div", "institute-timeline__head");
            head.appendChild(el("strong", "", h.status));
            head.appendChild(el("span", "panel__subtitle", `${h.actorName || h.actorRole || ""} · ${formatDateTime(h.createdAt)}`));
            li.appendChild(head);
            if (h.note) li.appendChild(el("div", "", h.note));
            ul.appendChild(li);
          });
          histWrap.appendChild(ul);
          card.appendChild(histWrap);
        }

        if (ev.requestStatus === "Clarification Requested") {
          const actions = el("div", "inline-actions");
          const cBtn = el("button", "btn btn--primary btn--sm", "Provide Clarification");
          cBtn.type = "button";
          cBtn.addEventListener("click", (e) => openEventClarificationModal(ev, e.currentTarget));
          actions.appendChild(cBtn);
          card.appendChild(actions);
        }

        listWrap.appendChild(card);
      });
    }
    viewRoot.appendChild(listWrap);
  }

  // ---------- 7. COLLABORATIONS ----------
  async function renderCollaborations() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Collaborations Monitoring");
      return;
    }
    const data = await apiFetch("/api/institute/collaborations");
    const collabs = data.collaborations || [];

    const notice = el("div", "notice-banner notice-banner--lavender");
    notice.style.marginBottom = "var(--space-5)";
    notice.textContent = "Read-only monitoring of shared Company ↔ Faculty collaborations for your institution. Responses are controlled strictly by the recipient faculty or company.";
    viewRoot.appendChild(notice);

    const filterPanel = el("section", "panel");
    filterPanel.style.marginBottom = "var(--space-5)";
    const fBar = el("div", "institute-filter-bar");
    const qF = createFormField("col-f-q", "Search", { value: state.collabFilters.q, placeholder: "Title, faculty, company..." });
    const dirF = createFormField("col-f-dir", "Direction", {
      type: "select",
      options: [
        { value: "", label: "All directions" },
        { value: "faculty", label: "Faculty → Company" },
        { value: "company", label: "Company → Faculty" }
      ],
      value: state.collabFilters.direction
    });
    const tF = createFormField("col-f-type", "Type", {
      type: "select",
      options: [{ value: "", label: "All types" }, ...((state.catalog && state.catalog.collaborationTypes) || []).map((t) => ({ value: t, label: t }))],
      value: state.collabFilters.type
    });
    const sF = createFormField("col-f-st", "Status", {
      type: "select",
      options: [
        { value: "", label: "All statuses" },
        { value: "Pending", label: "Pending" },
        { value: "Clarification Requested", label: "Clarification Requested" },
        { value: "Accepted", label: "Accepted" },
        { value: "Active", label: "Active" },
        { value: "Completed", label: "Completed" },
        { value: "Rejected", label: "Rejected" }
      ],
      value: state.collabFilters.status
    });
    fBar.appendChild(qF.wrap);
    fBar.appendChild(dirF.wrap);
    fBar.appendChild(tF.wrap);
    fBar.appendChild(sF.wrap);
    filterPanel.appendChild(fBar);
    viewRoot.appendChild(filterPanel);

    const listWrap = el("div", "queue-list");
    const renderCards = () => {
      listWrap.innerHTML = "";
      const f = state.collabFilters;
      const filtered = collabs.filter((c) => {
        if (f.q && !`${c.title} ${c.facultyName} ${c.companyName} ${c.description}`.toLowerCase().includes(f.q.toLowerCase())) return false;
        if (f.direction && c.initiatedByRole !== f.direction) return false;
        if (f.type && (c.collaborationType || c.collaboration_type) !== f.type) return false;
        if (f.status && c.status !== f.status) return false;
        return true;
      });

      if (filtered.length === 0) {
        listWrap.appendChild(
          createEmptyState(
            collabs.length === 0 ? "No faculty–company collaborations recorded yet" : "No collaborations match your filters",
            "Collaborations initiated by your faculty or verified companies appear here with full status history."
          )
        );
        return;
      }

      filtered.forEach((c) => {
        const card = el("article", "data-card");
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("h3", "data-card__title", c.title));
        left.appendChild(
          el("p", "data-card__subtitle", `${c.facultyName} (${c.department || "Faculty"}) ↔ ${c.companyName} · ${c.collaborationType || c.collaboration_type}`)
        );
        const right = el("div", "inline-actions");
        const dirPill = el(
          "span",
          `company-direction-pill ${c.initiatedByRole === "company" ? "company-direction-pill--incoming" : ""}`,
          c.initiatedByRole === "company" ? "Company → Faculty" : "Faculty → Company"
        );
        right.appendChild(dirPill);
        right.appendChild(statusPill(c.status));
        top.appendChild(left);
        top.appendChild(right);
        card.appendChild(top);

        card.appendChild(el("p", "company-prose", c.description));
        const meta = el("div", "meta-grid");
        addMetaItem(meta, "Proposed dates", `${formatDate(c.proposedStartDate)} – ${formatDate(c.proposedEndDate)}`);
        addMetaItem(meta, "Participants needed", c.participantsNeeded);
        addMetaItem(meta, "Expertise needed", c.expertiseNeeded);
        card.appendChild(meta);

        if ((c.statusHistory || []).length > 0) {
          const histBox = el("div", "company-section-box");
          histBox.appendChild(el("h4", "company-section-box__title", "Status History"));
          const ul = el("ul", "institute-timeline");
          c.statusHistory.slice().reverse().forEach((h) => {
            const li = el("li", "institute-timeline__item");
            const head = el("div", "institute-timeline__head");
            head.appendChild(el("strong", "", h.status));
            head.appendChild(el("span", "panel__subtitle", `${h.actorRole || ""} · ${formatDateTime(h.createdAt)}`));
            li.appendChild(head);
            if (h.note) li.appendChild(el("div", "", h.note));
            ul.appendChild(li);
          });
          histBox.appendChild(ul);
          card.appendChild(histBox);
        }
        listWrap.appendChild(card);
      });
    };

    const onFilter = () => {
      state.collabFilters = {
        q: qF.input.value.trim(),
        direction: dirF.input.value,
        type: tF.input.value,
        status: sF.input.value
      };
      renderCards();
    };
    qF.input.addEventListener("input", onFilter);
    [dirF.input, tF.input, sF.input].forEach((x) => x.addEventListener("change", onFilter));

    viewRoot.appendChild(listWrap);
    renderCards();
  }

  // ---------- 8. REPORTS & ANALYTICS ----------
  function renderBarBreakdown(title, subtitle, recordMap, mint, searchable) {
    const panel = el("section", "panel");
    panel.appendChild(el("h3", "panel__title", title));
    if (subtitle) panel.appendChild(el("p", "panel__subtitle", subtitle));
    const entries = Object.entries(recordMap || {}).filter(([, v]) => Number(v) > 0);
    if (entries.length === 0) {
      panel.appendChild(el("p", "panel__subtitle", "Not enough data for the selected filters."));
      return panel;
    }
    const maxVal = Math.max(...entries.map(([, v]) => Number(v)), 1);
    const list = el("div", "queue-list");
    list.style.marginTop = "var(--space-3)";

    let searchBox = null;
    if (searchable) {
      searchBox = document.createElement("input");
      searchBox.type = "search";
      searchBox.className = "form-input";
      searchBox.placeholder = "Search departments...";
      searchBox.setAttribute("aria-label", `Search ${title}`);
      searchBox.style.marginTop = "var(--space-3)";
      panel.appendChild(searchBox);
    }

    function renderRows(query) {
      list.innerHTML = "";
      const q = String(query || "").trim().toLowerCase();
      const visible = q ? entries.filter(([label]) => label.toLowerCase().includes(q)) : entries;
      if (visible.length === 0) {
        list.appendChild(el("p", "panel__subtitle", "No departments match your search."));
        return;
      }
      visible.forEach(([label, count]) => {
        const row = el("div", "company-bar-row");
        const top = el("div", "company-bar-row__top");
        top.appendChild(el("span", "", label));
        top.appendChild(el("strong", "", count));
        const track = el("div", "company-bar-track");
        const fill = el("div", mint ? "company-bar-fill company-bar-fill--mint" : "company-bar-fill");
        fill.style.width = `${Math.max(4, Math.round((Number(count) / maxVal) * 100))}%`;
        track.appendChild(fill);
        row.appendChild(top);
        row.appendChild(track);
        list.appendChild(row);
      });
    }

    if (searchBox) {
      searchBox.addEventListener("input", () => renderRows(searchBox.value));
    }
    renderRows("");
    panel.appendChild(list);
    return panel;
  }

  async function renderReports() {
    if (!isVerifiedInstitute()) {
      renderVerificationBlockedCard("Reports & Analytics");
      return;
    }
    const postsData = await apiFetch("/api/institute/posts");
    if (Array.isArray(postsData.departments)) state.knownDepartments = postsData.departments;
    const companies = postsData.verifiedCompanies || [];

    const filterPanel = el("section", "panel");
    filterPanel.style.marginBottom = "var(--space-5)";
    const fBar = el("div", "institute-filter-bar institute-filter-bar--wide");
    const periodF = createFormField("rep-period", "Date Range", {
      type: "select",
      options: [
        { value: "all", label: "All recorded activity" },
        { value: "7d", label: "Last 7 days" },
        { value: "30d", label: "Last 30 days" },
        { value: "90d", label: "Last 90 days" }
      ],
      value: state.reportFilters.period
    });
    const compF = createFormField("rep-comp", "Company", {
      type: "select",
      options: [{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c.id, label: c.name }))],
      value: state.reportFilters.companyId
    });
    const deptF = createSearchableDepartmentFilter(
      "rep-dept",
      "Department",
      state.knownDepartments || [],
      state.reportFilters.department
    );
    const typeF = createFormField("rep-type", "Opportunity Type", {
      type: "select",
      options: [{ value: "", label: "All types" }, ...((state.catalog && state.catalog.opportunityTypes) || []).map((t) => ({ value: t, label: t }))],
      value: state.reportFilters.type
    });
    const stF = createFormField("rep-st", "Status", {
      type: "select",
      options: [
        { value: "", label: "All statuses" },
        { value: "Pending", label: "Pending" },
        { value: "Approved", label: "Approved" },
        { value: "Selected", label: "Selected" },
        { value: "Rejected", label: "Rejected" }
      ],
      value: state.reportFilters.status
    });
    const applyBtnWrap = el("div", "form-field");
    applyBtnWrap.style.justifyContent = "flex-end";
    const applyBtn = el("button", "btn btn--primary btn--sm", "Apply Filters");
    applyBtn.type = "button";
    applyBtnWrap.appendChild(applyBtn);

    fBar.appendChild(periodF.wrap);
    fBar.appendChild(compF.wrap);
    fBar.appendChild(deptF.wrap);
    fBar.appendChild(typeF.wrap);
    fBar.appendChild(stF.wrap);
    fBar.appendChild(applyBtnWrap);
    filterPanel.appendChild(fBar);
    viewRoot.appendChild(filterPanel);

    const reportContainer = el("div");
    viewRoot.appendChild(reportContainer);

    const loadAndRender = async () => {
      reportContainer.innerHTML = `<div class="panel loading-box">Computing live reports...</div>`;
      const params = new URLSearchParams();
      if (state.reportFilters.period) params.set("period", state.reportFilters.period);
      if (state.reportFilters.companyId) params.set("companyId", state.reportFilters.companyId);
      if (state.reportFilters.department) params.set("department", state.reportFilters.department);
      if (state.reportFilters.type) params.set("type", state.reportFilters.type);
      if (state.reportFilters.status) params.set("status", state.reportFilters.status);

      const rep = await apiFetch(`/api/institute/reports?${params.toString()}`);
      reportContainer.innerHTML = "";

      const kpiGrid = el("div", "institute-kpi-grid");
      kpiGrid.style.marginBottom = "var(--space-5)";
      [
        {
          label: "Review Turnaround",
          value: rep.reviewTurnaround ? rep.reviewTurnaround.value : "Not enough data",
          hint: rep.reviewTurnaround
            ? `${rep.reviewTurnaround.formula} · Period: ${rep.reviewTurnaround.period} · Pending workload: ${rep.reviewTurnaround.pendingCount}`
            : "",
          tone: "lavender"
        },
        {
          label: "Selection Rate",
          value: rep.selectionRate ? rep.selectionRate.value : "Not enough data",
          hint: rep.selectionRate ? `Formula: ${rep.selectionRate.formula} · ${rep.selectionRate.period}` : "",
          tone: "mint"
        },
        {
          label: "Shortlist & Interview Rate",
          value: rep.shortlistRate ? rep.shortlistRate.value : "Not enough data",
          hint: rep.shortlistRate ? `Formula: ${rep.shortlistRate.formula} · ${rep.shortlistRate.period}` : "",
          tone: ""
        },
        {
          label: "Internship Completion Rate",
          value: rep.internshipCompletionRate ? rep.internshipCompletionRate.value : "Not enough data",
          hint: rep.internshipCompletionRate ? `Formula: ${rep.internshipCompletionRate.formula} · ${rep.internshipCompletionRate.period}` : "",
          tone: "mint"
        }
      ].forEach((m) => {
        const card = el("div", `institute-kpi-card ${m.tone ? `institute-kpi-card--${m.tone}` : ""}`);
        card.appendChild(el("span", "institute-kpi-card__label", m.label));
        card.appendChild(el("span", "institute-kpi-card__value", m.value));
        card.appendChild(el("span", "institute-kpi-card__hint", m.hint));
        kpiGrid.appendChild(card);
      });
      reportContainer.appendChild(kpiGrid);

      const formulaNote = el("div", "notice-banner notice-banner--lavender");
      formulaNote.style.marginBottom = "var(--space-5)";
      formulaNote.textContent = "All metrics are computed strictly from live institution records. Eligibility checks and skill match compatibility are evaluated separately and never fabricated.";
      reportContainer.appendChild(formulaNote);

      const grid = el("div", "institute-split-grid");
      grid.appendChild(
        renderBarBreakdown(
          `Opportunity Submissions (${rep.opportunitiesTotal || 0})`,
          "Grouped by institutional approval status",
          rep.opportunitiesByApproval,
          false
        )
      );
      grid.appendChild(
        renderBarBreakdown(
          "Opportunities by Type",
          "Active period submissions",
          rep.opportunitiesByType,
          true
        )
      );
      grid.appendChild(
        renderBarBreakdown(
          `Applications by Status (${rep.applicationsTotal || 0})`,
          "Live recruiter pipeline counts",
          rep.applicationsByStatus,
          false
        )
      );
      grid.appendChild(
        renderBarBreakdown(
          "Applications by Department",
          "Distribution across departments (searchable)",
          rep.applicationsByDepartment,
          true,
          true
        )
      );
      grid.appendChild(
        renderBarBreakdown(
          "Applications by Company",
          "Applicant volume per verified partner",
          rep.applicationsByCompany,
          false
        )
      );

      const internMap = {};
      (rep.internshipsByStatus || []).forEach((x) => {
        internMap[x.progress_status] = x.cnt;
      });
      grid.appendChild(
        renderBarBreakdown(
          `Internship Progress (${rep.internshipsTotal || 0})`,
          "Participation and completion statuses",
          internMap,
          true
        )
      );

      const collabMap = {};
      (rep.collaborationsByStatus || []).forEach((x) => {
        collabMap[x.status] = x.cnt;
      });
      grid.appendChild(
        renderBarBreakdown(
          "Faculty Collaborations by Status",
          "Shared company–faculty records",
          collabMap,
          false
        )
      );
      grid.appendChild(
        renderBarBreakdown(
          `Company Event Requests (${rep.eventsTotal || 0})`,
          "Responses & scheduled sessions",
          rep.eventsByStatus,
          true
        )
      );
      reportContainer.appendChild(grid);

      // Skill Demand Trends
      const skillPanel = el("section", "panel");
      skillPanel.style.marginTop = "var(--space-5)";
      skillPanel.appendChild(el("h3", "panel__title", "Skill Demand Trends"));
      skillPanel.appendChild(el("p", "panel__subtitle", "Most requested required and preferred skills across company opportunities."));
      const trends = rep.skillDemandTrends || [];
      if (trends.length === 0) {
        skillPanel.appendChild(el("p", "panel__subtitle", "Not enough data to show skill demand trends."));
      } else {
        const list = el("div", "queue-list");
        list.style.marginTop = "var(--space-3)";
        const maxT = Math.max(...trends.map((t) => t.requiredCount + t.preferredCount), 1);
        trends.forEach((t) => {
          const total = t.requiredCount + t.preferredCount;
          const row = el("div", "company-bar-row");
          const top = el("div", "company-bar-row__top");
          top.appendChild(el("span", "", `${t.skill} (Required: ${t.requiredCount} · Preferred: ${t.preferredCount})`));
          top.appendChild(el("strong", "", `${total} post(s)`));
          const track = el("div", "company-bar-track");
          const fill = el("div", "company-bar-fill");
          fill.style.width = `${Math.max(4, Math.round((total / maxT) * 100))}%`;
          track.appendChild(fill);
          row.appendChild(top);
          row.appendChild(track);
          list.appendChild(row);
        });
        skillPanel.appendChild(list);
      }
      reportContainer.appendChild(skillPanel);
    };

    applyBtn.addEventListener("click", () => {
      state.reportFilters = {
        period: periodF.input.value,
        companyId: compF.input.value,
        department: deptF.input.value.trim(),
        type: typeF.input.value,
        status: stF.input.value
      };
      loadAndRender();
    });

    await loadAndRender();
  }

  // ---------- 9. INSTITUTION PROFILE & VERIFICATIONS ----------
  async function renderProfile() {
    const prof = await apiFetch("/api/institute/profile");
    state.profileData = prof;
    updateHeaderSummary();

    const verified = isVerifiedInstitute();
    const tabBar = el("div", "institute-tabs");
    tabBar.setAttribute("role", "tablist");
    const tabs = [{ key: "details", label: "Institution Profile" }];
    if (verified) {
      tabs.push({ key: "members", label: "Member Affiliation Queue" });
      tabs.push({ key: "credentials", label: "Student Credentials Queue" });
    }
    tabs.forEach((t) => {
      const b = el("button", "institute-tab", t.label);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(state.profileTab === t.key));
      b.addEventListener("click", () => {
        state.profileTab = t.key;
        handleRouteChange();
      });
      tabBar.appendChild(b);
    });
    viewRoot.appendChild(tabBar);

    if (state.profileTab === "members" && verified) {
      await renderMemberVerificationPanel();
      return;
    }
    if (state.profileTab === "credentials" && verified) {
      await renderStudentCredentialsPanel();
      return;
    }

    const inst = prof.institute || {};
    const staff = prof.staff || {};
    const history = prof.verificationHistory || [];
    const canResubmit = inst.verificationStatus === "Rejected" || inst.verificationStatus === "Needs correction";
    const panel = el("section", "panel");
    panel.style.marginBottom = "var(--space-5)";
    const hdr = el("div", "panel__header");
    const hdrLeft = el("div");
    hdrLeft.appendChild(el("h2", "panel__title", inst.name || "Institution"));
    hdrLeft.appendChild(
      el(
        "p",
        "panel__subtitle",
        verified
          ? `Official email: ${inst.officialEmail || ""} · Institution name and official email are locked by Platform Admin verification.`
          : `Official email: ${inst.officialEmail || ""} · ${canResubmit ? "Update your details below and resend for Platform Admin approval." : "Verification is pending Platform Admin review."}`
      )
    );
    hdr.appendChild(hdrLeft);
    hdr.appendChild(statusPill(inst.verificationStatus));
    panel.appendChild(hdr);

    if (canResubmit && history.length > 0 && history[0].reason) {
      const revBanner = el("div", "notice-banner notice-banner--lavender");
      revBanner.style.marginBottom = "var(--space-4)";
      revBanner.textContent = `Latest reviewer note (${history[0].outcome}): ${history[0].reason}`;
      panel.appendChild(revBanner);
    }

    // Integration disclosure
    const intInfo = prof.integrationStatus || {};
    const intBanner = el("div", "notice-banner notice-banner--lavender");
    intBanner.style.marginBottom = "var(--space-4)";
    intBanner.textContent = intInfo.note || "";
    panel.appendChild(intBanner);

    const form = document.createElement("form");
    form.className = "auth-form";
    form.noValidate = true;
    const grid = el("div", "form-grid form-grid--2col");

    const nameField = createFormField("prof-inst-name", verified ? "Institution Name (read-only)" : "Institution Name", {
      required: !verified,
      value: inst.name || "",
      disabled: verified,
      hint: verified ? "Locked by Platform Admin verification." : "Editable while verification is pending or after rejection."
    });
    const emailRO = createFormField("prof-inst-email", "Verified Institutional Email (read-only)", { value: inst.officialEmail || "", disabled: true });
    const staffNameF = createFormField("prof-staff-name", "Staff / Coordinator Name", {
      required: true,
      value: staff.fullName || "",
      placeholder: "e.g. Dr. Meera Deshmukh"
    });
    const phoneF = createFormField("prof-phone", "Contact Phone", {
      type: "tel",
      required: true,
      value: staff.phone || "",
      hint: "Enter a 10-digit phone number (digits only)."
    });
    const contactF = createFormField("prof-contact", "Office Desk / Contact Details", {
      value: inst.officeContact || "",
      placeholder: "e.g. Placement Block A, Ext 204"
    });
    const cityF = createFormField("prof-city", "City / Campus Location", {
      value: inst.city || "",
      placeholder: "e.g. Pune, Maharashtra"
    });
    const webF = createFormField("prof-web", "Institution Website", {
      type: "url",
      fullWidth: true,
      value: inst.website || "",
      placeholder: "https://example.edu"
    });

    [nameField, emailRO, staffNameF, phoneF, contactF, cityF, webF].forEach((f) => grid.appendChild(f.wrap));
    form.appendChild(grid);

    const actions = el("div", "btn-row");
    actions.style.marginTop = "var(--space-4)";
    const saveBtn = el(
      "button",
      canResubmit ? "btn btn--secondary" : "btn btn--primary",
      canResubmit ? "Save changes only" : "Save Permitted Profile Fields"
    );
    saveBtn.type = "button";
    actions.appendChild(saveBtn);
    let resendBtn = null;
    if (canResubmit) {
      resendBtn = el("button", "btn btn--primary", "Save changes & resend for approval");
      resendBtn.type = "button";
      actions.appendChild(resendBtn);
    }
    form.appendChild(actions);

    async function submitInstituteProfile(resubmitForApproval) {
      clearAlerts();
      [nameField, staffNameF, phoneF, contactF, cityF, webF].forEach((f) => setFieldError(f.input, f.err, ""));
      const payload = {
        fullName: staffNameF.input.value,
        phone: phoneF.input.value,
        officeContact: contactF.input.value,
        city: cityF.input.value,
        website: webF.input.value
      };
      if (!verified) {
        payload.institutionName = nameField.input.value;
      }
      const check = V.validateInstituteProfileUpdate(payload, { lockInstitutionIdentity: verified });
      if (!check.valid) {
        const map = { institutionName: nameField, fullName: staffNameF, phone: phoneF, officeContact: contactF, city: cityF, website: webF };
        Object.entries(check.errors).forEach(([k, msg]) => {
          if (map[k]) setFieldError(map[k].input, map[k].err, msg);
        });
        showError(summarizeFieldErrors(check.errors, "Please fix the highlighted profile fields."));
        return;
      }
      saveBtn.disabled = true;
      if (resendBtn) resendBtn.disabled = true;
      try {
        const body = { ...check.sanitized, resubmitForApproval: Boolean(resubmitForApproval) };
        const res = await apiFetch("/api/institute/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });
        state.profileData = res;
        if (state.user) {
          if (res.staff) {
            state.user.fullName = res.staff.fullName || state.user.fullName;
            state.user.phone = res.staff.phone || state.user.phone;
          }
          if (res.institute) {
            state.user.institutionName = res.institute.name || state.user.institutionName;
            state.user.verificationStatus = res.institute.verificationStatus || state.user.verificationStatus;
          }
        }
        updateHeaderSummary();
        showSuccess(res.message || "Institution profile updated.");
        await handleRouteChange();
      } catch (err) {
        const map = { institutionName: nameField, fullName: staffNameF, phone: phoneF, officeContact: contactF, city: cityF, website: webF };
        const fieldErrs = (err.data && err.data.errors) || {};
        Object.entries(fieldErrs).forEach(([k, msg]) => {
          if (map[k]) setFieldError(map[k].input, map[k].err, msg);
        });
        showError(summarizeFieldErrors(fieldErrs, err.message));
      } finally {
        saveBtn.disabled = false;
        if (resendBtn) resendBtn.disabled = false;
      }
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      submitInstituteProfile(canResubmit);
    });
    saveBtn.addEventListener("click", () => submitInstituteProfile(false));
    if (resendBtn) resendBtn.addEventListener("click", () => submitInstituteProfile(true));

    panel.appendChild(form);
    viewRoot.appendChild(panel);

    // Verification history
    if ((prof.verificationHistory || []).length > 0) {
      const histPanel = el("section", "panel");
      histPanel.appendChild(el("h3", "panel__title", "Account Verification History"));
      const ul = el("ul", "institute-timeline");
      ul.style.marginTop = "var(--space-3)";
      prof.verificationHistory.forEach((h) => {
        const li = el("li", "institute-timeline__item");
        const top = el("div", "institute-timeline__head");
        top.appendChild(el("strong", "", h.outcome));
        top.appendChild(el("span", "panel__subtitle", `${h.decidedByName || h.decidedByRole} · ${formatDateTime(h.decidedAt)}`));
        li.appendChild(top);
        if (h.reason) li.appendChild(el("div", "", h.reason));
        ul.appendChild(li);
      });
      histPanel.appendChild(ul);
      viewRoot.appendChild(histPanel);
    }
  }

  async function renderMemberVerificationPanel() {
    const data = await apiFetch("/api/institute/verification-queue");
    const queue = data.queue || [];
    const panel = el("section", "panel");
    const hdr = el("div", "panel__header");
    const left = el("div");
    left.appendChild(el("h2", "panel__title", "Student & Faculty Affiliation Verification"));
    left.appendChild(el("p", "panel__subtitle", data.integration ? data.integration.message : ""));
    hdr.appendChild(left);

    const hasBulk = queue.some((q) => q.match && q.match.canBulkVerify);
    if (hasBulk) {
      const bulkBtn = el("button", "btn btn--primary btn--sm", "Verify Selected Roster Matches");
      bulkBtn.type = "button";
      bulkBtn.addEventListener("click", async () => {
        const selected = Array.from(panel.querySelectorAll(".bulk-cb:checked")).map((c) => c.value);
        if (selected.length === 0) {
          showError("Select at least one roster-matched account.");
          return;
        }
        try {
          const r = await apiFetch("/api/institute/verify-bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userIds: selected })
          });
          showSuccess(`Verified ${r.verifiedIds.length} roster-matched account(s).`);
          await handleRouteChange();
        } catch (err) {
          showError(err.message);
        }
      });
      hdr.appendChild(bulkBtn);
    }
    panel.appendChild(hdr);

    if (queue.length === 0) {
      panel.appendChild(
        createEmptyState(
          "No pending student or faculty affiliations",
          "New registrations selecting your institution appear here for manual or roster-assisted verification."
        )
      );
    } else {
      const qDepts = [...new Set(queue.map((q) => q.department).filter(Boolean))];
      const deptFilterWrap = el("div", "institute-filter-bar");
      deptFilterWrap.style.marginBottom = "var(--space-4)";
      const queueListEl = el("div", "queue-list");
      const memDeptFilter = createSearchableDepartmentFilter("mem-f-dept", "Search by Department", qDepts, "", renderMemList);
      deptFilterWrap.appendChild(memDeptFilter.wrap);
      panel.appendChild(deptFilterWrap);
      panel.appendChild(queueListEl);

      function renderMemList(deptNeedle) {
        queueListEl.innerHTML = "";
        const needle = String(deptNeedle !== undefined ? deptNeedle : memDeptFilter.input.value || "").trim().toLowerCase();
        const visibleQueue = needle
          ? queue.filter((q) => String(q.department || "").toLowerCase().includes(needle))
          : queue;

        if (visibleQueue.length === 0) {
          queueListEl.appendChild(
            createEmptyState(
              "No matching members in queue",
              "Try clearing or adjusting the department search filter."
            )
          );
          return;
        }

        visibleQueue.forEach((item) => {
          const card = el("article", "data-card");
          const top = el("div", "data-card__top");
          const titleWrap = el("div", "inline-actions");
          if (item.match && item.match.canBulkVerify) {
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.className = "bulk-cb";
            cb.value = item.id;
            cb.setAttribute("aria-label", `Select ${item.fullName}`);
            titleWrap.appendChild(cb);
          }
          titleWrap.appendChild(el("strong", "", `${item.fullName} (${item.role === "student" ? "Student" : "Faculty"})`));
          top.appendChild(titleWrap);
          top.appendChild(statusPill(item.verificationStatus));
          card.appendChild(top);

          const meta = el("div", "meta-grid");
          addMetaItem(meta, "Email", item.email);
          addMetaItem(meta, "Department", item.department);
          if (item.role === "student") {
            addMetaItem(meta, "Program", item.program);
            addMetaItem(meta, "Study year", item.studyYear);
            addMetaItem(meta, "Enrollment", item.enrollmentNumber);
          } else {
            addMetaItem(meta, "Designation", item.designation);
          }
          if (item.match) addMetaItem(meta, "Roster check", `${item.match.matchStatus} (${item.match.reason})`);
          card.appendChild(meta);

          const rField = createFormField(`m-reason-${item.id}`, "Review note / correction or rejection reason", {
            placeholder: "Required (min 5 characters) when requesting correction or rejecting"
          });
          card.appendChild(rField.wrap);

          const btns = el("div", "inline-actions");
          ["Verified", "Needs correction", "Rejected"].forEach((out) => {
            const b = el("button", out === "Verified" ? "btn btn--green btn--sm" : out === "Needs correction" ? "btn btn--secondary btn--sm" : "btn btn--ghost btn--sm", out === "Verified" ? "Verify" : out);
            b.type = "button";
            b.addEventListener("click", async () => {
              clearAlerts();
              setFieldError(rField.input, rField.err, "");
              const reasonVal = rField.input.value.trim();
              if (out !== "Verified" && reasonVal.length < 5) {
                const msg = `Review note / reason is required (at least 5 characters) before marking "${out}".`;
                setFieldError(rField.input, rField.err, msg);
                showError(msg);
                rField.input.focus();
                return;
              }
              try {
                await apiFetch("/api/institute/verify", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ userId: item.id, outcome: out, reason: reasonVal })
                });
                showSuccess(`${item.fullName} updated to ${out}.`);
                await handleRouteChange();
              } catch (err) {
                setFieldError(rField.input, rField.err, err.message);
                showError(err.message);
              }
            });
            btns.appendChild(b);
          });
          card.appendChild(btns);
          queueListEl.appendChild(card);
        });
      }
      renderMemList("");
    }
    viewRoot.appendChild(panel);
  }

  async function renderStudentCredentialsPanel() {
    const data = await apiFetch("/api/institute/student-credentials");
    const docs = data.documents || [];
    const skills = data.skills || [];
    const panel = el("section", "panel");
    panel.appendChild(el("h2", "panel__title", "Student Documents & Skill Certificates"));
    panel.appendChild(el("p", "panel__subtitle", "Verify uploaded student academic documents and skill certificates for your institution."));

    const all = [
      ...docs.map((d) => ({ kind: "document", id: d.id, title: `${d.student_name} (${d.enrollment_number || ""}): ${d.title}`, sub: d.document_type || d.documentType, status: d.status })),
      ...skills.map((s) => ({ kind: "skill", id: s.id, title: `${s.student_name} (${s.enrollment_number || ""}): ${s.skill_name} — ${s.certificate_title}`, sub: `${s.issuer || ""} (${s.issue_date || ""})`, status: s.verification_status }))
    ];

    if (all.length === 0) {
      panel.appendChild(
        createEmptyState(
          "No student documents or certificates awaiting review",
          "Uploaded documents and skill certificates submitted by your students appear here."
        )
      );
    } else {
      const list = el("div", "queue-list");
      list.style.marginTop = "var(--space-4)";
      all.forEach((c) => {
        const card = el("article", "data-card");
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("h3", "data-card__title", c.title));
        left.appendChild(el("p", "data-card__subtitle", c.sub));
        top.appendChild(left);
        top.appendChild(statusPill(c.status));
        card.appendChild(top);

        const rField = createFormField(`c-reason-${c.id}`, "Action required note (if requesting action)", {
          placeholder: "Explain what needs to be updated"
        });
        card.appendChild(rField.wrap);

        const btns = el("div", "inline-actions");
        const viewLink = el("a", "btn btn--ghost btn--sm", "Inspect File");
        const rawFileUrl = `/api/v1/institute/student-credentials/${c.kind}/${encodeURIComponent(c.id)}/file`;
        viewLink.href = window.PortalApi ? window.PortalApi.normalizeApiUrl(rawFileUrl) : rawFileUrl;
        viewLink.target = "_blank";
        viewLink.rel = "noopener noreferrer";
        btns.appendChild(viewLink);

        ["Verified", "Action Required"].forEach((out) => {
          const b = el("button", out === "Verified" ? "btn btn--green btn--sm" : "btn btn--secondary btn--sm", out);
          b.type = "button";
          b.addEventListener("click", async () => {
            clearAlerts();
            setFieldError(rField.input, rField.err, "");
            const reasonVal = rField.input.value.trim();
            if (out === "Action Required" && reasonVal.length < 5) {
              const msg = "Action required note is required (at least 5 characters) explaining what the student needs to fix.";
              setFieldError(rField.input, rField.err, msg);
              showError(msg);
              rField.input.focus();
              return;
            }
            try {
              const res = await apiFetch("/api/institute/student-credentials/review", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ kind: c.kind, id: c.id, outcome: out, reason: reasonVal })
              });
              showSuccess(res.message);
              await handleRouteChange();
            } catch (err) {
              setFieldError(rField.input, rField.err, err.message);
              showError(err.message);
            }
          });
          btns.appendChild(b);
        });
        card.appendChild(btns);
        list.appendChild(card);
      });
      panel.appendChild(list);
    }
    viewRoot.appendChild(panel);
  }

  // ---------- 10. NOTIFICATIONS ----------
  async function renderNotifications() {
    const data = await apiFetch("/api/institute/notifications");
    const notifications = data.notifications || [];
    const deadlines = data.upcomingDeadlines || [];
    state.unreadCount = data.unreadCount || 0;
    updateHeaderSummary();
    renderNav();

    const markAllBtn = el("button", "btn btn--secondary btn--sm", "Mark All as Read");
    markAllBtn.type = "button";
    markAllBtn.disabled = state.unreadCount === 0;
    markAllBtn.addEventListener("click", async () => {
      await apiFetch("/api/institute/notifications/read-all", { method: "POST" });
      await handleRouteChange();
    });
    pageHeaderActions.appendChild(markAllBtn);

    const split = el("div", "institute-split-grid");

    const nPanel = el("section", "panel");
    const nHdr = el("div", "panel__header");
    nHdr.appendChild(el("h2", "panel__title", `Activity Notifications (${state.unreadCount} unread)`));
    const filtSel = document.createElement("select");
    filtSel.className = "form-select";
    filtSel.style.width = "auto";
    filtSel.setAttribute("aria-label", "Filter notifications");
    [
      { value: "all", label: "All notifications" },
      { value: "unread", label: "Unread only" }
    ].forEach((o) => {
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label;
      if (state.notifFilter === o.value) opt.selected = true;
      filtSel.appendChild(opt);
    });
    filtSel.addEventListener("change", () => {
      state.notifFilter = filtSel.value;
      renderNotificationsList();
    });
    nHdr.appendChild(filtSel);
    nPanel.appendChild(nHdr);

    const listWrap = el("div", "queue-list");
    const renderNotificationsList = () => {
      listWrap.innerHTML = "";
      const items = state.notifFilter === "unread" ? notifications.filter((n) => !n.isRead) : notifications;
      if (items.length === 0) {
        listWrap.appendChild(
          createEmptyState(
            state.notifFilter === "unread" ? "No unread notifications" : "No notifications yet",
            "Real system events — company submissions, resubmissions, event responses, representative updates, and placement notices — appear here."
          )
        );
        return;
      }
      items.forEach((n) => {
        const card = el("article", `data-card ${!n.isRead ? "company-section-box--lavender" : ""}`);
        const top = el("div", "data-card__top");
        const left = el("div");
        left.appendChild(el("strong", "", n.title));
        left.appendChild(el("div", "panel__subtitle", formatDateTime(n.createdAt)));
        top.appendChild(left);
        top.appendChild(statusPill(n.isRead ? "Read" : "Unread"));
        card.appendChild(top);
        if (n.message) card.appendChild(el("p", "company-prose", n.message));

        const acts = el("div", "inline-actions");
        if (n.targetView && NAV_ITEMS.some((nav) => nav.key === n.targetView)) {
          const openBtn = el("button", "btn btn--primary btn--sm", "Open Record");
          openBtn.type = "button";
          openBtn.addEventListener("click", async () => {
            if (!n.isRead) {
              await apiFetch(`/api/institute/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
            }
            navigate(n.targetView);
          });
          acts.appendChild(openBtn);
        }
        if (!n.isRead) {
          const rBtn = el("button", "btn btn--secondary btn--sm", "Mark Read");
          rBtn.type = "button";
          rBtn.addEventListener("click", async () => {
            await apiFetch(`/api/institute/notifications/${encodeURIComponent(n.id)}/read`, { method: "POST" });
            await handleRouteChange();
          });
          acts.appendChild(rBtn);
        }
        card.appendChild(acts);
        listWrap.appendChild(card);
      });
    };
    nPanel.appendChild(listWrap);
    renderNotificationsList();
    split.appendChild(nPanel);

    const dPanel = el("section", "panel");
    dPanel.appendChild(el("h2", "panel__title", "Upcoming Deadlines & Events"));
    dPanel.appendChild(el("p", "panel__subtitle", "Active deadlines and accepted campus events within the next 14 days."));
    if (deadlines.length === 0) {
      dPanel.appendChild(
        createEmptyState(
          "No upcoming deadlines",
          "Approved active opportunity deadlines and scheduled industry events appear here automatically."
        )
      );
    } else {
      const ul = el("ul", "company-list-compact");
      ul.style.marginTop = "var(--space-3)";
      deadlines.forEach((d) => {
        const li = el("li", "company-list-compact__item");
        const left = el("div");
        left.appendChild(el("strong", "", d.title));
        left.appendChild(el("div", "panel__subtitle", `${d.kind}${d.subtitle ? ` · ${d.subtitle}` : ""}`));
        const right = el("div", "inline-actions");
        right.appendChild(statusPill(formatDate(d.date)));
        const b = el("button", "btn btn--ghost btn--sm", "Open");
        b.type = "button";
        b.addEventListener("click", () => navigate(d.targetView || "overview"));
        right.appendChild(b);
        li.appendChild(left);
        li.appendChild(right);
        ul.appendChild(li);
      });
      dPanel.appendChild(ul);
    }
    split.appendChild(dPanel);

    viewRoot.appendChild(split);
  }

  // ---------- Router ----------
  async function renderRoute(viewOverride) {
    const view = viewOverride || state.route.view;
    clearAlerts();
    const meta = PAGE_META[view] || PAGE_META.overview;
    if (pageTitleEl) pageTitleEl.textContent = meta.title;
    if (pageSubtitleEl) pageSubtitleEl.textContent = meta.subtitle;
    if (pageHeaderActions) pageHeaderActions.innerHTML = "";
    renderBreadcrumbs(view);
    renderNav();

    viewRoot.innerHTML = `<div class="panel loading-box">Loading ${meta.title}...</div>`;
    try {
      viewRoot.innerHTML = "";
      if (view === "overview") await renderOverview();
      else if (view === "opportunities") await renderOpportunityReview();
      else if (view === "applications") await renderApplications();
      else if (view === "internships") await renderInternships();
      else if (view === "faculty-activities") await renderFacultyActivities();
      else if (view === "events") await renderEvents();
      else if (view === "collaborations") await renderCollaborations();
      else if (view === "reports") await renderReports();
      else if (view === "profile") await renderProfile();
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
              updateHeaderSummary();
            }
          }
        });
      }
      else await renderOverview();
    } catch (err) {
      viewRoot.innerHTML = "";
      showError(err.message || "Failed to load this section.");
      viewRoot.appendChild(
        createEmptyState("Unable to load section", err.message || "Please try again.", "Retry", () => handleRouteChange())
      );
    }
  }

  async function handleRouteChange() {
    state.route = parseRoute();
    await renderRoute();
  }

  async function init() {
    try {
      const [meData, catData, profData, notifData] = await Promise.all([
        apiFetch("/api/auth/me"),
        apiFetch("/api/catalog"),
        apiFetch("/api/institute/profile"),
        apiFetch("/api/institute/notifications")
      ]);

      state.user = meData.user;
      if (!state.user || state.user.role !== "institution") {
        window.location.replace("portal.html");
        return;
      }
      state.catalog = catData;
      state.profileData = profData;
      state.unreadCount = notifData.unreadCount || 0;

      updateHeaderSummary();
      window.addEventListener("hashchange", handleRouteChange);
      await handleRouteChange();
    } catch (err) {
      if (err && err.message !== "Authentication required.") {
        showError(err.message || "Could not initialize the Institute Workspace.");
      }
    }
  }

  init();
})();
