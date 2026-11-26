import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  Bell,
  Calculator,
  Check,
  ChevronDown,
  CircleDashed,
  Columns2,
  FilePenLine,
  FolderKanban,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ApiError,
  acceptSelectionVariant,
  addManualEquipmentPosition,
  applyCalculationToSystem,
  archiveCalculation,
  archiveProject,
  can,
  createKpRequestFromSpec,
  createProjectWithData,
  createRequestDraft,
  createRequirementFromCalc,
  deleteProject,
  deleteRequest,
  detachCalculationFromChain,
  dismissNotification,
  DEMO_MODE,
  fetchCabinetBootstrap,
  markAllNotificationsRead,
  markNotificationRead,
  markThreadRead,
  reopenStaleRequirement,
  reviewEquipmentPosition,
  saveCalculation,
  saveProjectRooms,
  saveProjectSystems,
  sendMessage,
  setVerificationPolicy,
  signOut,
  splitPartialRequestSubmission,
  switchCurrentUser,
  transferProjectOrganization,
  updatePositionAccessories,
  updateProject,
  updateRequest,
  type CabinetBootstrapData,
  type CreateRequirementInput,
  type ReviewPositionInput,
} from '../../api';
import type {
  Accessory,
  CabinetNavigationIntent,
  CalcProgram,
  ChatAttachment,
  EquipmentCategory,
  EquipmentPosition,
  HvacProject,
  HvacSystem,
  RequestEquipmentItem,
  Requirement,
  Room,
  SavedCalculation,
  SelectionRequest,
  ThemeMode,
  VerificationPolicy,
  VezaCatalogUnit,
  WorkspaceSection,
} from '../../types/hvac';
import type { CabinetNotificationItem } from '../../utils/notifications';
import type { CalcImpactGroup } from '../../utils/projectData';
import {
  buildUrlWithProject,
  createWorkspaceTab,
  hasExplicitNoProjectInSearch,
  isForeignProjectTab,
  isProjectScopedSection,
  openOrFocusTab,
  parseProjectFromSearch,
  pushRecentProject,
  removeTab,
  togglePinnedProject,
  type GlobalSearchHit,
  type WorkspaceTab,
} from '../../utils/workspaceTabs';
import { CabinetNotifications } from '../CabinetNotifications';
import { ErrorBoundary } from '../ErrorBoundary';
import { CalculationsSection } from '../sections/CalculationsSection';
import { CommunicationSection } from '../sections/CommunicationSection';
import { EquipmentSection } from '../sections/EquipmentSection';
import { InvitesSection } from '../sections/InvitesSection';
import { ProfileSection } from '../sections/ProfileSection';
import {
  ProjectSettingsSection,
  type ProjectSettingsGroupId,
} from '../sections/ProjectSettingsSection';
import { ProjectsSection } from '../sections/ProjectsSection';
import { RequestsSection } from '../sections/RequestsSection';
import { SelectionSection } from '../sections/SelectionSection';
import { SummarySection } from '../sections/SummarySection';
import {
  NewProjectWizardModal,
  type NewProjectWizardResult,
} from './NewProjectWizardModal';
import { SectionDropdownMenu, type DropdownSectionId } from './SectionDropdownMenu';
import {
  GlobalSearchModal,
  ProjectMenuPopover,
  QuickContextPopover,
  QuickMessagesDrawer,
} from './TopBarModals';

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
  onSignedOut: () => void;
  onOpenInvitePreview: (token: string) => void;
  onSyncCounts?: (counts: PortalSyncCounts) => void;
}

interface SectionMeta {
  id: WorkspaceSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  companion: WorkspaceSection;
  hasDropdown?: DropdownSectionId;
}

const TOP_BAR_SECTIONS: SectionMeta[] = [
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
    hasDropdown: 'projects',
  },
  {
    id: 'calculations',
    label: 'Расчёты ОВиК',
    shortLabel: 'Расчёты ОВиК',
    icon: Calculator,
    companion: 'requests',
    hasDropdown: 'calculations',
  },
  {
    id: 'selection',
    label: 'Подбор',
    shortLabel: 'Подбор',
    icon: SlidersHorizontal,
    companion: 'communication',
    hasDropdown: 'selection',
  },
  {
    id: 'equipment',
    label: 'Оборудование',
    shortLabel: 'Оборудование',
    icon: Layers,
    companion: 'selection',
  },
  {
    id: 'requests',
    label: 'Заявки',
    shortLabel: 'Заявки',
    icon: FilePenLine,
    companion: 'communication',
    hasDropdown: 'requests',
  },
];

const EXTRA_SECTIONS: SectionMeta[] = [
  {
    id: 'communication',
    label: 'Сообщения',
    shortLabel: 'Сообщения',
    icon: MessageSquare,
    companion: 'requests',
  },
  {
    id: 'project_settings',
    label: 'Настройки проекта',
    shortLabel: 'Настройки',
    icon: Settings2,
    companion: 'calculations',
  },
  {
    id: 'profile',
    label: 'Мой профиль и устройства',
    shortLabel: 'Профиль',
    icon: User,
    companion: 'summary',
  },
  {
    id: 'invites',
    label: 'Приглашения и организации',
    shortLabel: 'Приглашения',
    icon: UserPlus,
    companion: 'projects',
  },
];

const ALL_SECTIONS: SectionMeta[] = [...TOP_BAR_SECTIONS, ...EXTRA_SECTIONS];
const MOBILE_PRIMARY_SECTIONS: SectionMeta[] = [
  ...TOP_BAR_SECTIONS,
  EXTRA_SECTIONS[0], // Сообщения
];

function getSectionMeta(id: WorkspaceSection): SectionMeta {
  return ALL_SECTIONS.find((s) => s.id === id) ?? TOP_BAR_SECTIONS[0];
}

const PINNED_STORAGE_KEY = 'veza_pinned_projects_v1';

function readInitialPinnedIds(): string[] {
  try {
    const raw = window.localStorage.getItem(PINNED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const VezaCabinetApp: React.FC<VezaCabinetAppProps> = ({
  visible,
  initialIntent,
  navigationTick,
  theme,
  onChangeTheme,
  onBackToPortal,
  onSignedOut,
  onOpenInvitePreview,
  onSyncCounts,
}) => {
  const [data, setData] = useState<CabinetBootstrapData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [switchingUser, setSwitchingUser] = useState<boolean>(false);

  // Page-wide current project (Step 1.2: synced with URL ?project=<id>)
  const explicitNoProjectRef = useRef<boolean>(
    hasExplicitNoProjectInSearch(window.location.search),
  );
  const initialProjectFromUrl = useMemo(
    () => initialIntent?.projectId ?? parseProjectFromSearch(window.location.search),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    explicitNoProjectRef.current ? null : initialProjectFromUrl,
  );
  const [pinnedProjectIds, setPinnedProjectIds] = useState<string[]>(() =>
    readInitialPinnedIds(),
  );
  const [recentProjectIds, setRecentProjectIds] = useState<string[]>(() =>
    initialProjectFromUrl ? [initialProjectFromUrl] : [],
  );

  // Project-aware workspace tabs (Step 1.2: tabs remember their project)
  const initialLeftTab = useMemo(
    () =>
      createWorkspaceTab(
        initialIntent?.section ?? 'summary',
        explicitNoProjectRef.current ? null : initialProjectFromUrl,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const initialRightTab = useMemo(
    () =>
      initialIntent?.rightSection
        ? createWorkspaceTab(
            initialIntent.rightSection,
            explicitNoProjectRef.current ? null : initialProjectFromUrl,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [openTabs, setOpenTabs] = useState<WorkspaceTab[]>(() => {
    const list: WorkspaceTab[] = [initialLeftTab];
    if (initialRightTab && initialRightTab.id !== initialLeftTab.id) {
      list.push(initialRightTab);
    }
    return list;
  });
  const [leftTabId, setLeftTabId] = useState<string>(initialLeftTab.id);
  const [rightTabId, setRightTabId] = useState<string | null>(initialRightTab?.id ?? null);
  const [splitOpen, setSplitOpen] = useState<boolean>(
    Boolean(initialIntent?.split || initialIntent?.rightSection),
  );
  const [activePane, setActivePane] = useState<'left' | 'right'>('left');
  const [splitPercent, setSplitPercent] = useState<number>(55);

  // Domain selection state
  const [activeRequestId, setActiveRequestId] = useState<string | null>(
    initialIntent?.requestId ?? null,
  );
  const [activeThreadId, setActiveThreadId] = useState<string>(
    initialIntent?.threadId ?? '',
  );
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);
  const [selectionSeed, setSelectionSeed] = useState<{
    category?: EquipmentCategory | 'all';
    airflow?: number;
    pressure?: number;
    tab?: 'modules' | 'catalog' | 'review';
    key: number;
  }>({ key: 0 });
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(null);

  // Top bar menus, modals & drawers
  const [openDropdown, setOpenDropdown] = useState<DropdownSectionId | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [contextPopoverOpen, setContextPopoverOpen] = useState(false);
  const [messagesDrawerOpen, setMessagesDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [newProjectWizardOpen, setNewProjectWizardOpen] = useState(false);
  const [settingsInitialGroup, setSettingsInitialGroup] =
    useState<ProjectSettingsGroupId>('general');
  const [calcProgramSeed, setCalcProgramSeed] = useState<CalcProgram | undefined>(undefined);

  const bellBtnRef = useRef<HTMLButtonElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedOnceRef = useRef(false);

  const closeAllChrome = useCallback(() => {
    setOpenDropdown(null);
    setSearchOpen(false);
    setContextPopoverOpen(false);
    setMessagesDrawerOpen(false);
    setNotifOpen(false);
    setProjectMenuOpen(false);
    setProfileMenuOpen(false);
    setMobileNavOpen(false);
    setNewProjectWizardOpen(false);
  }, []);

  // Persist pinned projects
  useEffect(() => {
    try {
      window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(pinnedProjectIds));
    } catch {
      // ignore storage quota errors
    }
  }, [pinnedProjectIds]);

  // Sync activeProjectId to browser URL (?project=<id>) when cabinet is visible
  useEffect(() => {
    if (!visible || !data) return;
    const nextUrl = buildUrlWithProject(
      window.location.pathname,
      window.location.search,
      activeProjectId,
    );
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [visible, data, activeProjectId]);

  const showActionError = useCallback((err: unknown) => {
    const msg =
      err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Не удалось выполнить операцию. Попробуйте ещё раз.';
    setActionError(msg);
  }, []);

  const reloadCabinet = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const next = await fetchCabinetBootstrap();
        setData(next);

        // Resolve initial project once projects are known
        let resolvedProjectId: string | null = activeProjectId;
        if (explicitNoProjectRef.current) {
          resolvedProjectId = null;
        } else if (resolvedProjectId && next.projects.some((p) => p.id === resolvedProjectId)) {
          // keep current valid project
        } else {
          resolvedProjectId = next.projects[0]?.id ?? null;
          setActiveProjectId(resolvedProjectId);
        }

        // Bind unbound initial bootstrap tab(s) to resolved default project on first load
        if (!hasLoadedOnceRef.current && resolvedProjectId) {
          setOpenTabs((prev) =>
            prev.map((tab) =>
              isProjectScopedSection(tab.section) && tab.projectId === null
                ? createWorkspaceTab(tab.section, resolvedProjectId)
                : tab,
            ),
          );
          setLeftTabId((prevId) =>
            prevId.endsWith(':none')
              ? prevId.replace(/:none$/, `:${resolvedProjectId}`)
              : prevId,
          );
          setRightTabId((prevId) =>
            prevId && prevId.endsWith(':none')
              ? prevId.replace(/:none$/, `:${resolvedProjectId}`)
              : prevId,
          );
          setRecentProjectIds((prev) => pushRecentProject(prev, resolvedProjectId));
        }

        setActiveThreadId((prev) => {
          if (prev && next.threads.some((t) => t.id === prev)) return prev;
          return next.threads[0]?.id ?? '';
        });
        setActiveRequestId((prev) =>
          prev && next.requests.some((r) => r.id === prev) ? prev : null,
        );
        hasLoadedOnceRef.current = true;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'FORBIDDEN') {
          onSignedOut();
          return;
        }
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
    },
    [activeProjectId, onSignedOut, showActionError],
  );

  useEffect(() => {
    void reloadCabinet(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Изменения других людей (ответ инженера, сообщение) подтягиваются,
  // когда пользователь возвращается во вкладку кабинета.
  const reloadRef = useRef(reloadCabinet);
  reloadRef.current = reloadCabinet;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reloadRef.current(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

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

  // Helper: select page-wide current project WITHOUT closing or mutating open tabs
  const selectCurrentProject = useCallback((projectId: string | null) => {
    explicitNoProjectRef.current = projectId === null;
    setActiveProjectId(projectId);
    if (projectId) {
      setRecentProjectIds((prev) => pushRecentProject(prev, projectId));
    }
  }, []);

  const handleTogglePinProject = useCallback((projectId: string) => {
    setPinnedProjectIds((prev) => togglePinnedProject(prev, projectId));
  }, []);

  // Navigation helper: opens/focuses a project-bound tab
  const navigateToSection = useCallback(
    (
      section: WorkspaceSection,
      options?: { beside?: boolean; projectId?: string | null },
    ) => {
      const targetProjectId =
        options && 'projectId' in options ? (options.projectId ?? null) : activeProjectId;

      const { tabs: nextTabs, tab } = openOrFocusTab(openTabs, section, targetProjectId);
      setOpenTabs(nextTabs);
      setMobileNavOpen(false);
      setOpenDropdown(null);

      if (options?.beside) {
        if (!splitOpen) {
          setSplitOpen(true);
          setRightTabId(tab.id);
          setActivePane('right');
        } else if (activePane === 'left') {
          setRightTabId(tab.id);
          setActivePane('right');
        } else {
          setLeftTabId(tab.id);
          setActivePane('left');
        }
        return;
      }

      if (splitOpen && activePane === 'right') {
        setRightTabId(tab.id);
      } else {
        setLeftTabId(tab.id);
        setActivePane('left');
      }
    },
    [activeProjectId, openTabs, splitOpen, activePane],
  );

  // Apply external navigation intents (from VezaPublicPortal)
  const lastAppliedTickRef = useRef<number>(0);
  useEffect(() => {
    if (navigationTick === 0 || navigationTick === lastAppliedTickRef.current) return;
    lastAppliedTickRef.current = navigationTick;
    if (!initialIntent) return;
    if (initialIntent.preserveIfLoaded && hasLoadedOnceRef.current) return;

    const intentProj =
      initialIntent.projectId !== undefined ? initialIntent.projectId : activeProjectId;
    if (initialIntent.projectId) {
      selectCurrentProject(initialIntent.projectId);
    }

    if (initialIntent.section) {
      const { tabs: t1, tab: left } = openOrFocusTab(
        openTabs,
        initialIntent.section,
        intentProj,
      );
      let nextTabs = t1;
      setLeftTabId(left.id);
      setActivePane('left');

      if (initialIntent.rightSection) {
        const { tabs: t2, tab: right } = openOrFocusTab(
          t1,
          initialIntent.rightSection,
          intentProj,
        );
        nextTabs = t2;
        setRightTabId(right.id);
        setSplitOpen(true);
      } else if (typeof initialIntent.split === 'boolean') {
        setSplitOpen(initialIntent.split);
      }
      setOpenTabs(nextTabs);
    }

    if (initialIntent.requestId) {
      setActiveRequestId(initialIntent.requestId);
    }
    if (initialIntent.threadId) {
      setActiveThreadId(initialIntent.threadId);
    }
  }, [navigationTick, initialIntent, activeProjectId, openTabs, selectCurrentProject]);

  // Keyboard shortcuts: Ctrl+P (Projects), Ctrl+K (Search), Ctrl+\ (Split), Esc (Close)
  useEffect(() => {
    if (!visible) return;
    const handleKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      if (mod && keyLower === 'p') {
        e.preventDefault();
        closeAllChrome();
        setProjectMenuOpen((v) => !v);
      } else if (mod && keyLower === 'k') {
        e.preventDefault();
        closeAllChrome();
        setSearchOpen((v) => !v);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setSplitOpen((prev) => {
          const next = !prev;
          if (next && !rightTabId) {
            const leftTab = openTabs.find((t) => t.id === leftTabId) ?? openTabs[0];
            const companionSec = getSectionMeta(leftTab?.section ?? 'summary').companion;
            const { tabs: updated, tab: compTab } = openOrFocusTab(
              openTabs,
              companionSec,
              activeProjectId,
            );
            setOpenTabs(updated);
            setRightTabId(compTab.id);
          }
          return next;
        });
      } else if (e.key === 'Escape' && !notifOpen) {
        if (
          searchOpen ||
          projectMenuOpen ||
          openDropdown ||
          profileMenuOpen ||
          messagesDrawerOpen ||
          contextPopoverOpen ||
          mobileNavOpen
        ) {
          e.preventDefault();
          closeAllChrome();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    visible,
    notifOpen,
    searchOpen,
    projectMenuOpen,
    openDropdown,
    profileMenuOpen,
    messagesDrawerOpen,
    contextPopoverOpen,
    mobileNavOpen,
    closeAllChrome,
    rightTabId,
    openTabs,
    leftTabId,
    activeProjectId,
  ]);

  const handleCloseTab = (tabId: string) => {
    const next = removeTab(openTabs, tabId);
    if (next.length === openTabs.length) return;
    setOpenTabs(next);
    if (leftTabId === tabId) {
      setLeftTabId(next[0].id);
    }
    if (splitOpen && rightTabId === tabId) {
      const fallback = next.find((t) => t.id !== (leftTabId === tabId ? next[0].id : leftTabId));
      if (fallback) {
        setRightTabId(fallback.id);
      } else {
        setSplitOpen(false);
        setRightTabId(null);
        setActivePane('left');
      }
    }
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
      const nextProjId =
        activeProjectId && next.projects.some((p) => p.id === activeProjectId)
          ? activeProjectId
          : next.projects[0]?.id ?? null;
      selectCurrentProject(nextProjId);
      setActiveThreadId(next.threads[0]?.id ?? '');
      setActiveRequestId(null);
    } catch (err) {
      showActionError(err);
    } finally {
      setSwitchingUser(false);
    }
  };

  const handleSignOut = useCallback(async () => {
    setProfileMenuOpen(false);
    try {
      await signOut();
    } finally {
      onSignedOut();
    }
  }, [onSignedOut]);

  const handleCreateProjectFromWizard = async (result: NewProjectWizardResult) => {
    setActionError(null);
    try {
      const created = await createProjectWithData(result);
      selectCurrentProject(created.id);
      await reloadCabinet(true);
      navigateToSection('summary', { projectId: created.id });
    } catch (err) {
      showActionError(err);
      throw err;
    }
  };

  const handleUpdateProjectSettings = async (
    projectId: string,
    patch: Partial<Omit<HvacProject, 'id'>>,
    options?: { impactGroup?: CalcImpactGroup; staleReason?: string },
  ) => {
    setActionError(null);
    try {
      await updateProject(projectId, patch, options);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleSaveProjectRooms = async (
    projectId: string,
    rooms: Room[],
    staleReason: string,
  ) => {
    setActionError(null);
    try {
      await saveProjectRooms(projectId, rooms, { staleReason });
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleSaveProjectSystems = async (
    projectId: string,
    systems: HvacSystem[],
    staleReason: string,
  ) => {
    setActionError(null);
    try {
      await saveProjectSystems(projectId, systems, { staleReason });
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleArchiveProject = async (projectId: string, archived: boolean) => {
    setActionError(null);
    try {
      await archiveProject(projectId, archived);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleTransferProject = async (projectId: string, targetOrgId: string) => {
    setActionError(null);
    try {
      await transferProjectOrganization(projectId, targetOrgId);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    setActionError(null);
    try {
      await deleteProject(projectId);
      const remaining = (data?.projects ?? []).filter((p) => p.id !== projectId);
      const fallbackId = remaining[0]?.id ?? null;
      selectCurrentProject(fallbackId);
      setOpenTabs((prev) => {
        const filtered = prev.filter((t) => t.projectId !== projectId);
        return filtered.length > 0 ? filtered : [createWorkspaceTab('projects', fallbackId)];
      });
      await reloadCabinet(true);
      navigateToSection('projects', { projectId: fallbackId });
    } catch (err) {
      showActionError(err);
    }
  };

  const openProjectSettingsFor = (
    projectId: string,
    group: ProjectSettingsGroupId = 'general',
  ) => {
    setSettingsInitialGroup(group);
    selectCurrentProject(projectId);
    navigateToSection('project_settings', { projectId });
  };

  const handleSaveCalculation = async (
    calc: Omit<SavedCalculation, 'id' | 'createdAt'> & { id?: string },
  ): Promise<SavedCalculation | null> => {
    setActionError(null);
    try {
      const saved = await saveCalculation({
        ...calc,
        projectId: calc.projectId || activeProjectId || data?.projects[0]?.id || '',
      });
      await reloadCabinet(true);
      return saved;
    } catch (err) {
      showActionError(err);
      return null;
    }
  };

  const handleApplyCalculationToSystem = async (params: {
    projectId: string;
    systemTag: string;
    calcId?: string;
    programTitle: string;
    revision: number;
    preliminary?: boolean;
    airflowM3h?: number;
    pressurePa?: number;
    heatKw?: number;
    coolKw?: number;
  }) => {
    setActionError(null);
    try {
      await applyCalculationToSystem(params);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleArchiveCalculation = async (calcId: string, archived: boolean) => {
    setActionError(null);
    try {
      await archiveCalculation(calcId, archived);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleDetachCalculation = async (calcId: string) => {
    setActionError(null);
    try {
      await detachCalculationFromChain(calcId);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleCreateSelectionRequirement = async (
    input: CreateRequirementInput,
    options?: { openSelectionBeside?: boolean },
  ): Promise<Requirement | null> => {
    setActionError(null);
    try {
      const created = await createRequirementFromCalc(input);
      setActiveRequirementId(created.id);
      setSelectionSeed((s) => ({
        ...s,
        tab: 'modules',
        key: s.key + 1,
      }));
      await reloadCabinet(true);
      if (options?.openSelectionBeside !== false) {
        navigateToSection('selection', {
          beside: true,
          projectId: created.projectId,
        });
      }
      return created;
    } catch (err) {
      showActionError(err);
      return null;
    }
  };

  const handleAcceptSelectionVariant = async (input: {
    requirementId: string;
    unitId: string;
    preferredExecution?: string;
  }): Promise<EquipmentPosition | null> => {
    setActionError(null);
    try {
      const { position } = await acceptSelectionVariant(input);
      await reloadCabinet(true);
      return position;
    } catch (err) {
      showActionError(err);
      return null;
    }
  };

  const handleReopenStaleRequirement = async (requirementId: string) => {
    setActionError(null);
    try {
      const updated = await reopenStaleRequirement(requirementId);
      setActiveRequirementId(updated.id);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleUpdatePositionAccessories = async (
    positionId: string,
    accessories: Accessory[],
  ) => {
    setActionError(null);
    try {
      await updatePositionAccessories(positionId, accessories);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleChangeVerificationPolicy = async (policy: VerificationPolicy) => {
    setActionError(null);
    try {
      await setVerificationPolicy(policy);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
    }
  };

  const handleReviewPosition = async (input: ReviewPositionInput) => {
    setActionError(null);
    try {
      await reviewEquipmentPosition(input);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
      throw err;
    }
  };

  const handleSplitPartialRequest = async (params: {
    sourceRequestId: string;
    selectedItemIds: string[];
    targetStatus: 'preliminary' | 'exact_review';
  }) => {
    setActionError(null);
    try {
      const { submitted } = await splitPartialRequestSubmission(params);
      setActiveRequestId(submitted.id);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
      throw err;
    }
  };

  const handleAddManualPosition = async (input: {
    projectId: string;
    systemTag: string;
    kind: string;
    model: string;
    supplier: string;
    airflowM3h?: number;
    pressurePa?: number;
    qty?: number;
    unit?: string;
    massKg?: number;
    execution?: string;
  }) => {
    setActionError(null);
    try {
      await addManualEquipmentPosition(input);
      await reloadCabinet(true);
    } catch (err) {
      showActionError(err);
      throw err;
    }
  };

  const handleCreateKpFromSpec = async (projectId: string) => {
    setActionError(null);
    const createdKp = await createKpRequestFromSpec(projectId);
    setActiveRequestId(createdKp.id);
    await reloadCabinet(true);
  };

  const handleCreateDraft = async (
    projectId?: string,
    initialItem?: Omit<RequestEquipmentItem, 'id'>,
    openBeside = false,
  ) => {
    setActionError(null);
    const targetProjectId = projectId ?? activeProjectId ?? data?.projects[0]?.id;
    try {
      const created = await createRequestDraft(targetProjectId, initialItem);
      setActiveRequestId(created.id);
      await reloadCabinet(true);
      navigateToSection('requests', {
        beside: openBeside,
        projectId: created.projectId,
      });
    } catch (err) {
      showActionError(err);
    }
  };

  const handleUpdateRequest = async (updated: SelectionRequest) => {
    setActionError(null);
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
      if (target.chObj) selectCurrentProject(target.chObj);
      if (target.ch) setActiveThreadId(target.ch);
      navigateToSection('communication', {
        beside: mode === 'beside',
        projectId: target.chObj ?? activeProjectId,
      });
    } else {
      if (target.projectId) selectCurrentProject(target.projectId);
      if (target.rq) setActiveRequestId(target.rq);
      navigateToSection('requests', {
        beside: mode === 'beside',
        projectId: target.projectId ?? activeProjectId,
      });
    }
  };

  const handleGlobalSearchHit = (hit: GlobalSearchHit, beside: boolean) => {
    if (hit.kind === 'project' && hit.projectId) {
      selectCurrentProject(hit.projectId);
      navigateToSection('summary', { beside, projectId: hit.projectId });
      return;
    }
    if (hit.requestId) {
      setActiveRequestId(hit.requestId);
    }
    if (hit.threadId) {
      void handleSelectThread(hit.threadId);
    }
    navigateToSection(hit.section ?? 'summary', {
      beside,
      projectId: hit.projectId ?? activeProjectId,
    });
  };

  const projectsById = useMemo(
    () => new Map((data?.projects ?? []).map((p) => [p.id, p])),
    [data],
  );

  const activeProject = useMemo(
    () => (activeProjectId ? projectsById.get(activeProjectId) ?? null : null),
    [projectsById, activeProjectId],
  );

  const leftTab = useMemo(
    () => openTabs.find((t) => t.id === leftTabId) ?? openTabs[0],
    [openTabs, leftTabId],
  );

  const rightTab = useMemo(
    () => (rightTabId ? openTabs.find((t) => t.id === rightTabId) ?? null : null),
    [openTabs, rightTabId],
  );

  const focusedTab = splitOpen && activePane === 'right' && rightTab ? rightTab : leftTab;
  const currentSectionForHighlight = focusedTab?.section ?? 'summary';

  const draftCount = useMemo(
    () =>
      (data?.requests ?? []).filter(
        (r) =>
          r.status === 'draft' &&
          (!activeProjectId || r.projectId === activeProjectId),
      ).length,
    [data, activeProjectId],
  );

  const unreadMessagesCount = useMemo(
    () => (data?.threads ?? []).reduce((sum, t) => sum + t.unreadCount, 0),
    [data],
  );

  // Count how many open tabs share each section so we only append short project name when helpful
  const sectionTabCounts = useMemo(() => {
    const counts = new Map<WorkspaceSection, number>();
    for (const t of openTabs) {
      counts.set(t.section, (counts.get(t.section) ?? 0) + 1);
    }
    return counts;
  }, [openTabs]);

  const renderSection = (tab: WorkspaceTab, compact: boolean) => {
    if (!data) return null;

    const tabProject = tab.projectId ? projectsById.get(tab.projectId) ?? null : null;
    const canWriteProject = can(
      data.currentUser,
      'request:write',
      tabProject ?? activeProject ?? data.projects[0],
    );
    const canCreateProj = can(data.currentUser, 'project:create');
    const canWriteInternal = can(data.currentUser, 'internal_note:write');

    switch (tab.section) {
      case 'summary':
        return (
          <SummarySection
            currentUser={data.currentUser}
            activeProject={tabProject}
            projects={data.projects}
            requests={data.requests}
            calculations={data.calculations}
            threads={data.threads}
            events={data.events}
            onOpenSection={(sec, opts) =>
              navigateToSection(sec, { ...opts, projectId: tab.projectId })
            }
            onOpenRequest={(reqId, beside) => {
              const req = data.requests.find((r) => r.id === reqId);
              setActiveRequestId(reqId);
              navigateToSection('requests', {
                beside,
                projectId: req?.projectId ?? tab.projectId,
              });
            }}
            onOpenThread={(threadId, beside) => {
              const thr = data.threads.find((t) => t.id === threadId);
              void handleSelectThread(threadId);
              navigateToSection('communication', {
                beside,
                projectId: thr?.projectId ?? tab.projectId,
              });
            }}
            onCreateDraft={() => {
              void handleCreateDraft(activeProjectId ?? undefined, undefined, false);
            }}
          />
        );

      case 'projects':
        return (
          <ProjectsSection
            projects={data.projects}
            activeProjectId={activeProjectId}
            rooms={data.rooms}
            systems={data.systems}
            requests={data.requests}
            calculations={data.calculations}
            canCreate={canCreateProj}
            onSelectActiveProject={(projId) => selectCurrentProject(projId)}
            onOpenNewProjectWizard={() => {
              closeAllChrome();
              setNewProjectWizardOpen(true);
            }}
            onOpenProjectSettings={(projId, group) =>
              openProjectSettingsFor(projId, group ?? 'general')
            }
            onOpenProjectRequests={(projId) => {
              selectCurrentProject(projId);
              setActiveRequestId(null);
              navigateToSection('requests', { beside: true, projectId: projId });
            }}
            onCreateDraftForProject={(projId) => {
              selectCurrentProject(projId);
              void handleCreateDraft(projId, undefined, true);
            }}
          />
        );

      case 'project_settings': {
        const settingsProject = tabProject ?? activeProject ?? data.projects[0] ?? null;
        return (
          <ProjectSettingsSection
            project={settingsProject}
            rooms={data.rooms}
            systems={data.systems}
            calculations={data.calculations}
            users={data.users}
            organizations={data.organizations}
            currentUser={data.currentUser}
            canEdit={can(data.currentUser, 'project:edit', settingsProject ?? undefined)}
            canArchive={can(data.currentUser, 'project:archive', settingsProject ?? undefined)}
            canDelete={can(data.currentUser, 'project:delete', settingsProject ?? undefined)}
            canSee1C={can(data.currentUser, 'crm_1c:read')}
            initialGroup={settingsInitialGroup}
            onSaveProject={handleUpdateProjectSettings}
            onSaveRooms={handleSaveProjectRooms}
            onSaveSystems={handleSaveProjectSystems}
            onArchiveProject={handleArchiveProject}
            onTransferProject={handleTransferProject}
            onDeleteProject={handleDeleteProject}
            onOpenInvites={() => navigateToSection('invites')}
          />
        );
      }

      case 'calculations':
        return (
          <CalculationsSection
            projects={data.projects}
            rooms={data.rooms}
            systems={data.systems}
            catalog={data.catalog}
            calculations={data.calculations}
            activeProjectId={tab.projectId}
            initialProgram={calcProgramSeed}
            canWrite={canWriteProject}
            compact={compact}
            onSaveCalculation={handleSaveCalculation}
            onApplyToSystem={handleApplyCalculationToSystem}
            onArchiveCalculation={handleArchiveCalculation}
            onDetachCalculation={handleDetachCalculation}
            onTransferToDraft={(item, projId) => {
              void handleCreateDraft(projId || activeProjectId || undefined, item, true);
            }}
            onOpenSelectionWithAirflow={(airflowM3h, pressurePa) => {
              setSelectionSeed((s) => ({
                category: 'ahu',
                airflow: airflowM3h,
                pressure: pressurePa,
                tab: 'catalog',
                key: s.key + 1,
              }));
              navigateToSection('selection', { beside: true, projectId: tab.projectId });
            }}
            onCreateSelectionRequirement={async (params) => {
              await handleCreateSelectionRequirement(params, { openSelectionBeside: true });
            }}
            onOpenSettingsBeside={(projId, group) => {
              setSettingsInitialGroup(group ?? 'climate');
              navigateToSection('project_settings', { beside: true, projectId: projId });
            }}
            onSendCalcToChat={(projId, summaryText) => {
              const targetThread =
                data.threads.find((t) => t.projectId === projId) ?? data.threads[0];
              if (targetThread) setActiveThreadId(targetThread.id);
              setChatPrefill(summaryText);
              navigateToSection('communication', {
                beside: true,
                projectId: targetThread?.projectId ?? projId,
              });
            }}
          />
        );

      case 'selection':
        return (
          <SelectionSection
            catalog={data.catalog}
            projects={data.projects}
            requirements={data.requirements}
            positions={data.positions}
            verificationPolicy={data.verificationPolicy}
            activeRequirementId={activeRequirementId}
            activeProjectId={tab.projectId ?? activeProjectId}
            canWrite={canWriteProject}
            initialCategory={selectionSeed.category ?? 'all'}
            initialAirflow={selectionSeed.airflow}
            initialPressure={selectionSeed.pressure}
            initialTab={selectionSeed.tab}
            onSelectRequirement={(id) => setActiveRequirementId(id)}
            onCreateManualRequirement={(input) =>
              handleCreateSelectionRequirement(input, { openSelectionBeside: false })
            }
            onAcceptVariant={handleAcceptSelectionVariant}
            onReopenStaleRequirement={handleReopenStaleRequirement}
            onUpdatePositionAccessories={handleUpdatePositionAccessories}
            onChangeVerificationPolicy={handleChangeVerificationPolicy}
            onReviewPosition={handleReviewPosition}
            onAddUnitToDraft={(item, projId) => {
              void handleCreateDraft(projId || activeProjectId || undefined, item, true);
            }}
            onDiscussUnitInChat={(unit: VezaCatalogUnit, airflowM3h?: number, pressurePa?: number) => {
              const targetThread =
                data.threads.find((t) => t.projectId === (tab.projectId ?? activeProjectId)) ??
                data.threads[0];
              if (targetThread) setActiveThreadId(targetThread.id);
              setChatPrefill(
                `Прошу проверить подбор ${unit.model} (${unit.series}) на L = ${airflowM3h ?? '—'} м³/ч${pressurePa ? `, ΔP = ${pressurePa} Па` : ' (напор уточняется)'}.`,
              );
              navigateToSection('communication', {
                beside: true,
                projectId: targetThread?.projectId ?? tab.projectId,
              });
            }}
            onDiscussPositionInChat={(pos) => {
              const targetThread =
                data.threads.find((t) => t.projectId === pos.projectId) ?? data.threads[0];
              if (targetThread) setActiveThreadId(targetThread.id);
              setChatPrefill(
                `Позиция ${pos.systemTag} (${pos.model}, ${pos.moduleName ?? 'ВЕЗА'} ${pos.moduleVersion ?? ''}, требование ред. ${pos.requirementRevision ?? 1}): L = ${pos.operatingPoint?.airflowM3h ?? '—'} м³/ч${pos.operatingPoint?.pressurePa ? `, Pсв = ${pos.operatingPoint.pressurePa} Па` : ''}. Прошу проверить комплектацию.`,
              );
              navigateToSection('communication', {
                beside: true,
                projectId: targetThread?.projectId ?? pos.projectId,
              });
            }}
          />
        );

      case 'equipment': {
        const equipProject = tabProject ?? activeProject ?? data.projects[0] ?? null;
        return (
          <EquipmentSection
            project={equipProject}
            positions={data.positions}
            requests={data.requests}
            systems={data.systems}
            rooms={data.rooms}
            calculations={data.calculations}
            verificationPolicy={data.verificationPolicy}
            canWrite={canWriteProject}
            onUpdatePositionAccessories={handleUpdatePositionAccessories}
            onAddManualPosition={handleAddManualPosition}
            onCreateKpFromSpec={handleCreateKpFromSpec}
            onOpenSelection={() => {
              setSelectionSeed((s) => ({ ...s, tab: 'review', key: s.key + 1 }));
              navigateToSection('selection', {
                beside: true,
                projectId: equipProject?.id ?? tab.projectId,
              });
            }}
            onDiscussPosition={(pos) => {
              const targetThread =
                data.threads.find((t) => t.projectId === pos.projectId) ?? data.threads[0];
              if (targetThread) setActiveThreadId(targetThread.id);
              setChatPrefill(
                `Позиция ${pos.systemTag} (${pos.model ?? pos.kind}) из спецификации: прошу проверить комплектацию и статус.`,
              );
              navigateToSection('communication', {
                beside: true,
                projectId: targetThread?.projectId ?? pos.projectId,
              });
            }}
          />
        );
      }

      case 'requests':
        return (
          <RequestsSection
            requests={data.requests}
            projects={data.projects}
            activeRequestId={activeRequestId}
            projectFilterId={tab.projectId}
            canWrite={canWriteProject}
            compact={compact}
            onClearProjectFilter={() =>
              navigateToSection('requests', { projectId: null })
            }
            onSelectRequest={(id) => setActiveRequestId(id)}
            onCreateDraft={(projId) => {
              void handleCreateDraft(projId ?? activeProjectId ?? undefined);
            }}
            onUpdateRequest={(req) => {
              void handleUpdateRequest(req);
            }}
            onSplitPartialRequest={handleSplitPartialRequest}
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
              navigateToSection('communication', {
                beside: true,
                projectId: req.projectId,
              });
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
              const req = data.requests.find((r) => r.id === reqId);
              setActiveRequestId(reqId);
              navigateToSection('requests', {
                beside: true,
                projectId: req?.projectId ?? tab.projectId,
              });
            }}
          />
        );

      case 'profile':
        return (
          <ProfileSection
            currentUser={data.currentUser}
            sessions={data.sessions}
            onRefresh={() => reloadCabinet(true)}
            onSignOut={() => {
              void handleSignOut();
            }}
          />
        );

      case 'invites':
        return (
          <InvitesSection
            currentUser={data.currentUser}
            organizations={data.organizations}
            invites={data.invites}
            onRefresh={() => reloadCabinet(true)}
            onOpenInviteLink={onOpenInvitePreview}
          />
        );
    }
  };

  // Thin foreign-project banner rendered under pane header when tab belongs to another project (§1.1)
  const renderForeignProjectStrip = (tab: WorkspaceTab) => {
    if (!isForeignProjectTab(tab, activeProjectId)) return null;
    const tabProject = tab.projectId ? projectsById.get(tab.projectId) ?? null : null;
    const tabProjectName = tabProject
      ? tabProject.shortName || tabProject.name
      : 'Без проекта';

    return (
      <div
        role="status"
        className="shrink-0 px-4 py-1.5 bg-[var(--amber-soft)] border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--amber-text)]"
      >
        <div className="inline-flex items-center gap-2 min-w-0">
          {tabProject ? (
            <span
              className="w-2 h-2 rounded-[2px] rotate-45 shrink-0"
              style={{ backgroundColor: tabProject.color ?? 'var(--amber)' }}
              aria-hidden="true"
            />
          ) : (
            <CircleDashed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            Это вкладка {tabProject ? `проекта «${tabProjectName}»` : 'режима «Без проекта»'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => selectCurrentProject(tab.projectId)}
            className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--line-2)] text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--hover)] whitespace-nowrap cursor-pointer"
          >
            Сделать проект текущим
          </button>
          {activeProject && (
            <button
              type="button"
              onClick={() =>
                navigateToSection(tab.section, { projectId: activeProject.id })
              }
              className="text-[11px] font-medium underline hover:opacity-80 whitespace-nowrap cursor-pointer"
            >
              Открыть для «{activeProject.shortName || activeProject.name}»
            </button>
          )}
        </div>
      </div>
    );
  };

  if (!visible) return null;

  const canCreateProject = Boolean(data && can(data.currentUser, 'project:create'));
  const canWriteActive = Boolean(
    data && can(data.currentUser, 'request:write', activeProject ?? data.projects[0]),
  );

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[var(--desk)] text-[var(--text)] overflow-hidden">
      {/* Top Bar — 52px single-row Flux chrome per docs/tz/tz-2.md §1 */}
      <header className="h-[52px] shrink-0 bg-[var(--surface)] border-b border-[var(--line)] px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
        {/* Left: Brand + Primary Sections with expanding panels */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onBackToPortal}
            title="Вернуться на портал ВЕЗА"
            className="text-base font-extrabold tracking-tight text-[var(--text)] hover:text-[var(--accent)] px-1.5 py-1 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            ВЕЗА
          </button>

          <span className="h-4 w-px bg-[var(--line)] shrink-0" aria-hidden="true" />

          {/* Desktop sections with dropdown panels */}
          <nav
            aria-label="Разделы кабинета"
            className="hidden lg:flex items-center gap-0.5 min-w-0"
          >
            {TOP_BAR_SECTIONS.map((sec) => {
              const isActive = currentSectionForHighlight === sec.id;
              const isInOtherPane =
                splitOpen &&
                (leftTab?.section === sec.id || rightTab?.section === sec.id) &&
                !isActive;
              const count = sec.id === 'requests' ? draftCount : 0;
              const isDropdownOpen = sec.hasDropdown && openDropdown === sec.hasDropdown;

              return (
                <div key={sec.id} className="relative flex items-center shrink-0">
                  <div
                    className={`inline-flex items-center rounded-md transition-colors ${
                      isActive || isDropdownOpen
                        ? 'bg-[var(--sel)] text-[var(--accent)]'
                        : isInOtherPane
                          ? 'bg-[var(--hover)] text-[var(--text)]'
                          : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenDropdown(null);
                        navigateToSection(sec.id);
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      className={`inline-flex items-center gap-1.5 py-1.5 text-[13px] whitespace-nowrap cursor-pointer ${
                        sec.hasDropdown ? 'pl-2.5 pr-1' : 'px-2.5'
                      } ${isActive ? 'font-semibold' : 'font-medium'}`}
                    >
                      <span>{sec.shortLabel}</span>
                      {count > 0 && (
                        <span className="font-mono-tech text-[11px] font-semibold px-1.5 py-px rounded bg-[var(--amber-soft)] text-[var(--amber-text)]">
                          {count}
                        </span>
                      )}
                    </button>

                    {sec.hasDropdown && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = sec.hasDropdown!;
                          const willOpen = openDropdown !== target;
                          closeAllChrome();
                          if (willOpen) setOpenDropdown(target);
                        }}
                        aria-label={`Меню раздела ${sec.label}`}
                        aria-expanded={Boolean(isDropdownOpen)}
                        aria-haspopup="menu"
                        className="pr-1.5 pl-0.5 py-1.5 opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        <ChevronDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  {isDropdownOpen && data && sec.hasDropdown && (
                    <SectionDropdownMenu
                      section={sec.hasDropdown}
                      currentProject={activeProject}
                      projects={data.projects}
                      requests={data.requests}
                      calculations={data.calculations}
                      canCreateProject={canCreateProject}
                      canWrite={canWriteActive}
                      onClose={() => setOpenDropdown(null)}
                      onOpenSection={navigateToSection}
                      onSelectProject={selectCurrentProject}
                      onOpenNewProjectWizard={() => {
                        closeAllChrome();
                        setNewProjectWizardOpen(true);
                      }}
                      onCreateDraft={() => {
                        void handleCreateDraft(activeProjectId ?? undefined);
                      }}
                      onOpenRequest={(reqId, projId, beside) => {
                        setActiveRequestId(reqId);
                        navigateToSection('requests', { beside, projectId: projId });
                      }}
                      onOpenSelectionCategory={(category, beside) => {
                        setSelectionSeed((s) => ({
                          category,
                          key: s.key + 1,
                        }));
                        navigateToSection('selection', { beside });
                      }}
                      onOpenCalcProgram={(prog) => {
                        setCalcProgramSeed(prog);
                        navigateToSection('calculations');
                      }}
                    />
                  )}
                </div>
              );
            })}
          </nav>

          {/* Compact / mobile sections menu */}
          <div className="relative lg:hidden">
            <button
              type="button"
              onClick={() => {
                const willOpen = !mobileNavOpen;
                closeAllChrome();
                setMobileNavOpen(willOpen);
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
                className="absolute left-0 top-[calc(100%+6px)] w-60 bg-[var(--surface)] border border-[var(--line-2)] rounded-xl py-1.5 z-50"
                style={{ boxShadow: 'var(--shadow-pop)' }}
              >
                {MOBILE_PRIMARY_SECTIONS.map((sec) => {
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
                <div className="my-1.5 border-t border-[var(--line)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigateToSection('profile')}
                  className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                    currentSectionForHighlight === 'profile'
                      ? 'bg-[var(--sel)] text-[var(--accent)] font-semibold'
                      : 'text-[var(--text)] hover:bg-[var(--hover)]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Мой профиль и устройства</span>
                </button>
                {data && can(data.currentUser, 'invite:read') && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigateToSection('invites')}
                    className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                      currentSectionForHighlight === 'invites'
                        ? 'bg-[var(--sel)] text-[var(--accent)] font-semibold'
                        : 'text-[var(--text)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Приглашения и организации</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right (§1 order): [Поиск · Ctrl+K]  ✦  💬  🔔  [◆ Проект · Стадия ▾ | АК] */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Global Search (Ctrl+K) */}
          <button
            type="button"
            onClick={() => {
              closeAllChrome();
              setSearchOpen(true);
            }}
            aria-label="Поиск по кабинету (Ctrl+K)"
            title="Поиск по кабинету (Ctrl+K)"
            className="inline-flex items-center gap-1.5 h-8 px-2 xl:px-2.5 text-xs text-[var(--text-2)] hover:text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden xl:inline">Поиск</span>
            <kbd className="hidden xl:inline-block ml-1 px-1 py-px text-[10px] font-mono-tech text-[var(--text-3)] bg-[var(--surface)] border border-[var(--line)] rounded">
              Ctrl+K
            </kbd>
          </button>

          {/* ✦ Contextual quick actions / Assistant stub (desktop/tablet) */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => {
                const willOpen = !contextPopoverOpen;
                closeAllChrome();
                setContextPopoverOpen(willOpen);
              }}
              aria-label="Помощник и быстрые действия"
              aria-expanded={contextPopoverOpen}
              aria-haspopup="dialog"
              title="Помощник ВЕЗА · быстрые действия"
              className={`inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors cursor-pointer ${
                contextPopoverOpen
                  ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <QuickContextPopover
              open={contextPopoverOpen}
              currentProject={activeProject}
              activeSectionLabel={getSectionMeta(currentSectionForHighlight).label}
              canWrite={canWriteActive}
              onClose={() => setContextPopoverOpen(false)}
              onCreateDraft={() => {
                void handleCreateDraft(activeProjectId ?? undefined);
              }}
              onOpenSection={(sec, beside) => navigateToSection(sec, { beside })}
            />
          </div>

          {/* 💬 Messages quick drawer */}
          <button
            type="button"
            onClick={() => {
              const willOpen = !messagesDrawerOpen;
              closeAllChrome();
              setMessagesDrawerOpen(willOpen);
            }}
            aria-label="Сообщения ВЕЗА"
            aria-expanded={messagesDrawerOpen}
            aria-haspopup="dialog"
            title="Сообщения ВЕЗА ↔ проектировщик"
            className={`relative inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors cursor-pointer ${
              messagesDrawerOpen || currentSectionForHighlight === 'communication'
                ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)]'
                : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
            }`}
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            {unreadMessagesCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-[var(--accent-on)] text-[10px] font-bold font-mono-tech flex items-center justify-center">
                {unreadMessagesCount}
              </span>
            )}
          </button>

          {/* 🔔 Notifications Bell */}
          <button
            ref={bellBtnRef}
            type="button"
            onClick={() => {
              const willOpen = !notifOpen;
              closeAllChrome();
              setNotifOpen(willOpen);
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

          {/* Combined [◆ Project · Stage ▾ | Profile] control */}
          {data && (
            <div
              className={`relative flex items-center h-8 bg-[var(--side)] rounded-md ${
                activeProject
                  ? 'border border-[var(--line)]'
                  : 'border border-dashed border-[var(--line-2)]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  const willOpen = !projectMenuOpen;
                  closeAllChrome();
                  setProjectMenuOpen(willOpen);
                }}
                aria-label="Меню проектов (Ctrl+P)"
                aria-expanded={projectMenuOpen}
                aria-haspopup="dialog"
                title={
                  activeProject
                    ? `${activeProject.name} (${activeProject.stage}) · Ctrl+P`
                    : 'Без проекта — быстрые расчёты · Ctrl+P'
                }
                className="h-full inline-flex items-center gap-1.5 pl-2.5 pr-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--hover)] rounded-l-md transition-colors whitespace-nowrap cursor-pointer max-w-[140px] sm:max-w-[230px]"
              >
                {activeProject ? (
                  <>
                    <span
                      className="w-2 h-2 rounded-[2px] rotate-45 shrink-0"
                      style={{ backgroundColor: activeProject.color ?? 'var(--accent)' }}
                      aria-hidden="true"
                    />
                    <span className="truncate hidden sm:inline">
                      {activeProject.shortName || activeProject.name}
                    </span>
                    <span className="hidden md:inline text-[11px] text-[var(--text-3)] shrink-0">
                      · {activeProject.stage}
                    </span>
                  </>
                ) : (
                  <>
                    <CircleDashed
                      className="w-3.5 h-3.5 text-[var(--text-3)] shrink-0"
                      aria-hidden="true"
                    />
                    <span className="truncate hidden sm:inline text-[var(--text-2)]">
                      Без проекта
                    </span>
                  </>
                )}
                <ChevronDown className="w-3 h-3 text-[var(--text-3)] shrink-0" aria-hidden="true" />
              </button>

              <span className="h-4 w-px bg-[var(--line)] shrink-0" aria-hidden="true" />

              <button
                type="button"
                onClick={() => {
                  const willOpen = !profileMenuOpen;
                  closeAllChrome();
                  setProfileMenuOpen(willOpen);
                }}
                aria-label="Профиль, тема и роль"
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="h-full inline-flex items-center justify-center px-2.5 text-[11px] font-bold text-[var(--accent)] hover:bg-[var(--hover)] rounded-r-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {switchingUser ? '…' : data.currentUser.initials}
              </button>

              {/* 400px Project Menu Popover (Ctrl+P) */}
              <ProjectMenuPopover
                open={projectMenuOpen}
                projects={data.projects}
                currentProjectId={activeProjectId}
                pinnedProjectIds={pinnedProjectIds}
                recentProjectIds={recentProjectIds}
                requests={data.requests}
                calculations={data.calculations}
                threads={data.threads}
                canCreateProject={canCreateProject}
                onClose={() => setProjectMenuOpen(false)}
                onSelectProject={selectCurrentProject}
                onTogglePin={handleTogglePinProject}
                onOpenProjectSection={(sec, projId) => {
                  if (sec === 'project_settings') {
                    setSettingsInitialGroup('general');
                  }
                  navigateToSection(sec, { projectId: projId });
                }}
                onOpenNewProject={() => {
                  closeAllChrome();
                  setNewProjectWizardOpen(true);
                }}
              />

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

                  {/* Account & Access Navigation */}
                  <div className="px-2 py-1.5 border-b border-[var(--line)] space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        navigateToSection('profile');
                      }}
                      className={`w-full px-2.5 py-2 text-left text-xs font-medium rounded-lg flex items-center gap-2 transition-colors cursor-pointer ${
                        currentSectionForHighlight === 'profile'
                          ? 'bg-[var(--sel)] text-[var(--accent)] font-semibold'
                          : 'text-[var(--text)] hover:bg-[var(--hover)]'
                      }`}
                    >
                      <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Мой профиль и устройства</span>
                    </button>

                    {can(data.currentUser, 'invite:read') && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          navigateToSection('invites');
                        }}
                        className={`w-full px-2.5 py-2 text-left text-xs font-medium rounded-lg flex items-center gap-2 transition-colors cursor-pointer ${
                          currentSectionForHighlight === 'invites'
                            ? 'bg-[var(--sel)] text-[var(--accent)] font-semibold'
                            : 'text-[var(--text)] hover:bg-[var(--hover)]'
                        }`}
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Приглашения и организации</span>
                      </button>
                    )}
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

                  {DEMO_MODE && (
                  <div className="px-3.5 py-2.5 border-b border-[var(--line)]">
                    <p className="text-[11px] font-semibold text-[var(--text-3)] mb-1.5">
                      Переключить роль (7 ролей пилота)
                    </p>
                    <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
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
                  )}

                  {/* Footer actions */}
                  <div className="px-2 pt-1.5 space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onBackToPortal();
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>На главный сайт ВЕЗА</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        void handleSignOut();
                      }}
                      className="w-full px-2.5 py-2 text-left text-xs font-medium text-[var(--rose-text)] hover:bg-[var(--rose-soft)] rounded-lg flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Выйти из аккаунта</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Workspace Tabs Strip — project-remembering tabs (no project selector here per §1) */}
      <div className="h-9 shrink-0 bg-[var(--side)] border-b border-[var(--line)] px-3 sm:px-4 flex items-center justify-between gap-2 overflow-hidden">
        <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto">
          {openTabs.map((tab) => {
            const meta = getSectionMeta(tab.section);
            const Icon = meta.icon;
            const tabProject = tab.projectId ? projectsById.get(tab.projectId) ?? null : null;
            const isForeign = isForeignProjectTab(tab, activeProjectId);
            const isFocused = focusedTab?.id === tab.id;
            const isVisible =
              leftTab?.id === tab.id || (splitOpen && rightTab?.id === tab.id);
            const showProjectHint =
              (sectionTabCounts.get(tab.section) ?? 0) > 1 || isForeign;

            const tooltip = isProjectScopedSection(tab.section)
              ? tabProject
                ? `Проект: ${tabProject.name}`
                : 'Без проекта'
              : meta.label;

            return (
              <div
                key={tab.id}
                title={tooltip}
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
                    if (splitOpen && rightTab?.id === tab.id) {
                      setActivePane('right');
                    } else if (leftTab?.id === tab.id) {
                      setActivePane('left');
                    } else if (splitOpen && activePane === 'right') {
                      setRightTabId(tab.id);
                    } else {
                      setLeftTabId(tab.id);
                      setActivePane('left');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {isProjectScopedSection(tab.section) &&
                    (tabProject ? (
                      <span
                        className="w-1.5 h-1.5 rounded-[1.5px] rotate-45 shrink-0"
                        style={{ backgroundColor: tabProject.color ?? 'var(--accent)' }}
                        aria-hidden="true"
                      />
                    ) : (
                      <CircleDashed
                        className="w-3 h-3 text-[var(--text-3)] shrink-0"
                        aria-hidden="true"
                      />
                    ))}
                  <Icon className="w-3.5 h-3.5 text-[var(--text-3)]" aria-hidden="true" />
                  <span>{meta.shortLabel}</span>
                  {showProjectHint && (
                    <span
                      className={`text-[10px] font-normal max-w-[100px] truncate ${
                        isForeign ? 'text-[var(--amber-text)]' : 'text-[var(--text-3)]'
                      }`}
                    >
                      · {tabProject ? tabProject.shortName || tabProject.name : 'без проекта'}
                    </span>
                  )}
                </button>
                {openTabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleCloseTab(tab.id)}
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

        {/* Right of tab strip: Dual-pane toggle (Ctrl+\) */}
        <button
          type="button"
          onClick={() => {
            if (!splitOpen) {
              const companionSec = getSectionMeta(leftTab?.section ?? 'summary').companion;
              const { tabs: updated, tab: compTab } = openOrFocusTab(
                openTabs,
                companionSec,
                activeProjectId,
              );
              setOpenTabs(updated);
              setRightTabId(compTab.id);
              setSplitOpen(true);
              setActivePane('right');
            } else {
              setSplitOpen(false);
              setActivePane('left');
            }
          }}
          aria-pressed={splitOpen}
          title="Открыть два раздела рядом (Ctrl+\)"
          className={`inline-flex items-center gap-1.5 h-7 px-2 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            splitOpen
              ? 'bg-[var(--sel)] border-[var(--accent)] text-[var(--accent)] font-semibold'
              : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
          }`}
        >
          <Columns2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Две панели</span>
        </button>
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
      {splitOpen && leftTab && rightTab && (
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
            1 · {getSectionMeta(leftTab.section).shortLabel}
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
            2 · {getSectionMeta(rightTab.section).shortLabel}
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
            {leftTab && (
              <section
                aria-label={`Основная панель: ${getSectionMeta(leftTab.section).label}`}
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
                      {getSectionMeta(leftTab.section).label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!splitOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          const companion = getSectionMeta(leftTab.section).companion;
                          const { tabs: updated, tab: compTab } = openOrFocusTab(
                            openTabs,
                            companion,
                            activeProjectId,
                          );
                          setOpenTabs(updated);
                          setRightTabId(compTab.id);
                          setSplitOpen(true);
                          setActivePane('right');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--accent)] hover:bg-[var(--hover)] rounded transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Columns2 className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">
                          Рядом: {getSectionMeta(getSectionMeta(leftTab.section).companion).shortLabel}
                        </span>
                      </button>
                    ) : (
                      rightTab && (
                        <button
                          type="button"
                          onClick={() => {
                            setLeftTabId(rightTab.id);
                            setRightTabId(leftTab.id);
                          }}
                          title="Поменять панели местами"
                          aria-label="Поменять панели местами"
                          className="p-1 text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded transition-colors cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Foreign-project strip (Step 1.2) */}
                {renderForeignProjectStrip(leftTab)}

                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                  <div className={splitOpen ? '' : 'max-w-[1200px] mx-auto'}>
                    <ErrorBoundary key={`left-${leftTab.id}-${data?.currentUser.id}`}>
                      {renderSection(leftTab, splitOpen)}
                    </ErrorBoundary>
                  </div>
                </div>
              </section>
            )}

            {/* Draggable vertical divider */}
            {splitOpen && rightTab && (
              <div
                role="separator"
                data-testid="split-pane-divider"
                aria-orientation="vertical"
                aria-label="Изменить ширину панелей"
                aria-valuemin={30}
                aria-valuemax={70}
                aria-valuenow={splitPercent}
                tabIndex={0}
                title="Потяните, чтобы изменить ширину панелей (двойной клик — 50/50)"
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
                className="group hidden md:flex w-2.5 shrink-0 bg-[var(--desk)] hover:bg-[var(--accent-soft)] focus-visible:bg-[var(--accent-soft)] border-x border-[var(--line)] hover:border-[var(--accent)]/50 cursor-col-resize select-none items-center justify-center transition-colors outline-none"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none flex flex-col items-center justify-center gap-1 py-2 px-0.5 rounded-full"
                >
                  <span className="w-1 h-1 rounded-full bg-[var(--text-3)]/70 group-hover:bg-[var(--accent)] group-focus-visible:bg-[var(--accent)] transition-colors" />
                  <span className="w-1 h-1 rounded-full bg-[var(--text-3)]/70 group-hover:bg-[var(--accent)] group-focus-visible:bg-[var(--accent)] transition-colors" />
                  <span className="w-1 h-1 rounded-full bg-[var(--text-3)]/70 group-hover:bg-[var(--accent)] group-focus-visible:bg-[var(--accent)] transition-colors" />
                </span>
              </div>
            )}

            {/* Right / Companion Pane */}
            {splitOpen && rightTab && (
              <section
                aria-label={`Вторая панель: ${getSectionMeta(rightTab.section).label}`}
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
                      {getSectionMeta(rightTab.section).label}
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

                {/* Foreign-project strip */}
                {renderForeignProjectStrip(rightTab)}

                <div className="flex-1 overflow-y-auto p-4 sm:p-5">
                  <ErrorBoundary key={`right-${rightTab.id}-${data?.currentUser.id}`}>
                    {renderSection(rightTab, true)}
                  </ErrorBoundary>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Global Search Modal (Ctrl+K) */}
      {data && (
        <GlobalSearchModal
          open={searchOpen}
          projects={data.projects}
          requests={data.requests}
          calculations={data.calculations}
          threads={data.threads}
          catalog={data.catalog}
          onClose={() => setSearchOpen(false)}
          onSelectHit={handleGlobalSearchHit}
        />
      )}

      {/* Quick Messages Drawer (💬) */}
      {data && (
        <QuickMessagesDrawer
          open={messagesDrawerOpen}
          threads={data.threads}
          projects={data.projects}
          currentProjectId={activeProjectId}
          onClose={() => setMessagesDrawerOpen(false)}
          onOpenThread={(threadId, beside) => {
            const thr = data.threads.find((t) => t.id === threadId);
            void handleSelectThread(threadId);
            navigateToSection('communication', {
              beside,
              projectId: thr?.projectId ?? activeProjectId,
            });
          }}
          onOpenAllMessages={(beside) => {
            navigateToSection('communication', { beside });
          }}
        />
      )}

      {/* Notifications Popover Center (🔔) */}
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
      {/* 3-Step New Project Wizard (§1.4) */}
      {data && (
        <NewProjectWizardModal
          open={newProjectWizardOpen}
          currentUser={data.currentUser}
          colleagues={data.users}
          onClose={() => setNewProjectWizardOpen(false)}
          onComplete={handleCreateProjectFromWizard}
        />
      )}
    </div>
  );
};
