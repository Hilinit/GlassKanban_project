const express = require('express')
const { query, transaction } = require('../db')
const requireAuth = require('../middleware/auth')
const { getBoardForUser } = require('../access')
const { forbid, FULL_NAME } = require('../http')
const { notify } = require('../notify')

const router = express.Router()
router.use(requireAuth)

// GET /api/boards/:id  -> board + üzvlər + sütunlar (içində tapşırıqlarla)
router.get('/:id', async (req, res) => {
    const board = await getBoardForUser(req.params.id, req.user.id)
    if (!board) return res.status(404).json({ error: 'Board tapılmadı' })

    const columns = await query(
        'SELECT id, board_id, title, position FROM columns WHERE board_id = $1 ORDER BY position, id',
        [board.id]
    )

    const columnIds = columns.map(c => c.id)
    const tasks = columnIds.length
        ? await query(
            `SELECT t.id, t.column_id, t.title, t.description, t.priority, t.position,
                    to_char(t.due_date, 'YYYY-MM-DD') AS due_date,
                    t.assignee_id, ${FULL_NAME('u')} AS assignee_name, u.avatar_url AS assignee_avatar_url,
                    (SELECT COUNT(*) FROM comments WHERE task_id = t.id)::int AS comment_count
             FROM tasks t
             LEFT JOIN users u ON u.id = t.assignee_id
             WHERE t.column_id = ANY($1) AND t.deleted_at IS NULL
             ORDER BY t.position, t.id`,
            [columnIds]
        )
        : []

    const members = await query(
        `SELECT u.id, ${FULL_NAME('u')} AS name, u.email, u.avatar_url, wm.role
         FROM board_members bm
         JOIN users u ON u.id = bm.user_id
         JOIN workspace_members wm ON wm.workspace_id = $1 AND wm.user_id = bm.user_id AND wm.status = 'active'
         WHERE bm.board_id = $2
         ORDER BY u.name`,
        [board.workspace_id, board.id]
    )

    const workspaces = await query('SELECT id, name FROM workspaces WHERE id = $1', [board.workspace_id])
    const availableMembers = await query(
        `SELECT u.id, ${FULL_NAME('u')} AS name, u.email, u.avatar_url, m.role
         FROM workspace_members m JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = $1 AND m.status = 'active'
         ORDER BY u.name`,
        [board.workspace_id]
    )

    res.json({
        board: {
            id: board.id,
            workspace_id: board.workspace_id,
            title: board.title,
            due_date: board.due_date
                ? new Date(board.due_date).toISOString().slice(0, 10)
                : null,
            created_at: board.created_at
        },
        workspace: workspaces[0],
        members,
        available_members: availableMembers,
        role: board.my_role,
        permissions: board.my_role === 'owner' ? board.perms : {
            ...board.perms,
            create_task: false,
            edit_task: false,
            move_task: true,
            delete_task: false,
            assign_task: false,
            comment: true,
            delete_own_comment: false,
            create_column: false,
            edit_column: false,
            move_column: false,
            delete_column: false
        },
        columns: columns.map(col => ({
            ...col,
            tasks: tasks.filter(t => t.column_id === col.id)
        }))
    })
})

// Board iştirakçılarını idarə et (yalnız workspace owner)
router.post('/:id/members', async (req, res) => {
    const board = await getBoardForUser(req.params.id, req.user.id)
    if (!board) return res.status(404).json({ error: 'Board tapılmadı' })
    if (board.my_role !== 'owner') return forbid(res)

    const requestedIds = Array.isArray(req.body.user_ids) ? req.body.user_ids : [req.body.user_id]
    const userIds = [...new Set(requestedIds.map(Number))]
    if (userIds.length === 0 || userIds.some(id => !Number.isSafeInteger(id) || id < 1)) {
        return res.status(400).json({ error: 'Ən azı bir düzgün iştirakçı seçilməlidir' })
    }

    const workspaceMembers = await query(
        `SELECT user_id FROM workspace_members
         WHERE workspace_id = $1 AND status = 'active' AND user_id = ANY($2)`,
        [board.workspace_id, userIds]
    )
    if (workspaceMembers.length !== userIds.length) {
        return res.status(400).json({ error: 'Seçilən istifadəçilərdən biri workspace-in aktiv üzvü deyil' })
    }

    const addedIds = await transaction(async client => {
        const inserted = await client.query(
            `INSERT INTO board_members (board_id, user_id)
             SELECT $1, selected.user_id
             FROM unnest($2::integer[]) AS selected(user_id)
             ON CONFLICT DO NOTHING
             RETURNING user_id`,
            [board.id, userIds]
        )
        for (const row of inserted.rows) {
            await notify(row.user_id, board.workspace_id, req.user.id, 'board_added', client, board.id)
        }
        return inserted.rows.map(row => row.user_id)
    })
    res.status(201).json({ ok: true, added_user_ids: addedIds })
})

router.delete('/:id/members/:userId', async (req, res) => {
    const board = await getBoardForUser(req.params.id, req.user.id)
    if (!board) return res.status(404).json({ error: 'Board tapılmadı' })
    if (board.my_role !== 'owner') return forbid(res)

    const userId = Number(req.params.userId)
    if (!Number.isInteger(userId)) return res.status(400).json({ error: 'İstifadəçi yanlışdır' })

    await query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [board.id, userId])
    await query(
        `UPDATE tasks SET assignee_id = NULL
         WHERE assignee_id = $1
           AND column_id IN (SELECT id FROM columns WHERE board_id = $2)`,
        [userId, board.id]
    )
    res.json({ ok: true })
})

// PATCH /api/boards/:id  { title?, due_date? }
router.patch('/:id', async (req, res) => {
    const board = await getBoardForUser(req.params.id, req.user.id)
    if (!board) return res.status(404).json({ error: 'Board tapılmadı' })
    if (board.my_role !== 'owner') return forbid(res)

    const body = req.body || {}
    const has = key => Object.prototype.hasOwnProperty.call(body, key)
    if (!has('title') && !has('due_date')) return res.status(400).json({ error: 'Dəyişiklik göndərilməyib' })

    const title = has('title') ? (typeof body.title === 'string' ? body.title.trim() : '') : board.title
    if (!title) return res.status(400).json({ error: 'Board adı boş ola bilməz' })
    if (title.length > 100) return res.status(400).json({ error: 'Board adı maksimum 100 simvol ola bilər' })

    let dueDate = board.due_date
    if (has('due_date')) {
        dueDate = body.due_date
        if (dueDate === null || dueDate === '') {
            dueDate = null
        } else if (typeof dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
            return res.status(400).json({ error: 'Deadline düzgün tarix formatında olmalıdır' })
        } else {
            const parsedDate = new Date(`${dueDate}T00:00:00.000Z`)
            if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dueDate) {
                return res.status(400).json({ error: 'Deadline düzgün tarix olmalıdır' })
            }
        }
    }
    if (typeof dueDate === 'string' || dueDate instanceof Date) {
        const normalizedDueDate = dueDate instanceof Date
            ? dueDate.toISOString().slice(0, 10)
            : dueDate
        const taskRows = await query(
            `SELECT to_char(t.due_date, 'YYYY-MM-DD') AS due_date
             FROM tasks t
             JOIN columns c ON c.id = t.column_id
             WHERE c.board_id = $1 AND t.deleted_at IS NULL AND t.due_date IS NOT NULL
             ORDER BY t.due_date DESC
             LIMIT 1`,
            [board.id]
        )
        if (taskRows[0]?.due_date && taskRows[0].due_date > normalizedDueDate) {
            return res.status(400).json({
                error: `Lövhənin son tarixi mövcud tapşırığın son tarixini (${taskRows[0].due_date}) keçməz şəkildə təyin edilə bilməz`
            })
        }
    }
    const rows = await query(
        `UPDATE boards SET title = $1, due_date = $2 WHERE id = $3
         RETURNING id, workspace_id, title, to_char(due_date, 'YYYY-MM-DD') AS due_date`,
        [title, dueDate, board.id]
    )
    res.json({ board: rows[0] })
})

// DELETE /api/boards/:id
router.delete('/:id', async (req, res) => {
    const board = await getBoardForUser(req.params.id, req.user.id)
    if (!board) return res.status(404).json({ error: 'Board tapılmadı' })
    if (board.my_role !== 'owner') return forbid(res)

    await query('DELETE FROM boards WHERE id = $1', [board.id])
    res.json({ ok: true })
})

// POST /api/boards/:id/columns  { title }  -> sona əlavə olunur
router.post('/:id/columns', async (req, res) => {
    const board = await getBoardForUser(req.params.id, req.user.id)
    if (!board) return res.status(404).json({ error: 'Board tapılmadı' })
    if (!board.perms.create_column) return forbid(res)

    const title = (req.body.title || '').trim()
    if (!title) return res.status(400).json({ error: 'Sütun adı tələb olunur' })

    const rows = await query(
        `INSERT INTO columns (board_id, title, position)
         VALUES ($1, $2, (SELECT COALESCE(MAX(position) + 1, 0) FROM columns WHERE board_id = $1))
         RETURNING id, board_id, title, position`,
        [board.id, title]
    )
    res.status(201).json({ column: { ...rows[0], tasks: [] } })
})

module.exports = router
