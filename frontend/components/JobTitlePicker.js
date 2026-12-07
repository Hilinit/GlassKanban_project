'use client'
import { useEffect, useRef, useState } from 'react'

export default function JobTitlePicker({ id, options = [], value = [], onChange, disabled = false }) {
    const pickerRef = useRef(null)
    const [customTitle, setCustomTitle] = useState('')
    const availableTitles = [...new Set([...options, ...value])]

    useEffect(() => {
        function handleOutsideClick(event) {
            const picker = pickerRef.current
            if (picker && picker.open && !picker.contains(event.target)) picker.open = false
        }

        document.addEventListener('mousedown', handleOutsideClick)
        return () => document.removeEventListener('mousedown', handleOutsideClick)
    }, [])

    function toggleTitle(title) {
        onChange(value.includes(title)
            ? value.filter(item => item !== title)
            : [...value, title])
    }

    function addCustomTitle() {
        const title = customTitle.trim()
        if (!title) return
        if (!value.some(item => item.toLocaleLowerCase() === title.toLocaleLowerCase())) {
            onChange([...value, title])
        }
        setCustomTitle('')
    }

    return (
        <details ref={pickerRef} className="job-title-picker">
            <summary id={id} className="input job-title-picker-trigger" aria-label="Vəzifələri seç" title={value.join(', ')}>
                <span>{value.length ? value.join(', ') : 'Vəzifə seçilməyib'}</span>
                <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
            </summary>
            <div className="job-title-picker-menu" role="group" aria-label="Vəzifələr">
                {availableTitles.map(title => (
                    <label className="job-title-picker-option" key={title}>
                        <input
                            type="checkbox"
                            checked={value.includes(title)}
                            disabled={disabled}
                            onChange={() => toggleTitle(title)}
                        />
                        <span>{title}</span>
                    </label>
                ))}
                <div className="job-title-picker-custom">
                    <input
                        className="input"
                        value={customTitle}
                        maxLength={80}
                        disabled={disabled}
                        placeholder="Fərdi vəzifə"
                        aria-label="Fərdi vəzifə"
                        onChange={event => setCustomTitle(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === 'Enter') {
                                event.preventDefault()
                                addCustomTitle()
                            }
                        }}
                    />
                    <button className="btn-cancel btn-small" type="button" disabled={disabled} onClick={addCustomTitle}>
                        Əlavə et
                    </button>
                </div>
            </div>
        </details>
    )
}