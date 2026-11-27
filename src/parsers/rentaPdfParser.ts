/// <reference types="vite/client" />
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PastRentaRecord } from '../types/fiscal';

// Worker 100% local empaquetado por Vite (sin llamadas a servidores externos)
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export interface ParsedRentaPdfResult {
  record: PastRentaRecord;
  warnings: string[];
}

interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Convierte importes AEAT en formato español (ej. "12.345,67" o "-1.200,50") a número.
 */
function parseAeatNumber(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '').replace(/\./g, '').replace(',', '.');
  const val = Number(cleaned);
  return Number.isFinite(val) ? round2(val) : null;
}

/**
 * Reconstruye el texto de una página respetando filas (coordenada Y) y columnas (coordenada X)
 * para preservar la adyacencia entre importes y códigos de casilla en el Modelo 100.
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

  // Ordenar de arriba hacia abajo (Y descendente) y de izquierda a derecha (X ascendente)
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
 * Detecta el ejercicio fiscal en castellano ("Ejercicio 202X") o catalán ("Exercici 202X").
 */
function detectFiscalYear(fullText: string, fileName: string): number | null {
  const textPatterns = [
    /(?:Ejercicio|Exercici)\s*[:.]?\s*(20[12]\d)\b/i,
    /Modelo\s*100[\s\S]{0,80}?(20[12]\d)\b/i,
    /Model\s*100[\s\S]{0,80}?(20[12]\d)\b/i,
    /(?:IRPF|Renta|Renda)\s*(20[12]\d)\b/i,
  ];

  for (const regex of textPatterns) {
    const m = fullText.match(regex);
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
 * Extrae el importe asociado a una casilla AEAT de 4 dígitos (ej. "0003", "0460").
 * En los PDFs del Modelo 100 el importe suele aparecer inmediatamente antes del código de casilla
 * (ej. "18.450,25 0003") o inmediatamente después (ej. "0003 18.450,25").
 * Exige formato decimal español `,dd` para evitar confundir otros códigos de casilla con importes.
 */
function extractCasillaValue(text: string, casillaCode: string): number | null {
  const numPattern = '(-?\\d{1,3}(?:\\.\\d{3})*,\\d{2})';

  // Patrón 1 (más frecuente en PDF AEAT): importe inmediatamente antes de la casilla en la misma línea o adyacente
  const beforeRegex = new RegExp(
    `${numPattern}[ \\t]{0,12}(?:\\n[ \\t]*)?\\b${casillaCode}\\b`,
    'g'
  );
  const beforeMatches = Array.from(text.matchAll(beforeRegex));
  if (beforeMatches.length > 0) {
    // Si aparece más de una vez (por ejemplo en páginas informativas), preferir el valor no nulo o el último de la liquidación
    for (let i = beforeMatches.length - 1; i >= 0; i--) {
      const val = parseAeatNumber(beforeMatches[i][1]);
      if (val !== null) return val;
    }
  }

  // Patrón 2: código de casilla seguido del importe en la misma línea (ej. "0003  18.450,25")
  const afterRegex = new RegExp(
    `\\b${casillaCode}\\b[ \\t]{1,12}${numPattern}`,
    'g'
  );
  const afterMatches = Array.from(text.matchAll(afterRegex));
  if (afterMatches.length > 0) {
    for (let i = afterMatches.length - 1; i >= 0; i--) {
      const val = parseAeatNumber(afterMatches[i][1]);
      if (val !== null) return val;
    }
  }

  return null;
}

/**
 * Lee un PDF del Modelo 100 (Agencia Tributaria) 100% en local en el navegador.
 * Privacidad: descarta NIF, IBAN, dirección, nombre y CSV de verificación;
 * solo devuelve cifras fiscales agregadas en `PastRentaRecord`.
 */
export async function parseModelo100Pdf(file: File): Promise<ParsedRentaPdfResult> {
  const warnings: string[] = [];

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useWorkerFetch: false,
  });

  const pdf = await loadingTask.promise;
  const orderedPages: string[] = [];
  const rawPages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    orderedPages.push(extractOrderedPageText(textContent.items));
    rawPages.push(
      textContent.items
        .map((item) => (typeof (item as { str?: unknown }).str === 'string' ? (item as { str: string }).str : ''))
        .join(' ')
    );
  }

  const orderedText = orderedPages.join('\n');
  const rawText = rawPages.join('\n');

  if (orderedText.trim().length < 50) {
    warnings.push(
      'El PDF apenas contiene texto seleccionable (puede ser un documento escaneado). Introduce las casillas manualmente si faltan datos.'
    );
  }

  const getCasilla = (code: string): number | null => {
    const vOrdered = extractCasillaValue(orderedText, code);
    if (vOrdered !== null) return vOrdered;
    return extractCasillaValue(rawText, code);
  };

  const detectedYear = detectFiscalYear(orderedText, file.name);
  const year = detectedYear ?? new Date().getFullYear() - 1;
  if (!detectedYear) {
    warnings.push(
      `No se pudo detectar el ejercicio en el PDF; se ha asignado ${year} por defecto.`
    );
  }

  const c0003 = getCasilla('0003');
  const c0025 = getCasilla('0025');
  const c0041 = getCasilla('0041');
  const c0424 = getCasilla('0424');
  const c0425 = getCasilla('0425');
  const c0460 = getCasilla('0460');
  const c0522 = getCasilla('0522');
  const c0609 = getCasilla('0609');
  const c0670 = getCasilla('0670');
  const c0695 = getCasilla('0695');

  // Saldos negativos pendientes de compensar en ejercicios futuros (casillas 1266, 1269, 1270)
  const c1266 = getCasilla('1266') ?? 0;
  const c1269 = getCasilla('1269') ?? 0;
  const c1270 = getCasilla('1270') ?? 0;
  const perdidasPendientesFuturoEur = round2(
    Math.max(0, c1266) + Math.max(0, c1269) + Math.max(0, c1270)
  );

  let gananciasPatrimonialesNetoEur = 0;
  if (c0424 !== null && c0424 !== 0) {
    gananciasPatrimonialesNetoEur = c0424;
  } else if (c0425 !== null && c0425 !== 0) {
    gananciasPatrimonialesNetoEur = -Math.abs(c0425);
  }

  const resultadoEur =
    c0695 !== null && c0695 !== 0 ? c0695 : c0670 !== null ? c0670 : c0695 ?? 0;

  const foundCasillas: string[] = [];
  const checkFound = (code: string, val: number | null) => {
    if (val !== null) foundCasillas.push(code);
  };
  checkFound('0003', c0003);
  checkFound('0025', c0025);
  checkFound('0041', c0041);
  checkFound('0424', c0424);
  checkFound('0425', c0425);
  checkFound('0460', c0460);
  checkFound('0522', c0522);
  checkFound('0609', c0609);
  checkFound('0670', c0670);
  checkFound('0695', c0695);

  if (foundCasillas.length === 0) {
    warnings.push(
      'No se reconoció ninguna casilla estándar del Modelo 100 (0003, 0025, 0460, 0670/0695...). Verifica que el archivo sea un justificante oficial de la AEAT.'
    );
  } else if (c0670 === null && c0695 === null) {
    warnings.push('No se localizó el resultado final de la declaración (casillas 0670 / 0695).');
  }

  // Solo devolvemos cifras agregadas (sin datos personales, NIF, IBAN ni dirección)
  const record: PastRentaRecord = {
    year,
    sourceFileName: file.name,
    trabajoBrutoEur: c0003 ?? 0,
    trabajoNetoReducidoEur: c0025 ?? 0,
    capitalMobiliarioEur: c0041 ?? 0,
    gananciasPatrimonialesNetoEur: round2(gananciasPatrimonialesNetoEur),
    baseImponibleAhorroEur: c0460 ?? 0,
    minimoPersonalAhorroEur: c0522 ?? 0,
    retencionesEur: c0609 ?? 0,
    resultadoEur: round2(resultadoEur),
    perdidasPendientesFuturoEur,
    notes:
      foundCasillas.length > 0
        ? `Importado en local (${pdf.numPages} págs. · casillas detectadas: ${foundCasillas.join(', ')}). Datos personales descartados.`
        : 'Importado en local sin casillas detectadas automáticamente.',
  };

  return { record, warnings };
}
