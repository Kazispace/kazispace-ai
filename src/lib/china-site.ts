'use client';

/**
 * KAZI-1733 (kazispace-ui D70; Navigation, "The China site"): the China site does not offer the personal
 * radio. The China site is the web app on the China domain; `siteForRequest` decides it from the host,
 * as the homepage does. A preview host (Netlify, localhost) is the China site with `?site=cn`, which is
 * kept for the rest of the tab so navigating does not lose it.
 *
 * The answer is only known in the browser. Until then (the server render and hydration) this returns
 * null, and callers treat null as the China site: the radio is hidden until the host says it is
 * offered, so 电台 never flashes on the China site. On the international site the Radio destination
 * appears right after hydration.
 */
import { useSyncExternalStore } from 'react';

import { siteForRequest } from '@/lib/homepage-site';

export const PREVIEW_SITE_KEY = 'kazi.previewSite';

function readSite(): 'cn' | 'intl' {
  let param = new URLSearchParams(window.location.search).get('site');
  try {
    if (param === 'cn' || param === 'intl') window.sessionStorage.setItem(PREVIEW_SITE_KEY, param);
    else param = window.sessionStorage.getItem(PREVIEW_SITE_KEY);
  } catch {
    // No session storage: the URL's own parameter only.
  }
  return siteForRequest(window.location.host, param).site;
}

const noSubscription = () => () => undefined;

/** True on the China site, false on the international site, null until the browser has said. */
export function useChinaSite(): boolean | null {
  return useSyncExternalStore(
    noSubscription,
    () => readSite() === 'cn',
    () => null
  );
}

/**
 * The same answer outside React, for what runs in the browser after a tap or an effect (an API call). With no
 * window (the server) there is nothing to ask, and it says the international site.
 */
export function chinaSiteNow(): boolean {
  return typeof window !== 'undefined' && readSite() === 'cn';
}

/** Whether the personal radio is offered: only once the site is known to be the international one. */
export function radioOffered(chinaSite: boolean | null): boolean {
  return chinaSite === false;
}
