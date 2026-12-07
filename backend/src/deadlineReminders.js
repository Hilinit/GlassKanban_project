const { query } = require('./db')

let running = false

async function sendDeadlineReminders() {
    if (running) return
    running = true
    try {
        await query(
            `WITH candidates AS (
                 SELECT t.id AS task_id, t.assignee_id AS user_id, t.due_date, offsets.days_before
                 FROM tasks t
                 JOIN columns c ON c.id = t.column_id
                 CROSS JOIN (VALUES (3::smallint), (1::smallint)) AS offsets(days_before)
                 WHERE t.deleted_at IS NULL
                   AND t.assignee_id IS NOT NULL
                   AND t.due_date = CURRENT_DATE + offsets.days_before
                   AND (
                       (SELECT COUNT(*) FROM columns WHERE board_id = c.board_id) <= 1
                       OR c.id <> (
                           SELECT id FROM columns
                           WHERE board_id = c.board_id
                           ORDER BY position DESC, id DESC
                           LIMIT 1
                       )
                   )
             ),
             inserted AS (
                 INSERT INTO task_deadline_reminders (task_id, user_id, due_date, days_before)
                 SELECT task_id, user_id, due_date, days_before FROM candidates
                 ON CONFLICT DO NOTHING
                 RETURNING task_id, user_id, due_date
             )
             INSERT INTO notifications (user_id, workspace_id, actor_id, type, board_id, task_id)
             SELECT i.user_id, b.workspace_id, NULL, 'task_deadline_approaching', b.id, t.id
             FROM inserted i
             JOIN tasks t ON t.id = i.task_id AND t.assignee_id = i.user_id AND t.due_date = i.due_date
             JOIN columns c ON c.id = t.column_id
             JOIN boards b ON b.id = c.board_id`
        )
    } finally {
        running = false
    }
}

function startDeadlineReminders() {
    const run = () => sendDeadlineReminders().catch(err => {
        console.error('Tapşırıq deadline bildirişlərini göndərmək mümkün olmadı:', err)
    })

    run()
    const timer = setInterval(run, 60 * 60 * 1000)
    timer.unref()
    return timer
}

module.exports = { sendDeadlineReminders, startDeadlineReminders }
