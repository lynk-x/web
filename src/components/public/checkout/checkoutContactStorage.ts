const CHECKOUT_CONTACT_KEY = 'lynk_checkout_contact';

export interface SavedCheckoutContact {
    email: string;
    phone: string;
}

/**
 * Loads previously submitted checkout contact details (email and phone) from
 * `localStorage`, returning empty strings if unavailable or malformed.
 */
export function loadSavedCheckoutContact(): SavedCheckoutContact {
    if (typeof window === 'undefined') return { email: '', phone: '' };
    try {
        const raw = window.localStorage.getItem(CHECKOUT_CONTACT_KEY);
        if (!raw) return { email: '', phone: '' };
        const parsed = JSON.parse(raw) as Partial<SavedCheckoutContact>;
        return {
            email: typeof parsed.email === 'string' ? parsed.email : '',
            phone: typeof parsed.phone === 'string' ? parsed.phone : '',
        };
    } catch {
        return { email: '', phone: '' };
    }
}

/**
 * Persists validated checkout contact details (email and phone) to
 * `localStorage` for pre-filling future checkouts.
 */
export function saveCheckoutContact(contact: SavedCheckoutContact): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(
            CHECKOUT_CONTACT_KEY,
            JSON.stringify({
                email: contact.email.trim(),
                phone: contact.phone.trim(),
            }),
        );
    } catch {
        // Non-fatal: ignore storage quota or privacy-mode errors.
    }
}
