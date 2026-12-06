<?php
declare(strict_types=1);

namespace HostingProofFamily;

use PDO;
use RuntimeException;

/**
 * Local feasibility authorization & data-access prototype for Family Hub Connect.
 * Compatible with shared identity user_id (no competing identity service).
 *
 * NOTE: Separate membership SELECT + write can race member removal under concurrency;
 * production MariaDB implementation must enforce atomic/transactional membership predicates.
 */
final class FamilyAuthz
{
    public function __construct(private PDO $db)
    {
        $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        if ($db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') {
            $db->exec('PRAGMA foreign_keys = ON');
        }
    }

    private function query(string $sql, array $params = []): \PDOStatement
    {
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    }

    private function id(): string
    {
        return bin2hex(random_bytes(32));
    }

    /** Returns active membership role or throws Forbidden. */
    public function requireActiveMember(string $familyId, string $userId): string
    {
        $role = $this->query(
            "SELECT role FROM fhc_family_members WHERE family_id = ? AND user_id = ? AND status = 'active'",
            [$familyId, $userId]
        )->fetchColumn();

        if (!is_string($role)) {
            throw new RuntimeException('Forbidden: active family membership required');
        }
        return $role;
    }

    public function createRecord(
        string $familyId,
        string $actorUserId,
        string $visibility,
        string $recordType,
        string $payloadJson,
        ?string $mediaId = null
    ): string {
        $this->requireActiveMember($familyId, $actorUserId);
        if (!in_array($visibility, ['shared', 'private'], true)) {
            throw new RuntimeException('Invalid visibility');
        }

        $mediaFamilyId = null;
        if ($mediaId !== null) {
            $mediaRow = $this->query(
                'SELECT family_id, uploader_user_id, visibility FROM fhc_family_media WHERE id = ? AND deleted_at IS NULL',
                [$mediaId]
            )->fetch(PDO::FETCH_ASSOC);
            if (!$mediaRow || $mediaRow['family_id'] !== $familyId) {
                throw new RuntimeException('Forbidden: media does not belong to target family');
            }
            if ($mediaRow['visibility'] === 'private') {
                if ($mediaRow['uploader_user_id'] !== $actorUserId) {
                    throw new RuntimeException('Forbidden: cannot attach another member private media');
                }
                if ($visibility !== 'private') {
                    throw new RuntimeException('Forbidden: private media cannot be attached to a shared record');
                }
            }
            $mediaFamilyId = $familyId;
        }

        $id = $this->id();
        $this->query(
            'INSERT INTO fhc_family_records (id, family_id, owner_user_id, visibility, record_type, payload_json, media_id, media_family_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, $familyId, $actorUserId, $visibility, $recordType, $payloadJson, $mediaId, $mediaFamilyId]
        );
        return $id;
    }

    /** Returns visible records for actor (shared + actor's own private). */
    public function listVisibleRecords(string $familyId, string $actorUserId): array
    {
        $this->requireActiveMember($familyId, $actorUserId);
        return $this->query(
            "SELECT id, family_id, owner_user_id, visibility, record_type, payload_json, media_id
             FROM fhc_family_records
             WHERE family_id = ?
               AND (visibility = 'shared' OR owner_user_id = ?)
             ORDER BY id",
            [$familyId, $actorUserId]
        )->fetchAll(PDO::FETCH_ASSOC);
    }

    /**
     * Enforces active membership AND media visibility/ownership for reading media metadata.
     * Private media is readable only by its active uploader/owner (no silent adult/owner bypass).
     */
    public function readMediaMetadata(string $mediaId, string $actorUserId): array
    {
        $row = $this->query(
            'SELECT id, family_id, uploader_user_id, visibility, storage_key, mime_type, byte_size
             FROM fhc_family_media
             WHERE id = ? AND deleted_at IS NULL',
            [$mediaId]
        )->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            throw new RuntimeException('Not found');
        }
        $this->requireActiveMember($row['family_id'], $actorUserId);
        if ($row['visibility'] === 'private' && $row['uploader_user_id'] !== $actorUserId) {
            throw new RuntimeException('Forbidden: private media is restricted to its active owner');
        }
        return $row;
    }

    /**
     * Enforces active membership AND (uploader OR family owner) for media deletion.
     * NOTE: Align owner-only vs adult delete permissions with approved role policy before production.
     */
    public function deleteMedia(string $mediaId, string $actorUserId): void
    {
        $row = $this->query(
            'SELECT id, family_id, uploader_user_id FROM fhc_family_media WHERE id = ? AND deleted_at IS NULL',
            [$mediaId]
        )->fetch(PDO::FETCH_ASSOC);

        if (!$row) {
            throw new RuntimeException('Not found');
        }
        $role = $this->requireActiveMember($row['family_id'], $actorUserId);
        if ($row['uploader_user_id'] !== $actorUserId && $role !== 'owner') {
            throw new RuntimeException('Forbidden: only active uploader or family owner may delete media');
        }

        $this->query(
            'UPDATE fhc_family_media SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?',
            [$mediaId]
        );
    }

    /**
     * Atomic single-statement media delete embedding active-membership + role/uploader predicate.
     * Eliminates the SELECT-then-UPDATE race window against concurrent member removal.
     * NOTE: Align owner-only vs adult delete permissions with approved role policy before production.
     */
    public function deleteMediaAtomic(string $mediaId, string $actorUserId): void
    {
        $stmt = $this->query(
            "UPDATE fhc_family_media
             SET deleted_at = CURRENT_TIMESTAMP
             WHERE id = ?
               AND deleted_at IS NULL
               AND EXISTS (
                 SELECT 1 FROM fhc_family_members m
                 WHERE m.family_id = fhc_family_media.family_id
                   AND m.user_id = ?
                   AND m.status = 'active'
                   AND (fhc_family_media.uploader_user_id = ? OR m.role = 'owner')
               )",
            [$mediaId, $actorUserId, $actorUserId]
        );

        if ($stmt->rowCount() !== 1) {
            throw new RuntimeException('Forbidden or not found: atomic active-member delete predicate failed');
        }
    }
}
