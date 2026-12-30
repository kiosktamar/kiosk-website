'use client';

import { useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, TextField, useToast } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useCreateCategory, useUpdateCategory } from '@/lib/client/adminQueries';
import { categoryNameValidator } from '@/lib/client/validators';
import type { AdminCategoryInfoDTO } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { CATEGORY_NAME_MAX } from '@/lib/contracts/limits';
import styles from './InventoryView.module.css';

interface CategoryModalProps {
  /** The category to edit, or null to add a new one. */
  category: AdminCategoryInfoDTO | null;
  onClose: () => void;
  onSaved: (categoryId: number) => void;
}

export function CategoryModal({ category, onClose, onSaved }: CategoryModalProps) {
  const toast = useToast();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const [name, setName] = useState(category?.name ?? '');
  const [allowsToppings, setAllowsToppings] = useState(category?.allowsToppings ?? false);
  const [allowsSauces, setAllowsSauces] = useState(category?.allowsSauces ?? false);
  const [nameError, setNameError] = useState<string | undefined>();
  const isPending = createCategory.isPending || updateCategory.isPending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const error = categoryNameValidator.validate(name);
    setNameError(error);
    if (error) return;

    const data = { name: name.trim(), allowsToppings, allowsSauces };
    try {
      const res = category
        ? await updateCategory.mutateAsync({ id: category.id, data })
        : await createCategory.mutateAsync(data);
      toast.success(category ? 'הקטגוריה עודכנה' : 'הקטגוריה נוספה');
      onSaved(res.category.id);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_NAME') setNameError(err.message);
      else toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={category ? 'עריכת קטגוריה' : 'הוספת קטגוריה'}
      data-testid="modalCategory"
    >
      <form className={styles.dialogForm} onSubmit={(e) => void handleSubmit(e)} noValidate>
        <TextField
          label="שם הקטגוריה"
          required
          value={name}
          maxLength={CATEGORY_NAME_MAX}
          onChange={(e) => {
            setName(e.target.value);
            setNameError(undefined);
          }}
          error={nameError}
          data-testid="txtCategoryName"
        />
        <Checkbox checked={allowsToppings} onChange={setAllowsToppings} label="אפשר לבחור תוספות" />
        <Checkbox checked={allowsSauces} onChange={setAllowsSauces} label="אפשר לבחור רטבים" />
        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            ביטול
          </Button>
          <Button type="submit" loading={isPending}>
            שמירה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
