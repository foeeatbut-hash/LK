import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Columns2,
  FilePenLine,
  MessageSquare,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import {
  filterNotifications,
  isNotificationUnread,
  type CabinetNotificationItem,
  type NotificationCounts,
  type NotificationFilter,
  type NotificationTarget,
} from '../utils/notifications';

interface CabinetNotificationsProps {
  open: boolean;
  items: CabinetNotificationItem[];
  counts: NotificationCounts;
  readRevisions: Record<string, string>;
  dismissedRevisions: Record<string, string>;
  onClose: () => void;
  onMarkRead: (item: CabinetNotificationItem) => void;
  onMarkAllRead: () => void;
  onOpenTarget: (item: CabinetNotificationItem, mode: 'here' | 'beside') => void;
  onOpenAllRequests: () => void;
}

function DraftIcon({ item }: { item: CabinetNotificationItem }) {
  if (item.tone === 'amber' && item.statusLabel.startsWith('Нужны данные')) {
    return (
      <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center shrink-0">
        <AlertCircle className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (item.tone === 'sky') {
    return (
      <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200/80 text-sky-700 flex items-center justify-center shrink-0">
        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  if (item.tone === 'green') {
    return (
      <span className="w-8 h-8 rounded-lg bg-[#007A3D]/10 border border-[#007A3D]/20 text-[#007A3D] flex items-center justify-center shrink-0">
        <Send className="w-4 h-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200/80 text-slate-600 flex items-center justify-center shrink-0">
      <FilePenLine className="w-4 h-4" aria-hidden="true" />
    </span>
  );
}

function toneDotClass(tone: CabinetNotificationItem['tone']): string {
  switch (tone) {
    case 'green':
      return 'bg-[#007A3D]';
    case 'amber':
      return 'bg-amber-500';
    case 'sky':
      return 'bg-sky-600';
    default:
      return 'bg-slate-400';
  }
}

function toneTextClass(tone: CabinetNotificationItem['tone']): string {
  switch (tone) {
    case 'green':
      return 'text-[#007A3D]';
    case 'amber':
      return 'text-amber-700';
    case 'sky':
      return 'text-sky-700';
    default:
      return 'text-slate-600';
  }
}

export const CabinetNotifications: React.FC<CabinetNotificationsProps> = ({
  open,
  items,
  counts,
  readRevisions,
  dismissedRevisions,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onOpenTarget,
  onOpenAllRequests,
}) => {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const visibleItems = filterNotifications(
    items,
    filter,
    onlyUnread,
    readRevisions,
    dismissedRevisions,
  );

  const tabs: { id: NotificationFilter; label: string; unread: number }[] = [
    { id: 'all', label: 'Все', unread: counts.totalUnread },
    { id: 'draft', label: 'Черновики и заявки', unread: counts.draftUnread },
    { id: 'message', label: 'Сообщения ВЕЗА', unread: counts.messageUnread },
  ];

  return (
    <>
      {/* Subtle transparent click-away layer over the iframe */}
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        aria-hidden="true"
      />

      <section
        ref={panelRef}
        role="dialog"
        aria-label="Центр уведомлений"
        className="fixed top-[46px] right-2.5 z-50 w-[430px] max-w-[calc(100vw-20px)] max-h-[calc(100dvh-60px)] bg-white border border-slate-200 rounded-xl shadow-[0_18px_48px_-12px_rgba(12,36,25,0.22)] flex flex-col overflow-hidden text-[#102119]"
      >
        {/* Header */}
        <header className="px-4 py-3 border-b border-slate-200/90 flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#007A3D] shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#0C2419] truncate">
              Уведомления
            </h2>
            {counts.totalUnread > 0 && (
              <span className="text-xs font-medium text-[#007A3D] tabular-nums">
                · {counts.totalUnread} новых
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {counts.totalUnread > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-[#007A3D] hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                title="Отметить все уведомления прочитанными"
              >
                <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Прочитать все</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть уведомления"
              className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Category filter tabs */}
        <div className="px-4 pt-2 border-b border-slate-200/80 bg-[#F8FAF9]">
          <div
            role="tablist"
            aria-label="Фильтр уведомлений"
            className="flex items-center gap-4 -mb-px overflow-x-auto"
          >
            {tabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`pb-2 text-xs whitespace-nowrap border-b-2 cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'border-[#007A3D] text-[#0C2419] font-semibold'
                      : 'border-transparent text-slate-500 font-medium hover:text-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.unread > 0 && (
                    <span
                      className={`text-[11px] tabular-nums font-semibold ${
                        active ? 'text-[#007A3D]' : 'text-slate-400'
                      }`}
                    >
                      {tab.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quiet sub-toolbar */}
        <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500 bg-white">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(e) => setOnlyUnread(e.target.checked)}
              className="accent-[#007A3D] w-3.5 h-3.5 rounded cursor-pointer"
            />
            <span>Только непрочитанные</span>
          </label>
          <span className="tabular-nums text-[11px] text-slate-400">
            Показано: {visibleItems.length}
          </span>
        </div>

        {/* Feed */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {visibleItems.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <div className="w-10 h-10 rounded-full bg-[#007A3D]/10 text-[#007A3D] flex items-center justify-center mx-auto mb-3">
                <Check className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#0C2419]">
                {onlyUnread ? 'Все уведомления прочитаны' : 'Нет событий в этом разделе'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Изменения статусов черновиков и ответы инженеров ВЕЗА появятся здесь автоматически.
              </p>
              {onlyUnread && (
                <button
                  type="button"
                  onClick={() => setOnlyUnread(false)}
                  className="mt-3 text-xs font-semibold text-[#007A3D] hover:text-[#00582C] cursor-pointer"
                >
                  Показать все уведомления
                </button>
              )}
            </div>
          ) : (
            visibleItems.map((item) => {
              const unread = isNotificationUnread(item, readRevisions);
              const isMessage = item.category === 'message';

              return (
                <article
                  key={item.baseKey}
                  className={`px-4 py-3.5 transition-colors ${
                    unread ? 'bg-[#F4FAF6]/75 hover:bg-[#ECF6F0]/80' : 'bg-white hover:bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Left Visual Anchor */}
                    {isMessage && item.author ? (
                      <span
                        className="w-8 h-8 rounded-full bg-[#007A3D] text-white text-xs font-semibold flex items-center justify-center shrink-0 tracking-tight"
                        title={`${item.author.name} · ${item.author.role}`}
                      >
                        {item.author.initials}
                      </span>
                    ) : (
                      <DraftIcon item={item} />
                    )}

                    {/* Body */}
                    <div className="min-w-0 flex-1">
                      {/* Status & timestamp line */}
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${toneDotClass(item.tone)}`}
                            aria-hidden="true"
                          />
                          {item.code && (
                            <span className="font-mono-tech text-[11px] font-semibold text-slate-700 shrink-0">
                              {item.code}
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-medium truncate ${toneTextClass(item.tone)}`}
                          >
                            {item.statusLabel}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                          {item.when}
                        </span>
                      </div>

                      {/* Primary Title */}
                      <button
                        type="button"
                        onClick={() => onOpenTarget(item, 'here')}
                        className="text-left w-full group cursor-pointer focus-visible:outline-2 focus-visible:outline-[#007A3D] rounded"
                      >
                        <p className="text-[13px] font-semibold text-[#0C2419] group-hover:text-[#007A3D] transition-colors leading-snug">
                          {item.title}
                          {isMessage && item.author && (
                            <span className="font-normal text-slate-500">
                              {' '}
                              · {item.author.role}
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {item.subtitle}
                        </p>
                        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed line-clamp-2">
                          {item.detail}
                        </p>
                      </button>

                      {/* Attachment or status meta note */}
                      {item.metaNote && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-500">
                          {isMessage && item.metaNote.includes('.') && (
                            <Paperclip className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">{item.metaNote}</span>
                        </div>
                      )}

                      {/* Action Row */}
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onOpenTarget(item, 'here')}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#007A3D] hover:text-[#00582C] cursor-pointer"
                          >
                            {isMessage ? (
                              <>
                                <MessageSquare className="w-3 h-3" aria-hidden="true" />
                                <span>Перейти в чат</span>
                              </>
                            ) : (
                              <span>Открыть заявку</span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenTarget(item, 'beside')}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0C2419] cursor-pointer"
                            title="Открыть во второй панели рядом"
                          >
                            <Columns2 className="w-3 h-3" aria-hidden="true" />
                            <span>Рядом</span>
                          </button>
                        </div>

                        {unread && (
                          <button
                            type="button"
                            onClick={() => onMarkRead(item)}
                            className="text-[11px] font-medium text-slate-400 hover:text-[#007A3D] cursor-pointer"
                            title="Отметить прочитанным"
                          >
                            Прочитано
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Footer */}
        <footer className="px-4 py-2.5 border-t border-slate-200/80 bg-[#F8FAF9] flex items-center justify-between gap-3 text-xs">
          <span className="text-slate-500 truncate">
            Черновики и ответы ВЕЗА обновляются сразу
          </span>
          <button
            type="button"
            onClick={onOpenAllRequests}
            className="font-semibold text-[#007A3D] hover:text-[#00582C] whitespace-nowrap cursor-pointer shrink-0"
          >
            Все заявки
          </button>
        </footer>
      </section>
    </>
  );
};

export type { NotificationTarget };
