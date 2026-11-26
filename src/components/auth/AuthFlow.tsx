import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  KeyRound,
  Link2,
  MailCheck,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import {
  ApiError,
  DEMO_DEFAULT_PASSWORD,
  DEMO_MODE,
  ROLE_TITLES,
  completeInviteRegistration,
  confirmPasswordReset,
  fetchAuthOverview,
  requestNewInviteLink,
  requestPasswordReset,
  sendInviteVerificationCode,
  signInWithPassword,
  switchCurrentUser,
  validateInviteToken,
  verifyInviteEmailCode,
  type AuthOverviewData,
  type InviteValidationResult,
} from '../../api';
import type {
  EngineeringSection,
  ReferralSource,
  ThemeMode,
  UserProfile,
} from '../../types/hvac';
import { formatShortDateRu } from '../../utils/timeFormat';

export type AuthScreenMode = 'login' | 'invite' | 'reset';

interface AuthFlowProps {
  initialMode: AuthScreenMode;
  initialInviteToken?: string | null;
  theme: ThemeMode;
  onChangeTheme: (next: ThemeMode) => void;
  onAuthenticated: (user: UserProfile) => void;
  onBackToPortal: () => void;
}

const SECTIONS: EngineeringSection[] = ['ОВиК', 'ДУ', 'Холод', 'КИПиА', 'Менеджер'];
const REFERRAL_SOURCES: ReferralSource[] = [
  'Менеджер ВЕЗА',
  'Коллега в проектной организации',
  'Сайт veza.ru',
  'Семинар / вебинар ВЕЗА',
  'Другое',
];

const INPUT_CLASS =
  'w-full h-10 px-3 text-sm bg-[var(--surface)] border border-[var(--line-2)] rounded-lg text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-65 disabled:bg-[var(--side)]';

export const AuthFlow: React.FC<AuthFlowProps> = ({
  initialMode,
  initialInviteToken,
  theme,
  onChangeTheme,
  onAuthenticated,
  onBackToPortal,
}) => {
  const [mode, setMode] = useState<AuthScreenMode>(initialMode);
  const [inviteToken, setInviteToken] = useState<string>(initialInviteToken ?? '');
  const [overview, setOverview] = useState<AuthOverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState<string>('a.kotova@yugproekt.ru');
  const [loginPassword, setLoginPassword] = useState<string>(DEMO_DEFAULT_PASSWORD);
  const [otherDeviceMode, setOtherDeviceMode] = useState<boolean>(false);

  // Invite flow state
  const [inviteStep, setInviteStep] = useState<'check' | 'verify_email' | 'onboarding'>('check');
  const [inviteCheck, setInviteCheck] = useState<InviteValidationResult | null>(null);
  const [inviteChecking, setInviteChecking] = useState<boolean>(false);
  const [reissueRequested, setReissueRequested] = useState<string | null>(null);
  const [emailCode, setEmailCode] = useState<string>('');
  const [demoEmailCode, setDemoEmailCode] = useState<string | null>(null);

  // First-login onboarding fields
  const [fullName, setFullName] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [section, setSection] = useState<EngineeringSection>('ОВиК');
  const [referralSource, setReferralSource] = useState<ReferralSource>('Менеджер ВЕЗА');
  const [consentAccepted, setConsentAccepted] = useState<boolean>(false);

  // Reset password state
  const [resetEmail, setResetEmail] = useState<string>('a.kotova@yugproekt.ru');
  const [resetStep, setResetStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [resetCode, setResetCode] = useState<string>('');
  const [demoResetCode, setDemoResetCode] = useState<string | null>(null);
  const [resetNewPass, setResetNewPass] = useState<string>('');

  useEffect(() => {
    void fetchAuthOverview()
      .then(setOverview)
      .catch(() => {});
  }, [mode]);

  const inspectToken = useCallback(async (token: string) => {
    setInviteToken(token);
    setMode('invite');
    setInviteStep('check');
    setReissueRequested(null);
    setError(null);
    setNotice(null);
    setInviteChecking(true);
    try {
      const res = await validateInviteToken(token);
      setInviteCheck(res);
      if (res.invite) {
        setFullName(res.invite.recipientName ?? '');
        setSection(res.invite.section ?? 'ОВиК');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось проверить ссылку.');
    } finally {
      setInviteChecking(false);
    }
  }, []);

  useEffect(() => {
    if (initialMode === 'invite' && initialInviteToken) {
      void inspectToken(initialInviteToken);
    } else {
      setMode(initialMode);
    }
  }, [initialMode, initialInviteToken, inspectToken]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const deviceLabel = otherDeviceMode
        ? 'Мобильный браузер · Вход с другого устройства'
        : 'Браузер · Рабочее место';
      const user = await signInWithPassword(loginEmail, loginPassword, deviceLabel);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Ошибка входа. Проверьте данные.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickRoleEntry = async (userId: string) => {
    setError(null);
    setBusy(true);
    try {
      const boot = await switchCurrentUser(userId);
      onAuthenticated(boot.currentUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось войти под выбранной ролью.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEmailVerify = async () => {
    setError(null);
    setBusy(true);
    try {
      const resp = await sendInviteVerificationCode(inviteToken);
      setDemoEmailCode(resp.demoCode);
      setEmailCode('');
      setInviteStep('verify_email');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить код.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await verifyInviteEmailCode(inviteToken, emailCode);
      setInviteStep('onboarding');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Неверный код подтверждения.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Пароли не совпадают.');
      return;
    }
    setBusy(true);
    try {
      const user = await completeInviteRegistration({
        token: inviteToken,
        verificationCode: emailCode,
        fullName,
        password: newPassword,
        section,
        referralSource,
        consentAccepted,
      });
      // Clean ?invite= from URL so page reload stays inside authenticated cabinet
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.toString());
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось завершить регистрацию.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestNewLink = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await requestNewInviteLink(inviteToken, inviteCheck?.invite?.email);
      setReissueRequested(
        `Запрос отправлен менеджеру ВЕЗА (${res.managerName}). Новая одноразовая ссылка на 14 дней придёт на вашу почту.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить запрос.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await requestPasswordReset(resetEmail);
      setDemoResetCode(res.demoCode);
      setResetStep('confirm');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Почта не найдена.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await confirmPasswordReset(resetEmail, resetCode, resetNewPass);
      setResetStep('done');
      setLoginEmail(resetEmail);
      setLoginPassword(resetNewPass);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не удалось сменить пароль.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--desk)] text-[var(--text)] flex flex-col">
      {/* Minimal Flux Top Bar */}
      <header className="h-[52px] bg-[var(--surface)] border-b border-[var(--line)] px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToPortal}
            className="text-base font-extrabold tracking-tight text-[var(--text)] hover:text-[var(--accent)] cursor-pointer"
          >
            ВЕЗА
          </button>
          <span className="h-4 w-px bg-[var(--line)] shrink-0" aria-hidden="true" />
          <span className="text-xs font-medium text-[var(--text-2)] truncate">
            <span className="sm:hidden">Кабинет ОВиК</span>
            <span className="hidden sm:inline">Личный кабинет инженера ОВиК · Пилот</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] bg-[var(--side)] border border-[var(--line)] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{theme === 'dark' ? 'Светлая' : 'Тёмная'}</span>
          </button>

          <button
            type="button"
            onClick={onBackToPortal}
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>На сайт</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-start justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[960px] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Auth Card */}
          <section className="lg:col-span-7 bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6 sm:p-7 space-y-5">
            {error && (
              <div
                role="alert"
                className="p-3 bg-[var(--rose-soft)] border border-[var(--line-2)] rounded-lg flex items-start gap-2 text-xs text-[var(--rose-text)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                aria-live="polite"
                className="p-3 bg-[var(--green-soft)] border border-[var(--line-2)] rounded-lg flex items-start gap-2 text-xs text-[var(--green-text)]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {/* MODE 1: LOGIN */}
            {mode === 'login' && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-bold text-[var(--text)]">Вход в кабинет ВЕЗА</h1>
                  <p className="text-xs text-[var(--text-2)] mt-1 leading-relaxed">
                    На этапе пилота доступ выдаётся по личной одноразовой ссылке от менеджера ВЕЗА
                    или владельца проекта вашей организации.
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-medium text-[var(--text-2)] mb-1"
                    >
                      Рабочая электронная почта
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="name@company.ru"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-[var(--text-2)]"
                      >
                        Пароль
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setResetEmail(loginEmail);
                          setResetStep('request');
                          setMode('reset');
                        }}
                        className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                      >
                        Восстановить пароль
                      </button>
                    </div>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[var(--text-2)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={otherDeviceMode}
                      onChange={(e) => setOtherDeviceMode(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Отметить вход с другого устройства (зафиксировать новую сессию)</span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    <span>{busy ? 'Вход...' : 'Войти в кабинет'}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>

                {/* Manual invite token input */}
                <div className="pt-4 border-t border-[var(--line)] space-y-2">
                  <p className="text-xs font-semibold text-[var(--text-2)]">
                    Есть личная ссылка-приглашение?
                  </p>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Токен или ссылка-приглашение..."
                      aria-label="Код личной ссылки-приглашения"
                      className="w-full sm:flex-1 min-w-0 h-9 px-3 text-xs font-mono-tech bg-[var(--side)] border border-[var(--line)] rounded-lg text-[var(--text)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      disabled={!inviteToken.trim()}
                      onClick={() => {
                        const raw = inviteToken.trim();
                        const match = raw.match(/[?&]invite=([^&]+)/);
                        void inspectToken(match ? decodeURIComponent(match[1]) : raw);
                      }}
                      className="h-9 px-3 text-xs font-semibold text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Открыть ссылку
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* MODE 2: PERSONAL INVITE LINK FLOW */}
            {mode === 'invite' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('login');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ко входу</span>
                  </button>

                  {inviteCheck?.status === 'active' && (
                    <span className="text-[11px] font-mono-tech text-[var(--text-3)]">
                      Шаг{' '}
                      {inviteStep === 'check' ? '1 / 3' : inviteStep === 'verify_email' ? '2 / 3' : '3 / 3'}
                    </span>
                  )}
                </div>

                {inviteChecking ? (
                  <div className="py-8 space-y-3">
                    <div className="h-5 w-48 bg-[var(--side)] rounded animate-pulse" />
                    <div className="h-16 w-full bg-[var(--side)] rounded-lg animate-pulse" />
                  </div>
                ) : !inviteCheck || inviteCheck.status !== 'active' ? (
                  /* Expired / Used / Revoked / Not Found state */
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          inviteCheck?.status === 'used'
                            ? 'bg-[var(--sky)]'
                            : 'bg-[var(--amber)]'
                        }`}
                        aria-hidden="true"
                      />
                      <h1>
                        {inviteCheck?.status === 'expired'
                          ? 'Срок действия ссылки истёк'
                          : inviteCheck?.status === 'used'
                            ? 'Личная ссылка уже использована'
                            : inviteCheck?.status === 'revoked'
                              ? 'Приглашение отозвано'
                              : 'Личная ссылка не найдена'}
                      </h1>
                    </div>

                    <p className="text-sm text-[var(--text-2)] leading-relaxed">
                      {inviteCheck?.message}
                    </p>

                    {inviteCheck?.invite && (
                      <div className="p-3.5 bg-[var(--side)] border border-[var(--line)] rounded-lg text-xs space-y-1">
                        <p className="text-[var(--text)] font-semibold">
                          {inviteCheck.invite.orgName}
                        </p>
                        <p className="text-[var(--text-2)]">
                          Почта: <span className="font-mono-tech">{inviteCheck.invite.email}</span>
                          {inviteCheck.invite.assignedManagerName
                            ? ` · Менеджер ВЕЗА: ${inviteCheck.invite.assignedManagerName}`
                            : ''}
                        </p>
                      </div>
                    )}

                    {reissueRequested ? (
                      <div
                        role="status"
                        className="p-3.5 bg-[var(--green-soft)] border border-[var(--line)] rounded-lg text-xs text-[var(--green-text)] flex items-start gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{reissueRequested}</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRequestNewLink()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Запросить новую ссылку</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode('login')}
                          className="px-4 py-2 text-xs font-semibold text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-lg cursor-pointer"
                        >
                          Войти по почте и паролю
                        </button>
                      </div>
                    )}
                  </div>
                ) : inviteStep === 'check' && inviteCheck.invite ? (
                  /* Step 1: Valid invite welcome screen */
                  <div className="space-y-4">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--green-text)] mb-1">
                        <span className="w-2 h-2 rounded-full bg-[var(--green)]" aria-hidden="true" />
                        Личное приглашение активно
                      </div>
                      <h1 className="text-xl font-bold text-[var(--text)]">
                        Приглашение в кабинет ВЕЗА
                      </h1>
                      <p className="text-xs text-[var(--text-2)] mt-1">
                        Вас пригласил(а) <strong>{inviteCheck.invite.invitedByName}</strong>.
                        Организация и закреплённый менеджер уже настроены.
                      </p>
                    </div>

                    <div className="p-4 bg-[var(--side)] border border-[var(--line)] rounded-xl space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-3)]">Организация</span>
                        <span className="font-semibold text-[var(--text)]">
                          {inviteCheck.invite.orgName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-3)]">Роль</span>
                        <span className="font-semibold text-[var(--text)]">
                          {ROLE_TITLES[inviteCheck.invite.role]}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-3)]">Почта</span>
                        <span className="font-mono-tech text-[var(--text)]">
                          {inviteCheck.invite.email}
                        </span>
                      </div>
                      {inviteCheck.invite.assignedManagerName && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[var(--text-3)]">Менеджер ВЕЗА</span>
                          <span className="text-[var(--text)]">
                            {inviteCheck.invite.assignedManagerName}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-3)]">Действует до</span>
                        <span className="font-mono-tech text-[var(--text-2)]">
                          {formatShortDateRu(inviteCheck.invite.expiresAt)}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStartEmailVerify()}
                      className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
                    >
                      <MailCheck className="w-4 h-4" aria-hidden="true" />
                      <span>Подтвердить почту и продолжить</span>
                    </button>
                  </div>
                ) : inviteStep === 'verify_email' && inviteCheck.invite ? (
                  /* Step 2: Email verification */
                  <form onSubmit={handleVerifyEmailCode} className="space-y-4">
                    <div>
                      <h1 className="text-xl font-bold text-[var(--text)]">Подтверждение почты</h1>
                      <p className="text-xs text-[var(--text-2)] mt-1">
                        Мы отправили 6-значный код на{' '}
                        <strong className="font-mono-tech text-[var(--text)]">
                          {inviteCheck.invite.email}
                        </strong>
                        .
                      </p>
                    </div>

                    {demoEmailCode && (
                      <div className="p-3 bg-[var(--sky-soft)] border border-[var(--line)] rounded-lg text-xs text-[var(--sky-text)] flex items-center justify-between gap-2">
                        <span>
                          Демо-код из письма: <strong className="font-mono-tech">{demoEmailCode}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setEmailCode(demoEmailCode)}
                          className="font-semibold underline cursor-pointer whitespace-nowrap"
                        >
                          Подставить
                        </button>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="verify-code"
                        className="block text-xs font-medium text-[var(--text-2)] mb-1"
                      >
                        Код подтверждения
                      </label>
                      <input
                        id="verify-code"
                        type="text"
                        inputMode="numeric"
                        required
                        value={emailCode}
                        onChange={(e) => setEmailCode(e.target.value)}
                        placeholder="6 цифр из письма"
                        className={`${INPUT_CLASS} font-mono-tech tracking-widest`}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartEmailVerify()}
                        className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                      >
                        Отправить код повторно
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 h-10 inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
                      >
                        <span>Подтвердить</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </form>
                ) : (
                  /* Step 3: First login onboarding */
                  inviteCheck.invite && (
                    <form onSubmit={handleCompleteOnboarding} className="space-y-4">
                      <div>
                        <h1 className="text-xl font-bold text-[var(--text)]">
                          Первый вход · настройка профиля
                        </h1>
                        <p className="text-xs text-[var(--text-2)] mt-1">
                          Организация уже привязана к приглашению. Укажите ваш раздел и задайте
                          пароль для входа с любых устройств.
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor="onboard-org"
                          className="block text-xs font-medium text-[var(--text-2)] mb-1"
                        >
                          Организация (закреплена по приглашению)
                        </label>
                        <div
                          id="onboard-org"
                          className="h-10 px-3 flex items-center justify-between bg-[var(--side)] border border-[var(--line)] rounded-lg text-sm font-medium text-[var(--text)]"
                        >
                          <span className="inline-flex items-center gap-2 truncate">
                            <Building2 className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                            <span className="truncate">{inviteCheck.invite.orgName}</span>
                          </span>
                          <span className="text-[11px] text-[var(--text-3)] whitespace-nowrap ml-2">
                            {ROLE_TITLES[inviteCheck.invite.role]}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="onboard-name"
                            className="block text-xs font-medium text-[var(--text-2)] mb-1"
                          >
                            Имя и фамилия *
                          </label>
                          <input
                            id="onboard-name"
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Напр. Марина Орлова"
                            className={INPUT_CLASS}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="onboard-section"
                            className="block text-xs font-medium text-[var(--text-2)] mb-1"
                          >
                            Основной раздел
                          </label>
                          <select
                            id="onboard-section"
                            value={section}
                            onChange={(e) => setSection(e.target.value as EngineeringSection)}
                            className={INPUT_CLASS}
                          >
                            {SECTIONS.map((sec) => (
                              <option key={sec} value={sec}>
                                {sec}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="onboard-pass"
                            className="block text-xs font-medium text-[var(--text-2)] mb-1"
                          >
                            Пароль (минимум 8 символов) *
                          </label>
                          <input
                            id="onboard-pass"
                            type="password"
                            required
                            minLength={8}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="onboard-pass2"
                            className="block text-xs font-medium text-[var(--text-2)] mb-1"
                          >
                            Повторите пароль *
                          </label>
                          <input
                            id="onboard-pass2"
                            type="password"
                            required
                            minLength={8}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="onboard-ref"
                          className="block text-xs font-medium text-[var(--text-2)] mb-1"
                        >
                          Откуда узнали о кабинете ВЕЗА?
                        </label>
                        <select
                          id="onboard-ref"
                          value={referralSource}
                          onChange={(e) => setReferralSource(e.target.value as ReferralSource)}
                          className={INPUT_CLASS}
                        >
                          {REFERRAL_SOURCES.map((src) => (
                            <option key={src} value={src}>
                              {src}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className="flex items-start gap-2.5 text-xs text-[var(--text-2)] cursor-pointer select-none pt-1">
                        <input
                          type="checkbox"
                          required
                          checked={consentAccepted}
                          onChange={(e) => setConsentAccepted(e.target.checked)}
                          className="mt-0.5 accent-[var(--accent)]"
                        />
                        <span>
                          Соглашаюсь на обработку персональных данных и условия участия в пилоте
                          кабинета ВЕЗА (152-ФЗ).
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={busy || !consentAccepted}
                        className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-55 rounded-lg cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" aria-hidden="true" />
                        <span>Завершить и открыть сводку</span>
                      </button>
                    </form>
                  )
                )}
              </div>
            )}

            {/* MODE 3: PASSWORD RECOVERY */}
            {mode === 'reset' && (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('login');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Вернуться ко входу</span>
                </button>

                <div>
                  <h1 className="text-xl font-bold text-[var(--text)]">Восстановление пароля</h1>
                  <p className="text-xs text-[var(--text-2)] mt-1">
                    Отправим одноразовый код на рабочую почту для установки нового пароля.
                  </p>
                </div>

                {resetStep === 'request' && (
                  <form onSubmit={handleResetRequest} className="space-y-4">
                    <div>
                      <label
                        htmlFor="reset-email"
                        className="block text-xs font-medium text-[var(--text-2)] mb-1"
                      >
                        Электронная почта
                      </label>
                      <input
                        id="reset-email"
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" aria-hidden="true" />
                      <span>Отправить код восстановления</span>
                    </button>
                  </form>
                )}

                {resetStep === 'confirm' && (
                  <form onSubmit={handleResetConfirm} className="space-y-4">
                    {demoResetCode && (
                      <div className="p-3 bg-[var(--sky-soft)] border border-[var(--line)] rounded-lg text-xs text-[var(--sky-text)] flex items-center justify-between gap-2">
                        <span>
                          Демо-код восстановления:{' '}
                          <strong className="font-mono-tech">{demoResetCode}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setResetCode(demoResetCode)}
                          className="font-semibold underline cursor-pointer"
                        >
                          Подставить
                        </button>
                      </div>
                    )}
                    <div>
                      <label
                        htmlFor="reset-code"
                        className="block text-xs font-medium text-[var(--text-2)] mb-1"
                      >
                        Код из письма
                      </label>
                      <input
                        id="reset-code"
                        type="text"
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        className={`${INPUT_CLASS} font-mono-tech`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reset-new-pass"
                        className="block text-xs font-medium text-[var(--text-2)] mb-1"
                      >
                        Новый пароль (минимум 8 символов)
                      </label>
                      <input
                        id="reset-new-pass"
                        type="password"
                        required
                        minLength={8}
                        value={resetNewPass}
                        onChange={(e) => setResetNewPass(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full h-10 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
                    >
                      Сохранить новый пароль
                    </button>
                  </form>
                )}

                {resetStep === 'done' && (
                  <div className="space-y-3">
                    <div className="p-3.5 bg-[var(--green-soft)] border border-[var(--line)] rounded-lg text-xs text-[var(--green-text)] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Пароль обновлён. Теперь можно войти с новым паролем.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMode('login')}
                      className="w-full h-10 text-sm font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
                    >
                      Перейти ко входу
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Right Pilot Verification Panel: Test Invite Links & All 7 Roles */}
          {DEMO_MODE && (
          <aside className="lg:col-span-5 space-y-4">
            {/* Test Personal Links */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Проверка личных ссылок (пилот)</span>
              </div>
              <p className="text-xs text-[var(--text-2)]">
                Откройте готовую ссылку, чтобы проверить регистрацию, истёкшую или уже
                использованную ссылку.
              </p>

              <div className="space-y-1.5">
                {(overview?.sampleInvites ?? []).map((inv) => (
                  <button
                    key={inv.token}
                    type="button"
                    onClick={() => void inspectToken(inv.token)}
                    className="w-full p-2.5 text-left rounded-lg border border-[var(--line)] bg-[var(--side)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[var(--text)] truncate">{inv.orgName}</span>
                      <span className="inline-flex items-center gap-1 shrink-0 text-[11px]">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            inv.status === 'active'
                              ? 'bg-[var(--green)]'
                              : inv.status === 'used'
                                ? 'bg-[var(--sky)]'
                                : 'bg-[var(--amber)]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-[var(--text-2)]">
                          {inv.status === 'active'
                            ? 'активна'
                            : inv.status === 'used'
                              ? 'использована'
                              : inv.status === 'expired'
                                ? 'истекла'
                                : 'отозвана'}
                        </span>
                      </span>
                    </div>
                    <p className="text-[11px] font-mono-tech text-[var(--text-3)] mt-0.5 truncate">
                      {inv.email} · {ROLE_TITLES[inv.role]}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Role Entry for All 7 Roles */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Быстрый вход по ролям (демо-пароль: {DEMO_DEFAULT_PASSWORD})</span>
              </div>
              <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                {(overview?.users ?? []).map((u) => (
                  <div
                    key={u.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text)] truncate">{u.name}</p>
                      <p className="text-[11px] text-[var(--text-3)] truncate">
                        {ROLE_TITLES[u.role]} · {u.orgName}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickRoleEntry(u.id)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-md whitespace-nowrap cursor-pointer"
                    >
                      Войти
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </aside>
          )}
        </div>
      </main>
    </div>
  );
};
