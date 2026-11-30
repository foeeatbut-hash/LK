import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { RepLinksPanel } from './RepLinksPanel';

export interface PendingAccessApplication {
  userId: string; fullName: string; email: string; phone: string; orgName: string; inn: string; city: string;
  repStaffId: string; repStaffName: string; region: string; status: 'pending' | 'confirmed' | 'rejected'; createdAt: string;
}

export const AccessTab: React.FC<{ currentUserId?: string; isCoordinator?: boolean; apiBase?: string }> = ({ currentUserId, isCoordinator = false, apiBase = '/api/portal' }) => {
  const [apps, setApps] = useState<PendingAccessApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crmById, setCrmById] = useState<Record<string, string>>({});
  const [rejectById, setRejectById] = useState<Record<string, string>>({});

  const loadApps = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${apiBase}/access?status=pending`, { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string; applications?: PendingAccessApplication[] };
      if (res.status === 503 || data.code === 'PORTAL_OFFLINE') { setOffline(true); return; }
      setOffline(false);
      if (!res.ok || !data.ok) throw new Error(data.message || 'Не удалось загрузить анкеты.');
      setApps(Array.isArray(data.applications) ? data.applications : []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка загрузки.'); } finally { setLoading(false); }
  }, [apiBase]);

  useEffect(() => { void loadApps(); }, [loadApps]);

  const confirmApp = async (app: PendingAccessApplication) => {
    const res = await fetch(`${apiBase}/access/${encodeURIComponent(app.userId)}/confirm`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newOrg: { name: app.orgName, city: app.city }, crmId: crmById[app.userId]?.trim() || undefined }),
    });
    if (res.ok) setApps((prev) => prev.filter((a) => a.userId !== app.userId));
    else { const d = (await res.json().catch(() => ({}))) as { message?: string }; setError(d.message || 'Не удалось подтвердить анкету.'); }
  };

  const rejectApp = async (app: PendingAccessApplication) => {
    const reason = rejectById[app.userId]?.trim();
    if (!reason) { setError('Укажите причину отклонения.'); return; }
    const res = await fetch(`${apiBase}/access/${encodeURIComponent(app.userId)}/reject`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }),
    });
    if (res.ok) setApps((prev) => prev.filter((a) => a.userId !== app.userId));
    else { const d = (await res.json().catch(() => ({}))) as { message?: string }; setError(d.message || 'Не удалось отклонить анкету.'); }
  };

  return (
    <div className="p-4 space-y-4 overflow-auto flex-1">
      {offline && <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Нет связи с кабинетом проектировщика.</div>}
      <section className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-slate-500" /><h3 className="text-sm font-semibold">Анкеты на подтверждении ({apps.length})</h3></div>
          <button type="button" onClick={() => void loadApps()} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border dark:border-slate-600"><RefreshCw className="w-3.5 h-3.5" />Обновить</button>
        </div>
        {error && <div className="px-4 py-2 text-xs text-red-600">{error}</div>}
        {loading ? <div className="p-4 text-xs text-slate-500">Загрузка…</div> : apps.length === 0 ? <div className="p-4 text-xs text-slate-500">Нет анкет на подтверждении.</div> : (
          <div className="divide-y divide-slate-200 dark:divide-slate-700">
            {apps.map((app) => (
              <div key={app.userId} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold">{app.fullName} · {app.orgName} (ИНН {app.inn || '—'})</div>
                  <div className="text-slate-500">{app.email} · {app.phone} · {app.city} · Регион: {app.region}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input value={crmById[app.userId] ?? ''} onChange={(e) => setCrmById((p) => ({ ...p, [app.userId]: e.target.value }))} placeholder="CRM ID" className="rounded border px-2 py-1 w-28 dark:bg-slate-900 dark:border-slate-700" />
                  <button type="button" disabled={offline} onClick={() => void confirmApp(app)} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium">Подтвердить</button>
                  <input value={rejectById[app.userId] ?? ''} onChange={(e) => setRejectById((p) => ({ ...p, [app.userId]: e.target.value }))} placeholder="Причина отклонения" className="rounded border px-2 py-1 w-40 dark:bg-slate-900 dark:border-slate-700" />
                  <button type="button" disabled={offline} onClick={() => void rejectApp(app)} className="px-2.5 py-1 rounded bg-red-600 text-white font-medium">Отклонить</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <RepLinksPanel currentUserId={currentUserId} isCoordinator={isCoordinator} offline={offline} onOfflineChange={setOffline} apiBase={apiBase} />
    </div>
  );
};
