'use client';

import { useMemo, useState } from 'react';
import {
  Button,
  ChipToggle,
  Dialog,
  MoneyText,
  QuantityStepper,
  RadioGroup,
  useToast,
} from '@/components/ui';
import { useCart, type CartComponent } from '@/lib/client/cart';
import type { MenuCategoryDTO, MenuProductDTO, MenuToppingDTO } from '@/lib/contracts/api';
import { LINE_QTY_MAX, LINE_QTY_MIN } from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import { OrderPricing } from '@/lib/domain/OrderPricing';
import styles from './CustomizeModal.module.css';

export interface CustomizeModalProps {
  open: boolean;
  product: MenuProductDTO | null;
  category: MenuCategoryDTO | null;
  onClose: () => void;
}

function toggleId(list: number[], id: number): number[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function CustomizeModal({ open, product, category, onClose }: CustomizeModalProps) {
  const cart = useCart();
  const toast = useToast();

  const [quantity, setQuantity] = useState(1);
  const [singleToppingIds, setSingleToppingIds] = useState<number[]>([]);
  const [comboChoices, setComboChoices] = useState<Record<number, number>>({});
  const [comboToppings, setComboToppings] = useState<Record<number, number[]>>({});

  const sortedComponents = useMemo(() => {
    if (!product || product.type !== 'COMBO' || !product.comboComponents) return [];
    return [...product.comboComponents].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [product]);

  const extrasPerUnitAgorot = useMemo(() => {
    if (!product) return 0;
    if (product.type === 'SINGLE') {
      const map = new Map(product.toppings.map((t) => [t.id, t.extraPriceAgorot]));
      return singleToppingIds.reduce((sum, id) => sum + (map.get(id) ?? 0), 0);
    }
    let sum = 0;
    for (const comp of sortedComponents) {
      if (comp.kind === 'FIXED' && comp.fixedProduct) {
        const map = new Map(comp.fixedProduct.toppings.map((t) => [t.id, t.extraPriceAgorot]));
        for (const tid of comboToppings[comp.id] ?? []) {
          sum += map.get(tid) ?? 0;
        }
      }
    }
    return sum;
  }, [product, singleToppingIds, sortedComponents, comboToppings]);

  const linePricing = useMemo(() => {
    if (!product) return null;
    return OrderPricing.priceLine({
      basePriceAgorot: product.priceAgorot,
      extrasPerUnitAgorot,
      quantity,
      paymentMethod: 'CASH',
    });
  }, [product, extrasPerUnitAgorot, quantity]);

  const allRequiredChoicesSelected = useMemo(() => {
    if (!product) return false;
    if (product.type !== 'COMBO') return true;
    return sortedComponents.every((comp) => {
      if (comp.kind !== 'CHOICE') return true;
      const chosenId = comboChoices[comp.id];
      if (!chosenId) return false;
      const opt = comp.options.find((o) => o.id === chosenId);
      return Boolean(opt && opt.available);
    });
  }, [product, sortedComponents, comboChoices]);

  if (!product || !category) {
    return null;
  }

  const singleToppings = category.allowsToppings
    ? product.toppings.filter((t) => t.kind === 'TOPPING')
    : [];
  const singleSauces = category.allowsSauces
    ? product.toppings.filter((t) => t.kind === 'SAUCE')
    : [];

  const renderToppingChips = (
    items: MenuToppingDTO[],
    selectedIds: number[],
    onToggle: (id: number) => void,
    testId: string,
  ) => {
    if (items.length === 0) return null;
    return (
      <div className={styles.chips} data-testid={testId}>
        {items.map((topping) => (
          <ChipToggle
            key={topping.id}
            selected={selectedIds.includes(topping.id)}
            label={topping.name}
            sublabel={
              topping.extraPriceAgorot > 0 ? `+${Money.format(topping.extraPriceAgorot)}` : undefined
            }
            onClick={() => onToggle(topping.id)}
          />
        ))}
      </div>
    );
  };

  const handleAdd = () => {
    if (!product.available || !allRequiredChoicesSelected) return;

    const components: CartComponent[] | undefined =
      product.type === 'COMBO'
        ? sortedComponents.map((comp) => {
            if (comp.kind === 'CHOICE') {
              return {
                componentId: comp.id,
                productId: comboChoices[comp.id],
                toppingIds: [],
              };
            }
            return {
              componentId: comp.id,
              toppingIds: [...(comboToppings[comp.id] ?? [])].sort((a, b) => a - b),
            };
          })
        : undefined;

    const result = cart.add({
      productId: product.id,
      quantity,
      paymentMethod: 'CASH',
      toppingIds: product.type === 'SINGLE' ? [...singleToppingIds].sort((a, b) => a - b) : [],
      ...(components ? { components } : {}),
    });

    if (result === 'limit') {
      toast.error('אפשר להזמין עד 10 יחידות בהזמנה');
      return;
    }

    toast.success('נוסף לעגלה');
    onClose();
  };

  const canAdd = product.available && allRequiredChoicesSelected;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="sheet"
      title={`${product.name} · ${Money.format(product.priceAgorot)}`}
      data-testid="modalCustomize"
    >
      <div className={styles.container}>
        {product.type === 'SINGLE' ? (
          <>
            {singleToppings.length > 0 ? (
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>תוספות</h3>
                {renderToppingChips(
                  singleToppings,
                  singleToppingIds,
                  (id) => setSingleToppingIds((prev) => toggleId(prev, id)),
                  'gridToppings',
                )}
              </div>
            ) : null}

            {singleSauces.length > 0 ? (
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>רטבים</h3>
                {renderToppingChips(
                  singleSauces,
                  singleToppingIds,
                  (id) => setSingleToppingIds((prev) => toggleId(prev, id)),
                  'gridSauces',
                )}
              </div>
            ) : null}
          </>
        ) : (
          sortedComponents.map((comp) => {
            if (comp.kind === 'FIXED' && comp.fixedProduct) {
              const compToppings = comp.fixedProduct.toppings.filter((t) => t.kind === 'TOPPING');
              const compSauces = comp.fixedProduct.toppings.filter((t) => t.kind === 'SAUCE');
              const selectedForComp = comboToppings[comp.id] ?? [];

              return (
                <div key={comp.id} className={styles.section}>
                  <h3 className={styles.sectionTitle}>{comp.slotLabel}</h3>
                  <p className={styles.subTitle}>{comp.fixedProduct.name}</p>
                  {compToppings.length > 0 ? (
                    <>
                      <span className={styles.subTitle}>תוספות</span>
                      {renderToppingChips(
                        compToppings,
                        selectedForComp,
                        (id) =>
                          setComboToppings((prev) => ({
                            ...prev,
                            [comp.id]: toggleId(prev[comp.id] ?? [], id),
                          })),
                        'gridToppings',
                      )}
                    </>
                  ) : null}
                  {compSauces.length > 0 ? (
                    <>
                      <span className={styles.subTitle}>רטבים</span>
                      {renderToppingChips(
                        compSauces,
                        selectedForComp,
                        (id) =>
                          setComboToppings((prev) => ({
                            ...prev,
                            [comp.id]: toggleId(prev[comp.id] ?? [], id),
                          })),
                        'gridSauces',
                      )}
                    </>
                  ) : null}
                </div>
              );
            }

            return (
              <div key={comp.id} className={styles.section}>
                <h3 className={styles.sectionTitle}>{comp.slotLabel}</h3>
                <RadioGroup
                  data-testid="gridChoice"
                  value={comboChoices[comp.id] ? String(comboChoices[comp.id]) : ''}
                  options={comp.options.map((opt) => ({
                    value: String(opt.id),
                    label: opt.available ? opt.name : `${opt.name} (אזל)`,
                    disabled: !opt.available,
                  }))}
                  onChange={(val) =>
                    setComboChoices((prev) => ({
                      ...prev,
                      [comp.id]: Number(val),
                    }))
                  }
                />
              </div>
            );
          })
        )}

        <div className={styles.footer}>
          <div className={styles.qtyRow}>
            <span>כמות</span>
            <QuantityStepper
              value={quantity}
              min={LINE_QTY_MIN}
              max={LINE_QTY_MAX}
              onChange={setQuantity}
              data-testid="inputQty"
            />
          </div>

          <div className={styles.priceRow}>
            <span>סה&quot;כ</span>
            <MoneyText
              agorot={linePricing?.lineTotalAgorot ?? product.priceAgorot * quantity}
              data-testid="lblLinePrice"
            />
          </div>

          <Button
            fullWidth
            disabled={!canAdd}
            onClick={handleAdd}
            data-testid="btnAddToCart"
          >
            {product.available ? 'הוסף לעגלה' : 'אזל'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
