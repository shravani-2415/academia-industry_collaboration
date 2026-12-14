<?php

declare(strict_types=1);

/**
 * Outbound Email Integration for Account Security Flows.
 *
 * Reads configuration from backend/.env via env_value():
 * - MAIL_TRANSPORT: "disabled" (default), "smtp", or "php_mail"
 * - MAIL_FROM_ADDRESS, MAIL_FROM_NAME
 * - MAIL_SMTP_HOST, MAIL_SMTP_PORT, MAIL_SMTP_ENCRYPTION (tls|ssl|none), MAIL_SMTP_USERNAME, MAIL_SMTP_PASSWORD
 * - APP_PUBLIC_URL (e.g. http://127.0.0.1:3000)
 */

function portal_mail_config(): array
{
    $transport = strtolower(trim(env_value('MAIL_TRANSPORT', 'disabled')));
    return [
        'transport' => $transport ?: 'disabled',
        'fromAddress' => trim(env_value('MAIL_FROM_ADDRESS', '')),
        'fromName' => trim(env_value('MAIL_FROM_NAME', 'Academia-Industry Collaboration Portal')),
        'smtpHost' => trim(env_value('MAIL_SMTP_HOST', '')),
        'smtpPort' => (int)env_value('MAIL_SMTP_PORT', '587'),
        'smtpEncryption' => strtolower(trim(env_value('MAIL_SMTP_ENCRYPTION', 'tls'))),
        'smtpUsername' => trim(env_value('MAIL_SMTP_USERNAME', '')),
        'smtpPassword' => env_value('MAIL_SMTP_PASSWORD', ''),
    ];
}

function portal_mail_is_configured(): bool
{
    $cfg = portal_mail_config();
    if ($cfg['fromAddress'] === '' || !filter_var($cfg['fromAddress'], FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    if ($cfg['transport'] === 'php_mail') {
        return function_exists('mail');
    }
    if ($cfg['transport'] === 'smtp') {
        return $cfg['smtpHost'] !== '' && $cfg['smtpPort'] > 0;
    }
    return false;
}

function portal_mail_public_base_url(): string
{
    $configured = rtrim(trim(env_value('APP_PUBLIC_URL', '')), '/');
    if ($configured !== '' && preg_match('#^https?://#i', $configured)) {
        return $configured;
    }
    $origins = trim(env_value('FRONTEND_ORIGIN', 'http://127.0.0.1:3000'));
    $first = trim(explode(',', $origins)[0] ?? 'http://127.0.0.1:3000');
    if ($first !== '' && preg_match('#^https?://#i', $first)) {
        return rtrim($first, '/');
    }
    return 'http://127.0.0.1:3000';
}

function portal_smtp_read_response($socket): array
{
    $lines = [];
    $code = 0;
    while (($line = fgets($socket, 2048)) !== false) {
        $lines[] = rtrim($line, "\r\n");
        if (preg_match('/^(\d{3})([ -])/', $line, $m)) {
            $code = (int)$m[1];
            if ($m[2] === ' ') {
                break;
            }
        } else {
            break;
        }
    }
    return [$code, implode("\n", $lines)];
}

function portal_smtp_command($socket, string $command, array $expectedCodes): void
{
    fwrite($socket, $command . "\r\n");
    [$code, $resp] = portal_smtp_read_response($socket);
    if (!in_array($code, $expectedCodes, true)) {
        throw new RuntimeException("SMTP rejected command with status {$code}: {$resp}");
    }
}

function portal_send_smtp(array $cfg, string $to, string $subject, string $textBody): void
{
    $host = $cfg['smtpHost'];
    $port = $cfg['smtpPort'] ?: 587;
    $enc = $cfg['smtpEncryption'];
    $remote = ($enc === 'ssl' ? 'ssl://' : '') . $host . ':' . $port;

    $socket = @stream_socket_client($remote, $errno, $errstr, 10, STREAM_CLIENT_CONNECT);
    if (!$socket) {
        throw new RuntimeException("Unable to connect to SMTP server ({$errno}): {$errstr}");
    }
    stream_set_timeout($socket, 10);

    try {
        [$greetCode, $greetText] = portal_smtp_read_response($socket);
        if ($greetCode !== 220) {
            throw new RuntimeException("SMTP greeting failed ({$greetCode}): {$greetText}");
        }

        $ehloHost = gethostname() ?: 'localhost';
        portal_smtp_command($socket, "EHLO {$ehloHost}", [250]);

        if ($enc === 'tls') {
            portal_smtp_command($socket, 'STARTTLS', [220]);
            $cryptoOk = @stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
            if ($cryptoOk !== true) {
                throw new RuntimeException('Failed to negotiate STARTTLS encryption with SMTP server.');
            }
            portal_smtp_command($socket, "EHLO {$ehloHost}", [250]);
        }

        if ($cfg['smtpUsername'] !== '') {
            portal_smtp_command($socket, 'AUTH LOGIN', [334]);
            portal_smtp_command($socket, base64_encode($cfg['smtpUsername']), [334]);
            portal_smtp_command($socket, base64_encode($cfg['smtpPassword']), [235]);
        }

        $fromAddr = str_replace(["\r", "\n"], '', $cfg['fromAddress']);
        $toAddr = str_replace(["\r", "\n"], '', $to);
        $cleanName = str_replace(["\r", "\n", '"'], '', $cfg['fromName']);
        $cleanSubj = str_replace(["\r", "\n"], '', $subject);

        portal_smtp_command($socket, "MAIL FROM:<{$fromAddr}>", [250]);
        portal_smtp_command($socket, "RCPT TO:<{$toAddr}>", [250, 251]);
        portal_smtp_command($socket, 'DATA', [354]);

        $encodedSubj = '=?UTF-8?B?' . base64_encode($cleanSubj) . '?=';
        $headers = [
            "Date: " . gmdate('r'),
            "From: \"{$cleanName}\" <{$fromAddr}>",
            "To: <{$toAddr}>",
            "Subject: {$encodedSubj}",
            "MIME-Version: 1.0",
            "Content-Type: text/plain; charset=UTF-8",
            "Content-Transfer-Encoding: 8bit",
        ];

        // Dot-stuff lines beginning with '.' per RFC 5321
        $normalizedBody = str_replace(["\r\n", "\r"], "\n", $textBody);
        $safeBodyLines = array_map(
            static fn(string $line): string => str_starts_with($line, '.') ? '.' . $line : $line,
            explode("\n", $normalizedBody)
        );
        $payload = implode("\r\n", $headers) . "\r\n\r\n" . implode("\r\n", $safeBodyLines) . "\r\n.";
        portal_smtp_command($socket, $payload, [250]);
        @fwrite($socket, "QUIT\r\n");
    } finally {
        @fclose($socket);
    }
}

/**
 * Attempts to send an account security email using the configured provider.
 * Returns ['configured' => bool, 'sent' => bool, 'error' => ?string].
 * Never logs or exposes credentials or secret tokens.
 */
function portal_send_email(string $to, string $subject, string $textBody): array
{
    if (!portal_mail_is_configured()) {
        return [
            'configured' => false,
            'sent' => false,
            'error' => 'Email delivery is not configured on this server. Set MAIL_TRANSPORT, MAIL_FROM_ADDRESS, and SMTP settings in backend/.env.',
        ];
    }

    $cfg = portal_mail_config();
    try {
        if ($cfg['transport'] === 'php_mail') {
            $fromAddr = str_replace(["\r", "\n"], '', $cfg['fromAddress']);
            $cleanName = str_replace(["\r", "\n", '"'], '', $cfg['fromName']);
            $cleanSubj = str_replace(["\r", "\n"], '', $subject);
            $headers = implode("\r\n", [
                "From: \"{$cleanName}\" <{$fromAddr}>",
                "MIME-Version: 1.0",
                "Content-Type: text/plain; charset=UTF-8",
            ]);
            $ok = @mail($to, $cleanSubj, $textBody, $headers);
            if (!$ok) {
                throw new RuntimeException('PHP mail() failed to hand off message for delivery.');
            }
            return ['configured' => true, 'sent' => true, 'error' => null];
        }

        if ($cfg['transport'] === 'smtp') {
            portal_send_smtp($cfg, $to, $subject, $textBody);
            return ['configured' => true, 'sent' => true, 'error' => null];
        }

        return [
            'configured' => false,
            'sent' => false,
            'error' => 'Unsupported MAIL_TRANSPORT configuration.',
        ];
    } catch (Throwable $e) {
        error_log('Portal email delivery failed: ' . $e->getMessage());
        return [
            'configured' => true,
            'sent' => false,
            'error' => 'Email delivery failed. Verify SMTP settings and connectivity.',
        ];
    }
}
