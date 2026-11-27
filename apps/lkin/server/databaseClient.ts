import { dialectOf, type Dialect } from './ddl';
import { validateDatabaseUri } from '../shared/databaseUri';
import { postgresSchemaCoordinator, registerSchemaClient } from './schemaRuntime';

interface ClientDependencies {
  load: (name: string) => any;
  sqliteAdapter: (url: string) => any;
  selectDialect: (dialect: Dialect) => void;
}

/** Ошибка общей БД не должна создавать независимую локальную базу под видом подключения к общей базе. */
export function buildDatabaseClient(mode: string, url: string, deps: ClientDependencies): any {
  if (mode !== 'LOCAL' && mode !== 'REMOTE') throw new Error('Неизвестный режим базы данных.');
  if (mode === 'REMOTE' && !validateDatabaseUri(url))
    throw new Error('Проверьте строку подключения к PostgreSQL: postgresql://ПОЛЬЗОВАТЕЛЬ:ПАРОЛЬ@СЕРВЕР:5432/БАЗА');
  const dialect = dialectOf(mode, url);
  deps.selectDialect(dialect);
  if (mode === 'REMOTE') {
    const { PrismaClient } = deps.load('@prisma/client-pg');
    const { PrismaPg } = deps.load('@prisma/adapter-pg');
    const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    registerSchemaClient(client, dialect, postgresSchemaCoordinator(async () => {
      const connection = new (deps.load('pg').Client)({ connectionString: url });
      try { await connection.connect(); return connection; }
      catch (error) { await connection.end(); throw error; }
    }));
    return client;
  }
  const { PrismaClient } = deps.load('@prisma/client-sqlite');
  const client = new PrismaClient({ adapter: deps.sqliteAdapter(url) });
  registerSchemaClient(client, dialect);
  return client;
}
