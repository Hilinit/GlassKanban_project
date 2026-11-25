// Bildiriş yaratmaq. Bildiriş istifadəçinin şəxsi hesabına yazılır (user_id), amma HƏMİŞƏ konkret workspace ilə bağlıdır.
// type: invitation | invitation_accepted | invitation_rejected
// client verilərsə (transaction içində), eyni transaction-da yazılır.
const { query } = require('./db')

async function notify(userId, workspaceId, actorId, type, client, boardId = null, taskId = null) {
    const sql = 'INSERT INTO notifications (user_id, workspace_id, actor_id, type, board_id, task_id) VALUES ($1, $2, $3, $4, $5, $6)'
    const params = [userId, workspaceId, actorId, type, boardId, taskId]
    if (client) await client.query(sql, params)
    else await query(sql, params)
}

module.exports = { notify }
