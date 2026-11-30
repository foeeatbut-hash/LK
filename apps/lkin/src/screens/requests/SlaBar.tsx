import React from 'react';
import type { SlaBand, StageState } from '@veza/core';

export interface StaffSlaView {
  stage: 'accept' | 'result';
  state: StageState;
  deadlineUtc: string | null;
  ratio: number;
  band: SlaBand;
  remainingMs?: number;
}

const BAND_COLOR: Record<SlaBand, string> = {
  green: 'bg-[var(--flux-ok)]',
  yellow: 'bg-[var(--flux-warn)]',
  red: 'bg-[var(--flux-bad)]',
};

function fmtDuration(ms: number): string {
  const totalMin = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
}

function fmtMsk(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' }).format(d) + ' МСК';
}

export function SlaBar({ sla }: { sla: StaffSlaView }) {
  const paused = sla.state === 'paused';
  const pct = paused ? 100 : Math.min(100, Math.max(6, Math.round(sla.ratio * 100)));
  const color = paused ? 'bg-[var(--flux-line-strong)]' : (BAND_COLOR[sla.band] ?? 'bg-[var(--flux-line-strong)]');

  let title = 'Срок на паузе';
  if (!paused && sla.deadlineUtc) {
    const diff = sla.remainingMs ?? Date.parse(sla.deadlineUtc) - Date.now();
    const msk = fmtMsk(sla.deadlineUtc);
    title = diff >= 0 ? `осталось ${fmtDuration(diff)} рабочего времени · до ${msk}` : `просрочено на ${fmtDuration(diff)} · срок был ${msk}`;
  }

  return (
    <div className="shrink-0 flex flex-col gap-0.5 w-24" title={title} aria-label={title} data-sla-band={paused ? 'paused' : sla.band}>
      <div className="h-1.5 w-full rounded-full bg-[var(--flux-sel)] overflow-hidden">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[11px] leading-tight text-[var(--flux-text-muted)] truncate tabular-nums">
        {paused ? 'на паузе' : sla.deadlineUtc ? fmtMsk(sla.deadlineUtc) : '—'}
      </span>
    </div>
  );
}
