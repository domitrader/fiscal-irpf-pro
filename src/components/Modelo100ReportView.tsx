import React from 'react';
import { AlertTriangle, CheckCircle2, Download, FileCheck2, History, Printer } from 'lucide-react';
import type { FiscalProfile, FullIrpfReport } from '../types/fiscal';
import { addMonthsUtc, formatEsDate } from '../engine/irpfSpainEngine';
import { exportModelo100Csv } from '../parsers/universalParsers';
import { downloadTextFile, formatEur, formatQty } from '../utils/format';

interface Modelo100ReportViewProps {
  profile: FiscalProfile;
  report: FullIrpfReport;
}

interface CasillaRow {
  section: string;
  casilla: string;
  concept: string;
  amount: number;
  displayValue?: string;
  highlight?: 'result' | 'subtotal';
  showSign?: boolean;
}

export const Modelo100ReportView: React.FC<Modelo100ReportViewProps> = ({
  profile,
  report,
}) => {
  const deceasedDateRaw = (profile.familyCare?.deceasedDateInYear || '').trim();
  const deceasedDateEs = deceasedDateRaw ? formatEsDate(deceasedDateRaw) : null;
  const sucesionesDeadlineIso = deceasedDateRaw ? addMonthsUtc(deceasedDateRaw, 6) : null;
  const sucesionesDeadlineEs = sucesionesDeadlineIso ? formatEsDate(sucesionesDeadlineIso) : null;

  const rows: CasillaRow[] = [
    ...(deceasedDateEs
      ? [
          {
            section: 'Datos Personales',
            casilla: '0067',
            concept:
              'Fecha de fallecimiento en el ejercicio (tributación individual obligatoria · mínimos personales enteros)',
            amount: 0,
            displayValue: deceasedDateEs,
          } satisfies CasillaRow,
        ]
      : []),
    {
      section: 'Base General',
      casilla: '0003',
      concept: 'Rendimientos íntegros del trabajo / pensiones / rescates',
      amount: report.workGrossTotalEur,
    },
    {
      section: 'Base General',
      casilla: '0023',
      concept: 'Reducción rendimientos del trabajo (Art. 20 LIRPF)',
      amount: -report.art20ReductionEur,
    },
    {
      section: 'Base General',
      casilla: '0025',
      concept: 'Rendimiento neto reducido del trabajo',
      amount: report.workNetReducedEur,
      highlight: 'subtotal',
    },
    {
      section: 'Base General',
      casilla: '0060–0155',
      concept: 'Imputación de rentas y rendimientos netos de inmuebles',
      amount: report.realEstateImputedAndRentNetEur,
    },
    ...(report.reduccionConjuntaEur > 0
      ? [
          {
            section: 'Base General',
            casilla: '0461',
            concept: `Reducción por tributación conjunta (${
              profile.jointFilingMode === 'conjunta_monoparental'
                ? 'Monoparental'
                : 'Matrimonio'
            })`,
            amount: -report.reduccionConjuntaEur,
          } satisfies CasillaRow,
        ]
      : []),
    {
      section: 'Base General',
      casilla: '0465',
      concept: 'Reducción por aportaciones a Planes de Pensiones',
      amount: -report.pensionPlanReductionEur,
    },
    {
      section: 'Base General',
      casilla: '0500',
      concept: 'Base liquidable general',
      amount: report.baseLiquidableGeneralEur,
      highlight: 'subtotal',
    },
    {
      section: 'Base del Ahorro',
      casilla: '0041',
      concept: 'Rendimiento neto del capital mobiliario (Intereses + Rentas Vitalicias)',
      amount: report.capitalMobiliarioNetEur,
    },
    {
      section: 'Base del Ahorro',
      casilla: '0326–0338',
      concept: 'Saldo neto computable Acciones, ETFs y Fondos (FIFO)',
      amount: report.fifo.stocksNetComputableEur,
      showSign: true,
    },
    {
      section: 'Base del Ahorro',
      casilla: '1800–1814',
      concept: 'Saldo neto Criptomonedas (FIFO Global)',
      amount: report.fifo.cryptoNetEur,
      showSign: true,
    },
    {
      section: 'Base del Ahorro',
      casilla: '0431 / 0445',
      concept: 'Compensación pérdidas 4 años y cruzada 25% RCM',
      amount: -(report.carryforwardAppliedEur + report.crossCompensation25Eur),
    },
    {
      section: 'Base del Ahorro',
      casilla: '0460',
      concept: 'Base imponible / liquidable del ahorro',
      amount: report.baseImponibleAhorroEur,
      highlight: 'subtotal',
    },
    {
      section: 'Mínimos Personales',
      casilla: '0521 / 0522',
      concept: `Mínimo personal y familiar aplicado (General: ${formatEur(report.minimoAppliedGeneralEur)} · Ahorro: ${formatEur(report.minimoAppliedAhorroEur)})`,
      amount: report.minimoPersonalTotalEur,
    },
    {
      section: 'Liquidación',
      casilla: '0545 / 0546',
      concept: `Cuota íntegra total (General: ${formatEur(report.cuotaIntegraGeneralEur)} · Ahorro: ${formatEur(report.cuotaIntegraAhorroEur)})`,
      amount: report.cuotaIntegraTotalEur,
    },
    {
      section: 'Liquidación',
      casilla: '0723 / 0648',
      concept: 'Deducciones (Donativos ONG + Ascendiente discapacidad Art. 81 bis)',
      amount: -(report.deduccionDonativosEur + report.deduccionAscendienteDiscapacidadEur),
    },
    ...(report.deduccionViviendaPre2013Eur > 0
      ? [
          {
            section: 'Liquidación',
            casilla: '0547 / 0548',
            concept: 'Deducción por inversión en vivienda habitual (compra pre-2013 · 15%)',
            amount: -report.deduccionViviendaPre2013Eur,
          } satisfies CasillaRow,
        ]
      : []),
    ...(report.deduccionViudedadCatalunyaEur > 0
      ? [
          {
            section: 'Liquidación',
            casilla: 'Aut. CAT',
            concept: `Deducción autonómica Cataluña por viudedad (${
              profile.familyCare?.widowedWithDependents
                ? 'con descendientes a cargo'
                : 'tarifa general'
            })`,
            amount: -report.deduccionViudedadCatalunyaEur,
          } satisfies CasillaRow,
        ]
      : []),
    ...(report.deduccionAlquilerCatalunyaEur > 0
      ? [
          {
            section: 'Liquidación',
            casilla: 'Aut. CAT',
            concept: 'Deducción alquiler vivienda habitual Cataluña',
            amount: -report.deduccionAlquilerCatalunyaEur,
          } satisfies CasillaRow,
        ]
      : []),
    ...(report.deduccionDobleImposicion0588Eur > 0
      ? [
          {
            section: 'Liquidación',
            casilla: '0588',
            concept: 'Deducción por doble imposición internacional (dividendos extranjeros)',
            amount: -report.deduccionDobleImposicion0588Eur,
          } satisfies CasillaRow,
        ]
      : []),
    {
      section: 'Liquidación',
      casilla: '0609',
      concept: 'Retenciones y pagos a cuenta soportados',
      amount: -report.retencionesTotalesEur,
    },
    {
      section: 'Resultado Final',
      casilla: '0670',
      concept: 'RESULTADO ESTIMADO DE LA DECLARACIÓN (>0 a ingresar / <0 a devolver)',
      amount: report.resultadoDeclaracionEur,
      highlight: 'result',
      showSign: true,
    },
  ];

  const handleExportCsv = () => {
    const csv = exportModelo100Csv(report, profile);
    const safeName = profile.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase();
    downloadTextFile(
      `modelo100_${safeName}_${report.fiscalYear}.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
  };

  return (
    <div className="space-y-6">
      {/* Cabecera de acciones */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-emerald-500" />
            Informe Oficial Modelo 100 · IRPF {report.fiscalYear}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Perfil: <strong>{profile.name}</strong> ({profile.role}) · CCAA: {profile.ccaa}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold transition"
          >
            <Printer className="w-4 h-4" />
            🖨️ Imprimir / Guardar PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition"
          >
            <Download className="w-4 h-4" />
            📊 Exportar Excel (CSV)
          </button>
        </div>
      </section>

      {/* Tabla principal de casillas Modelo 100 */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left">
            <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[11px] uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 font-semibold">Sección</th>
                <th className="px-4 py-3 font-semibold">Casilla</th>
                <th className="px-4 py-3 font-semibold">Concepto AEAT</th>
                <th className="px-4 py-3 font-semibold text-right">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map((row, idx) => {
                const isResult = row.highlight === 'result';
                const isSubtotal = row.highlight === 'subtotal';
                return (
                  <tr
                    key={idx}
                    className={
                      isResult
                        ? 'bg-slate-900 text-white dark:bg-slate-800 font-bold'
                        : isSubtotal
                          ? 'bg-slate-50/90 dark:bg-slate-800/40 font-semibold'
                          : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/20'
                    }
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-xs opacity-80">
                      {row.section}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-md ${
                          isResult
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {row.casilla}
                      </span>
                    </td>
                    <td className="px-4 py-3">{row.concept}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono whitespace-nowrap ${
                        isResult
                          ? row.amount > 0
                            ? 'text-rose-400 text-base'
                            : 'text-emerald-400 text-base'
                          : row.amount < 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                      }`}
                    >
                      {row.displayValue ?? formatEur(row.amount, row.showSign)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Aviso Fallecimiento (Casilla 0067) y Modelo H-100 */}
      {deceasedDateEs && (
        <section
          className={`rounded-2xl border p-4 sm:p-5 space-y-2 text-xs sm:text-sm ${
            report.resultadoDeclaracionEur < 0
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
              : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {report.resultadoDeclaracionEur < 0 ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <h3 className="font-bold">
                {report.resultadoDeclaracionEur < 0
                  ? `Declaración de fallecido a devolver (${formatEur(Math.abs(report.resultadoDeclaracionEur))}) — Presentar Modelo H-100`
                  : `Declaración de fallecido (Casilla 0067: ${deceasedDateEs})`}
              </h3>
              <p className="text-xs leading-relaxed">
                Periodo impositivo cerrado el <strong>{deceasedDateEs}</strong> (tributación individual obligatoria,
                mínimos personales y por edad aplicados <strong>enteros</strong>).
                {sucesionesDeadlineEs && (
                  <>
                    {' '}
                    Plazo de 6 meses para Impuesto de Sucesiones:{' '}
                    <strong className="font-mono">{sucesionesDeadlineEs}</strong>.
                  </>
                )}
                {report.resultadoDeclaracionEur < 0 && (
                  <>
                    {' '}
                    Para cobrar la devolución, los herederos deben tramitar la solicitud mediante el{' '}
                    <strong>Modelo H-100</strong> en la Sede Electrónica de la AEAT (adjuntando certificado de
                    defunción, libro de familia, últimas voluntades y testamento o declaración de herederos).
                  </>
                )}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Desglose por ISIN / Activo listo para el gestor (SOLO vendidos en el ejercicio fiscal) */}
      {(() => {
        const soldAssetsYear = report.fifo.assets.filter((a) => a.salesCountYear > 0);
        return (
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Desglose FIFO {report.fiscalYear} para el Gestor ({soldAssetsYear.length}{' '}
                {soldAssetsYear.length === 1 ? 'valor vendido' : 'valores vendidos'} en {report.fiscalYear})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Solo se incluyen activos con ventas en {report.fiscalYear} (los únicos que deben declararse en las casillas 0326–0338 / 1800–1814).
              </p>
            </div>

            {soldAssetsYear.length === 0 ? (
              <div className="p-6 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Sin ventas de acciones, ETFs o criptomonedas en {report.fiscalYear}. No hay nada que declarar en transmisiones patrimoniales.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-3.5 py-2.5 font-semibold">ISIN / Ticker</th>
                      <th className="px-3.5 py-2.5 font-semibold">Activo</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Ventas</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Transmisión</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Adquisición</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Diferida 2M</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Neto Computable</th>
                      <th className="px-3.5 py-2.5 font-semibold text-right">Abierto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {soldAssetsYear.map((asset) => (
                      <tr key={`${asset.category}::${asset.isinOrSymbol}`}>
                        <td className="px-3.5 py-2.5 font-mono font-semibold">{asset.isinOrSymbol}</td>
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-white">{asset.name}</div>
                          <div className="text-[11px] text-slate-400">{asset.category}</div>
                        </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">{asset.salesCountYear}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      {formatEur(asset.proceedsYearEur)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      {formatEur(asset.costBasisSoldYearEur)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-amber-600 dark:text-amber-400">
                      {formatEur(asset.deferredLossesYearEur)}
                    </td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-mono font-bold ${
                        asset.realizedNetYearEur > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : asset.realizedNetYearEur < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : ''
                      }`}
                    >
                      {formatEur(asset.realizedNetYearEur, true)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono">
                      {formatQty(asset.openQty)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
          </section>
        );
      })()}

      {/* Historial de Rentas Importadas (pastRentas) - solo pantalla, no ensucia el PDF de este año */}
      <section className="space-y-3 no-print">
        <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <History className="w-4 h-4 text-sky-500" />
          Historial de Rentas Importadas ({(profile.pastRentas ?? []).length})
        </h3>

        {(profile.pastRentas ?? []).length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Aún no has importado PDFs de Rentas anteriores. Sube tus Modelo 100 (2021–2025) desde la pestaña{' '}
            <strong className="text-slate-800 dark:text-slate-200">Importar</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(profile.pastRentas ?? []).map((rec) => (
              <div
                key={rec.year}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                    IRPF {rec.year}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${
                      rec.resultadoEur > 0
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatEur(rec.resultadoEur, true)}
                  </span>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Trabajo bruto (0003)</span>
                    <span className="font-mono">{formatEur(rec.trabajoBrutoEur)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Capital mobiliario (0041)</span>
                    <span className="font-mono">{formatEur(rec.capitalMobiliarioEur)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Base Ahorro (0460)</span>
                    <span className="font-mono">{formatEur(rec.baseImponibleAhorroEur)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Retenciones (0609)</span>
                    <span className="font-mono">{formatEur(rec.retencionesEur)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 dark:text-amber-300 font-semibold pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span>Pérdidas pendientes futuro</span>
                    <span className="font-mono">{formatEur(rec.perdidasPendientesFuturoEur)}</span>
                  </div>
                </div>

                {rec.notes && (
                  <p className="text-[11px] text-slate-400 leading-snug">{rec.notes}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
