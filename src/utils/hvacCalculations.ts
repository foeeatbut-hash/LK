import type {
  EquipmentCategory,
  RequestEquipmentItem,
  VezaCatalogUnit,
} from '../types/hvac';

export interface DuctSizingInput {
  airflowM3h: number;
  shape: 'round' | 'rectangular';
  diameterMm?: number;
  widthMm?: number;
  heightMm?: number;
  lengthM: number;
  localResistanceRatio: number; // доля местных сопротивлений от потерь на трение (обычно 0.35–0.65)
}

export interface DuctSizingResult {
  crossSectionM2: number;
  actualVelocityMs: number;
  equivalentDiameterMm: number;
  specificFrictionPaPerM: number;
  estimatedNetworkPressurePa: number;
  velocityVerdict: 'optimal' | 'low' | 'high';
  velocityAdvice: string;
}

export function calculateDuctSizing(input: DuctSizingInput): DuctSizingResult {
  const airflow = Math.max(0, input.airflowM3h);
  const length = Math.max(0, input.lengthM);
  const localRatio = Math.max(0, input.localResistanceRatio);

  let crossSectionM2 = 0.01;
  let equivalentDiameterMm = 100;

  if (input.shape === 'round') {
    const dMm = Math.max(100, input.diameterMm ?? 315);
    const dM = dMm / 1000;
    crossSectionM2 = (Math.PI * dM * dM) / 4;
    equivalentDiameterMm = dMm;
  } else {
    const aMm = Math.max(100, input.widthMm ?? 500);
    const bMm = Math.max(100, input.heightMm ?? 300);
    crossSectionM2 = (aMm / 1000) * (bMm / 1000);
    equivalentDiameterMm = Math.round((2 * aMm * bMm) / (aMm + bMm));
  }

  const actualVelocityMs =
    crossSectionM2 > 0 ? airflow / (3600 * crossSectionM2) : 0;

  // Упрощённая инженерная оценка удельных потерь на трение для оцинкованной стали (λ ≈ 0.02, ρ = 1.2 кг/м³)
  const dEqM = Math.max(0.05, equivalentDiameterMm / 1000);
  const lambda = 0.02;
  const rho = 1.2;
  const dynamicPressurePa = (rho * actualVelocityMs * actualVelocityMs) / 2;
  const specificFrictionPaPerM = (lambda / dEqM) * dynamicPressurePa;
  const frictionTotalPa = specificFrictionPaPerM * length;
  const estimatedNetworkPressurePa = Math.round(
    frictionTotalPa * (1 + localRatio),
  );

  let velocityVerdict: DuctSizingResult['velocityVerdict'] = 'optimal';
  let velocityAdvice = 'Оптимальная скорость для магистральных воздуховодов (3–7 м/с).';

  if (actualVelocityMs > 8) {
    velocityVerdict = 'high';
    velocityAdvice = 'Повышенный аэродинамический шум и потери напора. Рекомендуется увеличить сечение.';
  } else if (actualVelocityMs < 2.2) {
    velocityVerdict = 'low';
    velocityAdvice = 'Заниженная скорость — сечение можно уменьшить для экономии металлоёмкости.';
  }

  return {
    crossSectionM2: Number(crossSectionM2.toFixed(4)),
    actualVelocityMs: Number(actualVelocityMs.toFixed(2)),
    equivalentDiameterMm: Math.round(equivalentDiameterMm),
    specificFrictionPaPerM: Number(specificFrictionPaPerM.toFixed(2)),
    estimatedNetworkPressurePa,
    velocityVerdict,
    velocityAdvice,
  };
}

export interface AirHeaterInput {
  airflowM3h: number;
  outdoorTempC: number;
  supplyTempC: number;
  waterSupplyC: number;
  waterReturnC: number;
}

export interface AirHeaterResult {
  deltaTempC: number;
  massFlowKgPerS: number;
  thermalPowerKw: number;
  waterFlowM3h: number;
}

export function calculateAirHeater(input: AirHeaterInput): AirHeaterResult {
  const airflow = Math.max(0, input.airflowM3h);
  const deltaTempC = Math.max(0, input.supplyTempC - input.outdoorTempC);
  // Плотность воздуха при средней температуре, упрощённо 1.2 кг/м³, c_p = 1.005 кДж/(кг·К)
  // Q = 0.335 * L * Δt / 1000 (кВт)
  const massFlowKgPerS = (airflow * 1.2) / 3600;
  const thermalPowerKw = (0.335 * airflow * deltaTempC) / 1000;
  const waterDelta = Math.max(5, input.waterSupplyC - input.waterReturnC);
  // G_w (м³/ч) = Q * 0.86 / Δt_water
  const waterFlowM3h = (thermalPowerKw * 0.86) / waterDelta;

  return {
    deltaTempC: Number(deltaTempC.toFixed(1)),
    massFlowKgPerS: Number(massFlowKgPerS.toFixed(2)),
    thermalPowerKw: Number(thermalPowerKw.toFixed(2)),
    waterFlowM3h: Number(waterFlowM3h.toFixed(3)),
  };
}

export interface RoomAirExchangeInput {
  areaM2: number;
  heightM: number;
  achRate: number; // кратность 1/ч
  peopleCount: number;
  normPerPersonM3h: number; // обычно 60 м³/ч на чел.
}

export interface RoomAirExchangeResult {
  volumeM3: number;
  byAchM3h: number;
  byPeopleM3h: number;
  recommendedAirflowM3h: number;
  governingFactor: 'ach' | 'people';
}

export function calculateRoomAirExchange(
  input: RoomAirExchangeInput,
): RoomAirExchangeResult {
  const volumeM3 = Math.max(0, input.areaM2) * Math.max(0, input.heightM);
  const byAchM3h = Math.round(volumeM3 * Math.max(0, input.achRate));
  const byPeopleM3h = Math.round(
    Math.max(0, input.peopleCount) * Math.max(0, input.normPerPersonM3h),
  );
  const governingFactor = byPeopleM3h > byAchM3h ? 'people' : 'ach';
  const recommendedAirflowM3h = Math.max(byAchM3h, byPeopleM3h);

  return {
    volumeM3: Number(volumeM3.toFixed(1)),
    byAchM3h,
    byPeopleM3h,
    recommendedAirflowM3h,
    governingFactor,
  };
}

export interface VezaSelectionQuery {
  category: EquipmentCategory | 'all';
  airflowM3h?: number;
  pressurePa?: number;
  executionFilter?: string;
}

export interface VezaSelectionMatch {
  unit: VezaCatalogUnit;
  isPartialQuery: boolean;
  loadPercent: number | null;
  pressureNote: string;
  fitQuality: 'exact' | 'preliminary' | 'margin';
}

export function selectVezaUnits(
  catalog: VezaCatalogUnit[],
  query: VezaSelectionQuery,
): VezaSelectionMatch[] {
  const hasAirflow =
    typeof query.airflowM3h === 'number' && query.airflowM3h > 0;
  const hasPressure =
    typeof query.pressurePa === 'number' && query.pressurePa > 0;

  return catalog
    .filter((unit) => {
      if (query.category !== 'all' && unit.category !== query.category) {
        return false;
      }
      if (
        query.executionFilter &&
        query.executionFilter !== 'Все' &&
        !unit.executionOptions.some((opt) =>
          opt.toLowerCase().includes(query.executionFilter!.toLowerCase()),
        )
      ) {
        return false;
      }
      if (hasAirflow) {
        // Допускаем подбор в диапазоне [min * 0.85, max * 1.05]
        const L = query.airflowM3h!;
        if (L < unit.minAirflowM3h * 0.8 || L > unit.maxAirflowM3h * 1.05) {
          return false;
        }
      }
      if (hasPressure) {
        const P = query.pressurePa!;
        if (P < unit.minPressurePa * 0.7 || P > unit.maxPressurePa * 1.05) {
          return false;
        }
      }
      return true;
    })
    .map((unit) => {
      const loadPercent = hasAirflow
        ? Math.min(
            100,
            Math.max(
              15,
              Math.round((query.airflowM3h! / unit.maxAirflowM3h) * 100),
            ),
          )
        : null;

      const isPartialQuery = hasAirflow && !hasPressure;
      let pressureNote = `Рабочий диапазон: ${unit.minPressurePa}–${unit.maxPressurePa} Па`;
      let fitQuality: VezaSelectionMatch['fitQuality'] = 'exact';

      if (isPartialQuery) {
        pressureNote = `Напор не указан — доступный диапазон ${unit.minPressurePa}–${unit.maxPressurePa} Па`;
        fitQuality = 'preliminary';
      } else if (
        hasPressure &&
        query.pressurePa! > unit.maxPressurePa * 0.92
      ) {
        pressureNote = `Близко к границе напора (макс. ${unit.maxPressurePa} Па)`;
        fitQuality = 'margin';
      } else if (hasPressure) {
        pressureNote = `Точка ${query.pressurePa} Па в оптимальной зоне КПД (${unit.minPressurePa}–${unit.maxPressurePa} Па)`;
      }

      return {
        unit,
        isPartialQuery,
        loadPercent,
        pressureNote,
        fitQuality,
      };
    })
    .sort((a, b) => {
      if (a.loadPercent !== null && b.loadPercent !== null) {
        // Предпочитаем загрузку типоразмера в районе 65–85%
        const distA = Math.abs(a.loadPercent - 75);
        const distB = Math.abs(b.loadPercent - 75);
        return distA - distB;
      }
      return a.unit.minAirflowM3h - b.unit.minAirflowM3h;
    });
}

export interface ItemMissingReport {
  filledCount: number;
  totalCount: number;
  missingLabels: string[];
  hasMinimumAirflow: boolean;
  isCompleteForExact: boolean;
}

export function evaluateItemCompleteness(
  item: RequestEquipmentItem,
): ItemMissingReport {
  const missingLabels: string[] = [];
  const needsThermal = item.category === 'ahu' || item.category === 'heater';
  const totalCount = needsThermal ? 6 : 4;
  let filledCount = 0;

  if (item.systemTag.trim().length > 0) {
    filledCount += 1;
  } else {
    missingLabels.push('Обозначение системы');
  }

  const hasMinimumAirflow =
    typeof item.airflowM3h === 'number' && item.airflowM3h > 0;
  if (hasMinimumAirflow) {
    filledCount += 1;
  } else {
    missingLabels.push('Расход воздуха L');
  }

  if (typeof item.pressurePa === 'number' && item.pressurePa > 0) {
    filledCount += 1;
  } else {
    missingLabels.push('Напор ΔP');
  }

  if (item.execution && item.execution !== 'Уточняется') {
    filledCount += 1;
  } else {
    missingLabels.push('Исполнение');
  }

  if (needsThermal) {
    if (typeof item.winterTempC === 'number' && typeof item.supplyTempC === 'number') {
      filledCount += 1;
    } else {
      missingLabels.push('Температуры t° нар/прит');
    }
    if (item.heaterType && item.heaterType !== 'Уточняется') {
      filledCount += 1;
    } else {
      missingLabels.push('Тип нагревателя');
    }
  }

  const isCompleteForExact = missingLabels.length === 0;

  return {
    filledCount,
    totalCount,
    missingLabels,
    hasMinimumAirflow,
    isCompleteForExact,
  };
}

export interface RequestCompletenessSummary {
  percent: number;
  filledFields: number;
  totalFields: number;
  missingSummary: string[];
  canSaveDraft: boolean;
  canSubmitPreliminary: boolean;
  canSubmitExact: boolean;
  hasMissingPressure: boolean;
}

export function evaluateRequestCompleteness(
  title: string,
  items: RequestEquipmentItem[],
): RequestCompletenessSummary {
  if (items.length === 0) {
    return {
      percent: 0,
      filledFields: 0,
      totalFields: 0,
      missingSummary: ['Добавьте минимум одну позицию оборудования'],
      canSaveDraft: false,
      canSubmitPreliminary: false,
      canSubmitExact: false,
      hasMissingPressure: false,
    };
  }

  let filledFields = 0;
  let totalFields = 0;
  const missingSet = new Set<string>();
  let allHaveAirflow = true;
  let allComplete = true;
  let hasMissingPressure = false;

  for (const item of items) {
    const rep = evaluateItemCompleteness(item);
    filledFields += rep.filledCount;
    totalFields += rep.totalCount;
    if (!rep.hasMinimumAirflow) {
      allHaveAirflow = false;
    }
    if (!rep.isCompleteForExact) {
      allComplete = false;
    }
    if (!(typeof item.pressurePa === 'number' && item.pressurePa > 0)) {
      hasMissingPressure = true;
    }
    for (const lbl of rep.missingLabels) {
      missingSet.add(lbl);
    }
  }

  const percent =
    totalFields > 0 ? Math.round((filledFields / totalFields) * 100) : 0;
  const hasTitle = title.trim().length >= 3;

  return {
    percent,
    filledFields,
    totalFields,
    missingSummary: Array.from(missingSet),
    canSaveDraft: hasTitle && items.length > 0,
    canSubmitPreliminary: hasTitle && items.length > 0 && allHaveAirflow,
    canSubmitExact: hasTitle && items.length > 0 && allComplete,
    hasMissingPressure,
  };
}

export function formatCategoryLabel(category: EquipmentCategory): string {
  switch (category) {
    case 'ahu':
      return 'Приточно-вытяжная установка (ВЕРОСА)';
    case 'fan':
      return 'Вентилятор (ВРАН / ВРАВ / КРОС)';
    case 'valve':
      return 'Клапан (КПУ / КПД)';
    case 'heater':
      return 'Воздухонагреватель / Завеса';
  }
}

export function formatCategoryShort(category: EquipmentCategory): string {
  switch (category) {
    case 'ahu':
      return 'ЦК ВЕРОСА';
    case 'fan':
      return 'Вентилятор';
    case 'valve':
      return 'Клапан';
    case 'heater':
      return 'Отопление';
  }
}
