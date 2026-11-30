import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Calendar,
  Layers,
  MapPin,
  Plus,
  Settings2,
  ThermometerSnowflake,
} from 'lucide-react';
import type {
  HvacProject,
  HvacSystem,
  Room,
  SavedCalculation,
  SelectionRequest,
} from '../../types/hvac';
import { formatShortDateRu } from '../../utils/timeFormat';
import type { ProjectSettingsGroupId } from './ProjectSettingsSection';

interface ProjectsSectionProps {
  projects: HvacProject[];
  activeProjectId?: string | null;
  rooms: Room[];
  systems: HvacSystem[];
  requests: SelectionRequest[];
  calculations: SavedCalculation[];
  canCreate?: boolean;
  onSelectActiveProject?: (projectId: string) => void;
  onOpenNewProjectWizard: () => void;
  onOpenProjectSettings: (projectId: string, group?: ProjectSettingsGroupId) => void;
  onOpenProjectRequests: (projectId: string) => void;
  onCreateDraftForProject: (projectId: string) => void;
}

export const ProjectsSection: React.FC<ProjectsSectionProps> = ({
  projects,
  activeProjectId,
  rooms,
  systems,
  requests,
  calculations,
  canCreate = true,
  onSelectActiveProject,
  onOpenNewProjectWizard,
  onOpenProjectSettings,
  onOpenProjectRequests,
  onCreateDraftForProject,
}) => {
  const [showArchived, setShowArchived] = useState(false);

  const archivedCount = useMemo(
    () => projects.filter((p) => p.archived).length,
    [projects],
  );

  const visibleProjects = useMemo(
    () => (showArchived ? projects : projects.filter((p) => !p.archived)),
    [projects, showArchived],
  );

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text)]">
            Объекты и проекты ОВиК ({visibleProjects.length})
          </h3>
          <p className="text-xs text-[var(--text-2)]">
            Климатология СП 131, общие таблицы помещений и систем, настройки и заявки ВЕЗА
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                showArchived
                  ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent-text)]'
                  : 'bg-[var(--surface)] border-[var(--line-2)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
              }`}
            >
              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Архив ({archivedCount})</span>
            </button>
          )}

          {canCreate && (
            <button
              type="button"
              onClick={onOpenNewProjectWizard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Новый проект</span>
            </button>
          )}
        </div>
      </div>

      {/* Projects list */}
      {visibleProjects.length === 0 ? (
        <div className="p-6 text-center rounded-lg border border-[var(--line)] bg-[var(--side)] text-xs text-[var(--text-2)] space-y-2">
          <p>Нет активных проектов для текущей учётной записи.</p>
          {canCreate && (
            <button
              type="button"
              onClick={onOpenNewProjectWizard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-md cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Создать первый проект</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleProjects.map((proj) => {
            const linkedReqs = requests.filter((r) => r.projectId === proj.id);
            const linkedDrafts = linkedReqs.filter((r) => r.status === 'draft').length;
            const linkedCalcs = calculations.filter((c) => c.projectId === proj.id);
            const staleCalcs = linkedCalcs.filter((c) => c.stale).length;
            const projRooms = rooms.filter((r) => r.projectId === proj.id);
            const projSystems = systems.filter((s) => s.projectId === proj.id);
            const isCurrent = activeProjectId === proj.id;

            return (
              <article
                key={proj.id}
                className={`bg-[var(--surface)] border rounded-lg p-4 space-y-3 transition-colors ${
                  isCurrent ? 'border-[var(--accent)]' : 'border-[var(--line)]'
                } ${proj.archived ? 'opacity-75' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-2)]">
                      <span
                        className="w-2 h-2 rounded-[2px] rotate-45 shrink-0"
                        style={{ backgroundColor: proj.color || 'var(--accent)' }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[var(--accent-text)]">{proj.stage}</span>
                      {proj.archived && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--amber-text)] font-medium">В архиве</span>
                        </>
                      )}
                      {proj.code && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tech">{proj.code}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" aria-hidden="true" />
                        {proj.city}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-tech">
                        <ThermometerSnowflake className="w-3 h-3" aria-hidden="true" />
                        {proj.winterDesignTempC} °C
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono-tech">
                        <Calendar className="w-3 h-3" aria-hidden="true" />
                        до {formatShortDateRu(proj.deadline)}
                      </span>
                    </div>

                    <h4 className="text-[15px] font-semibold text-[var(--text)] mt-1">
                      {proj.name}
                    </h4>
                  </div>

                  {onSelectActiveProject && (
                    <button
                      type="button"
                      onClick={() => onSelectActiveProject(proj.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        isCurrent
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent-text)]'
                          : 'bg-[var(--surface)] border-[var(--line-2)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                      }`}
                    >
                      {isCurrent ? 'Текущий проект' : 'Сделать текущим'}
                    </button>
                  )}
                </div>

                <p className="text-xs text-[var(--text-2)] leading-relaxed">{proj.description}</p>

                {/* Rooms & Systems summary */}
                <div className="text-xs text-[var(--text-2)] flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[var(--line)]">
                  <span>
                    Системы ({projSystems.length || proj.systemsSummary.length}):{' '}
                    <strong className="font-medium text-[var(--text)]">
                      {projSystems.length > 0
                        ? projSystems
                            .map((s) =>
                              s.airflowM3h
                                ? `${s.tag} (${s.airflowM3h.value.toLocaleString('ru-RU')} ${s.airflowM3h.unit})`
                                : s.tag,
                            )
                            .join(', ')
                        : proj.systemsSummary.join(', ')}
                    </strong>
                  </span>
                  {projRooms.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Помещений: <strong className="text-[var(--text)]">{projRooms.length}</strong>
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
                  <div className="text-xs text-[var(--text-2)] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                    <span>
                      Заявок: <strong className="text-[var(--text)]">{linkedReqs.length}</strong>
                    </span>
                    {linkedDrafts > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--amber-text)] font-medium">
                          Черновиков: {linkedDrafts}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      Расчётов: <strong className="text-[var(--text)]">{linkedCalcs.length}</strong>
                    </span>
                    {staleCalcs > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[var(--amber-text)] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--amber)]" aria-hidden="true" />
                          устарело: {staleCalcs}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenProjectSettings(proj.id, 'general')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Settings2 className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                      <span>Настройки</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProjectSettings(proj.id, 'systems')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                      <span>Помещения и системы</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenProjectRequests(proj.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Заявки проекта</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {canCreate && !proj.archived && (
                      <button
                        type="button"
                        onClick={() => onCreateDraftForProject(proj.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Черновик</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
