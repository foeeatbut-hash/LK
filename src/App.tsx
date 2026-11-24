import { useCallback, useState } from 'react';
import { VezaCabinetEmbed, type CabinetIntent } from './components/VezaCabinetEmbed';
import { VezaPublicPortal } from './components/VezaPublicPortal';
import type { AppView } from './types/hvac';

export default function App() {
  const [appView, setAppView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'account' : 'portal';
  });

  // Lazily mount the cabinet iframe on first entry, then keep it alive across portal round-trips
  const [cabinetMounted, setCabinetMounted] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  });

  const [cabinetIntent, setCabinetIntent] = useState<CabinetIntent>({ left: 'summary' });
  const [navigationTick, setNavigationTick] = useState(0);

  // Synced with initial counts inside veza-cabinet.html (2 drafts, 4 unread) and updated live via postMessage
  const [counts, setCounts] = useState({ drafts: 2, unread: 4 });

  const handleEnterAccount = useCallback((intent?: CabinetIntent) => {
    const nextIntent: CabinetIntent = intent ?? { left: 'summary', preserveIfLoaded: true };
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

  const handleSyncCounts = useCallback((next: { drafts: number; unread: number }) => {
    setCounts((prev) =>
      prev.drafts === next.drafts && prev.unread === next.unread ? prev : next,
    );
  }, []);

  return (
    <>
      {appView === 'portal' && (
        <VezaPublicPortal
          draftCount={counts.drafts}
          unreadMessages={counts.unread}
          onEnterAccount={handleEnterAccount}
        />
      )}

      {cabinetMounted && (
        <VezaCabinetEmbed
          visible={appView === 'account'}
          initialIntent={cabinetIntent}
          navigationTick={navigationTick}
          latestIntent={cabinetIntent}
          onBackToPortal={handleBackToPortal}
          onSyncCounts={handleSyncCounts}
        />
      )}
    </>
  );
}
