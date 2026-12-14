<?php

declare(strict_types=1);

namespace Portal\Core;

final class Request
{
    public readonly string $method;
    public readonly string $path;
    public readonly array $query;
    public readonly array $headers;
    public readonly string $ip;
    private ?array $jsonBody = null;

    public function __construct()
    {
        $this->method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        $rawUri = (string)($_SERVER['REQUEST_URI'] ?? '/');
        $parsedPath = parse_url($rawUri, PHP_URL_PATH);
        $this->path = is_string($parsedPath) && $parsedPath !== '' ? $parsedPath : '/';
        $this->query = $_GET;
        $this->headers = $this->collectHeaders();
        $this->ip = (string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1');
    }

    private function collectHeaders(): array
    {
        $out = [];
        foreach ($_SERVER as $key => $value) {
            if (str_starts_with($key, 'HTTP_')) {
                $name = strtolower(str_replace('_', '-', substr($key, 5)));
                $out[$name] = (string)$value;
            } elseif (in_array($key, ['CONTENT_TYPE', 'CONTENT_LENGTH'], true)) {
                $name = strtolower(str_replace('_', '-', $key));
                $out[$name] = (string)$value;
            }
        }
        return $out;
    }

    public function header(string $name, ?string $default = null): ?string
    {
        $key = strtolower($name);
        return $this->headers[$key] ?? $default;
    }

    public function cookie(string $name): ?string
    {
        return isset($_COOKIE[$name]) ? (string)$_COOKIE[$name] : null;
    }

    public function json(): array
    {
        if ($this->jsonBody !== null) {
            return $this->jsonBody;
        }
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            $this->jsonBody = [];
            return $this->jsonBody;
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            throw new HttpException(400, 'Invalid JSON request body.');
        }
        $this->jsonBody = $decoded;
        return $this->jsonBody;
    }

    public function postFields(): array
    {
        return $_POST;
    }

    public function file(string $field): ?array
    {
        if (!isset($_FILES[$field]) || !is_array($_FILES[$field])) {
            return null;
        }
        if ((int)($_FILES[$field]['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) {
            return null;
        }
        return $_FILES[$field];
    }

    public function isStateChanging(): bool
    {
        return in_array($this->method, ['POST', 'PUT', 'PATCH', 'DELETE'], true);
    }
}
