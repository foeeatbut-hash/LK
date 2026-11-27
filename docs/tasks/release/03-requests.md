# Заявки: сервер

<a id="r05"></a>
## R05. LKOUT: маршруты сотрудников `/api/staff/*`

### Что
Сотрудники ВЕЗА работают с данными проектировщиков через внутренний вход
сервера LKOUT. Этот вход доступен только серверу LKIN и только из
внутренней сети.

### Где
- `apps/lkout/server/staff/` — `routes.ts`, `queue.ts`, `requests.ts`, `positions.ts`, `access.ts`, `settings.ts`, `events.ts`;
- `apps/lkout/server/index.ts` — второй порт.

### Опирается на
- `packages/core`: `status/request` (`applyTransition`), `status/position` (`applyPositionTransition`), `verification`, `limits`, `settings` (`PortalSettings`, `validateSettings`, `diffSettings`, `freezeSettingsForRequest`), `events`;
- R01 — `requireService('lkin→lkout')`, `ActorRef`.

### Логика

**Два входа, один процесс**
- Кабинет проектировщика: `LKOUT_PORT` (по умолчанию 3000), снаружи через прокси.
- Внутренний вход: `LKOUT_INTERNAL_PORT` (по умолчанию 3001), адрес `LKOUT_INTERNAL_HOST` (по умолчанию `127.0.0.1`).
- `/api/staff/*` и `/api/service/*` подключаются **только** на внутренний порт. На внешнем — `404`. Проверка: запрос на внешний порт.
- Все маршруты — `requireService` + действующий из `x-act-as`, вида только `staff`.

**Роль для правил**
`ActorRef.role` переводится в роль `@veza/core`:

| `ActorRef.role` | Роль `@veza/core` |
|---|---|
| `engineer` | `engineer` |
| `coordinator`, `admin` | `coordinator` |
| `representative` | без переходов заявки; только доступ |

**Маршруты**

| Метод и путь | Что | Ошибки |
|---|---|---|
| `GET /api/staff/queue?filter=all\|mine\|unassigned\|overdue&class=&q=` | Карточки очереди: заявка, проект, организация, статус, «чей ход», срок (`evaluateSla`), инженер, число позиций по статусам | — |
| `GET /api/staff/requests?status=&org=&engineer=&from=&to=&q=&page=` | Реестр | — |
| `GET /api/staff/requests/:id` | Заявка целиком: позиции с требованием и подбором, причины отбора (`VerificationDecision`), решения, версии результата, снимок настроек, журнал событий. **С внутренним.** Плюс `allowed: string[]` — действия, которые этому сотруднику можно сейчас (по ядру); у каждой позиции — свой `allowed` | `NOT_FOUND` |
| `POST …/:id/accept` | `submitted\|returned → accepted`, назначает на себя, если никто не назначен | `TRANSITION` |
| `POST …/:id/assign {staffId, name}` | Назначение; только `coordinator` | `FORBIDDEN` |
| `POST …/:id/ask {text}` | Вопрос проектировщику: сообщение в тему заявки (R17) и `→ waiting_designer` | `TRANSITION` |
| `POST …/:id/close {reason}` | `→ closed` | `TRANSITION` |
| `POST /api/staff/positions/:id/take` | `queued → in_review`, назначает на себя | `TRANSITION` |
| `POST /api/staff/positions/:id/decide` | См. ниже | `TRANSITION`, `VALIDATION` |
| `POST …/requests/:id/publish {note?}` | Версия результата (R08) | `NOTHING_TO_PUBLISH` |
| `GET /api/staff/access?status=pending` | Анкеты | — |
| `POST /api/staff/access/:userId/confirm {orgId?\|newOrg{…}, crmId?}` | Подтверждение (R04) | `NOT_FOUND` |
| `POST /api/staff/access/:userId/reject {reason}` | Отклонение | — |
| `GET/POST/DELETE /api/staff/rep-links` | Ссылки представителя (R04). Создавать — `representative`, `coordinator` | — |
| `GET /api/staff/settings` | Текущие `PortalSettings` | — |
| `PUT /api/staff/settings` | `validateSettings` → сохранить → событие `settings.changed` с `diffSettings`. Только `admin` | `VALIDATION`, `FORBIDDEN` |
| `GET /api/staff/events?after=<id>&limit=` | Лента событий для LKIN (запасной путь к R01) | — |

Тело `decide`:

```json
{ "decision": "verified" }
{ "decision": "corrected", "variant": {…}, "diff": [{ "field": "…", "was": "…", "now": "…" }], "reason": "…" }
{ "decision": "rejected", "reason": "…", "whatToDo": "…" }
```

**Правила**
- Каждое изменение идёт через `applyTransition` / `applyPositionTransition`. Ошибка — `409 TRANSITION` с кодом из ядра.
- Событие пишется в журнал и в исходящую очередь (R01) в той же операции.
- **Позиции на проверку.** При отправке заявки (`request.submitted`) сервер вызывает `decideVerification` для каждой позиции. Аргументы — снимок настроек заявки (`freezeSettingsForRequest`) и `ClientContext`: число прошлых заявок организации. Отобранные → `queued`, остальные → `auto_ok` / `auto_warn`.
- **Ответ проектировщика.** Проектировщик ответил в теме заявки в `waiting_designer` → сервер сам переводит `→ accepted` (`request.resumed`, роль `designer`).
- **Лимиты** — на отправке (`canSubmitRequest` / `canAddPositions` по снимку настроек). Отказ проектировщику — текст причины из ядра.

### Готово, когда
- [ ] На внешнем порту `/api/staff/*` — `404`; без ключа на внутреннем — `401`.
- [ ] Весь путь: отправка → отбор позиций → `accept` → `take` → `decide` (все три вида) → `publish` проходит в проверке.
- [ ] Неразрешённый переход — `409` с кодом ядра, данные не изменились.
- [ ] `representative` не может `decide`; `engineer` не может `assign` и `PUT settings`.
- [ ] Изменение настроек не меняет политику уже отправленной заявки.
- [ ] Ответ проектировщика в `waiting_designer` сам возвращает заявку в `accepted`.

### Как проверить
`npm test` в `apps/lkout`: новый `server/staff.test.ts` поднимает сервер с
двумя портами.

### Вопрос
Пусто.

---

<a id="r06"></a>
## R06. LKIN: посредник к `/api/staff/*` и права заявок

### Что
Программы LKIN «Заявки», «Подбор» и «Настройки → Кабинет проектировщика»
ходят на свой сервер. Сервер LKIN проверяет права сотрудника и вызывает
LKOUT.

### Где
- `apps/lkin/server/routes/portal.ts` — новый маршрут `/api/portal/*`;
- `apps/lkin/server/portalClient.ts`;
- права — там же, где описаны права программ LKIN (найти поиском по существующему праву, например `disk.write`).

### Опирается на
- R01 (`serviceCall`), R05 (маршруты);
- вход и CSRF LKIN — общий слой `/api`.

### Логика
**Права** — из `docs/shared/link-programs.md`, раздел 6:
- `requests.view`, `requests.work`, `requests.coordinate`, `requests.access`, `selection.use`, `designer_portal.settings`;
- завести как права программ;
- должности по умолчанию: «Инженер ОП», «Координатор», «Представитель», плюс «Администратор» — всё.

**Роль для LKOUT** — по правам, старшее побеждает:

| Права | Роль |
|---|---|
| `designer_portal.settings` | `admin` |
| `requests.coordinate` | `coordinator` |
| `requests.work` | `engineer` |
| `requests.access` | `representative` |

**Маршруты** — `/api/portal/<путь>` → `/api/staff/<путь>`:
- тело и запрос передаются как есть;
- `ActorRef` берётся из сессии: `staffId`, ФИО, роль;
- право на каждый путь проверяется до вызова:
  - чтение — `requests.view`;
  - `accept`, `take`, `decide`, `ask`, `publish` — `requests.work`;
  - `assign`, `close` — `requests.coordinate`;
  - `access`, `rep-links` — `requests.access`;
  - `PUT settings` — `designer_portal.settings`.

**Ошибки**
- LKOUT недоступен — `503 PORTAL_OFFLINE` «Кабинет проектировщика недоступен, данные покажутся, когда связь восстановится».
- Ошибки LKOUT передаются как есть.

**Живое обновление.** События из LKOUT (R01, приём в LKIN) раздаются по Socket.IO:
- `portal:changed {requestId?, positionId?, kind}` — всем, у кого есть `requests.view`;
- для назначенного инженера — ещё и уведомление (1.6).

### Готово, когда
- [ ] Сотрудник без `requests.view` получает `403`, а LKOUT не вызывается.
- [ ] `engineer` не может `assign`.
- [ ] Выключенный LKOUT — `503 PORTAL_OFFLINE`, LKIN работает дальше.
- [ ] Событие из LKOUT доходит до открытого окна LKIN по сокету.

### Как проверить
`apps/lkin/scripts/test-portal-proxy.ts`: поддельный LKOUT на `node:http`
в проверке.

### Вопрос
Пусто.

---

<a id="r07"></a>
## R07. Сроки: расчёт, предупреждения, просрочка

### Что
Сервер LKOUT сам следит за сроками заявок, предупреждает координатора и
отмечает просрочку. Срок видят обе стороны: проектировщик — в своём
поясе.

### Где
- `apps/lkout/server/sla/` — `watch.ts`, `calendar.ts`.

### Опирается на
`packages/core/src/sla.ts`: `evaluateSla`, `plannedDeadlines`, `slaBand`,
`toZone`, `WorkCalendar`.

### Логика

**Календарь**
- Из настроек (`PortalSettings`): праздники и перенесённые рабочие дни.
- Если календаря на следующий год нет — 1 декабря событие `sla.calendar_missing` координатору.
- Встроенного календаря в коде нет: его вводит администратор (R12). Импорт — из простого текстового списка дат.

**Наблюдение**
- Раз в минуту для каждой активной заявки — `evaluateSla(истории переходов, снимок настроек, календарь)`.
- Для каждого этапа заявка хранит, какие предупреждения уже были: `warned`, `overdue`.
- Полоса впервые стала `yellow` → `sla.warning` (`veza_only`) координатору и назначенному инженеру.
- Полоса впервые стала `red` → `sla.overdue` (`veza_only`).
- Повторно за этап не шлётся.

**Выдача**
- В ответах очереди и заявки — `sla: { stage, state, deadlineUtc, ratio, band }`.
- Проектировщику:
  - только `deadline` в его поясе (`toZone`, пояс из профиля, по умолчанию `Europe/Moscow`);
  - текст «ответим до …»;
  - на паузе — «срок на паузе: ждём ваш ответ».
- Полоса и доля проектировщику **не** показываются.

### Готово, когда
- [ ] Проверка с подменой часов: заявка на 60 % → нет предупреждения; на 61 % → одно `sla.warning`; на 101 % → одно `sla.overdue`; повторный обход ничего не шлёт.
- [ ] Пауза `waiting_designer` через ночь и выходные не съедает срок.
- [ ] Проектировщик из Новосибирска видит срок в своём поясе.

### Как проверить
`npm test` в `apps/lkout`, новый `server/sla.test.ts` с подставным
временем.

### Вопрос
Пусто.

---

<a id="r08"></a>
## R08. Результат заявки: версии, публикация, приёмка, возврат

### Что
Инженер публикует результат как неизменяемую версию. Проектировщик
принимает его или возвращает с замечаниями. Каждое изменение — новая
версия «Изм. N».

### Где
- `apps/lkout/server/staff/results.ts`;
- правила в `apps/lkout/src/api/local.ts` для действий проектировщика: `approveResult`, `returnResult`;
- имена — в `rpcNames.ts`.

### Опирается на
- `packages/core/src/status/request.ts`, `status/position.ts` (`markStaleIfChanged`);
- `packages/selection` — `resultHash`.

### Новое в ядре
`packages/core/src/results.ts` (+ проверки):

```ts
export interface ResultPosition {
  positionId: string;
  status: 'verified' | 'corrected' | 'rejected' | 'waiting';
  variant?: unknown;
  diff?: { field: string; was: string; now: string }[];
  reason?: string;
  whatToDo?: string;
  hash?: string;
}
export interface ResultVersion {
  n: number;
  requestId: string;
  createdAt: string;
  createdBy: string;
  note?: string;
  positions: ResultPosition[];
}
export function buildVersion(prev: ResultVersion | null, decisions: ResultPosition[], meta): ResultVersion;
export function diffVersions(a: ResultVersion, b: ResultVersion): { positionId: string; change: 'added' | 'changed' | 'removed' }[];
export function canPublish(decisions: ResultPosition[]): { ok: boolean; reason?: string };
```

### Логика

**Публикация**
- Можно, если есть хоть одна позиция с решением. Позиции без решения входят в версию как `waiting`; проектировщик видит их «ждёт ответа».
- Номер версии растёт на 1. Опубликованную версию менять нельзя никогда.
- Заявка `→ published`; событие `request.published` с номером версии.

**Приёмка**
- `approveResult(requestId, n)` — только последняя версия.
- Заявка `→ approved`; в заявке записано, какую версию приняли.
- Если в последней версии есть `waiting`, принять нельзя — «Есть позиции, которые ещё ждут ответа».

**Возврат**
- `returnResult(requestId, n, comments: {positionId?, text}[])`. Нужен хотя бы один комментарий.
- Заявка `→ returned`. Комментарии уходят сообщениями в тему заявки (R17).

**Изменение после результата.** Проектировщик изменил требование позиции, которая есть в опубликованной или принятой версии:
- `markStaleIfChanged` → позиция `stale`;
- событие `requirement.changed` инженеру;
- в заявке пометка «исходные данные изменились после результата».

Новая версия не создаётся сама — её публикует инженер.

**«Изм. N»** — номер последней принятой версии. Он идёт в ХОВС и спецификацию (R21).

### Готово, когда
- [ ] Две публикации — две версии, первая не изменилась (проверка сравнивает JSON).
- [ ] Принять последнюю — `approved`; принять не последнюю — отказ.
- [ ] Версия с `waiting` не принимается.
- [ ] Возврат без комментария — отказ; с комментарием — `returned`, сообщения в теме.
- [ ] Изменение требования после приёмки — позиция `stale`, инженеру событие.

### Как проверить
Проверки `packages/core` на `results.ts`; `npm test` в `apps/lkout`.

### Вопрос
Пусто.
