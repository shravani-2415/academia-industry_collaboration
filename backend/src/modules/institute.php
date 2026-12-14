<?php

declare(strict_types=1);

function institute_require_verified_staff(bool $checkCsrf = true): array
{
    return require_role('institution', true, $checkCsrf);
}

function institute_format_review_post(array $row): array
{
    $decision = $row['decision'] === 'Returned for Edits' ? 'Returned' : $row['decision'];
    $effStatus = compute_opportunity_effective_status($row);
    $mand = json_arr($row['mandatory_eligibility_json'] ?? null);
    $pref = json_arr($row['preferred_eligibility_json'] ?? null);
    $skills = json_arr($row['skills_json'] ?? null);
    $depts = json_arr($row['target_departments_json'] ?? null);
    $courses = json_arr($row['target_courses_json'] ?? null);
    $years = json_arr($row['target_years_json'] ?? null);

    $cntStmt = db()->prepare('SELECT COUNT(*) FROM applications WHERE opportunity_id = ? AND institution_id = ?');
    $cntStmt->execute([$row['id'], $row['institution_id']]);
    $appCount = (int)$cntStmt->fetchColumn();

    return [
        'id' => $row['id'],
        'reviewId' => $row['review_id'],
        'companyId' => $row['company_id'],
        'companyName' => $row['company_name'],
        'company_name' => $row['company_name'],
        'recordKind' => $row['record_kind'],
        'type' => $row['type'],
        'programType' => $row['type'],
        'title' => $row['title'],
        'description' => $row['description'],
        'audience' => company_enum_to_audience_array($row['target_audience'] ?: $row['audience']),
        'deliveryMode' => $row['delivery_mode'],
        'location' => $row['location'] ?? '',
        'startDate' => $row['start_date'],
        'endDate' => $row['end_date'],
        'deadline' => $row['deadline'],
        'registrationDeadline' => $row['deadline'],
        'capacity' => $row['capacity'] !== null ? (int)$row['capacity'] : null,
        'isPaid' => (int)$row['is_paid'] === 1,
        'priceDisplay' => format_price_display($row),
        'requiredSkills' => $skills,
        'topics' => $skills,
        'requiredDocuments' => json_arr($row['required_documents_json'] ?? null),
        'eligibility' => [
            'allowedDepartments' => $mand['departments'] ?? [],
            'allowedPrograms' => $mand['programs'] ?? [],
            'allowedStudyYears' => $mand['studyYears'] ?? [],
            'minCgpa' => $mand['minCgpa'] ?? null,
            'notes' => $pref['notes'] ?? '',
        ],
        'routingScope' => [
            'campusWide' => empty($depts) && empty($courses) && empty($years),
            'departments' => $depts,
            'programs' => $courses,
            'studyYears' => $years,
            'facultyGroups' => [],
        ],
        'assignedStaffId' => $row['assigned_staff_user_id'],
        'assignedStaffName' => $row['assigned_staff_name'] ?? '',
        'institutionApprovalStatus' => $decision,
        'institution_approval_status' => $decision,
        'reviewReason' => $row['decision_reason'] ?? '',
        'effectiveStatus' => $effStatus,
        'isActive' => $effStatus === 'Active',
        'applicationsCount' => $appCount,
        'reviewedAt' => to_iso($row['reviewed_at']),
        'createdAt' => to_iso($row['created_at']),
        'statusHistory' => [],
    ];
}

function institute_fetch_posts(string $instId, string $recordKind): array
{
    $stmt = db()->prepare("
        SELECT o.*, c.name AS company_name,
               r.id AS review_id, r.institution_id, r.decision, r.decision_reason, r.target_audience,
               r.target_departments_json, r.target_courses_json, r.target_years_json,
               r.assigned_staff_user_id, r.reviewed_at,
               su.full_name AS assigned_staff_name
        FROM opportunity_reviews r
        INNER JOIN opportunities o ON o.id = r.opportunity_id
        INNER JOIN companies c ON c.id = o.company_id
        LEFT JOIN users su ON su.id = r.assigned_staff_user_id
        WHERE r.institution_id = ?
          AND o.record_kind = ?
          AND NOT (r.decision = 'Pending' AND o.status = 'Paused' AND r.decision_reason = 'Draft')
        ORDER BY o.created_at DESC
    ");
    $stmt->execute([$instId, $recordKind]);
    return array_map('institute_format_review_post', $stmt->fetchAll());
}

function institute_overview(): never
{
    $ctx = institute_require_verified_staff(false);
    $u = $ctx['user'];
    $instId = $u['institution_id'];

    $opps = institute_fetch_posts($instId, 'opportunity');
    $trns = institute_fetch_posts($instId, 'training');
    $allPosts = array_merge($opps, $trns);

    $today = gmdate('Y-m-d');
    $plus7 = gmdate('Y-m-d', time() + 7 * 86400);
    $plus14 = gmdate('Y-m-d', time() + 14 * 86400);

    $pendingPosts = array_values(array_filter($allPosts, static fn(array $p): bool => in_array($p['institutionApprovalStatus'], ['Pending', 'Returned'], true)));
    $pendingCount = count(array_filter($allPosts, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Pending'));
    $returnedCount = count(array_filter($allPosts, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Returned'));
    $approvedActive = count(array_filter($opps, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Approved' && $p['effectiveStatus'] === 'Active'));
    $closingSoonCount = count(array_filter($opps, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Approved' && $p['effectiveStatus'] === 'Active' && !empty($p['deadline']) && $p['deadline'] >= $today && $p['deadline'] <= $plus7));
    $pausedCount = count(array_filter($opps, static fn(array $p): bool => $p['effectiveStatus'] === 'Paused'));
    $expiredCount = count(array_filter($opps, static fn(array $p): bool => $p['effectiveStatus'] === 'Expired'));

    $appsStmt = db()->prepare('SELECT status, updated_at FROM applications WHERE institution_id = ?');
    $appsStmt->execute([$instId]);
    $apps = $appsStmt->fetchAll();
    $selected = 0;
    $stale = 0;
    $sevenDaysAgo = gmdate('Y-m-d H:i:s', time() - 7 * 86400);
    foreach ($apps as $a) {
        if ($a['status'] === 'Selected') $selected++;
        if (in_array($a['status'], ['Applied', 'Under Review'], true) && $a['updated_at'] < $sevenDaysAgo) $stale++;
    }

    $intStmt = db()->prepare('SELECT progress_status FROM internship_records WHERE institution_id = ?');
    $intStmt->execute([$instId]);
    $intInProg = 0;
    $intComp = 0;
    foreach ($intStmt->fetchAll() as $ir) {
        if ($ir['progress_status'] === 'Completed') $intComp++;
        elseif ($ir['progress_status'] !== 'Withdrawn') $intInProg++;
    }

    $evCountsStmt = db()->prepare('SELECT response_status, COUNT(*) AS cnt FROM institution_event_requests WHERE institution_id = ? GROUP BY response_status');
    $evCountsStmt->execute([$instId]);
    $evCounts = ['Pending' => 0, 'Accepted' => 0, 'Clarification Requested' => 0, 'Rejected' => 0];
    foreach ($evCountsStmt->fetchAll() as $ec) {
        $evCounts[$ec['response_status']] = (int)$ec['cnt'];
    }

    $memPending = db()->prepare("SELECT COUNT(*) FROM users WHERE institution_id = ? AND role IN ('student','faculty') AND verification_status IN ('Pending verification','Needs correction')");
    $memPending->execute([$instId]);

    $credPendingDocs = db()->prepare("SELECT COUNT(*) FROM student_documents sd INNER JOIN users u ON u.id = sd.student_user_id WHERE u.institution_id = ? AND sd.status = 'Verification Pending'");
    $credPendingDocs->execute([$instId]);
    $credPendingCerts = db()->prepare("SELECT COUNT(*) FROM certificates c INNER JOIN users u ON u.id = c.student_user_id WHERE u.institution_id = ? AND c.verification_status = 'Verification Pending'");
    $credPendingCerts->execute([$instId]);

    $unread = db()->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
    $unread->execute([$u['id']]);

    $evStmt = db()->prepare("
        SELECT e.*, c.name AS company_name, i.name AS institution_name,
               rep.representative_name, rep.position_title, rep.expertise, rep.experience, rep.biography
        FROM institution_event_requests e
        INNER JOIN companies c ON c.id = e.company_id
        INNER JOIN institutions i ON i.id = e.institution_id
        LEFT JOIN event_representatives rep ON rep.event_request_id = e.id
        WHERE e.institution_id = ?
        ORDER BY e.updated_at DESC, e.event_date ASC
        LIMIT 6
    ");
    $evStmt->execute([$instId]);

    $colStmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        WHERE fc.institution_id = ?
        ORDER BY fc.updated_at DESC
    ");
    $colStmt->execute([$instId]);
    $allColRows = $colStmt->fetchAll();
    $recentFacultyCollaborations = array_map('faculty_format_collaboration', array_slice($allColRows, 0, 6));
    $collabCounts = ['Pending' => 0, 'Accepted' => 0, 'Active' => 0, 'Completed' => 0, 'Clarification Requested' => 0, 'Rejected' => 0];
    foreach ($allColRows as $cr) {
        $st = $cr['status'];
        $collabCounts[$st] = ($collabCounts[$st] ?? 0) + 1;
    }

    $facAppCnt = db()->prepare("SELECT COUNT(*) FROM applications WHERE institution_id = ? AND applicant_role = 'faculty'");
    $facAppCnt->execute([$instId]);
    $facTrnCnt = db()->prepare("SELECT COUNT(*) FROM training_registrations WHERE institution_id = ? AND user_role = 'faculty' AND status != 'Cancelled'");
    $facTrnCnt->execute([$instId]);

    $pendingOpps = array_values(array_filter($opps, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Pending'));
    $pendingTrns = array_values(array_filter($trns, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Pending'));
    $returnedList = array_values(array_filter($allPosts, static fn(array $p): bool => $p['institutionApprovalStatus'] === 'Returned'));

    $appsDetailStmt = db()->prepare("
        SELECT a.id, a.opportunity_id, a.status, a.updated_at, a.submitted_at,
               o.title AS opp_title, c.name AS company_name, u.full_name AS student_name, u.email AS student_email
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        INNER JOIN users u ON u.id = a.applicant_user_id
        WHERE a.institution_id = ? AND a.applicant_role = 'student'
        ORDER BY a.updated_at DESC
    ");
    $appsDetailStmt->execute([$instId]);
    $allAppsRows = $appsDetailStmt->fetchAll();
    $staleApps = [];
    $recentPlacements = [];
    foreach ($allAppsRows as $ar) {
        if ($ar['status'] === 'Selected' && count($recentPlacements) < 5) {
            $recentPlacements[] = [
                'id' => $ar['id'],
                'opportunityId' => $ar['opportunity_id'],
                'opportunityTitle' => $ar['opp_title'],
                'companyName' => $ar['company_name'],
                'studentName' => $ar['student_name'] ?: $ar['student_email'],
                'status' => $ar['status'],
                'updatedAt' => to_iso($ar['updated_at']),
            ];
        }
        if (in_array($ar['status'], ['Applied', 'Under Review'], true) && $ar['updated_at'] < $sevenDaysAgo) {
            $days = max(0, (int)floor((time() - strtotime($ar['updated_at'] . ' UTC')) / 86400));
            $staleApps[] = [
                'id' => $ar['id'],
                'opportunityId' => $ar['opportunity_id'],
                'opportunityTitle' => $ar['opp_title'],
                'companyName' => $ar['company_name'],
                'studentName' => $ar['student_name'] ?: $ar['student_email'],
                'status' => $ar['status'],
                'submittedAt' => to_iso($ar['submitted_at']),
                'updatedAt' => to_iso($ar['updated_at']),
                'daysSinceUpdate' => $days,
            ];
        }
    }

    $recentIntStmt = db()->prepare("
        SELECT ir.id, ir.title, ir.progress_status, c.name AS company_name, u.full_name AS student_name
        FROM internship_records ir
        INNER JOIN companies c ON c.id = ir.company_id
        INNER JOIN users u ON u.id = ir.student_user_id
        WHERE ir.institution_id = ?
        ORDER BY ir.updated_at DESC
        LIMIT 4
    ");
    $recentIntStmt->execute([$instId]);
    $recentInternships = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'title' => $r['title'],
        'companyName' => $r['company_name'],
        'studentName' => $r['student_name'],
        'progressStatus' => $r['progress_status'],
    ], $recentIntStmt->fetchAll());

    $formattedEvents = array_map('company_format_event_request', $evStmt->fetchAll());

    $upcomingDeadlines = [];
    foreach ($opps as $o) {
        if ($o['institutionApprovalStatus'] === 'Approved' && $o['effectiveStatus'] === 'Active' && !empty($o['deadline']) && $o['deadline'] >= $today && $o['deadline'] <= $plus14) {
            $upcomingDeadlines[] = [
                'title' => $o['title'],
                'kind' => 'Opportunity Deadline',
                'subtitle' => $o['companyName'],
                'date' => $o['deadline'],
                'targetView' => 'opportunities',
            ];
        }
    }
    foreach ($trns as $t) {
        if ($t['institutionApprovalStatus'] === 'Approved' && $t['effectiveStatus'] === 'Active' && !empty($t['deadline']) && $t['deadline'] >= $today && $t['deadline'] <= $plus14) {
            $upcomingDeadlines[] = [
                'title' => $t['title'],
                'kind' => 'Training Cutoff',
                'subtitle' => $t['companyName'],
                'date' => $t['deadline'],
                'targetView' => 'opportunities',
            ];
        }
    }
    foreach ($formattedEvents as $ev) {
        $evDate = $ev['eventDate'] ?? '';
        $evStatus = $ev['requestStatus'] ?? '';
        if ($evDate !== '' && $evDate >= $today && $evDate <= $plus14 && in_array($evStatus, ['Pending', 'Accepted'], true)) {
            $upcomingDeadlines[] = [
                'title' => $ev['title'],
                'kind' => "Event ({$evStatus})",
                'subtitle' => $ev['companyName'] ?? '',
                'date' => $evDate,
                'targetView' => 'events',
            ];
        }
    }
    usort($upcomingDeadlines, static fn(array $a, array $b): int => strcmp($a['date'], $b['date']));

    send_json(200, [
        'unreadNotificationsCount' => (int)$unread->fetchColumn(),
        'periodLabel' => 'All recorded time (deadlines shown for next 14 days)',
        'counts' => [
            'pendingReviewPosts' => $pendingCount,
            'returnedPosts' => $returnedCount,
            'approvedActiveOpportunities' => $approvedActive,
            'closingSoonOpportunities' => $closingSoonCount,
            'pausedOpportunities' => $pausedCount,
            'expiredOpportunities' => $expiredCount,
            'applicationsTotal' => count($apps),
            'selectedPlacements' => $selected,
            'applicationsNeedingFollowUp' => $stale,
            'internshipsInProgress' => $intInProg,
            'internshipsCompleted' => $intComp,
            'eventRequestsTotal' => array_sum($evCounts),
            'eventRequestsPending' => $evCounts['Pending'],
            'eventRequestsAccepted' => $evCounts['Accepted'],
            'eventRequestsClarification' => $evCounts['Clarification Requested'],
            'eventRequestsRejected' => $evCounts['Rejected'],
            'facultyCollaborationsTotal' => count($allColRows),
            'facultyCollaborationsPending' => $collabCounts['Pending'],
            'facultyCollaborationsActive' => ($collabCounts['Accepted'] ?? 0) + ($collabCounts['Active'] ?? 0),
            'facultyCollaborationsCompleted' => $collabCounts['Completed'],
            'facultyApplicationsCount' => (int)$facAppCnt->fetchColumn(),
            'facultyTrainingsCount' => (int)$facTrnCnt->fetchColumn(),
            'pendingMemberVerifications' => (int)$memPending->fetchColumn(),
            'pendingCredentialReviews' => (int)$credPendingDocs->fetchColumn() + (int)$credPendingCerts->fetchColumn(),
        ],
        'pendingPosts' => array_slice($pendingPosts, 0, 6),
        'pendingOpportunities' => array_slice($pendingOpps, 0, 6),
        'pendingTrainings' => array_slice($pendingTrns, 0, 6),
        'returnedPosts' => array_slice($returnedList, 0, 6),
        'staleApplications' => array_slice($staleApps, 0, 6),
        'recentPlacements' => $recentPlacements,
        'recentInternships' => $recentInternships,
        'upcomingEvents' => $formattedEvents,
        'eventRequestsAttention' => $formattedEvents,
        'recentFacultyCollaborations' => $recentFacultyCollaborations,
        'upcomingDeadlines' => array_slice($upcomingDeadlines, 0, 6),
    ]);
}

function institute_profile_payload(array $u, ?string $message = null): array
{
    $instStmt = db()->prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1');
    $instStmt->execute([$u['institution_id']]);
    $inst = $instStmt->fetch();
    if (!$inst) throw new ApiException(404, 'Institution not found.');

    $vhStmt = db()->prepare("
        SELECT outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole, created_at AS decidedAt
        FROM verification_history
        WHERE target_type = 'institute' AND target_id = ?
        ORDER BY created_at DESC
        LIMIT 10
    ");
    $vhStmt->execute([$inst['id']]);
    $history = array_map(static function (array $h): array {
        $h['decidedAt'] = to_iso($h['decidedAt']);
        return $h;
    }, $vhStmt->fetchAll());

    $payload = [
        'institute' => [
            'id' => $inst['id'],
            'name' => $inst['name'],
            'officialEmail' => $inst['official_email'],
            'officeContact' => $inst['office_contact'] ?? '',
            'city' => $inst['city'] ?? '',
            'website' => $inst['website'] ?? '',
            'verificationStatus' => $inst['verification_status'],
            'isActive' => (int)$inst['is_active'] === 1,
        ],
        'staff' => [
            'fullName' => $u['full_name'] ?? '',
            'phone' => $u['phone'] ?? '',
            'email' => $u['email'],
        ],
        'verificationHistory' => $history,
        'integrationStatus' => [
            'connected' => false,
            'note' => 'Manual review queue active: affiliated students and faculty are verified directly by your authorized institution staff.',
        ],
    ];
    if ($message !== null) {
        $payload['message'] = $message;
    }
    return $payload;
}

function institute_get_profile(): never
{
    $ctx = require_role('institution', false, false);
    send_json(200, institute_profile_payload($ctx['user']));
}

function institute_update_profile(): never
{
    $ctx = require_role('institution', false, true);
    $u = $ctx['user'];
    $body = request_json();

    $instStmt = db()->prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1');
    $instStmt->execute([$u['institution_id']]);
    $inst = $instStmt->fetch();
    if (!$inst) {
        throw new ApiException(404, 'Institution record not found.');
    }

    $isVerified = ($inst['verification_status'] ?? '') === 'Verified';
    $protectedAlways = ['verificationStatus', 'verification_status', 'isActive', 'is_active', 'institutionId', 'institution_id', 'role', 'permissions', 'officialEmail', 'official_email'];
    if ($isVerified) {
        $protectedAlways[] = 'institutionName';
        $protectedAlways[] = 'name';
    }
    foreach ($protectedAlways as $protected) {
        if (array_key_exists($protected, $body)) {
            throw new ApiException(403, 'Verification status, institution identity, official email, and permissions cannot be modified here.');
        }
    }

    $errors = [];
    $instNameVal = (string)$inst['name'];
    if (!$isVerified && array_key_exists('institutionName', $body)) {
        $inameCheck = validate_org_name($body['institutionName'] ?? '', 'Institution name');
        if (!$inameCheck['valid']) $errors['institutionName'] = $inameCheck['error'];
        else $instNameVal = $inameCheck['value'];
    }

    $staffName = validate_person_name($body['fullName'] ?? ($u['full_name'] ?? ''), "Staff / coordinator name");
    $phone = validate_phone_field($body['phone'] ?? ($u['phone'] ?? ''), 'Contact phone', true);
    $officeContact = validate_text_len($body['officeContact'] ?? '', 'Office desk / contact details', 2, 180, false, false);
    $city = validate_text_len($body['city'] ?? '', 'City / campus location', 2, 160, false, true);
    $web = validate_safe_url($body['website'] ?? '', 'Institution website', false);

    if (!$staffName['valid']) $errors['fullName'] = $staffName['error'];
    if (!$phone['valid']) $errors['phone'] = $phone['error'];
    if (!$officeContact['valid']) $errors['officeContact'] = $officeContact['error'];
    if (!$city['valid']) $errors['city'] = $city['error'];
    if (!$web['valid']) $errors['website'] = $web['error'];
    if (!empty($errors)) throw new ApiException(400, 'Fix highlighted profile fields.', $errors);

    if (!$isVerified && strcasecmp($instNameVal, (string)$inst['name']) !== 0) {
        $dupInst = db()->prepare('SELECT id FROM institutions WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1');
        $dupInst->execute([$instNameVal, $inst['id']]);
        if ($dupInst->fetch()) {
            throw new ApiException(409, 'An institution with this name is already registered.', [
                'institutionName' => 'An institution with this name is already registered.',
            ]);
        }
    }

    $shouldResubmit = !empty($body['resubmitForApproval']) && in_array($inst['verification_status'], ['Rejected', 'Needs correction'], true);
    $nextStatus = $shouldResubmit ? 'Pending verification' : $inst['verification_status'];

    db_transaction(function (PDO $pdo) use ($u, $inst, $instNameVal, $staffName, $phone, $officeContact, $city, $web, $shouldResubmit, $nextStatus): void {
        if ($shouldResubmit) {
            $pdo->prepare("UPDATE users SET full_name = ?, phone = ?, verification_status = 'Pending verification' WHERE id = ? AND institution_id = ?")
                ->execute([$staffName['value'], $phone['value'], $u['id'], $u['institution_id']]);
            $pdo->prepare("UPDATE users SET verification_status = 'Pending verification' WHERE role = 'institution' AND institution_id = ? AND id != ?")
                ->execute([$u['institution_id'], $u['id']]);
        } else {
            $pdo->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ? AND institution_id = ?')
                ->execute([$staffName['value'], $phone['value'], $u['id'], $u['institution_id']]);
        }

        $pdo->prepare('UPDATE institutions SET name = ?, office_contact = ?, city = ?, website = ?, verification_status = ? WHERE id = ?')
            ->execute([
                $instNameVal,
                $officeContact['value'] !== '' ? $officeContact['value'] : null,
                $city['value'] !== '' ? $city['value'] : null,
                $web['value'] !== '' ? $web['value'] : null,
                $nextStatus,
                $u['institution_id'],
            ]);

        if ($shouldResubmit) {
            record_verification([
                'targetType' => 'institute',
                'targetId' => $inst['id'],
                'targetUserId' => $u['id'],
                'targetName' => $instNameVal,
                'institutionId' => $inst['id'],
                'outcome' => 'Pending verification',
                'reason' => 'Institution updated profile details and resent for Platform Admin approval.',
                'decidedByUserId' => $u['id'],
                'decidedByName' => $staffName['value'],
                'decidedByRole' => 'institution',
            ]);
        }

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'institution',
            'actorName' => $staffName['value'],
            'action' => $shouldResubmit ? 'institute.resubmitted' : 'institute.profile_updated',
            'targetType' => 'institute',
            'targetId' => $u['institution_id'],
            'targetLabel' => $instNameVal,
            'institutionId' => $u['institution_id'],
            'reason' => $shouldResubmit ? 'Resent rejected/needs-correction institution profile for Platform Admin approval' : 'Updated permitted institutional profile fields',
            'result' => 'success',
        ]);
    });

    if ($shouldResubmit) {
        notify_role_users('admin', [
            'type' => 'verification',
            'title' => 'Institution profile resubmitted for approval',
            'message' => "{$instNameVal} updated their profile and requested Platform Admin verification.",
            'targetModule' => 'admin',
            'targetView' => 'institutions',
            'targetId' => $inst['id'],
        ]);
    }

    $freshUser = load_full_user_by_id($u['id']) ?: $u;
    send_json(
        200,
        institute_profile_payload(
            $freshUser,
            $shouldResubmit
                ? 'Institution profile updated and resent to Platform Admin for approval.'
                : 'Institution profile updated.'
        )
    );
}

function institute_verification_queue(): never
{
    $ctx = institute_require_verified_staff(false);
    $u = $ctx['user'];
    $instId = $u['institution_id'];

    $stmt = db()->prepare("
        SELECT u.*, sp.department AS s_dept, sp.program, sp.study_year, sp.enrollment_number,
               fp.department AS f_dept, fp.designation
        FROM users u
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
        WHERE u.institution_id = ?
          AND u.role IN ('student', 'faculty')
          AND u.verification_status IN ('Pending verification', 'Needs correction')
        ORDER BY u.created_at ASC
    ");
    $stmt->execute([$instId]);

    $queue = array_map(static function (array $r) use ($u): array {
        $isStu = $r['role'] === 'student';
        return [
            'id' => $r['id'],
            'role' => $r['role'],
            'fullName' => $r['full_name'],
            'email' => $r['email'],
            'phone' => $r['phone'],
            'institutionId' => $r['institution_id'],
            'institutionName' => $u['institution_name'],
            'department' => $isStu ? ($r['s_dept'] ?? '') : ($r['f_dept'] ?? ''),
            'program' => $r['program'] ?? null,
            'studyYear' => $r['study_year'] ?? null,
            'enrollmentNumber' => $r['enrollment_number'] ?? null,
            'designation' => $r['designation'] ?? null,
            'verificationStatus' => $r['verification_status'],
            'createdAt' => to_iso($r['created_at']),
            'match' => [
                'integrationConnected' => false,
                'matchStatus' => 'Manual review required',
                'canBulkVerify' => false,
                'reason' => 'Verify student or faculty affiliation against institutional records.',
            ],
        ];
    }, $stmt->fetchAll());

    $vhStmt = db()->prepare("
        SELECT id, target_type AS targetType, target_id AS targetId, target_name AS targetName,
               outcome, reason, decided_by_name AS decidedByName, created_at AS decidedAt
        FROM verification_history
        WHERE institution_id = ? AND target_type IN ('student', 'faculty')
        ORDER BY created_at DESC
        LIMIT 25
    ");
    $vhStmt->execute([$instId]);
    $history = array_map(static function (array $h): array {
        $h['decidedAt'] = to_iso($h['decidedAt']);
        return $h;
    }, $vhStmt->fetchAll());

    send_json(200, [
        'institute' => ['id' => $instId, 'name' => $u['institution_name']],
        'integration' => [
            'connected' => false,
            'message' => 'All affiliated student and faculty registrations enter your institution manual review queue.',
        ],
        'queue' => $queue,
        'history' => $history,
    ]);
}

function institute_verify_member(): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $targetId = normalize_text($body['userId'] ?? '');
    $outcome = normalize_text($body['outcome'] ?? '');
    $reason = normalize_text($body['reason'] ?? '');

    if ($targetId === '' || !in_array($outcome, ['Verified', 'Needs correction', 'Rejected'], true)) {
        throw new ApiException(400, 'Provide a valid target account and decision.');
    }
    if ($outcome !== 'Verified' && mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a clear correction or rejection reason (min 5 characters).');
    }

    $stmt = db()->prepare("SELECT * FROM users WHERE id = ? AND role IN ('student', 'faculty') LIMIT 1");
    $stmt->execute([$targetId]);
    $target = $stmt->fetch();
    if (!$target) throw new ApiException(404, 'Student or faculty account not found.');
    if ($target['institution_id'] !== $u['institution_id']) {
        throw new ApiException(403, 'You can only verify students and faculty affiliated with your own institution.');
    }

    $finalReason = $reason ?: "Verified by {$u['institution_name']} staff";
    db_transaction(function (PDO $pdo) use ($target, $outcome, $u, $finalReason): void {
        $pdo->prepare('UPDATE users SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
            ->execute([$outcome, $u['id'], $target['id']]);

        record_verification([
            'targetType' => $target['role'],
            'targetId' => $target['id'],
            'targetUserId' => $target['id'],
            'targetName' => $target['full_name'] ?: $target['email'],
            'institutionId' => $u['institution_id'],
            'outcome' => $outcome,
            'reason' => $finalReason,
            'decidedByUserId' => $u['id'],
            'decidedByName' => ($u['institution_name'] ?? 'Institution') . " ({$u['email']})",
            'decidedByRole' => 'institution',
        ]);

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'institution',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'member.verified',
            'targetType' => $target['role'],
            'targetId' => $target['id'],
            'targetLabel' => $target['email'],
            'institutionId' => $u['institution_id'],
            'reason' => $finalReason,
            'metadata' => ['outcome' => $outcome],
        ]);
    });

    create_notification($target['id'], [
        'type' => 'verification',
        'title' => "Affiliation status: {$outcome}",
        'message' => $finalReason,
        'targetModule' => $target['role'],
        'targetView' => 'profile',
        'targetId' => $target['id'],
    ]);

    send_json(200, ['ok' => true, 'outcome' => $outcome, 'userId' => $target['id']]);
}

function institute_bulk_verify(): never
{
    institute_require_verified_staff(true);
    throw new ApiException(400, 'Bulk verification requires a connected institutional roster integration. Verify records individually.');
}

function institute_list_posts(): never
{
    $ctx = institute_require_verified_staff(false);
    $instId = $ctx['user']['institution_id'];

    $staffStmt = db()->prepare("SELECT id, full_name AS fullName, email FROM users WHERE institution_id = ? AND role = 'institution' AND is_active = 1");
    $staffStmt->execute([$instId]);

    $cmpStmt = db()->query("SELECT id, name FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC");

    $deptPool = portal_catalog()['departments'];
    $sDepts = db()->prepare("SELECT DISTINCT department FROM student_profiles WHERE institution_id = ? AND department IS NOT NULL AND department != ''");
    $sDepts->execute([$instId]);
    foreach ($sDepts->fetchAll() as $dRow) {
        $deptPool[] = $dRow['department'];
    }
    $fDepts = db()->prepare("SELECT DISTINCT department FROM faculty_profiles WHERE institution_id = ? AND department IS NOT NULL AND department != ''");
    $fDepts->execute([$instId]);
    foreach ($fDepts->fetchAll() as $dRow) {
        $deptPool[] = $dRow['department'];
    }
    $uniqueDepts = array_values(array_unique($deptPool));
    sort($uniqueDepts, SORT_NATURAL | SORT_FLAG_CASE);

    send_json(200, [
        'opportunities' => institute_fetch_posts($instId, 'opportunity'),
        'trainings' => institute_fetch_posts($instId, 'training'),
        'staffMembers' => $staffStmt->fetchAll(),
        'verifiedCompanies' => $cmpStmt->fetchAll(),
        'departments' => $uniqueDepts,
    ]);
}

function institute_assign_post(string $oppId): never
{
    $ctx = institute_require_verified_staff(true);
    $body = request_json();
    $staffId = normalize_text($body['staffUserId'] ?? '');
    if ($staffId !== '') {
        $chk = db()->prepare("SELECT id FROM users WHERE id = ? AND institution_id = ? AND role = 'institution' LIMIT 1");
        $chk->execute([$staffId, $ctx['user']['institution_id']]);
        if (!$chk->fetch()) throw new ApiException(404, 'Staff member not found in your institution.');
    }
    db()->prepare('UPDATE opportunity_reviews SET assigned_staff_user_id = ? WHERE opportunity_id = ? AND institution_id = ?')
        ->execute([$staffId ?: null, $oppId, $ctx['user']['institution_id']]);
    send_json(200, ['message' => 'Reviewer assigned.']);
}

function institute_review_post(string $oppId): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $rawDec = normalize_text($body['decision'] ?? '');
    $decision = match ($rawDec) {
        'Approved' => 'Approved',
        'Returned', 'Returned for Edits' => 'Returned for Edits',
        'Rejected' => 'Rejected',
        default => '',
    };
    if ($decision === '') {
        throw new ApiException(400, 'Choose Approved, Returned for Edits, or Rejected.');
    }
    $reason = normalize_text($body['reason'] ?? '');
    if ($decision !== 'Approved' && mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a clear reason (min 5 characters) when returning or rejecting.');
    }

    $stmt = db()->prepare('
        SELECT r.id AS review_id, o.title, o.company_id, o.audience
        FROM opportunity_reviews r
        INNER JOIN opportunities o ON o.id = r.opportunity_id
        WHERE r.opportunity_id = ? AND r.institution_id = ?
        LIMIT 1
    ');
    $stmt->execute([$oppId, $u['institution_id']]);
    $rev = $stmt->fetch();
    if (!$rev) throw new ApiException(404, 'Company submission not found for your institution.');

    $targetAud = isset($body['audience']) ? company_audience_to_enum($body['audience']) : $rev['audience'];
    $scope = is_array($body['routingScope'] ?? null) ? $body['routingScope'] : [];
    $campusWide = !empty($scope['campusWide']);
    $depts = $campusWide ? [] : (is_array($scope['departments'] ?? null) ? $scope['departments'] : []);
    $progs = $campusWide ? [] : (is_array($scope['programs'] ?? null) ? $scope['programs'] : []);
    $years = $campusWide ? [] : (is_array($scope['studyYears'] ?? null) ? $scope['studyYears'] : []);

    db()->prepare("
        UPDATE opportunity_reviews
        SET decision = ?, decision_reason = ?, target_audience = ?,
            target_departments_json = ?, target_courses_json = ?, target_years_json = ?,
            reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP()
        WHERE id = ?
    ")->execute([
        $decision,
        $reason ?: ($decision === 'Approved' ? 'Approved and routed by institution.' : null),
        $targetAud,
        json_encode_safe($depts),
        json_encode_safe($progs),
        json_encode_safe($years),
        $u['id'],
        $rev['review_id'],
    ]);

    record_audit_log([
        'actorUserId' => $u['id'],
        'actorRole' => 'institution',
        'actorName' => $u['full_name'] ?: $u['email'],
        'action' => 'opportunity.reviewed',
        'targetType' => 'opportunity',
        'targetId' => $oppId,
        'targetLabel' => $rev['title'],
        'institutionId' => $u['institution_id'],
        'companyId' => $rev['company_id'],
        'reason' => $reason ?: $decision,
        'metadata' => ['decision' => $decision, 'targetAudience' => $targetAud],
    ]);

    notify_role_users('company', [
        'type' => 'opportunity_review',
        'title' => "Submission {$decision}: {$rev['title']}",
        'message' => ($u['institution_name'] ?? 'Institution') . " marked \"{$rev['title']}\" as {$decision}." . ($reason ? " Note: {$reason}" : ''),
        'targetModule' => 'company',
        'targetView' => 'opportunities',
        'targetId' => $oppId,
    ], null, $rev['company_id']);

    send_json(200, ['message' => "Submission updated to {$decision}."]);
}

function institute_lifecycle_post(string $oppId): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $action = strtolower(normalize_text($body['action'] ?? ''));
    $reason = normalize_text($body['reason'] ?? '');

    if (!in_array($action, ['pause', 'resume', 'withdraw'], true)) {
        throw new ApiException(400, 'Invalid lifecycle action.');
    }
    if (in_array($action, ['pause', 'withdraw'], true) && mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a recorded reason (min 5 characters).');
    }

    $chk = db()->prepare('SELECT id FROM opportunity_reviews WHERE opportunity_id = ? AND institution_id = ? LIMIT 1');
    $chk->execute([$oppId, $u['institution_id']]);
    if (!$chk->fetch()) throw new ApiException(404, 'Post not found for your institution.');

    $newStatus = match ($action) {
        'pause' => 'Paused',
        'resume' => 'Active',
        'withdraw' => 'Withdrawn',
    };
    db()->prepare('UPDATE opportunities SET status = ? WHERE id = ?')->execute([$newStatus, $oppId]);
    if ($action === 'withdraw') {
        db()->prepare("UPDATE opportunity_reviews SET decision = 'Rejected', decision_reason = ? WHERE opportunity_id = ? AND institution_id = ?")
            ->execute([$reason, $oppId, $u['institution_id']]);
    }
    send_json(200, ['message' => "Post status updated to {$newStatus}."]);
}

function institute_list_applications(): never
{
    $ctx = institute_require_verified_staff(false);
    $stmt = db()->prepare("
        SELECT a.*, o.title AS opp_title, o.type AS opp_type, c.name AS company_name,
               u.full_name AS student_name, u.email AS student_email,
               sp.department, sp.program, sp.study_year, sp.enrollment_number
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        INNER JOIN users u ON u.id = a.applicant_user_id
        LEFT JOIN student_profiles sp ON sp.user_id = a.applicant_user_id
        WHERE a.institution_id = ? AND a.applicant_role = 'student'
        ORDER BY a.updated_at DESC
    ");
    $stmt->execute([$ctx['user']['institution_id']]);

    $histStmt = db()->prepare('
        SELECT h.status, h.note, h.created_at, u.full_name AS actor_name, u.role AS actor_role
        FROM application_status_history h
        LEFT JOIN users u ON u.id = h.updated_by_user_id
        WHERE h.application_id = ?
        ORDER BY h.created_at ASC
    ');
    $intStmt = db()->prepare('SELECT id, progress_status, start_date, end_date FROM internship_records WHERE application_id = ? LIMIT 1');

    $apps = [];
    $byStatus = [];
    $staleCount = 0;
    $sevenDaysAgo = gmdate('Y-m-d H:i:s', time() - 7 * 86400);

    foreach ($stmt->fetchAll() as $r) {
        $st = $r['status'];
        $byStatus[$st] = ($byStatus[$st] ?? 0) + 1;
        $isStale = in_array($st, ['Applied', 'Under Review'], true) && $r['updated_at'] < $sevenDaysAgo;
        if ($isStale) {
            $staleCount++;
        }
        $daysSinceUpdate = max(0, (int)floor((time() - strtotime($r['updated_at'] . ' UTC')) / 86400));

        $histStmt->execute([$r['id']]);
        $history = array_map(static fn(array $h): array => [
            'status' => $h['status'],
            'note' => $h['note'] ?? '',
            'actorName' => $h['actor_name'] ?? 'System',
            'actorRole' => $h['actor_role'] ?? '',
            'createdAt' => to_iso($h['created_at']),
        ], $histStmt->fetchAll());

        $intStmt->execute([$r['id']]);
        $ir = $intStmt->fetch();
        $linkedInt = $ir ? [
            'id' => $ir['id'],
            'progressStatus' => $ir['progress_status'],
            'startDate' => $ir['start_date'],
            'endDate' => $ir['end_date'],
        ] : null;

        $recNotes = json_arr($r['recruiter_notes'] ?? null);
        $followUpLogs = [];
        if (!empty($r['follow_up_requested_at'])) {
            $followUpLogs[] = [
                'actorName' => 'Institution Staff',
                'note' => $r['follow_up_note'] ?? 'Follow-up requested.',
                'createdAt' => to_iso($r['follow_up_requested_at']),
            ];
        }

        $apps[] = [
            'id' => $r['id'],
            'opportunityId' => $r['opportunity_id'],
            'opportunityTitle' => $r['opp_title'],
            'opportunityType' => $r['opp_type'],
            'companyId' => $r['company_id'],
            'companyName' => $r['company_name'],
            'studentName' => $r['student_name'] ?: $r['student_email'],
            'studentEmail' => $r['student_email'],
            'department' => $r['department'] ?? '',
            'program' => $r['program'] ?? '',
            'studyYear' => $r['study_year'] ?? '',
            'enrollmentNumber' => $r['enrollment_number'] ?? '',
            'status' => $st,
            'interviewStage' => $recNotes['interviewStage'] ?? '',
            'interviewDate' => $recNotes['interviewDate'] ?? '',
            'interviewNotes' => $recNotes['interviewNotes'] ?? '',
            'isStale' => $isStale,
            'daysSinceUpdate' => $daysSinceUpdate,
            'linkedInternship' => $linkedInt,
            'statusHistory' => $history,
            'followUpLogs' => $followUpLogs,
            'followUpRequestedAt' => to_iso($r['follow_up_requested_at']),
            'submittedAt' => to_iso($r['submitted_at']),
            'updatedAt' => to_iso($r['updated_at']),
        ];
    }

    send_json(200, [
        'applications' => $apps,
        'summary' => [
            'total' => count($apps),
            'byStatus' => $byStatus,
            'staleCount' => $staleCount,
        ],
    ]);
}

function institute_follow_up_application(string $appId): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $note = normalize_text($body['note'] ?? 'Institution staff requested a status update on this application.');

    $stmt = db()->prepare('SELECT a.id, a.company_id, o.title FROM applications a INNER JOIN opportunities o ON o.id = a.opportunity_id WHERE a.id = ? AND a.institution_id = ? LIMIT 1');
    $stmt->execute([$appId, $u['institution_id']]);
    $app = $stmt->fetch();
    if (!$app) throw new ApiException(404, 'Application not found.');

    db()->prepare('UPDATE applications SET follow_up_requested_at = UTC_TIMESTAMP(), follow_up_note = ? WHERE id = ?')
        ->execute([$note, $appId]);

    notify_role_users('company', [
        'type' => 'follow_up',
        'title' => "Institution follow-up: {$app['title']}",
        'message' => ($u['institution_name'] ?? 'Institution') . " requested an update: {$note}",
        'targetModule' => 'company',
        'targetView' => 'applications',
        'targetId' => $appId,
    ], null, $app['company_id']);

    send_json(200, ['message' => 'Follow-up reminder sent to company recruiter.']);
}

function institute_list_internships(): never
{
    $ctx = institute_require_verified_staff(false);
    $stmt = db()->prepare("
        SELECT ir.*, c.name AS company_name, u.full_name AS student_name, sp.department, sp.program, sp.enrollment_number, a.status AS app_status
        FROM internship_records ir
        INNER JOIN companies c ON c.id = ir.company_id
        INNER JOIN users u ON u.id = ir.student_user_id
        LEFT JOIN student_profiles sp ON sp.user_id = ir.student_user_id
        LEFT JOIN applications a ON a.id = ir.application_id
        WHERE ir.institution_id = ?
        ORDER BY ir.updated_at DESC
    ");
    $stmt->execute([$ctx['user']['institution_id']]);
    $list = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'title' => $r['title'],
        'companyName' => $r['company_name'],
        'studentName' => $r['student_name'],
        'enrollmentNumber' => $r['enrollment_number'] ?? '',
        'department' => $r['department'] ?? '',
        'program' => $r['program'] ?? '',
        'deliveryMode' => $r['delivery_mode'] ?? '',
        'location' => $r['location'] ?? '',
        'applicationStatus' => $r['app_status'] ?? 'Selected',
        'startDate' => $r['start_date'],
        'endDate' => $r['end_date'],
        'completedAt' => to_iso($r['completed_at']),
        'mentorName' => $r['mentor_name'] ?? '',
        'mentorTitle' => $r['mentor_title'] ?? '',
        'progressStatus' => $r['progress_status'],
        'mentorFeedback' => json_arr($r['mentor_feedback_json'] ?? null),
        'feedback' => json_arr($r['mentor_feedback_json'] ?? null),
        'completionSummary' => $r['completion_summary'] ?? '',
    ], $stmt->fetchAll());
    send_json(200, ['internships' => $list]);
}

function institute_student_credentials(): never
{
    $ctx = institute_require_verified_staff(false);
    $instId = $ctx['user']['institution_id'];

    $docStmt = db()->prepare("
        SELECT sd.*, u.full_name AS student_name, sp.enrollment_number
        FROM student_documents sd
        INNER JOIN users u ON u.id = sd.student_user_id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        WHERE u.institution_id = ? AND sd.status != 'Uploaded'
        ORDER BY sd.updated_at DESC
    ");
    $docStmt->execute([$instId]);

    $skillStmt = db()->prepare("
        SELECT s.id, s.skill_name, c.title AS certificate_title, c.issuer, c.issue_date, c.verification_status,
               c.action_reason, u.full_name AS student_name, sp.enrollment_number
        FROM student_skills s
        INNER JOIN certificates c ON c.id = s.certificate_id
        INNER JOIN users u ON u.id = s.student_user_id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        WHERE u.institution_id = ?
        ORDER BY c.updated_at DESC
    ");
    $skillStmt->execute([$instId]);

    send_json(200, [
        'documents' => $docStmt->fetchAll(),
        'skills' => $skillStmt->fetchAll(),
    ]);
}

function institute_download_credential_file(string $kind, string $id): never
{
    $ctx = institute_require_verified_staff(false);
    $instId = $ctx['user']['institution_id'];

    if ($kind === 'document') {
        $stmt = db()->prepare('SELECT sd.storage_path, sd.file_name, sd.mime_type FROM student_documents sd INNER JOIN users u ON u.id = sd.student_user_id WHERE sd.id = ? AND u.institution_id = ? LIMIT 1');
    } else {
        $stmt = db()->prepare('SELECT c.storage_path, c.file_name, c.mime_type FROM student_skills s INNER JOIN certificates c ON c.id = s.certificate_id INNER JOIN users u ON u.id = s.student_user_id WHERE s.id = ? AND u.institution_id = ? LIMIT 1');
    }
    $stmt->execute([$id, $instId]);
    $row = $stmt->fetch();
    if (!$row) throw new ApiException(404, 'Credential file not found.');
    send_stored_file($row['storage_path'], $row['file_name'], $row['mime_type'], false);
}

function institute_review_credential(): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $kind = normalize_text($body['kind'] ?? '');
    $id = normalize_text($body['id'] ?? '');
    $outcome = normalize_text($body['outcome'] ?? '');
    $reason = normalize_text($body['reason'] ?? '');

    if (!in_array($kind, ['document', 'skill'], true) || $id === '' || !in_array($outcome, ['Verified', 'Action Required'], true)) {
        throw new ApiException(400, 'Provide a valid credential, kind, and outcome.');
    }
    if ($outcome === 'Action Required' && mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide an action-required note (min 5 characters).');
    }

    if ($kind === 'document') {
        $stmt = db()->prepare('SELECT sd.id, sd.student_user_id, sd.title FROM student_documents sd INNER JOIN users u ON u.id = sd.student_user_id WHERE sd.id = ? AND u.institution_id = ? LIMIT 1');
        $stmt->execute([$id, $u['institution_id']]);
        $row = $stmt->fetch();
        if (!$row) throw new ApiException(404, 'Student document not found.');
        db()->prepare('UPDATE student_documents SET status = ?, action_reason = ?, reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?')
            ->execute([$outcome, $outcome === 'Action Required' ? $reason : null, $u['id'], $id]);
        $studentId = $row['student_user_id'];
        $label = $row['title'];
    } else {
        $stmt = db()->prepare('SELECT s.id, s.student_user_id, s.skill_name, c.id AS cert_id FROM student_skills s INNER JOIN certificates c ON c.id = s.certificate_id INNER JOIN users u ON u.id = s.student_user_id WHERE s.id = ? AND u.institution_id = ? LIMIT 1');
        $stmt->execute([$id, $u['institution_id']]);
        $row = $stmt->fetch();
        if (!$row) throw new ApiException(404, 'Skill certificate not found.');
        db()->prepare('UPDATE certificates SET verification_status = ?, action_reason = ?, reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?')
            ->execute([$outcome, $outcome === 'Action Required' ? $reason : null, $u['id'], $row['cert_id']]);
        $studentId = $row['student_user_id'];
        $label = $row['skill_name'] . ' certificate';
    }

    create_notification($studentId, [
        'type' => 'credential_review',
        'title' => "{$label}: {$outcome}",
        'message' => $reason ?: "Reviewed by {$u['institution_name']}.",
        'targetModule' => 'student',
        'targetView' => $kind === 'skill' ? 'skills' : 'profile',
        'targetId' => $id,
    ]);

    send_json(200, ['message' => "{$label} marked {$outcome}."]);
}

function institute_faculty_activities(): never
{
    $ctx = institute_require_verified_staff(false);
    $instId = $ctx['user']['institution_id'];

    $aStmt = db()->prepare("
        SELECT a.id, a.status, a.submitted_at, o.title AS opportunity_title, o.type, c.name AS company_name,
               u.full_name AS faculty_name, fp.department
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        INNER JOIN users u ON u.id = a.applicant_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
        WHERE a.institution_id = ? AND a.applicant_role = 'faculty'
        ORDER BY a.submitted_at DESC
    ");
    $aStmt->execute([$instId]);

    $tStmt = db()->prepare("
        SELECT tr.id, tr.status, tr.registered_at, o.title AS training_title, c.name AS company_name,
               u.full_name AS faculty_name, fp.department
        FROM training_registrations tr
        INNER JOIN opportunities o ON o.id = tr.opportunity_id
        INNER JOIN companies c ON c.id = o.company_id
        INNER JOIN users u ON u.id = tr.user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
        WHERE tr.institution_id = ? AND tr.user_role = 'faculty' AND tr.status != 'Cancelled'
        ORDER BY tr.registered_at DESC
    ");
    $tStmt->execute([$instId]);

    $cStmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        WHERE fc.institution_id = ?
        ORDER BY fc.updated_at DESC
    ");
    $cStmt->execute([$instId]);
    $allCols = $cStmt->fetchAll();

    $collabs = array_map('faculty_format_collaboration', $allCols);
    $engs = array_map('faculty_format_engagement', array_values(array_filter($allCols, static fn(array $r): bool => in_array($r['status'], ['Active', 'Completed'], true))));

    send_json(200, [
        'facultyApplications' => $aStmt->fetchAll(),
        'facultyTrainings' => $tStmt->fetchAll(),
        'facultyCollaborations' => $collabs,
        'facultyEngagements' => $engs,
    ]);
}

function institute_collaborations(): never
{
    $ctx = institute_require_verified_staff(false);
    $stmt = db()->prepare("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        WHERE fc.institution_id = ?
        ORDER BY fc.updated_at DESC
    ");
    $stmt->execute([$ctx['user']['institution_id']]);
    send_json(200, ['collaborations' => array_map('faculty_format_collaboration', $stmt->fetchAll())]);
}

function institute_events_collaborations(): never
{
    $ctx = institute_require_verified_staff(false);
    $instId = $ctx['user']['institution_id'];

    $evStmt = db()->prepare("
        SELECT e.*, c.name AS company_name, i.name AS institution_name,
               rep.representative_name, rep.position_title, rep.expertise, rep.experience, rep.biography
        FROM institution_event_requests e
        INNER JOIN companies c ON c.id = e.company_id
        INNER JOIN institutions i ON i.id = e.institution_id
        LEFT JOIN event_representatives rep ON rep.event_request_id = e.id
        WHERE e.institution_id = ?
        ORDER BY e.created_at DESC
    ");
    $evStmt->execute([$instId]);
    $cmpStmt = db()->query("SELECT id, name FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC");

    send_json(200, [
        'events' => array_map('company_format_event_request', $evStmt->fetchAll()),
        'verifiedCompanies' => $cmpStmt->fetchAll(),
    ]);
}

function institute_create_event(): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $errors = [];

    $companyId = normalize_text($body['companyId'] ?? '');
    $cStmt = db()->prepare("SELECT id, name FROM companies WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
    $cStmt->execute([$companyId]);
    $company = $cStmt->fetch();
    if (!$company) $errors['companyId'] = 'Select a verified partner company.';

    $evType = normalize_text($body['eventType'] ?? '');
    $title = validate_text_len($body['title'] ?? '', 'Title', 3, 160, true, true);
    $topic = validate_text_len($body['topic'] ?? '', 'Topic', 3, 200, true, true);
    $evDate = validate_date_str($body['eventDate'] ?? '', 'Event date', true);
    $startTime = normalize_text($body['startTime'] ?? '');
    $tz = validate_text_len($body['timezone'] ?? 'Asia/Kolkata', 'Time zone', 2, 64, true, true);
    $mode = normalize_text($body['deliveryMode'] ?? '');
    $desc = validate_text_len($body['description'] ?? '', 'Description', 10, 3000, true, true);
    $expCount = (int)($body['expectedParticipants'] ?? 0);
    $cName = validate_person_name($body['coordinatorName'] ?? '', 'Coordinator name');
    $cEmail = validate_email_field($body['coordinatorEmail'] ?? '', 'Coordinator email');
    $cPhone = validate_phone_field($body['coordinatorPhone'] ?? '', 'Coordinator phone', true);

    if ($evType === '') $errors['eventType'] = 'Select an event type.';
    if (!$title['valid']) $errors['title'] = $title['error'];
    if (!$topic['valid']) $errors['topic'] = $topic['error'];
    if (!$evDate['valid']) $errors['eventDate'] = $evDate['error'];
    if ($startTime === '') $errors['startTime'] = 'Start time is required.';
    if (!$tz['valid']) $errors['timezone'] = $tz['error'];
    if (!in_array($mode, portal_catalog()['deliveryModes'], true)) $errors['deliveryMode'] = 'Select On-site, Remote, or Hybrid.';
    if (!$desc['valid']) $errors['description'] = $desc['error'];
    if ($expCount < 1) $errors['expectedParticipants'] = 'Expected participant count must be at least 1.';
    if (!$cName['valid']) $errors['coordinatorName'] = $cName['error'];
    if (!$cEmail['valid']) $errors['coordinatorEmail'] = $cEmail['error'];
    if (!$cPhone['valid']) $errors['coordinatorPhone'] = $cPhone['error'];
    if (!empty($errors)) throw new ApiException(400, 'Please fix highlighted event request fields.', $errors);

    $evId = uuid_v4();
    $aud = company_audience_to_enum($body['audience'] ?? 'Students');
    $cap = isset($body['capacity']) && $body['capacity'] !== '' ? max(1, (int)$body['capacity']) : null;
    $regDead = validate_date_str($body['registrationDeadline'] ?? '', 'Registration deadline', false);
    $hist = [[
        'status' => 'Pending',
        'actorRole' => 'institution',
        'actorName' => $u['full_name'] ?: $u['email'],
        'note' => 'Event request submitted to partner company.',
        'createdAt' => gmdate('c'),
    ]];

    db()->prepare("
        INSERT INTO institution_event_requests
            (id, institution_id, company_id, created_by_user_id, event_type, title, topic, event_date, event_time, timezone,
             venue_or_mode, location_or_link, intended_audience, expected_participants, capacity, registration_deadline,
             description, facilities_needs, coordinator_name, coordinator_email, coordinator_phone, response_status, status_history_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
    ")->execute([
        $evId, $u['institution_id'], $company['id'], $u['id'], $evType, $title['value'], $topic['value'],
        $evDate['value'], $startTime, $tz['value'], $mode,
        normalize_text($body['venueOrAccess'] ?? '') ?: null,
        $aud, $expCount, $cap, $regDead['value'],
        $desc['value'], normalize_text($body['facilitiesRequired'] ?? '') ?: null,
        $cName['value'], $cEmail['value'], $cPhone['value'], json_encode_safe($hist),
    ]);

    notify_role_users('company', [
        'type' => 'event_request',
        'title' => 'New institution event request: ' . $title['value'],
        'message' => ($u['institution_name'] ?? 'Institution') . " invited your company for {$evType} on {$evDate['value']}.",
        'targetModule' => 'company',
        'targetView' => 'events',
        'targetId' => $evId,
    ], null, $company['id']);

    send_json(201, ['message' => 'Event request sent to ' . $company['name'] . '.', 'id' => $evId]);
}

function institute_clarify_event(string $eventId): never
{
    $ctx = institute_require_verified_staff(true);
    $u = $ctx['user'];
    $body = request_json();
    $note = validate_text_len($body['note'] ?? '', 'Clarification', 5, 1000, true, true);
    if (!$note['valid']) throw new ApiException(400, $note['error']);

    $stmt = db()->prepare('SELECT * FROM institution_event_requests WHERE id = ? AND institution_id = ? LIMIT 1');
    $stmt->execute([$eventId, $u['institution_id']]);
    $ev = $stmt->fetch();
    if (!$ev) throw new ApiException(404, 'Event request not found.');

    $hist = json_arr($ev['status_history_json'] ?? null);
    $hist[] = [
        'status' => 'Clarification Provided',
        'actorRole' => 'institution',
        'actorName' => $u['full_name'] ?: $u['email'],
        'note' => $note['value'],
        'createdAt' => gmdate('c'),
    ];
    db()->prepare("UPDATE institution_event_requests SET response_status = 'Pending', clarification_note = ?, status_history_json = ? WHERE id = ?")
        ->execute([$note['value'], json_encode_safe($hist), $eventId]);

    send_json(200, ['message' => 'Clarification reply sent to company.']);
}

function institute_reports(): never
{
    $ctx = institute_require_verified_staff(false);
    $instId = $ctx['user']['institution_id'];
    $deptFilter = strtolower(request_query('department'));
    $compFilter = request_query('companyId');
    $typeFilter = strtolower(request_query('type'));
    $statusFilter = strtolower(request_query('status'));
    $period = strtolower(request_query('period'));

    $cutoffTs = match ($period) {
        '7d' => time() - 7 * 86400,
        '30d' => time() - 30 * 86400,
        '90d' => time() - 90 * 86400,
        default => 0,
    };

    $oppsAll = array_merge(institute_fetch_posts($instId, 'opportunity'), institute_fetch_posts($instId, 'training'));
    $opps = array_values(array_filter($oppsAll, static function (array $o) use ($deptFilter, $compFilter, $typeFilter, $statusFilter, $cutoffTs): bool {
        if ($compFilter !== '' && ($o['companyId'] ?? '') !== $compFilter) return false;
        if ($typeFilter !== '' && strtolower((string)($o['type'] ?? '')) !== $typeFilter) return false;
        if ($statusFilter !== '' && strtolower((string)($o['institutionApprovalStatus'] ?? '')) !== $statusFilter) return false;
        if ($cutoffTs > 0 && !empty($o['createdAt']) && strtotime($o['createdAt']) < $cutoffTs) return false;
        if ($deptFilter !== '') {
            $pool = array_merge($o['eligibility']['allowedDepartments'] ?? [], $o['routingScope']['departments'] ?? []);
            if (!empty($pool)) {
                $matched = false;
                foreach ($pool as $d) {
                    if (str_contains(strtolower((string)$d), $deptFilter)) {
                        $matched = true;
                        break;
                    }
                }
                if (!$matched) return false;
            }
        }
        return true;
    }));

    $byApproval = [];
    $byType = [];
    $pendingCnt = 0;
    $skillCounts = [];
    foreach ($opps as $o) {
        $ap = $o['institutionApprovalStatus'];
        $byApproval[$ap] = ($byApproval[$ap] ?? 0) + 1;
        $byType[$o['type']] = ($byType[$o['type']] ?? 0) + 1;
        if ($ap === 'Pending') $pendingCnt++;
        foreach ($o['requiredSkills'] ?? [] as $sk) {
            $k = trim((string)$sk);
            if ($k === '') continue;
            if (!isset($skillCounts[$k])) $skillCounts[$k] = ['skill' => $k, 'requiredCount' => 0, 'preferredCount' => 0];
            $skillCounts[$k]['requiredCount']++;
        }
    }
    usort($skillCounts, static fn(array $a, array $b): int => ($b['requiredCount'] + $b['preferredCount']) <=> ($a['requiredCount'] + $a['preferredCount']));

    $appStmt = db()->prepare("
        SELECT a.status, a.company_id, a.submitted_at, c.name AS company_name, o.type AS opp_type, sp.department
        FROM applications a
        INNER JOIN companies c ON c.id = a.company_id
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        LEFT JOIN student_profiles sp ON sp.user_id = a.applicant_user_id
        WHERE a.institution_id = ?
    ");
    $appStmt->execute([$instId]);
    $apps = array_values(array_filter($appStmt->fetchAll(), static function (array $a) use ($deptFilter, $compFilter, $typeFilter, $statusFilter, $cutoffTs): bool {
        if ($compFilter !== '' && ($a['company_id'] ?? '') !== $compFilter) return false;
        if ($typeFilter !== '' && strtolower((string)($a['opp_type'] ?? '')) !== $typeFilter) return false;
        if ($statusFilter !== '' && strtolower((string)($a['status'] ?? '')) !== $statusFilter) return false;
        if ($deptFilter !== '' && !str_contains(strtolower((string)($a['department'] ?? '')), $deptFilter)) return false;
        if ($cutoffTs > 0 && !empty($a['submitted_at']) && strtotime($a['submitted_at'] . ' UTC') < $cutoffTs) return false;
        return true;
    }));
    $appsTotal = count($apps);
    $selected = 0;
    $shortlisted = 0;
    $byStatus = [];
    $byDept = [];
    $byComp = [];
    foreach ($apps as $a) {
        $st = $a['status'];
        $byStatus[$st] = ($byStatus[$st] ?? 0) + 1;
        $dept = $a['department'] ?: 'Unspecified';
        $byDept[$dept] = ($byDept[$dept] ?? 0) + 1;
        $cmpName = $a['company_name'] ?: 'Company';
        $byComp[$cmpName] = ($byComp[$cmpName] ?? 0) + 1;
        if ($st === 'Selected') $selected++;
        if (in_array($st, ['Shortlisted', 'Interview', 'Selected'], true)) $shortlisted++;
    }

    $intStmt = db()->prepare('SELECT progress_status FROM internship_records WHERE institution_id = ?');
    $intStmt->execute([$instId]);
    $ints = $intStmt->fetchAll();
    $intTotal = count($ints);
    $intComp = count(array_filter($ints, static fn(array $r): bool => $r['progress_status'] === 'Completed'));
    $intByStatus = [];
    foreach ($ints as $ir) {
        $ps = $ir['progress_status'];
        $intByStatus[$ps] = ($intByStatus[$ps] ?? 0) + 1;
    }
    $internshipsByStatus = [];
    foreach ($intByStatus as $k => $v) {
        $internshipsByStatus[] = ['progress_status' => $k, 'cnt' => $v];
    }

    $colStmt = db()->prepare('SELECT status, COUNT(*) AS cnt FROM faculty_collaborations WHERE institution_id = ? GROUP BY status');
    $colStmt->execute([$instId]);
    $collaborationsByStatus = $colStmt->fetchAll();

    $evStmt = db()->prepare('SELECT response_status, COUNT(*) AS cnt FROM institution_event_requests WHERE institution_id = ? GROUP BY response_status');
    $evStmt->execute([$instId]);
    $eventsByStatus = [];
    $eventsTotal = 0;
    foreach ($evStmt->fetchAll() as $er) {
        $eventsByStatus[$er['response_status']] = (int)$er['cnt'];
        $eventsTotal += (int)$er['cnt'];
    }

    $pct = static fn(int $n, int $d): string => $d === 0 ? 'Not enough data' : round(($n / $d) * 100, 1) . '%';

    send_json(200, [
        'opportunitiesTotal' => count($opps),
        'applicationsTotal' => $appsTotal,
        'internshipsTotal' => $intTotal,
        'eventsTotal' => $eventsTotal,
        'opportunitiesByApproval' => $byApproval,
        'opportunitiesByType' => $byType,
        'applicationsByStatus' => $byStatus,
        'applicationsByDepartment' => $byDept,
        'applicationsByCompany' => $byComp,
        'internshipsByStatus' => $internshipsByStatus,
        'collaborationsByStatus' => $collaborationsByStatus,
        'eventsByStatus' => $eventsByStatus,
        'skillDemandTrends' => array_slice($skillCounts, 0, 10),
        'reviewTurnaround' => [
            'value' => count($opps) > 0 ? (count($opps) - $pendingCnt) . ' reviewed' : 'Not enough data',
            'formula' => 'Reviewed vs pending submissions',
            'period' => 'All recorded activity',
            'pendingCount' => $pendingCnt,
        ],
        'selectionRate' => [
            'value' => $pct($selected, $appsTotal),
            'definition' => "{$selected} of {$appsTotal} applications selected",
            'formula' => 'Selected / Total Applications',
            'period' => 'All recorded activity',
        ],
        'shortlistRate' => [
            'value' => $pct($shortlisted, $appsTotal),
            'formula' => 'Shortlisted+ / Total Applications',
            'period' => 'All recorded activity',
        ],
        'internshipCompletionRate' => [
            'value' => $pct($intComp, $intTotal),
            'formula' => 'Completed / Total Internships',
            'period' => 'All recorded activity',
        ],
    ]);
}
