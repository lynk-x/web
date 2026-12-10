"use client";
import { getErrorMessage } from '@/utils/error';

import { useState, useEffect, useCallback, useMemo } from 'react';
import InvoiceTable, { Invoice } from '@/components/ads/billing/InvoiceTable';
import TableToolbar from '@/components/shared/TableToolbar';
import DateRangeRow from '@/components/shared/DateRangeRow';
import { useToast } from '@/components/ui/Toast';
import { useOrganization } from '@/context/OrganizationContext';
import { createClient } from '@/utils/supabase/client';
import { formatCurrency } from '@/utils/format';
import { exportToCSV } from '@/utils/export';
import Modal from '@/components/shared/Modal';
import WalletManager from '@/components/features/finance/WalletManager';
import PaymentMethodsManager from '@/components/features/members/PaymentMethodsManager';
import type { AccountWallet } from '@/types/organize';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import PageHeader from '@/components/dashboard/PageHeader';
import ProductTour from '@/components/dashboard/ProductTour';
import StatCard from '@/components/dashboard/StatCard';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import { usePagination } from '@/hooks/usePagination';

/**
 * Ads finance, wallet and billing page.
 * Displays wallet balances, invoice history, payment methods and transaction records.
 */
export default function AdsFinancePage() {
    const { showToast } = useToast();
    const { activeAccount, isLoading: isOrgLoading } = useOrganization();
    const supabase = useMemo(() => createClient(), []);

    const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
    const [wallets, setWallets] = useState<AccountWallet[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [allInvoices, setAllInvoices] = useState<Invoice[]>([]);
    const [walletBalance, setWalletBalance] = useState(0);
    const [adCredits, setAdCredits] = useState(0);
    const [rawTotalSpend, setRawTotalSpend] = useState(0);
    const [currency, setCurrency] = useState('USD');
    const [invoicesAvailable, setInvoicesAvailable] = useState(0);
    const [isLoading, setIsLoading] = useState(true);
    const itemsPerPage = useResponsivePageSize({ chromeHeight: 560 });
    const { currentPage, setCurrentPage, totalCount, setTotalCount } = usePagination(itemsPerPage, [searchQuery, startDate, endDate]);

    const fetchBillingData = useCallback(async () => {
        if (!activeAccount) return;
        setIsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_billing_data', {
                p_account_id: activeAccount.id,
                p_limit: itemsPerPage,
                p_offset: (currentPage - 1) * itemsPerPage
            });

            if (error) throw error;

            interface WalletItem {
                currency: string;
                cash_balance: number;
                credit_balance: number;
            }
            // The account's first (or only, in the common case) wallet —
            // was previously always assumed to be USD, so a non-USD advertiser
            // silently got a wallets?.[0] fallback still mislabeled "USD".
            const primaryWallet: WalletItem | undefined = data.wallets?.[0];
            const primaryCurrency = primaryWallet?.currency || 'USD';

            interface TransactionItem {
                id: string;
                reference: string;
                created_at: string;
                amount: number;
                currency: string;
                status: string;
                reason: string;
                metadata?: Record<string, unknown> | null;
            }
            const mapped: Invoice[] = (data.transactions || []).map((tx: TransactionItem) => ({
                id: tx.id,
                reference: tx.reference,
                date: new Date(tx.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                createdAtRaw: tx.created_at,
                amount: formatCurrency(Number(tx.amount), tx.currency || primaryCurrency),
                status: tx.status === 'completed' ? 'paid' : tx.status === 'pending' ? 'pending' : 'overdue',
                reason: tx.reason,
                campaign_title: tx.metadata?.campaign_title || (tx.reason === 'wallet_top_up' ? 'Wallet Deposit' : 'Campaign Payment'),
                currency: tx.currency
            }));

            setAllInvoices(mapped);
            setWallets((data.wallets || []).map((w: AccountWallet) => ({ ...w, id: w.currency })));
            setTotalCount(Number(data.transaction_count || 0));
            setRawTotalSpend(Number(data.total_spend || 0));
            setAdCredits(Number(data.total_credits || 0));
            setWalletBalance(Number(primaryWallet?.cash_balance ?? 0));
            setCurrency(primaryCurrency);
            setInvoicesAvailable(Number(data.completed_transaction_count || 0));
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to sync billing data.', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [activeAccount, supabase, showToast, currentPage, itemsPerPage, setTotalCount]);

    useEffect(() => {
        if (!isOrgLoading) {
            if (activeAccount) {
                fetchBillingData();
            } else {
                setIsLoading(false);
            }
        }
    }, [isOrgLoading, activeAccount, fetchBillingData]);

    // Search and date-range filtering are both kept client-side, over the
    // currently-loaded page of transactions — get_billing_data
    // has no server-side date-range params, unlike the organizer revenue
    // page's payout/refund RPCs.
    const isFiltering = Boolean(searchQuery || startDate || endDate);
    const invoices = isFiltering
        ? allInvoices.filter(inv => {
            const matchesSearch = !searchQuery ||
                inv.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
                (inv.reference && inv.reference.toLowerCase().includes(searchQuery.toLowerCase())) ||
                inv.date.toLowerCase().includes(searchQuery.toLowerCase()) ||
                inv.status.toLowerCase().includes(searchQuery.toLowerCase());

            const invDate = inv.createdAtRaw ? inv.createdAtRaw.slice(0, 10) : null;
            const matchesStart = !startDate || (invDate !== null && invDate >= startDate);
            const matchesEnd = !endDate || (invDate !== null && invDate <= endDate);

            return matchesSearch && matchesStart && matchesEnd;
          })
        : allInvoices;

    const totalPages = isFiltering
        ? Math.ceil(invoices.length / itemsPerPage)
        : Math.ceil(totalCount / itemsPerPage);
    const paginatedInvoices = isFiltering
        ? invoices.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
        : invoices;

    const handleExport = () => {
        if (invoices.length === 0) {
            showToast('No invoice records to export.', 'info');
            return;
        }
        exportToCSV(
            invoices.map((inv) => ({
                Reference: inv.reference || inv.id,
                Date: inv.date,
                Campaign: inv.campaign_title || '',
                Amount: inv.amount,
                Status: inv.status,
            })),
            'ads_finance_report'
        );
    };

    return (
        <div className={adminStyles.container}>
            <PageHeader
                title="Finance & Spend"
                subtitle="Track your campaign spend, manage your wallet balance and view transaction history."
                primaryAction={{
                    label: 'Wallets & Methods',
                    onClick: () => setIsWalletModalOpen(true),
                    mobileIcon: 'more',
                }}
                secondaryAction={{
                    label: 'Generate Report',
                    onClick: handleExport,
                    mobileIcon: 'download',
                    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>,
                }}
            />

            <div className={adminStyles.statsGrid}>
                <StatCard
                    label="Remaining Budget"
                    value={formatCurrency(walletBalance, currency)}
                    isLoading={isLoading}
                />
                <StatCard
                    label="Campaign Credits"
                    value={formatCurrency(adCredits, currency)}
                    isLoading={isLoading}
                    color="var(--color-success)"
                />
                <StatCard
                    label="Campaign Spend"
                    value={formatCurrency(rawTotalSpend, currency)}
                    isLoading={isLoading}
                />
                <StatCard
                    label="Invoices Available"
                    value={invoicesAvailable}
                    change="All time"
                    isLoading={isLoading}
                />
            </div>

            <div className="tour-billing-history">
                <TableToolbar
                    onSearchChange={setSearchQuery}
                    searchValue={searchQuery}
                    searchPlaceholder="Search by status, reference..."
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
                />
                <div style={{ marginTop: '16px' }}>
                    <InvoiceTable
                        invoices={paginatedInvoices}
                        currentPage={currentPage}
                        totalPages={totalPages || 1}
                        onPageChange={setCurrentPage}
                    />
                </div>
            </div>

            <Modal
                isOpen={isWalletModalOpen}
                onClose={() => setIsWalletModalOpen(false)}
                title="Wallets & Payment Methods"
                size="large"
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-lg)' }}>
                    <WalletManager
                        accountId={activeAccount?.id || ''}
                        wallets={wallets}
                        isLoading={isLoading}
                        onRefresh={fetchBillingData}
                    />
                    <div style={{ paddingTop: 'var(--spacing-md)', borderTop: '1px solid var(--color-interface-outline)' }}>
                        <h3 style={{ margin: '0 0 var(--spacing-md)', fontSize: '16px', fontWeight: 600 }}>Payment Methods</h3>
                        {activeAccount ? (
                            <PaymentMethodsManager accountId={activeAccount.id} />
                        ) : (
                            <div style={{ padding: '24px', textAlign: 'center', opacity: 0.5 }}>Select an organization to manage payment methods.</div>
                        )}
                    </div>
                </div>
            </Modal>

            <ProductTour
                storageKey={activeAccount ? `hasSeenFinanceJoyride_${activeAccount.id}` : 'hasSeenFinanceJoyride_guest'}
                steps={[
                    {
                        target: 'body',
                        placement: 'center',
                        title: 'Ads Spend & Finance',
                        content: 'Track all charges and payments related to your campaigns. Download invoices, monitor your spend history and ensure your wallet has sufficient funds to keep campaigns running.',
                        skipBeacon: true,
                    },
                    {
                        target: '.tour-billing-history',
                        title: 'Invoice & Transaction History',
                        content: 'Every charge for campaign impressions and clicks is logged here. Search by status or date, then download a CSV export for accounting or reconciliation purposes.',
                    },
                ]}
            />
        </div>
    );
}
