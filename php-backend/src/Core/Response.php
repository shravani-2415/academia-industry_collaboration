<?php

declare(strict_types=1);

namespace Portal\Core;

final class Response
{
    public static function applyCorsHeaders(Request $request): void
    {
        $origin = $request->header('origin');
        if ($origin === null || $origin === '') {
            return;
        }
        $allowedRaw = Env::get('FRONTEND_ORIGINS', Env::get('APP_URL', 'http://127.0.0.1:8000'));
        $allowed = array_filter(array_map('trim', explode(',', (string)$allowedRaw)));
        if (in_array($origin, $allowed, true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
            header('Access-Control-Allow-Credentials: true');
            header('Access-Control-Allow-Headers: Content-Type, Accept, X-CSRF-Token');
            header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        }
    }

    public static function json(int $statusCode, array $payload, array $extraHeaders = []): never
    {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        foreach ($extraHeaders as $k => $v) {
            header($k . ': ' . $v);
        }
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function error(int $statusCode, string $message, array $errors = []): never
    {
        $payload = ['error' => $message];
        if ($errors !== []) {
            $payload['errors'] = $errors;
        }
        self::json($statusCode, $payload);
    }

    public static function setSessionCookie(string $name, string $value, int $ttlSeconds): void
    {
        $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
        setcookie($name, $value, [
            'expires' => $ttlSeconds > 0 ? time() + $ttlSeconds : time() - 3600,
            'path' => '/',
            'secure' => $secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
}
