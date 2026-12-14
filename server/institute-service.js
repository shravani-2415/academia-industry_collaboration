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
    targetModule: payload.targetModule || "institute",
    targetView: payload.targetView || "overview",
    targetId: payload.targetId || null,
    isRead: false,
    createdAt: new Date().toISOString()
  };
  store.notifications.push(note);
  return note;
}

function notifyCompanyUsers(store, companyId, payload) {
  store.users
    .filter((u) => u.role === "company" && u.companyId === companyId && u.isActive !== false)
    .forEach((u) => createNotification(store, u.id, { ...payload, targetModule: "company" }));
}

function notifyInstitutionStaff(store, institutionId, payload) {
  store.users
    .filter(
      (u) =>
        u.role === "institution" &&
        u.institutionId === institutionId &&
        u.verificationStatus === "Verified" &&
        u.isActive !== false
    )
    .forEach((s) => createNotification(store, s.id, { ...payload, targetModule: "institute" }));
}

function normalizeRoutingScope(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      campusWide: true,
      departments: [],
      programs: [],
      studyYears: [],
      facultyGroups: []
    };
  }
  const departments = validation.parseTagList(raw.departments, 30);
  const programs = validation.parseTagList(raw.programs, 20);
  const studyYears = validation.parseTagList(raw.studyYears, 15);
  const facultyGroups = validation.parseTagList(raw.facultyGroups, 20);
  const hasFilters =
    departments.length > 0 || programs.length > 0 || studyYears.length > 0 || facultyGroups.length > 0;
  const campusWide = raw.campusWide !== undefined ? Boolean(raw.campusWide) && !hasFilters : !hasFilters;
  return {
    campusWide,
    departments,
    programs,
    studyYears,
    facultyGroups
  };
}

function formatOpportunityForInstitute(opp, store) {
  const comp = store.companies.find((c) => c.id === opp.companyId);
  const studentAppCount = store.applications.filter((a) => a.opportunityId === opp.id).length;
  const facultyAppCount = store.facultyApplications.filter((a) => a.opportunityId === opp.id).length;
  const deadlinePassed = isDeadlinePassed(opp.deadline);
  const effectiveStatus =
    opp.status === "Active" && deadlinePassed ? "Expired" : opp.status || "Draft";

  return {
    ...opp,
    companyName: comp ? comp.name : opp.companyName || "",
    requiredSkills: Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [],
    preferredSkills: Array.isArray(opp.preferredSkills) ? opp.preferredSkills : [],
    requiredDocuments: Array.isArray(opp.requiredDocuments) ? opp.requiredDocuments : [],
    audience: Array.isArray(opp.audience) ? opp.audience : ["student"],
    eligibility: opp.eligibility && typeof opp.eligibility === "object" ? opp.eligibility : {},
    routingScope: normalizeRoutingScope(opp.routingScope),
    statusHistory: Array.isArray(opp.statusHistory) ? opp.statusHistory : [],
    assignedReviewerUserId: opp.assignedReviewerUserId || null,
    assignedReviewerName: opp.assignedReviewerName || null,
    studentApplicationCount: studentAppCount,
    facultyApplicationCount: facultyAppCount,
    applicationCount: studentAppCount + facultyAppCount,
    deadlinePassed,
    effectiveStatus
  };
}

function formatTrainingForInstitute(tr, store) {
  const comp = store.companies.find((c) => c.id === tr.companyId);
  const activeRegs = store.trainingRegistrations.filter(
    (r) => r.trainingId === tr.id && r.status !== "Cancelled"
  );
  const completedCount = activeRegs.filter((r) => r.status === "Completed").length;
  const capacity = tr.capacity !== null && tr.capacity !== undefined ? Number(tr.capacity) : null;
  const seatsRemaining = capacity !== null ? Math.max(0, capacity - activeRegs.length) : null;
  const isPaid = Boolean(tr.isPaid) && Number(tr.price) > 0;
  const currency = tr.currency || "INR";
  const priceDisplay = isPaid ? `${currency} ${Number(tr.price).toFixed(2)}` : "Free";
  const deadlinePassed = isDeadlinePassed(tr.registrationDeadline);

  return {
    ...tr,
    companyName: comp ? comp.name : tr.companyName || "",
    topics: Array.isArray(tr.topics) ? tr.topics : [],
    audience: Array.isArray(tr.audience) ? tr.audience : ["student"],
    eligibility: tr.eligibility && typeof tr.eligibility === "object" ? tr.eligibility : {},
    routingScope: normalizeRoutingScope(tr.routingScope),
    statusHistory: Array.isArray(tr.statusHistory) ? tr.statusHistory : [],
    assignedReviewerUserId: tr.assignedReviewerUserId || null,
    assignedReviewerName: tr.assignedReviewerName || null,
    isPaid,
    price: Number(tr.price || 0),
    currency,
    priceDisplay,
    capacity,
    registeredCount: activeRegs.length,
    completedCount,
    seatsRemaining,
    deadlinePassed
  };
}

function buildInstituteApplications(store, instId) {
  return store.applications
    .filter((a) => a.institutionId === instId)
    .map((a) => {
      const stu = store.users.find((u) => u.id === a.studentId) || {};
      const opp = store.opportunities.find((o) => o.id === a.opportunityId) || {};
      const comp = store.companies.find((c) => c.id === (a.companyId || opp.companyId)) || {};
      const intern = store.internships.find((i) => i.applicationId === a.id) || null;
      const lastUpdatedMs = Date.parse(a.updatedAt || a.submittedAt || "");
      const daysSinceUpdate = Number.isNaN(lastUpdatedMs)
        ? 0
        : Math.max(0, Math.floor((Date.now() - lastUpdatedMs) / (24 * 60 * 60 * 1000)));
      const isStale = ["Applied", "Under Review"].includes(a.status) && daysSinceUpdate >= 7;

      return {
        id: a.id,
        opportunityId: a.opportunityId,
        opportunityTitle: opp.title || "Opportunity",
        opportunityType: opp.type || "",
        companyId: a.companyId || opp.companyId || "",
        companyName: comp.name || opp.companyName || "",
        studentId: a.studentId,
        studentName: stu.fullName || "Student",
        studentEmail: stu.email || "",
        enrollmentNumber: stu.enrollmentNumber || "",
        department: stu.department || "",
        program: stu.program || "",
        studyYear: stu.studyYear || "",
        status: a.status,
        interviewStage: a.interviewStage || "",
        interviewDate: a.interviewDate || null,
        interviewNotes: a.interviewNotes || "",
        statusHistory: Array.isArray(a.statusHistory) ? a.statusHistory : [],
        followUpLogs: Array.isArray(a.instituteFollowUps) ? a.instituteFollowUps : [],
        linkedInternship: intern
          ? {
              id: intern.id,
              progressStatus: intern.progressStatus,
              startDate: intern.startDate || null,
              endDate: intern.endDate || null,
              completedAt: intern.completedAt || null
            }
          : null,
        daysSinceUpdate,
        isStale,
        submittedAt: a.submittedAt,
        updatedAt: a.updatedAt
      };
    })
    .sort((a, b) => Date.parse(b.updatedAt || b.submittedAt || 0) - Date.parse(a.updatedAt || a.submittedAt || 0));
}

function buildInstituteInternships(store, instId) {
  return store.internships
    .filter((i) => i.institutionId === instId)
    .map((i) => {
      const stu = store.users.find((u) => u.id === i.studentId) || {};
      const comp = store.companies.find((c) => c.id === i.companyId) || {};
      const opp = store.opportunities.find((o) => o.id === i.opportunityId) || {};
      const app = store.applications.find((a) => a.id === i.applicationId) || null;
      return {
        ...i,
        studentName: stu.fullName || "Student",
        studentEmail: stu.email || "",
        enrollmentNumber: stu.enrollmentNumber || "",
        department: stu.department || "",
        program: stu.program || "",
        studyYear: stu.studyYear || "",
        companyName: comp.name || i.companyName || "",
        opportunityTitle: opp.title || i.title || "Internship",
        applicationStatus: app ? app.status : null,
        feedback: Array.isArray(i.feedback) ? i.feedback : [],
        milestones: Array.isArray(i.milestones) ? i.milestones : []
      };
    })
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0));
}

function buildFacultyActivities(store, instId) {
  const facultyApplications = store.facultyApplications
    .filter((a) => a.institutionId === instId)
    .map((a) => {
      const fac = store.users.find((u) => u.id === a.facultyUserId) || {};
      const opp = store.opportunities.find((o) => o.id === a.opportunityId) || {};
      const comp = store.companies.find((c) => c.id === (a.companyId || opp.companyId)) || {};
      return {
        ...a,
        facultyName: fac.fullName || "Faculty",
        department: fac.department || "",
        designation: fac.designation || "",
        opportunityTitle: opp.title || a.opportunityTitle || "Opportunity",
        opportunityType: opp.type || a.opportunityType || "",
        companyName: comp.name || opp.companyName || ""
      };
    });

  const facultyTrainings = store.trainingRegistrations
    .filter((r) => r.institutionId === instId && r.userRole === "faculty")
    .map((r) => {
      const uid = r.userId || r.studentId;
      const fac = store.users.find((u) => u.id === uid) || {};
      const tr = store.trainings.find((t) => t.id === r.trainingId) || {};
      return {
        ...r,
        facultyName: fac.fullName || "Faculty",
        department: fac.department || "",
        designation: fac.designation || "",
        trainingTitle: tr.title || "Training / FDP",
        programType: tr.programType || "FDP / Training",
        companyName: tr.companyName || "",
        startDate: tr.startDate || null,
        endDate: tr.endDate || null
      };
    });

  const facultyCollaborations = store.facultyCollaborations
    .filter((c) => c.institutionId === instId)
    .map((c) => {
      const fac = store.users.find((u) => u.id === c.facultyUserId) || {};
      const comp = store.companies.find((x) => x.id === c.companyId) || {};
      return {
        ...c,
        facultyName: c.facultyName || fac.fullName || "Faculty",
        department: fac.department || "",
        designation: fac.designation || "",
        companyName: c.companyName || comp.name || "",
        statusHistory: Array.isArray(c.statusHistory) ? c.statusHistory : []
      };
    });

  const facultyEngagements = store.facultyEngagements
    .filter((e) => e.institutionId === instId)
    .map((e) => {
      const fac = store.users.find((u) => u.id === e.facultyUserId) || {};
      const comp = store.companies.find((x) => x.id === e.companyId) || {};
      const feedback = store.facultyFeedback.filter(
        (f) => f.targetType === "engagement" && f.targetId === e.id
      );
      return {
        ...e,
        facultyName: fac.fullName || "Faculty",
        department: fac.department || "",
        designation: fac.designation || "",
        companyName: e.companyName || comp.name || "",
        feedback
      };
    });

  return {
    institutionId: instId,
    facultyApplications,
    facultyTrainings,
    facultyCollaborations,
    facultyEngagements
  };
}

function formatEventForInstitute(ev, store) {
  const comp = store.companies.find((c) => c.id === ev.companyId) || {};
  const regCount = store.eventRegistrations.filter(
    (r) => (r.eventRequestId === ev.id || r.eventId === ev.id) && r.status !== "Cancelled"
  ).length;
  return {
    ...ev,
    companyName: comp.name || ev.companyName || "",
    audience: Array.isArray(ev.audience) ? ev.audience : ["student"],
    representativeInfo: ev.representativeInfo || null,
    statusHistory: Array.isArray(ev.statusHistory) ? ev.statusHistory : [],
    registeredCount: regCount
  };
}

function getUpcomingDeadlinesForInstitute(store, instId) {
  const nowMs = Date.now();
  const horizonMs = nowMs + 14 * 24 * 60 * 60 * 1000;
  const list = [];

  store.opportunities
    .filter(
      (o) =>
        o.institutionId === instId &&
        o.institutionApprovalStatus === "Approved" &&
        o.status === "Active" &&
        o.isActive !== false &&
        o.deadline
    )
    .forEach((o) => {
      const ms = parseDeadlineEndMs(o.deadline);
      if (ms !== null && ms >= nowMs && ms <= horizonMs) {
        list.push({
          id: o.id,
          kind: "Opportunity Deadline",
          title: o.title,
          subtitle: o.companyName,
          date: o.deadline,
          targetView: "opportunities"
        });
      }
    });

  store.trainings
    .filter(
      (t) =>
        t.institutionId === instId &&
        t.institutionApprovalStatus === "Approved" &&
        ["Upcoming", "Ongoing"].includes(t.programStatus || "Upcoming") &&
        t.isActive !== false
    )
    .forEach((t) => {
      const d = t.registrationDeadline || t.startDate;
      const ms = parseDeadlineEndMs(d);
      if (ms !== null && ms >= nowMs && ms <= horizonMs) {
        list.push({
          id: t.id,
          kind: t.registrationDeadline ? "Training Registration Deadline" : "Training Start Date",
          title: t.title,
          subtitle: t.companyName,
          date: d,
          targetView: "opportunities"
        });
      }
    });

  store.events
    .filter((e) => e.institutionId === instId && e.requestStatus === "Accepted" && e.isActive !== false)
    .forEach((e) => {
      const ms = parseDeadlineEndMs(e.eventDate);
      if (ms !== null && ms >= nowMs && ms <= horizonMs) {
        list.push({
          id: e.id,
          kind: "Scheduled Event",
          title: e.title,
          subtitle: e.companyName || e.eventType,
          date: e.eventDate,
          targetView: "events"
        });
      }
    });

  list.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return list;
}

function buildInstituteReports(store, instId, query) {
  const period = (query.get("period") || "all").toLowerCase();
  const fromDate = query.get("fromDate") || "";
  const toDate = query.get("toDate") || "";
  const companyId = query.get("companyId") || "";
  const dept = (query.get("department") || "").trim().toLowerCase();
  const oppType = (query.get("type") || "").trim().toLowerCase();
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
  } else if (fromDate || toDate) {
    periodLabel = `${fromDate || "Beginning"} to ${toDate || "Today"}`;
  }

  const fromMs = fromDate ? Date.parse(`${fromDate}T00:00:00.000Z`) : null;
  const toMs = toDate ? Date.parse(`${toDate}T23:59:59.999Z`) : null;

  const inPeriod = (iso) => {
    const t = Date.parse(iso || "");
    if (cutoffMs && (Number.isNaN(t) || t < cutoffMs)) return false;
    if (fromMs && !Number.isNaN(fromMs) && (Number.isNaN(t) || t < fromMs)) return false;
    if (toMs && !Number.isNaN(toMs) && (Number.isNaN(t) || t > toMs)) return false;
    return true;
  };

  const opps = store.opportunities
    .filter((o) => o.institutionId === instId)
    .map((o) => formatOpportunityForInstitute(o, store))
    .filter((o) => inPeriod(o.createdAt || o.updatedAt))
    .filter((o) => !companyId || o.companyId === companyId)
    .filter((o) => !oppType || String(o.type || "").toLowerCase() === oppType)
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

  const oppByApproval = { Draft: 0, Pending: 0, Returned: 0, Approved: 0, Rejected: 0 };
  const oppByLifecycle = { Draft: 0, Active: 0, Paused: 0, Closed: 0, Withdrawn: 0, Expired: 0 };
  const oppByType = {};
  const turnaroundHours = [];
  const skillDemandMap = new Map();

  opps.forEach((o) => {
    if (Object.prototype.hasOwnProperty.call(oppByApproval, o.institutionApprovalStatus)) {
      oppByApproval[o.institutionApprovalStatus] += 1;
    }
    if (Object.prototype.hasOwnProperty.call(oppByLifecycle, o.effectiveStatus)) {
      oppByLifecycle[o.effectiveStatus] += 1;
    }
    const tKey = o.type || "Other";
    oppByType[tKey] = (oppByType[tKey] || 0) + 1;

    const firstReview = (o.statusHistory || []).find((h) => h.actorRole === "institution");
    const reviewTs = firstReview ? Date.parse(firstReview.createdAt) : Date.parse(o.approvedAt || "");
    const createdTs = Date.parse(o.createdAt || "");
    if (!Number.isNaN(reviewTs) && !Number.isNaN(createdTs) && reviewTs >= createdTs) {
      turnaroundHours.push((reviewTs - createdTs) / (1000 * 60 * 60));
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

  let reviewTurnaround;
  if (turnaroundHours.length > 0) {
    const avg = turnaroundHours.reduce((a, b) => a + b, 0) / turnaroundHours.length;
    const sorted = turnaroundHours.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    reviewTurnaround = {
      value: `${avg.toFixed(1)} hrs avg`,
      medianHours: `${med.toFixed(1)} hrs median`,
      reviewedCount: turnaroundHours.length,
      pendingCount: oppByApproval.Pending,
      definition: "Elapsed hours between post submission and first recorded institutional review decision.",
      formula: `sum(review_hours) / ${turnaroundHours.length} reviewed post(s)`,
      period: periodLabel
    };
  } else {
    reviewTurnaround = {
      value: "Not enough data",
      medianHours: "Not enough data",
      reviewedCount: 0,
      pendingCount: oppByApproval.Pending,
      definition: "Elapsed hours between post submission and first recorded institutional review decision.",
      formula: "sum(review_hours) / reviewed_posts_count",
      period: periodLabel
    };
  }

  const allApps = buildInstituteApplications(store, instId)
    .filter((a) => inPeriod(a.submittedAt || a.updatedAt))
    .filter((a) => !companyId || a.companyId === companyId)
    .filter((a) => !dept || String(a.department || "").toLowerCase() === dept)
    .filter((a) => !oppType || String(a.opportunityType || "").toLowerCase() === oppType)
    .filter((a) => !status || String(a.status || "").toLowerCase() === status);

  const appsByStatus = {};
  const appsByCompany = {};
  const appsByDepartment = {};
  const appsByOpportunity = {};
  let shortlistedOrBeyond = 0;
  let selectedCount = 0;
  let rejectedCount = 0;
  let pendingCount = 0;

  allApps.forEach((a) => {
    appsByStatus[a.status] = (appsByStatus[a.status] || 0) + 1;
    const cName = a.companyName || "Unknown Company";
    appsByCompany[cName] = (appsByCompany[cName] || 0) + 1;
    const dName = a.department || "Unspecified";
    appsByDepartment[dName] = (appsByDepartment[dName] || 0) + 1;
    const oName = a.opportunityTitle || "Opportunity";
    appsByOpportunity[oName] = (appsByOpportunity[oName] || 0) + 1;

    if (["Shortlisted", "Interview", "Selected"].includes(a.status)) shortlistedOrBeyond += 1;
    if (a.status === "Selected") selectedCount += 1;
    if (a.status === "Rejected") rejectedCount += 1;
    if (["Applied", "Under Review"].includes(a.status)) pendingCount += 1;
  });

  const selectionRate =
    allApps.length > 0
      ? {
          value: `${((selectedCount / allApps.length) * 100).toFixed(1)}%`,
          definition: "Selected student applications divided by total submitted applications matching active filters.",
          formula: `(${selectedCount} / ${allApps.length}) * 100`,
          period: periodLabel
        }
      : {
          value: "Not enough data",
          definition: "Selected student applications divided by total submitted applications matching active filters.",
          formula: "selected_applications / total_applications * 100",
          period: periodLabel
        };

  const shortlistRate =
    allApps.length > 0
      ? {
          value: `${((shortlistedOrBeyond / allApps.length) * 100).toFixed(1)}%`,
          definition: "Applications reaching Shortlisted, Interview, or Selected divided by total applications.",
          formula: `(${shortlistedOrBeyond} / ${allApps.length}) * 100`,
          period: periodLabel
        }
      : {
          value: "Not enough data",
          definition: "Applications reaching Shortlisted, Interview, or Selected divided by total applications.",
          formula: "shortlisted_or_beyond / total_applications * 100",
          period: periodLabel
        };

  const internships = buildInstituteInternships(store, instId)
    .filter((i) => inPeriod(i.createdAt || i.updatedAt))
    .filter((i) => !companyId || i.companyId === companyId)
    .filter((i) => !dept || String(i.department || "").toLowerCase() === dept);

  const internByStatus = {};
  let internCompleted = 0;
  internships.forEach((i) => {
    internByStatus[i.progressStatus] = (internByStatus[i.progressStatus] || 0) + 1;
    if (i.progressStatus === "Completed") internCompleted += 1;
  });

  const internshipCompletionRate =
    internships.length > 0
      ? {
          value: `${((internCompleted / internships.length) * 100).toFixed(1)}%`,
          definition: "Completed internships divided by total recorded student internships for the institution.",
          formula: `(${internCompleted} / ${internships.length}) * 100`,
          period: periodLabel
        }
      : {
          value: "Not enough data",
          definition: "Completed internships divided by total recorded student internships for the institution.",
          formula: "completed_internships / total_internships * 100",
          period: periodLabel
        };

  const facActs = buildFacultyActivities(store, instId);
  const facApps = facActs.facultyApplications.filter((a) => inPeriod(a.submittedAt || a.updatedAt));
  const facTrainings = facActs.facultyTrainings.filter((t) => inPeriod(t.registeredAt || t.updatedAt));
  const facCollabs = facActs.facultyCollaborations.filter((c) => inPeriod(c.createdAt || c.updatedAt));
  const facEngs = facActs.facultyEngagements.filter((e) => inPeriod(e.createdAt || e.updatedAt));

  const collabByStatus = {};
  facCollabs.forEach((c) => {
    collabByStatus[c.status] = (collabByStatus[c.status] || 0) + 1;
  });
  const engByStatus = {};
  facEngs.forEach((e) => {
    engByStatus[e.progressStatus] = (engByStatus[e.progressStatus] || 0) + 1;
  });

  const events = store.events
    .filter((e) => e.institutionId === instId)
    .filter((e) => inPeriod(e.createdAt || e.eventDate))
    .filter((e) => !companyId || e.companyId === companyId);
  const eventsByStatus = {};
  let completedEvents = 0;
  events.forEach((e) => {
    eventsByStatus[e.requestStatus] = (eventsByStatus[e.requestStatus] || 0) + 1;
    if (e.requestStatus === "Accepted" && isDeadlinePassed(e.eventDate)) {
      completedEvents += 1;
    }
  });

  const skillDemandTrends = Array.from(skillDemandMap.values())
    .sort((a, b) => b.requiredCount + b.preferredCount - (a.requiredCount + a.preferredCount))
    .slice(0, 15);

  return {
    institutionId: instId,
    filtersApplied: { period, periodLabel, fromDate, toDate, companyId, department: dept, type: oppType, status },
    opportunitiesTotal: opps.length,
    opportunitiesByApproval: oppByApproval,
    opportunitiesByLifecycle: oppByLifecycle,
    opportunitiesByType: oppByType,
    reviewTurnaround,
    applicationsTotal: allApps.length,
    applicationsByStatus: appsByStatus,
    applicationsByCompany: appsByCompany,
    applicationsByDepartment: appsByDepartment,
    applicationsByOpportunity: appsByOpportunity,
    outcomeSummary: {
      shortlistedOrBeyond,
      selected: selectedCount,
      rejected: rejectedCount,
      pending: pendingCount
    },
    selectionRate,
    shortlistRate,
    internshipsTotal: internships.length,
    internshipsByStatus: Object.entries(internByStatus).map(([progress_status, cnt]) => ({
      progress_status,
      cnt
    })),
    internshipCompletionRate,
    facultySummary: {
      applicationsTotal: facApps.length,
      trainingsTotal: facTrainings.length,
      collaborationsTotal: facCollabs.length,
      engagementsTotal: facEngs.length,
      collaborationsByStatus: collabByStatus,
      engagementsByStatus: engByStatus
    },
    collaborationsByStatus: Object.entries(collabByStatus).map(([statusKey, cnt]) => ({
      status: statusKey,
      cnt
    })),
    eventsTotal: events.length,
    eventsByStatus,
    completedEventsCount: completedEvents,
    skillDemandTrends
  };
}

function streamProtectedStudentFile(res, studentId, storedName, originalName, mimeType, asDownload) {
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

function formatInstitutionProfile(institute, user, store) {
  const history = store.verificationHistory
    .filter((h) => h.targetType === "institute" && h.targetId === institute.id)
    .slice()
    .reverse();

  const staffMembers = store.users
    .filter((u) => u.role === "institution" && u.institutionId === institute.id && u.isActive !== false)
    .map((u) => ({
      id: u.id,
      fullName: u.fullName || u.email,
      email: u.email,
      officeDetails: u.officeDetails || "",
      staffDesignation: u.staffDesignation || "",
      phone: u.phone || "",
      verificationStatus: u.verificationStatus
    }));

  return {
    institute: {
      id: institute.id,
      name: institute.name,
      officialEmail: institute.officialEmail,
      officeContact: institute.officeContact || user.officeDetails || "",
      website: institute.website || "",
      city: institute.city || "",
      rollNumberRule: institute.rollNumberRule || null,
      verificationStatus: institute.verificationStatus,
      isActive: institute.isActive === true,
      createdAt: institute.createdAt || null,
      updatedAt: institute.updatedAt || null
    },
    staff: {
      userId: user.id,
      email: user.email,
      fullName: user.fullName || "",
      officeDetails: user.officeDetails || institute.officeContact || "",
      staffDesignation: user.staffDesignation || "",
      phone: user.phone || "",
      verificationStatus: user.verificationStatus
    },
    staffMembers,
    verificationHistory: history,
    integrationStatus: {
      rosterConnected: store.rosterRecords.some((r) => r.institutionId === institute.id),
      emailDomainVerificationConnected: false,
      note: "Automated institutional email domain verification and SIS/HRMS directory sync are not connected. Affiliation is verified by the Platform Admin and manual institution review."
    },
    accessDisclosure: {
      permittedUpdates: [
        "Office or department name, coordinator name, designation, contact phone, website, and city",
        "Decision history and audit trail are preserved across all reviews"
      ],
      restrictedControls: [
        "Institution name, official email, and Platform Admin verification status cannot be self-modified",
        "Student and faculty records are strictly isolated to your institution"
      ]
    }
  };
}

async function handleInstituteApi(req, res, pathname, urlObj, user, store, readJsonBody) {
  if (!pathname.startsWith("/api/institute/")) {
    return false;
  }

  // Note: /api/institute/verification-queue, /verify, /verify-bulk are handled in server.js
  if (
    pathname === "/api/institute/verification-queue" ||
    pathname === "/api/institute/verify" ||
    pathname === "/api/institute/verify-bulk"
  ) {
    return false;
  }

  if (!user) {
    sendJson(res, 401, { error: "Authentication required." });
    return true;
  }
  if (user.role !== "institution") {
    sendJson(res, 403, { error: "Institution staff authorization required." });
    return true;
  }

  const institute = store.institutes.find((i) => i.id === user.institutionId);
  if (!institute) {
    sendJson(res, 404, { error: "Institution record not found." });
    return true;
  }

  const isVerified =
    user.verificationStatus === "Verified" &&
    institute.isActive === true &&
    institute.verificationStatus === "Verified";
  const instId = institute.id;

  // Profile & Notifications are accessible while pending so staff can view status & notices
  if (req.method === "GET" && pathname === "/api/institute/profile") {
    sendJson(res, 200, formatInstitutionProfile(institute, user, store));
    return true;
  }

  if (req.method === "GET" && pathname === "/api/institute/notifications") {
    const notifications = store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 80);
    const unreadCount = store.notifications.filter((n) => n.userId === user.id && !n.isRead).length;
    const upcomingDeadlines = isVerified ? getUpcomingDeadlinesForInstitute(store, instId) : [];
    sendJson(res, 200, { notifications, unreadCount, upcomingDeadlines });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/institute/notifications/read-all") {
    store.notifications.forEach((n) => {
      if (n.userId === user.id) n.isRead = true;
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  const notifReadMatch = pathname.match(/^\/api\/institute\/notifications\/([^/]+)\/read$/);
  if (req.method === "POST" && notifReadMatch) {
    const noteId = decodeURIComponent(notifReadMatch[1]);
    const note = store.notifications.find((n) => n.id === noteId && n.userId === user.id);
    if (note) {
      note.isRead = true;
      storeLib.writeStore(store);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  // ---- Verified Institute Staff Required Below ----
  if (!isVerified) {
    sendJson(res, 403, {
      error:
        "Your institution account must be active and verified by the Platform Admin before reviewing posts, monitoring applications, or sending event requests."
    });
    return true;
  }

  // Update Institution Profile (permitted fields only)
  if (req.method === "PUT" && pathname === "/api/institute/profile") {
    const body = await readJsonBody(req);
    const check = validation.validateInstituteProfileUpdate(body);
    if (!check.valid) {
      sendJson(res, 400, {
        error: "Please fix the highlighted institution profile fields.",
        errors: check.errors
      });
      return true;
    }
    const s = check.sanitized;
    const now = new Date().toISOString();

    user.fullName = s.fullName;
    user.officeDetails = s.officeDetails;
    user.staffDesignation = s.staffDesignation;
    user.phone = s.phone;
    user.updatedAt = now;

    institute.officeContact = s.officeContact || s.officeDetails;
    institute.website = s.website || "";
    institute.city = s.city || "";
    institute.updatedAt = now;

    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: "Institution profile updated.",
      ...formatInstitutionProfile(institute, user, store)
    });
    return true;
  }

  // Overview
  if (req.method === "GET" && pathname === "/api/institute/overview") {
    const opportunities = store.opportunities
      .filter((o) => o.institutionId === instId)
      .map((o) => formatOpportunityForInstitute(o, store));
    const trainings = store.trainings
      .filter((t) => t.institutionId === instId)
      .map((t) => formatTrainingForInstitute(t, store));
    const applications = buildInstituteApplications(store, instId);
    const internships = buildInstituteInternships(store, instId);
    const facActs = buildFacultyActivities(store, instId);
    const events = store.events
      .filter((e) => e.institutionId === instId)
      .map((e) => formatEventForInstitute(e, store));

    const pendingOpps = opportunities.filter((o) => o.institutionApprovalStatus === "Pending");
    const pendingTrainings = trainings.filter((t) => t.institutionApprovalStatus === "Pending");
    const returnedOpps = opportunities.filter((o) => o.institutionApprovalStatus === "Returned");
    const returnedTrainings = trainings.filter((t) => t.institutionApprovalStatus === "Returned");
    const activeOpps = opportunities.filter(
      (o) => o.institutionApprovalStatus === "Approved" && o.effectiveStatus === "Active"
    );
    const pausedOpps = opportunities.filter(
      (o) => o.institutionApprovalStatus === "Approved" && o.effectiveStatus === "Paused"
    );
    const expiredOpps = opportunities.filter(
      (o) => o.institutionApprovalStatus === "Approved" && o.effectiveStatus === "Expired"
    );

    const nowMs = Date.now();
    const weekMs = nowMs + 7 * 24 * 60 * 60 * 1000;
    const closingSoon = activeOpps.filter((o) => {
      const dl = parseDeadlineEndMs(o.deadline);
      return dl !== null && dl >= nowMs && dl <= weekMs;
    });

    const staleApps = applications.filter((a) => a.isStale);
    const pendingMemberVerifications = store.users.filter(
      (u) =>
        (u.role === "student" || u.role === "faculty") &&
        u.institutionId === instId &&
        ["Pending verification", "Needs correction"].includes(u.verificationStatus)
    ).length;

    const pendingDocuments = store.studentDocuments.filter(
      (d) => d.institutionId === instId && ["Verification Pending", "Action Required"].includes(d.status)
    ).length;
    const pendingSkills = store.studentSkills.filter(
      (s) => s.institutionId === instId && ["Verification Pending", "Action Required"].includes(s.verificationStatus)
    ).length;

    const upcomingDeadlines = getUpcomingDeadlinesForInstitute(store, instId);
    const recentNotifications = store.notifications
      .filter((n) => n.userId === user.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, 8);
    const unreadNotificationsCount = store.notifications.filter((n) => n.userId === user.id && !n.isRead).length;

    sendJson(res, 200, {
      user: storeLib.sanitizeUser(user),
      institute: {
        id: institute.id,
        name: institute.name,
        officialEmail: institute.officialEmail,
        verificationStatus: institute.verificationStatus
      },
      counts: {
        pendingReviewPosts: pendingOpps.length + pendingTrainings.length,
        returnedPosts: returnedOpps.length + returnedTrainings.length,
        approvedActiveOpportunities: activeOpps.length,
        pausedOpportunities: pausedOpps.length,
        closingSoonOpportunities: closingSoon.length,
        expiredOpportunities: expiredOpps.length,
        applicationsTotal: applications.length,
        applicationsNeedingFollowUp: staleApps.length,
        selectedPlacements: applications.filter((a) => a.status === "Selected").length,
        internshipsTotal: internships.length,
        internshipsInProgress: internships.filter((i) => ["Active", "In Progress", "Milestone Review"].includes(i.progressStatus)).length,
        internshipsCompleted: internships.filter((i) => i.progressStatus === "Completed").length,
        facultyActivitiesTotal:
          facActs.facultyApplications.length +
          facActs.facultyTrainings.length +
          facActs.facultyCollaborations.length +
          facActs.facultyEngagements.length,
        collaborationsPending: facActs.facultyCollaborations.filter((c) =>
          ["Pending", "Clarification Requested"].includes(c.status)
        ).length,
        eventRequestsPending: events.filter((e) => e.requestStatus === "Pending").length,
        eventRequestsClarification: events.filter((e) => e.requestStatus === "Clarification Requested").length,
        eventRequestsAccepted: events.filter((e) => e.requestStatus === "Accepted").length,
        pendingMemberVerifications,
        pendingCredentialReviews: pendingDocuments + pendingSkills
      },
      pendingOpportunities: pendingOpps.slice(0, 6),
      pendingTrainings: pendingTrainings.slice(0, 4),
      returnedPosts: [...returnedOpps, ...returnedTrainings].slice(0, 5),
      closingSoonOpportunities: closingSoon.slice(0, 5),
      staleApplications: staleApps.slice(0, 6),
      recentInternships: internships.slice(0, 5),
      recentFacultyCollaborations: facActs.facultyCollaborations.slice(0, 5),
      eventRequestsAttention: events
        .filter((e) => ["Pending", "Clarification Requested", "Accepted"].includes(e.requestStatus))
        .slice(0, 5),
      upcomingDeadlines,
      recentNotifications,
      unreadNotificationsCount
    });
    return true;
  }

  // Posts Review Queue (Opportunities & Trainings)
  if (req.method === "GET" && pathname === "/api/institute/posts") {
    const opportunities = store.opportunities
      .filter((o) => o.institutionId === instId)
      .map((o) => formatOpportunityForInstitute(o, store))
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0));

    const trainings = store.trainings
      .filter((t) => t.institutionId === instId)
      .map((t) => formatTrainingForInstitute(t, store))
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0));

    const staffMembers = store.users
      .filter((u) => u.role === "institution" && u.institutionId === instId && u.isActive !== false)
      .map((u) => ({ id: u.id, fullName: u.fullName || u.email, email: u.email, staffDesignation: u.staffDesignation || "" }));

    const companies = store.companies
      .filter((c) => c.isActive === true && c.verificationStatus === "Verified")
      .map((c) => ({ id: c.id, name: c.name }));

    sendJson(res, 200, { opportunities, trainings, staffMembers, verifiedCompanies: companies });
    return true;
  }

  // Assign reviewer responsibility on opportunity
  const oppAssignMatch = pathname.match(/^\/api\/institute\/opportunities\/([^/]+)\/assign$/);
  if (req.method === "POST" && oppAssignMatch) {
    const oppId = decodeURIComponent(oppAssignMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId && o.institutionId === instId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity not found for your institution." });
      return true;
    }
    const body = await readJsonBody(req);
    const reviewerId = validation.normalizeText(body.reviewerUserId || user.id);
    const staffUser = store.users.find(
      (u) => u.id === reviewerId && u.role === "institution" && u.institutionId === instId && u.isActive !== false
    );
    if (!staffUser) {
      sendJson(res, 400, { error: "Select an authorized staff member from your institution." });
      return true;
    }
    const now = new Date().toISOString();
    opp.assignedReviewerUserId = staffUser.id;
    opp.assignedReviewerName = staffUser.fullName || staffUser.email;
    opp.updatedAt = now;
    opp.statusHistory = Array.isArray(opp.statusHistory) ? opp.statusHistory : [];
    opp.statusHistory.push({
      approvalStatus: opp.institutionApprovalStatus,
      status: opp.status || "Active",
      note: `Review assigned to ${opp.assignedReviewerName} by ${user.fullName || user.email}.`,
      actorUserId: user.id,
      actorRole: "institution",
      actorName: user.fullName || user.email,
      createdAt: now
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: `Assigned review responsibility to ${opp.assignedReviewerName}.`,
      opportunity: formatOpportunityForInstitute(opp, store)
    });
    return true;
  }

  // Review opportunity (Approve + Route, Return, Reject)
  const oppRevMatch = pathname.match(/^\/api\/institute\/opportunities\/([^/]+)\/review$/);
  if (req.method === "POST" && oppRevMatch) {
    const oppId = decodeURIComponent(oppRevMatch[1]);
    const body = await readJsonBody(req);
    const decision = validation.normalizeText(body.decision);
    const reason = validation.normalizeText(body.reason);
    if (!["Approved", "Returned", "Rejected"].includes(decision)) {
      sendJson(res, 400, { error: "Select Approved, Returned, or Rejected." });
      return true;
    }
    if (decision !== "Approved" && reason.length < 5) {
      sendJson(res, 400, { error: "Provide feedback or rejection reason (at least 5 characters)." });
      return true;
    }
    const opp = store.opportunities.find((o) => o.id === oppId && o.institutionId === instId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity not found for your institution." });
      return true;
    }

    const now = new Date().toISOString();
    if (decision === "Approved") {
      if (Array.isArray(body.audience)) {
        const routed = [...new Set(body.audience.map((a) => String(a).toLowerCase()).filter((a) => a === "student" || a === "faculty"))];
        if (routed.length === 0) {
          sendJson(res, 400, { error: "Select at least one intended audience (Students or Faculty) when approving." });
          return true;
        }
        opp.audience = routed;
      }
      opp.routingScope = normalizeRoutingScope(body.routingScope || opp.routingScope);
      opp.approvedAt = now;
      opp.isActive = true;
      if (!opp.status || ["Draft", "Paused", "Withdrawn"].includes(opp.status)) {
        opp.status = "Active";
      }
    } else if (decision === "Rejected") {
      opp.isActive = false;
    } else if (decision === "Returned") {
      opp.isActive = false;
    }

    opp.institutionApprovalStatus = decision;
    opp.reviewReason = reason || null;
    opp.reviewedByUserId = user.id;
    opp.reviewedByName = user.fullName || user.email;
    if (!opp.assignedReviewerUserId) {
      opp.assignedReviewerUserId = user.id;
      opp.assignedReviewerName = user.fullName || user.email;
    }
    opp.updatedAt = now;
    opp.statusHistory = Array.isArray(opp.statusHistory) ? opp.statusHistory : [];
    const scopeDesc =
      decision === "Approved"
        ? opp.routingScope.campusWide
          ? "Campus-wide"
          : [
              opp.routingScope.departments.length ? `Depts: ${opp.routingScope.departments.join(", ")}` : "",
              opp.routingScope.programs.length ? `Programs: ${opp.routingScope.programs.join(", ")}` : "",
              opp.routingScope.studyYears.length ? `Years: ${opp.routingScope.studyYears.join(", ")}` : "",
              opp.routingScope.facultyGroups.length ? `Faculty: ${opp.routingScope.facultyGroups.join(", ")}` : ""
            ]
              .filter(Boolean)
              .join(" · ")
        : "";
    opp.statusHistory.push({
      approvalStatus: decision,
      status: opp.status || "Active",
      note:
        decision === "Approved"
          ? `${reason || `Approved by ${institute.name}`} (Audience: ${(opp.audience || []).join(", ")}; Scope: ${scopeDesc || "Campus-wide"}).`
          : reason,
      actorUserId: user.id,
      actorRole: "institution",
      actorName: user.fullName || institute.name,
      createdAt: now
    });

    notifyCompanyUsers(store, opp.companyId, {
      type: "opportunity_review",
      title: `Opportunity ${decision}: ${opp.title}`,
      message: reason || `Reviewed by ${institute.name}.`,
      targetView: "opportunities",
      targetId: opp.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: `Opportunity marked ${decision}.`,
      opportunity: formatOpportunityForInstitute(opp, store)
    });
    return true;
  }

  // Pause / Resume / Withdraw an approved opportunity by Institution
  const oppLifeMatch = pathname.match(/^\/api\/institute\/opportunities\/([^/]+)\/lifecycle$/);
  if (req.method === "POST" && oppLifeMatch) {
    const oppId = decodeURIComponent(oppLifeMatch[1]);
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const reason = validation.normalizeText(body.reason);
    if (!["pause", "resume", "withdraw"].includes(action)) {
      sendJson(res, 400, { error: "Select pause, resume, or withdraw." });
      return true;
    }
    if ((action === "pause" || action === "withdraw") && reason.length < 5) {
      sendJson(res, 400, { error: "Provide a recorded reason (at least 5 characters) when pausing or withdrawing." });
      return true;
    }
    const opp = store.opportunities.find((o) => o.id === oppId && o.institutionId === instId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity not found for your institution." });
      return true;
    }
    if (opp.institutionApprovalStatus !== "Approved") {
      sendJson(res, 400, { error: "Only approved opportunities can be paused, resumed, or withdrawn via lifecycle control." });
      return true;
    }

    const now = new Date().toISOString();
    if (action === "pause") {
      opp.status = "Paused";
      opp.isActive = false;
      opp.reviewReason = reason;
    } else if (action === "resume") {
      opp.status = "Active";
      opp.isActive = true;
      if (reason) opp.reviewReason = reason;
    } else if (action === "withdraw") {
      opp.status = "Withdrawn";
      opp.isActive = false;
      opp.reviewReason = reason;
    }
    opp.updatedAt = now;
    opp.statusHistory = Array.isArray(opp.statusHistory) ? opp.statusHistory : [];
    opp.statusHistory.push({
      approvalStatus: opp.institutionApprovalStatus,
      status: opp.status,
      note: reason || `Institution ${action}d this listing.`,
      actorUserId: user.id,
      actorRole: "institution",
      actorName: user.fullName || institute.name,
      createdAt: now
    });

    notifyCompanyUsers(store, opp.companyId, {
      type: "opportunity_review",
      title: `Opportunity ${opp.status} by ${institute.name}: ${opp.title}`,
      message: reason || `Status updated to ${opp.status}.`,
      targetView: "opportunities",
      targetId: opp.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: `Opportunity marked ${opp.status}.`,
      opportunity: formatOpportunityForInstitute(opp, store)
    });
    return true;
  }

  // Review training program
  const trRevMatch = pathname.match(/^\/api\/institute\/trainings\/([^/]+)\/review$/);
  if (req.method === "POST" && trRevMatch) {
    const trId = decodeURIComponent(trRevMatch[1]);
    const body = await readJsonBody(req);
    const decision = validation.normalizeText(body.decision);
    const reason = validation.normalizeText(body.reason);
    if (!["Approved", "Returned", "Rejected"].includes(decision)) {
      sendJson(res, 400, { error: "Select Approved, Returned, or Rejected." });
      return true;
    }
    if (decision !== "Approved" && reason.length < 5) {
      sendJson(res, 400, { error: "Provide a clear reason when returning or rejecting." });
      return true;
    }
    const tr = store.trainings.find((t) => t.id === trId && t.institutionId === instId);
    if (!tr) {
      sendJson(res, 404, { error: "Training program not found." });
      return true;
    }
    const now = new Date().toISOString();
    if (decision === "Approved") {
      if (Array.isArray(body.audience)) {
        const routed = [...new Set(body.audience.map((a) => String(a).toLowerCase()).filter((a) => a === "student" || a === "faculty"))];
        if (routed.length > 0) tr.audience = routed;
      }
      tr.routingScope = normalizeRoutingScope(body.routingScope || tr.routingScope);
      tr.isActive = true;
      if (tr.programStatus === "Cancelled") tr.programStatus = "Upcoming";
    } else {
      tr.isActive = false;
    }
    tr.institutionApprovalStatus = decision;
    tr.reviewReason = reason || null;
    tr.reviewedByUserId = user.id;
    tr.reviewedByName = user.fullName || user.email;
    tr.updatedAt = now;
    tr.statusHistory = Array.isArray(tr.statusHistory) ? tr.statusHistory : [];
    tr.statusHistory.push({
      approvalStatus: decision,
      status: tr.programStatus || "Upcoming",
      note: reason || `Reviewed by ${institute.name}.`,
      actorUserId: user.id,
      actorRole: "institution",
      actorName: user.fullName || institute.name,
      createdAt: now
    });

    notifyCompanyUsers(store, tr.companyId, {
      type: "training_review",
      title: `Training ${decision}: ${tr.title}`,
      message: reason || `Reviewed by ${institute.name}.`,
      targetView: "trainings",
      targetId: tr.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: `Training marked ${decision}.`,
      training: formatTrainingForInstitute(tr, store)
    });
    return true;
  }

  const trLifeMatch = pathname.match(/^\/api\/institute\/trainings\/([^/]+)\/lifecycle$/);
  if (req.method === "POST" && trLifeMatch) {
    const trId = decodeURIComponent(trLifeMatch[1]);
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const reason = validation.normalizeText(body.reason);
    if (!["pause", "resume", "withdraw"].includes(action)) {
      sendJson(res, 400, { error: "Select pause, resume, or withdraw." });
      return true;
    }
    if ((action === "pause" || action === "withdraw") && reason.length < 5) {
      sendJson(res, 400, { error: "Provide a recorded reason (at least 5 characters)." });
      return true;
    }
    const tr = store.trainings.find((t) => t.id === trId && t.institutionId === instId);
    if (!tr) {
      sendJson(res, 404, { error: "Training program not found." });
      return true;
    }
    const now = new Date().toISOString();
    if (action === "pause") {
      tr.isActive = false;
      tr.reviewReason = reason;
    } else if (action === "resume") {
      if (tr.institutionApprovalStatus !== "Approved") {
        sendJson(res, 400, { error: "Only approved trainings can be resumed." });
        return true;
      }
      tr.isActive = true;
      if (tr.programStatus === "Cancelled") tr.programStatus = "Upcoming";
    } else if (action === "withdraw") {
      tr.isActive = false;
      tr.programStatus = "Cancelled";
      tr.reviewReason = reason;
    }
    tr.updatedAt = now;
    tr.statusHistory = Array.isArray(tr.statusHistory) ? tr.statusHistory : [];
    tr.statusHistory.push({
      approvalStatus: tr.institutionApprovalStatus,
      status: tr.programStatus || "Upcoming",
      note: reason || `Institution ${action}d training.`,
      actorUserId: user.id,
      actorRole: "institution",
      actorName: user.fullName || institute.name,
      createdAt: now
    });
    notifyCompanyUsers(store, tr.companyId, {
      type: "training_review",
      title: `Training ${action}d by ${institute.name}: ${tr.title}`,
      message: reason || `Updated by ${institute.name}.`,
      targetView: "trainings",
      targetId: tr.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: `Training updated (${action}).`,
      training: formatTrainingForInstitute(tr, store)
    });
    return true;
  }

  // Student Applications & Placements (Read-only outcomes + follow-up reminders)
  if (req.method === "GET" && pathname === "/api/institute/applications") {
    const applications = buildInstituteApplications(store, instId);
    const byStatus = {};
    const byCompany = {};
    const byDepartment = {};
    const byOpportunity = {};

    applications.forEach((a) => {
      byStatus[a.status] = (byStatus[a.status] || 0) + 1;
      byCompany[a.companyName || "Company"] = (byCompany[a.companyName || "Company"] || 0) + 1;
      byDepartment[a.department || "Unspecified"] = (byDepartment[a.department || "Unspecified"] || 0) + 1;
      byOpportunity[a.opportunityTitle || "Opportunity"] =
        (byOpportunity[a.opportunityTitle || "Opportunity"] || 0) + 1;
    });

    sendJson(res, 200, {
      applications,
      summary: {
        total: applications.length,
        staleCount: applications.filter((a) => a.isStale).length,
        byStatus,
        byCompany,
        byDepartment,
        byOpportunity
      }
    });
    return true;
  }

  const appFollowMatch = pathname.match(/^\/api\/institute\/applications\/([^/]+)\/follow-up$/);
  if (req.method === "POST" && appFollowMatch) {
    const appId = decodeURIComponent(appFollowMatch[1]);
    const app = store.applications.find((a) => a.id === appId && a.institutionId === instId);
    if (!app) {
      sendJson(res, 404, { error: "Application not found for your institution." });
      return true;
    }
    const body = await readJsonBody(req);
    const note = validation.normalizeText(body.note);
    if (note.length < 5) {
      sendJson(res, 400, { error: "Provide a clear follow-up message (at least 5 characters)." });
      return true;
    }
    const stu = store.users.find((u) => u.id === app.studentId) || {};
    const opp = store.opportunities.find((o) => o.id === app.opportunityId) || {};
    const now = new Date().toISOString();

    app.instituteFollowUps = Array.isArray(app.instituteFollowUps) ? app.instituteFollowUps : [];
    app.instituteFollowUps.push({
      id: storeLib.generateId("fup"),
      note,
      actorUserId: user.id,
      actorName: user.fullName || institute.name,
      createdAt: now
    });

    notifyCompanyUsers(store, app.companyId || opp.companyId, {
      type: "application_followup",
      title: `Placement follow-up from ${institute.name}: ${opp.title || "Application"}`,
      message: `Regarding ${stu.fullName || "student"} (current status: ${app.status}): ${note}`,
      targetView: "applications",
      targetId: app.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Follow-up sent to the company recruiter." });
    return true;
  }

  // Internships Monitoring (shared records, read-only)
  if (req.method === "GET" && pathname === "/api/institute/internships") {
    const internships = buildInstituteInternships(store, instId);
    sendJson(res, 200, { internships });
    return true;
  }

  // Faculty Activities Monitoring (shared records, read-only)
  if (req.method === "GET" && pathname === "/api/institute/faculty-activities") {
    sendJson(res, 200, buildFacultyActivities(store, instId));
    return true;
  }

  // Events & Collaborations
  if (req.method === "GET" && pathname === "/api/institute/events-collaborations") {
    const events = store.events
      .filter((e) => e.institutionId === instId)
      .map((e) => formatEventForInstitute(e, store))
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0));

    const collaborations = buildFacultyActivities(store, instId).facultyCollaborations;
    const verifiedCompanies = store.companies
      .filter((c) => c.isActive === true && c.verificationStatus === "Verified")
      .map((c) => ({ id: c.id, name: c.name, industry: c.industry || "", location: c.location || "" }));

    sendJson(res, 200, { events, collaborations, verifiedCompanies });
    return true;
  }

  if (req.method === "GET" && pathname === "/api/institute/collaborations") {
    const collaborations = buildFacultyActivities(store, instId).facultyCollaborations;
    sendJson(res, 200, { collaborations });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/institute/events") {
    const body = await readJsonBody(req);
    const val = validation.validateEventRequestPayload(body, {
      eventTypes: catalog.EVENT_TYPES,
      deliveryModes: catalog.DELIVERY_MODES
    });
    const errors = { ...val.errors };
    const comp = val.sanitized.companyId
      ? store.companies.find(
          (c) => c.id === val.sanitized.companyId && c.isActive === true && c.verificationStatus === "Verified"
        )
      : null;
    if (!comp) {
      errors.companyId = "Select an active, verified company.";
    }
    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, {
        error: "Please fix the highlighted event request fields.",
        errors
      });
      return true;
    }

    const s = val.sanitized;
    const now = new Date().toISOString();
    const ev = {
      id: storeLib.generateId("evt"),
      institutionId: instId,
      institutionName: institute.name,
      companyId: comp.id,
      companyName: comp.name,
      requestedByUserId: user.id,
      eventType: s.eventType,
      title: s.title,
      topic: s.topic,
      eventDate: s.eventDate,
      startTime: s.startTime,
      endTime: s.endTime,
      timezone: s.timezone,
      deliveryMode: s.deliveryMode,
      venueOrAccess: s.venueOrAccess,
      description: s.description,
      intendedAudience: s.intendedAudience,
      audience: s.audience,
      expectedParticipants: s.expectedParticipants,
      capacity: s.capacity,
      registrationDeadline: s.registrationDeadline,
      facilitiesRequired: s.facilitiesRequired,
      coordinatorName: s.coordinatorName,
      coordinatorEmail: s.coordinatorEmail,
      coordinatorPhone: s.coordinatorPhone,
      privateInstitutionNotes: s.privateInstitutionNotes,
      requestStatus: "Pending",
      institutionApprovalStatus: "Pending",
      representativeInfo: null,
      statusHistory: [
        {
          status: "Pending",
          note: `Event request sent by ${institute.name} (${s.coordinatorName}).`,
          actorUserId: user.id,
          actorRole: "institution",
          actorName: user.fullName || institute.name,
          createdAt: now
        }
      ],
      isActive: true,
      createdAt: now,
      updatedAt: now
    };
    store.events.push(ev);
    notifyCompanyUsers(store, comp.id, {
      type: "event_request",
      title: `New institution event request: ${ev.title}`,
      message: `From ${institute.name} for ${ev.eventDate} (${ev.startTime}–${ev.endTime} ${ev.timezone}).`,
      targetView: "events",
      targetId: ev.id
    });
    storeLib.writeStore(store);
    sendJson(res, 201, {
      message: `Event request sent to ${comp.name}.`,
      id: ev.id,
      event: formatEventForInstitute(ev, store)
    });
    return true;
  }

  const evClarifyMatch = pathname.match(/^\/api\/institute\/events\/([^/]+)\/clarify$/);
  if (req.method === "POST" && evClarifyMatch) {
    const evId = decodeURIComponent(evClarifyMatch[1]);
    const ev = store.events.find((e) => e.id === evId && e.institutionId === instId);
    if (!ev) {
      sendJson(res, 404, { error: "Event request not found." });
      return true;
    }
    const body = await readJsonBody(req);
    const note = validation.normalizeText(body.note);
    if (note.length < 5) {
      sendJson(res, 400, { error: "Provide clarification details (at least 5 characters)." });
      return true;
    }
    const now = new Date().toISOString();
    if (body.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.eventDate).trim())) {
      ev.eventDate = String(body.eventDate).trim();
    }
    if (body.startTime && /^\d{2}:\d{2}/.test(String(body.startTime).trim())) {
      ev.startTime = String(body.startTime).trim().slice(0, 5);
    }
    if (body.endTime && /^\d{2}:\d{2}/.test(String(body.endTime).trim())) {
      ev.endTime = String(body.endTime).trim().slice(0, 5);
    }
    if (body.venueOrAccess && validation.normalizeText(body.venueOrAccess).length >= 3) {
      ev.venueOrAccess = validation.normalizeText(body.venueOrAccess);
    }
    ev.requestStatus = "Pending";
    ev.institutionApprovalStatus = "Pending";
    ev.updatedAt = now;
    ev.statusHistory = Array.isArray(ev.statusHistory) ? ev.statusHistory : [];
    ev.statusHistory.push({
      status: "Pending",
      note: `Clarification provided by ${institute.name}: ${note}`,
      actorUserId: user.id,
      actorRole: "institution",
      actorName: user.fullName || institute.name,
      createdAt: now
    });
    notifyCompanyUsers(store, ev.companyId, {
      type: "event_request",
      title: `Event clarification provided: ${ev.title}`,
      message: note,
      targetView: "events",
      targetId: ev.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: "Clarification sent to company and request returned to Pending.",
      event: formatEventForInstitute(ev, store)
    });
    return true;
  }

  // Reports & Analytics
  if (req.method === "GET" && pathname === "/api/institute/reports") {
    sendJson(res, 200, buildInstituteReports(store, instId, urlObj.searchParams));
    return true;
  }

  // Student Documents & Skill Certificates Verification Queue
  if (req.method === "GET" && pathname === "/api/institute/student-credentials") {
    const documents = store.studentDocuments
      .filter((d) => d.institutionId === instId && ["Verification Pending", "Action Required"].includes(d.status))
      .map((d) => {
        const stu = store.users.find((u) => u.id === d.studentId) || {};
        return {
          ...d,
          student_name: stu.fullName || "Student",
          enrollment_number: stu.enrollmentNumber || "",
          document_type: d.documentType
        };
      });
    const skills = store.studentSkills
      .filter((s) => s.institutionId === instId && ["Verification Pending", "Action Required"].includes(s.verificationStatus))
      .map((s) => {
        const stu = store.users.find((u) => u.id === s.studentId) || {};
        return {
          ...s,
          student_name: stu.fullName || "Student",
          enrollment_number: stu.enrollmentNumber || "",
          skill_name: s.skillName,
          certificate_title: s.certificateTitle,
          verification_status: s.verificationStatus
        };
      });
    sendJson(res, 200, { documents, skills });
    return true;
  }

  const credFileMatch = pathname.match(/^\/api\/institute\/student-credentials\/(document|skill)\/([^/]+)\/file$/);
  if (req.method === "GET" && credFileMatch) {
    const kind = credFileMatch[1];
    const id = decodeURIComponent(credFileMatch[2]);
    const download = urlObj.searchParams.get("download") === "1";
    if (kind === "document") {
      const doc = store.studentDocuments.find((d) => d.id === id && d.institutionId === instId);
      if (!doc) {
        sendJson(res, 404, { error: "Document not found for your institution." });
        return true;
      }
      streamProtectedStudentFile(res, doc.studentId, doc.storedName, doc.fileName, doc.mimeType, download);
      return true;
    }
    const skill = store.studentSkills.find((s) => s.id === id && s.institutionId === instId);
    if (!skill) {
      sendJson(res, 404, { error: "Skill certificate not found for your institution." });
      return true;
    }
    streamProtectedStudentFile(
      res,
      skill.studentId,
      skill.certificateStoredName,
      skill.certificateFileName,
      skill.certificateMimeType,
      download
    );
    return true;
  }

  if (req.method === "POST" && pathname === "/api/institute/student-credentials/review") {
    const body = await readJsonBody(req);
    const kind = validation.normalizeText(body.kind).toLowerCase();
    const id = validation.normalizeText(body.id);
    const outcome = validation.normalizeText(body.outcome);
    const reason = validation.normalizeText(body.reason);

    if (!["document", "skill"].includes(kind) || !id) {
      sendJson(res, 400, { error: "Select a valid document or skill certificate." });
      return true;
    }
    if (!["Verified", "Action Required"].includes(outcome)) {
      sendJson(res, 400, { error: "Select Verified or Action Required." });
      return true;
    }
    if (outcome === "Action Required" && reason.length < 5) {
      sendJson(res, 400, { error: "Provide a clear explanation (at least 5 characters) when requesting action." });
      return true;
    }

    const now = new Date().toISOString();
    if (kind === "document") {
      const doc = store.studentDocuments.find((d) => d.id === id && d.institutionId === instId);
      if (!doc) {
        sendJson(res, 404, { error: "Document not found for your institution." });
        return true;
      }
      doc.status = outcome;
      doc.actionReason = outcome === "Verified" ? null : reason;
      doc.reviewedByUserId = user.id;
      doc.reviewedAt = now;
      doc.updatedAt = now;
      createNotification(store, doc.studentId, {
        type: "document",
        title: `Document ${outcome}: ${doc.title}`,
        message: reason || `Reviewed by ${institute.name}.`,
        targetModule: "student",
        targetView: "profile",
        targetId: doc.id
      });
      storeLib.writeStore(store);
      sendJson(res, 200, { message: `Updated to ${outcome}.` });
      return true;
    }

    const sk = store.studentSkills.find((s) => s.id === id && s.institutionId === instId);
    if (!sk) {
      sendJson(res, 404, { error: "Skill certificate not found for your institution." });
      return true;
    }
    sk.verificationStatus = outcome;
    sk.actionReason = outcome === "Verified" ? null : reason;
    sk.reviewedByUserId = user.id;
    sk.reviewedAt = now;
    sk.updatedAt = now;
    createNotification(store, sk.studentId, {
      type: "certificate",
      title: `Skill certificate ${outcome}: ${sk.skillName}`,
      message: reason || `Reviewed by ${institute.name}.`,
      targetModule: "student",
      targetView: "skills",
      targetId: sk.id
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { message: `Updated to ${outcome}.` });
    return true;
  }

  return false;
}

module.exports = {
  handleInstituteApi,
  normalizeRoutingScope,
  isDeadlinePassed
};
