import type { Express, Request, Response } from 'express';
import {
  buildStaffActor,
  requiredPermissionForPortalRoute,
  resolvePortalPermissions,
  type PermEntryLike,
  type PortalUserLike,
} from './permissions';
import {
  PORTAL_OFFLINE_CODE,
  PORTAL_OFFLINE_MESSAGE,
  PortalOfflineError,
  type PortalClient,
  type PortalProxyMethod,
} from './client';

export interface PortalRoutesDeps {
  client: PortalClient;
  effectivePermsOf: (user: PortalUserLike) => Promise<Record<string, PermEntryLike>>;
  now?: () => number;
}

const ALLOWED_METHODS = new Set<PortalProxyMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);

export function registerPortalRoutes(app: Express, deps: PortalRoutesDeps): void {
  app.all('/api/portal/*', async (req: Request, res: Response) => {
    const user = (req as Request & { authUser?: PortalUserLike }).authUser;
    if (!user) {
      res.status(401).json({ ok: false, code: 'UNAUTHORIZED', message: 'Требуется вход в систему.' });
      return;
    }

    const method = req.method.toUpperCase() as PortalProxyMethod;
    if (!ALLOWED_METHODS.has(method)) {
      res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Метод не поддерживается.' });
      return;
    }

    const rawSuffix = req.params[0] || '';
    const subPath = `/${String(rawSuffix).replace(/^\/+/, '')}`;
    const qIdx = req.originalUrl.indexOf('?');
    const query = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';

    const permsMap = await deps.effectivePermsOf(user);
    const granted = resolvePortalPermissions(user, permsMap, deps.now?.());
    const needed = requiredPermissionForPortalRoute(method, subPath);

    if (!granted.includes(needed)) {
      res.status(403).json({
        ok: false,
        code: 'FORBIDDEN',
        message: `Недостаточно прав для этого действия (${needed}).`,
      });
      return;
    }

    const actor = buildStaffActor(user, granted);
    if (!actor) {
      res.status(403).json({ ok: false, code: 'FORBIDDEN', message: 'Недостаточно прав для работы с кабинетом.' });
      return;
    }

    const headerReqId = req.headers['x-request-id'];
    const requestId = typeof headerReqId === 'string' && headerReqId.trim() ? headerReqId.trim() : undefined;

    try {
      const upstream = await deps.client.proxy({
        method,
        pathWithQuery: `${subPath}${query}`,
        actor,
        body: method === 'GET' || method === 'DELETE' ? undefined : req.body,
        requestId,
      });

      if (upstream.body !== null && typeof upstream.body === 'object') {
        res.status(upstream.status).json(upstream.body);
      } else if (upstream.rawText) {
        res.status(upstream.status).type(upstream.contentType).send(upstream.rawText);
      } else {
        res.status(upstream.status).end();
      }
    } catch (err) {
      if (err instanceof PortalOfflineError) {
        res.status(503).json({ ok: false, code: PORTAL_OFFLINE_CODE, message: PORTAL_OFFLINE_MESSAGE });
        return;
      }
      res.status(502).json({ ok: false, code: 'PORTAL_PROXY_ERROR', message: 'Ошибка при обращении к кабинету проектировщика.' });
    }
  });
}
