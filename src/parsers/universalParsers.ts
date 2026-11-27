import type {
  AssetCategory,
  BankInterestEntry,
  BrokerTransaction,
  FiscalProfile,
  FullIrpfReport,
  SupportedSource,
} from '../types/fiscal';

export interface UniversalParseResult {
  detectedFormat: string;
  transactions: BrokerTransaction[];
  bankInterests: BankInterestEntry[];
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Utilidades base de parseo (números ES/EN, fechas, CSV RFC-4180)
// ---------------------------------------------------------------------------

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parsea importes en formato europeo (1.234,56) o anglosajón (1,234.56),
 * tolerando símbolos de divisa, espacios no rompibles y paréntesis contables.
 */
export function parseLocaleNumber(raw: string | undefined | null): number {
  if (!raw) return NaN;
  let cleaned = raw
    .replace(/\u00A0/g, ' ')
    .replace(/[€$£¥]/g, '')
    .replace(/\b(EUR|USD|GBP|CHF|USDT|USDC)\b/gi, '')
    .replace(/%/g, '')
    .trim();

  if (!cleaned || cleaned === '-' || cleaned === '--') return NaN;

  let isNegative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  cleaned = cleaned.replace(/\s+/g, '');
  if (cleaned.startsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (!cleaned) return NaN;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      // Formato europeo: 1.234,56
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato inglés: 1,234.56
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    if (commaCount > 1) {
      // Múltiples comas = separador de miles inglés (1,234,567)
      cleaned = cleaned.replace(/,/g, '');
    } else {
      // Una sola coma = separador decimal europeo (123,45 o 0,125)
      cleaned = cleaned.replace(',', '.');
    }
  } else if (hasDot) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      // Múltiples puntos = separador de miles europeo (1.234.567)
      cleaned = cleaned.replace(/\./g, '');
    }
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return NaN;
  return isNegative ? -parsed : parsed;
}

/**
 * Convierte fechas habituales de brókers y bancos a YYYY-MM-DD (+ HH:MM opcional).
 */
export function parseDateToIso(raw: string | undefined | null): { date: string; time?: string } | null {
  if (!raw) return null;
  const s = raw.trim().replace(/^"+|"+$/g, '');
  if (!s) return null;

  // Extraer hora si existe
  const timeMatch = s.match(/(\d{1,2}:\d{2})(?::\d{2})?/);
  const time = timeMatch ? timeMatch[1].padStart(5, '0') : undefined;

  // 1) YYYY-MM-DD o YYYY/MM/DD o YYYY.MM.DD
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (year >= 1990 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        time,
      };
    }
  }

  // 2) DD-MM-YYYY o DD/MM/YYYY o DD.MM.YYYY (y fallback MM/DD/YYYY si el segundo campo > 12)
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;

    let day = p1;
    let month = p2;
    if (p2 > 12 && p1 <= 12) {
      // Formato US MM/DD/YYYY
      month = p1;
      day = p2;
    }

    if (year >= 1990 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        time,
      };
    }
  }

  // 3) Fallback Date.parse para formatos ISO con T/Z o nombres de mes en inglés
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const year = d.getUTCFullYear();
    if (year >= 1990 && year <= 2100) {
      const month = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      const hh = String(d.getUTCHours()).padStart(2, '0');
      const mm = String(d.getUTCMinutes()).padStart(2, '0');
      return {
        date: `${year}-${month}-${day}`,
        time: time ?? (hh !== '00' || mm !== '00' ? `${hh}:${mm}` : undefined),
      };
    }
  }

  return null;
}

function countDelimiterOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      count++;
    }
  }
  return count;
}

export function detectDelimiter(csvText: string): ',' | ';' | '\t' {
  const sampleLines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 12);

  const candidates: Array<',' | ';' | '\t'> = [';', ',', '\t'];
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => countDelimiterOutsideQuotes(line, delim));
    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;
    const avg = nonZero.reduce((a, b) => a + b, 0) / sampleLines.length;
    const firstLineBonus = counts[0] > 0 ? 1.5 : 0;
    const score = avg + firstLineBonus;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }

  return best;
}

export function parseCsvRows(csvText: string, delimiter: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  return rows;
}

function findHeaderIndex(headers: string[], aliases: string[], exactOnly = false): number {
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h === alias);
    if (idx !== -1) return idx;
  }
  if (exactOnly) return -1;
  for (const alias of aliases) {
    const idx = headers.findIndex((h) => h.includes(alias));
    if (idx !== -1) return idx;
  }
  return -1;
}

function findAllHeaderIndices(headers: string[], aliases: string[]): number[] {
  const result: number[] = [];
  headers.forEach((h, idx) => {
    if (aliases.some((alias) => h === alias || h.includes(alias))) {
      result.push(idx);
    }
  });
  return result;
}

function makeTxId(prefix: string, date: string, asset: string, qty: number, netEur: number, index: number): string {
  const cleanAsset = asset.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
  return `${prefix}-${date}-${cleanAsset}-${Math.round(qty * 10000)}-${Math.round(netEur * 100)}-${index}`;
}

function inferStockOrFundCategory(name: string, isin: string): AssetCategory {
  const n = normText(name);
  if (
    !n.includes('etf') &&
    (n.includes('fondo') ||
      n.includes('f.i.') ||
      n.includes('index fund') ||
      n.includes('inv eur') ||
      n.includes('sicav') ||
      n.includes('moneymarket'))
  ) {
    return 'Fondos';
  }
  if (isin && /^(BTC|ETH|SOL|ADA|XRP|DOT|LTC|AVAX|MATIC|LINK|DOGE)$/i.test(isin.trim())) {
    return 'Cripto';
  }
  return 'Acciones/ETFs';
}

function isForeignByBroker(broker: SupportedSource): boolean {
  const spanishBrokers: SupportedSource[] = ['MyInvestor', 'Renta 4', 'Bit2Me', 'Banco Español'];
  return !spanishBrokers.includes(broker);
}

function normalizeCryptoSymbol(rawPairOrAsset: string): string {
  let s = rawPairOrAsset.trim().toUpperCase();
  if (!s) return 'CRYPTO';

  // Pares tipo BTC/EUR, BTC-EUR, ETH_EUR
  if (s.includes('/') || s.includes('-') || s.includes('_')) {
    s = s.split(/[/_-]/)[0];
  } else {
    // Quitar moneda cotizada al final (EUR, USD, USDT, USDC, ZEUR, ZUSD)
    s = s.replace(/(ZEUR|ZUSD|EUR|USDT|USDC|USD|GBP)$/i, '');
  }

  // Prefijos Kraken clásicos (XXBT -> BTC, XETH -> ETH, XLTC -> LTC, XXRP -> XRP, XDG -> DOGE)
  const krakenMap: Record<string, string> = {
    XXBT: 'BTC',
    XBT: 'BTC',
    XETH: 'ETH',
    XLTC: 'LTC',
    XXRP: 'XRP',
    XXLM: 'XLM',
    XDG: 'DOGE',
    XXDG: 'DOGE',
    ZGBP: 'GBP',
  };
  if (krakenMap[s]) return krakenMap[s];
  if (s.length === 4 && s.startsWith('X')) {
    return s.slice(1);
  }
  return s || rawPairOrAsset.trim().toUpperCase();
}

// ---------------------------------------------------------------------------
// 1. Parser DEGIRO Transactions.csv (ES / EN)
// ---------------------------------------------------------------------------

function isDegiroCsv(headers: string[], fileName?: string): boolean {
  const hasDate = findHeaderIndex(headers, ['fecha', 'date']) !== -1;
  const hasIsin = findHeaderIndex(headers, ['isin'], true) !== -1;
  const hasQty = findHeaderIndex(headers, ['numero', 'quantity', 'cantidad']) !== -1;
  const hasTotalEur =
    findHeaderIndex(headers, ['total eur', 'total']) !== -1 &&
    (findHeaderIndex(headers, ['bolsa de referencia', 'reference exchange', 'id orden', 'order id', 'autofx']) !== -1 ||
      (fileName ? normText(fileName).includes('degiro') || normText(fileName).includes('transactions') : false));
  return hasDate && hasIsin && hasQty && hasTotalEur;
}

function parseDegiroCsv(rows: string[][], headers: string[]): UniversalParseResult {
  const warnings: string[] = [];
  const transactions: BrokerTransaction[] = [];

  const dateIdx = findHeaderIndex(headers, ['fecha', 'date']);
  const timeIdx = findHeaderIndex(headers, ['hora', 'time']);
  const productIdx = findHeaderIndex(headers, ['producto', 'product', 'nombre', 'name']);
  const isinIdx = findHeaderIndex(headers, ['isin'], true);
  const exchangeIdx = findHeaderIndex(headers, ['bolsa de referencia', 'reference exchange', 'centro de ejecucion', 'venue']);
  const qtyIdx = findHeaderIndex(headers, ['numero', 'quantity', 'cantidad']);
  const priceIdx = findHeaderIndex(headers, ['precio', 'price']);
  const valueEurIdx = findHeaderIndex(headers, ['valor eur', 'value eur']);
  const totalEurIdx = findHeaderIndex(headers, ['total eur', 'total']);
  const feeIndices = findAllHeaderIndices(headers, [
    'costes de transaccion',
    'transaction and/or third party',
    'transaction costs',
    'comisiones',
    'autofx',
  ]);

  let skippedMalformed = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const parsedDate = parseDateToIso(r[dateIdx]);
    const isin = (r[isinIdx] || '').trim().toUpperCase();
    const qty = parseLocaleNumber(r[qtyIdx]);

    if (!parsedDate || !isin || !Number.isFinite(qty) || qty === 0) {
      skippedMalformed++;
      continue;
    }

    const name = (r[productIdx] || isin).trim();
    const time = timeIdx !== -1 && r[timeIdx] ? r[timeIdx].trim().slice(0, 5) : parsedDate.time;
    const exchange = exchangeIdx !== -1 && r[exchangeIdx] ? r[exchangeIdx].trim() : undefined;

    let feesEur = 0;
    for (const fIdx of feeIndices) {
      const val = parseLocaleNumber(r[fIdx]);
      if (Number.isFinite(val)) {
        feesEur += Math.abs(val);
      }
    }
    feesEur = round2(feesEur);

    let netEur = parseLocaleNumber(r[totalEurIdx]);
    const valueEur = valueEurIdx !== -1 ? parseLocaleNumber(r[valueEurIdx]) : NaN;
    const rawPrice = priceIdx !== -1 ? parseLocaleNumber(r[priceIdx]) : NaN;

    if (!Number.isFinite(netEur)) {
      if (Number.isFinite(valueEur)) {
        netEur = qty > 0 ? -(Math.abs(valueEur) + feesEur) : Math.abs(valueEur) - feesEur;
      } else if (Number.isFinite(rawPrice)) {
        const gross = Math.abs(qty * rawPrice);
        netEur = qty > 0 ? -(gross + feesEur) : gross - feesEur;
      } else {
        skippedMalformed++;
        continue;
      }
    } else {
      // Garantizar convención de signo: compra < 0, venta > 0
      if (qty > 0 && netEur > 0) netEur = -netEur;
      if (qty < 0 && netEur < 0) netEur = Math.abs(netEur);
    }

    netEur = round2(netEur);

    const priceEur = Number.isFinite(valueEur) && qty !== 0
      ? round2(Math.abs(valueEur / qty))
      : qty !== 0
        ? round2(Math.abs((Math.abs(netEur) + (qty > 0 ? -feesEur : feesEur)) / qty))
        : 0;

    transactions.push({
      id: makeTxId('degiro', parsedDate.date, isin, qty, netEur, i),
      date: parsedDate.date,
      time,
      broker: 'DEGIRO',
      category: inferStockOrFundCategory(name, isin),
      isinOrSymbol: isin,
      name,
      exchange,
      quantity: qty,
      priceEur: Number.isFinite(priceEur) && priceEur > 0 ? priceEur : Math.abs(rawPrice || 0),
      feesEur,
      netEur,
      isForeignBroker: true,
    });
  }

  if (skippedMalformed > 0) {
    warnings.push(`DEGIRO: se omitieron ${skippedMalformed} fila(s) malformadas o sin fecha/ISIN válidos.`);
  }

  return {
    detectedFormat: 'DEGIRO Transactions CSV',
    transactions,
    bankInterests: [],
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 2. Parser MyInvestor cuenta bancaria CSV (intereses cuenta y depósitos)
// ---------------------------------------------------------------------------

function isMyInvestorAccountCsv(headers: string[], fileName?: string): boolean {
  const hasOpDate = findHeaderIndex(headers, ['fecha de operacion', 'fecha operacion']) !== -1;
  const hasConcept = findHeaderIndex(headers, ['concepto', 'descripcion']) !== -1;
  const hasAmount = findHeaderIndex(headers, ['importe', 'cantidad']) !== -1;
  const hasValDateOrCurrency =
    findHeaderIndex(headers, ['fecha de valor', 'fecha valor', 'divisa']) !== -1 ||
    (fileName ? normText(fileName).includes('myinvestor') : false);
  const hasIsin = findHeaderIndex(headers, ['isin'], true) !== -1;

  return hasOpDate && hasConcept && hasAmount && hasValDateOrCurrency && !hasIsin;
}

interface DepositOpening {
  date: string;
  amountEur: number;
  refCode: string | null;
  concept: string;
  matched: boolean;
}

function extractDepositRef(conceptUpper: string): string | null {
  const m = conceptUpper.match(/(?:DEP\.?|DEPOSITO)\s*(?:N[ºO°.]?\s*)?([A-Z0-9-]{3,})/);
  return m ? m[1] : null;
}

function parseMyInvestorAccountCsv(rows: string[][], headers: string[]): UniversalParseResult {
  const warnings: string[] = [];
  const bankInterests: BankInterestEntry[] = [];

  const dateIdx = findHeaderIndex(headers, ['fecha de operacion', 'fecha operacion', 'fecha']);
  const valDateIdx = findHeaderIndex(headers, ['fecha de valor', 'fecha valor']);
  const conceptIdx = findHeaderIndex(headers, ['concepto', 'descripcion']);
  const amountIdx = findHeaderIndex(headers, ['importe', 'amount']);

  const parsedRows: Array<{
    rowIdx: number;
    date: string;
    concept: string;
    conceptNorm: string;
    amount: number;
  }> = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const parsedDate = parseDateToIso(r[dateIdx]) ?? (valDateIdx !== -1 ? parseDateToIso(r[valDateIdx]) : null);
    const concept = (r[conceptIdx] || '').trim();
    const amount = parseLocaleNumber(r[amountIdx]);

    if (!parsedDate || !concept || !Number.isFinite(amount) || amount === 0) continue;

    parsedRows.push({
      rowIdx: i,
      date: parsedDate.date,
      concept,
      conceptNorm: normText(concept).toUpperCase(),
      amount,
    });
  }

  // Orden cronológico para emparejar aperturas de depósito con sus intereses al vencimiento
  parsedRows.sort((a, b) => a.date.localeCompare(b.date));

  const openings: DepositOpening[] = [];
  for (const row of parsedRows) {
    if (
      row.conceptNorm.includes('APERTURA DEP') ||
      row.conceptNorm.includes('CONSTITUCION DEP') ||
      row.conceptNorm.includes('APERTURA DEPOSITO')
    ) {
      openings.push({
        date: row.date,
        amountEur: Math.abs(row.amount),
        refCode: extractDepositRef(row.conceptNorm),
        concept: row.concept,
        matched: false,
      });
    }
  }

  let matchedDepositsCount = 0;

  for (const row of parsedRows) {
    const c = row.conceptNorm;

    // 1) Intereses de depósito vencido (emparejado con APERTURA DEP.)
    if (
      row.amount > 0 &&
      (c.includes('INTERESES DEP') || c.includes('LIQ. INTERESES DEP') || c.includes('INTERESES DEPOSITO'))
    ) {
      const ref = extractDepositRef(c);
      let matchedOpening: DepositOpening | undefined;

      if (ref) {
        matchedOpening = openings.find((o) => !o.matched && o.refCode === ref && o.date <= row.date);
      }
      if (!matchedOpening) {
        matchedOpening = openings.find((o) => !o.matched && o.date <= row.date);
      }

      if (matchedOpening) {
        matchedOpening.matched = true;
        matchedDepositsCount++;
      }

      const netEur = round2(row.amount);
      const grossEur = round2(netEur / 0.81);
      const withholdingEur = round2(grossEur - netEur);

      const enrichedConcept = matchedOpening
        ? `${row.concept} (Depósito abierto ${matchedOpening.date} · ${matchedOpening.amountEur.toLocaleString('es-ES')} €)`
        : row.concept;

      bankInterests.push({
        id: `myinv-dep-${row.date}-${row.rowIdx}`,
        date: row.date,
        entity: 'MyInvestor',
        concept: enrichedConcept,
        grossEur,
        withholdingEur,
        type: 'Intereses',
      });
      continue;
    }

    // 2) Intereses de cuenta remunerada, regularización, periodo mensual o Promoción Amigo
    const isPromo = c.includes('PROMOCION AMIGO') || c.includes('PLAN AMIGO') || c.includes('PROMO AMIGO');
    const isDividend = c.includes('DIVIDENDO');
    const isAccountInterest =
      c.includes('LIQ INTERESES') ||
      c.includes('LIQ. INTERESES') ||
      c.includes('LIQUIDACION INTERESES') ||
      c.includes('REGULARIZACION') ||
      /PERIODO\s+\d{2}\/\d{2,4}/.test(c);

    if (row.amount > 0 && (isPromo || isDividend || isAccountInterest)) {
      const netEur = round2(row.amount);
      const grossEur = round2(netEur / 0.81);
      const withholdingEur = round2(grossEur - netEur);

      bankInterests.push({
        id: `myinv-int-${row.date}-${row.rowIdx}`,
        date: row.date,
        entity: 'MyInvestor',
        concept: row.concept,
        grossEur,
        withholdingEur,
        type: isPromo ? 'Promo' : isDividend ? 'Dividendos' : 'Intereses',
      });
    }
  }

  if (matchedDepositsCount > 0) {
    warnings.push(
      `MyInvestor: se emparejaron ${matchedDepositsCount} depósito(s) vencido(s) (APERTURA DEP. + INTERESES DEP.) y se calculó el bruto (neto / 0,81) y retención del 19%.`
    );
  }
  if (bankInterests.length === 0) {
    warnings.push(
      'MyInvestor: no se detectaron abonos de intereses, depósitos vencidos ni promociones en el CSV.'
    );
  }

  return {
    detectedFormat: 'MyInvestor Cuenta CSV',
    transactions: [],
    bankInterests,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 3. Parser Cripto (Kraken / Coinbase / Bitvavo / Binance / Bit2Me)
// ---------------------------------------------------------------------------

function detectCryptoBroker(headers: string[], fileName?: string): SupportedSource | null {
  const fn = fileName ? normText(fileName) : '';
  const has = (aliases: string[]) => findHeaderIndex(headers, aliases) !== -1;

  if (fn.includes('kraken') || (has(['txid', 'ordertxid']) && has(['pair']) && has(['cost']) && has(['vol']))) {
    return 'Kraken';
  }
  if (
    fn.includes('coinbase') ||
    (has(['transaction type']) && has(['quantity transacted']) && has(['asset']))
  ) {
    return 'Coinbase';
  }
  if (
    fn.includes('bitvavo') ||
    (has(['quote currency']) && has(['quote price']) && has(['received / paid amount']))
  ) {
    return 'Bitvavo';
  }
  if (
    fn.includes('binance') ||
    (has(['date(utc)', 'utc_time']) && (has(['market', 'pair']) || has(['operation'])))
  ) {
    return 'Binance';
  }
  if (fn.includes('bit2me')) {
    return 'Bit2Me';
  }

  return null;
}

function parseCryptoCsv(
  rows: string[][],
  headers: string[],
  broker: SupportedSource
): UniversalParseResult {
  const warnings: string[] = [];
  const transactions: BrokerTransaction[] = [];

  const dateIdx = findHeaderIndex(headers, [
    'time',
    'timestamp',
    'date(utc)',
    'utc_time',
    'fecha',
    'date',
    'datetime',
  ]);
  const timeIdx = findHeaderIndex(headers, ['hora', 'time']);
  const typeIdx = findHeaderIndex(headers, [
    'transaction type',
    'type',
    'side',
    'tipo',
    'operation',
    'operacion',
    'action',
  ]);
  const pairOrAssetIdx = findHeaderIndex(headers, [
    'pair',
    'market',
    'asset',
    'currency',
    'moneda',
    'coin',
    'symbol',
    'crypto',
  ]);
  const qtyIdx = findHeaderIndex(headers, [
    'vol',
    'quantity transacted',
    'executed',
    'amount',
    'cantidad',
    'quantity',
    'qty',
    'size',
  ]);
  const priceIdx = findHeaderIndex(headers, [
    'price',
    'spot price at transaction',
    'quote price',
    'precio',
  ]);
  const totalIdx = findHeaderIndex(headers, [
    'total (inclusive of fees and/or spread)',
    'total (inclusive of fees)',
    'received / paid amount',
    'cost',
    'subtotal',
    'total eur',
    'total',
    'eur',
    'importe',
  ]);
  const feeIdx = findHeaderIndex(headers, [
    'fees and/or spread',
    'fee amount',
    'fee',
    'comision',
    'fees',
  ]);

  let skippedNonTrade = 0;
  let skippedInvalid = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const rawDate = dateIdx !== -1 ? r[dateIdx] : '';
    const parsedDate = parseDateToIso(rawDate);
    if (!parsedDate) {
      skippedInvalid++;
      continue;
    }

    const rawType = typeIdx !== -1 ? normText(r[typeIdx] || '') : '';
    const isBuy =
      rawType === 'buy' ||
      rawType === 'compra' ||
      rawType.includes('buy') ||
      rawType.includes('compra');
    const isSell =
      rawType === 'sell' ||
      rawType === 'venta' ||
      rawType.includes('sell') ||
      rawType.includes('venta');

    if (typeIdx !== -1 && !isBuy && !isSell) {
      // Ignorar depósitos, retiradas, staking rewards sin compra/venta o transferencias internas
      skippedNonTrade++;
      continue;
    }

    const rawAsset = pairOrAssetIdx !== -1 ? r[pairOrAssetIdx] || '' : '';
    const symbol = normalizeCryptoSymbol(rawAsset);
    const rawQty = qtyIdx !== -1 ? parseLocaleNumber(r[qtyIdx]) : NaN;
    if (!symbol || !Number.isFinite(rawQty) || rawQty === 0) {
      skippedInvalid++;
      continue;
    }

    const absQty = Math.abs(rawQty);
    const signedQty = isSell ? -absQty : isBuy ? absQty : rawQty;

    const rawPrice = priceIdx !== -1 ? parseLocaleNumber(r[priceIdx]) : NaN;
    const rawTotal = totalIdx !== -1 ? parseLocaleNumber(r[totalIdx]) : NaN;
    const rawFee = feeIdx !== -1 ? parseLocaleNumber(r[feeIdx]) : 0;
    const feesEur = Number.isFinite(rawFee) ? round2(Math.abs(rawFee)) : 0;

    let grossEur = Number.isFinite(rawTotal)
      ? Math.abs(rawTotal)
      : Number.isFinite(rawPrice)
        ? Math.abs(absQty * rawPrice)
        : NaN;

    if (!Number.isFinite(grossEur)) {
      skippedInvalid++;
      continue;
    }

    // Para Kraken `cost` no incluye `fee`; para Coinbase `total (inclusive of fees)` ya incluye fee
    const totalHeader = totalIdx !== -1 ? headers[totalIdx] : '';
    const totalAlreadyIncludesFee =
      totalHeader.includes('inclusive') ||
      totalHeader.includes('received / paid') ||
      totalHeader.includes('total eur');

    let netEur: number;
    if (signedQty > 0) {
      netEur = totalAlreadyIncludesFee ? -grossEur : -(grossEur + feesEur);
    } else {
      netEur = totalAlreadyIncludesFee ? grossEur : grossEur - feesEur;
    }
    netEur = round2(netEur);

    const priceEur =
      Number.isFinite(rawPrice) && rawPrice > 0
        ? round2(rawPrice)
        : absQty > 0
          ? round2(grossEur / absQty)
          : 0;

    const time =
      timeIdx !== -1 && timeIdx !== dateIdx && r[timeIdx]
        ? r[timeIdx].trim().slice(0, 5)
        : parsedDate.time;

    transactions.push({
      id: makeTxId(normText(broker).replace(/\s+/g, ''), parsedDate.date, symbol, signedQty, netEur, i),
      date: parsedDate.date,
      time,
      broker,
      category: 'Cripto',
      isinOrSymbol: symbol,
      name: `${symbol} (${broker})`,
      exchange: broker,
      quantity: signedQty,
      priceEur,
      feesEur,
      netEur,
      isForeignBroker: broker !== 'Bit2Me',
    });
  }

  if (skippedNonTrade > 0) {
    warnings.push(
      `${broker}: se omitieron ${skippedNonTrade} movimiento(s) que no son compra/venta (depósitos, retiradas o transferencias).`
    );
  }
  if (skippedInvalid > 0) {
    warnings.push(`${broker}: se omitieron ${skippedInvalid} fila(s) incompletas o sin importe EUR.`);
  }

  return {
    detectedFormat: `${broker} Cripto CSV`,
    transactions,
    bankInterests: [],
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 4. Parser flexible multi-bróker (IBKR, Trade Republic, XTB, eToro, Scalable, Renta 4, Genérico)
// ---------------------------------------------------------------------------

function detectGenericBroker(
  headers: string[],
  fileName?: string,
  fallbackBroker?: SupportedSource
): SupportedSource {
  const fn = fileName ? normText(fileName) : '';
  if (fn.includes('ibkr') || fn.includes('interactive') || findHeaderIndex(headers, ['t. price', 'ibcommission', 'comm/fee']) !== -1) {
    return 'Interactive Brokers';
  }
  if (fn.includes('trade republic') || fn.includes('traderepublic')) return 'Trade Republic';
  if (fn.includes('xtb')) return 'XTB';
  if (fn.includes('etoro')) return 'eToro';
  if (fn.includes('scalable')) return 'Scalable Capital';
  if (fn.includes('renta 4') || fn.includes('renta4')) return 'Renta 4';
  if (fn.includes('myinvestor')) return 'MyInvestor';
  if (fn.includes('degiro')) return 'DEGIRO';
  return fallbackBroker ?? 'CSV Genérico';
}

function parseFlexibleBrokerCsv(
  rows: string[][],
  headers: string[],
  broker: SupportedSource
): UniversalParseResult {
  const warnings: string[] = [];
  const transactions: BrokerTransaction[] = [];

  const dateIdx = findHeaderIndex(headers, [
    'fecha operacion',
    'fecha de operacion',
    'trade date',
    'execution date',
    'date/time',
    'fecha',
    'date',
    'close time',
    'open time',
    'timestamp',
    'time',
  ]);
  const timeIdx = findHeaderIndex(headers, ['hora', 'time']);
  const typeIdx = findHeaderIndex(headers, [
    'tipo',
    'type',
    'side',
    'action',
    'operacion',
    'buy/sell',
    'compra/venta',
    'direction',
  ]);
  const isinIdx = findHeaderIndex(headers, [
    'isin',
    'symbol',
    'ticker',
    'asset',
    'codigo',
    'valor',
    'instrument',
  ]);
  const nameIdx = findHeaderIndex(headers, [
    'producto',
    'product',
    'name',
    'nombre',
    'description',
    'descripcion',
    'instrument name',
    'titulo',
  ]);
  const exchangeIdx = findHeaderIndex(headers, ['bolsa', 'exchange', 'market', 'mercado', 'venue']);
  const qtyIdx = findHeaderIndex(headers, [
    'cantidad',
    'quantity',
    'qty',
    'shares',
    'numero',
    'titulos',
    'units',
    'volume',
    'participaciones',
  ]);
  const priceIdx = findHeaderIndex(headers, [
    't. price',
    'trade price',
    'execution price',
    'precio',
    'price',
    'unit price',
  ]);
  const feeIdx = findHeaderIndex(headers, [
    'comm/fee',
    'ibcommission',
    'comision',
    'comisiones',
    'commission',
    'fee',
    'fees',
    'costes',
    'gastos',
  ]);
  const totalIdx = findHeaderIndex(headers, [
    'total eur',
    'net amount',
    'proceeds',
    'valor eur',
    'efectivo',
    'total',
    'net',
    'amount',
    'importe',
    'value',
  ]);

  if (dateIdx === -1 || (isinIdx === -1 && nameIdx === -1) || qtyIdx === -1) {
    warnings.push(
      `Formato genérico (${broker}): no se encontraron todas las columnas mínimas requeridas (fecha, ISIN/ticker y cantidad).`
    );
    return {
      detectedFormat: `${broker} (no reconocido)`,
      transactions: [],
      bankInterests: [],
      warnings,
    };
  }

  let skippedRows = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const parsedDate = parseDateToIso(r[dateIdx]);
    const rawQty = parseLocaleNumber(r[qtyIdx]);
    const isinOrSymbol = (
      (isinIdx !== -1 ? r[isinIdx] : '') ||
      (nameIdx !== -1 ? r[nameIdx] : '')
    )
      .trim()
      .toUpperCase();

    if (!parsedDate || !isinOrSymbol || !Number.isFinite(rawQty) || rawQty === 0) {
      skippedRows++;
      continue;
    }

    const rawType = typeIdx !== -1 ? normText(r[typeIdx] || '') : '';
    const isDividendOrCash =
      rawType.includes('divid') ||
      rawType.includes('deposit') ||
      rawType.includes('withdraw') ||
      rawType.includes('interest') ||
      rawType.includes('interes') ||
      rawType.includes('transfer') ||
      rawType.includes('fee');

    if (isDividendOrCash) {
      skippedRows++;
      continue;
    }

    const isSell = rawType.includes('sell') || rawType.includes('venta') || rawType.includes('short');
    const isBuy = rawType.includes('buy') || rawType.includes('compra') || rawType.includes('long');

    const signedQty = isSell ? -Math.abs(rawQty) : isBuy ? Math.abs(rawQty) : rawQty;
    const absQty = Math.abs(signedQty);

    const rawPrice = priceIdx !== -1 ? parseLocaleNumber(r[priceIdx]) : NaN;
    const rawFee = feeIdx !== -1 ? parseLocaleNumber(r[feeIdx]) : 0;
    const feesEur = Number.isFinite(rawFee) ? round2(Math.abs(rawFee)) : 0;

    let netEur = totalIdx !== -1 ? parseLocaleNumber(r[totalIdx]) : NaN;
    if (!Number.isFinite(netEur)) {
      if (Number.isFinite(rawPrice)) {
        const gross = Math.abs(absQty * rawPrice);
        netEur = signedQty > 0 ? -(gross + feesEur) : gross - feesEur;
      } else {
        skippedRows++;
        continue;
      }
    } else {
      if (signedQty > 0 && netEur > 0) netEur = -netEur;
      if (signedQty < 0 && netEur < 0) netEur = Math.abs(netEur);
    }
    netEur = round2(netEur);

    const priceEur =
      Number.isFinite(rawPrice) && rawPrice > 0
        ? round2(rawPrice)
        : absQty > 0
          ? round2(Math.abs(netEur) / absQty)
          : 0;

    const name = (nameIdx !== -1 && r[nameIdx] ? r[nameIdx] : isinOrSymbol).trim();
    const exchange = exchangeIdx !== -1 && r[exchangeIdx] ? r[exchangeIdx].trim() : undefined;
    const time =
      timeIdx !== -1 && timeIdx !== dateIdx && r[timeIdx]
        ? r[timeIdx].trim().slice(0, 5)
        : parsedDate.time;

    transactions.push({
      id: makeTxId(normText(broker).replace(/\s+/g, ''), parsedDate.date, isinOrSymbol, signedQty, netEur, i),
      date: parsedDate.date,
      time,
      broker,
      category: inferStockOrFundCategory(name, isinOrSymbol),
      isinOrSymbol,
      name,
      exchange,
      quantity: signedQty,
      priceEur,
      feesEur,
      netEur,
      isForeignBroker: isForeignByBroker(broker),
    });
  }

  if (skippedRows > 0) {
    warnings.push(`${broker}: se omitieron ${skippedRows} fila(s) no operativas o incompletas.`);
  }

  return {
    detectedFormat: `${broker} CSV`,
    transactions,
    bankInterests: [],
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Punto de entrada universal: detectAndParseCsv
// ---------------------------------------------------------------------------

export function detectAndParseCsv(
  csvText: string,
  fileName?: string,
  fallbackBroker?: SupportedSource
): UniversalParseResult {
  if (!csvText || !csvText.trim()) {
    return {
      detectedFormat: 'Vacío',
      transactions: [],
      bankInterests: [],
      warnings: ['El archivo CSV está vacío.'],
    };
  }

  const delimiter = detectDelimiter(csvText);
  const rows = parseCsvRows(csvText, delimiter);

  if (rows.length < 2) {
    return {
      detectedFormat: 'Sin datos',
      transactions: [],
      bankInterests: [],
      warnings: ['El CSV no contiene filas de datos además de la cabecera.'],
    };
  }

  // Algunos bancos/brókers (ej. MyInvestor o IBKR) insertan líneas de título antes de la cabecera real
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const normalized = rows[i].map(normText);
    const hasHeaderHint = normalized.some((h) =>
      ['fecha', 'date', 'isin', 'concepto', 'pair', 'symbol', 'timestamp', 'fecha de operacion'].some(
        (key) => h === key || h.includes(key)
      )
    );
    if (hasHeaderHint && rows[i].length >= 3) {
      headerRowIdx = i;
      break;
    }
  }

  const effectiveRows = headerRowIdx > 0 ? rows.slice(headerRowIdx) : rows;
  const headers = effectiveRows[0].map(normText);

  // 1. DEGIRO Transactions.csv
  if (isDegiroCsv(headers, fileName)) {
    return parseDegiroCsv(effectiveRows, headers);
  }

  // 2. MyInvestor Cuenta CSV
  if (isMyInvestorAccountCsv(headers, fileName)) {
    return parseMyInvestorAccountCsv(effectiveRows, headers);
  }

  // 3. Exchanges Cripto (Kraken, Coinbase, Bitvavo, Binance, Bit2Me)
  const cryptoBroker = detectCryptoBroker(headers, fileName);
  if (cryptoBroker) {
    return parseCryptoCsv(effectiveRows, headers, cryptoBroker);
  }

  // 4. IBKR, Trade Republic, XTB, eToro, Scalable Capital, Renta 4, Genérico
  const genericBroker = detectGenericBroker(headers, fileName, fallbackBroker);
  return parseFlexibleBrokerCsv(effectiveRows, headers, genericBroker);
}

// ---------------------------------------------------------------------------
// Exportación Modelo 100 a CSV (separado por `;` listo para Excel / Gestor)
// ---------------------------------------------------------------------------

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value.toFixed(2).replace('.', ',') : '0,00';
  }
  const str = String(value);
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function csvQty(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(6))).replace('.', ',');
}

export function exportModelo100Csv(report: FullIrpfReport, profile: FiscalProfile): string {
  const lines: string[] = [];

  const pushRow = (cols: Array<string | number | boolean | null | undefined>) => {
    lines.push(cols.map(csvCell).join(';'));
  };

  // Metadatos del contribuyente y ejercicio
  pushRow(['FISCALIRPF PRO - RESUMEN MODELO 100 (AEAT)']);
  pushRow(['Perfil', profile.name, 'Rol', profile.role]);
  pushRow(['Ejercicio Fiscal', String(report.fiscalYear), 'Comunidad Autonoma', profile.ccaa]);
  pushRow([
    'Obligado a declarar',
    report.mustFileReturn ? 'SI' : 'NO',
    'Alerta Modelo 720 / 721',
    `${report.modelo720Alert ? 'M720 SI' : 'M720 NO'} / ${report.modelo721Alert ? 'M721 SI' : 'M721 NO'}`,
  ]);
  lines.push('');

  // Bloque 1: Casillas Modelo 100
  pushRow(['SECCION', 'CASILLA AEAT', 'CONCEPTO', 'IMPORTE EUR']);
  pushRow(['Base General', '0003', 'Rendimientos integros del trabajo / pensiones', report.workGrossTotalEur]);
  pushRow(['Base General', '0023', 'Reduccion rendimientos del trabajo (Art. 20)', report.art20ReductionEur]);
  pushRow(['Base General', '0025', 'Rendimiento neto reducido del trabajo', report.workNetReducedEur]);
  pushRow(['Base General', '0060-0155', 'Rendimientos e imputacion de inmuebles', report.realEstateImputedAndRentNetEur]);
  pushRow(['Base General', '0435', 'Base imponible general', report.baseImponibleGeneralEur]);
  pushRow(['Base General', '0465', 'Reduccion por aportaciones a planes de pensiones', report.pensionPlanReductionEur]);
  pushRow(['Base General', '0500', 'Base liquidable general', report.baseLiquidableGeneralEur]);

  pushRow(['Base del Ahorro', '0027', 'Intereses bancarios y depositos (bruto)', report.bankInterestsGrossEur]);
  pushRow(['Base del Ahorro', '0032', 'Rentas vitalicias (parte tributable Art. 25.3)', report.rentasVitaliciasTaxableEur]);
  pushRow(['Base del Ahorro', '0041', 'Rendimiento neto del capital mobiliario', report.capitalMobiliarioNetEur]);
  pushRow(['Base del Ahorro', '0328', 'Ganancias acciones/ETFs/fondos (FIFO)', report.fifo.stocksGainsEur]);
  pushRow(['Base del Ahorro', '0328', 'Perdidas computables acciones/ETFs/fondos', -Math.abs(report.fifo.stocksLossesComputableEur)]);
  pushRow(['Base del Ahorro', 'Regla 2 meses', 'Perdidas diferidas por recompra (<2 meses)', report.fifo.stocksLossesDeferredEur]);
  pushRow(['Base del Ahorro', '0424 / 0425', 'Saldo neto acciones/ETFs/fondos computable', report.fifo.stocksNetComputableEur]);
  pushRow(['Base del Ahorro', '1804', 'Saldo neto criptomonedas (FIFO)', report.fifo.cryptoNetEur]);
  pushRow(['Base del Ahorro', '0431 / 0439', 'Compensacion perdidas ejercicios anteriores', report.carryforwardAppliedEur]);
  pushRow(['Base del Ahorro', '1266-1270', 'Saldo perdidas pendientes ejercicios futuros', report.carryforwardRemainingEur]);
  pushRow(['Base del Ahorro', '0445', 'Compensacion cruzada RCM / GPP (limite 25%)', report.crossCompensation25Eur]);
  pushRow(['Base del Ahorro', '0460', 'Base imponible del ahorro', report.baseImponibleAhorroEur]);
  pushRow(['Base del Ahorro', '0505', 'Base liquidable del ahorro', report.baseLiquidableAhorroEur]);

  pushRow(['Minimos', '0519', 'Minimo personal y familiar total', report.minimoPersonalTotalEur]);
  pushRow(['Minimos', '0520', 'Minimo aplicado en Base General', report.minimoAppliedGeneralEur]);
  pushRow(['Minimos', '0522', 'Minimo aplicado en Base del Ahorro', report.minimoAppliedAhorroEur]);

  pushRow(['Cuotas y Resultado', '0545+0546', 'Cuota integra general', report.cuotaIntegraGeneralEur]);
  pushRow(['Cuotas y Resultado', '0547+0548', 'Cuota integra del ahorro', report.cuotaIntegraAhorroEur]);
  pushRow(['Cuotas y Resultado', '0549', 'Cuota integra total', report.cuotaIntegraTotalEur]);
  pushRow(['Cuotas y Resultado', '0723', 'Deduccion por donativos', report.deduccionDonativosEur]);
  pushRow(['Cuotas y Resultado', '0648', 'Deduccion ascendiente con discapacidad (Art. 81 bis)', report.deduccionAscendienteDiscapacidadEur]);
  pushRow(['Cuotas y Resultado', '0570', 'Cuota liquida total', report.cuotaLiquidaEur]);
  pushRow(['Cuotas y Resultado', '0609', 'Retenciones y pagos a cuenta totales', report.retencionesTotalesEur]);
  pushRow(['Cuotas y Resultado', '0670 / 0695', 'RESULTADO DECLARACION (>0 ingresar, <0 devolver)', report.resultadoDeclaracionEur]);

  lines.push('');

  // Bloque 2: Desglose por ISIN / Activo (FIFO)
  pushRow(['DESGLOSE FIFO POR ISIN / ACTIVO']);
  pushRow([
    'ISIN / Ticker',
    'Nombre',
    'Categoria',
    'Brokers',
    'Ventas Ejercicio',
    'Valor Transmision EUR',
    'Valor Adquisicion FIFO EUR',
    'Ganancias EUR',
    'Perdidas Obtenidas EUR',
    'Perdidas Diferidas (2m) EUR',
    'Perdidas Computables EUR',
    'Resultado Neto Computable EUR',
    'Cantidad Abierta',
    'Coste FIFO Abierto EUR',
    'Estado Regla 2 Meses',
  ]);

  for (const asset of report.fifo.assets) {
    lines.push(
      [
        csvCell(asset.isinOrSymbol),
        csvCell(asset.name),
        csvCell(asset.category),
        csvCell(asset.brokers.join(', ')),
        String(asset.salesCountYear),
        csvCell(asset.proceedsYearEur),
        csvCell(asset.costBasisSoldYearEur),
        csvCell(asset.realizedGainsYearEur),
        csvCell(asset.realizedLossesYearEur),
        csvCell(asset.deferredLossesYearEur),
        csvCell(asset.computableLossesYearEur),
        csvCell(asset.realizedNetYearEur),
        csvQty(asset.openQty),
        csvCell(asset.openCostBasisEur),
        csvCell(asset.washSaleStatus),
      ].join(';')
    );
  }

  // Bloque 3: Intereses y Dividendos del ejercicio (si existen)
  const yearInterests = profile.bankInterests.filter((b) =>
    b.date.startsWith(String(report.fiscalYear))
  );
  if (yearInterests.length > 0) {
    lines.push('');
    pushRow(['CAPITAL MOBILIARIO - INTERESES, DIVIDENDOS Y PROMOCIONES']);
    pushRow(['Fecha', 'Entidad', 'Tipo', 'Concepto', 'Bruto EUR', 'Retencion EUR', 'Neto EUR']);
    for (const item of yearInterests) {
      pushRow([
        item.date,
        item.entity,
        item.type,
        item.concept,
        item.grossEur,
        item.withholdingEur,
        round2(item.grossEur - item.withholdingEur),
      ]);
    }
  }

  return '\uFEFF' + lines.join('\r\n');
}
