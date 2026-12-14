<?php

declare(strict_types=1);

namespace Portal\Modules\Institute;

use PDO;
use Portal\Core\AuditLogger;
use Portal\Core\Auth;
use Portal\Core\Catalog;
use Portal\Core\Database;
use Portal\Core\HttpException;
use Portal\Core\NotificationService;
use Portal\Core\Request;
use Portal\Core\Response;
use Portal\Core\UploadSecurity;
use Portal\Core\Validator;
use Portal\Modules\Shared\OpportunityEvaluator;

final class InstituteController
{
    private static function normalizeRoutingScope(mixed $raw): array
    {
        if (!is_array($raw)) {
            return [
                'campusWide' => true,
                'departments' => [],
                'programs' => [],
                'studyYears' => [],
                'facultyGroups' => [],
            ];
        }
        $departments = Validator::parseTagList($raw['departments'] ?? [], 30);
        $programs = Validator::parseTagList($raw['programs'] ?? [], 20);
        $studyYears = Validator::parseTagList($raw['studyYears'] ?? [], 15);
        $facultyGroups = Validator::parseTagList($raw['facultyGroups'] ?? [], 20);
        $hasFilters = $departments !== [] || $programs !== [] || $studyYears !== [] || $facultyGroups !== [];
        $campusWide = array_key_exists('campusWide', $raw) ? (!empty($raw['campusWide']) && !$hasFilters) : !$hasFilters;

        return [
            'campusWide' => $campusWide,
            'departments' => $departments,
            'programs' => $programs,
            'studyYears' => $studyYears,
            'facultyGroups' => $facultyGroups,
        ];
    }

    private static function requireVerifiedInstituteContext(Request $request): array
    {
        $ctx = Auth::requireRole($request, ['institution'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM institutes WHERE id = ? LIMIT 1');
        $stmt->execute([$user['institutionId']]);
        $inst = $stmt->fetch();
        if (!$inst || (int)$inst['is_active'] !== 1 || $inst['verification_status'] !== 'Verified') {
            throw new HttpException(403, 'Your institution account must be active and verified by the Platform Admin.');
        }
        return ['user' => $user, 'institute' => $inst, 'pdo' => $pdo];
    }

    private static function evaluateRosterMatch(PDO $pdo, array $target, string $institutionId): array
    {
        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM roster_records WHERE institution_id = ?');
        $cntStmt->execute([$institutionId]);
        if ((int)$cntStmt->fetchColumn() === 0) {
            return [
                'integrationConnected' => false,
                'matchStatus' => 'Manual review required',
                'canBulkVerify' => false,
                'reason' => 'No institutional roster or directory integration is connected.',
            ];
        }

        if ($target['role'] === 'student') {
            $rStmt = $pdo->prepare("SELECT * FROM roster_records WHERE institution_id = ? AND role = 'student' AND UPPER(enrollment_number) = ? LIMIT 1");
            $rStmt->execute([$institutionId, strtoupper((string)($target['enrollmentNumber'] ?? ''))]);
            $r = $rStmt->fetch();
            if (!$r) {
                return ['integrationConnected' => true, 'matchStatus' => 'Manual review required', 'canBulkVerify' => false, 'reason' => 'Enrollment number not found in roster.'];
            }
            $ok = strcasecmp($r['email'], (string)$target['email']) === 0
                && strcasecmp($r['department'], (string)$target['department']) === 0
                && strcasecmp($r['full_name'], (string)$target['fullName']) === 0;
            return $ok
                ? ['integrationConnected' => true, 'matchStatus' => 'Matched', 'canBulkVerify' => true, 'reason' => 'Matches institutional roster record.']
                : ['integrationConnected' => true, 'matchStatus' => 'Conflict', 'canBulkVerify' => false, 'reason' => 'Enrollment number matches, but name, department, or email conflicts.'];
        }

        $rStmt = $pdo->prepare("SELECT * FROM roster_records WHERE institution_id = ? AND role = 'faculty' AND LOWER(email) = ? LIMIT 1");
        $rStmt->execute([$institutionId, strtolower((string)$target['email'])]);
        $r = $rStmt->fetch();
        if (!$r) {
            return ['integrationConnected' => true, 'matchStatus' => 'Manual review required', 'canBulkVerify' => false, 'reason' => 'Institutional email not found in faculty directory.'];
        }
        $ok = strcasecmp($r['department'], (string)$target['department']) === 0
            && strcasecmp($r['full_name'], (string)$target['fullName']) === 0;
        return $ok
            ? ['integrationConnected' => true, 'matchStatus' => 'Matched', 'canBulkVerify' => true, 'reason' => 'Matches faculty directory.']
            : ['integrationConnected' => true, 'matchStatus' => 'Conflict', 'canBulkVerify' => false, 'reason' => 'Faculty email matches, but name or department conflicts.'];
    }

    private static function formatOpportunity(PDO $pdo, array $opp): array
    {
        $sCnt = $pdo->prepare('SELECT COUNT(*) FROM applications WHERE opportunity_id = ?');
        $sCnt->execute([$opp['id']]);
        $studentAppCount = (int)$sCnt->fetchColumn();

        $fCnt = $pdo->prepare('SELECT COUNT(*) FROM faculty_applications WHERE opportunity_id = ?');
        $fCnt->execute([$opp['id']]);
        $facultyAppCount = (int)$fCnt->fetchColumn();

        $hStmt = $pdo->prepare(
            'SELECT approval_status AS approvalStatus, status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt
             FROM opportunity_status_history WHERE opportunity_id = ? ORDER BY created_at ASC'
        );
        $hStmt->execute([$opp['id']]);

        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($opp['deadline'] ?? null);
        $effectiveStatus = ($opp['status'] === 'Active' && $deadlinePassed) ? 'Expired' : $opp['status'];

        return [
            'id' => $opp['id'],
            'companyId' => $opp['company_id'],
            'companyName' => $opp['company_name'],
            'institutionId' => $opp['institution_id'],
            'title' => $opp['title'],
            'type' => $opp['type'],
            'description' => $opp['description'],
            'companyContact' => $opp['company_contact'] ?? '',
            'audience' => OpportunityEvaluator::decodeJsonArray($opp['audience_json'] ?? '[]'),
            'routingScope' => self::normalizeRoutingScope(OpportunityEvaluator::decodeJsonArray($opp['routing_scope_json'] ?? 'null')),
            'requiredSkills' => OpportunityEvaluator::decodeJsonArray($opp['required_skills_json'] ?? '[]'),
            'preferredSkills' => OpportunityEvaluator::decodeJsonArray($opp['preferred_skills_json'] ?? '[]'),
            'expectedProficiency' => $opp['expected_proficiency'] ?? '',
            'eligibility' => OpportunityEvaluator::decodeJsonArray($opp['eligibility_json'] ?? '{}'),
            'requiredDocuments' => OpportunityEvaluator::decodeJsonArray($opp['required_documents_json'] ?? '[]'),
            'deliveryMode' => $opp['delivery_mode'],
            'location' => $opp['location'] ?? '',
            'duration' => $opp['duration'] ?? '',
            'stipendOrSalary' => $opp['stipend_or_salary'] ?? '',
            'startDate' => $opp['start_date'],
            'deadline' => $opp['deadline'],
            'capacity' => $opp['capacity'] !== null ? (int)$opp['capacity'] : null,
            'institutionApprovalStatus' => $opp['institution_approval_status'],
            'reviewReason' => $opp['review_reason'],
            'reviewedByUserId' => $opp['reviewed_by_user_id'] ?? null,
            'reviewedByName' => $opp['reviewed_by_name'] ?? null,
            'assignedReviewerUserId' => $opp['assigned_reviewer_user_id'] ?? null,
            'assignedReviewerName' => $opp['assigned_reviewer_name'] ?? null,
            'status' => $opp['status'],
            'effectiveStatus' => $effectiveStatus,
            'deadlinePassed' => $deadlinePassed,
            'isActive' => (int)$opp['is_active'] === 1,
            'studentApplicationCount' => $studentAppCount,
            'facultyApplicationCount' => $facultyAppCount,
            'applicationCount' => $studentAppCount + $facultyAppCount,
            'statusHistory' => $hStmt->fetchAll() ?: [],
            'approvedAt' => $opp['approved_at'],
            'createdAt' => $opp['created_at'],
            'updatedAt' => $opp['updated_at'],
        ];
    }

    private static function formatTraining(PDO $pdo, array $tr): array
    {
        $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM training_registrations WHERE training_id = ? AND status <> 'Cancelled'");
        $cntStmt->execute([$tr['id']]);
        $registeredCount = (int)$cntStmt->fetchColumn();

        $compStmt = $pdo->prepare("SELECT COUNT(*) FROM training_registrations WHERE training_id = ? AND status = 'Completed'");
        $compStmt->execute([$tr['id']]);
        $completedCount = (int)$compStmt->fetchColumn();

        $capacity = $tr['capacity'] !== null ? (int)$tr['capacity'] : null;
        $seatsRemaining = $capacity !== null ? max(0, $capacity - $registeredCount) : null;
        $isPaid = (int)$tr['is_paid'] === 1 && (float)$tr['price'] > 0;
        $currency = $tr['currency'] ?: 'INR';

        return [
            'id' => $tr['id'],
            'companyId' => $tr['company_id'],
            'companyName' => $tr['company_name'],
            'institutionId' => $tr['institution_id'],
            'title' => $tr['title'],
            'programType' => $tr['program_type'] ?? 'Training / Certification',
            'description' => $tr['description'],
            'topics' => OpportunityEvaluator::decodeJsonArray($tr['topics_json'] ?? '[]'),
            'audience' => OpportunityEvaluator::decodeJsonArray($tr['audience_json'] ?? '[]'),
            'routingScope' => self::normalizeRoutingScope(OpportunityEvaluator::decodeJsonArray($tr['routing_scope_json'] ?? 'null')),
            'eligibility' => OpportunityEvaluator::decodeJsonArray($tr['eligibility_json'] ?? '{}'),
            'deliveryMode' => $tr['delivery_mode'],
            'location' => $tr['location'] ?? '',
            'duration' => $tr['duration'] ?? '',
            'scheduleText' => $tr['schedule_text'] ?? '',
            'startDate' => $tr['start_date'],
            'endDate' => $tr['end_date'],
            'registrationDeadline' => $tr['registration_deadline'],
            'capacity' => $capacity,
            'registeredCount' => $registeredCount,
            'completedCount' => $completedCount,
            'seatsRemaining' => $seatsRemaining,
            'deadlinePassed' => OpportunityEvaluator::isDeadlinePassed($tr['registration_deadline'] ?? null),
            'isPaid' => $isPaid,
            'price' => (float)$tr['price'],
            'currency' => $currency,
            'priceDisplay' => $isPaid ? ($currency . ' ' . number_format((float)$tr['price'], 2)) : 'Free',
            'programStatus' => $tr['program_status'],
            'institutionApprovalStatus' => $tr['institution_approval_status'],
            'reviewReason' => $tr['review_reason'],
            'assignedReviewerUserId' => $tr['assigned_reviewer_user_id'] ?? null,
            'assignedReviewerName' => $tr['assigned_reviewer_name'] ?? null,
            'isActive' => (int)$tr['is_active'] === 1,
            'createdAt' => $tr['created_at'],
            'updatedAt' => $tr['updated_at'],
        ];
    }

    private static function getUpcomingDeadlines(PDO $pdo, string $instId): array
    {
        $now = time();
        $horizon = $now + 14 * 86400;
        $list = [];

        $oStmt = $pdo->prepare("SELECT id, title, company_name, deadline FROM opportunities WHERE institution_id = ? AND institution_approval_status = 'Approved' AND status = 'Active' AND is_active = 1 AND deadline IS NOT NULL");
        $oStmt->execute([$instId]);
        foreach ($oStmt->fetchAll() ?: [] as $o) {
            $ts = OpportunityEvaluator::parseDeadlineEndTs($o['deadline']);
            if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                $list[] = ['id' => $o['id'], 'kind' => 'Opportunity Deadline', 'title' => $o['title'], 'subtitle' => $o['company_name'], 'date' => $o['deadline'], 'targetView' => 'opportunities'];
            }
        }

        $eStmt = $pdo->prepare("SELECT er.id, er.title, er.event_type, er.event_date, c.name AS company_name FROM event_requests er INNER JOIN companies c ON c.id = er.company_id WHERE er.institution_id = ? AND er.request_status = 'Accepted' AND er.is_active = 1");
        $eStmt->execute([$instId]);
        foreach ($eStmt->fetchAll() ?: [] as $e) {
            $ts = OpportunityEvaluator::parseDeadlineEndTs($e['event_date']);
            if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                $list[] = ['id' => $e['id'], 'kind' => 'Scheduled Event', 'title' => $e['title'], 'subtitle' => $e['company_name'] ?: $e['event_type'], 'date' => $e['event_date'], 'targetView' => 'events'];
            }
        }

        usort($list, static fn (array $a, array $b): int => strcmp((string)$a['date'], (string)$b['date']));
        return $list;
    }

    private static function buildApplications(PDO $pdo, string $instId): array
    {
        $stmt = $pdo->prepare(
            'SELECT a.*, u.full_name AS student_name, u.email AS student_email,
                    sp.enrollment_number, sp.department, sp.program, sp.study_year,
                    o.title AS opportunity_title, o.type AS opportunity_type,
                    c.name AS company_name
             FROM applications a
             INNER JOIN users u ON u.id = a.student_id
             INNER JOIN student_profiles sp ON sp.user_id = a.student_id
             INNER JOIN opportunities o ON o.id = a.opportunity_id
             INNER JOIN companies c ON c.id = a.company_id
             WHERE a.institution_id = ?
             ORDER BY a.updated_at DESC'
        );
        $stmt->execute([$instId]);
        $rows = $stmt->fetchAll() ?: [];

        $histStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM application_status_history WHERE application_id = ? ORDER BY created_at ASC');
        $intStmt = $pdo->prepare('SELECT id, progress_status, start_date, end_date, completed_at FROM internships WHERE application_id = ? LIMIT 1');

        $out = [];
        foreach ($rows as $r) {
            $histStmt->execute([$r['id']]);
            $intStmt->execute([$r['id']]);
            $intern = $intStmt->fetch() ?: null;
            $updatedTs = strtotime((string)($r['updated_at'] ?: $r['submitted_at'])) ?: time();
            $daysSince = max(0, (int)floor((time() - $updatedTs) / 86400));
            $isStale = in_array($r['status'], ['Applied', 'Under Review'], true) && $daysSince >= 7;

            $out[] = [
                'id' => $r['id'],
                'opportunityId' => $r['opportunity_id'],
                'opportunityTitle' => $r['opportunity_title'],
                'opportunityType' => $r['opportunity_type'],
                'companyId' => $r['company_id'],
                'companyName' => $r['company_name'],
                'studentId' => $r['student_id'],
                'studentName' => $r['student_name'],
                'studentEmail' => $r['student_email'],
                'enrollmentNumber' => $r['enrollment_number'],
                'department' => $r['department'],
                'program' => $r['program'],
                'studyYear' => $r['study_year'],
                'status' => $r['status'],
                'interviewStage' => $r['interview_stage'] ?? '',
                'interviewDate' => $r['interview_date'] ?? null,
                'interviewNotes' => $r['interview_notes'] ?? '',
                'statusHistory' => $histStmt->fetchAll() ?: [],
                'followUpLogs' => OpportunityEvaluator::decodeJsonArray($r['institute_follow_ups_json'] ?? '[]'),
                'linkedInternship' => $intern ? [
                    'id' => $intern['id'],
                    'progressStatus' => $intern['progress_status'],
                    'startDate' => $intern['start_date'],
                    'endDate' => $intern['end_date'],
                    'completedAt' => $intern['completed_at'],
                ] : null,
                'daysSinceUpdate' => $daysSince,
                'isStale' => $isStale,
                'submittedAt' => $r['submitted_at'],
                'updatedAt' => $r['updated_at'],
            ];
        }
        return $out;
    }

    private static function buildInternships(PDO $pdo, string $instId): array
    {
        $stmt = $pdo->prepare(
            'SELECT i.*, u.full_name AS student_name, u.email AS student_email,
                    sp.enrollment_number, sp.department, sp.program, sp.study_year,
                    c.name AS company_name, o.title AS opportunity_title, a.status AS application_status
             FROM internships i
             INNER JOIN users u ON u.id = i.student_id
             INNER JOIN student_profiles sp ON sp.user_id = i.student_id
             INNER JOIN companies c ON c.id = i.company_id
             LEFT JOIN opportunities o ON o.id = i.opportunity_id
             LEFT JOIN applications a ON a.id = i.application_id
             WHERE i.institution_id = ?
             ORDER BY i.updated_at DESC'
        );
        $stmt->execute([$instId]);
        $rows = $stmt->fetchAll() ?: [];
        $fbStmt = $pdo->prepare('SELECT id, author_name AS authorName, comment, created_at AS createdAt FROM internship_feedback WHERE internship_id = ? ORDER BY created_at ASC');

        $out = [];
        foreach ($rows as $r) {
            $fbStmt->execute([$r['id']]);
            $out[] = [
                'id' => $r['id'],
                'applicationId' => $r['application_id'],
                'opportunityId' => $r['opportunity_id'],
                'studentId' => $r['student_id'],
                'studentName' => $r['student_name'],
                'studentEmail' => $r['student_email'],
                'enrollmentNumber' => $r['enrollment_number'],
                'department' => $r['department'],
                'program' => $r['program'],
                'studyYear' => $r['study_year'],
                'companyId' => $r['company_id'],
                'companyName' => $r['company_name'],
                'opportunityTitle' => $r['opportunity_title'] ?: $r['title'],
                'title' => $r['title'],
                'applicationStatus' => $r['application_status'],
                'deliveryMode' => $r['delivery_mode'],
                'location' => $r['location'] ?? '',
                'startDate' => $r['start_date'],
                'endDate' => $r['end_date'],
                'mentorName' => $r['mentor_name'] ?? '',
                'mentorTitle' => $r['mentor_title'] ?? '',
                'progressStatus' => $r['progress_status'],
                'milestones' => OpportunityEvaluator::decodeJsonArray($r['milestones_json'] ?? '[]'),
                'feedback' => $fbStmt->fetchAll() ?: [],
                'completionSummary' => $r['completion_summary'] ?? '',
                'completedAt' => $r['completed_at'],
                'createdAt' => $r['created_at'],
                'updatedAt' => $r['updated_at'],
            ];
        }
        return $out;
    }

    public static function getProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['institution'], false);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM institutes WHERE id = ? LIMIT 1');
        $stmt->execute([$user['institutionId']]);
        $inst = $stmt->fetch();
        if (!$inst) {
            Response::error(404, 'Institution record not found.');
        }

        $hStmt = $pdo->prepare("SELECT outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole, decided_at AS decidedAt FROM verification_history WHERE target_type = 'institute' AND target_id = ? ORDER BY decided_at DESC LIMIT 15");
        $hStmt->execute([$inst['id']]);

        $sStmt = $pdo->prepare(
            "SELECT u.id, u.full_name AS fullName, u.email, u.phone, u.verification_status AS verificationStatus, isf.office_details AS officeDetails, isf.staff_designation AS staffDesignation
             FROM users u
             INNER JOIN institution_staff isf ON isf.user_id = u.id
             WHERE isf.institution_id = ? AND u.is_active = 1"
        );
        $sStmt->execute([$inst['id']]);

        $rCnt = $pdo->prepare('SELECT COUNT(*) FROM roster_records WHERE institution_id = ?');
        $rCnt->execute([$inst['id']]);

        Response::json(200, [
            'institute' => [
                'id' => $inst['id'],
                'name' => $inst['name'],
                'officialEmail' => $inst['official_email'],
                'officeContact' => $inst['office_contact'] ?? ($user['officeDetails'] ?? ''),
                'website' => $inst['website'] ?? '',
                'city' => $inst['city'] ?? '',
                'rollNumberRule' => $inst['roll_number_rule_json'] ? json_decode((string)$inst['roll_number_rule_json'], true) : null,
                'verificationStatus' => $inst['verification_status'],
                'isActive' => (int)$inst['is_active'] === 1,
                'createdAt' => $inst['created_at'],
                'updatedAt' => $inst['updated_at'],
            ],
            'staff' => [
                'userId' => $user['id'],
                'email' => $user['email'],
                'fullName' => $user['fullName'] ?? '',
                'officeDetails' => $user['officeDetails'] ?? ($inst['office_contact'] ?? ''),
                'staffDesignation' => $user['staffDesignation'] ?? '',
                'phone' => $user['phone'] ?? '',
                'verificationStatus' => $user['verificationStatus'],
            ],
            'staffMembers' => $sStmt->fetchAll() ?: [],
            'verificationHistory' => $hStmt->fetchAll() ?: [],
            'integrationStatus' => [
                'rosterConnected' => (int)$rCnt->fetchColumn() > 0,
                'emailDomainVerificationConnected' => false,
                'note' => 'Automated institutional email domain verification and SIS/HRMS directory sync are not connected. Affiliation is verified by the Platform Admin and manual institution review.',
            ],
            'accessDisclosure' => [
                'permittedUpdates' => [
                    'Office or department name, coordinator name, designation, contact phone, website, and city',
                    'Decision history and audit trail are preserved across all reviews',
                ],
                'restrictedControls' => [
                    'Institution name, official email, and Platform Admin verification status cannot be self-modified',
                    'Student and faculty records are strictly isolated to your institution',
                ],
            ],
        ]);
    }

    public static function updateProfile(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $errors = [];

        $officeCheck = Validator::validateText($body['officeDetails'] ?? '', 'Office or department', 2, 180, true, true);
        if (!$officeCheck['valid']) $errors['officeDetails'] = $officeCheck['error'];
        $nameCheck = Validator::validatePersonName($body['fullName'] ?? '', "Staff member's name");
        if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];
        $desigCheck = Validator::validateRoleTitle($body['staffDesignation'] ?? '', 'Designation', 100);
        if (!$desigCheck['valid']) $errors['staffDesignation'] = $desigCheck['error'];
        $phoneCheck = Validator::validatePhone($body['phone'] ?? '', 'Contact phone');
        if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];
        $contactCheck = Validator::validateText($body['officeContact'] ?? '', 'Office contact details', 2, 180, false);
        if (!$contactCheck['valid']) $errors['officeContact'] = $contactCheck['error'];
        $webCheck = Validator::validateSafeUrl($body['website'] ?? '', 'Institution website', false);
        if (!$webCheck['valid']) $errors['website'] = $webCheck['error'];
        $cityCheck = Validator::validateText($body['city'] ?? '', 'City / location', 2, 160, false, true);
        if (!$cityCheck['valid']) $errors['city'] = $cityCheck['error'];

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted institution profile fields.', $errors);
        }

        Database::transaction(static function (PDO $db) use ($user, $inst, $officeCheck, $nameCheck, $desigCheck, $phoneCheck, $contactCheck, $webCheck, $cityCheck, $request): void {
            $db->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?')
               ->execute([$nameCheck['value'], $phoneCheck['value'], $user['id']]);
            $db->prepare('UPDATE institution_staff SET office_details = ?, staff_designation = ? WHERE user_id = ?')
               ->execute([$officeCheck['value'], $desigCheck['value'], $user['id']]);
            $db->prepare('UPDATE institutes SET office_contact = ?, website = ?, city = ? WHERE id = ?')
               ->execute([$contactCheck['value'] ?: $officeCheck['value'], $webCheck['value'] ?: null, $cityCheck['value'] ?: null, $inst['id']]);
            AuditLogger::log($db, $user['id'], 'institution', 'institute.profile_updated', 'institute', $inst['id'], null, null, $request->ip);
        });

        self::getProfile($request);
    }

    public static function listNotifications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['institution'], false);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 80');
        $stmt->execute([$user['id']]);
        $items = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $stmt->fetchAll() ?: []);

        $unread = 0;
        foreach ($items as $n) {
            if (!$n['isRead']) $unread++;
        }
        $deadlines = $user['verificationStatus'] === 'Verified' ? self::getUpcomingDeadlines($pdo, $user['institutionId']) : [];
        Response::json(200, ['notifications' => $items, 'unreadCount' => $unread, 'upcomingDeadlines' => $deadlines]);
    }

    public static function markAllNotificationsRead(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['institution'], false);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    public static function markNotificationRead(Request $request, string $id): never
    {
        $ctx = Auth::requireRole($request, ['institution'], false);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')->execute([$id, $ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    public static function overview(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $instId = $inst['id'];
        $pdo = $ctx['pdo'];

        $oppsStmt = $pdo->prepare('SELECT * FROM opportunities WHERE institution_id = ? ORDER BY updated_at DESC');
        $oppsStmt->execute([$instId]);
        $opps = array_map(static fn (array $o): array => self::formatOpportunity($pdo, $o), $oppsStmt->fetchAll() ?: []);

        $trStmt = $pdo->prepare('SELECT * FROM trainings WHERE institution_id = ? ORDER BY updated_at DESC');
        $trStmt->execute([$instId]);
        $trns = array_map(static fn (array $t): array => self::formatTraining($pdo, $t), $trStmt->fetchAll() ?: []);

        $apps = self::buildApplications($pdo, $instId);
        $internships = self::buildInternships($pdo, $instId);

        $evStmt = $pdo->prepare('SELECT er.*, c.name AS company_name FROM event_requests er INNER JOIN companies c ON c.id = er.company_id WHERE er.institution_id = ? ORDER BY er.updated_at DESC');
        $evStmt->execute([$instId]);
        $events = $evStmt->fetchAll() ?: [];

        $colStmt = $pdo->prepare('SELECT fc.*, u.full_name AS faculty_name, c.name AS company_name FROM faculty_collaborations fc INNER JOIN users u ON u.id = fc.faculty_user_id INNER JOIN companies c ON c.id = fc.company_id WHERE fc.institution_id = ? ORDER BY fc.updated_at DESC');
        $colStmt->execute([$instId]);
        $collabs = $colStmt->fetchAll() ?: [];

        $pendingOpps = array_values(array_filter($opps, static fn (array $o): bool => $o['institutionApprovalStatus'] === 'Pending'));
        $pendingTrns = array_values(array_filter($trns, static fn (array $t): bool => $t['institutionApprovalStatus'] === 'Pending'));
        $returnedOpps = array_values(array_filter($opps, static fn (array $o): bool => $o['institutionApprovalStatus'] === 'Returned'));
        $returnedTrns = array_values(array_filter($trns, static fn (array $t): bool => $t['institutionApprovalStatus'] === 'Returned'));
        $activeOpps = array_values(array_filter($opps, static fn (array $o): bool => $o['institutionApprovalStatus'] === 'Approved' && $o['effectiveStatus'] === 'Active'));
        $pausedOpps = array_values(array_filter($opps, static fn (array $o): bool => $o['institutionApprovalStatus'] === 'Approved' && $o['effectiveStatus'] === 'Paused'));
        $expiredOpps = array_values(array_filter($opps, static fn (array $o): bool => $o['institutionApprovalStatus'] === 'Approved' && $o['effectiveStatus'] === 'Expired'));

        $now = time();
        $week = $now + 7 * 86400;
        $closingSoon = array_values(array_filter($activeOpps, static function (array $o) use ($now, $week): bool {
            $ts = OpportunityEvaluator::parseDeadlineEndTs($o['deadline']);
            return $ts !== null && $ts >= $now && $ts <= $week;
        }));
        $staleApps = array_values(array_filter($apps, static fn (array $a): bool => $a['isStale']));

        $memStmt = $pdo->prepare(
            "SELECT (SELECT COUNT(*) FROM users u INNER JOIN student_profiles sp ON sp.user_id = u.id WHERE sp.institution_id = ? AND u.verification_status IN ('Pending verification','Needs correction'))
                  + (SELECT COUNT(*) FROM users u INNER JOIN faculty_profiles fp ON fp.user_id = u.id WHERE fp.institution_id = ? AND u.verification_status IN ('Pending verification','Needs correction'))"
        );
        $memStmt->execute([$instId, $instId]);
        $pendingMembers = (int)$memStmt->fetchColumn();

        $credStmt = $pdo->prepare(
            "SELECT (SELECT COUNT(*) FROM student_documents WHERE institution_id = ? AND status IN ('Verification Pending','Action Required'))
                  + (SELECT COUNT(*) FROM student_skills WHERE institution_id = ? AND verification_status IN ('Verification Pending','Action Required'))"
        );
        $credStmt->execute([$instId, $instId]);
        $pendingCreds = (int)$credStmt->fetchColumn();

        $nStmt = $pdo->prepare('SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 8');
        $nStmt->execute([$user['id']]);
        $notifs = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $nStmt->fetchAll() ?: []);

        $unreadStmt = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
        $unreadStmt->execute([$user['id']]);

        Response::json(200, [
            'user' => $user,
            'institute' => [
                'id' => $inst['id'],
                'name' => $inst['name'],
                'officialEmail' => $inst['official_email'],
                'verificationStatus' => $inst['verification_status'],
            ],
            'counts' => [
                'pendingReviewPosts' => count($pendingOpps) + count($pendingTrns),
                'returnedPosts' => count($returnedOpps) + count($returnedTrns),
                'approvedActiveOpportunities' => count($activeOpps),
                'pausedOpportunities' => count($pausedOpps),
                'closingSoonOpportunities' => count($closingSoon),
                'expiredOpportunities' => count($expiredOpps),
                'applicationsTotal' => count($apps),
                'applicationsNeedingFollowUp' => count($staleApps),
                'selectedPlacements' => count(array_filter($apps, static fn (array $a): bool => $a['status'] === 'Selected')),
                'internshipsTotal' => count($internships),
                'internshipsInProgress' => count(array_filter($internships, static fn (array $i): bool => in_array($i['progressStatus'], ['Active', 'In Progress', 'Milestone Review'], true))),
                'internshipsCompleted' => count(array_filter($internships, static fn (array $i): bool => $i['progressStatus'] === 'Completed')),
                'collaborationsPending' => count(array_filter($collabs, static fn (array $c): bool => in_array($c['status'], ['Pending', 'Clarification Requested'], true))),
                'eventRequestsPending' => count(array_filter($events, static fn (array $e): bool => $e['request_status'] === 'Pending')),
                'eventRequestsClarification' => count(array_filter($events, static fn (array $e): bool => $e['request_status'] === 'Clarification Requested')),
                'eventRequestsAccepted' => count(array_filter($events, static fn (array $e): bool => $e['request_status'] === 'Accepted')),
                'pendingMemberVerifications' => $pendingMembers,
                'pendingCredentialReviews' => $pendingCreds,
            ],
            'pendingOpportunities' => array_slice($pendingOpps, 0, 6),
            'pendingTrainings' => array_slice($pendingTrns, 0, 4),
            'returnedPosts' => array_slice(array_merge($returnedOpps, $returnedTrns), 0, 5),
            'closingSoonOpportunities' => array_slice($closingSoon, 0, 5),
            'staleApplications' => array_slice($staleApps, 0, 6),
            'recentInternships' => array_slice($internships, 0, 5),
            'recentFacultyCollaborations' => array_slice($collabs, 0, 5),
            'eventRequestsAttention' => array_slice($events, 0, 5),
            'upcomingDeadlines' => self::getUpcomingDeadlines($pdo, $instId),
            'recentNotifications' => $notifs,
            'unreadNotificationsCount' => (int)$unreadStmt->fetchColumn(),
        ]);
    }

    public static function verificationQueue(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['institution'], true);
        $user = $ctx['user'];
        $instId = $user['institutionId'];
        $pdo = Database::connection();

        $rCountStmt = $pdo->prepare('SELECT COUNT(*) FROM roster_records WHERE institution_id = ?');
        $rCountStmt->execute([$instId]);
        $rosterConnected = (int)$rCountStmt->fetchColumn() > 0;

        $sStmt = $pdo->prepare(
            "SELECT u.*, sp.department, sp.program, sp.study_year, sp.enrollment_number
             FROM users u
             INNER JOIN student_profiles sp ON sp.user_id = u.id
             WHERE sp.institution_id = ? AND u.verification_status IN ('Pending verification','Needs correction')
             ORDER BY u.created_at ASC"
        );
        $sStmt->execute([$instId]);
        $students = $sStmt->fetchAll() ?: [];

        $fStmt = $pdo->prepare(
            "SELECT u.*, fp.department, fp.designation
             FROM users u
             INNER JOIN faculty_profiles fp ON fp.user_id = u.id
             WHERE fp.institution_id = ? AND u.verification_status IN ('Pending verification','Needs correction')
             ORDER BY u.created_at ASC"
        );
        $fStmt->execute([$instId]);
        $faculty = $fStmt->fetchAll() ?: [];

        $queue = [];
        foreach (array_merge($students, $faculty) as $row) {
            $item = [
                'id' => $row['id'],
                'role' => $row['role'],
                'fullName' => $row['full_name'],
                'email' => $row['email'],
                'phone' => $row['phone'],
                'institutionId' => $instId,
                'institutionName' => $user['institutionName'],
                'department' => $row['department'],
                'program' => $row['program'] ?? null,
                'studyYear' => $row['study_year'] ?? null,
                'enrollmentNumber' => $row['enrollment_number'] ?? null,
                'designation' => $row['designation'] ?? null,
                'verificationStatus' => $row['verification_status'],
                'createdAt' => $row['created_at'],
            ];
            $item['match'] = self::evaluateRosterMatch($pdo, $item, $instId);
            $queue[] = $item;
        }

        $histStmt = $pdo->prepare(
            "SELECT target_type AS targetType, target_name AS targetName, outcome, reason, decided_by_name AS decidedByName, decided_at AS decidedAt
             FROM verification_history
             WHERE institution_id = ? AND target_type IN ('student','faculty')
             ORDER BY decided_at DESC LIMIT 25"
        );
        $histStmt->execute([$instId]);

        Response::json(200, [
            'institute' => ['id' => $instId, 'name' => $user['institutionName']],
            'integration' => [
                'connected' => $rosterConnected,
                'message' => $rosterConnected
                    ? 'Institutional roster records are connected for matching clear affiliations.'
                    : 'No institutional roster integration is connected. Records are shown in the manual-review queue.',
            ],
            'queue' => $queue,
            'history' => $histStmt->fetchAll() ?: [],
        ]);
    }

    public static function verifyMember(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['institution'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $targetUserId = Validator::normalizeText($body['userId'] ?? '');
        $outcome = Validator::normalizeText($body['outcome'] ?? '');
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if ($targetUserId === '' || !in_array($outcome, ['Verified', 'Needs correction', 'Rejected'], true)) {
            Response::error(400, 'Provide a valid target account and decision.');
        }
        if ($outcome !== 'Verified' && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) when requesting correction or rejecting.');
        }

        Database::transaction(static function (PDO $db) use ($targetUserId, $outcome, $reason, $user, $request): void {
            $uStmt = $db->prepare("SELECT * FROM users WHERE id = ? AND role IN ('student','faculty') LIMIT 1 FOR UPDATE");
            $uStmt->execute([$targetUserId]);
            $target = $uStmt->fetch();
            if (!$target) {
                throw new HttpException(404, 'Student or faculty account not found.');
            }

            $instCheck = $target['role'] === 'student'
                ? $db->prepare('SELECT institution_id FROM student_profiles WHERE user_id = ? LIMIT 1')
                : $db->prepare('SELECT institution_id FROM faculty_profiles WHERE user_id = ? LIMIT 1');
            $instCheck->execute([$targetUserId]);
            $targetInstId = (string)$instCheck->fetchColumn();

            if ($targetInstId !== $user['institutionId']) {
                throw new HttpException(403, 'You can only verify students and faculty affiliated with your own institution.');
            }

            $db->prepare('UPDATE users SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
               ->execute([$outcome, $user['id'], $targetUserId]);

            $finalReason = $reason !== '' ? $reason : ('Reviewed by ' . $user['institutionName']);
            $db->prepare(
                'INSERT INTO verification_history (id, target_type, target_id, target_user_id, target_name, institution_id, outcome, reason, decided_by_user_id, decided_by_name, decided_by_role)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                Validator::generateId('vh'),
                $target['role'],
                $targetUserId,
                $targetUserId,
                $target['full_name'] ?: $target['email'],
                $user['institutionId'],
                $outcome,
                $finalReason,
                $user['id'],
                $user['institutionName'] . ' (' . $user['email'] . ')',
                'institution',
            ]);

            NotificationService::notify($db, $targetUserId, 'verification', "Affiliation status: {$outcome}", $finalReason, $target['role'], 'profile', $targetUserId);
            AuditLogger::log($db, $user['id'], 'institution', 'member.verified', 'user', $targetUserId, $finalReason, ['outcome' => $outcome], $request->ip);
        });

        Response::json(200, ['ok' => true, 'outcome' => $outcome, 'userId' => $targetUserId]);
    }

    public static function bulkVerifyMembers(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['institution'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $userIds = is_array($body['userIds'] ?? null) ? $body['userIds'] : [];
        if ($userIds === []) {
            Response::error(400, 'Select at least one roster-matched account.');
        }

        $verifiedIds = [];
        $skipped = [];

        Database::transaction(static function (PDO $db) use ($userIds, $user, &$verifiedIds, &$skipped, $request): void {
            foreach ($userIds as $uid) {
                $uStmt = $db->prepare("SELECT * FROM users WHERE id = ? AND role IN ('student','faculty') AND verification_status IN ('Pending verification','Needs correction') LIMIT 1 FOR UPDATE");
                $uStmt->execute([$uid]);
                $t = $uStmt->fetch();
                if (!$t) {
                    $skipped[] = ['id' => $uid, 'reason' => 'Not eligible.'];
                    continue;
                }
                if ($t['role'] === 'student') {
                    $p = $db->prepare('SELECT institution_id, department, enrollment_number FROM student_profiles WHERE user_id = ? LIMIT 1');
                } else {
                    $p = $db->prepare('SELECT institution_id, department, NULL AS enrollment_number FROM faculty_profiles WHERE user_id = ? LIMIT 1');
                }
                $p->execute([$uid]);
                $prof = $p->fetch();
                if (!$prof || $prof['institution_id'] !== $user['institutionId']) {
                    $skipped[] = ['id' => $uid, 'reason' => 'Outside your institution.'];
                    continue;
                }
                $match = self::evaluateRosterMatch($db, [
                    'role' => $t['role'],
                    'email' => $t['email'],
                    'fullName' => $t['full_name'],
                    'department' => $prof['department'],
                    'enrollmentNumber' => $prof['enrollment_number'],
                ], $user['institutionId']);

                if (!$match['canBulkVerify']) {
                    $skipped[] = ['id' => $uid, 'reason' => $match['reason']];
                    continue;
                }

                $db->prepare("UPDATE users SET verification_status = 'Verified', last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?")
                   ->execute([$user['id'], $uid]);
                $verifiedIds[] = $uid;
                NotificationService::notify($db, $uid, 'verification', 'Affiliation status: Verified', 'Bulk verified via institutional roster match.', $t['role'], 'overview', $uid);
                AuditLogger::log($db, $user['id'], 'institution', 'member.bulk_verified', 'user', $uid, 'Roster match', null, $request->ip);
            }
            if ($verifiedIds === []) {
                throw new HttpException(400, 'Bulk verification is only allowed for records matched against a connected institutional roster.');
            }
        });

        Response::json(200, ['ok' => true, 'verifiedIds' => $verifiedIds, 'skipped' => $skipped]);
    }

    public static function listPostsForReview(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];

        $oppsStmt = $pdo->prepare('SELECT * FROM opportunities WHERE institution_id = ? ORDER BY updated_at DESC');
        $oppsStmt->execute([$instId]);
        $opps = array_map(static fn (array $o): array => self::formatOpportunity($pdo, $o), $oppsStmt->fetchAll() ?: []);

        $trnsStmt = $pdo->prepare('SELECT * FROM trainings WHERE institution_id = ? ORDER BY updated_at DESC');
        $trnsStmt->execute([$instId]);
        $trns = array_map(static fn (array $t): array => self::formatTraining($pdo, $t), $trnsStmt->fetchAll() ?: []);

        $staffStmt = $pdo->prepare(
            "SELECT u.id, u.full_name AS fullName, u.email, isf.staff_designation AS staffDesignation
             FROM users u INNER JOIN institution_staff isf ON isf.user_id = u.id
             WHERE isf.institution_id = ? AND u.is_active = 1"
        );
        $staffStmt->execute([$instId]);
        $compStmt = $pdo->query("SELECT id, name FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC");

        Response::json(200, [
            'opportunities' => $opps,
            'trainings' => $trns,
            'staffMembers' => $staffStmt->fetchAll() ?: [],
            'verifiedCompanies' => $compStmt->fetchAll() ?: [],
        ]);
    }

    public static function assignOpportunity(Request $request, string $oppId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $instId = $ctx['institute']['id'];
        $body = $request->json();
        $reviewerId = Validator::normalizeText($body['reviewerUserId'] ?? $user['id']);

        Database::transaction(static function (PDO $db) use ($oppId, $instId, $reviewerId, $user, $request): void {
            $oppStmt = $db->prepare('SELECT * FROM opportunities WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
            $oppStmt->execute([$oppId, $instId]);
            $opp = $oppStmt->fetch();
            if (!$opp) {
                throw new HttpException(404, 'Opportunity not found for your institution.');
            }
            $sStmt = $db->prepare('SELECT u.id, u.full_name, u.email FROM users u INNER JOIN institution_staff isf ON isf.user_id = u.id WHERE u.id = ? AND isf.institution_id = ? AND u.is_active = 1 LIMIT 1');
            $sStmt->execute([$reviewerId, $instId]);
            $reviewer = $sStmt->fetch();
            if (!$reviewer) {
                throw new HttpException(400, 'Select an authorized staff member from your institution.');
            }
            $revName = $reviewer['full_name'] ?: $reviewer['email'];
            $db->prepare('UPDATE opportunities SET assigned_reviewer_user_id = ?, assigned_reviewer_name = ? WHERE id = ?')
               ->execute([$reviewer['id'], $revName, $oppId]);
            $db->prepare("INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, ?, 'institution', ?)")
               ->execute([Validator::generateId('osh'), $oppId, $opp['institution_approval_status'], $opp['status'], "Review assigned to {$revName}.", $user['id'], $user['fullName'] ?: $user['email']]);
            AuditLogger::log($db, $user['id'], 'institution', 'opportunity.assigned', 'opportunity', $oppId, "Assigned to {$revName}", null, $request->ip);
        });

        Response::json(200, ['message' => 'Reviewer assigned.']);
    }

    public static function reviewOpportunity(Request $request, string $oppId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $decision = Validator::normalizeText($body['decision'] ?? '');
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if (!in_array($decision, ['Approved', 'Returned', 'Rejected'], true)) {
            Response::error(400, 'Select Approved, Returned, or Rejected.');
        }
        if ($decision !== 'Approved' && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide feedback or rejection reason (at least 5 characters).');
        }

        Database::transaction(static function (PDO $db) use ($oppId, $user, $inst, $decision, $reason, $body, $request): void {
            $stmt = $db->prepare('SELECT * FROM opportunities WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$oppId, $inst['id']]);
            $opp = $stmt->fetch();
            if (!$opp) {
                throw new HttpException(404, 'Opportunity not found for your institution.');
            }

            $audience = OpportunityEvaluator::decodeJsonArray($opp['audience_json']);
            if ($decision === 'Approved' && isset($body['audience']) && is_array($body['audience'])) {
                $routed = array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', $body['audience']))));
                if ($routed === []) {
                    throw new HttpException(400, 'Select at least one intended audience (student or faculty) when approving.');
                }
                $audience = $routed;
            }

            $routingScope = $decision === 'Approved'
                ? self::normalizeRoutingScope($body['routingScope'] ?? OpportunityEvaluator::decodeJsonArray($opp['routing_scope_json'] ?? 'null'))
                : self::normalizeRoutingScope(OpportunityEvaluator::decodeJsonArray($opp['routing_scope_json'] ?? 'null'));

            $nextStatus = $opp['status'];
            if ($decision === 'Approved' && in_array($nextStatus, ['Draft', 'Paused', 'Withdrawn'], true)) {
                $nextStatus = 'Active';
            }
            $isActive = $decision === 'Approved' ? 1 : 0;
            $approvedAt = $decision === 'Approved' ? gmdate('Y-m-d H:i:s') : $opp['approved_at'];
            $revName = $user['fullName'] ?: $user['email'];

            $db->prepare(
                'UPDATE opportunities
                 SET institution_approval_status = ?, review_reason = ?, reviewed_by_user_id = ?, reviewed_by_name = ?,
                     assigned_reviewer_user_id = COALESCE(assigned_reviewer_user_id, ?),
                     assigned_reviewer_name = COALESCE(assigned_reviewer_name, ?),
                     approved_at = ?, audience_json = ?, routing_scope_json = ?, status = ?, is_active = ?
                 WHERE id = ?'
            )->execute([
                $decision, $reason ?: null, $user['id'], $revName, $user['id'], $revName,
                $approvedAt, json_encode($audience), json_encode($routingScope), $nextStatus, $isActive, $oppId,
            ]);

            $db->prepare("INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, ?, 'institution', ?)")
               ->execute([Validator::generateId('osh'), $oppId, $decision, $nextStatus, $reason ?: ('Reviewed by ' . $inst['name']), $user['id'], $revName]);

            NotificationService::notify($db, $opp['created_by_user_id'], 'opportunity_review', "Opportunity {$decision}: " . $opp['title'], $reason ?: ('Reviewed by ' . $inst['name']), 'company', 'opportunities', $oppId);
            AuditLogger::log($db, $user['id'], 'institution', 'opportunity.reviewed', 'opportunity', $oppId, $reason, ['decision' => $decision, 'audience' => $audience, 'routingScope' => $routingScope], $request->ip);
        });

        Response::json(200, ['message' => "Opportunity marked {$decision}."]);
    }

    public static function opportunityLifecycle(Request $request, string $oppId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if (!in_array($action, ['pause', 'resume', 'withdraw'], true)) {
            Response::error(400, 'Select pause, resume, or withdraw.');
        }
        if (($action === 'pause' || $action === 'withdraw') && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a recorded reason (at least 5 characters) when pausing or withdrawing.');
        }

        Database::transaction(static function (PDO $db) use ($oppId, $action, $reason, $user, $inst, $request): void {
            $stmt = $db->prepare('SELECT * FROM opportunities WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$oppId, $inst['id']]);
            $opp = $stmt->fetch();
            if (!$opp) {
                throw new HttpException(404, 'Opportunity not found for your institution.');
            }
            if ($opp['institution_approval_status'] !== 'Approved') {
                throw new HttpException(400, 'Only approved opportunities can be paused, resumed, or withdrawn.');
            }

            $nextStatus = $action === 'pause' ? 'Paused' : ($action === 'resume' ? 'Active' : 'Withdrawn');
            $isActive = $action === 'resume' ? 1 : 0;
            $revName = $user['fullName'] ?: $inst['name'];

            $db->prepare('UPDATE opportunities SET status = ?, is_active = ?, review_reason = COALESCE(NULLIF(?, ""), review_reason) WHERE id = ?')
               ->execute([$nextStatus, $isActive, $reason, $oppId]);
            $db->prepare("INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, ?, 'institution', ?)")
               ->execute([Validator::generateId('osh'), $oppId, $opp['institution_approval_status'], $nextStatus, $reason ?: "Institution {$action}d listing.", $user['id'], $revName]);

            NotificationService::notify($db, $opp['created_by_user_id'], 'opportunity_review', "Opportunity {$nextStatus} by {$inst['name']}: " . $opp['title'], $reason ?: "Status updated to {$nextStatus}.", 'company', 'opportunities', $oppId);
            AuditLogger::log($db, $user['id'], 'institution', 'opportunity.lifecycle_' . $action, 'opportunity', $oppId, $reason, null, $request->ip);
        });

        Response::json(200, ['message' => "Opportunity updated ({$action})."]);
    }

    public static function reviewTraining(Request $request, string $trainingId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $decision = Validator::normalizeText($body['decision'] ?? '');
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if (!in_array($decision, ['Approved', 'Returned', 'Rejected'], true)) {
            Response::error(400, 'Select Approved, Returned, or Rejected.');
        }
        if ($decision !== 'Approved' && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason when returning or rejecting.');
        }

        Database::transaction(static function (PDO $db) use ($trainingId, $user, $inst, $decision, $reason, $body, $request): void {
            $stmt = $db->prepare('SELECT * FROM trainings WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$trainingId, $inst['id']]);
            $tr = $stmt->fetch();
            if (!$tr) {
                throw new HttpException(404, 'Training program not found.');
            }
            $audience = OpportunityEvaluator::decodeJsonArray($tr['audience_json']);
            if ($decision === 'Approved' && isset($body['audience']) && is_array($body['audience'])) {
                $routed = array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', $body['audience']))));
                if ($routed !== []) $audience = $routed;
            }
            $routingScope = self::normalizeRoutingScope($body['routingScope'] ?? OpportunityEvaluator::decodeJsonArray($tr['routing_scope_json'] ?? 'null'));
            $isActive = $decision === 'Approved' ? 1 : 0;
            $revName = $user['fullName'] ?: $inst['name'];

            $db->prepare('UPDATE trainings SET institution_approval_status = ?, review_reason = ?, reviewed_by_user_id = ?, reviewed_by_name = ?, audience_json = ?, routing_scope_json = ?, is_active = ? WHERE id = ?')
               ->execute([$decision, $reason ?: null, $user['id'], $revName, json_encode($audience), json_encode($routingScope), $isActive, $trainingId]);

            NotificationService::notify($db, $tr['created_by_user_id'], 'training_review', "Training {$decision}: " . $tr['title'], $reason ?: ('Reviewed by ' . $inst['name']), 'company', 'trainings', $trainingId);
            AuditLogger::log($db, $user['id'], 'institution', 'training.reviewed', 'training', $trainingId, $reason, ['decision' => $decision], $request->ip);
        });

        Response::json(200, ['message' => "Training marked {$decision}."]);
    }

    public static function trainingLifecycle(Request $request, string $trainingId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if (!in_array($action, ['pause', 'resume', 'withdraw'], true)) {
            Response::error(400, 'Select pause, resume, or withdraw.');
        }
        if (($action === 'pause' || $action === 'withdraw') && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a recorded reason (at least 5 characters).');
        }

        Database::transaction(static function (PDO $db) use ($trainingId, $action, $reason, $user, $inst, $request): void {
            $stmt = $db->prepare('SELECT * FROM trainings WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$trainingId, $inst['id']]);
            $tr = $stmt->fetch();
            if (!$tr) {
                throw new HttpException(404, 'Training program not found.');
            }
            if ($action === 'resume' && $tr['institution_approval_status'] !== 'Approved') {
                throw new HttpException(400, 'Only approved trainings can be resumed.');
            }
            $isActive = $action === 'resume' ? 1 : 0;
            $progStatus = $action === 'withdraw' ? 'Cancelled' : ($action === 'resume' && $tr['program_status'] === 'Cancelled' ? 'Upcoming' : $tr['program_status']);
            $db->prepare('UPDATE trainings SET is_active = ?, program_status = ?, review_reason = COALESCE(NULLIF(?, ""), review_reason) WHERE id = ?')
               ->execute([$isActive, $progStatus, $reason, $trainingId]);

            NotificationService::notify($db, $tr['created_by_user_id'], 'training_review', "Training {$action}d by {$inst['name']}: " . $tr['title'], $reason ?: "Updated by {$inst['name']}.", 'company', 'trainings', $trainingId);
            AuditLogger::log($db, $user['id'], 'institution', 'training.lifecycle_' . $action, 'training', $trainingId, $reason, null, $request->ip);
        });

        Response::json(200, ['message' => "Training updated ({$action})."]);
    }

    public static function listApplications(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $apps = self::buildApplications($ctx['pdo'], $ctx['institute']['id']);
        $byStatus = [];
        $byCompany = [];
        $byDepartment = [];
        $byOpportunity = [];
        $staleCount = 0;

        foreach ($apps as $a) {
            $byStatus[$a['status']] = ($byStatus[$a['status']] ?? 0) + 1;
            $byCompany[$a['companyName']] = ($byCompany[$a['companyName']] ?? 0) + 1;
            $byDepartment[$a['department']] = ($byDepartment[$a['department']] ?? 0) + 1;
            $byOpportunity[$a['opportunityTitle']] = ($byOpportunity[$a['opportunityTitle']] ?? 0) + 1;
            if ($a['isStale']) $staleCount++;
        }

        Response::json(200, [
            'applications' => $apps,
            'summary' => [
                'total' => count($apps),
                'staleCount' => $staleCount,
                'byStatus' => $byStatus,
                'byCompany' => $byCompany,
                'byDepartment' => $byDepartment,
                'byOpportunity' => $byOpportunity,
            ],
        ]);
    }

    public static function followUpApplication(Request $request, string $appId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $note = Validator::normalizeText($body['note'] ?? '');
        if (mb_strlen($note) < 5) {
            Response::error(400, 'Provide a clear follow-up message (at least 5 characters).');
        }

        Database::transaction(static function (PDO $db) use ($appId, $note, $user, $inst, $request): void {
            $stmt = $db->prepare(
                'SELECT a.*, u.full_name AS student_name, o.title AS opp_title, o.created_by_user_id AS company_user_id
                 FROM applications a
                 INNER JOIN users u ON u.id = a.student_id
                 INNER JOIN opportunities o ON o.id = a.opportunity_id
                 WHERE a.id = ? AND a.institution_id = ? LIMIT 1 FOR UPDATE'
            );
            $stmt->execute([$appId, $inst['id']]);
            $app = $stmt->fetch();
            if (!$app) {
                throw new HttpException(404, 'Application not found for your institution.');
            }
            $logs = OpportunityEvaluator::decodeJsonArray($app['institute_follow_ups_json'] ?? '[]');
            $logs[] = [
                'id' => Validator::generateId('fup'),
                'note' => $note,
                'actorUserId' => $user['id'],
                'actorName' => $user['fullName'] ?: $inst['name'],
                'createdAt' => gmdate('c'),
            ];
            $db->prepare('UPDATE applications SET institute_follow_ups_json = ? WHERE id = ?')->execute([json_encode($logs), $appId]);

            $recStmt = $db->prepare('SELECT user_id FROM company_recruiters WHERE company_id = ?');
            $recStmt->execute([$app['company_id']]);
            $recipients = $recStmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
            if ($recipients === [] && !empty($app['company_user_id'])) {
                $recipients = [$app['company_user_id']];
            }
            NotificationService::notifyUsers(
                $db,
                $recipients,
                'application_followup',
                "Placement follow-up from {$inst['name']}: " . $app['opp_title'],
                "Regarding {$app['student_name']} (status: {$app['status']}): {$note}",
                'company',
                'applications',
                $appId
            );
            AuditLogger::log($db, $user['id'], 'institution', 'application.followup', 'application', $appId, $note, null, $request->ip);
        });

        Response::json(200, ['message' => 'Follow-up sent to the company recruiter.']);
    }

    public static function listInternships(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        Response::json(200, ['internships' => self::buildInternships($ctx['pdo'], $ctx['institute']['id'])]);
    }

    public static function createEventRequest(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $errors = [];

        $pdo = $ctx['pdo'];
        $compId = Validator::normalizeText($body['companyId'] ?? '');
        $cStmt = $pdo->prepare("SELECT id, name, created_by_user_id FROM companies WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
        $cStmt->execute([$compId]);
        $comp = $cStmt->fetch();
        if (!$comp) $errors['companyId'] = 'Select an active, verified company.';

        $evType = Validator::normalizeText($body['eventType'] ?? '');
        if (!in_array($evType, Catalog::EVENT_TYPES, true)) $errors['eventType'] = 'Select a valid event type.';

        $titleCheck = Validator::validateRoleTitle($body['title'] ?? '', 'Event title', 180);
        if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];
        $topicCheck = Validator::validateRoleTitle($body['topic'] ?? '', 'Event topic', 180);
        if (!$topicCheck['valid']) $errors['topic'] = $topicCheck['error'];
        $dateCheck = Validator::validateDate($body['eventDate'] ?? null, 'Proposed date', true);
        if (!$dateCheck['valid']) $errors['eventDate'] = $dateCheck['error'];
        $startTime = Validator::normalizeText($body['startTime'] ?? '');
        if ($startTime === '' || !preg_match('/^\d{2}:\d{2}/', $startTime)) $errors['startTime'] = 'Start time (HH:MM) is required.';
        $endTime = Validator::normalizeText($body['endTime'] ?? '');
        if ($endTime === '' || !preg_match('/^\d{2}:\d{2}/', $endTime)) {
            $errors['endTime'] = 'End time (HH:MM) is required.';
        } elseif ($startTime !== '' && substr($endTime, 0, 5) <= substr($startTime, 0, 5)) {
            $errors['endTime'] = 'End time must be after start time.';
        }
        $tzCheck = Validator::validateText($body['timezone'] ?? '', 'Time zone', 2, 60, true, true);
        if (!$tzCheck['valid']) $errors['timezone'] = $tzCheck['error'];
        $mode = Validator::normalizeText($body['deliveryMode'] ?? '');
        if (!in_array($mode, Catalog::DELIVERY_MODES, true)) $errors['deliveryMode'] = 'Select On-site, Remote, or Hybrid.';
        $venueCheck = Validator::validateText($body['venueOrAccess'] ?? '', 'Venue or online access details', 3, 500, true, true);
        if (!$venueCheck['valid']) $errors['venueOrAccess'] = $venueCheck['error'];
        $descCheck = Validator::validateText($body['description'] ?? '', 'Description', 15, 2000, true, true);
        if (!$descCheck['valid']) $errors['description'] = $descCheck['error'];
        $audText = Validator::validateText($body['intendedAudience'] ?? '', 'Intended audience details', 2, 160, true, true);
        if (!$audText['valid']) $errors['intendedAudience'] = $audText['error'];
        $expParticipants = $body['expectedParticipants'] ?? null;
        if ($expParticipants === null || $expParticipants === '' || !is_numeric($expParticipants) || (int)$expParticipants < 1) {
            $errors['expectedParticipants'] = 'Expected participant count must be a positive whole number.';
        }
        $coordName = Validator::validatePersonName($body['coordinatorName'] ?? ($user['fullName'] ?: ''), 'Coordinator name');
        if (!$coordName['valid']) $errors['coordinatorName'] = $coordName['error'];
        $coordEmail = Validator::validateEmail($body['coordinatorEmail'] ?? $user['email'], 'Coordinator email');
        if (!$coordEmail['valid']) $errors['coordinatorEmail'] = $coordEmail['error'];
        $coordPhone = Validator::validatePhone($body['coordinatorPhone'] ?? '', 'Coordinator phone');
        if (!$coordPhone['valid']) $errors['coordinatorPhone'] = $coordPhone['error'];

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted event request fields.', $errors);
        }

        $audienceRaw = is_array($body['audience'] ?? null) ? $body['audience'] : ['student'];
        $audience = array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', $audienceRaw))));
        if ($audience === []) $audience = ['student'];

        $evId = Validator::generateId('evt');
        Database::transaction(static function (PDO $db) use (
            $evId, $user, $inst, $comp, $evType, $titleCheck, $topicCheck, $dateCheck, $startTime, $endTime, $tzCheck,
            $mode, $venueCheck, $descCheck, $audText, $audience, $expParticipants, $coordName, $coordEmail, $coordPhone, $body, $request
        ): void {
            $db->prepare(
                "INSERT INTO event_requests
                 (id, institution_id, company_id, requested_by_user_id, event_type, title, topic,
                  event_date, start_time, end_time, timezone, delivery_mode, venue_or_access, description,
                  intended_audience, audience_json, expected_participants, capacity, registration_deadline,
                  facilities_required, coordinator_name, coordinator_email, coordinator_phone,
                  private_institution_notes, request_status, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 1)"
            )->execute([
                $evId,
                $inst['id'],
                $comp['id'],
                $user['id'],
                $evType,
                $titleCheck['value'],
                $topicCheck['value'],
                $dateCheck['value'],
                substr($startTime, 0, 5),
                substr($endTime, 0, 5),
                $tzCheck['value'],
                $mode,
                $venueCheck['value'],
                $descCheck['value'],
                $audText['value'],
                json_encode($audience),
                (int)$expParticipants,
                !empty($body['capacity']) ? (int)$body['capacity'] : null,
                !empty($body['registrationDeadline']) ? $body['registrationDeadline'] : null,
                Validator::normalizeText($body['facilitiesRequired'] ?? ''),
                $coordName['value'],
                $coordEmail['value'],
                $coordPhone['value'],
                Validator::normalizeText($body['privateInstitutionNotes'] ?? ''),
            ]);

            $db->prepare("INSERT INTO event_status_history (id, event_request_id, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, 'Pending', ?, ?, 'institution', ?)")
               ->execute([Validator::generateId('esh'), $evId, 'Event request sent by ' . $inst['name'] . '.', $user['id'], $user['fullName'] ?: $inst['name']]);

            if (!empty($comp['created_by_user_id'])) {
                NotificationService::notify($db, $comp['created_by_user_id'], 'event_request', 'New institution event request: ' . $titleCheck['value'], 'From ' . $inst['name'] . ' for ' . $dateCheck['value'], 'company', 'events', $evId);
            }
            AuditLogger::log($db, $user['id'], 'institution', 'event_request.created', 'event_request', $evId, null, null, $request->ip);
        });

        Response::json(201, ['message' => 'Event request sent to ' . $comp['name'] . '.', 'id' => $evId]);
    }

    public static function clarifyEventRequest(Request $request, string $evId): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $note = Validator::normalizeText($body['note'] ?? '');
        if (mb_strlen($note) < 5) {
            Response::error(400, 'Provide clarification details (at least 5 characters).');
        }

        Database::transaction(static function (PDO $db) use ($evId, $note, $body, $user, $inst, $request): void {
            $stmt = $db->prepare('SELECT er.*, c.created_by_user_id AS comp_user_id FROM event_requests er INNER JOIN companies c ON c.id = er.company_id WHERE er.id = ? AND er.institution_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$evId, $inst['id']]);
            $ev = $stmt->fetch();
            if (!$ev) {
                throw new HttpException(404, 'Event request not found.');
            }
            $eventDate = !empty($body['eventDate']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$body['eventDate']) ? (string)$body['eventDate'] : $ev['event_date'];
            $startTime = !empty($body['startTime']) && preg_match('/^\d{2}:\d{2}/', (string)$body['startTime']) ? substr((string)$body['startTime'], 0, 5) : $ev['start_time'];
            $endTime = !empty($body['endTime']) && preg_match('/^\d{2}:\d{2}/', (string)$body['endTime']) ? substr((string)$body['endTime'], 0, 5) : $ev['end_time'];
            $venue = !empty($body['venueOrAccess']) ? Validator::normalizeText($body['venueOrAccess']) : $ev['venue_or_access'];

            $db->prepare("UPDATE event_requests SET event_date = ?, start_time = ?, end_time = ?, venue_or_access = ?, request_status = 'Pending' WHERE id = ?")
               ->execute([$eventDate, $startTime, $endTime, $venue, $evId]);
            $db->prepare("INSERT INTO event_status_history (id, event_request_id, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, 'Pending', ?, ?, 'institution', ?)")
               ->execute([Validator::generateId('esh'), $evId, 'Clarification provided by ' . $inst['name'] . ': ' . $note, $user['id'], $user['fullName'] ?: $inst['name']]);

            if (!empty($ev['comp_user_id'])) {
                NotificationService::notify($db, $ev['comp_user_id'], 'event_request', 'Event clarification provided: ' . $ev['title'], $note, 'company', 'events', $evId);
            }
            AuditLogger::log($db, $user['id'], 'institution', 'event_request.clarified', 'event_request', $evId, $note, null, $request->ip);
        });

        Response::json(200, ['message' => 'Clarification sent to company and request returned to Pending.']);
    }

    public static function reports(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];

        $period = strtolower((string)($request->query['period'] ?? 'all'));
        $periodLabel = match ($period) {
            '7d' => 'Last 7 days',
            '30d' => 'Last 30 days',
            '90d' => 'Last 90 days',
            default => 'All recorded activity',
        };
        $cutoff = match ($period) {
            '7d' => time() - 7 * 86400,
            '30d' => time() - 30 * 86400,
            '90d' => time() - 90 * 86400,
            default => 0,
        };
        $companyId = (string)($request->query['companyId'] ?? '');
        $dept = strtolower(trim((string)($request->query['department'] ?? '')));
        $oppType = strtolower(trim((string)($request->query['type'] ?? '')));
        $status = strtolower(trim((string)($request->query['status'] ?? '')));

        $inPeriod = static function (?string $dt) use ($cutoff): bool {
            if ($cutoff === 0) return true;
            $ts = $dt ? strtotime($dt) : false;
            return $ts !== false && $ts >= $cutoff;
        };

        $oppsStmt = $pdo->prepare('SELECT * FROM opportunities WHERE institution_id = ?');
        $oppsStmt->execute([$instId]);
        $opps = [];
        $oppByApproval = ['Draft' => 0, 'Pending' => 0, 'Returned' => 0, 'Approved' => 0, 'Rejected' => 0];
        $oppByLifecycle = ['Draft' => 0, 'Active' => 0, 'Paused' => 0, 'Closed' => 0, 'Withdrawn' => 0, 'Expired' => 0];
        $oppByType = [];
        $skillDemand = [];
        $turnaroundHours = [];

        foreach ($oppsStmt->fetchAll() ?: [] as $row) {
            $o = self::formatOpportunity($pdo, $row);
            if (!$inPeriod($o['createdAt'] ?: $o['updatedAt'])) continue;
            if ($companyId !== '' && $o['companyId'] !== $companyId) continue;
            if ($oppType !== '' && strtolower($o['type']) !== $oppType) continue;
            if ($status !== '' && strtolower($o['institutionApprovalStatus']) !== $status && strtolower($o['effectiveStatus']) !== $status) continue;
            $opps[] = $o;
            if (isset($oppByApproval[$o['institutionApprovalStatus']])) $oppByApproval[$o['institutionApprovalStatus']]++;
            if (isset($oppByLifecycle[$o['effectiveStatus']])) $oppByLifecycle[$o['effectiveStatus']]++;
            $oppByType[$o['type']] = ($oppByType[$o['type']] ?? 0) + 1;

            foreach ($o['requiredSkills'] as $sk) {
                $k = trim((string)$sk);
                if ($k === '') continue;
                $skillDemand[$k] = $skillDemand[$k] ?? ['skill' => $k, 'requiredCount' => 0, 'preferredCount' => 0];
                $skillDemand[$k]['requiredCount']++;
            }
            foreach ($o['preferredSkills'] as $sk) {
                $k = trim((string)$sk);
                if ($k === '') continue;
                $skillDemand[$k] = $skillDemand[$k] ?? ['skill' => $k, 'requiredCount' => 0, 'preferredCount' => 0];
                $skillDemand[$k]['preferredCount']++;
            }
            foreach ($o['statusHistory'] as $h) {
                if (($h['actorRole'] ?? '') === 'institution') {
                    $t1 = strtotime((string)$o['createdAt']);
                    $t2 = strtotime((string)$h['createdAt']);
                    if ($t1 && $t2 && $t2 >= $t1) {
                        $turnaroundHours[] = ($t2 - $t1) / 3600;
                    }
                    break;
                }
            }
        }

        $apps = array_values(array_filter(self::buildApplications($pdo, $instId), static function (array $a) use ($inPeriod, $companyId, $dept, $oppType, $status): bool {
            if (!$inPeriod($a['submittedAt'] ?: $a['updatedAt'])) return false;
            if ($companyId !== '' && $a['companyId'] !== $companyId) return false;
            if ($dept !== '' && strtolower($a['department']) !== $dept) return false;
            if ($oppType !== '' && strtolower($a['opportunityType']) !== $oppType) return false;
            if ($status !== '' && strtolower($a['status']) !== $status) return false;
            return true;
        }));

        $byStatus = [];
        $byCompany = [];
        $byDept = [];
        $byOpp = [];
        $shortlisted = 0;
        $selected = 0;
        $rejected = 0;
        $pending = 0;

        foreach ($apps as $a) {
            $byStatus[$a['status']] = ($byStatus[$a['status']] ?? 0) + 1;
            $byCompany[$a['companyName']] = ($byCompany[$a['companyName']] ?? 0) + 1;
            $byDept[$a['department']] = ($byDept[$a['department']] ?? 0) + 1;
            $byOpp[$a['opportunityTitle']] = ($byOpp[$a['opportunityTitle']] ?? 0) + 1;
            if (in_array($a['status'], ['Shortlisted', 'Interview', 'Selected'], true)) $shortlisted++;
            if ($a['status'] === 'Selected') $selected++;
            if ($a['status'] === 'Rejected') $rejected++;
            if (in_array($a['status'], ['Applied', 'Under Review'], true)) $pending++;
        }

        $totalApps = count($apps);
        $selectionRate = $totalApps > 0
            ? ['value' => round(($selected / $totalApps) * 100, 1) . '%', 'definition' => 'Selected applications divided by total submitted applications matching active filters.', 'formula' => "({$selected} / {$totalApps}) * 100", 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'definition' => 'Selected applications divided by total submitted applications matching active filters.', 'formula' => 'selected_applications / total_applications * 100', 'period' => $periodLabel];

        $shortlistRate = $totalApps > 0
            ? ['value' => round(($shortlisted / $totalApps) * 100, 1) . '%', 'definition' => 'Applications reaching Shortlisted, Interview, or Selected divided by total applications.', 'formula' => "({$shortlisted} / {$totalApps}) * 100", 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'definition' => 'Applications reaching Shortlisted, Interview, or Selected divided by total applications.', 'formula' => 'shortlisted_or_beyond / total_applications * 100', 'period' => $periodLabel];

        $internships = array_values(array_filter(self::buildInternships($pdo, $instId), static function (array $i) use ($inPeriod, $companyId, $dept): bool {
            if (!$inPeriod($i['createdAt'] ?: $i['updatedAt'])) return false;
            if ($companyId !== '' && $i['companyId'] !== $companyId) return false;
            if ($dept !== '' && strtolower($i['department']) !== $dept) return false;
            return true;
        }));
        $intCounts = [];
        $intCompleted = 0;
        foreach ($internships as $i) {
            $intCounts[$i['progressStatus']] = ($intCounts[$i['progressStatus']] ?? 0) + 1;
            if ($i['progressStatus'] === 'Completed') $intCompleted++;
        }
        $intCompletionRate = count($internships) > 0
            ? ['value' => round(($intCompleted / count($internships)) * 100, 1) . '%', 'definition' => 'Completed internships divided by total recorded student internships.', 'formula' => "({$intCompleted} / " . count($internships) . ') * 100', 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'definition' => 'Completed internships divided by total recorded student internships.', 'formula' => 'completed_internships / total_internships * 100', 'period' => $periodLabel];

        $turnaround = count($turnaroundHours) > 0
            ? ['value' => round(array_sum($turnaroundHours) / count($turnaroundHours), 1) . ' hrs avg', 'reviewedCount' => count($turnaroundHours), 'pendingCount' => $oppByApproval['Pending'], 'definition' => 'Elapsed hours between submission and first recorded institutional review decision.', 'formula' => 'sum(review_hours) / ' . count($turnaroundHours) . ' reviewed post(s)', 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'reviewedCount' => 0, 'pendingCount' => $oppByApproval['Pending'], 'definition' => 'Elapsed hours between submission and first recorded institutional review decision.', 'formula' => 'sum(review_hours) / reviewed_posts_count', 'period' => $periodLabel];

        $colStmt = $pdo->prepare('SELECT status, COUNT(*) AS cnt FROM faculty_collaborations WHERE institution_id = ? GROUP BY status');
        $colStmt->execute([$instId]);
        $collaborations = $colStmt->fetchAll() ?: [];

        $evStmt = $pdo->prepare('SELECT request_status, COUNT(*) AS cnt FROM event_requests WHERE institution_id = ? GROUP BY request_status');
        $evStmt->execute([$instId]);
        $eventsByStatus = [];
        $eventsTotal = 0;
        foreach ($evStmt->fetchAll() ?: [] as $er) {
            $eventsByStatus[$er['request_status']] = (int)$er['cnt'];
            $eventsTotal += (int)$er['cnt'];
        }

        $skillList = array_values($skillDemand);
        usort($skillList, static fn (array $a, array $b): int => ($b['requiredCount'] + $b['preferredCount']) <=> ($a['requiredCount'] + $a['preferredCount']));

        Response::json(200, [
            'institutionId' => $instId,
            'filtersApplied' => ['period' => $period, 'periodLabel' => $periodLabel, 'companyId' => $companyId, 'department' => $dept, 'type' => $oppType, 'status' => $status],
            'opportunitiesTotal' => count($opps),
            'opportunitiesByApproval' => $oppByApproval,
            'opportunitiesByLifecycle' => $oppByLifecycle,
            'opportunitiesByType' => $oppByType,
            'reviewTurnaround' => $turnaround,
            'applicationsTotal' => $totalApps,
            'applicationsByStatus' => $byStatus,
            'applicationsByCompany' => $byCompany,
            'applicationsByDepartment' => $byDept,
            'applicationsByOpportunity' => $byOpp,
            'outcomeSummary' => ['shortlistedOrBeyond' => $shortlisted, 'selected' => $selected, 'rejected' => $rejected, 'pending' => $pending],
            'selectionRate' => $selectionRate,
            'shortlistRate' => $shortlistRate,
            'internshipsTotal' => count($internships),
            'internshipsByStatus' => array_map(static fn (string $k, int $v): array => ['progress_status' => $k, 'cnt' => $v], array_keys($intCounts), array_values($intCounts)),
            'internshipCompletionRate' => $intCompletionRate,
            'collaborationsByStatus' => $collaborations,
            'eventsTotal' => $eventsTotal,
            'eventsByStatus' => $eventsByStatus,
            'skillDemandTrends' => array_slice($skillList, 0, 15),
        ]);
    }

    public static function facultyActivities(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];

        $appStmt = $pdo->prepare(
            'SELECT fa.*, u.full_name AS facultyName, fp.department, fp.designation, o.title AS opportunityTitle, o.type AS opportunityType, o.company_name AS companyName
             FROM faculty_applications fa
             INNER JOIN users u ON u.id = fa.faculty_user_id
             INNER JOIN faculty_profiles fp ON fp.user_id = fa.faculty_user_id
             INNER JOIN opportunities o ON o.id = fa.opportunity_id
             WHERE fa.institution_id = ?
             ORDER BY fa.updated_at DESC'
        );
        $appStmt->execute([$instId]);

        $trnStmt = $pdo->prepare(
            "SELECT tr.*, u.full_name AS facultyName, fp.department, fp.designation, t.title AS trainingTitle, t.program_type AS programType, t.company_name AS companyName, t.start_date AS startDate, t.end_date AS endDate
             FROM training_registrations tr
             INNER JOIN users u ON u.id = tr.user_id
             INNER JOIN faculty_profiles fp ON fp.user_id = tr.user_id
             INNER JOIN trainings t ON t.id = tr.training_id
             WHERE tr.institution_id = ? AND tr.user_role = 'faculty'
             ORDER BY tr.updated_at DESC"
        );
        $trnStmt->execute([$instId]);

        $colStmt = $pdo->prepare(
            'SELECT fc.*, u.full_name AS facultyName, fp.department, fp.designation, c.name AS companyName
             FROM faculty_collaborations fc
             INNER JOIN users u ON u.id = fc.faculty_user_id
             INNER JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.institution_id = ?
             ORDER BY fc.updated_at DESC'
        );
        $colStmt->execute([$instId]);
        $collabs = $colStmt->fetchAll() ?: [];
        $chStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, created_at AS createdAt FROM collaboration_status_history WHERE collaboration_id = ? ORDER BY created_at ASC');
        foreach ($collabs as &$c) {
            $chStmt->execute([$c['id']]);
            $c['statusHistory'] = $chStmt->fetchAll() ?: [];
            $c['collaborationType'] = $c['collaboration_type'];
            $c['initiatedByRole'] = $c['initiated_by_role'];
            $c['proposedStartDate'] = $c['proposed_start_date'];
            $c['proposedEndDate'] = $c['proposed_end_date'];
        }
        unset($c);

        $engStmt = $pdo->prepare(
            'SELECT fe.*, u.full_name AS facultyName, fp.department, fp.designation, c.name AS companyName
             FROM faculty_engagements fe
             INNER JOIN users u ON u.id = fe.faculty_user_id
             INNER JOIN faculty_profiles fp ON fp.user_id = fe.faculty_user_id
             INNER JOIN companies c ON c.id = fe.company_id
             WHERE fe.institution_id = ?
             ORDER BY fe.updated_at DESC'
        );
        $engStmt->execute([$instId]);
        $engs = $engStmt->fetchAll() ?: [];
        $fbStmt = $pdo->prepare("SELECT id, author_role AS authorRole, author_name AS authorName, comment, created_at AS createdAt FROM faculty_engagement_feedback WHERE target_type = 'engagement' AND target_id = ? ORDER BY created_at ASC");
        foreach ($engs as &$e) {
            $fbStmt->execute([$e['id']]);
            $e['feedback'] = $fbStmt->fetchAll() ?: [];
            $e['engagementType'] = $e['engagement_type'];
            $e['progressStatus'] = $e['progress_status'];
        }
        unset($e);

        Response::json(200, [
            'institutionId' => $instId,
            'facultyApplications' => $appStmt->fetchAll() ?: [],
            'facultyTrainings' => $trnStmt->fetchAll() ?: [],
            'facultyCollaborations' => $collabs,
            'facultyEngagements' => $engs,
        ]);
    }

    public static function listCollaborations(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];

        $colStmt = $pdo->prepare(
            'SELECT fc.*, u.full_name AS facultyName, fp.department, fp.designation, c.name AS companyName
             FROM faculty_collaborations fc
             INNER JOIN users u ON u.id = fc.faculty_user_id
             INNER JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.institution_id = ?
             ORDER BY fc.updated_at DESC'
        );
        $colStmt->execute([$instId]);
        $collabs = $colStmt->fetchAll() ?: [];
        $chStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, created_at AS createdAt FROM collaboration_status_history WHERE collaboration_id = ? ORDER BY created_at ASC');
        foreach ($collabs as &$c) {
            $chStmt->execute([$c['id']]);
            $c['statusHistory'] = $chStmt->fetchAll() ?: [];
            $c['collaborationType'] = $c['collaboration_type'];
            $c['initiatedByRole'] = $c['initiated_by_role'];
            $c['proposedStartDate'] = $c['proposed_start_date'];
            $c['proposedEndDate'] = $c['proposed_end_date'];
        }
        unset($c);

        Response::json(200, ['collaborations' => $collabs]);
    }

    public static function listEventsAndCollaborations(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];

        $evStmt = $pdo->prepare(
            'SELECT er.*, c.name AS company_name
             FROM event_requests er
             INNER JOIN companies c ON c.id = er.company_id
             WHERE er.institution_id = ?
             ORDER BY er.updated_at DESC'
        );
        $evStmt->execute([$instId]);
        $repStmt = $pdo->prepare('SELECT name, title, expertise, experience, biography FROM event_representatives WHERE event_request_id = ? AND is_current = 1 LIMIT 1');
        $ehStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM event_status_history WHERE event_request_id = ? ORDER BY created_at ASC');

        $events = [];
        foreach ($evStmt->fetchAll() ?: [] as $er) {
            $repStmt->execute([$er['id']]);
            $ehStmt->execute([$er['id']]);
            $events[] = [
                'id' => $er['id'],
                'institutionId' => $er['institution_id'],
                'companyId' => $er['company_id'],
                'companyName' => $er['company_name'],
                'eventType' => $er['event_type'],
                'title' => $er['title'],
                'topic' => $er['topic'],
                'eventDate' => $er['event_date'],
                'startTime' => $er['start_time'],
                'endTime' => $er['end_time'],
                'timezone' => $er['timezone'],
                'deliveryMode' => $er['delivery_mode'],
                'venueOrAccess' => $er['venue_or_access'],
                'description' => $er['description'],
                'intendedAudience' => $er['intended_audience'],
                'audience' => OpportunityEvaluator::decodeJsonArray($er['audience_json'] ?? '[]'),
                'expectedParticipants' => $er['expected_participants'] !== null ? (int)$er['expected_participants'] : null,
                'capacity' => $er['capacity'] !== null ? (int)$er['capacity'] : null,
                'registrationDeadline' => $er['registration_deadline'],
                'facilitiesRequired' => $er['facilities_required'],
                'coordinatorName' => $er['coordinator_name'],
                'coordinatorEmail' => $er['coordinator_email'],
                'coordinatorPhone' => $er['coordinator_phone'],
                'privateInstitutionNotes' => $er['private_institution_notes'],
                'requestStatus' => $er['request_status'],
                'companyResponseNote' => $er['company_response_note'],
                'respondedAt' => $er['responded_at'],
                'representativeInfo' => $repStmt->fetch() ?: null,
                'statusHistory' => $ehStmt->fetchAll() ?: [],
                'createdAt' => $er['created_at'],
                'updatedAt' => $er['updated_at'],
            ];
        }

        $colStmt = $pdo->prepare(
            'SELECT fc.*, u.full_name AS facultyName, fp.department, fp.designation, c.name AS companyName
             FROM faculty_collaborations fc
             INNER JOIN users u ON u.id = fc.faculty_user_id
             INNER JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.institution_id = ?
             ORDER BY fc.updated_at DESC'
        );
        $colStmt->execute([$instId]);

        $compStmt = $pdo->query("SELECT id, name, industry, location FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC");

        Response::json(200, [
            'events' => $events,
            'collaborations' => $colStmt->fetchAll() ?: [],
            'verifiedCompanies' => $compStmt->fetchAll() ?: [],
        ]);
    }

    public static function listStudentCredentials(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];

        $docs = $pdo->prepare(
            "SELECT sd.*, u.full_name AS student_name, sp.enrollment_number
             FROM student_documents sd
             INNER JOIN users u ON u.id = sd.student_id
             INNER JOIN student_profiles sp ON sp.user_id = sd.student_id
             WHERE sd.institution_id = ? AND sd.status IN ('Verification Pending','Action Required')
             ORDER BY sd.uploaded_at ASC"
        );
        $docs->execute([$instId]);

        $skills = $pdo->prepare(
            "SELECT ss.*, u.full_name AS student_name, sp.enrollment_number
             FROM student_skills ss
             INNER JOIN users u ON u.id = ss.student_id
             INNER JOIN student_profiles sp ON sp.user_id = ss.student_id
             WHERE ss.institution_id = ? AND ss.verification_status IN ('Verification Pending','Action Required')
             ORDER BY ss.created_at ASC"
        );
        $skills->execute([$instId]);

        Response::json(200, [
            'documents' => $docs->fetchAll() ?: [],
            'skills' => $skills->fetchAll() ?: [],
        ]);
    }

    public static function downloadStudentCredentialFile(Request $request, string $kind, string $id): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $instId = $ctx['institute']['id'];
        $pdo = $ctx['pdo'];
        $download = ($request->query['download'] ?? '') === '1';

        if ($kind === 'document') {
            $stmt = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? AND institution_id = ? LIMIT 1');
            $stmt->execute([$id, $instId]);
            $rec = $stmt->fetch();
            if (!$rec) Response::error(404, 'Document not found for your institution.');
            UploadSecurity::streamProtectedFile($rec['student_id'], $rec['stored_name'], $rec['file_name'], $rec['mime_type'], $download);
        }

        $stmt = $pdo->prepare('SELECT * FROM student_skills WHERE id = ? AND institution_id = ? LIMIT 1');
        $stmt->execute([$id, $instId]);
        $rec = $stmt->fetch();
        if (!$rec) Response::error(404, 'Skill certificate not found for your institution.');
        UploadSecurity::streamProtectedFile($rec['student_id'], $rec['certificate_stored_name'], $rec['certificate_file_name'], $rec['certificate_mime_type'], $download);
    }

    public static function reviewStudentCredential(Request $request): never
    {
        $ctx = self::requireVerifiedInstituteContext($request);
        $user = $ctx['user'];
        $inst = $ctx['institute'];
        $body = $request->json();
        $kind = strtolower(Validator::normalizeText($body['kind'] ?? ''));
        $id = Validator::normalizeText($body['id'] ?? '');
        $outcome = Validator::normalizeText($body['outcome'] ?? '');
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if (!in_array($kind, ['document', 'skill'], true) || $id === '') {
            Response::error(400, 'Select a valid document or skill certificate.');
        }
        if (!in_array($outcome, ['Verified', 'Action Required'], true)) {
            Response::error(400, 'Select Verified or Action Required.');
        }
        if ($outcome === 'Action Required' && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear explanation (at least 5 characters) when requesting action.');
        }

        Database::transaction(static function (PDO $db) use ($kind, $id, $outcome, $reason, $user, $inst, $request): void {
            if ($kind === 'document') {
                $stmt = $db->prepare('SELECT * FROM student_documents WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
                $stmt->execute([$id, $inst['id']]);
                $rec = $stmt->fetch();
                if (!$rec) throw new HttpException(404, 'Document not found for your institution.');
                $db->prepare('UPDATE student_documents SET status = ?, action_reason = ?, reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?')
                   ->execute([$outcome, $outcome === 'Verified' ? null : $reason, $user['id'], $id]);
                NotificationService::notify($db, $rec['student_id'], 'document', "Document {$outcome}: " . $rec['title'], $reason ?: ('Reviewed by ' . $inst['name']), 'student', 'profile', $id);
                AuditLogger::log($db, $user['id'], 'institution', 'student_document.reviewed', 'student_document', $id, $reason, ['outcome' => $outcome], $request->ip);
                return;
            }

            $stmt = $db->prepare('SELECT * FROM student_skills WHERE id = ? AND institution_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$id, $inst['id']]);
            $rec = $stmt->fetch();
            if (!$rec) throw new HttpException(404, 'Skill certificate not found for your institution.');
            $db->prepare('UPDATE student_skills SET verification_status = ?, action_reason = ?, reviewed_by_user_id = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?')
               ->execute([$outcome, $outcome === 'Verified' ? null : $reason, $user['id'], $id]);
            NotificationService::notify($db, $rec['student_id'], 'certificate', "Skill certificate {$outcome}: " . $rec['skill_name'], $reason ?: ('Reviewed by ' . $inst['name']), 'student', 'skills', $id);
            AuditLogger::log($db, $user['id'], 'institution', 'student_skill.reviewed', 'student_skill', $id, $reason, ['outcome' => $outcome], $request->ip);
        });

        Response::json(200, ['message' => "Updated to {$outcome}."]);
    }
}
