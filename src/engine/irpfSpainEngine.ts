import type {
  BrokerTransaction,
  ComunidadAutonoma,
  FifoAssetSummary,
  FifoLot,
  FifoPortfolioResult,
  FiscalProfile,
  FullIrpfReport,
  OptimizationTip,
  RealEstatePropertyType,
} from '../types/fiscal';

const EPSILON = 1e-8;
const WASH_SALE_DAYS = 61;

interface TaxBracket {
  upTo: number; // Infinity para el último tramo
  rate: number;
}

// Escala General Estatal (50% territorio común vigente 2025-2026)
const STATE_GENERAL_BRACKETS: TaxBracket[] = [
  { upTo: 12450, rate: 0.095 },
  { upTo: 20200, rate: 0.12 },
  { upTo: 35200, rate: 0.15 },
  { upTo: 60000, rate: 0.185 },
  { upTo: 300000, rate: 0.225 },
  { upTo: Infinity, rate: 0.245 },
];

// Escalas Autonómicas de referencia (2025-2026)
const AUTONOMIC_GENERAL_BRACKETS: Record<ComunidadAutonoma, TaxBracket[]> = {
  Cataluña: [
    { upTo: 12450, rate: 0.095 },
    { upTo: 22000, rate: 0.125 },
    { upTo: 33000, rate: 0.16 },
    { upTo: 53000, rate: 0.19 },
    { upTo: 90000, rate: 0.215 },
    { upTo: 120000, rate: 0.235 },
    { upTo: 175000, rate: 0.245 },
    { upTo: Infinity, rate: 0.255 },
  ],
  Madrid: [
    { upTo: 12960.45, rate: 0.085 },
    { upTo: 18433.2, rate: 0.107 },
    { upTo: 34350.49, rate: 0.128 },
    { upTo: 55601.89, rate: 0.174 },
    { upTo: Infinity, rate: 0.205 },
  ],
  Andalucía: [
    { upTo: 13000, rate: 0.095 },
    { upTo: 21100, rate: 0.12 },
    { upTo: 35200, rate: 0.15 },
    { upTo: 60000, rate: 0.185 },
    { upTo: Infinity, rate: 0.225 },
  ],
  'Comunidad Valenciana': [
    { upTo: 12000, rate: 0.09 },
    { upTo: 22000, rate: 0.12 },
    { upTo: 32000, rate: 0.15 },
    { upTo: 42000, rate: 0.175 },
    { upTo: 52000, rate: 0.2 },
    { upTo: 65000, rate: 0.225 },
    { upTo: 80000, rate: 0.25 },
    { upTo: 120000, rate: 0.265 },
    { upTo: 140000, rate: 0.275 },
    { upTo: 175000, rate: 0.285 },
    { upTo: Infinity, rate: 0.295 },
  ],
  Galicia: [
    { upTo: 12985.35, rate: 0.09 },
    { upTo: 21068.6, rate: 0.1165 },
    { upTo: 35200, rate: 0.149 },
    { upTo: 47600, rate: 0.184 },
    { upTo: 60000, rate: 0.214 },
    { upTo: Infinity, rate: 0.225 },
  ],
  'País Vasco / Navarra (Foral)': STATE_GENERAL_BRACKETS,
  'Otra CCAA (Estatal ref.)': STATE_GENERAL_BRACKETS,
};

// Escala del Ahorro Estatal / Autonómica (50% cada una, vigente 2025/2026)
const HALF_SAVINGS_BRACKETS: TaxBracket[] = [
  { upTo: 6000, rate: 0.095 },
  { upTo: 50000, rate: 0.105 },
  { upTo: 200000, rate: 0.115 },
  { upTo: 300000, rate: 0.135 },
  { upTo: Infinity, rate: 0.15 },
];

function safeNum(value: number | undefined | null): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseIsoDateUtc(isoDate: string): Date | null {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function formatIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysUtc(isoDate: string, days: number): string | null {
  const parsed = parseIsoDateUtc(isoDate);
  if (!parsed) return null;
  const next = new Date(parsed.getTime() + days * 86_400_000);
  return formatIsoDateUtc(next);
}

export function addMonthsUtc(isoDate: string, months: number): string | null {
  const parsed = parseIsoDateUtc(isoDate);
  if (!parsed) return null;
  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth();
  const day = parsed.getUTCDate();
  const targetMonthIndex = month + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return formatIsoDateUtc(new Date(Date.UTC(targetYear, normalizedMonth, clampedDay)));
}

export function formatEsDate(isoDate: string): string {
  const parsed = parseIsoDateUtc(isoDate);
  if (!parsed) return isoDate;
  const d = String(parsed.getUTCDate()).padStart(2, '0');
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const y = parsed.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

function diffDaysUtc(isoA: string, isoB: string): number {
  const a = parseIsoDateUtc(isoA);
  const b = parseIsoDateUtc(isoB);
  if (!a || !b) return Infinity;
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

function extractYear(isoDate: string): number {
  const parsed = parseIsoDateUtc(isoDate);
  return parsed ? parsed.getUTCFullYear() : 0;
}

function applyProgressiveScale(baseEur: number, brackets: TaxBracket[]): number {
  const amount = Math.max(0, safeNum(baseEur));
  if (amount <= 0) return 0;

  let tax = 0;
  let prevLimit = 0;
  for (const bracket of brackets) {
    if (amount <= prevLimit) break;
    const taxableInBracket = Math.min(amount, bracket.upTo) - prevLimit;
    if (taxableInBracket > 0) {
      tax += taxableInBracket * bracket.rate;
    }
    prevLimit = bracket.upTo;
  }
  return tax;
}

function calculateGeneralScaleTax(baseEur: number, ccaa: ComunidadAutonoma): number {
  const amount = Math.max(0, safeNum(baseEur));
  if (amount <= 0) return 0;
  const autonomicBrackets = AUTONOMIC_GENERAL_BRACKETS[ccaa] ?? STATE_GENERAL_BRACKETS;
  return (
    applyProgressiveScale(amount, STATE_GENERAL_BRACKETS) +
    applyProgressiveScale(amount, autonomicBrackets)
  );
}

function calcHalfSavingsTax(baseEur: number): number {
  return applyProgressiveScale(baseEur, HALF_SAVINGS_BRACKETS);
}

/**
 * Art. 25.3.a.2º LIRPF: Porcentaje de tributación de rentas vitalicias inmediatas
 * según la edad del perceptor en el momento de constitución de la renta.
 */
export function getRentaVitaliciaTaxablePct(ageAtStart: number): number {
  const age = safeNum(ageAtStart);
  if (age < 40) return 0.4;
  if (age <= 49) return 0.35;
  if (age <= 59) return 0.28;
  if (age <= 65) return 0.24;
  if (age <= 69) return 0.2;
  return 0.08;
}

interface LossSaleEvent {
  date: string;
  qtySold: number;
  lossAbs: number;
}

interface BlockingBuyLot {
  buyDate: string;
  availableQty: number;
}

/**
 * Motor FIFO estricto (Art. 37.2 LIRPF) con consolidación legal por ISIN/símbolo
 * y Regla Antiaplicación de 2 meses (Art. 33.5.f LIRPF) para valores negociados.
 */
export function runFifoEngine(
  transactions: BrokerTransaction[],
  fiscalYear: number,
  referenceDate?: Date
): FifoPortfolioResult {
  const refDate = referenceDate ?? new Date();
  const refIso = formatIsoDateUtc(
    new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate()))
  );

  // Agrupamos por (Cripto vs Valores) + ISIN/Símbolo normalizado
  const grouped = new Map<string, BrokerTransaction[]>();
  for (const tx of transactions) {
    if (!tx || !Number.isFinite(tx.quantity) || Math.abs(tx.quantity) <= EPSILON) continue;
    const normalizedSymbol = (tx.isinOrSymbol || tx.name || 'DESCONOCIDO').trim().toUpperCase();
    const bucket = tx.category === 'Cripto' ? 'CRYPTO' : 'SEC';
    const key = `${bucket}::${normalizedSymbol}`;
    const list = grouped.get(key);
    if (list) {
      list.push(tx);
    } else {
      grouped.set(key, [tx]);
    }
  }

  let stocksGainsEur = 0;
  let stocksLossesObtainedEur = 0;
  let stocksLossesDeferredEur = 0;
  let stocksLossesComputableEur = 0;

  let cryptoGainsEur = 0;
  let cryptoLossesEur = 0;
  let totalSalesCount = 0;

  const assets: FifoAssetSummary[] = [];

  for (const [, groupTxs] of grouped.entries()) {
    // Orden cronológico estricto por fecha + hora (en igualdad, compras antes que ventas)
    const sorted = [...groupTxs].sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = (a.time || '00:00').localeCompare(b.time || '00:00');
      if (timeCmp !== 0) return timeCmp;
      if (a.quantity > 0 && b.quantity < 0) return -1;
      if (a.quantity < 0 && b.quantity > 0) return 1;
      return (a.id || '').localeCompare(b.id || '');
    });

    const firstTx = sorted[0];
    const isCrypto = firstTx.category === 'Cripto';
    const isinOrSymbol = (firstTx.isinOrSymbol || firstTx.name).trim().toUpperCase();
    const name = firstTx.name || isinOrSymbol;
    const category = firstTx.category;

    const brokersSet = new Set<string>();
    const openLots: FifoLot[] = [];
    const postYearWindowBuys: BlockingBuyLot[] = [];
    const lossSalesYear: LossSaleEvent[] = [];

    let realizedGainsYearEur = 0;
    let realizedLossesYearEur = 0;
    let salesCountYear = 0;
    let proceedsYearEur = 0;
    let costBasisSoldYearEur = 0;
    let lastBuyDate: string | null = null;

    for (const tx of sorted) {
      const txYear = extractYear(tx.date);
      if (tx.broker) brokersSet.add(tx.broker);

      // Compras posteriores al año fiscal (enero-marzo año siguiente) pueden activar regla 2 meses
      if (txYear > fiscalYear) {
        if (!isCrypto && tx.quantity > 0 && txYear === fiscalYear + 1) {
          postYearWindowBuys.push({
            buyDate: tx.date,
            availableQty: Math.abs(tx.quantity),
          });
        }
        continue;
      }

      if (tx.quantity > 0) {
        const buyQty = Math.abs(tx.quantity);
        if (buyQty <= EPSILON) continue;

        const netAbs = Math.abs(safeNum(tx.netEur));
        const totalCostEur =
          netAbs > EPSILON
            ? netAbs
            : Math.max(0, buyQty * Math.max(0, safeNum(tx.priceEur)) + Math.abs(safeNum(tx.feesEur)));
        const unitCostEur = buyQty > EPSILON ? totalCostEur / buyQty : 0;

        openLots.push({
          buyDate: tx.date,
          broker: tx.broker,
          remainingQty: buyQty,
          unitCostEur,
        });

        if (!lastBuyDate || tx.date > lastBuyDate) {
          lastBuyDate = tx.date;
        }
      } else {
        const sellQty = Math.abs(tx.quantity);
        if (sellQty <= EPSILON) continue;

        const netProceeds = safeNum(tx.netEur);
        const proceedsEur =
          netProceeds > EPSILON
            ? netProceeds
            : Math.max(0, sellQty * Math.max(0, safeNum(tx.priceEur)) - Math.abs(safeNum(tx.feesEur)));

        let remainingToSell = sellQty;
        let costBasisEur = 0;

        while (remainingToSell > EPSILON && openLots.length > 0) {
          const lot = openLots[0];
          const matchedQty = Math.min(lot.remainingQty, remainingToSell);
          costBasisEur += matchedQty * lot.unitCostEur;
          lot.remainingQty -= matchedQty;
          remainingToSell -= matchedQty;

          if (lot.remainingQty <= EPSILON) {
            openLots.shift();
          }
        }

        const gainLossEur = proceedsEur - costBasisEur;

        if (txYear === fiscalYear) {
          salesCountYear += 1;
          proceedsYearEur += proceedsEur;
          costBasisSoldYearEur += costBasisEur;

          if (gainLossEur >= 0) {
            realizedGainsYearEur += gainLossEur;
          } else {
            const lossAbs = Math.abs(gainLossEur);
            realizedLossesYearEur += lossAbs;
            lossSalesYear.push({
              date: tx.date,
              qtySold: sellQty,
              lossAbs,
            });
          }
        }
      }
    }

    // Regla Antiaplicación de 2 meses (Art. 33.5.f LIRPF) solo en valores negociados (no cripto)
    let deferredLossesYearEur = 0;
    if (!isCrypto && lossSalesYear.length > 0) {
      const blockingPool: BlockingBuyLot[] = [
        ...openLots.map((lot) => ({
          buyDate: lot.buyDate,
          availableQty: lot.remainingQty,
        })),
        ...postYearWindowBuys,
      ];

      for (const lossSale of lossSalesYear) {
        if (lossSale.qtySold <= EPSILON || lossSale.lossAbs <= EPSILON) continue;
        let blockedQty = 0;

        for (const candidate of blockingPool) {
          if (candidate.availableQty <= EPSILON) continue;
          const daysApart = Math.abs(diffDaysUtc(candidate.buyDate, lossSale.date));
          if (daysApart <= WASH_SALE_DAYS) {
            const needed = Math.max(0, lossSale.qtySold - blockedQty);
            if (needed <= EPSILON) break;
            const allocated = Math.min(candidate.availableQty, needed);
            candidate.availableQty -= allocated;
            blockedQty += allocated;
          }
        }

        const blockedRatio = Math.min(1, blockedQty / lossSale.qtySold);
        deferredLossesYearEur += lossSale.lossAbs * blockedRatio;
      }
    }

    const computableLossesYearEur = Math.max(0, realizedLossesYearEur - deferredLossesYearEur);
    const realizedNetYearEur = realizedGainsYearEur - computableLossesYearEur;

    const openQty = openLots.reduce((acc, lot) => acc + lot.remainingQty, 0);
    const openCostBasisEur = openLots.reduce(
      (acc, lot) => acc + lot.remainingQty * lot.unitCostEur,
      0
    );
    const avgFifoCostEur = openQty > EPSILON ? openCostBasisEur / openQty : 0;

    // Estado de ventana antiaplicación para futuras ventas
    let washSaleUnlockDate: string | null = null;
    let washSaleStatus: FifoAssetSummary['washSaleStatus'] = 'libre';

    if (!isCrypto && openQty > EPSILON && lastBuyDate) {
      const unlockDate = addDaysUtc(lastBuyDate, WASH_SALE_DAYS + 1);
      washSaleUnlockDate = unlockDate;
      if (unlockDate && refIso < unlockDate) {
        const yearEndIso = `${fiscalYear}-12-31`;
        washSaleStatus =
          unlockDate <= yearEndIso ? 'bloqueada_ventana_anio' : 'bloqueada_fuera_anio';
      } else {
        washSaleStatus = 'libre';
      }
    }

    if (isCrypto) {
      cryptoGainsEur += realizedGainsYearEur;
      cryptoLossesEur += realizedLossesYearEur;
    } else {
      stocksGainsEur += realizedGainsYearEur;
      stocksLossesObtainedEur += realizedLossesYearEur;
      stocksLossesDeferredEur += deferredLossesYearEur;
      stocksLossesComputableEur += computableLossesYearEur;
    }

    totalSalesCount += salesCountYear;

    assets.push({
      isinOrSymbol,
      name,
      category,
      brokers: Array.from(brokersSet),
      openQty,
      openCostBasisEur: round2(openCostBasisEur),
      avgFifoCostEur: round2(avgFifoCostEur),
      realizedGainsYearEur: round2(realizedGainsYearEur),
      realizedLossesYearEur: round2(realizedLossesYearEur),
      realizedNetYearEur: round2(realizedNetYearEur),
      deferredLossesYearEur: round2(deferredLossesYearEur),
      computableLossesYearEur: round2(computableLossesYearEur),
      salesCountYear,
      proceedsYearEur: round2(proceedsYearEur),
      costBasisSoldYearEur: round2(costBasisSoldYearEur),
      lastBuyDate,
      washSaleUnlockDate,
      washSaleStatus,
      openLots: openLots.map((lot) => ({
        ...lot,
        unitCostEur: round2(lot.unitCostEur),
      })),
    });
  }

  assets.sort((a, b) => b.openCostBasisEur - a.openCostBasisEur || a.name.localeCompare(b.name));

  const stocksNetComputableEur = stocksGainsEur - stocksLossesComputableEur;
  const cryptoNetEur = cryptoGainsEur - cryptoLossesEur;
  const totalPatrimonialNetEur = stocksNetComputableEur + cryptoNetEur;

  return {
    fiscalYear,
    stocksGainsEur: round2(stocksGainsEur),
    stocksLossesObtainedEur: round2(stocksLossesObtainedEur),
    stocksLossesDeferredEur: round2(stocksLossesDeferredEur),
    stocksLossesComputableEur: round2(stocksLossesComputableEur),
    stocksNetComputableEur: round2(stocksNetComputableEur),
    cryptoGainsEur: round2(cryptoGainsEur),
    cryptoLossesEur: round2(cryptoLossesEur),
    cryptoNetEur: round2(cryptoNetEur),
    totalPatrimonialNetEur: round2(totalPatrimonialNetEur),
    assets,
    totalSalesCount,
  };
}

interface QuotaCalculation {
  minimoAppliedGeneralEur: number;
  minimoAppliedAhorroEur: number;
  cuotaIntegraGeneralEur: number;
  cuotaIntegraAhorroEur: number;
  cuotaIntegraTotalEur: number;
}

function computeCuotas(
  baseLiquidableGeneralEur: number,
  baseLiquidableAhorroEur: number,
  minimoPersonalTotalEur: number,
  ccaa: ComunidadAutonoma
): QuotaCalculation {
  const blGeneral = Math.max(0, safeNum(baseLiquidableGeneralEur));
  const blAhorro = Math.max(0, safeNum(baseLiquidableAhorroEur));
  const minTotal = Math.max(0, safeNum(minimoPersonalTotalEur));

  const minimoAppliedGeneralEur = Math.min(blGeneral, minTotal);
  const minimoRemaining = Math.max(0, minTotal - minimoAppliedGeneralEur);
  const minimoAppliedAhorroEur = Math.min(blAhorro, minimoRemaining);

  const cuotaIntegraGeneralEur = Math.max(
    0,
    calculateGeneralScaleTax(blGeneral, ccaa) -
      calculateGeneralScaleTax(minimoAppliedGeneralEur, ccaa)
  );
  const cuotaAhorroEstatal = Math.max(
    0,
    round2(calcHalfSavingsTax(blAhorro) - calcHalfSavingsTax(minimoAppliedAhorroEur))
  );
  const cuotaAhorroAutonomica = cuotaAhorroEstatal;
  const cuotaIntegraAhorroEur = round2(cuotaAhorroEstatal + cuotaAhorroAutonomica);
  const cuotaIntegraTotalEur = cuotaIntegraGeneralEur + cuotaIntegraAhorroEur;

  return {
    minimoAppliedGeneralEur,
    minimoAppliedAhorroEur,
    cuotaIntegraGeneralEur,
    cuotaIntegraAhorroEur,
    cuotaIntegraTotalEur,
  };
}

function formatEur(value: number): string {
  return `${round2(value).toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`;
}

/**
 * Cálculo integral de IRPF España (Base General, Base del Ahorro, Art. 20,
 * Mínimos Personales y Familiares, Planes de Pensiones, Rentas Vitalicias,
 * Inmuebles, FIFO + Regla 2 meses, Deducciones, Retenciones y Recomendaciones).
 */
export function calculateFullIrpfReport(
  profile: FiscalProfile,
  referenceDate?: Date
): FullIrpfReport {
  const fiscalYear = profile.fiscalYear;

  // 1. Inmuebles (Base General + Hipoteca vivienda habitual pre-2013)
  let realEstateImputedAndRentNetEur = 0;
  let mortgagePre2013TotalPaidEur = 0;
  let hasIndependentParking = false;
  let hasRentedParkingOrLocal = false;

  for (const item of profile.realEstate ?? []) {
    const effectiveType: RealEstatePropertyType =
      item.propertyType ??
      (item.usage === 'Habitual'
        ? 'Vivienda Habitual'
        : item.usage === 'Segunda Vivienda'
          ? 'Segunda Vivienda'
          : 'Vivienda Alquilada');

    const ownershipPct =
      typeof item.ownershipPct === 'number' && Number.isFinite(item.ownershipPct)
        ? Math.min(100, Math.max(0, item.ownershipPct))
        : 100;
    const daysInYear =
      typeof item.daysInYear === 'number' && Number.isFinite(item.daysInYear)
        ? Math.min(365, Math.max(0, item.daysInYear))
        : 365;

    if (effectiveType === 'Vivienda Habitual' || effectiveType === 'Parking anexo Habitual') {
      // Imputación 0 €; si existe hipoteca pre-2013, acumula base deducible (límite conjunto 9.040 €)
      const mortgagePaid = Math.max(0, safeNum(item.mortgagePre2013PaidEur));
      if (mortgagePaid > 0) {
        mortgagePre2013TotalPaidEur += mortgagePaid;
      }
    } else if (
      effectiveType === 'Segunda Vivienda' ||
      effectiveType === 'Parking / Garaje Independiente'
    ) {
      if (effectiveType === 'Parking / Garaje Independiente') {
        hasIndependentParking = true;
      }
      const rate = item.cadastralRevised ? 0.011 : 0.02;
      realEstateImputedAndRentNetEur +=
        Math.max(0, safeNum(item.cadastralValueEur)) *
        rate *
        (ownershipPct / 100) *
        (daysInYear / 365);
    } else if (effectiveType === 'Vivienda Alquilada') {
      const netRent =
        (safeNum(item.annualRentGrossEur) - safeNum(item.deductibleExpensesEur)) *
        (ownershipPct / 100);
      if (netRent > 0) {
        const reductionPct =
          typeof item.rentalReductionPct === 'number' && Number.isFinite(item.rentalReductionPct)
            ? Math.min(90, Math.max(0, item.rentalReductionPct))
            : item.isHabitualTenantReduction
              ? 50
              : 0;
        realEstateImputedAndRentNetEur += netRent * (1 - reductionPct / 100);
      } else {
        // Permite rendimiento neto negativo realista (gastos > ingresos)
        realEstateImputedAndRentNetEur += netRent;
      }
    } else if (effectiveType === 'Parking / Local Alquilado') {
      hasRentedParkingOrLocal = true;
      const netRent =
        (safeNum(item.annualRentGrossEur) - safeNum(item.deductibleExpensesEur)) *
        (ownershipPct / 100);
      // SIN reducción (0%, no es vivienda habitual)
      realEstateImputedAndRentNetEur += netRent;
    }
  }

  const rawDeduccionViviendaPre2013Eur = Math.min(mortgagePre2013TotalPaidEur, 9040) * 0.15;

  // 2. Base del Ahorro: Intereses/Dividendos bancarios del año + Rentas Vitalicias + FIFO
  let bankInterestsGrossEur = 0;
  let bankInterestsWithholdingEur = 0;
  let capitalMobiliarioUnwithheldEur = 0;
  for (const entry of profile.bankInterests ?? []) {
    if (extractYear(entry.date) !== fiscalYear) continue;
    const gross = Math.max(0, safeNum(entry.grossEur));
    const withholding = Math.max(0, safeNum(entry.withholdingEur));
    bankInterestsGrossEur += gross;
    bankInterestsWithholdingEur += withholding;
    if (withholding <= EPSILON) {
      capitalMobiliarioUnwithheldEur += gross;
    }
  }

  let rentasVitaliciasTaxableEur = 0;
  let rentasVitaliciasExemptEur = 0;
  let rentasVitaliciasWithholdingEur = 0;
  let hasReinvestmentOver65RentaVitalicia = false;
  for (const rv of profile.rentasVitalicias ?? []) {
    const gross = Math.max(0, safeNum(rv.annualGrossEur));
    const withholding = Math.max(0, safeNum(rv.withholdingEur));
    rentasVitaliciasWithholdingEur += withholding;
    if (rv.isReinvestmentOver65) {
      hasReinvestmentOver65RentaVitalicia = true;
    }
    // Art. 25.3 y Art. 38.3 LIRPF: la exención >65 años afecta a la ganancia patrimonial
    // original reinvertida (hasta 240.000 €), NO a los cobros periódicos anuales de la renta.
    const pct = getRentaVitaliciaTaxablePct(rv.ageAtStart);
    const taxable = gross * pct;
    rentasVitaliciasTaxableEur += taxable;
    rentasVitaliciasExemptEur += gross - taxable;
    if (withholding <= EPSILON) {
      capitalMobiliarioUnwithheldEur += taxable;
    }
  }

  const capitalMobiliarioNetEur = bankInterestsGrossEur + rentasVitaliciasTaxableEur;

  // FIFO patrimonial
  const fifo = runFifoEngine(profile.transactions ?? [], fiscalYear, referenceDate);
  const patrimonialRawNet = fifo.totalPatrimonialNetEur;

  // Pérdidas pendientes de los últimos 4 años (Art. 49 LIRPF)
  const eligibleCarryforwardTotal = (profile.carryforwardLosses ?? []).reduce((acc, item) => {
    const ageYears = fiscalYear - item.originYear;
    if (item.originYear < fiscalYear && ageYears <= 4 && safeNum(item.pendingEur) > 0) {
      return acc + safeNum(item.pendingEur);
    }
    return acc;
  }, 0);

  let carryforwardAppliedToGains = 0;
  let patrimonialAfterCarryforward = patrimonialRawNet;

  if (patrimonialRawNet > 0 && eligibleCarryforwardTotal > 0) {
    carryforwardAppliedToGains = Math.min(patrimonialRawNet, eligibleCarryforwardTotal);
    patrimonialAfterCarryforward = patrimonialRawNet - carryforwardAppliedToGains;
  }

  const carryforwardUnusedAfterGains = Math.max(
    0,
    eligibleCarryforwardTotal - carryforwardAppliedToGains
  );

  // Compensación cruzada hasta el 25% del Capital Mobiliario (Art. 49.1.b LIRPF)
  // Incluye pérdidas del ejercicio y, si queda margen del 25%, pérdidas pendientes de los últimos 4 años.
  const maxCrossComp25 = capitalMobiliarioNetEur > 0 ? capitalMobiliarioNetEur * 0.25 : 0;
  const crossCompFromCurrentYear =
    patrimonialAfterCarryforward < 0 && maxCrossComp25 > 0
      ? Math.min(Math.abs(patrimonialAfterCarryforward), maxCrossComp25)
      : 0;
  const remainingCrossCompCapacity = Math.max(0, maxCrossComp25 - crossCompFromCurrentYear);
  const crossCompFromCarryforward =
    carryforwardUnusedAfterGains > 0 && remainingCrossCompCapacity > 0
      ? Math.min(carryforwardUnusedAfterGains, remainingCrossCompCapacity)
      : 0;

  const crossCompensation25Eur = crossCompFromCurrentYear + crossCompFromCarryforward;
  const carryforwardAppliedEur = carryforwardAppliedToGains + crossCompFromCarryforward;

  const uncompensatedYearLoss =
    patrimonialAfterCarryforward < 0
      ? Math.max(0, Math.abs(patrimonialAfterCarryforward) - crossCompFromCurrentYear)
      : 0;
  const carryforwardRemainingEur =
    Math.max(0, eligibleCarryforwardTotal - carryforwardAppliedEur) + uncompensatedYearLoss;

  const baseImponibleAhorroEur = Math.max(
    0,
    capitalMobiliarioNetEur - crossCompensation25Eur + Math.max(0, patrimonialAfterCarryforward)
  );
  const baseLiquidableAhorroEur = baseImponibleAhorroEur;

  // 3. Base General: Trabajo + Rescates Plan de Pensiones + Art. 20 LIRPF
  const fc = profile.familyCare ?? {
    age: 40,
    disabilityLevel: 'Ninguna' as const,
    needsThirdPartyHelp: false,
    dependencyBenefitExemptEur: 0,
    ascendantsOver65Count: 0,
    ascendantsOver75Count: 0,
    ascendantDisabilityDeductionCount: 0,
    donationsEur: 0,
  };
  const pensionPlan = profile.pensionPlan ?? {
    individualContributionEur: 0,
    employerContributionEur: 0,
    rescateCapitalEur: 0,
    rescatePre2007Eligible: false,
    rescateRentaAnualEur: 0,
  };
  const rescateCapitalTaxable =
    Math.max(0, safeNum(pensionPlan.rescateCapitalEur)) *
    (pensionPlan.rescatePre2007Eligible ? 0.6 : 1);
  const widowPensionAnnualEur = Math.max(0, safeNum(fc.widowPensionAnnualEur));
  const workGrossTotalEur =
    Math.max(0, safeNum(profile.workGrossIncomeEur)) +
    widowPensionAnnualEur +
    Math.max(0, safeNum(pensionPlan.rescateRentaAnualEur)) +
    rescateCapitalTaxable;

  const workDeductibleTotalEur = Math.max(0, safeNum(profile.workDeductibleExpensesEur));
  const workNetBeforeArt20Eur = Math.max(0, workGrossTotalEur - workDeductibleTotalEur);

  // Umbral Art. 20 LIRPF (RDL 4/2024 vigente 2025-2026):
  // - Los tramos (14.852 / 17.673,52 / 19.747,50 €) se evalúan sin restar los 2.000 € de gastos generales (Art. 19.2.f).
  // - El límite de 6.500 € en otras rentas se evalúa sobre las rentas del ejercicio ANTES de descontar arrastres de años anteriores.
  const art19GeneralExpenseEur = Math.min(2000, workDeductibleTotalEur);
  const otherWorkDeductibleExpensesEur = Math.max(0, workDeductibleTotalEur - art19GeneralExpenseEur);
  const workNetForArt20BracketsEur = Math.max(0, workGrossTotalEur - otherWorkDeductibleExpensesEur);

  const yearOnlyCrossComp =
    patrimonialRawNet < 0 && capitalMobiliarioNetEur > 0
      ? Math.min(Math.abs(patrimonialRawNet), capitalMobiliarioNetEur * 0.25)
      : 0;
  const savingsIncomeBeforeCarryforwardEur = Math.max(
    0,
    capitalMobiliarioNetEur - yearOnlyCrossComp + Math.max(0, patrimonialRawNet)
  );
  const otherIncomesForArt20 =
    savingsIncomeBeforeCarryforwardEur + realEstateImputedAndRentNetEur;
  const margenHastaArt20LimitEur = Math.max(0, 6500 - otherIncomesForArt20);

  let art20ReductionEur = 0;
  if (
    workNetBeforeArt20Eur > 0 &&
    workNetForArt20BracketsEur < 19747.5 &&
    otherIncomesForArt20 <= 6500
  ) {
    let rawArt20 = 0;
    if (workNetForArt20BracketsEur <= 14852) {
      rawArt20 = 7302;
    } else if (workNetForArt20BracketsEur <= 17673.52) {
      rawArt20 = 7302 - 1.75 * (workNetForArt20BracketsEur - 14852);
    } else {
      rawArt20 = 2364.34 - 1.14 * (workNetForArt20BracketsEur - 17673.52);
    }
    art20ReductionEur = Math.max(0, Math.min(workNetBeforeArt20Eur, rawArt20));
  }
  const art20Applied = art20ReductionEur > EPSILON;

  const workNetReducedEur = Math.max(0, workNetBeforeArt20Eur - art20ReductionEur);
  const baseImponibleGeneralEur = Math.max(0, workNetReducedEur + realEstateImputedAndRentNetEur);

  // Reducción por tributación conjunta (Art. 84.2.3º / 84.2.4º LIRPF)
  // Si hay fallecimiento en el ejercicio (Casilla 0067), la tributación individual es obligatoria (Art. 82.2 LIRPF).
  const hasDeceasedDate = Boolean((fc.deceasedDateInYear || '').trim());
  const jointFilingMode = hasDeceasedDate ? 'individual' : (profile.jointFilingMode ?? 'individual');
  const rawReduccionConjuntaEur =
    jointFilingMode === 'conjunta_matrimonio'
      ? 3400
      : jointFilingMode === 'conjunta_monoparental'
        ? 2150
        : 0;
  const reduccionConjuntaEur = Math.min(baseImponibleGeneralEur, rawReduccionConjuntaEur);
  const baseGeneralAfterConjunta = Math.max(0, baseImponibleGeneralEur - reduccionConjuntaEur);

  // Reducción por aportaciones a Plan de Pensiones (Art. 52 LIRPF)
  const maxWork30 = workNetBeforeArt20Eur * 0.3;
  const indivContributionAllowed = Math.min(
    Math.max(0, safeNum(pensionPlan.individualContributionEur)),
    1500,
    maxWork30
  );
  const employerContributionAllowed = Math.min(
    Math.max(0, safeNum(pensionPlan.employerContributionEur)),
    8500,
    Math.max(0, maxWork30 - indivContributionAllowed)
  );
  const pensionPlanReductionEur = Math.min(
    baseGeneralAfterConjunta,
    indivContributionAllowed + employerContributionAllowed
  );

  const baseLiquidableGeneralEur = Math.max(
    0,
    baseImponibleGeneralEur - reduccionConjuntaEur - pensionPlanReductionEur
  );

  // 4. Mínimos Personales y Familiares (Art. 56-61 LIRPF)
  const minimoContribuyenteEur = 5550;

  let minimoEdadEur = 0;
  if (safeNum(fc.age) >= 75) {
    minimoEdadEur = 1150 + 1400; // 2.550 €
  } else if (safeNum(fc.age) >= 65) {
    minimoEdadEur = 1150;
  }

  let minimoDiscapacidadEur = 0;
  if (fc.disabilityLevel === '33-64%') {
    minimoDiscapacidadEur = 3000 + (fc.needsThirdPartyHelp ? 3000 : 0);
  } else if (fc.disabilityLevel === '>=65%') {
    minimoDiscapacidadEur = 9000 + (fc.needsThirdPartyHelp ? 3000 : 0);
  }

  const minimoAscendientesEur =
    Math.max(0, Math.floor(safeNum(fc.ascendantsOver65Count))) * 1150 +
    Math.max(0, Math.floor(safeNum(fc.ascendantsOver75Count))) * 1400;

  const minimoPersonalTotalEur =
    minimoContribuyenteEur + minimoEdadEur + minimoDiscapacidadEur + minimoAscendientesEur;

  // 5. Cuotas íntegras CON y SIN plan de pensiones (para medir ahorro real exacto)
  const cuotasWithPension = computeCuotas(
    baseLiquidableGeneralEur,
    baseLiquidableAhorroEur,
    minimoPersonalTotalEur,
    profile.ccaa
  );

  const cuotasWithoutPension =
    pensionPlanReductionEur > EPSILON
      ? computeCuotas(
          baseGeneralAfterConjunta,
          baseLiquidableAhorroEur,
          minimoPersonalTotalEur,
          profile.ccaa
        )
      : cuotasWithPension;

  const pensionPlanRealSavingsEur = Math.max(
    0,
    cuotasWithoutPension.cuotaIntegraTotalEur - cuotasWithPension.cuotaIntegraTotalEur
  );

  const minimoSobranteparaAhorro = Math.max(
    0,
    minimoPersonalTotalEur - cuotasWithPension.minimoAppliedGeneralEur
  );
  const margenHastaMinimoAhorroEur = Math.max(
    0,
    minimoSobranteparaAhorro - baseLiquidableAhorroEur
  );

  // 6. Deducciones (Donativos RDL 6/2023 + Ascendiente con discapacidad Art. 81 bis)
  const baseLiquidableTotal = baseLiquidableGeneralEur + baseLiquidableAhorroEur;
  const maxDonationBase = baseLiquidableTotal * 0.1;
  const eligibleDonationBase = Math.min(Math.max(0, safeNum(fc.donationsEur)), maxDonationBase);
  const first250 = Math.min(eligibleDonationBase, 250);
  const restDonations = Math.max(0, eligibleDonationBase - 250);
  const deduccionDonativosEur = first250 * 0.8 + restDonations * 0.4;

  // Deducción autonómica Cataluña por viudedad (150 € general / 300 € con descendientes a cargo, año viudedad + 2 siguientes)
  const widowedYear = fc.widowedYear;
  const isCatalunyaWidowedEligible =
    profile.ccaa === 'Cataluña' &&
    typeof widowedYear === 'number' &&
    Number.isFinite(widowedYear) &&
    fiscalYear >= widowedYear &&
    fiscalYear <= widowedYear + 2;
  const rawDeduccionViudedadCatalunyaEur = isCatalunyaWidowedEligible
    ? fc.widowedWithDependents
      ? 300
      : 150
    : 0;

  // Deducción autonómica Cataluña por alquiler de vivienda habitual como inquilino
  const tenantRentPaidEur = Math.max(0, safeNum(profile.tenantRentPaidEur));
  const totalBaseImponibleForRent = baseImponibleGeneralEur + baseImponibleAhorroEur;
  const isWidowOver65 =
    safeNum(fc.age) >= 65 &&
    (typeof widowedYear === 'number' || widowPensionAnnualEur > 0);
  const isMonoparental = jointFilingMode === 'conjunta_monoparental';
  const meetsCatalunyaRentCondition =
    safeNum(fc.age) <= 32 ||
    isWidowOver65 ||
    fc.disabilityLevel === '>=65%' ||
    isMonoparental;
  const isCatalunyaRentEligible =
    profile.ccaa === 'Cataluña' &&
    tenantRentPaidEur > 0 &&
    totalBaseImponibleForRent <= 20000 &&
    meetsCatalunyaRentCondition;
  const rawDeduccionAlquilerCatalunyaEur = isCatalunyaRentEligible
    ? Math.min(tenantRentPaidEur * 0.1, isMonoparental ? 600 : 300)
    : 0;

  // Deducción por doble imposición internacional (Art. 80 LIRPF · Casilla 0588)
  const foreignDividendsGrossEur = Math.max(0, safeNum(profile.foreignDividendsGrossEur));
  const foreignTaxPaidEur = Math.max(0, safeNum(profile.foreignTaxPaidEur));
  let rawDeduccionDobleImposicion0588Eur = 0;
  if (foreignDividendsGrossEur > 0 && foreignTaxPaidEur > 0 && baseLiquidableAhorroEur > EPSILON) {
    const treatyCappedForeignTax = Math.min(foreignTaxPaidEur, foreignDividendsGrossEur * 0.15);
    const effectiveSavingsRate =
      cuotasWithPension.cuotaIntegraAhorroEur / baseLiquidableAhorroEur;
    const spanishTaxOnForeignDividends = effectiveSavingsRate * foreignDividendsGrossEur;
    rawDeduccionDobleImposicion0588Eur = Math.max(
      0,
      Math.min(treatyCappedForeignTax, spanishTaxOnForeignDividends)
    );
  }

  let remainingQuota = Math.max(0, cuotasWithPension.cuotaIntegraTotalEur - deduccionDonativosEur);

  const deduccionViviendaPre2013Eur = Math.min(rawDeduccionViviendaPre2013Eur, remainingQuota);
  remainingQuota = Math.max(0, remainingQuota - deduccionViviendaPre2013Eur);

  const deduccionViudedadCatalunyaEur = Math.min(rawDeduccionViudedadCatalunyaEur, remainingQuota);
  remainingQuota = Math.max(0, remainingQuota - deduccionViudedadCatalunyaEur);

  const deduccionAlquilerCatalunyaEur = Math.min(rawDeduccionAlquilerCatalunyaEur, remainingQuota);
  remainingQuota = Math.max(0, remainingQuota - deduccionAlquilerCatalunyaEur);

  const deduccionDobleImposicion0588Eur = Math.min(
    rawDeduccionDobleImposicion0588Eur,
    remainingQuota
  );

  const cuotaLiquidaEur = Math.max(
    0,
    cuotasWithPension.cuotaIntegraTotalEur -
      deduccionDonativosEur -
      deduccionViviendaPre2013Eur -
      deduccionViudedadCatalunyaEur -
      deduccionAlquilerCatalunyaEur -
      deduccionDobleImposicion0588Eur
  );

  // Art. 81 bis (100 €/mes = 1.200 €/año por ascendiente o cónyuge con discapacidad >=33% a cargo).
  // Si el cónyuge/ascendiente (o el propio contribuyente) falleció durante el ejercicio, se prorratea automáticamente por los meses vividos (enero hasta el mes de fallecimiento inclusive).
  const art81Count = Math.max(0, Math.floor(safeNum(fc.ascendantDisabilityDeductionCount)));
  let art81Months = 12;
  const deathRefDate = fc.spouseDisabilityDateOfDeath?.trim() || fc.deceasedDateInYear?.trim() || '';
  if (deathRefDate && /^\d{4}-\d{2}-\d{2}$/.test(deathRefDate)) {
    const [dYearStr, dMonthStr] = deathRefDate.split('-');
    const dYear = parseInt(dYearStr, 10);
    const dMonth = parseInt(dMonthStr, 10);
    if (dYear === profile.fiscalYear && dMonth >= 1 && dMonth <= 12) {
      art81Months = dMonth; // Ej: 2026-07-14 -> 7 meses (ene-jul) = 700 €
    } else if (profile.fiscalYear > dYear) {
      art81Months = 0; // En años posteriores al fallecimiento ya no corresponde
    }
  }
  const deduccionAscendienteDiscapacidadEur = art81Count * art81Months * 100;

  // 7. Retenciones y Resultado de la declaración
  const retencionesTotalesEur =
    Math.max(0, safeNum(profile.workWithholdingEur)) +
    bankInterestsWithholdingEur +
    rentasVitaliciasWithholdingEur;

  const resultadoDeclaracionEur =
    cuotaLiquidaEur - retencionesTotalesEur - deduccionAscendienteDiscapacidadEur;

  // 8. Obligación de declarar (Art. 96 LIRPF) y Modelos 720 / 721
  const mustFileReasons: string[] = [];
  const secondPayer = Math.max(0, safeNum(profile.secondPayerIncomeEur));
  if (secondPayer > 2500) {
    if (workGrossTotalEur > 15876) {
      mustFileReasons.push(
        `Rendimientos del trabajo (${formatEur(workGrossTotalEur)}) > 15.876 € con segundo pagador > 2.500 €.`
      );
    }
  } else if (workGrossTotalEur > 22000) {
    mustFileReasons.push(
      `Rendimientos del trabajo (${formatEur(workGrossTotalEur)}) > 22.000 € (un pagador).`
    );
  }

  if (capitalMobiliarioNetEur > 1600) {
    mustFileReasons.push(
      `Capital mobiliario (${formatEur(capitalMobiliarioNetEur)}) > 1.600 € anuales.`
    );
  }
  if (capitalMobiliarioUnwithheldEur > 1000) {
    mustFileReasons.push(
      `Capital mobiliario sin retención (${formatEur(capitalMobiliarioUnwithheldEur)}) > 1.000 € anuales.`
    );
  }

  const grossPatrimonialGains = fifo.stocksGainsEur + fifo.cryptoGainsEur;
  const computablePatrimonialLosses = fifo.stocksLossesComputableEur + fifo.cryptoLossesEur;
  if (grossPatrimonialGains + realEstateImputedAndRentNetEur > 1000) {
    mustFileReasons.push(
      `Ganancias patrimoniales e inmuebles (${formatEur(grossPatrimonialGains + realEstateImputedAndRentNetEur)}) > 1.000 €.`
    );
  }
  if (computablePatrimonialLosses >= 500) {
    mustFileReasons.push(
      `Pérdidas patrimoniales computables (${formatEur(computablePatrimonialLosses)}) >= 500 €.`
    );
  }

  const mustFileReturn = mustFileReasons.length > 0;
  const modelo720Alert = safeNum(profile.foreignSecuritiesValueEur) > 50000;
  const modelo721Alert = safeNum(profile.foreignCryptoValueEur) > 50000;

  // 9. Recomendaciones inteligentes (OptimizationTip[])
  const tips: OptimizationTip[] = [];

  // Tip Art. 20 LIRPF (umbral 6.500 €)
  if (workNetBeforeArt20Eur > 0 && workNetForArt20BracketsEur < 19747.5) {
    if (art20Applied) {
      if (margenHastaArt20LimitEur < 1500) {
        tips.push({
          id: 'art20-near-limit',
          severity: 'warning',
          title: 'Atención al límite de 6.500 € del Art. 20 LIRPF',
          detail: `Te quedan solo ${formatEur(margenHastaArt20LimitEur)} de margen en rentas del ahorro/inmuebles antes de perder la reducción del trabajo de ${formatEur(art20ReductionEur)}. Evita materializar plusvalías innecesarias este año.`,
        });
      } else {
        tips.push({
          id: 'art20-active-ok',
          severity: 'success',
          title: `Reducción Art. 20 activa (${formatEur(art20ReductionEur)})`,
          detail: `Tienes ${formatEur(margenHastaArt20LimitEur)} de margen en rentas distintas del trabajo antes de alcanzar el tope de 6.500 € que anularía esta reducción.`,
        });
      }
    } else if (otherIncomesForArt20 > 6500) {
      const potentialArt20 =
        workNetForArt20BracketsEur <= 14852
          ? Math.min(workNetBeforeArt20Eur, 7302)
          : workNetForArt20BracketsEur <= 17673.52
            ? Math.min(workNetBeforeArt20Eur, 7302 - 1.75 * (workNetForArt20BracketsEur - 14852))
            : Math.min(
                workNetBeforeArt20Eur,
                Math.max(0, 2364.34 - 1.14 * (workNetForArt20BracketsEur - 17673.52))
              );
      tips.push({
        id: 'art20-lost',
        severity: 'danger',
        title: 'Has perdido la reducción Art. 20 al superar 6.500 € en otras rentas',
        detail: `Tus rentas del ahorro e inmuebles suman ${formatEur(otherIncomesForArt20)} (superan 6.500 €), perdiendo una reducción de base general de ${formatEur(potentialArt20)}. Si puedes compensar plusvalías con pérdidas latentes sin regla de 2 meses, podrías recuperarla.`,
      });
    }
  }

  // Tip margen hasta mínimo exento en ahorro
  if (margenHastaMinimoAhorroEur > 50) {
    tips.push({
      id: 'minimo-ahorro-margin',
      severity: 'success',
      title: `Margen libre de impuestos en ahorro: ${formatEur(margenHastaMinimoAhorroEur)}`,
      detail: `Tu mínimo personal y familiar sobrante cubre todavía ${formatEur(margenHastaMinimoAhorroEur)} adicionales en Base del Ahorro al 0% de IRPF (ideal para aflorar plusvalías latentes o cobrar intereses sin pagar impuestos).`,
      estimatedSavingsEur: round2(margenHastaMinimoAhorroEur * 0.19),
    });
  }

  // Tip Plan de Pensiones
  const totalPensionContribution =
    Math.max(0, safeNum(pensionPlan.individualContributionEur)) +
    Math.max(0, safeNum(pensionPlan.employerContributionEur));
  if (totalPensionContribution > 0) {
    if (pensionPlanRealSavingsEur <= 0.01) {
      tips.push({
        id: 'pension-zero-savings',
        severity: 'warning',
        title: 'Tu aportación al Plan de Pensiones ahorra 0 € de IRPF',
        detail: `Aunque aportas ${formatEur(totalPensionContribution)}, tu cuota íntegra ya está absorbida por el Art. 20 y el mínimo personal. Aportar en estas condiciones inmoviliza capital sin ventaja fiscal y tributará al rescatarlo.`,
      });
    } else {
      const effectivePct = (pensionPlanRealSavingsEur / totalPensionContribution) * 100;
      tips.push({
        id: 'pension-savings-ok',
        severity: 'success',
        title: `Ahorro real por Plan de Pensiones: ${formatEur(pensionPlanRealSavingsEur)}`,
        detail: `Tu aportación de ${formatEur(totalPensionContribution)} reduce tu cuota íntegra en ${formatEur(pensionPlanRealSavingsEur)} (retorno fiscal inmediato del ${effectivePct.toFixed(1)}%).`,
        estimatedSavingsEur: round2(pensionPlanRealSavingsEur),
      });
    }
  } else if (baseLiquidableGeneralEur > minimoPersonalTotalEur + 5000 && maxWork30 >= 500) {
    const sampleContribution = Math.min(1500, maxWork30, baseLiquidableGeneralEur - minimoPersonalTotalEur);
    const simCuotas = computeCuotas(
      baseLiquidableGeneralEur - sampleContribution,
      baseLiquidableAhorroEur,
      minimoPersonalTotalEur,
      profile.ccaa
    );
    const potentialSavings = Math.max(
      0,
      cuotasWithPension.cuotaIntegraTotalEur - simCuotas.cuotaIntegraTotalEur
    );
    if (potentialSavings > 100) {
      tips.push({
        id: 'pension-opportunity',
        severity: 'info',
        title: `Oportunidad: Plan de Pensiones hasta ${formatEur(sampleContribution)}`,
        detail: `Con tu tipo marginal en Base General, aportar ${formatEur(sampleContribution)} antes del 31 de diciembre te ahorraría aproximadamente ${formatEur(potentialSavings)} en esta declaración.`,
        estimatedSavingsEur: round2(potentialSavings),
      });
    }
  }

  // Tip Regla Antiaplicación 2 meses (Wash Sale)
  if (fifo.stocksLossesDeferredEur > 0) {
    tips.push({
      id: 'wash-sale-deferred',
      severity: 'warning',
      title: `Pérdidas bloqueadas por Regla de 2 meses: ${formatEur(fifo.stocksLossesDeferredEur)}`,
      detail: `Por el Art. 33.5.f LIRPF, ${formatEur(fifo.stocksLossesDeferredEur)} en pérdidas de acciones/ETFs quedan diferidas al haber comprado valores homogéneos en ±2 meses. No se pierden: las podrás integrar cuando vendas los lotes recomprados.`,
    });
  }

  // Tip Compensación cruzada 25% o guardar pérdidas
  if (crossCompensation25Eur > 0) {
    tips.push({
      id: 'cross-comp-25',
      severity: 'success',
      title: `Compensación cruzada 25% aplicada: ${formatEur(crossCompensation25Eur)}`,
      detail: `Tus pérdidas patrimoniales han compensado ${formatEur(crossCompensation25Eur)} de intereses/dividendos (límite legal 25% del capital mobiliario).`,
      estimatedSavingsEur: round2(crossCompensation25Eur * 0.19),
    });
  }
  if (carryforwardRemainingEur > 0) {
    tips.push({
      id: 'carryforward-remaining',
      severity: 'info',
      title: `Bolsa de pérdidas para los próximos 4 años: ${formatEur(carryforwardRemainingEur)}`,
      detail: `Dispones de ${formatEur(carryforwardRemainingEur)} pendientes de compensar en los 4 ejercicios siguientes. Evita malgastarlas en ejercicios donde tu Base del Ahorro ya esté cubierta por el mínimo personal.`,
    });
  }

  // Tip Rentas Vitalicias y >65 años
  if (rentasVitaliciasExemptEur > 0) {
    tips.push({
      id: 'renta-vitalicia-exempt',
      severity: 'success',
      title: `Rentas vitalicias: ${formatEur(rentasVitaliciasExemptEur)} exentos de IRPF`,
      detail: `Gracias a los porcentajes reducidos del Art. 25.3 LIRPF, solo tributas por ${formatEur(rentasVitaliciasTaxableEur)} de tus rentas vitalicias.`,
    });
  } else if (safeNum(fc.age) >= 65 && grossPatrimonialGains > 10000) {
    const pct = Math.round(getRentaVitaliciaTaxablePct(fc.age) * 100);
    tips.push({
      id: 'renta-vitalicia-over65',
      severity: 'info',
      title: 'Exención >65 años por reinversión en Renta Vitalicia (Art. 38.3)',
      detail: `Al tener ${fc.age} años, puedes dejar exentas ganancias patrimoniales (hasta 240.000 € de importe reinvertido en 6 meses) constituyendo una renta vitalicia que además solo tributaría al ${pct}% de su rendimiento.`,
    });
  }

  if (hasReinvestmentOver65RentaVitalicia) {
    tips.push({
      id: 'renta-vitalicia-reinvestment-over65-info',
      severity: 'info',
      title: 'Reinversión >65 años en Renta Vitalicia (Art. 38.3 LIRPF)',
      detail: `La exención del Art. 38.3 LIRPF (hasta 240.000 €) aplica a la ganancia patrimonial original reinvertida al constituir la renta, pero los cobros periódicos anuales sí tributan en Base del Ahorro según el porcentaje reducido por edad del Art. 25.3 LIRPF.`,
    });
  }

  // Tip Ayudas de Dependencia exentas (Art. 7 LIRPF)
  if (safeNum(fc.dependencyBenefitExemptEur) > 0) {
    tips.push({
      id: 'dependency-exempt',
      severity: 'success',
      title: `Ayudas de dependencia exentas: ${formatEur(fc.dependencyBenefitExemptEur)}`,
      detail: `Las prestaciones de la Ley de Dependencia / PECEF (${formatEur(fc.dependencyBenefitExemptEur)}) están 100% exentas (Art. 7 LIRPF) y no computan en tu Base General ni afectan al límite del Art. 20.`,
    });
  }

  // Tip Fallecimiento en el ejercicio (casilla 0067 + Sucesiones + Modelo H-100)
  const deceasedDateRaw = (fc.deceasedDateInYear || '').trim();
  if (deceasedDateRaw) {
    const deceasedEs = formatEsDate(deceasedDateRaw);
    const sucesionesDeadlineIso = addMonthsUtc(deceasedDateRaw, 6);
    const sucesionesDeadlineEs = sucesionesDeadlineIso ? formatEsDate(sucesionesDeadlineIso) : null;
    tips.push({
      id: 'deceased-in-year',
      severity: 'warning',
      title: `Fallecimiento en el ejercicio (${deceasedEs} · Casilla 0067)`,
      detail: `El periodo impositivo finaliza el ${deceasedEs} (indicar en casilla 0067) con tributación individual obligatoria. Los mínimos personales y por edad (${formatEur(minimoPersonalTotalEur)}) se aplican ENTEROS y NO se prorratean por días.${
        sucesionesDeadlineEs
          ? ` Recuerda el plazo legal de 6 meses para liquidar el Impuesto de Sucesiones: hasta el ${sucesionesDeadlineEs} (prorrogable 6 meses más si se pide en los primeros 5 meses).`
          : ''
      }`,
    });

    if (resultadoDeclaracionEur < 0) {
      const refund = Math.abs(resultadoDeclaracionEur);
      tips.push({
        id: 'deceased-h100-refund',
        severity: 'success',
        title: `Devolución para herederos: presentar Modelo H-100 (${formatEur(refund)})`,
        detail: `Al resultar la declaración del fallecido a devolver (${formatEur(refund)}), los herederos pueden solicitar el abono presentando el Modelo H-100 ante la AEAT junto con certificado de defunción, libro de familia, últimas voluntades y testamento o declaración de herederos.`,
        estimatedSavingsEur: round2(refund),
      });
    }
  }

  // Tip Deducción autonómica Cataluña por viudedad
  if (deduccionViudedadCatalunyaEur > 0 && typeof widowedYear === 'number') {
    const hasOwnAndWidowPension =
      safeNum(profile.workGrossIncomeEur) > 0 && widowPensionAnnualEur > 0;
    tips.push({
      id: 'widowed-catalunya-deduction',
      severity: 'success',
      title: `Deducción autonómica Cataluña por viudedad: ${formatEur(deduccionViudedadCatalunyaEur)}`,
      detail: `Aplicada la deducción autonómica de Cataluña por quedar viudo/a (${
        fc.widowedWithDependents ? '300 € con descendientes a cargo' : '150 € tarifa general'
      }), válida en los ejercicios ${widowedYear}, ${widowedYear + 1} y ${widowedYear + 2}.${
        hasOwnAndWidowPension
          ? ' Además, si tanto tu pensión propia como la pensión de viudedad las abona la Seguridad Social (INSS), computan como un solo pagador a efectos de la obligación de declarar (límite 22.000 €).'
          : ''
      }`,
      estimatedSavingsEur: round2(deduccionViudedadCatalunyaEur),
    });
  }

  // Tip Herencia recibida (exenta en IRPF, tributa en Sucesiones)
  const inheritanceValue = Math.max(0, safeNum(fc.inheritanceReceivedValueEur));
  if (inheritanceValue > 0) {
    tips.push({
      id: 'inheritance-exempt-irpf',
      severity: 'info',
      title: `Herencia recibida (${formatEur(inheritanceValue)}): 0,00 € en el IRPF`,
      detail: `La herencia tributa 0,00 € en el IRPF: va por el Impuesto sobre Sucesiones y Donaciones (con bonificación del 99% para el cónyuge en Cataluña). Además, la "plusvalía del muerto" está exenta en el IRPF del fallecido (Art. 33.3.b LIRPF) y la renuncia pura y simple a la legítima en Cataluña no genera ganancia en IRPF ni tributa como donación.`,
    });
  }

  // Tip Devolución voluntaria si no está obligado a declarar
  if (!mustFileReturn && resultadoDeclaracionEur < -1) {
    const refund = Math.abs(resultadoDeclaracionEur);
    tips.push({
      id: 'voluntary-refund',
      severity: 'success',
      title: `No obligado a declarar, pero te devuelven ${formatEur(refund)}`,
      detail: `Aunque no superas los límites legales del Art. 96 LIRPF, te conviene presentar la declaración para recuperar ${formatEur(refund)} en retenciones y/o deducciones reembolsables.`,
      estimatedSavingsEur: round2(refund),
    });
  }

  // Tip Modelos 720 y 721
  if (modelo720Alert || modelo721Alert) {
    const models = [
      modelo720Alert ? 'Modelo 720 (valores/cuentas en el extranjero > 50.000 €)' : null,
      modelo721Alert ? 'Modelo 721 (criptomonedas en el extranjero > 50.000 €)' : null,
    ]
      .filter(Boolean)
      .join(' y ');
    tips.push({
      id: 'foreign-models-alert',
      severity: 'danger',
      title: 'Obligación informativa en el extranjero (plazo 31 de marzo)',
      detail: `Superas el umbral de 50.000 € para ${models}. Recuerda presentar la declaración informativa correspondiente antes del 31 de marzo del año siguiente.`,
    });
  }

  // Tip Hipoteca vivienda habitual pre-2013 (DT 18ª LIRPF)
  if (deduccionViviendaPre2013Eur > 0) {
    const remainingMortgageCap = Math.max(0, 9040 - mortgagePre2013TotalPaidEur);
    tips.push({
      id: 'mortgage-pre2013-applied',
      severity: 'success',
      title: `Deducción hipoteca vivienda habitual pre-2013: ${formatEur(deduccionViviendaPre2013Eur)}`,
      detail: `Aplicado el 15% sobre ${formatEur(Math.min(mortgagePre2013TotalPaidEur, 9040))} pagados en hipoteca pre-2013 (límite 9.040 €/año = máx. 1.356 €).${
        remainingMortgageCap > 100
          ? ` Amortizar ${formatEur(remainingMortgageCap)} extra antes del 31/12 te generaría hasta ${formatEur(remainingMortgageCap * 0.15)} de ahorro fiscal adicional.`
          : ''
      }`,
      estimatedSavingsEur: round2(deduccionViviendaPre2013Eur),
    });
  }

  // Tips Parkings / Garajes (anexo habitual vs independiente vs alquilado)
  if (hasIndependentParking) {
    tips.push({
      id: 'parking-independent-check',
      severity: 'info',
      title: 'Parking / garaje independiente con imputación de rentas',
      detail: `Si la plaza de parking se adquirió conjuntamente con tu vivienda habitual (en el mismo edificio, máx. 2 plazas), puedes clasificarla como "Parking anexo Habitual" para que impute 0,00 € en IRPF.`,
    });
  }
  if (hasRentedParkingOrLocal) {
    tips.push({
      id: 'parking-rented-iva-note',
      severity: 'info',
      title: 'Parking / local alquilado sin reducción de vivienda',
      detail: `El alquiler de parkings o locales tributa al 100% de su rendimiento neto (sin reducción del 50%-90% de vivienda habitual). Recuerda que alquilar una plaza de garaje suelta suele estar sujeto al 21% de IVA (Modelo 303).`,
    });
  }

  // Tip Deducción alquiler Cataluña como inquilino
  if (deduccionAlquilerCatalunyaEur > 0) {
    tips.push({
      id: 'rent-catalunya-applied',
      severity: 'success',
      title: `Deducción autonómica Cataluña por alquiler: ${formatEur(deduccionAlquilerCatalunyaEur)}`,
      detail: `Aplicado el 10% del alquiler pagado (${formatEur(tenantRentPaidEur)}) con límite de ${isMonoparental ? '600 € (familia monoparental)' : '300 €'}. Conserva el NIF del arrendador y el resguardo del depósito de fianza en el INCASÒL.`,
      estimatedSavingsEur: round2(deduccionAlquilerCatalunyaEur),
    });
  }

  // Tip Doble Imposición Internacional (Casilla 0588)
  if (deduccionDobleImposicion0588Eur > 0) {
    const excessForeignTax = Math.max(0, foreignTaxPaidEur - foreignDividendsGrossEur * 0.15);
    tips.push({
      id: 'double-taxation-0588',
      severity: 'success',
      title: `Doble imposición internacional (Casilla 0588): ${formatEur(deduccionDobleImposicion0588Eur)}`,
      detail: `Recuperas ${formatEur(deduccionDobleImposicion0588Eur)} por retenciones en origen sobre dividendos extranjeros (${formatEur(foreignDividendsGrossEur)} brutos, límite Art. 80 LIRPF y tope convenio 15%).${
        excessForeignTax > 1
          ? ` Atención: hay ${formatEur(excessForeignTax)} retenidos por encima del 15% de convenio que no se recuperan en Renta y deben reclamarse a la hacienda extranjera (verifica tener activo el formulario W-8BEN en tu bróker).`
          : ''
      }`,
      estimatedSavingsEur: round2(deduccionDobleImposicion0588Eur),
    });
  }

  // Tip Tributación Conjunta (Art. 84)
  if (reduccionConjuntaEur > 0) {
    tips.push({
      id: 'joint-filing-applied',
      severity: 'info',
      title: `Reducción por tributación conjunta aplicada: ${formatEur(reduccionConjuntaEur)}`,
      detail: `Aplicada la reducción del Art. 84 LIRPF (${jointFilingMode === 'conjunta_matrimonio' ? '3.400 € matrimonio' : '2.150 € unidad monoparental'}) sobre la Base Imponible General. Compara siempre con la modalidad individual antes de confirmar el borrador.`,
    });
  }

  // Tip Régimen Foral
  if (profile.ccaa === 'País Vasco / Navarra (Foral)') {
    tips.push({
      id: 'foral-reference-note',
      severity: 'info',
      title: 'Estimación orientativa en Régimen Foral',
      detail: `País Vasco y Navarra disponen de normativa y escalas forales propias. Este cálculo utiliza la escala estatal de referencia como estimación orientativa.`,
    });
  }

  return {
    fiscalYear,
    // Base General
    workGrossTotalEur: round2(workGrossTotalEur),
    workNetBeforeArt20Eur: round2(workNetBeforeArt20Eur),
    art20Applied,
    art20ReductionEur: round2(art20ReductionEur),
    workNetReducedEur: round2(workNetReducedEur),
    realEstateImputedAndRentNetEur: round2(realEstateImputedAndRentNetEur),
    baseImponibleGeneralEur: round2(baseImponibleGeneralEur),
    reduccionConjuntaEur: round2(reduccionConjuntaEur),
    pensionPlanReductionEur: round2(pensionPlanReductionEur),
    pensionPlanRealSavingsEur: round2(pensionPlanRealSavingsEur),
    baseLiquidableGeneralEur: round2(baseLiquidableGeneralEur),
    // Base Ahorro
    bankInterestsGrossEur: round2(bankInterestsGrossEur),
    rentasVitaliciasTaxableEur: round2(rentasVitaliciasTaxableEur),
    rentasVitaliciasExemptEur: round2(rentasVitaliciasExemptEur),
    capitalMobiliarioNetEur: round2(capitalMobiliarioNetEur),
    fifo,
    carryforwardAppliedEur: round2(carryforwardAppliedEur),
    carryforwardRemainingEur: round2(carryforwardRemainingEur),
    crossCompensation25Eur: round2(crossCompensation25Eur),
    baseImponibleAhorroEur: round2(baseImponibleAhorroEur),
    baseLiquidableAhorroEur: round2(baseLiquidableAhorroEur),
    // Mínimos personales y familiares
    minimoContribuyenteEur: round2(minimoContribuyenteEur),
    minimoEdadEur: round2(minimoEdadEur),
    minimoDiscapacidadEur: round2(minimoDiscapacidadEur),
    minimoAscendientesEur: round2(minimoAscendientesEur),
    minimoPersonalTotalEur: round2(minimoPersonalTotalEur),
    minimoAppliedGeneralEur: round2(cuotasWithPension.minimoAppliedGeneralEur),
    minimoAppliedAhorroEur: round2(cuotasWithPension.minimoAppliedAhorroEur),
    // Cuotas y resultado
    cuotaIntegraGeneralEur: round2(cuotasWithPension.cuotaIntegraGeneralEur),
    cuotaIntegraAhorroEur: round2(cuotasWithPension.cuotaIntegraAhorroEur),
    cuotaIntegraTotalEur: round2(cuotasWithPension.cuotaIntegraTotalEur),
    deduccionDonativosEur: round2(deduccionDonativosEur),
    deduccionViviendaPre2013Eur: round2(deduccionViviendaPre2013Eur),
    deduccionViudedadCatalunyaEur: round2(deduccionViudedadCatalunyaEur),
    deduccionAlquilerCatalunyaEur: round2(deduccionAlquilerCatalunyaEur),
    deduccionDobleImposicion0588Eur: round2(deduccionDobleImposicion0588Eur),
    deduccionAscendienteDiscapacidadEur: round2(deduccionAscendienteDiscapacidadEur),
    cuotaLiquidaEur: round2(cuotaLiquidaEur),
    retencionesTotalesEur: round2(retencionesTotalesEur),
    resultadoDeclaracionEur: round2(resultadoDeclaracionEur),
    // Umbrales y avisos
    mustFileReturn,
    mustFileReasons,
    modelo720Alert,
    modelo721Alert,
    margenHastaArt20LimitEur: round2(margenHastaArt20LimitEur),
    margenHastaMinimoAhorroEur: round2(margenHastaMinimoAhorroEur),
    tips,
  };
}
