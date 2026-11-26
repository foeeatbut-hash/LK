import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  MessageSquare,
  Plus,
} from 'lucide-react';
import {
  formatCategoryShort,
  selectVezaUnits,
} from '../../utils/hvacCalculations';
import type {
  Accessory,
  EquipmentCategory,
  EquipmentPosition,
  ExecutionType,
  HvacProject,
  RequestEquipmentItem,
  Requirement,
  VerificationPolicy,
  VezaCatalogUnit,
} from '../../types/hvac';
import { sortEngineerReviewQueue } from '../../utils/selectionValidation';
import { EngineerReviewQueue } from './EngineerReviewQueue';
import { SelectionModuleWorkspace } from './SelectionModuleWorkspace';

interface SelectionSectionProps {
  catalog: VezaCatalogUnit[];
  projects: HvacProject[];
  requirements?: Requirement[];
  positions?: EquipmentPosition[];
  verificationPolicy?: VerificationPolicy;
  activeRequirementId?: string | null;
  activeProjectId?: string | null;
  canWrite?: boolean;
  initialCategory?: EquipmentCategory | 'all';
  initialAirflow?: number;
  initialPressure?: number;
  initialTab?: 'modules' | 'catalog' | 'review';
  onSyncQuery?: (airflowM3h?: number, pressurePa?: number, category?: EquipmentCategory | 'all') => void;
  onSelectRequirement?: (requirementId: string) => void;
  onCreateManualRequirement?: (input: {
    projectId: string;
    systemTag: string;
    category: EquipmentCategory;
    airflowM3h: number;
    pressurePa?: number;
    execution?: string;
  }) => Promise<Requirement | null>;
  onAcceptVariant?: (input: {
    requirementId: string;
    unitId: string;
    preferredExecution?: string;
  }) => Promise<EquipmentPosition | null>;
  onReopenStaleRequirement?: (requirementId: string) => Promise<void>;
  onUpdatePositionAccessories?: (positionId: string, accessories: Accessory[]) => Promise<void>;
  onChangeVerificationPolicy?: (policy: VerificationPolicy) => Promise<void>;
  onReviewPosition?: (input: {
    positionId: string;
    decision: 'in_review' | 'verified' | 'corrected' | 'rejected';
    note?: string;
    correctedModel?: string;
    correctedExecution?: string;
    rejectionHint?: string;
  }) => Promise<void>;
  onAddUnitToDraft: (
    item: Omit<RequestEquipmentItem, 'id'>,
    projectId: string,
  ) => void;
  onDiscussUnitInChat: (unit: VezaCatalogUnit, airflowM3h?: number, pressurePa?: number) => void;
  onDiscussPositionInChat?: (pos: EquipmentPosition) => void;
}

const CATEGORIES: Array<{ id: EquipmentCategory | 'all'; label: string }> = [
  { id: 'all', label: 'Все серии' },
  { id: 'ahu', label: 'ВЕРОСА (ЦК)' },
  { id: 'fan', label: 'Вентиляторы' },
  { id: 'valve', label: 'Клапаны' },
  { id: 'heater', label: 'Завесы и АВО' },
];

const EXECUTIONS = [
  'Все',
  'Общепромышленное',
  'Уличное (У1)',
  'Дымоудаление (ДУ)',
  'Медицинское (гигиеническое)',
];

export const SelectionSection: React.FC<SelectionSectionProps> = ({
  catalog,
  projects,
  requirements = [],
  positions = [],
  verificationPolicy = 'full',
  activeRequirementId = null,
  activeProjectId,
  canWrite = true,
  initialCategory = 'all',
  initialAirflow,
  initialPressure,
  initialTab,
  onSyncQuery,
  onSelectRequirement,
  onCreateManualRequirement,
  onAcceptVariant,
  onReopenStaleRequirement,
  onUpdatePositionAccessories,
  onChangeVerificationPolicy,
  onReviewPosition,
  onAddUnitToDraft,
  onDiscussUnitInChat,
  onDiscussPositionInChat,
}) => {
  const [viewMode, setViewMode] = useState<'modules' | 'catalog' | 'review'>(
    initialTab ?? (activeRequirementId || requirements.length > 0 ? 'modules' : 'catalog'),
  );
  const [localSelectedReqId, setLocalSelectedReqId] = useState<string | null>(activeRequirementId);
  const [category, setCategory] = useState<EquipmentCategory | 'all'>(initialCategory);
  const [airflowStr, setAirflowStr] = useState<string>(
    initialAirflow !== undefined ? String(initialAirflow) : '6500',
  );
  const [pressureStr, setPressureStr] = useState<string>(
    initialPressure !== undefined ? String(initialPressure) : '',
  );
  const [executionFilter, setExecutionFilter] = useState<string>('Все');
  const [systemTag, setSystemTag] = useState<string>('П1');
  const [projectId, setProjectId] = useState<string>(
    activeProjectId || projects[0]?.id || '',
  );
  const [addedUnitId, setAddedUnitId] = useState<string | null>(null);

  React.useEffect(() => {
    if (activeRequirementId) {
      setLocalSelectedReqId(activeRequirementId);
      setViewMode('modules');
    }
  }, [activeRequirementId]);

  React.useEffect(() => {
    if (initialTab) setViewMode(initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    if (activeProjectId) setProjectId(activeProjectId);
  }, [activeProjectId]);

  React.useEffect(() => {
    if (initialCategory) setCategory(initialCategory);
  }, [initialCategory]);

  React.useEffect(() => {
    if (typeof initialAirflow === 'number' && initialAirflow > 0) {
      setAirflowStr(String(initialAirflow));
    }
  }, [initialAirflow]);

  React.useEffect(() => {
    if (typeof initialPressure === 'number' && initialPressure > 0) {
      setPressureStr(String(initialPressure));
    }
  }, [initialPressure]);

  const parsedAirflow = airflowStr.trim() ? Number(airflowStr) : undefined;
  const parsedPressure = pressureStr.trim() ? Number(pressureStr) : undefined;
  const isPartialWithoutPressure =
    typeof parsedAirflow === 'number' &&
    parsedAirflow > 0 &&
    !(typeof parsedPressure === 'number' && parsedPressure > 0);

  const handleCategoryChange = (nextCat: EquipmentCategory | 'all') => {
    setCategory(nextCat);
    onSyncQuery?.(parsedAirflow, parsedPressure, nextCat);
  };

  const handleAirflowChange = (val: string) => {
    setAirflowStr(val);
    onSyncQuery?.(val.trim() ? Number(val) : undefined, parsedPressure, category);
  };

  const handlePressureChange = (val: string) => {
    setPressureStr(val);
    onSyncQuery?.(parsedAirflow, val.trim() ? Number(val) : undefined, category);
  };

  const matches = useMemo(
    () =>
      selectVezaUnits(catalog, {
        category,
        airflowM3h: parsedAirflow && parsedAirflow > 0 ? parsedAirflow : undefined,
        pressurePa: parsedPressure && parsedPressure > 0 ? parsedPressure : undefined,
        executionFilter,
      }),
    [catalog, category, parsedAirflow, parsedPressure, executionFilter],
  );

  const handleAddToDraft = (unit: VezaCatalogUnit) => {
    const exec: ExecutionType =
      executionFilter !== 'Все'
        ? (executionFilter as ExecutionType)
        : 'Уточняется';

    onAddUnitToDraft(
      {
        systemTag: systemTag.trim() || (unit.category === 'fan' ? 'В1' : 'П1'),
        category: unit.category,
        modelHint: unit.model,
        airflowM3h: parsedAirflow && parsedAirflow > 0 ? parsedAirflow : unit.minAirflowM3h,
        pressurePa: parsedPressure && parsedPressure > 0 ? parsedPressure : undefined,
        execution: exec,
        heaterType: unit.category === 'ahu' ? 'Уточняется' : undefined,
        quantity: 1,
        notes: isPartialWithoutPressure
          ? `Предварительный подбор ${unit.model} по расходу (напор ΔP не указан, диапазон модели ${unit.minPressurePa}–${unit.maxPressurePa} Па).`
          : `Подобрано в веб-модуле ВЕЗА: ${unit.model}.`,
      },
      projectId,
    );

    setAddedUnitId(unit.id);
    window.setTimeout(() => setAddedUnitId(null), 2200);
  };

  const handleDownloadSpec = (unit: VezaCatalogUnit) => {
    const lines = [
      `ОПРОСНЫЙ ЛИСТ / ПРЕДВАРИТЕЛЬНЫЙ ПОДБОР ВЕЗА`,
      `Модель: ${unit.model} (${unit.series})`,
      `Система: ${systemTag || 'П1'}`,
      `Расход воздуха L: ${parsedAirflow ? `${parsedAirflow} м³/ч` : `${unit.minAirflowM3h}–${unit.maxAirflowM3h} м³/ч`}`,
      `Полный напор ΔP: ${parsedPressure ? `${parsedPressure} Па` : `Не указан (допустимый диапазон модели: ${unit.minPressurePa}–${unit.maxPressurePa} Па)`}`,
      `Габариты (Ш×В×Д): ${unit.dimensionsMm} мм`,
      `Ориентировочная мощность: ${unit.powerKw}`,
      `Акустический уровень: ${unit.noiseDb} дБА`,
      `Доступные BIM-модели: ${unit.bimFormats.join(', ')}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veza-${unit.id}-spec.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentProject = useMemo(
    () => projects.find((p) => p.id === (activeProjectId || projectId)) ?? projects[0] ?? null,
    [projects, activeProjectId, projectId],
  );

  const projectReqCount = useMemo(
    () =>
      currentProject
        ? requirements.filter((r) => r.projectId === currentProject.id).length
        : requirements.length,
    [requirements, currentProject],
  );
  const projectPosCount = useMemo(
    () =>
      currentProject
        ? positions.filter((p) => p.projectId === currentProject.id).length
        : positions.length,
    [positions, currentProject],
  );

  const reviewQueueCount = useMemo(
    () => sortEngineerReviewQueue(positions).length,
    [positions],
  );

  return (
    <div className="space-y-5">
      {/* Top mode switch: Step 1.6 Modules vs Step 1.7 Verification Queue vs Quick Catalog */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Режим подбора оборудования"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--side)] border border-[var(--line)] rounded-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'modules'}
            data-testid="selection-tab-modules"
            onClick={() => setViewMode('modules')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'modules'
                ? 'bg-[var(--surface)] text-[var(--text)] font-semibold shadow-xs'
                : 'text-[var(--text-2)] hover:text-[var(--text)]'
            }`}
          >
            Требования и модули ВЕЗА ({projectReqCount} / {projectPosCount})
          </button>
          {onReviewPosition && onChangeVerificationPolicy && (
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'review'}
              data-testid="selection-tab-review"
              onClick={() => setViewMode('review')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                viewMode === 'review'
                  ? 'bg-[var(--surface)] text-[var(--text)] font-semibold shadow-xs'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              <span>Проверка подборов ВЕЗА</span>
              {reviewQueueCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-[var(--amber-soft)] text-[var(--amber-text)] text-[10px] font-mono-tech font-bold">
                  {reviewQueueCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'catalog'}
            data-testid="selection-tab-catalog"
            onClick={() => setViewMode('catalog')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'catalog'
                ? 'bg-[var(--surface)] text-[var(--text)] font-semibold shadow-xs'
                : 'text-[var(--text-2)] hover:text-[var(--text)]'
            }`}
          >
            Свободный подбор по каталогу
          </button>
        </div>
      </div>

      {viewMode === 'review' && onReviewPosition && onChangeVerificationPolicy ? (
        <EngineerReviewQueue
          positions={positions}
          projects={projects}
          policy={verificationPolicy}
          onChangePolicy={onChangeVerificationPolicy}
          onReviewPosition={onReviewPosition}
        />
      ) : viewMode === 'modules' && onAcceptVariant && onCreateManualRequirement && onReopenStaleRequirement && onUpdatePositionAccessories ? (
        <SelectionModuleWorkspace
          project={currentProject}
          catalog={catalog}
          requirements={requirements}
          positions={positions}
          activeRequirementId={localSelectedReqId}
          canWrite={canWrite}
          onSelectRequirement={(id) => {
            setLocalSelectedReqId(id);
            onSelectRequirement?.(id);
          }}
          onCreateManualRequirement={onCreateManualRequirement}
          onAcceptVariant={onAcceptVariant}
          onReopenStaleRequirement={onReopenStaleRequirement}
          onUpdatePositionAccessories={onUpdatePositionAccessories}
          onAddPositionToDraft={onAddUnitToDraft}
          onDiscussPositionInChat={(pos) => {
            if (onDiscussPositionInChat) {
              onDiscussPositionInChat(pos);
            } else {
              const fallbackUnit = catalog.find((u) => u.model === pos.model) ?? catalog[0];
              if (fallbackUnit) {
                onDiscussUnitInChat(
                  fallbackUnit,
                  pos.operatingPoint?.airflowM3h,
                  pos.operatingPoint?.pressurePa,
                );
              }
            }
          }}
        />
      ) : (
        <>
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--side)] border border-[var(--line)] rounded-lg">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => handleCategoryChange(cat.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              category === cat.id
                ? 'bg-[var(--surface)] text-[var(--text)] font-semibold shadow-xs'
                : 'text-[var(--text-2)] hover:text-[var(--text)]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Partial-data friendly Selection Form */}
      <div className="bg-[var(--side)] border border-[var(--line)] rounded-lg p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 items-end">
          <div>
            <label
              htmlFor="sel-airflow"
              className="block text-xs font-medium text-[var(--text-2)] mb-1 whitespace-nowrap"
            >
              Расход воздуха L, м³/ч
            </label>
            <input
              id="sel-airflow"
              type="number"
              min={0}
              step={200}
              value={airflowStr}
              onChange={(e) => handleAirflowChange(e.target.value)}
              placeholder="Напр. 6500"
              className="w-full h-9 px-3 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="sel-pressure"
              className="block text-xs font-medium text-[var(--text-2)] mb-1 whitespace-nowrap"
            >
              Напор ΔP, Па <span className="text-[var(--text-3)] font-normal">(опц.)</span>
            </label>
            <input
              id="sel-pressure"
              type="number"
              min={0}
              step={20}
              value={pressureStr}
              onChange={(e) => handlePressureChange(e.target.value)}
              placeholder="Уточняется"
              className="w-full h-9 px-3 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="sel-execution"
              className="block text-xs font-medium text-[var(--text-2)] mb-1 whitespace-nowrap"
            >
              Исполнение
            </label>
            <select
              id="sel-execution"
              value={executionFilter}
              onChange={(e) => setExecutionFilter(e.target.value)}
              className="w-full h-9 px-2.5 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
            >
              {EXECUTIONS.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sel-tag"
              className="block text-xs font-medium text-[var(--text-2)] mb-1 whitespace-nowrap"
            >
              Система / Проект
            </label>
            <div className="flex gap-1.5">
              <input
                id="sel-tag"
                type="text"
                value={systemTag}
                onChange={(e) => setSystemTag(e.target.value)}
                aria-label="Обозначение системы для переноса в черновик"
                className="w-16 h-9 px-2 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              />
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                aria-label="Проект для черновика"
                className="flex-1 min-w-0 h-9 px-2 text-xs bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortName || p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Helpful engineering notice when pressure is left blank */}
        {isPartialWithoutPressure && (
          <div className="pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--amber-text)]">
            <span>
              <strong>Режим неполных данных:</strong> напор ΔP не задан. Показаны типоразмеры по
              расходу L = {parsedAirflow?.toLocaleString('ru-RU')} м³/ч с рабочим диапазоном напоров
              — можно добавить в черновик и дополнить позже.
            </span>
          </div>
        )}
      </div>

      {/* Results list */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text)]">
            Подходящие типоразмеры ВЕЗА ({matches.length})
          </h3>
          {pressureStr && (
            <button
              type="button"
              onClick={() => setPressureStr('')}
              className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              Сбросить напор ΔP
            </button>
          )}
        </div>

        {matches.length === 0 ? (
          <div className="p-6 text-center bg-[var(--surface)] border border-[var(--line)] rounded-lg space-y-2">
            <p className="text-sm font-medium text-[var(--text)]">
              По заданным параметрам типовых моделей не найдено
            </p>
            <p className="text-xs text-[var(--text-2)]">
              Попробуйте снять ограничение по напору ΔP или выбрать «Все серии» — инженеры ВЕЗА
              выполнят нестандартный подбор.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory('all');
                setPressureStr('');
                setExecutionFilter('Все');
              }}
              className="mt-2 px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-soft)] rounded-md cursor-pointer"
            >
              Сбросить фильтры
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {matches.map(({ unit, isPartialQuery, loadPercent, pressureNote }) => {
              const isAdded = addedUnitId === unit.id;
              return (
                <article
                  key={unit.id}
                  className="bg-[var(--surface)] border border-[var(--line)] rounded-lg p-4 space-y-3 hover:border-[var(--line-2)] transition-colors"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-[var(--text-2)]">
                        {formatCategoryShort(unit.category)} · {unit.series} · BIM:{' '}
                        {unit.bimFormats.join(', ')}
                      </p>
                      <h4 className="text-[15px] font-semibold text-[var(--text)] mt-0.5">
                        {unit.model}
                      </h4>
                    </div>
                    {loadPercent !== null && (
                      <div className="text-right">
                        <p className="text-xs text-[var(--text-2)]">Загрузка сечения</p>
                        <p className="text-sm font-semibold font-mono-tech text-[var(--accent-text)]">
                          {loadPercent}%
                        </p>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-[var(--text-2)]">{unit.summary}</p>

                  {/* Technical specs grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2.5 border-y border-[var(--line)] text-xs">
                    <div>
                      <span className="text-[var(--text-2)] block">Расход L</span>
                      <span className="font-mono-tech font-medium text-[var(--text)]">
                        {unit.minAirflowM3h.toLocaleString('ru-RU')}–
                        {unit.maxAirflowM3h.toLocaleString('ru-RU')} м³/ч
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-2)] block">Габариты (Ш×В×Д)</span>
                      <span className="font-mono-tech font-medium text-[var(--text)]">
                        {unit.dimensionsMm} мм
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-2)] block">Привод / Мощность</span>
                      <span className="font-mono-tech font-medium text-[var(--text)]">
                        {unit.powerKw}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-2)] block">Шум Lw</span>
                      <span className="font-mono-tech font-medium text-[var(--text)]">
                        {unit.noiseDb} дБА
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p
                      className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                        isPartialQuery ? 'text-[var(--amber-text)]' : 'text-[var(--green-text)]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isPartialQuery ? 'bg-[var(--amber)]' : 'bg-[var(--green)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{pressureNote}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => handleAddToDraft(unit)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-on)]"
                        >
                          {isAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Добавлено в черновик</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {isPartialWithoutPressure
                                  ? 'В черновик (без напора)'
                                  : 'В черновик заявки'}
                              </span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onDiscussUnitInChat(unit, parsedAirflow, parsedPressure)
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Обсудить</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadSpec(unit)}
                        aria-label={`Скачать опросный лист ${unit.model}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Лист (.txt)</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop VEZA software suite reference */}
      <div className="pt-3 border-t border-[var(--line)]">
        <p className="text-xs font-semibold text-[var(--text-2)] mb-2.5">
          Фирменные программы подбора и BIM-модули ВЕЗА
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            {
              name: 'ВЕЗА-Подбор ВЕРОСА',
              desc: 'Аэродинамика, акустика, i-d диаграмма, DWG/Revit',
              action: () => setCategory('ahu'),
            },
            {
              name: 'FanSelect ВРАН / КРОС',
              desc: 'Рабочие точки, подбор двигателей и ПЧ, ДУ 400/600 °C',
              action: () => setCategory('fan'),
            },
            {
              name: 'Клапан-Подбор + BIM',
              desc: 'Живое сечение КПУ/КПД, потери давления, семейства .rfa',
              action: () => setCategory('valve'),
            },
          ].map((tool) => (
            <button
              key={tool.name}
              type="button"
              onClick={tool.action}
              className="p-3 text-left bg-[var(--surface)] hover:bg-[var(--hover)] border border-[var(--line)] rounded-lg transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text)] group-hover:text-[var(--accent-text)]">
                  {tool.name}
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0" aria-hidden="true" />
              </div>
              <p className="text-[11px] text-[var(--text-2)] mt-1 leading-snug">{tool.desc}</p>
            </button>
          ))}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
