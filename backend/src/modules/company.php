<?php

declare(strict_types=1);

function company_audience_to_enum(mixed $aud): string
{
    if (is_array($aud)) {
        $lower = array_map(static fn($v): string => strtolower((string)$v), $aud);
        $hasStu = in_array('student', $lower, true) || in_array('students', $lower, true);
        $hasFac = in_array('faculty', $lower, true);
        if ($hasStu && $hasFac) return 'Both';
        if ($hasFac) return 'Faculty';
        return 'Students';
    }
    $s = strtolower((string)$aud);
    if ($s === 'both' || ($s !== '' && str_contains($s, 'both'))) return 'Both';
    if ($s === 'faculty') return 'Faculty';
    return 'Students';
}

function company_enum_to_audience_array(string $enumVal): array
{
    if ($enumVal === 'Both') return ['student', 'faculty'];
    if ($enumVal === 'Faculty') return ['faculty'];
    return ['student'];
}

function company_format_post(array $row, array $reviews): array
{
    $firstRev = $reviews[0] ?? null;
    $decision = $firstRev ? $firstRev['decision'] : 'Pending';
    $approvalLabel = $decision;
    if ($decision === 'Returned for Edits') {
        $approvalLabel = 'Returned';
    } elseif ($decision === 'Pending' && ($row['status'] ?? '') === 'Paused' && ($firstRev['decision_reason'] ?? '') === 'Draft') {
        $approvalLabel = 'Draft';
    }

    $mand = json_arr($row['mandatory_eligibility_json'] ?? null);
    $pref = json_arr($row['preferred_eligibility_json'] ?? null);
    $skills = json_arr($row['skills_json'] ?? null);

    $cntStmt = db()->prepare("SELECT COUNT(*) FROM applications WHERE opportunity_id = ?");
    $cntStmt->execute([$row['id']]);
    $appCount = (int)$cntStmt->fetchColumn();

    $trCntStmt = db()->prepare("SELECT COUNT(*) FROM training_registrations WHERE opportunity_id = ? AND status != 'Cancelled'");
    $trCntStmt->execute([$row['id']]);
    $regCount = (int)$trCntStmt->fetchColumn();
    $cap = $row['capacity'] !== null ? (int)$row['capacity'] : null;

    $progStatus = 'Upcoming';
    if ($row['status'] === 'Withdrawn' || $row['status'] === 'Closed') {
        $progStatus = 'Cancelled';
    } elseif (!empty($row['end_date']) && $row['end_date'] < gmdate('Y-m-d')) {
        $progStatus = 'Completed';
    } elseif (!empty($row['start_date']) && $row['start_date'] <= gmdate('Y-m-d')) {
        $progStatus = 'Ongoing';
    }

    return [
        'id' => $row['id'],
        'companyId' => $row['company_id'],
        'institutionId' => $firstRev['institution_id'] ?? '',
        'institutionName' => $firstRev['institution_name'] ?? 'Multiple / Pending',
        'reviews' => $reviews,
        'title' => $row['title'],
        'type' => $row['type'],
        'programType' => $row['type'],
        'description' => $row['description'],
        'audience' => company_enum_to_audience_array($row['audience']),
        'deliveryMode' => $row['delivery_mode'],
        'location' => $row['location'] ?? '',
        'duration' => $row['schedule_text'] ?? '',
        'scheduleText' => $row['schedule_text'] ?? '',
        'stipendOrSalary' => $row['stipend_or_compensation'] ?? '',
        'startDate' => $row['start_date'],
        'endDate' => $row['end_date'],
        'deadline' => $row['deadline'],
        'registrationDeadline' => $row['deadline'],
        'capacity' => $cap,
        'registeredCount' => $regCount,
        'seatsRemaining' => $cap !== null ? max(0, $cap - $regCount) : null,
        'applicationsCount' => $appCount,
        'requiredSkills' => $skills,
        'topics' => $skills,
        'preferredSkills' => $pref['preferredSkills'] ?? [],
        'expectedProficiency' => $pref['expectedProficiency'] ?? 'Intermediate',
        'requiredDocuments' => json_arr($row['required_documents_json'] ?? null),
        'eligibility' => [
            'allowedDepartments' => $mand['departments'] ?? [],
            'allowedPrograms' => $mand['programs'] ?? [],
            'allowedStudyYears' => $mand['studyYears'] ?? [],
            'allowedDesignations' => $mand['designations'] ?? [],
            'minCgpa' => $mand['minCgpa'] ?? null,
            'backlogRule' => $mand['backlogRule'] ?? 'No backlog restriction',
            'experienceRequirements' => $mand['experienceRequirements'] ?? '',
            'preferredCriteria' => $pref['preferredCriteria'] ?? '',
            'notes' => $pref['notes'] ?? '',
            'requireVerifiedDocuments' => (bool)($mand['requireVerifiedDocuments'] ?? false),
            'requireExpertise' => (bool)($mand['requireExpertise'] ?? false),
        ],
        'isPaid' => (int)$row['is_paid'] === 1,
        'price' => (float)$row['fee_amount'],
        'currency' => $row['currency'] ?? 'INR',
        'priceDisplay' => format_price_display($row),
        'feeIncludes' => $row['fee_includes'] ?? '',
        'paymentTerms' => $row['payment_terms'] ?? '',
        'cancellationTerms' => $row['cancellation_terms'] ?? '',
        'status' => compute_opportunity_effective_status($row),
        'programStatus' => $progStatus,
        'institutionApprovalStatus' => $approvalLabel,
        'reviewReason' => $firstRev['decision_reason'] ?? null,
        'createdAt' => to_iso($row['created_at']),
        'updatedAt' => to_iso($row['updated_at']),
    ];
}

function company_load_post_by_id(string $companyId, string $oppId): ?array
{
    $stmt = db()->prepare('SELECT * FROM opportunities WHERE id = ? AND company_id = ? LIMIT 1');
    $stmt->execute([$oppId, $companyId]);
    $row = $stmt->fetch();
    if (!$row) {
        return null;
    }
    $revStmt = db()->prepare("
        SELECT r.*, i.name AS institution_name
        FROM opportunity_reviews r
        INNER JOIN institutions i ON i.id = r.institution_id
        WHERE r.opportunity_id = ?
        ORDER BY i.name ASC
    ");
    $revStmt->execute([$oppId]);
    return company_format_post($row, $revStmt->fetchAll());
}

function company_load_posts(string $companyId, string $recordKind): array
{
    $stmt = db()->prepare("SELECT * FROM opportunities WHERE company_id = ? AND record_kind = ? ORDER BY created_at DESC");
    $stmt->execute([$companyId, $recordKind]);
    $rows = $stmt->fetchAll();

    $revStmt = db()->prepare("
        SELECT r.*, i.name AS institution_name
        FROM opportunity_reviews r
        INNER JOIN institutions i ON i.id = r.institution_id
        WHERE r.opportunity_id = ?
        ORDER BY i.name ASC
    ");

    $out = [];
    foreach ($rows as $row) {
        $revStmt->execute([$row['id']]);
        $revs = $revStmt->fetchAll();
        $out[] = company_format_post($row, $revs);
    }
    return $out;
}

function company_format_application(array $row): array
{
    $isFaculty = $row['applicant_role'] === 'faculty';
    $histStmt = db()->prepare('
        SELECT h.status, h.note, h.created_at, u.full_name AS actor_name, u.role AS actor_role
        FROM application_status_history h
        LEFT JOIN users u ON u.id = h.updated_by_user_id
        WHERE h.application_id = ?
        ORDER BY h.created_at ASC
    ');
    $histStmt->execute([$row['id']]);
    $history = array_map(static fn(array $h): array => [
        'status' => $h['status'],
        'note' => $h['note'] ?? '',
        'actorName' => $h['actor_name'] ?? 'System',
        'actorRole' => $h['actor_role'] ?? '',
        'createdAt' => to_iso($h['created_at']),
    ], $histStmt->fetchAll());

    $sharedDocs = [];
    if (!$isFaculty) {
        $docIds = json_arr($row['shared_document_ids_json'] ?? null);
        if (!empty($docIds)) {
            $placeholders = implode(',', array_fill(0, count($docIds), '?'));
            $dStmt = db()->prepare("SELECT id, document_type, title, file_name, status FROM student_documents WHERE student_user_id = ? AND id IN ({$placeholders})");
            $dStmt->execute(array_merge([$row['applicant_user_id']], $docIds));
            foreach ($dStmt->fetchAll() as $d) {
                $sharedDocs[] = [
                    'id' => $d['id'],
                    'documentType' => $d['document_type'],
                    'title' => $d['title'],
                    'fileName' => $d['file_name'],
                    'status' => $d['status'],
                ];
            }
        }
    }

    $eligSnap = json_arr($row['eligibility_snapshot_json'] ?? null);
    $checks = [];
    foreach ($eligSnap['blockers'] ?? [] as $b) {
        $checks[] = ['criterion' => 'Requirement', 'detail' => $b, 'status' => 'unmet'];
    }
    if (empty($checks)) {
        $checks[] = ['criterion' => 'Mandatory Criteria', 'detail' => 'All mandatory criteria verified at application.', 'status' => 'met'];
    }

    $recNotes = json_arr($row['recruiter_notes'] ?? null);

    return [
        'id' => $row['id'],
        'opportunityId' => $row['opportunity_id'],
        'opportunityTitle' => $row['opp_title'],
        'opportunityType' => $row['opp_type'],
        'institutionId' => $row['institution_id'],
        'institutionName' => $row['institution_name'],
        'applicantType' => $row['applicant_role'],
        'status' => $row['status'],
        'coverNote' => $row['cover_note'] ?? '',
        'interviewStage' => $recNotes['interviewStage'] ?? '',
        'interviewDate' => $recNotes['interviewDate'] ?? '',
        'interviewNotes' => $recNotes['interviewNotes'] ?? '',
        'submittedAt' => to_iso($row['submitted_at']),
        'updatedAt' => to_iso($row['updated_at']),
        'candidate' => [
            'id' => $row['applicant_user_id'],
            'fullName' => $row['full_name'] ?? '',
            'email' => $row['email'],
            'department' => $isFaculty ? ($row['faculty_department'] ?? '') : ($row['student_department'] ?? ''),
            'program' => $row['student_program'] ?? '',
            'studyYear' => $row['student_study_year'] ?? '',
            'cgpa' => $row['student_cgpa'] !== null ? (float)$row['student_cgpa'] : null,
            'cgpaNotApplicable' => !empty(json_arr($row['student_portfolio_settings_json'] ?? null)['cgpaNotApplicable']),
            'designation' => $row['faculty_designation'] ?? '',
            'sharedPhone' => ($isFaculty && (int)($row['share_contact_with_partners'] ?? 0) === 1) ? ($row['phone'] ?? '') : null,
        ],
        'eligibilityAssessment' => [
            'status' => ($eligSnap['eligible'] ?? true) ? 'Eligible' : 'Not Eligible',
            'checks' => $checks,
        ],
        'skillMatch' => [
            'summary' => 'Verified profile & certificate records',
            'matchedVerifiedRequired' => [],
            'matchedUnverifiedRequired' => [],
            'missingRequired' => [],
            'matchedPreferred' => [],
        ],
        'sharedDocuments' => $sharedDocs,
        'statusHistory' => $history,
    ];
}

function company_fetch_applications(string $companyId, ?string $opportunityId = null): array
{
    $sql = "
        SELECT a.*, o.title AS opp_title, o.type AS opp_type, i.name AS institution_name,
               u.full_name, u.email, u.phone,
               sp.department AS student_department, sp.program AS student_program, sp.study_year AS student_study_year, sp.cgpa AS student_cgpa, sp.portfolio_settings_json AS student_portfolio_settings_json,
               fp.department AS faculty_department, fp.designation AS faculty_designation, fp.share_contact_with_partners
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN institutions i ON i.id = a.institution_id
        INNER JOIN users u ON u.id = a.applicant_user_id
        LEFT JOIN student_profiles sp ON sp.user_id = a.applicant_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = a.applicant_user_id
        WHERE a.company_id = ?
    ";
    $params = [$companyId];
    if ($opportunityId !== null) {
        $sql .= ' AND a.opportunity_id = ?';
        $params[] = $opportunityId;
    }
    $sql .= ' ORDER BY a.submitted_at DESC';
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    return array_map('company_format_application', $stmt->fetchAll());
}

function company_format_event_request(array $row): array
{
    $targetDepts = json_arr($row['target_departments_json'] ?? null);
    return [
        'id' => $row['id'],
        'institutionId' => $row['institution_id'],
        'institutionName' => $row['institution_name'] ?? '',
        'companyId' => $row['company_id'],
        'companyName' => $row['company_name'] ?? '',
        'eventType' => $row['event_type'],
        'title' => $row['title'],
        'topic' => $row['topic'],
        'eventDate' => $row['event_date'],
        'eventTime' => $row['event_time'],
        'startTime' => $row['event_time'],
        'timezone' => $row['timezone'],
        'venueOrMode' => $row['venue_or_mode'],
        'deliveryMode' => $row['venue_or_mode'],
        'locationOrLink' => $row['location_or_link'] ?? '',
        'venueOrAccess' => $row['location_or_link'] ?? '',
        'intendedAudience' => $row['intended_audience'],
        'targetDepartments' => $targetDepts,
        'audience' => $targetDepts,
        'expectedParticipants' => (int)$row['expected_participants'],
        'capacity' => $row['capacity'] !== null ? (int)$row['capacity'] : (int)$row['expected_participants'],
        'registrationDeadline' => $row['registration_deadline'],
        'description' => $row['description'],
        'facilitiesNeeds' => $row['facilities_needs'] ?? '',
        'facilitiesRequired' => $row['facilities_needs'] ?? '',
        'coordinatorName' => $row['coordinator_name'],
        'coordinatorEmail' => $row['coordinator_email'],
        'coordinatorPhone' => $row['coordinator_phone'],
        'responseStatus' => $row['response_status'],
        'requestStatus' => $row['response_status'],
        'companyResponseNote' => $row['company_response_note'] ?? '',
        'clarificationNote' => $row['clarification_note'] ?? '',
        'respondedAt' => to_iso($row['responded_at']),
        'statusHistory' => json_arr($row['status_history_json'] ?? null),
        'representativeInfo' => !empty($row['representative_name']) ? [
            'name' => $row['representative_name'],
            'title' => $row['position_title'],
            'expertise' => $row['expertise'],
            'experience' => $row['experience'],
            'biography' => $row['biography'],
        ] : null,
        'createdAt' => to_iso($row['created_at']),
    ];
}
function company_overview(): never
{
    $ctx = require_role('company', false, false);
    $u = $ctx['user'];
    $cid = $u['company_id'];

    $unread = db()->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
    $unread->execute([$u['id']]);

    $insts = db()->query("SELECT id, name FROM institutions WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC")->fetchAll();
    $opps = company_load_posts($cid, 'opportunity');
    $trns = company_load_posts($cid, 'training');
    $apps = company_fetch_applications($cid);

    $evStmt = db()->prepare("
        SELECT e.*, i.name AS institution_name, c.name AS company_name,
               rep.representative_name, rep.position_title, rep.expertise, rep.experience, rep.biography
        FROM institution_event_requests e
        INNER JOIN institutions i ON i.id = e.institution_id
        INNER JOIN companies c ON c.id = e.company_id
        LEFT JOIN event_representatives rep ON rep.event_request_id = e.id
        WHERE e.company_id = ?
        ORDER BY e.created_at DESC
    ");
    $evStmt->execute([$cid]);
    $events = array_map('company_format_event_request', $evStmt->fetchAll());

    $colStmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               fu.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users fu ON fu.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        WHERE fc.company_id = ?
        ORDER BY fc.updated_at DESC
    ");
    $colStmt->execute([$cid]);
    $collabs = array_map('faculty_format_collaboration', $colStmt->fetchAll());

    $nStmt = db()->prepare('SELECT id, title, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 5');
    $nStmt->execute([$u['id']]);
    $recentNotifs = array_map(static fn(array $n): array => [
        'id' => $n['id'],
        'title' => $n['title'],
        'message' => $n['message'],
        'isRead' => (int)$n['is_read'] === 1,
        'createdAt' => to_iso($n['created_at']),
    ], $nStmt->fetchAll());

    send_json(200, [
        'unreadNotificationsCount' => (int)$unread->fetchColumn(),
        'approvedInstitutes' => $insts,
        'opportunities' => $opps,
        'applications' => $apps,
        'trainings' => $trns,
        'eventRequests' => $events,
        'collaborations' => $collabs,
        'upcomingDeadlines' => [],
        'recentNotifications' => $recentNotifs,
    ]);
}

function company_get_profile(): never
{
    $ctx = require_role('company', false, false);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
    $stmt->execute([$u['company_id']]);
    $cmp = $stmt->fetch();
    if (!$cmp) {
        throw new ApiException(404, 'Company record not found.');
    }

    $vhStmt = db()->prepare("
        SELECT outcome, reason, decided_by_name AS decidedByName, created_at AS decidedAt
        FROM verification_history
        WHERE target_type = 'company' AND target_id = ?
        ORDER BY created_at DESC
    ");
    $vhStmt->execute([$cmp['id']]);
    $history = array_map(static fn(array $h): array => [
        'outcome' => $h['outcome'],
        'reason' => $h['reason'],
        'decidedByName' => $h['decidedByName'],
        'decidedAt' => to_iso($h['decidedAt']),
    ], $vhStmt->fetchAll());

    send_json(200, [
        'company' => [
            'id' => $cmp['id'],
            'name' => $cmp['name'],
            'officialEmail' => $cmp['official_email'],
            'businessDetails' => $cmp['business_details'],
            'industry' => $cmp['industry'] ?? '',
            'location' => $cmp['location'] ?? '',
            'website' => $cmp['website'] ?? '',
            'verificationStatus' => $cmp['verification_status'],
            'sharingAllowInstitutionView' => (int)$cmp['sharing_allow_institution_view'] === 1,
            'sharingAllowFacultyContact' => (int)$cmp['sharing_allow_faculty_contact'] === 1,
        ],
        'recruiter' => [
            'name' => $u['full_name'] ?? '',
            'recruiterName' => $u['full_name'] ?? '',
            'role' => $u['recruiter_role'] ?? '',
            'recruiterRole' => $u['recruiter_role'] ?? '',
            'phone' => $u['phone'] ?? '',
            'recruiterPhone' => $u['phone'] ?? '',
            'email' => $u['email'],
        ],
        'verificationHistory' => $history,
        'sharingDisclosure' => [
            'summary' => 'Opportunities and training programs are shared with selected institutions for review prior to student or faculty visibility.',
        ],
    ]);
}

function company_update_profile(): never
{
    $ctx = require_role('company', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $errors = [];

    $cmpStmt = db()->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
    $cmpStmt->execute([$u['company_id']]);
    $cmp = $cmpStmt->fetch();
    if (!$cmp) {
        throw new ApiException(404, 'Company record not found.');
    }

    $isVerified = ($cmp['verification_status'] ?? '') === 'Verified';
    $companyNameVal = $cmp['name'];
    if (!$isVerified && array_key_exists('companyName', $body)) {
        $cnameCheck = validate_org_name($body['companyName'] ?? '', 'Company name');
        if (!$cnameCheck['valid']) $errors['companyName'] = $cnameCheck['error'];
        else $companyNameVal = $cnameCheck['value'];
    }

    $biz = validate_text_len($body['businessDetails'] ?? '', 'Business details', 20, 2000, true, true);
    $ind = validate_text_len($body['industry'] ?? '', 'Industry', 2, 120, false, true);
    $loc = validate_text_len($body['location'] ?? '', 'Location', 2, 160, false, true);
    $web = validate_safe_url($body['website'] ?? '', 'Company website', false);
    $recName = validate_person_name($body['recruiterName'] ?? $u['full_name'], 'Recruiter name');
    $recRole = validate_text_len($body['recruiterRole'] ?? $u['recruiter_role'], 'Recruiter role or title', 2, 100, true, true);
    $recPhone = validate_phone_field($body['recruiterPhone'] ?? $u['phone'], 'Recruiter contact phone', true);

    if (!$biz['valid']) $errors['businessDetails'] = $biz['error'];
    if (!$ind['valid']) $errors['industry'] = $ind['error'];
    if (!$loc['valid']) $errors['location'] = $loc['error'];
    if (!$web['valid']) $errors['website'] = $web['error'];
    if (!$recName['valid']) $errors['recruiterName'] = $recName['error'];
    if (!$recRole['valid']) $errors['recruiterRole'] = $recRole['error'];
    if (!$recPhone['valid']) $errors['recruiterPhone'] = $recPhone['error'];
    if (!empty($errors)) throw new ApiException(400, 'Fix highlighted profile fields.', $errors);

    if (!$isVerified && strcasecmp($companyNameVal, (string)$cmp['name']) !== 0) {
        $dupCmp = db()->prepare('SELECT id FROM companies WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1');
        $dupCmp->execute([$companyNameVal, $cmp['id']]);
        if ($dupCmp->fetch()) {
            throw new ApiException(409, 'A company with this name is already registered.', [
                'companyName' => 'A company with this name is already registered.',
            ]);
        }
    }

    $shouldResubmit = !empty($body['resubmitForApproval']) && in_array($cmp['verification_status'], ['Rejected', 'Needs correction'], true);
    $nextStatus = $shouldResubmit ? 'Pending verification' : $cmp['verification_status'];

    db_transaction(function (PDO $pdo) use ($u, $cmp, $companyNameVal, $biz, $ind, $loc, $web, $recName, $recRole, $recPhone, $shouldResubmit, $nextStatus): void {
        $pdo->prepare('UPDATE companies SET name = ?, business_details = ?, industry = ?, location = ?, website = ?, verification_status = ? WHERE id = ?')
            ->execute([
                $companyNameVal,
                $biz['value'],
                $ind['value'] !== '' ? $ind['value'] : null,
                $loc['value'] !== '' ? $loc['value'] : null,
                $web['value'] ?: null,
                $nextStatus,
                $u['company_id'],
            ]);
        if ($shouldResubmit) {
            $pdo->prepare("UPDATE users SET verification_status = 'Pending verification' WHERE role = 'company' AND company_id = ?")
                ->execute([$u['company_id']]);
            $pdo->prepare('UPDATE users SET full_name = ?, phone = ?, recruiter_role = ? WHERE id = ?')
                ->execute([$recName['value'], $recPhone['value'], $recRole['value'], $u['id']]);

            record_verification([
                'targetType' => 'company',
                'targetId' => $cmp['id'],
                'targetUserId' => $u['id'],
                'targetName' => $companyNameVal,
                'outcome' => 'Pending verification',
                'reason' => 'Company updated profile details and resent for Platform Admin approval.',
                'decidedByUserId' => $u['id'],
                'decidedByName' => $recName['value'],
                'decidedByRole' => 'company',
            ]);

            record_audit_log([
                'actorUserId' => $u['id'],
                'actorRole' => 'company',
                'actorName' => $recName['value'],
                'action' => 'company.resubmitted',
                'targetType' => 'company',
                'targetId' => $cmp['id'],
                'targetLabel' => $companyNameVal,
                'companyId' => $cmp['id'],
                'reason' => 'Resent rejected/needs-correction company profile for Platform Admin approval',
                'result' => 'success',
            ]);
        } else {
            $pdo->prepare('UPDATE users SET full_name = ?, phone = ?, recruiter_role = ? WHERE id = ?')
                ->execute([$recName['value'], $recPhone['value'], $recRole['value'], $u['id']]);
        }
    });

    if ($shouldResubmit) {
        notify_role_users('admin', [
            'type' => 'verification',
            'title' => 'Company profile resubmitted for approval',
            'message' => "{$companyNameVal} updated their profile and requested Platform Admin verification.",
            'targetModule' => 'admin',
            'targetView' => 'companies',
            'targetId' => $cmp['id'],
        ]);
    }

    $freshUser = load_full_user_by_id($u['id']);
    send_json(200, [
        'message' => $shouldResubmit
            ? 'Company profile updated and resent to Platform Admin for approval.'
            : 'Company profile updated.',
        'user' => $freshUser ? sanitize_user($freshUser) : null,
        'company' => [
            'id' => $cmp['id'],
            'name' => $companyNameVal,
            'officialEmail' => $cmp['official_email'],
            'businessDetails' => $biz['value'],
            'industry' => $ind['value'],
            'location' => $loc['value'],
            'website' => $web['value'],
            'verificationStatus' => $nextStatus,
        ],
        'recruiter' => [
            'name' => $recName['value'],
            'recruiterName' => $recName['value'],
            'role' => $recRole['value'],
            'recruiterRole' => $recRole['value'],
            'phone' => $recPhone['value'],
            'recruiterPhone' => $recPhone['value'],
            'email' => $u['email'],
        ],
    ]);
}

function company_save_post(string $recordKind, ?string $existingId = null): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $cid = $u['company_id'] ?? '';
    if ($cid === '') {
        throw new ApiException(403, 'Company profile link missing for this account.');
    }
    $body = request_json();

    // Handle quick lifecycle actions on PUT
    if ($existingId !== null && isset($body['action'])) {
        $stmt = db()->prepare('SELECT * FROM opportunities WHERE id = ? AND company_id = ? AND record_kind = ? LIMIT 1');
        $stmt->execute([$existingId, $cid, $recordKind]);
        $post = $stmt->fetch();
        if (!$post) throw new ApiException(404, 'Record not found.');

        $act = strtolower(normalize_text($body['action']));
        if ($act === 'pause') {
            db()->prepare("UPDATE opportunities SET status = 'Paused' WHERE id = ?")->execute([$existingId]);
            send_json(200, ['message' => 'Listing paused.']);
        } elseif ($act === 'resume') {
            db()->prepare("UPDATE opportunities SET status = 'Active' WHERE id = ?")->execute([$existingId]);
            send_json(200, ['message' => 'Listing resumed.']);
        } elseif ($act === 'close') {
            db()->prepare("UPDATE opportunities SET status = 'Closed' WHERE id = ?")->execute([$existingId]);
            send_json(200, ['message' => 'Listing closed.']);
        } elseif ($act === 'withdraw' || $act === 'cancel') {
            db()->prepare("UPDATE opportunities SET status = 'Withdrawn' WHERE id = ?")->execute([$existingId]);
            send_json(200, ['message' => 'Listing withdrawn.']);
        } elseif ($act === 'submit') {
            db()->prepare("UPDATE opportunities SET status = 'Active' WHERE id = ?")->execute([$existingId]);
            db()->prepare("UPDATE opportunity_reviews SET decision = 'Pending', decision_reason = NULL WHERE opportunity_id = ?")->execute([$existingId]);
            send_json(200, ['message' => 'Submitted for institutional review.']);
        } elseif ($act === 'status') {
            $ps = normalize_text($body['programStatus'] ?? '');
            $newSt = $ps === 'Cancelled' ? 'Withdrawn' : 'Active';
            db()->prepare('UPDATE opportunities SET status = ? WHERE id = ?')->execute([$newSt, $existingId]);
            send_json(200, ['message' => "Training status updated ({$ps})."]);
        }
    }

    $errors = [];
    $isTraining = $recordKind === 'training';
    $typeKey = $isTraining ? 'programType' : 'type';
    $deadlineKey = $isTraining ? 'registrationDeadline' : 'deadline';

    $title = validate_text_len($body['title'] ?? '', 'Title', 3, 160, true, true);
    $desc = validate_text_len($body['description'] ?? '', 'Description', 10, 4000, true, true);
    $rawType = $isTraining ? ($body['programType'] ?? 'Course') : ($body['type'] ?? '');
    $typeCheck = validate_text_len($rawType, $isTraining ? 'Program category' : 'Type', 2, 60, true, true);
    $type = $typeCheck['value'];

    $mode = normalize_text($body['deliveryMode'] ?? 'On-site');
    $locCheck = validate_text_len($body['location'] ?? '', 'Location', 2, 160, $mode === 'On-site', true);
    $deadline = validate_date_str($isTraining ? ($body['registrationDeadline'] ?? '') : ($body['deadline'] ?? ''), $isTraining ? 'Registration deadline' : 'Deadline', false);
    $start = validate_date_str($body['startDate'] ?? '', 'Start date', false);
    $end = validate_date_str($body['endDate'] ?? '', 'End date', false);

    $schedInput = normalize_text($body['scheduleText'] ?? '');
    $durInput = normalize_text($body['duration'] ?? '');
    $schedRaw = $schedInput !== '' ? $schedInput : $durInput;
    $schedCheck = validate_text_len($schedRaw, $isTraining ? 'Schedule / duration' : 'Duration', 1, 160, false, false);
    $stipendCheck = validate_text_len($body['stipendOrSalary'] ?? '', 'Stipend or compensation', 1, 120, false, false);

    if (!$title['valid']) $errors['title'] = $title['error'];
    if (!$desc['valid']) $errors['description'] = $desc['error'];
    if (!$typeCheck['valid']) $errors[$typeKey] = $typeCheck['error'];
    if (!in_array($mode, portal_catalog()['deliveryModes'], true)) $errors['deliveryMode'] = 'Select a valid delivery mode.';
    if (!$locCheck['valid']) $errors['location'] = $locCheck['error'];
    if (!$deadline['valid']) $errors[$deadlineKey] = $deadline['error'];
    if (!$start['valid']) $errors['startDate'] = $start['error'];
    if (!$end['valid']) $errors['endDate'] = $end['error'];
    if ($start['value'] && $end['value'] && $end['value'] < $start['value']) {
        $errors['endDate'] = 'End date cannot be earlier than start date.';
    }
    if ($deadline['value'] && $end['value'] && $deadline['value'] > $end['value']) {
        $errors[$deadlineKey] = 'Deadline cannot be later than the program end date.';
    }
    if (!$schedCheck['valid']) $errors[$schedInput !== '' ? 'scheduleText' : 'duration'] = $schedCheck['error'];
    if (!$stipendCheck['valid']) $errors['stipendOrSalary'] = $stipendCheck['error'];

    if (array_key_exists('audience', $body) && is_array($body['audience'])) {
        $audFiltered = array_filter(
            array_map(static fn($v): string => strtolower(normalize_text($v)), $body['audience']),
            static fn(string $v): bool => in_array($v, ['student', 'students', 'faculty'], true)
        );
        if (empty($audFiltered)) {
            $errors['audience'] = 'Select Students, Faculty, or both.';
        }
    }

    $cap = null;
    if (isset($body['capacity']) && $body['capacity'] !== '' && $body['capacity'] !== null) {
        if (!is_numeric($body['capacity']) || (string)(int)$body['capacity'] !== trim((string)$body['capacity'])) {
            $errors['capacity'] = 'Seat capacity must be a whole number between 1 and 100000.';
        } else {
            $capInt = (int)$body['capacity'];
            if ($capInt < 1 || $capInt > 100000) {
                $errors['capacity'] = 'Seat capacity must be between 1 and 100000.';
            } else {
                $cap = $capInt;
            }
        }
    }

    $isPaid = $isTraining && !empty($body['isPaid']);
    $feeAmount = 0.0;
    $currency = null;
    $feeIncCheck = validate_text_len($body['feeIncludes'] ?? '', 'What the fee includes', 1, 255, false, false);
    $payTermsCheck = validate_text_len($body['paymentTerms'] ?? '', 'Payment terms', 1, 255, false, false);
    $cancelTermsCheck = validate_text_len($body['cancellationTerms'] ?? '', 'Cancellation terms', 1, 255, false, false);
    if (!$feeIncCheck['valid']) $errors['feeIncludes'] = $feeIncCheck['error'];
    if (!$payTermsCheck['valid']) $errors['paymentTerms'] = $payTermsCheck['error'];
    if (!$cancelTermsCheck['valid']) $errors['cancellationTerms'] = $cancelTermsCheck['error'];

    if ($isPaid) {
        $feeRaw = $body['price'] ?? 0;
        if (!is_numeric($feeRaw) || (float)$feeRaw <= 0 || (float)$feeRaw > 99999999.99) {
            $errors['price'] = 'Paid training requires a fee greater than 0 and up to 99,999,999.99.';
        } else {
            $feeAmount = round((float)$feeRaw, 2);
        }
        $currRaw = strtoupper(normalize_text($body['currency'] ?? 'INR') ?: 'INR');
        if (!preg_match('/^[A-Z]{3}$/', $currRaw)) {
            $errors['currency'] = 'Currency must be a 3-letter ISO code (for example, INR or USD).';
        } else {
            $currency = $currRaw;
        }
    }

    $instIds = [];
    if ($existingId === null) {
        $rawInsts = is_array($body['institutionIds'] ?? null) ? $body['institutionIds'] : (isset($body['institutionId']) ? [$body['institutionId']] : []);
        $rawInsts = array_values(array_unique(array_filter(array_map('normalize_text', $rawInsts))));
        if (empty($rawInsts)) {
            $errors['institutionIds'] = 'Select at least one verified institution to review this post.';
        } else {
            $placeholders = implode(',', array_fill(0, count($rawInsts), '?'));
            $iStmt = db()->prepare("SELECT id FROM institutions WHERE id IN ({$placeholders}) AND is_active = 1 AND verification_status = 'Verified'");
            $iStmt->execute($rawInsts);
            $instIds = array_column($iStmt->fetchAll(), 'id');
            if (empty($instIds)) {
                $errors['institutionIds'] = 'Selected institution(s) are not active and verified.';
            }
        }
    }

    if (!empty($errors)) {
        throw new ApiException(400, 'Please fix the highlighted fields.', $errors);
    }

    $audienceEnum = company_audience_to_enum($body['audience'] ?? 'Students');
    $skills = parse_tag_list($isTraining ? ($body['topics'] ?? []) : ($body['requiredSkills'] ?? []));
    $elig = is_array($body['eligibility'] ?? null) ? $body['eligibility'] : [];
    $mandJson = json_encode_safe([
        'departments' => $elig['allowedDepartments'] ?? [],
        'programs' => $elig['allowedPrograms'] ?? [],
        'studyYears' => $elig['allowedStudyYears'] ?? [],
        'designations' => $elig['allowedDesignations'] ?? [],
        'minCgpa' => $elig['minCgpa'] ?? null,
        'backlogRule' => $elig['backlogRule'] ?? 'No backlog restriction',
        'experienceRequirements' => normalize_text($elig['experienceRequirements'] ?? ''),
        'requireVerifiedDocuments' => !empty($elig['requireVerifiedDocuments']),
        'requireExpertise' => !empty($elig['requireExpertise']),
    ]);
    $prefJson = json_encode_safe([
        'preferredSkills' => parse_tag_list($body['preferredSkills'] ?? []),
        'expectedProficiency' => normalize_text($body['expectedProficiency'] ?? 'Intermediate'),
        'preferredCriteria' => normalize_text($elig['preferredCriteria'] ?? ''),
        'notes' => normalize_text($elig['notes'] ?? ''),
    ]);
    $reqDocsJson = json_encode_safe(is_array($body['requiredDocuments'] ?? null) ? $body['requiredDocuments'] : []);
    $submitForReview = !array_key_exists('submitForReview', $body) || !empty($body['submitForReview']);
    $oppStatus = $submitForReview ? 'Active' : 'Paused';

    $locVal = $locCheck['value'] !== '' ? $locCheck['value'] : null;
    $stipendVal = $stipendCheck['value'] !== '' ? $stipendCheck['value'] : null;
    $feeIncVal = $feeIncCheck['value'] !== '' ? $feeIncCheck['value'] : null;
    $payTermsVal = $payTermsCheck['value'] !== '' ? $payTermsCheck['value'] : null;
    $cancelTermsVal = $cancelTermsCheck['value'] !== '' ? $cancelTermsCheck['value'] : null;
    $schedVal = $schedCheck['value'] !== '' ? $schedCheck['value'] : null;

    if ($existingId === null) {
        $oppId = uuid_v4();
        try {
            db_transaction(function (PDO $pdo) use ($oppId, $cid, $u, $recordKind, $type, $title, $desc, $audienceEnum, $skills, $mandJson, $prefJson, $reqDocsJson, $start, $end, $deadline, $mode, $locVal, $stipendVal, $cap, $isPaid, $feeAmount, $currency, $feeIncVal, $payTermsVal, $cancelTermsVal, $schedVal, $oppStatus, $instIds, $submitForReview): void {
                $pdo->prepare("
                    INSERT INTO opportunities
                        (id, company_id, created_by_user_id, record_kind, type, title, description, audience, skills_json,
                         mandatory_eligibility_json, preferred_eligibility_json, required_documents_json, start_date, end_date, deadline,
                         delivery_mode, location, stipend_or_compensation, capacity, is_paid, fee_amount, currency,
                         fee_includes, payment_terms, cancellation_terms, schedule_text, status)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ")->execute([
                    $oppId, $cid, $u['id'], $recordKind, $type, $title['value'], $desc['value'], $audienceEnum,
                    json_encode_safe($skills), $mandJson, $prefJson, $reqDocsJson,
                    $start['value'], $end['value'], $deadline['value'], $mode,
                    $locVal, $stipendVal, $cap, $isPaid ? 1 : 0, $feeAmount, $currency,
                    $feeIncVal, $payTermsVal, $cancelTermsVal, $schedVal, $oppStatus,
                ]);

                $revIns = $pdo->prepare("
                    INSERT INTO opportunity_reviews (id, opportunity_id, institution_id, decision, decision_reason, target_audience)
                    VALUES (?, ?, ?, 'Pending', ?, ?)
                ");
                foreach ($instIds as $iid) {
                    $revIns->execute([uuid_v4(), $oppId, $iid, $submitForReview ? null : 'Draft', $audienceEnum]);
                    if ($submitForReview) {
                        notify_role_users('institution', [
                            'type' => 'opportunity_review',
                            'title' => 'New company submission awaiting review',
                            'message' => ($u['company_name'] ?? 'Partner company') . " submitted \"{$title['value']}\".",
                            'targetModule' => 'institute',
                            'targetView' => 'opportunities',
                            'targetId' => $oppId,
                        ], $iid);
                    }
                }
            });
        } catch (Throwable $e) {
            error_log(sprintf(
                '[company_save_post:create:%s] company=%s user=%s -> %s: %s in %s:%d',
                $recordKind,
                $cid,
                $u['id'],
                get_class($e),
                $e->getMessage(),
                basename($e->getFile()),
                $e->getLine()
            ));
            throw new ApiException(500, 'Unable to save ' . ($isTraining ? 'training program' : 'opportunity') . ' right now. Please verify your entries and try again.');
        }

        $savedPost = company_load_post_by_id($cid, $oppId);
        $resp = [
            'message' => $submitForReview ? 'Submitted for institutional review.' : 'Saved as draft.',
            'id' => $oppId,
        ];
        if ($savedPost !== null) {
            $resp[$isTraining ? 'training' : 'opportunity'] = $savedPost;
        }
        send_json(201, $resp);
    }

    // Update existing post; material changes require review again
    $stmt = db()->prepare('SELECT * FROM opportunities WHERE id = ? AND company_id = ? AND record_kind = ? LIMIT 1');
    $stmt->execute([$existingId, $cid, $recordKind]);
    $old = $stmt->fetch();
    if (!$old) throw new ApiException(404, 'Post not found.');

    $materialChanged =
        $old['title'] !== $title['value'] ||
        $old['description'] !== $desc['value'] ||
        $old['type'] !== $type ||
        $old['audience'] !== $audienceEnum ||
        $old['mandatory_eligibility_json'] !== $mandJson ||
        $old['required_documents_json'] !== $reqDocsJson ||
        (float)$old['fee_amount'] !== $feeAmount;

    try {
        db_transaction(function (PDO $pdo) use ($existingId, $type, $title, $desc, $audienceEnum, $skills, $mandJson, $prefJson, $reqDocsJson, $start, $end, $deadline, $mode, $locVal, $stipendVal, $cap, $isPaid, $feeAmount, $currency, $feeIncVal, $payTermsVal, $cancelTermsVal, $schedVal, $oppStatus, $materialChanged, $submitForReview): void {
            $pdo->prepare("
                UPDATE opportunities
                SET type = ?, title = ?, description = ?, audience = ?, skills_json = ?,
                    mandatory_eligibility_json = ?, preferred_eligibility_json = ?, required_documents_json = ?,
                    start_date = ?, end_date = ?, deadline = ?, delivery_mode = ?, location = ?,
                    stipend_or_compensation = ?, capacity = ?, is_paid = ?, fee_amount = ?, currency = ?,
                    fee_includes = ?, payment_terms = ?, cancellation_terms = ?, schedule_text = ?,
                    status = ?, material_version = material_version + ?
                WHERE id = ?
            ")->execute([
                $type, $title['value'], $desc['value'], $audienceEnum, json_encode_safe($skills),
                $mandJson, $prefJson, $reqDocsJson, $start['value'], $end['value'], $deadline['value'],
                $mode, $locVal, $stipendVal, $cap, $isPaid ? 1 : 0, $feeAmount, $currency,
                $feeIncVal, $payTermsVal, $cancelTermsVal, $schedVal,
                $oppStatus, $materialChanged ? 1 : 0, $existingId,
            ]);

            if ($materialChanged || $submitForReview) {
                $pdo->prepare("
                    UPDATE opportunity_reviews
                    SET decision = 'Pending',
                        decision_reason = ?,
                        target_audience = ?,
                        reviewed_by_user_id = NULL,
                        reviewed_at = NULL
                    WHERE opportunity_id = ?
                ")->execute([
                    $materialChanged ? 'Material changes submitted; re-review required.' : null,
                    $audienceEnum,
                    $existingId,
                ]);
            }
        });
    } catch (Throwable $e) {
        error_log(sprintf(
            '[company_save_post:update:%s] company=%s user=%s id=%s -> %s: %s in %s:%d',
            $recordKind,
            $cid,
            $u['id'],
            $existingId,
            get_class($e),
            $e->getMessage(),
            basename($e->getFile()),
            $e->getLine()
        ));
        throw new ApiException(500, 'Unable to update ' . ($isTraining ? 'training program' : 'opportunity') . ' right now. Please verify your entries and try again.');
    }

    $savedPost = company_load_post_by_id($cid, $existingId);
    $resp = [
        'message' => $materialChanged
            ? 'Changes saved. Because material fields changed, the post has returned to Pending institutional review.'
            : 'Changes saved.',
        'id' => $existingId,
    ];
    if ($savedPost !== null) {
        $resp[$isTraining ? 'training' : 'opportunity'] = $savedPost;
    }
    send_json(200, $resp);
}

function company_list_opportunities(): never
{
    $ctx = require_role('company', false, false);
    send_json(200, ['opportunities' => company_load_posts($ctx['user']['company_id'], 'opportunity')]);
}

function company_list_all_applications(): never
{
    $ctx = require_role('company', false, false);
    send_json(200, ['applications' => company_fetch_applications($ctx['user']['company_id'])]);
}

function company_list_applicants(string $oppId): never
{
    $ctx = require_role('company', false, false);
    send_json(200, ['applications' => company_fetch_applications($ctx['user']['company_id'], $oppId)]);
}

function company_download_shared_document(string $appId, string $docId): never
{
    $ctx = require_role('company', true, false);
    $stmt = db()->prepare('SELECT applicant_user_id, shared_document_ids_json FROM applications WHERE id = ? AND company_id = ? LIMIT 1');
    $stmt->execute([$appId, $ctx['user']['company_id']]);
    $app = $stmt->fetch();
    if (!$app || !in_array($docId, json_arr($app['shared_document_ids_json'] ?? null), true)) {
        throw new ApiException(403, 'Document is not shared with this application.');
    }
    $dStmt = db()->prepare('SELECT storage_path, file_name, mime_type FROM student_documents WHERE id = ? AND student_user_id = ? LIMIT 1');
    $dStmt->execute([$docId, $app['applicant_user_id']]);
    $doc = $dStmt->fetch();
    if (!$doc) throw new ApiException(404, 'Document not found.');
    send_stored_file($doc['storage_path'], $doc['file_name'], $doc['mime_type'], request_query('download') === '1');
}

function company_update_application_status(string $appId): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $body = request_json();
    $status = normalize_text($body['status'] ?? '');
    if (!in_array($status, portal_catalog()['applicationStatuses'], true)) {
        throw new ApiException(400, 'Select a valid recruitment stage.');
    }

    $stmt = db()->prepare("
        SELECT a.*, o.title AS opp_title
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        WHERE a.id = ? AND a.company_id = ?
        LIMIT 1
    ");
    $stmt->execute([$appId, $u['company_id']]);
    $app = $stmt->fetch();
    if (!$app) throw new ApiException(404, 'Application not found.');

    $note = normalize_text($body['note'] ?? '');
    $recNotes = json_encode_safe([
        'interviewStage' => normalize_text($body['interviewStage'] ?? ''),
        'interviewDate' => normalize_text($body['interviewDate'] ?? ''),
        'interviewNotes' => normalize_text($body['interviewNotes'] ?? ''),
    ]);

    db_transaction(function (PDO $pdo) use ($appId, $status, $recNotes, $note, $u): void {
        $pdo->prepare('UPDATE applications SET status = ?, recruiter_notes = ? WHERE id = ?')
            ->execute([$status, $recNotes, $appId]);
        $pdo->prepare('INSERT INTO application_status_history (id, application_id, status, note, updated_by_user_id) VALUES (?, ?, ?, ?, ?)')
            ->execute([uuid_v4(), $appId, $status, $note ?: "Updated to {$status} by recruiter.", $u['id']]);
    });

    create_notification($app['applicant_user_id'], [
        'type' => 'application_status',
        'title' => "Application status: {$status}",
        'message' => "{$app['opp_title']} updated to {$status}." . ($note ? " {$note}" : ''),
        'targetModule' => $app['applicant_role'],
        'targetView' => 'applications',
        'targetId' => $appId,
    ]);

    send_json(200, ['message' => "Application status updated to {$status}."]);
}

function company_list_internships(): never
{
    $ctx = require_role('company', false, false);
    $stmt = db()->prepare("
        SELECT ir.*, u.full_name AS student_name, i.name AS institution_name
        FROM internship_records ir
        INNER JOIN users u ON u.id = ir.student_user_id
        INNER JOIN institutions i ON i.id = ir.institution_id
        WHERE ir.company_id = ?
        ORDER BY ir.updated_at DESC
    ");
    $stmt->execute([$ctx['user']['company_id']]);
    $out = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'applicationId' => $r['application_id'],
        'title' => $r['title'],
        'studentName' => $r['student_name'],
        'institutionName' => $r['institution_name'],
        'startDate' => $r['start_date'],
        'endDate' => $r['end_date'],
        'mentorName' => $r['mentor_name'] ?? '',
        'mentorTitle' => $r['mentor_title'] ?? '',
        'progressStatus' => $r['progress_status'],
        'mentorFeedback' => json_arr($r['mentor_feedback_json'] ?? null),
        'completionSummary' => $r['completion_summary'] ?? '',
    ], $stmt->fetchAll());
    send_json(200, ['internships' => $out]);
}

function company_save_internship(): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $body = request_json();

    if (!empty($body['internshipId'])) {
        $stmt = db()->prepare('SELECT * FROM internship_records WHERE id = ? AND company_id = ? LIMIT 1');
        $stmt->execute([normalize_text($body['internshipId']), $u['company_id']]);
        $ir = $stmt->fetch();
        if (!$ir) throw new ApiException(404, 'Internship record not found.');

        $status = normalize_text($body['progressStatus'] ?? $ir['progress_status']);
        if (!in_array($status, portal_catalog()['internshipProgressStatuses'], true)) {
            throw new ApiException(400, 'Invalid progress status.');
        }
        $fb = json_arr($ir['mentor_feedback_json'] ?? null);
        $newComment = normalize_text($body['mentorFeedback'] ?? '');
        if ($newComment !== '') {
            $fb[] = ['author' => $u['full_name'] ?: 'Mentor', 'date' => gmdate('Y-m-d'), 'comment' => $newComment];
        }
        $compSummary = normalize_text($body['completionSummary'] ?? ($ir['completion_summary'] ?? ''));
        $completedAt = $status === 'Completed' ? ($ir['completed_at'] ?: utc_now()) : $ir['completed_at'];

        db()->prepare('UPDATE internship_records SET progress_status = ?, mentor_feedback_json = ?, completion_summary = ?, completed_at = ? WHERE id = ?')
            ->execute([$status, json_encode_safe($fb), $compSummary ?: null, $completedAt, $ir['id']]);

        send_json(200, ['message' => 'Internship record updated.']);
    }

    $appId = normalize_text($body['applicationId'] ?? '');
    $stmt = db()->prepare("
        SELECT a.*, o.title, o.delivery_mode, o.location
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        WHERE a.id = ? AND a.company_id = ? AND a.applicant_role = 'student'
        LIMIT 1
    ");
    $stmt->execute([$appId, $u['company_id']]);
    $app = $stmt->fetch();
    if (!$app) throw new ApiException(404, 'Student application not found.');

    $dup = db()->prepare('SELECT id FROM internship_records WHERE application_id = ? LIMIT 1');
    $dup->execute([$appId]);
    if ($dup->fetch()) throw new ApiException(409, 'Internship tracking record already exists for this application.');

    $start = validate_date_str($body['startDate'] ?? '', 'Start date', false);
    $end = validate_date_str($body['endDate'] ?? '', 'End date', false);
    if (!$start['valid'] || !$end['valid']) throw new ApiException(400, 'Invalid internship dates.');

    $irId = uuid_v4();
    db()->prepare("
        INSERT INTO internship_records
            (id, application_id, opportunity_id, student_user_id, company_id, institution_id, title, delivery_mode, location,
             start_date, end_date, mentor_name, mentor_title, mentor_contact_authorized, progress_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
    ")->execute([
        $irId, $appId, $app['opportunity_id'], $app['applicant_user_id'], $u['company_id'], $app['institution_id'],
        $app['title'], $app['delivery_mode'], $app['location'], $start['value'], $end['value'],
        normalize_text($body['mentorName'] ?? '') ?: null,
        normalize_text($body['mentorTitle'] ?? '') ?: null,
        normalize_text($body['mentorContactAuthorized'] ?? '') ?: null,
    ]);

    create_notification($app['applicant_user_id'], [
        'type' => 'internship',
        'title' => 'Internship tracking started',
        'message' => "Your internship record for {$app['title']} is now active.",
        'targetModule' => 'student',
        'targetView' => 'internships',
        'targetId' => $irId,
    ]);

    send_json(201, ['message' => 'Internship tracking record created.', 'id' => $irId]);
}

function company_list_trainings(): never
{
    $ctx = require_role('company', false, false);
    send_json(200, ['trainings' => company_load_posts($ctx['user']['company_id'], 'training')]);
}

function company_list_training_registrations(string $oppId): never
{
    $ctx = require_role('company', false, false);
    $chk = db()->prepare('SELECT id FROM opportunities WHERE id = ? AND company_id = ? AND record_kind = "training" LIMIT 1');
    $chk->execute([$oppId, $ctx['user']['company_id']]);
    if (!$chk->fetch()) throw new ApiException(404, 'Training program not found.');

    $stmt = db()->prepare("
        SELECT tr.*, u.full_name, u.email, i.name AS institution_name
        FROM training_registrations tr
        INNER JOIN users u ON u.id = tr.user_id
        INNER JOIN institutions i ON i.id = tr.institution_id
        WHERE tr.opportunity_id = ?
        ORDER BY tr.registered_at DESC
    ");
    $stmt->execute([$oppId]);
    $regs = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'userId' => $r['user_id'],
        'participantName' => $r['full_name'] ?: $r['email'],
        'email' => $r['email'],
        'role' => $r['user_role'],
        'institutionName' => $r['institution_name'],
        'status' => $r['status'],
        'completionNote' => $r['completion_note'] ?? '',
        'registeredAt' => to_iso($r['registered_at']),
    ], $stmt->fetchAll());

    send_json(200, ['registrations' => $regs]);
}

function company_update_training_registration(string $oppId, string $regId): never
{
    $ctx = require_role('company', true, true);
    $chk = db()->prepare('SELECT id FROM opportunities WHERE id = ? AND company_id = ? LIMIT 1');
    $chk->execute([$oppId, $ctx['user']['company_id']]);
    if (!$chk->fetch()) throw new ApiException(404, 'Training program not found.');

    $body = request_json();
    $status = normalize_text($body['status'] ?? 'Completed');
    if (!in_array($status, ['Registered', 'Completed', 'Cancelled'], true)) {
        throw new ApiException(400, 'Invalid registration status.');
    }
    $note = normalize_text($body['completionNote'] ?? '');
    $completedAt = $status === 'Completed' ? utc_now() : null;

    db()->prepare('UPDATE training_registrations SET status = ?, completion_note = ?, completed_at = ? WHERE id = ? AND opportunity_id = ?')
        ->execute([$status, $note ?: null, $completedAt, $regId, $oppId]);

    send_json(200, ['message' => "Training registration updated to {$status}."]);
}

function company_list_events(): never
{
    $ctx = require_role('company', false, false);
    $stmt = db()->prepare("
        SELECT e.*, i.name AS institution_name, c.name AS company_name,
               rep.representative_name, rep.position_title, rep.expertise, rep.experience, rep.biography
        FROM institution_event_requests e
        INNER JOIN institutions i ON i.id = e.institution_id
        INNER JOIN companies c ON c.id = e.company_id
        LEFT JOIN event_representatives rep ON rep.event_request_id = e.id
        WHERE e.company_id = ?
        ORDER BY e.created_at DESC
    ");
    $stmt->execute([$ctx['user']['company_id']]);
    send_json(200, ['eventRequests' => array_map('company_format_event_request', $stmt->fetchAll())]);
}

function company_respond_event(string $eventId): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT * FROM institution_event_requests WHERE id = ? AND company_id = ? LIMIT 1');
    $stmt->execute([$eventId, $u['company_id']]);
    $ev = $stmt->fetch();
    if (!$ev) throw new ApiException(404, 'Event request not found.');

    $body = request_json();
    $decision = normalize_text($body['decision'] ?? '');
    $note = normalize_text($body['note'] ?? '');
    if (!in_array($decision, ['Accepted', 'Rejected', 'Clarification Requested'], true)) {
        throw new ApiException(400, 'Choose Accepted, Rejected, or Clarification Requested.');
    }
    if ($decision !== 'Accepted' && mb_strlen($note) < 5) {
        throw new ApiException(400, 'Provide an explanation or clarification note (min 5 characters).', ['note' => 'Min 5 characters required.']);
    }

    $hist = json_arr($ev['status_history_json'] ?? null);
    $hist[] = [
        'status' => $decision,
        'actorRole' => 'company',
        'actorName' => $u['full_name'] ?: $u['email'],
        'note' => $note ?: 'Event request accepted.',
        'createdAt' => gmdate('c'),
    ];

    db()->prepare("
        UPDATE institution_event_requests
        SET response_status = ?, company_response_note = ?, clarification_note = ?, responded_by_user_id = ?, responded_at = UTC_TIMESTAMP(), status_history_json = ?
        WHERE id = ?
    ")->execute([
        $decision,
        $decision !== 'Clarification Requested' ? ($note ?: null) : $ev['company_response_note'],
        $decision === 'Clarification Requested' ? $note : $ev['clarification_note'],
        $u['id'],
        json_encode_safe($hist),
        $eventId,
    ]);

    notify_role_users('institution', [
        'type' => 'event_response',
        'title' => "Event request {$decision}: {$ev['title']}",
        'message' => ($u['company_name'] ?? 'Company') . " marked \"{$ev['title']}\" as {$decision}.",
        'targetModule' => 'institute',
        'targetView' => 'events',
        'targetId' => $eventId,
    ], $ev['institution_id']);

    send_json(200, ['message' => "Event request marked {$decision}."]);
}

function company_assign_representative(string $eventId): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT * FROM institution_event_requests WHERE id = ? AND company_id = ? LIMIT 1');
    $stmt->execute([$eventId, $u['company_id']]);
    $ev = $stmt->fetch();
    if (!$ev) throw new ApiException(404, 'Event request not found.');
    if ($ev['response_status'] !== 'Accepted') {
        throw new ApiException(400, 'Accept the event request before assigning a company representative.');
    }

    $body = request_json();
    $errors = [];
    $name = validate_person_name($body['name'] ?? '', 'Representative name');
    $title = validate_text_len($body['title'] ?? '', 'Position / title', 2, 120, true, true);
    $exp = validate_text_len($body['expertise'] ?? '', 'Relevant expertise', 2, 255, true, true);
    $years = validate_text_len($body['experience'] ?? '', 'Experience', 2, 120, true, false);
    $bio = validate_text_len($body['biography'] ?? '', 'Professional biography', 10, 2000, true, true);

    if (!$name['valid']) $errors['name'] = $name['error'];
    if (!$title['valid']) $errors['title'] = $title['error'];
    if (!$exp['valid']) $errors['expertise'] = $exp['error'];
    if (!$years['valid']) $errors['experience'] = $years['error'];
    if (!$bio['valid']) $errors['biography'] = $bio['error'];
    if (!empty($errors)) throw new ApiException(400, 'Fix highlighted representative fields.', $errors);

    db()->prepare("
        INSERT INTO event_representatives (id, event_request_id, representative_name, position_title, expertise, experience, biography, assigned_by_user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            representative_name = VALUES(representative_name),
            position_title = VALUES(position_title),
            expertise = VALUES(expertise),
            experience = VALUES(experience),
            biography = VALUES(biography),
            assigned_by_user_id = VALUES(assigned_by_user_id)
    ")->execute([uuid_v4(), $eventId, $name['value'], $title['value'], $exp['value'], $years['value'], $bio['value'], $u['id']]);

    notify_role_users('institution', [
        'type' => 'event_representative',
        'title' => "Representative assigned: {$ev['title']}",
        'message' => "{$name['value']} ({$title['value']}) assigned for {$ev['title']}.",
        'targetModule' => 'institute',
        'targetView' => 'events',
        'targetId' => $eventId,
    ], $ev['institution_id']);

    send_json(200, ['message' => 'Company representative details saved.']);
}

function company_list_collaborations(): never
{
    $ctx = require_role('company', false, false);
    $cid = $ctx['user']['company_id'];

    $colStmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               fu.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users fu ON fu.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        WHERE fc.company_id = ?
        ORDER BY fc.updated_at DESC
    ");
    $colStmt->execute([$cid]);
    $collabs = array_map('faculty_format_collaboration', $colStmt->fetchAll());

    $facStmt = db()->query("
        SELECT u.id, u.full_name, fp.department, fp.designation, i.name AS institution_name
        FROM users u
        INNER JOIN faculty_profiles fp ON fp.user_id = u.id
        INNER JOIN institutions i ON i.id = u.institution_id
        WHERE u.role = 'faculty' AND u.is_active = 1 AND u.verification_status = 'Verified'
          AND i.is_active = 1 AND i.verification_status = 'Verified'
          AND fp.share_profile_with_companies = 1
        ORDER BY u.full_name ASC
    ");
    $verifiedFaculty = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'fullName' => $r['full_name'],
        'department' => $r['department'],
        'designation' => $r['designation'],
        'institutionName' => $r['institution_name'],
    ], $facStmt->fetchAll());

    send_json(200, ['collaborations' => $collabs, 'verifiedFaculty' => $verifiedFaculty]);
}

function company_create_collaboration(): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $body = request_json();
    $errors = [];

    $facId = normalize_text($body['facultyUserId'] ?? ($body['facultyId'] ?? ''));
    $fStmt = db()->prepare("SELECT id, full_name, email, institution_id FROM users WHERE id = ? AND role = 'faculty' AND verification_status = 'Verified' AND is_active = 1 LIMIT 1");
    $fStmt->execute([$facId]);
    $fac = $fStmt->fetch();
    if (!$fac) $errors['facultyUserId'] = 'Select a verified faculty partner.';

    $cType = normalize_text($body['collaborationType'] ?? '');
    if (!in_array($cType, portal_catalog()['collaborationTypes'], true)) $errors['collaborationType'] = 'Select a valid type.';
    $title = validate_text_len($body['title'] ?? '', 'Title', 5, 160, true, true);
    $desc = validate_text_len($body['description'] ?? '', 'Description', 15, 3000, true, true);
    if (!$title['valid']) $errors['title'] = $title['error'];
    if (!$desc['valid']) $errors['description'] = $desc['error'];
    if (!empty($errors)) throw new ApiException(400, 'Fix highlighted collaboration fields.', $errors);

    $colId = uuid_v4();
    $hist = [[
        'status' => 'Pending',
        'actorRole' => 'company',
        'actorName' => $u['company_name'] ?? $u['email'],
        'note' => 'Collaboration proposal sent by company.',
        'createdAt' => gmdate('c'),
    ]];
    $notesMeta = [
        'proposedStartDate' => normalize_text($body['proposedStartDate'] ?? '') ?: null,
        'proposedEndDate' => normalize_text($body['proposedEndDate'] ?? '') ?: null,
        'participantsNeeded' => normalize_text($body['participantsNeeded'] ?? ''),
        'expertiseNeeded' => normalize_text($body['expertiseNeeded'] ?? ''),
    ];

    db()->prepare("
        INSERT INTO faculty_collaborations
            (id, initiated_by, faculty_user_id, company_id, institution_id, collaboration_type, title, description, status, progress_notes, status_history_json)
        VALUES (?, 'company', ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
    ")->execute([$colId, $fac['id'], $u['company_id'], $fac['institution_id'], $cType, $title['value'], $desc['value'], json_encode_safe($notesMeta), json_encode_safe($hist)]);

    create_notification($fac['id'], [
        'type' => 'collaboration',
        'title' => 'New collaboration request from ' . ($u['company_name'] ?? 'Partner Company'),
        'message' => $title['value'],
        'targetModule' => 'faculty',
        'targetView' => 'collaborations',
        'targetId' => $colId,
    ]);

    send_json(201, ['message' => 'Collaboration request sent.', 'id' => $colId]);
}

function company_respond_collaboration(string $collabId): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $stmt = db()->prepare('SELECT * FROM faculty_collaborations WHERE id = ? AND company_id = ? LIMIT 1');
    $stmt->execute([$collabId, $u['company_id']]);
    $col = $stmt->fetch();
    if (!$col) throw new ApiException(404, 'Collaboration request not found.');

    $body = request_json();
    $decision = normalize_text($body['decision'] ?? '');
    $note = normalize_text($body['note'] ?? '');

    if ($col['initiated_by'] === 'faculty') {
        if (!in_array($decision, ['Accepted', 'Rejected', 'Clarification Requested'], true)) {
            throw new ApiException(400, 'Choose Accept, Reject, or Request Clarification.');
        }
        if ($decision !== 'Accepted' && mb_strlen($note) < 5) {
            throw new ApiException(400, 'Provide a clear reason or note (min 5 chars).');
        }
        $newStatus = $decision;
    } else {
        if ($decision !== 'Clarification Provided') {
            throw new ApiException(400, 'Only clarification reply is valid.');
        }
        $newStatus = 'Pending';
    }

    $hist = json_arr($col['status_history_json'] ?? null);
    $hist[] = [
        'status' => $decision,
        'actorRole' => 'company',
        'actorName' => $u['company_name'] ?? $u['email'],
        'note' => $note ?: 'Accepted by company.',
        'createdAt' => gmdate('c'),
    ];

    db()->prepare('UPDATE faculty_collaborations SET status = ?, last_response_note = ?, status_history_json = ? WHERE id = ?')
        ->execute([$newStatus, $note ?: null, json_encode_safe($hist), $collabId]);

    create_notification($col['faculty_user_id'], [
        'type' => 'collaboration',
        'title' => "Collaboration {$decision}",
        'message' => ($u['company_name'] ?? 'Company') . " updated \"{$col['title']}\" to {$decision}.",
        'targetModule' => 'faculty',
        'targetView' => 'collaborations',
        'targetId' => $collabId,
    ]);

    send_json(200, ['message' => "Collaboration updated to {$decision}."]);
}

function company_list_faculty_engagements(): never
{
    $ctx = require_role('company', false, false);
    $stmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name, u.full_name AS faculty_name
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        WHERE fc.company_id = ? AND fc.status IN ('Active', 'Completed')
        ORDER BY fc.updated_at DESC
    ");
    $stmt->execute([$ctx['user']['company_id']]);
    send_json(200, ['engagements' => array_map('faculty_format_engagement', $stmt->fetchAll())]);
}

function company_save_faculty_engagement(): never
{
    $ctx = require_role('company', true, true);
    $u = $ctx['user'];
    $body = request_json();
    $id = normalize_text($body['engagementId'] ?? ($body['collaborationId'] ?? ''));

    if ($id !== '') {
        $stmt = db()->prepare('SELECT * FROM faculty_collaborations WHERE id = ? AND company_id = ? LIMIT 1');
        $stmt->execute([$id, $u['company_id']]);
        $col = $stmt->fetch();
        if (!$col) throw new ApiException(404, 'Collaboration record not found.');

        $meta = json_arr($col['progress_notes'] ?? null);
        if (isset($body['mentorName'])) $meta['mentorName'] = normalize_text($body['mentorName']);
        if (isset($body['mentorTitle'])) $meta['mentorTitle'] = normalize_text($body['mentorTitle']);
        if (isset($body['mentorContactAuthorized'])) $meta['mentorContactAuthorized'] = normalize_text($body['mentorContactAuthorized']);
        if (isset($body['progressStatus'])) $meta['progressStatus'] = normalize_text($body['progressStatus']);
        if (!empty($body['completionSummary'])) $meta['completionSummary'] = normalize_text($body['completionSummary']);
        $fb = json_arr($col['feedback_json'] ?? null);
        if (!empty($body['mentorFeedback'])) {
            $fb[] = [
                'authorName' => $u['full_name'] ?: ($u['company_name'] ?? 'Mentor'),
                'authorRole' => 'company',
                'comment' => normalize_text($body['mentorFeedback']),
                'createdAt' => gmdate('c'),
            ];
        }
        $newStatus = ($meta['progressStatus'] ?? '') === 'Completed' ? 'Completed' : 'Active';
        if ($newStatus === 'Completed' && empty($meta['completedAt'])) {
            $meta['completedAt'] = gmdate('c');
        }
        db()->prepare('UPDATE faculty_collaborations SET status = ?, progress_notes = ?, feedback_json = ? WHERE id = ?')
            ->execute([$newStatus, json_encode_safe($meta), json_encode_safe($fb), $id]);

        send_json(200, ['message' => 'Faculty engagement updated.']);
    }

    // Launch from faculty application
    $appId = normalize_text($body['facultyApplicationId'] ?? '');
    $aStmt = db()->prepare("
        SELECT a.*, o.title, o.type, o.delivery_mode, o.location
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        WHERE a.id = ? AND a.company_id = ? AND a.applicant_role = 'faculty'
        LIMIT 1
    ");
    $aStmt->execute([$appId, $u['company_id']]);
    $app = $aStmt->fetch();
    if (!$app) throw new ApiException(404, 'Faculty application not found.');

    $colId = uuid_v4();
    $meta = [
        'proposedStartDate' => normalize_text($body['startDate'] ?? '') ?: null,
        'proposedEndDate' => normalize_text($body['endDate'] ?? '') ?: null,
        'mentorName' => normalize_text($body['mentorName'] ?? ''),
        'mentorTitle' => normalize_text($body['mentorTitle'] ?? ''),
        'mentorContactAuthorized' => normalize_text($body['mentorContactAuthorized'] ?? ''),
        'deliveryMode' => $app['delivery_mode'],
        'location' => $app['location'],
        'progressStatus' => 'Active',
    ];
    db()->prepare("
        INSERT INTO faculty_collaborations
            (id, initiated_by, faculty_user_id, company_id, institution_id, collaboration_type, title, description, status, progress_notes)
        VALUES (?, 'company', ?, ?, ?, ?, ?, ?, 'Active', ?)
    ")->execute([$colId, $app['applicant_user_id'], $u['company_id'], $app['institution_id'], $app['type'], $app['title'], 'Active engagement launched from faculty application.', json_encode_safe($meta)]);

    send_json(201, ['message' => 'Faculty engagement launched.', 'id' => $colId]);
}

function company_reports(): never
{
    $ctx = require_role('company', false, false);
    $cid = $ctx['user']['company_id'];
    $opps = company_load_posts($cid, 'opportunity');
    $trns = company_load_posts($cid, 'training');
    $apps = company_fetch_applications($cid);

    $appsTotal = count($apps);
    $shortlisted = count(array_filter($apps, static fn(array $a): bool => in_array($a['status'], ['Shortlisted', 'Interview', 'Selected'], true)));
    $selected = count(array_filter($apps, static fn(array $a): bool => $a['status'] === 'Selected'));

    $totalSeats = 0;
    $usedSeats = 0;
    foreach ($trns as $t) {
        if ($t['capacity'] !== null) {
            $totalSeats += $t['capacity'];
            $usedSeats += $t['registeredCount'];
        }
    }

    $byApproval = [];
    foreach ($opps as $o) {
        $k = $o['institutionApprovalStatus'];
        $byApproval[$k] = ($byApproval[$k] ?? 0) + 1;
    }
    $byStage = [];
    foreach ($apps as $a) {
        $k = $a['status'];
        $byStage[$k] = ($byStage[$k] ?? 0) + 1;
    }

    $evStmt = db()->prepare('SELECT response_status, COUNT(*) AS cnt FROM institution_event_requests WHERE company_id = ? GROUP BY response_status');
    $evStmt->execute([$cid]);
    $evByStatus = [];
    $evTotal = 0;
    foreach ($evStmt->fetchAll() as $r) {
        $evByStatus[$r['response_status']] = (int)$r['cnt'];
        $evTotal += (int)$r['cnt'];
    }

    $colStmt = db()->prepare('SELECT status, COUNT(*) AS cnt FROM faculty_collaborations WHERE company_id = ? GROUP BY status');
    $colStmt->execute([$cid]);
    $colByStatus = [];
    $colTotal = 0;
    foreach ($colStmt->fetchAll() as $r) {
        $colByStatus[$r['status']] = (int)$r['cnt'];
        $colTotal += (int)$r['cnt'];
    }

    $intStmt = db()->prepare('SELECT COUNT(*) FROM internship_records WHERE company_id = ?');
    $intStmt->execute([$cid]);
    $internshipsTotal = (int)$intStmt->fetchColumn();

    $feStmt = db()->prepare("SELECT COUNT(*) FROM faculty_collaborations WHERE company_id = ? AND status IN ('Active', 'Completed')");
    $feStmt->execute([$cid]);
    $facultyEngTotal = (int)$feStmt->fetchColumn();

    $skillMap = [];
    foreach (array_merge($opps, $trns) as $p) {
        foreach ($p['requiredSkills'] as $sk) {
            if (!isset($skillMap[$sk])) $skillMap[$sk] = ['skill' => $sk, 'requiredCount' => 0, 'preferredCount' => 0];
            $skillMap[$sk]['requiredCount']++;
        }
        foreach ($p['preferredSkills'] as $sk) {
            if (!isset($skillMap[$sk])) $skillMap[$sk] = ['skill' => $sk, 'requiredCount' => 0, 'preferredCount' => 0];
            $skillMap[$sk]['preferredCount']++;
        }
    }

    $pct = static fn(int $num, int $den): string => $den === 0 ? '0%' : round(($num / $den) * 100, 1) . '%';

    send_json(200, [
        'opportunitiesTotal' => count($opps),
        'applicationsTotal' => $appsTotal,
        'eventRequestsTotal' => $evTotal,
        'collaborationsTotal' => $colTotal,
        'internshipsTotal' => $internshipsTotal,
        'facultyEngagementsTotal' => $facultyEngTotal,
        'shortlistRate' => ['value' => $pct($shortlisted, $appsTotal), 'definition' => "{$shortlisted} of {$appsTotal} applications shortlisted/interviewed/selected"],
        'selectionRate' => ['value' => $pct($selected, $appsTotal), 'definition' => "{$selected} of {$appsTotal} applications selected"],
        'trainingUtilization' => ['value' => $pct($usedSeats, $totalSeats), 'definition' => "{$usedSeats} of {$totalSeats} capped training seats filled"],
        'opportunitiesByApprovalStatus' => $byApproval,
        'applicationsByStage' => $byStage,
        'eventRequestsByStatus' => $evByStatus,
        'collaborationsByStatus' => $colByStatus,
        'skillDemandTrends' => array_values($skillMap),
    ]);
}
