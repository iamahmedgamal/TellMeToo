-- READ ONLY. Execute only after exact migrations 0001-0005 were applied to the
-- isolated staging database (docs/STAGING-SETUP.md section 3). Every result
-- must match the expected values in the comments; any mismatch is a stop.
-- Expected: 22 application tables, 10 explicit indexes, 1 trigger.
SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name;
SELECT COUNT(*) AS application_tables FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'d1_migrations';
-- Explicit indexes only (sql IS NOT NULL excludes autoindexes from UNIQUE/PK).
SELECT COUNT(*) AS explicit_indexes FROM sqlite_master WHERE type='index' AND sql IS NOT NULL;
SELECT name,tbl_name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL ORDER BY name;
-- Expected trigger: usage_negative_guard only.
SELECT COUNT(*) AS triggers FROM sqlite_master WHERE type='trigger';
SELECT name,tbl_name FROM sqlite_master WHERE type='trigger' ORDER BY name;
-- CLI bookkeeping: 5 rows (0001..0005 filenames) when applied via Wrangler.
-- If this table is absent the migrations were not CLI-applied: stop and
-- reconcile against inspected schema/history (STAGING-SETUP.md section 3).
SELECT name FROM d1_migrations ORDER BY id;
-- Expected: one config row, all pause flags 0; one revision row, rev 0.
SELECT id,intake_paused,guests_paused,publication_paused FROM config;
SELECT id,rev FROM revision;
PRAGMA table_info(blocks);
PRAGMA table_info(questions);
PRAGMA table_info(recipient_safety);
-- Expected: every count below is 0 on a fresh staging database.
SELECT 'accounts' AS relation,COUNT(*) AS rows FROM accounts
UNION ALL SELECT 'audit',COUNT(*) FROM audit
UNION ALL SELECT 'blocked_principals',COUNT(*) FROM blocked_principals
UNION ALL SELECT 'blocks',COUNT(*) FROM blocks
UNION ALL SELECT 'cases',COUNT(*) FROM cases
UNION ALL SELECT 'events',COUNT(*) FROM events
UNION ALL SELECT 'firebase_fixture_identities',COUNT(*) FROM firebase_fixture_identities
UNION ALL SELECT 'follows',COUNT(*) FROM follows
UNION ALL SELECT 'idem',COUNT(*) FROM idem
UNION ALL SELECT 'profile_drafts',COUNT(*) FROM profile_drafts
UNION ALL SELECT 'profiles',COUNT(*) FROM profiles
UNION ALL SELECT 'questions',COUNT(*) FROM questions
UNION ALL SELECT 'reactions',COUNT(*) FROM reactions
UNION ALL SELECT 'receipts',COUNT(*) FROM receipts
UNION ALL SELECT 'recipient_safety',COUNT(*) FROM recipient_safety
UNION ALL SELECT 'report_keys',COUNT(*) FROM report_keys
UNION ALL SELECT 'synthetic_tokens',COUNT(*) FROM synthetic_tokens
UNION ALL SELECT 'usage',COUNT(*) FROM usage
UNION ALL SELECT 'used_guest_tokens',COUNT(*) FROM used_guest_tokens
UNION ALL SELECT 'username_history',COUNT(*) FROM username_history;
