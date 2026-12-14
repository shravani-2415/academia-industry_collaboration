<?php

declare(strict_types=1);

namespace Portal\Core;

use PDO;

final class AuditLogger
{
    public static function log(
        PDO $db,
        ?string $actorUserId,
        ?string $actorRole,
        string $action,
        string $targetType,
        ?string $targetId,
        ?string $reason = null,
        ?array $metadata = null,
        ?string $ipAddress = null
    ): void {
        $stmt = $db->prepare(
            'INSERT INTO audit_logs (actor_user_id, actor_role, action, target_type, target_id, reason, metadata_json, ip_address, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())'
        );
        $stmt->execute([
            $actorUserId,
            $actorRole,
            $action,
            $targetType,
            $targetId,
            $reason,
            $metadata !== null ? json_encode($metadata, JSON_UNESCAPED_UNICODE) : null,
            $ipAddress,
        ]);
    }
}
