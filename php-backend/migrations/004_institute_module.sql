-- Institute Module Schema Extensions
-- Adds institute profile metadata, institutional routing scope, reviewer assignment,
-- and application follow-up audit notes.

ALTER TABLE institutes
  ADD COLUMN IF NOT EXISTS website VARCHAR(255) NULL AFTER office_contact,
  ADD COLUMN IF NOT EXISTS city VARCHAR(160) NULL AFTER website;

ALTER TABLE opportunities
  ADD COLUMN IF NOT EXISTS routing_scope_json JSON NULL AFTER audience_json,
  ADD COLUMN IF NOT EXISTS assigned_reviewer_user_id CHAR(40) NULL AFTER review_reason,
  ADD COLUMN IF NOT EXISTS assigned_reviewer_name VARCHAR(160) NULL AFTER assigned_reviewer_user_id,
  ADD COLUMN IF NOT EXISTS reviewed_by_name VARCHAR(160) NULL AFTER reviewed_by_user_id;

ALTER TABLE trainings
  ADD COLUMN IF NOT EXISTS routing_scope_json JSON NULL AFTER audience_json,
  ADD COLUMN IF NOT EXISTS assigned_reviewer_user_id CHAR(40) NULL AFTER review_reason,
  ADD COLUMN IF NOT EXISTS assigned_reviewer_name VARCHAR(160) NULL AFTER assigned_reviewer_user_id,
  ADD COLUMN IF NOT EXISTS reviewed_by_name VARCHAR(160) NULL AFTER reviewed_by_user_id;

ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS institute_follow_ups_json JSON NULL AFTER shared_document_ids_json;
