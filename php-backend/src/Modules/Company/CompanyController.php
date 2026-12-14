<?php

declare(strict_types=1);

namespace Portal\Modules\Company;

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

final class CompanyController
{
    private static function fetchCompanyRow(PDO $pdo, string $companyId): ?array
    {
        $stmt = $pdo->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
        $stmt->execute([$companyId]);
        return $stmt->fetch() ?: null;
    }

    private static function formatCompanyProfile(PDO $pdo, array $user): array
    {
        $company = self::fetchCompanyRow($pdo, (string)$user['companyId']);
        $hStmt = $pdo->prepare(
            "SELECT outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole, decided_at AS decidedAt
             FROM verification_history
             WHERE target_type = 'company' AND target_id = ?
             ORDER BY decided_at DESC LIMIT 15"
        );
        $hStmt->execute([$user['companyId']]);

        return [
            'company' => [
                'id' => $company['id'] ?? $user['companyId'],
                'name' => $company['name'] ?? ($user['companyName'] ?? ''),
                'officialEmail' => $company['official_email'] ?? ($user['email'] ?? ''),
                'businessDetails' => $company['business_details'] ?? ($user['businessDetails'] ?? ''),
                'industry' => $company['industry'] ?? ($user['industry'] ?? ''),
                'location' => $company['location'] ?? ($user['location'] ?? ''),
                'website' => $company['website'] ?? ($user['website'] ?? ''),
                'verificationStatus' => $company['verification_status'] ?? $user['verificationStatus'],
                'isActive' => isset($company['is_active']) ? ((int)$company['is_active'] === 1) : true,
                'createdAt' => $company['created_at'] ?? null,
                'updatedAt' => $company['updated_at'] ?? null,
            ],
            'recruiter' => [
                'userId' => $user['id'],
                'email' => $user['email'],
                'recruiterName' => $user['recruiterName'] ?? '',
                'recruiterRole' => $user['recruiterRole'] ?? '',
                'recruiterPhone' => $user['recruiterPhone'] ?? '',
            ],
            'verificationHistory' => $hStmt->fetchAll() ?: [],
            'sharingDisclosure' => [
                'sharedWithInstitutions' => [
                    'Company name, official contact email, industry, location, website, and business overview',
                    'Recruiter name, role, and submitted opportunities, training programs, event responses, and collaboration requests',
                ],
                'sharedWithApplicants' => [
                    'Company name, industry, location, website, and opportunity/training details after institutional approval',
                    'Authorized company contact or assigned event representative professional bio',
                ],
                'keptPrivate' => [
                    'Password and session credentials',
                    'Applications, candidates, and reports belonging to other companies',
                    'Student documents not shared with your company applications',
                ],
            ],
        ];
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
        $history = $hStmt->fetchAll() ?: [];

        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($opp['deadline'] ?? null);
        $effectiveStatus = ($opp['status'] === 'Active' && $deadlinePassed) ? 'Expired' : $opp['status'];

        return [
            'id' => $opp['id'],
            'companyId' => $opp['company_id'],
            'companyName' => $opp['company_name'],
            'institutionId' => $opp['institution_id'],
            'institutionName' => $opp['institution_name'] ?? '',
            'title' => $opp['title'],
            'type' => $opp['type'],
            'description' => $opp['description'],
            'companyContact' => $opp['company_contact'] ?? '',
            'audience' => OpportunityEvaluator::decodeJsonArray($opp['audience_json'] ?? '[]'),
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
            'status' => $opp['status'],
            'effectiveStatus' => $effectiveStatus,
            'deadlinePassed' => $deadlinePassed,
            'isActive' => (int)$opp['is_active'] === 1,
            'studentApplicationCount' => $studentAppCount,
            'facultyApplicationCount' => $facultyAppCount,
            'applicationCount' => $studentAppCount + $facultyAppCount,
            'statusHistory' => $history,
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
        $priceDisplay = $isPaid ? ($currency . ' ' . number_format((float)$tr['price'], 2)) : 'Free';

        return [
            'id' => $tr['id'],
            'companyId' => $tr['company_id'],
            'companyName' => $tr['company_name'],
            'institutionId' => $tr['institution_id'],
            'institutionName' => $tr['institution_name'] ?? '',
            'title' => $tr['title'],
            'programType' => $tr['program_type'] ?? 'Training / Certification',
            'description' => $tr['description'],
            'topics' => OpportunityEvaluator::decodeJsonArray($tr['topics_json'] ?? '[]'),
            'audience' => OpportunityEvaluator::decodeJsonArray($tr['audience_json'] ?? '[]'),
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
            'isFull' => $capacity !== null && $seatsRemaining <= 0,
            'deadlinePassed' => OpportunityEvaluator::isDeadlinePassed($tr['registration_deadline'] ?? null),
            'isPaid' => $isPaid,
            'price' => (float)$tr['price'],
            'currency' => $currency,
            'priceDisplay' => $priceDisplay,
            'feeIncludes' => $tr['fee_includes'] ?? '',
            'paymentTerms' => $tr['payment_terms'] ?? '',
            'cancellationTerms' => $tr['cancellation_terms'] ?? '',
            'programStatus' => $tr['program_status'],
            'institutionApprovalStatus' => $tr['institution_approval_status'],
            'reviewReason' => $tr['review_reason'],
            'isActive' => (int)$tr['is_active'] === 1,
            'createdAt' => $tr['created_at'],
            'updatedAt' => $tr['updated_at'],
        ];
    }

    private static function formatEvent(PDO $pdo, array $ev): array
    {
        $repStmt = $pdo->prepare('SELECT name, title, expertise, experience, biography FROM event_representatives WHERE event_request_id = ? AND is_current = 1 LIMIT 1');
        $repStmt->execute([$ev['id']]);
        $rep = $repStmt->fetch() ?: null;

        $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM event_registrations WHERE event_request_id = ? AND status <> 'Cancelled'");
        $cntStmt->execute([$ev['id']]);

        $hStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM event_status_history WHERE event_request_id = ? ORDER BY created_at ASC');
        $hStmt->execute([$ev['id']]);

        return [
            'id' => $ev['id'],
            'institutionId' => $ev['institution_id'],
            'institutionName' => $ev['institution_name'] ?? '',
            'companyId' => $ev['company_id'],
            'eventType' => $ev['event_type'],
            'title' => $ev['title'],
            'topic' => $ev['topic'],
            'eventDate' => $ev['event_date'],
            'startTime' => $ev['start_time'],
            'endTime' => $ev['end_time'] ?? '',
            'timezone' => $ev['timezone'],
            'deliveryMode' => $ev['delivery_mode'],
            'venueOrAccess' => $ev['venue_or_access'],
            'description' => $ev['description'],
            'intendedAudience' => $ev['intended_audience'],
            'audience' => OpportunityEvaluator::decodeJsonArray($ev['audience_json'] ?? '[]'),
            'expectedParticipants' => $ev['expected_participants'] !== null ? (int)$ev['expected_participants'] : null,
            'capacity' => $ev['capacity'] !== null ? (int)$ev['capacity'] : null,
            'registrationDeadline' => $ev['registration_deadline'],
            'facilitiesRequired' => $ev['facilities_required'] ?? '',
            'coordinatorName' => $ev['coordinator_name'],
            'coordinatorEmail' => $ev['coordinator_email'],
            'coordinatorPhone' => $ev['coordinator_phone'],
            'requestStatus' => $ev['request_status'],
            'companyResponseNote' => $ev['company_response_note'] ?? '',
            'respondedAt' => $ev['responded_at'],
            'representativeInfo' => $rep,
            'registeredCount' => (int)$cntStmt->fetchColumn(),
            'statusHistory' => $hStmt->fetchAll() ?: [],
            'createdAt' => $ev['created_at'],
            'updatedAt' => $ev['updated_at'],
        ];
    }

    private static function buildCompanyApplications(PDO $pdo, string $companyId, string $oppFilter = '', string $statusFilter = '', string $typeFilter = ''): array
    {
        $out = [];
        if ($typeFilter === '' || $typeFilter === 'student') {
            $sql = 'SELECT a.*, u.full_name, u.email, sp.department, sp.program, sp.study_year, sp.cgpa, sp.headline,
                           o.title AS opp_title, o.type AS opp_type, o.required_skills_json, o.preferred_skills_json, o.eligibility_json, o.required_documents_json,
                           i.name AS institution_name
                    FROM applications a
                    INNER JOIN users u ON u.id = a.student_id
                    INNER JOIN student_profiles sp ON sp.user_id = a.student_id
                    INNER JOIN opportunities o ON o.id = a.opportunity_id
                    INNER JOIN institutes i ON i.id = a.institution_id
                    WHERE a.company_id = ?';
            $params = [$companyId];
            if ($oppFilter !== '') {
                $sql .= ' AND a.opportunity_id = ?';
                $params[] = $oppFilter;
            }
            if ($statusFilter !== '') {
                $sql .= ' AND LOWER(a.status) = ?';
                $params[] = strtolower($statusFilter);
            }
            $sql .= ' ORDER BY a.updated_at DESC';
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);

            $skStmt = $pdo->prepare('SELECT skill_name, verification_status FROM student_skills WHERE student_id = ?');
            $docStmt = $pdo->prepare('SELECT id, document_type, title, file_name, status FROM student_documents WHERE student_id = ?');
            $ashStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM application_status_history WHERE application_id = ? ORDER BY created_at ASC');
            $intStmt = $pdo->prepare('SELECT id, progress_status FROM internships WHERE application_id = ? LIMIT 1');

            foreach ($stmt->fetchAll() ?: [] as $a) {
                $skStmt->execute([$a['student_id']]);
                $skills = $skStmt->fetchAll() ?: [];
                $docStmt->execute([$a['student_id']]);
                $allDocs = $docStmt->fetchAll() ?: [];
                $sharedIds = OpportunityEvaluator::decodeJsonArray($a['shared_document_ids_json'] ?? '[]');
                $sharedDocs = array_values(array_filter($allDocs, static fn (array $d): bool => in_array($d['id'], $sharedIds, true)));

                $eval = OpportunityEvaluator::evaluateForStudent(
                    [
                        'id' => $a['opportunity_id'],
                        'company_id' => $a['company_id'],
                        'company_name' => '',
                        'institution_id' => $a['institution_id'],
                        'title' => $a['opp_title'],
                        'type' => $a['opp_type'],
                        'description' => '',
                        'audience_json' => '["student"]',
                        'required_skills_json' => $a['required_skills_json'],
                        'preferred_skills_json' => $a['preferred_skills_json'],
                        'eligibility_json' => $a['eligibility_json'],
                        'required_documents_json' => $a['required_documents_json'],
                        'delivery_mode' => '',
                        'location' => '',
                        'duration' => '',
                        'stipend_or_salary' => '',
                        'start_date' => null,
                        'deadline' => null,
                        'institution_approval_status' => 'Approved',
                        'status' => 'Active',
                        'is_active' => 1,
                        'approved_at' => null,
                        'created_at' => null,
                    ],
                    [
                        'verificationStatus' => 'Verified',
                        'institutionName' => $a['institution_name'],
                        'department' => $a['department'],
                        'program' => $a['program'],
                        'studyYear' => $a['study_year'],
                    ],
                    ['cgpa' => $a['cgpa']],
                    $skills,
                    $sharedDocs !== [] ? $sharedDocs : $allDocs,
                    null
                );

                $ashStmt->execute([$a['id']]);
                $intStmt->execute([$a['id']]);
                $linked = $intStmt->fetch() ?: null;

                $out[] = [
                    'id' => $a['id'],
                    'applicantType' => 'student',
                    'opportunityId' => $a['opportunity_id'],
                    'opportunityTitle' => $a['opp_title'],
                    'opportunityType' => $a['opp_type'],
                    'institutionId' => $a['institution_id'],
                    'institutionName' => $a['institution_name'],
                    'candidate' => [
                        'id' => $a['student_id'],
                        'fullName' => $a['full_name'],
                        'email' => $a['email'],
                        'department' => $a['department'],
                        'program' => $a['program'],
                        'studyYear' => $a['study_year'],
                        'cgpa' => $a['cgpa'],
                        'headline' => $a['headline'] ?? '',
                        'skills' => array_map(static fn (array $s): array => [
                            'skillName' => $s['skill_name'],
                            'verificationStatus' => $s['verification_status'],
                        ], $skills),
                    ],
                    'coverNote' => $a['cover_note'] ?? '',
                    'sharedDocuments' => array_map(static fn (array $d): array => [
                        'id' => $d['id'],
                        'documentType' => $d['document_type'],
                        'title' => $d['title'],
                        'fileName' => $d['file_name'],
                        'status' => $d['status'],
                    ], $sharedDocs),
                    'eligibilityAssessment' => $eval['eligibilityAssessment'],
                    'skillMatch' => $eval['skillMatch'],
                    'status' => $a['status'],
                    'interviewStage' => $a['interview_stage'] ?? '',
                    'interviewDate' => $a['interview_date'] ?? null,
                    'interviewNotes' => $a['interview_notes'] ?? '',
                    'statusHistory' => $ashStmt->fetchAll() ?: [],
                    'linkedEngagement' => $linked ? ['id' => $linked['id'], 'kind' => 'internship', 'progressStatus' => $linked['progress_status']] : null,
                    'submittedAt' => $a['submitted_at'],
                    'updatedAt' => $a['updated_at'],
                ];
            }
        }

        if ($typeFilter === '' || $typeFilter === 'faculty') {
            $sql = 'SELECT fa.*, u.full_name, u.email,
                           CASE WHEN fp.share_contact_with_partners = 1 THEN u.phone ELSE NULL END AS shared_phone,
                           fp.department, fp.designation, fp.expertise, fp.subjects_technologies_json,
                           o.title AS opp_title, o.type AS opp_type, o.required_skills_json, o.eligibility_json,
                           i.name AS institution_name
                    FROM faculty_applications fa
                    INNER JOIN users u ON u.id = fa.faculty_user_id
                    INNER JOIN faculty_profiles fp ON fp.user_id = fa.faculty_user_id
                    INNER JOIN opportunities o ON o.id = fa.opportunity_id
                    INNER JOIN institutes i ON i.id = fa.institution_id
                    WHERE fa.company_id = ?';
            $params = [$companyId];
            if ($oppFilter !== '') {
                $sql .= ' AND fa.opportunity_id = ?';
                $params[] = $oppFilter;
            }
            if ($statusFilter !== '') {
                $sql .= ' AND LOWER(fa.status) = ?';
                $params[] = strtolower($statusFilter);
            }
            $sql .= ' ORDER BY fa.updated_at DESC';
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);

            $fashStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM faculty_application_status_history WHERE application_id = ? ORDER BY created_at ASC');
            $fengStmt = $pdo->prepare('SELECT id, progress_status FROM faculty_engagements WHERE faculty_application_id = ? LIMIT 1');

            foreach ($stmt->fetchAll() ?: [] as $fa) {
                $fashStmt->execute([$fa['id']]);
                $fengStmt->execute([$fa['id']]);
                $linked = $fengStmt->fetch() ?: null;
                $subjects = OpportunityEvaluator::decodeJsonArray($fa['subjects_technologies_json'] ?? '[]');
                $reqSkills = OpportunityEvaluator::decodeJsonArray($fa['required_skills_json'] ?? '[]');
                $matched = [];
                $missing = [];
                foreach ($reqSkills as $sk) {
                    $hit = in_array(strtolower((string)$sk), array_map('strtolower', $subjects), true) ||
                           str_contains(strtolower((string)($fa['expertise'] ?? '')), strtolower((string)$sk));
                    if ($hit) $matched[] = $sk;
                    else $missing[] = $sk;
                }

                $out[] = [
                    'id' => $fa['id'],
                    'applicantType' => 'faculty',
                    'opportunityId' => $fa['opportunity_id'],
                    'opportunityTitle' => $fa['opp_title'],
                    'opportunityType' => $fa['opp_type'],
                    'institutionId' => $fa['institution_id'],
                    'institutionName' => $fa['institution_name'],
                    'candidate' => [
                        'id' => $fa['faculty_user_id'],
                        'fullName' => $fa['full_name'],
                        'email' => $fa['email'],
                        'sharedPhone' => $fa['shared_phone'],
                        'department' => $fa['department'],
                        'designation' => $fa['designation'],
                        'expertise' => $fa['expertise'] ?? '',
                        'subjectsTechnologies' => $subjects,
                    ],
                    'coverNote' => $fa['cover_note'] ?? '',
                    'proposedContribution' => $fa['proposed_contribution'] ?? '',
                    'sharedDocuments' => [],
                    'eligibilityAssessment' => ['status' => 'Eligible', 'checks' => [['criterion' => 'Institutional verification', 'status' => 'met', 'detail' => 'Verified faculty.']]],
                    'skillMatch' => [
                        'matchedVerifiedRequired' => $matched,
                        'matchedUnverifiedRequired' => [],
                        'missingRequired' => $missing,
                        'matchedPreferred' => [],
                        'missingPreferred' => [],
                        'summary' => count($reqSkills) > 0 ? count($matched) . ' of ' . count($reqSkills) . ' required expertise area(s) matched.' : 'No specific expertise tags required.',
                    ],
                    'status' => $fa['status'],
                    'interviewStage' => $fa['interview_stage'] ?? '',
                    'interviewDate' => $fa['interview_date'] ?? null,
                    'interviewNotes' => $fa['interview_notes'] ?? '',
                    'statusHistory' => $fashStmt->fetchAll() ?: [],
                    'linkedEngagement' => $linked ? ['id' => $linked['id'], 'kind' => 'faculty_engagement', 'progressStatus' => $linked['progress_status']] : null,
                    'submittedAt' => $fa['submitted_at'],
                    'updatedAt' => $fa['updated_at'],
                ];
            }
        }

        usort($out, static fn (array $a, array $b): int => strtotime((string)$b['updatedAt']) <=> strtotime((string)$a['updatedAt']));
        return $out;
    }

    public static function overview(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], false);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $isVerified = $user['verificationStatus'] === 'Verified';

        $institutes = $pdo->query("SELECT id, name FROM institutes WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC")->fetchAll() ?: [];

        $facStmt = $pdo->query(
            "SELECT u.id, u.full_name AS fullName, fp.institution_id AS institutionId, i.name AS institutionName,
                    fp.department, fp.designation, fp.expertise, fp.subjects_technologies_json, fp.collaboration_interests_json
             FROM users u
             INNER JOIN faculty_profiles fp ON fp.user_id = u.id
             INNER JOIN institutes i ON i.id = fp.institution_id
             WHERE u.role = 'faculty' AND u.verification_status = 'Verified' AND u.is_active = 1
             ORDER BY u.full_name ASC"
        );
        $verifiedFaculty = array_map(static function (array $f): array {
            $f['subjectsTechnologies'] = OpportunityEvaluator::decodeJsonArray($f['subjects_technologies_json'] ?? '[]');
            $f['collaborationInterests'] = OpportunityEvaluator::decodeJsonArray($f['collaboration_interests_json'] ?? '[]');
            unset($f['subjects_technologies_json'], $f['collaboration_interests_json']);
            return $f;
        }, $facStmt->fetchAll() ?: []);

        $oppStmt = $pdo->prepare('SELECT o.*, i.name AS institution_name FROM opportunities o INNER JOIN institutes i ON i.id = o.institution_id WHERE o.company_id = ? ORDER BY o.updated_at DESC');
        $oppStmt->execute([$user['companyId']]);
        $opportunities = array_map(static fn (array $o): array => self::formatOpportunity($pdo, $o), $oppStmt->fetchAll() ?: []);

        $trnStmt = $pdo->prepare('SELECT t.*, i.name AS institution_name FROM trainings t INNER JOIN institutes i ON i.id = t.institution_id WHERE t.company_id = ? ORDER BY t.updated_at DESC');
        $trnStmt->execute([$user['companyId']]);
        $trainings = array_map(static fn (array $t): array => self::formatTraining($pdo, $t), $trnStmt->fetchAll() ?: []);

        $evStmt = $pdo->prepare('SELECT er.*, i.name AS institution_name FROM event_requests er INNER JOIN institutes i ON i.id = er.institution_id WHERE er.company_id = ? ORDER BY er.updated_at DESC');
        $evStmt->execute([$user['companyId']]);
        $eventRequests = array_map(static fn (array $e): array => self::formatEvent($pdo, $e), $evStmt->fetchAll() ?: []);

        $colStmt = $pdo->prepare(
            'SELECT fc.*, u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation, i.name AS institution_name
             FROM faculty_collaborations fc
             INNER JOIN users u ON u.id = fc.faculty_user_id
             LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
             INNER JOIN institutes i ON i.id = fc.institution_id
             WHERE fc.company_id = ? ORDER BY fc.updated_at DESC'
        );
        $colStmt->execute([$user['companyId']]);
        $collaborations = array_map(static function (array $c) use ($pdo): array {
            $hStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, created_at AS createdAt FROM collaboration_status_history WHERE collaboration_id = ? ORDER BY created_at ASC');
            $hStmt->execute([$c['id']]);
            return [
                'id' => $c['id'],
                'institutionId' => $c['institution_id'],
                'institutionName' => $c['institution_name'],
                'facultyUserId' => $c['faculty_user_id'],
                'facultyName' => $c['faculty_name'],
                'facultyDepartment' => $c['faculty_department'] ?? '',
                'facultyDesignation' => $c['faculty_designation'] ?? '',
                'initiatedByRole' => $c['initiated_by_role'],
                'collaborationType' => $c['collaboration_type'],
                'title' => $c['title'],
                'description' => $c['description'],
                'proposedStartDate' => $c['proposed_start_date'],
                'proposedEndDate' => $c['proposed_end_date'],
                'participantsNeeded' => $c['participants_needed'] ?? '',
                'expertiseNeeded' => $c['expertise_needed'] ?? '',
                'status' => $c['status'],
                'statusHistory' => $hStmt->fetchAll() ?: [],
                'createdAt' => $c['created_at'],
                'updatedAt' => $c['updated_at'],
            ];
        }, $colStmt->fetchAll() ?: []);

        $applications = $isVerified ? self::buildCompanyApplications($pdo, (string)$user['companyId']) : [];

        $notifStmt = $pdo->prepare('SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10');
        $notifStmt->execute([$user['id']]);
        $recentNotifs = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $notifStmt->fetchAll() ?: []);

        $unreadStmt = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
        $unreadStmt->execute([$user['id']]);

        Response::json(200, [
            'user' => $user,
            'companyProfile' => self::formatCompanyProfile($pdo, $user),
            'approvedInstitutes' => $institutes,
            'verifiedFaculty' => $verifiedFaculty,
            'opportunities' => $opportunities,
            'applications' => $applications,
            'trainings' => $trainings,
            'eventRequests' => $eventRequests,
            'collaborations' => $collaborations,
            'upcomingDeadlines' => $isVerified ? self::upcomingDeadlines($opportunities, $trainings, $eventRequests) : [],
            'recentNotifications' => $recentNotifs,
            'unreadNotificationsCount' => (int)$unreadStmt->fetchColumn(),
        ]);
    }

    private static function upcomingDeadlines(array $opportunities, array $trainings, array $events): array
    {
        $now = time();
        $horizon = $now + 14 * 86400;
        $out = [];
        foreach ($opportunities as $o) {
            if (($o['status'] ?? '') !== 'Active') continue;
            $ts = OpportunityEvaluator::parseDeadlineEndTs($o['deadline'] ?? null);
            if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                $out[] = ['id' => $o['id'], 'kind' => 'Opportunity Deadline', 'title' => $o['title'], 'date' => $o['deadline'], 'targetView' => 'opportunities'];
            }
        }
        foreach ($trainings as $t) {
            if (!in_array($t['programStatus'] ?? '', ['Upcoming', 'Ongoing'], true)) continue;
            $d = $t['registrationDeadline'] ?: $t['startDate'];
            $ts = OpportunityEvaluator::parseDeadlineEndTs($d);
            if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                $out[] = ['id' => $t['id'], 'kind' => $t['registrationDeadline'] ? 'Training Deadline' : 'Training Start', 'title' => $t['title'], 'date' => $d, 'targetView' => 'trainings'];
            }
        }
        foreach ($events as $e) {
            if (($e['requestStatus'] ?? '') !== 'Accepted') continue;
            $ts = OpportunityEvaluator::parseDeadlineEndTs($e['eventDate'] ?? null);
            if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                $out[] = ['id' => $e['id'], 'kind' => 'Accepted Event', 'title' => $e['title'], 'date' => $e['eventDate'], 'targetView' => 'events'];
            }
        }
        usort($out, static fn (array $a, array $b): int => strcmp((string)$a['date'], (string)$b['date']));
        return $out;
    }

    public static function getProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], false);
        Response::json(200, self::formatCompanyProfile(Database::connection(), $ctx['user']));
    }

    public static function updateProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], false);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $isVerified = $user['verificationStatus'] === 'Verified';
        $companyName = $user['companyName'] ?? '';
        if (!$isVerified && isset($body['companyName'])) {
            $cn = Validator::validateOrgName($body['companyName'], 'Company name');
            if (!$cn['valid']) $errors['companyName'] = $cn['error'];
            else $companyName = $cn['value'];
        }

        $bizCheck = Validator::validateText($body['businessDetails'] ?? '', 'Business details', 20, 2000, true, true);
        if (!$bizCheck['valid']) $errors['businessDetails'] = $bizCheck['error'];
        $indCheck = Validator::validateText($body['industry'] ?? '', 'Industry', 2, 120, false, true);
        if (!$indCheck['valid']) $errors['industry'] = $indCheck['error'];
        $locCheck = Validator::validateText($body['location'] ?? '', 'Location', 2, 160, false, true);
        if (!$locCheck['valid']) $errors['location'] = $locCheck['error'];
        $webCheck = Validator::validateSafeUrl($body['website'] ?? '', 'Company website', false);
        if (!$webCheck['valid']) $errors['website'] = $webCheck['error'];
        $recName = Validator::validatePersonName($body['recruiterName'] ?? '', 'Recruiter name');
        if (!$recName['valid']) $errors['recruiterName'] = $recName['error'];
        $recRole = Validator::validateRoleTitle($body['recruiterRole'] ?? '', 'Recruiter role or title', 100);
        if (!$recRole['valid']) $errors['recruiterRole'] = $recRole['error'];
        $recPhone = Validator::validatePhone($body['recruiterPhone'] ?? '', 'Recruiter contact phone');
        if (!$recPhone['valid']) $errors['recruiterPhone'] = $recPhone['error'];

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted company profile fields.', $errors);
        }

        $pdo = Database::connection();
        Database::transaction(static function (PDO $db) use ($user, $isVerified, $companyName, $bizCheck, $indCheck, $locCheck, $webCheck, $recName, $recRole, $recPhone, $request): void {
            $db->prepare('UPDATE companies SET name = ?, business_details = ?, industry = ?, location = ?, website = ? WHERE id = ?')
               ->execute([
                   $isVerified ? $user['companyName'] : $companyName,
                   $bizCheck['value'],
                   $indCheck['value'] ?: null,
                   $locCheck['value'] ?: null,
                   $webCheck['value'] ?: null,
                   $user['companyId'],
               ]);
            $db->prepare('UPDATE company_recruiters SET recruiter_name = ?, recruiter_role = ?, recruiter_phone = ? WHERE user_id = ?')
               ->execute([$recName['value'], $recRole['value'], $recPhone['value'], $user['id']]);
            $db->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?')
               ->execute([$recName['value'], $recPhone['value'], $user['id']]);
            AuditLogger::log($db, $user['id'], 'company', 'profile.updated', 'company', $user['companyId'], null, null, $request->ip);
        });

        $uStmt = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$user['id']]);
        $hydrated = Auth::hydrateRoleUser($pdo, $uStmt->fetch());
        Response::json(200, array_merge(['message' => 'Company profile updated.'], self::formatCompanyProfile($pdo, $hydrated)));
    }

    public static function listOpportunities(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT o.*, i.name AS institution_name FROM opportunities o INNER JOIN institutes i ON i.id = o.institution_id WHERE o.company_id = ? ORDER BY o.updated_at DESC');
        $stmt->execute([$ctx['user']['companyId']]);
        $items = array_map(static fn (array $o): array => self::formatOpportunity($pdo, $o), $stmt->fetchAll() ?: []);
        Response::json(200, ['opportunities' => $items]);
    }

    public static function createOpportunity(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $pdo = Database::connection();
        $rawInstIds = is_array($body['institutionIds'] ?? null)
            ? $body['institutionIds']
            : (!empty($body['institutionId']) ? [$body['institutionId']] : []);
        $instIds = array_values(array_unique(array_filter(array_map(static fn ($x): string => Validator::normalizeText((string)$x), $rawInstIds))));

        $targetInsts = [];
        if ($instIds === []) {
            $errors['institutionIds'] = 'Select at least one active, verified institution.';
        } else {
            $instStmt = $pdo->prepare("SELECT id, name FROM institutes WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
            foreach ($instIds as $iid) {
                $instStmt->execute([$iid]);
                $inst = $instStmt->fetch();
                if (!$inst) {
                    $errors['institutionIds'] = 'All selected institutions must be active and verified.';
                    break;
                }
                $targetInsts[] = $inst;
            }
        }

        $titleCheck = Validator::validateRoleTitle($body['title'] ?? '', 'Opportunity title', 180);
        if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];

        $type = Validator::normalizeText($body['type'] ?? '');
        if (!in_array($type, Catalog::OPPORTUNITY_TYPES, true)) {
            $errors['type'] = 'Select a valid opportunity type.';
        }

        $descCheck = Validator::validateText($body['description'] ?? '', 'Description', 20, 4000, true, true);
        if (!$descCheck['valid']) $errors['description'] = $descCheck['error'];

        $mode = Validator::normalizeText($body['deliveryMode'] ?? '');
        if (!in_array($mode, Catalog::DELIVERY_MODES, true)) {
            $errors['deliveryMode'] = 'Select On-site, Remote, or Hybrid.';
        }

        $audienceRaw = is_array($body['audience'] ?? null) ? $body['audience'] : ['student'];
        $audience = array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', $audienceRaw))));
        if ($audience === []) $errors['audience'] = 'Select at least one target audience (student or faculty).';

        $startCheck = Validator::validateDate($body['startDate'] ?? null, 'Start date', false);
        if (!$startCheck['valid']) $errors['startDate'] = $startCheck['error'];
        $deadCheck = Validator::validateDate($body['deadline'] ?? null, 'Application deadline', false);
        if (!$deadCheck['valid']) $errors['deadline'] = $deadCheck['error'];
        $capCheck = Validator::validatePositiveIntOrNull($body['capacity'] ?? null, 'Capacity');
        if (!$capCheck['valid']) $errors['capacity'] = $capCheck['error'];

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted opportunity fields.', $errors);
        }

        $submitForReview = !empty($body['submitForReview']);
        $approvalStatus = $submitForReview ? 'Pending' : 'Draft';
        $oppStatus = $submitForReview ? 'Active' : 'Draft';
        $reqSkills = Validator::parseTagList($body['requiredSkills'] ?? [], 25);
        $prefSkills = Validator::parseTagList($body['preferredSkills'] ?? [], 25);
        $reqDocs = Validator::parseTagList($body['requiredDocuments'] ?? [], 15);
        $eligibility = is_array($body['eligibility'] ?? null) ? $body['eligibility'] : [];
        $companyContact = Validator::normalizeText($body['companyContact'] ?? '') ?: ($user['recruiterName'] . ' (' . $user['email'] . ')');
        $expectedProf = Validator::normalizeText($body['expectedProficiency'] ?? '');

        $createdIds = [];
        Database::transaction(static function (PDO $db) use (
            &$createdIds, $targetInsts, $user, $titleCheck, $type, $descCheck, $companyContact, $audience,
            $reqSkills, $prefSkills, $expectedProf, $eligibility, $reqDocs, $mode, $body,
            $startCheck, $deadCheck, $capCheck, $approvalStatus, $oppStatus, $submitForReview, $request
        ): void {
            $stmt = $db->prepare(
                'INSERT INTO opportunities
                 (id, company_id, company_name, institution_id, created_by_user_id, title, type, description, company_contact,
                  audience_json, required_skills_json, preferred_skills_json, expected_proficiency, eligibility_json, required_documents_json,
                  delivery_mode, location, duration, stipend_or_salary, start_date, deadline, capacity,
                  institution_approval_status, status, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)'
            );
            $histStmt = $db->prepare(
                "INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name)
                 VALUES (?, ?, ?, ?, ?, ?, 'company', ?)"
            );
            foreach ($targetInsts as $inst) {
                $oppId = Validator::generateId('opp');
                $stmt->execute([
                    $oppId,
                    $user['companyId'],
                    $user['companyName'],
                    $inst['id'],
                    $user['id'],
                    $titleCheck['value'],
                    $type,
                    $descCheck['value'],
                    $companyContact,
                    json_encode($audience),
                    json_encode($reqSkills),
                    json_encode($prefSkills),
                    $expectedProf ?: null,
                    json_encode($eligibility),
                    json_encode($reqDocs),
                    $mode,
                    Validator::normalizeText($body['location'] ?? ''),
                    Validator::normalizeText($body['duration'] ?? ''),
                    Validator::normalizeText($body['stipendOrSalary'] ?? ''),
                    $startCheck['value'],
                    $deadCheck['value'],
                    $capCheck['value'],
                    $approvalStatus,
                    $oppStatus,
                ]);
                $histStmt->execute([
                    Validator::generateId('osh'),
                    $oppId,
                    $approvalStatus,
                    $oppStatus,
                    $submitForReview ? 'Submitted to ' . $inst['name'] . ' for institutional review.' : 'Saved as Draft.',
                    $user['id'],
                    $user['recruiterName'] ?: $user['companyName'],
                ]);
                if ($submitForReview) {
                    $staff = $db->prepare("SELECT id FROM users WHERE role = 'institution' AND verification_status = 'Verified' AND id IN (SELECT user_id FROM institution_staff WHERE institution_id = ?)");
                    $staff->execute([$inst['id']]);
                    NotificationService::notifyUsers(
                        $db,
                        $staff->fetchAll(PDO::FETCH_COLUMN) ?: [],
                        'opportunity_review',
                        'New opportunity awaiting review: ' . $titleCheck['value'],
                        'Submitted by ' . $user['companyName'] . '.',
                        'institute',
                        'opportunities',
                        $oppId
                    );
                }
                AuditLogger::log($db, $user['id'], 'company', 'opportunity.created', 'opportunity', $oppId, null, ['approvalStatus' => $approvalStatus], $request->ip);
                $createdIds[] = $oppId;
            }
        });

        Response::json(201, [
            'message' => $submitForReview ? 'Opportunity submitted for institutional review.' : 'Opportunity draft saved.',
            'id' => $createdIds[0] ?? null,
            'ids' => $createdIds,
        ]);
    }

    public static function updateOpportunity(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $pdo = Database::connection();

        $stmt = $pdo->prepare('SELECT * FROM opportunities WHERE id = ? AND company_id = ? LIMIT 1');
        $stmt->execute([$oppId, $user['companyId']]);
        $existing = $stmt->fetch();
        if (!$existing) {
            Response::error(404, 'Opportunity not found.');
        }

        if (isset($body['action']) && in_array($body['action'], ['pause', 'resume', 'close', 'withdraw', 'submit'], true)) {
            $action = $body['action'];
            if ($action === 'resume' && $existing['institution_approval_status'] !== 'Approved') {
                Response::error(400, 'Only approved opportunities can be resumed directly.');
            }
            Database::transaction(static function (PDO $db) use ($oppId, $action, $existing, $user): void {
                $nextApproval = $existing['institution_approval_status'];
                $nextStatus = $existing['status'];
                if ($action === 'pause') {
                    $nextStatus = 'Paused';
                    $db->prepare("UPDATE opportunities SET status = 'Paused', is_active = 0 WHERE id = ?")->execute([$oppId]);
                } elseif ($action === 'resume') {
                    $nextStatus = 'Active';
                    $db->prepare("UPDATE opportunities SET status = 'Active', is_active = 1 WHERE id = ?")->execute([$oppId]);
                } elseif ($action === 'close') {
                    $nextStatus = 'Closed';
                    $db->prepare("UPDATE opportunities SET status = 'Closed', is_active = 0 WHERE id = ?")->execute([$oppId]);
                } elseif ($action === 'withdraw') {
                    $nextStatus = 'Withdrawn';
                    $db->prepare("UPDATE opportunities SET status = 'Withdrawn', is_active = 0 WHERE id = ?")->execute([$oppId]);
                } else {
                    $nextApproval = 'Pending';
                    $nextStatus = 'Active';
                    $db->prepare("UPDATE opportunities SET institution_approval_status = 'Pending', review_reason = NULL, status = 'Active', is_active = 1 WHERE id = ?")->execute([$oppId]);
                    $staff = $db->prepare("SELECT user_id FROM institution_staff WHERE institution_id = ?");
                    $staff->execute([$existing['institution_id']]);
                    NotificationService::notifyUsers($db, $staff->fetchAll(PDO::FETCH_COLUMN) ?: [], 'opportunity_review', 'Opportunity submitted: ' . $existing['title'], 'Submitted by ' . $user['companyName'] . '.', 'institute', 'opportunities', $oppId);
                }
                $db->prepare("INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, ?, 'company', ?)")
                   ->execute([Validator::generateId('osh'), $oppId, $nextApproval, $nextStatus, "Action '{$action}' performed.", $user['id'], $user['recruiterName'] ?: $user['companyName']]);
            });
            Response::json(200, ['message' => "Opportunity updated ({$action})."]);
        }

        $newAudience = isset($body['audience']) ? array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', (array)$body['audience'])))) : OpportunityEvaluator::decodeJsonArray($existing['audience_json']);
        $newReqSkills = isset($body['requiredSkills']) ? Validator::parseTagList($body['requiredSkills'], 25) : OpportunityEvaluator::decodeJsonArray($existing['required_skills_json']);
        $newPrefSkills = isset($body['preferredSkills']) ? Validator::parseTagList($body['preferredSkills'], 25) : OpportunityEvaluator::decodeJsonArray($existing['preferred_skills_json']);
        $newElig = isset($body['eligibility']) && is_array($body['eligibility']) ? $body['eligibility'] : OpportunityEvaluator::decodeJsonArray($existing['eligibility_json']);
        $newReqDocs = isset($body['requiredDocuments']) ? Validator::parseTagList($body['requiredDocuments'], 15) : OpportunityEvaluator::decodeJsonArray($existing['required_documents_json']);
        $newDeadline = array_key_exists('deadline', $body) ? ($body['deadline'] ?: null) : $existing['deadline'];
        $newType = isset($body['type']) && in_array($body['type'], Catalog::OPPORTUNITY_TYPES, true) ? $body['type'] : $existing['type'];
        $newMode = isset($body['deliveryMode']) && in_array($body['deliveryMode'], Catalog::DELIVERY_MODES, true) ? $body['deliveryMode'] : $existing['delivery_mode'];

        $materialChanged =
            json_encode($newAudience) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['audience_json'])) ||
            json_encode($newReqSkills) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['required_skills_json'])) ||
            json_encode($newPrefSkills) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['preferred_skills_json'])) ||
            json_encode($newElig) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['eligibility_json'])) ||
            json_encode($newReqDocs) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['required_documents_json'])) ||
            $newDeadline !== $existing['deadline'] ||
            (isset($body['startDate']) ? ($body['startDate'] ?: null) : $existing['start_date']) !== $existing['start_date'] ||
            (isset($body['location']) ? Validator::normalizeText($body['location']) : (string)$existing['location']) !== (string)$existing['location'] ||
            (isset($body['stipendOrSalary']) ? Validator::normalizeText($body['stipendOrSalary']) : (string)$existing['stipend_or_salary']) !== (string)$existing['stipend_or_salary'] ||
            $newType !== $existing['type'] ||
            $newMode !== $existing['delivery_mode'];

        $approvalStatus = $existing['institution_approval_status'];
        if ($approvalStatus === 'Approved' && $materialChanged) {
            $approvalStatus = 'Pending';
        } elseif (!empty($body['submitForReview']) && in_array($approvalStatus, ['Draft', 'Returned'], true)) {
            $approvalStatus = 'Pending';
        }

        $title = isset($body['title']) ? Validator::normalizeText($body['title']) : $existing['title'];
        $desc = isset($body['description']) ? Validator::normalizeText($body['description']) : $existing['description'];
        $loc = array_key_exists('location', $body) ? Validator::normalizeText($body['location']) : $existing['location'];
        $dur = array_key_exists('duration', $body) ? Validator::normalizeText($body['duration']) : $existing['duration'];
        $stip = array_key_exists('stipendOrSalary', $body) ? Validator::normalizeText($body['stipendOrSalary']) : $existing['stipend_or_salary'];
        $startD = array_key_exists('startDate', $body) ? ($body['startDate'] ?: null) : $existing['start_date'];
        $cap = array_key_exists('capacity', $body) ? (($body['capacity'] !== null && $body['capacity'] !== '') ? (int)$body['capacity'] : null) : $existing['capacity'];
        $contact = array_key_exists('companyContact', $body) ? Validator::normalizeText($body['companyContact']) : ($existing['company_contact'] ?? '');
        $expProf = array_key_exists('expectedProficiency', $body) ? Validator::normalizeText($body['expectedProficiency']) : ($existing['expected_proficiency'] ?? '');

        Database::transaction(static function (PDO $db) use (
            $oppId, $title, $newType, $desc, $contact, $loc, $newMode, $dur, $stip, $startD, $cap, $expProf,
            $newAudience, $newReqSkills, $newPrefSkills, $newElig, $newReqDocs, $newDeadline, $approvalStatus, $materialChanged, $existing, $user, $request
        ): void {
            $upd = $db->prepare(
                'UPDATE opportunities
                 SET title = ?, type = ?, description = ?, company_contact = ?, delivery_mode = ?, location = ?, duration = ?, stipend_or_salary = ?,
                     start_date = ?, capacity = ?, expected_proficiency = ?, audience_json = ?,
                     required_skills_json = ?, preferred_skills_json = ?, eligibility_json = ?,
                     required_documents_json = ?, deadline = ?, institution_approval_status = ?
                 WHERE id = ?'
            );
            $upd->execute([
                $title, $newType, $desc, $contact, $newMode, $loc, $dur, $stip, $startD, $cap, $expProf ?: null,
                json_encode($newAudience), json_encode($newReqSkills), json_encode($newPrefSkills), json_encode($newElig),
                json_encode($newReqDocs), $newDeadline, $approvalStatus, $oppId,
            ]);

            $db->prepare("INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, ?, 'company', ?)")
               ->execute([
                   Validator::generateId('osh'),
                   $oppId,
                   $approvalStatus,
                   $existing['status'],
                   ($existing['institution_approval_status'] === 'Approved' && $materialChanged)
                       ? 'Material details changed; returned to Pending institutional review.'
                       : 'Opportunity details updated.',
                   $user['id'],
                   $user['recruiterName'] ?: $user['companyName'],
               ]);

            if ($existing['institution_approval_status'] === 'Approved' && $materialChanged) {
                $staff = $db->prepare('SELECT user_id FROM institution_staff WHERE institution_id = ?');
                $staff->execute([$existing['institution_id']]);
                NotificationService::notifyUsers(
                    $db,
                    $staff->fetchAll(PDO::FETCH_COLUMN) ?: [],
                    'opportunity_review',
                    'Re-review required: ' . $title,
                    'Material details changed on an approved opportunity; returned to Pending review.',
                    'institute',
                    'opportunities',
                    $oppId
                );
            }
            AuditLogger::log($db, $user['id'], 'company', 'opportunity.updated', 'opportunity', $oppId, $materialChanged ? 'Material change triggered re-review' : null, null, $request->ip);
        });

        Response::json(200, [
            'message' => ($existing['institution_approval_status'] === 'Approved' && $materialChanged)
                ? 'Material changes detected; opportunity returned to Pending institutional review.'
                : 'Opportunity updated.',
            'institutionApprovalStatus' => $approvalStatus,
        ]);
    }

    public static function listAllApplications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $apps = self::buildCompanyApplications(
            $pdo,
            (string)$ctx['user']['companyId'],
            Validator::normalizeText($request->query['opportunityId'] ?? ''),
            Validator::normalizeText($request->query['status'] ?? ''),
            strtolower(Validator::normalizeText($request->query['applicantType'] ?? ''))
        );
        Response::json(200, ['applications' => $apps]);
    }

    public static function listApplicants(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $oppStmt = $pdo->prepare('SELECT o.*, i.name AS institution_name FROM opportunities o INNER JOIN institutes i ON i.id = o.institution_id WHERE o.id = ? AND o.company_id = ? LIMIT 1');
        $oppStmt->execute([$oppId, $user['companyId']]);
        $opp = $oppStmt->fetch();
        if (!$opp) {
            Response::error(404, 'Opportunity not found.');
        }

        $all = self::buildCompanyApplications($pdo, (string)$user['companyId'], $oppId);
        Response::json(200, [
            'opportunity' => self::formatOpportunity($pdo, $opp),
            'applications' => array_values(array_filter($all, static fn (array $a): bool => $a['applicantType'] === 'student')),
            'facultyApplications' => array_values(array_filter($all, static fn (array $a): bool => $a['applicantType'] === 'faculty')),
        ]);
    }

    public static function downloadSharedDocument(Request $request, string $appId, string $docId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT student_id, shared_document_ids_json FROM applications WHERE id = ? AND company_id = ? LIMIT 1');
        $stmt->execute([$appId, $ctx['user']['companyId']]);
        $app = $stmt->fetch();
        if (!$app) {
            Response::error(404, 'Application not found.');
        }
        $sharedIds = OpportunityEvaluator::decodeJsonArray($app['shared_document_ids_json'] ?? '[]');
        if (!in_array($docId, $sharedIds, true)) {
            Response::error(403, 'Document was not shared with this application.');
        }
        $dStmt = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? AND student_id = ? LIMIT 1');
        $dStmt->execute([$docId, $app['student_id']]);
        $doc = $dStmt->fetch();
        if (!$doc) {
            Response::error(404, 'Document not found.');
        }
        $download = ($request->query['download'] ?? '') === '1';
        UploadSecurity::streamProtectedFile($doc['student_id'], $doc['stored_name'], $doc['file_name'], $doc['mime_type'], $download);
    }

    public static function updateApplicationStatus(Request $request, string $appId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $status = Validator::normalizeText($body['status'] ?? '');
        $note = Validator::normalizeText($body['note'] ?? '');
        $interviewStage = Validator::normalizeText($body['interviewStage'] ?? '');
        $interviewDate = Validator::normalizeText($body['interviewDate'] ?? '') ?: null;
        $interviewNotes = Validator::normalizeText($body['interviewNotes'] ?? '');

        if (!in_array($status, Catalog::APPLICATION_STATUSES, true)) {
            Response::error(400, 'Select a valid application status.');
        }

        Database::transaction(static function (PDO $db) use ($appId, $user, $status, $note, $interviewStage, $interviewDate, $interviewNotes, $request): void {
            $stmt = $db->prepare(
                'SELECT a.*, o.title AS opp_title
                 FROM applications a
                 INNER JOIN opportunities o ON o.id = a.opportunity_id
                 WHERE a.id = ? AND a.company_id = ? LIMIT 1 FOR UPDATE'
            );
            $stmt->execute([$appId, $user['companyId']]);
            $app = $stmt->fetch();
            if (!$app) {
                throw new HttpException(404, 'Application not found.');
            }

            $db->prepare('UPDATE applications SET status = ?, interview_stage = COALESCE(NULLIF(?, \'\'), interview_stage), interview_date = COALESCE(?, interview_date), interview_notes = COALESCE(NULLIF(?, \'\'), interview_notes) WHERE id = ?')
               ->execute([$status, $interviewStage, $interviewDate, $interviewNotes, $appId]);
            $db->prepare(
                "INSERT INTO application_status_history (id, application_id, status, note, actor_user_id, actor_role, actor_name)
                 VALUES (?, ?, ?, ?, ?, 'company', ?)"
            )->execute([
                Validator::generateId('ash'),
                $appId,
                $status,
                $note ?: ('Status updated by ' . ($user['recruiterName'] ?: $user['companyName'])),
                $user['id'],
                $user['recruiterName'] ?: $user['companyName'],
            ]);

            NotificationService::notify($db, $app['student_id'], 'application', 'Application update: ' . $app['opp_title'], 'Recruiter status is now ' . $status . ($note ? " ({$note})" : ''), 'student', 'applications', $appId);
            AuditLogger::log($db, $user['id'], 'company', 'application.status_updated', 'application', $appId, $note, ['status' => $status], $request->ip);
        });

        Response::json(200, ['message' => "Application status updated to {$status}."]);
    }

    public static function listTrainings(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT t.*, i.name AS institution_name FROM trainings t INNER JOIN institutes i ON i.id = t.institution_id WHERE t.company_id = ? ORDER BY t.updated_at DESC');
        $stmt->execute([$ctx['user']['companyId']]);
        $items = array_map(static fn (array $t): array => self::formatTraining($pdo, $t), $stmt->fetchAll() ?: []);
        Response::json(200, ['trainings' => $items]);
    }

    public static function createTraining(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $pdo = Database::connection();
        $rawInstIds = is_array($body['institutionIds'] ?? null)
            ? $body['institutionIds']
            : (!empty($body['institutionId']) ? [$body['institutionId']] : []);
        $instIds = array_values(array_unique(array_filter(array_map(static fn ($x): string => Validator::normalizeText((string)$x), $rawInstIds))));
        $targetInsts = [];
        if ($instIds === []) {
            $errors['institutionIds'] = 'Select at least one active, verified institution.';
        } else {
            $instStmt = $pdo->prepare("SELECT id, name FROM institutes WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
            foreach ($instIds as $iid) {
                $instStmt->execute([$iid]);
                $inst = $instStmt->fetch();
                if (!$inst) {
                    $errors['institutionIds'] = 'All selected institutions must be active and verified.';
                    break;
                }
                $targetInsts[] = $inst;
            }
        }

        $titleCheck = Validator::validateRoleTitle($body['title'] ?? '', 'Training title', 180);
        if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];
        $descCheck = Validator::validateText($body['description'] ?? '', 'Description', 15, 4000, true, true);
        if (!$descCheck['valid']) $errors['description'] = $descCheck['error'];

        $mode = Validator::normalizeText($body['deliveryMode'] ?? '');
        if (!in_array($mode, Catalog::DELIVERY_MODES, true)) $errors['deliveryMode'] = 'Select On-site, Remote, or Hybrid.';

        $audienceRaw = is_array($body['audience'] ?? null) ? $body['audience'] : ['student'];
        $audience = array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', $audienceRaw))));
        if ($audience === []) $errors['audience'] = 'Select student, faculty, or both.';

        $isPaid = !empty($body['isPaid']);
        $price = 0.0;
        if ($isPaid) {
            if (!is_numeric($body['price'] ?? null) || (float)$body['price'] <= 0) {
                $errors['price'] = 'Paid training requires a positive price before registration.';
            } else {
                $price = round((float)$body['price'], 2);
            }
        }
        $currCheck = Validator::validateCurrency($body['currency'] ?? 'INR');
        if (!$currCheck['valid']) $errors['currency'] = $currCheck['error'];

        $capCheck = Validator::validatePositiveIntOrNull($body['capacity'] ?? null, 'Capacity');
        if (!$capCheck['valid']) $errors['capacity'] = $capCheck['error'];
        $sd = Validator::validateDate($body['startDate'] ?? null, 'Start date', false);
        if (!$sd['valid']) $errors['startDate'] = $sd['error'];
        $ed = Validator::validateDate($body['endDate'] ?? null, 'End date', false);
        if (!$ed['valid']) $errors['endDate'] = $ed['error'];
        $rd = Validator::validateDate($body['registrationDeadline'] ?? null, 'Registration deadline', false);
        if (!$rd['valid']) $errors['registrationDeadline'] = $rd['error'];

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted training fields.', $errors);
        }

        $submitForReview = !empty($body['submitForReview']);
        $approvalStatus = $submitForReview ? 'Pending' : 'Draft';
        $programType = Validator::normalizeText($body['programType'] ?? '') ?: 'Training / Certification';
        $createdIds = [];

        Database::transaction(static function (PDO $db) use (
            &$createdIds, $targetInsts, $user, $titleCheck, $programType, $descCheck, $body, $audience,
            $mode, $sd, $ed, $rd, $capCheck, $isPaid, $price, $currCheck, $approvalStatus, $submitForReview
        ): void {
            $stmt = $db->prepare(
                "INSERT INTO trainings
                 (id, company_id, company_name, institution_id, created_by_user_id, title, program_type, description,
                  topics_json, audience_json, eligibility_json, delivery_mode, location, duration, schedule_text,
                  start_date, end_date, registration_deadline, capacity, is_paid, price, currency,
                  fee_includes, payment_terms, cancellation_terms, program_status, institution_approval_status, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Upcoming', ?, 1)"
            );
            foreach ($targetInsts as $inst) {
                $trnId = Validator::generateId('trn');
                $stmt->execute([
                    $trnId,
                    $user['companyId'],
                    $user['companyName'],
                    $inst['id'],
                    $user['id'],
                    $titleCheck['value'],
                    $programType,
                    $descCheck['value'],
                    json_encode(Validator::parseTagList($body['topics'] ?? [], 25)),
                    json_encode($audience),
                    json_encode(is_array($body['eligibility'] ?? null) ? $body['eligibility'] : []),
                    $mode,
                    Validator::normalizeText($body['location'] ?? ''),
                    Validator::normalizeText($body['duration'] ?? ''),
                    Validator::normalizeText($body['scheduleText'] ?? ''),
                    $sd['value'],
                    $ed['value'],
                    $rd['value'],
                    $capCheck['value'],
                    $isPaid ? 1 : 0,
                    $price,
                    $currCheck['value'],
                    Validator::normalizeText($body['feeIncludes'] ?? ''),
                    Validator::normalizeText($body['paymentTerms'] ?? ''),
                    Validator::normalizeText($body['cancellationTerms'] ?? ''),
                    $approvalStatus,
                ]);
                if ($submitForReview) {
                    $staff = $db->prepare("SELECT user_id FROM institution_staff WHERE institution_id = ?");
                    $staff->execute([$inst['id']]);
                    NotificationService::notifyUsers($db, $staff->fetchAll(PDO::FETCH_COLUMN) ?: [], 'training_review', 'New training program awaiting review: ' . $titleCheck['value'], 'Submitted by ' . $user['companyName'] . '.', 'institute', 'trainings', $trnId);
                }
                $createdIds[] = $trnId;
            }
        });

        Response::json(201, ['message' => 'Training program saved.', 'id' => $createdIds[0] ?? null, 'ids' => $createdIds, 'institutionApprovalStatus' => $approvalStatus]);
    }

    public static function updateTraining(Request $request, string $trnId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $pdo = Database::connection();

        $stmt = $pdo->prepare('SELECT * FROM trainings WHERE id = ? AND company_id = ? LIMIT 1');
        $stmt->execute([$trnId, $user['companyId']]);
        $existing = $stmt->fetch();
        if (!$existing) {
            Response::error(404, 'Training program not found.');
        }

        if (isset($body['action']) && in_array($body['action'], ['submit', 'cancel', 'status'], true)) {
            $action = $body['action'];
            if ($action === 'submit') {
                $pdo->prepare("UPDATE trainings SET institution_approval_status = 'Pending', review_reason = NULL, is_active = 1 WHERE id = ?")->execute([$trnId]);
            } else {
                $nextStatus = $action === 'cancel' ? 'Cancelled' : Validator::normalizeText($body['programStatus'] ?? '');
                if (!in_array($nextStatus, ['Upcoming', 'Ongoing', 'Completed', 'Cancelled'], true)) {
                    Response::error(400, 'Select a valid program status.');
                }
                $pdo->prepare('UPDATE trainings SET program_status = ? WHERE id = ?')->execute([$nextStatus, $trnId]);
                $regs = $pdo->prepare("SELECT user_id, user_role FROM training_registrations WHERE training_id = ? AND status <> 'Cancelled'");
                $regs->execute([$trnId]);
                foreach ($regs->fetchAll() ?: [] as $r) {
                    NotificationService::notify($pdo, $r['user_id'], 'training', 'Training update: ' . $existing['title'], "Program status is now {$nextStatus}.", $r['user_role'] === 'faculty' ? 'faculty' : 'student', 'training', $trnId);
                }
            }
            Response::json(200, ['message' => 'Training program updated.']);
        }

        $isPaid = array_key_exists('isPaid', $body) ? !empty($body['isPaid']) : ((int)$existing['is_paid'] === 1);
        $price = $isPaid ? (isset($body['price']) ? round((float)$body['price'], 2) : (float)$existing['price']) : 0.0;
        if ($isPaid && $price <= 0) {
            Response::error(400, 'Paid training requires a positive fee amount.', ['price' => 'Enter a positive price.']);
        }
        $capCheck = Validator::validatePositiveIntOrNull(array_key_exists('capacity', $body) ? $body['capacity'] : $existing['capacity'], 'Capacity');
        if (!$capCheck['valid']) Response::error(400, $capCheck['error'], ['capacity' => $capCheck['error']]);

        $cntStmt = $pdo->prepare("SELECT COUNT(*) FROM training_registrations WHERE training_id = ? AND status <> 'Cancelled'");
        $cntStmt->execute([$trnId]);
        $activeRegs = (int)$cntStmt->fetchColumn();
        if ($capCheck['value'] !== null && $capCheck['value'] < $activeRegs) {
            Response::error(400, "Capacity cannot be lower than active registrations ({$activeRegs}).", ['capacity' => "Already {$activeRegs} active registrations."]);
        }

        $newAudience = isset($body['audience']) ? array_values(array_unique(array_intersect(['student', 'faculty'], array_map('strtolower', (array)$body['audience'])))) : OpportunityEvaluator::decodeJsonArray($existing['audience_json']);
        $newElig = isset($body['eligibility']) && is_array($body['eligibility']) ? $body['eligibility'] : OpportunityEvaluator::decodeJsonArray($existing['eligibility_json']);
        $newCurr = isset($body['currency']) ? strtoupper(Validator::normalizeText($body['currency'])) : $existing['currency'];
        $newRd = array_key_exists('registrationDeadline', $body) ? ($body['registrationDeadline'] ?: null) : $existing['registration_deadline'];
        $newMode = isset($body['deliveryMode']) && in_array($body['deliveryMode'], Catalog::DELIVERY_MODES, true) ? $body['deliveryMode'] : $existing['delivery_mode'];

        $materialChanged =
            json_encode($newAudience) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['audience_json'])) ||
            json_encode($newElig) !== json_encode(OpportunityEvaluator::decodeJsonArray($existing['eligibility_json'])) ||
            $isPaid !== ((int)$existing['is_paid'] === 1) ||
            abs($price - (float)$existing['price']) > 0.001 ||
            $newCurr !== $existing['currency'] ||
            $newRd !== $existing['registration_deadline'] ||
            $newMode !== $existing['delivery_mode'];

        $approvalStatus = $existing['institution_approval_status'];
        if ($approvalStatus === 'Approved' && $materialChanged) $approvalStatus = 'Pending';
        elseif (!empty($body['submitForReview']) && in_array($approvalStatus, ['Draft', 'Returned'], true)) $approvalStatus = 'Pending';

        $pdo->prepare(
            'UPDATE trainings SET title = ?, program_type = ?, description = ?, topics_json = ?, audience_json = ?, eligibility_json = ?,
             delivery_mode = ?, location = ?, duration = ?, schedule_text = ?, start_date = ?, end_date = ?, registration_deadline = ?,
             capacity = ?, is_paid = ?, price = ?, currency = ?, fee_includes = ?, payment_terms = ?, cancellation_terms = ?, institution_approval_status = ?
             WHERE id = ?'
        )->execute([
            isset($body['title']) ? Validator::normalizeText($body['title']) : $existing['title'],
            isset($body['programType']) ? Validator::normalizeText($body['programType']) : ($existing['program_type'] ?? 'Training / Certification'),
            isset($body['description']) ? Validator::normalizeText($body['description']) : $existing['description'],
            json_encode(isset($body['topics']) ? Validator::parseTagList($body['topics'], 25) : OpportunityEvaluator::decodeJsonArray($existing['topics_json'])),
            json_encode($newAudience),
            json_encode($newElig),
            $newMode,
            array_key_exists('location', $body) ? Validator::normalizeText($body['location']) : $existing['location'],
            array_key_exists('duration', $body) ? Validator::normalizeText($body['duration']) : $existing['duration'],
            array_key_exists('scheduleText', $body) ? Validator::normalizeText($body['scheduleText']) : $existing['schedule_text'],
            array_key_exists('startDate', $body) ? ($body['startDate'] ?: null) : $existing['start_date'],
            array_key_exists('endDate', $body) ? ($body['endDate'] ?: null) : $existing['end_date'],
            $newRd,
            $capCheck['value'],
            $isPaid ? 1 : 0,
            $price,
            $newCurr,
            array_key_exists('feeIncludes', $body) ? Validator::normalizeText($body['feeIncludes']) : $existing['fee_includes'],
            array_key_exists('paymentTerms', $body) ? Validator::normalizeText($body['paymentTerms']) : $existing['payment_terms'],
            array_key_exists('cancellationTerms', $body) ? Validator::normalizeText($body['cancellationTerms']) : $existing['cancellation_terms'],
            $approvalStatus,
            $trnId,
        ]);

        Response::json(200, ['message' => ($existing['institution_approval_status'] === 'Approved' && $materialChanged) ? 'Material changes detected; training returned to Pending institutional review.' : 'Training program updated.']);
    }

    public static function listTrainingRegistrations(Request $request, string $trnId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $tStmt = $pdo->prepare('SELECT t.*, i.name AS institution_name FROM trainings t INNER JOIN institutes i ON i.id = t.institution_id WHERE t.id = ? AND t.company_id = ? LIMIT 1');
        $tStmt->execute([$trnId, $ctx['user']['companyId']]);
        $tr = $tStmt->fetch();
        if (!$tr) Response::error(404, 'Training program not found.');

        $rStmt = $pdo->prepare(
            'SELECT tr.*, u.full_name AS participantName, u.email AS participantEmail, i.name AS institutionName
             FROM training_registrations tr
             INNER JOIN users u ON u.id = tr.user_id
             INNER JOIN institutes i ON i.id = tr.institution_id
             WHERE tr.training_id = ?
             ORDER BY tr.registered_at DESC'
        );
        $rStmt->execute([$trnId]);
        $regs = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'trainingId' => $r['training_id'],
            'userId' => $r['user_id'],
            'userRole' => $r['user_role'],
            'participantName' => $r['participantName'],
            'participantEmail' => $r['participantEmail'],
            'institutionName' => $r['institutionName'],
            'status' => $r['status'],
            'completionSummary' => $r['completion_summary'] ?? '',
            'completedAt' => $r['completed_at'],
            'registeredAt' => $r['registered_at'],
        ], $rStmt->fetchAll() ?: []);

        Response::json(200, ['training' => self::formatTraining($pdo, $tr), 'registrations' => $regs]);
    }

    public static function updateTrainingRegistration(Request $request, string $trnId, string $regId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $tStmt = $pdo->prepare('SELECT id, title FROM trainings WHERE id = ? AND company_id = ? LIMIT 1');
        $tStmt->execute([$trnId, $ctx['user']['companyId']]);
        $tr = $tStmt->fetch();
        if (!$tr) Response::error(404, 'Training program not found.');

        $body = $request->json();
        $nextStatus = Validator::normalizeText($body['status'] ?? '');
        if (!in_array($nextStatus, ['Registered', 'Pending Fee Confirmation', 'Completed', 'Cancelled'], true)) {
            Response::error(400, 'Select a valid registration status.');
        }
        $summary = Validator::normalizeText($body['completionSummary'] ?? '');
        $rStmt = $pdo->prepare('SELECT * FROM training_registrations WHERE id = ? AND training_id = ? LIMIT 1');
        $rStmt->execute([$regId, $trnId]);
        $reg = $rStmt->fetch();
        if (!$reg) Response::error(404, 'Training registration not found.');

        $completedAt = $nextStatus === 'Completed' ? ($reg['completed_at'] ?: gmdate('Y-m-d H:i:s')) : $reg['completed_at'];
        $pdo->prepare('UPDATE training_registrations SET status = ?, completion_summary = ?, completed_at = ? WHERE id = ?')
           ->execute([$nextStatus, $summary ?: null, $completedAt, $regId]);
        NotificationService::notify($pdo, $reg['user_id'], 'training', "Training registration {$nextStatus}: " . $tr['title'], $summary ?: ('Updated by ' . $ctx['user']['companyName']), $reg['user_role'] === 'faculty' ? 'faculty' : 'student', 'training', $trnId);

        Response::json(200, ['message' => "Registration marked {$nextStatus}."]);
    }

    public static function listInternships(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT n.*, u.full_name AS student_name, i.name AS institution_name
             FROM internships n
             INNER JOIN users u ON u.id = n.student_id
             INNER JOIN institutes i ON i.id = n.institution_id
             WHERE n.company_id = ? ORDER BY n.updated_at DESC'
        );
        $stmt->execute([$ctx['user']['companyId']]);
        Response::json(200, ['internships' => $stmt->fetchAll() ?: []]);
    }

    public static function listFacultyEngagements(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT fe.*, u.full_name AS faculty_name, i.name AS institution_name
             FROM faculty_engagements fe
             INNER JOIN users u ON u.id = fe.faculty_user_id
             INNER JOIN institutes i ON i.id = fe.institution_id
             WHERE fe.company_id = ? ORDER BY fe.updated_at DESC'
        );
        $stmt->execute([$ctx['user']['companyId']]);
        Response::json(200, ['engagements' => $stmt->fetchAll() ?: []]);
    }

    public static function listEventRequests(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT er.*, i.name AS institution_name FROM event_requests er INNER JOIN institutes i ON i.id = er.institution_id WHERE er.company_id = ? ORDER BY er.updated_at DESC');
        $stmt->execute([$ctx['user']['companyId']]);
        $events = array_map(static fn (array $e): array => self::formatEvent($pdo, $e), $stmt->fetchAll() ?: []);
        Response::json(200, ['eventRequests' => $events]);
    }

    public static function listCollaborations(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $pdo = Database::connection();
        $colStmt = $pdo->prepare(
            'SELECT fc.*, u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation, i.name AS institution_name
             FROM faculty_collaborations fc
             INNER JOIN users u ON u.id = fc.faculty_user_id
             LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
             INNER JOIN institutes i ON i.id = fc.institution_id
             WHERE fc.company_id = ? ORDER BY fc.updated_at DESC'
        );
        $colStmt->execute([$ctx['user']['companyId']]);
        $collabs = array_map(static function (array $c) use ($pdo): array {
            $hStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, created_at AS createdAt FROM collaboration_status_history WHERE collaboration_id = ? ORDER BY created_at ASC');
            $hStmt->execute([$c['id']]);
            $c['statusHistory'] = $hStmt->fetchAll() ?: [];
            return $c;
        }, $colStmt->fetchAll() ?: []);

        $facStmt = $pdo->query(
            "SELECT u.id, u.full_name AS fullName, fp.institution_id AS institutionId, i.name AS institutionName, fp.department, fp.designation, fp.expertise
             FROM users u INNER JOIN faculty_profiles fp ON fp.user_id = u.id INNER JOIN institutes i ON i.id = fp.institution_id
             WHERE u.role = 'faculty' AND u.verification_status = 'Verified' AND u.is_active = 1 ORDER BY u.full_name ASC"
        );

        Response::json(200, ['collaborations' => $collabs, 'verifiedFaculty' => $facStmt->fetchAll() ?: []]);
    }

    public static function createOrUpdateInternship(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $pdo = Database::connection();

        if (!empty($body['internshipId'])) {
            $intId = (string)$body['internshipId'];
            $stmt = $pdo->prepare('SELECT * FROM internships WHERE id = ? AND company_id = ? LIMIT 1');
            $stmt->execute([$intId, $user['companyId']]);
            $intern = $stmt->fetch();
            if (!$intern) Response::error(404, 'Internship not found.');

            $status = Validator::normalizeText($body['progressStatus'] ?? $intern['progress_status']);
            if (!in_array($status, Catalog::INTERNSHIP_PROGRESS_STATUSES, true)) {
                Response::error(400, 'Select a valid internship progress status.');
            }
            $compSummary = array_key_exists('completionSummary', $body) ? Validator::normalizeText($body['completionSummary']) : $intern['completion_summary'];
            $completedAt = $status === 'Completed' ? ($intern['completed_at'] ?: gmdate('Y-m-d H:i:s')) : $intern['completed_at'];

            Database::transaction(static function (PDO $db) use ($intId, $status, $compSummary, $completedAt, $body, $user, $intern): void {
                $db->prepare('UPDATE internships SET progress_status = ?, completion_summary = ?, completed_at = ? WHERE id = ?')
                   ->execute([$status, $compSummary ?: null, $completedAt, $intId]);

                if (!empty($body['mentorFeedback'])) {
                    $db->prepare('INSERT INTO internship_feedback (id, internship_id, author_user_id, author_name, comment) VALUES (?, ?, ?, ?, ?)')
                       ->execute([Validator::generateId('ifb'), $intId, $user['id'], $user['recruiterName'] ?: $user['companyName'], Validator::normalizeText($body['mentorFeedback'])]);
                }
                NotificationService::notify($db, $intern['student_id'], 'internship', 'Internship update: ' . $intern['title'], "Progress status: {$status}", 'student', 'internships', $intId);
            });
            Response::json(200, ['message' => 'Internship record updated.']);
        }

        $appId = Validator::normalizeText($body['applicationId'] ?? '');
        $appStmt = $pdo->prepare(
            "SELECT a.*, o.title, o.delivery_mode, o.location
             FROM applications a
             INNER JOIN opportunities o ON o.id = a.opportunity_id
             WHERE a.id = ? AND a.company_id = ? AND a.status = 'Selected' LIMIT 1"
        );
        $appStmt->execute([$appId, $user['companyId']]);
        $app = $appStmt->fetch();
        if (!$app) {
            Response::error(400, 'Select an application with Selected status to initiate an internship record.');
        }

        $intId = Validator::generateId('int');
        $sd = Validator::validateDate($body['startDate'] ?? null, 'Start date', false);
        $ed = Validator::validateDate($body['endDate'] ?? null, 'End date', false);
        $pdo->prepare(
            "INSERT INTO internships
             (id, application_id, opportunity_id, student_id, company_id, institution_id, title,
              delivery_mode, location, start_date, end_date, mentor_name, mentor_title, mentor_contact_authorized, progress_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')"
        )->execute([
            $intId,
            $app['id'],
            $app['opportunity_id'],
            $app['student_id'],
            $user['companyId'],
            $app['institution_id'],
            $app['title'],
            $app['delivery_mode'],
            $app['location'],
            $sd['value'],
            $ed['value'],
            Validator::normalizeText($body['mentorName'] ?? ''),
            Validator::normalizeText($body['mentorTitle'] ?? ''),
            Validator::normalizeText($body['mentorContactAuthorized'] ?? ''),
        ]);

        Response::json(201, ['message' => 'Internship tracking record created.', 'id' => $intId]);
    }

    public static function respondEventRequest(Request $request, string $eventId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $decision = Validator::normalizeText($body['decision'] ?? '');
        $note = Validator::normalizeText($body['note'] ?? '');

        if (!in_array($decision, ['Accepted', 'Rejected', 'Clarification Requested'], true)) {
            Response::error(400, 'Select Accepted, Rejected, or Clarification Requested.');
        }
        if ($decision !== 'Accepted' && mb_strlen($note) < 5) {
            Response::error(400, 'Provide an explanation when rejecting or requesting clarification.');
        }

        Database::transaction(static function (PDO $db) use ($eventId, $user, $decision, $note, $request): void {
            $stmt = $db->prepare('SELECT * FROM event_requests WHERE id = ? AND company_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$eventId, $user['companyId']]);
            $ev = $stmt->fetch();
            if (!$ev) {
                throw new HttpException(404, 'Event request not found.');
            }

            $db->prepare(
                'UPDATE event_requests SET request_status = ?, company_response_note = ?, responded_by_user_id = ?, responded_at = UTC_TIMESTAMP() WHERE id = ?'
            )->execute([$decision, $note ?: null, $user['id'], $eventId]);

            $db->prepare("INSERT INTO event_status_history (id, event_request_id, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, 'company', ?)")
               ->execute([Validator::generateId('esh'), $eventId, $decision, $note ?: ('Responded by ' . $user['companyName']), $user['id'], $user['recruiterName'] ?: $user['companyName']]);

            NotificationService::notify($db, $ev['requested_by_user_id'], 'event_request', "Event request {$decision}: " . $ev['title'], $note ?: ("Responded by " . $user['companyName']), 'institute', 'events', $eventId);
            AuditLogger::log($db, $user['id'], 'company', 'event_request.responded', 'event_request', $eventId, $note, ['decision' => $decision], $request->ip);
        });

        Response::json(200, ['message' => "Event request marked {$decision}."]);
    }

    public static function assignEventRepresentative(Request $request, string $eventId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $nameCheck = Validator::validatePersonName($body['name'] ?? '', 'Representative name');
        if (!$nameCheck['valid']) $errors['name'] = $nameCheck['error'];
        $titleCheck = Validator::validateRoleTitle($body['title'] ?? '', 'Company position / title', 120);
        if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];
        $expCheck = Validator::validateText($body['expertise'] ?? '', 'Relevant expertise', 3, 255, true, true);
        if (!$expCheck['valid']) $errors['expertise'] = $expCheck['error'];
        $experienceCheck = Validator::validateText($body['experience'] ?? '', 'Relevant experience', 3, 255, true, true);
        if (!$experienceCheck['valid']) $errors['experience'] = $experienceCheck['error'];
        $bioCheck = Validator::validateText($body['biography'] ?? '', 'Short professional biography', 15, 1500, true, true);
        if (!$bioCheck['valid']) $errors['biography'] = $bioCheck['error'];

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted representative fields.', $errors);
        }

        Database::transaction(static function (PDO $db) use ($eventId, $user, $nameCheck, $titleCheck, $expCheck, $experienceCheck, $bioCheck, $request): void {
            $evStmt = $db->prepare("SELECT * FROM event_requests WHERE id = ? AND company_id = ? AND request_status = 'Accepted' LIMIT 1 FOR UPDATE");
            $evStmt->execute([$eventId, $user['companyId']]);
            $ev = $evStmt->fetch();
            if (!$ev) {
                throw new HttpException(400, 'Accepted event request not found.');
            }

            $prevStmt = $db->prepare('SELECT id FROM event_representatives WHERE event_request_id = ? AND is_current = 1 LIMIT 1');
            $prevStmt->execute([$eventId]);
            $wasUpdate = (bool)$prevStmt->fetch();

            $db->prepare('UPDATE event_representatives SET is_current = 0 WHERE event_request_id = ?')->execute([$eventId]);
            $db->prepare(
                'INSERT INTO event_representatives (id, event_request_id, company_id, name, title, expertise, experience, biography, updated_by_user_id, is_current)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)'
            )->execute([
                Validator::generateId('evrep'),
                $eventId,
                $user['companyId'],
                $nameCheck['value'],
                $titleCheck['value'],
                $expCheck['value'],
                $experienceCheck['value'],
                $bioCheck['value'],
                $user['id'],
            ]);

            $db->prepare("INSERT INTO event_status_history (id, event_request_id, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, 'Accepted', ?, ?, 'company', ?)")
               ->execute([
                   Validator::generateId('esh'),
                   $eventId,
                   ($wasUpdate ? 'Updated' : 'Assigned') . ' company representative: ' . $nameCheck['value'] . ' (' . $titleCheck['value'] . ').',
                   $user['id'],
                   $user['recruiterName'] ?: $user['companyName'],
               ]);

            NotificationService::notify(
                $db,
                $ev['requested_by_user_id'],
                'event_representative',
                ($wasUpdate ? 'Event representative updated: ' : 'Event representative assigned: ') . $ev['title'],
                $nameCheck['value'] . ' (' . $titleCheck['value'] . ')',
                'institute',
                'events',
                $eventId
            );
            AuditLogger::log($db, $user['id'], 'company', 'event_representative.saved', 'event_request', $eventId, null, ['representative' => $nameCheck['value']], $request->ip);
        });

        Response::json(200, ['message' => 'Event representative details saved.']);
    }

    public static function respondCollaboration(Request $request, string $collabId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $decision = Validator::normalizeText($body['decision'] ?? '');
        if ($decision === 'Changes Requested') $decision = 'Clarification Requested';
        $note = Validator::normalizeText($body['note'] ?? '');

        if (!in_array($decision, ['Accepted', 'Rejected', 'Clarification Requested', 'Clarification Provided'], true)) {
            Response::error(400, 'Select Accepted, Rejected, or Clarification Requested.');
        }
        if ($decision !== 'Accepted' && mb_strlen($note) < 5) {
            Response::error(400, 'Provide an explanation when rejecting or requesting/providing clarification.');
        }

        Database::transaction(static function (PDO $db) use ($collabId, $user, $decision, $note, $request): void {
            $stmt = $db->prepare('SELECT * FROM faculty_collaborations WHERE id = ? AND company_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$collabId, $user['companyId']]);
            $collab = $stmt->fetch();
            if (!$collab) {
                throw new HttpException(404, 'Collaboration request not found.');
            }
            if ($collab['initiated_by_role'] === 'company') {
                if ($decision === 'Clarification Provided') {
                    $db->prepare("UPDATE faculty_collaborations SET status = 'Pending' WHERE id = ?")->execute([$collabId]);
                    $db->prepare("INSERT INTO collaboration_status_history (id, collaboration_id, status, note, actor_user_id, actor_role) VALUES (?, ?, 'Pending', ?, ?, 'company')")
                       ->execute([Validator::generateId('csh'), $collabId, 'Clarification provided: ' . $note, $user['id']]);
                    NotificationService::notify($db, $collab['faculty_user_id'], 'collaboration', 'Clarification provided: ' . $collab['title'], $note, 'faculty', 'collaborations', $collabId);
                    return;
                }
                throw new HttpException(403, 'Only the recipient faculty member can accept or reject a company-initiated request.');
            }
            if ($decision === 'Clarification Provided') {
                throw new HttpException(400, 'Use Accepted, Rejected, or Clarification Requested when responding to faculty.');
            }

            $db->prepare('UPDATE faculty_collaborations SET status = ? WHERE id = ?')->execute([$decision, $collabId]);
            $db->prepare(
                "INSERT INTO collaboration_status_history (id, collaboration_id, status, note, actor_user_id, actor_role)
                 VALUES (?, ?, ?, ?, ?, 'company')"
            )->execute([Validator::generateId('csh'), $collabId, $decision, $note ?: ("Responded by " . $user['companyName']), $user['id']]);

            NotificationService::notify($db, $collab['faculty_user_id'], 'collaboration', "Collaboration {$decision}: " . $collab['title'], $note ?: ($user['companyName'] . ' responded.'), 'faculty', 'collaborations', $collabId);
            AuditLogger::log($db, $user['id'], 'company', 'collaboration.responded', 'faculty_collaboration', $collabId, $note, ['decision' => $decision], $request->ip);
        });

        Response::json(200, ['message' => "Collaboration updated to {$decision}."]);
    }

    public static function createCollaboration(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $facultyUserId = Validator::normalizeText($body['facultyUserId'] ?? '');
        $typeCheck = Validator::validateRoleTitle($body['collaborationType'] ?? '', 'Collaboration type', 80);
        if (!$typeCheck['valid']) $errors['collaborationType'] = $typeCheck['error'];
        $titleCheck = Validator::validateRoleTitle($body['title'] ?? '', 'Collaboration title', 180);
        if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];
        $descCheck = Validator::validateText($body['description'] ?? '', 'Description', 15, 2000, true, true);
        if (!$descCheck['valid']) $errors['description'] = $descCheck['error'];
        $startCheck = Validator::validateDate($body['proposedStartDate'] ?? null, 'Proposed start date', false);
        if (!$startCheck['valid']) $errors['proposedStartDate'] = $startCheck['error'];
        $endCheck = Validator::validateDate($body['proposedEndDate'] ?? null, 'Proposed end date', false);
        if (!$endCheck['valid']) $errors['proposedEndDate'] = $endCheck['error'];

        $pdo = Database::connection();
        $facStmt = $pdo->prepare(
            "SELECT u.id, u.full_name, fp.institution_id
             FROM users u
             INNER JOIN faculty_profiles fp ON fp.user_id = u.id
             WHERE u.id = ? AND u.role = 'faculty' AND u.verification_status = 'Verified' AND u.is_active = 1
             LIMIT 1"
        );
        $facStmt->execute([$facultyUserId]);
        $faculty = $facStmt->fetch();
        if (!$faculty) {
            $errors['facultyUserId'] = 'Select an active, verified faculty member.';
        }

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted collaboration fields.', $errors);
        }

        $collabId = Database::transaction(static function (PDO $db) use ($user, $faculty, $typeCheck, $titleCheck, $descCheck, $startCheck, $endCheck, $body, $request): string {
            $id = Validator::generateId('fcol');
            $db->prepare(
                "INSERT INTO faculty_collaborations
                 (id, institution_id, faculty_user_id, company_id, initiated_by_role, initiated_by_user_id,
                  collaboration_type, title, description, proposed_start_date, proposed_end_date,
                  participants_needed, expertise_needed, status)
                 VALUES (?, ?, ?, ?, 'company', ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')"
            )->execute([
                $id,
                $faculty['institution_id'],
                $faculty['id'],
                $user['companyId'],
                $user['id'],
                $typeCheck['value'],
                $titleCheck['value'],
                $descCheck['value'],
                $startCheck['value'],
                $endCheck['value'],
                Validator::normalizeText($body['participantsNeeded'] ?? ''),
                Validator::normalizeText($body['expertiseNeeded'] ?? ''),
            ]);

            $db->prepare(
                "INSERT INTO collaboration_status_history (id, collaboration_id, status, note, actor_user_id, actor_role)
                 VALUES (?, ?, 'Pending', ?, ?, 'company')"
            )->execute([Validator::generateId('csh'), $id, 'Collaboration request initiated by ' . $user['companyName'] . '.', $user['id']]);

            NotificationService::notify($db, $faculty['id'], 'collaboration', 'New collaboration request: ' . $titleCheck['value'], 'From ' . $user['companyName'] . '.', 'faculty', 'collaborations', $id);
            AuditLogger::log($db, $user['id'], 'company', 'collaboration.created', 'faculty_collaboration', $id, null, null, $request->ip);
            return $id;
        });

        Response::json(201, ['message' => 'Collaboration request sent to ' . $faculty['full_name'] . '.', 'id' => $collabId]);
    }

    public static function updateFacultyApplicationStatus(Request $request, string $appId): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $status = Validator::normalizeText($body['status'] ?? '');
        $note = Validator::normalizeText($body['note'] ?? '');
        $interviewStage = Validator::normalizeText($body['interviewStage'] ?? '');
        $interviewDate = Validator::normalizeText($body['interviewDate'] ?? '') ?: null;
        $interviewNotes = Validator::normalizeText($body['interviewNotes'] ?? '');

        if (!in_array($status, Catalog::APPLICATION_STATUSES, true)) {
            Response::error(400, 'Select a valid application status.');
        }

        Database::transaction(static function (PDO $db) use ($appId, $user, $status, $note, $interviewStage, $interviewDate, $interviewNotes, $request): void {
            $stmt = $db->prepare(
                'SELECT fa.*, o.title AS opp_title
                 FROM faculty_applications fa
                 INNER JOIN opportunities o ON o.id = fa.opportunity_id
                 WHERE fa.id = ? AND fa.company_id = ? LIMIT 1 FOR UPDATE'
            );
            $stmt->execute([$appId, $user['companyId']]);
            $app = $stmt->fetch();
            if (!$app) {
                throw new HttpException(404, 'Faculty application not found.');
            }

            $db->prepare('UPDATE faculty_applications SET status = ?, interview_stage = COALESCE(NULLIF(?, \'\'), interview_stage), interview_date = COALESCE(?, interview_date), interview_notes = COALESCE(NULLIF(?, \'\'), interview_notes) WHERE id = ?')
               ->execute([$status, $interviewStage, $interviewDate, $interviewNotes, $appId]);
            $db->prepare(
                "INSERT INTO faculty_application_status_history (id, application_id, status, note, actor_user_id, actor_role, actor_name)
                 VALUES (?, ?, ?, ?, ?, 'company', ?)"
            )->execute([Validator::generateId('fash'), $appId, $status, $note ?: ('Status updated by ' . ($user['recruiterName'] ?: $user['companyName'])), $user['id'], $user['recruiterName'] ?: $user['companyName']]);

            NotificationService::notify($db, $app['faculty_user_id'], 'faculty_application', 'Application update: ' . $app['opp_title'], 'Status updated to ' . $status . ($note ? " ({$note})" : ''), 'faculty', 'opportunities', $app['opportunity_id']);
            AuditLogger::log($db, $user['id'], 'company', 'faculty_application.status_updated', 'faculty_application', $appId, $note, ['status' => $status], $request->ip);
        });

        Response::json(200, ['message' => "Faculty application status updated to {$status}."]);
    }

    public static function createOrUpdateFacultyEngagement(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $pdo = Database::connection();

        if (!empty($body['engagementId'])) {
            $engId = (string)$body['engagementId'];
            $stmt = $pdo->prepare('SELECT * FROM faculty_engagements WHERE id = ? AND company_id = ? LIMIT 1');
            $stmt->execute([$engId, $user['companyId']]);
            $eng = $stmt->fetch();
            if (!$eng) Response::error(404, 'Faculty engagement not found.');

            $status = Validator::normalizeText($body['progressStatus'] ?? $eng['progress_status']);
            if (!in_array($status, Catalog::INTERNSHIP_PROGRESS_STATUSES, true)) {
                Response::error(400, 'Select a valid progress status.');
            }
            $compSummary = array_key_exists('completionSummary', $body) ? Validator::normalizeText($body['completionSummary']) : $eng['completion_summary'];
            $completedAt = $status === 'Completed' ? ($eng['completed_at'] ?: gmdate('Y-m-d H:i:s')) : $eng['completed_at'];

            Database::transaction(static function (PDO $db) use ($engId, $status, $compSummary, $completedAt, $body, $user, $eng, $request): void {
                $db->prepare('UPDATE faculty_engagements SET progress_status = ?, completion_summary = ?, completed_at = ? WHERE id = ?')
                   ->execute([$status, $compSummary ?: null, $completedAt, $engId]);

                if (!empty($body['mentorFeedback'])) {
                    $fb = Validator::normalizeText($body['mentorFeedback']);
                    $db->prepare(
                        "INSERT INTO faculty_engagement_feedback (id, target_type, target_id, faculty_user_id, author_user_id, author_role, author_name, comment)
                         VALUES (?, 'engagement', ?, ?, ?, 'company', ?, ?)"
                    )->execute([Validator::generateId('fefb'), $engId, $eng['faculty_user_id'], $user['id'], $user['recruiterName'] ?: $user['companyName'], $fb]);
                }
                NotificationService::notify($db, $eng['faculty_user_id'], 'faculty_engagement', 'Engagement update: ' . $eng['title'], "Progress status: {$status}", 'faculty', 'research', $engId);
                AuditLogger::log($db, $user['id'], 'company', 'faculty_engagement.updated', 'faculty_engagement', $engId, null, ['status' => $status], $request->ip);
            });
            Response::json(200, ['message' => 'Faculty engagement updated.']);
        }

        $appId = Validator::normalizeText($body['facultyApplicationId'] ?? '');
        $collabId = Validator::normalizeText($body['collaborationId'] ?? '');
        $sd = Validator::validateDate($body['startDate'] ?? null, 'Start date', false);
        $ed = Validator::validateDate($body['endDate'] ?? null, 'End date', false);

        if ($appId !== '') {
            $appStmt = $pdo->prepare(
                "SELECT fa.*, o.title, o.type, o.delivery_mode, o.location
                 FROM faculty_applications fa
                 INNER JOIN opportunities o ON o.id = fa.opportunity_id
                 WHERE fa.id = ? AND fa.company_id = ? AND fa.status = 'Selected' LIMIT 1"
            );
            $appStmt->execute([$appId, $user['companyId']]);
            $app = $appStmt->fetch();
            if (!$app) Response::error(400, 'Select a faculty application with Selected status.');

            $engId = Validator::generateId('feng');
            $pdo->prepare(
                "INSERT INTO faculty_engagements
                 (id, faculty_application_id, opportunity_id, faculty_user_id, company_id, institution_id, engagement_type, title,
                  delivery_mode, location, start_date, end_date, mentor_name, mentor_title, mentor_contact_authorized, progress_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')"
            )->execute([
                $engId, $app['id'], $app['opportunity_id'], $app['faculty_user_id'], $user['companyId'], $app['institution_id'],
                $app['type'], $app['title'], $app['delivery_mode'], $app['location'], $sd['value'], $ed['value'],
                Validator::normalizeText($body['mentorName'] ?? ''), Validator::normalizeText($body['mentorTitle'] ?? ''), Validator::normalizeText($body['mentorContactAuthorized'] ?? ''),
            ]);
            Response::json(201, ['message' => 'Faculty engagement record created.', 'id' => $engId]);
        }

        if ($collabId !== '') {
            $cStmt = $pdo->prepare(
                "SELECT * FROM faculty_collaborations
                 WHERE id = ? AND company_id = ? AND status IN ('Accepted','Active') LIMIT 1"
            );
            $cStmt->execute([$collabId, $user['companyId']]);
            $col = $cStmt->fetch();
            if (!$col) Response::error(400, 'Select an Accepted collaboration request.');

            $engId = Validator::generateId('feng');
            $pdo->prepare(
                "INSERT INTO faculty_engagements
                 (id, collaboration_id, faculty_user_id, company_id, institution_id, engagement_type, title,
                  delivery_mode, location, start_date, end_date, mentor_name, mentor_title, mentor_contact_authorized, progress_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')"
            )->execute([
                $engId, $col['id'], $col['faculty_user_id'], $user['companyId'], $col['institution_id'],
                $col['collaboration_type'], $col['title'],
                Validator::normalizeText($body['deliveryMode'] ?? 'Hybrid') ?: 'Hybrid',
                Validator::normalizeText($body['location'] ?? ''),
                $sd['value'] ?: $col['proposed_start_date'],
                $ed['value'] ?: $col['proposed_end_date'],
                Validator::normalizeText($body['mentorName'] ?? ''), Validator::normalizeText($body['mentorTitle'] ?? ''), Validator::normalizeText($body['mentorContactAuthorized'] ?? ''),
            ]);
            $pdo->prepare("UPDATE faculty_collaborations SET status = 'Active' WHERE id = ?")->execute([$col['id']]);
            Response::json(201, ['message' => 'Faculty engagement created from collaboration.', 'id' => $engId]);
        }

        Response::error(400, 'Provide facultyApplicationId or collaborationId.');
    }

    public static function reports(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], true);
        $companyId = (string)$ctx['user']['companyId'];
        $pdo = Database::connection();

        $period = strtolower(Validator::normalizeText($request->query['period'] ?? 'all'));
        $instId = Validator::normalizeText($request->query['institutionId'] ?? '');
        $dept = strtolower(Validator::normalizeText($request->query['department'] ?? ''));
        $type = strtolower(Validator::normalizeText($request->query['type'] ?? ''));
        $status = strtolower(Validator::normalizeText($request->query['status'] ?? ''));

        $cutoffTs = 0;
        $periodLabel = 'All recorded activity';
        if ($period === '7d') { $cutoffTs = time() - 7 * 86400; $periodLabel = 'Last 7 days'; }
        elseif ($period === '30d') { $cutoffTs = time() - 30 * 86400; $periodLabel = 'Last 30 days'; }
        elseif ($period === '90d') { $cutoffTs = time() - 90 * 86400; $periodLabel = 'Last 90 days'; }

        $inPeriod = static fn (?string $dt): bool => $cutoffTs === 0 || ($dt !== null && strtotime($dt) >= $cutoffTs);

        $oppStmt = $pdo->prepare('SELECT o.*, i.name AS institution_name FROM opportunities o INNER JOIN institutes i ON i.id = o.institution_id WHERE o.company_id = ?');
        $oppStmt->execute([$companyId]);
        $opps = [];
        foreach ($oppStmt->fetchAll() ?: [] as $row) {
            $o = self::formatOpportunity($pdo, $row);
            if (!$inPeriod($o['createdAt'] ?? $o['updatedAt'])) continue;
            if ($instId !== '' && $o['institutionId'] !== $instId) continue;
            if ($type !== '' && strtolower($o['type']) !== $type) continue;
            $allowedDepts = OpportunityEvaluator::decodeJsonArray($o['eligibility']['allowedDepartments'] ?? []);
            if ($dept !== '' && $allowedDepts !== [] && !in_array($dept, array_map('strtolower', $allowedDepts), true)) continue;
            if ($status !== '' && strtolower($o['institutionApprovalStatus']) !== $status && strtolower($o['effectiveStatus']) !== $status) continue;
            $opps[] = $o;
        }

        $oppByApproval = ['Draft' => 0, 'Pending' => 0, 'Returned' => 0, 'Approved' => 0, 'Rejected' => 0];
        $oppByLifecycle = ['Draft' => 0, 'Active' => 0, 'Paused' => 0, 'Closed' => 0, 'Withdrawn' => 0, 'Expired' => 0];
        $skillMap = [];
        $oppIdSet = [];
        foreach ($opps as $o) {
            $oppIdSet[$o['id']] = true;
            if (isset($oppByApproval[$o['institutionApprovalStatus']])) $oppByApproval[$o['institutionApprovalStatus']]++;
            if (isset($oppByLifecycle[$o['effectiveStatus']])) $oppByLifecycle[$o['effectiveStatus']]++;
            foreach ($o['requiredSkills'] as $sk) {
                $k = trim((string)$sk);
                if ($k !== '') {
                    $skillMap[$k] = $skillMap[$k] ?? ['skill' => $k, 'requiredCount' => 0, 'preferredCount' => 0];
                    $skillMap[$k]['requiredCount']++;
                }
            }
            foreach ($o['preferredSkills'] as $sk) {
                $k = trim((string)$sk);
                if ($k !== '') {
                    $skillMap[$k] = $skillMap[$k] ?? ['skill' => $k, 'requiredCount' => 0, 'preferredCount' => 0];
                    $skillMap[$k]['preferredCount']++;
                }
            }
        }
        $skillDemandTrends = array_values($skillMap);
        usort($skillDemandTrends, static fn (array $a, array $b): int => ($b['requiredCount'] + $b['preferredCount']) <=> ($a['requiredCount'] + $a['preferredCount']));
        $skillDemandTrends = array_slice($skillDemandTrends, 0, 12);

        $allApps = array_values(array_filter(self::buildCompanyApplications($pdo, $companyId), static function (array $a) use ($inPeriod, $instId, $dept, $type, $status, $oppIdSet): bool {
            if (!$inPeriod($a['submittedAt'] ?? $a['updatedAt'])) return false;
            if ($instId !== '' && $a['institutionId'] !== $instId) return false;
            if ($dept !== '' && strtolower((string)($a['candidate']['department'] ?? '')) !== $dept) return false;
            if ($type !== '' && strtolower((string)$a['opportunityType']) !== $type) return false;
            if (($instId !== '' || $dept !== '' || $type !== '') && !isset($oppIdSet[$a['opportunityId']])) return false;
            if ($status !== '' && strtolower((string)$a['status']) !== $status) return false;
            return true;
        }));

        $appsByStage = array_fill_keys(Catalog::APPLICATION_STATUSES, 0);
        $shortlistedOrFurther = 0;
        $selectedCount = 0;
        foreach ($allApps as $a) {
            $appsByStage[$a['status']] = ($appsByStage[$a['status']] ?? 0) + 1;
            if (in_array($a['status'], ['Shortlisted', 'Interview', 'Selected'], true)) $shortlistedOrFurther++;
            if ($a['status'] === 'Selected') $selectedCount++;
        }
        $totalApps = count($allApps);

        $shortlistRate = $totalApps > 0
            ? ['value' => round(($shortlistedOrFurther / $totalApps) * 100, 1) . '%', 'definition' => 'Applications reaching Shortlisted, Interview, or Selected divided by total applications.', 'formula' => "({$shortlistedOrFurther} / {$totalApps}) * 100", 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'definition' => 'Applications reaching Shortlisted, Interview, or Selected divided by total applications.', 'formula' => 'shortlisted_or_beyond / total_applications * 100', 'period' => $periodLabel];
        $selectionRate = $totalApps > 0
            ? ['value' => round(($selectedCount / $totalApps) * 100, 1) . '%', 'definition' => 'Applications marked Selected divided by total applications.', 'formula' => "({$selectedCount} / {$totalApps}) * 100", 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'definition' => 'Applications marked Selected divided by total applications.', 'formula' => 'selected_applications / total_applications * 100', 'period' => $periodLabel];

        $trnStmt = $pdo->prepare('SELECT t.*, i.name AS institution_name FROM trainings t INNER JOIN institutes i ON i.id = t.institution_id WHERE t.company_id = ?');
        $trnStmt->execute([$companyId]);
        $totalSeats = 0; $totalRegs = 0; $cappedCount = 0; $cappedRegs = 0; $trCount = 0;
        foreach ($trnStmt->fetchAll() ?: [] as $row) {
            $t = self::formatTraining($pdo, $row);
            if (!$inPeriod($t['createdAt'] ?? $t['updatedAt'])) continue;
            if ($instId !== '' && $t['institutionId'] !== $instId) continue;
            $trCount++;
            $totalRegs += $t['registeredCount'];
            if ($t['capacity'] !== null) { $cappedCount++; $totalSeats += $t['capacity']; $cappedRegs += $t['registeredCount']; }
        }
        $trainingUtilization = $totalSeats > 0
            ? ['value' => round(($cappedRegs / $totalSeats) * 100, 1) . '%', 'definition' => 'Active registrations in capped training programs divided by total seats across capped programs.', 'formula' => "({$cappedRegs} / {$totalSeats}) * 100", 'period' => $periodLabel]
            : ['value' => 'Not enough data', 'definition' => 'Active registrations in capped training programs divided by total seats across capped programs.', 'formula' => 'active_registrations / total_capacity * 100', 'period' => $periodLabel];

        $intStmt = $pdo->prepare('SELECT progress_status, institution_id, created_at FROM internships WHERE company_id = ?');
        $intStmt->execute([$companyId]);
        $internshipsByStatus = []; $intTotal = 0;
        foreach ($intStmt->fetchAll() ?: [] as $r) {
            if (!$inPeriod($r['created_at']) || ($instId !== '' && $r['institution_id'] !== $instId)) continue;
            $intTotal++;
            $internshipsByStatus[$r['progress_status']] = ($internshipsByStatus[$r['progress_status']] ?? 0) + 1;
        }

        $fengStmt = $pdo->prepare('SELECT progress_status, institution_id, created_at FROM faculty_engagements WHERE company_id = ?');
        $fengStmt->execute([$companyId]);
        $engByStatus = []; $fengTotal = 0;
        foreach ($fengStmt->fetchAll() ?: [] as $r) {
            if (!$inPeriod($r['created_at']) || ($instId !== '' && $r['institution_id'] !== $instId)) continue;
            $fengTotal++;
            $engByStatus[$r['progress_status']] = ($engByStatus[$r['progress_status']] ?? 0) + 1;
        }

        $evStmt = $pdo->prepare('SELECT request_status, institution_id, created_at FROM event_requests WHERE company_id = ?');
        $evStmt->execute([$companyId]);
        $eventsByStatus = ['Pending' => 0, 'Accepted' => 0, 'Rejected' => 0, 'Clarification Requested' => 0]; $evTotal = 0;
        foreach ($evStmt->fetchAll() ?: [] as $r) {
            if (!$inPeriod($r['created_at']) || ($instId !== '' && $r['institution_id'] !== $instId)) continue;
            $evTotal++;
            $eventsByStatus[$r['request_status']] = ($eventsByStatus[$r['request_status']] ?? 0) + 1;
        }

        $colStmt = $pdo->prepare('SELECT status, initiated_by_role, institution_id, created_at FROM faculty_collaborations WHERE company_id = ?');
        $colStmt->execute([$companyId]);
        $collabsByStatus = []; $collabsByDir = ['companyToFaculty' => 0, 'facultyToCompany' => 0]; $colTotal = 0;
        foreach ($colStmt->fetchAll() ?: [] as $r) {
            if (!$inPeriod($r['created_at']) || ($instId !== '' && $r['institution_id'] !== $instId)) continue;
            $colTotal++;
            $collabsByStatus[$r['status']] = ($collabsByStatus[$r['status']] ?? 0) + 1;
            if ($r['initiated_by_role'] === 'company') $collabsByDir['companyToFaculty']++;
            else $collabsByDir['facultyToCompany']++;
        }

        Response::json(200, [
            'filters' => ['period' => $period, 'periodLabel' => $periodLabel, 'institutionId' => $instId, 'department' => $dept, 'type' => $type, 'status' => $status],
            'opportunitiesTotal' => count($opps),
            'opportunitiesByApprovalStatus' => $oppByApproval,
            'opportunitiesByLifecycleStatus' => $oppByLifecycle,
            'applicationsTotal' => $totalApps,
            'applicationsByStage' => $appsByStage,
            'shortlistRate' => $shortlistRate,
            'selectionRate' => $selectionRate,
            'internshipsTotal' => $intTotal,
            'internshipsByStatus' => $internshipsByStatus,
            'facultyEngagementsTotal' => $fengTotal,
            'facultyEngagementsByStatus' => $engByStatus,
            'trainingsTotal' => $trCount,
            'trainingRegistrationsTotal' => $totalRegs,
            'cappedTrainingsCount' => $cappedCount,
            'trainingUtilization' => $trainingUtilization,
            'eventRequestsTotal' => $evTotal,
            'eventRequestsByStatus' => $eventsByStatus,
            'collaborationsTotal' => $colTotal,
            'collaborationsByStatus' => $collabsByStatus,
            'collaborationsByDirection' => $collabsByDir,
            'skillDemandTrends' => $skillDemandTrends,
        ]);
    }

    public static function listNotifications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], false);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $stmt = $pdo->prepare('SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60');
        $stmt->execute([$user['id']]);
        $notifications = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $stmt->fetchAll() ?: []);

        $unreadCount = 0;
        foreach ($notifications as $n) {
            if (!$n['isRead']) $unreadCount++;
        }

        $deadlines = [];
        if ($user['verificationStatus'] === 'Verified') {
            $oppStmt = $pdo->prepare('SELECT o.*, i.name AS institution_name FROM opportunities o INNER JOIN institutes i ON i.id = o.institution_id WHERE o.company_id = ?');
            $oppStmt->execute([$user['companyId']]);
            $opps = array_map(static fn (array $o): array => self::formatOpportunity($pdo, $o), $oppStmt->fetchAll() ?: []);

            $trnStmt = $pdo->prepare('SELECT t.*, i.name AS institution_name FROM trainings t INNER JOIN institutes i ON i.id = t.institution_id WHERE t.company_id = ?');
            $trnStmt->execute([$user['companyId']]);
            $trns = array_map(static fn (array $t): array => self::formatTraining($pdo, $t), $trnStmt->fetchAll() ?: []);

            $evStmt = $pdo->prepare('SELECT er.*, i.name AS institution_name FROM event_requests er INNER JOIN institutes i ON i.id = er.institution_id WHERE er.company_id = ?');
            $evStmt->execute([$user['companyId']]);
            $evs = array_map(static fn (array $e): array => self::formatEvent($pdo, $e), $evStmt->fetchAll() ?: []);

            $deadlines = self::upcomingDeadlines($opps, $trns, $evs);
        }

        Response::json(200, ['notifications' => $notifications, 'unreadCount' => $unreadCount, 'upcomingDeadlines' => $deadlines]);
    }

    public static function markAllNotificationsRead(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['company'], false);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    public static function markNotificationRead(Request $request, string $notifId): never
    {
        $ctx = Auth::requireRole($request, ['company'], false);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')->execute([$notifId, $ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }
}
