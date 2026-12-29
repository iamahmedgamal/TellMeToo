-- READ ONLY. Execute only after exact migrations 0001-0009 were applied to the
-- isolated staging database (docs/STAGING-SETUP.md section 3). Every result
-- must match the expected values in the comments; any mismatch is a stop.
-- Expected: 26 application tables, 14 explicit indexes, 1 trigger.
-- Re-verified locally 2026-12-27 by applying 0001-0009 to in-memory SQLite
-- (local SQLite, same exact migrations through 0009): 26 tables / 14 explicit indexes / 1 trigger, config flags
-- 0, revision 0. synthetic_tokens + firebase_fixture_identities exist in the
-- lab schema and MUST be empty here; they are staging-forbidden auth paths
-- even though migration 0008 now creates a separate production identity mapping (STAGING-GATES §1.4).
SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name;
SELECT COUNT(*) AS application_tables FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'d1_migrations';
-- Explicit indexes only (sql IS NOT NULL excludes autoindexes from UNIQUE/PK).
SELECT COUNT(*) AS explicit_indexes FROM sqlite_master WHERE type='index' AND sql IS NOT NULL;
SELECT name,tbl_name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL ORDER BY name;
-- 0009: target-side follower lookup must be indexed (dst,src in that order).
PRAGMA index_info(follows_dst_src);
-- Expected trigger: usage_negative_guard only.
SELECT COUNT(*) AS triggers FROM sqlite_master WHERE type='trigger';
SELECT name,tbl_name FROM sqlite_master WHERE type='trigger' ORDER BY name;
-- CLI bookkeeping: 9 rows (0001..0009 filenames) when applied via Wrangler.
-- If this table is absent the migrations were not CLI-applied: stop and
-- reconcile against inspected schema/history (STAGING-SETUP.md section 3).
SELECT name FROM d1_migrations ORDER BY id;
-- Expected: one config row, all pause flags 0; one revision row, rev 0.
SELECT id,intake_paused,guests_paused,publication_paused FROM config;
SELECT id,rev FROM revision;
PRAGMA table_info(blocks);
PRAGMA table_info(questions);
PRAGMA table_info(recipient_safety);
-- 0006: tokens_valid_after_ms present. 0007: events.opens_at/closes_at and
-- polls/poll_options/poll_votes present.
PRAGMA table_info(firebase_fixture_identities);
PRAGMA table_info(firebase_identities);
PRAGMA table_info(events);
PRAGMA table_info(polls);
PRAGMA table_info(poll_options);
PRAGMA table_info(poll_votes);
-- Expected: every count below is 0 on a fresh staging database.
SELECT 'accounts' AS relation,COUNT(*) AS rows FROM accounts
UNION ALL SELECT 'audit',COUNT(*) FROM audit
UNION ALL SELECT 'blocked_principals',COUNT(*) FROM blocked_principals
UNION ALL SELECT 'blocks',COUNT(*) FROM blocks
UNION ALL SELECT 'cases',COUNT(*) FROM cases
UNION ALL SELECT 'events',COUNT(*) FROM events
UNION ALL SELECT 'firebase_fixture_identities',COUNT(*) FROM firebase_fixture_identities
UNION ALL SELECT 'firebase_identities',COUNT(*) FROM firebase_identities
UNION ALL SELECT 'follows',COUNT(*) FROM follows
UNION ALL SELECT 'idem',COUNT(*) FROM idem
UNION ALL SELECT 'poll_options',COUNT(*) FROM poll_options
UNION ALL SELECT 'poll_votes',COUNT(*) FROM poll_votes
UNION ALL SELECT 'polls',COUNT(*) FROM polls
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
