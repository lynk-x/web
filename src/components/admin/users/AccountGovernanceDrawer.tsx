"use client";

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import styles from './AccountGovernanceDrawer.module.css';
import { AdminAccount, KycVerification } from '@/types/admin';
import { createClient } from '@/utils/supabase/client';
import { useToast } from '@/components/ui/Toast';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { getErrorMessage } from '@/utils/error';
import { formatCurrency } from '@/utils/format';

interface AccountGovernanceDrawerProps {
    account: AdminAccount | null;
    onClose: () => void;
    onGrantKyc?: (account: AdminAccount) => void;
    onAdjustBalance?: (account: AdminAccount) => void;
    onManageMembers?: (account: AdminAccount) => void;
    onRefresh?: () => void;
}

interface AccountDetailData {
    wallets?: Array<{
        currency: string;
        cash_balance: number;
        escrow_balance: number;
        credit_balance: number;
        status?: string;
    }>;
    members?: Array<{
        user_id: string;
        full_name?: string;
        email?: string;
        role_slug: string;
    }>;
}

type DrawerTab = 'kyc' | 'members' | 'finance' | 'activity';

/**
 * Account 360 Governance Drawer: unified inspection & intervention hub for an account
 * (KYC/Docs, Members & Ownership Transfer, Wallets & Finance, and Cross-Dashboard Links).
 */
export default function AccountGovernanceDrawer({
    account,
    onClose,
    onGrantKyc,
    onAdjustBalance,
    onManageMembers,
    onRefresh,
}: AccountGovernanceDrawerProps) {
    const router = useRouter();
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const supabase = useMemo(() => createClient(), []);
    const [activeTab, setActiveTab] = useState<DrawerTab>('kyc');
    const [isLoading, setIsLoading] = useState(false);
    const [verification, setVerification] = useState<KycVerification | null>(null);
    const [signedUrls, setSignedUrls] = useState<string[]>([]);
    const [accountDetails, setAccountDetails] = useState<AccountDetailData | null>(null);

    const fetchVerification = useCallback(async () => {
        if (!account) return;
        setIsLoading(true);
        try {
            const [{ data: verData, error: verError }, { data: detailsData }] = await Promise.all([
                supabase
                    .schema('api')
                    .from('v1_identity_verifications')
                    .select('*')
                    .eq('account_id', account.id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle(),
                supabase.schema('api').rpc('get_admin_account_details', {
                    p_account_id: account.id,
                }),
            ]);

            if (verError) throw verError;
            setVerification(verData);
            if (detailsData) {
                setAccountDetails(detailsData as AccountDetailData);
            }

            if (verData?.uploaded_documents?.length) {
                const { data: signRes } = await supabase.functions.invoke('media-signer', {
                    body: {
                        action: 'sign_read_batch',
                        fileKeys: verData.uploaded_documents,
                    },
                });
                if (signRes?.signedUrls) {
                    const urls = verData.uploaded_documents
                        .map((key: string) => signRes.signedUrls[key])
                        .filter(Boolean);
                    setSignedUrls(urls);
                }
            } else {
                setSignedUrls([]);
            }
        } catch (err) {
            console.error('Failed to fetch account governance details:', err);
        } finally {
            setIsLoading(false);
        }
    }, [account, supabase]);

    useEffect(() => {
        if (account) {
            fetchVerification();
            setActiveTab('kyc');
        }
    }, [account, fetchVerification]);

    const handleModerate = async (status: 'approved' | 'rejected', reason?: string) => {
        if (!verification) return;
        setIsLoading(true);
        try {
            const { error } = await supabase.schema('api').rpc('moderate_kyc_verification', {
                p_verification_ids: [verification.id],
                p_status: status,
                p_reason: reason,
            });

            if (error) throw error;
            showToast(`Identity verification ${status} successfully.`, 'success');
            fetchVerification();
            onRefresh?.();
        } catch (err) {
            showToast(getErrorMessage(err), 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const handleTransferOwnership = async (newOwnerId: string, label: string) => {
        if (!account) return;
        const ok = await confirm(`Transfer ownership of "${account.display_name}" to ${label}?`, {
            title: 'Transfer Account Ownership',
            confirmLabel: 'Transfer Ownership',
            variant: 'danger',
        });
        if (!ok) return;

        setIsLoading(true);
        try {
            const { error } = await supabase.schema('api').rpc('transfer_account_ownership', {
                p_account_id: account.id,
                p_new_owner_user_id: newOwnerId,
            });
            if (error) throw error;
            showToast(`Ownership transferred to ${label}.`, 'success');
            fetchVerification();
            onRefresh?.();
        } catch (err) {
            showToast(getErrorMessage(err) || 'Failed to transfer ownership.', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    if (!account) return null;

    const searchTarget = encodeURIComponent(account.reference || account.display_name);
    const nameTarget = encodeURIComponent(account.display_name);

    return (
        <div className={styles.overlay} onClick={onClose}>
            {ConfirmDialog}
            <div className={styles.drawer} onClick={(e) => e.stopPropagation()}>
                <div className={styles.header}>
                    <div className={styles.headerContent}>
                        <h2 className={styles.title}>Account 360</h2>
                        <span style={{ opacity: 0.55, fontSize: '13px' }}>
                            {account.display_name} • {account.reference} • {account.country_code || 'KE'}
                        </span>
                    </div>
                    <button className={styles.button} style={{ width: 'auto', padding: '6px' }} onClick={onClose} aria-label="Close drawer">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                <div className={styles.tabs}>
                    <button
                        className={`${styles.tab} ${activeTab === 'kyc' ? styles.tabActive : ''}`}
                        onClick={() => setActiveTab('kyc')}
                    >
                        Identity & KYC
                    </button>
                    <button
                        className={`${styles.tab} ${activeTab === 'members' ? styles.tabActive : ''}`}
                        onClick={() => setActiveTab('members')}
                    >
                        Members
                    </button>
                    <button
                        className={`${styles.tab} ${activeTab === 'finance' ? styles.tabActive : ''}`}
                        onClick={() => setActiveTab('finance')}
                    >
                        Finance
                    </button>
                    <button
                        className={`${styles.tab} ${activeTab === 'activity' ? styles.tabActive : ''}`}
                        onClick={() => setActiveTab('activity')}
                    >
                        Activity
                    </button>
                </div>

                <div className={styles.content}>
                    {activeTab === 'kyc' && (
                        <>
                            <div className={styles.grid}>
                                <div className={styles.card}>
                                    <span className={styles.label}>Account Type</span>
                                    <div className={styles.value} style={{ fontSize: '16px', textTransform: 'uppercase' }}>
                                        {account.type}
                                    </div>
                                </div>
                                <div className={styles.card}>
                                    <span className={styles.label}>Account Status</span>
                                    <div className={styles.value} style={{ fontSize: '16px', textTransform: 'uppercase' }}>
                                        {account.status.replace(/_/g, ' ')}
                                    </div>
                                </div>
                            </div>

                            <div className={styles.card}>
                                <span className={styles.label}>Verification Status</span>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: '8px' }}>
                                    <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-brand-primary)' }}>
                                        {account.kyc_tier ? account.kyc_tier.replace(/_/g, ' ').toUpperCase() : 'NO TIER'}
                                    </span>
                                    <span style={{ fontSize: '12px', opacity: 0.6 }}>
                                        {verification?.status ? verification.status.toUpperCase() : 'NOT SUBMITTED'}
                                    </span>
                                </div>
                            </div>

                            <div>
                                <h3 style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '12px', opacity: 0.7 }}>
                                    Identity Documents
                                </h3>
                                <div className={styles.docGallery}>
                                    {signedUrls.map((url, idx) => (
                                        <div key={idx} className={styles.docItem} onClick={() => window.open(url, '_blank')}>
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={url} alt={`Doc ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '4px' }} />
                                        </div>
                                    ))}
                                    {signedUrls.length === 0 && (
                                        <div className={styles.docItem}>
                                            <div style={{ textAlign: 'center' }}>
                                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ opacity: 0.4 }}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 15l-3.086-3.086a2 2 0 00-2.828 0L12 15l-4-4-5 5" /></svg>
                                                <p style={{ fontSize: '10px', marginTop: '4px', opacity: 0.5 }}>No Documents</p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </>
                    )}

                    {activeTab === 'members' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            {(accountDetails?.members || []).length === 0 ? (
                                <div className={styles.card} style={{ opacity: 0.6, fontSize: '13px' }}>
                                    No member records loaded. Use Manage Members below to inspect or invite members.
                                </div>
                            ) : (
                                (accountDetails?.members || []).map((m) => (
                                    <div key={m.user_id} className={styles.card} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '14px' }}>{m.full_name || m.email || m.user_id}</div>
                                            <div style={{ fontSize: '12px', opacity: 0.55 }}>{m.email} • {m.role_slug}</div>
                                        </div>
                                        {m.role_slug !== 'owner' && (
                                            <button
                                                type="button"
                                                className={styles.button}
                                                style={{ width: 'auto', padding: '6px 10px', fontSize: '12px' }}
                                                disabled={isLoading}
                                                onClick={() => handleTransferOwnership(m.user_id, m.full_name || m.email || m.user_id)}
                                            >
                                                Make Owner
                                            </button>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {activeTab === 'finance' && (
                        <>
                            <div className={styles.grid}>
                                <div className={styles.card}>
                                    <span className={styles.label}>Total Revenue</span>
                                    <div className={styles.value}>
                                        {formatCurrency(account.total_revenue || 0, account.country_code === 'KE' ? 'KES' : 'USD')}
                                    </div>
                                </div>
                                <div className={styles.card}>
                                    <span className={styles.label}>Wallets</span>
                                    <div className={styles.value} style={{ fontSize: '16px' }}>
                                        {accountDetails?.wallets?.length ?? 0} Active
                                    </div>
                                </div>
                            </div>

                            {(accountDetails?.wallets || []).map((w) => (
                                <div key={w.currency} className={styles.card} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                        <div style={{ fontWeight: 700, fontSize: '14px' }}>{w.currency} Wallet</div>
                                        <div style={{ fontSize: '12px', opacity: 0.6 }}>
                                            Escrow: {formatCurrency(w.escrow_balance || 0, w.currency)} • Credits: {formatCurrency(w.credit_balance || 0, w.currency)}
                                        </div>
                                    </div>
                                    <div style={{ fontWeight: 700, color: 'var(--color-brand-primary)' }}>
                                        {formatCurrency(w.cash_balance || 0, w.currency)}
                                    </div>
                                </div>
                            ))}
                        </>
                    )}

                    {activeTab === 'activity' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {account.type === 'organizer' && (
                                <button
                                    type="button"
                                    className={styles.button}
                                    onClick={() => {
                                        onClose();
                                        router.push(`/dashboard/admin/events?search=${nameTarget}`);
                                    }}
                                >
                                    View Account Events
                                </button>
                            )}
                            {account.type === 'advertiser' && (
                                <button
                                    type="button"
                                    className={styles.button}
                                    onClick={() => {
                                        onClose();
                                        router.push(`/dashboard/admin/campaigns?search=${nameTarget}`);
                                    }}
                                >
                                    View Account Campaigns
                                </button>
                            )}
                            <button
                                type="button"
                                className={styles.button}
                                onClick={() => {
                                    onClose();
                                    router.push(`/dashboard/admin/finance?tab=transactions&search=${searchTarget}`);
                                }}
                            >
                                View Financial Ledger
                            </button>
                            <button
                                type="button"
                                className={styles.button}
                                onClick={() => {
                                    onClose();
                                    router.push(`/dashboard/admin/support?tab=queue&search=${nameTarget}`);
                                }}
                            >
                                View Support &amp; Moderation Queue
                            </button>
                        </div>
                    )}
                </div>

                <div className={styles.footer}>
                    {activeTab === 'kyc' && (
                        <>
                            {onGrantKyc && (
                                <button
                                    className={`${styles.button} ${styles.buttonPrimary}`}
                                    onClick={() => onGrantKyc(account)}
                                    disabled={isLoading}
                                >
                                    Grant KYC
                                </button>
                            )}
                            {verification && (
                                <>
                                    <button
                                        className={styles.button}
                                        onClick={() => handleModerate('approved')}
                                        disabled={isLoading || verification.status === 'approved'}
                                    >
                                        Approve Docs
                                    </button>
                                    <button
                                        className={`${styles.button} ${styles.buttonDanger}`}
                                        onClick={() => handleModerate('rejected', 'Documents do not meet quality standards.')}
                                        disabled={isLoading || verification.status === 'rejected'}
                                    >
                                        Reject
                                    </button>
                                </>
                            )}
                        </>
                    )}

                    {activeTab === 'members' && onManageMembers && (
                        <button
                            className={`${styles.button} ${styles.buttonPrimary}`}
                            onClick={() => onManageMembers(account)}
                        >
                            Open Member Manager
                        </button>
                    )}

                    {activeTab === 'finance' && (
                        <>
                            {onAdjustBalance && (
                                <button
                                    className={`${styles.button} ${styles.buttonPrimary}`}
                                    onClick={() => onAdjustBalance(account)}
                                >
                                    Adjust Balance
                                </button>
                            )}
                            <button
                                className={styles.button}
                                onClick={() => {
                                    onClose();
                                    router.push(`/dashboard/admin/finance?tab=transactions&search=${searchTarget}`);
                                }}
                            >
                                Full Ledger
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
