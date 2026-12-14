"use strict";

/**
 * Secure Platform Admin provisioning CLI.
 * Usage:
 *   node scripts/provision-admin.js --email admin@example.org --name "Portal Admin" --password "<strong-password>"
 * Or via environment variables ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD.
 * Public admin registration is disabled; no credentials are hard-coded in source.
 */

const validation = require("../shared/validation");
const storeLib = require("../server/store");

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i += 1) {
    const key = argv[i];
    if (key.startsWith("--") && i + 1 < argv.length) {
      out[key.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv);
const emailCheck = validation.validateEmail(
  args.email || process.env.ADMIN_EMAIL || "",
  "Admin email"
);
const nameCheck = validation.validatePersonName(
  args.name || process.env.ADMIN_NAME || "Platform Admin",
  "Admin name"
);
const password = args.password || process.env.ADMIN_PASSWORD || "";

if (!emailCheck.valid) {
  console.error(emailCheck.error);
  process.exit(1);
}
if (!nameCheck.valid) {
  console.error(nameCheck.error);
  process.exit(1);
}
if (password.length < 10) {
  console.error("Admin password must be at least 10 characters.");
  process.exit(1);
}

const store = storeLib.readStore();
const existing = store.users.find((u) => u.email.toLowerCase() === emailCheck.value);
if (existing) {
  console.error(`Account already exists for ${emailCheck.value}.`);
  process.exit(1);
}

store.users.push({
  id: storeLib.generateId("adm"),
  role: "admin",
  email: emailCheck.value,
  fullName: nameCheck.value,
  passwordHash: storeLib.hashPassword(password),
  verificationStatus: "Verified",
  isActive: true,
  createdAt: new Date().toISOString()
});

storeLib.writeStore(store);
console.log(`Provisioned Platform Admin account for ${emailCheck.value}.`);
