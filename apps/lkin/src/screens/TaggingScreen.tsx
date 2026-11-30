/**
 * Тегирование: правила присвоения тегов проекта. Схемы, справочники, стенд проверки,
 * изменения при смене версии, передача между проектами. Описание — docs/lkin/tagging.md.
 */
import React from 'react';
import { Btn, Empty, SectionHead, Tabs } from '../components/ui';
import { useStore } from '../store/store';
import { useTaggingStore } from '../store/taggingStore';
import { can } from '../lib/permissions';
import { useWindowTitle } from '../lib/paneTitle';
import '../tagging/tagging.css';
import { OverviewTab, type TabId } from '../components/tagging/OverviewTab';
import { SchemeBuilder } from '../components/tagging/SchemeBuilder';
import { DictionariesTab } from '../components/tagging/DictionariesTab';
import { StandTab } from '../components/tagging/StandTab';
import { ChangesTab } from '../components/tagging/ChangesTab';
import { TransferTab } from '../components/tagging/TransferTab';

export default function TaggingScreen() {
  const project = useStore((s) => s.activeProject) as { id?: string; name?: string } | null;
  const user = useStore((s) => s.user);
  const { overview, loading, error, load, reload } = useTaggingStore();
  const [tab, setTab] = React.useState<TabId>('overview');
  const [schemeId, setSchemeId] = React.useState('');
  useWindowTitle(project?.name ? `Тегирование — ${project.name}` : 'Тегирование');
  const projectId = project?.id || '';

  React.useEffect(() => { if (projectId) void load(projectId); }, [projectId, load]);

  const perms = {
    scheme: can(user as never, 'tagging.scheme'), publish: can(user as never, 'tagging.publish'),
    edit: can(user as never, 'tagging.edit'), override: can(user as never, 'tagging.override'), migrate: can(user as never, 'tagging.migrate'),
  };
  const goto = (t: TabId, id?: string) => { if (id) setSchemeId(id); setTab(t); };

  if (!projectId) return <div className="fx-page tg-root"><SectionHead title="Тегирование" /><div className="p-4"><Empty title="Проект не выбран" text="Правила тегов ведутся по проектам: выберите проект в переключателе слева вверху." /></div></div>;
  if (!can(user as never, 'tagging.view')) return <div className="fx-page tg-root"><SectionHead title="Тегирование" /><div className="p-4"><Empty title="Нет доступа" text="Раздел открывается по праву «Просмотр правил тегов»: попросите руководителя выдать его." /></div></div>;

  const tabs = [
    { value: 'overview' as TabId, label: 'Обзор' }, { value: 'schemes' as TabId, label: 'Схемы', count: overview?.schemes.filter((s) => !s.archived).length },
    { value: 'dicts' as TabId, label: 'Справочники', count: overview?.dictionaries.length }, { value: 'stand' as TabId, label: 'Стенд', count: overview?.counts.items },
    { value: 'changes' as TabId, label: 'Изменения' }, { value: 'transfer' as TabId, label: 'Передача' },
  ];

  return (
    <div className="fx-page tg-root">
      <SectionHead title="Тегирование" count={overview ? `${overview.schemes.filter((s) => !s.archived).length} схем` : ''}>
        <Tabs<TabId> label="Разделы" value={tab} onChange={setTab} tabs={tabs} />
      </SectionHead>
      {loading && !overview && <div className="p-4">{Array.from({ length: 6 }, (_, n) => <div key={n} className="tg-skeleton" />)}</div>}
      {error && !overview && <div className="p-4"><div className="tg-issue" data-sev="error">{error}<Btn size="sm" className="ml-2" onClick={() => load(projectId)}>Повторить</Btn></div></div>}
      {overview && (
        <div className="flex flex-col flex-1 min-h-0">
          {tab === 'overview' && <div className="fx-page-body"><OverviewTab projectId={projectId} overview={overview} perms={perms} goto={goto} onChanged={reload} /></div>}
          {tab === 'schemes' && <SchemeBuilder projectId={projectId} schemes={overview.schemes} perms={perms} initialId={schemeId} onChanged={() => { void reload(); void useTaggingStore.getState().reloadDicts(); }} />}
          {tab === 'dicts' && <DictionariesTab projectId={projectId} overview={overview} perms={perms} onChanged={reload} />}
          {tab === 'stand' && <StandTab projectId={projectId} overview={overview} perms={perms} onChanged={reload} />}
          {tab === 'changes' && <ChangesTab projectId={projectId} overview={overview} perms={perms} onChanged={reload} />}
          {tab === 'transfer' && <div className="fx-page-body"><TransferTab projectId={projectId} overview={overview} canEdit={perms.scheme} onChanged={reload} /></div>}
        </div>
      )}
    </div>
  );
}
