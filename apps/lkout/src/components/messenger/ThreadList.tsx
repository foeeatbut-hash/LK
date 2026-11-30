import React, { useMemo } from 'react';
import { AtSign, Search, X } from 'lucide-react';
import type { ChatThread, HvacProject } from '../../types/hvac';
import type { ChatSearchHit } from '../../api/chat';
import { formatRelativeTimeRu } from '../../utils/timeFormat';
import { highlightParts } from '../../utils/chatView';

export type ListFilter = 'all' | 'unread' | 'turn';

interface Props {
  threads: ChatThread[];
  projects: HvacProject[];
  activeId: string;
  query: string;
  onQuery: (q: string) => void;
  filter: ListFilter;
  onFilter: (f: ListFilter) => void;
  hits: ChatSearchHit[];
  searching: boolean;
  onSelect: (id: string) => void;
  onOpenHit: (hit: ChatSearchHit) => void;
  meId: string;
}

function lastOf(t: ChatThread) {
  return [...t.messages].reverse().find((m) => !m.deletedAt && m.kind !== 'system') ?? t.messages[t.messages.length - 1];
}

function Highlight({ text, q }: { text: string; q: string }) {
  return (
    <>
      {highlightParts(text, q).map((p, i) =>
        p.hit ? (
          <mark key={i} className="bg-[var(--amber-soft)] text-[var(--text)] rounded-sm">
            {p.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{p.text}</React.Fragment>
        ),
      )}
    </>
  );
}

export const ThreadList: React.FC<Props> = ({
  threads,
  projects,
  activeId,
  query,
  onQuery,
  filter,
  onFilter,
  hits,
  searching,
  onSelect,
  onOpenHit,
  meId,
}) => {
  const q = query.trim().toLowerCase();

  const shown = useMemo(() => {
    return threads.filter((t) => {
      if (filter === 'unread' && t.unreadCount === 0) return false;
      if (filter === 'turn' && t.turn !== 'designer') return false;
      if (!q) return true;
      const last = lastOf(t);
      return `${t.subject} ${t.hashtag ?? ''} ${t.vezaSpecialist} ${last?.text ?? ''}`.toLowerCase().includes(q);
    });
  }, [threads, filter, q]);

  const groups = useMemo(() => {
    const byProject = new Map<string, ChatThread[]>();
    for (const t of shown) {
      const list = byProject.get(t.projectId) ?? [];
      list.push(t);
      byProject.set(t.projectId, list);
    }
    const stamp = (t: ChatThread) => Date.parse(lastOf(t)?.timestamp ?? t.updatedAt) || 0;
    return [...byProject.entries()]
      .map(([projectId, list]) => ({
        projectId,
        name: (() => {
          const p = projects.find((x) => x.id === projectId);
          return p?.shortName || p?.name || 'Проект';
        })(),
        // Закрытые темы внизу.
        threads: list.sort((a, b) => Number(Boolean(a.closedAt)) - Number(Boolean(b.closedAt)) || stamp(b) - stamp(a)),
        unread: list.reduce((s, t) => s + t.unreadCount, 0),
        latest: Math.max(...list.map(stamp)),
      }))
      .sort((a, b) => b.latest - a.latest);
  }, [shown, projects]);

  const filters: Array<[ListFilter, string]> = [
    ['all', 'Все'],
    ['unread', 'Непрочитанные'],
    ['turn', 'Ждут вас'],
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--side)]">
      <div className="p-3 space-y-2.5 border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)]" aria-hidden="true" />
          <label htmlFor="chat-list-search" className="sr-only">
            Найти тему или сообщение
          </label>
          <input
            id="chat-list-search"
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Тема, сообщение, #тег"
            className="w-full h-8 pl-8 pr-7 text-xs bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)] placeholder:text-[var(--text-3)]"
          />
          {query && (
            <button type="button" onClick={() => onQuery('')} aria-label="Очистить поиск" className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-3)] cursor-pointer">
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>
        <div role="group" aria-label="Фильтр тем" className="flex gap-1">
          {filters.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onFilter(id)}
              aria-pressed={filter === id}
              className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                filter === id
                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)] font-semibold'
                  : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:bg-[var(--hover)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <nav aria-label="Темы переписки" className="flex-1 overflow-y-auto pane-scroll">
        {groups.length === 0 && (
          <p className="p-4 text-xs text-[var(--text-2)]">
            {q || filter !== 'all' ? 'Подходящих тем нет.' : 'Тем пока нет. Они появятся вместе с проектами и заявками.'}
          </p>
        )}
        {groups.map((g) => (
          <section key={g.projectId} aria-label={g.name}>
            <h3 className="sticky top-0 z-[1] flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-3)] bg-[var(--side)] border-b border-[var(--line)]">
              <span className="truncate">{g.name}</span>
              {g.unread > 0 && <span className="tabular-nums text-[var(--accent-text)]">{g.unread}</span>}
            </h3>
            <ul>
              {g.threads.map((t) => {
                const last = lastOf(t);
                const active = t.id === activeId;
                const preview = last
                  ? `${last.authorId === meId ? 'Вы' : last.authorName.split(/\s+/)[0]}: ${last.deletedAt ? 'сообщение удалено' : last.text || (last.attachments?.[0] ?? last.attachment)?.label || 'вложение'}`
                  : 'Сообщений пока нет';
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(t.id)}
                      aria-current={active ? 'true' : undefined}
                      aria-label={`${t.subject}${t.unreadCount ? `, непрочитанных: ${t.unreadCount}` : ''}`}
                      className={`w-full text-left px-3 py-2.5 border-b border-[var(--line)] cursor-pointer transition-colors ${
                        active ? 'bg-[var(--sel)]' : 'hover:bg-[var(--hover)]'
                      } ${t.closedAt ? 'opacity-70' : ''}`}
                    >
                      <span className="flex items-start gap-2">
                        <span className={`min-w-0 flex-1 text-[13px] leading-snug line-clamp-2 ${t.unreadCount ? 'font-semibold text-[var(--text)]' : 'font-medium text-[var(--text)]'}`}>
                          <Highlight text={t.subject} q={q} />
                        </span>
                        {last && (
                          <time dateTime={last.timestamp} className="shrink-0 text-[11px] text-[var(--text-3)] font-mono-tech mt-0.5">
                            {formatRelativeTimeRu(last.timestamp)}
                          </time>
                        )}
                      </span>
                      <span className="mt-1 flex items-center gap-2">
                        <span className="min-w-0 flex-1 text-xs text-[var(--text-2)] truncate">{preview}</span>
                        {(t.mentionUnread ?? 0) > 0 && (
                          <span className="shrink-0 text-[var(--amber-text)]" title="Вас упомянули">
                            <AtSign className="w-3.5 h-3.5" aria-label="Вас упомянули" />
                          </span>
                        )}
                        {t.unreadCount > 0 && (
                          <span className="shrink-0 min-w-[18px] h-[18px] px-1 grid place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-on)] text-[10px] font-semibold tabular-nums">
                            {t.unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-3)]">
                        {t.hashtag && <span className="font-mono-tech text-[var(--text-2)]">{t.hashtag}</span>}
                        {t.closedAt ? <span>закрыта</span> : t.turn === 'designer' ? <span className="text-[var(--amber-text)]">ждут вас</span> : t.turn === 'veza' ? <span>ждём ВЕЗА</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        {q.length >= 2 && (
          <section aria-label="Найдено в сообщениях">
            <h3 className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-3)] bg-[var(--side)] border-y border-[var(--line)]">
              В сообщениях {searching ? '· ищем…' : hits.length ? `· ${hits.length}` : ''}
            </h3>
            {!searching && hits.length === 0 && <p className="px-3 py-3 text-xs text-[var(--text-2)]">Ничего не найдено.</p>}
            <ul>
              {hits.map((h) => {
                const t = threads.find((x) => x.id === h.threadId);
                return (
                  <li key={`${h.threadId}:${h.messageId}`}>
                    <button
                      type="button"
                      onClick={() => onOpenHit(h)}
                      className="w-full text-left px-3 py-2 border-b border-[var(--line)] hover:bg-[var(--hover)] cursor-pointer"
                    >
                      <span className="flex justify-between gap-2 text-[11px] text-[var(--text-3)]">
                        <span className="truncate">{t?.subject ?? 'Тема'}</span>
                        <time dateTime={h.timestamp} className="shrink-0 font-mono-tech">{formatRelativeTimeRu(h.timestamp)}</time>
                      </span>
                      <span className="block text-xs text-[var(--text)] mt-0.5 line-clamp-2">
                        <span className="font-medium">{h.authorName.split(/\s+/)[0]}: </span>
                        <Highlight text={h.snippet} q={q} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </nav>
    </div>
  );
};
