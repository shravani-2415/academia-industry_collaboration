<?php

declare(strict_types=1);

namespace Portal\Modules\Student;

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

final class StudentController
{
    private static function fetchProfileRow(PDO $pdo, string $userId): array
    {
        $stmt = $pdo->prepare('SELECT * FROM student_profiles WHERE user_id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        if (!$row) {
            throw new HttpException(404, 'Student profile record not found.');
        }
        return $row;
    }

    private static function formatProfile(array $row): array
    {
        return [
            'userId' => $row['user_id'],
            'headline' => (string)($row['headline'] ?? ''),
            'bio' => (string)($row['bio'] ?? ''),
            'city' => (string)($row['city'] ?? ''),
            'availability' => (string)($row['availability'] ?? ''),
            'cgpa' => $row['cgpa'] !== null ? (float)$row['cgpa'] : null,
            'interests' => OpportunityEvaluator::decodeJsonArray($row['interests_json'] ?? '[]'),
            'preferredRoles' => OpportunityEvaluator::decodeJsonArray($row['preferred_roles_json'] ?? '[]'),
            'preferredLocations' => OpportunityEvaluator::decodeJsonArray($row['preferred_locations_json'] ?? '[]'),
            'preferredModes' => OpportunityEvaluator::decodeJsonArray($row['preferred_modes_json'] ?? '[]'),
            'linkedinUrl' => (string)($row['linkedin_url'] ?? ''),
            'githubUrl' => (string)($row['github_url'] ?? ''),
            'education' => OpportunityEvaluator::decodeJsonArray($row['education_json'] ?? '[]'),
            'experienceAndProjects' => OpportunityEvaluator::decodeJsonArray($row['experience_projects_json'] ?? '[]'),
            'achievements' => OpportunityEvaluator::decodeJsonArray($row['achievements_json'] ?? '[]'),
            'portfolioSettings' => array_merge(
                [
                    'visibility' => $row['portfolio_visibility'] ?? 'institution',
                    'shareToken' => $row['portfolio_share_token'] ?? null,
                    'showContact' => false,
                    'showEducation' => true,
                    'showProjects' => true,
                    'showInternships' => true,
                    'showTrainings' => true,
                    'showAchievements' => true,
                ],
                OpportunityEvaluator::decodeJsonArray($row['portfolio_settings_json'] ?? '{}')
            ),
            'updatedAt' => $row['updated_at'],
        ];
    }

    private static function formatSkill(array $s): array
    {
        return [
            'id' => $s['id'],
            'studentId' => $s['student_id'],
            'skillName' => $s['skill_name'],
            'certificateTitle' => $s['certificate_title'],
            'issuer' => $s['issuer'],
            'issueDate' => $s['issue_date'],
            'credentialId' => $s['credential_id'] ?? '',
            'credentialUrl' => $s['credential_url'] ?? '',
            'notes' => $s['notes'] ?? '',
            'certificateFileName' => $s['certificate_file_name'],
            'certificateMimeType' => $s['certificate_mime_type'],
            'certificateSizeBytes' => (int)$s['certificate_size_bytes'],
            'verificationStatus' => $s['verification_status'],
            'actionReason' => $s['action_reason'] ?? null,
            'createdAt' => $s['created_at'],
            'updatedAt' => $s['updated_at'],
        ];
    }

    private static function formatDoc(array $d): array
    {
        return [
            'id' => $d['id'],
            'studentId' => $d['student_id'],
            'documentType' => $d['document_type'],
            'title' => $d['title'],
            'notes' => $d['notes'] ?? '',
            'fileName' => $d['file_name'],
            'mimeType' => $d['mime_type'],
            'sizeBytes' => (int)$d['size_bytes'],
            'status' => $d['status'],
            'actionReason' => $d['action_reason'] ?? null,
            'uploadedAt' => $d['uploaded_at'],
            'updatedAt' => $d['updated_at'],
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
               AND JSON_CONTAINS(audience_json, '\"student\"')
             ORDER BY approved_at DESC, created_at DESC"
        );
        $stmt->execute([$institutionId]);
        $rows = $stmt->fetchAll() ?: [];
        return array_values(array_filter($rows, static function (array $r) use ($user): bool {
            if (OpportunityEvaluator::isDeadlinePassed($r['deadline'] ?? null)) {
                return false;
            }
            if ($user !== null && !OpportunityEvaluator::matchesStudentRoutingScope($r, $user)) {
                return false;
            }
            return true;
        }));
    }

    private static function formatTrainingForStudent(PDO $pdo, array $tr, array $user): array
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

        $capacity = $tr['capacity'] !== null ? (int)$tr['capacity'] : null;
        $seatsRemaining = $capacity !== null ? max(0, $capacity - $registeredCount) : null;
        $isFull = $capacity !== null && $seatsRemaining <= 0;
        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($tr['registration_deadline'] ?? null);

        $elig = OpportunityEvaluator::decodeJsonArray($tr['eligibility_json'] ?? '{}');
        $blockers = [];
        if ($user['verificationStatus'] !== 'Verified') {
            $blockers[] = 'Your student account must be verified.';
        }
        $allowedDepts = OpportunityEvaluator::decodeJsonArray($elig['allowedDepartments'] ?? []);
        if ($allowedDepts !== [] && !in_array($user['department'], $allowedDepts, true)) {
            $blockers[] = 'Restricted to departments: ' . implode(', ', $allowedDepts) . '.';
        }
        $allowedYears = OpportunityEvaluator::decodeJsonArray($elig['allowedStudyYears'] ?? []);
        if ($allowedYears !== [] && !in_array($user['studyYear'], $allowedYears, true)) {
            $blockers[] = 'Restricted to study years: ' . implode(', ', $allowedYears) . '.';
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
                'registeredAt' => $myReg['registered_at'],
            ] : null,
            'canRegister' =>
                $user['verificationStatus'] === 'Verified' &&
                $myReg === null &&
                !$isFull &&
                !$deadlinePassed &&
                in_array($tr['program_status'], ['Upcoming', 'Ongoing'], true) &&
                $blockers === [],
        ];
    }

    private static function formatEventForStudent(PDO $pdo, array $ev, array $user): array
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

        $capacity = $ev['capacity'] !== null ? (int)$ev['capacity'] : null;
        $seatsRemaining = $capacity !== null ? max(0, $capacity - $registeredCount) : null;
        $isFull = $capacity !== null && $seatsRemaining <= 0;
        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($ev['registration_deadline'] ?? null);

        // Private institution notes & private coordinator phone/email are never exposed to students
        return [
            'id' => $ev['id'],
            'companyId' => $ev['company_id'],
            'companyName' => $ev['company_name'] ?? '',
            'title' => $ev['title'],
            'type' => $ev['event_type'],
            'topic' => $ev['topic'],
            'description' => $ev['description'],
            'dateTime' => trim(($ev['event_date'] ?? '') . ' ' . ($ev['start_time'] ?? '')),
            'eventDate' => $ev['event_date'],
            'startTime' => $ev['start_time'],
            'endTime' => $ev['end_time'],
            'timezone' => $ev['timezone'],
            'venueOrMode' => $ev['delivery_mode'],
            'locationOrLink' => $ev['venue_or_access'],
            'intendedAudience' => $ev['intended_audience'],
            'registrationDeadline' => $ev['registration_deadline'],
            'capacity' => $capacity,
            'registeredCount' => $registeredCount,
            'seatsRemaining' => $seatsRemaining,
            'isFull' => $isFull,
            'deadlinePassed' => $deadlinePassed,
            'representativeInfo' => $rep,
            'myRegistration' => $myReg ? [
                'id' => $myReg['id'],
                'status' => $myReg['status'],
                'registeredAt' => $myReg['registered_at'],
            ] : null,
            'canRegister' => $user['verificationStatus'] === 'Verified' && $myReg === null && !$isFull && !$deadlinePassed,
        ];
    }

    public static function overview(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $profileRow = self::fetchProfileRow($pdo, $user['id']);
        $profile = self::formatProfile($profileRow);

        $skillsStmt = $pdo->prepare('SELECT * FROM student_skills WHERE student_id = ? ORDER BY created_at DESC');
        $skillsStmt->execute([$user['id']]);
        $skillRows = $skillsStmt->fetchAll() ?: [];

        $docsStmt = $pdo->prepare('SELECT * FROM student_documents WHERE student_id = ? ORDER BY uploaded_at DESC');
        $docsStmt->execute([$user['id']]);
        $docRows = $docsStmt->fetchAll() ?: [];

        $appsStmt = $pdo->prepare(
            'SELECT a.*, o.title AS opportunity_title, o.company_name, o.type AS opportunity_type
             FROM applications a
             INNER JOIN opportunities o ON o.id = a.opportunity_id
             WHERE a.student_id = ?
             ORDER BY a.updated_at DESC'
        );
        $appsStmt->execute([$user['id']]);
        $appRows = $appsStmt->fetchAll() ?: [];
        $appByOpp = [];
        foreach ($appRows as $a) {
            $appByOpp[$a['opportunity_id']] = [
                'id' => $a['id'],
                'status' => $a['status'],
                'submittedAt' => $a['submitted_at'],
                'updatedAt' => $a['updated_at'],
            ];
        }

        $isVerified = $user['verificationStatus'] === 'Verified';
        $checklist = [
            [
                'key' => 'verification',
                'label' => 'Institutional affiliation verification',
                'done' => $isVerified,
                'detail' => $isVerified ? 'Verified by ' . $user['institutionName'] . '.' : 'Current status: ' . $user['verificationStatus'],
                'targetView' => 'profile',
            ],
            [
                'key' => 'about',
                'label' => 'Add profile headline, summary, and career interests',
                'done' => $profile['headline'] !== '' && $profile['bio'] !== '' && count($profile['interests']) > 0,
                'detail' => 'Used to explain opportunity alignment.',
                'targetView' => 'profile',
            ],
            [
                'key' => 'education',
                'label' => 'Add education details',
                'done' => count($profile['education']) > 0,
                'detail' => 'Record academic qualifications for eligibility checks.',
                'targetView' => 'profile',
            ],
            [
                'key' => 'skills',
                'label' => 'Add at least one certificate-backed skill',
                'done' => count($skillRows) > 0,
                'detail' => 'Attach a certificate when adding a skill—no extra test required.',
                'targetView' => 'skills',
            ],
            [
                'key' => 'documents',
                'label' => 'Upload academic documents',
                'done' => count($docRows) > 0,
                'detail' => 'Keep transcripts or resumes ready for applications.',
                'targetView' => 'profile',
            ],
        ];

        $relevantOpportunities = [];
        $upcomingTrainings = [];
        $upcomingEvents = [];

        if ($isVerified) {
            foreach (self::fetchApprovedOpportunityRows($pdo, $user['institutionId'], $user) as $oppRow) {
                $eval = OpportunityEvaluator::evaluateForStudent(
                    $oppRow,
                    $user,
                    $profile,
                    $skillRows,
                    $docRows,
                    $appByOpp[$oppRow['id']] ?? null
                );
                if (!$eval['deadlinePassed']) {
                    $relevantOpportunities[] = $eval;
                }
                if (count($relevantOpportunities) >= 4) {
                    break;
                }
            }

            $trStmt = $pdo->prepare(
                "SELECT * FROM trainings
                 WHERE institution_id = ? AND institution_approval_status = 'Approved'
                   AND is_active = 1 AND program_status IN ('Upcoming','Ongoing')
                   AND JSON_CONTAINS(audience_json, '\"student\"')
                 ORDER BY start_date ASC LIMIT 3"
            );
            $trStmt->execute([$user['institutionId']]);
            foreach ($trStmt->fetchAll() ?: [] as $tr) {
                $upcomingTrainings[] = self::formatTrainingForStudent($pdo, $tr, $user);
            }

            $evStmt = $pdo->prepare(
                "SELECT er.*, c.name AS company_name
                 FROM event_requests er
                 INNER JOIN companies c ON c.id = er.company_id
                 WHERE er.institution_id = ? AND er.request_status = 'Accepted'
                   AND er.is_active = 1 AND JSON_CONTAINS(er.audience_json, '\"student\"')
                 ORDER BY er.event_date ASC LIMIT 3"
            );
            $evStmt->execute([$user['institutionId']]);
            foreach ($evStmt->fetchAll() ?: [] as $ev) {
                $upcomingEvents[] = self::formatEventForStudent($pdo, $ev, $user);
            }
        }

        $intStmt = $pdo->prepare(
            'SELECT i.*, c.name AS company_name FROM internships i INNER JOIN companies c ON c.id = i.company_id WHERE i.student_id = ? ORDER BY i.updated_at DESC LIMIT 3'
        );
        $intStmt->execute([$user['id']]);
        $activeInternships = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'title' => $r['title'],
            'companyName' => $r['company_name'],
            'progressStatus' => $r['progress_status'],
            'startDate' => $r['start_date'],
            'endDate' => $r['end_date'],
        ], $intStmt->fetchAll() ?: []);

        $unreadStmt = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
        $unreadStmt->execute([$user['id']]);
        $unreadCount = (int)$unreadStmt->fetchColumn();

        Response::json(200, [
            'verificationStatus' => $user['verificationStatus'],
            'profileChecklist' => $checklist,
            'skillsAttention' => array_map([self::class, 'formatSkill'], array_values(array_filter(
                $skillRows,
                static fn (array $s): bool => $s['verification_status'] !== 'Verified'
            ))),
            'documentsAttention' => array_map([self::class, 'formatDoc'], array_values(array_filter(
                $docRows,
                static fn (array $d): bool => in_array($d['status'], ['Action Required', 'Verification Pending'], true)
            ))),
            'relevantOpportunities' => $relevantOpportunities,
            'recentApplications' => array_map(static fn (array $a): array => [
                'id' => $a['id'],
                'opportunityId' => $a['opportunity_id'],
                'opportunityTitle' => $a['opportunity_title'],
                'companyName' => $a['company_name'],
                'opportunityType' => $a['opportunity_type'],
                'status' => $a['status'],
                'submittedAt' => $a['submitted_at'],
                'updatedAt' => $a['updated_at'],
            ], array_slice($appRows, 0, 5)),
            'upcomingTrainings' => $upcomingTrainings,
            'activeInternships' => $activeInternships,
            'upcomingEvents' => $upcomingEvents,
            'unreadNotificationsCount' => $unreadCount,
        ]);
    }

    public static function getProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $profile = self::formatProfile(self::fetchProfileRow($pdo, $user['id']));

        $docsStmt = $pdo->prepare('SELECT * FROM student_documents WHERE student_id = ? ORDER BY uploaded_at DESC');
        $docsStmt->execute([$user['id']]);
        $docs = array_map([self::class, 'formatDoc'], $docsStmt->fetchAll() ?: []);

        Response::json(200, [
            'user' => $user,
            'profile' => $profile,
            'documents' => $docs,
            'uploadConfig' => Catalog::uploadConfig(),
            'documentTypes' => Catalog::DOCUMENT_TYPES,
        ]);
    }

    public static function updateProfile(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $body = $request->json();

        $errors = [];
        $nameCheck = Validator::validatePersonName($body['fullName'] ?? '', 'Full name');
        if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];

        $phoneCheck = Validator::validatePhone($body['phone'] ?? '', 'Phone number');
        if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];

        $deptCheck = Validator::validateRoleTitle($body['department'] ?? '', 'Department', 100);
        if (!$deptCheck['valid']) $errors['department'] = $deptCheck['error'];

        $progCheck = Validator::validateRoleTitle($body['program'] ?? '', 'Course or program', 100);
        if (!$progCheck['valid']) $errors['program'] = $progCheck['error'];

        $yearCheck = Validator::validateStudyYear($body['studyYear'] ?? '');
        if (!$yearCheck['valid']) $errors['studyYear'] = $yearCheck['error'];

        $headCheck = Validator::validateText($body['headline'] ?? '', 'Profile headline', 3, 140, false);
        if (!$headCheck['valid']) $errors['headline'] = $headCheck['error'];

        $bioCheck = Validator::validateText($body['bio'] ?? '', 'About / summary', 10, 1200, false);
        if (!$bioCheck['valid']) $errors['bio'] = $bioCheck['error'];

        $cityCheck = Validator::validateText($body['city'] ?? '', 'City or location', 2, 100, false, true);
        if (!$cityCheck['valid']) $errors['city'] = $cityCheck['error'];

        $availCheck = Validator::validateText($body['availability'] ?? '', 'Availability', 2, 120, false);
        if (!$availCheck['valid']) $errors['availability'] = $availCheck['error'];

        $liCheck = Validator::validateSafeUrl($body['linkedinUrl'] ?? '', 'LinkedIn URL', false);
        if (!$liCheck['valid']) $errors['linkedinUrl'] = $liCheck['error'];

        $ghCheck = Validator::validateSafeUrl($body['githubUrl'] ?? '', 'GitHub URL', false);
        if (!$ghCheck['valid']) $errors['githubUrl'] = $ghCheck['error'];

        $cgpa = null;
        if (isset($body['cgpa']) && trim((string)$body['cgpa']) !== '') {
            if (!is_numeric($body['cgpa']) || (float)$body['cgpa'] < 0 || (float)$body['cgpa'] > 10) {
                $errors['cgpa'] = 'Enter a CGPA on a 0–10 scale.';
            } else {
                $cgpa = round((float)$body['cgpa'], 2);
            }
        }

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted profile fields.', $errors);
        }

        $interests = Validator::parseTagList($body['interests'] ?? [], 20);
        $prefRoles = Validator::parseTagList($body['preferredRoles'] ?? [], 15);
        $prefLocs = Validator::parseTagList($body['preferredLocations'] ?? [], 15);
        $prefModes = Validator::parseTagList($body['preferredModes'] ?? [], 5);

        $pdo = Database::transaction(static function (PDO $db) use (
            $user,
            $nameCheck,
            $phoneCheck,
            $deptCheck,
            $progCheck,
            $yearCheck,
            $headCheck,
            $bioCheck,
            $cityCheck,
            $availCheck,
            $cgpa,
            $interests,
            $prefRoles,
            $prefLocs,
            $prefModes,
            $liCheck,
            $ghCheck
        ): PDO {
            $uStmt = $db->prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?');
            $uStmt->execute([$nameCheck['value'], $phoneCheck['value'], $user['id']]);

            $pStmt = $db->prepare(
                'UPDATE student_profiles
                 SET department = ?, program = ?, study_year = ?, headline = ?, bio = ?, city = ?,
                     availability = ?, cgpa = ?, interests_json = ?, preferred_roles_json = ?,
                     preferred_locations_json = ?, preferred_modes_json = ?, linkedin_url = ?, github_url = ?
                 WHERE user_id = ?'
            );
            $pStmt->execute([
                $deptCheck['value'],
                $progCheck['value'],
                $yearCheck['value'],
                $headCheck['value'],
                $bioCheck['value'],
                $cityCheck['value'],
                $availCheck['value'],
                $cgpa,
                json_encode($interests),
                json_encode($prefRoles),
                json_encode($prefLocs),
                json_encode($prefModes),
                $liCheck['value'],
                $ghCheck['value'],
                $user['id'],
            ]);
            return $db;
        });

        $uRow = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $uRow->execute([$user['id']]);
        $hydrated = Auth::hydrateRoleUser($pdo, $uRow->fetch());
        $profile = self::formatProfile(self::fetchProfileRow($pdo, $user['id']));

        Response::json(200, ['message' => 'Profile updated.', 'user' => $hydrated, 'profile' => $profile]);
    }

    public static function addJsonListItem(Request $request, string $listType): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $body = $request->json();
        $errors = [];
        $entry = null;
        $column = '';

        if ($listType === 'education') {
            $column = 'education_json';
            $deg = Validator::validateRoleTitle($body['degree'] ?? '', 'Degree or qualification', 100);
            if (!$deg['valid']) $errors['degree'] = $deg['error'];
            $inst = Validator::validateOrgName($body['institution'] ?? '', 'School or institution');
            if (!$inst['valid']) $errors['institution'] = $inst['error'];
            $field = Validator::validateText($body['fieldOfStudy'] ?? '', 'Field of study', 2, 100, false, true);
            if (!$field['valid']) $errors['fieldOfStudy'] = $field['error'];
            $sy = Validator::normalizeText($body['startYear'] ?? '');
            if (!preg_match('/^(19|20)\d{2}$/', $sy)) $errors['startYear'] = 'Enter a 4-digit start year.';
            $ey = Validator::normalizeText($body['endYear'] ?? '');
            if ($ey !== '' && !preg_match('/^(19|20)\d{2}$/', $ey) && strtolower($ey) !== 'present') {
                $errors['endYear'] = "Enter a 4-digit year or 'Present'.";
            }
            $grade = Validator::validateText($body['grade'] ?? '', 'Grade', 1, 40, false);
            if (!$grade['valid']) $errors['grade'] = $grade['error'];
            if ($errors === []) {
                $entry = [
                    'id' => Validator::generateId('edu'),
                    'degree' => $deg['value'],
                    'institution' => $inst['value'],
                    'fieldOfStudy' => $field['value'],
                    'startYear' => $sy,
                    'endYear' => $ey,
                    'grade' => $grade['value'],
                    'createdAt' => gmdate('c'),
                ];
            }
        } elseif ($listType === 'experience') {
            $column = 'experience_projects_json';
            $kind = strtolower(Validator::normalizeText($body['kind'] ?? ''));
            if (!in_array($kind, ['project', 'experience'], true)) $errors['kind'] = 'Select Project or Experience.';
            $title = Validator::validateRoleTitle($body['title'] ?? '', 'Title', 120);
            if (!$title['valid']) $errors['title'] = $title['error'];
            $org = Validator::validateText($body['organization'] ?? '', 'Organization or context', 2, 120, $kind === 'experience');
            if (!$org['valid']) $errors['organization'] = $org['error'];
            $sd = Validator::validateShortDate($body['startDate'] ?? '', 'Start date', true);
            if (!$sd['valid']) $errors['startDate'] = $sd['error'];
            $ed = Validator::validateShortDate($body['endDate'] ?? '', 'End date', false);
            if (!$ed['valid']) $errors['endDate'] = $ed['error'];
            $desc = Validator::validateText($body['description'] ?? '', 'Description', 10, 1000, true, true);
            if (!$desc['valid']) $errors['description'] = $desc['error'];
            $url = Validator::validateSafeUrl($body['referenceUrl'] ?? '', 'Reference URL', false);
            if (!$url['valid']) $errors['referenceUrl'] = $url['error'];
            if ($errors === []) {
                $entry = [
                    'id' => Validator::generateId('exp'),
                    'kind' => $kind,
                    'title' => $title['value'],
                    'organization' => $org['value'],
                    'startDate' => $sd['value'],
                    'endDate' => $ed['value'],
                    'description' => $desc['value'],
                    'referenceUrl' => $url['value'],
                    'skillsUsed' => Validator::parseTagList($body['skillsUsed'] ?? [], 15),
                    'createdAt' => gmdate('c'),
                ];
            }
        } else {
            $column = 'achievements_json';
            $title = Validator::validateRoleTitle($body['title'] ?? '', 'Achievement title', 120);
            if (!$title['valid']) $errors['title'] = $title['error'];
            $issuer = Validator::validateText($body['issuer'] ?? '', 'Issued by or event', 2, 120, true, true);
            if (!$issuer['valid']) $errors['issuer'] = $issuer['error'];
            $dt = Validator::validateShortDate($body['date'] ?? '', 'Date', true);
            if (!$dt['valid']) $errors['date'] = $dt['error'];
            $desc = Validator::validateText($body['description'] ?? '', 'Summary', 5, 600, false);
            if (!$desc['valid']) $errors['description'] = $desc['error'];
            if ($errors === []) {
                $entry = [
                    'id' => Validator::generateId('ach'),
                    'title' => $title['value'],
                    'issuer' => $issuer['value'],
                    'date' => $dt['value'],
                    'description' => $desc['value'],
                    'createdAt' => gmdate('c'),
                ];
            }
        }

        if ($errors !== []) {
            Response::error(400, 'Please fix the highlighted fields.', $errors);
        }

        $pdo = Database::connection();
        $row = self::fetchProfileRow($pdo, $user['id']);
        $list = OpportunityEvaluator::decodeJsonArray($row[$column] ?? '[]');
        $list[] = $entry;
        $stmt = $pdo->prepare("UPDATE student_profiles SET {$column} = ? WHERE user_id = ?");
        $stmt->execute([json_encode($list), $user['id']]);

        Response::json(201, ['entry' => $entry, $listType => $list]);
    }

    public static function deleteJsonListItem(Request $request, string $listType, string $entryId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $column = $listType === 'education'
            ? 'education_json'
            : ($listType === 'experience' ? 'experience_projects_json' : 'achievements_json');

        $pdo = Database::connection();
        $row = self::fetchProfileRow($pdo, $user['id']);
        $list = array_values(array_filter(
            OpportunityEvaluator::decodeJsonArray($row[$column] ?? '[]'),
            static fn (array $item): bool => ($item['id'] ?? '') !== $entryId
        ));
        $stmt = $pdo->prepare("UPDATE student_profiles SET {$column} = ? WHERE user_id = ?");
        $stmt->execute([json_encode($list), $user['id']]);
        Response::json(200, [$listType => $list]);
    }

    public static function listDocuments(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_documents WHERE student_id = ? ORDER BY uploaded_at DESC');
        $stmt->execute([$ctx['user']['id']]);
        Response::json(200, [
            'documents' => array_map([self::class, 'formatDoc'], $stmt->fetchAll() ?: []),
            'uploadConfig' => Catalog::uploadConfig(),
            'documentTypes' => Catalog::DOCUMENT_TYPES,
        ]);
    }

    public static function uploadDocument(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $fields = $request->postFields();
        $errors = [];

        $docType = Validator::normalizeText($fields['documentType'] ?? '');
        if (!in_array($docType, Catalog::DOCUMENT_TYPES, true)) {
            $errors['documentType'] = 'Select a valid document type.';
        }
        $titleCheck = Validator::validateRoleTitle($fields['title'] ?? '', 'Document title', 120);
        if (!$titleCheck['valid']) $errors['title'] = $titleCheck['error'];
        $notesCheck = Validator::validateText($fields['notes'] ?? '', 'Notes', 2, 300, false);
        if (!$notesCheck['valid']) $errors['notes'] = $notesCheck['error'];

        $file = $request->file('file');
        if ($file === null) {
            $errors['file'] = 'Select a file to upload (' . Catalog::uploadConfig()['description'] . ').';
        }
        if ($errors !== []) {
            Response::error(400, $errors['file'] ?? 'Please fix the highlighted document fields.', $errors);
        }

        $stored = UploadSecurity::validateAndStore($file, $user['id']);
        $submitNow = strtolower((string)($fields['submitForVerification'] ?? '')) === 'true';
        $status = $submitNow ? 'Verification Pending' : 'Uploaded';
        $docId = Validator::generateId('doc');

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'INSERT INTO student_documents
             (id, student_id, institution_id, document_type, title, notes, file_name, stored_name, mime_type, size_bytes, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $docId,
            $user['id'],
            $user['institutionId'],
            $docType,
            $titleCheck['value'],
            $notesCheck['value'],
            $stored['fileName'],
            $stored['storedName'],
            $stored['mimeType'],
            $stored['sizeBytes'],
            $status,
        ]);

        $get = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? LIMIT 1');
        $get->execute([$docId]);
        Response::json(201, [
            'message' => $submitNow
                ? 'Document uploaded and submitted for verification. Uploading does not automatically mark it verified.'
                : 'Document uploaded safely.',
            'document' => self::formatDoc($get->fetch()),
        ]);
    }

    public static function submitDocument(Request $request, string $docId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? AND student_id = ? LIMIT 1');
        $stmt->execute([$docId, $ctx['user']['id']]);
        $doc = $stmt->fetch();
        if (!$doc) {
            Response::error(404, 'Document not found.');
        }
        if ($doc['status'] === 'Verified') {
            Response::error(400, 'This document is already verified.');
        }
        $upd = $pdo->prepare("UPDATE student_documents SET status = 'Verification Pending', action_reason = NULL WHERE id = ?");
        $upd->execute([$docId]);
        $stmt->execute([$docId, $ctx['user']['id']]);
        Response::json(200, ['message' => 'Document submitted for verification.', 'document' => self::formatDoc($stmt->fetch())]);
    }

    public static function replaceDocument(Request $request, string $docId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? AND student_id = ? LIMIT 1');
        $stmt->execute([$docId, $user['id']]);
        $doc = $stmt->fetch();
        if (!$doc) {
            Response::error(404, 'Document not found.');
        }
        if ($doc['status'] === 'Verified') {
            Response::error(400, 'Verified documents cannot be replaced.');
        }

        $fields = $request->postFields();
        $titleCheck = Validator::validateRoleTitle($fields['title'] ?? $doc['title'], 'Document title', 120);
        if (!$titleCheck['valid']) {
            Response::error(400, $titleCheck['error'], ['title' => $titleCheck['error']]);
        }
        $file = $request->file('file');
        if ($file === null) {
            Response::error(400, 'Attach a replacement file.', ['file' => 'Replacement file is required.']);
        }
        $stored = UploadSecurity::validateAndStore($file, $user['id']);
        UploadSecurity::deleteStoredFile($user['id'], (string)$doc['stored_name']);

        $upd = $pdo->prepare(
            "UPDATE student_documents
             SET title = ?, file_name = ?, stored_name = ?, mime_type = ?, size_bytes = ?, status = 'Verification Pending', action_reason = NULL
             WHERE id = ?"
        );
        $upd->execute([$titleCheck['value'], $stored['fileName'], $stored['storedName'], $stored['mimeType'], $stored['sizeBytes'], $docId]);
        $stmt->execute([$docId, $user['id']]);
        Response::json(200, ['message' => 'Document updated and queued for verification.', 'document' => self::formatDoc($stmt->fetch())]);
    }

    public static function deleteDocument(Request $request, string $docId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? AND student_id = ? LIMIT 1');
        $stmt->execute([$docId, $ctx['user']['id']]);
        $doc = $stmt->fetch();
        if (!$doc) {
            Response::error(404, 'Document not found.');
        }
        UploadSecurity::deleteStoredFile($ctx['user']['id'], (string)$doc['stored_name']);
        $del = $pdo->prepare('DELETE FROM student_documents WHERE id = ?');
        $del->execute([$docId]);
        Response::json(200, ['ok' => true]);
    }

    public static function downloadDocumentFile(Request $request, string $docId): never
    {
        $ctx = Auth::requireAuth($request, false);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_documents WHERE id = ? LIMIT 1');
        $stmt->execute([$docId]);
        $doc = $stmt->fetch();
        if (!$doc) {
            Response::error(404, 'Document not found.');
        }

        // Strict least-privilege check: owning student, or verified institute reviewer for their institution,
        // or company recruiter ONLY if student shared that document in an application to that company.
        $allowed = false;
        if ($user['role'] === 'student' && $doc['student_id'] === $user['id']) {
            $allowed = true;
        } elseif ($user['role'] === 'institution' && $user['verificationStatus'] === 'Verified' && $doc['institution_id'] === $user['institutionId']) {
            $allowed = true;
        } elseif ($user['role'] === 'company' && $user['verificationStatus'] === 'Verified') {
            $appCheck = $pdo->prepare(
                'SELECT id FROM applications WHERE student_id = ? AND company_id = ? AND JSON_CONTAINS(shared_document_ids_json, ?) LIMIT 1'
            );
            $appCheck->execute([$doc['student_id'], $user['companyId'], json_encode($doc['id'])]);
            $allowed = (bool)$appCheck->fetch();
        }

        if (!$allowed) {
            Response::error(403, 'You are not authorized to access this document.');
        }

        $download = ($request->query['download'] ?? '') === '1';
        UploadSecurity::streamProtectedFile($doc['student_id'], $doc['stored_name'], $doc['file_name'], $doc['mime_type'], $download);
    }

    public static function listSkills(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_skills WHERE student_id = ? ORDER BY created_at DESC');
        $stmt->execute([$ctx['user']['id']]);
        Response::json(200, [
            'skills' => array_map([self::class, 'formatSkill'], $stmt->fetchAll() ?: []),
            'uploadConfig' => Catalog::uploadConfig(),
        ]);
    }

    public static function addSkill(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $fields = $request->postFields();
        $errors = [];

        $skillCheck = Validator::validateRoleTitle($fields['skillName'] ?? '', 'Skill name', 80);
        if (!$skillCheck['valid']) $errors['skillName'] = $skillCheck['error'];
        $certCheck = Validator::validateRoleTitle($fields['certificateTitle'] ?? '', 'Certificate title', 120);
        if (!$certCheck['valid']) $errors['certificateTitle'] = $certCheck['error'];
        $issuerCheck = Validator::validateOrgName($fields['issuer'] ?? '', 'Issuing organization');
        if (!$issuerCheck['valid']) $errors['issuer'] = $issuerCheck['error'];
        $dateCheck = Validator::validateShortDate($fields['issueDate'] ?? '', 'Issue date', true);
        if (!$dateCheck['valid']) $errors['issueDate'] = $dateCheck['error'];
        $credIdCheck = Validator::validateText($fields['credentialId'] ?? '', 'Credential ID', 2, 80, false);
        if (!$credIdCheck['valid']) $errors['credentialId'] = $credIdCheck['error'];
        $credUrlCheck = Validator::validateSafeUrl($fields['credentialUrl'] ?? '', 'Credential verification URL', false);
        if (!$credUrlCheck['valid']) $errors['credentialUrl'] = $credUrlCheck['error'];
        $notesCheck = Validator::validateText($fields['notes'] ?? '', 'Notes', 2, 400, false);
        if (!$notesCheck['valid']) $errors['notes'] = $notesCheck['error'];

        $file = $request->file('certificateFile');
        if ($file === null) {
            $errors['certificateFile'] = 'Attach a certificate file to add this skill.';
        }
        if ($errors !== []) {
            Response::error(400, $errors['certificateFile'] ?? 'Please fix the highlighted skill and certificate fields.', $errors);
        }

        $stored = UploadSecurity::validateAndStore($file, $user['id']);
        $skillId = Validator::generateId('skl');
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "INSERT INTO student_skills
             (id, student_id, institution_id, skill_name, certificate_title, issuer, issue_date,
              credential_id, credential_url, notes, certificate_file_name, certificate_stored_name,
              certificate_mime_type, certificate_size_bytes, verification_status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Verification Pending')"
        );
        $stmt->execute([
            $skillId,
            $user['id'],
            $user['institutionId'],
            $skillCheck['value'],
            $certCheck['value'],
            $issuerCheck['value'],
            $dateCheck['value'],
            $credIdCheck['value'],
            $credUrlCheck['value'],
            $notesCheck['value'],
            $stored['fileName'],
            $stored['storedName'],
            $stored['mimeType'],
            $stored['sizeBytes'],
        ]);

        $get = $pdo->prepare('SELECT * FROM student_skills WHERE id = ? LIMIT 1');
        $get->execute([$skillId]);
        Response::json(201, [
            'message' => 'Skill added with attached certificate. Certificate status is Verification Pending.',
            'skill' => self::formatSkill($get->fetch()),
        ]);
    }

    public static function updateSkillCertificate(Request $request, string $skillId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_skills WHERE id = ? AND student_id = ? LIMIT 1');
        $stmt->execute([$skillId, $user['id']]);
        $sk = $stmt->fetch();
        if (!$sk) {
            Response::error(404, 'Skill record not found.');
        }
        if ($sk['verification_status'] === 'Verified') {
            Response::error(400, 'Verified skill certificates cannot be replaced.');
        }

        $fields = $request->postFields();
        $certCheck = Validator::validateRoleTitle($fields['certificateTitle'] ?? $sk['certificate_title'], 'Certificate title', 120);
        if (!$certCheck['valid']) Response::error(400, $certCheck['error'], ['certificateTitle' => $certCheck['error']]);
        $issuerCheck = Validator::validateOrgName($fields['issuer'] ?? $sk['issuer'], 'Issuing organization');
        if (!$issuerCheck['valid']) Response::error(400, $issuerCheck['error'], ['issuer' => $issuerCheck['error']]);
        $dateCheck = Validator::validateShortDate($fields['issueDate'] ?? $sk['issue_date'], 'Issue date', true);
        if (!$dateCheck['valid']) Response::error(400, $dateCheck['error'], ['issueDate' => $dateCheck['error']]);

        $fileName = $sk['certificate_file_name'];
        $storedName = $sk['certificate_stored_name'];
        $mimeType = $sk['certificate_mime_type'];
        $sizeBytes = (int)$sk['certificate_size_bytes'];

        $file = $request->file('certificateFile');
        if ($file !== null) {
            $stored = UploadSecurity::validateAndStore($file, $user['id']);
            UploadSecurity::deleteStoredFile($user['id'], (string)$sk['certificate_stored_name']);
            $fileName = $stored['fileName'];
            $storedName = $stored['storedName'];
            $mimeType = $stored['mimeType'];
            $sizeBytes = $stored['sizeBytes'];
        }

        $upd = $pdo->prepare(
            "UPDATE student_skills
             SET certificate_title = ?, issuer = ?, issue_date = ?, credential_id = ?, credential_url = ?,
                 certificate_file_name = ?, certificate_stored_name = ?, certificate_mime_type = ?,
                 certificate_size_bytes = ?, verification_status = 'Verification Pending', action_reason = NULL
             WHERE id = ?"
        );
        $upd->execute([
            $certCheck['value'],
            $issuerCheck['value'],
            $dateCheck['value'],
            Validator::normalizeText($fields['credentialId'] ?? $sk['credential_id']),
            Validator::normalizeText($fields['credentialUrl'] ?? $sk['credential_url']),
            $fileName,
            $storedName,
            $mimeType,
            $sizeBytes,
            $skillId,
        ]);
        $stmt->execute([$skillId, $user['id']]);
        Response::json(200, [
            'message' => 'Certificate updated and set to Verification Pending.',
            'skill' => self::formatSkill($stmt->fetch()),
        ]);
    }

    public static function deleteSkill(Request $request, string $skillId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_skills WHERE id = ? AND student_id = ? LIMIT 1');
        $stmt->execute([$skillId, $ctx['user']['id']]);
        $sk = $stmt->fetch();
        if (!$sk) {
            Response::error(404, 'Skill record not found.');
        }
        UploadSecurity::deleteStoredFile($ctx['user']['id'], (string)$sk['certificate_stored_name']);
        $pdo->prepare('DELETE FROM student_skills WHERE id = ?')->execute([$skillId]);
        Response::json(200, ['ok' => true]);
    }

    public static function downloadSkillCertificate(Request $request, string $skillId): never
    {
        $ctx = Auth::requireAuth($request, false);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM student_skills WHERE id = ? LIMIT 1');
        $stmt->execute([$skillId]);
        $sk = $stmt->fetch();
        if (!$sk) {
            Response::error(404, 'Skill certificate not found.');
        }
        $allowed = ($user['role'] === 'student' && $sk['student_id'] === $user['id'])
            || ($user['role'] === 'institution' && $user['verificationStatus'] === 'Verified' && $sk['institution_id'] === $user['institutionId']);
        if (!$allowed) {
            Response::error(403, 'Access denied.');
        }
        $download = ($request->query['download'] ?? '') === '1';
        UploadSecurity::streamProtectedFile($sk['student_id'], $sk['certificate_stored_name'], $sk['certificate_file_name'], $sk['certificate_mime_type'], $download);
    }

    public static function listOpportunities(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $profile = self::formatProfile(self::fetchProfileRow($pdo, $user['id']));

        $skillsStmt = $pdo->prepare('SELECT * FROM student_skills WHERE student_id = ?');
        $skillsStmt->execute([$user['id']]);
        $skillRows = $skillsStmt->fetchAll() ?: [];

        $docsStmt = $pdo->prepare('SELECT * FROM student_documents WHERE student_id = ?');
        $docsStmt->execute([$user['id']]);
        $docRows = $docsStmt->fetchAll() ?: [];

        $appsStmt = $pdo->prepare('SELECT * FROM applications WHERE student_id = ?');
        $appsStmt->execute([$user['id']]);
        $appByOpp = [];
        foreach ($appsStmt->fetchAll() ?: [] as $a) {
            $appByOpp[$a['opportunity_id']] = [
                'id' => $a['id'],
                'status' => $a['status'],
                'submittedAt' => $a['submitted_at'],
                'updatedAt' => $a['updated_at'],
            ];
        }

        $items = [];
        foreach (self::fetchApprovedOpportunityRows($pdo, $user['institutionId'], $user) as $row) {
            $items[] = OpportunityEvaluator::evaluateForStudent(
                $row,
                $user,
                $profile,
                $skillRows,
                $docRows,
                $appByOpp[$row['id']] ?? null
            );
        }

        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $type = strtolower(trim((string)($request->query['type'] ?? '')));
        $mode = strtolower(trim((string)($request->query['mode'] ?? '')));
        $elig = strtolower(trim((string)($request->query['eligibility'] ?? '')));
        $openOnly = ($request->query['openOnly'] ?? '') === '1';

        $items = array_values(array_filter($items, static function (array $o) use ($q, $type, $mode, $elig, $openOnly): bool {
            if ($q !== '') {
                $hay = strtolower($o['title'] . ' ' . $o['companyName'] . ' ' . $o['description'] . ' ' . implode(' ', $o['requiredSkills']));
                if (!str_contains($hay, $q)) return false;
            }
            if ($type !== '' && strtolower($o['type']) !== $type) return false;
            if ($mode !== '' && strtolower($o['deliveryMode']) !== $mode) return false;
            if ($elig !== '' && strtolower($o['eligibilityAssessment']['status']) !== $elig) return false;
            if ($openOnly && $o['deadlinePassed']) return false;
            return true;
        }));

        if (($request->query['sort'] ?? 'newest') === 'deadline') {
            usort($items, static fn (array $a, array $b): int =>
                (OpportunityEvaluator::parseDeadlineEndTs($a['deadline']) ?? PHP_INT_MAX)
                <=> (OpportunityEvaluator::parseDeadlineEndTs($b['deadline']) ?? PHP_INT_MAX)
            );
        }

        Response::json(200, ['opportunities' => $items]);
    }

    public static function getOpportunity(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "SELECT * FROM opportunities
             WHERE id = ? AND institution_id = ? AND institution_approval_status = 'Approved'
               AND status = 'Active' AND is_active = 1
               AND JSON_CONTAINS(audience_json, '\"student\"')
             LIMIT 1"
        );
        $stmt->execute([$oppId, $user['institutionId']]);
        $row = $stmt->fetch();
        if (!$row || OpportunityEvaluator::isDeadlinePassed($row['deadline'] ?? null) || !OpportunityEvaluator::matchesStudentRoutingScope($row, $user)) {
            Response::error(404, 'Opportunity not found or not approved for student access.');
        }

        $profile = self::formatProfile(self::fetchProfileRow($pdo, $user['id']));
        $skillsStmt = $pdo->prepare('SELECT * FROM student_skills WHERE student_id = ?');
        $skillsStmt->execute([$user['id']]);
        $docsStmt = $pdo->prepare('SELECT * FROM student_documents WHERE student_id = ?');
        $docsStmt->execute([$user['id']]);
        $appStmt = $pdo->prepare('SELECT * FROM applications WHERE opportunity_id = ? AND student_id = ? LIMIT 1');
        $appStmt->execute([$oppId, $user['id']]);
        $appRow = $appStmt->fetch() ?: null;

        Response::json(200, [
            'opportunity' => OpportunityEvaluator::evaluateForStudent(
                $row,
                $user,
                $profile,
                $skillsStmt->fetchAll() ?: [],
                $docsStmt->fetchAll() ?: [],
                $appRow ? ['id' => $appRow['id'], 'status' => $appRow['status'], 'submittedAt' => $appRow['submitted_at']] : null
            ),
        ]);
    }

    public static function applyToOpportunity(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $noteCheck = Validator::validateText($body['coverNote'] ?? '', 'Application note', 5, 1000, false);
        if (!$noteCheck['valid']) {
            Response::error(400, $noteCheck['error'], ['coverNote' => $noteCheck['error']]);
        }

        $appId = Database::transaction(static function (PDO $db) use ($oppId, $user, $noteCheck, $request): string {
            $oppStmt = $db->prepare(
                "SELECT * FROM opportunities
                 WHERE id = ? AND institution_id = ? AND institution_approval_status = 'Approved'
                   AND status = 'Active' AND is_active = 1
                   AND JSON_CONTAINS(audience_json, '\"student\"')
                 LIMIT 1 FOR UPDATE"
            );
            $oppStmt->execute([$oppId, $user['institutionId']]);
            $oppRow = $oppStmt->fetch();
            if (!$oppRow || !OpportunityEvaluator::matchesStudentRoutingScope($oppRow, $user)) {
                throw new HttpException(404, 'Opportunity not found or not approved for student access.');
            }

            $dupStmt = $db->prepare('SELECT id FROM applications WHERE opportunity_id = ? AND student_id = ? LIMIT 1');
            $dupStmt->execute([$oppId, $user['id']]);
            if ($dupStmt->fetch()) {
                throw new HttpException(409, 'You have already applied to this opportunity.');
            }

            $profile = self::formatProfile(self::fetchProfileRow($db, $user['id']));
            $skillsStmt = $db->prepare('SELECT * FROM student_skills WHERE student_id = ?');
            $skillsStmt->execute([$user['id']]);
            $docsStmt = $db->prepare('SELECT * FROM student_documents WHERE student_id = ?');
            $docsStmt->execute([$user['id']]);

            $eval = OpportunityEvaluator::evaluateForStudent(
                $oppRow,
                $user,
                $profile,
                $skillsStmt->fetchAll() ?: [],
                $docsStmt->fetchAll() ?: [],
                null
            );

            if ($eval['deadlinePassed']) {
                throw new HttpException(400, 'The application deadline for this opportunity has passed.');
            }
            if ($eval['eligibilityAssessment']['status'] !== 'Eligible') {
                throw new HttpException(400, 'Mandatory eligibility criteria and required documents must be satisfied before applying.');
            }

            $id = Validator::generateId('app');
            $ins = $db->prepare(
                "INSERT INTO applications (id, opportunity_id, student_id, institution_id, company_id, cover_note, shared_document_ids_json, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'Applied')"
            );
            $ins->execute([
                $id,
                $oppId,
                $user['id'],
                $user['institutionId'],
                $oppRow['company_id'],
                $noteCheck['value'],
                json_encode($eval['eligibilityAssessment']['matchedDocumentIds']),
            ]);

            $hist = $db->prepare(
                "INSERT INTO application_status_history (id, application_id, status, note, actor_user_id, actor_role)
                 VALUES (?, ?, 'Applied', ?, ?, 'student')"
            );
            $hist->execute([Validator::generateId('ash'), $id, 'Application submitted by student.', $user['id']]);

            NotificationService::notify(
                $db,
                $user['id'],
                'application',
                'Application submitted: ' . $oppRow['title'],
                'Your application to ' . $oppRow['company_name'] . ' is now Applied.',
                'student',
                'applications',
                $id
            );
            AuditLogger::log($db, $user['id'], 'student', 'application.submitted', 'application', $id, null, ['opportunityId' => $oppId], $request->ip);
            return $id;
        });

        Response::json(201, ['message' => 'Application submitted.', 'application' => ['id' => $appId, 'status' => 'Applied']]);
    }

    public static function listApplications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT a.*, o.title, o.company_name, o.type, o.delivery_mode, o.location, o.deadline
             FROM applications a
             INNER JOIN opportunities o ON o.id = a.opportunity_id
             WHERE a.student_id = ?
             ORDER BY a.updated_at DESC'
        );
        $stmt->execute([$ctx['user']['id']]);
        $rows = $stmt->fetchAll() ?: [];

        $histStmt = $pdo->prepare(
            'SELECT status, note, actor_role AS updatedByRole, created_at AS updatedAt
             FROM application_status_history
             WHERE application_id = ?
             ORDER BY created_at ASC'
        );

        $out = [];
        foreach ($rows as $r) {
            $histStmt->execute([$r['id']]);
            $out[] = [
                'id' => $r['id'],
                'opportunityId' => $r['opportunity_id'],
                'status' => $r['status'],
                'coverNote' => $r['cover_note'] ?? '',
                'submittedAt' => $r['submitted_at'],
                'updatedAt' => $r['updated_at'],
                'opportunity' => [
                    'id' => $r['opportunity_id'],
                    'title' => $r['title'],
                    'companyName' => $r['company_name'],
                    'type' => $r['type'],
                    'deliveryMode' => $r['delivery_mode'],
                    'location' => $r['location'],
                    'deadline' => $r['deadline'],
                ],
                'statusHistory' => $histStmt->fetchAll() ?: [],
            ];
        }

        Response::json(200, ['applications' => $out]);
    }

    public static function listTrainings(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "SELECT * FROM trainings
             WHERE institution_id = ? AND institution_approval_status = 'Approved'
               AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"student\"')
             ORDER BY start_date ASC, created_at DESC"
        );
        $stmt->execute([$user['institutionId']]);
        $out = [];
        foreach ($stmt->fetchAll() ?: [] as $tr) {
            $out[] = self::formatTrainingForStudent($pdo, $tr, $user);
        }
        Response::json(200, ['trainings' => $out]);
    }

    public static function registerTraining(Request $request, string $trainingId): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];

        $reg = Database::transaction(static function (PDO $db) use ($trainingId, $user, $request): array {
            $trStmt = $db->prepare(
                "SELECT * FROM trainings
                 WHERE id = ? AND institution_id = ? AND institution_approval_status = 'Approved'
                   AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"student\"')
                 LIMIT 1 FOR UPDATE"
            );
            $trStmt->execute([$trainingId, $user['institutionId']]);
            $tr = $trStmt->fetch();
            if (!$tr) {
                throw new HttpException(404, 'Training program not found or not approved for student access.');
            }
            if (!in_array($tr['program_status'], ['Upcoming', 'Ongoing'], true)) {
                throw new HttpException(400, 'This training program is no longer open for registration.');
            }
            if (OpportunityEvaluator::isDeadlinePassed($tr['registration_deadline'] ?? null)) {
                throw new HttpException(400, 'The registration deadline has passed.');
            }

            $dup = $db->prepare("SELECT id, status FROM training_registrations WHERE training_id = ? AND user_id = ? LIMIT 1");
            $dup->execute([$trainingId, $user['id']]);
            $existing = $dup->fetch();
            if ($existing && $existing['status'] !== 'Cancelled') {
                throw new HttpException(409, 'You are already registered for this training program.');
            }

            if ($tr['capacity'] !== null) {
                $cntStmt = $db->prepare("SELECT COUNT(*) FROM training_registrations WHERE training_id = ? AND status <> 'Cancelled'");
                $cntStmt->execute([$trainingId]);
                if ((int)$cntStmt->fetchColumn() >= (int)$tr['capacity']) {
                    throw new HttpException(409, 'No seats remaining for this training program.');
                }
            }

            $isPaid = (int)$tr['is_paid'] === 1 && (float)$tr['price'] > 0;
            $status = $isPaid ? 'Pending Fee Confirmation' : 'Registered';

            if ($existing) {
                $upd = $db->prepare('UPDATE training_registrations SET status = ?, registered_at = UTC_TIMESTAMP() WHERE id = ?');
                $upd->execute([$status, $existing['id']]);
                $regId = $existing['id'];
            } else {
                $regId = Validator::generateId('treg');
                $ins = $db->prepare(
                    'INSERT INTO training_registrations (id, training_id, user_id, user_role, institution_id, status)
                     VALUES (?, ?, ?, ?, ?, ?)'
                );
                $ins->execute([$regId, $trainingId, $user['id'], 'student', $user['institutionId'], $status]);
            }

            NotificationService::notify(
                $db,
                $user['id'],
                'training',
                'Training registration: ' . $tr['title'],
                $isPaid ? ('Fee: ' . $tr['currency'] . ' ' . number_format((float)$tr['price'], 2)) : 'Registered (Free).',
                'student',
                'training',
                $trainingId
            );
            AuditLogger::log($db, $user['id'], 'student', 'training.registered', 'training', $trainingId, null, null, $request->ip);
            return ['id' => $regId, 'status' => $status];
        });

        Response::json(201, ['message' => 'Training registration saved.', 'registration' => $reg]);
    }

    public static function cancelTraining(Request $request, string $trainingId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare("SELECT * FROM training_registrations WHERE training_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1");
        $stmt->execute([$trainingId, $ctx['user']['id']]);
        $reg = $stmt->fetch();
        if (!$reg) {
            Response::error(404, 'Active training registration not found.');
        }
        if ($reg['status'] === 'Completed') {
            Response::error(400, 'Completed training registrations cannot be cancelled.');
        }
        $pdo->prepare("UPDATE training_registrations SET status = 'Cancelled' WHERE id = ?")->execute([$reg['id']]);
        Response::json(200, ['message' => 'Training registration cancelled.']);
    }

    public static function listInternships(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT i.*, c.name AS company_name
             FROM internships i
             INNER JOIN companies c ON c.id = i.company_id
             WHERE i.student_id = ?
             ORDER BY i.updated_at DESC'
        );
        $stmt->execute([$ctx['user']['id']]);
        $fbStmt = $pdo->prepare('SELECT author_name AS author, comment, created_at AS date FROM internship_feedback WHERE internship_id = ? ORDER BY created_at ASC');

        $out = [];
        foreach ($stmt->fetchAll() ?: [] as $r) {
            $fbStmt->execute([$r['id']]);
            $out[] = [
                'id' => $r['id'],
                'title' => $r['title'],
                'companyName' => $r['company_name'],
                'deliveryMode' => $r['delivery_mode'],
                'location' => $r['location'],
                'startDate' => $r['start_date'],
                'endDate' => $r['end_date'],
                'mentorName' => $r['mentor_name'],
                'mentorTitle' => $r['mentor_title'],
                'mentorContactAuthorized' => $r['mentor_contact_authorized'],
                'progressStatus' => $r['progress_status'],
                'milestones' => OpportunityEvaluator::decodeJsonArray($r['milestones_json'] ?? '[]'),
                'mentorFeedback' => $fbStmt->fetchAll() ?: [],
                'completionRecord' => $r['completion_summary'] ? [
                    'summary' => $r['completion_summary'],
                    'completedAt' => $r['completed_at'],
                ] : null,
            ];
        }
        Response::json(200, ['internships' => $out]);
    }

    public static function listEvents(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "SELECT er.*, c.name AS company_name
             FROM event_requests er
             INNER JOIN companies c ON c.id = er.company_id
             WHERE er.institution_id = ? AND er.request_status = 'Accepted'
               AND er.is_active = 1 AND JSON_CONTAINS(er.audience_json, '\"student\"')
             ORDER BY er.event_date ASC"
        );
        $stmt->execute([$user['institutionId']]);
        $out = [];
        foreach ($stmt->fetchAll() ?: [] as $ev) {
            $out[] = self::formatEventForStudent($pdo, $ev, $user);
        }
        Response::json(200, ['events' => $out]);
    }

    public static function registerEvent(Request $request, string $eventId): never
    {
        $ctx = Auth::requireRole($request, ['student'], true);
        $user = $ctx['user'];
        $body = $request->json();
        $mode = ($body['action'] ?? '') === 'interest' ? 'Interested' : 'Registered';
        $noteCheck = Validator::validateText($body['note'] ?? '', 'Note', 2, 400, false);
        if (!$noteCheck['valid']) {
            Response::error(400, $noteCheck['error']);
        }

        $reg = Database::transaction(static function (PDO $db) use ($eventId, $user, $mode, $noteCheck): array {
            $evStmt = $db->prepare(
                "SELECT * FROM event_requests
                 WHERE id = ? AND institution_id = ? AND request_status = 'Accepted'
                   AND is_active = 1 AND JSON_CONTAINS(audience_json, '\"student\"')
                 LIMIT 1 FOR UPDATE"
            );
            $evStmt->execute([$eventId, $user['institutionId']]);
            $ev = $evStmt->fetch();
            if (!$ev) {
                throw new HttpException(404, 'Event not found or not approved for student access.');
            }
            if (OpportunityEvaluator::isDeadlinePassed($ev['registration_deadline'] ?? null)) {
                throw new HttpException(400, 'Registration deadline has passed.');
            }

            $dup = $db->prepare('SELECT id, status FROM event_registrations WHERE event_request_id = ? AND user_id = ? LIMIT 1');
            $dup->execute([$eventId, $user['id']]);
            $existing = $dup->fetch();
            if ($existing && $existing['status'] !== 'Cancelled') {
                throw new HttpException(409, 'You are already registered or marked interested for this event.');
            }

            if ($ev['capacity'] !== null) {
                $cntStmt = $db->prepare("SELECT COUNT(*) FROM event_registrations WHERE event_request_id = ? AND status <> 'Cancelled'");
                $cntStmt->execute([$eventId]);
                if ((int)$cntStmt->fetchColumn() >= (int)$ev['capacity']) {
                    throw new HttpException(409, 'This event has reached capacity.');
                }
            }

            if ($existing) {
                $db->prepare('UPDATE event_registrations SET status = ?, note = ?, registered_at = UTC_TIMESTAMP() WHERE id = ?')
                   ->execute([$mode, $noteCheck['value'], $existing['id']]);
                $id = $existing['id'];
            } else {
                $id = Validator::generateId('ereg');
                $db->prepare(
                    'INSERT INTO event_registrations (id, event_request_id, user_id, user_role, institution_id, status, note)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                )->execute([$id, $eventId, $user['id'], 'student', $user['institutionId'], $mode, $noteCheck['value']]);
            }

            NotificationService::notify($db, $user['id'], 'event', "{$mode}: " . $ev['title'], 'Event date: ' . $ev['event_date'], 'student', 'events', $eventId);
            return ['id' => $id, 'status' => $mode];
        });

        Response::json(201, ['message' => "Saved as {$mode}.", 'registration' => $reg]);
    }

    public static function cancelEvent(Request $request, string $eventId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare("SELECT id FROM event_registrations WHERE event_request_id = ? AND user_id = ? AND status <> 'Cancelled' LIMIT 1");
        $stmt->execute([$eventId, $ctx['user']['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error(404, 'Active event registration not found.');
        }
        $pdo->prepare("UPDATE event_registrations SET status = 'Cancelled' WHERE id = ?")->execute([$row['id']]);
        Response::json(200, ['message' => 'Event registration cancelled.']);
    }

    public static function getPortfolio(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        Response::json(200, ['portfolio' => self::assemblePortfolio($pdo, $ctx['user'])]);
    }

    public static function updatePortfolioSettings(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $body = $request->json();
        $vis = strtolower(trim((string)($body['visibility'] ?? 'institution')));
        if (!in_array($vis, ['private', 'institution', 'link'], true)) {
            Response::error(400, 'Select a valid portfolio visibility setting.');
        }

        $pdo = Database::connection();
        $row = self::fetchProfileRow($pdo, $user['id']);
        $token = $row['portfolio_share_token'];
        if ($vis === 'link' && (!$token || !empty($body['regenerateToken']))) {
            $token = bin2hex(random_bytes(16));
        } elseif ($vis !== 'link') {
            $token = null;
        }

        $settings = [
            'showContact' => !empty($body['showContact']),
            'showEducation' => ($body['showEducation'] ?? true) !== false,
            'showProjects' => ($body['showProjects'] ?? true) !== false,
            'showInternships' => ($body['showInternships'] ?? true) !== false,
            'showTrainings' => ($body['showTrainings'] ?? true) !== false,
            'showAchievements' => ($body['showAchievements'] ?? true) !== false,
        ];

        $pdo->prepare('UPDATE student_profiles SET portfolio_visibility = ?, portfolio_share_token = ?, portfolio_settings_json = ? WHERE user_id = ?')
            ->execute([$vis, $token, json_encode($settings), $user['id']]);

        Response::json(200, [
            'message' => 'Portfolio visibility settings saved.',
            'settings' => array_merge(['visibility' => $vis, 'shareToken' => $token], $settings),
        ]);
    }

    public static function sharedPortfolio(string $token): never
    {
        if ($token === '' || !preg_match('/^[a-f0-9]{16,64}$/', $token)) {
            Response::error(404, 'Shared portfolio link is unavailable or disabled.');
        }
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "SELECT u.*, sp.portfolio_settings_json
             FROM student_profiles sp
             INNER JOIN users u ON u.id = sp.user_id
             WHERE sp.portfolio_visibility = 'link' AND sp.portfolio_share_token = ? AND u.is_active = 1
             LIMIT 1"
        );
        $stmt->execute([$token]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error(404, 'Shared portfolio link is unavailable or disabled.');
        }

        $user = Auth::hydrateRoleUser($pdo, $row);
        $full = self::assemblePortfolio($pdo, $user);
        $s = $full['settings'];

        Response::json(200, [
            'portfolio' => [
                'student' => array_merge(
                    [
                        'fullName' => $full['student']['fullName'],
                        'institutionName' => $full['student']['institutionName'],
                        'department' => $full['student']['department'],
                        'program' => $full['student']['program'],
                        'studyYear' => $full['student']['studyYear'],
                        'verificationStatus' => $full['student']['verificationStatus'],
                    ],
                    !empty($s['showContact']) ? ['email' => $full['student']['email'], 'phone' => $full['student']['phone']] : []
                ),
                'profile' => $full['profile'],
                'skills' => $full['skills'],
                'education' => !empty($s['showEducation']) ? $full['education'] : [],
                'experienceAndProjects' => !empty($s['showProjects']) ? $full['experienceAndProjects'] : [],
                'completedTrainings' => !empty($s['showTrainings']) ? $full['completedTrainings'] : [],
                'internships' => !empty($s['showInternships'])
                    ? array_values(array_filter($full['internships'], static fn (array $i): bool => $i['progressStatus'] === 'Completed' || $i['completionRecord'] !== null))
                    : [],
                'achievements' => !empty($s['showAchievements']) ? $full['achievements'] : [],
            ],
        ]);
    }

    private static function assemblePortfolio(PDO $pdo, array $user): array
    {
        $profile = self::formatProfile(self::fetchProfileRow($pdo, $user['id']));
        $skillsStmt = $pdo->prepare('SELECT * FROM student_skills WHERE student_id = ? ORDER BY created_at DESC');
        $skillsStmt->execute([$user['id']]);
        $skills = array_map(static fn (array $s): array => [
            'id' => $s['id'],
            'skillName' => $s['skill_name'],
            'certificateTitle' => $s['certificate_title'],
            'issuer' => $s['issuer'],
            'issueDate' => $s['issue_date'],
            'credentialId' => $s['credential_id'],
            'credentialUrl' => $s['credential_url'],
            'verificationStatus' => $s['verification_status'],
        ], $skillsStmt->fetchAll() ?: []);

        $trStmt = $pdo->prepare(
            "SELECT r.*, t.title, t.company_name, t.delivery_mode
             FROM training_registrations r
             INNER JOIN trainings t ON t.id = r.training_id
             WHERE r.user_id = ? AND r.status = 'Completed'"
        );
        $trStmt->execute([$user['id']]);
        $trainings = array_map(static fn (array $r): array => [
            'registrationId' => $r['id'],
            'trainingId' => $r['training_id'],
            'title' => $r['title'],
            'companyName' => $r['company_name'],
            'deliveryMode' => $r['delivery_mode'],
            'completedAt' => $r['completed_at'] ?? $r['updated_at'],
        ], $trStmt->fetchAll() ?: []);

        $intStmt = $pdo->prepare(
            'SELECT i.*, c.name AS company_name FROM internships i INNER JOIN companies c ON c.id = i.company_id WHERE i.student_id = ?'
        );
        $intStmt->execute([$user['id']]);
        $internships = array_map(static fn (array $r): array => [
            'id' => $r['id'],
            'title' => $r['title'],
            'companyName' => $r['company_name'],
            'deliveryMode' => $r['delivery_mode'],
            'startDate' => $r['start_date'],
            'endDate' => $r['end_date'],
            'progressStatus' => $r['progress_status'],
            'completionRecord' => $r['completion_summary'] ? [
                'summary' => $r['completion_summary'],
                'completedAt' => $r['completed_at'],
            ] : null,
        ], $intStmt->fetchAll() ?: []);

        return [
            'student' => $user,
            'profile' => [
                'headline' => $profile['headline'],
                'bio' => $profile['bio'],
                'city' => $profile['city'],
                'interests' => $profile['interests'],
                'linkedinUrl' => $profile['linkedinUrl'],
                'githubUrl' => $profile['githubUrl'],
            ],
            'skills' => $skills,
            'education' => $profile['education'],
            'experienceAndProjects' => $profile['experienceAndProjects'],
            'completedTrainings' => $trainings,
            'internships' => $internships,
            'achievements' => $profile['achievements'],
            'settings' => $profile['portfolioSettings'],
        ];
    }

    public static function listNotifications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $user = $ctx['user'];
        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView,
                    target_id AS targetId, is_read, created_at AS createdAt
             FROM notifications
             WHERE user_id = ?
             ORDER BY created_at DESC LIMIT 50'
        );
        $stmt->execute([$user['id']]);
        $rows = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            unset($n['is_read']);
            return $n;
        }, $stmt->fetchAll() ?: []);

        $unread = count(array_filter($rows, static fn (array $n): bool => !$n['isRead']));
        Response::json(200, [
            'notifications' => $rows,
            'upcomingDeadlines' => [],
            'unreadCount' => $unread,
        ]);
    }

    public static function markNotificationRead(Request $request, string $notifId): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $upd = $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?');
        $upd->execute([$notifId, $ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    public static function markAllNotificationsRead(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['student']);
        $pdo = Database::connection();
        $pdo->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }
}
