<?php

declare(strict_types=1);

function admin_confirm_password(array $adminUser, array $body, bool $required = true): void
{
    if (!array_key_exists('confirmPassword', $body)) {
        if ($required) {
            throw new ApiException(403, 'Enter your current Platform Admin password to confirm this sensitive action.');
        }
        return;
    }
    $pw = is_string($body['confirmPassword']) ? $body['confirmPassword'] : '';
    if ($pw === '' || !password_verify($pw, $adminUser['password_hash'])) {
        throw new ApiException(403, 'Administrator password confirmation failed.');
    }
}

function admin_role_label(string $role): string
{
    foreach (role_definitions() as $def) {
        if ($def['code'] === $role) return $def['name'];
    }
    return ucfirst($role);
}

function admin_verification_queue(): never
{
    require_role('admin', false, false);
    $pdo = db();

    $instQueue = [];
    $iStmt = $pdo->query("SELECT * FROM institutions WHERE verification_status IN ('Pending verification', 'Needs correction') ORDER BY created_at ASC");
    foreach ($iStmt->fetchAll() as $i) {
        $instQueue[] = [
            'targetType' => 'institute',
            'targetId' => $i['id'],
            'targetUserId' => $i['created_by_user_id'],
            'name' => $i['name'],
            'officialEmail' => $i['official_email'],
            'verificationStatus' => $i['verification_status'],
            'createdAt' => to_iso($i['created_at']),
        ];
    }

    $compQueue = [];
    $cStmt = $pdo->query("
        SELECT c.*, u.full_name AS recruiter_name, u.recruiter_role, u.phone AS recruiter_phone
        FROM companies c
        LEFT JOIN users u ON u.id = c.created_by_user_id
        WHERE c.verification_status IN ('Pending verification', 'Needs correction')
        ORDER BY c.created_at ASC
    ");
    foreach ($cStmt->fetchAll() as $c) {
        $compQueue[] = [
            'targetType' => 'company',
            'targetId' => $c['id'],
            'targetUserId' => $c['created_by_user_id'],
            'name' => $c['name'],
            'officialEmail' => $c['official_email'],
            'businessDetails' => $c['business_details'],
            'recruiterName' => $c['recruiter_name'] ?? '',
            'recruiterRole' => $c['recruiter_role'] ?? '',
            'recruiterPhone' => $c['recruiter_phone'] ?? '',
            'verificationStatus' => $c['verification_status'],
            'createdAt' => to_iso($c['created_at']),
        ];
    }

    $vhStmt = $pdo->query("
        SELECT id, target_type AS targetType, target_id AS targetId, target_name AS targetName,
               outcome, reason, decided_by_name AS decidedByName, created_at AS decidedAt
        FROM verification_history
        WHERE target_type IN ('institute', 'company')
        ORDER BY created_at DESC
        LIMIT 25
    ");
    $history = array_map(static function (array $h): array {
        $h['decidedAt'] = to_iso($h['decidedAt']);
        return $h;
    }, $vhStmt->fetchAll());

    send_json(200, ['queue' => array_merge($instQueue, $compQueue), 'history' => $history]);
}

function admin_verify_org(): never
{
    $ctx = require_role('admin', false, true);
    $u = $ctx['user'];
    $body = request_json();

    $targetType = strtolower(normalize_text($body['targetType'] ?? ''));
    $targetId = normalize_text($body['targetId'] ?? '');
    $outcome = normalize_text($body['outcome'] ?? '');
    $reason = normalize_text($body['reason'] ?? '');

    if (!in_array($targetType, ['institute', 'company'], true) || $targetId === '') {
        throw new ApiException(400, 'Select a valid institute or company record.');
    }
    if (!in_array($outcome, ['Verified', 'Needs correction', 'Rejected'], true)) {
        throw new ApiException(400, 'Select a valid verification decision.');
    }
    if ($outcome !== 'Verified' && mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a clear reason (at least 5 characters) when requesting correction or rejecting.');
    }
    admin_confirm_password($u, $body, false);

    $pdo = db();
    if ($targetType === 'institute') {
        $stmt = $pdo->prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1');
        $stmt->execute([$targetId]);
        $inst = $stmt->fetch();
        if (!$inst) throw new ApiException(404, 'Institution record not found.');

        $finalReason = $reason ?: 'Approved by Platform Admin';
        db_transaction(function (PDO $pdo) use ($inst, $outcome, $u, $finalReason): void {
            $pdo->prepare('UPDATE institutions SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
                ->execute([$outcome, $u['id'], $inst['id']]);
            $pdo->prepare("UPDATE users SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE role = 'institution' AND institution_id = ?")
                ->execute([$outcome, $u['id'], $inst['id']]);

            record_verification([
                'targetType' => 'institute',
                'targetId' => $inst['id'],
                'targetUserId' => $inst['created_by_user_id'],
                'targetName' => $inst['name'],
                'institutionId' => $inst['id'],
                'outcome' => $outcome,
                'reason' => $finalReason,
                'decidedByUserId' => $u['id'],
                'decidedByName' => $u['full_name'] ?: $u['email'],
                'decidedByRole' => 'admin',
            ]);

            record_audit_log([
                'actorUserId' => $u['id'],
                'actorRole' => 'admin',
                'actorName' => $u['full_name'] ?: $u['email'],
                'action' => 'institute.verified',
                'targetType' => 'institute',
                'targetId' => $inst['id'],
                'targetLabel' => $inst['name'],
                'institutionId' => $inst['id'],
                'reason' => $finalReason,
                'metadata' => ['outcome' => $outcome],
            ]);
        });

        notify_role_users('institution', [
            'type' => 'verification',
            'title' => "Institution verification: {$outcome}",
            'message' => $finalReason,
            'targetModule' => 'institute',
            'targetView' => 'profile',
            'targetId' => $inst['id'],
        ], $inst['id']);

        send_json(200, ['ok' => true, 'outcome' => $outcome, 'targetId' => $inst['id']]);
    }

    $stmt = $pdo->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
    $stmt->execute([$targetId]);
    $cmp = $stmt->fetch();
    if (!$cmp) throw new ApiException(404, 'Company record not found.');

    $finalReason = $reason ?: 'Approved by Platform Admin';
    db_transaction(function (PDO $pdo) use ($cmp, $outcome, $u, $finalReason): void {
        $pdo->prepare('UPDATE companies SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
            ->execute([$outcome, $u['id'], $cmp['id']]);
        $pdo->prepare("UPDATE users SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE role = 'company' AND company_id = ?")
            ->execute([$outcome, $u['id'], $cmp['id']]);

        record_verification([
            'targetType' => 'company',
            'targetId' => $cmp['id'],
            'targetUserId' => $cmp['created_by_user_id'],
            'targetName' => $cmp['name'],
            'outcome' => $outcome,
            'reason' => $finalReason,
            'decidedByUserId' => $u['id'],
            'decidedByName' => $u['full_name'] ?: $u['email'],
            'decidedByRole' => 'admin',
        ]);

        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'admin',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'company.verified',
            'targetType' => 'company',
            'targetId' => $cmp['id'],
            'targetLabel' => $cmp['name'],
            'companyId' => $cmp['id'],
            'reason' => $finalReason,
            'metadata' => ['outcome' => $outcome],
        ]);
    });

    notify_role_users('company', [
        'type' => 'verification',
        'title' => "Company verification: {$outcome}",
        'message' => $finalReason,
        'targetModule' => 'company',
        'targetView' => 'profile',
        'targetId' => $cmp['id'],
    ], null, $cmp['id']);

    send_json(200, ['ok' => true, 'outcome' => $outcome, 'targetId' => $cmp['id']]);
}

function admin_overview(): never
{
    $ctx = require_role('admin', false, false);
    $u = $ctx['user'];
    $pdo = db();

    $totalUsers = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    $activeUsers = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE is_active = 1 AND account_status = 'Active'")->fetchColumn();
    $restrictedUsers = $totalUsers - $activeUsers;

    $verInsts = (int)$pdo->query("SELECT COUNT(*) FROM institutions WHERE verification_status = 'Verified'")->fetchColumn();
    $verComps = (int)$pdo->query("SELECT COUNT(*) FROM companies WHERE verification_status = 'Verified'")->fetchColumn();

    $pInstRows = $pdo->query("SELECT id, name, official_email AS officialEmail, verification_status AS verificationStatus, created_at AS createdAt FROM institutions WHERE verification_status IN ('Pending verification', 'Needs correction') ORDER BY created_at ASC")->fetchAll();
    $pCompRows = $pdo->query("SELECT id, name, official_email AS officialEmail, verification_status AS verificationStatus, created_at AS createdAt FROM companies WHERE verification_status IN ('Pending verification', 'Needs correction') ORDER BY created_at ASC")->fetchAll();
    foreach ($pInstRows as &$r) $r['createdAt'] = to_iso($r['createdAt']);
    foreach ($pCompRows as &$r) $r['createdAt'] = to_iso($r['createdAt']);

    $totalOpps = (int)$pdo->query('SELECT COUNT(*) FROM opportunities')->fetchColumn();
    $activePub = (int)$pdo->query("SELECT COUNT(DISTINCT o.id) FROM opportunities o INNER JOIN opportunity_reviews r ON r.opportunity_id = o.id WHERE o.status = 'Active' AND r.decision = 'Approved'")->fetchColumn();
    $pendingRev = (int)$pdo->query("SELECT COUNT(*) FROM opportunity_reviews WHERE decision = 'Pending'")->fetchColumn();
    $totalApps = (int)$pdo->query('SELECT COUNT(*) FROM applications')->fetchColumn();
    $totalInts = (int)$pdo->query('SELECT COUNT(*) FROM internship_records')->fetchColumn();

    $failedAdmin = $pdo->query("SELECT id, actor_name AS actorName, target_label AS targetLabel, ip_address AS ipAddress, created_at AS createdAt FROM audit_logs WHERE action = 'auth.login_failed' ORDER BY created_at DESC LIMIT 10")->fetchAll();
    foreach ($failedAdmin as &$f) $f['createdAt'] = to_iso($f['createdAt']);

    $restRows = $pdo->query("SELECT id, full_name AS fullName, role, email, restricted_reason AS restrictedReason FROM users WHERE is_active = 0 OR account_status != 'Active' ORDER BY updated_at DESC LIMIT 10")->fetchAll();
    foreach ($restRows as &$rr) $rr['roleName'] = admin_role_label($rr['role']);

    $secLogs = $pdo->query('SELECT id, actor_name AS actorName, actor_role AS actorRole, action, target_type AS targetType, target_label AS targetLabel, reason, created_at AS createdAt FROM audit_logs ORDER BY created_at DESC LIMIT 15')->fetchAll();
    foreach ($secLogs as &$sl) $sl['createdAt'] = to_iso($sl['createdAt']);

    $unread = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
    $unread->execute([$u['id']]);

    $allUsers = $pdo->query('SELECT id, full_name, email, role, is_active, account_status, verification_status, restricted_reason FROM users ORDER BY created_at DESC LIMIT 50')->fetchAll();
    $usersSimple = array_map(static fn(array $r): array => [
        'id' => $r['id'],
        'fullName' => $r['full_name'] ?: $r['email'],
        'email' => $r['email'],
        'role' => $r['role'],
        'isActive' => (int)$r['is_active'] === 1 && $r['account_status'] === 'Active',
        'verificationStatus' => $r['verification_status'],
        'restrictedReason' => $r['restricted_reason'],
    ], $allUsers);

    send_json(200, [
        'summary' => [
            'totalUsers' => $totalUsers,
            'activeUsers' => $activeUsers,
            'restrictedUsers' => $restrictedUsers,
            'pendingOrgVerifications' => count($pInstRows) + count($pCompRows),
            'pendingInstitutesCount' => count($pInstRows),
            'pendingCompaniesCount' => count($pCompRows),
            'verifiedInstitutes' => $verInsts,
            'verifiedCompanies' => $verComps,
            'totalOpportunities' => $totalOpps,
            'activePublishedOpportunities' => $activePub,
            'pendingOpportunityReviews' => $pendingRev,
            'totalApplications' => $totalApps,
            'totalInternships' => $totalInts,
            'failedAdminSignIns' => count($failedAdmin),
            'unreadNotifications' => (int)$unread->fetchColumn(),
            'period' => 'Live MySQL',
        ],
        'attentionItems' => [
            'pendingInstitutes' => $pInstRows,
            'pendingCompanies' => $pCompRows,
            'restrictedAccounts' => $restRows,
            'failedAdminSignIns' => $failedAdmin,
        ],
        'recentSecurityEvents' => $secLogs,
        'users' => $usersSimple,
    ]);
}

function admin_users(): never
{
    require_role('admin', false, false);
    $q = strtolower(request_query('q'));
    $roleFilter = strtolower(request_query('role'));
    $stateFilter = strtolower(request_query('state'));
    $verFilter = request_query('verification');

    $rows = db()->query("
        SELECT u.*, i.name AS inst_name, c.name AS cmp_name
        FROM users u
        LEFT JOIN institutions i ON i.id = u.institution_id
        LEFT JOIN companies c ON c.id = u.company_id
        ORDER BY u.created_at DESC
    ")->fetchAll();

    $out = [];
    foreach ($rows as $r) {
        $isAct = (int)$r['is_active'] === 1 && ($r['account_status'] ?? 'Active') === 'Active';
        if ($roleFilter !== '' && $r['role'] !== $roleFilter) continue;
        if ($stateFilter === 'active' && !$isAct) continue;
        if ($stateFilter === 'restricted' && $isAct) continue;
        if ($verFilter !== '' && $r['verification_status'] !== $verFilter) continue;
        if ($q !== '') {
            $hay = strtolower(($r['full_name'] ?? '') . ' ' . $r['email'] . ' ' . $r['id'] . ' ' . ($r['inst_name'] ?? '') . ' ' . ($r['cmp_name'] ?? ''));
            if (!str_contains($hay, $q)) continue;
        }
        $accountState = $isAct
            ? 'Active'
            : (($r['account_status'] ?? '') !== '' && $r['account_status'] !== 'Active'
                ? $r['account_status']
                : 'Restricted / Inactive');
        $out[] = [
            'id' => $r['id'],
            'fullName' => $r['full_name'] ?: $r['email'],
            'email' => $r['email'],
            'role' => $r['role'],
            'roleName' => admin_role_label($r['role']),
            'organizationName' => $r['inst_name'] ?: ($r['cmp_name'] ?: 'Platform'),
            'verificationStatus' => $r['verification_status'],
            'accountStatus' => $r['account_status'],
            'accountState' => $accountState,
            'isActive' => $isAct,
            'restrictedReason' => $r['restricted_reason'],
            'permissions' => json_arr($r['permissions_json'] ?? null) ?: default_permissions_for_role($r['role']),
            'createdAt' => to_iso($r['created_at']),
        ];
    }

    send_json(200, [
        'users' => $out,
        'rolesModel' => role_definitions(),
        'permissionDescriptions' => permission_descriptions(),
    ]);
}

function admin_manage_user_access(string $targetUserId): never
{
    $ctx = require_role('admin', false, true);
    $u = $ctx['user'];
    if ($targetUserId === $u['id']) {
        throw new ApiException(400, 'You cannot restrict or deactivate your own administrator account.');
    }

    $body = request_json();
    $action = strtolower(normalize_text($body['action'] ?? ''));
    $reason = normalize_text($body['reason'] ?? '');
    if (!in_array($action, ['activate', 'deactivate', 'restrict', 'restore'], true)) {
        throw new ApiException(400, 'Choose Activate, Deactivate, Restrict, or Restore.');
    }
    if (mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a clear audit reason (at least 5 characters).');
    }
    admin_confirm_password($u, $body, true);

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$targetUserId]);
    $target = $stmt->fetch();
    if (!$target) throw new ApiException(404, 'User account not found.');

    $accountStatus = match ($action) {
        'activate', 'restore' => 'Active',
        'deactivate' => 'Deactivated',
        'restrict' => 'Restricted',
    };
    $isActive = $accountStatus === 'Active' ? 1 : 0;

    db_transaction(function (PDO $pdo) use ($target, $accountStatus, $isActive, $reason, $u, $action): void {
        $pdo->prepare('UPDATE users SET account_status = ?, is_active = ?, restricted_reason = ? WHERE id = ?')
            ->execute([$accountStatus, $isActive, $isActive ? null : $reason, $target['id']]);
        if (!$isActive) {
            $pdo->prepare('DELETE FROM user_sessions WHERE user_id = ?')->execute([$target['id']]);
        }
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'admin',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'user.' . $action,
            'targetType' => 'user',
            'targetId' => $target['id'],
            'targetLabel' => $target['email'],
            'institutionId' => $target['institution_id'],
            'companyId' => $target['company_id'],
            'reason' => $reason,
            'metadata' => ['accountStatus' => $accountStatus],
        ]);
    });

    send_json(200, ['message' => "Account {$target['email']} updated to {$accountStatus}."]);
}

function admin_manage_user_role(string $targetUserId): never
{
    $ctx = require_role('admin', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $newRole = strtolower(normalize_text($body['role'] ?? ''));
    $reason = normalize_text($body['reason'] ?? '');

    if ($newRole === 'admin') {
        throw new ApiException(403, 'Escalation to Platform Admin is disabled via web endpoints.');
    }
    if (!in_array($newRole, ['student', 'faculty', 'company', 'institution'], true)) {
        throw new ApiException(400, 'Select a valid permitted role.');
    }
    if (mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a clear audit reason (min 5 characters).');
    }
    admin_confirm_password($u, $body, true);

    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$targetUserId]);
    $target = $stmt->fetch();
    if (!$target || $target['role'] === 'admin') {
        throw new ApiException(400, 'Cannot modify this account role.');
    }

    $allowedPerms = default_permissions_for_role($newRole);
    $reqPerms = is_array($body['permissions'] ?? null) ? array_values(array_intersect($allowedPerms, $body['permissions'])) : $allowedPerms;

    db_transaction(function (PDO $pdo) use ($target, $newRole, $reqPerms, $u, $reason): void {
        $pdo->prepare('UPDATE users SET role = ?, permissions_json = ? WHERE id = ?')
            ->execute([$newRole, json_encode_safe($reqPerms), $target['id']]);
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'admin',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'user.role_permissions_updated',
            'targetType' => 'user',
            'targetId' => $target['id'],
            'targetLabel' => $target['email'],
            'reason' => $reason,
            'metadata' => ['role' => $newRole, 'permissions' => $reqPerms],
        ]);
    });

    send_json(200, ['message' => "Role and permissions updated for {$target['email']}."]);
}

function admin_institutions(): never
{
    require_role('admin', false, false);
    $q = strtolower(request_query('q'));
    $ver = request_query('verification');
    $st = strtolower(request_query('state'));

    $rows = db()->query('SELECT * FROM institutions ORDER BY created_at DESC')->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $isAct = (int)$r['is_active'] === 1;
        if ($ver !== '' && $r['verification_status'] !== $ver) continue;
        if ($st === 'active' && !$isAct) continue;
        if ($st === 'restricted' && $isAct) continue;
        if ($q !== '' && !str_contains(strtolower($r['name'] . ' ' . $r['official_email'] . ' ' . ($r['city'] ?? '') . ' ' . $r['id']), $q)) continue;
        $out[] = [
            'id' => $r['id'],
            'name' => $r['name'],
            'officialEmail' => $r['official_email'],
            'city' => $r['city'] ?? '',
            'website' => $r['website'] ?? '',
            'verificationStatus' => $r['verification_status'],
            'isActive' => $isAct,
            'restrictedReason' => $r['restricted_reason'],
            'createdAt' => to_iso($r['created_at']),
        ];
    }
    send_json(200, ['institutions' => $out]);
}

function admin_institution_detail(string $instId): never
{
    require_role('admin', false, false);
    $stmt = db()->prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1');
    $stmt->execute([$instId]);
    $inst = $stmt->fetch();
    if (!$inst) throw new ApiException(404, 'Institution not found.');

    $uStmt = db()->prepare('SELECT id, role, full_name AS fullName, email, verification_status AS verificationStatus FROM users WHERE institution_id = ?');
    $uStmt->execute([$instId]);
    send_json(200, ['institution' => $inst, 'users' => $uStmt->fetchAll()]);
}

function admin_manage_institution_access(string $instId): never
{
    $ctx = require_role('admin', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $action = strtolower(normalize_text($body['action'] ?? ''));
    $reason = normalize_text($body['reason'] ?? '');
    if (!in_array($action, ['activate', 'deactivate', 'restrict', 'restore'], true) || mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a valid action and reason (min 5 characters).');
    }
    admin_confirm_password($u, $body, true);

    $stmt = db()->prepare('SELECT * FROM institutions WHERE id = ? LIMIT 1');
    $stmt->execute([$instId]);
    $inst = $stmt->fetch();
    if (!$inst) throw new ApiException(404, 'Institution not found.');

    $isAct = in_array($action, ['activate', 'restore'], true) ? 1 : 0;
    db_transaction(function (PDO $pdo) use ($inst, $isAct, $reason, $u, $action): void {
        $pdo->prepare('UPDATE institutions SET is_active = ?, restricted_reason = ? WHERE id = ?')
            ->execute([$isAct, $isAct ? null : $reason, $inst['id']]);
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'admin',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'institution.' . $action,
            'targetType' => 'institute',
            'targetId' => $inst['id'],
            'targetLabel' => $inst['name'],
            'institutionId' => $inst['id'],
            'reason' => $reason,
        ]);
    });
    send_json(200, ['message' => "Institution {$inst['name']} access updated."]);
}

function admin_companies(): never
{
    require_role('admin', false, false);
    $q = strtolower(request_query('q'));
    $ver = request_query('verification');
    $st = strtolower(request_query('state'));

    $rows = db()->query('SELECT * FROM companies ORDER BY created_at DESC')->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $isAct = (int)$r['is_active'] === 1;
        if ($ver !== '' && $r['verification_status'] !== $ver) continue;
        if ($st === 'active' && !$isAct) continue;
        if ($st === 'restricted' && $isAct) continue;
        if ($q !== '' && !str_contains(strtolower($r['name'] . ' ' . $r['official_email'] . ' ' . ($r['industry'] ?? '') . ' ' . $r['id']), $q)) continue;
        $out[] = [
            'id' => $r['id'],
            'name' => $r['name'],
            'officialEmail' => $r['official_email'],
            'industry' => $r['industry'] ?? '',
            'location' => $r['location'] ?? '',
            'website' => $r['website'] ?? '',
            'businessDetails' => $r['business_details'],
            'verificationStatus' => $r['verification_status'],
            'isActive' => $isAct,
            'restrictedReason' => $r['restricted_reason'],
            'createdAt' => to_iso($r['created_at']),
        ];
    }
    send_json(200, ['companies' => $out]);
}

function admin_company_detail(string $cmpId): never
{
    require_role('admin', false, false);
    $stmt = db()->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
    $stmt->execute([$cmpId]);
    $cmp = $stmt->fetch();
    if (!$cmp) throw new ApiException(404, 'Company not found.');

    $uStmt = db()->prepare('SELECT id, full_name AS fullName, email, recruiter_role AS recruiterRole, verification_status AS verificationStatus FROM users WHERE company_id = ?');
    $uStmt->execute([$cmpId]);
    send_json(200, ['company' => $cmp, 'recruiters' => $uStmt->fetchAll()]);
}

function admin_manage_company_access(string $cmpId): never
{
    $ctx = require_role('admin', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $action = strtolower(normalize_text($body['action'] ?? ''));
    $reason = normalize_text($body['reason'] ?? '');
    if (!in_array($action, ['activate', 'deactivate', 'restrict', 'restore'], true) || mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a valid action and reason (min 5 characters).');
    }
    admin_confirm_password($u, $body, true);

    $stmt = db()->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
    $stmt->execute([$cmpId]);
    $cmp = $stmt->fetch();
    if (!$cmp) throw new ApiException(404, 'Company not found.');

    $isAct = in_array($action, ['activate', 'restore'], true) ? 1 : 0;
    db_transaction(function (PDO $pdo) use ($cmp, $isAct, $reason, $u, $action): void {
        $pdo->prepare('UPDATE companies SET is_active = ?, restricted_reason = ? WHERE id = ?')
            ->execute([$isAct, $isAct ? null : $reason, $cmp['id']]);
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'admin',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'company.' . $action,
            'targetType' => 'company',
            'targetId' => $cmp['id'],
            'targetLabel' => $cmp['name'],
            'companyId' => $cmp['id'],
            'reason' => $reason,
        ]);
    });
    send_json(200, ['message' => "Company {$cmp['name']} access updated."]);
}

function admin_format_opportunity_row(array $r): array
{
    $audRaw = trim((string)($r['audience'] ?? ''));
    $audience = match ($audRaw) {
        'Both' => ['Students', 'Faculty'],
        '' => [],
        default => [$audRaw],
    };

    $ap = 'Pending';
    if ((int)($r['has_approved'] ?? 0) === 1) {
        $ap = 'Approved';
    } elseif ((int)($r['has_pending'] ?? 0) === 1) {
        $ap = 'Pending';
    } elseif ((int)($r['has_returned'] ?? 0) === 1) {
        $ap = 'Returned';
    } elseif ((int)($r['has_rejected'] ?? 0) === 1) {
        $ap = 'Rejected';
    }

    $effective = compute_opportunity_effective_status($r);
    return [
        'id' => $r['id'],
        'title' => $r['title'],
        'type' => $r['type'],
        'recordKind' => $r['record_kind'],
        'companyName' => $r['company_name'],
        'institutionName' => ($r['institution_names'] ?? '') !== '' ? $r['institution_names'] : 'Not specified',
        'audience' => $audience,
        'deliveryMode' => $r['delivery_mode'] ?? 'On-site',
        'location' => $r['location'] ?? '',
        'duration' => $r['schedule_text'] ?? '',
        'stipendOrSalary' => $r['stipend_or_compensation'] ?? '',
        'startDate' => $r['start_date'],
        'deadline' => $r['deadline'],
        'status' => $effective,
        'effectiveStatus' => $effective,
        'institutionApprovalStatus' => $ap,
        'reviewSummary' => $r['review_summary'] ?? 'None',
        'reviewReason' => $r['review_reason'] ?? '',
        'studentApplicationCount' => (int)($r['student_app_count'] ?? 0),
        'facultyApplicationCount' => (int)($r['faculty_app_count'] ?? 0),
        'createdAt' => to_iso($r['created_at']),
    ];
}

function admin_opportunities(): never
{
    require_role('admin', false, false);
    $q = strtolower(request_query('q'));
    $typeFilter = strtolower(request_query('type'));
    $approvalFilter = strtolower(request_query('approval'));
    $statusFilter = strtolower(request_query('status'));

    $rows = db()->query("
        SELECT o.*, c.name AS company_name,
               GROUP_CONCAT(DISTINCT i.name ORDER BY i.name SEPARATOR ', ') AS institution_names,
               GROUP_CONCAT(DISTINCT CONCAT(i.name, ':', r.decision) SEPARATOR '; ') AS review_summary,
               MAX(r.decision_reason) AS review_reason,
               MAX(CASE WHEN r.decision = 'Approved' THEN 1 ELSE 0 END) AS has_approved,
               MAX(CASE WHEN r.decision = 'Pending' THEN 1 ELSE 0 END) AS has_pending,
               MAX(CASE WHEN r.decision = 'Returned for Edits' THEN 1 ELSE 0 END) AS has_returned,
               MAX(CASE WHEN r.decision = 'Rejected' THEN 1 ELSE 0 END) AS has_rejected,
               (SELECT COUNT(*) FROM applications a WHERE a.opportunity_id = o.id AND a.applicant_role = 'student') AS student_app_count,
               (SELECT COUNT(*) FROM applications a WHERE a.opportunity_id = o.id AND a.applicant_role = 'faculty') AS faculty_app_count
        FROM opportunities o
        INNER JOIN companies c ON c.id = o.company_id
        LEFT JOIN opportunity_reviews r ON r.opportunity_id = o.id
        LEFT JOIN institutions i ON i.id = r.institution_id
        GROUP BY o.id
        ORDER BY o.created_at DESC
    ")->fetchAll();

    $out = [];
    foreach ($rows as $r) {
        $item = admin_format_opportunity_row($r);
        if ($typeFilter !== '' && strtolower($item['type']) !== $typeFilter) continue;
        if ($approvalFilter !== '' && strtolower($item['institutionApprovalStatus']) !== $approvalFilter) continue;
        if ($statusFilter !== '' && strtolower($item['effectiveStatus']) !== $statusFilter) continue;
        if ($q !== '') {
            $hay = strtolower($item['title'] . ' ' . $item['companyName'] . ' ' . $item['institutionName'] . ' ' . $item['type'] . ' ' . $item['id']);
            if (!str_contains($hay, $q)) continue;
        }
        $out[] = $item;
    }
    send_json(200, ['opportunities' => $out]);
}

function admin_opportunity_detail(string $oppId): never
{
    require_role('admin', false, false);
    $stmt = db()->prepare("
        SELECT o.*, c.name AS company_name,
               GROUP_CONCAT(DISTINCT i.name ORDER BY i.name SEPARATOR ', ') AS institution_names,
               GROUP_CONCAT(DISTINCT CONCAT(i.name, ':', r.decision) SEPARATOR '; ') AS review_summary,
               MAX(r.decision_reason) AS review_reason,
               MAX(CASE WHEN r.decision = 'Approved' THEN 1 ELSE 0 END) AS has_approved,
               MAX(CASE WHEN r.decision = 'Pending' THEN 1 ELSE 0 END) AS has_pending,
               MAX(CASE WHEN r.decision = 'Returned for Edits' THEN 1 ELSE 0 END) AS has_returned,
               MAX(CASE WHEN r.decision = 'Rejected' THEN 1 ELSE 0 END) AS has_rejected
        FROM opportunities o
        INNER JOIN companies c ON c.id = o.company_id
        LEFT JOIN opportunity_reviews r ON r.opportunity_id = o.id
        LEFT JOIN institutions i ON i.id = r.institution_id
        WHERE o.id = ?
        GROUP BY o.id
        LIMIT 1
    ");
    $stmt->execute([$oppId]);
    $opp = $stmt->fetch();
    if (!$opp) throw new ApiException(404, 'Opportunity not found.');

    $rStmt = db()->prepare('SELECT r.*, i.name AS institution_name FROM opportunity_reviews r INNER JOIN institutions i ON i.id = r.institution_id WHERE r.opportunity_id = ?');
    $rStmt->execute([$oppId]);
    $reviews = $rStmt->fetchAll();

    $hStmt = db()->prepare("
        SELECT action, actor_role AS actorRole, actor_name AS actorName, reason AS note, created_at AS createdAt
        FROM audit_logs
        WHERE target_type = 'opportunity' AND target_id = ?
        ORDER BY created_at ASC
    ");
    $hStmt->execute([$oppId]);
    $oppFormatted = admin_format_opportunity_row($opp);
    $statusHistory = array_map(static fn(array $h): array => [
        'approvalStatus' => $oppFormatted['institutionApprovalStatus'],
        'status' => $h['action'],
        'actorRole' => $h['actorRole'] ?: 'system',
        'actorName' => $h['actorName'] ?: 'System',
        'note' => $h['note'] ?? '',
        'createdAt' => to_iso($h['createdAt']),
    ], $hStmt->fetchAll());

    send_json(200, [
        'opportunity' => $oppFormatted,
        'reviews' => $reviews,
        'statusHistory' => $statusHistory,
    ]);
}

function admin_intervene_opportunity(string $oppId): never
{
    $ctx = require_role('admin', false, true);
    $u = $ctx['user'];
    $body = request_json();
    $action = strtolower(normalize_text($body['action'] ?? 'pause'));
    $reason = normalize_text($body['reason'] ?? '');
    if (!in_array($action, ['pause', 'withdraw', 'close', 'restore'], true) || mb_strlen($reason) < 5) {
        throw new ApiException(400, 'Provide a valid action and audit reason (min 5 characters).');
    }
    admin_confirm_password($u, $body, true);

    $stmt = db()->prepare('SELECT id, title, company_id FROM opportunities WHERE id = ? LIMIT 1');
    $stmt->execute([$oppId]);
    $opp = $stmt->fetch();
    if (!$opp) throw new ApiException(404, 'Opportunity not found.');

    $newStatus = match ($action) {
        'pause' => 'Paused',
        'withdraw' => 'Withdrawn',
        'close' => 'Closed',
        'restore' => 'Active',
    };
    db_transaction(function (PDO $pdo) use ($opp, $newStatus, $u, $action, $reason): void {
        $pdo->prepare('UPDATE opportunities SET status = ? WHERE id = ?')->execute([$newStatus, $opp['id']]);
        record_audit_log([
            'actorUserId' => $u['id'],
            'actorRole' => 'admin',
            'actorName' => $u['full_name'] ?: $u['email'],
            'action' => 'opportunity.admin_' . $action,
            'targetType' => 'opportunity',
            'targetId' => $opp['id'],
            'targetLabel' => $opp['title'],
            'companyId' => $opp['company_id'],
            'reason' => $reason,
        ]);
    });
    send_json(200, ['message' => "Opportunity status updated to {$newStatus}."]);
}

function admin_applications_placements(): never
{
    require_role('admin', false, false);
    $pdo = db();

    $apps = $pdo->query("
        SELECT a.id, a.status, a.applicant_role, a.submitted_at, o.title AS opportunityTitle,
               c.name AS companyName, i.name AS institutionName, u.full_name AS applicantName
        FROM applications a
        INNER JOIN opportunities o ON o.id = a.opportunity_id
        INNER JOIN companies c ON c.id = a.company_id
        INNER JOIN institutions i ON i.id = a.institution_id
        INNER JOIN users u ON u.id = a.applicant_user_id
        ORDER BY a.submitted_at DESC
        LIMIT 100
    ")->fetchAll();
    foreach ($apps as &$a) $a['submittedAt'] = to_iso($a['submittedAt']);

    $ints = $pdo->query("
        SELECT ir.id, ir.title, ir.progress_status AS progressStatus, ir.start_date AS startDate, ir.end_date AS endDate,
               c.name AS companyName, i.name AS institutionName, u.full_name AS studentName
        FROM internship_records ir
        INNER JOIN companies c ON c.id = ir.company_id
        INNER JOIN institutions i ON i.id = ir.institution_id
        INNER JOIN users u ON u.id = ir.student_user_id
        ORDER BY ir.updated_at DESC
        LIMIT 100
    ")->fetchAll();

    $trns = $pdo->query("
        SELECT o.id, o.title, o.type, o.is_paid, o.fee_amount, o.currency, o.capacity, c.name AS companyName,
               (SELECT COUNT(*) FROM training_registrations tr WHERE tr.opportunity_id = o.id AND tr.status != 'Cancelled') AS registeredCount
        FROM opportunities o
        INNER JOIN companies c ON c.id = o.company_id
        WHERE o.record_kind = 'training'
        ORDER BY o.created_at DESC
    ")->fetchAll();
    foreach ($trns as &$t) {
        $t['priceDisplay'] = format_price_display($t);
        $t['isPaid'] = (int)$t['is_paid'] === 1;
        $t['capacity'] = $t['capacity'] !== null ? (int)$t['capacity'] : null;
        $t['registeredCount'] = (int)$t['registeredCount'];
    }

    send_json(200, ['applications' => $apps, 'internships' => $ints, 'trainings' => $trns]);
}

function admin_events_collaborations(): never
{
    require_role('admin', false, false);
    $pdo = db();

    $evRows = $pdo->query("
        SELECT e.*, i.name AS institution_name, c.name AS company_name,
               rep.representative_name, rep.position_title, rep.expertise, rep.experience, rep.biography
        FROM institution_event_requests e
        INNER JOIN institutions i ON i.id = e.institution_id
        INNER JOIN companies c ON c.id = e.company_id
        LEFT JOIN event_representatives rep ON rep.event_request_id = e.id
        ORDER BY e.created_at DESC
    ")->fetchAll();

    $colRows = $pdo->query("
        SELECT fc.*, c.name AS company_name, i.name AS institution_name,
               u.full_name AS faculty_name, fp.department AS faculty_department, fp.designation AS faculty_designation
        FROM faculty_collaborations fc
        INNER JOIN companies c ON c.id = fc.company_id
        INNER JOIN institutions i ON i.id = fc.institution_id
        INNER JOIN users u ON u.id = fc.faculty_user_id
        LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
        ORDER BY fc.updated_at DESC
    ")->fetchAll();

    send_json(200, [
        'events' => array_map('company_format_event_request', $evRows),
        'collaborations' => array_map('faculty_format_collaboration', $colRows),
    ]);
}

function admin_documents(): never
{
    require_role('admin', false, false);
    $q = strtolower(request_query('q'));
    $status = request_query('status');
    $pdo = db();
    $records = [];

    // Least-privilege metadata only (no file paths or raw file downloads)
    $docRows = $pdo->query("
        SELECT sd.id, sd.document_type, sd.title, sd.status, u.full_name, i.name AS inst_name
        FROM student_documents sd
        INNER JOIN users u ON u.id = sd.student_user_id
        LEFT JOIN institutions i ON i.id = u.institution_id
    ")->fetchAll();
    foreach ($docRows as $d) {
        $records[] = [
            'id' => $d['id'],
            'recordKind' => 'Student Document',
            'documentType' => $d['document_type'],
            'title' => $d['title'],
            'relatedRecord' => 'Student Profile',
            'ownerLabel' => $d['full_name'] ?: 'Student',
            'institutionName' => $d['inst_name'] ?? '',
            'verificationState' => $d['status'],
        ];
    }

    $certRows = $pdo->query("
        SELECT c.id, c.title, c.verification_status, s.skill_name, u.full_name, i.name AS inst_name
        FROM certificates c
        INNER JOIN student_skills s ON s.certificate_id = c.id
        INNER JOIN users u ON u.id = c.student_user_id
        LEFT JOIN institutions i ON i.id = u.institution_id
    ")->fetchAll();
    foreach ($certRows as $c) {
        $records[] = [
            'id' => $c['id'],
            'recordKind' => 'Skill Certificate',
            'documentType' => 'Certificate',
            'title' => $c['title'],
            'relatedRecord' => 'Skill: ' . $c['skill_name'],
            'ownerLabel' => $c['full_name'] ?: 'Student',
            'institutionName' => $c['inst_name'] ?? '',
            'verificationState' => $c['verification_status'],
        ];
    }

    $filtered = array_values(array_filter($records, static function (array $r) use ($q, $status): bool {
        if ($status !== '' && $r['verificationState'] !== $status) return false;
        if ($q !== '' && !str_contains(strtolower($r['title'] . ' ' . $r['documentType'] . ' ' . $r['ownerLabel'] . ' ' . $r['institutionName']), $q)) return false;
        return true;
    }));

    send_json(200, [
        'policyNotice' => 'Least-privilege governance active: Platform Admin sees metadata and verification states only. Private document files remain restricted.',
        'records' => $filtered,
    ]);
}

function admin_audit_logs(): never
{
    require_role('admin', false, false);
    $actor = strtolower(request_query('actor'));
    $action = strtolower(request_query('action'));
    $targetUser = strtolower(request_query('targetUser'));

    $rows = db()->query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200')->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        if ($actor !== '' && !str_contains(strtolower(($r['actor_name'] ?? '') . ' ' . ($r['actor_role'] ?? '')), $actor)) continue;
        if ($action !== '' && !str_contains(strtolower($r['action']), $action)) continue;
        if ($targetUser !== '' && !str_contains(strtolower(($r['target_id'] ?? '') . ' ' . ($r['target_label'] ?? '')), $targetUser)) continue;
        $out[] = [
            'id' => $r['id'],
            'actorUserId' => $r['actor_user_id'],
            'actorRole' => $r['actor_role'],
            'actorName' => $r['actor_name'],
            'action' => $r['action'],
            'targetType' => $r['target_type'],
            'targetId' => $r['target_id'],
            'targetLabel' => $r['target_label'],
            'reason' => $r['reason'],
            'result' => $r['result'],
            'ipAddress' => $r['ip_address'],
            'createdAt' => to_iso($r['created_at']),
        ];
    }
    send_json(200, ['auditLogs' => $out]);
}

function admin_report_validate_date(string $value, string $label): string
{
    $v = trim($value);
    if ($v === '') {
        return '';
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) {
        throw new ApiException(400, "{$label} must be a valid YYYY-MM-DD date.");
    }
    [$y, $m, $d] = array_map('intval', explode('-', $v));
    if ($y < 1900 || $y > 9999) {
        throw new ApiException(400, "{$label} must include a valid 4-digit year (1900–9999).");
    }
    if (!checkdate($m, $d, $y)) {
        throw new ApiException(400, "{$label} is not a valid calendar date.");
    }
    return $v;
}

function admin_report_filter_options(PDO $pdo): array
{
    $institutions = $pdo->query('SELECT id, name FROM institutions ORDER BY name ASC')->fetchAll();
    $companies = $pdo->query('SELECT id, name FROM companies ORDER BY name ASC')->fetchAll();
    return [
        'institutions' => array_map(static fn(array $r): array => ['id' => $r['id'], 'name' => $r['name']], $institutions),
        'companies' => array_map(static fn(array $r): array => ['id' => $r['id'], 'name' => $r['name']], $companies),
    ];
}

function admin_report_build_role_report(PDO $pdo, string $role): array
{
    $fromDate = admin_report_validate_date(request_query('fromDate'), 'From date');
    $toDate = admin_report_validate_date(request_query('toDate'), 'To date');
    if ($fromDate !== '' && $toDate !== '' && $fromDate > $toDate) {
        throw new ApiException(400, 'Start date cannot be later than end date.');
    }

    $status = normalize_text(request_query('status'));
    $institutionId = normalize_text(request_query('institutionId'));
    $companyId = normalize_text(request_query('companyId'));

    $allowedUserStatuses = ['', 'Active', 'Verified', 'Pending verification', 'Needs correction', 'Rejected', 'Deactivated', 'Restricted', 'Restricted / Inactive'];
    $allowedOrgStatuses = ['', 'Active', 'Verified', 'Pending verification', 'Needs correction', 'Rejected', 'Restricted / Inactive'];

    $isUserRole = in_array($role, ['student', 'faculty'], true);
    $allowedStatuses = $isUserRole ? $allowedUserStatuses : $allowedOrgStatuses;
    if (!in_array($status, $allowedStatuses, true)) {
        throw new ApiException(400, 'Select a valid status filter for the chosen role.');
    }

    $params = [];
    $where = [];
    if ($fromDate !== '') {
        $where[] = ($isUserRole ? 'u.created_at' : 't.created_at') . ' >= ?';
        $params[] = $fromDate . ' 00:00:00';
    }
    if ($toDate !== '') {
        $where[] = ($isUserRole ? 'u.created_at' : 't.created_at') . ' <= ?';
        $params[] = $toDate . ' 23:59:59';
    }

    if ($isUserRole) {
        $where[] = 'u.role = ?';
        $params[] = $role;
        if ($institutionId !== '') {
            $where[] = 'u.institution_id = ?';
            $params[] = $institutionId;
        }
        if ($status === 'Active') {
            $where[] = "u.is_active = 1 AND u.account_status = 'Active'";
        } elseif ($status === 'Restricted / Inactive') {
            $where[] = "(u.is_active = 0 OR u.account_status != 'Active')";
        } elseif (in_array($status, ['Deactivated', 'Restricted'], true)) {
            $where[] = 'u.account_status = ?';
            $params[] = $status;
        } elseif ($status !== '') {
            $where[] = 'u.verification_status = ?';
            $params[] = $status;
        }

        if ($role === 'student') {
            $sql = '
                SELECT u.id, u.full_name, u.account_status, u.is_active, u.verification_status,
                       u.last_reviewed_at, u.created_at, u.updated_at,
                       i.name AS organization_name,
                       sp.department, sp.program, sp.study_year
                FROM users u
                LEFT JOIN institutions i ON i.id = u.institution_id
                LEFT JOIN student_profiles sp ON sp.user_id = u.id
                WHERE ' . implode(' AND ', $where) . '
                ORDER BY u.created_at DESC
            ';
        } else {
            $sql = '
                SELECT u.id, u.full_name, u.account_status, u.is_active, u.verification_status,
                       u.last_reviewed_at, u.created_at, u.updated_at,
                       i.name AS organization_name,
                       fp.department, fp.designation
                FROM users u
                LEFT JOIN institutions i ON i.id = u.institution_id
                LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
                WHERE ' . implode(' AND ', $where) . '
                ORDER BY u.created_at DESC
            ';
        }
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
    } else {
        $table = $role === 'institution' ? 'institutions' : 'companies';
        $idCol = 't.id';
        if ($role === 'institution' && $institutionId !== '') {
            $where[] = "{$idCol} = ?";
            $params[] = $institutionId;
        }
        if ($role === 'company' && $companyId !== '') {
            $where[] = "{$idCol} = ?";
            $params[] = $companyId;
        }
        if ($status === 'Active') {
            $where[] = 't.is_active = 1';
        } elseif ($status === 'Restricted / Inactive') {
            $where[] = 't.is_active = 0';
        } elseif ($status !== '') {
            $where[] = 't.verification_status = ?';
            $params[] = $status;
        }

        $extraSelect = $role === 'institution'
            ? 't.city AS secondary_meta'
            : 't.industry AS secondary_meta, t.location AS tertiary_meta';
        $whereSql = count($where) > 0 ? ' WHERE ' . implode(' AND ', $where) : '';
        $sql = "
            SELECT t.id, t.name, t.verification_status, t.is_active,
                   t.last_reviewed_at, t.created_at, t.updated_at, {$extraSelect}
            FROM {$table} t
            {$whereSql}
            ORDER BY t.created_at DESC
        ";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
    }

    $total = count($rows);
    $activeCount = 0;
    $verifiedCount = 0;
    $pendingCount = 0;
    $needsCorrectionCount = 0;
    $rejectedCount = 0;
    $deactivatedCount = $isUserRole ? 0 : null;
    $restrictedCount = $isUserRole ? 0 : null;
    $inactiveCount = 0;

    $dailyRegistrations = [];
    $targetIds = [];
    $earliestRegistration = null;
    $latestRegistration = null;
    $latestReviewedAt = null;
    $records = [];

    foreach ($rows as $r) {
        $targetIds[] = $r['id'];
        $verStatus = (string)$r['verification_status'];
        if ($verStatus === 'Verified') $verifiedCount++;
        elseif ($verStatus === 'Pending verification') $pendingCount++;
        elseif ($verStatus === 'Needs correction') $needsCorrectionCount++;
        elseif ($verStatus === 'Rejected') $rejectedCount++;

        if ($isUserRole) {
            $acctStatus = (string)($r['account_status'] ?? 'Active');
            $isAct = (int)$r['is_active'] === 1 && $acctStatus === 'Active';
            if ($isAct) $activeCount++;
            else $inactiveCount++;
            if ($acctStatus === 'Deactivated') $deactivatedCount++;
            elseif ($acctStatus === 'Restricted') $restrictedCount++;
            $accountStateLabel = $isAct ? 'Active' : ($acctStatus !== 'Active' ? $acctStatus : 'Restricted / Inactive');
        } else {
            $isAct = (int)$r['is_active'] === 1;
            if ($isAct) $activeCount++;
            else $inactiveCount++;
            $accountStateLabel = $isAct ? 'Active' : 'Restricted / Inactive';
        }

        $createdRaw = $r['created_at'] ?? null;
        if ($createdRaw) {
            $createdIso = to_iso($createdRaw);
            if ($earliestRegistration === null || $createdRaw < $earliestRegistration['raw']) {
                $earliestRegistration = ['raw' => $createdRaw, 'iso' => $createdIso];
            }
            if ($latestRegistration === null || $createdRaw > $latestRegistration['raw']) {
                $latestRegistration = ['raw' => $createdRaw, 'iso' => $createdIso];
            }
            $dayKey = substr((string)$createdRaw, 0, 10);
            $dailyRegistrations[$dayKey] = ($dailyRegistrations[$dayKey] ?? 0) + 1;
        }

        $reviewedRaw = $r['last_reviewed_at'] ?? null;
        if ($reviewedRaw && ($latestReviewedAt === null || $reviewedRaw > $latestReviewedAt['raw'])) {
            $latestReviewedAt = ['raw' => $reviewedRaw, 'iso' => to_iso($reviewedRaw)];
        }

        if ($role === 'student') {
            $records[] = [
                'id' => $r['id'],
                'displayName' => ($r['full_name'] ?? '') !== '' ? $r['full_name'] : 'Student Account',
                'affiliation' => $r['organization_name'] ?: 'Not assigned',
                'detail' => trim(implode(' · ', array_filter([$r['department'] ?? '', $r['program'] ?? '', $r['study_year'] ?? '']))),
                'verificationStatus' => $verStatus,
                'accountState' => $accountStateLabel,
                'registeredAt' => to_iso($createdRaw),
                'lastReviewedAt' => $reviewedRaw ? to_iso($reviewedRaw) : null,
            ];
        } elseif ($role === 'faculty') {
            $records[] = [
                'id' => $r['id'],
                'displayName' => ($r['full_name'] ?? '') !== '' ? $r['full_name'] : 'Faculty Account',
                'affiliation' => $r['organization_name'] ?: 'Not assigned',
                'detail' => trim(implode(' · ', array_filter([$r['department'] ?? '', $r['designation'] ?? '']))),
                'verificationStatus' => $verStatus,
                'accountState' => $accountStateLabel,
                'registeredAt' => to_iso($createdRaw),
                'lastReviewedAt' => $reviewedRaw ? to_iso($reviewedRaw) : null,
            ];
        } elseif ($role === 'institution') {
            $records[] = [
                'id' => $r['id'],
                'displayName' => $r['name'],
                'affiliation' => ($r['secondary_meta'] ?? '') !== '' ? $r['secondary_meta'] : 'City not specified',
                'detail' => '',
                'verificationStatus' => $verStatus,
                'accountState' => $accountStateLabel,
                'registeredAt' => to_iso($createdRaw),
                'lastReviewedAt' => $reviewedRaw ? to_iso($reviewedRaw) : null,
            ];
        } else {
            $records[] = [
                'id' => $r['id'],
                'displayName' => $r['name'],
                'affiliation' => trim(implode(' · ', array_filter([$r['secondary_meta'] ?? '', $r['tertiary_meta'] ?? '']))) ?: 'Details not specified',
                'detail' => '',
                'verificationStatus' => $verStatus,
                'accountState' => $accountStateLabel,
                'registeredAt' => to_iso($createdRaw),
                'lastReviewedAt' => $reviewedRaw ? to_iso($reviewedRaw) : null,
            ];
        }
    }

    krsort($dailyRegistrations);
    $registrationTrend = [];
    foreach (array_slice($dailyRegistrations, 0, 30, true) as $dateKey => $cnt) {
        $registrationTrend[] = ['date' => $dateKey, 'count' => $cnt];
    }

    // Status-change timeline strictly scoped to the matched IDs of this role
    $statusChanges = [];
    if (count($targetIds) > 0) {
        $placeholders = implode(',', array_fill(0, count($targetIds), '?'));
        $vhTargetType = match ($role) {
            'institution' => 'institute',
            'company' => 'company',
            default => $role,
        };
        $vhParams = array_merge([$vhTargetType], $targetIds);
        $vhWhere = "target_type = ? AND target_id IN ({$placeholders})";
        if ($fromDate !== '') {
            $vhWhere .= ' AND created_at >= ?';
            $vhParams[] = $fromDate . ' 00:00:00';
        }
        if ($toDate !== '') {
            $vhWhere .= ' AND created_at <= ?';
            $vhParams[] = $toDate . ' 23:59:59';
        }
        $vhStmt = $pdo->prepare("
            SELECT target_name AS targetName, outcome AS statusLabel, decided_by_role AS actorRole, created_at AS changedAt
            FROM verification_history
            WHERE {$vhWhere}
            ORDER BY created_at DESC
            LIMIT 20
        ");
        $vhStmt->execute($vhParams);
        foreach ($vhStmt->fetchAll() as $vh) {
            $statusChanges[] = [
                'source' => 'Verification review',
                'targetName' => $vh['targetName'],
                'statusLabel' => $vh['statusLabel'],
                'actorRole' => $vh['actorRole'],
                'changedAt' => to_iso($vh['changedAt']),
            ];
        }

        $auditTargetType = match ($role) {
            'institution' => 'institute',
            'company' => 'company',
            default => 'user',
        };
        $audParams = array_merge([$auditTargetType], $targetIds);
        $audWhere = "target_type = ? AND target_id IN ({$placeholders}) AND (action LIKE '%.restrict' OR action LIKE '%.deactivate' OR action LIKE '%.restore' OR action LIKE '%.activate')";
        if ($fromDate !== '') {
            $audWhere .= ' AND created_at >= ?';
            $audParams[] = $fromDate . ' 00:00:00';
        }
        if ($toDate !== '') {
            $audWhere .= ' AND created_at <= ?';
            $audParams[] = $toDate . ' 23:59:59';
        }
        $audStmt = $pdo->prepare("
            SELECT target_label AS targetName, action AS statusLabel, actor_role AS actorRole, created_at AS changedAt
            FROM audit_logs
            WHERE {$audWhere}
            ORDER BY created_at DESC
            LIMIT 20
        ");
        $audStmt->execute($audParams);
        foreach ($audStmt->fetchAll() as $al) {
            $statusChanges[] = [
                'source' => 'Access governance',
                'targetName' => $al['targetName'] ?: 'Account record',
                'statusLabel' => $al['statusLabel'],
                'actorRole' => $al['actorRole'] ?: 'admin',
                'changedAt' => to_iso($al['changedAt']),
            ];
        }

        usort($statusChanges, static fn(array $a, array $b): int => strcmp((string)$b['changedAt'], (string)$a['changedAt']));
        $statusChanges = array_slice($statusChanges, 0, 20);
    }

    $missingFields = [];
    if (!$isUserRole) {
        $orgTable = $role === 'institution' ? 'institutions' : 'companies';
        $missingFields[] = "The {$orgTable} table does not have a separate account_status enum distinguishing Deactivated vs. Restricted accounts; only the active/inactive flag (is_active) is stored.";
    }
    if ($total > 0 && $latestReviewedAt === null) {
        $missingFields[] = 'last_reviewed_at is null on matching records (no verification review timestamp has been recorded for these rows yet).';
    }
    if ($total > 0 && count($statusChanges) === 0) {
        $missingFields[] = 'No status-change history entries exist in verification_history or access-change audit_logs for the selected scope.';
    }

    $periodLabel = ($fromDate === '' && $toDate === '')
        ? 'All recorded time'
        : (($fromDate ?: 'Start') . ' to ' . ($toDate ?: 'Present'));

    $roleLabels = [
        'student' => 'Students',
        'faculty' => 'Faculty',
        'institution' => 'Institutions',
        'company' => 'Companies',
    ];

    $filterSummary = [
        'fromDate' => $fromDate,
        'toDate' => $toDate,
        'periodLabel' => $periodLabel,
        'status' => $status ?: 'All statuses',
    ];
    if ($isUserRole || $role === 'institution') {
        $instLabel = 'All institutions';
        if ($institutionId !== '') {
            $iLookup = $pdo->prepare('SELECT name FROM institutions WHERE id = ? LIMIT 1');
            $iLookup->execute([$institutionId]);
            $instLabel = (string)($iLookup->fetchColumn() ?: $institutionId);
        }
        $filterSummary['institutionId'] = $institutionId;
        $filterSummary['institutionLabel'] = $instLabel;
    }
    if ($role === 'company') {
        $cmpLabel = 'All companies';
        if ($companyId !== '') {
            $cLookup = $pdo->prepare('SELECT name FROM companies WHERE id = ? LIMIT 1');
            $cLookup->execute([$companyId]);
            $cmpLabel = (string)($cLookup->fetchColumn() ?: $companyId);
        }
        $filterSummary['companyId'] = $companyId;
        $filterSummary['companyLabel'] = $cmpLabel;
    }

    return [
        'role' => $role,
        'roleLabel' => $roleLabels[$role],
        'generatedAt' => gmdate('c'),
        'filters' => $filterSummary,
        'summary' => [
            'totalRegistered' => $total,
            'active' => $activeCount,
            'pendingVerification' => $pendingCount,
            'verified' => $verifiedCount,
            'needsCorrection' => $needsCorrectionCount,
            'rejected' => $rejectedCount,
            'deactivated' => $deactivatedCount,
            'restricted' => $restrictedCount,
            'inactiveOrRestricted' => $inactiveCount,
        ],
        'dates' => [
            'earliestRegistrationAt' => $earliestRegistration['iso'] ?? null,
            'latestRegistrationAt' => $latestRegistration['iso'] ?? null,
            'latestReviewedAt' => $latestReviewedAt['iso'] ?? null,
            'registrationTrend' => $registrationTrend,
            'statusChanges' => $statusChanges,
        ],
        'missingFields' => $missingFields,
        'records' => $records,
    ];
}

function admin_reports(): never
{
    require_role('admin', false, false);
    $pdo = db();
    $role = strtolower(normalize_text(request_query('role')));

    if ($role === '') {
        send_json(200, [
            'filterOptions' => admin_report_filter_options($pdo),
            'roles' => ['student', 'faculty', 'institution', 'company'],
        ]);
    }

    if (!in_array($role, ['student', 'faculty', 'institution', 'company'], true)) {
        throw new ApiException(400, 'Select a valid report role: student, faculty, institution, or company.');
    }

    $report = admin_report_build_role_report($pdo, $role);
    send_json(200, [
        'report' => $report,
        'filterOptions' => admin_report_filter_options($pdo),
    ]);
}
