"use client";
import { getErrorMessage } from '@/utils/error';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import styles from './page.module.css';
import PayoutTable from '@/components/features/finance/PayoutTable';
import RefundTable, { type Refund } from '@/components/features/finance/RefundTable';
import PayoutInvoiceModal from '@/components/features/finance/PayoutInvoiceModal';
import ApproveRefundModal from '@/components/features/finance/ApproveRefundModal';
import WalletManager from '@/components/features/finance/WalletManager';
import PaymentMethodsManager from '@/components/features/members/PaymentMethodsManager';
import { useToast } from '@/components/ui/Toast';
import { useOrganization } from '@/context/OrganizationContext';
import { createClient } from '@/utils/supabase/client';
import { Tabs, TabsList, TabsTrigger } from '@/components/shared/Tabs';
import { formatDate } from '@/utils/format';
import { exportToCSV } from '@/utils/export';
import MultiSelectDropdown from '@/components/shared/MultiSelectDropdown';
import PageHeader from '@/components/dashboard/PageHeader';
import StatCard from '@/components/dashboard/StatCard';
import ProductTour from '@/components/dashboard/ProductTour';
import TableToolbar from '@/components/shared/TableToolbar';
import DateRangeRow from '@/components/shared/DateRangeRow';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import type { AccountWallet, Payout } from '@/types/organize';

type TabId = 'wallets' | 'payouts' | 'refunds';

function RevenueContent() {
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const { activeAccount, isLoading: isOrgLoading } = useOrganization();
    const supabase = useMemo(() => createClient(), []);
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();

    const VALID_TABS: TabId[] = ['payouts', 'refunds'];
    const initialTab = (searchParams.get('tab') as TabId) || 'payouts';
    const [activeTab, setActiveTab] = useState<TabId>(
        VALID_TABS.includes(initialTab) ? initialTab : 'wallets'
    );

    const [isSummaryLoading, setIsSummaryLoading] = useState(true);
    const [wallets, setWallets] = useState<AccountWallet[]>([]);
    const [walletStatusFilter, setWalletStatusFilter] = useState<string[]>([]);
    const [selectedPayoutForInvoice, setSelectedPayoutForInvoice] = useState<Payout | null>(null);
    const [stats, setStats] = useState({
        payoutsCompleted: 0,
        payoutsPending: 0,
        refundsPending: 0,
        invoicesAvailable: 0,
    });

    const [isPayoutsLoading, setIsPayoutsLoading] = useState(true);
    const [payoutIds, setPayoutIds] = useState<Set<string>>(new Set());
    const [payouts, setPayouts] = useState<Payout[]>([]);
    const [totalPayouts, setTotalPayouts] = useState(0);
    const [payoutStatusFilter, setPayoutStatusFilter] = useState<string[]>([]);
    const [refundIds, setRefundIds] = useState<Set<string>>(new Set());
    const [refunds, setRefunds] = useState<Refund[]>([]);
    const [totalRefunds, setTotalRefunds] = useState(0);
    const [refundStatusFilter, setRefundStatusFilter] = useState<string[]>([]);
    const [isRefundsLoading, setIsRefundsLoading] = useState(true);
    const [refundToApprove, setRefundToApprove] = useState<Refund | null>(null);
    const itemsPerPage = useResponsivePageSize({ chromeHeight: 560 });
    const [payoutsPage, setPayoutsPage] = useState(1);
    const [refundsPage, setRefundsPage] = useState(1);
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    /* ─ Mapping helpers (separated into two named functions) ─────────────────── */

    const buildPayoutRow = (r: Record<string, unknown>): Payout => ({
        recipient:      String(r.payout_id ?? 'Unknown Payout'),
        id:            String(r.payout_id),
        reference:     String(r.reference ?? r.reference ?? ''),
        eventName:     String(r.event_name ?? ''),
        payableWallet: String(r.wallet_reference ?? ''),
        wallet:        String(r.wallet_reference ?? ''),
        currency:      String(r.currency ?? r.wallet_currency ?? ''),
        amount:        Number(r.amount) || 0,
        fee:           Number(r.fee) || 0,
        netSettlement: r.net_settlement != null ? Number(r.net_settlement) : undefined,
        status:        (String(r.status ?? '') as Payout['status']),
        processedAt:   typeof r.processed_at === 'string' ? r.processed_at : undefined,
        requestedAt:   String(r.requested_at ?? ''),
        createdAt:     String(r.requested_at ?? ''),
    });

    const buildRefundRow = (r: Record<string, unknown>): Refund => ({
        id:             String(r.refund_id ?? r.id ?? ''),
        requestedAtRaw: String(r.requested_at ?? ''),
        reference:      String(r.reference ?? ''),
        event_name:     String(r.event_name ?? ''),
        ticket_code:    String(r.ticket_code ?? ''),
        reason:         typeof r.reason === 'string' ? r.reason : undefined,
        amount:         r.amount != null ? Number(r.amount) : undefined,
        currency:       typeof r.currency === 'string' ? r.currency : undefined,
        ticketPrice:    r.ticket_price != null ? Number(r.ticket_price) : undefined,
        ticketCurrency: typeof r.ticket_currency === 'string' ? r.ticket_currency : undefined,
        status:         String(r.status ?? '') as Refund['status'],
        created_at:     String(r.requested_at ?? ''),
        processed_at:   typeof r.processed_at === 'string' ? r.processed_at : undefined,
    });

    /* ── Data fetch: summary ─────────────────────────────────────────────────── */
    const fetchSummary = useCallback(async () => {
        if (!activeAccount) return;
        setIsSummaryLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_organizer_revenue_summary', {
                p_account_id: activeAccount.id,
            });
            if (error) throw error;
            setWallets((data?.wallets || []).map((w: AccountWallet) => ({ ...w, id: w.currency })));
            setStats({
                payoutsCompleted:  Number(data?.payouts_completed_count) || 0,
                payoutsPending:    Number(data?.payouts_pending_count) || 0,
                refundsPending:    Number(data?.refunds_pending_count) || 0,
                invoicesAvailable: Number(data?.invoices_available_count) || 0,
            });
        } catch (err) {
            console.error('Failed to fetch revenue summary:', err);
        } finally {
            setIsSummaryLoading(false);
        }
    }, [activeAccount, supabase]);

    /* ── Data fetch: payouts ─────────────────────────────────────────────────── */
    const fetchPayouts = useCallback(async () => {
        if (!activeAccount) return;
        setIsPayoutsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_organizer_payouts', {
                p_account_id: activeAccount.id,
                p_status:     payoutStatusFilter.length === 1 ? payoutStatusFilter[0] : undefined,
                p_start_date: startDate ? new Date(startDate).toISOString() : undefined,
                p_end_date:   endDate ? new Date(endDate).toISOString() : undefined,
                p_limit:      itemsPerPage,
                p_offset:     (payoutsPage - 1) * itemsPerPage,
            });
            if (error) throw error;
            const raw = (data as { items?: Record<string, unknown>[]; total?: number } | null);
            const rows = (raw?.items ?? []).filter((row) => String(row.payout_id ?? row.id ?? '')).map(buildPayoutRow);
            setPayouts(rows);
            setTotalPayouts(raw?.total ?? rows.length);
        } catch (err) {
            showToast(getErrorMessage(err) || 'Failed to load payouts.', 'error');
        } finally {
            setIsPayoutsLoading(false);
        }
    }, [activeAccount, supabase, payoutsPage, itemsPerPage, payoutStatusFilter, startDate, endDate, showToast]);

    /* ── Data fetch: refunds ─────────────────────────────────────────────────── */
    const fetchRefunds = useCallback(async () => {
        if (!activeAccount) return;
        setIsRefundsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_organizer_refund_requests', {
                p_account_id: activeAccount.id,
                p_status:     refundStatusFilter.length === 1 ? refundStatusFilter[0] : undefined,
                p_start_date: startDate ? new Date(startDate).toISOString() : undefined,
                p_end_date:   endDate ? new Date(endDate).toISOString() : undefined,
                p_limit:      itemsPerPage,
                p_offset:     (refundsPage - 1) * itemsPerPage,
            });
            if (error) throw error;
            const raw = (data as { items?: Record<string, unknown>[]; total?: number } | null);
            const rows = (raw?.items ?? []).filter((row) => String(row.refund_id ?? row.id ?? '')).map(buildRefundRow);
            setRefunds(rows);
            setTotalRefunds(raw?.total ?? rows.length);
        } catch (err) {
            showToast(getErrorMessage(err) || 'Failed to load refunds.', 'error');
        } finally {
            setIsRefundsLoading(false);
        }
    }, [activeAccount, supabase, refundsPage, itemsPerPage, refundStatusFilter, startDate, endDate, showToast]);

    const handleRejectRefund = async (refund: Refund) => {
        if (!await confirm('Reject this refund request? This cannot be undone.', {
            title: 'Reject Refund',
            confirmLabel: 'Reject'
        })) return;

        try {
            const { error } = await supabase.schema('api').rpc('decide_refund_request', {
                p_refund_id: refund.id,
                p_created_at: refund.requestedAtRaw,
                p_decision: 'rejected',
            });
            if (error) throw error;
            showToast('Refund rejected.', 'success');
            fetchRefunds();
        } catch (err) {
            showToast(getErrorMessage(err) || 'Failed to reject refund.', 'error');
        }
    };

    // Tickets are non-refundable by default — approval is a discretionary
    // exception, so the organizer sets the amount via ApproveRefundModal
    // rather than the platform computing one automatically.
    const handleApproveRefund = async (refund: Refund, amount: number) => {
        try {
            const { error } = await supabase.schema('api').rpc('decide_refund_request', {
                p_refund_id: refund.id,
                p_created_at: refund.requestedAtRaw,
                p_decision: 'approved',
                p_amount: amount,
                p_currency: refund.ticketCurrency ?? refund.currency,
            });
            if (error) throw error;
            showToast('Refund approved.', 'success');
            setRefundToApprove(null);
            fetchRefunds();
        } catch (err) {
            showToast(getErrorMessage(err) || 'Failed to approve refund.', 'error');
        }
    };

    /* ── Effects ─────────────────────────────────────────────────────────────── */
    useEffect(() => {
        if (!isOrgLoading && activeAccount) {
            fetchSummary();
            fetchPayouts();
            fetchRefunds();
        }
    }, [isOrgLoading, activeAccount, fetchSummary, fetchPayouts, fetchRefunds]);

    const handleTabChange = (newTab: string) => {
        setActiveTab(newTab as TabId);
        setPayoutsPage(1);
        setRefundsPage(1);
        setPayoutIds(new Set());
        setRefundIds(new Set());
        setPayoutStatusFilter([]);
        setRefundStatusFilter([]);
        const params = new URLSearchParams(searchParams.toString());
        params.set('tab', newTab);
        router.replace(`${pathname}?${params.toString()}`);
    };

    /* ── Export ──────────────────────────────────────────────────────────────── */
    const handleExport = () => {
        const rows = activeTab === 'payouts' ? payouts : refunds;
        if (rows.length === 0) {
            showToast('No data to export.', 'warning');
            return;
        }
        showToast('Preparing report...', 'info');
        const csvRows = rows.map((r) => {
            if (activeTab === 'payouts') {
                const p = r as Payout;
                return {
                    reference:  p.reference,
                    event:      p.eventName,
                    wallet:     p.payableWallet || p.wallet || "",
                    currency:   p.currency || "",
                    amount:     p.amount,
                    status:     p.status,
                    settled_at: p.processedAt ? formatDate(p.processedAt) : formatDate(p.requestedAt),
                };
            }
            const ref = r as Refund;
            return {
                reference:    ref.reference,
                event:        ref.event_name,
                ticket_code:  ref.ticket_code,
                currency:     ref.currency,
                amount:       ref.amount,
                status:       ref.status,
                requested_at: formatDate(ref.created_at),
            };
        });
        exportToCSV(csvRows, `${activeTab}_report_${activeAccount?.name ?? 'org'}`);
        showToast('Report downloaded.', 'success');
    };

    return (
        <div className={styles.dashboardPage}>
            <PageHeader
                title="Revenue & Payouts"
                subtitle="Track payouts, refund requests and transaction history."
                actionLabel="Generate Report"
                onActionClick={handleExport}
                actionIcon={
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                }
            />

            {/* Stat Cards */}
            <div className={`tour-revenue-stats-grid ${styles.statsGrid}`}>
                <StatCard
                    label="Pending Refunds"
                    value={stats.refundsPending}
                    change="Needs review"
                    trend="negative"
                    isLoading={isSummaryLoading}
                />
                <StatCard
                    label="Pending Payouts"
                    value={stats.payoutsPending}
                    change="In progress"
                    isLoading={isSummaryLoading}
                />
                <StatCard
                    label="Total Payouts"
                    value={stats.payoutsCompleted}
                    change="Completed"
                    isLoading={isSummaryLoading}
                />
                <StatCard
                    label="Invoices Available"
                    value={stats.invoicesAvailable}
                    change="All time"
                    isLoading={isSummaryLoading}
                />
            </div>

            {activeTab !== 'wallets' ? (
                <TableToolbar
                    searchValue=""
                    onSearchChange={() => {}}
                    searchPlaceholder={`Search ${activeTab}...`}
                    activeFilterCount={(activeTab === 'payouts' ? (payoutStatusFilter.length > 0 ? 1 : 0) : (refundStatusFilter.length > 0 ? 1 : 0)) + (startDate || endDate ? 1 : 0)}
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
                            {activeTab === 'payouts' ? (
                                <MultiSelectDropdown
                                    options={[
                                        { value: 'requested', label: 'Requested' },
                                        { value: 'processing', label: 'Processing' },
                                        { value: 'completed', label: 'Completed' },
                                        { value: 'failed', label: 'Failed' },
                                        { value: 'rejected', label: 'Rejected' },
                                    ]}
                                    selectedValues={payoutStatusFilter}
                                    onChange={(vals) => { setPayoutStatusFilter(vals); setPayoutsPage(1); }}
                                />
                            ) : (
                                <MultiSelectDropdown
                                    options={[
                                        { value: 'pending', label: 'Pending' },
                                        { value: 'approved', label: 'Approved' },
                                        { value: 'rejected', label: 'Rejected' },
                                        { value: 'processed', label: 'Processed' },
                                    ]}
                                    selectedValues={refundStatusFilter}
                                    onChange={(vals) => { setRefundStatusFilter(vals); setRefundsPage(1); }}
                                />
                            )}
                        </>
                    }
                />
            ) : (
                <TableToolbar
                    activeFilterCount={walletStatusFilter.length > 0 ? 1 : 0}
                    mobileFilters={
                        <MultiSelectDropdown
                            options={[
                                { value: 'active', label: 'Active' },
                                { value: 'frozen', label: 'Frozen' },
                                { value: 'restricted', label: 'Restricted' },
                            ]}
                            selectedValues={walletStatusFilter}
                            onChange={setWalletStatusFilter}
                        />
                    }
                />
            )}

            <Tabs value={activeTab} onValueChange={handleTabChange}>
                <div className="tour-revenue-tabs" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--spacing-sm)' }}>
                    <TabsList style={{ marginBottom: 0 }}>
                        <TabsTrigger value="wallets">Wallets</TabsTrigger>
                        <TabsTrigger value="payouts">Payouts</TabsTrigger>
                        <TabsTrigger value="refunds">Refunds</TabsTrigger>
                    </TabsList>
                    {activeTab === 'wallets' && (
                        <MultiSelectDropdown
                            desktopOnly
                            options={[
                                { value: 'active', label: 'Active' },
                                { value: 'frozen', label: 'Frozen' },
                                { value: 'restricted', label: 'Restricted' },
                            ]}
                            selectedValues={walletStatusFilter}
                            onChange={setWalletStatusFilter}
                        />
                    )}
                    {activeTab === 'payouts' && (
                        <MultiSelectDropdown
                            desktopOnly
                            options={[
                                { value: 'requested', label: 'Requested' },
                                { value: 'processing', label: 'Processing' },
                                { value: 'completed', label: 'Completed' },
                                { value: 'failed', label: 'Failed' },
                                { value: 'rejected', label: 'Rejected' },
                            ]}
                            selectedValues={payoutStatusFilter}
                            onChange={(vals) => { setPayoutStatusFilter(vals); setPayoutsPage(1); }}
                        />
                    )}
                    {activeTab === 'refunds' && (
                        <MultiSelectDropdown
                            desktopOnly
                            options={[
                                { value: 'pending', label: 'Pending' },
                                { value: 'approved', label: 'Approved' },
                                { value: 'rejected', label: 'Rejected' },
                                { value: 'processed', label: 'Processed' },
                            ]}
                            selectedValues={refundStatusFilter}
                            onChange={(vals) => { setRefundStatusFilter(vals); setRefundsPage(1); }}
                        />
                    )}
                </div>
            </Tabs>

            {activeTab === 'wallets' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-lg)' }}>
                    <WalletManager
                        accountId={activeAccount?.id || ''}
                        wallets={walletStatusFilter.length === 0 ? wallets : wallets.filter((w) => walletStatusFilter.includes((w.status || 'active').toLowerCase()))}
                        isLoading={isSummaryLoading}
                        onRefresh={fetchSummary}
                    />
                    <div className={styles.tableWrapper} style={{ padding: 'var(--spacing-lg)' }}>
                        <h2 style={{ margin: '0 0 var(--spacing-md)', fontSize: '16px', fontWeight: 600 }}>Payment Methods</h2>
                        {activeAccount ? (
                            <PaymentMethodsManager accountId={activeAccount.id} />
                        ) : (
                            <div style={{ padding: '24px', textAlign: 'center', opacity: 0.5 }}>Select an organization to manage payment methods.</div>
                        )}
                    </div>
                </div>
            ) : (
            <div className={styles.tableWrapper}>
                {activeTab === 'payouts' ? (
                    <PayoutTable
                        payouts={payouts}
                        selectedIds={payoutIds}
                        onSelect={(id) =>
                            setPayoutIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                            })
                        }
                        onSelectAll={() =>
                            setPayoutIds((prev) =>
                                prev.size === payouts.length ? new Set() : new Set(payouts.map((p) => p.id))
                            )
                        }
                        currentPage={payoutsPage}
                        totalPages={Math.ceil(totalPayouts / itemsPerPage)}
                        onPageChange={setPayoutsPage}
                        isLoading={isPayoutsLoading}
                        onViewInvoice={setSelectedPayoutForInvoice}
                    />
                ) : (
                    <RefundTable
                        refunds={refunds}
                        selectedIds={refundIds}
                        onSelect={(id) =>
                            setRefundIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                            })
                        }
                        onSelectAll={() =>
                            setRefundIds((prev) =>
                                prev.size === refunds.length ? new Set() : new Set(refunds.map((p) => p.id))
                            )
                        }
                        currentPage={refundsPage}
                        totalPages={Math.ceil(totalRefunds / itemsPerPage)}
                        onPageChange={setRefundsPage}
                        isLoading={isRefundsLoading}
                        onApprove={setRefundToApprove}
                        onReject={handleRejectRefund}
                    />
                )}
            </div>
            )}

            <ProductTour
                storageKey={activeAccount ? `hasSeenOrgRevenueJoyride_${activeAccount.id}` : 'hasSeenOrgRevenueJoyride_guest'}
                steps={[
                    {
                        target: 'body',
                        placement: 'center',
                        title: 'Revenue & Payouts',
                        content: 'Your financial command center. Track every cent earned from ticket sales, monitor your available balance and manage payout requests and refunds all in one place.',
                        skipBeacon: true,
                    },
                    {
                        target: '.tour-revenue-stats-grid',
                        title: 'Real-time Balances',
                        content: 'Gross Revenue is your total ticket income. Available Balance is funds ready to withdraw. Pending Escrow is held until your event is successfully completed and released.',
                    },
                    {
                        target: '.tour-revenue-tabs',
                        title: 'Payouts & Refunds',
                        content: 'Switch between the Payouts tab (your withdrawal requests) and the Refunds tab (attendee refund requests awaiting your approval or rejection). Use the filter chips to narrow by status.',
                    },
                ]}
            />

            <PayoutInvoiceModal
                isOpen={!!selectedPayoutForInvoice}
                onClose={() => setSelectedPayoutForInvoice(null)}
                payout={selectedPayoutForInvoice}
                accountName={activeAccount?.name}
            />

            <ApproveRefundModal
                refund={refundToApprove}
                onClose={() => setRefundToApprove(null)}
                onConfirm={handleApproveRefund}
            />

            {ConfirmDialog}
        </div>
    );
}

export default function OrganizerRevenuePage() {
    return (
        <Suspense fallback={<div className={styles.loading}>Loading Revenue...</div>}>
            <RevenueContent />
        </Suspense>
    );
}
