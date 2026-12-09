"use client";

import { useAuth } from '@/context/AuthContext';
import styles from './MobileTopBar.module.css';

interface MobileTopBarProps {
    menuOpen?: boolean;
    onToggleMenu?: () => void;
}

/**
 * Slim phone appbar (< 640px) providing the left sidebar toggle.
 * Navigation, logo, notifications, and organization switching live in the unified `Sidebar`.
 */
const MobileTopBar = ({ menuOpen = false, onToggleMenu }: MobileTopBarProps) => {
    const { user } = useAuth();
    const isUnverified = user && !user.email_confirmed_at;

    return (
        <header className={styles.bar}>
            {isUnverified && (
                <div className={styles.verify}>Verify your email to unlock all features</div>
            )}
            <div className={styles.row}>
                <button
                    type="button"
                    className={styles.menuBtn}
                    onClick={() => onToggleMenu?.()}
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
            </div>
        </header>
    );
};

export default MobileTopBar;
