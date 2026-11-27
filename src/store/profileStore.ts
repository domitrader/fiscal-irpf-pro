import type { ComunidadAutonoma, FiscalProfile } from '../types/fiscal';
import { createId } from '../utils/format';

export const STORAGE_KEY = 'fiscal_irpf_pro_state_v1';
export const THEME_STORAGE_KEY = 'fiscal_irpf_pro_theme_v1';

export interface ProfileStoreState {
  version: 1;
  activeProfileId: string;
  profiles: FiscalProfile[];
}

export interface BackupPayload {
  app: 'FiscalIRPF Pro';
  version: 1;
  exportedAt: string;
  scope: 'all' | 'single';
  profiles: FiscalProfile[];
}

export function createBlankProfile(overrides: Partial<FiscalProfile> = {}): FiscalProfile {
  const id = overrides.id ?? createId('profile');
  return {
    id,
    name: overrides.name ?? 'Nuevo Perfil',
    role: overrides.role ?? 'Familiar',
    ccaa: overrides.ccaa ?? 'Cataluña',
    fiscalYear: overrides.fiscalYear ?? 2026,
    workGrossIncomeEur: overrides.workGrossIncomeEur ?? 0,
    workDeductibleExpensesEur: overrides.workDeductibleExpensesEur ?? 2000,
    workWithholdingEur: overrides.workWithholdingEur ?? 0,
    secondPayerIncomeEur: overrides.secondPayerIncomeEur ?? 0,
    familyCare: {
      age: 40,
      disabilityLevel: 'Ninguna',
      needsThirdPartyHelp: false,
      dependencyBenefitExemptEur: 0,
      ascendantsOver65Count: 0,
      ascendantsOver75Count: 0,
      ascendantDisabilityDeductionCount: 0,
      caregiverExpenseEur: 0,
      donationsEur: 0,
      ...(overrides.familyCare ?? {}),
    },
    pensionPlan: {
      individualContributionEur: 0,
      employerContributionEur: 0,
      rescateCapitalEur: 0,
      rescatePre2007Eligible: false,
      rescateRentaAnualEur: 0,
      ...(overrides.pensionPlan ?? {}),
    },
    rentasVitalicias: overrides.rentasVitalicias ?? [],
    realEstate: overrides.realEstate ?? [],
    transactions: overrides.transactions ?? [],
    bankInterests: overrides.bankInterests ?? [],
    carryforwardLosses: overrides.carryforwardLosses ?? [],
    pastRentas: overrides.pastRentas ?? [],
    foreignSecuritiesValueEur: overrides.foreignSecuritiesValueEur ?? 0,
    foreignCryptoValueEur: overrides.foreignCryptoValueEur ?? 0,
  };
}

export function createInitialDefaultState(): ProfileStoreState {
  const investorProfile = createBlankProfile({
    id: 'template_inversor',
    name: 'Mi Perfil (Inversor)',
    role: 'Inversor',
    ccaa: 'Cataluña',
    fiscalYear: 2026,
    workDeductibleExpensesEur: 2000,
    familyCare: {
      age: 40,
      disabilityLevel: 'Ninguna',
      needsThirdPartyHelp: false,
      dependencyBenefitExemptEur: 0,
      ascendantsOver65Count: 0,
      ascendantsOver75Count: 0,
      ascendantDisabilityDeductionCount: 0,
      caregiverExpenseEur: 0,
      donationsEur: 0,
    },
  });

  const parentsProfile = createBlankProfile({
    id: 'template_padres',
    name: 'Padres / Pensionistas',
    role: 'Pensionista / Padres',
    ccaa: 'Cataluña',
    fiscalYear: 2026,
    workDeductibleExpensesEur: 2000,
    familyCare: {
      age: 72,
      disabilityLevel: 'Ninguna',
      needsThirdPartyHelp: false,
      dependencyBenefitExemptEur: 0,
      ascendantsOver65Count: 0,
      ascendantsOver75Count: 0,
      ascendantDisabilityDeductionCount: 0,
      caregiverExpenseEur: 0,
      donationsEur: 0,
    },
  });

  return {
    version: 1,
    activeProfileId: investorProfile.id,
    profiles: [investorProfile, parentsProfile],
  };
}

function sanitizeProfile(raw: Partial<FiscalProfile>): FiscalProfile {
  return createBlankProfile({
    ...raw,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createId('profile'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Perfil sin nombre',
    role:
      raw.role === 'Inversor' || raw.role === 'Pensionista / Padres' || raw.role === 'Familiar'
        ? raw.role
        : 'Familiar',
    ccaa: (raw.ccaa as ComunidadAutonoma) || 'Cataluña',
    fiscalYear:
      typeof raw.fiscalYear === 'number' && raw.fiscalYear >= 2020 && raw.fiscalYear <= 2035
        ? raw.fiscalYear
        : 2026,
    rentasVitalicias: Array.isArray(raw.rentasVitalicias) ? raw.rentasVitalicias : [],
    realEstate: Array.isArray(raw.realEstate) ? raw.realEstate : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    bankInterests: Array.isArray(raw.bankInterests) ? raw.bankInterests : [],
    carryforwardLosses: Array.isArray(raw.carryforwardLosses) ? raw.carryforwardLosses : [],
    pastRentas: Array.isArray(raw.pastRentas) ? raw.pastRentas : [],
  });
}

export function loadStoreState(): ProfileStoreState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialDefaultState();
    const parsed = JSON.parse(raw) as Partial<ProfileStoreState>;
    if (!parsed || !Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      return createInitialDefaultState();
    }
    const profiles = parsed.profiles.map((p) => sanitizeProfile(p));
    const activeExists = profiles.some((p) => p.id === parsed.activeProfileId);
    return {
      version: 1,
      activeProfileId: activeExists ? (parsed.activeProfileId as string) : profiles[0].id,
      profiles,
    };
  } catch {
    return createInitialDefaultState();
  }
}

export function saveStoreState(state: ProfileStoreState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function addProfile(
  state: ProfileStoreState,
  name: string,
  role: FiscalProfile['role'],
  ccaa: ComunidadAutonoma = 'Cataluña',
  fiscalYear = 2026
): ProfileStoreState {
  const newProfile = createBlankProfile({
    name: name.trim() || 'Nuevo Perfil',
    role,
    ccaa,
    fiscalYear,
    familyCare: {
      age: role === 'Pensionista / Padres' ? 72 : 40,
      disabilityLevel: 'Ninguna',
      needsThirdPartyHelp: false,
      dependencyBenefitExemptEur: 0,
      ascendantsOver65Count: 0,
      ascendantsOver75Count: 0,
      ascendantDisabilityDeductionCount: 0,
      caregiverExpenseEur: 0,
      donationsEur: 0,
    },
  });

  return {
    ...state,
    activeProfileId: newProfile.id,
    profiles: [...state.profiles, newProfile],
  };
}

export function duplicateProfile(state: ProfileStoreState, profileId: string): ProfileStoreState {
  const source = state.profiles.find((p) => p.id === profileId);
  if (!source) return state;

  const copy: FiscalProfile = JSON.parse(JSON.stringify(source));
  copy.id = createId('profile');
  copy.name = `${source.name} (Copia)`;

  return {
    ...state,
    activeProfileId: copy.id,
    profiles: [...state.profiles, copy],
  };
}

export function deleteProfile(state: ProfileStoreState, profileId: string): ProfileStoreState {
  if (state.profiles.length <= 1) return state;
  const remaining = state.profiles.filter((p) => p.id !== profileId);
  const nextActiveId =
    state.activeProfileId === profileId ? remaining[0].id : state.activeProfileId;

  return {
    ...state,
    activeProfileId: nextActiveId,
    profiles: remaining,
  };
}

export function updateProfileInState(
  state: ProfileStoreState,
  updated: FiscalProfile
): ProfileStoreState {
  return {
    ...state,
    profiles: state.profiles.map((p) => (p.id === updated.id ? updated : p)),
  };
}

export function exportProfilesToJson(
  profiles: FiscalProfile[],
  scope: 'all' | 'single'
): string {
  const payload: BackupPayload = {
    app: 'FiscalIRPF Pro',
    version: 1,
    exportedAt: new Date().toISOString(),
    scope,
    profiles,
  };
  return JSON.stringify(payload, null, 2);
}

export function importBackupJson(
  currentState: ProfileStoreState,
  jsonText: string
): { nextState: ProfileStoreState; importedCount: number; error?: string } {
  try {
    const parsed = JSON.parse(jsonText) as
      | Partial<BackupPayload>
      | Partial<ProfileStoreState>
      | Partial<FiscalProfile>;

    let rawProfiles: Array<Partial<FiscalProfile>> = [];

    if (parsed && Array.isArray((parsed as BackupPayload).profiles)) {
      rawProfiles = (parsed as BackupPayload).profiles;
    } else if (parsed && typeof (parsed as FiscalProfile).name === 'string') {
      rawProfiles = [parsed as Partial<FiscalProfile>];
    }

    if (rawProfiles.length === 0) {
      return {
        nextState: currentState,
        importedCount: 0,
        error: 'El archivo JSON no contiene perfiles válidos de FiscalIRPF Pro.',
      };
    }

    const sanitized = rawProfiles.map((p) => sanitizeProfile(p));
    const existingById = new Map(currentState.profiles.map((p) => [p.id, p]));
    const merged = [...currentState.profiles];

    let lastImportedId = currentState.activeProfileId;

    for (const incoming of sanitized) {
      if (existingById.has(incoming.id)) {
        const idx = merged.findIndex((p) => p.id === incoming.id);
        if (idx >= 0) {
          merged[idx] = incoming;
        }
      } else {
        merged.push(incoming);
      }
      lastImportedId = incoming.id;
    }

    return {
      nextState: {
        version: 1,
        activeProfileId: lastImportedId,
        profiles: merged,
      },
      importedCount: sanitized.length,
    };
  } catch {
    return {
      nextState: currentState,
      importedCount: 0,
      error: 'No se pudo leer el archivo JSON. Verifica que no esté corrupto.',
    };
  }
}
