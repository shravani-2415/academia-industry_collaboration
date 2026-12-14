-- ============================================================================
-- Academia–Industry Collaboration Portal — MySQL 8.0 Schema
-- Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci
--
-- Usage:
--   CREATE DATABASE IF NOT EXISTS academia_collaboration
--     CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
--   USE academia_collaboration;
--   SOURCE database/schema.sql;
-- ============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. institutions
-- Stores academic institutions registered on the portal.
-- Only active, Platform Admin-verified institutions appear in registration
-- dropdowns for students and faculty.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS institutions (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  official_email VARCHAR(254) NOT NULL,
  office_contact VARCHAR(180) NULL,
  website VARCHAR(255) NULL,
  city VARCHAR(120) NULL,
  roll_number_rule_json JSON NULL,
  verification_status ENUM('Pending verification', 'Verified', 'Needs correction', 'Rejected') NOT NULL DEFAULT 'Pending verification',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  restricted_reason VARCHAR(500) NULL,
  created_by_user_id CHAR(36) NULL,
  last_reviewed_at DATETIME NULL,
  last_reviewed_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_institutions_name (name),
  KEY idx_institutions_active_status (is_active, verification_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. companies
-- Stores industry partners registered on the portal.
-- Verified by Platform Admin before posting opportunities or training.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS companies (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  official_email VARCHAR(254) NOT NULL,
  business_details TEXT NOT NULL,
  industry VARCHAR(120) NULL,
  location VARCHAR(160) NULL,
  website VARCHAR(255) NULL,
  verification_status ENUM('Pending verification', 'Verified', 'Needs correction', 'Rejected') NOT NULL DEFAULT 'Pending verification',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  restricted_reason VARCHAR(500) NULL,
  sharing_allow_institution_view TINYINT(1) NOT NULL DEFAULT 1,
  sharing_allow_faculty_contact TINYINT(1) NOT NULL DEFAULT 1,
  created_by_user_id CHAR(36) NULL,
  last_reviewed_at DATETIME NULL,
  last_reviewed_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_companies_active_status (is_active, verification_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. users
-- Central account credentials, role, organization affiliation, account status,
-- verification status, and role permissions. Passwords are stored only as
-- PHP password_hash() digests.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  role ENUM('student', 'faculty', 'company', 'institution', 'admin') NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NULL,
  phone VARCHAR(32) NULL,
  institution_id CHAR(36) NULL,
  company_id CHAR(36) NULL,
  recruiter_role VARCHAR(100) NULL,
  account_status ENUM('Active', 'Deactivated', 'Restricted') NOT NULL DEFAULT 'Active',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  verification_status ENUM('Pending verification', 'Verified', 'Needs correction', 'Rejected') NOT NULL DEFAULT 'Pending verification',
  restricted_reason VARCHAR(500) NULL,
  permissions_json JSON NULL,
  last_reviewed_at DATETIME NULL,
  last_reviewed_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, verification_status, account_status, is_active),
  KEY idx_users_institution (institution_id),
  KEY idx_users_company (company_id),
  CONSTRAINT fk_users_institution FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE SET NULL,
  CONSTRAINT fk_users_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. student_profiles
-- Student academic identity, roll/enrollment uniqueness per institution,
-- preferences, education, projects/experience, achievements, and portfolio
-- sharing configuration.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_profiles (
  user_id CHAR(36) PRIMARY KEY,
  institution_id CHAR(36) NOT NULL,
  department VARCHAR(120) NOT NULL,
  program VARCHAR(120) NOT NULL,
  study_year VARCHAR(60) NOT NULL,
  enrollment_number VARCHAR(40) NOT NULL,
  headline VARCHAR(160) NULL,
  bio TEXT NULL,
  city VARCHAR(120) NULL,
  availability VARCHAR(140) NULL,
  cgpa DECIMAL(4,2) NULL,
  interests_json JSON NULL,
  preferred_roles_json JSON NULL,
  preferred_modes_json JSON NULL,
  preferred_locations_json JSON NULL,
  github_url VARCHAR(255) NULL,
  linkedin_url VARCHAR(255) NULL,
  portfolio_visibility ENUM('private', 'institution', 'link') NOT NULL DEFAULT 'institution',
  portfolio_share_token VARCHAR(64) NULL,
  portfolio_settings_json JSON NULL,
  education_json JSON NULL,
  experience_json JSON NULL,
  achievements_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_student_inst_roll (institution_id, enrollment_number),
  UNIQUE KEY uq_student_portfolio_token (portfolio_share_token),
  CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sp_institution FOREIGN KEY (institution_id) REFERENCES institutions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. faculty_profiles
-- Faculty academic identity (institution, department, designation — no Faculty
-- ID or employee ID), expertise, collaboration interests, and sharing flags.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS faculty_profiles (
  user_id CHAR(36) PRIMARY KEY,
  institution_id CHAR(36) NOT NULL,
  department VARCHAR(120) NOT NULL,
  designation VARCHAR(100) NOT NULL,
  expertise_json JSON NULL,
  technologies_json JSON NULL,
  collaboration_interests_json JSON NULL,
  availability VARCHAR(160) NULL,
  bio TEXT NULL,
  share_profile_with_companies TINYINT(1) NOT NULL DEFAULT 1,
  share_contact_with_partners TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fp_institution (institution_id),
  CONSTRAINT fk_fp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fp_institution FOREIGN KEY (institution_id) REFERENCES institutions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. institution_staff_profiles
-- Authorized staff profile linked to an institution account.
-- Office/designation fields are optional profile attributes, not required at
-- registration.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS institution_staff_profiles (
  user_id CHAR(36) PRIMARY KEY,
  institution_id CHAR(36) NOT NULL,
  office VARCHAR(180) NULL,
  designation VARCHAR(100) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_isp_institution (institution_id),
  CONSTRAINT fk_isp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_isp_institution FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. certificates
-- Stores uploaded skill certificate files, metadata, and institutional
-- verification statuses (Verification Pending, Verified, Action Required).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS certificates (
  id CHAR(36) PRIMARY KEY,
  student_user_id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  issuer VARCHAR(160) NOT NULL,
  issue_date VARCHAR(20) NOT NULL,
  credential_id VARCHAR(120) NULL,
  credential_url VARCHAR(255) NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  storage_path VARCHAR(255) NOT NULL,
  verification_status ENUM('Verification Pending', 'Verified', 'Action Required') NOT NULL DEFAULT 'Verification Pending',
  action_reason VARCHAR(500) NULL,
  reviewed_by_user_id CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_cert_student_status (student_user_id, verification_status),
  CONSTRAINT fk_cert_student FOREIGN KEY (student_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_cert_reviewer FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 8. student_skills
-- Stores student skills. Each skill MUST reference a valid certificate record
-- via certificate_id (NOT NULL).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_skills (
  id CHAR(36) PRIMARY KEY,
  student_user_id CHAR(36) NOT NULL,
  certificate_id CHAR(36) NOT NULL,
  skill_name VARCHAR(100) NOT NULL,
  proficiency_level VARCHAR(60) NOT NULL DEFAULT 'Foundational',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_skill_certificate (certificate_id),
  KEY idx_skill_student (student_user_id),
  CONSTRAINT fk_skill_student FOREIGN KEY (student_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_skill_certificate FOREIGN KEY (certificate_id) REFERENCES certificates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. student_documents
-- Stores student academic/career documents (resume, transcripts, ID, etc.)
-- needed for mandatory application checks and institutional verification.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_documents (
  id CHAR(36) PRIMARY KEY,
  student_user_id CHAR(36) NOT NULL,
  document_type VARCHAR(100) NOT NULL,
  title VARCHAR(160) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  storage_path VARCHAR(255) NOT NULL,
  status ENUM('Uploaded', 'Verification Pending', 'Verified', 'Action Required') NOT NULL DEFAULT 'Uploaded',
  action_reason VARCHAR(500) NULL,
  reviewed_by_user_id CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_sdoc_student_status (student_user_id, status),
  CONSTRAINT fk_sdoc_student FOREIGN KEY (student_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sdoc_reviewer FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. opportunities
-- Stores company-created opportunities (jobs, internships, apprenticeships,
-- projects, faculty internships, research, consultancy, mentorship) and
-- company-created training offerings (courses, certifications, workshops,
-- FDPs, industrial training).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS opportunities (
  id CHAR(36) PRIMARY KEY,
  company_id CHAR(36) NOT NULL,
  created_by_user_id CHAR(36) NOT NULL,
  record_kind ENUM('opportunity', 'training') NOT NULL DEFAULT 'opportunity',
  type VARCHAR(60) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  audience ENUM('Students', 'Faculty', 'Both') NOT NULL DEFAULT 'Students',
  skills_json JSON NULL,
  mandatory_eligibility_json JSON NULL,
  preferred_eligibility_json JSON NULL,
  required_documents_json JSON NULL,
  start_date DATE NULL,
  end_date DATE NULL,
  deadline DATE NULL,
  delivery_mode VARCHAR(40) NOT NULL DEFAULT 'On-site',
  location VARCHAR(160) NULL,
  stipend_or_compensation VARCHAR(120) NULL,
  capacity INT UNSIGNED NULL,
  is_paid TINYINT(1) NOT NULL DEFAULT 0,
  fee_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  currency VARCHAR(10) NULL,
  fee_includes VARCHAR(255) NULL,
  payment_terms VARCHAR(255) NULL,
  cancellation_terms VARCHAR(255) NULL,
  schedule_text VARCHAR(160) NULL,
  status ENUM('Active', 'Paused', 'Closed', 'Expired', 'Withdrawn') NOT NULL DEFAULT 'Active',
  material_version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_opp_company_kind (company_id, record_kind, status),
  KEY idx_opp_deadline (deadline, status),
  CONSTRAINT fk_opp_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_opp_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 11. opportunity_reviews
-- Connects company opportunities/trainings to each reviewing institution and
-- stores the institution's approval decision, reason, and routed target
-- audience (Students / Faculty / Both + department/course/year filters).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS opportunity_reviews (
  id CHAR(36) PRIMARY KEY,
  opportunity_id CHAR(36) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  decision ENUM('Pending', 'Approved', 'Returned for Edits', 'Rejected') NOT NULL DEFAULT 'Pending',
  decision_reason VARCHAR(500) NULL,
  target_audience ENUM('Students', 'Faculty', 'Both') NOT NULL DEFAULT 'Students',
  target_departments_json JSON NULL,
  target_courses_json JSON NULL,
  target_years_json JSON NULL,
  assigned_staff_user_id CHAR(36) NULL,
  reviewed_by_user_id CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  review_version INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_opp_review_inst (opportunity_id, institution_id),
  KEY idx_opp_review_lookup (institution_id, decision, target_audience),
  CONSTRAINT fk_or_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_or_institution FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
  CONSTRAINT fk_or_assigned FOREIGN KEY (assigned_staff_user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_or_reviewer FOREIGN KEY (reviewed_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 12. applications
-- Stores student (and faculty) applications referencing the opportunity,
-- applicant account, and relevant institution review record.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
  id CHAR(36) PRIMARY KEY,
  opportunity_id CHAR(36) NOT NULL,
  opportunity_review_id CHAR(36) NOT NULL,
  applicant_user_id CHAR(36) NOT NULL,
  applicant_role ENUM('student', 'faculty') NOT NULL DEFAULT 'student',
  institution_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  status ENUM('Applied', 'Under Review', 'Shortlisted', 'Interview', 'Selected', 'Rejected') NOT NULL DEFAULT 'Applied',
  cover_note TEXT NULL,
  shared_document_ids_json JSON NULL,
  eligibility_snapshot_json JSON NULL,
  recruiter_notes TEXT NULL,
  follow_up_requested_at DATETIME NULL,
  follow_up_note VARCHAR(500) NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_app_unique_applicant (opportunity_id, applicant_user_id),
  KEY idx_app_inst_status (institution_id, status),
  KEY idx_app_company_status (company_id, status),
  KEY idx_app_user (applicant_user_id),
  CONSTRAINT fk_app_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_review FOREIGN KEY (opportunity_review_id) REFERENCES opportunity_reviews(id),
  CONSTRAINT fk_app_applicant FOREIGN KEY (applicant_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_institution FOREIGN KEY (institution_id) REFERENCES institutions(id),
  CONSTRAINT fk_app_company FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 13. application_status_history
-- Chronological audit trail of recruiter-updated application stages.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS application_status_history (
  id CHAR(36) PRIMARY KEY,
  application_id CHAR(36) NOT NULL,
  status ENUM('Applied', 'Under Review', 'Shortlisted', 'Interview', 'Selected', 'Rejected') NOT NULL,
  note VARCHAR(500) NULL,
  updated_by_user_id CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ash_app (application_id, created_at),
  CONSTRAINT fk_ash_application FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
  CONSTRAINT fk_ash_actor FOREIGN KEY (updated_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 14. training_registrations
-- Tracks student and faculty registrations in approved training programs
-- (enforcing capacity limits in transactional updates).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS training_registrations (
  id CHAR(36) PRIMARY KEY,
  opportunity_id CHAR(36) NOT NULL,
  opportunity_review_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  user_role ENUM('student', 'faculty') NOT NULL,
  institution_id CHAR(36) NOT NULL,
  status ENUM('Registered', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Registered',
  completion_note VARCHAR(500) NULL,
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_tr_opp_user (opportunity_id, user_id),
  KEY idx_tr_opp_status (opportunity_id, status),
  KEY idx_tr_user (user_id, status),
  CONSTRAINT fk_tr_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_tr_review FOREIGN KEY (opportunity_review_id) REFERENCES opportunity_reviews(id),
  CONSTRAINT fk_tr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_tr_institution FOREIGN KEY (institution_id) REFERENCES institutions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 15. internship_records
-- Shared source of truth for active/completed internships: dates, mentor
-- details, progress milestones, mentor feedback, and completion records.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS internship_records (
  id CHAR(36) PRIMARY KEY,
  application_id CHAR(36) NULL,
  opportunity_id CHAR(36) NOT NULL,
  student_user_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  delivery_mode VARCHAR(40) NULL,
  location VARCHAR(160) NULL,
  start_date DATE NULL,
  end_date DATE NULL,
  mentor_name VARCHAR(120) NULL,
  mentor_title VARCHAR(120) NULL,
  mentor_contact_authorized VARCHAR(180) NULL,
  progress_status ENUM('Active', 'In Progress', 'Milestone Review', 'Completed', 'Withdrawn') NOT NULL DEFAULT 'Active',
  milestones_json JSON NULL,
  mentor_feedback_json JSON NULL,
  completion_summary TEXT NULL,
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ir_application (application_id),
  KEY idx_ir_student (student_user_id, progress_status),
  KEY idx_ir_company (company_id, progress_status),
  KEY idx_ir_institution (institution_id, progress_status),
  CONSTRAINT fk_ir_application FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL,
  CONSTRAINT fk_ir_opportunity FOREIGN KEY (opportunity_id) REFERENCES opportunities(id),
  CONSTRAINT fk_ir_student FOREIGN KEY (student_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ir_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_ir_institution FOREIGN KEY (institution_id) REFERENCES institutions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 16. institution_event_requests
-- Stores institution-initiated guest lecture / workshop / seminar requests to
-- companies, including company response status and notes on the same record.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS institution_event_requests (
  id CHAR(36) PRIMARY KEY,
  institution_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  created_by_user_id CHAR(36) NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  title VARCHAR(160) NOT NULL,
  topic VARCHAR(200) NOT NULL,
  event_date DATE NOT NULL,
  event_time VARCHAR(20) NOT NULL,
  timezone VARCHAR(64) NOT NULL,
  venue_or_mode VARCHAR(60) NOT NULL,
  location_or_link VARCHAR(255) NULL,
  intended_audience ENUM('Students', 'Faculty', 'Both') NOT NULL DEFAULT 'Students',
  target_departments_json JSON NULL,
  expected_participants INT UNSIGNED NOT NULL,
  capacity INT UNSIGNED NULL,
  registration_deadline DATE NULL,
  description TEXT NOT NULL,
  facilities_needs TEXT NULL,
  coordinator_name VARCHAR(120) NOT NULL,
  coordinator_email VARCHAR(254) NOT NULL,
  coordinator_phone VARCHAR(32) NOT NULL,
  response_status ENUM('Pending', 'Accepted', 'Rejected', 'Clarification Requested') NOT NULL DEFAULT 'Pending',
  company_response_note TEXT NULL,
  clarification_note TEXT NULL,
  responded_by_user_id CHAR(36) NULL,
  responded_at DATETIME NULL,
  status_history_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_ier_inst_status (institution_id, response_status),
  KEY idx_ier_company_status (company_id, response_status),
  CONSTRAINT fk_ier_institution FOREIGN KEY (institution_id) REFERENCES institutions(id),
  CONSTRAINT fk_ier_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_ier_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id),
  CONSTRAINT fk_ier_responder FOREIGN KEY (responded_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 17. event_representatives
-- Stores company-assigned representative details for accepted institution
-- event requests (name, position/title, expertise, experience, biography).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_representatives (
  id CHAR(36) PRIMARY KEY,
  event_request_id CHAR(36) NOT NULL,
  representative_name VARCHAR(120) NOT NULL,
  position_title VARCHAR(120) NOT NULL,
  expertise VARCHAR(255) NOT NULL,
  experience VARCHAR(120) NOT NULL,
  biography TEXT NOT NULL,
  assigned_by_user_id CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ev_rep_request (event_request_id),
  CONSTRAINT fk_ev_rep_request FOREIGN KEY (event_request_id) REFERENCES institution_event_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_ev_rep_actor FOREIGN KEY (assigned_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 18. event_registrations
-- Stores student and faculty registrations/interest for accepted campus events.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_registrations (
  id CHAR(36) PRIMARY KEY,
  event_request_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  user_role ENUM('student', 'faculty') NOT NULL,
  status ENUM('Registered', 'Interested', 'Cancelled') NOT NULL DEFAULT 'Registered',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ev_reg_user (event_request_id, user_id),
  CONSTRAINT fk_ev_reg_request FOREIGN KEY (event_request_id) REFERENCES institution_event_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_ev_reg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 19. faculty_collaborations
-- Stores bidirectional Faculty <-> Company collaboration requests, current
-- status, progress updates, feedback, and chronological status history.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS faculty_collaborations (
  id CHAR(36) PRIMARY KEY,
  initiated_by ENUM('faculty', 'company') NOT NULL,
  faculty_user_id CHAR(36) NOT NULL,
  company_id CHAR(36) NOT NULL,
  institution_id CHAR(36) NOT NULL,
  collaboration_type VARCHAR(80) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  proposed_timeline VARCHAR(160) NULL,
  expected_outcomes TEXT NULL,
  status ENUM('Pending', 'Accepted', 'Rejected', 'Clarification Requested', 'Active', 'Completed') NOT NULL DEFAULT 'Pending',
  last_response_note TEXT NULL,
  progress_notes TEXT NULL,
  status_history_json JSON NULL,
  feedback_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fc_faculty (faculty_user_id, status),
  KEY idx_fc_company (company_id, status),
  KEY idx_fc_institution (institution_id, status),
  CONSTRAINT fk_fc_faculty FOREIGN KEY (faculty_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fc_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE,
  CONSTRAINT fk_fc_institution FOREIGN KEY (institution_id) REFERENCES institutions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 20. notifications
-- Per-user notifications across all portal workflows.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  type VARCHAR(60) NOT NULL,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  target_module VARCHAR(40) NULL,
  target_view VARCHAR(60) NULL,
  target_id CHAR(36) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notif_user_read (user_id, is_read, created_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 21. audit_logs
-- Immutable log of verification decisions, account state changes, role/
-- permission updates, opportunity interventions, and security events.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) PRIMARY KEY,
  actor_user_id CHAR(36) NULL,
  actor_role VARCHAR(30) NULL,
  actor_name VARCHAR(160) NULL,
  action VARCHAR(100) NOT NULL,
  target_type VARCHAR(60) NOT NULL,
  target_id CHAR(36) NULL,
  target_label VARCHAR(200) NULL,
  institution_id CHAR(36) NULL,
  company_id CHAR(36) NULL,
  reason VARCHAR(500) NULL,
  result VARCHAR(40) NOT NULL DEFAULT 'success',
  metadata_json JSON NULL,
  ip_address VARCHAR(45) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_action_date (action, created_at),
  KEY idx_audit_target (target_type, target_id),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 22. verification_history
-- Records organization and member verification decisions with actor and date.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS verification_history (
  id CHAR(36) PRIMARY KEY,
  target_type ENUM('institute', 'company', 'student', 'faculty') NOT NULL,
  target_id CHAR(36) NOT NULL,
  target_user_id CHAR(36) NULL,
  target_name VARCHAR(180) NOT NULL,
  institution_id CHAR(36) NULL,
  outcome ENUM('Pending verification', 'Verified', 'Needs correction', 'Rejected') NOT NULL,
  reason VARCHAR(500) NOT NULL,
  decided_by_user_id CHAR(36) NULL,
  decided_by_name VARCHAR(160) NOT NULL,
  decided_by_role VARCHAR(30) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_vh_target (target_type, target_id, created_at),
  KEY idx_vh_inst (institution_id, created_at),
  CONSTRAINT fk_vh_actor FOREIGN KEY (decided_by_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 23. user_sessions
-- Server-side authenticated sessions and CSRF tokens stored in MySQL.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_sessions (
  token CHAR(64) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  csrf_token CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_session_user (user_id),
  KEY idx_session_expires (expires_at),
  CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 24. account_action_tokens
-- Single-use, expiring SHA-256 hashed tokens for email change verification.
-- Plaintext tokens are never persisted in MySQL.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_action_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  action_type ENUM('email_change') NOT NULL DEFAULT 'email_change',
  token_hash CHAR(64) NOT NULL,
  target_email VARCHAR(254) NULL,
  status ENUM('Pending', 'Completed', 'Failed', 'Cancelled', 'Expired') NOT NULL DEFAULT 'Pending',
  status_detail VARCHAR(255) NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_account_action_token_hash (token_hash),
  KEY idx_account_action_user_type (user_id, action_type, created_at),
  KEY idx_account_action_expires (expires_at),
  CONSTRAINT fk_aat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
