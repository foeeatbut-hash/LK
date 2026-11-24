import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CabinetNotifications } from './CabinetNotifications';
import {
  buildCabinetNotifications,
  getNotificationCounts,
  type CabinetNotificationItem,
  type RawCabinetSyncPayload,
} from '../utils/notifications';

const READ_STORAGE_KEY = 'veza_cabinet_notif_read_v1';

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

function loadReadMap(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(READ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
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
  const [iframeReady, setIframeReady] = useState(false);
  const lastHandledTickRef = useRef(navigationTick);

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [syncPayload, setSyncPayload] = useState<RawCabinetSyncPayload>({
    requests: [],
    messages: [],
  });
  const [readRevisions, setReadRevisions] = useState<Record<string, string>>(loadReadMap);
  const [dismissedRevisions] = useState<Record<string, string>>({});

  // Freeze initial src so subsequent intents navigate smoothly via postMessage without reloading the iframe
  const initialSrc = useMemo(() => buildCabinetSrc(initialIntent), []);

  const notificationItems = useMemo(
    () => buildCabinetNotifications(syncPayload),
    [syncPayload],
  );

  const notificationCounts = useMemo(
    () => getNotificationCounts(notificationItems, readRevisions, dismissedRevisions),
    [notificationItems, readRevisions, dismissedRevisions],
  );

  const postToCabinet = useCallback(
    (message: Record<string, unknown>) => {
      if (!iframeReady) return;
      iframeRef.current?.contentWindow?.postMessage(message, window.location.origin);
    },
    [iframeReady],
  );

  // Persist read revisions cleanly
  useEffect(() => {
    try {
      window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(readRevisions));
    } catch {
      // Ignore storage quota errors
    }
  }, [readRevisions]);

  // Close popover if user leaves the cabinet
  useEffect(() => {
    if (!visible && notificationsOpen) {
      setNotificationsOpen(false);
    }
  }, [visible, notificationsOpen]);

  // Keep the bell button inside veza-cabinet.html synchronized with open state & live unread count
  useEffect(() => {
    if (!iframeReady) return;
    postToCabinet({
      type: 'VEZA_NOTIF_STATE',
      open: notificationsOpen,
      unread: notificationCounts.totalUnread,
    });
  }, [iframeReady, notificationsOpen, notificationCounts.totalUnread, postToCabinet]);

  // Listen to messages from veza-cabinet.html
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'VEZA_GO_TO_PORTAL') {
        setNotificationsOpen(false);
        onBackToPortal();
      } else if (
        data.type === 'VEZA_COUNTS' &&
        typeof data.drafts === 'number' &&
        typeof data.unread === 'number'
      ) {
        onSyncCounts?.({ drafts: data.drafts, unread: data.unread });
      } else if (data.type === 'VEZA_NOTIFICATIONS_SYNC' && data.payload) {
        setSyncPayload(data.payload as RawCabinetSyncPayload);
      } else if (data.type === 'VEZA_TOGGLE_NOTIFICATIONS') {
        setNotificationsOpen((prev) => !prev);
      } else if (data.type === 'VEZA_CLOSE_NOTIFICATIONS') {
        setNotificationsOpen(false);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onBackToPortal, onSyncCounts]);

  useEffect(() => {
    if (navigationTick === lastHandledTickRef.current) return;
    lastHandledTickRef.current = navigationTick;
    if (!iframeReady) return;
    if (latestIntent.preserveIfLoaded) return;

    setNotificationsOpen(false);
    postToCabinet({ type: 'VEZA_NAVIGATE', intent: latestIntent });
  }, [iframeReady, navigationTick, latestIntent, postToCabinet]);

  const handleMarkRead = useCallback(
    (item: CabinetNotificationItem) => {
      setReadRevisions((prev) => ({ ...prev, [item.baseKey]: item.revisionKey }));
      if (item.target.screen === 'chat') {
        postToCabinet({
          type: 'VEZA_MARK_CHANNEL_READ',
          objId: item.target.chObj,
          channelId: item.target.ch,
        });
      }
    },
    [postToCabinet],
  );

  const handleMarkAllRead = useCallback(() => {
    setReadRevisions((prev) => {
      const next = { ...prev };
      for (const item of notificationItems) {
        next[item.baseKey] = item.revisionKey;
      }
      return next;
    });
    postToCabinet({ type: 'VEZA_MARK_ALL_MESSAGES_READ' });
  }, [notificationItems, postToCabinet]);

  const handleOpenTarget = useCallback(
    (item: CabinetNotificationItem, mode: 'here' | 'beside') => {
      setReadRevisions((prev) => ({ ...prev, [item.baseKey]: item.revisionKey }));
      setNotificationsOpen(false);
      postToCabinet({
        type: 'VEZA_OPEN_TARGET',
        mode,
        target: item.target,
      });
    },
    [postToCabinet],
  );

  const handleOpenAllRequests = useCallback(() => {
    setNotificationsOpen(false);
    postToCabinet({
      type: 'VEZA_OPEN_TARGET',
      mode: 'here',
      target: { screen: 'rq' },
    });
  }, [postToCabinet]);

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
          setIframeReady(true);
        }}
        className="w-full h-full border-0 block bg-white"
      />

      {visible && (
        <CabinetNotifications
          open={notificationsOpen}
          items={notificationItems}
          counts={notificationCounts}
          readRevisions={readRevisions}
          dismissedRevisions={dismissedRevisions}
          onClose={() => setNotificationsOpen(false)}
          onMarkRead={handleMarkRead}
          onMarkAllRead={handleMarkAllRead}
          onOpenTarget={handleOpenTarget}
          onOpenAllRequests={handleOpenAllRequests}
        />
      )}
    </div>
  );
};
