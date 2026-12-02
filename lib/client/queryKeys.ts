export const queryKeys = {
  kioskStatus: ['kiosk-status'] as const,
  me: ['me'] as const,
  menu: ['menu'] as const,
  myOrders: ['my-orders'] as const,
  adminOrders: ['admin', 'orders'] as const,
  adminProducts: ['admin', 'products'] as const,
  adminStats: ['admin', 'stats'] as const,
  adminUser: (phone: string) => ['admin', 'user', phone] as const,
};
