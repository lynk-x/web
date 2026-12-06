"use client";

import React, { useEffect } from 'react';
import styles from '@/components/features/events/EventForm.module.css';
import { useCurrencies } from '@/hooks/useCurrencies';

interface CurrencySelectorProps {
    value: string;
    onChange: (value: string) => void;
    className?: string;
}

export const CurrencySelector: React.FC<CurrencySelectorProps> = ({ 
    value, 
    onChange,
    className 
}) => {
    const { currencies, isLoading } = useCurrencies();

    // If the account's default currency (e.g. UGX, TZS, GBP) is not yet backed by
    // an inbound payment provider, fall back to USD (or the first supported currency).
    useEffect(() => {
        if (!isLoading && currencies.length > 0 && !currencies.some(c => c.code === value)) {
            const fallback = currencies.find(c => c.code === 'USD')?.code || currencies[0].code;
            onChange(fallback);
        }
    }, [isLoading, currencies, value, onChange]);

    return (
        <select
            className={`${styles.selectInput} ${className}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={isLoading}
        >
            {isLoading ? (
                <option value="">Loading Currencies...</option>
            ) : (
                currencies.map(c => (
                    <option key={c.code} value={c.code}>{c.code} - {c.country_name}</option>
                ))
            )}
            {!isLoading && currencies.length === 0 && (
                <option value="KES">KES - Kenyan Shilling</option>
            )}
        </select>
    );
};
