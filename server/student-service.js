"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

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

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(
          Object.assign(
            new Error(`Upload exceeds maximum allowed request size (${catalog.UPLOAD_CONFIG.maxFileSizeLabel}).`),
            { statusCode: 413 }
          )
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function detectFileSignature(buffer) {
  if (!buffer || buffer.length < 4) return null;
  // PDF: %PDF-
  if (buffer.slice(0, 5).toString("ascii") === "%PDF-") {
    return { ext: ".pdf", mime: "application/pdf" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: ".png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: ".jpg", mime: "image/jpeg" };
  }
  return null;
}

function validateUploadedFile(fileObj) {
  const cfg = catalog.UPLOAD_CONFIG;
  if (!fileObj || !Buffer.isBuffer(fileObj.buffer) || fileObj.buffer.length === 0) {
    return { valid: false, error: `Attach a file (${cfg.description}).` };
  }
  if (fileObj.buffer.length > cfg.maxFileSizeBytes) {
    return {
      valid: false,
      error: `File size exceeds the ${cfg.maxFileSizeLabel} limit.`
    };
  }
  const originalName = path.basename(String(fileObj.filename || "upload")).replace(/[^\w.\s-]/g, "_");
  const ext = path.extname(originalName).toLowerCase();
  if (!cfg.allowedExtensions.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file type. Allowed types: ${cfg.allowedExtensions.join(", ")}.`
    };
  }
  const declaredMime = String(fileObj.mimeType || "").toLowerCase();
  if (declaredMime && !cfg.allowedMimeTypes.includes(declaredMime)) {
    return {
      valid: false,
      error: `Unsupported file MIME type (${declaredMime}). Allowed: PDF, PNG, or JPG.`
    };
  }
  const sig = detectFileSignature(fileObj.buffer);
  if (!sig) {
    return {
      valid: false,
      error: "File contents do not match a valid PDF, PNG, or JPG document."
    };
  }
  const expectedExts = sig.ext === ".jpg" ? [".jpg", ".jpeg"] : [sig.ext];
  if (!expectedExts.includes(ext)) {
    return {
      valid: false,
      error: "File extension does not match its actual file format."
    };
  }
  return {
    valid: true,
    filename: originalName,
    mimeType: sig.mime,
    ext: sig.ext,
    sizeBytes: fileObj.buffer.length,
    buffer: fileObj.buffer
  };
}

async function parseMultipartFormData(req) {
  const contentType = String(req.headers["content-type"] || "");
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) {
    throw Object.assign(new Error("Expected multipart/form-data request."), { statusCode: 400 });
  }
  const boundary = match[1] || match[2];
  const maxRequestBytes = catalog.UPLOAD_CONFIG.maxFileSizeBytes + 512 * 1024;
  const raw = await readRawBody(req, maxRequestBytes);

  const boundaryBuf = Buffer.from(`--${boundary}`, "utf8");
  const headerSep = Buffer.from("\r\n\r\n", "utf8");
  const fields = {};
  const files = {};

  let pos = raw.indexOf(boundaryBuf);
  while (pos !== -1) {
    const start = pos + boundaryBuf.length;
    if (raw.slice(start, start + 2).toString("utf8") === "--") {
      break;
    }
    const partStart = raw[start] === 0x0d && raw[start + 1] === 0x0a ? start + 2 : start;
    const nextBoundary = raw.indexOf(boundaryBuf, partStart);
    if (nextBoundary === -1) break;

    let partEnd = nextBoundary;
    if (raw[partEnd - 2] === 0x0d && raw[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    }
    const part = raw.slice(partStart, partEnd);
    const headerEndIdx = part.indexOf(headerSep);
    if (headerEndIdx !== -1) {
      const headerStr = part.slice(0, headerEndIdx).toString("utf8");
      const bodyBuf = part.slice(headerEndIdx + headerSep.length);
      const dispMatch = headerStr.match(/content-disposition:\s*form-data;\s*([^\r\n]+)/i);
      if (dispMatch) {
        const disp = dispMatch[1];
        const nameMatch = disp.match(/name="([^"]+)"/i);
        const fileMatch = disp.match(/filename="([^"]*)"/i);
        const typeMatch = headerStr.match(/content-type:\s*([^\r\n;]+)/i);
        if (nameMatch) {
          const fieldName = nameMatch[1];
          if (fileMatch) {
            if (fileMatch[1]) {
              files[fieldName] = {
                filename: fileMatch[1],
                mimeType: typeMatch ? typeMatch[1].trim() : "",
                buffer: bodyBuf
              };
            }
          } else {
            fields[fieldName] = bodyBuf.toString("utf8");
          }
        }
      }
    }
    pos = nextBoundary;
  }

  return { fields, files };
}

function saveStudentUpload(studentId, validatedFile) {
  const dir = path.join(storeLib.getUploadsDir(), studentId);
  storeLib.ensureDir(dir);
  const storedName = `${crypto.randomUUID()}${validatedFile.ext}`;
  const targetPath = path.join(dir, storedName);
  fs.writeFileSync(targetPath, validatedFile.buffer);
  return storedName;
}

function removeStudentUpload(studentId, storedName) {
  if (!studentId || !storedName) return;
  const dir = path.resolve(storeLib.getUploadsDir(), studentId);
  const target = path.resolve(dir, storedName);
  if (!target.startsWith(dir + path.sep)) return;
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
}

function streamProtectedUpload(res, studentId, storedName, originalName, mimeType, asDownload) {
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

function createNotification(store, userId, payload) {
  if (!userId || !payload || !payload.title) return null;
  const note = {
    id: storeLib.generateId("ntf"),
    userId,
    type: payload.type || "update",
    title: payload.title,
    message: payload.message || "",
    targetView: payload.targetView || "overview",
    targetId: payload.targetId || null,
    isRead: false,
    createdAt: new Date().toISOString()
  };
  store.notifications.push(note);
  return note;
}

function buildDefaultProfile(userId) {
  return {
    userId,
    headline: "",
    bio: "",
    city: "",
    availability: "",
    cgpa: null,
    cgpaNotApplicable: false,
    educationNotApplicable: false,
    interests: [],
    preferredRoles: [],
    preferredLocations: [],
    preferredModes: [],
    linkedinUrl: "",
    githubUrl: "",
    education: [],
    experienceAndProjects: [],
    achievements: [],
    portfolioSettings: {
      visibility: "institution",
      shareToken: null,
      showContact: false,
      showEducation: true,
      showProjects: true,
      showInternships: true,
      showTrainings: true,
      showAchievements: true
    },
    updatedAt: null
  };
}

function getStudentProfile(store, userId) {
  const existing = store.studentProfiles.find((p) => p.userId === userId);
  const base = buildDefaultProfile(userId);
  if (!existing) return base;
  return {
    ...base,
    ...existing,
    portfolioSettings: {
      ...base.portfolioSettings,
      ...(existing.portfolioSettings || {})
    }
  };
}

function upsertStudentProfile(store, userId, updater) {
  let idx = store.studentProfiles.findIndex((p) => p.userId === userId);
  const current = getStudentProfile(store, userId);
  const updated = updater(current);
  updated.updatedAt = new Date().toISOString();
  if (idx === -1) {
    store.studentProfiles.push(updated);
  } else {
    store.studentProfiles[idx] = updated;
  }
  return updated;
}

function parseDeadlineEndMs(dateStr) {
  if (!dateStr) return null;
  const clean = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return Date.parse(`${clean}T23:59:59.999Z`);
  }
  const ms = Date.parse(clean);
  return Number.isNaN(ms) ? null : ms;
}

function isDeadlinePassed(dateStr) {
  const ms = parseDeadlineEndMs(dateStr);
  if (ms === null) return false;
  return Date.now() > ms;
}

function matchesStudentRoutingScope(record, user) {
  const scope = record && record.routingScope;
  if (!scope || typeof scope !== "object" || scope.campusWide === true) return true;
  const depts = Array.isArray(scope.departments) ? scope.departments : [];
  if (
    depts.length > 0 &&
    !depts.some((d) => String(d).trim().toLowerCase() === String(user.department || "").trim().toLowerCase())
  ) {
    return false;
  }
  const progs = Array.isArray(scope.programs) ? scope.programs : [];
  if (
    progs.length > 0 &&
    !progs.some((p) => String(p).trim().toLowerCase() === String(user.program || "").trim().toLowerCase())
  ) {
    return false;
  }
  const years = Array.isArray(scope.studyYears) ? scope.studyYears : [];
  if (
    years.length > 0 &&
    !years.some((y) => String(y).trim().toLowerCase() === String(user.studyYear || "").trim().toLowerCase())
  ) {
    return false;
  }
  return true;
}

function isStudentApprovedOpportunity(opp, user) {
  return Boolean(
    opp &&
      opp.institutionId === user.institutionId &&
      opp.institutionApprovalStatus === "Approved" &&
      (!opp.status || opp.status === "Active") &&
      opp.isActive === true &&
      !isDeadlinePassed(opp.deadline) &&
      Array.isArray(opp.audience) &&
      opp.audience.map((a) => String(a).toLowerCase()).includes("student") &&
      matchesStudentRoutingScope(opp, user)
  );
}

function isStudentApprovedTraining(tr, user) {
  return Boolean(
    tr &&
      tr.institutionId === user.institutionId &&
      tr.institutionApprovalStatus === "Approved" &&
      tr.programStatus !== "Cancelled" &&
      tr.isActive === true &&
      Array.isArray(tr.audience) &&
      tr.audience.map((a) => String(a).toLowerCase()).includes("student") &&
      matchesStudentRoutingScope(tr, user)
  );
}

function isStudentApprovedEvent(ev, user) {
  return Boolean(
    ev &&
      ev.institutionId === user.institutionId &&
      ev.institutionApprovalStatus === "Approved" &&
      ev.isActive === true &&
      Array.isArray(ev.audience) &&
      ev.audience.includes("student")
  );
}

function evaluateOpportunityForStudent(opp, user, profile, skills, docs, applications) {
  const reqSkills = Array.isArray(opp.requiredSkills) ? opp.requiredSkills : [];
  const prefSkills = Array.isArray(opp.preferredSkills) ? opp.preferredSkills : [];

  const skillByLower = new Map();
  skills.forEach((s) => {
    const key = String(s.skillName || "").trim().toLowerCase();
    if (!key) return;
    const prev = skillByLower.get(key);
    // Prefer Verified over Verification Pending over Action Required
    if (!prev || s.verificationStatus === "Verified") {
      skillByLower.set(key, s);
    }
  });

  const matchedVerifiedRequired = [];
  const matchedUnverifiedRequired = [];
  const missingRequired = [];
  reqSkills.forEach((reqName) => {
    const found = skillByLower.get(String(reqName).trim().toLowerCase());
    if (!found) {
      missingRequired.push(reqName);
    } else if (found.verificationStatus === "Verified") {
      matchedVerifiedRequired.push(reqName);
    } else {
      matchedUnverifiedRequired.push({ skill: reqName, status: found.verificationStatus });
    }
  });

  const matchedPreferred = [];
  const missingPreferred = [];
  prefSkills.forEach((prefName) => {
    const found = skillByLower.get(String(prefName).trim().toLowerCase());
    if (found) {
      matchedPreferred.push({ skill: prefName, status: found.verificationStatus });
    } else {
      missingPreferred.push(prefName);
    }
  });

  const totalMatchedReq = matchedVerifiedRequired.length + matchedUnverifiedRequired.length;
  let skillMatchSummary = "No specific required skills listed by the company.";
  if (reqSkills.length > 0) {
    if (matchedVerifiedRequired.length === reqSkills.length) {
      skillMatchSummary = `All ${reqSkills.length} required skill(s) matched with verified certificates.`;
    } else if (totalMatchedReq === reqSkills.length) {
      skillMatchSummary = `All ${reqSkills.length} required skill(s) added (${matchedUnverifiedRequired.length} awaiting certificate verification).`;
    } else if (totalMatchedReq > 0) {
      skillMatchSummary = `${totalMatchedReq} of ${reqSkills.length} required skill(s) matched; ${missingRequired.length} missing.`;
    } else {
      skillMatchSummary = `0 of ${reqSkills.length} required skill(s) matched yet.`;
    }
  }

  // Separate Eligibility evaluation
  const elig = opp.eligibility || {};
  const checks = [];
  let hasUnmet = false;
  let hasAwaiting = false;

  if (user.verificationStatus !== "Verified") {
    hasUnmet = true;
    checks.push({
      criterion: "Institutional verification",
      status: "unmet",
      detail: `Your student account status is "${user.verificationStatus}". Institutional verification is required.`
    });
  } else {
    checks.push({
      criterion: "Institutional verification",
      status: "met",
      detail: `Verified student at ${user.institutionName}.`
    });
  }

  const allowedDepts = Array.isArray(elig.allowedDepartments) ? elig.allowedDepartments : [];
  if (allowedDepts.length > 0) {
    const deptOk = allowedDepts.some(
      (d) => d.trim().toLowerCase() === String(user.department || "").trim().toLowerCase()
    );
    if (deptOk) {
      checks.push({
        criterion: "Department",
        status: "met",
        detail: `${user.department} is eligible.`
      });
    } else {
      hasUnmet = true;
      checks.push({
        criterion: "Department",
        status: "unmet",
        detail: `Restricted to: ${allowedDepts.join(", ")}. Your department: ${user.department || "Not set"}.`
      });
    }
  }

  const allowedPrograms = Array.isArray(elig.allowedPrograms) ? elig.allowedPrograms : [];
  if (allowedPrograms.length > 0) {
    const progOk = allowedPrograms.some(
      (p) => p.trim().toLowerCase() === String(user.program || "").trim().toLowerCase()
    );
    if (progOk) {
      checks.push({
        criterion: "Course / program",
        status: "met",
        detail: `${user.program} is eligible.`
      });
    } else {
      hasUnmet = true;
      checks.push({
        criterion: "Course / program",
        status: "unmet",
        detail: `Restricted to: ${allowedPrograms.join(", ")}. Your program: ${user.program || "Not set"}.`
      });
    }
  }

  const allowedYears = Array.isArray(elig.allowedStudyYears)
    ? elig.allowedStudyYears
    : Array.isArray(elig.minStudyYears)
      ? elig.minStudyYears
      : [];
  if (allowedYears.length > 0) {
    const yearOk = allowedYears.some(
      (y) => y.trim().toLowerCase() === String(user.studyYear || "").trim().toLowerCase()
    );
    if (yearOk) {
      checks.push({
        criterion: "Study year",
        status: "met",
        detail: `${user.studyYear} meets the study year criteria.`
      });
    } else {
      hasUnmet = true;
      checks.push({
        criterion: "Study year",
        status: "unmet",
        detail: `Eligible years: ${allowedYears.join(", ")}. Your study year: ${user.studyYear || "Not set"}.`
      });
    }
  }

  if (elig.minCgpa !== undefined && elig.minCgpa !== null && elig.minCgpa !== "") {
    const minCgpa = Number(elig.minCgpa);
    if (profile.cgpaNotApplicable) {
      hasUnmet = true;
      checks.push({
        criterion: `Minimum CGPA (${minCgpa})`,
        status: "unmet",
        detail: `Requires at least ${minCgpa} CGPA (your profile marks CGPA as not applicable).`
      });
    } else if (profile.cgpa === null || profile.cgpa === undefined || profile.cgpa === "") {
      hasAwaiting = true;
      checks.push({
        criterion: `Minimum CGPA (${minCgpa})`,
        status: "awaiting",
        detail: "Add your CGPA in My Profile so eligibility can be checked."
      });
    } else if (Number(profile.cgpa) >= minCgpa) {
      checks.push({
        criterion: `Minimum CGPA (${minCgpa})`,
        status: "met",
        detail: `Your recorded CGPA (${profile.cgpa}) meets the ${minCgpa} requirement.`
      });
    } else {
      hasUnmet = true;
      checks.push({
        criterion: `Minimum CGPA (${minCgpa})`,
        status: "unmet",
        detail: `Requires at least ${minCgpa} CGPA (recorded: ${profile.cgpa}).`
      });
    }
  }

  const requiredDocs = Array.isArray(opp.requiredDocuments) ? opp.requiredDocuments : [];
  const documentStatuses = requiredDocs.map((reqDoc) => {
    const reqLabel = typeof reqDoc === "string" ? reqDoc : reqDoc.documentType || reqDoc.title;
    const matchedDoc = docs.find(
      (d) =>
        String(d.documentType || "").toLowerCase() === String(reqLabel).toLowerCase() ||
        String(d.title || "").toLowerCase() === String(reqLabel).toLowerCase()
    );
    if (!matchedDoc) {
      hasAwaiting = true;
      checks.push({
        criterion: `Required document: ${reqLabel}`,
        status: "awaiting",
        detail: `Upload "${reqLabel}" in My Profile > Documents before applying.`
      });
      return { requiredDocument: reqLabel, status: "Missing", documentId: null };
    }
    if (matchedDoc.status === "Action Required") {
      hasAwaiting = true;
      checks.push({
        criterion: `Required document: ${reqLabel}`,
        status: "awaiting",
        detail: `"${matchedDoc.title}" needs correction (${matchedDoc.actionReason || "Action Required"}). Replace it in My Profile.`
      });
      return {
        requiredDocument: reqLabel,
        status: matchedDoc.status,
        documentId: matchedDoc.id,
        actionReason: matchedDoc.actionReason || null
      };
    }
    if (elig.requireVerifiedDocuments && matchedDoc.status !== "Verified") {
      hasAwaiting = true;
      checks.push({
        criterion: `Required document: ${reqLabel}`,
        status: "awaiting",
        detail: `"${matchedDoc.title}" is currently "${matchedDoc.status}". Verified status is required for this opportunity.`
      });
      return {
        requiredDocument: reqLabel,
        status: matchedDoc.status,
        documentId: matchedDoc.id
      };
    }
    checks.push({
      criterion: `Required document: ${reqLabel}`,
      status: "met",
      detail: `"${matchedDoc.title}" (${matchedDoc.status}).`
    });
    return {
      requiredDocument: reqLabel,
      status: matchedDoc.status,
      documentId: matchedDoc.id
    };
  });

  const deadlinePassed = isDeadlinePassed(opp.deadline);
  const existingApplication = applications.find(
    (a) => a.opportunityId === opp.id && a.studentId === user.id
  );

  let eligibilityStatus = "Eligible";
  if (hasUnmet) eligibilityStatus = "Not eligible";
  else if (hasAwaiting) eligibilityStatus = "Awaiting information";

  return {
    ...opp,
    skillMatch: {
      summary: skillMatchSummary,
      matchedVerifiedRequired,
      matchedUnverifiedRequired,
      missingRequired,
      matchedPreferred,
      missingPreferred
    },
    eligibilityAssessment: {
      status: eligibilityStatus,
      checks,
      documentStatuses,
      notes: elig.notes || ""
    },
    deadlinePassed,
    application: existingApplication || null,
    canApply:
      user.verificationStatus === "Verified" &&
      !existingApplication &&
      !deadlinePassed &&
      eligibilityStatus === "Eligible"
  };
}

function evaluateTrainingForStudent(tr, user, allRegistrations) {
  const activeRegs = allRegistrations.filter(
    (r) => r.trainingId === tr.id && r.status !== "Cancelled"
  );
  const myReg = allRegistrations.find(
    (r) => r.trainingId === tr.id && r.studentId === user.id && r.status !== "Cancelled"
  );
  const capacity = typeof tr.capacity === "number" && tr.capacity > 0 ? tr.capacity : null;
  const seatsRemaining = capacity !== null ? Math.max(0, capacity - activeRegs.length) : null;
  const isFull = capacity !== null && seatsRemaining <= 0;
  const deadlinePassed = isDeadlinePassed(tr.registrationDeadline);

  const elig = tr.eligibility || {};
  const blockers = [];
  if (user.verificationStatus !== "Verified") {
    blockers.push(`Student account status is "${user.verificationStatus}".`);
  }
  if (Array.isArray(elig.allowedDepartments) && elig.allowedDepartments.length > 0) {
    const ok = elig.allowedDepartments.some(
      (d) => d.trim().toLowerCase() === String(user.department || "").trim().toLowerCase()
    );
    if (!ok) blockers.push(`Restricted to departments: ${elig.allowedDepartments.join(", ")}.`);
  }
  if (Array.isArray(elig.allowedStudyYears) && elig.allowedStudyYears.length > 0) {
    const ok = elig.allowedStudyYears.some(
      (y) => y.trim().toLowerCase() === String(user.studyYear || "").trim().toLowerCase()
    );
    if (!ok) blockers.push(`Restricted to study years: ${elig.allowedStudyYears.join(", ")}.`);
  }

  const isPaid = Boolean(tr.isPaid) && Number(tr.price) > 0;
  const priceDisplay = isPaid ? `${tr.currency || "INR"} ${Number(tr.price).toLocaleString()}` : "Free";

  return {
    ...tr,
    isPaid,
    priceDisplay,
    registeredCount: activeRegs.length,
    seatsRemaining,
    isFull,
    deadlinePassed,
    eligibilityStatus: blockers.length === 0 ? "Eligible" : "Not eligible",
    eligibilityBlockers: blockers,
    myRegistration: myReg || null,
    canRegister:
      user.verificationStatus === "Verified" &&
      !myReg &&
      !isFull &&
      !deadlinePassed &&
      blockers.length === 0
  };
}

function sanitizeEventForStudent(ev, user, allEventRegs) {
  const activeRegs = allEventRegs.filter(
    (r) => r.eventId === ev.id && r.status !== "Cancelled"
  );
  const myReg = allEventRegs.find(
    (r) => r.eventId === ev.id && r.studentId === user.id && r.status !== "Cancelled"
  );
  const capacity = typeof ev.capacity === "number" && ev.capacity > 0 ? ev.capacity : null;
  const seatsRemaining = capacity !== null ? Math.max(0, capacity - activeRegs.length) : null;
  const isFull = capacity !== null && seatsRemaining <= 0;
  const deadlinePassed = isDeadlinePassed(ev.registrationDeadline);

  // Strip institution-only or private contact fields
  const {
    privateInstitutionNotes,
    privateContact,
    ...publicFields
  } = ev;

  return {
    ...publicFields,
    registeredCount: activeRegs.length,
    seatsRemaining,
    isFull,
    deadlinePassed,
    myRegistration: myReg || null,
    canRegister:
      user.verificationStatus === "Verified" &&
      !myReg &&
      !isFull &&
      !deadlinePassed
  };
}

function buildPortfolioData(store, user) {
  const profile = getStudentProfile(store, user.id);
  const skills = store.studentSkills.filter((s) => s.studentId === user.id);
  const completedTrainings = store.trainingRegistrations
    .filter((r) => r.studentId === user.id && r.status === "Completed")
    .map((r) => {
      const tr = store.trainings.find((t) => t.id === r.trainingId);
      return {
        registrationId: r.id,
        trainingId: r.trainingId,
        title: tr ? tr.title : "Completed Training",
        companyName: tr ? tr.companyName : "",
        deliveryMode: tr ? tr.deliveryMode : "",
        completedAt: (r.completionRecord && r.completionRecord.completedAt) || r.updatedAt || r.registeredAt,
        completionRecord: r.completionRecord || null
      };
    });

  const internships = store.internships
    .filter((i) => i.studentId === user.id)
    .map((i) => ({
      id: i.id,
      title: i.title,
      companyName: i.companyName,
      deliveryMode: i.deliveryMode,
      startDate: i.startDate,
      endDate: i.endDate,
      progressStatus: i.progressStatus,
      completionRecord: i.completionRecord || null
    }));

  return {
    student: {
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      institutionName: user.institutionName,
      department: user.department,
      program: user.program,
      studyYear: user.studyYear,
      enrollmentNumber: user.enrollmentNumber,
      verificationStatus: user.verificationStatus
    },
    profile: {
      headline: profile.headline,
      bio: profile.bio,
      city: profile.city,
      interests: profile.interests,
      linkedinUrl: profile.linkedinUrl,
      githubUrl: profile.githubUrl
    },
    skills: skills.map((s) => ({
      id: s.id,
      skillName: s.skillName,
      certificateTitle: s.certificateTitle,
      issuer: s.issuer,
      issueDate: s.issueDate,
      credentialId: s.credentialId,
      credentialUrl: s.credentialUrl,
      verificationStatus: s.verificationStatus
    })),
    education: profile.education || [],
    experienceAndProjects: profile.experienceAndProjects || [],
    completedTrainings,
    internships,
    achievements: profile.achievements || [],
    settings: profile.portfolioSettings
  };
}

function buildSharedPortfolioPayload(store, token) {
  if (!token) return null;
  const profile = store.studentProfiles.find(
    (p) =>
      p.portfolioSettings &&
      p.portfolioSettings.visibility === "link" &&
      p.portfolioSettings.shareToken === token
  );
  if (!profile) return null;
  const user = store.users.find((u) => u.id === profile.userId && u.role === "student" && u.isActive !== false);
  if (!user) return null;

  const full = buildPortfolioData(store, user);
  const s = full.settings;
  return {
    student: {
      fullName: full.student.fullName,
      institutionName: full.student.institutionName,
      department: full.student.department,
      program: full.student.program,
      studyYear: full.student.studyYear,
      verificationStatus: full.student.verificationStatus,
      ...(s.showContact ? { email: full.student.email, phone: full.student.phone } : {})
    },
    profile: full.profile,
    skills: full.skills,
    education: s.showEducation ? full.education : [],
    experienceAndProjects: s.showProjects ? full.experienceAndProjects : [],
    completedTrainings: s.showTrainings ? full.completedTrainings : [],
    internships: s.showInternships
      ? full.internships.filter((i) => i.progressStatus === "Completed" || i.completionRecord)
      : [],
    achievements: s.showAchievements ? full.achievements : []
  };
}

async function handleStudentApi(req, res, pathname, urlObj, user, store, readJsonBody) {
  // Public shared portfolio endpoint (handled before student auth check if matched)
  const sharedMatch = pathname.match(/^\/api\/portfolio\/shared\/([^/]+)$/);
  if (req.method === "GET" && sharedMatch) {
    const token = decodeURIComponent(sharedMatch[1]);
    const shared = buildSharedPortfolioPayload(store, token);
    if (!shared) {
      sendJson(res, 404, { error: "Shared portfolio link is unavailable or disabled." });
      return true;
    }
    sendJson(res, 200, { portfolio: shared });
    return true;
  }

  if (!pathname.startsWith("/api/student/")) {
    return false;
  }

  if (!user) {
    sendJson(res, 401, { error: "Authentication required." });
    return true;
  }
  if (user.role !== "student") {
    sendJson(res, 403, { error: "Student account access is required for this area." });
    return true;
  }

  const isVerified = user.verificationStatus === "Verified";
  const profile = getStudentProfile(store, user.id);
  const skills = store.studentSkills.filter((s) => s.studentId === user.id);
  const docs = store.studentDocuments.filter((d) => d.studentId === user.id);
  const myApps = store.applications.filter((a) => a.studentId === user.id);
  const myTrainingRegs = store.trainingRegistrations.filter(
    (r) => r.studentId === user.id && r.status !== "Cancelled"
  );
  const myInternships = store.internships.filter((i) => i.studentId === user.id);
  const myEventRegs = store.eventRegistrations.filter(
    (r) => r.studentId === user.id && r.status !== "Cancelled"
  );
  const myNotifications = store.notifications
    .filter((n) => n.userId === user.id)
    .slice()
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  // 1. Overview
  if (req.method === "GET" && pathname === "/api/student/overview") {
    const profileChecklist = [
      {
        key: "verification",
        label: "Institutional affiliation verification",
        done: isVerified,
        detail: isVerified
          ? `Verified by ${user.institutionName}.`
          : `Current status: ${user.verificationStatus}. Your institution reviews your registration before unlocking opportunities.`,
        targetView: "profile"
      },
      {
        key: "about",
        label: "Add profile headline, summary, and career interests",
        done: Boolean(profile.headline && profile.bio && profile.interests.length > 0),
        detail: "Used to explain opportunity alignment in your workspace.",
        targetView: "profile"
      },
      {
        key: "education",
        label: "Add education details",
        done: (profile.education || []).length > 0,
        detail: "Record your academic history and grades for eligibility checks.",
        targetView: "profile"
      },
      {
        key: "skills",
        label: "Add at least one certificate-backed skill",
        done: skills.length > 0,
        detail: "Upload a skill with an accompanying certificate—no extra test required.",
        targetView: "skills"
      },
      {
        key: "documents",
        label: "Upload academic documents",
        done: docs.length > 0,
        detail: "Keep transcripts or enrollment letters ready for opportunity applications.",
        targetView: "profile"
      }
    ];

    const approvedOpps = isVerified
      ? store.opportunities
          .filter((opp) => isStudentApprovedOpportunity(opp, user))
          .map((opp) => evaluateOpportunityForStudent(opp, user, profile, skills, docs, myApps))
      : [];

    const approvedTrainings = isVerified
      ? store.trainings
          .filter((tr) => isStudentApprovedTraining(tr, user))
          .map((tr) => evaluateTrainingForStudent(tr, user, store.trainingRegistrations))
      : [];

    const approvedEvents = isVerified
      ? store.events
          .filter((ev) => isStudentApprovedEvent(ev, user))
          .map((ev) => sanitizeEventForStudent(ev, user, store.eventRegistrations))
      : [];

    const certificateAttention = skills.filter(
      (s) => s.verificationStatus === "Verification Pending" || s.verificationStatus === "Action Required"
    );
    const documentAttention = docs.filter(
      (d) => d.status === "Action Required" || d.status === "Verification Pending"
    );

    const recentApplications = myApps
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt || b.submittedAt) - Date.parse(a.updatedAt || a.submittedAt))
      .slice(0, 5)
      .map((a) => {
        const opp = store.opportunities.find((o) => o.id === a.opportunityId);
        return {
          ...a,
          opportunityTitle: opp ? opp.title : "Opportunity",
          companyName: opp ? opp.companyName : "",
          opportunityType: opp ? opp.type : ""
        };
      });

    sendJson(res, 200, {
      verificationStatus: user.verificationStatus,
      profileChecklist,
      skillsAttention: certificateAttention,
      documentsAttention: documentAttention,
      relevantOpportunities: approvedOpps.filter((o) => !o.deadlinePassed).slice(0, 4),
      recentApplications,
      upcomingTrainings: approvedTrainings.filter((t) => !t.deadlinePassed).slice(0, 3),
      activeInternships: myInternships.slice(0, 3),
      upcomingEvents: approvedEvents.filter((e) => !e.deadlinePassed).slice(0, 3),
      unreadNotificationsCount: myNotifications.filter((n) => !n.isRead).length
    });
    return true;
  }

  // 2. Profile & Documents
  if (req.method === "GET" && pathname === "/api/student/profile") {
    sendJson(res, 200, {
      user: storeLib.sanitizeUser(user),
      profile,
      documents: docs,
      uploadConfig: catalog.UPLOAD_CONFIG,
      documentTypes: catalog.DOCUMENT_TYPES
    });
    return true;
  }

  if (req.method === "PUT" && pathname === "/api/student/profile") {
    const body = await readJsonBody(req);
    const result = validation.validateStudentProfileUpdate(body);
    if (!result.valid) {
      sendJson(res, 400, {
        error: "Please fix the highlighted profile fields.",
        errors: result.errors
      });
      return true;
    }
    const s = result.sanitized;
    user.fullName = s.fullName;
    user.phone = s.phone;
    user.department = s.department;
    user.program = s.program;
    user.studyYear = s.studyYear;

    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      headline: s.headline,
      bio: s.bio,
      city: s.city,
      availability: s.availability,
      cgpa: s.cgpa,
      cgpaNotApplicable: Boolean(s.cgpaNotApplicable),
      educationNotApplicable: Boolean(s.educationNotApplicable),
      interests: s.interests,
      preferredRoles: s.preferredRoles,
      preferredLocations: s.preferredLocations,
      preferredModes: s.preferredModes,
      linkedinUrl: s.linkedinUrl,
      githubUrl: s.githubUrl
    }));

    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: "Profile updated.",
      user: storeLib.sanitizeUser(user),
      profile: updatedProfile
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/student/profile/education") {
    const body = await readJsonBody(req);
    const check = validation.validateEducationEntry(body);
    if (!check.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted education fields.", errors: check.errors });
      return true;
    }
    const entry = { id: storeLib.generateId("edu"), ...check.sanitized, createdAt: new Date().toISOString() };
    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      education: [...(curr.education || []), entry]
    }));
    storeLib.writeStore(store);
    sendJson(res, 201, { entry, education: updatedProfile.education });
    return true;
  }

  const delEduMatch = pathname.match(/^\/api\/student\/profile\/education\/([^/]+)$/);
  if (req.method === "DELETE" && delEduMatch) {
    const entryId = decodeURIComponent(delEduMatch[1]);
    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      education: (curr.education || []).filter((e) => e.id !== entryId)
    }));
    storeLib.writeStore(store);
    sendJson(res, 200, { education: updatedProfile.education });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/student/profile/experience") {
    const body = await readJsonBody(req);
    const check = validation.validateExperienceOrProject(body);
    if (!check.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted project or experience fields.", errors: check.errors });
      return true;
    }
    const entry = { id: storeLib.generateId("exp"), ...check.sanitized, createdAt: new Date().toISOString() };
    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      experienceAndProjects: [...(curr.experienceAndProjects || []), entry]
    }));
    storeLib.writeStore(store);
    sendJson(res, 201, { entry, experienceAndProjects: updatedProfile.experienceAndProjects });
    return true;
  }

  const delExpMatch = pathname.match(/^\/api\/student\/profile\/experience\/([^/]+)$/);
  if (req.method === "DELETE" && delExpMatch) {
    const entryId = decodeURIComponent(delExpMatch[1]);
    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      experienceAndProjects: (curr.experienceAndProjects || []).filter((e) => e.id !== entryId)
    }));
    storeLib.writeStore(store);
    sendJson(res, 200, { experienceAndProjects: updatedProfile.experienceAndProjects });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/student/profile/achievements") {
    const body = await readJsonBody(req);
    const check = validation.validateAchievementEntry(body);
    if (!check.valid) {
      sendJson(res, 400, { error: "Please fix the highlighted achievement fields.", errors: check.errors });
      return true;
    }
    const entry = { id: storeLib.generateId("ach"), ...check.sanitized, createdAt: new Date().toISOString() };
    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      achievements: [...(curr.achievements || []), entry]
    }));
    storeLib.writeStore(store);
    sendJson(res, 201, { entry, achievements: updatedProfile.achievements });
    return true;
  }

  const delAchMatch = pathname.match(/^\/api\/student\/profile\/achievements\/([^/]+)$/);
  if (req.method === "DELETE" && delAchMatch) {
    const entryId = decodeURIComponent(delAchMatch[1]);
    const updatedProfile = upsertStudentProfile(store, user.id, (curr) => ({
      ...curr,
      achievements: (curr.achievements || []).filter((e) => e.id !== entryId)
    }));
    storeLib.writeStore(store);
    sendJson(res, 200, { achievements: updatedProfile.achievements });
    return true;
  }

  // Documents CRUD & Protected file download
  if (req.method === "GET" && pathname === "/api/student/documents") {
    sendJson(res, 200, {
      documents: docs,
      uploadConfig: catalog.UPLOAD_CONFIG,
      documentTypes: catalog.DOCUMENT_TYPES
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/student/documents") {
    const { fields, files } = await parseMultipartFormData(req);
    const errors = {};
    const typeCheck = validation.validateControlledOption(
      fields.documentType,
      catalog.DOCUMENT_TYPES,
      "Document type"
    );
    if (!typeCheck.valid) errors.documentType = typeCheck.error;

    const titleCheck = validation.validateRoleTitle(fields.title, "Document title", 120);
    if (!titleCheck.valid) errors.title = titleCheck.error;

    const notesCheck = validation.validateTextLength(fields.notes, "Notes", {
      required: false,
      min: 2,
      max: 300
    });
    if (!notesCheck.valid) errors.notes = notesCheck.error;

    const fileCheck = validateUploadedFile(files.file);
    if (!fileCheck.valid) errors.file = fileCheck.error;

    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, {
        error: errors.file || "Please fix the highlighted document upload fields.",
        errors
      });
      return true;
    }

    const storedName = saveStudentUpload(user.id, fileCheck);
    const submitForVerification = String(fields.submitForVerification || "").toLowerCase() === "true";
    const now = new Date().toISOString();
    const docRecord = {
      id: storeLib.generateId("doc"),
      studentId: user.id,
      institutionId: user.institutionId,
      documentType: typeCheck.value,
      title: titleCheck.value,
      notes: notesCheck.value,
      fileName: fileCheck.filename,
      storedName,
      mimeType: fileCheck.mimeType,
      sizeBytes: fileCheck.sizeBytes,
      status: submitForVerification ? "Verification Pending" : "Uploaded",
      actionReason: null,
      uploadedAt: now,
      updatedAt: now
    };
    store.studentDocuments.push(docRecord);
    storeLib.writeStore(store);

    sendJson(res, 201, {
      message: submitForVerification
        ? "Document uploaded and submitted for verification. Uploading does not automatically mark it verified."
        : "Document uploaded safely. You can submit it for verification when ready.",
      document: docRecord
    });
    return true;
  }

  const docSubmitMatch = pathname.match(/^\/api\/student\/documents\/([^/]+)\/submit$/);
  if (req.method === "POST" && docSubmitMatch) {
    const docId = decodeURIComponent(docSubmitMatch[1]);
    const doc = store.studentDocuments.find((d) => d.id === docId && d.studentId === user.id);
    if (!doc) {
      sendJson(res, 404, { error: "Document not found." });
      return true;
    }
    if (doc.status === "Verified") {
      sendJson(res, 400, { error: "This document is already verified." });
      return true;
    }
    doc.status = "Verification Pending";
    doc.actionReason = null;
    doc.updatedAt = new Date().toISOString();
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Document submitted for verification.", document: doc });
    return true;
  }

  const docFileMatch = pathname.match(/^\/api\/student\/documents\/([^/]+)\/file$/);
  if (req.method === "GET" && docFileMatch) {
    const docId = decodeURIComponent(docFileMatch[1]);
    const doc = store.studentDocuments.find((d) => d.id === docId && d.studentId === user.id);
    if (!doc) {
      sendJson(res, 404, { error: "Document not found or access denied." });
      return true;
    }
    const download = urlObj.searchParams.get("download") === "1";
    streamProtectedUpload(res, user.id, doc.storedName, doc.fileName, doc.mimeType, download);
    return true;
  }

  const docItemMatch = pathname.match(/^\/api\/student\/documents\/([^/]+)$/);
  if (req.method === "PUT" && docItemMatch) {
    const docId = decodeURIComponent(docItemMatch[1]);
    const doc = store.studentDocuments.find((d) => d.id === docId && d.studentId === user.id);
    if (!doc) {
      sendJson(res, 404, { error: "Document not found." });
      return true;
    }
    if (doc.status === "Verified") {
      sendJson(res, 400, { error: "Verified documents cannot be replaced." });
      return true;
    }
    const { fields, files } = await parseMultipartFormData(req);
    const fileCheck = validateUploadedFile(files.file);
    if (!fileCheck.valid) {
      sendJson(res, 400, { error: fileCheck.error, errors: { file: fileCheck.error } });
      return true;
    }
    const titleCheck = validation.validateRoleTitle(fields.title || doc.title, "Document title", 120);
    if (!titleCheck.valid) {
      sendJson(res, 400, { error: titleCheck.error, errors: { title: titleCheck.error } });
      return true;
    }
    const oldStored = doc.storedName;
    doc.storedName = saveStudentUpload(user.id, fileCheck);
    removeStudentUpload(user.id, oldStored);
    doc.fileName = fileCheck.filename;
    doc.mimeType = fileCheck.mimeType;
    doc.sizeBytes = fileCheck.sizeBytes;
    doc.title = titleCheck.value;
    doc.status = "Verification Pending";
    doc.actionReason = null;
    doc.updatedAt = new Date().toISOString();
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Document updated and queued for verification.", document: doc });
    return true;
  }

  if (req.method === "DELETE" && docItemMatch) {
    const docId = decodeURIComponent(docItemMatch[1]);
    const idx = store.studentDocuments.findIndex((d) => d.id === docId && d.studentId === user.id);
    if (idx === -1) {
      sendJson(res, 404, { error: "Document not found." });
      return true;
    }
    const removed = store.studentDocuments.splice(idx, 1)[0];
    removeStudentUpload(user.id, removed.storedName);
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // 3. Skills & Certificates (Strict simple workflow: certificate required, NO test/quiz/endorsement)
  if (req.method === "GET" && pathname === "/api/student/skills") {
    sendJson(res, 200, {
      skills,
      uploadConfig: catalog.UPLOAD_CONFIG
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/student/skills") {
    const { fields, files } = await parseMultipartFormData(req);
    const metaCheck = validation.validateSkillCertificatePayload(fields);
    const errors = { ...metaCheck.errors };
    const fileCheck = validateUploadedFile(files.certificateFile);
    if (!fileCheck.valid) {
      errors.certificateFile = fileCheck.error;
    }

    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, {
        error: errors.certificateFile || "A skill requires a valid accompanying certificate.",
        errors
      });
      return true;
    }

    const s = metaCheck.sanitized;
    const storedName = saveStudentUpload(user.id, fileCheck);
    const now = new Date().toISOString();
    const skillRecord = {
      id: storeLib.generateId("skl"),
      studentId: user.id,
      institutionId: user.institutionId,
      skillName: s.skillName,
      certificateTitle: s.certificateTitle,
      issuer: s.issuer,
      issueDate: s.issueDate,
      credentialId: s.credentialId,
      credentialUrl: s.credentialUrl,
      notes: s.notes,
      certificateFileName: fileCheck.filename,
      certificateStoredName: storedName,
      certificateMimeType: fileCheck.mimeType,
      certificateSizeBytes: fileCheck.sizeBytes,
      verificationStatus: "Verification Pending",
      actionReason: null,
      createdAt: now,
      updatedAt: now
    };
    store.studentSkills.push(skillRecord);
    storeLib.writeStore(store);

    sendJson(res, 201, {
      message: "Skill added with attached certificate. Certificate status is Verification Pending.",
      skill: skillRecord
    });
    return true;
  }

  const skillCertFileMatch = pathname.match(/^\/api\/student\/skills\/([^/]+)\/certificate$/);
  if (req.method === "GET" && skillCertFileMatch) {
    const skillId = decodeURIComponent(skillCertFileMatch[1]);
    const skill = store.studentSkills.find((s) => s.id === skillId && s.studentId === user.id);
    if (!skill) {
      sendJson(res, 404, { error: "Skill certificate not found or access denied." });
      return true;
    }
    const download = urlObj.searchParams.get("download") === "1";
    streamProtectedUpload(
      res,
      user.id,
      skill.certificateStoredName,
      skill.certificateFileName,
      skill.certificateMimeType,
      download
    );
    return true;
  }

  if (req.method === "PUT" && skillCertFileMatch) {
    const skillId = decodeURIComponent(skillCertFileMatch[1]);
    const skill = store.studentSkills.find((s) => s.id === skillId && s.studentId === user.id);
    if (!skill) {
      sendJson(res, 404, { error: "Skill record not found." });
      return true;
    }
    if (skill.verificationStatus === "Verified") {
      sendJson(res, 400, { error: "Verified skill certificates cannot be replaced." });
      return true;
    }

    const { fields, files } = await parseMultipartFormData(req);
    const metaCheck = validation.validateSkillCertificatePayload({
      skillName: fields.skillName || skill.skillName,
      certificateTitle: fields.certificateTitle || skill.certificateTitle,
      issuer: fields.issuer || skill.issuer,
      issueDate: fields.issueDate || skill.issueDate,
      credentialId: fields.credentialId !== undefined ? fields.credentialId : skill.credentialId,
      credentialUrl: fields.credentialUrl !== undefined ? fields.credentialUrl : skill.credentialUrl,
      notes: fields.notes !== undefined ? fields.notes : skill.notes
    });
    const errors = { ...metaCheck.errors };
    let fileCheck = null;
    if (files.certificateFile) {
      fileCheck = validateUploadedFile(files.certificateFile);
      if (!fileCheck.valid) errors.certificateFile = fileCheck.error;
    }

    if (Object.keys(errors).length > 0) {
      sendJson(res, 400, {
        error: errors.certificateFile || "Please fix the highlighted certificate fields.",
        errors
      });
      return true;
    }

    if (fileCheck) {
      const oldStored = skill.certificateStoredName;
      skill.certificateStoredName = saveStudentUpload(user.id, fileCheck);
      removeStudentUpload(user.id, oldStored);
      skill.certificateFileName = fileCheck.filename;
      skill.certificateMimeType = fileCheck.mimeType;
      skill.certificateSizeBytes = fileCheck.sizeBytes;
    }

    const s = metaCheck.sanitized;
    skill.skillName = s.skillName;
    skill.certificateTitle = s.certificateTitle;
    skill.issuer = s.issuer;
    skill.issueDate = s.issueDate;
    skill.credentialId = s.credentialId;
    skill.credentialUrl = s.credentialUrl;
    skill.notes = s.notes;
    skill.verificationStatus = "Verification Pending";
    skill.actionReason = null;
    skill.updatedAt = new Date().toISOString();

    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: "Certificate updated and set to Verification Pending.",
      skill
    });
    return true;
  }

  const skillItemMatch = pathname.match(/^\/api\/student\/skills\/([^/]+)$/);
  if (req.method === "DELETE" && skillItemMatch) {
    const skillId = decodeURIComponent(skillItemMatch[1]);
    const idx = store.studentSkills.findIndex((s) => s.id === skillId && s.studentId === user.id);
    if (idx === -1) {
      sendJson(res, 404, { error: "Skill record not found." });
      return true;
    }
    const removed = store.studentSkills.splice(idx, 1)[0];
    removeStudentUpload(user.id, removed.certificateStoredName);
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // 4. Opportunities (Strictly institution-approved, active, student-audience, verified student)
  if (req.method === "GET" && pathname === "/api/student/opportunities") {
    if (!isVerified) {
      sendJson(res, 403, {
        error: "Your student affiliation must be verified by your institution before viewing approved opportunities."
      });
      return true;
    }
    let items = store.opportunities
      .filter((opp) => isStudentApprovedOpportunity(opp, user))
      .map((opp) => evaluateOpportunityForStudent(opp, user, profile, skills, docs, myApps));

    const q = (urlObj.searchParams.get("q") || "").trim().toLowerCase();
    const typeFilter = (urlObj.searchParams.get("type") || "").trim().toLowerCase();
    const modeFilter = (urlObj.searchParams.get("mode") || "").trim().toLowerCase();
    const skillFilter = (urlObj.searchParams.get("skill") || "").trim().toLowerCase();
    const eligibilityFilter = (urlObj.searchParams.get("eligibility") || "").trim().toLowerCase();
    const hideExpired = urlObj.searchParams.get("openOnly") === "1";
    const sortBy = urlObj.searchParams.get("sort") || "newest";

    if (q) {
      items = items.filter(
        (o) =>
          String(o.title || "").toLowerCase().includes(q) ||
          String(o.companyName || "").toLowerCase().includes(q) ||
          String(o.description || "").toLowerCase().includes(q) ||
          (o.requiredSkills || []).some((sk) => sk.toLowerCase().includes(q))
      );
    }
    if (typeFilter) {
      items = items.filter((o) => String(o.type || "").toLowerCase() === typeFilter);
    }
    if (modeFilter) {
      items = items.filter((o) => String(o.deliveryMode || "").toLowerCase() === modeFilter);
    }
    if (skillFilter) {
      items = items.filter(
        (o) =>
          (o.requiredSkills || []).some((sk) => sk.toLowerCase().includes(skillFilter)) ||
          (o.preferredSkills || []).some((sk) => sk.toLowerCase().includes(skillFilter))
      );
    }
    if (eligibilityFilter) {
      items = items.filter(
        (o) => o.eligibilityAssessment.status.toLowerCase() === eligibilityFilter
      );
    }
    if (hideExpired) {
      items = items.filter((o) => !o.deadlinePassed);
    }

    if (sortBy === "deadline") {
      items.sort((a, b) => (parseDeadlineEndMs(a.deadline) || Infinity) - (parseDeadlineEndMs(b.deadline) || Infinity));
    } else {
      items.sort((a, b) => Date.parse(b.approvedAt || b.createdAt || 0) - Date.parse(a.approvedAt || a.createdAt || 0));
    }

    sendJson(res, 200, { opportunities: items });
    return true;
  }

  const oppApplyMatch = pathname.match(/^\/api\/student\/opportunities\/([^/]+)\/apply$/);
  if (req.method === "POST" && oppApplyMatch) {
    if (!isVerified) {
      sendJson(res, 403, {
        error: "Your student account must be verified by your institution before applying."
      });
      return true;
    }
    const oppId = decodeURIComponent(oppApplyMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId);
    if (!isStudentApprovedOpportunity(opp, user)) {
      sendJson(res, 404, { error: "Opportunity not found or not approved for student access." });
      return true;
    }

    const evaluated = evaluateOpportunityForStudent(opp, user, profile, skills, docs, myApps);
    if (evaluated.application) {
      sendJson(res, 409, { error: "You have already applied to this opportunity." });
      return true;
    }
    if (evaluated.deadlinePassed) {
      sendJson(res, 400, { error: "The application deadline for this opportunity has passed." });
      return true;
    }
    if (evaluated.eligibilityAssessment.status !== "Eligible") {
      const blockers = evaluated.eligibilityAssessment.checks
        .filter((c) => c.status !== "met")
        .map((c) => c.detail);
      sendJson(res, 400, {
        error: "You cannot submit this application until mandatory eligibility and required documents are satisfied.",
        blockers
      });
      return true;
    }

    const body = await readJsonBody(req);
    const noteCheck = validation.validateTextLength(body.coverNote, "Application note", {
      required: false,
      min: 5,
      max: 1000
    });
    if (!noteCheck.valid) {
      sendJson(res, 400, { error: noteCheck.error, errors: { coverNote: noteCheck.error } });
      return true;
    }

    const now = new Date().toISOString();
    const application = {
      id: storeLib.generateId("app"),
      opportunityId: opp.id,
      studentId: user.id,
      institutionId: user.institutionId,
      companyId: opp.companyId || null,
      coverNote: noteCheck.value,
      sharedDocumentIds: evaluated.eligibilityAssessment.matchedDocumentIds || [],
      status: "Applied",
      statusHistory: [
        {
          status: "Applied",
          updatedAt: now,
          note: "Application submitted after eligibility and document checks.",
          updatedByRole: "student"
        }
      ],
      submittedAt: now,
      updatedAt: now
    };
    store.applications.push(application);
    createNotification(store, user.id, {
      type: "application",
      title: `Application submitted: ${opp.title}`,
      message: `Your application to ${opp.companyName} is now Applied.`,
      targetView: "applications",
      targetId: application.id
    });
    if (opp.companyId) {
      store.users
        .filter((u) => u.role === "company" && u.companyId === opp.companyId && u.isActive !== false)
        .forEach((cu) => {
          createNotification(store, cu.id, {
            type: "application",
            title: `New student application: ${opp.title}`,
            message: `${user.fullName} (${user.institutionName || ""}) applied.`,
            targetView: "applications",
            targetId: application.id
          });
        });
    }
    storeLib.writeStore(store);

    sendJson(res, 201, {
      message: "Application submitted.",
      application
    });
    return true;
  }

  const oppDetailMatch = pathname.match(/^\/api\/student\/opportunities\/([^/]+)$/);
  if (req.method === "GET" && oppDetailMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const oppId = decodeURIComponent(oppDetailMatch[1]);
    const opp = store.opportunities.find((o) => o.id === oppId);
    if (!isStudentApprovedOpportunity(opp, user)) {
      sendJson(res, 404, { error: "Opportunity not found or not approved for student access." });
      return true;
    }
    sendJson(res, 200, {
      opportunity: evaluateOpportunityForStudent(opp, user, profile, skills, docs, myApps)
    });
    return true;
  }

  // 5. Applications (Read-only recruiter status tracking)
  if (req.method === "GET" && pathname === "/api/student/applications") {
    const items = myApps
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt || b.submittedAt) - Date.parse(a.updatedAt || a.submittedAt))
      .map((app) => {
        const opp = store.opportunities.find((o) => o.id === app.opportunityId);
        return {
          ...app,
          opportunity: opp && isStudentApprovedOpportunity(opp, user)
            ? {
                id: opp.id,
                title: opp.title,
                companyName: opp.companyName,
                type: opp.type,
                deliveryMode: opp.deliveryMode,
                location: opp.location,
                deadline: opp.deadline
              }
            : {
                id: app.opportunityId,
                title: opp ? opp.title : "Opportunity",
                companyName: opp ? opp.companyName : "",
                type: opp ? opp.type : ""
              }
        };
      });
    sendJson(res, 200, { applications: items });
    return true;
  }

  // 6. Training Programs & Paid Training
  if (req.method === "GET" && pathname === "/api/student/trainings") {
    if (!isVerified) {
      sendJson(res, 403, {
        error: "Your student affiliation must be verified by your institution before viewing approved training programs."
      });
      return true;
    }
    const items = store.trainings
      .filter((tr) => isStudentApprovedTraining(tr, user))
      .map((tr) => evaluateTrainingForStudent(tr, user, store.trainingRegistrations));
    sendJson(res, 200, { trainings: items });
    return true;
  }

  const trRegMatch = pathname.match(/^\/api\/student\/trainings\/([^/]+)\/register$/);
  if (req.method === "POST" && trRegMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const trId = decodeURIComponent(trRegMatch[1]);
    const tr = store.trainings.find((t) => t.id === trId);
    if (!isStudentApprovedTraining(tr, user)) {
      sendJson(res, 404, { error: "Training program not found or not approved for student access." });
      return true;
    }
    const evaluated = evaluateTrainingForStudent(tr, user, store.trainingRegistrations);
    if (evaluated.myRegistration) {
      sendJson(res, 409, { error: "You are already registered for this training program." });
      return true;
    }
    if (evaluated.deadlinePassed) {
      sendJson(res, 400, { error: "The registration deadline for this training program has passed." });
      return true;
    }
    if (evaluated.isFull) {
      sendJson(res, 409, { error: "No seats remaining for this training program." });
      return true;
    }
    if (evaluated.eligibilityStatus !== "Eligible") {
      sendJson(res, 400, {
        error: evaluated.eligibilityBlockers.join(" ") || "You do not meet the eligibility criteria for this training."
      });
      return true;
    }

    const now = new Date().toISOString();
    const status = evaluated.isPaid ? "Pending Fee Confirmation" : "Registered";
    const reg = {
      id: storeLib.generateId("treg"),
      trainingId: tr.id,
      studentId: user.id,
      institutionId: user.institutionId,
      status,
      isPaid: evaluated.isPaid,
      price: tr.price || 0,
      currency: tr.currency || "INR",
      completionRecord: null,
      registeredAt: now,
      updatedAt: now
    };
    store.trainingRegistrations.push(reg);
    createNotification(store, user.id, {
      type: "training",
      title: `Training registration: ${tr.title}`,
      message: evaluated.isPaid
        ? `Registered with status "Pending Fee Confirmation" (${evaluated.priceDisplay}). Follow the provider's payment terms.`
        : `You are registered for ${tr.title}.`,
      targetView: "training",
      targetId: tr.id
    });
    if (tr.companyId) {
      store.users
        .filter((u) => u.role === "company" && u.companyId === tr.companyId && u.isActive !== false)
        .forEach((cu) => {
          createNotification(store, cu.id, {
            type: "training",
            title: `New training registration: ${tr.title}`,
            message: `${user.fullName} registered (${status}).`,
            targetView: "trainings",
            targetId: tr.id
          });
        });
    }
    storeLib.writeStore(store);

    sendJson(res, 201, {
      message: evaluated.isPaid
        ? `Registration recorded (${evaluated.priceDisplay}). Online payment is not connected; follow the listed payment terms.`
        : "Registered for training program.",
      registration: reg
    });
    return true;
  }

  const trCancelMatch = pathname.match(/^\/api\/student\/trainings\/([^/]+)\/cancel$/);
  if (req.method === "POST" && trCancelMatch) {
    const trId = decodeURIComponent(trCancelMatch[1]);
    const reg = store.trainingRegistrations.find(
      (r) => r.trainingId === trId && r.studentId === user.id && r.status !== "Cancelled"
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

  // 7. Internships
  if (req.method === "GET" && pathname === "/api/student/internships") {
    sendJson(res, 200, { internships: myInternships });
    return true;
  }

  const internDetailMatch = pathname.match(/^\/api\/student\/internships\/([^/]+)$/);
  if (req.method === "GET" && internDetailMatch) {
    const internId = decodeURIComponent(internDetailMatch[1]);
    const item = myInternships.find((i) => i.id === internId);
    if (!item) {
      sendJson(res, 404, { error: "Internship record not found." });
      return true;
    }
    sendJson(res, 200, { internship: item });
    return true;
  }

  // 8. Events & Collaboration
  if (req.method === "GET" && pathname === "/api/student/events") {
    if (!isVerified) {
      sendJson(res, 403, {
        error: "Your student affiliation must be verified by your institution before viewing student events."
      });
      return true;
    }
    const items = store.events
      .filter((ev) => isStudentApprovedEvent(ev, user))
      .map((ev) => sanitizeEventForStudent(ev, user, store.eventRegistrations));
    sendJson(res, 200, { events: items });
    return true;
  }

  const evRegMatch = pathname.match(/^\/api\/student\/events\/([^/]+)\/register$/);
  if (req.method === "POST" && evRegMatch) {
    if (!isVerified) {
      sendJson(res, 403, { error: "Institutional verification is required." });
      return true;
    }
    const evId = decodeURIComponent(evRegMatch[1]);
    const ev = store.events.find((e) => e.id === evId);
    if (!isStudentApprovedEvent(ev, user)) {
      sendJson(res, 404, { error: "Event not found or not approved for student access." });
      return true;
    }
    const sanitized = sanitizeEventForStudent(ev, user, store.eventRegistrations);
    if (sanitized.myRegistration) {
      sendJson(res, 409, { error: "You have already registered or expressed interest in this event." });
      return true;
    }
    if (sanitized.deadlinePassed) {
      sendJson(res, 400, { error: "The registration deadline for this event has passed." });
      return true;
    }
    if (sanitized.isFull) {
      sendJson(res, 409, { error: "This event has reached capacity." });
      return true;
    }

    const body = await readJsonBody(req);
    const mode = body.action === "interest" ? "Interested" : "Registered";
    const noteCheck = validation.validateTextLength(body.note, "Note", {
      required: false,
      min: 2,
      max: 400
    });
    if (!noteCheck.valid) {
      sendJson(res, 400, { error: noteCheck.error });
      return true;
    }

    const reg = {
      id: storeLib.generateId("ereg"),
      eventId: ev.id,
      studentId: user.id,
      institutionId: user.institutionId,
      status: mode,
      note: noteCheck.value,
      registeredAt: new Date().toISOString()
    };
    store.eventRegistrations.push(reg);
    createNotification(store, user.id, {
      type: "event",
      title: `${mode === "Interested" ? "Interest recorded" : "Event registration"}: ${ev.title}`,
      message: `${ev.type || "Event"} on ${ev.dateTime || "scheduled date"}.`,
      targetView: "events",
      targetId: ev.id
    });
    storeLib.writeStore(store);

    sendJson(res, 201, { message: `Saved as ${mode}.`, registration: reg });
    return true;
  }

  const evCancelMatch = pathname.match(/^\/api\/student\/events\/([^/]+)\/cancel$/);
  if (req.method === "POST" && evCancelMatch) {
    const evId = decodeURIComponent(evCancelMatch[1]);
    const reg = store.eventRegistrations.find(
      (r) => r.eventId === evId && r.studentId === user.id && r.status !== "Cancelled"
    );
    if (!reg) {
      sendJson(res, 404, { error: "Active event registration not found." });
      return true;
    }
    reg.status = "Cancelled";
    storeLib.writeStore(store);
    sendJson(res, 200, { message: "Event registration cancelled." });
    return true;
  }

  // 9. Digital Portfolio
  if (req.method === "GET" && pathname === "/api/student/portfolio") {
    sendJson(res, 200, { portfolio: buildPortfolioData(store, user) });
    return true;
  }

  if (req.method === "PUT" && pathname === "/api/student/portfolio/settings") {
    const body = await readJsonBody(req);
    const vis = String(body.visibility || "institution").toLowerCase();
    if (!["private", "institution", "link"].includes(vis)) {
      sendJson(res, 400, { error: "Select a valid portfolio visibility setting." });
      return true;
    }
    const updated = upsertStudentProfile(store, user.id, (curr) => {
      const prev = curr.portfolioSettings || {};
      let shareToken = prev.shareToken || null;
      if (vis === "link" && (!shareToken || body.regenerateToken)) {
        shareToken = crypto.randomBytes(16).toString("hex");
      } else if (vis !== "link") {
        shareToken = null;
      }
      return {
        ...curr,
        portfolioSettings: {
          visibility: vis,
          shareToken,
          showContact: Boolean(body.showContact),
          showEducation: body.showEducation !== false,
          showProjects: body.showProjects !== false,
          showInternships: body.showInternships !== false,
          showTrainings: body.showTrainings !== false,
          showAchievements: body.showAchievements !== false
        }
      };
    });
    storeLib.writeStore(store);
    sendJson(res, 200, {
      message: "Portfolio visibility settings saved.",
      settings: updated.portfolioSettings
    });
    return true;
  }

  // 10. Notifications
  if (req.method === "GET" && pathname === "/api/student/notifications") {
    const nowMs = Date.now();
    const soonMs = nowMs + 14 * 24 * 60 * 60 * 1000;
    const upcomingDeadlines = [];

    if (isVerified) {
      store.opportunities
        .filter((o) => isStudentApprovedOpportunity(o, user) && o.deadline)
        .forEach((o) => {
          const dl = parseDeadlineEndMs(o.deadline);
          if (dl && dl >= nowMs && dl <= soonMs) {
            upcomingDeadlines.push({
              kind: "opportunity",
              id: o.id,
              title: o.title,
              subtitle: o.companyName,
              date: o.deadline,
              targetView: "opportunities"
            });
          }
        });
      store.trainings
        .filter((t) => isStudentApprovedTraining(t, user) && t.registrationDeadline)
        .forEach((t) => {
          const dl = parseDeadlineEndMs(t.registrationDeadline);
          if (dl && dl >= nowMs && dl <= soonMs) {
            upcomingDeadlines.push({
              kind: "training",
              id: t.id,
              title: t.title,
              subtitle: t.companyName,
              date: t.registrationDeadline,
              targetView: "training"
            });
          }
        });
      store.events
        .filter((e) => isStudentApprovedEvent(e, user) && (e.registrationDeadline || e.dateTime))
        .forEach((e) => {
          const d = e.registrationDeadline || e.dateTime;
          const dl = parseDeadlineEndMs(d);
          if (dl && dl >= nowMs && dl <= soonMs) {
            upcomingDeadlines.push({
              kind: "event",
              id: e.id,
              title: e.title,
              subtitle: e.companyName || e.type,
              date: d,
              targetView: "events"
            });
          }
        });
    }

    upcomingDeadlines.sort((a, b) => (parseDeadlineEndMs(a.date) || 0) - (parseDeadlineEndMs(b.date) || 0));

    sendJson(res, 200, {
      notifications: myNotifications,
      upcomingDeadlines,
      unreadCount: myNotifications.filter((n) => !n.isRead).length
    });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/student/notifications/read-all") {
    store.notifications.forEach((n) => {
      if (n.userId === user.id) n.isRead = true;
    });
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true });
    return true;
  }

  const readNoteMatch = pathname.match(/^\/api\/student\/notifications\/([^/]+)\/read$/);
  if (req.method === "POST" && readNoteMatch) {
    const noteId = decodeURIComponent(readNoteMatch[1]);
    const note = store.notifications.find((n) => n.id === noteId && n.userId === user.id);
    if (!note) {
      sendJson(res, 404, { error: "Notification not found." });
      return true;
    }
    note.isRead = true;
    storeLib.writeStore(store);
    sendJson(res, 200, { ok: true, notification: note });
    return true;
  }

  sendJson(res, 404, { error: "Student endpoint not found." });
  return true;
}

module.exports = {
  handleStudentApi,
  createNotification,
  evaluateOpportunityForStudent,
  evaluateTrainingForStudent,
  sanitizeEventForStudent
};
