import React, { useEffect, useMemo, useRef } from 'react';

export interface CabinetIntent {
  left?: string;
  right?: string;
  split?: number;
  rq?: string;
  catG?: string;
  obj?: string;
  tab?: string;
  chObj?: string;
  ch?: string;
  selv?: string;
  drawer?: boolean;
  /** If true and the cabinet iframe is already loaded, keep the user's open tabs/panes intact. */
  preserveIfLoaded?: boolean;
}

interface VezaCabinetEmbedProps {
  visible: boolean;
  initialIntent: CabinetIntent;
  navigationTick: number;
  latestIntent: CabinetIntent;
  onBackToPortal: () => void;
  onSyncCounts?: (counts: { drafts: number; unread: number }) => void;
}

function buildCabinetSrc(intent: CabinetIntent): string {
  const params = new URLSearchParams();
  if (intent.left) params.set('left', intent.left);
  if (intent.right) params.set('right', intent.right);
  if (intent.split) params.set('split', String(intent.split));
  if (intent.rq) params.set('rq', intent.rq);
  if (intent.catG) params.set('catG', intent.catG);
  if (intent.obj) params.set('obj', intent.obj);
  if (intent.tab) params.set('tab', intent.tab);
  if (intent.chObj) params.set('chObj', intent.chObj);
  if (intent.ch) params.set('ch', intent.ch);
  if (intent.selv) params.set('selv', intent.selv);
  if (intent.drawer) params.set('drawer', '1');
  const qs = params.toString();
  return qs ? `/veza-cabinet.html?${qs}` : '/veza-cabinet.html';
}

export const VezaCabinetEmbed: React.FC<VezaCabinetEmbedProps> = ({
  visible,
  initialIntent,
  navigationTick,
  latestIntent,
  onBackToPortal,
  onSyncCounts,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const loadedRef = useRef(false);
  const lastHandledTickRef = useRef(navigationTick);

  // Freeze initial src so subsequent intents navigate smoothly via postMessage without reloading the iframe
  const initialSrc = useMemo(() => buildCabinetSrc(initialIntent), []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'VEZA_GO_TO_PORTAL') {
        onBackToPortal();
      } else if (
        data.type === 'VEZA_COUNTS' &&
        typeof data.drafts === 'number' &&
        typeof data.unread === 'number'
      ) {
        onSyncCounts?.({ drafts: data.drafts, unread: data.unread });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onBackToPortal, onSyncCounts]);

  useEffect(() => {
    if (navigationTick === lastHandledTickRef.current) return;
    lastHandledTickRef.current = navigationTick;
    if (!loadedRef.current) return;
    if (latestIntent.preserveIfLoaded) return;

    iframeRef.current?.contentWindow?.postMessage(
      { type: 'VEZA_NAVIGATE', intent: latestIntent },
      window.location.origin,
    );
  }, [navigationTick, latestIntent]);

  return (
    <div
      className={visible ? 'fixed inset-0 z-40 w-screen h-dvh bg-white' : 'hidden'}
      aria-hidden={!visible}
    >
      <iframe
        ref={iframeRef}
        src={initialSrc}
        title="Личный кабинет ВЕЗА"
        onLoad={() => {
          loadedRef.current = true;
        }}
        className="w-full h-full border-0 block bg-white"
      />
    </div>
  );
};
