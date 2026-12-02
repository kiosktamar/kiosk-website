import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';
import { writeJson } from './storage';

export const FLASH_STORAGE_KEY = 'kt_flash';

export function createAppQueryClient(): QueryClient {
  let client: QueryClient;

  const handleAuthError = (error: unknown) => {
    if (!(error instanceof ApiError)) return;
    if (error.code !== 'UNAUTHENTICATED' && error.code !== 'ACCOUNT_BLOCKED') return;
    if (typeof window === 'undefined' || window.location.pathname === '/') return;

    writeJson(FLASH_STORAGE_KEY, error.message, 'session');
    client.clear();
    // Full page navigation required by Run 6 on 401/403 session termination
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/');
  };

  client = new QueryClient({
    queryCache: new QueryCache({
      onError: handleAuthError,
    }),
    mutationCache: new MutationCache({
      onError: handleAuthError,
    }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 2;
        },
        refetchOnWindowFocus: true,
        refetchIntervalInBackground: false,
      },
      mutations: {
        retry: 0,
      },
    },
  });

  return client;
}
