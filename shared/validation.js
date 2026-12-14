(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PortalValidation = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
  const PERSON_NAME_REGEX = /^[\p{L}\p{M}][\p{L}\p{M}\s'.-]{1,79}$/u;
  const ORG_TEXT_REGEX = /^[\p{L}\p{M}\p{N}\s.,&'()/+-]{2,120}$/u;
  const TITLE_TEXT_REGEX = /^[\p{L}\p{M}\p{N}\s.,&'()/:+-]{2,100}$/u;
  const STUDY_YEAR_TEXT_REGEX = /^[\p{L}\p{M}\p{N}\s.,()/+-]{1,40}$/u;
  const DIGITS_ONLY_ROLL_REGEX = /^\d{2,32}$/;
  const HAS_LETTER_REGEX = /\p{L}/u;
  const HAS_ALNUM_REGEX = /[\p{L}\p{N}]/u;

  function normalizeText(value) {
    if (typeof value !== "string") return "";
    return value.trim().replace(/\s+/g, " ");
  }

  function normalizeEmail(value) {
    return normalizeText(value).toLowerCase();
  }

  function normalizePhone(value) {
    const trimmed = normalizeText(value);
    const digits = trimmed.replace(/\D/g, "");
    return { raw: trimmed, digits };
  }

  function normalizeRollNumber(value) {
    return normalizeText(value);
  }

  function validatePersonName(value, label) {
    const clean = normalizeText(value);
    if (!clean) return { valid: false, value: clean, error: `${label} is required.` };
    if (clean.length < 2 || clean.length > 80) {
      return { valid: false, value: clean, error: `${label} must be between 2 and 80 characters.` };
    }
    if (!HAS_LETTER_REGEX.test(clean) || !PERSON_NAME_REGEX.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: `${label} must contain letters and may include spaces, hyphens, apostrophes, or periods.`
      };
    }
    return { valid: true, value: clean };
  }

  function validateEmail(value, label) {
    const clean = normalizeEmail(value);
    if (!clean) return { valid: false, value: clean, error: `${label} is required.` };
    if (clean.length > 254 || !EMAIL_REGEX.test(clean)) {
      return { valid: false, value: clean, error: `Enter a valid ${label.toLowerCase()}.` };
    }
    const domainPart = clean.split("@")[1] || "";
    const tld = domainPart.split(".").pop() || "";
    if (tld.length < 2 || /^\d+$/.test(tld)) {
      return { valid: false, value: clean, error: `Enter a valid ${label.toLowerCase()} domain.` };
    }
    return { valid: true, value: clean };
  }

  function validatePhone(value, label) {
    const raw = normalizeText(value);
    if (!raw) return { valid: false, value: raw, error: `${label} is required.` };
    if (!/^\d+$/.test(raw)) {
      return {
        valid: false,
        value: raw,
        error: `${label} must contain digits only.`
      };
    }
    if (raw.length !== 10) {
      return {
        valid: false,
        value: raw,
        error: `${label} must be exactly 10 digits.`
      };
    }
    if (/^(\d)\1{9}$/.test(raw)) {
      return {
        valid: false,
        value: raw,
        error: `Enter a real ${label.toLowerCase()}.`
      };
    }
    return { valid: true, value: raw };
  }

  function validateOrgName(value, label) {
    const clean = normalizeText(value);
    if (!clean) return { valid: false, value: clean, error: `${label} is required.` };
    if (clean.length < 2 || clean.length > 120) {
      return { valid: false, value: clean, error: `${label} must be between 2 and 120 characters.` };
    }
    if (!HAS_LETTER_REGEX.test(clean) || !ORG_TEXT_REGEX.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: `${label} must be a valid name containing letters (cannot be numbers or symbols only).`
      };
    }
    return { valid: true, value: clean };
  }

  function validateRoleTitle(value, label, maxLen) {
    const limit = maxLen || 80;
    const clean = normalizeText(value);
    if (!clean) return { valid: false, value: clean, error: `${label} is required.` };
    if (clean.length < 2 || clean.length > limit) {
      return { valid: false, value: clean, error: `${label} must be between 2 and ${limit} characters.` };
    }
    if (!HAS_LETTER_REGEX.test(clean) || !TITLE_TEXT_REGEX.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: `${label} must contain letters and standard punctuation.`
      };
    }
    return { valid: true, value: clean };
  }

  function validateStudyYear(value) {
    const clean = normalizeText(value);
    if (!clean) return { valid: false, value: clean, error: "Study year is required." };
    if (clean.length > 40) {
      return { valid: false, value: clean, error: "Study year must be 40 characters or fewer." };
    }
    if (!STUDY_YEAR_TEXT_REGEX.test(clean) || !HAS_ALNUM_REGEX.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: "Enter a valid study year (for example, Second Year, 3rd Year, or 2)."
      };
    }
    // Reject long numeric-only garbage (e.g. 334567987654) while allowing realistic year numbers (1-12)
    if (!HAS_LETTER_REGEX.test(clean) && !/^(?:[1-9]|1[0-2])$/.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: "Enter a valid study year (for example, Second Year, 3rd Year, or 2)."
      };
    }
    return { valid: true, value: clean };
  }

  function validateBusinessDetails(value) {
    const clean = normalizeText(value);
    if (!clean) return { valid: false, value: clean, error: "Business details are required." };
    if (clean.length < 20 || clean.length > 1000) {
      return {
        valid: false,
        value: clean,
        error: "Business details must be between 20 and 1000 characters."
      };
    }
    const letters = (clean.match(/\p{L}/gu) || []).length;
    if (letters < 10) {
      return {
        valid: false,
        value: clean,
        error: "Provide a meaningful business description (at least 10 letters)."
      };
    }
    return { valid: true, value: clean };
  }

  function validateControlledOption(value, allowedList, label) {
    const clean = normalizeText(value);
    if (!clean) return { valid: false, value: clean, error: `${label} is required.` };
    if (!Array.isArray(allowedList) || allowedList.length === 0) {
      return { valid: false, value: clean, error: `${label} options are currently unavailable.` };
    }
    const match = allowedList.find((item) => item.toLowerCase() === clean.toLowerCase());
    if (!match) {
      return { valid: false, value: clean, error: `Select a valid ${label.toLowerCase()} from the list.` };
    }
    return { valid: true, value: match };
  }

  function validateEnrollmentNumber(value, institutionRule) {
    const clean = normalizeRollNumber(value);
    if (!clean) {
      return { valid: false, value: clean, error: "Roll or enrollment number is required." };
    }
    if (!/^\d+$/.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: "Roll or enrollment number must contain digits only."
      };
    }
    if (!DIGITS_ONLY_ROLL_REGEX.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: "Roll or enrollment number must be between 2 and 32 digits."
      };
    }
    if (institutionRule && institutionRule.pattern) {
      const regex = new RegExp(institutionRule.pattern);
      if (!regex.test(clean)) {
        return {
          valid: false,
          value: clean,
          error:
            institutionRule.message ||
            "Roll or enrollment number does not match the selected institution's format."
        };
      }
      return { valid: true, value: clean };
    }
    return { valid: true, value: clean };
  }

  function validatePassword(value, confirmValue, requireConfirm) {
    const pw = typeof value === "string" ? value : "";
    const errors = {};
    if (!pw) {
      errors.password = "Password is required.";
    } else if (pw.length < 8 || pw.length > 128) {
      errors.password = "Password must be between 8 and 128 characters.";
    }
    if (requireConfirm) {
      const confirm = typeof confirmValue === "string" ? confirmValue : "";
      if (!confirm) {
        errors.passwordConfirm = "Please confirm your password.";
      } else if (confirm !== pw) {
        errors.passwordConfirm = "Passwords do not match.";
      }
    }
    return errors;
  }

  /**
   * Validates a full registration payload for a given role.
   * context = {
   *   approvedInstitutes: Array<{ id, name, isActive, verificationStatus, rollNumberRule? }>,
   *   requirePasswordConfirm: boolean
   * }
   */
  function validateRegistrationPayload(payload, context) {
    const data = payload && typeof payload === "object" ? payload : {};
    const ctx = context || {};
    const approvedInstitutes = Array.isArray(ctx.approvedInstitutes) ? ctx.approvedInstitutes : [];
    const errors = {};
    const sanitized = {};

    // Reject any attempt to supply verification status or admin role
    if (Object.prototype.hasOwnProperty.call(data, "verificationStatus")) {
      errors._form = "Verification status is controlled by the platform and cannot be self-selected.";
    }

    const role = normalizeText(data.role).toLowerCase();
    if (!["student", "faculty", "company", "institution"].includes(role)) {
      errors.role = "Select a valid registration role.";
      return { valid: false, errors, sanitized };
    }
    sanitized.role = role;

    const pwErrors = validatePassword(
      data.password,
      data.passwordConfirm,
      Boolean(ctx.requirePasswordConfirm)
    );
    Object.assign(errors, pwErrors);
    sanitized.password = typeof data.password === "string" ? data.password : "";

    if (role === "student" || role === "faculty") {
      let selectedInst = null;
      if (approvedInstitutes.length === 0) {
        errors.institutionId =
          "No active, Platform Admin-approved institutions are currently registered. Registration for this role is unavailable until an institution is approved.";
      } else {
        const instId = normalizeText(data.institutionId);
        const inst = approvedInstitutes.find(
          (item) =>
            item.id === instId &&
            item.isActive === true &&
            item.verificationStatus === "Verified"
        );
        if (!instId) {
          errors.institutionId = "Select an approved institution from the list.";
        } else if (!inst) {
          errors.institutionId =
            "Select a registered, active, Platform Admin-approved institution from the list.";
        } else {
          selectedInst = inst;
          sanitized.institutionId = inst.id;
          sanitized.institutionName = inst.name;
        }
      }

      const nameCheck = validatePersonName(data.fullName, "Full name");
      if (!nameCheck.valid) errors.fullName = nameCheck.error;
      else sanitized.fullName = nameCheck.value;

      const emailLabel = role === "faculty" ? "Institutional email" : "Email address";
      const emailCheck = validateEmail(data.email, emailLabel);
      if (!emailCheck.valid) errors.email = emailCheck.error;
      else sanitized.email = emailCheck.value;

      const deptCheck = validateRoleTitle(data.department, "Department", 100);
      if (!deptCheck.valid) errors.department = deptCheck.error;
      else sanitized.department = deptCheck.value;

      if (role === "student") {
        const phoneCheck = validatePhone(data.phone, "Phone number");
        if (!phoneCheck.valid) errors.phone = phoneCheck.error;
        else sanitized.phone = phoneCheck.value;

        const progCheck = validateRoleTitle(data.program, "Course or program", 100);
        if (!progCheck.valid) errors.program = progCheck.error;
        else sanitized.program = progCheck.value;

        const yearCheck = validateStudyYear(data.studyYear);
        if (!yearCheck.valid) errors.studyYear = yearCheck.error;
        else sanitized.studyYear = yearCheck.value;

        const rollCheck = validateEnrollmentNumber(
          data.enrollmentNumber,
          selectedInst ? selectedInst.rollNumberRule || null : null
        );
        if (!rollCheck.valid) errors.enrollmentNumber = rollCheck.error;
        else sanitized.enrollmentNumber = rollCheck.value;
      } else {
        const desigCheck = validateRoleTitle(data.designation, "Designation", 80);
        if (!desigCheck.valid) errors.designation = desigCheck.error;
        else sanitized.designation = desigCheck.value;

        if (normalizeText(data.phone) !== "") {
          const phoneCheck = validatePhone(data.phone, "Contact phone");
          if (!phoneCheck.valid) errors.phone = phoneCheck.error;
          else sanitized.phone = phoneCheck.value;
        } else {
          sanitized.phone = "";
        }
      }
    } else if (role === "company") {
      const compCheck = validateOrgName(data.companyName, "Company name");
      if (!compCheck.valid) errors.companyName = compCheck.error;
      else sanitized.companyName = compCheck.value;

      const emailCheck = validateEmail(data.email, "Official company contact email");
      if (!emailCheck.valid) errors.email = emailCheck.error;
      else sanitized.email = emailCheck.value;

      const bizCheck = validateBusinessDetails(data.businessDetails);
      if (!bizCheck.valid) errors.businessDetails = bizCheck.error;
      else sanitized.businessDetails = bizCheck.value;

      const recNameCheck = validatePersonName(data.recruiterName, "Recruiter name");
      if (!recNameCheck.valid) errors.recruiterName = recNameCheck.error;
      else sanitized.recruiterName = recNameCheck.value;

      const recRoleCheck = validateRoleTitle(data.recruiterRole, "Recruiter role or title", 80);
      if (!recRoleCheck.valid) errors.recruiterRole = recRoleCheck.error;
      else sanitized.recruiterRole = recRoleCheck.value;

      const recPhoneCheck = validatePhone(data.recruiterPhone, "Recruiter contact phone");
      if (!recPhoneCheck.valid) errors.recruiterPhone = recPhoneCheck.error;
      else sanitized.recruiterPhone = recPhoneCheck.value;

      const webCheck = validateSafeUrl(data.website, "Company website", false);
      if (!webCheck.valid) errors.website = webCheck.error;
      else sanitized.website = webCheck.value;

      const indCheck = validateTextLength(data.industry, "Industry", {
        required: false,
        min: 2,
        max: 120,
        requireLetters: true
      });
      if (!indCheck.valid) errors.industry = indCheck.error;
      else sanitized.industry = indCheck.value;

      const locCheck = validateTextLength(data.location, "Location", {
        required: false,
        min: 2,
        max: 160,
        requireLetters: true
      });
      if (!locCheck.valid) errors.location = locCheck.error;
      else sanitized.location = locCheck.value;
    } else if (role === "institution") {
      const instNameCheck = validateOrgName(data.institutionName, "Institution name");
      if (!instNameCheck.valid) errors.institutionName = instNameCheck.error;
      else sanitized.institutionName = instNameCheck.value;

      const emailCheck = validateEmail(data.email, "Institutional email");
      if (!emailCheck.valid) errors.email = emailCheck.error;
      else sanitized.email = emailCheck.value;

      const requireStaffDetails = Boolean(ctx.requireInstitutionStaffDetails);
      const officeRaw = data.officeDetails !== undefined ? data.officeDetails : data.office;
      if (requireStaffDetails || normalizeText(officeRaw) !== "") {
        const officeCheck = validateTextLength(officeRaw, "Office or department", {
          required: requireStaffDetails,
          min: 2,
          max: 180,
          requireLetters: true
        });
        if (!officeCheck.valid) errors.officeDetails = officeCheck.error;
        else sanitized.officeDetails = officeCheck.value;
      }

      if (requireStaffDetails || normalizeText(data.fullName) !== "") {
        const staffNameCheck = validatePersonName(data.fullName, "Staff member's name");
        if (!staffNameCheck.valid) errors.fullName = staffNameCheck.error;
        else sanitized.fullName = staffNameCheck.value;
      }

      const desigRaw = data.staffDesignation !== undefined ? data.staffDesignation : data.designation;
      if (requireStaffDetails || normalizeText(desigRaw) !== "") {
        const desigCheck = validateRoleTitle(desigRaw, "Designation", 100);
        if (!desigCheck.valid) errors.staffDesignation = desigCheck.error;
        else sanitized.staffDesignation = desigCheck.value;
      }

      if (requireStaffDetails || normalizeText(data.phone) !== "") {
        const phoneCheck = validatePhone(data.phone, "Contact phone");
        if (!phoneCheck.valid) errors.phone = phoneCheck.error;
        else sanitized.phone = phoneCheck.value;
      }
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateSafeUrl(value, label, required) {
    const clean = normalizeText(value);
    if (!clean) {
      return required
        ? { valid: false, value: "", error: `${label} is required.` }
        : { valid: true, value: "" };
    }
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { valid: false, value: clean, error: `${label} must start with https:// or http://.` };
      }
      return { valid: true, value: parsed.toString() };
    } catch {
      return { valid: false, value: clean, error: `Enter a valid ${label.toLowerCase()} (for example, https://...).` };
    }
  }

  function validateCalendarYear(value, label, required) {
    const clean = normalizeText(typeof value === "number" ? String(value) : String(value || ""));
    if (!clean) {
      return required
        ? { valid: false, value: "", error: `${label} is required. Enter a 4-digit calendar year (for example, 2023).` }
        : { valid: true, value: "" };
    }
    if (!/^\d+$/.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: `${label} must be a valid 4-digit year using digits only (for example, 2023).`
      };
    }
    if (clean.length !== 4) {
      return {
        valid: false,
        value: clean,
        error: `${label} must be exactly 4 digits (for example, 2023).`
      };
    }
    const yearNum = Number(clean);
    const maxYear = new Date().getUTCFullYear() + 10;
    if (!Number.isInteger(yearNum) || yearNum < 1950 || yearNum > maxYear) {
      return {
        valid: false,
        value: clean,
        error: `${label} must be a valid year between 1950 and ${maxYear}.`
      };
    }
    return { valid: true, value: clean };
  }

  function validateShortDate(value, label, required) {
    const clean = normalizeText(value);
    if (!clean) {
      return required
        ? { valid: false, value: "", error: `${label} is required.` }
        : { valid: true, value: "" };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) && !/^\d{4}-\d{2}$/.test(clean) && !/^\d{4}$/.test(clean)) {
      return { valid: false, value: clean, error: `Enter a valid ${label.toLowerCase()}.` };
    }
    return { valid: true, value: clean };
  }

  function validateTextLength(value, label, options) {
    const opts = options || {};
    const required = Boolean(opts.required);
    const min = typeof opts.min === "number" ? opts.min : 1;
    const max = typeof opts.max === "number" ? opts.max : 500;
    const clean = normalizeText(value);
    if (!clean) {
      return required
        ? { valid: false, value: "", error: `${label} is required.` }
        : { valid: true, value: "" };
    }
    if (clean.length < min || clean.length > max) {
      return {
        valid: false,
        value: clean,
        error: `${label} must be between ${min} and ${max} characters.`
      };
    }
    if (opts.requireLetters && !HAS_LETTER_REGEX.test(clean)) {
      return {
        valid: false,
        value: clean,
        error: `${label} must contain letters.`
      };
    }
    return { valid: true, value: clean };
  }

  function parseTagList(input, maxItems) {
    const limit = maxItems || 20;
    const rawList = Array.isArray(input)
      ? input
      : typeof input === "string"
        ? input.split(",")
        : [];
    const seen = new Set();
    const out = [];
    for (const item of rawList) {
      const clean = normalizeText(String(item || ""));
      if (!clean || clean.length > 60) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= limit) break;
    }
    return out;
  }

  function validateStudentProfileUpdate(payload, options) {
    const opts = options || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    if (!opts.lockRollNumber && Object.prototype.hasOwnProperty.call(data, "enrollmentNumber")) {
      const rollCheck = validateEnrollmentNumber(data.enrollmentNumber);
      if (!rollCheck.valid) errors.enrollmentNumber = rollCheck.error;
      else sanitized.enrollmentNumber = rollCheck.value;
    }

    const nameCheck = validatePersonName(data.fullName, "Full name");
    if (!nameCheck.valid) errors.fullName = nameCheck.error;
    else sanitized.fullName = nameCheck.value;

    const phoneCheck = validatePhone(data.phone, "Phone number");
    if (!phoneCheck.valid) errors.phone = phoneCheck.error;
    else sanitized.phone = phoneCheck.value;

    const deptCheck = validateRoleTitle(data.department, "Department", 100);
    if (!deptCheck.valid) errors.department = deptCheck.error;
    else sanitized.department = deptCheck.value;

    const progCheck = validateRoleTitle(data.program, "Course or program", 100);
    if (!progCheck.valid) errors.program = progCheck.error;
    else sanitized.program = progCheck.value;

    const yearCheck = validateStudyYear(data.studyYear);
    if (!yearCheck.valid) errors.studyYear = yearCheck.error;
    else sanitized.studyYear = yearCheck.value;

    const headlineCheck = validateTextLength(data.headline, "Profile headline", {
      required: false,
      min: 3,
      max: 140
    });
    if (!headlineCheck.valid) errors.headline = headlineCheck.error;
    else sanitized.headline = headlineCheck.value;

    const bioCheck = validateTextLength(data.bio, "About / summary", {
      required: false,
      min: 10,
      max: 1200
    });
    if (!bioCheck.valid) errors.bio = bioCheck.error;
    else sanitized.bio = bioCheck.value;

    const cityCheck = validateTextLength(data.city, "City or location", {
      required: false,
      min: 2,
      max: 100,
      requireLetters: true
    });
    if (!cityCheck.valid) errors.city = cityCheck.error;
    else sanitized.city = cityCheck.value;

    const availCheck = validateTextLength(data.availability, "Available from", {
      required: false,
      min: 2,
      max: 120
    });
    if (!availCheck.valid) errors.availability = availCheck.error;
    else sanitized.availability = availCheck.value;

    const cgpaNotApplicable = Boolean(data.cgpaNotApplicable);
    sanitized.cgpaNotApplicable = cgpaNotApplicable;
    sanitized.educationNotApplicable = Boolean(data.educationNotApplicable);

    if (cgpaNotApplicable) {
      sanitized.cgpa = null;
    } else if (data.cgpa === undefined || data.cgpa === null || String(data.cgpa).trim() === "") {
      errors.cgpa = "Current CGPA is required when applicable. Enter a value greater than 1 (up to 10), or mark CGPA as not applicable.";
    } else {
      const rawCgpa = String(data.cgpa).trim();
      const num = Number(rawCgpa);
      if (Number.isNaN(num) || num < 0 || num > 10) {
        errors.cgpa = "Current CGPA must be a valid number greater than 1 and up to 10 (or mark CGPA as not applicable).";
      } else if (num === 0) {
        errors.cgpa = "Do not enter 0 to mean not applicable. Enter a CGPA greater than 1 (up to 10), or mark CGPA as not applicable.";
      } else if (num <= 1) {
        errors.cgpa = "Current CGPA must be greater than 1 (up to 10), or mark CGPA as not applicable.";
      } else {
        sanitized.cgpa = Math.round(num * 100) / 100;
      }
    }

    sanitized.interests = parseTagList(data.interests, 20);
    sanitized.preferredRoles = parseTagList(data.preferredRoles, 15);
    sanitized.preferredLocations = parseTagList(data.preferredLocations, 15);
    sanitized.preferredModes = parseTagList(data.preferredModes, 5);

    const linkedInCheck = validateSafeUrl(data.linkedinUrl, "LinkedIn or profile link", false);
    if (!linkedInCheck.valid) errors.linkedinUrl = linkedInCheck.error;
    else sanitized.linkedinUrl = linkedInCheck.value;

    const githubCheck = validateSafeUrl(data.githubUrl, "GitHub or work link", false);
    if (!githubCheck.valid) errors.githubUrl = githubCheck.error;
    else sanitized.githubUrl = githubCheck.value;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateEducationEntry(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const degreeCheck = validateRoleTitle(data.degree, "Degree or qualification", 100);
    if (!degreeCheck.valid) errors.degree = degreeCheck.error;
    else sanitized.degree = degreeCheck.value;

    const instCheck = validateOrgName(data.institution, "School or institution");
    if (!instCheck.valid) errors.institution = instCheck.error;
    else sanitized.institution = instCheck.value;

    const fieldCheck = validateTextLength(data.fieldOfStudy, "Field of study", {
      required: false,
      min: 2,
      max: 100,
      requireLetters: true
    });
    if (!fieldCheck.valid) errors.fieldOfStudy = fieldCheck.error;
    else sanitized.fieldOfStudy = fieldCheck.value;

    const startCheck = validateCalendarYear(data.startYear, "Start year", true);
    if (!startCheck.valid) {
      errors.startYear = startCheck.error;
    } else {
      sanitized.startYear = startCheck.value;
    }

    const isOngoing = Boolean(data.isOngoing);
    sanitized.isOngoing = isOngoing;
    const endYr = normalizeText(String(data.endYear || ""));
    if (isOngoing || endYr.toLowerCase() === "present") {
      sanitized.endYear = "Present";
      sanitized.isOngoing = true;
    } else if (!endYr) {
      sanitized.endYear = "";
    } else {
      const endCheck = validateCalendarYear(endYr, "End year", false);
      if (!endCheck.valid) {
        errors.endYear = endCheck.error;
      } else if (sanitized.startYear && Number(endCheck.value) < Number(sanitized.startYear)) {
        errors.endYear = "End year cannot be earlier than start year.";
      } else {
        sanitized.endYear = endCheck.value;
      }
    }

    const gradeNotApplicable = Boolean(data.gradeNotApplicable);
    sanitized.gradeNotApplicable = gradeNotApplicable;
    if (gradeNotApplicable) {
      sanitized.grade = "";
    } else {
      const gradeCheck = validateTextLength(data.grade, "Grade / percentage / CGPA", {
        required: false,
        min: 1,
        max: 40
      });
      if (!gradeCheck.valid) {
        errors.grade = gradeCheck.error;
      } else if (gradeCheck.value === "0") {
        errors.grade = "Do not enter 0 to mean not applicable. Enter a valid grade or select 'Grade not applicable'.";
      } else {
        sanitized.grade = gradeCheck.value;
      }
    }

    return { valid: Object.keys(errors).length === 0, errors, sanitized };
  }

  function validateExperienceOrProject(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const kind = normalizeText(data.kind).toLowerCase();
    if (kind !== "project" && kind !== "experience") {
      errors.kind = "Select Project or Experience.";
    } else {
      sanitized.kind = kind;
    }

    const titleCheck = validateRoleTitle(data.title, "Title", 120);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const orgCheck = validateTextLength(data.organization, "Organization or context", {
      required: kind === "experience",
      min: 2,
      max: 120
    });
    if (!orgCheck.valid) errors.organization = orgCheck.error;
    else sanitized.organization = orgCheck.value;

    const startCheck = validateShortDate(data.startDate, "Start date", true);
    if (!startCheck.valid) errors.startDate = startCheck.error;
    else sanitized.startDate = startCheck.value;

    const endCheck = validateShortDate(data.endDate, "End date", false);
    if (!endCheck.valid) errors.endDate = endCheck.error;
    else sanitized.endDate = endCheck.value;

    const descCheck = validateTextLength(data.description, "Description", {
      required: true,
      min: 10,
      max: 1000,
      requireLetters: true
    });
    if (!descCheck.valid) errors.description = descCheck.error;
    else sanitized.description = descCheck.value;

    const urlCheck = validateSafeUrl(data.referenceUrl, "Reference URL", false);
    if (!urlCheck.valid) errors.referenceUrl = urlCheck.error;
    else sanitized.referenceUrl = urlCheck.value;

    sanitized.skillsUsed = parseTagList(data.skillsUsed, 15);
    return { valid: Object.keys(errors).length === 0, errors, sanitized };
  }

  function validateAchievementEntry(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const titleCheck = validateRoleTitle(data.title, "Achievement title", 120);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const issuerCheck = validateTextLength(data.issuer, "Issued by or event", {
      required: true,
      min: 2,
      max: 120,
      requireLetters: true
    });
    if (!issuerCheck.valid) errors.issuer = issuerCheck.error;
    else sanitized.issuer = issuerCheck.value;

    const dateCheck = validateShortDate(data.date, "Date", true);
    if (!dateCheck.valid) errors.date = dateCheck.error;
    else sanitized.date = dateCheck.value;

    const descCheck = validateTextLength(data.description, "Summary", {
      required: false,
      min: 5,
      max: 600
    });
    if (!descCheck.valid) errors.description = descCheck.error;
    else sanitized.description = descCheck.value;

    return { valid: Object.keys(errors).length === 0, errors, sanitized };
  }

  function validateSkillCertificatePayload(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const skillCheck = validateRoleTitle(data.skillName, "Skill name", 80);
    if (!skillCheck.valid) errors.skillName = skillCheck.error;
    else sanitized.skillName = skillCheck.value;

    const certTitleCheck = validateRoleTitle(data.certificateTitle, "Certificate title", 120);
    if (!certTitleCheck.valid) errors.certificateTitle = certTitleCheck.error;
    else sanitized.certificateTitle = certTitleCheck.value;

    const issuerCheck = validateOrgName(data.issuer, "Issuing organization");
    if (!issuerCheck.valid) errors.issuer = issuerCheck.error;
    else sanitized.issuer = issuerCheck.value;

    const issueDateCheck = validateShortDate(data.issueDate, "Issue date", true);
    if (!issueDateCheck.valid) errors.issueDate = issueDateCheck.error;
    else sanitized.issueDate = issueDateCheck.value;

    const credIdCheck = validateTextLength(data.credentialId, "Credential ID", {
      required: false,
      min: 2,
      max: 80
    });
    if (!credIdCheck.valid) errors.credentialId = credIdCheck.error;
    else sanitized.credentialId = credIdCheck.value;

    const credUrlCheck = validateSafeUrl(data.credentialUrl, "Credential verification URL", false);
    if (!credUrlCheck.valid) errors.credentialUrl = credUrlCheck.error;
    else sanitized.credentialUrl = credUrlCheck.value;

    const noteCheck = validateTextLength(data.notes, "Notes", {
      required: false,
      min: 2,
      max: 400
    });
    if (!noteCheck.valid) errors.notes = noteCheck.error;
    else sanitized.notes = noteCheck.value;

    return { valid: Object.keys(errors).length === 0, errors, sanitized };
  }

  function validateFacultyProfileUpdate(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const nameCheck = validatePersonName(data.fullName, "Full name");
    if (!nameCheck.valid) errors.fullName = nameCheck.error;
    else sanitized.fullName = nameCheck.value;

    if (normalizeText(data.phone) !== "") {
      const phoneCheck = validatePhone(data.phone, "Contact phone");
      if (!phoneCheck.valid) errors.phone = phoneCheck.error;
      else sanitized.phone = phoneCheck.value;
    } else {
      sanitized.phone = "";
    }

    const deptCheck = validateRoleTitle(data.department, "Department", 100);
    if (!deptCheck.valid) errors.department = deptCheck.error;
    else sanitized.department = deptCheck.value;

    const desigCheck = validateRoleTitle(data.designation, "Designation", 80);
    if (!desigCheck.valid) errors.designation = desigCheck.error;
    else sanitized.designation = desigCheck.value;

    const headlineCheck = validateTextLength(data.headline, "Academic headline", {
      required: false,
      min: 3,
      max: 160
    });
    if (!headlineCheck.valid) errors.headline = headlineCheck.error;
    else sanitized.headline = headlineCheck.value;

    const bioCheck = validateTextLength(data.bio, "Professional bio", {
      required: false,
      min: 10,
      max: 1500
    });
    if (!bioCheck.valid) errors.bio = bioCheck.error;
    else sanitized.bio = bioCheck.value;

    const expertiseCheck = validateTextLength(data.expertise, "Areas of expertise", {
      required: false,
      min: 3,
      max: 1000
    });
    if (!expertiseCheck.valid) errors.expertise = expertiseCheck.error;
    else sanitized.expertise = expertiseCheck.value;

    const availCheck = validateTextLength(data.availability, "Collaboration availability", {
      required: false,
      min: 2,
      max: 140
    });
    if (!availCheck.valid) errors.availability = availCheck.error;
    else sanitized.availability = availCheck.value;

    sanitized.subjectsTechnologies = parseTagList(data.subjectsTechnologies, 25);
    sanitized.researchInterests = parseTagList(data.researchInterests, 20);
    sanitized.collaborationInterests = parseTagList(data.collaborationInterests, 15);
    sanitized.preferredModes = parseTagList(data.preferredModes, 5);

    const linkedInCheck = validateSafeUrl(data.linkedinUrl, "LinkedIn or faculty profile URL", false);
    if (!linkedInCheck.valid) errors.linkedinUrl = linkedInCheck.error;
    else sanitized.linkedinUrl = linkedInCheck.value;

    const scholarCheck = validateSafeUrl(data.scholarUrl, "Google Scholar / ORCID URL", false);
    if (!scholarCheck.valid) errors.scholarUrl = scholarCheck.error;
    else sanitized.scholarUrl = scholarCheck.value;

    sanitized.shareContactWithPartners = Boolean(data.shareContactWithPartners);

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateCollaborationPayload(payload, options) {
    const opts = options || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    if (!opts.skipCompanyCheck) {
      const companyId = normalizeText(data.companyId);
      if (!companyId) errors.companyId = "Select an active, verified company.";
      else sanitized.companyId = companyId;
    }

    const typeCheck = validateRoleTitle(data.collaborationType, "Collaboration type", 80);
    if (!typeCheck.valid) errors.collaborationType = typeCheck.error;
    else sanitized.collaborationType = typeCheck.value;

    const titleCheck = validateRoleTitle(data.title, "Collaboration title", 180);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const descCheck = validateTextLength(data.description, "Description", {
      required: true,
      min: 15,
      max: 2000,
      requireLetters: true
    });
    if (!descCheck.valid) errors.description = descCheck.error;
    else sanitized.description = descCheck.value;

    const startCheck = validateShortDate(data.proposedStartDate, "Proposed start date", false);
    if (!startCheck.valid) errors.proposedStartDate = startCheck.error;
    else sanitized.proposedStartDate = startCheck.value;

    const endCheck = validateShortDate(data.proposedEndDate, "Proposed end date", false);
    if (!endCheck.valid) errors.proposedEndDate = endCheck.error;
    else sanitized.proposedEndDate = endCheck.value;

    if (
      sanitized.proposedStartDate &&
      sanitized.proposedEndDate &&
      sanitized.proposedEndDate < sanitized.proposedStartDate
    ) {
      errors.proposedEndDate = "Proposed end date cannot be earlier than the start date.";
    }

    const partCheck = validateTextLength(data.participantsNeeded, "Participants or audience", {
      required: false,
      min: 2,
      max: 255
    });
    if (!partCheck.valid) errors.participantsNeeded = partCheck.error;
    else sanitized.participantsNeeded = partCheck.value;

    const expCheck = validateTextLength(data.expertiseNeeded, "Expertise needed", {
      required: false,
      min: 2,
      max: 255
    });
    if (!expCheck.valid) errors.expertiseNeeded = expCheck.error;
    else sanitized.expertiseNeeded = expCheck.value;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateCompanyProfileUpdate(payload, options) {
    const opts = options || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    if (!opts.lockCompanyIdentity) {
      const compCheck = validateOrgName(data.companyName, "Company name");
      if (!compCheck.valid) errors.companyName = compCheck.error;
      else sanitized.companyName = compCheck.value;
    }

    const bizCheck = validateBusinessDetails(data.businessDetails);
    if (!bizCheck.valid) errors.businessDetails = bizCheck.error;
    else sanitized.businessDetails = bizCheck.value;

    const indCheck = validateTextLength(data.industry, "Industry", {
      required: false,
      min: 2,
      max: 120,
      requireLetters: true
    });
    if (!indCheck.valid) errors.industry = indCheck.error;
    else sanitized.industry = indCheck.value;

    const locCheck = validateTextLength(data.location, "Location", {
      required: false,
      min: 2,
      max: 160,
      requireLetters: true
    });
    if (!locCheck.valid) errors.location = locCheck.error;
    else sanitized.location = locCheck.value;

    const webCheck = validateSafeUrl(data.website, "Company website", false);
    if (!webCheck.valid) errors.website = webCheck.error;
    else sanitized.website = webCheck.value;

    const recNameCheck = validatePersonName(data.recruiterName, "Recruiter name");
    if (!recNameCheck.valid) errors.recruiterName = recNameCheck.error;
    else sanitized.recruiterName = recNameCheck.value;

    const recRoleCheck = validateRoleTitle(data.recruiterRole, "Recruiter role or title", 100);
    if (!recRoleCheck.valid) errors.recruiterRole = recRoleCheck.error;
    else sanitized.recruiterRole = recRoleCheck.value;

    const recPhoneCheck = validatePhone(data.recruiterPhone, "Recruiter contact phone");
    if (!recPhoneCheck.valid) errors.recruiterPhone = recPhoneCheck.error;
    else sanitized.recruiterPhone = recPhoneCheck.value;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateIsoDateField(value, label, required) {
    const clean = normalizeText(typeof value === "string" ? value : "");
    if (!clean) {
      return required
        ? { valid: false, value: null, error: `${label} is required.` }
        : { valid: true, value: null };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      return { valid: false, value: clean, error: `${label} must be in YYYY-MM-DD format.` };
    }
    const [y, m, d] = clean.split("-").map(Number);
    if (y < 1900 || y > 9999) {
      return { valid: false, value: clean, error: `${label} must include a valid 4-digit year (1900–9999).` };
    }
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() !== y ||
      dt.getUTCMonth() + 1 !== m ||
      dt.getUTCDate() !== d
    ) {
      return { valid: false, value: clean, error: `Enter a valid ${label.toLowerCase()}.` };
    }
    return { valid: true, value: clean };
  }

  function validateOpportunityPayload(payload, context) {
    const ctx = context || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const rawInstIds = Array.isArray(data.institutionIds)
      ? data.institutionIds
      : data.institutionId
        ? [data.institutionId]
        : [];
    const instIds = [...new Set(rawInstIds.map((x) => normalizeText(String(x || ""))).filter(Boolean))];
    if (!ctx.skipInstitutionCheck && instIds.length === 0) {
      errors.institutionIds = "Select at least one verified institution to submit this opportunity to.";
    } else {
      sanitized.institutionIds = instIds;
      sanitized.institutionId = instIds[0] || "";
    }

    const titleCheck = validateRoleTitle(data.title, "Opportunity title", 180);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const allowedTypes = Array.isArray(ctx.opportunityTypes) ? ctx.opportunityTypes : [];
    if (allowedTypes.length > 0) {
      const typeCheck = validateControlledOption(data.type, allowedTypes, "Opportunity type");
      if (!typeCheck.valid) errors.type = typeCheck.error;
      else sanitized.type = typeCheck.value;
    } else {
      const typeCheck = validateRoleTitle(data.type, "Opportunity type", 60);
      if (!typeCheck.valid) errors.type = typeCheck.error;
      else sanitized.type = typeCheck.value;
    }

    const descCheck = validateTextLength(data.description, "Description", {
      required: true,
      min: 20,
      max: 4000,
      requireLetters: true
    });
    if (!descCheck.valid) errors.description = descCheck.error;
    else sanitized.description = descCheck.value;

    const contactCheck = validateTextLength(data.companyContact, "Company contact", {
      required: false,
      min: 3,
      max: 180
    });
    if (!contactCheck.valid) errors.companyContact = contactCheck.error;
    else sanitized.companyContact = contactCheck.value;

    const allowedModes = Array.isArray(ctx.deliveryModes) ? ctx.deliveryModes : ["On-site", "Remote", "Hybrid"];
    const modeCheck = validateControlledOption(data.deliveryMode, allowedModes, "Delivery mode");
    if (!modeCheck.valid) errors.deliveryMode = modeCheck.error;
    else sanitized.deliveryMode = modeCheck.value;

    const locCheck = validateTextLength(data.location, "Location", {
      required: sanitized.deliveryMode === "On-site",
      min: 2,
      max: 160,
      requireLetters: true
    });
    if (!locCheck.valid) errors.location = locCheck.error;
    else sanitized.location = locCheck.value;

    const audList = Array.isArray(data.audience)
      ? data.audience.map((a) => normalizeText(String(a || "")).toLowerCase()).filter((a) => a === "student" || a === "faculty")
      : [];
    const uniqueAud = [...new Set(audList)];
    if (uniqueAud.length === 0) {
      errors.audience = "Select at least one intended audience (Students, Faculty, or both).";
    } else {
      sanitized.audience = uniqueAud;
    }

    const durCheck = validateTextLength(data.duration, "Duration", {
      required: false,
      min: 2,
      max: 80
    });
    if (!durCheck.valid) errors.duration = durCheck.error;
    else sanitized.duration = durCheck.value;

    const compCheck = validateTextLength(data.stipendOrSalary, "Compensation / stipend", {
      required: false,
      min: 2,
      max: 120
    });
    if (!compCheck.valid) errors.stipendOrSalary = compCheck.error;
    else sanitized.stipendOrSalary = compCheck.value;

    const profCheck = validateTextLength(data.expectedProficiency, "Expected skill proficiency", {
      required: false,
      min: 2,
      max: 80
    });
    if (!profCheck.valid) errors.expectedProficiency = profCheck.error;
    else sanitized.expectedProficiency = profCheck.value;

    const sdCheck = validateIsoDateField(data.startDate, "Start date", false);
    if (!sdCheck.valid) errors.startDate = sdCheck.error;
    else sanitized.startDate = sdCheck.value;

    const dlCheck = validateIsoDateField(data.deadline, "Application deadline", false);
    if (!dlCheck.valid) errors.deadline = dlCheck.error;
    else sanitized.deadline = dlCheck.value;

    if (
      sanitized.startDate &&
      sanitized.deadline &&
      sanitized.deadline > sanitized.startDate
    ) {
      // Allow deadline <= startDate or after startDate for rolling cohorts, so no hard block unless invalid
    }

    if (data.capacity !== undefined && data.capacity !== null && String(data.capacity).trim() !== "") {
      const capNum = Number(data.capacity);
      if (!Number.isInteger(capNum) || capNum < 1 || capNum > 100000) {
        errors.capacity = "Capacity must be a whole number between 1 and 100000.";
      } else {
        sanitized.capacity = capNum;
      }
    } else {
      sanitized.capacity = null;
    }

    sanitized.requiredSkills = parseTagList(data.requiredSkills, 25);
    sanitized.preferredSkills = parseTagList(data.preferredSkills, 25);
    sanitized.requiredDocuments = parseTagList(data.requiredDocuments, 15);

    const rawElig = data.eligibility && typeof data.eligibility === "object" ? data.eligibility : {};
    const elig = {
      allowedDepartments: parseTagList(rawElig.allowedDepartments, 30),
      allowedPrograms: parseTagList(rawElig.allowedPrograms, 20),
      allowedStudyYears: parseTagList(rawElig.allowedStudyYears, 15),
      allowedDesignations: parseTagList(rawElig.allowedDesignations, 15),
      backlogRule: normalizeText(rawElig.backlogRule || ""),
      experienceRequirements: normalizeText(rawElig.experienceRequirements || ""),
      preferredCriteria: normalizeText(rawElig.preferredCriteria || ""),
      notes: normalizeText(rawElig.notes || ""),
      requireVerifiedDocuments: Boolean(rawElig.requireVerifiedDocuments),
      requireExpertise: Boolean(rawElig.requireExpertise)
    };
    if (rawElig.minCgpa !== undefined && rawElig.minCgpa !== null && String(rawElig.minCgpa).trim() !== "") {
      const cgpa = Number(rawElig.minCgpa);
      if (Number.isNaN(cgpa) || cgpa < 0 || cgpa > 10) {
        errors.minCgpa = "Minimum CGPA must be between 0 and 10.";
      } else {
        elig.minCgpa = Math.round(cgpa * 100) / 100;
      }
    } else {
      elig.minCgpa = null;
    }
    sanitized.eligibility = elig;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateTrainingPayload(payload, context) {
    const ctx = context || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const rawInstIds = Array.isArray(data.institutionIds)
      ? data.institutionIds
      : data.institutionId
        ? [data.institutionId]
        : [];
    const instIds = [...new Set(rawInstIds.map((x) => normalizeText(String(x || ""))).filter(Boolean))];
    if (!ctx.skipInstitutionCheck && instIds.length === 0) {
      errors.institutionIds = "Select at least one verified institution to submit this training program to.";
    } else {
      sanitized.institutionIds = instIds;
      sanitized.institutionId = instIds[0] || "";
    }

    const titleCheck = validateRoleTitle(data.title, "Training title", 160);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const ptCheck = validateTextLength(data.programType, "Program category", {
      required: false,
      min: 2,
      max: 60
    });
    if (!ptCheck.valid) errors.programType = ptCheck.error;
    else sanitized.programType = ptCheck.value || "Course";

    const descCheck = validateTextLength(data.description, "Description", {
      required: true,
      min: 15,
      max: 4000,
      requireLetters: true
    });
    if (!descCheck.valid) errors.description = descCheck.error;
    else sanitized.description = descCheck.value;

    const allowedModes = Array.isArray(ctx.deliveryModes) ? ctx.deliveryModes : ["On-site", "Remote", "Hybrid"];
    const modeCheck = validateControlledOption(data.deliveryMode, allowedModes, "Delivery mode");
    if (!modeCheck.valid) errors.deliveryMode = modeCheck.error;
    else sanitized.deliveryMode = modeCheck.value;

    const locCheck = validateTextLength(data.location, "Location", {
      required: sanitized.deliveryMode === "On-site",
      min: 2,
      max: 160,
      requireLetters: true
    });
    if (!locCheck.valid) errors.location = locCheck.error;
    else sanitized.location = locCheck.value;

    const audList = Array.isArray(data.audience)
      ? data.audience.map((a) => normalizeText(String(a || "")).toLowerCase()).filter((a) => a === "student" || a === "faculty")
      : [];
    const uniqueAud = [...new Set(audList)];
    if (uniqueAud.length === 0) {
      errors.audience = "Select Students, Faculty, or both.";
    } else {
      sanitized.audience = uniqueAud;
    }

    sanitized.isPaid = Boolean(data.isPaid);
    if (sanitized.isPaid) {
      const priceNum = Number(data.price);
      if (Number.isNaN(priceNum) || priceNum <= 0 || priceNum > 99999999.99) {
        errors.price = "Paid training requires a fee greater than 0 and up to 99,999,999.99.";
      } else {
        sanitized.price = Math.round(priceNum * 100) / 100;
      }
    } else {
      sanitized.price = 0;
    }

    const curr = normalizeText(data.currency || "INR").toUpperCase() || "INR";
    if (!/^[A-Z]{3}$/.test(curr)) {
      errors.currency = "Currency must be a 3-letter ISO code (for example, INR or USD).";
    } else {
      sanitized.currency = curr;
    }

    if (data.capacity !== undefined && data.capacity !== null && String(data.capacity).trim() !== "") {
      const capNum = Number(data.capacity);
      if (!Number.isInteger(capNum) || capNum < 1 || capNum > 100000) {
        errors.capacity = "Capacity must be a whole number between 1 and 100000.";
      } else {
        sanitized.capacity = capNum;
      }
    } else {
      sanitized.capacity = null;
    }

    const sdCheck = validateIsoDateField(data.startDate, "Start date", false);
    if (!sdCheck.valid) errors.startDate = sdCheck.error;
    else sanitized.startDate = sdCheck.value;

    const edCheck = validateIsoDateField(data.endDate, "End date", false);
    if (!edCheck.valid) errors.endDate = edCheck.error;
    else sanitized.endDate = edCheck.value;

    if (sanitized.startDate && sanitized.endDate && sanitized.endDate < sanitized.startDate) {
      errors.endDate = "End date cannot be earlier than start date.";
    }

    const rdCheck = validateIsoDateField(data.registrationDeadline, "Registration deadline", false);
    if (!rdCheck.valid) errors.registrationDeadline = rdCheck.error;
    else sanitized.registrationDeadline = rdCheck.value;

    if (sanitized.registrationDeadline && sanitized.endDate && sanitized.registrationDeadline > sanitized.endDate) {
      errors.registrationDeadline = "Registration deadline cannot be later than the program end date.";
    }

    sanitized.topics = parseTagList(data.topics, 25);
    const durCheck = validateTextLength(data.duration, "Duration", { required: false, min: 1, max: 160 });
    if (!durCheck.valid) errors.duration = durCheck.error;
    else sanitized.duration = durCheck.value;

    const schedCheck = validateTextLength(data.scheduleText, "Schedule notes", { required: false, min: 1, max: 160 });
    if (!schedCheck.valid) errors.scheduleText = schedCheck.error;
    else sanitized.scheduleText = schedCheck.value;

    const feeIncCheck = validateTextLength(data.feeIncludes, "What the fee includes", { required: false, min: 1, max: 255 });
    if (!feeIncCheck.valid) errors.feeIncludes = feeIncCheck.error;
    else sanitized.feeIncludes = feeIncCheck.value;

    const payCheck = validateTextLength(data.paymentTerms, "Payment terms", { required: false, min: 1, max: 255 });
    if (!payCheck.valid) errors.paymentTerms = payCheck.error;
    else sanitized.paymentTerms = payCheck.value;

    const canCheck = validateTextLength(data.cancellationTerms, "Cancellation terms", { required: false, min: 1, max: 255 });
    if (!canCheck.valid) errors.cancellationTerms = canCheck.error;
    else sanitized.cancellationTerms = canCheck.value;

    const rawElig = data.eligibility && typeof data.eligibility === "object" ? data.eligibility : {};
    sanitized.eligibility = {
      allowedDepartments: parseTagList(rawElig.allowedDepartments, 30),
      allowedPrograms: parseTagList(rawElig.allowedPrograms, 20),
      allowedStudyYears: parseTagList(rawElig.allowedStudyYears, 15),
      allowedDesignations: parseTagList(rawElig.allowedDesignations, 15),
      notes: normalizeText(rawElig.notes || "")
    };

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateEventRepresentativePayload(payload) {
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const nameCheck = validatePersonName(data.name, "Representative name");
    if (!nameCheck.valid) errors.name = nameCheck.error;
    else sanitized.name = nameCheck.value;

    const titleCheck = validateRoleTitle(data.title, "Company position or title", 120);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const expCheck = validateTextLength(data.expertise, "Relevant expertise", {
      required: true,
      min: 3,
      max: 255,
      requireLetters: true
    });
    if (!expCheck.valid) errors.expertise = expCheck.error;
    else sanitized.expertise = expCheck.value;

    const experienceCheck = validateTextLength(data.experience, "Relevant experience", {
      required: true,
      min: 3,
      max: 255,
      requireLetters: true
    });
    if (!experienceCheck.valid) errors.experience = experienceCheck.error;
    else sanitized.experience = experienceCheck.value;

    const bioCheck = validateTextLength(data.biography, "Short professional biography", {
      required: true,
      min: 15,
      max: 1500,
      requireLetters: true
    });
    if (!bioCheck.valid) errors.biography = bioCheck.error;
    else sanitized.biography = bioCheck.value;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateEventRequestPayload(payload, context) {
    const ctx = context || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    const compId = normalizeText(data.companyId);
    if (!compId) errors.companyId = "Select an active, verified company.";
    else sanitized.companyId = compId;

    const allowedTypes = Array.isArray(ctx.eventTypes) ? ctx.eventTypes : [];
    if (allowedTypes.length > 0) {
      const typeCheck = validateControlledOption(data.eventType, allowedTypes, "Event type");
      if (!typeCheck.valid) errors.eventType = typeCheck.error;
      else sanitized.eventType = typeCheck.value;
    } else {
      const typeCheck = validateRoleTitle(data.eventType, "Event type", 60);
      if (!typeCheck.valid) errors.eventType = typeCheck.error;
      else sanitized.eventType = typeCheck.value;
    }

    const titleCheck = validateRoleTitle(data.title, "Event title", 180);
    if (!titleCheck.valid) errors.title = titleCheck.error;
    else sanitized.title = titleCheck.value;

    const topicCheck = validateRoleTitle(data.topic, "Event topic", 180);
    if (!topicCheck.valid) errors.topic = topicCheck.error;
    else sanitized.topic = topicCheck.value;

    const dateCheck = validateIsoDateField(data.eventDate, "Proposed date", true);
    if (!dateCheck.valid) errors.eventDate = dateCheck.error;
    else sanitized.eventDate = dateCheck.value;

    const startTime = normalizeText(data.startTime);
    if (!startTime || !/^\d{2}:\d{2}(:\d{2})?$/.test(startTime)) {
      errors.startTime = "Enter a valid start time (HH:MM).";
    } else {
      sanitized.startTime = startTime.slice(0, 5);
    }

    const endTime = normalizeText(data.endTime);
    if (!endTime || !/^\d{2}:\d{2}(:\d{2})?$/.test(endTime)) {
      errors.endTime = "Enter a valid end time (HH:MM).";
    } else {
      sanitized.endTime = endTime.slice(0, 5);
      if (sanitized.startTime && sanitized.endTime <= sanitized.startTime) {
        errors.endTime = "End time must be after start time.";
      }
    }

    const tzCheck = validateTextLength(data.timezone, "Time zone", {
      required: true,
      min: 2,
      max: 60,
      requireLetters: true
    });
    if (!tzCheck.valid) errors.timezone = tzCheck.error;
    else sanitized.timezone = tzCheck.value;

    const allowedModes = Array.isArray(ctx.deliveryModes) ? ctx.deliveryModes : ["On-site", "Remote", "Hybrid"];
    const modeCheck = validateControlledOption(data.deliveryMode, allowedModes, "Delivery mode");
    if (!modeCheck.valid) errors.deliveryMode = modeCheck.error;
    else sanitized.deliveryMode = modeCheck.value;

    const venueCheck = validateTextLength(data.venueOrAccess, "Venue / address or online access details", {
      required: true,
      min: 3,
      max: 500,
      requireLetters: true
    });
    if (!venueCheck.valid) errors.venueOrAccess = venueCheck.error;
    else sanitized.venueOrAccess = venueCheck.value;

    const descCheck = validateTextLength(data.description, "Event description", {
      required: true,
      min: 15,
      max: 2000,
      requireLetters: true
    });
    if (!descCheck.valid) errors.description = descCheck.error;
    else sanitized.description = descCheck.value;

    const audRaw = Array.isArray(data.audience) ? data.audience : ["student"];
    const audience = [...new Set(audRaw.map((a) => normalizeText(String(a || "")).toLowerCase()).filter((a) => a === "student" || a === "faculty"))];
    if (audience.length === 0) {
      errors.audience = "Select Students, Faculty, or both.";
    } else {
      sanitized.audience = audience;
    }

    const audLabelCheck = validateTextLength(data.intendedAudience, "Intended audience details", {
      required: true,
      min: 2,
      max: 160,
      requireLetters: true
    });
    if (!audLabelCheck.valid) errors.intendedAudience = audLabelCheck.error;
    else sanitized.intendedAudience = audLabelCheck.value;

    if (data.expectedParticipants === undefined || data.expectedParticipants === null || String(data.expectedParticipants).trim() === "") {
      errors.expectedParticipants = "Expected participant count is required.";
    } else {
      const cnt = Number(data.expectedParticipants);
      if (!Number.isInteger(cnt) || cnt < 1 || cnt > 100000) {
        errors.expectedParticipants = "Expected participant count must be a whole number between 1 and 100000.";
      } else {
        sanitized.expectedParticipants = cnt;
      }
    }

    if (data.capacity !== undefined && data.capacity !== null && String(data.capacity).trim() !== "") {
      const cap = Number(data.capacity);
      if (!Number.isInteger(cap) || cap < 1 || cap > 100000) {
        errors.capacity = "Capacity must be a whole number between 1 and 100000.";
      } else {
        sanitized.capacity = cap;
      }
    } else {
      sanitized.capacity = null;
    }

    const rdCheck = validateIsoDateField(data.registrationDeadline, "Registration deadline", false);
    if (!rdCheck.valid) errors.registrationDeadline = rdCheck.error;
    else sanitized.registrationDeadline = rdCheck.value;

    const facCheck = validateTextLength(data.facilitiesRequired, "Facilities or equipment requirements", {
      required: false,
      min: 2,
      max: 500
    });
    if (!facCheck.valid) errors.facilitiesRequired = facCheck.error;
    else sanitized.facilitiesRequired = facCheck.value;

    const coordNameCheck = validatePersonName(data.coordinatorName, "Coordinator name");
    if (!coordNameCheck.valid) errors.coordinatorName = coordNameCheck.error;
    else sanitized.coordinatorName = coordNameCheck.value;

    const coordEmailCheck = validateEmail(data.coordinatorEmail, "Coordinator email");
    if (!coordEmailCheck.valid) errors.coordinatorEmail = coordEmailCheck.error;
    else sanitized.coordinatorEmail = coordEmailCheck.value;

    const coordPhoneCheck = validatePhone(data.coordinatorPhone, "Coordinator phone");
    if (!coordPhoneCheck.valid) errors.coordinatorPhone = coordPhoneCheck.error;
    else sanitized.coordinatorPhone = coordPhoneCheck.value;

    const privCheck = validateTextLength(data.privateInstitutionNotes, "Internal notes", {
      required: false,
      min: 2,
      max: 1000
    });
    if (!privCheck.valid) errors.privateInstitutionNotes = privCheck.error;
    else sanitized.privateInstitutionNotes = privCheck.value;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  function validateInstituteProfileUpdate(payload, options) {
    const opts = options || {};
    const data = payload && typeof payload === "object" ? payload : {};
    const errors = {};
    const sanitized = {};

    if (!opts.lockInstitutionIdentity && Object.prototype.hasOwnProperty.call(data, "institutionName")) {
      const instCheck = validateOrgName(data.institutionName, "Institution name");
      if (!instCheck.valid) errors.institutionName = instCheck.error;
      else sanitized.institutionName = instCheck.value;
    }

    const nameCheck = validatePersonName(data.fullName, "Staff / coordinator name");
    if (!nameCheck.valid) errors.fullName = nameCheck.error;
    else sanitized.fullName = nameCheck.value;

    const phoneCheck = validatePhone(data.phone, "Contact phone");
    if (!phoneCheck.valid) errors.phone = phoneCheck.error;
    else sanitized.phone = phoneCheck.value;

    const contactCheck = validateTextLength(data.officeContact, "Office desk / contact details", {
      required: false,
      min: 2,
      max: 180
    });
    if (!contactCheck.valid) errors.officeContact = contactCheck.error;
    else sanitized.officeContact = contactCheck.value;

    const webCheck = validateSafeUrl(data.website, "Institution website", false);
    if (!webCheck.valid) errors.website = webCheck.error;
    else sanitized.website = webCheck.value;

    const cityCheck = validateTextLength(data.city, "City / campus location", {
      required: false,
      min: 2,
      max: 160,
      requireLetters: true
    });
    if (!cityCheck.valid) errors.city = cityCheck.error;
    else sanitized.city = cityCheck.value;

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      sanitized
    };
  }

  return {
    normalizeText,
    normalizeEmail,
    normalizePhone,
    normalizeRollNumber,
    validatePersonName,
    validateEmail,
    validatePhone,
    validateOrgName,
    validateRoleTitle,
    validateStudyYear,
    validateBusinessDetails,
    validateControlledOption,
    validateEnrollmentNumber,
    validatePassword,
    validateRegistrationPayload,
    validateSafeUrl,
    validateCalendarYear,
    validateShortDate,
    validateTextLength,
    parseTagList,
    validateStudentProfileUpdate,
    validateEducationEntry,
    validateExperienceOrProject,
    validateAchievementEntry,
    validateSkillCertificatePayload,
    validateFacultyProfileUpdate,
    validateCollaborationPayload,
    validateCompanyProfileUpdate,
    validateOpportunityPayload,
    validateTrainingPayload,
    validateEventRepresentativePayload,
    validateEventRequestPayload,
    validateInstituteProfileUpdate
  };
});
