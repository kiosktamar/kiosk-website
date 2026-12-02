'use client';

export interface AdminNavState {
  pendingCount: number;
}

export function useAdminNavState(): AdminNavState {
  return { pendingCount: 0 };
}
