import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import {
  CANONICAL_HOST,
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  STORAGE_KEYS,
  isSupportedLocale,
  type SupportedLocale,
} from "./lib/constants";
import { siteForRequest } from "./lib/homepage-site";
import { isRetiredAppPath } from "./lib/english-only";
import { topLevelHref } from "./lib/top-level-nav";
import { GUIDE_SEGMENT } from "./lib/guide";
import { listeningHref } from "./lib/fun-listening/routes";

const intlMiddleware = createMiddleware({
  locales: [...SUPPORTED_LOCALES],
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  // Pages and the sitemap name their own languages (lib/site-seo): this header listed every
  // locale on both sites, with http:// addresses.
  alternateLinks: false,
});

/** Apex → www (CDN also accelerates apex; keep one canonical host). */
const APEX_HOST = "kazispace.cn"; // pragma: allowlist secret

/**
 * KAZI-1171: `/english` and its sub-pages are gone; old links land in Studio.
 * next.config.js has the same redirect, but on the deployed host this middleware runs first
 * and sent signed-out visitors to the login page instead (UAT 14205). Redirecting here makes
 * it the same for everyone, on every host.
 */
export function removedEnglishRedirectPath(locale: string, path: string): string | null {
  return path === "/english" || path.startsWith("/english/")
    ? `/${locale}/clinic/hub`
    : null;
}

/**
 * KAZI-1564 (Owen: "简历保留只读、其余去考试"): job search, CVs and mock interviews are gone.
 * `/cv`, `/jobs`, `/interview` (and `/job-recommendations`, a path the server's next steps
 * used) and everything under them open Exam, for everyone, before the login gate.
 *
 * The one résumé link that still works is a Studio asset preview, read-only:
 * `/{locale}/workspace?asset={id}` (the server's `hub_preview_path`) →
 * `/{locale}/clinic/hub?asset={id}`. It is not under these paths.
 */
export function retiredCareerRedirectPath(locale: string, path: string): string | null {
  return isRetiredAppPath(path) ? topLevelHref(locale, "exam") : null;
}

/**
 * KAZI-1733, KAZI-1737 (kazispace-ui D70, D72 (4); Navigation, "The China site"): the China site does not
 * offer the personal radio. Every radio address opens Listening, as the tab bar does, before the login gate,
 * and the old address is replaced (a redirect), except Live Room's two screens: Live Room stays as Buddy
 * Dialogue, with its card on Scenes. No radio request is sent and no radio wording is shown on the way.
 * ❌ Former (D70): every radio address opened Exam. ❌ Former (KAZI-1733, D72 (4) until the release that adds
 * Listening): the blank coming-soon screen.
 */
export function chinaSiteRadioRedirectPath(locale: string, path: string): string | null {
  const inRadio = path === "/radio" || path.startsWith("/radio/");
  const live = path === "/radio/live" || path === "/radio/live/choose";
  return inRadio && !live ? listeningHref(locale) : null;
}

/**
 * KAZI-1245 (kazispace-ui D30): the public homepage at the locale root is the only
 * signed-out page; there is no guest chat, so `chat` is not public.
 * KAZI-1807 (Homepage 0.11, D87): and so are the China site's articles.
 */
const PUBLIC_PATH_SEGMENTS = new Set(["login", "tma", GUIDE_SEGMENT]);

function stripLocale(pathname: string): { locale: string; path: string } {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];
  if (isSupportedLocale(first)) {
    const rest = segments.slice(1);
    return {
      locale: first,
      path: rest.length ? `/${rest.join("/")}` : "/",
    };
  }
  return { locale: DEFAULT_LOCALE, path: pathname };
}

function isPublicPath(path: string): boolean {
  if (path === "/") return true;
  const segment = path.split("/").filter(Boolean)[0];
  return segment ? PUBLIC_PATH_SEGMENTS.has(segment) : false;
}

/** Explicit UI language pick (Header / Mine). Profile preference is not a manual choice. */
function resolveManualRouteLocale(request: NextRequest): SupportedLocale | null {
  const manualFlag =
    request.cookies.get(STORAGE_KEYS.LOCALE_MANUAL)?.value === "1";
  const preferred = request.cookies.get(STORAGE_KEYS.PREFERRED_LOCALE)?.value;
  if (manualFlag && preferred && isSupportedLocale(preferred)) {
    return preferred;
  }
  return null;
}

function resolveMiddlewareRouteLocale(request: NextRequest): SupportedLocale | null {
  const manual = resolveManualRouteLocale(request);
  if (manual) return manual;
  const profileLang = request.cookies.get(STORAGE_KEYS.PROFILE_LANGUAGE)?.value;
  if (profileLang && isSupportedLocale(profileLang)) {
    return profileLang;
  }
  return null;
}

/** What every page response carries (see the end of `middleware`). */
export const PAGE_CACHE_CONTROL = "private, no-cache, no-store, max-age=0, must-revalidate";

function noStoreRedirect(url: URL, status = 307): NextResponse {
  const res = NextResponse.redirect(url, status);
  // CDN has a 1-day path TTL on `/`; never cache the locale choice redirect.
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export default function middleware(request: NextRequest) {
  const host = (request.headers.get("host") || "")
    .split(":")[0]
    .toLowerCase();
  if (host === APEX_HOST) {
    const url = request.nextUrl.clone();
    url.protocol = "https:";
    url.host = CANONICAL_HOST;
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  const { pathname } = request.nextUrl;
  const { locale, path } = stripLocale(pathname);
  const siteParam = request.nextUrl.searchParams.get("site");

  const isCnSite = siteForRequest(host, siteParam).site === "cn";
  // Locale-root homepage after stripLocale (e.g. /zh, /en) — not /zh/login.
  const onCnHomepage = isCnSite && path === "/";

  // KAZI-1245: bare / on the China site opens in Chinese. Only an explicit language pick // pragma: allowlist secret
  // (kazi_locale_manual) may divert it — not profile language, Accept-Language, or NEXT_LOCALE.
  if (pathname === "/" && isCnSite) {
    const manual = resolveManualRouteLocale(request);
    const dest = manual ?? "zh";
    const url = new URL(`/${dest}`, request.url);
    url.search = request.nextUrl.search;
    return noStoreRedirect(url);
  }

  const englishRedirect = removedEnglishRedirectPath(locale, path);
  if (englishRedirect) {
    return NextResponse.redirect(new URL(englishRedirect, request.url), 307);
  }

  const radioRedirect = isCnSite ? chinaSiteRadioRedirectPath(locale, path) : null;
  if (radioRedirect) {
    const url = new URL(radioRedirect, request.url);
    // A preview host is the China site only with ?site=cn: keep it, so the screen it lands on is drawn as the China site.
    if (siteParam) url.searchParams.set("site", siteParam);
    return noStoreRedirect(url);
  }

  const careerRedirect = retiredCareerRedirectPath(locale, path);
  if (careerRedirect) {
    return NextResponse.redirect(new URL(careerRedirect, request.url), 307);
  }

  // KAZI-1807: the articles are in Chinese only. One address each, whatever language was picked; the site that has
  // none answers "not found" (the pages do).
  const onGuide = path === `/${GUIDE_SEGMENT}` || path.startsWith(`/${GUIDE_SEGMENT}/`);
  if (onGuide && isCnSite && !pathname.startsWith("/zh/")) {
    const url = new URL(`/zh${path}`, request.url);
    url.search = request.nextUrl.search;
    return noStoreRedirect(url, 308);
  }

  // On the China homepage, ignore kazi_profile_language so / → /zh is not undone on the
  // follow-up /zh request. Non-home paths (e.g. /zh/login) still follow profile language.
  const targetLocale = onCnHomepage
    ? resolveManualRouteLocale(request)
    : resolveMiddlewareRouteLocale(request);
  if (!onGuide && targetLocale && targetLocale !== locale) {
    const redirectUrl = new URL(
      `/${targetLocale}${path === "/" ? "" : path}`,
      request.url
    );
    redirectUrl.search = request.nextUrl.search;
    return onCnHomepage
      ? noStoreRedirect(redirectUrl)
      : NextResponse.redirect(redirectUrl);
  }

  if (!isPublicPath(path)) {
    const token = request.cookies.get(STORAGE_KEYS.AUTH_COOKIE)?.value;
    if (!token) {
      const loginUrl = new URL(`/${locale}/login`, request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  const res = intlMiddleware(request);
  // Pages must never be kept by a CDN. Next marks prerendered pages `s-maxage=31536000`,
  // and the China CDN keeps them across deploys: an old page then asks for script files the
  // new image no longer has, never starts, and its sign-in spinner turns for ever (Owen,
  // 2026-11-03, www.kazispace.cn). Script and style files keep their own long cache.
  res.headers.set("Cache-Control", PAGE_CACHE_CONTROL);
  return res;
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
