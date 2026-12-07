'use client'
import { Draggable } from '@hello-pangea/dnd'
import { PRIORITY_LABELS, dueLabel, dueStatus } from '@/lib/format'
import Avatar from '@/components/Avatar'

// Bir tapşırıq kartı (sürüşdürülə bilən)
const STATUS_PRESENTATION = {
    pending: { icon: 'fa-regular fa-clock', label: 'Gözləmədə' },
    inProgress: { icon: 'fa-solid fa-circle-notch', label: 'İcra olunur' },
    review: { icon: 'fa-solid fa-magnifying-glass', label: 'Yoxlanılır' },
    done: { icon: 'fa-solid fa-circle-check', label: 'Tamamlandı' },
    cancelled: { icon: 'fa-solid fa-ban', label: 'Ləğv olundu' },
    blocked: { icon: 'fa-solid fa-triangle-exclamation', label: 'Bloklanıb' },
    custom: { icon: 'fa-regular fa-circle', label: 'Fərdi status' }
}

export default function TaskCard({ task, index, dragDisabled, status, onOpen, onDelete, canDelete }) {
    const isDone = status === 'done'
    const presentation = STATUS_PRESENTATION[status] || STATUS_PRESENTATION.custom
    const dueState = task.due_date && status !== 'done' && status !== 'cancelled'
        ? dueStatus(task.due_date)
        : 'ok'

    return (
        <Draggable draggableId={`task-${task.id}`} index={index} isDragDisabled={dragDisabled}>
            {(provided, snapshot) => (
                <article
                    ref={provided.innerRef}
                    {...provided.draggableProps}
                    {...provided.dragHandleProps}
                    className={`card card-${task.priority} card-status-${status}${isDone ? ' done' : ''}${snapshot.isDragging ? ' dragging' : ''}`}
                    onClick={() => onOpen(task.id)}
                >
                    <div className="card-top">
                        <span className="badge">{PRIORITY_LABELS[task.priority]}</span>
                        <i className={`status-icon ${presentation.icon}`} title={presentation.label} aria-label={presentation.label} role="img"></i>
                    </div>

                    <h3 className="card-title">{task.title}</h3>
                    {task.description && <p className="card-desc">{task.description}</p>}

                    <div className="card-footer">
                        <div className="card-chips">
                            {task.due_date && (
                                <span className={`card-date ${dueState}`} title="Son tarix">
                                    <i className="fa-regular fa-calendar-days"></i> {dueLabel(task.due_date)}
                                </span>
                            )}
                            {task.description && (
                                <span className="card-date" title="Açıqlaması var">
                                    <i className="fa-solid fa-align-left"></i>
                                </span>
                            )}
                            {task.comment_count > 0 && (
                                <span className="card-date" title="Şərhlər">
                                    <i className="fa-regular fa-comment"></i> {task.comment_count}
                                </span>
                            )}
                        </div>

                        <div className="card-actions">
                            {task.assignee_name && (
                                <Avatar
                                    user={{ name: task.assignee_name, avatar_url: task.assignee_avatar_url }}
                                    size="small"
                                    title={`Təyin olunub: ${task.assignee_name}`}
                                />
                            )}
                            <button
                                className="icon-btn card-action-btn"
                                title="Düzəliş et"
                                aria-label="Düzəliş et"
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onOpen(task.id) }}
                            >
                                <i className="fa-solid fa-pen"></i>
                            </button>
                            {canDelete && <button
                                className="icon-btn card-action-btn"
                                title="Sil"
                                aria-label="Sil"
                                type="button"
                                onClick={(e) => { e.stopPropagation(); onDelete(task) }}
                            >
                                <i className="fa-regular fa-trash-can"></i>
                            </button>}
                        </div>
                    </div>
                </article>
            )}
        </Draggable>
    )
}
