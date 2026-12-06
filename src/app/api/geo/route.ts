import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Returns the visitor's ISO-3166-1 alpha-2 country code from Vercel's
 * `x-vercel-ip-country` edge header, or `null` when unavailable (e.g. local dev).
 */
export async function GET(request: NextRequest) {
    const raw = request.headers.get('x-vercel-ip-country');
    const country = raw ? raw.trim().toUpperCase() : null;
    return NextResponse.json(
        { country: country && /^[A-Z]{2}$/.test(country) ? country : null },
        { headers: { 'Cache-Control': 'no-store' } }
    );
}
