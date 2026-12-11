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
 * Renders the checkout contact phone field without a visual dial-code prefix.
 */
export function ContactPhoneInput({
  name = 'phone',
  value,
  onChange,
  error,
}: ContactPhoneInputProps) {
  return (
    <div className={styles.formGroup} id="checkout-phone-field">
      <label className={styles.label}>Phone Number</label>
      <div className={`${styles.phoneInputGroup} ${error ? styles.phoneInputGroupError : ''}`}>
        <input
          type="tel"
          name={name}
          value={value}
          onChange={onChange}
          className={styles.phoneInput}
          placeholder="Phone Number"
        />
      </div>
      {error && <span className={styles.errorText}>{error}</span>}
    </div>
  );
}
