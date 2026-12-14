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

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim().slice(0, 64);
  }
  return (req.socket && req.socket.remoteAddress ? String(req.socket.remoteAddress) : "").slice(0, 64) || null;
}

function appendAuditLog(store, entry) {
  if (!Array.isArray(store.auditLogs)) {
    store.auditLogs = [];
  }
  const nextId =
    store.auditLogs.length > 0
      ? Math.max(...store.auditLogs.map((l) => Number(l.id) || 0)) + 1
      : 1;
  const record = {
    id: nextId,
    actorUserId: entry.actorUserId || null,
    actorRole: entry.actorRole || null,
    actorName: entry.actorName || null,
    action: String(entry.action || "system.event"),
    targetType: String(entry.targetType || "system"),
    targetId: entry.targetId || null,
    targetLabel: entry.targetLabel || null,
    institutionId: entry.institutionId || null,
    companyId: entry.companyId || null,
    reason: entry.reason || null,
    result: entry.result || "success",
    metadata: entry.metadata && typeof entry.metadata === "object" ? entry.metadata : null,
    ipAddress: entry.ipAddress || null,
    createdAt: entry.createdAt || new Date().toISOString()
  };
  store.auditLogs.push(record);
  return record;
}

function createAdminNotification(store, userId, payload) {
  if (!userId || !payload || !payload.title) return null;
  const note = {
    id: storeLib.generateId("ntf"),
    userId,
    type: payload.type || "security",
    title: payload.title,
    message: payload.message || "",
    targetModule: "admin",
    targetView: payload.targetView || "overview",
    targetId: payload.targetId || null,
    isRead: false,
    createdAt: new Date().toISOString()
  };
  store.notifications.push(note);
  return note;
}

function notifyAllAdmins(store, payload) {
  store.users
    .filter((u) => u.role === "admin" && u.isActive !== false)
    .forEach((adm) => createAdminNotification(store, adm.id, payload));
}

function notifyTargetUser(store, user, payload) {
  if (!user || !user.id) return;
  store.notifications.push({
    id: storeLib.generateId("ntf"),
    userId: user.id,
    type: payload.type || "account_access",
    title: payload.title,
    message: payload.message || "",
    targetModule: user.role,
    targetView: payload.targetView || "overview",
    targetId: payload.targetId || null,
    isRead: false,
    createdAt: new Date().toISOString()
  });
}

function getRoleDefinition(roleCode) {
  const def = catalog.ROLE_DEFINITIONS[roleCode];
  if (!def) {
    return {
      code: roleCode || "unknown",
      name: roleCode || "Unknown",
      description: "",
      permissions: []
    };
  }
  return {
    code: def.code,
    name: def.name,
    description: def.description,
    permissions: [...def.permissions]
  };
}

function getUserDisplayName(user) {
  if (!user) return "Unknown user";
  return user.fullName || user.recruiterName || user.institutionName || user.companyName || user.email;
}

function getUserOrganization(user, store) {
  if (!user) return { type: null, id: null, name: "" };
  if (user.institutionId) {
    const inst = store.institutes.find((i) => i.id === user.institutionId);
    return {
      type: "institute",
      id: user.institutionId,
      name: inst ? inst.name : user.institutionName || ""
    };
  }
  if (user.companyId) {
    const cmp = store.companies.find((c) => c.id === user.companyId);
    return {
      type: "company",
      id: user.companyId,
      name: cmp ? cmp.name : user.companyName || ""
    };
  }
  return { type: null, id: null, name: "" };
}

function projectUserForAdmin(user, store) {
  const roleDef = getRoleDefinition(user.role);
  const org = getUserOrganization(user, store);
  const effectivePermissions = Array.isArray(user.customPermissions)
    ? user.customPermissions.filter((p) => roleDef.permissions.includes(p))
    : roleDef.permissions;

  const accountState = user.isActive === false ? "Restricted / Inactive" : "Active";
  const actionHistory = (store.auditLogs || [])
    .filter((l) => l.targetType === "user" && l.targetId === user.id)
    .slice(-15)
    .reverse();

  const verificationEntries = (store.verificationHistory || [])
    .filter((h) => h.targetUserId === user.id || h.targetId === user.id)
    .slice(-10)
    .reverse();

  return {
    id: user.id,
    role: user.role,
    roleName: roleDef.name,
    permissions: effectivePermissions,
    availableRolePermissions: roleDef.permissions,
    fullName: getUserDisplayName(user),
    email: user.email,
    verifiedContact:
      user.verificationStatus === "Verified"
        ? user.phone || user.recruiterPhone || user.email
        : user.email,
    organizationType: org.type,
    organizationId: org.id,
    organizationName: org.name,
    department: user.department || null,
    designation: user.designation || user.staffDesignation || user.recruiterRole || null,
    program: user.program || null,
    studyYear: user.studyYear || null,
    verificationStatus: user.verificationStatus || "Pending verification",
    isActive: user.isActive !== false,
    accountState,
    restrictedReason: user.restrictedReason || null,
    lastReviewedAt: user.lastReviewedAt || null,
    createdAt: user.createdAt || null,
    actionHistory,
    verificationHistory: verificationEntries
  };
}

function getPeriodBounds(period, fromDate, toDate) {
  const now = Date.now();
  let startMs = null;
  let endMs = null;
  let label = "All recorded time";

  if (period === "7d") {
    startMs = now - 7 * 24 * 60 * 60 * 1000;
    label = "Last 7 days";
  } else if (period === "30d") {
    startMs = now - 30 * 24 * 60 * 60 * 1000;
    label = "Last 30 days";
  } else if (period === "90d") {
    startMs = now - 90 * 24 * 60 * 60 * 1000;
    label = "Last 90 days";
  } else if (period === "custom" && (fromDate || toDate)) {
    if (fromDate) {
      const parsedFrom = Date.parse(`${fromDate}T00:00:00.000Z`);
      if (!Number.isNaN(parsedFrom)) startMs = parsedFrom;
    }
    if (toDate) {
      const parsedTo = Date.parse(`${toDate}T23:59:59.999Z`);
      if (!Number.isNaN(parsedTo)) endMs = parsedTo;
    }
    label = `${fromDate || "Start"} to ${toDate || "Present"}`;
  }

  return { startMs, endMs, label };
}

function isWithinBounds(dateStr, bounds) {
  if (!bounds || (bounds.startMs === null && bounds.endMs === null)) return true;
  if (!dateStr) return false;
  const ms = Date.parse(dateStr);
  if (Number.isNaN(ms)) return false;
  if (bounds.startMs !== null && ms < bounds.startMs) return false;
  if (bounds.endMs !== null && ms > bounds.endMs) return false;
  return true;
}

function calcRate(numerator, denominator, formula, periodLabel) {
  if (!denominator || denominator <= 0) {
    return {
      numerator: 0,
      denominator: 0,
      value: "Not enough data",
      percentage: null,
      formula,
      period: periodLabel
    };
  }
  const pct = Math.round((numerator / denominator) * 1000) / 10;
  return {
    numerator,
    denominator,
    value: `${pct}% (${numerator}/${denominator})`,
    percentage: pct,
    formula,
    period: periodLabel
  };
}

function requireAdminAuth(req, res, currentUser) {
  if (!currentUser) {
    sendJson(res, 401, { error: "Authentication required." });
    return false;
  }
  if (currentUser.role !== "admin") {
    sendJson(res, 403, { error: "Platform Admin authorization is required for this resource." });
    return false;
  }
  return true;
}

function requireReAuth(adminUser, confirmPassword, res) {
  if (typeof confirmPassword !== "string" || !confirmPassword) {
    sendJson(res, 403, {
      error: "Re-authentication with your current administrator password is required for this sensitive action."
    });
    return false;
  }
  if (!storeLib.verifyPassword(confirmPassword, adminUser.passwordHash)) {
    sendJson(res, 403, {
      error: "Administrator password confirmation failed. Re-enter your current password."
    });
    return false;
  }
  return true;
}

function formatInstitutionForAdmin(inst, store) {
  const linkedUsers = store.users.filter((u) => u.institutionId === inst.id);
  const staffCount = linkedUsers.filter((u) => u.role === "institution").length;
  const studentCount = linkedUsers.filter((u) => u.role === "student").length;
  const facultyCount = linkedUsers.filter((u) => u.role === "faculty").length;
  const oppCount = store.opportunities.filter((o) => o.institutionId === inst.id).length;
  const trnCount = store.trainings.filter((t) => t.institutionId === inst.id).length;
  const appCount = store.applications.filter((a) => a.institutionId === inst.id).length;
  const eventCount = store.events.filter((e) => e.institutionId === inst.id).length;
  const collabCount = store.facultyCollaborations.filter((c) => c.institutionId === inst.id).length;

  return {
    id: inst.id,
    name: inst.name,
    officialEmail: inst.officialEmail,
    officeContact: inst.officeContact || "",
    website: inst.website || "",
    city: inst.city || "",
    verificationStatus: inst.verificationStatus,
    isActive: inst.isActive !== false,
    restrictedReason: inst.restrictedReason || null,
    lastReviewedAt: inst.lastReviewedAt || null,
    createdAt: inst.createdAt,
    counts: {
      staff: staffCount,
      students: studentCount,
      faculty: facultyCount,
      opportunities: oppCount,
      trainings: trnCount,
      applications: appCount,
      events: eventCount,
      collaborations: collabCount
    }
  };
}

function formatCompanyForAdmin(cmp, store) {
  const recruiters = store.users.filter((u) => u.role === "company" && u.companyId === cmp.id);
  const primaryRecruiter = recruiters[0] || null;
  const oppCount = store.opportunities.filter((o) => o.companyId === cmp.id).length;
  const trnCount = store.trainings.filter((t) => t.companyId === cmp.id).length;
  const appCount = store.applications.filter((a) => a.companyId === cmp.id).length;
  const eventCount = store.events.filter((e) => e.companyId === cmp.id).length;
  const collabCount = store.facultyCollaborations.filter((c) => c.companyId === cmp.id).length;

  return {
    id: cmp.id,
    name: cmp.name,
    officialEmail: cmp.officialEmail,
    industry: cmp.industry || "",
    location: cmp.location || "",
    website: cmp.website || "",
    businessDetails: cmp.businessDetails || "",
    recruiterName: primaryRecruiter ? primaryRecruiter.recruiterName || "" : "",
    recruiterRole: primaryRecruiter ? primaryRecruiter.recruiterRole || "" : "",
    verificationStatus: cmp.verificationStatus,
    isActive: cmp.isActive !== false,
    restrictedReason: cmp.restrictedReason || null,
    lastReviewedAt: cmp.lastReviewedAt || null,
    createdAt: cmp.createdAt,
    counts: {
      recruiters: recruiters.length,
      opportunities: oppCount,
      trainings: trnCount,
      applications: appCount,
      events: eventCount,
      collaborations: collabCount
    }
  };
}

function formatOpportunityForAdmin(opp, store) {
  const inst = store.institutes.find((i) => i.id === opp.institutionId);
  const cmp = store.companies.find((c) => c.id === opp.companyId);
  const deadlinePassed = isDeadlinePassed(opp.deadline);
  const effectiveStatus = opp.status === "Active" && deadlinePassed ? "Expired" : opp.status || "Draft";
  const studentApplications = store.applications.filter((a) => a.opportunityId === opp.id);
  const facultyApplications = store.facultyApplications.filter((a) => a.opportunityId === opp.id);

  return {
    id: opp.id,
    title: opp.title,
    type: opp.type,
    companyId: opp.companyId,
    companyName: cmp ? cmp.name : opp.companyName || "",
    institutionId: opp.institutionId,
    institutionName: inst ? inst.name : opp.institutionName || "",
    audience: Array.isArray(opp.audience) ? opp.audience : ["student"],
    deliveryMode: opp.deliveryMode || "Not specified",
    location: opp.location || "",
    duration: opp.duration || "",
    stipendOrSalary: opp.stipendOrSalary || "",
    startDate: opp.startDate || null,
    deadline: opp.deadline || null,
    capacity: opp.capacity ?? null,
    eligibility: opp.eligibility && typeof opp.eligibility === "object" ? opp.eligibility : {},
    requiredSkills: Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [],
    institutionApprovalStatus: opp.institutionApprovalStatus || "Pending",
    reviewReason: opp.reviewReason || null,
    status: opp.status || "Draft",
    effectiveStatus,
    isActive: opp.isActive !== false,
    adminInterventionReason: opp.adminInterventionReason || null,
    studentApplicationCount: studentApplications.length,
    facultyApplicationCount: facultyApplications.length,
    selectedCount:
      studentApplications.filter((a) => a.status === "Selected").length +
      facultyApplications.filter((a) => a.status === "Selected").length,
    createdAt: opp.createdAt,
    updatedAt: opp.updatedAt || opp.createdAt
  };
}

function buildReportsData(store, params) {
  const period = (params && params.get("period")) || "all";
  const fromDate = (params && params.get("fromDate")) || "";
  const toDate = (params && params.get("toDate")) || "";
  const bounds = getPeriodBounds(period, fromDate, toDate);

  const users = store.users.filter((u) => isWithinBounds(u.createdAt, bounds));
  const opps = store.opportunities.filter((o) => isWithinBounds(o.createdAt, bounds));
  const apps = store.applications.filter((a) => isWithinBounds(a.submittedAt || a.createdAt, bounds));
  const interns = store.internships.filter((i) => isWithinBounds(i.createdAt, bounds));
  const trainings = store.trainings.filter((t) => isWithinBounds(t.createdAt, bounds));
  const tRegs = store.trainingRegistrations.filter((r) => isWithinBounds(r.registeredAt || r.createdAt, bounds));
  const events = store.events.filter((e) => isWithinBounds(e.createdAt, bounds));
  const collabs = store.facultyCollaborations.filter((c) => isWithinBounds(c.createdAt, bounds));
  const audits = (store.auditLogs || []).filter((l) => isWithinBounds(l.createdAt, bounds));

  const activeUsers = users.filter((u) => u.isActive !== false).length;
  const verifiedUsers = users.filter((u) => u.verificationStatus === "Verified").length;
  const approvedOpps = opps.filter((o) => o.institutionApprovalStatus === "Approved").length;
  const activePublishedOpps = opps.filter(
    (o) => o.institutionApprovalStatus === "Approved" && o.status === "Active" && !isDeadlinePassed(o.deadline)
  ).length;
  const selectedApps = apps.filter((a) => a.status === "Selected").length;
  const completedInternships = interns.filter((i) => i.progressStatus === "Completed").length;

  const capTrainings = trainings.filter((t) => Number(t.capacity) > 0);
  const totalSeats = capTrainings.reduce((acc, t) => acc + Number(t.capacity || 0), 0);
  const activeRegsForCap = tRegs.filter(
    (r) =>
      r.status !== "Cancelled" &&
      capTrainings.some((t) => t.id === r.trainingId)
  ).length;

  const acceptedEvents = events.filter((e) => e.requestStatus === "Accepted").length;
  const eventsWithRep = events.filter((e) => e.requestStatus === "Accepted" && e.representativeInfo).length;
  const acceptedOrCompletedCollabs = collabs.filter((c) =>
    ["Accepted", "Active", "Completed"].includes(c.status)
  ).length;
  const failedAdminLogins = audits.filter((l) => l.action === "auth.login_failed" && l.metadata && l.metadata.targetRole === "admin").length;
  const privilegedChanges = audits.filter((l) =>
    l.action.startsWith("user.") ||
    l.action.startsWith("institute.") ||
    l.action.startsWith("company.") ||
    l.action.startsWith("opportunity.")
  ).length;

  return {
    period: bounds.label,
    generatedAt: new Date().toISOString(),
    accounts: {
      total: users.length,
      active: activeUsers,
      restricted: users.length - activeUsers,
      verified: verifiedUsers,
      pending: users.filter((u) => u.verificationStatus === "Pending verification").length,
      byRole: ["student", "faculty", "company", "institution", "admin"].map((role) => ({
        role,
        count: users.filter((u) => u.role === role).length
      })),
      activeRate: calcRate(
        activeUsers,
        users.length,
        "Active user accounts / Total registered accounts in period × 100",
        bounds.label
      ),
      verifiedRate: calcRate(
        verifiedUsers,
        users.length,
        "Verified accounts / Total registered accounts in period × 100",
        bounds.label
      )
    },
    opportunities: {
      total: opps.length,
      approved: approvedOpps,
      pending: opps.filter((o) => o.institutionApprovalStatus === "Pending").length,
      returnedOrRejected: opps.filter((o) => ["Returned", "Rejected"].includes(o.institutionApprovalStatus)).length,
      activePublished: activePublishedOpps,
      approvalRate: calcRate(
        approvedOpps,
        opps.length,
        "Institution-approved opportunities / Total submitted opportunities in period × 100",
        bounds.label
      ),
      publicationRate: calcRate(
        activePublishedOpps,
        approvedOpps,
        "Currently active (non-expired) opportunities / Institution-approved opportunities × 100",
        bounds.label
      )
    },
    applicationsAndPlacements: {
      totalApplications: apps.length,
      selectedApplications: selectedApps,
      totalInternships: interns.length,
      completedInternships,
      selectionRate: calcRate(
        selectedApps,
        apps.length,
        "Applications with recruiter status 'Selected' / Total student applications in period × 100",
        bounds.label
      ),
      internshipCompletionRate: calcRate(
        completedInternships,
        interns.length,
        "Internships marked 'Completed' / Total recorded internships in period × 100",
        bounds.label
      )
    },
    trainings: {
      totalPrograms: trainings.length,
      paidPrograms: trainings.filter((t) => Boolean(t.isPaid)).length,
      freePrograms: trainings.filter((t) => !t.isPaid).length,
      activeRegistrations: tRegs.filter((r) => r.status !== "Cancelled").length,
      completedRegistrations: tRegs.filter((r) => r.status === "Completed").length,
      capacityUtilizationRate: calcRate(
        activeRegsForCap,
        totalSeats,
        "Active registrations for capped trainings / Sum of configured training capacities in period × 100",
        bounds.label
      )
    },
    events: {
      totalRequests: events.length,
      accepted: acceptedEvents,
      pending: events.filter((e) => e.requestStatus === "Pending").length,
      rejected: events.filter((e) => e.requestStatus === "Rejected").length,
      acceptanceRate: calcRate(
        acceptedEvents,
        events.length,
        "Accepted event requests / Total institution event requests in period × 100",
        bounds.label
      ),
      representativeAssignmentRate: calcRate(
        eventsWithRep,
        acceptedEvents,
        "Accepted events with assigned company representative / Accepted event requests × 100",
        bounds.label
      )
    },
    collaborations: {
      total: collabs.length,
      acceptedOrCompleted: acceptedOrCompletedCollabs,
      pending: collabs.filter((c) => c.status === "Pending").length,
      acceptanceRate: calcRate(
        acceptedOrCompletedCollabs,
        collabs.length,
        "(Accepted + Active + Completed collaborations) / Total collaboration requests in period × 100",
        bounds.label
      )
    },
    systemAndAudit: {
      totalAuditEvents: audits.length,
      privilegedChanges,
      failedAdminLogins,
      privilegedChangeShare: calcRate(
        privilegedChanges,
        audits.length,
        "Privileged governance actions / Total recorded audit events in period × 100",
        bounds.label
      )
    }
  };
}

function buildAdminNotifications(store, adminUserId) {
  const persisted = (store.notifications || [])
    .filter((n) => n.userId === adminUserId)
    .map((n) => ({ ...n, source: "system" }));

  // Live operational alerts derived strictly from real database records
  const pendingOrgs = [
    ...store.institutes.filter((i) => i.verificationStatus === "Pending verification" || i.verificationStatus === "Needs correction"),
    ...store.companies.filter((c) => c.verificationStatus === "Pending verification" || c.verificationStatus === "Needs correction")
  ];

  const derived = [];
  if (pendingOrgs.length > 0) {
    derived.push({
      id: "alert-pending-orgs",
      type: "verification_alert",
      title: `${pendingOrgs.length} organization verification record(s) awaiting review`,
      message: "Pending or correction-requested institutions and companies require Platform Admin verification.",
      targetModule: "admin",
      targetView: "institutions",
      targetId: pendingOrgs[0].id,
      isRead: false,
      source: "live_queue",
      createdAt: pendingOrgs[0].createdAt || new Date().toISOString()
    });
  }

  return [...persisted, ...derived].sort(
    (a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0)
  );
}

async function handleAdminApi(req, res, pathname, urlObj, currentUser, store, readJsonBody) {
  if (!pathname.startsWith("/api/admin")) {
    return false;
  }

  // Immutable Audit Log protection: reject any modification or deletion attempts
  if (pathname.startsWith("/api/admin/audit-logs") && req.method !== "GET") {
    if (!requireAdminAuth(req, res, currentUser)) return true;
    sendJson(res, 405, {
      error: "Audit logs are immutable and cannot be modified or deleted."
    });
    return true;
  }

  if (!requireAdminAuth(req, res, currentUser)) {
    return true;
  }

  const clientIp = getClientIp(req);

  // GET /api/admin/overview
  if (req.method === "GET" && pathname === "/api/admin/overview") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const pendingInsts = store.institutes.filter((i) =>
      ["Pending verification", "Needs correction"].includes(i.verificationStatus)
    );
    const pendingComps = store.companies.filter((c) =>
      ["Pending verification", "Needs correction"].includes(c.verificationStatus)
    );
    const restrictedUsers = store.users.filter((u) => u.isActive === false);
    const recentAudits = (store.auditLogs || []).slice(-12).reverse();
    const failedAdminSignIns = (store.auditLogs || []).filter(
      (l) => l.action === "auth.login_failed" && l.metadata && l.metadata.targetRole === "admin"
    );

    const filteredUsers = store.users
      .filter((u) => {
        if (!q) return true;
        return (
          (u.email || "").toLowerCase().includes(q) ||
          getUserDisplayName(u).toLowerCase().includes(q) ||
          (u.role || "").toLowerCase().includes(q)
        );
      })
      .slice(-50)
      .reverse()
      .map((u) => projectUserForAdmin(u, store));

    const notifications = buildAdminNotifications(store, currentUser.id);
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    sendJson(res, 200, {
      summary: {
        period: "All recorded platform data (live)",
        totalUsers: store.users.length,
        activeUsers: store.users.filter((u) => u.isActive !== false).length,
        restrictedUsers: restrictedUsers.length,
        pendingOrgVerifications: pendingInsts.length + pendingComps.length,
        totalInstitutes: store.institutes.length,
        verifiedInstitutes: store.institutes.filter((i) => i.verificationStatus === "Verified").length,
        totalCompanies: store.companies.length,
        verifiedCompanies: store.companies.filter((c) => c.verificationStatus === "Verified").length,
        totalOpportunities: store.opportunities.length,
        pendingOpportunityReviews: store.opportunities.filter((o) => o.institutionApprovalStatus === "Pending").length,
        activePublishedOpportunities: store.opportunities.filter(
          (o) => o.institutionApprovalStatus === "Approved" && o.status === "Active" && !isDeadlinePassed(o.deadline)
        ).length,
        totalApplications: store.applications.length,
        totalInternships: store.internships.length,
        totalTrainings: store.trainings.length,
        totalEvents: store.events.length,
        totalCollaborations: store.facultyCollaborations.length,
        failedAdminSignIns: failedAdminSignIns.length,
        unreadNotifications: unreadCount
      },
      attentionItems: {
        pendingInstitutes: pendingInsts.map((i) => formatInstitutionForAdmin(i, store)),
        pendingCompanies: pendingComps.map((c) => formatCompanyForAdmin(c, store)),
        restrictedAccounts: restrictedUsers.slice(0, 10).map((u) => projectUserForAdmin(u, store)),
        failedAdminSignIns: failedAdminSignIns.slice(-10).reverse()
      },
      recentSecurityEvents: recentAudits,
      users: filteredUsers,
      institutes: store.institutes.slice(-25).reverse().map((i) => formatInstitutionForAdmin(i, store)),
      companies: store.companies.slice(-25).reverse().map((c) => formatCompanyForAdmin(c, store)),
      opportunities: store.opportunities.slice(-25).reverse().map((o) => formatOpportunityForAdmin(o, store)),
      trainings: store.trainings.slice(-25).reverse(),
      eventRequests: store.events.slice(-25).reverse(),
      rolesModel: Object.values(catalog.ROLE_DEFINITIONS),
      permissionDescriptions: catalog.PERMISSION_DESCRIPTIONS,
      unreadNotifications: unreadCount
    });
    return true;
  }

  // GET /api/admin/users
  if (req.method === "GET" && pathname === "/api/admin/users") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const roleFilter = (urlObj.searchParams.get("role") || "").trim().toLowerCase();
    const stateFilter = (urlObj.searchParams.get("state") || "").trim().toLowerCase();
    const verificationFilter = (urlObj.searchParams.get("verification") || "").trim().toLowerCase();
    const orgFilter = (urlObj.searchParams.get("org") || "").trim().toLowerCase();

    const users = store.users
      .map((u) => projectUserForAdmin(u, store))
      .filter((u) => {
        if (roleFilter && u.role.toLowerCase() !== roleFilter) return false;
        if (stateFilter === "active" && !u.isActive) return false;
        if (stateFilter === "restricted" && u.isActive) return false;
        if (verificationFilter && u.verificationStatus.toLowerCase() !== verificationFilter) return false;
        if (orgFilter && !u.organizationName.toLowerCase().includes(orgFilter) && u.organizationId !== orgFilter) {
          return false;
        }
        if (q) {
          const hay = [
            u.fullName,
            u.email,
            u.verifiedContact,
            u.organizationName,
            u.role,
            u.roleName,
            u.department || "",
            u.id
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    sendJson(res, 200, {
      users,
      rolesModel: Object.values(catalog.ROLE_DEFINITIONS),
      permissionDescriptions: catalog.PERMISSION_DESCRIPTIONS
    });
    return true;
  }

  // POST /api/admin/users/:id/access
  const userAccessMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/access$/);
  if (req.method === "POST" && userAccessMatch) {
    const targetUserId = decodeURIComponent(userAccessMatch[1]);
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const reason = validation.normalizeText(body.reason);
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    if (!["activate", "deactivate", "restrict", "restore"].includes(action)) {
      sendJson(res, 400, { error: "Select activate, deactivate, restrict, or restore." });
      return true;
    }
    if (reason.length < 5) {
      sendJson(res, 400, {
        error: "Provide a clear reason (at least 5 characters) for this privileged access change."
      });
      return true;
    }
    if (!requireReAuth(currentUser, confirmPassword, res)) {
      appendAuditLog(store, {
        actorUserId: currentUser.id,
        actorRole: "admin",
        actorName: getUserDisplayName(currentUser),
        action: `user.${action}_denied`,
        targetType: "user",
        targetId: targetUserId,
        reason: "Re-authentication failed",
        result: "denied",
        ipAddress: clientIp
      });
      storeLib.writeStore(store);
      return true;
    }
    if (targetUserId === currentUser.id && ["deactivate", "restrict"].includes(action)) {
      sendJson(res, 400, { error: "You cannot deactivate or restrict your own active administrator account." });
      return true;
    }

    const target = store.users.find((u) => u.id === targetUserId);
    if (!target) {
      sendJson(res, 404, { error: "User account not found." });
      return true;
    }

    const isActive = ["activate", "restore"].includes(action);
    const now = new Date().toISOString();
    target.isActive = isActive;
    target.restrictedReason = isActive ? null : reason;
    target.lastReviewedAt = now;
    target.lastReviewedBy = currentUser.id;

    appendAuditLog(store, {
      actorUserId: currentUser.id,
      actorRole: "admin",
      actorName: getUserDisplayName(currentUser),
      action: `user.${action}`,
      targetType: "user",
      targetId: target.id,
      targetLabel: `${getUserDisplayName(target)} (${target.email})`,
      institutionId: target.institutionId || null,
      companyId: target.companyId || null,
      reason,
      result: "success",
      metadata: { isActive, role: target.role },
      ipAddress: clientIp
    });

    notifyTargetUser(store, target, {
      type: "account_access",
      title: `Account access updated: ${action}`,
      message: reason,
      targetView: "overview",
      targetId: target.id
    });

    storeLib.writeStore(store);
    const pastTenseMap = {
      activate: "activated",
      deactivate: "deactivated",
      restrict: "restricted",
      restore: "restored"
    };
    sendJson(res, 200, {
      message: `User account ${pastTenseMap[action] || `${action}ed`}.`,
      userId: target.id,
      isActive,
      user: projectUserForAdmin(target, store)
    });
    return true;
  }

  // POST /api/admin/users/:id/role — Least-privilege role & permission assignment
  const userRoleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
  if (req.method === "POST" && userRoleMatch) {
    const targetUserId = decodeURIComponent(userRoleMatch[1]);
    const body = await readJsonBody(req);
    const requestedRole = validation.normalizeText(body.role).toLowerCase();
    const requestedPermissions = Array.isArray(body.permissions) ? body.permissions : null;
    const reason = validation.normalizeText(body.reason);
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    if (reason.length < 5) {
      sendJson(res, 400, {
        error: "Provide a clear reason (at least 5 characters) for role or permission changes."
      });
      return true;
    }
    if (!requireReAuth(currentUser, confirmPassword, res)) {
      appendAuditLog(store, {
        actorUserId: currentUser.id,
        actorRole: "admin",
        actorName: getUserDisplayName(currentUser),
        action: "user.role_change_denied",
        targetType: "user",
        targetId: targetUserId,
        reason: "Re-authentication failed",
        result: "denied",
        ipAddress: clientIp
      });
      storeLib.writeStore(store);
      return true;
    }

    const target = store.users.find((u) => u.id === targetUserId);
    if (!target) {
      sendJson(res, 404, { error: "User account not found." });
      return true;
    }

    // Least privilege enforcement: never escalate any account to 'admin' through web API
    if (requestedRole && requestedRole !== target.role) {
      if (requestedRole === "admin") {
        appendAuditLog(store, {
          actorUserId: currentUser.id,
          actorRole: "admin",
          actorName: getUserDisplayName(currentUser),
          action: "user.privilege_escalation_blocked",
          targetType: "user",
          targetId: target.id,
          targetLabel: target.email,
          reason,
          result: "blocked",
          metadata: { attemptedRole: requestedRole, currentRole: target.role },
          ipAddress: clientIp
        });
        storeLib.writeStore(store);
        sendJson(res, 403, {
          error: "Privilege escalation to Platform Admin is not permitted through the web interface. Admin accounts must be provisioned via the approved CLI setup process."
        });
        return true;
      }
      if (!catalog.ROLE_DEFINITIONS[requestedRole]) {
        sendJson(res, 400, { error: "Select a valid configured role." });
        return true;
      }
      if (target.role === "admin") {
        sendJson(res, 403, {
          error: "Platform Admin role assignments cannot be altered through this control."
        });
        return true;
      }
      // Prevent cross-domain corruption (e.g., student/company/institution records rely on separate domain profiles)
      const sameInstAcademic =
        (target.role === "student" || target.role === "faculty" || target.role === "institution") &&
        (requestedRole === "faculty" || requestedRole === "institution") &&
        Boolean(target.institutionId);
      if (!sameInstAcademic) {
        sendJson(res, 400, {
          error: `Role transition from '${target.role}' to '${requestedRole}' is not permitted because it conflicts with verified affiliation and domain profile records.`
        });
        return true;
      }
      target.role = requestedRole;
    }

    const roleDef = getRoleDefinition(target.role);
    if (requestedPermissions !== null) {
      const invalidPerms = requestedPermissions.filter((p) => !roleDef.permissions.includes(p));
      if (invalidPerms.length > 0) {
        sendJson(res, 403, {
          error: `Cannot grant permissions outside the configured '${roleDef.name}' role model: ${invalidPerms.join(", ")}.`
        });
        return true;
      }
      target.customPermissions = [...new Set(requestedPermissions)];
    } else if (requestedRole && requestedRole !== target.role) {
      delete target.customPermissions;
    }

    const finalPerms = Array.isArray(target.customPermissions)
      ? target.customPermissions
      : roleDef.permissions;

    appendAuditLog(store, {
      actorUserId: currentUser.id,
      actorRole: "admin",
      actorName: getUserDisplayName(currentUser),
      action: "user.role_permissions_updated",
      targetType: "user",
      targetId: target.id,
      targetLabel: `${getUserDisplayName(target)} (${target.email})`,
      institutionId: target.institutionId || null,
      companyId: target.companyId || null,
      reason,
      result: "success",
      metadata: { role: target.role, permissions: finalPerms },
      ipAddress: clientIp
    });

    notifyTargetUser(store, target, {
      type: "account_access",
      title: "Role permissions updated",
      message: `Your account permissions were reviewed by Platform Admin: ${reason}`,
      targetView: "overview",
      targetId: target.id
    });

    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: "Role and permission scope updated.",
      user: projectUserForAdmin(target, store)
    });
    return true;
  }

  // GET /api/admin/institutions & /api/admin/institutions/:id
  if (req.method === "GET" && pathname === "/api/admin/institutions") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const statusFilter = (urlObj.searchParams.get("verification") || "").trim().toLowerCase();
    const stateFilter = (urlObj.searchParams.get("state") || "").trim().toLowerCase();

    const institutions = store.institutes
      .map((i) => formatInstitutionForAdmin(i, store))
      .filter((i) => {
        if (statusFilter && i.verificationStatus.toLowerCase() !== statusFilter) return false;
        if (stateFilter === "active" && !i.isActive) return false;
        if (stateFilter === "restricted" && i.isActive) return false;
        if (q) {
          const hay = [i.name, i.officialEmail, i.city, i.id].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    sendJson(res, 200, { institutions });
    return true;
  }

  const instDetailMatch = pathname.match(/^\/api\/admin\/institutions\/([^/]+)$/);
  if (req.method === "GET" && instDetailMatch) {
    const instId = decodeURIComponent(instDetailMatch[1]);
    const inst = store.institutes.find((i) => i.id === instId);
    if (!inst) {
      sendJson(res, 404, { error: "Institution record not found." });
      return true;
    }
    const relatedUsers = store.users
      .filter((u) => u.institutionId === instId)
      .map((u) => projectUserForAdmin(u, store));
    const relatedOpportunities = store.opportunities
      .filter((o) => o.institutionId === instId)
      .map((o) => formatOpportunityForAdmin(o, store));
    const history = (store.verificationHistory || [])
      .filter((h) => h.targetType === "institute" && h.targetId === instId)
      .slice()
      .reverse();
    const auditHistory = (store.auditLogs || [])
      .filter((l) => (l.targetType === "institute" && l.targetId === instId) || l.institutionId === instId)
      .slice(-25)
      .reverse();

    sendJson(res, 200, {
      institution: formatInstitutionForAdmin(inst, store),
      users: relatedUsers,
      opportunities: relatedOpportunities,
      verificationHistory: history,
      auditHistory
    });
    return true;
  }

  // POST /api/admin/institutions/:id/access
  const instAccessMatch = pathname.match(/^\/api\/admin\/institutions\/([^/]+)\/access$/);
  if (req.method === "POST" && instAccessMatch) {
    const instId = decodeURIComponent(instAccessMatch[1]);
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const reason = validation.normalizeText(body.reason);
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    if (!["activate", "deactivate", "restrict", "restore"].includes(action)) {
      sendJson(res, 400, { error: "Select activate, deactivate, restrict, or restore." });
      return true;
    }
    if (reason.length < 5) {
      sendJson(res, 400, { error: "Provide a clear reason (at least 5 characters) for institution access changes." });
      return true;
    }
    if (!requireReAuth(currentUser, confirmPassword, res)) {
      return true;
    }

    const inst = store.institutes.find((i) => i.id === instId);
    if (!inst) {
      sendJson(res, 404, { error: "Institution record not found." });
      return true;
    }

    const isActive = ["activate", "restore"].includes(action);
    const now = new Date().toISOString();
    inst.isActive = isActive;
    inst.restrictedReason = isActive ? null : reason;
    inst.lastReviewedAt = now;
    inst.lastReviewedBy = currentUser.id;

    // Update linked institution staff accounts consistently
    store.users
      .filter((u) => u.role === "institution" && u.institutionId === inst.id)
      .forEach((su) => {
        su.isActive = isActive;
        su.restrictedReason = isActive ? null : reason;
        notifyTargetUser(store, su, {
          type: "account_access",
          title: `Institution account ${action}d`,
          message: reason,
          targetView: "overview",
          targetId: inst.id
        });
      });

    appendAuditLog(store, {
      actorUserId: currentUser.id,
      actorRole: "admin",
      actorName: getUserDisplayName(currentUser),
      action: `institute.${action}`,
      targetType: "institute",
      targetId: inst.id,
      targetLabel: inst.name,
      institutionId: inst.id,
      reason,
      result: "success",
      metadata: { isActive },
      ipAddress: clientIp
    });

    storeLib.writeStore(store);
    const pastTenseMap = {
      activate: "activated",
      deactivate: "deactivated",
      restrict: "restricted",
      restore: "restored"
    };
    sendJson(res, 200, {
      message: `Institution ${inst.name} ${pastTenseMap[action] || `${action}ed`}.`,
      institution: formatInstitutionForAdmin(inst, store)
    });
    return true;
  }

  // GET /api/admin/companies & /api/admin/companies/:id
  if (req.method === "GET" && pathname === "/api/admin/companies") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const statusFilter = (urlObj.searchParams.get("verification") || "").trim().toLowerCase();
    const stateFilter = (urlObj.searchParams.get("state") || "").trim().toLowerCase();

    const companies = store.companies
      .map((c) => formatCompanyForAdmin(c, store))
      .filter((c) => {
        if (statusFilter && c.verificationStatus.toLowerCase() !== statusFilter) return false;
        if (stateFilter === "active" && !c.isActive) return false;
        if (stateFilter === "restricted" && c.isActive) return false;
        if (q) {
          const hay = [c.name, c.officialEmail, c.industry, c.location, c.id].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    sendJson(res, 200, { companies });
    return true;
  }

  const cmpDetailMatch = pathname.match(/^\/api\/admin\/companies\/([^/]+)$/);
  if (req.method === "GET" && cmpDetailMatch) {
    const cmpId = decodeURIComponent(cmpDetailMatch[1]);
    const cmp = store.companies.find((c) => c.id === cmpId);
    if (!cmp) {
      sendJson(res, 404, { error: "Company record not found." });
      return true;
    }
    const relatedUsers = store.users
      .filter((u) => u.companyId === cmpId)
      .map((u) => projectUserForAdmin(u, store));
    const relatedOpportunities = store.opportunities
      .filter((o) => o.companyId === cmpId)
      .map((o) => formatOpportunityForAdmin(o, store));
    const history = (store.verificationHistory || [])
      .filter((h) => h.targetType === "company" && h.targetId === cmpId)
      .slice()
      .reverse();
    const auditHistory = (store.auditLogs || [])
      .filter((l) => (l.targetType === "company" && l.targetId === cmpId) || l.companyId === cmpId)
      .slice(-25)
      .reverse();

    sendJson(res, 200, {
      company: formatCompanyForAdmin(cmp, store),
      users: relatedUsers,
      opportunities: relatedOpportunities,
      verificationHistory: history,
      auditHistory
    });
    return true;
  }

  // POST /api/admin/companies/:id/access
  const cmpAccessMatch = pathname.match(/^\/api\/admin\/companies\/([^/]+)\/access$/);
  if (req.method === "POST" && cmpAccessMatch) {
    const cmpId = decodeURIComponent(cmpAccessMatch[1]);
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const reason = validation.normalizeText(body.reason);
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    if (!["activate", "deactivate", "restrict", "restore"].includes(action)) {
      sendJson(res, 400, { error: "Select activate, deactivate, restrict, or restore." });
      return true;
    }
    if (reason.length < 5) {
      sendJson(res, 400, { error: "Provide a clear reason (at least 5 characters) for company access changes." });
      return true;
    }
    if (!requireReAuth(currentUser, confirmPassword, res)) {
      return true;
    }

    const cmp = store.companies.find((c) => c.id === cmpId);
    if (!cmp) {
      sendJson(res, 404, { error: "Company record not found." });
      return true;
    }

    const isActive = ["activate", "restore"].includes(action);
    const now = new Date().toISOString();
    cmp.isActive = isActive;
    cmp.restrictedReason = isActive ? null : reason;
    cmp.lastReviewedAt = now;
    cmp.lastReviewedBy = currentUser.id;

    store.users
      .filter((u) => u.role === "company" && u.companyId === cmp.id)
      .forEach((cu) => {
        cu.isActive = isActive;
        cu.restrictedReason = isActive ? null : reason;
        notifyTargetUser(store, cu, {
          type: "account_access",
          title: `Company account ${action}d`,
          message: reason,
          targetView: "overview",
          targetId: cmp.id
        });
      });

    appendAuditLog(store, {
      actorUserId: currentUser.id,
      actorRole: "admin",
      actorName: getUserDisplayName(currentUser),
      action: `company.${action}`,
      targetType: "company",
      targetId: cmp.id,
      targetLabel: cmp.name,
      companyId: cmp.id,
      reason,
      result: "success",
      metadata: { isActive },
      ipAddress: clientIp
    });

    storeLib.writeStore(store);
    const pastTenseMap = {
      activate: "activated",
      deactivate: "deactivated",
      restrict: "restricted",
      restore: "restored"
    };
    sendJson(res, 200, {
      message: `Company ${cmp.name} ${pastTenseMap[action] || `${action}ed`}.`,
      company: formatCompanyForAdmin(cmp, store)
    });
    return true;
  }

  // GET /api/admin/opportunities & /api/admin/opportunities/:id
  if (req.method === "GET" && pathname === "/api/admin/opportunities") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const typeFilter = (urlObj.searchParams.get("type") || "").trim().toLowerCase();
    const approvalFilter = (urlObj.searchParams.get("approval") || "").trim().toLowerCase();
    const statusFilter = (urlObj.searchParams.get("status") || "").trim().toLowerCase();
    const audienceFilter = (urlObj.searchParams.get("audience") || "").trim().toLowerCase();

    const opportunities = store.opportunities
      .map((o) => formatOpportunityForAdmin(o, store))
      .filter((o) => {
        if (typeFilter && o.type.toLowerCase() !== typeFilter) return false;
        if (approvalFilter && o.institutionApprovalStatus.toLowerCase() !== approvalFilter) return false;
        if (statusFilter && o.effectiveStatus.toLowerCase() !== statusFilter) return false;
        if (audienceFilter && !o.audience.some((a) => a.toLowerCase() === audienceFilter)) return false;
        if (q) {
          const hay = [o.title, o.companyName, o.institutionName, o.type, o.id].join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

    sendJson(res, 200, { opportunities });
    return true;
  }

  const oppDetailMatch = pathname.match(/^\/api\/admin\/opportunities\/([^/]+)$/);
  if (req.method === "GET" && oppDetailMatch) {
    const oppId = decodeURIComponent(oppDetailMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity record not found." });
      return true;
    }
    const relatedApps = store.applications
      .filter((a) => a.opportunityId === oppId)
      .map((a) => {
        const stu = store.users.find((u) => u.id === a.studentId);
        return {
          id: a.id,
          studentName: stu ? stu.fullName || "Student" : "Student",
          department: stu ? stu.department || "" : "",
          status: a.status,
          submittedAt: a.submittedAt || a.createdAt
        };
      });
    sendJson(res, 200, {
      opportunity: formatOpportunityForAdmin(opp, store),
      statusHistory: Array.isArray(opp.statusHistory) ? opp.statusHistory : [],
      applications: relatedApps
    });
    return true;
  }

  // POST /api/admin/opportunities/:id/intervene — Safety intervention ONLY (cannot bypass institution approval)
  const oppInterveneMatch = pathname.match(/^\/api\/admin\/opportunities\/([^/]+)\/intervene$/);
  if (req.method === "POST" && oppInterveneMatch) {
    const oppId = decodeURIComponent(oppInterveneMatch[1]);
    const body = await readJsonBody(req);
    const action = validation.normalizeText(body.action).toLowerCase();
    const reason = validation.normalizeText(body.reason);
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";

    if (!["pause", "withdraw", "close"].includes(action)) {
      sendJson(res, 400, {
        error: "Platform Admin intervention supports pausing, withdrawing, or closing an opportunity. Institutional review decisions cannot be bypassed or overwritten."
      });
      return true;
    }
    if (reason.length < 5) {
      sendJson(res, 400, { error: "Provide a clear reason (at least 5 characters) for this administrative intervention." });
      return true;
    }
    if (!requireReAuth(currentUser, confirmPassword, res)) {
      return true;
    }

    const opp = store.opportunities.find((o) => o.id === oppId);
    if (!opp) {
      sendJson(res, 404, { error: "Opportunity record not found." });
      return true;
    }

    const statusMap = { pause: "Paused", withdraw: "Withdrawn", close: "Closed" };
    const nextStatus = statusMap[action];
    const now = new Date().toISOString();
    opp.status = nextStatus;
    opp.adminInterventionReason = reason;
    opp.updatedAt = now;
    if (action === "withdraw" || action === "close") {
      opp.isActive = false;
    }
    opp.statusHistory = Array.isArray(opp.statusHistory) ? opp.statusHistory : [];
    opp.statusHistory.push({
      approvalStatus: opp.institutionApprovalStatus,
      status: nextStatus,
      note: `Platform Admin intervention (${nextStatus}): ${reason}`,
      actorUserId: currentUser.id,
      actorRole: "admin",
      actorName: getUserDisplayName(currentUser),
      createdAt: now
    });

    appendAuditLog(store, {
      actorUserId: currentUser.id,
      actorRole: "admin",
      actorName: getUserDisplayName(currentUser),
      action: `opportunity.admin_${action}`,
      targetType: "opportunity",
      targetId: opp.id,
      targetLabel: opp.title,
      institutionId: opp.institutionId,
      companyId: opp.companyId,
      reason,
      result: "success",
      metadata: {
        status: nextStatus,
        institutionApprovalStatus: opp.institutionApprovalStatus
      },
      ipAddress: clientIp
    });

    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: `Opportunity status updated to ${nextStatus} and logged in audit history.`,
      opportunity: formatOpportunityForAdmin(opp, store)
    });
    return true;
  }

  // GET /api/admin/applications-placements
  if (req.method === "GET" && pathname === "/api/admin/applications-placements") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const statusFilter = (urlObj.searchParams.get("status") || "").trim().toLowerCase();

    const applications = store.applications
      .map((a) => {
        const stu = store.users.find((u) => u.id === a.studentId);
        const opp = store.opportunities.find((o) => o.id === a.opportunityId);
        const inst = store.institutes.find((i) => i.id === a.institutionId);
        const cmp = store.companies.find((c) => c.id === a.companyId);
        return {
          id: a.id,
          opportunityId: a.opportunityId,
          opportunityTitle: opp ? opp.title : a.opportunityTitle || "Opportunity",
          opportunityType: opp ? opp.type : "",
          studentName: stu ? stu.fullName || "Student" : "Student",
          department: stu ? stu.department || "" : "",
          institutionId: a.institutionId,
          institutionName: inst ? inst.name : "",
          companyId: a.companyId,
          companyName: cmp ? cmp.name : "",
          status: a.status,
          interviewStage: a.interviewStage || null,
          submittedAt: a.submittedAt || a.createdAt,
          updatedAt: a.updatedAt || a.submittedAt || a.createdAt
        };
      })
      .filter((a) => {
        if (statusFilter && a.status.toLowerCase() !== statusFilter) return false;
        if (q) {
          const hay = [a.studentName, a.opportunityTitle, a.companyName, a.institutionName, a.department]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));

    const internships = store.internships
      .map((it) => {
        const stu = store.users.find((u) => u.id === it.studentId);
        const inst = store.institutes.find((i) => i.id === it.institutionId);
        const cmp = store.companies.find((c) => c.id === it.companyId);
        return {
          id: it.id,
          title: it.title,
          studentName: stu ? stu.fullName || "Student" : "Student",
          department: stu ? stu.department || "" : "",
          institutionId: it.institutionId,
          institutionName: inst ? inst.name : "",
          companyId: it.companyId,
          companyName: cmp ? cmp.name : "",
          deliveryMode: it.deliveryMode || "",
          startDate: it.startDate || null,
          endDate: it.endDate || null,
          mentorName: it.mentorName || null,
          mentorTitle: it.mentorTitle || null,
          progressStatus: it.progressStatus || "Active",
          completedAt: it.completedAt || null,
          updatedAt: it.updatedAt || it.createdAt
        };
      })
      .filter((it) => {
        if (!q) return true;
        return [it.title, it.studentName, it.companyName, it.institutionName].join(" ").toLowerCase().includes(q);
      });

    const trainings = store.trainings
      .map((t) => {
        const inst = store.institutes.find((i) => i.id === t.institutionId);
        const cmp = store.companies.find((c) => c.id === t.companyId);
        const regs = store.trainingRegistrations.filter((r) => r.trainingId === t.id);
        const activeRegs = regs.filter((r) => r.status !== "Cancelled").length;
        const completedRegs = regs.filter((r) => r.status === "Completed").length;
        return {
          id: t.id,
          title: t.title,
          programType: t.programType || "Training",
          companyId: t.companyId,
          companyName: cmp ? cmp.name : t.companyName || "",
          institutionId: t.institutionId,
          institutionName: inst ? inst.name : "",
          audience: Array.isArray(t.audience) ? t.audience : ["student"],
          deliveryMode: t.deliveryMode || "",
          isPaid: Boolean(t.isPaid),
          price: t.price ?? 0,
          currency: t.currency || "INR",
          capacity: t.capacity ?? null,
          registeredCount: activeRegs,
          completedCount: completedRegs,
          institutionApprovalStatus: t.institutionApprovalStatus || "Pending",
          programStatus: t.programStatus || "Upcoming",
          startDate: t.startDate || null,
          endDate: t.endDate || null
        };
      })
      .filter((t) => {
        if (!q) return true;
        return [t.title, t.companyName, t.institutionName, t.programType].join(" ").toLowerCase().includes(q);
      });

    sendJson(res, 200, { applications, internships, trainings });
    return true;
  }

  // GET /api/admin/events-collaborations
  if (req.method === "GET" && pathname === "/api/admin/events-collaborations") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const statusFilter = (urlObj.searchParams.get("status") || "").trim().toLowerCase();

    const events = store.events
      .map((e) => {
        const inst = store.institutes.find((i) => i.id === e.institutionId);
        const cmp = store.companies.find((c) => c.id === e.companyId);
        const rep = e.representativeInfo && typeof e.representativeInfo === "object"
          ? {
              name: e.representativeInfo.name || "",
              title: e.representativeInfo.title || "",
              expertise: e.representativeInfo.expertise || "",
              experience: e.representativeInfo.experience || "",
              biography: e.representativeInfo.biography || ""
            }
          : null;
        return {
          id: e.id,
          title: e.title,
          topic: e.topic || "",
          eventType: e.eventType || "",
          institutionId: e.institutionId,
          institutionName: inst ? inst.name : e.institutionName || "",
          companyId: e.companyId,
          companyName: cmp ? cmp.name : e.companyName || "",
          eventDate: e.eventDate,
          startTime: e.startTime,
          endTime: e.endTime || "",
          timezone: e.timezone || "UTC",
          deliveryMode: e.deliveryMode,
          intendedAudience: e.intendedAudience || "",
          requestStatus: e.requestStatus || "Pending",
          companyResponseNote: e.companyResponseNote || null,
          representativeInfo: rep,
          statusHistory: Array.isArray(e.statusHistory) ? e.statusHistory : [],
          createdAt: e.createdAt
        };
      })
      .filter((e) => {
        if (statusFilter && e.requestStatus.toLowerCase() !== statusFilter) return false;
        if (!q) return true;
        return [e.title, e.topic, e.institutionName, e.companyName, e.eventType].join(" ").toLowerCase().includes(q);
      });

    const collaborations = store.facultyCollaborations
      .map((c) => {
        const inst = store.institutes.find((i) => i.id === c.institutionId);
        const cmp = store.companies.find((c2) => c2.id === c.companyId);
        const fac = store.users.find((u) => u.id === c.facultyUserId);
        return {
          id: c.id,
          title: c.title,
          collaborationType: c.collaborationType,
          initiatedByRole: c.initiatedByRole,
          facultyName: fac ? fac.fullName || "Faculty Member" : "Faculty Member",
          department: fac ? fac.department || "" : "",
          institutionId: c.institutionId,
          institutionName: inst ? inst.name : "",
          companyId: c.companyId,
          companyName: cmp ? cmp.name : "",
          proposedStartDate: c.proposedStartDate || null,
          proposedEndDate: c.proposedEndDate || null,
          status: c.status || "Pending",
          statusHistory: Array.isArray(c.statusHistory) ? c.statusHistory : [],
          createdAt: c.createdAt
        };
      })
      .filter((c) => {
        if (statusFilter && c.status.toLowerCase() !== statusFilter) return false;
        if (!q) return true;
        return [c.title, c.collaborationType, c.facultyName, c.companyName, c.institutionName]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });

    sendJson(res, 200, { events, collaborations });
    return true;
  }

  // GET /api/admin/documents — Permissioned governance metadata only (no raw private file download/exposure)
  if (req.method === "GET" && pathname === "/api/admin/documents") {
    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const statusFilter = (urlObj.searchParams.get("status") || "").trim().toLowerCase();

    const docRecords = store.studentDocuments.map((d) => {
      const inst = store.institutes.find((i) => i.id === d.institutionId);
      const stu = store.users.find((u) => u.id === d.studentId);
      return {
        id: d.id,
        recordKind: "Student Document",
        documentType: d.documentType,
        title: d.title,
        ownerLabel: stu ? `${stu.fullName || "Student"} (Student)` : "Student",
        institutionId: d.institutionId,
        institutionName: inst ? inst.name : "",
        relatedRecord: d.documentType,
        verificationState: d.status,
        accessPermission: "Institution verification & applicant-shared recruiters only (Admin metadata-only)",
        fileAccessAllowed: false,
        updatedAt: d.updatedAt || d.uploadedAt
      };
    });

    const skillRecords = store.studentSkills.map((s) => {
      const inst = store.institutes.find((i) => i.id === s.institutionId);
      const stu = store.users.find((u) => u.id === s.studentId);
      return {
        id: s.id,
        recordKind: "Skill Certificate",
        documentType: s.skillName,
        title: s.certificateTitle,
        ownerLabel: stu ? `${stu.fullName || "Student"} (Student)` : "Student",
        institutionId: s.institutionId,
        institutionName: inst ? inst.name : "",
        relatedRecord: `Issuer: ${s.issuer}`,
        verificationState: s.verificationStatus,
        accessPermission: "Institution verification & portfolio visibility policy (Admin metadata-only)",
        fileAccessAllowed: false,
        updatedAt: s.updatedAt || s.createdAt
      };
    });

    const records = [...docRecords, ...skillRecords]
      .filter((r) => {
        if (statusFilter && r.verificationState.toLowerCase() !== statusFilter) return false;
        if (!q) return true;
        return [r.title, r.documentType, r.ownerLabel, r.institutionName, r.relatedRecord]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));

    sendJson(res, 200, {
      policyNotice:
        "Least-privilege document governance: Platform Admins can inspect verification states and access policies for compliance oversight, while raw student transcripts, resumes, and certificates remain restricted to the owning student, their verifying institution, and explicitly shared recruiters.",
      records
    });
    return true;
  }

  // GET /api/admin/audit-logs
  if (req.method === "GET" && pathname === "/api/admin/audit-logs") {
    const actorFilter = (urlObj.searchParams.get("actor") || "").trim().toLowerCase();
    const actionFilter = (urlObj.searchParams.get("action") || "").trim().toLowerCase();
    const targetUserFilter = (urlObj.searchParams.get("targetUser") || "").trim().toLowerCase();
    const orgFilter = (urlObj.searchParams.get("org") || "").trim().toLowerCase();
    const period = urlObj.searchParams.get("period") || "all";
    const fromDate = urlObj.searchParams.get("fromDate") || "";
    const toDate = urlObj.searchParams.get("toDate") || "";
    const bounds = getPeriodBounds(period, fromDate, toDate);

    const rows = (store.auditLogs || [])
      .filter((l) => {
        if (!isWithinBounds(l.createdAt, bounds)) return false;
        if (actorFilter) {
          const actorHay = [l.actorUserId || "", l.actorRole || "", l.actorName || ""].join(" ").toLowerCase();
          if (!actorHay.includes(actorFilter)) return false;
        }
        if (actionFilter && !(l.action || "").toLowerCase().includes(actionFilter)) return false;
        if (targetUserFilter) {
          const targetHay = [l.targetId || "", l.targetLabel || "", l.targetType || ""].join(" ").toLowerCase();
          if (!targetHay.includes(targetUserFilter)) return false;
        }
        if (orgFilter) {
          const inst = l.institutionId ? store.institutes.find((i) => i.id === l.institutionId) : null;
          const cmp = l.companyId ? store.companies.find((c) => c.id === l.companyId) : null;
          const orgHay = [
            l.institutionId || "",
            l.companyId || "",
            inst ? inst.name : "",
            cmp ? cmp.name : "",
            l.targetLabel || ""
          ]
            .join(" ")
            .toLowerCase();
          if (!orgHay.includes(orgFilter)) return false;
        }
        return true;
      })
      .slice()
      .reverse()
      .slice(0, 200);

    sendJson(res, 200, { auditLogs: rows, immutable: true });
    return true;
  }

  // GET /api/admin/reports
  if (req.method === "GET" && pathname === "/api/admin/reports") {
    sendJson(res, 200, buildReportsData(store, urlObj.searchParams));
    return true;
  }

  // GET & POST /api/admin/notifications
  if (req.method === "GET" && pathname === "/api/admin/notifications") {
    const notifications = buildAdminNotifications(store, currentUser.id);
    sendJson(res, 200, {
      notifications,
      unreadCount: notifications.filter((n) => !n.isRead).length
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/admin/notifications/read-all") {
    store.notifications.forEach((n) => {
      if (n.userId === currentUser.id) n.isRead = true;
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  const notifReadMatch = pathname.match(/^\/api\/admin\/notifications\/([^/]+)\/read$/);
  if (req.method === "POST" && notifReadMatch) {
    const nid = decodeURIComponent(notifReadMatch[1]);
    const note = store.notifications.find((n) => n.id === nid && n.userId === currentUser.id);
    if (note) {
      note.isRead = true;
      storeLib.writeStore(store);
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

module.exports = {
  handleAdminApi,
  appendAuditLog,
  notifyAllAdmins,
  getClientIp
};
