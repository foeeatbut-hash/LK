import {
  DEMO_USERS,
  INITIAL_CALCULATIONS,
  INITIAL_EVENTS,
  INITIAL_PROJECTS,
  INITIAL_REQUESTS,
  INITIAL_ROOMS,
  INITIAL_SYSTEMS,
  INITIAL_THREADS,
  ORGANIZATIONS,
  VEZA_CATALOG,
} from '../data/seedData';
import type {
  ChatThread,
  HvacProject,
  HvacSystem,
  Organization,
  Room,
  SavedCalculation,
  SelectionRequest,
  UserProfile,
  VezaCatalogUnit,
} from '../types/hvac';
import { eventLog } from './events';

export interface MockDbState {
  organizations: Organization[];
  users: UserProfile[];
  currentUserId: string;
  projects: HvacProject[];
  rooms: Room[];
  systems: HvacSystem[];
  catalog: VezaCatalogUnit[];
  calculations: SavedCalculation[];
  requests: SelectionRequest[];
  threads: ChatThread[];
  /** Per-user server-side read revisions for notifications: userId -> (baseKey -> revisionKey) */
  notificationReadByUser: Record<string, Record<string, string>>;
  /** Per-user server-side dismissed revisions for notifications: userId -> (baseKey -> revisionKey) */
  notificationDismissedByUser: Record<string, Record<string, string>>;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createInitialState(): MockDbState {
  eventLog.seed(INITIAL_EVENTS);
  return {
    organizations: clone(ORGANIZATIONS),
    users: clone(DEMO_USERS),
    currentUserId: DEMO_USERS[0].id,
    projects: clone(INITIAL_PROJECTS),
    rooms: clone(INITIAL_ROOMS),
    systems: clone(INITIAL_SYSTEMS),
    catalog: clone(VEZA_CATALOG),
    calculations: clone(INITIAL_CALCULATIONS),
    requests: clone(INITIAL_REQUESTS),
    threads: clone(INITIAL_THREADS),
    notificationReadByUser: {},
    notificationDismissedByUser: {},
  };
}

let db: MockDbState = createInitialState();

export function getDb(): MockDbState {
  return db;
}

export function resetMockDb(): void {
  db = createInitialState();
}
