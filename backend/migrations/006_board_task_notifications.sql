ALTER TABLE notifications ADD COLUMN IF NOT EXISTS board_id INTEGER;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS task_id INTEGER;

CREATE INDEX IF NOT EXISTS idx_notifications_board ON notifications (board_id);
CREATE INDEX IF NOT EXISTS idx_notifications_task ON notifications (task_id);
