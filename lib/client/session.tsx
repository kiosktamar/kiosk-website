'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { UserDTO } from '@/lib/contracts/api';

const SessionContext = createContext<UserDTO | null>(null);

export function SessionProvider({ user, children }: { user: UserDTO; children: ReactNode }) {
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}

export function useSessionUser(): UserDTO {
  const user = useContext(SessionContext);
  if (!user) {
    throw new Error('useSessionUser must be used within SessionProvider');
  }
  return user;
}
