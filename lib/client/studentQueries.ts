'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ChangePasswordRequest,
  CreateOrderRequest,
  CreateOrderResponse,
  MenuResponse,
  MeResponse,
  MyOrdersResponse,
  OkResponse,
  UpdateAccountRequest,
} from '@/lib/contracts/api';
import { POLL_MENU_MS, POLL_MY_ORDERS_MS } from '@/lib/contracts/limits';
import { api } from './api';
import { queryKeys } from './queryKeys';

function hasOpen(data: MyOrdersResponse | undefined): boolean {
  return (data?.open?.length ?? 0) > 0;
}

export function useMenu() {
  return useQuery<MenuResponse>({
    queryKey: queryKeys.menu,
    queryFn: () => api.get<MenuResponse>('/api/menu'),
    refetchInterval: POLL_MENU_MS,
    refetchOnMount: 'always',
    refetchIntervalInBackground: false,
  });
}

export function useMyOrders({ live }: { live: boolean }) {
  return useQuery<MyOrdersResponse>({
    queryKey: queryKeys.myOrders,
    queryFn: () => api.get<MyOrdersResponse>('/api/orders/mine'),
    refetchInterval: live
      ? (query) => (hasOpen(query.state.data) ? POLL_MY_ORDERS_MS : false)
      : false,
    refetchIntervalInBackground: false,
  });
}

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation<CreateOrderResponse, unknown, CreateOrderRequest>({
    mutationFn: (body) => api.post<CreateOrderResponse>('/api/orders', body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myOrders });
    },
  });
}

export function useUpdateName() {
  const queryClient = useQueryClient();
  return useMutation<MeResponse, unknown, UpdateAccountRequest>({
    mutationFn: (body) => api.patch<MeResponse>('/api/account', body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

export function useChangePassword() {
  return useMutation<OkResponse, unknown, ChangePasswordRequest>({
    mutationFn: (body) => api.post<OkResponse>('/api/account/password', body),
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation<OkResponse, unknown, void>({
    mutationFn: () => api.post<OkResponse>('/api/auth/logout'),
    onSuccess: () => {
      queryClient.clear();
    },
  });
}
