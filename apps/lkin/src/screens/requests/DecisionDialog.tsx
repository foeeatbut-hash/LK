import React, { useEffect, useState } from 'react';

export interface DecisionDiffItem { field: string; was: string; now: string }
export type DecisionMode = 'corrected' | 'rejected';
export interface DecisionPayload { decision: DecisionMode; variant?: unknown; diff?: DecisionDiffItem[]; reason: string; whatToDo?: string }

export interface DecisionDialogProps {
  open: boolean; mode: DecisionMode; positionLabel: string;
  initialVariant?: unknown; initialDiff?: DecisionDiffItem[]; busy?: boolean;
  onOpenSelection?: () => void; onClose: () => void; onSubmit: (payload: DecisionPayload) => Promise<void> | void;
}

export const DecisionDialog: React.FC<DecisionDialogProps> = ({ open, mode, positionLabel, initialVariant, initialDiff, busy = false, onOpenSelection, onClose, onSubmit }) => {
  const [reason, setReason] = useState('');
  const [whatToDo, setWhatToDo] = useState('');
  const [diffField, setDiffField] = useState('');
  const [diffWas, setDiffWas] = useState('');
  const [diffNow, setDiffNow] = useState('');
  const [errors, setErrors] = useState<{ reason?: string; whatToDo?: string; diff?: string }>({});

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);
  useEffect(() => { if (open) { setReason(''); setWhatToDo(''); setDiffField(''); setDiffWas(''); setDiffNow(''); setErrors({}); } }, [open, mode, positionLabel]);
  if (!open) return null;
  const hasPresetDiff = Array.isArray(initialDiff) && initialDiff.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: { reason?: string; whatToDo?: string; diff?: string } = {};
    const trimmedReason = reason.trim();
    const trimmedWhat = whatToDo.trim();
    if (!trimmedReason) nextErr.reason = 'Укажите причину решения.';
    else if (trimmedReason.length > 1000) nextErr.reason = 'Причина не должна превышать 1000 знаков.';
    let diff: DecisionDiffItem[] | undefined = hasPresetDiff ? initialDiff : undefined;
    if (mode === 'corrected' && !hasPresetDiff) {
      if (!diffField.trim() || !diffNow.trim()) nextErr.diff = 'Укажите изменённый параметр и новое значение.';
      else diff = [{ field: diffField.trim(), was: diffWas.trim() || '—', now: diffNow.trim() }];
    }
    if (mode === 'rejected' && !trimmedWhat) nextErr.whatToDo = 'Укажите, что сделать проектировщику.';
    setErrors(nextErr);
    if (Object.keys(nextErr).length > 0) return;
    await onSubmit({ decision: mode, ...(mode === 'corrected' ? { variant: initialVariant, diff } : {}), reason: trimmedReason, ...(mode === 'rejected' ? { whatToDo: trimmedWhat } : {}) });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
      <form onSubmit={handleSubmit} className="w-full max-w-lg rounded-lg border border-neutral-300 bg-white p-4 shadow-xl dark:border-neutral-700 dark:bg-neutral-900">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold">{mode === 'corrected' ? `Исправить позицию ${positionLabel}` : `Отклонить позицию ${positionLabel}`}</h3>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="text-sm text-neutral-500">✕</button>
        </div>
        {mode === 'corrected' && (
          <div className="mb-3 space-y-2 rounded border border-neutral-200 p-2.5 text-sm dark:border-neutral-700">
            <div className="flex items-center justify-between">
              <span className="font-medium">Изменения варианта</span>
              {onOpenSelection && <button type="button" onClick={onOpenSelection} className="text-xs text-blue-600 hover:underline">Открыть «Подбор»</button>}
            </div>
            {hasPresetDiff ? (
              <ul className="space-y-1 text-xs">{initialDiff!.map((d, i) => <li key={i}>{d.field}: <span className="line-through opacity-70">{d.was}</span> → <b>{d.now}</b></li>)}</ul>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <input value={diffField} onChange={(e) => setDiffField(e.target.value)} placeholder="Параметр" className="rounded border px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-800" />
                <input value={diffWas} onChange={(e) => setDiffWas(e.target.value)} placeholder="Было" className="rounded border px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-800" />
                <input value={diffNow} onChange={(e) => setDiffNow(e.target.value)} placeholder="Стало *" className="rounded border px-2 py-1 text-xs dark:border-neutral-700 dark:bg-neutral-800" />
              </div>
            )}
            {errors.diff && <p className="text-xs text-red-600">{errors.diff}</p>}
          </div>
        )}
        <div className="mb-3">
          <label className="mb-1 block text-xs font-medium">Причина * ({reason.length}/1000)</label>
          <textarea autoFocus rows={3} maxLength={1050} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded border border-neutral-300 p-2 text-sm dark:border-neutral-700 dark:bg-neutral-800" />
          {errors.reason && <p className="mt-1 text-xs text-red-600">{errors.reason}</p>}
        </div>
        {mode === 'rejected' && (
          <div className="mb-3">
            <label className="mb-1 block text-xs font-medium">Что сделать проектировщику *</label>
            <textarea rows={2} value={whatToDo} onChange={(e) => setWhatToDo(e.target.value)} className="w-full rounded border border-neutral-300 p-2 text-sm dark:border-neutral-700 dark:bg-neutral-800" />
            {errors.whatToDo && <p className="mt-1 text-xs text-red-600">{errors.whatToDo}</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded border px-3 py-1.5 text-sm dark:border-neutral-700">Отмена</button>
          <button type="submit" disabled={busy} className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Сохранение…' : mode === 'corrected' ? 'Сохранить исправление' : 'Отклонить'}</button>
        </div>
      </form>
    </div>
  );
};
