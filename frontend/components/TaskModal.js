'use client'
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import Modal from '@/components/Modal'
import DropdownPicker from '@/components/DropdownPicker'
import { useUI } from '@/components/UIProvider'
import Avatar from '@/components/Avatar'
import { dateFromToday, formatDateTime } from '@/lib/format'
import { getColumnStatus } from '@/lib/columnStatus'

const PRIORITIES = [
    { value: 'low', label: 'Aşağı' },
    { value: 'medium', label: 'Orta' },
    { value: 'high', label: 'Yüksək' }
]

const DATE_SHORTCUTS = [
    { label: 'Bu gün', offset: 0 },
    { label: 'Sabah', offset: 1 },
    { label: '1 həftə', offset: 7 }
]

// Tapşırığın tam görünüşü: başlıq, açıqlama, prioritet, tarix, təyin olunan şəxs, sütun, şərhlər
// columns = [{ id, title, count }]  (sütunu dəyişmək üçün)
export default function TaskModal({ taskId, columns, members, user, permissions, boardDueDate, onClose, onChanged }) {
    const { toast, confirm } = useUI()
    const [task, setTask] = useState(null)
    const [comments, setComments] = useState([])
    const [canRecordProgress, setCanRecordProgress] = useState(false)
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)

    // Forma sahələri
    const [title, setTitle] = useState('')
    const [description, setDescription] = useState('')
    const [priority, setPriority] = useState('low')
    const [dueDate, setDueDate] = useState('')
    const [assigneeId, setAssigneeId] = useState('')
    const [columnId, setColumnId] = useState('')
    const [completionLink, setCompletionLink] = useState('')
    const [progressMessages, setProgressMessages] = useState([])
    const [progressText, setProgressText] = useState('')
    const [progressQuery, setProgressQuery] = useState('')
    const [deletingProgressMessageId, setDeletingProgressMessageId] = useState(null)
    const [savingEvidence, setSavingEvidence] = useState(false)

    const [commentText, setCommentText] = useState('')
    const canEdit = permissions.edit_task
    const canAssign = permissions.assign_task
    const canMove = permissions.move_task
    const isAssignedExecutor = task && Number(task.assignee_id) === Number(user.id) && !canEdit
    const canMoveFromModal = canMove && !isAssignedExecutor
    const canSave = canEdit || canAssign || Boolean(canMoveFromModal && task && Number(columnId) !== task.column_id)
    const taskColumn = task && columns.find(column => column.id === task.column_id)
    const isComplete = taskColumn && getColumnStatus(taskColumn.title) === 'done'
    const progressSearch = progressQuery.trim().toLocaleLowerCase()
    const visibleProgressMessages = [...progressMessages].reverse().filter(message => (
        !progressSearch ||
        message.message.toLocaleLowerCase().includes(progressSearch) ||
        (message.user_name || '').toLocaleLowerCase().includes(progressSearch)
    ))

    useEffect(() => {
        setProgressMessages([])
        setProgressText('')
        setProgressQuery('')
        setDeletingProgressMessageId(null)
        setCanRecordProgress(false)
        api(`/api/tasks/${taskId}`)
            .then(data => {
                setTask(data.task)
                setComments(data.comments)
                setProgressMessages(data.progress_messages || [])
                setCanRecordProgress(data.can_record_progress)
                setTitle(data.task.title)
                setDescription(data.task.description || '')
                setPriority(data.task.priority)
                setDueDate(data.task.due_date || '')
                setAssigneeId(data.task.assignee_id ? String(data.task.assignee_id) : '')
                setColumnId(String(data.task.column_id))
                setCompletionLink(data.task.completion_link || '')
            })
            .catch(err => setError(err.message))
    }, [taskId])

    async function addProgressMessage() {
        const message = progressText.trim()
        if (!message || savingEvidence) return
        setSavingEvidence(true)
        try {
            const data = await api(`/api/tasks/${taskId}/progress-messages`, {
                method: 'POST',
                body: { message }
            })
            setProgressMessages(current => [...current, data.progress_message])
            setProgressText('')
            toast('İcra qeydi göndərildi', 'success')
            onChanged()
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            setSavingEvidence(false)
        }
    }

    async function deleteProgressMessage(message) {
        const ok = await confirm({
            title: 'İcra qeydini sil',
            message: 'Bu icra qeydi həmişəlik silinəcək.',
            confirmText: 'Sil'
        })
        if (!ok) return

        setDeletingProgressMessageId(message.id)
        try {
            await api(`/api/tasks/${taskId}/progress-messages/${message.id}`, { method: 'DELETE' })
            setProgressMessages(current => current.filter(item => item.id !== message.id))
            toast('İcra qeydi silindi', 'success')
            onChanged()
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            setDeletingProgressMessageId(null)
        }
    }

    async function saveCompletionLink(e) {
        e.preventDefault()
        setSavingEvidence(true)
        try {
            const data = await api(`/api/tasks/${taskId}/completion-evidence`, {
                method: 'PATCH',
                body: { completion_link: completionLink }
            })
            setTask(data.task)
            setCompletionLink(data.task.completion_link || '')
            toast('Tamamlanma linki saxlanıldı', 'success')
            onChanged()
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            setSavingEvidence(false)
        }
    }

    async function handleSave(e) {
        e.preventDefault()
        setError('')
        setSaving(true)
        try {
            const body = {}
            if (canEdit) {
                Object.assign(body, {
                    title,
                    description,
                    priority,
                    due_date: dueDate || null
                })
            }
            if (canAssign && assigneeId !== (task.assignee_id ? String(task.assignee_id) : '')) {
                body.assignee_id = assigneeId ? Number(assigneeId) : null
            }
            if (Object.keys(body).length > 0) {
                await api(`/api/tasks/${taskId}`, { method: 'PATCH', body })
            }

            // Başqa sütun seçilibsə, tapşırığı oraya köçür (sona)
            if (canMoveFromModal && Number(columnId) !== task.column_id) {
                const target = columns.find(c => c.id === Number(columnId))
                await api(`/api/tasks/${taskId}/move`, {
                    method: 'PATCH',
                    body: { column_id: Number(columnId), position: target ? target.count : 0 }
                })
            }

            toast('Dəyişikliklər yadda saxlanıldı', 'success')
            onChanged()
            onClose()
        } catch (err) {
            setError(err.message)
            setSaving(false)
        }
    }

    async function handleDelete() {
        const ok = await confirm({
            title: 'Tapşırığı sil',
            message: `"${task.title}" tapşırığı silinəcək. Bir neçə saniyə ərzində geri qaytara bilərsən.`,
            confirmText: 'Sil'
        })
        if (!ok) return
        try {
            await api(`/api/tasks/${taskId}`, { method: 'DELETE' })
            toast('Tapşırıq silindi', 'success', {
                label: 'Geri qaytar',
                onClick: async () => {
                    try {
                        await api(`/api/tasks/${taskId}/restore`, { method: 'POST' })
                        await onChanged()
                        toast('Tapşırıq bərpa edildi', 'success')
                    } catch (err) {
                        toast(err.message, 'error')
                    }
                }
            })
            onChanged()
            onClose()
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    async function addComment(e) {
        e.preventDefault()
        if (!commentText.trim()) return
        try {
            const data = await api(`/api/tasks/${taskId}/comments`, { method: 'POST', body: { text: commentText } })
            setComments([...comments, data.comment])
            setCommentText('')
            onChanged() // kartdakı şərh sayı yenilənsin
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    async function deleteComment(commentId) {
        try {
            await api(`/api/comments/${commentId}`, { method: 'DELETE' })
            setComments(comments.filter(c => c.id !== commentId))
            onChanged()
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    return (
        <Modal title="Tapşırıq" onClose={onClose} size="wide">
            {!task && !error && (
                <div className="task-modal-body">
                    <div><div className="skeleton-line"></div><div className="skeleton-line"></div><div className="skeleton-line short"></div></div>
                    <div><div className="skeleton-line"></div><div className="skeleton-line short"></div></div>
                </div>
            )}

            {task && (
                <div className="task-modal-body">
                    <form
                        onSubmit={handleSave}
                        className="task-form"
                        onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') handleSave(e) }}
                    >
                        <div className="field">
                            <label>Başlıq</label>
                            <input className="input input-title" value={title} onChange={e => setTitle(e.target.value)} required disabled={!canEdit} />
                        </div>

                        <div className="field">
                            <label>Açıqlama</label>
                            <textarea
                                className="input"
                                rows={5}
                                value={description}
                                onChange={e => setDescription(e.target.value)}
                                placeholder="Ətraflı qeyd..."
                                disabled={!canEdit}
                            />
                        </div>

                        <div className="field">
                            <label>Prioritet</label>
                            <div className="segmented">
                                {PRIORITIES.map(p => (
                                    <button
                                        key={p.value}
                                        type="button"
                                        className={`seg seg-${p.value}${priority === p.value ? ' active' : ''}`}
                                        onClick={() => setPriority(p.value)}
                                        disabled={!canEdit}
                                    >
                                        {p.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="field">
                            <label>Son tarix</label>
                            <input
                                className="input"
                                type="date"
                                value={dueDate}
                                max={boardDueDate || undefined}
                                onChange={e => {
                                    const nextDate = e.target.value
                                    if (!boardDueDate || !nextDate || nextDate <= boardDueDate) setDueDate(nextDate)
                                }}
                                disabled={!canEdit}
                            />
                            <div className="chip-row">
                                {DATE_SHORTCUTS.map(s => (
                                    <button
                                        key={s.label}
                                        type="button"
                                        className="chip"
                                        onClick={() => {
                                            const nextDate = dateFromToday(s.offset)
                                            if (!boardDueDate || nextDate <= boardDueDate) setDueDate(nextDate)
                                        }}
                                        disabled={!canEdit}
                                    >
                                        {s.label}
                                    </button>
                                ))}
                                {dueDate && (
                                    <button type="button" className="chip chip-clear" onClick={() => setDueDate('')} disabled={!canEdit}>
                                        <i className="fa-solid fa-xmark"></i> Təmizlə
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="field-row">
                            <div className="field">
                                <label>Təyin olunan şəxs</label>
                                <DropdownPicker
                                    value={assigneeId}
                                    placeholder="Təyin olunmayıb"
                                    ariaLabel="Təyin olunan şəxs"
                                    disabled={!canAssign}
                                    options={[
                                        { value: '', label: 'Təyin olunmayıb' },
                                        ...members.map(m => ({
                                            value: String(m.id),
                                            label: `${m.name}${m.id === user.id ? ' (sən)' : ''}`
                                        }))
                                    ]}
                                    onChange={setAssigneeId}
                                />
                                {canAssign && assigneeId !== String(user.id) && (
                                    <button type="button" className="link-btn" onClick={() => setAssigneeId(String(user.id))}>
                                        Özümə təyin et
                                    </button>
                                )}
                            </div>
                            <div className="field">
                                <label>Sütun</label>
                                <DropdownPicker
                                    value={columnId}
                                    placeholder="Sütun seçin"
                                    ariaLabel="Sütun"
                                    disabled={!canMoveFromModal}
                                    options={columns.map(c => ({ value: String(c.id), label: c.title }))}
                                    onChange={setColumnId}
                                />
                            </div>
                        </div>

                        {error && <div className="error-box">{error}</div>}

                        <div className="modal-actions modal-actions-split">
                            {permissions.delete_task && <button type="button" className="btn-danger" onClick={handleDelete}>
                                <i className="fa-regular fa-trash-can"></i> Sil
                            </button>}
                            <div className="inline-actions">
                                <button type="button" className="btn-cancel" onClick={onClose}>Ləğv et</button>
                                {canSave && <button type="submit" className="btn" disabled={saving} title="Ctrl + Enter">
                                    {saving ? 'Saxlanılır...' : !canEdit && !canAssign ? 'Sütunu dəyiş' : 'Yadda saxla'}
                                </button>}
                            </div>
                        </div>
                    </form>

                    <div className="task-modal-side">
                    <section className="progress-messages">
                        <h3><i className="fa-solid fa-list-check"></i> İcra qeydləri ({progressMessages.length})</h3>
                        {canRecordProgress ? (
                            <div className="progress-message-form">
                                <label className="progress-message-label" htmlFor={`progress-note-${taskId}`}>Yeni qeyd</label>
                                <textarea
                                    id={`progress-note-${taskId}`}
                                    className="input"
                                    rows={3}
                                    maxLength={2000}
                                    placeholder="Görülən iş, növbəti addım və ya maneə..."
                                    value={progressText}
                                    onChange={e => setProgressText(e.target.value)}
                                    onKeyDown={e => {
                                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && progressText.trim() && !savingEvidence) {
                                            e.preventDefault()
                                            addProgressMessage()
                                        }
                                    }}
                                />
                                <div className="progress-message-form-footer">
                                    <span className="progress-message-hint">
                                        {progressText.length}/2000
                                    </span>
                                    <button
                                        className="btn btn-small"
                                        type="button"
                                        onClick={addProgressMessage}
                                        disabled={savingEvidence || !progressText.trim()}
                                    >
                                        <i className="fa-solid fa-paper-plane"></i>
                                        {savingEvidence ? 'Göndərilir...' : 'Qeyd göndər'}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <p className="progress-message-hint">Qeyd əlavə etmək üçün tapşırıq sizə təyin olunmalı və ya lövhənin sahibi olmalısınız.</p>
                        )}
                        {progressMessages.length > 0 && (
                            <div className="progress-message-history">
                                <div className="progress-message-history-head">
                                    <span>Tarixçə · yenilər əvvəl</span>
                                    <input
                                        className="input progress-message-search"
                                        type="search"
                                        aria-label="İcra qeydlərində axtar"
                                        placeholder="Qeydlərdə axtar..."
                                        value={progressQuery}
                                        onChange={e => setProgressQuery(e.target.value)}
                                    />
                                </div>
                                {visibleProgressMessages.length === 0 ? (
                                    <div className="progress-message-empty">Axtarışa uyğun qeyd tapılmadı.</div>
                                ) : (
                                    <div className="progress-message-list">
                                        {visibleProgressMessages.map(message => (
                                            <article className="progress-message" key={message.id}>
                                                <Avatar
                                                    user={{ name: message.user_name, avatar_url: message.avatar_url }}
                                                    size="small"
                                                />
                                                <div className="progress-message-content">
                                                    <div className="progress-message-meta">
                                                        <strong>{message.user_name || 'Silinmiş istifadəçi'}</strong>
                                                        <div className="progress-message-tools">
                                                            <time dateTime={message.created_at}>{formatDateTime(message.created_at)}</time>
                                                            {message.can_delete && (
                                                                <button
                                                                    className="progress-message-delete"
                                                                    type="button"
                                                                    title="İcra qeydini sil"
                                                                    aria-label="İcra qeydini sil"
                                                                    disabled={deletingProgressMessageId === message.id}
                                                                    onClick={() => deleteProgressMessage(message)}
                                                                >
                                                                    <i className={deletingProgressMessageId === message.id ? 'fa-solid fa-spinner fa-spin' : 'fa-regular fa-trash-can'}></i>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <p>{message.message}</p>
                                                </div>
                                            </article>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                        {progressMessages.length === 0 && (
                            <div className="progress-message-empty">
                                <i className="fa-regular fa-note-sticky"></i>
                                <span>Hələ qeyd yoxdur. İlk qeyddə görülən işi və növbəti addımı paylaş.</span>
                            </div>
                        )}
                    </section>
                    {isComplete && (canRecordProgress ? (
                        <form className="completion-evidence" onSubmit={saveCompletionLink}>
                            <h3><i className="fa-solid fa-circle-check"></i> Tamamlanma linki</h3>
                            <div className="field">
                                <label htmlFor="completion-link">Link</label>
                                <input
                                    id="completion-link"
                                    className="input"
                                    type="url"
                                    placeholder="https://..."
                                    value={completionLink}
                                    onChange={e => setCompletionLink(e.target.value)}
                                />
                            </div>
                            <button className="btn btn-small" type="submit" disabled={savingEvidence}>
                                {savingEvidence ? 'Saxlanılır...' : 'Linki saxla'}
                            </button>
                        </form>
                    ) : completionLink && (
                        <section className="completion-evidence">
                            <h3><i className="fa-solid fa-circle-check"></i> Tamamlanma linki</h3>
                            {completionLink && <a href={completionLink} target="_blank" rel="noreferrer">Tamamlanma linkini aç</a>}
                        </section>
                    ))}

                    <div className="comments">
                        <h3 className="comments-title"><i className="fa-regular fa-comments"></i> Şərhlər ({comments.length})</h3>

                        {permissions.comment && <form onSubmit={addComment} className="comment-form">
                            <textarea
                                className="input"
                                rows={2}
                                placeholder="Şərh yaz..."
                                value={commentText}
                                onChange={e => setCommentText(e.target.value)}
                            />
                            <button className="btn" type="submit">Göndər</button>
                        </form>}

                        <div className="comment-list">
                            {comments.length === 0 && <div className="empty">Hələ şərh yoxdur</div>}
                            {[...comments].reverse().map(c => (
                                <div className="comment" key={c.id}>
                                    <Avatar user={{ name: c.user_name, avatar_url: c.avatar_url }} size="small" />
                                    <div className="comment-body">
                                        <div className="comment-meta">
                                            <strong>{c.user_name || 'Silinmiş istifadəçi'}</strong>
                                            <span>{formatDateTime(c.created_at)}</span>
                                            {c.user_id === user.id && permissions.delete_own_comment && (
                                                <button
                                                    className="comment-delete"
                                                    onClick={() => deleteComment(c.id)}
                                                    type="button"
                                                    title="Şərhi sil"
                                                    aria-label="Şərhi sil"
                                                >
                                                    <i className="fa-regular fa-trash-can" aria-hidden="true"></i>
                                                </button>
                                            )}
                                        </div>
                                        <p className="comment-text">{c.text}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                    </div>
                </div>
            )}

            {!task && error && <div className="error-box">{error}</div>}
        </Modal>
    )
}
