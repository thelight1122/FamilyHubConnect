# Storage: local vs hosted (Family Hub Connect)

Status: read-only comparison, Verus, 2026-11-09. No writes were made to either environment.

Scope: the `storage` schema as used by the `family-media` bucket (Timeline photos, Creator Studio media). The question under investigation is the Storage 42P10 on `ON CONFLICT (name, bucket_id)` (see the storage trace note in the messages folder).

## Environments compared

| Item | Local (Rancher stack) | Hosted (FamilyHubConnect, project ipgnwjuludnbiiydwsja) |
|---|---|---|
| Storage migration head | id 67 (`objects-null-version-index`) | id 79 (`lifecycle-writer-coordination`) |
| storage-api image | v1.90.1 (from `supabase db reset` log) | not inspected (no API for the image version) |
| `family-media` bucket | present, private | present (1 row), `public = false` |
| Unconditional unique index on `(bucket_id, name)` | yes: `bucketid_objname` | no |
| Unique index on `(bucket_id, name, version) NULLS NOT DISTINCT` | yes | yes |
| Partial unique indexes on `(bucket_id, name)` | `idx_objects_current_version` (WHERE archived_at IS NULL), `idx_objects_null_version` (WHERE NOT is_versioned) | same two |

## What this shows

1. The two environments are on different storage schema generations (67 vs 79). Local is behind hosted.
2. Local has an unconditional unique index on `(bucket_id, name)` that hosted does not have. Hosted relies on partial and versioned indexes.
3. Both environments have the family-media bucket private, as Milestone 1 requires.
4. The Postgres planner accepted `ON CONFLICT (name, bucket_id)` against local (arbiter `bucketid_objname`) in plain EXPLAIN. Whether hosted accepts the same statement was NOT tested. That test would require a write or a server-side EXPLAIN against hosted, which was not in scope for this read-only pass.

## What this does not show

- The cause of the 42P10 seen earlier on local. It has not recurred on local since the latest reset (see the app-path re-test note).
- Whether hosted Storage accepts Timeline uploads. No upload was made to hosted.
- Which storage-api version hosted runs.

## Recommendation (for Tracey's decision, not applied)

- Do not add or alter storage indexes in this repo. The migration role does not own `storage.objects`.
- Before treating local as representative, pin the local Supabase CLI so its storage schema and storage-api match hosted's generation (head 79). Then re-run the Timeline case locally.
- If hosted upload is in question, have Codex run one Timeline upload against a non-production test family on hosted, with explicit approval, and capture the response.
