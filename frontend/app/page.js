'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useRequireAuth } from '@/lib/auth'
import { resizeImage } from '@/lib/image'
import { calculateEndDateFromWorkdays, formatWorkdayEstimate, MAX_WORKDAY_DURATION } from '@/lib/workdays'
import { useUI } from '@/components/UIProvider'
import Header from '@/components/Header'
import LoadingScreen from '@/components/LoadingScreen'
import Modal from '@/components/Modal'
import WorkspaceSection from '@/components/WorkspaceSection'
import WorkspaceIcon from '@/components/WorkspaceIcon'

const WORKSPACE_ICON_OPTIONS = [
    { value: 'layer-group', label: 'Ümumi layihə' },
    { value: 'laptop-code', label: 'Proqram təminatı' },
    { value: 'bullhorn', label: 'Marketinq' },
    { value: 'pen-ruler', label: 'Dizayn' },
    { value: 'graduation-cap', label: 'Təhsil' },
    { value: 'hospital', label: 'Səhiyyə' },
    { value: 'coins', label: 'Maliyyə' },
    { value: 'cart-shopping', label: 'Ticarət və e-ticarət' },
    { value: 'utensils', label: 'Qida və restoran' },
    { value: 'plane', label: 'Səyahət və turizm' },
    { value: 'dumbbell', label: 'İdman' },
    { value: 'flask', label: 'Tədqiqat və elm' },
    { value: 'film', label: 'Media və video' },
    { value: 'house', label: 'Daşınmaz əmlak' },
    { value: 'truck', label: 'Logistika' },
    { value: 'industry', label: 'İstehsalat' },
    { value: 'seedling', label: 'Kənd təsərrüfatı' },
    { value: 'scale-balanced', label: 'Hüquq' },
    { value: 'people-group', label: 'İcma və komanda' },
    { value: 'calendar-check', label: 'Tədbirlər' },
    { value: 'chart-line', label: 'Analitika' },
    { value: 'leaf', label: 'Ekologiya' },
    { value: 'briefcase', label: 'Biznes' },
    { value: 'rocket', label: 'Startap' }
]

const EMPTY_WORKSPACE_FORM = {
    name: '',
    description: '',
    goal: '',
    category: '',
    start_date: '',
    end_date: '',
    icon: 'layer-group',
    icon_image: ''
}

export default function HomePage() {
    const user = useRequireAuth()
    const { toast } = useUI()
    const workspaceIconInput = useRef(null)
    const [workspaces, setWorkspaces] = useState(null)
    const [workspaceForm, setWorkspaceForm] = useState(EMPTY_WORKSPACE_FORM)
    const [workdayDuration, setWorkdayDuration] = useState('')
    const [loadError, setLoadError] = useState('')
    const [creating, setCreating] = useState(false)
    const [createModalOpen, setCreateModalOpen] = useState(false)

    async function pickWorkspacePhoto(e) {
        const file = e.target.files && e.target.files[0]
        e.target.value = ''
        if (!file) return
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            toast('Yalnız JPEG, PNG və ya WEBP şəkli seç', 'error')
            return
        }
        if (file.size > 5 * 1024 * 1024) {
            toast('Şəkil 5 MB-dan kiçik olmalıdır', 'error')
            return
        }
        try {
            const iconImage = await resizeImage(file)
            setWorkspaceForm(current => ({ ...current, icon_image: iconImage }))
        } catch (err) {
            toast(err.message, 'error')
        }
    }

    function chooseWorkspaceIcon(icon) {
        setWorkspaceForm(current => ({ ...current, icon, icon_image: '' }))
    }

    const loadWorkspaces = useCallback(async () => {
        try {
            const data = await api('/api/workspaces')
            setWorkspaces(data.workspaces)
            setLoadError('')
        } catch (err) {
            setLoadError(err.message)
        }
    }, [])

    useEffect(() => {
        if (!user) return
        loadWorkspaces()
        window.addEventListener('gk-workspaces-changed', loadWorkspaces)
        return () => window.removeEventListener('gk-workspaces-changed', loadWorkspaces)
    }, [user, loadWorkspaces])

    const workdayEstimate = formatWorkdayEstimate(workspaceForm.start_date, workdayDuration)

    async function createWorkspace(e) {
        e.preventDefault()
        const name = workspaceForm.name.trim()
        if (!name || creating) return

        const calculatedEndDate = workdayDuration
            ? calculateEndDateFromWorkdays(workspaceForm.start_date, workdayDuration)
            : workspaceForm.end_date
        if (workdayDuration && !calculatedEndDate) {
            toast('İş günlərinin sayını hesablamaq üçün başlama tarixini və düzgün müddəti daxil et', 'error')
            return
        }

        setCreating(true)
        try {
            await api('/api/workspaces', {
                method: 'POST',
                body: {
                    ...workspaceForm,
                    name,
                    description: workspaceForm.description.trim(),
                    goal: workspaceForm.goal.trim(),
                    category: workspaceForm.category.trim(),
                    start_date: workspaceForm.start_date || null,
                    end_date: calculatedEndDate || null
                }
            })
            setWorkspaceForm(EMPTY_WORKSPACE_FORM)
            setWorkdayDuration('')
            setCreateModalOpen(false)
            await loadWorkspaces()
            toast('İş sahəsi yaradıldı', 'success')
        } catch (err) {
            toast(err.message, 'error')
        } finally {
            setCreating(false)
        }
    }

    if (!user) return <LoadingScreen />

    return (
        <div className="container">
            <Header user={user} />

            <div className="board-bar">
                <h2>İş sahələri</h2>
                <button className="btn" type="button" onClick={() => setCreateModalOpen(true)}>
                <i className="fa-solid fa-plus"></i> İş sahəsi yarat
                </button>
            </div>

            {createModalOpen && (
                <Modal
                    title="Yeni iş sahəsi / layihə"
                    size="wide"
                    onClose={() => { if (!creating) setCreateModalOpen(false) }}
                >
                    <form className="workspace-create-form" onSubmit={createWorkspace}>
                        <p className="hint workspace-create-intro">İş sahəsi yaradın və layihə haqqında əsas məlumatları daxil edin.</p>
                        <div className="field-row">
                            <div className="field">
                                <label htmlFor="workspace-name">İş sahəsinin adı</label>
                                <input
                                    id="workspace-name"
                                    className="input"
                                    value={workspaceForm.name}
                                    onChange={e => setWorkspaceForm({ ...workspaceForm, name: e.target.value })}
                                    maxLength={100}
                                    autoFocus
                                    required
                                />
                            </div>
                            <div className="field">
                                <label htmlFor="workspace-category">Kateqoriya</label>
                                <input
                                    id="workspace-category"
                                    className="input"
                                    value={workspaceForm.category}
                                    onChange={e => setWorkspaceForm({ ...workspaceForm, category: e.target.value })}
                                    maxLength={60}
                                    placeholder="Məs: Təhsil, IT"
                                />
                            </div>
                        </div>
                        <div className="workspace-icon-field">
                            <div className="workspace-icon-field-head">
                                <div>
                                    <strong className="workspace-icon-field-title">İş sahəsinin ikonu</strong>
                                    <p className="hint">Hazır ikon seç və ya öz şəklini yüklə.</p>
                                </div>
                                <WorkspaceIcon
                                    large
                                    workspace={{
                                        name: workspaceForm.name || 'İş sahəsi',
                                        icon: workspaceForm.icon,
                                        icon_image: workspaceForm.icon_image
                                    }}
                                />
                            </div>
                            <div className="workspace-icon-options" role="group" aria-label="İş sahəsinin ikonunu seç">
                                {WORKSPACE_ICON_OPTIONS.map(option => (
                                    <button
                                        key={option.value}
                                        className={`workspace-icon-option${!workspaceForm.icon_image && workspaceForm.icon === option.value ? ' active' : ''}`}
                                        type="button"
                                        title={option.label}
                                        aria-label={option.label}
                                        aria-pressed={!workspaceForm.icon_image && workspaceForm.icon === option.value}
                                        disabled={creating}
                                        onClick={() => chooseWorkspaceIcon(option.value)}
                                    >
                                        <i className={`fa-solid fa-${option.value}`} aria-hidden="true"></i>
                                    </button>
                                ))}
                            </div>
                            <div className="workspace-icon-photo-actions">
                                <button
                                    className="btn-cancel btn-small"
                                    type="button"
                                    disabled={creating}
                                    onClick={() => workspaceIconInput.current?.click()}
                                >
                                    <i className="fa-solid fa-camera"></i> Şəkil yüklə
                                </button>
                                {workspaceForm.icon_image && (
                                    <button
                                        className="btn-cancel btn-small"
                                        type="button"
                                        disabled={creating}
                                        onClick={() => setWorkspaceForm(current => ({ ...current, icon_image: '' }))}
                                    >
                                        Şəkli sil
                                    </button>
                                )}
                                <input
                                    ref={workspaceIconInput}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    hidden
                                    onChange={pickWorkspacePhoto}
                                />
                                <span className="hint">Şəkil 256 × 256 ölçüyə uyğunlaşdırılır.</span>
                            </div>
                        </div>
                        <div className="field">
                            <label htmlFor="workspace-description">Layihənin təsviri</label>
                            <textarea
                                id="workspace-description"
                                className="input"
                                rows={3}
                                value={workspaceForm.description}
                                onChange={e => setWorkspaceForm({ ...workspaceForm, description: e.target.value })}
                                maxLength={2000}
                                placeholder="Layihə haqqında qısa məlumat"
                            />
                        </div>
                        <div className="field">
                            <label htmlFor="workspace-goal">Layihənin məqsədi</label>
                            <textarea
                                id="workspace-goal"
                                className="input"
                                rows={2}
                                value={workspaceForm.goal}
                                onChange={e => setWorkspaceForm({ ...workspaceForm, goal: e.target.value })}
                                maxLength={2000}
                                placeholder="Layihənin əsas məqsədi"
                            />
                        </div>
                        <div className="field-row">
                            <div className="field">
                                <label htmlFor="workspace-start-date">Başlama tarixi</label>
                                <input
                                    id="workspace-start-date"
                                    className="input"
                                    type="date"
                                    value={workspaceForm.start_date}
                                    max={!workdayDuration ? workspaceForm.end_date || undefined : undefined}
                                    onChange={e => {
                                        const startDate = e.target.value
                                        setWorkspaceForm(current => ({
                                            ...current,
                                            start_date: startDate,
                                            end_date: workdayDuration
                                                ? calculateEndDateFromWorkdays(startDate, workdayDuration)
                                                : current.end_date
                                        }))
                                    }}
                                />
                            </div>
                            <div className="field">
                                <label htmlFor="workspace-workday-duration">Müddət (iş günü)</label>
                                <input
                                    id="workspace-workday-duration"
                                    className="input"
                                    type="number"
                                    min="1"
                                    max={MAX_WORKDAY_DURATION}
                                    step="1"
                                    value={workdayDuration}
                                    onChange={e => {
                                        const value = e.target.value
                                        setWorkdayDuration(value)
                                        setWorkspaceForm(current => ({
                                            ...current,
                                            end_date: calculateEndDateFromWorkdays(current.start_date, value)
                                        }))
                                    }}
                                    placeholder="Məs: 65"
                                />
                                {workdayEstimate && <p className="hint">{workdayEstimate}</p>}
                            </div>
                            <div className="field">
                                <label htmlFor="workspace-end-date">Bitmə tarixi</label>
                                <input
                                    id="workspace-end-date"
                                    className="input"
                                    type="date"
                                    value={workspaceForm.end_date}
                                    min={workspaceForm.start_date || undefined}
                                    readOnly={Boolean(workdayDuration)}
                                    onChange={e => {
                                        setWorkdayDuration('')
                                        setWorkspaceForm(current => ({ ...current, end_date: e.target.value }))
                                    }}
                                />
                            </div>
                        </div>
                        <p className="hint">Daxil etdiyin iş günü sayı dəyişmir; şənbə, bazar, rəsmi bayramlar və onlara görə köçürülən istirahət günləri son tarixə əlavə edilərək hesablanır. Ay ekvivalenti də bu tam təqvim müddətinə əsaslanır. Ramazan və Qurban tarixləri hicri təqvimlə hesablanır.</p>
                        <div className="modal-actions">
                            <button
                                className="btn-cancel"
                                type="button"
                                disabled={creating}
                                onClick={() => setCreateModalOpen(false)}
                            >
                                Ləğv et
                            </button>
                            <button className="btn" type="submit" disabled={creating}>
                                {creating ? 'Yaradılır...' : 'İş sahəsi yarat'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {loadError && (
                <div className="error-box">
                    {loadError}{' '}
                    <button className="link-btn" onClick={loadWorkspaces} type="button">Yenidən cəhd et</button>
                </div>
            )}

            {workspaces === null && !loadError && <LoadingScreen text="İş sahələri yüklənir..." />}
            {workspaces && workspaces.length === 0 && (
                <div className="glass-panel center-panel">
                    <i className="fa-solid fa-layer-group big-icon"></i>
                    <p>Hələ iş sahəsi yoxdur. Başlamaq üçün birini yarat.</p>
                </div>
            )}
            {workspaces && workspaces.map(workspace => (
                <WorkspaceSection
                    key={workspace.id}
                    workspace={workspace}
                    user={user}
                    onChange={loadWorkspaces}
                />
            ))}
        </div>
    )
}
