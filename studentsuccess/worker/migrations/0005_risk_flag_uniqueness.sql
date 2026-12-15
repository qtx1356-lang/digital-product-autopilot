-- Keep one active flag per learner and flag type so repeated recalculation is safe.
DELETE FROM risk_flags
WHERE status='open'
  AND id NOT IN (
    SELECT MIN(id)
    FROM risk_flags
    WHERE status='open'
    GROUP BY tenant_id, learner_id, flag_type
  );

CREATE UNIQUE INDEX IF NOT EXISTS risk_flags_one_open_per_type
ON risk_flags(tenant_id, learner_id, flag_type)
WHERE status='open';
