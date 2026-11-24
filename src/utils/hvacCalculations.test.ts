import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAirHeater,
  calculateDuctSizing,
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

test('calculateDuctSizing computes velocity and network pressure for rectangular duct', () => {
  const res = calculateDuctSizing({
    airflowM3h: 6000,
    shape: 'rectangular',
    widthMm: 600,
    heightMm: 400,
    lengthM: 25,
    localResistanceRatio: 0.5,
  });

  // Area = 0.24 m2, v = 6000 / (3600 * 0.24) = 6.94 m/s
  assert.equal(res.crossSectionM2, 0.24);
  assert.equal(res.actualVelocityMs, 6.94);
  assert.equal(res.equivalentDiameterMm, 480);
  assert.equal(res.velocityVerdict, 'optimal');
  assert.ok(res.estimatedNetworkPressurePa > 0);
});

test('calculateAirHeater computes thermal load and water flow accurately', () => {
  const res = calculateAirHeater({
    airflowM3h: 6000,
    outdoorTempC: -26,
    supplyTempC: 20,
    waterSupplyC: 90,
    waterReturnC: 70,
  });

  // deltaT = 46, Q = 0.335 * 6000 * 46 / 1000 = 92.46 kW
  assert.equal(res.deltaTempC, 46);
  assert.equal(res.thermalPowerKw, 92.46);
  assert.ok(res.waterFlowM3h > 3.9 && res.waterFlowM3h < 4.1);
});

test('calculateRoomAirExchange picks higher of ACH vs people norm', () => {
  const res = calculateRoomAirExchange({
    areaM2: 120,
    heightM: 3.5,
    achRate: 3,
    peopleCount: 30,
    normPerPersonM3h: 60,
  });

  assert.equal(res.volumeM3, 420);
  assert.equal(res.byAchM3h, 1260);
  assert.equal(res.byPeopleM3h, 1800);
  assert.equal(res.recommendedAirflowM3h, 1800);
  assert.equal(res.governingFactor, 'people');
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
