import { useCallback, useEffect, useState } from 'react';
import { fetchPortalCounts } from './api';
import { VezaCabinetApp, type PortalSyncCounts } from './components/cabinet/VezaCabinetApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { VezaPublicPortal } from './components/VezaPublicPortal';
import type { AppView, CabinetNavigationIntent, ThemeMode } from './types/hvac';
import { applyThemeToDocument, getInitialTheme } from './utils/theme';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const [appView, setAppView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'account' : 'portal';
  });

  // Lazily mount the cabinet on first entry, then preserve workspace state across portal round-trips
  const [cabinetMounted, setCabinetMounted] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });

  const [cabinetIntent, setCabinetIntent] = useState<CabinetNavigationIntent>({
    section: 'summary',
  });
  const [navigationTick, setNavigationTick] = useState(0);

  // Loaded asynchronously from src/api — zero hardcoded fallback counts or names
  const [counts, setCounts] = useState<PortalSyncCounts>({
    drafts: 0,
    unread: 0,
    userLabel: '',
  });

  useEffect(() => {
    let active = true;
    void fetchPortalCounts()
      .then((res) => {
        if (active) setCounts(res);
      })
      .catch(() => {
        // Keep safe empty counts if initial portal summary fetch fails
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEnterAccount = useCallback((intent?: CabinetNavigationIntent) => {
    const nextIntent: CabinetNavigationIntent = intent ?? {
      section: 'summary',
      preserveIfLoaded: true,
    };
    setCabinetIntent(nextIntent);
    setNavigationTick((t) => t + 1);
    setCabinetMounted(true);
    setAppView('account');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleBackToPortal = useCallback(() => {
    setAppView('portal');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleSyncCounts = useCallback((next: PortalSyncCounts) => {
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
      {appView === 'portal' && (
        <VezaPublicPortal
          draftCount={counts.drafts}
          unreadMessages={counts.unread}
          userLabel={counts.userLabel}
          onEnterAccount={handleEnterAccount}
        />
      )}

      {cabinetMounted && (
        <VezaCabinetApp
          visible={appView === 'account'}
          initialIntent={cabinetIntent}
          navigationTick={navigationTick}
          theme={theme}
          onChangeTheme={setTheme}
          onBackToPortal={handleBackToPortal}
          onSyncCounts={handleSyncCounts}
        />
      )}
    </ErrorBoundary>
  );
}
