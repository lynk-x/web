"use client";

import { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import Navbar from '@/components/public/nav/Navbar';
import {
    subscribeMobileHeaderActions,
    getMobileHeaderActionsSnapshot,
    getMobileHeaderActionsServerSnapshot,
} from './mobileHeaderActionStore';
import type { HeaderAction } from './PageHeader';
import styles from './MobileTopBar.module.css';

interface MobileTopBarProps {
    menuOpen?: boolean;
    onToggleMenu?: () => void;
}

const isCreateLike = (label: string) => {
    const lower = label.toLowerCase();
    return lower.includes('create') || lower.includes('add') || lower.includes('new') || lower.includes('host') || lower.includes('+');
};

function PlusIcon() {
    return (
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
    );
}

function MoreIcon() {
    return (
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="1" />
            <circle cx="12" cy="5" r="1" />
            <circle cx="12" cy="19" r="1" />
        </svg>
    );
}

function DownloadIcon() {
    return (
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
    );
}

function EditIcon() {
    return (
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
        </svg>
    );
}

function getActionIcon(action: HeaderAction) {
    if (action.mobileIcon === 'add') return <PlusIcon />;
    if (action.mobileIcon === 'download') return <DownloadIcon />;
    if (action.mobileIcon === 'edit') return <EditIcon />;
    if (action.mobileIcon === 'more') return <MoreIcon />;
    if (action.icon) return action.icon;
    const lower = action.label.toLowerCase();
    if (isCreateLike(action.label)) return <PlusIcon />;
    if (lower.includes('report') || lower.includes('export') || lower.includes('generate') || lower.includes('download')) {
        return <DownloadIcon />;
    }
    return <MoreIcon />;
}

/**
 * Phone appbar (< 640px) reusing the public `Navbar` (left menu icon, centered combined logo)
 * with an optional right-side action icon (direct trigger for 1 action, dropdown for 2+ actions).
 */
const MobileTopBar = ({ menuOpen = false, onToggleMenu }: MobileTopBarProps) => {
    const pathname = usePathname();
    const { user } = useAuth();
    const [menuDropdownOpen, setMenuDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const isUnverified = user && !user.email_confirmed_at;
    const actions = useSyncExternalStore(
        subscribeMobileHeaderActions,
        getMobileHeaderActionsSnapshot,
        getMobileHeaderActionsServerSnapshot,
    );

    useEffect(() => {
        setMenuDropdownOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!menuDropdownOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setMenuDropdownOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setMenuDropdownOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [menuDropdownOpen]);

    let rightSlot: React.ReactNode = null;

    if (actions.length === 1) {
        const single = actions[0];
        rightSlot = single.href && !single.onClick ? (
            <Link
                href={single.href}
                className={styles.actionBtn}
                aria-label={single.label}
                title={single.label}
            >
                {getActionIcon(single)}
            </Link>
        ) : (
            <button
                type={single.type || 'button'}
                form={single.formId}
                className={styles.actionBtn}
                onClick={single.onClick ? (e) => single.onClick!(e) : undefined}
                disabled={single.isLoading || single.disabled}
                aria-label={single.label}
                title={single.label}
            >
                {getActionIcon(single)}
            </button>
        );
    } else if (actions.length >= 2) {
        const allCreateLike = actions.every((a) => isCreateLike(a.label));
        rightSlot = (
            <div className={styles.actionMenuWrapper} ref={dropdownRef}>
                <button
                    type="button"
                    className={styles.actionBtn}
                    onClick={() => setMenuDropdownOpen((prev) => !prev)}
                    aria-label={allCreateLike ? 'Create actions' : 'Page actions'}
                    aria-expanded={menuDropdownOpen}
                >
                    {allCreateLike ? <PlusIcon /> : <MoreIcon />}
                </button>
                {menuDropdownOpen && (
                    <div className={styles.actionDropdown} role="menu">
                        {actions.map((action, idx) =>
                            action.href && !action.onClick ? (
                                <Link
                                    key={idx}
                                    href={action.href}
                                    className={styles.actionMenuItem}
                                    role="menuitem"
                                    onClick={() => setMenuDropdownOpen(false)}
                                >
                                    {action.icon && <span className={styles.actionMenuIcon}>{action.icon}</span>}
                                    <span>{action.label}</span>
                                </Link>
                            ) : (
                                <button
                                    key={idx}
                                    type={action.type || 'button'}
                                    form={action.formId}
                                    className={styles.actionMenuItem}
                                    role="menuitem"
                                    disabled={action.isLoading || action.disabled}
                                    onClick={(e) => {
                                        action.onClick?.(e);
                                        setMenuDropdownOpen(false);
                                    }}
                                >
                                    {action.icon && <span className={styles.actionMenuIcon}>{action.icon}</span>}
                                    <span>{action.label}</span>
                                </button>
                            )
                        )}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className={styles.bar}>
            {isUnverified && (
                <div className={styles.verify}>Verify your email to unlock all features</div>
            )}
            <Navbar
                sticky
                hideCart
                menuOpen={menuOpen}
                onMenuClick={() => {
                    setMenuDropdownOpen(false);
                    onToggleMenu?.();
                }}
                rightSlot={rightSlot}
            />
        </div>
    );
};

export default MobileTopBar;
