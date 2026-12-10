"use client";

import { getErrorMessage } from '@/utils/error';
import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import MultiSelectDropdown from '@/components/shared/MultiSelectDropdown';
import { useModerationAction } from '@/hooks/useModerationAction';
import styles from './page.module.css';
import adminStyles from '../page.module.css';
import ForumTable, { ForumThread } from '@/components/admin/forums/ForumTable';
import ForumMembersTab from '@/components/admin/forums/ForumMembersTab';
import PageHeader from '@/components/dashboard/PageHeader';
import Modal from '@/components/shared/Modal';
import ReportTable from '@/components/admin/moderation/ReportTable';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/shared/Tabs';

import { Report } from '@/types/admin';
import type { ActionItem } from '@/types/shared';

import TableToolbar from '@/components/shared/TableToolbar';
import DateRangeRow from '@/components/shared/DateRangeRow';
import BulkActionsBar, { BulkAction } from '@/components/shared/BulkActionsBar';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import StatCard from '@/components/dashboard/StatCard';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { useOrganization } from '@/context/OrganizationContext';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import { usePagination } from '@/hooks/usePagination';
import { useResolvedCountryFilter } from '@/hooks/useResolvedCountryFilter';
import { useUrlTab } from '@/hooks/useUrlTab';

interface ForumAnalyticsRow {
    id: string;
    created_at: string;
    reference: string;
    event_title: string;
    event_id: string;
    status: ForumThread['status'];
    channels_count?: string | number | null;
    message_count?: string | number | null;
    media_count?: string | number | null;
    reports_count?: string | number | null;
    escalated_reports_count?: string | number | null;
    oldest_report_at?: string | null;
}

function ForumsContent() {
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const { executeAction } = useModerationAction();
    const { activeAccount } = useOrganization();

    const resolvedCountryFilter = useResolvedCountryFilter(activeAccount);

    const [viewerConfig, setViewerConfig] = useState<{
        isOpen: boolean, 
        type: 'edit' | 'reports', 
        thread?: ForumThread
    }>({
        isOpen: false,
        type: 'edit'
    });


    const [threads, setThreads] = useState<ForumThread[]>([]);
    const [summary, setSummary] = useState<{ total?: number; total_30d?: number; active?: number; flagged?: number; messages?: number; open?: number; open_30d?: number; pending?: number; locked?: number; total_messages?: number } | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [memberStartDate, setMemberStartDate] = useState('');
    const [memberEndDate, setMemberEndDate] = useState('');
    const [selectedThreadIds, setSelectedThreadIds] = useState<Set<string>>(new Set());
    const [activeTab, handleTabChange] = useUrlTab('tab', 'forums', { validValues: ['forums', 'members'] });
    const itemsPerPage = useResponsivePageSize({ chromeHeight: 560 });
    const { currentPage, setCurrentPage, setTotalCount, totalPages } = usePagination(itemsPerPage);

    // All forum data is loaded once via the secure RPC, then paginated/filtered client-side.
    // Direct reads of analytics.mv_forum_performance are blocked by REVOKE to authenticated.
    const [allForums, setAllForums] = useState<ForumAnalyticsRow[]>([]);

    const fetchDashboardSummary = useCallback(async () => {
        const { data, error } = await supabase.schema('api').rpc('get_stat_summary', {
            p_domain: 'forums',
            p_country_code: resolvedCountryFilter
        });
        if (!error && data) {
            setSummary(data);
        }
    }, [supabase, resolvedCountryFilter]);

    useEffect(() => {
        fetchDashboardSummary();
    }, [fetchDashboardSummary]);

    useEffect(() => {
        const fetchForumsData = async () => {
            setIsLoading(true);
            try {
                const { data, error } = await supabase.schema('api').rpc('get_admin_analytics', {
                    p_category: 'forums',
                    p_params: { country_code: resolvedCountryFilter }
                });
                if (error) throw error;

                const rows: ForumAnalyticsRow[] = (data || []) as ForumAnalyticsRow[];
                setAllForums(rows);
            } catch (err) {
                showToast(getErrorMessage(err) || 'Failed to load forum management data.', 'error');
            } finally {
                setIsLoading(false);
            }
        };

        fetchForumsData();
    }, [supabase, showToast, resolvedCountryFilter]);

    // Client-side filter & paginate from the cached full list
    useEffect(() => {
        let filtered = allForums;
        if (searchTerm) {
            filtered = filtered.filter((f) =>
                f.event_title?.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }
        if (statusFilter !== 'all') {
            filtered = filtered.filter((f) => f.status === statusFilter);
        }
        if (startDate) {
            const from = new Date(startDate).getTime();
            filtered = filtered.filter((f) => new Date(f.created_at).getTime() >= from);
        }
        if (endDate) {
            const to = new Date(endDate).getTime() + 24 * 60 * 60 * 1000 - 1;
            filtered = filtered.filter((f) => new Date(f.created_at).getTime() <= to);
        }
        setTotalCount(filtered.length);

        const from = (currentPage - 1) * itemsPerPage;
        const page = filtered.slice(from, from + itemsPerPage);

        setThreads(page.map((f) => ({
            id: f.id,
            createdAt: f.created_at,
            reference: f.reference,
            title: f.event_title + ' Forum',
            eventName: f.event_title,
            eventId: f.event_id,
            status: f.status,
            channelsCount: parseInt(String(f.channels_count ?? 0), 10) || 0,
            messageCount: parseInt(String(f.message_count ?? 0), 10) || 0,
            mediaCount: parseInt(String(f.media_count ?? 0), 10) || 0,
            reportsCount: parseInt(String(f.reports_count ?? 0), 10) || 0,
            escalatedCount: parseInt(String(f.escalated_reports_count ?? 0), 10) || 0,
            oldestReportAt: f.oldest_report_at ?? undefined,
        })));
    }, [allForums, searchTerm, statusFilter, startDate, endDate, currentPage, itemsPerPage, setTotalCount]);

    const paginatedThreads = threads;

    // Reset pagination when filter changes
    useEffect(() => {
        setCurrentPage(1);
        setSelectedThreadIds(new Set());
    }, [searchTerm, statusFilter, startDate, endDate, setCurrentPage]);

    // Selection Logic
    const handleSelectThread = (id: string) => {
        const newSelected = new Set(selectedThreadIds);
        if (newSelected.has(id)) {
            newSelected.delete(id);
        } else {
            newSelected.add(id);
        }
        setSelectedThreadIds(newSelected);
    };

    const handleSelectAll = () => {
        if (selectedThreadIds.size === paginatedThreads.length) {
            setSelectedThreadIds(new Set());
        } else {
            const newSelected = new Set(selectedThreadIds);
            paginatedThreads.forEach(thread => newSelected.add(thread.id));
            setSelectedThreadIds(newSelected);
        }
    };

    const handleUpdateStatus = async (newStatus: string) => {
        const count = selectedThreadIds.size;
        await executeAction(
            () => supabase.schema('api').rpc('bulk_update_forum_status', {
                p_forum_ids: Array.from(selectedThreadIds),
                p_forum_created_ats: allForums
                    .filter(f => selectedThreadIds.has(f.id))
                    .map(f => f.created_at),
                p_status: newStatus
            }),
            {
                loadingMessage: `Updating ${count} forums to ${newStatus}...`,
                successMessage: `Successfully moved ${count} forums to ${newStatus}`,
                onSuccess: () => {
                    setThreads(prev => prev.map(t =>
                        selectedThreadIds.has(t.id) ? { ...t, status: newStatus as ForumThread['status'] } : t
                    ));
                    setSelectedThreadIds(new Set());
                }
            }
        );
    };

    const handleBulkDelete = async () => {
        if (!await confirm(`Are you sure? This will delete ${selectedThreadIds.size} forums. This action cannot be undone.`)) return;
        await executeAction(
            () => supabase.schema('api').rpc('bulk_update_forum_status', {
                p_forum_ids: Array.from(selectedThreadIds),
                p_forum_created_ats: allForums
                    .filter(f => selectedThreadIds.has(f.id))
                    .map(f => f.created_at),
                p_status: 'archived'
            }),
            {
                loadingMessage: `Deleting ${selectedThreadIds.size} forums...`,
                successMessage: `Archived ${selectedThreadIds.size} forums`,
                onSuccess: () => {
                    setThreads(prev => prev.map(t =>
                        selectedThreadIds.has(t.id) ? { ...t, status: 'archived' as ForumThread['status'] } : t
                    ));
                    setSelectedThreadIds(new Set());
                }
            }
        );
    };

    const handleSingleStatusUpdate = async (id: string, newStatus: string) => {
        await executeAction(
            () => supabase.schema('api').rpc('bulk_update_forum_status', {
                p_forum_ids: [id],
                p_forum_created_ats: [threads.find(t => t.id === id)?.createdAt],
                p_status: newStatus
            }),
            {
                loadingMessage: 'Updating status...',
                successMessage: 'Forum status updated',
                onSuccess: () => {
                    setThreads(prev => prev.map(t => t.id === id ? { ...t, status: newStatus as ForumThread['status'] } : t));
                }
            }
        );
    };

    const bulkActions: BulkAction[] = [
        // Status values match the forum_status DB enum (lowercase snake_case)
        { label: 'Set Read Only', onClick: () => handleUpdateStatus('read_only'), icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> },
        { label: 'Archive Selection', onClick: () => handleUpdateStatus('archived') },
        { label: 'Delete Selection', onClick: handleBulkDelete, variant: 'danger' }
    ];

    return (
        <div className={adminStyles.container}>
            {ConfirmDialog}
            <PageHeader
                title="Forum Management"
                subtitle="Monitor and moderate event forums and messages."
                primaryAction={{ label: '+ Create Forum', href: '/dashboard/admin/forums/create' }}
            />

            <div className={adminStyles.statsGrid}>
                <StatCard 
                    label="Total Forums (T30)" 
                    value={summary?.total_30d ?? 0} 
                    change="Volume created"
                    trend="neutral"
                    isLoading={!summary} 
                />
                <StatCard 
                    label="Open Forums (T30)" 
                    value={summary?.open_30d ?? 0} 
                    change="Active interaction"
                    trend="positive"
                    isLoading={!summary} 
                />
                <StatCard 
                    label="Pending Review" 
                    value={summary?.pending ?? 0} 
                    change="Requires attention"
                    trend={(summary?.pending ?? 0) > 0 ? "negative" : "positive"}
                    isLoading={!summary} 
                />
                <StatCard 
                    label="Flagged Forums" 
                    value={summary?.flagged ?? 0} 
                    change="Moderated read-only"
                    trend="negative"
                    isLoading={!summary} 
                />
            </div>

            {activeTab === 'forums' && (
                <TableToolbar
                    searchPlaceholder="Search forum name or event..."
                    searchValue={searchTerm}
                    onSearchChange={setSearchTerm}
                    activeFilterCount={(statusFilter !== 'all' ? 1 : 0) + (startDate || endDate ? 1 : 0)}
                    filters={
                        <DateRangeRow
                            startDate={startDate}
                            endDate={endDate}
                            onStartDateChange={setStartDate}
                            onEndDateChange={setEndDate}
                            onClear={() => {
                                setStartDate('');
                                setEndDate('');
                            }}
                        />
                    }
                    mobileFilters={
                        <>
                            <DateRangeRow
                                startDate={startDate}
                                endDate={endDate}
                                onStartDateChange={setStartDate}
                                onEndDateChange={setEndDate}
                                onClear={() => {
                                    setStartDate('');
                                    setEndDate('');
                                }}
                            />
                            <MultiSelectDropdown
                                options={[
                                    { value: 'open', label: 'Open' },
                                    { value: 'read_only', label: 'Read Only' },
                                    { value: 'archived', label: 'Archived' },
                                ]}
                                selectedValues={statusFilter === 'all' ? [] : [statusFilter]}
                                onChange={(vals) => setStatusFilter(vals.length === 1 ? vals[0] : 'all')}
                            />
                        </>
                    }
                />
            )}

            <Tabs value={activeTab} onValueChange={handleTabChange} className={styles.tabs}>
                <div className={adminStyles.tabsHeaderRow}>
                    <TabsList>
                        <TabsTrigger value="forums">Forums</TabsTrigger>
                        <TabsTrigger value="members">Members</TabsTrigger>
                    </TabsList>

                    {activeTab === 'forums' && (
                        <MultiSelectDropdown
                            desktopOnly
                            options={[
                                { value: 'open', label: 'Open' },
                                { value: 'read_only', label: 'Read Only' },
                                { value: 'archived', label: 'Archived' },
                            ]}
                            selectedValues={statusFilter === 'all' ? [] : [statusFilter]}
                            onChange={(vals) => setStatusFilter(vals.length === 1 ? vals[0] : 'all')}
                        />
                    )}

                    {activeTab === 'members' && (
                        <div className="desktop-only">
                            <DateRangeRow
                                startDate={memberStartDate}
                                endDate={memberEndDate}
                                onStartDateChange={setMemberStartDate}
                                onEndDateChange={setMemberEndDate}
                                onClear={() => {
                                    setMemberStartDate('');
                                    setMemberEndDate('');
                                }}
                            />
                        </div>
                    )}
                </div>

                <TabsContent value="forums">
                    {isLoading ? (
                        <div style={{ padding: '60px', textAlign: 'center', opacity: 0.6 }}>Loading forums...</div>
                    ) : (
                        <>
                            <BulkActionsBar
                                selectedCount={selectedThreadIds.size}
                                actions={bulkActions}
                                onCancel={() => setSelectedThreadIds(new Set())}
                                itemTypeLabel="forums"
                            />

                            <ForumTable
                                threads={paginatedThreads}
                                selectedIds={selectedThreadIds}
                                onSelect={handleSelectThread}
                                onSelectAll={handleSelectAll}
                                currentPage={currentPage}
                                totalPages={totalPages}
                                onPageChange={setCurrentPage}
                                onStatusChange={handleSingleStatusUpdate}
                                onEditForum={(thread) => setViewerConfig({ isOpen: true, type: 'edit', thread })}
                                onViewReports={(thread) => setViewerConfig({ isOpen: true, type: 'reports', thread })}
                            />
                        </>
                    )}
                </TabsContent>

                <TabsContent value="members">
                    <ForumMembersTab
                        startDate={memberStartDate}
                        endDate={memberEndDate}
                        onStartDateChange={setMemberStartDate}
                        onEndDateChange={setMemberEndDate}
                        onClearDates={() => {
                            setMemberStartDate('');
                            setMemberEndDate('');
                        }}
                    />
                </TabsContent>
            </Tabs>
            
            {/* ── Contextual Moderation Modal ── */}
            <Modal
                isOpen={viewerConfig.isOpen}
                onClose={() => setViewerConfig(prev => ({ ...prev, isOpen: false }))}
                title={
                    viewerConfig.type === 'reports' ? `Moderating Reports: ${viewerConfig.thread?.title}` :
                    `Edit Forum: ${viewerConfig.thread?.title}`
                }
                size="large"
            >
                {viewerConfig.type === 'reports' && viewerConfig.thread?.eventId && (
                    <ForumReportsTab eventId={viewerConfig.thread.eventId!} />
                )}

                {viewerConfig.type === 'edit' && viewerConfig.thread && (
                    <div style={{ padding: '40px', textAlign: 'center', opacity: 0.6 }}>
                        Forum configuration and settings will be editable here.
                    </div>
                )}
            </Modal>
        </div>
    );
}

// ─── Sub-Component: ForumReportsTab ──────────────────────────────────────────

function ForumReportsTab({ eventId }: { eventId: string }) {
    const { showToast } = useToast();
    const supabase = useMemo(() => createClient(), []);
    const [reports, setReports] = useState<Report[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const fetchReports = useCallback(async () => {
        setIsLoading(true);
        try {
            const { data, error } = await supabase
                .schema('api')
                .from('v1_reports')
                .select('*')
                .eq('target_event_id', eventId)
                .order('created_at', { ascending: false });

            if (error) throw error;
            setReports((data || []).map(r => ({
                id: r.id,
                targetType: 'event',
                targetId: r.target_event_id,
                title: `Report #${r.reference}`,
                description: (r as { info?: { description?: string } | null }).info?.description || 'No description provided.',
                date: new Date(r.created_at).toLocaleDateString(),
                createdAt: r.created_at,
                reporter: r.reporter_username || 'Anonymous',
                status: r.status,
                reasonId: r.reason_id
            })));
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load reports', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, eventId, showToast]);

    useEffect(() => { fetchReports(); }, [fetchReports]);

    const { executeAction } = useModerationAction();

    const getActions = (report: Report): ActionItem[] => [
        {
            label: 'Resolve',
            variant: 'success',
            icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"></polyline></svg>,
            onClick: () => executeAction(
                () => supabase.schema('api').rpc('bulk_resolve_reports', {
                    p_report_ids: [report.id],
                    p_report_created_at: report.createdAt,
                    p_status: 'resolved',
                }),
                {
                    loadingMessage: 'Resolving report...',
                    successMessage: 'Report resolved',
                    onSuccess: fetchReports
                }
            )
        },
        {
            label: 'Dismiss',
            variant: 'danger',
            icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>,
            onClick: () => executeAction(
                () => supabase.schema('api').rpc('bulk_resolve_reports', {
                    p_report_ids: [report.id],
                    p_report_created_at: report.createdAt,
                    p_status: 'dismissed',
                }),
                {
                    loadingMessage: 'Dismissing report...',
                    successMessage: 'Report dismissed',
                    onSuccess: fetchReports
                }
            )
        }
    ];

    return (
        <ReportTable reports={reports} isLoading={isLoading} getActions={getActions} />
    );
}

export default function AdminForumsPage() {
    return (
        <Suspense fallback={<div className={adminStyles.loading}>Loading Forums...</div>}>
            <ForumsContent />
        </Suspense>
    );
}


