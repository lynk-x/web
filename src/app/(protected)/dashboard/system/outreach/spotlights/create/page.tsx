"use client";
import { getErrorMessage } from '@/utils/error';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';
import { useToast } from '@/components/ui/Toast';
import { createClient } from '@/utils/supabase/client';
import PageHeader from '@/components/dashboard/PageHeader';
import Badge from '@/components/shared/Badge';
import SystemBannerSpotlight from '@/components/shared/SystemBannerSpotlight';
import FormRow from '@/components/shared/FormRow';
import { useConfirmModal } from '@/hooks/useConfirmModal';

const SPOTLIGHT_IMAGE_EXTENSIONS: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
};
const MAX_SPOTLIGHT_IMAGE_BYTES = 15 * 1024 * 1024;

export default function CreateSpotlightPage() {
    const router = useRouter();
    const { showToast } = useToast();
    const supabase = createClient();
    const { confirm, ConfirmDialog } = useConfirmModal();

    const [isLoading, setIsLoading] = useState(false);
    const [isDirty, setIsDirty] = useState(false);

    // Form State
    const [title, setTitle] = useState('');
    const [subtitle, setSubtitle] = useState('');
    const [target, setTarget] = useState<'all' | 'organizer_dashboard' | 'ads_dashboard' | 'discovery_page'>('all');
    const [displayOrder, setDisplayOrder] = useState(0);
    const [ctaText, setCtaText] = useState('');
    const [redirectTo, setRedirectTo] = useState('');
    const [backgroundUrl, setBackgroundUrl] = useState('');
    const [backgroundUpload, setBackgroundUpload] = useState<{ file: File; previewUrl: string } | null>(null);
    const [isActive, setIsActive] = useState(true);

    useEffect(() => () => {
        if (backgroundUpload) URL.revokeObjectURL(backgroundUpload.previewUrl);
    }, [backgroundUpload]);

    const handleChange = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
        setter(value);
        setIsDirty(true);
    };

    const handleBackgroundImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!file) return;

        if (!SPOTLIGHT_IMAGE_EXTENSIONS[file.type]) {
            showToast('Choose a JPG, PNG, or WebP image.', 'error');
            return;
        }

        if (file.size > MAX_SPOTLIGHT_IMAGE_BYTES) {
            showToast('Spotlight images must be 15 MB or smaller.', 'error');
            return;
        }

        setBackgroundUpload({ file, previewUrl: URL.createObjectURL(file) });
        setBackgroundUrl('');
        setIsDirty(true);
    };

    const handleCreateSpotlight = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();

        if (!title) {
            showToast('Title is required', 'error');
            return;
        }

        setIsLoading(true);
        try {
            let resolvedBackgroundUrl = backgroundUrl || null;

            if (backgroundUpload) {
                const extension = SPOTLIGHT_IMAGE_EXTENSIONS[backgroundUpload.file.type];
                // The events folder is public and allows platform-admin uploads through media-signer.
                const { data: signData, error: signError } = await supabase.functions.invoke<{
                    uploadUrl?: string;
                    fileUrl?: string;
                    fileKey?: string;
                }>('media-signer', {
                    body: {
                        action: 'upload',
                        folder: 'events',
                        filename: `spotlight-background.${extension}`,
                        contentType: backgroundUpload.file.type,
                        mediaType: 'image',
                    },
                });

                if (signError) throw new Error(signError.message || 'Failed to get an R2 upload URL.');
                if (!signData?.uploadUrl || !signData.fileUrl || !signData.fileKey) {
                    throw new Error('The R2 upload service returned incomplete upload details.');
                }

                const uploadResponse = await fetch(signData.uploadUrl, {
                    method: 'PUT',
                    headers: { 'Content-Type': backgroundUpload.file.type },
                    body: backgroundUpload.file,
                });

                if (!uploadResponse.ok) {
                    throw new Error(`Failed to upload the spotlight image to R2 (HTTP ${uploadResponse.status}).`);
                }

                const { data: verificationData, error: verificationError } = await supabase.functions.invoke<{
                    ok?: boolean;
                }>('media-signer', {
                    body: { action: 'verify_upload', fileKey: signData.fileKey },
                });

                if (verificationError) {
                    throw new Error(verificationError.message || 'Failed to verify the R2 upload.');
                }
                if (verificationData?.ok !== true) {
                    throw new Error('Cloudflare R2 did not confirm the spotlight image upload.');
                }

                resolvedBackgroundUrl = signData.fileUrl;
            }

            const { error } = await supabase.schema('api').rpc('upsert_spotlight', {
                p_title: title,
                p_subtitle: subtitle || null,
                p_target: target,
                p_display_order: displayOrder,
                p_cta_text: ctaText || null,
                p_redirect_to: redirectTo || null,
                p_background_url: resolvedBackgroundUrl,
                p_is_active: isActive
            });

            if (error) throw error;

            showToast('Hero Spotlight created successfully', 'success');
            setIsDirty(false);
            router.push('/dashboard/system/outreach?tab=spotlights');
        } catch (error: unknown) {
            showToast(getErrorMessage(error) || 'Failed to create spotlight', 'error');
        } finally {
            setIsLoading(false);
        }
    };

    const previewSlide = {
        id: 'preview',
        title: title || 'Spotlight Title',
        subtitle: subtitle || 'Spotlight subtitle will appear here...',
        backgroundImage: backgroundUpload?.previewUrl || backgroundUrl || 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
        ctaLabel: ctaText,
        ctaHref: redirectTo
    };

    const handleClose = async () => {
        if (isDirty) {
            const confirmed = await confirm('You have unsaved changes. Are you sure you want to leave?', { title: 'Unsaved Changes', confirmLabel: 'Leave', cancelLabel: 'Stay' });
            if (!confirmed) return;
        }
        router.back();
    };

    return (
        <div className={adminStyles.container}>
            {ConfirmDialog}
            <PageHeader
                title="Create Hero Spotlight"
                subtitle="Design a high-impact carousel item for dashboards."
                onClose={handleClose}
                primaryAction={{
                    label: 'Create Spotlight',
                    onClick: () => handleCreateSpotlight(),
                    isLoading: isLoading
                }}
            />

            <div className={adminStyles.subPageGrid}>
                <div className={adminStyles.pageCard}>
                    <h2 className={adminStyles.sectionTitle}>Spotlight Configuration</h2>
                    <form className={adminStyles.form} onSubmit={handleCreateSpotlight}>
                        <div className={adminStyles.formGrid}>
                            <FormRow label="Target Placement" styles={adminStyles}>
                                <select
                                    className={adminStyles.select}
                                    value={target}
                                    onChange={(e) => handleChange(setTarget, e.target.value as 'all' | 'organizer_dashboard' | 'ads_dashboard' | 'discovery_page')}
                                >
                                    <option value="all">Everywhere</option>
                                    <option value="organizer_dashboard">Organizer Dashboard</option>
                                    <option value="ads_dashboard">Advertiser Dashboard</option>
                                    <option value="discovery_page">Discovery Page (Home)</option>
                                </select>
                            </FormRow>
                            <FormRow label="Display Order" styles={adminStyles}>
                                <input
                                    type="number"
                                    className={adminStyles.input}
                                    value={displayOrder}
                                    onChange={(e) => handleChange(setDisplayOrder, parseInt(e.target.value))}
                                />
                            </FormRow>
                        </div>

                        <FormRow label="Headline Title" styles={adminStyles}>
                            <input
                                type="text"
                                placeholder="e.g. Early Bird Tickets Now Live!"
                                className={adminStyles.input}
                                value={title}
                                onChange={(e) => handleChange(setTitle, e.target.value)}
                                required
                            />
                        </FormRow>

                        <FormRow label="Subtitle Content" styles={adminStyles}>
                            <textarea
                                className={adminStyles.textarea}
                                placeholder="A brief description for the spotlight..."
                                value={subtitle}
                                onChange={(e) => handleChange(setSubtitle, e.target.value)}
                            />
                        </FormRow>

                        <div className={adminStyles.formGrid}>
                            <FormRow label="CTA Button Text" styles={adminStyles}>
                                <input
                                    type="text"
                                    placeholder="e.g. Register Now"
                                    className={adminStyles.input}
                                    value={ctaText}
                                    onChange={(e) => handleChange(setCtaText, e.target.value)}
                                />
                            </FormRow>
                            <FormRow label="Redirect URL" styles={adminStyles}>
                                <input
                                    type="text"
                                    placeholder="/organize/events/create"
                                    className={adminStyles.input}
                                    value={redirectTo}
                                    onChange={(e) => handleChange(setRedirectTo, e.target.value)}
                                />
                            </FormRow>
                        </div>

                        <FormRow label="Upload Spotlight Image to Cloudflare R2" styles={adminStyles}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className={adminStyles.input}
                                    onChange={handleBackgroundImageChange}
                                />
                                <span style={{ fontSize: '13px', opacity: 0.7 }}>
                                    JPG, PNG, or WebP, up to 15 MB. The image uploads to R2 when you create the spotlight.
                                </span>
                                {backgroundUpload && (
                                    <>
                                        <div
                                            role="img"
                                            aria-label={`Preview of ${backgroundUpload.file.name}`}
                                            style={{
                                                height: '140px',
                                                borderRadius: '8px',
                                                backgroundImage: `url("${backgroundUpload.previewUrl}")`,
                                                backgroundPosition: 'center',
                                                backgroundSize: 'cover',
                                            }}
                                        />
                                        <span style={{ fontSize: '13px' }}>
                                            {isLoading ? 'Uploading image and saving spotlight…' : backgroundUpload.file.name}
                                        </span>
                                        <button
                                            type="button"
                                            className={adminStyles.btnSecondary}
                                            onClick={() => {
                                                setBackgroundUpload(null);
                                                handleChange<string>(setBackgroundUrl, '');
                                            }}
                                        >
                                            Remove selected image
                                        </button>
                                    </>
                                )}
                            </div>
                        </FormRow>

                        <FormRow label="Background Image URL / CSS Gradient" styles={adminStyles}>
                            <input
                                type="text"
                                placeholder="https://... or linear-gradient(...)"
                                className={adminStyles.input}
                                value={backgroundUrl}
                                onChange={(e) => {
                                    if (backgroundUpload) setBackgroundUpload(null);
                                    handleChange(setBackgroundUrl, e.target.value);
                                }}
                            />
                        </FormRow>

                        <div className={adminStyles.inputGroup}>
                            <label className={adminStyles.label} style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={isActive}
                                    onChange={(e) => handleChange(setIsActive, e.target.checked)}
                                />
                                Visible to users
                            </label>
                        </div>
                    </form>
                </div>

                <div className={adminStyles.formSection} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
                    <div>
                        <h2 className={adminStyles.sectionTitle}>Live Preview</h2>
                        <SystemBannerSpotlight slides={[previewSlide]} interval={999999} />

                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '16px' }}>
                            <Badge label={target.replace('_', ' ').toUpperCase()} variant="info" />
                            {isActive && <Badge label="ACTIVE" variant="success" showDot />}
                            {!isActive && <Badge label="HIDDEN" variant="neutral" />}
                        </div>
                    </div>


                    <div className={adminStyles.pageCard}>
                        <h2 className={adminStyles.sectionTitle}>Targeting Rules</h2>
                        <ul style={{ paddingLeft: '20px', fontSize: '14px', opacity: 0.8, display: 'flex', flexDirection: 'column', gap: '12px', color: 'var(--color-utility-primaryText)' }}>
                            <li>&quot;Everywhere&quot; shows on all hero-enabled dashboards.</li>
                            <li>Multiple spotlights on one target will alternate.</li>
                            <li>Use &quot;Display Order&quot; to control the first-shown slide.</li>
                            <li>External links should include full protocol (https://).</li>
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
}
