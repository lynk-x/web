"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { useCart } from "@/context/CartContext";

interface SavedPaymentSession {
    checkoutId?: string;
    provider?: string;
    purpose?: "ticket" | "subscription";
    eventId?: string;
    eventCreatedAt?: string;
    userId?: string;
    itemsCount?: number;
}

function PaystackCallbackContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const supabase = useMemo(() => createClient(), []);
    const { clearCart } = useCart();

    const [status, setStatus] = useState<"verifying" | "completed" | "failed">("verifying");
    const [message, setMessage] = useState("Confirming your Paystack payment...");
    const [purpose, setPurpose] = useState<"ticket" | "subscription">("ticket");

    useEffect(() => {
        const reference = searchParams.get("reference") || searchParams.get("trxref");
        const queryPurpose = searchParams.get("purpose") === "subscription" ? "subscription" : "ticket";

        let saved: SavedPaymentSession = {};
        try {
            const raw = sessionStorage.getItem("lynk-x-payment");
            if (raw) saved = JSON.parse(raw) as SavedPaymentSession;
        } catch {
            // ignore malformed sessionStorage
        }

        const effectivePurpose = saved.purpose || queryPurpose;
        setPurpose(effectivePurpose);

        if (!reference) {
            setStatus("failed");
            setMessage("Missing payment reference in callback URL.");
            return;
        }

        let cancelled = false;

        const verifyPayment = async (attempt = 0) => {
            try {
                const { data, error } = await supabase.functions.invoke("paystack-verify", {
                    body: { reference },
                });

                if (cancelled) return;
                if (error) throw new Error(error.message || "Payment verification failed");

                if (data?.status === "completed") {
                    sessionStorage.removeItem("lynk-x-payment");

                    if (effectivePurpose === "subscription") {
                        setStatus("completed");
                        setMessage("Your Lynk-X subscription is now active.");
                        return;
                    }

                    clearCart();
                    const params = new URLSearchParams({
                        order_ref: reference,
                        items: String(saved.itemsCount || 1),
                    });
                    if (saved.eventId) params.set("event_id", saved.eventId);
                    if (saved.eventCreatedAt) params.set("event_created_at", saved.eventCreatedAt);
                    if (saved.userId) params.set("user_id", saved.userId);

                    router.replace(`/checkout/confirmation?${params.toString()}`);
                    return;
                }

                if (data?.status === "failed") {
                    sessionStorage.removeItem("lynk-x-payment");
                    setStatus("failed");
                    setMessage("Payment was not completed. You can return to checkout to try again.");
                    return;
                }

                if (attempt < 4) {
                    setTimeout(() => {
                        if (!cancelled) verifyPayment(attempt + 1);
                    }, 2000);
                } else {
                    setStatus("failed");
                    setMessage("Payment is still pending confirmation. Check your email or retry checkout.");
                }
            } catch (err) {
                if (cancelled) return;
                setStatus("failed");
                setMessage(err instanceof Error ? err.message : "Failed to verify payment.");
            }
        };

        verifyPayment();
        return () => {
            cancelled = true;
        };
    }, [searchParams, supabase, router, clearCart]);

    return (
        <div style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "32px 16px" }}>
            <div style={{ maxWidth: 480, width: "100%", background: "#141414", border: "1px solid #2b2b2b", borderRadius: 16, padding: 32, textAlign: "center", color: "#fff" }}>
                {status === "verifying" && (
                    <>
                        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>Confirming Payment</h1>
                        <p style={{ color: "#bbb", fontSize: 15, lineHeight: 1.5 }}>{message}</p>
                    </>
                )}

                {status === "completed" && purpose === "subscription" && (
                    <>
                        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: "#20f928" }}>Subscription Active</h1>
                        <p style={{ color: "#ccc", fontSize: 15, lineHeight: 1.5, marginBottom: 24 }}>{message}</p>
                        <a
                            href="https://app.lynk-x.app/upgrade"
                            style={{ display: "inline-block", background: "#20f928", color: "#000", fontWeight: 700, padding: "12px 24px", borderRadius: 8, textDecoration: "none" }}
                        >
                            Open App
                        </a>
                    </>
                )}

                {status === "failed" && (
                    <>
                        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, color: "#ff5c5c" }}>Payment Incomplete</h1>
                        <p style={{ color: "#ccc", fontSize: 15, lineHeight: 1.5, marginBottom: 24 }}>{message}</p>
                        <Link
                            href={purpose === "subscription" ? "/checkout?type=subscription" : "/checkout"}
                            style={{ display: "inline-block", background: "#20f928", color: "#000", fontWeight: 700, padding: "12px 24px", borderRadius: 8, textDecoration: "none" }}
                        >
                            Return to Checkout
                        </Link>
                    </>
                )}
            </div>
        </div>
    );
}

export default function CheckoutCallbackPage() {
    return (
        <Suspense fallback={<div style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", color: "#ccc" }}>Loading payment status...</div>}>
            <PaystackCallbackContent />
        </Suspense>
    );
}
