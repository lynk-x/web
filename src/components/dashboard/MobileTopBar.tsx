"use client";

import { useState, useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
    subscribeActiveBulkActions,
    getActiveBulkActionsSnapshot,
    getActiveBulkActionsServerSnapshot,
} from '@/components/shared/mobileBulkActionsStore';
import styles from './MobileTopBar.module.css';

interface MobileTopBarProps {
    menuOpen?: boolean;
    onToggleMenu?: () => void;
}

/**
 * Slim phone appbar (< 640px) providing the left sidebar toggle and right table bulk-actions trigger.
 * Navigation, logo, notifications, and organization switching live in the unified `Sidebar`.
 */
const MobileTopBar = ({ menuOpen = false, onToggleMenu }: MobileTopBarProps) => {
    const pathname = usePathname();
    const { user } = useAuth();
    const [bulkMenuOpen, setBulkMenuOpen] = useState(false);

    const bulkState = useSyncExternalStore(
        subscribeActiveBulkActions,
        getActiveBulkActionsSnapshot,
        getActiveBulkActionsServerSnapshot,
    );

    const isUnverified = user && !user.email_confirmed_at;

    useEffect(() => {
        setBulkMenuOpen(false);
    }, [pathname]);

    return (
        <>
            <header className={styles.bar}>
                {isUnverified && (
                    <div className={styles.verify}>Verify your email to unlock all features</div>
                )}
                <div className={styles.row}>
                    <button
                        type="button"
                        className={styles.menuBtn}
                        onClick={() => {
                            setBulkMenuOpen(false);
                            onToggleMenu?.();
                        }}
                        aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                        aria-expanded={menuOpen}
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            {menuOpen ? (
                                <>
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </>
                            ) : (
                                <>
                                    <line x1="3" y1="6" x2="21" y2="6" />
                                    <line x1="3" y1="12" x2="21" y2="12" />
                                    <line x1="3" y1="18" x2="21" y2="18" />
                                </>
                            )}
                        </svg>
                    </button>

                    <div className={styles.moreSlot}>
                        <button
                            type="button"
                            className={styles.moreBtn}
                            onClick={() => setBulkMenuOpen((prev) => !prev)}
                            aria-label="Table bulk actions"
                            aria-expanded={bulkMenuOpen}
                        >
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="1" />
                                <circle cx="12" cy="5" r="1" />
                                <circle cx="12" cy="19" r="1" />
                            </svg>
                            {bulkState && bulkState.selectedCount > 0 && (
                                <span className={styles.moreBadge}>{bulkState.selectedCount}</span>
                            )}
                        </button>
                    </div>
                </div>
            </header>

            {bulkMenuOpen && (
                <div className={styles.bulkBackdrop} onClick={() => setBulkMenuOpen(false)} role="presentation">
                    <div
                        className={styles.bulkMenu}
                        role="dialog"
                        aria-label="Table bulk actions"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {bulkState && bulkState.selectedCount > 0 ? (
                            <>
                                <div className={styles.bulkHeader}>
                                    <span className={styles.bulkCount}>{bulkState.selectedCount}</span>
                                    <span className={styles.bulkLabel}>{bulkState.itemTypeLabel} selected</span>
                                </div>
                                <div className={styles.bulkActions}>
                                    {bulkState.actions.map((action, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            className={`${styles.bulkActionBtn} ${action.variant ? styles[`bulkVariant_${action.variant}`] ?? '' : ''}`}
                                            onClick={() => {
                                                action.onClick();
                                                setBulkMenuOpen(false);
                                            }}
                                        >
                                            {action.icon && <span className={styles.bulkActionIcon}>{action.icon}</span>}
                                            <span>{action.label}</span>
                                        </button>
                                    ))}
                                    <button
                                        type="button"
                                        className={styles.bulkCancelBtn}
                                        onClick={() => {
                                            bulkState.onCancel();
                                            setBulkMenuOpen(false);
                                        }}
                                    >
                                        Clear selection
                                    </button>
                                </div>
                            </>
                        ) : (
                            <p className={styles.bulkEmpty}>
                                Select one or more rows in a table to run bulk actions.
                            </p>
                        )}
                    </div>
                </div>
            )}
        </>
    );
};

export default MobileTopBar;
