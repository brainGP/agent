import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
export function useSession() {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const authenticated = useCallback((value) => {
    setUser(value);
    setError('');
  }, []);
  useEffect(() => {
    let disposed = false;
    api('/auth/session')
      .then((result) => {
        if (!disposed) setUser(result.user);
      })
      .catch((e) => {
        if (!disposed) setError(e.message);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    const expire = () => {
      setUser(null);
      window.google?.accounts?.id?.disableAutoSelect();
    };
    window.addEventListener('api:unauthorized', expire);
    return () => {
      disposed = true;
      window.removeEventListener('api:unauthorized', expire);
    };
  }, []);
  return { user, loading, error, authenticated, logout: () => setUser(null) };
}
