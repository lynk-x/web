"use client";

import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import SupportFAB from './SupportFAB';
import styles from '@/app/(protected)/dashboard/layout.module.css';

/**
 * Visual shell for every /dashboard/* page using one unified responsive `Sidebar`:
 * - >= 1024px: 260px fixed sidebar
 * - 640px–1023px: 64px fixed icon rail (expandable to 260px)
 * - < 640px: 56px fixed icon rail (expandable to 260px)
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
                <main className={`${styles.mainInColumn} dashboard-scroll`}>
                    {children}
                </main>
            </div>
            <SupportFAB />
        </div>
    );
};

export default DashboardShell;
