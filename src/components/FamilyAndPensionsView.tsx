import React, { useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  CheckCircle2,
  Globe,
  HeartHandshake,
  Info,
  PiggyBank,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  Umbrella,
} from 'lucide-react';
import type {
  ComunidadAutonoma,
  FiscalProfile,
  FullIrpfReport,
  RealEstateItem,
  RentaVitaliciaItem,
} from '../types/fiscal';
import {
  addMonthsUtc,
  formatEsDate,
  getRentaVitaliciaTaxablePct,
} from '../engine/irpfSpainEngine';
import { createId, formatEur, formatPct } from '../utils/format';

interface FamilyAndPensionsViewProps {
  profile: FiscalProfile;
  report: FullIrpfReport;
  onUpdateProfile: (next: FiscalProfile) => void;
}

const CCAA_LIST: ComunidadAutonoma[] = [
  'Cataluña',
  'Madrid',
  'Andalucía',
  'Comunidad Valenciana',
  'Galicia',
  'País Vasco / Navarra (Foral)',
  'Otra CCAA (Estatal ref.)',
];

function parseNum(val: string): number {
  const n = Number(val.replace(',', '.'));
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export const FamilyAndPensionsView: React.FC<FamilyAndPensionsViewProps> = ({
  profile,
  report,
  onUpdateProfile,
}) => {
  // Form Renta Vitalicia
  const [rvEntity, setRvEntity] = useState('');
  const [rvAge, setRvAge] = useState(String(Math.max(65, profile.familyCare.age || 70)));
  const [rvAnnual, setRvAnnual] = useState('');
  const [rvWithholding, setRvWithholding] = useState('');
  const [rvExemptOver65, setRvExemptOver65] = useState(false);

  // Form Inmueble
  const [reLabel, setReLabel] = useState('');
  const [reUsage, setReUsage] = useState<RealEstateItem['usage']>('Habitual');
  const [reCadastral, setReCadastral] = useState('');
  const [reRevised, setReRevised] = useState(true);
  const [reRentGross, setReRentGross] = useState('');
  const [reExpenses, setReExpenses] = useState('');
  const [reHabitualReduction, setReHabitualReduction] = useState(true);

  const previewRvPct = rvExemptOver65 ? 0 : getRentaVitaliciaTaxablePct(Number(rvAge) || 70);

  const handleAddRentaVitalicia = (e: React.FormEvent) => {
    e.preventDefault();
    const annual = parseNum(rvAnnual);
    if (!rvEntity.trim() || annual <= 0) return;

    const item: RentaVitaliciaItem = {
      id: createId('rv'),
      entity: rvEntity.trim(),
      ageAtStart: Math.max(18, Math.min(110, Math.floor(Number(rvAge) || 70))),
      annualGrossEur: annual,
      withholdingEur: parseNum(rvWithholding),
      isReinvestmentOver65: rvExemptOver65,
    };

    onUpdateProfile({
      ...profile,
      rentasVitalicias: [...profile.rentasVitalicias, item],
    });
    setRvEntity('');
    setRvAnnual('');
    setRvWithholding('');
  };

  const handleAddRealEstate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reLabel.trim()) return;

    const item: RealEstateItem = {
      id: createId('re'),
      label: reLabel.trim(),
      usage: reUsage,
      cadastralValueEur: parseNum(reCadastral),
      cadastralRevised: reRevised,
      annualRentGrossEur: parseNum(reRentGross),
      deductibleExpensesEur: parseNum(reExpenses),
      isHabitualTenantReduction: reHabitualReduction,
    };

    onUpdateProfile({
      ...profile,
      realEstate: [...profile.realEstate, item],
    });
    setReLabel('');
    setReCadastral('');
    setReRentGross('');
    setReExpenses('');
  };

  const age = profile.familyCare.age;
  const ageBonusLabel =
    age >= 75
      ? '+2.550 € mínimo por edad (≥75 años)'
      : age >= 65
        ? '+1.150 € mínimo por edad (≥65 años)'
        : 'Sin suplemento de edad (<65 años)';

  const hasPensionContrib =
    profile.pensionPlan.individualContributionEur > 0 ||
    profile.pensionPlan.employerContributionEur > 0;

  const widowedYearVal = profile.familyCare.widowedYear ?? null;
  const isCatalunyaWidowedWindow =
    profile.ccaa === 'Cataluña' &&
    typeof widowedYearVal === 'number' &&
    Number.isFinite(widowedYearVal) &&
    profile.fiscalYear >= widowedYearVal &&
    profile.fiscalYear <= widowedYearVal + 2;
  const theoreticalWidowDeduction = profile.familyCare.widowedWithDependents ? 300 : 150;

  const deceasedDateVal = (profile.familyCare.deceasedDateInYear || '').trim();
  const sucesionesDeadlineIso = deceasedDateVal ? addMonthsUtc(deceasedDateVal, 6) : null;
  const sucesionesDeadlineEs = sucesionesDeadlineIso ? formatEsDate(sucesionesDeadlineIso) : null;

  return (
    <div className="space-y-6">
      {/* 1. Trabajo / Subsidio / Pensión */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-sky-500" />
            Trabajo, Subsidio o Pensión (Base General)
          </h2>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            Neto reducido (0025): {formatEur(report.workNetReducedEur)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ingresos brutos anuales (€)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.workGrossIncomeEur || ''}
              onChange={(e) =>
                onUpdateProfile({ ...profile, workGrossIncomeEur: parseNum(e.target.value) })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Gastos deducibles (2.000 € + SS)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.workDeductibleExpensesEur}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  workDeductibleExpensesEur: parseNum(e.target.value),
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Retenciones IRPF soportadas (€)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.workWithholdingEur || ''}
              onChange={(e) =>
                onUpdateProfile({ ...profile, workWithholdingEur: parseNum(e.target.value) })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ingresos 2º pagador (€ · aviso Art. 96)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.secondPayerIncomeEur || ''}
              onChange={(e) =>
                onUpdateProfile({ ...profile, secondPayerIncomeEur: parseNum(e.target.value) })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Comunidad Autónoma
            </span>
            <select
              value={profile.ccaa}
              onChange={(e) =>
                onUpdateProfile({ ...profile, ccaa: e.target.value as ComunidadAutonoma })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {CCAA_LIST.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ejercicio Fiscal
            </span>
            <select
              value={profile.fiscalYear}
              onChange={(e) =>
                onUpdateProfile({ ...profile, fiscalYear: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            >
              {[2023, 2024, 2025, 2026, 2027].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* 2. Padres, Edad, Discapacidad, Dependencia y Cuidados */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HeartHandshake className="w-5 h-5 text-emerald-500" />
            Padres, Edad, Discapacidad, Dependencia y Donativos
          </h2>
          <span className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
            Mínimo personal total: {formatEur(report.minimoPersonalTotalEur)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Edad del titular (años)
              </span>
              <input
                type="number"
                min="18"
                max="115"
                value={profile.familyCare.age}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    familyCare: { ...profile.familyCare, age: Math.floor(parseNum(e.target.value)) },
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <div
              className={`text-[11px] font-semibold ${
                age >= 65
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              {ageBonusLabel}
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Grado de discapacidad acreditado
            </span>
            <select
              value={profile.familyCare.disabilityLevel}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: {
                    ...profile.familyCare,
                    disabilityLevel: e.target.value as FiscalProfile['familyCare']['disabilityLevel'],
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="Ninguna">Ninguna</option>
              <option value="33-64%">33% – 64% (+3.000 € mínimo)</option>
              <option value=">=65%">≥ 65% (+9.000 € mínimo)</option>
            </select>
          </label>

          <label className="flex items-center gap-2.5 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={profile.familyCare.needsThirdPartyHelp}
              disabled={profile.familyCare.disabilityLevel === 'Ninguna'}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: { ...profile.familyCare, needsThirdPartyHelp: e.target.checked },
                })
              }
              className="w-4 h-4 rounded accent-emerald-600"
            />
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Necesita ayuda tercera persona / movilidad reducida (+3.000 €)
            </span>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ayudas Ley de Dependencia / PECEF (€ · exentas Art. 7)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.familyCare.dependencyBenefitExemptEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: {
                    ...profile.familyCare,
                    dependencyBenefitExemptEur: parseNum(e.target.value),
                  },
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ascendientes ≥65 a cargo (+1.150 € c/u)
            </span>
            <input
              type="number"
              min="0"
              max="6"
              value={profile.familyCare.ascendantsOver65Count}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: {
                    ...profile.familyCare,
                    ascendantsOver65Count: Math.floor(parseNum(e.target.value)),
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ascendientes ≥75 a cargo (+1.400 € extra c/u)
            </span>
            <input
              type="number"
              min="0"
              max="6"
              value={profile.familyCare.ascendantsOver75Count}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: {
                    ...profile.familyCare,
                    ascendantsOver75Count: Math.floor(parseNum(e.target.value)),
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Ascendientes con discapacidad a cargo (1.200 €/año Art. 81 bis)
            </span>
            <input
              type="number"
              min="0"
              max="6"
              value={profile.familyCare.ascendantDisabilityDeductionCount}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: {
                    ...profile.familyCare,
                    ascendantDisabilityDeductionCount: Math.floor(parseNum(e.target.value)),
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Donativos a ONGs (€ · 80% hasta 250 €, 40% resto)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.familyCare.donationsEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  familyCare: { ...profile.familyCare, donationsEur: parseNum(e.target.value) },
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3 flex flex-col justify-center">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Deducciones familiares y donativos
            </div>
            <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
              Donativos: {formatEur(report.deduccionDonativosEur)} · Art. 81 bis:{' '}
              {formatEur(report.deduccionAscendienteDiscapacidadEur)}
            </div>
          </div>
        </div>
      </section>

      {/* 2B. Viudedad, Fallecimiento en el Ejercicio y Herencia */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Scale className="w-5 h-5 text-indigo-500" />
              Viudedad, Fallecimiento en el Ejercicio y Herencia
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pensión de viudedad, deducción autonómica de Cataluña, casilla 0067 (fallecidos) y control informativo de herencias.
            </p>
          </div>
          {isCatalunyaWidowedWindow && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Deducción Cataluña viudedad: {formatEur(report.deduccionViudedadCatalunyaEur)}
              {report.deduccionViudedadCatalunyaEur < theoreticalWidowDeduction
                ? ` (tope cuota · tarifa ${theoreticalWidowDeduction} €)`
                : ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Pensión de viudedad anual */}
          <div className="space-y-1">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Pensión de viudedad anual (€)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={profile.familyCare.widowPensionAnnualEur || ''}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    familyCare: {
                      ...profile.familyCare,
                      widowPensionAnnualEur: parseNum(e.target.value),
                    },
                  })
                }
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Se suma a rendimientos del trabajo. Jubilación + viudedad del INSS = <strong>1 solo pagador</strong>.
            </p>
          </div>

          {/* Año de viudedad + descendientes */}
          <div className="space-y-2">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Año en que quedó viudo/a (ej. 2026)
              </span>
              <input
                type="number"
                min="1950"
                max="2100"
                value={widowedYearVal ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const parsed = raw === '' ? null : Math.floor(parseNum(raw));
                  onUpdateProfile({
                    ...profile,
                    familyCare: {
                      ...profile.familyCare,
                      widowedYear: parsed && parsed > 0 ? parsed : null,
                    },
                  });
                }}
                placeholder="Ej. 2026"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(profile.familyCare.widowedWithDependents)}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    familyCare: {
                      ...profile.familyCare,
                      widowedWithDependents: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 rounded accent-emerald-600"
              />
              <span>Con descendientes a cargo (300 € en vez de 150 €)</span>
            </label>
            {widowedYearVal && (
              <div className="text-[11px] leading-snug">
                {isCatalunyaWidowedWindow ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    ✓ Aplica en Cataluña ({widowedYearVal}–{widowedYearVal + 2}):{' '}
                    {formatEur(theoreticalWidowDeduction)}
                  </span>
                ) : profile.ccaa !== 'Cataluña' ? (
                  <span className="text-slate-500 dark:text-slate-400">
                    Deducción autonómica exclusiva de Cataluña (CCAA actual: {profile.ccaa}).
                  </span>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    Fuera de ventana (aplica en {widowedYearVal}, {widowedYearVal + 1} y {widowedYearVal + 2}).
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Fecha de fallecimiento (Casilla 0067) */}
          <div className="space-y-1">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Fecha de fallecimiento (Casilla 0067)
              </span>
              <input
                type="date"
                value={deceasedDateVal}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    familyCare: {
                      ...profile.familyCare,
                      deceasedDateInYear: e.target.value || undefined,
                    },
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Solo si este perfil corresponde a una persona fallecida en el ejercicio.
            </p>
          </div>

          {/* Herencia recibida (€ · Exento en IRPF) */}
          <div className="space-y-1">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Herencia recibida en el año (€ · Exento IRPF)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={profile.familyCare.inheritanceReceivedValueEur || ''}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    familyCare: {
                      ...profile.familyCare,
                      inheritanceReceivedValueEur: parseNum(e.target.value),
                    },
                  })
                }
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Informativo: <strong>0,00 €</strong> en IRPF (tributa por Sucesiones).
            </p>
          </div>
        </div>

        {/* Aviso automático si hay fecha de fallecimiento */}
        {deceasedDateVal && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  Fallecimiento registrado el {formatEsDate(deceasedDateVal)} (Casilla 0067)
                </div>
                <p className="leading-relaxed">
                  El periodo impositivo termina en esa fecha y la tributación es{' '}
                  <strong>individual obligatoria</strong>. Los{' '}
                  <strong>mínimos personales y por edad ({formatEur(report.minimoPersonalTotalEur)}) se aplican ENTEROS</strong>{' '}
                  (no se prorratean por días).
                  {sucesionesDeadlineEs && (
                    <>
                      {' '}
                      Plazo legal de 6 meses para liquidar el Impuesto de Sucesiones:{' '}
                      <strong className="font-mono">{sucesionesDeadlineEs}</strong>.
                    </>
                  )}
                </p>
              </div>
            </div>

            {report.resultadoDeclaracionEur < 0 && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Devolución para herederos ({formatEur(Math.abs(report.resultadoDeclaracionEur))}):</strong>{' '}
                  Al salir a devolver, los herederos pueden solicitar el cobro presentando el{' '}
                  <strong>Modelo H-100</strong> ante la AEAT.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Nota práctica sobre Sucesiones, Art. 33.3.b y legítima */}
        <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
          <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Herencias y Sucesiones (Cataluña):</strong> Lo recibido en herencia tributa{' '}
            <strong>0,00 € en IRPF</strong> (va por Impuesto de Sucesiones, con bonificación del{' '}
            <strong>99% para el cónyuge</strong> en Cataluña). La{' '}
            <em>&ldquo;plusvalía del muerto&rdquo;</em> está exenta en el IRPF del fallecido (
            <strong>Art. 33.3.b LIRPF</strong>) y la <strong>renuncia pura y simple a la legítima</strong>{' '}
            en Cataluña no genera IRPF ni tributa como donación.
          </p>
        </div>
      </section>

      {/* 3. Rentas Vitalicias (Art. 25.3 LIRPF) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Umbrella className="w-5 h-5 text-violet-500" />
              Rentas Vitalicias (Art. 25.3 LIRPF)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Solo tributa un porcentaje reducido según edad de constitución (ej. 8% si ≥70 años → 92% exento).
            </p>
          </div>
          <span className="text-xs font-mono text-violet-600 dark:text-violet-300">
            Tributable: {formatEur(report.rentasVitaliciasTaxableEur)} · Exento:{' '}
            {formatEur(report.rentasVitaliciasExemptEur)}
          </span>
        </div>

        <form onSubmit={handleAddRentaVitalicia} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Entidad *</span>
            <input
              type="text"
              placeholder="Ej. CaixaBank / Mapfre"
              value={rvEntity}
              onChange={(e) => setRvEntity(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Edad constitución
            </span>
            <input
              type="number"
              min="18"
              max="105"
              value={rvAge}
              onChange={(e) => setRvAge(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Importe anual bruto € *
            </span>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="6000"
              value={rvAnnual}
              onChange={(e) => setRvAnnual(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Retención €</span>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="0"
              value={rvWithholding}
              onChange={(e) => setRvWithholding(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs sm:text-sm font-semibold transition"
          >
            <Plus className="w-4 h-4" />
            Añadir ({formatPct(previewRvPct)} trib.)
          </button>

          <label className="sm:col-span-2 lg:col-span-5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={rvExemptOver65}
              onChange={(e) => setRvExemptOver65(e.target.checked)}
              className="w-4 h-4 rounded accent-violet-600"
            />
            Exenta por reinversión de mayores de 65 años (hasta 240.000 € · Art. 38.3 LIRPF) — tributa al 0%
          </label>
        </form>

        {profile.rentasVitalicias.length > 0 && (
          <div className="space-y-2">
            {profile.rentasVitalicias.map((rv) => {
              const pct = rv.isReinvestmentOver65 ? 0 : getRentaVitaliciaTaxablePct(rv.ageAtStart);
              const taxable = rv.annualGrossEur * pct;
              return (
                <div
                  key={rv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{rv.entity}</span>
                    <span className="ml-2 px-2 py-0.5 rounded-full font-mono font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300">
                      {rv.isReinvestmentOver65 ? 'Exenta >65 (0%)' : `Edad ${rv.ageAtStart} → ${formatPct(pct)}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 font-mono">
                    <span>Bruto: {formatEur(rv.annualGrossEur)}</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      Tributa: {formatEur(taxable)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProfile({
                          ...profile,
                          rentasVitalicias: profile.rentasVitalicias.filter((x) => x.id !== rv.id),
                        })
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Planes de Pensiones */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PiggyBank className="w-5 h-5 text-amber-500" />
              Planes de Pensiones (Aportaciones y Rescates)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Comprueba al instante tu ahorro fiscal real en € antes de aportar.
            </p>
          </div>

          <div
            className={`px-3.5 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-2 ${
              report.pensionPlanRealSavingsEur > 0
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : hasPensionContrib
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Ahorro fiscal real: {formatEur(report.pensionPlanRealSavingsEur)}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Aportación individual (máx. 1.500 €)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.pensionPlan.individualContributionEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  pensionPlan: {
                    ...profile.pensionPlan,
                    individualContributionEur: parseNum(e.target.value),
                  },
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Plan de empleo (máx. 8.500 €)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.pensionPlan.employerContributionEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  pensionPlan: {
                    ...profile.pensionPlan,
                    employerContributionEur: parseNum(e.target.value),
                  },
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Rescate en capital (€)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.pensionPlan.rescateCapitalEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  pensionPlan: {
                    ...profile.pensionPlan,
                    rescateCapitalEur: parseNum(e.target.value),
                  },
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Rescate en renta anual (€)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.pensionPlan.rescateRentaAnualEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  pensionPlan: {
                    ...profile.pensionPlan,
                    rescateRentaAnualEur: parseNum(e.target.value),
                  },
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={profile.pensionPlan.rescatePre2007Eligible}
            onChange={(e) =>
              onUpdateProfile({
                ...profile,
                pensionPlan: {
                  ...profile.pensionPlan,
                  rescatePre2007Eligible: e.target.checked,
                },
              })
            }
            className="w-4 h-4 rounded accent-amber-600"
          />
          Aplicar reducción transitoria del 40% al rescate en capital por aportaciones anteriores a 2007 (DT 12ª LIRPF)
        </label>

        {hasPensionContrib && report.pensionPlanRealSavingsEur <= 0 && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
            ⚠️ Con tu nivel actual de Base General y mínimo personal, esta aportación te ahorra{' '}
            <strong>0,00 €</strong> en IRPF este año y dejará el dinero ilíquido. Valora si te compensa.
          </div>
        )}
      </section>

      {/* 5. Inmuebles y Patrimonio Extranjero (720/721) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-sky-500" />
              Inmuebles
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Imputación / Alquiler neto: {formatEur(report.realEstateImputedAndRentNetEur)}
            </span>
          </div>

          <form onSubmit={handleAddRealEstate} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Nombre / Ref *</span>
              <input
                type="text"
                placeholder="Ej. Piso playa"
                value={reLabel}
                onChange={(e) => setReLabel(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Uso</span>
              <select
                value={reUsage}
                onChange={(e) => setReUsage(e.target.value as RealEstateItem['usage'])}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="Habitual">Vivienda Habitual (0 €)</option>
                <option value="Segunda Vivienda">Segunda Vivienda (imputación)</option>
                <option value="Alquilada">Alquilada</option>
              </select>
            </label>
            {reUsage === 'Segunda Vivienda' && (
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Valor catastral €
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={reCadastral}
                  onChange={(e) => setReCadastral(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
            )}
            {reUsage === 'Alquilada' && (
              <>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Alquiler bruto/año €
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={reRentGross}
                    onChange={(e) => setReRentGross(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Gastos deducibles €
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={reExpenses}
                    onChange={(e) => setReExpenses(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                  />
                </label>
              </>
            )}

            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
              {reUsage === 'Segunda Vivienda' && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={reRevised}
                    onChange={(e) => setReRevised(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  Valor catastral revisado (1,1% en vez de 2%)
                </label>
              )}
              {reUsage === 'Alquilada' && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={reHabitualReduction}
                    onChange={(e) => setReHabitualReduction(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  Alquiler vivienda habitual inquilino (reducción 50%)
                </label>
              )}
              <button
                type="submit"
                className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition"
              >
                <Plus className="w-4 h-4" />
                Añadir inmueble
              </button>
            </div>
          </form>

          {profile.realEstate.length > 0 && (
            <div className="space-y-2">
              {profile.realEstate.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{item.label}</span>
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                      {item.usage}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono">
                    {item.usage === 'Segunda Vivienda' && (
                      <span>
                        Catastral: {formatEur(item.cadastralValueEur)} ({item.cadastralRevised ? '1,1%' : '2%'})
                      </span>
                    )}
                    {item.usage === 'Alquilada' && (
                      <span>
                        Alquiler: {formatEur(item.annualRentGrossEur)} - {formatEur(item.deductibleExpensesEur)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProfile({
                          ...profile,
                          realEstate: profile.realEstate.filter((x) => x.id !== item.id),
                        })
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Patrimonio en el Extranjero */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Globe className="w-5 h-5 text-rose-500" />
            Patrimonio Extranjero
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Control automático de alertas informativas Modelo 720 y Modelo 721 (&gt;50.000 €).
          </p>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Valores/Cuentas en extranjero (€ · Modelo 720)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.foreignSecuritiesValueEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  foreignSecuritiesValueEur: parseNum(e.target.value),
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Cripto en exchanges extranjeros (€ · Modelo 721)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              value={profile.foreignCryptoValueEur || ''}
              onChange={(e) =>
                onUpdateProfile({
                  ...profile,
                  foreignCryptoValueEur: parseNum(e.target.value),
                })
              }
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
            />
          </label>
        </section>
      </div>
    </div>
  );
};
