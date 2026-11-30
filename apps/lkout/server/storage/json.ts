import fs from 'node:fs';
import path from 'node:path';
import type { LkoutStorage, PersistedSnapshot, StoredSession } from './types';
import type { MockDbState } from '../../src/api/mockDb';
import type { AuditEvent } from '../../src/types/domain';

interface StoredStateFile {
  version: 1;
  db: MockDbState;
  events: AuditEvent[];
  sessions: Record<string, StoredSession>;
}

export function createJsonStorage(dataDir: string): LkoutStorage {
  const stateFile = path.join(dataDir, 'state.json');

  return {
    kind: 'json',
    async init() {
      fs.mkdirSync(dataDir, { recursive: true });
    },
    async load(): Promise<PersistedSnapshot | null> {
      if (!fs.existsSync(stateFile)) return null;
      const stored = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as StoredStateFile;
      return {
        db: { ...stored.db, currentUserId: null },
        events: stored.events ?? [],
        sessions: stored.sessions ?? {},
      };
    },
    async save(snapshot: PersistedSnapshot): Promise<void> {
      const payload: StoredStateFile = {
        version: 1,
        db: { ...snapshot.db, currentUserId: null },
        events: snapshot.events,
        sessions: snapshot.sessions,
      };
      const tmp = `${stateFile}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmp, stateFile);
    },
    async close() {
      // Файловое хранилище не держит открытых соединений.
    },
  };
}
