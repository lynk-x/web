"use client";

import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import styles from './Sidebar.module.css';
import { modeFromPathname, navGroups } from './sidebarNav';
import type { DashboardMode } from '@/types/shared';
import OrganizationSwitcher from './OrganizationSwitcher';
import NotificationBellButton from './NotificationBellButton';
import { useAuth } from '@/context/AuthContext';
import { useOrganization } from '@/context/OrganizationContext';
import { useAccountPermissions } from '@/hooks/useAccountPermissions';

interface SidebarProps {
    mobileOpen?: boolean;
    onCloseMobile?: () => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * Main dashboard sidebar.
 *
 * Acts as an orchestrator that composes:
 * - Logo link
 * - Organization Switcher
 * - Nav links driven by `navGroups` from `sidebarNav.tsx`
 * - `SidebarUserProfile` — footer user card
 *
 * Mode is derived from the current URL path and synchronized on navigation.
 */
const Sidebar = ({ mobileOpen = false, onCloseMobile }: SidebarProps) => {
    const pathname = usePathname();
    const { user } = useAuth();
    const { activeAccount } = useOrganization();
    const { can, loading: permsLoading } = useAccountPermissions(activeAccount?.id);
    const [tabletExpanded, setTabletExpanded] = useState(false);

    useEffect(() => {
        setTabletExpanded(false);
    }, [pathname]);

    const mode = useMemo<DashboardMode>(() => modeFromPathname(pathname), [pathname]);

    const navItems = useMemo(() => {
        if (!navGroups[mode]) return [];
        const items = navGroups[mode].flatMap(group => group.items);
        if (mode !== 'admin') return items;

        const role = activeAccount?.role;
        // super_admin and admin retain full Market Ops visibility; specialist roles
        // (moderator, reviewer, support_agent) only see items matching their permissions.
        if (!role || role === 'super_admin' || role === 'admin') return items;

        return items.filter(item => !item.permission || (!permsLoading && can(item.permission)));
    }, [mode, activeAccount?.role, permsLoading, can]);

    const isUnverified = user && !user.email_confirmed_at;

    // Hide the sidebar on the workspace picker page — all other dashboard
    // sub-routes (organize, ads, admin) show the sidebar.
    // Note: /setup-profile is no longer under /dashboard, so no need to hide it here.
    const SIDEBAR_HIDDEN_PATHS = ['/dashboard'];
    if (SIDEBAR_HIDDEN_PATHS.includes(pathname)) return null;

    const accountInitials = (activeAccount?.name || 'Org')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w.charAt(0).toUpperCase())
        .join('') || 'O';

    return (
        <>
            {(mobileOpen || tabletExpanded) && (
                <div
                    className={styles.backdrop}
                    onClick={() => {
                        setTabletExpanded(false);
                        onCloseMobile?.();
                    }}
                    role="presentation"
                />
            )}
            <aside
                className={`${styles.sidebar} ${mobileOpen ? styles.mobileOpen : ''} ${tabletExpanded ? styles.tabletExpanded : ''}`}
            >
                {isUnverified && (
                    <div className={styles.verificationBanner}>
                        <div className={styles.bannerContent}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                            <span className={styles.bannerText}>Verify your email</span>
                        </div>
                    </div>
                )}
                {/* Logo: icon mark in compact rail, sliding smoothly into combined logo when expanded/desktop */}
                <div className={styles.logoHeader}>
                    <Link href="/" className={styles.logoContainer} aria-label="Lynk-X home">
                        <Image
                            src="/lynk-x_logo.svg"
                            alt="Lynk-X"
                            width={36}
                            height={36}
                            className={styles.logoIcon}
                            priority
                        />
                        <Image
                            src="/lynk-x_combined_logo.svg"
                            alt="Lynk-X"
                            width={200}
                            height={60}
                            className={styles.logoCombined}
                            priority
                        />
                    </Link>
                    <button
                        type="button"
                        className={styles.railToggleBtn}
                        onClick={() => setTabletExpanded((prev) => !prev)}
                        aria-label={tabletExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            {tabletExpanded ? (
                                <polyline points="15 18 9 12 15 6" />
                            ) : (
                                <polyline points="9 18 15 12 9 6" />
                            )}
                        </svg>
                    </button>
                </div>


            {/* Dashboard Mode Label */}
            <div className={styles.modeContextSection}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', width: '100%' }}>
                    <span className={styles.modeContextLabel}>
                        {mode === 'admin' ? 'Admin Dashboard' : 
                         mode === 'ads' ? 'Ads Manager' : 
                         mode === 'system' ? 'System Control' :
                         'Events Dashboard'}
                    </span>
                    {mode === 'admin' && (
                        <span
                            title={activeAccount?.country_code ? `Scoped to ${activeAccount.country_code}` : 'Global territory scope'}
                            style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                letterSpacing: '0.05em',
                                textTransform: 'uppercase',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                                border: '1px solid var(--color-interface-outline)',
                                color: 'var(--color-text-primary)',
                            }}
                        >
                            {activeAccount?.country_code || 'Global'}
                        </span>
                    )}
                </div>
                <div className={styles.modeContextDivider} />
            </div>

            {/* Navigation Links */}
            <nav className={styles.nav}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xs)' }}>
                    {navItems.map((item) => {
                        const normalizedPath = pathname.replace(/^\/ads/, '/dashboard/ads');
                        const normalizedHref = item.href.replace(/^\/ads/, '/dashboard/ads');
                        const isActive = normalizedPath === normalizedHref;
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                title={item.name}
                                onClick={() => {
                                    setTabletExpanded(false);
                                    onCloseMobile?.();
                                }}
                                className={`${styles.navItem} ${isActive ? styles.active : ''}`}
                            >
                                <span className={styles.navIcon}>
                                    {item.icon}
                                </span>
                                <span className={styles.navLabel}>{item.name}</span>
                            </Link>
                        );
                    })}
                </div>
            </nav>

            {/* Organization Switcher + Notifications */}
            <div className={styles.expandedFooter}>
                <NotificationBellButton />
                <OrganizationSwitcher pos="bottom" />
            </div>

            <div className={styles.railFooter}>
                <NotificationBellButton variant="icon" />
                <button
                    type="button"
                    className={styles.railOrgBtn}
                    onClick={() => setTabletExpanded(true)}
                    title={activeAccount?.name ? `Switch workspace (${activeAccount.name})` : 'Switch workspace'}
                    aria-label="Expand sidebar to switch workspace"
                >
                    {activeAccount?.logoUrl ? (
                        <Image
                            src={activeAccount.logoUrl}
                            alt={activeAccount.name}
                            width={40}
                            height={40}
                            className={styles.railOrgAvatar}
                        />
                    ) : (
                        accountInitials
                    )}
                </button>
            </div>

        </aside>
        </>
    );
};

export default Sidebar;
