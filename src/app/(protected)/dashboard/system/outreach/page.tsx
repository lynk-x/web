"use client";
import { getErrorMessage } from '@/utils/error';

import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import ContentTable, { ContentItem } from '@/components/admin/content/ContentTable';
import { createClient } from '@/utils/supabase/client';
import { LegalDocument, SystemBanner, BroadcastLog, Spotlight, NotificationTemplate } from '@/types/admin';
import { Tabs, TabsList, TabsTrigger } from '@/components/shared/Tabs';
import PageHeader from '@/components/dashboard/PageHeader';
import { useMobileHeaderActions } from '@/components/dashboard/mobileHeaderActionStore';

// ...
import TableToolbar from '@/components/shared/TableToolbar';
import BulkActionsBar, { BulkAction } from '@/components/shared/BulkActionsBar';
import { useToast } from '@/components/ui/Toast';
import LegalDocTable from '@/components/admin/content/LegalDocTable';
import Badge from '@/components/shared/Badge';
import DataTable, { Column } from '@/components/shared/DataTable';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';
import { useUrlTab } from '@/hooks/useUrlTab';

type OutreachTab = 'content' | 'broadcast' | 'templates' | 'legal' | 'banners' | 'spotlights';

function CommunicationsContent() {
    const router = useRouter();
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const supabase = useMemo(() => createClient(), []);

    const [activeTab, handleTabChange] = useUrlTab('tab', 'broadcast', {
        validValues: ['content', 'broadcast', 'templates', 'legal', 'banners', 'spotlights']
    }) as [OutreachTab, (value: OutreachTab) => void];

    useMobileHeaderActions(
        activeTab === 'templates'
            ? []
            : [{
                label:
                    activeTab === 'spotlights' ? 'New Spotlight'
                    : activeTab === 'content' ? 'New Content'
                    : activeTab === 'legal' ? 'New Version'
                    : activeTab === 'broadcast' ? 'New Broadcast'
                    : 'Create Banner',
                onClick: () => {
                    if (activeTab === 'spotlights') router.push('/dashboard/system/outreach/spotlights/create');
                    else if (activeTab === 'content') router.push('/dashboard/system/outreach/create');
                    else if (activeTab === 'legal') router.push('/dashboard/system/outreach/legal/new');
                    else if (activeTab === 'broadcast') router.push('/dashboard/system/outreach/broadcast/create');
                    else router.push('/dashboard/system/outreach/banners/create');
                },
            }],
        [activeTab, router],
    );

    const [contents, setContents] = useState<ContentItem[]>([]);
    const [contentTotal, setContentTotal] = useState(0);
    const [legalDocs, setLegalDocs] = useState<LegalDocument[]>([]);
    const [legalTotal, setLegalTotal] = useState(0);
    const [broadcastLogs, setBroadcastLogs] = useState<BroadcastLog[]>([]);
    const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
    const [banners, setBanners] = useState<SystemBanner[]>([]);
    const [spotlights, setSpotlights] = useState<Spotlight[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // ─── Legal Documents State & Pagination ──────────────────────────────
    const [legalDocPage, setLegalDocPage] = useState(1);
    const legalDocsPerPage = 5;

    // ─── Content State & Search ──────────────────────────────────────────
    const [searchTerm, setSearchTerm] = useState('');
    const [typeFilter, setTypeFilter] = useState('all');
    const [statusFilter] = useState('all');
    const [selectedContentIds, setSelectedContentIds] = useState<Set<string>>(new Set());
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = useResponsivePageSize();

    const fetchData = useCallback(async () => {
        setIsLoading(true);
        try {
            const cmsParams = {
                p_search: searchTerm,
                p_type: typeFilter,
                p_status: statusFilter,
                p_offset: (currentPage - 1) * itemsPerPage,
                p_limit: itemsPerPage
            };

            const legalParams = {
                p_offset: (legalDocPage - 1) * legalDocsPerPage,
                p_limit: legalDocsPerPage
            };

            const [spotlightsRes, broadcastRes, bannerRes, contentRes, legalRes, templatesRes] = await Promise.all([
                supabase.schema('api').rpc('get_spotlights'),
                supabase.schema('api').rpc('get_broadcast_logs', { p_search: searchTerm }),
                supabase.schema('api').rpc('get_banners'),
                supabase.schema('api').rpc('get_cms_pages', cmsParams),
                supabase.schema('api').rpc('get_legal_documents', legalParams),
                supabase.schema('api').rpc('get_notification_templates', { p_search: searchTerm })
            ]);

            if (contentRes.data) {
                setContents((contentRes.data.items || []).map((item: {
                    id: string;
                    title: string;
                    slug: string;
                    type: ContentItem['type'];
                    updated_at: string;
                    status: ContentItem['status'];
                }) => ({
                    id: item.id,
                    title: item.title,
                    slug: item.slug,
                    type: item.type,
                    author: 'System',
                    lastUpdated: new Date(item.updated_at).toLocaleDateString(),
                    status: item.status,
                    content: ''
                })));
                setContentTotal(contentRes.data.total || 0);
            }

            if (legalRes.data) {
                setLegalDocs(legalRes.data.items || []);
                setLegalTotal(legalRes.data.total || 0);
            }

            if (broadcastRes.data) setBroadcastLogs(broadcastRes.data);
            if (templatesRes.data) setTemplates(templatesRes.data);
            if (bannerRes.data) setBanners(bannerRes.data);
            if (spotlightsRes.data) setSpotlights(spotlightsRes.data);

        } catch (error) {
            showToast(getErrorMessage(error) || 'Failed to load some data', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [supabase, showToast, currentPage, itemsPerPage, legalDocPage, legalDocsPerPage, searchTerm, typeFilter, statusFilter]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);



    // ─── Legal Documents Pagination ──────────────────────────────────────
    const totalLegalPages = Math.ceil(legalTotal / legalDocsPerPage);
    const paginatedLegalDocs = legalDocs;

    const handleToggleLegalActive = async (doc: LegalDocument) => {
        try {
            const { error } = await supabase.schema('api').rpc('toggle_legal_document', {
                p_id: doc.id,
                p_is_active: !doc.is_active
            });

            if (error) throw error;
            showToast(`${doc.title} ${!doc.is_active ? 'activated' : 'deactivated'}`, 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const totalPages = Math.ceil(contentTotal / itemsPerPage);
    const paginatedContent = contents;

    useEffect(() => {
        setCurrentPage(1);
        setSelectedContentIds(new Set());
    }, [searchTerm, typeFilter, statusFilter]);

    // Selection Logic
    const handleSelectContent = (id: string) => {
        const newSelected = new Set(selectedContentIds);
        if (newSelected.has(id)) {
            newSelected.delete(id);
        } else {
            newSelected.add(id);
        }
        setSelectedContentIds(newSelected);
    };

    const handleSelectAll = () => {
        if (selectedContentIds.size === paginatedContent.length) {
            setSelectedContentIds(new Set());
        } else {
            const newSelected = new Set(selectedContentIds);
            paginatedContent.forEach(item => newSelected.add(item.id));
            setSelectedContentIds(newSelected);
        }
    };

    const handleDeleteContent = async (item: ContentItem) => {
        if (!await confirm(`Delete "${item.title}"? This action cannot be undone.`, {
            title: 'Delete Content',
            confirmLabel: 'Delete',
        })) {
            return;
        }
        try {
            const { error } = await supabase.schema('api').rpc('delete_cms_page', { p_id: item.id });
            if (error) throw error;
            showToast(`Deleted "${item.title}"`, 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to delete content item', 'error');
        }
    };

    const handleBulkAction = async (action: 'publish' | 'archive' | 'delete') => {
        const ids = Array.from(selectedContentIds);
        showToast(`${action.charAt(0).toUpperCase() + action.slice(1)}ing items...`, 'info');

        try {
            let error;
            if (action === 'delete') {
                for (const id of ids) {
                    await supabase.schema('api').rpc('delete_cms_page', { p_id: id });
                }
            } else {
                await supabase.schema('api').rpc('bulk_update_cms_page_status', {
                    p_ids: ids,
                    p_status: action === 'publish' ? 'published' : 'archived'
                });
            }

            if (error) throw error;
            showToast(`Bulk ${action} successful`, 'success');
            setSelectedContentIds(new Set());
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const bulkActions: BulkAction[] = [
        { label: 'Publish Selected', onClick: () => handleBulkAction('publish'), variant: 'success' },
        { label: 'Archive Selected', onClick: () => handleBulkAction('archive') },
        { label: 'Delete Selected', onClick: () => handleBulkAction('delete'), variant: 'danger' }
    ];

    const broadcastColumns: Column<BroadcastLog>[] = [
        {
            header: 'Subject',
            render: (log) => (
                <div style={{ fontWeight: 600 }}>{log.subject}</div>
            ),
        },
        {
            header: 'Type',
            render: (log) => <Badge label={(log.type || 'unknown').replace('_', ' ')} variant="info" />,
        },
        {
            header: 'Targeting',
            render: (log) => (
                <div style={{ fontSize: '13px' }}>
                    <span style={{ textTransform: 'capitalize' }}>{log.targeting_type}</span>
                    {(log.fcm_tokens_count || 0) > 0 && (
                        <span style={{ opacity: 0.6, marginLeft: '6px' }}>({log.fcm_tokens_count} tokens)</span>
                    )}
                </div>
            ),
        },
        {
            header: 'Date Sent',
            render: (log) => (
                <div style={{ fontSize: '13px', opacity: 0.7 }}>
                    {new Date(log.created_at).toLocaleDateString()}
                </div>
            ),
        },
    ];

    const spotlightColumns: Column<Spotlight>[] = [
        {
            header: 'Hero Content',
            render: (s) => (
                <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                    {s.background_url && (
                        <div style={{ width: '60px', height: '36px', borderRadius: '4px', background: `url(${s.background_url}) no-repeat center`, backgroundSize: 'cover' }} />
                    )}
                    <div>
                        <div style={{ fontWeight: 600 }}>{s.title}</div>
                        <div style={{ fontSize: '12px', opacity: 0.6 }}>Order: {s.display_order}</div>
                    </div>
                </div>
            ),
        },
        {
            header: 'Target Segment',
            render: (s) => <Badge label={(s.target || 'all').replace('_', ' ')} variant="neutral" />,
        },
        {
            header: 'Status',
            render: (s) => (
                <Badge
                    label={s.is_active ? 'Visible' : 'Hidden'}
                    variant={s.is_active ? 'success' : 'neutral'}
                    showDot={s.is_active}
                />
            ),
        },
        {
            header: 'Actions',
            render: (s) => (
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button className={adminStyles.btnSecondary} style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => router.push(`/dashboard/system/outreach/spotlights/edit/${s.id}`)}>Edit</button>
                    <button className={adminStyles.btnSecondary} style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => handleToggleSpotlight(s)}>
                        {s.is_active ? 'Hide' : 'Show'}
                    </button>
                    <button className={adminStyles.btnSecondary} style={{ padding: '6px 12px', fontSize: '12px', color: '#ff4d4d' }} onClick={() => handleDeleteSpotlight(s.id)}>
                        Delete
                    </button>
                </div>
            ),
        },
    ];

    const bannerColumns: Column<SystemBanner>[] = [
        {
            header: 'Banner Info',
            render: (banner) => (
                <div>
                    <div style={{ fontWeight: 600 }}>{banner.title}</div>
                    <div style={{ fontSize: '12px', opacity: 0.6 }}>
                        {new Date(banner.starts_at).toLocaleDateString()} {banner.ends_at ? `- ${new Date(banner.ends_at).toLocaleDateString()}` : '(Ongoing)'}
                    </div>
                </div>
            ),
        },
        {
            header: 'Visual Type',
            render: (banner) => <Badge label={banner.type.toUpperCase()} variant={banner.type} />,
        },
        {
            header: 'Status',
            render: (banner) => (
                <Badge
                    label={banner.is_active ? 'Live' : 'Inactive'}
                    variant={banner.is_active ? 'success' : 'neutral'}
                    showDot={banner.is_active}
                />
            ),
        },
        {
            header: 'Actions',
            render: (banner) => (
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button className={adminStyles.btnSecondary} style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => router.push(`/dashboard/system/outreach/banners/edit/${banner.id}`)}>Edit</button>
                    <button className={adminStyles.btnSecondary} style={{ padding: '6px 12px', fontSize: '12px' }} onClick={() => handleToggleBanner(banner)}>
                        {banner.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button className={adminStyles.btnSecondary} style={{ padding: '6px 12px', fontSize: '12px', color: '#ff4d4d' }} onClick={() => handleDeleteBanner(banner.id)}>
                        Delete
                    </button>
                </div>
            ),
        },
    ];

    // ─── Banner Logic ───
    const liveBanner = banners.find(b => b.is_active);

    const handleToggleBanner = async (banner: SystemBanner) => {
        try {
            const { error } = await supabase.schema('api').rpc('toggle_banner', {
                p_id: banner.id,
                p_is_active: !banner.is_active
            });
            if (error) throw error;
            showToast(`Banner ${!banner.is_active ? 'activated' : 'deactivated'}`, 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const handleDeleteBanner = async (id: string) => {
        if (!await confirm('Are you sure you want to delete this banner?')) return;
        try {
            const { error } = await supabase.schema('api').rpc('delete_banner', { p_id: id });
            if (error) throw error;
            showToast('Banner deleted', 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    // ─── Spotlight Logic ───
    const handleToggleSpotlight = async (spotlight: Spotlight) => {
        try {
            const { error } = await supabase.schema('api').rpc('toggle_spotlight', {
                p_id: spotlight.id,
                p_is_active: !spotlight.is_active
            });
            if (error) throw error;
            showToast(`Spotlight ${!spotlight.is_active ? 'activated' : 'deactivated'}`, 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const handleDeleteSpotlight = async (id: string) => {
        if (!await confirm('Are you sure you want to delete this spotlight?')) return;
        try {
            const { error } = await supabase.schema('api').rpc('delete_spotlight', { p_id: id });
            if (error) throw error;
            showToast('Spotlight deleted', 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    // ─── Notification Templates Logic ───
    const handleToggleTemplate = async (template: NotificationTemplate) => {
        if (template.is_active) {
            const ok = await confirm(
                `Deactivate "${template.name}" (${template.slug})? In-app, push and email delivery for this template will be paused until reactivated.`
            );
            if (!ok) return;
        }
        try {
            const { error } = await supabase.schema('api').rpc('toggle_notification_template', {
                p_slug: template.slug,
                p_is_active: !template.is_active
            });
            if (error) throw error;
            showToast(`Template ${!template.is_active ? 'activated' : 'deactivated'}`, 'success');
            fetchData();
        } catch (err: unknown) {
            showToast(getErrorMessage(err), 'error');
        }
    };

    const templateColumns: Column<NotificationTemplate>[] = [
        {
            header: 'Template',
            render: (tpl) => (
                <div>
                    <div style={{ fontWeight: 600 }}>{tpl.name}</div>
                    <div style={{ fontSize: '12px', opacity: 0.6, fontFamily: 'monospace' }}>{tpl.slug}</div>
                </div>
            ),
        },
        {
            header: 'Type',
            render: (tpl) => <Badge label={tpl.type} variant="neutral" />,
        },
        {
            header: 'Channels',
            render: (tpl) => (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {tpl.has_email && <Badge label="Email" variant="info" />}
                    {tpl.has_push && <Badge label="Push" variant="neutral" />}
                    {tpl.has_sms && <Badge label="SMS" variant="neutral" />}
                </div>
            ),
        },
        {
            header: 'Status',
            render: (tpl) => (
                <Badge
                    label={tpl.is_active ? 'Active' : 'Inactive'}
                    variant={tpl.is_active ? 'success' : 'neutral'}
                    showDot={tpl.is_active}
                />
            ),
        },
        {
            header: 'Actions',
            render: (tpl) => (
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button
                        className={adminStyles.btnSecondary}
                        style={{ padding: '6px 12px', fontSize: '12px', color: tpl.is_active ? '#ff4d4d' : undefined }}
                        onClick={() => handleToggleTemplate(tpl)}
                    >
                        {tpl.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                </div>
            ),
        },
    ];

    return (
        <div className={adminStyles.container}>
            {ConfirmDialog}
            <PageHeader
                title="Outreach"
                subtitle="Manage platform content, spotlights and notifications."
            />



            <div style={{ marginBottom: '24px' }}>
                <TableToolbar
                    searchPlaceholder={
                        activeTab === 'content' ? "Search by title or slug..." :
                            activeTab === 'broadcast' ? "Search history..." :
                                activeTab === 'templates' ? "Search template name, slug or type..." :
                                    "Search content..."
                    }
                    searchValue={searchTerm}
                    onSearchChange={setSearchTerm}
                >
                    {activeTab !== 'templates' && (
                        <button
                            className={adminStyles.btnPrimary}
                            onClick={() => {
                                if (activeTab === 'spotlights') router.push('/dashboard/system/outreach/spotlights/create');
                                else if (activeTab === 'content') router.push('/dashboard/system/outreach/create');
                                else if (activeTab === 'legal') router.push('/dashboard/system/outreach/legal/new');
                                else if (activeTab === 'broadcast') router.push('/dashboard/system/outreach/broadcast/create');
                                else router.push('/dashboard/system/outreach/banners/create');
                            }}
                            style={{ whiteSpace: 'nowrap' }}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="12" y1="5" x2="12" y2="19"></line>
                                <line x1="5" y1="12" x2="19" y2="12"></line>
                            </svg>
                            {activeTab === 'spotlights' ? 'New Spotlight' :
                                activeTab === 'content' ? 'New Content' :
                                    activeTab === 'legal' ? 'New Version' :
                                        activeTab === 'broadcast' ? 'New Broadcast' : 'Create Banner'}
                        </button>
                    )}
                </TableToolbar>
            </div>

            <Tabs value={activeTab} onValueChange={(newTab) => handleTabChange(newTab as OutreachTab)}>
                <div className={adminStyles.tabsHeaderRow} style={{ borderBottom: 'none' }}>
                    <TabsList>
                        <TabsTrigger value="broadcast">Broadcasts</TabsTrigger>
                        <TabsTrigger value="templates">Templates</TabsTrigger>
                        <TabsTrigger value="spotlights">Spotlights</TabsTrigger>
                        <TabsTrigger value="banners">Alert Banners</TabsTrigger>
                        <TabsTrigger value="content">Info Pages</TabsTrigger>
                        <TabsTrigger value="legal">Legals</TabsTrigger>
                    </TabsList>

                    {activeTab === 'content' && (
                        <div className={adminStyles.filterGroup} style={{ marginBottom: 0 }}>
                            {['all', 'page', 'post', 'announcement'].map(type => (
                                <button key={type} className={`${adminStyles.chip} ${typeFilter === type ? adminStyles.chipActive : ''}`} onClick={() => setTypeFilter(type)}>
                                    {type === 'all' ? 'All Types' : type.charAt(0).toUpperCase() + type.slice(1) + 's'}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* ─── TAB: TEMPLATES ─── */}
                {activeTab === 'templates' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xl)' }}>
                        <DataTable<NotificationTemplate> data={templates.map(t => ({ ...t, id: t.slug }))} columns={templateColumns} emptyMessage="No notification templates found." isLoading={isLoading} />
                    </div>
                )}

                {/* ─── TAB: SPOTLIGHTS ─── */}
                {activeTab === 'spotlights' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xl)' }}>
                        <DataTable<Spotlight> data={spotlights} columns={spotlightColumns} emptyMessage="No spotlights configured yet." isLoading={isLoading} />
                    </div>
                )}

                {/* ─── TAB: BROADCAST ─── */}
                {activeTab === 'broadcast' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xl)' }}>
                        <DataTable<BroadcastLog> data={broadcastLogs} columns={broadcastColumns} emptyMessage="No broadcast history found." isLoading={isLoading} />
                    </div>
                )}

            {/* ─── TAB: SYSTEM BANNERS ─── */}
            {activeTab === 'banners' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xl)' }}>
                    {liveBanner && (
                        <div className={adminStyles.pageCard} style={{ padding: '16px', border: '1px solid var(--color-interface-outline)', background: 'rgba(255, 255, 255, 0.02)' }}>
                            <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', opacity: 0.5, marginBottom: '12px', fontWeight: 600 }}>Live Banner Highlight</div>
                            <div style={{
                                padding: '16px',
                                background: liveBanner.type === 'error' ? 'rgba(255, 77, 77, 0.08)' : liveBanner.type === 'warning' ? 'rgba(255, 193, 7, 0.08)' : 'rgba(32, 249, 40, 0.08)',
                                borderLeft: `4px solid var(--color-brand-${liveBanner.type === 'info' ? 'primary' : liveBanner.type})`,
                                borderRadius: '4px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px'
                            }}>
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={`var(--color-brand-${liveBanner.type === 'info' ? 'primary' : liveBanner.type})`} strokeWidth="2">
                                    {liveBanner.type === 'success' ? <polyline points="20 6 9 17 4 12" /> : <circle cx="12" cy="12" r="10" />}
                                </svg>
                                <div style={{ fontSize: '14px' }}>
                                    <strong style={{ color: `var(--color-brand-${liveBanner.type === 'info' ? 'primary' : liveBanner.type})` }}>{liveBanner.title}:</strong> {liveBanner.content}
                                </div>
                            </div>
                        </div>
                    )}
                    <DataTable<SystemBanner> data={banners} columns={bannerColumns} emptyMessage="No banners configured yet." isLoading={isLoading} />
                </div>
            )}


            {activeTab === 'content' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xl)' }}>

                    <BulkActionsBar selectedCount={selectedContentIds.size} actions={bulkActions} onCancel={() => setSelectedContentIds(new Set())} itemTypeLabel="items" />

                    <ContentTable
                        items={paginatedContent}
                        selectedIds={selectedContentIds}
                        onSelect={handleSelectContent}
                        onSelectAll={handleSelectAll}
                        currentPage={currentPage}
                        totalPages={totalPages}
                        onPageChange={setCurrentPage}
                        onDelete={handleDeleteContent}
                        isLoading={isLoading}
                    />
                </div>
            )}

                {/* ─── TAB: LEGAL DOCUMENTS ─── */}
                {activeTab === 'legal' && (
                    <LegalDocTable
                        documents={paginatedLegalDocs}
                        currentPage={legalDocPage}
                        totalPages={totalLegalPages}
                        onPageChange={setLegalDocPage}
                        onSetActive={handleToggleLegalActive}
                        isLoading={isLoading}
                    />
                )}
            </Tabs>
        </div>
    );
}

export default function AdminCommunicationsPage() {
    return (
        <Suspense fallback={<div className={adminStyles.loading}>Loading Outreach...</div>}>
            <CommunicationsContent />
        </Suspense>
    );
}
