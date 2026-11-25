import type {
  AuditEvent,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  HvacProject,
  HvacSystem,
  InviteRecord,
  Organization,
  Room,
  SavedCalculation,
  SelectionRequest,
  UserProfile,
  UserSession,
  VezaCatalogUnit,
} from '../types/hvac';
import { evaluateItemCompleteness } from '../utils/hvacCalculations';
import {
  buildCabinetNotifications,
  getNotificationCounts,
  type CabinetNotificationItem,
  type NotificationCounts,
  type RawCabinetMessageSnapshot,
  type RawCabinetRequestSnapshot,
} from '../utils/notifications';
import {
  buildDefaultProjectSettings,
  detectAffectedCalculations,
  type CalcImpactGroup,
} from '../utils/projectData';
import {
  detachFieldSourcesForCalc,
  hasEstimatedFields,
} from '../utils/calcCore';
import { ApiError, runMockRequest } from './client';
import { eventLog } from './events';
import { getDb, resetMockDb } from './mockDb';
import { can, isVezaStaff } from './permissions';

export {
  ApiError,
  failNextApiCallOnce,
  getApiSimConfig,
  setApiSimConfig,
} from './client';
export { can, isDesigner, isVezaStaff } from './permissions';
export { eventLog } from './events';
export { DEMO_DEFAULT_PASSWORD, resetMockDb } from './mockDb';
export {
  ROLE_TITLES,
  changePassword,
  completeInviteRegistration,
  confirmPasswordReset,
  createInvite,
  listInvites,
  listMySessions,
  listOrganizations,
  registerOtherDeviceSession,
  reissueInvite,
  requestNewInviteLink,
  requestPasswordReset,
  revokeInvite,
  revokeOtherSessions,
  sendInviteVerificationCode,
  signInWithPassword,
  signOut,
  updateMyProfile,
  validateInviteToken,
  verifyInviteEmailCode,
  type CompleteInviteRegistrationInput,
  type CreateInviteInput,
  type InviteValidationResult,
} from './auth';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function resolveUser(user?: UserProfile): UserProfile {
  const db = getDb();
  if (user) return user;
  if (!db.currentUserId) {
    throw new ApiError('FORBIDDEN', 'Требуется вход в учётную запись.');
  }
  const found = db.users.find((u) => u.id === db.currentUserId);
  if (!found) {
    throw new ApiError('FORBIDDEN', 'Текущая сессия недействительна.');
  }
  return found;
}

function findProject(projectId: string): HvacProject | undefined {
  return getDb().projects.find((p) => p.id === projectId);
}

function buildRequestSnapshot(
  req: SelectionRequest,
  projects: HvacProject[],
): RawCabinetRequestSnapshot {
  const proj = projects.find((p) => p.id === req.projectId);
  const objShort = proj?.shortName || proj?.name || 'Без проекта';

  let readyPositions = 0;
  let prelimPositions = 0;
  let incompletePositions = 0;

  for (const item of req.items) {
    const ev = evaluateItemCompleteness(item);
    if (ev.isCompleteForExact) readyPositions += 1;
    else if (ev.hasMinimumAirflow) prelimPositions += 1;
    else incompletePositions += 1;
  }

  const mappedStatus: RawCabinetRequestSnapshot['status'] =
    req.status === 'draft'
      ? 'draft'
      : req.status === 'preliminary'
        ? 'prelim'
        : req.status === 'exact_review'
          ? 'sent'
          : 'closed';

  const statusLabelMap: Record<SelectionRequest['status'], string> = {
    draft: 'Черновик',
    preliminary: 'Предварительный подбор',
    exact_review: 'На точном подборе',
    proposal_ready: 'ТКП готово',
  };

  return {
    id: req.id,
    code: req.code,
    title: req.title,
    objId: req.projectId,
    objShort,
    kind: 'Подбор оборудования',
    status: mappedStatus,
    statusLabel: statusLabelMap[req.status],
    turnWho: req.turn === 'designer' ? 'вы' : req.turn === 'veza' ? 'ВЕЗА' : '—',
    turnNote: req.turn === 'designer' ? 'дополнить и отправить' : 'в работе',
    ver: req.revision ?? 1,
    whenIso: req.updatedAt,
    dueIso: req.dueAt,
    note: req.vezaEngineerComment || req.engineerNote,
    totalPositions: req.items.length,
    sentPositions: req.status === 'draft' ? 0 : req.items.length,
    readyPositions,
    prelimPositions,
    incompletePositions,
  };
}

function buildMessageSnapshots(
  threads: ChatThread[],
  projects: HvacProject[],
): RawCabinetMessageSnapshot[] {
  const out: RawCabinetMessageSnapshot[] = [];

  for (const thread of threads) {
    const lastMsg = thread.messages[thread.messages.length - 1];
    if (!lastMsg) continue;
    const proj = projects.find((p) => p.id === thread.projectId);
    const objShort = proj?.shortName || proj?.name || 'Проект';
    const isVeza = lastMsg.sender === 'veza';
    const initials =
      lastMsg.authorInitials ||
      lastMsg.authorName
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('');

    out.push({
      channelKey: thread.id,
      lastMessageId: lastMsg.id,
      objId: thread.projectId,
      objShort,
      channelId: thread.id,
      channelTitle: thread.section || thread.subject,
      unread: thread.unreadCount,
      authorName: lastMsg.authorName,
      authorInitials: initials || 'ВЗ',
      authorRole: lastMsg.authorRole || (isVeza ? thread.vezaRole : 'Проектировщик'),
      isVezaSpecialist: isVeza,
      whenIso: lastMsg.timestamp,
      text: lastMsg.text,
      hasAttachment: Boolean(lastMsg.attachment),
      attachment: lastMsg.attachment?.label,
    });
  }

  return out;
}

export interface CabinetBootstrapData {
  currentUser: UserProfile;
  users: UserProfile[];
  organizations: Organization[];
  invites: InviteRecord[];
  sessions: UserSession[];
  projects: HvacProject[];
  rooms: Room[];
  systems: HvacSystem[];
  catalog: VezaCatalogUnit[];
  calculations: SavedCalculation[];
  requests: SelectionRequest[];
  threads: ChatThread[];
  events: AuditEvent[];
  notifications: CabinetNotificationItem[];
  notificationCounts: NotificationCounts;
  readRevisions: Record<string, string>;
  dismissedRevisions: Record<string, string>;
}

export interface AuthOverviewData {
  authenticated: boolean;
  currentUser: UserProfile | null;
  users: UserProfile[];
  sampleInvites: Array<Pick<InviteRecord, 'token' | 'email' | 'orgName' | 'role' | 'status'>>;
}

export async function fetchAuthOverview(): Promise<AuthOverviewData> {
  return runMockRequest('состояние авторизации', () => {
    const db = getDb();
    const currentUser = db.currentUserId
      ? db.users.find((u) => u.id === db.currentUserId) ?? null
      : null;
    const nowMs = Date.now();
    const sampleInvites = db.invites.slice(0, 4).map((inv) => {
      const expMs = Date.parse(inv.expiresAt);
      const effectiveStatus =
        inv.status === 'active' && !Number.isNaN(expMs) && expMs < nowMs
          ? 'expired'
          : inv.status;
      return {
        token: inv.token,
        email: inv.email,
        orgName: inv.orgName,
        role: inv.role,
        status: effectiveStatus,
      };
    });
    return clone({
      authenticated: Boolean(currentUser),
      currentUser,
      users: db.users,
      sampleInvites,
    });
  });
}

function buildNotificationBundle(user: UserProfile) {
  const db = getDb();
  const visibleProjects = db.projects.filter((p) => can(user, 'project:read', p));
  const visibleProjectIds = new Set(visibleProjects.map((p) => p.id));

  const visibleRequests = db.requests.filter((r) => visibleProjectIds.has(r.projectId));
  const visibleThreads = db.threads.filter((t) => visibleProjectIds.has(t.projectId));

  const payload = {
    requests: visibleRequests.map((r) => buildRequestSnapshot(r, visibleProjects)),
    messages: buildMessageSnapshots(visibleThreads, visibleProjects),
  };

  const notifications = buildCabinetNotifications(payload, {
    recipientRole: user.role,
  });
  const readRevisions = { ...(db.notificationReadByUser[user.id] ?? {}) };
  const dismissedRevisions = { ...(db.notificationDismissedByUser[user.id] ?? {}) };
  const notificationCounts = getNotificationCounts(
    notifications,
    readRevisions,
    dismissedRevisions,
  );

  return {
    notifications,
    notificationCounts,
    readRevisions,
    dismissedRevisions,
  };
}

export async function fetchCabinetBootstrap(actor?: UserProfile): Promise<CabinetBootstrapData> {
  return runMockRequest('загрузка данных кабинета', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const projects = db.projects.filter((p) => can(user, 'project:read', p));
    const projectIds = new Set(projects.map((p) => p.id));

    const rooms = db.rooms.filter((r) => projectIds.has(r.projectId));
    const systems = db.systems.filter((s) => projectIds.has(s.projectId));
    const calculations = db.calculations.filter((c) => projectIds.has(c.projectId));
    const requests = db.requests.filter((r) => projectIds.has(r.projectId));
    const threads = db.threads
      .filter((t) => projectIds.has(t.projectId))
      .map((t) => ({
        ...t,
        messages: t.messages.filter(
          (m) => !m.internal || can(user, 'internal_note:read'),
        ),
      }));

    const events = eventLog.listVisible(user, {
      resolveProject: findProject,
      limit: 40,
    });

    const notifBundle = buildNotificationBundle(user);
    const organizations = isVezaStaff(user)
      ? db.organizations
      : db.organizations.filter((o) => o.id === user.orgId);

    const nowMs = Date.now();
    const invites = can(user, 'invite:read')
      ? db.invites
          .map((inv) => {
            const expMs = Date.parse(inv.expiresAt);
            const effectiveStatus =
              inv.status === 'active' && !Number.isNaN(expMs) && expMs < nowMs
                ? ('expired' as const)
                : inv.status;
            return { ...inv, status: effectiveStatus };
          })
          .filter((inv) => (isVezaStaff(user) ? true : inv.orgId === user.orgId))
      : [];

    const sessions = db.sessions.filter((s) => s.userId === user.id);

    return clone({
      currentUser: user,
      users: db.users,
      organizations,
      invites,
      sessions,
      projects,
      rooms,
      systems,
      catalog: db.catalog,
      calculations,
      requests,
      threads,
      events,
      ...notifBundle,
    });
  });
}

export async function switchCurrentUser(userId: string): Promise<CabinetBootstrapData> {
  return runMockRequest('смена пользователя', () => {
    const db = getDb();
    const found = db.users.find((u) => u.id === userId);
    if (!found) {
      throw new ApiError('NOT_FOUND', `Пользователь ${userId} не найден.`);
    }
    db.currentUserId = found.id;
    // Ensure switched user has an active session entry
    if (!db.sessions.some((s) => s.userId === found.id && s.current)) {
      const nowIso = new Date().toISOString();
      db.sessions.unshift({
        id: `sess-${Date.now()}`,
        userId: found.id,
        deviceLabel: 'Браузер · Текущая сессия',
        location: db.organizations.find((o) => o.id === found.orgId)?.city || 'Россия',
        createdAt: nowIso,
        lastActiveAt: nowIso,
        current: true,
      });
    }
    return null;
  }).then(() => fetchCabinetBootstrap());
}

export async function fetchPortalCounts(
  actor?: UserProfile,
): Promise<{ drafts: number; unread: number; userLabel: string; authenticated: boolean }> {
  return runMockRequest('счётчики портала', () => {
    const db = getDb();
    const user = actor ?? (db.currentUserId ? db.users.find((u) => u.id === db.currentUserId) : undefined);
    if (!user) {
      return { drafts: 0, unread: 0, userLabel: '', authenticated: false };
    }
    const visibleProjectIds = new Set(
      db.projects.filter((p) => can(user, 'project:read', p)).map((p) => p.id),
    );
    const drafts = db.requests.filter(
      (r) => visibleProjectIds.has(r.projectId) && r.status === 'draft',
    ).length;
    const unread = db.threads
      .filter((t) => visibleProjectIds.has(t.projectId))
      .reduce((acc, t) => acc + t.unreadCount, 0);
    return {
      drafts,
      unread,
      userLabel: `${user.name} · ${user.orgName}`,
      authenticated: true,
    };
  });
}

export interface CreateProjectWizardInput {
  project: Omit<HvacProject, 'id'>;
  rooms?: Omit<Room, 'id' | 'projectId'>[];
  systems?: Omit<HvacSystem, 'id' | 'projectId'>[];
}

export async function createProject(
  input: Omit<HvacProject, 'id'>,
  actor?: UserProfile,
): Promise<HvacProject> {
  return createProjectWithData({ project: input }, actor);
}

export async function createProjectWithData(
  input: CreateProjectWizardInput,
  actor?: UserProfile,
): Promise<HvacProject> {
  return runMockRequest('создание проекта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    if (!can(user, 'project:create')) {
      throw new ApiError('FORBIDDEN', 'У вашей роли нет прав на создание проектов.');
    }

    const pInput = input.project;
    const id = `proj-${Date.now()}`;
    const shortName = pInput.shortName?.trim() || pInput.name.trim().slice(0, 28);
    const code = pInput.code?.trim() || `2026-ОВ-${String(db.projects.length + 120)}`;
    const color = pInput.color || '#2B7A34';
    const settings =
      pInput.settings ??
      buildDefaultProjectSettings({
        city: pInput.city,
        buildingType: pInput.buildingType,
        color,
        deadline: pInput.deadline,
        code,
        stage: pInput.stage,
        actorName: user.name,
        atIso: new Date().toISOString(),
        winterOverrideC: pInput.winterDesignTempC,
      });

    const createdSystems: HvacSystem[] = (input.systems ?? []).map((s, idx) => ({
      ...s,
      id: `sys-${Date.now()}-${idx}`,
      projectId: id,
    }));

    const createdRooms: Room[] = (input.rooms ?? []).map((r, idx) => ({
      ...r,
      id: `room-${Date.now()}-${idx}`,
      projectId: id,
    }));

    const systemsSummary =
      createdSystems.length > 0
        ? createdSystems.map((s) =>
            s.airflowM3h ? `${s.tag} (${s.airflowM3h.value} ${s.airflowM3h.unit})` : s.tag,
          )
        : pInput.systemsSummary.length > 0
          ? pInput.systemsSummary
          : ['П1 (проектируется)'];

    const created: HvacProject = {
      ...pInput,
      id,
      shortName,
      code,
      color,
      winterDesignTempC: settings.climate.winterC,
      orgId: pInput.orgId || user.orgId,
      ownerUserId: pInput.ownerUserId || user.id,
      invitedUserIds: pInput.invitedUserIds ?? [],
      systemsSummary,
      archived: false,
      settings,
    };

    db.projects.unshift(created);
    if (createdRooms.length > 0) {
      db.rooms.push(...createdRooms);
    }
    if (createdSystems.length > 0) {
      db.systems.push(...createdSystems);
    }

    eventLog.record({
      actor: user,
      projectId: created.id,
      entityKind: 'project',
      entityId: created.id,
      action: 'project.created',
      summary: `Создан проект «${created.name}» (${created.city}, ${created.stage})${
        createdRooms.length || createdSystems.length
          ? ` · импортировано: ${createdRooms.length} пом., ${createdSystems.length} сист.`
          : ''
      }`,
      after: {
        name: created.name,
        stage: created.stage,
        city: created.city,
        roomsCount: createdRooms.length,
        systemsCount: createdSystems.length,
      },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return clone(created);
  });
}

function markProjectCalculationsStale(
  projectId: string,
  impactGroup: CalcImpactGroup,
  staleReason: string,
): string[] {
  const db = getDb();
  const projectCalcs = db.calculations.filter(
    (c) => c.projectId === projectId && c.state !== 'archived',
  );
  const affected = detectAffectedCalculations(projectCalcs, impactGroup);
  const affectedIds: string[] = [];
  for (const calc of affected) {
    calc.stale = true;
    calc.staleReason = staleReason;
    calc.state = 'stale';
    affectedIds.push(calc.id);
  }
  return affectedIds;
}

export async function updateProject(
  projectId: string,
  patch: Partial<Omit<HvacProject, 'id'>>,
  options?: { impactGroup?: CalcImpactGroup; staleReason?: string },
  actor?: UserProfile,
): Promise<{ project: HvacProject; staleCalculationIds: string[] }> {
  return runMockRequest('обновление настроек проекта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const idx = db.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) {
      throw new ApiError('NOT_FOUND', `Проект ${projectId} не найден.`);
    }
    const prev = db.projects[idx];
    if (!can(user, 'project:edit', prev)) {
      throw new ApiError('FORBIDDEN', 'У вашей роли нет прав на изменение настроек проекта.');
    }

    const next: HvacProject = {
      ...prev,
      ...patch,
      id: prev.id,
      winterDesignTempC:
        patch.settings?.climate.winterC ??
        patch.winterDesignTempC ??
        prev.winterDesignTempC,
      color: patch.color ?? patch.settings?.color ?? prev.color,
    };

    db.projects[idx] = next;

    const staleCalculationIds =
      options?.impactGroup && options.staleReason
        ? markProjectCalculationsStale(projectId, options.impactGroup, options.staleReason)
        : [];

    eventLog.record({
      actor: user,
      projectId: next.id,
      entityKind: 'project',
      entityId: next.id,
      action: options?.impactGroup ? `project.settings.${options.impactGroup}` : 'project.updated',
      summary: options?.staleReason
        ? `Настройки «${next.shortName || next.name}»: ${options.staleReason}${
            staleCalculationIds.length > 0
              ? ` (устарело расчётов: ${staleCalculationIds.length})`
              : ''
          }`
        : `Обновлены настройки проекта «${next.shortName || next.name}»`,
      before: {
        name: prev.name,
        city: prev.city,
        stage: prev.stage,
        winterDesignTempC: prev.winterDesignTempC,
      },
      after: {
        name: next.name,
        city: next.city,
        stage: next.stage,
        winterDesignTempC: next.winterDesignTempC,
        staleCount: staleCalculationIds.length,
      },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return { project: clone(next), staleCalculationIds };
  });
}

export async function saveProjectRooms(
  projectId: string,
  rooms: Room[],
  options?: { staleReason?: string },
  actor?: UserProfile,
): Promise<{ rooms: Room[]; staleCalculationIds: string[] }> {
  return runMockRequest('сохранение таблицы помещений', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const proj = findProject(projectId);
    if (!proj) {
      throw new ApiError('NOT_FOUND', `Проект ${projectId} не найден.`);
    }
    if (!can(user, 'project:edit', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на редактирование помещений проекта.');
    }

    const normalized = rooms.map((r) => ({ ...r, projectId }));
    const prevCount = db.rooms.filter((r) => r.projectId === projectId).length;
    db.rooms = [...db.rooms.filter((r) => r.projectId !== projectId), ...normalized];

    const staleReason = options?.staleReason ?? `Изменена экспликация помещений (${normalized.length} шт.)`;
    const staleCalculationIds = markProjectCalculationsStale(projectId, 'rooms', staleReason);

    eventLog.record({
      actor: user,
      projectId,
      entityKind: 'room',
      entityId: projectId,
      action: 'rooms.updated',
      summary: `${proj.shortName || proj.name}: обновлены помещения (${prevCount} → ${normalized.length})`,
      before: { count: prevCount },
      after: { count: normalized.length, staleCount: staleCalculationIds.length },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return { rooms: clone(normalized), staleCalculationIds };
  });
}

export async function saveProjectSystems(
  projectId: string,
  systems: HvacSystem[],
  options?: { staleReason?: string },
  actor?: UserProfile,
): Promise<{ systems: HvacSystem[]; staleCalculationIds: string[] }> {
  return runMockRequest('сохранение таблицы систем', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const proj = findProject(projectId);
    if (!proj) {
      throw new ApiError('NOT_FOUND', `Проект ${projectId} не найден.`);
    }
    if (!can(user, 'project:edit', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на редактирование систем проекта.');
    }

    const normalized = systems.map((s) => ({ ...s, projectId }));
    const prevCount = db.systems.filter((s) => s.projectId === projectId).length;
    db.systems = [...db.systems.filter((s) => s.projectId !== projectId), ...normalized];

    if (normalized.length > 0) {
      proj.systemsSummary = normalized.map((s) =>
        s.airflowM3h ? `${s.tag} (${s.airflowM3h.value} ${s.airflowM3h.unit})` : s.tag,
      );
    }

    const staleReason = options?.staleReason ?? `Изменена таблица систем (${normalized.length} шт.)`;
    const staleCalculationIds = markProjectCalculationsStale(projectId, 'systems', staleReason);

    eventLog.record({
      actor: user,
      projectId,
      entityKind: 'system',
      entityId: projectId,
      action: 'systems.updated',
      summary: `${proj.shortName || proj.name}: обновлены системы (${prevCount} → ${normalized.length})`,
      before: { count: prevCount },
      after: { count: normalized.length, staleCount: staleCalculationIds.length },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return { systems: clone(normalized), staleCalculationIds };
  });
}

export async function archiveProject(
  projectId: string,
  archived: boolean,
  actor?: UserProfile,
): Promise<HvacProject> {
  return runMockRequest(archived ? 'архивирование проекта' : 'восстановление проекта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const proj = findProject(projectId);
    if (!proj) {
      throw new ApiError('NOT_FOUND', `Проект ${projectId} не найден.`);
    }
    if (!can(user, 'project:archive', proj)) {
      throw new ApiError('FORBIDDEN', 'Архивировать проект может только владелец или администратор.');
    }

    proj.archived = archived;

    eventLog.record({
      actor: user,
      projectId: proj.id,
      entityKind: 'project',
      entityId: proj.id,
      action: archived ? 'project.archived' : 'project.restored',
      summary: archived
        ? `Проект «${proj.shortName || proj.name}» перенесён в архив`
        : `Проект «${proj.shortName || proj.name}» восстановлен из архива`,
      after: { archived },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return clone(proj);
  });
}

export async function transferProjectOrganization(
  projectId: string,
  targetOrgId: string,
  actor?: UserProfile,
): Promise<HvacProject> {
  return runMockRequest('передача проекта организации', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const proj = findProject(projectId);
    if (!proj) {
      throw new ApiError('NOT_FOUND', `Проект ${projectId} не найден.`);
    }
    if (!can(user, 'project:archive', proj)) {
      throw new ApiError('FORBIDDEN', 'Передать проект в другую организацию может только владелец или администратор.');
    }
    const targetOrg = db.organizations.find((o) => o.id === targetOrgId);
    if (!targetOrg) {
      throw new ApiError('NOT_FOUND', 'Целевая организация не найдена.');
    }

    const prevOrgId = proj.orgId;
    proj.orgId = targetOrg.id;
    // Keep previous owner invited so they don't lose visibility unexpectedly
    if (prevOrgId !== targetOrg.id && user.id && !proj.invitedUserIds?.includes(user.id)) {
      proj.invitedUserIds = [...(proj.invitedUserIds ?? []), user.id];
    }

    eventLog.record({
      actor: user,
      projectId: proj.id,
      entityKind: 'project',
      entityId: proj.id,
      action: 'project.transferred',
      summary: `Проект «${proj.shortName || proj.name}» передан в организацию ${targetOrg.name}`,
      before: { orgId: prevOrgId },
      after: { orgId: targetOrg.id },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return clone(proj);
  });
}

export async function deleteProject(
  projectId: string,
  actor?: UserProfile,
): Promise<void> {
  return runMockRequest('удаление проекта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const idx = db.projects.findIndex((p) => p.id === projectId);
    if (idx === -1) {
      throw new ApiError('NOT_FOUND', `Проект ${projectId} не найден.`);
    }
    const proj = db.projects[idx];
    if (!can(user, 'project:delete', proj)) {
      throw new ApiError('FORBIDDEN', 'Удалить проект может только владелец или администратор.');
    }

    db.projects.splice(idx, 1);
    db.rooms = db.rooms.filter((r) => r.projectId !== projectId);
    db.systems = db.systems.filter((s) => s.projectId !== projectId);
    db.calculations = db.calculations.filter((c) => c.projectId !== projectId);
    db.requests = db.requests.filter((r) => r.projectId !== projectId);
    db.threads = db.threads.filter((t) => t.projectId !== projectId);

    eventLog.record({
      actor: user,
      projectId: proj.id,
      entityKind: 'project',
      entityId: proj.id,
      action: 'project.deleted',
      summary: `Удалён проект «${proj.name}» (${proj.code || proj.city})`,
      before: { id: proj.id, name: proj.name },
      visibility: 'all',
      resolutionLevel: 'self',
    });
  });
}

export async function saveCalculation(
  input: Omit<SavedCalculation, 'id' | 'createdAt'> & { id?: string },
  actor?: UserProfile,
): Promise<SavedCalculation> {
  return runMockRequest('сохранение расчёта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const proj = findProject(input.projectId);
    if (!can(user, 'calc:write', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на сохранение расчёта в этот проект.');
    }

    const nowIso = new Date().toISOString();
    const isPreliminary = Boolean(
      input.preliminary || (input.inputs && hasEstimatedFields(input.inputs)),
    );
    const nextState = isPreliminary ? 'preliminary' : 'actual';

    // If updating an existing calculation, create a new revision and archive the prior snapshot (§2.4)
    if (input.id) {
      const existingIdx = db.calculations.findIndex((c) => c.id === input.id);
      if (existingIdx !== -1) {
        const prev = db.calculations[existingIdx];
        const prevRev = prev.revision ?? 1;
        const archivedSnapshot = {
          revision: prevRev,
          savedAt: prev.updatedAt || prev.createdAt,
          savedBy: prev.createdBy || user.name,
          state: 'archived' as const,
          summary: prev.summary,
          airflowM3h: prev.airflowM3h,
          estimatedPressurePa: prev.estimatedPressurePa,
          thermalPowerKw: prev.thermalPowerKw,
          inputs: prev.inputs ? clone(prev.inputs) : undefined,
          tableRows: prev.tableRows ? clone(prev.tableRows) : undefined,
        };
        const nextRev = prevRev + 1;
        const updated: SavedCalculation = {
          ...prev,
          ...input,
          id: prev.id,
          createdAt: prev.createdAt,
          updatedAt: nowIso,
          createdBy: user.name,
          revision: nextRev,
          state: nextState,
          preliminary: isPreliminary,
          stale: false,
          staleReason: undefined,
          staleReasons: undefined,
          revisions: [archivedSnapshot, ...(prev.revisions ?? [])],
        };
        db.calculations[existingIdx] = updated;

        // Mark any other calculations that read from this calc as stale (no auto-recalc §2.4)
        for (const other of db.calculations) {
          if (other.id === updated.id || other.state === 'archived') continue;
          const usesThis = other.inputs?.some(
            (f) => f.source.kind === 'calc' && f.source.refId === updated.id,
          );
          if (usesThis) {
            other.stale = true;
            other.state = 'stale';
            other.staleReason = `Обновлён источник «${updated.title}» (ред. ${nextRev})`;
          }
        }

        eventLog.record({
          actor: user,
          projectId: updated.projectId,
          entityKind: 'calculation',
          entityId: updated.id,
          action: 'calculation.revision_saved',
          summary: `Сохранена ред. ${nextRev} расчёта «${updated.title}» (${updated.summary})`,
          before: { revision: prevRev, summary: prev.summary },
          after: {
            revision: nextRev,
            state: updated.state,
            airflowM3h: updated.airflowM3h,
            estimatedPressurePa: updated.estimatedPressurePa,
            thermalPowerKw: updated.thermalPowerKw,
          },
          visibility: 'all',
          resolutionLevel: 'self',
        });

        return clone(updated);
      }
    }

    const created: SavedCalculation = {
      ...input,
      id: `calc-${Date.now()}`,
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: user.name,
      revision: input.revision ?? 1,
      state: nextState,
      preliminary: isPreliminary,
      stale: false,
      staleReason: undefined,
      staleReasons: undefined,
      feeds: input.feeds ?? [],
      revisions: input.revisions ?? [],
    };
    db.calculations.unshift(created);

    eventLog.record({
      actor: user,
      projectId: created.projectId,
      entityKind: 'calculation',
      entityId: created.id,
      action: 'calculation.saved',
      summary: `Сохранён расчёт «${created.title}» · ред. ${created.revision} (${created.summary})`,
      after: {
        revision: created.revision,
        state: created.state,
        airflowM3h: created.airflowM3h,
        estimatedPressurePa: created.estimatedPressurePa,
        thermalPowerKw: created.thermalPowerKw,
      },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return clone(created);
  });
}

export async function applyCalculationToSystem(
  params: {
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
  },
  actor?: UserProfile,
): Promise<{ system: HvacSystem; staleCalculationIds: string[] }> {
  return runMockRequest('запись расчёта в систему проекта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const proj = findProject(params.projectId);
    if (!proj) {
      throw new ApiError('NOT_FOUND', 'Проект не найден.');
    }
    if (!can(user, 'calc:write', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на запись результатов в системы проекта.');
    }

    const tag = params.systemTag.trim() || 'П1';
    let sys = db.systems.find(
      (s) => s.projectId === params.projectId && s.tag.toLowerCase() === tag.toLowerCase(),
    );

    const sourceLabel = `${params.programTitle} · ред. ${params.revision}${
      params.preliminary ? ' (предв.)' : ''
    }`;
    const source = {
      kind: 'calc' as const,
      refId: params.calcId,
      revision: params.revision,
      label: sourceLabel,
    };

    if (!sys) {
      sys = {
        id: `sys-${Date.now()}`,
        projectId: params.projectId,
        tag,
        kind: tag.toLowerCase().startsWith('в') ? 'exhaust' : 'supply',
        rooms: [],
      };
      db.systems.push(sys);
    }

    const writtenKeys: string[] = [];
    if (typeof params.airflowM3h === 'number' && params.airflowM3h > 0) {
      sys.airflowM3h = { value: params.airflowM3h, unit: 'м³/ч', source, manualOverride: false };
      writtenKeys.push(`L = ${params.airflowM3h} м³/ч`);
    }
    if (typeof params.pressurePa === 'number' && params.pressurePa > 0) {
      sys.pressurePa = { value: params.pressurePa, unit: 'Па', source, manualOverride: false };
      writtenKeys.push(`Pсв = ${params.pressurePa} Па`);
    }
    if (typeof params.heatKw === 'number' && params.heatKw > 0) {
      sys.heatKw = { value: params.heatKw, unit: 'кВт', source, manualOverride: false };
      writtenKeys.push(`Qнагр = ${params.heatKw} кВт`);
    }
    if (typeof params.coolKw === 'number' && params.coolKw > 0) {
      sys.coolKw = { value: params.coolKw, unit: 'кВт', source, manualOverride: false };
      writtenKeys.push(`Qохл = ${params.coolKw} кВт`);
    }

    // Record feed on the saved calculation if it exists
    if (params.calcId) {
      const calc = db.calculations.find((c) => c.id === params.calcId);
      if (calc) {
        const nextFeed = {
          kind: 'system' as const,
          refId: sys.id,
          label: `система ${sys.tag} (${writtenKeys.join(', ')})`,
          key: writtenKeys.join(','),
          revision: params.revision,
        };
        calc.feeds = [
          nextFeed,
          ...(calc.feeds ?? []).filter((f) => !(f.kind === 'system' && f.refId === sys!.id)),
        ];
      }
    }

    // Mark other calculations that depend on this system as stale (skip the source calc itself)
    const staleCalculationIds: string[] = [];
    for (const c of db.calculations) {
      if (c.projectId !== params.projectId || c.id === params.calcId || c.state === 'archived') {
        continue;
      }
      const readsSystem = c.inputs?.some(
        (f) => f.source.kind === 'system' && f.source.refId === sys!.id,
      );
      if (readsSystem) {
        c.stale = true;
        c.state = 'stale';
        c.staleReason = `Обновлена система ${sys.tag} из «${sourceLabel}»`;
        staleCalculationIds.push(c.id);
      }
    }

    eventLog.record({
      actor: user,
      projectId: params.projectId,
      entityKind: 'system',
      entityId: sys.id,
      action: 'calculation.applied_to_system',
      summary: `В систему ${sys.tag} записано из «${sourceLabel}»: ${writtenKeys.join(', ')}`,
      after: { systemTag: sys.tag, writtenKeys, revision: params.revision },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return { system: clone(sys), staleCalculationIds };
  });
}

export async function archiveCalculation(
  calcId: string,
  archived = true,
  actor?: UserProfile,
): Promise<SavedCalculation> {
  return runMockRequest(archived ? 'архивирование расчёта' : 'восстановление расчёта', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const calc = db.calculations.find((c) => c.id === calcId);
    if (!calc) {
      throw new ApiError('NOT_FOUND', 'Расчёт не найден.');
    }
    const proj = findProject(calc.projectId);
    if (!can(user, 'calc:write', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на изменение статуса расчёта.');
    }
    calc.state = archived ? 'archived' : calc.preliminary ? 'preliminary' : 'actual';
    calc.updatedAt = new Date().toISOString();

    eventLog.record({
      actor: user,
      projectId: calc.projectId,
      entityKind: 'calculation',
      entityId: calc.id,
      action: archived ? 'calculation.archived' : 'calculation.restored',
      summary: archived
        ? `Расчёт «${calc.title}» перенесён в архив`
        : `Расчёт «${calc.title}» восстановлен из архива`,
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return clone(calc);
  });
}

/**
 * Detaches a calculation from the project chain (§2.2):
 * Downstream calculations that took values from this calc keep their numeric values,
 * while their field sources switch to 'manual'.
 */
export async function detachCalculationFromChain(
  calcId: string,
  actor?: UserProfile,
): Promise<{ calculation: SavedCalculation; affectedDownstreamCount: number }> {
  return runMockRequest('отвязка расчёта от цепочки', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const calc = db.calculations.find((c) => c.id === calcId);
    if (!calc) {
      throw new ApiError('NOT_FOUND', 'Расчёт не найден.');
    }
    const proj = findProject(calc.projectId);
    if (!can(user, 'calc:write', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на изменение связей расчёта.');
    }

    let affectedDownstreamCount = 0;
    for (const other of db.calculations) {
      if (other.id === calcId || !other.inputs) continue;
      const { fields, detachedCount } = detachFieldSourcesForCalc(other.inputs, calcId);
      if (detachedCount > 0) {
        other.inputs = fields;
        affectedDownstreamCount += 1;
      }
    }

    calc.feeds = [];
    calc.updatedAt = new Date().toISOString();

    eventLog.record({
      actor: user,
      projectId: calc.projectId,
      entityKind: 'calculation',
      entityId: calc.id,
      action: 'calculation.detached',
      summary: `Расчёт «${calc.title}» отвязан от цепочки (затронуто зависимых: ${affectedDownstreamCount})`,
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return { calculation: clone(calc), affectedDownstreamCount };
  });
}

export async function createRequestDraft(
  projectId?: string,
  initialItem?: Omit<SelectionRequest['items'][number], 'id'>,
  actor?: UserProfile,
): Promise<SelectionRequest> {
  return runMockRequest('создание черновика заявки', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const accessibleProjects = db.projects.filter((p) => can(user, 'project:read', p));
    const targetProject =
      accessibleProjects.find((p) => p.id === projectId) ?? accessibleProjects[0];

    if (!targetProject || !can(user, 'request:write', targetProject)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на создание заявки в выбранном проекте.');
    }

    const nowIso = new Date().toISOString();
    const codeNumber = String(420 + db.requests.length);
    const created: SelectionRequest = {
      id: `req-${Date.now()}`,
      code: `ЗВ-2026-0${codeNumber}`,
      title: initialItem
        ? `${targetProject.shortName || targetProject.name} — подбор ${initialItem.systemTag}`
        : `${targetProject.shortName || targetProject.name} — новый черновик`,
      projectId: targetProject.id,
      status: 'draft',
      allowPartialData: true,
      revision: 1,
      turn: 'designer',
      createdAt: nowIso,
      updatedAt: nowIso,
      engineerNote: '',
      items: initialItem
        ? [{ ...initialItem, id: `item-${Date.now()}` }]
        : [
            {
              id: `item-${Date.now()}`,
              systemTag: 'П1',
              category: 'ahu',
              airflowM3h: undefined,
              pressurePa: undefined,
              heaterType: 'Уточняется',
              execution: 'Уточняется',
              quantity: 1,
            },
          ],
    };

    db.requests.unshift(created);

    eventLog.record({
      actor: user,
      projectId: created.projectId,
      entityKind: 'request',
      entityId: created.id,
      action: 'request.draft_created',
      summary: `Создан черновик ${created.code} (${created.items.length} поз.)`,
      after: { status: created.status, itemsCount: created.items.length },
      visibility: 'all',
      resolutionLevel: 'self',
    });

    return clone(created);
  });
}

export async function updateRequest(
  updated: SelectionRequest,
  actor?: UserProfile,
): Promise<SelectionRequest> {
  return runMockRequest('обновление заявки', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const idx = db.requests.findIndex((r) => r.id === updated.id);
    if (idx === -1) {
      throw new ApiError('NOT_FOUND', `Заявка ${updated.id} не найдена.`);
    }

    const prev = db.requests[idx];
    const proj = findProject(updated.projectId);
    if (!can(user, 'request:write', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на изменение этой заявки.');
    }

    const statusChanged = prev.status !== updated.status;
    const next: SelectionRequest = {
      ...updated,
      updatedAt: new Date().toISOString(),
      revision: statusChanged ? (prev.revision ?? 1) + 1 : prev.revision ?? 1,
      turn:
        updated.status === 'exact_review'
          ? 'veza'
          : updated.status === 'preliminary'
            ? isVezaStaff(user)
              ? 'designer'
              : 'veza'
            : updated.status === 'draft'
              ? 'designer'
              : 'none',
    };

    db.requests[idx] = next;

    eventLog.record({
      actor: user,
      projectId: next.projectId,
      entityKind: 'request',
      entityId: next.id,
      action: statusChanged ? `request.status.${next.status}` : 'request.updated',
      summary: statusChanged
        ? `${next.code}: статус изменён (${prev.status} → ${next.status})`
        : `${next.code}: обновлены данные заявки (${next.items.length} поз.)`,
      before: { status: prev.status, itemsCount: prev.items.length },
      after: { status: next.status, itemsCount: next.items.length },
      visibility: 'all',
      resolutionLevel: next.status === 'draft' ? 'self' : 'engineer',
    });

    return clone(next);
  });
}

export async function deleteRequest(
  requestId: string,
  actor?: UserProfile,
): Promise<void> {
  return runMockRequest('удаление заявки', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const idx = db.requests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new ApiError('NOT_FOUND', `Заявка ${requestId} не найдена.`);
    }
    const existing = db.requests[idx];
    const proj = findProject(existing.projectId);
    if (!can(user, 'request:write', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет прав на удаление заявки.');
    }

    db.requests.splice(idx, 1);

    eventLog.record({
      actor: user,
      projectId: existing.projectId,
      entityKind: 'request',
      entityId: existing.id,
      action: 'request.deleted',
      summary: `Удалён черновик ${existing.code}`,
      before: { code: existing.code, status: existing.status },
      visibility: 'all',
      resolutionLevel: 'self',
    });
  });
}

export async function sendMessage(
  threadId: string,
  text: string,
  attachment?: ChatAttachment,
  options?: { internal?: boolean },
  actor?: UserProfile,
): Promise<ChatThread> {
  return runMockRequest('отправка сообщения', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const thread = db.threads.find((t) => t.id === threadId);
    if (!thread) {
      throw new ApiError('NOT_FOUND', `Диалог ${threadId} не найден.`);
    }

    const proj = findProject(thread.projectId);
    if (!can(user, 'project:read', proj)) {
      throw new ApiError('FORBIDDEN', 'Нет доступа к этому проекту.');
    }

    const internal = Boolean(options?.internal);
    if (internal && !can(user, 'internal_note:write')) {
      throw new ApiError('FORBIDDEN', 'Внутренние заметки доступны только сотрудникам ВЕЗА.');
    }

    const nowIso = new Date().toISOString();
    const senderIsVeza = isVezaStaff(user);
    const msg: ChatMessage = {
      id: `m-${Date.now()}`,
      sender: senderIsVeza ? 'veza' : 'user',
      authorId: user.id,
      authorName: user.name,
      authorInitials: user.initials,
      authorRole: user.roleLabel,
      timestamp: nowIso,
      text: text.trim(),
      attachment,
      internal,
    };

    thread.messages.push(msg);
    thread.updatedAt = nowIso;
    thread.unreadCount = 0;
    thread.turn = internal ? thread.turn : senderIsVeza ? 'designer' : 'veza';

    eventLog.record({
      actor: user,
      projectId: thread.projectId,
      entityKind: 'message',
      entityId: msg.id,
      action: internal ? 'message.internal_note' : 'message.sent',
      summary: internal
        ? `Внутренняя заметка ВЕЗА в «${thread.subject}»`
        : `${user.name}: сообщение в «${thread.subject}»`,
      after: { threadId: thread.id, hasAttachment: Boolean(attachment) },
      visibility: internal ? 'veza_only' : 'all',
      resolutionLevel: 'engineer',
    });

    return clone(thread);
  });
}

export async function markThreadRead(
  threadId: string,
  actor?: UserProfile,
): Promise<void> {
  return runMockRequest('прочтение диалога', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const thread = db.threads.find((t) => t.id === threadId);
    if (!thread) return;
    const proj = findProject(thread.projectId);
    if (!can(user, 'project:read', proj)) return;
    thread.unreadCount = 0;
  });
}

export async function markNotificationRead(
  item: CabinetNotificationItem,
  actor?: UserProfile,
): Promise<{
  readRevisions: Record<string, string>;
  counts: NotificationCounts;
}> {
  return runMockRequest('отметка уведомления прочитанным', () => {
    const db = getDb();
    const user = resolveUser(actor);
    if (!db.notificationReadByUser[user.id]) {
      db.notificationReadByUser[user.id] = {};
    }
    db.notificationReadByUser[user.id][item.baseKey] = item.revisionKey;

    const target = item.target;
    if (target.screen === 'chat') {
      const thread = db.threads.find((t) => t.id === target.ch);
      if (thread) thread.unreadCount = 0;
    }

    const bundle = buildNotificationBundle(user);
    return {
      readRevisions: bundle.readRevisions,
      counts: bundle.notificationCounts,
    };
  });
}

export async function dismissNotification(
  item: CabinetNotificationItem,
  actor?: UserProfile,
): Promise<{
  dismissedRevisions: Record<string, string>;
  counts: NotificationCounts;
}> {
  return runMockRequest('скрытие уведомления', () => {
    const db = getDb();
    const user = resolveUser(actor);
    if (!db.notificationDismissedByUser[user.id]) {
      db.notificationDismissedByUser[user.id] = {};
    }
    db.notificationDismissedByUser[user.id][item.baseKey] = item.revisionKey;
    const bundle = buildNotificationBundle(user);
    return {
      dismissedRevisions: bundle.dismissedRevisions,
      counts: bundle.notificationCounts,
    };
  });
}

export async function markAllNotificationsRead(
  actor?: UserProfile,
): Promise<{
  readRevisions: Record<string, string>;
  counts: NotificationCounts;
}> {
  return runMockRequest('прочтение всех уведомлений', () => {
    const db = getDb();
    const user = resolveUser(actor);
    const before = buildNotificationBundle(user);
    if (!db.notificationReadByUser[user.id]) {
      db.notificationReadByUser[user.id] = {};
    }
    for (const item of before.notifications) {
      db.notificationReadByUser[user.id][item.baseKey] = item.revisionKey;
    }

    const visibleProjectIds = new Set(
      db.projects.filter((p) => can(user, 'project:read', p)).map((p) => p.id),
    );
    for (const thread of db.threads) {
      if (visibleProjectIds.has(thread.projectId)) {
        thread.unreadCount = 0;
      }
    }

    eventLog.markAllRead(user, findProject);

    const after = buildNotificationBundle(user);
    return {
      readRevisions: after.readRevisions,
      counts: after.notificationCounts,
    };
  });
}

export async function listVisibleEvents(
  projectId?: string,
  actor?: UserProfile,
): Promise<AuditEvent[]> {
  return runMockRequest('лента событий', () => {
    const user = resolveUser(actor);
    return eventLog.listVisible(user, {
      projectId,
      resolveProject: findProject,
      limit: 50,
    });
  });
}
