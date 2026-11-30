import React from 'react';
import { useTestProfiles } from '../../services/testProfiles';

/** Небольшая постоянная метка «Тестовый режим»: видна, только пока на сервере включены тестовые профили. */
export default function TestModeMark({ className = '' }: { className?: string }) {
  const profiles = useTestProfiles();
  if (!profiles.length) return null;
  return (
    <span
      title="Включены встроенные тестовые профили. На боевом сервере этот режим выключен."
      className={`inline-flex items-center h-5 px-1.5 rounded-sm text-2xs font-semibold whitespace-nowrap shrink-0 bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/25 ${className}`}
    >
      Тестовый режим
    </span>
  );
}
