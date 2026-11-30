import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Download,
  FileJson,
  FileSpreadsheet,
  MapPin,
  RotateCcw,
  Sparkles,
  ThermometerSnowflake,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  BuildingType,
  HvacProject,
  HvacSystem,
  ProjectSettings,
  Room,
  UserProfile,
} from '../../types/hvac';
import {
  BUILDING_TYPES,
  calculateBarometricPressureKPa,
  findSp131City,
  getDefaultIndoorPresets,
  getRegionalVezaManager,
  PROJECT_COLOR_SWATCHES,
  SP131_CITIES,
} from '../../data/sp131Climate';
import {
  buildDefaultProjectSettings,
  parseExcelRooms,
  parseExcelSystems,
  SAMPLE_EXCEL_ROOMS_TSV,
  SAMPLE_EXCEL_SYSTEMS_TSV,
} from '../../utils/projectData';
import {
  parseProjectImportJson,
  SAMPLE_PROJECT_EXPORT_JSON,
} from '../../utils/projectJsonImport';
import { ModalRoot } from '../ModalRoot';
import { shortProjectName } from '../../utils/timeFormat';

export interface NewProjectWizardResult {
  project: Omit<HvacProject, 'id'>;
  rooms: Omit<Room, 'id' | 'projectId'>[];
  systems: Omit<HvacSystem, 'id' | 'projectId'>[];
}

interface NewProjectWizardModalProps {
  open: boolean;
  currentUser: UserProfile;
  colleagues: UserProfile[];
  onClose: () => void;
  onComplete: (result: NewProjectWizardResult) => Promise<void> | void;
}

/** Срок выдачи по умолчанию: через 30 дней от сегодняшнего дня (локальная дата). */
function defaultDeadline(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const STAGES: HvacProject['stage'][] = [
  'Стадия П',
  'Стадия РД',
  'Тендер',
  'Реконструкция',
];

export const NewProjectWizardModal: React.FC<NewProjectWizardModalProps> = ({
  open,
  currentUser,
  colleagues,
  onClose,
  onComplete,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1 (required)
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('Москва');
  const [stage, setStage] = useState<HvacProject['stage']>('Стадия П');
  const [buildingType, setBuildingType] = useState<BuildingType>('Общественное / офисы');
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [color, setColor] = useState('#2B7A34');
  const [description, setDescription] = useState('');

  // Optional fields preserved when importing from project JSON
  const [importedMeta, setImportedMeta] = useState<{
    fileName: string;
    address?: string;
    floors?: number;
    customer?: string;
    generalDesigner?: string;
    gip?: string;
    settingsOverride?: Partial<ProjectSettings>;
    warnings: string[];
    roomsCount: number;
    systemsCount: number;
  } | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  // Step 2 (optional source data import)
  const [importMode, setImportMode] = useState<'systems' | 'rooms'>('systems');
  const [pasteText, setPasteText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [stagedRooms, setStagedRooms] = useState<Room[]>([]);
  const [stagedSystems, setStagedSystems] = useState<HvacSystem[]>([]);

  // Step 3 (optional team)
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [inviteEmailsText, setInviteEmailsText] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetFormFields = () => {
    setStep(1);
    setName('');
    setShortName('');
    setCode('');
    setCity('Москва');
    setStage('Стадия П');
    setBuildingType('Общественное / офисы');
    setDeadline(defaultDeadline());
    setColor('#2B7A34');
    setDescription('');
    setImportedMeta(null);
    setPasteText('');
    setUploadedFileName(null);
    setStagedRooms([]);
    setStagedSystems([]);
    setSelectedMemberIds([]);
    setInviteEmailsText('');
    setError(null);
    setSubmitting(false);
    if (jsonInputRef.current) jsonInputRef.current.value = '';
  };

  useEffect(() => {
    if (!open) {
      resetFormFields();
    }
  }, [open]);

  const sp131 = useMemo(() => findSp131City(city) ?? SP131_CITIES[0], [city]);
  const pressureKPa = useMemo(
    () => calculateBarometricPressureKPa(sp131.altitudeM),
    [sp131.altitudeM],
  );
  const indoorPresets = useMemo(
    () => getDefaultIndoorPresets(buildingType),
    [buildingType],
  );
  const regionalManager = useMemo(() => getRegionalVezaManager(city), [city]);

  const orgColleagues = useMemo(
    () =>
      colleagues.filter(
        (u) => u.id !== currentUser.id && u.orgId === currentUser.orgId,
      ),
    [colleagues, currentUser],
  );

  const isDirty =
    name.trim() !== '' ||
    code.trim() !== '' ||
    description.trim() !== '' ||
    stagedRooms.length > 0 ||
    stagedSystems.length > 0 ||
    pasteText.trim() !== '' ||
    inviteEmailsText.trim() !== '';

  if (!open) return null;

  const validateStep1 = (): boolean => {
    if (name.trim().length < 3) {
      setError('Введите название объекта (минимум 3 символа).');
      return false;
    }
    if (!city.trim()) {
      setError('Укажите город для подстановки климата по СП 131.');
      return false;
    }
    setError(null);
    return true;
  };

  const handleApplyPaste = () => {
    if (!pasteText.trim()) return;
    if (importMode === 'systems') {
      const res = parseExcelSystems(
        pasteText,
        'draft-proj',
        uploadedFileName ? `${uploadedFileName} · стр. 1` : 'вставка Excel',
      );
      if (res.systems.length === 0) {
        setError('Не удалось распознать строки систем. Проверьте формат колонок.');
        return;
      }
      setStagedSystems((prev) => [...prev, ...res.systems]);
      setPasteText('');
      setError(null);
    } else {
      const res = parseExcelRooms(
        pasteText,
        'draft-proj',
        uploadedFileName ? `${uploadedFileName} · стр. 1` : 'вставка Excel',
      );
      if (res.rooms.length === 0) {
        setError('Не удалось распознать строки помещений. Проверьте формат колонок.');
        return;
      }
      setStagedRooms((prev) => [...prev, ...res.rooms]);
      setPasteText('');
      setError(null);
    }
  };

  const handleLoadSampleHovs = () => {
    const roomsRes = parseExcelRooms(SAMPLE_EXCEL_ROOMS_TSV, 'draft-proj', 'ХОВС · лист 1');
    const sysRes = parseExcelSystems(SAMPLE_EXCEL_SYSTEMS_TSV, 'draft-proj', 'ХОВС · лист 2');
    setUploadedFileName('ХОВС_и_Экспликация_образец.xlsx');
    setStagedRooms(roomsRes.rooms);
    setStagedSystems(sysRes.systems);
    setError(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (text && (text.includes('\t') || text.includes(';'))) {
        const sysRes = parseExcelSystems(text, 'draft-proj', `${file.name} · стр. 1`);
        if (sysRes.systems.length > 0) {
          setStagedSystems(sysRes.systems);
          return;
        }
      }
      // Настоящий .xlsx/.pdf здесь не читается: подставлять выдуманные данные нельзя.
      setUploadedFileName(null);
      setError(
        'Этот файл пока не читается. Скопируйте таблицу в Excel (Ctrl+C) и вставьте ниже или сохраните лист как текст с разделителями табуляции.',
      );
    };
    reader.readAsText(file);
  };

  const handleImportProjectJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseProjectImportJson(rawText, file.name);
      if (!parsed.ok) {
        setError(parsed.error);
        setImportedMeta(null);
        return;
      }
      const d = parsed.data;
      setName(d.name);
      setShortName(d.shortName);
      setCode(d.code);
      setCity(d.city);
      setStage(d.stage);
      setBuildingType(d.buildingType);
      setDeadline(d.deadline);
      setColor(d.color);
      setDescription(d.description);
      setStagedRooms(d.rooms);
      setStagedSystems(d.systems);
      if (d.rooms.length > 0 || d.systems.length > 0) {
        setUploadedFileName(file.name);
      }
      setImportedMeta({
        fileName: file.name,
        address: d.address,
        floors: d.floors,
        customer: d.customer,
        generalDesigner: d.generalDesigner,
        gip: d.gip,
        settingsOverride: d.settingsOverride,
        warnings: parsed.warnings,
        roomsCount: d.rooms.length,
        systemsCount: d.systems.length,
      });
      setError(null);
    };
    reader.onerror = () => {
      setError('Не удалось прочитать выбранный файл.');
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleJson = () => {
    const blob = new Blob([SAMPLE_PROJECT_EXPORT_JSON], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'veza-project-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async () => {
    if (!validateStep1()) {
      setStep(1);
      return;
    }

    setSubmitting(true);
    try {
      const trimmedName = name.trim();
      const trimmedShort = shortName.trim() || shortProjectName(trimmedName);
      const trimmedCode = code.trim() || undefined;
      const baseSettings = buildDefaultProjectSettings({
        city: city.trim(),
        buildingType,
        color,
        deadline,
        code: trimmedCode,
        stage,
        actorName: currentUser.name,
        atIso: new Date().toISOString(),
      });
      const settings: ProjectSettings = importedMeta?.settingsOverride
        ? {
            ...baseSettings,
            ...importedMeta.settingsOverride,
            climate: {
              ...baseSettings.climate,
              ...(importedMeta.settingsOverride.climate ?? {}),
            },
            color,
          }
        : baseSettings;

      const invitedEmailsNote = inviteEmailsText.trim()
        ? ` Приглашены по e-mail: ${inviteEmailsText.trim()}.`
        : '';

      await onComplete({
        project: {
          name: trimmedName,
          shortName: trimmedShort,
          code: trimmedCode,
          color,
          city: city.trim(),
          address: importedMeta?.address,
          buildingType,
          floors: importedMeta?.floors,
          stage,
          customer: importedMeta?.customer,
          generalDesigner: importedMeta?.generalDesigner,
          gip: importedMeta?.gip,
          winterDesignTempC: settings.climate.winterC,
          deadline: deadline || defaultDeadline(),
          curatorName: regionalManager,
          invitedUserIds: selectedMemberIds,
          systemsSummary:
            stagedSystems.length > 0
              ? stagedSystems.map((s) =>
                  s.airflowM3h ? `${s.tag} (${s.airflowM3h.value} м³/ч)` : s.tag,
                )
              : ['П1 (проектируется)'],
          description:
            (description.trim() ||
              `Объект (${buildingType.toLowerCase()}), климат подставлен по СП 131 (${sp131.city}: tн = ${settings.climate.winterC} °C).`) +
            invitedEmailsNote,
          settings,
        },
        rooms: stagedRooms.map(({ id: _id, projectId: _pid, ...rest }) => rest),
        systems: stagedSystems.map(({ id: _id, projectId: _pid, ...rest }) => rest),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать проект.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalRoot onClose={onClose} blockClose={submitting || isDirty}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Новый проект ОВиК"
        className="w-full max-w-2xl bg-[var(--surface)] border border-[var(--line-2)] rounded-xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--line)] flex items-center justify-between gap-3 bg-[var(--side)]">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Новый проект ОВиК
            </h2>
            <p className="text-xs text-[var(--text-2)]">
              Обязателен только шаг 1 — климат СП 131 и внутренние параметры подставятся автоматически
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть мастер создания проекта"
            className="p-1.5 rounded-lg text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--hover)] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 3-Step indicator */}
        <div className="px-5 py-2.5 border-b border-[var(--line)] flex items-center gap-1.5 text-xs overflow-x-auto">
          {[
            { num: 1 as const, label: 'Основное', note: 'обязательно' },
            { num: 2 as const, label: 'Исходные данные', note: 'необяз.' },
            { num: 3 as const, label: 'Команда', note: 'необяз.' },
          ].map((s, idx) => {
            const active = step === s.num;
            const done = step > s.num;
            return (
              <React.Fragment key={s.num}>
                <button
                  type="button"
                  onClick={() => {
                    if (s.num === 1 || validateStep1()) {
                      setStep(s.num);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                      : done
                        ? 'text-[var(--text)] hover:bg-[var(--hover)]'
                        : 'text-[var(--text-3)] hover:text-[var(--text)] hover:bg-[var(--hover)]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] inline-flex items-center justify-center font-semibold shrink-0 ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--accent-on)]'
                        : done
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'bg-[var(--side)] border border-[var(--line-2)] text-[var(--text-3)]'
                    }`}
                  >
                    {done ? <Check className="w-2.5 h-2.5" aria-hidden="true" /> : s.num}
                  </span>
                  <span>{s.label}</span>
                  <span className="hidden sm:inline text-[11px] font-normal text-[var(--text-3)]">
                    · {s.note}
                  </span>
                </button>
                {idx < 2 && (
                  <span className="text-[var(--line-2)] select-none" aria-hidden="true">
                    /
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div
              role="alert"
              className="px-3 py-2 rounded-lg bg-[var(--rose-soft)] text-[var(--rose-text)] text-xs font-medium"
            >
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              {/* Load project from JSON export file */}
              <div className="px-3.5 py-2.5 rounded-lg border border-dashed border-[var(--line-2)] bg-[var(--side)]/70 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <FileJson className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text)]">
                      Загрузить данные из файла проекта (JSON)
                    </p>
                    <p className="text-[11px] text-[var(--text-3)]">
                      Предзаполнит карточку, климат, помещения и системы из экспорта предыдущего объекта
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label
                    data-testid="wizard-import-json-btn"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--surface)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    <span>Выбрать JSON</span>
                    <input
                      ref={jsonInputRef}
                      data-testid="wizard-import-json-input"
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportProjectJsonFile}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleDownloadSampleJson}
                    title="Скачать пример JSON-файла проекта"
                    className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Пример</span>
                  </button>
                </div>
              </div>

              {importedMeta && (
                <div
                  role="status"
                  data-testid="wizard-import-json-status"
                  className="px-3 py-2 rounded-lg bg-[var(--accent-soft)]/70 border border-[var(--accent)]/30 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--accent-text)]"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-medium flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Загружено из «{importedMeta.fileName}»
                        {importedMeta.roomsCount > 0 || importedMeta.systemsCount > 0
                          ? ` · помещений: ${importedMeta.roomsCount}, систем: ${importedMeta.systemsCount}`
                          : ''}
                      </span>
                    </p>
                    {importedMeta.warnings.length > 0 && (
                      <p className="text-[11px] text-[var(--amber-text)]">
                        {importedMeta.warnings.join(' ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={resetFormFields}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Сбросить</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wiz-name"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Название объекта <span className="text-[var(--rose)]">*</span>
                  </label>
                  <input
                    id="wiz-name"
                    type="text"
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Напр. ЖК «Северный парк», корп. 2"
                    className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-city"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Город (СП 131.13330) <span className="text-[var(--rose)]">*</span>
                  </label>
                  <select
                    id="wiz-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  >
                    {SP131_CITIES.map((c) => (
                      <option key={c.city} value={c.city}>
                        {c.city} ({c.winterC} °C · {c.region})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wiz-stage"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Стадия
                  </label>
                  <select
                    id="wiz-stage"
                    value={stage}
                    onChange={(e) => setStage(e.target.value as HvacProject['stage'])}
                    className="w-full h-9 px-2.5 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  >
                    {STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wiz-building-type"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Тип здания
                  </label>
                  <select
                    id="wiz-building-type"
                    value={buildingType}
                    onChange={(e) => setBuildingType(e.target.value as BuildingType)}
                    className="w-full h-9 px-2.5 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  >
                    {BUILDING_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wiz-deadline"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Срок выдачи раздела
                  </label>
                  <input
                    id="wiz-deadline"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full h-9 px-3 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-short"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Короткое название (для полосы сверху)
                  </label>
                  <input
                    id="wiz-short"
                    type="text"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder="Автоматически из названия"
                    className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wiz-code"
                    className="block text-xs font-medium text-[var(--text-2)] mb-1"
                  >
                    Шифр проекта
                  </label>
                  <input
                    id="wiz-code"
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Напр. 2026-ОВ-210"
                    className="w-full h-9 px-3 text-sm font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              {/* Color marker */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs font-medium text-[var(--text-2)]">
                  Цвет-маркер вкладок проекта
                </span>
                <div className="flex items-center gap-2">
                  {PROJECT_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setColor(sw.hex)}
                      aria-label={`Цвет ${sw.label}`}
                      aria-pressed={color === sw.hex}
                      className={`w-6 h-6 rounded-md flex items-center justify-center cursor-pointer transition-transform ${
                        color === sw.hex
                          ? 'ring-2 ring-offset-2 ring-[var(--accent)] ring-offset-[var(--surface)] scale-105'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                    >
                      {color === sw.hex && (
                        <Check className="w-3.5 h-3.5 text-white" aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live SP 131 + Indoor auto-fill summary */}
              <div className="p-3.5 rounded-lg bg-[var(--side)] border border-[var(--line)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                    <ThermometerSnowflake
                      className="w-3.5 h-3.5 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    Автоподстановка по СП 131.13330 · {sp131.city}
                  </span>
                  <span className="text-[11px] text-[var(--accent-text)] font-medium">
                    источник: СП 131
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-tech">
                  <div className="p-2 rounded bg-[var(--surface)] border border-[var(--line)]">
                    <span className="block text-[10px] font-sans text-[var(--text-3)]">
                      Зима (0,92)
                    </span>
                    <span className="font-semibold text-[var(--text)]">
                      {sp131.winterC} °C
                    </span>
                  </div>
                  <div className="p-2 rounded bg-[var(--surface)] border border-[var(--line)]">
                    <span className="block text-[10px] font-sans text-[var(--text-3)]">
                      Лето (пар. Б)
                    </span>
                    <span className="font-semibold text-[var(--text)] whitespace-nowrap">
                      +{sp131.summerB.t} °C
                    </span>
                    <span className="block text-[10px] text-[var(--text-3)] whitespace-nowrap">
                      i = {sp131.summerB.i} кДж/кг
                    </span>
                  </div>
                  <div className="p-2 rounded bg-[var(--surface)] border border-[var(--line)]">
                    <span className="block text-[10px] font-sans text-[var(--text-3)]">
                      Давление ({sp131.altitudeM} м)
                    </span>
                    <span className="font-semibold text-[var(--text)]">
                      {pressureKPa} кПа
                    </span>
                  </div>
                  <div className="p-2 rounded bg-[var(--surface)] border border-[var(--line)]">
                    <span className="block text-[10px] font-sans text-[var(--text-3)]">
                      Типов помещений
                    </span>
                    <span className="font-semibold text-[var(--text)]">
                      {Object.keys(indoorPresets).length} пресета
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-3)] flex items-center gap-1.5">
                  <Building2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    Внутренние параметры ({Object.keys(indoorPresets).join(', ')}) и правила скоростей подставятся автоматически; всё можно уточнить в «Настройках проекта».
                  </span>
                </p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-dashed border-[var(--line-2)] bg-[var(--side)]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[var(--text)] flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
                    Перетащите ХОВС, экспликацию помещений или ТЗ
                  </p>
                  <p className="text-[11px] text-[var(--text-2)]">
                    Распознанные помещения и системы получат метку источника файла. Шаг необязателен.
                  </p>
                  {uploadedFileName && (
                    <p className="text-xs text-[var(--accent-text)] font-medium">
                      Загружен файл: {uploadedFileName}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--surface)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md cursor-pointer">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Выбрать файл</span>
                    <input
                      type="file"
                      accept=".csv,.tsv,.txt,.xlsx,.xls,.pdf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleLoadSampleHovs}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-soft)] hover:bg-[var(--sel)] rounded-md cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Распознать пример ХОВС</span>
                  </button>
                </div>
              </div>

              {/* Paste from Excel */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[var(--line-2)] p-0.5 bg-[var(--side)]">
                    <button
                      type="button"
                      onClick={() => setImportMode('systems')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        importMode === 'systems'
                          ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                          : 'text-[var(--text-2)]'
                      }`}
                    >
                      Системы из Excel ({stagedSystems.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode('rooms')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        importMode === 'rooms'
                          ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                          : 'text-[var(--text-2)]'
                      }`}
                    >
                      Помещения из Excel ({stagedRooms.length})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPasteText(
                        importMode === 'systems'
                          ? SAMPLE_EXCEL_SYSTEMS_TSV
                          : SAMPLE_EXCEL_ROOMS_TSV,
                      )
                    }
                    className="text-xs text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    Подставить пример таблицы
                  </button>
                </div>

                <textarea
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  rows={4}
                  placeholder={
                    importMode === 'systems'
                      ? 'Вставьте строки из Excel: Обозначение [Tab] Тип [Tab] Помещения [Tab] Место [Tab] L (м³/ч) [Tab] Pсв (Па)…'
                      : 'Вставьте строки из Excel: № [Tab] Название [Tab] Тип [Tab] Этаж [Tab] Площадь м² [Tab] Высота м [Tab] Люди [Tab] Системы…'
                  }
                  className="w-full p-3 text-xs font-mono-tech bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-lg focus:outline-none focus:border-[var(--accent)]"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!pasteText.trim()}
                    onClick={handleApplyPaste}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--side)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md disabled:opacity-45 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Разобрать вставленные строки</span>
                  </button>
                </div>
              </div>

              {(stagedSystems.length > 0 || stagedRooms.length > 0) && (
                <div className="p-3 rounded-lg bg-[var(--accent-soft)]/50 border border-[var(--accent)]/30 text-xs text-[var(--text)] space-y-1">
                  <p className="font-semibold text-[var(--accent-text)]">
                    Готово к добавлению в проект:
                  </p>
                  {stagedSystems.length > 0 && (
                    <p>
                      Системы ({stagedSystems.length}):{' '}
                      <span className="font-mono-tech">
                        {stagedSystems
                          .map((s) =>
                            s.airflowM3h ? `${s.tag} (${s.airflowM3h.value} м³/ч)` : s.tag,
                          )
                          .join(', ')}
                      </span>
                    </p>
                  )}
                  {stagedRooms.length > 0 && (
                    <p>
                      Помещения ({stagedRooms.length}):{' '}
                      {stagedRooms.map((r) => `№${r.no} ${r.name}`).join(', ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-[var(--side)] border border-[var(--line)] flex items-start gap-2.5">
                <MapPin
                  className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold text-[var(--text)]">
                    Менеджер ВЕЗА по региону ({sp131.region})
                  </p>
                  <p className="text-[var(--text-2)]">
                    Назначается автоматически: <strong className="text-[var(--text)]">{regionalManager}</strong>
                  </p>
                </div>
              </div>

              {orgColleagues.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--text-2)] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    Коллеги из «{currentUser.orgName}»
                  </p>
                  <div className="space-y-1.5">
                    {orgColleagues.map((u) => {
                      const checked = selectedMemberIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--line)] hover:bg-[var(--hover)] cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedMemberIds((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== u.id)
                                    : [...prev, u.id],
                                )
                              }
                              className="rounded border-[var(--line-2)] accent-[var(--accent)]"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[var(--text)] truncate">
                                {u.name}
                              </p>
                              <p className="text-[11px] text-[var(--text-3)] truncate">
                                {u.roleLabel} · {u.email}
                              </p>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="wiz-invite-emails"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Пригласить дополнительных участников по e-mail (через запятую)
                </label>
                <input
                  id="wiz-invite-emails"
                  type="text"
                  value={inviteEmailsText}
                  onChange={(e) => setInviteEmailsText(e.target.value)}
                  placeholder="engineer@org.ru, gip@org.ru"
                  className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label
                  htmlFor="wiz-desc"
                  className="block text-xs font-medium text-[var(--text-2)] mb-1"
                >
                  Краткое примечание по объекту (необязательно)
                </label>
                <input
                  id="wiz-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ограничения венткамеры, требования экспертизы…"
                  className="w-full h-9 px-3 text-sm bg-[var(--surface)] text-[var(--text)] border border-[var(--line-2)] rounded-md focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--line)] bg-[var(--side)] flex flex-wrap items-center justify-between gap-2">
          <div>
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Назад</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--hover)] rounded-md cursor-pointer"
              >
                Отмена
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 && (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && !validateStep1()) return;
                  setStep((prev) => (prev === 1 ? 2 : 3));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[var(--text)] bg-[var(--surface)] hover:bg-[var(--hover)] border border-[var(--line-2)] rounded-md cursor-pointer"
              >
                <span>{step === 1 ? 'Далее: исходные данные' : 'Далее: команда'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-[var(--accent-on)] bg-[var(--accent)] hover:bg-[var(--accent-hover)] rounded-md disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{submitting ? 'Создаём…' : 'Создать проект'}</span>
            </button>
          </div>
        </div>
      </div>
    </ModalRoot>
  );
};
