"use client";

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/shared/Button';
import Badge, { BadgeVariant } from '@/components/shared/Badge';
import Spinner from '@/components/shared/Spinner';
import CloseButton from '@/components/shared/CloseButton';
import { setMobileHeaderActions } from './mobileHeaderActionStore';
import styles from './DashboardShared.module.css';

export interface HeaderAction {
    label: string;
    onClick?: (e: React.FormEvent) => void;
    isLoading?: boolean;
    disabled?: boolean;
    type?: 'button' | 'submit';
    formId?: string;
    icon?: React.ReactNode;
    /** Explicit icon hint for the `< 640px` mobile appbar button, avoiding label heuristics. */
    mobileIcon?: 'add' | 'download' | 'edit' | 'more';
    className?: string;
    href?: string;
}

type PageHeaderProps = React.PropsWithChildren<{
    title: string;
    subtitle?: string;
    badge?: {
        label: string;
        variant?: BadgeVariant;
    };
    primaryAction?: HeaderAction;
    secondaryAction?: HeaderAction;
    /** Where the close (X) button navigates. Omit to hide the close button. */
    closeHref?: string;
    /**
     * On phones, pin the action buttons to the bottom of the screen above the tab bar, in the same
     * secondary-then-primary order as desktop. The page content gains matching bottom space.
     */
    dockActionsOnMobile?: boolean;
    /** Custom close handler, e.g. to confirm unsaved changes before navigating. Takes precedence over closeHref. */
    onClose?: () => void;
    hideDivider?: boolean;
    /** Extra inline styles merged onto the header element, e.g. to override its default bottom padding. */
    style?: React.CSSProperties;

    /** @deprecated use `primaryAction` instead. */
    actionLabel?: string;
    /** @deprecated use `primaryAction` instead. */
    onActionClick?: () => void;
    /** @deprecated use `primaryAction` instead. */
    actionHref?: string;
    /** @deprecated use `primaryAction` instead. */
    actionIcon?: React.ReactNode;
    /** @deprecated use `primaryAction` instead. */
    actionClassName?: string;
    /** @deprecated use `primaryAction`/`secondaryAction` instead. */
    customAction?: React.ReactNode;
}>;

function renderAction(action: HeaderAction, variant: 'primary' | 'secondary') {
    const className = `${variant === 'primary' ? styles.btnPrimary : styles.btnSecondary}${action.className ? ` ${action.className}` : ''}`;

    if (action.href && !action.onClick) {
        return (
            <Button href={action.href} variant={variant} className={className} icon={action.icon}>
                {action.label}
            </Button>
        );
    }

    return (
        <button
            type={action.type || 'button'}
            form={action.formId}
            className={className}
            onClick={action.onClick ? (e) => action.onClick!(e) : undefined}
            disabled={action.isLoading || action.disabled}
        >
            {action.isLoading ? (
                <>
                    <Spinner size={16} />
                    {action.type === 'submit' ? 'Saving...' : 'Wait...'}
                </>
            ) : (
                <>
                    {action.icon && (
                        <span style={{ display: 'flex', alignItems: 'center' }}>
                            {action.icon}
                        </span>
                    )}
                    <span>{action.label}</span>
                </>
            )}
        </button>
    );
}

/**
 * Shared page header for all dashboard sub-pages: title, subtitle, optional
 * badge, up to two actions (secondary + primary), an optional close button,
 * and an optional children slot for extra header content (tabs, filters).
 *
 * Replaces the old BackButton/SubPageHeader pair — those rendered a
 * back-navigation link; this renders a close (X) button instead. Pass
 * `closeHref` (or `onClose` for a custom/dirty-check handler) to show it.
 */
export default function PageHeader({
    title,
    subtitle,
    badge,
    primaryAction,
    secondaryAction,
    closeHref,
    onClose,
    dockActionsOnMobile = false,
    hideDivider = false,
    style,
    children,
    // Deprecated single-action props, mapped onto primaryAction below.
    actionLabel,
    onActionClick,
    actionHref,
    actionIcon,
    actionClassName,
    customAction,
}: PageHeaderProps) {
    const router = useRouter();

    const resolvedPrimaryAction: HeaderAction | undefined = primaryAction || (actionLabel ? {
        label: actionLabel,
        onClick: onActionClick,
        href: actionHref,
        icon: actionIcon,
        className: actionClassName,
    } : undefined);

    const hasActions = Boolean(customAction || secondaryAction || resolvedPrimaryAction);
    const isDocked = dockActionsOnMobile && hasActions;

    // Tells the layout to leave room under the page for the docked bar (the layout and support button read this).
    useEffect(() => {
        if (!isDocked) return;
        document.body.dataset.dockedActions = '1';
        return () => { delete document.body.dataset.dockedActions; };
    }, [isDocked]);

    // Publishes header actions to the mobile appbar (< 640px).
    useEffect(() => {
        const actions: HeaderAction[] = [];
        if (resolvedPrimaryAction) actions.push(resolvedPrimaryAction);
        if (secondaryAction) actions.push(secondaryAction);
        setMobileHeaderActions(actions);
        return () => {
            setMobileHeaderActions([]);
        };
    }, [
        resolvedPrimaryAction?.label,
        resolvedPrimaryAction?.href,
        resolvedPrimaryAction?.disabled,
        resolvedPrimaryAction?.isLoading,
        resolvedPrimaryAction?.onClick,
        resolvedPrimaryAction?.icon,
        secondaryAction?.label,
        secondaryAction?.href,
        secondaryAction?.disabled,
        secondaryAction?.isLoading,
        secondaryAction?.onClick,
        secondaryAction?.icon,
    ]);

    const handleClose = () => {
        if (onClose) return onClose();
        if (closeHref) return router.push(closeHref);
    };

    return (
        <header
            className={styles.header}
            style={{
                alignItems: 'center',
                paddingBottom: hideDivider ? '0' : undefined,
                ...style,
            }}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <h1 className={styles.title} style={{ margin: 0 }}>{title}</h1>
                    {badge && <Badge label={badge.label} variant={badge.variant} />}
                </div>
                {subtitle && <p className={styles.subtitle} style={{ margin: 0 }}>{subtitle}</p>}
                {children}
            </div>

            <div className={`${styles.headerActions} ${isDocked ? styles.headerActionsDocked : ''}`} style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                {customAction}
                {secondaryAction && renderAction(secondaryAction, 'secondary')}
                {resolvedPrimaryAction && renderAction(resolvedPrimaryAction, 'primary')}
            </div>

            {(closeHref || onClose) && <CloseButton onClick={handleClose} className={styles.headerCloseBtn} />}
        </header>
    );
}
