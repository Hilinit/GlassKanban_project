'use client'
import { useState } from 'react'
import { api } from '@/lib/api'
import Modal from '@/components/Modal'
import { useUI } from '@/components/UIProvider'
import Avatar from '@/components/Avatar'
import JobTitlePicker from '@/components/JobTitlePicker'
import RolePicker from '@/components/RolePicker'
import DropdownPicker from '@/components/DropdownPicker'
import { JOB_TITLES, PERMISSION_LIST, ROLE_DEFAULTS, ROLE_HINTS, ROLE_LABELS } from '@/lib/permissions'

// Üzvü redaktə et: vəzifə, rol və fərdi icazələr (toggle)
// me = mənim rolum/icazələrim (backend /team cavabından), member = redaktə olunan üzv
export default function MemberEditModal({ workspaceId, member, me, members = [], jobTitles, onClose, onSaved }) {
    const { toast } = useUI()

    const canTitle = me.permissions.edit_member_titles
    const isSelf = member.user_id === me.user_id
    // rol və icazələri yalnız manage_permissions olan, owner/özü olmayan üzvlər üçün dəyişmək olar
    const canAccess = me.permissions.manage_permissions && (member.role !== 'owner' || me.role === 'owner') && !!member.permissions
    const canEditAdmin = member.role !== 'admin' || me.role === 'owner'

    // vəzifə: hazır siyahı + digər üzvlərin fərdi vəzifələri + "fərdi" seçimi
    const knownTitles = [...new Set([...JOB_TITLES, ...jobTitles])]
    const [selectedJobTitles, setSelectedJobTitles] = useState(
        member.job_titles || (member.job_title ? [member.job_title] : [])
    )
    const [role, setRole] = useState(member.role)
    const [perms, setPerms] = useState(member.permissions ? { ...member.permissions } : {})
    const [successorId, setSuccessorId] = useState('')
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)

    const originalJobTitles = member.job_titles || (member.job_title ? [member.job_title] : [])
    const jobTitlesChanged = JSON.stringify([...selectedJobTitles].sort()) !== JSON.stringify([...originalJobTitles].sort())
    const roleChanged = role !== member.role

    async function save(e) {
        e.preventDefault()
        setError('')
        setSaving(true)
        try {
            if (canAccess && (roleChanged || JSON.stringify(perms) !== JSON.stringify(member.permissions))) {
                await api(`/api/workspaces/${workspaceId}/members/${member.user_id}`, {
                    method: 'PATCH',
                    body: {
                        ...(roleChanged ? { role } : {}),
                        ...(isSelf && roleChanged && role !== 'owner' ? { owner_successor_id: Number(successorId) } : {}),
                        ...(!isSelf ? { permissions: perms } : {})
                    }
                })
            }
            if (canTitle && jobTitlesChanged) {
                await api(`/api/workspaces/${workspaceId}/members/${member.user_id}`, {
                    method: 'PATCH',
                    body: { job_titles: selectedJobTitles }
                })
            }
            toast('Üzv məlumatları yadda saxlanıldı', 'success')
            onSaved()
            onClose()
        } catch (err) {
            setError(err.message)
            setSaving(false)
            onSaved() // qismən yadda saxlanılıbsa, siyahı yenilənsin
        }
    }

    return (
        <Modal title={isSelf && member.role === 'owner' ? 'Sahibliyi və rolunu dəyiş' : 'Üzvü redaktə et'} onClose={onClose}>
            <form onSubmit={save}>
                <div className="member-row member-row-plain">
                    <Avatar user={member} />
                    <div className="member-info">
                        <div className="member-name">{member.name}</div>
                        <div className="member-email">{member.email}</div>
                    </div>
                </div>

                {canTitle && (
                    <div className="field">
                        <label>Vəzifələr</label>
                        <JobTitlePicker
                            options={knownTitles}
                            value={selectedJobTitles}
                            onChange={setSelectedJobTitles}
                            disabled={saving}
                        />
                        <p className="hint">Vəzifələr sadəcə başlıqlardır, icazələrə təsir etmir.</p>
                    </div>
                )}

                {canAccess && canEditAdmin && (
                    <>
                        <div className="field">
                            <label>Rol</label>
                            <RolePicker
                                value={role}
                                options={me.role === 'owner'
                                    ? (isSelf
                                        ? ['owner', 'admin', 'member', 'viewer']
                                        : ['admin', 'member', 'viewer'])
                                    : ['admin', 'member', 'viewer']
                                        .filter(r => r !== 'admin' || member.role === 'admin')}
                                onChange={nextRole => {
                                    setRole(nextRole)
                                    setPerms({ ...ROLE_DEFAULTS[nextRole] })
                                }}
                            />
                            <p className="hint">{ROLE_HINTS[role]}. Rol dəyişəndə həmin rolun defolt icazələri seçilir.</p>
                            {isSelf && role !== 'owner' && (
                                <div className="field" style={{ marginTop: 12 }}>
                                    <label htmlFor="owner-successor">Sahibliyi kimə vermək istəyirsən?</label>
                                    <DropdownPicker
                                        id="owner-successor"
                                        value={successorId}
                                        placeholder="Üzv seç"
                                        ariaLabel="Yeni sahib"
                                        onChange={setSuccessorId}
                                        options={members
                                            .filter(m => m.status === 'active' && m.user_id !== me.user_id)
                                            .map(m => ({
                                                value: String(m.user_id),
                                                label: `${m.name} — ${ROLE_LABELS[m.role]}`
                                            }))}
                                    />
                                    <p className="hint">Öz rolunu dəyişənə qədər yeni sahib seçilməlidir.</p>
                                </div>
                            )}
                        </div>

                        {!isSelf && (
                            <div className="field">
                                <div className="field-label-row">
                                    <label>Fərdi icazələr</label>
                                    <button
                                        className="link-btn"
                                        type="button"
                                        onClick={() => setPerms({ ...ROLE_DEFAULTS[role] })}
                                    >
                                        Defoltları bərpa et
                                    </button>
                                </div>
                                <div className="toggle-list">
                                    {PERMISSION_LIST.map(p => {
                                        const cannotGrant = !me.permissions[p.key] && !perms[p.key] // özündə olmayanı vermək olmaz
                                        return (
                                            <label className={cannotGrant ? 'permission-toggle-row disabled' : 'permission-toggle-row'} key={p.key}>
                                                <span className="permission-name">{p.label}</span>
                                                <span className="permission-control">
                                                    <input
                                                        type="checkbox"
                                                        checked={!!perms[p.key]}
                                                        disabled={cannotGrant}
                                                        aria-label={`${p.label} icazəsi`}
                                                        onChange={e => setPerms({ ...perms, [p.key]: e.target.checked })}
                                                    />
                                                    <span className="permission-switch" aria-hidden="true"></span>
                                                </span>
                                            </label>
                                        )
                                    })}
                                </div>
                            </div>
                        )}
                    </>
                )}

                {!canTitle && !canAccess && <p className="hint">Bu üzvü dəyişmək üçün icazən yoxdur.</p>}
                {canAccess && !canEditAdmin && <p className="hint">İnzibatçının rolunu və icazələrini yalnız iş sahəsinin sahibi dəyişə bilər.</p>}

                {error && <div className="error-box">{error}</div>}

                <div className="modal-actions">
                    <button type="button" className="btn-cancel" onClick={onClose}>Ləğv et</button>
                    <button type="submit" className="btn" disabled={saving}>{saving ? 'Saxlanılır...' : 'Yadda saxla'}</button>
                </div>
            </form>
        </Modal>
    )
}
