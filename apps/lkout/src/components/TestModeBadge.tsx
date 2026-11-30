import React, { useEffect, useState } from 'react';
import { loadTestProfiles } from '../api/testProfiles';

/** Небольшая метка «Тестовый режим»: видна, только пока на сервере включены тестовые профили. */
export const TestModeBadge: React.FC = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadTestProfiles().then((list) => alive && setOn(list.length > 0));
    return () => {
      alive = false;
    };
  }, []);
  if (!on) return null;
  return (
    <span
      title="Включены встроенные тестовые профили. На боевом сервере этот режим выключен."
      className="inline-flex items-center h-5 px-1.5 text-[11px] font-medium rounded bg-[var(--amber-soft)] text-[var(--amber-text)] border border-[var(--line)] whitespace-nowrap shrink-0"
    >
      Тестовый режим
    </span>
  );
};
