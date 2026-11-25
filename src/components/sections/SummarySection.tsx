import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Columns2,
  FilePenLine,
  FolderKanban,
  Lock,
  MessageSquare,
  Plus,
} from 'lucide-react';
import { isVezaStaff } from '../../api';
import type {
  AuditEvent,
  ChatThread,
  HvacProject,
  SavedCalculation,
  SelectionRequest,
  UserProfile,
  WorkspaceSection,
} from '../../types/hvac';
import { formatRelativeTimeRu, formatShortDateRu } from '../../utils/timeFormat';

interface SummarySectionProps {
  currentUser: UserProfile;
  activeProject: HvacProject | null;
  projects: HvacProject[];
  requests: SelectionRequest[];
  calculations: SavedCalculation[];
  threads: ChatThread[];
  events: AuditEvent[];
  onOpenSection: (section: WorkspaceSection, options?: { beside?: boolean }) => void;
  onOpenRequest: (requestId: string, beside?: boolean) => void;
  onOpenThread: (threadId: string, beside?: boolean) => void;
  onCreateDraft: () => void;
}

export const SummarySection: React.FC<SummarySectionProps> = ({
  currentUser,
  activeProject,
  projects,
  requests,
  calculations,
  threads,
  events,
  onOpenSection,
  onOpenRequest,
  onOpenThread,
  onCreateDraft,
}) => {
  const [scope, setScope] = useState<'current' | 'all'>(
    activeProject ? 'current' : 'all',
  );
  const staff = isVezaStaff(currentUser);

  const filterByProject = <T extends { projectId?: string }>(list: T[]): T[] => {
    if (scope === 'all' || !activeProject) return list;
    return list.filter((item) => item.projectId === activeProject.id);
  };

  const scopedRequests = useMemo(() => filterByProject(requests), [requests, scope, activeProject]);
  const scopedCalcs = useMemo(() => filterByProject(calculations), [calculations, scope, activeProject]);
  const scopedThreads = useMemo(() => filterByProject(threads), [threads, scope, activeProject]);
  const scopedEvents = useMemo(() => {
    if (scope === 'all' || !activeProject) return events;
    return events.filter((ev) => !ev.projectId || ev.projectId === activeProject.id);
  }, [events, scope, activeProject]);

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );

  // "Ход за вами" — items requiring action from the current user
  const myTurnItems = useMemo(() => {
    const out: {
      id: string;
      dotTone: 'amber' | 'sky' | 'green';
      title: string;
      detail: string;
      projectLabel?: string;
      actionLabel: string;
      onAction: () => void;
      onBeside: () => void;
    }[] = [];

    for (const req of scopedRequests) {
      const proj = projectById.get(req.projectId);
      const isMyTurn = staff
        ? req.status === 'exact_review' || req.turn === 'veza'
        : req.status === 'draft' || req.status === 'preliminary' || req.turn === 'designer';

      if (!isMyTurn) continue;
      out.push({
        id: `turn-req-${req.id}`,
        dotTone: req.status === 'preliminary' ? 'sky' : 'amber',
        title: `${req.code} · ${req.title}`,
        detail:
          req.status === 'preliminary'
            ? 'Предварительный подбор готов — проверьте габариты и уточните напор'
            : req.status === 'draft'
              ? `Черновик · ${req.items.length} поз. · можно отправить с неполными данными`
              : 'Заявка ожидает проверки инженера ВЕЗА',
        projectLabel: scope === 'all' ? proj?.shortName || proj?.name : undefined,
        actionLabel: req.status === 'draft' ? 'Дополнить' : 'Открыть',
        onAction: () => onOpenRequest(req.id, false),
        onBeside: () => onOpenRequest(req.id, true),
      });
    }

    for (const thread of scopedThreads) {
      const proj = projectById.get(thread.projectId);
      const hasUnread = thread.unreadCount > 0;
      const isTurn = staff ? thread.turn === 'veza' : thread.turn === 'designer';
      if (!hasUnread && !isTurn) continue;
      const last = thread.messages[thread.messages.length - 1];
      out.push({
        id: `turn-thr-${thread.id}`,
        dotTone: 'green',
        title: thread.subject,
        detail: last
          ? `${last.authorName}: ${last.text.slice(0, 96)}${last.text.length > 96 ? '…' : ''}`
          : 'Ожидает ответа',
        projectLabel: scope === 'all' ? proj?.shortName || proj?.name : undefined,
        actionLabel: 'Ответить',
        onAction: () => onOpenThread(thread.id, false),
        onBeside: () => onOpenThread(thread.id, true),
      });
    }

    return out;
  }, [scopedRequests, scopedThreads, projectById, scope, staff, onOpenRequest, onOpenThread]);

  const draftRequests = useMemo(
    () => scopedRequests.filter((r) => r.status === 'draft'),
    [scopedRequests],
  );

  return (
    <div className="space-y-6">
      {/* Header row: scope switch + primary create action */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--text)] truncate">
            {scope === 'current' && activeProject
              ? `Сводка · ${activeProject.shortName || activeProject.name}`
              : 'Сводка по всем проектам'}
          </h2>
          <p className="text-xs text-[var(--text-2)] mt-0.5">
            {staff
              ? `${currentUser.roleLabel} · очередь подбора и лента событий`
              : activeProject && scope === 'current'
                ? `${activeProject.code || ''} · ${activeProject.city} · ${activeProject.stage}`
                : `Доступно проектов: ${projects.length}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeProject && (
            <div
              role="group"
              aria-label="Область сводки"
              className="inline-flex items-center p-0.5 rounded-md border border-[var(--line-2)] bg-[var(--side)]"
            >
              <button
                type="button"
                aria-pressed={scope === 'current'}
                onClick={() => setScope('current')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  scope === 'current'
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                Текущий проект
              </button>
              <button
                type="button"
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                    : 'text-[var(--text-2)] hover:text-[var(--text)]'
                }`}
              >
                Все проекты
              </button>
            </div>
          )}

          {currentUser.role !== 'designer_viewer' && (
            <button
              type="button"
              onClick={onCreateDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Новый черновик</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-column Flux grid (no decorative counter cards) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left column: Ход за вами + Черновики */}
        <div className="xl:col-span-7 space-y-6">
          {/* 1. Ход за вами */}
          <section aria-labelledby="summary-turn-heading">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3
                id="summary-turn-heading"
                className="text-xs font-semibold text-[var(--text-2)]"
              >
                {staff ? '1. Очередь и ответы' : '1. Ход за вами'}
              </h3>
              <span className="text-xs font-mono-tech text-[var(--text-3)]">
                {myTurnItems.length}
              </span>
            </div>

            {myTurnItems.length === 0 ? (
              <p className="text-xs text-[var(--text-2)] py-3 border-t border-[var(--line)]">
                Ничего не ждёт вашего ответа.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                {myTurnItems.map((item) => (
                  <li
                    key={item.id}
                    className="py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--hover)] -mx-2 px-2 rounded transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            item.dotTone === 'amber'
                              ? 'bg-[var(--amber)]'
                              : item.dotTone === 'sky'
                                ? 'bg-[var(--sky)]'
                                : 'bg-[var(--green)]'
                          }`}
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          onClick={item.onAction}
                          className="text-left text-[13px] font-medium text-[var(--text)] hover:text-[var(--accent-text)] truncate cursor-pointer"
                        >
                          {item.title}
                        </button>
                      </div>
                      <p className="text-xs text-[var(--text-2)] mt-0.5 pl-3.5 line-clamp-2">
                        {item.projectLabel ? `${item.projectLabel} · ` : ''}
                        {item.detail}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={item.onAction}
                        className="px-2.5 py-1 text-xs font-medium rounded border border-[var(--line-2)] bg-[var(--surface)] hover:bg-[var(--sel)] text-[var(--text)] cursor-pointer whitespace-nowrap"
                      >
                        {item.actionLabel}
                      </button>
                      <button
                        type="button"
                        onClick={item.onBeside}
                        title="Открыть во второй панели рядом"
                        aria-label={`Открыть рядом: ${item.title}`}
                        className="p-1.5 text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--sel)] rounded cursor-pointer"
                      >
                        <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 2. Черновики */}
          <section aria-labelledby="summary-drafts-heading">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3
                id="summary-drafts-heading"
                className="text-xs font-semibold text-[var(--text-2)]"
              >
                2. Черновики заявок
              </h3>
              <button
                type="button"
                onClick={() => onOpenSection('requests')}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                Все заявки ({scopedRequests.length})
              </button>
            </div>

            {draftRequests.length === 0 ? (
              <p className="text-xs text-[var(--text-2)] py-3 border-t border-[var(--line)]">
                Открытых черновиков нет.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                {draftRequests.map((req) => (
                  <li
                    key={req.id}
                    className="py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--hover)] -mx-2 px-2 rounded transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenRequest(req.id, false)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text)] min-w-0">
                        <span className="font-mono-tech text-xs text-[var(--text-2)] whitespace-nowrap shrink-0">
                          {req.code}
                        </span>
                        <span className="truncate">{req.title}</span>
                      </div>
                      <p className="text-xs text-[var(--text-2)] mt-0.5">
                        {req.items.length} поз. · обновлено {formatRelativeTimeRu(req.updatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenRequest(req.id, true)}
                      className="text-xs text-[var(--text-2)] hover:text-[var(--accent-text)] whitespace-nowrap cursor-pointer"
                    >
                      Рядом
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right column: Проект сегодня + Быстрые переходы */}
        <div className="xl:col-span-5 space-y-6">
          <section
            aria-labelledby="summary-project-today-heading"
            className="rounded-lg border border-[var(--line)] bg-[var(--side)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="summary-project-today-heading"
                className="text-xs font-semibold text-[var(--text-2)]"
              >
                3. Проект сегодня
              </h3>
              {activeProject && (
                <span className="text-xs text-[var(--text-2)] tabular-nums">
                  Выдача: {formatShortDateRu(activeProject.deadline)}
                </span>
              )}
            </div>

            <dl className="divide-y divide-[var(--line)] text-xs">
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-[var(--text-2)] flex items-center gap-2">
                  <FolderKanban className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                  <span>Проекты</span>
                </dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => onOpenSection('projects')}
                    className="font-medium text-[var(--text)] hover:text-[var(--accent-text)] tabular-nums cursor-pointer"
                  >
                    {projects.length} активных
                  </button>
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-[var(--text-2)] flex items-center gap-2">
                  <Calculator className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                  <span>Расчёты ОВиК</span>
                </dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => onOpenSection('calculations')}
                    className="font-medium text-[var(--text)] hover:text-[var(--accent-text)] tabular-nums cursor-pointer"
                  >
                    {scopedCalcs.length} сохранённых
                  </button>
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-[var(--text-2)] flex items-center gap-2">
                  <FilePenLine className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                  <span>Заявки</span>
                </dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => onOpenSection('requests')}
                    className="font-medium text-[var(--text)] hover:text-[var(--accent-text)] tabular-nums cursor-pointer"
                  >
                    {scopedRequests.length} всего · {draftRequests.length} черн.
                  </button>
                </dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-[var(--text-2)] flex items-center gap-2">
                  <MessageSquare className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                  <span>Сообщения</span>
                </dt>
                <dd>
                  <button
                    type="button"
                    onClick={() => onOpenSection('communication')}
                    className="font-medium text-[var(--text)] hover:text-[var(--accent-text)] tabular-nums cursor-pointer"
                  >
                    {scopedThreads.length} тем ·{' '}
                    {scopedThreads.reduce((s, t) => s + t.unreadCount, 0)} новых
                  </button>
                </dd>
              </div>
            </dl>

            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenSection('calculations', { beside: false })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--line-2)] bg-[var(--surface)] hover:bg-[var(--hover)] text-[var(--text)] cursor-pointer"
              >
                <span>Расчёты ОВиК</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenSection('selection', { beside: true })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border border-[var(--line-2)] bg-[var(--surface)] hover:bg-[var(--hover)] text-[var(--text)] cursor-pointer"
              >
                <Columns2 className="w-3 h-3" aria-hidden="true" />
                <span>Подбор рядом</span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Bottom full-width section: Лента событий проекта (из src/api/events) */}
      <section aria-labelledby="summary-events-heading" className="pt-2">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3
            id="summary-events-heading"
            className="text-xs font-semibold text-[var(--text-2)]"
          >
            4. Лента событий ({scopedEvents.length})
          </h3>
          <span className="text-[11px] text-[var(--text-3)]">
            Каждое изменение данных фиксируется в журнале
          </span>
        </div>

        {scopedEvents.length === 0 ? (
          <p className="text-xs text-[var(--text-2)] py-3 border-t border-[var(--line)]">
            Событий по выбранному фильтру пока нет.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {scopedEvents.slice(0, 8).map((ev) => {
              const proj = ev.projectId ? projectById.get(ev.projectId) : undefined;
              return (
                <li
                  key={ev.id}
                  className="py-2 flex items-baseline gap-3 text-xs"
                >
                  <time
                    dateTime={ev.at}
                    className="font-mono-tech text-[11px] text-[var(--text-3)] whitespace-nowrap shrink-0 w-20"
                  >
                    {formatRelativeTimeRu(ev.at)}
                  </time>
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-[var(--text)]">{ev.actorName}</span>
                    {ev.visibility === 'veza_only' && (
                      <span className="inline-flex items-center gap-1 ml-2 text-[11px] text-[var(--amber-text)]">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>только ВЕЗА</span>
                      </span>
                    )}
                    <span className="text-[var(--text-2)]"> — {ev.summary}</span>
                    {scope === 'all' && proj && (
                      <span className="text-[var(--text-3)]"> · {proj.shortName || proj.name}</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
