const express = require('express')
const { query, transaction } = require('../db')
const requireAuth = require('../middleware/auth')
const { getMembership, getAnyMembership } = require('../access')
const { ASSIGNABLE_ROLES, sanitizePermissions, effectivePermissions } = require('../permissions')
const { forbid, FULL_NAME } = require('../http')
const { notify } = require('../notify')

const router = express.Router()
router.use(requireAuth)

const WORKSPACE_ICONS = [
    'layer-group', 'briefcase', 'code', 'rocket',
    'graduation-cap', 'palette', 'chart-line', 'leaf',
    'folder', 'building', 'users', 'calendar-days',
    'heart', 'star', 'bolt', 'shield-halved',
    'wrench', 'book-open', 'globe', 'music',
    'gamepad', 'camera', 'house', 'paw',
    'laptop-code', 'bullhorn', 'pen-ruler', 'hospital',
    'coins', 'cart-shopping', 'utensils', 'plane',
    'dumbbell', 'flask', 'film', 'truck',
    'industry', 'seedling', 'scale-balanced', 'people-group',
    'calendar-check'
]
const WORKSPACE_ICON_IMAGE_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const MAX_WORKSPACE_ICON_IMAGE_LENGTH = 250000
const MAX_MEMBER_JOB_TITLES = 20

function parseJobTitles(input) {
    if (input === undefined || input === null || input === '') return { titles: [] }
    const values = Array.isArray(input) ? input : (typeof input === 'string' ? [input] : null)
    if (!values) return { error: 'Vəzifə adları siyahı olmalıdır' }
    if (values.length > MAX_MEMBER_JOB_TITLES) {
        return { error: `Maksimum ${MAX_MEMBER_JOB_TITLES} vəzifə seçilə bilər` }
    }

    const titles = []
    for (const value of values) {
        if (typeof value !== 'string') return { error: 'Vəzifə adları mətn olmalıdır' }
        const title = value.trim()
        if (!title) continue
        if (title.length > 80) return { error: 'Vəzifə adı çox uzundur (maks. 80 simvol)' }
        if (!titles.some(existing => existing.toLocaleLowerCase() === title.toLocaleLowerCase())) {
            titles.push(title)
        }
    }
    return { titles }
}

function optionalText(value, label, maxLength) {
    if (value === undefined || value === null) return { value: '' }
    if (typeof value !== 'string') return { error: `${label} mətn olmalıdır` }

    const text = value.trim()
    if (text.length > maxLength) return { error: `${label} maksimum ${maxLength} simvol ola bilər` }
    return { value: text }
}

function optionalDate(value, label) {
    if (value === undefined || value === null || value === '') return { value: null }
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) {
        return { error: `${label} düzgün tarix formatında olmalıdır` }
    }

    const date = new Date(`${value}T00:00:00.000Z`)
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        return { error: `${label} düzgün tarix olmalıdır` }
    }
    return { value }
}

// GET /api/workspaces  -> mənim workspace-lərim + içindəki board-lar
router.get('/', async (req, res) => {
    const workspaces = await query(
        `SELECT w.id, w.name, w.icon, w.icon_image, w.description, w.goal, w.category,
                to_char(w.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(w.end_date, 'YYYY-MM-DD') AS end_date,
                w.owner_id, m.role, m.job_title, m.job_titles, m.permissions AS my_permissions,
                (SELECT COUNT(*) FROM workspace_members WHERE workspace_id = w.id AND status = 'active')::int AS member_count
         FROM workspaces w
         JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = $1 AND m.status = 'active'
         ORDER BY w.id`,
        [req.user.id]
    )

    const ids = workspaces.map(w => w.id)
    const boards = ids.length
        ? await query(
            `SELECT b.id, b.workspace_id, b.title, b.position, b.duration_workdays,
                    to_char(b.start_date, 'YYYY-MM-DD') AS start_date,
                    to_char(b.due_date, 'YYYY-MM-DD') AS due_date,
                    to_char(b.created_at::date, 'YYYY-MM-DD') AS created_date,
                    ARRAY(SELECT dependency.depends_on_board_id
                          FROM board_dependencies dependency
                          WHERE dependency.board_id = b.id
                          ORDER BY dependency.depends_on_board_id) AS depends_on_board_ids,
                    (SELECT COUNT(*)::int FROM board_members bm_count WHERE bm_count.board_id = b.id) AS member_count,
                    (wm.role = 'owner' OR bm.user_id IS NOT NULL) AS can_open
             FROM boards b
             JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = $2 AND wm.status = 'active'
             LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = $2
             WHERE b.workspace_id = ANY($1)
             ORDER BY b.position, b.id`,
            [ids, req.user.id]
        )
        : []

    const result = workspaces.map(({ my_permissions, ...w }) => ({
        ...w,
        permissions: effectivePermissions(w.role, my_permissions),
        boards: boards.filter(b => b.workspace_id === w.id)
    }))
    res.json({ workspaces: result })
})

// GET /api/workspaces/:id  -> tək workspace (yalnız aktiv üzv): mənim rolum, vəzifəm, icazələrim və board-lar
router.get('/:id', async (req, res) => {
    const rows = await query(
        `SELECT w.id, w.name, w.icon, w.icon_image, w.description, w.goal, w.category,
                to_char(w.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(w.end_date, 'YYYY-MM-DD') AS end_date,
                w.owner_id, m.role, m.job_title, m.job_titles, m.permissions AS my_permissions,
                (SELECT COUNT(*) FROM workspace_members WHERE workspace_id = w.id AND status = 'active')::int AS member_count
         FROM workspaces w
         JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = $2 AND m.status = 'active'
         WHERE w.id = $1`,
        [req.params.id, req.user.id]
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const { my_permissions, ...workspace } = rows[0]
    const boards = await query(
        `SELECT b.id, b.workspace_id, b.title, b.position, b.duration_workdays,
                to_char(b.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(b.due_date, 'YYYY-MM-DD') AS due_date,
                to_char(b.created_at::date, 'YYYY-MM-DD') AS created_date,
                ARRAY(SELECT dependency.depends_on_board_id
                      FROM board_dependencies dependency
                      WHERE dependency.board_id = b.id
                      ORDER BY dependency.depends_on_board_id) AS depends_on_board_ids,
                (SELECT COUNT(*)::int FROM board_members bm_count WHERE bm_count.board_id = b.id) AS member_count,
                (wm.role = 'owner' OR bm.user_id IS NOT NULL) AS can_open
         FROM boards b
         JOIN workspace_members wm ON wm.workspace_id = b.workspace_id AND wm.user_id = $2 AND wm.status = 'active'
         LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = $2
         WHERE b.workspace_id = $1
         ORDER BY b.position, b.id`,
        [req.params.id, req.user.id]
    )
    res.json({ workspace: { ...workspace, permissions: effectivePermissions(workspace.role, my_permissions), boards } })
})

// GET /api/workspaces/:id/gantt -> layihə və görünən board tarixləri
router.get('/:id/gantt', async (req, res) => {
    const membership = await getMembership(req.params.id, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const workspaces = await query(
        `SELECT w.id, w.name, w.icon, w.icon_image, to_char(w.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(w.end_date, 'YYYY-MM-DD') AS end_date,
                wm.role, wm.job_title, wm.job_titles,
                (SELECT COUNT(*) FROM workspace_members
                 WHERE workspace_id = w.id AND status = 'active')::int AS member_count
         FROM workspaces w
         JOIN workspace_members wm ON wm.workspace_id = w.id
             AND wm.user_id = $2 AND wm.status = 'active'
         WHERE w.id = $1`,
        [req.params.id, req.user.id]
    )
    if (workspaces.length === 0) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const boards = await query(
        `SELECT b.id, b.title, b.position, b.duration_workdays,
                to_char(b.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(b.due_date, 'YYYY-MM-DD') AS due_date,
                to_char(b.created_at::date, 'YYYY-MM-DD') AS created_date,
                ARRAY(SELECT dependency.depends_on_board_id
                      FROM board_dependencies dependency
                      WHERE dependency.board_id = b.id
                      ORDER BY dependency.depends_on_board_id) AS depends_on_board_ids,
                (SELECT COUNT(*)
                 FROM tasks t
                 JOIN columns c ON c.id = t.column_id
                 WHERE c.board_id = b.id AND t.deleted_at IS NULL)::int AS total_tasks,
                (SELECT COUNT(*)
                 FROM tasks t
                 JOIN columns c ON c.id = t.column_id
                 WHERE c.board_id = b.id AND t.deleted_at IS NULL
                   AND LOWER(TRANSLATE(c.title, 'əıöüğçş', 'eiougcs'))
                       IN ('tamamlandi', 'completed', 'complete', 'done', 'finished'))::int AS completed_tasks,
                (wm.role = 'owner' OR bm.user_id IS NOT NULL) AS can_open
         FROM boards b
         JOIN workspace_members wm ON wm.workspace_id = b.workspace_id
             AND wm.user_id = $2 AND wm.status = 'active'
         LEFT JOIN board_members bm ON bm.board_id = b.id AND bm.user_id = $2
         WHERE b.workspace_id = $1
         ORDER BY b.position, b.id`,
        [req.params.id, req.user.id]
    )

    res.json({
        workspace: workspaces[0],
        boards,
        can_edit_deadlines: membership.role === 'owner'
    })
})

// POST /api/workspaces  { name, description?, goal?, category?, start_date?, end_date? }
router.post('/', async (req, res) => {
    const body = req.body || {}
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!name) return res.status(400).json({ error: 'Workspace adı tələb olunur' })
    if (name.length > 100) return res.status(400).json({ error: 'Workspace adı maksimum 100 simvol ola bilər' })

    const icon = body.icon === undefined ? 'layer-group' : body.icon
    if (typeof icon !== 'string' || !WORKSPACE_ICONS.includes(icon)) {
        return res.status(400).json({ error: 'Workspace ikonu seçimlərdən biri olmalıdır' })
    }

    let iconImage = null
    if (body.icon_image !== undefined && body.icon_image !== null && body.icon_image !== '') {
        if (
            typeof body.icon_image !== 'string' ||
            body.icon_image.length > MAX_WORKSPACE_ICON_IMAGE_LENGTH ||
            !WORKSPACE_ICON_IMAGE_PATTERN.test(body.icon_image)
        ) {
            return res.status(400).json({ error: 'Workspace şəkli yanlışdır və ya çox böyükdür' })
        }
        iconImage = body.icon_image
    }

    const description = optionalText(body.description, 'Təsvir', 2000)
    const goal = optionalText(body.goal, 'Məqsəd', 2000)
    const category = optionalText(body.category, 'Kateqoriya', 60)
    const startDate = optionalDate(body.start_date, 'Başlama tarixi')
    const endDate = optionalDate(body.end_date, 'Bitmə tarixi')
    const invalidField = [description, goal, category, startDate, endDate].find(field => field.error)
    if (invalidField) return res.status(400).json({ error: invalidField.error })
    if (startDate.value && endDate.value && endDate.value < startDate.value) {
        return res.status(400).json({ error: 'Bitmə tarixi başlama tarixindən əvvəl ola bilməz' })
    }

    const workspace = await transaction(async (client) => {
        const ws = await client.query(
            `INSERT INTO workspaces (name, owner_id, description, goal, category, start_date, end_date, icon, icon_image)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             RETURNING id, name, owner_id, description, goal, category, start_date, end_date, icon, icon_image`,
            [name, req.user.id, description.value, goal.value, category.value, startDate.value, endDate.value, icon, iconImage]
        )
        await client.query(
            "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
            [ws.rows[0].id, req.user.id]
        )
        return ws.rows[0]
    })

    res.status(201).json({
        workspace: {
            ...workspace,
            role: 'owner',
            permissions: effectivePermissions('owner'),
            member_count: 1,
            boards: []
        }
    })
})

// PATCH /api/workspaces/:id  { name?, description?, goal?, category?, start_date?, end_date? }
router.patch('/:id', async (req, res) => {
    const membership = await getMembership(req.params.id, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })
    if (membership.role !== 'owner') return forbid(res)

    const body = req.body || {}
    const has = (key) => Object.prototype.hasOwnProperty.call(body, key)
    const editableFields = ['name', 'description', 'goal', 'category', 'start_date', 'end_date']
    if (!editableFields.some(has)) return res.status(400).json({ error: 'Dəyişiklik göndərilməyib' })

    const rows = await query(
        `SELECT id, name, description, goal, category, icon, icon_image,
                to_char(start_date, 'YYYY-MM-DD') AS start_date,
                to_char(end_date, 'YYYY-MM-DD') AS end_date
         FROM workspaces WHERE id = $1`,
        [req.params.id]
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Workspace tapılmadı' })
    const current = rows[0]

    const name = has('name') ? optionalText(body.name, 'Workspace adı', 100) : { value: current.name }
    const description = has('description') ? optionalText(body.description, 'Təsvir', 2000) : { value: current.description }
    const goal = has('goal') ? optionalText(body.goal, 'Məqsəd', 2000) : { value: current.goal }
    const category = has('category') ? optionalText(body.category, 'Kateqoriya', 60) : { value: current.category }
    const startDate = has('start_date') ? optionalDate(body.start_date, 'Başlama tarixi') : { value: current.start_date }
    const endDate = has('end_date') ? optionalDate(body.end_date, 'Bitmə tarixi') : { value: current.end_date }

    const invalidField = [name, description, goal, category, startDate, endDate].find(field => field.error)
    if (invalidField) return res.status(400).json({ error: invalidField.error })
    if (!name.value) return res.status(400).json({ error: 'Workspace adı tələb olunur' })
    if (startDate.value && endDate.value && endDate.value < startDate.value) {
        return res.status(400).json({ error: 'Bitmə tarixi başlama tarixindən əvvəl ola bilməz' })
    }

    const updated = await query(
        `UPDATE workspaces
         SET name = $2, description = $3, goal = $4, category = $5, start_date = $6, end_date = $7
         WHERE id = $1
         RETURNING id, name, description, goal, category, icon, icon_image,
                   to_char(start_date, 'YYYY-MM-DD') AS start_date,
                   to_char(end_date, 'YYYY-MM-DD') AS end_date`,
        [req.params.id, name.value, description.value, goal.value, category.value, startDate.value, endDate.value]
    )
    res.json({ workspace: updated[0] })
})

// DELETE /api/workspaces/:id  (yalnız owner)
router.delete('/:id', async (req, res) => {
    const membership = await getMembership(req.params.id, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })
    if (membership.role !== 'owner') {
        return res.status(403).json({ error: 'Yalnız sahibi workspace-i silə bilər' })
    }
    await query('DELETE FROM workspaces WHERE id = $1', [req.params.id])
    res.json({ ok: true })
})

// ---------------------------------------------------------------- Üzvlər

// GET /api/workspaces/:id/members
router.get('/:id/members', async (req, res) => {
    const membership = await getMembership(req.params.id, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const members = await query(
        `SELECT u.id, ${FULL_NAME('u')} AS name, u.email, m.role
         FROM workspace_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = $1 AND m.status = 'active'
         ORDER BY (m.role = 'owner') DESC, u.name`,
        [req.params.id]
    )
    res.json({ members })
})

// GET /api/workspaces/:id/team  -> Team Management: üzvlər statuslarla
// Aktiv üzvləri hər kəs görür; digər statuslar yalnız komanda icazəsi olanlara göstərilir.
router.get('/:id/team', async (req, res) => {
    const me = await getMembership(req.params.id, req.user.id)
    if (!me) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const canManage = me.perms.invite_members || me.perms.remove_members || me.perms.edit_member_titles || me.perms.manage_permissions
    const rows = await query(
        `SELECT u.id AS user_id, ${FULL_NAME('u')} AS name, u.email, u.avatar_url, m.role, m.status, m.job_title, m.job_titles, m.permissions AS stored,
                m.invited_at, m.responded_at, ${FULL_NAME('inv')} AS invited_by_name
         FROM workspace_members m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN users inv ON inv.id = m.invited_by
         WHERE m.workspace_id = $1 ${canManage ? '' : "AND m.status = 'active'"}
         ORDER BY CASE m.status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END,
                  CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'member' THEN 2 ELSE 3 END,
                  u.name`,
        [req.params.id]
    )

    const members = rows.map(({ stored, ...row }) => ({
        ...row,
        // fərdi icazələr yalnız onları idarə edə bilənə göstərilir
        permissions: me.perms.manage_permissions ? effectivePermissions(row.role, stored) : undefined
    }))

    const titles = await query(
        `SELECT DISTINCT title AS job_title
         FROM workspace_members
         CROSS JOIN LATERAL unnest(job_titles) AS titles(title)
         WHERE workspace_id = $1 AND title <> ''
         ORDER BY title`,
        [req.params.id]
    )

    res.json({
        members,
        job_titles: titles.map(t => t.job_title),
        me: { user_id: req.user.id, role: me.role, job_title: me.job_title, job_titles: me.job_titles, permissions: me.perms }
    })
})

// POST /api/workspaces/:id/members  { email, role?, job_titles? }
// İstifadəçini e-poçtu (hesab adı) ilə dəvət edir: üzvlük 'pending' olur və istifadəçiyə bildiriş gedir.
// İstifadəçi qəbul edənə qədər workspace-in heç bir məlumatına giriş əldə etmir.
router.post('/:id/members', async (req, res) => {
    const workspaceId = Number(req.params.id)
    const me = await getMembership(workspaceId, req.user.id)
    if (!me) return res.status(404).json({ error: 'Workspace tapılmadı' })
    if (!me.perms.invite_members) return forbid(res)

    const email = (req.body.email || '').trim().toLowerCase()
    const role = req.body.role || 'member'
    const jobTitleInput = req.body.job_titles === undefined ? req.body.job_title : req.body.job_titles
    const parsedTitles = parseJobTitles(jobTitleInput)
    if (parsedTitles.error) return res.status(400).json({ error: parsedTitles.error })
    const jobTitles = parsedTitles.titles
    const jobTitle = jobTitles[0] || ''

    if (!email) return res.status(400).json({ error: 'E-poçt tələb olunur' })
    if (jobTitles.length && !me.perms.edit_member_titles) return forbid(res)
    if (!ASSIGNABLE_ROLES.includes(role)) return res.status(400).json({ error: 'Rol yanlışdır' })
    if (role === 'admin' && me.role !== 'owner') return res.status(403).json({ error: 'Admin rolunu yalnız workspace sahibi verə bilər' })
    if (jobTitle.length > 80) return res.status(400).json({ error: 'Vəzifə adı çox uzundur (maks. 80 simvol)' })

    const users = await query(`SELECT id, ${FULL_NAME('users')} AS name, email FROM users WHERE email = $1`, [email])
    if (users.length === 0) {
        return res.status(404).json({ error: 'Bu e-poçtla istifadəçi hələ qeydiyyatdan keçməyib. Ondan əvvəlcə GlassKanban-da qeydiyyatdan keçməsini xahiş et.' })
    }
    const user = users[0]
    if (user.id === req.user.id) return res.status(409).json({ error: 'Özünü dəvət edə bilməzsən' })

    // Təkrar üzv əlavə olunmasının qarşısı: aktiv üzvə və ya artıq dəvət olunmuşa yenidən göndərmək olmaz
    const existing = await getAnyMembership(workspaceId, user.id)
    if (existing && existing.status === 'active') return res.status(409).json({ error: 'Bu istifadəçi artıq aktiv üzvdür' })
    if (existing && existing.status === 'pending') return res.status(409).json({ error: 'Bu istifadəçiyə dəvət artıq göndərilib' })

    try {
      await transaction(async (client) => {
        if (existing) {
            // əvvəl imtina edib və ya çıxarılıb: yenidən 'pending' olur, köhnə fərdi icazələr sıfırlanır
            await client.query(
                `UPDATE workspace_members
                 SET status = 'pending', role = $3, job_title = $4, job_titles = $5::text[], permissions = '{}'::jsonb,
                     invited_by = $6, invited_at = NOW(), responded_at = NULL, updated_at = NOW()
                 WHERE workspace_id = $1 AND user_id = $2`,
                [workspaceId, user.id, role, jobTitle, jobTitles, req.user.id]
            )
        } else {
            await client.query(
                `INSERT INTO workspace_members (workspace_id, user_id, role, status, job_title, job_titles, invited_by, invited_at)
                 VALUES ($1, $2, $3, 'pending', $4, $5::text[], $6, NOW())`,
                [workspaceId, user.id, role, jobTitle, jobTitles, req.user.id]
            )
        }
        await notify(user.id, workspaceId, req.user.id, 'invitation', client)
      })
    } catch (err) {
        // iki sorğu eyni anda gələrsə, bazanın əsas açarı təkrarı bloklayır: bu halda 500 yox, 409
        if (err.code === '23505') return res.status(409).json({ error: 'Bu istifadəçiyə dəvət artıq göndərilib' })
        throw err
    }

    res.status(201).json({
        member: { user_id: user.id, name: user.name, email: user.email, role, status: 'pending', job_title: jobTitle, job_titles: jobTitles }
    })
})

// PATCH /api/workspaces/:id/members/:userId  { job_titles?, role?, permissions? }
//   vəzifə            -> 'edit_member_titles' icazəsi
//   rol və icazələr   -> 'manage_permissions' icazəsi (owner-in rolu dəyişmir, öz rolunu və icazələrini dəyişmək olmaz,
//                         admin rolunu və admin-in icazələrini yalnız owner dəyişir, özündə olmayan icazəni başqasına vermək olmaz)
router.patch('/:id/members/:userId', async (req, res) => {
    const workspaceId = Number(req.params.id)
    const targetId = Number(req.params.userId)
    const me = await getMembership(workspaceId, req.user.id)
    if (!me) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const target = await getAnyMembership(workspaceId, targetId)
    if (!target) return res.status(404).json({ error: 'Üzv tapılmadı' })

    const has = (key) => Object.prototype.hasOwnProperty.call(req.body, key)
    const wantsTitle = has('job_titles') || has('job_title')
    const wantsAccess = has('role') || has('permissions')
    if (!wantsTitle && !wantsAccess) return res.status(400).json({ error: 'Dəyişiklik göndərilməyib' })

    let jobTitles = target.job_titles || (target.job_title ? [target.job_title] : [])
    if (wantsTitle) {
        if (!me.perms.edit_member_titles) return forbid(res)
        const parsedTitles = parseJobTitles(has('job_titles') ? req.body.job_titles : req.body.job_title)
        if (parsedTitles.error) return res.status(400).json({ error: parsedTitles.error })
        jobTitles = parsedTitles.titles
    }

    let role = target.role
    let stored = target.permissions
    if (wantsAccess) {
        if (!me.perms.manage_permissions) return forbid(res)
        if (targetId === req.user.id) {
            if (me.role !== 'owner' || target.role !== 'owner') {
                return res.status(403).json({ error: 'Öz rolunu yalnız iş sahəsinin sahibi dəyişə bilər' })
            }
            if (has('permissions')) {
                return res.status(403).json({ error: 'Öz fərdi icazələrini dəyişə bilməzsən' })
            }
            if (!has('role') || req.body.role === 'owner') {
                role = 'owner'
            } else {
                if (!ASSIGNABLE_ROLES.includes(req.body.role)) return res.status(400).json({ error: 'Rol yanlışdır' })
                const successorId = Number(req.body.owner_successor_id)
                if (!Number.isSafeInteger(successorId) || successorId <= 0) {
                    return res.status(400).json({ error: 'Yeni sahib seçilməlidir' })
                }
                if (successorId === req.user.id) {
                    return res.status(400).json({ error: 'Özünü yeni sahib kimi seçə bilməzsən' })
                }
                const successor = await getAnyMembership(workspaceId, successorId)
                if (!successor || successor.status !== 'active') {
                    return res.status(400).json({ error: 'Yeni sahib iş sahəsinin aktiv üzvü olmalıdır' })
                }

                await transaction(async client => {
                    await client.query(
                        'UPDATE workspaces SET owner_id = $2 WHERE id = $1',
                        [workspaceId, successorId]
                    )
                    await client.query(
                        `UPDATE workspace_members
                         SET role = CASE WHEN user_id = $2 THEN 'owner' ELSE $4 END,
                             permissions = '{}'::jsonb,
                             updated_at = NOW()
                         WHERE workspace_id = $1 AND user_id IN ($2, $3)`,
                        [workspaceId, successorId, req.user.id, req.body.role]
                    )
                })

                return res.json({
                    member: {
                        user_id: targetId,
                        role: req.body.role,
                        job_title: jobTitles[0] || '',
                        job_titles: jobTitles,
                        status: target.status,
                        permissions: effectivePermissions(req.body.role, {})
                    }
                })
            }
        }
        if (targetId !== req.user.id && target.role === 'owner' && req.body.role !== 'owner') {
            return res.status(400).json({ error: 'Workspace sahibinin rolu və icazələri bu menyudan dəyişdirilə bilməz. Sahibliyi başqa üzvə ötürün.' })
        }
        if (target.role === 'admin' && me.role !== 'owner') return res.status(403).json({ error: 'Admin-in icazələrini yalnız sahibi dəyişə bilər' })

        if (has('role')) {
            if (!ASSIGNABLE_ROLES.includes(req.body.role) && req.body.role !== 'owner') return res.status(400).json({ error: 'Rol yanlışdır' })
            if (req.body.role === 'owner' && me.role !== 'owner') return res.status(403).json({ error: 'Yalnız sahibi başqa üzvə təyin edə bilər' })
            if (req.body.role === 'admin' && me.role !== 'owner') return res.status(403).json({ error: 'Admin rolunu yalnız workspace sahibi verə bilər' })
            if (req.body.role === 'owner') {
                if (targetId === req.user.id) {
                    role = 'owner'
                } else {
                    if (target.status !== 'active') return res.status(400).json({ error: 'Sahibliyi yalnız aktiv üzvə ötürmək olar' })

                    await transaction(async client => {
                        await client.query(
                            'UPDATE workspaces SET owner_id = $2 WHERE id = $1',
                            [workspaceId, targetId]
                        )
                        await client.query(
                            `UPDATE workspace_members
                             SET role = CASE WHEN user_id = $2 THEN 'owner' ELSE 'admin' END,
                                 permissions = '{}'::jsonb,
                                 updated_at = NOW()
                             WHERE workspace_id = $1 AND user_id IN ($2, $3)`,
                            [workspaceId, targetId, req.user.id]
                        )
                    })

                    role = 'owner'
                    stored = {}
                    return res.json({
                        member: {
                            user_id: targetId,
                            role,
                            job_title: jobTitles[0] || '',
                            job_titles: jobTitles,
                            status: target.status,
                            permissions: effectivePermissions(role, stored)
                        }
                    })
                }
            }
            if (req.body.role !== target.role) stored = {} // rol dəyişəndə fərdi icazələr rolun standartına qayıdır
            role = req.body.role
        }
        if (has('permissions')) {
            stored = sanitizePermissions(req.body.permissions)
            for (const key of Object.keys(stored)) {
                if (stored[key] === true && !me.perms[key]) {
                    return res.status(403).json({ error: 'Özündə olmayan icazəni başqasına verə bilməzsən' })
                }
            }
        }
    }

    await query(
        `UPDATE workspace_members SET role = $3, job_title = $4, job_titles = $5::text[], permissions = $6::jsonb, updated_at = NOW()
         WHERE workspace_id = $1 AND user_id = $2`,
        [workspaceId, targetId, role, jobTitles[0] || '', jobTitles, JSON.stringify(stored)]
    )
    res.json({
        member: { user_id: targetId, role, job_title: jobTitles[0] || '', job_titles: jobTitles, status: target.status, permissions: effectivePermissions(role, stored) }
    })
})

// POST /api/workspaces/:id/transfer-ownership { user_id }
router.post('/:id/transfer-ownership', async (req, res) => {
    const workspaceId = Number(req.params.id)
    const targetId = Number(req.body && req.body.user_id)
    if (!Number.isSafeInteger(workspaceId) || workspaceId <= 0 || !Number.isSafeInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'Workspace və iştirakçı düzgün deyil' })
    }

    const result = await transaction(async client => {
        const ownerRows = await client.query(
            `SELECT w.owner_id, m.role
             FROM workspaces w
             JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = $2 AND m.status = 'active'
             WHERE w.id = $1
             FOR UPDATE OF w, m`,
            [workspaceId, req.user.id]
        )
        if (ownerRows.rows.length === 0) return { status: 404, error: 'Workspace tapılmadı' }
        if (Number(ownerRows.rows[0].owner_id) !== Number(req.user.id) || ownerRows.rows[0].role !== 'owner') {
            return { status: 403, error: 'Sahibliyi yalnız workspace sahibi ötürə bilər' }
        }
        if (targetId === Number(req.user.id)) {
            return { status: 400, error: 'Özünə sahibliyi ötürə bilməzsən' }
        }

        const targets = await client.query(
            `SELECT role
             FROM workspace_members
             WHERE workspace_id = $1 AND user_id = $2 AND status = 'active'
             FOR UPDATE`,
            [workspaceId, targetId]
        )
        if (targets.rows.length === 0) return { status: 404, error: 'Yeni sahib workspace-in aktiv iştirakçısı olmalıdır' }
        if (targets.rows[0].role === 'owner') return { status: 409, error: 'Bu iştirakçı artıq sahibdir' }

        await client.query(
            'UPDATE workspaces SET owner_id = $2 WHERE id = $1',
            [workspaceId, targetId]
        )
        await client.query(
            `UPDATE workspace_members
             SET role = CASE WHEN user_id = $2 THEN 'owner' ELSE 'admin' END,
                 permissions = '{}'::jsonb,
                 updated_at = NOW()
             WHERE workspace_id = $1 AND user_id IN ($2, $3)`,
            [workspaceId, targetId, req.user.id]
        )
        return { status: 200 }
    })

    if (result.error) return res.status(result.status).json({ error: result.error })
    res.json({ ok: true })
})

// DELETE /api/workspaces/:id/members/:userId
//   * özünə qarşı: workspace-dən ayrılmaq (owner ayrıla bilməz), yalnız həmin workspace-dəki sətir silinir
//   * başqasına qarşı ('remove_members' lazımdır), vəziyyətə görə:
//       active   -> üzvlük SİLİNMİR, statusu 'removed' olur (deaktiv): giriş kəsilir, tapşırıq təyinatları yalnız bu workspace-də təmizlənir
//       pending  -> göndərilmiş dəvət ləğv olunur (sətir və dəvət bildirişi silinir)
//       rejected/removed -> siyahıdan təmizlənir
//   İstifadəçinin şəxsi hesabı və digər workspace-lərdəki üzvlükləri HEÇ VAXT təsirlənmir.
router.delete('/:id/members/:userId', async (req, res) => {
    const workspaceId = Number(req.params.id)
    const targetId = Number(req.params.userId)

    const membership = await getMembership(workspaceId, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const isSelf = targetId === req.user.id
    if (!isSelf && !membership.perms.remove_members) return forbid(res)

    const target = await getAnyMembership(workspaceId, targetId)
    if (!target) return res.status(404).json({ error: 'Üzv tapılmadı' })
    if (target.role === 'owner') {
        return res.status(400).json({ error: 'Workspace sahibi çıxarıla bilməz' })
    }
    if (!isSelf && target.role === 'admin' && membership.role !== 'owner') {
        return res.status(403).json({ error: 'Admin-i yalnız workspace sahibi çıxara bilər' })
    }

    await transaction(async (client) => {
        if (isSelf || target.status !== 'active') {
            await client.query('DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [workspaceId, targetId])
            if (target.status === 'pending') {
                await client.query(
                    "DELETE FROM notifications WHERE user_id = $1 AND workspace_id = $2 AND type = 'invitation'",
                    [targetId, workspaceId]
                )
            }
        } else {
            await client.query(
                "UPDATE workspace_members SET status = 'removed', responded_at = NOW(), updated_at = NOW() WHERE workspace_id = $1 AND user_id = $2",
                [workspaceId, targetId]
            )
        }
        if (target.status === 'active') {
            // Bu istifadəçiyə təyin olunmuş tapşırıqlar "təyin olunmayıb" olur (yalnız bu workspace-də)
            await client.query(
                `UPDATE tasks SET assignee_id = NULL
                 WHERE assignee_id = $2
                   AND column_id IN (
                       SELECT c.id FROM columns c JOIN boards b ON b.id = c.board_id
                       WHERE b.workspace_id = $1)`,
                [workspaceId, targetId]
            )
        }
        await client.query(
            `DELETE FROM board_members
             WHERE user_id = $2
               AND board_id IN (SELECT id FROM boards WHERE workspace_id = $1)`,
            [workspaceId, targetId]
        )
    })
    res.json({ ok: true })
})

// GET /api/workspaces/:id/members/:userId/profile
// Üzvün ümumi profili + YALNIZ bu workspace-dəki rolu, vəzifəsi və statusu.
// Başqa workspace-lər haqqında, telefon kimi şəxsi məlumatlar barədə heç nə qaytarılmır.
// Pending/rejected/removed üzvlərin profilinə komanda icazəsi olanlar baxa bilər.
router.get('/:id/members/:userId/profile', async (req, res) => {
    const workspaceId = Number(req.params.id)
    const targetId = Number(req.params.userId)
    const me = await getMembership(workspaceId, req.user.id)
    if (!me) return res.status(404).json({ error: 'Workspace tapılmadı' })

    const target = await getAnyMembership(workspaceId, targetId)
    const canViewInactive = me.perms.invite_members || me.perms.remove_members || me.perms.edit_member_titles || me.perms.manage_permissions
    if (!target || (target.status !== 'active' && !canViewInactive)) {
        return res.status(404).json({ error: 'Üzv tapılmadı' })
    }

    const users = await query(
        `SELECT id, name AS first_name, COALESCE(surname, '') AS surname, ${FULL_NAME('users')} AS name,
                email, COALESCE(bio, '') AS bio, avatar_url
         FROM users WHERE id = $1`,
        [targetId]
    )
    res.json({
        profile: users[0],
        membership: {
            role: target.role,
            status: target.status,
            job_title: target.job_title,
            job_titles: target.job_titles,
            // fərdi icazələr yalnız onları idarə edə bilənə göstərilir
            permissions: me.perms.manage_permissions ? effectivePermissions(target.role, target.permissions) : undefined
        }
    })
})

// ---------------------------------------------------------------- Board yaratmaq

// POST /api/workspaces/:id/boards  { title, start_date, due_date, duration_workdays, depends_on_board_ids }
router.post('/:id/boards', async (req, res) => {
    const membership = await getMembership(req.params.id, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })
    if (membership.role !== 'owner') return forbid(res)

    const body = req.body || {}
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) return res.status(400).json({ error: 'Board adı tələb olunur' })
    if (title.length > 100) return res.status(400).json({ error: 'Board adı maksimum 100 simvol ola bilər' })
    const startDate = optionalDate(body.start_date, 'Lövhənin başlama tarixi')
    const dueDate = optionalDate(body.due_date, 'Lövhənin son tarixi')
    if (startDate.error || dueDate.error) {
        return res.status(400).json({ error: startDate.error || dueDate.error })
    }
    if (!startDate.value || !dueDate.value || dueDate.value <= startDate.value) {
        return res.status(400).json({ error: 'Lövhənin son tarixi başlama tarixindən sonra olmalıdır' })
    }

    const durationWorkdays = body.duration_workdays
    if (!Number.isSafeInteger(durationWorkdays) || durationWorkdays < 1 || durationWorkdays > 10000) {
        return res.status(400).json({ error: 'Lövhənin iş günü müddəti düzgün deyil' })
    }
    const dependsOnBoardIds = body.depends_on_board_ids
    if (!Array.isArray(dependsOnBoardIds) || dependsOnBoardIds.some(
        boardId => !Number.isSafeInteger(boardId) || boardId < 1
    )) {
        return res.status(400).json({ error: 'Əvvəlki lövhələrin siyahısı düzgün deyil' })
    }
    if (new Set(dependsOnBoardIds).size !== dependsOnBoardIds.length) {
        return res.status(400).json({ error: 'Əvvəlki lövhələr siyahısında təkrar element var' })
    }

    const result = await transaction(async (client) => {
        await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [req.params.id])
        const existingBoards = await client.query(
            `SELECT id, to_char(due_date, 'YYYY-MM-DD') AS due_date
             FROM boards WHERE workspace_id = $1 ORDER BY position, id`,
            [req.params.id]
        )
        const existingById = new Map(existingBoards.rows.map(board => [board.id, board]))
        const effectivePredecessors = dependsOnBoardIds.length
            ? dependsOnBoardIds
            : (existingBoards.rows.length ? [existingBoards.rows[existingBoards.rows.length - 1].id] : [])
        for (const boardId of effectivePredecessors) {
            const predecessor = existingById.get(boardId)
            if (!predecessor) {
                return { status: 400, error: 'Əvvəlki lövhələr bu iş sahəsinə aid olmalıdır' }
            }
            if (!predecessor.due_date || predecessor.due_date > startDate.value) {
                return { status: 400, error: 'Lövhə əvvəlki lövhələr bitdikdən sonra başlamalıdır' }
            }
        }

        const nextPosition = await client.query(
            'SELECT COALESCE(MAX(position), -1) + 1 AS position FROM boards WHERE workspace_id = $1',
            [req.params.id]
        )
        const created = await client.query(
            `INSERT INTO boards (workspace_id, title, start_date, due_date, duration_workdays, position)
             VALUES ($1, $2, $3::date, $4::date, $5, $6)
             RETURNING id, workspace_id, title, position, duration_workdays,
                       to_char(start_date, 'YYYY-MM-DD') AS start_date,
                       to_char(due_date, 'YYYY-MM-DD') AS due_date,
                       to_char(created_at::date, 'YYYY-MM-DD') AS created_date`,
            [req.params.id, title, startDate.value, dueDate.value, durationWorkdays, nextPosition.rows[0].position]
        )
        const boardId = created.rows[0].id
        for (const predecessorId of dependsOnBoardIds) {
            await client.query(
                'INSERT INTO board_dependencies (board_id, depends_on_board_id) VALUES ($1, $2)',
                [boardId, predecessorId]
            )
        }

        // Əvvəlki GlassKanban-dakı kimi 3 standart sütun
        const defaultColumns = ['Gözləmədə', 'İcra olunur', 'Tamamlandı']
        for (let i = 0; i < defaultColumns.length; i++) {
            await client.query(
                'INSERT INTO columns (board_id, title, position) VALUES ($1, $2, $3)',
                [boardId, defaultColumns[i], i]
            )
        }
        return { board: created.rows[0] }
    })

    if (result.error) return res.status(result.status).json({ error: result.error })
    res.status(201).json(result)
})

// PATCH /api/workspaces/:id/boards/schedule
// { boards: [{ id, title, start_date, due_date, duration_workdays, depends_on_board_ids }] }
router.patch('/:id/boards/schedule', async (req, res) => {
    const membership = await getMembership(req.params.id, req.user.id)
    if (!membership) return res.status(404).json({ error: 'Workspace tapılmadı' })
    if (membership.role !== 'owner') return forbid(res)

    const inputBoards = req.body && req.body.boards
    if (!Array.isArray(inputBoards)) {
        return res.status(400).json({ error: 'Lövhələrin planı düzgün göndərilməyib' })
    }

    const boards = []
    for (const input of inputBoards) {
        if (!input || !Number.isSafeInteger(input.id) || input.id < 1) {
            return res.status(400).json({ error: 'Lövhə identifikatoru düzgün deyil' })
        }
        const title = typeof input.title === 'string' ? input.title.trim() : ''
        if (!title || title.length > 100) {
            return res.status(400).json({ error: 'Lövhə adı boş ola bilməz və maksimum 100 simvol olmalıdır' })
        }
        const startDate = optionalDate(input.start_date, 'Lövhənin başlama tarixi')
        const dueDate = optionalDate(input.due_date, 'Lövhənin son tarixi')
        if (startDate.error || dueDate.error || !startDate.value || !dueDate.value) {
            return res.status(400).json({
                error: startDate.error || dueDate.error || 'Lövhənin başlama və son tarixi tələb olunur'
            })
        }
        if (dueDate.value <= startDate.value) {
            return res.status(400).json({ error: 'Lövhənin son tarixi başlama tarixindən sonra olmalıdır' })
        }
        if (!Number.isSafeInteger(input.duration_workdays) || input.duration_workdays < 1 || input.duration_workdays > 10000) {
            return res.status(400).json({ error: 'Lövhənin iş günü müddəti düzgün deyil' })
        }
        if (!Array.isArray(input.depends_on_board_ids) || input.depends_on_board_ids.some(
            boardId => !Number.isSafeInteger(boardId) || boardId < 1
        )) {
            return res.status(400).json({ error: 'Əvvəlki lövhələrin siyahısı düzgün deyil' })
        }
        if (new Set(input.depends_on_board_ids).size !== input.depends_on_board_ids.length) {
            return res.status(400).json({ error: 'Əvvəlki lövhələr siyahısında təkrar element var' })
        }
        boards.push({
            id: input.id,
            title,
            start_date: startDate.value,
            due_date: dueDate.value,
            duration_workdays: input.duration_workdays,
            depends_on_board_ids: input.depends_on_board_ids
        })
    }

    if (new Set(boards.map(board => board.id)).size !== boards.length) {
        return res.status(400).json({ error: 'Lövhə siyahısında təkrar element var' })
    }

    const result = await transaction(async (client) => {
        await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [req.params.id])
        const existing = await client.query(
            'SELECT id FROM boards WHERE workspace_id = $1 ORDER BY position, id FOR UPDATE',
            [req.params.id]
        )
        const requestedIds = new Set(boards.map(board => board.id))
        if (existing.rows.length !== boards.length || existing.rows.some(board => !requestedIds.has(board.id))) {
            return { status: 409, error: 'Lövhələrin siyahısı dəyişib. Səhifəni yeniləyin.' }
        }

        const boardsById = new Map(boards.map(board => [board.id, board]))
        const positionById = new Map(boards.map((board, index) => [board.id, index]))
        function getPredecessorIds(board) {
            if (board.depends_on_board_ids.length) return board.depends_on_board_ids
            const position = positionById.get(board.id)
            return position > 0 ? [boards[position - 1].id] : []
        }

        for (const board of boards) {
            for (const predecessorId of getPredecessorIds(board)) {
                const predecessor = boardsById.get(predecessorId)
                if (!predecessor || predecessorId === board.id) {
                    return { status: 400, error: 'Asılılıq yalnız eyni iş sahəsindəki başqa lövhəyə verilə bilər' }
                }
                if (predecessor.due_date > board.start_date) {
                    return { status: 400, error: 'Lövhə bütün əvvəlki lövhələr bitdikdən sonra başlamalıdır' }
                }
            }
        }

        const visitState = new Map()
        function visit(boardId) {
            const state = visitState.get(boardId)
            if (state === 1) return false
            if (state === 2) return true
            visitState.set(boardId, 1)
            const board = boardsById.get(boardId)
            for (const predecessorId of getPredecessorIds(board)) {
                if (!visit(predecessorId)) return false
            }
            visitState.set(boardId, 2)
            return true
        }
        if (boards.some(board => !visit(board.id))) {
            return { status: 400, error: 'Lövhələr arasında dövrü asılılıq yaratmaq olmaz' }
        }

        if (boards.length > 0) {
            const taskDeadlines = await client.query(
                `SELECT c.board_id, to_char(MAX(t.due_date), 'YYYY-MM-DD') AS latest_due_date
                 FROM tasks t
                 JOIN columns c ON c.id = t.column_id
                 WHERE c.board_id = ANY($1::int[]) AND t.deleted_at IS NULL AND t.due_date IS NOT NULL
                 GROUP BY c.board_id`,
                [boards.map(board => board.id)]
            )
            const conflict = taskDeadlines.rows.find(
                task => task.latest_due_date > boardsById.get(task.board_id).due_date
            )
            if (conflict) {
                return {
                    status: 400,
                    error: 'Lövhənin son tarixi onun tapşırıqlarının son tarixindən əvvəl ola bilməz'
                }
            }
        }

        const existingIds = existing.rows.map(board => board.id)
        if (existingIds.length > 0) {
            await client.query('DELETE FROM board_dependencies WHERE board_id = ANY($1::int[])', [existingIds])
        }
        for (let position = 0; position < boards.length; position++) {
            const board = boards[position]
            await client.query(
                `UPDATE boards
                 SET position = $3, title = $4, start_date = $5::date, due_date = $6::date,
                     duration_workdays = $7
                 WHERE id = $1 AND workspace_id = $2`,
                [
                    board.id, req.params.id, position, board.title,
                    board.start_date, board.due_date, board.duration_workdays
                ]
            )
            for (const predecessorId of board.depends_on_board_ids) {
                await client.query(
                    'INSERT INTO board_dependencies (board_id, depends_on_board_id) VALUES ($1, $2)',
                    [board.id, predecessorId]
                )
            }
        }
        return { ok: true }
    })

    if (result.error) return res.status(result.status).json({ error: result.error })
    res.json({ ok: true })
})

module.exports = router
