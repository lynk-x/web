"use client";

import React, { useState, useMemo } from 'react';
import Modal from '@/components/shared/Modal';
import Button from '@/components/shared/Button';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import { createClient } from '@/utils/supabase/client';
import { useToast } from '@/components/ui/Toast';
import { getErrorMessage } from '@/utils/error';
import type { AdminAccount } from '@/types/admin';

interface GrantKycModalProps {
    account: AdminAccount;
    onClose: () => void;
    onSuccess: () => void;
}

/**
 * Allows an admin to grant an approved KYC verification tier (bypass) to an account.
 */
export default function GrantKycModal({ account, onClose, onSuccess }: GrantKycModalProps) {
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();

    const [kycTier, setKycTier] = useState<'tier_1_basic' | 'tier_2_verified'>('tier_2_verified');
    const [reason, setReason] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!reason.trim()) {
            showToast('Please provide a reason for granting KYC verification.', 'error');
            return;
        }

        setIsSubmitting(true);
        try {
            const { error } = await supabase.schema('api').rpc('admin_upsert_identity_verification', {
                p_account_id: account.id,
                p_kyc_tier: kycTier,
                p_status: 'approved',
                p_reason: reason.trim(),
            });
            if (error) throw error;

            showToast(`Granted ${kycTier} KYC approval to ${account.display_name}.`, 'success');
            onSuccess();
            onClose();
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to grant KYC verification.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={onClose}
            title={`Grant KYC Verification: ${account.display_name}`}
            size="small"
        >
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                    <label className={adminStyles.label}>KYC Tier</label>
                    <select
                        className={adminStyles.select}
                        value={kycTier}
                        onChange={(e) => setKycTier(e.target.value as 'tier_1_basic' | 'tier_2_verified')}
                        disabled={isSubmitting}
                    >
                        <option value="tier_1_basic">Tier 1 — Basic Verified</option>
                        <option value="tier_2_verified">Tier 2 — Full Verified</option>
                    </select>
                </div>

                <div>
                    <label className={adminStyles.label}>Reason / Admin Note</label>
                    <textarea
                        className={adminStyles.textarea}
                        rows={3}
                        required
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Offline partner verification completed via signed agreement"
                        disabled={isSubmitting}
                    />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
                    <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
                        Cancel
                    </Button>
                    <Button type="submit" variant="primary" isLoading={isSubmitting}>
                        Grant KYC Approval
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
