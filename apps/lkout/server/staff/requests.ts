// Управление заявками со стороны сотрудников ВЕЗА: /api/staff/requests/* (R05, R08).
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applyTransition,
  canTransition,
  checkAddPositions,
  checkSubmit,
  externalRequestLabel,
  freezeSettingsForRequest,
  isActiveRequestStatus,
  limitSettingsFrom,
  REQUEST_STATUSES,
  type FrozenSettings,
  type RequestStatus,
  type ResultVersion,
  type StatusEntry,
} from '@veza/core';
import { getDb } from '../../src/api/mockDb';
import { eventLog } from '../../src/api/events';
import type { SelectionRequest } from '../../src/types/hvac';
import { buildStaffSlaView } from '../sla/watch';
import { readStaffJson, recordStaffEvent, sendStaffJson, toCoreRole, type StaffActor, type StaffContext } from './events';
import {
  computePositionAllowed,
  evaluateRequestVerification,
  normalizePositionStatus,
  type StaffPositionRecord,
} from './positions';
import { publishNextResultVersion } from './results';

export interface StaffRequestRecord extends SelectionRequest {
  coreStatus?: RequestStatus;
  statusHistory?: StatusEntry[];
  settingsSnapshot?: FrozenSettings;
  assignedStaffId?: string;
  assignedStaffName?: string;
  resultVersions?: ResultVersion[];
  approvedVersion?: number;
  closeReason?: string;
  submittedAt?: string;
  staleAfterResult?: boolean;
}

const REQ_STATUS_SET = new Set<string>(REQUEST_STATUSES);

export function normalizeRequestStatus(req: StaffRequestRecord): RequestStatus {
  if (req.coreStatus && REQ_STATUS_SET.has(req.coreStatus)) return req.coreStatus;
  if (REQ_STATUS_SET.has(req.status as string)) return req.status as RequestStatus;
  if (req.status === 'draft') return 'draft';
  if (req.status === 'proposal_ready') return 'published';
  return 'submitted';
}

export function ensureStatusHistory(req: StaffRequestRecord, nowMs: number): StatusEntry[] {
  if (!Array.isArray(req.statusHistory) || req.statusHistory.length === 0) {
    const at = Date.parse(req.submittedAt ?? req.updatedAt ?? '') || nowMs;
    req.statusHistory = [{ at, status: normalizeRequestStatus(req) }];
  }
  return req.statusHistory;
}

export function computeRequestAllowed(status: RequestStatus, actor: StaffActor): string[] {
  const coreRole = toCoreRole(actor.role);
  if (!coreRole) return [];
  const allowed: string[] = [];
  if (canTransition(status, 'accepted', coreRole)) allowed.push('accept');
  if (coreRole === 'coordinator') allowed.push('assign');
  if (canTransition(status, 'waiting_designer', coreRole)) allowed.push('ask');
  if (canTransition(status, 'published', coreRole)) allowed.push('publish');
  if (canTransition(status, 'closed', coreRole)) allowed.push('close');
  return allowed;
}

// Вызывается сервером LKOUT при отправке заявки проектировщиком:
// проверяет лимиты по текущим настройкам, замораживает снимок настроек и запускает отбор позиций.
export function onDesignerRequestSubmitted(
  req: StaffRequestRecord,
  designerUserId: string,
  ctx: StaffContext,
): { ok: true } | { ok: false; message: string } {
  const db = getDb();
  const nowMs = ctx.now ? ctx.now() : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const settings = ctx.settingsStore.get();
  const limitCfg = limitSettingsFrom(settings);

  const proj = db.projects.find((p) => p.id === req.projectId);
  const orgId = proj?.orgId ?? '';
  const activeCount = (db.requests as StaffRequestRecord[]).filter((r) => {
    if (r.id === req.id) return false;
    const p = db.projects.find((item) => item.id === r.projectId);
    return p?.orgId === orgId && isActiveRequestStatus(normalizeRequestStatus(r));
  }).length;
  const activePositions = (db.positions as StaffPositionRecord[]).filter((pos) => {
    const p = db.projects.find((item) => item.id === pos.projectId);
    const st = normalizePositionStatus(pos);
    return p?.orgId === orgId && (st === 'queued' || st === 'in_review');
  }).length;

  const usage = {
    designerActiveRequests: activeCount,
    positionsInRequest: Math.max(1, req.items?.length ?? 0),
    organizationPositionsInWork: activePositions,
  };
  const submitCheck = checkSubmit(limitCfg, usage);
  if (!submitCheck.allowed) {
    return { ok: false, message: submitCheck.message };
  }
  const posCheck = checkAddPositions(limitCfg, { ...usage, positionsInRequest: 0 }, usage.positionsInRequest);
  if (!posCheck.allowed) {
    return { ok: false, message: posCheck.message };
  }

  if (!req.settingsSnapshot) {
    req.settingsSnapshot = freezeSettingsForRequest(settings);
  }
  const targetStatus = normalizeRequestStatus(req);
  req.coreStatus = targetStatus;
  req.submittedAt = req.submittedAt ?? nowIso;
  const hist = ensureStatusHistory(req, nowMs);
  if (hist[hist.length - 1]?.status !== targetStatus) {
    hist.push({ at: nowMs, status: targetStatus });
  }

  const priorOrgRequests = (db.requests as StaffRequestRecord[]).filter((r) => {
    if (r.id === req.id) return false;
    const p = db.projects.find((item) => item.id === r.projectId);
    return p?.orgId === orgId && normalizeRequestStatus(r) !== 'draft';
  }).length;

  evaluateRequestVerification(req, req.settingsSnapshot, { requestOrdinal: priorOrgRequests + 1 }, nowIso, ctx);

  recordStaffEvent(
    ctx,
    {
      type: 'request.submitted',
      actor: { id: designerUserId, role: 'designer' },
      at: nowIso,
      projectId: req.projectId,
      subject: { kind: 'request', id: req.id },
      from: 'draft',
      to: targetStatus,
      visibility: 'all',
    },
    { actorName: 'Проектировщик', summary: `Заявка ${req.code || req.id} отправлена (${targetStatus})` },
  );
  return { ok: true };
}

// Если проектировщик ответил в теме заявки, находящейся в waiting_designer, сервер сам возвращает её в accepted.
export function onDesignerRepliedToThread(projectId: string, designerUserId: string, ctx: StaffContext): void {
  const db = getDb();
  const nowMs = ctx.now ? ctx.now() : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  for (const r of db.requests as StaffRequestRecord[]) {
    if (r.projectId !== projectId) continue;
    if (normalizeRequestStatus(r) !== 'waiting_designer') continue;
    const tr = applyTransition(
      { requestId: r.id, projectId: r.projectId, status: 'waiting_designer', updatedAt: r.updatedAt ?? nowIso },
      { to: 'accepted', actor: { id: designerUserId, role: 'designer' }, at: nowIso },
    );
    if (tr.ok) {
      r.coreStatus = 'accepted';
      (r as { status: string }).status = 'accepted';
      r.turn = 'veza';
      r.updatedAt = tr.state.updatedAt;
      ensureStatusHistory(r, nowMs).push({ at: nowMs, status: 'accepted' });
      recordStaffEvent(ctx, tr.event, {
        actorName: 'Проектировщик',
        summary: `Ответ проектировщика: заявка ${r.code || r.id} возвращена в работу`,
      });
    }
  }
}

export async function handleStaffRequests(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  actor: StaffActor,
  ctx: StaffContext,
): Promise<void> {
  const db = getDb();
  const nowMs = ctx.now ? ctx.now() : Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // GET /api/staff/requests — реестр
  if (url.pathname === '/api/staff/requests' && req.method === 'GET') {
    const statusFilter = (url.searchParams.get('status') ?? '').trim();
    const orgFilter = (url.searchParams.get('org') ?? '').trim().toLowerCase();
    const engineerFilter = (url.searchParams.get('engineer') ?? '').trim();
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
    const pageSize = 50;

    let list = (db.requests as StaffRequestRecord[]).map((r) => {
      const proj = db.projects.find((p) => p.id === r.projectId);
      const status = normalizeRequestStatus(r);
      const sla = buildStaffSlaView(ensureStatusHistory(r, nowMs), nowMs, r.settingsSnapshot ?? ctx.settingsStore.get());
      return {
        id: r.id,
        code: r.code,
        title: r.title,
        projectId: r.projectId,
        projectName: proj?.name ?? '',
        orgId: proj?.orgId ?? '',
        orgName: db.organizations.find((o) => o.id === proj?.orgId)?.name ?? '',
        status,
        externalLabel: externalRequestLabel(status),
        assignedStaffId: r.assignedStaffId ?? null,
        assignedStaffName: r.assignedStaffName ?? null,
        sla,
        updatedAt: r.updatedAt,
      };
    });

    if (statusFilter) list = list.filter((r) => r.status === statusFilter);
    if (orgFilter) list = list.filter((r) => r.orgId.toLowerCase() === orgFilter || r.orgName.toLowerCase().includes(orgFilter));
    if (engineerFilter) list = list.filter((r) => r.assignedStaffId === engineerFilter);
    if (q) {
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q) ||
          r.projectName.toLowerCase().includes(q) ||
          r.orgName.toLowerCase().includes(q),
      );
    }

    const total = list.length;
    const items = list.slice((page - 1) * pageSize, page * pageSize);
    sendStaffJson(res, 200, { ok: true, items, total, page, pageSize });
    return;
  }

  // GET /api/staff/requests/:id
  const detailMatch = url.pathname.match(/^\/api\/staff\/requests\/([^/]+)$/);
  if (detailMatch && req.method === 'GET') {
    const id = decodeURIComponent(detailMatch[1]);
    const item = (db.requests as StaffRequestRecord[]).find((r) => r.id === id);
    if (!item) {
      sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Заявка не найдена.' });
      return;
    }
    const status = normalizeRequestStatus(item);
    const proj = db.projects.find((p) => p.id === item.projectId);
    const positions = (db.positions as StaffPositionRecord[])
      .filter((p) => p.requestId === item.id)
      .map((p) => {
        const pst = normalizePositionStatus(p);
        return { ...p, status: pst, allowed: computePositionAllowed(pst, actor) };
      });
    const events = eventLog.snapshot().filter((e) => e.entityId === item.id || e.projectId === item.projectId);
    const sla = buildStaffSlaView(
      ensureStatusHistory(item, nowMs),
      nowMs,
      item.settingsSnapshot ?? ctx.settingsStore.get(),
    );
    sendStaffJson(res, 200, {
      ok: true,
      request: {
        ...item,
        status,
        externalLabel: externalRequestLabel(status),
        projectName: proj?.name ?? '',
        orgName: db.organizations.find((o) => o.id === proj?.orgId)?.name ?? '',
        sla,
        positions,
        resultVersions: item.resultVersions ?? [],
        settingsSnapshot: item.settingsSnapshot ?? null,
        events,
        allowed: computeRequestAllowed(status, actor),
      },
    });
    return;
  }

  // POST /api/staff/requests/:id/(accept|assign|ask|close|publish)
  const actMatch = url.pathname.match(/^\/api\/staff\/requests\/([^/]+)\/(accept|assign|ask|close|publish)$/);
  if (!actMatch || req.method !== 'POST') {
    sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Нет такого адреса.' });
    return;
  }

  const reqId = decodeURIComponent(actMatch[1]);
  const action = actMatch[2] as 'accept' | 'assign' | 'ask' | 'close' | 'publish';
  const item = (db.requests as StaffRequestRecord[]).find((r) => r.id === reqId);
  if (!item) {
    sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Заявка не найдена.' });
    return;
  }

  const coreRole = toCoreRole(actor.role);
  if (!coreRole) {
    sendStaffJson(res, 403, { ok: false, code: 'FORBIDDEN', message: 'Представитель не может менять статус заявки.' });
    return;
  }

  const body = await readStaffJson<Record<string, unknown>>(req, res);
  if (!body) return;
  const currentStatus = normalizeRequestStatus(item);

  if (action === 'assign') {
    if (coreRole !== 'coordinator') {
      sendStaffJson(res, 403, { ok: false, code: 'FORBIDDEN', message: 'Назначать исполнителя может только координатор.' });
      return;
    }
    const staffId = typeof body.staffId === 'string' ? body.staffId.trim() : '';
    const staffName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!staffId || !staffName) {
      sendStaffJson(res, 400, { ok: false, code: 'VALIDATION', message: 'Нужны staffId и name.' });
      return;
    }
    item.assignedStaffId = staffId;
    item.assignedStaffName = staffName;
    item.updatedAt = nowIso;
    ctx.scheduleSave();
    sendStaffJson(res, 200, { ok: true, requestId: item.id, assignedStaffId: staffId, assignedStaffName: staffName });
    return;
  }

  if (action === 'publish') {
    const pub = publishNextResultVersion({
      requestId: item.id,
      existingVersions: item.resultVersions ?? [],
      createdBy: actor.staffId,
      createdAt: nowIso,
      note: typeof body.note === 'string' ? body.note : undefined,
    });
    if (!pub.ok) {
      sendStaffJson(res, 400, { ok: false, code: 'NOTHING_TO_PUBLISH', message: pub.reason });
      return;
    }
    // Если заявка уже published, разрешаем публикацию следующей версии (Изм. N+1); иначе проверяем переход через ядро.
    if (currentStatus !== 'published') {
      const tr = applyTransition(
        { requestId: item.id, projectId: item.projectId, status: currentStatus, updatedAt: item.updatedAt ?? nowIso },
        { to: 'published', actor: { id: actor.staffId, role: coreRole }, at: nowIso, payload: { version: pub.version.n } },
      );
      if (!tr.ok) {
        sendStaffJson(res, 409, { ok: false, code: 'TRANSITION', coreCode: tr.code, message: tr.message });
        return;
      }
      item.coreStatus = 'published';
      (item as { status: string }).status = 'published';
      item.turn = 'designer';
      item.updatedAt = tr.state.updatedAt;
      ensureStatusHistory(item, nowMs).push({ at: nowMs, status: 'published' });
      recordStaffEvent(ctx, tr.event, {
        actorName: actor.name,
        summary: `Опубликован результат «Изм. ${pub.version.n}» по заявке ${item.code || item.id}`,
      });
    } else {
      item.updatedAt = nowIso;
      recordStaffEvent(
        ctx,
        {
          type: 'request.published',
          actor: { id: actor.staffId, role: coreRole },
          at: nowIso,
          projectId: item.projectId,
          subject: { kind: 'request', id: item.id },
          from: 'published',
          to: 'published',
          visibility: 'all',
          payload: { version: pub.version.n },
        },
        { actorName: actor.name, summary: `Опубликована новая версия «Изм. ${pub.version.n}»` },
      );
    }
    item.resultVersions = pub.versions;
    item.staleAfterResult = false;
    ctx.scheduleSave();
    sendStaffJson(res, 200, { ok: true, version: pub.version, status: item.coreStatus });
    return;
  }

  const targetMap: Record<'accept' | 'ask' | 'close', RequestStatus> = {
    accept: 'accepted',
    ask: 'waiting_designer',
    close: 'closed',
  };
  const target = targetMap[action];
  const tr = applyTransition(
    { requestId: item.id, projectId: item.projectId, status: currentStatus, updatedAt: item.updatedAt ?? nowIso },
    { to: target, actor: { id: actor.staffId, role: coreRole }, at: nowIso },
  );
  if (!tr.ok) {
    sendStaffJson(res, 409, { ok: false, code: 'TRANSITION', coreCode: tr.code, message: tr.message });
    return;
  }

  item.coreStatus = target;
  (item as { status: string }).status = target;
  item.updatedAt = tr.state.updatedAt;
  ensureStatusHistory(item, nowMs).push({ at: nowMs, status: target });

  if (action === 'accept') {
    item.turn = 'veza';
    if (!item.assignedStaffId) {
      item.assignedStaffId = actor.staffId;
      item.assignedStaffName = actor.name;
    }
  } else if (action === 'ask') {
    item.turn = 'designer';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text) {
      let thread = db.threads.find((t) => t.projectId === item.projectId);
      if (!thread) {
        thread = {
          id: `thr-${item.projectId}`,
          projectId: item.projectId,
          title: item.title || 'Переписка по заявке',
          topic: 'Заявка',
          unreadCount: 0,
          updatedAt: nowIso,
          messages: [],
        } as any;
        db.threads.push(thread!);
      }
      thread!.messages.push({
        id: `msg-${Date.now()}`,
        authorId: actor.staffId,
        authorName: actor.name,
        authorRole: 'veza_engineer',
        text,
        createdAt: nowIso,
      } as any);
      thread!.updatedAt = nowIso;
    }
  } else if (action === 'close') {
    item.closeReason = typeof body.reason === 'string' ? body.reason.trim() : '';
  }

  recordStaffEvent(ctx, tr.event, {
    actorName: actor.name,
    summary: `Заявка ${item.code || item.id}: ${currentStatus} → ${target}`,
  });
  ctx.scheduleSave();
  sendStaffJson(res, 200, {
    ok: true,
    request: {
      id: item.id,
      status: target,
      assignedStaffId: item.assignedStaffId ?? null,
      assignedStaffName: item.assignedStaffName ?? null,
      allowed: computeRequestAllowed(target, actor),
    },
  });
}
