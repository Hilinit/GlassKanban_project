'use client'
import { useEffect, useRef } from 'react'

export default function DropdownPicker({
    id,
    value,
    options = [],
    onChange,
    disabled = false,
    placeholder = 'Seçin',
    ariaLabel = 'Seçim',
    className = '',
}) {
    const pickerRef = useRef(null)
    const selected = options.find(option => String(option.value) === String(value))

    useEffect(() => {
        function handleOutsideClick(event) {
            const picker = pickerRef.current
            if (picker && picker.open && !picker.contains(event.target)) picker.open = false
        }

        document.addEventListener('mousedown', handleOutsideClick)
        return () => document.removeEventListener('mousedown', handleOutsideClick)
    }, [])

    function choose(optionValue) {
        onChange(optionValue)
        if (pickerRef.current) pickerRef.current.open = false
    }

    return (
        <details ref={pickerRef} className={`dropdown-picker ${className}`.trim()}>
            <summary
                id={id}
                className="input dropdown-picker-trigger"
                aria-label={ariaLabel}
                aria-disabled={disabled}
                onClick={event => {
                    if (disabled) event.preventDefault()
                }}
            >
                <span>{selected ? selected.label : placeholder}</span>
                <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
            </summary>
            <div className="dropdown-picker-menu" role="listbox" aria-label={ariaLabel}>
                {options.map(option => (
                    <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={String(option.value) === String(value)}
                        className="dropdown-picker-option"
                        disabled={disabled}
                        onClick={() => choose(option.value)}
                    >
                        <span>{option.label}</span>
                        {String(option.value) === String(value) && (
                            <i className="fa-solid fa-check" aria-hidden="true"></i>
                        )}
                    </button>
                ))}
            </div>
        </details>
    )
}
