"use client";

import { useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { getErrorMessage } from '@/utils/error';
import { createClient } from '@/utils/supabase/client';
import ConfirmationModal from '@/components/ui/ConfirmationModal';
import Modal from '@/components/shared/Modal';
import Button from '@/components/shared/Button';
import WalletsTable from './WalletsTable';
import PaymentMethodsManager from '@/components/features/members/PaymentMethodsManager';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import type { AccountWallet } from '@/types/organize';
import { useAccountPermissions } from '@/hooks/useAccountPermissions';
import { useOrganizerOnboarding } from '@/hooks/useOrganizerOnboarding';

interface WalletManagerProps {
    accountId: string;
    wallets: AccountWallet[];
    isLoading: boolean;
    onRefresh: () => void;
    layout?: 'table' | 'strip';
}

export default function WalletManager({ accountId, wallets, isLoading, onRefresh, layout = 'table' }: WalletManagerProps) {
    const { showToast } = useToast();
    const supabase = createClient();

    const { can } = useAccountPermissions(accountId);
    const hasManageBilling = can('can_manage_billing');
    const { status: onboardingStatus } = useOrganizerOnboarding(accountId);
    const isKycApproved = onboardingStatus?.kyc_status === 'approved';

    const [isAddWalletOpen, setIsAddWalletOpen] = useState(false);
    const [isPaymentMethodsOpen, setIsPaymentMethodsOpen] = useState(false);
    const [newWalletCurrency, setNewWalletCurrency] = useState('USD');
    const [isAddingWallet, setIsAddingWallet] = useState(false);

    const handleAddWallet = async () => {
        if (!accountId || !isKycApproved) return;
        setIsAddingWallet(true);
        try {
            const { error } = await supabase.schema('api').rpc('create_wallet', {
                p_currency: newWalletCurrency,
                p_account_id: accountId
            });
            if (error) throw error;
            showToast(`Successfully created ${newWalletCurrency} wallet.`, 'success');
            setIsAddWalletOpen(false);
            onRefresh();
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to create wallet.', 'error');
        } finally {
            setIsAddingWallet(false);
        }
    };

    const stripTrailingActions = layout === 'strip' ? (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            justifyContent: 'center',
            flex: '0 0 auto',
            minWidth: '170px',
        }}>
            {hasManageBilling && (
                <button
                    type="button"
                    onClick={() => setIsAddWalletOpen(true)}
                    disabled={!isKycApproved}
                    title={!isKycApproved ? 'Complete KYC verification before creating a wallet.' : undefined}
                    style={{
                        flex: 1,
                        padding: '10px 14px',
                        borderRadius: '12px',
                        border: '1px dashed var(--color-interface-outline)',
                        background: 'rgba(255,255,255,0.02)',
                        color: 'var(--color-utility-primaryText)',
                        fontSize: '13px',
                        fontWeight: 600,
                        cursor: isKycApproved ? 'pointer' : 'not-allowed',
                        opacity: isKycApproved ? 0.9 : 0.45,
                        textAlign: 'left',
                    }}
                >
                    + Add Wallet
                </button>
            )}
            <button
                type="button"
                onClick={() => setIsPaymentMethodsOpen(true)}
                disabled={!accountId}
                style={{
                    flex: 1,
                    padding: '10px 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--color-interface-outline)',
                    background: 'var(--color-interface-surface)',
                    color: 'var(--color-utility-primaryText)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: accountId ? 'pointer' : 'not-allowed',
                    textAlign: 'left',
                }}
            >
                Payment Methods
            </button>
        </div>
    ) : undefined;

    return (
        <div className={layout === 'table' ? adminStyles.pageCard : undefined}>
            {layout === 'table' && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                    <h2 className={adminStyles.sectionTitle} style={{ margin: 0 }}>Account Wallets</h2>
                    {hasManageBilling && (
                        <Button
                            variant="secondary"
                            onClick={() => setIsAddWalletOpen(true)}
                            disabled={!isKycApproved}
                            title={!isKycApproved ? 'Complete KYC verification before creating a wallet.' : undefined}
                        >
                            Add Wallet
                        </Button>
                    )}
                </div>
            )}

            <WalletsTable
                data={wallets}
                isLoading={isLoading}
                accountId={accountId}
                onRefresh={onRefresh}
                layout={layout}
                trailingSlot={stripTrailingActions}
            />

            <Modal
                isOpen={isPaymentMethodsOpen}
                onClose={() => setIsPaymentMethodsOpen(false)}
                title="Payment Methods"
                size="large"
            >
                {accountId ? (
                    <PaymentMethodsManager accountId={accountId} />
                ) : (
                    <div style={{ padding: '24px', textAlign: 'center', opacity: 0.5 }}>
                        Select an organization to manage payment methods.
                    </div>
                )}
            </Modal>

            <ConfirmationModal
                isOpen={isAddWalletOpen}
                onClose={() => setIsAddWalletOpen(false)}
                onConfirm={handleAddWallet}
                title="Create New Wallet"
                message="Select the currency for your new wallet. Wallets are used to hold balances and process transactions in specific currencies."
                confirmLabel={isAddingWallet ? "Creating..." : "Create Wallet"}
                variant="default"
            >
                <div style={{ marginTop: '16px' }}>
                    <label className={adminStyles.label}>Currency</label>
                    <select 
                        className={adminStyles.input}
                        value={newWalletCurrency}
                        onChange={(e) => setNewWalletCurrency(e.target.value)}
                        disabled={isAddingWallet}
                        style={{ marginTop: '8px' }}
                    >
                        <option value="USD">USD - US Dollar</option>
                        <option value="KES">KES - Kenyan Shilling</option>
                        <option value="GBP">GBP - British Pound</option>
                        <option value="EUR">EUR - Euro</option>
                    </select>
                </div>
            </ConfirmationModal>
        </div>
    );
}
