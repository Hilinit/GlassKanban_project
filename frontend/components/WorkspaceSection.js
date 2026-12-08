'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api'
import { boardAccent } from '@/lib/colors'
import {
    calculateEndDateFromWorkdays,
    getWorkingPeriodSummary,
    MAX_WORKDAY_DURATION
} from '@/lib/workdays'
import { calculateBoardSchedule, getBoardStartDate } from '@/lib/board-schedule'
import { formatDate, formatDateDot } from '@/lib/format'
import { useUI } from '@/components/UIProvider'
import { ROLE_LABELS } from '@/lib/permissions'
import WorkspaceIcon from '@/components/WorkspaceIcon'

function BoardDependencyPicker({ boards, selectedIds, onChange, disabled, excludeId }) {
    const pickerRef = useRef(null)
    const options = boards.filter(board => board.id !== excludeId)
    const selectedNames = options
        .filter(board => selectedIds.includes(board.id))
        .map(board => board.title)
    const selectedLabel = selectedNames.length
        ? selectedNames.join(', ')
        : 'Seçilməyib'

    useEffect(() => {
        function handleOutsideClick(event) {
            const picker = pickerRef.current
            if (picker && picker.open && !picker.contains(event.target)) picker.open = false
        }

        document.addEventListener('mousedown', handleOutsideClick)
        return () => document.removeEventListener('mousedown', handleOutsideClick)
    }, [])

    return (
        <div className="board-edit-field board-dependency-field">
            <span>Əvvəlcə bitməli lövhələr</span>
            <details ref={pickerRef} className="job-title-picker board-dependency-picker">
                <summary
                    className="input job-title-picker-trigger"
                    aria-label="Əvvəlcə bitməli lövhələr"
                    aria-disabled={disabled}
                    title={selectedLabel}
                    onClick={event => {
                        if (disabled) event.preventDefault()
                    }}
                >
                    <span>{selectedLabel}</span>
                    <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
                </summary>
                <div className="job-title-picker-menu board-dependency-menu" role="group" aria-label="Əvvəlcə bitməli lövhələr">
                    {options.length ? options.map(board => (
                        <label key={board.id} className="job-title-picker-option board-dependency-option">
                            <input
                                type="checkbox"
                                checked={selectedIds.includes(board.id)}
                                disabled={disabled}
                                onChange={event => {
                                    onChange(event.target.checked
                                        ? [...selectedIds, board.id]
                                        : selectedIds.filter(id => id !== board.id))
                                }}
                            />
                            <span>{board.title}</span>
                        </label>
                    )) : <span className="board-dependency-empty">Başqa lövhə yoxdur.</span>}
                </div>
            </details>
            {options.length > 0 && (
                <span className="hint">
                    Heç nə seçilməsə əvvəlki lövhədən sonra başlayır; ilk lövhə layihə başlanğıcından hesablanır. Eyni əvvəlkiləri seçən lövhələr paralel icra olunur.
                </span>
            )}
        </div>
    )
}

function getScheduledBoardStartDate(board, boards, fallbackDate, dependencyIds = board.depends_on_board_ids || []) {
    const position = boards.findIndex(item => item.id === board.id)
    const effectiveDependencies = dependencyIds.length
        ? dependencyIds
        : (position > 0 ? [boards[position - 1].id] : [])
    return getBoardStartDate(effectiveDependencies, boards, fallbackDate)
}

function getLocalDate() {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, '0')
    const day = String(today.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

function parseBoardEditDate(value) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim())
    if (!match) return ''

    const day = Number(match[1])
    const month = Number(match[2])
    const year = Number(match[3])
    const date = new Date(0)
    date.setUTCHours(0, 0, 0, 0)
    date.setUTCFullYear(year, month - 1, day)
    if (
        year < 1
        || date.getUTCFullYear() !== year
        || date.getUTCMonth() !== month - 1
        || date.getUTCDate() !== day
    ) return ''

    return date.toISOString().slice(0, 10)
}

// Bir workspace: başlıq, üzvlər düyməsi və board kartları
export default function WorkspaceSection({ workspace, user, onChange, showWorkspaceHeader = true }) {
    const { toast, confirm } = useUI()
    const [collapsed, setCollapsed] = useState(false)
    const [projectBoardsCollapsed, setProjectBoardsCollapsed] = useState(false)
    const [adding, setAdding] = useState(false)
    const [title, setTitle] = useState('')
    const [boardDueDays, setBoardDueDays] = useState('')
    const [boardDependencyIds, setBoardDependencyIds] = useState([])
    const [creatingBoard, setCreatingBoard] = useState(false)
    const creatingBoardRef = useRef(false)
    const [boardMenuId, setBoardMenuId] = useState(null)
    const [editingBoardId, setEditingBoardId] = useState(null)
    const [boardEditTitle, setBoardEditTitle] = useState('')
    const [boardEditDueDate, setBoardEditDueDate] = useState('')
    const [boardEditDateText, setBoardEditDateText] = useState('')
    const [boardEditDuration, setBoardEditDuration] = useState('')
    const [boardEditDependencyIds, setBoardEditDependencyIds] = useState([])
    const [savingBoardEdit, setSavingBoardEdit] = useState(false)
    const [deletedBoardIds, setDeletedBoardIds] = useState([])
    const [boardOrder, setBoardOrder] = useState(workspace.boards || [])
    const [savingSchedule, setSavingSchedule] = useState(false)
    const draggedBoardId = useRef(null)

    const isOwner = workspace.role === 'owner'
    const canCreateBoard = isOwner
    useEffect(() => {
        setBoardOrder(workspace.boards || [])
    }, [workspace.boards])

    const visibleBoards = boardOrder.filter(board => !deletedBoardIds.includes(board.id))
    const boardsCollapsed = showWorkspaceHeader ? collapsed : projectBoardsCollapsed
    const previousBoard = visibleBoards.length ? visibleBoards[visibleBoards.length - 1] : null
    const fallbackStartDate = workspace.start_date
        || visibleBoards[0]?.start_date
        || visibleBoards[0]?.created_date
        || getLocalDate()
    const effectiveBoardDependencyIds = boardDependencyIds.length
        ? boardDependencyIds
        : (previousBoard ? [previousBoard.id] : [])
    const boardStartDate = getBoardStartDate(effectiveBoardDependencyIds, visibleBoards, fallbackStartDate)
    const boardDueDatePreview = boardDueDays && boardStartDate
        ? calculateEndDateFromWorkdays(boardStartDate, boardDueDays)
        : ''
    const editingBoard = visibleBoards.find(board => board.id === editingBoardId)
    const boardEditStartDate = editingBoard
        ? getScheduledBoardStartDate(editingBoard, visibleBoards, fallbackStartDate, boardEditDependencyIds)
        : ''

    async function saveBoardSchedule(nextOrder, {
        dependencyOverrides = new Map(),
        dueDateOverrides = new Map(),
        successMessage = 'Lövhə planı yeniləndi',
        previousOrder = boardOrder
    } = {}) {
        if (savingSchedule) return false

        let scheduledBoards
        try {
            scheduledBoards = calculateBoardSchedule(nextOrder, {
                fallbackStartDate,
                dependencyOverrides,
                dueDateOverrides
            })
        } catch (err) {
            toast(err.message, 'error')
            return false
        }

        setSavingSchedule(true)
        setBoardOrder(scheduledBoards)
        try {
            await api(`/api/workspaces/${workspace.id}/boards/schedule`, {
                method: 'PATCH',
                body: {
                    boards: scheduledBoards.map(board => ({
                        id: board.id,
                        title: board.title,
                        start_date: board.start_date,
                        due_date: board.due_date,
                        duration_workdays: board.duration_workdays,
                        depends_on_board_ids: board.depends_on_board_ids
                    }))
                }
            })
            await onChange()
            toast(successMessage, 'success')
            return true
        } catch (err) {
            setBoardOrder(previousOrder)
            toast(err.message, 'error')
            return false
        } finally {
            setSavingSchedule(false)
        }
    }

    function dependenciesForReorderedChain(nextOrder) {
        const isSequentialChain = visibleBoards.every((board, index) => {
            const dependencies = board.depends_on_board_ids || []
            return index === 0
                ? dependencies.length === 0
                : dependencies.length === 1 && dependencies[0] === visibleBoards[index - 1].id
        })
        if (!isSequentialChain) return new Map()

        return new Map(nextOrder.map((board, index) => [
            board.id,
            index === 0 ? [] : [nextOrder[index - 1].id]
        ]))
    }

    function moveBoard(boardId, offset) {
        const currentIndex = visibleBoards.findIndex(board => board.id === boardId)
        const targetIndex = currentIndex + offset
        if (currentIndex < 0 || targetIndex < 0 || targetIndex >= visibleBoards.length) return

        const nextOrder = [...visibleBoards]
        const [board] = nextOrder.splice(currentIndex, 1)
        nextOrder.splice(targetIndex, 0, board)
        void saveBoardSchedule(nextOrder, {
            dependencyOverrides: dependenciesForReorderedChain(nextOrder),
            successMessage: 'Lövhələrin sırası və tarixləri yeniləndi'
        })
    }

    function handleBoardDragStart(event, board) {
        draggedBoardId.current = board.id
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', String(board.id))
    }

    function handleBoardDrop(event, targetBoard) {
        event.preventDefault()
        const draggedId = Number(event.dataTransfer.getData('text/plain')) || draggedBoardId.current
        const sourceIndex = visibleBoards.findIndex(board => board.id === draggedId)
        const targetIndex = visibleBoards.findIndex(board => board.id === targetBoard.id)
        if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return

        const bounds = event.currentTarget.getBoundingClientRect()
        const insertAfter = event.clientY >= bounds.top + bounds.height / 2
        const nextOrder = [...visibleBoards]
        const [board] = nextOrder.splice(sourceIndex, 1)
        const insertionIndex = targetIndex - (sourceIndex < targetIndex ? 1 : 0) + (insertAfter ? 1 : 0)
        nextOrder.splice(insertionIndex, 0, board)
        void saveBoardSchedule(nextOrder, {
            dependencyOverrides: dependenciesForReorderedChain(nextOrder),
            successMessage: 'Lövhələrin sırası və tarixləri yeniləndi'
        })
    }

    async function createBoard(e) {
        e.preventDefault()
        const boardTitle = title.trim()
        if (!boardTitle || creatingBoardRef.current) return

        if (!boardStartDate) {
            toast('Seçilmiş əvvəlki lövhələrin bitmə tarixlərini təyin et', 'error')
            return
        }

        const dueDate = calculateEndDateFromWorkdays(boardStartDate, boardDueDays)
        if (!dueDate) {
            toast('Lövhənin düzgün iş günü müddətini daxil et', 'error')
            return
        }

        creatingBoardRef.current = true
        setCreatingBoard(true)
        try {
            await api(`/api/workspaces/${workspace.id}/boards`, {
                method: 'POST',
                body: {
                    title: boardTitle,
                    start_date: boardStartDate,
                    due_date: dueDate,
                    duration_workdays: Number(boardDueDays),
                    depends_on_board_ids: boardDependencyIds
                }
            })
            toast('Lövhə yaradıldı', 'success')
            setTitle('')
            setBoardDueDays('')
            setBoardDependencyIds([])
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
        const dependencyIds = board.depends_on_board_ids || []
        const startDate = getScheduledBoardStartDate(board, visibleBoards, fallbackStartDate, dependencyIds)
        const period = getWorkingPeriodSummary(startDate, board.due_date)
        const storedDuration = Number(board.duration_workdays)
        const duration = Number.isInteger(storedDuration) && storedDuration > 0
            ? storedDuration
            : period?.workdays
        const recalculatedDueDate = calculateEndDateFromWorkdays(startDate, duration)

        setBoardMenuId(null)
        setEditingBoardId(board.id)
        setBoardEditTitle(board.title)
        setBoardEditDueDate(recalculatedDueDate || board.due_date || '')
        setBoardEditDateText(formatDate(recalculatedDueDate || board.due_date || ''))
        setBoardEditDuration(duration ? String(duration) : '')
        setBoardEditDependencyIds(dependencyIds)
    }

    function updateBoardEditDate(board, dateText) {
        setBoardEditDateText(dateText)
        const dueDate = parseBoardEditDate(dateText)
        setBoardEditDueDate(dueDate)
        const startDate = getScheduledBoardStartDate(board, visibleBoards, fallbackStartDate, boardEditDependencyIds)
        const period = getWorkingPeriodSummary(startDate, dueDate)
        setBoardEditDuration(period && period.workdays > 0 ? String(period.workdays) : '')
    }

    function updateBoardEditDuration(board, duration) {
        setBoardEditDuration(duration)
        const startDate = getScheduledBoardStartDate(board, visibleBoards, fallbackStartDate, boardEditDependencyIds)
        const dueDate = calculateEndDateFromWorkdays(startDate, duration)
        setBoardEditDueDate(dueDate)
        setBoardEditDateText(formatDate(dueDate))
    }

    function updateBoardEditDependencies(board, dependencyIds) {
        setBoardEditDependencyIds(dependencyIds)
        const startDate = getScheduledBoardStartDate(board, visibleBoards, fallbackStartDate, dependencyIds)
        const dueDate = calculateEndDateFromWorkdays(startDate, boardEditDuration)
        setBoardEditDueDate(dueDate)
        setBoardEditDateText(formatDate(dueDate))
    }

    async function saveBoardEdit(e, board) {
        e.preventDefault()
        const nextTitle = boardEditTitle.trim()
        if (!nextTitle) {
            toast('Lövhə adı boş ola bilməz', 'error')
            return
        }
        const nextDueDate = parseBoardEditDate(boardEditDateText)
        if (!nextDueDate) {
            toast('Son tarixi gün/ay/il formatında daxil et', 'error')
            return
        }
        const nextDuration = Number(boardEditDuration)
        if (!Number.isInteger(nextDuration) || nextDuration < 1 || nextDuration > MAX_WORKDAY_DURATION) {
            toast(`Lövhənin müddətini 1–${MAX_WORKDAY_DURATION} iş günü aralığında daxil et`, 'error')
            return
        }
        const dependenciesChanged = boardEditDependencyIds.length !== (board.depends_on_board_ids || []).length
            || boardEditDependencyIds.some(id => !(board.depends_on_board_ids || []).includes(id))
        if (
            nextTitle === board.title
            && nextDueDate === board.due_date
            && Number(board.duration_workdays) === nextDuration
            && !dependenciesChanged
        ) {
            setEditingBoardId(null)
            return
        }

        setSavingBoardEdit(true)
        try {
            const nextOrder = boardOrder.map(current => current.id === board.id
                ? {
                    ...current,
                    title: nextTitle,
                    duration_workdays: nextDuration,
                    depends_on_board_ids: boardEditDependencyIds
                }
                : current)
            const saved = await saveBoardSchedule(nextOrder, {
                dependencyOverrides: new Map([[board.id, boardEditDependencyIds]]),
                dueDateOverrides: nextDueDate !== board.due_date
                    ? new Map([[board.id, nextDueDate]])
                    : new Map(),
                successMessage: 'Lövhə məlumatları və bağlı tarixlər yeniləndi'
            })
            if (saved) setEditingBoardId(null)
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
            setBoardDependencyIds(current => current.filter(id => id !== board.id))
            setBoardEditDependencyIds(current => current.filter(id => id !== board.id))
            const remainingBoards = visibleBoards.filter(current => current.id !== board.id)
            const dependencyOverrides = new Map(remainingBoards.map(current => [
                current.id,
                (current.depends_on_board_ids || []).filter(id => id !== board.id)
            ]))
            const updated = await saveBoardSchedule(remainingBoards, {
                dependencyOverrides,
                successMessage: 'Lövhə silindi, qalan plan yeniləndi',
                previousOrder: remainingBoards
            })
            if (!updated) await onChange()
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    function startAddingBoard() {
        setBoardDependencyIds(previousBoard ? [previousBoard.id] : [])
        setAdding(true)
    }

    return (
        <section className={`workspace${boardsCollapsed ? ' workspace-collapsed' : ''}${!showWorkspaceHeader ? ' project-workspace' : ''}`}>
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

            {!showWorkspaceHeader && (
                <div className="workspace-head project-board-head">
                    <button
                        className="workspace-title"
                        type="button"
                        aria-expanded={!projectBoardsCollapsed}
                        aria-controls={`project-boards-${workspace.id}`}
                        onClick={() => setProjectBoardsCollapsed(value => !value)}
                    >
                        <h2>Lövhələr ({visibleBoards.length})</h2>
                        <i className={projectBoardsCollapsed ? 'fa-solid fa-chevron-down chevron' : 'fa-solid fa-chevron-up chevron'}></i>
                    </button>
                </div>
            )}

            {(!showWorkspaceHeader || !boardsCollapsed || canCreateBoard) && (
                <div id={!showWorkspaceHeader ? `project-boards-${workspace.id}` : undefined} className="board-grid">
                    {(!showWorkspaceHeader || !boardsCollapsed) && visibleBoards.map(board => {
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
                                onDragOver={isOwner && !savingSchedule && !creatingBoard ? event => event.preventDefault() : undefined}
                                onDrop={isOwner && !savingSchedule && !creatingBoard ? event => handleBoardDrop(event, board) : undefined}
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
                                                className="board-drag-handle"
                                                type="button"
                                                draggable={!savingSchedule && !creatingBoard}
                                                disabled={savingSchedule || creatingBoard}
                                                aria-label={`Dəyişmək üçün ${boardTitle} lövhəsini sürüklə`}
                                                aria-keyshortcuts="ArrowUp ArrowDown"
                                                title="Sıralamanı sürüklə və ya yuxarı/aşağı oxlarla dəyiş"
                                                onDragStart={event => handleBoardDragStart(event, board)}
                                                onDragEnd={() => { draggedBoardId.current = null }}
                                                onKeyDown={event => {
                                                    if (event.key === 'ArrowUp') {
                                                        event.preventDefault()
                                                        moveBoard(board.id, -1)
                                                    } else if (event.key === 'ArrowDown') {
                                                        event.preventDefault()
                                                        moveBoard(board.id, 1)
                                                    }
                                                }}
                                            >
                                                <i className="fa-solid fa-grip-vertical"></i>
                                            </button>
                                            <button
                                                className="board-menu-trigger"
                                                type="button"
                                                aria-label={`${boardTitle} üçün menyu`}
                                                aria-haspopup="menu"
                                                aria-expanded={boardMenuId === board.id}
                                                disabled={savingSchedule || creatingBoard}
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
                                            <span>Başlama tarixi</span>
                                            <strong>{formatDateDot(boardEditStartDate) || '—'}</strong>
                                        </label>
                                        <label className="board-edit-field">
                                            <span>Müddət (iş günü)</span>
                                            <input
                                                className="input"
                                                type="number"
                                                min="1"
                                                max={MAX_WORKDAY_DURATION}
                                                step="1"
                                                required
                                                value={boardEditDuration}
                                                onChange={e => updateBoardEditDuration(board, e.target.value)}
                                                disabled={savingBoardEdit}
                                            />
                                        </label>
                                        <label className="board-edit-field">
                                            <span>Son tarix (gün/ay/il)</span>
                                            <input
                                                className="input"
                                                type="text"
                                                required
                                                inputMode="numeric"
                                                maxLength={10}
                                                placeholder="gg/aa/iiii"
                                                value={boardEditDateText}
                                                onChange={e => updateBoardEditDate(board, e.target.value)}
                                                disabled={savingBoardEdit}
                                            />
                                        </label>
                                        <BoardDependencyPicker
                                            boards={visibleBoards}
                                            selectedIds={boardEditDependencyIds}
                                            onChange={ids => updateBoardEditDependencies(board, ids)}
                                            disabled={savingBoardEdit}
                                            excludeId={board.id}
                                        />
                                        <div className="board-edit-actions">
                                            <button
                                                className="btn btn-small"
                                                type="submit"
                                                disabled={savingBoardEdit}
                                                style={{
                                                    background: 'var(--board-accent-soft)',
                                                    color: 'var(--board-accent)',
                                                    border: '1px solid var(--board-accent)'
                                                }}
                                            >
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
                                disabled={creatingBoard || savingSchedule}
                            />
                            <label className="board-duration-field">
                                <span>Müddət (iş günü)</span>
                                <input
                                    className="input"
                                    type="number"
                                    min="1"
                                    max={MAX_WORKDAY_DURATION}
                                    step="1"
                                    required
                                    placeholder="Məs: 10"
                                    value={boardDueDays}
                                    onChange={e => setBoardDueDays(e.target.value)}
                                    disabled={creatingBoard || savingSchedule}
                                />
                                <span className="hint">
                                    {boardDueDatePreview
                                        ? `Başlanğıc: ${formatDate(boardStartDate)}. Son tarix: ${formatDate(boardDueDatePreview)}`
                                        : boardDependencyIds.length && !boardStartDate
                                            ? 'Seçilmiş əvvəlki lövhələrin son tarixlərini təyin et.'
                                            : boardDueDays
                                                ? `1–${MAX_WORKDAY_DURATION} arası tam iş günü daxil et.`
                                                : boardStartDate
                                                    ? `Başlanğıc: ${formatDate(boardStartDate)}.`
                                                    : 'Əvvəlcə bitməli lövhələri seç.'}
                                </span>
                            </label>
                            <BoardDependencyPicker
                                boards={visibleBoards}
                                selectedIds={boardDependencyIds}
                                onChange={setBoardDependencyIds}
                                disabled={creatingBoard || savingSchedule}
                            />
                            <div className="inline-actions">
                                <button className="btn" type="submit" disabled={creatingBoard || savingSchedule}>{creatingBoard ? 'Yaradılır...' : 'Yarat'}</button>
                                <button className="btn-cancel" type="button" disabled={creatingBoard || savingSchedule} onClick={() => { setAdding(false); setTitle(''); setBoardDueDays(''); setBoardDependencyIds([]) }}>Ləğv et</button>
                            </div>
                        </form>
                    ) : (
                        <button className="board-tile board-tile-add" onClick={startAddingBoard} type="button" disabled={savingSchedule}>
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
