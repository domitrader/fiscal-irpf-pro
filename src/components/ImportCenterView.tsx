import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import type {
  AssetCategory,
  BankInterestEntry,
  BrokerTransaction,
  FiscalProfile,
  PastRentaRecord,
  SupportedSource,
} from '../types/fiscal';
import { detectAndParseCsv } from '../parsers/universalParsers';
import { parseModelo100Pdf } from '../parsers/rentaPdfParser';
import { createId, formatEur } from '../utils/format';

interface ImportCenterViewProps {
  profile: FiscalProfile;
  onUpdateProfile: (next: FiscalProfile) => void;
}

const BROKER_OPTIONS: Array<{ label: string; value: 'AUTO' | SupportedSource }> = [
  { label: 'Auto-detectar formato', value: 'AUTO' },
  { label: 'DEGIRO', value: 'DEGIRO' },
  { label: 'MyInvestor', value: 'MyInvestor' },
  { label: 'Interactive Brokers (IBKR)', value: 'Interactive Brokers' },
  { label: 'Trade Republic', value: 'Trade Republic' },
  { label: 'XTB', value: 'XTB' },
  { label: 'eToro', value: 'eToro' },
  { label: 'Scalable Capital', value: 'Scalable Capital' },
  { label: 'Renta 4', value: 'Renta 4' },
  { label: 'Kraken', value: 'Kraken' },
  { label: 'Coinbase', value: 'Coinbase' },
  { label: 'Bitvavo', value: 'Bitvavo' },
  { label: 'Binance', value: 'Binance' },
  { label: 'Bit2Me', value: 'Bit2Me' },
  { label: 'CSV Genérico', value: 'CSV Genérico' },
];

function txFingerprint(tx: BrokerTransaction): string {
  return [
    tx.date,
    tx.time ?? '',
    tx.broker,
    tx.isinOrSymbol.trim().toUpperCase(),
    tx.quantity.toFixed(6),
    tx.netEur.toFixed(2),
  ].join('|');
}

function interestFingerprint(item: BankInterestEntry): string {
  return [
    item.date,
    item.entity.trim().toLowerCase(),
    item.type,
    item.grossEur.toFixed(2),
    item.withholdingEur.toFixed(2),
    item.concept.trim().toLowerCase(),
  ].join('|');
}

export const ImportCenterView: React.FC<ImportCenterViewProps> = ({
  profile,
  onUpdateProfile,
}) => {
  const [selectedBroker, setSelectedBroker] = useState<'AUTO' | SupportedSource>('AUTO');
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);
  const [csvFeedback, setCsvFeedback] = useState<{
    format: string;
    addedTx: number;
    skippedTx: number;
    addedInt: number;
    skippedInt: number;
    warnings: string[];
  } | null>(null);

  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    importedYears: number[];
    warnings: string[];
  } | null>(null);
  const [carryAppliedMsg, setCarryAppliedMsg] = useState<string | null>(null);

  const csvInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  // Formularios de entrada manual rápida
  const [manualTab, setManualTab] = useState<'tx' | 'interest' | 'loss'>('tx');

  const [txDate, setTxDate] = useState(`${profile.fiscalYear}-06-15`);
  const [txBroker, setTxBroker] = useState<SupportedSource>('DEGIRO');
  const [txCategory, setTxCategory] = useState<AssetCategory>('Acciones/ETFs');
  const [txSymbol, setTxSymbol] = useState('');
  const [txName, setTxName] = useState('');
  const [txSide, setTxSide] = useState<'BUY' | 'SELL'>('BUY');
  const [txQty, setTxQty] = useState('');
  const [txPrice, setTxPrice] = useState('');
  const [txFees, setTxFees] = useState('0');

  const [intDate, setIntDate] = useState(`${profile.fiscalYear}-12-31`);
  const [intEntity, setIntEntity] = useState('');
  const [intType, setIntType] = useState<BankInterestEntry['type']>('Intereses');
  const [intConcept, setIntConcept] = useState('Liquidación intereses cuenta remunerada');
  const [intGross, setIntGross] = useState('');
  const [intWithholding, setIntWithholding] = useState('');

  const [lossYear, setLossYear] = useState(profile.fiscalYear - 1);
  const [lossAmount, setLossAmount] = useState('');

  const handleCsvFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const existingTxSet = new Set(profile.transactions.map(txFingerprint));
    const existingIntSet = new Set(profile.bankInterests.map(interestFingerprint));

    const newTxs: BrokerTransaction[] = [];
    const newInts: BankInterestEntry[] = [];
    const allWarnings: string[] = [];
    const formats: string[] = [];
    let skippedTx = 0;
    let skippedInt = 0;

    for (const file of Array.from(files)) {
      const text = await file.text();
      const result = detectAndParseCsv(
        text,
        file.name,
        selectedBroker === 'AUTO' ? undefined : selectedBroker
      );
      formats.push(result.detectedFormat);
      allWarnings.push(...result.warnings);

      for (const tx of result.transactions) {
        const fp = txFingerprint(tx);
        if (existingTxSet.has(fp)) {
          skippedTx++;
        } else {
          existingTxSet.add(fp);
          newTxs.push(tx);
        }
      }

      for (const item of result.bankInterests) {
        const fp = interestFingerprint(item);
        if (existingIntSet.has(fp)) {
          skippedInt++;
        } else {
          existingIntSet.add(fp);
          newInts.push(item);
        }
      }
    }

    if (newTxs.length > 0 || newInts.length > 0) {
      onUpdateProfile({
        ...profile,
        transactions: [...profile.transactions, ...newTxs],
        bankInterests: [...profile.bankInterests, ...newInts],
      });
    }

    setCsvFeedback({
      format: Array.from(new Set(formats)).join(', '),
      addedTx: newTxs.length,
      skippedTx,
      addedInt: newInts.length,
      skippedInt,
      warnings: allWarnings.slice(0, 6),
    });

    if (csvInputRef.current) csvInputRef.current.value = '';
  };

  const handlePdfFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPdfLoading(true);
    setPdfFeedback(null);
    setCarryAppliedMsg(null);

    const updatedRentas = [...profile.pastRentas];
    const importedYears: number[] = [];
    const allWarnings: string[] = [];

    for (const file of Array.from(files)) {
      try {
        const { record, warnings } = await parseModelo100Pdf(file);
        allWarnings.push(...warnings);
        const idx = updatedRentas.findIndex((r) => r.year === record.year);
        if (idx >= 0) {
          updatedRentas[idx] = record;
        } else {
          updatedRentas.push(record);
        }
        importedYears.push(record.year);
      } catch (err) {
        allWarnings.push(
          `Error leyendo ${file.name}: ${err instanceof Error ? err.message : 'PDF inválido'}`
        );
      }
    }

    updatedRentas.sort((a, b) => b.year - a.year);

    onUpdateProfile({
      ...profile,
      pastRentas: updatedRentas,
    });

    setPdfFeedback({ importedYears, warnings: allWarnings });
    setPdfLoading(false);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
  };

  const applyCarryforwardFromPastRentas = () => {
    const validRecords = profile.pastRentas.filter(
      (r) =>
        r.year < profile.fiscalYear &&
        profile.fiscalYear - r.year <= 4 &&
        r.perdidasPendientesFuturoEur > 0
    );

    if (validRecords.length === 0) {
      setCarryAppliedMsg('No hay pérdidas pendientes compensables (últimos 4 años) en los PDFs importados.');
      return;
    }

    // Usamos el ejercicio más reciente importado que ya consolida los arrastres o cada año con saldo pendiente
    const mergedMap = new Map<number, number>();
    for (const existing of profile.carryforwardLosses) {
      mergedMap.set(existing.originYear, existing.pendingEur);
    }
    for (const rec of validRecords) {
      mergedMap.set(rec.year, rec.perdidasPendientesFuturoEur);
    }

    const nextLosses = Array.from(mergedMap.entries())
      .map(([originYear, pendingEur]) => ({ originYear, pendingEur }))
      .sort((a, b) => b.originYear - a.originYear);

    onUpdateProfile({
      ...profile,
      carryforwardLosses: nextLosses,
    });

    setCarryAppliedMsg(
      `Arrastres aplicados al ejercicio ${profile.fiscalYear}: ${validRecords
        .map((r) => `${r.year} (${formatEur(r.perdidasPendientesFuturoEur)})`)
        .join(', ')}.`
    );
  };

  const handleAddManualTx = (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Math.abs(Number(txQty.replace(',', '.')));
    const priceNum = Math.abs(Number(txPrice.replace(',', '.')));
    const feesNum = Math.abs(Number(txFees.replace(',', '.') || '0'));
    if (!txSymbol.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isFinite(priceNum)) {
      return;
    }

    const signedQty = txSide === 'BUY' ? qtyNum : -qtyNum;
    const netEur =
      txSide === 'BUY' ? -(qtyNum * priceNum + feesNum) : Math.max(0, qtyNum * priceNum - feesNum);

    const newTx: BrokerTransaction = {
      id: createId('tx'),
      date: txDate,
      broker: txBroker,
      category: txCategory,
      isinOrSymbol: txSymbol.trim().toUpperCase(),
      name: txName.trim() || txSymbol.trim().toUpperCase(),
      quantity: signedQty,
      priceEur: priceNum,
      feesEur: feesNum,
      netEur: Math.round(netEur * 100) / 100,
    };

    onUpdateProfile({
      ...profile,
      transactions: [...profile.transactions, newTx],
    });

    setTxSymbol('');
    setTxName('');
    setTxQty('');
    setTxPrice('');
    setTxFees('0');
  };

  const handleAddManualInterest = (e: React.FormEvent) => {
    e.preventDefault();
    const grossNum = Math.abs(Number(intGross.replace(',', '.')));
    if (!intEntity.trim() || !Number.isFinite(grossNum) || grossNum <= 0) return;

    const withholdingNum =
      intWithholding.trim() !== ''
        ? Math.abs(Number(intWithholding.replace(',', '.')))
        : Math.round(grossNum * 0.19 * 100) / 100;

    const entry: BankInterestEntry = {
      id: createId('int'),
      date: intDate,
      entity: intEntity.trim(),
      concept: intConcept.trim() || intType,
      grossEur: grossNum,
      withholdingEur: Number.isFinite(withholdingNum) ? withholdingNum : 0,
      type: intType,
    };

    onUpdateProfile({
      ...profile,
      bankInterests: [...profile.bankInterests, entry],
    });

    setIntEntity('');
    setIntGross('');
    setIntWithholding('');
  };

  const handleAddManualLoss = (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = Math.abs(Number(lossAmount.replace(',', '.')));
    if (!Number.isFinite(amountNum) || amountNum <= 0) return;

    const filtered = profile.carryforwardLosses.filter((l) => l.originYear !== lossYear);
    onUpdateProfile({
      ...profile,
      carryforwardLosses: [...filtered, { originYear: lossYear, pendingEur: amountNum }].sort(
        (a, b) => b.originYear - a.originYear
      ),
    });

    setLossAmount('');
  };

  const clearImportedMarketData = () => {
    onUpdateProfile({
      ...profile,
      transactions: [],
      bankInterests: [],
    });
    setCsvFeedback(null);
  };

  const deletePastRenta = (year: number) => {
    onUpdateProfile({
      ...profile,
      pastRentas: profile.pastRentas.filter((r) => r.year !== year),
    });
  };

  const deleteCarryLoss = (originYear: number) => {
    onUpdateProfile({
      ...profile,
      carryforwardLosses: profile.carryforwardLosses.filter((l) => l.originYear !== originYear),
    });
  };

  return (
    <div className="space-y-6">
      {/* Banner de Privacidad 100% Local */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3.5 flex items-center gap-3">
        <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <p className="text-xs sm:text-sm font-medium text-emerald-900 dark:text-emerald-200">
          🔒 100% privado en tu navegador: ningún PDF ni CSV sale de tu dispositivo. Todo se procesa y guarda localmente en tu equipo.
        </p>
      </div>

      {/* ZONA 1: Brókers y Exchanges (CSV) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
              Zona 1 — Brókers y Exchanges (CSV)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Soporta acciones, ETFs, fondos, intereses bancarios y criptomonedas sin duplicar operaciones.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedBroker}
              onChange={(e) => setSelectedBroker(e.target.value as 'AUTO' | SupportedSource)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {BROKER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Drag and drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingCsv(true);
          }}
          onDragLeave={() => setIsDraggingCsv(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingCsv(false);
            void handleCsvFiles(e.dataTransfer.files);
          }}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition ${
            isDraggingCsv
              ? 'border-emerald-500 bg-emerald-500/10'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-emerald-500/60'
          }`}
        >
          <Upload className="w-8 h-8 mx-auto text-emerald-500 mb-2" />
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Arrastra tus archivos CSV aquí o selecciónalos
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            DEGIRO, MyInvestor, IBKR, Trade Republic, XTB, eToro, Scalable, Renta 4, Kraken, Coinbase, Bitvavo, Binance, Bit2Me…
          </p>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,.txt"
            multiple
            className="hidden"
            onChange={(e) => void handleCsvFiles(e.target.files)}
          />
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition"
            >
              <Upload className="w-4 h-4" />
              Seleccionar CSV(s)
            </button>
            {(profile.transactions.length > 0 || profile.bankInterests.length > 0) && (
              <button
                type="button"
                onClick={clearImportedMarketData}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-semibold transition"
              >
                <Trash2 className="w-4 h-4" />
                Limpiar ({profile.transactions.length} ops · {profile.bankInterests.length} int.)
              </button>
            )}
          </div>
        </div>

        {/* Resumen actual y feedback de importación */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Operaciones cargadas</div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
              {profile.transactions.length}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Intereses / Dividendos</div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
              {profile.bankInterests.length}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Rentas PDF guardadas</div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
              {profile.pastRentas.length}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 border border-slate-200/70 dark:border-slate-700/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Arrastres 4 años</div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
              {formatEur(
                profile.carryforwardLosses.reduce((acc, item) => acc + item.pendingEur, 0)
              )}
            </div>
          </div>
        </div>

        {csvFeedback && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Formato detectado: {csvFeedback.format} · +{csvFeedback.addedTx} operaciones, +
              {csvFeedback.addedInt} intereses
              {(csvFeedback.skippedTx > 0 || csvFeedback.skippedInt > 0) &&
                ` (${csvFeedback.skippedTx + csvFeedback.skippedInt} duplicados omitidos)`}
            </div>
            {csvFeedback.warnings.length > 0 && (
              <ul className="list-disc pl-5 text-amber-700 dark:text-amber-300 space-y-0.5">
                {csvFeedback.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* ZONA 2: Rentas Anteriores (PDF Modelo 100) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-sky-500" />
              Zona 2 — Rentas Anteriores (PDF Modelo 100 AEAT)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sube tus justificantes PDF de la AEAT (2021–2025). Extrae solo cifras agregadas y descarta NIF, IBAN y dirección.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void handlePdfFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={pdfLoading}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition"
            >
              {pdfLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {pdfLoading ? 'Analizando PDF...' : 'Subir PDF(s) Modelo 100'}
            </button>
            {profile.pastRentas.length > 0 && (
              <button
                type="button"
                onClick={applyCarryforwardFromPastRentas}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold transition"
              >
                Aplicar arrastres pendientes al año actual
              </button>
            )}
          </div>
        </div>

        {pdfFeedback && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 text-xs space-y-1">
            {pdfFeedback.importedYears.length > 0 && (
              <div className="font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Rentas procesadas en local: {pdfFeedback.importedYears.join(', ')}
              </div>
            )}
            {pdfFeedback.warnings.map((w, i) => (
              <div key={i} className="text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {carryAppliedMsg && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-medium text-emerald-800 dark:text-emerald-200">
            {carryAppliedMsg}
          </div>
        )}

        {profile.pastRentas.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {profile.pastRentas.map((rec: PastRentaRecord) => (
              <div
                key={rec.year}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/60 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                    Renta {rec.year}
                  </span>
                  <button
                    type="button"
                    onClick={() => deletePastRenta(rec.year)}
                    className="text-slate-400 hover:text-rose-500 p-1"
                    title="Eliminar registro"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Base Ahorro (0460):</span>
                  <span className="font-mono font-semibold">{formatEur(rec.baseImponibleAhorroEur)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Resultado (0670):</span>
                  <span
                    className={`font-mono font-semibold ${
                      rec.resultadoEur > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {formatEur(rec.resultadoEur, true)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Pérdidas pendientes:</span>
                  <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                    {formatEur(rec.perdidasPendientesFuturoEur)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ZONA 3: Entrada Manual Rápida */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-violet-500" />
              Zona 3 — Entrada Manual Rápida
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Añade operaciones puntuales, intereses bancarios o pérdidas pendientes sin necesidad de CSV.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setManualTab('tx')}
              className={`px-3 py-1.5 rounded-lg transition ${
                manualTab === 'tx'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Operación
            </button>
            <button
              type="button"
              onClick={() => setManualTab('interest')}
              className={`px-3 py-1.5 rounded-lg transition ${
                manualTab === 'interest'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Interés / Depósito
            </button>
            <button
              type="button"
              onClick={() => setManualTab('loss')}
              className={`px-3 py-1.5 rounded-lg transition ${
                manualTab === 'loss'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Pérdida 4 años
            </button>
          </div>
        </div>

        {manualTab === 'tx' && (
          <form onSubmit={handleAddManualTx} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Fecha</span>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Tipo / Sentido</span>
              <select
                value={txSide}
                onChange={(e) => setTxSide(e.target.value as 'BUY' | 'SELL')}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="BUY">Compra (+)</option>
                <option value="SELL">Venta (-)</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Categoría</span>
              <select
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value as AssetCategory)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="Acciones/ETFs">Acciones/ETFs</option>
                <option value="Fondos">Fondos</option>
                <option value="Cripto">Cripto</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Bróker / Exchange</span>
              <select
                value={txBroker}
                onChange={(e) => setTxBroker(e.target.value as SupportedSource)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                {BROKER_OPTIONS.filter((o) => o.value !== 'AUTO').map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                <option value="Manual">Manual</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                ISIN o Símbolo *
              </span>
              <input
                type="text"
                placeholder="Ej. IE00B4L5Y983 o BTC"
                value={txSymbol}
                onChange={(e) => setTxSymbol(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Nombre activo</span>
              <input
                type="text"
                placeholder="Ej. iShares MSCI World"
                value={txName}
                onChange={(e) => setTxName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Cantidad *</span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="10"
                value={txQty}
                onChange={(e) => setTxQty(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Precio € *</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="100"
                  value={txPrice}
                  onChange={(e) => setTxPrice(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Comisión €</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={txFees}
                  onChange={(e) => setTxFees(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
            </div>
            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition"
              >
                <Plus className="w-4 h-4" />
                Añadir operación al FIFO
              </button>
            </div>
          </form>
        )}

        {manualTab === 'interest' && (
          <form onSubmit={handleAddManualInterest} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Fecha</span>
              <input
                type="date"
                value={intDate}
                onChange={(e) => setIntDate(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Entidad *</span>
              <input
                type="text"
                placeholder="Ej. MyInvestor / Trade Republic"
                value={intEntity}
                onChange={(e) => setIntEntity(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Tipo</span>
              <select
                value={intType}
                onChange={(e) => setIntType(e.target.value as BankInterestEntry['type'])}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="Intereses">Intereses cuenta / depósito</option>
                <option value="Dividendos">Dividendos</option>
                <option value="Promo">Promoción bancaria</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Concepto</span>
              <input
                type="text"
                value={intConcept}
                onChange={(e) => setIntConcept(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Bruto € *</span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="450.00"
                value={intGross}
                onChange={(e) => setIntGross(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Retención € (vacío = 19% auto)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="Auto 19%"
                value={intWithholding}
                onChange={(e) => setIntWithholding(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition"
              >
                <Plus className="w-4 h-4" />
                Añadir interés / dividendo
              </button>
            </div>
          </form>
        )}

        {manualTab === 'loss' && (
          <div className="space-y-4">
            <form onSubmit={handleAddManualLoss} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Ejercicio de origen (últimos 4 años)
                </span>
                <select
                  value={lossYear}
                  onChange={(e) => setLossYear(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                >
                  {[1, 2, 3, 4].map((offset) => {
                    const yr = profile.fiscalYear - offset;
                    return (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Saldo pendiente a compensar (€)
                </span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="1250.00"
                  value={lossAmount}
                  onChange={(e) => setLossAmount(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </label>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition"
              >
                <Plus className="w-4 h-4" />
                Guardar pérdida pendiente
              </button>
            </form>

            {profile.carryforwardLosses.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {profile.carryforwardLosses.map((item) => (
                  <div
                    key={item.originYear}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-mono text-amber-800 dark:text-amber-300"
                  >
                    <span>
                      Año {item.originYear}: <strong>{formatEur(item.pendingEur)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteCarryLoss(item.originYear)}
                      className="text-amber-600 hover:text-rose-500"
                      title="Eliminar pérdida"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
