<?php

declare(strict_types=1);

namespace Portal\Modules\Shared;

final class OpportunityEvaluator
{
    public static function parseDeadlineEndTs(?string $dateStr): ?int
    {
        if ($dateStr === null || trim($dateStr) === '') {
            return null;
        }
        $clean = trim($dateStr);
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $clean)) {
            $ts = strtotime($clean . ' 23:59:59 UTC');
            return $ts === false ? null : $ts;
        }
        $ts = strtotime($clean);
        return $ts === false ? null : $ts;
    }

    public static function isDeadlinePassed(?string $dateStr): bool
    {
        $ts = self::parseDeadlineEndTs($dateStr);
        return $ts !== null && time() > $ts;
    }

    public static function decodeJsonArray(mixed $val): array
    {
        if (is_array($val)) {
            return $val;
        }
        if (!is_string($val) || trim($val) === '') {
            return [];
        }
        $decoded = json_decode($val, true);
        return is_array($decoded) ? $decoded : [];
    }

    public static function matchesStudentRoutingScope(array $row, array $user): bool
    {
        $scope = self::decodeJsonArray($row['routing_scope_json'] ?? null);
        if ($scope === [] || !empty($scope['campusWide'])) {
            return true;
        }
        $depts = self::decodeJsonArray($scope['departments'] ?? []);
        if ($depts !== [] && !in_array(strtolower(trim((string)($user['department'] ?? ''))), array_map(static fn ($d): string => strtolower(trim((string)$d)), $depts), true)) {
            return false;
        }
        $progs = self::decodeJsonArray($scope['programs'] ?? []);
        if ($progs !== [] && !in_array(strtolower(trim((string)($user['program'] ?? ''))), array_map(static fn ($p): string => strtolower(trim((string)$p)), $progs), true)) {
            return false;
        }
        $years = self::decodeJsonArray($scope['studyYears'] ?? []);
        if ($years !== [] && !in_array(strtolower(trim((string)($user['studyYear'] ?? ''))), array_map(static fn ($y): string => strtolower(trim((string)$y)), $years), true)) {
            return false;
        }
        return true;
    }

    public static function matchesFacultyRoutingScope(array $row, array $user): bool
    {
        $scope = self::decodeJsonArray($row['routing_scope_json'] ?? null);
        if ($scope === [] || !empty($scope['campusWide'])) {
            return true;
        }
        $depts = self::decodeJsonArray($scope['departments'] ?? []);
        if ($depts !== [] && !in_array(strtolower(trim((string)($user['department'] ?? ''))), array_map(static fn ($d): string => strtolower(trim((string)$d)), $depts), true)) {
            return false;
        }
        $groups = self::decodeJsonArray($scope['facultyGroups'] ?? []);
        if ($groups !== [] && !in_array(strtolower(trim((string)($user['designation'] ?? ''))), array_map(static fn ($g): string => strtolower(trim((string)$g)), $groups), true)) {
            return false;
        }
        return true;
    }

    public static function evaluateForStudent(
        array $oppRow,
        array $user,
        array $profile,
        array $skills,
        array $docs,
        ?array $existingApp
    ): array {
        $reqSkills = self::decodeJsonArray($oppRow['required_skills_json'] ?? null);
        $prefSkills = self::decodeJsonArray($oppRow['preferred_skills_json'] ?? null);
        $elig = self::decodeJsonArray($oppRow['eligibility_json'] ?? null);
        $reqDocs = self::decodeJsonArray($oppRow['required_documents_json'] ?? null);
        $audience = self::decodeJsonArray($oppRow['audience_json'] ?? null);

        $skillByLower = [];
        foreach ($skills as $s) {
            $k = strtolower(trim((string)($s['skill_name'] ?? '')));
            if ($k === '') {
                continue;
            }
            if (!isset($skillByLower[$k]) || ($s['verification_status'] ?? '') === 'Verified') {
                $skillByLower[$k] = $s;
            }
        }

        $matchedVerifiedReq = [];
        $matchedUnverifiedReq = [];
        $missingReq = [];
        foreach ($reqSkills as $req) {
            $k = strtolower(trim((string)$req));
            if (!isset($skillByLower[$k])) {
                $missingReq[] = $req;
            } elseif (($skillByLower[$k]['verification_status'] ?? '') === 'Verified') {
                $matchedVerifiedReq[] = $req;
            } else {
                $matchedUnverifiedReq[] = [
                    'skill' => $req,
                    'status' => $skillByLower[$k]['verification_status'],
                ];
            }
        }

        $matchedPref = [];
        $missingPref = [];
        foreach ($prefSkills as $pref) {
            $k = strtolower(trim((string)$pref));
            if (isset($skillByLower[$k])) {
                $matchedPref[] = ['skill' => $pref, 'status' => $skillByLower[$k]['verification_status']];
            } else {
                $missingPref[] = $pref;
            }
        }

        $totalMatchedReq = count($matchedVerifiedReq) + count($matchedUnverifiedReq);
        $summary = 'No specific required skills listed by the company.';
        if (count($reqSkills) > 0) {
            if (count($matchedVerifiedReq) === count($reqSkills)) {
                $summary = 'All ' . count($reqSkills) . ' required skill(s) matched with verified certificates.';
            } elseif ($totalMatchedReq === count($reqSkills)) {
                $summary = 'All ' . count($reqSkills) . ' required skill(s) added (' . count($matchedUnverifiedReq) . ' awaiting certificate verification).';
            } elseif ($totalMatchedReq > 0) {
                $summary = $totalMatchedReq . ' of ' . count($reqSkills) . ' required skill(s) matched; ' . count($missingReq) . ' missing.';
            } else {
                $summary = '0 of ' . count($reqSkills) . ' required skill(s) matched yet.';
            }
        }

        $checks = [];
        $hasUnmet = false;
        $hasAwaiting = false;

        if (($user['verificationStatus'] ?? '') !== 'Verified') {
            $hasUnmet = true;
            $checks[] = [
                'criterion' => 'Institutional verification',
                'status' => 'unmet',
                'detail' => 'Your student account must be verified by your institution.',
            ];
        } else {
            $checks[] = [
                'criterion' => 'Institutional verification',
                'status' => 'met',
                'detail' => 'Verified student at ' . ($user['institutionName'] ?? '') . '.',
            ];
        }

        $allowedDepts = self::decodeJsonArray($elig['allowedDepartments'] ?? []);
        if ($allowedDepts !== []) {
            $ok = false;
            foreach ($allowedDepts as $d) {
                if (strcasecmp(trim((string)$d), trim((string)($user['department'] ?? ''))) === 0) {
                    $ok = true;
                    break;
                }
            }
            if ($ok) {
                $checks[] = ['criterion' => 'Department', 'status' => 'met', 'detail' => ($user['department'] ?? '') . ' is eligible.'];
            } else {
                $hasUnmet = true;
                $checks[] = ['criterion' => 'Department', 'status' => 'unmet', 'detail' => 'Restricted to: ' . implode(', ', $allowedDepts) . '.'];
            }
        }

        $allowedPrograms = self::decodeJsonArray($elig['allowedPrograms'] ?? []);
        if ($allowedPrograms !== []) {
            $ok = false;
            foreach ($allowedPrograms as $p) {
                if (strcasecmp(trim((string)$p), trim((string)($user['program'] ?? ''))) === 0) {
                    $ok = true;
                    break;
                }
            }
            if ($ok) {
                $checks[] = ['criterion' => 'Course / program', 'status' => 'met', 'detail' => ($user['program'] ?? '') . ' is eligible.'];
            } else {
                $hasUnmet = true;
                $checks[] = ['criterion' => 'Course / program', 'status' => 'unmet', 'detail' => 'Restricted to: ' . implode(', ', $allowedPrograms) . '.'];
            }
        }

        $allowedYears = self::decodeJsonArray($elig['allowedStudyYears'] ?? ($elig['minStudyYears'] ?? []));
        if ($allowedYears !== []) {
            $ok = false;
            foreach ($allowedYears as $y) {
                if (strcasecmp(trim((string)$y), trim((string)($user['studyYear'] ?? ''))) === 0) {
                    $ok = true;
                    break;
                }
            }
            if ($ok) {
                $checks[] = ['criterion' => 'Study year', 'status' => 'met', 'detail' => ($user['studyYear'] ?? '') . ' meets criteria.'];
            } else {
                $hasUnmet = true;
                $checks[] = ['criterion' => 'Study year', 'status' => 'unmet', 'detail' => 'Eligible study years: ' . implode(', ', $allowedYears) . '.'];
            }
        }

        if (isset($elig['minCgpa']) && $elig['minCgpa'] !== null && $elig['minCgpa'] !== '') {
            $minCgpa = (float)$elig['minCgpa'];
            $studentCgpa = $profile['cgpa'] ?? null;
            if ($studentCgpa === null || $studentCgpa === '') {
                $hasAwaiting = true;
                $checks[] = ['criterion' => "Minimum CGPA ({$minCgpa})", 'status' => 'awaiting', 'detail' => 'Add your CGPA in My Profile.'];
            } elseif ((float)$studentCgpa >= $minCgpa) {
                $checks[] = ['criterion' => "Minimum CGPA ({$minCgpa})", 'status' => 'met', 'detail' => "Recorded CGPA ({$studentCgpa}) meets requirement."];
            } else {
                $hasUnmet = true;
                $checks[] = ['criterion' => "Minimum CGPA ({$minCgpa})", 'status' => 'unmet', 'detail' => "Requires at least {$minCgpa} CGPA."];
            }
        }

        $docStatuses = [];
        $matchedDocIds = [];
        $requireVerifiedDocs = !empty($elig['requireVerifiedDocuments']);
        foreach ($reqDocs as $reqDoc) {
            $reqLabel = is_string($reqDoc) ? $reqDoc : (string)($reqDoc['documentType'] ?? $reqDoc['title'] ?? 'Document');
            $found = null;
            foreach ($docs as $d) {
                if (
                    strcasecmp((string)$d['document_type'], $reqLabel) === 0 ||
                    strcasecmp((string)$d['title'], $reqLabel) === 0
                ) {
                    $found = $d;
                    break;
                }
            }
            if (!$found) {
                $hasAwaiting = true;
                $checks[] = ['criterion' => "Required document: {$reqLabel}", 'status' => 'awaiting', 'detail' => "Upload \"{$reqLabel}\" in My Profile > Documents."];
                $docStatuses[] = ['requiredDocument' => $reqLabel, 'status' => 'Missing', 'documentId' => null];
            } elseif ($found['status'] === 'Action Required') {
                $hasAwaiting = true;
                $checks[] = ['criterion' => "Required document: {$reqLabel}", 'status' => 'awaiting', 'detail' => "\"{$found['title']}\" requires action before applying."];
                $docStatuses[] = ['requiredDocument' => $reqLabel, 'status' => $found['status'], 'documentId' => $found['id'], 'actionReason' => $found['action_reason']];
            } elseif ($requireVerifiedDocs && $found['status'] !== 'Verified') {
                $hasAwaiting = true;
                $checks[] = ['criterion' => "Required document: {$reqLabel}", 'status' => 'awaiting', 'detail' => "\"{$found['title']}\" is {$found['status']}; Verified status is required."];
                $docStatuses[] = ['requiredDocument' => $reqLabel, 'status' => $found['status'], 'documentId' => $found['id']];
            } else {
                $matchedDocIds[] = $found['id'];
                $checks[] = ['criterion' => "Required document: {$reqLabel}", 'status' => 'met', 'detail' => "\"{$found['title']}\" ({$found['status']})."];
                $docStatuses[] = ['requiredDocument' => $reqLabel, 'status' => $found['status'], 'documentId' => $found['id']];
            }
        }

        $deadlinePassed = self::isDeadlinePassed($oppRow['deadline'] ?? null);
        $eligibilityStatus = $hasUnmet ? 'Not eligible' : ($hasAwaiting ? 'Awaiting information' : 'Eligible');

        return [
            'id' => $oppRow['id'],
            'companyId' => $oppRow['company_id'],
            'companyName' => $oppRow['company_name'],
            'institutionId' => $oppRow['institution_id'],
            'title' => $oppRow['title'],
            'type' => $oppRow['type'],
            'description' => $oppRow['description'],
            'audience' => $audience,
            'requiredSkills' => $reqSkills,
            'preferredSkills' => $prefSkills,
            'eligibility' => $elig,
            'requiredDocuments' => $reqDocs,
            'deliveryMode' => $oppRow['delivery_mode'],
            'location' => $oppRow['location'],
            'duration' => $oppRow['duration'],
            'stipendOrSalary' => $oppRow['stipend_or_salary'],
            'startDate' => $oppRow['start_date'],
            'deadline' => $oppRow['deadline'],
            'institutionApprovalStatus' => $oppRow['institution_approval_status'],
            'status' => $oppRow['status'],
            'isActive' => (int)$oppRow['is_active'] === 1,
            'approvedAt' => $oppRow['approved_at'],
            'createdAt' => $oppRow['created_at'],
            'skillMatch' => [
                'summary' => $summary,
                'matchedVerifiedRequired' => $matchedVerifiedReq,
                'matchedUnverifiedRequired' => $matchedUnverifiedReq,
                'missingRequired' => $missingReq,
                'matchedPreferred' => $matchedPref,
                'missingPreferred' => $missingPref,
            ],
            'eligibilityAssessment' => [
                'status' => $eligibilityStatus,
                'checks' => $checks,
                'documentStatuses' => $docStatuses,
                'matchedDocumentIds' => array_values(array_unique($matchedDocIds)),
                'notes' => $elig['notes'] ?? '',
            ],
            'deadlinePassed' => $deadlinePassed,
            'application' => $existingApp,
            'canApply' =>
                ($user['verificationStatus'] ?? '') === 'Verified' &&
                $existingApp === null &&
                !$deadlinePassed &&
                ($oppRow['status'] ?? 'Active') === 'Active' &&
                $eligibilityStatus === 'Eligible',
        ];
    }

    public static function evaluateForFaculty(
        array $oppRow,
        array $user,
        array $profile,
        ?array $existingApp,
        int $applicationCount = 0
    ): array {
        $reqSkills = self::decodeJsonArray($oppRow['required_skills_json'] ?? null);
        $prefSkills = self::decodeJsonArray($oppRow['preferred_skills_json'] ?? null);
        $elig = self::decodeJsonArray($oppRow['eligibility_json'] ?? null);
        $reqDocs = self::decodeJsonArray($oppRow['required_documents_json'] ?? null);
        $audience = self::decodeJsonArray($oppRow['audience_json'] ?? null);

        $subjects = self::decodeJsonArray($profile['subjects_technologies_json'] ?? '[]');
        $research = self::decodeJsonArray($profile['research_interests_json'] ?? '[]');
        $expertiseText = strtolower((string)($profile['expertise'] ?? ''));

        $matchedExpertise = [];
        $missingExpertise = [];
        foreach ($reqSkills as $skill) {
            $needle = strtolower(trim((string)$skill));
            $found = false;
            foreach (array_merge($subjects, $research) as $item) {
                if (strcasecmp(trim((string)$item), trim((string)$skill)) === 0) {
                    $found = true;
                    break;
                }
            }
            if (!$found && $needle !== '' && $expertiseText !== '' && str_contains($expertiseText, $needle)) {
                $found = true;
            }
            if ($found) {
                $matchedExpertise[] = $skill;
            } else {
                $missingExpertise[] = $skill;
            }
        }

        $checks = [];
        $hasUnmet = false;
        $hasAwaiting = false;

        if (($user['verificationStatus'] ?? '') !== 'Verified') {
            $hasUnmet = true;
            $checks[] = [
                'criterion' => 'Institutional verification',
                'status' => 'unmet',
                'detail' => 'Your faculty account must be verified by your institution.',
            ];
        } else {
            $checks[] = [
                'criterion' => 'Institutional verification',
                'status' => 'met',
                'detail' => 'Verified faculty member at ' . ($user['institutionName'] ?? '') . '.',
            ];
        }

        $allowedDepts = self::decodeJsonArray($elig['allowedDepartments'] ?? []);
        if ($allowedDepts !== []) {
            $ok = false;
            foreach ($allowedDepts as $d) {
                if (strcasecmp(trim((string)$d), trim((string)($user['department'] ?? ''))) === 0) {
                    $ok = true;
                    break;
                }
            }
            if ($ok) {
                $checks[] = ['criterion' => 'Department', 'status' => 'met', 'detail' => ($user['department'] ?? '') . ' is eligible.'];
            } else {
                $hasUnmet = true;
                $checks[] = ['criterion' => 'Department', 'status' => 'unmet', 'detail' => 'Restricted to: ' . implode(', ', $allowedDepts) . '.'];
            }
        }

        $allowedDesigs = self::decodeJsonArray($elig['allowedDesignations'] ?? []);
        if ($allowedDesigs !== []) {
            $ok = false;
            foreach ($allowedDesigs as $des) {
                if (strcasecmp(trim((string)$des), trim((string)($user['designation'] ?? ''))) === 0) {
                    $ok = true;
                    break;
                }
            }
            if ($ok) {
                $checks[] = ['criterion' => 'Designation', 'status' => 'met', 'detail' => ($user['designation'] ?? '') . ' meets designation criteria.'];
            } else {
                $hasUnmet = true;
                $checks[] = ['criterion' => 'Designation', 'status' => 'unmet', 'detail' => 'Restricted to: ' . implode(', ', $allowedDesigs) . '.'];
            }
        }

        if (!empty($elig['requireExpertise']) && trim((string)($profile['expertise'] ?? '')) === '' && $subjects === []) {
            $hasAwaiting = true;
            $checks[] = [
                'criterion' => 'Areas of expertise',
                'status' => 'awaiting',
                'detail' => 'Add your areas of expertise or subjects/technologies in My Profile before applying.',
            ];
        }

        $capacity = isset($oppRow['capacity']) && $oppRow['capacity'] !== null ? (int)$oppRow['capacity'] : null;
        $isFull = $capacity !== null && $applicationCount >= $capacity;
        if ($isFull) {
            $hasUnmet = true;
            $checks[] = [
                'criterion' => 'Capacity',
                'status' => 'unmet',
                'detail' => 'Opportunity capacity has been reached.',
            ];
        }

        $deadlinePassed = self::isDeadlinePassed($oppRow['deadline'] ?? null);
        $eligibilityStatus = $hasUnmet ? 'Not eligible' : ($hasAwaiting ? 'Awaiting information' : 'Eligible');

        $isPaid = !empty($elig['isPaid']) && isset($elig['price']) && (float)$elig['price'] > 0;
        $currency = strtoupper((string)($elig['currency'] ?? 'INR'));
        $price = $isPaid ? (float)$elig['price'] : 0.0;
        $priceDisplay = $isPaid ? ($currency . ' ' . number_format($price, 2)) : null;

        return [
            'id' => $oppRow['id'],
            'companyId' => $oppRow['company_id'],
            'companyName' => $oppRow['company_name'],
            'institutionId' => $oppRow['institution_id'],
            'title' => $oppRow['title'],
            'type' => $oppRow['type'],
            'description' => $oppRow['description'],
            'audience' => $audience,
            'requiredSkills' => $reqSkills,
            'preferredSkills' => $prefSkills,
            'eligibility' => $elig,
            'requiredDocuments' => $reqDocs,
            'deliveryMode' => $oppRow['delivery_mode'],
            'location' => $oppRow['location'],
            'duration' => $oppRow['duration'],
            'stipendOrSalary' => $oppRow['stipend_or_salary'],
            'startDate' => $oppRow['start_date'],
            'deadline' => $oppRow['deadline'],
            'capacity' => $capacity,
            'applicationCount' => $applicationCount,
            'isFull' => $isFull,
            'isPaid' => $isPaid,
            'price' => $price,
            'currency' => $currency,
            'priceDisplay' => $priceDisplay,
            'institutionApprovalStatus' => $oppRow['institution_approval_status'],
            'status' => $oppRow['status'],
            'isActive' => (int)$oppRow['is_active'] === 1,
            'approvedAt' => $oppRow['approved_at'],
            'createdAt' => $oppRow['created_at'],
            'expertiseMatch' => [
                'matched' => $matchedExpertise,
                'missing' => $missingExpertise,
                'summary' => count($reqSkills) > 0
                    ? count($matchedExpertise) . ' of ' . count($reqSkills) . ' listed expertise area(s) matched in your profile.'
                    : 'No specific expertise tags required.',
            ],
            'eligibilityAssessment' => [
                'status' => $eligibilityStatus,
                'checks' => $checks,
                'notes' => $elig['notes'] ?? '',
            ],
            'deadlinePassed' => $deadlinePassed,
            'application' => $existingApp,
            'canApply' =>
                ($user['verificationStatus'] ?? '') === 'Verified' &&
                $existingApp === null &&
                !$deadlinePassed &&
                !$isFull &&
                ($oppRow['status'] ?? 'Active') === 'Active' &&
                $eligibilityStatus === 'Eligible',
        ];
    }
}
