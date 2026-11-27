import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FileCheck2,
  HeartHandshake,
  Layers,
  LayoutDashboard,
  Monitor,
  Moon,
  Plus,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { ComunidadAutonoma, FiscalProfile } from './types/fiscal';
import { calculateFullIrpfReport } from './engine/irpfSpainEngine';
import {
  THEME_STORAGE_KEY,
  addProfile,
  deleteProfile,
  duplicateProfile,
  exportProfilesToJson,
  importBackupJson,
  loadStoreState,
  saveStoreState,
  updateProfileInState,
  type ProfileStoreState,
} from './store/profileStore';
import { downloadTextFile } from './utils/format';
import { DashboardView } from './components/DashboardView';
import { ImportCenterView } from './components/ImportCenterView';
import { FifoTaxView } from './components/FifoTaxView';
import { FamilyAndPensionsView } from './components/FamilyAndPensionsView';
import { Modelo100ReportView } from './components/Modelo100ReportView';

type TabId = 'dashboard' | 'import' | 'fifo' | 'family' | 'report';

const NAV_TABS: Array<{ id: TabId; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Resumen', shortLabel: 'Resumen', icon: LayoutDashboard },
  { id: 'import', label: 'Importar', shortLabel: 'Importar', icon: Upload },
  { id: 'fifo', label: 'FIFO', shortLabel: 'FIFO', icon: Layers },
  { id: 'family', label: 'Familia / Pensión', shortLabel: 'Familia', icon: HeartHandshake },
  { id: 'report', label: 'Informe 100', shortLabel: 'Mod. 100', icon: FileCheck2 },
];

export default function App() {
  const [store, setStore] = useState<ProfileStoreState>(() => loadStoreState());
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light') return false;
      return true; // Dark mode por defecto
    } catch {
      return true;
    }
  });

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showLogoMenu, setShowLogoMenu] = useState(false);
  const [viewMode, setViewMode] = useState<'mobile' | 'desktop'>(() => {
    try {
      return localStorage.getItem('fiscal_irpf_pro_view_mode_v1') === 'desktop' ? 'desktop' : 'mobile';
    } catch {
      return 'mobile';
    }
  });
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileRole, setNewProfileRole] = useState<FiscalProfile['role']>('Familiar');
  const [newProfileCcaa, setNewProfileCcaa] = useState<ComunidadAutonoma>('Cataluña');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveStoreState(store);
  }, [store]);

  useEffect(() => {
    try {
      localStorage.setItem('fiscal_irpf_pro_view_mode_v1', viewMode);
    } catch {
      // ignore
    }
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) {
      meta.setAttribute(
        'content',
        viewMode === 'desktop'
          ? 'width=1180, initial-scale=0.35, maximum-scale=3.0, user-scalable=yes'
          : 'width=device-width, initial-scale=1.0'
      );
    }
  }, [viewMode]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem(THEME_STORAGE_KEY, 'light');
    }
  }, [darkMode]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const activeProfile = useMemo(() => {
    return store.profiles.find((p) => p.id === store.activeProfileId) ?? store.profiles[0];
  }, [store]);

  const report = useMemo(() => {
    return calculateFullIrpfReport(activeProfile);
  }, [activeProfile]);

  const handleUpdateActiveProfile = (updated: FiscalProfile) => {
    setStore((prev) => updateProfileInState(prev, updated));
  };

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    setStore((prev) =>
      addProfile(prev, newProfileName.trim(), newProfileRole, newProfileCcaa, activeProfile.fiscalYear)
    );
    setNewProfileName('');
    setShowProfileModal(false);
    showToast('Nuevo perfil familiar creado.');
  };

  const handleDuplicateProfile = () => {
    setStore((prev) => duplicateProfile(prev, activeProfile.id));
    showToast(`Perfil "${activeProfile.name}" duplicado.`);
  };

  const handleDeleteProfile = () => {
    if (store.profiles.length <= 1) return;
    setStore((prev) => deleteProfile(prev, activeProfile.id));
    showToast('Perfil eliminado.');
  };

  const handleExportBackup = (scope: 'all' | 'single') => {
    const list = scope === 'all' ? store.profiles : [activeProfile];
    const json = exportProfilesToJson(list, scope);
    const dateTag = new Date().toISOString().slice(0, 10);
    const fileName =
      scope === 'all'
        ? `fiscal_irpf_pro_backup_familia_${dateTag}.json`
        : `fiscal_irpf_pro_${activeProfile.name.replace(/[^a-zA-Z0-9_-]+/g, '_').toLowerCase()}_${dateTag}.json`;
    downloadTextFile(fileName, json, 'application/json;charset=utf-8');
    showToast(
      scope === 'all'
        ? 'Backup JSON completo exportado (listo para compartir).'
        : `Perfil "${activeProfile.name}" exportado a JSON.`
    );
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importBackupJson(store, text);
    if (res.error) {
      showToast(res.error);
    } else {
      setStore(res.nextState);
      showToast(`Importado(s) ${res.importedCount} perfil(es) desde JSON.`);
    }
    if (backupInputRef.current) backupInputRef.current.value = '';
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-slate-100 pb-24 md:pb-10">
      {/* Cabecera Sticky */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-[#070B14]/90 backdrop-blur-md no-print">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Logo clickable: en móvil solo icono para no solapar con el selector de perfil */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowLogoMenu((prev) => !prev)}
              title="Cambiar vista Móvil / Escritorio"
              className="flex items-center gap-2.5 text-left rounded-xl p-1 -m-1 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-sky-500 flex items-center justify-center text-white shadow-sm shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="hidden sm:block min-w-0">
                <div className="font-extrabold tracking-tight text-sm sm:text-base text-slate-900 dark:text-white leading-tight truncate">
                  FiscalIRPF <span className="text-emerald-500">Pro</span>
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  100% Local · IRPF {activeProfile.fiscalYear}
                </div>
              </div>
            </button>

            {showLogoMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowLogoMenu(false)}
                />
                <div className="absolute left-0 mt-2 w-56 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-1.5 z-50 space-y-1">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Modo de visualización
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('mobile');
                      setShowLogoMenu(false);
                      showToast('Vista cambiada a Modo Móvil (auto).');
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold transition ${
                      viewMode === 'mobile'
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4" />
                      Modo Móvil (auto)
                    </span>
                    {viewMode === 'mobile' && <span className="text-emerald-500">✓</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('desktop');
                      setShowLogoMenu(false);
                      showToast('Vista cambiada a Modo Escritorio / Portátil.');
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold transition ${
                      viewMode === 'desktop'
                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Monitor className="w-4 h-4" />
                      Modo Escritorio / Portátil
                    </span>
                    {viewMode === 'desktop' && <span className="text-emerald-500">✓</span>}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Selector de perfil + acciones */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 flex-1 sm:flex-none">
            <div className="flex items-center min-w-0 flex-1 sm:flex-none rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 px-2 py-1">
              <Users className="w-3.5 h-3.5 text-emerald-500 mr-1.5 shrink-0 hidden sm:block" />
              <select
                aria-label="Seleccionar perfil familiar"
                value={activeProfile.id}
                onChange={(e) =>
                  setStore((prev) => ({ ...prev, activeProfileId: e.target.value }))
                }
                className="bg-transparent text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none w-full min-w-0 sm:w-auto sm:max-w-[200px] truncate"
              >
                {store.profiles.map((p) => (
                  <option
                    key={p.id}
                    value={p.id}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  >
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="ml-1 p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
                title="Gestionar perfiles familiares"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Backup JSON Export / Import */}
            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportBackupFile(e)}
            />
            <button
              type="button"
              onClick={() => handleExportBackup('all')}
              className="shrink-0 inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              title="Exportar Backup JSON completo"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span className="hidden lg:inline">Exportar JSON</span>
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="shrink-0 inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
              title="Importar Backup JSON"
            >
              <Upload className="w-3.5 h-3.5 text-sky-500" />
              <span className="hidden lg:inline">Importar JSON</span>
            </button>

            {/* Toggle Dark / Light */}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
              title={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-label="Cambiar tema claro u oscuro"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Navegación Escritorio (5 pestañas) */}
        <div className="hidden md:block border-t border-slate-200/70 dark:border-slate-800/70">
          <nav className="max-w-7xl mx-auto px-6 flex items-center gap-1">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex items-center gap-2 px-4 py-3 text-sm font-semibold transition ${
                    isActive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {isActive && (
                    <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Toast notificaciones */}
      {toastMsg && (
        <div className="fixed top-20 right-4 z-50 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-lg no-print">
          {toastMsg}
        </div>
      )}

      {/* Contenido Principal */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-7">
        {activeTab === 'dashboard' && (
          <DashboardView
            profile={activeProfile}
            report={report}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'import' && (
          <ImportCenterView
            profile={activeProfile}
            onUpdateProfile={handleUpdateActiveProfile}
          />
        )}
        {activeTab === 'fifo' && <FifoTaxView profile={activeProfile} report={report} />}
        {activeTab === 'family' && (
          <FamilyAndPensionsView
            profile={activeProfile}
            report={report}
            onUpdateProfile={handleUpdateActiveProfile}
          />
        )}
        {activeTab === 'report' && <Modelo100ReportView profile={activeProfile} report={report} />}
      </main>

      {/* Barra Inferior Fija Móvil */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md no-print">
        <div className="grid grid-cols-5">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center py-2.5 px-1 text-[10px] font-semibold transition ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className={`w-5 h-5 mb-0.5 ${isActive ? 'scale-105' : ''}`} />
                <span className="truncate max-w-full">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modal de Gestión de Perfiles Familiares */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-500" />
                Perfiles Familiares
              </h3>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Acciones sobre el perfil actual */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Perfil activo: <strong className="text-slate-900 dark:text-white">{activeProfile.name}</strong>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDuplicateProfile}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-100"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicar
                </button>
                <button
                  type="button"
                  onClick={() => handleExportBackup('single')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  <Download className="w-3.5 h-3.5" /> Exportar solo este perfil
                </button>
                {store.profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteProfile}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs font-semibold text-rose-600 dark:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Eliminar
                  </button>
                )}
              </div>
            </div>

            {/* Crear nuevo perfil */}
            <form onSubmit={handleCreateProfile} className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Crear nuevo perfil
              </div>
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Nombre del perfil *
                </span>
                <input
                  type="text"
                  placeholder="Ej. Hermano / Madre"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Rol</span>
                  <select
                    value={newProfileRole}
                    onChange={(e) => setNewProfileRole(e.target.value as FiscalProfile['role'])}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="Inversor">Inversor</option>
                    <option value="Pensionista / Padres">Pensionista / Padres</option>
                    <option value="Familiar">Familiar</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">CCAA</span>
                  <select
                    value={newProfileCcaa}
                    onChange={(e) => setNewProfileCcaa(e.target.value as ComunidadAutonoma)}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="Cataluña">Cataluña</option>
                    <option value="Madrid">Madrid</option>
                    <option value="Andalucía">Andalucía</option>
                    <option value="Comunidad Valenciana">Comunidad Valenciana</option>
                    <option value="Galicia">Galicia</option>
                    <option value="País Vasco / Navarra (Foral)">País Vasco / Navarra</option>
                    <option value="Otra CCAA (Estatal ref.)">Otra CCAA</option>
                  </select>
                </label>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition"
              >
                Crear Perfil
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
