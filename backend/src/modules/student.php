<?php

declare(strict_types=1);

function student_load_profile_row(string $userId): array
{
    $stmt = db()->prepare('SELECT * FROM student_profiles WHERE user_id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if (!$row) {
        throw new ApiException(404, 'Student profile not found.');
    }
    return $row;
}

function student_sanitize_achievement(array $item): array
{
    $cert = is_array($item['certificate'] ?? null) ? $item['certificate'] : null;
    if ($cert && !empty($cert['fileName'])) {
        $item['hasCertificate'] = true;
        $item['certificate'] = [
            'fileName' => (string)$cert['fileName'],
            'mimeType' => (string)($cert['mimeType'] ?? ''),
            'fileSize' => (int)($cert['fileSize'] ?? 0),
            'uploadedAt' => (string)($cert['uploadedAt'] ?? ''),
        ];
    } else {
        $item['hasCertificate'] = false;
        unset($item['certificate']);
    }
    return $item;
}

function student_format_profile(array $row): array
{
    $settings = json_arr($row['portfolio_settings_json'] ?? null);
    $achievements = array_map(
        'student_sanitize_achievement',
        array_values(array_filter(json_arr($row['achievements_json'] ?? null), 'is_array'))
    );
    return [
        'department' => $row['department'],
        'program' => $row['program'],
        'studyYear' => $row['study_year'],
        'enrollmentNumber' => $row['enrollment_number'],
        'headline' => $row['headline'] ?? '',
        'bio' => $row['bio'] ?? '',
        'city' => $row['city'] ?? '',
        'availability' => $row['availability'] ?? '',
        'cgpa' => $row['cgpa'] !== null ? (float)$row['cgpa'] : null,
        'cgpaNotApplicable' => !empty($settings['cgpaNotApplicable']),
        'educationNotApplicable' => !empty($settings['educationNotApplicable']),
        'interests' => json_arr($row['interests_json'] ?? null),
        'preferredRoles' => json_arr($row['preferred_roles_json'] ?? null),
        'preferredModes' => json_arr($row['preferred_modes_json'] ?? null),
        'preferredLocations' => json_arr($row['preferred_locations_json'] ?? null),
        'githubUrl' => $row['github_url'] ?? '',
        'linkedinUrl' => $row['linkedin_url'] ?? '',
        'education' => json_arr($row['education_json'] ?? null),
        'experienceAndProjects' => json_arr($row['experience_json'] ?? null),
        'achievements' => $achievements,
        'portfolioSettings' => [
            'visibility' => $row['portfolio_visibility'] ?: 'institution',
            'shareToken' => $row['portfolio_share_token'],
            'showContact' => (bool)($settings['showContact'] ?? false),
            'showEducation' => (bool)($settings['showEducation'] ?? true),
            'showProjects' => (bool)($settings['showProjects'] ?? true),
            'showTrainings' => (bool)($settings['showTrainings'] ?? true),
            'showInternships' => (bool)($settings['showInternships'] ?? true),
            'showAchievements' => (bool)($settings['showAchievements'] ?? true),
        ],
    ];
}

function student_load_skills(string $userId): array
{
    $stmt = db()->prepare("
        SELECT s.id, s.skill_name, s.proficiency_level, s.certificate_id,
               c.title AS certificate_title, c.issuer, c.issue_date, c.credential_id, c.credential_url,
               c.file_name, c.mime_type, c.file_size, c.verification_status, c.action_reason,
               c.created_at, c.updated_at
        FROM student_skills s
        INNER JOIN certificates c ON c.id = s.certificate_id
        WHERE s.student_user_id = ?
        ORDER BY s.created_at DESC
    ");
    $stmt->execute([$userId]);
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = [
            'id' => $row['id'],
            'certificateId' => $row['certificate_id'],
            'skillName' => $row['skill_name'],
            'proficiencyLevel' => $row['proficiency_level'],
            'certificateTitle' => $row['certificate_title'],
            'issuer' => $row['issuer'],
            'issueDate' => $row['issue_date'],
            'credentialId' => $row['credential_id'] ?? '',
            'credentialUrl' => $row['credential_url'] ?? '',
            'fileName' => $row['file_name'],
            'certificateFileName' => $row['file_name'],
            'mimeType' => $row['mime_type'],
            'sizeBytes' => (int)$row['file_size'],
            'certificateSizeBytes' => (int)$row['file_size'],
            'verificationStatus' => $row['verification_status'],
            'actionReason' => $row['action_reason'] ?? null,
            'createdAt' => to_iso($row['created_at']),
            'updatedAt' => to_iso($row['updated_at']),
            'skill_name' => $row['skill_name'],
            'verification_status' => $row['verification_status'],
        ];
    }
    return $out;
}

function student_load_documents(string $userId): array
{
    $stmt = db()->prepare("
        SELECT id, document_type, title, file_name, mime_type, file_size, status, action_reason, created_at, updated_at
        FROM student_documents
        WHERE student_user_id = ?
        ORDER BY created_at DESC
    ");
    $stmt->execute([$userId]);
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = [
            'id' => $row['id'],
            'documentType' => $row['document_type'],
            'title' => $row['title'],
            'fileName' => $row['file_name'],
            'certificateFileName' => $row['file_name'],
            'mimeType' => $row['mime_type'],
            'sizeBytes' => (int)$row['file_size'],
            'certificateSizeBytes' => (int)$row['file_size'],
            'status' => $row['status'],
            'actionReason' => $row['action_reason'] ?? null,
            'uploadedAt' => to_iso($row['created_at']),
            'updatedAt' => to_iso($row['updated_at']),
        ];
    }
    return $out;
}

function student_audience_matches_review(array $reviewRow, array $studentProfile): bool
{
    $targetDepts = json_arr($reviewRow['target_departments_json'] ?? null);
    if (!empty($targetDepts)) {
        $lower = array_map('strtolower', $targetDepts);
        if (!in_array(strtolower((string)$studentProfile['department']), $lower, true)) {
            return false;
        }
    }
    $targetCourses = json_arr($reviewRow['target_courses_json'] ?? null);
    if (!empty($targetCourses)) {
        $lower = array_map('strtolower', $targetCourses);
        if (!in_array(strtolower((string)$studentProfile['program']), $lower, true)) {
            return false;
        }
    }
    $targetYears = json_arr($reviewRow['target_years_json'] ?? null);
    if (!empty($targetYears)) {
        $lower = array_map('strtolower', $targetYears);
        if (!in_array(strtolower((string)$studentProfile['study_year']), $lower, true)) {
            return false;
        }
    }
    return true;
}

function student_fetch_approved_opportunities(array $user, array $profile, string $recordKind = 'opportunity'): array
{
    if ($user['verification_status'] !== 'Verified') {
        return [];
    }

    $sql = "
        SELECT o.*, c.name AS company_name,
               r.id AS review_id, r.decision, r.target_audience, r.target_departments_json,
               r.target_courses_json, r.target_years_json, r.reviewed_at
        FROM opportunities o
        INNER JOIN opportunity_reviews r ON r.opportunity_id = o.id
        INNER JOIN companies c ON c.id = o.company_id
        WHERE r.institution_id = ?
          AND r.decision = 'Approved'
          AND r.target_audience IN ('Students', 'Both')
          AND o.record_kind = ?
          AND o.status = 'Active'
          AND c.is_active = 1
          AND c.verification_status = 'Verified'
          AND (o.deadline IS NULL OR o.deadline >= ?)
        ORDER BY o.created_at DESC
    ";
    $stmt = db()->prepare($sql);
    $stmt->execute([$user['institution_id'], $recordKind, gmdate('Y-m-d')]);
    $rows = $stmt->fetchAll();

    $skills = student_load_skills($user['id']);
    $docs = student_load_documents($user['id']);

    // Load student's existing applications or training registrations
    $appMap = [];
    if ($recordKind === 'opportunity') {
        $aStmt = db()->prepare('SELECT id, opportunity_id, status, submitted_at FROM applications WHERE applicant_user_id = ?');
        $aStmt->execute([$user['id']]);
        foreach ($aStmt->fetchAll() as $a) {
            $appMap[$a['opportunity_id']] = $a;
        }
    } else {
        $tStmt = db()->prepare("SELECT id, opportunity_id, status, registered_at FROM training_registrations WHERE user_id = ? AND status != 'Cancelled'");
        $tStmt->execute([$user['id']]);
        foreach ($tStmt->fetchAll() as $t) {
            $appMap[$t['opportunity_id']] = $t;
        }
    }

    $out = [];
    foreach ($rows as $row) {
        if (!student_audience_matches_review($row, $profile)) {
            continue;
        }
        $eval = evaluate_student_eligibility($row, $profile, $skills, $docs);
        $preferredMeta = json_arr($row['preferred_eligibility_json'] ?? null);
        $deadlinePassed = !empty($row['deadline']) && $row['deadline'] < gmdate('Y-m-d');
        $item = [
            'id' => $row['id'],
            'reviewId' => $row['review_id'],
            'companyId' => $row['company_id'],
            'companyName' => $row['company_name'],
            'type' => $row['type'],
            'title' => $row['title'],
            'description' => $row['description'],
            'audience' => $row['target_audience'],
            'skillsRequired' => json_arr($row['skills_json'] ?? null),
            'requiredSkills' => json_arr($row['skills_json'] ?? null),
            'preferredSkills' => is_array($preferredMeta['preferredSkills'] ?? null) ? $preferredMeta['preferredSkills'] : [],
            'topics' => json_arr($row['skills_json'] ?? null),
            'mandatoryEligibility' => json_arr($row['mandatory_eligibility_json'] ?? null),
            'preferredEligibility' => $preferredMeta,
            'requiredDocuments' => json_arr($row['required_documents_json'] ?? null),
            'startDate' => $row['start_date'],
            'endDate' => $row['end_date'],
            'deadline' => $row['deadline'],
            'deadlinePassed' => $deadlinePassed,
            'registrationDeadline' => $row['deadline'],
            'deliveryMode' => $row['delivery_mode'],
            'location' => $row['location'] ?? '',
            'duration' => $row['schedule_text'] ?? '',
            'stipendOrSalary' => $row['stipend_or_compensation'] ?? '',
            'stipendOrCompensation' => $row['stipend_or_compensation'] ?? '',
            'capacity' => $row['capacity'] !== null ? (int)$row['capacity'] : null,
            'isPaid' => (int)$row['is_paid'] === 1,
            'feeAmount' => (float)$row['fee_amount'],
            'currency' => $row['currency'] ?? 'INR',
            'priceDisplay' => format_price_display($row),
            'feeIncludes' => $row['fee_includes'] ?? '',
            'paymentTerms' => $row['payment_terms'] ?? '',
            'cancellationTerms' => $row['cancellation_terms'] ?? '',
            'scheduleText' => $row['schedule_text'] ?? '',
            'status' => compute_opportunity_effective_status($row),
            'eligibilityAssessment' => $eval['eligibilityAssessment'],
            'skillMatch' => $eval['skillMatch'],
            'createdAt' => to_iso($row['created_at']),
        ];

        if ($recordKind === 'opportunity') {
            $existingApp = $appMap[$row['id']] ?? null;
            $appObj = $existingApp ? [
                'id' => $existingApp['id'],
                'status' => $existingApp['status'],
                'submittedAt' => to_iso($existingApp['submitted_at']),
            ] : null;
            $item['alreadyApplied'] = $existingApp !== null;
            $item['myApplication'] = $appObj;
            $item['application'] = $appObj;
            $item['canApply'] = $user['verification_status'] === 'Verified'
                && $existingApp === null
                && !$deadlinePassed
                && !empty($eval['eligibilityAssessment']['eligible']);
        } else {
            $cntStmt = db()->prepare("SELECT COUNT(*) FROM training_registrations WHERE opportunity_id = ? AND status != 'Cancelled'");
            $cntStmt->execute([$row['id']]);
            $registeredCount = (int)$cntStmt->fetchColumn();
            $cap = $item['capacity'];
            $remaining = $cap !== null ? max(0, $cap - $registeredCount) : null;
            $isFull = $cap !== null && $remaining <= 0;
            $deadlinePassed = !empty($row['deadline']) && $row['deadline'] < gmdate('Y-m-d');
            $myReg = $appMap[$row['id']] ?? null;

            $item['registeredCount'] = $registeredCount;
            $item['seatsRemaining'] = $remaining;
            $item['isFull'] = $isFull;
            $item['deadlinePassed'] = $deadlinePassed;
            $item['eligibilityStatus'] = $eval['eligibilityAssessment']['status'];
            $item['eligibilityBlockers'] = $eval['eligibilityAssessment']['blockers'];
            $item['canRegister'] = $myReg === null && !$isFull && !$deadlinePassed && $eval['eligibilityAssessment']['eligible'];
            $item['myRegistration'] = $myReg ? [
                'id' => $myReg['id'],
                'status' => $myReg['status'],
                'registeredAt' => to_iso($myReg['registered_at']),
            ] : null;
        }

        $out[] = $item;
    }

    return $out;
}

function student_overview(): never
{
    $ctx = require_role('student', false, false);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $skills = student_load_skills($u['id']);
    $docs = student_load_documents($u['id']);

    $unreadStmt = db()->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
    $unreadStmt->execute([$u['id']]);
    $unreadCount = (int)$unreadStmt->fetchColumn();

    $settings = json_arr($profile['portfolio_settings_json'] ?? null);
    $cgpaRecorded = $profile['cgpa'] !== null || !empty($settings['cgpaNotApplicable']);
    $profileDone = !empty($profile['headline']) && $cgpaRecorded;
    $checklist = [
        [
            'label' => 'Institution verification',
            'detail' => $u['verification_status'] === 'Verified' ? 'Verified by ' . ($u['institution_name'] ?? 'your institution') : 'Current status: ' . $u['verification_status'],
            'done' => $u['verification_status'] === 'Verified',
            'targetView' => 'profile',
        ],
        [
            'label' => 'Complete profile summary & CGPA',
            'detail' => $profileDone
                ? (!empty($settings['cgpaNotApplicable']) ? 'Headline recorded (CGPA marked not applicable).' : 'Headline and CGPA recorded.')
                : 'Add your profile headline and CGPA (or mark CGPA as not applicable).',
            'done' => $profileDone,
            'targetView' => 'profile',
        ],
        [
            'label' => 'Upload supporting documents',
            'detail' => count($docs) > 0 ? count($docs) . ' document(s) uploaded.' : 'Upload a resume or academic marksheet.',
            'done' => count($docs) > 0,
            'targetView' => 'profile',
        ],
        [
            'label' => 'Add a certificate-backed skill',
            'detail' => count($skills) > 0 ? count($skills) . ' skill certificate(s) attached.' : 'Attach a certificate to list a skill.',
            'done' => count($skills) > 0,
            'targetView' => 'skills',
        ],
    ];

    $skillsAttention = array_values(array_filter($skills, static fn(array $s): bool => $s['verificationStatus'] !== 'Verified'));
    $docsAttention = array_values(array_filter($docs, static fn(array $d): bool => $d['status'] !== 'Verified'));

    $appStmt = db()->prepare("
        SELECT a.id, a.opportunity_id, a.status, a.submitted_at, a.updated_at, o.title AS opportunity_title, o.type AS opportunity_type, c.name AS company_name
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        WHERE a.applicant_user_id = ?
        ORDER BY a.updated_at DESC
        LIMIT 5
    ");
    $appStmt->execute([$u['id']]);
    $recentApps = array_map(static function (array $r): array {
        return [
            'id' => $r['id'],
            'opportunityId' => $r['opportunity_id'],
            'opportunityTitle' => $r['opportunity_title'],
            'opportunityType' => $r['opportunity_type'],
            'companyName' => $r['company_name'],
            'status' => $r['status'],
            'submittedAt' => to_iso($r['submitted_at']),
            'updatedAt' => to_iso($r['updated_at']),
        ];
    }, $appStmt->fetchAll());

    $relevantOpps = array_slice(student_fetch_approved_opportunities($u, $profile, 'opportunity'), 0, 4);
    $upcomingTrainings = array_slice(student_fetch_approved_opportunities($u, $profile, 'training'), 0, 4);

    $intStmt = db()->prepare("
        SELECT ir.*, c.name AS company_name
        FROM internship_records ir
        INNER JOIN companies c ON c.id = ir.company_id
        WHERE ir.student_user_id = ?
        ORDER BY ir.updated_at DESC
        LIMIT 4
    ");
    $intStmt->execute([$u['id']]);
    $activeInternships = array_map(static function (array $r): array {
        return [
            'id' => $r['id'],
            'title' => $r['title'],
            'companyName' => $r['company_name'],
            'progressStatus' => $r['progress_status'],
        ];
    }, $intStmt->fetchAll());

    $evStmt = db()->prepare("
        SELECT e.*, c.name AS company_name, er.status AS my_reg_status
        FROM institution_event_requests e
        INNER JOIN companies c ON c.id = e.company_id
        LEFT JOIN event_registrations er ON er.event_request_id = e.id AND er.user_id = ? AND er.status != 'Cancelled'
        WHERE e.institution_id = ?
          AND e.response_status = 'Accepted'
          AND e.intended_audience IN ('Students', 'Both')
          AND e.event_date >= ?
        ORDER BY e.event_date ASC
        LIMIT 4
    ");
    $evStmt->execute([$u['id'], $u['institution_id'], gmdate('Y-m-d')]);
    $upcomingEvents = array_map(static function (array $r): array {
        return [
            'id' => $r['id'],
            'title' => $r['title'],
            'type' => $r['event_type'],
            'companyName' => $r['company_name'],
            'dateTime' => $r['event_date'] . 'T' . $r['event_time'],
            'myRegistration' => $r['my_reg_status'] ? ['status' => $r['my_reg_status']] : null,
        ];
    }, $evStmt->fetchAll());

    send_json(200, [
        'unreadNotificationsCount' => $unreadCount,
        'verificationStatus' => $u['verification_status'],
        'profileChecklist' => $checklist,
        'skillsAttention' => $skillsAttention,
        'documentsAttention' => $docsAttention,
        'recentApplications' => $recentApps,
        'relevantOpportunities' => $relevantOpps,
        'upcomingTrainings' => $upcomingTrainings,
        'activeInternships' => $activeInternships,
        'upcomingEvents' => $upcomingEvents,
    ]);
}

function student_verification_history_for_user(string $userId): array
{
    $vhStmt = db()->prepare("
        SELECT id, target_type AS targetType, target_id AS targetId, target_name AS targetName,
               outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole,
               created_at AS decidedAt
        FROM verification_history
        WHERE target_type = 'student' AND target_user_id = ?
        ORDER BY created_at DESC
        LIMIT 10
    ");
    $vhStmt->execute([$userId]);
    return array_map(static function (array $h): array {
        $h['decidedAt'] = to_iso($h['decidedAt']);
        return $h;
    }, $vhStmt->fetchAll());
}

function student_get_profile(): never
{
    $ctx = require_role('student', false, false);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $docs = student_load_documents($u['id']);
    $cat = portal_catalog();

    send_json(200, [
        'user' => sanitize_user($u),
        'profile' => student_format_profile($profile),
        'documents' => $docs,
        'uploadConfig' => $cat['uploadConfig'],
        'documentTypes' => $cat['documentTypes'],
        'verificationHistory' => student_verification_history_for_user($u['id']),
    ]);
}

function student_update_profile(): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $errors = [];

    $isVerified = ($u['verification_status'] ?? '') === 'Verified';
    $canEditRoll = !$isVerified && array_key_exists('enrollmentNumber', $body);
    $rollVal = (string)($u['student_enrollment_number'] ?? '');
    if ($canEditRoll) {
        $rollCheck = validate_roll_number($body['enrollmentNumber'] ?? '');
        if (!$rollCheck['valid']) $errors['enrollmentNumber'] = $rollCheck['error'];
        else $rollVal = $rollCheck['value'];
    }

    $nameCheck = validate_person_name($body['fullName'] ?? $u['full_name'], 'Full name');
    if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];

    $phoneCheck = validate_phone_field($body['phone'] ?? $u['phone'], 'Phone number', true);
    if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];

    $deptCheck = validate_text_len($body['department'] ?? '', 'Department', 2, 120, true, true);
    if (!$deptCheck['valid']) $errors['department'] = $deptCheck['error'];

    $progCheck = validate_text_len($body['program'] ?? '', 'Course or program', 2, 120, true, true);
    if (!$progCheck['valid']) $errors['program'] = $progCheck['error'];

    $yearCheck = validate_text_len($body['studyYear'] ?? '', 'Study year', 1, 60, true, false);
    if (!$yearCheck['valid']) $errors['studyYear'] = $yearCheck['error'];

    $headline = validate_text_len($body['headline'] ?? '', 'Headline', 2, 160, false, false);
    if (!$headline['valid']) $errors['headline'] = $headline['error'];

    $bio = validate_text_len($body['bio'] ?? '', 'Bio', 2, 2000, false, false);
    if (!$bio['valid']) $errors['bio'] = $bio['error'];

    $city = validate_text_len($body['city'] ?? '', 'City', 2, 120, false, false);
    if (!$city['valid']) $errors['city'] = $city['error'];

    $avail = validate_text_len($body['availability'] ?? '', 'Available from', 2, 140, false, false);
    if (!$avail['valid']) $errors['availability'] = $avail['error'];

    $cgpaNotApplicable = !empty($body['cgpaNotApplicable']);
    $educationNotApplicable = !empty($body['educationNotApplicable']);
    $cgpaRaw = $body['cgpa'] ?? null;
    $cgpaVal = null;
    if (!$cgpaNotApplicable) {
        if ($cgpaRaw === null || trim((string)$cgpaRaw) === '') {
            $errors['cgpa'] = 'Current CGPA is required when applicable. Enter a value greater than 1 (up to 10), or mark CGPA as not applicable.';
        } elseif (!is_numeric($cgpaRaw) || (float)$cgpaRaw < 0 || (float)$cgpaRaw > 10) {
            $errors['cgpa'] = 'Current CGPA must be greater than 1 and up to 10 (or mark CGPA as not applicable).';
        } elseif ((float)$cgpaRaw == 0.0) {
            $errors['cgpa'] = 'Do not enter 0 to mean not applicable. Enter a CGPA greater than 1 (up to 10), or mark CGPA as not applicable.';
        } elseif ((float)$cgpaRaw <= 1.0) {
            $errors['cgpa'] = 'Current CGPA must be greater than 1 (up to 10), or mark CGPA as not applicable.';
        } else {
            $cgpaVal = round((float)$cgpaRaw, 2);
        }
    }

    $gh = validate_safe_url($body['githubUrl'] ?? '', 'GitHub URL', false);
    if (!$gh['valid']) $errors['githubUrl'] = $gh['error'];

    $li = validate_safe_url($body['linkedinUrl'] ?? '', 'LinkedIn URL', false);
    if (!$li['valid']) $errors['linkedinUrl'] = $li['error'];

    if (!empty($errors)) {
        throw new ApiException(400, 'Please fix the highlighted profile fields.', $errors);
    }

    if ($canEditRoll && $rollVal !== (string)($u['student_enrollment_number'] ?? '')) {
        $dupRoll = db()->prepare('SELECT user_id FROM student_profiles WHERE institution_id = ? AND enrollment_number = ? AND user_id != ? LIMIT 1');
        $dupRoll->execute([$u['institution_id'], $rollVal, $u['id']]);
        if ($dupRoll->fetch()) {
            throw new ApiException(409, 'This roll or enrollment number is already registered at your institution.', [
                'enrollmentNumber' => 'This roll or enrollment number is already registered at your institution.',
            ]);
        }
    }

    $existingProfile = student_load_profile_row($u['id']);
    $mergedSettings = json_arr($existingProfile['portfolio_settings_json'] ?? null);
    $mergedSettings['cgpaNotApplicable'] = $cgpaNotApplicable;
    $mergedSettings['educationNotApplicable'] = $educationNotApplicable;

    $shouldResubmit = !empty($body['resubmitForApproval']) && in_array($u['verification_status'], ['Rejected', 'Needs correction'], true);

    db_transaction(function (PDO $pdo) use ($u, $nameCheck, $phoneCheck, $rollVal, $deptCheck, $progCheck, $yearCheck, $headline, $bio, $city, $avail, $cgpaVal, $mergedSettings, $gh, $li, $body, $shouldResubmit): void {
        if ($shouldResubmit) {
            $pdo->prepare("UPDATE users SET full_name = ?, phone = ?, verification_status = 'Pending verification' WHERE id = ?")
                ->execute([$nameCheck['value'], $phoneCheck['value'], $u['id']]);
        } else {
            $pdo->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?')
                ->execute([$nameCheck['value'], $phoneCheck['value'], $u['id']]);
        }

        $pdo->prepare("
            UPDATE student_profiles
            SET enrollment_number = ?, department = ?, program = ?, study_year = ?, headline = ?, bio = ?, city = ?, availability = ?,
                cgpa = ?, portfolio_settings_json = ?, interests_json = ?, preferred_roles_json = ?, preferred_modes_json = ?, preferred_locations_json = ?,
                github_url = ?, linkedin_url = ?
            WHERE user_id = ?
        ")->execute([
            $rollVal,
            $deptCheck['value'],
            $progCheck['value'],
            $yearCheck['value'],
            $headline['value'] ?: null,
            $bio['value'] ?: null,
            $city['value'] ?: null,
            $avail['value'] ?: null,
            $cgpaVal,
            json_encode_safe($mergedSettings),
            json_encode_safe(parse_tag_list($body['interests'] ?? [])),
            json_encode_safe(parse_tag_list($body['preferredRoles'] ?? [])),
            json_encode_safe(parse_tag_list($body['preferredModes'] ?? [])),
            json_encode_safe(parse_tag_list($body['preferredLocations'] ?? [])),
            $gh['value'] ?: null,
            $li['value'] ?: null,
            $u['id'],
        ]);

        if ($shouldResubmit) {
            record_verification([
                'targetType' => 'student',
                'targetId' => $u['id'],
                'targetUserId' => $u['id'],
                'targetName' => $nameCheck['value'],
                'institutionId' => $u['institution_id'],
                'outcome' => 'Pending verification',
                'reason' => 'Student updated profile and resent for institutional approval.',
                'decidedByUserId' => $u['id'],
                'decidedByName' => $nameCheck['value'],
                'decidedByRole' => 'student',
            ]);

            record_audit_log([
                'actorUserId' => $u['id'],
                'actorRole' => 'student',
                'actorName' => $nameCheck['value'],
                'action' => 'member.resubmitted',
                'targetType' => 'student',
                'targetId' => $u['id'],
                'targetLabel' => $u['email'],
                'institutionId' => $u['institution_id'],
                'reason' => 'Resent rejected/needs-correction profile for institutional approval',
                'result' => 'success',
            ]);
        }
    });

    if ($shouldResubmit && !empty($u['institution_id'])) {
        notify_role_users('institution', [
            'type' => 'verification',
            'title' => 'Student profile resubmitted for approval',
            'message' => "{$nameCheck['value']} ({$u['email']}) updated their profile and requested verification review.",
            'targetModule' => 'institute',
            'targetView' => 'profile',
            'targetId' => $u['id'],
        ], $u['institution_id']);
    }

    $updated = load_full_user_by_id($u['id']);
    send_json(200, [
        'message' => $shouldResubmit
            ? 'Student profile updated and resent to your institution for approval.'
            : 'Student profile updated.',
        'user' => sanitize_user($updated),
        'profile' => student_format_profile(student_load_profile_row($u['id'])),
        'verificationHistory' => student_verification_history_for_user($u['id']),
    ]);
}

function student_add_profile_item(string $section): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $ct = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
    $body = str_contains($ct, 'multipart/form-data') ? form_post_fields() : request_json();
    $profile = student_load_profile_row($u['id']);
    $errors = [];
    $entry = ['id' => uuid_v4()];

    if ($section === 'education') {
        $deg = validate_text_len($body['degree'] ?? '', 'Degree or qualification', 2, 120, true, true);
        $inst = validate_text_len($body['institution'] ?? '', 'School or institution', 2, 160, true, true);
        $fieldStudy = validate_text_len($body['fieldOfStudy'] ?? '', 'Field of study', 2, 120, false, true);
        $start = validate_calendar_year($body['startYear'] ?? '', 'Start year', true);
        $isOngoing = !empty($body['isOngoing']);
        $endRaw = normalize_text($body['endYear'] ?? '');
        $endVal = '';

        if (!$deg['valid']) $errors['degree'] = $deg['error'];
        if (!$inst['valid']) $errors['institution'] = $inst['error'];
        if (!$fieldStudy['valid']) $errors['fieldOfStudy'] = $fieldStudy['error'];
        if (!$start['valid']) $errors['startYear'] = $start['error'];

        if ($isOngoing || strtolower($endRaw) === 'present') {
            $isOngoing = true;
            $endVal = 'Present';
        } elseif ($endRaw !== '') {
            $endCheck = validate_calendar_year($endRaw, 'End year', false);
            if (!$endCheck['valid']) {
                $errors['endYear'] = $endCheck['error'];
            } elseif ($start['valid'] && (int)$endCheck['value'] < (int)$start['value']) {
                $errors['endYear'] = 'End year cannot be earlier than start year.';
            } else {
                $endVal = $endCheck['value'];
            }
        }

        $gradeNA = !empty($body['gradeNotApplicable']);
        $gradeCheck = validate_text_len($gradeNA ? '' : ($body['grade'] ?? ''), 'Grade / percentage / CGPA', 1, 40, false, false);
        if (!$gradeCheck['valid']) {
            $errors['grade'] = $gradeCheck['error'];
        } elseif (!$gradeNA && $gradeCheck['value'] === '0') {
            $errors['grade'] = 'Do not enter 0 to mean not applicable. Enter a valid grade or mark Grade as not applicable.';
        }

        if (!empty($errors)) throw new ApiException(400, 'Fix highlighted education fields.', $errors);

        $entry += [
            'degree' => $deg['value'],
            'institution' => $inst['value'],
            'fieldOfStudy' => $fieldStudy['value'],
            'grade' => $gradeNA ? '' : $gradeCheck['value'],
            'gradeNotApplicable' => $gradeNA,
            'isOngoing' => $isOngoing,
            'startYear' => $start['value'],
            'endYear' => $endVal,
        ];
        $col = 'education_json';
    } elseif ($section === 'experience') {
        $kind = strtolower(normalize_text($body['kind'] ?? 'project'));
        if (!in_array($kind, ['project', 'experience'], true)) $kind = 'project';
        $title = validate_text_len($body['title'] ?? '', 'Title', 2, 160, true, true);
        $start = validate_text_len($body['startDate'] ?? '', 'Start date', 4, 20, true, false);
        $desc = validate_text_len($body['description'] ?? '', 'Description', 5, 2000, true, true);
        $refUrl = validate_safe_url($body['referenceUrl'] ?? '', 'Reference URL', false);
        if (!$title['valid']) $errors['title'] = $title['error'];
        if (!$start['valid']) $errors['startDate'] = $start['error'];
        if (!$desc['valid']) $errors['description'] = $desc['error'];
        if (!$refUrl['valid']) $errors['referenceUrl'] = $refUrl['error'];
        if (!empty($errors)) throw new ApiException(400, 'Fix highlighted project or experience fields.', $errors);

        $entry += [
            'kind' => $kind,
            'title' => $title['value'],
            'organization' => normalize_text($body['organization'] ?? ''),
            'skillsUsed' => parse_tag_list($body['skillsUsed'] ?? []),
            'startDate' => $start['value'],
            'endDate' => normalize_text($body['endDate'] ?? ''),
            'referenceUrl' => $refUrl['value'],
            'description' => $desc['value'],
        ];
        $col = 'experience_json';
    } else {
        $title = validate_text_len($body['title'] ?? '', 'Achievement title', 2, 160, true, true);
        $issuer = validate_text_len($body['issuer'] ?? '', 'Issuer', 2, 160, true, true);
        $date = validate_text_len($body['date'] ?? '', 'Date', 4, 20, true, false);
        if (!$title['valid']) $errors['title'] = $title['error'];
        if (!$issuer['valid']) $errors['issuer'] = $issuer['error'];
        if (!$date['valid']) $errors['date'] = $date['error'];
        if (!empty($errors)) throw new ApiException(400, 'Fix highlighted achievement fields.', $errors);

        $entry += [
            'title' => $title['value'],
            'issuer' => $issuer['value'],
            'date' => $date['value'],
            'description' => normalize_text($body['description'] ?? ''),
        ];
        if (isset($_FILES['certificateFile']) && is_array($_FILES['certificateFile']) && ($_FILES['certificateFile']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            $uploaded = save_uploaded_file('certificateFile', 'achievements_' . $u['id']);
            $entry['certificate'] = $uploaded + ['uploadedAt' => gmdate('c')];
        }
        $col = 'achievements_json';
    }

    $items = json_arr($profile[$col] ?? null);
    array_unshift($items, $entry);
    db()->prepare("UPDATE student_profiles SET {$col} = ? WHERE user_id = ?")
        ->execute([json_encode_safe($items), $u['id']]);

    $responseEntry = $section === 'achievements' ? student_sanitize_achievement($entry) : $entry;
    send_json(201, ['message' => 'Entry added.', 'entry' => $responseEntry]);
}

function student_delete_profile_item(string $section, string $itemId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $col = match ($section) {
        'education' => 'education_json',
        'experience' => 'experience_json',
        default => 'achievements_json',
    };
    $existing = json_arr($profile[$col] ?? null);
    $items = [];
    foreach ($existing as $item) {
        if (($item['id'] ?? '') === $itemId) {
            if ($section === 'achievements' && !empty($item['certificate']['storagePath'])) {
                delete_upload_file((string)$item['certificate']['storagePath']);
            }
            continue;
        }
        $items[] = $item;
    }
    db()->prepare("UPDATE student_profiles SET {$col} = ? WHERE user_id = ?")
        ->execute([json_encode_safe($items), $u['id']]);
    send_json(200, ['ok' => true]);
}

function student_upload_achievement_certificate(string $itemId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $items = json_arr($profile['achievements_json'] ?? null);

    $foundIndex = null;
    foreach ($items as $idx => $item) {
        if (($item['id'] ?? '') === $itemId) {
            $foundIndex = $idx;
            break;
        }
    }
    if ($foundIndex === null) {
        throw new ApiException(404, 'Achievement record not found.');
    }

    $uploaded = save_uploaded_file('certificateFile', 'achievements_' . $u['id']);
    $oldPath = $items[$foundIndex]['certificate']['storagePath'] ?? null;
    $items[$foundIndex]['certificate'] = $uploaded + ['uploadedAt' => gmdate('c')];

    db()->prepare('UPDATE student_profiles SET achievements_json = ? WHERE user_id = ?')
        ->execute([json_encode_safe($items), $u['id']]);
    if ($oldPath) {
        delete_upload_file((string)$oldPath);
    }

    send_json(200, [
        'message' => 'Achievement certificate uploaded.',
        'entry' => student_sanitize_achievement($items[$foundIndex]),
    ]);
}

function student_download_achievement_certificate(string $itemId): never
{
    $ctx = require_role('student', false, false);
    $profile = student_load_profile_row($ctx['user']['id']);
    $items = json_arr($profile['achievements_json'] ?? null);

    foreach ($items as $item) {
        if (($item['id'] ?? '') === $itemId) {
            $cert = is_array($item['certificate'] ?? null) ? $item['certificate'] : null;
            if (!$cert || empty($cert['storagePath'])) {
                throw new ApiException(404, 'No certificate file is attached to this achievement.');
            }
            send_stored_file(
                (string)$cert['storagePath'],
                (string)($cert['fileName'] ?? 'achievement-certificate'),
                (string)($cert['mimeType'] ?? 'application/octet-stream'),
                request_query('download') === '1'
            );
        }
    }
    throw new ApiException(404, 'Achievement record not found.');
}

function student_delete_achievement_certificate(string $itemId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $items = json_arr($profile['achievements_json'] ?? null);

    $foundIndex = null;
    foreach ($items as $idx => $item) {
        if (($item['id'] ?? '') === $itemId) {
            $foundIndex = $idx;
            break;
        }
    }
    if ($foundIndex === null) {
        throw new ApiException(404, 'Achievement record not found.');
    }

    $oldPath = $items[$foundIndex]['certificate']['storagePath'] ?? null;
    unset($items[$foundIndex]['certificate'], $items[$foundIndex]['hasCertificate']);

    db()->prepare('UPDATE student_profiles SET achievements_json = ? WHERE user_id = ?')
        ->execute([json_encode_safe($items), $u['id']]);
    if ($oldPath) {
        delete_upload_file((string)$oldPath);
    }

    send_json(200, [
        'message' => 'Certificate removed from achievement.',
        'entry' => student_sanitize_achievement($items[$foundIndex]),
    ]);
}

function student_list_documents(): never
{
    $ctx = require_role('student', false, false);
    send_json(200, ['documents' => student_load_documents($ctx['user']['id'])]);
}

function student_upload_document(): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $fields = form_post_fields();
    $cat = portal_catalog();

    $docType = normalize_text($fields['documentType'] ?? '');
    $titleCheck = validate_text_len($fields['title'] ?? '', 'Document title', 2, 160, true, true);
    $errors = [];
    if (!in_array($docType, $cat['documentTypes'], true)) {
        $errors['documentType'] = 'Select a valid document type.';
    }
    if (!$titleCheck['valid']) {
        $errors['title'] = $titleCheck['error'];
    }
    if (!empty($errors)) {
        throw new ApiException(400, 'Fix the highlighted document fields.', $errors);
    }

    $uploaded = save_uploaded_file('file', 'documents/' . $u['id']);
    $submitFlag = strtolower(normalize_text($fields['submitForVerification'] ?? 'true')) !== 'false';
    $status = $submitFlag ? 'Verification Pending' : 'Uploaded';
    $docId = uuid_v4();

    db()->prepare("
        INSERT INTO student_documents (id, student_user_id, document_type, title, file_name, mime_type, file_size, storage_path, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ")->execute([
        $docId, $u['id'], $docType, $titleCheck['value'],
        $uploaded['fileName'], $uploaded['mimeType'], $uploaded['fileSize'], $uploaded['storagePath'], $status,
    ]);

    send_json(201, ['message' => 'Document uploaded (' . $status . ').', 'documentId' => $docId]);
}

function student_submit_document(string $docId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT id, status FROM student_documents WHERE id = ? AND student_user_id = ? LIMIT 1');
    $stmt->execute([$docId, $u['id']]);
    $doc = $stmt->fetch();
    if (!$doc) {
        throw new ApiException(404, 'Document not found.');
    }
    if ($doc['status'] === 'Verified') {
        throw new ApiException(400, 'Document is already verified.');
    }
    db()->prepare("UPDATE student_documents SET status = 'Verification Pending', action_reason = NULL WHERE id = ?")
        ->execute([$docId]);
    send_json(200, ['message' => 'Document submitted for verification.']);
}

function student_replace_document(string $docId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT * FROM student_documents WHERE id = ? AND student_user_id = ? LIMIT 1');
    $stmt->execute([$docId, $u['id']]);
    $doc = $stmt->fetch();
    if (!$doc) {
        throw new ApiException(404, 'Document not found.');
    }
    if ($doc['status'] === 'Verified') {
        throw new ApiException(400, 'Verified documents cannot be replaced.');
    }

    $fields = form_post_fields();
    $titleCheck = validate_text_len($fields['title'] ?? $doc['title'], 'Document title', 2, 160, true, true);
    if (!$titleCheck['valid']) {
        throw new ApiException(400, $titleCheck['error'], ['title' => $titleCheck['error']]);
    }
    $uploaded = save_uploaded_file('file', 'documents/' . $u['id']);
    delete_upload_file($doc['storage_path']);

    db()->prepare("
        UPDATE student_documents
        SET title = ?, file_name = ?, mime_type = ?, file_size = ?, storage_path = ?, status = 'Verification Pending', action_reason = NULL
        WHERE id = ?
    ")->execute([
        $titleCheck['value'],
        $uploaded['fileName'], $uploaded['mimeType'], $uploaded['fileSize'], $uploaded['storagePath'], $docId,
    ]);

    send_json(200, ['message' => 'Document replaced and submitted for verification.']);
}

function student_delete_document(string $docId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT storage_path, status FROM student_documents WHERE id = ? AND student_user_id = ? LIMIT 1');
    $stmt->execute([$docId, $u['id']]);
    $doc = $stmt->fetch();
    if (!$doc) {
        throw new ApiException(404, 'Document not found.');
    }
    if ($doc['status'] === 'Verified') {
        throw new ApiException(400, 'Verified documents cannot be deleted.');
    }
    db()->prepare('DELETE FROM student_documents WHERE id = ?')->execute([$docId]);
    delete_upload_file($doc['storage_path']);
    send_json(200, ['ok' => true]);
}

function student_download_document_file(string $docId): never
{
    $ctx = require_role('student', false, false);
    $stmt = db()->prepare('SELECT * FROM student_documents WHERE id = ? AND student_user_id = ? LIMIT 1');
    $stmt->execute([$docId, $ctx['user']['id']]);
    $doc = $stmt->fetch();
    if (!$doc) {
        throw new ApiException(404, 'Document not found.');
    }
    send_stored_file($doc['storage_path'], $doc['file_name'], $doc['mime_type'], request_query('download') === '1');
}

function student_list_skills(): never
{
    $ctx = require_role('student', false, false);
    $cat = portal_catalog();
    send_json(200, [
        'skills' => student_load_skills($ctx['user']['id']),
        'uploadConfig' => $cat['uploadConfig'],
    ]);
}

function student_add_skill(): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $fields = form_post_fields();
    $errors = [];

    $skillCheck = validate_text_len($fields['skillName'] ?? '', 'Skill name', 2, 100, true, true);
    $certTitleCheck = validate_text_len($fields['certificateTitle'] ?? '', 'Certificate title', 2, 160, true, true);
    $issuerCheck = validate_text_len($fields['issuer'] ?? '', 'Issuing organization', 2, 160, true, true);
    $dateRaw = normalize_text($fields['issueDate'] ?? '');
    $credUrlCheck = validate_safe_url($fields['credentialUrl'] ?? '', 'Credential verification URL', false);

    if (!$skillCheck['valid']) $errors['skillName'] = $skillCheck['error'];
    if (!$certTitleCheck['valid']) $errors['certificateTitle'] = $certTitleCheck['error'];
    if (!$issuerCheck['valid']) $errors['issuer'] = $issuerCheck['error'];
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/', $dateRaw)) {
        $errors['issueDate'] = 'Enter issue date as YYYY-MM or YYYY-MM-DD.';
    }
    if (!$credUrlCheck['valid']) $errors['credentialUrl'] = $credUrlCheck['error'];

    if (!empty($errors)) {
        throw new ApiException(400, 'Fix the highlighted skill and certificate fields.', $errors);
    }

    // Skill is stored ONLY when its required certificate is attached
    $uploaded = save_uploaded_file('certificateFile', 'certificates/' . $u['id']);
    $certId = uuid_v4();
    $skillId = uuid_v4();
    $proficiency = normalize_text($fields['proficiencyLevel'] ?? 'Foundational') ?: 'Foundational';

    db_transaction(function (PDO $pdo) use ($u, $certId, $skillId, $skillCheck, $certTitleCheck, $issuerCheck, $dateRaw, $fields, $credUrlCheck, $uploaded, $proficiency): void {
        $pdo->prepare("
            INSERT INTO certificates (id, student_user_id, title, issuer, issue_date, credential_id, credential_url, file_name, mime_type, file_size, storage_path, verification_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verification Pending')
        ")->execute([
            $certId,
            $u['id'],
            $certTitleCheck['value'],
            $issuerCheck['value'],
            $dateRaw,
            normalize_text($fields['credentialId'] ?? '') ?: null,
            $credUrlCheck['value'] ?: null,
            $uploaded['fileName'],
            $uploaded['mimeType'],
            $uploaded['fileSize'],
            $uploaded['storagePath'],
        ]);

        $pdo->prepare("
            INSERT INTO student_skills (id, student_user_id, certificate_id, skill_name, proficiency_level)
            VALUES (?, ?, ?, ?, ?)
        ")->execute([$skillId, $u['id'], $certId, $skillCheck['value'], $proficiency]);
    });

    send_json(201, [
        'message' => 'Skill added with attached certificate (Verification Pending).',
        'skillId' => $skillId,
        'certificateId' => $certId,
    ]);
}

function student_download_skill_certificate(string $skillId): never
{
    $ctx = require_role('student', false, false);
    $stmt = db()->prepare("
        SELECT c.storage_path, c.file_name, c.mime_type
        FROM student_skills s
        INNER JOIN certificates c ON c.id = s.certificate_id
        WHERE s.id = ? AND s.student_user_id = ?
        LIMIT 1
    ");
    $stmt->execute([$skillId, $ctx['user']['id']]);
    $row = $stmt->fetch();
    if (!$row) {
        throw new ApiException(404, 'Skill certificate not found.');
    }
    send_stored_file($row['storage_path'], $row['file_name'], $row['mime_type'], request_query('download') === '1');
}

function student_update_skill_certificate(string $skillId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $stmt = db()->prepare("
        SELECT s.id AS skill_id, c.*
        FROM student_skills s
        INNER JOIN certificates c ON c.id = s.certificate_id
        WHERE s.id = ? AND s.student_user_id = ?
        LIMIT 1
    ");
    $stmt->execute([$skillId, $u['id']]);
    $row = $stmt->fetch();
    if (!$row) {
        throw new ApiException(404, 'Skill certificate not found.');
    }
    if ($row['verification_status'] === 'Verified') {
        throw new ApiException(400, 'Verified certificates cannot be modified.');
    }

    $fields = form_post_fields();
    $errors = [];
    $certTitleCheck = validate_text_len($fields['certificateTitle'] ?? $row['title'], 'Certificate title', 2, 160, true, true);
    $issuerCheck = validate_text_len($fields['issuer'] ?? $row['issuer'], 'Issuing organization', 2, 160, true, true);
    $dateRaw = normalize_text($fields['issueDate'] ?? $row['issue_date']);
    $credUrlCheck = validate_safe_url($fields['credentialUrl'] ?? ($row['credential_url'] ?? ''), 'Credential verification URL', false);

    if (!$certTitleCheck['valid']) $errors['certificateTitle'] = $certTitleCheck['error'];
    if (!$issuerCheck['valid']) $errors['issuer'] = $issuerCheck['error'];
    if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/', $dateRaw)) {
        $errors['issueDate'] = 'Enter issue date as YYYY-MM or YYYY-MM-DD.';
    }
    if (!$credUrlCheck['valid']) $errors['credentialUrl'] = $credUrlCheck['error'];
    if (!empty($errors)) {
        throw new ApiException(400, 'Fix highlighted certificate fields.', $errors);
    }

    $filesSource = (request_method() === 'PUT' && str_contains(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data'))
        ? multipart_put_data()['files']
        : $_FILES;
    $hasNewFile = isset($filesSource['certificateFile']) && ($filesSource['certificateFile']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK;

    $fileMeta = [
        'fileName' => $row['file_name'],
        'mimeType' => $row['mime_type'],
        'fileSize' => (int)$row['file_size'],
        'storagePath' => $row['storage_path'],
    ];
    if ($hasNewFile) {
        $fileMeta = save_uploaded_file('certificateFile', 'certificates/' . $u['id']);
        delete_upload_file($row['storage_path']);
    }

    db()->prepare("
        UPDATE certificates
        SET title = ?, issuer = ?, issue_date = ?, credential_id = ?, credential_url = ?,
            file_name = ?, mime_type = ?, file_size = ?, storage_path = ?,
            verification_status = 'Verification Pending', action_reason = NULL
        WHERE id = ?
    ")->execute([
        $certTitleCheck['value'],
        $issuerCheck['value'],
        $dateRaw,
        normalize_text($fields['credentialId'] ?? '') ?: null,
        $credUrlCheck['value'] ?: null,
        $fileMeta['fileName'],
        $fileMeta['mimeType'],
        $fileMeta['fileSize'],
        $fileMeta['storagePath'],
        $row['id'],
    ]);

    send_json(200, ['message' => 'Certificate updated and submitted for verification.']);
}

function student_delete_skill(string $skillId): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $stmt = db()->prepare("
        SELECT s.id, s.certificate_id, c.storage_path
        FROM student_skills s
        INNER JOIN certificates c ON c.id = s.certificate_id
        WHERE s.id = ? AND s.student_user_id = ?
        LIMIT 1
    ");
    $stmt->execute([$skillId, $u['id']]);
    $row = $stmt->fetch();
    if (!$row) {
        throw new ApiException(404, 'Skill not found.');
    }
    db_transaction(function (PDO $pdo) use ($row): void {
        $pdo->prepare('DELETE FROM student_skills WHERE id = ?')->execute([$row['id']]);
        $pdo->prepare('DELETE FROM certificates WHERE id = ?')->execute([$row['certificate_id']]);
    });
    delete_upload_file($row['storage_path']);
    send_json(200, ['ok' => true]);
}

function student_list_opportunities(): never
{
    $ctx = require_role('student', true, false);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $all = student_fetch_approved_opportunities($u, $profile, 'opportunity');

    $q = strtolower(request_query('q'));
    $type = strtolower(request_query('type'));
    $mode = strtolower(request_query('mode'));
    $skill = strtolower(request_query('skill'));
    $elig = strtolower(request_query('eligibility'));
    $openOnly = request_query('openOnly') === '1';
    $sort = strtolower(request_query('sort'));

    $filtered = array_values(array_filter($all, static function (array $o) use ($q, $type, $mode, $skill, $elig, $openOnly): bool {
        if ($q !== '') {
            $hay = strtolower($o['title'] . ' ' . $o['companyName'] . ' ' . $o['description'] . ' ' . implode(' ', $o['skillsRequired']));
            if (!str_contains($hay, $q)) return false;
        }
        if ($type !== '' && strtolower($o['type']) !== $type) return false;
        if ($mode !== '' && strtolower($o['deliveryMode']) !== $mode) return false;
        if ($skill !== '') {
            $skStr = strtolower(implode(' ', $o['skillsRequired']));
            if (!str_contains($skStr, $skill)) return false;
        }
        if ($elig !== '' && strtolower($o['eligibilityAssessment']['status']) !== $elig) return false;
        if ($openOnly && !empty($o['deadlinePassed'])) return false;
        return true;
    }));

    if ($sort === 'deadline') {
        usort($filtered, static function (array $a, array $b): int {
            $da = $a['deadline'] ?? '9999-12-31';
            $db = $b['deadline'] ?? '9999-12-31';
            return strcmp($da, $db);
        });
    }

    send_json(200, ['opportunities' => $filtered]);
}

function student_get_opportunity(string $oppId): never
{
    $ctx = require_role('student', true, false);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    foreach (student_fetch_approved_opportunities($u, $profile, 'opportunity') as $o) {
        if ($o['id'] === $oppId) {
            send_json(200, ['opportunity' => $o, 'studentDocuments' => student_load_documents($u['id'])]);
        }
    }
    throw new ApiException(404, 'Approved opportunity not found for your institution.');
}

function student_apply_opportunity(string $oppId): never
{
    $ctx = require_role('student', true, true);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);

    $target = null;
    foreach (student_fetch_approved_opportunities($u, $profile, 'opportunity') as $o) {
        if ($o['id'] === $oppId) {
            $target = $o;
            break;
        }
    }
    if (!$target) {
        throw new ApiException(404, 'Opportunity is not active or not approved for your institution.');
    }

    // Prevent duplicate applications
    $dup = db()->prepare('SELECT id FROM applications WHERE opportunity_id = ? AND applicant_user_id = ? LIMIT 1');
    $dup->execute([$oppId, $u['id']]);
    if ($dup->fetch()) {
        throw new ApiException(409, 'You have already applied to this opportunity.');
    }

    // Enforce mandatory eligibility and required documents
    if (!$target['eligibilityAssessment']['eligible']) {
        throw new ApiException(400, implode(' ', $target['eligibilityAssessment']['blockers']));
    }

    $body = request_json();
    $coverNote = normalize_text($body['coverNote'] ?? '');
    $sharedIds = is_array($body['sharedDocumentIds'] ?? null) ? $body['sharedDocumentIds'] : [];

    // Verify selected shared documents belong to this student
    $docs = student_load_documents($u['id']);
    $ownDocIds = array_column($docs, 'id');
    $validSharedIds = array_values(array_intersect($ownDocIds, array_map('strval', $sharedIds)));
    if (empty($validSharedIds) && !empty($target['requiredDocuments'])) {
        foreach ($docs as $d) {
            foreach ($target['requiredDocuments'] as $reqType) {
                if (strcasecmp($d['documentType'], $reqType) === 0) {
                    $validSharedIds[] = $d['id'];
                }
            }
        }
        $validSharedIds = array_values(array_unique($validSharedIds));
    }

    $appId = uuid_v4();
    db_transaction(function (PDO $pdo) use ($appId, $oppId, $target, $u, $coverNote, $validSharedIds): void {
        $pdo->prepare("
            INSERT INTO applications
                (id, opportunity_id, opportunity_review_id, applicant_user_id, applicant_role, institution_id, company_id, status, cover_note, shared_document_ids_json, eligibility_snapshot_json)
            VALUES (?, ?, ?, ?, 'student', ?, ?, 'Applied', ?, ?, ?)
        ")->execute([
            $appId,
            $oppId,
            $target['reviewId'],
            $u['id'],
            $u['institution_id'],
            $target['companyId'],
            $coverNote ?: null,
            json_encode_safe($validSharedIds),
            json_encode_safe($target['eligibilityAssessment']),
        ]);

        $pdo->prepare("
            INSERT INTO application_status_history (id, application_id, status, note, updated_by_user_id)
            VALUES (?, ?, 'Applied', 'Application submitted by student.', ?)
        ")->execute([uuid_v4(), $appId, $u['id']]);
    });

    notify_role_users('company', [
        'type' => 'application',
        'title' => 'New student application received',
        'message' => ($u['full_name'] ?: $u['email']) . " applied for {$target['title']}.",
        'targetModule' => 'company',
        'targetView' => 'applications',
        'targetId' => $appId,
    ], null, $target['companyId']);

    notify_role_users('institution', [
        'type' => 'application',
        'title' => 'Student application submitted',
        'message' => ($u['full_name'] ?: $u['email']) . " applied for {$target['title']} ({$target['companyName']}).",
        'targetModule' => 'institute',
        'targetView' => 'applications',
        'targetId' => $appId,
    ], $u['institution_id'], null);

    send_json(201, ['message' => 'Application submitted successfully.', 'applicationId' => $appId]);
}

function student_list_applications(): never
{
    $ctx = require_role('student', false, false);
    $u = $ctx['user'];

    $stmt = db()->prepare("
        SELECT a.*, o.title AS opp_title, o.type AS opp_type, o.delivery_mode, o.location, c.name AS company_name
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        WHERE a.applicant_user_id = ?
        ORDER BY a.submitted_at DESC
    ");
    $stmt->execute([$u['id']]);
    $rows = $stmt->fetchAll();

    $histStmt = db()->prepare('SELECT status, note, created_at FROM application_status_history WHERE application_id = ? ORDER BY created_at ASC');
    $apps = [];
    foreach ($rows as $row) {
        $histStmt->execute([$row['id']]);
        $history = array_map(static fn(array $h): array => [
            'status' => $h['status'],
            'note' => $h['note'] ?? '',
            'updatedAt' => to_iso($h['created_at']),
        ], $histStmt->fetchAll());

        $apps[] = [
            'id' => $row['id'],
            'opportunityId' => $row['opportunity_id'],
            'opportunityReviewId' => $row['opportunity_review_id'],
            'status' => $row['status'],
            'coverNote' => $row['cover_note'] ?? '',
            'submittedAt' => to_iso($row['submitted_at']),
            'updatedAt' => to_iso($row['updated_at']),
            'statusHistory' => $history,
            'opportunity' => [
                'id' => $row['opportunity_id'],
                'title' => $row['opp_title'],
                'type' => $row['opp_type'],
                'companyName' => $row['company_name'],
                'deliveryMode' => $row['delivery_mode'],
                'location' => $row['location'] ?? '',
            ],
        ];
    }

    send_json(200, ['applications' => $apps]);
}

function student_list_trainings(): never
{
    $ctx = require_role('student', true, false);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    send_json(200, ['trainings' => student_fetch_approved_opportunities($u, $profile, 'training')]);
}

function student_register_training(string $oppId): never
{
    $ctx = require_role('student', true, true);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);

    $target = null;
    foreach (student_fetch_approved_opportunities($u, $profile, 'training') as $tr) {
        if ($tr['id'] === $oppId) {
            $target = $tr;
            break;
        }
    }
    if (!$target) {
        throw new ApiException(404, 'Approved training program not found for your institution.');
    }
    if (!$target['eligibilityAssessment']['eligible']) {
        throw new ApiException(400, implode(' ', $target['eligibilityAssessment']['blockers']));
    }
    if ($target['deadlinePassed']) {
        throw new ApiException(400, 'Registration deadline has passed.');
    }

    db_transaction(function (PDO $pdo) use ($oppId, $target, $u): void {
        // Lock opportunity row so concurrent registrations cannot exceed capacity
        $lock = $pdo->prepare('SELECT capacity FROM opportunities WHERE id = ? FOR UPDATE');
        $lock->execute([$oppId]);
        $oppRow = $lock->fetch();

        $existing = $pdo->prepare('SELECT id, status FROM training_registrations WHERE opportunity_id = ? AND user_id = ? LIMIT 1');
        $existing->execute([$oppId, $u['id']]);
        $exRow = $existing->fetch();
        if ($exRow && $exRow['status'] !== 'Cancelled') {
            throw new ApiException(409, 'You are already registered for this training program.');
        }

        if ($oppRow && $oppRow['capacity'] !== null) {
            $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM training_registrations WHERE opportunity_id = ? AND status != 'Cancelled'");
            $cntStmt->execute([$oppId]);
            if ((int)$cntStmt->fetchColumn() >= (int)$oppRow['capacity']) {
                throw new ApiException(409, 'This training program has reached maximum capacity.');
            }
        }

        if ($exRow) {
            $pdo->prepare("UPDATE training_registrations SET status = 'Registered', registered_at = UTC_TIMESTAMP() WHERE id = ?")
                ->execute([$exRow['id']]);
        } else {
            $pdo->prepare("
                INSERT INTO training_registrations (id, opportunity_id, opportunity_review_id, user_id, user_role, institution_id, status)
                VALUES (?, ?, ?, ?, 'student', ?, 'Registered')
            ")->execute([uuid_v4(), $oppId, $target['reviewId'], $u['id'], $u['institution_id']]);
        }
    });

    send_json(201, ['message' => 'Registered for ' . $target['title'] . '.']);
}

function student_cancel_training(string $oppId): never
{
    $ctx = require_role('student', true, true);
    $stmt = db()->prepare("
        UPDATE training_registrations SET status = 'Cancelled'
        WHERE opportunity_id = ? AND user_id = ? AND status = 'Registered'
    ");
    $stmt->execute([$oppId, $ctx['user']['id']]);
    send_json(200, ['ok' => true]);
}

function student_list_internships(): never
{
    $ctx = require_role('student', false, false);
    $stmt = db()->prepare("
        SELECT ir.*, c.name AS company_name
        FROM internship_records ir
        INNER JOIN companies c ON c.id = ir.company_id
        WHERE ir.student_user_id = ?
        ORDER BY ir.created_at DESC
    ");
    $stmt->execute([$ctx['user']['id']]);
    $out = [];
    foreach ($stmt->fetchAll() as $row) {
        $out[] = [
            'id' => $row['id'],
            'opportunityId' => $row['opportunity_id'],
            'title' => $row['title'],
            'companyName' => $row['company_name'],
            'deliveryMode' => $row['delivery_mode'] ?? '',
            'location' => $row['location'] ?? '',
            'startDate' => $row['start_date'],
            'endDate' => $row['end_date'],
            'mentorName' => $row['mentor_name'] ?? '',
            'mentorTitle' => $row['mentor_title'] ?? '',
            'mentorContactAuthorized' => $row['mentor_contact_authorized'] ?? '',
            'progressStatus' => $row['progress_status'],
            'milestones' => json_arr($row['milestones_json'] ?? null),
            'mentorFeedback' => json_arr($row['mentor_feedback_json'] ?? null),
            'completionRecord' => $row['progress_status'] === 'Completed' ? [
                'summary' => $row['completion_summary'] ?? '',
                'completedAt' => to_iso($row['completed_at']),
            ] : null,
        ];
    }
    send_json(200, ['internships' => $out]);
}

function student_list_events(): never
{
    $ctx = require_role('student', true, false);
    $u = $ctx['user'];

    $stmt = db()->prepare("
        SELECT e.*, c.name AS company_name,
               rep.representative_name, rep.position_title, rep.expertise, rep.experience, rep.biography,
               er.status AS my_reg_status
        FROM institution_event_requests e
        INNER JOIN companies c ON c.id = e.company_id
        LEFT JOIN event_representatives rep ON rep.event_request_id = e.id
        LEFT JOIN event_registrations er ON er.event_request_id = e.id AND er.user_id = ? AND er.status != 'Cancelled'
        WHERE e.institution_id = ?
          AND e.response_status = 'Accepted'
          AND e.intended_audience IN ('Students', 'Both')
        ORDER BY e.event_date ASC
    ");
    $stmt->execute([$u['id'], $u['institution_id']]);

    $events = [];
    foreach ($stmt->fetchAll() as $row) {
        $cap = $row['capacity'] !== null ? (int)$row['capacity'] : (int)$row['expected_participants'];
        $cntStmt = db()->prepare("SELECT COUNT(*) FROM event_registrations WHERE event_request_id = ? AND status = 'Registered'");
        $cntStmt->execute([$row['id']]);
        $used = (int)$cntStmt->fetchColumn();
        $remaining = max(0, $cap - $used);

        $events[] = [
            'id' => $row['id'],
            'title' => $row['title'],
            'type' => $row['event_type'],
            'topic' => $row['topic'],
            'companyName' => $row['company_name'],
            'description' => $row['description'],
            'dateTime' => $row['event_date'] . 'T' . $row['event_time'],
            'venueOrMode' => $row['venue_or_mode'],
            'locationOrLink' => $row['location_or_link'] ?? '',
            'intendedAudience' => $row['intended_audience'],
            'capacity' => $cap,
            'seatsRemaining' => $remaining,
            'registrationDeadline' => $row['registration_deadline'],
            'canRegister' => $remaining > 0 && (empty($row['registration_deadline']) || $row['registration_deadline'] >= gmdate('Y-m-d')),
            'myRegistration' => $row['my_reg_status'] ? ['status' => $row['my_reg_status']] : null,
            'representativeInfo' => $row['representative_name'] ? [
                'name' => $row['representative_name'],
                'title' => $row['position_title'],
                'organization' => $row['company_name'],
                'expertise' => $row['expertise'],
                'experience' => $row['experience'],
                'biography' => $row['biography'],
            ] : null,
        ];
    }

    send_json(200, ['events' => $events]);
}

function student_register_event(string $eventId): never
{
    $ctx = require_role('student', true, true);
    $u = $ctx['user'];
    $body = request_json();
    $action = strtolower(normalize_text($body['action'] ?? 'register'));
    $status = $action === 'interest' ? 'Interested' : 'Registered';

    $evStmt = db()->prepare("
        SELECT id FROM institution_event_requests
        WHERE id = ? AND institution_id = ? AND response_status = 'Accepted' AND intended_audience IN ('Students', 'Both')
        LIMIT 1
    ");
    $evStmt->execute([$eventId, $u['institution_id']]);
    if (!$evStmt->fetch()) {
        throw new ApiException(404, 'Event not found or not open for student registration.');
    }

    db()->prepare("
        INSERT INTO event_registrations (id, event_request_id, user_id, user_role, status)
        VALUES (?, ?, ?, 'student', ?)
        ON DUPLICATE KEY UPDATE status = VALUES(status)
    ")->execute([uuid_v4(), $eventId, $u['id'], $status]);

    send_json(201, ['message' => $status === 'Interested' ? 'Interest recorded.' : 'Registered for event.']);
}

function student_cancel_event(string $eventId): never
{
    $ctx = require_role('student', true, true);
    db()->prepare("UPDATE event_registrations SET status = 'Cancelled' WHERE event_request_id = ? AND user_id = ?")
        ->execute([$eventId, $ctx['user']['id']]);
    send_json(200, ['ok' => true]);
}

function student_build_portfolio(array $userRow, array $profileRow): array
{
    $formatted = student_format_profile($profileRow);
    $skills = student_load_skills($userRow['id']);

    $trStmt = db()->prepare("
        SELECT o.title, o.delivery_mode, c.name AS company_name
        FROM training_registrations tr
        INNER JOIN opportunities o ON o.id = tr.opportunity_id
        INNER JOIN companies c ON c.id = o.company_id
        WHERE tr.user_id = ? AND tr.status = 'Completed'
    ");
    $trStmt->execute([$userRow['id']]);
    $completedTrainings = array_map(static fn(array $r): array => [
        'title' => $r['title'],
        'companyName' => $r['company_name'],
        'deliveryMode' => $r['delivery_mode'],
    ], $trStmt->fetchAll());

    $intStmt = db()->prepare("
        SELECT ir.*, c.name AS company_name
        FROM internship_records ir
        INNER JOIN companies c ON c.id = ir.company_id
        WHERE ir.student_user_id = ? AND ir.progress_status = 'Completed'
    ");
    $intStmt->execute([$userRow['id']]);
    $completedInternships = array_map(static fn(array $r): array => [
        'title' => $r['title'],
        'companyName' => $r['company_name'],
        'startDate' => $r['start_date'],
        'endDate' => $r['end_date'],
        'completionRecord' => ['summary' => $r['completion_summary'] ?? ''],
    ], $intStmt->fetchAll());

    return [
        'student' => [
            'fullName' => $userRow['full_name'] ?? '',
            'email' => $userRow['email'],
            'phone' => $userRow['phone'] ?? '',
            'institutionName' => $userRow['institution_name'] ?? '',
            'department' => $formatted['department'],
            'program' => $formatted['program'],
            'studyYear' => $formatted['studyYear'],
            'verificationStatus' => $userRow['verification_status'],
        ],
        'profile' => $formatted,
        'skills' => $skills,
        'education' => $formatted['education'],
        'experienceAndProjects' => $formatted['experienceAndProjects'],
        'completedTrainings' => $completedTrainings,
        'internships' => $completedInternships,
        'achievements' => $formatted['achievements'],
        'settings' => $formatted['portfolioSettings'],
    ];
}

function student_get_portfolio(): never
{
    $ctx = require_role('student', false, false);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    send_json(200, ['portfolio' => student_build_portfolio($u, $profile)]);
}

function student_update_portfolio_settings(): never
{
    $ctx = require_role('student', false, true);
    $u = $ctx['user'];
    $profile = student_load_profile_row($u['id']);
    $body = request_json();

    $vis = strtolower(normalize_text($body['visibility'] ?? 'institution'));
    if (!in_array($vis, ['private', 'institution', 'link'], true)) {
        throw new ApiException(400, 'Select a valid portfolio visibility setting.');
    }

    $token = $profile['portfolio_share_token'];
    if ($vis === 'link' && empty($token)) {
        $token = bin2hex(random_bytes(16));
    }

    $settings = [
        'showContact' => (bool)($body['showContact'] ?? false),
        'showEducation' => (bool)($body['showEducation'] ?? true),
        'showProjects' => (bool)($body['showProjects'] ?? true),
        'showTrainings' => (bool)($body['showTrainings'] ?? true),
        'showInternships' => (bool)($body['showInternships'] ?? true),
        'showAchievements' => (bool)($body['showAchievements'] ?? true),
    ];

    db()->prepare('UPDATE student_profiles SET portfolio_visibility = ?, portfolio_share_token = ?, portfolio_settings_json = ? WHERE user_id = ?')
        ->execute([$vis, $token, json_encode_safe($settings), $u['id']]);

    send_json(200, ['message' => 'Portfolio sharing settings saved.']);
}

function student_shared_portfolio(string $token): never
{
    $stmt = db()->prepare("SELECT * FROM student_profiles WHERE portfolio_share_token = ? AND portfolio_visibility = 'link' LIMIT 1");
    $stmt->execute([$token]);
    $profile = $stmt->fetch();
    if (!$profile) {
        throw new ApiException(404, 'Shared portfolio link is unavailable or disabled.');
    }
    $user = load_full_user_by_id($profile['user_id']);
    if (!$user || (int)$user['is_active'] !== 1) {
        throw new ApiException(404, 'Shared portfolio unavailable.');
    }

    $portfolio = student_build_portfolio($user, $profile);
    $settings = $portfolio['settings'];
    if (!$settings['showContact']) {
        $portfolio['student']['email'] = '';
        $portfolio['student']['phone'] = '';
    }
    if (!$settings['showEducation']) $portfolio['education'] = [];
    if (!$settings['showProjects']) $portfolio['experienceAndProjects'] = [];
    if (!$settings['showTrainings']) $portfolio['completedTrainings'] = [];
    if (!$settings['showInternships']) $portfolio['internships'] = [];
    if (!$settings['showAchievements']) $portfolio['achievements'] = [];

    send_json(200, ['portfolio' => $portfolio]);
}

function module_list_notifications(string $role): never
{
    $ctx = require_role($role, false, false);
    $u = $ctx['user'];
    $stmt = db()->prepare('
        SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView,
               target_id AS targetId, is_read, created_at AS createdAt
        FROM notifications
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 60
    ');
    $stmt->execute([$u['id']]);
    $items = [];
    $unread = 0;
    foreach ($stmt->fetchAll() as $row) {
        $isRead = (int)$row['is_read'] === 1;
        if (!$isRead) $unread++;
        $items[] = [
            'id' => $row['id'],
            'type' => $row['type'],
            'title' => $row['title'],
            'message' => $row['message'],
            'targetModule' => $row['targetModule'],
            'targetView' => $row['targetView'],
            'targetId' => $row['targetId'],
            'isRead' => $isRead,
            'createdAt' => to_iso($row['createdAt']),
        ];
    }
    send_json(200, ['notifications' => $items, 'unreadCount' => $unread]);
}

function module_mark_all_notifications_read(string $role): never
{
    $ctx = require_role($role, false, true);
    db()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
    send_json(200, ['ok' => true]);
}

function module_mark_notification_read(string $role, string $notifId): never
{
    $ctx = require_role($role, false, true);
    db()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')->execute([$notifId, $ctx['user']['id']]);
    send_json(200, ['ok' => true]);
}
