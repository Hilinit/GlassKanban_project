'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { api } from '@/lib/api'
import { useRequireAuth } from '@/lib/auth'
import { useUI } from '@/components/UIProvider'
import Header from '@/components/Header'
import LoadingScreen from '@/components/LoadingScreen'
import WorkspaceNav from '@/components/WorkspaceNav'

const DAY_MS = 24 * 60 * 60 * 1000

function formatGanttDate(date) {
    if (!date) return ''
    const [year, month, day] = String(date).slice(0, 10).split('-')
    if (!year || !month || !day) return String(date)
    return `${day.padStart(2, '0')}.${month.padStart(2, '0')}.${year}`
}

function parseGanttDate(value) {
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim())
    if (!match) return null
    const [, day, month, year] = match
    const isoDate = `${year}-${month}-${day}`
    const parsed = new Date(`${isoDate}T00:00:00.000Z`)
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== isoDate
        ? null
        : isoDate
}

function dayNumber(date) {
    return Date.parse(`${date}T00:00:00.000Z`) / DAY_MS
}

function getTimeline(workspace, boards) {
    const dates = [workspace.start_date, workspace.end_date]
    for (const board of boards) dates.push(board.created_date, board.due_date)
    const days = dates.filter(Boolean).map(dayNumber)
    if (days.length === 0) {
        const today = dayNumber(new Date().toISOString().slice(0, 10))
        return { start: today, end: today + 30, span: 30 }
    }
    let start = Math.min(...days)
    let end = Math.max(...days)
    if (start === end) end += 1
    return { start, end, span: end - start }
}

function positionFor(date, timeline) {
    if (!date) return null
    return Math.max(0, Math.min(100, ((dayNumber(date) - timeline.start) / timeline.span) * 100))
}

function monthMarkers(timeline) {
    const markers = []
    const start = new Date(timeline.start * DAY_MS)
    const end = new Date(timeline.end * DAY_MS)
    const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
    while (month <= end) {
        const date = month.toISOString().slice(0, 10)
        markers.push({
            date,
            label: formatGanttDate(date),
            position: positionFor(date, timeline)
        })
        month.setUTCMonth(month.getUTCMonth() + 1)
    }
    return markers
}

function GanttRow({ label, detail, startDate, endDate, milestone, timeline, markers, kind, children }) {
    const start = positionFor(startDate, timeline)
    const end = positionFor(endDate, timeline)
    const point = positionFor(milestone, timeline)

    return (
        <div className={`gantt-row gantt-row-${kind}`}>
            <div className="gantt-row-label">
                <strong>{label}</strong>
                {detail && <span>{detail}</span>}
                {children}
            </div>
            <div className="gantt-track">
                {markers.map(marker => (
                    <span key={marker.date} className="gantt-grid-line" style={{ left: `${marker.position}%` }} />
                ))}
                {start !== null && end !== null && (
                    <div
                        className={`gantt-bar gantt-bar-${kind}`}
                        style={{ left: `${start}%`, width: `${Math.max(end - start, 0.6)}%` }}
                        title={`${formatGanttDate(startDate)} - ${formatGanttDate(endDate)}`}
                    />
                )}
                {point !== null && (
                    <span
                        className={`gantt-milestone gantt-milestone-${kind}`}
                        style={{ left: `${point}%` }}
                        title={`Son tarix: ${formatGanttDate(milestone)}`}
                    />
                )}
            </div>
            <div className="gantt-row-date">{endDate || milestone ? formatGanttDate(endDate || milestone) : 'Tarix yoxdur'}</div>
        </div>
    )
}

export default function WorkspaceGanttPage() {
    const { id } = useParams()
    const user = useRequireAuth()
    const { toast } = useUI()
    const [data, setData] = useState(null)
    const [drafts, setDrafts] = useState({})
    const [dateDisplays, setDateDisplays] = useState({})
    const [loadError, setLoadError] = useState('')
    const [savingId, setSavingId] = useState(null)
    const loadRequest = useRef(0)
    const datePickerRefs = useRef({})

    const loadGantt = useCallback(async () => {
        const request = ++loadRequest.current
        try {
            const response = await api(`/api/workspaces/${id}/gantt`)
            if (request !== loadRequest.current) return
            setData(response)
            setDrafts(Object.fromEntries(response.boards.map(board => [board.id, board.due_date || ''])))
            setDateDisplays(Object.fromEntries(response.boards.map(board => [board.id, formatGanttDate(board.due_date)])))
            setLoadError('')
        } catch (err) {
            if (request === loadRequest.current) setLoadError(err.message)
        }
    }, [id])

    useEffect(() => {
        if (!user) return
        setData(null)
        loadGantt()
        return () => { loadRequest.current++ }
    }, [user, loadGantt])

    async function saveBoardDeadline(board) {
        const dateText = (dateDisplays[board.id] || '').trim()
        const dueDate = dateText ? parseGanttDate(dateText) : null
        if (dateText && !dueDate) {
            toast('Tarixi GG.AA.İİİİ formatında daxil et', 'error')
            return
        }

        setSavingId(board.id)
        try {
            await api(`/api/boards/${board.id}`, {
                method: 'PATCH',
                body: { due_date: dueDate }
            })
            await loadGantt()
            toast('Lövhənin son tarixi yadda saxlanıldı', 'success')
            window.dispatchEvent(new Event('gk-workspaces-changed'))
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            setSavingId(null)
        }
    }

    if (!user) return <LoadingScreen />

    const timeline = data ? getTimeline(data.workspace, data.boards) : null
    const markers = timeline ? monthMarkers(timeline) : []
    const totalTasks = data ? data.boards.reduce((total, board) => total + board.total_tasks, 0) : 0
    const completedTasks = data ? data.boards.reduce((total, board) => total + board.completed_tasks, 0) : 0
    const completionRate = totalTasks ? Math.round((completedTasks / totalTasks) * 100) : 0

    return (
        <div className="container">
            <Header user={user} workspaceId={data ? data.workspace.id : undefined} tab="gantt" />
            {loadError && (
                <div className="error-box">
                    {loadError}{' '}
                    <button className="link-btn" onClick={loadGantt} type="button">Yenidən cəhd et</button>
                </div>
            )}
            {!data && !loadError && <LoadingScreen text="Gantt diaqramı yüklənir..." />}
            {data && (
                <>
                    <WorkspaceNav workspace={data.workspace} tab="gantt" />
                    <section className="glass-panel completion-stats" aria-label="İşlərin hazırlıq statistikası">
                        <div className="completion-overall">
                            <div
                                className="completion-donut"
                                style={{ '--completion': `${completionRate}%` }}
                                role="img"
                                aria-label={`İşlərin ${completionRate} faizi tamamlanıb`}
                            >
                                <span>{completionRate}%</span>
                            </div>
                            <div>
                                <h3>Ümumi hazırlıq</h3>
                                <p>{completedTasks} / {totalTasks} tapşırıq tamamlanıb</p>
                            </div>
                        </div>
                        <div className="board-progress-list">
                            <h3>Lövhələr üzrə</h3>
                            {data.boards.length === 0 && <p className="hint">Göstəriləcək lövhə yoxdur.</p>}
                            {data.boards.map(board => {
                                const percentage = board.total_tasks
                                    ? Math.round((board.completed_tasks / board.total_tasks) * 100)
                                    : 0
                                return (
                                    <div className="board-progress-item" key={board.id}>
                                        <div className="board-progress-label">
                                            <strong>{board.title}</strong>
                                            <span>{board.completed_tasks}/{board.total_tasks}</span>
                                        </div>
                                        <div
                                            className="board-stat-progress"
                                            role="progressbar"
                                            aria-label={`${board.title} hazırlığı`}
                                            aria-valuemin="0"
                                            aria-valuemax="100"
                                            aria-valuenow={percentage}
                                        >
                                            <div style={{ width: `${percentage}%` }} />
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    </section>
                    <section className="glass-panel gantt-panel">
                        <div className="section-bar gantt-heading">
                            <div>
                                <h3>{data.workspace.name} — Gantt diaqramı</h3>
                                <p className="hint">Diaqram layihə tarixləri və lövhələrin yaradılma/bitmə tarixləri əsasında qurulur.</p>
                            </div>
                            <Link href={`/workspace/${id}/about`} className="btn-cancel btn-small">Layihə haqqında</Link>
                        </div>

                        {!timeline ? (
                            <div className="empty">
                                Diaqram üçün layihə tarixləri və ya board deadline-ı əlavə edin.
                            </div>
                        ) : (
                            <div className="gantt-scroll">
                                <div className="gantt-chart" style={{ minWidth: `${Math.max(960, markers.length * 80 + 410)}px` }}>
                                    <div className="gantt-axis-row">
                                        <div className="gantt-axis-label">İş / mərhələ</div>
                                        <div className="gantt-axis">
                                            {markers.map(marker => (
                                                <span key={marker.date} className="gantt-month" style={{ left: `${marker.position}%` }}>
                                                    {marker.label}
                                                </span>
                                            ))}
                                        </div>
                                        <div className="gantt-axis-date">Son tarix</div>
                                    </div>

                                    {(data.workspace.start_date || data.workspace.end_date) && (
                                        <GanttRow
                                            label={data.workspace.name}
                                            detail="Layihə"
                                            startDate={data.workspace.start_date && data.workspace.end_date ? data.workspace.start_date : null}
                                            endDate={data.workspace.start_date && data.workspace.end_date ? data.workspace.end_date : null}
                                            milestone={data.workspace.start_date || data.workspace.end_date}
                                            timeline={timeline}
                                            markers={markers}
                                            kind="project"
                                        />
                                    )}
                                    {data.boards.map(board => (
                                        <div key={board.id}>
                                            <GanttRow
                                                label={board.title}
                                                detail="Lövhə"
                                                startDate={board.created_date}
                                                endDate={board.due_date}
                                                timeline={timeline}
                                                markers={markers}
                                                kind="board"
                                            >
                                                {data.can_edit_deadlines && (
                                                    <form
                                                        className="gantt-deadline-form"
                                                        onSubmit={event => {
                                                            event.preventDefault()
                                                            saveBoardDeadline(board)
                                                        }}
                                                    >
                                                        <input
                                                            className="input gantt-date-text"
                                                            type="text"
                                                            aria-label={`${board.title} board deadline-i`}
                                                            inputMode="numeric"
                                                            maxLength={10}
                                                            placeholder="GG.AA.İİİİ"
                                                            value={dateDisplays[board.id] || ''}
                                                            onChange={event => {
                                                                const value = event.target.value
                                                                setDateDisplays(current => ({ ...current, [board.id]: value }))
                                                                const parsed = value ? parseGanttDate(value) : ''
                                                                if (parsed !== null) {
                                                                    setDrafts(current => ({ ...current, [board.id]: parsed }))
                                                                }
                                                            }}
                                                        />
                                                        <input
                                                            ref={element => { datePickerRefs.current[board.id] = element }}
                                                            className="gantt-date-picker"
                                                            type="date"
                                                            tabIndex="-1"
                                                            aria-hidden="true"
                                                            value={drafts[board.id] || ''}
                                                            onChange={event => {
                                                                const value = event.target.value
                                                                setDrafts(current => ({ ...current, [board.id]: value }))
                                                                setDateDisplays(current => ({ ...current, [board.id]: formatGanttDate(value) }))
                                                            }}
                                                        />
                                                        <button
                                                            className="icon-btn gantt-date-picker-button"
                                                            type="button"
                                                            aria-label={`${board.title} üçün təqvim aç`}
                                                            onClick={() => {
                                                                const picker = datePickerRefs.current[board.id]
                                                                if (picker && typeof picker.showPicker === 'function') picker.showPicker()
                                                                else if (picker) picker.click()
                                                            }}
                                                        >
                                                            <i className="fa-regular fa-calendar"></i>
                                                        </button>
                                                        <button className="btn-cancel btn-small" type="submit" disabled={savingId === board.id}>
                                                            {savingId === board.id ? '...' : 'Saxla'}
                                                        </button>
                                                    </form>
                                                )}
                                            </GanttRow>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {data.can_edit_deadlines && <p className="hint gantt-reminder-hint">Təyin olunmuş şəxsə tapşırıq deadline-ından 3 gün və 1 gün əvvəl bildiriş göndərilir.</p>}
                    </section>
                </>
            )}
        </div>
    )
}
