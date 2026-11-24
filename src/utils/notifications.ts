export type NotificationCategory = 'draft' | 'message';
export type NotificationFilter = 'all' | 'draft' | 'message';
export type NotificationTone = 'green' | 'amber' | 'sky' | 'neutral';

export interface RawCabinetRequestSnapshot {
  id: string;
  title: string;
  objId: string;
  objShort: string;
  kind: string;
  status: 'draft' | 'need' | 'prelim' | 'sent' | 'closed';
  statusLabel: string;
  turnWho: string;
  turnNote: string;
  ver: number;
  when: string;
  due?: string;
  note?: string;
  ask?: string;
  totalPositions: number;
  sentPositions: number;
  readyPositions: number;
  prelimPositions: number;
  incompletePositions: number;
  lastHistoryWhat?: string;
  lastHistoryWhen?: string;
}

export interface RawCabinetMessageSnapshot {
  channelKey: string;
  objId: string;
  objShort: string;
  channelId: string;
  channelTitle: string;
  unread: number;
  authorName: string;
  authorInitials: string;
  authorRole: string;
  isVezaSpecialist: boolean;
  when: string;
  text: string;
  attachment?: string;
  bind?: string;
}

export interface RawCabinetSyncPayload {
  requests: RawCabinetRequestSnapshot[];
  messages: RawCabinetMessageSnapshot[];
}

export type NotificationTarget =
  | { screen: 'rqv'; rq: string }
  | { screen: 'chat'; chObj: string; ch: string };

export interface CabinetNotificationItem {
  baseKey: string;
  revisionKey: string;
  category: NotificationCategory;
  tone: NotificationTone;
  code?: string;
  statusLabel: string;
  title: string;
  subtitle: string;
  detail: string;
  metaNote?: string;
  unreadCount?: number;
  author?: {
    name: string;
    initials: string;
    role: string;
  };
  when: string;
  priority: number;
  defaultUnread: boolean;
  target: NotificationTarget;
}

export interface NotificationCounts {
  totalVisible: number;
  totalUnread: number;
  draftUnread: number;
  messageUnread: number;
  draftTotal: number;
  messageTotal: number;
}

export function formatDraftProgress(req: RawCabinetRequestSnapshot): {
  statusLabel: string;
  detail: string;
  tone: NotificationTone;
  metaNote?: string;
  priority: number;
  defaultUnread: boolean;
} {
  if (req.status === 'draft') {
    if (req.sentPositions > 0) {
      const remaining = Math.max(0, req.totalPositions - req.sentPositions);
      return {
        statusLabel: `Черновик · отправлено ${req.sentPositions} из ${req.totalPositions}`,
        detail:
          req.lastHistoryWhat
            ? `Последнее действие: ${req.lastHistoryWhat}. Осталось в черновике: ${remaining}.`
            : `Часть позиций уже в работе у инженера ВЕЗА, ${remaining} поз. можно дополнить позже.`,
        tone: 'green',
        metaNote: req.ver > 0 ? `ред. ${req.ver}` : undefined,
        priority: 85,
        defaultUnread: true,
      };
    }

    if (req.totalPositions === 0) {
      return {
        statusLabel: 'Черновик · ждёт исходные данные',
        detail:
          req.note?.trim() ||
          'Позиции ещё не добавлены — можно заполнить только расход воздуха и отправить на предварительный подбор.',
        tone: 'neutral',
        metaNote: 'Виден только вам',
        priority: 45,
        defaultUnread: false,
      };
    }

    const parts: string[] = [];
    if (req.readyPositions > 0) {
      parts.push(
        `${req.readyPositions} поз. ${req.readyPositions === 1 ? 'готова' : 'готовы'} к точному подбору`,
      );
    }
    if (req.prelimPositions > 0) {
      parts.push(`${req.prelimPositions} поз. — только предварительные данные`);
    }
    if (req.incompletePositions > 0) {
      parts.push(
        `${req.incompletePositions} поз. ${req.incompletePositions === 1 ? 'требует' : 'требуют'} расхода`,
      );
    }

    const canSend = req.readyPositions > 0 || req.prelimPositions > 0;
    return {
      statusLabel: canSend
        ? `Черновик · ${req.readyPositions + req.prelimPositions} из ${req.totalPositions} к отправке`
        : 'Черновик · заполнение параметров',
      detail: parts.length > 0 ? parts.join('; ') + '.' : req.note?.trim() || 'Черновик сохранён локально.',
      tone: canSend ? 'amber' : 'neutral',
      metaNote: 'Можно отправить с неполными данными',
      priority: canSend ? 72 : 48,
      defaultUnread: canSend,
    };
  }

  if (req.status === 'need') {
    return {
      statusLabel: 'Нужны данные по заявке',
      detail: req.ask?.trim() || 'Инженер ВЕЗА запросил уточнение исходных параметров.',
      tone: 'amber',
      metaNote: 'Ход за вами',
      priority: 95,
      defaultUnread: true,
    };
  }

  if (req.status === 'prelim') {
    return {
      statusLabel: 'Предварительный подбор готов',
      detail:
        req.note?.trim() ||
        'Инженер подготовил предварительный подбор с допущениями — проверьте и уточните параметры.',
      tone: 'sky',
      metaNote: req.ver > 0 ? `ред. ${req.ver} · ждёт проверки` : 'Ждёт проверки',
      priority: 90,
      defaultUnread: true,
    };
  }

  if (req.status === 'sent') {
    const isSupplemented = req.ver > 1;
    const isFresh = req.when === 'сейчас' || req.lastHistoryWhen === 'сейчас';
    return {
      statusLabel: isSupplemented
        ? `Дополнена · ред. ${req.ver} в работе`
        : isFresh
          ? 'Отправлена инженеру ВЕЗА'
          : 'Принята инженером ВЕЗА',
      detail:
        req.lastHistoryWhat
          ? `${req.lastHistoryWhat}.`
          : req.due
            ? `Заявка передана в отдел подбора, ориентировочный ответ до ${req.due}.`
            : 'Заявка принята инженером ВЕЗА в обработку.',
      tone: 'green',
      metaNote: req.due ? `Ответ до ${req.due}` : req.ver > 0 ? `ред. ${req.ver}` : undefined,
      priority: isFresh ? 94 : isSupplemented ? 82 : 60,
      defaultUnread: isSupplemented || isFresh,
    };
  }

  return {
    statusLabel: req.statusLabel || 'Закрыта',
    detail: 'Обработка заявки завершена, документы доступны в карточке объекта.',
    tone: 'neutral',
    metaNote: req.ver > 0 ? `ред. ${req.ver}` : undefined,
    priority: 15,
    defaultUnread: false,
  };
}

export function buildCabinetNotifications(
  payload: RawCabinetSyncPayload,
): CabinetNotificationItem[] {
  const items: CabinetNotificationItem[] = [];

  for (const req of payload.requests) {
    if (req.status === 'closed') continue;

    const progress = formatDraftProgress(req);
    const baseKey = `req:${req.id}`;
    const revisionKey = [
      req.id,
      req.status,
      req.ver,
      req.sentPositions,
      req.readyPositions,
      req.prelimPositions,
      req.totalPositions,
      req.lastHistoryWhat || '',
    ].join('|');

    items.push({
      baseKey,
      revisionKey,
      category: 'draft',
      tone: progress.tone,
      code: req.id,
      statusLabel: progress.statusLabel,
      title: req.title,
      subtitle: `${req.objShort} · ${req.kind}`,
      detail: progress.detail,
      metaNote: progress.metaNote,
      when: req.lastHistoryWhen || req.when,
      priority: progress.priority,
      defaultUnread: progress.defaultUnread,
      target: { screen: 'rqv', rq: req.id },
    });
  }

  for (const msg of payload.messages) {
    if (!msg.isVezaSpecialist) continue;

    const hasUnread = msg.unread > 0;
    const baseKey = `msg:${msg.channelKey}`;
    const revisionKey = `${msg.channelKey}|${msg.unread}|${msg.when}|${msg.text.slice(0, 48)}`;

    items.push({
      baseKey,
      revisionKey,
      category: 'message',
      tone: hasUnread ? 'green' : 'neutral',
      statusLabel: hasUnread
        ? msg.unread > 1
          ? `Новых сообщений: ${msg.unread}`
          : 'Новое сообщение от ВЕЗА'
        : 'Сообщение специалиста ВЕЗА',
      title: msg.authorName,
      subtitle: `${msg.objShort} · # ${msg.channelTitle}`,
      detail: msg.text,
      metaNote: msg.attachment || (msg.bind ? `Привязка: ${msg.bind}` : undefined),
      unreadCount: msg.unread,
      author: {
        name: msg.authorName,
        initials: msg.authorInitials,
        role: msg.authorRole,
      },
      when: msg.when,
      priority: hasUnread ? 92 + Math.min(msg.unread, 5) : 35,
      defaultUnread: hasUnread,
      target: { screen: 'chat', chObj: msg.objId, ch: msg.channelId },
    });
  }

  items.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.baseKey.localeCompare(b.baseKey, 'ru');
  });

  return items;
}

export function isNotificationUnread(
  item: CabinetNotificationItem,
  readRevisions: Record<string, string>,
): boolean {
  if (!item.defaultUnread) return false;
  return readRevisions[item.baseKey] !== item.revisionKey;
}

export function filterNotifications(
  items: CabinetNotificationItem[],
  filter: NotificationFilter,
  onlyUnread: boolean,
  readRevisions: Record<string, string>,
  dismissedRevisions: Record<string, string>,
): CabinetNotificationItem[] {
  return items.filter((item) => {
    if (dismissedRevisions[item.baseKey] === item.revisionKey) return false;
    if (filter !== 'all' && item.category !== filter) return false;
    if (onlyUnread && !isNotificationUnread(item, readRevisions)) return false;
    return true;
  });
}

export function getNotificationCounts(
  items: CabinetNotificationItem[],
  readRevisions: Record<string, string>,
  dismissedRevisions: Record<string, string>,
): NotificationCounts {
  let totalVisible = 0;
  let totalUnread = 0;
  let draftUnread = 0;
  let messageUnread = 0;
  let draftTotal = 0;
  let messageTotal = 0;

  for (const item of items) {
    if (dismissedRevisions[item.baseKey] === item.revisionKey) continue;
    totalVisible += 1;
    if (item.category === 'draft') draftTotal += 1;
    if (item.category === 'message') messageTotal += 1;

    if (isNotificationUnread(item, readRevisions)) {
      totalUnread += 1;
      if (item.category === 'draft') draftUnread += 1;
      if (item.category === 'message') messageUnread += 1;
    }
  }

  return {
    totalVisible,
    totalUnread,
    draftUnread,
    messageUnread,
    draftTotal,
    messageTotal,
  };
}
