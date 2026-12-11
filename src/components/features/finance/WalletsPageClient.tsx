"use client";

import { useState, useEffect, useCallback, useMemo } from 'react';
import { getErrorMessage } from '@/utils/error';
import { useToast } from '@/components/ui/Toast';
import { useOrganization } from '@/context/OrganizationContext';
import { createClient } from '@/utils/supabase/client';
import PageHeader from '@/components/dashboard/PageHeader';
import WalletManager from '@/components/features/finance/WalletManager';
import PaymentMethodsManager from '@/components/features/members/PaymentMethodsManager';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import type { AccountWallet } from '@/types/organize';

interface WalletsPageClientProps {
    mode: 'organizer' | 'ads';
    backHref: string;
}

/**
 * Shared sub-page for managing multi-currency wallets and payout/payment methods.
 */
export default function WalletsPageClient({ mode, backHref }: WalletsPageClientProps) {
    const { showToast } = useToast();
    const { activeAccount, isLoading: isOrgLoading } = useOrganization();
    const supabase = useMemo(() => createClient(), []);

    const [wallets, setWallets] = useState<AccountWallet[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const fetchWallets = useCallback(async () => {
        if (!activeAccount) return;
        setIsLoading(true);
        try {
            const rpcName = mode === 'organizer' ? 'get_organizer_revenue_summary' : 'get_billing_data';
            const rpcParams = mode === 'organizer'
                ? { p_account_id: activeAccount.id }
                : { p_account_id: activeAccount.id, p_limit: 1, p_offset: 0 };

            const { data, error } = await supabase.schema('api').rpc(rpcName, rpcParams);
            if (error) throw error;

            setWallets((data?.wallets || []).map((w: AccountWallet) => ({ ...w, id: w.currency })));
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load wallets.', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [activeAccount, mode, supabase, showToast]);

    useEffect(() => {
        if (!isOrgLoading) {
            if (activeAccount) {
                fetchWallets();
            } else {
                setIsLoading(false);
            }
        }
    }, [isOrgLoading, activeAccount, fetchWallets]);

    return (
        <div className={adminStyles.container}>
            <PageHeader
                title="Wallets & Payment Methods"
                subtitle={
                    mode === 'organizer'
                        ? 'Manage your currency wallets, payout withdrawals, and receiving payment methods.'
                        : 'Manage your ad wallets, top-ups, and funding payment methods.'
                }
                closeHref={backHref}
            />

            <WalletManager
                accountId={activeAccount?.id || ''}
                wallets={wallets}
                isLoading={isLoading}
                onRefresh={fetchWallets}
            />

            <div className={adminStyles.pageCard}>
                <h2 className={adminStyles.sectionTitle}>Payment Methods</h2>
                {activeAccount ? (
                    <PaymentMethodsManager accountId={activeAccount.id} />
                ) : (
                    <div style={{ padding: '24px', textAlign: 'center', opacity: 0.5 }}>
                        Select an organization to manage payment methods.
                    </div>
                )}
            </div>
        </div>
    );
}
