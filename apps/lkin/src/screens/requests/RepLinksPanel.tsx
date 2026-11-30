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
    setError(null);
    const res = await fetch(`${apiBase}/rep-links`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ region: region.trim(), orgHint: orgHint.trim() || undefined, expiresInDays }) });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; link?: RepLink; message?: string };
    if (res.ok && data.ok && data.link) { setLinks((prev) => [data.link!, ...prev]); setRegion(''); setOrgHint(''); setShowForm(false); }
    else setError(data.message || 'Не удалось создать ссылку.');
  };

  const handleRevoke = async (link: RepLink) => {
    const res = await fetch(`${apiBase}/rep-links/${encodeURIComponent(link.id)}`, { method: 'DELETE', credentials: 'include' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; link?: RepLink; message?: string };
    if (res.ok && data.ok && data.link) setLinks((prev) => prev.map((x) => (x.id === link.id ? data.link! : x)));
    else setError(data.message || 'Не удалось отозвать ссылку.');
  };

  const handleCopy = async (link: RepLink) => {
    try {
      await navigator.clipboard.writeText(`${portalBaseUrl.replace(/\/+$/, '')}/cabinet/register?rep=${encodeURIComponent(link.token)}`);
      setCopiedId(link.id); setTimeout(() => setCopiedId(null), 1500);
    } catch { setError('Браузер не дал скопировать ссылку: разрешите доступ к буферу обмена.'); }
  };

  const nowMs = Date.now();
  return (
    <section className="border border-[var(--flux-line)] rounded-[var(--flux-radius-md)] bg-[var(--flux-surface)]">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--flux-line)]">
        <div className="flex items-center gap-2"><Link2 className="w-4 h-4 text-[var(--flux-text-muted)]" /><h3 className="text-[13px] font-semibold">Ссылки представителя</h3></div>
        <button type="button" disabled={offline} aria-expanded={showForm} onClick={() => setShowForm((v) => !v)} className="fx-btn fx-btn-primary fx-btn-sm"><Plus className="w-3.5 h-3.5 mr-1" />Новая ссылка</button>
      </div>
      {showForm && (
        <form onSubmit={handleCreate} className="px-4 py-3 border-b border-[var(--flux-line)] grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-end">
          <div className="fx-field"><label htmlFor="rl-region" className="fx-label">Регион *</label><input id="rl-region" autoFocus required value={region} onChange={(e) => setRegion(e.target.value)} className="fx-input h-7" /></div>
          <div className="fx-field"><label htmlFor="rl-org" className="fx-label">Подсказка организации</label><input id="rl-org" value={orgHint} onChange={(e) => setOrgHint(e.target.value)} className="fx-input h-7" /></div>
          <div className="fx-field"><label htmlFor="rl-days" className="fx-label">Действует</label>
            <select id="rl-days" value={expiresInDays} onChange={(e) => setExpiresInDays(Number(e.target.value) as 30 | 90 | 180)} className="fx-input h-7"><option value={30}>30 дней</option><option value={90}>90 дней</option><option value={180}>180 дней</option></select></div>
          <button type="submit" className="fx-btn fx-btn-primary fx-btn-sm h-7">Создать</button>
        </form>
      )}
      {error && <div role="alert" className="px-4 py-2 fx-error">{error}</div>}
      {loading ? (
        <div className="p-4 space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="h-8 rounded bg-[var(--flux-sel)] animate-pulse" />)}</div>
      ) : visibleLinks.length === 0 ? (
        <div className="fx-empty py-8"><div className="fx-empty-title">Ссылок пока нет</div><div className="fx-empty-text">Создайте ссылку и передайте её проектировщику региона.</div></div>
      ) : (
        <table className="fx-table w-full">
          <thead><tr><th>Регион</th><th>Организация</th><th className="w-28">Создана</th><th className="w-28">Действует до</th><th className="w-16 text-right">Исп.</th><th className="w-48 text-right">Действия</th></tr></thead>
          <tbody>
            {visibleLinks.map((link) => {
              const expired = Date.parse(link.expiresAt) < nowMs;
              const dead = Boolean(link.revokedAt) || expired;
              return (
                <tr key={link.id} className={dead ? 'opacity-60' : ''}>
                  <td className="font-medium">{link.region}{link.revokedAt && <span className="fx-badge fx-badge-bad ml-2">отозвана</span>}{!link.revokedAt && expired && <span className="fx-badge ml-2">истекла</span>}</td>
                  <td className="text-[var(--flux-text-muted)]">{link.orgHint || '—'}</td>
                  <td className="tabular-nums text-[var(--flux-text-muted)]">{formatDate(link.createdAt)}</td>
                  <td className="tabular-nums">{formatDate(link.expiresAt)}</td>
                  <td className="text-right tabular-nums">{link.uses}</td>
                  <td className="text-right">
                    <div className="inline-flex gap-1">
                      <button type="button" disabled={dead} onClick={() => void handleCopy(link)} className="fx-btn fx-btn-sm">{copiedId === link.id ? <><Check className="w-3 h-3 mr-1" />Скопировано</> : <><Copy className="w-3 h-3 mr-1" />Скопировать</>}</button>
                      {!link.revokedAt && <button type="button" disabled={offline} onClick={() => void handleRevoke(link)} className="fx-btn fx-btn-danger fx-btn-sm"><Ban className="w-3 h-3 mr-1" />Отозвать</button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
};
