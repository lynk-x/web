"use client";

import React, { useState, useRef, useEffect } from 'react';
import styles from './MultiSelectDropdown.module.css';

export interface MultiSelectOption {
    value: string;
    label: string;
}

interface MultiSelectDropdownProps {
    /** Prefix label shown when multiple options are selected (e.g. "Status"). */
    label?: string;
    options: MultiSelectOption[];
    /** Selected option values; an empty array represents "All". */
    selectedValues: string[];
    onChange: (values: string[]) => void;
    /** Label shown when no specific values are selected. */
    allLabel?: string;
    /** Allow selecting multiple values simultaneously (use only when filtering the full dataset). Defaults to false. */
    multiple?: boolean;
    /** Hide on mobile (<= 768px) when rendered in a desktop tab row and duplicated inside TableToolbar mobileFilters. */
    desktopOnly?: boolean;
}

/**
 * Responsive status/category filter: renders 1-click choice chips on tablet/desktop (> 768px)
 * and a compact dropdown on mobile (<= 768px).
 */
export default function MultiSelectDropdown({
    label = 'Status',
    options,
    selectedValues,
    onChange,
    allLabel = 'All Statuses',
    multiple = false,
    desktopOnly = false,
}: MultiSelectDropdownProps) {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const filteredOptions = options.filter((opt) => opt.value !== 'all');

    useEffect(() => {
        if (!isOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const toggleValue = (value: string, closeOnSingle = false) => {
        if (!multiple) {
            onChange(selectedValues.includes(value) ? [] : [value]);
            if (closeOnSingle) setIsOpen(false);
            return;
        }
        if (selectedValues.includes(value)) {
            onChange(selectedValues.filter((v) => v !== value));
        } else {
            onChange([...selectedValues, value]);
        }
    };

    const summaryText =
        selectedValues.length === 0
            ? allLabel
            : selectedValues.length === 1
                ? filteredOptions.find((o) => o.value === selectedValues[0])?.label || selectedValues[0]
                : `${label}: ${selectedValues.length} selected`;

    return (
        <div
            className={`${styles.container} ${desktopOnly ? styles.desktopOnly : ''}`}
            ref={containerRef}
        >
            {/* Tablet & Desktop (> 768px): 1-click choice chips */}
            <div className={styles.desktopChips} role="group" aria-label={label}>
                <button
                    type="button"
                    aria-pressed={selectedValues.length === 0}
                    className={`chip-base ${selectedValues.length === 0 ? 'chip-active' : ''}`}
                    onClick={() => onChange([])}
                >
                    {allLabel}
                </button>
                {filteredOptions.map((opt) => {
                    const checked = selectedValues.includes(opt.value);
                    return (
                        <button
                            key={opt.value}
                            type="button"
                            aria-pressed={checked}
                            className={`chip-base ${checked ? 'chip-active' : ''}`}
                            onClick={() => toggleValue(opt.value)}
                        >
                            {opt.label}
                        </button>
                    );
                })}
            </div>

            {/* Mobile (<= 768px): compact multi-select dropdown */}
            <div className={styles.mobileDropdown}>
                <button
                    type="button"
                    className={`${styles.trigger} ${selectedValues.length > 0 ? styles.triggerActive : ''}`}
                    onClick={() => setIsOpen((prev) => !prev)}
                    aria-expanded={isOpen}
                    aria-haspopup="listbox"
                >
                    <span className={styles.triggerText}>{summaryText}</span>
                    <svg
                        className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`}
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    >
                        <polyline points="6 9 12 15 18 9" />
                    </svg>
                </button>

                {isOpen && (
                    <div className={styles.menu} role="listbox" aria-multiselectable={multiple}>
                        <button
                            type="button"
                            role="option"
                            aria-selected={selectedValues.length === 0}
                            className={`${styles.option} ${selectedValues.length === 0 ? styles.optionSelected : ''}`}
                            onClick={() => {
                                onChange([]);
                                if (!multiple) setIsOpen(false);
                            }}
                        >
                            <span className={`${styles.checkbox} ${selectedValues.length === 0 ? styles.checkboxChecked : ''}`}>
                                {selectedValues.length === 0 && (
                                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                        <polyline points="20 6 9 17 4 12" />
                                    </svg>
                                )}
                            </span>
                            <span>{allLabel}</span>
                        </button>

                        <div className={styles.divider} />

                        {filteredOptions.map((opt) => {
                            const checked = selectedValues.includes(opt.value);
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="option"
                                    aria-selected={checked}
                                    className={`${styles.option} ${checked ? styles.optionSelected : ''}`}
                                    onClick={() => toggleValue(opt.value, true)}
                                >
                                    <span className={`${styles.checkbox} ${checked ? styles.checkboxChecked : ''}`}>
                                        {checked && (
                                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                                <polyline points="20 6 9 17 4 12" />
                                            </svg>
                                        )}
                                    </span>
                                    <span>{opt.label}</span>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
