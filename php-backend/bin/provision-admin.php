<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/src/Core/Autoload.php';

use Portal\Core\Database;
use Portal\Core\Env;

Env::load();

$opts = getopt('', ['email:', 'name:', 'password:']);
$email = strtolower(trim((string)($opts['email'] ?? getenv('ADMIN_EMAIL') ?: '')));
$name = trim((string)($opts['name'] ?? getenv('ADMIN_NAME') ?: 'Platform Admin'));
$password = (string)($opts['password'] ?? getenv('ADMIN_PASSWORD') ?: '');

if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Usage: php php-backend/bin/provision-admin.php --email admin@example.org --name \"Portal Admin\" --password \"<strong-password>\"\n");
    exit(1);
}
if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
    fwrite(STDERR, "Admin name must be between 2 and 120 characters.\n");
    exit(1);
}
if (strlen($password) < 10) {
    fwrite(STDERR, "Admin password must be at least 10 characters.\n");
    exit(1);
}

$pdo = Database::connection();

$check = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1');
$check->execute([$email]);
if ($check->fetch()) {
    fwrite(STDERR, "Account already exists for {$email}.\n");
    exit(1);
}

$id = 'adm_' . bin2hex(random_bytes(16));
$hash = password_hash($password, PASSWORD_DEFAULT);

Database::transaction(static function (PDO $db) use ($id, $email, $name, $hash): void {
    $stmt = $db->prepare(
        'INSERT INTO users (id, role, email, password_hash, full_name, verification_status, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 1)'
    );
    $stmt->execute([$id, 'admin', $email, $hash, $name, 'Verified']);

    $audit = $db->prepare(
        'INSERT INTO audit_logs (actor_user_id, actor_role, action, target_type, target_id, reason)
         VALUES (?, ?, ?, ?, ?, ?)'
    );
    $audit->execute([$id, 'admin', 'admin.provisioned', 'user', $id, 'Provisioned via CLI setup script']);
});

echo "Provisioned Platform Admin account for {$email} ({$id}).\n";
