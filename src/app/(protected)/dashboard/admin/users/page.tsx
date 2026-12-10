"use client";

import { getErrorMessage } from '@/utils/error';
import { useState, useEffect, useMemo, Suspense, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import styles from './page.module.css';
import adminStyles from '../page.module.css';
import AccountTable from '@/components/admin/users/AccountTable';
import TableToolbar from '@/components/shared/TableToolbar';
import sharedStyles from '@/components/dashboard/DashboardShared.module.css';
import PageHeader from '@/components/dashboard/PageHeader';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import StatCard from '@/components/dashboard/StatCard';
import { useDebounce } from '@/hooks/useDebounce';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import { usePagination } from '@/hooks/usePagination';
import { useResolvedCountryFilter } from '@/hooks/useResolvedCountryFilter';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { useUrlTab } from '@/hooks/useUrlTab';
import KYCTab from '@/components/admin/users/KYCTab';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/shared/Tabs';
import MultiSelectDropdown from '@/components/shared/MultiSelectDropdown';
import Select from '@/components/shared/Select';
import DateRangeRow from '@/components/shared/DateRangeRow';
import BulkActionsBar from '@/components/shared/BulkActionsBar';
import type { AdminAccount } from '@/types/admin';
import { useOrganization } from '@/context/OrganizationContext';

function AccountsContent() {
    const searchParams = useSearchParams();
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const { activeAccount } = useOrganization();

    const [accounts, setAccounts] = useState<AdminAccount[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
    const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || 'all');
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [activeTab, handleTabChange] = useUrlTab('tab', 'accounts', { validValues: ['accounts', 'kyc'] });
    const [kycStatusFilter, setKycStatusFilter] = useState('pending');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    interface AdminSummary {
        total: number;
        kyc_pending: number;
        growth_30d: number;
        churn_30d: number;
    }
    const [summary, setSummary] = useState<AdminSummary | null>(null);

    const debouncedSearch = useDebounce(searchTerm, 500);
    const itemsPerPage = useResponsivePageSize({ chromeHeight: 560 });

    const resolvedCountryFilter = useResolvedCountryFilter(activeAccount);

    const { currentPage, setCurrentPage, setTotalCount, totalPages } = usePagination(
        itemsPerPage,
        [debouncedSearch, typeFilter, statusFilter, resolvedCountryFilter, startDate, endDate, itemsPerPage]
    );

    const fetchSummary = useCallback(async () => {
        const { data, error } = await supabase.schema('api').rpc('get_stat_summary', {
            p_domain: 'users',
            p_country_code: resolvedCountryFilter
        });
        if (!error && data) setSummary(data);
    }, [supabase, resolvedCountryFilter]);

    const fetchAccounts = useCallback(async () => {
        setIsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_admin_accounts', {
                p_search: debouncedSearch.trim(),
                p_type: typeFilter,
                p_status: statusFilter.length === 1 ? statusFilter[0] : 'all',
                p_country_code: resolvedCountryFilter,
                p_offset: (currentPage - 1) * itemsPerPage,
                p_limit: itemsPerPage
            });

            if (error) throw error;

            setAccounts(data || []);
            setTotalCount(data?.[0]?.total_count || 0);
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load accounts database.', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, showToast, debouncedSearch, typeFilter, statusFilter, resolvedCountryFilter, currentPage, itemsPerPage, setTotalCount]);

    useEffect(() => {
        fetchAccounts();
    }, [fetchAccounts]);

    useEffect(() => {
        fetchSummary();
    }, [fetchSummary]);

    const handleBulkAccountStatusUpdate = async (newStatus: string) => {
        if (selectedIds.size === 0) return;

        const actionLabel = newStatus.replace(/_/g, ' ');
        if (!await confirm(`Are you sure you want to ${actionLabel} ${selectedIds.size} accounts?`)) return;

        showToast(`Updating ${selectedIds.size} accounts...`, 'info');
        try {
            const { error } = await supabase.schema('api').rpc('bulk_update_account_status', {
                p_account_ids: Array.from(selectedIds),
                p_status: newStatus,
                p_reason: `Bulk ${actionLabel} via Admin Identity Dashboard.`
            });

            if (error) throw error;

            showToast(`Successfully updated ${selectedIds.size} accounts.`, 'success');
            fetchAccounts();
            fetchSummary();
            setSelectedIds(new Set());
        } catch (err) {
            showToast(getErrorMessage(err) || 'Failed to perform bulk update.', 'error');
        }
    };

    return (
        <div className={sharedStyles.container}>
            {ConfirmDialog}
            <PageHeader 
                title="Identity & Compliance" 
                subtitle="Manage organizational accounts, KYC status and system access." 
                actionLabel="Create Account"
                actionHref="/dashboard/admin/users/create"
                actionIcon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" style={{ marginRight: '8px' }}>
                        <line x1="12" y1="5" x2="12" y2="19"></line>
                        <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                }
            />

            <div className={sharedStyles.statsGrid}>
                <StatCard
                    label="Total Accounts"
                    value={summary?.total || 0}
                    change="Platform entities"
                    isLoading={isLoading}
                />
                <StatCard
                    label="Pending KYC"
                    value={summary?.kyc_pending || 0}
                    change="Verifications needed"
                    trend="negative"
                    isLoading={isLoading}
                />
                <StatCard
                    label="Growth (30d)"
                    value={summary?.growth_30d || 0}
                    change="New accounts"
                    trend="positive"
                    isLoading={isLoading}
                />
                <StatCard
                    label="Churn (30d)"
                    value={summary?.churn_30d || 0}
                    change="Deleted accounts"
                    trend="negative"
                    isLoading={isLoading}
                />
            </div>

            <TableToolbar 
                searchPlaceholder="Search accounts, names or emails..." 
                searchValue={searchTerm} 
                onSearchChange={setSearchTerm}
                activeFilterCount={
                    (activeTab === 'accounts'
                        ? (typeFilter !== 'all' ? 1 : 0) + (statusFilter.length > 0 ? 1 : 0)
                        : (kycStatusFilter !== 'all' ? 1 : 0)) +
                    (startDate || endDate ? 1 : 0)
                }
                filters={
                    <>
                        {activeTab === 'accounts' && (
                            <div style={{ display: 'flex', gap: '8px' }}>
                                <Select 
                                    value={typeFilter}
                                    onChange={(e) => setTypeFilter(e.target.value)}
                                    options={[
                                        { value: 'all', label: 'All Types' },
                                        { value: 'organizer', label: 'Organizers' },
                                        { value: 'advertiser', label: 'Advertisers' },
                                        { value: 'attendee', label: 'Attendees' }
                                    ]}
                                />
                            </div>
                        )}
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
                    </>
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
                        {activeTab === 'accounts' ? (
                            <>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                    <Select 
                                        value={typeFilter}
                                        onChange={(e) => setTypeFilter(e.target.value)}
                                        options={[
                                            { value: 'all', label: 'All Types' },
                                            { value: 'organizer', label: 'Organizers' },
                                            { value: 'advertiser', label: 'Advertisers' },
                                            { value: 'attendee', label: 'Attendees' }
                                        ]}
                                    />
                                </div>
                                <MultiSelectDropdown
                                    options={[
                                        { value: 'active', label: 'Active' },
                                        { value: 'suspended', label: 'Suspended' },
                                        { value: 'frozen', label: 'Frozen' },
                                    ]}
                                    selectedValues={statusFilter}
                                    onChange={setStatusFilter}
                                />
                            </>
                        ) : (
                            <MultiSelectDropdown
                                options={[
                                    { value: 'pending', label: 'Pending' },
                                    { value: 'under_review', label: 'Under Review' },
                                    { value: 'approved', label: 'Approved' },
                                    { value: 'rejected', label: 'Rejected' },
                                ]}
                                selectedValues={kycStatusFilter === 'all' ? [] : [kycStatusFilter]}
                                onChange={(vals) => setKycStatusFilter(vals.length === 1 ? vals[0] : 'all')}
                            />
                        )}
                    </>
                }
            />

            <Tabs value={activeTab} onValueChange={handleTabChange} className={styles.tabs}>
                <div className={adminStyles.tabsHeaderRow}>
                    <TabsList>
                        <TabsTrigger value="accounts">Accounts & Users</TabsTrigger>
                        <TabsTrigger value="kyc">KYC Queue</TabsTrigger>
                    </TabsList>
                    {activeTab === 'accounts' ? (
                        <MultiSelectDropdown
                            desktopOnly
                            options={[
                                { value: 'active', label: 'Active' },
                                { value: 'suspended', label: 'Suspended' },
                                { value: 'frozen', label: 'Frozen' },
                            ]}
                            selectedValues={statusFilter}
                            onChange={setStatusFilter}
                        />
                    ) : (
                        <MultiSelectDropdown
                            desktopOnly
                            options={[
                                { value: 'pending', label: 'Pending' },
                                { value: 'under_review', label: 'Under Review' },
                                { value: 'approved', label: 'Approved' },
                                { value: 'rejected', label: 'Rejected' },
                            ]}
                            selectedValues={kycStatusFilter === 'all' ? [] : [kycStatusFilter]}
                            onChange={(vals) => setKycStatusFilter(vals.length === 1 ? vals[0] : 'all')}
                        />
                    )}
                </div>
                        <TabsTrigger value="kyc">KYC Workspace</TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="accounts">
                    <BulkActionsBar
                        selectedCount={selectedIds.size}
                        actions={[
                            { 
                                label: 'Activate Selected', 
                                onClick: () => handleBulkAccountStatusUpdate('active'),
                                variant: 'success'
                            },
                            { 
                                label: 'Freeze Selected', 
                                onClick: () => handleBulkAccountStatusUpdate('frozen'),
                                variant: 'danger'
                            },
                            { 
                                label: 'Suspend Selected', 
                                onClick: () => handleBulkAccountStatusUpdate('temporarily_suspended'),
                                variant: 'danger'
                            },
                            { 
                                label: 'Permanently Suspend Selected', 
                                onClick: () => handleBulkAccountStatusUpdate('permanently_suspended'),
                                variant: 'danger'
                            }
                        ]}
                        onCancel={() => setSelectedIds(new Set())}
                        itemTypeLabel="accounts"
                    />

                    <div className={adminStyles.container}>
                        <AccountTable 
                            accounts={accounts}
                            isLoading={isLoading}
                            currentPage={currentPage}
                            totalPages={totalPages}
                            onPageChange={setCurrentPage}
                            onRefresh={fetchAccounts}
                            selectedIds={selectedIds}
                            onSelect={(id) => {
                                const next = new Set(selectedIds);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                setSelectedIds(next);
                            }}
                            onSelectAll={() => {
                                if (selectedIds.size === accounts.length) {
                                    setSelectedIds(new Set());
                                } else {
                                    setSelectedIds(new Set(accounts.map(a => a.id)));
                                }
                            }}
                        />
                    </div>
                </TabsContent>

                <TabsContent value="kyc">
                    <KYCTab searchTerm={searchTerm} onSearchChange={setSearchTerm} statusFilter={kycStatusFilter} />
                </TabsContent>
            </Tabs>

        </div>
    );
}

export default function AdminIdentityPage() {
    return (
        <Suspense fallback={<div className={adminStyles.loading}>Loading Identity...</div>}>
            <AccountsContent />
        </Suspense>
    );
}
