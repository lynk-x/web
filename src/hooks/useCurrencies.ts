"use client";

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';

export interface Currency {
    code: string;
    symbol: string;
    country_name: string;
}

export function useCurrencies() {
    const [currencies, setCurrencies] = useState<Currency[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const supabase = useMemo(() => createClient(), []);

    useEffect(() => {
        const fetchCurrencies = async () => {
            setIsLoading(true);
            try {
                // Only expose currencies backed by an approved inbound payment provider
                // so organizers cannot create paid events in unsupported currencies.
                const { data, error } = await supabase
                    .schema('api')
                    .from('v1_supported_paid_currencies')
                    .select('currency')
                    .order('currency');

                if (error) throw error;
                if (data) {
                    const displayNames = typeof Intl !== 'undefined' && 'DisplayNames' in Intl
                        ? new Intl.DisplayNames(['en'], { type: 'currency' })
                        : null;

                    setCurrencies(
                        data.map((row: { currency: string }) => ({
                            code: row.currency,
                            symbol: row.currency,
                            country_name: displayNames?.of(row.currency) || row.currency,
                        }))
                    );
                }
            } catch (err: any) {
                setError(err.message || 'Failed to fetch currencies');
            } finally {
                setIsLoading(false);
            }
        };

        fetchCurrencies();
    }, [supabase]);

    return { currencies, isLoading, error };
}
