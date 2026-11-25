import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Flame,
  Home,
  Lock,
  Wind,
} from 'lucide-react';
import {
  calculateAirHeater,
  calculateDuctSizing,
  calculateRoomAirExchange,
} from '../../utils/hvacCalculations';
import { formatRelativeTimeRu } from '../../utils/timeFormat';
import type {
  EquipmentCategory,
  HvacProject,
  RequestEquipmentItem,
  SavedCalculation,
} from '../../types/hvac';

interface CalculationsSectionProps {
  projects: HvacProject[];
  calculations: SavedCalculation[];
  activeProjectId?: string | null;
  canWrite?: boolean;
  compact?: boolean;
  onSaveCalculation: (calc: Omit<SavedCalculation, 'id' | 'createdAt'>) => void;
  onTransferToDraft: (
    item: Omit<RequestEquipmentItem, 'id'>,
    projectId: string,
    mode: 'without-pressure' | 'with-pressure',
  ) => void;
  onOpenSelectionWithAirflow: (airflowM3h: number, pressurePa?: number) => void;
}

type CalcMode = 'duct' | 'heater' | 'room';

const INPUT_CLASS =
  'w-full h-9 px-3 text-sm bg-[var(--surface)] border border-[var(--line-2)] rounded-lg text-[var(--text)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--accent)] transition-colors';

export const CalculationsSection: React.FC<CalculationsSectionProps> = ({
  projects,
  calculations,
  activeProjectId,
  canWrite = true,
  compact = false,
  onSaveCalculation,
  onTransferToDraft,
  onOpenSelectionWithAirflow,
}) => {
  const [mode, setMode] = useState<CalcMode>('duct');
  const [projectId, setProjectId] = useState<string>(
    activeProjectId || projects[0]?.id || '',
  );
  const [systemTag, setSystemTag] = useState<string>('П1');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (activeProjectId && projects.some((p) => p.id === activeProjectId)) {
      setProjectId(activeProjectId);
    } else if (!projects.some((p) => p.id === projectId) && projects[0]) {
      setProjectId(projects[0].id);
    }
  }, [activeProjectId, projects, projectId]);

  // Duct calculator state
  const [airflowStr, setAirflowStr] = useState<string>('6500');
  const [ductShape, setDuctShape] = useState<'round' | 'rectangular'>('rectangular');
  const [diameterStr, setDiameterStr] = useState<string>('500');
  const [widthStr, setWidthStr] = useState<string>('600');
  const [heightStr, setHeightStr] = useState<string>('400');
  const [lengthStr, setLengthStr] = useState<string>('32');
  const [localRatioStr, setLocalRatioStr] = useState<string>('0.5');

  // Heater calculator state
  const [outdoorTempStr, setOutdoorTempStr] = useState<string>('-26');
  const [supplyTempStr, setSupplyTempStr] = useState<string>('20');
  const [waterSupplyStr, setWaterSupplyStr] = useState<string>('90');
  const [waterReturnStr, setWaterReturnStr] = useState<string>('70');

  // Room exchange calculator state
  const [areaStr, setAreaStr] = useState<string>('280');
  const [roomHeightStr, setRoomHeightStr] = useState<string>('3.4');
  const [achStr, setAchStr] = useState<string>('3.5');
  const [peopleStr, setPeopleStr] = useState<string>('45');

  const airflowVal = Math.max(0, Number(airflowStr) || 0);

  const ductResult = useMemo(
    () =>
      calculateDuctSizing({
        airflowM3h: airflowVal,
        shape: ductShape,
        diameterMm: Number(diameterStr) || 500,
        widthMm: Number(widthStr) || 600,
        heightMm: Number(heightStr) || 400,
        lengthM: Number(lengthStr) || 0,
        localResistanceRatio: Number(localRatioStr) || 0.5,
      }),
    [airflowVal, ductShape, diameterStr, widthStr, heightStr, lengthStr, localRatioStr],
  );

  const heaterResult = useMemo(
    () =>
      calculateAirHeater({
        airflowM3h: airflowVal,
        outdoorTempC: Number(outdoorTempStr) || -26,
        supplyTempC: Number(supplyTempStr) || 20,
        waterSupplyC: Number(waterSupplyStr) || 90,
        waterReturnC: Number(waterReturnStr) || 70,
      }),
    [airflowVal, outdoorTempStr, supplyTempStr, waterSupplyStr, waterReturnStr],
  );

  const roomResult = useMemo(
    () =>
      calculateRoomAirExchange({
        areaM2: Number(areaStr) || 0,
        heightM: Number(roomHeightStr) || 3,
        achRate: Number(achStr) || 2,
        peopleCount: Number(peopleStr) || 0,
        normPerPersonM3h: 60,
      }),
    [areaStr, roomHeightStr, achStr, peopleStr],
  );

  const activeAirflow = mode === 'room' ? roomResult.recommendedAirflowM3h : airflowVal;
  const activePressure = mode === 'duct' ? ductResult.estimatedNetworkPressurePa : undefined;

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const handleSave = () => {
    if (!canWrite || activeAirflow <= 0 || !projectId) return;

    if (mode === 'duct') {
      onSaveCalculation({
        title: `Воздуховод ${systemTag || 'П1'} (${ductShape === 'round' ? `Ø${diameterStr}` : `${widthStr}×${heightStr}`})`,
        kind: 'duct',
        projectId,
        airflowM3h: activeAirflow,
        estimatedPressurePa: ductResult.estimatedNetworkPressurePa,
        summary: `v = ${ductResult.actualVelocityMs} м/с · R = ${ductResult.specificFrictionPaPerM} Па/м · ΔP ≈ ${ductResult.estimatedNetworkPressurePa} Па`,
        details: {
          'Сечение':
            ductShape === 'round'
              ? `Ø${diameterStr} мм`
              : `${widthStr}×${heightStr} мм (dэкв ${ductResult.equivalentDiameterMm} мм)`,
          'Скорость': `${ductResult.actualVelocityMs} м/с`,
          'Ориент. напор': `${ductResult.estimatedNetworkPressurePa} Па`,
        },
      });
    } else if (mode === 'heater') {
      onSaveCalculation({
        title: `Калорифер ${systemTag || 'П1'} (${outdoorTempStr}…+${supplyTempStr} °C)`,
        kind: 'heater',
        projectId,
        airflowM3h: activeAirflow,
        thermalPowerKw: heaterResult.thermalPowerKw,
        summary: `Q = ${heaterResult.thermalPowerKw} кВт · Вода ${waterSupplyStr}/${waterReturnStr} (${heaterResult.waterFlowM3h} м³/ч)`,
        details: {
          'Расход воздуха': `${activeAirflow.toLocaleString('ru-RU')} м³/ч`,
          'Мощность': `${heaterResult.thermalPowerKw} кВт`,
          'Расход воды': `${heaterResult.waterFlowM3h} м³/ч`,
        },
      });
    } else {
      onSaveCalculation({
        title: `Воздухообмен помещения (${areaStr} м²)`,
        kind: 'room',
        projectId,
        airflowM3h: roomResult.recommendedAirflowM3h,
        summary: `V = ${roomResult.volumeM3} м³ · L = ${roomResult.recommendedAirflowM3h.toLocaleString('ru-RU')} м³/ч (${roomResult.governingFactor === 'people' ? 'по людям' : 'по кратности'})`,
        details: {
          'Объём': `${roomResult.volumeM3} м³`,
          'По кратности': `${roomResult.byAchM3h.toLocaleString('ru-RU')} м³/ч`,
          'По людям': `${roomResult.byPeopleM3h.toLocaleString('ru-RU')} м³/ч`,
        },
      });
    }

    showToast('Расчёт сохранён в журнал проекта');
  };

  const handleTransfer = (transferMode: 'without-pressure' | 'with-pressure') => {
    if (!canWrite || activeAirflow <= 0 || !projectId) return;

    const category: EquipmentCategory = 'ahu';
    const item: Omit<RequestEquipmentItem, 'id'> = {
      systemTag: systemTag.trim() || 'П1',
      category,
      airflowM3h: activeAirflow,
      pressurePa:
        transferMode === 'with-pressure' && activePressure ? activePressure : undefined,
      winterTempC: mode === 'heater' ? Number(outdoorTempStr) : undefined,
      supplyTempC: mode === 'heater' ? Number(supplyTempStr) : undefined,
      heaterType: mode === 'heater' ? 'Водяной' : 'Уточняется',
      execution: 'Уточняется',
      quantity: 1,
      notes:
        transferMode === 'without-pressure'
          ? 'Перенесено из расчёта ОВиК только с расходом воздуха — напор ΔP уточняется.'
          : `Перенесено из расчёта ОВиК с расчётным напором ${activePressure ?? '—'} Па.`,
    };

    onTransferToDraft(item, projectId, transferMode);
    showToast(
      transferMode === 'without-pressure'
        ? `Система ${item.systemTag} (L = ${activeAirflow.toLocaleString('ru-RU')} м³/ч, без напора) добавлена в черновик`
        : `Система ${item.systemTag} с напором ${activePressure} Па добавлена в черновик`,
    );
  };

  return (
    <div className="space-y-6">
      {/* Mode selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Тип инженерного расчёта"
          className="flex flex-wrap sm:inline-flex items-center p-1 bg-[var(--side)] border border-[var(--line)] rounded-lg gap-1 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'duct'}
            onClick={() => setMode('duct')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'duct'
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs border border-[var(--line)]'
                : 'text-[var(--text-2)] hover:text-[var(--text)] border border-transparent'
            }`}
          >
            <Wind className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Воздуховод и сеть</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'heater'}
            onClick={() => setMode('heater')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'heater'
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs border border-[var(--line)]'
                : 'text-[var(--text-2)] hover:text-[var(--text)] border border-transparent'
            }`}
          >
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Калорифер</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'room'}
            onClick={() => setMode('room')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'room'
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs border border-[var(--line)]'
                : 'text-[var(--text-2)] hover:text-[var(--text)] border border-transparent'
            }`}
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Воздухообмен</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!canWrite && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-3)]">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              Режим просмотра
            </span>
          )}
          {feedback && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--green-text)]"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              {feedback}
            </span>
          )}
        </div>
      </div>

      {/* Common binding row: Project + System Tag */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-[var(--line)]">
        <div className="sm:col-span-8">
          <label
            htmlFor="calc-project"
            className="block text-xs font-medium text-[var(--text-2)] mb-1"
          >
            Объект / проект
          </label>
          <select
            id="calc-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={INPUT_CLASS}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.stage})
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-4">
          <label
            htmlFor="calc-system-tag"
            className="block text-xs font-medium text-[var(--text-2)] mb-1"
          >
            Марка системы
          </label>
          <input
            id="calc-system-tag"
            type="text"
            value={systemTag}
            onChange={(e) => setSystemTag(e.target.value)}
            placeholder="П1, В2, ПД1"
            className={INPUT_CLASS}
          />
        </div>
      </div>

      {/* Calculator Inputs + Live Results */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'xl:grid-cols-12'} gap-5`}>
        {/* Inputs */}
        <div className={`${compact ? '' : 'xl:col-span-6'} space-y-4`}>
          {mode !== 'room' && (
            <div>
              <label
                htmlFor="calc-airflow"
                className="block text-xs font-medium text-[var(--text-2)] mb-1"
              >
                Расход воздуха L, м³/ч
              </label>
              <input
                id="calc-airflow"
                type="number"
                min={100}
                step={100}
                value={airflowStr}
                onChange={(e) => setAirflowStr(e.target.value)}
                className={`${INPUT_CLASS} h-10 font-mono-tech`}
              />
            </div>
          )}

          {mode === 'duct' && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDuctShape('rectangular')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    ductShape === 'rectangular'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:bg-[var(--hover)]'
                  }`}
                >
                  Прямоугольный A×B
                </button>
                <button
                  type="button"
                  onClick={() => setDuctShape('round')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    ductShape === 'round'
                      ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-[var(--surface)] border-[var(--line)] text-[var(--text-2)] hover:bg-[var(--hover)]'
                  }`}
                >
                  Круглый ØD
                </button>
              </div>

              {ductShape === 'rectangular' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="duct-width"
                      className="block text-xs font-medium text-[var(--text-2)] mb-1"
                    >
                      Ширина A, мм
                    </label>
                    <input
                      id="duct-width"
                      type="number"
                      step={50}
                      value={widthStr}
                      onChange={(e) => setWidthStr(e.target.value)}
                      className={`${INPUT_CLASS} font-mono-tech`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="duct-height"
                      className="block text-xs font-medium text-[var(--text-2)] mb-1"
                    >
                      Высота B, мм
                    </label>
                    <input
                      id="duct-height"
                      type="number"
                      step={50}
                      value={heightStr}
                      onChange={(e) => setHeightStr(e.target.value)}
                      className={`${INPUT_CLASS} font-mono-tech`}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="duct-diameter"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Диаметр ØD, мм
                  </label>
                  <input
                    id="duct-diameter"
                    type="number"
                    step={25}
                    value={diameterStr}
                    onChange={(e) => setDiameterStr(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-tech`}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="duct-length"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Длина трассы, м
                  </label>
                  <input
                    id="duct-length"
                    type="number"
                    min={1}
                    value={lengthStr}
                    onChange={(e) => setLengthStr(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-tech`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="duct-kms"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Доля КМС (0.3–0.8)
                  </label>
                  <input
                    id="duct-kms"
                    type="number"
                    step={0.1}
                    min={0}
                    max={2}
                    value={localRatioStr}
                    onChange={(e) => setLocalRatioStr(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-tech`}
                  />
                </div>
              </div>
            </>
          )}

          {mode === 'heater' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="heater-tout"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  t° наружная, °C
                </label>
                <input
                  id="heater-tout"
                  type="number"
                  value={outdoorTempStr}
                  onChange={(e) => setOutdoorTempStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
              <div>
                <label
                  htmlFor="heater-tsup"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  t° приточная, °C
                </label>
                <input
                  id="heater-tsup"
                  type="number"
                  value={supplyTempStr}
                  onChange={(e) => setSupplyTempStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
              <div>
                <label
                  htmlFor="heater-wsup"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Подача воды, °C
                </label>
                <input
                  id="heater-wsup"
                  type="number"
                  value={waterSupplyStr}
                  onChange={(e) => setWaterSupplyStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
              <div>
                <label
                  htmlFor="heater-wret"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Обратка воды, °C
                </label>
                <input
                  id="heater-wret"
                  type="number"
                  value={waterReturnStr}
                  onChange={(e) => setWaterReturnStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
            </div>
          )}

          {mode === 'room' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="room-area"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Площадь S, м²
                </label>
                <input
                  id="room-area"
                  type="number"
                  value={areaStr}
                  onChange={(e) => setAreaStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
              <div>
                <label
                  htmlFor="room-height"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Высота H, м
                </label>
                <input
                  id="room-height"
                  type="number"
                  step={0.1}
                  value={roomHeightStr}
                  onChange={(e) => setRoomHeightStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
              <div>
                <label
                  htmlFor="room-ach"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Кратность, 1/ч
                </label>
                <input
                  id="room-ach"
                  type="number"
                  step={0.5}
                  value={achStr}
                  onChange={(e) => setAchStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
              <div>
                <label
                  htmlFor="room-people"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Людей (60 м³/ч)
                </label>
                <input
                  id="room-people"
                  type="number"
                  value={peopleStr}
                  onChange={(e) => setPeopleStr(e.target.value)}
                  className={`${INPUT_CLASS} font-mono-tech`}
                />
              </div>
            </div>
          )}
        </div>

        {/* Live Output Panel */}
        <div
          className={`${compact ? '' : 'xl:col-span-6'} bg-[var(--side)] border border-[var(--line)] rounded-xl p-4 flex flex-col justify-between gap-4`}
        >
          {mode === 'duct' && (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-2)]">
                  Результаты аэродинамики
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                    ductResult.velocityVerdict === 'optimal'
                      ? 'text-[var(--green-text)]'
                      : ductResult.velocityVerdict === 'high'
                        ? 'text-[var(--rose-text)]'
                        : 'text-[var(--amber-text)]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      ductResult.velocityVerdict === 'optimal'
                        ? 'bg-[var(--green)]'
                        : ductResult.velocityVerdict === 'high'
                          ? 'bg-[var(--rose)]'
                          : 'bg-[var(--amber)]'
                    }`}
                    aria-hidden="true"
                  />
                  {ductResult.velocityVerdict === 'optimal'
                    ? 'Скорость в норме'
                    : ductResult.velocityVerdict === 'high'
                      ? 'Высокая скорость'
                      : 'Низкая скорость'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <p className="text-xs text-[var(--text-3)]">Скорость воздуха</p>
                  <p className="text-xl font-bold font-mono-tech text-[var(--text)]">
                    {ductResult.actualVelocityMs} м/с
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Ориент. напор сети ΔP</p>
                  <p className="text-xl font-bold font-mono-tech text-[var(--accent)]">
                    {ductResult.estimatedNetworkPressurePa} Па
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Удельные потери R</p>
                  <p className="text-sm font-semibold font-mono-tech text-[var(--text)]">
                    {ductResult.specificFrictionPaPerM} Па/м
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Эквивалентный Ø</p>
                  <p className="text-sm font-semibold font-mono-tech text-[var(--text)]">
                    {ductResult.equivalentDiameterMm} мм ({ductResult.crossSectionM2} м²)
                  </p>
                </div>
              </div>
              <p className="text-xs text-[var(--text-2)] pt-2 border-t border-[var(--line)]">
                {ductResult.velocityAdvice}
              </p>
            </div>
          )}

          {mode === 'heater' && (
            <div className="space-y-3">
              <span className="text-xs font-semibold text-[var(--text-2)]">
                Тепловой расчёт калорифера
              </span>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <p className="text-xs text-[var(--text-3)]">Тепловая мощность Q</p>
                  <p className="text-xl font-bold font-mono-tech text-[var(--accent)]">
                    {heaterResult.thermalPowerKw} кВт
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Расход воды Gw</p>
                  <p className="text-xl font-bold font-mono-tech text-[var(--text)]">
                    {heaterResult.waterFlowM3h} м³/ч
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Перепад Δt воздуха</p>
                  <p className="text-sm font-semibold font-mono-tech text-[var(--text)]">
                    {heaterResult.deltaTempC} °C
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Массовый расход</p>
                  <p className="text-sm font-semibold font-mono-tech text-[var(--text)]">
                    {heaterResult.massFlowKgPerS} кг/с
                  </p>
                </div>
              </div>
            </div>
          )}

          {mode === 'room' && (
            <div className="space-y-3">
              <span className="text-xs font-semibold text-[var(--text-2)]">
                Требуемый воздухообмен
              </span>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <p className="text-xs text-[var(--text-3)]">Расчётный расход L</p>
                  <p className="text-xl font-bold font-mono-tech text-[var(--accent)]">
                    {roomResult.recommendedAirflowM3h.toLocaleString('ru-RU')} м³/ч
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">Объём помещения</p>
                  <p className="text-xl font-bold font-mono-tech text-[var(--text)]">
                    {roomResult.volumeM3} м³
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">По кратности</p>
                  <p className="text-sm font-semibold font-mono-tech text-[var(--text)]">
                    {roomResult.byAchM3h.toLocaleString('ru-RU')} м³/ч
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-3)]">По числу людей</p>
                  <p className="text-sm font-semibold font-mono-tech text-[var(--text)]">
                    {roomResult.byPeopleM3h.toLocaleString('ru-RU')} м³/ч
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Action buttons connecting Calculation -> Draft Request / Selection */}
          <div className="pt-3 border-t border-[var(--line)] flex flex-wrap gap-2">
            {canWrite && (
              <button
                type="button"
                onClick={() => handleTransfer('without-pressure')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>В черновик заявки (без напора)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            {canWrite && mode === 'duct' && (
              <button
                type="button"
                onClick={() => handleTransfer('with-pressure')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--text)] bg-[var(--surface)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>В черновик с ΔP ({ductResult.estimatedNetworkPressurePa} Па)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenSelectionWithAirflow(activeAirflow, undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[var(--accent)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Подобрать в ВЕЗА</span>
            </button>

            {canWrite && (
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Сохранить</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Saved calculations table */}
      <div className="pt-2">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-[var(--text)]">
            Журнал сохранённых расчётов ({calculations.length})
          </h3>
          <span className="text-xs text-[var(--text-3)]">Связаны с проектами и заявками</span>
        </div>

        {calculations.length === 0 ? (
          <div className="p-6 text-center bg-[var(--side)] border border-[var(--line)] rounded-xl text-sm text-[var(--text-2)]">
            Сохранённых расчётов пока нет. Выполните расчёт выше и нажмите «Сохранить».
          </div>
        ) : (
          <div className="border border-[var(--line)] rounded-xl overflow-hidden bg-[var(--surface)]">
            <div className="divide-y divide-[var(--line)]">
              {calculations.map((calc) => {
                const proj = projects.find((p) => p.id === calc.projectId);
                return (
                  <div
                    key={calc.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--hover)] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--text)] truncate">
                          {calc.title}
                        </p>
                        {calc.stale && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--amber-text)]">
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[var(--amber)]"
                              aria-hidden="true"
                            />
                            устарел
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--text-3)] mt-0.5">
                        {proj?.name ?? 'Без проекта'} ·{' '}
                        <span className="font-mono-tech">
                          {formatRelativeTimeRu(calc.createdAt)}
                        </span>
                      </p>
                      <p className="text-xs font-mono-tech text-[var(--text-2)] mt-1">
                        L = {calc.airflowM3h.toLocaleString('ru-RU')} м³/ч · {calc.summary}
                      </p>
                      {calc.stale && calc.staleReason && (
                        <p className="text-[11px] text-[var(--amber-text)] mt-1">
                          Причина: {calc.staleReason}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() =>
                            onTransferToDraft(
                              {
                                systemTag: calc.title.slice(0, 12),
                                category: 'ahu',
                                airflowM3h: calc.airflowM3h,
                                pressurePa: undefined,
                                execution: 'Уточняется',
                                heaterType: 'Уточняется',
                                quantity: 1,
                                notes: `Из журнала расчётов: ${calc.summary}`,
                              },
                              calc.projectId,
                              'without-pressure',
                            )
                          }
                          className="px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                        >
                          В черновик
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSelectionWithAirflow(
                            calc.airflowM3h,
                            calc.estimatedPressurePa,
                          )
                        }
                        className="px-2.5 py-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Подобрать
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
