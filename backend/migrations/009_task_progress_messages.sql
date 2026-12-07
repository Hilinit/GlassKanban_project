CREATE TABLE IF NOT EXISTS task_progress_messages (
    id         SERIAL PRIMARY KEY,
    task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    message    TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO task_progress_messages (task_id, user_id, message)
SELECT id, assignee_id, completion_note
FROM tasks
WHERE btrim(completion_note) <> '';

CREATE INDEX IF NOT EXISTS idx_task_progress_messages_task
    ON task_progress_messages (task_id, created_at, id);

ALTER TABLE task_progress_messages ENABLE ROW LEVEL SECURITY;
