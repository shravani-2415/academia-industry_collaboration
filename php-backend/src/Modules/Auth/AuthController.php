<?php

declare(strict_types=1);

namespace Portal\Modules\Auth;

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

final class AuthController
{
    public static function health(): never
    {
        $dbOk = false;
        $dbError = null;
        try {
            $pdo = Database::connection();
            $pdo->query('SELECT 1')->fetchColumn();
            $dbOk = true;
        } catch (\Throwable $e) {
            $dbError = $e->getMessage();
        }

        Response::json($dbOk ? 200 : 503, [
            'ok' => $dbOk,
            'service' => 'academia-industry-portal-php',
            'phpVersion' => PHP_VERSION,
            'mysqlConnected' => $dbOk,
            'databaseError' => $dbOk ? null : $dbError,
        ]);
    }

    public static function catalog(): never
    {
        Response::json(200, Catalog::toArray());
    }

    public static function approvedInstitutes(): never
    {
        $pdo = Database::connection();
        $rows = $pdo->query(
            "SELECT id, name, roll_number_rule_json
             FROM institutes
             WHERE is_active = 1 AND verification_status = 'Verified'
             ORDER BY name ASC"
        )->fetchAll();

        $institutes = array_map(static function (array $r): array {
            return [
                'id' => $r['id'],
                'name' => $r['name'],
                'rollNumberRule' => $r['roll_number_rule_json'] ? json_decode((string)$r['roll_number_rule_json'], true) : null,
            ];
        }, $rows ?: []);

        Response::json(200, ['institutes' => $institutes]);
    }

    public static function register(Request $request): never
    {
        $body = $request->json();
        $errors = [];

        if (array_key_exists('verificationStatus', $body)) {
            $errors['_form'] = 'Verification status is controlled by the platform and cannot be self-selected.';
        }

        $role = strtolower(Validator::normalizeText($body['role'] ?? ''));
        if (!in_array($role, Catalog::PUBLIC_ROLES, true)) {
            Response::error(400, 'Select a valid registration role.', ['role' => 'Select a valid registration role.']);
        }

        $pw = is_string($body['password'] ?? null) ? $body['password'] : '';
        $pwConfirm = is_string($body['passwordConfirm'] ?? null) ? $body['passwordConfirm'] : '';
        if ($pw === '') {
            $errors['password'] = 'Password is required.';
        } elseif (strlen($pw) < 8 || strlen($pw) > 128) {
            $errors['password'] = 'Password must be between 8 and 128 characters.';
        }
        if ($pwConfirm === '') {
            $errors['passwordConfirm'] = 'Please confirm your password.';
        } elseif ($pwConfirm !== $pw) {
            $errors['passwordConfirm'] = 'Passwords do not match.';
        }

        $pdo = Database::connection();
        $sanitized = ['role' => $role, 'password' => $pw];
        $selectedInst = null;

        if ($role === 'student' || $role === 'faculty') {
            $instId = Validator::normalizeText($body['institutionId'] ?? '');
            if ($instId === '') {
                $errors['institutionId'] = 'Select an approved institution from the list.';
            } else {
                $stmt = $pdo->prepare(
                    "SELECT id, name, roll_number_rule_json
                     FROM institutes
                     WHERE id = ? AND is_active = 1 AND verification_status = 'Verified'
                     LIMIT 1"
                );
                $stmt->execute([$instId]);
                $selectedInst = $stmt->fetch() ?: null;
                if (!$selectedInst) {
                    $errors['institutionId'] = 'Select a registered, active, Platform Admin-approved institution from the list.';
                } else {
                    $sanitized['institutionId'] = $selectedInst['id'];
                    $sanitized['institutionName'] = $selectedInst['name'];
                }
            }

            $nameCheck = Validator::validatePersonName($body['fullName'] ?? '', 'Full name');
            if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];
            else $sanitized['fullName'] = $nameCheck['value'];

            $emailLabel = $role === 'faculty' ? 'Institutional email' : 'Email address';
            $emailCheck = Validator::validateEmail($body['email'] ?? '', $emailLabel);
            if (!$emailCheck['valid']) $errors['email'] = $emailCheck['error'];
            else $sanitized['email'] = $emailCheck['value'];

            $deptCheck = Validator::validateRoleTitle($body['department'] ?? '', 'Department', 100);
            if (!$deptCheck['valid']) $errors['department'] = $deptCheck['error'];
            else $sanitized['department'] = $deptCheck['value'];

            if ($role === 'student') {
                $phoneCheck = Validator::validatePhone($body['phone'] ?? '', 'Phone number');
                if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];
                else $sanitized['phone'] = $phoneCheck['value'];

                $progCheck = Validator::validateRoleTitle($body['program'] ?? '', 'Course or program', 100);
                if (!$progCheck['valid']) $errors['program'] = $progCheck['error'];
                else $sanitized['program'] = $progCheck['value'];

                $yearCheck = Validator::validateStudyYear($body['studyYear'] ?? '');
                if (!$yearCheck['valid']) $errors['studyYear'] = $yearCheck['error'];
                else $sanitized['studyYear'] = $yearCheck['value'];

                $rule = $selectedInst && $selectedInst['roll_number_rule_json']
                    ? json_decode((string)$selectedInst['roll_number_rule_json'], true)
                    : null;
                $rollCheck = Validator::validateEnrollmentNumber($body['enrollmentNumber'] ?? '', $rule);
                if (!$rollCheck['valid']) $errors['enrollmentNumber'] = $rollCheck['error'];
                else $sanitized['enrollmentNumber'] = $rollCheck['value'];
            } else {
                $desigCheck = Validator::validateRoleTitle($body['designation'] ?? '', 'Designation', 80);
                if (!$desigCheck['valid']) $errors['designation'] = $desigCheck['error'];
                else $sanitized['designation'] = $desigCheck['value'];

                $phoneCheck = Validator::validatePhone($body['phone'] ?? '', 'Contact phone', false);
                if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];
                else $sanitized['phone'] = $phoneCheck['value'];
            }
        } elseif ($role === 'company') {
            $compCheck = Validator::validateOrgName($body['companyName'] ?? '', 'Company name');
            if (!$compCheck['valid']) $errors['companyName'] = $compCheck['error'];
            else $sanitized['companyName'] = $compCheck['value'];

            $emailCheck = Validator::validateEmail($body['email'] ?? '', 'Official company contact email');
            if (!$emailCheck['valid']) $errors['email'] = $emailCheck['error'];
            else $sanitized['email'] = $emailCheck['value'];

            $bizCheck = Validator::validateText($body['businessDetails'] ?? '', 'Business details', 20, 1000, true, true);
            if (!$bizCheck['valid']) $errors['businessDetails'] = $bizCheck['error'];
            else $sanitized['businessDetails'] = $bizCheck['value'];

            $recNameCheck = Validator::validatePersonName($body['recruiterName'] ?? '', 'Recruiter name');
            if (!$recNameCheck['valid']) $errors['recruiterName'] = $recNameCheck['error'];
            else $sanitized['recruiterName'] = $recNameCheck['value'];

            $recRoleCheck = Validator::validateRoleTitle($body['recruiterRole'] ?? '', 'Recruiter role or title', 80);
            if (!$recRoleCheck['valid']) $errors['recruiterRole'] = $recRoleCheck['error'];
            else $sanitized['recruiterRole'] = $recRoleCheck['value'];

            $recPhoneCheck = Validator::validatePhone($body['recruiterPhone'] ?? '', 'Recruiter contact phone');
            if (!$recPhoneCheck['valid']) $errors['recruiterPhone'] = $recPhoneCheck['error'];
            else $sanitized['recruiterPhone'] = $recPhoneCheck['value'];

            $webCheck = Validator::validateSafeUrl($body['website'] ?? '', 'Company website', false);
            if (!$webCheck['valid']) $errors['website'] = $webCheck['error'];
            else $sanitized['website'] = $webCheck['value'];

            $indCheck = Validator::validateText($body['industry'] ?? '', 'Industry', 2, 120, false, true);
            if (!$indCheck['valid']) $errors['industry'] = $indCheck['error'];
            else $sanitized['industry'] = $indCheck['value'];

            $locCheck = Validator::validateText($body['location'] ?? '', 'Location', 2, 160, false, true);
            if (!$locCheck['valid']) $errors['location'] = $locCheck['error'];
            else $sanitized['location'] = $locCheck['value'];
        } elseif ($role === 'institution') {
            $instNameCheck = Validator::validateOrgName($body['institutionName'] ?? '', 'Institution name');
            if (!$instNameCheck['valid']) $errors['institutionName'] = $instNameCheck['error'];
            else $sanitized['institutionName'] = $instNameCheck['value'];

            $emailCheck = Validator::validateEmail($body['email'] ?? '', 'Institutional email');
            if (!$emailCheck['valid']) $errors['email'] = $emailCheck['error'];
            else $sanitized['email'] = $emailCheck['value'];

            // Optional office, staff name, designation, and phone (never asks for employee ID)
            $officeCheck = Validator::validateText($body['officeDetails'] ?? '', 'Office or department', 2, 180, false, true);
            if (!$officeCheck['valid']) $errors['officeDetails'] = $officeCheck['error'];
            else $sanitized['officeDetails'] = $officeCheck['value'];

            if (Validator::normalizeText($body['fullName'] ?? '') !== '') {
                $staffNameCheck = Validator::validatePersonName($body['fullName'], "Staff member's name");
                if (!$staffNameCheck['valid']) $errors['fullName'] = $staffNameCheck['error'];
                else $sanitized['fullName'] = $staffNameCheck['value'];
            }

            $staffDesigCheck = Validator::validateRoleTitle($body['staffDesignation'] ?? '', 'Staff designation', 100, false);
            if (!$staffDesigCheck['valid']) $errors['staffDesignation'] = $staffDesigCheck['error'];
            else $sanitized['staffDesignation'] = $staffDesigCheck['value'];

            $phoneCheck = Validator::validatePhone($body['phone'] ?? '', 'Contact phone', false);
            if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];
            else $sanitized['phone'] = $phoneCheck['value'];
        }

        if ($errors !== []) {
            Response::error(400, $errors['_form'] ?? 'Please correct the highlighted registration fields.', $errors);
        }

        // Uniqueness checks
        $dupEmail = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1');
        $dupEmail->execute([$sanitized['email']]);
        if ($dupEmail->fetch()) {
            Response::error(409, 'An account with this email address already exists.', [
                'email' => 'An account with this email address already exists.',
            ]);
        }

        if ($role === 'student') {
            $dupRoll = $pdo->prepare(
                'SELECT user_id FROM student_profiles WHERE institution_id = ? AND UPPER(enrollment_number) = ? LIMIT 1'
            );
            $dupRoll->execute([$sanitized['institutionId'], $sanitized['enrollmentNumber']]);
            if ($dupRoll->fetch()) {
                Response::error(409, 'This roll or enrollment number is already registered for the selected institution.', [
                    'enrollmentNumber' => 'This roll or enrollment number is already registered for the selected institution.',
                ]);
            }
        }

        if ($role === 'institution') {
            $dupInst = $pdo->prepare('SELECT id FROM institutes WHERE LOWER(name) = ? LIMIT 1');
            $dupInst->execute([strtolower($sanitized['institutionName'])]);
            if ($dupInst->fetch()) {
                Response::error(409, 'An institution with this name is already registered.', [
                    'institutionName' => 'An institution with this name is already registered.',
                ]);
            }
        }

        $userId = Validator::generateId('usr');
        $hash = Auth::hashPassword($sanitized['password']);

        Database::transaction(static function (PDO $db) use ($userId, $role, $sanitized, $hash, $request): void {
            $fullName = $sanitized['fullName'] ?? ($sanitized['recruiterName'] ?? $sanitized['institutionName']);
            $phone = $sanitized['phone'] ?? ($sanitized['recruiterPhone'] ?? null);

            $uStmt = $db->prepare(
                "INSERT INTO users (id, role, email, password_hash, full_name, phone, verification_status, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, 'Pending verification', 1)"
            );
            $uStmt->execute([$userId, $role, $sanitized['email'], $hash, $fullName, $phone]);

            if ($role === 'student') {
                $spStmt = $db->prepare(
                    "INSERT INTO student_profiles
                     (user_id, institution_id, department, program, study_year, enrollment_number,
                      interests_json, preferred_roles_json, preferred_locations_json, preferred_modes_json,
                      education_json, experience_projects_json, achievements_json, portfolio_visibility, portfolio_settings_json)
                     VALUES (?, ?, ?, ?, ?, ?, '[]', '[]', '[]', '[]', '[]', '[]', '[]', 'institution', ?)"
                );
                $spStmt->execute([
                    $userId,
                    $sanitized['institutionId'],
                    $sanitized['department'],
                    $sanitized['program'],
                    $sanitized['studyYear'],
                    $sanitized['enrollmentNumber'],
                    json_encode([
                        'showContact' => false,
                        'showEducation' => true,
                        'showProjects' => true,
                        'showInternships' => true,
                        'showTrainings' => true,
                        'showAchievements' => true,
                    ]),
                ]);
            } elseif ($role === 'faculty') {
                $fpStmt = $db->prepare(
                    "INSERT INTO faculty_profiles (user_id, institution_id, department, designation, research_interests_json)
                     VALUES (?, ?, ?, ?, '[]')"
                );
                $fpStmt->execute([
                    $userId,
                    $sanitized['institutionId'],
                    $sanitized['department'],
                    $sanitized['designation'],
                ]);
            } elseif ($role === 'company') {
                $companyId = Validator::generateId('cmp');
                $cStmt = $db->prepare(
                    "INSERT INTO companies (id, name, official_email, business_details, industry, location, website, verification_status, is_active, created_by_user_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending verification', 1, ?)"
                );
                $cStmt->execute([
                    $companyId,
                    $sanitized['companyName'],
                    $sanitized['email'],
                    $sanitized['businessDetails'],
                    $sanitized['industry'] ?: null,
                    $sanitized['location'] ?: null,
                    $sanitized['website'] ?: null,
                    $userId,
                ]);
                $crStmt = $db->prepare(
                    'INSERT INTO company_recruiters (user_id, company_id, recruiter_name, recruiter_role, recruiter_phone)
                     VALUES (?, ?, ?, ?, ?)'
                );
                $crStmt->execute([
                    $userId,
                    $companyId,
                    $sanitized['recruiterName'],
                    $sanitized['recruiterRole'],
                    $sanitized['recruiterPhone'],
                ]);
            } elseif ($role === 'institution') {
                $instId = Validator::generateId('inst');
                $iStmt = $db->prepare(
                    "INSERT INTO institutes (id, name, official_email, office_contact, verification_status, is_active, created_by_user_id)
                     VALUES (?, ?, ?, ?, 'Pending verification', 1, ?)"
                );
                $iStmt->execute([
                    $instId,
                    $sanitized['institutionName'],
                    $sanitized['email'],
                    $sanitized['officeDetails'] ?: null,
                    $userId,
                ]);
                $isStmt = $db->prepare(
                    'INSERT INTO institution_staff (user_id, institution_id, office_details, staff_designation)
                     VALUES (?, ?, ?, ?)'
                );
                $isStmt->execute([
                    $userId,
                    $instId,
                    $sanitized['officeDetails'] ?: null,
                    $sanitized['staffDesignation'] ?: null,
                ]);
            }

            AuditLogger::log($db, $userId, $role, 'auth.register', 'user', $userId, 'Self-registration submitted', null, $request->ip);
        });

        $uRow = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $uRow->execute([$userId]);
        $hydrated = Auth::hydrateRoleUser($pdo, $uRow->fetch());

        Response::json(201, [
            'message' => 'Registration submitted. Your account is pending verification by the authorized reviewer.',
            'user' => $hydrated,
        ]);
    }

    public static function login(Request $request): never
    {
        $body = $request->json();
        $emailCheck = Validator::validateEmail($body['email'] ?? '', 'Email address');
        $password = is_string($body['password'] ?? null) ? $body['password'] : '';

        if (!$emailCheck['valid'] || $password === '') {
            $errs = [];
            if (!$emailCheck['valid']) $errs['email'] = $emailCheck['error'];
            if ($password === '') $errs['password'] = 'Password is required.';
            Response::error(400, 'Enter a valid email address and password.', $errs);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1');
        $stmt->execute([$emailCheck['value']]);
        $row = $stmt->fetch();

        if (!$row || !Auth::verifyPassword($password, (string)$row['password_hash'])) {
            $targetRole = $row['role'] ?? 'unknown';
            AuditLogger::log(
                $pdo,
                $row['id'] ?? null,
                $targetRole,
                'auth.login_failed',
                'user',
                $row['id'] ?? null,
                'Invalid credentials supplied at login',
                ['targetRole' => $targetRole, 'email' => $emailCheck['value']],
                $request->ip
            );
            if ($row && ($row['role'] ?? '') === 'admin') {
                $admIds = $pdo->query("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")->fetchAll(PDO::FETCH_COLUMN) ?: [];
                NotificationService::notifyUsers(
                    $pdo,
                    $admIds,
                    'security_alert',
                    'Failed Platform Admin sign-in attempt',
                    'An invalid password was submitted for administrator account ' . $row['email'] . '.',
                    'admin',
                    'audit-log',
                    $row['id']
                );
            }
            Response::error(401, 'Invalid email address or password.');
        }

        if ((int)$row['is_active'] !== 1) {
            AuditLogger::log(
                $pdo,
                $row['id'],
                $row['role'],
                'auth.login_blocked',
                'user',
                $row['id'],
                $row['restricted_reason'] ?? 'Account restricted or deactivated',
                null,
                $request->ip
            );
            Response::error(403, 'Your account has been restricted or deactivated. ' . ($row['restricted_reason'] ?? 'Contact Platform Admin.'));
        }

        $session = Auth::createSession($row['id']);
        $user = Auth::hydrateRoleUser($pdo, $row);
        AuditLogger::log($pdo, $user['id'], $user['role'], 'auth.login', 'user', $user['id'], null, null, $request->ip);

        Response::json(200, [
            'user' => $user,
            'csrfToken' => $session['csrfToken'],
        ]);
    }

    public static function logout(Request $request): never
    {
        Auth::destroySession($request);
        Response::json(200, ['ok' => true]);
    }

    public static function me(Request $request): never
    {
        $ctx = Auth::requireAuth($request, false);
        $user = $ctx['user'];
        $pdo = Database::connection();

        $hStmt = $pdo->prepare(
            'SELECT id, target_type AS targetType, target_id AS targetId, target_name AS targetName,
                    outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole,
                    decided_at AS decidedAt
             FROM verification_history
             WHERE target_user_id = ?
             ORDER BY decided_at DESC
             LIMIT 10'
        );
        $hStmt->execute([$user['id']]);
        $history = $hStmt->fetchAll() ?: [];

        Response::json(200, [
            'user' => $user,
            'csrfToken' => $ctx['csrfToken'],
            'verificationHistory' => $history,
        ]);
    }
}
