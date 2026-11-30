import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Check, Copy, Link2, Plus } from 'lucide-react';

export interface RepLink {
  id: string; token: string; staffId: string; staffName: string; region: string;
  orgHint?: string; createdAt: string; expiresAt: string; revokedAt?: string; uses: number;
}
export interface RepLinksPanelProps { currentUserId?: string; isCoordinator?: boolean; offline?: boolean; portalBaseUrl?: string; onOfflineChange?: (offline: boolean) => void; apiBase?: string }
const formatDate = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('ru-RU'); };

export const RepLinksPanel: React.FC<RepLinksPanelProps> = ({ currentUserId, isCoordinator = false, offline = false, portalBaseUrl = typeof window !== 'undefined' ? window.location.origin : '', onOfflineChange, apiBase = '/api/portal' }) => {
  const [links, setLinks] = useState<RepLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [region, setRegion] = useState('');
  const [orgHint, setOrgHint] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<30 | 90 | 180>(90);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${apiBase}/rep-links`, { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string; links?: RepLink[] };
      if (res.status === 503 || data.code === 'PORTAL_OFFLINE') { onOfflineChange?.(true); return; }
      onOfflineChange?.(false);
      if (!res.ok || !data.ok) throw new Error(data.message || 'Не удалось загрузить ссылки.');
      setLinks(Array.isArray(data.links) ? data.links : []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка загрузки ссылок.'); } finally { setLoading(false); }
  }, [apiBase, onOfflineChange]);

  useEffect(() => { void loadLinks(); }, [loadLinks]);

  const visibleLinks = useMemo(() => (!isCoordinator && currentUserId ? links.filter((l) => l.staffId === currentUserId) : links), [links, currentUserId, isCoordinator]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (offline || !region.trim()) return;
    const res = await fetch(`${apiBase}/rep-links`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ region: region.trim(), orgHint: orgHint.trim() || undefined, expiresInDays }) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; link?: RepLink; message?: string };
    if (res.ok && data.ok && data.link) { setLinks((prev) => [data.link!, ...prev]); setRegion(''); setOrgHint(''); setShowForm(false); }
    else setError(data.message || 'Не удалось создать ссылку.');
  };

  const handleRevoke = async (link: RepLink) => {
    const res = await fetch(`${apiBase}/rep-links/${encodeURIComponent(link.id)}`, { method: 'DELETE', credentials: 'include' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; link?: RepLink };
    if (res.ok && data.ok && data.link) setLinks((prev) => prev.map((x) => (x.id === link.id ? data.link! : x)));
  };

  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-700">
        <div className="flex items-center gap-2"><Link2 className="w-4 h-4 text-slate-500" /><h3 className="text-sm font-semibold">Ссылки представителя</h3></div>
        <button type="button" disabled={offline} onClick={() => setShowForm((v) => !v)} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white disabled:opacity-50"><Plus className="w-3.5 h-3.5" />Новая ссылка</button>
      </div>
      {showForm && (
        <form onSubmit={handleCreate} className="p-4 border-b border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end text-xs">
          <input required value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Регион *" className="rounded border px-2 py-1.5 dark:bg-slate-900 dark:border-slate-700" />
          <input value={orgHint} onChange={(e) => setOrgHint(e.target.value)} placeholder="Организация" className="rounded border px-2 py-1.5 dark:bg-slate-900 dark:border-slate-700" />
          <select value={expiresInDays} onChange={(e) => setExpiresInDays(Number(e.target.value) as 30 | 90 | 180)} className="rounded border px-2 py-1.5 dark:bg-slate-900 dark:border-slate-700">
            <option value={30}>30 дней</option><option value={90}>90 дней</option><option value={180}>180 дней</option>
          </select>
          <button type="submit" className="px-3 py-1.5 rounded bg-blue-600 text-white font-medium">Создать</button>
        </form>
      )}
      {error && <div className="px-4 py-2 text-xs text-red-600">{error}</div>}
      {loading ? <div className="p-4 text-xs text-slate-500">Загрузка…</div> : visibleLinks.length === 0 ? <div className="p-4 text-xs text-slate-500">Ссылок пока нет.</div> : (
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500"><tr><th className="px-4 py-2">Регион</th><th className="px-3 py-2">Организация</th><th className="px-3 py-2">До</th><th className="px-3 py-2 text-right">Исп.</th><th className="px-4 py-2 text-right">Действия</th></tr></thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
            {visibleLinks.map((link) => (
              <tr key={link.id} className={link.revokedAt ? 'opacity-60' : ''}>
                <td className="px-4 py-2 font-medium">{link.region}{link.revokedAt && <span className="ml-2 text-red-600">Отозвана</span>}</td>
                <td className="px-3 py-2">{link.orgHint || '—'}</td>
                <td className="px-3 py-2">{formatDate(link.expiresAt)}</td>
                <td className="px-3 py-2 text-right">{link.uses}</td>
                <td className="px-4 py-2 text-right space-x-1">
                  <button type="button" disabled={Boolean(link.revokedAt)} onClick={async () => { await navigator.clipboard.writeText(`${portalBaseUrl.replace(/\/+$/, '')}/cabinet/register?rep=${encodeURIComponent(link.token)}`); setCopiedId(link.id); setTimeout(() => setCopiedId(null), 1500); }} className="inline-flex items-center gap-1 px-2 py-1 rounded border dark:border-slate-600">
                    {copiedId === link.id ? <><Check className="w-3 h-3 text-emerald-600" />Скопировано</> : <><Copy className="w-3 h-3" />Копия</>}
                  </button>
                  {!link.revokedAt && <button type="button" disabled={offline} onClick={() => void handleRevoke(link)} className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 text-red-600"><Ban className="w-3 h-3" />Отозвать</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
};
