/**
 * Checkout-specific error handling.
 *
 * Checkout talks to several backends in sequence (identity resolution,
 * ticket reservation, purchase RPCs, payment edge functions). When any of
 * them fails we want the shopper to see copy that explains *which step*
 * failed and what to do next — never a raw Postgres/PostgREST message such
 * as `record "new" has no field "last_seen_at"`.
 *
 * Usage:
 *   if (error) throw new CheckoutStepError(CHECKOUT_COPY.identity, error);
 *   ...
 *   catch (err) { setPaymentError(toCheckoutMessage(err)); }
 */

import { getErrorMessage, isUserFacingDbError, looksTechnical } from '@/utils/error';

/** Step-specific, user-facing fallback copy for each checkout stage. */
export const CHECKOUT_COPY = {
    identity: "We couldn't confirm your contact details. Please check your email and phone number and try again.",
    reservation: "We couldn't hold your tickets. They may have just sold out — please refresh and try again.",
    freePurchase: "We couldn't complete your free registration. Please try again.",
    paymentInit: "We couldn't start your payment. Please try again or choose a different payment method.",
    paymentUnreachable: 'Unable to reach the payment service. Please check your internet connection and try again.',
    paymentNotConfigured: 'Payment service is not configured. Please contact support.',
    generic: 'Something went wrong during checkout. Please try again.',
} as const;

/**
 * An error raised at a specific checkout step. Carries the step's friendly
 * copy plus the underlying cause (Supabase error, edge-function payload…)
 * for logging and for selectively surfacing hand-written DB messages.
 */
export class CheckoutStepError extends Error {
    /** The original error/payload that triggered this failure, kept for console diagnostics. */
    readonly underlying?: unknown;

    constructor(friendly: string, underlying?: unknown) {
        super(friendly);
        this.name = 'CheckoutStepError';
        this.underlying = underlying;
    }
}

/**
 * Normalizes a `supabase.functions.invoke` error.
 *
 * supabase-js reports *any* non-2xx edge-function response as a
 * `FunctionsHttpError` (with the `Response` on `.context`), so a validation
 * failure like `{ success: false, error: "A valid email…" }` with HTTP 400
 * would otherwise be mistaken for "can't reach the payment service". This
 * reads the JSON body for HTTP errors and only reports a true transport
 * failure for fetch/relay errors.
 *
 * @returns `transport: true` when the function could not be reached at all,
 *          `notFound: true` when the function isn't deployed, and the body's
 *          `error` string (if any) as `message`.
 */
export async function readFunctionError(
    funcError: unknown,
): Promise<{ transport: boolean; notFound: boolean; message?: string }> {
    const name = (funcError as { name?: string } | null)?.name ?? '';
    const rawMessage = (funcError as { message?: string } | null)?.message ?? '';
    const notFound = /not found/i.test(rawMessage) && /function/i.test(rawMessage);

    if (name === 'FunctionsHttpError') {
        const context = (funcError as { context?: Response }).context;
        let message: string | undefined;
        try {
            const body = context ? await context.clone().json() : null;
            message = typeof body?.error === 'string' ? body.error : undefined;
        } catch {
            // Non-JSON body — fall through with no message.
        }
        return { transport: false, notFound: context?.status === 404 || notFound, message };
    }
    return { transport: true, notFound };
}

/**
 * Converts any checkout failure into shopper-facing copy.
 *
 * - `CheckoutStepError`: shows the underlying message only when it is a
 *   hand-written, user-facing message (a PL/pgSQL `RAISE EXCEPTION`, or a
 *   short non-technical string from an edge function); otherwise shows the
 *   step's own friendly copy.
 * - Anything else: falls back to the shared `getErrorMessage` mapper, which
 *   already hides technical internals.
 */
export function toCheckoutMessage(err: unknown): string {
    if (err instanceof CheckoutStepError) {
        const cause = err.underlying;
        if (isUserFacingDbError(cause)) return getErrorMessage(cause);
        // Edge functions return `{ error: string }` payloads; surface them only
        // when they read like intentional user copy.
        if (typeof cause === 'string' && cause.length > 0 && cause.length < 160 && !looksTechnical(cause)) {
            return cause;
        }
        return err.message;
    }
    return getErrorMessage(err) || CHECKOUT_COPY.generic;
}
