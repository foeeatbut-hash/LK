import { randomUUID } from 'node:crypto';
import { encodeActor, SERVICE_CALL_TIMEOUT_MS, type ActorRef, type ServiceHeaders } from '@veza/core';
import type { ServiceKeyStore } from '../service/keys';

export const PORTAL_OFFLINE_CODE = 'PORTAL_OFFLINE';
export const PORTAL_OFFLINE_MESSAGE =
  'Кабинет проектировщика недоступен, данные покажутся, когда связь восстановится';

export class PortalOfflineError extends Error {
  readonly code = PORTAL_OFFLINE_CODE;
  readonly status = 503;

  constructor(cause?: unknown) {
    super(PORTAL_OFFLINE_MESSAGE);
    this.name = 'PortalOfflineError';
    if (cause !== undefined) (this as Error & { cause?: unknown }).cause = cause;
  }
}

export type PortalProxyMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface PortalProxyRequest {
  method: PortalProxyMethod;
  /** Путь после `/api/staff` с опциональной строкой запроса, например `/queue?filter=mine`. */
  pathWithQuery: string;
  actor: ActorRef;
  body?: unknown;
  requestId?: string;
}

export interface PortalProxyResponse {
  status: number;
  contentType: string;
  body: unknown;
  rawText: string;
  requestId: string;
}

export interface PortalClient {
  proxy(req: PortalProxyRequest): Promise<PortalProxyResponse>;
}

export interface PortalClientOptions {
  baseUrl: string;
  keyStore: ServiceKeyStore;
  timeoutMs?: number;
  retryDelaysMs?: readonly number[];
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createPortalClient(options: PortalClientOptions): PortalClient {
  const normalizedBase = options.baseUrl.replace(/\/+$/, '');
  const timeoutMs = options.timeoutMs ?? SERVICE_CALL_TIMEOUT_MS;

  return {
    async proxy(req: PortalProxyRequest): Promise<PortalProxyResponse> {
      const requestId = req.requestId || randomUUID();
      const suffix = req.pathWithQuery.startsWith('/') ? req.pathWithQuery : `/${req.pathWithQuery}`;
      const url = `${normalizedBase}/api/staff${suffix}`;
      const hasBody = req.method !== 'GET' && req.method !== 'DELETE' && req.body !== undefined;
      const retryDelays = options.retryDelaysMs ?? (req.method === 'GET' ? [200, 500] : []);

      const headers: Record<string, string> = {
        ...({
          'x-service-key': options.keyStore.getOutgoingKey('lkin_to_lkout'),
          'x-act-as': encodeActor(req.actor),
          'x-request-id': requestId,
        } satisfies ServiceHeaders),
        ...(hasBody ? { 'content-type': 'application/json' } : {}),
      };

      const payload = hasBody ? JSON.stringify(req.body) : undefined;
      let lastError: unknown;

      for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
        try {
          const res = await fetch(url, {
            method: req.method,
            headers,
            body: payload,
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (RETRYABLE_STATUS.has(res.status) && attempt < retryDelays.length) {
            await sleep(retryDelays[attempt]);
            continue;
          }
          const rawText = await res.text();
          const contentType = res.headers.get('content-type') || 'application/json; charset=utf-8';
          let body: unknown = null;
          if (rawText) {
            try {
              body = JSON.parse(rawText);
            } catch {
              body = rawText;
            }
          }
          return { status: res.status, contentType, body, rawText, requestId };
        } catch (err) {
          lastError = err;
          if (attempt < retryDelays.length) {
            await sleep(retryDelays[attempt]);
            continue;
          }
        }
      }

      throw new PortalOfflineError(lastError);
    },
  };
}
