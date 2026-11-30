import { createHash } from 'node:crypto';
import { Client, Pool, type PoolClient } from 'pg';
import { createEmptyDbState, type MockDbState } from '../../src/api/mockDb';
import type { AuditEvent } from '../../src/types/domain';
import {
  KV_DB_KEYS,
  RECORD_COLLECTIONS,
  type LkoutStorage,
  type PersistedSnapshot,
  type RecordCollection,
  type StoredSession,
} from './types';

// Постоянный ключ advisory lock для схемы lkout: не даёт запустить два
// экземпляра LKOUT на одну базу и перетереть кэш памяти друг друга.
export const LKOUT_ADVISORY_LOCK_KEY = 847291041;
export const LKOUT_SCHEMA_VERSION = '1';

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function recordKey(collection: string, id: string): string {
  return `${collection}\u0000${id}`;
}

export interface PostgresStorageOptions {
  connectionString: string;
  skipAdvisoryLock?: boolean;
}

export async function ensureLkoutSchema(client: Pool | PoolClient | Client): Promise<void> {
  await client.query(`CREATE SCHEMA IF NOT EXISTS lkout`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS lkout.records (
      collection text NOT NULL,
      id text NOT NULL,
      data jsonb NOT NULL,
      updated_at timestamptz NOT NULL,
      PRIMARY KEY (collection, id)
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS lkout.kv (
      key text PRIMARY KEY,
      data jsonb NOT NULL,
      updated_at timestamptz NOT NULL
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS lkout.meta (
      key text PRIMARY KEY,
      value text NOT NULL
    )
  `);
  await client.query(
    `INSERT INTO lkout.meta (key, value) VALUES ('schema_version', $1)
     ON CONFLICT (key) DO NOTHING`,
    [LKOUT_SCHEMA_VERSION],
  );
}

export function createPostgresStorage(options: PostgresStorageOptions): LkoutStorage & {
  getPool(): Pool;
} {
  const pool = new Pool({ connectionString: options.connectionString, connectionTimeoutMillis: 10_000 });
  // Обрыв простаивающего соединения не должен ронять процесс необработанным событием.
  pool.on('error', (err) => {
    console.error('[PostgreSQL] Ошибка соединения из пула:', err.message);
  });
  let lockClient: Client | null = null;
  let lastRecordHashes = new Map<string, string>();
  let lastKvHashes = new Map<string, string>();

  function buildHashes(snapshot: PersistedSnapshot): {
    recordHashes: Map<string, string>;
    recordPayloads: Map<string, { collection: RecordCollection; id: string; json: string }>;
    kvHashes: Map<string, string>;
    kvPayloads: Map<string, string>;
  } {
    const recordHashes = new Map<string, string>();
    const recordPayloads = new Map<string, { collection: RecordCollection; id: string; json: string }>();
    const dbRec = snapshot.db as unknown as Record<string, unknown>;

    for (const collection of RECORD_COLLECTIONS) {
      const arr = Array.isArray(dbRec[collection]) ? (dbRec[collection] as Array<{ id?: string }>) : [];
      for (const item of arr) {
        const id = String(item?.id ?? '');
        if (!id) continue;
        const json = JSON.stringify(item);
        const k = recordKey(collection, id);
        recordHashes.set(k, sha256(json));
        recordPayloads.set(k, { collection, id, json });
      }
    }

    const kvHashes = new Map<string, string>();
    const kvPayloads = new Map<string, string>();
    for (const key of KV_DB_KEYS) {
      const json = JSON.stringify(dbRec[key] ?? null);
      kvHashes.set(key, sha256(json));
      kvPayloads.set(key, json);
    }
    const eventsJson = JSON.stringify(snapshot.events ?? []);
    kvHashes.set('events', sha256(eventsJson));
    kvPayloads.set('events', eventsJson);

    const sessionsJson = JSON.stringify(snapshot.sessions ?? {});
    kvHashes.set('httpSessions', sha256(sessionsJson));
    kvPayloads.set('httpSessions', sessionsJson);

    return { recordHashes, recordPayloads, kvHashes, kvPayloads };
  }

  return {
    kind: 'postgres',
    getPool() {
      return pool;
    },
    async init(): Promise<void> {
      if (!options.skipAdvisoryLock) {
        lockClient = new Client({ connectionString: options.connectionString });
        await lockClient.connect();
        // Обработчик ошибок нужен, чтобы обрыв связи на lockClient не уронил процесс необработанным событием.
        lockClient.on('error', (err) => {
          console.error('[PostgreSQL] Ошибка соединения блокировки:', err.message);
        });
        const lockRes = await lockClient.query<{ locked: boolean }>(
          'SELECT pg_try_advisory_lock($1) AS locked',
          [LKOUT_ADVISORY_LOCK_KEY],
        );
        if (!lockRes.rows[0]?.locked) {
          await lockClient.end().catch(() => {});
          lockClient = null;
          throw new Error('База данных LKOUT уже занята другим экземпляром сервера (advisory lock).');
        }
      }
      await ensureLkoutSchema(pool);
    },

    async load(): Promise<PersistedSnapshot | null> {
      const [recRes, kvRes] = await Promise.all([
        pool.query<{ collection: string; id: string; data: unknown }>(
          'SELECT collection, id, data FROM lkout.records ORDER BY collection, id',
        ),
        pool.query<{ key: string; data: unknown }>('SELECT key, data FROM lkout.kv'),
      ]);

      if (recRes.rows.length === 0 && kvRes.rows.length === 0) {
        lastRecordHashes = new Map();
        lastKvHashes = new Map();
        return null;
      }

      const db = createEmptyDbState();
      const dbRec = db as unknown as Record<string, unknown>;
      const allowedCollections = new Set<string>(RECORD_COLLECTIONS);
      for (const col of RECORD_COLLECTIONS) {
        dbRec[col] = [];
      }
      for (const row of recRes.rows) {
        if (!allowedCollections.has(row.collection)) continue;
        (dbRec[row.collection] as unknown[]).push(row.data);
      }

      let events: AuditEvent[] = [];
      let sessions: Record<string, StoredSession> = {};
      const allowedKv = new Set<string>(KV_DB_KEYS);
      for (const row of kvRes.rows) {
        if (row.key === 'events') {
          events = Array.isArray(row.data) ? (row.data as AuditEvent[]) : [];
        } else if (row.key === 'httpSessions') {
          sessions = (row.data && typeof row.data === 'object' ? row.data : {}) as Record<string, StoredSession>;
        } else if (allowedKv.has(row.key)) {
          dbRec[row.key] = row.data;
        }
      }
      db.currentUserId = null;

      const snapshot: PersistedSnapshot = { db, events, sessions };
      const built = buildHashes(snapshot);
      lastRecordHashes = built.recordHashes;
      lastKvHashes = built.kvHashes;
      return snapshot;
    },

    async save(snapshot: PersistedSnapshot): Promise<void> {
      const { recordHashes, recordPayloads, kvHashes, kvPayloads } = buildHashes(snapshot);

      const upserts: Array<{ collection: string; id: string; json: string }> = [];
      for (const [k, hash] of recordHashes) {
        if (lastRecordHashes.get(k) !== hash) {
          const item = recordPayloads.get(k)!;
          upserts.push(item);
        }
      }
      const deletes: Array<{ collection: string; id: string }> = [];
      for (const k of lastRecordHashes.keys()) {
        if (!recordHashes.has(k)) {
          const sep = k.indexOf('\u0000');
          deletes.push({ collection: k.slice(0, sep), id: k.slice(sep + 1) });
        }
      }
      const kvUpserts: Array<{ key: string; json: string }> = [];
      for (const [k, hash] of kvHashes) {
        if (lastKvHashes.get(k) !== hash) {
          kvUpserts.push({ key: k, json: kvPayloads.get(k)! });
        }
      }

      if (upserts.length === 0 && deletes.length === 0 && kvUpserts.length === 0) {
        return;
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const nowIso = new Date().toISOString();

        for (const item of upserts) {
          await client.query(
            `INSERT INTO lkout.records (collection, id, data, updated_at)
             VALUES ($1, $2, $3::jsonb, $4::timestamptz)
             ON CONFLICT (collection, id) DO UPDATE
             SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
            [item.collection, item.id, item.json, nowIso],
          );
        }

        for (const item of deletes) {
          await client.query(
            `DELETE FROM lkout.records WHERE collection = $1 AND id = $2`,
            [item.collection, item.id],
          );
        }

        for (const item of kvUpserts) {
          await client.query(
            `INSERT INTO lkout.kv (key, data, updated_at)
             VALUES ($1, $2::jsonb, $3::timestamptz)
             ON CONFLICT (key) DO UPDATE
             SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
            [item.key, item.json, nowIso],
          );
        }

        await client.query('COMMIT');
        lastRecordHashes = recordHashes;
        lastKvHashes = kvHashes;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },

    async close(): Promise<void> {
      if (lockClient) {
        await lockClient.query('SELECT pg_advisory_unlock($1)', [LKOUT_ADVISORY_LOCK_KEY]).catch(() => {});
        await lockClient.end().catch(() => {});
        lockClient = null;
      }
      await pool.end().catch(() => {});
    },
  };
}
