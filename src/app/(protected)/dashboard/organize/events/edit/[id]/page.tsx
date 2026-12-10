"use client";
import { getErrorMessage } from '@/utils/error';
import { generateEventEmbedding } from '@/utils/embedding';

import React, { useEffect, useState } from 'react';
import EventForm from '@/components/features/events/EventForm';
import { useRouter, useParams } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { createEventsRepository } from '@/lib/repositories';
import { useOrganization } from '@/context/OrganizationContext';
import { useToast } from '@/components/ui/Toast';
import { toUtcIso } from '@/utils/format';
import Spinner from '@/components/shared/Spinner';

import type { OrganizerEventFormData, OrganizerEventTicket } from '@/types/organize';

/**
 * Event editing view for organizers to update event metadata, timing, location, and ticket tiers.
 */
export default function EditEventPage() {
    const params = useParams();
    const eventId = params.id as string;

    const router = useRouter();
    const supabase = createClient();
    const { activeAccount } = useOrganization();
    const { showToast } = useToast();

    const [initialData, setInitialData] = useState<OrganizerEventFormData | null>(null);
    const [eventCreatedAt, setEventCreatedAt] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const fetchEvent = async () => {
            if (!eventId) return;
            if (!activeAccount) {
                setIsLoading(false);
                return;
            }

            try {
                const eventsRepo = createEventsRepository(supabase);

                // Event, tiers, and tags are all independent reads keyed
                // only on eventId/activeAccount — fired together instead of
                // three sequential round trips.
                const [eventResult, tiersResult, tagsResult] = await Promise.all([
                    eventsRepo.findById(eventId),
                    eventsRepo.getTiers(eventId),
                    eventsRepo.getEventTags(eventId),
                ]);

                if (eventResult.error) throw eventResult.error;
                const event = eventResult.data;
                if (!event || event.account_id !== activeAccount.id) {
                    throw new Error('Event not found or access denied.');
                }

                if (tiersResult.error) throw tiersResult.error;
                const tiers = tiersResult.data ?? [];

                if (tagsResult.error) throw tagsResult.error;
                const eventTags = tagsResult.data ?? [];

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
                }) => {
                    const tz = event.timezone || 'Etc/UTC';
                    const formatDateLocal = (d: Date) => {
                        const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d).split('-');
                        return `${parts[0]}-${parts[1]}-${parts[2]}`;
                    };
                    return {
                        id: t.id,
                        display_name: t.display_name,
                        price: t.price.toString(),
                        capacity: t.capacity.toString(),
                        description: t.description || '',
                        saleStart: t.sales_start ? formatDateLocal(new Date(t.sales_start)) : '',
                        saleEnd: t.sales_end ? formatDateLocal(new Date(t.sales_end)) : '',
                        maxPerOrder: t.max_per_order?.toString() || ''
                    };
                });

                const mappedTags = (eventTags || []).map((t: { name: string }) => t.name).filter(Boolean);

                setInitialData({
                    title: event.title,
                    description: event.description,
                    category: event.category_id || '',
                    tags: mappedTags,
                    thumbnailUrl: (event.media as { thumbnail?: string } | null)?.thumbnail || '',
                    isOnline: event.is_online ?? false,
                    location: (event.location as { name?: string } | null)?.name || '',
                    startDate: formatDate(startDt),
                    startTime: formatTime(startDt),
                    endDate: formatDate(endDt),
                    endTime: formatTime(endDt),
                    isPrivate: event.is_private ?? false,
                    isPaid,
                    currency: (event as { currency?: string }).currency || 'KES',
                    tickets: mappedTickets,
                    timezone: event.timezone || 'Etc/UTC'
                });
                setEventCreatedAt(event.created_at);

            } catch (error: unknown) {
                console.error("Error fetching event:", error);
                showToast(getErrorMessage(error) || "Failed to load event data. It may not exist or belong to your organization.", "error");
                router.push('/dashboard/organize/events');
            } finally {
                setIsLoading(false);
            }
        };

        fetchEvent();
    }, [activeAccount, eventId, router, showToast, supabase]);

    const handleEdit = async (data: OrganizerEventFormData, file?: File | null) => {
        if (!activeAccount) {
            showToast('You must select an organization first.', 'error');
            return;
        }

        try {
            let uploadedThumbnailUrl = data.thumbnailUrl || null;

            // 1. Upload Thumbnail Image (If new file provided)
            if (file) {
                const fileExt = file.name.split('.').pop();
                const fileName = `${activeAccount.id}_${Date.now()}.${fileExt}`;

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

            // 2. Parse DateTimes — convert to UTC relative to the event's selected timezone.
            const startDateTime = toUtcIso(data.startDate, data.startTime, data.timezone);
            const endDateTime = toUtcIso(data.endDate, data.endTime, data.timezone);

            // 3. Upsert Event & Tiers via Atomic RPC
            const { error: rpcError } = await supabase.schema('api').rpc('upsert_organizer_event', {
                p_account_id: activeAccount.id,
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
                    media: uploadedThumbnailUrl ? { thumbnail: uploadedThumbnailUrl } : {},
                    currency: data.currency || 'KES',
                    is_private: data.isPrivate,
                    is_online: data.isOnline,
                    status: data.status || undefined
                },

                p_tiers: data.tickets.map(t => ({
                    id: t.id || undefined,
                    name: t.display_name,
                    price: data.isPaid ? parseFloat(t.price || '0') : 0,
                    capacity: parseInt(t.capacity || '0'),
                    sales_start: t.saleStart ? toUtcIso(t.saleStart, '00:00', data.timezone) : null,
                    sales_end: t.saleEnd ? toUtcIso(t.saleEnd, '23:59', data.timezone) : null,
                    description: t.description || null,
                    max_per_order: t.maxPerOrder ? parseInt(t.maxPerOrder) : 5
                }))
            });

            if (rpcError) throw rpcError;

            // 4. Update Event Embedding (Client-side vector sync)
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

            // 5. Update Tags
            // Delete current links
            await supabase.from('event_tags').delete().eq('event_id', eventId);

            if (data.tags.length > 0) {
                const tagsToUpsert = data.tags.map(tag => ({
                    name: tag,
                    slug: tag.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''),
                    is_official: false
                }));

                const { data: resolvedTags, error: tagUpsertError } = await supabase
                    .schema('api').rpc('resolve_tags', { p_tags: tagsToUpsert });

                if (tagUpsertError) throw tagUpsertError;

                if (resolvedTags && Array.isArray(resolvedTags)) {
                    const eventTagsToInsert = (resolvedTags as Array<{ id: string }>).map((tag) => ({
                        event_id: eventId,
                        event_created_at: eventCreatedAt,
                        tag_id: tag.id
                    }));

                    const { error: eventTagError } = await supabase
                        .from('event_tags')
                        .insert(eventTagsToInsert);

                    if (eventTagError) console.error("Warning: Tag linking failed", eventTagError);
                }
            }

            // Success
            showToast('Event updated successfully!', 'success');
            router.push('/dashboard/organize/events');

        } catch (error: unknown) {
            console.error("Error updating event:", error);
            const message = getErrorMessage(error) || 'Failed to update event. Please verify inputs.';

            // Organizer onboarding no longer collects KYC upfront (deferred
            // until it's actually needed) — this is the moment it becomes
            // needed, so route straight to /verify instead of leaving them
            // stuck on a generic error with a paid tier they can't save.
            if (message.includes('Complete account verification')) {
                showToast('Verify your account to create paid ticket tiers.', 'error');
                router.push('/verify');
                return;
            }

            showToast(message, 'error');
        }
    };

    if (isLoading && !activeAccount) {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '300px', width: '100%' }}>
                <Spinner label="Loading event data..." centered />
            </div>
        );
    }

    if (!initialData) {
        return null; // or empty state
    }

    return (
        <EventForm
            initialData={initialData}
            isEditMode={true}
            pageTitle="Edit Event"
            submitBtnText="Save Changes"
            onSubmit={handleEdit}
        />
    );
}
