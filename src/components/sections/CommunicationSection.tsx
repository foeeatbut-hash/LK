import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  Paperclip,
  Phone,
  Send,
  X,
} from 'lucide-react';
import type {
  ChatAttachment,
  ChatThread,
  SelectionRequest,
} from '../../types/hvac';
import { formatRelativeTimeRu } from '../../utils/timeFormat';

interface CommunicationSectionProps {
  threads: ChatThread[];
  activeThreadId: string;
  requests: SelectionRequest[];
  canWriteInternalNote?: boolean;
  prefillMessage?: string | null;
  onConsumePrefill?: () => void;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (
    threadId: string,
    text: string,
    attachment?: ChatAttachment,
    options?: { internal?: boolean },
  ) => void;
  onOpenRequestFromChat: (requestId: string) => void;
}

const QUICK_TEMPLATES = [
  'Прошу прикинуть габариты ВЕРОСА по расходу, напор ΔP пришлю после увязки сети.',
  'Направьте, пожалуйста, BIM-модель (.rfa) и чертёж в DWG.',
  'Дополнили напор в заявке — можно переходить к точному подбору и ТКП.',
];

export const CommunicationSection: React.FC<CommunicationSectionProps> = ({
  threads,
  activeThreadId,
  requests,
  canWriteInternalNote = false,
  prefillMessage,
  onConsumePrefill,
  onSelectThread,
  onSendMessage,
  onOpenRequestFromChat,
}) => {
  const [draftText, setDraftText] = useState('');
  const [selectedAttachReqId, setSelectedAttachReqId] = useState<string>('');
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [asInternalNote, setAsInternalNote] = useState(false);
  const feedRef = useRef<HTMLDivElement | null>(null);

  const activeThread =
    threads.find((t) => t.id === activeThreadId) ?? threads[0] ?? null;

  useEffect(() => {
    if (prefillMessage) {
      setDraftText(prefillMessage);
      onConsumePrefill?.();
    }
  }, [prefillMessage, onConsumePrefill]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [activeThread?.id, activeThread?.messages.length]);

  if (!activeThread) {
    return (
      <div className="p-6 text-center text-sm text-[var(--text-2)]">
        Нет активных диалогов со специалистами ВЕЗА.
      </div>
    );
  }

  const attachedReq = requests.find((r) => r.id === selectedAttachReqId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) return;

    let attachment: ChatAttachment | undefined;
    if (attachedReq) {
      const firstItem = attachedReq.items[0];
      attachment = {
        type: 'request',
        refId: attachedReq.id,
        label: `${attachedReq.code} · ${attachedReq.title.slice(0, 36)}`,
        meta: firstItem
          ? `L = ${firstItem.airflowM3h?.toLocaleString('ru-RU') ?? '?'} м³/ч · ${
              firstItem.pressurePa ? `ΔP = ${firstItem.pressurePa} Па` : 'напор уточняется'
            }`
          : `${attachedReq.items.length} поз.`,
      };
    }

    onSendMessage(activeThread.id, trimmed, attachment, {
      internal: canWriteInternalNote && asInternalNote,
    });
    setDraftText('');
    setSelectedAttachReqId('');
    setShowAttachPicker(false);
    setAsInternalNote(false);
  };

  return (
    <div className="flex flex-col h-full min-h-[460px] space-y-3">
      {/* Thread selector tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {threads.map((th) => {
          const isActive = th.id === activeThread.id;
          return (
            <button
              key={th.id}
              type="button"
              onClick={() => onSelectThread(th.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors text-left cursor-pointer max-w-full truncate ${
                isActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text)] font-semibold'
                  : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:bg-[var(--hover)]'
              }`}
            >
              <span>{th.subject}</span>
              {th.unreadCount > 0 && (
                <span className="ml-1.5 text-[var(--accent-text)] font-semibold tabular-nums">
                  ({th.unreadCount})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Assigned VEZA Specialist Header */}
      <div className="bg-[var(--side)] border border-[var(--line)] rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-full border border-[var(--line-2)] bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-semibold grid place-items-center shrink-0"
          >
            {activeThread.vezaSpecialist
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? '')
              .join('')}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--text)] truncate">
              {activeThread.vezaSpecialist}
            </p>
            <p className="text-xs text-[var(--text-2)] truncate">{activeThread.vezaRole}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs font-mono-tech text-[var(--text-2)] shrink-0">
          <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
          <span>{activeThread.vezaPhoneExt}</span>
        </div>
      </div>

      {/* Messages Feed */}
      <div
        ref={feedRef}
        className="flex-1 bg-[var(--surface)] border border-[var(--line)] rounded-lg p-3.5 space-y-3 overflow-y-auto max-h-[360px] pane-scroll"
      >
        {activeThread.messages.map((msg) => {
          const isUser = msg.sender === 'user';
          const isInternal = Boolean(msg.internal);
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isInternal ? 'items-stretch' : isUser ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-3)] mb-1 px-1">
                <span className="font-medium text-[var(--text-2)]">{msg.authorName}</span>
                {isInternal && (
                  <span className="inline-flex items-center gap-1 text-[var(--amber-text)]">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <span>внутренняя заметка ВЕЗА</span>
                  </span>
                )}
                <span aria-hidden="true">·</span>
                <time dateTime={msg.timestamp} className="font-mono-tech">
                  {formatRelativeTimeRu(msg.timestamp)}
                </time>
              </div>

              <div
                className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed space-y-2 ${
                  isInternal
                    ? 'bg-[var(--amber-soft)] border border-[var(--line-2)] text-[var(--text)]'
                    : isUser
                      ? 'max-w-[90%] bg-[var(--accent)] text-[var(--accent-on)]'
                      : 'max-w-[90%] bg-[var(--side)] border border-[var(--line)] text-[var(--text)]'
                }`}
              >
                <p>{msg.text}</p>

                {msg.attachment && (
                  <button
                    type="button"
                    onClick={() => onOpenRequestFromChat(msg.attachment!.refId)}
                    className={`w-full text-left p-2 rounded-md border text-[11px] transition-colors cursor-pointer ${
                      isUser && !isInternal
                        ? 'bg-black/15 border-white/25 hover:bg-black/25 text-[var(--accent-on)]'
                        : 'bg-[var(--surface)] border-[var(--line-2)] hover:border-[var(--accent)] text-[var(--text)]'
                    }`}
                  >
                    <p className="font-semibold">{msg.attachment.label}</p>
                    <p className={isUser && !isInternal ? 'opacity-85' : 'text-[var(--text-2)]'}>
                      {msg.attachment.meta} · Открыть рядом
                    </p>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick engineering message templates */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_TEMPLATES.map((tpl) => (
          <button
            key={tpl}
            type="button"
            onClick={() => setDraftText(tpl)}
            className="text-[11px] text-left px-2.5 py-1 bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)] rounded-md transition-colors cursor-pointer"
          >
            {tpl}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="space-y-2">
        {canWriteInternalNote && (
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-2)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={asInternalNote}
              onChange={(e) => setAsInternalNote(e.target.checked)}
              className="accent-[var(--accent)] w-3.5 h-3.5 rounded cursor-pointer"
            />
            <Lock className="w-3 h-3 text-[var(--amber-text)]" aria-hidden="true" />
            <span>Внутренняя заметка ВЕЗА (не видна проектировщику)</span>
          </label>
        )}

        {showAttachPicker && (
          <div className="p-2.5 bg-[var(--side)] border border-[var(--line)] rounded-lg flex items-center gap-2">
            <label htmlFor="chat-attach-req" className="text-xs text-[var(--text-2)] shrink-0">
              Прикрепить заявку:
            </label>
            <select
              id="chat-attach-req"
              value={selectedAttachReqId}
              onChange={(e) => setSelectedAttachReqId(e.target.value)}
              className="flex-1 min-w-0 h-8 px-2 text-xs bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md"
            >
              <option value="">Не выбрано</option>
              {requests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} — {r.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSelectedAttachReqId('');
                setShowAttachPicker(false);
              }}
              aria-label="Закрыть выбор вложения"
              className="p-1 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => setShowAttachPicker((v) => !v)}
            aria-label="Прикрепить черновик или заявку"
            className={`h-9 px-2.5 rounded-md border transition-colors cursor-pointer shrink-0 ${
              attachedReq || showAttachPicker
                ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]'
                : 'bg-[var(--surface)] border-[var(--line-2)] text-[var(--text-2)] hover:bg-[var(--hover)]'
            }`}
          >
            <Paperclip className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="flex-1 min-w-0">
            <label htmlFor="chat-input" className="sr-only">
              Сообщение в переписку
            </label>
            <input
              id="chat-input"
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={
                asInternalNote
                  ? 'Внутренняя заметка для коллег ВЕЗА...'
                  : 'Напишите сообщение (например, уточнить габарит ВЕРОСА)...'
              }
              className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <button
            type="submit"
            disabled={!draftText.trim()}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Отправить</span>
          </button>
        </div>
      </form>
    </div>
  );
};
