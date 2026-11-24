export type AppView = 'portal' | 'account';

export type WorkspaceSection =
  | 'calculations'
  | 'selection'
  | 'requests'
  | 'projects'
  | 'communication';

export type LayoutVariant = 'split' | 'focus-drawer' | 'single';

export type SplitRatio = '50-50' | '60-40' | '40-60';

export type EquipmentCategory = 'ahu' | 'fan' | 'valve' | 'heater';

export type RequestStatus =
  | 'draft'
  | 'preliminary'
  | 'exact_review'
  | 'proposal_ready';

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
}

export interface SelectionRequest {
  id: string;
  code: string; // e.g., ЗВ-2026-0418
  title: string;
  projectId: string;
  status: RequestStatus;
  allowPartialData: boolean;
  updatedAt: string;
  createdAt: string;
  engineerNote: string;
  vezaEngineerComment?: string;
  items: RequestEquipmentItem[];
}

export interface SavedCalculation {
  id: string;
  title: string;
  kind: 'duct' | 'heater' | 'room';
  projectId: string;
  createdAt: string;
  airflowM3h: number;
  estimatedPressurePa?: number;
  thermalPowerKw?: number;
  summary: string;
  details: Record<string, string>;
}

export interface HvacProject {
  id: string;
  name: string;
  city: string;
  stage: 'Стадия П' | 'Стадия РД' | 'Тендер' | 'Реконструкция';
  winterDesignTempC: number;
  deadline: string;
  curatorName: string;
  systemsSummary: string[];
  description: string;
}

export interface ChatAttachment {
  type: 'request' | 'calculation';
  refId: string;
  label: string;
  meta: string;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'veza';
  authorName: string;
  timestamp: string;
  text: string;
  attachment?: ChatAttachment;
}

export interface ChatThread {
  id: string;
  projectId: string;
  requestId?: string;
  subject: string;
  vezaSpecialist: string;
  vezaRole: string;
  vezaPhoneExt: string;
  unreadCount: number;
  updatedAt: string;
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
