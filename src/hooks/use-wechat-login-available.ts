import { useEffect, useState } from 'react';
import { getWechatStatus } from '@/lib/wechat';

/**
 * KAZI-1626: whether to show the WeChat sign-in entry. `null` while unknown — callers must not
 * render (or hide) the entry before this resolves, so the button never flashes in then out.
 */
export function useWechatLoginAvailable(): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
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
