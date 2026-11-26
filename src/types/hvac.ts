export * from './domain';

export type AppView = 'portal' | 'auth' | 'account';

export type WorkspaceSection =
  | 'summary'
  | 'projects'
  | 'project_settings'
  | 'calculations'
  | 'selection'
  | 'equipment'
  | 'requests'
  | 'communication'
  | 'profile'
  | 'invites';

export type BuildingType =
  | 'Общественное / офисы'
  | 'Жилое'
  | 'Производственное / склад'
  | 'Медицинское'
  | 'Образование / спорт';

export type LayoutVariant = 'split' | 'focus-drawer' | 'single';

export type SplitRatio = '50-50' | '60-40' | '40-60';

export type EquipmentCategory = 'ahu' | 'fan' | 'valve' | 'heater';

export type RequestStatus =
  | 'draft'
  | 'preliminary'
  | 'exact_review'
  | 'proposal_ready';

export type RequestFieldState =
  | 'specified'
  | 'estimated'
  | 'engineer'
  | 'later'
  | 'not_needed';

export type RequestCompletenessLevel = 'preliminary' | 'final' | 'kp';

export interface RequestRevisionSnapshot {
  revision: number;
  savedAt: string; // ISO 8601
  savedBy: string;
  summary: string;
  changes: string[];
}

export type ExecutionType =
  | 'Общепромышленное'
  | 'Уличное (У1)'
  | 'Дымоудаление (ДУ)'
  | 'Взрывозащищённое (В)'
  | 'Медицинское (гигиеническое)'
  | 'Уточняется';

export type HeaterType =
  | 'Водяной'
  | 'Электрический'
  | 'Без нагрева'
  | 'Уточняется';

export interface RequestEquipmentItem {
  id: string;
  systemTag: string; // e.g., П1, В1, ПД1
  category: EquipmentCategory;
  modelHint?: string; // e.g., ВЕРОСА-300-075
  airflowM3h?: number; // L, м³/ч — sufficient for preliminary draft
  pressurePa?: number; // ΔP, Па — optional in draft / preliminary
  winterTempC?: number; // t_нар, °C
  supplyTempC?: number; // t_прит, °C
  heaterType?: HeaterType;
  recuperation?: boolean;
  execution?: ExecutionType;
  quantity: number;
  notes?: string;
  /** Per-field status for Step 1.8: задано / оценочно / определит инженер / будет позже / не нужно */
  fieldStates?: Partial<
    Record<'airflowM3h' | 'pressurePa' | 'temps' | 'heaterType' | 'execution', RequestFieldState>
  >;
}

export interface SelectionRequest {
  id: string;
  code: string; // e.g., ЗВ-2026-0418
  title: string;
  projectId: string;
  status: RequestStatus;
  completenessLevel?: RequestCompletenessLevel;
  allowPartialData: boolean;
  updatedAt: string; // ISO 8601
  createdAt: string; // ISO 8601
  revision?: number;
  revisions?: RequestRevisionSnapshot[];
  turn?: 'designer' | 'veza' | 'none';
  dueAt?: string; // ISO 8601
  engineerNote: string;
  vezaEngineerComment?: string;
  items: RequestEquipmentItem[];
}

export type CalcModeType = 'quick' | 'project' | 'linked';

export interface CalcRevisionSnapshot {
  revision: number;
  savedAt: string; // ISO 8601
  savedBy: string;
  state: import('./domain').CalcState;
  summary: string;
  airflowM3h: number;
  estimatedPressurePa?: number;
  thermalPowerKw?: number;
  inputs?: import('./domain').CalcField[];
  tableRows?: Record<string, string | number>[];
}

export interface SavedCalculation {
  id: string;
  title: string;
  kind: 'duct' | 'heater' | 'room';
  program?: import('./domain').CalcProgram;
  projectId: string;
  systemTag?: string;
  createdAt: string; // ISO 8601
  updatedAt?: string; // ISO 8601
  createdBy?: string;
  revision?: number;
  state?: import('./domain').CalcState;
  mode?: CalcModeType;
  preliminary?: boolean;
  airflowM3h: number;
  estimatedPressurePa?: number;
  thermalPowerKw?: number;
  summary: string;
  details: Record<string, string>;
  inputs?: import('./domain').CalcField[];
  tableRows?: Record<string, string | number>[];
  feeds?: {
    kind: 'system' | 'room' | 'calc' | 'requirement' | 'request' | 'document';
    refId: string;
    label: string;
    key: string;
    revision: number;
  }[];
  revisions?: CalcRevisionSnapshot[];
  /** Set when linked project parameters (climate, rooms, systems, rules) changed. */
  stale?: boolean;
  staleReason?: string;
  staleReasons?: {
    field: string;
    from: string;
    to: string;
    source: import('./domain').FieldSource;
  }[];
}

export interface HvacProject {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  color?: string;
  orgId?: string;
  ownerUserId?: string;
  invitedUserIds?: string[];
  city: string;
  address?: string;
  buildingType?: BuildingType;
  floors?: number;
  stage: 'Стадия П' | 'Стадия РД' | 'Тендер' | 'Реконструкция';
  customer?: string;
  generalDesigner?: string;
  gip?: string;
  winterDesignTempC: number;
  deadline: string; // ISO date or display date
  curatorName: string;
  systemsSummary: string[];
  description: string;
  archived?: boolean;
  settings?: import('./domain').ProjectSettings;
}

export interface ChatAttachment {
  type: 'request' | 'calculation' | 'file';
  refId: string;
  label: string;
  meta: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'veza';
  authorId?: string;
  authorName: string;
  authorInitials?: string;
  authorRole?: string;
  timestamp: string; // ISO 8601
  text: string;
  attachment?: ChatAttachment;
  internal?: boolean;
}

export interface ChatThread {
  id: string;
  projectId: string;
  requestId?: string;
  section?: 'ОВиК' | 'КИПиА' | 'Холод' | 'ДУ' | 'Менеджер' | 'КП';
  subject: string;
  vezaSpecialist: string;
  vezaRole: string;
  vezaPhoneExt: string;
  unreadCount: number;
  updatedAt: string; // ISO 8601
  turn?: 'designer' | 'veza' | 'none';
  messages: ChatMessage[];
}

export interface VezaCatalogUnit {
  id: string;
  series: string;
  model: string;
  category: EquipmentCategory;
  minAirflowM3h: number;
  maxAirflowM3h: number;
  minPressurePa: number;
  maxPressurePa: number;
  powerKw: string;
  noiseDb: number;
  dimensionsMm: string;
  executionOptions: string[];
  bimFormats: string[];
  summary: string;
}

export interface CabinetNavigationIntent {
  section?: WorkspaceSection;
  rightSection?: WorkspaceSection;
  split?: boolean;
  projectId?: string;
  requestId?: string;
  threadId?: string;
  preserveIfLoaded?: boolean;
}
