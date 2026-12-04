-- Executed by scripts/restore.sh OUTSIDE the restore transaction. DROP SCHEMA takes
-- ACCESS EXCLUSIVE locks, so a reconnecting app pool would block it forever; evict
-- other client backends first and let lock_timeout inside the transaction fail a
-- racing connection cleanly instead of hanging.
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_backend_pid()
  AND backend_type = 'client backend';
