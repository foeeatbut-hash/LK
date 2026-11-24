import React, { useEffect, useRef, useState } from 'react';
import {
  Paperclip,
  Phone,
  Send,
  X,
} from 'lucide-react';
import { ASSETS } from '../../data/seedData';
import type {
  ChatAttachment,
  ChatThread,
  SelectionRequest,
} from '../../types/hvac';

interface CommunicationSectionProps {
  threads: ChatThread[];
  activeThreadId: string;
  requests: SelectionRequest[];
  prefillMessage?: string | null;
  onConsumePrefill?: () => void;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (
    threadId: string,
    text: string,
    attachment?: ChatAttachment,
  ) => void;
  onOpenRequestFromChat: (requestId: string) => void;
}

const QUICK_TEMPLATES = [
  'Прошу прикинуть габариты ВЕРОСА по расходу, напор ΔP пришлю после увязки сети.',
  'Направьте, пожалуйста, BIM-модель (.rfa) и чертёж в DWG.',
  'Дополнил напор в заявке — можно переходить к точному подбору и ТКП.',
];

export const CommunicationSection: React.FC<CommunicationSectionProps> = ({
  threads,
  activeThreadId,
  requests,
  prefillMessage,
  onConsumePrefill,
  onSelectThread,
  onSendMessage,
  onOpenRequestFromChat,
}) => {
  const [draftText, setDraftText] = useState('');
  const [selectedAttachReqId, setSelectedAttachReqId] = useState<string>('');
  const [showAttachPicker, setShowAttachPicker] = useState(false);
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
      <div className="p-6 text-center text-sm text-slate-500">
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

    onSendMessage(activeThread.id, trimmed, attachment);
    setDraftText('');
    setSelectedAttachReqId('');
    setShowAttachPicker(false);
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
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors text-left cursor-pointer max-w-full truncate ${
                isActive
                  ? 'bg-[#007A3D]/8 border-[#007A3D] text-[#0C2419]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>{th.subject}</span>
              {th.unreadCount > 0 && (
                <span className="ml-1.5 text-[#007A3D] font-bold">
                  ({th.unreadCount})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Assigned VEZA Specialist Header Card */}
      <div className="bg-[#F7FAF8] border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={ASSETS.engineerAvatar}
            alt={`Специалист ВЕЗА ${activeThread.vezaSpecialist}`}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0C2419] truncate">
              {activeThread.vezaSpecialist}
            </p>
            <p className="text-xs text-slate-500 truncate">{activeThread.vezaRole}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-xs font-mono-tech text-slate-600 shrink-0">
          <Phone className="w-3.5 h-3.5 text-[#007A3D]" aria-hidden="true" />
          <span>{activeThread.vezaPhoneExt}</span>
        </div>
      </div>

      {/* Messages Feed */}
      <div
        ref={feedRef}
        className="flex-1 bg-white border border-slate-200 rounded-xl p-3.5 space-y-3 overflow-y-auto max-h-[340px] pane-scroll"
      >
        {activeThread.messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-1 px-1">
                <span className="font-medium text-slate-600">{msg.authorName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tech">{msg.timestamp}</span>
              </div>

              <div
                className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed space-y-2 ${
                  isUser
                    ? 'bg-[#007A3D] text-white'
                    : 'bg-slate-100 text-[#102119]'
                }`}
              >
                <p>{msg.text}</p>

                {msg.attachment && (
                  <button
                    type="button"
                    onClick={() => onOpenRequestFromChat(msg.attachment!.refId)}
                    className={`w-full text-left p-2 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                      isUser
                        ? 'bg-white/12 border-white/25 hover:bg-white/20 text-white'
                        : 'bg-white border-slate-200 hover:border-[#007A3D] text-[#0C2419]'
                    }`}
                  >
                    <p className="font-semibold">{msg.attachment.label}</p>
                    <p className={isUser ? 'text-emerald-100' : 'text-slate-500'}>
                      {msg.attachment.meta} · Открыть во 2-м окне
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
            className="text-[11px] text-left px-2.5 py-1 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-md transition-colors cursor-pointer"
          >
            {tpl}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="space-y-2">
        {showAttachPicker && (
          <div className="p-2.5 bg-[#F7FAF8] border border-slate-200 rounded-lg flex items-center gap-2">
            <label htmlFor="chat-attach-req" className="text-xs text-slate-600 shrink-0">
              Прикрепить заявку:
            </label>
            <select
              id="chat-attach-req"
              value={selectedAttachReqId}
              onChange={(e) => setSelectedAttachReqId(e.target.value)}
              className="flex-1 min-w-0 h-8 px-2 text-xs bg-white border border-slate-300 rounded-md"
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
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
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
            className={`h-10 px-2.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              attachedReq || showAttachPicker
                ? 'bg-[#007A3D]/10 border-[#007A3D] text-[#007A3D]'
                : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Paperclip className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="flex-1">
            <label htmlFor="chat-input" className="sr-only">
              Сообщение инженеру ВЕЗА
            </label>
            <input
              id="chat-input"
              type="text"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Напишите инженеру ВЕЗА (например, уточнить габарит ВЕРОСА)..."
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
            />
          </div>

          <button
            type="submit"
            disabled={!draftText.trim()}
            className="h-10 px-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-[#007A3D] hover:bg-[#006331] disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Отправить</span>
          </button>
        </div>
      </form>
    </div>
  );
};
