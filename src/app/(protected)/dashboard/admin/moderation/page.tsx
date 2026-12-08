"use client";
import { getErrorMessage } from '@/utils/error';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import adminStyles from '../page.module.css';
import sharedStyles from '@/components/dashboard/DashboardShared.module.css';
import PageHeader from '@/components/dashboard/PageHeader';
import StatCard from '@/components/dashboard/StatCard';
import TableToolbar from '@/components/shared/TableToolbar';
import ModerationTable, { ModerationEntry } from '@/components/admin/moderation/ModerationTable';
import ModerationDetailModal from '@/components/admin/moderation/ModerationDetailModal';
import RejectionModal from '@/components/shared/RejectionModal';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import { useDebounce } from '@/hooks/useDebounce';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import { usePagination } from '@/hooks/usePagination';
import { useOrganization } from '@/context/OrganizationContext';
import { useResolvedCountryFilter } from '@/hooks/useResolvedCountryFilter';

function ModerationContent() {
    const { showToast } = useToast();
    const { activeAccount } = useOrganization();
    const resolvedCountryFilter = useResolvedCountryFilter(activeAccount);
    const searchParams = useSearchParams();
    const accountIdFilter = searchParams.get('accountId') || '';
    const supabase = useMemo(() => createClient(), []);

    const [entries, setEntries] = useState<ModerationEntry[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');

    const [summary, setSummary] = useState<{ total?: number; total_reports?: number; pending?: number; approved?: number; rejected?: number; flagged?: number; resolved_today?: number; resolved_30d?: number; max_toxicity?: number } | null>(null);
    const itemsPerPage = useResponsivePageSize({ chromeHeight: 560 });

    const debouncedSearch = useDebounce(searchTerm, 500);
    const { currentPage, setCurrentPage, setTotalCount, totalPages } = usePagination(itemsPerPage, [debouncedSearch, typeFilter, resolvedCountryFilter, accountIdFilter]);

    // Selection for bulk actions
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

    // Modals
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [isRejectionModalOpen, setIsRejectionModalOpen] = useState(false);
    const [selectedEntry, setSelectedEntry] = useState<ModerationEntry | null>(null);

    const fetchDashboardSummary = useCallback(async () => {
        const { data, error } = await supabase.schema('api').rpc('get_stat_summary', {
            p_domain: 'moderation',
            p_country_code: resolvedCountryFilter
        });
        if (error) {
            return;
        }
        if (data) setSummary(data);
    }, [supabase, resolvedCountryFilter]);

    const fetchQueue = useCallback(async () => {
        setIsLoading(true);
        try {
            const from = (currentPage - 1) * itemsPerPage;
            const to = from + itemsPerPage - 1;

            let query = supabase
                .schema('api')
                .from('v1_moderation_queue')
                .select('*', { count: 'exact' })
                .in('status', ['pending_review', 'flagged', 'appealed']);

            // Server-Side Filtering
            if (debouncedSearch) {
                query = query.ilike('reason_label', `%${debouncedSearch}%`);
            }
            if (typeFilter !== 'all') {
                query = query.eq('item_type', typeFilter);
            }
            if (resolvedCountryFilter !== 'all') {
                query = query.eq('country_code', resolvedCountryFilter);
            }
            if (accountIdFilter) {
                query = query.or(`reporter_id.eq.${accountIdFilter},target_user_id.eq.${accountIdFilter},item_id.eq.${accountIdFilter}`);
            }

            const { data, error, count } = await query
                .order('created_at', { ascending: false })
                .range(from, to);

            if (error) throw error;
            setEntries(data || []);
            setTotalCount(count || 0);
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, debouncedSearch, typeFilter, resolvedCountryFilter, accountIdFilter, currentPage, itemsPerPage, showToast, setTotalCount]);

    useEffect(() => {
        fetchQueue();
    }, [fetchQueue]);

    useEffect(() => {
        fetchDashboardSummary();
    }, [fetchDashboardSummary]);

    // Real-time subscription for new moderation entries
    useEffect(() => {
        const channel = supabase
            .channel('moderation-queue')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'moderation' }, () => {
                fetchQueue();
                fetchDashboardSummary();
            })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, [supabase, fetchQueue, fetchDashboardSummary]);

    // Reset pagination on filter change

    const handleApprove = async (entry: ModerationEntry) => {
        showToast(`Approving ${entry.item_type}...`, 'info');
        try {
            const { error } = await supabase.schema('api').rpc('moderate_item', {
                p_moderation_ids: [entry.id],
                p_status: 'approved',
                p_reason: 'Approved via Admin Moderation Dashboard.'
            });

            if (error) throw error;

            showToast(`${entry.item_type} approved and set to active.`, 'success');
            fetchQueue();
            fetchDashboardSummary();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const handleReject = (entry: ModerationEntry) => {
        setSelectedEntry(entry);
        setIsRejectionModalOpen(true);
    };

    const performRejection = async (reason: string) => {
        if (!selectedEntry) return;

        showToast(`Rejecting ${selectedEntry.item_type}...`, 'info');
        try {
            const { error } = await supabase.schema('api').rpc('moderate_item', {
                p_moderation_ids: [selectedEntry.id],
                p_status: 'rejected',
                p_reason: reason
            });

            if (error) throw error;

            showToast(`${selectedEntry.item_type} rejected with feedback.`, 'success');
            setIsRejectionModalOpen(false);
            fetchQueue();
            fetchDashboardSummary();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const handleSelectEntry = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleSelectAll = () => {
        if (selectedIds.size === entries.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(entries.map(e => e.id)));
        }
    };

    const handleBulkApprove = async () => {
        if (selectedIds.size === 0) return;
        showToast(`Approving ${selectedIds.size} items...`, 'info');
        try {
            const ids = Array.from(selectedIds);
            const { error } = await supabase.schema('api').rpc('moderate_item', {
                p_moderation_ids: ids,
                p_status: 'approved',
                p_reason: 'Bulk approved via Admin Moderation Dashboard.'
            });

            if (error) throw error;

            showToast(`${ids.length} items approved.`, 'success');
            setSelectedIds(new Set());
            fetchQueue();
            fetchDashboardSummary();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const handleBulkReject = () => {
        if (selectedIds.size === 0) return;
        // Use rejection modal for bulk — sets selectedEntry to null to indicate bulk mode
        setSelectedEntry(null);
        setIsRejectionModalOpen(true);
    };

    const performBulkRejection = async (reason: string) => {
        const ids = Array.from(selectedIds);
        showToast(`Rejecting ${ids.length} items...`, 'info');
        try {
            const { error } = await supabase.schema('api').rpc('moderate_item', {
                p_moderation_ids: ids,
                p_status: 'rejected',
                p_reason: reason
            });

            if (error) throw error;

            showToast(`${ids.length} items rejected.`, 'success');
            setSelectedIds(new Set());
            setIsRejectionModalOpen(false);
            fetchQueue();
            fetchDashboardSummary();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    return (
        <div className={sharedStyles.container}>
            <PageHeader
                title="Moderation Queue"
                subtitle="Review pending content, flag violations and handle user reports from a single cockpit."
            />

            <div className={sharedStyles.statsGrid}>
                <StatCard 
                    label="Global Pending" 
                    value={summary?.pending || 0} 
                    change="Items awaiting review" 
                    trend={(summary?.pending || 0) > 0 ? "negative" : "positive"} 
                    isLoading={!summary} 
                />
                <StatCard 
                    label="Open Reports" 
                    value={summary?.total_reports || 0} 
                    change="User complaints" 
                    trend={(summary?.total_reports || 0) > 0 ? "negative" : "positive"} 
                    isLoading={!summary} 
                />
                <StatCard 
                    label="Resolved (30d)" 
                    value={summary?.resolved_30d || 0} 
                    change="Closed tickets" 
                    trend="positive" 
                    isLoading={!summary} 
                />
                <StatCard 
                    label="Max Toxicity" 
                    value={summary?.max_toxicity !== undefined ? `${summary.max_toxicity.toFixed(1)}%` : '—'} 
                    change="Community alert" 
                    trend={(summary?.max_toxicity || 0) < 5 ? "positive" : "negative"} 
                    isLoading={!summary} 
                />
            </div>

            <TableToolbar
                searchPlaceholder="Search moderation reason..."
                searchValue={searchTerm}
                onSearchChange={setSearchTerm}
            >
                <div style={{ display: 'flex', gap: '8px' }}>
                    {[
                        { id: 'all', label: 'All Content' },
                        { id: 'event', label: 'Events' },
                        { id: 'campaign', label: 'Campaigns' },
                        { id: 'forum_message', label: 'Messages' },
                        { id: 'forum', label: 'Forums' }
                    ].map(type => (
                        <button 
                            key={type.id}
                            className={`${adminStyles.chip} ${typeFilter === type.id ? adminStyles.chipActive : ''}`}
                            onClick={() => setTypeFilter(type.id)}
                        >
                            {type.label}
                        </button>
                    ))}
                </div>
            </TableToolbar>

            {selectedIds.size > 0 && (
                <div className={adminStyles.bulkBar}>
                    <span>{selectedIds.size} item{selectedIds.size > 1 ? 's' : ''} selected</span>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button className={adminStyles.bulkApprove} onClick={handleBulkApprove}>
                            Approve All
                        </button>
                        <button className={adminStyles.bulkReject} onClick={handleBulkReject}>
                            Reject All
                        </button>
                        <button className={adminStyles.bulkClear} onClick={() => setSelectedIds(new Set())}>
                            Clear
                        </button>
                    </div>
                </div>
            )}

            <ModerationTable
                entries={entries}
                isLoading={isLoading}
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                onApprove={handleApprove}
                onReject={handleReject}
                onViewDetails={(e) => {
                    setSelectedEntry(e);
                    setIsDetailModalOpen(true);
                }}
                selectedIds={selectedIds}
                onSelect={handleSelectEntry}
                onSelectAll={handleSelectAll}
            />

            <ModerationDetailModal 
                isOpen={isDetailModalOpen}
                onClose={() => setIsDetailModalOpen(false)}
                entry={selectedEntry}
            />

            <RejectionModal
                isOpen={isRejectionModalOpen}
                onClose={() => setIsRejectionModalOpen(false)}
                onConfirm={selectedEntry ? performRejection : performBulkRejection}
                title={selectedEntry ? `Reject ${selectedEntry.item_type.toUpperCase()}` : `Reject ${selectedIds.size} Items`}
            />
        </div>
    );
}

export default function AdminModerationPage() {
    return (
        <Suspense fallback={<div style={{ padding: 'var(--spacing-xl)', opacity: 0.6 }}>Loading moderation queue...</div>}>
            <ModerationContent />
        </Suspense>
    );
}
