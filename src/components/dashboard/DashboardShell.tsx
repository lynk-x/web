"use client";

import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import MobileTopBar from './MobileTopBar';
import SupportFAB from './SupportFAB';
import styles from '@/app/(protected)/dashboard/layout.module.css';

/**
 * Visual shell for every /dashboard/* page: sidebar on desktop, plus top bar and slide-over menu on small screens.
 *
 * The workspace picker at /dashboard renders without the shell chrome, while all workspace routes
 * (`events`, `ads`, `admin`, `system`) are accessible at any viewport width with no blocking desktop-only gate.
 */
const DashboardShell = ({ children }: { children: React.ReactNode }) => {
    const pathname = usePathname();
    const isPicker = pathname === '/dashboard';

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
                <main className={`${styles.mainInColumn} dashboard-scroll`}>
                    {children}
                </main>
            </div>
            <SupportFAB />
        </div>
    );
};

export default DashboardShell;
