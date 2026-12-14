<?php

declare(strict_types=1);

final class ApiException extends RuntimeException
{
    public int $statusCode;
    public array $errors;

    public function __construct(int $statusCode, string $message, array $errors = [])
    {
        parent::__construct($message, $statusCode);
        $this->statusCode = $statusCode;
        $this->errors = $errors;
    }
}

// ============================================================================
// HTTP Request, Response, and Local Development CORS
// ============================================================================

function request_method(): string
{
    return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
}

function request_path(): string
{
    $uri = $_SERVER['REQUEST_URI'] ?? '/';
    $qPos = strpos($uri, '?');
    $path = $qPos === false ? $uri : substr($uri, 0, $qPos);
    $decoded = rawurldecode($path);
    return $decoded === '' ? '/' : $decoded;
}

function request_query(string $key, string $default = ''): string
{
    $val = $_GET[$key] ?? $default;
    return is_string($val) ? trim($val) : $default;
}

function request_json(): array
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        $cached = [];
        return $cached;
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new ApiException(400, 'Invalid JSON request body.');
    }
    $cached = $data;
    return $cached;
}

function client_ip(): string
{
    return (string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
}

function allowed_frontend_origins(): array
{
    $raw = env_value('FRONTEND_ORIGIN', 'http://127.0.0.1:3000,http://localhost:3000');
    $parts = array_filter(array_map('trim', explode(',', $raw)));
    return array_values($parts);
}

function apply_cors(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, allowed_frontend_origins(), true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Accept, X-CSRF-Token');
    }
}

function send_json(int $status, array $payload): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function send_error(int $status, string $message, array $errors = []): never
{
    $payload = ['error' => $message];
    if (!empty($errors)) {
        $payload['errors'] = $errors;
    }
    send_json($status, $payload);
}

function ensure_stored_files_table(): void
{
    static $ready = false;
    if ($ready) {
        return;
    }
    db()->exec("
        CREATE TABLE IF NOT EXISTS stored_files (
            storage_path VARCHAR(255) NOT NULL PRIMARY KEY,
            mime_type VARCHAR(100) NOT NULL,
            file_size INT UNSIGNED NOT NULL,
            content MEDIUMBLOB NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    $ready = true;
}

function send_stored_file(string $relativePath, string $downloadName, string $mimeType, bool $forceDownload = false): never
{
    $safeName = preg_replace('/[^A-Za-z0-9._-]/', '_', $downloadName) ?: 'document';
    $disposition = $forceDownload ? 'attachment' : 'inline';
    $cleanPath = ltrim(str_replace(['..', '\\'], ['', '/'], $relativePath), '/');

    try {
        ensure_stored_files_table();
        $stmt = db()->prepare('SELECT content FROM stored_files WHERE storage_path = ? LIMIT 1');
        $stmt->execute([$cleanPath]);
        $row = $stmt->fetch();
        if ($row && isset($row['content'])) {
            $content = is_resource($row['content']) ? stream_get_contents($row['content']) : (string)$row['content'];
            http_response_code(200);
            header('Content-Type: ' . $mimeType);
            header('Content-Disposition: ' . $disposition . '; filename="' . $safeName . '"');
            header('Content-Length: ' . (string)strlen($content));
            header('X-Content-Type-Options: nosniff');
            header('Cache-Control: private, no-store');
            echo $content;
            exit;
        }
    } catch (Throwable $e) {
        // Fall back to filesystem if not found in database
    }

    $full = resolve_upload_path($relativePath);
    if (!is_file($full) || !is_readable($full)) {
        throw new ApiException(404, 'File not found on server.');
    }
    http_response_code(200);
    header('Content-Type: ' . $mimeType);
    header('Content-Disposition: ' . $disposition . '; filename="' . $safeName . '"');
    header('Content-Length: ' . (string)filesize($full));
    header('X-Content-Type-Options: nosniff');
    header('Cache-Control: private, no-store');
    readfile($full);
    exit;
}

// ============================================================================
// IDs, Dates, and JSON Utilities
// ============================================================================

function uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
}

function utc_now(): string
{
    return gmdate('Y-m-d H:i:s');
}

function to_iso(?string $dt): ?string
{
    if ($dt === null || trim($dt) === '') {
        return null;
    }
    if (str_contains($dt, 'T')) {
        return $dt;
    }
    $ts = strtotime($dt . ' UTC');
    return $ts === false ? $dt : gmdate('c', $ts);
}

function json_arr(mixed $raw): array
{
    if (is_array($raw)) {
        return $raw;
    }
    if (!is_string($raw) || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function json_encode_safe(array $data): string
{
    return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]';
}

// ============================================================================
// Server-Side Validation & Normalization
// ============================================================================

function normalize_text(mixed $value): string
{
    if (!is_string($value)) {
        return '';
    }
    return trim((string)preg_replace('/\s+/u', ' ', $value));
}

function normalize_email(mixed $value): string
{
    return strtolower(normalize_text($value));
}

function normalize_roll(mixed $value): string
{
    return normalize_text($value);
}

function validate_person_name(mixed $value, string $label): array
{
    $clean = normalize_text($value);
    if ($clean === '') {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} is required."];
    }
    $len = mb_strlen($clean);
    if ($len < 2 || $len > 80) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between 2 and 80 characters."];
    }
    if (!preg_match('/\p{L}/u', $clean) || !preg_match('/^[\p{L}\p{M}][\p{L}\p{M}\s\'.-]{1,79}$/u', $clean)) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must contain letters and valid name characters only."];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_email_field(mixed $value, string $label = 'Email address'): array
{
    $clean = normalize_email($value);
    if ($clean === '') {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} is required."];
    }
    if (strlen($clean) > 254 || !filter_var($clean, FILTER_VALIDATE_EMAIL)) {
        return ['valid' => false, 'value' => $clean, 'error' => "Enter a valid {$label}."];
    }
    $domain = explode('@', $clean)[1] ?? '';
    $parts = explode('.', $domain);
    $tld = end($parts) ?: '';
    if (strlen($tld) < 2 || ctype_digit($tld)) {
        return ['valid' => false, 'value' => $clean, 'error' => "Enter a valid {$label} domain."];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_phone_field(mixed $value, string $label = 'Phone number', bool $required = true): array
{
    $raw = normalize_text($value);
    if ($raw === '') {
        if (!$required) {
            return ['valid' => true, 'value' => ''];
        }
        return ['valid' => false, 'value' => '', 'error' => "{$label} is required."];
    }
    if (!preg_match('/^[+\d][\d\s().-]{6,22}$/', $raw)) {
        return ['valid' => false, 'value' => $raw, 'error' => "Enter a valid {$label}."];
    }
    $digits = preg_replace('/\D/', '', $raw) ?: '';
    $len = strlen($digits);
    if ($len < 7 || $len > 15 || preg_match('/^(\d)\1+$/', $digits)) {
        return ['valid' => false, 'value' => $raw, 'error' => "{$label} must include 7 to 15 real digits."];
    }
    $normalized = str_starts_with($raw, '+') ? ('+' . $digits) : $digits;
    return ['valid' => true, 'value' => $normalized];
}

function validate_org_name(mixed $value, string $label): array
{
    $clean = normalize_text($value);
    if ($clean === '') {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} is required."];
    }
    $len = mb_strlen($clean);
    if ($len < 2 || $len > 160) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between 2 and 160 characters."];
    }
    if (!preg_match('/\p{L}/u', $clean)) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must include letters."];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_text_len(mixed $value, string $label, int $min = 1, int $max = 200, bool $required = true, bool $requireLetters = false): array
{
    $clean = normalize_text($value);
    if ($clean === '') {
        if (!$required) {
            return ['valid' => true, 'value' => ''];
        }
        return ['valid' => false, 'value' => '', 'error' => "{$label} is required."];
    }
    $len = mb_strlen($clean);
    if ($len < $min || $len > $max) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between {$min} and {$max} characters."];
    }
    if ($requireLetters && !preg_match('/\p{L}/u', $clean)) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must contain readable text."];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_roll_number(mixed $value): array
{
    $clean = normalize_roll($value);
    if ($clean === '') {
        return ['valid' => false, 'value' => '', 'error' => 'Roll or enrollment number is required.'];
    }
    if (!preg_match('/^\d+$/', $clean)) {
        return ['valid' => false, 'value' => $clean, 'error' => 'Roll or enrollment number must contain digits only.'];
    }
    if (!preg_match('/^\d{2,32}$/', $clean)) {
        return ['valid' => false, 'value' => $clean, 'error' => 'Roll or enrollment number must be between 2 and 32 digits.'];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_calendar_year(mixed $value, string $label, bool $required = true): array
{
    $clean = normalize_text(is_int($value) || is_float($value) ? (string)$value : $value);
    if ($clean === '') {
        if (!$required) {
            return ['valid' => true, 'value' => ''];
        }
        return ['valid' => false, 'value' => '', 'error' => "{$label} is required. Enter a 4-digit calendar year (for example, 2023)."];
    }
    if (!preg_match('/^\d+$/', $clean)) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be a valid 4-digit year using digits only (for example, 2023)."];
    }
    if (strlen($clean) !== 4) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be exactly 4 digits (for example, 2023)."];
    }
    $yearNum = (int)$clean;
    $maxYear = (int)gmdate('Y') + 10;
    if ($yearNum < 1950 || $yearNum > $maxYear) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be a valid year between 1950 and {$maxYear}."];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_password_strength(string $password): ?string
{
    if (strlen($password) < 8) {
        return 'Password must be at least 8 characters long.';
    }
    if (!preg_match('/[A-Za-z]/', $password) || !preg_match('/\d/', $password)) {
        return 'Password must include both letters and at least one number.';
    }
    return null;
}

function validate_safe_url(mixed $value, string $label, bool $required = false): array
{
    $clean = normalize_text($value);
    if ($clean === '') {
        if (!$required) {
            return ['valid' => true, 'value' => ''];
        }
        return ['valid' => false, 'value' => '', 'error' => "{$label} is required."];
    }
    if (strlen($clean) > 255 || !filter_var($clean, FILTER_VALIDATE_URL)) {
        return ['valid' => false, 'value' => $clean, 'error' => "Enter a valid {$label}."];
    }
    $scheme = strtolower((string)parse_url($clean, PHP_URL_SCHEME));
    if (!in_array($scheme, ['http', 'https'], true)) {
        return ['valid' => false, 'value' => $clean, 'error' => "{$label} must use http or https."];
    }
    return ['valid' => true, 'value' => $clean];
}

function validate_date_str(mixed $value, string $label, bool $required = false): array
{
    $clean = normalize_text($value);
    if ($clean === '') {
        if (!$required) {
            return ['valid' => true, 'value' => null];
        }
        return ['valid' => false, 'value' => null, 'error' => "{$label} is required."];
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $clean)) {
        return ['valid' => false, 'value' => null, 'error' => "{$label} must be in YYYY-MM-DD format."];
    }
    [$y, $m, $d] = array_map('intval', explode('-', $clean));
    if ($y < 1900 || $y > 9999) {
        return ['valid' => false, 'value' => null, 'error' => "{$label} must include a valid 4-digit year (1900–9999)."];
    }
    if (!checkdate($m, $d, $y)) {
        return ['valid' => false, 'value' => null, 'error' => "{$label} is not a valid calendar date."];
    }
    return ['valid' => true, 'value' => $clean];
}

function parse_tag_list(mixed $value): array
{
    if (is_array($value)) {
        $items = $value;
    } elseif (is_string($value)) {
        $items = explode(',', $value);
    } else {
        return [];
    }
    $out = [];
    $seen = [];
    foreach ($items as $item) {
        $clean = normalize_text((string)$item);
        if ($clean === '') {
            continue;
        }
        $key = strtolower($clean);
        if (!isset($seen[$key])) {
            $seen[$key] = true;
            $out[] = $clean;
        }
    }
    return $out;
}

// ============================================================================
// Domain Catalog & Role Permissions
// ============================================================================

function role_definitions(): array
{
    return [
        [
            'code' => 'student',
            'name' => 'Student',
            'description' => 'Student building certificate-backed skills, applications, and portfolio',
            'permissions' => ['student.manage_portfolio'],
        ],
        [
            'code' => 'faculty',
            'name' => 'Faculty Member',
            'description' => 'Faculty exploring approved programs and industry collaborations',
            'permissions' => ['faculty.manage_collaborations'],
        ],
        [
            'code' => 'company',
            'name' => 'Company Recruiter',
            'description' => 'Industry partner submitting opportunities, training, and events',
            'permissions' => ['company.submit_posts'],
        ],
        [
            'code' => 'institution',
            'name' => 'Institution Staff',
            'description' => 'Academic institution verifying affiliations and routing approved offerings',
            'permissions' => ['institute.verify_members', 'institute.review_posts'],
        ],
        [
            'code' => 'admin',
            'name' => 'Platform Admin',
            'description' => 'Authorized platform administrator managing verification, governance, and audit logs',
            'permissions' => ['auth.verify_institutes_companies', 'admin.manage_governance'],
        ],
    ];
}

function permission_descriptions(): array
{
    return [
        'auth.verify_institutes_companies' => 'Verify or restrict institution and company accounts',
        'institute.verify_members' => 'Verify affiliated student and faculty accounts',
        'institute.review_posts' => 'Approve, return, or reject company opportunities and training',
        'company.submit_posts' => 'Submit opportunities and training programs to institutions',
        'student.manage_portfolio' => 'Manage student profile, certificates, applications, and portfolio',
        'faculty.manage_collaborations' => 'Initiate and respond to faculty-company collaborations',
        'admin.manage_governance' => 'View centralized summaries, manage access states, and view audit logs',
    ];
}

function default_permissions_for_role(string $role): array
{
    foreach (role_definitions() as $def) {
        if ($def['code'] === $role) {
            return $def['permissions'];
        }
    }
    return [];
}

function portal_catalog(): array
{
    return [
        'studyYears' => [
            'First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Fifth Year',
            'Postgraduate Year 1', 'Postgraduate Year 2', 'Doctoral / PhD',
        ],
        'departments' => [
            'Computer Science & Engineering', 'Information Technology',
            'Electronics & Communication Engineering', 'Electrical Engineering',
            'Mechanical Engineering', 'Civil Engineering', 'Chemical Engineering',
            'Biotechnology', 'Mathematics', 'Physics', 'Chemistry',
            'Management Studies', 'Commerce & Economics', 'Humanities & Social Sciences', 'Design',
        ],
        'courses' => [
            'B.Tech / B.E.', 'B.Sc', 'B.Com', 'B.A.', 'BBA', 'BCA', 'B.Des',
            'M.Tech / M.E.', 'M.Sc', 'MBA', 'MCA', 'M.A.', 'Ph.D.', 'Diploma',
        ],
        'facultyDesignations' => [
            'Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer',
            'Senior Lecturer', 'Visiting Faculty', 'Adjunct Faculty',
            'Research Professor', 'Head of Department',
        ],
        'verificationStatuses' => ['Pending verification', 'Verified', 'Needs correction', 'Rejected'],
        'documentStatuses' => ['Uploaded', 'Verification Pending', 'Verified', 'Action Required'],
        'certificateStatuses' => ['Verification Pending', 'Verified', 'Action Required'],
        'documentTypes' => [
            'Academic Transcript / Marksheet', 'Enrollment / Bonafide Letter',
            'Government / Student ID', 'Resume / CV',
            'Internship / Project Letter', 'Other Supporting Document',
        ],
        'applicationStatuses' => ['Applied', 'Under Review', 'Shortlisted', 'Interview', 'Selected', 'Rejected'],
        'opportunityTypes' => [
            'Job', 'Internship', 'Faculty Internship', 'Apprenticeship',
            'Industrial Training', 'FDP', 'Training / Certification', 'Workshop',
            'Seminar', 'Project', 'Research Project', 'Consultancy',
            'Mentorship', 'Live Industry Project',
        ],
        'deliveryModes' => ['On-site', 'Remote', 'Hybrid'],
        'eventTypes' => [
            'Guest Lecture', 'Workshop', 'Seminar', 'Technical Event',
            'Training Session', 'Mentorship', 'Innovation Challenge', 'Live Project',
        ],
        'collaborationTypes' => [
            'FDP', 'Training', 'Workshop', 'Seminar / Guest Lecture',
            'Research', 'Consultancy', 'Mentorship', 'Live Industry Project',
        ],
        'facultyCollaborationInterests' => [
            'FDPs', 'Industrial Training', 'Workshops & Seminars',
            'Emerging-Technology Training', 'Research Collaboration',
            'Consultancy', 'Mentorship', 'Live Industry Projects',
        ],
        'internshipProgressStatuses' => ['Active', 'In Progress', 'Milestone Review', 'Completed', 'Withdrawn'],
        'trainingCategories' => ['Course', 'Certification', 'Workshop', 'Mentorship', 'FDP', 'Industrial Training'],
        'backlogRules' => ['No backlog restriction', 'No active backlogs', 'Up to 1 active backlog', 'Up to 2 active backlogs'],
        'proficiencyLevels' => ['Foundational', 'Intermediate', 'Advanced', 'Production / Research'],
        'currencies' => ['INR', 'USD', 'EUR', 'GBP', 'SGD'],
        'uploadConfig' => [
            'maxFileSizeBytes' => 5 * 1024 * 1024,
            'maxFileSizeLabel' => '5 MB',
            'allowedExtensions' => ['.pdf', '.png', '.jpg', '.jpeg'],
            'allowedMimeTypes' => ['application/pdf', 'image/png', 'image/jpeg'],
            'description' => 'PDF, PNG, or JPG files up to 5 MB.',
        ],
    ];
}

// ============================================================================
// Authentication, Sessions & Role Guards (MySQL-backed)
// ============================================================================

function session_cookie_name(): string
{
    return env_value('SESSION_COOKIE_NAME', 'portal_session') ?: 'portal_session';
}

function session_cookie_options(int $expires): array
{
    $isProd = strtolower(env_value('APP_ENV', '')) === 'production';
    $proto = strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    $isHttps = $isProd || $proto === 'https' || (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    return [
        'expires' => $expires,
        'path' => '/',
        'httponly' => true,
        'samesite' => $isHttps ? 'None' : 'Lax',
        'secure' => $isHttps,
    ];
}

function create_user_session(string $userId): array
{
    $token = bin2hex(random_bytes(32));
    $csrf = bin2hex(random_bytes(32));
    $ttl = max(3600, (int)env_value('SESSION_TTL_SECONDS', '86400'));
    $expiresAt = gmdate('Y-m-d H:i:s', time() + $ttl);

    $pdo = db();
    $pdo->prepare('DELETE FROM user_sessions WHERE expires_at < UTC_TIMESTAMP()')->execute();
    $pdo->prepare('INSERT INTO user_sessions (token, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)')
        ->execute([$token, $userId, $csrf, $expiresAt]);

    setcookie(session_cookie_name(), $token, session_cookie_options(time() + $ttl));

    return ['token' => $token, 'csrfToken' => $csrf];
}

function clear_user_session(): void
{
    $cookieName = session_cookie_name();
    $token = $_COOKIE[$cookieName] ?? '';
    if (is_string($token) && $token !== '') {
        try {
            db()->prepare('DELETE FROM user_sessions WHERE token = ?')->execute([$token]);
        } catch (Throwable $e) {
            // Ignore cleanup failure
        }
    }
    setcookie($cookieName, '', session_cookie_options(time() - 3600));
}

function load_full_user_by_id(string $userId): ?array
{
    $sql = "
        SELECT u.*,
               i.name AS institution_name,
               i.verification_status AS institution_verification_status,
               i.is_active AS institution_is_active,
               c.name AS company_name,
               c.verification_status AS company_verification_status,
               c.is_active AS company_is_active,
               sp.department AS student_department, sp.program AS student_program,
               sp.study_year AS student_study_year, sp.enrollment_number AS student_enrollment_number,
               fp.department AS faculty_department, fp.designation AS faculty_designation,
               isp.office AS staff_office, isp.designation AS staff_designation
        FROM users u
        LEFT JOIN institutions i ON i.id = u.institution_id
        LEFT JOIN companies c ON c.id = u.company_id
        LEFT JOIN student_profiles sp ON sp.user_id = u.id
        LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
        LEFT JOIN institution_staff_profiles isp ON isp.user_id = u.id
        WHERE u.id = ?
        LIMIT 1
    ";
    $stmt = db()->prepare($sql);
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function sanitize_user(array $row): array
{
    $role = $row['role'];
    $out = [
        'id' => $row['id'],
        'role' => $role,
        'email' => $row['email'],
        'fullName' => $row['full_name'] ?? '',
        'phone' => $row['phone'] ?? '',
        'verificationStatus' => $row['verification_status'],
        'accountStatus' => $row['account_status'] ?? (((int)$row['is_active'] === 1) ? 'Active' : 'Restricted'),
        'isActive' => (int)$row['is_active'] === 1 && ($row['account_status'] ?? 'Active') === 'Active',
        'restrictedReason' => $row['restricted_reason'] ?? null,
        'permissions' => json_arr($row['permissions_json'] ?? null) ?: default_permissions_for_role($role),
        'createdAt' => to_iso($row['created_at'] ?? null),
    ];

    if ($role === 'student') {
        $out['institutionId'] = $row['institution_id'];
        $out['institutionName'] = $row['institution_name'] ?? '';
        $out['department'] = $row['student_department'] ?? '';
        $out['program'] = $row['student_program'] ?? '';
        $out['studyYear'] = $row['student_study_year'] ?? '';
        $out['enrollmentNumber'] = $row['student_enrollment_number'] ?? '';
    } elseif ($role === 'faculty') {
        $out['institutionId'] = $row['institution_id'];
        $out['institutionName'] = $row['institution_name'] ?? '';
        $out['department'] = $row['faculty_department'] ?? '';
        $out['designation'] = $row['faculty_designation'] ?? '';
    } elseif ($role === 'institution') {
        $out['institutionId'] = $row['institution_id'];
        $out['institutionName'] = $row['institution_name'] ?? '';
        if (!empty($row['staff_office'])) {
            $out['office'] = $row['staff_office'];
        }
        if (!empty($row['staff_designation'])) {
            $out['designation'] = $row['staff_designation'];
        }
    } elseif ($role === 'company') {
        $out['companyId'] = $row['company_id'];
        $out['companyName'] = $row['company_name'] ?? '';
        $out['recruiterName'] = $row['full_name'] ?? '';
        $out['recruiterRole'] = $row['recruiter_role'] ?? '';
        $out['recruiterPhone'] = $row['phone'] ?? '';
    }

    return $out;
}

function current_auth_context(): ?array
{
    $token = $_COOKIE[session_cookie_name()] ?? '';
    if (!is_string($token) || strlen($token) < 32) {
        return null;
    }
    $stmt = db()->prepare('SELECT token, user_id, csrf_token, expires_at FROM user_sessions WHERE token = ? AND expires_at > UTC_TIMESTAMP() LIMIT 1');
    $stmt->execute([$token]);
    $session = $stmt->fetch();
    if (!$session) {
        return null;
    }
    $user = load_full_user_by_id($session['user_id']);
    if (!$user) {
        return null;
    }
    return [
        'user' => $user,
        'csrfToken' => $session['csrf_token'],
        'sessionToken' => $session['token'],
    ];
}

function require_auth(bool $checkCsrf = true): array
{
    $ctx = current_auth_context();
    if (!$ctx) {
        throw new ApiException(401, 'Authentication required.');
    }
    $u = $ctx['user'];
    if ((int)$u['is_active'] !== 1 || ($u['account_status'] ?? 'Active') !== 'Active') {
        throw new ApiException(403, 'Your account has been deactivated or restricted.');
    }

    if ($checkCsrf && in_array(request_method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
        $headerCsrf = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!is_string($headerCsrf) || $headerCsrf === '' || !hash_equals($ctx['csrfToken'], $headerCsrf)) {
            throw new ApiException(403, 'Security token missing or invalid. Refresh the page and try again.');
        }
    }

    return $ctx;
}

function require_role(string|array $roles, bool $requireVerified = false, bool $checkCsrf = true): array
{
    $ctx = require_auth($checkCsrf);
    $u = $ctx['user'];
    $allowed = is_array($roles) ? $roles : [$roles];
    if (!in_array($u['role'], $allowed, true)) {
        throw new ApiException(403, 'You are not authorized to perform this action.');
    }

    if ($requireVerified) {
        if ($u['verification_status'] !== 'Verified') {
            throw new ApiException(403, 'Your account must be verified before accessing this action.');
        }
        if (in_array($u['role'], ['student', 'faculty', 'institution'], true)) {
            if (($u['institution_verification_status'] ?? '') !== 'Verified' || (int)($u['institution_is_active'] ?? 0) !== 1) {
                throw new ApiException(403, 'Your affiliated institution must be active and verified by Platform Admin.');
            }
        }
        if ($u['role'] === 'company') {
            if (($u['company_verification_status'] ?? '') !== 'Verified' || (int)($u['company_is_active'] ?? 0) !== 1) {
                throw new ApiException(403, 'Your company must be active and verified by Platform Admin.');
            }
        }
    }

    return $ctx;
}

// ============================================================================
// Secure File Uploads (Certificates & Student Documents)
// ============================================================================

function upload_base_dir(): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'uploads';
}

function resolve_upload_path(string $relativePath): string
{
    $clean = ltrim(str_replace(['..', '\\'], ['', '/'], $relativePath), '/');
    return upload_base_dir() . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $clean);
}

function multipart_put_data(): array
{
    static $parsed = null;
    if ($parsed !== null) {
        return $parsed;
    }
    $parsed = ['fields' => [], 'files' => []];
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    if (!preg_match('/boundary=(?:"([^"]+)"|([^\s;]+))/i', $ct, $m)) {
        return $parsed;
    }
    $boundary = $m[1] !== '' ? $m[1] : $m[2];
    $raw = file_get_contents('php://input');
    if (!is_string($raw) || $raw === '') {
        return $parsed;
    }

    $parts = explode('--' . $boundary, $raw);
    foreach ($parts as $part) {
        if ($part === '' || $part === "--\r\n" || $part === "--") {
            continue;
        }
        $part = ltrim($part, "\r\n");
        $sepPos = strpos($part, "\r\n\r\n");
        if ($sepPos === false) {
            continue;
        }
        $rawHeaders = substr($part, 0, $sepPos);
        $body = substr($part, $sepPos + 4);
        if (str_ends_with($body, "\r\n")) {
            $body = substr($body, 0, -2);
        }
        if (!preg_match('/name="([^"]+)"/', $rawHeaders, $nm)) {
            continue;
        }
        $fieldName = $nm[1];
        if (preg_match('/filename="([^"]*)"/', $rawHeaders, $fn)) {
            $filename = $fn[1];
            if ($filename !== '') {
                $tmp = tempnam(sys_get_temp_dir(), 'putup_');
                if ($tmp !== false) {
                    file_put_contents($tmp, $body);
                    $parsed['files'][$fieldName] = [
                        'name' => $filename,
                        'tmp_name' => $tmp,
                        'size' => strlen($body),
                        'error' => UPLOAD_ERR_OK,
                        'is_put_temp' => true,
                    ];
                }
            }
        } else {
            $parsed['fields'][$fieldName] = $body;
        }
    }
    return $parsed;
}

function form_post_fields(): array
{
    if (request_method() === 'PUT' && str_contains(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data')) {
        return multipart_put_data()['fields'];
    }
    return $_POST;
}

function save_uploaded_file(string $fieldName, string $subFolder): array
{
    $filesSource = $_FILES;
    if (request_method() === 'PUT' && str_contains(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'multipart/form-data')) {
        $filesSource = multipart_put_data()['files'];
    }
    if (!isset($filesSource[$fieldName]) || !is_array($filesSource[$fieldName])) {
        throw new ApiException(400, 'Attach a PDF, PNG, or JPG file.', [$fieldName => 'File attachment is required.']);
    }
    $file = $filesSource[$fieldName];
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new ApiException(400, 'File upload failed or exceeded allowed limits.', [$fieldName => 'Upload a valid PDF, PNG, or JPG file up to 5 MB.']);
    }

    $maxBytes = (int)env_value('UPLOAD_MAX_BYTES', '5242880');
    $size = (int)($file['size'] ?? 0);
    if ($size <= 0 || $size > $maxBytes) {
        throw new ApiException(400, 'Uploaded file must be between 1 byte and 5 MB.', [$fieldName => 'File size must not exceed 5 MB.']);
    }

    $origName = basename((string)($file['name'] ?? 'document'));
    $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
    if (!in_array($ext, ['pdf', 'png', 'jpg', 'jpeg'], true)) {
        throw new ApiException(400, 'Only PDF, PNG, and JPG files are allowed.', [$fieldName => 'Unsupported file extension.']);
    }

    $tmpPath = (string)($file['tmp_name'] ?? '');
    $isPutTemp = !empty($file['is_put_temp']);
    if ($tmpPath === '' || (!$isPutTemp && !is_uploaded_file($tmpPath)) || !is_file($tmpPath)) {
        throw new ApiException(400, 'Invalid uploaded file.');
    }

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string)$finfo->file($tmpPath);
    $allowedMimes = [
        'pdf' => ['application/pdf'],
        'png' => ['image/png'],
        'jpg' => ['image/jpeg', 'image/pjpeg'],
        'jpeg' => ['image/jpeg', 'image/pjpeg'],
    ];
    if (!in_array($mime, $allowedMimes[$ext] ?? [], true)) {
        if ($isPutTemp) {
            @unlink($tmpPath);
        }
        throw new ApiException(400, 'Uploaded file content does not match its extension.', [$fieldName => 'Invalid file format.']);
    }

       $safeFolder = preg_replace('/[^a-zA-Z0-9_-]/', '', $subFolder) ?: 'files';
    $storedName = uuid_v4() . '.' . $ext;
    $relativePath = $safeFolder . '/' . $storedName;
    $canonicalMime = $mime === 'image/pjpeg' ? 'image/jpeg' : $mime;

    $bytes = @file_get_contents($tmpPath);
    if ($bytes === false) {
        if ($isPutTemp) {
            @unlink($tmpPath);
        }
        throw new ApiException(500, 'Could not read the uploaded file.');
    }

    try {
        ensure_stored_files_table();
        $stmt = db()->prepare('
            INSERT INTO stored_files (storage_path, mime_type, file_size, content)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE mime_type = VALUES(mime_type), file_size = VALUES(file_size), content = VALUES(content)
        ');
        $stmt->bindValue(1, $relativePath, PDO::PARAM_STR);
        $stmt->bindValue(2, $canonicalMime, PDO::PARAM_STR);
        $stmt->bindValue(3, $size, PDO::PARAM_INT);
        $stmt->bindValue(4, $bytes, PDO::PARAM_LOB);
        $stmt->execute();
    } catch (Throwable $e) {
        if ($isPutTemp) {
            @unlink($tmpPath);
        }
        throw new ApiException(500, 'Could not store the uploaded file.');
    }

    $destDir = upload_base_dir() . DIRECTORY_SEPARATOR . $safeFolder;
    if (is_dir($destDir) || @mkdir($destDir, 0775, true)) {
        $destPath = $destDir . DIRECTORY_SEPARATOR . $storedName;
        $moved = $isPutTemp ? @rename($tmpPath, $destPath) : @move_uploaded_file($tmpPath, $destPath);
        if (!$moved && $isPutTemp) {
            @copy($tmpPath, $destPath);
        }
    }
    if ($isPutTemp && is_file($tmpPath)) {
        @unlink($tmpPath);
    }

    return [
        'fileName' => $origName,
        'mimeType' => $canonicalMime,
        'fileSize' => $size,
        'storagePath' => $relativePath,
    ];
}

function delete_upload_file(?string $relativePath): void
{
    if ($relativePath === null || $relativePath === '') {
        return;
    }
    $cleanPath = ltrim(str_replace(['..', '\\'], ['', '/'], $relativePath), '/');
    try {
        ensure_stored_files_table();
        db()->prepare('DELETE FROM stored_files WHERE storage_path = ?')->execute([$cleanPath]);
    } catch (Throwable $e) {
        // Ignore DB cleanup failure
    }
    $full = resolve_upload_path($relativePath);
    if (is_file($full)) {
        @unlink($full);
    }
}

// ============================================================================
// Audit Logs, Verification History, & Notifications
// ============================================================================

function record_audit_log(array $entry): void
{
    $id = uuid_v4();
    $stmt = db()->prepare('
        INSERT INTO audit_logs
            (id, actor_user_id, actor_role, actor_name, action, target_type, target_id, target_label, institution_id, company_id, reason, result, metadata_json, ip_address)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        $id,
        $entry['actorUserId'] ?? null,
        $entry['actorRole'] ?? null,
        $entry['actorName'] ?? null,
        $entry['action'],
        $entry['targetType'] ?? 'system',
        $entry['targetId'] ?? null,
        $entry['targetLabel'] ?? null,
        $entry['institutionId'] ?? null,
        $entry['companyId'] ?? null,
        $entry['reason'] ?? null,
        $entry['result'] ?? 'success',
        isset($entry['metadata']) ? json_encode_safe($entry['metadata']) : null,
        $entry['ipAddress'] ?? client_ip(),
    ]);
}

function record_verification(array $entry): void
{
    $stmt = db()->prepare('
        INSERT INTO verification_history
            (id, target_type, target_id, target_user_id, target_name, institution_id, outcome, reason, decided_by_user_id, decided_by_name, decided_by_role)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        uuid_v4(),
        $entry['targetType'],
        $entry['targetId'],
        $entry['targetUserId'] ?? null,
        $entry['targetName'],
        $entry['institutionId'] ?? null,
        $entry['outcome'],
        $entry['reason'],
        $entry['decidedByUserId'] ?? null,
        $entry['decidedByName'],
        $entry['decidedByRole'],
    ]);
}

function create_notification(string $userId, array $data): void
{
    db()->prepare('
        INSERT INTO notifications (id, user_id, type, title, message, target_module, target_view, target_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ')->execute([
        uuid_v4(),
        $userId,
        $data['type'] ?? 'info',
        mb_substr((string)($data['title'] ?? 'Notification'), 0, 180),
        (string)($data['message'] ?? ''),
        $data['targetModule'] ?? null,
        $data['targetView'] ?? null,
        $data['targetId'] ?? null,
    ]);
}

function notify_role_users(string $role, array $data, ?string $institutionId = null, ?string $companyId = null): void
{
    $sql = 'SELECT id FROM users WHERE role = ? AND is_active = 1';
    $params = [$role];
    if ($institutionId !== null) {
        $sql .= ' AND institution_id = ?';
        $params[] = $institutionId;
    }
    if ($companyId !== null) {
        $sql .= ' AND company_id = ?';
        $params[] = $companyId;
    }
    $stmt = db()->prepare($sql);
    $stmt->execute($params);
    foreach ($stmt->fetchAll() as $row) {
        create_notification($row['id'], $data);
    }
}

// ============================================================================
// Shared Opportunity / Training / Event Evaluation Helpers
// ============================================================================

function compute_opportunity_effective_status(array $opp): string
{
    $status = $opp['status'] ?? 'Active';
    if ($status === 'Active' && !empty($opp['deadline'])) {
        $today = gmdate('Y-m-d');
        if ($opp['deadline'] < $today) {
            return 'Expired';
        }
    }
    return $status;
}

function evaluate_student_eligibility(array $opp, array $studentProfile, array $studentSkills, array $studentDocs): array
{
    $mandatory = json_arr($opp['mandatory_eligibility_json'] ?? null);
    $preferred = json_arr($opp['preferred_eligibility_json'] ?? null);
    $reqDocs = json_arr($opp['required_documents_json'] ?? null);
    $oppSkills = json_arr($opp['skills_json'] ?? null);
    $prefSkills = is_array($preferred['preferredSkills'] ?? null) ? $preferred['preferredSkills'] : [];
    $settings = json_arr($studentProfile['portfolio_settings_json'] ?? null);
    $cgpaNotApplicable = !empty($settings['cgpaNotApplicable']);

    $blockers = [];
    $notes = [];
    $checks = [];
    $hasUnmet = false;
    $hasAwaiting = false;

    if (!empty($mandatory['minCgpa']) && is_numeric($mandatory['minCgpa'])) {
        $reqCgpa = (float)$mandatory['minCgpa'];
        $stuCgpa = $studentProfile['cgpa'] !== null ? (float)$studentProfile['cgpa'] : null;
        if ($cgpaNotApplicable) {
            $hasUnmet = true;
            $msg = "Minimum CGPA {$reqCgpa} is required for this opportunity (your profile marks CGPA as not applicable).";
            $blockers[] = $msg;
            $checks[] = ['criterion' => "Minimum CGPA ({$reqCgpa})", 'status' => 'unmet', 'detail' => $msg];
        } elseif ($stuCgpa === null) {
            $hasAwaiting = true;
            $msg = "Add your CGPA in My Profile (minimum {$reqCgpa} required).";
            $blockers[] = $msg;
            $checks[] = ['criterion' => "Minimum CGPA ({$reqCgpa})", 'status' => 'awaiting', 'detail' => $msg];
        } elseif ($stuCgpa < $reqCgpa) {
            $hasUnmet = true;
            $msg = "Minimum CGPA {$reqCgpa} required (yours: {$stuCgpa}).";
            $blockers[] = $msg;
            $checks[] = ['criterion' => "Minimum CGPA ({$reqCgpa})", 'status' => 'unmet', 'detail' => $msg];
        } else {
            $checks[] = ['criterion' => "Minimum CGPA ({$reqCgpa})", 'status' => 'met', 'detail' => "Your recorded CGPA ({$stuCgpa}) meets the {$reqCgpa} requirement."];
        }
    }

    if (!empty($mandatory['departments']) && is_array($mandatory['departments'])) {
        $deptsLower = array_map('strtolower', $mandatory['departments']);
        $stuDept = (string)($studentProfile['department'] ?? '');
        if (!in_array(strtolower($stuDept), $deptsLower, true)) {
            $hasUnmet = true;
            $msg = 'Eligible departments: ' . implode(', ', $mandatory['departments']) . '.';
            $blockers[] = $msg;
            $checks[] = ['criterion' => 'Department', 'status' => 'unmet', 'detail' => $msg];
        } else {
            $checks[] = ['criterion' => 'Department', 'status' => 'met', 'detail' => "{$stuDept} is eligible."];
        }
    }

    if (!empty($mandatory['programs']) && is_array($mandatory['programs'])) {
        $progsLower = array_map('strtolower', $mandatory['programs']);
        $stuProg = (string)($studentProfile['program'] ?? '');
        if (!in_array(strtolower($stuProg), $progsLower, true)) {
            $hasUnmet = true;
            $msg = 'Eligible courses/programs: ' . implode(', ', $mandatory['programs']) . '.';
            $blockers[] = $msg;
            $checks[] = ['criterion' => 'Course / program', 'status' => 'unmet', 'detail' => $msg];
        } else {
            $checks[] = ['criterion' => 'Course / program', 'status' => 'met', 'detail' => "{$stuProg} is eligible."];
        }
    }

    if (!empty($mandatory['studyYears']) && is_array($mandatory['studyYears'])) {
        $yearsLower = array_map('strtolower', $mandatory['studyYears']);
        $stuYear = (string)($studentProfile['study_year'] ?? '');
        if (!in_array(strtolower($stuYear), $yearsLower, true)) {
            $hasUnmet = true;
            $msg = 'Eligible study years: ' . implode(', ', $mandatory['studyYears']) . '.';
            $blockers[] = $msg;
            $checks[] = ['criterion' => 'Study year', 'status' => 'unmet', 'detail' => $msg];
        } else {
            $checks[] = ['criterion' => 'Study year', 'status' => 'met', 'detail' => "{$stuYear} meets the study year criteria."];
        }
    }

    // Availability is optional unless explicitly required by a specific opportunity
    if (!empty($mandatory['requireAvailability'])) {
        $availVal = normalize_text($studentProfile['availability'] ?? '');
        if ($availVal === '') {
            $hasAwaiting = true;
            $msg = 'This opportunity requires an Available from entry in My Profile.';
            $blockers[] = $msg;
            $checks[] = ['criterion' => 'Available from', 'status' => 'awaiting', 'detail' => $msg];
        } else {
            $checks[] = ['criterion' => 'Available from', 'status' => 'met', 'detail' => "Recorded availability: {$availVal}."];
        }
    }

    $docByType = [];
    foreach ($studentDocs as $doc) {
        $dt = strtolower((string)$doc['documentType']);
        if (!isset($docByType[$dt]) || $doc['status'] === 'Verified') {
            $docByType[$dt] = $doc;
        }
    }

    $requireVerifiedDocs = !empty($mandatory['requireVerifiedDocuments']);
    $missingDocuments = [];
    $documentStatuses = [];
    foreach ($reqDocs as $reqDoc) {
        $reqLabel = is_string($reqDoc) ? $reqDoc : (string)($reqDoc['documentType'] ?? $reqDoc['title'] ?? '');
        if ($reqLabel === '') {
            continue;
        }
        $matchedDoc = $docByType[strtolower($reqLabel)] ?? null;
        if (!$matchedDoc) {
            $hasAwaiting = true;
            $missingDocuments[] = $reqLabel;
            $checks[] = [
                'criterion' => "Required document: {$reqLabel}",
                'status' => 'awaiting',
                'detail' => "Upload \"{$reqLabel}\" in My Profile > Documents before applying.",
            ];
            $documentStatuses[] = ['requiredDocument' => $reqLabel, 'status' => 'Missing', 'documentId' => null];
        } elseif ($matchedDoc['status'] === 'Action Required') {
            $hasAwaiting = true;
            $missingDocuments[] = $reqLabel;
            $checks[] = [
                'criterion' => "Required document: {$reqLabel}",
                'status' => 'awaiting',
                'detail' => "\"{$matchedDoc['title']}\" needs correction. Replace it in My Profile.",
            ];
            $documentStatuses[] = [
                'requiredDocument' => $reqLabel,
                'status' => $matchedDoc['status'],
                'documentId' => $matchedDoc['id'],
                'actionReason' => $matchedDoc['actionReason'] ?? null,
            ];
        } elseif ($requireVerifiedDocs && $matchedDoc['status'] !== 'Verified') {
            $hasAwaiting = true;
            $missingDocuments[] = $reqLabel;
            $checks[] = [
                'criterion' => "Required document: {$reqLabel}",
                'status' => 'awaiting',
                'detail' => "\"{$matchedDoc['title']}\" is currently \"{$matchedDoc['status']}\". Verified status is required.",
            ];
            $documentStatuses[] = [
                'requiredDocument' => $reqLabel,
                'status' => $matchedDoc['status'],
                'documentId' => $matchedDoc['id'],
            ];
        } else {
            $checks[] = [
                'criterion' => "Required document: {$reqLabel}",
                'status' => 'met',
                'detail' => "\"{$matchedDoc['title']}\" ({$matchedDoc['status']}).",
            ];
            $documentStatuses[] = [
                'requiredDocument' => $reqLabel,
                'status' => $matchedDoc['status'],
                'documentId' => $matchedDoc['id'],
            ];
        }
    }
    if (!empty($missingDocuments)) {
        $blockers[] = 'Missing or unverified required document(s): ' . implode(', ', $missingDocuments) . '.';
    }

    if (empty($checks)) {
        $checks[] = ['criterion' => 'Institutional verification', 'status' => 'met', 'detail' => 'Open to eligible verified students in your institution.'];
    }

    // Skill match (preferred/informational unless mandatory skills specified)
    $stuSkillMap = [];
    foreach ($studentSkills as $sk) {
        $k = strtolower((string)($sk['skillName'] ?? $sk['skill_name'] ?? ''));
        if ($k === '') {
            continue;
        }
        $st = (string)($sk['verificationStatus'] ?? $sk['verification_status'] ?? 'Verification Pending');
        if (!isset($stuSkillMap[$k]) || $st === 'Verified') {
            $stuSkillMap[$k] = $st;
        }
    }

    $matched = [];
    $matchedVerifiedRequired = [];
    $matchedUnverifiedRequired = [];
    $missingSkills = [];
    foreach ($oppSkills as $reqSk) {
        $k = strtolower((string)$reqSk);
        if (isset($stuSkillMap[$k])) {
            $matched[] = $reqSk;
            if ($stuSkillMap[$k] === 'Verified') {
                $matchedVerifiedRequired[] = $reqSk;
            } else {
                $matchedUnverifiedRequired[] = ['skill' => $reqSk, 'status' => $stuSkillMap[$k]];
            }
        } else {
            $missingSkills[] = $reqSk;
        }
    }

    $matchedPreferred = [];
    $missingPreferred = [];
    foreach ($prefSkills as $prefSk) {
        $k = strtolower((string)$prefSk);
        if (isset($stuSkillMap[$k])) {
            $matchedPreferred[] = ['skill' => $prefSk, 'status' => $stuSkillMap[$k]];
        } else {
            $missingPreferred[] = $prefSk;
        }
    }

    if (!empty($preferred['notes'])) {
        $notes[] = $preferred['notes'];
    }

    $effectiveStatus = compute_opportunity_effective_status($opp);
    if ($effectiveStatus !== 'Active') {
        $hasUnmet = true;
        $blockers[] = "Opportunity is {$effectiveStatus}.";
    }

    $eligible = !$hasUnmet && !$hasAwaiting && empty($blockers);
    $statusLabel = $eligible ? 'Eligible' : ($hasUnmet ? 'Not eligible' : 'Awaiting information');

    $totalSkills = count($oppSkills);
    if ($totalSkills === 0) {
        $matchSummary = 'No specific required skills listed';
    } elseif (count($matchedVerifiedRequired) === $totalSkills) {
        $matchSummary = "All {$totalSkills} required skill(s) matched with verified certificates.";
    } elseif (count($matched) === $totalSkills) {
        $matchSummary = "All {$totalSkills} required skill(s) added (" . count($matchedUnverifiedRequired) . " awaiting certificate verification).";
    } else {
        $matchSummary = count($matched) . " of {$totalSkills} required skill(s) matched";
    }

    return [
        'eligibilityAssessment' => [
            'eligible' => $eligible,
            'status' => $statusLabel,
            'blockers' => $blockers,
            'checks' => $checks,
            'documentStatuses' => $documentStatuses,
            'missingDocuments' => $missingDocuments,
            'preferredNotes' => $notes,
            'notes' => (string)($preferred['notes'] ?? ''),
        ],
        'skillMatch' => [
            'matched' => $matched,
            'missing' => $missingSkills,
            'matchedVerifiedRequired' => $matchedVerifiedRequired,
            'matchedUnverifiedRequired' => $matchedUnverifiedRequired,
            'missingRequired' => $missingSkills,
            'matchedPreferred' => $matchedPreferred,
            'missingPreferred' => $missingPreferred,
            'totalRequired' => $totalSkills,
            'summary' => $matchSummary,
        ],
    ];
}

function format_price_display(array $row): string
{
    if ((int)($row['is_paid'] ?? 0) !== 1) {
        return 'Free';
    }
    $curr = $row['currency'] ?: 'INR';
    $amt = number_format((float)$row['fee_amount'], 2, '.', '');
    $amt = rtrim(rtrim($amt, '0'), '.');
    return "{$curr} {$amt}";
}
