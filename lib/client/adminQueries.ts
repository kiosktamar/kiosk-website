'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminProductDTO,
  AdminProductResponse,
  AdminProductsResponse,
  AdminOrdersResponse,
  AdminToppingResponse,
  AdminUserSearchResponse,
  ChangeAdminPasswordRequest,
  CreateProductRequest,
  CreateToppingRequest,
  KioskStatusDTO,
  OkResponse,
  SetComboComponentsRequest,
  SetProductToppingsRequest,
  StatsResponse,
  UpdateKioskRequest,
  UpdateOrderStatusRequest,
  UpdateOrderStatusResponse,
  UpdateProductRequest,
  UpdateToppingRequest,
} from '@/lib/contracts/api';
import { POLL_ADMIN_ORDERS_MS } from '@/lib/contracts/limits';
import { api } from './api';
import { queryKeys } from './queryKeys';

export function useAdminOrders({ live }: { live: boolean }) {
  return useQuery<AdminOrdersResponse>({
    queryKey: queryKeys.adminOrders,
    queryFn: () => api.get<AdminOrdersResponse>('/api/admin/orders'),
    refetchInterval: live ? POLL_ADMIN_ORDERS_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });
}

export function useAdminProducts() {
  return useQuery<AdminProductsResponse>({
    queryKey: queryKeys.adminProducts,
    queryFn: () => api.get<AdminProductsResponse>('/api/admin/products'),
    refetchInterval: false,
    refetchOnWindowFocus: true,
  });
}

export function useAdminStats() {
  return useQuery<StatsResponse>({
    queryKey: queryKeys.adminStats,
    queryFn: () => api.get<StatsResponse>('/api/admin/stats'),
    refetchInterval: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
}

export function useUserSearch(phone: string | null) {
  return useQuery<AdminUserSearchResponse>({
    queryKey: queryKeys.adminUser(phone ?? ''),
    queryFn: () =>
      api.get<AdminUserSearchResponse>(`/api/admin/users?phone=${encodeURIComponent(phone!)}`),
    enabled: Boolean(phone),
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
}

export function useUpdateKiosk() {
  const queryClient = useQueryClient();
  return useMutation<KioskStatusDTO, unknown, UpdateKioskRequest>({
    mutationFn: (body) => api.patch<KioskStatusDTO>('/api/admin/kiosk', body),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.kioskStatus, data);
    },
  });
}

export function useChangeAdminPassword() {
  return useMutation<OkResponse, unknown, ChangeAdminPasswordRequest>({
    mutationFn: (body) => api.post<OkResponse>('/api/admin/password', body),
  });
}

export function useResetUserPassword() {
  return useMutation<OkResponse, unknown, number>({
    mutationFn: (userId) => api.post<OkResponse>(`/api/admin/users/${userId}/reset-password`),
  });
}

export function useUpdateUserActive() {
  const queryClient = useQueryClient();
  return useMutation<AdminUserSearchResponse, unknown, { id: number; isActive: boolean }>({
    mutationFn: ({ id, isActive }) =>
      api.patch<AdminUserSearchResponse>(`/api/admin/users/${id}`, { isActive }),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.adminUser(data.user.phone), data);
    },
  });
}

function upsertProductInCache(
  old: AdminProductsResponse | undefined,
  updated: AdminProductDTO,
): AdminProductsResponse | undefined {
  if (!old) return old;
  return {
    ...old,
    categories: old.categories.map((cat) => {
      if (cat.id !== updated.categoryId) return cat;
      const exists = cat.products.some((p) => p.id === updated.id);
      const products = exists
        ? cat.products.map((p) => (p.id === updated.id ? updated : p))
        : [...cat.products, updated];
      return { ...cat, products };
    }),
  };
}

function removeProductFromCache(
  old: AdminProductsResponse | undefined,
  productId: number,
): AdminProductsResponse | undefined {
  if (!old) return old;
  return {
    ...old,
    categories: old.categories.map((cat) => ({
      ...cat,
      products: cat.products.filter((p) => p.id !== productId),
    })),
  };
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation<AdminProductResponse, unknown, CreateProductRequest>({
    mutationFn: (body) => api.post<AdminProductResponse>('/api/admin/products', body),
    onSuccess: (data) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) =>
        upsertProductInCache(old, data.product),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts });
    },
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation<AdminProductResponse, unknown, { id: number; data: UpdateProductRequest }>({
    mutationFn: ({ id, data }) =>
      api.patch<AdminProductResponse>(`/api/admin/products/${id}`, data),
    onSuccess: (res, variables) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) =>
        variables.data.isArchived
          ? removeProductFromCache(old, variables.id)
          : upsertProductInCache(old, res.product),
      );
    },
  });
}

export function useSetProductToppings() {
  const queryClient = useQueryClient();
  return useMutation<
    AdminProductResponse,
    unknown,
    { id: number; data: SetProductToppingsRequest }
  >({
    mutationFn: ({ id, data }) =>
      api.put<AdminProductResponse>(`/api/admin/products/${id}/toppings`, data),
    onSuccess: (res) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) =>
        upsertProductInCache(old, res.product),
      );
    },
  });
}

export function useSetComboComponents() {
  const queryClient = useQueryClient();
  return useMutation<
    AdminProductResponse,
    unknown,
    { id: number; data: SetComboComponentsRequest }
  >({
    mutationFn: ({ id, data }) =>
      api.put<AdminProductResponse>(`/api/admin/products/${id}/combo`, data),
    onSuccess: (res) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) =>
        upsertProductInCache(old, res.product),
      );
    },
  });
}

export function useCreateTopping() {
  const queryClient = useQueryClient();
  return useMutation<AdminToppingResponse, unknown, CreateToppingRequest>({
    mutationFn: (body) => api.post<AdminToppingResponse>('/api/admin/toppings', body),
    onSuccess: (res) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) => {
        if (!old) return old;
        return { ...old, toppings: [...old.toppings, res.topping] };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts });
    },
  });
}

export function useUpdateTopping() {
  const queryClient = useQueryClient();
  return useMutation<AdminToppingResponse, unknown, { id: number; data: UpdateToppingRequest }>({
    mutationFn: ({ id, data }) =>
      api.patch<AdminToppingResponse>(`/api/admin/toppings/${id}`, data),
    onSuccess: (res) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) => {
        if (!old) return old;
        return {
          ...old,
          toppings: old.toppings.map((t) => (t.id === res.topping.id ? res.topping : t)),
        };
      });
    },
  });
}

export function useUpdateOrderStatus() {
  const queryClient = useQueryClient();
  return useMutation<
    UpdateOrderStatusResponse,
    unknown,
    { id: number; to: UpdateOrderStatusRequest['to'] }
  >({
    mutationFn: ({ id, to }) =>
      api.patch<UpdateOrderStatusResponse>(`/api/admin/orders/${id}/status`, { to }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrders });
    },
  });
}
