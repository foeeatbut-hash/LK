import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FileText, ListPlus, Paperclip, Send, X } from 'lucide-react';
import type { ChatAttachment, ChatParticipant, SelectionRequest } from '../../types/hvac';
import {
  applySuggestion,
  filterByNameQuery,
  requestNumberOf,
  tokenizeText,
  triggerAt,
  type TriggerMatch,
} from '../../utils/chatView';
import { MAX_TEXT_LENGTH } from '../../../server/chatModel';
import { FileProblem, prepareFile, type PreparedFile } from './files';
import type { SendInput } from './useThreadSync';

export interface ComposerHandle {
  addFiles: (files: File[]) => void;
  focus: () => void;
  setText: (text: string) => void;
}

interface Props {
  threadId: string;
  participants: ChatParticipant[];
  requests: SelectionRequest[];
  meId: string;
  replyTo: { id: string; authorName: string; text: string } | null;
  editing: boolean;
  onCancelReply: () => void;
  onSend: (input: SendInput) => void;
  onEditLast: () => void;
  onProblem: (text: string) => void;
}

const TEMPLATES = [
  'Прошу прикинуть габариты ВЕРОСА по расходу, напор ΔP пришлю после увязки сети.',
  'Направьте, пожалуйста, BIM-модель (.rfa) и чертёж в DWG.',
  'Дополнили напор в заявке — можно переходить к точному подбору и ТКП.',
];

const DRAFT_PREFIX = 'veza_chat_draft_v1:';

function readDraft(threadId: string): string {
  try {
    return window.localStorage.getItem(DRAFT_PREFIX + threadId) ?? '';
  } catch {
    return '';
  }
}

function writeDraft(threadId: string, text: string): void {
  try {
    if (text) window.localStorage.setItem(DRAFT_PREFIX + threadId, text);
    else window.localStorage.removeItem(DRAFT_PREFIX + threadId);
  } catch {
    // хранилище недоступно — черновик живёт только в поле
  }
}

interface Suggestion {
  key: string;
  label: string;
  hint?: string;
  insert: string;
}

export const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  { threadId, participants, requests, meId, replyTo, editing, onCancelReply, onSend, onEditLast, onProblem },
  ref,
) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [reqAtt, setReqAtt] = useState<ChatAttachment | null>(null);
  const [menu, setMenu] = useState<null | 'attach' | 'templates'>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [suppress, setSuppress] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  const threadRef = useRef(threadId);

  // Черновик своей темы.
  useEffect(() => {
    threadRef.current = threadId;
    setText(readDraft(threadId));
    setFiles([]);
    setReqAtt(null);
    setMenu(null);
  }, [threadId]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (threadRef.current === threadId) writeDraft(threadId, text);
    }, 300);
    return () => clearTimeout(t);
  }, [text, threadId]);

  // Высота поля растёт с текстом, но не выше шести строк.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 152)}px`;
  }, [text]);

  const addFiles = useCallback(
    async (list: File[]) => {
      let acc = filesRef.current;
      for (const f of list) {
        try {
          const prepared = await prepareFile(f, acc);
          acc = [...acc, prepared];
          setFiles(acc);
        } catch (e) {
          onProblem(e instanceof FileProblem ? e.message : 'Не удалось добавить файл.');
        }
      }
    },
    [onProblem],
  );

  useImperativeHandle(
    ref,
    () => ({
      addFiles: (l) => void addFiles(l),
      focus: () => area.current?.focus(),
      setText: (t) => {
        setText(t);
        requestAnimationFrame(() => {
          area.current?.focus();
          area.current?.setSelectionRange(t.length, t.length);
        });
      },
    }),
    [addFiles],
  );

  // ----- подсказки «@» и «#» -----
  const match: TriggerMatch | null = useMemo(() => {
    const m = triggerAt(text, caret);
    if (!m) return null;
    return suppress === `${m.start}:${m.trigger}` ? null : m;
  }, [text, caret, suppress]);

  const suggestions: Suggestion[] = useMemo(() => {
    if (!match) return [];
    if (match.trigger === '@') {
      return filterByNameQuery(
        participants.filter((p) => p.id !== meId),
        match.query,
      )
        .slice(0, 6)
        .map((p) => ({ key: p.id, label: p.name, hint: p.role, insert: `@${p.name}` }));
    }
    const q = match.query.toLowerCase().replace(/^з-?/, '');
    const out: Suggestion[] = [];
    for (const r of requests) {
      const n = requestNumberOf(r.code);
      if (n === null) continue;
      if (q && !String(n).includes(q) && !match.query.toLowerCase().startsWith('з')) continue;
      out.push({ key: `r${r.id}`, label: `#З-${n}`, hint: r.title, insert: `#З-${n}` });
    }
    const n0 = requests[0] ? Math.max(1, requests[0].items.length) : 0;
    for (let i = 1; i <= Math.min(n0, 4); i += 1) {
      if (!match.query || 'поз'.startsWith(match.query.toLowerCase().replace(/-.*$/, '').slice(0, 3))) {
        out.push({ key: `p${i}`, label: `#поз-${i}`, hint: 'Позиция заявки', insert: `#поз-${i}` });
      }
    }
    return out.slice(0, 6);
  }, [match, participants, requests, meId]);

  useEffect(() => setActive(0), [match?.query, match?.trigger]);

  const pick = (s: Suggestion) => {
    if (!match) return;
    const r = applySuggestion(text, match, caret, s.insert);
    setText(r.text);
    requestAnimationFrame(() => {
      area.current?.focus();
      area.current?.setSelectionRange(r.caret, r.caret);
      setCaret(r.caret);
    });
  };

  const canSend = (text.trim().length > 0 || files.length > 0 || reqAtt !== null) && text.length <= MAX_TEXT_LENGTH;

  const submit = () => {
    if (!canSend) return;
    const names = tokenizeText(text, participants).filter((t) => t.kind === 'mention');
    const mentions = [...new Set(names.map((t) => (t.kind === 'mention' ? t.userId : '')).filter(Boolean))];
    onSend({
      text: text.trim(),
      replyToId: replyTo?.id,
      mentions: mentions.length ? mentions : undefined,
      attachments: reqAtt ? [reqAtt] : undefined,
      files: files.length ? files : undefined,
    });
    setText('');
    setFiles([]);
    setReqAtt(null);
    writeDraft(threadId, '');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (match && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((a) => (a + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((a) => (a - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pick(suggestions[active]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSuppress(`${match.start}:${match.trigger}`);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      submit();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
      return;
    }
    if (e.key === 'Escape') {
      if (menu) setMenu(null);
      else if (replyTo) onCancelReply();
      return;
    }
    if (e.key === 'ArrowUp' && text === '' && !editing) {
      e.preventDefault();
      onEditLast();
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const list = Array.from(e.clipboardData.files);
    if (list.length > 0) {
      e.preventDefault();
      void addFiles(list);
    }
  };

  const listId = `chat-suggest-${threadId}`;

  return (
    <div className="border-t border-[var(--line)] bg-[var(--surface)] px-3 sm:px-4 pt-2.5 pb-3 relative">
      {replyTo && (
        <div className="mb-2 flex items-start gap-2 border-l-2 border-[var(--accent)] pl-2 text-[11px] bg-[var(--side)] rounded-r py-1 pr-1">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[var(--accent-text)] truncate">Ответ: {replyTo.authorName}</p>
            <p className="text-[var(--text-2)] truncate">{replyTo.text}</p>
          </div>
          <button type="button" onClick={onCancelReply} aria-label="Отменить ответ" className="p-1 text-[var(--text-3)] hover:text-[var(--text)] cursor-pointer">
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {(files.length > 0 || reqAtt) && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Вложения к сообщению">
          {reqAtt && (
            <li className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line-2)] bg-[var(--side)] pl-2 pr-1 py-1 text-[11px] max-w-full">
              <FileText className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
              <span className="truncate">{reqAtt.label}</span>
              <button type="button" onClick={() => setReqAtt(null)} aria-label={`Убрать ${reqAtt.label}`} className="p-0.5 cursor-pointer">
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </li>
          )}
          {files.map((f) => (
            <li key={f.id} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line-2)] bg-[var(--side)] pl-1 pr-1 py-1 text-[11px] max-w-full">
              {f.preview ? (
                <img src={f.preview} alt="" className="w-7 h-7 object-cover rounded" />
              ) : (
                <FileText className="w-3.5 h-3.5 ml-1 text-[var(--text-3)]" aria-hidden="true" />
              )}
              <span className="truncate max-w-[160px]">{f.name}</span>
              <span className="text-[var(--text-3)] shrink-0">{f.sizeLabel}</span>
              <button
                type="button"
                onClick={() => setFiles((l) => l.filter((x) => x.id !== f.id))}
                aria-label={`Убрать ${f.name}`}
                className="p-0.5 cursor-pointer"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {match && suggestions.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label={match.trigger === '@' ? 'Упомянуть' : 'Хэштег'}
          className="absolute left-3 sm:left-4 bottom-full mb-1 z-20 w-[min(340px,calc(100%-24px))] rounded-lg border border-[var(--line-2)] bg-[var(--surface)] shadow-[var(--shadow-pop)] py-1"
        >
          {suggestions.map((s, i) => (
            <li key={s.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(s)}
                className={`w-full text-left px-3 py-1.5 text-xs cursor-pointer ${i === active ? 'bg-[var(--sel)]' : 'hover:bg-[var(--hover)]'}`}
              >
                <span className="font-medium text-[var(--text)]">{s.label}</span>
                {s.hint && <span className="ml-2 text-[var(--text-3)] truncate">{s.hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex items-end gap-2">
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenu((m) => (m === 'attach' ? null : 'attach'))}
            aria-label="Прикрепить"
            aria-haspopup="menu"
            aria-expanded={menu === 'attach'}
            className="h-9 w-9 grid place-items-center rounded-md border border-[var(--line-2)] text-[var(--text-2)] hover:bg-[var(--hover)] cursor-pointer"
          >
            <Paperclip className="w-4 h-4" aria-hidden="true" />
          </button>
          {menu === 'attach' && (
            <div role="menu" className="absolute bottom-full mb-1 left-0 z-20 w-60 rounded-lg border border-[var(--line-2)] bg-[var(--surface)] shadow-[var(--shadow-pop)] py-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  fileInput.current?.click();
                }}
                className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--hover)] cursor-pointer"
              >
                Файл с компьютера
                <span className="block text-[11px] text-[var(--text-3)]">до 2 МБ, не больше 5 штук</span>
              </button>
              {requests.length > 0 && (
                <div className="border-t border-[var(--line)] mt-1 pt-1">
                  <p className="px-3 py-1 text-[11px] text-[var(--text-3)]">Заявка проекта</p>
                  {requests.slice(0, 6).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setReqAtt({ type: 'request', refId: r.id, label: `${r.code} · ${r.title.slice(0, 40)}`, meta: `${r.items.length} поз.` });
                        setMenu(null);
                        area.current?.focus();
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs hover:bg-[var(--hover)] truncate cursor-pointer"
                    >
                      {r.code} — {r.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenu((m) => (m === 'templates' ? null : 'templates'))}
            aria-label="Шаблоны сообщений"
            aria-haspopup="menu"
            aria-expanded={menu === 'templates'}
            className="h-9 w-9 grid place-items-center rounded-md border border-[var(--line-2)] text-[var(--text-2)] hover:bg-[var(--hover)] cursor-pointer"
          >
            <ListPlus className="w-4 h-4" aria-hidden="true" />
          </button>
          {menu === 'templates' && (
            <div role="menu" className="absolute bottom-full mb-1 left-0 z-20 w-72 rounded-lg border border-[var(--line-2)] bg-[var(--surface)] shadow-[var(--shadow-pop)] py-1">
              {TEMPLATES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setText((cur) => (cur ? `${cur}\n${t}` : t));
                    setMenu(null);
                    area.current?.focus();
                  }}
                  className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--hover)] cursor-pointer"
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <label htmlFor={`chat-input-${threadId}`} className="sr-only">
          Сообщение
        </label>
        <textarea
          ref={area}
          id={`chat-input-${threadId}`}
          rows={1}
          value={text}
          maxLength={MAX_TEXT_LENGTH + 200}
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart ?? e.target.value.length);
            setSuppress(null);
          }}
          onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart ?? 0)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          placeholder="Сообщение"
          title="Enter — отправить, Shift+Enter — новая строка"
          aria-describedby={`chat-hint-${threadId}`}
          aria-autocomplete="list"
          aria-controls={match && suggestions.length ? listId : undefined}
          className="flex-1 min-w-0 resize-none px-3 py-2 text-sm leading-5 bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)] placeholder:text-[var(--text-3)]"
          style={{ maxHeight: 152 }}
        />

        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Отправить"
          className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed rounded-md cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Отправить</span>
        </button>
      </div>
      <p id={`chat-hint-${threadId}`} className="sr-only">
        Enter отправляет сообщение, Shift+Enter переносит строку, стрелка вверх в пустом поле правит последнее своё сообщение.
      </p>
      {text.length > MAX_TEXT_LENGTH - 400 && (
        <p className={`mt-1 text-[11px] text-right ${text.length > MAX_TEXT_LENGTH ? 'text-[var(--rose-text)]' : 'text-[var(--text-3)]'}`}>
          {text.length} / {MAX_TEXT_LENGTH}
        </p>
      )}
    </div>
  );
});
