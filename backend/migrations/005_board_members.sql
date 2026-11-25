-- Hər board üçün ayrıca iştirakçı siyahısı.
CREATE TABLE IF NOT EXISTS board_members (
    board_id  INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (board_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_board_members_user ON board_members (user_id);

-- Mövcud board-lar üçün ilkin məlumatı workspace üzvlərindən doldur.
INSERT INTO board_members (board_id, user_id)
SELECT b.id, m.user_id
FROM boards b
JOIN workspace_members m ON m.workspace_id = b.workspace_id AND m.status = 'active'
ON CONFLICT (board_id, user_id) DO NOTHING;

ALTER TABLE board_members ENABLE ROW LEVEL SECURITY;
