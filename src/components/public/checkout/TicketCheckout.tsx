"use client";

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { createClient } from '@/utils/supabase/client';
import styles from '@/components/public/CheckoutView.module.css';
import Skeleton from '@/components/public/shared/Skeleton';
import Spinner from '@/components/shared/Spinner';
import CheckoutErrorView from '@/components/public/modals/CheckoutErrorView';
import { useCart } from '@/context/CartContext';
import { useToast } from '@/components/ui/Toast';
import { validateKenyanPhone, normalizeToE164 } from '@/utils/phone';
import { formatMoney } from '@/utils/format';
import CountryPhoneSelect, { DialCodeCountry, EMPTY_DIAL_CODE_COUNTRY } from '@/components/shared/CountryPhoneSelect';
import { CheckoutSupportModal } from '@/components/public/modals/CheckoutSupportModal';
import { usePromoCode } from './usePromoCode';
import { usePaymentProviders } from './usePaymentProviders';
import { PaymentMethodSelector } from './PaymentMethodSelector';
import { PromoCodeInput } from './PromoCodeInput';
import { ContactPhoneInput } from './ContactPhoneInput';
import { loadSavedCheckoutContact, saveCheckoutContact } from './checkoutContactStorage';
import { CHECKOUT_COPY, CheckoutStepError, readFunctionError, toCheckoutMessage } from './checkoutErrors';

/** Thrown only when the mpesa-stk-push invocation fails at the transport level (never got a response), not for business-logic rejections the function itself returns. */
class FunctionTransportError extends Error {}

/**
 * TicketCheckoutView — Isolated ticket purchase flow with contact details and M-Pesa STK push.
 * Handles ticket reservation holds, promos, and order completion redirects.
 */
export const TicketCheckoutView: React.FC = () => {
    const { items, getCartTotal, itemCount, removeFromCart, clearCart } = useCart();
    const router = useRouter();
    const supabase = useMemo(() => createClient(), []);
    const { showToast } = useToast();

    const [isLoading, setIsLoading] = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [paymentStatus, setPaymentStatus] = useState<'idle' | 'waiting' | 'completed' | 'failed'>('idle');
    const [paymentError, setPaymentError] = useState('');
    const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
    const [currentCheckoutId, setCurrentCheckoutId] = useState<string | null>(null);
    const [manualConfirming, setManualConfirming] = useState(false);
    const [realtimeDisrupted, setRealtimeDisrupted] = useState(false);

    // Reservation state — set once tickets are locked, before payment is initiated
    const [reservationExpiresAt, setReservationExpiresAt] = useState<Date | null>(null);
    const [reservationSecondsLeft, setReservationSecondsLeft] = useState(0);

    // Already-claimed free-ticket modal state.
    // alreadyClaimedEventId drives the single-item case (whole cart is just
    // this one already-claimed item — nothing left to purchase, so the
    // primary action sends the user to the event forum instead).
    // alreadyClaimedItemIds drives the multi-item case (other legitimate
    // items remain in the cart — primary action removes just the
    // already-claimed item(s) so the user can continue with the rest).
    const [alreadyClaimedEventId, setAlreadyClaimedEventId] = useState<string | null>(null);
    const [alreadyClaimedItemIds, setAlreadyClaimedItemIds] = useState<string[] | null>(null);
    const [alreadyClaimedForumRef, setAlreadyClaimedForumRef] = useState<string | null>(null);
    const [effectiveUserId, setEffectiveUserId] = useState<string | null>(null);

    // Resolve forum reference for already-claimed redirects
    useEffect(() => {
        if (!alreadyClaimedEventId) {
            setAlreadyClaimedForumRef(null);
            return;
        }
        let cancelled = false;
        const resolveForum = async () => {
        try {
                const supabase = createClient();
                const { data } = await supabase
                    .schema('api')
                    .rpc('get_checkout_forum_reference', { p_event_id: alreadyClaimedEventId });
                const row = Array.isArray(data) ? data[0] : data;
                if (!cancelled && row) {
                    setAlreadyClaimedForumRef(row.reference || null);
                }
            } catch (err) {
                // non-fatal; button will fall back to event page
                console.error('Failed to resolve event forum for already-claimed redirect:', err);
            }
        };
        resolveForum();
        return () => { cancelled = true; };
    }, [alreadyClaimedEventId]);

    // Contact form state
    const [formData, setFormData] = useState({
        fullName: '', email: '', phone: '', mpesaNumber: ''
    });
    const [formErrors, setFormErrors] = useState({
        email: '', phone: '', mpesaNumber: ''
    });
    // Dial-code country for the contact phone field only — the M-Pesa payment
    // phone field stays a single Kenya-only input, deliberately not linked to
    // this (payment phone and the ticket-linking/contact phone must stay
    // independent, so paying with someone else's M-Pesa number never affects
    // whose account the tickets are findable under).
    const [contactPhoneCountry, setContactPhoneCountry] = useState<DialCodeCountry>(EMPTY_DIAL_CODE_COUNTRY);

    // Derived totals
    const subtotal = getCartTotal();
    const currency = items[0]?.currency || 'KES';
    const cartEventIds = useMemo(() => Array.from(new Set(items.map(i => i.eventId))), [items]);
    const { promoCode, setPromoCode, appliedPromo, promoError, promoLoading, handleApplyPromo, handleRemovePromo } = usePromoCode(subtotal, supabase, { scope: 'ticket', eventIds: cartEventIds });
    const { availableProviders: providers, paymentMethod, setPaymentMethod, loading: providersLoading } = usePaymentProviders(currency, supabase);
    const discountAmount = appliedPromo?.discount || 0;
    const total = Math.max(0, subtotal - discountAmount);

    // Hydrate saved contact email & phone from localStorage (never auto-fills mpesaNumber)
    useEffect(() => {
        const saved = loadSavedCheckoutContact();
        if (!saved.email && !saved.phone) return;
        setFormData(prev => ({
            ...prev,
            email: prev.email || saved.email,
            phone: prev.phone || saved.phone,
        }));
    }, []);

    // ── Init: restore payment state + fetch available payment providers ─
    useEffect(() => {
        const init = async () => {
            const reservations: Array<{ tierId: string; reservationId: string }> = [];
        try {
                // 1. Restore pending payment state from sessionStorage (survives refresh).
                // Only the checkoutId is persisted — phone numbers are not stored to
                // avoid XSS-readable PII in sessionStorage.
                const saved = sessionStorage.getItem('lynk-x-payment');
                if (saved) {
                    const { checkoutId } = JSON.parse(saved);
                    if (checkoutId) {
                        setCurrentCheckoutId(checkoutId);
                        setPaymentStatus('waiting');
                        setIsSubmitting(true);
                    }
                }

                // Payment providers are loaded via usePaymentProviders hook

            } catch (err) {
                console.error('Checkout init error:', err);
            } finally {
                setIsLoading(false);
            }
        };
        init();
    }, [supabase, currency]);

    // ── Realtime Listener for M-Pesa Completion ──────────────────────────────
    useEffect(() => {
        if (!currentCheckoutId || paymentStatus !== 'waiting') return;


        // Time-out after 10 minutes — if the Daraja webhook never fires the user
        // would otherwise be stuck on the spinner indefinitely.
        const timeoutId = setTimeout(() => {
            sessionStorage.removeItem('lynk-x-payment');
            setPaymentStatus('failed');
            setPaymentError('Payment confirmation timed out. Check your M-Pesa messages — if you were debited please contact support with your M-Pesa reference.');
            setIsSubmitting(false);
        }, 10 * 60 * 1000);

        const channel = supabase
            .channel(`payment_check_${currentCheckoutId}`)
            .on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'finance',
                    table: 'transactions',
                    filter: `provider_ref=eq.${currentCheckoutId}`
                },
                (payload) => {
                    const newStatus = payload.new.status;

                    if (newStatus === 'completed') {
                        clearTimeout(timeoutId);
                        sessionStorage.removeItem('lynk-x-payment');
                        setPaymentStatus('completed');

                        const itemCountAtCompletion = items.length;
                        const firstEventId = items[0]?.eventId || '';
                        const firstEventCreatedAtParam = items[0]?.eventCreatedAt
                            ? `&event_created_at=${encodeURIComponent(items[0].eventCreatedAt)}`
                            : '';
                        clearCart();
                        // Use the M-Pesa checkout request ID as the order reference so
                        // support teams can look it up in the transactions table.
                        router.push(`/checkout/confirmation?order_ref=${encodeURIComponent(currentCheckoutId)}&items=${itemCountAtCompletion}&event_id=${encodeURIComponent(firstEventId)}${firstEventCreatedAtParam}&user_id=${encodeURIComponent(effectiveUserId || '')}`);
                    } else if (newStatus === 'failed' || newStatus === 'cancelled') {
                        clearTimeout(timeoutId);
                        sessionStorage.removeItem('lynk-x-payment');
                        setPaymentStatus('failed');
                        setPaymentError('Payment was not completed. Please try again or use a different number.');
                        setIsSubmitting(false);
                    }
                }
            )
            .subscribe((status) => {
                // If the realtime socket drops mid-wait, the payment can still succeed
                // server-side — we just won't hear about it automatically anymore. Nudge
                // the user toward the manual "I've completed payment" button rather than
                // leaving them staring at a spinner with no signal anything's wrong.
                if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                    setRealtimeDisrupted(true);
                } else if (status === 'SUBSCRIBED') {
                    setRealtimeDisrupted(false);
                }
            });

        return () => {
            clearTimeout(timeoutId);
            supabase.removeChannel(channel);
        };
    }, [currentCheckoutId, paymentStatus, supabase, router, items.length, clearCart]);

    // ── Reservation countdown ─────────────────────────────────────────────────
    useEffect(() => {
        if (!reservationExpiresAt) return;
        const tick = () => {
            const secs = Math.max(0, Math.floor((reservationExpiresAt.getTime() - Date.now()) / 1000));
            setReservationSecondsLeft(secs);
            if (secs === 0) setReservationExpiresAt(null);
        };
        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, [reservationExpiresAt]);

    // ── Form helpers ──────────────────────────────────────────────────────────
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
        if (formErrors[name as keyof typeof formErrors]) {
            setFormErrors(prev => ({ ...prev, [name]: '' }));
        }
    };

    const validateForm = (): boolean => {
        const errs = { email: '', phone: '', mpesaNumber: '' };
        let ok = true;

        // Phone Number is required and must match the selected country's digit count
        if (!contactPhoneCountry.code || !contactPhoneCountry.phone_prefix) {
            errs.phone = 'Please select a country code'; ok = false;
        } else if (!formData.phone.trim() || !normalizeToE164(formData.phone, contactPhoneCountry.phone_prefix, contactPhoneCountry.phone_digits ?? undefined)) {
            errs.phone = 'Please enter a valid phone number'; ok = false;
        }

        // Email Address is required for Ticket & Magic Claim Link delivery
        if (!formData.email.trim() || !/^\S+@\S+\.\S+$/.test(formData.email)) {
            errs.email = 'Please enter a valid email address for ticket delivery'; ok = false;
        }

        if (total > 0 && paymentMethod === 'mpesa' && !validateKenyanPhone(formData.mpesaNumber)) {
            errs.mpesaNumber = 'Valid M-Pesa number required (e.g. 0712345678)'; ok = false;
        }

        setFormErrors(errs);
        return ok;
    };

    // ── Payment handler (instant submission with Post-Purchase Magic Link claim) ──
    const handlePayment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!validateForm()) return;

        saveCheckoutContact({ email: formData.email, phone: formData.phone });
        setPaymentError('');
        setIsSubmitting(true);

        const reservations: Array<{ tierId: string; reservationId: string }> = [];
        try {
            // Step 1: Establish user identity (logged-in session or durable guest resolution)
            const { data: { user } } = await supabase.auth.getUser();
            let resolvedUserId = user?.id || null;

            const normalizedContactPhone = normalizeToE164(formData.phone, contactPhoneCountry.phone_prefix, contactPhoneCountry.phone_digits ?? undefined) || formData.phone;

            if (!resolvedUserId) {
                const { data: guestUserId, error: identityError } = await supabase.schema('api').rpc('resolve_or_create_checkout_user', {
                    p_phone: normalizedContactPhone,
                    p_email: formData.email.trim() || null,
                    // Optional; falls back to the email's local part so new guest
                    // profiles never land nameless (mirrors SubscriptionCheckout).
                    p_full_name: formData.fullName.trim() || formData.email.trim().split('@')[0] || null,
                    p_country_code: contactPhoneCountry.code || null,
                });

                if (identityError || !guestUserId) {
                    throw new CheckoutStepError(CHECKOUT_COPY.identity, identityError);
                }
                resolvedUserId = guestUserId as string;
            }

            setEffectiveUserId(resolvedUserId);

            // Upfront already-claimed check: for every free ($0) item in the
            // cart, ask which of those events the user already holds a
            // ticket for, BEFORE reserving anything. Catching this here
            // (rather than only at lock_tickets_for_checkout/purchase time)
            // means an already-claimed item never ties up real inventory for
            // the 15-minute hold window, and — for a mixed cart — the other,
            // legitimate items aren't blocked by it either. If any item is
            // filtered out, the user sees exactly what changed and the new
            // total BEFORE any payment amount is shown/authorized, rather
            // than a silently smaller charge going through.
            const freeEventIds = Array.from(
                new Set(items.filter(i => i.price === 0).map(i => i.eventId))
            );
            if (freeEventIds.length > 0) {
                const { data: claimedRows, error: claimedCheckError } = await supabase
                    .schema('api')
                    .rpc('check_already_claimed_events', {
                        p_event_ids: freeEventIds,
                        p_user_id: resolvedUserId,
                    });

                if (claimedCheckError) {
                    // Non-fatal: lock_tickets_for_checkout's own guard still
                    // catches this later if the upfront check itself fails —
                    // don't block checkout on a check that's advisory by design.
                    console.error('Already-claimed pre-check failed:', claimedCheckError);
                } else if (claimedRows && claimedRows.length > 0) {
                    const claimedEventIds = new Set(
                        (claimedRows as Array<{ event_id: string }>).map(r => r.event_id)
                    );
                    const claimedItems = items.filter(i => claimedEventIds.has(i.eventId));
                    claimedItems.forEach(i => removeFromCart(i.id));

                    const names = claimedItems.map(i => i.eventTitle).join(', ');
                    showToast(
                        claimedItems.length === items.length
                            ? `You already have a ticket for ${names}. Removed from your cart.`
                            : `You already have a ticket for ${names} — removed from your cart. Review your updated order and continue when ready.`,
                        'info',
                    );
                    setIsSubmitting(false);
                    return;
                }
            }

            for (const item of items) {
                const { data: resId, error: reserveError } = await supabase.schema('api').rpc('lock_tickets_for_checkout', {
                    p_tier_id: item.tierId,
                    p_quantity: item.quantity,
                    p_user_id: resolvedUserId,
                });
                if (reserveError) {
                    await Promise.all(reservations.map(r =>
                        supabase.schema('api').rpc('release_ticket_reservation', { p_reservation_id: r.reservationId })
                    ));

                    const reserveMsg = reserveError.message || '';
                    if (reserveMsg.toLowerCase().includes('already claimed free tickets')) {
                        if (items.length === 1) {
                            setAlreadyClaimedEventId(item.eventId);
                        } else {
                            setAlreadyClaimedItemIds([item.id]);
                        }
                        setIsSubmitting(false);
                        return;
                    }

                    throw new CheckoutStepError(CHECKOUT_COPY.reservation, reserveError);
                }
                reservations.push({ tierId: item.tierId, reservationId: resId as string });
            }

            // Show the 15-minute countdown from this point forward.
            setReservationExpiresAt(new Date(Date.now() + 15 * 60 * 1000));

            // Step 2: Handle zero-cost checkout vs STK Push
            if (total === 0) {
                const { data: result, error: purchaseError } = await supabase.schema('api').rpc('bulk_purchase_tickets', {
                    p_items: items.map(i => ({
                        event_id: i.eventId,
                        tier_id: i.tierId,
                        quantity: i.quantity,
                        reservation_id: reservations.find(r => r.tierId === i.tierId)?.reservationId ?? null,
                        promo_code: appliedPromo?.code || null,
                    })),
                    p_provider: 'in-app',
                    p_provider_ref: 'FREE-' + Date.now(),
                    p_user_id: resolvedUserId,
                });

                if (purchaseError) {
                    const msg = purchaseError.message || 'Failed to complete free checkout';
                    if (msg.toLowerCase().includes('already claimed free tickets')) {
                        await Promise.all(reservations.map(r =>
                            supabase.schema('api').rpc('release_ticket_reservation', { p_reservation_id: r.reservationId })
                        ));
                        const eventId = items[0]?.eventId || null;
                        setAlreadyClaimedEventId(eventId);
                        return;
                    }
                    throw new CheckoutStepError(CHECKOUT_COPY.freePurchase, purchaseError);
                }

                // Success!
                clearCart();
                const eventCreatedAtParam = items[0]?.eventCreatedAt
                    ? `&event_created_at=${encodeURIComponent(items[0].eventCreatedAt)}`
                    : '';
                router.push(`/checkout/confirmation?order_ref=${encodeURIComponent(result.ticket_ids?.[0] || 'FREE')}&items=${items.length}&event_id=${encodeURIComponent(items[0]?.eventId || '')}${eventCreatedAtParam}&user_id=${encodeURIComponent(resolvedUserId || '')}`);
                return;
            }

            // Step 3: Initiate real STK Push via Edge Function
            if (paymentMethod === 'mpesa') {
                const { data, error: funcError } = await supabase.functions.invoke('mpesa-stk-push', {
                    body: {
                        phone: formData.mpesaNumber,
                        amount: total,
                        currency: currency,
                        metadata: {
                            user_id: resolvedUserId,
                            email: formData.email.trim(),
                            phone: normalizedContactPhone,
                            items: items.map(i => ({
                                event_id: i.eventId,
                                tier_id: i.tierId,
                                quantity: i.quantity,
                                reservation_id: reservations.find(r => r.tierId === i.tierId)?.reservationId ?? null,
                                promo_code: appliedPromo?.code || null,
                            })),
                        }
                    }
                });

                if (funcError) {
                    // Use the locally resolved id — `effectiveUserId` state was set a
                    // moment ago in this same handler and is still stale here.
                    if (resolvedUserId) {
                        const { data: pending, error: pendingError } = await supabase.schema('api').rpc('check_pending_ticket_payment', {
                            p_user_id: resolvedUserId,
                            p_window_minutes: 5,
                        });
                        if (pendingError) {
                            console.error('Failed to check for a pending ticket payment:', pendingError);
                        }

                        if (pending?.provider_ref) {
                            setCurrentCheckoutId(pending.provider_ref);
                            setPaymentStatus('waiting');
                            setRealtimeDisrupted(false);
                            sessionStorage.setItem('lynk-x-payment', JSON.stringify({
                                checkoutId: pending.provider_ref,
                            }));
                            return;
                        }
                    }

                    const fnErr = await readFunctionError(funcError);
                    if (fnErr.transport || fnErr.notFound) {
                        throw new FunctionTransportError(fnErr.notFound ? 'function not found' : (funcError.message || 'Failed to reach payment service'));
                    }
                    throw new CheckoutStepError(CHECKOUT_COPY.paymentInit, fnErr.message);
                }
                if (!data?.success) {
                    throw new CheckoutStepError(CHECKOUT_COPY.paymentInit, data?.error);
                }

                setCurrentCheckoutId(data.checkoutRequestId);
                setPaymentStatus('waiting');
                setRealtimeDisrupted(false);
                sessionStorage.setItem('lynk-x-payment', JSON.stringify({
                    checkoutId: data.checkoutRequestId,
                }));
            } else if (paymentMethod === 'paystack') {
                const contactEmail = formData.email.trim().toLowerCase();
                const contactPhone = formData.phone
                    ? (normalizeToE164(formData.phone, contactPhoneCountry.phone_prefix, contactPhoneCountry.phone_digits ?? undefined) || formData.phone)
                    : undefined;

                const { data, error: funcError } = await supabase.functions.invoke('paystack-initialize', {
                    body: {
                        email: contactEmail,
                        currency,
                        callback_url: `${window.location.origin}/checkout/callback?purpose=ticket`,
                        metadata: {
                            purpose: 'ticket_sale',
                            user_id: resolvedUserId,
                            email: contactEmail,
                            phone: contactPhone,
                            promo_code: appliedPromo?.code || null,
                            items: items.map(i => ({
                                event_id: i.eventId,
                                tier_id: i.tierId,
                                quantity: i.quantity,
                                reservation_id: reservations.find(r => r.tierId === i.tierId)?.reservationId ?? null,
                                promo_code: appliedPromo?.code || null,
                            })),
                        },
                    },
                });

                if (funcError) {
                    const fnErr = await readFunctionError(funcError);
                    if (fnErr.transport || fnErr.notFound) {
                        throw new FunctionTransportError(fnErr.notFound ? 'function not found' : (funcError.message || 'Failed to reach Paystack payment service'));
                    }
                    throw new CheckoutStepError(CHECKOUT_COPY.paymentInit, fnErr.message);
                }
                if (!data?.success || !data?.authorization_url) {
                    throw new CheckoutStepError(CHECKOUT_COPY.paymentInit, data?.error);
                }

                sessionStorage.setItem('lynk-x-payment', JSON.stringify({
                    checkoutId: data.reference,
                    provider: 'paystack',
                    purpose: 'ticket',
                    eventId: items[0]?.eventId || '',
                    eventCreatedAt: items[0]?.eventCreatedAt || '',
                    userId: resolvedUserId,
                    itemsCount: itemCount,
                }));

                window.location.assign(data.authorization_url);
                return;
            } else {
                throw new CheckoutStepError(CHECKOUT_COPY.paymentInit);
            }

        } catch (err: unknown) {
            console.error('Payment error:', err, err instanceof CheckoutStepError ? err.underlying : undefined);
            let errorMessage = toCheckoutMessage(err);

            if (err instanceof FunctionTransportError) {
                errorMessage = err.message.toLowerCase().includes('function') && err.message.toLowerCase().includes('not found')
                    ? CHECKOUT_COPY.paymentNotConfigured
                    : CHECKOUT_COPY.paymentUnreachable;
            }

            await Promise.all(reservations.map(r =>
                supabase.schema('api').rpc('release_ticket_reservation', { p_reservation_id: r.reservationId })
            ));

            setPaymentError(errorMessage);
            setIsSubmitting(false);
        }
    };

    const handleManualConfirm = async () => {
        if (!currentCheckoutId) return;
        setManualConfirming(true);
        setPaymentError('');

        const reservations: Array<{ tierId: string; reservationId: string }> = [];
        try {
            const { data, error } = await supabase
                .schema('api')
                .from('v1_transactions')
                .select('status, reason')
                .eq('provider_ref', currentCheckoutId)
                .eq('category', 'outgoing')
                .single();

            if (error || !data) {
                setPaymentError('Payment not found. Please wait a moment and try again, or contact support if you were debited.');
                return;
            }

            if (data.status === 'completed' && data.reason === 'ticket_sale') {
                sessionStorage.removeItem('lynk-x-payment');
                setPaymentStatus('completed');
                const itemCountAtCompletion = items.length;
                const firstEventId = items[0]?.eventId || '';
                const firstEventCreatedAtParam = items[0]?.eventCreatedAt
                    ? `&event_created_at=${encodeURIComponent(items[0].eventCreatedAt)}`
                    : '';
                clearCart();
                router.push(`/checkout/confirmation?order_ref=${encodeURIComponent(currentCheckoutId)}&items=${itemCountAtCompletion}&event_id=${encodeURIComponent(firstEventId)}${firstEventCreatedAtParam}&user_id=${encodeURIComponent(effectiveUserId || '')}`);
            } else if (data.status === 'pending') {
                setPaymentError('Payment is still processing. Please wait for the confirmation SMS from M-Pesa and try again shortly.');
            } else if (data.status === 'failed' || data.status === 'cancelled') {
                sessionStorage.removeItem('lynk-x-payment');
                setPaymentStatus('failed');
                setPaymentError(`Payment was ${data.status}. Please try again or use a different payment number.`);
                setIsSubmitting(false);
            }
        } catch {
            setPaymentError('Unable to verify payment status. Please try again or contact support.');
        } finally {
            setManualConfirming(false);
        }
    };


    if (paymentStatus === 'completed') {
        return (
            <div className={styles.container}>
                <main className={styles.emptyStateContainer}>
                    <Skeleton width="48px" height="48px" style={{ borderRadius: '50%', margin: '0 auto 16px' }} />
                    <p className={styles.emptyStateText}>Payment confirmed — redirecting…</p>
                </main>
            </div>
        );
    }

    // ── Empty cart ────────────────────────────────────────────────────────────
    if (items.length === 0 && !isLoading && !isSubmitting && paymentStatus !== 'waiting') {
        return (
            <CheckoutErrorView
                title="Your cart is empty"
                description="Looks like you haven't added any tickets yet."
                actionLabel="Browse Events"
                actionHref="/"
            />
        );
    }

    return (
        <div className={styles.container}>
            <CheckoutHeader />
            <main className={styles.content}>
                <div className={styles.layoutGrid}>

                    {/* ── Order Summary ──────────────────────────────── */}
                    <div className={styles.summaryColumn}>
                        <section className={styles.section}>
                            <h2 className={styles.sectionTitle}>Order Summary</h2>
                            {reservationExpiresAt && reservationSecondsLeft > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, padding: '8px 12px', borderRadius: 8, background: reservationSecondsLeft < 120 ? 'rgba(239,68,68,0.1)' : 'rgba(34,197,94,0.1)', border: `1px solid ${reservationSecondsLeft < 120 ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)'}` }}>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, color: reservationSecondsLeft < 120 ? '#ef4444' : '#22c55e' }}>
                                        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
                                        <polyline points="12 6 12 12 16 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                                    </svg>
                                    <span style={{ fontSize: 13, color: reservationSecondsLeft < 120 ? '#ef4444' : 'rgba(255,255,255,0.7)' }}>
                                        Tickets reserved — {Math.floor(reservationSecondsLeft / 60)}:{String(reservationSecondsLeft % 60).padStart(2, '0')} remaining
                                    </span>
                                </div>
                            )}

                            {isLoading ? (
                                <>
                                    <Skeleton width="100%" height="24px" className={styles.summaryItem} style={{ margin: '8px 0' }} />
                                    <Skeleton width="100%" height="24px" className={styles.summaryItem} style={{ margin: '8px 0' }} />
                                    <Skeleton width="100%" height="40px" className={styles.total} style={{ marginTop: 16 }} />
                                </>
                            ) : (
                                <>
                                    {items.map((item) => (
                                        <div key={item.id} className={styles.cartItem}>
                                            <div className={styles.cartItemInfo}>
                                                <div className={styles.cartItemHeader}>
                                                    <Link href={`/event/${item.eventReference}`} className={styles.eventLink}>
                                                        {item.eventTitle}
                                                    </Link>
                                                    <span>{formatMoney(item.price * item.quantity, item.currency)}</span>
                                                </div>
                                                <div className={styles.cartItemDetails}>
                                                    <span>{item.ticketType} &times; {item.quantity}</span>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => removeFromCart(item.id)}
                                                className={styles.removeBtn}
                                                title="Remove item"
                                                aria-label={`Remove ${item.eventTitle} from cart`}
                                            >
                                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                                                    <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                                </svg>
                                            </button>
                                        </div>
                                    ))}

                                    <div className={styles.summaryItem}>
                                        <span>Subtotal</span>
                                        <span>{formatMoney(subtotal, currency)}</span>
                                    </div>


                                    {appliedPromo ? (
                                        <div className={`${styles.summaryItem} ${styles.discount}`}>
                                            <div className={styles.appliedPromoInfo}>
                                                <span>
                                                    Promo: {appliedPromo.code} 
                                                    {appliedPromo.type === 'percent' && ` (-${appliedPromo.value}%)`}
                                                    {appliedPromo.type === 'fixed' && ` (-${formatMoney(appliedPromo.value, currency)})`}
                                                    {appliedPromo.type === 'free_entry' && ` (Free)`}
                                                </span>
                                                <button onClick={handleRemovePromo} className={styles.removePromoBtn}>Remove</button>
                                            </div>
                                            <span>-{formatMoney(appliedPromo.discount, currency)}</span>
                                        </div>
                                    ) : (
                                        <div className={styles.promoContainer}>
                                            <PromoCodeInput
                                                promoCode={promoCode}
                                                setPromoCode={setPromoCode}
                                                appliedPromo={appliedPromo}
                                                promoError={promoError}
                                                promoLoading={promoLoading}
                                                handleApplyPromo={handleApplyPromo}
                                                handleRemovePromo={handleRemovePromo}
                                            />
                                        </div>
                                    )}

                                    <div className={styles.total}>
                                        <span>Total</span>
                                        <span>{formatMoney(total, currency)}</span>
                                    </div>
                                </>
                            )}
                        </section>
                    </div>

                    {/* ── Contact + Payment Forms ─────────────────────── */}
                    <div className={styles.formsColumn}>
                        <section className={styles.section}>
                            <h2 className={styles.sectionTitle}>Contact Information</h2>
                            <p style={{ fontSize: '13px', opacity: 0.6, marginBottom: '16px' }}>
                                Your tickets will be linked to this email and phone number. Please ensure they are correct.
                            </p>
                            {isLoading ? (
                                <>
                                    <Skeleton width="100%" height="56px" style={{ marginBottom: 16 }} />
                                    <Skeleton width="100%" height="56px" style={{ marginBottom: 16 }} />
                                    <Skeleton width="100%" height="56px" />
                                </>
                            ) : (
                                <>
                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>Country</label>
                                        <CountryPhoneSelect
                                            value={contactPhoneCountry.code}
                                            onChange={setContactPhoneCountry}
                                            className={styles.select}
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>Full Name <span style={{ opacity: 0.6, fontWeight: 400 }}>(optional)</span></label>
                                        <input
                                            type="text"
                                            name="fullName"
                                            value={formData.fullName}
                                            onChange={handleInputChange}
                                            className={styles.input}
                                            placeholder="John Doe"
                                            autoComplete="name"
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.label}>Email Address</label>
                                        <input
                                            type="email"
                                            name="email"
                                            value={formData.email}
                                            onChange={handleInputChange}
                                            className={`${styles.input} ${formErrors.email ? styles.inputError : ''}`}
                                            placeholder="john@example.com"
                                            autoFocus // Automatically focus email address input first on page load
                                        />
                                        {formErrors.email && <span className={styles.errorText}>{formErrors.email}</span>}
                                    </div>

                                    <ContactPhoneInput
                                        value={formData.phone}
                                        onChange={handleInputChange}
                                        phonePrefix={contactPhoneCountry.phone_prefix}
                                        phoneDigits={contactPhoneCountry.phone_digits}
                                        error={formErrors.phone}
                                    />
                                </>
                            )}
                        </section>

                        {total > 0 && (
                            <section className={styles.section}>
                                <h2 className={styles.sectionTitle}>Payment</h2>
                                {isLoading ? (
                                    <Skeleton width="100%" height="56px" style={{ marginBottom: 16 }} />
                                ) : (
                                    <>
                                        <div className={styles.formGroup}>
                                            <label className={styles.label}>Payment Method</label>
                                            <PaymentMethodSelector
                                                providers={providers}
                                                selectedMethod={paymentMethod}
                                                onChange={setPaymentMethod}
                                            />
                                        </div>

                                        {paymentMethod === 'mpesa' && (
                                            <div className={styles.formGroup}>
                                                <label className={styles.label}>M-Pesa Number</label>
                                                <input
                                                    type="tel"
                                                    name="mpesaNumber"
                                                    value={formData.mpesaNumber}
                                                    onChange={handleInputChange}
                                                    onBlur={() => {
                                                        if (formData.mpesaNumber && !validateKenyanPhone(formData.mpesaNumber)) {
                                                            setFormErrors(prev => ({ ...prev, mpesaNumber: 'Valid M-Pesa number required (e.g. 0712345678)' }));
                                                        } else {
                                                            setFormErrors(prev => ({ ...prev, mpesaNumber: '' }));
                                                        }
                                                    }}
                                                    className={`${styles.input} ${formErrors.mpesaNumber ? styles.inputError : ''}`}
                                                    placeholder="+254 7..."
                                                />
                                                {formErrors.mpesaNumber && <span className={styles.errorText}>{formErrors.mpesaNumber}</span>}
                                                <p className={styles.helperText}>* An STK push will be sent to your phone</p>
                                            </div>
                                        )}
                                        
                                        {paymentMethod !== 'mpesa' && paymentMethod !== 'in-app' && (
                                            <p className={styles.helperText}>* You will be redirected to complete your payment via {paymentMethod}</p>
                                        )}
                                    </>
                                )}
                            </section>
                        )}

                        <div className={styles.footerActions}>
                            {paymentError && (
                                <div style={{ marginBottom: '1rem', padding: '12px 16px', borderRadius: '8px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)' }}>
                                    <p style={{ color: 'var(--color-interface-error)', fontSize: '14px', margin: '0 0 8px' }}>{paymentError}</p>
                                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                                        <button
                                            onClick={() => { setPaymentError(''); setPaymentStatus('idle'); setIsSubmitting(false); }}
                                            style={{ fontSize: '13px', padding: '6px 14px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.5)', background: 'transparent', color: 'var(--color-interface-error)', cursor: 'pointer' }}
                                        >
                                            Try Again
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setIsSupportModalOpen(true)}
                                            style={{ fontSize: '13px', padding: '6px 14px', borderRadius: '6px', border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', color: 'rgba(255,255,255,0.7)', cursor: 'pointer' }}
                                        >
                                            Contact Support
                                        </button>
                                    </div>
                                </div>
                            )}
                            {isLoading ? (
                                <Skeleton width="100%" height="56px" borderRadius="8px" />
                            ) : (
                                <button
                                    onClick={handlePayment}
                                    className={styles.payBtn}
                                    disabled={isSubmitting || items.length === 0}
                                >
                                    {isSubmitting ? 'Processing…' : (
                                        total === 0
                                            ? 'Confirm Reservation'
                                            : `Confirm & Pay ${formatMoney(total, currency)}`
                                    )}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </main>

            {/* ── Waiting for Payment Overlay ─────────────────────────── */}
            {paymentStatus === 'waiting' && (
                <div className={styles.overlay}>
                    <div className={styles.modal}>
                        <Spinner size={40} />
                        <h2 className={styles.waitingTitle}>Check your phone</h2>
                        <p className={styles.waitingText}>
                            A prompt has been sent to <strong>{formData.mpesaNumber}</strong>.<br />
                            Please enter your M-Pesa PIN to complete the purchase.
                        </p>
                        <p className={styles.helperText}>Waiting for confirmation...</p>
                        {realtimeDisrupted && (
                            <p style={{ fontSize: '13px', color: 'var(--color-interface-error)', margin: '0 0 8px', textAlign: 'center' }}>
                                Live status updates were interrupted. If you&apos;ve completed payment on your phone, tap the button below to confirm.
                            </p>
                        )}
                        {paymentError && (
                            <p style={{ fontSize: '13px', color: 'var(--color-interface-error)', margin: '0 0 8px', textAlign: 'center' }}>
                                {paymentError}
                            </p>
                        )}
                        <button
                            className={styles.primaryBtn}
                            disabled={manualConfirming}
                            onClick={handleManualConfirm}
                        >
                            {manualConfirming ? 'Checking...' : "I've completed payment"}
                        </button>
                        <button
                            className={styles.cancelBtn}
                            onClick={() => {
                                sessionStorage.removeItem('lynk-x-payment');
                                setPaymentStatus('idle');
                                setIsSubmitting(false);
                            }}
                        >
                            Cancel Payment
                        </button>
                    </div>
                </div>
            )}

            <CheckoutSupportModal
                isOpen={isSupportModalOpen}
                onClose={() => setIsSupportModalOpen(false)}
                checkoutId={currentCheckoutId}
                eventName={items[0]?.eventTitle}
                phone={formData.phone}
                paymentError={paymentError}
            />

            {alreadyClaimedEventId && (
                <div className={styles.overlay} onClick={() => setAlreadyClaimedEventId(null)}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <h2 className={styles.title}>
                            You have already claimed free tickets for this event.
                        </h2>
                        <div className={styles.body}>
                            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '14px', lineHeight: 1.6 }}>
                                Each user can claim free tickets only once per event. Head to the event forum to join the conversation, meet other attendees and get event updates.
                            </p>
                        </div>
                        <div className={styles.footer}>
                            <div className={styles.actions}>
                                <button
                                    className={styles.confirmBtn}
                                    onClick={async () => {
                                        const forumRef = alreadyClaimedForumRef;
                                        const targetEventId = alreadyClaimedEventId;
                                        setAlreadyClaimedEventId(null);
                                        setAlreadyClaimedForumRef(null);
                                        if (forumRef) {
                                            const email = formData.email.trim() || loadSavedCheckoutContact().email;
                                            const emailParam = email ? `?email=${encodeURIComponent(email)}` : '';
                                            window.location.href = `https://app.lynk-x.app/forum/${encodeURIComponent(forumRef)}${emailParam}`;
                                        } else {
                                            router.push(`/event/${targetEventId}`);
                                        }
                                    }}
                                >
                                    Go to Event Forum
                                </button>
                                <button
                                    className={styles.cancelBtn}
                                    onClick={() => setAlreadyClaimedEventId(null)}
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {alreadyClaimedItemIds && (
                <div className={styles.overlay} onClick={() => setAlreadyClaimedItemIds(null)}>
                    <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                        <h2 className={styles.title}>
                            You have already claimed a free ticket for one of these events.
                        </h2>
                        <div className={styles.body}>
                            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '14px', lineHeight: 1.6 }}>
                                Each user can claim free tickets only once per event. Remove it from your order to continue with the rest of your cart.
                            </p>
                        </div>
                        <div className={styles.footer}>
                            <div className={styles.actions}>
                                <button
                                    className={styles.confirmBtn}
                                    onClick={() => {
                                        alreadyClaimedItemIds.forEach(id => removeFromCart(id));
                                        setAlreadyClaimedItemIds(null);
                                    }}
                                >
                                    Remove and Continue
                                </button>
                                <button
                                    className={styles.cancelBtn}
                                    onClick={() => setAlreadyClaimedItemIds(null)}
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

/** Shared checkout page header — avoids duplication between empty-cart and full views. */
function CheckoutHeader() {
    return (
        <header className={styles.header}>
            <Link href="/" className={styles.backBtn}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M19 12H5M5 12L12 19M5 12L12 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </Link>
            <Link href="/" className={styles.logoContainer}>
                <Image src="/lynk-x_combined_logo.svg" alt="Lynk-X" width={200} height={60} className={styles.logo} priority />
            </Link>
            <div className={styles.securityIcon}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M7 11V7a5 5 0 0110 0v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </div>
        </header>
    );
}

export default TicketCheckoutView;
