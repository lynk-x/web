"use client";

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';

export interface TimezoneOption {
    value: string;
    label: string;
    region: string;
    offsetMinutes: number;
}

export interface TimezoneGroup {
    region: string;
    label: string;
    options: TimezoneOption[];
}

const REGION_LABELS: Record<string, string> = {
    global: 'Global (UTC)',
    north_america: 'North America',
    south_america: 'South America',
    europe: 'Europe',
    africa: 'Africa',
    middle_east: 'Middle East',
    south_asia: 'South Asia',
    southeast_asia: 'Southeast Asia',
    east_asia: 'East Asia',
    oceania: 'Oceania',
};

/** Computes the current UTC offset in minutes and a display string (e.g. "GMT+3") for an IANA timezone. */
function getTimezoneOffsetInfo(tz: string): { offsetLabel: string; offsetMinutes: number } {
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            timeZoneName: 'shortOffset',
        }).formatToParts(new Date());
        const offsetLabel = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT';
        const match = offsetLabel.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
        if (!match) return { offsetLabel, offsetMinutes: 0 };
        const sign = match[1] === '-' ? -1 : 1;
        const hours = parseInt(match[2], 10);
        const mins = parseInt(match[3] || '0', 10);
        return { offsetLabel, offsetMinutes: sign * (hours * 60 + mins) };
    } catch {
        return { offsetLabel: 'GMT', offsetMinutes: 0 };
    }
}

/** Formats "Africa/Dar_es_Salaam" -> "Dar es Salaam". */
function formatCityName(tz: string): string {
    const segment = tz.split('/').pop() || tz;
    return segment.replace(/_/g, ' ');
}

/** Formats a clean, scannable option label: "(GMT+3) Nairobi — Kenya, Uganda". */
function formatTimezoneLabel(tz: string, offsetLabel: string, countryNames: string[]): string {
    const city = formatCityName(tz);
    const uniqueCountries = Array.from(new Set(countryNames)).sort();
    const preview = uniqueCountries.slice(0, 2).join(', ');
    const extraCount = uniqueCountries.length > 2 ? ` +${uniqueCountries.length - 2}` : '';
    const countriesPart = preview ? ` — ${preview}${extraCount}` : '';
    return `(${offsetLabel}) ${city}${countriesPart}`;
}

/**
 * Fetches active IANA timezones from `api.v1_countries`, grouped by
 * `region` and sorted by UTC offset then city name.
 */
export function useTimezones() {
    const [groups, setGroups] = useState<TimezoneGroup[]>([]);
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
                    .select('timezone, display_name, region')
                    .eq('is_active', true)
                    .not('timezone', 'is', null)
                    .order('timezone');

                if (queryError) throw queryError;

                // Deduplicate by (region, timezone) while collecting country names
                const byRegionTz = new Map<string, { region: string; tz: string; countries: string[] }>();
                for (const row of data || []) {
                    const tz = row.timezone as string | null;
                    if (!tz || tz === 'UTC') continue;
                    const region = (row.region as string | null) || 'global';
                    const key = `${region}::${tz}`;
                    const entry = byRegionTz.get(key) || { region, tz, countries: [] };
                    if (row.display_name) entry.countries.push(row.display_name as string);
                    byRegionTz.set(key, entry);
                }

                const groupedMap = new Map<string, TimezoneOption[]>();
                groupedMap.set('global', [
                    {
                        value: 'Etc/UTC',
                        label: '(GMT+0) UTC — Universal Coordinated Time',
                        region: 'global',
                        offsetMinutes: 0,
                    },
                ]);

                for (const { region, tz, countries } of byRegionTz.values()) {
                    const { offsetLabel, offsetMinutes } = getTimezoneOffsetInfo(tz);
                    const option: TimezoneOption = {
                        value: tz,
                        label: formatTimezoneLabel(tz, offsetLabel, countries),
                        region,
                        offsetMinutes,
                    };
                    const list = groupedMap.get(region) || [];
                    list.push(option);
                    groupedMap.set(region, list);
                }

                // Sort options within each region (- -> UTC -> +), then sort regions themselves
                // by their average UTC offset so negative regions appear before UTC and positive after.
                const nextGroups: TimezoneGroup[] = Array.from(groupedMap.entries())
                    .filter(([, opts]) => opts.length > 0)
                    .map(([key, opts]) => {
                        const options = opts.sort((a, b) =>
                            a.offsetMinutes !== b.offsetMinutes
                                ? a.offsetMinutes - b.offsetMinutes
                                : a.value.localeCompare(b.value)
                        );
                        const avgOffset =
                            options.reduce((sum, o) => sum + o.offsetMinutes, 0) / options.length;
                        return {
                            region: key,
                            label: REGION_LABELS[key] || key.replace(/_/g, ' '),
                            options,
                            avgOffset,
                        };
                    })
                    .sort((a, b) =>
                        a.avgOffset !== b.avgOffset
                            ? a.avgOffset - b.avgOffset
                            : a.label.localeCompare(b.label)
                    )
                    .map(({ region, label, options }) => ({ region, label, options }));

                setGroups(nextGroups);
                setTimezones(nextGroups.flatMap((g) => g.options));
            } catch (err: any) {
                setError(err.message || 'Failed to fetch timezones');
            } finally {
                setIsLoading(false);
            }
        };

        fetchTimezones();
    }, [supabase]);

    return { groups, timezones, isLoading, error };
}
