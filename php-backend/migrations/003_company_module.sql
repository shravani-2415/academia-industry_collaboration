-- Company Module Schema Extensions
-- Adds company profile industry/location, opportunity contact & proficiency,
-- training category, interview tracking, status histories for opportunities and events.

ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS industry VARCHAR(120) NULL AFTER business_details,
  ADD COLUMN IF NOT EXISTS location VARCHAR(160) NULL AFTER industry;

ALTER TABLE opportunities
  ADD COLUMN IF NOT EXISTS company_contact VARCHAR(180) NULL AFTER description,
  ADD COLUMN IF NOT EXISTS expected_proficiency VARCHAR(80) NULL AFTER required_skills_json;

ALTER TABLE trainings
  ADD COLUMN IF NOT EXISTS program_type VARCHAR(80) NULL AFTER title;

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS interview_stage VARCHAR(100) NULL AFTER status,
  ADD COLUMN IF NOT EXISTS interview_date DATETIME NULL AFTER interview_stage,
  ADD COLUMN IF NOT EXISTS interview_notes VARCHAR(500) NULL AFTER interview_date;

ALTER TABLE faculty_applications
  ADD COLUMN IF NOT EXISTS interview_stage VARCHAR(100) NULL AFTER status,
  ADD COLUMN IF NOT EXISTS interview_date DATETIME NULL AFTER interview_stage,
  ADD COLUMN IF NOT EXISTS interview_notes VARCHAR(500) NULL AFTER interview_date;

ALTER TABLE application_status_history
  ADD COLUMN IF NOT EXISTS actor_name VARCHAR(160) NULL AFTER actor_role;

ALTER TABLE faculty_application_status_history
  ADD COLUMN IF NOT EXISTS actor_name VARCHAR(160) NULL AFTER actor_role;

CREATE TABLE IF NOT EXISTS opportunity_status_history (
  id CHAR(40) PRIMARY KEY,
  opportunity_id CHAR(40) NOT NULL,
  approval_status VARCHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL,
  note TEXT NULL,
  actor_user_id CHAR(40) NOT NULL,
  actor_role VARCHAR(24) NOT NULL,
  actor_name VARCHAR(160) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_osh_opp (opportunity_id),
  CONSTRAINT fk_osh_opp FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_status_history (
  id CHAR(40) PRIMARY KEY,
  event_request_id CHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL,
  note TEXT NULL,
  actor_user_id CHAR(40) NOT NULL,
  actor_role VARCHAR(24) NOT NULL,
  actor_name VARCHAR(160) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_esh_event (event_request_id),
  CONSTRAINT fk_esh_event FOREIGN KEY (event_request_id) REFERENCES event_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
