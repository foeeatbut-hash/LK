import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PSY,
  airDensityKgM3,
  calculateAeroNetwork,
  calculateAirHeater,
  calculateDuctSizing,
  calculateMollierId,
  calculateRoomAirExchange,
  evaluateRequestCompleteness,
  selectVezaUnits,
} from './hvacCalculations';
import type { RequestEquipmentItem, VezaCatalogUnit } from '../types/hvac';

const SAMPLE_CATALOG: VezaCatalogUnit[] = [
  {
    id: 'verosa-300-075',
    series: 'ВЕРОСА-300',
    model: 'ВЕРОСА-300-075',
    category: 'ahu',
    minAirflowM3h: 4500,
    maxAirflowM3h: 8500,
    minPressurePa: 200,
    maxPressurePa: 750,
    powerKw: '2,2–5,5 кВт',
    noiseDb: 62,
    dimensionsMm: '1200 × 980 × 2850',
    executionOptions: ['Общепромышленное', 'Уличное (У1)'],
    bimFormats: ['Revit (.rfa)', 'NanoCAD'],
    summary: 'Центральный каркасно-панельный кондиционер.',
  },
  {
    id: 'vran-63',
    series: 'ВРАН',
    model: 'ВРАН-6,3 ДУ',
    category: 'fan',
    minAirflowM3h: 5000,
    maxAirflowM3h: 14000,
    minPressurePa: 350,
    maxPressurePa: 1200,
    powerKw: '4,0–7,5 кВт',
    noiseDb: 74,
    dimensionsMm: '1120 × 960 × 1180',
    executionOptions: ['Дымоудаление (ДУ)', 'Общепромышленное'],
    bimFormats: ['Revit (.rfa)'],
    summary: 'Радиальный вентилятор низкого давления.',
  },
];

/* ── Benchmark 1 (plan.md §1.5): Altshul 600×400 at 4 500 m³/h -> 5.21 m/s, R ≈ 0.59 Pa/m ── */
test('calculateDuctSizing matches Step 1.5 Altshul benchmark (600x400 @ 4500 m3/h -> 5.21 m/s, R ≈ 0.59 Pa/m) and Σζ·Pд', () => {
  const res = calculateDuctSizing({
    airflowM3h: 4500,
    shape: 'rectangular',
    widthMm: 600,
    heightMm: 400,
    lengthM: 20,
    sumZeta: 2.0,
    material: 'steel',
  });

  assert.equal(res.crossSectionM2, 0.24);
  assert.equal(res.actualVelocityMs, 5.21);
  assert.equal(res.equivalentDiameterMm, 480);
  assert.ok(res.specificFrictionPaPerM >= 0.57 && res.specificFrictionPaPerM <= 0.61, `got R=${res.specificFrictionPaPerM}`);
  assert.ok(res.lambda >= 0.017 && res.lambda <= 0.018, `got lambda=${res.lambda}`);
  assert.ok(res.reynolds > 160000 && res.reynolds < 170000);
  // Z = Σζ * Pд = 2.0 * (1.2 * 5.2083^2 / 2) ≈ 32.6 Pa
  assert.ok(res.localLossPa >= 32.0 && res.localLossPa <= 33.2, `got Z=${res.localLossPa}`);
  assert.equal(res.velocityVerdict, 'optimal');
});

test('calculateAeroNetwork computes main line resistance, elements ΔP, and branch imbalance', () => {
  const net = calculateAeroNetwork({
    sections: [
      { no: '1', branch: 'М', airflowM3h: 4500, sizeStr: '600×400', lengthM: 12, sumZeta: 1.4 },
      { no: '2', branch: 'М', airflowM3h: 2800, sizeStr: '500×300', lengthM: 14, sumZeta: 1.8 },
      { no: '3', branch: 'М', airflowM3h: 1400, sizeStr: '400×250', lengthM: 10, sumZeta: 2.1 },
      { no: '4', branch: 'О1', airflowM3h: 1700, sizeStr: '400×250', lengthM: 8, sumZeta: 1.6, parallelMain: '2-3' },
    ],
    elementsDpPa: 85,
    material: 'steel',
    reservePct: 10,
  });

  assert.equal(net.sections.every((s) => s.ok), true);
  assert.equal(net.maxMainAirflowM3h, 4500);
  assert.ok(net.mainSectionsPa > 50);
  assert.equal(net.totalNetworkPa, Number((net.mainSectionsPa + 85).toFixed(1)));
  assert.equal(net.pressureWithReservePa, Math.round(net.totalNetworkPa * 1.1));
  assert.equal(net.imbalances.length, 1);
  assert.equal(net.imbalances[0].branch, 'О1');
  assert.ok(Number.isFinite(net.imbalances[0].imbalancePct));
});

/* ── Benchmark 2 & 3 (plan.md §1.5): Mollier i-d (Magnus over water & ice) ── */
test('calculateMollierId matches Step 1.5 winter (55.9 kW) and summer (45 kW, 20 kg/h condensate) benchmarks', () => {
  const res = calculateMollierId({
    airflowM3h: 4500,
    baroKPa: 101.325,
    winterOutdoorT: -19,
    winterOutdoorPhi: 80,
    winterSupplyT: 18,
    summerOutdoorT: 33,
    summerOutdoorPhi: 40,
    coolerOutT: 13,
    coolerOutPhi: 95,
    summerSupplyT: 18,
  });

  // Winter heating: −19 → +18 °C at 4 500 m³/h => ≈ 55.9 kW
  assert.ok(
    res.heatingPowerKw >= 55.6 && res.heatingPowerKw <= 56.2,
    `expected winter heating ~55.9 kW, got ${res.heatingPowerKw}`,
  );

  // Summer cooling: 33 °C / 40 % → 13 °C / 95 % at 4 500 m³/h => ≈ 45 kW, condensate ≈ 20 kg/h
  assert.ok(
    res.coolingPowerKw >= 44.5 && res.coolingPowerKw <= 45.6,
    `expected summer cooling ~45 kW, got ${res.coolingPowerKw}`,
  );
  assert.ok(
    res.condensateKgH >= 19.6 && res.condensateKgH <= 20.8,
    `expected condensate ~20 kg/h, got ${res.condensateKgH}`,
  );
  assert.equal(res.hasDehumidification, true);
  assert.ok(res.reheatPowerKw > 7 && res.reheatPowerKw < 8.5);
});

test('PSY Magnus equations handle water (t >= 0), ice (t < 0), dew point round-trip, and recuperator frost risk', () => {
  // Continuity around 0 °C
  assert.ok(Math.abs(PSY.pws(0) - 610.94) < 0.5);
  assert.ok(PSY.pws(-19) > 110 && PSY.pws(-19) < 118); // over ice

  // Dew point round-trip above and below 0 °C
  const dSummer = PSY.d(33, 40, 101325);
  const tdpSummer = PSY.tdp(dSummer, 101325);
  assert.ok(tdpSummer > 17 && tdpSummer < 18.5);

  const dWinter = PSY.d(-19, 80, 101325);
  const tdpWinter = PSY.tdp(dWinter, 101325);
  assert.ok(tdpWinter < -19 && tdpWinter > -23);

  // Recuperator frost risk check when efficiency is high in deep winter
  const recRes = calculateMollierId({
    airflowM3h: 4500,
    baroKPa: 101.325,
    winterOutdoorT: -24,
    winterOutdoorPhi: 80,
    winterSupplyT: 18,
    exhaustT: 22,
    exhaustPhi: 45,
    recuperatorEffPct: 70,
    summerOutdoorT: 30,
    summerOutdoorPhi: 45,
    coolerOutT: 13,
    coolerOutPhi: 95,
    summerSupplyT: 18,
  });
  assert.equal(recRes.recuperatorFrostRisk, true);
  assert.ok(recRes.recuperationPowerKw > 40);
  assert.ok(recRes.heatingPowerKw < recRes.heatingWithoutRecKw);
});

/* ── Heating & Cooling: temperature-dependent density + error instead of silent 0 ── */
test('calculateAirHeater uses temperature-dependent air/coolant density and returns error instead of silent 0', () => {
  const res = calculateAirHeater({
    airflowM3h: 6000,
    outdoorTempC: -26,
    supplyTempC: 20,
    waterSupplyC: 90,
    waterReturnC: 70,
    mode: 'heating',
    coolantPreset: 'water_custom',
  });

  assert.equal(res.error, undefined);
  assert.equal(res.deltaTempC, 46);
  // Air density at average temperature (-3 °C) is higher than standard 1.2 (~1.307 kg/m³)
  const expectedRho = airDensityKgM3(-3);
  assert.ok(Math.abs(res.airDensityKgM3 - expectedRho) < 0.005);
  assert.ok(res.airDensityKgM3 > 1.28 && res.airDensityKgM3 < 1.33);
  assert.ok(res.thermalPowerKw > 99 && res.thermalPowerKw < 103);
  assert.ok(res.waterFlowM3h > 4.2 && res.waterFlowM3h < 4.7);

  // Invalid temperature direction returns explicit error instead of silent 0
  const invalidHeat = calculateAirHeater({
    airflowM3h: 4500,
    outdoorTempC: 24,
    supplyTempC: 18,
    waterSupplyC: 90,
    waterReturnC: 70,
    mode: 'heating',
  });
  assert.ok(invalidHeat.error && /Ошибка температур/i.test(invalidHeat.error));

  // Cooling with ethylene glycol 40%
  const coolingGlycol = calculateAirHeater({
    airflowM3h: 4500,
    outdoorTempC: 32,
    supplyTempC: 16,
    waterSupplyC: 7,
    waterReturnC: 12,
    mode: 'cooling',
    coolantPreset: 'eg_40',
  });
  assert.equal(coolingGlycol.error, undefined);
  assert.ok(coolingGlycol.thermalPowerKw > 23 && coolingGlycol.thermalPowerKw < 26);
  assert.ok(coolingGlycol.coolantCpKjKgK < 3.7); // lower cp than pure water
  assert.ok(coolingGlycol.waterFlowM3h > 4.0);
});

/* ── Air Exchange: 4 criteria + ceil5 ── */
test('calculateRoomAirExchange picks highest of people, heat, moisture, and ACH with ceil5 rounding', () => {
  const byPeople = calculateRoomAirExchange({
    areaM2: 120,
    heightM: 3.5,
    achRate: 3,
    peopleCount: 30,
    normPerPersonM3h: 60,
  });
  assert.equal(byPeople.volumeM3, 420);
  assert.equal(byPeople.byAchM3h, 1260);
  assert.equal(byPeople.byPeopleM3h, 1800);
  assert.equal(byPeople.recommendedAirflowM3h, 1800);
  assert.equal(byPeople.governingFactor, 'people');

  // Heat-dominated room (6000 W / (1.2*1.005*6) * 3.6 = 2985 -> ceil5 = 2985)
  const byHeat = calculateRoomAirExchange({
    areaM2: 100,
    heightM: 3.0,
    achRate: 2,
    peopleCount: 10,
    normPerPersonM3h: 60,
    heatGainsW: 6000,
    deltaTC: 6,
  });
  assert.equal(byHeat.governingFactor, 'heat');
  assert.equal(byHeat.supplyRoundedM3h % 5, 0);
  assert.ok(byHeat.supplyRoundedM3h >= 2985);

  // Moisture-dominated room (W = 9000 g/h, Δd = 3 g/kg => 9000 / 3.6 = 2500 m³/h)
  const byMoisture = calculateRoomAirExchange({
    areaM2: 50,
    heightM: 3.0,
    achRate: 3,
    peopleCount: 4,
    normPerPersonM3h: 60,
    moistureGainsGh: 9000,
    deltaDGkg: 3,
  });
  assert.equal(byMoisture.governingFactor, 'moisture');
  assert.equal(byMoisture.supplyRoundedM3h, 2500);
});

test('selectVezaUnits supports partial data with airflow only (without pressure)', () => {
  const matches = selectVezaUnits(SAMPLE_CATALOG, {
    category: 'ahu',
    airflowM3h: 6500,
    pressurePa: undefined,
  });

  assert.equal(matches.length, 1);
  assert.equal(matches[0].unit.model, 'ВЕРОСА-300-075');
  assert.equal(matches[0].isPartialQuery, true);
  assert.equal(matches[0].fitQuality, 'preliminary');
  assert.match(matches[0].pressureNote, /Напор не указан/);
});

test('evaluateRequestCompleteness allows draft & preliminary submission without pressure, but requires full data for exact selection', () => {
  const partialItem: RequestEquipmentItem = {
    id: 'i-1',
    systemTag: 'П1',
    category: 'ahu',
    airflowM3h: 6500,
    pressurePa: undefined,
    execution: 'Уточняется',
    heaterType: 'Уточняется',
    quantity: 1,
  };

  const partialEval = evaluateRequestCompleteness('Заявка на приток БЦ', [partialItem]);
  assert.equal(partialEval.canSaveDraft, true);
  assert.equal(partialEval.canSubmitPreliminary, true);
  assert.equal(partialEval.canSubmitExact, false);
  assert.equal(partialEval.hasMissingPressure, true);
  assert.ok(partialEval.missingSummary.includes('Напор ΔP'));

  const completeItem: RequestEquipmentItem = {
    ...partialItem,
    pressurePa: 450,
    winterTempC: -26,
    supplyTempC: 20,
    heaterType: 'Водяной',
    execution: 'Общепромышленное',
  };

  const fullEval = evaluateRequestCompleteness('Заявка на приток БЦ', [completeItem]);
  assert.equal(fullEval.canSubmitPreliminary, true);
  assert.equal(fullEval.canSubmitExact, true);
  assert.equal(fullEval.percent, 100);
  assert.equal(fullEval.hasMissingPressure, false);
});
