<?php

declare(strict_types=1);

namespace Portal\Core;

final class UploadSecurity
{
    public static function storageBaseDir(): string
    {
        $configured = (string)Env::get('UPLOAD_STORAGE_DIR', 'php-backend/storage/uploads');
        if (str_starts_with($configured, '/') || preg_match('/^[A-Za-z]:[\\\\\/]/', $configured)) {
            return rtrim($configured, '\\/');
        }
        return dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $configured);
    }

    public static function validateAndStore(array $file, string $ownerId): array
    {
        $cfg = Catalog::uploadConfig();
        $errCode = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($errCode !== UPLOAD_ERR_OK) {
            throw new HttpException(400, 'File upload failed or exceeded server limits (' . $cfg['description'] . ').');
        }

        $tmpPath = (string)($file['tmp_name'] ?? '');
        if ($tmpPath === '' || !is_file($tmpPath)) {
            throw new HttpException(400, 'Attach a valid file (' . $cfg['description'] . ').');
        }

        $size = (int)filesize($tmpPath);
        if ($size <= 0 || $size > $cfg['maxFileSizeBytes']) {
            throw new HttpException(400, 'File size must be greater than 0 bytes and at most ' . $cfg['maxFileSizeLabel'] . '.');
        }

        $originalName = basename((string)($file['name'] ?? 'document'));
        $safeName = (string)preg_replace('/[^\w.\s-]/', '_', $originalName);
        $ext = '.' . strtolower((string)pathinfo($safeName, PATHINFO_EXTENSION));
        if (!in_array($ext, $cfg['allowedExtensions'], true)) {
            throw new HttpException(400, 'Unsupported file type. Allowed: ' . implode(', ', $cfg['allowedExtensions']) . '.');
        }

        $head = file_get_contents($tmpPath, false, null, 0, 12);
        $detected = self::detectMagic($head === false ? '' : $head);
        if ($detected === null) {
            throw new HttpException(400, 'File content does not match a valid PDF, PNG, or JPG document.');
        }

        $expectedExts = $detected['ext'] === '.jpg' ? ['.jpg', '.jpeg'] : [$detected['ext']];
        if (!in_array($ext, $expectedExts, true)) {
            throw new HttpException(400, 'File extension does not match the actual file content.');
        }

        $ownerSafe = (string)preg_replace('/[^A-Za-z0-9_-]/', '', $ownerId);
        $dir = self::storageBaseDir() . DIRECTORY_SEPARATOR . $ownerSafe;
        if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
            throw new HttpException(500, 'Unable to initialize secure upload storage.');
        }

        $storedName = bin2hex(random_bytes(16)) . $detected['ext'];
        $dest = $dir . DIRECTORY_SEPARATOR . $storedName;

        $moved = is_uploaded_file($tmpPath) ? move_uploaded_file($tmpPath, $dest) : copy($tmpPath, $dest);
        if (!$moved) {
            throw new HttpException(500, 'Unable to store uploaded file.');
        }

        return [
            'fileName' => $safeName,
            'storedName' => $storedName,
            'mimeType' => $detected['mime'],
            'sizeBytes' => $size,
        ];
    }

    public static function deleteStoredFile(string $ownerId, string $storedName): void
    {
        if ($ownerId === '' || $storedName === '') {
            return;
        }
        $ownerSafe = (string)preg_replace('/[^A-Za-z0-9_-]/', '', $ownerId);
        $dir = realpath(self::storageBaseDir() . DIRECTORY_SEPARATOR . $ownerSafe);
        if ($dir === false) {
            return;
        }
        $target = realpath($dir . DIRECTORY_SEPARATOR . basename($storedName));
        if ($target !== false && str_starts_with($target, $dir . DIRECTORY_SEPARATOR) && is_file($target)) {
            @unlink($target);
        }
    }

    public static function streamProtectedFile(string $ownerId, string $storedName, string $originalName, string $mimeType, bool $download = false): never
    {
        $ownerSafe = (string)preg_replace('/[^A-Za-z0-9_-]/', '', $ownerId);
        $dir = realpath(self::storageBaseDir() . DIRECTORY_SEPARATOR . $ownerSafe);
        if ($dir === false) {
            Response::error(404, 'Stored file not found.');
        }
        $target = realpath($dir . DIRECTORY_SEPARATOR . basename($storedName));
        if ($target === false || !str_starts_with($target, $dir . DIRECTORY_SEPARATOR) || !is_file($target)) {
            Response::error(404, 'Stored file not found.');
        }

        $disp = $download ? 'attachment' : 'inline';
        $safeOutName = str_replace('"', '', $originalName);

        http_response_code(200);
        header('Content-Type: ' . $mimeType);
        header('Content-Disposition: ' . $disp . '; filename="' . $safeOutName . '"');
        header('Content-Length: ' . (string)filesize($target));
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: no-store');
        readfile($target);
        exit;
    }

    private static function detectMagic(string $head): ?array
    {
        if (str_starts_with($head, '%PDF-')) {
            return ['ext' => '.pdf', 'mime' => 'application/pdf'];
        }
        if (str_starts_with($head, "\x89PNG\r\n\x1a\n")) {
            return ['ext' => '.png', 'mime' => 'image/png'];
        }
        if (strlen($head) >= 3 && substr($head, 0, 3) === "\xff\xd8\xff") {
            return ['ext' => '.jpg', 'mime' => 'image/jpeg'];
        }
        return null;
    }
}
