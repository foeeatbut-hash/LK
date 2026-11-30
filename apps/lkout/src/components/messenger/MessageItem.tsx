import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Copy,
  Download,
  FileText,
  Pencil,
  Pin,
  PinOff,
  Reply,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import type { HashtagRef } from '@veza/core';
import type { SyncMessage } from '../../../server/chatModel';
import type { ChatAttachment, ChatParticipant, RequestStatus, SelectionRequest } from '../../types/hvac';
import { fullDateLabel, highlightParts, timeLabel, tokenizeText } from '../../utils/chatView';

const STATUS_LABEL: Record<RequestStatus, string> = {
  draft: 'Черновик',
  preliminary: 'Предварительный подбор',
  exact_review: 'Проверка ВЕЗА',
  proposal_ready: 'Предложение готово',
};

export interface ItemActions {
  onReply: (m: SyncMessage) => void;
  onPin: (m: SyncMessage) => void;
  onCopy: (m: SyncMessage) => void;
  onEdit: (m: SyncMessage) => void;
  onDelete: (m: SyncMessage) => void;
  onRetry: (clientId: string) => void;
  onDiscard: (clientId: string) => void;
  onJumpTo: (messageId: string) => void;
  onOpenRequest: (requestId: string, position?: number) => void;
  onHashtag: (ref: HashtagRef, raw: string) => void;
  onOpenImage: (a: ChatAttachment) => void;
  onDownload: (a: ChatAttachment) => void;
  onToggleActions: (id: string) => void;
}

interface Props {
  message: SyncMessage;
  continued: boolean;
  endsGroup: boolean;
  meId: string;
  peerReadSeq: number;
  participants: ChatParticipant[];
  requests: SelectionRequest[];
  searchQuery: string;
  flash: boolean;
  actionsOpen: boolean;
  canEdit: boolean;
  closed: boolean;
  pinnedNow: boolean;
  actions: ItemActions;
  /** Правка прямо в ленте: поле ввода показывает Messenger. */
  editing: boolean;
  editor: React.ReactNode;
}

function initialsOf(m: SyncMessage): string {
  return (
    m.authorInitials ||
    m.authorName
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
  );
}

export function attachmentsOf(m: SyncMessage): ChatAttachment[] {
  return m.attachments ?? (m.attachment ? [m.attachment] : []);
}

export const Avatar: React.FC<{ message: Pick<SyncMessage, 'authorName' | 'authorInitials' | 'sender'>; size?: number }> = ({ message, size = 28 }) => {
  const veza = message.sender === 'veza';
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`grid place-items-center shrink-0 rounded-full text-[10px] font-semibold border ${
        veza
          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--line-2)]'
          : 'bg-[var(--side)] text-[var(--text-2)] border-[var(--line)]'
      }`}
    >
      {initialsOf(message as SyncMessage)}
    </span>
  );
};

const RichText: React.FC<{
  text: string;
  mentions: ChatParticipant[];
  meId: string;
  query: string;
  onHashtag: (ref: HashtagRef, raw: string) => void;
}> = ({ text, mentions, meId, query, onHashtag }) => {
  const tokens = tokenizeText(text, mentions);
  const hl = (t: string) =>
    highlightParts(t, query).map((p, i) =>
      p.hit ? (
        <mark key={i} className="bg-[var(--amber-soft)] text-[var(--text)] rounded-sm px-0.5">
          {p.text}
        </mark>
      ) : (
        <React.Fragment key={i}>{p.text}</React.Fragment>
      ),
    );
  return (
    <>
      {tokens.map((t, i) => {
        if (t.kind === 'text') return <React.Fragment key={i}>{hl(t.text)}</React.Fragment>;
        if (t.kind === 'url')
          return (
            <a
              key={i}
              href={t.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--sky-text)] underline underline-offset-2 break-all"
            >
              {t.text}
            </a>
          );
        if (t.kind === 'hashtag')
          return (
            <button
              key={i}
              type="button"
              onClick={() => onHashtag(t.ref, t.text)}
              className="text-[var(--accent-text)] font-medium hover:underline underline-offset-2 cursor-pointer"
            >
              {t.text}
            </button>
          );
        return (
          <span
            key={i}
            className={`rounded px-1 font-medium ${
              t.userId === meId ? 'bg-[var(--amber-soft)] text-[var(--amber-text)]' : 'bg-[var(--sel)] text-[var(--text)]'
            }`}
          >
            {t.text}
          </span>
        );
      })}
    </>
  );
};

const AttachmentView: React.FC<{
  att: ChatAttachment;
  mine: boolean;
  pending: boolean;
  requests: SelectionRequest[];
  actions: ItemActions;
}> = ({ att, pending, requests, actions }) => {
  if (att.type === 'request' || att.type === 'calculation') {
    const req = att.type === 'request' ? requests.find((r) => r.id === att.refId) : undefined;
    return (
      <button
        type="button"
        onClick={() => req && actions.onOpenRequest(req.id)}
        disabled={!req}
        className="w-full text-left rounded-md border border-[var(--line-2)] bg-[var(--surface)] px-2.5 py-2 hover:border-[var(--accent)] transition-colors cursor-pointer disabled:cursor-default"
      >
        <span className="block text-xs font-semibold text-[var(--text)] truncate">{att.label}</span>
        <span className="block text-[11px] text-[var(--text-2)] mt-0.5">
          {req ? `${STATUS_LABEL[req.status]} · ${req.items.length} поз.` : att.meta}
          {req && <span className="text-[var(--accent-text)]"> · Открыть рядом</span>}
        </span>
      </button>
    );
  }
  if (att.type === 'image' && att.preview) {
    return (
      <button
        type="button"
        onClick={() => !pending && actions.onOpenImage(att)}
        aria-label={`Открыть изображение ${att.label}`}
        className="block rounded-md overflow-hidden border border-[var(--line-2)] bg-[var(--surface)] cursor-zoom-in"
      >
        <img src={att.preview} alt={att.label} className="block max-w-full max-h-52 object-contain" loading="lazy" />
        <span className="block px-2 py-1 text-[11px] text-[var(--text-2)] text-left truncate">
          {att.label} · {att.meta}
        </span>
      </button>
    );
  }
  return (
    <div className="flex items-center gap-2.5 rounded-md border border-[var(--line-2)] bg-[var(--surface)] px-2.5 py-2">
      <FileText className="w-4 h-4 shrink-0 text-[var(--text-3)]" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-[var(--text)] truncate">{att.label}</span>
        <span className="block text-[11px] text-[var(--text-3)] truncate">
          {att.meta}
          {att.path && <span title={att.path}> · 07 Переписка</span>}
        </span>
      </span>
      {!pending && (
        <button
          type="button"
          onClick={() => actions.onDownload(att)}
          aria-label={`Скачать ${att.label}`}
          className="p-1.5 rounded text-[var(--text-2)] hover:bg-[var(--hover)] cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

const ToolButton: React.FC<{ label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }> = ({ label, onClick, danger, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={`p-1.5 rounded cursor-pointer ${danger ? 'text-[var(--rose-text)] hover:bg-[var(--rose-soft)]' : 'text-[var(--text-2)] hover:bg-[var(--hover)]'}`}
  >
    {children}
  </button>
);

export const MessageItem: React.FC<Props> = ({
  message: m,
  continued,
  endsGroup,
  meId,
  peerReadSeq,
  participants,
  requests,
  searchQuery,
  flash,
  actionsOpen,
  canEdit,
  closed,
  pinnedNow,
  actions,
  editing,
  editor,
}) => {
  const mine = m.authorId === meId;
  const pending = m.pending;
  const deleted = Boolean(m.deletedAt);
  const atts = attachmentsOf(m);
  const read = m.seq !== undefined && m.seq <= peerReadSeq;
  const mentionsMe = Boolean(m.mentions?.includes(meId));
  const failed = pending?.state === 'failed';

  const bubbleTone = deleted
    ? 'bg-transparent border border-dashed border-[var(--line-2)] text-[var(--text-3)]'
    : mine
      ? 'bg-[var(--accent-soft)] border border-[var(--line-2)] text-[var(--text)]'
      : 'bg-[var(--side)] border border-[var(--line)] text-[var(--text)]';

  return (
    <article
      aria-label={`${m.authorName}, ${fullDateLabel(m.timestamp)}${deleted ? ', удалено' : ''}`}
      className={`group relative flex gap-2 px-3 sm:px-4 ${continued ? 'pt-0.5' : 'pt-3'} ${endsGroup ? 'pb-1' : 'pb-0'} ${mine ? 'flex-row-reverse' : ''}`}
    >
      {!mine && (
        <div className="w-7 shrink-0">{!continued && <Avatar message={m} />}</div>
      )}
      <div className={`min-w-0 max-w-[82%] flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {!continued && !mine && (
          <p className="text-[11px] mb-1 px-0.5 flex items-baseline gap-1.5">
            <span className="font-semibold text-[var(--text)]">{m.authorName}</span>
            {m.authorRole && <span className="text-[var(--text-3)] truncate">{m.authorRole}</span>}
          </p>
        )}

        <div
          data-flash={flash ? 'true' : undefined}
          onClick={() => actions.onToggleActions(m.id)}
          className={`relative rounded-lg px-3 py-2 text-[13px] leading-relaxed space-y-2 min-w-0 max-w-full transition-shadow ${bubbleTone} ${
            flash ? 'ring-2 ring-[var(--accent)]' : ''
          } ${mentionsMe && !mine ? 'border-l-2 border-l-[var(--amber)]' : ''} ${pending ? 'opacity-80' : ''}`}
        >
          {!deleted && !editing && !pending && (
            <div
              className={`absolute -top-3.5 ${mine ? 'left-1' : 'right-1'} z-10 flex items-center gap-0.5 rounded-md border border-[var(--line-2)] bg-[var(--surface)] p-0.5 shadow-sm transition-opacity ${
                actionsOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
              }`}
              onClick={(e) => e.stopPropagation()}
              role="toolbar"
              aria-label="Действия с сообщением"
            >
              {!closed && (
                <ToolButton label="Ответить" onClick={() => actions.onReply(m)}>
                  <Reply className="w-3.5 h-3.5" aria-hidden="true" />
                </ToolButton>
              )}
              <ToolButton label={pinnedNow ? 'Открепить' : 'Закрепить'} onClick={() => actions.onPin(m)}>
                {pinnedNow ? <PinOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Pin className="w-3.5 h-3.5" aria-hidden="true" />}
              </ToolButton>
              {m.text && (
                <ToolButton label="Копировать текст" onClick={() => actions.onCopy(m)}>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </ToolButton>
              )}
              {canEdit && !closed && (
                <>
                  <ToolButton label="Изменить" onClick={() => actions.onEdit(m)}>
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  </ToolButton>
                  <ToolButton label="Удалить" onClick={() => actions.onDelete(m)} danger>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </ToolButton>
                </>
              )}
            </div>
          )}

          {deleted ? (
            <p className="italic text-xs">Сообщение удалено</p>
          ) : (
            <>
              {m.replyToId && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.onJumpTo(m.replyToId as string);
                  }}
                  className="block w-full text-left border-l-2 border-[var(--accent)] pl-2 py-0.5 text-[11px] bg-black/[0.03] dark:bg-white/[0.04] rounded-r cursor-pointer"
                >
                  <span className="block font-semibold text-[var(--accent-text)] truncate">
                    {m.replyPreview?.authorName ?? 'Сообщение'}
                  </span>
                  <span className="block text-[var(--text-2)] truncate">
                    {m.replyPreview?.deleted ? 'Сообщение удалено' : m.replyPreview?.text ?? 'Открыть сообщение'}
                  </span>
                </button>
              )}
              {editing ? (
                editor
              ) : (
                m.text && (
                  <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                    <RichText text={m.text} mentions={participants} meId={meId} query={searchQuery} onHashtag={actions.onHashtag} />
                  </p>
                )
              )}
              {atts.length > 0 && !editing && (
                <div className="space-y-1.5">
                  {atts.map((a) => (
                    <AttachmentView key={a.refId} att={a} mine={mine} pending={Boolean(pending)} requests={requests} actions={actions} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {(endsGroup || failed || pending) && (
          <div className="mt-0.5 px-0.5 flex items-center gap-1.5 text-[11px] text-[var(--text-3)]">
            {m.pinnedAt && !deleted && <Pin className="w-3 h-3 text-[var(--accent-text)]" aria-label="Закреплено" />}
            <time dateTime={m.timestamp} title={fullDateLabel(m.timestamp)} className="font-mono-tech">
              {timeLabel(m.timestamp)}
            </time>
            {m.editedAt && !deleted && <span>изменено</span>}
            {mine && !pending && !deleted && (
              read ? (
                <span className="inline-flex items-center gap-0.5 text-[var(--accent-text)]" title="Прочитано ВЕЗА">
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="sr-only">Прочитано ВЕЗА</span>
                </span>
              ) : (
                <span className="inline-flex" title="Доставлено">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="sr-only">Доставлено</span>
                </span>
              )
            )}
            {pending && !failed && <span>{pending.error ?? 'Отправляется…'}</span>}
            {failed && (
              <span className="inline-flex items-center gap-1.5 text-[var(--rose-text)]">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{pending?.error ?? 'Не отправлено'}</span>
                <button
                  type="button"
                  onClick={() => actions.onRetry(m.clientId as string)}
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-2 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" aria-hidden="true" />
                  Повторить
                </button>
                <button
                  type="button"
                  onClick={() => actions.onDiscard(m.clientId as string)}
                  aria-label="Убрать неотправленное сообщение"
                  className="p-0.5 cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
