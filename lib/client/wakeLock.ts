'use client';

import { useEffect, useRef, useState } from 'react';

interface WakeLockState {
  supported: boolean;
  active: boolean;
  failed: boolean;
}

type WakeLockListener = () => void;
const reacquireListeners = new Set<WakeLockListener>();

/**
 * Triggers any active `useWakeLock` hook to re-request the screen wake lock
 * (e.g., inside a user gesture like toggling sound).
 */
export function reacquireWakeLock(): void {
  reacquireListeners.forEach((fn) => fn());
}

export function useWakeLock(enabled: boolean): WakeLockState {
  const [state, setState] = useState<WakeLockState>({
    supported: true,
    active: false,
    failed: false,
  });
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelled = false;

    const releaseCurrent = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current) {
        try {
          await current.release();
        } catch {
          // Ignore release errors.
        }
      }
    };

    const requestLock = async () => {
      if (cancelled) return;
      if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
        setState({ supported: false, active: false, failed: true });
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
            if (!cancelled) {
              setState((prev) => ({ ...prev, active: false }));
            }
          }
        });
        setState({ supported: true, active: true, failed: false });
      } catch {
        if (!cancelled) {
          setState({ supported: true, active: false, failed: true });
        }
      }
    };

    void requestLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !sentinelRef.current) {
        void requestLock();
      }
    };

    const handleReacquire = () => {
      if (!sentinelRef.current) {
        void requestLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    reacquireListeners.add(handleReacquire);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reacquireListeners.delete(handleReacquire);
      void releaseCurrent();
    };
  }, [enabled]);

  if (!enabled) {
    return { supported: true, active: false, failed: false };
  }

  return state;
}
