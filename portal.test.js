"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "portal-test-"));
const dataFile = path.join(tmpDir, "portal-store.json");
process.env.PORTAL_DATA_FILE = dataFile;
process.env.SESSION_SECRET = "test-session-secret-key-at-least-32-chars";

const { createPortalServer } = require("../server");
const storeLib = require("../server/store");

async function startServer() {
  const server = createPortalServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function api(baseUrl, pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { res, json, text };
}

function extractCookie(res) {
  const setCookie = res.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  assert.match(setCookie, /HttpOnly/i);
  return setCookie.split(";")[0];
}

test("end-to-end validation, verification authority, and institute restriction", async (t) => {
  // Provision Platform Admin via CLI (no hard-coded runtime credentials)
  execFileSync(
    process.execPath,
    [
      path.join(__dirname, "..", "scripts", "provision-admin.js"),
      "--email",
      "admin@portal.test",
      "--name",
      "Portal Admin",
      "--password",
      "StrongAdminPass!2026"
    ],
    { env: { ...process.env, PORTAL_DATA_FILE: dataFile } }
  );

  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Static pages serve 200 and hero uses responsive non-overflow diagram
  for (const p of ["/", "/index.html", "/register.html", "/login.html", "/portal.html"]) {
    const { res } = await api(baseUrl, p);
    assert.equal(res.status, 200, `${p} should return 200`);
  }
  const indexRes = await api(baseUrl, "/index.html");
  assert.match(indexRes.text, /class="hero-diagram"/);
  assert.doesNotMatch(indexRes.text, /Faculty ID|Employee ID/i);

  // 2. Approved institutes list starts empty (zero fabricated orgs)
  let instList = await api(baseUrl, "/api/institutes/approved");
  assert.equal(instList.res.status, 200);
  assert.deepEqual(instList.json.institutes, []);

  // 3. Student registration fails when no approved institutes exist or arbitrary institution is passed
  const studentNoInst = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "12345678",
      email: "bad-email",
      phone: "123",
      institutionId: "arbitrary-inst",
      department: "2324567876543",
      program: "32435466876543",
      studyYear: "334567987654",
      enrollmentNumber: "!",
      password: "short",
      passwordConfirm: "mismatch"
    }
  });
  assert.equal(studentNoInst.res.status, 400);
  assert.ok(studentNoInst.json.errors.fullName);
  assert.ok(studentNoInst.json.errors.email);
  assert.ok(studentNoInst.json.errors.phone);
  assert.ok(studentNoInst.json.errors.institutionId);
  assert.ok(studentNoInst.json.errors.password);
  assert.ok(studentNoInst.json.errors.passwordConfirm);

  // 4. Public admin registration and self-verified status are rejected
  const adminReg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "admin",
      email: "rogue@example.com",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(adminReg.res.status, 400);

  const selfVerifyAttempt = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "institution",
      institutionName: "Northbridge Institute of Technology",
      email: "placement@northbridge.edu",
      verificationStatus: "Verified",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(selfVerifyAttempt.res.status, 400);

  // 5. Valid Institute & Company registrations start in Pending verification (no Department/Designation on Institute)
  const instReg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "institution",
      institutionName: "  Northbridge Institute of Technology  ",
      email: "PLACEMENT@Northbridge.edu",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(instReg.res.status, 201);
  assert.equal(instReg.json.user.verificationStatus, "Pending verification");
  assert.equal(instReg.json.user.email, "placement@northbridge.edu");
  assert.equal(instReg.json.user.office, undefined);
  assert.equal(instReg.json.user.designation, undefined);
  const instId = instReg.json.user.institutionId;

  const inst2Reg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "institution",
      institutionName: "Westview University",
      email: "dean@westview.edu",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(inst2Reg.res.status, 201);
  const inst2Id = inst2Reg.json.user.institutionId;

  const compReg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "company",
      companyName: "Acme Engineering Systems",
      email: "hr@acme-eng.com",
      businessDetails: "Industrial automation and embedded software engineering partner.",
      recruiterName: "Maria O'Connor",
      recruiterRole: "Campus Recruiter",
      recruiterPhone: "4155550192",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(compReg.res.status, 201);
  assert.equal(compReg.json.user.verificationStatus, "Pending verification");

  // Pending institute must NOT appear in approved list or be usable by students
  instList = await api(baseUrl, "/api/institutes/approved");
  assert.deepEqual(instList.json.institutes, []);

  // Unverified institute cannot access verification queue (403)
  const instLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "placement@northbridge.edu", password: "StrongPassword123" }
  });
  assert.equal(instLogin.res.status, 200);
  const instCookie = extractCookie(instLogin.res);

  const pendingInstQueue = await api(baseUrl, "/api/institute/verification-queue", {
    headers: { Cookie: instCookie }
  });
  assert.equal(pendingInstQueue.res.status, 403);

  // 6. Platform Admin verifies both institutes; Company cannot access admin queue
  const compLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "hr@acme-eng.com", password: "StrongPassword123" }
  });
  const compCookie = extractCookie(compLogin.res);
  const compAdminTry = await api(baseUrl, "/api/admin/verification-queue", {
    headers: { Cookie: compCookie }
  });
  assert.equal(compAdminTry.res.status, 403);

  const adminLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "admin@portal.test", password: "StrongAdminPass!2026" }
  });
  assert.equal(adminLogin.res.status, 200);
  const adminCookie = extractCookie(adminLogin.res);

  for (const targetInstId of [instId, inst2Id]) {
    const approveInst = await api(baseUrl, "/api/admin/verify", {
      method: "POST",
      headers: { Cookie: adminCookie },
      body: { targetType: "institute", targetId: targetInstId, outcome: "Verified" }
    });
    assert.equal(approveInst.res.status, 200);
  }

  // Approved institutes now appear in /api/institutes/approved
  instList = await api(baseUrl, "/api/institutes/approved");
  assert.equal(instList.json.institutes.length, 2);

  // 7. Student & Faculty text-entry validation against approved institute (rejects numeric garbage and non-10-digit/non-digit phones)
  for (const invalidPhone of ["919876543210", "987654321", "+91 98765 43210", "98765-43210", "98765abc10"]) {
    const badPhoneStudent = await api(baseUrl, "/api/auth/register", {
      method: "POST",
      body: {
        role: "student",
        fullName: "Aarav Patel",
        email: "aarav@northbridge.edu",
        phone: invalidPhone,
        institutionId: instId,
        department: "Computer Science & Engineering",
        program: "B.Tech / B.E.",
        studyYear: "Third Year",
        enrollmentNumber: "2026001",
        password: "StrongPassword123",
        passwordConfirm: "StrongPassword123"
      }
    });
    assert.equal(badPhoneStudent.res.status, 400, `Phone "${invalidPhone}" must be rejected`);
    assert.ok(badPhoneStudent.json.errors.phone, `Expected phone error for "${invalidPhone}"`);
  }

  const badTextStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Aarav Patel",
      email: "aarav@northbridge.edu",
      phone: "9876543210",
      institutionId: instId,
      department: "2324567876543",
      program: "32435466876543",
      studyYear: "334567987654",
      enrollmentNumber: "2026001",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(badTextStudent.res.status, 400);
  assert.ok(badTextStudent.json.errors.department);
  assert.ok(badTextStudent.json.errors.program);
  assert.ok(badTextStudent.json.errors.studyYear);

  // Also reject arbitrary/unapproved institute name or ID even when text fields are valid
  const unapprovedInstStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Aarav Patel",
      email: "aarav@northbridge.edu",
      phone: "9876543210",
      institutionId: "Not Approved Institute",
      department: "Artificial Intelligence & Robotics",
      program: "B.Tech AI & Robotics (Hons)",
      studyYear: "3rd Year - Sem 5",
      enrollmentNumber: "2026001",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(unapprovedInstStudent.res.status, 400);
  assert.ok(unapprovedInstStudent.json.errors.institutionId);

  // Reject non-digit roll/enrollment numbers
  const nonDigitRollStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Aarav Patel",
      email: "aarav@northbridge.edu",
      phone: "9876543210",
      institutionId: instId,
      department: "Artificial Intelligence & Robotics",
      program: "B.Tech AI & Robotics (Hons)",
      studyYear: "3rd Year - Sem 5",
      enrollmentNumber: "NB2026-001",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(nonDigitRollStudent.res.status, 400);
  assert.ok(nonDigitRollStudent.json.errors.enrollmentNumber);

  const validStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "  Aarav Patel  ",
      email: "aarav@northbridge.edu",
      phone: "9876543210",
      institutionId: instId,
      department: "  Artificial Intelligence & Robotics  ",
      program: "  B.Tech AI & Robotics (Hons)  ",
      studyYear: "  3rd Year - Sem 5  ",
      enrollmentNumber: "2026001",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(validStudent.res.status, 201);
  assert.equal(validStudent.json.user.verificationStatus, "Pending verification");
  assert.equal(validStudent.json.user.department, "Artificial Intelligence & Robotics");
  assert.equal(validStudent.json.user.program, "B.Tech AI & Robotics (Hons)");
  assert.equal(validStudent.json.user.studyYear, "3rd Year - Sem 5");
  assert.equal(validStudent.json.user.enrollmentNumber, "2026001");
  const studentId = validStudent.json.user.id;

  // Duplicate roll/enrollment number within same institution rejected (409)
  const dupRollStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Riya Sharma",
      email: "riya@northbridge.edu",
      phone: "9876543211",
      institutionId: instId,
      department: "Computer Science & Engineering",
      program: "B.Tech",
      studyYear: "3",
      enrollmentNumber: "2026001",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(dupRollStudent.res.status, 409);
  assert.ok(dupRollStudent.json.errors.enrollmentNumber);

  // Valid Faculty registration with custom designation text (not restricted to a hard-coded list)
  const validFaculty = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "faculty",
      fullName: "Dr. Meera Nair",
      email: "meera.nair@northbridge.edu",
      institutionId: instId,
      department: "  Applied AI & Systems  ",
      designation: "  Professor of Practice  ",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(validFaculty.res.status, 201);
  assert.equal(validFaculty.json.user.verificationStatus, "Pending verification");
  assert.equal(validFaculty.json.user.department, "Applied AI & Systems");
  assert.equal(validFaculty.json.user.designation, "Professor of Practice");
  const facultyId = validFaculty.json.user.id;

  // 8. Student cannot verify themselves or access institute/admin verification endpoints
  const studentLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "aarav@northbridge.edu", password: "StrongPassword123" }
  });
  const studentCookie = extractCookie(studentLogin.res);
  const selfApprove = await api(baseUrl, "/api/institute/verify", {
    method: "POST",
    headers: { Cookie: studentCookie },
    body: { userId: studentId, outcome: "Verified" }
  });
  assert.equal(selfApprove.res.status, 403);

  // Platform Admin cannot directly verify students/faculty through institute endpoint (403)
  const adminStudentTry = await api(baseUrl, "/api/institute/verify", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { userId: studentId, outcome: "Verified" }
  });
  assert.equal(adminStudentTry.res.status, 403);

  // Cross-institution isolation: Westview University cannot verify Northbridge student
  const inst2Login = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "dean@westview.edu", password: "StrongPassword123" }
  });
  const inst2Cookie = extractCookie(inst2Login.res);
  const crossVerify = await api(baseUrl, "/api/institute/verify", {
    method: "POST",
    headers: { Cookie: inst2Cookie },
    body: { userId: studentId, outcome: "Verified" }
  });
  assert.equal(crossVerify.res.status, 403);

  // 9. Verified Northbridge Institute sees queue, integration status, and verifies Student + requests correction on Faculty
  const instQueue = await api(baseUrl, "/api/institute/verification-queue", {
    headers: { Cookie: instCookie }
  });
  assert.equal(instQueue.res.status, 200);
  assert.equal(instQueue.json.integration.connected, false);
  assert.equal(instQueue.json.queue.length, 2);

  // Bulk verify without roster integration is blocked
  const bulkBlocked = await api(baseUrl, "/api/institute/verify-bulk", {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { userIds: [studentId, facultyId] }
  });
  assert.equal(bulkBlocked.res.status, 400);

  // Needs correction requires a reason
  const missingReason = await api(baseUrl, "/api/institute/verify", {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { userId: facultyId, outcome: "Needs correction", reason: "" }
  });
  assert.equal(missingReason.res.status, 400);

  const verifyStudent = await api(baseUrl, "/api/institute/verify", {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { userId: studentId, outcome: "Verified" }
  });
  assert.equal(verifyStudent.res.status, 200);

  const correctFaculty = await api(baseUrl, "/api/institute/verify", {
    method: "POST",
    headers: { Cookie: instCookie },
    body: {
      userId: facultyId,
      outcome: "Needs correction",
      reason: "Please update to your official department email address."
    }
  });
  assert.equal(correctFaculty.res.status, 200);

  // 9b. When institutional roster integration records exist, exact matches can be bulk verified while conflicts stay manual
  const matchStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Neha Kulkarni",
      email: "neha@northbridge.edu",
      phone: "9876543219",
      institutionId: instId,
      department: "Information Technology",
      program: "B.Tech / B.E.",
      studyYear: "Second Year",
      enrollmentNumber: "2026002",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(matchStudent.res.status, 201);

  const conflictStudent = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Mismatch Name",
      email: "mismatch@northbridge.edu",
      phone: "9876543220",
      institutionId: instId,
      department: "Information Technology",
      program: "B.Tech / B.E.",
      studyYear: "Second Year",
      enrollmentNumber: "2026003",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(conflictStudent.res.status, 201);

  const storeWithRoster = storeLib.readStore();
  storeWithRoster.rosterRecords.push(
    {
      institutionId: instId,
      role: "student",
      enrollmentNumber: "2026002",
      fullName: "Neha Kulkarni",
      department: "Information Technology",
      email: "neha@northbridge.edu"
    },
    {
      institutionId: instId,
      role: "student",
      enrollmentNumber: "2026003",
      fullName: "Expected Student",
      department: "Information Technology",
      email: "mismatch@northbridge.edu"
    }
  );
  storeLib.writeStore(storeWithRoster);

  const rosterQueue = await api(baseUrl, "/api/institute/verification-queue", {
    headers: { Cookie: instCookie }
  });
  assert.equal(rosterQueue.res.status, 200);
  assert.equal(rosterQueue.json.integration.connected, true);

  const matchedItem = rosterQueue.json.queue.find((q) => q.id === matchStudent.json.user.id);
  const conflictItem = rosterQueue.json.queue.find((q) => q.id === conflictStudent.json.user.id);
  assert.equal(matchedItem.match.matchStatus, "Matched");
  assert.equal(matchedItem.match.canBulkVerify, true);
  assert.equal(conflictItem.match.matchStatus, "Conflict");
  assert.equal(conflictItem.match.canBulkVerify, false);

  const bulkResult = await api(baseUrl, "/api/institute/verify-bulk", {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { userIds: [matchStudent.json.user.id, conflictStudent.json.user.id] }
  });
  assert.equal(bulkResult.res.status, 200);
  assert.deepEqual(bulkResult.json.verifiedIds, [matchStudent.json.user.id]);
  assert.equal(bulkResult.json.skipped.length, 1);

  // 10. Passwords are stored hashed, never plaintext
  const stored = storeLib.readStore();
  assert.ok(stored.users.every((u) => u.passwordHash && u.passwordHash.includes(":")));
  const rawStoreText = fs.readFileSync(dataFile, "utf8");
  assert.doesNotMatch(rawStoreText, /StrongPassword123/);
  assert.doesNotMatch(rawStoreText, /StrongAdminPass!2026/);
});

test("Phase 2 Student Module: profile, uploads, skills+certificates, institution-approved opportunities, applications, training, internships, events, portfolio, and notifications", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Student Module static assets serve 200
  for (const p of [
    "/student.html",
    "/portfolio.html",
    "/styles/student.css",
    "/scripts/student.js",
    "/scripts/portfolio.js"
  ]) {
    const { res } = await api(baseUrl, p);
    assert.equal(res.status, 200, `${p} should return 200`);
  }

  const stored = storeLib.readStore();
  const northbridge = stored.institutes.find((i) => i.name.includes("Northbridge"));
  const westview = stored.institutes.find((i) => i.name.includes("Westview"));
  assert.ok(northbridge && westview);

  // Login as verified student (aarav@northbridge.edu), pending student (mismatch@northbridge.edu), and company user
  const aaravLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "aarav@northbridge.edu", password: "StrongPassword123" }
  });
  assert.equal(aaravLogin.res.status, 200);
  const aaravCookie = extractCookie(aaravLogin.res);
  const aaravId = aaravLogin.json.user.id;

  const pendingLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "mismatch@northbridge.edu", password: "StrongPassword123" }
  });
  assert.equal(pendingLogin.res.status, 200);
  const pendingCookie = extractCookie(pendingLogin.res);

  const compLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "hr@acme-eng.com", password: "StrongPassword123" }
  });
  const compCookie = extractCookie(compLogin.res);

  // 2. Role & verification gating
  const unauthOverview = await api(baseUrl, "/api/student/overview");
  assert.equal(unauthOverview.res.status, 401);

  const compStudentTry = await api(baseUrl, "/api/student/overview", {
    headers: { Cookie: compCookie }
  });
  assert.equal(compStudentTry.res.status, 403);

  const pendingOppsTry = await api(baseUrl, "/api/student/opportunities", {
    headers: { Cookie: pendingCookie }
  });
  assert.equal(pendingOppsTry.res.status, 403);

  // 3. Student profile, education, projects, achievements
  const profGet = await api(baseUrl, "/api/student/profile", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(profGet.res.status, 200);
  assert.equal(profGet.json.uploadConfig.maxFileSizeBytes, 5 * 1024 * 1024);

  // CGPA 0 rejected; CGPA N/A + optional availability accepted
  const zeroCgpaTry = await api(baseUrl, "/api/student/profile", {
    method: "PUT",
    headers: { Cookie: aaravCookie },
    body: {
      fullName: "Aarav Patel",
      phone: "9876543210",
      department: "Computer Science & Engineering",
      program: "B.Tech / B.E.",
      studyYear: "Third Year",
      cgpa: "0",
      cgpaNotApplicable: false
    }
  });
  assert.equal(zeroCgpaTry.res.status, 400);
  assert.ok(zeroCgpaTry.json.errors.cgpa);

  const lowCgpaTry = await api(baseUrl, "/api/student/profile", {
    method: "PUT",
    headers: { Cookie: aaravCookie },
    body: {
      fullName: "Aarav Patel",
      phone: "9876543210",
      department: "Computer Science & Engineering",
      program: "B.Tech / B.E.",
      studyYear: "Third Year",
      cgpa: "1",
      cgpaNotApplicable: false
    }
  });
  assert.equal(lowCgpaTry.res.status, 400);
  assert.ok(lowCgpaTry.json.errors.cgpa);

  const cgpaNaTry = await api(baseUrl, "/api/student/profile", {
    method: "PUT",
    headers: { Cookie: aaravCookie },
    body: {
      fullName: "Aarav Patel",
      phone: "9876543210",
      department: "Computer Science & Engineering",
      program: "B.Tech / B.E.",
      studyYear: "Third Year",
      availability: "",
      cgpa: "",
      cgpaNotApplicable: true,
      educationNotApplicable: true
    }
  });
  assert.equal(cgpaNaTry.res.status, 200);
  assert.equal(cgpaNaTry.json.profile.cgpa, null);
  assert.equal(cgpaNaTry.json.profile.cgpaNotApplicable, true);

  const profUpdate = await api(baseUrl, "/api/student/profile", {
    method: "PUT",
    headers: { Cookie: aaravCookie },
    body: {
      fullName: "Aarav Patel",
      phone: "9876543210",
      department: "Computer Science & Engineering",
      program: "B.Tech / B.E.",
      studyYear: "Third Year",
      headline: "Embedded & Backend Systems Student",
      bio: "Building reliable telemetry systems and coursework projects.",
      city: "Pune",
      availability: "Summer 2027",
      cgpa: "8.75",
      interests: "Embedded Systems, Cloud APIs",
      preferredRoles: "Software Intern",
      preferredLocations: "Pune, Remote",
      preferredModes: "Hybrid, Remote"
    }
  });
  assert.equal(profUpdate.res.status, 200);
  assert.equal(profUpdate.json.profile.cgpa, 8.75);

  for (const badYear of ["abcd", "202", "20234", "0000", "2099"]) {
    const badEdu = await api(baseUrl, "/api/student/profile/education", {
      method: "POST",
      headers: { Cookie: aaravCookie },
      body: {
        degree: "B.Tech",
        institution: "Northbridge Institute of Technology",
        startYear: badYear
      }
    });
    assert.equal(badEdu.res.status, 400, `Year "${badYear}" must be rejected`);
    assert.ok(badEdu.json.errors.startYear);
  }

  const eduAdd = await api(baseUrl, "/api/student/profile/education", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: {
      degree: "B.Tech",
      institution: "Northbridge Institute of Technology",
      fieldOfStudy: "Computer Science",
      startYear: "2023",
      endYear: "2027",
      grade: "8.75 CGPA"
    }
  });
  assert.equal(eduAdd.res.status, 201);

  const expAdd = await api(baseUrl, "/api/student/profile/experience", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: {
      kind: "project",
      title: "Campus Sensor Telemetry",
      organization: "Northbridge Robotics Lab",
      startDate: "2026-01",
      endDate: "2026-05",
      description: "Designed a low-power sensor logger using Node.js and MQTT.",
      skillsUsed: "Node.js, MQTT"
    }
  });
  assert.equal(expAdd.res.status, 201);

  const achAdd = await api(baseUrl, "/api/student/profile/achievements", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: {
      title: "Dean's Merit List",
      issuer: "Northbridge Institute of Technology",
      date: "2026-04",
      description: "Recognized for top 5% academic standing."
    }
  });
  assert.equal(achAdd.res.status, 201);

  // 4. Multipart Document & Skill Certificate uploads (with magic-byte & size checks)
  const validPdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n", "utf8");
  const validPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const spoofedPdfBytes = Buffer.from("NOT_A_REAL_PDF_SCRIPT", "utf8");

  // Spoofed PDF rejected
  const badDocFd = new FormData();
  badDocFd.append("documentType", "Academic Transcript / Marksheet");
  badDocFd.append("title", "Fake PDF");
  badDocFd.append("file", new Blob([spoofedPdfBytes], { type: "application/pdf" }), "fake.pdf");
  const badDocRes = await fetch(`${baseUrl}/api/student/documents`, {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: badDocFd
  });
  assert.equal(badDocRes.status, 400);

  // Valid document starts as Uploaded (never auto-Verified), then submitted to Verification Pending
  const goodDocFd = new FormData();
  goodDocFd.append("documentType", "Academic Transcript / Marksheet");
  goodDocFd.append("title", "Semester 5 Marksheet");
  goodDocFd.append("submitForVerification", "false");
  goodDocFd.append("file", new Blob([validPdfBytes], { type: "application/pdf" }), "transcript.pdf");
  const goodDocRes = await fetch(`${baseUrl}/api/student/documents`, {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: goodDocFd
  });
  assert.equal(goodDocRes.status, 201);
  const goodDocJson = await goodDocRes.json();
  assert.equal(goodDocJson.document.status, "Uploaded");
  const docId = goodDocJson.document.id;

  const submitDoc = await api(baseUrl, `/api/student/documents/${docId}/submit`, {
    method: "POST",
    headers: { Cookie: aaravCookie }
  });
  assert.equal(submitDoc.res.status, 200);
  assert.equal(submitDoc.json.document.status, "Verification Pending");

  // Protected document download works for owner, denied for another student
  const docOwnerFile = await fetch(`${baseUrl}/api/student/documents/${docId}/file`, {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(docOwnerFile.status, 200);
  const docOtherStudentFile = await fetch(`${baseUrl}/api/student/documents/${docId}/file`, {
    headers: { Cookie: pendingCookie }
  });
  assert.equal(docOtherStudentFile.status, 404);

  // 5. Skills & Certificates: certificate is mandatory, no test/quiz required
  const noCertFd = new FormData();
  noCertFd.append("skillName", "Node.js");
  noCertFd.append("certificateTitle", "Backend Cert");
  noCertFd.append("issuer", "OpenJS Foundation");
  noCertFd.append("issueDate", "2026-06");
  const noCertRes = await fetch(`${baseUrl}/api/student/skills`, {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: noCertFd
  });
  assert.equal(noCertRes.status, 400);

  const skillFd = new FormData();
  skillFd.append("skillName", "Node.js");
  skillFd.append("certificateTitle", "Backend Application Development");
  skillFd.append("issuer", "OpenJS Academy");
  skillFd.append("issueDate", "2026-06");
  skillFd.append("certificateFile", new Blob([validPngBytes], { type: "image/png" }), "node-cert.png");
  const skillRes = await fetch(`${baseUrl}/api/student/skills`, {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: skillFd
  });
  assert.equal(skillRes.status, 201);
  const skillJson = await skillRes.json();
  assert.equal(skillJson.skill.verificationStatus, "Verification Pending");
  const skillId = skillJson.skill.id;

  // Replace certificate works while Verification Pending
  const repSkillFd = new FormData();
  repSkillFd.append("certificateTitle", "Updated Backend Application Development");
  repSkillFd.append("certificateFile", new Blob([validPdfBytes], { type: "application/pdf" }), "node-cert.pdf");
  const repSkillRes = await fetch(`${baseUrl}/api/student/skills/${skillId}/certificate`, {
    method: "PUT",
    headers: { Cookie: aaravCookie },
    body: repSkillFd
  });
  assert.equal(repSkillRes.status, 200);

  // 6. Seed real company-submitted opportunities, trainings, internships, and events directly in store
  //    Verify server strictly filters out unapproved, inactive, faculty-only, and cross-institution listings!
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const s2 = storeLib.readStore();
  s2.opportunities.push(
    {
      id: "opp_approved_student",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Backend Engineering Intern",
      type: "Internship",
      description: "Build APIs and telemetry pipelines.",
      deliveryMode: "Hybrid",
      location: "Pune",
      duration: "6 months",
      stipendOrSalary: "INR 25,000 / month",
      requiredSkills: ["Node.js", "SQL"],
      preferredSkills: ["Docker"],
      eligibility: {
        allowedDepartments: ["Computer Science & Engineering"],
        minCgpa: 7.5
      },
      requiredDocuments: ["Academic Transcript / Marksheet", "Resume / CV"],
      startDate: futureDate,
      deadline: futureDate,
      audience: ["student"],
      institutionApprovalStatus: "Approved",
      isActive: true,
      approvedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    },
    {
      id: "opp_pending_hidden",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Unapproved Draft Role",
      type: "Job",
      audience: ["student"],
      institutionApprovalStatus: "Pending",
      isActive: true
    },
    {
      id: "opp_faculty_only",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Faculty Research Grant",
      type: "Project",
      audience: ["faculty"],
      institutionApprovalStatus: "Approved",
      isActive: true
    },
    {
      id: "opp_other_inst",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: westview.id,
      title: "Westview Only Role",
      type: "Job",
      audience: ["student"],
      institutionApprovalStatus: "Approved",
      isActive: true
    }
  );

  s2.trainings.push(
    {
      id: "trn_paid_approved",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Industrial Embedded Systems Bootcamp",
      description: "Hands-on RTOS & firmware program.",
      topics: ["RTOS", "C", "Telemetry"],
      deliveryMode: "Hybrid",
      location: "Pune",
      startDate: futureDate,
      endDate: futureDate,
      registrationDeadline: futureDate,
      capacity: 1,
      isPaid: true,
      price: 2500,
      currency: "INR",
      feeIncludes: "Lab hardware kit and completion certificate",
      paymentTerms: "Payable at campus training desk before day 1",
      cancellationTerms: "Full refund up to 48 hours before start",
      audience: ["student"],
      institutionApprovalStatus: "Approved",
      isActive: true
    },
    {
      id: "trn_pending_hidden",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Pending Training",
      audience: ["student"],
      institutionApprovalStatus: "Pending",
      isActive: true
    }
  );

  s2.internships.push(
    {
      id: "int_aarav_1",
      studentId: aaravId,
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Summer Systems Internship",
      deliveryMode: "Hybrid",
      location: "Pune",
      startDate: "2026-05-01",
      endDate: "2026-07-31",
      mentorName: "Rohan Deshmukh",
      mentorTitle: "Principal Engineer",
      mentorContactAuthorized: "rohan.mentor@acme-eng.com",
      progressStatus: "Completed",
      mentorFeedback: [{ author: "Rohan Deshmukh", date: "2026-07-30", comment: "Delivered reliable telemetry service." }],
      completionRecord: {
        completedAt: "2026-07-31",
        summary: "Completed 12-week backend telemetry internship."
      }
    },
    {
      id: "int_other_student",
      studentId: "someone_else",
      companyId: "cmp_1",
      companyName: "Acme Engineering Systems",
      institutionId: northbridge.id,
      title: "Other Student Internship",
      progressStatus: "Active"
    }
  );

  s2.events.push({
    id: "evt_approved_1",
    companyId: "cmp_1",
    companyName: "Acme Engineering Systems",
    institutionId: northbridge.id,
    title: "Embedded AI Guest Lecture",
    type: "Guest Lecture",
    topic: "Edge inference architecture",
    description: "Interactive engineering seminar.",
    dateTime: `${futureDate}T10:00:00Z`,
    venueOrMode: "Campus Auditorium",
    intendedAudience: "All Engineering Students",
    registrationDeadline: futureDate,
    capacity: 50,
    representativeInfo: {
      name: "Ananya Verma",
      title: "Lead Architect",
      organization: "Acme Engineering Systems"
    },
    privateInstitutionNotes: "Internal MoU budget note - DO NOT EXPOSE",
    privateContact: "private-dean@northbridge.edu",
    audience: ["student"],
    institutionApprovalStatus: "Approved",
    isActive: true
  });

  storeLib.writeStore(s2);

  // Student sees ONLY opp_approved_student
  const oppList = await api(baseUrl, "/api/student/opportunities", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(oppList.res.status, 200);
  assert.equal(oppList.json.opportunities.length, 1);
  assert.equal(oppList.json.opportunities[0].id, "opp_approved_student");
  assert.equal(oppList.json.opportunities[0].eligibilityAssessment.status, "Awaiting information"); // Missing Resume / CV

  for (const hiddenId of ["opp_pending_hidden", "opp_faculty_only", "opp_other_inst"]) {
    const hiddenDetail = await api(baseUrl, `/api/student/opportunities/${hiddenId}`, {
      headers: { Cookie: aaravCookie }
    });
    assert.equal(hiddenDetail.res.status, 404);
  }

  // Applying while missing Resume / CV is blocked on server (400)
  const blockedApply = await api(baseUrl, "/api/student/opportunities/opp_approved_student/apply", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: { coverNote: "Looking forward to contributing." }
  });
  assert.equal(blockedApply.res.status, 400);

  // Upload required Resume / CV, then apply succeeds
  const resumeFd = new FormData();
  resumeFd.append("documentType", "Resume / CV");
  resumeFd.append("title", "Aarav Resume");
  resumeFd.append("submitForVerification", "true");
  resumeFd.append("file", new Blob([validPdfBytes], { type: "application/pdf" }), "resume.pdf");
  const resumeRes = await fetch(`${baseUrl}/api/student/documents`, {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: resumeFd
  });
  assert.equal(resumeRes.status, 201);

  const validApply = await api(baseUrl, "/api/student/opportunities/opp_approved_student/apply", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: { coverNote: "Excited to build telemetry APIs." }
  });
  assert.equal(validApply.res.status, 201);
  assert.equal(validApply.json.application.status, "Applied");

  // Duplicate application rejected (409)
  const dupApply = await api(baseUrl, "/api/student/opportunities/opp_approved_student/apply", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: { coverNote: "Duplicate try" }
  });
  assert.equal(dupApply.res.status, 409);

  // Applications list shows real status & history
  const appsRes = await api(baseUrl, "/api/student/applications", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(appsRes.res.status, 200);
  assert.equal(appsRes.json.applications.length, 1);
  assert.equal(appsRes.json.applications[0].statusHistory.length, 1);

  // 7. Paid Training displays transparent price + prevents duplicate & overbooking
  const trList = await api(baseUrl, "/api/student/trainings", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(trList.res.status, 200);
  assert.equal(trList.json.trainings.length, 1);
  assert.equal(trList.json.trainings[0].priceDisplay, "INR 2,500");

  const trReg = await api(baseUrl, "/api/student/trainings/trn_paid_approved/register", {
    method: "POST",
    headers: { Cookie: aaravCookie }
  });
  assert.equal(trReg.res.status, 201);
  assert.equal(trReg.json.registration.status, "Pending Fee Confirmation");

  const trDup = await api(baseUrl, "/api/student/trainings/trn_paid_approved/register", {
    method: "POST",
    headers: { Cookie: aaravCookie }
  });
  assert.equal(trDup.res.status, 409);

  // Another verified student from Northbridge cannot overbook capacity=1
  const s3 = storeLib.readStore();
  const neha = s3.users.find((u) => u.email === "neha@northbridge.edu");
  assert.equal(neha.verificationStatus, "Verified");
  const nehaLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "neha@northbridge.edu", password: "StrongPassword123" }
  });
  const nehaCookie = extractCookie(nehaLogin.res);
  const trOverbook = await api(baseUrl, "/api/student/trainings/trn_paid_approved/register", {
    method: "POST",
    headers: { Cookie: nehaCookie }
  });
  assert.equal(trOverbook.res.status, 409);

  // 8. Internships & Events (privacy & scoping)
  const internRes = await api(baseUrl, "/api/student/internships", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(internRes.res.status, 200);
  assert.equal(internRes.json.internships.length, 1);
  assert.equal(internRes.json.internships[0].id, "int_aarav_1");

  const evList = await api(baseUrl, "/api/student/events", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(evList.res.status, 200);
  assert.equal(evList.json.events.length, 1);
  assert.equal(evList.json.events[0].privateInstitutionNotes, undefined);
  assert.equal(evList.json.events[0].privateContact, undefined);

  const evReg = await api(baseUrl, "/api/student/events/evt_approved_1/register", {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: { action: "register" }
  });
  assert.equal(evReg.res.status, 201);

  // 9. Portfolio & Shareable link controls + Notifications
  const portGet = await api(baseUrl, "/api/student/portfolio", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(portGet.res.status, 200);
  assert.equal(portGet.json.portfolio.skills[0].verificationStatus, "Verification Pending");
  assert.equal(portGet.json.portfolio.internships.length, 1);

  const shareSave = await api(baseUrl, "/api/student/portfolio/settings", {
    method: "PUT",
    headers: { Cookie: aaravCookie },
    body: { visibility: "link", showContact: false }
  });
  assert.equal(shareSave.res.status, 200);
  const token = shareSave.json.settings.shareToken;
  assert.ok(token);

  const publicPort = await api(baseUrl, `/api/portfolio/shared/${token}`);
  assert.equal(publicPort.res.status, 200);
  assert.equal(publicPort.json.portfolio.student.email, undefined);
  assert.equal(publicPort.json.portfolio.skills[0].verificationStatus, "Verification Pending");

  const notifsRes = await api(baseUrl, "/api/student/notifications", {
    headers: { Cookie: aaravCookie }
  });
  assert.equal(notifsRes.res.status, 200);
  assert.ok(notifsRes.json.notifications.length >= 3);
  assert.ok(notifsRes.json.upcomingDeadlines.length >= 1);

  const markAll = await api(baseUrl, "/api/student/notifications/read-all", {
    method: "POST",
    headers: { Cookie: aaravCookie }
  });
  assert.equal(markAll.res.status, 200);
});

test("Phase 3 Faculty Module: registration, profile, approved opportunities, FDPs/training, bidirectional collaborations, research/engagements, events, activities, and institution visibility", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Static assets serve 200 and no Faculty ID / Employee ID prompts exist
  for (const p of ["/faculty.html", "/styles/faculty.css", "/scripts/faculty.js", "/scripts/api-client.js"]) {
    const { res } = await api(baseUrl, p);
    assert.equal(res.status, 200, `${p} should return 200`);
  }
  const facHtml = await api(baseUrl, "/faculty.html");
  assert.doesNotMatch(facHtml.text, /Faculty ID|Employee ID/i);

  // Read store from earlier tests to get Northbridge Institute, its verified staff, and Acme Company
  const storeSnap = storeLib.readStore();
  const northbridge = storeSnap.institutes.find((i) => i.name === "Northbridge Institute of Technology");
  const westview = storeSnap.institutes.find((i) => i.name === "Westview University");
  assert.ok(northbridge && westview);

  const instStaff = storeSnap.users.find((u) => u.role === "institution" && u.institutionId === northbridge.id);
  const instLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: instStaff.email, password: "StrongPassword123" }
  });
  assert.equal(instLogin.res.status, 200);
  const instCookie = extractCookie(instLogin.res);

  // Create & verify a company recruiter user via Admin for bidirectional collaboration tests
  const compReg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "company",
      companyName: "Nova Robotics Labs",
      email: "talent@novarobotics.test",
      businessDetails: "Industrial robotics, embedded telemetry, and academic FDP partner.",
      recruiterName: "Kavita Rao",
      recruiterRole: "University Relations Lead",
      recruiterPhone: "9820011223",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(compReg.res.status, 201);
  const novaCompanyId = compReg.json.user.companyId;

  const adminLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "admin@portal.test", password: "StrongAdminPass!2026" }
  });
  const adminCookie = extractCookie(adminLogin.res);
  const verifyComp = await api(baseUrl, "/api/admin/verify", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { targetType: "company", targetId: novaCompanyId, outcome: "Verified", reason: "Verified partner" }
  });
  assert.equal(verifyComp.res.status, 200);

  const compLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "talent@novarobotics.test", password: "StrongPassword123" }
  });
  const compCookie = extractCookie(compLogin.res);

  // 2. Register two faculty members (without Faculty ID; one with optional phone)
  const fac1Reg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "faculty",
      fullName: "Dr. Meera Iyer",
      email: "meera.iyer@northbridge.edu",
      phone: "9811122334",
      institutionId: northbridge.id,
      department: "Computer Science & Engineering",
      designation: "Associate Professor",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(fac1Reg.res.status, 201);
  assert.equal(fac1Reg.json.user.verificationStatus, "Pending verification");
  const fac1Id = fac1Reg.json.user.id;

  const fac2Reg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "faculty",
      fullName: "Prof. Vikram Sen",
      email: "vikram.sen@northbridge.edu",
      institutionId: northbridge.id,
      department: "Computer Science & Engineering",
      designation: "Assistant Professor",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(fac2Reg.res.status, 201);
  const fac2Id = fac2Reg.json.user.id;

  const fac1Login = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "meera.iyer@northbridge.edu", password: "StrongPassword123" }
  });
  const fac1Cookie = extractCookie(fac1Login.res);

  // Pending faculty can update profile, but is blocked (403) from verified-only listings
  const pendingOpps = await api(baseUrl, "/api/v1/faculty/opportunities", {
    headers: { Cookie: fac1Cookie }
  });
  assert.equal(pendingOpps.res.status, 403);

  const profPut = await api(baseUrl, "/api/v1/faculty/profile", {
    method: "PUT",
    headers: { Cookie: fac1Cookie },
    body: {
      fullName: "Dr. Meera Iyer",
      phone: "9811122334",
      department: "Computer Science & Engineering",
      designation: "Associate Professor",
      headline: "Edge AI & Industrial Telemetry Researcher",
      bio: "Leading faculty research on low-power telemetry and embedded curriculum modernization.",
      expertise: "Edge AI, Embedded Linux, Industrial IoT",
      subjectsTechnologies: "RTOS, Embedded Linux, Edge AI, MQTT",
      researchInterests: "Industrial IoT, Predictive Maintenance",
      collaborationInterests: ["FDPs", "Research Collaboration", "Consultancy", "Live Industry Projects"],
      preferredModes: ["Hybrid", "Remote"],
      availability: "Summer recess",
      shareContactWithPartners: false
    }
  });
  assert.equal(profPut.res.status, 200);
  assert.deepEqual(profPut.json.profile.subjectsTechnologies, ["RTOS", "Embedded Linux", "Edge AI", "MQTT"]);
  assert.equal(profPut.json.profile.shareContactWithPartners, false);

  // Student cannot access Faculty routes (403), Faculty cannot access Student routes (403)
  const aaravLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "aarav@northbridge.edu", password: "StrongPassword123" }
  });
  const aaravCookie = extractCookie(aaravLogin.res);
  const studentInFaculty = await api(baseUrl, "/api/v1/faculty/overview", { headers: { Cookie: aaravCookie } });
  assert.equal(studentInFaculty.res.status, 403);
  const facultyInStudent = await api(baseUrl, "/api/v1/student/overview", { headers: { Cookie: fac1Cookie } });
  assert.equal(facultyInStudent.res.status, 403);

  // Verify both faculty members via Institute Staff
  for (const uid of [fac1Id, fac2Id]) {
    const vRes = await api(baseUrl, "/api/institute/verify", {
      method: "POST",
      headers: { Cookie: instCookie },
      body: { userId: uid, outcome: "Verified", reason: "Confirmed faculty directory record." }
    });
    assert.equal(vRes.res.status, 200);
  }

  const fac2Login = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "vikram.sen@northbridge.edu", password: "StrongPassword123" }
  });
  const fac2Cookie = extractCookie(fac2Login.res);

  // 3. Seed faculty opportunities, paid FDP/training (capacity=1), and faculty event
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const s3 = storeLib.readStore();
  s3.opportunities.push(
    {
      id: "opp_fac_research_ok",
      companyId: novaCompanyId,
      companyName: "Nova Robotics Labs",
      institutionId: northbridge.id,
      title: "Faculty Consultancy on Edge Telemetry",
      type: "Consultancy",
      description: "Collaborate with robotics engineers on industrial edge inference benchmarks.",
      deliveryMode: "Hybrid",
      location: "Pune",
      duration: "8 weeks",
      stipendOrSalary: "Honorarium per milestone",
      requiredSkills: ["Edge AI", "Embedded Linux"],
      eligibility: { allowedDepartments: ["Computer Science & Engineering"], requireExpertise: true },
      startDate: futureDate,
      deadline: futureDate,
      audience: ["faculty"],
      institutionApprovalStatus: "Approved",
      status: "Active",
      isActive: true,
      approvedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    },
    {
      id: "opp_fac_pending",
      companyId: novaCompanyId,
      companyName: "Nova Robotics Labs",
      institutionId: northbridge.id,
      title: "Unapproved Faculty Internship",
      type: "Faculty Internship",
      description: "Pending review.",
      deliveryMode: "Remote",
      audience: ["faculty"],
      institutionApprovalStatus: "Pending",
      status: "Active",
      isActive: true
    }
  );

  s3.trainings.push(
    {
      id: "trn_fac_paid_fdp",
      companyId: novaCompanyId,
      companyName: "Nova Robotics Labs",
      institutionId: northbridge.id,
      title: "Emerging Robotics & Edge AI FDP",
      description: "Five-day hands-on Faculty Development Program on robotics pipelines.",
      topics: ["Edge AI", "ROS2", "Telemetry"],
      deliveryMode: "Hybrid",
      location: "Pune",
      duration: "5 days",
      startDate: futureDate,
      endDate: futureDate,
      registrationDeadline: futureDate,
      capacity: 1,
      isPaid: true,
      price: 3500,
      currency: "INR",
      feeIncludes: "Lab workbook and evaluation",
      paymentTerms: "Institute reimbursement or direct invoice",
      cancellationTerms: "Cancel 48 hours prior",
      programStatus: "Upcoming",
      audience: ["faculty"],
      institutionApprovalStatus: "Approved",
      isActive: true
    },
    {
      id: "trn_fac_free_ws",
      companyId: novaCompanyId,
      companyName: "Nova Robotics Labs",
      institutionId: northbridge.id,
      title: "Curriculum Modernization Workshop",
      description: "Free faculty workshop on industry-aligned labs.",
      topics: ["Curriculum"],
      deliveryMode: "Remote",
      duration: "1 day",
      startDate: futureDate,
      endDate: futureDate,
      registrationDeadline: futureDate,
      capacity: 20,
      isPaid: false,
      price: 0,
      currency: "INR",
      programStatus: "Upcoming",
      audience: ["faculty", "student"],
      institutionApprovalStatus: "Approved",
      isActive: true
    }
  );

  s3.events.push({
    id: "evt_fac_seminar",
    companyId: novaCompanyId,
    companyName: "Nova Robotics Labs",
    institutionId: northbridge.id,
    title: "Industry-Academia Robotics Symposium",
    eventType: "Seminar",
    topic: "Autonomous manufacturing telemetry",
    description: "Joint seminar for faculty and senior engineering teams.",
    eventDate: futureDate,
    startTime: "14:00",
    endTime: "16:30",
    timezone: "IST",
    deliveryMode: "On-site",
    venueOrAccess: "Main Seminar Hall",
    intendedAudience: "CS & ECE Faculty",
    registrationDeadline: futureDate,
    capacity: 40,
    representativeInfo: {
      name: "Arjun Kulkarni",
      title: "VP Engineering",
      expertise: "Industrial Robotics",
      experience: "14 years",
      biography: "Leads autonomous factory telemetry platforms."
    },
    privateInstitutionNotes: "Internal dean budget note - DO NOT EXPOSE",
    coordinatorEmail: "private-coord@northbridge.edu",
    audience: ["faculty"],
    requestStatus: "Accepted",
    institutionApprovalStatus: "Approved",
    isActive: true
  });
  storeLib.writeStore(s3);

  // 4. Faculty sees ONLY approved faculty opportunities (opp_fac_research_ok + opp_faculty_only, NOT opp_fac_pending or opp_approved_student or opp_other_inst)
  const facOppsRes = await api(baseUrl, "/api/v1/faculty/opportunities", { headers: { Cookie: fac1Cookie } });
  assert.equal(facOppsRes.res.status, 200);
  const visibleOppIds = facOppsRes.json.opportunities.map((o) => o.id);
  assert.ok(visibleOppIds.includes("opp_fac_research_ok"));
  assert.ok(!visibleOppIds.includes("opp_fac_pending"));
  assert.ok(!visibleOppIds.includes("opp_approved_student"));
  assert.ok(!visibleOppIds.includes("opp_other_inst"));

  // Apply to opp_fac_research_ok & prevent duplicate
  const fApply = await api(baseUrl, "/api/v1/faculty/opportunities/opp_fac_research_ok/apply", {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: {
      coverNote: "Interested in leading edge inference benchmarks with our embedded lab.",
      proposedContribution: "Deliver comparative latency evaluation across 3 edge boards."
    }
  });
  assert.equal(fApply.res.status, 201);
  const fAppId = fApply.json.application.id;

  const fApplyDup = await api(baseUrl, "/api/v1/faculty/opportunities/opp_fac_research_ok/apply", {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: { coverNote: "Duplicate attempt for same opportunity." }
  });
  assert.equal(fApplyDup.res.status, 409);

  // 5. Training & FDPs: transparent price ("INR 3,500.00" vs "Free"), duplicate & overbooking prevention
  const trRes = await api(baseUrl, "/api/v1/faculty/trainings", { headers: { Cookie: fac1Cookie } });
  assert.equal(trRes.res.status, 200);
  const paidFdp = trRes.json.trainings.find((x) => x.id === "trn_fac_paid_fdp");
  const freeWs = trRes.json.trainings.find((x) => x.id === "trn_fac_free_ws");
  assert.equal(paidFdp.priceDisplay, "INR 3,500.00");
  assert.equal(freeWs.priceDisplay, "Free");

  const trReg1 = await api(baseUrl, "/api/v1/faculty/trainings/trn_fac_paid_fdp/register", {
    method: "POST",
    headers: { Cookie: fac1Cookie }
  });
  assert.equal(trReg1.res.status, 201);
  assert.equal(trReg1.json.registration.status, "Pending Fee Confirmation");

  const trDup = await api(baseUrl, "/api/v1/faculty/trainings/trn_fac_paid_fdp/register", {
    method: "POST",
    headers: { Cookie: fac1Cookie }
  });
  assert.equal(trDup.res.status, 409);

  // Second faculty cannot overbook capacity=1
  const trOverbook = await api(baseUrl, "/api/v1/faculty/trainings/trn_fac_paid_fdp/register", {
    method: "POST",
    headers: { Cookie: fac2Cookie }
  });
  assert.equal(trOverbook.res.status, 409);

  // 6. Bidirectional Collaboration Requests
  // 6a. Faculty -> Company
  const fColCreate = await api(baseUrl, "/api/v1/faculty/collaborations", {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: {
      companyId: novaCompanyId,
      collaborationType: "FDP",
      title: "Joint Edge AI Faculty Development Program",
      description: "Five-day hands-on FDP co-taught with Nova Robotics engineers.",
      proposedStartDate: futureDate,
      proposedEndDate: futureDate,
      participantsNeeded: "30 faculty members",
      expertiseNeeded: "Embedded Linux, Edge AI"
    }
  });
  assert.equal(fColCreate.res.status, 201);
  const fColId = fColCreate.json.id;

  // Faculty cannot accept their own request (403)
  const selfAccept = await api(baseUrl, `/api/v1/faculty/collaborations/${fColId}/respond`, {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: { decision: "Accepted", note: "Trying to self-accept" }
  });
  assert.equal(selfAccept.res.status, 403);

  // Company requests clarification, then faculty replies, then company accepts
  const compClar = await api(baseUrl, `/api/v1/company/collaborations/${fColId}/respond`, {
    method: "POST",
    headers: { Cookie: compCookie },
    body: { decision: "Clarification Requested", note: "Please confirm lab hardware availability." }
  });
  assert.equal(compClar.res.status, 200);

  const facReply = await api(baseUrl, `/api/v1/faculty/collaborations/${fColId}/respond`, {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: { decision: "Clarification Provided", note: "Department embedded lab has 30 Linux workstations ready." }
  });
  assert.equal(facReply.res.status, 200);
  assert.equal(facReply.json.status, "Pending");

  const compAccept = await api(baseUrl, `/api/v1/company/collaborations/${fColId}/respond`, {
    method: "POST",
    headers: { Cookie: compCookie },
    body: { decision: "Accepted", note: "Confirmed! We will assign two lead instructors." }
  });
  assert.equal(compAccept.res.status, 200);

  // 6b. Company -> Faculty
  const cColCreate = await api(baseUrl, "/api/v1/company/collaborations", {
    method: "POST",
    headers: { Cookie: compCookie },
    body: {
      facultyUserId: fac1Id,
      collaborationType: "Research",
      title: "Predictive Maintenance Joint Study",
      description: "Co-author a benchmark study on factory motor vibration telemetry.",
      proposedStartDate: futureDate
    }
  });
  assert.equal(cColCreate.res.status, 201);
  const cColId = cColCreate.json.id;

  // Company cannot accept/reject its own request (403)
  const compSelfAccept = await api(baseUrl, `/api/v1/company/collaborations/${cColId}/respond`, {
    method: "POST",
    headers: { Cookie: compCookie },
    body: { decision: "Accepted", note: "Self accept attempt" }
  });
  assert.equal(compSelfAccept.res.status, 403);

  const facAccept = await api(baseUrl, `/api/v1/faculty/collaborations/${cColId}/respond`, {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: { decision: "Accepted", note: "Happy to co-lead the telemetry evaluation study." }
  });
  assert.equal(facAccept.res.status, 200);

  // 7. Engagements, Mentor Feedback, Completion & Institution Shared Monitoring
  const selApp = await api(baseUrl, `/api/v1/company/faculty-applications/${fAppId}/status`, {
    method: "PUT",
    headers: { Cookie: compCookie },
    body: { status: "Selected", note: "Selected for consultancy phase 1." }
  });
  assert.equal(selApp.res.status, 200);

  const engCreate = await api(baseUrl, "/api/v1/company/faculty-engagements", {
    method: "POST",
    headers: { Cookie: compCookie },
    body: {
      facultyApplicationId: fAppId,
      startDate: futureDate,
      mentorName: "Arjun Kulkarni",
      mentorTitle: "VP Engineering",
      mentorContactAuthorized: "arjun.mentor@novarobotics.test"
    }
  });
  assert.equal(engCreate.res.status, 201);
  const engId = engCreate.json.id;

  const mentorFb = await api(baseUrl, "/api/v1/company/faculty-engagements", {
    method: "POST",
    headers: { Cookie: compCookie },
    body: {
      engagementId: engId,
      progressStatus: "Milestone Review",
      mentorFeedback: "Excellent latency benchmark report on edge inference nodes."
    }
  });
  assert.equal(mentorFb.res.status, 200);

  const facComplete = await api(baseUrl, `/api/v1/faculty/engagements/${engId}/progress`, {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: {
      action: "complete",
      completionSummary: "Delivered final edge telemetry benchmark report and dataset to Nova Robotics Labs."
    }
  });
  assert.equal(facComplete.res.status, 200);
  assert.equal(facComplete.json.engagement.progressStatus, "Completed");

  // Institution sees the exact same shared records
  const instFacActs = await api(baseUrl, "/api/v1/institute/faculty-activities", {
    headers: { Cookie: instCookie }
  });
  assert.equal(instFacActs.res.status, 200);
  assert.ok(instFacActs.json.facultyCollaborations.some((c) => c.id === fColId && c.status === "Accepted"));
  assert.ok(instFacActs.json.facultyCollaborations.some((c) => c.id === cColId && c.status === "Accepted"));
  assert.ok(instFacActs.json.facultyEngagements.some((e) => e.id === engId && e.progressStatus === "Completed"));
  assert.ok(instFacActs.json.facultyTrainings.some((tr) => tr.trainingId === "trn_fac_paid_fdp"));

  // 8. Events (privacy + representative info + registration + feedback)
  const evList = await api(baseUrl, "/api/v1/faculty/events", { headers: { Cookie: fac1Cookie } });
  assert.equal(evList.res.status, 200);
  assert.equal(evList.json.events.length, 1);
  assert.equal(evList.json.events[0].representativeInfo.name, "Arjun Kulkarni");
  assert.equal(evList.json.events[0].privateInstitutionNotes, undefined);
  assert.equal(evList.json.events[0].coordinatorEmail, undefined);

  const evReg = await api(baseUrl, "/api/v1/faculty/events/evt_fac_seminar/register", {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: { action: "register" }
  });
  assert.equal(evReg.res.status, 201);

  const fbPost = await api(baseUrl, "/api/v1/faculty/feedback", {
    method: "POST",
    headers: { Cookie: fac1Cookie },
    body: {
      targetType: "engagement",
      targetId: engId,
      comment: "Productive industry collaboration with actionable telemetry benchmarks."
    }
  });
  assert.equal(fbPost.res.status, 201);

  // 9. Activities & Notifications
  const actsRes = await api(baseUrl, "/api/v1/faculty/activities", { headers: { Cookie: fac1Cookie } });
  assert.equal(actsRes.res.status, 200);
  assert.ok(actsRes.json.activities.length >= 5);

  const notifsRes = await api(baseUrl, "/api/v1/faculty/notifications", { headers: { Cookie: fac1Cookie } });
  assert.equal(notifsRes.res.status, 200);
  assert.ok(notifsRes.json.notifications.length >= 3);
  assert.ok(notifsRes.json.upcomingDeadlines.length >= 1);

  const markAll = await api(baseUrl, "/api/v1/faculty/notifications/read-all", {
    method: "POST",
    headers: { Cookie: fac1Cookie }
  });
  assert.equal(markAll.res.status, 200);
});

test("Phase 4 Company Module: onboarding, profile, opportunity lifecycle, material-edit re-review, applications & document privacy, training capacity, event representative, collaborations, reports, and notifications", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Static pages serve 200 and never prompt for Employee ID or Faculty ID
  for (const p of ["/company.html", "/styles/company.css", "/scripts/company.js"]) {
    const { res } = await api(baseUrl, p);
    assert.equal(res.status, 200, `${p} should return 200`);
  }
  const compHtml = await api(baseUrl, "/company.html");
  assert.doesNotMatch(compHtml.text, /Employee ID|Faculty ID/i);
  const regHtml = await api(baseUrl, "/register.html");
  assert.match(regHtml.text, /company-onboarding-guide/);

  const storeSnap = storeLib.readStore();
  const northbridge = storeSnap.institutes.find((i) => i.name === "Northbridge Institute of Technology");
  const westview = storeSnap.institutes.find((i) => i.name === "Westview University");
  const instStaff = storeSnap.users.find((u) => u.role === "institution" && u.institutionId === northbridge.id);
  const aarav = storeSnap.users.find((u) => u.email === "aarav@northbridge.edu");
  const fac1 = storeSnap.users.find((u) => u.email === "meera.iyer@northbridge.edu");
  assert.ok(northbridge && westview && instStaff && aarav && fac1);

  const instLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: instStaff.email, password: "StrongPassword123" }
  });
  const instCookie = extractCookie(instLogin.res);

  const adminLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "admin@portal.test", password: "StrongAdminPass!2026" }
  });
  const adminCookie = extractCookie(adminLogin.res);

  const aaravLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "aarav@northbridge.edu", password: "StrongPassword123" }
  });
  const aaravCookie = extractCookie(aaravLogin.res);

  const fac1Login = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "meera.iyer@northbridge.edu", password: "StrongPassword123" }
  });
  const fac1Cookie = extractCookie(fac1Login.res);

  // 2. Register a new Company (Vertex Cloud Systems) without Employee ID
  const regComp = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "company",
      companyName: "Vertex Cloud Systems",
      email: "careers@vertexcloud.test",
      industry: "Cloud Infrastructure",
      location: "Bengaluru, India",
      website: "https://vertexcloud.test",
      businessDetails: "Cloud-native telemetry, distributed storage, and university talent programs.",
      recruiterName: "Rohan Desai",
      recruiterRole: "Technical Recruiter",
      recruiterPhone: "9845055667",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(regComp.res.status, 201);
  assert.equal(regComp.json.user.verificationStatus, "Pending verification");
  const vertexId = regComp.json.user.companyId;

  const compLoginPending = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "careers@vertexcloud.test", password: "StrongPassword123" }
  });
  const vertexCookie = extractCookie(compLoginPending.res);

  // Pending company can view overview & edit profile, but is blocked (403) from creating opportunities
  const ovPending = await api(baseUrl, "/api/v1/company/overview", { headers: { Cookie: vertexCookie } });
  assert.equal(ovPending.res.status, 200);
  const profUpd = await api(baseUrl, "/api/v1/company/profile", {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: {
      companyName: "Vertex Cloud Systems",
      industry: "Cloud Infrastructure & SRE",
      location: "Bengaluru, India",
      website: "https://vertexcloud.test",
      businessDetails: "Cloud-native telemetry, distributed storage, and structured academic internship programs.",
      recruiterName: "Rohan Desai",
      recruiterRole: "Lead Campus Recruiter",
      recruiterPhone: "9845055667"
    }
  });
  assert.equal(profUpd.res.status, 200);
  assert.equal(profUpd.json.company.industry, "Cloud Infrastructure & SRE");

  const blockedCreate = await api(baseUrl, "/api/v1/company/opportunities", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: {
      institutionIds: [northbridge.id],
      title: "Cloud Intern",
      type: "Internship",
      description: "Build distributed telemetry services and dashboards.",
      deliveryMode: "Remote",
      audience: ["student"],
      submitForReview: true
    }
  });
  assert.equal(blockedCreate.res.status, 403);

  // Student cannot access Company endpoints (403)
  const stuInComp = await api(baseUrl, "/api/v1/company/overview", { headers: { Cookie: aaravCookie } });
  assert.equal(stuInComp.res.status, 403);

  // Platform Admin verifies Vertex Cloud Systems
  const verifyVertex = await api(baseUrl, "/api/admin/verify", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { targetType: "company", targetId: vertexId, outcome: "Verified", reason: "Domain and registration verified." }
  });
  assert.equal(verifyVertex.res.status, 200);

  // 3. Opportunity Lifecycle: Draft -> Submit -> Pending (hidden) -> Returned -> Edit & Resubmit -> Approved -> Material Edit -> Re-review -> Approved -> Pause/Resume
  const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const createDraft = await api(baseUrl, "/api/v1/company/opportunities", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: {
      institutionIds: [northbridge.id, westview.id],
      title: "Platform Reliability Intern",
      type: "Internship",
      description: "Hands-on internship building observability pipelines and automated release checks.",
      deliveryMode: "Hybrid",
      location: "Bengaluru",
      duration: "6 months",
      stipendOrSalary: "INR 30,000 / month",
      startDate: futureDate,
      deadline: futureDate,
      capacity: 5,
      audience: ["student"],
      requiredSkills: ["Python"],
      preferredSkills: ["Linux"],
      expectedProficiency: "Intermediate",
      requiredDocuments: ["Resume / CV"],
      eligibility: {
        allowedDepartments: ["Computer Science & Engineering"],
        minCgpa: 7.0,
        backlogRule: "No active backlogs",
        requireVerifiedDocuments: false
      },
      submitForReview: false
    }
  });
  assert.equal(createDraft.res.status, 201);
  assert.equal(createDraft.json.ids.length, 2);
  const nbOppId = createDraft.json.ids[0];

  // Submit Northbridge opportunity for review
  const submitOpp = await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: { action: "submit" }
  });
  assert.equal(submitOpp.res.status, 200);
  assert.equal(submitOpp.json.opportunity.institutionApprovalStatus, "Pending");

  // Pending post must NOT appear in student or faculty listings
  let stuOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: aaravCookie } });
  assert.ok(!stuOpps.json.opportunities.some((o) => o.id === nbOppId));

  // Institution returns for edits
  const instReturn = await api(baseUrl, `/api/v1/institute/opportunities/${nbOppId}/review`, {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { decision: "Returned", reason: "Please clarify duration and weekly hours." }
  });
  assert.equal(instReturn.res.status, 200);

  // Company edits and resubmits
  const editResub = await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: {
      title: "Platform Reliability Intern",
      type: "Internship",
      description: "Hands-on 6-month internship (35 hrs/week) building observability pipelines and automated release checks.",
      deliveryMode: "Hybrid",
      location: "Bengaluru",
      duration: "6 months",
      stipendOrSalary: "INR 30,000 / month",
      startDate: futureDate,
      deadline: futureDate,
      capacity: 5,
      audience: ["student"],
      requiredSkills: ["Python"],
      preferredSkills: ["Linux"],
      requiredDocuments: ["Resume / CV"],
      eligibility: {
        allowedDepartments: ["Computer Science & Engineering"],
        minCgpa: 7.0,
        backlogRule: "No active backlogs",
        requireVerifiedDocuments: false
      },
      submitForReview: true
    }
  });
  assert.equal(editResub.res.status, 200);
  assert.equal(editResub.json.institutionApprovalStatus, "Pending");

  // Institution approves for student audience
  const instApprove = await api(baseUrl, `/api/v1/institute/opportunities/${nbOppId}/review`, {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { decision: "Approved", reason: "Approved for CSE students.", audience: ["student"] }
  });
  assert.equal(instApprove.res.status, 200);

  // Student sees it, Faculty does NOT
  stuOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: aaravCookie } });
  assert.ok(stuOpps.json.opportunities.some((o) => o.id === nbOppId));
  const facOpps = await api(baseUrl, "/api/v1/faculty/opportunities", { headers: { Cookie: fac1Cookie } });
  assert.ok(!facOpps.json.opportunities.some((o) => o.id === nbOppId));

  // Material edit to approved post returns it to Pending review
  const matEdit = await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: {
      title: "Platform Reliability Intern",
      type: "Internship",
      description: "Hands-on 6-month internship (35 hrs/week) building observability pipelines and automated release checks.",
      deliveryMode: "Hybrid",
      location: "Bengaluru",
      duration: "6 months",
      stipendOrSalary: "INR 30,000 / month",
      startDate: futureDate,
      deadline: futureDate,
      capacity: 5,
      audience: ["student"],
      requiredSkills: ["Python", "Docker"],
      preferredSkills: ["Linux"],
      requiredDocuments: ["Resume / CV"],
      eligibility: {
        allowedDepartments: ["Computer Science & Engineering"],
        minCgpa: 7.5,
        backlogRule: "No active backlogs",
        requireVerifiedDocuments: false
      }
    }
  });
  assert.equal(matEdit.res.status, 200);
  assert.equal(matEdit.json.institutionApprovalStatus, "Pending");

  // Student no longer sees it while re-review is Pending
  stuOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: aaravCookie } });
  assert.ok(!stuOpps.json.opportunities.some((o) => o.id === nbOppId));

  // Re-approve (lowering minCgpa or keeping Python so Aarav is eligible — let's check Aarav's CGPA & docs!)
  // First adjust requiredSkills back to ["Python"] and minCgpa 7.0, then approve
  await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: {
      title: "Platform Reliability Intern",
      type: "Internship",
      description: "Hands-on 6-month internship (35 hrs/week) building observability pipelines and automated release checks.",
      deliveryMode: "Hybrid",
      location: "Bengaluru",
      duration: "6 months",
      stipendOrSalary: "INR 30,000 / month",
      startDate: futureDate,
      deadline: futureDate,
      capacity: 5,
      audience: ["student"],
      requiredSkills: ["Python"],
      preferredSkills: ["Linux"],
      requiredDocuments: ["Resume / CV"],
      eligibility: { allowedDepartments: ["Computer Science & Engineering"], minCgpa: 7.0, requireVerifiedDocuments: false }
    }
  });
  await api(baseUrl, `/api/v1/institute/opportunities/${nbOppId}/review`, {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { decision: "Approved", reason: "Re-approved after edit.", audience: ["student"] }
  });

  // Pause hides it from students; Resume makes it visible again
  await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: { action: "pause" }
  });
  stuOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: aaravCookie } });
  assert.ok(!stuOpps.json.opportunities.some((o) => o.id === nbOppId));

  await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: { action: "resume" }
  });
  stuOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: aaravCookie } });
  assert.ok(stuOpps.json.opportunities.some((o) => o.id === nbOppId));

  // 4. Student applies -> Company reviews application, checks eligibility & shared document privacy, selects, initiates internship
  const stuApply = await api(baseUrl, `/api/v1/student/opportunities/${nbOppId}/apply`, {
    method: "POST",
    headers: { Cookie: aaravCookie },
    body: { coverNote: "Excited to contribute Python observability scripts and dashboards." }
  });
  assert.equal(stuApply.res.status, 201);
  const vAppId = stuApply.json.application.id;

  // Another company (Nova Robotics) CANNOT see Vertex's applicants or applications (cross-company privacy)
  const novaLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "talent@novarobotics.test", password: "StrongPassword123" }
  });
  const novaCookie = extractCookie(novaLogin.res);
  const crossOpp = await api(baseUrl, `/api/v1/company/opportunities/${nbOppId}/applicants`, { headers: { Cookie: novaCookie } });
  assert.equal(crossOpp.res.status, 404);
  const crossStatus = await api(baseUrl, `/api/v1/company/applications/${vAppId}/status`, {
    method: "PUT",
    headers: { Cookie: novaCookie },
    body: { status: "Rejected", note: "Unauthorized cross-company attempt" }
  });
  assert.equal(crossStatus.res.status, 404);

  const compApps = await api(baseUrl, "/api/v1/company/applications", { headers: { Cookie: vertexCookie } });
  assert.equal(compApps.res.status, 200);
  const appRec = compApps.json.applications.find((a) => a.id === vAppId);
  assert.ok(appRec);
  assert.equal(appRec.eligibilityAssessment.status, "Eligible");
  assert.ok(appRec.sharedDocuments.length >= 1);

  // Authorized shared doc download succeeds; arbitrary doc ID is denied (403)
  const sharedDocId = appRec.sharedDocuments[0].id;
  const docGet = await api(baseUrl, `/api/v1/company/applications/${vAppId}/documents/${sharedDocId}/file`, { headers: { Cookie: vertexCookie } });
  assert.equal(docGet.res.status, 200);
  const unsharedDocGet = await api(baseUrl, `/api/v1/company/applications/${vAppId}/documents/doc_unauthorized_id/file`, { headers: { Cookie: vertexCookie } });
  assert.equal(unsharedDocGet.res.status, 403);

  // Update pipeline to Interview then Selected
  const intStage = await api(baseUrl, `/api/v1/company/applications/${vAppId}/status`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: { status: "Interview", interviewStage: "Technical Panel", interviewDate: `${futureDate}T11:00`, note: "Invited to technical interview." }
  });
  assert.equal(intStage.res.status, 200);

  const selStage = await api(baseUrl, `/api/v1/company/applications/${vAppId}/status`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: { status: "Selected", note: "Selected for summer cohort." }
  });
  assert.equal(selStage.res.status, 200);

  // Student sees the exact shared status update
  const stuApps = await api(baseUrl, "/api/v1/student/applications", { headers: { Cookie: aaravCookie } });
  const aaravApp = stuApps.json.applications.find((a) => a.id === vAppId);
  assert.equal(aaravApp.status, "Selected");
  assert.ok(aaravApp.statusHistory.some((h) => h.status === "Interview"));

  // Initiate Internship from Selected application
  const intCreate = await api(baseUrl, "/api/v1/company/internships", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: { applicationId: vAppId, startDate: futureDate, mentorName: "Rohan Desai", mentorTitle: "Lead SRE" }
  });
  assert.equal(intCreate.res.status, 201);

  // 5. Paid Training Program: transparent fee, institutional review, capacity enforcement, participant management
  const trCreate = await api(baseUrl, "/api/v1/company/trainings", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: {
      institutionIds: [northbridge.id],
      title: "Kubernetes Observability Bootcamp",
      programType: "Certification",
      description: "Hands-on cohort covering Prometheus, OpenTelemetry, and incident response.",
      topics: ["Kubernetes", "Prometheus", "OpenTelemetry"],
      audience: ["student"],
      deliveryMode: "Remote",
      duration: "2 weeks",
      startDate: futureDate,
      endDate: futureDate,
      registrationDeadline: futureDate,
      capacity: 1,
      isPaid: true,
      price: 2500,
      currency: "INR",
      feeIncludes: "Sandbox cluster and assessment certificate",
      paymentTerms: "Direct invoice after confirmation",
      cancellationTerms: "Full refund 48h prior",
      submitForReview: true
    }
  });
  assert.equal(trCreate.res.status, 201);
  const trId = trCreate.json.id;

  await api(baseUrl, `/api/v1/institute/trainings/${trId}/review`, {
    method: "POST",
    headers: { Cookie: instCookie },
    body: { decision: "Approved", reason: "Approved for student enrollment.", audience: ["student"] }
  });

  const stuTrainings = await api(baseUrl, "/api/v1/student/trainings", { headers: { Cookie: aaravCookie } });
  const trForStu = stuTrainings.json.trainings.find((t) => t.id === trId);
  assert.equal(trForStu.priceDisplay, "INR 2,500");
  assert.equal(trForStu.seatsRemaining, 1);

  const stuTrReg = await api(baseUrl, `/api/v1/student/trainings/${trId}/register`, {
    method: "POST",
    headers: { Cookie: aaravCookie }
  });
  assert.equal(stuTrReg.res.status, 201);

  const trRegs = await api(baseUrl, `/api/v1/company/trainings/${trId}/registrations`, { headers: { Cookie: vertexCookie } });
  assert.equal(trRegs.res.status, 200);
  assert.equal(trRegs.json.training.seatsRemaining, 0);
  assert.equal(trRegs.json.registrations.length, 1);

  // 6. Institution Event Request -> Company responds & assigns/updates representative (private notes hidden)
  const evReqCreate = await api(baseUrl, "/api/v1/institute/events", {
    method: "POST",
    headers: { Cookie: instCookie },
    body: {
      companyId: vertexId,
      eventType: "Guest Lecture",
      title: "Cloud Reliability at Scale",
      topic: "SLO Engineering & Telemetry",
      eventDate: futureDate,
      startTime: "15:00",
      endTime: "16:30",
      timezone: "IST",
      deliveryMode: "Hybrid",
      venueOrAccess: "Auditorium B + Stream",
      description: "Interactive guest session for final-year engineering students and faculty.",
      intendedAudience: "CS Final Year & Faculty",
      expectedParticipants: 120,
      facilitiesRequired: "Projector and wireless mic",
      coordinatorName: "Prof. Anita Verma",
      coordinatorEmail: "anita.events@northbridge.edu",
      coordinatorPhone: "9810044556",
      privateInstitutionNotes: "Internal budget code #994 - PRIVATE"
    }
  });
  assert.equal(evReqCreate.res.status, 201);
  const evId = evReqCreate.json.id;

  const compEvents = await api(baseUrl, "/api/v1/company/events", { headers: { Cookie: vertexCookie } });
  const compEv = compEvents.json.eventRequests.find((e) => e.id === evId);
  assert.ok(compEv);
  assert.equal(compEv.privateInstitutionNotes, undefined);
  assert.equal(compEv.coordinatorName, "Prof. Anita Verma");

  const evAccept = await api(baseUrl, `/api/v1/company/events/${evId}/respond`, {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: { decision: "Accepted", note: "We will send our Principal SRE." }
  });
  assert.equal(evAccept.res.status, 200);

  const repSave = await api(baseUrl, `/api/v1/company/events/${evId}/representative`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: {
      name: "Neha Kapoor",
      title: "Principal Site Reliability Engineer",
      expertise: "Distributed Tracing & Kubernetes",
      experience: "11 years building high-availability cloud infrastructure",
      biography: "Leads observability and SLO tooling for multi-region cloud platforms."
    }
  });
  assert.equal(repSave.res.status, 200);

  const instEvCheck = await api(baseUrl, "/api/v1/institute/events-collaborations", { headers: { Cookie: instCookie } });
  const sharedEv = instEvCheck.json.events.find((e) => e.id === evId);
  assert.equal(sharedEv.requestStatus, "Accepted");
  assert.equal(sharedEv.representativeInfo.name, "Neha Kapoor");

  // 7. Faculty Collaboration (Company -> Faculty) + Reports + Notifications
  const colCreate = await api(baseUrl, "/api/v1/company/collaborations", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: {
      facultyUserId: fac1.id,
      collaborationType: "FDP",
      title: "Cloud Observability Faculty Workshop",
      description: "Co-deliver a 3-day faculty workshop on production telemetry and OpenTelemetry labs.",
      proposedStartDate: futureDate,
      participantsNeeded: "25 faculty",
      expertiseNeeded: "Distributed Systems"
    }
  });
  assert.equal(colCreate.res.status, 201);

  const repRes = await api(baseUrl, "/api/v1/company/reports", { headers: { Cookie: vertexCookie } });
  assert.equal(repRes.res.status, 200);
  assert.equal(repRes.json.opportunitiesTotal, 2);
  assert.equal(repRes.json.applicationsTotal, 1);
  assert.equal(repRes.json.selectionRate.value, "100%");
  assert.ok(repRes.json.selectionRate.formula.includes("1 / 1"));
  assert.equal(repRes.json.trainingUtilization.value, "100%");
  assert.ok(repRes.json.skillDemandTrends.some((s) => s.skill === "Python"));

  // Filtered to an institution with zero records yields "Not enough data"
  const emptyRep = await api(baseUrl, `/api/v1/company/reports?institutionId=${encodeURIComponent(westview.id)}`, { headers: { Cookie: vertexCookie } });
  assert.equal(emptyRep.res.status, 200);
  assert.equal(emptyRep.json.selectionRate.value, "Not enough data");

  const compNotifs = await api(baseUrl, "/api/v1/company/notifications", { headers: { Cookie: vertexCookie } });
  assert.equal(compNotifs.res.status, 200);
  assert.ok(compNotifs.json.notifications.length >= 4);
  assert.ok(compNotifs.json.upcomingDeadlines.length >= 2);
});

test("Phase 5 Institute Module: registration, verification gates, routing, pause/withdraw, applications follow-up, internships, faculty activities, events, collaborations, reports, profile, and notifications", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Static Institute assets serve 200 and register page does not ask for Employee ID
  for (const asset of ["/institute.html", "/styles/institute.css", "/scripts/institute.js"]) {
    const { res } = await api(baseUrl, asset);
    assert.equal(res.status, 200, `${asset} should return 200`);
  }
  const regJs = await api(baseUrl, "/scripts/register.js");
  assert.doesNotMatch(regJs.text, /label:\s*["']Employee ID/i);

  // 2. Register a new Institute with office, staff name, designation, email, phone (starts Pending verification)
  const regInst = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "institution",
      institutionName: "Crestline Polytechnic Institute",
      officeDetails: "Training and Placement",
      fullName: "Dr. Kavita Rao",
      staffDesignation: "Training and Placement Officer",
      email: "tpo@crestline.edu",
      phone: "9822011223",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(regInst.res.status, 201);
  assert.equal(regInst.json.user.verificationStatus, "Pending verification");
  assert.equal(regInst.json.user.officeDetails, "Training and Placement");
  assert.equal(regInst.json.user.staffDesignation, "Training and Placement Officer");

  const pendingLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "tpo@crestline.edu", password: "StrongPassword123" }
  });
  assert.equal(pendingLogin.res.status, 200);
  const crestCookie = extractCookie(pendingLogin.res);

  // Pending institute can read its profile/notifications but is blocked from operational endpoints (403)
  const pendProf = await api(baseUrl, "/api/v1/institute/profile", { headers: { Cookie: crestCookie } });
  assert.equal(pendProf.res.status, 200);
  assert.equal(pendProf.json.institute.verificationStatus, "Pending verification");
  const pendOv = await api(baseUrl, "/api/v1/institute/overview", { headers: { Cookie: crestCookie } });
  assert.equal(pendOv.res.status, 403);

  // Admin verifies Crestline Polytechnic
  const adminLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "admin@portal.test", password: "StrongAdminPass!2026" }
  });
  const adminCookie = extractCookie(adminLogin.res);
  const crestId = regInst.json.user.institutionId;
  const adminVerify = await api(baseUrl, "/api/admin/verify", {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { targetType: "institute", targetId: crestId, outcome: "Verified" }
  });
  assert.equal(adminVerify.res.status, 200);

  // Register a CSE student & a Mechanical student under Crestline, verify both
  const cseStuReg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Ishaan Verma",
      email: "ishaan@crestline.edu",
      phone: "9822033445",
      institutionId: crestId,
      department: "Computer Science & Engineering",
      program: "B.Tech / B.E.",
      studyYear: "Fourth Year",
      enrollmentNumber: "2026101",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(cseStuReg.res.status, 201);

  const mechStuReg = await api(baseUrl, "/api/auth/register", {
    method: "POST",
    body: {
      role: "student",
      fullName: "Sneha Joshi",
      email: "sneha@crestline.edu",
      phone: "9822033446",
      institutionId: crestId,
      department: "Mechanical Engineering",
      program: "B.Tech / B.E.",
      studyYear: "Fourth Year",
      enrollmentNumber: "2026102",
      password: "StrongPassword123",
      passwordConfirm: "StrongPassword123"
    }
  });
  assert.equal(mechStuReg.res.status, 201);

  for (const uid of [cseStuReg.json.user.id, mechStuReg.json.user.id]) {
    const v = await api(baseUrl, "/api/institute/verify", {
      method: "POST",
      headers: { Cookie: crestCookie },
      body: { userId: uid, outcome: "Verified" }
    });
    assert.equal(v.res.status, 200);
  }

  const cseCookie = extractCookie((await api(baseUrl, "/api/auth/login", { method: "POST", body: { email: "ishaan@crestline.edu", password: "StrongPassword123" } })).res);
  const mechCookie = extractCookie((await api(baseUrl, "/api/auth/login", { method: "POST", body: { email: "sneha@crestline.edu", password: "StrongPassword123" } })).res);
  const vertexCookie = extractCookie((await api(baseUrl, "/api/auth/login", { method: "POST", body: { email: "careers@vertexcloud.test", password: "StrongPassword123" } })).res);

  // 3. Company submits an opportunity to Crestline; verify assignment, CSE-only routing, pause/resume/withdraw, and expired gating
  const futureDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const oppCreate = await api(baseUrl, "/api/v1/company/opportunities", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: {
      institutionIds: [crestId],
      title: "Backend Distributed Systems Intern",
      type: "Internship",
      description: "Design scalable microservices and observability pipelines with our platform team.",
      deliveryMode: "Hybrid",
      location: "Pune",
      startDate: futureDate,
      deadline: futureDate,
      capacity: 10,
      audience: ["student"],
      requiredSkills: [],
      requiredDocuments: [],
      eligibility: {},
      submitForReview: true
    }
  });
  assert.equal(oppCreate.res.status, 201);
  const crestOppId = oppCreate.json.id;

  // Cross-institution isolation: Northbridge Institute cannot review or view Crestline's opportunity
  const northCookie = extractCookie((await api(baseUrl, "/api/auth/login", { method: "POST", body: { email: "placement@northbridge.edu", password: "StrongPassword123" } })).res);
  const crossRev = await api(baseUrl, `/api/v1/institute/opportunities/${crestOppId}/review`, {
    method: "POST",
    headers: { Cookie: northCookie },
    body: { decision: "Approved", audience: ["student"] }
  });
  assert.equal(crossRev.res.status, 404);

  // Assign reviewer & approve with department routing to CSE only
  const assignRes = await api(baseUrl, `/api/v1/institute/opportunities/${crestOppId}/assign`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { reviewerUserId: regInst.json.user.id }
  });
  assert.equal(assignRes.res.status, 200);
  assert.equal(assignRes.json.opportunity.assignedReviewerName, "Dr. Kavita Rao");

  const routeApprove = await api(baseUrl, `/api/v1/institute/opportunities/${crestOppId}/review`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: {
      decision: "Approved",
      reason: "Routed exclusively to CSE 4th Year students.",
      audience: ["student"],
      routingScope: {
        campusWide: false,
        departments: ["Computer Science & Engineering"],
        programs: ["B.Tech / B.E."],
        studyYears: ["Fourth Year"]
      }
    }
  });
  assert.equal(routeApprove.res.status, 200);

  // CSE student sees it; Mechanical student does NOT see it!
  let cseOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: cseCookie } });
  assert.ok(cseOpps.json.opportunities.some((o) => o.id === crestOppId));
  const mechOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: mechCookie } });
  assert.ok(!mechOpps.json.opportunities.some((o) => o.id === crestOppId));

  // Institute pauses approved post with reason -> hidden from CSE student; then resumes -> visible again
  const pauseNoReason = await api(baseUrl, `/api/v1/institute/opportunities/${crestOppId}/lifecycle`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { action: "pause", reason: "" }
  });
  assert.equal(pauseNoReason.res.status, 400);

  const instPause = await api(baseUrl, `/api/v1/institute/opportunities/${crestOppId}/lifecycle`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { action: "pause", reason: "Temporarily paused pending campus schedule sync." }
  });
  assert.equal(instPause.res.status, 200);
  cseOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: cseCookie } });
  assert.ok(!cseOpps.json.opportunities.some((o) => o.id === crestOppId));

  const instResume = await api(baseUrl, `/api/v1/institute/opportunities/${crestOppId}/lifecycle`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { action: "resume", reason: "Schedule confirmed." }
  });
  assert.equal(instResume.res.status, 200);
  cseOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: cseCookie } });
  assert.ok(cseOpps.json.opportunities.some((o) => o.id === crestOppId));

  // Expired opportunity is excluded from student listings
  const expOppRes = await api(baseUrl, "/api/v1/company/opportunities", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: {
      institutionIds: [crestId],
      title: "Expired Cohort Role",
      type: "Job",
      description: "Backend engineering position whose application deadline has already elapsed.",
      deliveryMode: "Remote",
      deadline: pastDate,
      audience: ["student"],
      submitForReview: true
    }
  });
  const expOppId = expOppRes.json.id;
  await api(baseUrl, `/api/v1/institute/opportunities/${expOppId}/review`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { decision: "Approved", audience: ["student"] }
  });
  cseOpps = await api(baseUrl, "/api/v1/student/opportunities", { headers: { Cookie: cseCookie } });
  assert.ok(!cseOpps.json.opportunities.some((o) => o.id === expOppId));

  // 4. Student applies -> Institute monitors application & sends follow-up (does not mutate application status) -> Company selects & starts internship -> Institute monitors internship
  const applyRes = await api(baseUrl, `/api/v1/student/opportunities/${crestOppId}/apply`, {
    method: "POST",
    headers: { Cookie: cseCookie },
    body: { coverNote: "Applying with distributed systems coursework." }
  });
  assert.equal(applyRes.res.status, 201);
  const crestAppId = applyRes.json.application.id;

  const instApps = await api(baseUrl, "/api/v1/institute/applications", { headers: { Cookie: crestCookie } });
  assert.equal(instApps.res.status, 200);
  assert.ok(instApps.json.applications.some((a) => a.id === crestAppId));

  const followUpRes = await api(baseUrl, `/api/v1/institute/applications/${crestAppId}/follow-up`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { note: "Checking interview schedule for our final-year CSE student." }
  });
  assert.equal(followUpRes.res.status, 200);

  // Application status remains Applied (institute cannot overwrite decision)
  const instAppsAfterFu = await api(baseUrl, "/api/v1/institute/applications", { headers: { Cookie: crestCookie } });
  const fuApp = instAppsAfterFu.json.applications.find((a) => a.id === crestAppId);
  assert.equal(fuApp.status, "Applied");
  assert.equal(fuApp.followUpLogs.length, 1);

  // Company updates to Selected and initiates internship
  await api(baseUrl, `/api/v1/company/applications/${crestAppId}/status`, {
    method: "PUT",
    headers: { Cookie: vertexCookie },
    body: { status: "Selected", note: "Offer extended." }
  });
  await api(baseUrl, "/api/v1/company/internships", {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: { applicationId: crestAppId, startDate: futureDate, mentorName: "Arjun Mehta", mentorTitle: "Staff Engineer" }
  });
  const instInterns = await api(baseUrl, "/api/v1/institute/internships", { headers: { Cookie: crestCookie } });
  assert.equal(instInterns.res.status, 200);
  assert.ok(instInterns.json.internships.some((i) => i.applicationId === crestAppId && i.mentorName === "Arjun Mehta"));

  // 5. Event request validation, clarification loop, acceptance + representative
  const badEv = await api(baseUrl, "/api/v1/institute/events", {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { companyId: "", title: "x" }
  });
  assert.equal(badEv.res.status, 400);
  assert.ok(badEv.json.errors);

  const vertexId = instApps.json.applications[0].companyId;
  const goodEv = await api(baseUrl, "/api/v1/institute/events", {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: {
      companyId: vertexId,
      eventType: "Workshop",
      title: "Production Kubernetes Workshop",
      topic: "Container Orchestration & Telemetry",
      eventDate: futureDate,
      startTime: "10:00",
      endTime: "12:00",
      timezone: "IST",
      deliveryMode: "Hybrid",
      venueOrAccess: "Seminar Hall 1 + Live Stream",
      description: "Hands-on technical workshop for fourth-year engineering students and faculty.",
      intendedAudience: "CSE 4th Year & Faculty",
      audience: ["student", "faculty"],
      expectedParticipants: 80,
      facilitiesRequired: "Projector, PA system",
      coordinatorName: "Dr. Kavita Rao",
      coordinatorEmail: "tpo@crestline.edu",
      coordinatorPhone: "9822011223"
    }
  });
  assert.equal(goodEv.res.status, 201);
  const crestEvId = goodEv.json.id;

  // Company requests clarification -> Institute clarifies -> Company accepts & assigns representative
  await api(baseUrl, `/api/v1/company/events/${crestEvId}/respond`, {
    method: "POST",
    headers: { Cookie: vertexCookie },
    body: { decision: "Clarification Requested", note: "Please confirm audio/stream bandwidth in Seminar Hall 1." }
  });
  const clarRes = await api(baseUrl, `/api/v1/institute/events/${crestEvId}/clarify`, {
    method: "POST",
    headers: { Cookie: crestCookie },
    body: { note: "Confirmed 1 Gbps wired fiber and wireless mics in Seminar Hall 1." }
  });
  assert.equal(clarRes.res.status, 200);
  assert.equal(clarRes.json.event.requestStatus, "Pending");

  // 6. Reports, Overview, Profile update, and Notifications
  const instOverview = await api(baseUrl, "/api/v1/institute/overview", { headers: { Cookie: crestCookie } });
  assert.equal(instOverview.res.status, 200);
  assert.equal(instOverview.json.counts.selectedPlacements, 1);

  const instReports = await api(baseUrl, "/api/v1/institute/reports", { headers: { Cookie: crestCookie } });
  assert.equal(instReports.res.status, 200);
  assert.equal(instReports.json.applicationsTotal, 1);
  assert.equal(instReports.json.selectionRate.value, "100.0%");
  assert.ok(instReports.json.reviewTurnaround.reviewedCount >= 2);

  const emptyInstReports = await api(baseUrl, "/api/v1/institute/reports?department=NonExistentDept", { headers: { Cookie: crestCookie } });
  assert.equal(emptyInstReports.res.status, 200);
  assert.equal(emptyInstReports.json.selectionRate.value, "Not enough data");

  const profUpd = await api(baseUrl, "/api/v1/institute/profile", {
    method: "PUT",
    headers: { Cookie: crestCookie },
    body: {
      officeDetails: "Training, Placement & Corporate Relations",
      fullName: "Dr. Kavita Rao",
      staffDesignation: "Head - Training and Placement",
      phone: "9822011223",
      officeContact: "Block C, Room 102",
      city: "Pune",
      website: "https://crestline.edu"
    }
  });
  assert.equal(profUpd.res.status, 200);
  assert.equal(profUpd.json.institute.city, "Pune");

  const notifs = await api(baseUrl, "/api/v1/institute/notifications", { headers: { Cookie: crestCookie } });
  assert.equal(notifs.res.status, 200);
  assert.ok(notifs.json.notifications.length >= 2);
});

test("Phase 6 Platform Admin Module: static pages, RBAC, re-authentication, least privilege, audit immutability, and live oversight", async (t) => {
  const { server, baseUrl } = await startServer();
  t.after(() => server.close());

  // 1. Admin static workspace files serve 200 and register.html has no public Admin signup
  for (const p of ["/admin.html", "/styles/admin.css", "/scripts/admin.js"]) {
    const res = await api(baseUrl, p);
    assert.equal(res.res.status, 200, `${p} should return 200`);
  }
  const regHtml = await api(baseUrl, "/register.html");
  assert.doesNotMatch(regHtml.text, /data-role="admin"/i);

  // 2. Unauthenticated requests to Admin APIs are rejected with 401
  const unauthOverview = await api(baseUrl, "/api/admin/overview");
  assert.equal(unauthOverview.res.status, 401);

  // 3. Failed admin login is logged and triggers a security alert notification
  const badAdminLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "admin@portal.test", password: "WrongPassword999" }
  });
  assert.equal(badAdminLogin.res.status, 401);

  const adminLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "admin@portal.test", password: "StrongAdminPass!2026" }
  });
  assert.equal(adminLogin.res.status, 200);
  const adminCookie = extractCookie(adminLogin.res);

  // Non-admin user (student) cannot access any admin endpoints (403)
  const studentLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: "aarav@northbridge.edu", password: "StrongPassword123" }
  });
  if (studentLogin.res.status === 200) {
    const stuCookie = extractCookie(studentLogin.res);
    for (const ep of [
      "/api/admin/overview",
      "/api/admin/users",
      "/api/admin/institutions",
      "/api/admin/companies",
      "/api/admin/opportunities",
      "/api/admin/applications-placements",
      "/api/admin/events-collaborations",
      "/api/admin/documents",
      "/api/admin/audit-logs",
      "/api/admin/reports",
      "/api/admin/notifications"
    ]) {
      const forbidden = await api(baseUrl, ep, { headers: { Cookie: stuCookie } });
      assert.equal(forbidden.res.status, 403, `Non-admin should get 403 on ${ep}`);
    }
  }

  // 4. Overview & Security Notifications reflect real failed login and live records
  const overview = await api(baseUrl, "/api/admin/overview", { headers: { Cookie: adminCookie } });
  assert.equal(overview.res.status, 200);
  assert.ok(overview.json.summary.totalUsers >= 1);
  assert.ok(overview.json.summary.failedAdminSignIns >= 1);

  const adminNotifs = await api(baseUrl, "/api/admin/notifications", { headers: { Cookie: adminCookie } });
  assert.equal(adminNotifs.res.status, 200);
  assert.ok(
    adminNotifs.json.notifications.some((n) => n.type === "security_alert" && /Failed Platform Admin sign-in/i.test(n.title)),
    "Admin should receive security alert on failed admin login"
  );

  // 5. Users & Access: search, re-authentication required, privilege escalation blocked
  const usersRes = await api(baseUrl, "/api/admin/users", { headers: { Cookie: adminCookie } });
  assert.equal(usersRes.res.status, 200);
  const targetStudent = usersRes.json.users.find((u) => u.role === "student");
  assert.ok(targetStudent, "Expected a student account in store");

  // Re-auth failure rejected (403)
  const badReauth = await api(baseUrl, `/api/admin/users/${encodeURIComponent(targetStudent.id)}/access`, {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { action: "restrict", reason: "Policy review hold", confirmPassword: "WrongPassword!" }
  });
  assert.equal(badReauth.res.status, 403);

  // Privilege escalation to admin blocked (403)
  const escalateTry = await api(baseUrl, `/api/admin/users/${encodeURIComponent(targetStudent.id)}/role`, {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { role: "admin", reason: "Attempt escalation", confirmPassword: "StrongAdminPass!2026" }
  });
  assert.equal(escalateTry.res.status, 403);

  // Valid restrict -> blocked login -> restore -> login succeeds
  const restrictOk = await api(baseUrl, `/api/admin/users/${encodeURIComponent(targetStudent.id)}/access`, {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { action: "restrict", reason: "Temporary compliance verification check", confirmPassword: "StrongAdminPass!2026" }
  });
  assert.equal(restrictOk.res.status, 200);
  assert.equal(restrictOk.json.isActive, false);

  const blockedLogin = await api(baseUrl, "/api/auth/login", {
    method: "POST",
    body: { email: targetStudent.email, password: "StrongPassword123" }
  });
  assert.equal(blockedLogin.res.status, 403);

  const restoreOk = await api(baseUrl, `/api/admin/users/${encodeURIComponent(targetStudent.id)}/access`, {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { action: "restore", reason: "Compliance verification cleared", confirmPassword: "StrongAdminPass!2026" }
  });
  assert.equal(restoreOk.res.status, 200);
  assert.equal(restoreOk.json.isActive, true);

  // 6. Institutions & Companies oversight
  const instsRes = await api(baseUrl, "/api/admin/institutions", { headers: { Cookie: adminCookie } });
  assert.equal(instsRes.res.status, 200);
  assert.ok(instsRes.json.institutions.length >= 1);
  const firstInstId = instsRes.json.institutions[0].id;
  const instDetail = await api(baseUrl, `/api/admin/institutions/${encodeURIComponent(firstInstId)}`, {
    headers: { Cookie: adminCookie }
  });
  assert.equal(instDetail.res.status, 200);

  const compsRes = await api(baseUrl, "/api/admin/companies", { headers: { Cookie: adminCookie } });
  assert.equal(compsRes.res.status, 200);
  assert.ok(compsRes.json.companies.length >= 1);

  // 7. Opportunities monitoring & intervention (cannot bypass institution approval)
  const oppsRes = await api(baseUrl, "/api/admin/opportunities", { headers: { Cookie: adminCookie } });
  assert.equal(oppsRes.res.status, 200);
  assert.ok(oppsRes.json.opportunities.length >= 1);
  const firstOpp = oppsRes.json.opportunities[0];
  const bypassTry = await api(baseUrl, `/api/admin/opportunities/${encodeURIComponent(firstOpp.id)}/intervene`, {
    method: "POST",
    headers: { Cookie: adminCookie },
    body: { action: "approve", reason: "Attempt bypass", confirmPassword: "StrongAdminPass!2026" }
  });
  assert.equal(bypassTry.res.status, 400);

  // 8. Applications, placements, trainings, events, collaborations, and metadata-only documents
  const apRes = await api(baseUrl, "/api/admin/applications-placements", { headers: { Cookie: adminCookie } });
  assert.equal(apRes.res.status, 200);
  assert.ok(Array.isArray(apRes.json.applications));
  assert.ok(Array.isArray(apRes.json.trainings));

  const evColRes = await api(baseUrl, "/api/admin/events-collaborations", { headers: { Cookie: adminCookie } });
  assert.equal(evColRes.res.status, 200);
  assert.ok(Array.isArray(evColRes.json.events));
  assert.ok(Array.isArray(evColRes.json.collaborations));
  // Ensure private institutional notes are not leaked in admin event monitoring
  evColRes.json.events.forEach((ev) => {
    assert.equal(ev.privateInstitutionNotes, undefined);
  });

  const docsRes = await api(baseUrl, "/api/admin/documents", { headers: { Cookie: adminCookie } });
  assert.equal(docsRes.res.status, 200);
  assert.ok(Array.isArray(docsRes.json.records));
  docsRes.json.records.forEach((rec) => {
    assert.equal(rec.fileAccessAllowed, false);
    assert.equal(rec.storedName, undefined);
  });

  // 9. Immutable Audit Log & Live Reports
  const auditRes = await api(baseUrl, "/api/admin/audit-logs?action=user.restrict", {
    headers: { Cookie: adminCookie }
  });
  assert.equal(auditRes.res.status, 200);
  assert.equal(auditRes.json.immutable, true);
  assert.ok(auditRes.json.auditLogs.length >= 1);

  const deleteAuditTry = await api(baseUrl, "/api/admin/audit-logs", {
    method: "DELETE",
    headers: { Cookie: adminCookie }
  });
  assert.equal(deleteAuditTry.res.status, 405);

  const repRes = await api(baseUrl, "/api/admin/reports", { headers: { Cookie: adminCookie } });
  assert.equal(repRes.res.status, 200);
  assert.ok(repRes.json.accounts.activeRate.formula);
  assert.ok(repRes.json.accounts.activeRate.period);
});

