-- Target-side follower aggregate lookup; outbound graph already indexed by primary key (src,dst).
CREATE INDEX IF NOT EXISTS follows_dst_src ON follows(dst,src);
