<?php

declare(strict_types=1);

namespace Portal\Modules\Faculty;

use PDO;
use Portal\Core\AuditLogger;
use Portal\Core\Auth;
use Portal\Core\Catalog;
use Portal\Core\Database;
use Portal\Core\HttpException;
use Portal\Core\NotificationService;
use Portal\Core\Request;
use Portal\Core\Response;
use Portal\Core\Validator;
use Portal\Modules\Shared\OpportunityEvaluator;

final class FacultyController
{
    private static function fetchProfileRow(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM faculty_profiles WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if (!$row) {
            throw new HttpException(404, 'Faculty profile record not found.');
        }
        return $row;
    }

    private static function formatProfile(array $row, array $user): array
    {
        $prefs = OpportunityEvaluator::decodeJsonArray($row['collaboration_preferences_json'] ?? '{}');
        return [
            'userId' => $row['user_id'],
            'fullName' => $user['fullName'] ?? '',
            'email' => $user['email'] ?? '',
            'phone' => $user['phone'] ?? '',
            'institutionId' => $row['institution_id'],
            'institutionName' => $user['institutionName'] ?? '',
            'department' => $row['department'],
            'designation' => $row['designation'],
            'headline' => (string)($row['headline'] ?? ''),
            'bio' => (string)($row['bio'] ?? ''),
            'expertise' => (string)($row['expertise'] ?? ''),
            'subjectsTechnologies' => OpportunityEvaluator::decodeJsonArray($row['subjects_technologies_json'] ?? '[]'),
            'researchInterests' => OpportunityEvaluator::decodeJsonArray($row['research_interests_json'] ?? '[]'),
            'collaborationInterests' => OpportunityEvaluator::decodeJsonArray($row['collaboration_interests_json'] ?? '[]'),
            'preferredModes' => OpportunityEvaluator::decodeJsonArray($prefs['preferredModes'] ?? []),
            'availability' => (string)($row['availability'] ?? ''),
            'linkedinUrl' => (string)($row['linkedin_url'] ?? ''),
            'scholarUrl' => (string)($row['scholar_url'] ?? ''),
            'shareContactWithPartners' => (int)($row['share_contact_with_partners'] ?? 0) === 1,
            'updatedAt' => $row['updated_at'] ?? null,
        ];
    }

    private static function sharingDisclosure(array $profile): array
    {
        $contactShared = !empty($profile['shareContactWithPartners']);
        return [
            'sharedWithInstitution' => [
                'Full name, institutional email, department, and designation',
                'Verification status, training/FDP registrations, collaboration requests, engagements, and completion records',
            ],
            'sharedWithCompaniesOnAction' => [
                'Full name, institution, department, designation, expertise, subjects/technologies, and collaboration interests when you apply or collaborate',
                $contactShared
                    ? 'Contact phone is currently enabled to be shared with partner companies on your applications and collaborations'
                    : 'Contact phone is kept private and is NOT shared with partner companies',
            ],
            'keptPrivate' => [
                'Password and session credentials',
                'Unrelated student records and private institutional review notes',
                $contactShared ? 'Personal account settings' : 'Phone number (unless you opt in above)',
            ],
        ];
    }

    private static function formatFacultyApplication(PDO $pdo, array $a): array
    {
        $hStmt = $pdo->prepare(
            'SELECT status, note, actor_role AS actorRole, created_at AS createdAt
             FROM faculty_application_status_history
             WHERE application_id = ?
             ORDER BY created_at ASC'
        );
        $hStmt->execute([$a['id']]);
        return [
            'id' => $a['id'],
            'opportunityId' => $a['opportunity_id'],
            'opportunityTitle' => $a['opportunity_title'] ?? null,
            'opportunityType' => $a['opportunity_type'] ?? null,
            'companyId' => $a['company_id'],
            'companyName' => $a['company_name'] ?? null,
            'deliveryMode' => $a['delivery_mode'] ?? null,
            'location' => $a['location'] ?? null,
            'coverNote' => $a['cover_note'] ?? '',
            'proposedContribution' => $a['proposed_contribution'] ?? '',
            'status' => $a['status'],
            'submittedAt' => $a['submitted_at'],
            'updatedAt' => $a['updated_at'],
            'statusHistory' => $hStmt->fetchAll() ?: [],
        ];
    }

    private static function formatTrainingForFaculty(PDO $pdo, array $tr, array $user): array
    {
        $cntStmt = $pdo->prepare(
            "SELECT COUNT(*) FROM training_registrations WHERE training_id = ? AND status <> 'Cancelled'"
        );
        $cntStmt->execute([$tr['id']]);
        $registeredCount = (int)$cntStmt->fetchColumn();

        $myStmt = $pdo->prepare(
            "SELECT * FROM training_registrations WHERE training_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1"
        );
        $myStmt->execute([$tr['id'], $user['id']]);
        $myReg = $myStmt->fetch() ?: null;

        $fbStmt = $pdo->prepare(
            "SELECT id, author_role AS authorRole, author_name AS authorName, comment, created_at AS createdAt
             FROM faculty_engagement_feedback
             WHERE target_type = 'training' AND target_id = ? AND faculty_user_id = ?
             ORDER BY created_at DESC"
        );
        $fbStmt->execute([$tr['id'], $user['id']]);
        $feedback = $fbStmt->fetchAll() ?: [];

        $capacity = $tr['capacity'] !== null ? (int)$tr['capacity'] : null;
        $seatsRemaining = $capacity !== null ? max(0, $capacity - $registeredCount) : null;
        $isFull = $capacity !== null && $seatsRemaining <= 0;
        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($tr['registration_deadline'] ?? null);

        $elig = OpportunityEvaluator::decodeJsonArray($tr['eligibility_json'] ?? '{}');
        $blockers = [];
        if ($user['verificationStatus'] !== 'Verified') {
            $blockers[] = 'Your faculty account must be verified by your institution.';
        }
        $allowedDepts = OpportunityEvaluator::decodeJsonArray($elig['allowedDepartments'] ?? []);
        if ($allowedDepts !== [] && !in_array($user['department'], $allowedDepts, true)) {
            $blockers[] = 'Restricted to departments: ' . implode(', ', $allowedDepts) . '.';
        }
        $allowedDesigs = OpportunityEvaluator::decodeJsonArray($elig['allowedDesignations'] ?? []);
        if ($allowedDesigs !== [] && !in_array($user['designation'], $allowedDesigs, true)) {
            $blockers[] = 'Restricted to designations: ' . implode(', ', $allowedDesigs) . '.';
        }

        $isPaid = (int)$tr['is_paid'] === 1 && (float)$tr['price'] > 0;
        $priceDisplay = $isPaid ? ($tr['currency'] . ' ' . number_format((float)$tr['price'], 2)) : 'Free';

        return [
            'id' => $tr['id'],
            'companyId' => $tr['company_id'],
            'companyName' => $tr['company_name'],
            'title' => $tr['title'],
            'description' => $tr['description'],
            'topics' => OpportunityEvaluator::decodeJsonArray($tr['topics_json'] ?? '[]'),
            'audience' => OpportunityEvaluator::decodeJsonArray($tr['audience_json'] ?? '[]'),
            'eligibility' => $elig,
            'deliveryMode' => $tr['delivery_mode'],
            'location' => $tr['location'],
            'duration' => $tr['duration'],
            'scheduleText' => $tr['schedule_text'],
            'startDate' => $tr['start_date'],
            'endDate' => $tr['end_date'],
            'registrationDeadline' => $tr['registration_deadline'],
            'capacity' => $capacity,
            'registeredCount' => $registeredCount,
            'seatsRemaining' => $seatsRemaining,
            'isFull' => $isFull,
            'deadlinePassed' => $deadlinePassed,
            'isPaid' => $isPaid,
            'price' => (float)$tr['price'],
            'currency' => $tr['currency'],
            'priceDisplay' => $priceDisplay,
            'feeIncludes' => $tr['fee_includes'] ?? '',
            'paymentTerms' => $tr['payment_terms'] ?? '',
            'cancellationTerms' => $tr['cancellation_terms'] ?? '',
            'programStatus' => $tr['program_status'],
            'eligibilityStatus' => $blockers === [] ? 'Eligible' : 'Not eligible',
            'eligibilityBlockers' => $blockers,
            'myRegistration' => $myReg ? [
                'id' => $myReg['id'],
                'status' => $myReg['status'],
                'completionSummary' => $myReg['completion_summary'] ?? null,
                'completedAt' => $myReg['completed_at'] ?? null,
                'registeredAt' => $myReg['registered_at'],
            ] : null,
            'feedback' => $feedback,
            'canRegister' =>
                $user['verificationStatus'] === 'Verified' &&
                $myReg === null &&
                !$isFull &&
                !$deadlinePassed &&
                in_array($tr['program_status'], ['Upcoming', 'Ongoing'], true) &&
                $blockers === [],
        ];
    }

    private static function formatEventForFaculty(PDO $pdo, array $ev, array $user): array
    {
        $cntStmt = $pdo->prepare(
            "SELECT COUNT(*) FROM event_registrations WHERE event_request_id = ? AND status <> 'Cancelled'"
        );
        $cntStmt->execute([$ev['id']]);
        $registeredCount = (int)$cntStmt->fetchColumn();

        $myStmt = $pdo->prepare(
            "SELECT * FROM event_registrations WHERE event_request_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1"
        );
        $myStmt->execute([$ev['id'], $user['id']]);
        $myReg = $myStmt->fetch() ?: null;

        $repStmt = $pdo->prepare(
            'SELECT name, title, expertise, experience, biography FROM event_representatives WHERE event_request_id = ? AND is_current = 1 LIMIT 1'
        );
        $repStmt->execute([$ev['id']]);
        $rep = $repStmt->fetch() ?: null;

        $fbStmt = $pdo->prepare(
            "SELECT id, author_role AS authorRole, author_name AS authorName, comment, created_at AS createdAt
             FROM faculty_engagement_feedback
             WHERE target_type = 'event' AND target_id = ? AND faculty_user_id = ?
             ORDER BY created_at DESC"
        );
        $fbStmt->execute([$ev['id'], $user['id']]);
        $feedback = $fbStmt->fetchAll() ?: [];

        $capacity = $ev['capacity'] !== null ? (int)$ev['capacity'] : null;
        $seatsRemaining = $capacity !== null ? max(0, $capacity - $registeredCount) : null;
        $isFull = $capacity !== null && $seatsRemaining <= 0;
        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($ev['registration_deadline'] ?? null);

        return [
            'id' => $ev['id'],
            'companyId' => $ev['company_id'],
            'companyName' => $ev['company_name'] ?? '',
            'title' => $ev['title'],
            'type' => $ev['event_type'],
            'topic' => $ev['topic'],
            'description' => $ev['description'],
            'eventDate' => $ev['event_date'],
            'startTime' => $ev['start_time'],
            'endTime' => $ev['end_time'],
            'timezone' => $ev['timezone'],
            'deliveryMode' => $ev['delivery_mode'],
            'venueOrAccess' => $ev['venue_or_access'],
            'intendedAudience' => $ev['intended_audience'],
            'audience' => OpportunityEvaluator::decodeJsonArray($ev['audience_json'] ?? '[]'),
            'registrationDeadline' => $ev['registration_deadline'],
            'capacity' => $capacity,
            'registeredCount' => $registeredCount,
            'seatsRemaining' => $seatsRemaining,
            'isFull' => $isFull,
            'deadlinePassed' => $deadlinePassed,
            'representativeInfo' => $rep ? [
                'name' => $rep['name'],
                'title' => $rep['title'],
                'expertise' => $rep['expertise'],
                'experience' => $rep['experience'],
                'biography' => $rep['biography'],
                'organization' => $ev['company_name'] ?? '',
            ] : null,
            'myRegistration' => $myReg ? [
                'id' => $myReg['id'],
                'status' => $myReg['status'],
                'note' => $myReg['note'] ?? '',
                'registeredAt' => $myReg['registered_at'],
            ] : null,
            'feedback' => $feedback,
            'canRegister' =>
                $user['verificationStatus'] === 'Verified' &&
                $myReg === null &&
                !$isFull &&
                !$deadlinePassed,
        ];
    }

    private static function formatCollaboration(PDO $pdo, array $c): array
    {
        $hStmt = $pdo->prepare(
            'SELECT status, note, actor_role AS actorRole, created_at AS createdAt
             FROM collaboration_status_history
             WHERE collaboration_id = ?
             ORDER BY created_at ASC'
        );
        $hStmt->execute([$c['id']]);
        return [
            'id' => $c['id'],
            'institutionId' => $c['institution_id'],
            'facultyUserId' => $c['faculty_user_id'],
            'companyId' => $c['company_id'],
            'companyName' => $c['company_name'] ?? '',
            'initiatedByRole' => $c['initiated_by_role'],
            'initiatedByUserId' => $c['initiated_by_user_id'],
            'collaborationType' => $c['collaboration_type'],
            'title' => $c['title'],
            'description' => $c['description'],
            'proposedStartDate' => $c['proposed_start_date'],
            'proposedEndDate' => $c['proposed_end_date'],
            'participantsNeeded' => $c['participants_needed'] ?? '',
            'expertiseNeeded' => $c['expertise_needed'] ?? '',
            'status' => $c['status'],
            'createdAt' => $c['created_at'],
            'updatedAt' => $c['updated_at'],
            'statusHistory' => $hStmt->fetchAll() ?: [],
        ];
    }

    private static function formatEngagement(PDO $pdo, array $e): array
    {
        $fbStmt = $pdo->prepare(
            "SELECT id, author_role AS authorRole, author_name AS authorName, comment, created_at AS createdAt
             FROM faculty_engagement_feedback
             WHERE target_type = 'engagement' AND target_id = ?
             ORDER BY created_at DESC"
        );
        $fbStmt->execute([$e['id']]);
        return [
            'id' => $e['id'],
            'facultyApplicationId' => $e['faculty_application_id'],
            'collaborationId' => $e['collaboration_id'],
            'opportunityId' => $e['opportunity_id'],
            'facultyUserId' => $e['faculty_user_id'],
            'companyId' => $e['company_id'],
            'companyName' => $e['company_name'] ?? '',
            'engagementType' => $e['engagement_type'],
            'title' => $e['title'],
            'deliveryMode' => $e['delivery_mode'],
            'location' => $e['location'] ?? '',
            'startDate' => $e['start_date'],
            'endDate' => $e['end_date'],
            'mentorName' => $e['mentor_name'] ?? '',
            'mentorTitle' => $e['mentor_title'] ?? '',
            'mentorContactAuthorized' => $e['mentor_contact_authorized'] ?? '',
            'progressStatus' => $e['progress_status'],
            'milestones' => OpportunityEvaluator::decodeJsonArray($e['milestones_json'] ?? '[]'),
            'completionSummary' => $e['completion_summary'] ?? '',
            'completedAt' => $e['completed_at'],
            'feedback' => $fbStmt->fetchAll() ?: [],
            'createdAt' => $e['created_at'],
            'updatedAt' => $e['updated_at'],
        ];
    }

    private static function fetchApprovedOpportunityRows(PDO $pdo, string $institutionId, ?array $user = null): array
    {
        $stmt = $pdo->prepare(
            "SELECT * FROM opportunities
             WHERE institution_id = ?
               AND institution_approval_status = 'Approved'
               AND status = 'Active'
               AND is_active = 1
               AND JSON_CONTAINS(audience_json, '\"faculty\"')
             ORDER BY approved_at DESC, created_at DESC"
        );
        $stmt->execute([$institutionId]);
        $rows = $stmt->fetchAll() ?: [];
        return array_values(array_filter($rows, static function (array $r) use ($user): bool {
            if (OpportunityEvaluator::isDeadlinePassed($r['deadline'] ?? null)) {
                return false;
            }
            if ($user !== null && !OpportunityEvaluator::matchesFacultyRoutingScope($r, $user)) {
                return false;
            }
            return true;
        }));
    }

    public static function overview(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty']);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $profileRow = self::fetchProfileRow($pdo, $user['id']);
        $profile = self::formatProfile($profileRow, $user);

        $collabStmt = $pdo->prepare(
            'SELECT fc.*, c.name AS company_name
             FROM faculty_collaborations fc
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.faculty_user_id = ?
             ORDER BY fc.updated_at DESC'
        );
        $collabStmt->execute([$user['id']]);
        $collaborations = array_map(
            static fn (array $r): array => self::formatCollaboration($pdo, $r),
            $collabStmt->fetchAll() ?: []
        );

        $engStmt = $pdo->prepare(
            'SELECT fe.*, c.name AS company_name
             FROM faculty_engagements fe
             INNER JOIN companies c ON c.id = fe.company_id
             WHERE fe.faculty_user_id = ?
             ORDER BY fe.updated_at DESC'
        );
        $engStmt->execute([$user['id']]);
        $engagements = array_map(
            static fn (array $r): array => self::formatEngagement($pdo, $r),
            $engStmt->fetchAll() ?: []
        );

        $opportunities = [];
        $trainings = [];
        $events = [];
        $applications = [];
        if ($user['verificationStatus'] === 'Verified') {
            $appStmt = $pdo->prepare(
                'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.delivery_mode, o.location, o.company_name
                 FROM faculty_applications fa
                 INNER JOIN opportunities o ON o.id = fa.opportunity_id
                 WHERE fa.faculty_user_id = ?
                 ORDER BY fa.updated_at DESC'
            );
            $appStmt->execute([$user['id']]);
            $appRows = $appStmt->fetchAll() ?: [];
            $appByOpp = [];
            foreach ($appRows as $ar) {
                $formatted = self::formatFacultyApplication($pdo, $ar);
                $applications[] = $formatted;
                $appByOpp[$ar['opportunity_id']] = $formatted;
            }

            foreach (array_slice(self::fetchApprovedOpportunityRows($pdo, $user['institutionId']), 0, 5) as $oppRow) {
                $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM faculty_applications WHERE opportunity_id = ?');
                $cntStmt->execute([$oppRow['id']]);
                $opportunities[] = OpportunityEvaluator::evaluateForFaculty(
                    $oppRow,
                    $user,
                    $profileRow,
                    $appByOpp[$oppRow['id']] ?? null,
                    (int)$cntStmt->fetchColumn()
                );
            }

            $trStmt = $pdo->prepare(
                "SELECT * FROM trainings
                 WHERE institution_id = ? AND institution_approval_status = 'Approved'
                   AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"faculty\"')
                 ORDER BY start_date ASC LIMIT 6"
            );
            $trStmt->execute([$user['institutionId']]);
            foreach ($trStmt->fetchAll() ?: [] as $tr) {
                $trainings[] = self::formatTrainingForFaculty($pdo, $tr, $user);
            }

            $evStmt = $pdo->prepare(
                "SELECT er.*, c.name AS company_name
                 FROM event_requests er
                 INNER JOIN companies c ON c.id = er.company_id
                 WHERE er.institution_id = ? AND er.request_status = 'Accepted'
                   AND er.is_active = 1 AND JSON_CONTAINS(er.audience_json, '\"faculty\"')
                 ORDER BY er.event_date ASC LIMIT 6"
            );
            $evStmt->execute([$user['institutionId']]);
            foreach ($evStmt->fetchAll() ?: [] as $ev) {
                $events[] = self::formatEventForFaculty($pdo, $ev, $user);
            }
        }

        $fbStmt = $pdo->prepare(
            "SELECT id, target_type AS targetType, target_id AS targetId, author_role AS authorRole, author_name AS authorName, comment, created_at AS createdAt
             FROM faculty_engagement_feedback
             WHERE faculty_user_id = ?
             ORDER BY created_at DESC LIMIT 8"
        );
        $fbStmt->execute([$user['id']]);
        $recentFeedback = $fbStmt->fetchAll() ?: [];

        $compStmt = $pdo->query(
            "SELECT id, name, business_details, website FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC"
        );
        $companies = $compStmt->fetchAll() ?: [];

        $unreadStmt = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
        $unreadStmt->execute([$user['id']]);

        Response::json(200, [
            'user' => $user,
            'profile' => $profile,
            'approvedOpportunities' => $opportunities,
            'approvedTrainings' => $trainings,
            'approvedEvents' => $events,
            'applications' => $applications,
            'collaborations' => $collaborations,
            'engagements' => $engagements,
            'recentFeedback' => $recentFeedback,
            'verifiedCompanies' => $companies,
            'collaborationTypes' => Catalog::COLLABORATION_TYPES,
            'unreadNotificationsCount' => (int)$unreadStmt->fetchColumn(),
        ]);
    }

    public static function getProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty']);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $row = self::fetchProfileRow($pdo, $user['id']);
        $profile = self::formatProfile($row, $user);

        Response::json(200, [
            'user' => $user,
            'profile' => $profile,
            'sharingDisclosure' => self::sharingDisclosure($profile),
        ]);
    }

    public static function updateProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty']);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $nameCheck = Validator::validatePersonName($body['fullName'] ?? '', 'Full name');
        if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];

        $phoneCheck = Validator::validatePhone($body['phone'] ?? '', 'Contact phone', false);
        if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];

        $deptCheck = Validator::validateRoleTitle($body['department'] ?? '', 'Department', 120);
        if (!$deptCheck['valid']) $errors['department'] = $deptCheck['error'];

        $desigCheck = Validator::validateRoleTitle($body['designation'] ?? '', 'Designation', 100);
        if (!$desigCheck['valid']) $errors['designation'] = $desigCheck['error'];

        $headlineCheck = Validator::validateText($body['headline'] ?? '', 'Academic headline', 3, 160, false);
        if (!$headlineCheck['valid']) $errors['headline'] = $headlineCheck['error'];

        $bioCheck = Validator::validateText($body['bio'] ?? '', 'Professional bio', 10, 1500, false);
        if (!$bioCheck['valid']) $errors['bio'] = $bioCheck['error'];

        $expertiseCheck = Validator::validateText($body['expertise'] ?? '', 'Areas of expertise', 3, 1000, false);
        if (!$expertiseCheck['valid']) $errors['expertise'] = $expertiseCheck['error'];

        $availCheck = Validator::validateText($body['availability'] ?? '', 'Collaboration availability', 2, 140, false);
        if (!$availCheck['valid']) $errors['availability'] = $availCheck['error'];

        $linkedCheck = Validator::validateSafeUrl($body['linkedinUrl'] ?? '', 'LinkedIn or profile URL', false);
        if (!$linkedCheck['valid']) $errors['linkedinUrl'] = $linkedCheck['error'];

        $scholarCheck = Validator::validateSafeUrl($body['scholarUrl'] ?? '', 'Google Scholar / ORCID URL', false);
        if (!$scholarCheck['valid']) $errors['scholarUrl'] = $scholarCheck['error'];

        if ($errors !== []) {
            Response::error(400, 'Please correct the highlighted profile fields.', $errors);
        }

        $subjects = Validator::parseTagList($body['subjectsTechnologies'] ?? [], 25);
        $research = Validator::parseTagList($body['researchInterests'] ?? [], 20);
        $collabInterests = Validator::parseTagList($body['collaborationInterests'] ?? [], 15);
        $preferredModes = Validator::parseTagList($body['preferredModes'] ?? [], 5);
        $shareContact = !empty($body['shareContactWithPartners']) ? 1 : 0;

        $pdo = Database::connection();
        Database::transaction(static function (PDO $db) use (
            $user, $nameCheck, $phoneCheck, $deptCheck, $desigCheck,
            $headlineCheck, $bioCheck, $expertiseCheck, $availCheck,
            $linkedCheck, $scholarCheck, $subjects, $research, $collabInterests,
            $preferredModes, $shareContact, $request
        ): void {
            $db->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?')
               ->execute([$nameCheck['value'], $phoneCheck['value'] ?: null, $user['id']]);

            $db->prepare(
                'UPDATE faculty_profiles
                 SET department = ?, designation = ?, headline = ?, bio = ?, expertise = ?,
                     research_interests_json = ?, subjects_technologies_json = ?,
                     collaboration_interests_json = ?, collaboration_preferences_json = ?,
                     availability = ?, linkedin_url = ?, scholar_url = ?, share_contact_with_partners = ?
                 WHERE user_id = ?'
            )->execute([
                $deptCheck['value'],
                $desigCheck['value'],
                $headlineCheck['value'] ?: null,
                $bioCheck['value'] ?: null,
                $expertiseCheck['value'] ?: null,
                json_encode($research),
                json_encode($subjects),
                json_encode($collabInterests),
                json_encode(['preferredModes' => $preferredModes]),
                $availCheck['value'] ?: null,
                $linkedCheck['value'] ?: null,
                $scholarCheck['value'] ?: null,
                $shareContact,
                $user['id'],
            ]);

            AuditLogger::log($db, $user['id'], 'faculty', 'faculty.profile_updated', 'faculty_profile', $user['id'], null, null, $request->ip);
        });

        $uStmt = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $uStmt->execute([$user['id']]);
        $hydrated = Auth::hydrateRoleUser($pdo, $uStmt->fetch());
        $row = self::fetchProfileRow($pdo, $user['id']);
        $profile = self::formatProfile($row, $hydrated);

        Response::json(200, [
            'message' => 'Faculty profile saved.',
            'user' => $hydrated,
            'profile' => $profile,
            'sharingDisclosure' => self::sharingDisclosure($profile),
        ]);
    }

    public static function listApprovedOpportunities(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $profileRow = self::fetchProfileRow($pdo, $user['id']);
        $oppRows = self::fetchApprovedOpportunityRows($pdo, $user['institutionId'], $user);

        $appStmt = $pdo->prepare(
            'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.delivery_mode, o.location, o.company_name
             FROM faculty_applications fa
             INNER JOIN opportunities o ON o.id = fa.opportunity_id
             WHERE fa.faculty_user_id = ?'
        );
        $appStmt->execute([$user['id']]);
        $appByOpp = [];
        foreach ($appStmt->fetchAll() ?: [] as $a) {
            $appByOpp[$a['opportunity_id']] = self::formatFacultyApplication($pdo, $a);
        }

        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM faculty_applications WHERE opportunity_id = ?');
        $list = [];
        foreach ($oppRows as $r) {
            $cntStmt->execute([$r['id']]);
            $list[] = OpportunityEvaluator::evaluateForFaculty(
                $r,
                $user,
                $profileRow,
                $appByOpp[$r['id']] ?? null,
                (int)$cntStmt->fetchColumn()
            );
        }

        Response::json(200, ['opportunities' => $list]);
    }

    public static function getOpportunity(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $stmt = $pdo->prepare(
            "SELECT * FROM opportunities
             WHERE id = ? AND institution_id = ?
               AND institution_approval_status = 'Approved'
               AND status = 'Active'
               AND is_active = 1
               AND JSON_CONTAINS(audience_json, '\"faculty\"')
             LIMIT 1"
        );
        $stmt->execute([$oppId, $user['institutionId']]);
        $opp = $stmt->fetch();
        if (!$opp || OpportunityEvaluator::isDeadlinePassed($opp['deadline'] ?? null) || !OpportunityEvaluator::matchesFacultyRoutingScope($opp, $user)) {
            Response::error(404, 'Approved faculty opportunity not found.');
        }

        $profileRow = self::fetchProfileRow($pdo, $user['id']);
        $appStmt = $pdo->prepare(
            'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.delivery_mode, o.location, o.company_name
             FROM faculty_applications fa
             INNER JOIN opportunities o ON o.id = fa.opportunity_id
             WHERE fa.opportunity_id = ? AND fa.faculty_user_id = ? LIMIT 1'
        );
        $appStmt->execute([$oppId, $user['id']]);
        $appRow = $appStmt->fetch();
        $existingApp = $appRow ? self::formatFacultyApplication($pdo, $appRow) : null;

        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM faculty_applications WHERE opportunity_id = ?');
        $cntStmt->execute([$oppId]);

        Response::json(200, [
            'opportunity' => OpportunityEvaluator::evaluateForFaculty(
                $opp,
                $user,
                $profileRow,
                $existingApp,
                (int)$cntStmt->fetchColumn()
            ),
        ]);
    }

    public static function applyToOpportunity(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $coverCheck = Validator::validateText($body['coverNote'] ?? '', 'Application / interest note', 10, 2000, true, true);
        if (!$coverCheck['valid']) {
            Response::error(400, $coverCheck['error'], ['coverNote' => $coverCheck['error']]);
        }
        $contribCheck = Validator::validateText($body['proposedContribution'] ?? '', 'Proposed contribution or plan', 5, 1500, false);
        if (!$contribCheck['valid']) {
            Response::error(400, $contribCheck['error'], ['proposedContribution' => $contribCheck['error']]);
        }

        $created = Database::transaction(static function (PDO $db) use ($oppId, $user, $coverCheck, $contribCheck, $request): array {
            $oppStmt = $db->prepare(
                "SELECT * FROM opportunities
                 WHERE id = ? AND institution_id = ?
                   AND institution_approval_status = 'Approved'
                   AND status = 'Active'
                   AND is_active = 1
                   AND JSON_CONTAINS(audience_json, '\"faculty\"')
                 LIMIT 1 FOR UPDATE"
            );
            $oppStmt->execute([$oppId, $user['institutionId']]);
            $opp = $oppStmt->fetch();
            if (!$opp || !OpportunityEvaluator::matchesFacultyRoutingScope($opp, $user)) {
                throw new HttpException(404, 'Approved faculty opportunity not found.');
            }

            $dupStmt = $db->prepare('SELECT id FROM faculty_applications WHERE opportunity_id = ? AND faculty_user_id = ? LIMIT 1');
            $dupStmt->execute([$oppId, $user['id']]);
            if ($dupStmt->fetch()) {
                throw new HttpException(409, 'You have already submitted an application or registration for this opportunity.');
            }

            if (OpportunityEvaluator::isDeadlinePassed($opp['deadline'] ?? null)) {
                throw new HttpException(400, 'The application deadline for this opportunity has passed.');
            }

            $cntStmt = $db->prepare('SELECT COUNT(*) FROM faculty_applications WHERE opportunity_id = ?');
            $cntStmt->execute([$oppId]);
            $appCount = (int)$cntStmt->fetchColumn();

            $profileRow = self::fetchProfileRow($db, $user['id']);
            $eval = OpportunityEvaluator::evaluateForFaculty($opp, $user, $profileRow, null, $appCount);
            if ($eval['isFull']) {
                throw new HttpException(409, 'This opportunity has reached its participant capacity.');
            }
            if ($eval['eligibilityAssessment']['status'] !== 'Eligible') {
                throw new HttpException(400, 'You do not currently meet all requirements for this opportunity.', [
                    'eligibility' => $eval['eligibilityAssessment']['checks'],
                ]);
            }

            $appId = Validator::generateId('fapp');
            $db->prepare(
                "INSERT INTO faculty_applications
                 (id, opportunity_id, faculty_user_id, institution_id, company_id, cover_note, proposed_contribution, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'Applied')"
            )->execute([
                $appId,
                $oppId,
                $user['id'],
                $user['institutionId'],
                $opp['company_id'],
                $coverCheck['value'],
                $contribCheck['value'] ?: null,
            ]);

            $db->prepare(
                "INSERT INTO faculty_application_status_history (id, application_id, status, note, actor_user_id, actor_role)
                 VALUES (?, ?, 'Applied', ?, ?, 'faculty')"
            )->execute([Validator::generateId('fash'), $appId, 'Faculty application submitted.', $user['id']]);

            if (!empty($opp['created_by_user_id'])) {
                NotificationService::notify(
                    $db,
                    $opp['created_by_user_id'],
                    'faculty_application',
                    'New faculty application: ' . $opp['title'],
                    $user['fullName'] . ' (' . $user['department'] . ', ' . $user['institutionName'] . ') applied.',
                    'company',
                    'opportunities',
                    $oppId
                );
            }
            AuditLogger::log($db, $user['id'], 'faculty', 'faculty_application.created', 'faculty_application', $appId, null, ['opportunityId' => $oppId], $request->ip);

            $fetch = $db->prepare(
                'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.delivery_mode, o.location, o.company_name
                 FROM faculty_applications fa
                 INNER JOIN opportunities o ON o.id = fa.opportunity_id
                 WHERE fa.id = ? LIMIT 1'
            );
            $fetch->execute([$appId]);
            return self::formatFacultyApplication($db, $fetch->fetch());
        });

        Response::json(201, [
            'message' => 'Faculty application submitted.',
            'application' => $created,
        ]);
    }

    public static function listApplications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.delivery_mode, o.location, o.company_name
             FROM faculty_applications fa
             INNER JOIN opportunities o ON o.id = fa.opportunity_id
             WHERE fa.faculty_user_id = ?
             ORDER BY fa.updated_at DESC'
        );
        $stmt->execute([$ctx['user']['id']]);
        $apps = array_map(
            static fn (array $r): array => self::formatFacultyApplication($pdo, $r),
            $stmt->fetchAll() ?: []
        );
        Response::json(200, ['applications' => $apps]);
    }

    public static function listTrainings(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $stmt = $pdo->prepare(
            "SELECT * FROM trainings
             WHERE institution_id = ?
               AND institution_approval_status = 'Approved'
               AND is_active = 1
               AND JSON_CONTAINS(audience_json, '\"faculty\"')
             ORDER BY start_date ASC, created_at DESC"
        );
        $stmt->execute([$user['institutionId']]);
        $rows = $stmt->fetchAll() ?: [];

        $items = array_map(
            static fn (array $tr): array => self::formatTrainingForFaculty($pdo, $tr, $user),
            $rows
        );
        Response::json(200, ['trainings' => $items]);
    }

    public static function registerTraining(Request $request, string $trainingId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $reg = Database::transaction(static function (PDO $db) use ($trainingId, $user, $request): array {
            $trStmt = $db->prepare(
                "SELECT * FROM trainings
                 WHERE id = ? AND institution_id = ? AND institution_approval_status = 'Approved'
                   AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"faculty\"')
                 LIMIT 1 FOR UPDATE"
            );
            $trStmt->execute([$trainingId, $user['institutionId']]);
            $tr = $trStmt->fetch();
            if (!$tr) {
                throw new HttpException(404, 'Approved faculty training or FDP not found.');
            }
            if (!in_array($tr['program_status'], ['Upcoming', 'Ongoing'], true)) {
                throw new HttpException(400, 'This training program is not open for registration.');
            }
            if (OpportunityEvaluator::isDeadlinePassed($tr['registration_deadline'] ?? null)) {
                throw new HttpException(400, 'Registration deadline has passed.');
            }

            $elig = OpportunityEvaluator::decodeJsonArray($tr['eligibility_json'] ?? '{}');
            $allowedDepts = OpportunityEvaluator::decodeJsonArray($elig['allowedDepartments'] ?? []);
            if ($allowedDepts !== [] && !in_array($user['department'], $allowedDepts, true)) {
                throw new HttpException(400, 'This training program is restricted to: ' . implode(', ', $allowedDepts) . '.');
            }
            $allowedDesigs = OpportunityEvaluator::decodeJsonArray($elig['allowedDesignations'] ?? []);
            if ($allowedDesigs !== [] && !in_array($user['designation'], $allowedDesigs, true)) {
                throw new HttpException(400, 'This training program is restricted to designations: ' . implode(', ', $allowedDesigs) . '.');
            }

            $dup = $db->prepare('SELECT id, status FROM training_registrations WHERE training_id = ? AND user_id = ? LIMIT 1 FOR UPDATE');
            $dup->execute([$trainingId, $user['id']]);
            $existing = $dup->fetch();
            if ($existing && $existing['status'] !== 'Cancelled') {
                throw new HttpException(409, 'You are already registered for this program.');
            }

            if ($tr['capacity'] !== null) {
                $cntStmt = $db->prepare("SELECT COUNT(*) FROM training_registrations WHERE training_id = ? AND status <> 'Cancelled'");
                $cntStmt->execute([$trainingId]);
                if ((int)$cntStmt->fetchColumn() >= (int)$tr['capacity']) {
                    throw new HttpException(409, 'Program capacity has been reached.');
                }
            }

            $isPaid = (int)$tr['is_paid'] === 1 && (float)$tr['price'] > 0;
            $status = $isPaid ? 'Pending Fee Confirmation' : 'Registered';

            if ($existing && $existing['status'] === 'Cancelled') {
                $regId = $existing['id'];
                $db->prepare('UPDATE training_registrations SET status = ?, registered_at = UTC_TIMESTAMP() WHERE id = ?')
                   ->execute([$status, $regId]);
            } else {
                $regId = Validator::generateId('treg');
                $db->prepare(
                    'INSERT INTO training_registrations (id, training_id, user_id, user_role, institution_id, status)
                     VALUES (?, ?, ?, ?, ?, ?)'
                )->execute([$regId, $trainingId, $user['id'], 'faculty', $user['institutionId'], $status]);
            }

            NotificationService::notify(
                $db,
                $user['id'],
                'training',
                'Training registration: ' . $tr['title'],
                $isPaid
                    ? ('Status: Pending Fee Confirmation (' . $tr['currency'] . ' ' . number_format((float)$tr['price'], 2) . ').')
                    : 'Your registration is confirmed.',
                'faculty',
                'training',
                $trainingId
            );
            AuditLogger::log($db, $user['id'], 'faculty', 'faculty_training.registered', 'training_registration', $regId, null, ['trainingId' => $trainingId, 'status' => $status], $request->ip);
            return ['id' => $regId, 'status' => $status];
        });

        Response::json(201, ['message' => 'Faculty training registration saved.', 'registration' => $reg]);
    }

    public static function cancelTraining(Request $request, string $trainingId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];

        Database::transaction(static function (PDO $db) use ($trainingId, $user, $request): void {
            $stmt = $db->prepare(
                "SELECT * FROM training_registrations
                 WHERE training_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1 FOR UPDATE"
            );
            $stmt->execute([$trainingId, $user['id']]);
            $reg = $stmt->fetch();
            if (!$reg) {
                throw new HttpException(404, 'Active training registration not found.');
            }
            if ($reg['status'] === 'Completed') {
                throw new HttpException(400, 'Completed training registrations cannot be cancelled.');
            }
            $db->prepare("UPDATE training_registrations SET status = 'Cancelled' WHERE id = ?")->execute([$reg['id']]);
            AuditLogger::log($db, $user['id'], 'faculty', 'faculty_training.cancelled', 'training_registration', $reg['id'], null, null, $request->ip);
        });

        Response::json(200, ['message' => 'Training registration cancelled.']);
    }

    public static function listCollaborations(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT fc.*, c.name AS company_name
             FROM faculty_collaborations fc
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.faculty_user_id = ?
             ORDER BY fc.updated_at DESC'
        );
        $stmt->execute([$ctx['user']['id']]);
        $rows = array_map(
            static fn (array $r): array => self::formatCollaboration($pdo, $r),
            $stmt->fetchAll() ?: []
        );

        $compStmt = $pdo->query(
            "SELECT id, name, business_details, website FROM companies WHERE is_active = 1 AND verification_status = 'Verified' ORDER BY name ASC"
        );

        Response::json(200, [
            'collaborations' => $rows,
            'verifiedCompanies' => $compStmt->fetchAll() ?: [],
            'collaborationTypes' => Catalog::COLLABORATION_TYPES,
        ]);
    }

    public static function createCollaboration(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];

        $companyId = Validator::normalizeText($body['companyId'] ?? '');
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
        if (
            $startCheck['valid'] &&
            $endCheck['valid'] &&
            $startCheck['value'] !== null &&
            $endCheck['value'] !== null &&
            $endCheck['value'] < $startCheck['value']
        ) {
            $errors['proposedEndDate'] = 'Proposed end date cannot be earlier than the start date.';
        }

        $pdo = Database::connection();
        $compStmt = $pdo->prepare("SELECT id, name, created_by_user_id FROM companies WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
        $compStmt->execute([$companyId]);
        $company = $compStmt->fetch();
        if (!$company) {
            $errors['companyId'] = 'Select an active, verified company.';
        }

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted collaboration fields.', $errors);
        }

        $collabId = Database::transaction(static function (PDO $db) use ($user, $company, $typeCheck, $titleCheck, $descCheck, $startCheck, $endCheck, $body, $request): string {
            $id = Validator::generateId('fcol');
            $db->prepare(
                "INSERT INTO faculty_collaborations
                 (id, institution_id, faculty_user_id, company_id, initiated_by_role, initiated_by_user_id,
                  collaboration_type, title, description, proposed_start_date, proposed_end_date,
                  participants_needed, expertise_needed, status)
                 VALUES (?, ?, ?, ?, 'faculty', ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')"
            )->execute([
                $id,
                $user['institutionId'],
                $user['id'],
                $company['id'],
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
                 VALUES (?, ?, 'Pending', ?, ?, 'faculty')"
            )->execute([Validator::generateId('csh'), $id, 'Collaboration request initiated by faculty.', $user['id']]);

            if (!empty($company['created_by_user_id'])) {
                NotificationService::notify($db, $company['created_by_user_id'], 'collaboration', 'New faculty collaboration request: ' . $titleCheck['value'], 'From ' . $user['fullName'] . ' (' . $user['institutionName'] . ').', 'company', 'collaborations', $id);
            }
            AuditLogger::log($db, $user['id'], 'faculty', 'collaboration.created', 'faculty_collaboration', $id, null, null, $request->ip);
            return $id;
        });

        Response::json(201, ['message' => 'Collaboration request sent to ' . $company['name'] . '.', 'id' => $collabId]);
    }

    public static function respondCollaboration(Request $request, string $collabId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $decision = Validator::normalizeText($body['decision'] ?? '');
        if ($decision === 'Changes Requested') {
            $decision = 'Clarification Requested';
        }
        $note = Validator::normalizeText($body['note'] ?? '');

        if (!in_array($decision, ['Accepted', 'Rejected', 'Clarification Requested', 'Clarification Provided'], true)) {
            Response::error(400, 'Select Accepted, Rejected, Clarification Requested, or provide a clarification response.');
        }
        if ($decision !== 'Accepted' && mb_strlen($note) < 5) {
            Response::error(400, 'Provide an explanation (at least 5 characters) when rejecting, requesting clarification, or responding.');
        }

        $resultStatus = Database::transaction(static function (PDO $db) use ($collabId, $user, $decision, $note, $request): string {
            $stmt = $db->prepare('SELECT * FROM faculty_collaborations WHERE id = ? AND faculty_user_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$collabId, $user['id']]);
            $collab = $stmt->fetch();
            if (!$collab) {
                throw new HttpException(404, 'Collaboration request not found.');
            }

            if ($collab['initiated_by_role'] === 'faculty') {
                // Faculty cannot accept/reject their own request, only reply when company asked for clarification
                if ($decision !== 'Clarification Provided' || $collab['status'] !== 'Clarification Requested') {
                    throw new HttpException(403, 'Only the recipient company can accept, reject, or request clarification on a faculty-initiated request.');
                }
                $newStatus = 'Pending';
                $db->prepare('UPDATE faculty_collaborations SET status = ? WHERE id = ?')->execute([$newStatus, $collabId]);
                $db->prepare(
                    "INSERT INTO collaboration_status_history (id, collaboration_id, status, note, actor_user_id, actor_role)
                     VALUES (?, ?, ?, ?, ?, 'faculty')"
                )->execute([Validator::generateId('csh'), $collabId, 'Clarification Provided', $note, $user['id']]);

                $compStmt = $db->prepare('SELECT created_by_user_id FROM companies WHERE id = ? LIMIT 1');
                $compStmt->execute([$collab['company_id']]);
                $compOwner = $compStmt->fetchColumn();
                if ($compOwner) {
                    NotificationService::notify($db, (string)$compOwner, 'collaboration', 'Clarification provided: ' . $collab['title'], $note, 'company', 'collaborations', $collabId);
                }
                AuditLogger::log($db, $user['id'], 'faculty', 'collaboration.clarified', 'faculty_collaboration', $collabId, $note, null, $request->ip);
                return $newStatus;
            }

            if ($decision === 'Clarification Provided') {
                throw new HttpException(400, 'Select Accepted, Rejected, or Clarification Requested for this company-initiated request.');
            }

            $db->prepare('UPDATE faculty_collaborations SET status = ? WHERE id = ?')->execute([$decision, $collabId]);
            $db->prepare(
                "INSERT INTO collaboration_status_history (id, collaboration_id, status, note, actor_user_id, actor_role)
                 VALUES (?, ?, ?, ?, ?, 'faculty')"
            )->execute([Validator::generateId('csh'), $collabId, $decision, $note ?: 'Updated by faculty.', $user['id']]);

            NotificationService::notify($db, $collab['initiated_by_user_id'], 'collaboration', 'Collaboration ' . $decision . ': ' . $collab['title'], $note ?: 'Status updated by faculty.', 'company', 'collaborations', $collabId);
            AuditLogger::log($db, $user['id'], 'faculty', 'collaboration.responded', 'faculty_collaboration', $collabId, $note, ['decision' => $decision], $request->ip);
            return $decision;
        });

        Response::json(200, ['message' => "Collaboration updated to {$resultStatus}.", 'status' => $resultStatus]);
    }

    public static function researchAndProjects(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $profileRow = self::fetchProfileRow($pdo, $user['id']);
        $oppRows = self::fetchApprovedOpportunityRows($pdo, $user['institutionId'], $user);

        $projectTypes = ['Research Project', 'Consultancy', 'Mentorship', 'Live Industry Project', 'Project', 'Faculty Internship', 'Industrial Training', 'Internship'];

        $appStmt = $pdo->prepare(
            'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.delivery_mode, o.location, o.company_name
             FROM faculty_applications fa
             INNER JOIN opportunities o ON o.id = fa.opportunity_id
             WHERE fa.faculty_user_id = ?'
        );
        $appStmt->execute([$user['id']]);
        $appByOpp = [];
        foreach ($appStmt->fetchAll() ?: [] as $a) {
            $appByOpp[$a['opportunity_id']] = self::formatFacultyApplication($pdo, $a);
        }

        $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM faculty_applications WHERE opportunity_id = ?');
        $opportunities = [];
        foreach ($oppRows as $r) {
            if (!in_array($r['type'], $projectTypes, true)) {
                continue;
            }
            $cntStmt->execute([$r['id']]);
            $opportunities[] = OpportunityEvaluator::evaluateForFaculty(
                $r,
                $user,
                $profileRow,
                $appByOpp[$r['id']] ?? null,
                (int)$cntStmt->fetchColumn()
            );
        }

        $colStmt = $pdo->prepare(
            "SELECT fc.*, c.name AS company_name
             FROM faculty_collaborations fc
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.faculty_user_id = ? AND fc.status IN ('Accepted','Active','Completed')
             ORDER BY fc.updated_at DESC"
        );
        $colStmt->execute([$user['id']]);
        $acceptedCollaborations = array_map(
            static fn (array $r): array => self::formatCollaboration($pdo, $r),
            $colStmt->fetchAll() ?: []
        );

        $engStmt = $pdo->prepare(
            'SELECT fe.*, c.name AS company_name
             FROM faculty_engagements fe
             INNER JOIN companies c ON c.id = fe.company_id
             WHERE fe.faculty_user_id = ?
             ORDER BY fe.updated_at DESC'
        );
        $engStmt->execute([$user['id']]);
        $engagements = array_map(
            static fn (array $r): array => self::formatEngagement($pdo, $r),
            $engStmt->fetchAll() ?: []
        );

        Response::json(200, [
            'opportunities' => $opportunities,
            'acceptedCollaborations' => $acceptedCollaborations,
            'engagements' => $engagements,
        ]);
    }

    public static function updateEngagementProgress(Request $request, string $engId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));

        if ($action !== 'complete' && $action !== 'milestone') {
            Response::error(400, 'Specify action "complete" or "milestone".');
        }

        $updated = Database::transaction(static function (PDO $db) use ($engId, $user, $body, $action, $request): array {
            $stmt = $db->prepare('SELECT * FROM faculty_engagements WHERE id = ? AND faculty_user_id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$engId, $user['id']]);
            $eng = $stmt->fetch();
            if (!$eng) {
                throw new HttpException(404, 'Faculty engagement record not found.');
            }
            if ($eng['progress_status'] === 'Completed' && $action === 'complete') {
                throw new HttpException(409, 'Completion has already been recorded for this engagement.');
            }

            if ($action === 'complete') {
                $summaryCheck = Validator::validateText($body['completionSummary'] ?? '', 'Completion summary', 10, 1500, true, true);
                if (!$summaryCheck['valid']) {
                    throw new HttpException(400, $summaryCheck['error'], ['completionSummary' => $summaryCheck['error']]);
                }
                $db->prepare(
                    "UPDATE faculty_engagements
                     SET progress_status = 'Completed', completion_summary = ?, completed_at = COALESCE(completed_at, UTC_TIMESTAMP())
                     WHERE id = ?"
                )->execute([$summaryCheck['value'], $engId]);

                $staffStmt = $db->prepare('SELECT user_id FROM institution_staff WHERE institution_id = ?');
                $staffStmt->execute([$user['institutionId']]);
                NotificationService::notifyUsers(
                    $db,
                    $staffStmt->fetchAll(PDO::FETCH_COLUMN) ?: [],
                    'faculty_completion',
                    'Faculty activity completed: ' . $eng['title'],
                    $user['fullName'] . ' recorded completion (' . $eng['engagement_type'] . ').',
                    'institute',
                    'faculty',
                    $engId
                );
                AuditLogger::log($db, $user['id'], 'faculty', 'faculty_engagement.completed', 'faculty_engagement', $engId, $summaryCheck['value'], null, $request->ip);
            } else {
                $noteCheck = Validator::validateText($body['milestoneTitle'] ?? '', 'Milestone update', 3, 200, true, true);
                if (!$noteCheck['valid']) {
                    throw new HttpException(400, $noteCheck['error'], ['milestoneTitle' => $noteCheck['error']]);
                }
                $milestones = OpportunityEvaluator::decodeJsonArray($eng['milestones_json'] ?? '[]');
                $milestones[] = [
                    'title' => $noteCheck['value'],
                    'status' => 'Submitted by Faculty',
                    'date' => gmdate('Y-m-d'),
                ];
                $newStatus = $eng['progress_status'] === 'Active' ? 'In Progress' : $eng['progress_status'];
                $db->prepare('UPDATE faculty_engagements SET milestones_json = ?, progress_status = ? WHERE id = ?')
                   ->execute([json_encode($milestones), $newStatus, $engId]);
                AuditLogger::log($db, $user['id'], 'faculty', 'faculty_engagement.milestone', 'faculty_engagement', $engId, $noteCheck['value'], null, $request->ip);
            }

            $fresh = $db->prepare('SELECT fe.*, c.name AS company_name FROM faculty_engagements fe INNER JOIN companies c ON c.id = fe.company_id WHERE fe.id = ? LIMIT 1');
            $fresh->execute([$engId]);
            return self::formatEngagement($db, $fresh->fetch());
        });

        Response::json(200, ['message' => 'Engagement record updated.', 'engagement' => $updated]);
    }

    public static function listEvents(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $stmt = $pdo->prepare(
            "SELECT er.*, c.name AS company_name
             FROM event_requests er
             INNER JOIN companies c ON c.id = er.company_id
             WHERE er.institution_id = ?
               AND er.request_status = 'Accepted'
               AND er.is_active = 1
               AND JSON_CONTAINS(er.audience_json, '\"faculty\"')
             ORDER BY er.event_date ASC, er.created_at DESC"
        );
        $stmt->execute([$user['institutionId']]);
        $events = array_map(
            static fn (array $ev): array => self::formatEventForFaculty($pdo, $ev, $user),
            $stmt->fetchAll() ?: []
        );

        Response::json(200, ['events' => $events]);
    }

    public static function registerEvent(Request $request, string $eventId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? 'register'));
        $status = $action === 'interest' ? 'Interested' : 'Registered';
        $note = Validator::normalizeText($body['note'] ?? '');

        $reg = Database::transaction(static function (PDO $db) use ($eventId, $user, $status, $note, $request): array {
            $evStmt = $db->prepare(
                "SELECT * FROM event_requests
                 WHERE id = ? AND institution_id = ? AND request_status = 'Accepted'
                   AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"faculty\"')
                 LIMIT 1 FOR UPDATE"
            );
            $evStmt->execute([$eventId, $user['institutionId']]);
            $ev = $evStmt->fetch();
            if (!$ev) {
                throw new HttpException(404, 'Approved faculty event not found.');
            }
            if (OpportunityEvaluator::isDeadlinePassed($ev['registration_deadline'] ?? null)) {
                throw new HttpException(400, 'Registration deadline for this event has passed.');
            }

            $dup = $db->prepare('SELECT id, status FROM event_registrations WHERE event_request_id = ? AND user_id = ? LIMIT 1 FOR UPDATE');
            $dup->execute([$eventId, $user['id']]);
            $existing = $dup->fetch();
            if ($existing && $existing['status'] !== 'Cancelled') {
                throw new HttpException(409, 'You have already registered or expressed interest for this event.');
            }

            if ($ev['capacity'] !== null && $status === 'Registered') {
                $cntStmt = $db->prepare("SELECT COUNT(*) FROM event_registrations WHERE event_request_id = ? AND status <> 'Cancelled'");
                $cntStmt->execute([$eventId]);
                if ((int)$cntStmt->fetchColumn() >= (int)$ev['capacity']) {
                    throw new HttpException(409, 'Event capacity has been reached.');
                }
            }

            if ($existing && $existing['status'] === 'Cancelled') {
                $regId = $existing['id'];
                $db->prepare('UPDATE event_registrations SET status = ?, note = ?, registered_at = UTC_TIMESTAMP() WHERE id = ?')
                   ->execute([$status, $note ?: null, $regId]);
            } else {
                $regId = Validator::generateId('ereg');
                $db->prepare(
                    'INSERT INTO event_registrations (id, event_request_id, user_id, user_role, institution_id, status, note)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                )->execute([$regId, $eventId, $user['id'], 'faculty', $user['institutionId'], $status, $note ?: null]);
            }

            NotificationService::notify($db, $user['id'], 'event', 'Event ' . strtolower($status) . ': ' . $ev['title'], 'Scheduled for ' . $ev['event_date'] . ' ' . $ev['start_time'] . '.', 'faculty', 'events', $eventId);
            AuditLogger::log($db, $user['id'], 'faculty', 'faculty_event.registered', 'event_registration', $regId, null, ['eventId' => $eventId, 'status' => $status], $request->ip);
            return ['id' => $regId, 'status' => $status];
        });

        Response::json(201, ['message' => 'Event registration saved.', 'registration' => $reg]);
    }

    public static function cancelEvent(Request $request, string $eventId): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];

        Database::transaction(static function (PDO $db) use ($eventId, $user, $request): void {
            $stmt = $db->prepare(
                "SELECT id FROM event_registrations
                 WHERE event_request_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1 FOR UPDATE"
            );
            $stmt->execute([$eventId, $user['id']]);
            $reg = $stmt->fetch();
            if (!$reg) {
                throw new HttpException(404, 'Active event registration not found.');
            }
            $db->prepare("UPDATE event_registrations SET status = 'Cancelled' WHERE id = ?")->execute([$reg['id']]);
            AuditLogger::log($db, $user['id'], 'faculty', 'faculty_event.cancelled', 'event_registration', $reg['id'], null, null, $request->ip);
        });

        Response::json(200, ['message' => 'Event registration cancelled.']);
    }

    public static function listActivities(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $activities = [];

        // 1. Opportunity applications
        $appStmt = $pdo->prepare(
            'SELECT fa.*, o.title AS opportunity_title, o.type AS opportunity_type, o.company_name
             FROM faculty_applications fa
             INNER JOIN opportunities o ON o.id = fa.opportunity_id
             WHERE fa.faculty_user_id = ?'
        );
        $appStmt->execute([$user['id']]);
        foreach ($appStmt->fetchAll() ?: [] as $a) {
            $activities[] = [
                'id' => $a['id'],
                'category' => 'Opportunity Application',
                'targetType' => 'application',
                'targetId' => $a['opportunity_id'],
                'title' => $a['opportunity_title'],
                'subType' => $a['opportunity_type'],
                'partnerName' => $a['company_name'],
                'status' => $a['status'],
                'activityDate' => $a['updated_at'] ?? $a['submitted_at'],
                'summary' => $a['cover_note'] ?? '',
                'canGiveFeedback' => false,
                'targetView' => 'opportunities',
            ];
        }

        // 2. Training & FDP registrations
        $trStmt = $pdo->prepare(
            'SELECT tr.*, t.title AS training_title, t.company_name, t.start_date, t.end_date, t.delivery_mode
             FROM training_registrations tr
             INNER JOIN trainings t ON t.id = tr.training_id
             WHERE tr.user_id = ?'
        );
        $trStmt->execute([$user['id']]);
        foreach ($trStmt->fetchAll() ?: [] as $t) {
            $activities[] = [
                'id' => $t['id'],
                'category' => 'Training & FDP',
                'targetType' => 'training',
                'targetId' => $t['training_id'],
                'title' => $t['training_title'],
                'subType' => $t['delivery_mode'],
                'partnerName' => $t['company_name'],
                'status' => $t['status'],
                'activityDate' => $t['completed_at'] ?? $t['registered_at'],
                'summary' => $t['completion_summary'] ?? '',
                'canGiveFeedback' => $t['status'] !== 'Cancelled',
                'targetView' => 'training',
            ];
        }

        // 3. Collaboration requests
        $colStmt = $pdo->prepare(
            'SELECT fc.*, c.name AS company_name
             FROM faculty_collaborations fc
             INNER JOIN companies c ON c.id = fc.company_id
             WHERE fc.faculty_user_id = ?'
        );
        $colStmt->execute([$user['id']]);
        foreach ($colStmt->fetchAll() ?: [] as $c) {
            $activities[] = [
                'id' => $c['id'],
                'category' => 'Collaboration Request',
                'targetType' => 'collaboration',
                'targetId' => $c['id'],
                'title' => $c['title'],
                'subType' => $c['collaboration_type'] . ' (' . ($c['initiated_by_role'] === 'faculty' ? 'Sent' : 'Received') . ')',
                'partnerName' => $c['company_name'],
                'status' => $c['status'],
                'activityDate' => $c['updated_at'] ?? $c['created_at'],
                'summary' => $c['description'],
                'canGiveFeedback' => in_array($c['status'], ['Accepted', 'Active', 'Completed'], true),
                'targetView' => 'collaborations',
            ];
        }

        // 4. Engagements (internships, research, consultancy, mentorship, live projects)
        $engStmt = $pdo->prepare(
            'SELECT fe.*, c.name AS company_name
             FROM faculty_engagements fe
             INNER JOIN companies c ON c.id = fe.company_id
             WHERE fe.faculty_user_id = ?'
        );
        $engStmt->execute([$user['id']]);
        foreach ($engStmt->fetchAll() ?: [] as $e) {
            $activities[] = [
                'id' => $e['id'],
                'category' => 'Research & Project',
                'targetType' => 'engagement',
                'targetId' => $e['id'],
                'title' => $e['title'],
                'subType' => $e['engagement_type'],
                'partnerName' => $e['company_name'],
                'status' => $e['progress_status'],
                'activityDate' => $e['completed_at'] ?? $e['updated_at'] ?? $e['created_at'],
                'summary' => $e['completion_summary'] ?? '',
                'canGiveFeedback' => true,
                'targetView' => 'research',
            ];
        }

        // 5. Event registrations
        $evStmt = $pdo->prepare(
            'SELECT er.*, e.title AS event_title, e.event_type, e.event_date, c.name AS company_name
             FROM event_registrations er
             INNER JOIN event_requests e ON e.id = er.event_request_id
             INNER JOIN companies c ON c.id = e.company_id
             WHERE er.user_id = ?'
        );
        $evStmt->execute([$user['id']]);
        foreach ($evStmt->fetchAll() ?: [] as $ev) {
            $activities[] = [
                'id' => $ev['id'],
                'category' => 'Event & Workshop',
                'targetType' => 'event',
                'targetId' => $ev['event_request_id'],
                'title' => $ev['event_title'],
                'subType' => $ev['event_type'],
                'partnerName' => $ev['company_name'],
                'status' => $ev['status'],
                'activityDate' => $ev['updated_at'] ?? $ev['registered_at'],
                'summary' => 'Event date: ' . $ev['event_date'],
                'canGiveFeedback' => $ev['status'] !== 'Cancelled',
                'targetView' => 'events',
            ];
        }

        $fbStmt = $pdo->prepare(
            'SELECT target_type AS targetType, target_id AS targetId, author_role AS authorRole, author_name AS authorName, comment, created_at AS createdAt
             FROM faculty_engagement_feedback
             WHERE faculty_user_id = ?
             ORDER BY created_at DESC'
        );
        $fbStmt->execute([$user['id']]);
        $feedbackByKey = [];
        foreach ($fbStmt->fetchAll() ?: [] as $fb) {
            $feedbackByKey[$fb['targetType'] . ':' . $fb['targetId']][] = $fb;
        }
        foreach ($activities as &$act) {
            $act['feedback'] = $feedbackByKey[$act['targetType'] . ':' . $act['targetId']] ?? [];
        }

        usort($activities, static fn (array $a, array $b): int => strcmp((string)$b['activityDate'], (string)$a['activityDate']));
        Response::json(200, ['activities' => $activities]);
    }

    public static function submitFeedback(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $targetType = strtolower(Validator::normalizeText($body['targetType'] ?? ''));
        $targetId = Validator::normalizeText($body['targetId'] ?? '');
        $commentCheck = Validator::validateText($body['comment'] ?? '', 'Feedback', 5, 1000, true, true);

        if (!in_array($targetType, ['engagement', 'training', 'event', 'collaboration'], true) || $targetId === '') {
            Response::error(400, 'Select a valid activity for feedback.');
        }
        if (!$commentCheck['valid']) {
            Response::error(400, $commentCheck['error'], ['comment' => $commentCheck['error']]);
        }

        $pdo = Database::connection();
        $authorized = false;
        if ($targetType === 'engagement') {
            $st = $pdo->prepare('SELECT id FROM faculty_engagements WHERE id = ? AND faculty_user_id = ? LIMIT 1');
            $st->execute([$targetId, $user['id']]);
            $authorized = (bool)$st->fetch();
        } elseif ($targetType === 'training') {
            $st = $pdo->prepare("SELECT id FROM training_registrations WHERE training_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1");
            $st->execute([$targetId, $user['id']]);
            $authorized = (bool)$st->fetch();
        } elseif ($targetType === 'event') {
            $st = $pdo->prepare("SELECT id FROM event_registrations WHERE event_request_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1");
            $st->execute([$targetId, $user['id']]);
            $authorized = (bool)$st->fetch();
        } elseif ($targetType === 'collaboration') {
            $st = $pdo->prepare("SELECT id FROM faculty_collaborations WHERE id = ? AND faculty_user_id = ? AND status IN ('Accepted','Active','Completed') LIMIT 1");
            $st->execute([$targetId, $user['id']]);
            $authorized = (bool)$st->fetch();
        }

        if (!$authorized) {
            Response::error(403, 'You can submit feedback only for activities you have participated in.');
        }

        $fbId = Validator::generateId('fefb');
        $pdo->prepare(
            "INSERT INTO faculty_engagement_feedback (id, target_type, target_id, faculty_user_id, author_user_id, author_role, author_name, comment)
             VALUES (?, ?, ?, ?, ?, 'faculty', ?, ?)"
        )->execute([$fbId, $targetType, $targetId, $user['id'], $user['id'], $user['fullName'], $commentCheck['value']]);

        AuditLogger::log($pdo, $user['id'], 'faculty', 'faculty_feedback.created', $targetType, $targetId, null, null, $request->ip);

        Response::json(201, [
            'message' => 'Feedback recorded.',
            'feedback' => [
                'id' => $fbId,
                'authorRole' => 'faculty',
                'authorName' => $user['fullName'],
                'comment' => $commentCheck['value'],
                'createdAt' => gmdate('Y-m-d H:i:s'),
            ],
        ]);
    }

    public static function listNotifications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty']);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $stmt = $pdo->prepare(
            'SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt
             FROM notifications
             WHERE user_id = ?
             ORDER BY created_at DESC LIMIT 60'
        );
        $stmt->execute([$user['id']]);
        $notifications = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $stmt->fetchAll() ?: []);

        $unreadCount = count(array_filter($notifications, static fn (array $n): bool => !$n['isRead']));
        $deadlines = [];

        if ($user['verificationStatus'] === 'Verified') {
            $now = time();
            $horizon = $now + 14 * 86400;

            foreach (self::fetchApprovedOpportunityRows($pdo, $user['institutionId']) as $o) {
                $ts = OpportunityEvaluator::parseDeadlineEndTs($o['deadline'] ?? null);
                if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                    $deadlines[] = [
                        'id' => $o['id'],
                        'kind' => 'Opportunity',
                        'title' => $o['title'],
                        'subtitle' => $o['company_name'],
                        'date' => $o['deadline'],
                        'targetView' => 'opportunities',
                    ];
                }
            }

            $trStmt = $pdo->prepare(
                "SELECT id, title, company_name, registration_deadline
                 FROM trainings
                 WHERE institution_id = ? AND institution_approval_status = 'Approved'
                   AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"faculty\"')
                   AND registration_deadline IS NOT NULL"
            );
            $trStmt->execute([$user['institutionId']]);
            foreach ($trStmt->fetchAll() ?: [] as $tr) {
                $ts = OpportunityEvaluator::parseDeadlineEndTs($tr['registration_deadline']);
                if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                    $deadlines[] = [
                        'id' => $tr['id'],
                        'kind' => 'Training & FDP',
                        'title' => $tr['title'],
                        'subtitle' => $tr['company_name'],
                        'date' => $tr['registration_deadline'],
                        'targetView' => 'training',
                    ];
                }
            }

            $evStmt = $pdo->prepare(
                "SELECT er.id, er.title, er.registration_deadline, c.name AS company_name
                 FROM event_requests er
                 INNER JOIN companies c ON c.id = er.company_id
                 WHERE er.institution_id = ? AND er.request_status = 'Accepted'
                   AND er.is_active = 1 AND JSON_CONTAINS(er.audience_json, '\"faculty\"')
                   AND er.registration_deadline IS NOT NULL"
            );
            $evStmt->execute([$user['institutionId']]);
            foreach ($evStmt->fetchAll() ?: [] as $ev) {
                $ts = OpportunityEvaluator::parseDeadlineEndTs($ev['registration_deadline']);
                if ($ts !== null && $ts >= $now && $ts <= $horizon) {
                    $deadlines[] = [
                        'id' => $ev['id'],
                        'kind' => 'Event',
                        'title' => $ev['title'],
                        'subtitle' => $ev['company_name'],
                        'date' => $ev['registration_deadline'],
                        'targetView' => 'events',
                    ];
                }
            }
        }

        usort($deadlines, static fn (array $a, array $b): int => strcmp((string)$a['date'], (string)$b['date']));

        Response::json(200, [
            'notifications' => $notifications,
            'unreadCount' => $unreadCount,
            'upcomingDeadlines' => $deadlines,
        ]);
    }

    public static function markAllNotificationsRead(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['faculty']);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    public static function markNotificationRead(Request $request, string $notifId): never
    {
        $ctx = Auth::requireRole($request, ['faculty']);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')->execute([$notifId, $ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }
}
