/**
 * Права «Тегирования» по маршрутам записи: таблица для общего слоя
 * (server/permRoutes.ts). Чтение открыто всем, у кого есть доступ к проекту.
 * Тонкие проверки (исключения, применение к настоящим тегам) — в самих маршрутах.
 */
import type { PermRule } from './permRoutes.js';

const P = '^\\/api\\/projects\\/[^/]+\\/tagging';
const re = (tail: string) => new RegExp(`${P}${tail}`);
const WRITE = /^(POST|PUT|PATCH|DELETE)$/;

export const TAGGING_PERM_RULES: PermRule[] = [
  // публикация и архив — отдельное право, правила идут выше общего правила схем
  { method: /^POST$/, path: re('\\/schemes\\/[^/]+\\/versions\\/[^/]+\\/(publish|archive)\\/?$'), perm: 'tagging.publish', title: 'Публикация схем' },
  { method: /^POST$/, path: re('\\/migrations\\/[^/]+\\/(apply|rollback|apply-registry)\\/?$'), perm: 'tagging.migrate', title: 'Миграция тегов' },
  { method: /^(POST|DELETE)$/, path: re('\\/items\\/[^/]+\\/override\\/?$'), perm: 'tagging.override', title: 'Исключения из правил' },
  { method: WRITE, path: re('\\/(schemes|dictionaries|bindings|packages|transfer)(\\/|$)'), perm: 'tagging.scheme', title: 'Схемы и справочники' },
  // стенд: позиции, ввоз, пробные миграции; расчёт и проверка ничего не пишут, но идут POST-ом
  { method: WRITE, path: re('\\/(items|import|migrations|counters|generate|seed-demo)(\\/|$)'), perm: 'tagging.edit', title: 'Стенд проверки' },
];
