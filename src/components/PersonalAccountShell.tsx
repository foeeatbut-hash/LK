import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Calculator,
  Columns2,
  FilePenLine,
  FolderKanban,
  MessageSquare,
  PanelRight,
  Plus,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type {
  LayoutVariant,
  SplitRatio,
  WorkspaceSection,
} from '../types/hvac';

export interface SectionDefinition {
  id: WorkspaceSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface PersonalAccountShellProps {
  layoutVariant: LayoutVariant;
  splitRatio: SplitRatio;
  leftSection: WorkspaceSection;
  rightSection: WorkspaceSection;
  drawerTab: 'requests' | 'communication';
  draftCount: number;
  totalRequestsCount: number;
  unreadMessages: number;
  onChangeLayoutVariant: (variant: LayoutVariant) => void;
  onChangeSplitRatio: (ratio: SplitRatio) => void;
  onChangeLeftSection: (section: WorkspaceSection) => void;
  onChangeRightSection: (section: WorkspaceSection) => void;
  onSwapPanes: () => void;
  onApplyPreset: (left: WorkspaceSection, right: WorkspaceSection) => void;
  onChangeDrawerTab: (tab: 'requests' | 'communication') => void;
  onBackToPortal: () => void;
  onQuickCreateDraft: () => void;
  renderSection: (section: WorkspaceSection, pane: 'left' | 'right' | 'single' | 'drawer') => React.ReactNode;
}

export const PersonalAccountShell: React.FC<PersonalAccountShellProps> = ({
  layoutVariant,
  splitRatio,
  leftSection,
  rightSection,
  drawerTab,
  draftCount,
  totalRequestsCount,
  unreadMessages,
  onChangeLayoutVariant,
  onChangeSplitRatio,
  onChangeLeftSection,
  onChangeRightSection,
  onSwapPanes,
  onApplyPreset,
  onChangeDrawerTab,
  onBackToPortal,
  onQuickCreateDraft,
  renderSection,
}) => {
  // On mobile viewports (<1024px) in split mode, allow quick switching between Pane 1 & Pane 2
  const [mobileActivePane, setMobileActivePane] = useState<'left' | 'right'>('left');

  const sections: SectionDefinition[] = [
    { id: 'calculations', label: 'Расчёты ОВиК', shortLabel: 'Расчёты', icon: Calculator },
    { id: 'selection', label: 'Программы подбора', shortLabel: 'Подбор', icon: SlidersHorizontal },
    {
      id: 'requests',
      label: 'Заявки и черновики',
      shortLabel: 'Заявки',
      icon: FilePenLine,
      badge: draftCount,
    },
    { id: 'projects', label: 'Проекты', shortLabel: 'Проекты', icon: FolderKanban },
    {
      id: 'communication',
      label: 'Коммуникация',
      shortLabel: 'Чат ВЕЗА',
      icon: MessageSquare,
      badge: unreadMessages,
    },
  ];

  const getSectionLabel = (id: WorkspaceSection) =>
    sections.find((s) => s.id === id)?.label ?? id;

  const gridColsClass =
    splitRatio === '60-40'
      ? 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
      : splitRatio === '40-60'
        ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'
        : 'lg:grid-cols-2';

  const renderPaneTabBar = (
    active: WorkspaceSection,
    onChange: (sec: WorkspaceSection) => void,
    paneLabel: string,
  ) => (
    <div
      role="tablist"
      aria-label={paneLabel}
      className="flex items-center gap-1 overflow-x-auto pane-scroll pb-0.5"
    >
      {sections.map((sec) => {
        const Icon = sec.icon;
        const isActive = active === sec.id;
        return (
          <button
            key={sec.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(sec.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isActive
                ? 'bg-[#007A3D] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0C2419]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{sec.shortLabel}</span>
            {typeof sec.badge === 'number' && sec.badge > 0 && (
              <span
                className={`text-[11px] font-mono-tech ${
                  isActive ? 'text-emerald-100' : 'text-[#007A3D]'
                }`}
              >
                ({sec.badge})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F1F5F3] text-[#102119] flex flex-col">
      {/* Top Workspace Header */}
      <header className="bg-[#0B281B] text-white border-b border-emerald-950 sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: Return to VEZA Portal + Workspace Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Сайт ВЕЗА</span>
            </button>
            <span aria-hidden="true" className="text-slate-600">
              /
            </span>
            <h1 className="text-sm sm:text-base font-bold tracking-tight whitespace-nowrap">
              <span className="sm:hidden">ЛК ОВиК</span>
              <span className="hidden sm:inline">Личный кабинет инженера ОВиК</span>
            </h1>
          </div>

          {/* Right: Engineer identity + primary CTA */}
          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden md:inline text-xs text-slate-300 whitespace-nowrap">
              Дмитрий Волков · ГИП ОВиК
            </span>
            <button
              type="button"
              onClick={onQuickCreateDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#059652] hover:bg-[#007A3D] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Новый черновик</span>
            </button>
          </div>
        </div>
      </header>

      {/* Workspace View Variations & Presets Bar */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Left: 3 Layout Variations Switcher */}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
              Вид кабинета:
            </span>
            <div
              role="group"
              aria-label="Вариации компоновки личного кабинета"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg gap-0.5"
            >
              <button
                type="button"
                aria-pressed={layoutVariant === 'split'}
                onClick={() => onChangeLayoutVariant('split')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  layoutVariant === 'split'
                    ? 'bg-white text-[#0C2419] shadow-xs'
                    : 'text-slate-600 hover:text-[#0C2419]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Двойной экран</span>
              </button>

              <button
                type="button"
                aria-pressed={layoutVariant === 'focus-drawer'}
                onClick={() => onChangeLayoutVariant('focus-drawer')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  layoutVariant === 'focus-drawer'
                    ? 'bg-white text-[#0C2419] shadow-xs'
                    : 'text-slate-600 hover:text-[#0C2419]'
                }`}
              >
                <PanelRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Фокус + Панель</span>
              </button>

              <button
                type="button"
                aria-pressed={layoutVariant === 'single'}
                onClick={() => onChangeLayoutVariant('single')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  layoutVariant === 'single'
                    ? 'bg-white text-[#0C2419] shadow-xs'
                    : 'text-slate-600 hover:text-[#0C2419]'
                }`}
              >
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Один экран</span>
              </button>
            </div>
          </div>

          {/* Right: Contextual Split Controls (Presets, Ratios, Swap) */}
          {layoutVariant === 'split' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="hidden xl:inline text-slate-400">Связки:</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => onApplyPreset('calculations', 'requests')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    leftSection === 'calculations' && rightSection === 'requests'
                      ? 'bg-[#007A3D]/12 text-[#007A3D]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Расчёт + Черновик
                </button>
                <button
                  type="button"
                  onClick={() => onApplyPreset('selection', 'communication')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    leftSection === 'selection' && rightSection === 'communication'
                      ? 'bg-[#007A3D]/12 text-[#007A3D]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Подбор + Чат
                </button>
                <button
                  type="button"
                  onClick={() => onApplyPreset('projects', 'requests')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    leftSection === 'projects' && rightSection === 'requests'
                      ? 'bg-[#007A3D]/12 text-[#007A3D]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Проекты + Заявки
                </button>
              </div>

              <span aria-hidden="true" className="hidden lg:inline text-slate-300">
                |
              </span>

              {/* Split Ratio Toggle (desktop) */}
              <div className="hidden lg:inline-flex items-center p-0.5 bg-slate-100 rounded-md gap-0.5">
                {(['50-50', '60-40', '40-60'] as SplitRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => onChangeSplitRatio(ratio)}
                    className={`px-2 py-1 text-[11px] font-mono-tech font-semibold rounded transition-colors cursor-pointer ${
                      splitRatio === ratio
                        ? 'bg-white text-[#0C2419] shadow-xs'
                        : 'text-slate-500 hover:text-[#0C2419]'
                    }`}
                  >
                    {ratio.replace('-', '/')}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onSwapPanes}
                aria-label="Поменять левое и правое окна местами"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Поменять местами</span>
              </button>
            </div>
          )}

          {layoutVariant === 'single' && (
            <button
              type="button"
              onClick={() => onChangeLayoutVariant('split')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Открыть второй раздел рядом</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Workspace Area */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 lg:px-6 py-5">
        {/* VARIANT 1: Dual-Pane Split Workspace */}
        {layoutVariant === 'split' && (
          <div className="space-y-3">
            {/* Mobile pane toggle (< lg) */}
            <div className="flex lg:hidden items-center p-1 bg-white border border-slate-200 rounded-lg gap-1">
              <button
                type="button"
                onClick={() => setMobileActivePane('left')}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mobileActivePane === 'left'
                    ? 'bg-[#007A3D] text-white'
                    : 'text-slate-600'
                }`}
              >
                Окно 1: {getSectionLabel(leftSection)}
              </button>
              <button
                type="button"
                onClick={() => setMobileActivePane('right')}
                className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mobileActivePane === 'right'
                    ? 'bg-[#007A3D] text-white'
                    : 'text-slate-600'
                }`}
              >
                Окно 2: {getSectionLabel(rightSection)}
              </button>
            </div>

            <div
              data-testid="split-workspace"
              className={`grid grid-cols-1 ${gridColsClass} gap-4 items-start`}
            >
              {/* Left Pane */}
              <section
                aria-label={`Левая панель: ${getSectionLabel(leftSection)}`}
                data-testid="pane-left"
                className={`${
                  mobileActivePane === 'right' ? 'hidden lg:flex' : 'flex'
                } flex-col bg-white border border-slate-200/90 rounded-xl overflow-hidden min-h-[620px]`}
              >
                <div className="px-4 py-3 bg-[#F8FAF9] border-b border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-400">
                      Экран 1 · {getSectionLabel(leftSection)}
                    </span>
                  </div>
                  {renderPaneTabBar(
                    leftSection,
                    onChangeLeftSection,
                    'Выбор раздела для левого окна',
                  )}
                </div>

                <div className="p-4 sm:p-5 flex-1 overflow-y-auto pane-scroll">
                  {renderSection(leftSection, 'left')}
                </div>
              </section>

              {/* Right Pane */}
              <section
                aria-label={`Правая панель: ${getSectionLabel(rightSection)}`}
                data-testid="pane-right"
                className={`${
                  mobileActivePane === 'left' ? 'hidden lg:flex' : 'flex'
                } flex-col bg-white border border-slate-200/90 rounded-xl overflow-hidden min-h-[620px]`}
              >
                <div className="px-4 py-3 bg-[#F8FAF9] border-b border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-400">
                      Экран 2 · {getSectionLabel(rightSection)}
                    </span>
                  </div>
                  {renderPaneTabBar(
                    rightSection,
                    onChangeRightSection,
                    'Выбор раздела для правого окна',
                  )}
                </div>

                <div className="p-4 sm:p-5 flex-1 overflow-y-auto pane-scroll">
                  {renderSection(rightSection, 'right')}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* VARIANT 2: Focus Canvas + Docked Assistant Drawer */}
        {layoutVariant === 'focus-drawer' && (
          <div
            data-testid="focus-drawer-workspace"
            className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)_380px] gap-4 items-start"
          >
            {/* Left Vertical Sidebar */}
            <nav
              aria-label="Разделы личного кабинета"
              className="bg-white border border-slate-200 rounded-xl p-2 flex lg:flex-col gap-1 overflow-x-auto"
            >
              {sections.map((sec) => {
                const Icon = sec.icon;
                const isActive = leftSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => onChangeLeftSection(sec.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#007A3D] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{sec.label}</span>
                    </span>
                    {typeof sec.badge === 'number' && sec.badge > 0 && (
                      <span
                        className={`font-mono-tech text-[11px] ${
                          isActive ? 'text-emerald-100' : 'text-[#007A3D]'
                        }`}
                      >
                        {sec.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Center Focused Section */}
            <section
              aria-label={getSectionLabel(leftSection)}
              className="bg-white border border-slate-200 rounded-xl p-5 min-h-[620px]"
            >
              <div className="pb-4 mb-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-lg font-bold text-[#0C2419]">
                  {getSectionLabel(leftSection)}
                </h2>
                <span className="text-xs text-slate-400">Основное окно</span>
              </div>
              {renderSection(leftSection, 'single')}
            </section>

            {/* Right Docked Assistant Panel */}
            <aside
              aria-label="Закреплённая боковая панель"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[620px] flex flex-col"
            >
              <div className="p-3 bg-[#F8FAF9] border-b border-slate-200 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeDrawerTab('requests')}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    drawerTab === 'requests'
                      ? 'bg-[#007A3D] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Заявки ({totalRequestsCount})
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDrawerTab('communication')}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    drawerTab === 'communication'
                      ? 'bg-[#007A3D] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Чат ВЕЗА {unreadMessages > 0 ? `(${unreadMessages})` : ''}
                </button>
              </div>
              <div className="p-4 flex-1 overflow-y-auto pane-scroll">
                {renderSection(drawerTab, 'drawer')}
              </div>
            </aside>
          </div>
        )}

        {/* VARIANT 3: Single Full-Width Screen with Left Sidebar */}
        {layoutVariant === 'single' && (
          <div
            data-testid="single-workspace"
            className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)] gap-5 items-start"
          >
            <nav
              aria-label="Разделы личного кабинета"
              className="bg-white border border-slate-200 rounded-xl p-2 flex lg:flex-col gap-1 overflow-x-auto"
            >
              {sections.map((sec) => {
                const Icon = sec.icon;
                const isActive = leftSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => onChangeLeftSection(sec.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-[#007A3D] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{sec.label}</span>
                    </span>
                    {typeof sec.badge === 'number' && sec.badge > 0 && (
                      <span
                        className={`font-mono-tech text-[11px] ${
                          isActive ? 'text-emerald-100' : 'text-[#007A3D]'
                        }`}
                      >
                        {sec.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <section
              aria-label={getSectionLabel(leftSection)}
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-h-[620px]"
            >
              <div className="pb-4 mb-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-[#0C2419]">
                  {getSectionLabel(leftSection)}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    onChangeRightSection(
                      leftSection === 'requests' ? 'communication' : 'requests',
                    );
                    onChangeLayoutVariant('split');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#007A3D] hover:underline cursor-pointer"
                >
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Открыть рядом «
                    {leftSection === 'requests' ? 'Коммуникация' : 'Заявки и черновики'}»
                  </span>
                </button>
              </div>
              {renderSection(leftSection, 'single')}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
