import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCabinetNotifications,
  filterNotifications,
  getNotificationCounts,
  isNotificationUnread,
  type RawCabinetSyncPayload,
} from './notifications.ts';

const BASE_PAYLOAD: RawCabinetSyncPayload = {
  requests: [
    {
      id: 'З-1051',
      title: 'Подбор приточных установок П2, П3',
      objId: 'sp2',
      objShort: 'Северный парк, корп. 2',
      kind: 'Подбор оборудования',
      status: 'draft',
      statusLabel: 'Черновик',
      turnWho: 'вы',
      turnNote: 'дополнить и отправить',
      ver: 0,
      when: 'сегодня, 14:02',
      note: 'П3 — расход ориентировочный.',
      totalPositions: 2,
      sentPositions: 0,
      readyPositions: 1,
      prelimPositions: 1,
      incompletePositions: 0,
    },
    {
      id: 'З-1038',
      title: 'Хватит ли места для выемки фильтра П1',
      objId: 'sp2',
      objShort: 'Северный парк, корп. 2',
      kind: 'Вопрос инженеру',
      status: 'need',
      statusLabel: 'Нужны данные',
      turnWho: 'вы',
      turnNote: 'ответить',
      ver: 1,
      when: 'сегодня, 13:02',
      ask: 'Укажите длину камеры по новому плану — от неё зависит вариант П1.',
      totalPositions: 0,
      sentPositions: 0,
      readyPositions: 0,
      prelimPositions: 0,
      incompletePositions: 0,
    },
    {
      id: 'З-1049',
      title: 'КП по дымоудалению ДУ1–ДУ3',
      objId: 'sp2',
      objShort: 'Северный парк, корп. 2',
      kind: 'Запрос КП',
      status: 'draft',
      statusLabel: 'Черновик',
      turnWho: 'вы',
      turnNote: 'дополнить и отправить',
      ver: 0,
      when: '12 ноя',
      note: 'Ждём спецификацию ДУ от смежников.',
      totalPositions: 0,
      sentPositions: 0,
      readyPositions: 0,
      prelimPositions: 0,
      incompletePositions: 0,
    },
    {
      id: 'З-1030',
      title: 'Подбор клапанов ДУ',
      objId: 'lc',
      objShort: 'Склад 3, «Восток»',
      kind: 'Подбор оборудования',
      status: 'closed',
      statusLabel: 'Закрыта',
      turnWho: '—',
      turnNote: '',
      ver: 2,
      when: '14 ноя',
      totalPositions: 0,
      sentPositions: 0,
      readyPositions: 0,
      prelimPositions: 0,
      incompletePositions: 0,
    },
  ],
  messages: [
    {
      channelKey: 'sp2.kip',
      objId: 'sp2',
      objShort: 'Северный парк, корп. 2',
      channelId: 'kip',
      channelTitle: 'КИПиА',
      unread: 2,
      authorName: 'Дмитрий Ефимов',
      authorInitials: 'ДЕ',
      authorRole: 'КИПиА · ВЕЗА',
      isVezaSpecialist: true,
      when: '10:21',
      text: 'Штатно Modbus RTU по RS-485. BACnet IP — опция.',
      attachment: 'Карта регистров ША П1.xlsx',
    },
    {
      channelKey: 'sh.ovik',
      objId: 'sh',
      objShort: 'Школа, мкр. Солнечный',
      channelId: 'ovik',
      channelTitle: 'ОВиК',
      unread: 1,
      authorName: 'Сергей Лаптев',
      authorInitials: 'СЛ',
      authorRole: 'ОВиК · ВЕЗА',
      isVezaSpecialist: true,
      when: 'вчера',
      text: 'Распознал 15 систем из 17; у П7 и В7 расход написан от руки.',
    },
    {
      channelKey: 'sp2.du',
      objId: 'sp2',
      objShort: 'Северный парк, корп. 2',
      channelId: 'du',
      channelTitle: 'ДУ и ПД',
      unread: 0,
      authorName: 'Павел Рябов',
      authorInitials: 'ПР',
      authorRole: 'ОВиК · Югпроект',
      isVezaSpecialist: false,
      when: '22 ноя',
      text: 'ДУ1: трасса на кровле 14 м.',
    },
  ],
};

test('buildCabinetNotifications builds draft statuses and VEZA specialist messages while omitting closed requests and non-VEZA authors', () => {
  const items = buildCabinetNotifications(BASE_PAYLOAD);

  // Closed request З-1030 and non-VEZA author message sp2.du should be omitted
  assert.equal(items.some((i) => i.code === 'З-1030'), false);
  assert.equal(items.some((i) => i.baseKey === 'msg:sp2.du'), false);

  const draft1051 = items.find((i) => i.code === 'З-1051');
  assert.ok(draft1051);
  assert.equal(draft1051.category, 'draft');
  assert.match(draft1051.statusLabel, /Черновик · 2 из 2 к отправке/);
  assert.equal(draft1051.defaultUnread, true);

  const msgKip = items.find((i) => i.baseKey === 'msg:sp2.kip');
  assert.ok(msgKip);
  assert.equal(msgKip.category, 'message');
  assert.equal(msgKip.title, 'Дмитрий Ефимов');
  assert.equal(msgKip.statusLabel, 'Новых сообщений: 2');
  assert.equal(msgKip.metaNote, 'Карта регистров ША П1.xlsx');
});

test('draft status change produces a new revisionKey and resurfaces a previously read notification as unread', () => {
  const initialItems = buildCabinetNotifications(BASE_PAYLOAD);
  const draftBefore = initialItems.find((i) => i.code === 'З-1051')!;
  const readRevisions: Record<string, string> = {
    [draftBefore.baseKey]: draftBefore.revisionKey,
  };
  assert.equal(isNotificationUnread(draftBefore, readRevisions), false);

  // User sends 1 of 2 positions from draft З-1051
  const updatedPayload: RawCabinetSyncPayload = {
    ...BASE_PAYLOAD,
    requests: BASE_PAYLOAD.requests.map((r) =>
      r.id === 'З-1051'
        ? {
            ...r,
            ver: 1,
            sentPositions: 1,
            lastHistoryWhat: 'отправлено: П2 (окончательный подбор)',
            lastHistoryWhen: 'сейчас',
          }
        : r,
    ),
  };

  const nextItems = buildCabinetNotifications(updatedPayload);
  const draftAfter = nextItems.find((i) => i.code === 'З-1051')!;
  assert.notEqual(draftAfter.revisionKey, draftBefore.revisionKey);
  assert.match(draftAfter.statusLabel, /отправлено 1 из 2/);
  assert.equal(isNotificationUnread(draftAfter, readRevisions), true);
});

test('filterNotifications and getNotificationCounts accurately separate drafts, messages, and unread states', () => {
  const items = buildCabinetNotifications(BASE_PAYLOAD);
  const readRevisions: Record<string, string> = {};
  const dismissedRevisions: Record<string, string> = {};

  const counts = getNotificationCounts(items, readRevisions, dismissedRevisions);
  assert.equal(counts.draftTotal, 3);
  assert.equal(counts.messageTotal, 2);
  assert.equal(counts.draftUnread, 2); // З-1051 + З-1038 (З-1049 empty waiting spec is read by default)
  assert.equal(counts.messageUnread, 2); // sp2.kip + sh.ovik
  assert.equal(counts.totalUnread, 4);

  const onlyMessages = filterNotifications(items, 'message', true, readRevisions, dismissedRevisions);
  assert.equal(onlyMessages.length, 2);
  assert.ok(onlyMessages.every((i) => i.category === 'message'));

  // Mark one specialist message as read
  readRevisions[onlyMessages[0].baseKey] = onlyMessages[0].revisionKey;
  const updatedCounts = getNotificationCounts(items, readRevisions, dismissedRevisions);
  assert.equal(updatedCounts.messageUnread, 1);
  assert.equal(updatedCounts.totalUnread, 3);
});

test('full draft submission transitions status to sent and resurfaces as unread high-priority notification', () => {
  const sentPayload: RawCabinetSyncPayload = {
    ...BASE_PAYLOAD,
    requests: BASE_PAYLOAD.requests.map((r) =>
      r.id === 'З-1051'
        ? {
            ...r,
            status: 'sent',
            ver: 1,
            due: '26 ноя',
            sentPositions: 2,
            lastHistoryWhat: 'отправлено: П2 (окончательный подбор), П3 (предварительный подбор)',
            lastHistoryWhen: 'сейчас',
          }
        : r,
    ),
  };

  const items = buildCabinetNotifications(sentPayload);
  const z1051 = items.find((i) => i.code === 'З-1051')!;
  assert.equal(z1051.statusLabel, 'Отправлена инженеру ВЕЗА');
  assert.equal(z1051.defaultUnread, true);
  assert.equal(isNotificationUnread(z1051, {}), true);
  assert.ok(z1051.priority >= 90);
});
