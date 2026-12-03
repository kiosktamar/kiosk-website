'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { Button, Card, PageHeader, PasswordField, TextField, useToast } from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useSessionUser } from '@/lib/client/session';
import { useChangePassword, useUpdateName } from '@/lib/client/studentQueries';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { NAME_MAX, NAME_MIN, PASSWORD_MAX, PASSWORD_MIN } from '@/lib/contracts/limits';
import { PhoneNumber } from '@/lib/domain/PhoneNumber';
import styles from './AccountView.module.css';

export function AccountView() {
  const user = useSessionUser();
  const router = useRouter();
  const toast = useToast();

  const updateName = useUpdateName();
  const changePassword = useChangePassword();

  const [fullName, setFullName] = useState(user.fullName);
  const [nameError, setNameError] = useState<string | undefined>(undefined);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [currentPasswordError, setCurrentPasswordError] = useState<string | undefined>(undefined);
  const [newPasswordError, setNewPasswordError] = useState<string | undefined>(undefined);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | undefined>(undefined);

  const formattedPhone = PhoneNumber.tryParse(user.phone)?.format() ?? user.phone;

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (trimmed.length < NAME_MIN || trimmed.length > NAME_MAX) {
      setNameError(`יש להזין שם באורך ${NAME_MIN} עד ${NAME_MAX} תווים`);
      return;
    }
    setNameError(undefined);

    try {
      await updateName.mutateAsync({ fullName: trimmed });
      toast.success('השם עודכן');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setNameError(err.message);
      } else {
        toast.error(SERVER_ERRORS.INTERNAL.message);
      }
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setCurrentPasswordError(undefined);
    setNewPasswordError(undefined);
    setConfirmPasswordError(undefined);

    if (newPassword.length < PASSWORD_MIN || newPassword.length > PASSWORD_MAX) {
      setNewPasswordError(`הסיסמה חייבת להיות באורך ${PASSWORD_MIN} עד ${PASSWORD_MAX} תווים`);
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setConfirmPasswordError('הסיסמאות אינן תואמות');
      return;
    }

    try {
      await changePassword.mutateAsync({
        currentPassword,
        newPassword,
        newPasswordConfirm,
      });
      toast.success('הסיסמה הוחלפה. שאר המכשירים נותקו');
      setCurrentPassword('');
      setNewPassword('');
      setNewPasswordConfirm('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'INVALID_CURRENT_PASSWORD') {
          setCurrentPasswordError(err.message);
        } else if (err.code === 'PASSWORD_MISMATCH') {
          setConfirmPasswordError(err.message);
        } else {
          toast.error(err.message);
        }
      } else {
        toast.error(SERVER_ERRORS.INTERNAL.message);
      }
    }
  };

  return (
    <>
      <PageHeader title="חשבון" actions={<LogoutButton />} />

      <div className={styles.sections}>
        <Card className={styles.card}>
          <div className={styles.phoneRow}>
            <span className={styles.phoneLabel}>מספר טלפון</span>
            <span className={styles.phoneValue} dir="ltr" data-testid="lblPhone">
              {formattedPhone}
            </span>
          </div>

          <form className={styles.form} onSubmit={(e) => void handleSaveName(e)} noValidate>
            <TextField
              label="שם מלא"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (nameError) setNameError(undefined);
              }}
              error={nameError}
              data-testid="txtName"
            />
            <Button
              type="submit"
              loading={updateName.isPending}
              data-testid="btnSaveName"
            >
              שמירת שם
            </Button>
          </form>
        </Card>

        <Card className={styles.card}>
          <h2 className={styles.cardTitle}>החלפת סיסמה</h2>
          <form className={styles.form} onSubmit={(e) => void handleChangePassword(e)} noValidate>
            <PasswordField
              label="סיסמה נוכחית"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                if (currentPasswordError) setCurrentPasswordError(undefined);
              }}
              error={currentPasswordError}
              data-testid="txtCurrentPassword"
            />
            <PasswordField
              label="סיסמה חדשה"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (newPasswordError) setNewPasswordError(undefined);
              }}
              error={newPasswordError}
              data-testid="txtNewPassword"
            />
            <PasswordField
              label="אימות סיסמה חדשה"
              autoComplete="new-password"
              value={newPasswordConfirm}
              onChange={(e) => {
                setNewPasswordConfirm(e.target.value);
                if (confirmPasswordError) setConfirmPasswordError(undefined);
              }}
              error={confirmPasswordError}
              data-testid="txtNewPasswordRe"
            />
            <Button
              type="submit"
              variant="secondary"
              loading={changePassword.isPending}
              data-testid="btnChangePassword"
            >
              שינוי סיסמה
            </Button>
          </form>
        </Card>
      </div>
    </>
  );
}
