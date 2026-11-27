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
  RealEstatePropertyType,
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
  const [rePropertyType, setRePropertyType] = useState<RealEstatePropertyType>('Vivienda Habitual');
  const [reOwnershipPct, setReOwnershipPct] = useState('100');
  const [reDaysInYear, setReDaysInYear] = useState('365');
  const [reCadastral, setReCadastral] = useState('');
  const [reRevised, setReRevised] = useState(true);
  const [reRentGross, setReRentGross] = useState('');
  const [reExpenses, setReExpenses] = useState('');
  const [reRentalReductionPct, setReRentalReductionPct] = useState<0 | 50 | 60 | 70 | 90>(50);
  const [reMortgagePre2013, setReMortgagePre2013] = useState('');

  const previewRvPct = getRentaVitaliciaTaxablePct(Number(rvAge) || 70);
  const previewMortgageDeductionEur = Math.min(parseNum(reMortgagePre2013), 9040) * 0.15;

  const isImputedType =
    rePropertyType === 'Segunda Vivienda' ||
    rePropertyType === 'Parking / Garaje Independiente';
  const isRentedType =
    rePropertyType === 'Vivienda Alquilada' ||
    rePropertyType === 'Parking / Local Alquilado';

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

    const usage: RealEstateItem['usage'] =
      rePropertyType === 'Vivienda Habitual' || rePropertyType === 'Parking anexo Habitual'
        ? 'Habitual'
        : isImputedType
          ? 'Segunda Vivienda'
          : 'Alquilada';

    const ownershipPct = Math.min(100, Math.max(1, parseNum(reOwnershipPct) || 100));
    const daysInYear = Math.min(366, Math.max(1, Math.floor(parseNum(reDaysInYear) || 365)));
    const effectiveReductionPct: 0 | 50 | 60 | 70 | 90 =
      rePropertyType === 'Vivienda Alquilada' ? reRentalReductionPct : 0;

    const item: RealEstateItem = {
      id: createId('re'),
      label: reLabel.trim(),
      usage,
      propertyType: rePropertyType,
      ownershipPct,
      daysInYear,
      cadastralValueEur: isImputedType ? parseNum(reCadastral) : 0,
      cadastralRevised: reRevised,
      annualRentGrossEur: isRentedType ? parseNum(reRentGross) : 0,
      deductibleExpensesEur: isRentedType ? parseNum(reExpenses) : 0,
      isHabitualTenantReduction: effectiveReductionPct > 0,
      rentalReductionPct: effectiveReductionPct,
      mortgagePre2013PaidEur:
        rePropertyType === 'Vivienda Habitual' ? parseNum(reMortgagePre2013) : 0,
    };

    onUpdateProfile({
      ...profile,
      realEstate: [...profile.realEstate, item],
    });
    setReLabel('');
    setReOwnershipPct('100');
    setReDaysInYear('365');
    setReCadastral('');
    setReRentGross('');
    setReExpenses('');
    setReMortgagePre2013('');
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
        <div className="flex flex-wrap items-center justify-between gap-2">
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

          <div className="sm:col-span-2 lg:col-span-3 pt-1">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/40 p-3">
              <label className="block flex-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Modalidad de Tributación (Art. 84 LIRPF)
                </span>
                <select
                  value={profile.jointFilingMode ?? 'individual'}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      jointFilingMode: e.target.value as NonNullable<
                        FiscalProfile['jointFilingMode']
                      >,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="individual">Individual</option>
                  <option value="conjunta_matrimonio">Conjunta Matrimonio (-3.400 €)</option>
                  <option value="conjunta_monoparental">Conjunta Monoparental (-2.150 €)</option>
                </select>
              </label>
              {report.reduccionConjuntaEur > 0 && (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-bold shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Reducción conjunta: -{formatEur(report.reduccionConjuntaEur)}
                </span>
              )}
            </div>
          </div>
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
              Cónyuge o ascendiente con discapacidad a cargo (Art. 81 bis · 100 €/mes)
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

          {profile.familyCare.ascendantDisabilityDeductionCount > 0 && (
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Fecha fallecimiento del cónyuge/ascendiente (opcional · prorratea meses automático)
              </span>
              <input
                type="date"
                value={profile.familyCare.spouseDisabilityDateOfDeath || ''}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    familyCare: {
                      ...profile.familyCare,
                      spouseDisabilityDateOfDeath: e.target.value || undefined,
                    },
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                Ej.: 14/07/2026 calcula automáticamente 7 meses × 100 € = 700 € en 2026 (y 0 € en 2027).
              </span>
            </label>
          )}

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
            Constituida por reinversión de mayores de 65 años (hasta 240.000 € · Art. 38.3 LIRPF — exenta la ganancia reinvertida; los cobros tributan según edad)
          </label>
        </form>

        {(profile.rentasVitalicias ?? []).length > 0 && (
          <div className="space-y-2">
            {(profile.rentasVitalicias ?? []).map((rv) => {
              const pct = getRentaVitaliciaTaxablePct(rv.ageAtStart);
              const taxable = rv.annualGrossEur * pct;
              return (
                <div
                  key={rv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{rv.entity}</span>
                    <span className="ml-2 px-2 py-0.5 rounded-full font-mono font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300">
                      {`Edad ${rv.ageAtStart} → ${formatPct(pct)}${rv.isReinvestmentOver65 ? ' · Art. 38.3' : ''}`}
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

      {/* 5. Inmuebles, Viviendas, Parkings + Doble Imposición (0588) + Patrimonio Extranjero */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-sky-500" />
                Inmuebles, Viviendas y Parkings
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Vivienda habitual (hipoteca pre-2013), parkings anexos o independientes, segundas residencias y alquileres.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Imputación / Alquiler neto: {formatEur(report.realEstateImputedAndRentNetEur)}
              </span>
              {report.deduccionViviendaPre2013Eur > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Hipoteca pre-2013: -{formatEur(report.deduccionViviendaPre2013Eur)}
                </span>
              )}
            </div>
          </div>

          <form onSubmit={handleAddRealEstate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <label className="block sm:col-span-2 lg:col-span-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Nombre / Ref *</span>
              <input
                type="text"
                placeholder="Ej. Piso habitual / Parking C/ Mayor"
                value={reLabel}
                onChange={(e) => setReLabel(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block sm:col-span-2 lg:col-span-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Tipo de inmueble</span>
              <select
                value={rePropertyType}
                onChange={(e) => setRePropertyType(e.target.value as RealEstatePropertyType)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="Vivienda Habitual">Vivienda Habitual (0 € · hipoteca pre-2013)</option>
                <option value="Parking anexo Habitual">Parking anexo Habitual (exento 0 €)</option>
                <option value="Parking / Garaje Independiente">Parking / Garaje Independiente (imputación)</option>
                <option value="Segunda Vivienda">Segunda Vivienda (imputación)</option>
                <option value="Vivienda Alquilada">Vivienda Alquilada</option>
                <option value="Parking / Local Alquilado">Parking / Local Alquilado (0% red.)</option>
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">% propiedad</span>
              <input
                type="number"
                step="any"
                min="1"
                max="100"
                value={reOwnershipPct}
                onChange={(e) => setReOwnershipPct(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Días en el año</span>
              <input
                type="number"
                min="1"
                max="366"
                value={reDaysInYear}
                onChange={(e) => setReDaysInYear(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>

            {rePropertyType === 'Vivienda Habitual' && (
              <div className="sm:col-span-2 space-y-1">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Hipoteca pagada pre-2013 (€)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0"
                    value={reMortgagePre2013}
                    onChange={(e) => setReMortgagePre2013(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                  />
                </label>
                {parseNum(reMortgagePre2013) > 0 && (
                  <div className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    ✓ Deducción 15% (máx. 1.356 €): {formatEur(previewMortgageDeductionEur)}
                  </div>
                )}
              </div>
            )}

            {isImputedType && (
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Valor catastral (€)
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="60000"
                  value={reCadastral}
                  onChange={(e) => setReCadastral(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
            )}

            {isRentedType && (
              <>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Alquiler bruto/año (€)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="9600"
                    value={reRentGross}
                    onChange={(e) => setReRentGross(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Gastos deducibles (€)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="1800"
                    value={reExpenses}
                    onChange={(e) => setReExpenses(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                  />
                </label>
              </>
            )}

            {rePropertyType === 'Vivienda Alquilada' && (
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Reducción alquiler vivienda habitual
                </span>
                <select
                  value={reRentalReductionPct}
                  onChange={(e) =>
                    setReRentalReductionPct(
                      Number(e.target.value) as 0 | 50 | 60 | 70 | 90
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value={50}>50% (General Ley de Vivienda)</option>
                  <option value={60}>60% (Contrato pre-26/05/2023)</option>
                  <option value={70}>70% (Zona tensionada / joven 18–35)</option>
                  <option value={90}>90% (Zona tensionada con rebaja ≥5%)</option>
                  <option value={0}>0% (Sin reducción / temporada)</option>
                </select>
              </label>
            )}

            <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-2 pt-1">
              {isImputedType && (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reRevised}
                    onChange={(e) => setReRevised(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  Valor catastral revisado (1,1% en vez de 2%)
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
              {profile.realEstate.map((item) => {
                const displayType = item.propertyType ?? item.usage;
                const ownership = item.ownershipPct ?? 100;
                const days = item.daysInYear ?? 365;
                const redPct =
                  typeof item.rentalReductionPct === 'number'
                    ? item.rentalReductionPct
                    : item.isHabitualTenantReduction
                      ? 50
                      : 0;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900 dark:text-white">{item.label}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                        {displayType}
                      </span>
                      {(ownership !== 100 || days !== 365) && (
                        <span className="px-2 py-0.5 rounded-full font-mono bg-sky-500/10 text-sky-700 dark:text-sky-300">
                          {ownership}% · {days}d
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono">
                      {(displayType === 'Segunda Vivienda' ||
                        displayType === 'Parking / Garaje Independiente') && (
                        <span>
                          Catastral: {formatEur(item.cadastralValueEur)} ({item.cadastralRevised ? '1,1%' : '2%'})
                        </span>
                      )}
                      {(displayType === 'Vivienda Alquilada' ||
                        displayType === 'Parking / Local Alquilado' ||
                        item.usage === 'Alquilada') && (
                        <span>
                          Alquiler: {formatEur(item.annualRentGrossEur)} - {formatEur(item.deductibleExpensesEur)}
                          {displayType === 'Vivienda Alquilada' && redPct > 0 ? ` (-${redPct}%)` : ''}
                        </span>
                      )}
                      {(item.mortgagePre2013PaidEur ?? 0) > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          Hipoteca pre-2013: {formatEur(item.mortgagePre2013PaidEur ?? 0)}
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
                );
              })}
            </div>
          )}

          {/* Alquiler pagado como inquilino (Deducción Cataluña) */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <label className="block flex-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Alquiler pagado como inquilino (€ · vivienda habitual)
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={profile.tenantRentPaidEur || ''}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      tenantRentPaidEur: parseNum(e.target.value),
                    })
                  }
                  placeholder="0"
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>

              {report.deduccionAlquilerCatalunyaEur > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-bold shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  Deducción Cataluña alquiler: {formatEur(report.deduccionAlquilerCatalunyaEur)}
                </span>
              ) : (profile.tenantRentPaidEur ?? 0) > 0 ? (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 sm:max-w-xs leading-snug">
                  {profile.ccaa === 'Cataluña'
                    ? 'No aplica deducción autonómica Cataluña con los límites actuales de renta/edad/situación.'
                    : `Deducción autonómica de alquiler disponible en Cataluña (CCAA actual: ${profile.ccaa}).`}
                </span>
              ) : null}
            </div>
          </div>
        </section>

        {/* Columna derecha: Doble Imposición Internacional (0588) + Patrimonio Extranjero (720/721) */}
        <div className="space-y-5">
          {/* Doble Imposición Internacional (Casilla 0588) */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Scale className="w-5 h-5 text-emerald-500 shrink-0" />
                  Doble Imposición Internacional
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Casilla 0588 · Dividendos USA / Extranjeros (ej. 15% retenido en origen en DEGIRO o IBKR).
                </p>
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Dividendos extranjeros brutos (€)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={profile.foreignDividendsGrossEur || ''}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    foreignDividendsGrossEur: parseNum(e.target.value),
                  })
                }
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Impuesto pagado en origen (€)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={profile.foreignTaxPaidEur || ''}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    foreignTaxPaidEur: parseNum(e.target.value),
                  })
                }
                placeholder="0"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>

            <div
              className={`rounded-xl border px-3 py-2.5 flex items-center justify-between text-xs font-mono ${
                report.deduccionDobleImposicion0588Eur > 0
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400'
              }`}
            >
              <span>Deducción Casilla 0588:</span>
              <span>{formatEur(report.deduccionDobleImposicion0588Eur)}</span>
            </div>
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
    </div>
  );
};
