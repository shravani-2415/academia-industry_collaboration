<?php

declare(strict_types=1);

function faculty_load_profile_row(string $userId): array
{
    $stmt = db()->prepare('SELECT * FROM faculty_profiles WHERE user_id = ? LIMIT 1');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    if (!$row) {
        throw new ApiException(404, 'Faculty profile not found.');
    }
    return $row;
}

function faculty_format_profile(array $user, array $fp): array
{
    $expMeta = json_arr($fp['expertise_json'] ?? null);
    return [
        'fullName' => $user['full_name'] ?? '',
        'email' => $user['email'],
        'phone' => $user['phone'] ?? '',
        'institutionName' => $user['institution_name'] ?? '',
        'department' => $fp['department'],
        'designation' => $fp['designation'],
        'headline' => $expMeta['headline'] ?? '',
        'bio' => $fp['bio'] ?? '',
        'expertise' => $expMeta['summary'] ?? '',
        'subjectsTechnologies' => json_arr($fp['technologies_json'] ?? null),
        'researchInterests' => $expMeta['researchInterests'] ?? [],
        'collaborationInterests' => json_arr($fp['collaboration_interests_json'] ?? null),
        'preferredModes' => $expMeta['preferredModes'] ?? [],
        'availability' => $fp['availability'] ?? '',
        'linkedinUrl' => $expMeta['linkedinUrl'] ?? '',
        'scholarUrl' => $expMeta['scholarUrl'] ?? '',
        'shareContactWithPartners' => (int)$fp['share_contact_with_partners'] === 1,
    ];
}

function faculty_fetch_approved_posts(array $user, string $recordKind = 'opportunity'): array
{
    if ($user['verification_status'] !== 'Verified') {
        return [];
    }
    $stmt = db()->prepare("
        SELECT o.*, c.name AS company_name,
               r.id AS review_id, r.target_audience, r.target_departments_json
        FROM opportunities o
        INNER JOIN opportunity_reviews r ON r.opportunity_id = o.id
        INNER JOIN companies c ON c.id = o.company_id
        WHERE r.institution_id = ?
          AND r.decision = 'Approved'
          AND r.target_audience IN ('Faculty', 'Both')
          AND o.record_kind = ?
          AND o.status = 'Active'
          AND c.is_active = 1
          AND c.verification_status = 'Verified'
          AND (o.deadline IS NULL OR o.deadline >= ?)
        ORDER BY o.created_at DESC
    ");
    $stmt->execute([$user['institution_id'], $recordKind, gmdate('Y-m-d')]);
    $rows = $stmt->fetchAll();

    $fp = faculty_load_profile_row($user['id']);
    $appMap = [];
    if ($recordKind === 'opportunity') {
        $aStmt = db()->prepare('SELECT id, opportunity_id, status, submitted_at FROM applications WHERE applicant_user_id = ?');
        $aStmt->execute([$user['id']]);
        foreach ($aStmt->fetchAll() as $a) {
            $appMap[$a['opportunity_id']] = $a;
        }
    } else {
        $tStmt = db()->prepare("SELECT id, opportunity_id, status, completion_note, registered_at, completed_at FROM training_registrations WHERE user_id = ? AND status != 'Cancelled'");
        $tStmt->execute([$user['id']]);
        foreach ($tStmt->fetchAll() as $t) {
            $appMap[$t['opportunity_id']] = $t;
        }
    }

    $out = [];
    foreach ($rows as $row) {
        $targetDepts = json_arr($row['target_departments_json'] ?? null);
        if (!empty($targetDepts) && !in_array(strtolower($fp['department']), array_map('strtolower', $targetDepts), true)) {
            continue;
        }

        $mand = json_arr($row['mandatory_eligibility_json'] ?? null);
        $blockers = [];
        if (!empty($mand['departments']) && is_array($mand['departments'])) {
            if (!in_array(strtolower($fp['department']), array_map('strtolower', $mand['departments']), true)) {
                $blockers[] = 'Eligible departments: ' . implode(', ', $mand['departments']) . '.';
            }
        }
        $eligible = empty($blockers);
        $skills = json_arr($row['skills_json'] ?? null);

        $item = [
            'id' => $row['id'],
            'reviewId' => $row['review_id'],
            'companyId' => $row['company_id'],
            'companyName' => $row['company_name'],
            'type' => $row['type'],
            'title' => $row['title'],
            'description' => $row['description'],
            'audience' => $row['target_audience'],
            'skillsRequired' => $skills,
            'topics' => $skills,
            'deliveryMode' => $row['delivery_mode'],
            'location' => $row['location'] ?? '',
            'startDate' => $row['start_date'],
            'endDate' => $row['end_date'],
            'deadline' => $row['deadline'],
            'registrationDeadline' => $row['deadline'],
            'duration' => $row['schedule_text'] ?? '',
            'scheduleText' => $row['schedule_text'] ?? '',
            'capacity' => $row['capacity'] !== null ? (int)$row['capacity'] : null,
            'isPaid' => (int)$row['is_paid'] === 1,
            'feeAmount' => (float)$row['fee_amount'],
            'currency' => $row['currency'] ?? 'INR',
            'priceDisplay' => format_price_display($row),
            'feeIncludes' => $row['fee_includes'] ?? '',
            'paymentTerms' => $row['payment_terms'] ?? '',
            'cancellationTerms' => $row['cancellation_terms'] ?? '',
            'programStatus' => compute_opportunity_effective_status($row),
            'eligibilityAssessment' => [
                'eligible' => $eligible,
                'status' => $eligible ? 'Eligible' : 'Not Eligible',
                'blockers' => $blockers,
            ],
            'eligibilityStatus' => $eligible ? 'Eligible' : 'Not Eligible',
            'eligibilityBlockers' => $blockers,
        ];

        if ($recordKind === 'opportunity') {
            $app = $appMap[$row['id']] ?? null;
            $item['application'] = $app ? [
                'id' => $app['id'],
                'status' => $app['status'],
                'submittedAt' => to_iso($app['submitted_at']),
            ] : null;
        } else {
            $cntStmt = db()->prepare("SELECT COUNT(*) FROM training_registrations WHERE opportunity_id = ? AND status != 'Cancelled'");
            $cntStmt->execute([$row['id']]);
            $regCount = (int)$cntStmt->fetchColumn();
            $cap = $item['capacity'];
            $remaining = $cap !== null ? max(0, $cap - $regCount) : null;
            $isFull = $cap !== null && $remaining <= 0;
            $deadlinePassed = !empty($row['deadline']) && $row['deadline'] < gmdate('Y-m-d');
            $myReg = $appMap[$row['id']] ?? null;

            $item['registeredCount'] = $regCount;
            $item['seatsRemaining'] = $remaining;
            $item['isFull'] = $isFull;
            $item['deadlinePassed'] = $deadlinePassed;
            $item['canRegister'] = $myReg === null && !$isFull && !$deadlinePassed && $eligible;
            $item['myRegistration'] = $myReg ? [
                'id' => $myReg['id'],
                'status' => $myReg['status'],
                'completionSummary' => $myReg['completion_note'] ?? '',
                'registeredAt' => to_iso($myReg['registered_at']),
                'completedAt' => to_iso($myReg['completed_at']),
            ] : null;
            $item['feedback'] = [];
        }

        $out[] = $item;
    }
    return $out;
}

function faculty_format_collaboration(array $row): array
{
    $notesMeta = json_arr($row['progress_notes'] ?? null);
    return [
        'id' => $row['id'],
        'initiatedByRole' => $row['initiated_by'],
        'facultyUserId' => $row['faculty_user_id'],
        'facultyName' => $row['faculty_name'] ?? '',
        'facultyDepartment' => $row['faculty_department'] ?? '',
        'facultyDesignation' => $row['faculty_designation'] ?? '',
        'companyId' => $row['company_id'],
        'companyName' => $row['company_name'] ?? '',
        'institutionId' => $row['institution_id'],
        'institutionName' => $row['institution_name'] ?? '',
        'collaborationType' => $row['collaboration_type'],
        'title' => $row['title'],
        'description' => $row['description'],
        'proposedTimeline' => $row['proposed_timeline'] ?? '',
        'proposedStartDate' => $notesMeta['proposedStartDate'] ?? null,
        'proposedEndDate' => $notesMeta['proposedEndDate'] ?? null,
        'participantsNeeded' => $notesMeta['participantsNeeded'] ?? '',
        'expertiseNeeded' => $notesMeta['expertiseNeeded'] ?? '',
        'status' => $row['status'],
        'lastResponseNote' => $row['last_response_note'] ?? '',
        'statusHistory' => json_arr($row['status_history_json'] ?? null),
        'feedback' => json_arr($row['feedback_json'] ?? null),
        'engagementId' => in_array($row['status'], ['Active', 'Completed'], true) ? $row['id'] : null,
        'createdAt' => to_iso($row['created_at']),
        'updatedAt' => to_iso($row['updated_at']),
    ];
}

function faculty_format_engagement(array $row): array
{
    $meta = json_arr($row['progress_notes'] ?? null);
    return [
        'id' => $row['id'],
        'collaborationId' => $row['id'],
        'title' => $row['title'],
        'companyName' => $row['company_name'] ?? '',
        'facultyName' => $row['faculty_name'] ?? '',
        'institutionName' => $row['institution_name'] ?? '',
        'engagementType' => $row['collaboration_type'],
        'deliveryMode' => $meta['deliveryMode'] ?? 'Hybrid',
        'location' => $meta['location'] ?? '',
        'startDate' => $meta['proposedStartDate'] ?? null,
        'endDate' => $meta['proposedEndDate'] ?? null,
        'mentorName' => $meta['mentorName'] ?? '',
        'mentorTitle' => $meta['mentorTitle'] ?? '',
        'mentorContactAuthorized' => $meta['mentorContactAuthorized'] ?? '',
        'progressStatus' => $row['status'] === 'Completed' ? 'Completed' : ($meta['progressStatus'] ?? 'Active'),
        'milestones' => $meta['milestones'] ?? [],
        'completionSummary' => $meta['completionSummary'] ?? '',
        'completedAt' => $meta['completedAt'] ?? null,
        'feedback' => json_arr($row['feedback_json'] ?? null),
    ];
}

function faculty_fetch_collaborations(string $facultyUserId): array
{
    $stmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        WHERE fc.faculty_user_id = ?
        ORDER BY fc.updated_at DESC
    ");
    $stmt->execute([$facultyUserId]);
    return array_map('faculty_format_collaboration', $stmt->fetchAll());
}

function faculty_fetch_events(array $user): array
{
    if ($user['verification_status'] !== 'Verified') {
        return [];
    }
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
          AND e.intended_audience IN ('Faculty', 'Both')
        ORDER BY e.event_date ASC
    ");
    $stmt->execute([$user['id'], $user['institution_id']]);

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
            'eventDate' => $row['event_date'],
            'startTime' => $row['event_time'],
            'endTime' => '',
            'timezone' => $row['timezone'],
            'deliveryMode' => $row['venue_or_mode'],
            'venueOrAccess' => $row['location_or_link'] ?? '',
            'intendedAudience' => $row['intended_audience'],
            'audience' => json_arr($row['target_departments_json'] ?? null),
            'capacity' => $cap,
            'seatsRemaining' => $remaining,
            'isFull' => $remaining <= 0,
            'registrationDeadline' => $row['registration_deadline'],
            'canRegister' => $remaining > 0 && (empty($row['registration_deadline']) || $row['registration_deadline'] >= gmdate('Y-m-d')),
            'myRegistration' => $row['my_reg_status'] ? ['status' => $row['my_reg_status']] : null,
            'representativeInfo' => $row['representative_name'] ? [
                'name' => $row['representative_name'],
                'title' => $row['position_title'],
                'expertise' => $row['expertise'],
                'experience' => $row['experience'],
                'biography' => $row['biography'],
            ] : null,
        ];
    }
    return $events;
}

function faculty_overview(): never
{
    $ctx = require_role('faculty', false, false);
    $u = $ctx['user'];
    $fp = faculty_load_profile_row($u['id']);

    $unreadStmt = db()->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
    $unreadStmt->execute([$u['id']]);

    $collabs = faculty_fetch_collaborations($u['id']);
    $engStmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name, u.full_name AS faculty_name
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        WHERE fc.faculty_user_id = ? AND fc.status IN ('Active', 'Completed')
        ORDER BY fc.updated_at DESC
    ");
    $engStmt->execute([$u['id']]);
    $engagements = array_map('faculty_format_engagement', $engStmt->fetchAll());

    send_json(200, [
        'user' => sanitize_user($u),
        'unreadNotificationsCount' => (int)$unreadStmt->fetchColumn(),
        'profile' => faculty_format_profile($u, $fp),
        'collaborations' => $collabs,
        'approvedOpportunities' => faculty_fetch_approved_posts($u, 'opportunity'),
        'approvedTrainings' => faculty_fetch_approved_posts($u, 'training'),
        'approvedEvents' => faculty_fetch_events($u),
        'engagements' => $engagements,
        'recentFeedback' => [],
    ]);
}

function faculty_verification_history_for_user(string $userId): array
{
    $vhStmt = db()->prepare("
        SELECT id, target_type AS targetType, target_id AS targetId, target_name AS targetName,
               outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole,
               created_at AS decidedAt
        FROM verification_history
        WHERE target_type = 'faculty' AND target_user_id = ?
        ORDER BY created_at DESC
        LIMIT 10
    ");
    $vhStmt->execute([$userId]);
    return array_map(static function (array $h): array {
        $h['decidedAt'] = to_iso($h['decidedAt']);
        return $h;
    }, $vhStmt->fetchAll());
}

function faculty_get_profile(): never
{
    $ctx = require_role('faculty', false, false);
    $u = $ctx['user'];
    $fp = faculty_load_profile_row($u['id']);
    send_json(200, [
        'user' => sanitize_user($u),
        'profile' => faculty_format_profile($u, $fp),
        'sharingDisclosure' => 'Contact phone is private unless you explicitly enable partner sharing.',
        'verificationHistory' => faculty_verification_history_for_user($u['id']),
    ]);
}

function faculty_update_profile(): never
{
    $ctx = require_role('faculty', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $errors = [];

    $nameCheck = validate_person_name($body['fullName'] ?? $u['full_name'], 'Full name');
    if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];

    $phoneCheck = validate_phone_field($body['phone'] ?? '', 'Contact phone', false);
    if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];

    $deptCheck = validate_text_len($body['department'] ?? '', 'Department', 2, 120, true, true);
    if (!$deptCheck['valid']) $errors['department'] = $deptCheck['error'];

    $desigCheck = validate_text_len($body['designation'] ?? '', 'Designation', 2, 100, true, true);
    if (!$desigCheck['valid']) $errors['designation'] = $desigCheck['error'];

    $liCheck = validate_safe_url($body['linkedinUrl'] ?? '', 'LinkedIn URL', false);
    if (!$liCheck['valid']) $errors['linkedinUrl'] = $liCheck['error'];

    $scCheck = validate_safe_url($body['scholarUrl'] ?? '', 'Scholar URL', false);
    if (!$scCheck['valid']) $errors['scholarUrl'] = $scCheck['error'];

    if (!empty($errors)) {
        throw new ApiException(400, 'Please fix the highlighted faculty profile fields.', $errors);
    }

    $expMeta = [
        'headline' => normalize_text($body['headline'] ?? ''),
        'summary' => normalize_text($body['expertise'] ?? ''),
        'researchInterests' => parse_tag_list($body['researchInterests'] ?? []),
        'preferredModes' => parse_tag_list($body['preferredModes'] ?? []),
        'linkedinUrl' => $liCheck['value'],
        'scholarUrl' => $scCheck['value'],
    ];

    $shouldResubmit = !empty($body['resubmitForApproval']) && in_array($u['verification_status'], ['Rejected', 'Needs correction'], true);

    db_transaction(function (PDO $pdo) use ($u, $nameCheck, $phoneCheck, $deptCheck, $desigCheck, $expMeta, $body, $shouldResubmit): void {
        if ($shouldResubmit) {
            $pdo->prepare("UPDATE users SET full_name = ?, phone = ?, verification_status = 'Pending verification' WHERE id = ?")
                ->execute([$nameCheck['value'], $phoneCheck['value'] ?: null, $u['id']]);
        } else {
            $pdo->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?')
                ->execute([$nameCheck['value'], $phoneCheck['value'] ?: null, $u['id']]);
        }

        $pdo->prepare("
            UPDATE faculty_profiles
            SET department = ?, designation = ?, expertise_json = ?, technologies_json = ?,
                collaboration_interests_json = ?, availability = ?, bio = ?, share_contact_with_partners = ?
            WHERE user_id = ?
        ")->execute([
            $deptCheck['value'],
            $desigCheck['value'],
            json_encode_safe($expMeta),
            json_encode_safe(parse_tag_list($body['subjectsTechnologies'] ?? [])),
            json_encode_safe(parse_tag_list($body['collaborationInterests'] ?? [])),
            normalize_text($body['availability'] ?? '') ?: null,
            normalize_text($body['bio'] ?? '') ?: null,
            !empty($body['shareContactWithPartners']) ? 1 : 0,
            $u['id'],
        ]);

        if ($shouldResubmit) {
            record_verification([
                'targetType' => 'faculty',
                'targetId' => $u['id'],
                'targetUserId' => $u['id'],
                'targetName' => $nameCheck['value'],
                'institutionId' => $u['institution_id'],
                'outcome' => 'Pending verification',
                'reason' => 'Faculty member updated profile and resent for institutional approval.',
                'decidedByUserId' => $u['id'],
                'decidedByName' => $nameCheck['value'],
                'decidedByRole' => 'faculty',
            ]);

            record_audit_log([
                'actorUserId' => $u['id'],
                'actorRole' => 'faculty',
                'actorName' => $nameCheck['value'],
                'action' => 'member.resubmitted',
                'targetType' => 'faculty',
                'targetId' => $u['id'],
                'targetLabel' => $u['email'],
                'institutionId' => $u['institution_id'],
                'reason' => 'Resent rejected/needs-correction faculty profile for institutional approval',
                'result' => 'success',
            ]);
        }
    });

    if ($shouldResubmit && !empty($u['institution_id'])) {
        notify_role_users('institution', [
            'type' => 'verification',
            'title' => 'Faculty profile resubmitted for approval',
            'message' => "{$nameCheck['value']} ({$u['email']}) updated their profile and requested verification review.",
            'targetModule' => 'institute',
            'targetView' => 'profile',
            'targetId' => $u['id'],
        ], $u['institution_id']);
    }

    $updated = load_full_user_by_id($u['id']);
    send_json(200, [
        'message' => $shouldResubmit
            ? 'Faculty profile updated and resent to your institution for approval.'
            : 'Faculty profile saved.',
        'user' => sanitize_user($updated),
        'profile' => faculty_format_profile($updated, faculty_load_profile_row($u['id'])),
        'verificationHistory' => faculty_verification_history_for_user($u['id']),
    ]);
}

function faculty_list_opportunities(): never
{
    $ctx = require_role('faculty', true, false);
    send_json(200, ['opportunities' => faculty_fetch_approved_posts($ctx['user'], 'opportunity')]);
}

function faculty_get_opportunity(string $oppId): never
{
    $ctx = require_role('faculty', true, false);
    foreach (faculty_fetch_approved_posts($ctx['user'], 'opportunity') as $o) {
        if ($o['id'] === $oppId) {
            send_json(200, ['opportunity' => $o]);
        }
    }
    throw new ApiException(404, 'Approved faculty opportunity not found.');
}

function faculty_apply_opportunity(string $oppId): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];

    $target = null;
    foreach (faculty_fetch_approved_posts($u, 'opportunity') as $o) {
        if ($o['id'] === $oppId) {
            $target = $o;
            break;
        }
    }
    if (!$target) {
        throw new ApiException(404, 'Opportunity not approved for faculty access.');
    }
    if (!$target['eligibilityAssessment']['eligible']) {
        throw new ApiException(400, implode(' ', $target['eligibilityAssessment']['blockers']));
    }

    $dup = db()->prepare('SELECT id FROM applications WHERE opportunity_id = ? AND applicant_user_id = ? LIMIT 1');
    $dup->execute([$oppId, $u['id']]);
    if ($dup->fetch()) {
        throw new ApiException(409, 'You have already applied to this opportunity.');
    }

    $body = request_json();
    $note = normalize_text($body['coverNote'] ?? ($body['proposalNote'] ?? ''));
    $appId = uuid_v4();

    db_transaction(function (PDO $pdo) use ($appId, $oppId, $target, $u, $note): void {
        $pdo->prepare("
            INSERT INTO applications (id, opportunity_id, opportunity_review_id, applicant_user_id, applicant_role, institution_id, company_id, status, cover_note)
            VALUES (?, ?, ?, ?, 'faculty', ?, ?, 'Applied', ?)
        ")->execute([$appId, $oppId, $target['reviewId'], $u['id'], $u['institution_id'], $target['companyId'], $note ?: null]);

        $pdo->prepare("
            INSERT INTO application_status_history (id, application_id, status, note, updated_by_user_id)
            VALUES (?, ?, 'Applied', 'Application submitted by faculty member.', ?)
        ")->execute([uuid_v4(), $appId, $u['id']]);
    });

    notify_role_users('company', [
        'type' => 'application',
        'title' => 'New faculty opportunity application',
        'message' => ($u['full_name'] ?: $u['email']) . " applied for {$target['title']}.",
        'targetModule' => 'company',
        'targetView' => 'applications',
        'targetId' => $appId,
    ], null, $target['companyId']);

    send_json(201, ['message' => 'Application submitted.', 'applicationId' => $appId]);
}

function faculty_list_applications(): never
{
    $ctx = require_role('faculty', false, false);
    $stmt = db()->prepare("
        SELECT a.*, o.title AS opp_title, o.type AS opp_type, c.name AS company_name
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        WHERE a.applicant_user_id = ?
        ORDER BY a.submitted_at DESC
    ");
    $stmt->execute([$ctx['user']['id']]);
    $apps = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'opportunityId' => $r['opportunity_id'],
        'title' => $r['opp_title'],
        'type' => $r['opp_type'],
        'companyName' => $r['company_name'],
        'status' => $r['status'],
        'submittedAt' => to_iso($r['submitted_at']),
    ], $stmt->fetchAll());
    send_json(200, ['applications' => $apps]);
}

function faculty_list_trainings(): never
{
    $ctx = require_role('faculty', true, false);
    send_json(200, ['trainings' => faculty_fetch_approved_posts($ctx['user'], 'training')]);
}

function faculty_register_training(string $oppId): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];

    $target = null;
    foreach (faculty_fetch_approved_posts($u, 'training') as $tr) {
        if ($tr['id'] === $oppId) {
            $target = $tr;
            break;
        }
    }
    if (!$target) {
        throw new ApiException(404, 'Approved faculty training program not found.');
    }
    if (!$target['eligibilityAssessment']['eligible']) {
        throw new ApiException(400, implode(' ', $target['eligibilityAssessment']['blockers']));
    }
    if ($target['deadlinePassed']) {
        throw new ApiException(400, 'Registration deadline has passed.');
    }

    db_transaction(function (PDO $pdo) use ($oppId, $target, $u): void {
        $lock = $pdo->prepare('SELECT capacity FROM opportunities WHERE id = ? FOR UPDATE');
        $lock->execute([$oppId]);
        $oppRow = $lock->fetch();

        $ex = $pdo->prepare('SELECT id, status FROM training_registrations WHERE opportunity_id = ? AND user_id = ? LIMIT 1');
        $ex->execute([$oppId, $u['id']]);
        $exRow = $ex->fetch();
        if ($exRow && $exRow['status'] !== 'Cancelled') {
            throw new ApiException(409, 'Already registered for this program.');
        }
        if ($oppRow && $oppRow['capacity'] !== null) {
            $cnt = $pdo->prepare("SELECT COUNT(*) FROM training_registrations WHERE opportunity_id = ? AND status != 'Cancelled'");
            $cnt->execute([$oppId]);
            if ((int)$cnt->fetchColumn() >= (int)$oppRow['capacity']) {
                throw new ApiException(409, 'Training capacity has been reached.');
            }
        }
        if ($exRow) {
            $pdo->prepare("UPDATE training_registrations SET status = 'Registered', registered_at = UTC_TIMESTAMP() WHERE id = ?")
                ->execute([$exRow['id']]);
        } else {
            $pdo->prepare("
                INSERT INTO training_registrations (id, opportunity_id, opportunity_review_id, user_id, user_role, institution_id, status)
                VALUES (?, ?, ?, ?, 'faculty', ?, 'Registered')
            ")->execute([uuid_v4(), $oppId, $target['reviewId'], $u['id'], $u['institution_id']]);
        }
    });

    send_json(201, ['message' => 'Registered for ' . $target['title'] . '.']);
}

function faculty_cancel_training(string $oppId): never
{
    $ctx = require_role('faculty', true, true);
    db()->prepare("UPDATE training_registrations SET status = 'Cancelled' WHERE opportunity_id = ? AND user_id = ? AND status = 'Registered'")
        ->execute([$oppId, $ctx['user']['id']]);
    send_json(200, ['message' => 'Training registration cancelled.']);
}

function faculty_list_collaborations(): never
{
    $ctx = require_role('faculty', true, false);
    $u = $ctx['user'];

    $cmpStmt = db()->query("SELECT id, name FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC");
    $cat = portal_catalog();

    send_json(200, [
        'collaborations' => faculty_fetch_collaborations($u['id']),
        'verifiedCompanies' => $cmpStmt->fetchAll(),
        'collaborationTypes' => $cat['collaborationTypes'],
    ]);
}

function faculty_create_collaboration(): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];
    $body = request_json();
    $errors = [];

    $companyId = normalize_text($body['companyId'] ?? '');
    $cmpStmt = db()->prepare("SELECT id, name FROM companies WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
    $cmpStmt->execute([$companyId]);
    $company = $cmpStmt->fetch();
    if (!$company) $errors['companyId'] = 'Select a verified partner company.';

    $cType = normalize_text($body['collaborationType'] ?? '');
    if (!in_array($cType, portal_catalog()['collaborationTypes'], true)) {
        $errors['collaborationType'] = 'Select a valid collaboration type.';
    }

    $titleCheck = validate_text_len($body['title'] ?? '', 'Collaboration title', 5, 160, true, true);
    if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];

    $descCheck = validate_text_len($body['description'] ?? '', 'Proposal details', 15, 3000, true, true);
    if (!$descCheck['valid']) $errors['description'] = $descCheck['error'];

    if (!empty($errors)) {
        throw new ApiException(400, 'Please fix the highlighted collaboration fields.', $errors);
    }

    $collabId = uuid_v4();
    $nowIso = gmdate('c');
    $history = [[
        'status' => 'Pending',
        'actorRole' => 'faculty',
        'actorName' => $u['full_name'] ?: $u['email'],
        'note' => 'Collaboration proposal initiated by faculty.',
        'createdAt' => $nowIso,
    ]];
    $notesMeta = [
        'proposedStartDate' => normalize_text($body['proposedStartDate'] ?? '') ?: null,
        'proposedEndDate' => normalize_text($body['proposedEndDate'] ?? '') ?: null,
        'participantsNeeded' => normalize_text($body['participantsNeeded'] ?? ''),
        'expertiseNeeded' => normalize_text($body['expertiseNeeded'] ?? ''),
    ];
    $timeline = trim(($notesMeta['proposedStartDate'] ?? '') . ($notesMeta['proposedEndDate'] ? ' to ' . $notesMeta['proposedEndDate'] : ''));

    db()->prepare("
        INSERT INTO faculty_collaborations
            (id, initiated_by, faculty_user_id, company_id, institution_id, collaboration_type, title, description, proposed_timeline, status, progress_notes, status_history_json)
        VALUES (?, 'faculty', ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
    ")->execute([
        $collabId, $u['id'], $company['id'], $u['institution_id'],
        $cType, $titleCheck['value'], $descCheck['value'], $timeline ?: null,
        json_encode_safe($notesMeta), json_encode_safe($history),
    ]);

    notify_role_users('company', [
        'type' => 'collaboration',
        'title' => 'New faculty collaboration proposal',
        'message' => ($u['full_name'] ?: $u['email']) . " proposed: {$titleCheck['value']}.",
        'targetModule' => 'company',
        'targetView' => 'collaborations',
        'targetId' => $collabId,
    ], null, $company['id']);

    send_json(201, ['message' => 'Collaboration request sent to ' . $company['name'] . '.', 'collaborationId' => $collabId]);
}

function faculty_respond_collaboration(string $collabId): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];
    $body = request_json();

    $stmt = db()->prepare("
        SELECT fc.*, c.name AS company_name
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        WHERE fc.id = ? AND fc.faculty_user_id = ?
        LIMIT 1
    ");
    $stmt->execute([$collabId, $u['id']]);
    $col = $stmt->fetch();
    if (!$col) {
        throw new ApiException(404, 'Collaboration request not found.');
    }

    $decision = normalize_text($body['decision'] ?? '');
    $note = normalize_text($body['note'] ?? '');

    if ($col['initiated_by'] === 'company') {
        if (!in_array($decision, ['Accepted', 'Rejected', 'Clarification Requested'], true)) {
            throw new ApiException(400, 'Choose Accept, Reject, or Request Clarification.');
        }
        if (in_array($decision, ['Rejected', 'Clarification Requested'], true) && mb_strlen($note) < 5) {
            throw new ApiException(400, 'Provide a clear note (at least 5 characters) when rejecting or requesting clarification.');
        }
        $newStatus = $decision;
    } else {
        if ($decision !== 'Clarification Provided' || $col['status'] !== 'Clarification Requested') {
            throw new ApiException(400, 'Only clarification replies are permitted on outgoing pending requests.');
        }
        if (mb_strlen($note) < 5) {
            throw new ApiException(400, 'Provide clarification details (at least 5 characters).');
        }
        $newStatus = 'Pending';
    }

    $history = json_arr($col['status_history_json'] ?? null);
    $history[] = [
        'status' => $decision,
        'actorRole' => 'faculty',
        'actorName' => $u['full_name'] ?: $u['email'],
        'note' => $note ?: ($decision === 'Accepted' ? 'Accepted by faculty.' : ''),
        'createdAt' => gmdate('c'),
    ];

    db()->prepare('UPDATE faculty_collaborations SET status = ?, last_response_note = ?, status_history_json = ? WHERE id = ?')
        ->execute([$newStatus, $note ?: null, json_encode_safe($history), $collabId]);

    notify_role_users('company', [
        'type' => 'collaboration',
        'title' => "Faculty collaboration: {$decision}",
        'message' => ($u['full_name'] ?: $u['email']) . " updated \"{$col['title']}\" to {$decision}.",
        'targetModule' => 'company',
        'targetView' => 'collaborations',
        'targetId' => $collabId,
    ], null, $col['company_id']);

    notify_role_users('institution', [
        'type' => 'collaboration',
        'title' => "Faculty collaboration updated: {$decision}",
        'message' => ($u['full_name'] ?: $u['email']) . " & {$col['company_name']}: {$col['title']} ({$decision}).",
        'targetModule' => 'institute',
        'targetView' => 'collaborations',
        'targetId' => $collabId,
    ], $u['institution_id']);

    send_json(200, ['message' => "Collaboration updated to {$decision}."]);
}

function faculty_research_projects(): never
{
    $ctx = require_role('faculty', true, false);
    $u = $ctx['user'];

    $researchTypes = ['Faculty Internship', 'Research Project', 'Consultancy', 'Mentorship', 'Live Industry Project', 'Project'];
    $opps = array_values(array_filter(
        faculty_fetch_approved_posts($u, 'opportunity'),
        static fn(array $o): bool => in_array($o['type'], $researchTypes, true)
    ));

    $allCollabs = faculty_fetch_collaborations($u['id']);
    $acceptedCollabs = array_values(array_filter($allCollabs, static fn(array $c): bool => $c['status'] === 'Accepted'));

    $engStmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name, u.full_name AS faculty_name
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        WHERE fc.faculty_user_id = ? AND fc.status IN ('Active', 'Completed')
        ORDER BY fc.updated_at DESC
    ");
    $engStmt->execute([$u['id']]);
    $engagements = array_map('faculty_format_engagement', $engStmt->fetchAll());

    send_json(200, [
        'opportunities' => $opps,
        'acceptedCollaborations' => $acceptedCollabs,
        'engagements' => $engagements,
    ]);
}

function faculty_update_engagement_progress(string $engId): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];
    $stmt = db()->prepare("SELECT * FROM faculty_collaborations WHERE id = ? AND faculty_user_id = ? AND status IN ('Active', 'Completed') LIMIT 1");
    $stmt->execute([$engId, $u['id']]);
    $row = $stmt->fetch();
    if (!$row) {
        throw new ApiException(404, 'Active faculty engagement not found.');
    }

    $body = request_json();
    $action = normalize_text($body['action'] ?? 'milestone');
    $meta = json_arr($row['progress_notes'] ?? null);
    $newStatus = $row['status'];

    if ($action === 'complete') {
        $sumCheck = validate_text_len($body['completionSummary'] ?? '', 'Completion summary', 10, 1500, true, true);
        if (!$sumCheck['valid']) {
            throw new ApiException(400, $sumCheck['error'], ['completionSummary' => $sumCheck['error']]);
        }
        $newStatus = 'Completed';
        $meta['progressStatus'] = 'Completed';
        $meta['completionSummary'] = $sumCheck['value'];
        $meta['completedAt'] = gmdate('c');
        $msg = 'Completion record saved.';
    } else {
        $msCheck = validate_text_len($body['milestoneTitle'] ?? '', 'Milestone', 3, 200, true, true);
        if (!$msCheck['valid']) {
            throw new ApiException(400, $msCheck['error'], ['milestoneTitle' => $msCheck['error']]);
        }
        $milestones = $meta['milestones'] ?? [];
        $milestones[] = [
            'id' => uuid_v4(),
            'title' => $msCheck['value'],
            'status' => 'Logged',
            'date' => gmdate('Y-m-d'),
        ];
        $meta['milestones'] = $milestones;
        $meta['progressStatus'] = 'In Progress';
        $msg = 'Milestone logged.';
    }

    db()->prepare('UPDATE faculty_collaborations SET status = ?, progress_notes = ? WHERE id = ?')
        ->execute([$newStatus, json_encode_safe($meta), $engId]);

    send_json(200, ['message' => $msg]);
}

function faculty_submit_feedback(): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];
    $body = request_json();
    $targetType = normalize_text($body['targetType'] ?? '');
    $targetId = normalize_text($body['targetId'] ?? '');
    $commentCheck = validate_text_len($body['comment'] ?? '', 'Feedback', 5, 1000, true, true);
    if (!$commentCheck['valid']) {
        throw new ApiException(400, $commentCheck['error'], ['comment' => $commentCheck['error']]);
    }

    if ($targetType === 'engagement') {
        $stmt = db()->prepare('SELECT id, feedback_json FROM faculty_collaborations WHERE id = ? AND faculty_user_id = ? LIMIT 1');
        $stmt->execute([$targetId, $u['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            throw new ApiException(404, 'Engagement not found.');
        }
        $fb = json_arr($row['feedback_json'] ?? null);
        $fb[] = [
            'authorName' => $u['full_name'] ?: $u['email'],
            'authorRole' => 'faculty',
            'comment' => $commentCheck['value'],
            'createdAt' => gmdate('c'),
        ];
        db()->prepare('UPDATE faculty_collaborations SET feedback_json = ? WHERE id = ?')
            ->execute([json_encode_safe($fb), $targetId]);
    }

    send_json(201, ['message' => 'Feedback recorded.']);
}

function faculty_list_events(): never
{
    $ctx = require_role('faculty', true, false);
    send_json(200, ['events' => faculty_fetch_events($ctx['user'])]);
}

function faculty_register_event(string $eventId): never
{
    $ctx = require_role('faculty', true, true);
    $u = $ctx['user'];
    $stmt = db()->prepare("
        SELECT id FROM institution_event_requests
        WHERE id = ? AND institution_id = ? AND response_status = 'Accepted' AND intended_audience IN ('Faculty', 'Both')
        LIMIT 1
    ");
    $stmt->execute([$eventId, $u['institution_id']]);
    if (!$stmt->fetch()) {
        throw new ApiException(404, 'Event not found or not open for faculty.');
    }
    db()->prepare("
        INSERT INTO event_registrations (id, event_request_id, user_id, user_role, status)
        VALUES (?, ?, ?, 'faculty', 'Registered')
        ON DUPLICATE KEY UPDATE status = 'Registered'
    ")->execute([uuid_v4(), $eventId, $u['id']]);

    send_json(201, ['message' => 'Registered for event.']);
}

function faculty_cancel_event(string $eventId): never
{
    $ctx = require_role('faculty', true, true);
    db()->prepare("UPDATE event_registrations SET status = 'Cancelled' WHERE event_request_id = ? AND user_id = ?")
        ->execute([$eventId, $ctx['user']['id']]);
    send_json(200, ['message' => 'Event registration cancelled.']);
}

function faculty_list_activities(): never
{
    $ctx = require_role('faculty', true, false);
    $u = $ctx['user'];
    $activities = [];

    $aStmt = db()->prepare("
        SELECT a.id, a.status, a.submitted_at, o.title, o.type, c.name AS company_name
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        WHERE a.applicant_user_id = ?
    ");
    $aStmt->execute([$u['id']]);
    foreach ($aStmt->fetchAll() as $r) {
        $activities[] = [
            'category' => 'Opportunity Application',
            'subType' => $r['type'],
            'title' => $r['title'],
            'partnerName' => $r['company_name'],
            'status' => $r['status'],
            'activityDate' => to_iso($r['submitted_at']),
            'targetView' => 'opportunities',
            'targetType' => 'application',
            'targetId' => $r['id'],
            'canGiveFeedback' => false,
        ];
    }

    $tStmt = db()->prepare("
        SELECT tr.id, tr.status, tr.registered_at, o.id AS opp_id, o.title, o.type, c.name AS company_name
        FROM training_registrations tr
        INNER JOIN opportunities o ON o.id = tr.opportunity_id
        INNER JOIN companies c ON c.id = o.company_id
        WHERE tr.user_id = ? AND tr.status != 'Cancelled'
    ");
    $tStmt->execute([$u['id']]);
    foreach ($tStmt->fetchAll() as $r) {
        $activities[] = [
            'category' => 'Training & FDP',
            'subType' => $r['type'],
            'title' => $r['title'],
            'partnerName' => $r['company_name'],
            'status' => $r['status'],
            'activityDate' => to_iso($r['registered_at']),
            'targetView' => 'training',
            'targetType' => 'training',
            'targetId' => $r['opp_id'],
            'canGiveFeedback' => true,
        ];
    }

    foreach (faculty_fetch_collaborations($u['id']) as $c) {
        $isEng = in_array($c['status'], ['Active', 'Completed'], true);
        $activities[] = [
            'category' => $isEng ? 'Research & Project' : 'Collaboration Request',
            'subType' => $c['collaborationType'],
            'title' => $c['title'],
            'partnerName' => $c['companyName'],
            'status' => $c['status'],
            'summary' => $c['description'],
            'feedback' => $c['feedback'],
            'activityDate' => $c['updatedAt'],
            'targetView' => $isEng ? 'research' : 'collaborations',
            'targetType' => 'engagement',
            'targetId' => $c['id'],
            'canGiveFeedback' => $isEng,
        ];
    }

    usort($activities, static fn(array $a, array $b): int => strcmp((string)$b['activityDate'], (string)$a['activityDate']));
    send_json(200, ['activities' => $activities]);
}
