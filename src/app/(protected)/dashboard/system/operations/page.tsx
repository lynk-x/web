"use client";

/**
 * System Activity control dashboard.
 * Provides system-wide audit logging and asynchronous job queue monitoring.
 */

import { getErrorMessage } from '@/utils/error';
import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import adminStyles from '../page.module.css';
import AuditTable, { AuditLog } from '@/components/system/audit/AuditTable';
import TableToolbar from '@/components/shared/TableToolbar';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/shared/Tabs';
import MultiSelectDropdown from '@/components/shared/MultiSelectDropdown';
import SystemJobsTab from '@/components/system/audit/SystemJobsTab';
import PageHeader from '@/components/dashboard/PageHeader';
import StatCard from '@/components/dashboard/StatCard';
import DateRangeRow from '@/components/shared/DateRangeRow';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import { useUrlTab } from '@/hooks/useUrlTab';
import { usePagination } from '@/hooks/usePagination';

function JobsOperationsContent() {
    const { showToast } = useToast();
    const supabase = useMemo(() => createClient(), []);

    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [actionTypes, setActionTypes] = useState<string[]>([]);
    const [, setIsLoading] = useState(true);
    const [isStatsLoading, setIsStatsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [actionFilter, setActionFilter] = useState<string[]>([]);
    const [jobStatusFilter, setJobStatusFilter] = useState<string[]>([]);
    const [activeTab, handleTabChange] = useUrlTab('tab', 'audit', { mode: 'push' });
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [stats, setStats] = useState<{
        total_actions?: number;
        active_admins?: number;
        critical_events?: number;
        top_action?: string;
        total_logs_24h?: number;
        unique_actors_24h?: number;
        critical_events_24h?: number;
        failed_jobs?: number;
    } | null>(null);
    const itemsPerPage = useResponsivePageSize({ chromeHeight: 560 });
    const { currentPage, setCurrentPage, setTotalCount, totalPages } = usePagination(
        itemsPerPage,
        [searchTerm, actionFilter, startDate, endDate, itemsPerPage]
    );

    const fetchLogs = useCallback(async () => {
        setIsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_admin_audit_logs', {
                p_params: {
                    action: actionFilter.length === 1 ? actionFilter[0] : 'all',
                    limit: itemsPerPage,
                    offset: (currentPage - 1) * itemsPerPage,
                    from: startDate ? new Date(startDate).toISOString() : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
                    to: endDate ? new Date(endDate).toISOString() : new Date().toISOString()
                }
            });

            if (error) throw error;

            const logsData = (data.logs || []) as Array<{
                id: string;
                action: string;
                actor?: { full_name?: string; user_name?: string; email?: string } | null;
                target_id?: string | null;
                target_type?: string | null;
                created_at: string;
                details?: { old_value?: unknown; new_value?: unknown } | null;
            }>;
            const mappedLogs = logsData.map((l) => ({
                id: l.id,
                action: l.action,
                actor: {
                    name: l.actor?.full_name || l.actor?.user_name || 'System',
                    email: l.actor?.email || 'N/A'
                },
                target: l.target_id?.slice(0, 8) || 'N/A',
                targetType: l.target_type || 'Unknown',
                timestamp: new Date(l.created_at).toLocaleString(),
                changes: (l.details?.old_value || l.details?.new_value) ? {
                    [l.target_type || 'object']: { 
                        old: l.details.old_value, 
                        new: l.details.new_value 
                    }
                } : undefined,
                details: l.details ? JSON.stringify(l.details, null, 2) : undefined
            }));
            setLogs(mappedLogs);

            setTotalCount(data.total_count || 0);

            // Populate action-type filter dropdown
            const { data: actions } = await supabase.schema('api').rpc('get_unique_audit_actions');
            if (actions) {
                setActionTypes(actions);
            }
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load logs', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, showToast, actionFilter, currentPage, itemsPerPage, startDate, endDate, setTotalCount]);

    const fetchStats = useCallback(async () => {
        setIsStatsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_admin_audit_stats');
            if (error) throw error;
            setStats(data);
        } catch (err: unknown) {
            console.error('Failed to fetch audit stats', err);
        } finally {
            setIsStatsLoading(false);
        }
    }, [supabase]);

    useEffect(() => {
        fetchStats();
    }, [fetchStats]);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    const filteredLogs = logs.filter(log => {
        if (!searchTerm) return true;
        return (
            log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
            log.actor.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            log.target.toLowerCase().includes(searchTerm.toLowerCase())
        );
    });

    return (
        <div className={adminStyles.container}>
            <PageHeader 
                title="Activity"
                subtitle="Monitor global platform audit logs and track cron asynchronous job queue execution status."
            />

            <div className={adminStyles.statsGrid}>
                <StatCard 
                    label="Actions (24h)" 
                    value={stats?.total_logs_24h ?? null} 
                    change="System events"
                    trend="neutral"
                    isLoading={isStatsLoading}
                />
                <StatCard 
                    label="Unique Actors" 
                    value={stats?.unique_actors_24h ?? null} 
                    change="Active administrators"
                    trend="neutral"
                    isLoading={isStatsLoading}
                />
                <StatCard 
                    label="Critical Events" 
                    value={stats?.critical_events_24h ?? null} 
                    change="Deletions & config"
                    trend={(stats?.critical_events_24h ?? 0) > 10 ? "negative" : "positive"}
                    isLoading={isStatsLoading}
                />
                <StatCard 
                    label="Failed Jobs" 
                    value={stats?.failed_jobs ?? null} 
                    change="Requires attention"
                    trend={(stats?.failed_jobs ?? 0) > 0 ? "negative" : "positive"}
                    isLoading={isStatsLoading}
                />
            </div>

            <TableToolbar
                searchPlaceholder="Search action, actor or target..."
                searchValue={searchTerm}
                onSearchChange={setSearchTerm}
                activeFilterCount={(activeTab === 'audit' ? (actionFilter.length > 0 ? 1 : 0) : (jobStatusFilter.length > 0 ? 1 : 0)) + (startDate || endDate ? 1 : 0)}
                filters={
                    <DateRangeRow 
                        startDate={startDate}
                        endDate={endDate}
                        onStartDateChange={setStartDate}
                        onEndDateChange={setEndDate}
                        onClear={() => { setStartDate(''); setEndDate(''); }}
                    />
                }
                mobileFilters={
                    <>
                        <DateRangeRow 
                            startDate={startDate}
                            endDate={endDate}
                            onStartDateChange={setStartDate}
                            onEndDateChange={setEndDate}
                            onClear={() => { setStartDate(''); setEndDate(''); }}
                        />
                        {activeTab === 'audit' ? (
                            <MultiSelectDropdown
                                label="Action"
                                allLabel="All Actions"
                                options={actionTypes.slice(0, 6).map(type => ({
                                    value: type,
                                    label: type.replace(/_/g, ' ')
                                }))}
                                selectedValues={actionFilter}
                                onChange={setActionFilter}
                            />
                        ) : (
                            <MultiSelectDropdown
                                label="Job Status"
                                allLabel="All Jobs"
                                options={[
                                    { value: 'queued', label: 'Queued' },
                                    { value: 'running', label: 'Running' },
                                    { value: 'completed', label: 'Completed' },
                                    { value: 'failed', label: 'Failed' },
                                ]}
                                selectedValues={jobStatusFilter}
                                onChange={setJobStatusFilter}
                            />
                        )}
                    </>
                }
            />

            <Tabs value={activeTab} onValueChange={handleTabChange}>
                <div className={adminStyles.tabsHeaderRow} style={{ borderBottom: 'none', marginTop: '16px' }}>
                    <TabsList>
                        <TabsTrigger value="audit">System Audit Logs</TabsTrigger>
                        <TabsTrigger value="jobs">Queue Monitoring</TabsTrigger>
                    </TabsList>
                    {activeTab === 'audit' ? (
                        <MultiSelectDropdown
                            desktopOnly
                            label="Action"
                            allLabel="All Actions"
                            options={actionTypes.slice(0, 6).map(type => ({
                                value: type,
                                label: type.replace(/_/g, ' ')
                            }))}
                            selectedValues={actionFilter}
                            onChange={setActionFilter}
                        />
                    ) : (
                        <MultiSelectDropdown
                            desktopOnly
                            label="Job Status"
                            allLabel="All Jobs"
                            options={[
                                { value: 'queued', label: 'Queued' },
                                { value: 'running', label: 'Running' },
                                { value: 'completed', label: 'Completed' },
                                { value: 'failed', label: 'Failed' },
                            ]}
                            selectedValues={jobStatusFilter}
                            onChange={setJobStatusFilter}
                        />
                    )}
                </div>

                <div style={{ marginTop: '24px' }}>
                    <TabsContent value="audit">
                        <AuditTable
                            logs={filteredLogs}
                            currentPage={currentPage}
                            totalPages={totalPages}
                            onPageChange={setCurrentPage}
                        />
                    </TabsContent>

                    <TabsContent value="jobs">
                        <SystemJobsTab statusFilter={jobStatusFilter.length === 1 ? jobStatusFilter[0] : 'all'} />
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    );
}

export default function JobsOperationsPage() {
    return (
        <Suspense fallback={<div className={adminStyles.loading}>Loading Operations Dashboard...</div>}>
            <JobsOperationsContent />
        </Suspense>
    );
}
