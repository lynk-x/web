"use client";

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createClient } from '@/utils/supabase/client';

export interface DialCodeCountry {
    code: string;
    display_name: string;
    phone_prefix: string;
    phone_digits: number | null;
}

export const EMPTY_DIAL_CODE_COUNTRY: DialCodeCountry = {
    code: '',
    display_name: '',
    phone_prefix: '',
    phone_digits: null,
};

const PHONE_COUNTRY_COOKIE = 'lynk_phone_country';

function readPhoneCountryCookie(): string | null {
    if (typeof document === 'undefined') return null;
    const match = document.cookie.match(new RegExp(`(?:^|; )${PHONE_COUNTRY_COOKIE}=([^;]+)`));
    if (!match) return null;
    const code = decodeURIComponent(match[1]).trim().toUpperCase();
    return /^[A-Z]{2}$/.test(code) ? code : null;
}

function writePhoneCountryCookie(code: string) {
    if (typeof document === 'undefined' || !code) return;
    document.cookie = `${PHONE_COUNTRY_COOKIE}=${encodeURIComponent(code)}; path=/; max-age=31536000; SameSite=Lax`;
}

function matchCountryByPhonePrefix(
    phone: string,
    countries: DialCodeCountry[],
): DialCodeCountry | undefined {
    const trimmed = phone.trim();
    if (!trimmed.startsWith('+')) return undefined;
    return [...countries]
        .sort((a, b) => b.phone_prefix.length - a.phone_prefix.length)
        .find((c) => trimmed.startsWith(c.phone_prefix));
}

interface CountryPhoneSelectProps {
    value: string; // country code, e.g. "KE", or "" when unselected
    onChange: (country: DialCodeCountry) => void;
    /** Optional pre-filled E.164 phone (e.g. from ?phone=) used to infer initial country. */
    preferredPhone?: string;
    className?: string;
    disabled?: boolean;
}

/**
 * Dial-code dropdown for phone-number fields, backed by api.v1_countries'
 * phone_prefix/phone_digits columns. Resolves initial country via:
 * 1) pre-filled phone prefix, 2) saved cookie, 3) Vercel GeoIP (/api/geo),
 * 4) "" ("Select country") fallback.
 */
export default function CountryPhoneSelect({
    value,
    onChange,
    preferredPhone,
    className,
    disabled = false,
}: CountryPhoneSelectProps) {
    const supabase = useMemo(() => createClient(), []);
    const [countries, setCountries] = useState<DialCodeCountry[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    const latestValueRef = useRef(value);
    latestValueRef.current = value;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useEffect(() => {
        let cancelled = false;

        const resolveDefaultCountry = async (loaded: DialCodeCountry[]) => {
            if (cancelled || latestValueRef.current || loaded.length === 0) return;

            if (preferredPhone) {
                const fromPhone = matchCountryByPhonePrefix(preferredPhone, loaded);
                if (fromPhone) {
                    onChangeRef.current(fromPhone);
                    return;
                }
            }

            const fromCookie = readPhoneCountryCookie();
            if (fromCookie) {
                const match = loaded.find((c) => c.code === fromCookie);
                if (match) {
                    onChangeRef.current(match);
                    return;
                }
            }

            try {
                const res = await fetch('/api/geo', { cache: 'no-store' });
                if (!res.ok || cancelled || latestValueRef.current) return;
                const json = (await res.json()) as { country?: string | null };
                if (json.country) {
                    const match = loaded.find((c) => c.code === json.country);
                    if (match && !cancelled && !latestValueRef.current) {
                        onChangeRef.current(match);
                    }
                }
            } catch {
                // Non-fatal: leave "" ("Select country") fallback.
            }
        };

        const fetchCountries = async () => {
            setIsLoading(true);
            try {
                const { data, error } = await supabase
                    .schema('api')
                    .from('v1_countries')
                    .select('code, display_name, phone_prefix, phone_digits')
                    .eq('is_active', true)
                    .not('phone_prefix', 'is', null)
                    .order('code', { ascending: true });
                if (error) throw error;
                const loaded = data || [];
                if (!cancelled) {
                    setCountries(loaded);
                    await resolveDefaultCountry(loaded);
                }
            } catch (err) {
                console.error('Failed to load countries:', err);
            } finally {
                if (!cancelled) setIsLoading(false);
            }
        };

        fetchCountries();
        return () => {
            cancelled = true;
        };
    }, [supabase, preferredPhone]);

    return (
        <select
            className={className}
            value={value}
            disabled={disabled || isLoading}
            onChange={(e) => {
                const code = e.target.value;
                if (!code) {
                    onChange(EMPTY_DIAL_CODE_COUNTRY);
                    return;
                }
                const country = countries.find((c) => c.code === code);
                if (country) {
                    writePhoneCountryCookie(country.code);
                    onChange(country);
                }
            }}
        >
            <option value="">{isLoading ? 'Loading…' : 'Select country'}</option>
            {countries.map((country) => (
                <option key={country.code} value={country.code}>
                    {country.code} ({country.phone_prefix})
                </option>
            ))}
        </select>
    );
}
