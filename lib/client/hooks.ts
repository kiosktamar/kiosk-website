'use client';

import { useQuery } from '@tanstack/react-query';
import type { KioskStatusDTO, MeResponse } from '@/lib/contracts/api';
import { POLL_KIOSK_STATUS_MS } from '@/lib/contracts/limits';
import { api } from './api';
import { queryKeys } from './queryKeys';

export function useKioskStatus() {
  return useQuery<KioskStatusDTO>({
    queryKey: queryKeys.kioskStatus,
    queryFn: () => api.get<KioskStatusDTO>('/api/kiosk/status'),
    refetchInterval: POLL_KIOSK_STATUS_MS,
    refetchOnWindowFocus: true,
  });
}

export function useSessionKeepAlive() {
  return useQuery<MeResponse>({
    queryKey: queryKeys.me,
    queryFn: () => api.get<MeResponse>('/api/auth/me'),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}
