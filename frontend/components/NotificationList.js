'use client'
import Link from 'next/link'
import { api } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { useUI } from '@/components/UIProvider'

// Bildirişlərin siyahısı (zəng paneli və /notifications səhifəsi üçün ortaq).
// Dəvət gələndə qəbul/rədd düymələri göstərilir.
export default function NotificationList({ notifications, onChanged }) {
    const { toast } = useUI()

    async function markRead(notification) {
        if (notification.is_read) return
        try {
            await api(`/api/notifications/${notification.id}/read`, { method: 'POST' })
            onChanged()
        } catch (err) { /* vacib deyil */ }
    }

    async function respond(notification, action) {
        try {
            await api(`/api/invitations/${notification.workspace_id}/${action}`, { method: 'POST' })
            toast(action === 'accept' ? 'Workspace-ə qoşuldun' : 'Dəvəti rədd etdin', 'success')
            window.dispatchEvent(new Event('gk-memberships-changed')) // workspace siyahısı və zəngdəki say yenilənsin
        } catch (err) {
            toast(err.message, 'error')
        }
        onChanged()
    }

    if (notifications.length === 0) {
        return <div className="empty">Hələ bildiriş yoxdur</div>
    }

    return (
        <ul className="notification-list">
            {notifications.map(n => {
                const actor = <strong>{n.actor_name || 'Kimsə'}</strong>
                const workspace = <strong>{n.workspace_name || 'workspace'}</strong>
                return (
                    <li key={n.id} className={n.is_read ? 'notification' : 'notification unread'} onClick={() => markRead(n)}>
                        <div className="notification-icon">
                            <i className={
                                n.type === 'invitation' ? 'fa-solid fa-envelope-open-text'
                                    : n.type === 'invitation_accepted' ? 'fa-solid fa-user-check'
                                        : n.type === 'invitation_rejected' ? 'fa-solid fa-user-xmark'
                                            : n.type === 'board_added' ? 'fa-solid fa-table-columns'
                                                : n.type === 'task_deadline_approaching' ? 'fa-solid fa-hourglass-half'
                                                : 'fa-solid fa-list-check'
                            }></i>
                        </div>
                        <div className="notification-body">
                            <p className="notification-text">
                                {n.type === 'invitation' && <>{actor} səni {workspace} workspace-inə qoşulmağa dəvət etdi.</>}
                                {n.type === 'invitation_accepted' && <>{actor} {workspace} workspace-inə qoşulma sorğusunu <b>qəbul etdi</b>.</>}
                                {n.type === 'invitation_rejected' && <>{actor} {workspace} workspace-inə qoşulma sorğusunu <b>rədd etdi</b>.</>}
                                {n.type === 'board_added' && <>{actor} səni <b>{n.board_name || 'board'}</b> lövhəsinə əlavə etdi.</>}
                                {n.type === 'task_assigned' && <>{actor} səni <b>{n.task_title || 'tapşırıq'}</b> tapşırığına təyin etdi.</>}
                                {n.type === 'task_deadline_approaching' && <><b>{n.task_title || 'Tapşırıq'}</b> üçün son tarix yaxınlaşır{n.task_due_date ? ` (${n.task_due_date})` : ''}.</>}
                            </p>
                            <div className="notification-meta">
                                <span className="notification-time">{timeAgo(n.created_at)}</span>
                                {n.board_id && (
                                    <Link
                                        href={n.task_id ? `/board/${n.board_id}?task=${n.task_id}` : `/board/${n.board_id}`}
                                        className="notification-link"
                                        onClick={() => markRead(n)}
                                    >
                                        {n.task_id ? 'Tapşırığı aç' : 'Lövhəni aç'} <i className="fa-solid fa-arrow-right"></i>
                                    </Link>
                                )}
                            </div>

                            {n.type === 'invitation' && n.membership_status === 'pending' && (
                                <div className="inline-actions">
                                    <button className="btn btn-small" type="button" onClick={(e) => { e.stopPropagation(); respond(n, 'accept') }}>Qəbul et</button>
                                    <button className="btn-cancel btn-small" type="button" onClick={(e) => { e.stopPropagation(); respond(n, 'reject') }}>Rədd et</button>
                                </div>
                            )}
                            {n.type === 'invitation' && n.membership_status && n.membership_status !== 'pending' && (
                                <span className="role-tag">
                                    {n.membership_status === 'active' ? 'Qəbul etdin'
                                        : n.membership_status === 'rejected' ? 'Rədd etdin'
                                            : 'Artıq üzv deyilsən'}
                                </span>
                            )}
                            {n.type === 'invitation' && !n.membership_status && <span className="role-tag">Sorğu ləğv olunub</span>}
                        </div>
                        {!n.is_read && <span className="unread-dot" title="Oxunmayıb"></span>}
                    </li>
                )
            })}
        </ul>
    )
}
