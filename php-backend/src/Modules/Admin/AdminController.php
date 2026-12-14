<?php

declare(strict_types=1);

namespace Portal\Modules\Admin;

use PDO;
use Portal\Core\AuditLogger;
use Portal\Core\Auth;
use Portal\Core\Database;
use Portal\Core\HttpException;
use Portal\Core\NotificationService;
use Portal\Core\Request;
use Portal\Core\Response;
use Portal\Core\Validator;
use Portal\Modules\Shared\OpportunityEvaluator;

final class AdminController
{
    private const ROLE_PERMISSIONS = [
        'student' => [
            'code' => 'student',
            'name' => 'Student',
            'description' => 'Student building skills, certificates, applications, and portfolio',
            'permissions' => ['student.manage_portfolio'],
        ],
        'faculty' => [
            'code' => 'faculty',
            'name' => 'Faculty Member',
            'description' => 'Faculty exploring approved programs and industry collaborations',
            'permissions' => ['faculty.manage_collaborations'],
        ],
        'company' => [
            'code' => 'company',
            'name' => 'Company Recruiter',
            'description' => 'Industry partner submitting opportunities, training, and events',
            'permissions' => ['company.submit_posts'],
        ],
        'institution' => [
            'code' => 'institution',
            'name' => 'Institution Staff',
            'description' => 'Academic institution verifying affiliations and routing approved offerings',
            'permissions' => ['institute.verify_members', 'institute.review_posts'],
        ],
        'admin' => [
            'code' => 'admin',
            'name' => 'Platform Admin',
            'description' => 'Authorized platform administrator managing verification, governance, and audit logs',
            'permissions' => ['auth.verify_institutes_companies', 'admin.manage_governance'],
        ],
    ];

    private const PERMISSION_DESCRIPTIONS = [
        'auth.verify_institutes_companies' => 'Verify or restrict institution and company accounts',
        'institute.verify_members' => 'Verify affiliated student and faculty accounts',
        'institute.review_posts' => 'Approve, return, or reject company opportunities and training',
        'company.submit_posts' => 'Submit opportunities and training programs to institutions',
        'student.manage_portfolio' => 'Manage student profile, certificates, applications, and portfolio',
        'faculty.manage_collaborations' => 'Initiate and respond to faculty-company collaborations',
        'admin.manage_governance' => 'View centralized summaries, manage access states, and view audit logs',
    ];

    private static function requireAdminPassword(array $admin, string $confirmPassword, PDO $pdo, string $action, string $targetType, ?string $targetId, ?string $ip): void
    {
        if ($confirmPassword === '' || !Auth::verifyCurrentPassword($admin['id'], $confirmPassword)) {
            AuditLogger::log($pdo, $admin['id'], 'admin', $action . '_denied', $targetType, $targetId, 'Re-authentication failed', null, $ip);
            throw new HttpException(403, 'Re-authentication with your current administrator password is required for this sensitive action.');
        }
    }

    private static function calcRate(int $num, int $den, string $formula, string $period): array
    {
        if ($den <= 0) {
            return [
                'numerator' => 0,
                'denominator' => 0,
                'value' => 'Not enough data',
                'percentage' => null,
                'formula' => $formula,
                'period' => $period,
            ];
        }
        $pct = round(($num / $den) * 1000) / 10;
        return [
            'numerator' => $num,
            'denominator' => $den,
            'value' => "{$pct}% ({$num}/{$den})",
            'percentage' => $pct,
            'formula' => $formula,
            'period' => $period,
        ];
    }

    private static function projectUser(PDO $pdo, array $u): array
    {
        $roleDef = self::ROLE_PERMISSIONS[$u['role']] ?? ['code' => $u['role'], 'name' => $u['role'], 'permissions' => []];
        $orgType = null;
        $orgId = null;
        $orgName = '';
        $dept = null;
        $desig = null;
        $program = null;
        $studyYear = null;
        $verifiedContact = $u['email'];

        if ($u['role'] === 'student') {
            $st = $pdo->prepare('SELECT sp.institution_id, sp.department, sp.program, sp.study_year, i.name AS inst_name FROM student_profiles sp INNER JOIN institutes i ON i.id = sp.institution_id WHERE sp.user_id = ? LIMIT 1');
            $st->execute([$u['id']]);
            if ($row = $st->fetch()) {
                $orgType = 'institute';
                $orgId = $row['institution_id'];
                $orgName = $row['inst_name'];
                $dept = $row['department'];
                $program = $row['program'];
                $studyYear = $row['study_year'];
            }
            if ($u['verification_status'] === 'Verified' && !empty($u['phone'])) {
                $verifiedContact = $u['phone'];
            }
        } elseif ($u['role'] === 'faculty') {
            $st = $pdo->prepare('SELECT fp.institution_id, fp.department, fp.designation, i.name AS inst_name FROM faculty_profiles fp INNER JOIN institutes i ON i.id = fp.institution_id WHERE fp.user_id = ? LIMIT 1');
            $st->execute([$u['id']]);
            if ($row = $st->fetch()) {
                $orgType = 'institute';
                $orgId = $row['institution_id'];
                $orgName = $row['inst_name'];
                $dept = $row['department'];
                $desig = $row['designation'];
            }
        } elseif ($u['role'] === 'institution') {
            $st = $pdo->prepare('SELECT isf.institution_id, isf.staff_designation, i.name AS inst_name FROM institution_staff isf INNER JOIN institutes i ON i.id = isf.institution_id WHERE isf.user_id = ? LIMIT 1');
            $st->execute([$u['id']]);
            if ($row = $st->fetch()) {
                $orgType = 'institute';
                $orgId = $row['institution_id'];
                $orgName = $row['inst_name'];
                $desig = $row['staff_designation'];
            }
        } elseif ($u['role'] === 'company') {
            $st = $pdo->prepare('SELECT cr.company_id, cr.recruiter_role, cr.recruiter_phone, c.name AS comp_name FROM company_recruiters cr INNER JOIN companies c ON c.id = cr.company_id WHERE cr.user_id = ? LIMIT 1');
            $st->execute([$u['id']]);
            if ($row = $st->fetch()) {
                $orgType = 'company';
                $orgId = $row['company_id'];
                $orgName = $row['comp_name'];
                $desig = $row['recruiter_role'];
                if ($u['verification_status'] === 'Verified' && !empty($row['recruiter_phone'])) {
                    $verifiedContact = $row['recruiter_phone'];
                }
            }
        }

        $histStmt = $pdo->prepare(
            "SELECT id, actor_user_id AS actorUserId, actor_role AS actorRole, action, target_type AS targetType,
                    target_id AS targetId, reason, metadata_json AS metadata, created_at AS createdAt
             FROM audit_logs WHERE target_type = 'user' AND target_id = ? ORDER BY id DESC LIMIT 15"
        );
        $histStmt->execute([$u['id']]);
        $actionHistory = $histStmt->fetchAll() ?: [];

        $vhStmt = $pdo->prepare(
            'SELECT id, target_type AS targetType, target_name AS targetName, outcome, reason, decided_by_name AS decidedByName, decided_at AS decidedAt
             FROM verification_history WHERE target_user_id = ? OR target_id = ? ORDER BY decided_at DESC LIMIT 10'
        );
        $vhStmt->execute([$u['id'], $u['id']]);

        $isActive = (int)$u['is_active'] === 1;
        return [
            'id' => $u['id'],
            'role' => $u['role'],
            'roleName' => $roleDef['name'],
            'permissions' => $roleDef['permissions'],
            'availableRolePermissions' => $roleDef['permissions'],
            'fullName' => $u['full_name'] ?: $u['email'],
            'email' => $u['email'],
            'verifiedContact' => $verifiedContact,
            'organizationType' => $orgType,
            'organizationId' => $orgId,
            'organizationName' => $orgName,
            'department' => $dept,
            'designation' => $desig,
            'program' => $program,
            'studyYear' => $studyYear,
            'verificationStatus' => $u['verification_status'],
            'isActive' => $isActive,
            'accountState' => $isActive ? 'Active' : 'Restricted / Inactive',
            'restrictedReason' => $u['restricted_reason'] ?? null,
            'lastReviewedAt' => $u['last_reviewed_at'] ?? null,
            'createdAt' => $u['created_at'],
            'actionHistory' => $actionHistory,
            'verificationHistory' => $vhStmt->fetchAll() ?: [],
        ];
    }

    public static function verificationQueue(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();

        $instRows = $pdo->query(
            "SELECT i.*, u.id AS staff_user_id
             FROM institutes i
             LEFT JOIN users u ON u.id = i.created_by_user_id
             WHERE i.verification_status IN ('Pending verification','Needs correction')
             ORDER BY i.created_at ASC"
        )->fetchAll() ?: [];

        $compRows = $pdo->query(
            "SELECT c.*, cr.recruiter_name, cr.recruiter_role, cr.recruiter_phone, u.id AS recruiter_user_id
             FROM companies c
             LEFT JOIN users u ON u.id = c.created_by_user_id
             LEFT JOIN company_recruiters cr ON cr.user_id = u.id
             WHERE c.verification_status IN ('Pending verification','Needs correction')
             ORDER BY c.created_at ASC"
        )->fetchAll() ?: [];

        $queue = [];
        foreach ($instRows as $i) {
            $queue[] = [
                'targetType' => 'institute',
                'targetId' => $i['id'],
                'targetUserId' => $i['staff_user_id'],
                'name' => $i['name'],
                'officialEmail' => $i['official_email'],
                'verificationStatus' => $i['verification_status'],
                'createdAt' => $i['created_at'],
            ];
        }
        foreach ($compRows as $c) {
            $queue[] = [
                'targetType' => 'company',
                'targetId' => $c['id'],
                'targetUserId' => $c['recruiter_user_id'],
                'name' => $c['name'],
                'officialEmail' => $c['official_email'],
                'businessDetails' => $c['business_details'],
                'recruiterName' => $c['recruiter_name'] ?? '',
                'recruiterRole' => $c['recruiter_role'] ?? '',
                'recruiterPhone' => $c['recruiter_phone'] ?? '',
                'verificationStatus' => $c['verification_status'],
                'createdAt' => $c['created_at'],
            ];
        }

        $hist = $pdo->query(
            "SELECT target_type AS targetType, target_name AS targetName, outcome, reason, decided_by_name AS decidedByName, decided_at AS decidedAt
             FROM verification_history
             WHERE target_type IN ('institute','company')
             ORDER BY decided_at DESC LIMIT 25"
        )->fetchAll() ?: [];

        Response::json(200, ['queue' => $queue, 'history' => $hist]);
    }

    public static function verifyOrg(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $body = $request->json();
        $targetType = strtolower(Validator::normalizeText($body['targetType'] ?? ''));
        $targetId = Validator::normalizeText($body['targetId'] ?? '');
        $outcome = Validator::normalizeText($body['outcome'] ?? '');
        $reason = Validator::normalizeText($body['reason'] ?? '');

        if (!in_array($targetType, ['institute', 'company'], true) || $targetId === '') {
            Response::error(400, 'Select a valid institute or company record.');
        }
        if (!in_array($outcome, ['Verified', 'Needs correction', 'Rejected'], true)) {
            Response::error(400, 'Select a valid verification decision.');
        }
        if ($outcome !== 'Verified' && mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) when requesting correction or rejecting.');
        }
        if (array_key_exists('confirmPassword', $body)) {
            $cpw = (string)$body['confirmPassword'];
            if ($cpw === '' || !Auth::verifyCurrentPassword($admin['id'], $cpw)) {
                Response::error(403, 'Administrator password confirmation failed. Re-enter your current password.');
            }
        }

        Database::transaction(static function (PDO $db) use ($targetType, $targetId, $outcome, $reason, $admin, $request): void {
            if ($targetType === 'institute') {
                $stmt = $db->prepare('SELECT * FROM institutes WHERE id = ? LIMIT 1 FOR UPDATE');
                $stmt->execute([$targetId]);
                $inst = $stmt->fetch();
                if (!$inst) throw new HttpException(404, 'Institution record not found.');

                $db->prepare('UPDATE institutes SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
                   ->execute([$outcome, $admin['id'], $targetId]);
                $db->prepare(
                    "UPDATE users SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ?
                     WHERE id IN (SELECT user_id FROM institution_staff WHERE institution_id = ?)"
                )->execute([$outcome, $admin['id'], $targetId]);

                $finalReason = $reason !== '' ? $reason : 'Approved by Platform Admin';
                $db->prepare(
                    'INSERT INTO verification_history (id, target_type, target_id, target_user_id, target_name, outcome, reason, decided_by_user_id, decided_by_name, decided_by_role)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
                )->execute([Validator::generateId('vh'), 'institute', $targetId, $inst['created_by_user_id'], $inst['name'], $outcome, $finalReason, $admin['id'], $admin['fullName'] ?: $admin['email'], 'admin']);

                if (!empty($inst['created_by_user_id'])) {
                    NotificationService::notify($db, $inst['created_by_user_id'], 'verification', "Institution verification: {$outcome}", $finalReason, 'institute', 'overview', $targetId);
                }
                AuditLogger::log($db, $admin['id'], 'admin', 'institute.verified', 'institute', $targetId, $finalReason, ['outcome' => $outcome], $request->ip);
                return;
            }

            $stmt = $db->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$targetId]);
            $comp = $stmt->fetch();
            if (!$comp) throw new HttpException(404, 'Company record not found.');

            $db->prepare('UPDATE companies SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
               ->execute([$outcome, $admin['id'], $targetId]);
            $db->prepare(
                "UPDATE users SET verification_status = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ?
                 WHERE id IN (SELECT user_id FROM company_recruiters WHERE company_id = ?)"
            )->execute([$outcome, $admin['id'], $targetId]);

            $finalReason = $reason !== '' ? $reason : 'Approved by Platform Admin';
            $db->prepare(
                'INSERT INTO verification_history (id, target_type, target_id, target_user_id, target_name, outcome, reason, decided_by_user_id, decided_by_name, decided_by_role)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([Validator::generateId('vh'), 'company', $targetId, $comp['created_by_user_id'], $comp['name'], $outcome, $finalReason, $admin['id'], $admin['fullName'] ?: $admin['email'], 'admin']);

            if (!empty($comp['created_by_user_id'])) {
                NotificationService::notify($db, $comp['created_by_user_id'], 'verification', "Company verification: {$outcome}", $finalReason, 'company', 'overview', $targetId);
            }
            AuditLogger::log($db, $admin['id'], 'admin', 'company.verified', 'company', $targetId, $finalReason, ['outcome' => $outcome], $request->ip);
        });

        Response::json(200, ['ok' => true, 'outcome' => $outcome, 'targetId' => $targetId]);
    }

    public static function overview(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $pdo = Database::connection();

        $totalUsers = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        $activeUsers = (int)$pdo->query('SELECT COUNT(*) FROM users WHERE is_active = 1')->fetchColumn();
        $restrictedUsers = (int)$pdo->query('SELECT COUNT(*) FROM users WHERE is_active = 0')->fetchColumn();
        $totalInsts = (int)$pdo->query('SELECT COUNT(*) FROM institutes')->fetchColumn();
        $verifiedInsts = (int)$pdo->query("SELECT COUNT(*) FROM institutes WHERE verification_status = 'Verified'")->fetchColumn();
        $pendingInsts = (int)$pdo->query("SELECT COUNT(*) FROM institutes WHERE verification_status IN ('Pending verification','Needs correction')")->fetchColumn();
        $totalComps = (int)$pdo->query('SELECT COUNT(*) FROM companies')->fetchColumn();
        $verifiedComps = (int)$pdo->query("SELECT COUNT(*) FROM companies WHERE verification_status = 'Verified'")->fetchColumn();
        $pendingComps = (int)$pdo->query("SELECT COUNT(*) FROM companies WHERE verification_status IN ('Pending verification','Needs correction')")->fetchColumn();
        $totalOpps = (int)$pdo->query('SELECT COUNT(*) FROM opportunities')->fetchColumn();
        $pendingOppReviews = (int)$pdo->query("SELECT COUNT(*) FROM opportunities WHERE institution_approval_status = 'Pending'")->fetchColumn();
        $activePubOpps = (int)$pdo->query("SELECT COUNT(*) FROM opportunities WHERE institution_approval_status = 'Approved' AND status = 'Active' AND (deadline IS NULL OR deadline >= UTC_DATE())")->fetchColumn();
        $totalApps = (int)$pdo->query('SELECT COUNT(*) FROM applications')->fetchColumn();
        $totalInterns = (int)$pdo->query('SELECT COUNT(*) FROM internships')->fetchColumn();
        $totalTrainings = (int)$pdo->query('SELECT COUNT(*) FROM trainings')->fetchColumn();
        $totalEvents = (int)$pdo->query('SELECT COUNT(*) FROM event_requests')->fetchColumn();
        $totalCollabs = (int)$pdo->query('SELECT COUNT(*) FROM faculty_collaborations')->fetchColumn();
        $failedAdmin = (int)$pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action = 'auth.login_failed' AND actor_role = 'admin'")->fetchColumn();

        $notifStmt = $pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0');
        $notifStmt->execute([$admin['id']]);
        $unread = (int)$notifStmt->fetchColumn() + (($pendingInsts + $pendingComps) > 0 ? 1 : 0);

        $pendingInstRows = $pdo->query("SELECT id, name, official_email AS officialEmail, verification_status AS verificationStatus, is_active AS isActive, created_at AS createdAt FROM institutes WHERE verification_status IN ('Pending verification','Needs correction') ORDER BY created_at ASC LIMIT 25")->fetchAll() ?: [];
        $pendingCompRows = $pdo->query("SELECT id, name, official_email AS officialEmail, verification_status AS verificationStatus, is_active AS isActive, created_at AS createdAt FROM companies WHERE verification_status IN ('Pending verification','Needs correction') ORDER BY created_at ASC LIMIT 25")->fetchAll() ?: [];
        $restrictedRows = $pdo->query('SELECT * FROM users WHERE is_active = 0 ORDER BY created_at DESC LIMIT 10')->fetchAll() ?: [];
        $restrictedProjected = array_map(static fn(array $r) => self::projectUser($pdo, $r), $restrictedRows);

        $failedRows = $pdo->query("SELECT id, actor_user_id AS actorUserId, actor_role AS actorRole, action, target_id AS targetId, reason, ip_address AS ipAddress, created_at AS createdAt FROM audit_logs WHERE action = 'auth.login_failed' AND actor_role = 'admin' ORDER BY id DESC LIMIT 10")->fetchAll() ?: [];
        $recentAudits = $pdo->query('SELECT id, actor_user_id AS actorUserId, actor_role AS actorRole, action, target_type AS targetType, target_id AS targetId, reason, ip_address AS ipAddress, created_at AS createdAt FROM audit_logs ORDER BY id DESC LIMIT 12')->fetchAll() ?: [];

        Response::json(200, [
            'summary' => [
                'period' => 'All recorded platform data (live)',
                'totalUsers' => $totalUsers,
                'activeUsers' => $activeUsers,
                'restrictedUsers' => $restrictedUsers,
                'pendingOrgVerifications' => $pendingInsts + $pendingComps,
                'totalInstitutes' => $totalInsts,
                'verifiedInstitutes' => $verifiedInsts,
                'totalCompanies' => $totalComps,
                'verifiedCompanies' => $verifiedComps,
                'totalOpportunities' => $totalOpps,
                'pendingOpportunityReviews' => $pendingOppReviews,
                'activePublishedOpportunities' => $activePubOpps,
                'totalApplications' => $totalApps,
                'totalInternships' => $totalInterns,
                'totalTrainings' => $totalTrainings,
                'totalEvents' => $totalEvents,
                'totalCollaborations' => $totalCollabs,
                'failedAdminSignIns' => $failedAdmin,
                'unreadNotifications' => $unread,
            ],
            'attentionItems' => [
                'pendingInstitutes' => $pendingInstRows,
                'pendingCompanies' => $pendingCompRows,
                'restrictedAccounts' => $restrictedProjected,
                'failedAdminSignIns' => $failedRows,
            ],
            'recentSecurityEvents' => $recentAudits,
            'rolesModel' => array_values(self::ROLE_PERMISSIONS),
            'permissionDescriptions' => self::PERMISSION_DESCRIPTIONS,
            'unreadNotifications' => $unread,
        ]);
    }

    public static function users(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();

        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $role = strtolower(trim((string)($request->query['role'] ?? '')));
        $state = strtolower(trim((string)($request->query['state'] ?? '')));
        $ver = strtolower(trim((string)($request->query['verification'] ?? '')));
        $org = strtolower(trim((string)($request->query['org'] ?? '')));

        $rows = $pdo->query('SELECT * FROM users ORDER BY created_at DESC LIMIT 200')->fetchAll() ?: [];
        $projected = [];
        foreach ($rows as $r) {
            $u = self::projectUser($pdo, $r);
            if ($role !== '' && strtolower($u['role']) !== $role) continue;
            if ($state === 'active' && !$u['isActive']) continue;
            if ($state === 'restricted' && $u['isActive']) continue;
            if ($ver !== '' && strtolower($u['verificationStatus']) !== $ver) continue;
            if ($org !== '' && !str_contains(strtolower((string)$u['organizationName']), $org) && $u['organizationId'] !== $org) continue;
            if ($q !== '') {
                $hay = strtolower(implode(' ', [$u['fullName'], $u['email'], $u['verifiedContact'], $u['organizationName'], $u['roleName'], $u['department'] ?? '', $u['id']]));
                if (!str_contains($hay, $q)) continue;
            }
            $projected[] = $u;
        }

        Response::json(200, [
            'users' => $projected,
            'rolesModel' => array_values(self::ROLE_PERMISSIONS),
            'permissionDescriptions' => self::PERMISSION_DESCRIPTIONS,
        ]);
    }

    public static function manageUserAccess(Request $request, string $targetUserId): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');
        $confirmPassword = (string)($body['confirmPassword'] ?? '');

        if (!in_array($action, ['activate', 'deactivate', 'restrict', 'restore'], true)) {
            Response::error(400, 'Select activate, deactivate, restrict, or restore.');
        }
        if (mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) for this privileged access change.');
        }
        $pdo = Database::connection();
        self::requireAdminPassword($admin, $confirmPassword, $pdo, "user.{$action}", 'user', $targetUserId, $request->ip);

        if ($targetUserId === $admin['id'] && in_array($action, ['deactivate', 'restrict'], true)) {
            Response::error(400, 'You cannot deactivate or restrict your own active administrator account.');
        }

        $isActive = in_array($action, ['activate', 'restore'], true) ? 1 : 0;
        Database::transaction(static function (PDO $db) use ($targetUserId, $isActive, $action, $reason, $admin, $request): void {
            $uStmt = $db->prepare('SELECT * FROM users WHERE id = ? LIMIT 1 FOR UPDATE');
            $uStmt->execute([$targetUserId]);
            $target = $uStmt->fetch();
            if (!$target) throw new HttpException(404, 'User not found.');

            $db->prepare('UPDATE users SET is_active = ?, restricted_reason = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
               ->execute([$isActive, $isActive === 0 ? $reason : null, $admin['id'], $targetUserId]);

            if ($isActive === 0) {
                $db->prepare('DELETE FROM portal_sessions WHERE user_id = ?')->execute([$targetUserId]);
            }

            NotificationService::notify($db, $targetUserId, 'account_access', "Account access updated: {$action}", $reason, $target['role'], 'overview', $targetUserId);
            AuditLogger::log($db, $admin['id'], 'admin', "user.{$action}", 'user', $targetUserId, $reason, ['isActive' => $isActive === 1], $request->ip);
        });

        $updated = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $updated->execute([$targetUserId]);
        $row = $updated->fetch();

        $pastMap = ['activate' => 'activated', 'deactivate' => 'deactivated', 'restrict' => 'restricted', 'restore' => 'restored'];
        $past = $pastMap[$action] ?? ($action . 'ed');
        Response::json(200, [
            'message' => "User account {$past}.",
            'userId' => $targetUserId,
            'isActive' => $isActive === 1,
            'user' => $row ? self::projectUser($pdo, $row) : null,
        ]);
    }

    public static function manageUserRole(Request $request, string $targetUserId): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $body = $request->json();
        $requestedRole = strtolower(Validator::normalizeText($body['role'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');
        $confirmPassword = (string)($body['confirmPassword'] ?? '');

        if (mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) for role or permission changes.');
        }

        $pdo = Database::connection();
        self::requireAdminPassword($admin, $confirmPassword, $pdo, 'user.role_change', 'user', $targetUserId, $request->ip);

        $stmt = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$targetUserId]);
        $target = $stmt->fetch();
        if (!$target) {
            Response::error(404, 'User account not found.');
        }

        if ($requestedRole !== '' && $requestedRole !== $target['role']) {
            if ($requestedRole === 'admin') {
                AuditLogger::log($pdo, $admin['id'], 'admin', 'user.privilege_escalation_blocked', 'user', $targetUserId, $reason, ['attemptedRole' => $requestedRole], $request->ip);
                Response::error(403, 'Privilege escalation to Platform Admin is not permitted through the web interface.');
            }
            if (!isset(self::ROLE_PERMISSIONS[$requestedRole])) {
                Response::error(400, 'Select a valid configured role.');
            }
            if ($target['role'] === 'admin') {
                Response::error(403, 'Platform Admin role assignments cannot be altered through this control.');
            }
            Response::error(400, "Role transition from '{$target['role']}' to '{$requestedRole}' requires dedicated affiliation profile migration and is restricted to prevent data corruption.");
        }

        AuditLogger::log($pdo, $admin['id'], 'admin', 'user.role_permissions_reviewed', 'user', $targetUserId, $reason, ['role' => $target['role'], 'permissions' => self::ROLE_PERMISSIONS[$target['role']]['permissions'] ?? []], $request->ip);
        Response::json(200, ['message' => 'Role and permission scope verified and logged.', 'user' => self::projectUser($pdo, $target)]);
    }

    public static function institutions(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $ver = strtolower(trim((string)($request->query['verification'] ?? '')));
        $state = strtolower(trim((string)($request->query['state'] ?? '')));

        $rows = $pdo->query('SELECT * FROM institutes ORDER BY created_at DESC LIMIT 200')->fetchAll() ?: [];
        $list = [];
        foreach ($rows as $i) {
            $isActive = (int)$i['is_active'] === 1;
            if ($ver !== '' && strtolower($i['verification_status']) !== $ver) continue;
            if ($state === 'active' && !$isActive) continue;
            if ($state === 'restricted' && $isActive) continue;
            if ($q !== '') {
                $hay = strtolower(implode(' ', [$i['name'], $i['official_email'], $i['city'] ?? '', $i['id']]));
                if (!str_contains($hay, $q)) continue;
            }
            $list[] = [
                'id' => $i['id'],
                'name' => $i['name'],
                'officialEmail' => $i['official_email'],
                'officeContact' => $i['office_contact'] ?? '',
                'website' => $i['website'] ?? '',
                'city' => $i['city'] ?? '',
                'verificationStatus' => $i['verification_status'],
                'isActive' => $isActive,
                'lastReviewedAt' => $i['last_reviewed_at'] ?? null,
                'createdAt' => $i['created_at'],
                'counts' => self::institutionCounts($pdo, $i['id']),
            ];
        }
        Response::json(200, ['institutions' => $list]);
    }

    private static function institutionCounts(PDO $pdo, string $instId): array
    {
        $q1 = $pdo->prepare('SELECT COUNT(*) FROM institution_staff WHERE institution_id = ?'); $q1->execute([$instId]);
        $q2 = $pdo->prepare('SELECT COUNT(*) FROM student_profiles WHERE institution_id = ?'); $q2->execute([$instId]);
        $q3 = $pdo->prepare('SELECT COUNT(*) FROM faculty_profiles WHERE institution_id = ?'); $q3->execute([$instId]);
        $q4 = $pdo->prepare('SELECT COUNT(*) FROM opportunities WHERE institution_id = ?'); $q4->execute([$instId]);
        $q5 = $pdo->prepare('SELECT COUNT(*) FROM trainings WHERE institution_id = ?'); $q5->execute([$instId]);
        $q6 = $pdo->prepare('SELECT COUNT(*) FROM applications WHERE institution_id = ?'); $q6->execute([$instId]);
        $q7 = $pdo->prepare('SELECT COUNT(*) FROM event_requests WHERE institution_id = ?'); $q7->execute([$instId]);
        $q8 = $pdo->prepare('SELECT COUNT(*) FROM faculty_collaborations WHERE institution_id = ?'); $q8->execute([$instId]);
        return [
            'staff' => (int)$q1->fetchColumn(),
            'students' => (int)$q2->fetchColumn(),
            'faculty' => (int)$q3->fetchColumn(),
            'opportunities' => (int)$q4->fetchColumn(),
            'trainings' => (int)$q5->fetchColumn(),
            'applications' => (int)$q6->fetchColumn(),
            'events' => (int)$q7->fetchColumn(),
            'collaborations' => (int)$q8->fetchColumn(),
        ];
    }

    public static function institutionDetail(Request $request, string $instId): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM institutes WHERE id = ? LIMIT 1');
        $stmt->execute([$instId]);
        $inst = $stmt->fetch();
        if (!$inst) Response::error(404, 'Institution record not found.');

        $uStmt = $pdo->prepare(
            "SELECT u.* FROM users u
             WHERE u.id IN (
               SELECT user_id FROM institution_staff WHERE institution_id = ?
               UNION SELECT user_id FROM student_profiles WHERE institution_id = ?
               UNION SELECT user_id FROM faculty_profiles WHERE institution_id = ?
             ) LIMIT 50"
        );
        $uStmt->execute([$instId, $instId, $instId]);
        $users = array_map(static fn(array $r) => self::projectUser($pdo, $r), $uStmt->fetchAll() ?: []);

        $vhStmt = $pdo->prepare("SELECT target_type AS targetType, target_name AS targetName, outcome, reason, decided_by_name AS decidedByName, decided_at AS decidedAt FROM verification_history WHERE target_type = 'institute' AND target_id = ? ORDER BY decided_at DESC");
        $vhStmt->execute([$instId]);

        $alStmt = $pdo->prepare("SELECT id, actor_role AS actorRole, action, target_type AS targetType, target_id AS targetId, reason, created_at AS createdAt FROM audit_logs WHERE target_type = 'institute' AND target_id = ? ORDER BY id DESC LIMIT 25");
        $alStmt->execute([$instId]);

        Response::json(200, [
            'institution' => [
                'id' => $inst['id'],
                'name' => $inst['name'],
                'officialEmail' => $inst['official_email'],
                'officeContact' => $inst['office_contact'] ?? '',
                'website' => $inst['website'] ?? '',
                'city' => $inst['city'] ?? '',
                'verificationStatus' => $inst['verification_status'],
                'isActive' => (int)$inst['is_active'] === 1,
                'createdAt' => $inst['created_at'],
                'counts' => self::institutionCounts($pdo, $inst['id']),
            ],
            'users' => $users,
            'verificationHistory' => $vhStmt->fetchAll() ?: [],
            'auditHistory' => $alStmt->fetchAll() ?: [],
        ]);
    }

    public static function manageInstitutionAccess(Request $request, string $instId): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');
        $confirmPassword = (string)($body['confirmPassword'] ?? '');

        if (!in_array($action, ['activate', 'deactivate', 'restrict', 'restore'], true)) {
            Response::error(400, 'Select activate, deactivate, restrict, or restore.');
        }
        if (mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) for institution access changes.');
        }

        $pdo = Database::connection();
        self::requireAdminPassword($admin, $confirmPassword, $pdo, "institute.{$action}", 'institute', $instId, $request->ip);

        $isActive = in_array($action, ['activate', 'restore'], true) ? 1 : 0;
        $instName = '';
        Database::transaction(static function (PDO $db) use ($instId, $isActive, $action, $reason, $admin, $request, &$instName): void {
            $stmt = $db->prepare('SELECT * FROM institutes WHERE id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$instId]);
            $inst = $stmt->fetch();
            if (!$inst) throw new HttpException(404, 'Institution record not found.');
            $instName = $inst['name'];

            $db->prepare('UPDATE institutes SET is_active = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
               ->execute([$isActive, $admin['id'], $instId]);
            $db->prepare('UPDATE users SET is_active = ?, restricted_reason = ? WHERE id IN (SELECT user_id FROM institution_staff WHERE institution_id = ?)')
               ->execute([$isActive, $isActive === 0 ? $reason : null, $instId]);
            if ($isActive === 0) {
                $db->prepare('DELETE FROM portal_sessions WHERE user_id IN (SELECT user_id FROM institution_staff WHERE institution_id = ?)')->execute([$instId]);
            }
            AuditLogger::log($db, $admin['id'], 'admin', "institute.{$action}", 'institute', $instId, $reason, ['isActive' => $isActive === 1], $request->ip);
        });

        $pastMap = ['activate' => 'activated', 'deactivate' => 'deactivated', 'restrict' => 'restricted', 'restore' => 'restored'];
        $past = $pastMap[$action] ?? ($action . 'ed');
        Response::json(200, ['message' => "Institution {$instName} {$past}."]);
    }

    public static function companies(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $ver = strtolower(trim((string)($request->query['verification'] ?? '')));
        $state = strtolower(trim((string)($request->query['state'] ?? '')));

        $rows = $pdo->query('SELECT * FROM companies ORDER BY created_at DESC LIMIT 200')->fetchAll() ?: [];
        $list = [];
        foreach ($rows as $c) {
            $isActive = (int)$c['is_active'] === 1;
            if ($ver !== '' && strtolower($c['verification_status']) !== $ver) continue;
            if ($state === 'active' && !$isActive) continue;
            if ($state === 'restricted' && $isActive) continue;
            if ($q !== '') {
                $hay = strtolower(implode(' ', [$c['name'], $c['official_email'], $c['industry'] ?? '', $c['location'] ?? '', $c['id']]));
                if (!str_contains($hay, $q)) continue;
            }
            $list[] = [
                'id' => $c['id'],
                'name' => $c['name'],
                'officialEmail' => $c['official_email'],
                'industry' => $c['industry'] ?? '',
                'location' => $c['location'] ?? '',
                'website' => $c['website'] ?? '',
                'businessDetails' => $c['business_details'] ?? '',
                'verificationStatus' => $c['verification_status'],
                'isActive' => $isActive,
                'lastReviewedAt' => $c['last_reviewed_at'] ?? null,
                'createdAt' => $c['created_at'],
                'counts' => self::companyCounts($pdo, $c['id']),
            ];
        }
        Response::json(200, ['companies' => $list]);
    }

    private static function companyCounts(PDO $pdo, string $compId): array
    {
        $q1 = $pdo->prepare('SELECT COUNT(*) FROM company_recruiters WHERE company_id = ?'); $q1->execute([$compId]);
        $q2 = $pdo->prepare('SELECT COUNT(*) FROM opportunities WHERE company_id = ?'); $q2->execute([$compId]);
        $q3 = $pdo->prepare('SELECT COUNT(*) FROM trainings WHERE company_id = ?'); $q3->execute([$compId]);
        $q4 = $pdo->prepare('SELECT COUNT(*) FROM applications WHERE company_id = ?'); $q4->execute([$compId]);
        $q5 = $pdo->prepare('SELECT COUNT(*) FROM event_requests WHERE company_id = ?'); $q5->execute([$compId]);
        $q6 = $pdo->prepare('SELECT COUNT(*) FROM faculty_collaborations WHERE company_id = ?'); $q6->execute([$compId]);
        return [
            'recruiters' => (int)$q1->fetchColumn(),
            'opportunities' => (int)$q2->fetchColumn(),
            'trainings' => (int)$q3->fetchColumn(),
            'applications' => (int)$q4->fetchColumn(),
            'events' => (int)$q5->fetchColumn(),
            'collaborations' => (int)$q6->fetchColumn(),
        ];
    }

    public static function companyDetail(Request $request, string $compId): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1');
        $stmt->execute([$compId]);
        $comp = $stmt->fetch();
        if (!$comp) Response::error(404, 'Company record not found.');

        $uStmt = $pdo->prepare('SELECT u.* FROM users u INNER JOIN company_recruiters cr ON cr.user_id = u.id WHERE cr.company_id = ? LIMIT 50');
        $uStmt->execute([$compId]);
        $users = array_map(static fn(array $r) => self::projectUser($pdo, $r), $uStmt->fetchAll() ?: []);

        $vhStmt = $pdo->prepare("SELECT target_type AS targetType, target_name AS targetName, outcome, reason, decided_by_name AS decidedByName, decided_at AS decidedAt FROM verification_history WHERE target_type = 'company' AND target_id = ? ORDER BY decided_at DESC");
        $vhStmt->execute([$compId]);

        $alStmt = $pdo->prepare("SELECT id, actor_role AS actorRole, action, target_type AS targetType, target_id AS targetId, reason, created_at AS createdAt FROM audit_logs WHERE target_type = 'company' AND target_id = ? ORDER BY id DESC LIMIT 25");
        $alStmt->execute([$compId]);

        Response::json(200, [
            'company' => [
                'id' => $comp['id'],
                'name' => $comp['name'],
                'officialEmail' => $comp['official_email'],
                'industry' => $comp['industry'] ?? '',
                'location' => $comp['location'] ?? '',
                'website' => $comp['website'] ?? '',
                'businessDetails' => $comp['business_details'] ?? '',
                'verificationStatus' => $comp['verification_status'],
                'isActive' => (int)$comp['is_active'] === 1,
                'createdAt' => $comp['created_at'],
                'counts' => self::companyCounts($pdo, $comp['id']),
            ],
            'users' => $users,
            'verificationHistory' => $vhStmt->fetchAll() ?: [],
            'auditHistory' => $alStmt->fetchAll() ?: [],
        ]);
    }

    public static function manageCompanyAccess(Request $request, string $compId): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');
        $confirmPassword = (string)($body['confirmPassword'] ?? '');

        if (!in_array($action, ['activate', 'deactivate', 'restrict', 'restore'], true)) {
            Response::error(400, 'Select activate, deactivate, restrict, or restore.');
        }
        if (mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) for company access changes.');
        }

        $pdo = Database::connection();
        self::requireAdminPassword($admin, $confirmPassword, $pdo, "company.{$action}", 'company', $compId, $request->ip);

        $isActive = in_array($action, ['activate', 'restore'], true) ? 1 : 0;
        $compName = '';
        Database::transaction(static function (PDO $db) use ($compId, $isActive, $action, $reason, $admin, $request, &$compName): void {
            $stmt = $db->prepare('SELECT * FROM companies WHERE id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$compId]);
            $comp = $stmt->fetch();
            if (!$comp) throw new HttpException(404, 'Company record not found.');
            $compName = $comp['name'];

            $db->prepare('UPDATE companies SET is_active = ?, last_reviewed_at = UTC_TIMESTAMP(), last_reviewed_by = ? WHERE id = ?')
               ->execute([$isActive, $admin['id'], $compId]);
            $db->prepare('UPDATE users SET is_active = ?, restricted_reason = ? WHERE id IN (SELECT user_id FROM company_recruiters WHERE company_id = ?)')
               ->execute([$isActive, $isActive === 0 ? $reason : null, $compId]);
            if ($isActive === 0) {
                $db->prepare('DELETE FROM portal_sessions WHERE user_id IN (SELECT user_id FROM company_recruiters WHERE company_id = ?)')->execute([$compId]);
            }
            AuditLogger::log($db, $admin['id'], 'admin', "company.{$action}", 'company', $compId, $reason, ['isActive' => $isActive === 1], $request->ip);
        });

        $pastMap = ['activate' => 'activated', 'deactivate' => 'deactivated', 'restrict' => 'restricted', 'restore' => 'restored'];
        $past = $pastMap[$action] ?? ($action . 'ed');
        Response::json(200, ['message' => "Company {$compName} {$past}."]);
    }

    public static function opportunities(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $type = strtolower(trim((string)($request->query['type'] ?? '')));
        $approval = strtolower(trim((string)($request->query['approval'] ?? '')));
        $status = strtolower(trim((string)($request->query['status'] ?? '')));

        $rows = $pdo->query(
            'SELECT o.*, i.name AS inst_name,
                    (SELECT COUNT(*) FROM applications a WHERE a.opportunity_id = o.id) AS student_apps,
                    (SELECT COUNT(*) FROM faculty_applications fa WHERE fa.opportunity_id = o.id) AS faculty_apps
             FROM opportunities o
             LEFT JOIN institutes i ON i.id = o.institution_id
             ORDER BY o.created_at DESC LIMIT 200'
        )->fetchAll() ?: [];

        $list = [];
        foreach ($rows as $o) {
            $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($o['deadline'] ?? null);
            $effStatus = ($o['status'] === 'Active' && $deadlinePassed) ? 'Expired' : $o['status'];
            if ($type !== '' && strtolower($o['type']) !== $type) continue;
            if ($approval !== '' && strtolower($o['institution_approval_status']) !== $approval) continue;
            if ($status !== '' && strtolower($effStatus) !== $status) continue;
            if ($q !== '') {
                $hay = strtolower(implode(' ', [$o['title'], $o['company_name'], $o['inst_name'] ?? '', $o['type'], $o['id']]));
                if (!str_contains($hay, $q)) continue;
            }
            $list[] = [
                'id' => $o['id'],
                'title' => $o['title'],
                'type' => $o['type'],
                'companyId' => $o['company_id'],
                'companyName' => $o['company_name'],
                'institutionId' => $o['institution_id'],
                'institutionName' => $o['inst_name'] ?? '',
                'audience' => json_decode((string)$o['audience_json'], true) ?: ['student'],
                'deliveryMode' => $o['delivery_mode'],
                'location' => $o['location'] ?? '',
                'duration' => $o['duration'] ?? '',
                'stipendOrSalary' => $o['stipend_or_salary'] ?? '',
                'startDate' => $o['start_date'],
                'deadline' => $o['deadline'],
                'capacity' => $o['capacity'] !== null ? (int)$o['capacity'] : null,
                'eligibility' => $o['eligibility_json'] ? json_decode((string)$o['eligibility_json'], true) : [],
                'institutionApprovalStatus' => $o['institution_approval_status'],
                'reviewReason' => $o['review_reason'],
                'status' => $o['status'],
                'effectiveStatus' => $effStatus,
                'isActive' => (int)$o['is_active'] === 1,
                'studentApplicationCount' => (int)$o['student_apps'],
                'facultyApplicationCount' => (int)$o['faculty_apps'],
                'createdAt' => $o['created_at'],
            ];
        }
        Response::json(200, ['opportunities' => $list]);
    }

    public static function opportunityDetail(Request $request, string $oppId): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT o.*, i.name AS inst_name FROM opportunities o LEFT JOIN institutes i ON i.id = o.institution_id WHERE o.id = ? LIMIT 1');
        $stmt->execute([$oppId]);
        $o = $stmt->fetch();
        if (!$o) Response::error(404, 'Opportunity record not found.');

        $histStmt = $pdo->prepare('SELECT approval_status AS approvalStatus, status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM opportunity_status_history WHERE opportunity_id = ? ORDER BY created_at ASC');
        $histStmt->execute([$oppId]);

        $appStmt = $pdo->prepare(
            "SELECT a.id, COALESCE(u.full_name, 'Student') AS studentName, COALESCE(sp.department, '') AS department, a.status, a.submitted_at AS submittedAt
             FROM applications a
             LEFT JOIN users u ON u.id = a.student_id
             LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
             WHERE a.opportunity_id = ? ORDER BY a.submitted_at DESC LIMIT 50"
        );
        $appStmt->execute([$oppId]);

        $deadlinePassed = OpportunityEvaluator::isDeadlinePassed($o['deadline'] ?? null);
        $effStatus = ($o['status'] === 'Active' && $deadlinePassed) ? 'Expired' : $o['status'];

        Response::json(200, [
            'opportunity' => [
                'id' => $o['id'],
                'title' => $o['title'],
                'type' => $o['type'],
                'companyName' => $o['company_name'],
                'institutionName' => $o['inst_name'] ?? '',
                'audience' => json_decode((string)$o['audience_json'], true) ?: ['student'],
                'deliveryMode' => $o['delivery_mode'],
                'location' => $o['location'] ?? '',
                'duration' => $o['duration'] ?? '',
                'stipendOrSalary' => $o['stipend_or_salary'] ?? '',
                'startDate' => $o['start_date'],
                'deadline' => $o['deadline'],
                'capacity' => $o['capacity'] !== null ? (int)$o['capacity'] : null,
                'eligibility' => $o['eligibility_json'] ? json_decode((string)$o['eligibility_json'], true) : [],
                'institutionApprovalStatus' => $o['institution_approval_status'],
                'reviewReason' => $o['review_reason'],
                'status' => $o['status'],
                'effectiveStatus' => $effStatus,
            ],
            'statusHistory' => $histStmt->fetchAll() ?: [],
            'applications' => $appStmt->fetchAll() ?: [],
        ]);
    }

    public static function interveneOpportunity(Request $request, string $oppId): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $body = $request->json();
        $action = strtolower(Validator::normalizeText($body['action'] ?? ''));
        $reason = Validator::normalizeText($body['reason'] ?? '');
        $confirmPassword = (string)($body['confirmPassword'] ?? '');

        if (!in_array($action, ['pause', 'withdraw', 'close'], true)) {
            Response::error(400, 'Platform Admin intervention supports pausing, withdrawing, or closing an opportunity. Institutional review decisions cannot be bypassed.');
        }
        if (mb_strlen($reason) < 5) {
            Response::error(400, 'Provide a clear reason (at least 5 characters) for this administrative intervention.');
        }

        $pdo = Database::connection();
        self::requireAdminPassword($admin, $confirmPassword, $pdo, "opportunity.admin_{$action}", 'opportunity', $oppId, $request->ip);

        $map = ['pause' => 'Paused', 'withdraw' => 'Withdrawn', 'close' => 'Closed'];
        $nextStatus = $map[$action];
        $isActive = $action === 'pause' ? 1 : 0;

        Database::transaction(static function (PDO $db) use ($oppId, $nextStatus, $isActive, $action, $reason, $admin, $request): void {
            $stmt = $db->prepare('SELECT * FROM opportunities WHERE id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$oppId]);
            $opp = $stmt->fetch();
            if (!$opp) throw new HttpException(404, 'Opportunity record not found.');

            $db->prepare('UPDATE opportunities SET status = ?, is_active = ? WHERE id = ?')
               ->execute([$nextStatus, $isActive, $oppId]);
            $db->prepare('INSERT INTO opportunity_status_history (id, opportunity_id, approval_status, status, note, actor_user_id, actor_role, actor_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
               ->execute([Validator::generateId('osh'), $oppId, $opp['institution_approval_status'], $nextStatus, "Platform Admin intervention ({$nextStatus}): {$reason}", $admin['id'], 'admin', $admin['fullName'] ?: $admin['email']]);
            AuditLogger::log($db, $admin['id'], 'admin', "opportunity.admin_{$action}", 'opportunity', $oppId, $reason, ['status' => $nextStatus], $request->ip);
        });

        Response::json(200, ['message' => "Opportunity status updated to {$nextStatus} and logged in audit history."]);
    }

    public static function applicationsPlacements(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $status = strtolower(trim((string)($request->query['status'] ?? '')));

        $apps = $pdo->query(
            "SELECT a.id, a.opportunity_id AS opportunityId, o.title AS opportunityTitle, o.type AS opportunityType,
                    COALESCE(u.full_name, 'Student') AS studentName, COALESCE(sp.department, '') AS department,
                    a.institution_id AS institutionId, i.name AS institutionName,
                    a.company_id AS companyId, c.name AS companyName,
                    a.status, a.interview_stage AS interviewStage, a.submitted_at AS submittedAt, a.updated_at AS updatedAt
             FROM applications a
             LEFT JOIN users u ON u.id = a.student_id
             LEFT JOIN student_profiles sp ON sp.user_id = a.student_id
             LEFT JOIN opportunities o ON o.id = a.opportunity_id
             LEFT JOIN institutes i ON i.id = a.institution_id
             LEFT JOIN companies c ON c.id = a.company_id
             ORDER BY a.updated_at DESC LIMIT 200"
        )->fetchAll() ?: [];
        $apps = array_values(array_filter($apps, static function (array $a) use ($q, $status): bool {
            if ($status !== '' && strtolower((string)$a['status']) !== $status) return false;
            if ($q !== '') {
                $hay = strtolower(implode(' ', [$a['studentName'], $a['opportunityTitle'] ?? '', $a['companyName'] ?? '', $a['institutionName'] ?? '']));
                if (!str_contains($hay, $q)) return false;
            }
            return true;
        }));

        $interns = $pdo->query(
            "SELECT it.id, it.title, COALESCE(u.full_name, 'Student') AS studentName, COALESCE(sp.department, '') AS department,
                    i.name AS institutionName, c.name AS companyName, it.delivery_mode AS deliveryMode,
                    it.start_date AS startDate, it.end_date AS endDate, it.mentor_name AS mentorName, it.mentor_title AS mentorTitle,
                    it.progress_status AS progressStatus, it.completed_at AS completedAt
             FROM internships it
             LEFT JOIN users u ON u.id = it.student_id
             LEFT JOIN student_profiles sp ON sp.user_id = it.student_id
             LEFT JOIN institutes i ON i.id = it.institution_id
             LEFT JOIN companies c ON c.id = it.company_id
             ORDER BY it.updated_at DESC LIMIT 200"
        )->fetchAll() ?: [];
        $interns = array_values(array_filter($interns, static function (array $it) use ($q): bool {
            if ($q === '') return true;
            return str_contains(strtolower(implode(' ', [$it['title'], $it['studentName'], $it['companyName'] ?? '', $it['institutionName'] ?? ''])), $q);
        }));

        $trns = $pdo->query(
            "SELECT t.id, t.title, COALESCE(t.program_type, 'Training') AS programType, t.company_id AS companyId,
                    t.company_name AS companyName, t.institution_id AS institutionId, i.name AS institutionName,
                    t.audience_json, t.delivery_mode AS deliveryMode, t.is_paid, t.price, t.currency, t.capacity,
                    t.institution_approval_status AS institutionApprovalStatus, t.program_status AS programStatus,
                    t.start_date AS startDate, t.end_date AS endDate,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.training_id = t.id AND tr.status != 'Cancelled') AS registeredCount,
                    (SELECT COUNT(*) FROM training_registrations tr WHERE tr.training_id = t.id AND tr.status = 'Completed') AS completedCount
             FROM trainings t
             LEFT JOIN institutes i ON i.id = t.institution_id
             ORDER BY t.created_at DESC LIMIT 200"
        )->fetchAll() ?: [];
        $trainings = [];
        foreach ($trns as $t) {
            if ($q !== '' && !str_contains(strtolower(implode(' ', [$t['title'], $t['companyName'], $t['institutionName'] ?? '', $t['programType']])), $q)) {
                continue;
            }
            $trainings[] = [
                'id' => $t['id'],
                'title' => $t['title'],
                'programType' => $t['programType'],
                'companyName' => $t['companyName'],
                'institutionName' => $t['institutionName'] ?? '',
                'audience' => json_decode((string)$t['audience_json'], true) ?: ['student'],
                'deliveryMode' => $t['deliveryMode'],
                'isPaid' => (int)$t['is_paid'] === 1,
                'price' => (float)$t['price'],
                'currency' => $t['currency'],
                'capacity' => $t['capacity'] !== null ? (int)$t['capacity'] : null,
                'registeredCount' => (int)$t['registeredCount'],
                'completedCount' => (int)$t['completedCount'],
                'institutionApprovalStatus' => $t['institutionApprovalStatus'],
                'programStatus' => $t['programStatus'],
                'startDate' => $t['startDate'],
                'endDate' => $t['endDate'],
            ];
        }

        Response::json(200, ['applications' => $apps, 'internships' => $interns, 'trainings' => $trainings]);
    }

    public static function eventsCollaborations(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $status = strtolower(trim((string)($request->query['status'] ?? '')));

        $evRows = $pdo->query(
            'SELECT e.id, e.title, e.topic, e.event_type AS eventType, e.institution_id AS institutionId, i.name AS institutionName,
                    e.company_id AS companyId, c.name AS companyName, e.event_date AS eventDate, e.start_time AS startTime,
                    e.end_time AS endTime, e.timezone, e.delivery_mode AS deliveryMode, e.intended_audience AS intendedAudience,
                    e.request_status AS requestStatus, e.company_response_note AS companyResponseNote, e.created_at AS createdAt
             FROM event_requests e
             LEFT JOIN institutes i ON i.id = e.institution_id
             LEFT JOIN companies c ON c.id = e.company_id
             ORDER BY e.created_at DESC LIMIT 200'
        )->fetchAll() ?: [];

        $events = [];
        foreach ($evRows as $e) {
            if ($status !== '' && strtolower($e['requestStatus']) !== $status) continue;
            if ($q !== '' && !str_contains(strtolower(implode(' ', [$e['title'], $e['topic'], $e['institutionName'] ?? '', $e['companyName'] ?? ''])), $q)) continue;
            $repStmt = $pdo->prepare('SELECT name, title, expertise, experience, biography FROM event_representatives WHERE event_request_id = ? AND is_current = 1 LIMIT 1');
            $repStmt->execute([$e['id']]);
            $e['representativeInfo'] = $repStmt->fetch() ?: null;
            $hStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, actor_name AS actorName, created_at AS createdAt FROM event_status_history WHERE event_request_id = ? ORDER BY created_at ASC');
            $hStmt->execute([$e['id']]);
            $e['statusHistory'] = $hStmt->fetchAll() ?: [];
            $events[] = $e;
        }

        $colRows = $pdo->query(
            "SELECT fc.id, fc.title, fc.collaboration_type AS collaborationType, fc.initiated_by_role AS initiatedByRole,
                    COALESCE(u.full_name, 'Faculty Member') AS facultyName, COALESCE(fp.department, '') AS department,
                    i.name AS institutionName, c.name AS companyName, fc.proposed_start_date AS proposedStartDate,
                    fc.proposed_end_date AS proposedEndDate, fc.status, fc.created_at AS createdAt
             FROM faculty_collaborations fc
             LEFT JOIN users u ON u.id = fc.faculty_user_id
             LEFT JOIN faculty_profiles fp ON fp.user_id = fc.faculty_user_id
             LEFT JOIN institutes i ON i.id = fc.institution_id
             LEFT JOIN companies c ON c.id = fc.company_id
             ORDER BY fc.created_at DESC LIMIT 200"
        )->fetchAll() ?: [];

        $collaborations = [];
        foreach ($colRows as $c) {
            if ($status !== '' && strtolower($c['status']) !== $status) continue;
            if ($q !== '' && !str_contains(strtolower(implode(' ', [$c['title'], $c['collaborationType'], $c['facultyName'], $c['institutionName'] ?? '', $c['companyName'] ?? ''])), $q)) continue;
            $chStmt = $pdo->prepare('SELECT status, note, actor_role AS actorRole, created_at AS createdAt FROM collaboration_status_history WHERE collaboration_id = ? ORDER BY created_at ASC');
            $chStmt->execute([$c['id']]);
            $c['statusHistory'] = $chStmt->fetchAll() ?: [];
            $collaborations[] = $c;
        }

        Response::json(200, ['events' => $events, 'collaborations' => $collaborations]);
    }

    public static function documents(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $q = strtolower(trim((string)($request->query['q'] ?? '')));
        $status = strtolower(trim((string)($request->query['status'] ?? '')));

        $docs = $pdo->query(
            "SELECT sd.id, 'Student Document' AS recordKind, sd.document_type AS documentType, sd.title,
                    CONCAT(COALESCE(u.full_name, 'Student'), ' (Student)') AS ownerLabel,
                    sd.institution_id AS institutionId, i.name AS institutionName,
                    sd.document_type AS relatedRecord, sd.status AS verificationState,
                    sd.updated_at AS updatedAt
             FROM student_documents sd
             LEFT JOIN users u ON u.id = sd.student_id
             LEFT JOIN institutes i ON i.id = sd.institution_id
             ORDER BY sd.updated_at DESC LIMIT 100"
        )->fetchAll() ?: [];

        $skills = $pdo->query(
            "SELECT ss.id, 'Skill Certificate' AS recordKind, ss.skill_name AS documentType, ss.certificate_title AS title,
                    CONCAT(COALESCE(u.full_name, 'Student'), ' (Student)') AS ownerLabel,
                    ss.institution_id AS institutionId, i.name AS institutionName,
                    CONCAT('Issuer: ', ss.issuer) AS relatedRecord, ss.verification_status AS verificationState,
                    ss.updated_at AS updatedAt
             FROM student_skills ss
             LEFT JOIN users u ON u.id = ss.student_id
             LEFT JOIN institutes i ON i.id = ss.institution_id
             ORDER BY ss.updated_at DESC LIMIT 100"
        )->fetchAll() ?: [];

        $records = [];
        foreach (array_merge($docs, $skills) as $r) {
            $r['accessPermission'] = $r['recordKind'] === 'Student Document'
                ? 'Institution verification & applicant-shared recruiters only (Admin metadata-only)'
                : 'Institution verification & portfolio visibility policy (Admin metadata-only)';
            $r['fileAccessAllowed'] = false;
            if ($status !== '' && strtolower($r['verificationState']) !== $status) continue;
            if ($q !== '' && !str_contains(strtolower(implode(' ', [$r['title'], $r['documentType'], $r['ownerLabel'], $r['institutionName'] ?? ''])), $q)) continue;
            $records[] = $r;
        }

        Response::json(200, [
            'policyNotice' => 'Least-privilege document governance: Platform Admins can inspect verification states and access policies for compliance oversight, while raw student transcripts, resumes, and certificates remain restricted to the owning student, their verifying institution, and explicitly shared recruiters.',
            'records' => $records,
        ]);
    }

    public static function auditLogs(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        if ($request->method !== 'GET') {
            Response::error(405, 'Audit logs are immutable and cannot be modified or deleted.');
        }
        $pdo = Database::connection();
        $actor = strtolower(trim((string)($request->query['actor'] ?? '')));
        $action = strtolower(trim((string)($request->query['action'] ?? '')));
        $targetUser = strtolower(trim((string)($request->query['targetUser'] ?? '')));
        $org = strtolower(trim((string)($request->query['org'] ?? '')));

        $rows = $pdo->query(
            'SELECT a.id, a.actor_user_id AS actorUserId, a.actor_role AS actorRole,
                    COALESCE(u.full_name, u.email, a.actor_role) AS actorName,
                    a.action, a.target_type AS targetType, a.target_id AS targetId,
                    a.reason, a.metadata_json AS metadata, a.ip_address AS ipAddress, a.created_at AS createdAt
             FROM audit_logs a
             LEFT JOIN users u ON u.id = a.actor_user_id
             ORDER BY a.id DESC LIMIT 200'
        )->fetchAll() ?: [];

        $filtered = array_values(array_filter($rows, static function (array $l) use ($actor, $action, $targetUser, $org): bool {
            if ($actor !== '' && !str_contains(strtolower(implode(' ', [$l['actorUserId'] ?? '', $l['actorRole'] ?? '', $l['actorName'] ?? ''])), $actor)) return false;
            if ($action !== '' && !str_contains(strtolower($l['action']), $action)) return false;
            if ($targetUser !== '' && !str_contains(strtolower(implode(' ', [$l['targetId'] ?? '', $l['targetType'] ?? ''])), $targetUser)) return false;
            if ($org !== '' && !str_contains(strtolower(implode(' ', [$l['targetId'] ?? '', $l['reason'] ?? ''])), $org)) return false;
            return true;
        }));

        Response::json(200, ['auditLogs' => $filtered, 'immutable' => true]);
    }

    public static function reports(Request $request): never
    {
        Auth::requireRole($request, ['admin']);
        $pdo = Database::connection();
        $periodLabel = 'All recorded time';

        $totalUsers = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        $activeUsers = (int)$pdo->query('SELECT COUNT(*) FROM users WHERE is_active = 1')->fetchColumn();
        $verifiedUsers = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE verification_status = 'Verified'")->fetchColumn();
        $pendingUsers = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE verification_status = 'Pending verification'")->fetchColumn();
        $roleRows = $pdo->query('SELECT role, COUNT(*) AS count FROM users GROUP BY role')->fetchAll() ?: [];

        $totalOpps = (int)$pdo->query('SELECT COUNT(*) FROM opportunities')->fetchColumn();
        $approvedOpps = (int)$pdo->query("SELECT COUNT(*) FROM opportunities WHERE institution_approval_status = 'Approved'")->fetchColumn();
        $pendingOpps = (int)$pdo->query("SELECT COUNT(*) FROM opportunities WHERE institution_approval_status = 'Pending'")->fetchColumn();
        $retOpps = (int)$pdo->query("SELECT COUNT(*) FROM opportunities WHERE institution_approval_status IN ('Returned','Rejected')")->fetchColumn();
        $activeOpps = (int)$pdo->query("SELECT COUNT(*) FROM opportunities WHERE institution_approval_status = 'Approved' AND status = 'Active' AND (deadline IS NULL OR deadline >= UTC_DATE())")->fetchColumn();

        $totalApps = (int)$pdo->query('SELECT COUNT(*) FROM applications')->fetchColumn();
        $selectedApps = (int)$pdo->query("SELECT COUNT(*) FROM applications WHERE status = 'Selected'")->fetchColumn();
        $totalInterns = (int)$pdo->query('SELECT COUNT(*) FROM internships')->fetchColumn();
        $compInterns = (int)$pdo->query("SELECT COUNT(*) FROM internships WHERE progress_status = 'Completed'")->fetchColumn();

        $totalTrn = (int)$pdo->query('SELECT COUNT(*) FROM trainings')->fetchColumn();
        $paidTrn = (int)$pdo->query('SELECT COUNT(*) FROM trainings WHERE is_paid = 1')->fetchColumn();
        $activeTReg = (int)$pdo->query("SELECT COUNT(*) FROM training_registrations WHERE status != 'Cancelled'")->fetchColumn();
        $compTReg = (int)$pdo->query("SELECT COUNT(*) FROM training_registrations WHERE status = 'Completed'")->fetchColumn();
        $totalSeats = (int)$pdo->query('SELECT COALESCE(SUM(capacity),0) FROM trainings WHERE capacity > 0')->fetchColumn();
        $cappedRegs = (int)$pdo->query("SELECT COUNT(*) FROM training_registrations tr INNER JOIN trainings t ON t.id = tr.training_id WHERE t.capacity > 0 AND tr.status != 'Cancelled'")->fetchColumn();

        $totalEv = (int)$pdo->query('SELECT COUNT(*) FROM event_requests')->fetchColumn();
        $accEv = (int)$pdo->query("SELECT COUNT(*) FROM event_requests WHERE request_status = 'Accepted'")->fetchColumn();
        $pendEv = (int)$pdo->query("SELECT COUNT(*) FROM event_requests WHERE request_status = 'Pending'")->fetchColumn();
        $rejEv = (int)$pdo->query("SELECT COUNT(*) FROM event_requests WHERE request_status = 'Rejected'")->fetchColumn();
        $evRep = (int)$pdo->query("SELECT COUNT(DISTINCT er.event_request_id) FROM event_representatives er INNER JOIN event_requests e ON e.id = er.event_request_id WHERE e.request_status = 'Accepted' AND er.is_current = 1")->fetchColumn();

        $totalCol = (int)$pdo->query('SELECT COUNT(*) FROM faculty_collaborations')->fetchColumn();
        $accCol = (int)$pdo->query("SELECT COUNT(*) FROM faculty_collaborations WHERE status IN ('Accepted','Active','Completed')")->fetchColumn();
        $pendCol = (int)$pdo->query("SELECT COUNT(*) FROM faculty_collaborations WHERE status = 'Pending'")->fetchColumn();

        $totalAud = (int)$pdo->query('SELECT COUNT(*) FROM audit_logs')->fetchColumn();
        $privAud = (int)$pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'user.%' OR action LIKE 'institute.%' OR action LIKE 'company.%' OR action LIKE 'opportunity.%'")->fetchColumn();
        $failAdm = (int)$pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action = 'auth.login_failed' AND actor_role = 'admin'")->fetchColumn();

        Response::json(200, [
            'period' => $periodLabel,
            'generatedAt' => gmdate('c'),
            'accounts' => [
                'total' => $totalUsers,
                'active' => $activeUsers,
                'restricted' => $totalUsers - $activeUsers,
                'verified' => $verifiedUsers,
                'pending' => $pendingUsers,
                'byRole' => $roleRows,
                'activeRate' => self::calcRate($activeUsers, $totalUsers, 'Active user accounts / Total registered accounts × 100', $periodLabel),
                'verifiedRate' => self::calcRate($verifiedUsers, $totalUsers, 'Verified accounts / Total registered accounts × 100', $periodLabel),
            ],
            'opportunities' => [
                'total' => $totalOpps,
                'approved' => $approvedOpps,
                'pending' => $pendingOpps,
                'returnedOrRejected' => $retOpps,
                'activePublished' => $activeOpps,
                'approvalRate' => self::calcRate($approvedOpps, $totalOpps, 'Institution-approved opportunities / Total submitted opportunities × 100', $periodLabel),
                'publicationRate' => self::calcRate($activeOpps, $approvedOpps, 'Currently active (non-expired) opportunities / Institution-approved opportunities × 100', $periodLabel),
            ],
            'applicationsAndPlacements' => [
                'totalApplications' => $totalApps,
                'selectedApplications' => $selectedApps,
                'totalInternships' => $totalInterns,
                'completedInternships' => $compInterns,
                'selectionRate' => self::calcRate($selectedApps, $totalApps, "Applications with recruiter status 'Selected' / Total student applications × 100", $periodLabel),
                'internshipCompletionRate' => self::calcRate($compInterns, $totalInterns, "Internships marked 'Completed' / Total recorded internships × 100", $periodLabel),
            ],
            'trainings' => [
                'totalPrograms' => $totalTrn,
                'paidPrograms' => $paidTrn,
                'freePrograms' => $totalTrn - $paidTrn,
                'activeRegistrations' => $activeTReg,
                'completedRegistrations' => $compTReg,
                'capacityUtilizationRate' => self::calcRate($cappedRegs, $totalSeats, 'Active registrations for capped trainings / Sum of configured training capacities × 100', $periodLabel),
            ],
            'events' => [
                'totalRequests' => $totalEv,
                'accepted' => $accEv,
                'pending' => $pendEv,
                'rejected' => $rejEv,
                'acceptanceRate' => self::calcRate($accEv, $totalEv, 'Accepted event requests / Total institution event requests × 100', $periodLabel),
                'representativeAssignmentRate' => self::calcRate($evRep, $accEv, 'Accepted events with assigned company representative / Accepted event requests × 100', $periodLabel),
            ],
            'collaborations' => [
                'total' => $totalCol,
                'acceptedOrCompleted' => $accCol,
                'pending' => $pendCol,
                'acceptanceRate' => self::calcRate($accCol, $totalCol, '(Accepted + Active + Completed collaborations) / Total collaboration requests × 100', $periodLabel),
            ],
            'systemAndAudit' => [
                'totalAuditEvents' => $totalAud,
                'privilegedChanges' => $privAud,
                'failedAdminLogins' => $failAdm,
                'privilegedChangeShare' => self::calcRate($privAud, $totalAud, 'Privileged governance actions / Total recorded audit events × 100', $periodLabel),
            ],
        ]);
    }

    public static function notifications(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        $admin = $ctx['user'];
        $pdo = Database::connection();

        $stmt = $pdo->prepare('SELECT id, type, title, message, target_module AS targetModule, target_view AS targetView, target_id AS targetId, is_read, created_at AS createdAt FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50');
        $stmt->execute([$admin['id']]);
        $items = array_map(static function (array $n): array {
            $n['isRead'] = (int)$n['is_read'] === 1;
            $n['source'] = 'system';
            unset($n['is_read']);
            return $n;
        }, $stmt->fetchAll() ?: []);

        $pendingCount = (int)$pdo->query("SELECT (SELECT COUNT(*) FROM institutes WHERE verification_status IN ('Pending verification','Needs correction')) + (SELECT COUNT(*) FROM companies WHERE verification_status IN ('Pending verification','Needs correction'))")->fetchColumn();
        if ($pendingCount > 0) {
            array_unshift($items, [
                'id' => 'alert-pending-orgs',
                'type' => 'verification_alert',
                'title' => "{$pendingCount} organization verification record(s) awaiting review",
                'message' => 'Pending or correction-requested institutions and companies require Platform Admin verification.',
                'targetModule' => 'admin',
                'targetView' => 'institutions',
                'targetId' => null,
                'isRead' => false,
                'source' => 'live_queue',
                'createdAt' => gmdate('c'),
            ]);
        }

        $unread = count(array_filter($items, static fn(array $n) => !$n['isRead']));
        Response::json(200, ['notifications' => $items, 'unreadCount' => $unread]);
    }

    public static function markAllNotificationsRead(Request $request): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?')->execute([$ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }

    public static function markNotificationRead(Request $request, string $id): never
    {
        $ctx = Auth::requireRole($request, ['admin']);
        Database::connection()->prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')->execute([$id, $ctx['user']['id']]);
        Response::json(200, ['ok' => true]);
    }
}
