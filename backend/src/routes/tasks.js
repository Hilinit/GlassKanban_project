const express = require('express')
const { query, transaction } = require('../db')
const requireAuth = require('../middleware/auth')
const { getTaskForUser, getColumnForUser, getMembership } = require('../access')
const { forbid, FULL_NAME } = require('../http')
const { saveOrder, insertAt } = require('../order')
const { notify } = require('../notify')
const { isCompletedColumnTitle } = require('../columnStatus')

const router = express.Router()
router.use(requireAuth)

const PRIORITIES = ['low', 'medium', 'high']

// Tapşırığı lövhədə göründüyü formada qaytarır (assignee adı + şərh sayı ilə)
async function loadTask(taskId) {
    const rows = await query(
        `SELECT t.id, t.column_id, t.title, t.description, t.priority, t.position,
                to_char(t.due_date, 'YYYY-MM-DD') AS due_date,
                t.completion_link, t.completion_note,
                t.assignee_id, ${FULL_NAME('u')} AS assignee_name, u.avatar_url AS assignee_avatar_url,
                (SELECT COUNT(*) FROM comments WHERE task_id = t.id)::int AS comment_count
         FROM tasks t
         LEFT JOIN users u ON u.id = t.assignee_id
         WHERE t.id = $1`,
        [taskId]
    )
    return rows[0]
}

// Göndərilən məlumatı yoxlayır. `existing` varsa, göndərilməyən sahələr köhnə qiymətini saxlayır.
// Qaytarır: { error } və ya { values }
async function validateTaskInput(body, workspaceId, existing, boardId = existing?.board_id) {
    const has = (key) => Object.prototype.hasOwnProperty.call(body, key)

    const title = has('title') ? String(body.title || '').trim() : existing.title
    if (!title) return { error: 'Tapşırıq başlığı tələb olunur' }
    if (title.length > 200) return { error: 'Başlıq çox uzundur (maks. 200 simvol)' }

    const description = has('description') ? String(body.description || '').trim() : (existing ? existing.description : '')

    const priority = has('priority') ? body.priority : (existing ? existing.priority : 'low')
    if (!PRIORITIES.includes(priority)) return { error: 'Prioritet yanlışdır' }

    let due_date = existing ? existing.due_date : null
    if (has('due_date')) {
        due_date = body.due_date || null
        if (due_date) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(due_date)) return { error: 'Tarix formatı yanlışdır' }
            const parsedDueDate = new Date(`${due_date}T00:00:00.000Z`)
            if (Number.isNaN(parsedDueDate.getTime()) || parsedDueDate.toISOString().slice(0, 10) !== due_date) {
                return { error: 'Düzgün son tarix daxil edin' }
            }
        }
    }
    if (due_date && boardId) {
        const boardRows = await query(
            `SELECT to_char(due_date, 'YYYY-MM-DD') AS due_date
             FROM boards WHERE id = $1`,
            [boardId]
        )
        const boardDueDate = boardRows[0]?.due_date
        if (boardDueDate && due_date > boardDueDate) {
            return { error: `Tapşırığın son tarixi lövhənin son tarixini (${boardDueDate}) keçə bilməz` }
        }
    }

    let assignee_id = existing ? existing.assignee_id : null
    if (has('assignee_id')) {
        assignee_id = body.assignee_id ? Number(body.assignee_id) : null
        if (assignee_id) {
            const member = await getMembership(workspaceId, assignee_id)
            if (!member) return { error: 'Təyin olunan şəxs bu workspace-in üzvü deyil' }
            if (boardId) {
                const rows = await query(
                    'SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2',
                    [boardId, assignee_id]
                )
                if (rows.length === 0) return { error: 'Təyin olunan şəxs bu lövhənin iştirakçısı deyil' }
            }
        }
    }

    return { values: { title, description, priority, due_date, assignee_id } }
}

// GET /api/tasks/:id  -> tapşırıq + şərhlər
router.get('/:id', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })

    const task = await loadTask(found.id)
    const comments = await query(
        `SELECT c.id, c.text, c.created_at, c.user_id, ${FULL_NAME('u')} AS user_name, u.avatar_url
         FROM comments c LEFT JOIN users u ON u.id = c.user_id
         WHERE c.task_id = $1
         ORDER BY c.created_at, c.id`,
        [found.id]
    )
    const progressMessages = await query(
        `SELECT p.id, p.message, p.created_at, p.user_id,
                ${FULL_NAME('u')} AS user_name, u.avatar_url
         FROM task_progress_messages p
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.task_id = $1
         ORDER BY p.created_at, p.id`,
        [found.id]
    )
    res.json({
        task,
        comments,
        progress_messages: progressMessages.map(message => ({
            ...message,
            can_delete: found.my_role === 'owner' || Number(message.user_id) === Number(req.user.id)
        })),
        can_record_progress: found.my_role === 'owner' || Number(found.assignee_id) === Number(req.user.id)
    })
})

// POST /api/tasks/:id/progress-messages { message }
router.post('/:id/progress-messages', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })
    if (found.my_role !== 'owner' && Number(found.assignee_id) !== Number(req.user.id)) return forbid(res)

    const body = req.body || {}
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (!message) return res.status(400).json({ error: 'İcra qeydi boş ola bilməz' })
    if (message.length > 2000) return res.status(400).json({ error: 'İcra qeydi maksimum 2000 simvol ola bilər' })

    const rows = await query(
        `INSERT INTO task_progress_messages (task_id, user_id, message)
         VALUES ($1, $2, $3)
         RETURNING id, message, created_at, user_id`,
        [found.id, req.user.id, message]
    )
    const userRows = await query(
        `SELECT ${FULL_NAME('users')} AS user_name, avatar_url FROM users WHERE id = $1`,
        [req.user.id]
    )
    res.status(201).json({
        progress_message: {
            ...rows[0],
            user_name: userRows[0].user_name,
            avatar_url: userRows[0].avatar_url,
            can_delete: true
        }
    })
})

// DELETE /api/tasks/:id/progress-messages/:messageId
router.delete('/:id/progress-messages/:messageId', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })

    const messageId = Number(req.params.messageId)
    if (!Number.isSafeInteger(messageId) || messageId < 1) {
        return res.status(404).json({ error: 'İcra qeydi tapılmadı' })
    }

    const messages = await query(
        'SELECT id, user_id FROM task_progress_messages WHERE id = $1 AND task_id = $2',
        [messageId, found.id]
    )
    if (messages.length === 0) return res.status(404).json({ error: 'İcra qeydi tapılmadı' })

    if (found.my_role !== 'owner' && Number(messages[0].user_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Yalnız öz icra qeydlərini silə bilərsən' })
    }

    await query(
        'DELETE FROM task_progress_messages WHERE id = $1 AND task_id = $2',
        [messageId, found.id]
    )
    res.json({ ok: true })
})

// PATCH /api/tasks/:id  { title?, description?, priority?, due_date?, assignee_id? }
router.patch('/:id', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })
    if (found.my_role !== 'owner') return forbid(res)

    const has = (key) => Object.prototype.hasOwnProperty.call(req.body, key)
    const editsTask = ['title', 'description', 'priority', 'due_date'].some(has)
    const changesAssignee = has('assignee_id')
    if (
        (editsTask && !found.perms.edit_task) ||
        (changesAssignee && !found.perms.assign_task) ||
        (!editsTask && !changesAssignee)
    ) return forbid(res)

    const { error, values } = await validateTaskInput(req.body, found.workspace_id, found, found.board_id)
    if (error) return res.status(400).json({ error })

    await query(
        `UPDATE tasks SET title = $1, description = $2, priority = $3, due_date = $4, assignee_id = $5
         WHERE id = $6`,
        [values.title, values.description, values.priority, values.due_date, values.assignee_id, found.id]
    )
    if (changesAssignee && values.assignee_id && values.assignee_id !== found.assignee_id) {
        await notify(values.assignee_id, found.workspace_id, req.user.id, 'task_assigned', null, found.board_id, found.id)
    }
    res.json({ task: await loadTask(found.id) })
})

// PATCH /api/tasks/:id/completion-evidence  { completion_link?, completion_note? }
router.patch('/:id/completion-evidence', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })
    const body = req.body || {}

    const hasLink = Object.prototype.hasOwnProperty.call(body, 'completion_link')
    const hasNote = Object.prototype.hasOwnProperty.call(body, 'completion_note')
    if (!hasLink && !hasNote) return res.status(400).json({ error: 'Saxlanılacaq məlumat göndərilməyib' })
    if (found.my_role !== 'owner' && Number(found.assignee_id) !== Number(req.user.id)) return forbid(res)

    const link = hasLink ? body.completion_link : undefined
    const note = hasNote ? body.completion_note : undefined
    if (hasLink && (typeof link !== 'string' || link.length > 2000)) {
        return res.status(400).json({ error: 'Link düzgün olmalı və 2000 simvoldan uzun olmamalıdır' })
    }
    if (hasNote && (typeof note !== 'string' || note.trim().length > 2000)) {
        return res.status(400).json({ error: 'Qeyd maksimum 2000 simvol ola bilər' })
    }
    if (hasLink && link.trim()) {
        const taskColumn = await query(
            'SELECT title FROM columns WHERE id = $1 AND board_id = $2',
            [found.column_id, found.board_id]
        )
        if (taskColumn.length === 0 || !isCompletedColumnTitle(taskColumn[0].title)) {
            return res.status(400).json({ error: 'Link yalnız tamamlanmış tapşırığa əlavə edilə bilər' })
        }
        try {
            const parsed = new URL(link.trim())
            if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Unsupported protocol')
        } catch {
            return res.status(400).json({ error: 'Link http:// və ya https:// ilə başlamalıdır' })
        }
    }

    await query(
        `UPDATE tasks
         SET completion_link = CASE WHEN $1 THEN $2 ELSE completion_link END,
             completion_note = CASE WHEN $3 THEN $4 ELSE completion_note END
         WHERE id = $5`,
        [hasLink, hasLink ? link.trim() : null, hasNote, hasNote ? note.trim() : null, found.id]
    )
    res.json({ task: await loadTask(found.id) })
})

// PATCH /api/tasks/:id/move  { column_id, position }
// Tapşırığı başqa sütuna (və ya eyni sütunda başqa yerə) köçürür
router.patch('/:id/move', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })

    if (found.my_role === 'owner' && !found.perms.move_task) return forbid(res)

    const targetColumn = await getColumnForUser(req.body.column_id, req.user.id)
    if (!targetColumn || targetColumn.board_id !== found.board_id) {
        return res.status(400).json({ error: 'Hədəf sütun yanlışdır' })
    }

    await transaction(async (client) => {
        const sameColumn = targetColumn.id === found.column_id

        // Hədəf sütundakı tapşırıqların sırası
        const target = await client.query(
            'SELECT id FROM tasks WHERE column_id = $1 AND deleted_at IS NULL ORDER BY position, id',
            [targetColumn.id]
        )
        const newOrder = insertAt(target.rows.map(r => r.id), found.id, req.body.position)

        await client.query('UPDATE tasks SET column_id = $1 WHERE id = $2', [targetColumn.id, found.id])
        await saveOrder(client, 'tasks', newOrder)

        // Başqa sütundan gəlibsə, köhnə sütunun boşluğunu bağla
        if (!sameColumn) {
            const source = await client.query(
                'SELECT id FROM tasks WHERE column_id = $1 AND deleted_at IS NULL ORDER BY position, id',
                [found.column_id]
            )
            await saveOrder(client, 'tasks', source.rows.map(r => r.id))
        }
    })
    res.json({ ok: true })
})

// DELETE /api/tasks/:id
router.delete('/:id', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })

    if (found.my_role !== 'owner' || !found.perms.delete_task) return forbid(res)

    await query('UPDATE tasks SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL', [found.id])
    res.json({ ok: true })
})

// POST /api/tasks/:id/restore
router.post('/:id/restore', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id, true)
    if (!found || !found.deleted_at) return res.status(404).json({ error: 'Silinmiş tapşırıq tapılmadı' })
    if (found.my_role !== 'owner' || !found.perms.delete_task) return forbid(res)

    await query(
        `UPDATE tasks
         SET deleted_at = NULL,
             position = (SELECT COALESCE(MAX(position) + 1, 0)
                         FROM tasks
                         WHERE column_id = $2 AND deleted_at IS NULL)
         WHERE id = $1 AND deleted_at IS NOT NULL`,
        [found.id, found.column_id]
    )
    res.json({ ok: true })
})

// POST /api/tasks/:id/comments  { text }
router.post('/:id/comments', async (req, res) => {
    const found = await getTaskForUser(req.params.id, req.user.id)
    if (!found) return res.status(404).json({ error: 'Tapşırıq tapılmadı' })
    const text = (req.body.text || '').trim()
    if (!text) return res.status(400).json({ error: 'Şərh boş ola bilməz' })

    const rows = await query(
        `INSERT INTO comments (task_id, user_id, text) VALUES ($1, $2, $3)
         RETURNING id, text, created_at, user_id`,
        [found.id, req.user.id, text]
    )
    const users = await query(`SELECT ${FULL_NAME('users')} AS name, avatar_url FROM users WHERE id = $1`, [req.user.id])
    res.status(201).json({ comment: { ...rows[0], user_name: users[0].name, avatar_url: users[0].avatar_url } })
})

module.exports = router
module.exports.loadTask = loadTask
module.exports.validateTaskInput = validateTaskInput
