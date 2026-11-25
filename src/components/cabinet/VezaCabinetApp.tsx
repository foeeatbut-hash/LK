import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Bell,
  Calculator,
  Check,
  ChevronDown,
  Columns2,
  FilePenLine,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import {
  ApiError,
  can,
  createProject,
  createRequestDraft,
  deleteRequest,
  dismissNotification,
  fetchCabinetBootstrap,
  markAllNotificationsRead,
  markNotificationRead,
  markThreadRead,
  saveCalculation,
  sendMessage,
  switchCurrentUser,
  updateRequest,
  type CabinetBootstrapData,
} from '../../api';
import type {
  CabinetNavigationIntent,
  ChatAttachment,
  EquipmentCategory,
  HvacProject,
  RequestEquipmentItem,
  SavedCalculation,
  SelectionRequest,
  ThemeMode,
  VezaCatalogUnit,
  WorkspaceSection,
} from '../../types/hvac';
import type { CabinetNotificationItem } from '../../utils/notifications';
import { CabinetNotifications } from '../CabinetNotifications';
import { ErrorBoundary } from '../ErrorBoundary';
import { CalculationsSection } from '../sections/CalculationsSection';
import { CommunicationSection } from '../sections/CommunicationSection';
import { ProjectsSection } from '../sections/ProjectsSection';
import { RequestsSection } from '../sections/RequestsSection';
import { SelectionSection } from '../sections/SelectionSection';
import { SummarySection } from '../sections/SummarySection';

export interface PortalSyncCounts {
  drafts: number;
  unread: number;
  userLabel: string;
}

interface VezaCabinetAppProps {
  visible: boolean;
  initialIntent?: CabinetNavigationIntent;
  navigationTick: number;
  theme: ThemeMode;
  onChangeTheme: (next: ThemeMode) => void;
  onBackToPortal: () => void;
  onSyncCounts?: (counts: PortalSyncCounts) => void;
}

interface SectionMeta {
  id: WorkspaceSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  companion: WorkspaceSection;
}

const SECTIONS: SectionMeta[] = [
  {
    id: 'summary',
    label: 'Сводка',
    shortLabel: 'Сводка',
    icon: LayoutDashboard,
    companion: 'requests',
  },
  {
    id: 'projects',
    label: 'Проекты',
    shortLabel: 'Проекты',
    icon: FolderKanban,
    companion: 'requests',
  },
  {
    id: 'calculations',
    label: 'Расчёты ОВиК',
    shortLabel: 'Расчёты',
    icon: Calculator,
    companion: 'requests',
  },
  {
    id: 'selection',
    label: 'Подбор',
    shortLabel: 'Подбор',
    icon: SlidersHorizontal,
    companion: 'communication',
  },
  {
    id: 'requests',
    label: 'Заявки',
    shortLabel: 'Заявки',
    icon: FilePenLine,
    companion: 'communication',
  },
  {
    id: 'communication',
    label: 'Сообщения',
    shortLabel: 'Сообщения',
    icon: MessageSquare,
    companion: 'requests',
  },
];

function getSectionMeta(id: WorkspaceSection): SectionMeta {
  return SECTIONS.find((s) => s.id === id) ?? SECTIONS[0];
}

export const VezaCabinetApp: React.FC<VezaCabinetAppProps> = ({
  visible,
  initialIntent,
  navigationTick,
  theme,
  onChangeTheme,
  onBackToPortal,
  onSyncCounts,
}) => {
  const [data, setData] = useState<CabinetBootstrapData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [switchingUser, setSwitchingUser] = useState<boolean>(false);

  // Workspace layout state
  const [leftSection, setLeftSection] = useState<WorkspaceSection>(
    initialIntent?.section ?? 'summary',
  );
  const [rightSection, setRightSection] = useState<WorkspaceSection>(
    initialIntent?.rightSection ?? 'requests',
  );
  const [splitOpen, setSplitOpen] = useState<boolean>(
    Boolean(initialIntent?.split || initialIntent?.rightSection),
  );
  const [activePane, setActivePane] = useState<'left' | 'right'>('left');
  const [openTabs, setOpenTabs] = useState<WorkspaceSection[]>(() => {
    const initial: WorkspaceSection[] = [initialIntent?.section ?? 'summary'];
    if (initialIntent?.rightSection && !initial.includes(initialIntent.rightSection)) {
      initial.push(initialIntent.rightSection);
    }
    return initial;
  });
  const [splitPercent, setSplitPercent] = useState<number>(55);

  // Domain selection state
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    initialIntent?.projectId ?? null,
  );
  const [activeRequestId, setActiveRequestId] = useState<string | null>(
    initialIntent?.requestId ?? null,
  );
  const [requestProjectFilterId, setRequestProjectFilterId] = useState<string | null>(null);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    initialIntent?.threadId ?? '',
  );
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);
  const [selectionSeed, setSelectionSeed] = useState<{
    category?: EquipmentCategory | 'all';
    airflow?: number;
    pressure?: number;
    key: number;
  }>({ key: 0 });

  // Menus & popovers
  const [notifOpen, setNotifOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const bellBtnRef = useRef<HTMLButtonElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedOnceRef = useRef(false);

  const showActionError = useCallback((err: unknown) => {
    const msg =
      err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Не удалось выполнить операцию. Попробуйте ещё раз.';
    setActionError(msg);
  }, []);

  const reloadCabinet = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const next = await fetchCabinetBootstrap();
      setData(next);
      setActiveProjectId((prev) => {
        if (prev && next.projects.some((p) => p.id === prev)) return prev;
        return next.projects[0]?.id ?? null;
      });
      setActiveThreadId((prev) => {
        if (prev && next.threads.some((t) => t.id === prev)) return prev;
        return next.threads[0]?.id ?? '';
      });
      setActiveRequestId((prev) =>
        prev && next.requests.some((r) => r.id === prev) ? prev : null,
      );
      hasLoadedOnceRef.current = true;
    } catch (err) {
      if (!silent) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить данные кабинета.',
        );
      } else {
        showActionError(err);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showActionError]);

  useEffect(() => {
    void reloadCabinet(false);
  }, [reloadCabinet]);

  // Sync counts back to App / Public Portal
  useEffect(() => {
    if (!data || !onSyncCounts) return;
    const drafts = data.requests.filter((r) => r.status === 'draft').length;
    const unread = data.threads.reduce((sum, t) => sum + t.unreadCount, 0);
    onSyncCounts({
      drafts,
      unread,
      userLabel: `${data.currentUser.name} · ${data.currentUser.orgName}`,
    });
  }, [data, onSyncCounts]);

  // Apply external navigation intents (from VezaPublicPortal)
  const lastAppliedTickRef = useRef<number>(0);
  useEffect(() => {
    if (navigationTick === 0 || navigationTick === lastAppliedTickRef.current) return;
    lastAppliedTickRef.current = navigationTick;
    if (!initialIntent) return;
    if (initialIntent.preserveIfLoaded && hasLoadedOnceRef.current) return;

    if (initialIntent.section) {
      setLeftSection(initialIntent.section);
      setOpenTabs((prev) =>
        prev.includes(initialIntent.section!)
          ? prev
          : [...prev, initialIntent.section!],
      );
      setActivePane('left');
    }
    if (initialIntent.rightSection) {
      setRightSection(initialIntent.rightSection);
      setSplitOpen(true);
      setOpenTabs((prev) =>
        prev.includes(initialIntent.rightSection!)
          ? prev
          : [...prev, initialIntent.rightSection!],
      );
    } else if (typeof initialIntent.split === 'boolean') {
      setSplitOpen(initialIntent.split);
    }
    if (initialIntent.projectId) {
      setActiveProjectId(initialIntent.projectId);
    }
    if (initialIntent.requestId) {
      setActiveRequestId(initialIntent.requestId);
    }
    if (initialIntent.threadId) {
      setActiveThreadId(initialIntent.threadId);
    }
  }, [navigationTick, initialIntent]);

  // Keyboard shortcuts: Ctrl+\ / Cmd+\ toggles split, Escape closes header menus
  useEffect(() => {
    if (!visible) return;
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
        e.preventDefault();
        setSplitOpen((prev) => !prev);
      } else if (e.key === 'Escape' && !notifOpen) {
        if (projectMenuOpen || profileMenuOpen || mobileNavOpen) {
          e.preventDefault();
          setProjectMenuOpen(false);
          setProfileMenuOpen(false);
          setMobileNavOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [visible, notifOpen, projectMenuOpen, profileMenuOpen, mobileNavOpen]);

  // Navigation helper
  const navigateToSection = useCallback(
    (section: WorkspaceSection, options?: { beside?: boolean }) => {
      setOpenTabs((prev) => (prev.includes(section) ? prev : [...prev, section]));
      setMobileNavOpen(false);

      if (options?.beside) {
        if (!splitOpen) {
          setSplitOpen(true);
          setRightSection(section);
          setActivePane('right');
        } else if (activePane === 'left') {
          setRightSection(section);
          setActivePane('right');
        } else {
          setLeftSection(section);
          setActivePane('left');
        }
        return;
      }

      if (splitOpen && activePane === 'right') {
        setRightSection(section);
      } else {
        setLeftSection(section);
        setActivePane('left');
      }
    },
    [splitOpen, activePane],
  );

  const handleCloseTab = (section: WorkspaceSection) => {
    setOpenTabs((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((s) => s !== section);
      if (leftSection === section) setLeftSection(next[0]);
      if (splitOpen && rightSection === section) {
        if (next.length >= 2) {
          setRightSection(next.find((s) => s !== leftSection) ?? next[0]);
        } else {
          setSplitOpen(false);
          setActivePane('left');
        }
      }
      return next;
    });
  };

  // Drag handler for dual-pane vertical divider
  const startSplitDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();

    const onMove = (ev: PointerEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.max(30, Math.min(70, Math.round(pct))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Mutations via src/api/*
  const handleSwitchUser = async (userId: string) => {
    setProfileMenuOpen(false);
    setSwitchingUser(true);
    setActionError(null);
    try {
      const next = await switchCurrentUser(userId);
      setData(next);
      setActiveProjectId((prev) =>
        prev && next.projects.some((p) => p.id === prev)
          ? prev
          : next.projects[0]?.id ?? null,
      );
      setActiveThreadId(next.threads[0]?.id ?? '');
      setActiveRequestId(null);
    } catch (err) {
      showActionError(err);
    } finally {
      setSwitchingUser(false);
    }
  };

  const handleCreateProject = async (project: Omit<HvacProject, 'id'>) => {
    setActionError(null);
    try {
      const created = await createProject(project);
      setActiveProjectId(created.id);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleSaveCalculation = async (
    calc: Omit<SavedCalculation, 'id' | 'createdAt'>,
  ) => {
    setActionError(null);
    try {
      await saveCalculation(calc);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleCreateDraft = async (
    projectId?: string,
    initialItem?: Omit<RequestEquipmentItem, 'id'>,
    openBeside = false,
  ) => {
    setActionError(null);
    try {
      const created = await createRequestDraft(
        projectId ?? activeProjectId ?? undefined,
        initialItem,
      );
      setActiveRequestId(created.id);
      await reloadCabinet(true);
      navigateToSection('requests', { beside: openBeside });
    } catch (err) {
      showActionError(err);
    }
  };

  const handleUpdateRequest = async (updated: SelectionRequest) => {
    setActionError(null);
    // Optimistic local patch for smooth typing, synced with API
    setData((prev) =>
      prev
        ? {
            ...prev,
            requests: prev.requests.map((r) => (r.id === updated.id ? updated : r)),
          }
        : prev,
    );
    try {
      await updateRequest(updated);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
      await reloadCabinet(true);
    }
  };

  const handleDeleteRequest = async (id: string) => {
    setActionError(null);
    try {
      await deleteRequest(id);
      setActiveRequestId((prev) => (prev === id ? null : prev));
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleSelectThread = async (threadId: string) => {
    setActiveThreadId(threadId);
    try {
      await markThreadRead(threadId);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleSendMessage = async (
    threadId: string,
    text: string,
    attachment?: ChatAttachment,
    options?: { internal?: boolean },
  ) => {
    setActionError(null);
    try {
      await sendMessage(threadId, text, attachment, options);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleMarkNotificationRead = async (item: CabinetNotificationItem) => {
    try {
      await markNotificationRead(item);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleDismissNotification = async (item: CabinetNotificationItem) => {
    try {
      await dismissNotification(item);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await markAllNotificationsRead();
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleOpenNotificationTarget = async (
    item: CabinetNotificationItem,
    mode: 'here' | 'beside',
  ) => {
    setNotifOpen(false);
    await handleMarkNotificationRead(item);

    const target = item.target;
    if (target.screen === 'chat') {
      if (target.chObj) {
        setActiveProjectId(target.chObj);
      }
      if (target.ch) {
        setActiveThreadId(target.ch);
      }
      navigateToSection('communication', { beside: mode === 'beside' });
    } else {
      if (target.projectId) {
        setActiveProjectId(target.projectId);
      }
      if (target.rq) {
        setActiveRequestId(target.rq);
      }
      navigateToSection('requests', { beside: mode === 'beside' });
    }
  };

  const activeProject = useMemo(
    () => data?.projects.find((p) => p.id === activeProjectId) ?? null,
    [data, activeProjectId],
  );

  const draftCount = useMemo(
    () => data?.requests.filter((r) => r.status === 'draft').length ?? 0,
    [data],
  );
  const unreadMessagesCount = useMemo(
    () => data?.threads.reduce((sum, t) => sum + t.unreadCount, 0) ?? 0,
    [data],
  );

  const renderSection = (section: WorkspaceSection, compact: boolean) => {
    if (!data) return null;

    const canWriteProject = can(
      data.currentUser,
      'request:write',
      activeProject ?? data.projects[0],
    );
    const canCreateProj = can(data.currentUser, 'project:create');
    const canWriteInternal = can(data.currentUser, 'internal_note:write');

    switch (section) {
      case 'summary':
        return (
          <SummarySection
            currentUser={data.currentUser}
            activeProject={activeProject}
            projects={data.projects}
            requests={data.requests}
            calculations={data.calculations}
            threads={data.threads}
            events={data.events}
            onOpenSection={(sec, opts) => navigateToSection(sec, opts)}
            onOpenRequest={(reqId, beside) => {
              setActiveRequestId(reqId);
              navigateToSection('requests', { beside });
            }}
            onOpenThread={(threadId, beside) => {
              void handleSelectThread(threadId);
              navigateToSection('communication', { beside });
            }}
            onCreateDraft={() => {
              void handleCreateDraft(activeProject?.id, undefined, false);
            }}
          />
        );

      case 'projects':
        return (
          <ProjectsSection
            projects={data.projects}
            activeProjectId={activeProjectId}
            requests={data.requests}
            calculations={data.calculations}
            canCreate={canCreateProj}
            onSelectActiveProject={(projId) => setActiveProjectId(projId)}
            onCreateProject={(p) => {
              void handleCreateProject(p);
            }}
            onOpenProjectRequests={(projId) => {
              setActiveProjectId(projId);
              setRequestProjectFilterId(projId);
              setActiveRequestId(null);
              navigateToSection('requests', { beside: true });
            }}
            onCreateDraftForProject={(projId) => {
              setActiveProjectId(projId);
              void handleCreateDraft(projId, undefined, true);
            }}
          />
        );

      case 'calculations':
        return (
          <CalculationsSection
            projects={data.projects}
            calculations={data.calculations}
            activeProjectId={activeProjectId}
            canWrite={canWriteProject}
            compact={compact}
            onSaveCalculation={(c) => {
              void handleSaveCalculation(c);
            }}
            onTransferToDraft={(item, projId) => {
              void handleCreateDraft(projId, item, true);
            }}
            onOpenSelectionWithAirflow={(airflowM3h, pressurePa) => {
              setSelectionSeed((s) => ({
                category: 'ahu',
                airflow: airflowM3h,
                pressure: pressurePa,
                key: s.key + 1,
              }));
              navigateToSection('selection', { beside: true });
            }}
          />
        );

      case 'selection':
        return (
          <SelectionSection
            key={selectionSeed.key}
            catalog={data.catalog}
            projects={data.projects}
            activeProjectId={activeProjectId}
            canWrite={canWriteProject}
            initialCategory={selectionSeed.category ?? 'all'}
            initialAirflow={selectionSeed.airflow}
            initialPressure={selectionSeed.pressure}
            onAddUnitToDraft={(item, projId) => {
              void handleCreateDraft(projId, item, true);
            }}
            onDiscussUnitInChat={(unit: VezaCatalogUnit, airflowM3h?: number, pressurePa?: number) => {
              const targetThread =
                data.threads.find((t) => t.projectId === activeProjectId) ??
                data.threads[0];
              if (targetThread) setActiveThreadId(targetThread.id);
              setChatPrefill(
                `Прошу проверить подбор ${unit.model} (${unit.series}) на L = ${airflowM3h ?? '—'} м³/ч${pressurePa ? `, ΔP = ${pressurePa} Па` : ' (напор уточняется)'}.`,
              );
              navigateToSection('communication', { beside: true });
            }}
          />
        );

      case 'requests':
        return (
          <RequestsSection
            requests={data.requests}
            projects={data.projects}
            activeRequestId={activeRequestId}
            projectFilterId={requestProjectFilterId}
            canWrite={canWriteProject}
            compact={compact}
            onClearProjectFilter={() => setRequestProjectFilterId(null)}
            onSelectRequest={(id) => setActiveRequestId(id)}
            onCreateDraft={(projId) => {
              void handleCreateDraft(projId ?? activeProjectId ?? undefined);
            }}
            onUpdateRequest={(req) => {
              void handleUpdateRequest(req);
            }}
            onDeleteRequest={(id) => {
              void handleDeleteRequest(id);
            }}
            onDiscussRequestInChat={(req) => {
              const thread =
                data.threads.find(
                  (t) => t.requestId === req.id || t.projectId === req.projectId,
                ) ?? data.threads[0];
              if (thread) setActiveThreadId(thread.id);
              setChatPrefill(
                `По заявке ${req.code} («${req.title}»): прошу сориентировать по габаритам и срокам подбора.`,
              );
              navigateToSection('communication', { beside: true });
            }}
          />
        );

      case 'communication':
        return (
          <CommunicationSection
            threads={data.threads}
            activeThreadId={activeThreadId}
            requests={data.requests}
            canWriteInternalNote={canWriteInternal}
            prefillMessage={chatPrefill}
            onConsumePrefill={() => setChatPrefill(null)}
            onSelectThread={(id) => {
              void handleSelectThread(id);
            }}
            onSendMessage={(threadId, text, attachment, opts) => {
              void handleSendMessage(threadId, text, attachment, opts);
            }}
            onOpenRequestFromChat={(reqId) => {
              setActiveRequestId(reqId);
              navigateToSection('requests', { beside: true });
            }}
          />
        );
    }
  };

  if (!visible) return null;

  const currentSectionForHighlight =
    splitOpen && activePane === 'right' ? rightSection : leftSection;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[var(--desk)] text-[var(--text)] overflow-hidden">
      {/* Top Bar — 52px single-row Flux chrome */}
      <header className="h-[52px] shrink-0 bg-[var(--surface)] border-b border-[var(--line)] px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
        {/* Left: Brand + Section Nav */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToPortal}
            title="Вернуться на портал ВЕЗА"
            className="text-base font-extrabold tracking-tight text-[var(--text)] hover:text-[var(--accent)] px-1.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            ВЕЗА
          </button>

          <span className="h-4 w-px bg-[var(--line)] shrink-0" aria-hidden="true" />

          {/* Desktop sections */}
          <nav
            aria-label="Разделы кабинета"
            className="hidden lg:flex items-center gap-0.5 min-w-0"
          >
            {SECTIONS.map((sec) => {
              const isActive = currentSectionForHighlight === sec.id;
              const isInOtherPane =
                splitOpen &&
                (leftSection === sec.id || rightSection === sec.id) &&
                !isActive;
              const count =
                sec.id === 'requests'
                  ? draftCount
                  : sec.id === 'communication'
                    ? unreadMessagesCount
                    : 0;

              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => navigateToSection(sec.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[var(--sel)] text-[var(--accent)] font-semibold'
                      : isInOtherPane
                        ? 'text-[var(--text)] bg-[var(--hover)]'
                        : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                  }`}
                >
                  <span>{sec.shortLabel}</span>
                  {count > 0 && (
                    <span
                      className={`font-mono-tech text-[11px] font-semibold px-1.5 py-px rounded ${
                        sec.id === 'communication'
                          ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                          : 'bg-[var(--amber-soft)] text-[var(--amber-text)]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Compact / mobile sections menu */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen((v) => !v);
                setProjectMenuOpen(false);
                setProfileMenuOpen(false);
                setNotifOpen(false);
              }}
              aria-expanded={mobileNavOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line)] rounded-md whitespace-nowrap cursor-pointer"
            >
              <Menu className="w-3.5 h-3.5 text-[var(--text-2)]" aria-hidden="true" />
              <span>{getSectionMeta(currentSectionForHighlight).shortLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
            </button>

            {mobileNavOpen && (
              <div
                role="menu"
                aria-label="Разделы кабинета"
                className="absolute left-0 top-[calc(100%+6px)] w-56 bg-[var(--surface)] border border-[var(--line-2)] rounded-xl py-1.5 z-50"
                style={{ boxShadow: 'var(--shadow-pop)' }}
              >
                {SECTIONS.map((sec) => {
                  const Icon = sec.icon;
                  const isActive = currentSectionForHighlight === sec.id;
                  const count =
                    sec.id === 'requests'
                      ? draftCount
                      : sec.id === 'communication'
                        ? unreadMessagesCount
                        : 0;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      role="menuitem"
                      onClick={() => navigateToSection(sec.id)}
                      className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[var(--sel)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--text)] hover:bg-[var(--hover)]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{sec.label}</span>
                      </span>
                      {count > 0 && (
                        <span className="font-mono-tech text-[11px] font-semibold text-[var(--accent)]">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Split toggle + Bell + Combined [Project | Profile] */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSplitOpen((v) => !v)}
            aria-pressed={splitOpen}
            title="Открыть два раздела рядом (Ctrl+\)"
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              splitOpen
                ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Две панели</span>
          </button>

          {/* Notification Bell */}
          <button
            ref={bellBtnRef}
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setProjectMenuOpen(false);
              setProfileMenuOpen(false);
              setMobileNavOpen(false);
            }}
            aria-label="Уведомления"
            aria-expanded={notifOpen}
            aria-haspopup="dialog"
            className={`relative inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors cursor-pointer ${
              notifOpen
                ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
            }`}
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {data && data.notificationCounts.totalUnread > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-[var(--accent-on)] text-[10px] font-bold font-mono-tech flex items-center justify-center">
                {data.notificationCounts.totalUnread}
              </span>
            )}
          </button>

          {/* Combined Project + Profile control */}
          {data && (
            <div className="relative flex items-center h-8 bg-[var(--side)] border border-[var(--line)] rounded-md">
              <button
                type="button"
                onClick={() => {
                  setProjectMenuOpen((v) => !v);
                  setProfileMenuOpen(false);
                  setNotifOpen(false);
                  setMobileNavOpen(false);
                }}
                aria-expanded={projectMenuOpen}
                aria-haspopup="menu"
                title={activeProject?.name ?? 'Все проекты'}
                className="h-full inline-flex items-center gap-1.5 pl-2.5 pr-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--hover)] rounded-l-md transition-colors whitespace-nowrap cursor-pointer max-w-[140px] sm:max-w-[200px]"
              >
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: activeProject?.color ?? 'var(--accent)' }}
                  aria-hidden="true"
                />
                <span className="truncate hidden sm:inline">
                  {activeProject?.shortName || activeProject?.name || 'Все проекты'}
                </span>
                <ChevronDown className="w-3 h-3 text-[var(--text-3)] shrink-0" aria-hidden="true" />
              </button>

              <span className="h-4 w-px bg-[var(--line)] shrink-0" aria-hidden="true" />

              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setProjectMenuOpen(false);
                  setNotifOpen(false);
                  setMobileNavOpen(false);
                }}
                aria-label="Профиль, тема и роль"
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="h-full inline-flex items-center justify-center px-2.5 text-[11px] font-bold text-[var(--accent)] hover:bg-[var(--hover)] rounded-r-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {switchingUser ? '…' : data.currentUser.initials}
              </button>

              {/* Project Switcher Dropdown */}
              {projectMenuOpen && (
                <div
                  role="menu"
                  aria-label="Выбор активного проекта"
                  className="absolute right-0 top-[calc(100%+6px)] w-72 max-w-[calc(100vw-24px)] bg-[var(--surface)] border border-[var(--line-2)] rounded-xl py-1.5 z-50"
                  style={{ boxShadow: 'var(--shadow-pop)' }}
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--text-3)]">
                    Активный проект
                  </div>
                  {data.projects.map((p) => {
                    const selected = p.id === activeProjectId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          setActiveProjectId(p.id);
                          setProjectMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--sel)] text-[var(--text)] font-semibold'
                            : 'text-[var(--text)] hover:bg-[var(--hover)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: p.color ?? 'var(--accent)' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate">{p.shortName || p.name}</p>
                            <p className="text-[11px] text-[var(--text-3)] truncate">
                              {p.stage} · {p.city}
                            </p>
                          </div>
                        </div>
                        {selected && (
                          <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                  <div className="mt-1 pt-1 border-t border-[var(--line)] px-1.5 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActiveProjectId(null);
                        setProjectMenuOpen(false);
                      }}
                      className="px-2 py-1.5 text-xs text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md cursor-pointer"
                    >
                      Все проекты
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProjectMenuOpen(false);
                        navigateToSection('projects');
                      }}
                      className="px-2 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded-md cursor-pointer"
                    >
                      Управление →
                    </button>
                  </div>
                </div>
              )}

              {/* Profile, Theme & Role Switcher Dropdown */}
              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Профиль и настройки"
                  className="absolute right-0 top-[calc(100%+6px)] w-80 max-w-[calc(100vw-24px)] bg-[var(--surface)] border border-[var(--line-2)] rounded-xl py-2 z-50"
                  style={{ boxShadow: 'var(--shadow-pop)' }}
                >
                  <div className="px-3.5 pb-2.5 border-b border-[var(--line)]">
                    <p className="text-sm font-bold text-[var(--text)]">
                      {data.currentUser.name}
                    </p>
                    <p className="text-xs text-[var(--text-2)] mt-0.5">
                      {data.currentUser.roleLabel} · {data.currentUser.orgName}
                    </p>
                    <p className="text-[11px] font-mono-tech text-[var(--text-3)] mt-0.5">
                      {data.currentUser.email}
                    </p>
                  </div>

                  {/* Theme toggle */}
                  <div className="px-3.5 py-2.5 border-b border-[var(--line)]">
                    <p className="text-[11px] font-semibold text-[var(--text-3)] mb-2">
                      Тема оформления
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeTheme('light')}
                        aria-pressed={theme === 'light'}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          theme === 'light'
                            ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--side)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Светлая</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeTheme('dark')}
                        aria-pressed={theme === 'dark'}
                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          theme === 'dark'
                            ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)]'
                            : 'bg-[var(--side)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Тёмная</span>
                      </button>
                    </div>
                  </div>

                  {/* Role switcher for pilot verification */}
                  <div className="px-3.5 py-2.5 border-b border-[var(--line)]">
                    <p className="text-[11px] font-semibold text-[var(--text-3)] mb-1.5">
                      Переключить роль (демо прав доступа)
                    </p>
                    <div className="space-y-1">
                      {data.users.map((u) => {
                        const isCurrent = u.id === data.currentUser.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isCurrent}
                            onClick={() => void handleSwitchUser(u.id)}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-[var(--sel)] text-[var(--text)] font-semibold'
                                : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[var(--text)]">{u.name}</p>
                              <p className="text-[11px] text-[var(--text-3)] truncate">
                                {u.roleLabel} · {u.orgName}
                              </p>
                            </div>
                            {isCurrent && (
                              <Check className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer action */}
                  <div className="px-2 pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onBackToPortal();
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>На главный сайт ВЕЗА</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Workspace Tabs Strip */}
      <div className="h-9 shrink-0 bg-[var(--side)] border-b border-[var(--line)] px-3 sm:px-4 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-0">
          {openTabs.map((tabId) => {
            const meta = getSectionMeta(tabId);
            const Icon = meta.icon;
            const isFocused = currentSectionForHighlight === tabId;
            const isVisible =
              leftSection === tabId || (splitOpen && rightSection === tabId);

            return (
              <div
                key={tabId}
                className={`group inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs transition-colors shrink-0 ${
                  isFocused
                    ? 'bg-[var(--surface)] text-[var(--text)] font-semibold border border-[var(--line)]'
                    : isVisible
                      ? 'bg-[var(--hover)] text-[var(--text)] border border-transparent'
                      : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] border border-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (splitOpen && rightSection === tabId) {
                      setActivePane('right');
                    } else if (leftSection === tabId) {
                      setActivePane('left');
                    } else {
                      navigateToSection(tabId);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                  <span>{meta.shortLabel}</span>
                </button>
                {openTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleCloseTab(tabId)}
                    aria-label={`Закрыть вкладку ${meta.label}`}
                    className="p-0.5 text-[var(--text-3)] hover:text-[var(--text)] rounded cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Active project indicator on wide screens */}
        {activeProject && (
          <div className="hidden md:flex items-center gap-1.5 text-[11px] text-[var(--text-3)] whitespace-nowrap shrink-0">
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: activeProject.color ?? 'var(--accent)' }}
              aria-hidden="true"
            />
            <span>{activeProject.shortName || activeProject.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tech">{activeProject.stage}</span>
          </div>
        )}
      </div>

      {/* Action error banner */}
      {actionError && (
        <div
          role="alert"
          className="shrink-0 bg-[var(--rose-soft)] border-b border-[var(--line)] px-4 py-2 flex items-center justify-between gap-3 text-xs text-[var(--rose-text)]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{actionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Скрыть предупреждение"
            className="p-1 hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Narrow-screen pane switcher when 2 panes are open */}
      {splitOpen && (
        <div className="md:hidden shrink-0 bg-[var(--surface)] border-b border-[var(--line)] px-3 py-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActivePane('left')}
            className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors truncate cursor-pointer ${
              activePane === 'left'
                ? 'bg-[var(--sel)] text-[var(--accent)]'
                : 'bg-[var(--side)] text-[var(--text-2)]'
            }`}
          >
            1 · {getSectionMeta(leftSection).shortLabel}
          </button>
          <button
            type="button"
            onClick={() => setActivePane('right')}
            className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors truncate cursor-pointer ${
              activePane === 'right'
                ? 'bg-[var(--sel)] text-[var(--accent)]'
                : 'bg-[var(--side)] text-[var(--text-2)]'
            }`}
          >
            2 · {getSectionMeta(rightSection).shortLabel}
          </button>
        </div>
      )}

      {/* Main Workspace Area */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {loading && !data ? (
          <div className="flex-1 p-6 max-w-5xl mx-auto w-full space-y-4">
            <div className="h-8 w-64 bg-[var(--surface)] border border-[var(--line)] rounded-lg animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="h-28 bg-[var(--surface)] border border-[var(--line)] rounded-xl animate-pulse" />
              <div className="h-28 bg-[var(--surface)] border border-[var(--line)] rounded-xl animate-pulse" />
              <div className="h-28 bg-[var(--surface)] border border-[var(--line)] rounded-xl animate-pulse" />
            </div>
            <div className="h-64 bg-[var(--surface)] border border-[var(--line)] rounded-xl animate-pulse" />
          </div>
        ) : loadError && !data ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-[var(--surface)] border border-[var(--line)] rounded-xl p-6 space-y-3 text-center">
              <AlertCircle className="w-8 h-8 text-[var(--rose-text)] mx-auto" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--text)]">
                Не удалось открыть кабинет
              </h2>
              <p className="text-xs text-[var(--text-2)]">{loadError}</p>
              <button
                type="button"
                onClick={() => void reloadCabinet(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Повторить загрузку</span>
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={splitContainerRef}
            className="flex-1 min-w-0 min-h-0 flex flex-row overflow-hidden"
          >
            {/* Left / Primary Pane */}
            <section
              aria-label={`Основная панель: ${getSectionMeta(leftSection).label}`}
              onMouseDown={() => setActivePane('left')}
              style={
                splitOpen
                  ? ({ '--pane-w': `${splitPercent}%` } as React.CSSProperties)
                  : undefined
              }
              className={`flex flex-col min-w-0 min-h-0 bg-[var(--surface)] ${
                splitOpen
                  ? `${activePane === 'left' ? 'flex' : 'hidden md:flex'} w-full md:w-[var(--pane-w)] shrink-0`
                  : 'flex flex-1 w-full'
              }`}
            >
              {/* Active focus indicator bar */}
              <div
                className={`h-[2px] shrink-0 transition-colors ${
                  !splitOpen || activePane === 'left'
                    ? 'bg-[var(--accent)]'
                    : 'bg-transparent'
                }`}
              />

              {/* Pane mini-toolbar */}
              <div className="h-9 shrink-0 px-4 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-bold text-[var(--text)] truncate">
                    {getSectionMeta(leftSection).label}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!splitOpen ? (
                    <button
                      type="button"
                      onClick={() => {
                        const companion = getSectionMeta(leftSection).companion;
                        setRightSection(companion);
                        setSplitOpen(true);
                        setOpenTabs((prev) =>
                          prev.includes(companion) ? prev : [...prev, companion],
                        );
                        setActivePane('right');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--accent)] hover:bg-[var(--hover)] rounded transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Columns2 className="w-3 h-3" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        Рядом: {getSectionMeta(getSectionMeta(leftSection).companion).shortLabel}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setLeftSection(rightSection);
                        setRightSection(leftSection);
                      }}
                      title="Поменять панели местами"
                      aria-label="Поменять панели местами"
                      className="p-1 text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded transition-colors cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                <div className={splitOpen ? '' : 'max-w-[1200px] mx-auto'}>
                  <ErrorBoundary key={`left-${leftSection}-${data?.currentUser.id}`}>
                    {renderSection(leftSection, splitOpen)}
                  </ErrorBoundary>
                </div>
              </div>
            </section>

            {/* Draggable vertical divider (desktop only when splitOpen) */}
            {splitOpen && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Изменить ширину панелей"
                aria-valuemin={30}
                aria-valuemax={70}
                aria-valuenow={splitPercent}
                tabIndex={0}
                onPointerDown={startSplitDrag}
                onDoubleClick={() => setSplitPercent(50)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setSplitPercent((p) => Math.max(30, p - 5));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    setSplitPercent((p) => Math.min(70, p + 5));
                  }
                }}
                className="hidden md:flex w-1.5 shrink-0 bg-[var(--desk)] hover:bg-[var(--accent)]/40 focus-visible:bg-[var(--accent)] border-x border-[var(--line)] cursor-col-resize items-center justify-center transition-colors outline-none"
              >
                <span className="w-0.5 h-8 rounded-full bg-[var(--line-2)]" aria-hidden="true" />
              </div>
            )}

            {/* Right / Companion Pane */}
            {splitOpen && (
              <section
                aria-label={`Вторая панель: ${getSectionMeta(rightSection).label}`}
                onMouseDown={() => setActivePane('right')}
                className={`flex-col flex-1 min-w-0 min-h-0 bg-[var(--surface)] ${
                  activePane === 'right' ? 'flex' : 'hidden md:flex'
                }`}
              >
                <div
                  className={`h-[2px] shrink-0 transition-colors ${
                    activePane === 'right' ? 'bg-[var(--accent)]' : 'bg-transparent'
                  }`}
                />

                <div className="h-9 shrink-0 px-4 border-b border-[var(--line)] bg-[var(--surface)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-[var(--text)] truncate">
                      {getSectionMeta(rightSection).label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSplitOpen(false);
                        setActivePane('left');
                      }}
                      title="Закрыть вторую панель"
                      aria-label="Закрыть вторую панель"
                      className="p-1 text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                  <ErrorBoundary key={`right-${rightSection}-${data?.currentUser.id}`}>
                    {renderSection(rightSection, true)}
                  </ErrorBoundary>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Notifications Popover Center */}
      {data && (
        <CabinetNotifications
          open={notifOpen}
          items={data.notifications}
          counts={data.notificationCounts}
          readRevisions={data.readRevisions}
          dismissedRevisions={data.dismissedRevisions}
          triggerRef={bellBtnRef}
          onClose={() => setNotifOpen(false)}
          onMarkRead={(item) => {
            void handleMarkNotificationRead(item);
          }}
          onDismiss={(item) => {
            void handleDismissNotification(item);
          }}
          onMarkAllRead={() => {
            void handleMarkAllNotificationsRead();
          }}
          onOpenTarget={(item, mode) => {
            void handleOpenNotificationTarget(item, mode);
          }}
          onOpenAllRequests={() => {
            setNotifOpen(false);
            setActiveRequestId(null);
            navigateToSection('requests');
          }}
        />
      )}
    </div>
  );
};
