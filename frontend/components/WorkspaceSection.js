'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { boardAccent } from '@/lib/colors'
import { useUI } from '@/components/UIProvider'
import { ROLE_LABELS } from '@/lib/permissions'
import WorkspaceIcon from '@/components/WorkspaceIcon'

// Bir workspace: başlıq, üzvlər düyməsi və board kartları
export default function WorkspaceSection({ workspace, user, onChange, showWorkspaceHeader = true }) {
    const { toast, confirm } = useUI()
    const [collapsed, setCollapsed] = useState(false)
    const [adding, setAdding] = useState(false)
    const [title, setTitle] = useState('')
    const [boardDueDate, setBoardDueDate] = useState('')
    const [creatingBoard, setCreatingBoard] = useState(false)
    const creatingBoardRef = useRef(false)
    const [boardMenuId, setBoardMenuId] = useState(null)
    const [editingBoardId, setEditingBoardId] = useState(null)
    const [boardEditTitle, setBoardEditTitle] = useState('')
    const [boardEditDueDate, setBoardEditDueDate] = useState('')
    const [savingBoardEdit, setSavingBoardEdit] = useState(false)
    const [deletedBoardIds, setDeletedBoardIds] = useState([])

    const isOwner = workspace.role === 'owner'
    const canCreateBoard = isOwner

    async function createBoard(e) {
        e.preventDefault()
        const boardTitle = title.trim()
        if (!boardTitle || creatingBoardRef.current) return

        creatingBoardRef.current = true
        setCreatingBoard(true)
        try {
            await api(`/api/workspaces/${workspace.id}/boards`, {
                method: 'POST',
                body: { title: boardTitle, due_date: boardDueDate }
            })
            toast('Lövhə yaradıldı', 'success')
            setTitle('')
            setBoardDueDate('')
            setAdding(false)
            onChange()
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            creatingBoardRef.current = false
            setCreatingBoard(false)
        }
    }

    async function deleteWorkspace() {
        const ok = await confirm({
            title: 'İş sahəsini sil',
            message: `"${workspace.name}" iş sahəsi, içindəki bütün lövhələr və tapşırıqlar həmişəlik silinəcək. Bu əməliyyat geri qaytarıla bilməz.`,
            confirmText: 'Sil'
        })
        if (!ok) return
        try {
            await api(`/api/workspaces/${workspace.id}`, { method: 'DELETE' })
            toast('İş sahəsi silindi', 'success')
            onChange()
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    function startBoardEdit(board) {
        setBoardMenuId(null)
        setEditingBoardId(board.id)
        setBoardEditTitle(board.title)
        setBoardEditDueDate(board.due_date || '')
    }

    async function saveBoardEdit(e, board) {
        e.preventDefault()
        const nextTitle = boardEditTitle.trim()
        if (!nextTitle) {
            toast('Lövhə adı boş ola bilməz', 'error')
            return
        }
        const nextDueDate = boardEditDueDate || null
        if (nextTitle === board.title && nextDueDate === (board.due_date || null)) {
            setEditingBoardId(null)
            return
        }

        setSavingBoardEdit(true)
        try {
            await api(`/api/boards/${board.id}`, {
                method: 'PATCH',
                body: { title: nextTitle, due_date: nextDueDate }
            })
            await onChange()
            setEditingBoardId(null)
            toast('Lövhə məlumatları yeniləndi', 'success')
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            setSavingBoardEdit(false)
        }
    }

    async function deleteBoard(board) {
        setBoardMenuId(null)
        const ok = await confirm({
            title: 'Lövhəni sil',
            message: `"${board.title}" lövhəsi və içindəki bütün sütun, tapşırıq və şərhlər həmişəlik silinəcək.`,
            confirmText: 'Sil'
        })
        if (!ok) return

        try {
            await api(`/api/boards/${board.id}`, { method: 'DELETE' })
            setDeletedBoardIds(current => [...current, board.id])
            toast('Lövhə silindi', 'success')
            onChange()
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    return (
        <section className="workspace">
            {showWorkspaceHeader && (
                <div className="workspace-head">
                    <button className="workspace-title" onClick={() => setCollapsed(!collapsed)} type="button" title={collapsed ? 'Aç' : 'Bağla'}>
                        <WorkspaceIcon workspace={workspace} />
                        <h2>{workspace.name}</h2>
                        <span className="role-tag">{ROLE_LABELS[workspace.role] || 'Üzv'}</span>
                        <i className={collapsed ? 'fa-solid fa-chevron-down chevron' : 'fa-solid fa-chevron-up chevron'}></i>
                    </button>

                    <div className="workspace-actions">
                        <Link href={`/workspace/${workspace.id}`} className="btn">
                            <i className="fa-solid fa-arrow-up-right-from-square"></i> Aç
                        </Link>
                        <Link href={`/workspace/${workspace.id}/team`} className="btn-cancel">
                            <i className="fa-solid fa-user-group"></i> Komanda ({workspace.member_count})
                        </Link>
                        <Link href={`/workspace/${workspace.id}/about`} className="btn-cancel">
                            <i className="fa-solid fa-circle-info"></i> Layihə haqqında
                        </Link>
                        {isOwner && (
                            <button className="icon-btn" onClick={deleteWorkspace} title="İş sahəsini sil" aria-label="İş sahəsini sil" type="button">
                                <i className="fa-regular fa-trash-can"></i>
                            </button>
                        )}
                    </div>
                </div>
            )}

            {(!showWorkspaceHeader || !collapsed) && (
                <div className="board-grid">
                    {workspace.boards.filter(board => !deletedBoardIds.includes(board.id)).map(board => {
                        const accent = boardAccent(board.id)
                        const boardTitle = board.title
                        const canOpen = board.can_open !== false
                        const closedBoardMessage = 'Bu lövhəyə daxil olmaq üçün onun iştirakçısı olmalısınız.'
                        return (
                            <article
                                key={board.id}
                                className="board-tile"
                                role={canOpen ? undefined : 'button'}
                                tabIndex={canOpen ? undefined : 0}
                                title={canOpen ? undefined : closedBoardMessage}
                                aria-label={canOpen ? undefined : `${boardTitle}. ${closedBoardMessage}`}
                                onClick={canOpen ? undefined : () => toast(closedBoardMessage, 'error')}
                                onKeyDown={canOpen ? undefined : event => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault()
                                        toast(closedBoardMessage, 'error')
                                    }
                                }}
                                style={{
                                    '--board-accent': accent.color,
                                    '--board-accent-soft': accent.soft,
                                    '--board-accent-glow': accent.glow
                                }}
                            >
                                <div className="board-tile-strip"></div>
                                <div className="board-tile-head">
                                    <span className="board-tile-icon"><i className="fa-solid fa-table-columns"></i></span>
                                    {isOwner && editingBoardId !== board.id && (
                                        <div className="board-menu-wrap">
                                            <button
                                                className="board-menu-trigger"
                                                type="button"
                                                aria-label={`${boardTitle} üçün menyu`}
                                                aria-haspopup="menu"
                                                aria-expanded={boardMenuId === board.id}
                                                onClick={() => setBoardMenuId(boardMenuId === board.id ? null : board.id)}
                                            >
                                                <i className="fa-solid fa-ellipsis-vertical"></i>
                                            </button>
                                            {boardMenuId === board.id && (
                                                <div className="board-menu" role="menu">
                                                    <button className="board-menu-item" type="button" role="menuitem" onClick={() => startBoardEdit(board)}>
                                                        <i className="fa-solid fa-pen-to-square"></i> Düzəliş et
                                                    </button>
                                                    <button className="board-menu-item danger" type="button" role="menuitem" onClick={() => deleteBoard(board)}>
                                                        <i className="fa-regular fa-trash-can"></i> Sil
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {editingBoardId === board.id ? (
                                    <form className="board-edit-form" onSubmit={e => saveBoardEdit(e, board)}>
                                        <label className="board-edit-field">
                                            <span>Lövhə adı</span>
                                        <input
                                            className="input"
                                            autoFocus
                                            maxLength={100}
                                            required
                                            value={boardEditTitle}
                                            onChange={e => setBoardEditTitle(e.target.value)}
                                            onKeyDown={e => {
                                                if (e.key === 'Escape' && !savingBoardEdit) setEditingBoardId(null)
                                            }}
                                        />
                                        </label>
                                        <label className="board-edit-field">
                                            <span>Son tarix</span>
                                            <input
                                                className="input"
                                                type="date"
                                                value={boardEditDueDate}
                                                onChange={e => setBoardEditDueDate(e.target.value)}
                                                disabled={savingBoardEdit}
                                            />
                                        </label>
                                        <div className="board-edit-actions">
                                            <button className="btn btn-small" type="submit" disabled={savingBoardEdit}>
                                                {savingBoardEdit ? 'Saxlanılır...' : 'Saxla'}
                                            </button>
                                            <button className="btn-cancel btn-small" type="button" disabled={savingBoardEdit} onClick={() => setEditingBoardId(null)}>
                                                Ləğv et
                                            </button>
                                        </div>
                                    </form>
                                ) : canOpen ? (
                                    <Link className="board-tile-main" href={`/board/${board.id}`}>
                                        <span className="board-tile-title">{boardTitle}</span>
                                        <span className="board-tile-label">Tapşırıqlar lövhəsi</span>
                                    </Link>
                                ) : (
                                    <div className="board-tile-main">
                                        <span className="board-tile-title">{boardTitle}</span>
                                        <span className="board-tile-label">İştirakçı deyilsən</span>
                                    </div>
                                )}

                                {editingBoardId !== board.id && canOpen && <div className="board-tile-footer">
                                    {board.member_count > 0 && (
                                        <span className="board-member-count">
                                            <i className="fa-solid fa-users"></i> {board.member_count} üzv
                                        </span>
                                    )}
                                    <Link className="board-tile-open" href={`/board/${board.id}`}>
                                        Aç <i className="fa-solid fa-arrow-right"></i>
                                    </Link>
                                </div>}
                            </article>
                        )
                    })}

                    {canCreateBoard && (adding ? (
                        <form className="board-tile board-tile-new" onSubmit={createBoard}>
                            <input
                                className="input"
                                autoFocus
                                placeholder="Lövhə adı"
                                maxLength={100}
                                required
                                value={title}
                                onChange={e => setTitle(e.target.value)}
                                disabled={creatingBoard}
                            />
                            <label className="board-duration-field">
                                <span>Son tarix</span>
                                <input
                                    className="input"
                                    type="date"
                                    required
                                    value={boardDueDate}
                                    onChange={e => setBoardDueDate(e.target.value)}
                                    disabled={creatingBoard}
                                />
                            </label>
                            <div className="inline-actions">
                                <button className="btn" type="submit" disabled={creatingBoard}>{creatingBoard ? 'Yaradılır...' : 'Yarat'}</button>
                                <button className="btn-cancel" type="button" disabled={creatingBoard} onClick={() => { setAdding(false); setTitle(''); setBoardDueDate('') }}>Ləğv et</button>
                            </div>
                        </form>
                    ) : (
                        <button className="board-tile board-tile-add" onClick={() => setAdding(true)} type="button">
                            <span className="board-add-icon"><i className="fa-solid fa-plus"></i></span>
                            <span className="board-add-title">Yeni lövhə</span>
                            <span className="board-add-caption">Yeni lövhə yarat və layihəni genişləndir</span>
                        </button>
                    ))}
                </div>
            )}
        </section>
    )
}
