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

interface ProjectsSectionProps {
  projects: HvacProject[];
  requests: SelectionRequest[];
  calculations: SavedCalculation[];
  onCreateProject: (project: Omit<HvacProject, 'id'>) => void;
  onOpenProjectRequests: (projectId: string) => void;
  onCreateDraftForProject: (projectId: string) => void;
}

export const ProjectsSection: React.FC<ProjectsSectionProps> = ({
  projects,
  requests,
  calculations,
  onCreateProject,
  onOpenProjectRequests,
  onCreateDraftForProject,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [city, setCity] = useState('Москва');
  const [stage, setStage] = useState<HvacProject['stage']>('Стадия П');
  const [winterTemp, setWinterTemp] = useState('-26');
  const [deadline, setDeadline] = useState('28.12.2026');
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
      deadline: deadline.trim() || 'Уточняется',
      curatorName: 'Алексей Соколов (ВЕЗА)',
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
          <h3 className="text-sm font-bold text-[#0C2419]">
            Объекты и проекты ОВиК ({projects.length})
          </h3>
          <p className="text-xs text-slate-500">
            Климатология, системы вентиляции и привязанные заявки ВЕЗА
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#007A3D] hover:bg-[#006331] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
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
      </div>

      {/* Inline New Project Form */}
      {isCreating && (
        <form
          onSubmit={handleCreate}
          className="bg-[#F7FAF8] border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <p className="text-xs font-bold text-[#0C2419]">Создание карточки объекта</p>

          {formError && (
            <p role="alert" className="text-xs text-red-700 font-medium">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="proj-name"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Название объекта
              </label>
              <input
                id="proj-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Напр. ЖК «Речной Парк», корпус 3"
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
              />
            </div>

            <div>
              <label
                htmlFor="proj-city"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Город / регион
              </label>
              <input
                id="proj-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
              />
            </div>

            <div>
              <label
                htmlFor="proj-stage"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Стадия проектирования
              </label>
              <select
                id="proj-stage"
                value={stage}
                onChange={(e) => setStage(e.target.value as HvacProject['stage'])}
                className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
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
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Расчётная t° зимы, °C
              </label>
              <input
                id="proj-temp"
                type="number"
                value={winterTemp}
                onChange={(e) => setWinterTemp(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
              />
            </div>

            <div>
              <label
                htmlFor="proj-deadline"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Срок выдачи раздела ОВиК
              </label>
              <input
                id="proj-deadline"
                type="text"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="proj-desc"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Примечания по объекту
              </label>
              <input
                id="proj-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ограничения венткамеры, требования к исполнению..."
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#007A3D] hover:bg-[#006331] rounded-lg cursor-pointer"
            >
              Создать проект
            </button>
          </div>
        </form>
      )}

      {/* Projects list */}
      <div className="space-y-3">
        {projects.map((proj) => {
          const linkedReqs = requests.filter((r) => r.projectId === proj.id);
          const linkedDrafts = linkedReqs.filter((r) => r.status === 'draft').length;
          const linkedCalcs = calculations.filter((c) => c.projectId === proj.id).length;

          return (
            <article
              key={proj.id}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-[#007A3D]">{proj.stage}</span>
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
                      до {proj.deadline}
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-[#0C2419] mt-1">{proj.name}</h4>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{proj.description}</p>

              {/* Systems & counts */}
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-slate-100">
                <span>
                  Системы:{' '}
                  <strong className="font-medium text-slate-700">
                    {proj.systemsSummary.join(', ')}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span>
                    Заявок: <strong className="text-[#0C2419]">{linkedReqs.length}</strong>
                  </span>
                  {linkedDrafts > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        Черновиков: {linkedDrafts}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>
                    Расчётов: <strong className="text-[#0C2419]">{linkedCalcs}</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProjectRequests(proj.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Заявки проекта во 2-м окне</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateDraftForProject(proj.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0C2419] bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Черновик</span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
