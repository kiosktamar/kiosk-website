'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { KioskStatusBar } from '@/components/shell/KioskStatusBar';
import {
  Button,
  Card,
  Dialog,
  PasswordField,
  TextField,
  useToast,
} from '@/components/ui';
import { ApiError, api } from '@/lib/client/api';
import { FLASH_STORAGE_KEY } from '@/lib/client/queryClient';
import { readJson, remove } from '@/lib/client/storage';
import type { AuthResponse, CheckPhoneResponse, Role } from '@/lib/contracts/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';
import { NAME_MAX, NAME_MIN, PASSWORD_MAX, PASSWORD_MIN } from '@/lib/contracts/limits';
import { PhoneNumber } from '@/lib/domain/PhoneNumber';
import styles from './AuthFlow.module.css';

type AuthStep = 'identify' | 'login' | 'register';

export function AuthFlow() {
  const router = useRouter();
  const toast = useToast();

  const [step, setStep] = useState<AuthStep>('identify');
  const [phoneInput, setPhoneInput] = useState('');
  const [parsedPhone, setParsedPhone] = useState<PhoneNumber | null>(null);

  // Identify state
  const [identifyError, setIdentifyError] = useState<string | undefined>();
  const [checkingPhone, setCheckingPhone] = useState(false);

  // Login state
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | undefined>();
  const [loggingIn, setLoggingIn] = useState(false);
  const [defaultPasswordRole, setDefaultPasswordRole] = useState<Role | null>(null);

  // Register state
  const [fullName, setFullName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regFieldErrors, setRegFieldErrors] = useState<{
    fullName?: string;
    password?: string;
    passwordConfirm?: string;
  }>({});
  const [regGeneralError, setRegGeneralError] = useState<string | undefined>();
  const [regPhoneConflict, setRegPhoneConflict] = useState(false);
  const [registering, setRegistering] = useState(false);

  const phoneInputRef = useRef<HTMLInputElement>(null);
  const loginPasswordRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const flash = readJson<string>(FLASH_STORAGE_KEY, 'session');
    if (flash) {
      toast.error(flash);
      remove(FLASH_STORAGE_KEY, 'session');
    }
  }, [toast]);

  useEffect(() => {
    if (step === 'identify') {
      phoneInputRef.current?.focus();
    } else if (step === 'login') {
      loginPasswordRef.current?.focus();
    } else if (step === 'register') {
      nameInputRef.current?.focus();
    }
  }, [step]);

  const goBackToIdentify = () => {
    setStep('identify');
    setLoginPassword('');
    setLoginError(undefined);
    setRegFieldErrors({});
    setRegGeneralError(undefined);
    setRegPhoneConflict(false);
  };

  const handleIdentifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = PhoneNumber.tryParse(phoneInput);
    if (!parsed) {
      setIdentifyError(SERVER_ERRORS.INVALID_PHONE.message);
      return;
    }

    setIdentifyError(undefined);
    setCheckingPhone(true);
    try {
      const res = await api.post<CheckPhoneResponse>('/api/auth/check-phone', {
        phone: parsed.value,
      });
      setParsedPhone(parsed);
      setStep(res.exists ? 'login' : 'register');
    } catch (err) {
      if (err instanceof ApiError) {
        setIdentifyError(err.message);
      } else {
        setIdentifyError(SERVER_ERRORS.INTERNAL.message);
      }
    } finally {
      setCheckingPhone(false);
    }
  };

  const navigateForRole = (role: Role) => {
    router.replace(role === 'ADMIN' ? '/admin/orders' : '/menu');
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsedPhone) return;

    setLoginError(undefined);
    setLoggingIn(true);
    try {
      const res = await api.post<AuthResponse>('/api/auth/login', {
        phone: parsedPhone.value,
        password: loginPassword,
      });
      if (res.isDefaultPassword) {
        setDefaultPasswordRole(res.user.role);
      } else {
        navigateForRole(res.user.role);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setLoginError(err.message);
      } else {
        setLoginError(SERVER_ERRORS.INTERNAL.message);
      }
    } finally {
      setLoggingIn(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsedPhone) return;

    const trimmedName = fullName.trim();
    const fieldErrors: {
      fullName?: string;
      password?: string;
      passwordConfirm?: string;
    } = {};

    if (trimmedName.length < NAME_MIN || trimmedName.length > NAME_MAX) {
      fieldErrors.fullName = `שם מלא חייב להכיל ${NAME_MIN} עד ${NAME_MAX} תווים`;
    }
    if (regPassword.length < PASSWORD_MIN || regPassword.length > PASSWORD_MAX) {
      fieldErrors.password = `הסיסמה חייבת להכיל לפחות ${PASSWORD_MIN} תווים`;
    }
    if (regPasswordConfirm !== regPassword) {
      fieldErrors.passwordConfirm = SERVER_ERRORS.PASSWORD_MISMATCH.message;
    }

    if (Object.keys(fieldErrors).length > 0) {
      setRegFieldErrors(fieldErrors);
      setRegGeneralError(undefined);
      setRegPhoneConflict(false);
      return;
    }

    setRegFieldErrors({});
    setRegGeneralError(undefined);
    setRegPhoneConflict(false);
    setRegistering(true);

    try {
      await api.post<AuthResponse>('/api/auth/register', {
        phone: parsedPhone.value,
        fullName: trimmedName,
        password: regPassword,
        passwordConfirm: regPasswordConfirm,
      });
      router.replace('/menu');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'PHONE_ALREADY_REGISTERED') {
          setRegGeneralError(err.message);
          setRegPhoneConflict(true);
        } else if (err.code === 'PASSWORD_MISMATCH') {
          setRegFieldErrors({ passwordConfirm: err.message });
        } else if (err.code === 'VALIDATION_ERROR' && typeof err.details?.field === 'string') {
          const field = err.details.field;
          if (field === 'fullName' || field === 'password' || field === 'passwordConfirm') {
            setRegFieldErrors({ [field]: err.message });
          } else {
            setRegGeneralError(err.message);
          }
        } else {
          setRegGeneralError(err.message);
        }
      } else {
        setRegGeneralError(SERVER_ERRORS.INTERNAL.message);
      }
    } finally {
      setRegistering(false);
    }
  };

  const canSubmitPhone = PhoneNumber.digitCount(phoneInput) >= 10;

  return (
    <div className={styles.page}>
      <div className={styles.stickyStatus}>
        <KioskStatusBar />
      </div>

      <main className={styles.main}>
        <Card className={styles.card}>
          <div className={styles.brand}>
            <h1 className={styles.title}>Kiosk Tamar</h1>
            <p className={styles.subtitle}>
              {step === 'identify' && 'הזן מספר טלפון כדי להמשיך'}
              {step === 'login' && 'התחברות לחשבון'}
              {step === 'register' && 'יצירת חשבון חדש'}
            </p>
          </div>

          {step === 'identify' ? (
            <form className={styles.form} onSubmit={(e) => void handleIdentifySubmit(e)} noValidate>
              <TextField
                ref={phoneInputRef}
                label="מספר טלפון"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                placeholder="050-000-0000"
                className={styles.phoneInput}
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  if (identifyError) setIdentifyError(undefined);
                }}
                data-testid="txtPhone"
              />
              {identifyError ? (
                <p role="alert" className={styles.errorText} data-testid="lblError">
                  {identifyError}
                </p>
              ) : null}
              <Button
                type="submit"
                fullWidth
                disabled={!canSubmitPhone}
                loading={checkingPhone}
                data-testid="btnSubmitPhone"
              >
                המשך
              </Button>
            </form>
          ) : null}

          {step === 'login' && parsedPhone ? (
            <form className={styles.form} onSubmit={(e) => void handleLoginSubmit(e)} noValidate>
              <div className={styles.phoneHeader}>
                <span className={styles.phoneValue} data-testid="lblPhone">
                  {parsedPhone.format()}
                </span>
                <button
                  type="button"
                  className={styles.backButton}
                  onClick={goBackToIdentify}
                  data-testid="btnBack"
                >
                  לא המספר שלך?
                </button>
              </div>

              <PasswordField
                ref={loginPasswordRef}
                label="סיסמה"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  if (loginError) setLoginError(undefined);
                }}
                data-testid="txtPassword"
              />

              {loginError ? (
                <p role="alert" className={styles.errorText} data-testid="lblError">
                  {loginError}
                </p>
              ) : null}

              <Button
                type="submit"
                fullWidth
                loading={loggingIn}
                disabled={loginPassword.length === 0}
                data-testid="btnSubmitPassword"
              >
                כניסה
              </Button>

              <p className={styles.forgotText} data-testid="lblForgot">
                שכחת סיסמה? פנה לצוות הקיוסק לאיפוס
              </p>
            </form>
          ) : null}

          {step === 'register' && parsedPhone ? (
            <form className={styles.form} onSubmit={(e) => void handleRegisterSubmit(e)} noValidate>
              <div className={styles.phoneHeader}>
                <span className={styles.phoneValue} data-testid="lblPhone">
                  {parsedPhone.format()}
                </span>
                <button
                  type="button"
                  className={styles.backButton}
                  onClick={goBackToIdentify}
                  data-testid="btnBack"
                >
                  לא המספר שלך?
                </button>
              </div>

              <TextField
                ref={nameInputRef}
                label="שם מלא"
                autoComplete="name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (regFieldErrors.fullName) {
                    setRegFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                }}
                error={regFieldErrors.fullName}
                data-testid="txtName"
              />

              <PasswordField
                label="סיסמה"
                autoComplete="new-password"
                hint={`לפחות ${PASSWORD_MIN} תווים`}
                value={regPassword}
                onChange={(e) => {
                  setRegPassword(e.target.value);
                  if (regFieldErrors.password) {
                    setRegFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                error={regFieldErrors.password}
                data-testid="txtPassword"
              />

              <PasswordField
                label="אימות סיסמה"
                autoComplete="new-password"
                value={regPasswordConfirm}
                onChange={(e) => {
                  setRegPasswordConfirm(e.target.value);
                  if (regFieldErrors.passwordConfirm) {
                    setRegFieldErrors((prev) => ({ ...prev, passwordConfirm: undefined }));
                  }
                }}
                error={regFieldErrors.passwordConfirm}
                data-testid="txtPasswordRe"
              />

              {regGeneralError ? (
                <div className={regPhoneConflict ? styles.conflictBox : undefined}>
                  <p role="alert" className={styles.errorText} data-testid="lblError">
                    {regGeneralError}
                  </p>
                  {regPhoneConflict ? (
                    <Button
                      variant="secondary"
                      fullWidth
                      onClick={() => {
                        setRegGeneralError(undefined);
                        setRegPhoneConflict(false);
                        setStep('login');
                      }}
                    >
                      למסך ההתחברות
                    </Button>
                  ) : null}
                </div>
              ) : null}

              <Button type="submit" fullWidth loading={registering} data-testid="btnSubmitRegister">
                הרשמה
              </Button>
            </form>
          ) : null}
        </Card>
      </main>

      <Dialog
        open={defaultPasswordRole !== null}
        onClose={() => {
          if (defaultPasswordRole) {
            const role = defaultPasswordRole;
            setDefaultPasswordRole(null);
            navigateForRole(role);
          }
        }}
        title="החלפת סיסמת ברירת מחדל"
      >
        <div className={styles.dialogBody}>
          <p className={styles.dialogText}>
            הסיסמה שלך היא סיסמת ברירת מחדל. מומלץ להחליף אותה בעמוד החשבון
          </p>
          <div className={styles.dialogActions}>
            <Button
              fullWidth
              onClick={() => {
                const role = defaultPasswordRole;
                setDefaultPasswordRole(null);
                router.replace(role === 'ADMIN' ? '/admin/manage' : '/account');
              }}
            >
              להחלפה עכשיו
            </Button>
            <Button
              variant="secondary"
              fullWidth
              onClick={() => {
                if (defaultPasswordRole) {
                  const role = defaultPasswordRole;
                  setDefaultPasswordRole(null);
                  navigateForRole(role);
                }
              }}
            >
              אחר כך
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
