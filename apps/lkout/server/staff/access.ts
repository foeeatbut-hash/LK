// Управление анкетами доступа и ссылками представителей: /api/staff/access/* и /api/staff/rep-links* (R04, R05).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getDb } from '../../src/api/mockDb';
import type { UserProfile } from '../../src/types/domain';
import { readStaffJson, recordStaffEvent, sendStaffJson, type StaffActor, type StaffContext } from './events';
import type { StaffRequestRecord } from './requests';

export async function handleStaffRepLinksRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  actor: StaffActor,
  ctx: StaffContext,
): Promise<void> {
  if (url.pathname === '/api/staff/rep-links' && req.method === 'GET') {
    sendStaffJson(res, 200, { ok: true, links: ctx.repLinkStore.listLinks() });
    return;
  }
  if (url.pathname === '/api/staff/rep-links' && req.method === 'POST') {
    if (!['representative', 'coordinator', 'admin'].includes(actor.role)) {
      sendStaffJson(res, 403, { ok: false, code: 'FORBIDDEN', message: 'Создавать ссылки может представитель или координатор.' });
      return;
    }
    const body = await readStaffJson<{ region?: string; orgHint?: string; expiresInDays?: number }>(req, res);
    if (!body) return;
    const link = ctx.repLinkStore.createLink({
      staffId: actor.staffId,
      staffName: actor.name,
      region: body.region ?? 'РФ',
      orgHint: body.orgHint,
      expiresInDays: body.expiresInDays,
    });
    sendStaffJson(res, 200, { ok: true, link });
    return;
  }
  const delMatch = url.pathname.match(/^\/api\/staff\/rep-links\/([^/]+)$/);
  if (delMatch && req.method === 'DELETE') {
    const revoked = ctx.repLinkStore.revokeLink(decodeURIComponent(delMatch[1]));
    if (!revoked) {
      sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Ссылка не найдена.' });
      return;
    }
    sendStaffJson(res, 200, { ok: true, link: revoked });
    return;
  }
  sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Нет такого адреса.' });
}

export async function handleStaffAccessRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  actor: StaffActor,
  ctx: StaffContext,
): Promise<void> {
  if (url.pathname === '/api/staff/access' && req.method === 'GET') {
    const status = url.searchParams.get('status') as 'pending' | 'confirmed' | 'rejected' | null;
    sendStaffJson(res, 200, { ok: true, applications: ctx.repLinkStore.listApplications(status || undefined) });
    return;
  }
  const match = url.pathname.match(/^\/api\/staff\/access\/([^/]+)\/(confirm|reject)$/);
  if (!match || req.method !== 'POST') {
    sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Нет такого адреса.' });
    return;
  }
  const userId = decodeURIComponent(match[1]);
  const action = match[2];
  const db = getDb();
  const user = db.users.find((u) => u.id === userId) as (UserProfile & { accessStatus?: string }) | undefined;
  if (!user) {
    sendStaffJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Пользователь не найден.' });
    return;
  }
  const body = await readStaffJson<{ orgId?: string; newOrg?: { name: string; city: string }; crmId?: string; reason?: string }>(req, res);
  if (!body) return;
  const nowIso = new Date(ctx.now ? ctx.now() : Date.now()).toISOString();

  if (action === 'confirm') {
    user.accessStatus = 'confirmed';
    if (body.orgId) {
      const targetOrg = db.organizations.find((o) => o.id === body.orgId);
      if (targetOrg) {
        user.orgId = targetOrg.id;
        user.orgName = targetOrg.name;
      }
    } else if (body.newOrg?.name) {
      const newOrgId = `org-${Date.now()}`;
      db.organizations.push({ id: newOrgId, name: body.newOrg.name, city: body.newOrg.city || '—', isVeza: false });
      user.orgId = newOrgId;
      user.orgName = body.newOrg.name;
    }
    ctx.repLinkStore.markConfirmed(userId, body.crmId);
    const promotedRequests: string[] = [];
    for (const r of db.requests as StaffRequestRecord[]) {
      const proj = db.projects.find((p) => p.id === r.projectId);
      if ((r.coreStatus === 'pending_confirmation' || (r.status as string) === 'pending_confirmation') && proj?.orgId === user.orgId) {
        r.coreStatus = 'submitted';
        (r as { status: string }).status = 'submitted';
        r.submittedAt = nowIso;
        r.updatedAt = nowIso;
        promotedRequests.push(r.id);
        recordStaffEvent(
          ctx,
          {
            type: 'request.confirmed',
            actor: { id: actor.staffId, role: 'coordinator' },
            at: nowIso,
            projectId: r.projectId,
            subject: { kind: 'request', id: r.id },
            from: 'pending_confirmation',
            to: 'submitted',
            visibility: 'all',
          },
          { actorName: actor.name, summary: `Заявка ${r.code || r.id} передана в работу после подтверждения доступа` },
        );
      }
    }
    recordStaffEvent(
      ctx,
      {
        type: 'access.confirmed',
        actor: { id: actor.staffId, role: 'coordinator' },
        at: nowIso,
        projectId: '',
        subject: { kind: 'project', id: userId },
        visibility: 'all',
        payload: { userId, orgId: user.orgId, crmId: body.crmId ?? null },
      },
      { actorName: actor.name, summary: `Доступ подтверждён: ${user.name}` },
    );
    ctx.sendMail({
      to: user.email,
      subject: 'Доступ в кабинет ВЕЗА подтверждён',
      text: 'Представитель ВЕЗА подтвердил вашу учётную запись. Все ожидавшие заявки переданы в работу.',
    });
    ctx.scheduleSave();
    sendStaffJson(res, 200, { ok: true, userId, promotedRequests });
    return;
  }

  const reason = (body.reason ?? '').trim() || 'Анкета отклонена представителем ВЕЗА.';
  user.accessStatus = 'rejected';
  ctx.repLinkStore.markRejected(userId, reason);
  ctx.closeAllUserSessions(userId);
  const closedRequests: string[] = [];
  for (const r of db.requests as StaffRequestRecord[]) {
    const proj = db.projects.find((p) => p.id === r.projectId);
    if (proj?.orgId === user.orgId && r.coreStatus !== 'closed') {
      r.coreStatus = 'closed';
      (r as { status: string }).status = 'closed';
      r.closeReason = reason;
      r.updatedAt = nowIso;
      closedRequests.push(r.id);
    }
  }
  ctx.sendMail({
    to: user.email,
    subject: 'Запрос доступа в кабинет ВЕЗА отклонён',
    text: `Ваш запрос доступа отклонён. Причина: ${reason}`,
  });
  ctx.scheduleSave();
  sendStaffJson(res, 200, { ok: true, userId, closedRequests });
}
