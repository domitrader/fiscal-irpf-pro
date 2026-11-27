import React, { useMemo, useState } from 'react';
import {
  Bitcoin,
  Calculator,
  ChevronDown,
  ChevronUp,
  Coins,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import type { FifoAssetSummary, FiscalProfile, FullIrpfReport } from '../types/fiscal';
import { calculateFullIrpfReport } from '../engine/irpfSpainEngine';
import { formatDateEs, formatEur, formatQty } from '../utils/format';

interface FifoTaxViewProps {
  profile: FiscalProfile;
  report: FullIrpfReport;
}

function WashSaleBadge({ asset }: { asset: FifoAssetSummary }) {
  if (asset.category === 'Cripto') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20">
        🟢 Sin Regla 2M (Cripto)
      </span>
    );
  }
  if (asset.washSaleStatus === 'libre') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
        🟢 Libre
      </span>
    );
  }
  if (asset.washSaleStatus === 'bloqueada_ventana_anio') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25">
        🟡 Ventana antes 31/12 ({formatDateEs(asset.washSaleUnlockDate)})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/25">
      🔴 Bloqueado hasta {formatDateEs(asset.washSaleUnlockDate)}
    </span>
  );
}

export const FifoTaxView: React.FC<FifoTaxViewProps> = ({ profile, report }) => {
  const { fifo } = report;
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [filterCat, setFilterCat] = useState<'ALL' | 'SEC' | 'CRYPTO'>('ALL');

  // Mini-simulador por activo expandido
  const [simQty, setSimQty] = useState<string>('');
  const [simPrice, setSimPrice] = useState<string>('');

  const filteredAssets = useMemo(() => {
    return fifo.assets.filter((a) => {
      if (filterCat === 'CRYPTO') return a.category === 'Cripto';
      if (filterCat === 'SEC') return a.category !== 'Cripto';
      return true;
    });
  }, [fifo.assets, filterCat]);

  const expandedAsset = useMemo(() => {
    if (!expandedKey) return null;
    return (
      fifo.assets.find((a) => `${a.category}::${a.isinOrSymbol}` === expandedKey) ?? null
    );
  }, [expandedKey, fifo.assets]);

  const simulation = useMemo(() => {
    if (!expandedAsset) return null;
    const qty = Math.abs(Number(simQty.replace(',', '.')));
    const price = Math.abs(Number(simPrice.replace(',', '.')));
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
      return null;
    }

    const cappedQty = Math.min(qty, expandedAsset.openQty);
    if (cappedQty <= 0) return null;

    const simulatedTx = {
      id: '__sim_tx__',
      date: `${profile.fiscalYear}-12-28`,
      time: '23:59',
      broker: (expandedAsset.brokers[0] || 'Manual') as FiscalProfile['transactions'][number]['broker'],
      category: expandedAsset.category,
      isinOrSymbol: expandedAsset.isinOrSymbol,
      name: expandedAsset.name,
      quantity: -cappedQty,
      priceEur: price,
      feesEur: 0,
      netEur: cappedQty * price,
    };

    const simReport = calculateFullIrpfReport({
      ...profile,
      transactions: [...profile.transactions, simulatedTx],
    });

    const deltaRenta = simReport.resultadoDeclaracionEur - report.resultadoDeclaracionEur;
    const deltaPatrimonial =
      simReport.fifo.totalPatrimonialNetEur - report.fifo.totalPatrimonialNetEur;

    return {
      cappedQty,
      proceeds: cappedQty * price,
      deltaPatrimonial,
      deltaRenta,
      newResultado: simReport.resultadoDeclaracionEur,
      art20Lost: report.art20Applied && !simReport.art20Applied,
    };
  }, [expandedAsset, simQty, simPrice, profile, report]);

  const toggleExpand = (asset: FifoAssetSummary) => {
    const key = `${asset.category}::${asset.isinOrSymbol}`;
    if (expandedKey === key) {
      setExpandedKey(null);
    } else {
      setExpandedKey(key);
      setSimQty(asset.openQty > 0 ? String(Number(asset.openQty.toFixed(4))) : '');
      setSimPrice(asset.avgFifoCostEur > 0 ? String(Number((asset.avgFifoCostEur * 1.1).toFixed(2))) : '');
    }
  };

  return (
    <div className="space-y-6">
      {/* Resumen separado Acciones/ETFs vs Criptomonedas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Bloque Acciones/ETFs/Fondos (0326-0338) */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Acciones, ETFs y Fondos
                </h2>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Casillas 0326–0338 · Regla Antiaplicación 2M
                </p>
              </div>
            </div>
            <span
              className={`text-base sm:text-lg font-extrabold font-mono ${
                fifo.stocksNetComputableEur >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatEur(fifo.stocksNetComputableEur, true)}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Plusvalías</div>
              <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                +{formatEur(fifo.stocksGainsEur)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Minusvalías</div>
              <div className="text-sm font-bold font-mono text-rose-600 dark:text-rose-400">
                -{formatEur(fifo.stocksLossesObtainedEur)}
              </div>
            </div>
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2.5">
              <div className="text-[11px] text-amber-700 dark:text-amber-300">Diferidas (2M)</div>
              <div className="text-sm font-bold font-mono text-amber-700 dark:text-amber-300">
                {formatEur(fifo.stocksLossesDeferredEur)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Computable</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {formatEur(fifo.stocksNetComputableEur, true)}
              </div>
            </div>
          </div>
        </section>

        {/* Bloque Criptomonedas (1800-1814) */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Bitcoin className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Criptomonedas (FIFO Global)
                </h2>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Casillas 1800–1814 · Sin Regla 2M
                </p>
              </div>
            </div>
            <span
              className={`text-base sm:text-lg font-extrabold font-mono ${
                fifo.cryptoNetEur >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatEur(fifo.cryptoNetEur, true)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Plusvalías Cripto</div>
              <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                +{formatEur(fifo.cryptoGainsEur)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Minusvalías Cripto</div>
              <div className="text-sm font-bold font-mono text-rose-600 dark:text-rose-400">
                -{formatEur(fifo.cryptoLossesEur)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Neto Cripto</div>
              <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {formatEur(fifo.cryptoNetEur, true)}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Filtros y Lista de Activos */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Coins className="w-4 h-4 text-emerald-500" />
              Cartera Consolidada por ISIN / Símbolo ({filteredAssets.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pulsa en cualquier activo para ver sus lotes FIFO abiertos y simular una venta antes del 31/12.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold self-start">
            {(
              [
                { id: 'ALL', label: 'Todos' },
                { id: 'SEC', label: 'Acciones / ETFs' },
                { id: 'CRYPTO', label: 'Cripto' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterCat(opt.id)}
                className={`px-3 py-1.5 rounded-lg transition ${
                  filterCat === opt.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAssets.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No hay activos registrados todavía. Sube un CSV de tu bróker o exchange en la pestaña{' '}
            <strong className="text-slate-800 dark:text-slate-200">Importar</strong>.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredAssets.map((asset) => {
              const key = `${asset.category}::${asset.isinOrSymbol}`;
              const isExpanded = expandedKey === key;

              return (
                <div
                  key={key}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition"
                >
                  <button
                    type="button"
                    onClick={() => toggleExpand(asset)}
                    className="w-full text-left p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                          {asset.isinOrSymbol}
                        </span>
                        <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                          {asset.name}
                        </span>
                        <WashSaleBadge asset={asset} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>Brókers: {asset.brokers.join(', ')}</span>
                        <span className="font-mono">
                          Abierto: {formatQty(asset.openQty)} uds · Coste FIFO:{' '}
                          {formatEur(asset.openCostBasisEur)} (media {formatEur(asset.avgFifoCostEur)})
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-left sm:text-right">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Neto {profile.fiscalYear} ({asset.salesCountYear} ventas)
                        </div>
                        <div
                          className={`text-sm sm:text-base font-bold font-mono ${
                            asset.realizedNetYearEur > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : asset.realizedNetYearEur < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {formatEur(asset.realizedNetYearEur, true)}
                        </div>
                        {asset.deferredLossesYearEur > 0 && (
                          <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                            Diferida 2M: {formatEur(asset.deferredLossesYearEur)}
                          </div>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-5 h-5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-4">
                      {/* Tabla de lotes vivos FIFO */}
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                          Lotes Vivos FIFO ({asset.openLots.length})
                        </h4>
                        {asset.openLots.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Posición completamente cerrada (0 unidades abiertas).
                          </p>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                                <tr>
                                  <th className="px-3 py-2 font-semibold">Fecha Compra</th>
                                  <th className="px-3 py-2 font-semibold">Bróker</th>
                                  <th className="px-3 py-2 font-semibold text-right">Cantidad</th>
                                  <th className="px-3 py-2 font-semibold text-right">Coste Unit.</th>
                                  <th className="px-3 py-2 font-semibold text-right">Coste Lote</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
                                {asset.openLots.map((lot, idx) => (
                                  <tr key={idx}>
                                    <td className="px-3 py-2 font-mono">{formatDateEs(lot.buyDate)}</td>
                                    <td className="px-3 py-2">{lot.broker}</td>
                                    <td className="px-3 py-2 text-right font-mono">
                                      {formatQty(lot.remainingQty)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono">
                                      {formatEur(lot.unitCostEur)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono font-semibold">
                                      {formatEur(lot.remainingQty * lot.unitCostEur)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {/* Mini-simulador rápido de venta hipotética */}
                      {asset.openQty > 0 && (
                        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4 space-y-3">
                          <div className="flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-300">
                            <Calculator className="w-4 h-4" />
                            Mini-simulador de Venta Hipotética ({profile.fiscalYear})
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <label className="block">
                              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                Cantidad a vender (máx. {formatQty(asset.openQty)})
                              </span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max={asset.openQty}
                                value={simQty}
                                onChange={(e) => setSimQty(e.target.value)}
                                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-mono text-slate-900 dark:text-white"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                Precio de venta estimado (€ / ud)
                              </span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={simPrice}
                                onChange={(e) => setSimPrice(e.target.value)}
                                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-mono text-slate-900 dark:text-white"
                              />
                            </label>
                          </div>

                          {simulation && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                                <div className="text-[11px] text-slate-500">Plusvalía/Minusvalía FIFO</div>
                                <div
                                  className={`text-sm font-bold font-mono ${
                                    simulation.deltaPatrimonial >= 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  }`}
                                >
                                  {formatEur(simulation.deltaPatrimonial, true)}
                                </div>
                              </div>
                              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                                <div className="text-[11px] text-slate-500">Impacto en tu Renta</div>
                                <div
                                  className={`text-sm font-bold font-mono ${
                                    simulation.deltaRenta > 0
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {formatEur(simulation.deltaRenta, true)}
                                </div>
                              </div>
                              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                                <div className="text-[11px] text-slate-500">Nuevo Resultado Renta</div>
                                <div className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                                  {formatEur(simulation.newResultado, true)}
                                </div>
                              </div>
                              {simulation.art20Lost && (
                                <div className="sm:col-span-3 flex items-center gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-2.5 text-xs text-rose-700 dark:text-rose-300 font-medium">
                                  <ShieldAlert className="w-4 h-4 shrink-0" />
                                  ¡Cuidado! Esta venta te hace superar el límite de 6.500 € y perderías la reducción del Art. 20 LIRPF.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
