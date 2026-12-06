-- Newest comments get their reply first (a reply to a fresh comment gets seen). comment_at is when
-- the comment was posted (filled in by the comment scan); bumped counts how often Instagram refused
-- this reply during a block, and pushes it behind the others.
ALTER TABLE reply_queue ADD COLUMN comment_at TEXT;
ALTER TABLE reply_queue ADD COLUMN bumped INTEGER NOT NULL DEFAULT 0;
