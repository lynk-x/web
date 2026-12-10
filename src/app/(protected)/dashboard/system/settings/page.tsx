"use client";

/**
 * Global System Settings page.
 * Allows platform operators to configure feature flags, payment providers,
 * active regions, and generic system constants in a secure space.
 */

import { useState, Suspense } from 'react';
import sharedStyles from '@/components/dashboard/DashboardShared.module.css';
import adminStyles from '../../admin/page.module.css'; // Leverage utility styles for tabs/chips
import ConfigTab from '@/components/system/settings/ConfigTab';
import FeatureFlagTab from '@/components/system/settings/FeatureFlagTab';
import RegionsTab from '@/components/system/settings/RegionsTab';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/shared/Tabs';
import TableToolbar from '@/components/shared/TableToolbar';
import MultiSelectDropdown from '@/components/shared/MultiSelectDropdown';
import PageHeader from '@/components/dashboard/PageHeader';
import { useMobileHeaderActions } from '@/components/dashboard/mobileHeaderActionStore';
import { useUrlTab } from '@/hooks/useUrlTab';

type Tab = 'config' | 'feature-flags' | 'regions';

function SystemSettingsContent() {
    const [activeTab, handleTabChange] = useUrlTab('tab', 'config', {
        validValues: ['config', 'feature-flags', 'regions']
    }) as [Tab, (value: Tab) => void];

    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [triggerCreate, setTriggerCreate] = useState(0);

    const getSearchPlaceholder = () => {
        switch (activeTab) {
            case 'config': return 'Search configurations...';
            case 'feature-flags': return 'Search feature flags...';
            case 'regions': return 'Search supported countries...';
            default: return 'Search...';
        }
    };

    const getTabActionLabel = () => {
        switch (activeTab) {
            case 'config': return 'Add Config';
            case 'feature-flags': return 'Create Flag';
            default: return null;
        }
    };

    const actionLabel = getTabActionLabel();
    useMobileHeaderActions(
        actionLabel ? [{ label: actionLabel, onClick: () => setTriggerCreate(prev => prev + 1) }] : [],
        [actionLabel],
    );

    return (
        <div className={sharedStyles.container}>
            <PageHeader
                title="Global System Settings"
                subtitle="Configure system-wide parameters, feature flags, gateways, and legal regions."
            />

            <div style={{ marginTop: '24px' }}>
                <TableToolbar
                    searchPlaceholder={getSearchPlaceholder()}
                    searchValue={searchTerm}
                    onSearchChange={setSearchTerm}
                    activeFilterCount={['config', 'regions'].includes(activeTab) && statusFilter !== 'all' ? 1 : 0}
                    filters={
                        ['config', 'regions'].includes(activeTab) ? (
                            <MultiSelectDropdown
                                options={[
                                    { value: 'active', label: 'Active' },
                                    { value: 'inactive', label: 'Inactive' },
                                ]}
                                selectedValues={statusFilter === 'all' ? [] : [statusFilter]}
                                onChange={(vals) => setStatusFilter(vals.length === 1 ? vals[0] : 'all')}
                            />
                        ) : undefined
                    }
                >
                    {getTabActionLabel() && (
                        <button
                            className={adminStyles.btnPrimary}
                            onClick={() => setTriggerCreate(prev => prev + 1)}
                            style={{ padding: '8px 16px', borderRadius: '8px', fontSize: '14px', fontWeight: '600' }}
                        >
                            {getTabActionLabel()}
                        </button>
                    )}
                </TableToolbar>
            </div>

            <Tabs value={activeTab} onValueChange={(newTab) => handleTabChange(newTab as Tab)}>
                <div className={adminStyles.tabsHeaderRow} style={{ borderBottom: 'none', marginTop: '16px' }}>
                    <TabsList>
                        <TabsTrigger value="config">System Config</TabsTrigger>
                        <TabsTrigger value="feature-flags">Feature Flags</TabsTrigger>
                        <TabsTrigger value="regions">Available Regions</TabsTrigger>
                    </TabsList>
                </div>

                <div style={{ marginTop: '24px' }}>
                    <TabsContent value="config">
                        <ConfigTab searchTerm={searchTerm} statusFilter={statusFilter} triggerCreate={triggerCreate} />
                    </TabsContent>
                    <TabsContent value="feature-flags">
                        <FeatureFlagTab searchTerm={searchTerm} triggerCreate={triggerCreate} />
                    </TabsContent>
                    <TabsContent value="regions">
                        <RegionsTab searchTerm={searchTerm} statusFilter={statusFilter} />
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    );
}

export default function SystemSettingsPage() {
    return (
        <Suspense fallback={<div style={{ padding: '40px', textAlign: 'center', opacity: 0.5 }}>Loading Settings...</div>}>
            <SystemSettingsContent />
        </Suspense>
    );
}
