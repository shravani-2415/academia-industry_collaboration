"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_DATA_DIR = path.join(__dirname, "..", "data");

function getDataFilePath() {
  return process.env.PORTAL_DATA_FILE
    ? path.resolve(process.env.PORTAL_DATA_FILE)
    : path.join(DEFAULT_DATA_DIR, "portal-store.json");
}

function getUploadsDir() {
  return path.join(path.dirname(getDataFilePath()), "uploads");
}

function getSecretFilePath() {
  return path.join(path.dirname(getDataFilePath()), ".session-secret");
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function emptyStore() {
  return {
    users: [],
    institutes: [],
    companies: [],
    verificationHistory: [],
    rosterRecords: [],
    studentProfiles: [],
    studentDocuments: [],
    studentSkills: [],
    facultyProfiles: [],
    facultyApplications: [],
    facultyCollaborations: [],
    facultyEngagements: [],
    facultyFeedback: [],
    opportunities: [],
    applications: [],
    trainings: [],
    trainingRegistrations: [],
    internships: [],
    events: [],
    eventRegistrations: [],
    notifications: [],
    auditLogs: []
  };
}

function readStore() {
  const filePath = getDataFilePath();
  ensureDir(path.dirname(filePath));
  if (!fs.existsSync(filePath)) {
    const initial = emptyStore();
    writeStore(initial);
    return initial;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    institutes: Array.isArray(parsed.institutes) ? parsed.institutes : [],
    companies: Array.isArray(parsed.companies) ? parsed.companies : [],
    verificationHistory: Array.isArray(parsed.verificationHistory) ? parsed.verificationHistory : [],
    rosterRecords: Array.isArray(parsed.rosterRecords) ? parsed.rosterRecords : [],
    studentProfiles: Array.isArray(parsed.studentProfiles) ? parsed.studentProfiles : [],
    studentDocuments: Array.isArray(parsed.studentDocuments) ? parsed.studentDocuments : [],
    studentSkills: Array.isArray(parsed.studentSkills) ? parsed.studentSkills : [],
    facultyProfiles: Array.isArray(parsed.facultyProfiles) ? parsed.facultyProfiles : [],
    facultyApplications: Array.isArray(parsed.facultyApplications) ? parsed.facultyApplications : [],
    facultyCollaborations: Array.isArray(parsed.facultyCollaborations) ? parsed.facultyCollaborations : [],
    facultyEngagements: Array.isArray(parsed.facultyEngagements) ? parsed.facultyEngagements : [],
    facultyFeedback: Array.isArray(parsed.facultyFeedback) ? parsed.facultyFeedback : [],
    opportunities: Array.isArray(parsed.opportunities) ? parsed.opportunities : [],
    applications: Array.isArray(parsed.applications) ? parsed.applications : [],
    trainings: Array.isArray(parsed.trainings) ? parsed.trainings : [],
    trainingRegistrations: Array.isArray(parsed.trainingRegistrations)
      ? parsed.trainingRegistrations
      : [],
    internships: Array.isArray(parsed.internships) ? parsed.internships : [],
    events: Array.isArray(parsed.events) ? parsed.events : [],
    eventRegistrations: Array.isArray(parsed.eventRegistrations) ? parsed.eventRegistrations : [],
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : []
  };
}

function writeStore(store) {
  const filePath = getDataFilePath();
  ensureDir(path.dirname(filePath));
  const payload = JSON.stringify(store, null, 2);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, payload, "utf8");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.renameSync(tmpPath, filePath);
      return;
    } catch (err) {
      if ((err.code === "EPERM" || err.code === "EBUSY") && attempt < 4) {
        const until = Date.now() + 15;
        while (Date.now() < until) {
          // Brief synchronous backoff for Windows file handle release
        }
        continue;
      }
      if (err.code === "EPERM" || err.code === "EBUSY") {
        fs.writeFileSync(filePath, payload, "utf8");
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // Ignore temp cleanup failure
        }
        return;
      }
      throw err;
    }
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (typeof storedHash !== "string" || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

let cachedSecret = null;

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (cachedSecret) return cachedSecret;
  const secretPath = getSecretFilePath();
  ensureDir(path.dirname(secretPath));
  if (fs.existsSync(secretPath)) {
    cachedSecret = fs.readFileSync(secretPath, "utf8").trim();
    if (cachedSecret.length >= 32) return cachedSecret;
  }
  cachedSecret = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretPath, cachedSecret, { encoding: "utf8", mode: 0o600 });
  return cachedSecret;
}

function createSessionToken(userId, role) {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      role,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24 // 24 hours
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || !parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function generateId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

function sanitizeUser(user) {
  if (!user) return null;
  const copy = { ...user };
  delete copy.passwordHash;
  return copy;
}

module.exports = {
  getDataFilePath,
  getUploadsDir,
  ensureDir,
  readStore,
  writeStore,
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  generateId,
  sanitizeUser
};
