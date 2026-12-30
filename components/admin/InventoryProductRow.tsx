'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ChipToggle,
  ConfirmDialog,
  SegmentedControl,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import {
  useDeleteProduct,
  useSetComboComponents,
  useSetProductToppings,
  useUpdateProduct,
} from '@/lib/client/adminQueries';
import type {
  AdminCategoryDTO,
  AdminProductDTO,
  AdminToppingDTO,
  StockStatus,
} from '@/lib/contracts/api';
import { priceValidator, productNameValidator, stockCountValidator } from '@/lib/client/validators';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { STOCK_LABEL } from '@/lib/contracts/labels';
import {
  PRICE_MAX_AGOROT,
  PRICE_STEP_AGOROT,
  PRODUCT_NAME_MAX,
  SLOT_LABEL_MAX,
} from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import { EditItemModal } from './EditItemModal';
import styles from './InventoryView.module.css';

function agorotToShekelInput(agorot: number): string {
  return agorot % 100 === 0 ? String(agorot / 100) : (agorot / 100).toFixed(2);
}

interface ComboSlotDraft {
  key: string;
  slotLabel: string;
  kind: 'FIXED' | 'CHOICE';
  fixedProductId: number | null;
  choiceCategoryId: number | null;
}

interface InventoryProductRowProps {
  product: AdminProductDTO;
  category: AdminCategoryDTO;
  allCategories: AdminCategoryDTO[];
  allToppings: AdminToppingDTO[];
}

export function InventoryProductRow({
  product,
  category,
  allCategories,
  allToppings,
}: InventoryProductRowProps) {
  const toast = useToast();
  const updateProduct = useUpdateProduct();
  const deleteProduct = useDeleteProduct();
  const setToppings = useSetProductToppings();
  const setCombo = useSetComboComponents();

  const [savedVisible, setSavedVisible] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [pendingLimited, setPendingLimited] = useState(false);
  const [qtyDraft, setQtyDraft] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const [comboDraft, setComboDraft] = useState<ComboSlotDraft[] | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = () => {
    setSavedVisible(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => {
      setSavedVisible(false);
    }, 2000);
  };

  const handleError = (err: unknown) => {
    toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
  };

  const isBusy =
    updateProduct.isPending || setToppings.isPending || setCombo.isPending;

  const displayedPrice = priceDraft ?? agorotToShekelInput(product.priceAgorot);

  const commitPriceInput = () => {
    const error = priceValidator.validate(displayedPrice);
    if (error) {
      toast.error(error);
      setPriceDraft(null);
      return;
    }
    void commitPrice(Money.parseShekelInput(displayedPrice)!);
  };

  const commitPrice = async (nextAgorot: number) => {
    if (nextAgorot === product.priceAgorot) {
      setPriceDraft(null);
      return;
    }
    try {
      await updateProduct.mutateAsync({
        id: product.id,
        data: { priceAgorot: nextAgorot },
      });
      setPriceDraft(null);
      flashSaved();
    } catch (err) {
      setPriceDraft(null);
      handleError(err);
    }
  };

  const handlePriceStep = (delta: number) => {
    const current = Money.parseShekelInput(displayedPrice) ?? product.priceAgorot;
    const next = Math.max(0, Math.min(PRICE_MAX_AGOROT, current + delta));
    void commitPrice(next);
  };

  const displayedStockStatus: StockStatus = pendingLimited ? 'LIMITED' : product.stockStatus;

  const handleStockChange = async (nextStatus: StockStatus) => {
    if (nextStatus === 'LIMITED') {
      if (product.stockStatus === 'LIMITED') {
        setPendingLimited(false);
        return;
      }
      setPendingLimited(true);
      setQtyDraft('');
      return;
    }

    setPendingLimited(false);
    setQtyDraft(null);
    if (nextStatus === product.stockStatus) return;

    try {
      await updateProduct.mutateAsync({
        id: product.id,
        data: { stockStatus: nextStatus },
      });
      flashSaved();
    } catch (err) {
      handleError(err);
    }
  };

  const displayedQty =
    qtyDraft ?? (product.stockCount !== null ? String(product.stockCount) : '');

  const commitLimitedQty = async (rawValue: string, isInitial: boolean) => {
    const error = stockCountValidator.validate(rawValue);
    const parsed = Number(rawValue);
    if (error) {
      toast.error(error);
      if (!isInitial) setQtyDraft(null);
      return;
    }
    if (!isInitial && parsed === product.stockCount) {
      setQtyDraft(null);
      return;
    }

    try {
      await updateProduct.mutateAsync({
        id: product.id,
        data: isInitial
          ? { stockStatus: 'LIMITED', stockCount: parsed }
          : { stockCount: parsed },
      });
      setPendingLimited(false);
      setQtyDraft(null);
      flashSaved();
    } catch (err) {
      if (!isInitial) setQtyDraft(null);
      handleError(err);
    }
  };

  const handleQtyStep = (delta: number) => {
    const current = parseInt(displayedQty, 10);
    const base = Number.isNaN(current) ? 0 : current;
    const next = Math.max(0, base + delta);
    if (pendingLimited) {
      setQtyDraft(String(next));
    } else {
      void commitLimitedQty(String(next), false);
    }
  };

  const handleToggleVoucher = async (checked: boolean) => {
    try {
      await updateProduct.mutateAsync({
        id: product.id,
        data: { acceptsVoucher: checked },
      });
      flashSaved();
    } catch (err) {
      handleError(err);
    }
  };

  const handleToggleTopping = async (toppingId: number) => {
    const exists = product.toppingIds.includes(toppingId);
    const nextIds = exists
      ? product.toppingIds.filter((id) => id !== toppingId)
      : [...product.toppingIds, toppingId];

    try {
      await setToppings.mutateAsync({
        id: product.id,
        data: { toppingIds: nextIds },
      });
      flashSaved();
    } catch (err) {
      handleError(err);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteProduct.mutateAsync(product.id);
      toast.success('הפריט נמחק');
    } catch (err) {
      setDeleteOpen(false);
      handleError(err);
    }
  };

  const toppingsList = allToppings.filter((t) => t.kind === 'TOPPING');
  const saucesList = allToppings.filter((t) => t.kind === 'SAUCE');

  const stockOptions =
    product.type === 'COMBO'
      ? ([
          { value: 'IN_STOCK', label: STOCK_LABEL.IN_STOCK },
          { value: 'OUT_OF_STOCK', label: STOCK_LABEL.OUT_OF_STOCK },
        ] as const)
      : ([
          { value: 'IN_STOCK', label: STOCK_LABEL.IN_STOCK },
          { value: 'LIMITED', label: STOCK_LABEL.LIMITED },
          { value: 'OUT_OF_STOCK', label: STOCK_LABEL.OUT_OF_STOCK },
        ] as const);

  // Combo slots editor state
  const singleProducts = allCategories.flatMap((c) =>
    c.products.filter((p) => p.type === 'SINGLE'),
  );
  const choiceCategories = allCategories.filter((c) => c.id !== product.categoryId);

  const serverSlots: ComboSlotDraft[] = product.comboComponents.map((c) => ({
    key: `slot-${c.id}`,
    slotLabel: c.slotLabel,
    kind: c.fixedProductId !== null ? 'FIXED' : 'CHOICE',
    fixedProductId: c.fixedProductId,
    choiceCategoryId: c.choiceCategoryId,
  }));

  const currentSlots = comboDraft ?? serverSlots;

  const updateSlots = (updater: (prev: ComboSlotDraft[]) => ComboSlotDraft[]) => {
    setComboDraft((prev) => updater(prev ?? serverSlots));
  };

  const handleAddSlot = () => {
    const defaultFixed = singleProducts[0]?.id ?? null;
    updateSlots((prev) => [
      ...prev,
      {
        key: `new-${Date.now()}-${prev.length}`,
        slotLabel: '',
        kind: 'FIXED',
        fixedProductId: defaultFixed,
        choiceCategoryId: null,
      },
    ]);
  };

  const handleMoveSlot = (index: number, dir: -1 | 1) => {
    updateSlots((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSaveCombo = async () => {
    const payload = currentSlots.map((slot) => ({
      slotLabel: slot.slotLabel.trim(),
      fixedProductId: slot.kind === 'FIXED' ? slot.fixedProductId : null,
      choiceCategoryId: slot.kind === 'CHOICE' ? slot.choiceCategoryId : null,
    }));

    if (payload.some((s) => !s.slotLabel)) {
      toast.error('יש למלא שם לכל רכיב בעסקית');
      return;
    }

    try {
      await setCombo.mutateAsync({
        id: product.id,
        data: { components: payload },
      });
      setComboDraft(null);
      flashSaved();
    } catch (err) {
      handleError(err);
    }
  };

  return (
    <Card>
      <div className={styles.rowHeader}>
        <div className={styles.rowTitleGroup}>
          <h3 className={styles.rowTitle}>{product.name}</h3>
          <Badge tone={product.type === 'COMBO' ? 'info' : 'neutral'}>
            {product.type === 'COMBO' ? 'עסקית' : 'בודד'}
          </Badge>
          {product.type === 'COMBO' && product.comboComponents.length === 0 ? (
            <Badge tone="warning">לא מוצגת בתפריט עד שיוגדרו רכיבים</Badge>
          ) : null}
        </div>
        {product.description ? <p className={styles.summary}>{product.description}</p> : null}
        {savedVisible ? (
          <span className={styles.savedBadge} role="status">
            נשמר ✓
          </span>
        ) : null}
      </div>

      <div className={styles.fieldGrid}>
        {/* Price */}
        <div>
          <span className={styles.fieldLabel}>מחיר (₪)</span>
          <div className={styles.priceStepper}>
            <button
              type="button"
              className={styles.stepperBtn}
              aria-label="הפחת ₪0.50"
              disabled={isBusy}
              onClick={() => handlePriceStep(-PRICE_STEP_AGOROT)}
            >
              -
            </button>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              className={styles.priceInput}
              value={displayedPrice}
              disabled={isBusy}
              onChange={(e) => setPriceDraft(e.target.value)}
              onBlur={commitPriceInput}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitPriceInput();
                }
              }}
              data-testid="inputPrice"
            />
            <button
              type="button"
              className={styles.stepperBtn}
              aria-label="הוסף ₪0.50"
              disabled={isBusy}
              onClick={() => handlePriceStep(PRICE_STEP_AGOROT)}
            >
              +
            </button>
          </div>
        </div>

        {/* Stock status */}
        <div>
          <span className={styles.fieldLabel}>מצב מלאי</span>
          <SegmentedControl<StockStatus>
            value={displayedStockStatus}
            options={stockOptions}
            onChange={(next) => void handleStockChange(next)}
            data-testid="btnGroupStock"
          />
        </div>

        {/* Limited quantity */}
        {displayedStockStatus === 'LIMITED' ? (
          <div>
            <span className={styles.fieldLabel}>כמות במלאי</span>
            <div className={styles.qtyRow} data-testid="inputQty">
              <div className={styles.priceStepper}>
                <button
                  type="button"
                  className={styles.stepperBtn}
                  aria-label="הפחת כמות"
                  disabled={isBusy}
                  onClick={() => handleQtyStep(-1)}
                >
                  -
                </button>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  dir="ltr"
                  className={styles.priceInput}
                  value={displayedQty}
                  disabled={isBusy}
                  placeholder="0"
                  onChange={(e) => setQtyDraft(e.target.value)}
                  onBlur={() => {
                    if (!pendingLimited) {
                      void commitLimitedQty(displayedQty, false);
                    }
                  }}
                  onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void commitLimitedQty(displayedQty, pendingLimited);
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.stepperBtn}
                  aria-label="הוסף כמות"
                  disabled={isBusy}
                  onClick={() => handleQtyStep(1)}
                >
                  +
                </button>
              </div>
              {pendingLimited ? (
                <>
                  <Button
                    loading={isBusy}
                    onClick={() => void commitLimitedQty(displayedQty, true)}
                  >
                    שמור כמות
                  </Button>
                  <span className={styles.unsavedText}>לא נשמר עדיין</span>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Voucher */}
        {product.type === 'SINGLE' ? (
          <Checkbox
            checked={product.acceptsVoucher}
            disabled={isBusy}
            onChange={(checked) => void handleToggleVoucher(checked)}
            label="ניתן לשלם בשובר"
            data-testid="chkVoucher"
          />
        ) : null}

        {/* Toppings */}
        {product.type === 'SINGLE' && category.allowsToppings && toppingsList.length > 0 ? (
          <div>
            <span className={styles.fieldLabel}>תוספות מתאימות</span>
            <div className={styles.chipsWrap} data-testid="gridToppingsFit">
              {toppingsList.map((topping) => (
                <ChipToggle
                  key={topping.id}
                  selected={product.toppingIds.includes(topping.id)}
                  disabled={isBusy}
                  label={topping.name}
                  sublabel={!topping.isAvailable ? 'לא זמין' : undefined}
                  onClick={() => void handleToggleTopping(topping.id)}
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* Sauces */}
        {product.type === 'SINGLE' && category.allowsSauces && saucesList.length > 0 ? (
          <div>
            <span className={styles.fieldLabel}>רטבים מתאימים</span>
            <div className={styles.chipsWrap} data-testid="gridSaucesFit">
              {saucesList.map((sauce) => (
                <ChipToggle
                  key={sauce.id}
                  selected={product.toppingIds.includes(sauce.id)}
                  disabled={isBusy}
                  label={sauce.name}
                  sublabel={!sauce.isAvailable ? 'לא זמין' : undefined}
                  onClick={() => void handleToggleTopping(sauce.id)}
                />
              ))}
            </div>
          </div>
        ) : null}

        {/* Combo slots */}
        {product.type === 'COMBO' ? (
          <div className={styles.comboSection} data-testid="gridComboSlots">
            <span className={styles.fieldLabel}>רכיבי עסקית</span>
            {currentSlots.map((slot, idx) => (
              <div key={slot.key} className={styles.comboSlot}>
                <div className={styles.comboSlotRow}>
                  <input
                    type="text"
                    className={styles.selectInput}
                    placeholder="שם רכיב (למשל עיקרית)"
                    maxLength={SLOT_LABEL_MAX}
                    value={slot.slotLabel}
                    disabled={isBusy}
                    onChange={(e) =>
                      updateSlots((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, slotLabel: e.target.value } : s)),
                      )
                    }
                  />
                  <select
                    className={styles.selectInput}
                    value={slot.kind}
                    disabled={isBusy}
                    onChange={(e) => {
                      const nextKind = e.target.value as 'FIXED' | 'CHOICE';
                      updateSlots((prev) =>
                        prev.map((s, i) =>
                          i === idx
                            ? {
                                ...s,
                                kind: nextKind,
                                fixedProductId:
                                  nextKind === 'FIXED' ? (singleProducts[0]?.id ?? null) : null,
                                choiceCategoryId:
                                  nextKind === 'CHOICE' ? (choiceCategories[0]?.id ?? null) : null,
                              }
                            : s,
                        ),
                      );
                    }}
                  >
                    <option value="FIXED">מוצר קבוע</option>
                    <option value="CHOICE">בחירה מקטגוריה</option>
                  </select>
                </div>

                <div className={styles.comboSlotRow}>
                  {slot.kind === 'FIXED' ? (
                    <select
                      className={styles.selectInput}
                      value={slot.fixedProductId ?? ''}
                      disabled={isBusy}
                      onChange={(e) =>
                        updateSlots((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, fixedProductId: Number(e.target.value) } : s,
                          ),
                        )
                      }
                    >
                      {singleProducts.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      className={styles.selectInput}
                      value={slot.choiceCategoryId ?? ''}
                      disabled={isBusy}
                      onChange={(e) =>
                        updateSlots((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, choiceCategoryId: Number(e.target.value) } : s,
                          ),
                        )
                      }
                    >
                      {choiceCategories.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          {cc.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className={styles.comboActions}>
                    <Button
                      variant="ghost"
                      disabled={isBusy || idx === 0}
                      onClick={() => handleMoveSlot(idx, -1)}
                      aria-label="הזז למעלה"
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={isBusy || idx === currentSlots.length - 1}
                      onClick={() => handleMoveSlot(idx, 1)}
                      aria-label="הזז למטה"
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() =>
                        updateSlots((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="הסר רכיב"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            <div className={styles.comboActions}>
              <Button variant="secondary" disabled={isBusy} onClick={handleAddSlot}>
                <Plus size={16} aria-hidden="true" />
                הוספת רכיב
              </Button>
              {comboDraft !== null ? (
                <Button loading={setCombo.isPending} onClick={() => void handleSaveCombo()}>
                  שמירת רכיבים
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className={styles.rowFooter}>
          <Button
            variant="secondary"
            disabled={isBusy}
            onClick={() => setEditOpen(true)}
            data-testid="btnEditItem"
          >
            עריכת שם ותיאור
          </Button>
          <Button
            variant="danger"
            disabled={isBusy}
            onClick={() => setDeleteOpen(true)}
            data-testid="btnDeleteItem"
          >
            מחיקה
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="מחיקת פריט"
        message={`למחוק את "${product.name}"? אי אפשר לבטל את המחיקה. הזמנות קודמות ודוחות לא ישתנו.`}
        confirmLabel="מחיקה"
        danger
        loading={deleteProduct.isPending}
        onConfirm={handleDelete}
      />

      {editOpen ? (
        <EditItemModal
          title="עריכת פריט"
          name={product.name}
          nameMax={PRODUCT_NAME_MAX}
          nameValidator={productNameValidator}
          description={product.description}
          onSave={(data) => updateProduct.mutateAsync({ id: product.id, data }).then(flashSaved)}
          onClose={() => setEditOpen(false)}
        />
      ) : null}
    </Card>
  );
}
