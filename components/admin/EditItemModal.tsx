'use client';

import { useState, type FormEvent } from 'react';
import { Button, Dialog, TextField } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import type { FieldValidator } from '@/lib/client/validators';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { DESCRIPTION_MAX } from '@/lib/contracts/limits';
import styles from './InventoryView.module.css';

interface EditItemModalProps {
  title: string;
  name: string;
  nameMax: number;
  nameValidator: FieldValidator;
  /** Leave out for an item that has no description. */
  description?: string | null;
  onSave: (values: { name: string; description: string | null }) => Promise<unknown>;
  onClose: () => void;
}

/** Edits the texts of a product or a topping. Price and stock are edited in the list itself. */
export function EditItemModal(props: EditItemModalProps) {
  const hasDescription = props.description !== undefined;
  const [name, setName] = useState(props.name);
  const [description, setDescription] = useState(props.description ?? '');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nameError = props.nameValidator.validate(name);
    setError(nameError);
    if (nameError) return;

    setSaving(true);
    try {
      await props.onSave({ name: name.trim(), description: description.trim() || null });
      props.onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={props.onClose} title={props.title} data-testid="modalEditItem">
      <form className={styles.dialogForm} onSubmit={(e) => void handleSubmit(e)} noValidate>
        <TextField
          label="שם"
          required
          value={name}
          maxLength={props.nameMax}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
          error={error}
          data-testid="txtEditName"
        />
        {hasDescription ? (
          <TextField
            label="תיאור (אופציונלי)"
            value={description}
            maxLength={DESCRIPTION_MAX}
            onChange={(e) => setDescription(e.target.value)}
          />
        ) : null}
        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={props.onClose} disabled={saving}>
            ביטול
          </Button>
          <Button type="submit" loading={saving}>
            שמירה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
