import React, { useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  MapPin,
  Plus,
  ThermometerSnowflake,
  X,
} from 'lucide-react';
import type {
  HvacProject,
  SavedCalculation,
  SelectionRequest,
} from '../../types/hvac';
import { formatShortDateRu } from '../../utils/timeFormat';

interface ProjectsSectionProps {
  projects: HvacProject[];
  activeProjectId?: string | null;
  requests: SelectionRequest[];
  calculations: SavedCalculation[];
  canCreate?: boolean;
  onSelectActiveProject?: (projectId: string) => void;
  onCreateProject: (project: Omit<HvacProject, 'id'>) => void;
  onOpenProjectRequests: (projectId: string) => void;
  onCreateDraftForProject: (projectId: string) => void;
}

export const ProjectsSection: React.FC<ProjectsSectionProps> = ({
  projects,
  activeProjectId,
  requests,
  calculations,
  canCreate = true,
  onSelectActiveProject,
  onCreateProject,
  onOpenProjectRequests,
  onCreateDraftForProject,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('Москва');
  const [stage, setStage] = useState<HvacProject['stage']>('Стадия П');
  const [winterTemp, setWinterTemp] = useState('-26');
  const [deadline, setDeadline] = useState('2026-12-28');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      setFormError('Введите название объекта (минимум 3 символа).');
      return;
    }
    if (!city.trim()) {
      setFormError('Укажите город для привязки расчётной климатологии.');
      return;
    }

    onCreateProject({
      name: name.trim(),
      city: city.trim(),
      stage,
      winterDesignTempC: Number(winterTemp) || -26,
      deadline: deadline.trim() || '2026-12-28',
      curatorName: 'Сергей Лаптев (ВЕЗА ОВиК)',
      systemsSummary: ['П1 (проектируется)'],
      description:
        description.trim() ||
        'Новый объект ОВиК. Исходные данные и заявки формируются поэтапно.',
    });

    setName('');
    setDescription('');
    setFormError(null);
    setIsCreating(false);
  };

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text)]">
            Объекты и проекты ОВиК ({projects.length})
          </h3>
          <p className="text-xs text-[var(--text-2)]">
            Климатология, системы вентиляции и привязанные заявки ВЕЗА
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setIsCreating((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {isCreating ? (
              <>
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Отмена</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Новый проект</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Inline New Project Form */}
      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="bg-[var(--side)] border border-[var(--line)] rounded-lg p-4 space-y-3"
        >
          <p className="text-xs font-semibold text-[var(--text)]">Создание карточки объекта</p>

          {formError && (
            <p role="alert" className="text-xs text-[var(--rose-text)] font-medium">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="proj-name"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Название объекта
              </label>
              <input
                id="proj-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Напр. ЖК «Речной Парк», корпус 3"
                className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="proj-city"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Город / регион
              </label>
              <input
                id="proj-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="proj-stage"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Стадия проектирования
              </label>
              <select
                id="proj-stage"
                value={stage}
                onChange={(e) => setStage(e.target.value as HvacProject['stage'])}
                className="w-full h-9 px-2.5 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="Стадия П">Стадия П</option>
                <option value="Стадия РД">Стадия РД</option>
                <option value="Тендер">Тендер</option>
                <option value="Реконструкция">Реконструкция</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="proj-temp"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Расчётная t° зимы, °C
              </label>
              <input
                id="proj-temp"
                type="number"
                value={winterTemp}
                onChange={(e) => setWinterTemp(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="proj-deadline"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Срок выдачи раздела ОВиК
              </label>
              <input
                id="proj-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="proj-desc"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Примечания по объекту
              </label>
              <input
                id="proj-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ограничения венткамеры, требования к исполнению..."
                className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 py-1.5 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--hover)] rounded-md cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-md cursor-pointer"
            >
              Создать проект
            </button>
          </div>
        </form>
      )}

      {/* Projects list */}
      {projects.length === 0 ? (
        <div className="p-6 text-center rounded-lg border border-[var(--line)] bg-[var(--side)] text-xs text-[var(--text-2)]">
          Нет доступных проектов для текущей учётной записи.
        </div>
      ) : (
        <div className="space-y-3">
          {projects.map((proj) => {
            const linkedReqs = requests.filter((r) => r.projectId === proj.id);
            const linkedDrafts = linkedReqs.filter((r) => r.status === 'draft').length;
            const linkedCalcs = calculations.filter((c) => c.projectId === proj.id).length;
            const isCurrent = activeProjectId === proj.id;

            return (
              <article
                key={proj.id}
                className={`bg-[var(--surface)] border rounded-lg p-4 space-y-3 transition-colors ${
                  isCurrent ? 'border-[var(--accent)]' : 'border-[var(--line)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-2)]">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: proj.color || 'var(--accent)' }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-[var(--accent-text)]">{proj.stage}</span>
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

                {/* Systems */}
                <div className="text-xs text-[var(--text-2)] flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[var(--line)]">
                  <span>
                    Системы:{' '}
                    <strong className="font-medium text-[var(--text)]">
                      {proj.systemsSummary.join(', ')}
                    </strong>
                  </span>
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
                      Расчётов: <strong className="text-[var(--text)]">{linkedCalcs}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProjectRequests(proj.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span>Заявки рядом</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    {canCreate && (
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
