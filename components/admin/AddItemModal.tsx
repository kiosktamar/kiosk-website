'use client';

import { useState, type FormEvent } from 'react';
import { Button, Dialog, SegmentedControl, TextField, useToast } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useCreateProduct, useCreateTopping, useMenuDraft } from '@/lib/client/adminQueries';
import {
  aiTextValidator,
  priceValidator,
  productNameValidator,
  toppingNameValidator,
} from '@/lib/client/validators';
import type { AdminCategoryDTO, ProductType, ToppingKind } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import {
  AI_TEXT_MAX,
  DESCRIPTION_MAX,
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
  const menuDraft = useMenuDraft();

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

  const [aiText, setAiText] = useState('');
  const [aiError, setAiError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();
  const [priceError, setPriceError] = useState<string | undefined>();

  const handleCategoryChange = (nextCategoryId: number) => {
    setCategoryId(nextCategoryId);
    setProductType(getDefaultProductType(categories, nextCategoryId));
  };

  const handleAiFill = async () => {
    const error = aiTextValidator.validate(aiText);
    setAiError(error);
    if (error) return;

    try {
      const { draft } = await menuDraft.mutateAsync(aiText.trim());
      setName(draft.name);
      setPriceStr(draft.priceAgorot === null ? '' : String(draft.priceAgorot / 100));
      setDescription(draft.description ?? '');
      if (draft.categoryId !== null) setCategoryId(draft.categoryId);
      setProductType(draft.productType);
      setNameError(undefined);
      setPriceError(draft.priceAgorot === null ? 'לא נמצא מחיר בטקסט. יש להזין מחיר' : undefined);
      toast.success('הטופס מולא. יש לבדוק את הפרטים לפני ההוספה');
    } catch (err) {
      setAiError(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nameValidator = isToppingsMode ? toppingNameValidator : productNameValidator;
    const nextNameError = nameValidator.validate(name);
    const nextPriceError = priceValidator.validate(priceStr);
    setNameError(nextNameError);
    setPriceError(nextPriceError);
    if (nextNameError || nextPriceError) return;

    const trimmedName = name.trim();
    const priceAgorot = Money.parseShekelInput(priceStr)!;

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
      <form className={styles.dialogForm} onSubmit={(e) => void handleSubmit(e)} noValidate>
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
            <TextField
              label="מילוי אוטומטי מטקסט חופשי (AI)"
              placeholder="למשל: טוסט גבינה עם זיתים ב-15 שקל"
              hint="הטקסט נשלח לשירות AI חיצוני. אין לכתוב בו פרטים אישיים"
              value={aiText}
              maxLength={AI_TEXT_MAX}
              onChange={(e) => {
                setAiText(e.target.value);
                setAiError(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!menuDraft.isPending) void handleAiFill();
                }
              }}
              error={aiError}
              data-testid="txtAiDraft"
            />
            <Button
              variant="secondary"
              loading={menuDraft.isPending}
              onClick={() => void handleAiFill()}
              data-testid="btnAiFill"
            >
              מילוי הטופס
            </Button>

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
          required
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
          required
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
          <Button type="submit" loading={isPending} disabled={menuDraft.isPending}>
            הוספה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
