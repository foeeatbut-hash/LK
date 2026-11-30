import React, { useState } from 'react';
import { diffVersions, type ResultPosition, type ResultVersion } from '@veza/core';
import type { StaffPositionItem } from './PositionsTable';

const RES_LABEL: Record<ResultPosition['status'], string> = { verified: 'Проверено', corrected: 'Исправлено', rejected: 'Отклонено', waiting: 'Ожидает решения' };

export interface ResultVersionsProps {
  versions: ResultVersion[]; positions: StaffPositionItem[]; approvedVersion?: number;
  canPublish: boolean; readOnly?: boolean; busy?: boolean; onPublish: (note?: string) => Promise<void> | void;
}

export const ResultVersions: React.FC<ResultVersionsProps> = ({ versions, positions, approvedVersion, canPublish, readOnly = false, busy = false, onPublish }) => {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [note, setNote] = useState('');
  const [compareN, setCompareN] = useState<number | null>(null);
  const previewRows = positions.map((p) => ({
    id: p.id, tag: p.systemTag,
    status: (p.status === 'verified' || p.status === 'corrected' || p.status === 'rejected' ? p.status : 'waiting') as ResultPosition['status'],
  }));

  return (
    <div className="space-y-3 text-xs">
      {canPublish && !readOnly && (
        <div className="flex items-center justify-between rounded border border-neutral-200 p-2.5 dark:border-neutral-700">
          <span>Сформировать и отправить проектировщику новую версию результата.</span>
          <button type="button" disabled={busy} onClick={() => setPreviewOpen((v) => !v)} className="rounded bg-blue-600 px-3 py-1.5 font-medium text-white disabled:opacity-50">Опубликовать результат</button>
        </div>
      )}
      {previewOpen && (
        <div className="space-y-2 rounded border border-blue-300 bg-blue-50/40 p-3 dark:border-blue-800 dark:bg-blue-950/30">
          <div className="font-semibold">Предпросмотр: Изм. {versions.length + 1}</div>
          <ul className="space-y-1">{previewRows.map((r) => <li key={r.id} className="flex justify-between"><span>{r.tag}</span><span>{RES_LABEL[r.status]}</span></li>)}</ul>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Комментарий к версии" className="w-full rounded border px-2 py-1 dark:border-neutral-700 dark:bg-neutral-900" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPreviewOpen(false)} className="rounded border px-2.5 py-1 dark:border-neutral-700">Отмена</button>
            <button type="button" disabled={busy} onClick={async () => { await onPublish(note.trim() || undefined); setNote(''); setPreviewOpen(false); }} className="rounded bg-blue-600 px-2.5 py-1 font-medium text-white">Подтвердить</button>
          </div>
        </div>
      )}
      {versions.length === 0 ? <p className="py-4 text-center text-neutral-500">Результаты ещё не публиковались.</p> : (
        <div className="space-y-2">
          {[...versions].reverse().map((v) => {
            const prev = versions.find((item) => item.n === v.n - 1) ?? null;
            const diffs = prev && compareN === v.n ? diffVersions(prev, v) : null;
            return (
              <div key={v.n} className="rounded border border-neutral-200 p-2.5 dark:border-neutral-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold">Изм. {v.n} · {new Date(v.createdAt).toLocaleString('ru-RU')} · {v.createdBy}{approvedVersion === v.n && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">Принято</span>}</div>
                  {prev && <button type="button" onClick={() => setCompareN(compareN === v.n ? null : v.n)} className="text-blue-600 hover:underline">{compareN === v.n ? 'Скрыть' : `Сравнить с Изм. ${prev.n}`}</button>}
                </div>
                {v.note && <p className="mt-1 text-neutral-600 dark:text-neutral-300">{v.note}</p>}
                {diffs && <div className="mt-2 rounded bg-neutral-50 p-2 dark:bg-neutral-800/60">{diffs.length === 0 ? 'Изменений нет.' : diffs.map((d) => `${d.positionId}: ${d.change}`).join('; ')}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
