import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  FilePenLine,
  MessageSquare,
  Plus,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  evaluateItemCompleteness,
  evaluateRequestCompleteness,
  formatCategoryShort,
} from '../../utils/hvacCalculations';
import type {
  EquipmentCategory,
  ExecutionType,
  HeaterType,
  HvacProject,
  RequestEquipmentItem,
  RequestStatus,
  SelectionRequest,
} from '../../types/hvac';

interface RequestsSectionProps {
  requests: SelectionRequest[];
  projects: HvacProject[];
  activeRequestId: string | null;
  projectFilterId?: string | null;
  compact?: boolean;
  onClearProjectFilter?: () => void;
  onSelectRequest: (id: string | null) => void;
  onCreateDraft: (projectId?: string) => void;
  onUpdateRequest: (updated: SelectionRequest) => void;
  onDeleteRequest: (id: string) => void;
  onDiscussRequestInChat: (req: SelectionRequest) => void;
}

const STATUS_META: Record<
  RequestStatus,
  { label: string; colorClass: string; shortDesc: string }
> = {
  draft: {
    label: 'Черновик',
    colorClass: 'text-amber-700',
    shortDesc: 'Можно дополнять поэтапно',
  },
  preliminary: {
    label: 'Предварительный подбор',
    colorClass: 'text-[#007A3D]',
    shortDesc: 'Отправлено по неполным данным',
  },
  exact_review: {
    label: 'На точном подборе',
    colorClass: 'text-teal-700',
    shortDesc: 'Полные исходные данные переданы в ВЕЗА',
  },
  proposal_ready: {
    label: 'ТКП готово',
    colorClass: 'text-emerald-700',
    shortDesc: 'Листы подбора и коммерческое предложение готовы',
  },
};

const EXECUTIONS: ExecutionType[] = [
  'Уточняется',
  'Общепромышленное',
  'Уличное (У1)',
  'Дымоудаление (ДУ)',
  'Взрывозащищённое (В)',
  'Медицинское (гигиеническое)',
];

const HEATERS: HeaterType[] = [
  'Уточняется',
  'Водяной',
  'Электрический',
  'Без нагрева',
];

function nowFormatted(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const RequestsSection: React.FC<RequestsSectionProps> = ({
  requests,
  projects,
  activeRequestId,
  projectFilterId,
  compact = false,
  onClearProjectFilter,
  onSelectRequest,
  onCreateDraft,
  onUpdateRequest,
  onDeleteRequest,
  onDiscussRequestInChat,
}) => {
  const [statusFilter, setStatusFilter] = useState<RequestStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const activeRequest = useMemo(
    () => requests.find((r) => r.id === activeRequestId) ?? null,
    [requests, activeRequestId],
  );

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (projectFilterId && req.projectId !== projectFilterId) return false;
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = req.title.toLowerCase().includes(q);
        const matchCode = req.code.toLowerCase().includes(q);
        const matchItem = req.items.some(
          (i) =>
            i.systemTag.toLowerCase().includes(q) ||
            (i.modelHint ?? '').toLowerCase().includes(q),
        );
        if (!matchTitle && !matchCode && !matchItem) return false;
      }
      return true;
    });
  }, [requests, projectFilterId, statusFilter, searchQuery]);

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    setValidationError(null);
    window.setTimeout(() => setActionNotice(null), 3500);
  };

  // Detail / Editor view for active request or draft
  if (activeRequest) {
    const completeness = evaluateRequestCompleteness(
      activeRequest.title,
      activeRequest.items,
    );
    const statusInfo = STATUS_META[activeRequest.status];

    const updateField = <K extends keyof SelectionRequest>(
      key: K,
      value: SelectionRequest[K],
    ) => {
      setValidationError(null);
      onUpdateRequest({
        ...activeRequest,
        [key]: value,
        updatedAt: nowFormatted(),
      });
    };

    const updateItem = (
      itemId: string,
      patch: Partial<RequestEquipmentItem>,
    ) => {
      setValidationError(null);
      const nextItems = activeRequest.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      );
      onUpdateRequest({
        ...activeRequest,
        items: nextItems,
        updatedAt: nowFormatted(),
      });
    };

    const addEmptyItem = () => {
      const nextNum = activeRequest.items.length + 1;
      const newItem: RequestEquipmentItem = {
        id: `item-${Date.now()}`,
        systemTag: `П${nextNum}`,
        category: 'ahu',
        airflowM3h: undefined,
        pressurePa: undefined,
        execution: 'Уточняется',
        heaterType: 'Уточняется',
        quantity: 1,
      };
      onUpdateRequest({
        ...activeRequest,
        items: [...activeRequest.items, newItem],
        updatedAt: nowFormatted(),
      });
    };

    const removeItem = (itemId: string) => {
      const nextItems = activeRequest.items.filter((i) => i.id !== itemId);
      onUpdateRequest({
        ...activeRequest,
        items: nextItems,
        updatedAt: nowFormatted(),
      });
    };

    const handleSaveAsDraft = () => {
      if (!completeness.canSaveDraft) {
        setValidationError(
          'Укажите название заявки (минимум 3 символа) и добавьте хотя бы одну позицию.',
        );
        return;
      }
      onUpdateRequest({
        ...activeRequest,
        status: 'draft',
        allowPartialData: true,
        updatedAt: nowFormatted(),
      });
      showNotice('Черновик сохранён. Вы можете вернуться и дополнить напор ΔP позже.');
    };

    const handleSubmitPreliminary = () => {
      if (!completeness.canSubmitPreliminary) {
        setValidationError(
          'Для предварительного подбора укажите название заявки и расход воздуха L (м³/ч) для каждой позиции.',
        );
        return;
      }
      onUpdateRequest({
        ...activeRequest,
        status: 'preliminary',
        allowPartialData: true,
        updatedAt: nowFormatted(),
        vezaEngineerComment:
          activeRequest.vezaEngineerComment ??
          'Заявка принята в предварительный подбор по расходу воздуха. Габаритная схема и ориентировочная мощность будут готовы в течение 15–30 минут. Дополните напор ΔP в любое время.',
      });
      showNotice(
        'Отправлено в ВЕЗА на предварительный подбор по неполным данным (без напора).',
      );
    };

    const handleSubmitExact = () => {
      if (!completeness.canSubmitExact) {
        setValidationError(
          `Для точного подбора не хватает параметров: ${completeness.missingSummary.join(', ')}. Заполните их или отправьте заявку на предварительный подбор.`,
        );
        return;
      }
      onUpdateRequest({
        ...activeRequest,
        status: 'exact_review',
        allowPartialData: false,
        updatedAt: nowFormatted(),
        vezaEngineerComment:
          'Полный комплект исходных данных (включая напор ΔP и теплотехнические параметры) передан инженеру подбора для выпуска ТКП и BIM-моделей.',
      });
      showNotice('Заявка с полными данными отправлена на точный подбор и выпуск ТКП.');
    };

    return (
      <div className="space-y-5">
        {/* Back + Request Code Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <button
            type="button"
            onClick={() => {
              setValidationError(null);
              onSelectRequest(null);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#0C2419] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>К списку заявок ({requests.length})</span>
          </button>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono-tech text-slate-500">{activeRequest.code}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className={`font-semibold ${statusInfo.colorClass}`}>
              {statusInfo.label}
            </span>
          </div>
        </div>

        {/* Completeness progress bar & open parameters summary */}
        <div className="bg-[#F7FAF8] border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0C2419]">
              Полнота исходных данных: {completeness.percent}% ({completeness.filledFields} из{' '}
              {completeness.totalFields})
            </span>
            <span className="text-slate-500">Обновлено {activeRequest.updatedAt}</span>
          </div>

          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                completeness.percent === 100
                  ? 'bg-emerald-600'
                  : completeness.canSubmitPreliminary
                    ? 'bg-[#007A3D]'
                    : 'bg-amber-500'
              }`}
              style={{ width: `${completeness.percent}%` }}
            />
          </div>

          {completeness.missingSummary.length > 0 ? (
            <p className="text-xs text-slate-600">
              Не заполнены:{' '}
              <strong className="font-semibold text-amber-800">
                {completeness.missingSummary.join(', ')}
              </strong>
              .{' '}
              {completeness.canSubmitPreliminary
                ? 'Расход воздуха задан — заявку уже можно отправить на предварительный подбор и дополнить позже.'
                : 'Задайте хотя бы расход воздуха L (м³/ч) для предварительной оценки.'}
            </p>
          ) : (
            <p className="text-xs text-emerald-700 font-medium">
              Все параметры заполнены — заявка готова для точного подбора и выпуска ТКП.
            </p>
          )}
        </div>

        {/* VEZA engineer response note if present */}
        {activeRequest.vezaEngineerComment && (
          <div className="p-3.5 bg-[#007A3D]/6 border border-[#007A3D]/20 rounded-xl text-xs text-[#0C2419] space-y-1">
            <p className="font-semibold text-[#007A3D]">Комментарий инженера ВЕЗА</p>
            <p className="leading-relaxed">{activeRequest.vezaEngineerComment}</p>
          </div>
        )}

        {/* Validation Error or Action Notice */}
        {validationError && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-800"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
            <span>{actionNotice}</span>
          </div>
        )}

        {/* Core request metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
            <label
              htmlFor="req-title"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Название заявки / черновика
            </label>
            <input
              id="req-title"
              type="text"
              value={activeRequest.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Напр. Приток П1 и вытяжка В1 — стадия П"
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
            />
          </div>
          <div className="sm:col-span-5">
            <label
              htmlFor="req-project"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Привязка к проекту
            </label>
            <select
              id="req-project"
              value={activeRequest.projectId}
              onChange={(e) => updateField('projectId', e.target.value)}
              className="w-full h-9 px-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Equipment Positions List */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0C2419]">
              Позиции оборудования ({activeRequest.items.length})
            </h3>
            <button
              type="button"
              onClick={addEmptyItem}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Добавить систему</span>
            </button>
          </div>

          {activeRequest.items.length === 0 ? (
            <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
              В заявке нет позиций. Добавьте систему вручную или перенесите из «Расчётов ОВиК» /
              «Программ подбора».
            </div>
          ) : (
            <div className="space-y-3">
              {activeRequest.items.map((item) => {
                const report = evaluateItemCompleteness(item);
                const needsThermal = item.category === 'ahu' || item.category === 'heater';
                const missingPressure = !(
                  typeof item.pressurePa === 'number' && item.pressurePa > 0
                );

                return (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-[#0C2419] text-sm">
                          Система {item.systemTag || '—'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-600">
                          {formatCategoryShort(item.category)}
                          {item.modelHint ? ` (${item.modelHint})` : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`text-xs font-medium ${
                            report.isCompleteForExact
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {report.isCompleteForExact
                            ? 'Данные полные'
                            : `Уточняется: ${report.missingLabels.join(', ')}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Удалить позицию ${item.systemTag}`}
                          className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Row 1: Core minimum fields (System, Category, Airflow L, Pressure ΔP) */}
                    <div
                      className={`grid grid-cols-2 ${
                        compact ? '' : 'sm:grid-cols-4'
                      } gap-2.5 items-end`}
                    >
                      <div>
                        <label
                          htmlFor={`tag-${item.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1 whitespace-nowrap"
                        >
                          Марка системы
                        </label>
                        <input
                          id={`tag-${item.id}`}
                          type="text"
                          value={item.systemTag}
                          onChange={(e) =>
                            updateItem(item.id, { systemTag: e.target.value })
                          }
                          className="w-full h-8 px-2.5 text-xs font-mono-tech bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#007A3D]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`cat-${item.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1 whitespace-nowrap"
                        >
                          Оборудование
                        </label>
                        <select
                          id={`cat-${item.id}`}
                          value={item.category}
                          onChange={(e) =>
                            updateItem(item.id, {
                              category: e.target.value as EquipmentCategory,
                            })
                          }
                          className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#007A3D]"
                        >
                          <option value="ahu">ЦК ВЕРОСА</option>
                          <option value="fan">Вентилятор</option>
                          <option value="valve">Клапан</option>
                          <option value="heater">Завеса / АВО</option>
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`airflow-${item.id}`}
                          className="block text-[11px] font-medium text-slate-700 mb-1 whitespace-nowrap"
                        >
                          Расход L, м³/ч *
                        </label>
                        <input
                          id={`airflow-${item.id}`}
                          type="number"
                          min={0}
                          step={100}
                          value={item.airflowM3h ?? ''}
                          onChange={(e) =>
                            updateItem(item.id, {
                              airflowM3h: e.target.value
                                ? Number(e.target.value)
                                : undefined,
                            })
                          }
                          placeholder="Напр. 6500"
                          className="w-full h-8 px-2.5 text-xs font-mono-tech bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#007A3D]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`pressure-${item.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1 whitespace-nowrap"
                        >
                          Напор ΔP, Па{' '}
                          {missingPressure && (
                            <span className="text-amber-700">(опц.)</span>
                          )}
                        </label>
                        <input
                          id={`pressure-${item.id}`}
                          type="number"
                          min={0}
                          step={20}
                          value={item.pressurePa ?? ''}
                          onChange={(e) =>
                            updateItem(item.id, {
                              pressurePa: e.target.value
                                ? Number(e.target.value)
                                : undefined,
                            })
                          }
                          placeholder="Уточняется"
                          className={`w-full h-8 px-2.5 text-xs font-mono-tech rounded-md focus:outline-none focus:border-[#007A3D] ${
                            missingPressure
                              ? 'bg-amber-50/50 border border-amber-300'
                              : 'bg-white border border-slate-300'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Row 2: Progressive enrichment fields */}
                    <div
                      className={`grid grid-cols-2 ${
                        compact ? '' : 'sm:grid-cols-4'
                      } gap-2.5 items-end`}
                    >
                      <div>
                        <label
                          htmlFor={`exec-${item.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Исполнение
                        </label>
                        <select
                          id={`exec-${item.id}`}
                          value={item.execution ?? 'Уточняется'}
                          onChange={(e) =>
                            updateItem(item.id, {
                              execution: e.target.value as ExecutionType,
                            })
                          }
                          className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#007A3D]"
                        >
                          {EXECUTIONS.map((ex) => (
                            <option key={ex} value={ex}>
                              {ex}
                            </option>
                          ))}
                        </select>
                      </div>

                      {needsThermal ? (
                        <>
                          <div>
                            <label
                              htmlFor={`heater-${item.id}`}
                              className="block text-[11px] font-medium text-slate-500 mb-1"
                            >
                              Нагреватель
                            </label>
                            <select
                              id={`heater-${item.id}`}
                              value={item.heaterType ?? 'Уточняется'}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  heaterType: e.target.value as HeaterType,
                                })
                              }
                              className="w-full h-8 px-2 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#007A3D]"
                            >
                              {HEATERS.map((h) => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor={`twinter-${item.id}`}
                              className="block text-[11px] font-medium text-slate-500 mb-1"
                            >
                              t° нар / прит, °C
                            </label>
                            <div className="flex items-center gap-1">
                              <input
                                id={`twinter-${item.id}`}
                                type="number"
                                aria-label={`Наружная температура для ${item.systemTag}`}
                                value={item.winterTempC ?? ''}
                                onChange={(e) =>
                                  updateItem(item.id, {
                                    winterTempC: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                                placeholder="-26"
                                className="w-1/2 h-8 px-2 text-xs font-mono-tech bg-white border border-slate-300 rounded-md"
                              />
                              <input
                                type="number"
                                aria-label={`Приточная температура для ${item.systemTag}`}
                                value={item.supplyTempC ?? ''}
                                onChange={(e) =>
                                  updateItem(item.id, {
                                    supplyTempC: e.target.value
                                      ? Number(e.target.value)
                                      : undefined,
                                  })
                                }
                                placeholder="+20"
                                className="w-1/2 h-8 px-2 text-xs font-mono-tech bg-white border border-slate-300 rounded-md"
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="col-span-2">
                          <label
                            htmlFor={`model-${item.id}`}
                            className="block text-[11px] font-medium text-slate-500 mb-1"
                          >
                            Ориентир по модели ВЕЗА
                          </label>
                          <input
                            id={`model-${item.id}`}
                            type="text"
                            value={item.modelHint ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, { modelHint: e.target.value })
                            }
                            placeholder="Напр. КРОС-5,6 или ВРАН-6,3"
                            className="w-full h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor={`qty-${item.id}`}
                          className="block text-[11px] font-medium text-slate-500 mb-1"
                        >
                          Кол-во, шт.
                        </label>
                        <input
                          id={`qty-${item.id}`}
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) =>
                            updateItem(item.id, {
                              quantity: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full h-8 px-2.5 text-xs font-mono-tech bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Engineer Note */}
        <div>
          <label
            htmlFor="req-note"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Комментарий для инженера ВЕЗА (условия монтажа, ограничения венткамеры, что уточняется)
          </label>
          <textarea
            id="req-note"
            rows={2}
            value={activeRequest.engineerNote}
            onChange={(e) => updateField('engineerNote', e.target.value)}
            placeholder="Например: пока известен только расход, напор пришлю после увязки сети..."
            className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
          />
        </div>

        {/* Submission Action Bar: Draft / Preliminary (partial data) / Exact */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSubmitPreliminary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#007A3D] hover:bg-[#006331] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Отправить на предварительный подбор (неполные данные)</span>
            </button>

            <button
              type="button"
              onClick={handleSubmitExact}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                completeness.canSubmitExact
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
              }`}
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Отправить на точный подбор</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAsDraft}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0C2419] bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FilePenLine className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Сохранить черновик</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDiscussRequestInChat(activeRequest)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#007A3D] hover:bg-[#007A3D]/10 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Обсудить с ВЕЗА</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onDeleteRequest(activeRequest.id);
                onSelectRequest(null);
              }}
              aria-label={`Удалить заявку ${activeRequest.code}`}
              className="p-2 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // List View of Requests & Drafts
  const draftCount = requests.filter((r) => r.status === 'draft').length;
  const prelimCount = requests.filter((r) => r.status === 'preliminary').length;

  return (
    <div className="space-y-4">
      {/* Top toolbar: New Draft CTA + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по номеру, проекту, системе..."
            aria-label="Поиск заявок и черновиков"
            className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#007A3D]"
          />
        </div>

        <button
          type="button"
          onClick={() => onCreateDraft(projectFilterId ?? undefined)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#007A3D] hover:bg-[#006331] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Новый черновик</span>
        </button>
      </div>

      {/* Active project filter indicator */}
      {projectFilterId && (
        <div className="flex items-center justify-between px-3 py-2 bg-[#007A3D]/8 rounded-lg text-xs text-[#0C2419]">
          <span>
            Фильтр по проекту:{' '}
            <strong>
              {projects.find((p) => p.id === projectFilterId)?.name ?? projectFilterId}
            </strong>
          </span>
          {onClearProjectFilter && (
            <button
              type="button"
              onClick={onClearProjectFilter}
              className="font-semibold text-[#007A3D] hover:underline cursor-pointer"
            >
              Показать все
            </button>
          )}
        </div>
      )}

      {/* Status Filter Segmented Controls */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
        {(
          [
            { id: 'all', label: `Все (${requests.length})` },
            { id: 'draft', label: `Черновики (${draftCount})` },
            { id: 'preliminary', label: `Предварительные (${prelimCount})` },
            { id: 'exact_review', label: 'Точный подбор' },
            { id: 'proposal_ready', label: 'ТКП готово' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              statusFilter === tab.id
                ? 'bg-white text-[#0C2419] shadow-xs'
                : 'text-slate-600 hover:text-[#0C2419]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="p-8 text-center bg-white border border-slate-200 rounded-xl space-y-2">
          <p className="text-sm font-semibold text-slate-700">Заявок по выбранному фильтру нет</p>
          <p className="text-xs text-slate-500">
            Создайте черновик заявки — достаточно указать только расход воздуха без напора.
          </p>
          <button
            type="button"
            onClick={() => onCreateDraft(projectFilterId ?? undefined)}
            className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#007A3D] rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Создать черновик</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRequests.map((req) => {
            const comp = evaluateRequestCompleteness(req.title, req.items);
            const meta = STATUS_META[req.status];
            const project = projects.find((p) => p.id === req.projectId);

            return (
              <article
                key={req.id}
                className="bg-white border border-slate-200 hover:border-[#007A3D]/50 rounded-xl p-4 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono-tech font-semibold text-slate-700">
                        {req.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${meta.colorClass}`}>{meta.label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{project?.name ?? 'Без проекта'}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectRequest(req.id)}
                      className="text-left text-sm font-bold text-[#0C2419] hover:text-[#007A3D] mt-1 block cursor-pointer"
                    >
                      {req.title}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectRequest(req.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {req.status === 'draft' || req.status === 'preliminary'
                      ? 'Дополнить'
                      : 'Открыть'}
                  </button>
                </div>

                {/* Positions summary */}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tech text-slate-700">
                  {req.items.map((it) => (
                    <span key={it.id}>
                      {it.systemTag}:{' '}
                      {it.airflowM3h ? `${it.airflowM3h.toLocaleString('ru-RU')} м³/ч` : 'L?'}
                      {it.pressurePa ? ` / ${it.pressurePa} Па` : ' / без ΔP'}
                    </span>
                  ))}
                </div>

                {/* Completeness footer */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-20 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
                      <div
                        className={`h-full rounded-full ${
                          comp.percent === 100
                            ? 'bg-emerald-600'
                            : comp.canSubmitPreliminary
                              ? 'bg-[#007A3D]'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${comp.percent}%` }}
                      />
                    </div>
                    <span className="text-slate-600 truncate">
                      {comp.percent}%
                      {comp.missingSummary.length > 0
                        ? ` · Не хватает: ${comp.missingSummary.slice(0, 2).join(', ')}`
                        : ' · Полные данные'}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    {req.updatedAt}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
