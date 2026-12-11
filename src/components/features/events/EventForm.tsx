"use client";

/**
 * EventForm — multi-tab event creation / editing form.
 *
 * This file is intentionally thin: all state & business logic lives in the
 * `useEventForm` hook, and the ticket tier section is handled by
 * `TicketTierManager`. Each tab section is a simple JSX block.
 */

import React, { useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { sanitizeRichText } from '@/utils/sanitization';
import styles from './EventForm.module.css';
import CloseButton from '@/components/shared/CloseButton';
import TicketTierManager from './TicketTierManager';
import { useEventForm, type EventFormTab } from '@/hooks/useEventForm';
import { useTimezones } from '@/hooks/useTimezones';
import type { OrganizerEventFormData as EventData } from '@/types/organize';
import { useToast } from '@/components/ui/Toast';
import { useConfirmModal } from '@/hooks/useConfirmModal';
import ProductTour from '@/components/dashboard/ProductTour';
import { useOrganization } from '@/context/OrganizationContext';
import { useOrganizerOnboarding } from '@/hooks/useOrganizerOnboarding';
import OnboardingBanner from './OnboardingBanner';
import { DatePicker } from '@/components/ui/DatePicker';
import { TimePicker } from '@/components/ui/TimePicker';
import { LocationInput } from '@/components/ui/LocationInput';
import ImageCropperModal from '@/components/shared/ImageCropperModal';
import { preloadEmbeddingModel } from '@/utils/embedding';

// Tiptap + ProseMirror add meaningful weight; defer until the form actually renders.
const RichTextEditor = dynamic(() => import('@/components/ui/RichTextEditor'), {
    ssr: false,
    loading: () => <div style={{ minHeight: 200 }} />,
});

// ─── Public Types ─────────────────────────────────────────────────────────────

export type { OrganizerEventFormData as EventData, OrganizerEventTicket as Ticket } from '@/types/organize';

interface EventFormProps {
    initialData?: Partial<EventData>;
    pageTitle?: string;
    submitBtnText: string;
    onSubmit: (data: EventData, file?: File | null) => Promise<void>;
    isEditMode?: boolean;
    /** Overrides the active organization account when an admin creates an event for another account. */
    targetAccountId?: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function EventForm({ initialData, pageTitle, submitBtnText, onSubmit, isEditMode = false, targetAccountId }: EventFormProps) {
    const router = useRouter();
    const { showToast } = useToast();
    const { activeAccount } = useOrganization();
    const { confirm: confirmModal, ConfirmDialog } = useConfirmModal();
    const resolvedAccountId = targetAccountId !== undefined ? (targetAccountId || undefined) : activeAccount?.id;
    const { status: onboardingStatus } = useOrganizerOnboarding(resolvedAccountId);
    const { groups: timezoneGroups, timezones, isLoading: isLoadingTimezones } = useTimezones();

    useEffect(() => {
        preloadEmbeddingModel();
    }, []);
    const {
        formData, errors, loading, activeTab, setActiveTab,
        isDraftLoaded, isDirty,
        hasDraft, applyDraft,
        thumbnailPreview,
        isLoadingMedia,
        tagInput, setTagInput,
        categories, popularTags, hasCategorySpecificTags,
        isLoadingReference, referenceError,
        handleInputChange, handleToggle,
        handleImageSelect, handleRemoveImage,
        handleAddTag, handleRemoveTag, handleTagKeyDown,
        handleTicketChange, addTicket, removeTicket,
        handleSubmit, discardDraft,
        setFormData,
        isCropperOpen, pendingImage, handleCropComplete, handleCloseCropper,
    } = useEventForm({ initialData, isEditMode, onSubmit });

    const [focusedField, setFocusedField] = React.useState<string | null>(null);
    const formRef = useRef<HTMLDivElement>(null);

    // ── Autofocus Logic ───────────────────────────────────────────────────────
    /**
     * When the user switches tabs, automatically focus the first available
     * text field, select, or textarea to improve data entry speed.
     */
    useEffect(() => {
        if (!formRef.current) return;

        // Small delay to ensure the tab content is fully rendered by React
        const timer = setTimeout(() => {
            if (!formRef.current) return;

            // Find the first relevant input element
            // We ignore file inputs as they don't benefit from autofocus as much as text fields
            const firstFocusable = formRef.current.querySelector(
                'input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]), select, textarea'
            ) as HTMLElement | null;

            if (firstFocusable) {
                firstFocusable.focus();
                
                // If it's a text input, place cursor at the end
                if (firstFocusable instanceof HTMLInputElement && (firstFocusable.type === 'text' || firstFocusable.type === 'search')) {
                    const val = firstFocusable.value;
                    firstFocusable.value = '';
                    firstFocusable.value = val;
                }
            }
        }, 100);

        return () => clearTimeout(timer);
    }, [activeTab]);

    // ── Tab Helper ────────────────────────────────────────────────────────────
    const TABS: EventFormTab[] = ['cover', 'basics', 'category', 'time', 'place', 'tickets', 'settings'];

    const handleTabSwitch = (target: EventFormTab) => {
        setActiveTab(target);
    };

    const handlePrevTab = () => {
        const currentIndex = TABS.indexOf(activeTab);
        if (currentIndex > 0) {
            handleTabSwitch(TABS[currentIndex - 1]);
        }
    };

    const handleNextTab = () => {
        const currentIndex = TABS.indexOf(activeTab);
        if (currentIndex < TABS.length - 1) {
            handleTabSwitch(TABS[currentIndex + 1]);
        }
    };

    const renderTab = (id: EventFormTab, label: string) => {
        const hasError = (
            (id === 'cover' && errors.thumbnailUrl) ||
            (id === 'basics' && (errors.title || errors.description)) ||
            (id === 'category' && (errors.category || errors.tags)) ||
            (id === 'time' && (errors.startDate || errors.endDate || errors.startTime || errors.endTime)) ||
            (id === 'place' && errors.location) ||
            (id === 'tickets' && Object.keys(errors).some((k) => k.startsWith('tickets')))
        );

        return (
            <div
                key={id}
                className={`${styles.tabItem} ${activeTab === id ? styles.activeTab : ''}`}
                onClick={() => handleTabSwitch(id)}
                style={hasError ? { color: 'var(--color-interface-error)', borderColor: 'var(--color-interface-error)' } : {}}
            >
                {label}
            </div>
        );
    };

    // ── Render ────────────────────────────────────────────────────────────────
    const handleClose = async () => {
        if (isDirty) {
            const confirmed = await confirmModal('You have unsaved changes. Are you sure you want to leave?', { title: 'Unsaved Changes', confirmLabel: 'Leave', cancelLabel: 'Stay' });
            if (!confirmed) return;
        }
        router.back();
    };

    return (
        <div className={styles.container}>
            {ConfirmDialog}
            <header className={styles.header}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {pageTitle && <h1 className={styles.title}>{pageTitle}</h1>}
                        {isDraftLoaded && !isEditMode && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '10px', background: 'rgba(52, 211, 153, 0.2)', color: 'var(--color-brand-primary)', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>Draft Restored</span>
                                <button onClick={discardDraft} style={{ background: 'none', border: 'none', color: '#EF4444', fontSize: '10px', cursor: 'pointer', textDecoration: 'underline' }}>Discard</button>
                            </div>
                        )}
                    </div>
                    <p className={styles.subtitle}>
                        {isEditMode ? 'Make changes to your event' : 'Create a new event from scratch'}
                    </p>
                </div>

                {/* Draft Restoration Banner */}
                {hasDraft && !isDraftLoaded && (
                    <div className={styles.draftBanner}>
                        <div className={styles.draftInfo}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                            <span>You have an unsaved draft. Would you like to restore it?</span>
                        </div>
                        <div className={styles.draftActions}>
                            <button onClick={applyDraft} className={styles.restoreBtn}>Restore Previous Work</button>
                            <button onClick={async () => { if (await confirmModal('Discard draft? This cannot be undone.', { title: 'Discard Draft', confirmLabel: 'Discard' })) discardDraft(); }} className={styles.discardBtn}>Ignore</button>
                        </div>
                    </div>
                )}

                <div className={styles.headerEnd} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div className={`${styles.actions} tour-form-actions`}>
                        {!isEditMode && (
                            <button
                                className={styles.secondaryBtn}
                                onClick={() => handleSubmit('draft')}
                                disabled={loading}
                            >
                                Save Draft
                            </button>
                        )}
                        <button className={styles.saveBtn} onClick={() => handleSubmit('published')} disabled={loading}>
                            {loading ? 'Saving...' : submitBtnText}
                        </button>
                    </div>
                    <CloseButton onClick={handleClose} aria-label="Back to Events" className={styles.headerClose} />
                </div>
            </header>

            {/* Tab Navigation */}
            <div className={styles.tabsContainer}>
                <div className={`${styles.tabs} tour-form-tabs`}>
                    {renderTab('cover', 'Cover Image')}
                    {renderTab('basics', 'Basics')}
                    {renderTab('category', 'Category')}
                    {renderTab('time', 'Time')}
                    {renderTab('place', 'Place')}
                    {renderTab('tickets', 'Tickets')}
                    {renderTab('settings', 'Settings')}
                </div>
                <div className={styles.tabNavArrows}>
                    <button 
                        type="button" 
                        className={styles.tabArrowBtn} 
                        onClick={handlePrevTab} 
                        disabled={activeTab === TABS[0]}
                        title="Previous Section"
                        aria-label="Previous Section"
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <button 
                        type="button" 
                        className={styles.tabArrowBtn} 
                        onClick={handleNextTab} 
                        disabled={activeTab === TABS[TABS.length - 1]}
                        title="Next Section"
                        aria-label="Next Section"
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                </div>
            </div>

            {onboardingStatus && <OnboardingBanner status={onboardingStatus} />}

            <div className={styles.formColumn} ref={formRef}>

                {/* ── 1. Cover Image ── */}
                {activeTab === 'cover' && (
                    <section className={styles.section}>
                        <h2 className={styles.sectionTitle}>Cover Image <span className={styles.requiredIndicator}>*Required</span></h2>
                        <div style={{ position: 'relative' }}>
                            {isLoadingMedia && (
                                <div style={{ 
                                    position: 'absolute', 
                                    inset: 0, 
                                    background: 'rgba(0,0,0,0.6)', 
                                    zIndex: 10, 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    justifyContent: 'center',
                                    borderRadius: '12px',
                                    backdropFilter: 'blur(4px)'
                                }}>
                                    <div className="loading-spinner"></div>
                                </div>
                            )}
                            {thumbnailPreview ? (
                                <div className={styles.imagePreviewContainer}>
                                    <img src={thumbnailPreview} alt="Cover Preview" />
                                    <div className={styles.previewActions}>
                                        <label htmlFor="cover-upload-change" className={styles.secondaryBtn} style={{ cursor: 'pointer', background: 'rgba(0,0,0,0.6)', color: 'white', backdropFilter: 'blur(4px)' }}>Change</label>
                                        <button type="button" onClick={handleRemoveImage} className={styles.secondaryBtn} style={{ background: 'rgba(0,0,0,0.6)', color: '#ff4d4d', backdropFilter: 'blur(4px)', borderColor: '#ff4d4d' }}>Remove</button>
                                    </div>
                                    <input id="cover-upload-change" type="file" accept="image/*" onChange={handleImageSelect} style={{ display: 'none' }} />
                                </div>
                            ) : (
                                <div className={styles.uploadArea}>
                                    <label htmlFor="cover-upload" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', cursor: 'pointer', width: '100%', height: '100%' }}>
                                        <svg className={styles.uploadIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                        <span className={styles.uploadText}>Drag &amp; drop cover image or click to browse</span>
                                        <span style={{ fontSize: '12px', opacity: 0.5, marginTop: '8px' }}>Recommended: 1920x1080px (16:9)</span>
                                    </label>
                                    <input id="cover-upload" type="file" accept="image/*" onChange={handleImageSelect} style={{ display: 'none' }} />
                                </div>
                            )}
                        </div>
                        {errors.thumbnailUrl && <p className={styles.errorMessage} style={{ textAlign: 'center', marginTop: '12px' }}>{errors.thumbnailUrl}</p>}
                    </section>
                )}

                {/* ── 2. Basics ── */}
                {activeTab === 'basics' && (
                    <section className={styles.section}>
                        <h2 className={styles.sectionTitle}>Event Basics</h2>
                        <div className={styles.formGrid}>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>Event Title <span className={styles.requiredIndicator}>*Required</span></label>
                                <input
                                    type="text"
                                    name="title"
                                    className={`${styles.input} ${errors.title ? 'input-error' : (formData.title ? 'input-success' : '')}`}
                                    placeholder="Give it a short, distinct name"
                                    value={formData.title}
                                    onChange={handleInputChange}
                                />
                                {errors.title ? (
                                    <p className="validation-hint error">{errors.title}</p>
                                ) : formData.title ? (
                                    <p className="validation-hint success">Looks Good!</p>
                                ) : null}
                            </div>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>Description <span className={styles.requiredIndicator}>*Required</span></label>
                                <RichTextEditor
                                    value={formData.description}
                                    onChange={(content) => setFormData((prev) => ({ ...prev, description: sanitizeRichText(content) }))}
                                    placeholder="Tell people what your event is about..."
                                    error={!!errors.description}
                                />
                                <p className={styles.errorMessage}>{errors.description}</p>
                            </div>
                        </div>
                    </section>
                )}

                {/* ── 3. Category & Tags ── */}
                {activeTab === 'category' && (
                    <section className={styles.section}>
                        <h2 className={styles.sectionTitle}>Category &amp; Tags</h2>
                        <div className={styles.formGrid}>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>Category <span className={styles.requiredIndicator}>*Required</span></label>
                                <select
                                    name="category"
                                    className={`${styles.selectInput} ${errors.category ? styles.inputError : ''}`}
                                    value={formData.category}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                                >
                                    <option value="">Select a category</option>
                                    {isLoadingReference ? (
                                        <option value="">Loading categories...</option>
                                    ) : referenceError ? (
                                        <option value="">Error loading categories</option>
                                    ) : categories.length > 0 ? (
                                        categories.map((c) => <option key={c.id} value={c.id}>{c.display_name}</option>)
                                    ) : (
                                        <option value="">No categories found</option>
                                    )}
                                </select>
                                <p className={styles.errorMessage}>{errors.category}</p>
                            </div>

                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>Tags <span className={styles.requiredIndicator}>*Required (minimum of 1)</span></label>
                                <div className={styles.tagContainer}>
                                    <div className={styles.tagInputWrapper}>
                                        <div style={{ flex: 1, position: 'relative' }}>
                                            <input
                                                type="text"
                                                className={styles.input}
                                                placeholder="Type to search tags..."
                                                value={tagInput}
                                                onChange={(e) => setTagInput(e.target.value)}
                                                onKeyDown={handleTagKeyDown}
                                                style={{ width: '100%', paddingRight: '40px' }}
                                            />
                                            <div className={styles.inputIconRight}>
                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                                    <circle cx="11" cy="11" r="8"></circle>
                                                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                                                </svg>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Selected Tags */}
                                    {formData.tags.length > 0 && (
                                        <div className={styles.tagList} style={{ marginBottom: '20px' }}>
                                            {formData.tags.map((tag: string) => (
                                                <span key={tag} className={styles.tagPill}>
                                                    {tag}
                                                    <button type="button" className={styles.removeTagBtn} onClick={() => handleRemoveTag(tag)}>×</button>
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {/* Suggested Tags (Choice Chips) */}
                                    {isLoadingReference ? (
                                        <p style={{ fontSize: '12px', opacity: 0.5 }}>Loading suggestions...</p>
                                    ) : referenceError ? (
                                        <p style={{ fontSize: '12px', color: 'var(--color-interface-error)' }}>Failed to load tags</p>
                                    ) : popularTags.length > 0 ? (
                                        <>
                                            {(tagInput || hasCategorySpecificTags) && (
                                                <p style={{ fontSize: '12px', opacity: 0.6, marginBottom: '8px', color: 'var(--color-utility-primaryText)' }}>
                                                    {tagInput ? 'Suggested matches:' : 'Recommended for your category:'}
                                                </p>
                                            )}
                                            <div className={styles.choiceGrid}>
                                                {popularTags
                                                    .filter((tag: string) => !formData.tags.includes(tag))
                                                    .filter((tag: string) => !tagInput || tag.toLowerCase().includes(tagInput.toLowerCase()))
                                                    .map((tag: string) => (
                                                        <div 
                                                            key={tag} 
                                                            className={styles.choiceChip}
                                                            onClick={() => handleAddTag(tag)}
                                                        >
                                                            + {tag}
                                                        </div>
                                                ))}
                                            </div>
                                        </>
                                    ) : (
                                        <p style={{ fontSize: '12px', opacity: 0.5 }}>No tags available</p>
                                    )}
                                </div>
                                <p className={styles.errorMessage}>{errors.tags}</p>
                            </div>
                        </div>
                    </section>
                )}

                {/* ── 4. Time ── */}
                {activeTab === 'time' && (
                    <section className={styles.section}>
                        <h2 className={styles.sectionTitle}>Date &amp; Time</h2>
                        <div className={styles.formGrid}>
                            {(['startDate', 'startTime', 'endDate', 'endTime'] as const).map((field) => {
                                const isDateField = field.includes('Date');
                                return (
                                    <div key={field} className={styles.inputGroup}>
                                        <label className={styles.label}>
                                            {field === 'startDate' ? 'Start Date' : field === 'startTime' ? 'Start Time' : field === 'endDate' ? 'End Date' : 'End Time'}
                                            {' '}<span className={styles.requiredIndicator}>*Required</span>
                                        </label>
                                        {isDateField ? (
                                            <DatePicker
                                                value={formData[field]}
                                                onChange={(val) => handleInputChange({ target: { name: field, value: val } } as any)}
                                                placeholder="dd/mm/yyyy"
                                                className={errors[field] ? styles.inputError : ''}
                                                minDate={!isEditMode ? new Date() : undefined}
                                            />
                                        ) : (
                                            <TimePicker
                                                value={formData[field]}
                                                onChange={(val) => handleInputChange({ target: { name: field, value: val } } as any)}
                                                placeholder="hh:mm"
                                                className={errors[field] ? styles.inputError : ''}
                                                defaultOpenValue={field === 'startTime' ? '08:00' : '16:00'}
                                            />
                                        )}
                                        <p className={styles.errorMessage}>{errors[field]}</p>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Timezone Selection */}
                        <div className={styles.formGrid} style={{ marginTop: '24px' }}>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>
                                    Event Timezone <span className={styles.requiredIndicator}>*Required</span>
                                </label>
                                <select 
                                    name="timezone"
                                    className={styles.selectInput}
                                    value={formData.timezone}
                                    disabled={isLoadingTimezones}
                                    onChange={(e) => setFormData(prev => ({ ...prev, timezone: e.target.value }))}
                                >
                                    {isLoadingTimezones ? (
                                        <option value={formData.timezone || 'Etc/UTC'}>Loading timezones...</option>
                                    ) : (
                                        <>
                                            {formData.timezone && !timezones.some(tz => tz.value === formData.timezone) && (
                                                <option value={formData.timezone}>{formData.timezone}</option>
                                            )}
                                            {timezoneGroups.map(group => (
                                                <optgroup key={group.region} label={group.label}>
                                                    {group.options.map(tz => (
                                                        <option key={`${group.region}-${tz.value}`} value={tz.value}>{tz.label}</option>
                                                    ))}
                                                </optgroup>
                                            ))}
                                        </>
                                    )}
                                </select>
                                <p style={{ fontSize: '11px', opacity: 0.5, marginTop: '8px' }}>
                                    All attendees will see times relative to this timezone.
                                </p>
                            </div>
                        </div>
                    </section>
                )}

                {/* ── 5. Place ── */}
                {activeTab === 'place' && (
                    <section className={styles.section}>
                        <h2 className={styles.sectionTitle}>Location</h2>
                        <div className={styles.formGrid}>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>Is this an Online Event?</label>
                                <div className={styles.toggleRow}>
                                    <label className={styles.checkboxLabel}>
                                        <input type="checkbox" className={styles.checkbox} checked={formData.isOnline} onChange={() => handleToggle('isOnline')} />
                                        Yes, it&#39;s an online event
                                    </label>
                                </div>
                            </div>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <label className={styles.label}>
                                    {formData.isOnline
                                        ? <span>Meeting Link <span className={styles.requiredIndicator}>*Required</span></span>
                                        : <span>Venue Location <span className={styles.requiredIndicator}>*Required</span></span>
                                    }
                                </label>
                                {formData.isOnline ? (
                                    <input
                                        type="text"
                                        name="location"
                                        className={`${styles.input} ${errors.location ? styles.inputError : ''}`}
                                        placeholder="e.g. Zoom or Google Meet Link"
                                        value={formData.location}
                                        onChange={handleInputChange}
                                    />
                                ) : (
                                    <>
                                        <LocationInput
                                            value={formData.location}
                                            onChange={(val, coords) => handleInputChange({ target: { name: 'location', value: val } } as any, coords)}
                                            placeholder="e.g. 123 Event St, Nairobi"
                                            className={errors.location ? styles.inputError : ''}
                                        />
                                    </>
                                )}
                                <p className={styles.errorMessage}>{errors.location}</p>
                            </div>
                        </div>
                    </section>
                )}

                {/* ── 6. Tickets — delegated to TicketTierManager ── */}
                {activeTab === 'tickets' && (
                    <TicketTierManager
                        tickets={formData.tickets}
                        currency={formData.currency}
                        isPaid={formData.isPaid ?? true}
                        onPaidChange={(val) => setFormData((prev) => ({ ...prev, isPaid: val }))}
                        onCurrencyChange={(val) => setFormData((prev) => ({ ...prev, currency: val }))}
                        errors={errors}
                        onAdd={addTicket}
                        onRemove={removeTicket}
                        onChange={handleTicketChange}
                        onboardingStatus={onboardingStatus}
                    />
                )}

                {/* ── 7. Settings ── */}
                {activeTab === 'settings' && (
                    <section className={styles.section}>
                        <h2 className={styles.sectionTitle}>Event Settings</h2>
                        <div className={styles.formGrid}>
                            <div className={`${styles.inputGroup} ${styles.fullWidth}`}>
                                <div className={styles.toggleRow} style={{ marginBottom: '16px' }}>
                                    <label className={styles.checkboxLabel}>
                                        <input type="checkbox" className={styles.checkbox} checked={formData.isPrivate} onChange={() => handleToggle('isPrivate')} />
                                        <strong>Private Event</strong> (Invite only)
                                    </label>
                                </div>
                                <p style={{ fontSize: '13px', opacity: 0.6, marginLeft: '32px' }}>
                                    Private events are not listed in the public directory.
                                </p>
                            </div>
                        </div>
                    </section>
                )}
            </div>
            <ProductTour
                storageKey={activeAccount ? `hasSeenEventFormJoyride_${activeAccount.id}` : 'hasSeenEventFormJoyride_guest'}
                steps={[
                    {
                        target: 'body',
                        placement: 'center',
                        title: isEditMode ? 'Edit your Event' : 'Create an Event',
                        content: 'Fill in your event details across the different tabs. We\'ve made it easy to organize your information step by step.',
                        skipBeacon: true,
                    },
                    {
                        target: '.tour-form-tabs',
                        title: 'Form Navigation',
                        content: 'Switch between sections like Cover Image, Basics and Tickets. We validate each tab to ensure you don\'t miss any required fields.',
                    },
                    {
                        target: '.tour-form-actions',
                        title: 'Save your progress',
                        content: 'You can save your event as a draft at any time and return to it later. Once you\'re ready, click Publish to go live.',
                    }
                ]}
            />
            {ConfirmDialog}

            <ImageCropperModal
                isOpen={isCropperOpen}
                image={pendingImage}
                onClose={handleCloseCropper}
                onCropComplete={handleCropComplete}
                aspectRatio={16 / 9}
                title="Crop Event Cover"
            />
        </div>
    );
}
