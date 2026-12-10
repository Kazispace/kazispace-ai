import { useEffect, useState } from 'react';
import { getWechatStatus, isWechatCallbackHost } from '@/lib/wechat';

/**
 * KAZI-1626: whether to show the WeChat sign-in entry. `null` while unknown — callers must not
 * render (or hide) the entry before this resolves, so the button never flashes in then out.
 *
 * Only queries the backend flag when the page is on WeChat's registered callback domain
 * (R1-1): elsewhere — the international site, a preview deploy, `localhost` — the entry can
 * never work regardless of the flag, so showing it would be misleading, and probing would be a
 * needless cross-service call. Resolves straight to `false` there, with no network call.
 */
export function useWechatLoginAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isWechatCallbackHost()) {
      setAvailable(false);
      return;
    }
    let cancelled = false;
    getWechatStatus().then((status) => {
      if (!cancelled) setAvailable(status.enabled);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return available;
}
