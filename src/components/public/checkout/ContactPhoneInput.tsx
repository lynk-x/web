"use client";

import React from 'react';
import styles from '@/components/public/CheckoutView.module.css';

interface ContactPhoneInputProps {
  name?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  phonePrefix: string;
  phoneDigits?: number | null;
  error?: string;
}

/**
 * Renders the checkout contact phone field with a non-editable dial-code prefix
 * and a zero-filled placeholder matching the selected country's `phone_digits`.
 */
export function ContactPhoneInput({
  name = 'phone',
  value,
  onChange,
  phonePrefix,
  phoneDigits,
  error,
}: ContactPhoneInputProps) {
  const hasPrefix = Boolean(phonePrefix);
  const digitCount = phoneDigits && phoneDigits > 0 ? phoneDigits : 9;
  const placeholder = hasPrefix ? '0'.repeat(digitCount) : 'Phone Number';

  return (
    <div className={styles.formGroup} id="checkout-phone-field">
      <label className={styles.label}>Phone Number</label>
      <div className={`${styles.phoneInputGroup} ${error ? styles.phoneInputGroupError : ''}`}>
        {hasPrefix && (
          <span className={styles.phonePrefix} aria-hidden="true">
            {phonePrefix}
          </span>
        )}
        <input
          type="tel"
          name={name}
          value={value}
          onChange={onChange}
          className={styles.phoneInput}
          placeholder={placeholder}
        />
      </div>
      {error && <span className={styles.errorText}>{error}</span>}
    </div>
  );
}
