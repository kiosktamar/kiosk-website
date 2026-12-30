'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Skeleton,
  Switch,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import {
  useAdminProducts,
  useDeleteCategory,
  useDeleteTopping,
  useUpdateTopping,
} from '@/lib/client/adminQueries';
import { priceValidator, toppingNameValidator } from '@/lib/client/validators';
import type { AdminCategoryDTO, AdminToppingDTO } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { TOPPING_KIND_LABEL } from '@/lib/contracts/labels';
import { PRICE_MAX_AGOROT, PRICE_STEP_AGOROT, TOPPING_NAME_MAX } from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import { AddItemModal } from './AddItemModal';
import { CategoryModal } from './CategoryModal';
import { EditItemModal } from './EditItemModal';
import { InventoryProductRow } from './InventoryProductRow';
import styles from './InventoryView.module.css';

function agorotToShekelInput(agorot: number): string {
  return agorot % 100 === 0 ? String(agorot / 100) : (agorot / 100).toFixed(2);
}

function ToppingRow({ topping }: { topping: AdminToppingDTO }) {
  const toast = useToast();
  const updateTopping = useUpdateTopping();
  const deleteTopping = useDeleteTopping();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [savedVisible, setSavedVisible] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flashSaved = () => {
    setSavedVisible(true);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setSavedVisible(false), 2000);
  };

  const displayedPrice = priceDraft ?? agorotToShekelInput(topping.extraPriceAgorot);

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
    if (nextAgorot === topping.extraPriceAgorot) {
      setPriceDraft(null);
      return;
    }
    try {
      await updateTopping.mutateAsync({
        id: topping.id,
        data: { extraPriceAgorot: nextAgorot },
      });
      setPriceDraft(null);
      flashSaved();
    } catch (err) {
      setPriceDraft(null);
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleToggleAvailable = async (next: boolean) => {
    try {
      await updateTopping.mutateAsync({
        id: topping.id,
        data: { isAvailable: next },
      });
      flashSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteTopping.mutateAsync(topping.id);
      toast.success('התוספת נמחקה');
    } catch (err) {
      setDeleteOpen(false);
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleStep = (delta: number) => {
    const current = Money.parseShekelInput(displayedPrice) ?? topping.extraPriceAgorot;
    const next = Math.max(0, Math.min(PRICE_MAX_AGOROT, current + delta));
    void commitPrice(next);
  };

  return (
    <Card>
      <div className={styles.toppingRow}>
        <div className={styles.rowTitleGroup}>
          <h3 className={styles.rowTitle}>{topping.name}</h3>
          <Badge tone="neutral">{TOPPING_KIND_LABEL[topping.kind]}</Badge>
          {savedVisible ? (
            <span className={styles.savedBadge} role="status">
              נשמר ✓
            </span>
          ) : null}
        </div>

        <div className={styles.toppingControls}>
          <Switch
            checked={topping.isAvailable}
            disabled={updateTopping.isPending}
            onChange={(next) => void handleToggleAvailable(next)}
            label="זמין"
            data-testid="chkToppingAvailable"
          />

          <div className={styles.priceStepper}>
            <button
              type="button"
              className={styles.stepperBtn}
              aria-label="הפחת ₪0.50"
              disabled={updateTopping.isPending}
              onClick={() => handleStep(-PRICE_STEP_AGOROT)}
            >
              -
            </button>
            <input
              type="text"
              inputMode="decimal"
              dir="ltr"
              aria-label="תוספת מחיר"
              className={styles.priceInput}
              value={displayedPrice}
              disabled={updateTopping.isPending}
              onChange={(e) => setPriceDraft(e.target.value)}
              onBlur={commitPriceInput}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitPriceInput();
                }
              }}
            />
            <button
              type="button"
              className={styles.stepperBtn}
              aria-label="הוסף ₪0.50"
              disabled={updateTopping.isPending}
              onClick={() => handleStep(PRICE_STEP_AGOROT)}
            >
              +
            </button>
          </div>

          <Button variant="secondary" onClick={() => setEditOpen(true)} data-testid="btnEditTopping">
            עריכת שם
          </Button>
          <Button variant="danger" onClick={() => setDeleteOpen(true)} data-testid="btnDeleteTopping">
            מחיקה
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="מחיקת תוספת"
        message={`למחוק את "${topping.name}" מכל המוצרים? אי אפשר לבטל את המחיקה. הזמנות קודמות לא ישתנו.`}
        confirmLabel="מחיקה"
        danger
        loading={deleteTopping.isPending}
        onConfirm={handleDelete}
      />

      {editOpen ? (
        <EditItemModal
          title="עריכת שם"
          name={topping.name}
          nameMax={TOPPING_NAME_MAX}
          nameValidator={toppingNameValidator}
          onSave={({ name }) =>
            updateTopping.mutateAsync({ id: topping.id, data: { name } }).then(flashSaved)
          }
          onClose={() => setEditOpen(false)}
        />
      ) : null}
    </Card>
  );
}

function CategoryActions({ category, onEdit }: { category: AdminCategoryDTO; onEdit: () => void }) {
  const toast = useToast();
  const deleteCategory = useDeleteCategory();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const handleDelete = async () => {
    try {
      await deleteCategory.mutateAsync(category.id);
      toast.success('הקטגוריה נמחקה');
    } catch (err) {
      setDeleteOpen(false);
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  return (
    <div className={styles.comboActions}>
      <Button variant="secondary" onClick={onEdit} data-testid="btnEditCategory">
        עריכת הקטגוריה
      </Button>
      <Button variant="danger" onClick={() => setDeleteOpen(true)} data-testid="btnDeleteCategory">
        מחיקת הקטגוריה
      </Button>
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="מחיקת קטגוריה"
        message={`למחוק את הקטגוריה "${category.name}"? אפשר למחוק רק קטגוריה בלי פריטים.`}
        confirmLabel="מחיקה"
        danger
        loading={deleteCategory.isPending}
        onConfirm={handleDelete}
      />
    </div>
  );
}

export function InventoryView() {
  const productsQuery = useAdminProducts();
  const [selectedTab, setSelectedTab] = useState<number | 'toppings' | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [categoryModal, setCategoryModal] = useState<'add' | 'edit' | null>(null);

  if (productsQuery.isPending) {
    return (
      <div className={styles.stack}>
        <Skeleton variant="line" />
        <Skeleton variant="card" count={2} />
      </div>
    );
  }

  if (productsQuery.isError) {
    return (
      <ErrorState
        message={
          productsQuery.error instanceof ApiError
            ? productsQuery.error.message
            : SERVER_ERRORS.INTERNAL.message
        }
        onRetry={() => void productsQuery.refetch()}
      />
    );
  }

  const categories = [...productsQuery.data.categories].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  const toppings = [...productsQuery.data.toppings].sort((a, b) => a.sortOrder - b.sortOrder);

  // A selected category that was removed falls back to the first one
  const activeTab: number | 'toppings' =
    selectedTab === 'toppings' || categories.some((c) => c.id === selectedTab)
      ? selectedTab!
      : (categories[0]?.id ?? 'toppings');

  const allProducts = categories.flatMap((c) => c.products);
  const totalCount = allProducts.length;
  const outCount = allProducts.filter((p) => p.stockStatus === 'OUT_OF_STOCK').length;
  const limitedCount = allProducts.filter((p) => p.stockStatus === 'LIMITED').length;

  const activeCategory =
    typeof activeTab === 'number' ? categories.find((c) => c.id === activeTab) : undefined;

  return (
    <div className={styles.stack}>
      <div className={styles.topBar}>
        <p className={styles.summary} data-testid="txtSummary">
          סה&quot;כ {totalCount} פריטים · {outCount} אזלו · {limitedCount} בכמות מוגבלת
        </p>
        <div className={styles.comboActions}>
          <Button
            variant="secondary"
            onClick={() => setCategoryModal('add')}
            data-testid="btnAddCategory"
          >
            הוספת קטגוריה
          </Button>
          <Button onClick={() => setAddModalOpen(true)} data-testid="btnAddItem">
            {activeTab === 'toppings' ? 'הוספת תוספת או רוטב' : 'הוספת פריט'}
          </Button>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" data-testid="gridCategories">
        {categories.map((cat) => {
          const isSelected = activeTab === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={[styles.tab, isSelected ? styles.tabActive : ''].filter(Boolean).join(' ')}
              onClick={() => setSelectedTab(cat.id)}
            >
              {cat.name}
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'toppings'}
          className={[styles.tab, activeTab === 'toppings' ? styles.tabActive : '']
            .filter(Boolean)
            .join(' ')}
          onClick={() => setSelectedTab('toppings')}
        >
          תוספות ורטבים
        </button>
      </div>

      {activeCategory ? (
        <CategoryActions
          key={activeCategory.id}
          category={activeCategory}
          onEdit={() => setCategoryModal('edit')}
        />
      ) : null}

      <div className={styles.list} data-testid="gridItems">
        {activeTab === 'toppings' ? (
          toppings.length === 0 ? (
            <EmptyState title="אין תוספות או רטבים" />
          ) : (
            toppings.map((t) => <ToppingRow key={t.id} topping={t} />)
          )
        ) : activeCategory ? (
          activeCategory.products.length === 0 ? (
            <EmptyState title="אין פריטים בקטגוריה זו" />
          ) : (
            activeCategory.products.map((product) => (
              <InventoryProductRow
                key={product.id}
                product={product}
                category={activeCategory}
                allCategories={categories}
                allToppings={toppings}
              />
            ))
          )
        ) : null}
      </div>

      {categoryModal ? (
        <CategoryModal
          category={categoryModal === 'edit' ? (activeCategory ?? null) : null}
          onClose={() => setCategoryModal(null)}
          onSaved={(id) => {
            setSelectedTab(id);
            setCategoryModal(null);
          }}
        />
      ) : null}

      {addModalOpen ? (
        <AddItemModal
          key={String(activeTab)}
          open={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          categories={categories}
          initialTab={activeTab}
        />
      ) : null}
    </div>
  );
}
