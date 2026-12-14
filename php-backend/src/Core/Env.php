<?php

declare(strict_types=1);

namespace Portal\Core;

final class Env
{
    private static bool $loaded = false;
    private static array $values = [];

    public static function load(?string $envPath = null): void
    {
        if (self::$loaded) {
            return;
        }
        $root = dirname(__DIR__, 3);
        $path = $envPath ?? ($root . DIRECTORY_SEPARATOR . '.env');
        if (is_file($path) && is_readable($path)) {
            $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if ($lines !== false) {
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
                    self::$values[$key] = $val;
                    if (getenv($key) === false) {
                        putenv($key . '=' . $val);
                    }
                }
            }
        }
        self::$loaded = true;
    }

    public static function get(string $key, ?string $default = null): ?string
    {
        self::load();
        $envVal = getenv($key);
        if ($envVal !== false) {
            return $envVal;
        }
        return self::$values[$key] ?? $default;
    }

    public static function getInt(string $key, int $default): int
    {
        $val = self::get($key);
        if ($val === null || $val === '' || !is_numeric($val)) {
            return $default;
        }
        return (int)$val;
    }

    public static function getBool(string $key, bool $default = false): bool
    {
        $val = self::get($key);
        if ($val === null || $val === '') {
            return $default;
        }
        return in_array(strtolower($val), ['1', 'true', 'yes', 'on'], true);
    }
}
