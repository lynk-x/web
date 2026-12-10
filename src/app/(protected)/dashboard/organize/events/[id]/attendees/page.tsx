"use client";
import { getErrorMessage } from '@/utils/error';

import { useState, useEffect, useMemo, useCallback, use } from 'react';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import { exportToCSV } from '@/utils/export';
import TableToolbar from '@/components/shared/TableToolbar';
import BulkActionsBar, { BulkAction } from '@/components/shared/BulkActionsBar';
import AttendeeTable from '@/components/features/events/attendees/AttendeeTable';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import PageHeader from '@/components/dashboard/PageHeader';
import MultiSelectDropdown from '@/components/shared/MultiSelectDropdown';
import Spinner from '@/components/shared/Spinner';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import type { Attendee } from '@/types/organize';
import ProductTour from '@/components/dashboard/ProductTour';
import { useOrganization } from '@/context/OrganizationContext';
import AddAttendeeModal from '@/components/features/events/attendees/AddAttendeeModal';
import { useResponsivePageSize } from '@/hooks/useResponsivePageSize';

/**
 * Attendee registry view for a specific event in the organizer dashboard.
 * Supports attendee search, status filtering, CSV export, and bulk check-in actions.
 */
export default function EventAttendeesPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const { showToast } = useToast();
    const { confirm, ConfirmDialog } = useConfirmModal();
    const { activeAccount } = useOrganization();
    const supabase = useMemo(() => createClient(), []);

    const [attendees, setAttendees] = useState<Attendee[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [currentPage, setCurrentPage] = useState(1);
    const [eventMeta, setEventMeta] = useState<{ accountId: string; createdAt: string } | null>(null);
    const itemsPerPage = useResponsivePageSize();

    const fetchAttendees = useCallback(async () => {
        setIsLoading(true);
        try {
            // First get event created_at and account_id from the api schema view
            const { data: eventData, error: evErr } = await supabase
                .schema('api')
                .from('v1_events')
                .select('created_at, account_id')
                .eq('id', id)
                .maybeSingle();

            if (evErr) throw evErr;
            if (!eventData) throw new Error('Event not found');

            const resolvedAccountId = activeAccount?.id || eventData.account_id;
            setEventMeta({ accountId: resolvedAccountId, createdAt: eventData.created_at });

            // Now get attendees via RPC
            const { data, error } = await supabase
                .schema('api').rpc('get_organizer_attendees', {
                    p_account_id: resolvedAccountId,
                    p_event_id: id,
                    p_created_at: eventData.created_at,
                    p_limit: 10000,
                    p_offset: 0
                });

            if (error) throw error;

            const mapped: Attendee[] = (data?.items || []).map((row: {
                ticket_id: string;
                full_name?: string | null;
                user_name?: string | null;
                email?: string | null;
                tier_name: string;
                created_at: string;
                status: Attendee['status'];
                ticket_code?: string | null;
            }) => ({
                id: row.ticket_id,
                name: row.full_name || 'Anonymous',
                username: row.user_name || '',
                email: row.email || '',
                tierName: row.tier_name,
                purchaseDate: new Date(row.created_at).toLocaleDateString(),
                status: row.status,
                ticketCode: row.ticket_code || 'N/A'
            }));

            setAttendees(mapped);
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to load attendees.', 'error');
        } finally {
            setIsLoading(false);
        }
    }, [id, supabase, showToast, activeAccount]);

    useEffect(() => {
        fetchAttendees();
    }, [fetchAttendees]);

    // Filter Logic
    const filteredAttendees = attendees.filter(a => {
        const matchesSearch = a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (a.email && a.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
            a.ticketCode.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesStatus = statusFilter.length === 0 || statusFilter.includes(a.status);
        return matchesSearch && matchesStatus;
    });

    const totalPages = Math.ceil(filteredAttendees.length / itemsPerPage);
    const paginatedAttendees = filteredAttendees.slice(
        (currentPage - 1) * itemsPerPage,
        currentPage * itemsPerPage
    );

    useEffect(() => {
        setCurrentPage(1);
        setSelectedIds(new Set());
    }, [searchTerm, statusFilter]);

    const handleSelect = (id: string) => {
        const next = new Set(selectedIds);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        setSelectedIds(next);
    };

    const handleSelectAll = () => {
        if (selectedIds.size === paginatedAttendees.length) {
            setSelectedIds(new Set());
        } else {
            const next = new Set(selectedIds);
            paginatedAttendees.forEach(a => next.add(a.id));
            setSelectedIds(next);
        }
    };

    const handleBulkCheckIn = async () => {
        if (!eventMeta || selectedIds.size === 0) return;
        if (!await confirm(`Check in ${selectedIds.size} selected attendee${selectedIds.size === 1 ? '' : 's'}?`, {
            title: 'Check-in Selected',
            confirmLabel: 'Check In'
        })) return;

        showToast(`Checking in ${selectedIds.size} attendee${selectedIds.size === 1 ? '' : 's'}...`, 'info');
        try {
            const { error } = await supabase.schema('api').rpc('bulk_check_in_tickets', {
                p_ticket_ids: Array.from(selectedIds)
            });
            if (error) throw error;
            showToast('Attendees checked in successfully.', 'success');
            setSelectedIds(new Set());
            fetchAttendees();
        } catch (err: unknown) {
            showToast(getErrorMessage(err) || 'Failed to check in attendees.', 'error');
        }
    };

    const bulkActions: BulkAction[] = [
        {
            label: 'Check-in Selected',
            onClick: handleBulkCheckIn
        }
    ];

    return (
        <div className={adminStyles.container}>
            <PageHeader
                title="Attendee List"
                subtitle="Manage registrations and check-ins for this event."
                closeHref={`/dashboard/organize/events/${id}`}
                dockActionsOnMobile
                hideDivider
                primaryAction={{
                    label: 'Add Attendee',
                    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>,
                    onClick: () => setIsAddModalOpen(true)
                }}
                secondaryAction={{
                    label: 'Export CSV',
                    icon: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>,
                    className: 'tour-attendee-export',
                    onClick: () => {
                        showToast('Generating export...', 'info');
                        exportToCSV(filteredAttendees, `attendees_export_${id}`);
                    }
                }}
            />

            <TableToolbar
                searchPlaceholder="Search by name, email or ticket code..."
                searchValue={searchTerm}
                onSearchChange={setSearchTerm}
                activeFilterCount={statusFilter.length > 0 ? 1 : 0}
                filters={
                    <MultiSelectDropdown
                        multiple
                        options={[
                            { value: 'valid', label: 'Valid' },
                            { value: 'used', label: 'Used' },
                            { value: 'cancelled', label: 'Cancelled' },
                            { value: 'transferred', label: 'Transferred' },
                            { value: 'expired', label: 'Expired' }
                        ]}
                        selectedValues={statusFilter}
                        onChange={setStatusFilter}
                    />
                }
            />

            <BulkActionsBar
                selectedCount={selectedIds.size}
                actions={bulkActions}
                onCancel={() => setSelectedIds(new Set())}
                itemTypeLabel="attendees"
            />

            <div style={{ marginTop: '16px' }} className="tour-attendee-list">
                <AttendeeTable
                    attendees={paginatedAttendees}
                    selectedIds={selectedIds}
                    onSelect={handleSelect}
                    onSelectAll={handleSelectAll}
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={setCurrentPage}
                />
            </div>

            {isLoading && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '200px', width: '100%' }}>
                    <Spinner label="Loading attendees..." centered />
                </div>
            )}

            <AddAttendeeModal
                isOpen={isAddModalOpen}
                onClose={() => setIsAddModalOpen(false)}
                eventId={id}
                accountId={eventMeta?.accountId}
                eventCreatedAt={eventMeta?.createdAt}
                onSuccess={fetchAttendees}
            />

            <ProductTour
                storageKey={activeAccount ? `hasSeenEventAttendeesJoyride_${activeAccount.id}` : 'hasSeenEventAttendeesJoyride_guest'}
                steps={[
                    {
                        target: 'body',
                        placement: 'center',
                        title: 'Attendee Management',
                        content: 'View and manage every registered attendee for this event. Search by name or ticket code, filter by status and perform bulk check-ins or data exports.',
                        skipBeacon: true,
                    },
                    {
                        target: '.tour-attendee-list',
                        title: 'Attendee Registry',
                        content: 'Each row shows an attendee\'s name, ticket tier, purchase date and current ticket status (Valid, Used, Cancelled). Click any row for more detail.',
                    },
                    {
                        target: '.tour-attendee-export',
                        title: 'Export Attendee Data',
                        content: 'Download the complete attendee list as a CSV file for offline use, door list printing or third-party integrations.',
                    }
                ]}
            />

            {ConfirmDialog}
        </div>
    );
}
