/* ==========================================================================
   Shared Read-Only Student Portfolio View (/portfolio.html?token=...)
   ========================================================================== */

(() => {
  const root = document.getElementById("shared-portfolio-root");
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token") || "";

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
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

  function statusPill(status) {
    const span = el("span");
    if (status === "Verified") span.className = "status-pill status-pill--verified";
    else if (status === "Action Required") span.className = "status-pill status-pill--correction";
    else span.className = "status-pill status-pill--pending";
    span.textContent = status;
    return span;
  }

  function renderError(msg) {
    root.innerHTML = "";
    const panel = el("section", "panel");
    const box = el("div", "empty-state");
    box.appendChild(el("h1", "empty-state__title", "Portfolio unavailable"));
    box.appendChild(el("p", "empty-state__desc", msg));
    const link = el("a", "btn btn--primary", "Go to portal home");
    link.href = "index.html";
    box.appendChild(link);
    panel.appendChild(box);
    root.appendChild(panel);
  }

  function renderPortfolio(p) {
    root.innerHTML = "";
    const wrap = el("div");
    wrap.style.display = "flex";
    wrap.style.flexDirection = "column";
    wrap.style.gap = "var(--space-5)";

    // Header
    const header = el("section", "panel panel--lavender");
    const top = el("div", "item-card__top");
    const left = el("div");
    left.appendChild(el("h1", "page-header__title", p.student.fullName));
    if (p.profile.headline) {
      left.appendChild(el("p", "page-header__subtitle", p.profile.headline));
    }
    const instLine = [
      p.student.institutionName,
      p.student.department,
      p.student.program,
      p.student.studyYear
    ]
      .filter(Boolean)
      .join(" · ");
    left.appendChild(el("p", "item-card__subtitle", instLine));
    top.appendChild(left);
    top.appendChild(statusPill(p.student.verificationStatus));
    header.appendChild(top);

    if (p.profile.bio) {
      const bio = el("p");
      bio.style.marginTop = "var(--space-4)";
      bio.style.marginBottom = "0";
      bio.textContent = p.profile.bio;
      header.appendChild(bio);
    }

    if (p.student.email || p.student.phone || p.profile.linkedinUrl || p.profile.githubUrl) {
      const meta = el("div", "meta-grid");
      meta.style.marginTop = "var(--space-4)";
      if (p.student.email) meta.appendChild(el("div", "", `Email: ${p.student.email}`));
      if (p.student.phone) meta.appendChild(el("div", "", `Phone: ${p.student.phone}`));
      if (p.profile.linkedinUrl) {
        const d = el("div");
        const a = el("a", "", "LinkedIn / Profile");
        a.href = p.profile.linkedinUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        d.appendChild(a);
        meta.appendChild(d);
      }
      if (p.profile.githubUrl) {
        const d = el("div");
        const a = el("a", "", "GitHub / Work");
        a.href = p.profile.githubUrl;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        d.appendChild(a);
        meta.appendChild(d);
      }
      header.appendChild(meta);
    }
    wrap.appendChild(header);

    // Skills (clearly distinguish verified vs unverified)
    const skillsPanel = el("section", "panel");
    skillsPanel.appendChild(el("h2", "panel__title", "Certificate-Backed Skills"));
    if (!p.skills || p.skills.length === 0) {
      skillsPanel.appendChild(el("p", "item-card__subtitle", "No skills listed yet."));
    } else {
      const list = el("div", "grid-cards grid-cards--2");
      list.style.marginTop = "var(--space-4)";
      p.skills.forEach((s) => {
        const card = el("article", "item-card item-card--muted");
        const cardTop = el("div", "item-card__top");
        const info = el("div");
        info.appendChild(el("h3", "item-card__title", s.skillName));
        info.appendChild(el("p", "item-card__subtitle", `${s.certificateTitle} — ${s.issuer} (${formatDate(s.issueDate)})`));
        cardTop.appendChild(info);
        cardTop.appendChild(statusPill(s.verificationStatus));
        card.appendChild(cardTop);
        list.appendChild(card);
      });
      skillsPanel.appendChild(list);
    }
    wrap.appendChild(skillsPanel);

    // Helper for list sections
    function addSection(title, items, renderItem) {
      if (!items || items.length === 0) return;
      const sec = el("section", "panel");
      sec.appendChild(el("h2", "panel__title", title));
      const grid = el("div", "grid-cards");
      grid.style.marginTop = "var(--space-4)";
      items.forEach((item) => grid.appendChild(renderItem(item)));
      sec.appendChild(grid);
      wrap.appendChild(sec);
    }

    addSection("Education", p.education, (e) => {
      const c = el("article", "item-card item-card--muted");
      c.appendChild(el("h3", "item-card__title", `${e.degree}${e.fieldOfStudy ? ` — ${e.fieldOfStudy}` : ""}`));
      c.appendChild(el("p", "item-card__subtitle", `${e.institution} (${e.startYear}–${e.endYear || "Present"})`));
      if (e.grade) c.appendChild(el("div", "", `Grade: ${e.grade}`));
      return c;
    });

    addSection("Projects & Experience", p.experienceAndProjects, (x) => {
      const c = el("article", "item-card item-card--muted");
      c.appendChild(el("h3", "item-card__title", `${x.title} (${x.kind === "experience" ? "Experience" : "Project"})`));
      c.appendChild(el("p", "item-card__subtitle", `${x.organization || "Independent"} · ${formatDate(x.startDate)}${x.endDate ? ` to ${formatDate(x.endDate)}` : ""}`));
      c.appendChild(el("p", "", x.description));
      return c;
    });

    addSection("Completed Training", p.completedTrainings, (t) => {
      const c = el("article", "item-card item-card--muted");
      c.appendChild(el("h3", "item-card__title", t.title));
      c.appendChild(el("p", "item-card__subtitle", `${t.companyName}${t.deliveryMode ? ` · ${t.deliveryMode}` : ""}`));
      return c;
    });

    addSection("Completed Internships", p.internships, (i) => {
      const c = el("article", "item-card item-card--muted");
      c.appendChild(el("h3", "item-card__title", i.title));
      c.appendChild(el("p", "item-card__subtitle", `${i.companyName} · ${formatDate(i.startDate)} to ${formatDate(i.endDate)}`));
      if (i.completionRecord && i.completionRecord.summary) {
        c.appendChild(el("p", "", i.completionRecord.summary));
      }
      return c;
    });

    addSection("Achievements", p.achievements, (a) => {
      const c = el("article", "item-card item-card--muted");
      const top = el("div", "item-card__top");
      const info = el("div");
      info.appendChild(el("h3", "item-card__title", a.title));
      info.appendChild(el("p", "item-card__subtitle", `${a.issuer} · ${formatDate(a.date)}`));
      top.appendChild(info);
      if (a.hasCertificate || (a.certificate && a.certificate.fileName)) {
        top.appendChild(el("span", "chip chip--mint", "Certificate attached"));
      }
      c.appendChild(top);
      if (a.description) c.appendChild(el("p", "", a.description));
      return c;
    });

    root.appendChild(wrap);
  }

  async function init() {
    if (!token) {
      renderError("No portfolio share token was provided.");
      return;
    }
    try {
      const res = await fetch(`/api/portfolio/shared/${encodeURIComponent(token)}`, {
        headers: { Accept: "application/json" }
      });
      const data = await res.json();
      if (!res.ok) {
        renderError(data.error || "Shared portfolio link is unavailable or disabled.");
        return;
      }
      renderPortfolio(data.portfolio);
    } catch {
      renderError("Unable to load shared portfolio right now.");
    }
  }

  init();
})();
