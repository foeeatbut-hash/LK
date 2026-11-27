// Лимиты нагрузки на проектировщика. Значения настраиваются администратором.

export interface Limits {
  /** Активных заявок на проектировщика. */
  maxActiveRequests: number;
  /** Позиций в одной заявке. */
  maxPositionsPerRequest: number;
}

export const DEFAULT_LIMITS: Limits = { maxActiveRequests: 3, maxPositionsPerRequest: 10 };

export type LimitReasonCode = 'active_requests_limit' | 'positions_limit';

export type LimitCheck =
  | { allowed: true }
  | { allowed: false; code: LimitReasonCode; limit: number; current: number; message: string };

// «Активная» заявка — по isActiveRequestStatus (status/request): черновики
// и завершённые не считаются. Считает вызывающий: ядро базы не видит.
export function canSubmitRequest(activeRequests: number, limits: Limits = DEFAULT_LIMITS): LimitCheck {
  if (activeRequests >= limits.maxActiveRequests) {
    return {
      allowed: false,
      code: 'active_requests_limit',
      limit: limits.maxActiveRequests,
      current: activeRequests,
      message: `Активных заявок уже ${activeRequests} из ${limits.maxActiveRequests}. Дождитесь результата по одной из них.`,
    };
  }
  return { allowed: true };
}

// `adding` — сколько позиций хотят добавить сейчас (по умолчанию одну).
export function canAddPositions(currentPositions: number, adding = 1, limits: Limits = DEFAULT_LIMITS): LimitCheck {
  if (currentPositions + adding > limits.maxPositionsPerRequest) {
    return {
      allowed: false,
      code: 'positions_limit',
      limit: limits.maxPositionsPerRequest,
      current: currentPositions,
      message: `В заявке не больше ${limits.maxPositionsPerRequest} позиций (сейчас ${currentPositions}).`,
    };
  }
  return { allowed: true };
}
