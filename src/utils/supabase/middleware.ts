import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
    const { pathname } = request.nextUrl
    const protectedRoutes = ['/dashboard', '/onboarding', '/setup-profile', '/account', '/ads']
    const isProtectedRoute = protectedRoutes.some(route => pathname.startsWith(route))
    const hasAuthCookie = request.cookies.getAll().some(cookie => cookie.name.startsWith('sb-'))

    // Fast-path anonymous requests on public pages (including crawlers) so we
    // skip creating an SSR Supabase client and calling getUser() on every hit.
    if (!isProtectedRoute && !hasAuthCookie) {
        return NextResponse.next({ request })
    }

    let supabaseResponse = NextResponse.next({ request })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
            cookies: {
                getAll() { return request.cookies.getAll() },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    supabaseResponse = NextResponse.next({ request })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        supabaseResponse.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    // IMPORTANT: Avoid writing any logic between createServerClient and
    // supabase.auth.getUser(). A simple mistake could make it very hard to debug
    // issues with users being randomly logged out.
    const { data: { user } } = await supabase.auth.getUser()

    // ── Protect authenticated routes ───────────────────────────────────────
    if (!user && isProtectedRoute) {
        const url = request.nextUrl.clone()
        url.pathname = '/login'
        // Forward the current path as ?next= so login() can redirect back.
        url.searchParams.set('next', pathname + request.nextUrl.search)
        return NextResponse.redirect(url)
    }

    // Email for a legacy account (pre-OTP-migration password/Google signup
    // missing it) is no longer force-gated here — every current signup path
    // (web /signup, PWA, Google OAuth) already guarantees email upfront, so
    // the remaining legacy population can add it voluntarily from /account
    // instead of hitting a mandatory full-page interstitial on every visit.

    // ── Profile setup guard ─────────────────────────────────────────────────
    // A brand-new sign-up must set up their profile (full_name) before doing
    // anything else — including creating a workspace — so this runs ahead of
    // the onboarding guard below and also covers /onboarding itself.
    if (user && (pathname.startsWith('/dashboard') || pathname.startsWith('/onboarding') || pathname.startsWith('/ads'))) {
        const { data: hasProfile, error } = await supabase.schema('api').rpc('user_has_complete_profile')

        if (error) {
            console.error('[Middleware] user_has_complete_profile RPC error:', error)
        }

        if (!error && !hasProfile) {
            const url = request.nextUrl.clone()
            url.pathname = '/setup-profile'
            return NextResponse.redirect(url)
        }
    }

    // ── Onboarding guard ────────────────────────────────────────────────────
    // A session with no account yet (e.g. signed up via login/OAuth, which
    // no longer auto-provisions an attendee account) must finish onboarding
    // before reaching the dashboard.
    if (user && (pathname.startsWith('/dashboard') || pathname.startsWith('/ads'))) {
        const { data: hasAccount, error } = await supabase.schema('api').rpc('user_has_any_account')

        if (error) {
            console.error('[Middleware] user_has_any_account RPC error:', error)
        }

        if (!error && !hasAccount) {
            const url = request.nextUrl.clone()
            url.pathname = '/onboarding'
            return NextResponse.redirect(url)
        }
    }

    // ── Admin route guard ──────────────────────────────────────────────────
    // Non-admin users attempting to access /dashboard/admin are redirected.
    // Full role verification happens in RLS — this just prevents the shell from rendering.
    if (user && pathname.startsWith('/dashboard/admin')) {
        const { data: isAdmin, error } = await supabase.schema('api').rpc('is_admin')

        if (error) {
            console.error('[Middleware] Admin RPC check error:', error)
        }

        if (!isAdmin) {
            const url = request.nextUrl.clone()
            url.pathname = '/dashboard'
            return NextResponse.redirect(url)
        }
    }

    // ── System Control Plane guard ─────────────────────────────────────────
    // Only global super_admins (country_code IS NULL) may access /dashboard/system.
    if (user && pathname.startsWith('/dashboard/system')) {
        const { data: isSuperAdmin, error } = await supabase.schema('api').rpc('is_super_admin')

        if (error) {
            console.error('[Middleware] Super Admin RPC check error:', error)
        }

        if (!isSuperAdmin) {
            const url = request.nextUrl.clone()
            url.pathname = '/dashboard'
            return NextResponse.redirect(url)
        }
    }

    return supabaseResponse
}
