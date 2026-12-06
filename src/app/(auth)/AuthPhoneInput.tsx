'use client';

import React from 'react';
import CountryPhoneSelect, {
    DialCodeCountry,
    EMPTY_DIAL_CODE_COUNTRY,
} from '@/components/shared/CountryPhoneSelect';
import styles from './page.module.css';

export { EMPTY_DIAL_CODE_COUNTRY };

interface AuthPhoneInputProps {
    country: DialCodeCountry;
    onCountryChange: (country: DialCodeCountry) => void;
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    required?: boolean;
    autoFocus?: boolean;
    ariaLabel?: string;
}

/**
 * Country-aware phone input for auth forms (login and signup).
 * Pairs `CountryPhoneSelect` with a dial-code prefixed input and a zero-filled
 * placeholder matching the selected country's `phone_digits`, ensuring all
 * entered numbers normalize to the same E.164 format as checkout and PWA auth.
 */
export default function AuthPhoneInput({
    country,
    onCountryChange,
    value,
    onChange,
    disabled = false,
    required = true,
    autoFocus = false,
    ariaLabel = 'Phone Number',
}: AuthPhoneInputProps) {
    const hasPrefix = Boolean(country.phone_prefix);
    const digitCount = country.phone_digits && country.phone_digits > 0 ? country.phone_digits : 9;
    const placeholder = hasPrefix ? '0'.repeat(digitCount) : 'Phone Number';

    return (
        <div className={styles.phoneRow}>
            <CountryPhoneSelect
                value={country.code}
                onChange={onCountryChange}
                className={styles.countrySelect}
                disabled={disabled}
            />
            <div className={styles.phoneInputGroup}>
                {hasPrefix && (
                    <span className={styles.phonePrefix} aria-hidden="true">
                        {country.phone_prefix}
                    </span>
                )}
                <input
                    type="tel"
                    inputMode="tel"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={placeholder}
                    aria-label={ariaLabel}
                    className={styles.phoneInput}
                    style={hasPrefix ? undefined : { paddingLeft: 14 }}
                    disabled={disabled}
                    required={required}
                    autoFocus={autoFocus}
                />
            </div>
        </div>
    );
}
