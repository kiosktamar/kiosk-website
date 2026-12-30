'use client';

import { useState, type FormEvent } from 'react';
import { Button, Dialog, SegmentedControl, TextField, useToast } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useCreateProduct, useCreateTopping } from '@/lib/client/adminQueries';
import type { AdminCategoryDTO, ProductType, ToppingKind } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import {
  DESCRIPTION_MAX,
  PRICE_MAX_AGOROT,
  PRODUCT_NAME_MAX,
  TOPPING_NAME_MAX,
} from '@/lib/contracts/limits';
import { Money } from '@/lib/domain/Money';
import styles from './InventoryView.module.css';

interface AddItemModalProps {
  open: boolean;
  onClose: () => void;
  categories: AdminCategoryDTO[];
  initialTab: number | 'toppings';
}

function getDefaultProductType(categories: AdminCategoryDTO[], categoryId: number): ProductType {
  const cat = categories.find((c) => c.id === categoryId);
  if (cat && cat.products.length > 0 && cat.products.every((p) => p.type === 'COMBO')) {
    return 'COMBO';
  }
  return 'SINGLE';
}

export function AddItemModal({ open, onClose, categories, initialTab }: AddItemModalProps) {
  const toast = useToast();
  const createProduct = useCreateProduct();
  const createTopping = useCreateTopping();

  const isToppingsMode = initialTab === 'toppings';
  const defaultCategoryId =
    typeof initialTab === 'number' ? initialTab : (categories[0]?.id ?? 0);

  const [categoryId, setCategoryId] = useState<number>(defaultCategoryId);
  const [productType, setProductType] = useState<ProductType>(() =>
    getDefaultProductType(categories, defaultCategoryId),
  );
  const [toppingKind, setToppingKind] = useState<ToppingKind>('TOPPING');
  const [name, setName] = useState('');
  const [priceStr, setPriceStr] = useState(isToppingsMode ? '0' : '');
  const [description, setDescription] = useState('');

  const [nameError, setNameError] = useState<string | undefined>();
  const [priceError, setPriceError] = useState<string | undefined>();

  const handleCategoryChange = (nextCategoryId: number) => {
    setCategoryId(nextCategoryId);
    setProductType(getDefaultProductType(categories, nextCategoryId));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNameError(undefined);
    setPriceError(undefined);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('יש להזין שם');
      return;
    }

    const priceAgorot = Money.parseShekelInput(priceStr);
    if (priceAgorot === null || priceAgorot > PRICE_MAX_AGOROT) {
      setPriceError('יש להזין מחיר תקין בשקלים');
      return;
    }

    try {
      if (isToppingsMode) {
        await createTopping.mutateAsync({
          name: trimmedName,
          kind: toppingKind,
          extraPriceAgorot: priceAgorot,
        });
        toast.success('התוספת נוספה');
      } else {
        await createProduct.mutateAsync({
          categoryId,
          name: trimmedName,
          priceAgorot,
          productType,
          description: description.trim() ? description.trim() : null,
        });
        toast.success('הפריט נוסף');
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'DUPLICATE_NAME') {
          setNameError(err.message);
        } else {
          toast.error(err.message);
        }
      } else {
        toast.error(SERVER_ERRORS.INTERNAL.message);
      }
    }
  };

  const isPending = createProduct.isPending || createTopping.isPending;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isToppingsMode ? 'הוספת תוספת או רוטב' : 'הוספת פריט לתפריט'}
      data-testid="modalAddItem"
    >
      <form className={styles.dialogForm} onSubmit={(e) => void handleSubmit(e)}>
        {isToppingsMode ? (
          <div>
            <span className={styles.fieldLabel}>סוג</span>
            <SegmentedControl<ToppingKind>
              value={toppingKind}
              onChange={setToppingKind}
              options={[
                { value: 'TOPPING', label: 'תוספת' },
                { value: 'SAUCE', label: 'רוטב' },
              ]}
            />
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="add-item-category" className={styles.fieldLabel}>
                קטגוריה
              </label>
              <select
                id="add-item-category"
                className={styles.selectInput}
                value={categoryId}
                onChange={(e) => handleCategoryChange(Number(e.target.value))}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className={styles.fieldLabel}>סוג פריט</span>
              <SegmentedControl<ProductType>
                value={productType}
                onChange={setProductType}
                options={[
                  { value: 'SINGLE', label: 'מוצר בודד' },
                  { value: 'COMBO', label: 'עסקית' },
                ]}
              />
            </div>
          </>
        )}

        <TextField
          label="שם"
          value={name}
          maxLength={isToppingsMode ? TOPPING_NAME_MAX : PRODUCT_NAME_MAX}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(undefined);
          }}
          error={nameError}
        />

        <TextField
          label={isToppingsMode ? 'תוספת מחיר (₪)' : 'מחיר (₪)'}
          inputMode="decimal"
          dir="ltr"
          value={priceStr}
          onChange={(e) => {
            setPriceStr(e.target.value);
            setPriceError(undefined);
          }}
          error={priceError}
        />

        {!isToppingsMode ? (
          <TextField
            label="תיאור (אופציונלי)"
            value={description}
            maxLength={DESCRIPTION_MAX}
            onChange={(e) => setDescription(e.target.value)}
          />
        ) : null}

        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            ביטול
          </Button>
          <Button type="submit" loading={isPending}>
            הוספה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
