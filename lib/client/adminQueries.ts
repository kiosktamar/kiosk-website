'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminCategoryResponse,
  AdminProductDTO,
  AdminProductResponse,
  AdminProductsResponse,
  AdminOrdersResponse,
  AdminToppingResponse,
  AdminUserSearchResponse,
  ChangeAdminPasswordRequest,
  CreateCategoryRequest,
  CreateProductRequest,
  CreateToppingRequest,
  KioskStatusDTO,
  MenuDraftResponse,
  OkResponse,
  SalesReportQuery,
  SalesReportResponse,
  SetComboComponentsRequest,
  SetProductToppingsRequest,
  StatsResponse,
  UpdateCategoryRequest,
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

function salesReportParams(query: SalesReportQuery): URLSearchParams {
  const params = new URLSearchParams({ days: String(query.days), sort: query.sort });
  if (query.categoryId !== undefined) params.set('categoryId', String(query.categoryId));
  if (query.search) params.set('search', query.search);
  return params;
}

/** Address of the same report as a downloadable file. */
export function salesReportFileUrl(query: SalesReportQuery): string {
  return `/api/admin/stats/sales/export?${salesReportParams(query)}`;
}

export function useSalesReport(query: SalesReportQuery) {
  return useQuery<SalesReportResponse>({
    queryKey: queryKeys.adminSalesReport(query),
    queryFn: () => api.get<SalesReportResponse>(`/api/admin/stats/sales?${salesReportParams(query)}`),
    placeholderData: keepPreviousData,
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
    onSuccess: (res) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) =>
        upsertProductInCache(old, res.product),
      );
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation<OkResponse, unknown, number>({
    mutationFn: (id) => api.delete<OkResponse>(`/api/admin/products/${id}`),
    onSuccess: (_res, id) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) =>
        removeProductFromCache(old, id),
      );
    },
  });
}

// A category change can also change its products, so these reload the list before they finish.
export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation<AdminCategoryResponse, unknown, CreateCategoryRequest>({
    mutationFn: (body) => api.post<AdminCategoryResponse>('/api/admin/categories', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts }),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation<AdminCategoryResponse, unknown, { id: number; data: UpdateCategoryRequest }>({
    mutationFn: ({ id, data }) =>
      api.patch<AdminCategoryResponse>(`/api/admin/categories/${id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts }),
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation<OkResponse, unknown, number>({
    mutationFn: (id) => api.delete<OkResponse>(`/api/admin/categories/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.adminProducts }),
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

export function useDeleteTopping() {
  const queryClient = useQueryClient();
  return useMutation<OkResponse, unknown, number>({
    mutationFn: (id) => api.delete<OkResponse>(`/api/admin/toppings/${id}`),
    onSuccess: (_res, id) => {
      queryClient.setQueryData<AdminProductsResponse>(queryKeys.adminProducts, (old) => {
        if (!old) return old;
        return {
          categories: old.categories.map((cat) => ({
            ...cat,
            products: cat.products.map((p) => ({
              ...p,
              toppingIds: p.toppingIds.filter((toppingId) => toppingId !== id),
            })),
          })),
          toppings: old.toppings.filter((t) => t.id !== id),
        };
      });
    },
  });
}

export function useMenuDraft() {
  return useMutation<MenuDraftResponse, unknown, string>({
    mutationFn: (text) => api.post<MenuDraftResponse>('/api/admin/products/draft', { text }),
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
