"use client";

import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useOrganization } from '@/context/OrganizationContext';
import { useAccountPermissions } from '@/hooks/useAccountPermissions';
import { modeFromPathname, navGroups } from './sidebarNav';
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
 * Displays the menu toggle on the left, the centered combined Lynk-X logo, and the notification bell on the right.
 * The slide-over menu holds the workspace navigation links and places `OrganizationSwitcher` in the menu footer.
 */
const MobileTopBar = () => {
    const pathname = usePathname();
    const { user } = useAuth();
    const { activeAccount } = useOrganization();
    const { can, loading: permsLoading } = useAccountPermissions(activeAccount?.id);
    const [drawerOpen, setDrawerOpen] = useState(false);

    const mode = useMemo(() => modeFromPathname(pathname), [pathname]);
    const isUnverified = user && !user.email_confirmed_at;

    // Close the drawer automatically on navigation.
    useEffect(() => {
        setDrawerOpen(false);
    }, [pathname]);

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
                        onClick={() => setDrawerOpen((prev) => !prev)}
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
                            width={140}
                            height={32}
                            priority
                            className={styles.combinedLogo}
                        />
                    </Link>

                    <div className={styles.bellSlot}>
                        <NotificationBellButton variant="icon" />
                    </div>
                </div>
            </header>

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
                                <div key={group.title ?? idx} className={styles.drawerGroup}>
                                    {group.title && <div className={styles.drawerGroupTitle}>{group.title}</div>}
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
                            <OrganizationSwitcher pos="bottom" />
                        </div>
                    </nav>
                </div>
            )}
        </>
    );
};

export default MobileTopBar;
