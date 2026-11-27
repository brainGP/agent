import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';

export function useRoute() {
  const path = usePathname();
  const router = useRouter();
  const navigate = useCallback(
    (next, replace = false) => {
      router[replace ? 'replace' : 'push'](next, { scroll: false });
    },
    [router],
  );
  return { path, navigate };
}
