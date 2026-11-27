/// <reference types="vite/client" />
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BankInterestEntry } from '../types/fiscal';

// Worker 100% local empaquetado por Vite (sin llamadas a servidores externos)
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export interface ParsedBankOrAeatPdfResult {
  detectedType:
    | 'Datos Fiscales AEAT'
    | 'Certificado Fiscal Bancario'
    | 'Informe Fiscal Bróker'
    | 'PDF Genérico';
  entityName: string;
  year: number | null;
  workGrossEur: number;
  workWithholdingEur: number;
  bankInterests: BankInterestEntry[];
  foreignDividendsGrossEur: number;
  foreignTaxPaidEur: number;
  warnings: string[];
  rawMatchesCount: number;
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
}

type DetectedDocType = ParsedBankOrAeatPdfResult['detectedType'];

// Importe en formato español: 1.234,56 | 234,56 | -120,50 (opcionalmente seguido de € o EUR)
const ES_AMOUNT_GLOBAL_RE = /(?<!\d)(-?\d{1,3}(?:\.\d{3})*,\d{2}|-?\d+,\d{2})(?:\s*(?:€|EUR))?(?!\d)/gi;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Convierte un importe en formato español (ej. "1.234,56" o "-120,50") a número.
 */
function parseSpanishNumber(raw: string): number | null {
  const cleaned = raw
    .replace(/[€\s]/g, '')
    .replace(/EUR/gi, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const val = Number(cleaned);
  return Number.isFinite(val) ? round2(val) : null;
}

/**
 * Extrae todos los importes en formato español presentes en una cadena.
 */
function extractSpanishAmounts(text: string): number[] {
  const results: number[] = [];
  const matches = text.matchAll(ES_AMOUNT_GLOBAL_RE);
  for (const m of matches) {
    const num = parseSpanishNumber(m[1]);
    if (num !== null) {
      results.push(num);
    }
  }
  return results;
}

/**
 * Reconstruye el texto de una página respetando filas (coordenada Y) y columnas (coordenada X)
 * para preservar la relación entre etiquetas fiscales e importes.
 */
function extractOrderedPageText(items: unknown[]): string {
  const positioned: PositionedTextItem[] = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as { str?: unknown; transform?: unknown };
    if (typeof candidate.str !== 'string' || !candidate.str.trim()) continue;
    const transform = Array.isArray(candidate.transform) ? candidate.transform : [];
    const x = typeof transform[4] === 'number' ? transform[4] : 0;
    const y = typeof transform[5] === 'number' ? transform[5] : 0;
    positioned.push({ str: candidate.str.trim(), x, y });
  }

  positioned.sort((a, b) => {
    if (Math.abs(a.y - b.y) <= 3.5) {
      return a.x - b.x;
    }
    return b.y - a.y;
  });

  const lines: string[] = [];
  let currentLine: string[] = [];
  let lastY: number | null = null;

  for (const item of positioned) {
    if (lastY !== null && Math.abs(item.y - lastY) > 3.5) {
      if (currentLine.length > 0) lines.push(currentLine.join(' '));
      currentLine = [item.str];
    } else {
      currentLine.push(item.str);
    }
    lastY = item.y;
  }
  if (currentLine.length > 0) {
    lines.push(currentLine.join(' '));
  }

  return lines.join('\n');
}

/**
 * Privacidad 100% local: elimina NIF/NIE/CIF, IBAN, códigos CSV de verificación y líneas de domicilio
 * antes de analizar el texto, garantizando que ningún dato identificativo persista en memoria ni en resultados.
 */
function sanitizeSensitiveData(text: string): string {
  return text
    // IBAN español y europeo (con o sin espacios)
    .replace(/\b[A-Z]{2}\d{2}(?:[\s-]?\d{4}){3,6}\b/gi, '[IBAN]')
    // Códigos de cuenta cliente (CCC 20 dígitos)
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{2}[\s-]?\d{10}\b/g, '[CCC]')
    // NIF / NIE / CIF españoles
    .replace(/\b[XYZ]?\d{7,8}[-\s]?[A-HJ-NP-TV-Z]\b/gi, '[NIF]')
    .replace(/\b[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]\b/gi, '[CIF]')
    // CSV (Código Seguro de Verificación AEAT)
    .replace(/(?:CSV|C[óo]digo\s+Seguro\s+de\s+Verificaci[óo]n)\s*[:.]?\s*[A-Z0-9-]{12,32}/gi, '[CSV]')
    // Direcciones postales habituales
    .replace(
      /^(?:Domicilio|Direcci[óo]n|Calle|C\/|Avda\.?|Avenida|Plaza|Pza\.?|Paseo|C\.P\.|C[óo]digo\s+Postal)\b.*$/gim,
      '[DIRECCION]'
    );
}

/**
 * Detecta la entidad emisora y el tipo de documento.
 * Prioriza "Datos Fiscales AEAT" porque estos documentos listan internamente nombres de bancos pagadores.
 */
function detectEntityAndType(
  text: string,
  fileName: string
): { detectedType: DetectedDocType; entityName: string } {
  const combined = `${fileName}\n${text.slice(0, 6000)}`;

  // 1. Datos Fiscales AEAT
  const isAeat =
    /Agencia\s+Tributaria|A\.E\.A\.T\.|\bAEAT\b|Sede\s+Electr[óo]nica.*Tributaria/i.test(combined) &&
    /Datos\s+Fiscales|Informaci[óo]n\s+Fiscal|Rendimientos\s+del\s+Trabajo|Rendimientos\s+del\s+Capital\s+Mobiliario/i.test(
      text
    );
  if (isAeat || /\bDatos\s+Fiscales\b/i.test(combined)) {
    return {
      detectedType: 'Datos Fiscales AEAT',
      entityName: 'Agencia Tributaria / Datos Fiscales',
    };
  }

  // 2. Brókers conocidos
  if (/\bDEGIRO\b|flatexDEGIRO/i.test(combined)) {
    return { detectedType: 'Informe Fiscal Bróker', entityName: 'DEGIRO' };
  }
  if (/Trade\s*Republic/i.test(combined)) {
    return { detectedType: 'Informe Fiscal Bróker', entityName: 'Trade Republic' };
  }

  // 3. Bancos y plataformas españolas conocidas
  const bankMatchers: Array<{ regex: RegExp; name: string }> = [
    { regex: /\bBBVA\b|Banco\s+Bilbao\s+Vizcaya\s+Argentaria/i, name: 'BBVA' },
    { regex: /CaixaBank|La\s+Caixa/i, name: 'CaixaBank' },
    { regex: /MyInvestor|Andbank/i, name: 'MyInvestor' },
    { regex: /Banco\s+Santander|\bSantander\b/i, name: 'Banco Santander' },
    { regex: /\bING\s+Bank\b|\bING\s+Direct\b|\bING\b(?=\s+(?:Espa[ñn]a|N\.V\.|Cuenta|Informaci[óo]n|Certificado))/i, name: 'ING' },
    { regex: /\bUrbanitae\b/i, name: 'Urbanitae' },
  ];

  for (const matcher of bankMatchers) {
    if (matcher.regex.test(combined)) {
      return {
        detectedType: 'Certificado Fiscal Bancario',
        entityName: matcher.name,
      };
    }
  }

  // Fallback ING si aparece en el nombre de archivo
  if (/\bing\b/i.test(fileName)) {
    return { detectedType: 'Certificado Fiscal Bancario', entityName: 'ING' };
  }

  // 4. Certificado bancario genérico
  if (
    /Certificado\s+(?:Fiscal|de\s+Retenciones)|Informaci[óo]n\s+Fiscal|Rendimientos\s+del?\s+Capital\s+Mobiliario/i.test(
      text
    )
  ) {
    return {
      detectedType: 'Certificado Fiscal Bancario',
      entityName: 'Entidad Bancaria',
    };
  }

  // 5. Informe fiscal de bróker genérico
  if (/Annual\s+Tax\s+Report|Tax\s+Summary|Informe\s+Fiscal|Withholding\s+Tax/i.test(text)) {
    return {
      detectedType: 'Informe Fiscal Bróker',
      entityName: 'Bróker',
    };
  }

  return {
    detectedType: 'PDF Genérico',
    entityName: 'Documento PDF',
  };
}

/**
 * Detecta el ejercicio fiscal en el texto del PDF o en el nombre del archivo.
 */
function detectFiscalYear(text: string, fileName: string): number | null {
  const patterns = [
    /(?:Ejercicio|Exercici)\s*(?:Fiscal)?\s*[:.]?\s*(20[12]\d)\b/i,
    /(?:Datos\s+Fiscales|Informaci[óo]n\s+Fiscal|Certificado\s+Fiscal|Informe\s+Fiscal)\s*(?:IRPF)?\s*[:.-]?\s*(20[12]\d)\b/i,
    /(?:IRPF|Renta|Renda)\s*(20[12]\d)\b/i,
    /01\/01\/(20[12]\d)\s*(?:al|a|-|–)\s*31\/12\/(20[12]\d)/i,
    /A[ñn]o\s*(?:Fiscal)?\s*[:.]?\s*(20[12]\d)\b/i,
  ];

  for (const regex of patterns) {
    const m = text.match(regex);
    if (m) {
      const year = Number(m[1]);
      if (year >= 2015 && year <= 2035) return year;
    }
  }

  const fileMatch = fileName.match(/\b(20[12]\d)\b/);
  if (fileMatch) {
    const year = Number(fileMatch[1]);
    if (year >= 2015 && year <= 2035) return year;
  }

  return null;
}

/**
 * Comprueba si `withholding` encaja con la retención estándar IRPF del 19% (con tolerancia por redondeos).
 */
function isApprox19Percent(gross: number, withholding: number): boolean {
  if (gross <= 0 || withholding <= 0) return false;
  const ratio = withholding / gross;
  return ratio >= 0.175 && ratio <= 0.205;
}

/**
 * Busca el primer importe positivo en la línea actual o, si no hay ninguno, en la siguiente línea.
 */
function getAmountOnLineOrNext(lines: string[], idx: number): number | null {
  const currentAmounts = extractSpanishAmounts(lines[idx]).filter((n) => n > 0);
  if (currentAmounts.length > 0) return currentAmounts[0];
  if (idx + 1 < lines.length) {
    const nextAmounts = extractSpanishAmounts(lines[idx + 1]).filter((n) => n > 0);
    if (nextAmounts.length > 0) return nextAmounts[0];
  }
  return null;
}

/**
 * Intenta extraer un par (bruto, retención) de una línea o de la línea actual + siguiente.
 */
function extractGrossAndWithholdingPair(
  lines: string[],
  idx: number
): { gross: number; withholding: number } | null {
  const line = lines[idx];
  const amounts = extractSpanishAmounts(line).filter((n) => n >= 0);

  if (amounts.length >= 2) {
    // Buscar par donde el segundo sea ~19% del primero
    for (let i = 0; i < amounts.length - 1; i++) {
      if (amounts[i] > 0 && isApprox19Percent(amounts[i], amounts[i + 1])) {
        return { gross: amounts[i], withholding: amounts[i + 1] };
      }
    }
    // Si la línea menciona explícitamente retención y bruto, tomar los dos primeros
    if (/retenci[óo]n|irpf/i.test(line) && amounts[0] > 0) {
      const second = amounts[1] <= amounts[0] ? amounts[1] : 0;
      return { gross: amounts[0], withholding: second };
    }
    // Si el segundo es 0,00 (sin retención) o claramente menor (<35% del bruto)
    if (amounts[0] > 0 && amounts[1] <= amounts[0] * 0.35) {
      return { gross: amounts[0], withholding: amounts[1] };
    }
  }

  if (amounts.length === 1 && amounts[0] > 0) {
    let withholding = 0;
    // Revisar las 2 líneas siguientes por si la retención está justo debajo
    for (let offset = 1; offset <= 2 && idx + offset < lines.length; offset++) {
      const nextLine = lines[idx + offset];
      if (/retenci[óo]n|retenciones|irpf\s+retenido/i.test(nextLine) && !/extranj|origen|foreign|withholding\s+tax/i.test(nextLine)) {
        const nextAmounts = extractSpanishAmounts(nextLine).filter((n) => n >= 0);
        if (nextAmounts.length > 0 && nextAmounts[0] <= amounts[0] * 0.45) {
          withholding = nextAmounts[0];
          break;
        }
      }
    }
    return { gross: amounts[0], withholding };
  }

  return null;
}

/**
 * Detecta la sección activa del documento para contextualizar líneas de tablas y totales.
 */
type SectionContext = 'general' | 'trabajo' | 'intereses' | 'dividendos' | 'extranjero';

function detectSectionChange(line: string): SectionContext | null {
  const trimmed = line.trim();
  if (trimmed.length > 140) return null;

  if (
    /^(?:RENDIMIENTOS\s+DEL\s+TRABAJO|TRABAJO\s+PERSONAL|PENSIONES\s+Y\s+HABERES)/i.test(trimmed) ||
    /\bRENDIMIENTOS\s+DEL\s+TRABAJO\b/i.test(trimmed)
  ) {
    return 'trabajo';
  }
  if (
    /\bDIVIDENDOS\s+EXTRANJEROS\b|\bDOBLE\s+IMPOSICI[ÓO]N\s+INTERNACIONAL\b|\bFOREIGN\s+DIVIDENDS\b/i.test(
      trimmed
    )
  ) {
    return 'extranjero';
  }
  if (
    /\bDIVIDENDOS\b|\bPARTICIPACIONES\s+EN\s+BENEFICIOS\b|\bVALORES\s+MOBILIARIOS\b/i.test(trimmed) &&
    !/total\s+dividendos/i.test(trimmed)
  ) {
    return 'dividendos';
  }
  if (
    /\bRENDIMIENTOS\s+DEL?\s+CAPITAL\s+MOBILIARIO\b|\bCUENTAS\s+BANCARIAS\b|\bCUENTAS\s+Y\s+DEP[ÓO]SITOS\b|\bDEP[ÓO]SITOS\s+A\s+PLAZO\b|\bINTERESES\s+DE\s+CUENTAS\b/i.test(
      trimmed
    )
  ) {
    return 'intereses';
  }
  return null;
}

function buildEntryId(prefix: string, index: number): string {
  return `pdf-${prefix}-${index}-${Date.now().toString(36)}`;
}

/**
 * Deduplica partidas idénticas (mismo tipo, bruto y retención) que suelen repetirse
 * entre una línea de detalle única y su línea de "Total".
 */
function deduplicateEntries(entries: BankInterestEntry[]): BankInterestEntry[] {
  const seen = new Set<string>();
  const unique: BankInterestEntry[] = [];

  for (const entry of entries) {
    const key = `${entry.type}|${entry.grossEur.toFixed(2)}|${entry.withholdingEur.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
  }
  return unique;
}

/**
 * Lee PDFs de Certificados Fiscales de Bancos Españoles (BBVA, CaixaBank, MyInvestor,
 * Santander, ING, Urbanitae), informes de brókers (DEGIRO, Trade Republic) y PDFs de
 * "Datos Fiscales" de la AEAT 100% en local en el navegador.
 *
 * Privacidad: descarta NIF/NIE/CIF, IBAN, direcciones y códigos CSV antes de extraer cifras.
 */
export async function parseBankOrAeatPdf(file: File): Promise<ParsedBankOrAeatPdfResult> {
  const warnings: string[] = [];

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useWorkerFetch: false,
  });

  const pdf = await loadingTask.promise;
  const orderedPages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    orderedPages.push(extractOrderedPageText(textContent.items));
  }

  const rawOrderedText = orderedPages.join('\n');
  const sanitizedText = sanitizeSensitiveData(rawOrderedText);

  const { detectedType, entityName } = detectEntityAndType(sanitizedText, file.name);
  const year = detectFiscalYear(sanitizedText, file.name);
  const defaultDate = `${year ?? new Date().getFullYear() - 1}-12-31`;

  if (sanitizedText.trim().length < 50) {
    warnings.push(
      'El PDF apenas contiene texto seleccionable (puede ser un documento escaneado o una imagen). Puedes introducir las cifras en 5 segundos en la entrada manual.'
    );
    return {
      detectedType,
      entityName,
      year,
      workGrossEur: 0,
      workWithholdingEur: 0,
      bankInterests: [],
      foreignDividendsGrossEur: 0,
      foreignTaxPaidEur: 0,
      warnings,
      rawMatchesCount: 0,
    };
  }

  const lines = sanitizedText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let section: SectionContext = 'general';
  let workGrossEur = 0;
  let workWithholdingEur = 0;
  let foreignDividendsGrossEur = 0;
  let foreignTaxPaidEur = 0;

  const interestCandidates: BankInterestEntry[] = [];
  const dividendCandidates: BankInterestEntry[] = [];
  let rawMatchesCount = 0;

  // Acumuladores específicos cuando aparecen etiquetas de "Total" en certificados bancarios
  let totalInterestLine: { gross: number; withholding: number; concept: string } | null = null;
  let totalDividendLine: { gross: number; withholding: number; concept: string } | null = null;
  let standaloneInterestWithholding = 0;
  let standaloneDividendWithholding = 0;

  const isForeignBroker = entityName === 'DEGIRO' || entityName === 'Trade Republic';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const newSection = detectSectionChange(line);
    if (newSection) {
      section = newSection;
    }

    // -------------------------------------------------------------------------
    // 1. RENDIMIENTOS DEL TRABAJO / PENSIONES (Datos Fiscales AEAT y certificados)
    // -------------------------------------------------------------------------
    if (
      /Retribuciones\s+dinerarias|Rendimientos\s+[íi]ntegros\s+del\s+trabajo|Importe\s+[íi]ntegro\s+(?:trabajo|pensi[óo]n)|Pensi[óo]n\s+(?:de\s+jubilaci[óo]n|de\s+viudedad|bruta|anual|[íi]ntegra)/i.test(
        line
      )
    ) {
      const amounts = extractSpanishAmounts(line).filter((n) => n > 0);
      if (amounts.length > 0) {
        workGrossEur = round2(workGrossEur + amounts[0]);
        rawMatchesCount++;
        // Si en la misma línea viene también la retención (ej. "Retribuciones dinerarias 22.000,00 Retenciones 2.400,00")
        if (/Retenci[óo]n|Retenciones/i.test(line) && amounts.length >= 2 && amounts[1] < amounts[0]) {
          workWithholdingEur = round2(workWithholdingEur + amounts[1]);
          rawMatchesCount++;
        }
      } else {
        const nextVal = getAmountOnLineOrNext(lines, i);
        if (nextVal !== null && nextVal > 0) {
          workGrossEur = round2(workGrossEur + nextVal);
          rawMatchesCount++;
        }
      }
      continue;
    }

    if (
      section === 'trabajo' &&
      /^(?:Retenciones(?:\s+e\s+ingresos\s+a\s+cuenta)?|Retenci[óo]n\s+IRPF|Importe\s+retenido)\b/i.test(line)
    ) {
      const val = getAmountOnLineOrNext(lines, i);
      if (val !== null && val > 0) {
        workWithholdingEur = round2(workWithholdingEur + val);
        rawMatchesCount++;
      }
      continue;
    }

    // -------------------------------------------------------------------------
    // 2. RETENCIÓN EN ORIGEN EXTRANJERA / DOBLE IMPOSICIÓN
    // -------------------------------------------------------------------------
    if (
      /Retenci[óo]n\s+(?:en\s+origen|extranjera|pa[íi]s\s+de\s+origen)|Impuesto\s+(?:satisfecho|pagado|retenido)\s+en\s+el\s+extranjero|Doble\s+imposici[óo]n\s+internacional|Withholding\s+tax|Foreign\s+tax/i.test(
        line
      )
    ) {
      const val = getAmountOnLineOrNext(lines, i);
      if (val !== null && val > 0) {
        foreignTaxPaidEur = round2(foreignTaxPaidEur + val);
        rawMatchesCount++;
      }
      continue;
    }

    // -------------------------------------------------------------------------
    // 3. DIVIDENDOS (nacionales y extranjeros)
    // -------------------------------------------------------------------------
    if (
      /(?:Total\s+)?Dividendos(?:\s+(?:brutos|[íi]ntegros|extranjeros|nacionales|percibidos|abonados))?|Participaciones\s+en\s+beneficios|Gross\s+dividends/i.test(
        line
      )
    ) {
      const pair = extractGrossAndWithholdingPair(lines, i);
      if (pair && pair.gross > 0) {
        const isForeignLine =
          section === 'extranjero' ||
          isForeignBroker ||
          /extranjer|foreign|internacional|origen/i.test(line);

        if (isForeignLine) {
          foreignDividendsGrossEur = round2(foreignDividendsGrossEur + pair.gross);
          if (pair.withholding > 0 && isForeignBroker) {
            foreignTaxPaidEur = round2(foreignTaxPaidEur + pair.withholding);
          }
        }

        const isTotal = /\bTotal\b/i.test(line);
        if (isTotal) {
          totalDividendLine = {
            gross: pair.gross,
            withholding: pair.withholding,
            concept: `Dividendos (${entityName})`,
          };
        } else {
          dividendCandidates.push({
            id: buildEntryId('div', dividendCandidates.length),
            date: defaultDate,
            entity: entityName,
            concept: isForeignLine ? `Dividendos extranjeros (${entityName})` : `Dividendos (${entityName})`,
            grossEur: pair.gross,
            withholdingEur: pair.withholding,
            type: 'Dividendos',
          });
        }
        rawMatchesCount++;
      }
      continue;
    }

    // -------------------------------------------------------------------------
    // 4. INTERESES DE CUENTAS / DEPÓSITOS / CAPITAL MOBILIARIO
    // -------------------------------------------------------------------------
    if (
      /(?:Total\s+)?(?:Intereses(?:\s+(?:de\s+cuentas?|de\s+dep[óo]sitos?|brutos|[íi]ntegros|abonados|liquidados|cuenta\s+remunerada|financieros|proyectos?))?|Rendimientos\s+(?:[íi]ntegros\s+(?:del?\s+capital\s+mobiliario|de\s+cuentas?)|expl[íi]citos|impl[íi]citos|capital\s+mobiliario|de\s+pr[ée]stamos?)|Interest\s+(?:earned|paid|income))/i.test(
        line
      )
    ) {
      const pair = extractGrossAndWithholdingPair(lines, i);
      if (pair && pair.gross > 0) {
        const isTotal = /\bTotal\b/i.test(line);
        if (isTotal) {
          totalInterestLine = {
            gross: pair.gross,
            withholding: pair.withholding,
            concept: `Intereses y capital mobiliario (${entityName})`,
          };
        } else {
          interestCandidates.push({
            id: buildEntryId('int', interestCandidates.length),
            date: defaultDate,
            entity: entityName,
            concept: `Intereses / Capital mobiliario (${entityName})`,
            grossEur: pair.gross,
            withholdingEur: pair.withholding,
            type: 'Intereses',
          });
        }
        rawMatchesCount++;
      }
      continue;
    }

    // -------------------------------------------------------------------------
    // 5. FILAS DE TABLA EN SECCIÓN DE CAPITAL MOBILIARIO / INTERESES (p. ej. AEAT)
    //    Ejemplo: "BBVA 450,00 85,50" donde 85,50 ≈ 19% de 450,00
    // -------------------------------------------------------------------------
    if (section === 'intereses' || section === 'dividendos') {
      // Retención en línea independiente
      if (/^(?:Total\s+)?Retenci(?:[óo]n|ones)(?:\s+practicadas?|\s+IRPF|\s+a\s+cuenta)?\b/i.test(line)) {
        const val = getAmountOnLineOrNext(lines, i);
        if (val !== null && val > 0) {
          if (section === 'dividendos') {
            standaloneDividendWithholding = round2(standaloneDividendWithholding + val);
          } else {
            standaloneInterestWithholding = round2(standaloneInterestWithholding + val);
          }
          rawMatchesCount++;
        }
        continue;
      }

      // Fila tabular con par bruto + retención ~19%
      const amounts = extractSpanishAmounts(line).filter((n) => n > 0);
      if (amounts.length >= 2) {
        for (let k = 0; k < amounts.length - 1; k++) {
          if (isApprox19Percent(amounts[k], amounts[k + 1])) {
            const entryType: BankInterestEntry['type'] =
              section === 'dividendos' ? 'Dividendos' : 'Intereses';
            const targetList = section === 'dividendos' ? dividendCandidates : interestCandidates;
            targetList.push({
              id: buildEntryId(section === 'dividendos' ? 'tdiv' : 'tint', targetList.length),
              date: defaultDate,
              entity: entityName,
              concept:
                section === 'dividendos'
                  ? `Dividendos (${entityName})`
                  : `Intereses de cuentas/depósitos (${entityName})`,
              grossEur: amounts[k],
              withholdingEur: amounts[k + 1],
              type: entryType,
            });
            rawMatchesCount++;
            break;
          }
        }
      }
    }
  }

  // Consolidar intereses: si existe un "Total" explícito y coincide o engloba a los detalles, priorizar el total para no duplicar
  const finalInterests: BankInterestEntry[] = [];
  if (totalInterestLine) {
    const withholding =
      totalInterestLine.withholding > 0
        ? totalInterestLine.withholding
        : standaloneInterestWithholding;
    finalInterests.push({
      id: buildEntryId('int-total', 0),
      date: defaultDate,
      entity: entityName,
      concept: totalInterestLine.concept,
      grossEur: totalInterestLine.gross,
      withholdingEur: withholding,
      type: 'Intereses',
    });
  } else if (interestCandidates.length > 0) {
    const deduped = deduplicateEntries(interestCandidates);
    // Si había una retención global suelta y ninguna partida tenía retención, asignarla a la primera
    if (
      standaloneInterestWithholding > 0 &&
      deduped.every((e) => e.withholdingEur === 0)
    ) {
      deduped[0].withholdingEur = standaloneInterestWithholding;
    }
    finalInterests.push(...deduped);
  }

  // Consolidar dividendos
  const finalDividends: BankInterestEntry[] = [];
  if (totalDividendLine) {
    const withholding =
      totalDividendLine.withholding > 0
        ? totalDividendLine.withholding
        : standaloneDividendWithholding;
    finalDividends.push({
      id: buildEntryId('div-total', 0),
      date: defaultDate,
      entity: entityName,
      concept: totalDividendLine.concept,
      grossEur: totalDividendLine.gross,
      withholdingEur: withholding,
      type: 'Dividendos',
    });
  } else if (dividendCandidates.length > 0) {
    const deduped = deduplicateEntries(dividendCandidates);
    if (
      standaloneDividendWithholding > 0 &&
      deduped.every((e) => e.withholdingEur === 0)
    ) {
      deduped[0].withholdingEur = standaloneDividendWithholding;
    }
    finalDividends.push(...deduped);
  }

  const bankInterests = [...finalInterests, ...finalDividends];

  if (!year) {
    warnings.push(
      'No se pudo detectar el ejercicio fiscal en el PDF; revisa que corresponda al año que estás calculando.'
    );
  }

  if (
    rawMatchesCount === 0 ||
    (workGrossEur === 0 &&
      workWithholdingEur === 0 &&
      bankInterests.length === 0 &&
      foreignDividendsGrossEur === 0 &&
      foreignTaxPaidEur === 0)
  ) {
    warnings.push(
      `No se encontraron coincidencias exactas de intereses, dividendos ni retenciones en este PDF (${entityName}). Puedes introducir las cifras en 5 segundos en la entrada manual.`
    );
  }

  return {
    detectedType,
    entityName,
    year,
    workGrossEur: round2(workGrossEur),
    workWithholdingEur: round2(workWithholdingEur),
    bankInterests,
    foreignDividendsGrossEur: round2(foreignDividendsGrossEur),
    foreignTaxPaidEur: round2(foreignTaxPaidEur),
    warnings,
    rawMatchesCount,
  };
}
