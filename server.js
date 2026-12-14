"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const catalog = require("./server/catalog");
const validation = require("./shared/validation");
const storeLib = require("./server/store");
const studentService = require("./server/student-service");
const facultyService = require("./server/faculty-service");
const companyService = require("./server/company-service");
const instituteService = require("./server/institute-service");
const adminService = require("./server/admin-service");

const ROOT_DIR = __dirname;
const SESSION_COOKIE = "portal_session";
const ALLOWED_DECISIONS = new Set(["Verified", "Needs correction", "Rejected"]);

const STATIC_MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon"
};

const ALLOWED_STATIC_PATHS = new Set([
  "/",
  "/index.html",
  "/register.html",
  "/login.html",
  "/portal.html",
  "/student.html",
  "/faculty.html",
  "/company.html",
  "/institute.html",
  "/admin.html",
  "/portfolio.html",
  "/styles/tokens.css",
  "/styles/base.css",
  "/styles/components.css",
  "/styles/landing.css",
  "/styles/auth.css",
  "/styles/student.css",
  "/styles/faculty.css",
  "/styles/company.css",
  "/styles/institute.css",
  "/styles/admin.css",
  "/scripts/main.js",
  "/scripts/api-client.js",
  "/scripts/register.js",
  "/scripts/login.js",
  "/scripts/portal.js",
  "/scripts/student.js",
  "/scripts/faculty.js",
  "/scripts/company.js",
  "/scripts/institute.js",
  "/scripts/admin.js",
  "/scripts/portfolio.js",
  "/shared/validation.js",
  "/shared/account-settings.js"
]);

function sendJson(res, statusCode, payload, extraHeaders) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(extraHeaders || {})
  });
  res.end(body);
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const cookies = {};
  header.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  });
  return cookies;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 64 * 1024) {
        reject(Object.assign(new Error("Payload too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function getAuthenticatedUser(req, store) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = storeLib.verifySessionToken(token);
  if (!session) return null;
  const user = store.users.find((u) => u.id === session.uid && u.isActive !== false);
  return user || null;
}

function getApprovedInstitutes(store) {
  return store.institutes.filter(
    (inst) => inst.isActive === true && inst.verificationStatus === "Verified"
  );
}

function evaluateRosterMatch(targetUser, institute, rosterRecords) {
  const instRoster = rosterRecords.filter((r) => r.institutionId === institute.id);
  if (instRoster.length === 0) {
    return {
      integrationConnected: false,
      matchStatus: "Manual review required",
      canBulkVerify: false,
      reason: "No institutional roster or directory integration is connected."
    };
  }

  const targetEmail = (targetUser.email || "").toLowerCase();
  const targetName = (targetUser.fullName || "").toLowerCase();

  if (targetUser.role === "student") {
    const roll = (targetUser.enrollmentNumber || "").toUpperCase();
    const byRoll = instRoster.find(
      (r) => r.role === "student" && (r.enrollmentNumber || "").toUpperCase() === roll
    );
    if (!byRoll) {
      return {
        integrationConnected: true,
        matchStatus: "Manual review required",
        canBulkVerify: false,
        reason: "Roll or enrollment number not found in connected institutional roster."
      };
    }
    const emailMatches = !byRoll.email || byRoll.email.toLowerCase() === targetEmail;
    const deptMatches =
      !byRoll.department ||
      byRoll.department.toLowerCase() === (targetUser.department || "").toLowerCase();
    const nameMatches =
      !byRoll.fullName || byRoll.fullName.toLowerCase() === targetName;

    if (emailMatches && deptMatches && nameMatches) {
      return {
        integrationConnected: true,
        matchStatus: "Matched",
        canBulkVerify: true,
        reason: "Matches institutional roster record (enrollment number, name, department, and email)."
      };
    }
    return {
      integrationConnected: true,
      matchStatus: "Conflict",
      canBulkVerify: false,
      reason: "Enrollment number exists in roster, but name, department, or email conflicts."
    };
  }

  if (targetUser.role === "faculty") {
    const byEmail = instRoster.find(
      (r) => r.role === "faculty" && (r.email || "").toLowerCase() === targetEmail
    );
    if (!byEmail) {
      return {
        integrationConnected: true,
        matchStatus: "Manual review required",
        canBulkVerify: false,
        reason: "Institutional email not found in connected faculty directory."
      };
    }
    const deptMatches =
      !byEmail.department ||
      byEmail.department.toLowerCase() === (targetUser.department || "").toLowerCase();
    const nameMatches =
      !byEmail.fullName || byEmail.fullName.toLowerCase() === targetName;
    if (deptMatches && nameMatches) {
      return {
        integrationConnected: true,
        matchStatus: "Matched",
        canBulkVerify: true,
        reason: "Matches institutional faculty directory (email, name, and department)."
      };
    }
    return {
      integrationConnected: true,
      matchStatus: "Conflict",
      canBulkVerify: false,
      reason: "Faculty directory email matches, but name or department conflicts."
    };
  }

  return {
    integrationConnected: true,
    matchStatus: "Manual review required",
    canBulkVerify: false,
    reason: "Unsupported role for roster matching."
  };
}

function handleStatic(req, res, pathname) {
  const normalizedPath = pathname === "/" ? "/index.html" : pathname;
  if (!ALLOWED_STATIC_PATHS.has(normalizedPath)) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  const absPath = path.join(ROOT_DIR, normalizedPath.slice(1));
  const ext = path.extname(absPath);
  const contentType = STATIC_MIME[ext] || "application/octet-stream";
  fs.readFile(absPath, (err, data) => {
    if (err) {
      sendJson(res, 404, { error: "File not found" });
      return;
    }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(data);
  });
}

async function handleApi(req, res, rawPathname, urlObj) {
  const pathname = rawPathname.startsWith("/api/v1/")
    ? `/api/${rawPathname.slice("/api/v1/".length)}`
    : rawPathname;
  const store = storeLib.readStore();

  if (req.method === "GET" && pathname === "/api/catalog") {
    sendJson(res, 200, {
      studyYears: catalog.STUDY_YEARS,
      departments: catalog.DEFAULT_DEPARTMENTS,
      courses: catalog.DEFAULT_COURSES,
      facultyDesignations: catalog.FACULTY_DESIGNATIONS,
      verificationStatuses: catalog.VERIFICATION_STATUSES,
      documentStatuses: catalog.DOCUMENT_STATUSES,
      certificateStatuses: catalog.CERTIFICATE_STATUSES,
      documentTypes: catalog.DOCUMENT_TYPES,
      applicationStatuses: catalog.APPLICATION_STATUSES,
      opportunityTypes: catalog.OPPORTUNITY_TYPES,
      deliveryModes: catalog.DELIVERY_MODES,
      eventTypes: catalog.EVENT_TYPES,
      collaborationTypes: catalog.COLLABORATION_TYPES,
      facultyCollaborationInterests: catalog.FACULTY_COLLABORATION_INTERESTS,
      internshipProgressStatuses: catalog.INTERNSHIP_PROGRESS_STATUSES,
      trainingCategories: catalog.TRAINING_CATEGORIES,
      backlogRules: catalog.BACKLOG_RULES,
      proficiencyLevels: catalog.PROFICIENCY_LEVELS,
      currencies: catalog.CURRENCIES,
      uploadConfig: catalog.UPLOAD_CONFIG
    });
    return;
  }

  if (req.method === "GET" && pathname === "/api/institutes/approved") {
    const approved = getApprovedInstitutes(store).map((inst) => ({
      id: inst.id,
      name: inst.name,
      rollNumberRule: inst.rollNumberRule || null
    }));
    sendJson(res, 200, { institutes: approved });
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/register") {
    const body = await readJsonBody(req);
    const approvedInstitutes = getApprovedInstitutes(store);
    const result = validation.validateRegistrationPayload(body, {
      approvedInstitutes,
      requirePasswordConfirm: true
    });

    if (!result.valid) {
      sendJson(res, 400, {
        error: result.errors._form || "Please correct the highlighted registration fields.",
        errors: result.errors
      });
      return;
    }

    const s = result.sanitized;

    // Enforce global unique email
    const existingEmail = store.users.find((u) => u.email.toLowerCase() === s.email.toLowerCase());
    if (existingEmail) {
      sendJson(res, 409, {
        error: "An account with this email address already exists.",
        errors: { email: "An account with this email address already exists." }
      });
      return;
    }

    // Role-specific uniqueness checks
    if (s.role === "student") {
      const duplicateRoll = store.users.find(
        (u) =>
          u.role === "student" &&
          u.institutionId === s.institutionId &&
          (u.enrollmentNumber || "").toUpperCase() === s.enrollmentNumber.toUpperCase()
      );
      if (duplicateRoll) {
        sendJson(res, 409, {
          error: "This roll or enrollment number is already registered for the selected institution.",
          errors: {
            enrollmentNumber:
              "This roll or enrollment number is already registered for the selected institution."
          }
        });
        return;
      }
    }

    if (s.role === "institution") {
      const duplicateInst = store.institutes.find(
        (inst) => inst.name.toLowerCase() === s.institutionName.toLowerCase()
      );
      if (duplicateInst) {
        sendJson(res, 409, {
          error: "An institution with this name is already registered.",
          errors: { institutionName: "An institution with this name is already registered." }
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const passwordHash = storeLib.hashPassword(s.password);
    const userId = storeLib.generateId("usr");

    // System-controlled pending state. Users can never set verificationStatus.
    const baseUser = {
      id: userId,
      role: s.role,
      email: s.email,
      passwordHash,
      verificationStatus: "Pending verification",
      isActive: true,
      createdAt: now
    };

    if (s.role === "student") {
      Object.assign(baseUser, {
        fullName: s.fullName,
        phone: s.phone,
        institutionId: s.institutionId,
        institutionName: s.institutionName,
        department: s.department,
        program: s.program,
        studyYear: s.studyYear,
        enrollmentNumber: s.enrollmentNumber
      });
    } else if (s.role === "faculty") {
      Object.assign(baseUser, {
        fullName: s.fullName,
        phone: s.phone || "",
        institutionId: s.institutionId,
        institutionName: s.institutionName,
        department: s.department,
        designation: s.designation
      });
    } else if (s.role === "company") {
      const companyId = storeLib.generateId("cmp");
      store.companies.push({
        id: companyId,
        name: s.companyName,
        officialEmail: s.email,
        businessDetails: s.businessDetails,
        industry: s.industry || "",
        location: s.location || "",
        website: s.website || "",
        verificationStatus: "Pending verification",
        isActive: true,
        createdByUserId: userId,
        createdAt: now
      });
      Object.assign(baseUser, {
        companyId,
        companyName: s.companyName,
        recruiterName: s.recruiterName,
        recruiterRole: s.recruiterRole,
        recruiterPhone: s.recruiterPhone
      });
    } else if (s.role === "institution") {
      const institutionId = storeLib.generateId("inst");
      store.institutes.push({
        id: institutionId,
        name: s.institutionName,
        officialEmail: s.email,
        officeContact: s.officeDetails || "",
        website: "",
        city: "",
        rollNumberRule: null,
        verificationStatus: "Pending verification",
        isActive: true,
        createdByUserId: userId,
        createdAt: now
      });
      Object.assign(baseUser, {
        institutionId,
        institutionName: s.institutionName,
        ...(s.fullName ? { fullName: s.fullName } : {}),
        ...(s.phone ? { phone: s.phone } : {}),
        ...(s.officeDetails ? { officeDetails: s.officeDetails } : {}),
        ...(s.staffDesignation ? { staffDesignation: s.staffDesignation } : {})
      });
    }

    store.users.push(baseUser);
    storeLib.writeStore(store);

    sendJson(res, 201, {
      message:
        "Registration submitted. Your account is pending verification by the authorized reviewer.",
      user: storeLib.sanitizeUser(baseUser)
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    const body = await readJsonBody(req);
    const emailCheck = validation.validateEmail(body.email, "Email address");
    const password = typeof body.password === "string" ? body.password : "";

    if (!emailCheck.valid || !password) {
      sendJson(res, 400, {
        error: "Enter a valid email address and password.",
        errors: {
          ...(emailCheck.valid ? {} : { email: emailCheck.error }),
          ...(password ? {} : { password: "Password is required." })
        }
      });
      return;
    }

    const matchedUser = store.users.find(
      (u) => u.email.toLowerCase() === emailCheck.value
    );
    const clientIp = adminService.getClientIp(req);
    if (!matchedUser || !storeLib.verifyPassword(password, matchedUser.passwordHash)) {
      const targetRole = matchedUser ? matchedUser.role : "unknown";
      adminService.appendAuditLog(store, {
        actorUserId: matchedUser ? matchedUser.id : null,
        actorRole: targetRole,
        actorName: emailCheck.value,
        action: "auth.login_failed",
        targetType: "user",
        targetId: matchedUser ? matchedUser.id : null,
        targetLabel: emailCheck.value,
        reason: "Invalid credentials supplied at login",
        result: "failed",
        metadata: { targetRole, email: emailCheck.value },
        ipAddress: clientIp
      });
      if (matchedUser && matchedUser.role === "admin") {
        adminService.notifyAllAdmins(store, {
          type: "security_alert",
          title: "Failed Platform Admin sign-in attempt",
          message: `An invalid password was submitted for administrator account ${matchedUser.email}.`,
          targetView: "audit-log",
          targetId: matchedUser.id
        });
      }
      storeLib.writeStore(store);
      sendJson(res, 401, { error: "Invalid email address or password." });
      return;
    }

    if (matchedUser.isActive === false) {
      adminService.appendAuditLog(store, {
        actorUserId: matchedUser.id,
        actorRole: matchedUser.role,
        actorName: matchedUser.email,
        action: "auth.login_blocked",
        targetType: "user",
        targetId: matchedUser.id,
        targetLabel: matchedUser.email,
        reason: matchedUser.restrictedReason || "Account restricted or deactivated",
        result: "blocked",
        ipAddress: clientIp
      });
      storeLib.writeStore(store);
      sendJson(res, 403, {
        error: `Your account has been restricted or deactivated. ${matchedUser.restrictedReason || "Contact Platform Admin."}`
      });
      return;
    }

    const user = matchedUser;
    if (user.role === "admin") {
      adminService.appendAuditLog(store, {
        actorUserId: user.id,
        actorRole: "admin",
        actorName: user.fullName || user.email,
        action: "auth.login_success",
        targetType: "user",
        targetId: user.id,
        targetLabel: user.email,
        reason: "Platform Admin authenticated",
        result: "success",
        ipAddress: clientIp
      });
      storeLib.writeStore(store);
    }

    const token = storeLib.createSessionToken(user.id, user.role);
    sendJson(
      res,
      200,
      { user: storeLib.sanitizeUser(user) },
      {
        "Set-Cookie": `${SESSION_COOKIE}=${encodeURIComponent(
          token
        )}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
      }
    );
    return;
  }

  if (req.method === "POST" && pathname === "/api/auth/logout") {
    sendJson(
      res,
      200,
      { ok: true },
      {
        "Set-Cookie": `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
      }
    );
    return;
  }

  if (req.method === "GET" && pathname === "/api/auth/me") {
    const user = getAuthenticatedUser(req, store);
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    const history = store.verificationHistory
      .filter((h) => h.targetUserId === user.id)
      .slice(-10)
      .reverse();
    sendJson(res, 200, {
      user: storeLib.sanitizeUser(user),
      verificationHistory: history
    });
    return;
  }

  // Platform Admin Verification Queue (Institutes & Companies only)
  if (req.method === "GET" && pathname === "/api/admin/verification-queue") {
    const user = getAuthenticatedUser(req, store);
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    if (user.role !== "admin") {
      sendJson(res, 403, {
        error: "Only a Platform Admin can review institute and company accounts."
      });
      return;
    }

    const instituteQueue = store.institutes
      .filter(
        (inst) =>
          inst.verificationStatus === "Pending verification" ||
          inst.verificationStatus === "Needs correction"
      )
      .map((inst) => {
        const staff = store.users.find((u) => u.id === inst.createdByUserId);
        return {
          targetType: "institute",
          targetId: inst.id,
          targetUserId: staff ? staff.id : null,
          name: inst.name,
          officialEmail: inst.officialEmail,
          verificationStatus: inst.verificationStatus,
          createdAt: inst.createdAt
        };
      });

    const companyQueue = store.companies
      .filter(
        (cmp) =>
          cmp.verificationStatus === "Pending verification" ||
          cmp.verificationStatus === "Needs correction"
      )
      .map((cmp) => {
        const recruiter = store.users.find((u) => u.id === cmp.createdByUserId);
        return {
          targetType: "company",
          targetId: cmp.id,
          targetUserId: recruiter ? recruiter.id : null,
          name: cmp.name,
          officialEmail: cmp.officialEmail,
          businessDetails: cmp.businessDetails,
          recruiterName: recruiter ? recruiter.recruiterName : "",
          recruiterRole: recruiter ? recruiter.recruiterRole : "",
          recruiterPhone: recruiter ? recruiter.recruiterPhone : "",
          verificationStatus: cmp.verificationStatus,
          createdAt: cmp.createdAt
        };
      });

    const history = store.verificationHistory
      .filter((h) => h.targetType === "institute" || h.targetType === "company")
      .slice(-25)
      .reverse();

    sendJson(res, 200, {
      queue: [...instituteQueue, ...companyQueue],
      history
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/admin/verify") {
    const user = getAuthenticatedUser(req, store);
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    if (user.role !== "admin") {
      sendJson(res, 403, {
        error: "Only a Platform Admin can verify institutes and companies."
      });
      return;
    }

    const body = await readJsonBody(req);
    const targetType = validation.normalizeText(body.targetType).toLowerCase();
    const targetId = validation.normalizeText(body.targetId);
    const outcome = validation.normalizeText(body.outcome);
    const reason = validation.normalizeText(body.reason);

    if (!["institute", "company"].includes(targetType) || !targetId) {
      sendJson(res, 400, { error: "Select a valid institute or company record." });
      return;
    }
    if (!ALLOWED_DECISIONS.has(outcome)) {
      sendJson(res, 400, { error: "Select a valid verification decision." });
      return;
    }
    if ((outcome === "Needs correction" || outcome === "Rejected") && reason.length < 5) {
      sendJson(res, 400, {
        error: "Provide a clear reason (at least 5 characters) when requesting correction or rejecting."
      });
      return;
    }

    if (body.confirmPassword !== undefined) {
      if (typeof body.confirmPassword !== "string" || !body.confirmPassword || !storeLib.verifyPassword(body.confirmPassword, user.passwordHash)) {
        sendJson(res, 403, { error: "Administrator password confirmation failed. Re-enter your current password." });
        return;
      }
    }

    const now = new Date().toISOString();
    const clientIp = adminService.getClientIp(req);
    if (targetType === "institute") {
      const inst = store.institutes.find((i) => i.id === targetId);
      if (!inst) {
        sendJson(res, 404, { error: "Institution record not found." });
        return;
      }
      inst.verificationStatus = outcome;
      inst.lastReviewedAt = now;
      inst.lastReviewedBy = user.id;

      const staffUsers = store.users.filter(
        (u) => u.role === "institution" && u.institutionId === inst.id
      );
      staffUsers.forEach((su) => {
        su.verificationStatus = outcome;
      });

      const finalReason = reason || "Approved by Platform Admin";
      store.verificationHistory.push({
        id: storeLib.generateId("vh"),
        targetType: "institute",
        targetId: inst.id,
        targetUserId: inst.createdByUserId,
        targetName: inst.name,
        outcome,
        reason: finalReason,
        decidedByUserId: user.id,
        decidedByName: user.fullName || user.email,
        decidedByRole: "admin",
        decidedAt: now
      });

      adminService.appendAuditLog(store, {
        actorUserId: user.id,
        actorRole: "admin",
        actorName: user.fullName || user.email,
        action: "institute.verified",
        targetType: "institute",
        targetId: inst.id,
        targetLabel: inst.name,
        institutionId: inst.id,
        reason: finalReason,
        result: "success",
        metadata: { outcome },
        ipAddress: clientIp
      });

      storeLib.writeStore(store);
      sendJson(res, 200, { ok: true, outcome, targetId: inst.id });
      return;
    }

    const cmp = store.companies.find((c) => c.id === targetId);
    if (!cmp) {
      sendJson(res, 404, { error: "Company record not found." });
      return;
    }
    cmp.verificationStatus = outcome;
    cmp.lastReviewedAt = now;
    cmp.lastReviewedBy = user.id;

    const companyUsers = store.users.filter(
      (u) => u.role === "company" && u.companyId === cmp.id
    );
    companyUsers.forEach((cu) => {
      cu.verificationStatus = outcome;
    });

    const finalCompReason = reason || "Approved by Platform Admin";
    store.verificationHistory.push({
      id: storeLib.generateId("vh"),
      targetType: "company",
      targetId: cmp.id,
      targetUserId: cmp.createdByUserId,
      targetName: cmp.name,
      outcome,
      reason: finalCompReason,
      decidedByUserId: user.id,
      decidedByName: user.fullName || user.email,
      decidedByRole: "admin",
      decidedAt: now
    });

    adminService.appendAuditLog(store, {
      actorUserId: user.id,
      actorRole: "admin",
      actorName: user.fullName || user.email,
      action: "company.verified",
      targetType: "company",
      targetId: cmp.id,
      targetLabel: cmp.name,
      companyId: cmp.id,
      reason: finalCompReason,
      result: "success",
      metadata: { outcome },
      ipAddress: clientIp
    });

    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true, outcome, targetId: cmp.id });
    return;
  }

  // Institute Verification Queue (Students & Faculty affiliated with that verified Institute only)
  if (req.method === "GET" && pathname === "/api/institute/verification-queue") {
    const user = getAuthenticatedUser(req, store);
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    if (user.role !== "institution") {
      sendJson(res, 403, {
        error: "Only authorized institute staff can review student and faculty affiliations."
      });
      return;
    }
    const institute = store.institutes.find((i) => i.id === user.institutionId);
    if (
      !institute ||
      institute.isActive !== true ||
      institute.verificationStatus !== "Verified" ||
      user.verificationStatus !== "Verified"
    ) {
      sendJson(res, 403, {
        error: "Your institute account must be verified by the Platform Admin before reviewing affiliations."
      });
      return;
    }

    const instRosterCount = store.rosterRecords.filter(
      (r) => r.institutionId === institute.id
    ).length;

    const queue = store.users
      .filter(
        (u) =>
          (u.role === "student" || u.role === "faculty") &&
          u.institutionId === institute.id &&
          (u.verificationStatus === "Pending verification" ||
            u.verificationStatus === "Needs correction")
      )
      .map((u) => {
        const match = evaluateRosterMatch(u, institute, store.rosterRecords);
        return {
          id: u.id,
          role: u.role,
          fullName: u.fullName,
          email: u.email,
          phone: u.phone || null,
          institutionId: u.institutionId,
          institutionName: institute.name,
          department: u.department,
          program: u.program || null,
          studyYear: u.studyYear || null,
          enrollmentNumber: u.enrollmentNumber || null,
          designation: u.designation || null,
          verificationStatus: u.verificationStatus,
          createdAt: u.createdAt,
          match
        };
      });

    const history = store.verificationHistory
      .filter(
        (h) =>
          (h.targetType === "student" || h.targetType === "faculty") &&
          h.institutionId === institute.id
      )
      .slice(-25)
      .reverse();

    sendJson(res, 200, {
      institute: { id: institute.id, name: institute.name },
      integration: {
        connected: instRosterCount > 0,
        message:
          instRosterCount > 0
            ? "Institutional roster records are connected for matching clear affiliations."
            : "No institutional roster or directory integration is connected. Automated matching requires that integration; records are shown in the manual-review queue."
      },
      queue,
      history
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/institute/verify") {
    const user = getAuthenticatedUser(req, store);
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    if (user.role !== "institution" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, {
        error: "Only verified institute staff can review student and faculty affiliations."
      });
      return;
    }
    const institute = store.institutes.find((i) => i.id === user.institutionId);
    if (!institute || institute.isActive !== true || institute.verificationStatus !== "Verified") {
      sendJson(res, 403, {
        error: "Your institute is not active and verified by the Platform Admin."
      });
      return;
    }

    const body = await readJsonBody(req);
    const targetUserId = validation.normalizeText(body.userId);
    const outcome = validation.normalizeText(body.outcome);
    const reason = validation.normalizeText(body.reason);

    if (!targetUserId || !ALLOWED_DECISIONS.has(outcome)) {
      sendJson(res, 400, { error: "Provide a valid target account and decision." });
      return;
    }
    if ((outcome === "Needs correction" || outcome === "Rejected") && reason.length < 5) {
      sendJson(res, 400, {
        error: "Provide a clear correction or rejection reason (at least 5 characters)."
      });
      return;
    }

    const target = store.users.find((u) => u.id === targetUserId);
    if (!target || (target.role !== "student" && target.role !== "faculty")) {
      sendJson(res, 404, { error: "Student or faculty account not found." });
      return;
    }
    if (target.institutionId !== institute.id) {
      sendJson(res, 403, {
        error: "You can only verify students and faculty affiliated with your own institution."
      });
      return;
    }

    const now = new Date().toISOString();
    target.verificationStatus = outcome;
    target.lastReviewedAt = now;
    target.lastReviewedBy = user.id;

    store.verificationHistory.push({
      id: storeLib.generateId("vh"),
      targetType: target.role,
      targetId: target.id,
      targetUserId: target.id,
      targetName: target.fullName,
      institutionId: institute.id,
      outcome,
      reason: reason || `Verified by ${institute.name} staff`,
      decidedByUserId: user.id,
      decidedByName: `${institute.name} (${user.email})`,
      decidedByRole: "institution",
      decidedAt: now
    });

    if (target.role === "student" || target.role === "faculty") {
      studentService.createNotification(store, target.id, {
        type: "verification",
        title: `Affiliation status: ${outcome}`,
        message: reason || `Reviewed by ${institute.name}.`,
        targetView: "profile",
        targetId: target.id
      });
    }

    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true, outcome, userId: target.id });
    return;
  }

  if (req.method === "POST" && pathname === "/api/institute/verify-bulk") {
    const user = getAuthenticatedUser(req, store);
    if (!user) {
      sendJson(res, 401, { error: "Authentication required." });
      return;
    }
    if (user.role !== "institution" || user.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Verified institute authorization required." });
      return;
    }
    const institute = store.institutes.find((i) => i.id === user.institutionId);
    if (!institute || institute.isActive !== true || institute.verificationStatus !== "Verified") {
      sendJson(res, 403, { error: "Active verified institute required." });
      return;
    }

    const body = await readJsonBody(req);
    const userIds = Array.isArray(body.userIds) ? body.userIds : [];
    if (userIds.length === 0) {
      sendJson(res, 400, { error: "Select at least one roster-matched account." });
      return;
    }

    const now = new Date().toISOString();
    const verifiedIds = [];
    const skipped = [];

    userIds.forEach((uid) => {
      const target = store.users.find(
        (u) =>
          u.id === uid &&
          u.institutionId === institute.id &&
          (u.role === "student" || u.role === "faculty") &&
          (u.verificationStatus === "Pending verification" ||
            u.verificationStatus === "Needs correction")
      );
      if (!target) {
        skipped.push({ id: uid, reason: "Not eligible or outside your institution." });
        return;
      }
      const match = evaluateRosterMatch(target, institute, store.rosterRecords);
      if (!match.canBulkVerify) {
        skipped.push({ id: uid, reason: match.reason });
        return;
      }
      target.verificationStatus = "Verified";
      target.lastReviewedAt = now;
      target.lastReviewedBy = user.id;
      verifiedIds.push(target.id);

      store.verificationHistory.push({
        id: storeLib.generateId("vh"),
        targetType: target.role,
        targetId: target.id,
        targetUserId: target.id,
        targetName: target.fullName,
        institutionId: institute.id,
        outcome: "Verified",
        reason: "Bulk verified via institutional roster match",
        decidedByUserId: user.id,
        decidedByName: `${user.designation || "Staff"} (${user.email})`,
        decidedByRole: "institution",
        decidedAt: now
      });

      if (target.role === "student" || target.role === "faculty") {
        studentService.createNotification(store, target.id, {
          type: "verification",
          title: "Affiliation status: Verified",
          message: "Bulk verified via institutional roster match.",
          targetView: "overview",
          targetId: target.id
        });
      }
    });

    if (verifiedIds.length === 0) {
      sendJson(res, 400, {
        error:
          "Bulk verification is only allowed for records matched against a connected institutional roster. Unmatched or conflicting records require manual review.",
        skipped
      });
      return;
    }

    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true, verifiedIds, skipped });
    return;
  }

  const currentUser = getAuthenticatedUser(req, store);
  const handledAdmin = await adminService.handleAdminApi(
    req,
    res,
    pathname,
    urlObj,
    currentUser,
    store,
    readJsonBody
  );
  if (handledAdmin) {
    return;
  }

  const handledStudent = await studentService.handleStudentApi(
    req,
    res,
    pathname,
    urlObj,
    currentUser,
    store,
    readJsonBody
  );
  if (handledStudent) {
    return;
  }

  const handledInstitute = await instituteService.handleInstituteApi(
    req,
    res,
    pathname,
    urlObj,
    currentUser,
    store,
    readJsonBody
  );
  if (handledInstitute) {
    return;
  }

  const handledCompany = await companyService.handleCompanyAndInstituteApi(
    req,
    res,
    pathname,
    urlObj,
    currentUser,
    store,
    readJsonBody
  );
  if (handledCompany) {
    return;
  }

  const handledFaculty = await facultyService.handleFacultyAndSharedApi(
    req,
    res,
    pathname,
    urlObj,
    currentUser,
    store,
    readJsonBody
  );
  if (handledFaculty) {
    return;
  }

  sendJson(res, 404, { error: "Endpoint not found." });
}

function createPortalServer() {
  return http.createServer(async (req, res) => {
    try {
      const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      const pathname = parsed.pathname;

      if (pathname.startsWith("/api/")) {
        await handleApi(req, res, pathname, parsed);
        return;
      }

      if (req.method === "GET" || req.method === "HEAD") {
        handleStatic(req, res, pathname);
        return;
      }

      sendJson(res, 405, { error: "Method not allowed" });
    } catch (err) {
      const code = err && err.statusCode ? err.statusCode : 500;
      sendJson(res, code, { error: code === 500 ? "Internal server error" : err.message });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createPortalServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`Academia-Industry Collaboration Portal listening on http://127.0.0.1:${port}`);
  });
}

module.exports = { createPortalServer };
