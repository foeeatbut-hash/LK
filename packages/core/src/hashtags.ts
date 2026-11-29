// Хэштеги в сообщениях: связь текста с темой, заявкой и позицией (R16).
// Чистый разбор строки: ни DOM, ни сети. Ссылки и адреса с `#` не трогаем.

export type HashtagRef =
  | { kind: 'department'; code: string } // #ОВиК
  | { kind: 'request'; number: number } // #З-12
  | { kind: 'position'; number: number } // #поз-3
  | { kind: 'free'; tag: string }; // #срочно

export interface HashtagMatch {
  ref: HashtagRef;
  start: number;
  end: number;
}

/** Отделы и разделы, на которые указывает хэштег. Ключ — нижний регистр. */
export const DEPARTMENT_HASHTAGS: Readonly<Record<string, string>> = {
  'овик': 'ОВиК',
  'асутп': 'АСУТП',
  'кипиа': 'КИПиА',
  'менеджмент': 'Менеджмент',
  'снабжение': 'Снабжение',
  'конструкторский': 'Конструкторский',
  'холод': 'Холод',
  'ду': 'ДУ',
  'кп': 'КП',
};

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"«»]+/giu;
// Тег: буквы, цифры, `_` и `-`.
const TAG_RE = /#([\p{L}\p{N}_-]+)/gu;
// Перед `#` — начало строки, пробел или открывающий знак. Так `a#b` и `/#/x` не ловим.
const BEFORE_OK = /[\s([{«"'>—–-]/u;

const REQUEST_RE = /^[зz]-?(\d{1,9})$/iu;
const POSITION_RE = /^поз-?(\d{1,9})$/iu;

function urlRanges(text: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const m of text.matchAll(URL_RE)) {
    out.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  return out;
}

/** Ссылка на тег по его тексту без `#`. null — не хэштег. */
export function classifyHashtag(raw: string): HashtagRef | null {
  const tag = raw.replace(/-+$/u, '');
  if (!tag || /^\d+$/u.test(tag)) return null;
  const lower = tag.toLowerCase();
  const req = REQUEST_RE.exec(lower);
  if (req) return { kind: 'request', number: Number(req[1]) };
  const pos = POSITION_RE.exec(lower);
  if (pos) return { kind: 'position', number: Number(pos[1]) };
  const dep = DEPARTMENT_HASHTAGS[lower];
  if (dep) return { kind: 'department', code: dep };
  return { kind: 'free', tag: lower };
}

export function parseHashtags(text: string): HashtagMatch[] {
  if (!text || !text.includes('#')) return [];
  const urls = urlRanges(text);
  const out: HashtagMatch[] = [];
  for (const m of text.matchAll(TAG_RE)) {
    const start = m.index ?? 0;
    if (start > 0 && !BEFORE_OK.test(text[start - 1] ?? '')) continue;
    if (urls.some(([a, b]) => start >= a && start < b)) continue;
    const ref = classifyHashtag(m[1]);
    if (!ref) continue;
    const trimmed = m[1].replace(/-+$/u, '');
    out.push({ ref, start, end: start + 1 + trimmed.length });
  }
  return out;
}

/** Ключ темы: два написания одного хэштега дают один ключ. */
export function hashtagKey(ref: HashtagRef): string {
  switch (ref.kind) {
    case 'department':
      return `dep:${ref.code.toLowerCase()}`;
    case 'request':
      return `req:${ref.number}`;
    case 'position':
      return `pos:${ref.number}`;
    default:
      return `free:${ref.tag}`;
  }
}
