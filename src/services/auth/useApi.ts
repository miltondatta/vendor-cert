import { useCallback, useEffect, useRef, useState } from 'react';
import { useRealAuth } from './AuthProvider';
import { apiGet } from './apiClient';

/**
 * Reads one backend resource. The last good data stays while reloading; an
 * answer that arrives after a newer request is ignored; and a renewed
 * access token does not cause a reload. `null` reads nothing.
 */
export function useApi<T>(path: string | null) {
  const { user } = useRealAuth();
  const token = useRef<string>();
  token.current = user?.access_token;
  const latest = useRef(0);
  const [state, setState] = useState<{ path: string | null; data: T | null; error: Error | null; loading: boolean }>({ path, data: null, error: null, loading: true });

  const reload = useCallback(async () => {
    const mine = (latest.current += 1);
    if (!path || !token.current) return;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await apiGet<T>(path, token.current);
      if (mine === latest.current) setState({ path, data, error: null, loading: false });
    } catch (e) {
      if (mine === latest.current) setState((s) => ({ ...s, path, error: e instanceof Error ? e : new Error('The request failed.'), loading: false }));
    }
  }, [path]);
  useEffect(() => { void reload(); return () => { latest.current += 1; }; }, [reload]);

  return { data: state.data, error: state.error, loading: state.loading, reload };
}
