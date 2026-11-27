/**
 * Открыть ссылку — одним способом на всю программу: новой вкладкой браузера.
 *
 * Своего встроенного браузера в программе нет; страница открывается рядом,
 * а программа остаётся на месте.
 */
export function openLink(url: string): void {
  const target = String(url || '').trim();
  if (!target) return;
  window.open(target, '_blank', 'noopener');
}
