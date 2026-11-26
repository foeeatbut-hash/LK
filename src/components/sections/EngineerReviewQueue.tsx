import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  EquipmentPosition,
  HvacProject,
  VerificationPolicy,
} from '../../types/hvac';
import {
  isSmokeOrLifeSafetyPosition,
  sortEngineerReviewQueue,
} from '../../utils/selectionValidation';
import { formatDateTimeRu } from '../../utils/timeFormat';
import { VerificationBadge } from './VerificationBadge';

interface EngineerReviewQueueProps {
  positions: EquipmentPosition[];
  projects: HvacProject[];
  policy: VerificationPolicy;
  onChangePolicy: (policy: VerificationPolicy) => Promise<void>;
  onReviewPosition: (input: {
    positionId: string;
    decision: 'in_review' | 'verified' | 'corrected' | 'rejected';
    note?: string;
    correctedModel?: string;
    correctedExecution?: string;
    rejectionHint?: string;
  }) => Promise<void>;
}

export const EngineerReviewQueue: React.FC<EngineerReviewQueueProps> = ({
  positions,
  projects,
  policy,
  onChangePolicy,
  onReviewPosition,
}) => {
  const queue = useMemo(() => sortEngineerReviewQueue(positions), [positions]);
  const reviewedHistory = useMemo(
    () =>
      positions.filter((p) => {
        const st = p.verificationRecord?.status ?? p.verification;
        return st === 'verified' || st === 'corrected' || st === 'rejected';
      }),
    [positions],
  );

  const [selectedId, setSelectedId] = useState<string | null>(queue[0]?.id ?? null);
  const [decisionMode, setDecisionMode] = useState<'verify' | 'correct' | 'reject'>('verify');
  const [note, setNote] = useState('');
  const [correctedModel, setCorrectedModel] = useState('');
  const [correctedExecution, setCorrectedExecution] = useState('');
  const [rejectionHint, setRejectionHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePos = useMemo(() => {
    if (selectedId) {
      const found = positions.find((p) => p.id === selectedId);
      if (found) return found;
    }
    return queue[0] ?? reviewedHistory[0] ?? null;
  }, [positions, queue, reviewedHistory, selectedId]);

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );

  const handleSelectPosition = (pos: EquipmentPosition) => {
    setSelectedId(pos.id);
    setDecisionMode('verify');
    setNote('');
    setCorrectedModel(pos.model ?? '');
    setCorrectedExecution(pos.execution ?? '');
    setRejectionHint('');
    setErrorMsg(null);
  };

  const handleTakeNext = async () => {
    const next = queue[0];
    if (!next) return;
    handleSelectPosition(next);
    setBusy(true);
    try {
      await onReviewPosition({ positionId: next.id, decision: 'in_review' });
      setFeedback(`Позиция ${next.systemTag} взята в проверку.`);
      window.setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось взять позицию.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDecision = async () => {
    if (!activePos) return;
    setErrorMsg(null);
    if (decisionMode === 'reject' && !note.trim()) {
      setErrorMsg('Укажите причину отклонения подбора для проектировщика.');
      return;
    }
    setBusy(true);
    try {
      await onReviewPosition({
        positionId: activePos.id,
        decision:
          decisionMode === 'verify'
            ? 'verified'
            : decisionMode === 'correct'
              ? 'corrected'
              : 'rejected',
        note: note.trim() || undefined,
        correctedModel: decisionMode === 'correct' ? correctedModel.trim() || activePos.model : undefined,
        correctedExecution:
          decisionMode === 'correct' ? correctedExecution.trim() || activePos.execution : undefined,
        rejectionHint: decisionMode === 'reject' ? rejectionHint.trim() || undefined : undefined,
      });
      setNote('');
      setRejectionHint('');
      setFeedback(
        decisionMode === 'verify'
          ? `Подбор ${activePos.systemTag} подтверждён. Проектировщик получил уведомление.`
          : decisionMode === 'correct'
            ? `Подбор ${activePos.systemTag} исправлен. Разница отправлена проектировщику.`
            : `Подбор ${activePos.systemTag} отклонён с рекомендацией.`,
      );
      window.setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка при сохранении решения.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 @container" data-testid="engineer-review-queue">
      {/* Top Policy & Queue Controls Bar */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--text)]">
              Очередь проверки подборов ВЕЗА
            </h3>
            <span
              data-testid="review-queue-count"
              className="px-2 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber-text)] text-xs font-mono-tech font-semibold"
            >
              {queue.length} в очереди
            </span>
          </div>
          <p className="text-xs text-[var(--text-2)]">
            {policy === 'full'
              ? 'Политика «Полная проверка (full)»: ни один подбор не попадает в КП без проверки инженера ВЕЗА.'
              : 'Политика «По рискам (risk)»: в очередь идут ДУ/ПД, специсполнения, крупные агрегаты ≥ 15 000 м³/ч, неполные данные и auto_warn.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Политика проверки подборов"
            className="inline-flex items-center p-0.5 rounded-lg bg-[var(--side)] border border-[var(--line)]"
          >
            <button
              type="button"
              data-testid="policy-full-btn"
              onClick={() => void onChangePolicy('full')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                policy === 'full'
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs border border-[var(--line)]'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              Полная (full)
            </button>
            <button
              type="button"
              data-testid="policy-risk-btn"
              onClick={() => void onChangePolicy('risk')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                policy === 'risk'
                  ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs border border-[var(--line)]'
                  : 'text-[var(--text-2)] hover:text-[var(--text)]'
              }`}
            >
              По рискам (risk)
            </button>
          </div>

          <button
            type="button"
            disabled={busy || queue.length === 0}
            data-testid="review-take-next-btn"
            onClick={() => void handleTakeNext()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[var(--accent-on)] text-xs font-semibold transition-colors cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Взять следующую</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="px-3.5 py-2.5 rounded-lg bg-[var(--green-soft)] border border-[var(--green)]/30 text-xs font-medium text-[var(--green-text)] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Main Split: Left Queue List + Right Inspector & Decision Form */}
      <div className="grid grid-cols-1 @[820px]:grid-cols-[290px_minmax(0,1fr)] gap-4 items-start">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[var(--side)] border-b border-[var(--line)] text-xs font-semibold text-[var(--text)]">
            Ожидают проверки ({queue.length})
          </div>
          {queue.length === 0 ? (
            <div className="p-4 text-xs text-[var(--text-2)] text-center space-y-1">
              <CheckCircle2 className="w-5 h-5 text-[var(--green)] mx-auto" aria-hidden="true" />
              <p className="font-medium text-[var(--text)]">Очередь проверки пуста</p>
              <p className="text-[11px] text-[var(--text-3)]">
                Все текущие подборы проверены или прошли автопроверку по политике «{policy}».
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              {queue.map((pos) => {
                const proj = projectById.get(pos.projectId);
                const isSelected = activePos?.id === pos.id;
                const isSmoke = isSmokeOrLifeSafetyPosition(pos);
                return (
                  <button
                    key={pos.id}
                    type="button"
                    data-testid={`review-queue-item-${pos.systemTag}`}
                    onClick={() => handleSelectPosition(pos)}
                    className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[var(--sel)]' : 'hover:bg-[var(--hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-tech text-xs font-semibold text-[var(--text)]">
                          {pos.systemTag}
                        </span>
                        {isSmoke && (
                          <span className="px-1.5 py-0.2 rounded bg-[var(--rose-soft)] text-[var(--rose-text)] text-[10px] font-semibold">
                            ДУ/ПД
                          </span>
                        )}
                      </span>
                      <VerificationBadge status={pos.verification} record={pos.verificationRecord} compact />
                    </div>
                    <p className="text-xs font-medium text-[var(--text)] mt-1 truncate">
                      {pos.model || pos.kind}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-1 text-[10px] text-[var(--text-3)]">
                      <span className="truncate">{proj?.shortName || proj?.name || 'Проект'}</span>
                      {pos.verificationRecord?.dueAt && (
                        <span className="inline-flex items-center gap-1 shrink-0 font-mono-tech">
                          <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                          до {formatDateTimeRu(pos.verificationRecord.dueAt)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {reviewedHistory.length > 0 && (
            <>
              <div className="px-3.5 py-2 bg-[var(--side)] border-y border-[var(--line)] text-[11px] font-semibold text-[var(--text-2)]">
                Проверенные позиции ({reviewedHistory.length})
              </div>
              <div className="divide-y divide-[var(--line)]">
                {reviewedHistory.map((pos) => {
                  const isSelected = activePos?.id === pos.id;
                  return (
                    <button
                      key={pos.id}
                      type="button"
                      onClick={() => handleSelectPosition(pos)}
                      className={`w-full text-left px-3.5 py-2 transition-colors cursor-pointer ${
                        isSelected ? 'bg-[var(--sel)]' : 'hover:bg-[var(--hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-xs font-semibold text-[var(--text)]">
                          {pos.systemTag} · {pos.model || pos.kind}
                        </span>
                        <VerificationBadge status={pos.verification} record={pos.verificationRecord} compact />
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right: Detailed Auto-Validation Checks & Engineer Decision Form */}
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-hidden min-w-0">
          {!activePos ? (
            <div className="p-8 text-center text-xs text-[var(--text-2)]">
              Выберите позицию слева, чтобы просмотреть автопроверку и принять решение.
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)]">
              <div className="p-4 bg-[var(--side)] flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tech text-sm font-bold text-[var(--text)]">
                      {activePos.systemTag}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text)]">
                      {activePos.model || activePos.kind}
                    </span>
                    <VerificationBadge
                      status={activePos.verification}
                      record={activePos.verificationRecord}
                      testId="review-active-badge"
                    />
                  </div>
                  <p className="text-xs text-[var(--text-2)]">
                    {projectById.get(activePos.projectId)?.name} · Исполнение: {activePos.execution || 'Не задано'}
                    {activePos.operatingPoint
                      ? ` · L = ${activePos.operatingPoint.airflowM3h.toLocaleString('ru-RU')} м³/ч${activePos.operatingPoint.pressurePa ? `, P = ${activePos.operatingPoint.pressurePa} Па` : ''}`
                      : ''}
                  </p>
                </div>
                {activePos.verificationRecord?.dueAt && (
                  <div className="text-right text-[11px] text-[var(--text-3)]">
                    <div>Срок проверки (SLA)</div>
                    <div className="font-mono-tech font-semibold text-[var(--text)]">
                      до {formatDateTimeRu(activePos.verificationRecord.dueAt)}
                    </div>
                  </div>
                )}
              </div>

              {/* Risk reasons */}
              {activePos.verificationRecord?.riskReasons &&
                activePos.verificationRecord.riskReasons.length > 0 && (
                  <div className="px-4 py-3 bg-[var(--amber-soft)]/35 space-y-1">
                    <div className="text-[11px] font-semibold text-[var(--amber-text)] uppercase tracking-wide">
                      Почему попало в очередь инженера
                    </div>
                    <ul className="space-y-0.5 text-xs text-[var(--text)]">
                      {activePos.verificationRecord.riskReasons.map((reason, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)] shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

              {/* 6 Auto-validation checks */}
              <div className="p-4 space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">
                  Автовалидация расчётного ядра (6 проверок)
                </h4>
                <div className="grid grid-cols-1 @[560px]:grid-cols-2 gap-2">
                  {(activePos.verificationRecord?.checks ?? []).map((chk) => (
                    <div
                      key={chk.id}
                      className={`p-2.5 rounded-lg border text-xs ${
                        chk.passed
                          ? 'border-[var(--line)] bg-[var(--surface)]'
                          : 'border-[var(--amber)]/40 bg-[var(--amber-soft)]/30'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                        {chk.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green)] shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-[var(--amber)] shrink-0" aria-hidden="true" />
                        )}
                        <span>{chk.label}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-2)] mt-1">{chk.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Correction diff or previous decision summary */}
              {activePos.verificationRecord?.reviewedBy && (
                <div className="px-4 py-3 bg-[var(--side)] space-y-1 text-xs">
                  <div className="font-semibold text-[var(--text)]">
                    Решение инженера ({activePos.verificationRecord.reviewedBy}):
                  </div>
                  {activePos.verificationRecord.decisionNote && (
                    <p className="text-[var(--text-2)]">{activePos.verificationRecord.decisionNote}</p>
                  )}
                  {activePos.verificationRecord.correctionDiff && (
                    <ul className="list-disc pl-4 text-[11px] text-[var(--accent-text)] font-medium">
                      {activePos.verificationRecord.correctionDiff.changes.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {activePos.verificationRecord.rejectionHint && (
                    <p className="text-[11px] text-[var(--rose-text)]">
                      Рекомендация: {activePos.verificationRecord.rejectionHint}
                    </p>
                  )}
                </div>
              )}

              {/* Decision Action Panel */}
              <div className="p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="decision-tab-verify"
                    onClick={() => setDecisionMode('verify')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      decisionMode === 'verify'
                        ? 'bg-[var(--green-soft)] text-[var(--green-text)] border-[var(--green)]/40'
                        : 'bg-[var(--surface)] text-[var(--text-2)] border-[var(--line)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Проверен</span>
                  </button>
                  <button
                    type="button"
                    data-testid="decision-tab-correct"
                    onClick={() => {
                      setDecisionMode('correct');
                      setCorrectedModel(activePos.model ?? '');
                      setCorrectedExecution(activePos.execution ?? '');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      decisionMode === 'correct'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]/40'
                        : 'bg-[var(--surface)] text-[var(--text-2)] border-[var(--line)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Исправить</span>
                  </button>
                  <button
                    type="button"
                    data-testid="decision-tab-reject"
                    onClick={() => setDecisionMode('reject')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      decisionMode === 'reject'
                        ? 'bg-[var(--rose-soft)] text-[var(--rose-text)] border-[var(--rose)]/40'
                        : 'bg-[var(--surface)] text-[var(--text-2)] border-[var(--line)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Отклонить</span>
                  </button>
                </div>

                {decisionMode === 'correct' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="review-corr-model" className="block text-[11px] font-medium text-[var(--text-2)] mb-1">
                        Скорректированная модель
                      </label>
                      <input
                        id="review-corr-model"
                        type="text"
                        value={correctedModel}
                        onChange={(e) => setCorrectedModel(e.target.value)}
                        placeholder="Например, КРОС-ДУ-080-400°C"
                        className="w-full h-8 px-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="review-corr-exec" className="block text-[11px] font-medium text-[var(--text-2)] mb-1">
                        Исполнение
                      </label>
                      <input
                        id="review-corr-exec"
                        type="text"
                        value={correctedExecution}
                        onChange={(e) => setCorrectedExecution(e.target.value)}
                        className="w-full h-8 px-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="review-decision-note" className="block text-[11px] font-medium text-[var(--text-2)] mb-1">
                    {decisionMode === 'reject'
                      ? 'Причина отклонения (обязательно)'
                      : decisionMode === 'correct'
                        ? 'Комментарий к правке (увидит проектировщик)'
                        : 'Комментарий к проверке (необязательно)'}
                  </label>
                  <textarea
                    id="review-decision-note"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder={
                      decisionMode === 'reject'
                        ? 'Например, превышен предел напора для выбранного типоразмера…'
                        : 'Укажите замечания или подтверждение комплектации…'
                    }
                    className="w-full px-2.5 py-2 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)]"
                  />
                </div>

                {decisionMode === 'reject' && (
                  <div>
                    <label htmlFor="review-reject-hint" className="block text-[11px] font-medium text-[var(--text-2)] mb-1">
                      Подсказка проектировщику (что сделать дальше)
                    </label>
                    <input
                      id="review-reject-hint"
                      type="text"
                      value={rejectionHint}
                      onChange={(e) => setRejectionHint(e.target.value)}
                      placeholder="Пересчитайте сеть или выберите типоразмер 080…"
                      className="w-full h-8 px-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)]"
                    />
                  </div>
                )}

                {errorMsg && (
                  <p role="alert" className="text-xs text-[var(--rose-text)] font-medium">
                    {errorMsg}
                  </p>
                )}

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="review-submit-decision-btn"
                    onClick={() => void handleSubmitDecision()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      decisionMode === 'reject'
                        ? 'bg-[var(--rose)] text-white hover:opacity-90'
                        : 'bg-[var(--accent)] text-[var(--accent-on)] hover:bg-[var(--accent-hover)]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {decisionMode === 'verify'
                        ? 'Подтвердить подбор и уведомить проектировщика'
                        : decisionMode === 'correct'
                          ? 'Сохранить исправление с разницей'
                          : 'Отклонить подбор с причиной'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
