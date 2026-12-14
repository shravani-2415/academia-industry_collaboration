<?php

declare(strict_types=1);

namespace Portal\Core;

final class Validator
{
    public static function normalizeText(mixed $value): string
    {
        if (!is_string($value)) {
            return '';
        }
        $trimmed = trim($value);
        return (string)preg_replace('/\s+/', ' ', $trimmed);
    }

    public static function normalizeEmail(mixed $value): string
    {
        return strtolower(self::normalizeText($value));
    }

    public static function normalizeRoll(mixed $value): string
    {
        return strtoupper(self::normalizeText($value));
    }

    public static function generateId(string $prefix): string
    {
        return $prefix . '_' . bin2hex(random_bytes(16));
    }

    public static function validatePersonName(mixed $value, string $label): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} is required."];
        }
        $len = mb_strlen($clean);
        if ($len < 2 || $len > 80) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between 2 and 80 characters."];
        }
        if (!preg_match('/\p{L}/u', $clean) || !preg_match('/^[\p{L}\p{M}][\p{L}\p{M}\s\'.-]{1,79}$/u', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must contain letters and standard name characters."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateEmail(mixed $value, string $label): array
    {
        $clean = self::normalizeEmail($value);
        if ($clean === '') {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} is required."];
        }
        if (strlen($clean) > 254 || !filter_var($clean, FILTER_VALIDATE_EMAIL)) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Enter a valid ' . strtolower($label) . '.'];
        }
        $parts = explode('@', $clean);
        $domain = $parts[1] ?? '';
        $tld = substr($domain, (int)strrpos($domain, '.') + 1);
        if (strlen($tld) < 2 || ctype_digit($tld)) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Enter a valid ' . strtolower($label) . ' domain.'];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validatePhone(mixed $value, string $label, bool $required = true): array
    {
        $raw = self::normalizeText($value);
        if ($raw === '') {
            return $required
                ? ['valid' => false, 'value' => '', 'error' => "{$label} is required."]
                : ['valid' => true, 'value' => ''];
        }
        if (!preg_match('/^\d+$/', $raw)) {
            return ['valid' => false, 'value' => $raw, 'error' => "{$label} must contain digits only."];
        }
        if (strlen($raw) !== 10) {
            return ['valid' => false, 'value' => $raw, 'error' => "{$label} must be exactly 10 digits."];
        }
        if (preg_match('/^(\d)\1{9}$/', $raw)) {
            return ['valid' => false, 'value' => $raw, 'error' => 'Enter a real ' . strtolower($label) . '.'];
        }
        return ['valid' => true, 'value' => $raw];
    }

    public static function validateOrgName(mixed $value, string $label): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} is required."];
        }
        $len = mb_strlen($clean);
        if ($len < 2 || $len > 120) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between 2 and 120 characters."];
        }
        if (!preg_match('/\p{L}/u', $clean) || !preg_match('/^[\p{L}\p{M}\p{N}\s.,&\'()\/+-]{2,120}$/u', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must contain letters."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateRoleTitle(mixed $value, string $label, int $maxLen = 100, bool $required = true): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return $required
                ? ['valid' => false, 'value' => '', 'error' => "{$label} is required."]
                : ['valid' => true, 'value' => ''];
        }
        $len = mb_strlen($clean);
        if ($len < 2 || $len > $maxLen) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between 2 and {$maxLen} characters."];
        }
        if (!preg_match('/\p{L}/u', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must contain letters."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateStudyYear(mixed $value): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return ['valid' => false, 'value' => '', 'error' => 'Study year is required.'];
        }
        if (mb_strlen($clean) > 40 || !preg_match('/[\p{L}\p{N}]/u', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Enter a valid study year.'];
        }
        if (!preg_match('/\p{L}/u', $clean) && !preg_match('/^(?:[1-9]|1[0-2])$/', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Enter a valid study year (for example, Second Year or 2).'];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateEnrollmentNumber(mixed $value, ?array $institutionRule = null): array
    {
        $clean = self::normalizeRoll($value);
        if ($clean === '') {
            return ['valid' => false, 'value' => '', 'error' => 'Roll or enrollment number is required.'];
        }
        if (strlen($clean) < 2 || strlen($clean) > 32) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Roll or enrollment number must be between 2 and 32 characters.'];
        }
        if ($institutionRule && !empty($institutionRule['pattern'])) {
            $pattern = '/' . str_replace('/', '\/', (string)$institutionRule['pattern']) . '/';
            if (@preg_match($pattern, $clean) !== 1) {
                return [
                    'valid' => false,
                    'value' => $clean,
                    'error' => (string)($institutionRule['message'] ?? 'Roll or enrollment number does not match the institution format.'),
                ];
            }
            return ['valid' => true, 'value' => $clean];
        }
        if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9\/_ -]{1,31}$/', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Roll or enrollment number may use letters, numbers, spaces, hyphens, underscores, or slashes.'];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateSafeUrl(mixed $value, string $label, bool $required = false): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return $required
                ? ['valid' => false, 'value' => '', 'error' => "{$label} is required."]
                : ['valid' => true, 'value' => ''];
        }
        if (!filter_var($clean, FILTER_VALIDATE_URL)) {
            return ['valid' => false, 'value' => $clean, 'error' => "Enter a valid {$label}."];
        }
        $scheme = strtolower((string)parse_url($clean, PHP_URL_SCHEME));
        if (!in_array($scheme, ['http', 'https'], true)) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must use http:// or https://."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateDate(mixed $value, string $label, bool $required = false): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return $required
                ? ['valid' => false, 'value' => null, 'error' => "{$label} is required."]
                : ['valid' => true, 'value' => null];
        }
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be in YYYY-MM-DD format."];
        }
        [$y, $m, $d] = array_map('intval', explode('-', $clean));
        if (!checkdate($m, $d, $y)) {
            return ['valid' => false, 'value' => $clean, 'error' => "Enter a valid {$label}."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateShortDate(mixed $value, string $label, bool $required = false): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return $required
                ? ['valid' => false, 'value' => '', 'error' => "{$label} is required."]
                : ['valid' => true, 'value' => ''];
        }
        if (!preg_match('/^\d{4}(-\d{2}(-\d{2})?)?$/', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => "Enter a valid {$label}."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validateText(mixed $value, string $label, int $min = 1, int $max = 1000, bool $required = true, bool $requireLetters = false): array
    {
        $clean = self::normalizeText($value);
        if ($clean === '') {
            return $required
                ? ['valid' => false, 'value' => '', 'error' => "{$label} is required."]
                : ['valid' => true, 'value' => ''];
        }
        $len = mb_strlen($clean);
        if ($len < $min || $len > $max) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must be between {$min} and {$max} characters."];
        }
        if ($requireLetters && !preg_match('/\p{L}/u', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => "{$label} must contain letters."];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function parseTagList(mixed $input, int $maxItems = 20): array
    {
        $raw = is_array($input) ? $input : (is_string($input) ? explode(',', $input) : []);
        $seen = [];
        $out = [];
        foreach ($raw as $item) {
            $clean = self::normalizeText((string)$item);
            if ($clean === '' || mb_strlen($clean) > 80) {
                continue;
            }
            $k = strtolower($clean);
            if (isset($seen[$k])) {
                continue;
            }
            $seen[$k] = true;
            $out[] = $clean;
            if (count($out) >= $maxItems) {
                break;
            }
        }
        return $out;
    }

    public static function validateCurrency(mixed $value): array
    {
        $clean = strtoupper(self::normalizeText($value));
        if ($clean === '') {
            return ['valid' => true, 'value' => 'INR'];
        }
        if (!preg_match('/^[A-Z]{3}$/', $clean)) {
            return ['valid' => false, 'value' => $clean, 'error' => 'Currency must be a 3-letter ISO code (for example, INR or USD).'];
        }
        return ['valid' => true, 'value' => $clean];
    }

    public static function validatePositiveIntOrNull(mixed $value, string $label, int $max = 100000): array
    {
        if ($value === null || $value === '') {
            return ['valid' => true, 'value' => null];
        }
        if (!is_numeric($value) || (int)$value < 1 || (int)$value > $max) {
            return ['valid' => false, 'value' => null, 'error' => "{$label} must be a whole number between 1 and {$max}."];
        }
        return ['valid' => true, 'value' => (int)$value];
    }
}
