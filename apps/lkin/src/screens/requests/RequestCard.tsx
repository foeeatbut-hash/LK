import React, { useCallback, useEffect, useState } from 'react';
import type { RequestStatus, ResultVersion } from '@veza/core';
import { SlaBar, type StaffSlaView } from './SlaBar';
import { DecisionDialog, type DecisionMode, type DecisionPayload } from './DecisionDialog';
import { PositionsTable, type StaffPositionItem } from './PositionsTable';
import { ResultVersions } from './ResultVersions';
import { RequestTabs } from './RequestTabs';

export interface RequestEventItem { id?: string; at?: string; createdAt?: string; actorName?: string; summary?: string; type?: string }
export interface StaffRequestDetail {
  id: string; code: string; title: string; projectId: string; projectName: string; orgName: string;
  status: RequestStatus; externalLabel: string; turn?: 'veza' | 'designer';
  assignedStaffId?: string | null; assignedStaffName?: string | null; approvedVersion?: number;
  sla: StaffSlaView; positions: StaffPositionItem[]; resultVersions: ResultVersion[]; events: RequestEventItem[]; allowed: string[];
}

const INTERNAL_STATUS_LABELS: Record<RequestStatus, string> = {
  draft: 'Черновик', submitted: 'Поступила', pending_confirmation: 'Ждёт подтверждения доступа',
  accepted: 'В работе', waiting_designer: 'Ждёт ответа проектировщика', published: 'Результат опубликован',
  approved: 'Принята проектировщиком', returned: 'Возвращена на доработку', closed: 'Закрыта',
};

export interface RequestCardProps { requestId: string; onBack?: () => void }

export const RequestCard: React.FC<RequestCardProps> = ({ requestId, onBack }) => {
  const [data, setData] = useState<StaffRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineMsg, setOfflineMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'positions' | 'versions' | 'journal'>('positions');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [askText, setAskText] = useState('');
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  const [dialog, setDialog] = useState<{ pos: StaffPositionItem; mode: DecisionMode } | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/portal/requests/${encodeURIComponent(requestId)}`, { credentials: 'include' });
      const json = (await res.json()) as { ok?: boolean; code?: string; message?: string; request?: StaffRequestDetail };
      if (res.status === 503 || json.code === 'PORTAL_OFFLINE') { setOfflineMsg(json.message || 'Нет связи с кабинетом проектировщика.'); return; }
      if (!res.ok || !json.ok || !json.request) { setError(json.message || 'Не удалось загрузить заявку.'); return; }
      setOfflineMsg(null); setData(json.request);
    } catch { setOfflineMsg('Нет связи с кабинетом проектировщика.'); } finally { setLoading(false); }
  }, [requestId]);

  useEffect(() => { setLoading(true); void load(); }, [load]);

  const postJson = async (url: string, body: Record<string, unknown>, key: string): Promise<boolean> => {
    setBusyAction(key); setError(null);
    try {
      const res = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const json = (await res.json()) as { ok?: boolean; code?: string; message?: string };
      if (res.status === 503 || json.code === 'PORTAL_OFFLINE') { setOfflineMsg(json.message || 'Нет связи с кабинетом.'); return false; }
      if (!res.ok || !json.ok) { setError(json.message || 'Ошибка операции.'); return false; }
      await load(); return true;
    } catch { setOfflineMsg('Нет связи с кабинетом.'); return false; } finally { setBusyAction(null); }
  };

  if (loading && !data) return <div className="p-6 text-xs text-[var(--flux-text-muted)]">Загрузка заявки…</div>;
  if (!data) return <div className="p-6 text-xs text-[var(--flux-bad-text)]" role="alert">{error || offlineMsg || 'Заявка не найдена.'}</div>;

  const readOnly = Boolean(offlineMsg);
  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-auto p-4 space-y-4">
      {offlineMsg && <div role="status" className="fx-note fx-note-warn border border-[var(--flux-line)] rounded px-3">{offlineMsg} Показаны последние загруженные данные, действия отключены.</div>}
      {error && <div role="alert" className="rounded border border-[var(--flux-line)] bg-[var(--flux-bad-soft)] px-3 py-2 text-xs text-[var(--flux-bad-text)]">{error}</div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--flux-line)] pb-3">
        <div className="flex items-center gap-3">
          {onBack && <button type="button" onClick={onBack} className="fx-btn fx-btn-sm">← К списку</button>}
          <div>
            <div className="font-semibold text-sm">{data.code} · {data.projectName || data.title}</div>
            <div className="text-xs text-[var(--flux-text-muted)]">{data.orgName} · {INTERNAL_STATUS_LABELS[data.status]} (проектировщик видит: {data.externalLabel})</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <SlaBar sla={data.sla} />
          {!readOnly && data.allowed.includes('accept') && <button type="button" disabled={busyAction !== null} onClick={() => void postJson(`/api/portal/requests/${data.id}/accept`, {}, 'accept')} className="fx-btn fx-btn-primary fx-btn-sm">Принять</button>}
          {!readOnly && data.allowed.includes('ask') && <button type="button" disabled={busyAction !== null} aria-expanded={askOpen} onClick={() => setAskOpen((v) => !v)} className="fx-btn fx-btn-sm">Вопрос проектировщику…</button>}
          {!readOnly && data.allowed.includes('close') && <button type="button" disabled={busyAction !== null} aria-expanded={closeOpen} onClick={() => setCloseOpen((v) => !v)} className="fx-btn fx-btn-danger fx-btn-sm">Закрыть заявку…</button>}
        </div>
      </div>

      {closeOpen && (
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!closeReason.trim()) { setError('Укажите причину закрытия: проектировщик её увидит.'); return; } if (await postJson(`/api/portal/requests/${data.id}/close`, { reason: closeReason.trim() }, 'close')) { setCloseReason(''); setCloseOpen(false); } }}>
          <input autoFocus value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="Причина закрытия *" aria-label="Причина закрытия" className="fx-input h-7 flex-1" />
          <button type="submit" disabled={busyAction !== null} className="fx-btn fx-btn-danger-fill fx-btn-sm">Закрыть</button>
          <button type="button" onClick={() => setCloseOpen(false)} className="fx-btn fx-btn-sm">Отмена</button>
        </form>
      )}

      {askOpen && (
        <div className="flex gap-2">
          <input autoFocus aria-label="Вопрос проектировщику" value={askText} onChange={(e) => setAskText(e.target.value)} placeholder="Текст вопроса проектировщику…" className="fx-input h-7 flex-1" onKeyDown={(e) => { if (e.key === 'Enter' && askText.trim() && busyAction === null) e.currentTarget.nextElementSibling instanceof HTMLButtonElement && e.currentTarget.nextElementSibling.click(); }} />
          <button type="button" disabled={!askText.trim() || busyAction !== null} onClick={async () => { if (await postJson(`/api/portal/requests/${data.id}/ask`, { text: askText.trim() }, 'ask')) { setAskText(''); setAskOpen(false); } }} className="fx-btn fx-btn-primary fx-btn-sm">Отправить</button>
        </div>
      )}

      <div className="-mx-4">
        <RequestTabs
          label="Разделы заявки"
          value={tab}
          onChange={(id: 'positions' | 'versions' | 'journal') => setTab(id)}
          tabs={[
            { id: 'positions' as const, label: 'Позиции', count: data.positions.length },
            { id: 'versions' as const, label: 'Версии', count: data.resultVersions.length },
            { id: 'journal' as const, label: 'Журнал', count: data.events.length },
          ]}
        />
      </div>

      {tab === 'positions' && (
        <PositionsTable positions={data.positions} busyId={busyAction} readOnly={readOnly}
          onTake={(pid) => void postJson(`/api/portal/positions/${pid}/take`, {}, pid)}
          onVerify={(pid) => void postJson(`/api/portal/positions/${pid}/decide`, { decision: 'verified' }, pid)}
          onOpenDecision={(pos, mode) => setDialog({ pos, mode })} />
      )}
      {tab === 'versions' && (
        <ResultVersions versions={data.resultVersions} positions={data.positions} approvedVersion={data.approvedVersion}
          canPublish={data.allowed.includes('publish')} readOnly={readOnly} busy={busyAction === 'publish'}
          onPublish={async (note) => { await postJson(`/api/portal/requests/${data.id}/publish`, note ? { note } : {}, 'publish'); }} />
      )}
      {tab === 'journal' && (
        <div className="space-y-1 text-xs">
          {data.events.length === 0 && <div className="fx-empty py-8"><div className="fx-empty-title">Событий пока нет</div></div>}
          {data.events.map((ev, idx) => { const t = new Date(ev.at || ev.createdAt || ''); return <div key={ev.id ?? idx} className="flex gap-3 border-b border-[var(--flux-line)] px-1 py-1.5"><span className="w-32 shrink-0 tabular-nums text-[var(--flux-text-muted)]">{Number.isNaN(t.getTime()) ? '' : t.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span><span><b>{ev.actorName || 'Система'}</b> · {ev.summary || ev.type}</span></div>; })}
        </div>
      )}

      {dialog && (
        <DecisionDialog open={Boolean(dialog)} mode={dialog.mode} positionLabel={dialog.pos.systemTag} busy={busyAction === dialog.pos.id}
          onClose={() => setDialog(null)}
          onSubmit={async (payload: DecisionPayload) => { if (await postJson(`/api/portal/positions/${dialog.pos.id}/decide`, payload as unknown as Record<string, unknown>, dialog.pos.id)) setDialog(null); }} />
      )}
    </div>
  );
};
