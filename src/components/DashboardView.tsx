import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileWarning,
  Globe,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { FiscalProfile, FullIrpfReport, OptimizationTip } from '../types/fiscal';
import { formatEur } from '../utils/format';

interface DashboardViewProps {
  profile: FiscalProfile;
  report: FullIrpfReport;
  onNavigate: (tab: 'dashboard' | 'import' | 'fifo' | 'family' | 'report') => void;
}

const TIP_STYLES: Record<
  OptimizationTip['severity'],
  { border: string; bg: string; iconBg: string; text: string; badge: string }
> = {
  success: {
    border: 'border-emerald-500/30',
    bg: 'bg-emerald-500/5 dark:bg-emerald-500/10',
    iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    text: 'text-emerald-800 dark:text-emerald-300',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  warning: {
    border: 'border-amber-500/30',
    bg: 'bg-amber-500/5 dark:bg-amber-500/10',
    iconBg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
    text: 'text-amber-800 dark:text-amber-300',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  danger: {
    border: 'border-rose-500/30',
    bg: 'bg-rose-500/5 dark:bg-rose-500/10',
    iconBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
    text: 'text-rose-800 dark:text-rose-300',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  info: {
    border: 'border-sky-500/30',
    bg: 'bg-sky-500/5 dark:bg-sky-500/10',
    iconBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    text: 'text-sky-800 dark:text-sky-300',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  report,
  onNavigate,
}) => {
  const isPayable = report.resultadoDeclaracionEur > 0.005;
  const isRefund = report.resultadoDeclaracionEur < -0.005;
  const deduccionesTotales =
    report.deduccionDonativosEur + report.deduccionAscendienteDiscapacidadEur;

  // Barra 1: Mínimo exento disponible en Base del Ahorro
  const minimoSobranteparaAhorro = Math.max(
    0,
    report.minimoPersonalTotalEur - report.minimoAppliedGeneralEur
  );
  const ahorroVsMinimoPct =
    minimoSobranteparaAhorro > 0
      ? Math.min(100, (report.baseLiquidableAhorroEur / minimoSobranteparaAhorro) * 100)
      : report.baseLiquidableAhorroEur > 0
        ? 100
        : 0;

  // Barra 2: Límite 6.500 € Art. 20 LIRPF (otras rentas: ahorro + inmuebles)
  const art20OtherIncomes = report.baseImponibleAhorroEur + report.realEstateImputedAndRentNetEur;
  const art20Pct = Math.min(100, (art20OtherIncomes / 6500) * 100);
  const art20EligibleByWork =
    report.workNetBeforeArt20Eur > 0 && report.workNetBeforeArt20Eur < 19747.5;

  const hasAnyData =
    profile.workGrossIncomeEur > 0 ||
    profile.transactions.length > 0 ||
    profile.bankInterests.length > 0 ||
    profile.rentasVitalicias.length > 0 ||
    profile.realEstate.length > 0;

  return (
    <div className="space-y-6">
      {/* Banner bienvenida si perfil vacío */}
      {!hasAnyData && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-sky-500/20 text-sky-600 dark:text-sky-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white text-sm sm:text-base">
                Perfil listo para empezar ({profile.name})
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                Importa tus CSVs de brókers/exchanges o un PDF del Modelo 100, o introduce tus ingresos de trabajo/pensión para calcular tu IRPF {profile.fiscalYear} en tiempo real.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('import')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition"
            >
              Subir CSV / PDF
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('family')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold transition"
            >
              Configurar ingresos
            </button>
          </div>
        </div>
      )}

      {/* Tarjeta Hero: Resultado Estimado de la Renta */}
      <section
        className={`relative overflow-hidden rounded-3xl border p-5 sm:p-7 shadow-sm ${
          isPayable
            ? 'border-rose-500/30 bg-gradient-to-br from-white via-rose-50/40 to-white dark:from-slate-900 dark:via-rose-950/25 dark:to-slate-900'
            : isRefund
              ? 'border-emerald-500/30 bg-gradient-to-br from-white via-emerald-50/40 to-white dark:from-slate-900 dark:via-emerald-950/25 dark:to-slate-900'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                IRPF {report.fiscalYear} · {profile.ccaa}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                  isPayable
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : isRefund
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-500/15 text-slate-700 dark:text-slate-300'
                }`}
              >
                {isPayable ? (
                  <>
                    <TrendingUp className="w-3.5 h-3.5" /> Resultado a ingresar
                  </>
                ) : isRefund ? (
                  <>
                    <TrendingDown className="w-3.5 h-3.5" /> Resultado a devolver
                  </>
                ) : (
                  'Cuota cero (0,00 €)'
                )}
              </span>
            </div>

            <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
              Resultado Estimado de la Renta (Casilla <span className="font-mono">0670</span>)
            </p>
            <div
              className={`mt-1 text-3xl sm:text-5xl font-extrabold tracking-tight font-mono ${
                isPayable
                  ? 'text-rose-600 dark:text-rose-400'
                  : isRefund
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatEur(report.resultadoDeclaracionEur, true)}
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {isRefund
                ? `Hacienda te devolvería ${formatEur(Math.abs(report.resultadoDeclaracionEur))} por exceso de retenciones o deducciones.`
                : isPayable
                  ? `Estimación orientativa a ingresar en la declaración de la Renta ${report.fiscalYear}.`
                  : 'Sin importe a ingresar ni a devolver con los datos actuales.'}
            </p>
          </div>

          {/* Desglose 4 métricas clave */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 lg:min-w-[360px]">
            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Cuota Base General
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono text-slate-900 dark:text-white">
                {formatEur(report.cuotaIntegraGeneralEur)}
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                BL: {formatEur(report.baseLiquidableGeneralEur)}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Cuota Base Ahorro
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono text-slate-900 dark:text-white">
                {formatEur(report.cuotaIntegraAhorroEur)}
              </div>
              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                BL: {formatEur(report.baseLiquidableAhorroEur)}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Deducciones
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">
                -{formatEur(deduccionesTotales)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Donativos + Art. 81 bis</div>
            </div>

            <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Retenciones (<span className="font-mono">0609</span>)
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono text-sky-600 dark:text-sky-400">
                -{formatEur(report.retencionesTotalesEur)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">Trabajo + Bancos + RV</div>
            </div>
          </div>
        </div>
      </section>

      {/* Alertas: Obligación de Declarar, Modelo 720 y Modelo 721 */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          className={`rounded-2xl border p-4 ${
            report.mustFileReturn
              ? 'border-amber-500/35 bg-amber-500/5 dark:bg-amber-500/10'
              : 'border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Obligación Declarar
            </span>
            {report.mustFileReturn ? (
              <FileWarning className="w-4 h-4 text-amber-500" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
            )}
          </div>
          <div className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
            {report.mustFileReturn ? 'Obligado a presentar Renta' : 'No obligado (salvo devolución)'}
          </div>
          {report.mustFileReasons.length > 0 ? (
            <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
              {report.mustFileReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
              {isRefund
                ? 'Aunque no estés obligado, te conviene presentarla para recuperar tus retenciones.'
                : 'No superas los umbrales del Art. 96 LIRPF con los datos introducidos.'}
            </p>
          )}
        </div>

        <div
          className={`rounded-2xl border p-4 ${
            report.modelo720Alert
              ? 'border-rose-500/40 bg-rose-500/5 dark:bg-rose-500/10'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Modelo 720 (Valores Extranjero)
            </span>
            <Globe
              className={`w-4 h-4 ${
                report.modelo720Alert ? 'text-rose-500' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-base font-bold text-slate-900 dark:text-white">
              {report.modelo720Alert ? '¡Alerta! > 50.000 €' : 'Por debajo del límite'}
            </span>
            <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
              {formatEur(profile.foreignSecuritiesValueEur)}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {report.modelo720Alert
              ? 'Superas los 50.000 € en valores/brókers extranjeros (ej. DEGIRO, IBKR). Revisa plazo 1 ene – 31 mar.'
              : 'Umbral informativo: 50.000 € a 31 de diciembre en valores/cuentas fuera de España.'}
          </p>
        </div>

        <div
          className={`rounded-2xl border p-4 ${
            report.modelo721Alert
              ? 'border-rose-500/40 bg-rose-500/5 dark:bg-rose-500/10'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Modelo 721 (Cripto Extranjero)
            </span>
            <ShieldAlert
              className={`w-4 h-4 ${
                report.modelo721Alert ? 'text-rose-500' : 'text-slate-400'
              }`}
            />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="text-base font-bold text-slate-900 dark:text-white">
              {report.modelo721Alert ? '¡Alerta! > 50.000 €' : 'Por debajo del límite'}
            </span>
            <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
              {formatEur(profile.foreignCryptoValueEur)}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {report.modelo721Alert
              ? 'Superas 50.000 € en exchanges custodios extranjeros (Kraken, Binance, Coinbase...). Plazo hasta 31 mar.'
              : 'Aplica a criptomonedas en exchanges extranjeros (no afecta a autocustodia / cold wallet).'}
          </p>
        </div>
      </section>

      {/* Indicador de Umbrales Críticos */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Indicador de Umbrales Críticos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Control visual de tus márgenes fiscales exentos antes de vender activos o generar intereses
            </p>
          </div>
          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono text-slate-600 dark:text-slate-300">
            Mínimo personal: {formatEur(report.minimoPersonalTotalEur)}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Barra 1: Mínimo exento en Base del Ahorro */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-4">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Colchón Mínimo Exento en Ahorro
              </span>
              <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                Libre: {formatEur(report.margenHastaMinimoAhorroEur)}
              </span>
            </div>
            <div className="mt-2.5 h-3 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  ahorroVsMinimoPct >= 95
                    ? 'bg-rose-500'
                    : ahorroVsMinimoPct >= 75
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(2, ahorroVsMinimoPct)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              <span>BL Ahorro: {formatEur(report.baseLiquidableAhorroEur)}</span>
              <span>Mínimo sobrante: {formatEur(minimoSobranteparaAhorro)}</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {report.margenHastaMinimoAhorroEur > 0
                ? `Puedes materializar hasta ${formatEur(report.margenHastaMinimoAhorroEur)} de plusvalías o intereses al 0% efectivo de IRPF.`
                : 'Tu mínimo personal ya está completamente absorbido; nuevas ganancias del ahorro tributan desde el 19%.'}
            </p>
          </div>

          {/* Barra 2: Límite 6.500 € Art. 20 LIRPF */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-4">
            <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Límite 6.500 € · Reducción Art. 20 LIRPF
              </span>
              <span
                className={`font-mono font-bold ${
                  art20OtherIncomes > 6500
                    ? 'text-rose-600 dark:text-rose-400'
                    : report.margenHastaArt20LimitEur < 1500
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-sky-600 dark:text-sky-400'
                }`}
              >
                {art20OtherIncomes > 6500
                  ? 'Superado'
                  : `Margen: ${formatEur(report.margenHastaArt20LimitEur)}`}
              </span>
            </div>
            <div className="mt-2.5 h-3 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  art20OtherIncomes > 6500
                    ? 'bg-rose-500'
                    : art20Pct >= 75
                      ? 'bg-amber-500'
                      : 'bg-sky-500'
                }`}
                style={{ width: `${Math.max(2, art20Pct)}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              <span>Otras rentas: {formatEur(art20OtherIncomes)}</span>
              <span>Límite legal: 6.500,00 €</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              {art20EligibleByWork
                ? report.art20Applied
                  ? `Reducción Art. 20 activa (${formatEur(report.art20ReductionEur)}). No superes 6.500 € en ahorro + inmuebles para conservarla.`
                  : 'Has perdido la reducción Art. 20 al superar los 6.500 € en rentas distintas del trabajo.'
                : 'Aplica si tus rendimientos netos del trabajo son positivos e inferiores a 19.747,50 €.'}
            </p>
          </div>
        </div>
      </section>

      {/* Consejos Inteligentes de Ahorro (report.tips) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-500" />
            Consejos Inteligentes de Ahorro ({report.tips.length})
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('report')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
          >
            Ver Modelo 100 completo <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {report.tips.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-sm text-slate-500 dark:text-slate-400">
            Añade tus datos laborales, familiares o operaciones de inversión para generar recomendaciones fiscales personalizadas.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {report.tips.map((tip) => {
              const style = TIP_STYLES[tip.severity];
              return (
                <div
                  key={tip.id}
                  className={`rounded-2xl border p-4 flex items-start gap-3 ${style.border} ${style.bg}`}
                >
                  <div className={`p-2 rounded-xl shrink-0 ${style.iconBg}`}>
                    {tip.severity === 'success' && <CheckCircle2 className="w-4 h-4" />}
                    {tip.severity === 'warning' && <AlertTriangle className="w-4 h-4" />}
                    {tip.severity === 'danger' && <ShieldAlert className="w-4 h-4" />}
                    {tip.severity === 'info' && <Info className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className={`text-sm font-bold ${style.text}`}>{tip.title}</h4>
                      {typeof tip.estimatedSavingsEur === 'number' && tip.estimatedSavingsEur > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${style.badge}`}
                        >
                          Ahorro est.: {formatEur(tip.estimatedSavingsEur)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {tip.detail}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
