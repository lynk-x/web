"use client";

import { getErrorMessage } from '@/utils/error';
import { useState, useEffect, useCallback, useMemo, Suspense, use } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { useToast } from '@/components/ui/Toast';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { formatDate, formatCurrency, formatNumber, formatRelativeTime } from '@/utils/format';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import PageHeader from '@/components/dashboard/PageHeader';
import StatCard from '@/components/dashboard/StatCard';
import Spinner from '@/components/shared/Spinner';
import EmptyState from '@/components/shared/EmptyState';
import Button from '@/components/shared/Button';
import Badge, { BadgeVariant } from '@/components/shared/Badge';
import QuickLinksRow, { QuickLink, CopyableLinkChip } from '@/components/shared/QuickLinksRow';
import type { AdminAccount, KycVerification } from '@/types/admin';

const STATUS_BADGE_MAP: Record<string, { label: string; variant: BadgeVariant }> = {
    active: { label: 'Active', variant: 'success' },
    suspended: { label: 'Suspended', variant: 'warning' },
    temporarily_suspended: { label: 'Temporarily Suspended', variant: 'warning' },
    permanently_suspended: { label: 'Permanently Suspended', variant: 'error' },
    frozen: { label: 'Frozen', variant: 'error' },
    pending_activation: { label: 'Pending Activation', variant: 'neutral' },
    deleted: { label: 'Deleted', variant: 'neutral' },
};

const TYPE_LABEL: Record<string, string> = {
    organizer: 'Organizer',
    advertiser: 'Advertiser',
    attendee: 'Attendee',
    platform: 'Platform',
};

export default function AdminAccountDetailPage(props: { params: Promise<{ id: string }> }) {
    return (
        <Suspense fallback={<div className={adminStyles.container}><Spinner label="Loading account details..." centered /></div>}>
            <AdminAccountDetailContent {...props} />
        </Suspense>
    );
}

function AdminAccountDetailContent({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();
    const searchParams = useSearchParams();
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const supabase = useMemo(() => createClient(), []);

    const [account, setAccount] = useState<AdminAccount | null>(null);
    const [verification, setVerification] = useState<KycVerification | null>(null);
    const [wallets, setWallets] = useState<any[]>([]);
    const [members, setMembers] = useState<any[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isUpdating, setIsUpdating] = useState(false);

    const fetchAccount = useCallback(async () => {
        setIsLoading(true);
        try {
            const [{ data: detailsData, error: detailsError }, { data: verData }] = await Promise.all([
                supabase.schema('api').rpc('get_admin_account_details', {
                    p_account_id: id,
                }),
                supabase
                    .schema('api')
                    .from('v1_identity_verifications')
                    .select('*')
                    .eq('account_id', id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle(),
            ]);

            if (detailsError) throw detailsError;

            const raw = detailsData as any;
            // get_admin_account_details parallels get_admin_event_details: returns the
            // account record plus nested wallets/members. Handle both shapes defensively.
            const accountData = raw?.account ?? raw;
            if (accountData && accountData.id) {
                setAccount(accountData as AdminAccount);
            }
            setWallets(raw?.wallets || []);
            setMembers(raw?.members || []);
            setVerification(verData ?? null);

            // Pull lifecycle & trust counters from identity.account_stats via the admin stats RPC.
            try {
                const { data: statsData, error: statsError } = await supabase.schema('api').rpc('get_admin_account_stats', {
                    p_account_id: id,
                });
                if (!statsError && statsData) setStats(Array.isArray(statsData) ? statsData[0] : statsData);
            } catch {
                // Stats RPC may not be deployed yet; stat cards degrade gracefully to null.
            }
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load account details.', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [id, supabase, showToast]);

    useEffect(() => { fetchAccount(); }, [fetchAccount]);

    const handleFreezeUnfreeze = async () => {
        if (!account) return;
        const newStatus = account.status === 'active' ? 'frozen' : 'active';
        const actionLabel = account.status === 'active' ? 'freeze' : 'unfreeze';
        if (!await confirm(`${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)} account "${account.display_name}"?`, {
            title: `${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)} Account`,
            confirmLabel: actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1),
            variant: account.status === 'active' ? 'danger' : 'default'
        })) return;

        setIsUpdating(true);
        try {
            const { error } = await supabase.schema('api').rpc('bulk_update_account_status', {
                p_account_ids: [account.id],
                p_status: newStatus,
                p_reason: `${actionLabel} by platform admin`,
            });
            if (error) throw error;
            showToast(`${actionLabel.charAt(0).toUpperCase() + actionLabel.slice(1)}ed ${account.display_name}.`, 'success');
            fetchAccount();
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || `Failed to ${actionLabel} account.`, 'error');
        } finally {
            setIsUpdating(false);
        }
    };

    const handleModerateKyc = async (status: 'approved' | 'rejected') => {
        if (!verification) return;
        setIsUpdating(true);
        try {
            const { error } = await supabase.schema('api').rpc('moderate_kyc_verification', {
                p_verification_ids: [verification.id],
                p_status: status,
                p_reason: status === 'rejected' ? 'Documents do not meet quality standards.' : undefined,
            });
            if (error) throw error;
            showToast(`Identity verification ${status} successfully.`, 'success');
            fetchAccount();
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || `Failed to ${status} verification.`, 'error');
        } finally {
            setIsUpdating(false);
        }
    };

    if (isLoading || !account) {
        return (
            <div className={adminStyles.container}>
                {isLoading ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', width: '100%' }}>
                        <Spinner label="Loading account details..." centered />
                    </div>
                ) : (
                    <EmptyState message="Account not found." />
                )}
            </div>
        );
    }

    const badge = STATUS_BADGE_MAP[account.status] || { label: account.status, variant: 'neutral' as BadgeVariant };
    const subpageQuery = searchParams.get('created_at') ? `?created_at=${encodeURIComponent(searchParams.get('created_at')!)}` : '';
    const searchTarget = encodeURIComponent(account.reference || account.display_name);
    const nameTarget = encodeURIComponent(account.display_name);

    return (
        <div className={adminStyles.container}>
            {ConfirmDialog}
            <PageHeader
                title={account.display_name}
                subtitle={`${TYPE_LABEL[account.type] ?? account.type} • ${account.reference} • ${account.country_code || 'KE'}`}
                closeHref="/dashboard/admin/users"
                badge={badge}
                primaryAction={{
                    label: 'Edit Account',
                    onClick: () => router.push(`/dashboard/admin/users/${id}/edit`),
                    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>,
                }}
                secondaryAction={{
                    label: account.status === 'active' ? 'Freeze Account' : 'Unfreeze Account',
                    onClick: handleFreezeUnfreeze,
                    className: account.status === 'active' ? adminStyles.btnSecondary : '',
                    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line></svg>,
                    disabled: isUpdating,
                }}
            />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', marginBottom: '32px' }}>
                <StatCard
                    label="Account Age"
                    value={account.created_at ? formatRelativeTime(account.created_at) : '—'}
                    trend="neutral"
                />
                <StatCard
                    label="Member Count"
                    value={formatNumber(stats?.team_count ?? account.member_count)}
                    trend={(stats?.team_count ?? 0) > 0 ? 'positive' : 'neutral'}
                />
                <StatCard
                    label="Transactions"
                    value={formatNumber(stats?.transactions_created)}
                    trend={(stats?.transactions_created ?? 0) > 0 ? 'positive' : 'neutral'}
                />
                <StatCard
                    label="Reports"
                    value={formatNumber(stats?.reports_received)}
                    trend={(stats?.reports_received ?? 0) > 0 ? 'negative' : 'positive'}
                />
            </div>

            <QuickLinksRow>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    {account.type === 'organizer' && (
                        <QuickLink href={`/dashboard/admin/events?search=${nameTarget}`} label="View Account Events" />
                    )}
                    {account.type === 'advertiser' && (
                        <QuickLink href={`/dashboard/admin/campaigns?search=${nameTarget}`} label="View Account Campaigns" />
                    )}
                    <QuickLink href={`/dashboard/admin/finance?tab=transactions&search=${searchTarget}`} label="View Financial Ledger" />
                    <QuickLink href={`/dashboard/admin/support?tab=queue&search=${nameTarget}`} label="View Support Queue" />
                </div>
                <CopyableLinkChip
                    label="ACCOUNT LINK"
                    href={`/dashboard/admin/users/${id}${subpageQuery}`}
                    url={`${typeof window !== 'undefined' ? window.location.origin : ''}/dashboard/admin/users/${id}${subpageQuery}`}
                />
            </QuickLinksRow>

            <div className={adminStyles.subPageGrid}>
                {/* Left Column: Account Details & KYC & Finance */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                    <div className={adminStyles.pageCard}>
                        <h2 className={adminStyles.sectionTitle}>Account Details</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px' }}>
                            <DetailRow label="Reference" value={account.reference} />
                            <DetailRow label="Type" value={TYPE_LABEL[account.type] ?? account.type} />
                            <DetailRow label="Status" value={account.status.replace(/_/g, ' ')} />
                            <DetailRow label="Country" value={account.country_code || '—'} />
                            <DetailRow label="Primary Owner" value={account.primary_owner_name || '—'} />
                            <DetailRow label="Owner Email" value={account.primary_owner_email || '—'} />
                            <DetailRow label="Verified" value={account.is_verified ? 'Yes' : 'No'} />
                            <DetailRow label="Created" value={formatDate(account.created_at)} />
                            <DetailRow label="Events Created" value={formatNumber(stats?.events_created)} />
                            <DetailRow label="Campaigns Created" value={formatNumber(stats?.campaigns_created)} />
                            <DetailRow label="Tickets Sold" value={formatNumber(stats?.tickets_sold)} />
                            <DetailRow label="Last Updated" value={stats?.updated_at ? formatDate(stats.updated_at) : '—'} />
                        </div>
                    </div>

                    <div className={adminStyles.pageCard} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <h2 className={adminStyles.sectionTitle}>Identity & KYC</h2>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '12px' }}>
                            <span style={{ fontSize: '13px', opacity: 0.6 }}>Verification Status</span>
                            <span style={{ fontSize: '14px', fontWeight: 600 }}>
                                {verification?.status ? verification.status.replace(/_/g, ' ') : 'NOT SUBMITTED'}
                            </span>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                            <DetailRow label="Tier" value={account.kyc_tier ? account.kyc_tier.replace(/_/g, ' ').toUpperCase() : 'NO TIER'} />
                            <DetailRow label="Submitted" value={verification?.created_at ? formatDate(verification.created_at) : '—'} />
                            <DetailRow label="Reviewed" value={verification?.verified_at ? formatDate(verification.verified_at) : '—'} />
                            {verification?.rejection_reason && (
                                <DetailRow label="Rejection Reason" value={verification.rejection_reason} />
                            )}
                        </div>

                        {verification?.uploaded_documents?.length ? (
                            <div>
                                <p style={{ fontSize: '12px', opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
                                    Identity Documents
                                </p>
                                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                    {verification.uploaded_documents.map((doc, idx) => (
                                        <div key={idx} style={{ width: '120px', height: '80px', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--color-interface-outline)', position: 'relative' }}>
                                            <img src={doc} alt={`Doc ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div style={{ padding: '20px', textAlign: 'center', opacity: 0.5, fontSize: '13px' }}>
                                No identity documents submitted.
                            </div>
                        )}

                        {(verification?.status === 'pending' || verification?.status === 'under_review') && (
                            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--color-interface-outline)' }}>
                                <Button variant="secondary" onClick={() => handleModerateKyc('approved')} disabled={isUpdating}>
                                    Approve Docs
                                </Button>
                                <Button variant="danger" onClick={() => handleModerateKyc('rejected')} disabled={isUpdating}>
                                    Reject
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className={adminStyles.pageCard}>
                        <h2 className={adminStyles.sectionTitle}>Finance</h2>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px' }}>
                            <DetailRow label="Cash Balance" value={formatCurrency(account.cash_balance, account.country_code === 'KE' ? 'KES' : 'USD')} />
                            <DetailRow label="Credit Balance" value={formatCurrency(account.credit_balance, account.country_code === 'KE' ? 'KES' : 'USD')} />
                            <DetailRow label="Active Wallets" value={formatNumber(wallets.length)} />
                        </div>

                        {(wallets.length || 0) > 0 && (
                            <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid var(--color-interface-outline)' }}>
                                <p style={{ fontSize: '12px', opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '10px' }}>
                                    Wallets
                                </p>
                                {wallets.map((w) => (
                                    <div key={w.currency} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid var(--color-interface-outline)' }}>
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '13px' }}>{w.currency} Wallet</div>
                                            <div style={{ fontSize: '12px', opacity: 0.6 }}>
                                                Escrow: {formatCurrency(w.escrow_balance || 0, w.currency)} • Credits: {formatCurrency(w.credit_balance || 0, w.currency)}
                                            </div>
                                        </div>
                                        <div style={{ fontWeight: 700, color: 'var(--color-brand-primary)' }}>
                                            {formatCurrency(w.cash_balance || 0, w.currency)}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div style={{ marginTop: '20px', paddingTop: '20px', borderTop: '1px solid var(--color-interface-outline)', display: 'flex', gap: '8px' }}>
                            <Button variant="secondary" onClick={() => router.push(`/dashboard/admin/finance?tab=transactions&search=${searchTarget}`)}>
                                Full Ledger
                            </Button>
                            <Button variant="danger" onClick={() => {
                                // Balance adjustment - opens adjustment flow
                                showToast('Balance adjustment opened via Finance Ledger.', 'info');
                                router.push(`/dashboard/admin/finance?tab=transactions&search=${searchTarget}`);
                            }}>
                                Adjust Balance
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Right Column: Members & Activity */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                    <div className={adminStyles.pageCard} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <h2 className={adminStyles.sectionTitle}>Members</h2>
                        {(members.length || 0) === 0 ? (
                            <div className={adminStyles.pageCard} style={{ opacity: 0.6, fontSize: '13px', padding: '20px', textAlign: 'center' }}>
                                No member records loaded.
                            </div>
                        ) : (
                            members.map((m) => (
                                <div key={m.user_id} className={adminStyles.pageCard} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px 16px' }}>
                                    <div>
                                        <div style={{ fontWeight: 600, fontSize: '14px' }}>{m.full_name || m.email || m.user_id}</div>
                                        <div style={{ fontSize: '12px', opacity: 0.55 }}>{m.email} • {m.role_slug}</div>
                                    </div>
                                    {m.role_slug !== 'owner' && (
                                        <Button
                                            variant="secondary"
                                            onClick={() => {
                                                if (!account) return;
                                                confirm(`Transfer ownership of "${account.display_name}" to ${m.full_name || m.email || m.user_id}?`, {
                                                    title: 'Transfer Account Ownership',
                                                    confirmLabel: 'Transfer Ownership',
                                                    variant: 'danger'
                                                }).then((ok) => {
                                                    if (!ok) return;
                                                    setIsUpdating(true);
                                                    supabase.schema('api').rpc('transfer_account_ownership', {
                                                        p_account_id: account.id,
                                                        p_new_owner_user_id: m.user_id,
                                                    }).then(({ error }) => {
                                                        setIsUpdating(false);
                                                        if (error) {
                                                            showToast(getErrorMessage(error) || 'Failed to transfer ownership.', 'error');
                                                        } else {
                                                            showToast(`Ownership transferred to ${m.full_name || m.email || m.user_id}.`, 'success');
                                                            fetchAccount();
                                                        }
                                                    });
                                                });
                                            }
                                        }>
                                            Make Owner
                                        </Button>
                                    )}
                                </div>
                            ))
                        )}
                    </div>

                    <div className={adminStyles.pageCard}>
                        <h2 className={adminStyles.sectionTitle}>Activity & Links</h2>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {account.type === 'organizer' && (
                                <Button
                                    variant="secondary"
                                    onClick={() => router.push(`/dashboard/admin/events?search=${nameTarget}`)}
                                    style={{ width: '100%', textAlign: 'left' }}
                                >
                                    View Account Events
                                </Button>
                            )}
                            {account.type === 'advertiser' && (
                                <Button
                                    variant="secondary"
                                    onClick={() => router.push(`/dashboard/admin/campaigns?search=${nameTarget}`)}
                                    style={{ width: '100%', textAlign: 'left' }}
                                >
                                    View Account Campaigns
                                </Button>
                            )}
                            <Button
                                variant="secondary"
                                onClick={() => router.push(`/dashboard/admin/finance?tab=transactions&search=${searchTarget}`)}
                                style={{ width: '100%', textAlign: 'left' }}
                            >
                                View Financial Ledger
                            </Button>
                            <Button
                                variant="secondary"
                                onClick={() => router.push(`/dashboard/admin/support?tab=queue&search=${nameTarget}`)}
                                style={{ width: '100%', textAlign: 'left' }}
                            >
                                View Support & Moderation Queue
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

// ── Helper Components ──────────────────────────────────────────────────────

function DetailRow({ label, value }: { label: string; value: string }) {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '13px', opacity: 0.5, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</span>
            <span style={{ fontSize: '14px', fontWeight: 500 }}>{value}</span>
        </div>
    );
}
