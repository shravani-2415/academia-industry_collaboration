-- Faculty Module Schema Extensions
-- Adds professional faculty profile fields, faculty opportunity applications,
-- faculty engagements (internships/industrial training/research/consultancy/projects),
-- and engagement/activity feedback tables.

ALTER TABLE faculty_profiles
  ADD COLUMN IF NOT EXISTS headline VARCHAR(160) NULL AFTER designation,
  ADD COLUMN IF NOT EXISTS bio TEXT NULL AFTER headline,
  ADD COLUMN IF NOT EXISTS subjects_technologies_json JSON NULL AFTER research_interests_json,
  ADD COLUMN IF NOT EXISTS collaboration_interests_json JSON NULL AFTER subjects_technologies_json,
  ADD COLUMN IF NOT EXISTS collaboration_preferences_json JSON NULL AFTER collaboration_interests_json,
  ADD COLUMN IF NOT EXISTS availability VARCHAR(140) NULL AFTER collaboration_preferences_json,
  ADD COLUMN IF NOT EXISTS linkedin_url VARCHAR(255) NULL AFTER availability,
  ADD COLUMN IF NOT EXISTS scholar_url VARCHAR(255) NULL AFTER linkedin_url,
  ADD COLUMN IF NOT EXISTS share_contact_with_partners TINYINT(1) NOT NULL DEFAULT 0 AFTER scholar_url;

CREATE TABLE IF NOT EXISTS faculty_applications (
  id CHAR(40) PRIMARY KEY,
  opportunity_id CHAR(40) NOT NULL,
  faculty_user_id CHAR(40) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  cover_note TEXT NULL,
  proposed_contribution TEXT NULL,
  status ENUM('Applied','Under Review','Shortlisted','Interview','Selected','Rejected') NOT NULL DEFAULT 'Applied',
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fapp_opp_faculty (opportunity_id, faculty_user_id),
  KEY idx_fapp_faculty (faculty_user_id),
  KEY idx_fapp_company (company_id, status),
  KEY idx_fapp_inst (institution_id),
  CONSTRAINT fk_fapp_opp FOREIGN KEY (opportunity_id) REFERENCES opportunities(id) ON DELETE CASCADE,
  CONSTRAINT fk_fapp_faculty FOREIGN KEY (faculty_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fapp_inst FOREIGN KEY (institution_id) REFERENCES institutes(id),
  CONSTRAINT fk_fapp_company FOREIGN KEY (company_id) REFERENCES companies(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faculty_application_status_history (
  id CHAR(40) PRIMARY KEY,
  application_id CHAR(40) NOT NULL,
  status VARCHAR(40) NOT NULL,
  note TEXT NULL,
  actor_user_id CHAR(40) NOT NULL,
  actor_role VARCHAR(24) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fash_app (application_id),
  CONSTRAINT fk_fash_app FOREIGN KEY (application_id) REFERENCES faculty_applications(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faculty_engagements (
  id CHAR(40) PRIMARY KEY,
  faculty_application_id CHAR(40) NULL,
  collaboration_id CHAR(40) NULL,
  opportunity_id CHAR(40) NULL,
  faculty_user_id CHAR(40) NOT NULL,
  company_id CHAR(40) NOT NULL,
  institution_id CHAR(40) NOT NULL,
  engagement_type VARCHAR(80) NOT NULL,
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
  KEY idx_feng_faculty (faculty_user_id),
  KEY idx_feng_company (company_id),
  KEY idx_feng_inst (institution_id),
  CONSTRAINT fk_feng_fapp FOREIGN KEY (faculty_application_id) REFERENCES faculty_applications(id) ON DELETE SET NULL,
  CONSTRAINT fk_feng_collab FOREIGN KEY (collaboration_id) REFERENCES faculty_collaborations(id) ON DELETE SET NULL,
  CONSTRAINT fk_feng_faculty FOREIGN KEY (faculty_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_feng_company FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT fk_feng_inst FOREIGN KEY (institution_id) REFERENCES institutes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS faculty_engagement_feedback (
  id CHAR(40) PRIMARY KEY,
  target_type ENUM('engagement','training','event','collaboration') NOT NULL,
  target_id CHAR(40) NOT NULL,
  faculty_user_id CHAR(40) NOT NULL,
  author_user_id CHAR(40) NOT NULL,
  author_role VARCHAR(24) NOT NULL,
  author_name VARCHAR(120) NOT NULL,
  comment TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_fefb_target (target_type, target_id),
  KEY idx_fefb_faculty (faculty_user_id),
  CONSTRAINT fk_fefb_faculty FOREIGN KEY (faculty_user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
