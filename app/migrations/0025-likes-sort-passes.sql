-- An owner can stop visitors sorting their answers by likes.
ALTER TABLE users ADD COLUMN likes_sort INTEGER NOT NULL DEFAULT 1;
-- "Not interested" in Explore: the answer is hidden from that person, and after three from one page, the page is.
CREATE TABLE passes(uid TEXT NOT NULL, mid INTEGER NOT NULL, owner TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(uid, mid));
