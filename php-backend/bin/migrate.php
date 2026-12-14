<?php

declare(strict_types=1);

require_once dirname(__DIR__) . '/src/Core/Autoload.php';

use Portal\Core\Database;
use Portal\Core\Env;

Env::load();

$createDb = in_array('--create-db', $argv, true);
$host = Env::get('DB_HOST', '127.0.0.1');
$port = Env::get('DB_PORT', '3306');
$dbName = Env::get('DB_NAME', 'academia_collaboration_portal');
$user = Env::get('DB_USER', 'root');
$pass = Env::get('DB_PASSWORD', '') ?? '';

if ($createDb) {
    if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', (string)$dbName)) {
        fwrite(STDERR, "Invalid DB_NAME identifier.\n");
        exit(1);
    }
    $serverPdo = new PDO(
        sprintf('mysql:host=%s;port=%s;charset=utf8mb4', $host, $port),
        $user,
        $pass,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    $serverPdo->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    echo "Ensured database `{$dbName}` exists.\n";
}

$pdo = Database::connection();

$pdo->exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(80) PRIMARY KEY,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
);

$appliedRows = $pdo->query('SELECT version FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
$applied = array_flip($appliedRows ?: []);

$migrationFiles = glob(dirname(__DIR__) . '/migrations/*.sql');
sort($migrationFiles);

foreach ($migrationFiles as $file) {
    $version = basename($file);
    if (isset($applied[$version])) {
        echo "Skipping already applied migration: {$version}\n";
        continue;
    }

    $sql = file_get_contents($file);
    if ($sql === false) {
        fwrite(STDERR, "Failed to read migration: {$version}\n");
        exit(1);
    }

    // Split statements safely outside strings/comments
    $statements = preg_split('/;\s*(?:\r?\n|$)/', $sql);
    foreach ($statements as $stmt) {
        $trimmed = trim($stmt);
        if ($trimmed === '' || preg_match('/^(--|#)/', $trimmed)) {
            continue;
        }
        $pdo->exec($trimmed);
    }

    $ins = $pdo->prepare('INSERT INTO schema_migrations (version) VALUES (?)');
    $ins->execute([$version]);
    echo "Applied migration: {$version}\n";
}

echo "All migrations complete.\n";
