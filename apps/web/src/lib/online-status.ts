import { useEffect, useState } from 'react';

/**
 * Tracks the browser's network state.
 *
 * The shell previously displayed a hardcoded "development mode · sync is not
 * enabled yet" chip, which is a static string: it can never be wrong and can
 * never be right either. This hook reports the real connectivity state so the
 * indicator reflects reality.
 *
 * `navigator.onLine` only reports whether the browser believes it has a
 * network link; it does not prove the server is reachable. It is used here as
 * a connectivity hint, never as a claim about the backend.
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
