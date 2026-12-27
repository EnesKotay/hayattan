import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkRateLimit, getClientIdentifier } from "@/backend/security/rate-limit";

// Netlify runs this file as an edge function, which cannot load Prisma's native
// engine, so rate limit events go to the platform logs instead of the database.
function logRateLimit(identifier: string, limitType: string) {
  console.warn(`Rate limit exceeded: type=${limitType} identifier=${identifier}`);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Credentials are submitted to Auth.js, not to the visible login page.
  const isCredentialsLogin =
    pathname === "/api/auth/callback/credentials" && request.method === "POST";

  // Rate limit both the real credentials callback and password recovery forms.
  const isPasswordRecovery =
    request.method === "POST" &&
    (pathname === "/admin/giris/sifremi-unuttum" ||
      pathname === "/admin/giris/sifre-sifirla");

  if (isCredentialsLogin || isPasswordRecovery) {
    const identifier = getClientIdentifier(request);
    const rateLimit = await checkRateLimit(identifier, "login");

    if (!rateLimit.success) {
      logRateLimit(identifier, "login");

      return new NextResponse(
        JSON.stringify({
          error: rateLimit.blocked
            ? "Çok fazla başarısız giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin."
            : "Çok fazla istek. Lütfen bekleyip tekrar deneyin.",
        }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": String(Math.ceil((rateLimit.reset - Date.now()) / 1000)),
            "X-RateLimit-Limit": String(rateLimit.limit),
            "X-RateLimit-Remaining": String(rateLimit.remaining),
            "X-RateLimit-Reset": String(rateLimit.reset),
          },
        }
      );
    }

    // Add rate limit headers to successful requests
    const response = NextResponse.next();
    response.headers.set("X-RateLimit-Limit", String(rateLimit.limit));
    response.headers.set("X-RateLimit-Remaining", String(rateLimit.remaining));
    response.headers.set("X-RateLimit-Reset", String(rateLimit.reset));
    return response;
  }

  // Dashboard navigations generate several GET requests (RSC payloads,
  // prefetches, and assets). Counting those as admin attempts locks out a
  // legitimate editor during normal use. Login attempts are protected above;
  // only rate limit state-changing dashboard requests here.
  const isAdminWrite =
    pathname.startsWith("/admin") &&
    pathname !== "/admin/giris" &&
    !["GET", "HEAD", "OPTIONS"].includes(request.method);

  if (isAdminWrite) {
    const identifier = getClientIdentifier(request);
    const rateLimit = await checkRateLimit(identifier, "admin");

    if (!rateLimit.success) {
      logRateLimit(identifier, "admin");
      return new NextResponse("Too Many Requests", {
        status: 429,
        headers: {
          "Retry-After": String(
            Math.max(0, Math.ceil((rateLimit.reset - Date.now()) / 1000))
          ),
          "X-RateLimit-Limit": String(rateLimit.limit),
          "X-RateLimit-Remaining": String(rateLimit.remaining),
          "X-RateLimit-Reset": String(rateLimit.reset),
        },
      });
    }
  }

  // Rate limit for API endpoints
  if (pathname.startsWith("/api") && !isCredentialsLogin) {
    const identifier = getClientIdentifier(request);
    const rateLimit = await checkRateLimit(identifier, "api");

    if (!rateLimit.success) {
      logRateLimit(identifier, "api");
      return new NextResponse("Too Many Requests", { status: 429 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/:path*"],
};
