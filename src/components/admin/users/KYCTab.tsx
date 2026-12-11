"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';
import { useToast } from '@/components/ui/Toast';
import { getErrorMessage } from '@/utils/error';
import { useDebounce } from '@/hooks/useDebounce';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import KycVerificationTable from './KycVerificationTable';
import KycDetailModal from './KycDetailModal';
import AccountGovernanceDrawer from './AccountGovernanceDrawer';
import GrantKycModal from './GrantKycModal';
import RejectionModal from '@/components/shared/RejectionModal';
import type { AdminAccount, KycVerification } from '@/types/admin';
import adminStyles from '@/app/(protected)/dashboard/admin/page.module.css';
import { useOrganization } from '@/context/OrganizationContext';
import { useResolvedCountryFilter } from '@/hooks/useResolvedCountryFilter';

interface KYCTabProps {
    searchTerm: string;
    onSearchChange: (val: string) => void;
    statusFilter: string;
}

const KYCTab: React.FC<KYCTabProps> = ({ searchTerm, statusFilter }) => {
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const { activeAccount } = useOrganization();
    const resolvedCountryFilter = useResolvedCountryFilter(activeAccount);
    
    const [queue, setQueue] = useState<KycVerification[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const debouncedSearch = useDebounce(searchTerm, 500);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [selectedVerification, setSelectedVerification] = useState<KycVerification | null>(null);
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [isBulkLoading, setIsBulkLoading] = useState(false);
    const [rejectTargetIds, setRejectTargetIds] = useState<string[] | null>(null);
    const [rejectMode, setRejectMode] = useState<'reject' | 'revoke'>('reject');
    const [inspectAccount, setInspectAccount] = useState<AdminAccount | null>(null);
    const [grantKycAccount, setGrantKycAccount] = useState<AdminAccount | null>(null);

    const handleInspectAccount = async (v: KycVerification) => {
        try {
            const { data } = await supabase
                .schema('api')
                .from('v1_accounts')
                .select('*')
                .eq('id', v.account_id)
                .maybeSingle();

            if (data) {
                setInspectAccount(data as AdminAccount);
            } else {
                setInspectAccount({
                    id: v.account_id,
                    reference: v.account_id.slice(0, 8).toUpperCase(),
                    display_name: v.account_name || 'Organization',
                    type: 'organizer',
                    status: 'active',
                    kyc_tier: v.kyc_tier,
                    total_revenue: 0,
                    member_count: 0,
                    event_count: 0,
                    is_verified: v.status === 'approved',
                    cash_balance: 0,
                    credit_balance: 0,
                    country_code: (v as KycVerification & { country_code?: string }).country_code || '',
                    created_at: v.created_at,
                });
            }
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load account details.', 'error');
        }
    };

    const itemsPerPage = 20;

    const fetchQueue = useCallback(async () => {
        setIsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_admin_kyc_queue', {
                p_params: {
                    status: statusFilter,
                    search: debouncedSearch,
                    country_code: resolvedCountryFilter,
                    limit: itemsPerPage,
                    offset: (currentPage - 1) * itemsPerPage
                }
            });

            if (error) throw error;

            setQueue(data.queue || []);
            setTotalCount(data.total_count || 0);
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load KYC queue', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, showToast, statusFilter, currentPage, debouncedSearch, resolvedCountryFilter]);

    useEffect(() => {
        fetchQueue();
    }, [fetchQueue]);

    // Reset pagination on filter or search change
    useEffect(() => {
        setCurrentPage(1);
        setSelectedIds(new Set());
    }, [statusFilter, debouncedSearch]);

    const handleManageRequest = async (id: string, action: 'approve' | 'reject', reason?: string) => {
        try {
            const { error } = await supabase.schema('api').rpc('moderate_kyc_verification', {
                p_verification_ids: [id],
                p_status: action === 'approve' ? 'approved' : 'rejected',
                p_reason: reason || null
            });

            if (error) throw error;

            showToast(`KYC request ${action === 'approve' ? 'approved' : 'rejected'} successfully`, 'success');
            fetchQueue();
            setIsDetailModalOpen(false);
            setSelectedIds(prev => {
                const next = new Set(prev);
                next.delete(id);
                return next;
            });
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || `Failed to ${action} KYC request`, 'error');
        }
    };

    const handleConfirmReject = async (reason: string) => {
        if (!rejectTargetIds || rejectTargetIds.length === 0) return;
        const targetIds = rejectTargetIds;
        setRejectTargetIds(null);
        setIsBulkLoading(true);
        try {
            const { error } = await supabase.schema('api').rpc('moderate_kyc_verification', {
                p_verification_ids: targetIds,
                p_status: 'rejected',
                p_reason: reason
            });

            if (error) throw error;

            showToast(
                targetIds.length === 1 ? 'KYC request rejected successfully' : `Bulk reject completed successfully`,
                'success'
            );
            fetchQueue();
            setIsDetailModalOpen(false);
            setSelectedIds(prev => {
                const next = new Set(prev);
                targetIds.forEach(id => next.delete(id));
                return next;
            });
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to reject KYC request(s)', 'error');
        } finally {
            setIsBulkLoading(false);
        }
    };

    const handleBulkAction = async (action: 'approve' | 'reject') => {
        if (selectedIds.size === 0) return;

        if (action === 'reject') {
            setRejectMode('reject');
            setRejectTargetIds(Array.from(selectedIds));
            return;
        }

        if (!await confirm(`Are you sure you want to bulk approve ${selectedIds.size} requests?`)) return;

        setIsBulkLoading(true);
        try {
            const { error } = await supabase.schema('api').rpc('moderate_kyc_verification', {
                p_verification_ids: Array.from(selectedIds),
                p_status: 'approved',
                p_reason: null
            });

            if (error) throw error;

            showToast(`Bulk ${action} completed successfully`, 'success');
            fetchQueue();
            setSelectedIds(new Set());
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Bulk action failed', 'error');
        } finally {
            setIsBulkLoading(false);
        }
    };

    return (
        <div className={adminStyles.container}>
            {ConfirmDialog}

            {selectedIds.size > 0 && (
                <div style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '12px', 
                    padding: '12px 16px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    borderRadius: '12px',
                    marginBottom: '16px',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    animation: 'slideIn 0.2s ease-out'
                }}>
                    <span style={{ fontSize: '14px', fontWeight: 500, marginRight: 'auto' }}>
                        {selectedIds.size} requests selected
                    </span>
                    <button 
                        className={adminStyles.actionButton}
                        onClick={() => handleBulkAction('approve')}
                        disabled={isBulkLoading}
                        style={{ background: 'var(--color-status-success)', color: 'white', border: 'none' }}
                    >
                        Bulk Approve
                    </button>
                    <button 
                        className={adminStyles.actionButton}
                        onClick={() => handleBulkAction('reject')}
                        disabled={isBulkLoading}
                        style={{ background: 'var(--color-status-error)', color: 'white', border: 'none' }}
                    >
                        Bulk Reject
                    </button>
                    <button 
                        className={adminStyles.actionButton}
                        onClick={() => setSelectedIds(new Set())}
                        disabled={isBulkLoading}
                    >
                        Cancel
                    </button>
                </div>
            )}

            <KycVerificationTable
                data={queue}
                isLoading={isLoading}
                selectedIds={selectedIds}
                onSelect={(id) => {
                    const next = new Set(selectedIds);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    setSelectedIds(next);
                }}
                onSelectAll={() => {
                    if (selectedIds.size === queue.length) {
                        setSelectedIds(new Set());
                    } else {
                        setSelectedIds(new Set(queue.map(q => q.id)));
                    }
                }}
                currentPage={currentPage}
                totalPages={Math.ceil(totalCount / itemsPerPage)}
                onPageChange={setCurrentPage}
                onViewDetails={(v) => {
                    setSelectedVerification(v);
                    setIsDetailModalOpen(true);
                }}
                onApprove={(v) => handleManageRequest(v.id, 'approve')}
                onReject={(v) => {
                    setRejectMode('reject');
                    setRejectTargetIds([v.id]);
                }}
                onRevoke={(v) => {
                    setRejectMode('revoke');
                    setRejectTargetIds([v.id]);
                }}
                onInspectAccount={handleInspectAccount}
            />

            {selectedVerification && (
                <KycDetailModal
                    isOpen={isDetailModalOpen}
                    onClose={() => setIsDetailModalOpen(false)}
                    verification={selectedVerification}
                    onApprove={(v) => handleManageRequest(v.id, 'approve')}
                    onReject={(v, reason) => handleManageRequest(v.id, 'reject', reason)}
                />
            )}

            <RejectionModal
                isOpen={Boolean(rejectTargetIds && rejectTargetIds.length > 0)}
                onClose={() => setRejectTargetIds(null)}
                onConfirm={handleConfirmReject}
                title={
                    rejectMode === 'revoke'
                        ? 'Revoke KYC Verification'
                        : rejectTargetIds && rejectTargetIds.length > 1
                            ? `Reject ${rejectTargetIds.length} KYC Requests`
                            : 'Reject KYC Request'
                }
            />

            <AccountGovernanceDrawer
                account={inspectAccount}
                onClose={() => setInspectAccount(null)}
                onGrantKyc={(acc) => setGrantKycAccount(acc)}
                onRefresh={fetchQueue}
            />

            {grantKycAccount && (
                <GrantKycModal
                    account={grantKycAccount}
                    onClose={() => setGrantKycAccount(null)}
                    onSuccess={fetchQueue}
                />
            )}
        </div>
    );
};

export default KYCTab;
