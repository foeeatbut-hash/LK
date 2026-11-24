import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  Flame,
  Home,
  Wind,
} from 'lucide-react';
import {
  calculateAirHeater,
  calculateDuctSizing,
  calculateRoomAirExchange,
} from '../../utils/hvacCalculations';
import type {
  EquipmentCategory,
  HvacProject,
  RequestEquipmentItem,
  SavedCalculation,
} from '../../types/hvac';

interface CalculationsSectionProps {
  projects: HvacProject[];
  calculations: SavedCalculation[];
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

export const CalculationsSection: React.FC<CalculationsSectionProps> = ({
  projects,
  calculations,
  compact = false,
  onSaveCalculation,
  onTransferToDraft,
  onOpenSelectionWithAirflow,
}) => {
  const [mode, setMode] = useState<CalcMode>('duct');
  const [projectId, setProjectId] = useState<string>(projects[0]?.id ?? '');
  const [systemTag, setSystemTag] = useState<string>('П1');
  const [feedback, setFeedback] = useState<string | null>(null);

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
    if (activeAirflow <= 0) return;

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
    if (activeAirflow <= 0) return;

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
          className="flex flex-wrap sm:inline-flex items-center p-1 bg-slate-100 rounded-lg gap-1 w-full sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'duct'}
            onClick={() => setMode('duct')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'duct'
                ? 'bg-white text-[#0C2419] shadow-xs'
                : 'text-slate-600 hover:text-[#0C2419]'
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
                ? 'bg-white text-[#0C2419] shadow-xs'
                : 'text-slate-600 hover:text-[#0C2419]'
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
                ? 'bg-white text-[#0C2419] shadow-xs'
                : 'text-slate-600 hover:text-[#0C2419]'
            }`}
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Воздухообмен</span>
          </button>
        </div>

        {feedback && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            {feedback}
          </span>
        )}
      </div>

      {/* Common binding row: Project + System Tag */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-slate-200/80">
        <div className="sm:col-span-8">
          <label
            htmlFor="calc-project"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Объект / проект
          </label>
          <select
            id="calc-project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-[#102119] focus:outline-none focus:border-[#007A3D]"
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
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Марка системы
          </label>
          <input
            id="calc-system-tag"
            type="text"
            value={systemTag}
            onChange={(e) => setSystemTag(e.target.value)}
            placeholder="П1, В2, ПД1"
            className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg text-[#102119] focus:outline-none focus:border-[#007A3D]"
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
                className="block text-xs font-medium text-slate-600 mb-1"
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
                className="w-full h-10 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg text-[#102119] focus:outline-none focus:border-[#007A3D]"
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
                      ? 'bg-[#007A3D]/8 border-[#007A3D] text-[#007A3D]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Прямоугольный A×B
                </button>
                <button
                  type="button"
                  onClick={() => setDuctShape('round')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    ductShape === 'round'
                      ? 'bg-[#007A3D]/8 border-[#007A3D] text-[#007A3D]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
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
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Ширина A, мм
                    </label>
                    <input
                      id="duct-width"
                      type="number"
                      step={50}
                      value={widthStr}
                      onChange={(e) => setWidthStr(e.target.value)}
                      className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="duct-height"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Высота B, мм
                    </label>
                    <input
                      id="duct-height"
                      type="number"
                      step={50}
                      value={heightStr}
                      onChange={(e) => setHeightStr(e.target.value)}
                      className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="duct-diameter"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Диаметр ØD, мм
                  </label>
                  <input
                    id="duct-diameter"
                    type="number"
                    step={25}
                    value={diameterStr}
                    onChange={(e) => setDiameterStr(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="duct-length"
                    className="block text-xs font-medium text-slate-600 mb-1"
                  >
                    Длина трассы, м
                  </label>
                  <input
                    id="duct-length"
                    type="number"
                    min={1}
                    value={lengthStr}
                    onChange={(e) => setLengthStr(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label
                    htmlFor="duct-kms"
                    className="block text-xs font-medium text-slate-600 mb-1"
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
                    className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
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
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  t° наружная, °C
                </label>
                <input
                  id="heater-tout"
                  type="number"
                  value={outdoorTempStr}
                  onChange={(e) => setOutdoorTempStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="heater-tsup"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  t° приточная, °C
                </label>
                <input
                  id="heater-tsup"
                  type="number"
                  value={supplyTempStr}
                  onChange={(e) => setSupplyTempStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="heater-wsup"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Подача воды, °C
                </label>
                <input
                  id="heater-wsup"
                  type="number"
                  value={waterSupplyStr}
                  onChange={(e) => setWaterSupplyStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="heater-wret"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Обратка воды, °C
                </label>
                <input
                  id="heater-wret"
                  type="number"
                  value={waterReturnStr}
                  onChange={(e) => setWaterReturnStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {mode === 'room' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="room-area"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Площадь S, м²
                </label>
                <input
                  id="room-area"
                  type="number"
                  value={areaStr}
                  onChange={(e) => setAreaStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="room-height"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Высота H, м
                </label>
                <input
                  id="room-height"
                  type="number"
                  step={0.1}
                  value={roomHeightStr}
                  onChange={(e) => setRoomHeightStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="room-ach"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Кратность, 1/ч
                </label>
                <input
                  id="room-ach"
                  type="number"
                  step={0.5}
                  value={achStr}
                  onChange={(e) => setAchStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="room-people"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Людей (60 м³/ч)
                </label>
                <input
                  id="room-people"
                  type="number"
                  value={peopleStr}
                  onChange={(e) => setPeopleStr(e.target.value)}
                  className="w-full h-9 px-3 text-sm font-mono-tech bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}
        </div>

        {/* Live Output Panel */}
        <div
          className={`${compact ? '' : 'xl:col-span-6'} bg-[#F7FAF8] border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4`}
        >
          {mode === 'duct' && (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-slate-500">
                  Результаты аэродинамики
                </span>
                <span
                  className={`text-xs font-semibold ${
                    ductResult.velocityVerdict === 'optimal'
                      ? 'text-emerald-700'
                      : ductResult.velocityVerdict === 'high'
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {ductResult.velocityVerdict === 'optimal'
                    ? 'Скорость в норме'
                    : ductResult.velocityVerdict === 'high'
                      ? 'Высокая скорость'
                      : 'Низкая скорость'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <p className="text-xs text-slate-500">Скорость воздуха</p>
                  <p className="text-xl font-bold font-mono-tech text-[#0C2419]">
                    {ductResult.actualVelocityMs} м/с
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Ориент. напор сети ΔP</p>
                  <p className="text-xl font-bold font-mono-tech text-[#007A3D]">
                    {ductResult.estimatedNetworkPressurePa} Па
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Удельные потери R</p>
                  <p className="text-sm font-semibold font-mono-tech text-slate-800">
                    {ductResult.specificFrictionPaPerM} Па/м
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Эквивалентный Ø</p>
                  <p className="text-sm font-semibold font-mono-tech text-slate-800">
                    {ductResult.equivalentDiameterMm} мм ({ductResult.crossSectionM2} м²)
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 pt-2 border-t border-slate-200/80">
                {ductResult.velocityAdvice}
              </p>
            </div>
          )}

          {mode === 'heater' && (
            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-500">
                Тепловой расчёт калорифера
              </span>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <p className="text-xs text-slate-500">Тепловая мощность Q</p>
                  <p className="text-xl font-bold font-mono-tech text-[#007A3D]">
                    {heaterResult.thermalPowerKw} кВт
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Расход воды Gw</p>
                  <p className="text-xl font-bold font-mono-tech text-[#0C2419]">
                    {heaterResult.waterFlowM3h} м³/ч
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Перепад Δt воздуха</p>
                  <p className="text-sm font-semibold font-mono-tech text-slate-800">
                    {heaterResult.deltaTempC} °C
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Массовый расход</p>
                  <p className="text-sm font-semibold font-mono-tech text-slate-800">
                    {heaterResult.massFlowKgPerS} кг/с
                  </p>
                </div>
              </div>
            </div>
          )}

          {mode === 'room' && (
            <div className="space-y-3">
              <span className="text-xs font-semibold text-slate-500">
                Требуемый воздухообмен
              </span>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <p className="text-xs text-slate-500">Расчётный расход L</p>
                  <p className="text-xl font-bold font-mono-tech text-[#007A3D]">
                    {roomResult.recommendedAirflowM3h.toLocaleString('ru-RU')} м³/ч
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Объём помещения</p>
                  <p className="text-xl font-bold font-mono-tech text-[#0C2419]">
                    {roomResult.volumeM3} м³
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">По кратности</p>
                  <p className="text-sm font-semibold font-mono-tech text-slate-800">
                    {roomResult.byAchM3h.toLocaleString('ru-RU')} м³/ч
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">По числу людей</p>
                  <p className="text-sm font-semibold font-mono-tech text-slate-800">
                    {roomResult.byPeopleM3h.toLocaleString('ru-RU')} м³/ч
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Action buttons connecting Calculation -> Draft Request / Selection */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleTransfer('without-pressure')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#007A3D] hover:bg-[#006331] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>В черновик заявки (без напора)</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            {mode === 'duct' && (
              <button
                type="button"
                onClick={() => handleTransfer('with-pressure')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0C2419] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>В черновик с ΔP ({ductResult.estimatedNetworkPressurePa} Па)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenSelectionWithAirflow(activeAirflow, undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#007A3D] bg-[#007A3D]/8 hover:bg-[#007A3D]/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Подобрать в ВЕЗА</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Сохранить</span>
            </button>
          </div>
        </div>
      </div>

      {/* Saved calculations table */}
      <div className="pt-2">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-[#0C2419]">
            Журнал сохранённых расчётов ({calculations.length})
          </h3>
          <span className="text-xs text-slate-500">Связаны с проектами и заявками</span>
        </div>

        {calculations.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-500">
            Сохранённых расчётов пока нет. Выполните расчёт выше и нажмите «Сохранить».
          </div>
        ) : (
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="divide-y divide-slate-200">
              {calculations.map((calc) => {
                const proj = projects.find((p) => p.id === calc.projectId);
                return (
                  <div
                    key={calc.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0C2419] truncate">
                        {calc.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {proj?.name ?? 'Без проекта'} · {calc.createdAt}
                      </p>
                      <p className="text-xs font-mono-tech text-slate-700 mt-1">
                        L = {calc.airflowM3h.toLocaleString('ru-RU')} м³/ч · {calc.summary}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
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
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#007A3D] hover:bg-[#007A3D]/10 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        В черновик
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSelectionWithAirflow(
                            calc.airflowM3h,
                            calc.estimatedPressurePa,
                          )
                        }
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap cursor-pointer"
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
