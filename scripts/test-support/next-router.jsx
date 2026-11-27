import { useCallback, useEffect, useMemo, useState } from 'react';
export function usePathname() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const pop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  return path;
}
export function useRouter() {
  const push = useCallback((path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new Event('popstate'));
  }, []);
  const replace = useCallback((path) => {
    window.history.replaceState({}, '', path);
    window.dispatchEvent(new Event('popstate'));
  }, []);
  return useMemo(() => ({ push, replace }), [push, replace]);
}
