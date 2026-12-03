'use client';

import { useEffect } from 'react';
import { useCart } from './cart';
import { installAudioUnlock } from './sound';
import { useMyOrders } from './studentQueries';

export interface StudentNavState {
  cartUnits: number;
  hasReadyOrder: boolean;
}

export function useStudentNavState(): StudentNavState {
  const { units } = useCart();
  const { data } = useMyOrders({ live: false });

  useEffect(() => {
    return installAudioUnlock();
  }, []);

  const hasReadyOrder = Boolean(data?.open.some((order) => order.status === 'READY'));

  return {
    cartUnits: units,
    hasReadyOrder,
  };
}
