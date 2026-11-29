import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  GitCompare,
  PauseCircle,
  RotateCcw,
} from 'lucide-react';
import {
  POSITION_LABELS,
  REQUEST_EXTERNAL_LABELS,
  canApproveVersion,
  canSubmitRequest,
  diffVersions,
  isActiveRequestStatus,
  isPreliminary,
  toZone,
  type Limits,
  type PositionStatus,
  type RequestStatus as CoreRequestStatus,
  type ResultPosition,
  type ResultVersion,
} from '@veza/core';
import { approveResult, returnResult } from '../../api';
import type { SelectionRequest } from '../../types/hvac';

export type ExtendedSelectionRequest = SelectionRequest & {
  coreStatus?: CoreRequestStatus;
  resultVersions?: ResultVersion[];
  approvedVersion?: number;
  positionStatuses?: Record<string, PositionStatus>;
};

export interface DesignerRequestFlowProps {
  request: ExtendedSelectionRequest;
  designerTimeZone?: string;
  canWrite?: boolean;
  onStatusChanged?: (next: { status: 'approved' | 'returned'; version: number }) => void;
}

const DEFAULT_TZ = 'Europe/Moscow';

export function resolveCoreStatus(req: ExtendedSelectionRequest): CoreRequestStatus {
  if (req.coreStatus && req.coreStatus in REQUEST_EXTERNAL_LABELS) return req.coreStatus;
  const raw = req.status as string;
  if (raw in REQUEST_EXTERNAL_LABELS) return raw as CoreRequestStatus;
  if (raw === 'draft') return 'draft';
  if (raw === 'preliminary' || raw === 'exact_review') {
    return req.turn === 'designer' ? 'waiting_designer' : 'accepted';
  }
  if (raw === 'proposal_ready') return 'published';
  return 'submitted';
}

export function formatDeadlineInZone(isoOrMs: string | number | undefined, timeZone?: string): string | null {
  if (isoOrMs === undefined || isoOrMs === '') return null;
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (Number.isNaN(ms)) return null;
  const zone = timeZone?.trim() || DEFAULT_TZ;
  let z;
  try { z = toZone(ms, zone); } catch { z = toZone(ms, DEFAULT_TZ); }
  const [y, m, d] = z.date.split('-');
  const datePart = y && m && d ? `${d}.${m}.${y}` : z.date;
  return `${datePart} ${z.time}`;
}

export function checkDesignerSubmitLimit(
  requests: readonly ExtendedSelectionRequest[],
  limits?: Limits,
): { allowed: boolean; message?: string } {
  const activeCount = requests.filter((r) => isActiveRequestStatus(resolveCoreStatus(r))).length;
  const res = canSubmitRequest(activeCount, limits);
  return res.allowed ? { allowed: true } : { allowed: false, message: res.message };
}

export const RequestExternalStatusBar: React.FC<{
  request: ExtendedSelectionRequest;
  designerTimeZone?: string;
}> = ({ request, designerTimeZone }) => {
  const coreStatus = resolveCoreStatus(request);
  const label = REQUEST_EXTERNAL_LABELS[coreStatus];
  const isWaiting = coreStatus === 'waiting_designer';
  const deadlineText = formatDeadlineInZone(request.dueAt, designerTimeZone);

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
      <span
        data-testid="request-external-status"
        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-semibold ${
          isWaiting
            ? 'bg-[var(--amber)] text-[var(--accent-on)]'
            : coreStatus === 'approved' || coreStatus === 'published'
              ? 'bg-[var(--green-soft,var(--accent-soft))] text-[var(--green-text)]'
              : 'bg-[var(--side)] text-[var(--text)] border border-[var(--line)]'
        }`}
      >
        {label}
      </span>

      {isWaiting ? (
        <span
          data-testid="request-sla-paused"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber-text)] font-medium"
        >
          <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>срок на паузе: ждём ваш ответ</span>
        </span>
      ) : (
        deadlineText && coreStatus !== 'draft' && coreStatus !== 'approved' && coreStatus !== 'closed' && (
          <span
            data-testid="request-sla-deadline"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--sky-soft)] text-[var(--sky-text)] font-mono-tech"
          >
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>ответим до {deadlineText}</span>
          </span>
        )
      )}
    </div>
  );
};

export const VerifiedPositionEditWarning: React.FC<{
  systemTag: string;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ systemTag, onConfirm, onCancel }) => (
  <div
    role="alertdialog"
    data-testid="verified-edit-warning"
    className="p-3 rounded-xl bg-[var(--amber-soft)] border border-[var(--amber)]/40 text-xs space-y-2"
  >
    <div className="flex items-start gap-2 text-[var(--amber-text)] font-semibold">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <span>Позиция {systemTag} уже проверена ВЕЗА. После изменения её нужно проверить заново.</span>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" data-testid="verified-edit-confirm" onClick={onConfirm} className="px-3 py-1.5 rounded-lg font-semibold bg-[var(--amber)] text-[var(--accent-on)] cursor-pointer">
        Сохранить и отправить на повторную проверку
      </button>
      <button type="button" onClick={onCancel} className="px-3 py-1.5 rounded-lg font-medium bg-[var(--surface)] border border-[var(--line-2)] text-[var(--text)] cursor-pointer">
        Отмена
      </button>
    </div>
  </div>
);

function positionLabelFor(pos: ResultPosition, fallbackStatus?: PositionStatus): string {
  if (pos.status === 'waiting') return 'ждёт ответа';
  const mapped: PositionStatus = pos.status;
  return POSITION_LABELS[mapped] ?? POSITION_LABELS[fallbackStatus ?? 'auto_ok'];
}

export const DesignerRequestFlow: React.FC<DesignerRequestFlowProps> = ({
  request,
  designerTimeZone,
  canWrite = true,
  onStatusChanged,
}) => {
  const coreStatus = resolveCoreStatus(request);
  const versions = request.resultVersions ?? [];
  const latest = versions.length > 0 ? versions[versions.length - 1] : null;

  const [confirmApprove, setConfirmApprove] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [generalComment, setGeneralComment] = useState('');
  const [posComments, setPosComments] = useState<Record<string, string>>({});
  const [compareN, setCompareN] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const approveCheck = useMemo(
    () => (latest ? canApproveVersion(latest) : { ok: false, reason: 'Нет опубликованного результата' }),
    [latest],
  );

  const hasPreliminaryPositions = useMemo(() => {
    if (latest) return latest.positions.some((p) => p.status === 'waiting' || p.status === 'rejected');
    return request.items.some((it) => isPreliminary(request.positionStatuses?.[it.id] ?? 'auto_ok'));
  }, [latest, request.items, request.positionStatuses]);

  const compareDiff = useMemo(() => {
    if (!latest || compareN === null) return [];
    const prev = versions.find((v) => v.n === compareN);
    return prev ? diffVersions(prev, latest) : [];
  }, [latest, versions, compareN]);

  const canActOnResult = canWrite && coreStatus === 'published' && latest !== null;

  const handleApprove = async () => {
    if (!latest) return;
    setError(null);
    setBusy(true);
    try {
      const res = await approveResult(request.id, latest.n);
      setConfirmApprove(false);
      onStatusChanged?.({ status: res.status, version: res.approvedVersion });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось принять результат.');
    } finally {
      setBusy(false);
    }
  };

  const handleReturn = async () => {
    if (!latest) return;
    const payload: Array<{ positionId?: string; text: string }> = [];
    if (generalComment.trim()) payload.push({ text: generalComment.trim() });
    for (const [positionId, text] of Object.entries(posComments)) {
      if (text.trim()) payload.push({ positionId, text: text.trim() });
    }
    if (payload.length === 0) {
      setError('Укажите общее замечание или замечание хотя бы к одной позиции.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await returnResult(request.id, latest.n, payload);
      setReturnOpen(false);
      setGeneralComment('');
      setPosComments({});
      onStatusChanged?.({ status: res.status, version: res.version });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось вернуть результат.');
    } finally {
      setBusy(false);
    }
  };

  const latestDate = latest ? formatDeadlineInZone(latest.createdAt, designerTimeZone) : null;

  return (
    <section data-testid="designer-request-flow" className="bg-[var(--surface)] border border-[var(--line)] rounded-xl p-4 space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RequestExternalStatusBar request={request} designerTimeZone={designerTimeZone} />
        {latest && (
          <span className="text-xs font-mono-tech font-semibold text-[var(--text-2)]">
            Изм. {latest.n}{latestDate ? ` от ${latestDate}` : ''}
          </span>
        )}
      </div>

      <div className="space-y-2">
        {(latest ? latest.positions : request.items.map((it) => ({ positionId: it.id, status: 'waiting' as const }))).map((pos) => {
          const item = request.items.find((i) => i.id === pos.positionId);
          const posStatus: PositionStatus = latest && pos.status !== 'waiting' ? pos.status : (request.positionStatuses?.[pos.positionId] ?? 'auto_ok');
          const prelim = isPreliminary(posStatus) || (latest !== null && pos.status === 'waiting');
          const label = latest ? positionLabelFor(pos, posStatus) : POSITION_LABELS[posStatus];

          return (
            <div key={pos.positionId} className="p-3 rounded-lg bg-[var(--side)] border border-[var(--line)] text-xs space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tech font-semibold text-[var(--text)]">
                  {item?.systemTag ?? pos.positionId}{item?.modelHint ? ` · ${item.modelHint}` : ''}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {prelim && <span className="px-1.5 py-0.5 rounded bg-[var(--amber-soft)] text-[var(--amber-text)] font-medium">предварительный</span>}
                  <span className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--line)] text-[var(--text-2)] font-medium">{label}</span>
                </div>
              </div>
              {pos.status === 'corrected' && pos.diff && pos.diff.length > 0 && (
                <ul className="space-y-0.5 text-[var(--text-2)]">
                  {pos.diff.map((d, i) => <li key={i} className="break-words"><span className="font-medium text-[var(--text)]">{d.field}:</span> {d.was} → {d.now}</li>)}
                </ul>
              )}
              {(pos.status === 'corrected' || pos.status === 'rejected') && pos.reason && (
                <p className="text-[var(--text-2)] break-words"><span className="font-medium text-[var(--text)]">Причина:</span> {pos.reason}</p>
              )}
              {pos.status === 'rejected' && pos.whatToDo && (
                <p className="text-[var(--amber-text)] break-words"><span className="font-medium">Что сделать:</span> {pos.whatToDo}</p>
              )}
              {returnOpen && (
                <input type="text" value={posComments[pos.positionId] ?? ''} onChange={(e) => setPosComments((prev) => ({ ...prev, [pos.positionId]: e.target.value }))}
                  placeholder={`Замечание к позиции ${item?.systemTag ?? pos.positionId}`}
                  className="w-full h-8 px-2.5 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)]" />
              )}
            </div>
          );
        })}
        {hasPreliminaryPositions && (
          <p className="text-[11px] text-[var(--text-3)]">
            Позиции с пометкой «предварительный» ещё не проверены инженером ВЕЗА и помечаются так же в ХОВС и спецификации.
          </p>
        )}
      </div>

      {canActOnResult && latest && (
        <div className="pt-3 border-t border-[var(--line)] space-y-2.5">
          {error && <div role="alert" className="text-xs text-[var(--red-text,var(--amber-text))] font-medium">{error}</div>}
          {confirmApprove ? (
            <div className="p-3 rounded-lg bg-[var(--side)] border border-[var(--line-2)] text-xs space-y-2">
              <p className="font-semibold text-[var(--text)]">Результат будет зафиксирован как Изм. {latest.n}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} data-testid="confirm-approve-result-btn" onClick={() => void handleApprove()} className="px-3 py-1.5 rounded-lg font-semibold bg-[var(--green)] text-[var(--accent-on)] disabled:opacity-50 cursor-pointer">Подтвердить приёмку</button>
                <button type="button" disabled={busy} onClick={() => setConfirmApprove(false)} className="px-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-2)] text-[var(--text)] cursor-pointer">Отмена</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={!approveCheck.ok || busy} title={approveCheck.ok ? undefined : approveCheck.reason} data-testid="approve-result-btn" onClick={() => { setError(null); setConfirmApprove(true); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[var(--green)] text-[var(--accent-on)] disabled:opacity-50 cursor-pointer">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /><span>Принять результат</span>
              </button>
              <button type="button" disabled={busy} data-testid="return-result-toggle-btn" onClick={() => { setError(null); setReturnOpen((v) => !v); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[var(--surface)] border border-[var(--line-2)] text-[var(--text)] cursor-pointer">
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /><span>Вернуть с замечанием</span>
              </button>
              {!approveCheck.ok && approveCheck.reason && <span className="text-[11px] text-[var(--amber-text)]">{approveCheck.reason}</span>}
            </div>
          )}
          {returnOpen && (
            <div className="p-3 rounded-lg bg-[var(--side)] border border-[var(--line-2)] space-y-2">
              <textarea rows={2} value={generalComment} onChange={(e) => setGeneralComment(e.target.value)}
                placeholder="Общее замечание к результату (или заполните замечания по позициям выше)"
                className="w-full p-2 text-xs bg-[var(--surface)] border border-[var(--line-2)] rounded-md text-[var(--text)]" />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} data-testid="submit-return-result-btn" onClick={() => void handleReturn()} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-on)] disabled:opacity-50 cursor-pointer">Отправить замечания</button>
                <button type="button" disabled={busy} onClick={() => setReturnOpen(false)} className="px-3 py-1.5 text-xs rounded-lg bg-[var(--surface)] border border-[var(--line-2)] text-[var(--text)] cursor-pointer">Отмена</button>
              </div>
            </div>
          )}
        </div>
      )}

      {versions.length > 1 && latest && (
        <div className="pt-3 border-t border-[var(--line)] space-y-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <GitCompare className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
            <span className="font-semibold text-[var(--text)]">Предыдущие версии:</span>
            {versions.slice(0, -1).map((v) => (
              <button key={v.n} type="button" onClick={() => setCompareN((cur) => (cur === v.n ? null : v.n))}
                className={`px-2 py-0.5 rounded border cursor-pointer ${compareN === v.n ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold' : 'bg-[var(--side)] border-[var(--line)] text-[var(--text-2)]'}`}>
                Изм. {v.n}
              </button>
            ))}
          </div>
          {compareN !== null && (
            <ul className="list-disc pl-4 text-[11px] text-[var(--text-2)] space-y-0.5">
              {compareDiff.length === 0 ? <li>Изменений относительно Изм. {compareN} нет.</li> : compareDiff.map((d) => (
                <li key={d.positionId}>Позиция {d.positionId}: {d.change === 'added' ? 'добавлена' : d.change === 'removed' ? 'удалена' : 'изменена'}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
