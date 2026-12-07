ALTER TABLE boards ADD COLUMN IF NOT EXISTS due_date DATE;

CREATE TABLE IF NOT EXISTS task_deadline_reminders (
    task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    due_date   DATE NOT NULL,
    days_before SMALLINT NOT NULL CHECK (days_before IN (1, 3)),
    sent_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (task_id, user_id, due_date, days_before)
);

ALTER TABLE task_deadline_reminders ENABLE ROW LEVEL SECURITY;
