"use strict";

const VERIFICATION_STATUSES = Object.freeze([
  "Pending verification",
  "Verified",
  "Needs correction",
  "Rejected"
]);

const PUBLIC_ROLES = Object.freeze(["student", "faculty", "company", "institution"]);

const ROLE_DEFINITIONS = Object.freeze({
  student: Object.freeze({
    code: "student",
    name: "Student",
    description: "Student building skills, certificates, applications, and portfolio",
    permissions: Object.freeze(["student.manage_portfolio"])
  }),
  faculty: Object.freeze({
    code: "faculty",
    name: "Faculty Member",
    description: "Faculty exploring approved programs and industry collaborations",
    permissions: Object.freeze(["faculty.manage_collaborations"])
  }),
  company: Object.freeze({
    code: "company",
    name: "Company Recruiter",
    description: "Industry partner submitting opportunities, training, and events",
    permissions: Object.freeze(["company.submit_posts"])
  }),
  institution: Object.freeze({
    code: "institution",
    name: "Institution Staff",
    description: "Academic institution verifying affiliations and routing approved offerings",
    permissions: Object.freeze(["institute.verify_members", "institute.review_posts"])
  }),
  admin: Object.freeze({
    code: "admin",
    name: "Platform Admin",
    description: "Authorized platform administrator managing verification, governance, and audit logs",
    permissions: Object.freeze(["auth.verify_institutes_companies", "admin.manage_governance"])
  })
});

const PERMISSION_DESCRIPTIONS = Object.freeze({
  "auth.verify_institutes_companies": "Verify or restrict institution and company accounts",
  "institute.verify_members": "Verify affiliated student and faculty accounts",
  "institute.review_posts": "Approve, return, or reject company opportunities and training",
  "company.submit_posts": "Submit opportunities and training programs to institutions",
  "student.manage_portfolio": "Manage student profile, certificates, applications, and portfolio",
  "faculty.manage_collaborations": "Initiate and respond to faculty-company collaborations",
  "admin.manage_governance": "View centralized summaries, manage access states, and view audit logs"
});

const STUDY_YEARS = Object.freeze([
  "First Year",
  "Second Year",
  "Third Year",
  "Fourth Year",
  "Fifth Year",
  "Postgraduate Year 1",
  "Postgraduate Year 2",
  "Doctoral / PhD"
]);

const DEFAULT_DEPARTMENTS = Object.freeze([
  "Computer Science & Engineering",
  "Information Technology",
  "Electronics & Communication Engineering",
  "Electrical Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Chemical Engineering",
  "Biotechnology",
  "Mathematics",
  "Physics",
  "Chemistry",
  "Management Studies",
  "Commerce & Economics",
  "Humanities & Social Sciences",
  "Design"
]);

const DEFAULT_COURSES = Object.freeze([
  "B.Tech / B.E.",
  "B.Sc",
  "B.Com",
  "B.A.",
  "BBA",
  "BCA",
  "B.Des",
  "M.Tech / M.E.",
  "M.Sc",
  "MBA",
  "MCA",
  "M.A.",
  "Ph.D.",
  "Diploma"
]);

const FACULTY_DESIGNATIONS = Object.freeze([
  "Professor",
  "Associate Professor",
  "Assistant Professor",
  "Lecturer",
  "Senior Lecturer",
  "Visiting Faculty",
  "Adjunct Faculty",
  "Research Professor",
  "Head of Department"
]);

const DOCUMENT_STATUSES = Object.freeze([
  "Uploaded",
  "Verification Pending",
  "Verified",
  "Action Required"
]);

const CERTIFICATE_STATUSES = Object.freeze([
  "Verification Pending",
  "Verified",
  "Action Required"
]);

const DOCUMENT_TYPES = Object.freeze([
  "Academic Transcript / Marksheet",
  "Enrollment / Bonafide Letter",
  "Government / Student ID",
  "Resume / CV",
  "Internship / Project Letter",
  "Other Supporting Document"
]);

const APPLICATION_STATUSES = Object.freeze([
  "Applied",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Selected",
  "Rejected"
]);

const OPPORTUNITY_TYPES = Object.freeze([
  "Job",
  "Internship",
  "Faculty Internship",
  "Apprenticeship",
  "Industrial Training",
  "FDP",
  "Training / Certification",
  "Workshop",
  "Seminar",
  "Project",
  "Research Project",
  "Consultancy",
  "Mentorship",
  "Live Industry Project"
]);

const DELIVERY_MODES = Object.freeze([
  "On-site",
  "Remote",
  "Hybrid"
]);

const EVENT_TYPES = Object.freeze([
  "Guest Lecture",
  "Workshop",
  "Seminar",
  "Technical Event",
  "Training Session",
  "Mentorship",
  "Innovation Challenge",
  "Live Project"
]);

const COLLABORATION_TYPES = Object.freeze([
  "FDP",
  "Training",
  "Workshop",
  "Seminar / Guest Lecture",
  "Research",
  "Consultancy",
  "Mentorship",
  "Live Industry Project"
]);

const FACULTY_COLLABORATION_INTERESTS = Object.freeze([
  "FDPs",
  "Industrial Training",
  "Workshops & Seminars",
  "Emerging-Technology Training",
  "Research Collaboration",
  "Consultancy",
  "Mentorship",
  "Live Industry Projects"
]);

const INTERNSHIP_PROGRESS_STATUSES = Object.freeze([
  "Active",
  "In Progress",
  "Milestone Review",
  "Completed",
  "Withdrawn"
]);

const TRAINING_CATEGORIES = Object.freeze([
  "Course",
  "Certification",
  "Workshop",
  "Mentorship",
  "FDP",
  "Industrial Training"
]);

const BACKLOG_RULES = Object.freeze([
  "No backlog restriction",
  "No active backlogs",
  "Up to 1 active backlog",
  "Up to 2 active backlogs"
]);

const PROFICIENCY_LEVELS = Object.freeze([
  "Foundational",
  "Intermediate",
  "Advanced",
  "Production / Research"
]);

const CURRENCIES = Object.freeze(["INR", "USD", "EUR", "GBP", "SGD"]);

const UPLOAD_CONFIG = Object.freeze({
  maxFileSizeBytes: 5 * 1024 * 1024,
  maxFileSizeLabel: "5 MB",
  allowedExtensions: [".pdf", ".png", ".jpg", ".jpeg"],
  allowedMimeTypes: ["application/pdf", "image/png", "image/jpeg"],
  description: "PDF, PNG, or JPG files up to 5 MB."
});

module.exports = {
  VERIFICATION_STATUSES,
  PUBLIC_ROLES,
  ROLE_DEFINITIONS,
  PERMISSION_DESCRIPTIONS,
  STUDY_YEARS,
  DEFAULT_DEPARTMENTS,
  DEFAULT_COURSES,
  FACULTY_DESIGNATIONS,
  DOCUMENT_STATUSES,
  CERTIFICATE_STATUSES,
  DOCUMENT_TYPES,
  APPLICATION_STATUSES,
  OPPORTUNITY_TYPES,
  DELIVERY_MODES,
  EVENT_TYPES,
  COLLABORATION_TYPES,
  FACULTY_COLLABORATION_INTERESTS,
  INTERNSHIP_PROGRESS_STATUSES,
  TRAINING_CATEGORIES,
  BACKLOG_RULES,
  PROFICIENCY_LEVELS,
  CURRENCIES,
  UPLOAD_CONFIG
};
