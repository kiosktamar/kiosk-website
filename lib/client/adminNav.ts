'use client';

import { useAdminOrders } from './adminQueries';

export interface AdminNavState {
  pendingCount: number;
}

export function useAdminNavState(): AdminNavState {
  const { data } = useAdminOrders({ live: false });
  const pendingCount =
    data?.orders.reduce((count, order) => (order.status === 'PENDING' ? count + 1 : count), 0) ?? 0;
  return { pendingCount };
}
