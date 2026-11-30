import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { fetchPortalCounts, signOut } from './api';
import type { AuthScreenMode } from './components/auth/AuthFlow';
import type { PortalSyncCounts } from './components/cabinet/VezaCabinetApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import type {
  AppView,
  CabinetNavigationIntent,
  ThemeMode,
  UserProfile,
} from './types/hvac';
import { applyThemeToDocument, getInitialTheme } from './utils/theme';

// Три крупных экрана грузятся по мере надобности: вход не тянет код кабинета, кабинет — код портала.
const AuthFlow = lazy(() => import('./components/auth/AuthFlow').then((m) => ({ default: m.AuthFlow })));
const VezaCabinetApp = lazy(() =>
  import('./components/cabinet/VezaCabinetApp').then((m) => ({ default: m.VezaCabinetApp })),
);
const VezaPublicPortal = lazy(() =>
  import('./components/VezaPublicPortal').then((m) => ({ default: m.VezaPublicPortal })),
);

function parseInitialRoute(): {
  view: AppView;
  authMode: AuthScreenMode;
  inviteToken: string | null;
} {
  const params = new URLSearchParams(window.location.search);
  const invite = params.get('invite');
  if (invite) {
    return { view: 'auth', authMode: 'invite', inviteToken: invite };
  }
  if (params.get('auth') === '1') {
    return { view: 'auth', authMode: 'login', inviteToken: null };
  }
  if (params.get('autostart') === '1' || params.has('project')) {
    return { view: 'account', authMode: 'login', inviteToken: null };
  }
  return { view: 'portal', authMode: 'login', inviteToken: null };
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const [initialRoute] = useState(() => parseInitialRoute());
  const [appView, setAppView] = useState<AppView>(initialRoute.view);
  const [authMode, setAuthMode] = useState<AuthScreenMode>(initialRoute.authMode);
  const [inviteToken, setInviteToken] = useState<string | null>(initialRoute.inviteToken);
  const [authKey, setAuthKey] = useState(0);

  // Lazily mount the cabinet on first entry, then preserve workspace state across portal round-trips
  const [cabinetMounted, setCabinetMounted] = useState<boolean>(
    initialRoute.view === 'account',
  );
  const [cabinetSessionKey, setCabinetSessionKey] = useState(0);

  const [cabinetIntent, setCabinetIntent] = useState<CabinetNavigationIntent>({
    section: 'summary',
  });
  const [navigationTick, setNavigationTick] = useState(0);

  // Loaded asynchronously from src/api — zero hardcoded fallback counts or names
  const [authenticated, setAuthenticated] = useState<boolean>(true);
  const [counts, setCounts] = useState<PortalSyncCounts>({
    drafts: 0,
    unread: 0,
    userLabel: '',
  });

  useEffect(() => {
    let active = true;
    void fetchPortalCounts()
      .then((res) => {
        if (!active) return;
        setAuthenticated(res.authenticated);
        setCounts({
          drafts: res.drafts,
          unread: res.unread,
          userLabel: res.userLabel,
        });
      })
      .catch(() => {
        // Keep safe empty counts if initial portal summary fetch fails
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenAuth = useCallback((mode: AuthScreenMode = 'login', token: string | null = null) => {
    setAuthMode(mode);
    setInviteToken(token);
    setAuthKey((k) => k + 1);
    setAppView('auth');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleEnterAccount = useCallback(
    (intent?: CabinetNavigationIntent) => {
      if (!authenticated) {
        handleOpenAuth('login', null);
        return;
      }
      const nextIntent: CabinetNavigationIntent = intent ?? {
        section: 'summary',
        preserveIfLoaded: true,
      };
      setCabinetIntent(nextIntent);
      setNavigationTick((t) => t + 1);
      setCabinetMounted(true);
      setAppView('account');
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [authenticated, handleOpenAuth],
  );

  const handleAuthenticated = useCallback((user: UserProfile) => {
    setAuthenticated(true);
    setCounts((prev) => ({
      ...prev,
      userLabel: `${user.name} · ${user.orgName}`,
    }));
    // Clear ?invite= from the URL so reload opens cleanly without re-triggering used link
    if (window.location.search.includes('invite=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setCabinetIntent({ section: 'summary' });
    setCabinetSessionKey((k) => k + 1);
    setCabinetMounted(true);
    setAppView('account');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleSignedOut = useCallback(() => {
    setCabinetMounted(false);
    setAuthenticated(false);
    setCounts({ drafts: 0, unread: 0, userLabel: '' });
    handleOpenAuth('login', null);
  }, [handleOpenAuth]);

  const handleOpenInvitePreview = useCallback(
    (token: string) => {
      void signOut().finally(() => {
        setCabinetMounted(false);
        setAuthenticated(false);
        setCounts({ drafts: 0, unread: 0, userLabel: '' });
        handleOpenAuth('invite', token);
      });
    },
    [handleOpenAuth],
  );

  const handleBackToPortal = useCallback(() => {
    setAppView('portal');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleSyncCounts = useCallback((next: PortalSyncCounts) => {
    setAuthenticated(true);
    setCounts((prev) =>
      prev.drafts === next.drafts &&
      prev.unread === next.unread &&
      prev.userLabel === next.userLabel
        ? prev
        : next,
    );
  }, []);

  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="min-h-screen bg-[var(--desk)]" aria-busy="true" />}>
      {appView === 'portal' && (
        <VezaPublicPortal
          draftCount={counts.drafts}
          unreadMessages={counts.unread}
          userLabel={counts.userLabel}
          authenticated={authenticated}
          onEnterAccount={handleEnterAccount}
          onOpenAuth={() => handleOpenAuth('login', null)}
        />
      )}

      {appView === 'auth' && (
        <AuthFlow
          key={`${authKey}-${authMode}-${inviteToken ?? ''}`}
          initialMode={authMode}
          initialInviteToken={inviteToken}
          theme={theme}
          onChangeTheme={setTheme}
          onAuthenticated={handleAuthenticated}
          onBackToPortal={handleBackToPortal}
        />
      )}

      {cabinetMounted && (
        <VezaCabinetApp
          key={cabinetSessionKey}
          visible={appView === 'account'}
          initialIntent={cabinetIntent}
          navigationTick={navigationTick}
          theme={theme}
          onChangeTheme={setTheme}
          onBackToPortal={handleBackToPortal}
          onSignedOut={handleSignedOut}
          onOpenInvitePreview={handleOpenInvitePreview}
          onSyncCounts={handleSyncCounts}
        />
      )}
      </Suspense>
    </ErrorBoundary>
  );
}
