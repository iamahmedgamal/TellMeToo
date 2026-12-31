-- Someone who sent from the website may ask to hear when the message is answered. The browser's push address is kept
-- encrypted, found again only by its hash (a label of its own, never joined with owners' addresses or sender hashes),
-- and dropped once it has been told, or after 30 days. receipt: the hash the message is stored under; link: the sender's own receipt, encrypted.
CREATE TABLE reply_watch(receipt TEXT PRIMARY KEY, ehash TEXT NOT NULL, endpoint TEXT NOT NULL, link TEXT NOT NULL, created INTEGER NOT NULL, answered INTEGER);
CREATE INDEX reply_watch_ehash ON reply_watch(ehash);
