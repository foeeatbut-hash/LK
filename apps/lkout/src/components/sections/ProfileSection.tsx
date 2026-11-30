import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  MonitorSmartphone,
  ShieldCheck,
  Smartphone,
  User,
} from 'lucide-react';
import {
  ApiError,
  ROLE_TITLES,
  changePassword,
  revokeOtherSessions,
  updateMyProfile,
} from '../../api';
import type { EngineeringSection, UserProfile, UserSession } from '../../types/hvac';
import { formatDateTimeRu, formatRelativeTimeRu } from '../../utils/timeFormat';

interface ProfileSectionProps {
  currentUser: UserProfile;
  sessions: UserSession[];
  onRefresh: () => Promise<void>;
  onSignOut: () => void;
}

const SECTIONS: EngineeringSection[] = ['ОВиК', 'ДУ', 'Холод', 'КИПиА', 'Менеджер'];
const INPUT_CLASS =
  'w-full h-9 px-3 text-sm bg-[var(--surface)] border border-[var(--line-2)] rounded-lg text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)]';

export const ProfileSection: React.FC<ProfileSectionProps> = ({
  currentUser,
  sessions,
  onRefresh,
  onSignOut,
}) => {
  const [name, setName] = useState(currentUser.name);
  const [section, setSection] = useState<EngineeringSection>(currentUser.section ?? 'ОВиК');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passNotice, setPassNotice] = useState<string | null>(null);
  const [passError, setPassError] = useState<string | null>(null);

  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mailPrefs, setMailPrefs] = useState<{ request: boolean; position: boolean; message: boolean }>({
    request: true,
    position: true,
    message: true,
  });
  const [mailNotice, setMailNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/mail/preferences', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.preferences) setMailPrefs(data.preferences);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleToggleMailPref = async (key: 'request' | 'position' | 'message') => {
    const next = { ...mailPrefs, [key]: !mailPrefs[key] };
    setMailPrefs(next);
    setMailNotice(null);
    try {
      const r = await fetch('/api/mail/preferences', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: next[key] }),
      });
      if (r.ok) setMailNotice('Настройки писем сохранены.');
    } catch {
      // В локальном режиме без сервера оставляем выбор в состоянии компонента.
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileNotice(null);
    setBusy(true);
    try {
      await updateMyProfile({ name, section });
      await onRefresh();
      setProfileNotice('Профиль обновлён.');
    } catch (err) {
      setProfileError(err instanceof ApiError ? err.message : 'Не удалось сохранить профиль.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(null);
    setPassNotice(null);
    if (newPass !== confirmPass) {
      setPassError('Новый пароль и подтверждение не совпадают.');
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPass, newPass);
      await onRefresh();
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      setPassNotice('Пароль изменён. На других устройствах нужно войти заново.');
    } catch (err) {
      setPassError(err instanceof ApiError ? err.message : 'Не удалось изменить пароль.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeOthers = async () => {
    setBusy(true);
    try {
      await revokeOtherSessions();
      await onRefresh();
      setSessionNotice('Все остальные сессии завершены.');
    } finally {
      setBusy(false);
    }
  };

  const otherSessionsCount = sessions.filter((s) => !s.current).length;

  return (
    <div className="space-y-6">
      {/* Header identity block */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--line)]">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 rounded-full bg-[var(--accent)] text-[var(--accent-on)] text-sm font-bold flex items-center justify-center shrink-0">
            {currentUser.initials}
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--text)] truncate">{currentUser.name}</h2>
            <p className="text-xs text-[var(--text-2)] mt-0.5">
              {ROLE_TITLES[currentUser.role]} · {currentUser.orgName}
            </p>
            <p className="text-xs font-mono-tech text-[var(--text-3)] mt-0.5">
              {currentUser.email}
              {currentUser.accessGrantedAt
                ? ` · доступ с ${formatDateTimeRu(currentUser.accessGrantedAt)}`
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--rose-text)] bg-[var(--rose-soft)] hover:opacity-90 border border-[var(--line)] rounded-lg cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Выйти из аккаунта</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Profile edit + Password change */}
        <div className="lg:col-span-7 space-y-6">
          {/* Edit profile */}
          <form
            onSubmit={handleSaveProfile}
            className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <User className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <h3>Данные профиля</h3>
            </div>

            {profileError && (
              <div role="alert" className="p-2.5 bg-[var(--rose-soft)] rounded-lg text-xs text-[var(--rose-text)] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{profileError}</span>
              </div>
            )}
            {profileNotice && (
              <div role="status" className="p-2.5 bg-[var(--green-soft)] rounded-lg text-xs text-[var(--green-text)] flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{profileNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-[var(--text-2)] mb-1">
                  Имя и фамилия
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="prof-section" className="block text-xs font-medium text-[var(--text-2)] mb-1">
                  Основной раздел
                </label>
                <select
                  id="prof-section"
                  value={section}
                  onChange={(e) => setSection(e.target.value as EngineeringSection)}
                  className={INPUT_CLASS}
                >
                  {SECTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[var(--side)] border border-[var(--line)] rounded-lg p-3">
              <div>
                <p className="text-[var(--text-3)]">Организация</p>
                <p className="font-semibold text-[var(--text)] mt-0.5">{currentUser.orgName}</p>
              </div>
              <div>
                <p className="text-[var(--text-3)]">Куратор / менеджер ВЕЗА</p>
                <p className="font-semibold text-[var(--text)] mt-0.5">
                  {currentUser.assignedManagerName || 'Внутренняя команда ВЕЗА'}
                </p>
              </div>
              {currentUser.referralSource && (
                <div className="sm:col-span-2 pt-2 border-t border-[var(--line)]">
                  <p className="text-[var(--text-3)]">Источник подключения</p>
                  <p className="text-[var(--text)] mt-0.5">{currentUser.referralSource}</p>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
              >
                Сохранить изменения
              </button>
            </div>
          </form>

          {/* Change password */}
          <form
            onSubmit={handleChangePassword}
            className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <KeyRound className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <h3>Смена пароля</h3>
            </div>

            {passError && (
              <div role="alert" className="p-2.5 bg-[var(--rose-soft)] rounded-lg text-xs text-[var(--rose-text)] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{passError}</span>
              </div>
            )}
            {passNotice && (
              <div role="status" className="p-2.5 bg-[var(--green-soft)] rounded-lg text-xs text-[var(--green-text)] flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{passNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="pass-cur" className="block text-xs font-medium text-[var(--text-2)] mb-1">
                  Текущий пароль
                </label>
                <input
                  id="pass-cur"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="pass-new" className="block text-xs font-medium text-[var(--text-2)] mb-1">
                  Новый пароль
                </label>
                <input
                  id="pass-new"
                  type="password"
                  autoComplete="new-password"
                  maxLength={200}
                  required
                  minLength={8}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label htmlFor="pass-confirm" className="block text-xs font-medium text-[var(--text-2)] mb-1">
                  Повтор пароля
                </label>
                <input
                  id="pass-confirm"
                  type="password"
                  autoComplete="new-password"
                  maxLength={200}
                  required
                  minLength={8}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-lg cursor-pointer"
              >
                Обновить пароль
              </button>
            </div>
          </form>
        </div>

        {/* Right column: Active devices & multi-device sessions */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                <MonitorSmartphone className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <h3>Устройства и сессии ({sessions.length})</h3>
              </div>
              <ShieldCheck className="w-4 h-4 text-[var(--green)]" aria-hidden="true" />
            </div>

            {sessionNotice && (
              <div role="status" className="p-2.5 bg-[var(--green-soft)] rounded-lg text-xs text-[var(--green-text)]">
                {sessionNotice}
              </div>
            )}

            <ul className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
              {sessions.map((s) => (
                <li key={s.id} className="py-3 flex items-start gap-2.5 text-xs">
                  {/ipad|iphone|ios|android/i.test(s.deviceLabel) ? (
                    <Smartphone className="w-4 h-4 text-[var(--text-3)] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <Laptop className="w-4 h-4 text-[var(--text-3)] shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[var(--text)] truncate">{s.deviceLabel}</p>
                      {s.current && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--green-text)] whitespace-nowrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--green)]" aria-hidden="true" />
                          текущее
                        </span>
                      )}
                    </div>
                    <p className="text-[var(--text-3)] mt-0.5">
                      {s.location} · активность{' '}
                      <span className="font-mono-tech">{formatRelativeTimeRu(s.lastActiveAt)}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-2">
              {otherSessionsCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRevokeOthers()}
                  className="px-3 py-1.5 text-xs font-medium text-[var(--rose-text)] hover:bg-[var(--rose-soft)] rounded-lg cursor-pointer"
                >
                  Завершить остальные ({otherSessionsCount})
                </button>
              )}
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
              <Mail className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
              <h3>Письма и уведомления</h3>
            </div>
            {mailNotice && (
              <div role="status" className="p-2 bg-[var(--green-soft)] rounded-lg text-xs text-[var(--green-text)]">
                {mailNotice}
              </div>
            )}
            <div className="space-y-2.5 text-xs text-[var(--text-2)]">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mailPrefs.request}
                  onChange={() => void handleToggleMailPref('request')}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>Ход заявок (принята, нужен ответ, результат готов, закрыта)</span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mailPrefs.position}
                  onChange={() => void handleToggleMailPref('position')}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>Решения по позициям (проверена, исправлена, отклонена)</span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mailPrefs.message}
                  onChange={() => void handleToggleMailPref('message')}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>Новые сообщения ВЕЗА (сводкой раз в 10 минут)</span>
              </label>
            </div>
            <p className="text-[11px] text-[var(--text-3)]">
              Обязательные письма (коды, приглашения, сброс пароля и статус доступа) приходят всегда.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
