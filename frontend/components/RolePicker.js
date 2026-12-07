'use client'
import { useEffect, useRef } from 'react'
import { ROLE_LABELS } from '@/lib/permissions'

export default function RolePicker({ id, value, options, onChange, disabled = false }) {
    const pickerRef = useRef(null)

    useEffect(() => {
        function handleOutsideClick(event) {
            const picker = pickerRef.current
            if (picker && picker.open && !picker.contains(event.target)) picker.open = false
        }

        document.addEventListener('mousedown', handleOutsideClick)
        return () => document.removeEventListener('mousedown', handleOutsideClick)
    }, [])

    function choose(role) {
        onChange(role)
        if (pickerRef.current) pickerRef.current.open = false
    }

    return (
        <details ref={pickerRef} className="job-title-picker role-picker">
            <summary id={id} className="input job-title-picker-trigger" aria-label="Rol seç">
                <span>{ROLE_LABELS[value]}</span>
                <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
            </summary>
            <div className="job-title-picker-menu" role="listbox" aria-label="Rollar">
                {options.map(role => (
                    <button
                        key={role}
                        className="job-title-picker-option role-picker-option"
                        type="button"
                        role="option"
                        aria-selected={value === role}
                        disabled={disabled}
                        onClick={() => choose(role)}
                    >
                        <span>{ROLE_LABELS[role]}</span>
                        {value === role && <i className="fa-solid fa-check" aria-hidden="true"></i>}
                    </button>
                ))}
            </div>
        </details>
    )
}
