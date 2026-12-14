<?php

declare(strict_types=1);

/**
 * CLI tool to securely provision a Platform Admin account in MySQL.
 * Usage:
 *   php bin/provision-admin.php --email admin@example.org --name "Portal Admin" --password "<strong-password>"
 */

if (PHP_SAPI !== 'cli') {
    fwrite(STDERR, "This script must be run from the command line.\n");
    exit(1);
}

require_once dirname(__DIR__) . '/config/database.php';
require_once dirname(__DIR__) . '/src/helpers.php';

$options = getopt('', ['email:', 'name:', 'password:']);
$email = normalize_email((string)($options['email'] ?? ''));
$name = normalize_text((string)($options['name'] ?? 'Platform Admin'));
$password = (string)($options['password'] ?? '');

if ($password === '') {
    fwrite(STDOUT, 'Enter admin password: ');
    $password = rtrim((string)fgets(STDIN), "\r\n");
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Valid --email is required.\n");
    exit(1);
}
if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
    fwrite(STDERR, "Valid --name (2-120 characters) is required.\n");
    exit(1);
}
$pwErr = validate_password_strength($password);
if ($pwErr !== null) {
    fwrite(STDERR, $pwErr . "\n");
    exit(1);
}

try {
    $pdo = db();
    $existing = $pdo->prepare('SELECT id, role FROM users WHERE email = ?');
    $existing->execute([$email]);
    $row = $existing->fetch();

    if ($row && $row['role'] !== 'admin') {
        fwrite(STDERR, "An account with this email already exists with a non-admin role.\n");
        exit(1);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $perms = json_encode(['auth.verify_institutes_companies', 'admin.manage_governance'], JSON_UNESCAPED_UNICODE);

    if ($row) {
        $stmt = $pdo->prepare('UPDATE users SET full_name = ?, password_hash = ?, account_status = "Active", is_active = 1, verification_status = "Verified", permissions_json = ? WHERE id = ?');
        $stmt->execute([$name, $hash, $perms, $row['id']]);
        fwrite(STDOUT, "Updated existing Platform Admin account: {$email}\n");
    } else {
        $id = uuid_v4();
        $stmt = $pdo->prepare('INSERT INTO users (id, role, email, password_hash, full_name, account_status, is_active, verification_status, permissions_json) VALUES (?, "admin", ?, ?, ?, "Active", 1, "Verified", ?)');
        $stmt->execute([$id, $email, $hash, $name, $perms]);
        fwrite(STDOUT, "Provisioned Platform Admin account: {$email} (id: {$id})\n");
    }
} catch (Throwable $e) {
    fwrite(STDERR, "Failed to provision admin: " . $e->getMessage() . "\n");
    exit(1);
}
