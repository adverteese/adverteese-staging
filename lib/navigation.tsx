'use client';

import type { ComponentProps, ReactNode } from 'react';
import LinkComponent from 'next/link';
import {
  usePathname,
  useRouter,
  useSearchParams as useNextSearchParams,
  useParams as useNextParams,
} from 'next/navigation';
import { useCallback, useEffect } from 'react';

export type NavigateOptions = {
  replace?: boolean;
  state?: unknown;
};

export type To = string;

export type LinkProps = Omit<ComponentProps<typeof LinkComponent>, 'href'> & {
  to: To;
};

export function Link({ to, ...props }: LinkProps) {
  return <LinkComponent href={to} {...props} />;
}

export function useNavigate() {
  const router = useRouter();

  return useCallback((to: To | number, options?: NavigateOptions) => {
    if (typeof to === 'number') {
      if (typeof window !== 'undefined') {
        window.history.go(to);
      }
      return;
    }

    if (options?.replace) {
      router.replace(to);
      return;
    }

    router.push(to);
  }, [router]);
}

export function useLocation() {
  const pathname = usePathname();
  const search = typeof window !== 'undefined' ? window.location.search : '';

  return {
    pathname,
    search,
    hash: typeof window !== 'undefined' ? window.location.hash : '',
    state: null,
    key: pathname,
  };
}

export function useParams<T extends Record<string, string>>() {
  return useNextParams<T>();
}

export function useSearchParams() {
  const params = useNextSearchParams();
  const setParams = () => {
    // no-op compatibility API for previous react-router usage
  };
  return [params, setParams] as const;
}

// Legacy compatibility exports used by old files that are no longer runtime entrypoints.
export const BrowserRouter = ({ children }: { children: ReactNode }) => <>{children}</>;
export const Routes = ({ children }: { children: ReactNode }) => <>{children}</>;
export const Route = ({ element }: { element: ReactNode }) => <>{element}</>;
export const Outlet = () => null;

export function Navigate({ to, replace }: { to: string; replace?: boolean }) {
  const navigate = useNavigate();

  useEffect(() => {
    navigate(to, { replace });
  }, [navigate, replace, to]);

  return null;
}
