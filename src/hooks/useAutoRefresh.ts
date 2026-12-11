import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';

type Refresh = (background: boolean) => void | Promise<void>;

export function useAutoRefresh(
  refresh: Refresh,
  enabled = true,
  intervalMs = 15_000,
) {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useFocusEffect(useCallback(() => {
    if (!enabled) return undefined;
    let active = true;
    let inFlight = false;
    const isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
    const run = (background: boolean) => {
      if (!active || inFlight || !isVisible()) return;
      inFlight = true;
      void Promise.resolve()
        .then(() => refreshRef.current(background))
        .catch((error: unknown) => {
          console.error('Automatic data refresh failed.', error);
        })
        .finally(() => {
          inFlight = false;
        });
    };
    const refreshWhenVisible = () => run(true);

    run(false);
    const timer = setInterval(refreshWhenVisible, intervalMs);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', refreshWhenVisible);
    }

    return () => {
      active = false;
      clearInterval(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', refreshWhenVisible);
      }
    };
  }, [enabled, intervalMs]));
}
