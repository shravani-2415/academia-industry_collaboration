/* ==========================================================================
   Authenticated Portal Workspace & Role-Authorized Verification Queues
   ========================================================================== */

(() => {
  const accountSubtitle = document.getElementById("account-subtitle");
  const accountStatusPill = document.getElementById("account-status-pill");
  const accountDetails = document.getElementById("account-details");
  const errorBanner = document.getElementById("portal-error-banner");
  const successBanner = document.getElementById("portal-success-banner");
  const logoutBtn = document.getElementById("logout-btn");

  const verificationSection = document.getElementById("verification-section");
  const queueHeading = document.getElementById("queue-heading");
  const queueSubtitle = document.getElementById("queue-subtitle");
  const integrationNotice = document.getElementById("integration-notice");
  const queueList = document.getElementById("queue-list");
  const bulkVerifyBtn = document.getElementById("bulk-verify-btn");

  const historySection = document.getElementById("history-section");
  const historyList = document.getElementById("history-list");

  let currentUser = null;
  let currentQueue = [];

  const ROLE_TITLES = {
    admin: "Platform Admin",
    institution: "Institution Staff",
    company: "Company Recruiter",
    faculty: "Faculty Member",
    student: "Student"
  };

  function statusClass(status) {
    if (status === "Verified") return "status-pill status-pill--verified";
    if (status === "Needs correction") return "status-pill status-pill--correction";
    if (status === "Rejected") return "status-pill status-pill--rejected";
    return "status-pill status-pill--pending";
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

  function addMeta(parent, label, value) {
    if (!value) return;
    const div = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = `${label}: `;
    div.appendChild(strong);
    div.appendChild(document.createTextNode(value));
    parent.appendChild(div);
  }

  function renderAccountSummary(user) {
    accountSubtitle.textContent = `Signed in as ${ROLE_TITLES[user.role] || user.role} (${user.email}). Status is read-only and controlled by the authorized reviewer.`;
    accountStatusPill.className = statusClass(user.verificationStatus);
    accountStatusPill.textContent = user.verificationStatus;

    accountDetails.innerHTML = "";
    addMeta(accountDetails, "Role", ROLE_TITLES[user.role] || user.role);
    addMeta(accountDetails, "Email", user.email);
    if (user.fullName) addMeta(accountDetails, "Name", user.fullName);
    if (user.institutionName) addMeta(accountDetails, "Institution", user.institutionName);
    if (user.department) addMeta(accountDetails, "Department", user.department);
    if (user.program) addMeta(accountDetails, "Course or program", user.program);
    if (user.studyYear) addMeta(accountDetails, "Study year", user.studyYear);
    if (user.enrollmentNumber) addMeta(accountDetails, "Roll or enrollment number", user.enrollmentNumber);
    if (user.office) addMeta(accountDetails, "Office or department", user.office);
    if (user.designation) addMeta(accountDetails, "Designation", user.designation);
    if (user.companyName) addMeta(accountDetails, "Company", user.companyName);
    if (user.recruiterName) addMeta(accountDetails, "Recruiter", user.recruiterName);
    if (user.recruiterRole) addMeta(accountDetails, "Recruiter role", user.recruiterRole);
  }

  function renderHistory(items) {
    if (!Array.isArray(items) || items.length === 0) {
      historySection.hidden = true;
      return;
    }
    historySection.hidden = false;
    historyList.innerHTML = "";
    items.forEach((h) => {
      const li = document.createElement("li");
      li.className = "history-item";

      const left = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = `${h.targetName || h.targetType} — ${h.outcome}`;
      left.appendChild(title);
      const details = document.createElement("div");
      details.style.color = "var(--color-text-secondary)";
      details.textContent = `Reviewed by ${h.decidedByName} on ${new Date(h.decidedAt).toLocaleString()} · ${h.reason}`;
      left.appendChild(details);

      const pill = document.createElement("span");
      pill.className = statusClass(h.outcome);
      pill.textContent = h.outcome;

      li.appendChild(left);
      li.appendChild(pill);
      historyList.appendChild(li);
    });
  }

  function createDecisionControls(item, onDecision) {
    const actionsWrap = document.createElement("div");

    const reasonRow = document.createElement("div");
    reasonRow.className = "reason-row";
    const reasonLabel = document.createElement("label");
    reasonLabel.className = "form-label";
    reasonLabel.textContent = "Review note or correction/rejection reason";
    const reasonId = `reason-${item.id || item.targetId}`;
    reasonLabel.setAttribute("for", reasonId);
    const reasonInput = document.createElement("input");
    reasonInput.type = "text";
    reasonInput.id = reasonId;
    reasonInput.className = "form-input";
    reasonInput.placeholder = "Required when requesting correction or rejecting";
    reasonRow.appendChild(reasonLabel);
    reasonRow.appendChild(reasonInput);

    const btnBar = document.createElement("div");
    btnBar.className = "queue-item__actions";

    const approveBtn = document.createElement("button");
    approveBtn.type = "button";
    approveBtn.className = "btn btn--green btn--sm";
    approveBtn.textContent = "Verify";
    approveBtn.addEventListener("click", () => onDecision("Verified", reasonInput.value));

    const correctionBtn = document.createElement("button");
    correctionBtn.type = "button";
    correctionBtn.className = "btn btn--secondary btn--sm";
    correctionBtn.textContent = "Needs correction";
    correctionBtn.addEventListener("click", () => onDecision("Needs correction", reasonInput.value));

    const rejectBtn = document.createElement("button");
    rejectBtn.type = "button";
    rejectBtn.className = "btn btn--ghost btn--sm";
    rejectBtn.textContent = "Reject";
    rejectBtn.addEventListener("click", () => onDecision("Rejected", reasonInput.value));

    btnBar.appendChild(approveBtn);
    btnBar.appendChild(correctionBtn);
    btnBar.appendChild(rejectBtn);

    actionsWrap.appendChild(reasonRow);
    actionsWrap.appendChild(btnBar);
    return actionsWrap;
  }

  async function loadAdminQueue() {
    const res = await fetch("/api/admin/verification-queue", {
      headers: { Accept: "application/json" }
    });
    if (!res.ok) return;
    const data = await res.json();
    verificationSection.hidden = false;
    queueHeading.textContent = "Institute & Company verification queue";
    queueSubtitle.textContent =
      "Only Platform Admin can verify, request correction, or reject institute and company accounts.";
    integrationNotice.hidden = true;
    bulkVerifyBtn.hidden = true;

    queueList.innerHTML = "";
    if (!data.queue || data.queue.length === 0) {
      const empty = document.createElement("p");
      empty.className = "auth-card__subtitle";
      empty.textContent = "No institutes or companies are currently awaiting verification.";
      queueList.appendChild(empty);
    } else {
      data.queue.forEach((item) => {
        const card = document.createElement("article");
        card.className = "queue-item";

        const header = document.createElement("div");
        header.className = "queue-item__header";
        const title = document.createElement("strong");
        title.textContent = `${item.name} (${item.targetType === "institute" ? "Institute" : "Company"})`;
        const pill = document.createElement("span");
        pill.className = statusClass(item.verificationStatus);
        pill.textContent = item.verificationStatus;
        header.appendChild(title);
        header.appendChild(pill);
        card.appendChild(header);

        const meta = document.createElement("div");
        meta.className = "queue-item__meta";
        addMeta(meta, "Official email", item.officialEmail);
        if (item.targetType === "company") {
          addMeta(meta, "Recruiter", `${item.recruiterName} (${item.recruiterRole})`);
          addMeta(meta, "Recruiter phone", item.recruiterPhone);
          addMeta(meta, "Business details", item.businessDetails);
        }
        card.appendChild(meta);

        card.appendChild(
          createDecisionControls(item, async (outcome, reason) => {
            showError("");
            showSuccess("");
            const vRes = await fetch("/api/admin/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({
                targetType: item.targetType,
                targetId: item.targetId,
                outcome,
                reason
              })
            });
            const vData = await vRes.json();
            if (!vRes.ok) {
              showError(vData.error || "Verification update failed.");
              return;
            }
            showSuccess(`${item.name} updated to ${outcome}.`);
            await loadAdminQueue();
          })
        );

        queueList.appendChild(card);
      });
    }

    renderHistory(data.history || []);
  }

  async function loadInstituteQueue() {
    const res = await fetch("/api/institute/verification-queue", {
      headers: { Accept: "application/json" }
    });
    if (!res.ok) return;
    const data = await res.json();
    currentQueue = data.queue || [];

    verificationSection.hidden = false;
    queueHeading.textContent = `Student & Faculty verification queue — ${data.institute.name}`;
    queueSubtitle.textContent =
      "Focused queue of students and faculty affiliated with your institution who are awaiting verification or need correction.";

    integrationNotice.hidden = false;
    integrationNotice.textContent = data.integration.message;

    const hasRosterMatches = currentQueue.some((item) => item.match && item.match.canBulkVerify);
    bulkVerifyBtn.hidden = !hasRosterMatches;

    queueList.innerHTML = "";
    if (currentQueue.length === 0) {
      const empty = document.createElement("p");
      empty.className = "auth-card__subtitle";
      empty.textContent = "No students or faculty from your institution are awaiting verification.";
      queueList.appendChild(empty);
    } else {
      currentQueue.forEach((item) => {
        const card = document.createElement("article");
        card.className = "queue-item";

        const header = document.createElement("div");
        header.className = "queue-item__header";

        const leftTitle = document.createElement("div");
        leftTitle.style.display = "flex";
        leftTitle.style.alignItems = "center";
        leftTitle.style.gap = "0.5rem";
        if (item.match && item.match.canBulkVerify) {
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "bulk-match-checkbox";
          cb.value = item.id;
          cb.setAttribute("aria-label", `Select ${item.fullName} for bulk verification`);
          leftTitle.appendChild(cb);
        }
        const title = document.createElement("strong");
        title.textContent = `${item.fullName} (${item.role === "student" ? "Student" : "Faculty"})`;
        leftTitle.appendChild(title);

        const pill = document.createElement("span");
        pill.className = statusClass(item.verificationStatus);
        pill.textContent = item.verificationStatus;

        header.appendChild(leftTitle);
        header.appendChild(pill);
        card.appendChild(header);

        const meta = document.createElement("div");
        meta.className = "queue-item__meta";
        addMeta(meta, "Institution", item.institutionName);
        addMeta(meta, "Department", item.department);
        if (item.role === "student") {
          addMeta(meta, "Course / program", item.program);
          addMeta(meta, "Study year", item.studyYear);
          addMeta(meta, "Roll / enrollment number", item.enrollmentNumber);
          addMeta(meta, "Phone", item.phone);
        } else {
          addMeta(meta, "Designation", item.designation);
        }
        addMeta(meta, "Email", item.email);
        if (item.match) {
          addMeta(meta, "Match status", `${item.match.matchStatus} (${item.match.reason})`);
        }
        card.appendChild(meta);

        card.appendChild(
          createDecisionControls(item, async (outcome, reason) => {
            showError("");
            showSuccess("");
            const vRes = await fetch("/api/institute/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({
                userId: item.id,
                outcome,
                reason
              })
            });
            const vData = await vRes.json();
            if (!vRes.ok) {
              showError(vData.error || "Verification update failed.");
              return;
            }
            showSuccess(`${item.fullName} updated to ${outcome}.`);
            await loadInstituteQueue();
          })
        );

        queueList.appendChild(card);
      });
    }

    renderHistory(data.history || []);
  }

  if (bulkVerifyBtn) {
    bulkVerifyBtn.addEventListener("click", async () => {
      showError("");
      showSuccess("");
      const selected = Array.from(
        document.querySelectorAll(".bulk-match-checkbox:checked")
      ).map((el) => el.value);
      if (selected.length === 0) {
        showError("Select at least one roster-matched account to bulk verify.");
        return;
      }
      const res = await fetch("/api/institute/verify-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ userIds: selected })
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || "Bulk verification failed.");
        return;
      }
      showSuccess(`Verified ${data.verifiedIds.length} roster-matched account(s).`);
      await loadInstituteQueue();
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.assign("login.html");
    });
  }

  function createWorkspaceSection(titleText, subtitleText) {
    const shell = document.querySelector(".portal-shell");
    const sec = document.createElement("section");
    sec.className = "auth-card";
    const h2 = document.createElement("h2");
    h2.className = "auth-card__title";
    h2.style.fontSize = "var(--text-xl)";
    h2.textContent = titleText;
    sec.appendChild(h2);
    if (subtitleText) {
      const p = document.createElement("p");
      p.className = "auth-card__subtitle";
      p.style.marginBottom = "var(--space-4)";
      p.textContent = subtitleText;
      sec.appendChild(p);
    }
    shell.appendChild(sec);
    return sec;
  }

  async function loadAdminGovernance() {
    try {
      const [ovRes, logRes] = await Promise.all([
        fetch("/api/v1/admin/overview", { headers: { Accept: "application/json" } }),
        fetch("/api/v1/admin/audit-logs", { headers: { Accept: "application/json" } })
      ]);
      if (!ovRes.ok) return;
      const ov = await ovRes.json();
      const logs = logRes.ok ? (await logRes.json()).auditLogs || [] : [];

      const sec = createWorkspaceSection(
        "Platform Governance & User Access",
        "Centralized account overview. Privileged access changes require your administrator password."
      );
      const list = document.createElement("div");
      list.className = "queue-list";

      (ov.users || []).forEach((u) => {
        const item = document.createElement("article");
        item.className = "queue-item";
        const hdr = document.createElement("div");
        hdr.className = "queue-item__header";
        const ttl = document.createElement("strong");
        ttl.textContent = `${u.fullName || u.email} (${u.role})`;
        const pill = document.createElement("span");
        pill.className = statusClass(u.isActive ? u.verificationStatus : "Rejected");
        pill.textContent = u.isActive ? u.verificationStatus : "Restricted / Inactive";
        hdr.appendChild(ttl);
        hdr.appendChild(pill);
        item.appendChild(hdr);

        const meta = document.createElement("div");
        meta.className = "queue-item__meta";
        addMeta(meta, "Email", u.email);
        if (u.restrictedReason) addMeta(meta, "Restriction reason", u.restrictedReason);
        item.appendChild(meta);

        if (u.id !== currentUser.id) {
          const actions = document.createElement("div");
          actions.className = "queue-item__actions";
          const reasonIn = document.createElement("input");
          reasonIn.type = "text";
          reasonIn.className = "form-input";
          reasonIn.placeholder = "Reason (min 5 chars)";
          const pwIn = document.createElement("input");
          pwIn.type = "password";
          pwIn.className = "form-input";
          pwIn.placeholder = "Confirm admin password";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn--secondary btn--sm";
          btn.textContent = u.isActive ? "Restrict account" : "Restore account";
          btn.addEventListener("click", async () => {
            showError("");
            showSuccess("");
            const r = await fetch(`/api/v1/admin/users/${encodeURIComponent(u.id)}/access`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({
                action: u.isActive ? "restrict" : "restore",
                reason: reasonIn.value,
                confirmPassword: pwIn.value
              })
            });
            const d = await r.json();
            if (!r.ok) {
              showError(d.error || "Access update failed.");
              return;
            }
            showSuccess(d.message);
            sec.remove();
            await loadAdminGovernance();
          });
          actions.appendChild(reasonIn);
          actions.appendChild(pwIn);
          actions.appendChild(btn);
          item.appendChild(actions);
        }
        list.appendChild(item);
      });
      sec.appendChild(list);

      if (logs.length > 0) {
        const logSec = createWorkspaceSection("Audit Log", "Immutable record of privileged platform events.");
        const ul = document.createElement("ul");
        ul.className = "history-list";
        logs.slice(0, 20).forEach((l) => {
          const li = document.createElement("li");
          li.className = "history-item";
          li.textContent = `${l.action} · ${l.targetType}:${l.targetId || ""} · ${l.actorRole || ""} · ${l.createdAt}${l.reason ? ` (${l.reason})` : ""}`;
          ul.appendChild(li);
        });
        logSec.appendChild(ul);
      }
    } catch {
      // Non-fatal if running minimal mode
    }
  }

  async function loadInstituteModuleExtras() {
    try {
      const [postsRes, credRes, repRes, facActRes] = await Promise.all([
        fetch("/api/v1/institute/posts", { headers: { Accept: "application/json" } }),
        fetch("/api/v1/institute/student-credentials", { headers: { Accept: "application/json" } }),
        fetch("/api/v1/institute/reports", { headers: { Accept: "application/json" } }),
        fetch("/api/v1/institute/faculty-activities", { headers: { Accept: "application/json" } })
      ]);
      if (!postsRes.ok) return;
      const posts = await postsRes.json();
      const creds = credRes.ok ? await credRes.json() : { documents: [], skills: [] };
      const reports = repRes.ok ? await repRes.json() : null;
      const facActs = facActRes.ok ? await facActRes.json() : null;

      const postSec = createWorkspaceSection(
        "Company Opportunities & Training Review",
        "Review submitted company opportunities and training programs before routing them to students or faculty."
      );
      const list = document.createElement("div");
      list.className = "queue-list";
      const allPosts = [
        ...(posts.opportunities || []).map((o) => ({ kind: "opportunities", item: o })),
        ...(posts.trainings || []).map((t) => ({ kind: "trainings", item: t }))
      ];
      if (allPosts.length === 0) {
        const p = document.createElement("p");
        p.className = "auth-card__subtitle";
        p.textContent = "No company opportunities or training programs submitted to your institution yet.";
        list.appendChild(p);
      } else {
        allPosts.forEach(({ kind, item }) => {
          const card = document.createElement("article");
          card.className = "queue-item";
          const hdr = document.createElement("div");
          hdr.className = "queue-item__header";
          const ttl = document.createElement("strong");
          ttl.textContent = `${item.title} — ${item.company_name} (${kind === "opportunities" ? item.type : "Training"})`;
          const pill = document.createElement("span");
          pill.className = statusClass(item.institution_approval_status === "Approved" ? "Verified" : item.institution_approval_status);
          pill.textContent = item.institution_approval_status;
          hdr.appendChild(ttl);
          hdr.appendChild(pill);
          card.appendChild(hdr);

          const actions = document.createElement("div");
          actions.className = "queue-item__actions";
          const reasonIn = document.createElement("input");
          reasonIn.type = "text";
          reasonIn.className = "form-input";
          reasonIn.placeholder = "Review feedback or reason";
          ["Approved", "Returned", "Rejected"].forEach((dec) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = dec === "Approved" ? "btn btn--green btn--sm" : "btn btn--secondary btn--sm";
            b.textContent = dec;
            b.addEventListener("click", async () => {
              showError("");
              showSuccess("");
              const r = await fetch(`/api/v1/institute/${kind}/${encodeURIComponent(item.id)}/review`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ decision: dec, reason: reasonIn.value })
              });
              const d = await r.json();
              if (!r.ok) {
                showError(d.error || "Review failed.");
                return;
              }
              showSuccess(d.message);
            });
            actions.appendChild(b);
          });
          actions.appendChild(reasonIn);
          card.appendChild(actions);
          list.appendChild(card);
        });
      }
      postSec.appendChild(list);

      const credSec = createWorkspaceSection(
        "Student Documents & Skill Certificates Review",
        "Verify or request action on affiliated student documents and skill certificates."
      );
      const credList = document.createElement("div");
      credList.className = "queue-list";
      const allCreds = [
        ...(creds.documents || []).map((d) => ({ kind: "document", id: d.id, title: `${d.student_name}: ${d.title} (${d.document_type})`, status: d.status })),
        ...(creds.skills || []).map((s) => ({ kind: "skill", id: s.id, title: `${s.student_name}: ${s.skill_name} — ${s.certificate_title}`, status: s.verification_status }))
      ];
      if (allCreds.length === 0) {
        const p = document.createElement("p");
        p.className = "auth-card__subtitle";
        p.textContent = "No student documents or certificates awaiting review.";
        credList.appendChild(p);
      } else {
        allCreds.forEach((c) => {
          const card = document.createElement("article");
          card.className = "queue-item";
          const hdr = document.createElement("div");
          hdr.className = "queue-item__header";
          const ttl = document.createElement("strong");
          ttl.textContent = c.title;
          const pill = document.createElement("span");
          pill.className = statusClass(c.status);
          pill.textContent = c.status;
          hdr.appendChild(ttl);
          hdr.appendChild(pill);
          card.appendChild(hdr);
          const actions = document.createElement("div");
          actions.className = "queue-item__actions";
          const rIn = document.createElement("input");
          rIn.type = "text";
          rIn.className = "form-input";
          rIn.placeholder = "Action required note (if requesting action)";
          ["Verified", "Action Required"].forEach((out) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = out === "Verified" ? "btn btn--green btn--sm" : "btn btn--secondary btn--sm";
            b.textContent = out;
            b.addEventListener("click", async () => {
              const res = await fetch("/api/v1/institute/student-credentials/review", {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ kind: c.kind, id: c.id, outcome: out, reason: rIn.value })
              });
              const d = await res.json();
              if (!res.ok) showError(d.error || "Review failed.");
              else showSuccess(d.message);
            });
            actions.appendChild(b);
          });
          actions.appendChild(rIn);
          card.appendChild(actions);
          credList.appendChild(card);
        });
      }
      credSec.appendChild(credList);

      if (reports) {
        const repSec = createWorkspaceSection(
          "Institutional Placement & Collaboration Summary",
          "Live metrics calculated strictly from recorded database records."
        );
        const meta = document.createElement("div");
        meta.className = "queue-item__meta";
        addMeta(meta, "Total applications", String(reports.applicationsTotal));
        addMeta(meta, "Selection rate", `${reports.selectionRate.value} (${reports.selectionRate.definition})`);
        repSec.appendChild(meta);
      }

      if (facActs) {
        const facSec = createWorkspaceSection(
          "Faculty Activity & Collaboration Monitoring",
          "Shared records of faculty FDPs, training registrations, collaboration requests, projects, and completion updates for your institution."
        );
        const fList = document.createElement("div");
        fList.className = "queue-list";
        const fCollabs = facActs.facultyCollaborations || [];
        const fTrainings = facActs.facultyTrainings || [];
        const fApps = facActs.facultyApplications || [];
        const fEngs = facActs.facultyEngagements || [];

        if (fCollabs.length + fTrainings.length + fApps.length + fEngs.length === 0) {
          const p = document.createElement("p");
          p.className = "auth-card__subtitle";
          p.textContent = "No faculty activities or collaboration records for your institution yet.";
          fList.appendChild(p);
        } else {
          fCollabs.forEach((c) => {
            const card = document.createElement("article");
            card.className = "queue-item";
            const hdr = document.createElement("div");
            hdr.className = "queue-item__header";
            const ttl = document.createElement("strong");
            ttl.textContent = `${c.title} — ${c.faculty_name || c.facultyName || "Faculty"} (${c.collaboration_type || c.collaborationType})`;
            const pill = document.createElement("span");
            pill.className = statusClass(c.status === "Accepted" || c.status === "Completed" ? "Verified" : c.status);
            pill.textContent = c.status;
            hdr.appendChild(ttl);
            hdr.appendChild(pill);
            card.appendChild(hdr);
            fList.appendChild(card);
          });
          fEngs.forEach((e) => {
            const card = document.createElement("article");
            card.className = "queue-item";
            const hdr = document.createElement("div");
            hdr.className = "queue-item__header";
            const ttl = document.createElement("strong");
            ttl.textContent = `${e.title} — ${e.faculty_name || "Faculty"} (${e.engagement_type || e.engagementType})`;
            const pill = document.createElement("span");
            pill.className = statusClass(e.progress_status === "Completed" || e.progressStatus === "Completed" ? "Verified" : "Pending verification");
            pill.textContent = e.progress_status || e.progressStatus;
            hdr.appendChild(ttl);
            hdr.appendChild(pill);
            card.appendChild(hdr);
            fList.appendChild(card);
          });
          fTrainings.forEach((t) => {
            const card = document.createElement("article");
            card.className = "queue-item";
            const hdr = document.createElement("div");
            hdr.className = "queue-item__header";
            const ttl = document.createElement("strong");
            ttl.textContent = `FDP/Training: ${t.training_title || t.trainingTitle || ""} — ${t.faculty_name || t.facultyName || "Faculty"}`;
            const pill = document.createElement("span");
            pill.className = statusClass(t.status === "Registered" || t.status === "Completed" ? "Verified" : "Pending verification");
            pill.textContent = t.status;
            hdr.appendChild(ttl);
            hdr.appendChild(pill);
            card.appendChild(hdr);
            fList.appendChild(card);
          });
          fApps.forEach((a) => {
            const card = document.createElement("article");
            card.className = "queue-item";
            const hdr = document.createElement("div");
            hdr.className = "queue-item__header";
            const ttl = document.createElement("strong");
            ttl.textContent = `Opportunity: ${a.opportunity_title || a.opportunityTitle || ""} — ${a.faculty_name || a.facultyName || "Faculty"}`;
            const pill = document.createElement("span");
            pill.className = statusClass(a.status === "Selected" ? "Verified" : "Pending verification");
            pill.textContent = a.status;
            hdr.appendChild(ttl);
            hdr.appendChild(pill);
            card.appendChild(hdr);
            fList.appendChild(card);
          });
        }
        facSec.appendChild(fList);
      }
    } catch {
      // Ignore if backend route unavailable
    }
  }

  async function loadCompanyWorkspace() {
    try {
      const res = await fetch("/api/v1/company/overview", { headers: { Accept: "application/json" } });
      if (!res.ok) return;
      const data = await res.json();
      const sec = createWorkspaceSection(
        "Company Recruiter Workspace",
        "Submit opportunities and training programs to verified institutions, manage applicants, and respond to event or faculty requests."
      );
      const meta = document.createElement("div");
      meta.className = "queue-item__meta";
      addMeta(meta, "Opportunities submitted", String((data.opportunities || []).length));
      addMeta(meta, "Training programs", String((data.trainings || []).length));
      addMeta(meta, "Event requests", String((data.eventRequests || []).length));
      addMeta(meta, "Faculty collaborations", String((data.collaborations || []).length));
      sec.appendChild(meta);
    } catch {
      // Ignore
    }
  }

  async function loadFacultyWorkspace() {
    try {
      const res = await fetch("/api/v1/faculty/overview", { headers: { Accept: "application/json" } });
      if (!res.ok) return;
      const data = await res.json();
      const sec = createWorkspaceSection(
        "Faculty Collaboration & Opportunities",
        "Explore opportunities, training, and events approved for faculty access, and manage industry collaborations."
      );
      const meta = document.createElement("div");
      meta.className = "queue-item__meta";
      addMeta(meta, "Approved faculty opportunities", String((data.approvedOpportunities || []).length));
      addMeta(meta, "Approved faculty trainings", String((data.approvedTrainings || []).length));
      addMeta(meta, "Approved faculty events", String((data.approvedEvents || []).length));
      addMeta(meta, "Collaboration requests", String((data.collaborations || []).length));
      sec.appendChild(meta);
    } catch {
      // Ignore
    }
  }

  async function init() {
    try {
      const res = await fetch("/api/auth/me", { headers: { Accept: "application/json" } });
      if (res.status === 401) {
        window.location.assign("login.html");
        return;
      }
      if (!res.ok) {
        showError("Unable to load account details.");
        return;
      }
      const data = await res.json();
      currentUser = data.user;
      if (currentUser && currentUser.role === "admin") {
        window.location.replace("admin.html");
        return;
      }
      if (currentUser && currentUser.role === "student") {
        window.location.replace("student.html");
        return;
      }
      if (currentUser && currentUser.role === "faculty") {
        window.location.replace("faculty.html");
        return;
      }
      if (currentUser && currentUser.role === "company") {
        window.location.replace("company.html");
        return;
      }
      if (currentUser && currentUser.role === "institution") {
        window.location.replace("institute.html");
        return;
      }
      renderAccountSummary(currentUser);
      renderHistory(data.verificationHistory || []);

      if (currentUser.role === "admin") {
        await loadAdminQueue();
        await loadAdminGovernance();
      } else if (
        currentUser.role === "institution" &&
        currentUser.verificationStatus === "Verified"
      ) {
        await loadInstituteQueue();
        await loadInstituteModuleExtras();
      } else if (
        currentUser.role === "company" &&
        currentUser.verificationStatus === "Verified"
      ) {
        await loadCompanyWorkspace();
      } else if (
        currentUser.role === "faculty" &&
        currentUser.verificationStatus === "Verified"
      ) {
        await loadFacultyWorkspace();
      } else if (currentUser.verificationStatus !== "Verified") {
        const note = document.createElement("div");
        note.className = "notice-banner notice-banner--lavender";
        note.style.marginTop = "var(--space-5)";
        note.textContent =
          currentUser.role === "student" || currentUser.role === "faculty"
            ? "Your affiliation is awaiting review by your institution. You cannot verify accounts or change your verification status."
            : "Your organization is awaiting review by the Platform Admin. Only the Platform Admin can verify institute and company accounts.";
        accountDetails.parentElement.appendChild(note);
      }
    } catch {
      showError("Could not reach the portal server.");
    }
  }

  init();
})();
