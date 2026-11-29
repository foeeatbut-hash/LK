import React, { useState } from 'react';
import { POSITION_LABELS, type PositionStatus, type VerificationDecision } from '@veza/core';
import type { DecisionDiffItem, DecisionMode } from './DecisionDialog';

export interface StaffPositionDecisionView {
  decision: 'verified' | 'corrected' | 'rejected';
  variant?: unknown; diff?: DecisionDiffItem[]; reason?: string; whatToDo?: string; decidedByName?: string; decidedAt?: string;
}

export interface StaffPositionItem {
  id: string; systemTag: string; kind: string; model?: string; execution?: string; qty?: number; unit?: string;
  status: PositionStatus; allowed: string[];
  params?: Array<{ key: string; value: string | number; unit?: string }>;
  operatingPoint?: { airflowM3h?: number; pressurePa?: number };
  verificationDecision?: VerificationDecision; staffDecision?: StaffPositionDecisionView; catalogUrl?: string;
}

export interface PositionsTableProps {
  positions: StaffPositionItem[]; busyId?: string | null; readOnly?: boolean;
  onTake: (positionId: string) => void; onVerify: (positionId: string) => void;
  onOpenDecision: (pos: StaffPositionItem, mode: DecisionMode) => void;
}

export const PositionsTable: React.FC<PositionsTableProps> = ({ positions, busyId = null, readOnly = false, onTake, onVerify, onOpenDecision }) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (positions.length === 0) return <p className="py-6 text-center text-sm text-neutral-500">В заявке нет позиций.</p>;

  return (
    <div className="overflow-x-auto rounded border border-neutral-200 dark:border-neutral-700">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="bg-neutral-50 text-neutral-600 dark:bg-neutral-800/70 dark:text-neutral-300">
          <tr><th className="p-2">№</th><th className="p-2">Требование</th><th className="p-2">Подбор</th><th className="p-2">Статус</th><th className="p-2">Почему на проверке</th><th className="p-2 text-right">Решение</th></tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
          {positions.map((pos) => {
            const open = expandedId === pos.id;
            const busy = busyId === pos.id;
            const canTake = !readOnly && pos.allowed.includes('take');
            const canDecide = !readOnly && pos.allowed.includes('decide');
            const reasons = pos.verificationDecision?.reasons ?? [];
            return (
              <React.Fragment key={pos.id}>
                <tr className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40">
                  <td className="p-2 font-medium"><button type="button" onClick={() => setExpandedId(open ? null : pos.id)} className="mr-1 text-neutral-500">{open ? '▾' : '▸'}</button>{pos.systemTag}</td>
                  <td className="p-2"><div>{pos.kind}{pos.execution ? ` · ${pos.execution}` : ''}</div><div className="text-neutral-500">{pos.operatingPoint?.airflowM3h !== undefined ? `${pos.operatingPoint.airflowM3h} м³/ч` : ''}{pos.operatingPoint?.pressurePa !== undefined ? ` · ${pos.operatingPoint.pressurePa} Па` : ''}</div></td>
                  <td className="p-2">{pos.model || '—'}</td>
                  <td className="p-2">{POSITION_LABELS[pos.status] ?? pos.status}</td>
                  <td className="p-2">{reasons.length > 0 ? reasons.map((r) => r.text).join('; ') : '—'}</td>
                  <td className="p-2 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      {canTake && <button type="button" disabled={busy} onClick={() => onTake(pos.id)} className="rounded border px-2 py-1 dark:border-neutral-600">Взять</button>}
                      {canDecide && (
                        <>
                          <button type="button" disabled={busy} onClick={() => onVerify(pos.id)} className="rounded bg-emerald-600 px-2 py-1 text-white">Проверено</button>
                          <button type="button" disabled={busy} onClick={() => onOpenDecision(pos, 'corrected')} className="rounded bg-amber-600 px-2 py-1 text-white">Исправить</button>
                          <button type="button" disabled={busy} onClick={() => onOpenDecision(pos, 'rejected')} className="rounded bg-red-600 px-2 py-1 text-white">Отклонить</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                {open && (
                  <tr className="bg-neutral-50/50 dark:bg-neutral-900/50">
                    <td colSpan={6} className="space-y-2 p-3 text-xs">
                      <div className="flex flex-wrap gap-4">{(pos.params ?? []).map((p, idx) => <span key={idx}><b>{p.key}:</b> {String(p.value)} {p.unit ?? ''}</span>)}</div>
                      {pos.staffDecision && <div className="rounded border border-neutral-200 p-2 dark:border-neutral-700"><div><b>Решение:</b> {pos.staffDecision.decision}</div>{pos.staffDecision.reason && <div><b>Причина:</b> {pos.staffDecision.reason}</div>}</div>}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
