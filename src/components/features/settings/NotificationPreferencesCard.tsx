"use client";

import React from 'react';
import adminStyles from '@/components/dashboard/DashboardShared.module.css';

export interface NotificationChannelPrefs {
    email: boolean;
    push: boolean;
}

export type NotificationPreferences = Record<string, NotificationChannelPrefs>;

interface NotificationTopic {
    key: string;
    title: string;
    description: string;
}

const ORGANIZER_TOPICS: NotificationTopic[] = [
    {
        key: 'ticket_sales',
        title: 'Ticket Sales & Milestones',
        description: 'Receive alerts when ticket tiers sell out or reach capacity thresholds.',
    },
    {
        key: 'payouts',
        title: 'Payout Disbursements',
        description: 'Get notified when withdrawal requests are approved, processed, or flagged.',
    },
    {
        key: 'refunds',
        title: 'Refund Requests',
        description: 'Be alerted when attendees submit refund requests awaiting your review.',
    },
    {
        key: 'moderation',
        title: 'Event & Forum Moderation',
        description: 'Stay updated on event approval decisions and community moderation notices.',
    },
];

const ADVERTISER_TOPICS: NotificationTopic[] = [
    {
        key: 'campaign_approvals',
        title: 'Campaign Approvals & Reviews',
        description: 'Receive updates when campaigns are approved, need revisions, or go live.',
    },
    {
        key: 'budget_pacing',
        title: 'Budget & Wallet Pacing',
        description: 'Get alerted when your ad wallet balance runs low or a campaign hits its cap.',
    },
    {
        key: 'billing_receipts',
        title: 'Billing & Top-Up Receipts',
        description: 'Receive confirmation when wallet deposits and ad invoices are processed.',
    },
    {
        key: 'performance_summaries',
        title: 'Performance Summaries',
        description: 'Periodic digests of campaign impressions, clicks, and spend efficiency.',
    },
];

export function getDefaultNotificationPreferences(mode: 'organizer' | 'advertiser'): NotificationPreferences {
    const topics = mode === 'organizer' ? ORGANIZER_TOPICS : ADVERTISER_TOPICS;
    const defaults: NotificationPreferences = {};
    for (const topic of topics) {
        defaults[topic.key] = { email: true, push: true };
    }
    return defaults;
}

export function mergeNotificationPreferences(
    mode: 'organizer' | 'advertiser',
    raw?: unknown
): NotificationPreferences {
    const defaults = getDefaultNotificationPreferences(mode);
    if (!raw || typeof raw !== 'object') return defaults;
    const record = raw as Record<string, Partial<NotificationChannelPrefs> | undefined>;
    const merged: NotificationPreferences = { ...defaults };
    for (const key of Object.keys(defaults)) {
        const entry = record[key];
        if (entry && typeof entry === 'object') {
            merged[key] = {
                email: typeof entry.email === 'boolean' ? entry.email : defaults[key].email,
                push: typeof entry.push === 'boolean' ? entry.push : defaults[key].push,
            };
        }
    }
    return merged;
}

interface NotificationPreferencesCardProps {
    mode: 'organizer' | 'advertiser';
    preferences: NotificationPreferences;
    onChange: (next: NotificationPreferences) => void;
    disabled?: boolean;
}

/**
 * Email and Push notification preference toggles for Organizer and Advertiser settings.
 */
export default function NotificationPreferencesCard({
    mode,
    preferences,
    onChange,
    disabled = false,
}: NotificationPreferencesCardProps) {
    const topics = mode === 'organizer' ? ORGANIZER_TOPICS : ADVERTISER_TOPICS;

    const handleToggle = (key: string, channel: 'email' | 'push') => {
        if (disabled) return;
        const current = preferences[key] ?? { email: true, push: true };
        onChange({
            ...preferences,
            [key]: {
                ...current,
                [channel]: !current[channel],
            },
        });
    };

    return (
        <div className={adminStyles.pageCard}>
            <h2 className={adminStyles.sectionTitle}>Notification Preferences</h2>
            <p className={adminStyles.label} style={{ marginTop: 0, marginBottom: '20px', fontWeight: 400, opacity: 0.75 }}>
                Choose how your team receives operational updates via Email and Push notifications.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {topics.map((topic, index) => {
                    const pref = preferences[topic.key] ?? { email: true, push: true };
                    return (
                        <div
                            key={topic.key}
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '16px 24px',
                                flexWrap: 'wrap',
                                paddingTop: index > 0 ? '16px' : 0,
                                borderTop: index > 0 ? '1px solid var(--color-interface-outline)' : 'none',
                            }}
                        >
                            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: '14px', marginBottom: '4px' }}>
                                    {topic.title}
                                </div>
                                <div style={{ fontSize: '13px', opacity: 0.65 }}>
                                    {topic.description}
                                </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexShrink: 0 }}>
                                {(['email', 'push'] as const).map((channel) => {
                                    const active = pref[channel];
                                    return (
                                        <button
                                            key={channel}
                                            type="button"
                                            role="switch"
                                            aria-checked={active}
                                            aria-label={`${topic.title} ${channel} notifications`}
                                            disabled={disabled}
                                            onClick={() => handleToggle(topic.key, channel)}
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '8px',
                                                padding: '6px 12px',
                                                borderRadius: '999px',
                                                border: `1px solid ${active ? 'var(--color-brand-primary)' : 'var(--color-interface-outline)'}`,
                                                background: active ? 'rgba(32, 249, 40, 0.1)' : 'rgba(255, 255, 255, 0.04)',
                                                color: active ? 'var(--color-brand-primary)' : 'var(--color-utility-primaryText)',
                                                fontSize: '12px',
                                                fontWeight: 600,
                                                cursor: disabled ? 'not-allowed' : 'pointer',
                                                opacity: disabled ? 0.5 : 1,
                                            }}
                                        >
                                            <span
                                                style={{
                                                    width: '8px',
                                                    height: '8px',
                                                    borderRadius: '50%',
                                                    background: active ? 'var(--color-brand-primary)' : 'rgba(255, 255, 255, 0.3)',
                                                }}
                                            />
                                            {channel === 'email' ? 'Email' : 'Push'}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
