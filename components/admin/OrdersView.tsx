'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
  Switch,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useAdminOrders, useUpdateOrderStatus } from '@/lib/client/adminQueries';
import { queryKeys } from '@/lib/client/queryKeys';
import { playBeep, unlockAudio } from '@/lib/client/sound';
import { readJson, writeJson } from '@/lib/client/storage';
import { reacquireWakeLock, useWakeLock } from '@/lib/client/wakeLock';
import type { AdminOrderDTO } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import { Money } from '@/lib/domain/Money';
import styles from './OrdersView.module.css';

const SOUND_STORAGE_KEY = 'kt_admin_sound';

const soundListeners = new Set<() => void>();

function subscribeSound(listener: () => void) {
  soundListeners.add(listener);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === SOUND_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    soundListeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}

function getSoundSnapshot(): boolean {
  return readJson<boolean>(SOUND_STORAGE_KEY) === true;
}

function getSoundServerSnapshot(): boolean {
  return false;
}

function setSoundPref(enabled: boolean): void {
  writeJson(SOUND_STORAGE_KEY, enabled);
  soundListeners.forEach((fn) => fn());
}

export function OrdersView() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const ordersQuery = useAdminOrders({ live: true });
  const updateStatus = useUpdateOrderStatus();
  const wakeLock = useWakeLock(true);

  const soundEnabled = useSyncExternalStore(
    subscribeSound,
    getSoundSnapshot,
    getSoundServerSnapshot,
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pendingAction, setPendingAction] = useState<{
    orderId: number;
    to: 'READY' | 'PAID' | 'CANCELED';
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AdminOrderDTO | null>(null);

  const seenIdsRef = useRef<Set<number> | null>(null);

  useEffect(() => {
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const orders = ordersQuery.data?.orders;
    if (!orders) return;

    if (seenIdsRef.current === null) {
      seenIdsRef.current = new Set(orders.map((o) => o.id));
      return;
    }

    const hasNewPending = orders.some(
      (o) => o.status === 'PENDING' && !seenIdsRef.current!.has(o.id),
    );
    seenIdsRef.current = new Set(orders.map((o) => o.id));

    if (hasNewPending && soundEnabled) {
      playBeep();
    }
  }, [ordersQuery.data?.orders, soundEnabled]);

  const handleToggleSound = (next: boolean) => {
    if (next) {
      unlockAudio();
    }
    reacquireWakeLock();
    setSoundPref(next);
  };

  const handleTransition = async (
    order: AdminOrderDTO,
    to: 'READY' | 'PAID' | 'CANCELED',
  ) => {
    setPendingAction({ orderId: order.id, to });
    try {
      await updateStatus.mutateAsync({ id: order.id, to });
      if (to === 'CANCELED') {
        setCancelTarget(null);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ORDER_ALREADY_UPDATED') {
        toast.error(SERVER_ERRORS.ORDER_ALREADY_UPDATED.message);
        void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrders });
        if (to === 'CANCELED') {
          setCancelTarget(null);
        }
      } else {
        toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
      }
    } finally {
      setPendingAction(null);
    }
  };

  const orders = [...(ordersQuery.data?.orders ?? [])]
    .filter((o) => o.status === 'PENDING' || o.status === 'READY')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const nowDate = new Date(nowMs);

  return (
    <div className={styles.stack}>
      <div className={styles.controlsBar}>
        <Switch
          checked={soundEnabled}
          onChange={handleToggleSound}
          label="צליל להזמנה חדשה"
          data-testid="btnEnableSound"
        />
        {!wakeLock.supported || wakeLock.failed ? (
          <p className={styles.wakeLockNotice} role="status">
            המסך עלול להיכבות
          </p>
        ) : null}
      </div>

      {ordersQuery.isPending ? (
        <div className={styles.ordersGrid}>
          <Skeleton variant="card" count={2} />
        </div>
      ) : ordersQuery.isError ? (
        <ErrorState
          message={
            ordersQuery.error instanceof ApiError
              ? ordersQuery.error.message
              : SERVER_ERRORS.INTERNAL.message
          }
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : orders.length === 0 ? (
        <EmptyState title="אין הזמנות פתוחות" />
      ) : (
        <div className={styles.ordersGrid} data-testid="tableLiveOrders">
          {orders.map((order) => {
            const isReady = order.status === 'READY';
            const isOrderBusy = pendingAction?.orderId === order.id;
            const minsAgo = IsraelTime.minutesBetween(order.createdAt, nowDate);
            const paymentText = Money.paymentSummary(
              order.voucherCount,
              order.cashDueAgorot,
              { cashSuffix: false },
            );

            return (
              <Card
                key={order.id}
                className={isReady ? styles.readyCard : undefined}
              >
                <div className={styles.cardHeader}>
                  <div className={styles.codeAndStudent}>
                    <span className={styles.orderCode} dir="ltr">
                      {order.code}
                    </span>
                    <span className={styles.studentName}>{order.student.fullName}</span>
                  </div>

                  <div className={styles.timeAndStatus}>
                    <StatusBadge status={order.status} audience="admin" />
                    <span className={styles.orderTime} suppressHydrationWarning>
                      {IsraelTime.formatTime(order.createdAt)} · לפני {minsAgo} דק&apos;
                    </span>
                  </div>
                </div>

                <ul className={styles.itemsList}>
                  {order.items.map((item) => (
                    <li key={item.id} className={styles.itemLine}>
                      <div className={styles.itemMain}>
                        {item.quantity}× {item.productName}
                        {item.paymentMethod === 'VOUCHER' ? ' (שובר)' : ''}
                      </div>

                      {item.toppings.length > 0 ? (
                        <div className={styles.itemMeta}>
                          {item.toppings.map((t) => t.name).join(', ')}
                        </div>
                      ) : null}

                      {item.components.length > 0 ? (
                        <ul className={styles.comboChildren}>
                          {item.components.map((child) => (
                            <li key={child.id} className={styles.itemMeta}>
                              • {child.productName}
                              {child.toppings.length > 0
                                ? ` (${child.toppings.map((t) => t.name).join(', ')})`
                                : ''}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>

                <div className={styles.paymentLine}>לגבות: {paymentText}</div>

                <div className={styles.actionsRow}>
                  {order.status === 'PENDING' ? (
                    <Button
                      variant="primary"
                      className={styles.primaryAction}
                      loading={isOrderBusy && pendingAction?.to === 'READY'}
                      disabled={isOrderBusy}
                      onClick={() => void handleTransition(order, 'READY')}
                      data-testid="btnMarkReady"
                    >
                      סמן כמוכן
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      className={styles.primaryAction}
                      loading={isOrderBusy && pendingAction?.to === 'PAID'}
                      disabled={isOrderBusy}
                      onClick={() => void handleTransition(order, 'PAID')}
                      data-testid="btnMarkPaid"
                    >
                      סמן כשולם
                    </Button>
                  )}

                  <Button
                    variant="danger"
                    loading={isOrderBusy && pendingAction?.to === 'CANCELED'}
                    disabled={isOrderBusy}
                    onClick={() => setCancelTarget(order)}
                    data-testid="btnMarkCanceled"
                  >
                    בטל
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {cancelTarget ? (
        <ConfirmDialog
          open={Boolean(cancelTarget)}
          onClose={() => setCancelTarget(null)}
          title="ביטול הזמנה"
          message={`לבטל את ההזמנה ${cancelTarget.code}? המלאי יוחזר.`}
          confirmLabel="בטל הזמנה"
          danger
          loading={
            pendingAction?.orderId === cancelTarget.id && pendingAction?.to === 'CANCELED'
          }
          onConfirm={() => handleTransition(cancelTarget, 'CANCELED')}
        />
      ) : null}
    </div>
  );
}
