-- READ ONLY, execute only after exact migrations applied to isolated staging database.
SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name;
SELECT COUNT(*) AS application_tables FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'d1_migrations';
SELECT id,intake_paused,guests_paused,publication_paused FROM config;
SELECT id,rev FROM revision;
PRAGMA table_info(blocks);
PRAGMA table_info(questions);
PRAGMA table_info(recipient_safety);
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
