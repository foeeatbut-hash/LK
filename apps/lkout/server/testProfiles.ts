// Встроенные тестовые профили: готовые учётные записи для проверки программы.
// Включены, пока не задан NODE_ENV=production; на боевом сервере — только явным
// LKOUT_TEST_PROFILES=1. Пароль проверяется тем же путём, что у обычных учётных записей
// (scrypt, ограничитель попыток); кода из почты не требуется.
import type { MockDbState } from '../src/api/mockDb';
import type { UserProfile, UserRole } from '../src/types/domain';

export const TEST_ORG = { id: 'org-test', name: 'Тестовая проектная организация', city: 'Москва' } as const;
export const TEST_PASSWORD = 'test1234';

export interface TestProfile {
  role: UserRole;
  title: string;
  name: string;
  email: string;
  password: string;
}

export const TEST_PROFILES: readonly TestProfile[] = [
  { role: 'designer_owner', title: 'Владелец проекта', name: 'Тест Владелец', email: 'owner@test.lkout.local', password: TEST_PASSWORD },
  { role: 'designer_member', title: 'Участник', name: 'Тест Участник', email: 'member@test.lkout.local', password: TEST_PASSWORD },
  { role: 'designer_viewer', title: 'Наблюдатель', name: 'Тест Наблюдатель', email: 'viewer@test.lkout.local', password: TEST_PASSWORD },
];

/** Включены ли тестовые профили: явное значение главнее; без него — выключены только на боевом сервере. */
export function testProfilesEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.LKOUT_TEST_PROFILES?.trim().toLowerCase();
  if (raw !== undefined && raw !== '') return ['1', 'true', 'on', 'yes'].includes(raw);
  return env.NODE_ENV?.trim().toLowerCase() !== 'production';
}

/** Вид для окна входа (пароль в тестовом режиме показывается намеренно). */
export function publicTestProfiles(): { role: UserRole; title: string; email: string; password: string; orgName: string }[] {
  return TEST_PROFILES.map((p) => ({ role: p.role, title: p.title, email: p.email, password: p.password, orgName: TEST_ORG.name }));
}

/** Создаёт недостающие записи; существующим возвращает известный пароль. Повторный вызов безопасен. */
export function seedTestProfiles(
  db: MockDbState,
  hashPassword: (p: string) => string,
  verifyPassword: (stored: string | undefined, p: string) => boolean,
): void {
  const now = new Date().toISOString();
  if (!db.organizations.some((o) => o.id === TEST_ORG.id)) {
    db.organizations.push({ id: TEST_ORG.id, name: TEST_ORG.name, city: TEST_ORG.city, isVeza: false });
  }
  for (const p of TEST_PROFILES) {
    if (!db.users.some((u) => u.email.toLowerCase() === p.email)) {
      const user: UserProfile = {
        id: `u-test-${p.role.replace('designer_', '')}`,
        name: p.name,
        initials: p.name.split(/\s+/).map((w) => w[0]).join('').toUpperCase(),
        email: p.email,
        role: p.role,
        roleLabel: `${p.title} · ${TEST_ORG.name}`,
        orgId: TEST_ORG.id,
        orgName: TEST_ORG.name,
        section: 'ОВиК',
        emailVerified: true,
        consentAcceptedAt: now,
        accessGrantedAt: now,
      };
      db.users.push(user);
    }
    if (!verifyPassword(db.passwordsByEmail[p.email], p.password)) {
      db.passwordsByEmail[p.email] = hashPassword(p.password);
    }
  }
}
