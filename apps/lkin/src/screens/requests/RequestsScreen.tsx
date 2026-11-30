import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useRealTimeSync } from '../../components/SocketProvider';
import { useAppContext } from '../../store/policyStore';
import { can } from '../../lib/permissions';
import { QueueTab, type EngineerOption, type QueueCard, type QueueFilter } from './QueueTab';
import { MineTab } from './MineTab';
import { AllTab, type AllFilters, type RegistryRequestRow } from './AllTab';
import { AccessTab } from './AccessTab';
import { SummaryTab } from './SummaryTab';
import { RequestCard } from './RequestCard';

type TabId = 'queue' | 'mine' | 'all' | 'access' | 'summary';

export default function RequestsScreen() {
  const { user } = useAppContext();
  const { socket } = useRealTimeSync();
  const canAccess = can(user, 'requests.access');
  const canCoordinate = can(user, 'requests.coordinate');

  const [tab, setTab] = useState<TabId>('queue');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [offlineMsg, setOfflineMsg] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [eqClass, setEqClass] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [queueItems, setQueueItems] = useState<QueueCard[]>([]);
  const [mineItems, setMineItems] = useState<QueueCard[]>([]);
  const [allItems, setAllItems] = useState<RegistryRequestRow[]>([]);
  const [allTotal, setAllTotal] = useState(0);
  const [allFilters, setAllFilters] = useState<AllFilters>({ status: '', org: '', engineer: '', from: '', to: '', q: '', page: 1 });
  const [loading, setLoading] = useState(true);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  // Список для «Назначить…»: инженеры, у которых уже есть заявки, и сам координатор, с числом заявок в работе.
  const engineers = useMemo<EngineerOption[]>(() => {
    const map = new Map<string, EngineerOption>();
    for (const it of [...queueItems, ...mineItems]) {
      if (!it.assignedStaffId) continue;
      const cur = map.get(it.assignedStaffId) ?? { staffId: it.assignedStaffId, name: it.assignedStaffName || it.assignedStaffId, activeCount: 0 };
      cur.activeCount += 1;
      map.set(it.assignedStaffId, cur);
    }
    const meId = String((user as { id?: string } | null)?.id ?? '');
    if (meId && !map.has(meId)) map.set(meId, { staffId: meId, name: String((user as { name?: string } | null)?.name || 'Я'), activeCount: 0 });
    return [...map.values()].sort((a, b) => a.activeCount - b.activeCount || a.name.localeCompare(b.name, 'ru'));
  }, [queueItems, mineItems, user]);

  const postAction = async (url: string, body: unknown) => {
    setActionError(null);
    try {
      const res = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string };
      if (res.status === 503 || data.code === 'PORTAL_OFFLINE') setOfflineMsg(data.message || 'Нет связи с кабинетом проектировщика.');
      else if (!res.ok || data.ok === false) setActionError(data.message || 'Не удалось выполнить действие.');
    } catch { setOfflineMsg('Нет связи с кабинетом проектировщика.'); }
  };

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ filter: tab === 'mine' ? 'mine' : queueFilter });
      if (eqClass) qs.set('class', eqClass);
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      const res = await fetch(`/api/portal/queue?${qs.toString()}`, { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string; items?: QueueCard[] };
      if (res.status === 503 || data.code === 'PORTAL_OFFLINE') { setOfflineMsg(data.message || 'Нет связи с кабинетом проектировщика.'); return; }
      setOfflineMsg(null);
      if (res.ok && Array.isArray(data.items)) {
        if (tab === 'mine') setMineItems(data.items); else setQueueItems(data.items);
      }
    } catch { setOfflineMsg('Нет связи с кабинетом проектировщика.'); } finally { setLoading(false); }
  }, [tab, queueFilter, eqClass, searchQ]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(allFilters.page) });
      if (allFilters.status) qs.set('status', allFilters.status);
      if (allFilters.org) qs.set('org', allFilters.org);
      if (allFilters.engineer) qs.set('engineer', allFilters.engineer);
      if (allFilters.from) qs.set('from', allFilters.from);
      if (allFilters.to) qs.set('to', allFilters.to);
      if (allFilters.q) qs.set('q', allFilters.q);
      const res = await fetch(`/api/portal/requests?${qs.toString()}`, { credentials: 'include' });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string; message?: string; items?: RegistryRequestRow[]; total?: number };
      if (res.status === 503 || data.code === 'PORTAL_OFFLINE') { setOfflineMsg(data.message || 'Нет связи с кабинетом проектировщика.'); return; }
      setOfflineMsg(null);
      if (res.ok && Array.isArray(data.items)) { setAllItems(data.items); setAllTotal(data.total ?? data.items.length); }
    } catch { setOfflineMsg('Нет связи с кабинетом проектировщика.'); } finally { setLoading(false); }
  }, [allFilters]);

  useEffect(() => {
    if (tab === 'queue' || tab === 'mine') void loadQueue();
    else if (tab === 'all') void loadAll();
  }, [tab, loadQueue, loadAll]);

  useEffect(() => {
    if (!socket) return;
    const onChanged = (payload: { requestId?: string; kind?: string }) => {
      if (payload?.kind === 'request.submitted' && payload.requestId) {
        setNewIds((prev) => new Set(prev).add(payload.requestId!));
      }
      if (tab === 'queue' || tab === 'mine') void loadQueue();
      else if (tab === 'all') void loadAll();
    };
    socket.on('portal:changed', onChanged);
    return () => { socket.off('portal:changed', onChanged); };
  }, [socket, tab, loadQueue, loadAll]);

  const openCard = (id: string) => {
    setNewIds((prev) => { const next = new Set(prev); next.delete(id); return next; });
    setSelectedId(id);
  };

  const handleAccept = async (id: string) => {
    await postAction(`/api/portal/requests/${encodeURIComponent(id)}/accept`, {});
    await loadQueue();
  };

  const handleAssign = async (id: string, staff: EngineerOption) => {
    await postAction(`/api/portal/requests/${encodeURIComponent(id)}/assign`, { staffId: staff.staffId, name: staff.name });
    await loadQueue();
  };

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'queue', label: 'Очередь' },
    { id: 'mine', label: 'Мои' },
    { id: 'all', label: 'Все заявки' },
    ...(canAccess ? [{ id: 'access' as const, label: 'Доступ' }] : []),
    ...(canCoordinate ? [{ id: 'summary' as const, label: 'Сводка' }] : []),
  ];

  return (
    <div className="flex flex-col h-full bg-[var(--flux-surface)] text-[var(--flux-text)]">
      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-[var(--flux-line)]">
        <div className="flex items-center gap-1" role="tablist" aria-label="Разделы заявок">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id && !selectedId} onClick={() => { setSelectedId(null); setTab(t.id); }} className={`fx-btn fx-btn-sm ${tab === t.id && !selectedId ? 'fx-btn-primary' : ''}`}>{t.label}</button>
          ))}
        </div>
        <button type="button" onClick={() => (tab === 'all' ? void loadAll() : void loadQueue())} className="fx-btn fx-btn-sm"><RefreshCw className="w-3.5 h-3.5 mr-1" />Обновить</button>
      </div>

      {offlineMsg && (
        <div className="flex items-center gap-2 px-4 py-2 text-xs bg-[var(--flux-sel)] text-[var(--flux-text)] border-b border-[var(--flux-line)]">
          <WifiOff className="w-3.5 h-3.5 shrink-0 text-[var(--flux-warn)]" /><span>{offlineMsg}</span>
        </div>
      )}

      {actionError && (
        <div role="alert" className="flex items-center justify-between gap-2 px-4 py-2 text-xs bg-[var(--flux-bad-soft)] text-[var(--flux-bad-text)] border-b border-[var(--flux-line)]">
          <span>{actionError}</span>
          <button type="button" className="fx-btn fx-btn-sm" onClick={() => setActionError(null)}>Закрыть</button>
        </div>
      )}

      {selectedId ? (
        <RequestCard requestId={selectedId} onBack={() => setSelectedId(null)} />
      ) : tab === 'queue' ? (
        <QueueTab items={queueItems} loading={loading} offline={Boolean(offlineMsg)} filter={queueFilter} onFilterChange={setQueueFilter} eqClass={eqClass} onClassChange={setEqClass} query={searchQ} onQueryChange={setSearchQ} canCoordinate={canCoordinate} engineers={engineers} newIds={newIds} onOpen={openCard} onAccept={handleAccept} onAssign={handleAssign} />
      ) : tab === 'mine' ? (
        <MineTab items={mineItems} loading={loading} offline={Boolean(offlineMsg)} eqClass={eqClass} onClassChange={setEqClass} query={searchQ} onQueryChange={setSearchQ} canCoordinate={canCoordinate} engineers={engineers} newIds={newIds} onOpen={openCard} onAccept={handleAccept} onAssign={handleAssign} />
      ) : tab === 'all' ? (
        <AllTab items={allItems} total={allTotal} pageSize={25} loading={loading} filters={allFilters} onFiltersChange={(p) => setAllFilters((prev) => ({ ...prev, ...p }))} onOpen={openCard} />
      ) : tab === 'access' ? (
        <AccessTab currentUserId={(user as any)?.id} isCoordinator={canCoordinate} />
      ) : (
        <SummaryTab />
      )}
    </div>
  );
}
