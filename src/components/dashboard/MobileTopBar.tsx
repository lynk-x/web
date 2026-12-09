"use client";

import { useState, useMemo, useEffect, useSyncExternalStore } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useOrganization } from '@/context/OrganizationContext';
import { useAccountPermissions } from '@/hooks/useAccountPermissions';
import { modeFromPathname, navGroups } from './sidebarNav';
import {
    subscribeActiveBulkActions,
    getActiveBulkActionsSnapshot,
    getActiveBulkActionsServerSnapshot,
} from '@/components/shared/mobileBulkActionsStore';
import NotificationBellButton from './NotificationBellButton';
import OrganizationSwitcher from './OrganizationSwitcher';
import styles from './MobileTopBar.module.css';

const MODE_TITLES = {
    events: 'Events Dashboard',
    ads: 'Ads Manager',
    admin: 'Admin Dashboard',
    system: 'System Control',
} as const;

/**
 * Top bar and slide-over navigation menu for all dashboard workspaces below 1024 px.
 *
 * Displays the menu toggle on the left, the centered combined Lynk-X logo, and a bulk-actions menu toggle
 * on the right. The slide-over menu holds the workspace navigation links and places `NotificationBellButton`
 * and `OrganizationSwitcher` in the menu footer, matching the desktop sidebar.
 */
const MobileTopBar = () => {
    const pathname = usePathname();
    const { user } = useAuth();
    const { activeAccount } = useOrganization();
    const { can, loading: permsLoading } = useAccountPermissions(activeAccount?.id);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [bulkMenuOpen, setBulkMenuOpen] = useState(false);

    const bulkState = useSyncExternalStore(
        subscribeActiveBulkActions,
        getActiveBulkActionsSnapshot,
        getActiveBulkActionsServerSnapshot,
    );

    const mode = useMemo(() => modeFromPathname(pathname), [pathname]);
    const isUnverified = user && !user.email_confirmed_at;

    // Close menus automatically on navigation.
    useEffect(() => {
        setDrawerOpen(false);
        setBulkMenuOpen(false);
    }, [pathname]);

    // Hide the Support FAB while the mobile drawer is open.
    useEffect(() => {
        if (drawerOpen) {
            document.body.dataset.mobileDrawerOpen = 'true';
        } else {
            delete document.body.dataset.mobileDrawerOpen;
        }
        return () => {
            delete document.body.dataset.mobileDrawerOpen;
        };
    }, [drawerOpen]);

    const filteredGroups = useMemo(() => {
        const groups = navGroups[mode] ?? [];
        if (mode !== 'admin') return groups;

        const role = activeAccount?.role;
        if (!role || role === 'super_admin' || role === 'admin') return groups;

        return groups
            .map((group) => ({
                ...group,
                items: group.items.filter((item) => !item.permission || (!permsLoading && can(item.permission))),
            }))
            .filter((group) => group.items.length > 0);
    }, [mode, activeAccount?.role, permsLoading, can]);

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
                            setDrawerOpen((prev) => !prev);
                        }}
                        aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
                        aria-expanded={drawerOpen}
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            {drawerOpen ? (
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

                    <Link href="/" className={styles.logo} aria-label="Lynk-X home">
                        <Image
                            src="/lynk-x_combined_logo.svg"
                            alt="Lynk-X"
                            width={200}
                            height={60}
                            priority
                            className={styles.combinedLogo}
                        />
                    </Link>

                    <div className={styles.moreSlot}>
                        <button
                            type="button"
                            className={styles.moreBtn}
                            onClick={() => {
                                setDrawerOpen(false);
                                setBulkMenuOpen((prev) => !prev);
                            }}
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

            {drawerOpen && (
                <div className={styles.drawerBackdrop} onClick={() => setDrawerOpen(false)} role="presentation">
                    <nav
                        className={styles.drawer}
                        aria-label="Dashboard navigation"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className={styles.drawerHeader}>
                            <span className={styles.drawerTitle}>
                                {MODE_TITLES[mode]}
                            </span>
                            <button
                                type="button"
                                className={styles.drawerClose}
                                onClick={() => setDrawerOpen(false)}
                                aria-label="Close navigation menu"
                            >
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="18" y1="6" x2="6" y2="18" />
                                    <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                            </button>
                        </div>
                        <div className={styles.drawerBody}>
                            {filteredGroups.map((group, idx) => (
                                <div key={idx} className={styles.drawerGroup}>
                                    {group.items.map((item) => {
                                        const normalizedPath = pathname.replace(/^\/ads/, '/dashboard/ads');
                                        const normalizedHref = item.href.replace(/^\/ads/, '/dashboard/ads');
                                        const isActive = normalizedPath === normalizedHref;
                                        return (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                                className={`${styles.drawerItem} ${isActive ? styles.drawerItemActive : ''}`}
                                                onClick={() => setDrawerOpen(false)}
                                            >
                                                <span className={styles.drawerItemIcon}>{item.icon}</span>
                                                <span>{item.name}</span>
                                            </Link>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                        <div className={styles.drawerFooter}>
                            <NotificationBellButton />
                            <OrganizationSwitcher pos="bottom" />
                        </div>
                    </nav>
                </div>
            )}
        </>
    );
};

export default MobileTopBar;
