'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import DropdownPicker from '@/components/DropdownPicker'

// İş sahəsi dəyişdirici: yalnız aktiv üzv olduğum iş sahələri. Seçiləndə həmin iş sahəsinin səhifəsinə keçir
// (eyni bölmədə qalır: Lövhələr, Komanda və ya Layihə haqqında).
export default function WorkspaceSwitcher({ currentId, tab }) {
    const router = useRouter()
    const [workspaces, setWorkspaces] = useState([])

    useEffect(() => {
        let active = true
        function load() {
            api('/api/workspaces')
                .then(data => { if (active) setWorkspaces(data.workspaces) })
                .catch(() => {})
        }
        load()
        window.addEventListener('gk-memberships-changed', load)
        window.addEventListener('gk-workspaces-changed', load)
        return () => {
            active = false
            window.removeEventListener('gk-memberships-changed', load)
            window.removeEventListener('gk-workspaces-changed', load)
        }
    }, [])

    if (workspaces.length === 0) return null

    return (
        <div className="switcher">
            <i className="fa-solid fa-layer-group"></i>
            <DropdownPicker
                className="switcher-picker"
                value={currentId}
                options={workspaces.map(w => ({ value: w.id, label: w.name }))}
                onChange={value => router.push(`/workspace/${value}${tab === 'team' ? '/team' : tab === 'about' ? '/about' : ''}`)}
                ariaLabel="İş sahəsi seç"
            />
        </div>
    )
}
