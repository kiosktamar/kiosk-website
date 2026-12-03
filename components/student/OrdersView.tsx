'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  StatusBadge,
} from '@/components/ui';
import { playBeep, vibrate } from '@/lib/client/sound';
import { useMyOrders } from '@/lib/client/studentQueries';
import type { OrderDTO, OrderStatus } from '@/lib/contracts/api';
import { ORDER_STATUS_LABEL } from '@/lib/contracts/labels';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import { Money } from '@/lib/domain/Money';
import styles from './OrdersView.module.css';

const PROGRESS_STEPS: readonly { status: Exclude<OrderStatus, 'CANCELED'>; label: string }[] = [
  { status: 'PENDING', label: ORDER_STATUS_LABEL.student.PENDING },
  { status: 'READY', label: ORDER_STATUS_LABEL.student.READY },
  { status: 'PAID', label: ORDER_STATUS_LABEL.student.PAID },
];

function OrderProgress({ status }: { status: OrderStatus }) {
  if (status === 'CANCELED') {
    return (
      <div data-testid="lblOrderStatus">
        <StatusBadge status="CANCELED" audience="student" />
      </div>
    );
  }

  const activeIdx = PROGRESS_STEPS.findIndex((s) => s.status === status);

  return (
    <div className={styles.progressWrap} data-testid="lblOrderStatus">
      <div className={styles.steps} role="list" aria-label="סטטוס הזמנה">
        {PROGRESS_STEPS.map((step, idx) => {
          const isCurrent = idx === activeIdx;
          const isPassed = idx < activeIdx;

          let stepClass = '';
          if (isCurrent) {
            if (step.status === 'PENDING') stepClass = styles.stepPending;
            else if (step.status === 'READY') stepClass = styles.stepReady;
            else if (step.status === 'PAID') stepClass = styles.stepPaid;
          } else if (isPassed) {
            stepClass = styles.stepPassed;
          }

          return (
            <div
              key={step.status}
              role="listitem"
              aria-current={isCurrent ? 'step' : undefined}
              className={[styles.step, stepClass].filter(Boolean).join(' ')}
            >
              <span className={styles.stepBar} />
              <span className={styles.stepLabel}>{step.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OrderCard({
  order,
  isNewHighlight,
  registerRef,
}: {
  order: OrderDTO;
  isNewHighlight: boolean;
  registerRef?: (el: HTMLDivElement | null) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const paymentText = `לתשלום: ${Money.paymentSummary(order.voucherCount, order.cashDueAgorot, {
    cashSuffix: true,
  })}`;

  return (
    <div ref={registerRef}>
      <Card
        className={[
          styles.orderCard,
          order.status === 'READY' ? styles.orderReady : '',
          isNewHighlight ? styles.orderNew : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className={styles.topRow}>
          <span className={styles.code} dir="ltr">
            {order.code}
          </span>
          <span className={styles.time}>{IsraelTime.formatTime(order.createdAt)}</span>
        </div>

        <p className={styles.payment}>{paymentText}</p>

        <OrderProgress status={order.status} />

        {order.status === 'READY' ? (
          <p className={styles.readyBanner}>מוכנה לאיסוף. הצג את הקוד בדלפק</p>
        ) : null}

        <div>
          <Button
            variant="ghost"
            onClick={() => setExpanded((prev) => !prev)}
            data-testid="btnOrderDetails"
            aria-expanded={expanded}
          >
            {expanded ? (
              <>
                <ChevronUp size={18} aria-hidden="true" />
                הסתר פרטים
              </>
            ) : (
              <>
                <ChevronDown size={18} aria-hidden="true" />
                פרטי הזמנה ({order.items.length})
              </>
            )}
          </Button>
        </div>

        {expanded ? (
          <div className={styles.detailsList}>
            {order.items.map((item) => (
              <div key={item.id} className={styles.itemRow}>
                <span className={styles.itemMain}>
                  {item.quantity} × {item.productName}
                </span>
                {item.toppings.length > 0 ? (
                  <span className={styles.itemToppings}>
                    {item.toppings.map((t) => t.name).join(' · ')}
                  </span>
                ) : null}
                {item.components.length > 0 ? (
                  <div className={styles.comboChildren}>
                    {item.components.map((comp) => (
                      <div key={comp.id} className={styles.itemRow}>
                        <span className={styles.itemMain}>{comp.productName}</span>
                        {comp.toppings.length > 0 ? (
                          <span className={styles.itemToppings}>
                            {comp.toppings.map((t) => t.name).join(' · ')}
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}

export function OrdersView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const newCode = searchParams.get('new');

  const { data, isLoading, isError, refetch } = useMyOrders({ live: true });

  const prevStatusMapRef = useRef<Map<number, OrderStatus> | null>(null);
  const newCardRef = useRef<HTMLDivElement | null>(null);
  const [expiredNewCode, setExpiredNewCode] = useState<string | null>(null);
  const highlightCode = newCode && expiredNewCode !== newCode ? newCode : null;

  useEffect(() => {
    if (!newCode) return;
    const timer = setTimeout(() => {
      setExpiredNewCode(newCode);
    }, 4500);
    return () => clearTimeout(timer);
  }, [newCode]);

  useEffect(() => {
    if (newCode && newCardRef.current) {
      newCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [newCode, data]);

  useEffect(() => {
    if (!data) return;

    const currentMap = new Map<number, OrderStatus>();
    for (const order of data.open) {
      currentMap.set(order.id, order.status);
    }

    if (prevStatusMapRef.current !== null) {
      let becameReady = false;
      for (const order of data.open) {
        const prevStatus = prevStatusMapRef.current.get(order.id);
        if (prevStatus === 'PENDING' && order.status === 'READY') {
          becameReady = true;
          break;
        }
      }
      if (becameReady) {
        playBeep();
        vibrate(300);
      }
    }

    prevStatusMapRef.current = currentMap;
  }, [data]);

  return (
    <>
      <PageHeader title="ההזמנות שלי" />

      {isLoading ? (
        <Skeleton variant="card" count={3} />
      ) : isError || !data ? (
        <ErrorState
          message="לא הצלחנו לטעון את ההזמנות שלך."
          onRetry={() => void refetch()}
        />
      ) : data.open.length === 0 && data.recentClosed.length === 0 ? (
        <EmptyState
          title="עוד לא הזמנת"
          action={<Button onClick={() => router.push('/menu')}>לתפריט</Button>}
        />
      ) : (
        <div data-testid="gridOrders">
          {data.open.length > 0 ? (
            <div className={styles.section}>
              {data.open.map((order) => {
                const isTarget = Boolean(newCode && order.code === newCode);
                return (
                  <OrderCard
                    key={order.id}
                    order={order}
                    isNewHighlight={Boolean(highlightCode && order.code === highlightCode)}
                    registerRef={
                      isTarget
                        ? (el) => {
                            newCardRef.current = el;
                          }
                        : undefined
                    }
                  />
                );
              })}
            </div>
          ) : null}

          {data.recentClosed.length > 0 ? (
            <>
              <h2 className={styles.sectionHeading}>הזמנות קודמות</h2>
              <div className={styles.section}>
                {data.recentClosed.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    isNewHighlight={Boolean(highlightCode && order.code === highlightCode)}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      )}
    </>
  );
}
