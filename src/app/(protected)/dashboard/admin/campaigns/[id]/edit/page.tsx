"use client";

import { use, useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import CreateCampaignForm, { CampaignData } from '@/components/ads/campaigns/CreateCampaignForm';
import styles from '../../page.module.css';
import { createClient } from '@/utils/supabase/client';
import { useToast } from '@/components/ui/Toast';
import { getErrorMessage } from '@/utils/error';
import { generateCampaignEmbedding } from '@/utils/embedding';
import { useRouter } from 'next/navigation';

/**
 * Admin campaign edit page.
 * Allows administrators to review, modify or resubmit campaigns for advertiser accounts.
 */
export default function AdminEditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const searchParams = useSearchParams();
    const createdAt = searchParams.get('createdAt');
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();
    const router = useRouter();

    const [campaign, setCampaign] = useState<CampaignData | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [, setIsSubmitting] = useState(false);
    const [notFound, setNotFound] = useState(false);

    useEffect(() => {
        const fetchCampaign = async () => {
            setIsLoading(true);
            let query = supabase
                .schema('api')
                .from('v1_campaigns')
                .select('*')
                .eq('id', id);

            if (createdAt) {
                query = query.eq('created_at', createdAt);
            }

            const { data: campaignData, error: campaignError } = await query.single();

            if (campaignError || !campaignData) {
                setNotFound(true);
                setIsLoading(false);
                return;
            }

            // Fetch related media, regions, and tags in parallel from api.v1_ views
            const [mediaRes, regionsRes, tagsRes] = await Promise.all([
                supabase
                    .schema('api')
                    .from('v1_campaign_media')
                    .select('call_to_action, media_url, url, is_primary, media_type, destination_url')
                    .eq('campaign_id', id),
                supabase
                    .schema('api')
                    .from('v1_campaign_regions')
                    .select('country_code')
                    .eq('campaign_id', id),
                supabase
                    .schema('api')
                    .from('v1_campaign_tags')
                    .select('tag_id')
                    .eq('campaign_id', id)
            ]);

            const assets = mediaRes.data || [];
            const regions = regionsRes.data || [];
            const tagIds = tagsRes.data?.map(ct => ct.tag_id) || [];
            
            let tagNames: string[] = [];
            if (tagIds.length > 0) {
                const { data: tagsData } = await supabase
                    .from('v1_tags')
                    .select('slug')
                    .in('id', tagIds);
                tagNames = tagsData?.map(t => t.slug) || [];
            }

            setCampaign({
                id: campaignData.id,
                title: campaignData.title,
                description: campaignData.description || '',
                type: campaignData.type,
                total_budget: String(campaignData.total_budget),
                daily_limit: campaignData.daily_limit != null ? String(campaignData.daily_limit) : '',
                max_bid_amount: campaignData.max_bid_amount != null ? String(campaignData.max_bid_amount) : '0.01',
                currency: campaignData.currency || 'USD',
                start_at: campaignData.start_at ? campaignData.start_at.slice(0, 10) : '',
                end_at: campaignData.end_at ? campaignData.end_at.slice(0, 10) : '',
                destination_url: campaignData.destination_url || '',
                created_at: campaignData.created_at,
                target_event_id: campaignData.target_event_id || '',
                target_countries: regions.map(r => r.country_code),
                target_tags: tagNames,
                creatives: assets.map(a => {
                    const assetWithMeta = a as typeof a & { media_url?: string; destination_url?: string };
                    const resolvedMediaUrl = assetWithMeta.media_url || a.url || '';
                    return {
                        headline: a.call_to_action || '',
                        destination_url: assetWithMeta.destination_url || campaignData.destination_url || '',
                        media_url: resolvedMediaUrl,
                        imageUrl: resolvedMediaUrl,
                        preview: resolvedMediaUrl,
                        mediaType: a.media_type
                    };
                }),
                adHeadline: assets.find(a => a.is_primary)?.call_to_action || '',
                adImageUrl: (assets.find(a => a.is_primary) as (typeof assets[number] & { media_url?: string }) | undefined)?.media_url || assets.find(a => a.is_primary)?.url || '',
                account_id: campaignData.account_id
            });
            setIsLoading(false);
        };

        fetchCampaign();
    }, [id, supabase, createdAt]);

    const handleAdminSubmit = async (formData: CampaignData) => {
        setIsSubmitting(true);
        showToast('Saving campaign changes...', 'info');
        try {
            // 1. Upload all creative assets (if any new files)
            const uploadedCreatives = await Promise.all(formData.creatives.map(async (c, idx) => {
                const targetUrl = (c.destination_url || formData.destination_url || '').trim();
                if (!c.file) return {
                    media_type: c.mediaType || 'image',
                    call_to_action: c.headline,
                    destination_url: targetUrl,
                    media_url: c.media_url || c.imageUrl || formData.adImageUrl,
                    url: c.media_url || c.imageUrl || formData.adImageUrl,
                    is_primary: idx === 0
                };
                
                const ext = c.file.name.split('.').pop();
                const filename = `${formData.account_id || 'admin'}_${Date.now()}_creative_${idx}.${ext}`;

                const { data: signData, error: signError } = await supabase.functions.invoke('media-signer', {
                    body: {
                        action: 'upload',
                        folder: 'ad_media',
                        filename,
                        contentType: c.file.type,
                        mediaType: c.mediaType || 'image',
                    }
                });

                if (signError || !signData?.uploadUrl) {
                    throw new Error(signError?.message || 'Failed to get upload URL');
                }

                const putResponse = await fetch(signData.uploadUrl, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': c.file.type,
                    },
                    body: c.file,
                });

                if (!putResponse.ok) {
                    throw new Error('Failed to upload creative to R2');
                }
                
                return {
                    media_type: c.mediaType || 'image',
                    call_to_action: c.headline,
                    destination_url: targetUrl,
                    media_url: signData.fileUrl,
                    url: signData.fileUrl,
                    is_primary: idx === 0
                };
            }));

            // 2. Submit to RPC for atomic persistence
            const { data, error } = await supabase.schema('api').rpc('upsert_campaign', {
                p_account_id: formData.account_id,
                p_campaign_id: formData.id || null,
                p_created_at: formData.created_at || null,
                p_data: {
                    title: formData.title,
                    description: formData.description,
                    type: formData.type,
                    total_budget: parseFloat(formData.total_budget),
                    daily_limit: formData.daily_limit ? parseFloat(formData.daily_limit) : null,
                    max_bid_amount: parseFloat(formData.max_bid_amount),
                    start_at: new Date(formData.start_at).toISOString(),
                    end_at: new Date(formData.end_at).toISOString(),
                    destination_url: formData.destination_url
                },
                p_regions: formData.target_countries,
                p_tags: formData.target_tags,
                p_creatives: uploadedCreatives
            });

            if (error) throw error;

            // Generate and update campaign embedding client-side
            const campaignId = (data as { campaign_id?: string } | null)?.campaign_id;
            if (campaignId) {
                try {
                    const vector = await generateCampaignEmbedding(
                        formData.title,
                        formData.description,
                        formData.target_tags,
                        formData.target_countries
                    );
                    if (vector && vector.length > 0) {
                        const { error: embedError } = await supabase
                            .schema('api')
                            .rpc('save_embedding', {
                                p_entity_type: 'campaign',
                                p_entity_id: campaignId,
                                p_embedding: vector,
                            });
                        if (embedError) {
                            console.error('[Embedding] Failed to save campaign embedding:', embedError);
                        }
                    }
                } catch (embedErr) {
                    console.error('[Embedding] Failed to generate/save campaign embedding:', embedErr);
                }
            }

            showToast('Campaign updated successfully!', 'success');
            router.push('/dashboard/admin/campaigns');
            router.refresh();
        } catch (err: unknown) {
            console.error('Submission error:', err);
            showToast(getErrorMessage(err) || 'Failed to save campaign.', 'error');
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isLoading) {
        return (
            <div className={styles.container} style={{ padding: '60px', textAlign: 'center', opacity: 0.5 }}>
                Loading campaign...
            </div>
        );
    }

    if (notFound || !campaign) {
        return (
            <div className={styles.container}>
                <h1 className={styles.title}>Campaign Not Found</h1>
                <p className={styles.subtitle}>The campaign you are looking for does not exist or was deleted.</p>
            </div>
        );
    }

    return (
        <div className={styles.container}>
            <CreateCampaignForm 
                initialData={campaign} 
                isEditing={true} 
                onSubmit={handleAdminSubmit}
                pageTitle="Edit Campaign (Admin)"
                pageSubtitle="Update details and creative assets for this client campaign."
                backLabel="Back to Campaigns"
            />
        </div>
    );
}
