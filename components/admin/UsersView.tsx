'use client';

import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorState,
  Skeleton,
  TextField,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/client/api';
import {
  useResetUserPassword,
  useUpdateUserActive,
  useUserSearch,
} from '@/lib/client/adminQueries';
import { phoneValidator } from '@/lib/client/validators';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { DEFAULT_RESET_PASSWORD } from '@/lib/contracts/limits';
import { IsraelTime } from '@/lib/domain/IsraelTime';
import { PhoneNumber } from '@/lib/domain/PhoneNumber';
import styles from './UsersView.module.css';

export function UsersView() {
  const toast = useToast();
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const [searchedPhone, setSearchedPhone] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmBlockOpen, setConfirmBlockOpen] = useState(false);

  const userQuery = useUserSearch(searchedPhone);
  const resetPassword = useResetUserPassword();
  const updateActive = useUpdateUserActive();

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const parsed = PhoneNumber.tryParse(phoneInput);
    if (!parsed) {
      setPhoneError(phoneValidator.validate(phoneInput));
      return;
    }
    setPhoneError(undefined);
    setSearchedPhone(parsed.value);
  };

  const user = userQuery.data?.user;
  const formattedPhone = user
    ? (PhoneNumber.tryParse(user.phone)?.format() ?? user.phone)
    : '';

  const handleConfirmReset = async () => {
    if (!user) return;
    try {
      await resetPassword.mutateAsync(user.id);
      toast.success(`הסיסמה אופסה ל-${DEFAULT_RESET_PASSWORD}`);
      setConfirmResetOpen(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const handleToggleActive = async (nextActive: boolean) => {
    if (!user) return;
    try {
      await updateActive.mutateAsync({ id: user.id, isActive: nextActive });
      toast.success(nextActive ? 'החסימה בוטלה' : 'המשתמש נחסם');
      setConfirmBlockOpen(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
    }
  };

  const isNotFound =
    userQuery.isError &&
    userQuery.error instanceof ApiError &&
    userQuery.error.code === 'USER_NOT_FOUND';

  return (
    <div className={styles.stack}>
      <Card>
        <form className={styles.searchForm} onSubmit={handleSearch}>
          <TextField
            type="tel"
            inputMode="tel"
            dir="ltr"
            className={styles.phoneInput}
            label="מספר טלפון של התלמיד"
            placeholder="050-000-0000"
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              setPhoneError(undefined);
            }}
            error={phoneError}
            data-testid="txtPhoneNumber"
          />
          <Button type="submit" loading={userQuery.isFetching} data-testid="btnSearch">
            חיפוש
          </Button>
        </form>
      </Card>

      {userQuery.isFetching && !user ? <Skeleton variant="card" /> : null}

      {isNotFound ? (
        <Card>
          <p className={styles.notFound} role="status">
            {SERVER_ERRORS.USER_NOT_FOUND.message}
          </p>
        </Card>
      ) : null}

      {userQuery.isError && !isNotFound ? (
        <ErrorState
          message={
            userQuery.error instanceof ApiError
              ? userQuery.error.message
              : SERVER_ERRORS.INTERNAL.message
          }
          onRetry={() => void userQuery.refetch()}
        />
      ) : null}

      {user && !userQuery.isError ? (
        <Card data-testid="cardUser">
          <div className={styles.userHeader}>
            <div>
              <h2 className={styles.userName}>{user.fullName}</h2>
              <p className={styles.userMeta} dir="ltr">
                {formattedPhone}
              </p>
              <p className={styles.userMeta}>
                נרשם ב-{IsraelTime.formatFullDate(user.createdAt)}
              </p>
            </div>
            <Badge tone={user.isActive ? 'success' : 'danger'}>
              {user.isActive ? 'פעיל' : 'חסום'}
            </Badge>
          </div>

          <div className={styles.userActions}>
            <Button
              variant="secondary"
              onClick={() => setConfirmResetOpen(true)}
              disabled={resetPassword.isPending}
              data-testid="btnResetPassword"
            >
              איפוס סיסמה
            </Button>
            <Button
              variant={user.isActive ? 'danger' : 'primary'}
              loading={updateActive.isPending}
              onClick={() => {
                if (user.isActive) {
                  setConfirmBlockOpen(true);
                } else {
                  void handleToggleActive(true);
                }
              }}
              data-testid="btnToggleActive"
            >
              {user.isActive ? 'חסימה' : 'ביטול חסימה'}
            </Button>
          </div>
        </Card>
      ) : null}

      {user ? (
        <>
          <ConfirmDialog
            open={confirmResetOpen}
            onClose={() => setConfirmResetOpen(false)}
            title="איפוס סיסמה"
            message={`לאפס את הסיסמה של ${user.fullName} ל-${DEFAULT_RESET_PASSWORD}? כל המכשירים שלו יתנתקו.`}
            confirmLabel="איפוס סיסמה"
            danger
            loading={resetPassword.isPending}
            onConfirm={handleConfirmReset}
          />

          <ConfirmDialog
            open={confirmBlockOpen}
            onClose={() => setConfirmBlockOpen(false)}
            title="חסימת משתמש"
            message={`לחסום את ${user.fullName}? הוא יתנתק ולא יוכל להתחבר`}
            confirmLabel="חסימה"
            danger
            loading={updateActive.isPending}
            onConfirm={() => handleToggleActive(false)}
          />
        </>
      ) : null}
    </div>
  );
}
