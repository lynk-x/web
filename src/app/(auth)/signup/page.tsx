'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { getErrorMessage } from '@/utils/error';
import { OTP_CODE_LENGTH } from '@/utils/otp';
import { normalizeToE164 } from '@/utils/phone';
import type { DialCodeCountry } from '@/components/shared/CountryPhoneSelect';
import AuthPhoneInput, { DEFAULT_DIAL_CODE_COUNTRY } from '../AuthPhoneInput';
import ReportIssueModal from '../ReportIssueModal';
import styles from '../page.module.css';

type SignupStage = 'details' | 'choose-channel' | 'verify-code';
type OtpChannelChoice = 'email' | 'sms';

export default function SignupPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const next = searchParams.get('next') || '';
    const nextQuery = next ? `?next=${encodeURIComponent(next)}` : '';

    const [isCheckingSession, setIsCheckingSession] = useState(true);
    const [stage, setStage] = useState<SignupStage>('details');
    const [email, setEmail] = useState(searchParams.get('email') || '');
    const [phone, setPhone] = useState('');
    const [selectedCountry, setSelectedCountry] = useState<DialCodeCountry>(DEFAULT_DIAL_CODE_COUNTRY);
    const [normalizedPhone, setNormalizedPhone] = useState('');
    const [channel, setChannel] = useState<OtpChannelChoice>('email');
    const [otpCode, setOtpCode] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isOAuthPending, setIsOAuthPending] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [resendCooldown, setResendCooldown] = useState(0);
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);

    useEffect(() => {
        const supabase = createClient();
        supabase.auth.getUser().then(({ data: { user } }) => {
            if (user) {
                router.replace(next || '/dashboard');
            } else {
                setIsCheckingSession(false);
            }
        });
    }, [next, router]);

    useEffect(() => {
        if (resendCooldown <= 0) return;
        const timer = setTimeout(() => setResendCooldown((s) => s - 1), 1000);
        return () => clearTimeout(timer);
    }, [resendCooldown]);

    /**
     * Validates both email and country-aware phone number on the initial signup
     * step, then opens the channel-selection prompt.
     */
    const handleContinue = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedEmail = email.trim();
        if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            setFormError('Please enter a valid email address.');
            return;
        }

        const e164 = normalizeToE164(phone, selectedCountry.phone_prefix, selectedCountry.phone_digits);
        if (!e164) {
            const digitCount = selectedCountry.phone_digits && selectedCountry.phone_digits > 0
                ? selectedCountry.phone_digits
                : '9';
            setFormError(`Please enter a valid ${selectedCountry.display_name} phone number (${digitCount} digits).`);
            return;
        }

        setFormError(null);
        setNotice(null);
        setNormalizedPhone(e164);
        setStage('choose-channel');
    };

    /**
     * Dispatches the one-time verification code to the user's chosen channel
     * (email or SMS) and advances to code entry.
     */
    const handleSendCode = async (selectedChannel: OtpChannelChoice) => {
        const target = selectedChannel === 'email' ? email.trim() : normalizedPhone;
        setFormError(null);
        setIsSubmitting(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.signInWithOtp(
                selectedChannel === 'email'
                    ? { email: target }
                    : { phone: target, options: { channel: 'sms' } }
            );
            if (error) throw error;

            setChannel(selectedChannel);
            setOtpCode('');
            setNotice(`We sent a ${OTP_CODE_LENGTH}-digit code to ${target}.`);
            setResendCooldown(30);
            setStage('verify-code');
        } catch (err: unknown) {
            setFormError(getErrorMessage(err) || 'Failed to send verification code.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleResendCode = async () => {
        if (resendCooldown > 0) return;
        const target = channel === 'email' ? email.trim() : normalizedPhone;
        setFormError(null);
        setIsSubmitting(true);
        try {
            const supabase = createClient();
            const { error } = await supabase.auth.signInWithOtp(
                channel === 'email'
                    ? { email: target }
                    : { phone: target, options: { channel: 'sms' } }
            );
            if (error) throw error;
            setNotice(`Sent a new code to ${target}.`);
            setResendCooldown(30);
        } catch (err: unknown) {
            setFormError(getErrorMessage(err) || 'Failed to resend code.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleVerifyCode = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!otpCode.trim()) {
            setFormError('Please enter the code.');
            return;
        }

        setFormError(null);
        setIsSubmitting(true);
        try {
            const supabase = createClient();
            const trimmedEmail = email.trim();
            const { data, error } = await supabase.auth.verifyOtp(
                channel === 'email'
                    ? { email: trimmedEmail, token: otpCode.trim(), type: 'email' }
                    : { phone: normalizedPhone, token: otpCode.trim(), type: 'sms' }
            );
            if (error) throw error;

            const { error: ensureError } = await supabase.schema('api').rpc('ensure_own_profile');
            if (ensureError) throw ensureError;

            // Persist the secondary contact field best-effort so both email and
            // standardized E.164 phone number are captured on the account.
            if (channel === 'email' && data.user && normalizedPhone) {
                await supabase
                    .schema('api')
                    .from('v1_profiles')
                    .update({ phone_number: normalizedPhone })
                    .eq('id', data.user.id);
            } else if (channel === 'sms' && trimmedEmail) {
                await supabase.auth.updateUser({ email: trimmedEmail });
            }

            setNotice(null);
            setOtpCode('');
            router.push(next || '/dashboard');
        } catch (err: unknown) {
            setFormError(getErrorMessage(err) || 'Invalid or expired code. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    if (isCheckingSession) {
        return <div className={styles.container} />;
    }

    return (
        <div className={styles.container}>
            <div className={styles.logoWrapper}>
                <Image
                    src="/lynk-x_combined_logo.svg"
                    alt="Lynk-X"
                    width={180}
                    height={60}
                    style={{ objectFit: 'cover' }}
                    priority
                />
            </div>

            <h1 className={styles.title}>
                {stage === 'details' && 'Create Account'}
                {stage === 'choose-channel' && 'Send Verification Code'}
                {stage === 'verify-code' && (channel === 'email' ? 'Confirm Your Email' : 'Confirm Your Phone')}
            </h1>
            <p className={styles.subtitle}>
                {stage === 'details' && "Let's get started — enter your email and phone number, no password needed."}
                {stage === 'choose-channel' && 'Choose where you want us to send your one-time verification code.'}
                {stage === 'verify-code' && `Enter the ${OTP_CODE_LENGTH}-digit code we just sent you.`}
            </p>

            {formError && (
                <div style={{ color: 'var(--color-interface-error)', background: 'rgba(239,68,68,0.1)', padding: '12px', borderRadius: '8px', fontSize: '14px', textAlign: 'center', marginBottom: '16px', width: '100%', maxWidth: 360 }}>
                    {formError}
                </div>
            )}

            {notice && !formError && (
                <div style={{ color: 'var(--color-interface-success)', background: 'rgba(34,197,94,0.1)', padding: '12px', borderRadius: '8px', fontSize: '14px', textAlign: 'center', marginBottom: '16px', width: '100%', maxWidth: 360 }}>
                    {notice}
                </div>
            )}

            {stage === 'details' && (
                <form className={styles.form} onSubmit={handleContinue}>
                    <div className={styles.inputWrapper}>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Email Address"
                            className={styles.input}
                            required
                            autoFocus
                        />
                    </div>
                    <AuthPhoneInput
                        country={selectedCountry}
                        onCountryChange={setSelectedCountry}
                        value={phone}
                        onChange={setPhone}
                    />
                    <button type="submit" className={styles.signInBtn} disabled={isSubmitting}>
                        Continue
                    </button>
                </form>
            )}

            {stage === 'choose-channel' && (
                <div className={styles.channelList}>
                    <button
                        type="button"
                        className={styles.channelBtn}
                        onClick={() => handleSendCode('email')}
                        disabled={isSubmitting}
                    >
                        <span className={styles.channelLabel}>Send code to Email</span>
                        <span className={styles.channelValue}>{email.trim()}</span>
                    </button>
                    <button
                        type="button"
                        className={styles.channelBtn}
                        onClick={() => handleSendCode('sms')}
                        disabled={isSubmitting}
                    >
                        <span className={styles.channelLabel}>Send code to Phone (SMS)</span>
                        <span className={styles.channelValue}>{normalizedPhone}</span>
                    </button>
                    <button
                        type="button"
                        className={styles.toggleButton}
                        onClick={() => {
                            setFormError(null);
                            setStage('details');
                        }}
                        disabled={isSubmitting}
                        style={{ alignSelf: 'center', marginTop: 4 }}
                    >
                        Edit email or phone number
                    </button>
                </div>
            )}

            {stage === 'verify-code' && (
                <form className={styles.form} onSubmit={handleVerifyCode}>
                    <div className={styles.inputWrapper}>
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength={OTP_CODE_LENGTH}
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder={'0'.repeat(OTP_CODE_LENGTH)}
                            className={styles.input}
                            style={{ textAlign: 'center', letterSpacing: '4px', fontFamily: 'monospace' }}
                            required
                            autoFocus
                        />
                    </div>
                    <button type="submit" className={styles.signInBtn} disabled={isSubmitting} aria-busy={isSubmitting}>
                        {isSubmitting ? 'Verifying...' : 'Verify Code'}
                    </button>
                    <button
                        type="button"
                        className={styles.toggleButton}
                        onClick={handleResendCode}
                        disabled={isSubmitting || resendCooldown > 0}
                        style={{ alignSelf: 'center' }}
                    >
                        {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : 'Resend code'}
                    </button>
                    <button
                        type="button"
                        className={styles.toggleButton}
                        onClick={() => {
                            setFormError(null);
                            setNotice(null);
                            setOtpCode('');
                            setStage('choose-channel');
                        }}
                        disabled={isSubmitting}
                        style={{ alignSelf: 'center' }}
                    >
                        Choose another delivery method
                    </button>
                </form>
            )}

            {stage === 'details' && (
                <>
                    <div className={styles.divider}>Or sign up with</div>

                    <button
                        type="button"
                        className={styles.socialBtn}
                        disabled={isOAuthPending}
                        aria-busy={isOAuthPending}
                        onClick={async () => {
                            setIsOAuthPending(true);
                            const supabase = createClient();
                            const { error } = await supabase.auth.signInWithOAuth({
                                provider: 'google',
                                options: {
                                    redirectTo: `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ''}`,
                                },
                            });
                            if (error) setIsOAuthPending(false);
                        }}
                    >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M22.56 12.25C22.56 11.47 22.49 10.72 22.35 10H12V14.26H17.92C17.66 15.63 16.88 16.79 15.71 17.57V20.32H19.26C21.34 18.4 22.56 15.6 22.56 12.25Z" fill="#4285F4" />
                            <path d="M12 23C14.97 23 17.46 22.014 19.26 20.35L15.71 17.6C14.73 18.26 13.48 18.66 12 18.66C9.13 18.66 6.71 16.72 5.84 14.11H2.18V16.95C3.98 20.53 7.7 23 12 23Z" fill="#34A853" />
                            <path d="M5.84 14.11C5.61 13.43 5.49 12.72 5.49 12C5.49 11.28 5.61 10.57 5.84 9.89V7.05H2.18C1.43 8.55 1 10.22 1 12C1 13.78 1.43 15.45 2.18 16.95L5.84 14.11Z" fill="#FBBC05" />
                            <path d="M12 5.38C13.62 5.38 15.06 5.94 16.2 7.02L18.65 4.57C16.95 2.99 14.68 2 12 2C7.7 2 3.98 4.47 2.18 8.05L5.84 10.89C6.71 8.28 9.13 6.34 12 5.38Z" fill="#EA4335" />
                        </svg>
                        {isOAuthPending ? 'Redirecting...' : 'Continue with Google'}
                    </button>
                </>
            )}

            <div className={styles.footer}>
                <Link href={`/signup${nextQuery}`} className={`${styles.footerLink} ${styles.activeLink}`}>
                    Create Account
                </Link>
                <Link href={`/login${nextQuery}`} className={styles.footerLink}>
                    Log In
                </Link>
            </div>

            <div style={{ textAlign: 'center', marginTop: 24 }}>
                <button
                    type="button"
                    onClick={() => setIsReportModalOpen(true)}
                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', fontSize: 13, textDecoration: 'underline', cursor: 'pointer' }}
                >
                    Trouble signing up?
                </button>
            </div>

            <ReportIssueModal
                isOpen={isReportModalOpen}
                onClose={() => setIsReportModalOpen(false)}
                identifier={email.trim() || undefined}
                subject="Failed signup (web)"
            />
        </div>
    );
}
