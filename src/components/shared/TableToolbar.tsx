"use client";

import React, { useState, useRef, useEffect } from 'react';
import styles from './TableToolbar.module.css';
import { sanitizeInput } from '@/utils/sanitization';

interface TableToolbarProps {
    searchPlaceholder?: string;
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    /** Filter controls (e.g. FilterChips, select dropdowns) shown inline on desktop and collapsed into a filter button on mobile. */
    filters?: React.ReactNode;
    /** Optional override for mobile filter panel (<= 768px) when desktop places status chips in the tab row instead of the toolbar. */
    mobileFilters?: React.ReactNode;
    /** Number of active non-default filters, shown as a badge on the mobile filter icon. */
    activeFilterCount?: number;
    children?: React.ReactNode; // Primary action buttons (e.g. + Create) or legacy inline items
    className?: string;
}

/**
 * Standardized Toolbar for tables, providing a consistent layout for search, filters, and actions.
 * On mobile (< 768px), `filters` collapse into a compact filter toggle button beside the search bar
 * while `children` (such as Create buttons) remain directly accessible.
 */
const TableToolbar: React.FC<TableToolbarProps> = ({
    searchPlaceholder = "Search...",
    searchValue,
    onSearchChange,
    filters,
    mobileFilters,
    activeFilterCount = 0,
    children,
    className = ''
}) => {
    const effectiveMobileFilters = mobileFilters ?? filters;
    const [filtersOpen, setFiltersOpen] = useState(false);
    const toolbarRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!filtersOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
                setFiltersOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setFiltersOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [filtersOpen]);

    return (
        <div className={`${styles.toolbar} ${className}`} ref={toolbarRef}>
            {onSearchChange && searchValue !== undefined && (
                <div className={styles.searchRow}>
                    <div className={styles.searchContainer}>
                        <svg className={styles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <circle cx="11" cy="11" r="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <input
                            type="text"
                            placeholder={searchPlaceholder}
                            className={styles.searchInput}
                            value={searchValue}
                            onChange={(e) => onSearchChange(sanitizeInput(e.target.value))}
                        />
                    </div>

                    {effectiveMobileFilters && (
                        <button
                            type="button"
                            className={`${styles.mobileFilterBtn} ${filtersOpen || activeFilterCount > 0 ? styles.mobileFilterBtnActive : ''}`}
                            onClick={() => setFiltersOpen((prev) => !prev)}
                            aria-label="Toggle filters"
                            aria-expanded={filtersOpen}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                            </svg>
                            {activeFilterCount > 0 && (
                                <span className={styles.filterBadge}>{activeFilterCount}</span>
                            )}
                        </button>
                    )}
                </div>
            )}

            {!onSearchChange && effectiveMobileFilters && (
                <div className={styles.mobileStandaloneFilterRow}>
                    <button
                        type="button"
                        className={`${styles.mobileFilterBtn} ${filtersOpen || activeFilterCount > 0 ? styles.mobileFilterBtnActive : ''}`}
                        onClick={() => setFiltersOpen((prev) => !prev)}
                        aria-label="Toggle filters"
                        aria-expanded={filtersOpen}
                    >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                        </svg>
                        {activeFilterCount > 0 && (
                            <span className={styles.filterBadge}>{activeFilterCount}</span>
                        )}
                    </button>
                </div>
            )}

            {effectiveMobileFilters && filtersOpen && (
                <div className={styles.mobileFiltersPanel}>
                    {effectiveMobileFilters}
                </div>
            )}

            {(filters || children) && (
                <div className={styles.filtersContainer}>
                    {filters && <div className={styles.desktopFilters}>{filters}</div>}
                    {children}
                </div>
            )}
        </div>
    );
};

export default TableToolbar;
