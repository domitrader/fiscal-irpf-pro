// Modelo de dominio completo para FiscalIRPF Pro (IRPF España · 100% privado en local)

export type ComunidadAutonoma =
  | 'Cataluña'
  | 'Madrid'
  | 'Andalucía'
  | 'Comunidad Valenciana'
  | 'Galicia'
  | 'País Vasco / Navarra (Foral)'
  | 'Otra CCAA (Estatal ref.)';

export type AssetCategory = 'Acciones/ETFs' | 'Fondos' | 'Cripto';

export type SupportedSource =
  | 'DEGIRO'
  | 'MyInvestor'
  | 'Interactive Brokers'
  | 'Trade Republic'
  | 'XTB'
  | 'eToro'
  | 'Scalable Capital'
  | 'Renta 4'
  | 'Kraken'
  | 'Coinbase'
  | 'Bitvavo'
  | 'Binance'
  | 'Bit2Me'
  | 'Banco Español'
  | 'CSV Genérico'
  | 'Manual';

export interface BrokerTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  broker: SupportedSource;
  category: AssetCategory;
  isinOrSymbol: string; // ISIN en acciones/ETFs/fondos, Ticker (BTC, ETH) en cripto
  name: string;
  exchange?: string;
  quantity: number; // >0 compra, <0 venta
  priceEur: number;
  feesEur: number;
  /** Importe neto en EUR: negativo en compras (-coste total), positivo en ventas (+neto recibido) */
  netEur: number;
  isForeignBroker?: boolean;
}

export interface BankInterestEntry {
  id: string;
  date: string; // YYYY-MM-DD
  entity: string;
  concept: string;
  grossEur: number;
  withholdingEur: number; // Retención IRPF (normalmente 19%)
  type: 'Intereses' | 'Dividendos' | 'Promo';
}

export interface RentaVitaliciaItem {
  id: string;
  entity: string;
  ageAtStart: number; // Edad del perceptor al constituir la renta (determina % tributación Art. 25.3)
  annualGrossEur: number;
  withholdingEur: number;
  isReinvestmentOver65?: boolean; // Exención por reinversión >65 años hasta 240.000 €
}

export interface PensionPlanData {
  individualContributionEur: number; // Límite legal 1.500 €/año (y 30% rend. netos trabajo)
  employerContributionEur: number; // Límite adicional empleo hasta 8.500 €/año
  rescateCapitalEur: number; // Si rescata en capital en el ejercicio
  rescatePre2007Eligible: boolean; // Reducción transitoria del 40% en capital pre-2007
  rescateRentaAnualEur: number; // Si rescata en forma de renta periódica
}

export type RealEstatePropertyType =
  | 'Vivienda Habitual'
  | 'Parking anexo Habitual'
  | 'Parking / Garaje Independiente'
  | 'Segunda Vivienda'
  | 'Vivienda Alquilada'
  | 'Parking / Local Alquilado';

export interface RealEstateItem {
  id: string;
  label: string;
  usage: 'Habitual' | 'Segunda Vivienda' | 'Alquilada';
  propertyType?: RealEstatePropertyType;
  ownershipPct?: number; // Por defecto 100
  daysInYear?: number; // Por defecto 365
  cadastralValueEur: number;
  cadastralRevised: boolean; // 1,1% si revisado, 2% si no
  annualRentGrossEur: number;
  deductibleExpensesEur: number;
  isHabitualTenantReduction: boolean; // Reducción 50% (Ley Vivienda)
  rentalReductionPct?: 0 | 50 | 60 | 70 | 90; // Por defecto 50 si isHabitualTenantReduction, 0 en parkings/locales
  mortgagePre2013PaidEur?: number; // Solo en Vivienda Habitual comprada antes del 01/01/2013 -> deducción 15% hasta 9.040 € (máx 1.356 €/año)
}

export interface FamilyCareAndDisability {
  age: number; // >=65 (+1.150 €), >=75 (+1.400 € extra)
  disabilityLevel: 'Ninguna' | '33-64%' | '>=65%';
  needsThirdPartyHelp: boolean; // +3.000 € mínimo adicional
  dependencyBenefitExemptEur: number; // Ayudas Ley de Dependencia / PECEF exentas (Art. 7)
  ascendantsOver65Count: number; // Ascendientes >=65 a cargo que conviven (+1.150 € c/u)
  ascendantsOver75Count: number; // Ascendientes >=75 a cargo (+1.400 € extra c/u)
  ascendantDisabilityDeductionCount: number; // Deducción 1.200 €/año (100 €/mes) por ascendiente o cónyuge con discapacidad a cargo (Art. 81 bis)
  spouseDisabilityDateOfDeath?: string; // YYYY-MM-DD si falleció el cónyuge/ascendiente en el ejercicio (prorratea automáticamente 100 €/mes hasta el mes de fallecimiento)
  caregiverExpenseEur: number; // Gastos de cuidado de mayores/dependientes (orientativo autonómico)
  donationsEur: number; // Donativos ONG (80% primeros 250 €, 40% resto)
  deceasedDateInYear?: string; // YYYY-MM-DD (casilla 0067)
  widowedYear?: number | null; // Año de viudedad (Cataluña: 150 € / 300 € ese año + 2 siguientes)
  widowedWithDependents?: boolean;
  widowPensionAnnualEur?: number; // Pensión de viudedad anual (se suma a rendimientos del trabajo)
  inheritanceReceivedValueEur?: number; // Informativo: 0 € en IRPF (tributa en Sucesiones)
}

export interface PastRentaRecord {
  year: number;
  sourceFileName?: string;
  trabajoBrutoEur: number;
  trabajoNetoReducidoEur: number;
  capitalMobiliarioEur: number;
  gananciasPatrimonialesNetoEur: number;
  baseImponibleAhorroEur: number;
  minimoPersonalAhorroEur: number;
  retencionesEur: number;
  resultadoEur: number;
  perdidasPendientesFuturoEur: number;
  notes?: string;
}

export interface CarryforwardLoss {
  originYear: number; // últimos 4 años (ej. 2022, 2023, 2024, 2025)
  pendingEur: number;
}

export interface FiscalProfile {
  id: string;
  name: string;
  role: 'Inversor' | 'Pensionista / Padres' | 'Familiar';
  ccaa: ComunidadAutonoma;
  fiscalYear: number;
  // Base General (Trabajo, Pensiones, Subsidio)
  workGrossIncomeEur: number;
  workDeductibleExpensesEur: number; // 2.000 € por defecto (+ SS)
  workWithholdingEur: number;
  secondPayerIncomeEur: number; // Para aviso obligación de declarar
  // Datos personales, edad, padres, dependencia y cuidados
  familyCare: FamilyCareAndDisability;
  // Planes de pensiones
  pensionPlan: PensionPlanData;
  // Rentas vitalicias
  rentasVitalicias: RentaVitaliciaItem[];
  // Inmuebles
  realEstate: RealEstateItem[];
  // Inversiones y bancos
  transactions: BrokerTransaction[];
  bankInterests: BankInterestEntry[];
  // Pérdidas pendientes de los últimos 4 años
  carryforwardLosses: CarryforwardLoss[];
  // Historial de Rentas PDF importadas o registradas
  pastRentas: PastRentaRecord[];
  // Patrimonio extranjero estimado (para alertas Modelo 720 y 721)
  foreignSecuritiesValueEur: number;
  foreignCryptoValueEur: number;
  // Bloques fiscales avanzados (opcionales, 100% retrocompatibles)
  tenantRentPaidEur?: number; // Alquiler pagado por vivienda habitual como inquilino
  foreignDividendsGrossEur?: number; // Dividendos extranjeros brutos en el ejercicio
  foreignTaxPaidEur?: number; // Retención en origen pagada en el extranjero (ej. 15% USA en DEGIRO)
  jointFilingMode?: 'individual' | 'conjunta_matrimonio' | 'conjunta_monoparental'; // Por defecto 'individual'
}

export interface FifoLot {
  buyDate: string;
  broker: string;
  remainingQty: number;
  unitCostEur: number;
}

export interface FifoAssetSummary {
  isinOrSymbol: string;
  name: string;
  category: AssetCategory;
  brokers: string[];
  openQty: number;
  openCostBasisEur: number;
  avgFifoCostEur: number;
  realizedGainsYearEur: number;
  realizedLossesYearEur: number;
  realizedNetYearEur: number;
  deferredLossesYearEur: number;
  computableLossesYearEur: number;
  salesCountYear: number;
  proceedsYearEur: number;
  costBasisSoldYearEur: number;
  lastBuyDate: string | null;
  washSaleUnlockDate: string | null;
  washSaleStatus: 'libre' | 'bloqueada_ventana_anio' | 'bloqueada_fuera_anio';
  openLots: FifoLot[];
}

export interface FifoPortfolioResult {
  fiscalYear: number;
  stocksGainsEur: number;
  stocksLossesObtainedEur: number;
  stocksLossesDeferredEur: number;
  stocksLossesComputableEur: number;
  stocksNetComputableEur: number;
  cryptoGainsEur: number;
  cryptoLossesEur: number;
  cryptoNetEur: number;
  totalPatrimonialNetEur: number;
  assets: FifoAssetSummary[];
  totalSalesCount: number;
}

export interface OptimizationTip {
  id: string;
  severity: 'success' | 'warning' | 'danger' | 'info';
  title: string;
  detail: string;
  estimatedSavingsEur?: number;
}

export interface FullIrpfReport {
  fiscalYear: number;
  // Base General
  workGrossTotalEur: number;
  workNetBeforeArt20Eur: number;
  art20Applied: boolean;
  art20ReductionEur: number;
  workNetReducedEur: number;
  realEstateImputedAndRentNetEur: number;
  baseImponibleGeneralEur: number;
  reduccionConjuntaEur: number; // 3.400 € matrimonio / 2.150 € monoparental (Art. 84.2.3º)
  pensionPlanReductionEur: number;
  pensionPlanRealSavingsEur: number;
  baseLiquidableGeneralEur: number;
  // Base Ahorro
  bankInterestsGrossEur: number;
  rentasVitaliciasTaxableEur: number;
  rentasVitaliciasExemptEur: number;
  capitalMobiliarioNetEur: number;
  fifo: FifoPortfolioResult;
  carryforwardAppliedEur: number;
  carryforwardRemainingEur: number;
  crossCompensation25Eur: number;
  baseImponibleAhorroEur: number;
  baseLiquidableAhorroEur: number;
  // Mínimos personales y familiares
  minimoContribuyenteEur: number;
  minimoEdadEur: number;
  minimoDiscapacidadEur: number;
  minimoAscendientesEur: number;
  minimoPersonalTotalEur: number;
  minimoAppliedGeneralEur: number;
  minimoAppliedAhorroEur: number;
  // Cuotas y resultado
  cuotaIntegraGeneralEur: number;
  cuotaIntegraAhorroEur: number;
  cuotaIntegraTotalEur: number;
  deduccionDonativosEur: number;
  deduccionViviendaPre2013Eur: number;
  deduccionViudedadCatalunyaEur: number;
  deduccionAlquilerCatalunyaEur: number;
  deduccionDobleImposicion0588Eur: number;
  deduccionAscendienteDiscapacidadEur: number; // 1.200 €/año Art. 81 bis
  cuotaLiquidaEur: number;
  retencionesTotalesEur: number;
  resultadoDeclaracionEur: number; // >0 a ingresar, <0 a devolver
  // Umbrales y avisos
  mustFileReturn: boolean;
  mustFileReasons: string[];
  modelo720Alert: boolean;
  modelo721Alert: boolean;
  margenHastaArt20LimitEur: number; // hasta 6.500 €
  margenHastaMinimoAhorroEur: number; // hasta minimoAppliedAhorro
  tips: OptimizationTip[];
}
