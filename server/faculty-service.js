"use strict";

const catalog = require("./catalog");
const storeLib = require("./store");
const validation = require("../shared/validation");

function sendJson(res, statusCode, payload, extraHeaders) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(extraHeaders || {})
  });
  res.end(body);
}

function parseDeadlineEndMs(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const clean = dateStr.trim();
  if (!clean) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const ms = Date.parse(`${clean}T23:59:59.999Z`);
    return Number.isNaN(ms) ? null : ms;
  }
  const ms = Date.parse(clean);
  return Number.isNaN(ms) ? null : ms;
}

function isDeadlinePassed(dateStr) {
  const ms = parseDeadlineEndMs(dateStr);
  return ms !== null && Date.now() > ms;
}

function createNotification(store, userId, payload) {
  if (!userId || !payload || !payload.title) return null;
  const note = {
    id: storeLib.generateId("ntf"),
    userId,
    type: payload.type || "update",
    title: payload.title,
    message: payload.message || "",
    targetModule: payload.targetModule || "faculty",
    targetView: payload.targetView || "overview",
    targetId: payload.targetId || null,
    isRead: false,
    createdAt: new Date().toISOString()
  };
  store.notifications.push(note);
  return note;
}

function getOrCreateFacultyProfile(store, user) {
  let profile = store.facultyProfiles.find((p) => p.userId === user.id);
  if (!profile) {
    profile = {
      userId: user.id,
      institutionId: user.institutionId,
      department: user.department || "",
      designation: user.designation || "",
      headline: "",
      bio: "",
      expertise: "",
      subjectsTechnologies: [],
      researchInterests: [],
      collaborationInterests: [],
      preferredModes: [],
      availability: "",
      linkedinUrl: "",
      scholarUrl: "",
      shareContactWithPartners: false,
      updatedAt: null
    };
    store.facultyProfiles.push(profile);
  }
  return profile;
}

function formatProfile(profile, user) {
  return {
    userId: user.id,
    fullName: user.fullName || "",
    email: user.email || "",
    phone: user.phone || "",
    institutionId: user.institutionId,
    institutionName: user.institutionName || "",
    department: user.department || profile.department || "",
    designation: user.designation || profile.designation || "",
    headline: profile.headline || "",
    bio: profile.bio || "",
    expertise: profile.expertise || "",
    subjectsTechnologies: Array.isArray(profile.subjectsTechnologies) ? profile.subjectsTechnologies : [],
    researchInterests: Array.isArray(profile.researchInterests) ? profile.researchInterests : [],
    collaborationInterests: Array.isArray(profile.collaborationInterests) ? profile.collaborationInterests : [],
    preferredModes: Array.isArray(profile.preferredModes) ? profile.preferredModes : [],
    availability: profile.availability || "",
    linkedinUrl: profile.linkedinUrl || "",
    scholarUrl: profile.scholarUrl || "",
    shareContactWithPartners: Boolean(profile.shareContactWithPartners),
    updatedAt: profile.updatedAt || null
  };
}

function sharingDisclosure(profile) {
  const contactShared = Boolean(profile.shareContactWithPartners);
  return {
    sharedWithInstitution: [
      "Full name, institutional email, department, and designation",
      "Verification status, training/FDP registrations, collaboration requests, engagements, and completion records"
    ],
    sharedWithCompaniesOnAction: [
      "Full name, institution, department, designation, expertise, subjects/technologies, and collaboration interests when you apply or collaborate",
      contactShared
        ? "Contact phone is currently enabled to be shared with partner companies on your applications and collaborations"
        : "Contact phone is kept private and is NOT shared with partner companies"
    ],
    keptPrivate: [
      "Password and session credentials",
      "Unrelated student records and private institutional review notes",
      contactShared ? "Personal account settings" : "Phone number (unless you opt in above)"
    ]
  };
}

function matchesFacultyRoutingScope(record, user) {
  const scope = record && record.routingScope;
  if (!scope || typeof scope !== "object" || scope.campusWide === true) return true;
  const depts = Array.isArray(scope.departments) ? scope.departments : [];
  if (
    depts.length > 0 &&
    !depts.some((d) => String(d).trim().toLowerCase() === String(user.department || "").trim().toLowerCase())
  ) {
    return false;
  }
  const groups = Array.isArray(scope.facultyGroups) ? scope.facultyGroups : [];
  if (
    groups.length > 0 &&
    !groups.some((g) => String(g).trim().toLowerCase() === String(user.designation || "").trim().toLowerCase())
  ) {
    return false;
  }
  return true;
}

function isFacultyApprovedOpportunity(opp, user) {
  if (!opp || opp.isActive !== true) return false;
  if (opp.institutionId !== user.institutionId) return false;
  if (opp.institutionApprovalStatus !== "Approved") return false;
  if (opp.status && opp.status !== "Active") return false;
  if (isDeadlinePassed(opp.deadline)) return false;
  const audience = Array.isArray(opp.audience) ? opp.audience.map((a) => String(a).toLowerCase()) : [];
  if (!audience.includes("faculty")) return false;
  return matchesFacultyRoutingScope(opp, user);
}

function isFacultyApprovedTraining(tr, user) {
  if (!tr || tr.isActive !== true) return false;
  if (tr.institutionId !== user.institutionId) return false;
  if (tr.institutionApprovalStatus !== "Approved") return false;
  if (tr.programStatus === "Cancelled") return false;
  const audience = Array.isArray(tr.audience) ? tr.audience.map((a) => String(a).toLowerCase()) : [];
  if (!audience.includes("faculty")) return false;
  return matchesFacultyRoutingScope(tr, user);
}

function isFacultyApprovedEvent(ev, user) {
  if (!ev || ev.isActive !== true) return false;
  if (ev.institutionId !== user.institutionId) return false;
  const approved = ev.institutionApprovalStatus === "Approved" || ev.requestStatus === "Accepted";
  if (!approved) return false;
  const audience = Array.isArray(ev.audience) ? ev.audience.map((a) => String(a).toLowerCase()) : [];
  return audience.includes("faculty");
}

function evaluateOpportunityForFaculty(opp, user, profile, facultyApps) {
  const reqSkills = Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [];
  const prefSkills = Array.isArray(opp.preferredSkills) ? opp.preferredSkills : [];
  const elig = opp.eligibility && typeof opp.eligibility === "object" ? opp.eligibility : {};
  const reqDocs = Array.isArray(opp.requiredDocuments) ? opp.requiredDocuments : [];

  const subjects = Array.isArray(profile.subjectsTechnologies) ? profile.subjectsTechnologies : [];
  const research = Array.isArray(profile.researchInterests) ? profile.researchInterests : [];
  const expertiseText = String(profile.expertise || "").toLowerCase();

  const matched = [];
  const missing = [];
  reqSkills.forEach((sk) => {
    const needle = String(sk).trim().toLowerCase();
    const inTags = subjects.concat(research).some((t) => String(t).trim().toLowerCase() === needle);
    const inText = needle && expertiseText && expertiseText.includes(needle);
    if (inTags || inText) matched.push(sk);
    else missing.push(sk);
  });

  const checks = [];
  let hasUnmet = false;
  let hasAwaiting = false;

  if (user.verificationStatus !== "Verified") {
    hasUnmet = true;
    checks.push({
      criterion: "Institutional verification",
      status: "unmet",
      detail: "Your faculty account must be verified by your institution."
    });
  } else {
    checks.push({
      criterion: "Institutional verification",
      status: "met",
      detail: `Verified faculty member at ${user.institutionName || "your institution"}.`
    });
  }

  const allowedDepts = Array.isArray(elig.allowedDepartments) ? elig.allowedDepartments : [];
  if (allowedDepts.length > 0) {
    const ok = allowedDepts.some((d) => String(d).trim().toLowerCase() === String(user.department || "").trim().toLowerCase());
    if (ok) checks.push({ criterion: "Department", status: "met", detail: `${user.department} is eligible.` });
    else {
      hasUnmet = true;
      checks.push({ criterion: "Department", status: "unmet", detail: `Restricted to: ${allowedDepts.join(", ")}.` });
    }
  }

  const allowedDesigs = Array.isArray(elig.allowedDesignations) ? elig.allowedDesignations : [];
  if (allowedDesigs.length > 0) {
    const ok = allowedDesigs.some((d) => String(d).trim().toLowerCase() === String(user.designation || "").trim().toLowerCase());
    if (ok) checks.push({ criterion: "Designation", status: "met", detail: `${user.designation} meets designation criteria.` });
    else {
      hasUnmet = true;
      checks.push({ criterion: "Designation", status: "unmet", detail: `Restricted to: ${allowedDesigs.join(", ")}.` });
    }
  }

  if (elig.requireExpertise && !String(profile.expertise || "").trim() && subjects.length === 0) {
    hasAwaiting = true;
    checks.push({
      criterion: "Areas of expertise",
      status: "awaiting",
      detail: "Add your areas of expertise or subjects/technologies in My Profile before applying."
    });
  }

  const oppApps = facultyApps.filter((a) => a.opportunityId === opp.id);
  const existingApp = oppApps.find((a) => a.facultyUserId === user.id) || null;
  const capacity = typeof opp.capacity === "number" ? opp.capacity : null;
  const isFull = capacity !== null && oppApps.length >= capacity;
  if (isFull) {
    hasUnmet = true;
    checks.push({ criterion: "Capacity", status: "unmet", detail: "Opportunity capacity has been reached." });
  }

  const deadlinePassed = isDeadlinePassed(opp.deadline);
  const eligibilityStatus = hasUnmet ? "Not eligible" : hasAwaiting ? "Awaiting information" : "Eligible";

  const isPaid = Boolean(elig.isPaid && Number(elig.price) > 0);
  const currency = String(elig.currency || "INR").toUpperCase();
  const price = isPaid ? Number(elig.price) : 0;
  const priceDisplay = isPaid ? `${currency} ${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null;

  return {
    id: opp.id,
    companyId: opp.companyId,
    companyName: opp.companyName,
    institutionId: opp.institutionId,
    title: opp.title,
    type: opp.type,
    description: opp.description,
    audience: opp.audience || [],
    requiredSkills: reqSkills,
    preferredSkills: prefSkills,
    eligibility: elig,
    requiredDocuments: reqDocs,
    deliveryMode: opp.deliveryMode,
    location: opp.location || "",
    duration: opp.duration || "",
    stipendOrSalary: opp.stipendOrSalary || "",
    startDate: opp.startDate || null,
    deadline: opp.deadline || null,
    capacity,
    applicationCount: oppApps.length,
    isFull,
    isPaid,
    price,
    currency,
    priceDisplay,
    institutionApprovalStatus: opp.institutionApprovalStatus,
    status: opp.status || "Active",
    isActive: Boolean(opp.isActive),
    approvedAt: opp.approvedAt || null,
    createdAt: opp.createdAt || null,
    expertiseMatch: {
      matched,
      missing,
      summary:
        reqSkills.length > 0
          ? `${matched.length} of ${reqSkills.length} listed expertise area(s) matched in your profile.`
          : "No specific expertise tags required."
    },
    eligibilityAssessment: {
      status: eligibilityStatus,
      checks,
      notes: elig.notes || ""
    },
    deadlinePassed,
    application: existingApp,
    canApply:
      user.verificationStatus === "Verified" &&
      !existingApp &&
      !deadlinePassed &&
      !isFull &&
      (opp.status || "Active") === "Active" &&
      eligibilityStatus === "Eligible"
  };
}

function evaluateTrainingForFaculty(tr, user, store) {
  const regs = store.trainingRegistrations.filter((r) => r.trainingId === tr.id && r.status !== "Cancelled");
  const myReg = regs.find((r) => (r.userId || r.studentId) === user.id) || null;
  const capacity = typeof tr.capacity === "number" ? tr.capacity : null;
  const registeredCount = regs.length;
  const seatsRemaining = capacity !== null ? Math.max(0, capacity - registeredCount) : null;
  const isFull = capacity !== null && seatsRemaining <= 0;
  const deadlinePassed = isDeadlinePassed(tr.registrationDeadline);

  const elig = tr.eligibility && typeof tr.eligibility === "object" ? tr.eligibility : {};
  const blockers = [];
  if (user.verificationStatus !== "Verified") blockers.push("Your faculty account must be verified.");
  if (Array.isArray(elig.allowedDepartments) && elig.allowedDepartments.length > 0) {
    if (!elig.allowedDepartments.includes(user.department)) {
      blockers.push(`Restricted to departments: ${elig.allowedDepartments.join(", ")}.`);
    }
  }
  if (Array.isArray(elig.allowedDesignations) && elig.allowedDesignations.length > 0) {
    if (!elig.allowedDesignations.includes(user.designation)) {
      blockers.push(`Restricted to designations: ${elig.allowedDesignations.join(", ")}.`);
    }
  }

  const isPaid = Boolean(tr.isPaid && Number(tr.price) > 0);
  const currency = tr.currency || "INR";
  const price = isPaid ? Number(tr.price) : 0;
  const priceDisplay = isPaid ? `${currency} ${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Free";
  const feedback = store.facultyFeedback.filter((f) => f.targetType === "training" && f.targetId === tr.id && f.facultyUserId === user.id);

  return {
    id: tr.id,
    companyId: tr.companyId,
    companyName: tr.companyName,
    title: tr.title,
    description: tr.description,
    topics: Array.isArray(tr.topics) ? tr.topics : [],
    audience: Array.isArray(tr.audience) ? tr.audience : [],
    eligibility: elig,
    deliveryMode: tr.deliveryMode,
    location: tr.location || "",
    duration: tr.duration || "",
    scheduleText: tr.scheduleText || "",
    startDate: tr.startDate || null,
    endDate: tr.endDate || null,
    registrationDeadline: tr.registrationDeadline || null,
    capacity,
    registeredCount,
    seatsRemaining,
    isFull,
    deadlinePassed,
    isPaid,
    price,
    currency,
    priceDisplay,
    feeIncludes: tr.feeIncludes || "",
    paymentTerms: tr.paymentTerms || "",
    cancellationTerms: tr.cancellationTerms || "",
    programStatus: tr.programStatus || "Upcoming",
    eligibilityStatus: blockers.length === 0 ? "Eligible" : "Not eligible",
    eligibilityBlockers: blockers,
    myRegistration: myReg
      ? {
          id: myReg.id,
          status: myReg.status,
          completionSummary: myReg.completionSummary || (myReg.completionRecord && myReg.completionRecord.summary) || null,
          completedAt: myReg.completedAt || (myReg.completionRecord && myReg.completionRecord.completedAt) || null,
          registeredAt: myReg.registeredAt
        }
      : null,
    feedback,
    canRegister:
      user.verificationStatus === "Verified" &&
      !myReg &&
      !isFull &&
      !deadlinePassed &&
      ["Upcoming", "Ongoing"].includes(tr.programStatus || "Upcoming") &&
      blockers.length === 0
  };
}

function evaluateEventForFaculty(ev, user, store) {
  const regs = store.eventRegistrations.filter((r) => r.eventRequestId === ev.id || r.eventId === ev.id);
  const activeRegs = regs.filter((r) => r.status !== "Cancelled");
  const myReg = activeRegs.find((r) => (r.userId || r.studentId) === user.id) || null;
  const capacity = typeof ev.capacity === "number" ? ev.capacity : null;
  const registeredCount = activeRegs.length;
  const seatsRemaining = capacity !== null ? Math.max(0, capacity - registeredCount) : null;
  const isFull = capacity !== null && seatsRemaining <= 0;
  const deadlinePassed = isDeadlinePassed(ev.registrationDeadline);
  const feedback = store.facultyFeedback.filter((f) => f.targetType === "event" && f.targetId === ev.id && f.facultyUserId === user.id);

  return {
    id: ev.id,
    companyId: ev.companyId,
    companyName: ev.companyName || "",
    title: ev.title,
    type: ev.type || ev.eventType || "Workshop",
    topic: ev.topic || "",
    description: ev.description || "",
    eventDate: ev.eventDate || (ev.dateTime ? String(ev.dateTime).slice(0, 10) : ""),
    startTime: ev.startTime || "",
    endTime: ev.endTime || "",
    timezone: ev.timezone || "UTC",
    deliveryMode: ev.deliveryMode || ev.venueOrMode || "",
    venueOrAccess: ev.venueOrAccess || ev.locationOrLink || ev.venueOrMode || "",
    intendedAudience: ev.intendedAudience || "",
    audience: Array.isArray(ev.audience) ? ev.audience : [],
    registrationDeadline: ev.registrationDeadline || null,
    capacity,
    registeredCount,
    seatsRemaining,
    isFull,
    deadlinePassed,
    representativeInfo: ev.representativeInfo || null,
    myRegistration: myReg
      ? {
          id: myReg.id,
          status: myReg.status,
          note: myReg.note || "",
          registeredAt: myReg.registeredAt
        }
      : null,
    feedback,
    canRegister: user.verificationStatus === "Verified" && !myReg && !isFull && !deadlinePassed
  };
}

function formatEngagement(eng, store) {
  const feedback = store.facultyFeedback.filter((f) => f.targetType === "engagement" && f.targetId === eng.id);
  return {
    ...eng,
    feedback
  };
}

async function handleFacultyAndSharedApi(req, res, pathname, urlObj, user, store, readJsonBody) {
  // ---- Shared Cross-Role Endpoints for Faculty Collaboration & Institute Monitoring ----

  // Company -> Faculty Collaboration Request
  if (req.method === "POST" && pathname === "/api/company/collaborations") {
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return true;
    }
    if (user.role !== "company" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Verified company recruiter authorization required." });
      return true;
    }
    const body = await readJsonBody(req);
    const val = validation.validateCollaborationPayload(body, { skipCompanyCheck: true });
    const errors = { ...val.errors };
    const facultyUserId = validation.normalizeText(body.facultyUserId);
    const faculty = store.users.find(
      (u) => u.id === facultyUserId && u.role === "faculty" && u.verificationStatus === "Verified" && u.isActive !== false
    );
    if (!faculty) {
      errors.facultyUserId = "Select an active, verified faculty member.";
    }
    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, { error: "Please fix the highlighted collaboration fields.", errors });
      return true;
    }
    const now = new Date().toISOString();
    const collab = {
      id: storeLib.generateId("fcol"),
      institutionId: faculty.institutionId,
      facultyUserId: faculty.id,
      facultyName: faculty.fullName,
      companyId: user.companyId,
      companyName: user.companyName,
      initiatedByRole: "company",
      initiatedByUserId: user.id,
      collaborationType: val.sanitized.collaborationType,
      title: val.sanitized.title,
      description: val.sanitized.description,
      proposedStartDate: val.sanitized.proposedStartDate || null,
      proposedEndDate: val.sanitized.proposedEndDate || null,
      participantsNeeded: val.sanitized.participantsNeeded || "",
      expertiseNeeded: val.sanitized.expertiseNeeded || "",
      status: "Pending",
      statusHistory: [
        {
          status: "Pending",
          note: `Collaboration request initiated by ${user.companyName}.`,
          actorRole: "company",
          createdAt: now
        }
      ],
      createdAt: now,
      updatedAt: now
    };
    store.facultyCollaborations.push(collab);
    createNotification(store, faculty.id, {
      type: "collaboration",
      title: `New collaboration request: ${collab.title}`,
      message: `From ${user.companyName}.`,
      targetView: "collaborations",
      targetId: collab.id
    });
    storeLib.writeStore(store);
    sendJson(res, 201, { message: `Collaboration request sent to ${faculty.fullName}.`, id: collab.id, collaboration: collab });
    return true;
  }

  // Company responds to Faculty -> Company collaboration request
  const compColRespMatch = pathname.match(/^\/api\/company\/collaborations\/([^/]+)\/respond$/);
  if (req.method === "POST" && compColRespMatch) {
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return true;
    }
    if (user.role !== "company" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Verified company authorization required." });
      return true;
    }
    const collabId = decodeURIComponent(compColRespMatch[1]);
    const body = await readJsonBody(req);
    let decision = validation.normalizeText(body.decision);
    if (decision === "Changes Requested") decision = "Clarification Requested";
    const note = validation.normalizeText(body.note);
    if (!["Accepted", "Rejected", "Clarification Requested"].includes(decision)) {
      sendJson(res, 400, { error: "Select Accepted, Rejected, or Clarification Requested." });
      return true;
    }
    if (decision !== "Accepted" && note.length < 5) {
      sendJson(res, 400, { error: "Provide an explanation (at least 5 characters) when rejecting or requesting clarification." });
      return true;
    }
    const collab = store.facultyCollaborations.find((c) => c.id === collabId && c.companyId === user.companyId);
    if (!collab) {
      sendJson(res, 404, { error: "Collaboration request not found." });
      return true;
    }
    if (collab.initiatedByRole === "company") {
      sendJson(res, 403, { error: "Only the recipient faculty member can accept or reject a company-initiated request." });
      return true;
    }
    const now = new Date().toISOString();
    collab.status = decision;
    collab.updatedAt = now;
    collab.statusHistory = Array.isArray(collab.statusHistory) ? collab.statusHistory : [];
    collab.statusHistory.push({
      status: decision,
      note: note || `Responded by ${user.companyName}.`,
      actorRole: "company",
      createdAt: now
    });
    createNotification(store, collab.facultyUserId, {
      type: "collaboration",
      title: `Collaboration ${decision}: ${collab.title}`,
      message: note || `${user.companyName} responded.`,
      targetView: "collaborations",
      targetId: collab.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Collaboration updated to ${decision}.`, collaboration: collab });
    return true;
  }

  // Company creates or updates faculty engagement (mentor feedback & completion)
  if (req.method === "POST" && pathname === "/api/company/faculty-engagements") {
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return true;
    }
    if (user.role !== "company" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Verified company authorization required." });
      return true;
    }
    const body = await readJsonBody(req);
    const now = new Date().toISOString();
    if (body.engagementId) {
      const eng = store.facultyEngagements.find((e) => e.id === body.engagementId && e.companyId === user.companyId);
      if (!eng) {
        sendJson(res, 404, { error: "Faculty engagement not found." });
        return true;
      }
      const nextStatus = validation.normalizeText(body.progressStatus || eng.progressStatus);
      if (!catalog.INTERNSHIP_PROGRESS_STATUSES.includes(nextStatus)) {
        sendJson(res, 400, { error: "Select a valid progress status." });
        return true;
      }
      eng.progressStatus = nextStatus;
      if (Object.prototype.hasOwnProperty.call(body, "completionSummary")) {
        eng.completionSummary = validation.normalizeText(body.completionSummary);
      }
      if (nextStatus === "Completed" && !eng.completedAt) {
        eng.completedAt = now;
      }
      eng.updatedAt = now;
      if (body.mentorFeedback) {
        store.facultyFeedback.push({
          id: storeLib.generateId("fefb"),
          targetType: "engagement",
          targetId: eng.id,
          facultyUserId: eng.facultyUserId,
          authorRole: "company",
          authorName: user.recruiterName || user.companyName,
          comment: validation.normalizeText(body.mentorFeedback),
          createdAt: now
        });
      }
      createNotification(store, eng.facultyUserId, {
        type: "faculty_engagement",
        title: `Engagement update: ${eng.title}`,
        message: `Progress status: ${nextStatus}`,
        targetView: "research",
        targetId: eng.id
      });
      storeLib.writeStore(store);
      sendJson(res, 200, { message: "Faculty engagement updated.", engagement: formatEngagement(eng, store) });
      return true;
    }

    let sourceApp = null;
    let sourceCollab = null;
    if (body.facultyApplicationId) {
      sourceApp = store.facultyApplications.find(
        (a) => a.id === body.facultyApplicationId && a.companyId === user.companyId && a.status === "Selected"
      );
      if (!sourceApp) {
        sendJson(res, 400, { error: "Select a faculty application with Selected status." });
        return true;
      }
    } else if (body.collaborationId) {
      sourceCollab = store.facultyCollaborations.find(
        (c) => c.id === body.collaborationId && c.companyId === user.companyId && ["Accepted", "Active"].includes(c.status)
      );
      if (!sourceCollab) {
        sendJson(res, 400, { error: "Select an Accepted collaboration request." });
        return true;
      }
      sourceCollab.status = "Active";
      sourceCollab.updatedAt = now;
    } else {
      sendJson(res, 400, { error: "Provide facultyApplicationId or collaborationId." });
      return true;
    }

    const opp = sourceApp ? store.opportunities.find((o) => o.id === sourceApp.opportunityId) : null;
    const eng = {
      id: storeLib.generateId("feng"),
      facultyApplicationId: sourceApp ? sourceApp.id : null,
      collaborationId: sourceCollab ? sourceCollab.id : null,
      opportunityId: opp ? opp.id : null,
      facultyUserId: sourceApp ? sourceApp.facultyUserId : sourceCollab.facultyUserId,
      companyId: user.companyId,
      companyName: user.companyName,
      institutionId: sourceApp ? sourceApp.institutionId : sourceCollab.institutionId,
      engagementType: opp ? opp.type : sourceCollab.collaborationType,
      title: opp ? opp.title : sourceCollab.title,
      deliveryMode: opp ? opp.deliveryMode : validation.normalizeText(body.deliveryMode) || "Hybrid",
      location: opp ? opp.location || "" : validation.normalizeText(body.location) || "",
      startDate: body.startDate || (sourceCollab && sourceCollab.proposedStartDate) || null,
      endDate: body.endDate || (sourceCollab && sourceCollab.proposedEndDate) || null,
      mentorName: validation.normalizeText(body.mentorName),
      mentorTitle: validation.normalizeText(body.mentorTitle),
      mentorContactAuthorized: validation.normalizeText(body.mentorContactAuthorized),
      progressStatus: "Active",
      milestones: [],
      completionSummary: "",
      completedAt: null,
      createdAt: now,
      updatedAt: now
    };
    store.facultyEngagements.push(eng);
    storeLib.writeStore(store);
    sendJson(res, 201, { message: "Faculty engagement created.", id: eng.id, engagement: eng });
    return true;
  }

  // Company updates faculty application status
  const compFappMatch = pathname.match(/^\/api\/company\/faculty-applications\/([^/]+)\/status$/);
  if (req.method === "PUT" && compFappMatch) {
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return true;
    }
    if (user.role !== "company" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Verified company authorization required." });
      return true;
    }
    const appId = decodeURIComponent(compFappMatch[1]);
    const body = await readJsonBody(req);
    const status = validation.normalizeText(body.status);
    const note = validation.normalizeText(body.note);
    if (!catalog.APPLICATION_STATUSES.includes(status)) {
      sendJson(res, 400, { error: "Select a valid application status." });
      return true;
    }
    const app = store.facultyApplications.find((a) => a.id === appId && a.companyId === user.companyId);
    if (!app) {
      sendJson(res, 404, { error: "Faculty application not found." });
      return true;
    }
    const now = new Date().toISOString();
    app.status = status;
    if (body.interviewStage) app.interviewStage = validation.normalizeText(body.interviewStage);
    if (body.interviewDate) app.interviewDate = validation.normalizeText(body.interviewDate);
    if (body.interviewNotes) app.interviewNotes = validation.normalizeText(body.interviewNotes);
    app.updatedAt = now;
    app.statusHistory = Array.isArray(app.statusHistory) ? app.statusHistory : [];
    app.statusHistory.push({
      status,
      note: note || `Status updated by ${user.recruiterName || user.companyName}.`,
      actorUserId: user.id,
      actorName: user.recruiterName || user.companyName,
      actorRole: "company",
      createdAt: now
    });
    createNotification(store, app.facultyUserId, {
      type: "faculty_application",
      title: `Application update: ${app.opportunityTitle}`,
      message: `Status updated to ${status}${note ? ` (${note})` : ""}`,
      targetView: "opportunities",
      targetId: app.opportunityId
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Faculty application status updated to ${status}.` });
    return true;
  }

  // Institute monitors faculty activities (shared records)
  if (req.method === "GET" && pathname === "/api/institute/faculty-activities") {
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return true;
    }
    if (user.role !== "institution" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Verified institution authorization required." });
      return true;
    }
    const instId = user.institutionId;
    const facultyApplications = store.facultyApplications.filter((a) => a.institutionId === instId);
    const facultyTrainings = store.trainingRegistrations.filter(
      (r) => r.institutionId === instId && r.userRole === "faculty"
    );
    const facultyCollaborations = store.facultyCollaborations.filter((c) => c.institutionId === instId);
    const facultyEngagements = store.facultyEngagements.filter((e) => e.institutionId === instId);

    sendJson(res, 200, {
      institutionId: instId,
      facultyApplications,
      facultyTrainings,
      facultyCollaborations,
      facultyEngagements
    });
    return true;
  }

  // ---- Faculty Module Routes ----
  if (!pathname.startsWith("/api/faculty")) {
    return false;
  }

  if (!user) {
    sendJson(res, 401, { error: "Authentication required." });
    return true;
  }
  if (user.role !== "faculty") {
    sendJson(res, 403, { error: "Only faculty accounts can access the Faculty Module." });
    return true;
  }

  const isVerified = user.verificationStatus === "Verified";
  const profileRow = getOrCreateFacultyProfile(store, user);
  const formattedProfile = formatProfile(profileRow, user);

  // 1. Overview
  if (req.method === "GET" && pathname === "/api/faculty/overview") {
    const myApps = store.facultyApplications.filter((a) => a.facultyUserId === user.id);
    const myCollabs = store.facultyCollaborations
      .filter((c) => c.facultyUserId === user.id)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));
    const myEngs = store.facultyEngagements
      .filter((e) => e.facultyUserId === user.id)
      .map((e) => formatEngagement(e, store))
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));

    const approvedOpportunities = isVerified
      ? store.opportunities
          .filter((o) => isFacultyApprovedOpportunity(o, user))
          .slice(0, 5)
          .map((o) => evaluateOpportunityForFaculty(o, user, profileRow, store.facultyApplications))
      : [];

    const approvedTrainings = isVerified
      ? store.trainings
          .filter((t) => isFacultyApprovedTraining(t, user))
          .slice(0, 6)
          .map((t) => evaluateTrainingForFaculty(t, user, store))
      : [];

    const approvedEvents = isVerified
      ? store.events
          .filter((e) => isFacultyApprovedEvent(e, user))
          .slice(0, 6)
          .map((e) => evaluateEventForFaculty(e, user, store))
      : [];

    const recentFeedback = store.facultyFeedback
      .filter((f) => f.facultyUserId === user.id)
      .slice(-8)
      .reverse();

    const verifiedCompanies = store.companies
      .filter((c) => c.isActive === true && c.verificationStatus === "Verified")
      .map((c) => ({ id: c.id, name: c.name, business_details: c.businessDetails || "", website: c.website || "" }));

    const unreadNotificationsCount = store.notifications.filter(
      (n) => n.userId === user.id && !n.isRead
    ).length;

    sendJson(res, 200, {
      user: storeLib.sanitizeUser(user),
      profile: formattedProfile,
      approvedOpportunities,
      approvedTrainings,
      approvedEvents,
      applications: myApps,
      collaborations: myCollabs,
      engagements: myEngs,
      recentFeedback,
      verifiedCompanies,
      collaborationTypes: catalog.COLLABORATION_TYPES,
      unreadNotificationsCount
    });
    return true;
  }

  // 2. Profile
  if (req.method === "GET" && pathname === "/api/faculty/profile") {
    sendJson(res, 200, {
      user: storeLib.sanitizeUser(user),
      profile: formattedProfile,
      sharingDisclosure: sharingDisclosure(formattedProfile)
    });
    return true;
  }

  if (req.method === "PUT" && pathname === "/api/faculty/profile") {
    const body = await readJsonBody(req);
    const result = validation.validateFacultyProfileUpdate(body);
    if (!result.valid) {
      sendJson(res, 400, {
        error: "Please correct the highlighted profile fields.",
        errors: result.errors
      });
      return true;
    }
    const s = result.sanitized;
    user.fullName = s.fullName;
    user.phone = s.phone || "";
    user.department = s.department;
    user.designation = s.designation;

    Object.assign(profileRow, {
      department: s.department,
      designation: s.designation,
      headline: s.headline,
      bio: s.bio,
      expertise: s.expertise,
      subjectsTechnologies: s.subjectsTechnologies,
      researchInterests: s.researchInterests,
      collaborationInterests: s.collaborationInterests,
      preferredModes: s.preferredModes,
      availability: s.availability,
      linkedinUrl: s.linkedinUrl,
      scholarUrl: s.scholarUrl,
      shareContactWithPartners: s.shareContactWithPartners,
      updatedAt: new Date().toISOString()
    });
    storeLib.writeStore(store);

    const updatedFormatted = formatProfile(profileRow, user);
    sendJson(res, 200, {
      message: "Faculty profile saved.",
      user: storeLib.sanitizeUser(user),
      profile: updatedFormatted,
      sharingDisclosure: sharingDisclosure(updatedFormatted)
    });
    return true;
  }

  // 3. Approved Opportunities
  if (req.method === "GET" && pathname === "/api/faculty/opportunities") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Your faculty affiliation must be verified before viewing approved opportunities." });
      return true;
    }
    const items = store.opportunities
      .filter((o) => isFacultyApprovedOpportunity(o, user))
      .map((o) => evaluateOpportunityForFaculty(o, user, profileRow, store.facultyApplications));
    sendJson(res, 200, { opportunities: items });
    return true;
  }

  const oppApplyMatch = pathname.match(/^\/api\/faculty\/opportunities\/([^/]+)\/apply$/);
  if (req.method === "POST" && oppApplyMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required before applying." });
      return true;
    }
    const oppId = decodeURIComponent(oppApplyMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId);
    if (!isFacultyApprovedOpportunity(opp, user)) {
      sendJson(res, 404, { error: "Approved faculty opportunity not found." });
      return true;
    }
    const evaluated = evaluateOpportunityForFaculty(opp, user, profileRow, store.facultyApplications);
    if (evaluated.application) {
      sendJson(res, 409, { error: "You have already applied or registered for this opportunity." });
      return true;
    }
    if (evaluated.deadlinePassed) {
      sendJson(res, 400, { error: "The application deadline for this opportunity has passed." });
      return true;
    }
    if (evaluated.isFull) {
      sendJson(res, 409, { error: "This opportunity has reached its participant capacity." });
      return true;
    }
    if (evaluated.eligibilityAssessment.status !== "Eligible") {
      sendJson(res, 400, {
        error: "You do not currently meet all requirements for this opportunity.",
        errors: { eligibility: evaluated.eligibilityAssessment.checks }
      });
      return true;
    }

    const body = await readJsonBody(req);
    const coverCheck = validation.validateTextLength(body.coverNote, "Application / interest note", {
      required: true,
      min: 10,
      max: 2000,
      requireLetters: true
    });
    if (!coverCheck.valid) {
      sendJson(res, 400, { error: coverCheck.error, errors: { coverNote: coverCheck.error } });
      return true;
    }
    const contribCheck = validation.validateTextLength(body.proposedContribution, "Proposed contribution", {
      required: false,
      min: 5,
      max: 1500
    });
    if (!contribCheck.valid) {
      sendJson(res, 400, { error: contribCheck.error, errors: { proposedContribution: contribCheck.error } });
      return true;
    }

    const now = new Date().toISOString();
    const app = {
      id: storeLib.generateId("fapp"),
      opportunityId: opp.id,
      opportunityTitle: opp.title,
      opportunityType: opp.type,
      companyId: opp.companyId || null,
      companyName: opp.companyName,
      deliveryMode: opp.deliveryMode,
      location: opp.location || "",
      facultyUserId: user.id,
      facultyName: user.fullName,
      facultyDepartment: user.department,
      facultyDesignation: user.designation,
      institutionId: user.institutionId,
      coverNote: coverCheck.value,
      proposedContribution: contribCheck.value || "",
      status: "Applied",
      statusHistory: [
        {
          status: "Applied",
          note: "Faculty application submitted.",
          actorRole: "faculty",
          createdAt: now
        }
      ],
      submittedAt: now,
      updatedAt: now
    };
    store.facultyApplications.push(app);
    createNotification(store, user.id, {
      type: "faculty_application",
      title: `Application submitted: ${opp.title}`,
      message: `Your application to ${opp.companyName} is now Applied.`,
      targetView: "opportunities",
      targetId: opp.id
    });
    if (opp.companyId) {
      store.users
        .filter((u) => u.role === "company" && u.companyId === opp.companyId && u.isActive !== false)
        .forEach((cu) => {
          createNotification(store, cu.id, {
            type: "faculty_application",
            title: `New faculty application: ${opp.title}`,
            message: `${user.fullName} (${user.institutionName || ""}) applied.`,
            targetModule: "company",
            targetView: "applications",
            targetId: app.id
          });
        });
    }
    storeLib.writeStore(store);
    sendJson(res, 201, { message: "Faculty application submitted.", application: app });
    return true;
  }

  const oppDetailMatch = pathname.match(/^\/api\/faculty\/opportunities\/([^/]+)$/);
  if (req.method === "GET" && oppDetailMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const oppId = decodeURIComponent(oppDetailMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId);
    if (!isFacultyApprovedOpportunity(opp, user)) {
      sendJson(res, 404, { error: "Approved faculty opportunity not found." });
      return true;
    }
    sendJson(res, 200, {
      opportunity: evaluateOpportunityForFaculty(opp, user, profileRow, store.facultyApplications)
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/faculty/applications") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const apps = store.facultyApplications
      .filter((a) => a.facultyUserId === user.id)
      .sort((a, b) => Date.parse(b.updatedAt || b.submittedAt) - Date.parse(a.updatedAt || a.submittedAt));
    sendJson(res, 200, { applications: apps });
    return true;
  }

  // 4. Training & FDPs
  if (req.method === "GET" && pathname === "/api/faculty/trainings") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Your faculty affiliation must be verified before viewing approved training and FDPs." });
      return true;
    }
    const items = store.trainings
      .filter((t) => isFacultyApprovedTraining(t, user))
      .map((t) => evaluateTrainingForFaculty(t, user, store));
    sendJson(res, 200, { trainings: items });
    return true;
  }

  const trRegMatch = pathname.match(/^\/api\/faculty\/trainings\/([^/]+)\/register$/);
  if (req.method === "POST" && trRegMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const trId = decodeURIComponent(trRegMatch[1]);
    const tr = store.trainings.find((t) => t.id === trId);
    if (!isFacultyApprovedTraining(tr, user)) {
      sendJson(res, 404, { error: "Approved faculty training or FDP not found." });
      return true;
    }
    const ev = evaluateTrainingForFaculty(tr, user, store);
    if (ev.myRegistration) {
      sendJson(res, 409, { error: "You are already registered for this program." });
      return true;
    }
    if (ev.deadlinePassed) {
      sendJson(res, 400, { error: "Registration deadline has passed." });
      return true;
    }
    if (ev.isFull) {
      sendJson(res, 409, { error: "Program capacity has been reached." });
      return true;
    }
    if (ev.eligibilityStatus !== "Eligible") {
      sendJson(res, 400, { error: ev.eligibilityBlockers.join(" ") || "You are not eligible for this program." });
      return true;
    }

    const now = new Date().toISOString();
    const status = ev.isPaid ? "Pending Fee Confirmation" : "Registered";
    const existingCancelled = store.trainingRegistrations.find(
      (r) => r.trainingId === tr.id && (r.userId || r.studentId) === user.id && r.status === "Cancelled"
    );
    let reg;
    if (existingCancelled) {
      existingCancelled.status = status;
      existingCancelled.registeredAt = now;
      existingCancelled.updatedAt = now;
      reg = existingCancelled;
    } else {
      reg = {
        id: storeLib.generateId("treg"),
        trainingId: tr.id,
        trainingTitle: tr.title,
        companyName: tr.companyName,
        userId: user.id,
        userRole: "faculty",
        facultyName: user.fullName,
        institutionId: user.institutionId,
        status,
        isPaid: ev.isPaid,
        price: tr.price || 0,
        currency: tr.currency || "INR",
        completionSummary: null,
        completedAt: null,
        registeredAt: now,
        updatedAt: now
      };
      store.trainingRegistrations.push(reg);
    }

    createNotification(store, user.id, {
      type: "training",
      title: `Training registration: ${tr.title}`,
      message: ev.isPaid ? `Status: Pending Fee Confirmation (${ev.priceDisplay}).` : "Your registration is confirmed.",
      targetView: "training",
      targetId: tr.id
    });
    if (tr.companyId) {
      store.users
        .filter((u) => u.role === "company" && u.companyId === tr.companyId && u.isActive !== false)
        .forEach((cu) => {
          createNotification(store, cu.id, {
            type: "training",
            title: `New faculty training registration: ${tr.title}`,
            message: `${user.fullName} registered (${status}).`,
            targetModule: "company",
            targetView: "trainings",
            targetId: tr.id
          });
        });
    }
    storeLib.writeStore(store);
    sendJson(res, 201, { message: "Faculty training registration saved.", registration: reg });
    return true;
  }

  const trCancelMatch = pathname.match(/^\/api\/faculty\/trainings\/([^/]+)\/cancel$/);
  if (req.method === "POST" && trCancelMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const trId = decodeURIComponent(trCancelMatch[1]);
    const reg = store.trainingRegistrations.find(
      (r) => r.trainingId === trId && (r.userId || r.studentId) === user.id && r.status !== "Cancelled"
    );
    if (!reg) {
      sendJson(res, 404, { error: "Active training registration not found." });
      return true;
    }
    if (reg.status === "Completed") {
      sendJson(res, 400, { error: "Completed training registrations cannot be cancelled." });
      return true;
    }
    reg.status = "Cancelled";
    reg.updatedAt = new Date().toISOString();
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Training registration cancelled." });
    return true;
  }

  // 5. Bidirectional Collaboration Requests
  if (req.method === "GET" && pathname === "/api/faculty/collaborations") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const collaborations = store.facultyCollaborations
      .filter((c) => c.facultyUserId === user.id)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));
    const verifiedCompanies = store.companies
      .filter((c) => c.isActive === true && c.verificationStatus === "Verified")
      .map((c) => ({ id: c.id, name: c.name, business_details: c.businessDetails || "", website: c.website || "" }));
    sendJson(res, 200, {
      collaborations,
      verifiedCompanies,
      collaborationTypes: catalog.COLLABORATION_TYPES
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/faculty/collaborations") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const body = await readJsonBody(req);
    const val = validation.validateCollaborationPayload(body);
    const errors = { ...val.errors };
    const company = val.sanitized.companyId
      ? store.companies.find((c) => c.id === val.sanitized.companyId && c.isActive === true && c.verificationStatus === "Verified")
      : null;
    if (!company) {
      errors.companyId = "Select an active, verified company.";
    }
    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, { error: "Please fix the highlighted collaboration fields.", errors });
      return true;
    }

    const now = new Date().toISOString();
    const collab = {
      id: storeLib.generateId("fcol"),
      institutionId: user.institutionId,
      facultyUserId: user.id,
      facultyName: user.fullName,
      companyId: company.id,
      companyName: company.name,
      initiatedByRole: "faculty",
      initiatedByUserId: user.id,
      collaborationType: val.sanitized.collaborationType,
      title: val.sanitized.title,
      description: val.sanitized.description,
      proposedStartDate: val.sanitized.proposedStartDate || null,
      proposedEndDate: val.sanitized.proposedEndDate || null,
      participantsNeeded: val.sanitized.participantsNeeded || "",
      expertiseNeeded: val.sanitized.expertiseNeeded || "",
      status: "Pending",
      statusHistory: [
        {
          status: "Pending",
          note: "Collaboration request initiated by faculty.",
          actorRole: "faculty",
          createdAt: now
        }
      ],
      createdAt: now,
      updatedAt: now
    };
    store.facultyCollaborations.push(collab);
    if (company.createdByUserId) {
      createNotification(store, company.createdByUserId, {
        type: "collaboration",
        title: `New faculty collaboration request: ${collab.title}`,
        message: `From ${user.fullName} (${user.institutionName}).`,
        targetModule: "company",
        targetView: "collaborations",
        targetId: collab.id
      });
    }
    storeLib.writeStore(store);
    sendJson(res, 201, { message: `Collaboration request sent to ${company.name}.`, id: collab.id, collaboration: collab });
    return true;
  }

  const colRespMatch = pathname.match(/^\/api\/faculty\/collaborations\/([^/]+)\/respond$/);
  if (req.method === "POST" && colRespMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const collabId = decodeURIComponent(colRespMatch[1]);
    const body = await readJsonBody(req);
    let decision = validation.normalizeText(body.decision);
    if (decision === "Changes Requested") decision = "Clarification Requested";
    const note = validation.normalizeText(body.note);

    if (!["Accepted", "Rejected", "Clarification Requested", "Clarification Provided"].includes(decision)) {
      sendJson(res, 400, { error: "Select Accepted, Rejected, Clarification Requested, or provide clarification." });
      return true;
    }
    if (decision !== "Accepted" && note.length < 5) {
      sendJson(res, 400, { error: "Provide an explanation (at least 5 characters) when rejecting, requesting clarification, or responding." });
      return true;
    }

    const collab = store.facultyCollaborations.find((c) => c.id === collabId && c.facultyUserId === user.id);
    if (!collab) {
      sendJson(res, 404, { error: "Collaboration request not found." });
      return true;
    }

    const now = new Date().toISOString();
    collab.statusHistory = Array.isArray(collab.statusHistory) ? collab.statusHistory : [];

    if (collab.initiatedByRole === "faculty") {
      if (decision !== "Clarification Provided" || collab.status !== "Clarification Requested") {
        sendJson(res, 403, { error: "Only the recipient company can accept, reject, or request clarification on a faculty-initiated request." });
        return true;
      }
      collab.status = "Pending";
      collab.updatedAt = now;
      collab.statusHistory.push({
        status: "Clarification Provided",
        note,
        actorRole: "faculty",
        createdAt: now
      });
      storeLib.writeStore(store);
      sendJson(res, 200, { message: "Collaboration updated to Pending.", status: "Pending", collaboration: collab });
      return true;
    }

    if (decision === "Clarification Provided") {
      sendJson(res, 400, { error: "Select Accepted, Rejected, or Clarification Requested for this company-initiated request." });
      return true;
    }

    collab.status = decision;
    collab.updatedAt = now;
    collab.statusHistory.push({
      status: decision,
      note: note || "Updated by faculty.",
      actorRole: "faculty",
      createdAt: now
    });
    if (collab.initiatedByUserId) {
      createNotification(store, collab.initiatedByUserId, {
        type: "collaboration",
        title: `Collaboration ${decision}: ${collab.title}`,
        message: note || "Status updated by faculty.",
        targetModule: "company",
        targetView: "collaborations",
        targetId: collab.id
      });
    }
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Collaboration updated to ${decision}.`, status: decision, collaboration: collab });
    return true;
  }

  // 6. Research & Projects
  if (req.method === "GET" && pathname === "/api/faculty/research-projects") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const projectTypes = new Set([
      "Research Project",
      "Consultancy",
      "Mentorship",
      "Live Industry Project",
      "Project",
      "Faculty Internship",
      "Industrial Training",
      "Internship"
    ]);
    const opportunities = store.opportunities
      .filter((o) => isFacultyApprovedOpportunity(o, user) && projectTypes.has(o.type))
      .map((o) => evaluateOpportunityForFaculty(o, user, profileRow, store.facultyApplications));

    const acceptedCollaborations = store.facultyCollaborations.filter(
      (c) => c.facultyUserId === user.id && ["Accepted", "Active", "Completed"].includes(c.status)
    );
    const engagements = store.facultyEngagements
      .filter((e) => e.facultyUserId === user.id)
      .map((e) => formatEngagement(e, store));

    sendJson(res, 200, { opportunities, acceptedCollaborations, engagements });
    return true;
  }

  const engProgMatch = pathname.match(/^\/api\/faculty\/engagements\/([^/]+)\/progress$/);
  if (req.method === "POST" && engProgMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const engId = decodeURIComponent(engProgMatch[1]);
    const eng = store.facultyEngagements.find((e) => e.id === engId && e.facultyUserId === user.id);
    if (!eng) {
      sendJson(res, 404, { error: "Faculty engagement record not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const now = new Date().toISOString();

    if (action === "complete") {
      if (eng.progressStatus === "Completed") {
        sendJson(res, 409, { error: "Completion has already been recorded for this engagement." });
        return true;
      }
      const sumCheck = validation.validateTextLength(body.completionSummary, "Completion summary", {
        required: true,
        min: 10,
        max: 1500,
        requireLetters: true
      });
      if (!sumCheck.valid) {
        sendJson(res, 400, { error: sumCheck.error, errors: { completionSummary: sumCheck.error } });
        return true;
      }
      eng.progressStatus = "Completed";
      eng.completionSummary = sumCheck.value;
      eng.completedAt = eng.completedAt || now;
      eng.updatedAt = now;

      const staffUsers = store.users.filter((u) => u.role === "institution" && u.institutionId === user.institutionId);
      staffUsers.forEach((su) => {
        createNotification(store, su.id, {
          type: "faculty_completion",
          title: `Faculty activity completed: ${eng.title}`,
          message: `${user.fullName} recorded completion (${eng.engagementType}).`,
          targetModule: "institute",
          targetView: "faculty",
          targetId: eng.id
        });
      });
    } else if (action === "milestone") {
      const mCheck = validation.validateTextLength(body.milestoneTitle, "Milestone update", {
        required: true,
        min: 3,
        max: 200,
        requireLetters: true
      });
      if (!mCheck.valid) {
        sendJson(res, 400, { error: mCheck.error, errors: { milestoneTitle: mCheck.error } });
        return true;
      }
      eng.milestones = Array.isArray(eng.milestones) ? eng.milestones : [];
      eng.milestones.push({
        title: mCheck.value,
        status: "Submitted by Faculty",
        date: now.slice(0, 10)
      });
      if (eng.progressStatus === "Active") eng.progressStatus = "In Progress";
      eng.updatedAt = now;
    } else {
      sendJson(res, 400, { error: 'Specify action "complete" or "milestone".' });
      return true;
    }

    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Engagement record updated.", engagement: formatEngagement(eng, store) });
    return true;
  }

  // 7. Events & Workshops
  if (req.method === "GET" && pathname === "/api/faculty/events") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const events = store.events
      .filter((e) => isFacultyApprovedEvent(e, user))
      .map((e) => evaluateEventForFaculty(e, user, store));
    sendJson(res, 200, { events });
    return true;
  }

  const evRegMatch = pathname.match(/^\/api\/faculty\/events\/([^/]+)\/register$/);
  if (req.method === "POST" && evRegMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const evId = decodeURIComponent(evRegMatch[1]);
    const ev = store.events.find((e) => e.id === evId);
    if (!isFacultyApprovedEvent(ev, user)) {
      sendJson(res, 404, { error: "Approved faculty event not found." });
      return true;
    }
    const evaluated = evaluateEventForFaculty(ev, user, store);
    if (evaluated.myRegistration) {
      sendJson(res, 409, { error: "You have already registered or expressed interest for this event." });
      return true;
    }
    if (evaluated.deadlinePassed) {
      sendJson(res, 400, { error: "Registration deadline for this event has passed." });
      return true;
    }
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action || "register").toLowerCase();
    const status = action === "interest" ? "Interested" : "Registered";
    if (status === "Registered" && evaluated.isFull) {
      sendJson(res, 409, { error: "Event capacity has been reached." });
      return true;
    }

    const now = new Date().toISOString();
    const reg = {
      id: storeLib.generateId("ereg"),
      eventRequestId: ev.id,
      eventId: ev.id,
      userId: user.id,
      userRole: "faculty",
      institutionId: user.institutionId,
      status,
      note: validation.normalizeText(body.note),
      registeredAt: now,
      updatedAt: now
    };
    store.eventRegistrations.push(reg);
    createNotification(store, user.id, {
      type: "event",
      title: `Event ${status.toLowerCase()}: ${ev.title}`,
      message: `Scheduled for ${evaluated.eventDate || "upcoming date"}.`,
      targetView: "events",
      targetId: ev.id
    });
    storeLib.writeStore(store);
    sendJson(res, 201, { message: "Event registration saved.", registration: reg });
    return true;
  }

  const evCancelMatch = pathname.match(/^\/api\/faculty\/events\/([^/]+)\/cancel$/);
  if (req.method === "POST" && evCancelMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const evId = decodeURIComponent(evCancelMatch[1]);
    const reg = store.eventRegistrations.find(
      (r) => (r.eventRequestId === evId || r.eventId === evId) && (r.userId || r.studentId) === user.id && r.status !== "Cancelled"
    );
    if (!reg) {
      sendJson(res, 404, { error: "Active event registration not found." });
      return true;
    }
    reg.status = "Cancelled";
    reg.updatedAt = new Date().toISOString();
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Event registration cancelled." });
    return true;
  }

  // 8. Activities & Feedback
  if (req.method === "GET" && pathname === "/api/faculty/activities") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const activities = [];
    store.facultyApplications
      .filter((a) => a.facultyUserId === user.id)
      .forEach((a) => {
        activities.push({
          id: a.id,
          category: "Opportunity Application",
          targetType: "application",
          targetId: a.opportunityId,
          title: a.opportunityTitle,
          subType: a.opportunityType,
          partnerName: a.companyName,
          status: a.status,
          activityDate: a.updatedAt || a.submittedAt,
          summary: a.coverNote || "",
          canGiveFeedback: false,
          targetView: "opportunities"
        });
      });

    store.trainingRegistrations
      .filter((r) => (r.userId || r.studentId) === user.id)
      .forEach((r) => {
        const tr = store.trainings.find((t) => t.id === r.trainingId) || {};
        activities.push({
          id: r.id,
          category: "Training & FDP",
          targetType: "training",
          targetId: r.trainingId,
          title: r.trainingTitle || tr.title || "Training",
          subType: tr.deliveryMode || "",
          partnerName: r.companyName || tr.companyName || "",
          status: r.status,
          activityDate: r.completedAt || r.registeredAt,
          summary: r.completionSummary || "",
          canGiveFeedback: r.status !== "Cancelled",
          targetView: "training"
        });
      });

    store.facultyCollaborations
      .filter((c) => c.facultyUserId === user.id)
      .forEach((c) => {
        activities.push({
          id: c.id,
          category: "Collaboration Request",
          targetType: "collaboration",
          targetId: c.id,
          title: c.title,
          subType: `${c.collaborationType} (${c.initiatedByRole === "faculty" ? "Sent" : "Received"})`,
          partnerName: c.companyName,
          status: c.status,
          activityDate: c.updatedAt || c.createdAt,
          summary: c.description,
          canGiveFeedback: ["Accepted", "Active", "Completed"].includes(c.status),
          targetView: "collaborations"
        });
      });

    store.facultyEngagements
      .filter((e) => e.facultyUserId === user.id)
      .forEach((e) => {
        activities.push({
          id: e.id,
          category: "Research & Project",
          targetType: "engagement",
          targetId: e.id,
          title: e.title,
          subType: e.engagementType,
          partnerName: e.companyName,
          status: e.progressStatus,
          activityDate: e.completedAt || e.updatedAt || e.createdAt,
          summary: e.completionSummary || "",
          canGiveFeedback: true,
          targetView: "research"
        });
      });

    store.eventRegistrations
      .filter((r) => (r.userId || r.studentId) === user.id)
      .forEach((r) => {
        const ev = store.events.find((e) => e.id === (r.eventRequestId || r.eventId)) || {};
        activities.push({
          id: r.id,
          category: "Event & Workshop",
          targetType: "event",
          targetId: r.eventRequestId || r.eventId,
          title: ev.title || "Event",
          subType: ev.type || ev.eventType || "Workshop",
          partnerName: ev.companyName || "",
          status: r.status,
          activityDate: r.updatedAt || r.registeredAt,
          summary: ev.eventDate ? `Event date: ${ev.eventDate}` : "",
          canGiveFeedback: r.status !== "Cancelled",
          targetView: "events"
        });
      });

    activities.forEach((act) => {
      act.feedback = store.facultyFeedback.filter(
        (f) => f.facultyUserId === user.id && f.targetType === act.targetType && f.targetId === act.targetId
      );
    });

    activities.sort((a, b) => Date.parse(b.activityDate || 0) - Date.parse(a.activityDate || 0));
    sendJson(res, 200, { activities });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/faculty/feedback") {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const body = await readJsonBody(req);
    const targetType = validation.normalizeText(body.targetType).toLowerCase();
    const targetId = validation.normalizeText(body.targetId);
    const commentCheck = validation.validateTextLength(body.comment, "Feedback", {
      required: true,
      min: 5,
      max: 1000,
      requireLetters: true
    });
    if (!["engagement", "training", "event", "collaboration"].includes(targetType) || !targetId) {
      sendJson(res, 400, { error: "Select a valid activity for feedback." });
      return true;
    }
    if (!commentCheck.valid) {
      sendJson(res, 400, { error: commentCheck.error, errors: { comment: commentCheck.error } });
      return true;
    }

    let authorized = false;
    if (targetType === "engagement") {
      authorized = store.facultyEngagements.some((e) => e.id === targetId && e.facultyUserId === user.id);
    } else if (targetType === "training") {
      authorized = store.trainingRegistrations.some(
        (r) => r.trainingId === targetId && (r.userId || r.studentId) === user.id && r.status !== "Cancelled"
      );
    } else if (targetType === "event") {
      authorized = store.eventRegistrations.some(
        (r) => (r.eventRequestId === targetId || r.eventId === targetId) && (r.userId || r.studentId) === user.id && r.status !== "Cancelled"
      );
    } else if (targetType === "collaboration") {
      authorized = store.facultyCollaborations.some(
        (c) => c.id === targetId && c.facultyUserId === user.id && ["Accepted", "Active", "Completed"].includes(c.status)
      );
    }

    if (!authorized) {
      sendJson(res, 403, { error: "You can submit feedback only for activities you have participated in." });
      return true;
    }

    const fb = {
      id: storeLib.generateId("fefb"),
      targetType,
      targetId,
      facultyUserId: user.id,
      authorRole: "faculty",
      authorName: user.fullName,
      comment: commentCheck.value,
      createdAt: new Date().toISOString()
    };
    store.facultyFeedback.push(fb);
    storeLib.writeStore(store);
    sendJson(res, 201, { message: "Feedback recorded.", feedback: fb });
    return true;
  }

  // 9. Notifications
  if (req.method === "GET" && pathname === "/api/faculty/notifications") {
    const notifications = store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 60);
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    const upcomingDeadlines = [];

    if (isVerified) {
      const nowMs = Date.now();
      const horizonMs = nowMs + 14 * 24 * 60 * 60 * 1000;
      store.opportunities
        .filter((o) => isFacultyApprovedOpportunity(o, user))
        .forEach((o) => {
          const ms = parseDeadlineEndMs(o.deadline);
          if (ms !== null && ms >= nowMs && ms <= horizonMs) {
            upcomingDeadlines.push({
              id: o.id,
              kind: "Opportunity",
              title: o.title,
              subtitle: o.companyName,
              date: o.deadline,
              targetView: "opportunities"
            });
          }
        });
      store.trainings
        .filter((t) => isFacultyApprovedTraining(t, user))
        .forEach((t) => {
          const ms = parseDeadlineEndMs(t.registrationDeadline);
          if (ms !== null && ms >= nowMs && ms <= horizonMs) {
            upcomingDeadlines.push({
              id: t.id,
              kind: "Training & FDP",
              title: t.title,
              subtitle: t.companyName,
              date: t.registrationDeadline,
              targetView: "training"
            });
          }
        });
      store.events
        .filter((e) => isFacultyApprovedEvent(e, user))
        .forEach((e) => {
          const ms = parseDeadlineEndMs(e.registrationDeadline);
          if (ms !== null && ms >= nowMs && ms <= horizonMs) {
            upcomingDeadlines.push({
              id: e.id,
              kind: "Event",
              title: e.title,
              subtitle: e.companyName || "",
              date: e.registrationDeadline,
              targetView: "events"
            });
          }
        });
    }

    upcomingDeadlines.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    sendJson(res, 200, { notifications, unreadCount, upcomingDeadlines });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/faculty/notifications/read-all") {
    store.notifications.forEach((n) => {
      if (n.userId === user.id) n.isRead = true;
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  const notifReadMatch = pathname.match(/^\/api\/faculty\/notifications\/([^/]+)\/read$/);
  if (req.method === "POST" && notifReadMatch) {
    const id = decodeURIComponent(notifReadMatch[1]);
    const n = store.notifications.find((item) => item.id === id && item.userId === user.id);
    if (n) {
      n.isRead = true;
      storeLib.writeStore(store);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

module.exports = {
  handleFacultyAndSharedApi,
  createNotification
};
