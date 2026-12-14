<?php

declare(strict_types=1);

function &backend_env_cache(): array
{
    static $cache = [];
    return $cache;
}

/**
 * Loads local key=value settings from backend/.env if not already set in the environment.
 */
function load_backend_env(): void
{
    static $loaded = false;
    if ($loaded) {
        return;
    }
    $loaded = true;

    $envFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
    if (!is_file($envFile)) {
        return;
    }

    $lines = @file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }

    $cache = &backend_env_cache();
    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $eqPos = strpos($trimmed, '=');
        if ($eqPos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $eqPos));
        $val = trim(substr($trimmed, $eqPos + 1));
        if (
            (str_starts_with($val, '"') && str_ends_with($val, '"')) ||
            (str_starts_with($val, "'") && str_ends_with($val, "'"))
        ) {
            $val = substr($val, 1, -1);
        }
        if ($key !== '') {
            $cache[$key] = $val;
            if (getenv($key) === false) {
                putenv($key . '=' . $val);
                $_ENV[$key] = $val;
            }
        }
    }
}

function env_value(string $key, string $default = ''): string
{
    load_backend_env();
    $val = getenv($key);
    if ($val !== false) {
        return $val;
    }
    $cache = backend_env_cache();
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    return $_ENV[$key] ?? $default;
}

/**
 * Single shared PDO connection helper for MySQL.
 * Never exposes database credentials or raw SQL details to API callers.
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = env_value('DB_HOST', '127.0.0.1');
    $port = env_value('DB_PORT', '3306');
    $name = env_value('DB_NAME', '');
    $user = env_value('DB_USER', '');
    $pass = env_value('DB_PASSWORD', '');

    if ($host === '' || $name === '' || $user === '') {
        throw new ApiException(503, 'Database configuration is incomplete. Check backend/.env settings.');
    }

    $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $host, $port, $name);

    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_TIMEOUT => 5,
    ];

    $sslCa = env_value('DB_SSL_CA', '');
    $isLocalHost = in_array(strtolower($host), ['127.0.0.1', 'localhost'], true);
    if ($sslCa === '' && !$isLocalHost && is_file('/etc/ssl/certs/ca-certificates.crt')) {
        $sslCa = '/etc/ssl/certs/ca-certificates.crt';
    }
    if ($sslCa !== '' && defined('PDO::MYSQL_ATTR_SSL_CA')) {
        $options[PDO::MYSQL_ATTR_SSL_CA] = $sslCa;
        if (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
            $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = true;
        }
    }

    try {
        $pdo = new PDO($dsn, $user, $pass, $options);
        $pdo->exec("SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION'");
        return $pdo;
    } catch (PDOException $e) {
        error_log('Database connection error: ' . $e->getMessage());
        throw new ApiException(503, 'Unable to connect to the MySQL database. Verify the MySQL server and configuration.');
    }
}

/**
 * Executes a callback inside a MySQL transaction on the shared PDO connection.
 */
function db_transaction(callable $fn): mixed
{
    $pdo = db();
    if ($pdo->inTransaction()) {
        return $fn($pdo);
    }
    $pdo->beginTransaction();
    try {
        $result = $fn($pdo);
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}
