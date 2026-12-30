'use client';

import { useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  Button,
  Card,
  Checkbox,
  Dialog,
  ErrorState,
  PasswordField,
  Skeleton,
  Switch,
  TextField,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import { useChangeAdminPassword, useUpdateKiosk } from '@/lib/client/adminQueries';
import { useKioskStatus } from '@/lib/client/hooks';
import {
  adminPasswordValidator,
  currentPasswordValidator,
  validatePasswordConfirm,
} from '@/lib/client/validators';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { ADMIN_PASSWORD_MIN, PASSWORD_MAX } from '@/lib/contracts/limits';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import styles from './ManageView.module.css';

function ChangeAdminPasswordDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const mutation = useChangeAdminPassword();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('');
  const [currentError, setCurrentError] = useState<string | undefined>();
  const [newError, setNewError] = useState<string | undefined>();
  const [confirmError, setConfirmError] = useState<string | undefined>();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const currentFieldError = currentPasswordValidator.validate(currentPassword);
    const newFieldError = adminPasswordValidator.validate(newPassword);
    const confirmFieldError = validatePasswordConfirm(newPassword, newPasswordConfirm);
    setCurrentError(currentFieldError);
    setNewError(newFieldError);
    setConfirmError(confirmFieldError);
    if (currentFieldError || newFieldError || confirmFieldError) return;

    try {
      await mutation.mutateAsync({
        currentPassword,
        newPassword,
        newPasswordConfirm,
      });
      toast.success('סיסמת המנהל הוחלפה');
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'INVALID_CURRENT_PASSWORD') {
          setCurrentError(err.message);
        } else if (err.code === 'PASSWORD_MISMATCH') {
          setConfirmError(err.message);
        } else {
          toast.error(err.message);
        }
      } else {
        toast.error(SERVER_ERRORS.INTERNAL.message);
      }
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="החלפת סיסמת מנהל">
      <p className={styles.warningBanner}>
        החלפת הסיסמה תנתק את כל מכשירי הצוות האחרים. המכשיר הזה יישאר מחובר.
      </p>
      <form className={styles.dialogForm} onSubmit={(e) => void handleSubmit(e)}>
        <PasswordField
          label="סיסמה נוכחית"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          error={currentError}
          autoComplete="current-password"
          maxLength={PASSWORD_MAX}
        />
        <PasswordField
          label="סיסמה חדשה"
          hint={`לפחות ${ADMIN_PASSWORD_MIN} תווים`}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          error={newError}
          autoComplete="new-password"
          maxLength={PASSWORD_MAX}
        />
        <PasswordField
          label="אימות סיסמה חדשה"
          value={newPasswordConfirm}
          onChange={(e) => setNewPasswordConfirm(e.target.value)}
          error={confirmError}
          autoComplete="new-password"
          maxLength={PASSWORD_MAX}
        />
        <div className={styles.dialogActions}>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            ביטול
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            שמירה
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ManageView() {
  const toast = useToast();
  const kioskQuery = useKioskStatus();
  const updateKiosk = useUpdateKiosk();

  const [manualCloseEnabled, setManualCloseEnabled] = useState(false);
  const [timeDraft, setTimeDraft] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | undefined>();
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  const isOpen = kioskQuery.data?.open ?? false;
  const serverClosesAt = kioskQuery.data?.closesAt ?? null;
  const closeTimeChecked = isOpen && (Boolean(serverClosesAt) || manualCloseEnabled);
  const displayedTime =
    timeDraft ?? (serverClosesAt ? IsraelTime.formatTime(serverClosesAt) : '');

  const handleToggleKiosk = async (nextOpen: boolean) => {
    setTimeError(undefined);
    setManualCloseEnabled(false);
    setTimeDraft(null);
    try {
      await updateKiosk.mutateAsync({ isOpen: nextOpen, closesAt: null });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleToggleCloseTime = async (checked: boolean) => {
    setTimeError(undefined);
    if (checked) {
      setManualCloseEnabled(true);
      return;
    }

    setManualCloseEnabled(false);
    setTimeDraft(null);
    if (serverClosesAt) {
      try {
        await updateKiosk.mutateAsync({ isOpen: true, closesAt: null });
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
      }
    }
  };

  const saveClosingTime = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;

    const now = new Date();
    let closesAt: Date;
    try {
      closesAt = IsraelTime.wallTimeToUtc(trimmed, now);
    } catch {
      setTimeError(SERVER_ERRORS.INVALID_CLOSE_TIME.message);
      return;
    }

    if (!IsraelTime.isValidClosingTime(closesAt, now)) {
      setTimeError(SERVER_ERRORS.INVALID_CLOSE_TIME.message);
      return;
    }

    setTimeError(undefined);
    try {
      await updateKiosk.mutateAsync({
        isOpen: true,
        closesAt: closesAt.toISOString(),
      });
      setTimeDraft(null);
      setManualCloseEnabled(false);
      toast.success('שעת הסגירה נשמרה');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleTimeKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void saveClosingTime(displayedTime);
    }
  };

  if (kioskQuery.isPending) {
    return (
      <div className={styles.stack}>
        <Skeleton variant="card" count={2} />
      </div>
    );
  }

  if (kioskQuery.isError) {
    return (
      <ErrorState
        message="לא הצלחנו לטעון את מצב הקיוסק"
        onRetry={() => void kioskQuery.refetch()}
      />
    );
  }

  return (
    <div className={styles.stack}>
      <Card>
        <h2 className={styles.sectionTitle}>מצב הקיוסק</h2>
        <Switch
          checked={isOpen}
          disabled={updateKiosk.isPending}
          onChange={(next) => void handleToggleKiosk(next)}
          label="הקיוסק פתוח"
          data-testid="switchKioskStatus"
        />
        <p className={styles.helperText}>
          סגירה לא מבטלת הזמנות פתוחות; ממשיכים לטפל בהן
        </p>

        {isOpen ? (
          <div className={styles.closeTimeBlock}>
            <Checkbox
              checked={closeTimeChecked}
              disabled={updateKiosk.isPending}
              onChange={(checked) => void handleToggleCloseTime(checked)}
              label="סגירה אוטומטית בשעה"
              data-testid="chkCloseTime"
            />

            {closeTimeChecked ? (
              <div className={styles.timeInput}>
                <TextField
                  type="time"
                  label="שעת סגירה (שעון ישראל)"
                  value={displayedTime}
                  disabled={updateKiosk.isPending}
                  onChange={(e) => {
                    setTimeDraft(e.target.value);
                    setTimeError(undefined);
                  }}
                  onBlur={() => void saveClosingTime(displayedTime)}
                  onKeyDown={handleTimeKeyDown}
                  error={timeError}
                  data-testid="timeKioskClose"
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className={styles.sectionTitle}>משתמשים ואבטחה</h2>
        <div className={styles.actionsList}>
          <Link href="/admin/manage/users" data-testid="btnUsers">
            <Button variant="secondary" fullWidth>
              ניהול משתמשים
            </Button>
          </Link>
          <Button
            variant="secondary"
            fullWidth
            onClick={() => setPasswordDialogOpen(true)}
            data-testid="btnChangeAdminPassword"
          >
            החלפת סיסמת מנהל
          </Button>
        </div>
      </Card>

      {passwordDialogOpen ? (
        <ChangeAdminPasswordDialog
          open={passwordDialogOpen}
          onClose={() => setPasswordDialogOpen(false)}
        />
      ) : null}
    </div>
  );
}
