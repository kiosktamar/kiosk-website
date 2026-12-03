'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  PageHeader,
  QuantityStepper,
  SegmentedControl,
  Skeleton,
  useToast,
} from '@/components/ui';
import { ApiError, api } from '@/lib/client/api';
import { resolveCart, toOrderRequest, useCart } from '@/lib/client/cart';
import { useKioskStatus } from '@/lib/client/hooks';
import { queryKeys } from '@/lib/client/queryKeys';
import { unlockAudio } from '@/lib/client/sound';
import { useCreateOrder, useMenu } from '@/lib/client/studentQueries';
import type { MenuResponse, PaymentMethod } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { LINE_QTY_MAX, LINE_QTY_MIN, ORDER_UNITS_MAX } from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import styles from './CartView.module.css';

const PAYMENT_OPTIONS: readonly { value: PaymentMethod; label: string }[] = [
  { value: 'CASH', label: 'מזומן' },
  { value: 'VOUCHER', label: 'שובר' },
];

export function CartView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();

  const cart = useCart();
  const { data: menu, isLoading, isError, refetch } = useMenu();
  const { data: kioskStatus } = useKioskStatus();
  const createOrder = useCreateOrder();

  const [serverErrors, setServerErrors] = useState<Map<string, string>>(() => new Map());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [checkingMenu, setCheckingMenu] = useState(false);

  const resolved = useMemo(() => {
    if (!menu) return null;
    return resolveCart(cart.lines, menu);
  }, [cart.lines, menu]);

  useEffect(() => {
    if (!resolved || resolved.voucherDowngradedLineIds.length === 0) return;
    for (const lineId of resolved.voucherDowngradedLineIds) {
      cart.setPayment(lineId, 'CASH');
    }
  }, [resolved, cart]);

  const clearLineError = (lineId: string) => {
    setServerErrors((prev) => {
      if (!prev.has(lineId)) return prev;
      const next = new Map(prev);
      next.delete(lineId);
      return next;
    });
  };

  const handleOpenConfirm = async () => {
    unlockAudio();
    setCheckingMenu(true);
    try {
      const freshMenu = await queryClient.fetchQuery<MenuResponse>({
        queryKey: queryKeys.menu,
        queryFn: () => api.get<MenuResponse>('/api/menu'),
        staleTime: 0,
      });
      const freshResolved = resolveCart(cart.lines, freshMenu);
      if (freshResolved.hasProblems) {
        toast.error('חלק מהפריטים השתנו. בדוק את העגלה');
        return;
      }
      setConfirmOpen(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    } finally {
      setCheckingMenu(false);
    }
  };

  const handleConfirmOrder = async () => {
    try {
      const res = await createOrder.mutateAsync(toOrderRequest(cart.lines));
      setServerErrors(new Map());
      setConfirmOpen(false);
      cart.clear();
      router.push(`/orders?new=${encodeURIComponent(res.order.code)}`);
    } catch (err) {
      setConfirmOpen(false);
      if (err instanceof ApiError) {
        const lineIndexes = Array.isArray(err.details?.lineIndexes)
          ? (err.details.lineIndexes as number[])
          : [];

        switch (err.code) {
          case 'ITEM_UNAVAILABLE': {
            if (lineIndexes.length > 0) {
              setServerErrors((prev) => {
                const next = new Map(prev);
                for (const idx of lineIndexes) {
                  const target = cart.lines[idx];
                  if (target) {
                    next.set(target.lineId, 'אזל מהמלאי. הסר אותו כדי להמשיך');
                  }
                }
                return next;
              });
            }
            void queryClient.invalidateQueries({ queryKey: queryKeys.menu });
            toast.error(err.message);
            break;
          }
          case 'KIOSK_CLOSED': {
            toast.error(err.message);
            void queryClient.invalidateQueries({ queryKey: queryKeys.kioskStatus });
            break;
          }
          case 'TOO_MANY_OPEN_ORDERS': {
            toast.error(err.message);
            break;
          }
          case 'VOUCHER_NOT_ALLOWED': {
            for (const idx of lineIndexes) {
              const target = cart.lines[idx];
              if (target) {
                cart.setPayment(target.lineId, 'CASH');
              }
            }
            toast.error(err.message);
            break;
          }
          case 'INVALID_ORDER': {
            void queryClient.invalidateQueries({ queryKey: queryKeys.menu });
            toast.error(err.message);
            break;
          }
          default: {
            toast.error(err.message);
          }
        }
      } else {
        toast.error(SERVER_ERRORS.INTERNAL.message);
      }
    }
  };

  if (cart.lines.length === 0) {
    return (
      <>
        <PageHeader title="עגלה" />
        <EmptyState
          title="העגלה ריקה"
          action={<Button onClick={() => router.push('/menu')}>לתפריט</Button>}
        />
      </>
    );
  }

  if (isLoading || !resolved) {
    return (
      <>
        <PageHeader title="עגלה" />
        <Skeleton variant="card" count={3} />
      </>
    );
  }

  if (isError) {
    return (
      <>
        <PageHeader title="עגלה" />
        <ErrorState
          message="לא הצלחנו לטעון את פרטי התפריט לעגלה."
          onRetry={() => void refetch()}
        />
      </>
    );
  }

  const isKioskClosed = kioskStatus?.open === false;
  const hasAnyError = resolved.hasProblems || serverErrors.size > 0;
  const canSubmit = !isKioskClosed && !hasAnyError && cart.lines.length > 0;

  const summaryText = `לתשלום בדלפק: ${Money.paymentSummary(
    resolved.orderPricing.voucherCount,
    resolved.orderPricing.cashDueAgorot,
    { cashSuffix: true },
  )}`;

  return (
    <>
      <PageHeader title="עגלה" />

      <div className={styles.list} data-testid="gridCart">
        {resolved.lines.map((item) => {
          const { line } = item;
          const serverErr = serverErrors.get(line.lineId);
          const errorText = serverErr ?? item.problemText;
          const maxQtyForLine = Math.min(
            LINE_QTY_MAX,
            ORDER_UNITS_MAX - (cart.units - line.quantity),
          );

          const linePriceLabel =
            item.pricing.vouchers > 0
              ? Money.paymentSummary(item.pricing.vouchers, item.pricing.cashAgorot, {
                  cashSuffix: true,
                })
              : Money.format(item.pricing.lineTotalAgorot);

          return (
            <Card
              key={line.lineId}
              className={[styles.rowCard, errorText ? styles.rowError : '']
                .filter(Boolean)
                .join(' ')}
            >
              <div className={styles.rowHeader}>
                <div className={styles.rowTitleWrap}>
                  <h2 className={styles.rowTitle}>{item.productName}</h2>
                  {item.customizationLines.length > 0 ? (
                    <div className={styles.customizations}>
                      {item.customizationLines.map((text, idx) => (
                        <span key={idx}>{text}</span>
                      ))}
                    </div>
                  ) : null}
                </div>
                <IconButton
                  label="הסר"
                  icon={<Trash2 size={18} aria-hidden="true" />}
                  onClick={() => {
                    clearLineError(line.lineId);
                    cart.remove(line.lineId);
                  }}
                  data-testid="btnRemove"
                />
              </div>

              {errorText ? (
                <p role="alert" className={styles.problemText}>
                  {errorText}
                </p>
              ) : null}

              <div className={styles.controls}>
                <QuantityStepper
                  value={line.quantity}
                  min={LINE_QTY_MIN}
                  max={Math.max(LINE_QTY_MIN, maxQtyForLine)}
                  onChange={(q) => {
                    clearLineError(line.lineId);
                    cart.setQuantity(line.lineId, q);
                  }}
                  data-testid="inputQty"
                />
                <span className={styles.linePrice}>{linePriceLabel}</span>
              </div>

              {item.canUseVoucher ? (
                <SegmentedControl
                  value={item.effectivePaymentMethod}
                  options={PAYMENT_OPTIONS}
                  ariaLabel="אמצעי תשלום"
                  onChange={(pm) => cart.setPayment(line.lineId, pm)}
                  data-testid="rdoPayment"
                />
              ) : null}
            </Card>
          );
        })}
      </div>

      <Card className={styles.summaryCard}>
        <p className={styles.summaryText} data-testid="lblSummary">
          {summaryText}
        </p>

        {isKioskClosed ? (
          <p className={styles.closedHint}>הקיוסק סגור כרגע</p>
        ) : null}

        <Button
          fullWidth
          disabled={!canSubmit}
          loading={checkingMenu || createOrder.isPending}
          onClick={() => void handleOpenConfirm()}
          data-testid="btnSubmitOrder"
        >
          שליחת הזמנה
        </Button>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="אישור הזמנה"
        message={`${cart.units} פריטים · ${summaryText}`}
        confirmLabel="שליחה"
        loading={createOrder.isPending}
        onConfirm={handleConfirmOrder}
      />
    </>
  );
}
