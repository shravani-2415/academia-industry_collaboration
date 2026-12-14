<?php

declare(strict_types=1);

namespace Portal\Core;

use PDO;

final class Auth
{
    public static function hashPassword(string $password): string
    {
        return password_hash($password, PASSWORD_DEFAULT);
    }

    public static function verifyPassword(string $password, string $storedHash): bool
    {
        if (str_starts_with($storedHash, '$')) {
            return password_verify($password, $storedHash);
        }
        // Optional compatibility with Node scrypt salt:hex format if migrated
        if (str_contains($storedHash, ':')) {
            [$salt, $hex] = explode(':', $storedHash, 2);
            if ($salt !== '' && $hex !== '' && function_exists('openssl_pbkdf2')) {
                return false;
            }
        }
        return false;
    }

    public static function createSession(string $userId): array
    {
        $pdo = Database::connection();
        $sessionId = bin2hex(random_bytes(32));
        $csrfToken = bin2hex(random_bytes(32));
        $ttl = Env::getInt('SESSION_TTL_SECONDS', 86400);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + $ttl);

        $stmt = $pdo->prepare(
            'INSERT INTO portal_sessions (id, user_id, csrf_token, expires_at, created_at)
             VALUES (?, ?, ?, ?, UTC_TIMESTAMP())'
        );
        $stmt->execute([$sessionId, $userId, $csrfToken, $expiresAt]);

        $cookieName = (string)Env::get('SESSION_COOKIE_NAME', 'portal_php_session');
        Response::setSessionCookie($cookieName, $sessionId, $ttl);

        return ['sessionId' => $sessionId, 'csrfToken' => $csrfToken];
    }

    public static function destroySession(Request $request): void
    {
        $cookieName = (string)Env::get('SESSION_COOKIE_NAME', 'portal_php_session');
        $sid = $request->cookie($cookieName);
        if ($sid !== null && $sid !== '') {
            try {
                $pdo = Database::connection();
                $stmt = $pdo->prepare('DELETE FROM portal_sessions WHERE id = ?');
                $stmt->execute([$sid]);
            } catch (\Throwable) {
                // Ignore cleanup errors on logout
            }
        }
        Response::setSessionCookie($cookieName, '', 0);
    }

    public static function currentSessionAndUser(Request $request): ?array
    {
        $cookieName = (string)Env::get('SESSION_COOKIE_NAME', 'portal_php_session');
        $sid = $request->cookie($cookieName);
        if ($sid === null || !preg_match('/^[a-f0-9]{64}$/', $sid)) {
            return null;
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT s.id AS session_id, s.csrf_token, s.expires_at,
                    u.id, u.role, u.email, u.full_name, u.phone, u.verification_status,
                    u.is_active, u.restricted_reason, u.last_reviewed_at, u.created_at
             FROM portal_sessions s
             INNER JOIN users u ON u.id = s.user_id
             WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP()
             LIMIT 1'
        );
        $stmt->execute([$sid]);
        $row = $stmt->fetch();
        if (!$row || (int)$row['is_active'] !== 1) {
            return null;
        }

        $user = self::hydrateRoleUser($pdo, $row);
        return [
            'sessionId' => $row['session_id'],
            'csrfToken' => $row['csrf_token'],
            'user' => $user,
        ];
    }

    public static function hydrateRoleUser(PDO $pdo, array $row): array
    {
        $user = [
            'id' => $row['id'],
            'role' => $row['role'],
            'email' => $row['email'],
            'fullName' => $row['full_name'],
            'phone' => $row['phone'],
            'verificationStatus' => $row['verification_status'],
            'isActive' => (int)$row['is_active'] === 1,
            'restrictedReason' => $row['restricted_reason'] ?? null,
            'lastReviewedAt' => $row['last_reviewed_at'] ?? null,
            'createdAt' => $row['created_at'],
        ];

        if ($row['role'] === 'student') {
            $st = $pdo->prepare(
                'SELECT sp.*, i.name AS institution_name
                 FROM student_profiles sp
                 INNER JOIN institutes i ON i.id = sp.institution_id
                 WHERE sp.user_id = ? LIMIT 1'
            );
            $st->execute([$row['id']]);
            if ($sp = $st->fetch()) {
                $user['institutionId'] = $sp['institution_id'];
                $user['institutionName'] = $sp['institution_name'];
                $user['department'] = $sp['department'];
                $user['program'] = $sp['program'];
                $user['studyYear'] = $sp['study_year'];
                $user['enrollmentNumber'] = $sp['enrollment_number'];
            }
        } elseif ($row['role'] === 'faculty') {
            $st = $pdo->prepare(
                'SELECT fp.*, i.name AS institution_name
                 FROM faculty_profiles fp
                 INNER JOIN institutes i ON i.id = fp.institution_id
                 WHERE fp.user_id = ? LIMIT 1'
            );
            $st->execute([$row['id']]);
            if ($fp = $st->fetch()) {
                $user['institutionId'] = $fp['institution_id'];
                $user['institutionName'] = $fp['institution_name'];
                $user['department'] = $fp['department'];
                $user['designation'] = $fp['designation'];
            }
        } elseif ($row['role'] === 'company') {
            $st = $pdo->prepare(
                'SELECT cr.*, c.name AS company_name, c.official_email, c.business_details, c.industry, c.location, c.website
                 FROM company_recruiters cr
                 INNER JOIN companies c ON c.id = cr.company_id
                 WHERE cr.user_id = ? LIMIT 1'
            );
            $st->execute([$row['id']]);
            if ($cr = $st->fetch()) {
                $user['companyId'] = $cr['company_id'];
                $user['companyName'] = $cr['company_name'];
                $user['officialEmail'] = $cr['official_email'] ?? $row['email'];
                $user['businessDetails'] = $cr['business_details'];
                $user['industry'] = $cr['industry'] ?? '';
                $user['location'] = $cr['location'] ?? '';
                $user['website'] = $cr['website'] ?? '';
                $user['recruiterName'] = $cr['recruiter_name'];
                $user['recruiterRole'] = $cr['recruiter_role'];
                $user['recruiterPhone'] = $cr['recruiter_phone'];
            }
        } elseif ($row['role'] === 'institution') {
            $st = $pdo->prepare(
                'SELECT isf.*, i.name AS institution_name, i.official_email
                 FROM institution_staff isf
                 INNER JOIN institutes i ON i.id = isf.institution_id
                 WHERE isf.user_id = ? LIMIT 1'
            );
            $st->execute([$row['id']]);
            if ($is = $st->fetch()) {
                $user['institutionId'] = $is['institution_id'];
                $user['institutionName'] = $is['institution_name'];
                $user['officeDetails'] = $is['office_details'];
                $user['staffDesignation'] = $is['staff_designation'];
            }
        }

        return $user;
    }

    public static function requireAuth(Request $request, bool $enforceCsrfOnMutation = true): array
    {
        $ctx = self::currentSessionAndUser($request);
        if ($ctx === null) {
            throw new HttpException(401, 'Authentication required.');
        }
        if ($enforceCsrfOnMutation && $request->isStateChanging()) {
            $headerToken = (string)($request->header('x-csrf-token') ?? '');
            if ($headerToken === '' || !hash_equals($ctx['csrfToken'], $headerToken)) {
                throw new HttpException(403, 'Invalid or missing CSRF token. Refresh the page and try again.');
            }
        }
        return $ctx;
    }

    public static function requireRole(Request $request, array $allowedRoles, bool $requireVerified = false): array
    {
        $ctx = self::requireAuth($request);
        $user = $ctx['user'];
        if (!in_array($user['role'], $allowedRoles, true)) {
            throw new HttpException(403, 'You do not have permission to access this module.');
        }
        if ($requireVerified && $user['verificationStatus'] !== 'Verified') {
            throw new HttpException(403, 'Your account must be verified before performing this action.');
        }
        return $ctx;
    }

    public static function verifyCurrentPassword(string $userId, string $password): bool
    {
        $pdo = Database::connection();
        $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1');
        $stmt->execute([$userId]);
        $hash = $stmt->fetchColumn();
        if (!is_string($hash) || $hash === '') {
            return false;
        }
        return self::verifyPassword($password, $hash);
    }
}
