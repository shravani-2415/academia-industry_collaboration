<?php

declare(strict_types=1);

function auth_health(): never
{
    try {
        db()->query('SELECT 1');
        send_json(200, ['ok' => true, 'database' => 'connected', 'backend' => 'php']);
    } catch (Throwable $e) {
        send_error(503, 'Database unavailable.');
    }
}

function auth_catalog(): never
{
    send_json(200, portal_catalog());
}

function auth_approved_institutes(): never
{
    $stmt = db()->query("
        SELECT id, name, roll_number_rule_json
        FROM institutions
        WHERE is_active = 1 AND verification_status = 'Verified'
        ORDER BY name ASC
    ");
    $list = [];
    foreach ($stmt->fetchAll() as $row) {
        $list[] = [
            'id' => $row['id'],
            'name' => $row['name'],
            'rollNumberRule' => json_arr($row['roll_number_rule_json'] ?? null) ?: null,
        ];
    }
    send_json(200, ['institutes' => $list]);
}

function auth_register(): never
{
    $body = request_json();

    // Prevent users from choosing verificationStatus, accountStatus, or permissions
    foreach (['verificationStatus', 'verification_status', 'accountStatus', 'account_status', 'isActive', 'permissions'] as $forbidden) {
        if (array_key_exists($forbidden, $body)) {
            throw new ApiException(400, 'Verification status and account state are controlled by the platform.');
        }
    }

    $role = strtolower(normalize_text($body['role'] ?? ''));
    if ($role === 'admin') {
        throw new ApiException(403, 'Public Admin registration is disabled. Admin accounts must be provisioned by CLI.');
    }
    if (!in_array($role, ['student', 'faculty', 'company', 'institution'], true)) {
        throw new ApiException(400, 'Select a valid registration role.', ['role' => 'Select a valid role.']);
    }

    $errors = [];
    $password = (string)($body['password'] ?? '');
    $passwordConfirm = (string)($body['passwordConfirm'] ?? '');
    $pwErr = validate_password_strength($password);
    if ($pwErr !== null) {
        $errors['password'] = $pwErr;
    }
    if ($passwordConfirm === '' || $password !== $passwordConfirm) {
        $errors['passwordConfirm'] = 'Password confirmation must match your password.';
    }

    $pdo = db();
    $clean = ['role' => $role];

    if ($role === 'student' || $role === 'faculty') {
        $nameCheck = validate_person_name($body['fullName'] ?? '', 'Full name');
        if (!$nameCheck['valid']) $errors['fullName'] = $nameCheck['error'];
        else $clean['fullName'] = $nameCheck['value'];

        $emailCheck = validate_email_field($body['email'] ?? '', $role === 'faculty' ? 'Institutional email' : 'Email address');
        if (!$emailCheck['valid']) $errors['email'] = $emailCheck['error'];
        else $clean['email'] = $emailCheck['value'];

        $phoneCheck = validate_phone_field($body['phone'] ?? '', 'Phone number', $role === 'student');
        if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];
        else $clean['phone'] = $phoneCheck['value'];

        // Approved institute validation against live MySQL table
        $instId = normalize_text($body['institutionId'] ?? '');
        if ($instId === '') {
            $errors['institutionId'] = 'Select an active, Platform Admin-approved institution.';
        } else {
            $instStmt = $pdo->prepare("SELECT id, name FROM institutions WHERE id = ? AND is_active = 1 AND verification_status = 'Verified' LIMIT 1");
            $instStmt->execute([$instId]);
            $instRow = $instStmt->fetch();
            if (!$instRow) {
                $errors['institutionId'] = 'Selected institution is not active or not approved by Platform Admin.';
            } else {
                $clean['institutionId'] = $instRow['id'];
                $clean['institutionName'] = $instRow['name'];
            }
        }

        $deptCheck = validate_text_len($body['department'] ?? '', 'Department', 2, 120, true, true);
        if (!$deptCheck['valid']) $errors['department'] = $deptCheck['error'];
        else $clean['department'] = $deptCheck['value'];

        if ($role === 'student') {
            $progCheck = validate_text_len($body['program'] ?? '', 'Course or program', 2, 120, true, true);
            if (!$progCheck['valid']) $errors['program'] = $progCheck['error'];
            else $clean['program'] = $progCheck['value'];

            $yearCheck = validate_text_len($body['studyYear'] ?? '', 'Study year', 1, 60, true, false);
            if (!$yearCheck['valid']) $errors['studyYear'] = $yearCheck['error'];
            else $clean['studyYear'] = $yearCheck['value'];

            $rollCheck = validate_roll_number($body['enrollmentNumber'] ?? '');
            if (!$rollCheck['valid']) $errors['enrollmentNumber'] = $rollCheck['error'];
            else $clean['enrollmentNumber'] = $rollCheck['value'];
        } else {
            // Faculty: institution, department, designation — no Faculty ID required
            $desigCheck = validate_text_len($body['designation'] ?? '', 'Designation', 2, 100, true, true);
            if (!$desigCheck['valid']) $errors['designation'] = $desigCheck['error'];
            else $clean['designation'] = $desigCheck['value'];
        }
    } elseif ($role === 'company') {
        $cmpCheck = validate_org_name($body['companyName'] ?? '', 'Company name');
        if (!$cmpCheck['valid']) $errors['companyName'] = $cmpCheck['error'];
        else $clean['companyName'] = $cmpCheck['value'];

        $emailCheck = validate_email_field($body['email'] ?? '', 'Official company email');
        if (!$emailCheck['valid']) $errors['email'] = $emailCheck['error'];
        else $clean['email'] = $emailCheck['value'];

        $indCheck = validate_text_len($body['industry'] ?? '', 'Industry', 2, 120, false, true);
        if (!$indCheck['valid']) $errors['industry'] = $indCheck['error'];
        else $clean['industry'] = $indCheck['value'];

        $locCheck = validate_text_len($body['location'] ?? '', 'Location', 2, 160, false, true);
        if (!$locCheck['valid']) $errors['location'] = $locCheck['error'];
        else $clean['location'] = $locCheck['value'];

        $webCheck = validate_safe_url($body['website'] ?? '', 'Company website', false);
        if (!$webCheck['valid']) $errors['website'] = $webCheck['error'];
        else $clean['website'] = $webCheck['value'];

        $bizCheck = validate_text_len($body['businessDetails'] ?? '', 'Business details', 10, 2000, true, true);
        if (!$bizCheck['valid']) $errors['businessDetails'] = $bizCheck['error'];
        else $clean['businessDetails'] = $bizCheck['value'];

        $recName = validate_person_name($body['recruiterName'] ?? '', 'Recruiter name');
        if (!$recName['valid']) $errors['recruiterName'] = $recName['error'];
        else $clean['recruiterName'] = $recName['value'];

        $recRole = validate_text_len($body['recruiterRole'] ?? '', 'Recruiter role or title', 2, 100, true, true);
        if (!$recRole['valid']) $errors['recruiterRole'] = $recRole['error'];
        else $clean['recruiterRole'] = $recRole['value'];

        $recPhone = validate_phone_field($body['recruiterPhone'] ?? '', 'Recruiter contact phone', true);
        if (!$recPhone['valid']) $errors['recruiterPhone'] = $recPhone['error'];
        else $clean['recruiterPhone'] = $recPhone['value'];
    } elseif ($role === 'institution') {
        // Institution registration must NOT require Department or Designation
        $instCheck = validate_org_name($body['institutionName'] ?? '', 'Institution name');
        if (!$instCheck['valid']) $errors['institutionName'] = $instCheck['error'];
        else $clean['institutionName'] = $instCheck['value'];

        $emailCheck = validate_email_field($body['email'] ?? '', 'Institutional email');
        if (!$emailCheck['valid']) $errors['email'] = $emailCheck['error'];
        else $clean['email'] = $emailCheck['value'];

        if (normalize_text($body['fullName'] ?? '') !== '') {
            $staffCheck = validate_person_name($body['fullName'] ?? '', "Staff member's name");
            if (!$staffCheck['valid']) $errors['fullName'] = $staffCheck['error'];
            else $clean['fullName'] = $staffCheck['value'];
        } else {
            $clean['fullName'] = '';
        }

        if (normalize_text($body['phone'] ?? '') !== '') {
            $phoneCheck = validate_phone_field($body['phone'] ?? '', 'Contact phone', false);
            if (!$phoneCheck['valid']) $errors['phone'] = $phoneCheck['error'];
            else $clean['phone'] = $phoneCheck['value'];
        } else {
            $clean['phone'] = '';
        }
    }

    if (!empty($errors)) {
        throw new ApiException(400, 'Please correct the highlighted registration fields.', $errors);
    }

    // Duplicate email check
    $dupEmail = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $dupEmail->execute([$clean['email']]);
    if ($dupEmail->fetch()) {
        throw new ApiException(409, 'An account with this email address already exists.', [
            'email' => 'An account with this email address already exists.',
        ]);
    }

    // Duplicate roll/enrollment number check within same institution
    if ($role === 'student') {
        $dupRoll = $pdo->prepare('SELECT user_id FROM student_profiles WHERE institution_id = ? AND enrollment_number = ? LIMIT 1');
        $dupRoll->execute([$clean['institutionId'], $clean['enrollmentNumber']]);
        if ($dupRoll->fetch()) {
            throw new ApiException(409, 'This roll or enrollment number is already registered for the selected institution.', [
                'enrollmentNumber' => 'This roll or enrollment number is already registered for the selected institution.',
            ]);
        }
    }

    // Duplicate institution name check
    if ($role === 'institution') {
        $dupInst = $pdo->prepare('SELECT id FROM institutions WHERE LOWER(name) = LOWER(?) LIMIT 1');
        $dupInst->execute([$clean['institutionName']]);
        if ($dupInst->fetch()) {
            throw new ApiException(409, 'An institution with this name is already registered.', [
                'institutionName' => 'An institution with this name is already registered.',
            ]);
        }
    }

    $userId = uuid_v4();
    $passwordHash = password_hash($password, PASSWORD_DEFAULT);
    $permsJson = json_encode_safe(default_permissions_for_role($role));

    db_transaction(function (PDO $pdo) use ($role, $clean, $userId, $passwordHash, $permsJson): void {
        if ($role === 'student') {
            $pdo->prepare("
                INSERT INTO users (id, role, email, password_hash, full_name, phone, institution_id, account_status, is_active, verification_status, permissions_json)
                VALUES (?, 'student', ?, ?, ?, ?, ?, 'Active', 1, 'Pending verification', ?)
            ")->execute([$userId, $clean['email'], $passwordHash, $clean['fullName'], $clean['phone'], $clean['institutionId'], $permsJson]);

            $pdo->prepare("
                INSERT INTO student_profiles (user_id, institution_id, department, program, study_year, enrollment_number)
                VALUES (?, ?, ?, ?, ?, ?)
            ")->execute([$userId, $clean['institutionId'], $clean['department'], $clean['program'], $clean['studyYear'], $clean['enrollmentNumber']]);
        } elseif ($role === 'faculty') {
            $pdo->prepare("
                INSERT INTO users (id, role, email, password_hash, full_name, phone, institution_id, account_status, is_active, verification_status, permissions_json)
                VALUES (?, 'faculty', ?, ?, ?, ?, ?, 'Active', 1, 'Pending verification', ?)
            ")->execute([$userId, $clean['email'], $passwordHash, $clean['fullName'], $clean['phone'] ?: null, $clean['institutionId'], $permsJson]);

            $pdo->prepare("
                INSERT INTO faculty_profiles (user_id, institution_id, department, designation)
                VALUES (?, ?, ?, ?)
            ")->execute([$userId, $clean['institutionId'], $clean['department'], $clean['designation']]);
        } elseif ($role === 'company') {
            $companyId = uuid_v4();
            $pdo->prepare("
                INSERT INTO companies (id, name, official_email, business_details, industry, location, website, verification_status, is_active, created_by_user_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'Pending verification', 1, ?)
            ")->execute([
                $companyId,
                $clean['companyName'],
                $clean['email'],
                $clean['businessDetails'],
                $clean['industry'] ?: null,
                $clean['location'] ?: null,
                $clean['website'] ?: null,
                $userId,
            ]);

            $pdo->prepare("
                INSERT INTO users (id, role, email, password_hash, full_name, phone, company_id, recruiter_role, account_status, is_active, verification_status, permissions_json)
                VALUES (?, 'company', ?, ?, ?, ?, ?, ?, 'Active', 1, 'Pending verification', ?)
            ")->execute([$userId, $clean['email'], $passwordHash, $clean['recruiterName'], $clean['recruiterPhone'], $companyId, $clean['recruiterRole'], $permsJson]);
        } elseif ($role === 'institution') {
            $instId = uuid_v4();
            $pdo->prepare("
                INSERT INTO institutions (id, name, official_email, verification_status, is_active, created_by_user_id)
                VALUES (?, ?, ?, 'Pending verification', 1, ?)
            ")->execute([$instId, $clean['institutionName'], $clean['email'], $userId]);

            $pdo->prepare("
                INSERT INTO users (id, role, email, password_hash, full_name, phone, institution_id, account_status, is_active, verification_status, permissions_json)
                VALUES (?, 'institution', ?, ?, ?, ?, ?, 'Active', 1, 'Pending verification', ?)
            ")->execute([$userId, $clean['email'], $passwordHash, $clean['fullName'] ?: $clean['institutionName'], $clean['phone'] ?: null, $instId, $permsJson]);

            $pdo->prepare("
                INSERT INTO institution_staff_profiles (user_id, institution_id)
                VALUES (?, ?)
            ")->execute([$userId, $instId]);
        }

        record_audit_log([
            'actorUserId' => $userId,
            'actorRole' => $role,
            'actorName' => ($clean['fullName'] ?? '') !== '' ? $clean['fullName'] : ($clean['recruiterName'] ?? $clean['email']),
            'action' => 'auth.registered',
            'targetType' => 'user',
            'targetId' => $userId,
            'targetLabel' => $clean['email'],
            'reason' => 'New account registered in Pending verification',
        ]);
    });

    $fullUser = load_full_user_by_id($userId);
    send_json(201, [
        'message' => 'Registration submitted. Your account is pending verification by the authorized reviewer.',
        'user' => sanitize_user($fullUser),
    ]);
}

function auth_login(): never
{
    $body = request_json();
    $emailCheck = validate_email_field($body['email'] ?? '', 'Email address');
    $password = is_string($body['password'] ?? null) ? $body['password'] : '';

    if (!$emailCheck['valid'] || $password === '') {
        $errs = [];
        if (!$emailCheck['valid']) $errs['email'] = $emailCheck['error'];
        if ($password === '') $errs['password'] = 'Password is required.';
        throw new ApiException(400, 'Enter a valid email address and password.', $errs);
    }

    $pdo = db();
    $stmt = $pdo->prepare('SELECT * FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$emailCheck['value']]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        record_audit_log([
            'actorUserId' => $user['id'] ?? null,
            'actorRole' => $user['role'] ?? 'unknown',
            'actorName' => $emailCheck['value'],
            'action' => 'auth.login_failed',
            'targetType' => 'user',
            'targetId' => $user['id'] ?? null,
            'targetLabel' => $emailCheck['value'],
            'reason' => 'Invalid credentials supplied at login',
            'result' => 'failed',
        ]);
        if ($user && $user['role'] === 'admin') {
            notify_role_users('admin', [
                'type' => 'security_alert',
                'title' => 'Failed Platform Admin sign-in attempt',
                'message' => "An invalid password was submitted for administrator account {$user['email']}.",
                'targetView' => 'audit-log',
                'targetId' => $user['id'],
            ]);
        }
        throw new ApiException(401, 'Invalid email address or password.');
    }

    if ((int)$user['is_active'] !== 1 || ($user['account_status'] ?? 'Active') !== 'Active') {
        record_audit_log([
            'actorUserId' => $user['id'],
            'actorRole' => $user['role'],
            'actorName' => $user['email'],
            'action' => 'auth.login_blocked',
            'targetType' => 'user',
            'targetId' => $user['id'],
            'targetLabel' => $user['email'],
            'reason' => $user['restricted_reason'] ?: 'Account restricted or deactivated',
            'result' => 'blocked',
        ]);
        throw new ApiException(403, 'Your account has been restricted or deactivated. ' . ($user['restricted_reason'] ?: 'Contact Platform Admin.'));
    }

    if ($user['role'] === 'admin') {
        record_audit_log([
            'actorUserId' => $user['id'],
            'actorRole' => 'admin',
            'actorName' => $user['full_name'] ?: $user['email'],
            'action' => 'auth.login_success',
            'targetType' => 'user',
            'targetId' => $user['id'],
            'targetLabel' => $user['email'],
            'reason' => 'Platform Admin authenticated',
            'result' => 'success',
        ]);
    }

    $session = create_user_session($user['id']);
    $fullUser = load_full_user_by_id($user['id']);
    send_json(200, [
        'user' => sanitize_user($fullUser),
        'csrfToken' => $session['csrfToken'],
    ]);
}

function auth_logout(): never
{
    clear_user_session();
    send_json(200, ['ok' => true]);
}

function auth_me(): never
{
    $ctx = require_auth(false);
    $u = $ctx['user'];

    $vhStmt = db()->prepare('
        SELECT id, target_type AS targetType, target_id AS targetId, target_name AS targetName,
               outcome, reason, decided_by_name AS decidedByName, decided_by_role AS decidedByRole,
               created_at AS decidedAt
        FROM verification_history
        WHERE target_user_id = ?
        ORDER BY created_at DESC
        LIMIT 10
    ');
    $vhStmt->execute([$u['id']]);
    $history = array_map(static function (array $h): array {
        $h['decidedAt'] = to_iso($h['decidedAt']);
        return $h;
    }, $vhStmt->fetchAll());

    send_json(200, [
        'user' => sanitize_user($u),
        'csrfToken' => $ctx['csrfToken'],
        'verificationHistory' => $history,
    ]);
}

// ============================================================================
// Account Settings (Change Email / Password)
// ============================================================================

function ensure_account_security_tables(PDO $pdo): void
{
    static $ensured = false;
    if ($ensured) {
        return;
    }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS account_action_tokens (
          id CHAR(36) PRIMARY KEY,
          user_id CHAR(36) NOT NULL,
          action_type ENUM('email_change', 'password_reset') NOT NULL DEFAULT 'email_change',
          token_hash CHAR(64) NOT NULL,
          target_email VARCHAR(254) NULL,
          status ENUM('Pending', 'Completed', 'Failed', 'Cancelled', 'Expired') NOT NULL DEFAULT 'Pending',
          status_detail VARCHAR(255) NULL,
          expires_at DATETIME NOT NULL,
          used_at DATETIME NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_account_action_token_hash (token_hash),
          KEY idx_account_action_user_type (user_id, action_type, created_at),
          KEY idx_account_action_expires (expires_at),
          CONSTRAINT fk_aat_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $ensured = true;
}

function account_settings_payload(PDO $pdo, array $u): array
{
    ensure_account_security_tables($pdo);

    $pdo->prepare("
        UPDATE account_action_tokens
        SET status = 'Expired', status_detail = 'Email verification link expired before confirmation.'
        WHERE user_id = ? AND action_type = 'email_change' AND status = 'Pending' AND used_at IS NULL AND expires_at <= UTC_TIMESTAMP()
    ")->execute([$u['id']]);

    $stmt = $pdo->prepare("
        SELECT id, target_email, status, status_detail, expires_at, used_at, created_at
        FROM account_action_tokens
        WHERE user_id = ? AND action_type = 'email_change' AND status != 'Cancelled'
        ORDER BY created_at DESC
        LIMIT 1
    ");
    $stmt->execute([$u['id']]);
    $latest = $stmt->fetch();

    $emailChangeStatus = 'None';
    $pendingEmail = null;
    $statusDetail = '';
    $expiresAt = null;

    if ($latest) {
        if ($latest['status'] === 'Pending') {
            $emailChangeStatus = 'Verification Pending';
            $pendingEmail = $latest['target_email'];
            $statusDetail = $latest['status_detail'] ?: 'Verification link sent to your requested email address.';
            $expiresAt = to_iso($latest['expires_at']);
        } elseif ($latest['status'] === 'Completed') {
            $emailChangeStatus = 'Email Updated';
            $statusDetail = $latest['status_detail'] ?: 'Your email address has been verified and updated.';
        } elseif (in_array($latest['status'], ['Failed', 'Expired'], true)) {
            $emailChangeStatus = 'Email Change Failed';
            $statusDetail = $latest['status_detail'] ?: 'Email verification could not be completed.';
        }
    }

    return [
        'email' => $u['email'],
        'role' => $u['role'],
        'verificationStatus' => $u['verification_status'],
        'accountStatus' => $u['account_status'] ?? 'Active',
        'emailChangeStatus' => $emailChangeStatus,
        'pendingEmail' => $pendingEmail,
        'emailChangeDetail' => $statusDetail,
        'emailChangeExpiresAt' => $expiresAt,
        'mailConfigured' => portal_mail_is_configured(),
        'passwordRules' => [
            'At least 8 characters long',
            'Contains both letters and at least one number',
            'Must differ from your current password',
        ],
    ];
}

function account_get_settings(): never
{
    $ctx = require_auth(false);
    $pdo = db();
    send_json(200, ['settings' => account_settings_payload($pdo, $ctx['user'])]);
}

function account_request_email_change(): never
{
    $ctx = require_auth(true);
    $u = $ctx['user'];
    $pdo = db();
    ensure_account_security_tables($pdo);

    $body = request_json();
    $currentPassword = is_string($body['currentPassword'] ?? null) ? $body['currentPassword'] : '';
    $emailCheck = validate_email_field($body['newEmail'] ?? '', 'New email address');

    $errors = [];
    if ($currentPassword === '') {
        $errors['currentPassword'] = 'Current password is required to change your email address.';
    }
    if (!$emailCheck['valid']) {
        $errors['newEmail'] = $emailCheck['error'];
    } elseif ($emailCheck['value'] === strtolower((string)$u['email'])) {
        $errors['newEmail'] = 'New email address must be different from your current email.';
    }

    if (!empty($errors)) {
        throw new ApiException(400, 'Please correct the highlighted fields.', $errors);
    }

    if (!password_verify($currentPassword, (string)$u['password_hash'])) {
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.email_change_auth_failed',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => 'Incorrect current password supplied during email change request',
            'result' => 'failed',
        ]);
        throw new ApiException(403, 'Current password is incorrect.', [
            'currentPassword' => 'Current password is incorrect.',
        ]);
    }

    $newEmail = $emailCheck['value'];
    $dupStmt = $pdo->prepare('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1');
    $dupStmt->execute([$newEmail, $u['id']]);
    $emailTaken = (bool)$dupStmt->fetch();

    // Cancel any existing pending email change tokens for this account
    $pdo->prepare("
        UPDATE account_action_tokens
        SET status = 'Cancelled', used_at = UTC_TIMESTAMP()
        WHERE user_id = ? AND action_type = 'email_change' AND status = 'Pending'
    ")->execute([$u['id']]);

    if (!portal_mail_is_configured()) {
        $failId = uuid_v4();
        $unusableHash = hash('sha256', uuid_v4() . bin2hex(random_bytes(16)));
        $failReason = 'Email delivery provider is not configured on this server. Configure MAIL_* settings in backend/.env.';
        $pdo->prepare("
            INSERT INTO account_action_tokens (id, user_id, action_type, token_hash, target_email, status, status_detail, expires_at, used_at)
            VALUES (?, ?, 'email_change', ?, NULL, 'Failed', ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
        ")->execute([$failId, $u['id'], $unusableHash, $failReason]);

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.email_change_failed',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => 'Email delivery provider unconfigured',
            'result' => 'failed',
        ]);

        send_json(503, [
            'error' => $failReason,
            'status' => 'Email Change Failed',
            'settings' => account_settings_payload($pdo, $u),
        ]);
    }

    // Privacy guard: never reveal whether an unrelated email belongs to another account
    if ($emailTaken) {
        $suppressedId = uuid_v4();
        $unusableHash = hash('sha256', uuid_v4() . bin2hex(random_bytes(16)));
        $pdo->prepare("
            INSERT INTO account_action_tokens (id, user_id, action_type, token_hash, target_email, status, status_detail, expires_at, used_at)
            VALUES (?, ?, 'email_change', ?, NULL, 'Cancelled', 'Suppressed without disclosure', UTC_TIMESTAMP(), UTC_TIMESTAMP())
        ")->execute([$suppressedId, $u['id'], $unusableHash]);

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.email_change_requested',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => 'Email change request processed (current email remains active until verified)',
            'result' => 'success',
        ]);

        send_json(200, [
            'status' => 'Verification Pending',
            'message' => 'If the new email address is eligible, a verification link has been sent. Your current email stays active until verification completes.',
            'settings' => account_settings_payload($pdo, $u),
        ]);
    }

    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $tokenId = uuid_v4();
    $expiresAt = gmdate('Y-m-d H:i:s', time() + 1800);
    $verifyUrl = portal_mail_public_base_url() . '/login.html?mode=verify-email&token=' . urlencode($rawToken);

    $mailResult = portal_send_email(
        $newEmail,
        'Verify your new Academia-Industry Portal email address',
        "Hello,\n\nA request was made to update your Academia-Industry Collaboration Portal login email to {$newEmail}.\n\n"
        . "Confirm this change within 30 minutes using the single-use verification link below:\n{$verifyUrl}\n\n"
        . "Your existing email remains active until verification is completed. If you did not request this change, you can ignore this message."
    );

    if (!$mailResult['sent']) {
        $unusableHash = hash('sha256', uuid_v4() . bin2hex(random_bytes(16)));
        $failDetail = $mailResult['error'] ?: 'Verification email could not be delivered.';
        $pdo->prepare("
            INSERT INTO account_action_tokens (id, user_id, action_type, token_hash, target_email, status, status_detail, expires_at, used_at)
            VALUES (?, ?, 'email_change', ?, NULL, 'Failed', ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
        ")->execute([$tokenId, $u['id'], $unusableHash, $failDetail]);

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.email_change_failed',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => 'Verification email delivery failed',
            'result' => 'failed',
        ]);

        send_json(503, [
            'error' => $failDetail,
            'status' => 'Email Change Failed',
            'settings' => account_settings_payload($pdo, $u),
        ]);
    }

    $pdo->prepare("
        INSERT INTO account_action_tokens (id, user_id, action_type, token_hash, target_email, status, status_detail, expires_at)
        VALUES (?, ?, 'email_change', ?, ?, 'Pending', 'Verification link sent. Your current email stays active until confirmed.', ?)
    ")->execute([$tokenId, $u['id'], $tokenHash, $newEmail, $expiresAt]);

    record_audit_log([
        'actorUserId' => $u['id'],
        'actorRole' => $u['role'],
        'actorName' => $u['full_name'] ?: $u['email'],
        'action' => 'auth.email_change_requested',
        'targetType' => 'user',
        'targetId' => $u['id'],
        'targetLabel' => $u['email'],
        'reason' => 'Email verification link dispatched for pending email update',
        'result' => 'success',
    ]);

    send_json(200, [
        'status' => 'Verification Pending',
        'message' => 'If the new email address is eligible, a verification link has been sent. Your current email stays active until verification completes.',
        'settings' => account_settings_payload($pdo, $u),
    ]);
}

function account_verify_email_change(): never
{
    $pdo = db();
    ensure_account_security_tables($pdo);

    // If caller sends a CSRF header alongside a session, require_auth(true) protects authenticated requests;
    // unauthenticated verification links from email are authorized by the single-use 256-bit secret token.
    $ctx = current_auth_context();
    if ($ctx && isset($_SERVER['HTTP_X_CSRF_TOKEN'])) {
        require_auth(true);
    }

    $body = request_json();
    $rawToken = trim((string)($body['token'] ?? ''));
    if (!preg_match('/^[a-f0-9]{64}$/i', $rawToken)) {
        throw new ApiException(400, 'This email verification link is invalid or incomplete.', [
            'status' => 'Email Change Failed',
        ]);
    }
    $tokenHash = hash('sha256', strtolower($rawToken));

    $updatedUserId = null;
    $newEmailOut = null;

    db_transaction(function (PDO $pdo) use ($tokenHash, &$updatedUserId, &$newEmailOut): void {
        $stmt = $pdo->prepare("
            SELECT t.*, u.email AS current_email, u.full_name, u.role, u.is_active, u.account_status
            FROM account_action_tokens t
            INNER JOIN users u ON u.id = t.user_id
            WHERE t.token_hash = ? AND t.action_type = 'email_change'
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([$tokenHash]);
        $row = $stmt->fetch();

        if (!$row || $row['used_at'] !== null || $row['status'] !== 'Pending') {
            throw new ApiException(400, 'This email verification link has already been used or cancelled.', [
                'status' => 'Email Change Failed',
            ]);
        }

        $expTs = strtotime((string)$row['expires_at'] . ' UTC');
        if ($expTs === false || $expTs <= time()) {
            $pdo->prepare("
                UPDATE account_action_tokens
                SET status = 'Expired', status_detail = 'Email verification link expired before confirmation.', used_at = UTC_TIMESTAMP()
                WHERE id = ?
            ")->execute([$row['id']]);
            throw new ApiException(400, 'This email verification link has expired. Request a new email change from Account Settings.', [
                'status' => 'Email Change Failed',
            ]);
        }

        if ((int)$row['is_active'] !== 1 || ($row['account_status'] ?? 'Active') !== 'Active') {
            throw new ApiException(403, 'Account is restricted or deactivated. Email change cannot be completed.');
        }

        $targetEmail = normalize_email((string)$row['target_email']);
        if ($targetEmail === '') {
            throw new ApiException(400, 'Email change target is missing or invalid.');
        }

        $dup = $pdo->prepare('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1 FOR UPDATE');
        $dup->execute([$targetEmail, $row['user_id']]);
        if ($dup->fetch()) {
            $pdo->prepare("
                UPDATE account_action_tokens
                SET status = 'Failed', status_detail = 'Email update could not be completed.', used_at = UTC_TIMESTAMP()
                WHERE id = ?
            ")->execute([$row['id']]);
            throw new ApiException(400, 'Email update could not be completed with this address. Please try a different email.');
        }

        $pdo->prepare('UPDATE users SET email = ? WHERE id = ?')->execute([$targetEmail, $row['user_id']]);
        $pdo->prepare("
            UPDATE account_action_tokens
            SET status = 'Completed', status_detail = 'Your email address has been verified and updated.', used_at = UTC_TIMESTAMP()
            WHERE id = ?
        ")->execute([$row['id']]);

        $targetModule = $row['role'] === 'institution' ? 'institute' : $row['role'];
        create_notification($row['user_id'], [
            'type' => 'security_alert',
            'title' => 'Email address updated',
            'message' => "Your account sign-in email was verified and updated to {$targetEmail}.",
            'targetModule' => $targetModule,
            'targetView' => 'account-settings',
            'targetId' => $row['user_id'],
        ]);

        record_audit_log([
            'actorUserId' => $row['user_id'],
            'actorRole' => $row['role'],
            'actorName' => $row['full_name'] ?: $targetEmail,
            'action' => 'auth.email_updated',
            'targetType' => 'user',
            'targetId' => $row['user_id'],
            'targetLabel' => $targetEmail,
            'reason' => 'User verified new email address',
            'result' => 'success',
        ]);

        $updatedUserId = $row['user_id'];
        $newEmailOut = $targetEmail;
    });

    $refreshed = $ctx && $updatedUserId === $ctx['user']['id']
        ? sanitize_user(load_full_user_by_id($updatedUserId))
        : null;

    send_json(200, [
        'ok' => true,
        'status' => 'Email Updated',
        'message' => 'Your email address has been verified and updated.',
        'email' => $newEmailOut,
        'user' => $refreshed,
    ]);
}

function account_cancel_email_change(): never
{
    $ctx = require_auth(true);
    $u = $ctx['user'];
    $pdo = db();
    ensure_account_security_tables($pdo);

    $pdo->prepare("
        UPDATE account_action_tokens
        SET status = 'Cancelled', used_at = UTC_TIMESTAMP()
        WHERE user_id = ? AND action_type = 'email_change' AND status IN ('Pending', 'Failed', 'Expired')
    ")->execute([$u['id']]);

    send_json(200, [
        'message' => 'Pending email change request cleared.',
        'settings' => account_settings_payload($pdo, $u),
    ]);
}

function account_change_password(): never
{
    $ctx = require_auth(true);
    $u = $ctx['user'];
    $pdo = db();
    $body = request_json();

    $currentPassword = is_string($body['currentPassword'] ?? null) ? $body['currentPassword'] : '';
    $newPassword = is_string($body['newPassword'] ?? null) ? $body['newPassword'] : '';
    $confirmPassword = is_string($body['confirmPassword'] ?? null) ? $body['confirmPassword'] : '';

    $errors = [];
    if ($currentPassword === '') {
        $errors['currentPassword'] = 'Current password is required.';
    }
    $pwErr = validate_password_strength($newPassword);
    if ($pwErr !== null) {
        $errors['newPassword'] = $pwErr;
    }
    if ($confirmPassword === '' || $newPassword !== $confirmPassword) {
        $errors['confirmPassword'] = 'New password confirmation must match.';
    }

    if (!empty($errors)) {
        throw new ApiException(400, 'Please fix the highlighted password fields.', $errors);
    }

    if (!password_verify($currentPassword, (string)$u['password_hash'])) {
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.password_change_failed',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => 'Incorrect current password supplied during password change',
            'result' => 'failed',
        ]);
        throw new ApiException(403, 'Current password is incorrect.', [
            'currentPassword' => 'Current password is incorrect.',
        ]);
    }

    if (password_verify($newPassword, (string)$u['password_hash'])) {
        throw new ApiException(400, 'New password must be different from your current password.', [
            'newPassword' => 'New password must be different from your current password.',
        ]);
    }

    $newHash = password_hash($newPassword, PASSWORD_DEFAULT);
    db_transaction(function (PDO $pdo) use ($u, $ctx, $newHash): void {
        $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([$newHash, $u['id']]);
        // Revoke other active sessions for this user while preserving the current session
        $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ? AND token != ?')->execute([$u['id'], $ctx['sessionToken']]);

        $targetModule = $u['role'] === 'institution' ? 'institute' : $u['role'];
        create_notification($u['id'], [
            'type' => 'security_alert',
            'title' => 'Account password updated',
            'message' => 'Your portal password was changed successfully. Any other active sessions were signed out.',
            'targetModule' => $targetModule,
            'targetView' => 'account-settings',
            'targetId' => $u['id'],
        ]);

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.password_changed',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => 'User changed account password after verifying current password',
            'result' => 'success',
        ]);
    });

    if (portal_mail_is_configured()) {
        portal_send_email(
            $u['email'],
            'Your Academia-Industry Portal password was changed',
            "Hello,\n\nYour account password on the Academia-Industry Collaboration Portal was updated.\n"
            . "If you did not perform this change, please contact Platform Admin immediately."
        );
    }

    send_json(200, [
        'ok' => true,
        'message' => 'Password updated successfully. Other active sessions were signed out.',
    ]);
}

// ============================================================================
// Password Recovery (Time-Limited Single-Use Token)
// ============================================================================

function auth_forgot_password(): never
{
    $pdo = db();
    ensure_account_security_tables($pdo);

    $body = request_json();
    $emailCheck = validate_email_field($body['email'] ?? '', 'Email address');
    if (!$emailCheck['valid']) {
        throw new ApiException(400, $emailCheck['error'], ['email' => $emailCheck['error']]);
    }

    // Do not reveal account existence and do not pretend an email was sent when delivery is disabled/unconfigured.
    if (!portal_mail_is_configured()) {
        send_error(
            503,
            'Password recovery email cannot be sent because outbound email delivery is not configured on this server. Configure MAIL_TRANSPORT, MAIL_FROM_ADDRESS, and SMTP settings in backend/.env.'
        );
    }

    $email = $emailCheck['value'];
    $neutralMessage = 'If an active account matches that email address, a single-use password reset link (valid for 30 minutes) has been sent.';

    $stmt = $pdo->prepare('SELECT id, role, email, full_name, is_active, account_status FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $u = $stmt->fetch();

    if ($u && (int)$u['is_active'] === 1 && ($u['account_status'] ?? 'Active') === 'Active') {
        $pdo->prepare("
            UPDATE account_action_tokens
            SET status = 'Cancelled', used_at = UTC_TIMESTAMP()
            WHERE user_id = ? AND action_type = 'password_reset' AND status = 'Pending'
        ")->execute([$u['id']]);

        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $tokenId = uuid_v4();
        $expiresAt = gmdate('Y-m-d H:i:s', time() + 1800);
        $resetUrl = portal_mail_public_base_url() . '/login.html?mode=reset-password&token=' . urlencode($rawToken);

        $pdo->prepare("
            INSERT INTO account_action_tokens (id, user_id, action_type, token_hash, target_email, status, status_detail, expires_at)
            VALUES (?, ?, 'password_reset', ?, NULL, 'Pending', 'Password reset link issued.', ?)
        ")->execute([$tokenId, $u['id'], $tokenHash, $expiresAt]);

        $mailResult = portal_send_email(
            $u['email'],
            'Reset your Academia-Industry Portal password',
            "Hello,\n\nWe received a request to reset the password for your Academia-Industry Collaboration Portal account.\n\n"
            . "Use this single-use reset link within 30 minutes:\n{$resetUrl}\n\n"
            . "If you did not request a password reset, you can safely ignore this message."
        );

        if (!$mailResult['sent']) {
            $pdo->prepare("
                UPDATE account_action_tokens
                SET status = 'Failed', status_detail = 'Password reset email delivery failed.', used_at = UTC_TIMESTAMP()
                WHERE id = ?
            ")->execute([$tokenId]);
            error_log('Password reset email dispatch failed for user id ' . $u['id']);
        }

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => $u['role'],
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'auth.password_reset_requested',
            'targetType' => 'user',
            'targetId' => $u['id'],
            'targetLabel' => $u['email'],
            'reason' => $mailResult['sent'] ? 'Single-use password reset link dispatched' : 'Password reset dispatch failed',
            'result' => $mailResult['sent'] ? 'success' : 'failed',
        ]);
    }

    send_json(200, [
        'ok' => true,
        'message' => $neutralMessage,
    ]);
}

function auth_validate_reset_token(): never
{
    $pdo = db();
    ensure_account_security_tables($pdo);

    $body = request_json();
    $rawToken = trim((string)($body['token'] ?? ''));
    if (!preg_match('/^[a-f0-9]{64}$/i', $rawToken)) {
        throw new ApiException(400, 'This password reset link is invalid or incomplete.');
    }
    $tokenHash = hash('sha256', strtolower($rawToken));

    $stmt = $pdo->prepare("
        SELECT t.id, t.status, t.expires_at, t.used_at, u.is_active, u.account_status
        FROM account_action_tokens t
        INNER JOIN users u ON u.id = t.user_id
        WHERE t.token_hash = ? AND t.action_type = 'password_reset'
        LIMIT 1
    ");
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();

    if (!$row || $row['used_at'] !== null || $row['status'] !== 'Pending') {
        throw new ApiException(400, 'This password reset link has already been used or cancelled.');
    }
    $expTs = strtotime((string)$row['expires_at'] . ' UTC');
    if ($expTs === false || $expTs <= time()) {
        $pdo->prepare("
            UPDATE account_action_tokens
            SET status = 'Expired', status_detail = 'Password reset link expired before use.', used_at = UTC_TIMESTAMP()
            WHERE id = ?
        ")->execute([$row['id']]);
        throw new ApiException(400, 'This password reset link has expired. Request a new reset link.');
    }
    if ((int)$row['is_active'] !== 1 || ($row['account_status'] ?? 'Active') !== 'Active') {
        throw new ApiException(403, 'Account is restricted or deactivated. Password reset cannot be completed.');
    }

    send_json(200, [
        'valid' => true,
        'expiresAt' => to_iso($row['expires_at']),
    ]);
}

function auth_reset_password(): never
{
    $pdo = db();
    ensure_account_security_tables($pdo);

    $body = request_json();
    $rawToken = trim((string)($body['token'] ?? ''));
    $newPassword = is_string($body['newPassword'] ?? null) ? $body['newPassword'] : '';
    $confirmPassword = is_string($body['confirmPassword'] ?? null) ? $body['confirmPassword'] : '';

    if (!preg_match('/^[a-f0-9]{64}$/i', $rawToken)) {
        throw new ApiException(400, 'This password reset link is invalid or incomplete.');
    }

    $errors = [];
    $pwErr = validate_password_strength($newPassword);
    if ($pwErr !== null) {
        $errors['newPassword'] = $pwErr;
    }
    if ($confirmPassword === '' || $newPassword !== $confirmPassword) {
        $errors['confirmPassword'] = 'New password confirmation must match.';
    }
    if (!empty($errors)) {
        throw new ApiException(400, 'Please fix the highlighted password fields.', $errors);
    }

    $tokenHash = hash('sha256', strtolower($rawToken));

    db_transaction(function (PDO $pdo) use ($tokenHash, $newPassword): void {
        $stmt = $pdo->prepare("
            SELECT t.*, u.email, u.full_name, u.role, u.password_hash, u.is_active, u.account_status
            FROM account_action_tokens t
            INNER JOIN users u ON u.id = t.user_id
            WHERE t.token_hash = ? AND t.action_type = 'password_reset'
            LIMIT 1
            FOR UPDATE
        ");
        $stmt->execute([$tokenHash]);
        $row = $stmt->fetch();

        if (!$row || $row['used_at'] !== null || $row['status'] !== 'Pending') {
            throw new ApiException(400, 'This password reset link has already been used or cancelled.');
        }
        $expTs = strtotime((string)$row['expires_at'] . ' UTC');
        if ($expTs === false || $expTs <= time()) {
            $pdo->prepare("
                UPDATE account_action_tokens
                SET status = 'Expired', status_detail = 'Password reset link expired before use.', used_at = UTC_TIMESTAMP()
                WHERE id = ?
            ")->execute([$row['id']]);
            throw new ApiException(400, 'This password reset link has expired. Request a new reset link.');
        }
        if ((int)$row['is_active'] !== 1 || ($row['account_status'] ?? 'Active') !== 'Active') {
            throw new ApiException(403, 'Account is restricted or deactivated. Password reset cannot be completed.');
        }
        if (password_verify($newPassword, (string)$row['password_hash'])) {
            throw new ApiException(400, 'Choose a new password that differs from your current password.', [
                'newPassword' => 'Choose a new password that differs from your current password.',
            ]);
        }

        $newHash = password_hash($newPassword, PASSWORD_DEFAULT);
        $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?')->execute([$newHash, $row['user_id']]);
        $pdo->prepare("
            UPDATE account_action_tokens
            SET status = 'Completed', status_detail = 'Password reset completed successfully.', used_at = UTC_TIMESTAMP()
            WHERE id = ?
        ")->execute([$row['id']]);
        $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ?')->execute([$row['user_id']]);

        $targetModule = $row['role'] === 'institution' ? 'institute' : $row['role'];
        create_notification($row['user_id'], [
            'type' => 'security_alert',
            'title' => 'Password reset completed',
            'message' => 'Your portal password was updated using a single-use recovery link. Active sessions were signed out.',
            'targetModule' => $targetModule,
            'targetView' => 'account-settings',
            'targetId' => $row['user_id'],
        ]);

        record_audit_log([
            'actorUserId' => $row['user_id'],
            'actorRole' => $row['role'],
            'actorName' => $row['full_name'] ?: $row['email'],
            'action' => 'auth.password_reset_completed',
            'targetType' => 'user',
            'targetId' => $row['user_id'],
            'targetLabel' => $row['email'],
            'reason' => 'User completed single-use password reset flow',
            'result' => 'success',
        ]);
    });

    send_json(200, [
        'ok' => true,
        'message' => 'Your password has been reset. You can now sign in with your new password.',
    ]);
}
