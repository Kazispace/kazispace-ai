'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelOrder, getOrder } from '@/lib/api-client';
import {
  isFinal,
  orderState,
  pollDelayMs,
  shouldKeepPolling,
  type OrderOut,
  type OrderState,
} from '@/lib/billing/checkout';

/**
 * KAZI-1650 — one order, kept current (kazispace-ui plans-and-checkout, "Waiting for the result").
 *
 * Asks `GET billing/orders/{id}` every 2 s for the first 30 s, then every 3 s; at once when the tab becomes visible
 * and not while it is hidden; until a final state or 2 minutes past the order's expiry. Offline: waits, and asks again
 * when the connection returns. The server's answer decides the state; nothing here guesses "paid".
 */
export function useOrder(orderId: string) {
  const [order, setOrder] = useState<OrderOut | null>(null);
  const [state, setState] = useState<OrderState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [offline, setOffline] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const inFlight = useRef(false);
  const stateRef = useRef<OrderState | null>(null);
  const orderRef = useRef<OrderOut | null>(null);
  const started = useRef<number>(Date.now());

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const tick = useCallback(async () => {
    if (!alive.current || inFlight.current) return;
    clear();
    inFlight.current = true;
    const res = await getOrder(orderId);
    inFlight.current = false;
    if (!alive.current) return;
    if (res.success && res.data) {
      const next = res.data;
      const nextState = orderState(next);
      orderRef.current = next;
      stateRef.current = nextState;
      setOrder(next);
      setState(nextState);
      setLoadFailed(false);
      setOffline(false);
    } else if (res.status === 404) {
      setNotFound(true);
      return;
    } else if (res.errorCode === 'NETWORK_ERROR') {
      setOffline(typeof navigator !== 'undefined' ? !navigator.onLine : false);
      if (!orderRef.current) setLoadFailed(true);
    } else if (!orderRef.current) {
      setLoadFailed(true);
    }
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const schedule = useCallback(() => {
    clear();
    if (!alive.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return; // resumes on visible
    const cur = stateRef.current;
    const o = orderRef.current;
    if (cur && o && !shouldKeepPolling(cur, o, Date.now())) return;
    if (cur && isFinal(cur)) return;
    timer.current = setTimeout(() => void tick(), pollDelayMs(Date.now() - started.current));
  }, [tick]);

  useEffect(() => {
    alive.current = true;
    started.current = Date.now();
    setStartedAt(started.current);
    void tick();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        const cur = stateRef.current;
        if (!cur || !isFinal(cur)) void tick();
      } else {
        clear();
      }
    };
    const onOnline = () => {
      setOffline(false);
      void tick();
    };
    const onOffline = () => setOffline(true);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      alive.current = false;
      clear();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [orderId, tick]);

  /** Cancel an unpaid order. Whatever the server answers is the state to show (a paid order comes back as paid). */
  const cancel = useCallback(async (): Promise<'cancelled' | 'moved_on' | 'failed'> => {
    setCancelling(true);
    const res = await cancelOrder(orderId);
    if (!alive.current) return 'failed';
    setCancelling(false);
    if (!(res.success && res.data)) return 'failed';
    const next = res.data;
    const nextState = orderState(next);
    orderRef.current = next;
    stateRef.current = nextState;
    setOrder(next);
    setState(nextState);
    return nextState === 'cancelled' ? 'cancelled' : 'moved_on';
  }, [orderId]);

  return { order, state, loadFailed, notFound, offline, cancelling, cancel, startedAt, refresh: tick };
}
