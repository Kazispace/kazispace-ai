'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAccountSummary, getPlans } from '@/lib/api-client';
import type { AccountSummary, PlansResponse } from '@/lib/billing/checkout';
import { useAuthStore } from '@/lib/store';

/** `GET billing/plans`: the plans, in the server's order, and the payment methods it offers. */
export function usePlans() {
  const [data, setData] = useState<PlansResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const res = await getPlans();
    if (res.success && res.data) setData(res.data);
    else setFailed(true);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, loading, failed, reload: load };
}

/** `GET billing/summary`: the balance, the current subscription and a paid next period. Read once, on demand. */
export function useAccountSummary(enabled = true) {
  const isLoggedIn = useAuthStore((s) => s.isLoggedIn);
  const [data, setData] = useState<AccountSummary | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const res = await getAccountSummary();
    if (res.success && res.data) {
      setData(res.data);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (enabled && isLoggedIn) void load();
  }, [enabled, isLoggedIn, load]);

  return { data, failed, reload: load };
}
