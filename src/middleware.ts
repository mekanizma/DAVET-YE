import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, localeFromPath, type Locale } from "@/i18n/locale";
import { requestOrigin } from "@/lib/publicOrigin";
import { isDesignStart, isEtsyPage, safeReturnPath } from "@/lib/returnTo";
import { supabaseConfigured } from "@/lib/supabase/env";

function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => {
    to.cookies.set(cookie.name, cookie.value);
  });
  return to;
}

function localeHeaders(req: NextRequest) {
  const fromPath = localeFromPath(req.nextUrl.pathname);
  const cookie = req.cookies.get(LOCALE_COOKIE)?.value;
  const locale: Locale = fromPath ?? (cookie === "en" ? "en" : "tr");
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-locale", locale);
  return { locale, fromPath, requestHeaders };
}

function rememberLocale(res: NextResponse, locale: Locale, fromPath: Locale | null) {
  if (!fromPath) return res;
  res.cookies.set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

const PUBLIC_HOST = "davetanisi.com";

function requestHosts(req: NextRequest) {
  return [req.headers.get("x-forwarded-host"), req.headers.get("host")]
    .flatMap((value) => (value ?? "").split(","))
    .map((part) => part.trim().split(":")[0]?.toLowerCase() ?? "")
    .filter(Boolean);
}

function redirectToCanonical(req: NextRequest) {
  const hosts = requestHosts(req);
  // Cloudflare already 301s www to the apex. Sending the apex back to www loops.
  if (hosts.some((host) => host === PUBLIC_HOST || host === `www.${PUBLIC_HOST}` || host === "localhost" || host === "127.0.0.1")) {
    return null;
  }
  const internal = hosts.some((host) => host === "0.0.0.0" || host === "::" || host.endsWith(".onrender.com"));
  if (!internal) return null;
  const url = req.nextUrl.clone();
  url.protocol = "https:";
  url.hostname = PUBLIC_HOST;
  url.port = "";
  return NextResponse.redirect(url, 308);
}

function redirectEtsyEnglish(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname !== "/tr/etsy" && !pathname.startsWith("/tr/etsy/")) return null;
  const url = req.nextUrl.clone();
  url.pathname = `/en${pathname.slice(3)}`;
  return NextResponse.redirect(url, 307);
}

type AuthClient = { auth: { getClaims: () => Promise<{ data: { claims: { sub?: unknown } } | null }> } };

/** Signed-in user id from a verified session JWT, or null. */
async function claimedUser(supabase: AuthClient): Promise<{ id: string } | null> {
  try {
    const { data } = await supabase.auth.getClaims();
    const sub = data?.claims?.sub;
    return typeof sub === "string" && sub ? { id: sub } : null;
  } catch {
    return null;
  }
}

/** Confirmed admin role per user, kept for a minute so each admin request does not re-read dv_profiles. */
const ROLE_TTL_MS = 60_000;
const roleCache = new Map<string, { admin: boolean; at: number }>();

async function isAdminRole(userId: string, load: () => Promise<boolean | null>): Promise<boolean> {
  const now = Date.now();
  const hit = roleCache.get(userId);
  if (hit && now - hit.at < ROLE_TTL_MS) return hit.admin;
  const admin = await load();
  if (!admin) return false; // not admin or read failed: deny, and do not remember it
  // Only a confirmed admin is remembered, so a fresh promotion is never held back.
  if (roleCache.size > 500) roleCache.clear();
  roleCache.set(userId, { admin, at: now });
  return true;
}

export async function middleware(req: NextRequest) {
  const etsyEnglish = redirectEtsyEnglish(req);
  if (etsyEnglish) return etsyEnglish;
  const canonical = redirectToCanonical(req);
  if (canonical) return canonical;
  const { pathname } = req.nextUrl;
  const { locale, fromPath, requestHeaders } = localeHeaders(req);
  requestHeaders.set("x-pathname", pathname);
  const pass = () => rememberLocale(NextResponse.next({ request: { headers: requestHeaders } }), locale, fromPath);
  const adminPage = pathname === "/yonetim" || pathname.startsWith("/yonetim/");
  const adminApi = pathname.startsWith("/api/yonetim");
  const panel = pathname === "/panel" || pathname.startsWith("/panel/");
  const design = isDesignStart(pathname);
  const etsyPage = isEtsyPage(pathname);
  if (!adminPage && !adminApi && !panel && !design && !etsyPage) return pass();

  let supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
  const openAdmin = pathname === "/yonetim/giris" || pathname === "/api/yonetim/giris" || pathname === "/api/yonetim/cikis";
  const openPanel =
    pathname === "/panel/giris" ||
    pathname === "/panel/kayit" ||
    pathname === "/panel/sifremi-unuttum" ||
    pathname === "/panel/sifre-yenile";
  // Code entry, studio, and print live under /etsy and check the code cookie themselves.
  if (etsyPage) return rememberLocale(supabaseResponse, locale, fromPath);

  if (!supabaseConfigured()) {
    if (openAdmin || openPanel) return rememberLocale(supabaseResponse, locale, fromPath);
    if (adminApi) return NextResponse.json({ error: "Giriş gerekli." }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = adminPage ? "/yonetim/giris" : "/panel/giris";
    url.search = "";
    if (!adminPage) url.searchParams.set("next", `${pathname}${req.nextUrl.search}`);
    return NextResponse.redirect(url);
  }

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
      },
    },
  });

  const adminArea = adminPage || adminApi;
  // Admin requests verify the session JWT locally (getClaims + cached signing keys) instead of a
  // round trip to Supabase Auth on every page and API call. Customer pages keep getUser.
  const user = adminArea ? await claimedUser(supabase) : (await supabase.auth.getUser()).data.user;
  let admin = false;
  if (user && adminArea) {
    admin = await isAdminRole(user.id, async () => {
      const { data, error } = await supabase.from("dv_profiles").select("role").eq("id", user.id).maybeSingle();
      return error ? null : data?.role === "admin";
    });
  }

  if (adminPage || adminApi) {
    if (openAdmin) {
      if (admin && pathname === "/yonetim/giris") {
        const url = req.nextUrl.clone();
        url.pathname = "/yonetim";
        url.search = "";
        return copyCookies(supabaseResponse, NextResponse.redirect(url));
      }
      return rememberLocale(supabaseResponse, locale, fromPath);
    }
    if (admin) return rememberLocale(supabaseResponse, locale, fromPath);
    if (adminApi) return copyCookies(supabaseResponse, NextResponse.json({ error: "Giriş gerekli." }, { status: 401 }));
    const url = req.nextUrl.clone();
    url.pathname = "/yonetim/giris";
    url.searchParams.set("next", pathname);
    return copyCookies(supabaseResponse, NextResponse.redirect(url));
  }

  if (openPanel) {
    if (user && (pathname === "/panel/giris" || pathname === "/panel/kayit")) {
      const dest = new URL(safeReturnPath(req.nextUrl.searchParams.get("next")), requestOrigin(req.headers));
      return copyCookies(supabaseResponse, NextResponse.redirect(dest));
    }
    return rememberLocale(supabaseResponse, locale, fromPath);
  }

  if (user) return rememberLocale(supabaseResponse, locale, fromPath);
  const url = req.nextUrl.clone();
  url.pathname = "/panel/giris";
  url.search = "";
  url.searchParams.set("next", `${pathname}${req.nextUrl.search}`);
  return copyCookies(supabaseResponse, NextResponse.redirect(url));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon|icon-|apple-touch|img/|fonts/|media/|api/).*)",
    "/api/yonetim/:path*",
    "/api/siparis",
    "/api/siparis/:path*",
    "/api/hesap",
  ],
};
