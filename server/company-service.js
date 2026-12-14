"use strict";

const fs = require("node:fs");
const path = require("node:path");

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
    targetModule: payload.targetModule || "company",
    targetView: payload.targetView || "overview",
    targetId: payload.targetId || null,
    isRead: false,
    createdAt: new Date().toISOString()
  };
  store.notifications.push(note);
  return note;
}

function notifyInstitutionStaff(store, institutionId, payload) {
  const staff = store.users.filter(
    (u) =>
      u.role === "institution" &&
      u.institutionId === institutionId &&
      u.verificationStatus === "Verified" &&
      u.isActive !== false
  );
  staff.forEach((s) => createNotification(store, s.id, { ...payload, targetModule: "institute" }));
}

function notifyCompanyUsers(store, companyId, payload) {
  const users = store.users.filter(
    (u) => u.role === "company" && u.companyId === companyId && u.isActive !== false
  );
  users.forEach((u) => createNotification(store, u.id, { ...payload, targetModule: "company" }));
}

function getApprovedInstitutes(store) {
  return store.institutes.filter(
    (inst) => inst.isActive === true && inst.verificationStatus === "Verified"
  );
}

function getCompanyRecord(store, user) {
  return store.companies.find((c) => c.id === user.companyId) || null;
}

function formatCompanyProfile(company, user, store) {
  const verStatus = company ? company.verificationStatus : user.verificationStatus;
  const history = store.verificationHistory
    .filter((h) => h.targetType === "company" && h.targetId === (company ? company.id : user.companyId))
    .slice()
    .reverse();

  return {
    company: company
      ? {
          id: company.id,
          name: company.name,
          officialEmail: company.officialEmail,
          businessDetails: company.businessDetails || "",
          industry: company.industry || "",
          location: company.location || "",
          website: company.website || "",
          verificationStatus: verStatus,
          isActive: company.isActive !== false,
          createdAt: company.createdAt || null,
          updatedAt: company.updatedAt || null
        }
      : {
          id: user.companyId,
          name: user.companyName || "",
          officialEmail: user.email,
          businessDetails: "",
          industry: "",
          location: "",
          website: "",
          verificationStatus: verStatus,
          isActive: true
        },
    recruiter: {
      userId: user.id,
      email: user.email,
      recruiterName: user.recruiterName || "",
      recruiterRole: user.recruiterRole || "",
      recruiterPhone: user.recruiterPhone || ""
    },
    verificationHistory: history,
    sharingDisclosure: {
      sharedWithInstitutions: [
        "Company name, official contact email, industry, location, website, and business overview",
        "Recruiter name, role, and submitted opportunities, training programs, event responses, and collaboration requests"
      ],
      sharedWithApplicants: [
        "Company name, industry, location, website, and opportunity/training details after institutional approval",
        "Authorized company contact or assigned event representative professional bio (without private phone numbers unless explicitly supplied)"
      ],
      keptPrivate: [
        "Password and session credentials",
        "Applications, candidates, and reports belonging to other companies",
        "Student documents not shared with your company's applications"
      ]
    }
  };
}

function formatOpportunityForCompany(opp, store) {
  const inst = store.institutes.find((i) => i.id === opp.institutionId);
  const studentApps = store.applications.filter((a) => a.opportunityId === opp.id);
  const facultyApps = store.facultyApplications.filter((a) => a.opportunityId === opp.id);
  const deadlinePassed = isDeadlinePassed(opp.deadline);
  const effectiveStatus =
    opp.status === "Active" && deadlinePassed ? "Expired" : opp.status || "Draft";

  return {
    ...opp,
    institutionName: inst ? inst.name : opp.institutionName || "",
    requiredSkills: Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [],
    preferredSkills: Array.isArray(opp.preferredSkills) ? opp.preferredSkills : [],
    requiredDocuments: Array.isArray(opp.requiredDocuments) ? opp.requiredDocuments : [],
    audience: Array.isArray(opp.audience) ? opp.audience : ["student"],
    eligibility: opp.eligibility && typeof opp.eligibility === "object" ? opp.eligibility : {},
    statusHistory: Array.isArray(opp.statusHistory) ? opp.statusHistory : [],
    studentApplicationCount: studentApps.length,
    facultyApplicationCount: facultyApps.length,
    applicationCount: studentApps.length + facultyApps.length,
    deadlinePassed,
    effectiveStatus
  };
}

function formatTrainingForCompany(tr, store) {
  const inst = store.institutes.find((i) => i.id === tr.institutionId);
  const activeRegs = store.trainingRegistrations.filter(
    (r) => r.trainingId === tr.id && r.status !== "Cancelled"
  );
  const completedRegs = activeRegs.filter((r) => r.status === "Completed").length;
  const capacity = tr.capacity !== null && tr.capacity !== undefined ? Number(tr.capacity) : null;
  const registeredCount = activeRegs.length;
  const seatsRemaining = capacity !== null ? Math.max(0, capacity - registeredCount) : null;
  const isPaid = Boolean(tr.isPaid) && Number(tr.price) > 0;
  const currency = tr.currency || "INR";
  const priceDisplay = isPaid ? `${currency} ${Number(tr.price).toFixed(2)}` : "Free";
  const deadlinePassed = isDeadlinePassed(tr.registrationDeadline);

  return {
    ...tr,
    institutionName: inst ? inst.name : tr.institutionName || "",
    topics: Array.isArray(tr.topics) ? tr.topics : [],
    audience: Array.isArray(tr.audience) ? tr.audience : ["student"],
    eligibility: tr.eligibility && typeof tr.eligibility === "object" ? tr.eligibility : {},
    isPaid,
    price: Number(tr.price || 0),
    currency,
    priceDisplay,
    capacity,
    registeredCount,
    completedCount: completedRegs,
    seatsRemaining,
    isFull: capacity !== null && seatsRemaining <= 0,
    deadlinePassed
  };
}

function formatEventForCompany(ev, store) {
  const inst = store.institutes.find((i) => i.id === ev.institutionId);
  const regCount = store.eventRegistrations.filter(
    (r) => (r.eventRequestId === ev.id || r.eventId === ev.id) && r.status !== "Cancelled"
  ).length;
  const { privateInstitutionNotes, ...safeEvent } = ev;
  return {
    ...safeEvent,
    institutionName: inst ? inst.name : ev.institutionName || "",
    audience: Array.isArray(ev.audience) ? ev.audience : ["student"],
    representativeInfo: ev.representativeInfo || null,
    statusHistory: Array.isArray(ev.statusHistory) ? ev.statusHistory : [],
    registeredCount: regCount
  };
}

function formatCollaborationForCompany(col, store) {
  const fac = store.users.find((u) => u.id === col.facultyUserId);
  const fProf = store.facultyProfiles.find((p) => p.userId === col.facultyUserId);
  const inst = store.institutes.find((i) => i.id === col.institutionId);
  const eng = store.facultyEngagements.find((e) => e.collaborationId === col.id);
  return {
    ...col,
    facultyName: col.facultyName || (fac ? fac.fullName : ""),
    facultyDepartment: fac ? fac.department : fProf ? fProf.department : "",
    facultyDesignation: fac ? fac.designation : fProf ? fProf.designation : "",
    institutionName: inst ? inst.name : "",
    statusHistory: Array.isArray(col.statusHistory) ? col.statusHistory : [],
    engagementId: eng ? eng.id : null
  };
}

function evaluateStudentCandidateForCompany(opp, studentUser, profile, skills, allDocs, sharedDocIds) {
  const reqSkills = Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [];
  const prefSkills = Array.isArray(opp.preferredSkills) ? opp.preferredSkills : [];
  const elig = opp.eligibility && typeof opp.eligibility === "object" ? opp.eligibility : {};
  const reqDocs = Array.isArray(opp.requiredDocuments) ? opp.requiredDocuments : [];

  const skillByLower = new Map();
  skills.forEach((s) => {
    const k = String(s.skillName || "").trim().toLowerCase();
    if (!k) return;
    if (!skillByLower.has(k) || s.verificationStatus === "Verified") {
      skillByLower.set(k, s);
    }
  });

  const matchedVerifiedRequired = [];
  const matchedUnverifiedRequired = [];
  const missingRequired = [];
  reqSkills.forEach((req) => {
    const found = skillByLower.get(String(req).trim().toLowerCase());
    if (!found) missingRequired.push(req);
    else if (found.verificationStatus === "Verified") matchedVerifiedRequired.push(req);
    else matchedUnverifiedRequired.push({ skill: req, status: found.verificationStatus });
  });

  const matchedPreferred = [];
  const missingPreferred = [];
  prefSkills.forEach((pref) => {
    const found = skillByLower.get(String(pref).trim().toLowerCase());
    if (found) matchedPreferred.push({ skill: pref, status: found.verificationStatus });
    else missingPreferred.push(pref);
  });

  const checks = [];
  let hasUnmet = false;
  let hasAwaiting = false;

  if (studentUser.verificationStatus !== "Verified") {
    hasUnmet = true;
    checks.push({ criterion: "Institutional verification", status: "unmet", detail: "Student account not verified." });
  } else {
    checks.push({ criterion: "Institutional verification", status: "met", detail: "Verified student." });
  }

  const allowedDepts = Array.isArray(elig.allowedDepartments) ? elig.allowedDepartments : [];
  if (allowedDepts.length > 0) {
    const ok = allowedDepts.some((d) => d.toLowerCase() === String(studentUser.department || "").toLowerCase());
    if (ok) checks.push({ criterion: "Department", status: "met", detail: studentUser.department || "Matches" });
    else {
      hasUnmet = true;
      checks.push({ criterion: "Department", status: "unmet", detail: `Requires: ${allowedDepts.join(", ")}` });
    }
  }

  const allowedProgs = Array.isArray(elig.allowedPrograms) ? elig.allowedPrograms : [];
  if (allowedProgs.length > 0) {
    const ok = allowedProgs.some((p) => p.toLowerCase() === String(studentUser.program || "").toLowerCase());
    if (ok) checks.push({ criterion: "Course / program", status: "met", detail: studentUser.program || "Matches" });
    else {
      hasUnmet = true;
      checks.push({ criterion: "Course / program", status: "unmet", detail: `Requires: ${allowedProgs.join(", ")}` });
    }
  }

  const allowedYears = Array.isArray(elig.allowedStudyYears) ? elig.allowedStudyYears : [];
  if (allowedYears.length > 0) {
    const ok = allowedYears.some((y) => y.toLowerCase() === String(studentUser.studyYear || "").toLowerCase());
    if (ok) checks.push({ criterion: "Study year", status: "met", detail: studentUser.studyYear || "Matches" });
    else {
      hasUnmet = true;
      checks.push({ criterion: "Study year", status: "unmet", detail: `Requires: ${allowedYears.join(", ")}` });
    }
  }

  if (elig.minCgpa !== null && elig.minCgpa !== undefined && elig.minCgpa !== "") {
    const minC = Number(elig.minCgpa);
    const cgpa = profile ? profile.cgpa : null;
    if (cgpa === null || cgpa === undefined || cgpa === "") {
      hasAwaiting = true;
      checks.push({ criterion: `Minimum CGPA (${minC})`, status: "awaiting", detail: "CGPA not recorded." });
    } else if (Number(cgpa) >= minC) {
      checks.push({ criterion: `Minimum CGPA (${minC})`, status: "met", detail: `CGPA ${cgpa} meets minimum.` });
    } else {
      hasUnmet = true;
      checks.push({ criterion: `Minimum CGPA (${minC})`, status: "unmet", detail: `CGPA ${cgpa} is below ${minC}.` });
    }
  }

  const sharedSet = new Set(Array.isArray(sharedDocIds) ? sharedDocIds : []);
  const sharedDocs = allDocs.filter((d) =>
    sharedSet.size > 0
      ? sharedSet.has(d.id)
      : reqDocs.some(
          (req) =>
            String(d.documentType || "").toLowerCase() === String(req).toLowerCase() ||
            String(d.title || "").toLowerCase() === String(req).toLowerCase()
        )
  );

  reqDocs.forEach((reqDoc) => {
    const reqLabel = typeof reqDoc === "string" ? reqDoc : reqDoc.title || reqDoc.documentType || "Document";
    const found = sharedDocs.find(
      (d) =>
        String(d.documentType || "").toLowerCase() === reqLabel.toLowerCase() ||
        String(d.title || "").toLowerCase() === reqLabel.toLowerCase()
    );
    if (!found) {
      hasAwaiting = true;
      checks.push({ criterion: `Document: ${reqLabel}`, status: "awaiting", detail: "Not attached." });
    } else if (elig.requireVerifiedDocuments && found.status !== "Verified") {
      hasAwaiting = true;
      checks.push({ criterion: `Document: ${reqLabel}`, status: "awaiting", detail: `Status is ${found.status} (Verified required).` });
    } else {
      checks.push({ criterion: `Document: ${reqLabel}`, status: "met", detail: `${found.title} (${found.status}).` });
    }
  });

  const status = hasUnmet ? "Not eligible" : hasAwaiting ? "Awaiting information" : "Eligible";

  return {
    eligibilityAssessment: { status, checks },
    skillMatch: {
      matchedVerifiedRequired,
      matchedUnverifiedRequired,
      missingRequired,
      matchedPreferred,
      missingPreferred,
      summary:
        reqSkills.length > 0
          ? `${matchedVerifiedRequired.length + matchedUnverifiedRequired.length} of ${reqSkills.length} required skill(s) matched (${matchedVerifiedRequired.length} verified).`
          : "No specific required skills listed."
    },
    sharedDocuments: sharedDocs.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      title: d.title,
      fileName: d.fileName,
      status: d.status
    }))
  };
}

function buildCompanyApplications(store, companyId, filters) {
  const f = filters || {};
  const oppFilter = f.opportunityId || "";
  const statusFilter = (f.status || "").toLowerCase();
  const typeFilter = (f.applicantType || "").toLowerCase();

  const studentApps = store.applications
    .filter((a) => a.companyId === companyId)
    .filter((a) => !oppFilter || a.opportunityId === oppFilter)
    .filter((a) => !statusFilter || String(a.status || "").toLowerCase() === statusFilter)
    .filter(() => !typeFilter || typeFilter === "student")
    .map((a) => {
      const opp = store.opportunities.find((o) => o.id === a.opportunityId) || {};
      const stu = store.users.find((u) => u.id === a.studentId) || {};
      const prof = store.studentProfiles.find((p) => p.userId === a.studentId) || {};
      const inst = store.institutes.find((i) => i.id === a.institutionId) || {};
      const skills = store.studentSkills.filter((s) => s.studentId === a.studentId);
      const docs = store.studentDocuments.filter((d) => d.studentId === a.studentId);
      const evalInfo = evaluateStudentCandidateForCompany(opp, stu, prof, skills, docs, a.sharedDocumentIds);
      const linkedIntern = store.internships.find((i) => i.applicationId === a.id) || null;

      return {
        id: a.id,
        applicantType: "student",
        opportunityId: a.opportunityId,
        opportunityTitle: opp.title || "Opportunity",
        opportunityType: opp.type || "",
        institutionId: a.institutionId,
        institutionName: inst.name || "",
        candidate: {
          id: stu.id,
          fullName: stu.fullName || "Student",
          email: stu.email || "",
          department: stu.department || "",
          program: stu.program || "",
          studyYear: stu.studyYear || "",
          cgpa: prof.cgpa ?? null,
          headline: prof.headline || "",
          skills: skills.map((s) => ({
            skillName: s.skillName,
            verificationStatus: s.verificationStatus
          }))
        },
        coverNote: a.coverNote || "",
        sharedDocuments: evalInfo.sharedDocuments,
        eligibilityAssessment: evalInfo.eligibilityAssessment,
        skillMatch: evalInfo.skillMatch,
        status: a.status,
        interviewStage: a.interviewStage || "",
        interviewDate: a.interviewDate || null,
        interviewNotes: a.interviewNotes || "",
        statusHistory: Array.isArray(a.statusHistory) ? a.statusHistory : [],
        linkedEngagement: linkedIntern
          ? { id: linkedIntern.id, kind: "internship", progressStatus: linkedIntern.progressStatus }
          : null,
        submittedAt: a.submittedAt,
        updatedAt: a.updatedAt
      };
    });

  const facultyApps = store.facultyApplications
    .filter((a) => a.companyId === companyId)
    .filter((a) => !oppFilter || a.opportunityId === oppFilter)
    .filter((a) => !statusFilter || String(a.status || "").toLowerCase() === statusFilter)
    .filter(() => !typeFilter || typeFilter === "faculty")
    .map((a) => {
      const opp = store.opportunities.find((o) => o.id === a.opportunityId) || {};
      const fac = store.users.find((u) => u.id === a.facultyUserId) || {};
      const fProf = store.facultyProfiles.find((p) => p.userId === a.facultyUserId) || {};
      const inst = store.institutes.find((i) => i.id === a.institutionId) || {};
      const linkedEng = store.facultyEngagements.find((e) => e.facultyApplicationId === a.id) || null;
      const reqSkills = Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [];
      const subjects = Array.isArray(fProf.subjectsTechnologies) ? fProf.subjectsTechnologies : [];
      const research = Array.isArray(fProf.researchInterests) ? fProf.researchInterests : [];
      const expLower = String(fProf.expertise || "").toLowerCase();
      const matched = [];
      const missing = [];
      reqSkills.forEach((sk) => {
        const hit =
          subjects.concat(research).some((x) => x.toLowerCase() === String(sk).toLowerCase()) ||
          expLower.includes(String(sk).toLowerCase());
        if (hit) matched.push(sk);
        else missing.push(sk);
      });

      const elig = opp.eligibility && typeof opp.eligibility === "object" ? opp.eligibility : {};
      const checks = [
        {
          criterion: "Institutional verification",
          status: fac.verificationStatus === "Verified" ? "met" : "unmet",
          detail: fac.verificationStatus === "Verified" ? "Verified faculty." : "Not verified."
        }
      ];
      let facEligStatus = fac.verificationStatus === "Verified" ? "Eligible" : "Not eligible";
      if (Array.isArray(elig.allowedDepartments) && elig.allowedDepartments.length > 0) {
        const ok = elig.allowedDepartments.some((d) => d.toLowerCase() === String(fac.department || "").toLowerCase());
        checks.push({
          criterion: "Department",
          status: ok ? "met" : "unmet",
          detail: ok ? fac.department : `Requires: ${elig.allowedDepartments.join(", ")}`
        });
        if (!ok) facEligStatus = "Not eligible";
      }

      return {
        id: a.id,
        applicantType: "faculty",
        opportunityId: a.opportunityId,
        opportunityTitle: opp.title || a.opportunityTitle || "Opportunity",
        opportunityType: opp.type || a.opportunityType || "",
        institutionId: a.institutionId,
        institutionName: inst.name || "",
        candidate: {
          id: fac.id,
          fullName: fac.fullName || "Faculty Member",
          email: fac.email || "",
          sharedPhone: fProf.shareContactWithPartners ? fac.phone || "" : null,
          department: fac.department || "",
          designation: fac.designation || "",
          expertise: fProf.expertise || "",
          subjectsTechnologies: subjects
        },
        coverNote: a.coverNote || "",
        proposedContribution: a.proposedContribution || "",
        sharedDocuments: [],
        eligibilityAssessment: { status: facEligStatus, checks },
        skillMatch: {
          matchedVerifiedRequired: matched,
          matchedUnverifiedRequired: [],
          missingRequired: missing,
          matchedPreferred: [],
          missingPreferred: [],
          summary:
            reqSkills.length > 0
              ? `${matched.length} of ${reqSkills.length} required expertise area(s) matched.`
              : "No specific expertise tags required."
        },
        status: a.status,
        interviewStage: a.interviewStage || "",
        interviewDate: a.interviewDate || null,
        interviewNotes: a.interviewNotes || "",
        statusHistory: Array.isArray(a.statusHistory) ? a.statusHistory : [],
        linkedEngagement: linkedEng
          ? { id: linkedEng.id, kind: "faculty_engagement", progressStatus: linkedEng.progressStatus }
          : null,
        submittedAt: a.submittedAt,
        updatedAt: a.updatedAt
      };
    });

  return [...studentApps, ...facultyApps].sort(
    (a, b) => Date.parse(b.updatedAt || b.submittedAt || 0) - Date.parse(a.updatedAt || a.submittedAt || 0)
  );
}

function getUpcomingDeadlinesForCompany(store, companyId) {
  const nowMs = Date.now();
  const horizonMs = nowMs + 14 * 24 * 60 * 60 * 1000;
  const list = [];

  store.opportunities
    .filter((o) => o.companyId === companyId && o.status === "Active" && o.isActive !== false)
    .forEach((o) => {
      const ms = parseDeadlineEndMs(o.deadline);
      if (ms !== null && ms >= nowMs && ms <= horizonMs) {
        list.push({
          id: o.id,
          kind: "Opportunity Deadline",
          title: o.title,
          date: o.deadline,
          targetView: "opportunities"
        });
      }
    });

  store.trainings
    .filter((t) => t.companyId === companyId && ["Upcoming", "Ongoing"].includes(t.programStatus) && t.isActive !== false)
    .forEach((t) => {
      const ms = parseDeadlineEndMs(t.registrationDeadline || t.startDate);
      if (ms !== null && ms >= nowMs && ms <= horizonMs) {
        list.push({
          id: t.id,
          kind: t.registrationDeadline ? "Training Registration Deadline" : "Training Start Date",
          title: t.title,
          date: t.registrationDeadline || t.startDate,
          targetView: "trainings"
        });
      }
    });

  store.events
    .filter((e) => e.companyId === companyId && e.requestStatus === "Accepted" && e.isActive !== false)
    .forEach((e) => {
      const ms = parseDeadlineEndMs(e.eventDate);
      if (ms !== null && ms >= nowMs && ms <= horizonMs) {
        list.push({
          id: e.id,
          kind: "Accepted Event",
          title: e.title,
          date: e.eventDate,
          targetView: "events"
        });
      }
    });

  list.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return list;
}

function buildCompanyReports(store, companyId, query) {
  const period = (query.get("period") || "all").toLowerCase();
  const instId = query.get("institutionId") || "";
  const dept = (query.get("department") || "").trim().toLowerCase();
  const type = (query.get("type") || "").trim().toLowerCase();
  const status = (query.get("status") || "").trim().toLowerCase();

  let cutoffMs = 0;
  let periodLabel = "All recorded activity";
  if (period === "7d") {
    cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    periodLabel = "Last 7 days";
  } else if (period === "30d") {
    cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    periodLabel = "Last 30 days";
  } else if (period === "90d") {
    cutoffMs = Date.now() - 90 * 24 * 60 * 60 * 1000;
    periodLabel = "Last 90 days";
  }

  const inPeriod = (iso) => {
    if (!cutoffMs) return true;
    const t = Date.parse(iso || "");
    return !Number.isNaN(t) && t >= cutoffMs;
  };

  let opps = store.opportunities
    .filter((o) => o.companyId === companyId)
    .map((o) => formatOpportunityForCompany(o, store))
    .filter((o) => inPeriod(o.createdAt || o.updatedAt))
    .filter((o) => !instId || o.institutionId === instId)
    .filter((o) => !type || String(o.type || "").toLowerCase() === type)
    .filter(
      (o) =>
        !dept ||
        !o.eligibility ||
        !Array.isArray(o.eligibility.allowedDepartments) ||
        o.eligibility.allowedDepartments.length === 0 ||
        o.eligibility.allowedDepartments.some((d) => d.toLowerCase() === dept)
    )
    .filter(
      (o) =>
        !status ||
        String(o.institutionApprovalStatus || "").toLowerCase() === status ||
        String(o.effectiveStatus || "").toLowerCase() === status
    );

  const oppIdSet = new Set(opps.map((o) => o.id));
  const oppByApproval = { Draft: 0, Pending: 0, Returned: 0, Approved: 0, Rejected: 0 };
  const oppByLifecycle = { Draft: 0, Active: 0, Paused: 0, Closed: 0, Withdrawn: 0, Expired: 0 };
  const skillDemandMap = new Map();

  opps.forEach((o) => {
    if (Object.prototype.hasOwnProperty.call(oppByApproval, o.institutionApprovalStatus)) {
      oppByApproval[o.institutionApprovalStatus] += 1;
    }
    const lc = o.effectiveStatus || "Draft";
    if (Object.prototype.hasOwnProperty.call(oppByLifecycle, lc)) {
      oppByLifecycle[lc] += 1;
    }
    (o.requiredSkills || []).forEach((sk) => {
      const k = sk.trim();
      if (!k) return;
      const cur = skillDemandMap.get(k) || { skill: k, requiredCount: 0, preferredCount: 0 };
      cur.requiredCount += 1;
      skillDemandMap.set(k, cur);
    });
    (o.preferredSkills || []).forEach((sk) => {
      const k = sk.trim();
      if (!k) return;
      const cur = skillDemandMap.get(k) || { skill: k, requiredCount: 0, preferredCount: 0 };
      cur.preferredCount += 1;
      skillDemandMap.set(k, cur);
    });
  });

  const allApps = buildCompanyApplications(store, companyId, {}).filter((a) => {
    if (!inPeriod(a.submittedAt || a.updatedAt)) return false;
    if (instId && a.institutionId !== instId) return false;
    if (dept && String(a.candidate.department || "").toLowerCase() !== dept) return false;
    if (type && String(a.opportunityType || "").toLowerCase() !== type) return false;
    if ((instId || dept || type) && !oppIdSet.has(a.opportunityId)) return false;
    if (status && String(a.status || "").toLowerCase() !== status) return false;
    return true;
  });

  const appsByStage = {};
  catalog.APPLICATION_STATUSES.forEach((st) => {
    appsByStage[st] = 0;
  });
  let shortlistedOrFurther = 0;
  let selectedCount = 0;
  allApps.forEach((a) => {
    appsByStage[a.status] = (appsByStage[a.status] || 0) + 1;
    if (["Shortlisted", "Interview", "Selected"].includes(a.status)) shortlistedOrFurther += 1;
    if (a.status === "Selected") selectedCount += 1;
  });

  const totalApps = allApps.length;
  const shortlistRate =
    totalApps > 0
      ? {
          value: `${Math.round((shortlistedOrFurther / totalApps) * 1000) / 10}%`,
          definition: "Applications reaching Shortlisted, Interview, or Selected divided by total applications.",
          formula: `(${shortlistedOrFurther} / ${totalApps}) * 100`,
          period: periodLabel
        }
      : {
          value: "Not enough data",
          definition: "Applications reaching Shortlisted, Interview, or Selected divided by total applications.",
          formula: "shortlisted_or_beyond / total_applications * 100",
          period: periodLabel
        };

  const selectionRate =
    totalApps > 0
      ? {
          value: `${Math.round((selectedCount / totalApps) * 1000) / 10}%`,
          definition: "Applications marked Selected divided by total applications.",
          formula: `(${selectedCount} / ${totalApps}) * 100`,
          period: periodLabel
        }
      : {
          value: "Not enough data",
          definition: "Applications marked Selected divided by total applications.",
          formula: "selected_applications / total_applications * 100",
          period: periodLabel
        };

  const internships = store.internships
    .filter((i) => i.companyId === companyId)
    .filter((i) => inPeriod(i.createdAt || i.updatedAt))
    .filter((i) => !instId || i.institutionId === instId);
  const internshipsByStatus = {};
  internships.forEach((i) => {
    internshipsByStatus[i.progressStatus] = (internshipsByStatus[i.progressStatus] || 0) + 1;
  });

  const facultyEngagements = store.facultyEngagements
    .filter((e) => e.companyId === companyId)
    .filter((e) => inPeriod(e.createdAt || e.updatedAt))
    .filter((e) => !instId || e.institutionId === instId);
  const engagementsByStatus = {};
  facultyEngagements.forEach((e) => {
    engagementsByStatus[e.progressStatus] = (engagementsByStatus[e.progressStatus] || 0) + 1;
  });

  const trainings = store.trainings
    .filter((t) => t.companyId === companyId)
    .filter((t) => inPeriod(t.createdAt || t.updatedAt))
    .filter((t) => !instId || t.institutionId === instId)
    .map((t) => formatTrainingForCompany(t, store));

  let totalSeats = 0;
  let totalRegs = 0;
  let cappedCount = 0;
  let cappedRegs = 0;
  trainings.forEach((t) => {
    totalRegs += t.registeredCount;
    if (t.capacity !== null) {
      cappedCount += 1;
      totalSeats += t.capacity;
      cappedRegs += t.registeredCount;
    }
  });
  const trainingUtilization =
    totalSeats > 0
      ? {
          value: `${Math.round((cappedRegs / totalSeats) * 1000) / 10}%`,
          definition: "Active registrations in capped training programs divided by total seats across capped programs.",
          formula: `(${cappedRegs} / ${totalSeats}) * 100`,
          period: periodLabel
        }
      : {
          value: "Not enough data",
          definition: "Active registrations in capped training programs divided by total seats across capped programs.",
          formula: "active_registrations / total_capacity * 100",
          period: periodLabel
        };

  const events = store.events
    .filter((e) => e.companyId === companyId)
    .filter((e) => inPeriod(e.createdAt || e.updatedAt))
    .filter((e) => !instId || e.institutionId === instId);
  const eventsByStatus = { Pending: 0, Accepted: 0, Rejected: 0, "Clarification Requested": 0 };
  events.forEach((e) => {
    eventsByStatus[e.requestStatus] = (eventsByStatus[e.requestStatus] || 0) + 1;
  });

  const collabs = store.facultyCollaborations
    .filter((c) => c.companyId === companyId)
    .filter((c) => inPeriod(c.createdAt || c.updatedAt))
    .filter((c) => !instId || c.institutionId === instId);
  const collabsByStatus = {};
  const collabsByDirection = { companyToFaculty: 0, facultyToCompany: 0 };
  collabs.forEach((c) => {
    collabsByStatus[c.status] = (collabsByStatus[c.status] || 0) + 1;
    if (c.initiatedByRole === "company") collabsByDirection.companyToFaculty += 1;
    else collabsByDirection.facultyToCompany += 1;
  });

  const skillDemandTrends = Array.from(skillDemandMap.values())
    .sort((a, b) => b.requiredCount + b.preferredCount - (a.requiredCount + a.preferredCount))
    .slice(0, 12);

  return {
    filters: { period, periodLabel, institutionId: instId, department: dept, type, status },
    opportunitiesTotal: opps.length,
    opportunitiesByApprovalStatus: oppByApproval,
    opportunitiesByLifecycleStatus: oppByLifecycle,
    applicationsTotal: totalApps,
    applicationsByStage: appsByStage,
    shortlistRate,
    selectionRate,
    internshipsTotal: internships.length,
    internshipsByStatus,
    facultyEngagementsTotal: facultyEngagements.length,
    facultyEngagementsByStatus: engagementsByStatus,
    trainingsTotal: trainings.length,
    trainingRegistrationsTotal: totalRegs,
    cappedTrainingsCount: cappedCount,
    trainingUtilization,
    eventRequestsTotal: events.length,
    eventRequestsByStatus: eventsByStatus,
    collaborationsTotal: collabs.length,
    collaborationsByStatus: collabsByStatus,
    collaborationsByDirection: collabsByDirection,
    skillDemandTrends
  };
}

function streamProtectedDocForCompany(res, studentId, storedName, originalName, mimeType, asDownload) {
  const dir = path.resolve(storeLib.getUploadsDir(), studentId);
  const target = path.resolve(dir, storedName || "");
  if (!storedName || !target.startsWith(dir + path.sep) || !fs.existsSync(target)) {
    sendJson(res, 404, { error: "Stored file could not be found." });
    return;
  }
  const safeName = String(originalName || "document").replace(/"/g, "");
  const disposition = asDownload ? "attachment" : "inline";
  res.writeHead(200, {
    "Content-Type": mimeType || "application/octet-stream",
    "Content-Disposition": `${disposition}; filename="${safeName}"`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(target).pipe(res);
}

async function handleCompanyAndInstituteApi(req, res, pathname, urlObj, user, store, readJsonBody) {
  // ---- Company Module Endpoints ----
  if (!pathname.startsWith("/api/company")) {
    return false;
  }

  if (!user) {
    sendJson(res, 401, { error: "Authentication required." });
    return true;
  }
  if (user.role !== "company") {
    sendJson(res, 403, { error: "Company recruiter access required." });
    return true;
  }

  const company = getCompanyRecord(store, user);
  const isVerified = user.verificationStatus === "Verified" && company && company.verificationStatus === "Verified";

  // 1. Overview (allowed for pending/needs-correction too, with gated actions)
  if (req.method === "GET" && pathname === "/api/company/overview") {
    const approvedInstitutes = getApprovedInstitutes(store).map((i) => ({ id: i.id, name: i.name }));
    const verifiedFaculty = store.users
      .filter((u) => u.role === "faculty" && u.verificationStatus === "Verified" && u.isActive !== false)
      .map((u) => {
        const fProf = store.facultyProfiles.find((p) => p.userId === u.id) || {};
        const inst = store.institutes.find((i) => i.id === u.institutionId);
        return {
          id: u.id,
          fullName: u.fullName,
          institutionId: u.institutionId,
          institutionName: inst ? inst.name : u.institutionName || "",
          department: u.department || fProf.department || "",
          designation: u.designation || fProf.designation || "",
          expertise: fProf.expertise || "",
          subjectsTechnologies: Array.isArray(fProf.subjectsTechnologies) ? fProf.subjectsTechnologies : [],
          collaborationInterests: Array.isArray(fProf.collaborationInterests) ? fProf.collaborationInterests : []
        };
      });

    const opportunities = store.opportunities
      .filter((o) => o.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((o) => formatOpportunityForCompany(o, store));

    const trainings = store.trainings
      .filter((t) => t.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((t) => formatTrainingForCompany(t, store));

    const eventRequests = store.events
      .filter((e) => e.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((e) => formatEventForCompany(e, store));

    const collaborations = store.facultyCollaborations
      .filter((c) => c.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((c) => formatCollaborationForCompany(c, store));

    const applications = isVerified ? buildCompanyApplications(store, user.companyId, {}) : [];
    const internships = store.internships.filter((i) => i.companyId === user.companyId);
    const facultyEngagements = store.facultyEngagements.filter((e) => e.companyId === user.companyId);

    const recentNotifications = store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 10);
    const unreadNotificationsCount = store.notifications.filter((n) => n.userId === user.id && !n.isRead).length;
    const upcomingDeadlines = isVerified ? getUpcomingDeadlinesForCompany(store, user.companyId) : [];

    sendJson(res, 200, {
      user: storeLib.sanitizeUser(user),
      companyProfile: formatCompanyProfile(company, user, store),
      approvedInstitutes,
      verifiedFaculty,
      opportunities,
      applications,
      trainings,
      eventRequests,
      collaborations,
      internships,
      facultyEngagements,
      upcomingDeadlines,
      recentNotifications,
      unreadNotificationsCount
    });
    return true;
  }

  // 2. Profile (editable even while pending verification so recruiter can complete onboarding)
  if (req.method === "GET" && pathname === "/api/company/profile") {
    sendJson(res, 200, formatCompanyProfile(company, user, store));
    return true;
  }

  if (req.method === "PUT" && pathname === "/api/company/profile") {
    const body = await readJsonBody(req);
    const lockCompanyIdentity = user.verificationStatus === "Verified";
    const check = validation.validateCompanyProfileUpdate(body, { lockCompanyIdentity });
    if (!check.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted company profile fields.", errors: check.errors });
      return true;
    }
    const s = check.sanitized;
    const now = new Date().toISOString();

    if (company) {
      if (!lockCompanyIdentity && s.companyName) {
        company.name = s.companyName;
        user.companyName = s.companyName;
        store.opportunities.forEach((o) => {
          if (o.companyId === company.id) o.companyName = s.companyName;
        });
        store.trainings.forEach((t) => {
          if (t.companyId === company.id) t.companyName = s.companyName;
        });
      }
      company.businessDetails = s.businessDetails;
      company.industry = s.industry;
      company.location = s.location;
      company.website = s.website;
      company.updatedAt = now;
    }
    user.recruiterName = s.recruiterName;
    user.recruiterRole = s.recruiterRole;
    user.recruiterPhone = s.recruiterPhone;
    user.updatedAt = now;
    storeLib.writeStore(store);

    sendJson(res, 200, {
      message: "Company profile updated.",
      ...formatCompanyProfile(company, user, store)
    });
    return true;
  }

  // 3. Notifications (accessible regardless of verification status so recruiter receives verification notices)
  if (req.method === "GET" && pathname === "/api/company/notifications") {
    const notifications = store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 60);
    const unreadCount = store.notifications.filter((n) => n.userId === user.id && !n.isRead).length;
    const upcomingDeadlines = isVerified ? getUpcomingDeadlinesForCompany(store, user.companyId) : [];
    sendJson(res, 200, { notifications, unreadCount, upcomingDeadlines });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/company/notifications/read-all") {
    store.notifications.forEach((n) => {
      if (n.userId === user.id) n.isRead = true;
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  const notifReadMatch = pathname.match(/^\/api\/company\/notifications\/([^/]+)\/read$/);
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

  // ---- Verified Company Required Below ----
  if (!isVerified) {
    sendJson(res, 403, {
      error: "Your company account must be verified by the Platform Admin before managing opportunities, applications, trainings, events, or collaborations."
    });
    return true;
  }

  // 4. Opportunities CRUD & Review Lifecycle
  if (req.method === "GET" && pathname === "/api/company/opportunities") {
    const opportunities = store.opportunities
      .filter((o) => o.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((o) => formatOpportunityForCompany(o, store));
    sendJson(res, 200, { opportunities });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/company/opportunities") {
    const body = await readJsonBody(req);
    const val = validation.validateOpportunityPayload(body, {
      opportunityTypes: catalog.OPPORTUNITY_TYPES,
      deliveryModes: catalog.DELIVERY_MODES
    });
    const errors = { ...val.errors };
    const approvedInsts = getApprovedInstitutes(store);
    const instMap = new Map(approvedInsts.map((i) => [i.id, i]));
    const targetInsts = [];
    (val.sanitized.institutionIds || []).forEach((id) => {
      if (!instMap.has(id)) {
        errors.institutionIds = "All selected institutions must be active and verified.";
      } else {
        targetInsts.push(instMap.get(id));
      }
    });
    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, { error: "Please fix the highlighted opportunity fields.", errors });
      return true;
    }

    const s = val.sanitized;
    const submitForReview = Boolean(body.submitForReview);
    const approvalStatus = submitForReview ? "Pending" : "Draft";
    const oppStatus = submitForReview ? "Active" : "Draft";
    const now = new Date().toISOString();
    const createdIds = [];

    targetInsts.forEach((inst) => {
      const oppId = storeLib.generateId("opp");
      const opp = {
        id: oppId,
        companyId: user.companyId,
        companyName: company.name,
        institutionId: inst.id,
        createdByUserId: user.id,
        title: s.title,
        type: s.type,
        description: s.description,
        companyContact: s.companyContact || `${user.recruiterName} (${user.email})`,
        audience: s.audience,
        requiredSkills: s.requiredSkills,
        preferredSkills: s.preferredSkills,
        expectedProficiency: s.expectedProficiency,
        eligibility: s.eligibility,
        requiredDocuments: s.requiredDocuments,
        deliveryMode: s.deliveryMode,
        location: s.location,
        duration: s.duration,
        stipendOrSalary: s.stipendOrSalary,
        startDate: s.startDate,
        deadline: s.deadline,
        capacity: s.capacity,
        institutionApprovalStatus: approvalStatus,
        reviewReason: null,
        status: oppStatus,
        isActive: true,
        statusHistory: [
          {
            approvalStatus,
            status: oppStatus,
            note: submitForReview
              ? `Submitted to ${inst.name} for institutional review by ${user.recruiterName || user.email}.`
              : `Draft saved by ${user.recruiterName || user.email}.`,
            actorUserId: user.id,
            actorRole: "company",
            actorName: user.recruiterName || company.name,
            createdAt: now
          }
        ],
        createdAt: now,
        updatedAt: now
      };
      store.opportunities.push(opp);
      createdIds.push(oppId);

      if (submitForReview) {
        notifyInstitutionStaff(store, inst.id, {
          type: "opportunity_review",
          title: `New opportunity awaiting review: ${s.title}`,
          message: `Submitted by ${company.name}.`,
          targetView: "opportunities",
          targetId: oppId
        });
      }
    });

    storeLib.writeStore(store);
    sendJson(res, 201, {
      message: submitForReview
        ? `Opportunity submitted to ${targetInsts.length} institution(s) for review.`
        : "Opportunity draft saved.",
      id: createdIds[0],
      ids: createdIds
    });
    return true;
  }

  const oppMatch = pathname.match(/^\/api\/company\/opportunities\/([^/]+)$/);
  if (req.method === "PUT" && oppMatch) {
    const oppId = decodeURIComponent(oppMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId && o.companyId === user.companyId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const now = new Date().toISOString();
    opp.statusHistory = Array.isArray(opp.statusHistory) ? opp.statusHistory : [];

    if (body.action && ["pause", "resume", "close", "withdraw", "submit"].includes(body.action)) {
      const action = body.action;
      if (action === "pause") {
        opp.status = "Paused";
        opp.isActive = false;
      } else if (action === "resume") {
        if (opp.institutionApprovalStatus !== "Approved") {
          sendJson(res, 400, { error: "Only approved opportunities can be resumed directly." });
          return true;
        }
        opp.status = "Active";
        opp.isActive = true;
      } else if (action === "close") {
        opp.status = "Closed";
        opp.isActive = false;
      } else if (action === "withdraw") {
        opp.status = "Withdrawn";
        opp.isActive = false;
      } else if (action === "submit") {
        opp.institutionApprovalStatus = "Pending";
        opp.status = "Active";
        opp.isActive = true;
        opp.reviewReason = null;
        notifyInstitutionStaff(store, opp.institutionId, {
          type: "opportunity_review",
          title: `Opportunity submitted for review: ${opp.title}`,
          message: `Submitted by ${company.name}.`,
          targetView: "opportunities",
          targetId: opp.id
        });
      }
      opp.updatedAt = now;
      opp.statusHistory.push({
        approvalStatus: opp.institutionApprovalStatus,
        status: opp.status,
        note: `Action "${action}" performed by ${user.recruiterName || company.name}.`,
        actorUserId: user.id,
        actorRole: "company",
        actorName: user.recruiterName || company.name,
        createdAt: now
      });
      storeLib.writeStore(store);
      sendJson(res, 200, {
        message: `Opportunity updated (${action}).`,
        opportunity: formatOpportunityForCompany(opp, store)
      });
      return true;
    }

    const val = validation.validateOpportunityPayload(
      { ...body, institutionId: opp.institutionId, institutionIds: [opp.institutionId] },
      { opportunityTypes: catalog.OPPORTUNITY_TYPES, deliveryModes: catalog.DELIVERY_MODES, skipInstitutionCheck: true }
    );
    if (!val.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted opportunity fields.", errors: val.errors });
      return true;
    }
    const s = val.sanitized;

    const materialChanged =
      JSON.stringify(s.audience) !== JSON.stringify(opp.audience || []) ||
      JSON.stringify(s.requiredSkills) !== JSON.stringify(opp.requiredSkills || []) ||
      JSON.stringify(s.preferredSkills) !== JSON.stringify(opp.preferredSkills || []) ||
      JSON.stringify(s.eligibility) !== JSON.stringify(opp.eligibility || {}) ||
      JSON.stringify(s.requiredDocuments) !== JSON.stringify(opp.requiredDocuments || []) ||
      (s.deadline || null) !== (opp.deadline || null) ||
      (s.startDate || null) !== (opp.startDate || null) ||
      (s.capacity ?? null) !== (opp.capacity ?? null) ||
      (s.location || "") !== (opp.location || "") ||
      (s.stipendOrSalary || "") !== (opp.stipendOrSalary || "") ||
      (s.expectedProficiency || "") !== (opp.expectedProficiency || "") ||
      s.type !== opp.type ||
      s.deliveryMode !== opp.deliveryMode;

    const wasApproved = opp.institutionApprovalStatus === "Approved";
    if (wasApproved && materialChanged) {
      opp.institutionApprovalStatus = "Pending";
      opp.reviewReason = null;
      notifyInstitutionStaff(store, opp.institutionId, {
        type: "opportunity_review",
        title: `Re-review required: ${s.title}`,
        message: `Material details changed on an approved opportunity by ${company.name}; returned to Pending review.`,
        targetView: "opportunities",
        targetId: opp.id
      });
    } else if (body.submitForReview && ["Draft", "Returned"].includes(opp.institutionApprovalStatus)) {
      opp.institutionApprovalStatus = "Pending";
      opp.status = "Active";
      opp.isActive = true;
      opp.reviewReason = null;
      notifyInstitutionStaff(store, opp.institutionId, {
        type: "opportunity_review",
        title: `Opportunity resubmitted: ${s.title}`,
        message: `Submitted by ${company.name}.`,
        targetView: "opportunities",
        targetId: opp.id
      });
    }

    opp.title = s.title;
    opp.type = s.type;
    opp.description = s.description;
    opp.companyContact = s.companyContact || opp.companyContact || "";
    opp.audience = s.audience;
    opp.requiredSkills = s.requiredSkills;
    opp.preferredSkills = s.preferredSkills;
    opp.expectedProficiency = s.expectedProficiency;
    opp.eligibility = s.eligibility;
    opp.requiredDocuments = s.requiredDocuments;
    opp.deliveryMode = s.deliveryMode;
    opp.location = s.location;
    opp.duration = s.duration;
    opp.stipendOrSalary = s.stipendOrSalary;
    opp.startDate = s.startDate;
    opp.deadline = s.deadline;
    opp.capacity = s.capacity;
    opp.updatedAt = now;
    opp.statusHistory.push({
      approvalStatus: opp.institutionApprovalStatus,
      status: opp.status,
      note:
        wasApproved && materialChanged
          ? `Material edit by ${user.recruiterName || company.name}; returned to Pending institutional review.`
          : `Edited by ${user.recruiterName || company.name}.`,
      actorUserId: user.id,
      actorRole: "company",
      actorName: user.recruiterName || company.name,
      createdAt: now
    });

    storeLib.writeStore(store);
    sendJson(res, 200, {
      message:
        wasApproved && materialChanged
          ? "Material changes detected; opportunity returned to Pending institutional review."
          : "Opportunity updated.",
      institutionApprovalStatus: opp.institutionApprovalStatus,
      opportunity: formatOpportunityForCompany(opp, store)
    });
    return true;
  }

  // 5. Applications & Document Review
  if (req.method === "GET" && pathname === "/api/company/applications") {
    const applications = buildCompanyApplications(store, user.companyId, {
      opportunityId: urlObj.searchParams.get("opportunityId") || "",
      status: urlObj.searchParams.get("status") || "",
      applicantType: urlObj.searchParams.get("applicantType") || ""
    });
    sendJson(res, 200, { applications });
    return true;
  }

  const oppApplicantsMatch = pathname.match(/^\/api\/company\/opportunities\/([^/]+)\/applicants$/);
  if (req.method === "GET" && oppApplicantsMatch) {
    const oppId = decodeURIComponent(oppApplicantsMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId && o.companyId === user.companyId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity not found." });
      return true;
    }
    const allForOpp = buildCompanyApplications(store, user.companyId, { opportunityId: oppId });
    sendJson(res, 200, {
      opportunity: formatOpportunityForCompany(opp, store),
      applications: allForOpp.filter((a) => a.applicantType === "student"),
      facultyApplications: allForOpp.filter((a) => a.applicantType === "faculty")
    });
    return true;
  }

  const appStatusMatch = pathname.match(/^\/api\/company\/applications\/([^/]+)\/status$/);
  if (req.method === "PUT" && appStatusMatch) {
    const appId = decodeURIComponent(appStatusMatch[1]);
    const app = store.applications.find((a) => a.id === appId && a.companyId === user.companyId);
    if (!app) {
      sendJson(res, 404, { error: "Application not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const status = validation.normalizeText(body.status);
    const note = validation.normalizeText(body.note);
    if (!catalog.APPLICATION_STATUSES.includes(status)) {
      sendJson(res, 400, { error: "Select a valid application status." });
      return true;
    }
    const interviewStage = validation.normalizeText(body.interviewStage);
    const interviewDate = validation.normalizeText(body.interviewDate) || null;
    const interviewNotes = validation.normalizeText(body.interviewNotes);
    if (interviewDate && Number.isNaN(Date.parse(interviewDate))) {
      sendJson(res, 400, { error: "Enter a valid interview date and time.", errors: { interviewDate: "Enter a valid interview date." } });
      return true;
    }

    const opp = store.opportunities.find((o) => o.id === app.opportunityId) || {};
    const now = new Date().toISOString();
    app.status = status;
    if (interviewStage) app.interviewStage = interviewStage;
    if (interviewDate) app.interviewDate = interviewDate;
    if (interviewNotes) app.interviewNotes = interviewNotes;
    app.updatedAt = now;
    app.statusHistory = Array.isArray(app.statusHistory) ? app.statusHistory : [];
    app.statusHistory.push({
      status,
      note: note || `Status updated by ${user.recruiterName || company.name}.`,
      actorUserId: user.id,
      actorName: user.recruiterName || company.name,
      actorRole: "company",
      updatedByRole: "company",
      createdAt: now,
      updatedAt: now
    });

    createNotification(store, app.studentId, {
      type: "application",
      title: `Application update: ${opp.title || "Opportunity"}`,
      message: `Recruiter status is now ${status}${note ? ` (${note})` : ""}`,
      targetModule: "student",
      targetView: "applications",
      targetId: app.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Application status updated to ${status}.` });
    return true;
  }

  // Authorized download of a student document shared with a specific company application
  const appDocMatch = pathname.match(/^\/api\/company\/applications\/([^/]+)\/documents\/([^/]+)\/file$/);
  if (req.method === "GET" && appDocMatch) {
    const appId = decodeURIComponent(appDocMatch[1]);
    const docId = decodeURIComponent(appDocMatch[2]);
    const app = store.applications.find((a) => a.id === appId && a.companyId === user.companyId);
    if (!app) {
      sendJson(res, 404, { error: "Application not found." });
      return true;
    }
    const opp = store.opportunities.find((o) => o.id === app.opportunityId) || {};
    const stuDocs = store.studentDocuments.filter((d) => d.studentId === app.studentId);
    const sharedSet = new Set(Array.isArray(app.sharedDocumentIds) ? app.sharedDocumentIds : []);
    const reqDocs = Array.isArray(opp.requiredDocuments) ? opp.requiredDocuments : [];
    const doc = stuDocs.find(
      (d) =>
        d.id === docId &&
        (sharedSet.size > 0
          ? sharedSet.has(d.id)
          : reqDocs.some(
              (r) =>
                String(d.documentType || "").toLowerCase() === String(r).toLowerCase() ||
                String(d.title || "").toLowerCase() === String(r).toLowerCase()
            ))
    );
    if (!doc) {
      sendJson(res, 403, { error: "Document was not shared with this application." });
      return true;
    }
    const download = urlObj.searchParams.get("download") === "1";
    streamProtectedDocForCompany(res, app.studentId, doc.storedName, doc.fileName, doc.mimeType, download);
    return true;
  }

  // 6. Internships (Student placement & progress tracking)
  if (req.method === "GET" && pathname === "/api/company/internships") {
    const list = store.internships
      .filter((i) => i.companyId === user.companyId)
      .map((i) => {
        const stu = store.users.find((u) => u.id === i.studentId) || {};
        const inst = store.institutes.find((x) => x.id === i.institutionId) || {};
        const fb = Array.isArray(i.feedback) ? i.feedback : [];
        return { ...i, studentName: stu.fullName || "", institutionName: inst.name || "", feedback: fb };
      });
    sendJson(res, 200, { internships: list });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/company/internships") {
    const body = await readJsonBody(req);
    const now = new Date().toISOString();
    if (body.internshipId) {
      const intern = store.internships.find((i) => i.id === body.internshipId && i.companyId === user.companyId);
      if (!intern) {
        sendJson(res, 404, { error: "Internship record not found." });
        return true;
      }
      const nextStatus = validation.normalizeText(body.progressStatus || intern.progressStatus);
      if (!catalog.INTERNSHIP_PROGRESS_STATUSES.includes(nextStatus)) {
        sendJson(res, 400, { error: "Select a valid internship progress status." });
        return true;
      }
      intern.progressStatus = nextStatus;
      if (Object.prototype.hasOwnProperty.call(body, "completionSummary")) {
        intern.completionSummary = validation.normalizeText(body.completionSummary);
      }
      if (nextStatus === "Completed" && !intern.completedAt) {
        intern.completedAt = now;
      }
      intern.updatedAt = now;
      if (body.mentorFeedback) {
        intern.feedback = Array.isArray(intern.feedback) ? intern.feedback : [];
        intern.feedback.push({
          id: storeLib.generateId("ifb"),
          authorName: user.recruiterName || company.name,
          comment: validation.normalizeText(body.mentorFeedback),
          createdAt: now
        });
      }
      createNotification(store, intern.studentId, {
        type: "internship",
        title: `Internship update: ${intern.title}`,
        message: `Progress status: ${nextStatus}`,
        targetModule: "student",
        targetView: "internships",
        targetId: intern.id
      });
      storeLib.writeStore(store);
      sendJson(res, 200, { message: "Internship record updated.", internship: intern });
      return true;
    }

    const appId = validation.normalizeText(body.applicationId);
    const app = store.applications.find(
      (a) => a.id === appId && a.companyId === user.companyId && a.status === "Selected"
    );
    if (!app) {
      sendJson(res, 400, { error: "Select a student application with Selected status." });
      return true;
    }
    const existing = store.internships.find((i) => i.applicationId === app.id);
    if (existing) {
      sendJson(res, 409, { error: "An internship tracking record already exists for this application." });
      return true;
    }
    const opp = store.opportunities.find((o) => o.id === app.opportunityId) || {};
    const intern = {
      id: storeLib.generateId("int"),
      applicationId: app.id,
      opportunityId: app.opportunityId,
      studentId: app.studentId,
      companyId: user.companyId,
      companyName: company.name,
      institutionId: app.institutionId,
      title: opp.title || "Internship",
      deliveryMode: opp.deliveryMode || "Hybrid",
      location: opp.location || "",
      startDate: body.startDate || opp.startDate || null,
      endDate: body.endDate || null,
      mentorName: validation.normalizeText(body.mentorName),
      mentorTitle: validation.normalizeText(body.mentorTitle),
      mentorContactAuthorized: validation.normalizeText(body.mentorContactAuthorized),
      progressStatus: "Active",
      milestones: [],
      feedback: [],
      completionSummary: "",
      completedAt: null,
      createdAt: now,
      updatedAt: now
    };
    store.internships.push(intern);
    createNotification(store, app.studentId, {
      type: "internship",
      title: `Internship initiated: ${intern.title}`,
      message: `${company.name} set up your internship tracking record.`,
      targetModule: "student",
      targetView: "internships",
      targetId: intern.id
    });
    storeLib.writeStore(store);
    sendJson(res, 201, { message: "Internship tracking record created.", id: intern.id, internship: intern });
    return true;
  }

  // 7. Training Programs
  if (req.method === "GET" && pathname === "/api/company/trainings") {
    const trainings = store.trainings
      .filter((t) => t.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((t) => formatTrainingForCompany(t, store));
    sendJson(res, 200, { trainings });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/company/trainings") {
    const body = await readJsonBody(req);
    const val = validation.validateTrainingPayload(body, { deliveryModes: catalog.DELIVERY_MODES });
    const errors = { ...val.errors };
    const approvedInsts = getApprovedInstitutes(store);
    const instMap = new Map(approvedInsts.map((i) => [i.id, i]));
    const targetInsts = [];
    (val.sanitized.institutionIds || []).forEach((id) => {
      if (!instMap.has(id)) errors.institutionIds = "All selected institutions must be active and verified.";
      else targetInsts.push(instMap.get(id));
    });
    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, { error: "Please fix the highlighted training fields.", errors });
      return true;
    }

    const s = val.sanitized;
    const submitForReview = Boolean(body.submitForReview);
    const approvalStatus = submitForReview ? "Pending" : "Draft";
    const now = new Date().toISOString();
    const createdIds = [];

    targetInsts.forEach((inst) => {
      const trId = storeLib.generateId("trn");
      const tr = {
        id: trId,
        companyId: user.companyId,
        companyName: company.name,
        institutionId: inst.id,
        createdByUserId: user.id,
        title: s.title,
        programType: s.programType,
        description: s.description,
        topics: s.topics,
        audience: s.audience,
        eligibility: s.eligibility,
        deliveryMode: s.deliveryMode,
        location: s.location,
        duration: s.duration,
        scheduleText: s.scheduleText,
        startDate: s.startDate,
        endDate: s.endDate,
        registrationDeadline: s.registrationDeadline,
        capacity: s.capacity,
        isPaid: s.isPaid,
        price: s.price,
        currency: s.currency,
        feeIncludes: s.feeIncludes,
        paymentTerms: s.paymentTerms,
        cancellationTerms: s.cancellationTerms,
        programStatus: "Upcoming",
        institutionApprovalStatus: approvalStatus,
        reviewReason: null,
        isActive: true,
        createdAt: now,
        updatedAt: now
      };
      store.trainings.push(tr);
      createdIds.push(trId);

      if (submitForReview) {
        notifyInstitutionStaff(store, inst.id, {
          type: "training_review",
          title: `New training program awaiting review: ${s.title}`,
          message: `Submitted by ${company.name}.`,
          targetView: "trainings",
          targetId: trId
        });
      }
    });

    storeLib.writeStore(store);
    sendJson(res, 201, {
      message: submitForReview
        ? `Training program submitted to ${targetInsts.length} institution(s) for review.`
        : "Training program draft saved.",
      id: createdIds[0],
      ids: createdIds,
      institutionApprovalStatus: approvalStatus
    });
    return true;
  }

  const trMatch = pathname.match(/^\/api\/company\/trainings\/([^/]+)$/);
  if (req.method === "PUT" && trMatch) {
    const trId = decodeURIComponent(trMatch[1]);
    const tr = store.trainings.find((t) => t.id === trId && t.companyId === user.companyId);
    if (!tr) {
      sendJson(res, 404, { error: "Training program not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const now = new Date().toISOString();

    if (body.action && ["submit", "cancel", "status"].includes(body.action)) {
      if (body.action === "submit") {
        tr.institutionApprovalStatus = "Pending";
        tr.reviewReason = null;
        tr.isActive = true;
        notifyInstitutionStaff(store, tr.institutionId, {
          type: "training_review",
          title: `Training submitted for review: ${tr.title}`,
          message: `Submitted by ${company.name}.`,
          targetView: "trainings",
          targetId: tr.id
        });
      } else if (body.action === "cancel" || body.programStatus === "Cancelled") {
        tr.programStatus = "Cancelled";
        store.trainingRegistrations
          .filter((r) => r.trainingId === tr.id && r.status !== "Cancelled")
          .forEach((r) => {
            createNotification(store, r.userId || r.studentId, {
              type: "training",
              title: `Training cancelled: ${tr.title}`,
              message: `${company.name} cancelled this program. Check cancellation terms if applicable.`,
              targetModule: r.userRole === "faculty" ? "faculty" : "student",
              targetView: "training",
              targetId: tr.id
            });
          });
      } else if (body.action === "status") {
        const nextSt = validation.normalizeText(body.programStatus);
        if (!["Upcoming", "Ongoing", "Completed", "Cancelled"].includes(nextSt)) {
          sendJson(res, 400, { error: "Select Upcoming, Ongoing, Completed, or Cancelled." });
          return true;
        }
        tr.programStatus = nextSt;
        store.trainingRegistrations
          .filter((r) => r.trainingId === tr.id && r.status !== "Cancelled")
          .forEach((r) => {
            createNotification(store, r.userId || r.studentId, {
              type: "training",
              title: `Training status updated: ${tr.title}`,
              message: `Program status is now ${nextSt}.`,
              targetModule: r.userRole === "faculty" ? "faculty" : "student",
              targetView: "training",
              targetId: tr.id
            });
          });
      }
      tr.updatedAt = now;
      storeLib.writeStore(store);
      sendJson(res, 200, { message: "Training program updated.", training: formatTrainingForCompany(tr, store) });
      return true;
    }

    const val = validation.validateTrainingPayload(
      { ...body, institutionId: tr.institutionId, institutionIds: [tr.institutionId] },
      { deliveryModes: catalog.DELIVERY_MODES, skipInstitutionCheck: true }
    );
    if (!val.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted training fields.", errors: val.errors });
      return true;
    }
    const s = val.sanitized;

    const activeRegCount = store.trainingRegistrations.filter(
      (r) => r.trainingId === tr.id && r.status !== "Cancelled"
    ).length;
    if (s.capacity !== null && s.capacity < activeRegCount) {
      sendJson(res, 400, {
        error: `Capacity (${s.capacity}) cannot be lower than current active registrations (${activeRegCount}).`,
        errors: { capacity: `Already ${activeRegCount} active registrations.` }
      });
      return true;
    }

    const materialChanged =
      JSON.stringify(s.audience) !== JSON.stringify(tr.audience || []) ||
      JSON.stringify(s.eligibility) !== JSON.stringify(tr.eligibility || {}) ||
      Boolean(s.isPaid) !== Boolean(tr.isPaid) ||
      Number(s.price) !== Number(tr.price || 0) ||
      s.currency !== (tr.currency || "INR") ||
      (s.registrationDeadline || null) !== (tr.registrationDeadline || null) ||
      s.deliveryMode !== tr.deliveryMode;

    const wasApproved = tr.institutionApprovalStatus === "Approved";
    if (wasApproved && materialChanged) {
      tr.institutionApprovalStatus = "Pending";
      tr.reviewReason = null;
      notifyInstitutionStaff(store, tr.institutionId, {
        type: "training_review",
        title: `Training re-review required: ${s.title}`,
        message: `Material training details changed by ${company.name}.`,
        targetView: "trainings",
        targetId: tr.id
      });
    } else if (body.submitForReview && ["Draft", "Returned"].includes(tr.institutionApprovalStatus)) {
      tr.institutionApprovalStatus = "Pending";
      tr.reviewReason = null;
    }

    Object.assign(tr, {
      title: s.title,
      programType: s.programType,
      description: s.description,
      topics: s.topics,
      audience: s.audience,
      eligibility: s.eligibility,
      deliveryMode: s.deliveryMode,
      location: s.location,
      duration: s.duration,
      scheduleText: s.scheduleText,
      startDate: s.startDate,
      endDate: s.endDate,
      registrationDeadline: s.registrationDeadline,
      capacity: s.capacity,
      isPaid: s.isPaid,
      price: s.price,
      currency: s.currency,
      feeIncludes: s.feeIncludes,
      paymentTerms: s.paymentTerms,
      cancellationTerms: s.cancellationTerms,
      updatedAt: now
    });
    storeLib.writeStore(store);

    sendJson(res, 200, {
      message:
        wasApproved && materialChanged
          ? "Material changes detected; training program returned to Pending institutional review."
          : "Training program updated.",
      training: formatTrainingForCompany(tr, store)
    });
    return true;
  }

  const trRegsMatch = pathname.match(/^\/api\/company\/trainings\/([^/]+)\/registrations$/);
  if (req.method === "GET" && trRegsMatch) {
    const trId = decodeURIComponent(trRegsMatch[1]);
    const tr = store.trainings.find((t) => t.id === trId && t.companyId === user.companyId);
    if (!tr) {
      sendJson(res, 404, { error: "Training program not found." });
      return true;
    }
    const regs = store.trainingRegistrations
      .filter((r) => r.trainingId === tr.id)
      .map((r) => {
        const uid = r.userId || r.studentId;
        const u = store.users.find((x) => x.id === uid) || {};
        const inst = store.institutes.find((i) => i.id === r.institutionId) || {};
        return {
          id: r.id,
          trainingId: r.trainingId,
          userId: uid,
          userRole: r.userRole || u.role || "student",
          participantName: u.fullName || "",
          participantEmail: u.email || "",
          department: u.department || "",
          institutionName: inst.name || "",
          status: r.status,
          completionSummary: r.completionSummary || "",
          completedAt: r.completedAt || null,
          registeredAt: r.registeredAt
        };
      });
    sendJson(res, 200, { training: formatTrainingForCompany(tr, store), registrations: regs });
    return true;
  }

  const trRegUpdateMatch = pathname.match(/^\/api\/company\/trainings\/([^/]+)\/registrations\/([^/]+)$/);
  if (req.method === "PUT" && trRegUpdateMatch) {
    const trId = decodeURIComponent(trRegUpdateMatch[1]);
    const regId = decodeURIComponent(trRegUpdateMatch[2]);
    const tr = store.trainings.find((t) => t.id === trId && t.companyId === user.companyId);
    if (!tr) {
      sendJson(res, 404, { error: "Training program not found." });
      return true;
    }
    const reg = store.trainingRegistrations.find((r) => r.id === regId && r.trainingId === tr.id);
    if (!reg) {
      sendJson(res, 404, { error: "Training registration not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const nextStatus = validation.normalizeText(body.status);
    if (!["Registered", "Pending Fee Confirmation", "Completed", "Cancelled"].includes(nextStatus)) {
      sendJson(res, 400, { error: "Select a valid registration status." });
      return true;
    }
    const now = new Date().toISOString();
    reg.status = nextStatus;
    if (body.completionSummary !== undefined) {
      reg.completionSummary = validation.normalizeText(body.completionSummary);
    }
    if (nextStatus === "Completed") {
      reg.completedAt = reg.completedAt || now;
    }
    reg.updatedAt = now;
    createNotification(store, reg.userId || reg.studentId, {
      type: "training",
      title: `Training registration ${nextStatus}: ${tr.title}`,
      message: reg.completionSummary || `Updated by ${company.name}.`,
      targetModule: reg.userRole === "faculty" ? "faculty" : "student",
      targetView: "training",
      targetId: tr.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Registration marked ${nextStatus}.` });
    return true;
  }

  // 8. Institution Event Requests
  if (req.method === "GET" && pathname === "/api/company/events") {
    const events = store.events
      .filter((e) => e.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((e) => formatEventForCompany(e, store));
    sendJson(res, 200, { eventRequests: events });
    return true;
  }

  const evRespMatch = pathname.match(/^\/api\/company\/events\/([^/]+)\/respond$/);
  if (req.method === "POST" && evRespMatch) {
    const evId = decodeURIComponent(evRespMatch[1]);
    const ev = store.events.find((e) => e.id === evId && e.companyId === user.companyId);
    if (!ev) {
      sendJson(res, 404, { error: "Event request not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const decision = validation.normalizeText(body.decision);
    const note = validation.normalizeText(body.note);
    if (!["Accepted", "Rejected", "Clarification Requested"].includes(decision)) {
      sendJson(res, 400, { error: "Select Accepted, Rejected, or Clarification Requested." });
      return true;
    }
    if (decision !== "Accepted" && note.length < 5) {
      sendJson(res, 400, {
        error: "Provide an explanation (at least 5 characters) when rejecting or requesting clarification.",
        errors: { note: "Provide at least 5 characters." }
      });
      return true;
    }
    const now = new Date().toISOString();
    ev.requestStatus = decision;
    ev.institutionApprovalStatus = decision === "Accepted" ? "Approved" : decision;
    ev.companyResponseNote = note || null;
    ev.respondedByUserId = user.id;
    ev.respondedByName = user.recruiterName || company.name;
    ev.respondedAt = now;
    ev.updatedAt = now;
    ev.statusHistory = Array.isArray(ev.statusHistory) ? ev.statusHistory : [];
    ev.statusHistory.push({
      status: decision,
      note: note || `Responded by ${user.recruiterName || company.name}.`,
      actorUserId: user.id,
      actorRole: "company",
      actorName: user.recruiterName || company.name,
      createdAt: now
    });

    if (ev.requestedByUserId) {
      createNotification(store, ev.requestedByUserId, {
        type: "event_request",
        title: `Event request ${decision}: ${ev.title}`,
        message: note || `Responded by ${company.name}.`,
        targetModule: "institute",
        targetView: "events",
        targetId: ev.id
      });
    } else {
      notifyInstitutionStaff(store, ev.institutionId, {
        type: "event_request",
        title: `Event request ${decision}: ${ev.title}`,
        message: note || `Responded by ${company.name}.`,
        targetView: "events",
        targetId: ev.id
      });
    }
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Event request marked ${decision}.`, event: formatEventForCompany(ev, store) });
    return true;
  }

  const evRepMatch = pathname.match(/^\/api\/company\/events\/([^/]+)\/representative$/);
  if (req.method === "PUT" && evRepMatch) {
    const evId = decodeURIComponent(evRepMatch[1]);
    const ev = store.events.find((e) => e.id === evId && e.companyId === user.companyId && e.requestStatus === "Accepted");
    if (!ev) {
      sendJson(res, 400, { error: "Accepted event request not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const val = validation.validateEventRepresentativePayload(body);
    if (!val.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted representative fields.", errors: val.errors });
      return true;
    }
    const wasUpdate = Boolean(ev.representativeInfo);
    const now = new Date().toISOString();
    ev.representativeInfo = {
      ...val.sanitized,
      updatedByUserId: user.id,
      updatedAt: now
    };
    ev.updatedAt = now;
    ev.statusHistory = Array.isArray(ev.statusHistory) ? ev.statusHistory : [];
    ev.statusHistory.push({
      status: ev.requestStatus,
      note: `${wasUpdate ? "Updated" : "Assigned"} company representative: ${val.sanitized.name} (${val.sanitized.title}).`,
      actorUserId: user.id,
      actorRole: "company",
      actorName: user.recruiterName || company.name,
      createdAt: now
    });

    const recipientIds = ev.requestedByUserId ? [ev.requestedByUserId] : [];
    if (recipientIds.length > 0) {
      createNotification(store, ev.requestedByUserId, {
        type: "event_representative",
        title: `${wasUpdate ? "Event representative updated" : "Event representative assigned"}: ${ev.title}`,
        message: `${val.sanitized.name} (${val.sanitized.title})`,
        targetModule: "institute",
        targetView: "events",
        targetId: ev.id
      });
    } else {
      notifyInstitutionStaff(store, ev.institutionId, {
        type: "event_representative",
        title: `${wasUpdate ? "Event representative updated" : "Event representative assigned"}: ${ev.title}`,
        message: `${val.sanitized.name} (${val.sanitized.title})`,
        targetView: "events",
        targetId: ev.id
      });
    }
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Event representative details saved.", event: formatEventForCompany(ev, store) });
    return true;
  }

  // 9. Faculty Collaborations (GET + Clarification reply for company-initiated)
  if (req.method === "GET" && pathname === "/api/company/collaborations") {
    const collaborations = store.facultyCollaborations
      .filter((c) => c.companyId === user.companyId)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
      .map((c) => formatCollaborationForCompany(c, store));

    const verifiedFaculty = store.users
      .filter((u) => u.role === "faculty" && u.verificationStatus === "Verified" && u.isActive !== false)
      .map((u) => {
        const fProf = store.facultyProfiles.find((p) => p.userId === u.id) || {};
        const inst = store.institutes.find((i) => i.id === u.institutionId);
        return {
          id: u.id,
          fullName: u.fullName,
          institutionId: u.institutionId,
          institutionName: inst ? inst.name : u.institutionName || "",
          department: u.department || fProf.department || "",
          designation: u.designation || fProf.designation || "",
          expertise: fProf.expertise || ""
        };
      });

    sendJson(res, 200, { collaborations, verifiedFaculty });
    return true;
  }

  // Handle Company collaboration responses (both Faculty->Company decisions and Company->Faculty clarification replies)
  const compColRespMatch = pathname.match(/^\/api\/company\/collaborations\/([^/]+)\/respond$/);
  if (req.method === "POST" && compColRespMatch) {
    const collabId = decodeURIComponent(compColRespMatch[1]);
    const body = await readJsonBody(req);
    let decision = validation.normalizeText(body.decision);
    if (decision === "Changes Requested") decision = "Clarification Requested";
    const note = validation.normalizeText(body.note);

    const collab = store.facultyCollaborations.find((c) => c.id === collabId && c.companyId === user.companyId);
    if (!collab) {
      sendJson(res, 404, { error: "Collaboration request not found." });
      return true;
    }

    const now = new Date().toISOString();
    collab.statusHistory = Array.isArray(collab.statusHistory) ? collab.statusHistory : [];

    if (collab.initiatedByRole === "company") {
      if (decision !== "Clarification Provided") {
        sendJson(res, 403, { error: "Only the recipient faculty member can accept or reject a company-initiated request." });
        return true;
      }
      if (note.length < 5) {
        sendJson(res, 400, { error: "Provide clarification details (at least 5 characters)." });
        return true;
      }
      collab.status = "Pending";
      collab.updatedAt = now;
      collab.statusHistory.push({
        status: "Pending",
        note: `Clarification provided by ${user.recruiterName || company.name}: ${note}`,
        actorRole: "company",
        createdAt: now
      });
      createNotification(store, collab.facultyUserId, {
        type: "collaboration",
        title: `Clarification provided: ${collab.title}`,
        message: note,
        targetModule: "faculty",
        targetView: "collaborations",
        targetId: collab.id
      });
      storeLib.writeStore(store);
      sendJson(res, 200, { message: "Clarification sent to faculty.", collaboration: formatCollaborationForCompany(collab, store) });
      return true;
    }

    if (!["Accepted", "Rejected", "Clarification Requested"].includes(decision)) {
      sendJson(res, 400, { error: "Select Accepted, Rejected, or Clarification Requested." });
      return true;
    }
    if (decision !== "Accepted" && note.length < 5) {
      sendJson(res, 400, { error: "Provide an explanation (at least 5 characters) when rejecting or requesting clarification." });
      return true;
    }
    collab.status = decision;
    collab.updatedAt = now;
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
      targetModule: "faculty",
      targetView: "collaborations",
      targetId: collab.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Collaboration updated to ${decision}.`, collaboration: formatCollaborationForCompany(collab, store) });
    return true;
  }

  // 10. Faculty Engagements List
  if (req.method === "GET" && pathname === "/api/company/faculty-engagements") {
    const engagements = store.facultyEngagements
      .filter((e) => e.companyId === user.companyId)
      .map((e) => {
        const fac = store.users.find((u) => u.id === e.facultyUserId) || {};
        const inst = store.institutes.find((i) => i.id === e.institutionId) || {};
        const fb = store.facultyFeedback.filter((f) => f.targetType === "engagement" && f.targetId === e.id);
        return {
          ...e,
          facultyName: fac.fullName || "",
          institutionName: inst.name || "",
          feedback: fb
        };
      });
    sendJson(res, 200, { engagements });
    return true;
  }

  // 11. Reports
  if (req.method === "GET" && pathname === "/api/company/reports") {
    sendJson(res, 200, buildCompanyReports(store, user.companyId, urlObj.searchParams));
    return true;
  }

  return false;
}

module.exports = {
  handleCompanyAndInstituteApi
};
