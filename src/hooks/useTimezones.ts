"use client";

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';

export interface TimezoneOption {
    value: string;
    label: string;
}

/** Formats an IANA timezone with its short offset name (e.g. "Africa/Nairobi (Kenya — EAT)"). */
function formatTimezoneLabel(tz: string, countryNames: string[]): string {
    let offsetLabel = '';
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            timeZoneName: 'shortOffset',
        }).formatToParts(new Date());
        offsetLabel = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    } catch {
        offsetLabel = '';
    }

    const previewCountries = countryNames.slice(0, 2).join(', ');
    const suffix = [previewCountries, offsetLabel].filter(Boolean).join(' · ');
    return suffix ? `${tz} (${suffix})` : tz;
}

/**
 * Fetches distinct active IANA timezones from `api.v1_countries` so the event
 * timezone picker stays driven by the database rather than a hardcoded list.
 */
export function useTimezones() {
    const [timezones, setTimezones] = useState<TimezoneOption[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const supabase = useMemo(() => createClient(), []);

    useEffect(() => {
        const fetchTimezones = async () => {
            setIsLoading(true);
            try {
                const { data, error: queryError } = await supabase
                    .schema('api')
                    .from('v1_countries')
                    .select('timezone, display_name')
                    .eq('is_active', true)
                    .not('timezone', 'is', null)
                    .order('timezone');

                if (queryError) throw queryError;

                const byTimezone = new Map<string, string[]>();
                for (const row of data || []) {
                    const tz = row.timezone as string | null;
                    if (!tz || tz === 'UTC') continue;
                    const list = byTimezone.get(tz) || [];
                    if (row.display_name) list.push(row.display_name as string);
                    byTimezone.set(tz, list);
                }

                const options: TimezoneOption[] = [
                    { value: 'Etc/UTC', label: 'Etc/UTC (Universal Coordinated Time · GMT+0)' },
                    ...Array.from(byTimezone.entries())
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([tz, countries]) => ({
                            value: tz,
                            label: formatTimezoneLabel(tz, countries),
                        })),
                ];

                setTimezones(options);
            } catch (err: any) {
                setError(err.message || 'Failed to fetch timezones');
            } finally {
                setIsLoading(false);
            }
        };

        fetchTimezones();
    }, [supabase]);

    return { timezones, isLoading, error };
}
