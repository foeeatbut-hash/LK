import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ChevronLeft,
  Download,
  Pin,
  Search,
  WifiOff,
  X,
} from 'lucide-react';
import type { HashtagRef } from '@veza/core';
import { fetchChatThreads, searchChat } from '../../api';
import type { ChatSearchHit } from '../../api/chat';
import { canEditMessage, unreadMessages, type SyncMessage } from '../../../server/chatModel';
import type { ChatThread, HvacProject, SelectionRequest, UserProfile } from '../../types/hvac';
import { buildRows, requestNumberOf, type FeedRow } from '../../utils/chatView';
import { Composer, type ComposerHandle } from './Composer';
import { downloadAttachment, loadAttachmentBlob } from './files';
import { MessageItem, type ItemActions } from './MessageItem';
import { ThreadList, type ListFilter } from './ThreadList';
import { useThreadSync } from './useThreadSync';
import { VirtualFeed, type FeedHandle, type ViewportInfo } from './VirtualFeed';

export interface MessengerProps {
  threads: ChatThread[];
  projects: HvacProject[];
  requests: SelectionRequest[];
  currentUser: Pick<UserProfile, 'id' | 'name' | 'initials' | 'roleLabel'>;
  activeThreadId: string;
  prefillMessage?: string | null;
  onConsumePrefill?: () => void;
  onSelectThread: (threadId: string) => void;
  /** Открыть заявку (и позицию в ней) в соседней панели. */
  onOpenRequest: (requestId: string, position?: number) => void;
  /** Прочитанное изменилось: обновить метки непрочитанного в кабинете. */
  onChanged: () => void;
}

const NARROW_PX = 760;
const SUMMARY_POLL_MS = 15_000;

export const Messenger: React.FC<MessengerProps> = ({
  threads,
  projects,
  requests,
  currentUser,
  activeThreadId,
  prefillMessage,
  onConsumePrefill,
  onSelectThread,
  onOpenRequest,
  onChanged,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const feedRef = useRef<FeedHandle | null>(null);
  const composerRef = useRef<ComposerHandle | null>(null);
  const [height, setHeight] = useState<number>(560);
  const [narrow, setNarrow] = useState(false);
  const [mobileView, setMobileView] = useState<'list' | 'conv'>('list');
  const [summaries, setSummaries] = useState<ChatThread[]>(threads);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ListFilter>('all');
  const [globalHits, setGlobalHits] = useState<ChatSearchHit[]>([]);
  const [globalSearching, setGlobalSearching] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [inQuery, setInQuery] = useState('');
  const [inHits, setInHits] = useState<ChatSearchHit[]>([]);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinIdx, setPinIdx] = useState(0);

  const [replyTo, setReplyTo] = useState<SyncMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<SyncMessage | null>(null);
  const [actionsId, setActionsId] = useState<string | null>(null);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [jumpKey, setJumpKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ label: string; url: string | null; error?: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState<{ atBottom: boolean; maxSeq: number; unreadAbove: boolean; unreadBelow: number }>({
    atBottom: true,
    maxSeq: 0,
    unreadAbove: false,
    unreadBelow: 0,
  });

  const activeId = summaries.some((t) => t.id === activeThreadId) ? activeThreadId : (summaries[0]?.id ?? '');
  const summary = summaries.find((t) => t.id === activeId) ?? null;
  // Для первой отрисовки темы берём «окно» с сообщениями из кабинета, а не одну строку опроса.
  const full = threads.find((t) => t.id === activeId) ?? summary;

  const me = useMemo(
    () => ({ id: currentUser.id, name: currentUser.name, initials: currentUser.initials, role: currentUser.roleLabel }),
    [currentUser.id, currentUser.name, currentUser.initials, currentUser.roleLabel],
  );

  const onReadChange = useCallback(() => {
    onChanged();
    void fetchChatThreads()
      .then((l) => setSummaries((prev) => mergeSummaries(prev, l)))
      .catch(() => undefined);
  }, [onChanged]);

  const sync = useThreadSync(full, me, onReadChange);
  const thread = summary;
  const closed = Boolean(sync.meta.closedAt ?? thread?.closedAt);
  const participants = thread?.participants ?? full?.participants ?? [];

  // ----- размеры -----
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    const scroller = el.closest('.overflow-y-auto') as HTMLElement | null;
    const measure = () => {
      setNarrow(el.clientWidth < NARROW_PX);
      if (scroller) {
        const cs = getComputedStyle(scroller);
        const h = scroller.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        setHeight(Math.max(480, Math.floor(h)));
      } else {
        setHeight(Math.max(480, window.innerHeight - 220));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (scroller) ro.observe(scroller);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // ----- список тем -----
  useEffect(() => {
    setSummaries((prev) => mergeSummaries(prev, threads));
  }, [threads]);

  useEffect(() => {
    let stop = false;
    const tick = () => {
      if (stop || document.hidden) return;
      fetchChatThreads()
        .then((l) => !stop && setSummaries((prev) => mergeSummaries(prev, l)))
        .catch(() => undefined);
    };
    const t = setInterval(tick, SUMMARY_POLL_MS);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  // Поиск по всем темам.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setGlobalHits([]);
      setGlobalSearching(false);
      return undefined;
    }
    setGlobalSearching(true);
    let cancelled = false;
    const t = setTimeout(() => {
      searchChat(q)
        .then((h) => !cancelled && setGlobalHits(h))
        .catch(() => !cancelled && setGlobalHits([]))
        .finally(() => !cancelled && setGlobalSearching(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  // Поиск внутри темы.
  useEffect(() => {
    const q = inQuery.trim();
    if (!searchOpen || !activeId || (q.length < 2 && !q.startsWith('#'))) {
      setInHits([]);
      return undefined;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      searchChat(q, activeId)
        .then((h) => !cancelled && setInHits(h))
        .catch(() => !cancelled && setInHits([]));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [inQuery, searchOpen, activeId]);

  // Смена темы сбрасывает всё, что относилось к прежней.
  useEffect(() => {
    setReplyTo(null);
    setEditingId(null);
    setSearchOpen(false);
    setInQuery('');
    setPinsOpen(false);
    setPinIdx(0);
    setActionsId(null);
    setConfirmDelete(null);
    setView({ atBottom: true, maxSeq: 0, unreadAbove: false, unreadBelow: 0 });
  }, [activeId]);

  // Текст из расчёта и т. п.
  useEffect(() => {
    if (prefillMessage) {
      composerRef.current?.setText(prefillMessage);
      onConsumePrefill?.();
    }
  }, [prefillMessage, onConsumePrefill, activeId]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    setTimeout(() => setToast((t) => (t === text ? null : t)), 4500);
  }, []);

  // ----- строки ленты -----
  const messages = sync.loadedFor === activeId ? sync.state.messages : [];
  const rows = useMemo(
    () => buildRows(messages, { now, unreadFromSeq: sync.openUnread.fromSeq, unreadCount: sync.openUnread.count }),
    [messages, now, sync.openUnread.fromSeq, sync.openUnread.count],
  );
  const scope = useMemo(() => ({ viewerId: me.id }), [me.id]);

  const clockNow = () => Date.now() + sync.clockOffsetMs;

  const onViewport = useCallback(
    (v: ViewportInfo) => {
      let maxSeq = 0;
      let unreadIdx = -1;
      for (let i = Math.max(0, v.first); i <= Math.min(rows.length - 1, v.last); i += 1) {
        const r = rows[i];
        if (r.kind === 'message' || r.kind === 'system') maxSeq = Math.max(maxSeq, r.message.seq ?? 0);
      }
      unreadIdx = rows.findIndex((r) => r.kind === 'unread');
      const below = unreadMessages(messages, maxSeq, scope).length;
      setView({ atBottom: v.atBottom, maxSeq, unreadAbove: unreadIdx >= 0 && unreadIdx < v.first, unreadBelow: below });
      if (maxSeq > 0 && !document.hidden) sync.markReadUpTo(maxSeq);
    },
    // sync.markReadUpTo устойчив
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, messages, scope, sync.markReadUpTo],
  );

  // Окно снова видно — дочитываем то, что на экране.
  useEffect(() => {
    const on = () => {
      if (!document.hidden && view.maxSeq > 0) sync.markReadUpTo(view.maxSeq);
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [view.maxSeq, sync]);

  // ----- переходы -----
  useEffect(() => {
    if (!jumpKey) return;
    if (rows.some((r) => r.key === jumpKey)) {
      feedRef.current?.scrollToKey(jumpKey, 'center');
      setFlashKey(jumpKey);
      setTimeout(() => setFlashKey((k) => (k === jumpKey ? null : k)), 1800);
      setJumpKey(null);
    }
  }, [jumpKey, rows]);

  const jumpToMessage = useCallback(
    async (id: string, seq?: number) => {
      const inList = messages.find((m) => m.id === id);
      if (!inList && seq !== undefined) {
        const ok = await sync.ensureLoaded(seq);
        if (!ok) {
          showToast('Сообщение недоступно.');
          return;
        }
      } else if (!inList) {
        showToast('Сообщение недоступно.');
        return;
      }
      setJumpKey(id);
    },
    [messages, sync, showToast],
  );

  const jumpToHit = useCallback(
    async (h: ChatSearchHit) => {
      if (h.threadId !== activeId) {
        onSelectThread(h.threadId);
        setMobileView('conv');
        // тема откроется, затем уйдём к сообщению
        setTimeout(() => void sync.ensureLoaded(h.seq).then(() => setJumpKey(h.messageId)), 500);
        return;
      }
      await jumpToMessage(h.messageId, h.seq);
    },
    [activeId, jumpToMessage, onSelectThread, sync],
  );

  const toBottom = useCallback(async () => {
    if (sync.state.hasMoreAfter) await sync.jumpToLatest();
    feedRef.current?.scrollToBottom();
  }, [sync]);

  const openRequestByNumber = (n: number, position?: number) => {
    const req = requests.find((r) => requestNumberOf(r.code) === n && (!thread || r.projectId === thread.projectId));
    if (!req) {
      showToast(`Заявка №${n} в этом проекте не найдена.`);
      return;
    }
    onOpenRequest(req.id, position);
  };

  const onHashtag = (ref: HashtagRef, raw: string) => {
    if (ref.kind === 'request') openRequestByNumber(ref.number);
    else if (ref.kind === 'position') {
      const rid = thread?.requestId;
      if (rid) onOpenRequest(rid, ref.number);
      else showToast('У этой темы нет заявки, позицию открыть нельзя.');
    } else {
      setSearchOpen(true);
      setInQuery(raw);
    }
  };

  // ----- действия над сообщениями -----
  const actions: ItemActions = {
    onReply: (m) => {
      setReplyTo(m);
      composerRef.current?.focus();
    },
    onPin: async (m) => {
      const err = await sync.pin(m.id, !m.pinnedAt);
      if (err) showToast(err);
    },
    onCopy: (m) => {
      void navigator.clipboard?.writeText(m.text).then(
        () => showToast('Текст скопирован.'),
        () => showToast('Не удалось скопировать.'),
      );
    },
    onEdit: (m) => {
      setEditingId(m.id);
      setEditText(m.text);
    },
    onDelete: (m) => setConfirmDelete(m),
    onRetry: sync.retry,
    onDiscard: sync.discard,
    onJumpTo: (id) => {
      const target = messages.find((m) => m.id === id);
      const src = messages.find((m) => m.replyToId === id);
      void jumpToMessage(id, target?.seq ?? src?.replyPreview?.seq);
    },
    onOpenRequest: (id, pos) => onOpenRequest(id, pos),
    onHashtag,
    onOpenImage: (a) => {
      setLightbox({ label: a.label, url: null });
      loadAttachmentBlob(a.refId).then(
        (f) => setLightbox({ label: a.label, url: f.url }),
        () => setLightbox({ label: a.label, url: null, error: 'Не удалось открыть изображение.' }),
      );
    },
    onDownload: (a) => {
      downloadAttachment(a.refId).catch(() => showToast('Не удалось скачать файл.'));
    },
    onToggleActions: (id) => setActionsId((cur) => (cur === id ? null : id)),
  };

  useEffect(
    () => () => {
      if (lightbox?.url) URL.revokeObjectURL(lightbox.url);
    },
    [lightbox?.url],
  );

  const startEditLast = () => {
    const last = [...messages].reverse().find((m) => m.authorId === me.id && canEditMessage(m, me.id, clockNow()) && m.text);
    if (last) actions.onEdit(last);
  };

  const submitEdit = async () => {
    if (!editingId) return;
    const id = editingId;
    const original = messages.find((m) => m.id === id);
    setEditingId(null);
    if (!original || editText.trim() === original.text) return;
    const err = await sync.edit(id, editText);
    if (err) showToast(err);
  };

  const editor = (
    <div className="space-y-1.5 min-w-[200px]">
      <label htmlFor="chat-edit" className="sr-only">
        Изменить сообщение
      </label>
      <textarea
        id="chat-edit"
        autoFocus
        value={editText}
        onChange={(e) => setEditText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setEditingId(null);
          } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submitEdit();
          }
        }}
        rows={Math.min(8, Math.max(2, editText.split('\n').length))}
        className="w-full resize-none px-2 py-1.5 text-[13px] bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
      />
      <div className="flex items-center gap-2 text-[11px] text-[var(--text-3)]">
        <button type="button" onClick={() => void submitEdit()} className="px-2 py-1 rounded bg-[var(--accent)] text-[var(--accent-on)] font-medium cursor-pointer">
          Сохранить
        </button>
        <button type="button" onClick={() => setEditingId(null)} className="px-2 py-1 rounded border border-[var(--line-2)] cursor-pointer">
          Отмена
        </button>
        <span>Enter — сохранить, Esc — отмена</span>
      </div>
    </div>
  );

  const renderRow = (row: FeedRow) => {
    switch (row.kind) {
      case 'day':
        return (
          <div className="flex justify-center py-2.5">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] text-[var(--text-2)] bg-[var(--side)] border border-[var(--line)]">{row.label}</span>
          </div>
        );
      case 'unread':
        return (
          <div className="flex items-center gap-3 px-4 py-2 text-[11px] font-semibold text-[var(--accent-text)]" role="separator" aria-label="Новые сообщения">
            <span className="flex-1 h-px bg-[var(--accent)]/50" />
            <span>Новые сообщения{row.count > 0 ? ` · ${row.count}` : ''}</span>
            <span className="flex-1 h-px bg-[var(--accent)]/50" />
          </div>
        );
      case 'system':
        return <p className="px-4 py-2 text-center text-[11px] text-[var(--text-3)]">{row.message.text}</p>;
      default: {
        const m = row.message;
        return (
          <MessageItem
            message={m}
            continued={row.continued}
            endsGroup={row.endsGroup}
            meId={me.id}
            peerReadSeq={sync.meta.peerReadSeq}
            participants={participants}
            requests={requests}
            searchQuery={searchOpen ? inQuery : ''}
            flash={flashKey === m.id}
            actionsOpen={actionsId === m.id}
            canEdit={canEditMessage(m, me.id, clockNow())}
            closed={closed}
            pinnedNow={Boolean(m.pinnedAt)}
            actions={actions}
            editing={editingId === m.id}
            editor={editor}
          />
        );
      }
    }
  };

  // ----- перетаскивание файлов -----
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const dragProps = closed
    ? {}
    : {
        onDragEnter: (e: React.DragEvent) => hasFiles(e) && setDragging(true),
        onDragOver: (e: React.DragEvent) => {
          if (hasFiles(e)) e.preventDefault();
        },
        onDragLeave: (e: React.DragEvent) => {
          if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        },
        onDrop: (e: React.DragEvent) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setDragging(false);
          composerRef.current?.addFiles(Array.from(e.dataTransfer.files));
        },
      };

  // ----- закреплённые -----
  const pins = sync.pinned;
  const pin = pins.length ? pins[Math.min(pinIdx, pins.length - 1)] : null;

  const showList = !narrow || mobileView === 'list';
  const showConv = !narrow || mobileView === 'conv';

  if (summaries.length === 0) {
    return (
      <div ref={rootRef} className="p-8 text-center text-sm text-[var(--text-2)] border border-[var(--line)] rounded-lg bg-[var(--surface)]">
        <p className="font-medium text-[var(--text)]">Пока нет переписки</p>
        <p className="mt-1">Темы появятся вместе с проектами и отправленными заявками.</p>
      </div>
    );
  }

  const peerName = thread?.vezaSpecialist ?? '';
  const project = projects.find((p) => p.id === thread?.projectId);

  return (
    <div
      ref={rootRef}
      style={{ height }}
      className="flex border border-[var(--line)] rounded-lg overflow-hidden bg-[var(--surface)] text-[var(--text)]"
    >
      {showList && (
        <div className={narrow ? 'w-full' : 'w-[300px] shrink-0 border-r border-[var(--line)]'}>
          <ThreadList
            threads={summaries}
            projects={projects}
            activeId={activeId}
            query={query}
            onQuery={setQuery}
            filter={filter}
            onFilter={setFilter}
            hits={globalHits}
            searching={globalSearching}
            meId={me.id}
            onSelect={(id) => {
              onSelectThread(id);
              setMobileView('conv');
            }}
            onOpenHit={(h) => void jumpToHit(h)}
          />
        </div>
      )}

      {showConv && thread && (
        <section aria-label={`Переписка: ${thread.subject}`} className="relative flex-1 min-w-0 flex flex-col" {...dragProps}>
          <header className="flex items-start gap-2 px-3 sm:px-4 py-2.5 border-b border-[var(--line)] bg-[var(--surface)]">
            {narrow && (
              <button type="button" onClick={() => setMobileView('list')} aria-label="К списку тем" className="mt-0.5 p-1.5 -ml-1.5 rounded text-[var(--text-2)] hover:bg-[var(--hover)] cursor-pointer">
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold leading-snug truncate" title={thread.subject}>{thread.subject}</h2>
              <p className="text-xs text-[var(--text-2)] truncate">
                {project?.shortName || project?.name}
                {peerName && <> · {peerName}</>}
                {thread.vezaRole && <span className="text-[var(--text-3)]"> · {thread.vezaRole}</span>}
                {thread.vezaPhoneExt && <span className="font-mono-tech text-[var(--text-3)]"> · {thread.vezaPhoneExt}</span>}
              </p>
              <p className="text-[11px] text-[var(--text-3)] mt-0.5">
                {closed ? 'Тема закрыта' : sync.meta.turn === 'designer' ? 'Ответ за вами' : sync.meta.turn === 'veza' ? 'Ждём ответа ВЕЗА' : ''}
                {thread.hashtag && <span className="font-mono-tech"> {thread.hashtag}</span>}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen((o) => !o)}
                aria-label="Поиск по теме"
                aria-pressed={searchOpen}
                className={`p-2 rounded cursor-pointer ${searchOpen ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]' : 'text-[var(--text-2)] hover:bg-[var(--hover)]'}`}
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {searchOpen && (
            <div className="border-b border-[var(--line)] bg-[var(--side)] px-3 sm:px-4 py-2">
              <label htmlFor="chat-in-search" className="sr-only">Найти в теме</label>
              <div className="flex items-center gap-2">
                <input
                  id="chat-in-search"
                  autoFocus
                  value={inQuery}
                  onChange={(e) => setInQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchOpen(false);
                      setInQuery('');
                    } else if (e.key === 'Enter' && inHits[0]) {
                      void jumpToHit(inHits[0]);
                    }
                  }}
                  placeholder="Найти в теме: слово, файл, #тег"
                  className="flex-1 h-8 px-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                />
                <span className="text-[11px] text-[var(--text-3)] tabular-nums shrink-0">{inQuery.trim().length >= 2 || inQuery.startsWith('#') ? `${inHits.length} найдено` : ''}</span>
                <button type="button" onClick={() => { setSearchOpen(false); setInQuery(''); }} aria-label="Закрыть поиск" className="p-1.5 text-[var(--text-3)] cursor-pointer">
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              {inHits.length > 0 && (
                <ul className="mt-2 max-h-40 overflow-y-auto pane-scroll rounded-md border border-[var(--line)] bg-[var(--surface)] divide-y divide-[var(--line)]">
                  {inHits.slice(0, 20).map((h) => (
                    <li key={h.messageId}>
                      <button type="button" onClick={() => void jumpToHit(h)} className="w-full text-left px-2.5 py-1.5 text-xs hover:bg-[var(--hover)] cursor-pointer">
                        <span className="text-[var(--text-3)] mr-1.5">{h.authorName.split(/\s+/)[0]}</span>
                        <span className="text-[var(--text)]">{h.snippet}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {pin && (
            <div className="border-b border-[var(--line)] bg-[var(--surface)] px-3 sm:px-4 py-1.5">
              <div className="flex items-center gap-2">
                <Pin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => {
                    void jumpToMessage(pin.id, pin.seq);
                    setPinIdx((i) => (i + 1) % pins.length);
                  }}
                  className="min-w-0 flex-1 text-left text-xs truncate cursor-pointer"
                  aria-label={`Закреплённое сообщение: ${pin.text.slice(0, 80)}. Перейти к нему`}
                >
                  <span className="font-semibold text-[var(--text)]">{pin.authorName.split(/\s+/)[0]}: </span>
                  <span className="text-[var(--text-2)]">{pin.text || (pin.attachments?.[0] ?? pin.attachment)?.label}</span>
                </button>
                {pins.length > 1 && (
                  <button type="button" onClick={() => setPinsOpen((o) => !o)} aria-expanded={pinsOpen} className="text-[11px] text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer shrink-0">
                    Закреплено: {pins.length}
                  </button>
                )}
              </div>
              {pinsOpen && (
                <ul className="mt-1.5 space-y-0.5">
                  {pins.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => void jumpToMessage(p.id, p.seq)} className="w-full text-left text-xs truncate px-1.5 py-1 rounded hover:bg-[var(--hover)] cursor-pointer">
                        <span className="font-semibold">{p.authorName.split(/\s+/)[0]}: </span>
                        <span className="text-[var(--text-2)]">{p.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {!sync.online && (
            <div role="status" className="flex items-center gap-2 px-4 py-1.5 text-xs bg-[var(--amber-soft)] text-[var(--amber-text)] border-b border-[var(--line)]">
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              Нет связи. Сообщения уйдут, когда она появится.
            </div>
          )}
          {sync.online && sync.pollError && (
            <div role="status" className="flex items-center gap-2 px-4 py-1.5 text-xs bg-[var(--amber-soft)] text-[var(--amber-text)] border-b border-[var(--line)]">
              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="flex-1">Сервер не отвечает, новые сообщения могут запаздывать. Пробуем снова.</span>
            </div>
          )}

          <div className="relative flex-1 min-h-0">
            {sync.loadError && messages.length === 0 ? (
              <div className="h-full grid place-items-center p-6 text-center">
                <div>
                  <p className="text-sm text-[var(--text)]">Не удалось загрузить переписку</p>
                  <p className="text-xs text-[var(--text-2)] mt-1">{sync.loadError}</p>
                  <button type="button" onClick={sync.reload} className="mt-3 px-3 h-8 text-xs rounded-md border border-[var(--line-2)] hover:bg-[var(--hover)] cursor-pointer">
                    Повторить
                  </button>
                </div>
              </div>
            ) : messages.length === 0 && !sync.loading ? (
              <div className="h-full grid place-items-center p-6 text-center text-xs text-[var(--text-2)]">
                <div>
                  <p className="text-sm font-medium text-[var(--text)]">В этой теме пока тихо</p>
                  <p className="mt-1">Напишите первое сообщение: инженер ВЕЗА ответит здесь.</p>
                </div>
              </div>
            ) : (
              <VirtualFeed
                ref={feedRef}
                rows={rows}
                resetKey={`${activeId}|${sync.openUnread.fromSeq ?? ''}`}
                initial={sync.openUnread.fromSeq != null ? { type: 'key', key: 'unread' } : { type: 'bottom' }}
                renderRow={renderRow}
                hasMoreBefore={sync.state.hasMoreBefore}
                hasMoreAfter={sync.state.hasMoreAfter}
                onLoadOlder={() => void sync.loadOlder().catch(() => showToast('Не удалось подгрузить историю.'))}
                onLoadNewer={() => void sync.loadNewer().catch(() => undefined)}
                onViewport={onViewport}
                ariaLabel="Сообщения темы"
                className="absolute inset-0"
              />
            )}

            {sync.state.hasMoreBefore && messages.length > 0 && (
              <p className="pointer-events-none absolute top-1 inset-x-0 text-center text-[11px] text-[var(--text-3)]">Загружаем историю…</p>
            )}

            {view.unreadAbove && (
              <button
                type="button"
                onClick={() => feedRef.current?.scrollToKey('unread', 'start')}
                className="absolute top-2 left-1/2 -translate-x-1/2 px-3 h-7 rounded-full text-xs font-medium bg-[var(--surface)] text-[var(--accent-text)] border border-[var(--accent)] shadow-[var(--shadow-pop)] cursor-pointer"
              >
                К первому непрочитанному
              </button>
            )}

            {!view.atBottom && messages.length > 0 && (
              <button
                type="button"
                onClick={() => void toBottom()}
                aria-label={view.unreadBelow ? `К последним сообщениям, новых: ${view.unreadBelow}` : 'К последним сообщениям'}
                className="absolute bottom-3 right-4 h-9 min-w-9 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-full text-xs bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] shadow-[var(--shadow-pop)] cursor-pointer"
              >
                {view.unreadBelow > 0 && <span className="font-semibold text-[var(--accent-text)] tabular-nums">{view.unreadBelow}</span>}
                <ArrowDown className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {toast && (
              <div role="status" className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[90%] px-3 py-1.5 rounded-md text-xs bg-[var(--text)] text-[var(--surface)] shadow-[var(--shadow-pop)]">
                {toast}
              </div>
            )}

            {confirmDelete && (
              <div role="alertdialog" aria-label="Удалить сообщение" className="absolute inset-0 z-30 grid place-items-center bg-black/30 p-4">
                <div className="w-full max-w-xs rounded-lg bg-[var(--surface)] border border-[var(--line-2)] p-4 shadow-[var(--shadow-win)]">
                  <p className="text-sm font-semibold">Удалить сообщение?</p>
                  <p className="text-xs text-[var(--text-2)] mt-1">Оно исчезнет у обеих сторон. Вложенные файлы в папке проекта останутся.</p>
                  <div className="mt-3 flex justify-end gap-2">
                    <button type="button" autoFocus onClick={() => setConfirmDelete(null)} className="px-3 h-8 text-xs rounded-md border border-[var(--line-2)] cursor-pointer">
                      Отмена
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const m = confirmDelete;
                        setConfirmDelete(null);
                        const err = await sync.remove(m.id);
                        if (err) showToast(err);
                      }}
                      className="px-3 h-8 text-xs rounded-md bg-[var(--rose)] text-white font-medium cursor-pointer"
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              </div>
            )}

            {dragging && (
              <div className="absolute inset-0 z-30 grid place-items-center border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/90 text-sm font-medium text-[var(--accent-text)] pointer-events-none">
                Отпустите файлы, чтобы приложить к сообщению
              </div>
            )}
          </div>

          {closed ? (
            <p className="px-4 py-3 text-xs text-[var(--text-2)] border-t border-[var(--line)] bg-[var(--side)]">Тема закрыта: новые сообщения в неё не добавляются.</p>
          ) : (
            <Composer
              ref={composerRef}
              threadId={activeId}
              participants={participants}
              requests={requests.filter((r) => r.projectId === thread.projectId)}
              meId={me.id}
              replyTo={replyTo ? { id: replyTo.id, authorName: replyTo.authorName, text: replyTo.text || (replyTo.attachments?.[0]?.label ?? 'Вложение') } : null}
              editing={editingId !== null}
              onCancelReply={() => setReplyTo(null)}
              onSend={(input) => {
                void sync.send(input);
                setReplyTo(null);
                feedRef.current?.scrollToBottom();
              }}
              onEditLast={startEditLast}
              onProblem={showToast}
            />
          )}
        </section>
      )}

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.label}
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4"
          onClick={() => setLightbox(null)}
          onKeyDown={(e) => e.key === 'Escape' && setLightbox(null)}
        >
          <div className="max-w-[92vw] max-h-[88vh] flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
            {lightbox.url ? (
              <img src={lightbox.url} alt={lightbox.label} className="max-w-full max-h-[80vh] object-contain rounded-md bg-[var(--surface)]" />
            ) : (
              <p className="text-sm text-white p-6">{lightbox.error ?? 'Загружаем…'}</p>
            )}
            <div className="flex items-center justify-between text-xs text-white">
              <span className="truncate">{lightbox.label}</span>
              <span className="flex gap-2">
                {lightbox.url && (
                  <a href={lightbox.url} download={lightbox.label} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/15 hover:bg-white/25">
                    <Download className="w-3.5 h-3.5" aria-hidden="true" /> Скачать
                  </a>
                )}
                <button type="button" autoFocus onClick={() => setLightbox(null)} className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer">
                  Закрыть
                </button>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/** Список тем обновляется целиком: полное окно сообщений для открытия темы берётся из данных кабинета. */
function mergeSummaries(_prev: ChatThread[], next: ChatThread[]): ChatThread[] {
  return next;
}
