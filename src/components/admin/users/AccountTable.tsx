"use client";

import { getErrorMessage } from '@/utils/error';
import React from 'react';
import styles from './UserTable.module.css';
import DataTable, { Column } from '../../shared/DataTable';
import Badge, { BadgeVariant } from '../../shared/Badge';
import { formatString } from '@/utils/format';
import type { ActionItem } from '../../shared/TableRowActions';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import { useRouter } from 'next/navigation';
import type { AdminAccount } from '@/types/admin';
import { useConfirmModal } from '@/hooks/useConfirmModal';

interface AccountTableProps {
    accounts: AdminAccount[];
    isLoading?: boolean;
    selectedIds?: Set<string>;
    onSelect?: (id: string) => void;
    onSelectAll?: () => void;
    currentPage?: number;
    totalPages?: number;
    onPageChange?: (page: number) => void;
    onRefresh?: () => void;
}

const getRoleVariant = (type: string): BadgeVariant => {
    switch (type) {
        case 'platform': return 'primary';
        case 'organizer': return 'success';
        case 'advertiser': return 'info';
        default: return 'neutral';
    }
};

const getStatusVariant = (status: string): BadgeVariant => {
    switch (status) {
        case 'active': return 'success';
        case 'suspended':
        case 'temporarily_suspended': return 'warning';
        case 'permanently_suspended':
        case 'frozen': return 'error';
        default: return 'neutral';
    }
};

const AccountTable: React.FC<AccountTableProps> = ({
    accounts,
    isLoading = false,
    selectedIds,
    onSelect,
    onSelectAll,
    totalPages = 1,
    currentPage = 1,
    onPageChange,
    onRefresh,
}) => {
    const supabase = React.useMemo(() => createClient(), []);
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const router = useRouter();

    const columns: Column<AdminAccount>[] = [
        {
            header: 'Reference',
            width: '200px',
            render: (acc) => (
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 600, fontSize: '13px' }}>{acc.display_name}</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '11px', opacity: 0.6 }}>{acc.reference}</span>
                </div>
            ),
        },
        {
            header: 'Country',
            width: '90px',
            render: (acc) => <span style={{ fontSize: '13px', fontWeight: 600 }}>{acc.country_code || 'KE'}</span>,
        },
        {
            header: 'Type',
            width: '120px',
            render: (acc) => <Badge label={acc.type} variant={getRoleVariant(acc.type)} />,
        },
        {
            header: 'Members',
            width: '110px',
            render: (acc) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600 }}>{acc.member_count}</span>
                    <span style={{ fontSize: '11px', opacity: 0.5 }}>Users</span>
                </div>
            ),
        },
        {
            header: 'KYC',
            width: '180px',
            render: (acc) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, opacity: 0.7 }}>
                        {acc.kyc_tier ? acc.kyc_tier.replace(/_/g, ' ').toUpperCase() : 'NO TIER'}
                    </span>
                    <Badge 
                        label={acc.is_verified ? 'VERIFIED' : 'UNVERIFIED'} 
                        variant={acc.is_verified ? 'success' : 'neutral'} 
                    />
                </div>
            ),
        },
        {
            header: 'Status',
            width: '140px',
            render: (acc) => (
                <Badge label={formatString(acc.status)} variant={getStatusVariant(acc.status)} showDot />
            ),
        },
    ];

    const getActions = (acc: AdminAccount): ActionItem[] => [
        {
            label: 'Inspect Account',
            icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>,
            onClick: () => router.push(`/dashboard/admin/users/${acc.id}`),
        },
        {
            divider: true,
        },
        {
            label: acc.status === 'active' ? 'Freeze Account' : 'Unfreeze Account',
            variant: acc.status === 'active' ? 'danger' : 'success',
            icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>,
            onClick: async () => {
                const newStatus = acc.status === 'active' ? 'frozen' : 'active';
                const actionLabel = acc.status === 'active' ? 'freeze' : 'unfreeze';

                if (!await confirm(`${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)} account "${acc.display_name}"?`, {
                    title: `${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)} Account`,
                    confirmLabel: actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1),
                    variant: acc.status === 'active' ? 'danger' : 'default'
                })) return;

                showToast(`${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)}ing ${acc.display_name}...`, 'info');
                
                try {
                    const { error } = await supabase.schema('api').rpc('bulk_update_account_status', {
                        p_account_ids: [acc.id],
                        p_status: newStatus,
                        p_reason: `Account ${actionLabel}d via Admin Registry.`
                    });

                    if (error) throw error;

                    showToast(`${acc.display_name} successfully ${actionLabel}d.`, 'success');
                    onRefresh?.();
                } catch (err) {
                    showToast(getErrorMessage(err) || `Failed to ${actionLabel} account.`, 'error');
                }
            },
        },
        {
            label: acc.status === 'active' ? 'Suspend Account' : 'Unsuspend Account',
            variant: acc.status === 'active' ? 'danger' : 'success',
            icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path><line x1="12" y1="2" x2="12" y2="12"></line></svg>,
            onClick: async () => {
                const newStatus = acc.status === 'active' ? 'temporarily_suspended' : 'active';
                const actionLabel = acc.status === 'active' ? 'suspend' : 'unsuspend';

                if (!await confirm(`${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)} account "${acc.display_name}"?`, {
                    title: `${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)} Account`,
                    confirmLabel: actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1),
                    variant: acc.status === 'active' ? 'danger' : 'default'
                })) return;

                showToast(`${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)}ing ${acc.display_name}...`, 'info');
                
                try {
                    const { error } = await supabase.schema('api').rpc('bulk_update_account_status', {
                        p_account_ids: [acc.id],
                        p_status: newStatus,
                        p_reason: `Account ${actionLabel}ed via Admin Registry.`
                    });

                    if (error) throw error;

                    showToast(`${acc.display_name} successfully ${actionLabel}ed.`, 'success');
                    onRefresh?.();
                } catch (err) {
                    showToast(getErrorMessage(err) || `Failed to ${actionLabel} account.`, 'error');
                }
            },
        },
    ];

    return (
        <>
            <DataTable<AdminAccount>
                data={accounts}
                columns={columns}
                getActions={getActions}
                isLoading={isLoading}
                selectedIds={selectedIds}
                onSelect={onSelect}
                onSelectAll={onSelectAll}
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={onPageChange}
                emptyMessage="No accounts found matching criteria."
            />

            {ConfirmDialog}
        </>
    );
};

export default AccountTable;
