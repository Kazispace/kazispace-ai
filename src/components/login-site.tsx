'use client';

import { createContext, useContext, type ReactNode } from 'react';

import { useChinaSite } from '@/lib/china-site';

const ServerChinaSite = createContext(false);

/** The sign-in layout runs on the server for each request and knows the site; the page is a client component and does not. */
export function LoginSite({ china, children }: { china: boolean; children: ReactNode }) {
  return <ServerChinaSite.Provider value={china}>{children}</ServerChinaSite.Provider>;
}

/** Whether sign-in is on the China site, from the first server render; on a preview (`?site=cn`) once in the browser. */
export function useLoginChinaSite(): boolean {
  const server = useContext(ServerChinaSite);
  return useChinaSite() ?? server;
}
