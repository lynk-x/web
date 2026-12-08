"use client";
import { getErrorMessage } from '@/utils/error';

import { useState, useEffect, useCallback, useMemo } from 'react';
import DataTable, { Column } from '@/components/shared/DataTable';
import Badge, { BadgeVariant } from '@/components/shared/Badge';
import Toggle from '@/components/shared/Toggle';
import Modal from '@/components/shared/Modal';
import FormRow from '@/components/shared/FormRow';
import Button from '@/components/shared/Button';
import { useToast } from '@/components/ui/Toast';
import type { ActionItem } from '@/types/shared';
import adminStyles from '@/app/(protected)/dashboard/admin/page.module.css';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';

export interface FeatureFlag {
    key: string;
    is_enabled: boolean;
    description: string;
    platforms: string[];
    rollout_percent: number;
    updated_at: string;
}

export default function FeatureFlagTab({
    searchTerm = '',
    triggerCreate = 0,
}: {
    searchTerm?: string;
    triggerCreate?: number;
}) {
    const router = useRouter();
    const { showToast } = useToast();
    const supabase = useMemo(() => createClient().schema('api' as any), []);

    const [flags, setFlags] = useState<FeatureFlag[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [newFlag, setNewFlag] = useState({
        key: '',
        description: '',
        is_enabled: false,
        rollout_percent: 100
    });
    const itemsPerPage = 8;

    const fetchFlags = useCallback(async () => {
        setIsLoading(true);
        try {
            const { data, error } = await supabase.schema('api').rpc('get_feature_flags');

            if (error) throw error;
            setFlags(data || []);
        } catch (error: unknown) {
            showToast(getErrorMessage(error) || 'Failed to fetch feature flags', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, showToast]);

    useEffect(() => {
        fetchFlags();
    }, [fetchFlags]);

    useEffect(() => {
        if (triggerCreate > 0) {
            setNewFlag({ key: '', description: '', is_enabled: false, rollout_percent: 100 });
            setIsCreateModalOpen(true);
        }
    }, [triggerCreate]);

    const handleCreateFlag = async () => {
        const trimmedKey = newFlag.key.trim();
        if (!trimmedKey) {
            showToast('Feature flag key is required', 'error');
            return;
        }
        setIsCreating(true);
        try {
            const { error } = await supabase.schema('api').rpc('upsert_feature_flag', {
                p_key: trimmedKey,
                p_is_enabled: newFlag.is_enabled,
                p_description: newFlag.description.trim(),
                p_rollout_percent: Math.min(100, Math.max(0, Number(newFlag.rollout_percent) || 0))
            });
            if (error) throw error;
            showToast(`Feature flag "${trimmedKey}" saved`, 'success');
            setIsCreateModalOpen(false);
            fetchFlags();
        } catch (error: unknown) {
            showToast(getErrorMessage(error) || 'Failed to save feature flag', 'error');
        } finally {
            setIsCreating(false);
        }
    };

    const handleToggleFlag = async (key: string, currentValue: boolean) => {
        try {
            const { error } = await supabase.schema('api').rpc('toggle_feature_flag', {
                p_key: key,
                p_is_enabled: !currentValue
            });

            if (error) throw error;

            // Optimistic update
            setFlags(prev => prev.map(f =>
                f.key === key ? { ...f, is_enabled: !currentValue } : f
            ));

            showToast(`Feature "${key}" ${!currentValue ? 'turned ON' : 'turned OFF'}`, 'success');
        } catch (error: unknown) {
            showToast(getErrorMessage(error) || 'Failed to update feature flag', 'error');
        }
    };

    const filteredFlags = flags.filter(flag =>
        flag.key.toLowerCase().includes(searchTerm.toLowerCase()) ||
        flag.description.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const totalPages = Math.ceil(filteredFlags.length / itemsPerPage);
    const paginatedFlags = filteredFlags.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    const getPlatformBadge = (platform: string): BadgeVariant => {
        switch (platform) {
            case 'web': return 'info';
            case 'ios': return 'neutral';
            case 'android': return 'success';
            default: return 'subtle';
        }
    };

    const columns: Column<FeatureFlag>[] = [
        {
            header: 'Flag Key',
            render: (flag) => (
                <div>
                    <div style={{ fontWeight: 600, fontSize: '14px', fontFamily: 'monospace' }}>{flag.key}</div>
                    <div style={{ fontSize: '12px', opacity: 0.6 }}>{flag.description}</div>
                </div>
            )
        },
        {
            header: 'Rollout',
            render: (flag) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{ width: `${flag.rollout_percent}%`, height: '100%', background: 'var(--color-brand-primary)' }} />
                    </div>
                    <span style={{ fontSize: '12px' }}>{flag.rollout_percent}%</span>
                </div>
            )
        },
        {
            header: 'Platforms',
            render: (flag) => (
                <div style={{ display: 'flex', gap: '4px' }}>
                    {flag.platforms.map(p => (
                        <Badge key={p} label={p} variant={getPlatformBadge(p)} />
                    ))}
                </div>
            )
        },
        {
            header: 'Regions',
            render: (flag) => {
                const regions = (flag as any).allowed_regions as string[] | undefined;
                if (!regions || regions.length === 0) {
                    return <span style={{ fontSize: '12px', opacity: 0.4 }}>All</span>;
                }
                return (
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {regions.map(r => <Badge key={r} label={r} variant="subtle" />)}
                    </div>
                );
            }
        },
        {
            header: 'Status',
            headerStyle: { width: '60px', textAlign: 'right', paddingRight: '0' },
            cellStyle: { width: '60px', textAlign: 'right', paddingRight: '0' },
            render: (flag) => (
                <Toggle
                    enabled={flag.is_enabled}
                    onChange={() => handleToggleFlag(flag.key, flag.is_enabled)}
                />
            )
        }
    ];

    const getRowActions = (flag: FeatureFlag): ActionItem[] => [
        {
            label: 'Toggle On/Off',
            onClick: () => handleToggleFlag(flag.key, flag.is_enabled),
        }
    ];

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xl)' }}>

            <DataTable<any>
                data={paginatedFlags.map(f => ({ ...f, id: f.key }))}
                columns={columns}
                getActions={getRowActions}
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                isLoading={isLoading}
            />

            <Modal
                isOpen={isCreateModalOpen}
                onClose={() => setIsCreateModalOpen(false)}
                title="Create Feature Flag"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setIsCreateModalOpen(false)} disabled={isCreating}>
                            Cancel
                        </Button>
                        <Button variant="primary" onClick={handleCreateFlag} disabled={isCreating || !newFlag.key.trim()}>
                            {isCreating ? 'Saving...' : 'Create Flag'}
                        </Button>
                    </>
                }
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <FormRow label="Flag Key">
                        <input
                            className={adminStyles.input}
                            placeholder="e.g. enable_regional_payouts"
                            value={newFlag.key}
                            onChange={(e) => setNewFlag({ ...newFlag, key: e.target.value })}
                        />
                    </FormRow>
                    <FormRow label="Description">
                        <textarea
                            className={adminStyles.textarea}
                            placeholder="What this flag gates..."
                            value={newFlag.description}
                            onChange={(e) => setNewFlag({ ...newFlag, description: e.target.value })}
                        />
                    </FormRow>
                    <FormRow label="Rollout Percentage (0-100)">
                        <input
                            type="number"
                            min={0}
                            max={100}
                            className={adminStyles.input}
                            value={newFlag.rollout_percent}
                            onChange={(e) => setNewFlag({ ...newFlag, rollout_percent: Number(e.target.value) })}
                        />
                    </FormRow>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '13px', fontWeight: 500 }}>Enabled on creation</span>
                        <Toggle
                            enabled={newFlag.is_enabled}
                            onChange={() => setNewFlag({ ...newFlag, is_enabled: !newFlag.is_enabled })}
                        />
                    </div>
                </div>
            </Modal>
        </div>
    );
}
