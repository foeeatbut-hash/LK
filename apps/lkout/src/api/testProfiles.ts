// Встроенные тестовые профили: список приходит с сервера, только когда тестовый режим включён.
// В боевом режиме и без сервера (браузерный мок) ответа нет — панель и метка не показываются.
export interface TestProfileInfo {
  role: string;
  title: string;
  email: string;
  password: string;
  orgName: string;
}

let cached: Promise<TestProfileInfo[]> | null = null;

export function loadTestProfiles(): Promise<TestProfileInfo[]> {
  cached ??= (async () => {
    try {
      const res = await fetch('/api/test-profiles', { credentials: 'same-origin' });
      if (!res.ok) return [];
      const body = (await res.json()) as { enabled?: boolean; profiles?: TestProfileInfo[] };
      return body.enabled && Array.isArray(body.profiles) ? body.profiles : [];
    } catch {
      return [];
    }
  })();
  return cached;
}
