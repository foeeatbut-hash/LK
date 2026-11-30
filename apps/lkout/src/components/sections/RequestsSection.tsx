import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  FilePenLine,
  Lock,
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
import { formatDateTimeRu, formatRelativeTimeRu } from '../../utils/timeFormat';
import { scopeRequestsByProject } from '../../utils/requestScope';
import {
  REQUEST_FIELD_STATE_META,
  computeRequestRevisionDiff,
} from '../../utils/equipmentDocuments';
import {
  CORE_STATUS_META,
  DesignerRequestFlow,
  formatDeadlineInZone,
  isDesignerTurn,
  resolveCoreStatus,
  type ExtendedSelectionRequest,
} from './DesignerRequestFlow';
import { REQUEST_EXTERNAL_LABELS, type RequestStatus as CoreRequestStatus } from '@veza/core';
import type {
  EquipmentCategory,
  ExecutionType,
  HeaterType,
  HvacProject,
  RequestEquipmentItem,
  RequestFieldState,
  SelectionRequest,
} from '../../types/hvac';

interface RequestsSectionProps {
  requests: SelectionRequest[];
  projects: HvacProject[];
  activeRequestId: string | null;
  projectFilterId?: string | null;
  canWrite?: boolean;
  compact?: boolean;
  onClearProjectFilter?: () => void;
  onSelectRequest: (id: string | null) => void;
  onCreateDraft: (projectId?: string) => void;
  onUpdateRequest: (updated: SelectionRequest) => void;
  onSplitPartialRequest?: (params: {
    sourceRequestId: string;
    selectedItemIds: string[];
    targetStatus: 'preliminary' | 'exact_review';
  }) => Promise<void>;
  onDeleteRequest: (id: string) => void;
  onDiscussRequestInChat: (req: SelectionRequest) => void;
}

// Группы фильтра списка: проектировщик думает не статусами ядра, а «что с ним делать».
type StatusGroup = 'all' | 'draft' | 'work' | 'answer' | 'result' | 'done';

const GROUPS: Array<{ id: StatusGroup; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'draft', label: 'Черновики' },
  { id: 'work', label: 'В работе у ВЕЗА' },
  { id: 'answer', label: 'Нужен ваш ответ' },
  { id: 'result', label: 'Результат готов' },
  { id: 'done', label: 'Завершённые' },
];

function groupOf(status: CoreRequestStatus): Exclude<StatusGroup, 'all'> {
  switch (status) {
    case 'draft':
      return 'draft';
    case 'waiting_designer':
      return 'answer';
    case 'published':
      return 'result';
    case 'approved':
    case 'closed':
      return 'done';
    default:
      return 'work';
  }
}

// Правка данных заявки открыта, пока ход не закончен: после приёмки и закрытия — только чтение.
const EDITABLE: ReadonlySet<CoreRequestStatus> = new Set([
  'draft',
  'pending_confirmation',
  'submitted',
  'accepted',
  'waiting_designer',
  'returned',
]);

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

const FIELD_SM =
  'w-full h-8 px-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-65 disabled:cursor-not-allowed';

const FIELD_MD =
  'w-full h-9 px-3 text-sm bg-[var(--surface)] border border-[var(--line-2)] rounded-lg text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-65 disabled:cursor-not-allowed';

export const RequestsSection: React.FC<RequestsSectionProps> = ({
  requests,
  projects,
  activeRequestId,
  projectFilterId,
  canWrite: canWriteBase = true,
  compact = false,
  onClearProjectFilter,
  onSelectRequest,
  onCreateDraft,
  onUpdateRequest,
  onSplitPartialRequest,
  onDeleteRequest,
  onDiscussRequestInChat,
}) => {
  const canWrite = canWriteBase;
  const [statusFilter, setStatusFilter] = useState<StatusGroup>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [baselineItemsByReq, setBaselineItemsByReq] = useState<Record<string, RequestEquipmentItem[]>>({});

  const activeRequest = useMemo(
    () => requests.find((r) => r.id === activeRequestId) ?? null,
    [requests, activeRequestId],
  );

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (projectFilterId && req.projectId !== projectFilterId) return false;
      if (statusFilter !== 'all' && groupOf(resolveCoreStatus(req as ExtendedSelectionRequest)) !== statusFilter) return false;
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
    const coreStatus = resolveCoreStatus(activeRequest as ExtendedSelectionRequest);
    const statusInfo = CORE_STATUS_META[coreStatus];
    const isDraft = coreStatus === 'draft';
    // Внутри карточки правка закрывается, когда заявка завершена; дальше `canWrite` — «можно ли править».
    const canWrite = canWriteBase && EDITABLE.has(coreStatus);

    const updateField = <K extends keyof SelectionRequest>(
      key: K,
      value: SelectionRequest[K],
    ) => {
      if (!canWrite) return;
      setValidationError(null);
      onUpdateRequest({
        ...activeRequest,
        [key]: value,
        updatedAt: new Date().toISOString(),
      });
    };

    const updateItem = (
      itemId: string,
      patch: Partial<RequestEquipmentItem>,
    ) => {
      if (!canWrite) return;
      setValidationError(null);
      const nextItems = activeRequest.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      );
      onUpdateRequest({
        ...activeRequest,
        items: nextItems,
        updatedAt: new Date().toISOString(),
      });
    };

    const addEmptyItem = () => {
      if (!canWrite) return;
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
        updatedAt: new Date().toISOString(),
      });
    };

    const removeItem = (itemId: string) => {
      if (!canWrite) return;
      const nextItems = activeRequest.items.filter((i) => i.id !== itemId);
      onUpdateRequest({
        ...activeRequest,
        items: nextItems,
        updatedAt: new Date().toISOString(),
      });
    };

    const handleSaveAsDraft = () => {
      if (!canWrite) return;
      if (!completeness.canSaveDraft) {
        setValidationError(
          'Укажите название заявки (минимум 3 символа) и добавьте хотя бы одну позицию.',
        );
        return;
      }
      onUpdateRequest({
        ...activeRequest,
        allowPartialData: true,
        updatedAt: new Date().toISOString(),
      });
      showNotice('Черновик сохранён. Вы можете вернуться и дополнить напор ΔP позже.');
    };

    const handleSubmitPreliminary = () => {
      if (!canWrite) return;
      if (!completeness.canSaveDraft) {
        setValidationError(
          'Укажите название заявки (минимум 3 символа) и добавьте хотя бы одну позицию.',
        );
        return;
      }
      const nowIso = new Date().toISOString();
      setBaselineItemsByReq((prev) => ({ ...prev, [activeRequest.id]: activeRequest.items }));
      // Срок «ответим до» считает сервер по рабочему календарю; браузер его не задаёт.
      onUpdateRequest({
        ...activeRequest,
        status: 'preliminary',
        completenessLevel: 'preliminary',
        allowPartialData: true,
        turn: 'veza',
        updatedAt: nowIso,
        vezaEngineerComment:
          activeRequest.vezaEngineerComment ??
          'Заявка принята с неполными данными. Поля со статусами «Определит инженер» и «Будет позже» взяты в проработку ВЕЗА.',
      });
      showNotice(
        'Отправлено в ВЕЗА с текущими данными (предварительный уровень). Ход передан инженеру ВЕЗА.',
      );
    };

    const handleSubmitExact = () => {
      if (!canWrite) return;
      if (!completeness.canSubmitExact) {
        setValidationError(
          `Для окончательного подбора не хватает параметров: ${completeness.missingSummary.join(', ')}. Заполните их или отправьте заявку на предварительный подбор с любыми данными.`,
        );
        return;
      }
      const nowIso = new Date().toISOString();
      setBaselineItemsByReq((prev) => ({ ...prev, [activeRequest.id]: activeRequest.items }));
      onUpdateRequest({
        ...activeRequest,
        status: 'exact_review',
        completenessLevel: 'final',
        allowPartialData: false,
        turn: 'veza',
        updatedAt: nowIso,
        vezaEngineerComment:
          'Полный комплект исходных данных передан инженеру подбора для окончательного подбора, выпуска ТКП и BIM-моделей.',
      });
      showNotice('Заявка с полными данными отправлена на окончательный подбор и выпуск ТКП.');
    };

    const handleSubmitSupplementRevision = () => {
      if (!canWrite) return;
      const prevItems = baselineItemsByReq[activeRequest.id] ?? [];
      const diff =
        prevItems.length > 0
          ? computeRequestRevisionDiff(prevItems, activeRequest.items)
          : ['Уточнены исходные данные по позициям заявки'];
      const nextRev = (activeRequest.revision ?? 1) + 1;
      const nowIso = new Date().toISOString();
      const snapshot = {
        revision: nextRev,
        savedAt: nowIso,
        savedBy: 'Проектировщик',
        summary: `Дополнение ред. ${nextRev} (${diff.length} изм.)`,
        changes: diff.length > 0 ? diff : ['Обновлены примечания к заявке'],
      };
      setBaselineItemsByReq((prev) => ({ ...prev, [activeRequest.id]: activeRequest.items }));
      onUpdateRequest({
        ...activeRequest,
        revision: nextRev,
        revisions: [snapshot, ...(activeRequest.revisions ?? [])],
        turn: 'veza',
        updatedAt: nowIso,
      });
      showNotice(`Отправлена редакция ${nextRev} с разницей изменений (${snapshot.changes.length}).`);
    };

    const handlePartialSubmit = async () => {
      if (!canWrite || !onSplitPartialRequest) return;
      const validIds = selectedItemIds.filter((id) => activeRequest.items.some((i) => i.id === id));
      if (validIds.length === 0) {
        setValidationError('Отметьте галочками позиции, которые нужно отправить сейчас.');
        return;
      }
      await onSplitPartialRequest({
        sourceRequestId: activeRequest.id,
        selectedItemIds: validIds,
        targetStatus: 'preliminary',
      });
      setSelectedItemIds([]);
      showNotice(`Отправлено позиций: ${validIds.length}. Остальные остались в черновике.`);
    };

    const toggleItemSelect = (id: string) => {
      setSelectedItemIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      );
    };

    const updateItemFieldState = (
      itemId: string,
      field: 'airflowM3h' | 'pressurePa' | 'temps' | 'heaterType' | 'execution',
      nextState: RequestFieldState,
    ) => {
      const target = activeRequest.items.find((i) => i.id === itemId);
      if (!target) return;
      updateItem(itemId, {
        fieldStates: { ...(target.fieldStates ?? {}), [field]: nextState },
      });
    };

    return (
      <div className="space-y-5">
        {/* Back + Request Code Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
          <button
            type="button"
            onClick={() => {
              setValidationError(null);
              onSelectRequest(null);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>К списку заявок ({requests.length})</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono-tech text-[var(--text-3)]">
              {activeRequest.code} · ред. {activeRequest.revision ?? 1}
            </span>
            <span aria-hidden="true" className="text-[var(--line-2)]">
              ·
            </span>
            <span className={`inline-flex items-center gap-1.5 font-semibold ${statusInfo.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} aria-hidden="true" />
              {REQUEST_EXTERNAL_LABELS[coreStatus]}
            </span>
            <span
              data-testid="request-turn-badge"
              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                isDesignerTurn(coreStatus) ? 'bg-[var(--amber-soft)] text-[var(--amber-text)]' : 'bg-[var(--sky-soft)] text-[var(--sky-text)]'
              }`}
            >
              {isDesignerTurn(coreStatus) ? 'Ход проектировщика' : 'Ход ВЕЗА'}
            </span>
            {!canWrite && (
              <span className="inline-flex items-center gap-1 text-[var(--text-3)] ml-1">
                <Lock className="w-3 h-3" aria-hidden="true" />
                {canWriteBase ? 'Заявка завершена: только чтение' : 'Только чтение'}
              </span>
            )}
          </div>
        </div>

        {!isDraft && (
          <DesignerRequestFlow
            request={activeRequest as ExtendedSelectionRequest}
            canWrite={canWriteBase}
            onDiscuss={() => onDiscussRequestInChat(activeRequest)}
            onStatusChanged={() => onUpdateRequest(activeRequest)}
          />
        )}

        {/* Completeness progress bar & open parameters summary */}
        <div className="bg-[var(--side)] border border-[var(--line)] rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--text)] font-mono-tech">
              Полнота исходных данных: {completeness.percent}% ({completeness.filledFields} из{' '}
              {completeness.totalFields})
            </span>
            <span className="text-[var(--text-3)] font-mono-tech">
              Обновлено {formatDateTimeRu(activeRequest.updatedAt)}
            </span>
          </div>

          <div className="w-full h-1.5 bg-[var(--line)] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                completeness.percent === 100
                  ? 'bg-[var(--green)]'
                  : completeness.canSubmitPreliminary
                    ? 'bg-[var(--accent)]'
                    : 'bg-[var(--amber)]'
              }`}
              style={{ width: `${completeness.percent}%` }}
            />
          </div>

          {completeness.missingSummary.length > 0 ? (
            <p className="text-xs text-[var(--text-2)]">
              Не заполнены:{' '}
              <strong className="font-semibold text-[var(--amber-text)]">
                {completeness.missingSummary.join(', ')}
              </strong>
              .{' '}
              {completeness.canSubmitPreliminary
                ? 'Расход воздуха задан — заявку уже можно отправить на предварительный подбор и дополнить позже.'
                : 'Задайте хотя бы расход воздуха L (м³/ч) для предварительной оценки.'}
            </p>
          ) : (
            <p className="text-xs text-[var(--green-text)] font-medium">
              Все параметры заполнены — заявка готова для точного подбора и выпуска ТКП.
            </p>
          )}
        </div>

        {/* VEZA engineer response note if present */}
        {activeRequest.vezaEngineerComment && (
          <div className="p-3.5 bg-[var(--accent-soft)] border border-[var(--line-2)] rounded-xl text-xs text-[var(--text)] space-y-1">
            <p className="font-semibold text-[var(--accent)]">Комментарий инженера ВЕЗА</p>
            <p className="leading-relaxed text-[var(--text-2)]">
              {activeRequest.vezaEngineerComment}
            </p>
          </div>
        )}

        {/* Validation Error or Action Notice */}
        {validationError && (
          <div
            role="alert"
            className="p-3.5 bg-[var(--rose-soft)] border border-[var(--line-2)] rounded-xl flex items-start gap-2.5 text-xs text-[var(--rose-text)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{validationError}</span>
          </div>
        )}

        {actionNotice && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 bg-[var(--green-soft)] border border-[var(--line-2)] rounded-xl flex items-start gap-2.5 text-xs text-[var(--green-text)]"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{actionNotice}</span>
          </div>
        )}

        {/* Core request metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7">
            <label
              htmlFor="req-title"
              className="block text-xs font-medium text-[var(--text-2)] mb-1"
            >
              Название заявки / черновика
            </label>
            <input
              id="req-title"
              type="text"
              disabled={!canWrite}
              value={activeRequest.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Напр. Приток П1 и вытяжка В1 — стадия П"
              className={FIELD_MD}
            />
          </div>
          <div className="sm:col-span-5">
            <label
              htmlFor="req-project"
              className="block text-xs font-medium text-[var(--text-2)] mb-1"
            >
              Привязка к проекту
            </label>
            <select
              id="req-project"
              disabled={!canWrite}
              value={activeRequest.projectId}
              onChange={(e) => updateField('projectId', e.target.value)}
              className={FIELD_MD}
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
            <h3 className="text-sm font-bold text-[var(--text)]">
              Позиции оборудования ({activeRequest.items.length})
            </h3>
            {canWrite && (
              <button
                type="button"
                onClick={addEmptyItem}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Добавить систему</span>
              </button>
            )}
          </div>

          {activeRequest.items.length === 0 ? (
            <div className="p-6 text-center bg-[var(--side)] border border-[var(--line)] rounded-xl text-xs text-[var(--text-2)]">
              В заявке нет позиций. Добавьте систему вручную или перенесите из «Расчётов ОВиК» /
              «Подбора».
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
                    className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                      <div className="flex items-center gap-2 text-xs">
                        {isDraft && activeRequest.items.length > 1 && canWrite && (
                          <input
                            type="checkbox"
                            aria-label={`Выбрать систему ${item.systemTag} для частичной отправки`}
                            checked={selectedItemIds.includes(item.id)}
                            onChange={() => toggleItemSelect(item.id)}
                            className="accent-[var(--accent)] cursor-pointer"
                          />
                        )}
                        <span className="font-bold text-[var(--text)] text-sm">
                          Система {item.systemTag || '—'}
                        </span>
                        <span aria-hidden="true" className="text-[var(--line-2)]">
                          ·
                        </span>
                        <span className="text-[var(--text-2)]">
                          {formatCategoryShort(item.category)}
                          {item.modelHint ? ` (${item.modelHint})` : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            report.isCompleteForExact
                              ? 'text-[var(--green-text)]'
                              : 'text-[var(--amber-text)]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              report.isCompleteForExact
                                ? 'bg-[var(--green)]'
                                : 'bg-[var(--amber)]'
                            }`}
                            aria-hidden="true"
                          />
                          {report.isCompleteForExact
                            ? 'Данные полные'
                            : `Уточняется: ${report.missingLabels.join(', ')}`}
                        </span>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            aria-label={`Удалить позицию ${item.systemTag}`}
                            className="p-1 text-[var(--text-3)] hover:text-[var(--rose-text)] rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Row 1: Core minimum fields */}
                    <div
                      className={`grid grid-cols-2 ${
                        compact ? '' : 'sm:grid-cols-4'
                      } gap-2.5 items-end`}
                    >
                      <div>
                        <label
                          htmlFor={`tag-${item.id}`}
                          className="block text-[11px] font-medium text-[var(--text-3)] mb-1 whitespace-nowrap"
                        >
                          Марка системы
                        </label>
                        <input
                          id={`tag-${item.id}`}
                          type="text"
                          disabled={!canWrite}
                          value={item.systemTag}
                          onChange={(e) =>
                            updateItem(item.id, { systemTag: e.target.value })
                          }
                          className={`${FIELD_SM} font-mono-tech`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`cat-${item.id}`}
                          className="block text-[11px] font-medium text-[var(--text-3)] mb-1 whitespace-nowrap"
                        >
                          Оборудование
                        </label>
                        <select
                          id={`cat-${item.id}`}
                          disabled={!canWrite}
                          value={item.category}
                          onChange={(e) =>
                            updateItem(item.id, {
                              category: e.target.value as EquipmentCategory,
                            })
                          }
                          className={FIELD_SM}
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
                          className="block text-[11px] font-medium text-[var(--text-2)] mb-1 whitespace-nowrap"
                        >
                          Расход L, м³/ч *
                        </label>
                        <input
                          id={`airflow-${item.id}`}
                          type="number"
                          min={0}
                          step={100}
                          disabled={!canWrite}
                          value={item.airflowM3h ?? ''}
                          onChange={(e) =>
                            updateItem(item.id, {
                              airflowM3h: e.target.value
                                ? Number(e.target.value)
                                : undefined,
                            })
                          }
                          placeholder="Напр. 6500"
                          className={`${FIELD_SM} font-mono-tech`}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label
                            htmlFor={`pressure-${item.id}`}
                            className="text-[11px] font-medium text-[var(--text-3)] whitespace-nowrap"
                          >
                            Напор ΔP, Па
                          </label>
                          <select
                            aria-label={`Состояние напора для ${item.systemTag}`}
                            data-testid={`field-state-pressure-${item.systemTag}`}
                            disabled={!canWrite}
                            value={
                              item.fieldStates?.pressurePa ??
                              (missingPressure ? 'later' : 'specified')
                            }
                            onChange={(e) =>
                              updateItemFieldState(
                                item.id,
                                'pressurePa',
                                e.target.value as RequestFieldState,
                              )
                            }
                            className="h-5 px-1 text-[10px] rounded border border-[var(--line)] bg-[var(--side)] text-[var(--text-2)]"
                          >
                            {(Object.keys(REQUEST_FIELD_STATE_META) as RequestFieldState[]).map(
                              (stKey) => (
                                <option key={stKey} value={stKey}>
                                  {REQUEST_FIELD_STATE_META[stKey].shortLabel}
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                        <input
                          id={`pressure-${item.id}`}
                          type="number"
                          min={0}
                          step={20}
                          disabled={!canWrite}
                          value={item.pressurePa ?? ''}
                          onChange={(e) => {
                            const val = e.target.value ? Number(e.target.value) : undefined;
                            updateItem(item.id, {
                              pressurePa: val,
                              fieldStates: {
                                ...(item.fieldStates ?? {}),
                                pressurePa: val ? 'specified' : item.fieldStates?.pressurePa ?? 'later',
                              },
                            });
                          }}
                          placeholder={
                            item.fieldStates?.pressurePa === 'engineer'
                              ? 'Определит инженер ВЕЗА'
                              : item.fieldStates?.pressurePa === 'not_needed'
                                ? 'Не нужно'
                                : 'Будет позже'
                          }
                          className={`${FIELD_SM} font-mono-tech ${
                            missingPressure ? 'bg-[var(--amber-soft)] border-[var(--amber)]' : ''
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
                          className="block text-[11px] font-medium text-[var(--text-3)] mb-1"
                        >
                          Исполнение
                        </label>
                        <select
                          id={`exec-${item.id}`}
                          disabled={!canWrite}
                          value={item.execution ?? 'Уточняется'}
                          onChange={(e) =>
                            updateItem(item.id, {
                              execution: e.target.value as ExecutionType,
                            })
                          }
                          className={FIELD_SM}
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
                              className="block text-[11px] font-medium text-[var(--text-3)] mb-1"
                            >
                              Нагреватель
                            </label>
                            <select
                              id={`heater-${item.id}`}
                              disabled={!canWrite}
                              value={item.heaterType ?? 'Уточняется'}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  heaterType: e.target.value as HeaterType,
                                })
                              }
                              className={FIELD_SM}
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
                              className="block text-[11px] font-medium text-[var(--text-3)] mb-1"
                            >
                              t° нар / прит, °C
                            </label>
                            <div className="flex items-center gap-1">
                              <input
                                id={`twinter-${item.id}`}
                                type="number"
                                disabled={!canWrite}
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
                                className={`${FIELD_SM} w-1/2 font-mono-tech`}
                              />
                              <input
                                type="number"
                                disabled={!canWrite}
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
                                className={`${FIELD_SM} w-1/2 font-mono-tech`}
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="col-span-2">
                          <label
                            htmlFor={`model-${item.id}`}
                            className="block text-[11px] font-medium text-[var(--text-3)] mb-1"
                          >
                            Ориентир по модели ВЕЗА
                          </label>
                          <input
                            id={`model-${item.id}`}
                            type="text"
                            disabled={!canWrite}
                            value={item.modelHint ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, { modelHint: e.target.value })
                            }
                            placeholder="Напр. КРОС-5,6 или ВРАН-6,3"
                            className={FIELD_SM}
                          />
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor={`qty-${item.id}`}
                          className="block text-[11px] font-medium text-[var(--text-3)] mb-1"
                        >
                          Кол-во, шт.
                        </label>
                        <input
                          id={`qty-${item.id}`}
                          type="number"
                          min={1}
                          disabled={!canWrite}
                          value={item.quantity}
                          onChange={(e) =>
                            updateItem(item.id, {
                              quantity: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className={`${FIELD_SM} font-mono-tech`}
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
            className="block text-xs font-medium text-[var(--text-2)] mb-1"
          >
            Комментарий для инженера ВЕЗА (условия монтажа, ограничения венткамеры, что уточняется)
          </label>
          <textarea
            id="req-note"
            rows={2}
            disabled={!canWrite}
            value={activeRequest.engineerNote}
            onChange={(e) => updateField('engineerNote', e.target.value)}
            placeholder="Например: пока известен только расход, напор пришлю после увязки сети..."
            className="w-full p-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-lg text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-65"
          />
        </div>

        {/* Revisions History with Diff (Step 1.8) */}
        {activeRequest.revisions && activeRequest.revisions.length > 0 && (
          <div
            data-testid="request-revisions-diff"
            className="p-3.5 rounded-xl bg-[var(--side)] border border-[var(--line)] space-y-2 text-xs"
          >
            <div className="font-semibold text-[var(--text)]">
              История редакций и дополнений ({activeRequest.revisions.length})
            </div>
            <div className="space-y-2">
              {activeRequest.revisions.slice(0, 3).map((rev) => (
                <div key={rev.revision} className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-tech font-semibold text-[var(--text)]">
                      ред. {rev.revision} · {rev.summary}
                    </span>
                    <span className="text-[var(--text-3)]">{formatDateTimeRu(rev.savedAt)}</span>
                  </div>
                  <ul className="mt-1 list-disc pl-4 text-[11px] text-[var(--text-2)] space-y-0.5">
                    {rev.changes.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Submission Action Bar */}
        <div className="pt-4 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2.5">
          {canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              {isDraft ? (
                <>
                  <button
                    type="button"
                    data-testid="req-submit-prelim-btn"
                    onClick={handleSubmitPreliminary}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Отправить с любыми данными (предв.)</span>
                  </button>

                  {onSplitPartialRequest &&
                    activeRequest.items.length > 1 &&
                    selectedItemIds.length > 0 && (
                      <button
                        type="button"
                        data-testid="req-submit-partial-btn"
                        onClick={() => void handlePartialSubmit()}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--sky-text)] bg-[var(--sky-soft)] border border-[var(--sky)]/35 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Отправить выбранные ({selectedItemIds.length})</span>
                      </button>
                    )}

                  <button
                    type="button"
                    data-testid="req-submit-exact-btn"
                    onClick={handleSubmitExact}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      completeness.canSubmitExact
                        ? 'bg-[var(--green)] hover:opacity-90 text-[var(--accent-on)] border-[var(--green)]'
                        : 'bg-[var(--surface)] hover:bg-[var(--hover)] text-[var(--text)] border-[var(--line-2)]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Окончательный подбор / КП</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveAsDraft}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FilePenLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Сохранить черновик</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="req-supplement-revision-btn"
                  onClick={handleSubmitSupplementRevision}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Дополнить редакцией (ред. {(activeRequest.revision ?? 1) + 1})</span>
                </button>
              )}
            </div>
          ) : (
            <span className="text-xs text-[var(--text-3)]">
              {canWriteBase ? 'Заявка завершена, править её уже нельзя.' : 'Изменение заявки недоступно для вашей роли.'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDiscussRequestInChat(activeRequest)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Обсудить с ВЕЗА</span>
            </button>

            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  onDeleteRequest(activeRequest.id);
                  onSelectRequest(null);
                }}
                aria-label={`Удалить заявку ${activeRequest.code}`}
                className="p-2 text-[var(--text-3)] hover:text-[var(--rose-text)] rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // List View of Requests & Drafts
  // Счётчики вкладок считаем по тому же набору, что и список: с учётом фильтра по проекту.
  const projectRequests = scopeRequestsByProject(requests, projectFilterId);
  const groupCounts = projectRequests.reduce<Record<string, number>>((acc, r) => {
    const g = groupOf(resolveCoreStatus(r as ExtendedSelectionRequest));
    acc[g] = (acc[g] ?? 0) + 1;
    return acc;
  }, {});
  // «Нужен ваш ответ» и «Результат готов» — те, где следующий ход за пользователем.
  const needsYou = (groupCounts.answer ?? 0) + (groupCounts.result ?? 0);

  return (
    <div className="space-y-4">
      {/* Top toolbar: New Draft CTA + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[180px]">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-3)] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по номеру, проекту, системе..."
            aria-label="Поиск заявок и черновиков"
            className="w-full h-9 pl-8 pr-3 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-lg text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => onCreateDraft(projectFilterId ?? undefined)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Новый черновик</span>
          </button>
        )}
      </div>

      {/* Active project filter indicator */}
      {projectFilterId && (
        <div className="flex items-center justify-between px-3 py-2 bg-[var(--accent-soft)] border border-[var(--line)] rounded-lg text-xs text-[var(--text)]">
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
              className="font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              Показать все
            </button>
          )}
        </div>
      )}

      {needsYou > 0 && statusFilter === 'all' && (
        <p role="status" className="px-3 py-2 text-xs rounded-lg bg-[var(--amber-soft)] text-[var(--amber-text)] font-medium">
          {needsYou === 1 ? 'Одна заявка ждёт вашего хода' : `Заявок, которые ждут вашего хода: ${needsYou}`}
        </p>
      )}

      {/* Фильтр по этапу */}
      <div
        role="group"
        aria-label="Фильтр заявок по этапу"
        tabIndex={-1}
        className="flex flex-nowrap items-center gap-1 p-1 bg-[var(--side)] border border-[var(--line)] rounded-lg overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ maskImage: 'linear-gradient(to right, #000 calc(100% - 20px), transparent)', WebkitMaskImage: 'linear-gradient(to right, #000 calc(100% - 20px), transparent)' }}
      >
        {GROUPS.map((tab) => {
          const count = tab.id === 'all' ? projectRequests.length : groupCounts[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={statusFilter === tab.id}
              onClick={(e) => { setStatusFilter(tab.id); e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[var(--surface)] text-[var(--text)] border border-[var(--line)]'
                  : 'text-[var(--text-2)] hover:text-[var(--text)] border border-transparent'
              }`}
            >
              {tab.label}
              <span className="ml-1 font-mono-tech font-normal text-[var(--text-3)]">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="p-8 text-center bg-[var(--surface)] border border-[var(--line)] rounded-xl space-y-2">
          <p className="text-sm font-semibold text-[var(--text)]">
            Заявок по выбранному фильтру нет
          </p>
          <p className="text-xs text-[var(--text-2)]">
            Создайте черновик заявки — достаточно указать только расход воздуха без напора.
          </p>
          {canWrite && (
            <button
              type="button"
              onClick={() => onCreateDraft(projectFilterId ?? undefined)}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Создать черновик</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredRequests.map((req) => {
            const comp = evaluateRequestCompleteness(req.title, req.items);
            const coreStatus = resolveCoreStatus(req as ExtendedSelectionRequest);
            const meta = CORE_STATUS_META[coreStatus];
            const project = projects.find((p) => p.id === req.projectId);
            const due = coreStatus === 'submitted' || coreStatus === 'accepted' || coreStatus === 'returned' ? formatDeadlineInZone(req.dueAt) : null;

            return (
              <article
                key={req.id}
                className="bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--accent)] rounded-xl p-4 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-3)]">
                      <span className="font-mono-tech font-semibold text-[var(--text-2)]">
                        {req.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={`inline-flex items-center gap-1.5 font-semibold ${meta.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} aria-hidden="true" />
                        {REQUEST_EXTERNAL_LABELS[coreStatus]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{project?.name ?? 'Без проекта'}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectRequest(req.id)}
                      className="text-left text-sm font-bold text-[var(--text)] hover:text-[var(--accent)] mt-1 block cursor-pointer"
                    >
                      {req.title}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectRequest(req.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {coreStatus === 'waiting_designer'
                      ? 'Ответить'
                      : coreStatus === 'published'
                        ? 'Принять результат'
                        : canWrite && EDITABLE.has(coreStatus)
                          ? 'Дополнить'
                          : 'Открыть'}
                  </button>
                </div>

                {/* Positions summary */}
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tech text-[var(--text-2)]">
                  {req.items.map((it) => (
                    <span key={it.id}>
                      {it.systemTag}:{' '}
                      {it.airflowM3h ? `${it.airflowM3h.toLocaleString('ru-RU')} м³/ч` : 'L?'}
                      {it.pressurePa ? ` / ${it.pressurePa} Па` : ' / без ΔP'}
                    </span>
                  ))}
                </div>

                {/* Completeness footer */}
                <div className="mt-3 pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-20 h-1.5 bg-[var(--line)] rounded-full overflow-hidden shrink-0">
                      <div
                        className={`h-full rounded-full ${
                          comp.percent === 100
                            ? 'bg-[var(--green)]'
                            : comp.canSubmitPreliminary
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--amber)]'
                        }`}
                        style={{ width: `${comp.percent}%` }}
                      />
                    </div>
                    <span className="text-[var(--text-2)] truncate font-mono-tech">
                      {comp.percent}%
                      {comp.missingSummary.length > 0
                        ? ` · Не хватает: ${comp.missingSummary.slice(0, 2).join(', ')}`
                        : ' · Полные данные'}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[var(--text-3)] shrink-0 font-mono-tech">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    {due ? `ответим до ${due}` : formatRelativeTimeRu(req.updatedAt)}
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
