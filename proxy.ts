import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { AUTH_UNAVAILABLE, isAuthOutage } from "@/lib/auth/outage";

/**
 * Refreshes the Supabase session and does an optimistic redirect for /admin.
 * Real authorization happens server-side in `requireAdmin()`.
 */
export async function proxy(request: NextRequest) {
  // Lets the admin layout enforce per-section permissions *before* any HTML is streamed (real 307, not a late redirect).
  request.headers.set("x-pathname", request.nextUrl.pathname);

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: { secure: process.env.NODE_ENV === "production", sameSite: "lax" },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data, error } = await supabase.auth.getUser();
  const { pathname } = request.nextUrl;

  // The sign-in service can't be reached: deny, but don't pretend the admin is signed out.
  if (isAuthOutage(error) && pathname !== "/admin/login") {
    return new NextResponse(AUTH_UNAVAILABLE, { status: 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  }

  if (!data.user && pathname !== "/admin/login") {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  if (data.user && pathname === "/admin/login") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/admin/:path*"],
};
