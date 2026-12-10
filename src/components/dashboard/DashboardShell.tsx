"use client";

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import MobileTopBar from './MobileTopBar';
import SupportFAB from './SupportFAB';
import styles from '@/app/(protected)/dashboard/layout.module.css';

/**
 * Visual shell for every /dashboard/* page:
 * - >= 1024px: 260px fixed sidebar
 * - 640px–1023px: 64px fixed icon rail (expandable to 260px)
 * - < 640px: appbar + slide-over 260px sidebar drawer
 */
const DashboardShell = ({ children }: { children: React.ReactNode }) => {
    const pathname = usePathname();
    const isPicker = pathname === '/dashboard';
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        setMobileMenuOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (mobileMenuOpen) {
            document.body.dataset.mobileDrawerOpen = 'true';
        } else {
            delete document.body.dataset.mobileDrawerOpen;
        }
        return () => {
            delete document.body.dataset.mobileDrawerOpen;
        };
    }, [mobileMenuOpen]);

    if (isPicker) {
        return (
            <div className={styles.layout}>
                <main className={`${styles.main} dashboard-scroll`}>{children}</main>
                <SupportFAB />
            </div>
        );
    }

    return (
        <div className={styles.layout}>
            <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />
            <div className={styles.column}>
                <MobileTopBar
                    menuOpen={mobileMenuOpen}
                    onToggleMenu={() => setMobileMenuOpen((prev) => !prev)}
                />
                <main className={`${styles.mainInColumn} dashboard-scroll`}>
                    {children}
                </main>
            </div>
            <SupportFAB />
        </div>
    );
};

export default DashboardShell;
