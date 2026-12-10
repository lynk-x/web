"use client";

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import Navbar from '@/components/public/nav/Navbar';
import {
    subscribeMobileHeaderAction,
    getMobileHeaderActionSnapshot,
    getMobileHeaderActionServerSnapshot,
} from './mobileHeaderActionStore';
import type { HeaderAction } from './PageHeader';
import styles from './MobileTopBar.module.css';

interface MobileTopBarProps {
    menuOpen?: boolean;
    onToggleMenu?: () => void;
}

function getActionIcon(action: HeaderAction) {
    if (action.icon) return action.icon;
    const lower = action.label.toLowerCase();
    if (lower.includes('create') || lower.includes('add') || lower.includes('new') || lower.includes('+')) {
        return (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
        );
    }
    if (lower.includes('report') || lower.includes('export') || lower.includes('generate') || lower.includes('download')) {
        return (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
        );
    }
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="1" />
            <circle cx="12" cy="5" r="1" />
            <circle cx="12" cy="19" r="1" />
        </svg>
    );
}

/**
 * Phone appbar (< 640px) reusing the public `Navbar` (left menu icon, centered combined logo)
 * with an optional right-side primary action icon driven by `PageHeader`.
 */
const MobileTopBar = ({ menuOpen = false, onToggleMenu }: MobileTopBarProps) => {
    const { user } = useAuth();
    const isUnverified = user && !user.email_confirmed_at;
    const primaryAction = useSyncExternalStore(
        subscribeMobileHeaderAction,
        getMobileHeaderActionSnapshot,
        getMobileHeaderActionServerSnapshot,
    );

    const rightSlot = primaryAction ? (
        primaryAction.href && !primaryAction.onClick ? (
            <Link
                href={primaryAction.href}
                className={styles.actionBtn}
                aria-label={primaryAction.label}
                title={primaryAction.label}
            >
                {getActionIcon(primaryAction)}
            </Link>
        ) : (
            <button
                type={primaryAction.type || 'button'}
                form={primaryAction.formId}
                className={styles.actionBtn}
                onClick={primaryAction.onClick ? (e) => primaryAction.onClick!(e) : undefined}
                disabled={primaryAction.isLoading || primaryAction.disabled}
                aria-label={primaryAction.label}
                title={primaryAction.label}
            >
                {getActionIcon(primaryAction)}
            </button>
        )
    ) : null;

    return (
        <div className={styles.bar}>
            {isUnverified && (
                <div className={styles.verify}>Verify your email to unlock all features</div>
            )}
            <Navbar
                sticky
                hideCart
                menuOpen={menuOpen}
                onMenuClick={() => onToggleMenu?.()}
                rightSlot={rightSlot}
            />
        </div>
    );
};

export default MobileTopBar;
