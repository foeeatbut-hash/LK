/**
 * Порядковые номера: область счётчика, выдача следующего, проверка ручного номера,
 * пропуски, резервы, повторное использование номеров удалённых.
 * Чистые функции: атомарность выдачи обеспечивает сервер (docs/lkin/tagging.md, 12.4).
 */
import type { GapPolicy, Issue, SeqSegment } from './types';
import { seqMax, seqStart, seqText } from './scheme';

export interface CounterState {
  /** Занятые номера области */
  used: number[];
  reserved?: Array<{ from: number; to: number; owner?: string }>;
  /** Номера удалённых позиций */
  retired?: Array<{ n: number; at: string }>;
  /** Высшая выданная отметка: номер ниже неё без позиции — дыра, а не «свободно» */
  floor?: number;
}

export interface AllocPolicy { gaps: GapPolicy; reuse: string }

export type Alloc = { ok: true; n: number; text: string } | { ok: false; reason: 'exhausted'; message: string };

export function counterScopeKey(schemeCode: string, seg: SeqSegment, values: Record<string, string>): string {
  return [schemeCode, seg.key, ...(seg.scopeBy || []).map((k) => `${k}=${values[k] ?? ''}`)].join('|');
}

export function reuseAllowed(reuse: string, retiredAt: string, now: string): boolean {
  if (reuse === 'always') return true;
  const m = /^afterDays:(\d+)$/.exec(reuse || '');
  if (!m) return false;
  const days = (Date.parse(now) - Date.parse(retiredAt)) / 86400000;
  return Number.isFinite(days) && days >= Number(m[1]);
}

function blockedSet(state: CounterState, policy: AllocPolicy, now: string): Set<number> {
  const s = new Set<number>(state.used);
  for (const r of state.retired || []) if (!reuseAllowed(policy.reuse, r.at, now)) s.add(r.n);
  return s;
}

const reservedBy = (state: CounterState, n: number, owner?: string) =>
  (state.reserved || []).find((r) => n >= r.from && n <= r.to && r.owner !== owner);

/** Следующий номер области по политике */
export function allocateSeq(seg: SeqSegment, state: CounterState, policy: AllocPolicy, opts: { values?: Record<string, string>; now?: string; owner?: string } = {}): Alloc {
  const now = opts.now || new Date().toISOString();
  const start = seqStart(seg, opts.values);
  const step = seg.step ?? 1;
  const max = seqMax(seg);
  const blocked = blockedSet(state, policy, now);
  let n: number;
  if (policy.gaps === 'fill' || !blocked.size && state.floor === undefined) {
    n = start;
  } else {
    const hi = Math.max(...blocked, state.floor ?? -Infinity);
    n = hi === -Infinity ? start : Math.max(start, hi + step);
  }
  while (n <= max && (blocked.has(n) || reservedBy(state, n, opts.owner))) n += step;
  if (n > max) return { ok: false, reason: 'exhausted', message: `Диапазон номеров исчерпан (до ${max})` };
  return { ok: true, n, text: seqText(seg, n) };
}

/** Выдать несколько номеров подряд (массовое создание) */
export function allocateMany(seg: SeqSegment, state: CounterState, policy: AllocPolicy, count: number, opts: { values?: Record<string, string>; now?: string; owner?: string } = {}): Alloc[] {
  const st: CounterState = { ...state, used: [...state.used] };
  const out: Alloc[] = [];
  for (let i = 0; i < count; i++) {
    const a = allocateSeq(seg, st, policy, opts);
    out.push(a);
    if (!a.ok) break;
    st.used.push(a.n);
  }
  return out;
}

/** Проверка номера, введённого вручную */
export function checkManualSeq(seg: SeqSegment, state: CounterState, policy: AllocPolicy, n: number, opts: { values?: Record<string, string>; now?: string; owner?: string; selfN?: number } = {}): Issue[] {
  const out: Issue[] = [];
  const e = (code: string, message: string, hint?: string): Issue => ({ code, severity: 'error', segment: seg.key, message, hint });
  const now = opts.now || new Date().toISOString();
  if (n > seqMax(seg) || n < (seg.min ?? 0)) out.push(e('seq-range', `Номер ${n} вне диапазона`));
  const others = { ...state, used: state.used.filter((u) => u !== opts.selfN) };
  const next = allocateSeq(seg, others, policy, opts);
  const hint = next.ok ? `Следующий свободный: ${next.text}` : undefined;
  if (others.used.includes(n)) out.push(e('seq-used', `Номер ${seqText(seg, n)} уже занят`, hint));
  const ret = (state.retired || []).find((r) => r.n === n);
  if (ret && !reuseAllowed(policy.reuse, ret.at, now)) out.push(e('seq-retired', `Номер ${seqText(seg, n)} принадлежал удалённой позиции и не используется повторно`, hint));
  const res = reservedBy(state, n, opts.owner);
  if (res) out.push(e('seq-reserved', `Номер ${seqText(seg, n)} зарезервирован${res.owner ? ` за ${res.owner}` : ''}`, hint));
  if (policy.gaps === 'forbid' && next.ok && n > next.n && !out.length) out.push(e('seq-gap', `Политика запрещает пропуски: допустим номер ${next.text}`, hint));
  const step = seg.step ?? 1;
  if (step > 1 && (n - seqStart(seg, opts.values)) % step !== 0) out.push({ code: 'seq-step', severity: 'warning', segment: seg.key, message: `Номер ${n} не попадает в шаг ${step}` });
  return out;
}

/** Пропущенные номера между наименьшим и наибольшим занятыми */
export function seqGaps(seg: SeqSegment, used: number[]): number[] {
  if (!used.length) return [];
  const set = new Set(used);
  const step = seg.step ?? 1;
  const lo = Math.min(...used), hi = Math.max(...used);
  const out: number[] = [];
  for (let n = lo; n <= hi; n += step) if (!set.has(n)) out.push(n);
  return out;
}

/** Состояние счётчика по существующим позициям области (для первой выдачи) */
export function stateFromUsed(used: number[], extra: Partial<CounterState> = {}): CounterState {
  return { used: [...new Set(used)].sort((a, b) => a - b), ...extra };
}
