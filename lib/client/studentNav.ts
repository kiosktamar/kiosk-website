'use client';

export interface StudentNavState {
  cartUnits: number;
  hasReadyOrder: boolean;
}

export function useStudentNavState(): StudentNavState {
  return { cartUnits: 0, hasReadyOrder: false };
}
