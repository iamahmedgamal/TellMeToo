-- Proposed D1 schema only; no D1 execution or deployment.
CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,role TEXT NOT NULL CHECK(role IN ('user','admin')),adult_verified INTEGER NOT NULL,terms_accepted INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS profiles(uid TEXT PRIMARY KEY REFERENCES accounts(id),username TEXT NOT NULL UNIQUE,display_name TEXT NOT NULL,avatar TEXT NOT NULL,bio TEXT NOT NULL DEFAULT '',allow_anonymous INTEGER NOT NULL DEFAULT 1,allow_guest INTEGER NOT NULL DEFAULT 0,accept_questions INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS username_history(username TEXT PRIMARY KEY,uid TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS profile_drafts(uid TEXT PRIMARY KEY REFERENCES accounts(id),username TEXT NOT NULL UNIQUE,display_name TEXT NOT NULL,avatar TEXT NOT NULL,bio TEXT NOT NULL,case_id TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS follows(src TEXT REFERENCES accounts(id),dst TEXT REFERENCES accounts(id),PRIMARY KEY(src,dst),CHECK(src<>dst));
CREATE TABLE IF NOT EXISTS blocks(src TEXT NOT NULL,dst TEXT NOT NULL,PRIMARY KEY(src,dst),CHECK(src<>dst));
CREATE TABLE IF NOT EXISTS blocked_principals(principal TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS questions(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,recipient TEXT NOT NULL REFERENCES accounts(id),sender TEXT NOT NULL,body BLOB NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('question','confession')),visibility TEXT NOT NULL CHECK(visibility IN ('public','private')),anonymous INTEGER NOT NULL,public_consent INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','held','review','published','rejected','hidden')),moderation TEXT NOT NULL,created INTEGER NOT NULL,answer BLOB,event_id TEXT,event_state TEXT NOT NULL DEFAULT 'pending',CHECK(kind<>'confession' OR (visibility='private' AND public_consent=0)),CHECK(visibility<>'public' OR (public_consent=1 AND kind='question')));
CREATE INDEX IF NOT EXISTS q_inbox ON questions(recipient,seq DESC);
CREATE INDEX IF NOT EXISTS q_public ON questions(status,visibility,recipient,seq DESC);
CREATE INDEX IF NOT EXISTS q_sender ON questions(sender,recipient,created);
CREATE INDEX IF NOT EXISTS q_event ON questions(event_id,seq DESC);
CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,owner TEXT NOT NULL REFERENCES accounts(id),title TEXT NOT NULL,slug TEXT UNIQUE NOT NULL,selected TEXT REFERENCES questions(id),active INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reactions(qid TEXT REFERENCES questions(id),actor TEXT REFERENCES accounts(id),reaction TEXT NOT NULL CHECK(reaction IN ('heart','support')),PRIMARY KEY(qid,actor));
CREATE TABLE IF NOT EXISTS cases(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('screen','publication','event_publication','report','profile')),target_id TEXT NOT NULL,reason TEXT NOT NULL,priority TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',created INTEGER NOT NULL,reviewer TEXT,decision TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS cases_open ON cases(status,priority,seq DESC);
CREATE TABLE IF NOT EXISTS report_keys(actor TEXT NOT NULL,target_id TEXT NOT NULL,case_id TEXT NOT NULL REFERENCES cases(id),PRIMARY KEY(actor,target_id));
CREATE TABLE IF NOT EXISTS receipts(token_hash TEXT PRIMARY KEY,qid TEXT NOT NULL REFERENCES questions(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS used_guest_tokens(jti TEXT PRIMARY KEY,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS idem(actor TEXT NOT NULL,route TEXT NOT NULL,key TEXT NOT NULL,digest TEXT NOT NULL,response BLOB NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(actor,route,key));
CREATE TABLE IF NOT EXISTS usage(day INTEGER NOT NULL,actor TEXT NOT NULL,bucket TEXT NOT NULL,amount INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(day,actor,bucket));
CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY AUTOINCREMENT,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1),intake_paused INTEGER NOT NULL DEFAULT 0,guests_paused INTEGER NOT NULL DEFAULT 0,publication_paused INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO config(id) VALUES(1);

-- Local synthetic identities must be installed out-of-band. No HTTP signer or seed route.
CREATE TABLE IF NOT EXISTS synthetic_tokens(digest TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
-- All writer paths MUST be guarded with the revision check in the first statement of batch().
CREATE TABLE IF NOT EXISTS revision(id INTEGER PRIMARY KEY CHECK(id=1),rev INTEGER NOT NULL CHECK(rev>=0));
INSERT OR IGNORE INTO revision VALUES(1,0);
-- Only for offline RSA verifier integration test; NEVER a production Firebase identity registry.
CREATE TABLE IF NOT EXISTS firebase_fixture_identities(firebase_uid TEXT PRIMARY KEY,uid TEXT NOT NULL UNIQUE REFERENCES accounts(id));
