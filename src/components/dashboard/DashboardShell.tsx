"use client";

import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import BottomTabBar from './BottomTabBar';
import MobileTopBar from './MobileTopBar';
import DesktopHandoff from './DesktopHandoff';
import { usesBottomTabBar } from './mobileReady';
import SupportFAB from './SupportFAB';
import { modeFromPathname } from './sidebarNav';
import styles from '@/app/(protected)/dashboard/layout.module.css';

/**
 * Visual shell for every /dashboard/* page: sidebar on desktop, plus top bar and bottom tabs (or nav drawer) on small screens.
 *
 * The workspace picker at /dashboard renders without the shell chrome, while all workspace routes
 * (`events`, `ads`, `admin`, `system`) are accessible at any viewport width with no blocking desktop-only gate.
 */
const DashboardShell = ({ children }: { children: React.ReactNode }) => {
    const pathname = usePathname();
    const mode = modeFromPathname(pathname);
    const isPicker = pathname === '/dashboard';
    const hasBottomBar = !isPicker && usesBottomTabBar(mode);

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
            <Sidebar />
            <div className={styles.column}>
                <MobileTopBar />
                <main className={`${styles.mainInColumn} ${hasBottomBar ? styles.withTabBar : ''} dashboard-scroll`}>
                    <DesktopHandoff />
                    {children}
                </main>
            </div>
            {hasBottomBar && <BottomTabBar />}
            <SupportFAB />
        </div>
    );
};

export default DashboardShell;
