"use client";
import { getErrorMessage } from '@/utils/error';
import { generateEventEmbedding } from '@/utils/embedding';

import { useEffect, useState, use, useMemo } from 'react';
import EventForm from '@/components/features/events/EventForm';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { useOrganization } from '@/context/OrganizationContext';
import { useToast } from '@/components/ui/Toast';

import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import Spinner from '@/components/shared/Spinner';
import PageHeader from '@/components/dashboard/PageHeader';
import { AccountSearchInput } from '@/components/shared/AccountSearchInput';
import type { OrganizerEventFormData, OrganizerEventTicket } from '@/types/organize';

export default function AdminEditEventPage({ params }: { params: Promise<{ id: string }> }) {
    const { id: eventId } = use(params);

    const router = useRouter();
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();
    const { activeAccount } = useOrganization();

    const [initialData, setInitialData] = useState<OrganizerEventFormData | null>(null);
    const [eventCreatedAt, setEventCreatedAt] = useState<string | null>(null);
    const [eventAccountId, setEventAccountId] = useState<string | null>(null);
    const [, setEventCurrency] = useState<string>('KES');
    const [isLoading, setIsLoading] = useState(true);

    const [accountId, setAccountId] = useState<string>('');

    useEffect(() => {
        const fetchEvent = async () => {
            if (!eventId) return;

            try {
                // Fetch event via api.v1_events (public.events is revoked)
                const { data: event, error: eventError } = await supabase
                    .schema('api')
                    .from('v1_events')
                    .select(`
                        id, title, description, category_id, is_online, is_private,
                        location, coordinates, start_datetime, end_datetime, media,
                        account_id, currency, created_at
                    `)
                    .eq('id', eventId)
                    .single();

                if (eventError) throw eventError;

                // Fetch ticket tiers separately via api.v1_ticket_tiers
                const { data: tiers } = await supabase
                    .schema('api')
                    .from('v1_ticket_tiers')
                    .select('id, display_name, price, capacity, description, sales_start, sales_end, max_per_order')
                    .eq('event_id', eventId);

                if (eventError) throw eventError;

                setEventAccountId(event.account_id);
                setAccountId(event.account_id);
                setEventCreatedAt(event.created_at);
                setEventCurrency(event.currency || 'KES');

                // Parse coordinates if they exist
                let coords: [number, number] | undefined;
                if (event.coordinates && typeof event.coordinates === 'string') {
                    // Expecting "POINT(lng lat)"
                    const match = event.coordinates.match(/POINT\((.+) (.+)\)/);
                    if (match) {
                        coords = [parseFloat(match[1]), parseFloat(match[2])];
                    }
                }

                // Parse dates
                const startDt = new Date(event.start_datetime);
                const endDt = new Date(event.end_datetime);

                const formatDate = (d: Date) => d.toISOString().split('T')[0];
                const formatTime = (d: Date) => d.toTimeString().split(' ')[0].substring(0, 5); // HH:MM

                const isPaid = tiers ? tiers.length > 0 : false;

                const mappedTickets: OrganizerEventTicket[] = (tiers || []).map((t: {
                    id: string;
                    display_name: string;
                    price: number;
                    capacity: number;
                    description?: string | null;
                    sales_start?: string | null;
                    sales_end?: string | null;
                    max_per_order?: number | null;
                }) => ({
                    id: t.id,
                    display_name: t.display_name,
                    price: t.price.toString(),
                    capacity: t.capacity.toString(),
                    description: t.description || '',
                    saleStart: t.sales_start ? formatDate(new Date(t.sales_start)) : '',
                    saleEnd: t.sales_end ? formatDate(new Date(t.sales_end)) : '',
                    maxPerOrder: t.max_per_order?.toString() || ''
                }));

                setInitialData({
                    title: event.title,
                    description: event.description,
                    category: event.category_id || '',
                    tags: [],
                    thumbnailUrl: (event.media as { thumbnail?: string } | null)?.thumbnail || '',
                    isOnline: event.is_online ?? false,
                    location: (event.location as { name?: string } | null)?.name || '',
                    coordinates: coords,
                    startDate: formatDate(startDt),
                    startTime: formatTime(startDt),
                    endDate: formatDate(endDt),
                    endTime: formatTime(endDt),
                    isPrivate: event.is_private ?? false,
                    isPaid,
                    tickets: mappedTickets,
                    currency: event.currency || 'KES'
                });

            } catch {
                showToast("Failed to load event data. It may not exist.", "error");
                router.push('/dashboard/admin/events');
            } finally {
                setIsLoading(false);
            }
        };

        fetchEvent();
    }, [eventId, router, showToast, supabase]);

    const handleEdit = async (data: OrganizerEventFormData, file?: File | null) => {
        const resolvedAccountId = accountId || eventAccountId;
        if (!resolvedAccountId || !eventCreatedAt) return;

        try {
            let uploadedThumbnailUrl = data.thumbnailUrl || null;

            // 1. Upload Thumbnail Image (If new file provided)
            if (file) {
                const fileExt = file.name.split('.').pop();
                const fileName = `${resolvedAccountId}_${Date.now()}.${fileExt}`;

                const { data: signData, error: signError } = await supabase.functions.invoke('media-signer', {
                    body: {
                        action: 'upload',
                        folder: 'events',
                        filename: fileName,
                        contentType: file.type,
                        mediaType: 'image',
                    }
                });

                if (signError || !signData?.uploadUrl) {
                    throw new Error(signError?.message || 'Failed to get upload URL');
                }

                const putResponse = await fetch(signData.uploadUrl, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': file.type,
                    },
                    body: file,
                });

                if (!putResponse.ok) {
                    throw new Error('Failed to upload thumbnail to R2');
                }

                uploadedThumbnailUrl = signData.fileUrl;
            }

            // 2. Parse DateTimes
            const startDateTime = new Date(`${data.startDate}T${data.startTime}`).toISOString();
            const endDateTime = new Date(`${data.endDate}T${data.endTime}`).toISOString();

            // 3. Update Event & Tiers via Atomic API RPC
            const { error: eventError } = await supabase
                .schema('api')
                .rpc('upsert_organizer_event', {
                    p_account_id: resolvedAccountId,
                    p_event_id: eventId,
                    p_created_at: eventCreatedAt,
                    p_data: {
                        title: data.title,
                        description: data.description,
                        category_id: data.category || null,
                        starts_at: startDateTime,
                        ends_at: endDateTime,
                        timezone: data.timezone || 'Etc/UTC',
                        location: data.location ? { name: data.location } : null,
                        coordinates: data.coordinates ? `POINT(${data.coordinates[0]} ${data.coordinates[1]})` : null,
                        media: {
                            thumbnail: uploadedThumbnailUrl || initialData?.thumbnailUrl || null,
                        },
                        currency: data.currency || 'KES',
                        is_private: data.isPrivate,
                        is_online: data.isOnline,
                    },
                    p_tiers: data.isPaid
                        ? data.tickets.map((t) => ({
                              id: t.id || undefined,
                              name: t.display_name,
                              price: parseFloat(t.price || '0'),
                              capacity: parseInt(t.capacity || '0', 10),
                              description: t.description || null,
                              max_per_order: t.maxPerOrder ? parseInt(t.maxPerOrder, 10) : 5,
                              sales_start: t.saleStart ? new Date(t.saleStart).toISOString() : eventCreatedAt,
                              sales_end: t.saleEnd ? new Date(t.saleEnd).toISOString() : startDateTime,
                          }))
                        : [],
                });

            if (eventError) throw eventError;

            // Update Event Embedding (Client-side vector sync)
            try {
                let categoryName: string | undefined;
                if (data.category) {
                    const { data: catData } = await supabase
                        .schema('api')
                        .from('v1_event_categories')
                        .select('display_name')
                        .eq('id', data.category)
                        .maybeSingle();
                    if (catData) {
                        categoryName = catData.display_name;
                    }
                }

                const vector = await generateEventEmbedding(
                    data.title,
                    data.description,
                    data.location || undefined,
                    categoryName
                );
                if (vector && vector.length === 384) {
                    const { error: embedError } = await supabase
                        .schema('api')
                        .rpc('save_embedding', {
                            p_entity_type: 'event',
                            p_entity_id: eventId,
                            p_embedding: vector,
                        });
                    if (embedError) {
                        console.error('Failed to update event embedding in database:', embedError);
                    }
                }
            } catch (err) {
                console.error('Failed to generate client embedding for event edit:', err);
            }

            showToast('Event updated successfully!', 'success');
            router.push('/dashboard/admin/events');

        } catch (error: unknown) {
            showToast(getErrorMessage(error) || 'Failed to update event. Please verify inputs.', 'error');
        }
    };

    if (isLoading) {
        return (
            <div className={adminStyles.loadingContainer} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px' }}>
                <Spinner />
            </div>
        );
    }

    if (!initialData) return null;

    return (
        <div className={adminStyles.container}>
            <PageHeader
                title="Admin: Edit Event"
                subtitle="Change event details, timing or ticketing configuration."
                closeHref="/dashboard/admin/events"
            />

            {/* Account Selector — admin can reassign event ownership */}
            <AccountSearchInput
                value={accountId}
                onChange={setAccountId}
                label="Owning Account"
                placeholder="Search accounts by name or reference…"
                countryCode={activeAccount?.country_code || null}
            />

            <div className={adminStyles.pageCard}>
                <EventForm
                    targetAccountId={accountId || eventAccountId || ''}
                    initialData={initialData}
                    isEditMode={true}
                    submitBtnText="Save Changes"
                    onSubmit={handleEdit}
                />
            </div>
        </div>
    );
}
