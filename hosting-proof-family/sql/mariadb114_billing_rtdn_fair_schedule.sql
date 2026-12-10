-- F004 (Codex audit 20261210): the reconcile inbox pass now selects a bounded
-- slice of each status ('pending', 'unbound') ordered by attempts (least-
-- attempted first, then updated_at) so neither class starves the other and the
-- backlog rotates exactly regardless of TIMESTAMP resolution. Add a
-- (status, attempts, updated_at) index so that ordered, bounded pull is served
-- from the index instead of a filesort as the inbox grows. Additive and
-- idempotent-ish: guard against re-adding the key so the migration can re-apply.
SET @idx := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'fhc_billing_rtdn_inbox'
    AND index_name = 'idx_fhc_billing_rtdn_inbox_sched'
);
SET @ddl := IF(@idx = 0,
  'ALTER TABLE fhc_billing_rtdn_inbox ADD KEY idx_fhc_billing_rtdn_inbox_sched (status, attempts, updated_at)',
  'DO 0');
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
