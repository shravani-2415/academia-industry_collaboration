<?php

declare(strict_types=1);

namespace Portal\Core;

use PDO;

final class NotificationService
{
    public static function notify(
        PDO $db,
        string $userId,
        string $type,
        string $title,
        string $message,
        string $targetModule,
        string $targetView,
        ?string $targetId = null
    ): void {
        $id = Validator::generateId('ntf');
        $stmt = $db->prepare(
            'INSERT INTO notifications (id, user_id, type, title, message, target_module, target_view, target_id, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, UTC_TIMESTAMP())'
        );
        $stmt->execute([$id, $userId, $type, $title, $message, $targetModule, $targetView, $targetId]);
    }

    public static function notifyUsers(
        PDO $db,
        array $userIds,
        string $type,
        string $title,
        string $message,
        string $targetModule,
        string $targetView,
        ?string $targetId = null
    ): void {
        foreach (array_unique($userIds) as $uid) {
            if (is_string($uid) && $uid !== '') {
                self::notify($db, $uid, $type, $title, $message, $targetModule, $targetView, $targetId);
            }
        }
    }
}
