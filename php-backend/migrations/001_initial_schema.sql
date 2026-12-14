-- Academia-Industry Collaboration Portal — MySQL 8.0 Initial Schema
-- Engine: InnoDB, Charset: utf8mb4

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(80) PRIMARY KEY,
  applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  code VARCHAR(24) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  code VARCHAR(80) PRIMARY KEY,
  description VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code VARCHAR(24) NOT NULL,
  permission_code VARCHAR(80) NOT NULL,
  PRIMARY KEY (role_code, permission_code),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_code) REFERENCES roles(code) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_code) REFERENCES permissions(code) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO roles (code, name, description) VALUES
  ('student', 'Student', 'Student building skills, certificates, applications, and portfolio'),
  ('faculty', 'Faculty Member', 'Faculty exploring approved programs and industry collaborations'),
  ('company', 'Company Recruiter', 'Industry partner submitting opportunities, training, and events'),
  ('institution', 'Institution Staff', 'Academic institution verifying affiliations and routing approved offerings'),
  ('admin', 'Platform Admin', 'Authorized platform administrator managing verification, governance, and audit logs');

INSERT IGNORE INTO permissions (code, description) VALUES
  ('auth.verify_institutes_companies', 'Verify or restrict institution and company accounts'),
  ('institute.verify_members', 'Verify affiliated student and faculty accounts'),
  ('institute.review_posts', 'Approve, return, or reject company opportunities and training'),
  ('company.submit_posts', 'Submit opportunities and training programs to institutions'),
  ('student.manage_portfolio', 'Manage student profile, certificates, applications, and portfolio'),
  ('faculty.manage_collaborations', 'Initiate and respond to faculty-company collaborations'),
  ('admin.manage_governance', 'View centralized summaries, manage access states, and view audit logs');

INSERT IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('admin', 'auth.verify_institutes_companies'),
  ('admin', 'admin.manage_governance'),
  ('institution', 'institute.verify_members'),
  ('institution', 'institute.review_posts'),
  ('company', 'company.submit_posts'),
  ('student', 'student.manage_portfolio'),
  ('faculty', 'faculty.manage_collaborations');

CREATE TABLE IF NOT EXISTS users (
  id CHAR(40) PRIMARY KEY,
  role VARCHAR(24) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NULL,
  phone VARCHAR(32) NULL,
  verification_status ENUM('Pending verification','Verified','Needs correction','Rejected') NOT NULL DEFAULT 'Pending verification',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  restricted_reason VARCHAR(500) NULL,
  last_reviewed_at DATETIME NULL,
  last_reviewed_by CHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role_status (role, verification_status, is_active),
  CONSTRAINT fk_users_role FOREIGN KEY (role) REFERENCES roles(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS institutes (
  id CHAR(40) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  official_email VARCHAR(254) NOT NULL,
  office_contact VARCHAR(160) NULL,
  roll_number_rule_json JSON NULL,
  verification_status ENUM('Pending verification','Verified','Needs correction','Rejected') NOT NULL DEFAULT 'Pending verification',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_user_id CHAR(40) NULL,
  last_reviewed_at DATETIME NULL,
  last_reviewed_by CHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_institutes_name (name),
  KEY idx_institutes_active_status (is_active, verification_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS companies (
  id CHAR(40) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  official_email VARCHAR(254) NOT NULL,
  business_details TEXT NOT NULL,
  website VARCHAR(255) NULL,
  verification_status ENUM('Pending verification','Verified','Needs correction','Rejected') NOT NULL DEFAULT 'Pending verification',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_user_id CHAR(40) NULL,
  last_reviewed_at DATETIME NULL,
  last_reviewed_by CHAR(40) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_companies_active_status (is_active, verification_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS student_profiles (
  user_id CHAR(40) PRIMARY KEY,
  institution_id CHAR(40) NOT NULL,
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
  preferred_locations_json JSON NULL,
  preferred_modes_json JSON NULL,
  linkedin_url VARCHAR(255) NULL,
  github_url VARCHAR(255) NULL,
  education_json JSON NULL,
  experience_projects_json JSON NULL,
  achievements_json JSON NULL,
  portfolio_visibility ENUM('private','institution','link') NOT NULL DEFAULT 'institution',
  portfolio_share_token VARCHAR(64) NULL,
  portfolio_settings_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_student_inst_roll (institution_id, enrollment_number),
  UNIQUE KEY uq_student_portfolio_token (portfolio_share_token),
  KEY idx_student_inst (institution_id),
  CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sp_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faculty_profiles (
  user_id CHAR(40) PRIMARY KEY,
  institution_id CHAR(40) NOT NULL,
  department VARCHAR(120) NOT NULL,
  designation VARCHAR(100) NOT NULL,
  expertise TEXT NULL,
  research_interests_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_faculty_inst (institution_id),
  CONSTRAINT fk_fp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fp_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS company_recruiters (
  user_id CHAR(40) PRIMARY KEY,
  company_id CHAR(40) NOT NULL,
  recruiter_name VARCHAR(120) NOT NULL,
  recruiter_role VARCHAR(100) NOT NULL,
  recruiter_phone VARCHAR(32) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_recruiter_company (company_id),
  CONSTRAINT fk_cr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_cr_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS institution_staff (
  user_id CHAR(40) PRIMARY KEY,
  institution_id CHAR(40) NOT NULL,
  office_details VARCHAR(180) NULL,
  staff_designation VARCHAR(100) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_staff_inst (institution_id),
  CONSTRAINT fk_is_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_is_inst FOREIGN KEY (institution_id) REFERENCES institutes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roster_records (
  id CHAR(40) PRIMARY KEY,
  institution_id CHAR(40) NOT NULL,
  role ENUM('student','faculty') NOT NULL,
  enrollment_number VARCHAR(40) NULL,
  full_name VARCHAR(120) NOT NULL,
  department VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_roster_inst_role (institution_id, role),
  CONSTRAINT fk_rr_inst FOREIGN KEY (institution_id) REFERENCES institutes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS verification_history (
  id CHAR(40) PRIMARY KEY,
  target_type VARCHAR(32) NOT NULL,
  target_id CHAR(40) NOT NULL,
  target_user_id CHAR(40) NULL,
  target_name VARCHAR(160) NOT NULL,
  institution_id CHAR(40) NULL,
  outcome VARCHAR(40) NOT NULL,
  reason TEXT NOT NULL,
  decided_by_user_id CHAR(40) NOT NULL,
  decided_by_name VARCHAR(160) NOT NULL,
  decided_by_role VARCHAR(24) NOT NULL,
  decided_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_vh_target_user (target_user_id),
  KEY idx_vh_inst (institution_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS student_documents (
  id CHAR(40) PRIMARY KEY,
  student_id CHAR(40) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  document_type VARCHAR(120) NOT NULL,
  title VARCHAR(140) NOT NULL,
  notes VARCHAR(500) NULL,
  file_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  status ENUM('Uploaded','Verification Pending','Verified','Action Required') NOT NULL DEFAULT 'Uploaded',
  action_reason VARCHAR(500) NULL,
  reviewed_by_user_id CHAR(40) NULL,
  reviewed_at DATETIME NULL,
  uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_sdoc_student (student_id),
  KEY idx_sdoc_inst_status (institution_id, status),
  CONSTRAINT fk_sdoc_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sdoc_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS student_skills (
  id CHAR(40) PRIMARY KEY,
  student_id CHAR(40) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  skill_name VARCHAR(100) NOT NULL,
  certificate_title VARCHAR(140) NOT NULL,
  issuer VARCHAR(140) NOT NULL,
  issue_date VARCHAR(20) NOT NULL,
  credential_id VARCHAR(100) NULL,
  credential_url VARCHAR(255) NULL,
  notes VARCHAR(500) NULL,
  certificate_file_name VARCHAR(255) NOT NULL,
  certificate_stored_name VARCHAR(255) NOT NULL,
  certificate_mime_type VARCHAR(100) NOT NULL,
  certificate_size_bytes INT UNSIGNED NOT NULL,
  verification_status ENUM('Verification Pending','Verified','Action Required') NOT NULL DEFAULT 'Verification Pending',
  action_reason VARCHAR(500) NULL,
  reviewed_by_user_id CHAR(40) NULL,
  reviewed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_sskill_student (student_id),
  KEY idx_sskill_inst_status (institution_id, verification_status),
  CONSTRAINT fk_sskill_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_sskill_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS opportunities (
  id CHAR(40) PRIMARY KEY,
  company_id CHAR(40) NOT NULL,
  company_name VARCHAR(160) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  created_by_user_id CHAR(40) NOT NULL,
  title VARCHAR(180) NOT NULL,
  type VARCHAR(60) NOT NULL,
  description TEXT NOT NULL,
  audience_json JSON NOT NULL,
  required_skills_json JSON NULL,
  preferred_skills_json JSON NULL,
  eligibility_json JSON NULL,
  required_documents_json JSON NULL,
  delivery_mode VARCHAR(40) NOT NULL,
  location VARCHAR(160) NULL,
  duration VARCHAR(80) NULL,
  stipend_or_salary VARCHAR(120) NULL,
  start_date DATE NULL,
  deadline DATE NULL,
  capacity INT UNSIGNED NULL,
  institution_approval_status ENUM('Draft','Pending','Approved','Returned','Rejected') NOT NULL DEFAULT 'Draft',
  review_reason TEXT NULL,
  reviewed_by_user_id CHAR(40) NULL,
  approved_at DATETIME NULL,
  status ENUM('Draft','Active','Paused','Withdrawn','Expired','Closed') NOT NULL DEFAULT 'Draft',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_opp_inst_approval (institution_id, institution_approval_status, is_active),
  KEY idx_opp_company (company_id),
  CONSTRAINT fk_opp_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_opp_inst FOREIGN KEY (institution_id) REFERENCES institutes(id),
  CONSTRAINT fk_opp_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS applications (
  id CHAR(40) PRIMARY KEY,
  opportunity_id CHAR(40) NOT NULL,
  student_id CHAR(40) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  cover_note TEXT NULL,
  shared_document_ids_json JSON NULL,
  status ENUM('Applied','Under Review','Shortlisted','Interview','Selected','Rejected') NOT NULL DEFAULT 'Applied',
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_app_opp_student (opportunity_id, student_id),
  KEY idx_app_student (student_id),
  KEY idx_app_company (company_id, status),
  KEY idx_app_inst (institution_id),
  CONSTRAINT fk_app_opp FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_inst FOREIGN KEY (institution_id) REFERENCES institutes(id),
  CONSTRAINT fk_app_company FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS application_status_history (
  id CHAR(40) PRIMARY KEY,
  application_id CHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL,
  note TEXT NULL,
  actor_user_id CHAR(40) NOT NULL,
  actor_role VARCHAR(24) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ash_app (application_id),
  CONSTRAINT fk_ash_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS internships (
  id CHAR(40) PRIMARY KEY,
  application_id CHAR(40) NULL,
  opportunity_id CHAR(40) NULL,
  student_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  title VARCHAR(180) NOT NULL,
  delivery_mode VARCHAR(40) NOT NULL,
  location VARCHAR(160) NULL,
  start_date DATE NULL,
  end_date DATE NULL,
  mentor_name VARCHAR(120) NULL,
  mentor_title VARCHAR(120) NULL,
  mentor_contact_authorized VARCHAR(180) NULL,
  progress_status ENUM('Active','In Progress','Milestone Review','Completed','Withdrawn') NOT NULL DEFAULT 'Active',
  milestones_json JSON NULL,
  completion_summary TEXT NULL,
  completed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_int_student (student_id),
  KEY idx_int_company (company_id),
  KEY idx_int_inst (institution_id),
  CONSTRAINT fk_int_app FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE SET NULL,
  CONSTRAINT fk_int_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_int_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_int_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS internship_feedback (
  id CHAR(40) PRIMARY KEY,
  internship_id CHAR(40) NOT NULL,
  author_user_id CHAR(40) NOT NULL,
  author_name VARCHAR(120) NOT NULL,
  comment TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ifb_int (internship_id),
  CONSTRAINT fk_ifb_int FOREIGN KEY (internship_id) REFERENCES internships(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS trainings (
  id CHAR(40) PRIMARY KEY,
  company_id CHAR(40) NOT NULL,
  company_name VARCHAR(160) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  created_by_user_id CHAR(40) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  topics_json JSON NULL,
  audience_json JSON NOT NULL,
  eligibility_json JSON NULL,
  delivery_mode VARCHAR(40) NOT NULL,
  location VARCHAR(160) NULL,
  duration VARCHAR(80) NULL,
  schedule_text VARCHAR(160) NULL,
  start_date DATE NULL,
  end_date DATE NULL,
  registration_deadline DATE NULL,
  capacity INT UNSIGNED NULL,
  is_paid TINYINT(1) NOT NULL DEFAULT 0,
  price DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  fee_includes TEXT NULL,
  payment_terms TEXT NULL,
  cancellation_terms TEXT NULL,
  program_status ENUM('Upcoming','Ongoing','Completed','Cancelled') NOT NULL DEFAULT 'Upcoming',
  institution_approval_status ENUM('Draft','Pending','Approved','Returned','Rejected') NOT NULL DEFAULT 'Draft',
  review_reason TEXT NULL,
  reviewed_by_user_id CHAR(40) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_trn_inst_approval (institution_id, institution_approval_status, is_active),
  KEY idx_trn_company (company_id),
  CONSTRAINT fk_trn_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_trn_inst FOREIGN KEY (institution_id) REFERENCES institutes(id),
  CONSTRAINT fk_trn_creator FOREIGN KEY (created_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS training_registrations (
  id CHAR(40) PRIMARY KEY,
  training_id CHAR(40) NOT NULL,
  user_id CHAR(40) NOT NULL,
  user_role VARCHAR(24) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  status ENUM('Registered','Pending Fee Confirmation','Completed','Cancelled') NOT NULL DEFAULT 'Registered',
  completion_summary TEXT NULL,
  completed_at DATETIME NULL,
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_treg_training_user (training_id, user_id),
  KEY idx_treg_user (user_id),
  CONSTRAINT fk_treg_training FOREIGN KEY (training_id) REFERENCES trainings(id) ON DELETE CASCADE,
  CONSTRAINT fk_treg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_treg_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_requests (
  id CHAR(40) PRIMARY KEY,
  institution_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  requested_by_user_id CHAR(40) NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  title VARCHAR(180) NOT NULL,
  topic VARCHAR(180) NOT NULL,
  event_date DATE NOT NULL,
  start_time VARCHAR(20) NOT NULL,
  end_time VARCHAR(20) NULL,
  timezone VARCHAR(60) NOT NULL DEFAULT 'UTC',
  delivery_mode VARCHAR(40) NOT NULL,
  venue_or_access TEXT NOT NULL,
  description TEXT NOT NULL,
  intended_audience VARCHAR(160) NOT NULL,
  audience_json JSON NOT NULL,
  expected_participants INT UNSIGNED NULL,
  capacity INT UNSIGNED NULL,
  registration_deadline DATE NULL,
  facilities_required TEXT NULL,
  coordinator_name VARCHAR(120) NOT NULL,
  coordinator_email VARCHAR(254) NOT NULL,
  coordinator_phone VARCHAR(32) NOT NULL,
  private_institution_notes TEXT NULL,
  request_status ENUM('Pending','Accepted','Rejected','Clarification Requested') NOT NULL DEFAULT 'Pending',
  company_response_note TEXT NULL,
  responded_by_user_id CHAR(40) NULL,
  responded_at DATETIME NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_ev_inst_status (institution_id, request_status, is_active),
  KEY idx_ev_company (company_id, request_status),
  CONSTRAINT fk_ev_inst FOREIGN KEY (institution_id) REFERENCES institutes(id),
  CONSTRAINT fk_ev_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_ev_req_user FOREIGN KEY (requested_by_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_representatives (
  id CHAR(40) PRIMARY KEY,
  event_request_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL,
  title VARCHAR(120) NOT NULL,
  expertise VARCHAR(255) NOT NULL,
  experience VARCHAR(255) NOT NULL,
  biography TEXT NOT NULL,
  updated_by_user_id CHAR(40) NOT NULL,
  is_current TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_evrep_event (event_request_id, is_current),
  CONSTRAINT fk_evrep_event FOREIGN KEY (event_request_id) REFERENCES event_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_evrep_company FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_registrations (
  id CHAR(40) PRIMARY KEY,
  event_request_id CHAR(40) NOT NULL,
  user_id CHAR(40) NOT NULL,
  user_role VARCHAR(24) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  status ENUM('Registered','Interested','Cancelled') NOT NULL DEFAULT 'Registered',
  note VARCHAR(400) NULL,
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ereg_event_user (event_request_id, user_id),
  CONSTRAINT fk_ereg_event FOREIGN KEY (event_request_id) REFERENCES event_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_ereg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faculty_collaborations (
  id CHAR(40) PRIMARY KEY,
  institution_id CHAR(40) NOT NULL,
  faculty_user_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  initiated_by_role ENUM('faculty','company') NOT NULL,
  initiated_by_user_id CHAR(40) NOT NULL,
  collaboration_type VARCHAR(80) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  proposed_start_date DATE NULL,
  proposed_end_date DATE NULL,
  participants_needed VARCHAR(255) NULL,
  expertise_needed VARCHAR(255) NULL,
  status ENUM('Pending','Accepted','Rejected','Clarification Requested','Active','Completed') NOT NULL DEFAULT 'Pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_fc_faculty (faculty_user_id),
  KEY idx_fc_company (company_id),
  KEY idx_fc_inst (institution_id),
  CONSTRAINT fk_fc_inst FOREIGN KEY (institution_id) REFERENCES institutes(id),
  CONSTRAINT fk_fc_faculty FOREIGN KEY (faculty_user_id) REFERENCES users(id),
  CONSTRAINT fk_fc_company FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS collaboration_status_history (
  id CHAR(40) PRIMARY KEY,
  collaboration_id CHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL,
  note TEXT NULL,
  actor_user_id CHAR(40) NOT NULL,
  actor_role VARCHAR(24) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_csh_collab (collaboration_id),
  CONSTRAINT fk_csh_collab FOREIGN KEY (collaboration_id) REFERENCES faculty_collaborations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(40) PRIMARY KEY,
  user_id CHAR(40) NOT NULL,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  target_module VARCHAR(40) NOT NULL,
  target_view VARCHAR(60) NOT NULL,
  target_id VARCHAR(60) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notif_user_read (user_id, is_read, created_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id CHAR(40) NULL,
  actor_role VARCHAR(24) NULL,
  action VARCHAR(100) NOT NULL,
  target_type VARCHAR(60) NOT NULL,
  target_id VARCHAR(60) NULL,
  reason TEXT NULL,
  metadata_json JSON NULL,
  ip_address VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_action_created (action, created_at),
  KEY idx_audit_target (target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portal_sessions (
  id CHAR(64) PRIMARY KEY,
  user_id CHAR(40) NOT NULL,
  csrf_token CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ps_user (user_id),
  KEY idx_ps_exp (expires_at),
  CONSTRAINT fk_ps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
