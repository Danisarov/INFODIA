import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Globe,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  LogIn,
  LogOut,
  Plus,
  Share2,
  Upload,
} from 'lucide-react';
import {
  MONTH_NAMES_ES,
  type InfodiaReportDoc,
  type WorkspaceInfo,
} from './types/infodia';
import {
  initializeUserWorkspaces,
  loadPublicSiteWorkspace,
  loginWithGoogle,
  logoutUser,
  removeInfodiaReport,
  saveInfodiaReport,
  setWorkspacePublicSitesAccess,
  subscribeAuth,
  subscribeWorkspaceReports,
} from './lib/firebase';
import { SAMPLE_INFODIA_2026_12_13 } from './data/sampleInfodia';
import { DashboardOverview } from './components/DashboardOverview';
import { AnnualGlobalView } from './components/AnnualGlobalView';
import { HistoricalArchiveView } from './components/HistoricalArchiveView';
import { TodayInfodiaView } from './components/TodayInfodiaView';
import { UploadModal } from './components/UploadModal';
import { ShareModal } from './components/ShareModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { RotatingBackground } from './components/RotatingBackground';
import { formatDateEs } from './utils/formatters';

type ActiveTab = 'infodia' | 'annual' | 'archive';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceInfo[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceInfo | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [reports, setReports] = useState<InfodiaReportDoc[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('infodia');
  const [focusToday, setFocusToday] = useState<boolean>(true);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [selectedReportId, setSelectedReportId] = useState<string>('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const [togglingPublic, setTogglingPublic] = useState(false);

  // Throw Firestore listener errors inside render so ErrorBoundary surfaces them
  if (asyncError) {
    throw asyncError;
  }

  const isEmbedded = useMemo(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const urlWsParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('ws');
  }, []);

  // Detect invite query params (?ws=...&code=...)
  const inviteParams = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const ws = params.get('ws');
    const code = params.get('code');
    return ws && code ? { ws, code } : null;
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;

    let cancelled = false;
    setWorkspaceLoading(true);
    setWorkspaceError(null);

    if (!user) {
      setWorkspaces([]);
      loadPublicSiteWorkspace(urlWsParam)
        .then((publicWs) => {
          if (cancelled) return;
          setActiveWorkspace(publicWs);
        })
        .catch(() => {
          if (cancelled) return;
          setActiveWorkspace(null);
        })
        .finally(() => {
          if (!cancelled) setWorkspaceLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }

    initializeUserWorkspaces(user, inviteParams || undefined)
      .then(({ workspaces: wsList, activeWorkspace: activeWs }) => {
        if (cancelled) return;
        setWorkspaces(wsList);
        setActiveWorkspace(activeWs);
        if (inviteParams) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setWorkspaceError(err instanceof Error ? err.message : 'Error cargando espacio de trabajo.');
      })
      .finally(() => {
        if (!cancelled) setWorkspaceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, inviteParams, urlWsParam]);

  const activeWsId = activeWorkspace?.workspaceId || '';

  useEffect(() => {
    if (!authReady || !activeWsId) {
      setReports([]);
      return;
    }

    setReportsLoading(true);
    const unsubscribe = subscribeWorkspaceReports(
      activeWsId,
      (list) => {
        setReports(list);
        setReportsLoading(false);
      },
      (err) => {
        setReportsLoading(false);
        setAsyncError(err);
      }
    );

    return unsubscribe;
  }, [authReady, activeWsId]);

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(reports.map((r) => r.year))).sort((a, b) => b - a);
    return years;
  }, [reports]);

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      const matchYear = selectedYear === 'all' || r.year === selectedYear;
      const matchMonth = selectedMonth === 'all' || r.month === selectedMonth;
      return matchYear && matchMonth;
    });
  }, [reports, selectedYear, selectedMonth]);

  const activeReport = useMemo(() => {
    if (filteredReports.length === 0) return null;
    const found = filteredReports.find((r) => r.reportId === selectedReportId);
    return found || filteredReports[0];
  }, [filteredReports, selectedReportId]);

  const activeIndex = useMemo(() => {
    if (!activeReport) return -1;
    return filteredReports.findIndex((r) => r.reportId === activeReport.reportId);
  }, [filteredReports, activeReport]);

  const canEdit = Boolean(
    user && (activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'editor')
  );

  const handlePublicAccessChanged = (workspaceId: string, enabled: boolean) => {
    setWorkspaces((prev) =>
      prev.map((w) => (w.workspaceId === workspaceId ? { ...w, publicRead: enabled } : w))
    );
    setActiveWorkspace((prev) =>
      prev && prev.workspaceId === workspaceId ? { ...prev, publicRead: enabled } : prev
    );
  };

  const handleQuickTogglePublicSites = async () => {
    if (!user || !activeWorkspace || activeWorkspace.role !== 'owner') return;
    setTogglingPublic(true);
    setWorkspaceError(null);
    const nextState = !activeWorkspace.publicRead;
    try {
      await setWorkspacePublicSitesAccess(activeWorkspace, user, nextState);
      handlePublicAccessChanged(activeWorkspace.workspaceId, nextState);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'No se pudo actualizar acceso público.');
    } finally {
      setTogglingPublic(false);
    }
  };

  const handleSignIn = async () => {
    setSigningIn(true);
    setWorkspaceError(null);
    try {
      await loginWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      if (isEmbedded && (msg.includes('popup') || msg.includes('blocked') || msg.includes('closed'))) {
        setWorkspaceError(
          'El navegador bloqueó la ventana de Google dentro de la vista incrustada. Usa "Abrir en pestaña nueva" para iniciar sesión una vez y luego recarga esta página.'
        );
      } else {
        setWorkspaceError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleLoadSample = async () => {
    if (!activeWorkspace || !user) return;
    setLoadingSample(true);
    try {
      await saveInfodiaReport(activeWorkspace.workspaceId, SAMPLE_INFODIA_2026_12_13, user);
      setSelectedYear('all');
      setSelectedMonth('all');
      setSelectedReportId(SAMPLE_INFODIA_2026_12_13.reportId);
      setFocusToday(SAMPLE_INFODIA_2026_12_13.reportDate === todayIso);
    } finally {
      setLoadingSample(false);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!activeWorkspace) return;
    await removeInfodiaReport(activeWorkspace.workspaceId, reportId);
  };

  const handlePrevDay = () => {
    if (activeIndex < filteredReports.length - 1) {
      setFocusToday(false);
      setSelectedReportId(filteredReports[activeIndex + 1].reportId);
    }
  };

  const handleNextDay = () => {
    if (activeIndex > 0) {
      setFocusToday(false);
      setSelectedReportId(filteredReports[activeIndex - 1].reportId);
    }
  };

  const handleSelectToday = () => {
    setSelectedYear('all');
    setSelectedMonth('all');
    setSelectedReportId('');
    setFocusToday(true);
    setActiveTab('infodia');
  };

  const handleSelectHistoricalReport = (reportId: string) => {
    setSelectedReportId(reportId);
    setFocusToday(reportId === todayIso);
    setActiveTab('infodia');
  };

  const targetDailyIso = focusToday ? todayIso : activeReport?.reportDate || todayIso;

  const isWelcomeView = authReady && !workspaceLoading && !user && !activeWorkspace;

  return (
    <div className="relative min-h-screen bg-[#071426] text-white flex flex-col">
      <RotatingBackground variant={isWelcomeView ? 'hero' : 'ambient'} />

      {/* Top Bar Contract: strictly 3 zones */}
      <header className="no-print relative z-10 bg-[#0C213D]/95 backdrop-blur-sm border-b border-[#1E3A5F] px-4 sm:px-6 lg:px-8 py-3.5">
        <div className="w-full flex items-center justify-between gap-6">
          <a
            href="./"
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            INFODIA Analytics
          </a>

          {user || activeWorkspace ? (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
              <button
                type="button"
                onClick={() => setActiveTab('infodia')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === 'infodia'
                    ? 'text-white border-b-2 border-slate-300'
                    : 'hover:text-slate-200'
                }`}
              >
                INFODIA
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('annual')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === 'annual'
                    ? 'text-white border-b-2 border-slate-300'
                    : 'hover:text-slate-200'
                }`}
              >
                Análisis Anual
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('archive')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === 'archive'
                    ? 'text-white border-b-2 border-slate-300'
                    : 'hover:text-slate-200'
                }`}
              >
                Histórico
              </button>
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="whitespace-nowrap shrink-0 pb-0.5 hover:text-slate-200 transition-colors cursor-pointer"
              >
                Exportar
              </button>
            </nav>
          ) : (
            <div />
          )}

          <div className="shrink-0">
            {user ? (
              canEdit ? (
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Subir INFODIA
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#112B4E] border border-[#1E3A5F] rounded-lg hover:bg-[#173866] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-slate-300" />
                  Exportar Datos
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={!authReady || signingIn}
                onClick={handleSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Conectando...' : 'Ingresar con Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace Filter & Action Toolbar */}
      {activeWorkspace && (
        <div className="no-print relative z-10 bg-[#0A1B33]/92 backdrop-blur-sm border-b border-[#1E3A5F] px-4 sm:px-6 lg:px-8 py-2.5">
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            {/* Mobile Tab Switcher + Date Filters */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex md:hidden items-center gap-1 p-1 bg-[#112B4E] rounded-lg">
                {(['infodia', 'annual', 'archive'] as ActiveTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      activeTab === tab ? 'bg-slate-600 text-white' : 'text-slate-300'
                    }`}
                  >
                    {tab === 'infodia' ? 'INFODIA' : tab === 'annual' ? 'Anual' : 'Histórico'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleSelectToday}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  focusToday && activeTab === 'infodia'
                    ? 'bg-slate-600 border-slate-400 text-white'
                    : 'bg-[#112B4E] border-[#1E3A5F] text-slate-200 hover:bg-[#173866]'
                }`}
                title={`Ver estado de hoy (${todayIso})`}
              >
                Hoy
              </button>

              <select
                aria-label="Filtrar por año"
                value={selectedYear}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedYear(val === 'all' ? 'all' : Number(val));
                  setSelectedReportId('');
                  setFocusToday(false);
                }}
                className="px-2.5 py-1.5 text-xs border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-slate-100"
              >
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    Año {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por mes"
                value={selectedMonth}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedMonth(val === 'all' ? 'all' : Number(val));
                  setSelectedReportId('');
                  setFocusToday(false);
                }}
                className="px-2.5 py-1.5 text-xs border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-slate-100"
              >
                <option value="all">Todos los meses</option>
                {MONTH_NAMES_ES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>

              {filteredReports.length > 0 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handlePrevDay}
                    disabled={activeIndex >= filteredReports.length - 1}
                    title="Día anterior"
                    className="p-1.5 border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-slate-200 hover:bg-[#173866] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <select
                    aria-label="Seleccionar día INFODIA"
                    value={activeReport?.reportId || ''}
                    onChange={(e) => {
                      setSelectedReportId(e.target.value);
                      setFocusToday(e.target.value === todayIso);
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-white"
                  >
                    {filteredReports.map((r) => (
                      <option key={r.reportId} value={r.reportId}>
                        {r.reportDate} ({r.sourceFormat.toUpperCase()})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleNextDay}
                    disabled={activeIndex <= 0}
                    title="Día siguiente"
                    className="p-1.5 border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-slate-200 hover:bg-[#173866] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Right Controls: Workspace, Share, PWA Install, Account */}
            <div className="flex flex-wrap items-center gap-2.5">
              {workspaces.length > 1 && (
                <select
                  aria-label="Espacio de trabajo"
                  value={activeWorkspace.workspaceId}
                  onChange={(e) => {
                    const next = workspaces.find((w) => w.workspaceId === e.target.value);
                    if (next) setActiveWorkspace(next);
                  }}
                  className="px-2.5 py-1.5 text-xs border border-[#1E3A5F] rounded-lg bg-[#112B4E] text-slate-100 max-w-[180px] truncate"
                >
                  {workspaces.map((w) => (
                    <option key={w.workspaceId} value={w.workspaceId}>
                      {w.name}
                    </option>
                  ))}
                </select>
              )}

              {user && activeWorkspace.role === 'owner' && (
                <button
                  type="button"
                  disabled={togglingPublic}
                  onClick={handleQuickTogglePublicSites}
                  title="Habilitar o deshabilitar lectura sin inicio de sesión para visitantes de Google Sites"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeWorkspace.publicRead
                      ? 'bg-slate-600 border-slate-400 text-white'
                      : 'bg-[#112B4E] border-[#1E3A5F] text-slate-200 hover:bg-[#173866]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5 text-slate-200" />
                  {togglingPublic
                    ? 'Actualizando...'
                    : activeWorkspace.publicRead
                    ? 'Sites: Público'
                    : 'Habilitar para Sites'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-100 bg-[#112B4E] border border-[#1E3A5F] rounded-lg hover:bg-[#173866] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-slate-300" />
                Compartir Web
              </button>

              <PWAInstallButton />

              {user && (
                <div className="flex items-center gap-2 pl-2 border-l border-[#1E3A5F] text-xs text-slate-300">
                  <span className="hidden sm:inline truncate max-w-[140px]">
                    {user.displayName || user.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => logoutUser()}
                    title="Cerrar sesión"
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-[#112B4E] cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {!authReady || workspaceLoading ? (
          <div className="space-y-6">
            <div className="h-8 w-72 bg-[#112B4E] rounded animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 bg-[#0C213D] border border-[#1E3A5F] rounded-xl animate-pulse" />
              ))}
            </div>
            <div className="h-80 bg-[#0C213D] border border-[#1E3A5F] rounded-xl animate-pulse" />
          </div>
        ) : !user && !activeWorkspace ? (
          <div className="max-w-3xl mx-auto py-12">
            <div className="bg-[#0C213D]/85 backdrop-blur-md border border-[#264975] rounded-xl p-8 md:p-10 shadow-2xl">
              <p className="text-xs font-medium text-slate-300">
                Control Operativo Pesquero · 2025 – 2026+
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white leading-tight">
                Digitaliza, acumula y analiza tus reportes diarios INFODIA en un solo lugar
              </h1>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-2xl">
                Sube archivos INFODIA en PDF o Excel de forma individual o masiva. La plataforma extrae automáticamente las capturas industriales y artesanales, producción de harina y aceite, saldos de cuotas, descargas PAM y flota externa, permitiendo filtrar por año, mes y día, instalar la app en tu PC y compartirla vía web con tu equipo.
              </p>

              {inviteParams && (
                <div className="mt-5 p-4 bg-[#112B4E] border border-slate-500/60 rounded-lg text-xs text-slate-200">
                  Recibiste una invitación para acceder a un espacio INFODIA compartido. Inicia sesión con Google para unirte automáticamente.
                </div>
              )}

              {workspaceError && (
                <div className="mt-5 p-4 bg-rose-950/60 border border-rose-700/60 rounded-lg text-xs text-rose-200">
                  {workspaceError}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={handleSignIn}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {signingIn ? 'Conectando...' : 'Ingresar con Google para comenzar'}
                </button>
                {isEmbedded && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-200 bg-[#112B4E] border border-[#1E3A5F] rounded-lg hover:bg-[#173866] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-slate-300" />
                    Abrir en pestaña nueva
                  </a>
                )}
                <PWAInstallButton />
              </div>

              <div className="mt-8 pt-6 border-t border-[#1E3A5F] grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
                <div>
                  <h3 className="font-semibold text-white">Extracción PDF y Excel</h3>
                  <p className="mt-1 text-slate-400">
                    Soporta ambas modalidades de envío diario e ingesta masiva de históricos 2025 y 2026.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white">Filtros Año, Mes y Día</h3>
                  <p className="mt-1 text-slate-400">
                    Navega día a día, revisa la cobertura anual y compara la evolución mensual.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white">Instalable en PC y Web</h3>
                  <p className="mt-1 text-slate-400">
                    Funciona como app de escritorio PWA y genera enlaces seguros para tu equipo.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : workspaceError ? (
          <div className="bg-[#0C213D] border border-rose-700/60 rounded-xl p-6 text-sm text-rose-200">
            {workspaceError}
          </div>
        ) : reportsLoading ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 bg-[#0C213D] border border-[#1E3A5F] rounded-xl animate-pulse" />
              ))}
            </div>
          </div>
        ) : activeTab === 'infodia' ? (
          <div className="space-y-8">
            <TodayInfodiaView
              workspaceId={activeWsId}
              targetIso={targetDailyIso}
              todayIso={todayIso}
              isViewingToday={focusToday}
              allReports={reports}
              canEdit={canEdit}
              onOpenUpload={() => setUploadOpen(true)}
              onSelectToday={handleSelectToday}
              onSelectReport={handleSelectHistoricalReport}
            />

            {activeReport ? (
              <div className="pt-6 border-t border-[#1E3A5F] space-y-4">
                {focusToday && targetDailyIso !== activeReport.reportDate && (
                  <div className="px-4 py-2.5 rounded-lg bg-[#0C213D] border border-[#1E3A5F] text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Resumen Operativo, Flota y Descargas correspondiente al último reporte publicado:{' '}
                      <strong className="text-white">{formatDateEs(activeReport.reportDate)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSelectHistoricalReport(activeReport.reportId)}
                      className="text-xs font-medium text-slate-200 hover:text-white underline cursor-pointer"
                    >
                      Ver detalle diario de esa fecha
                    </button>
                  </div>
                )}
                <DashboardOverview
                  activeReport={activeReport}
                  allReports={reports}
                  selectedYear={selectedYear}
                  selectedMonth={selectedMonth}
                  onNavigateTab={setActiveTab}
                />
              </div>
            ) : (
              reports.length > 0 && (
                <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-8 text-center">
                  <p className="text-sm text-slate-300">
                    No existen reportes INFODIA para el filtro seleccionado ({selectedYear === 'all' ? 'Todos los años' : selectedYear}{' '}
                    {selectedMonth === 'all' ? '' : `· ${MONTH_NAMES_ES[selectedMonth - 1]}`}).
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedYear('all');
                      setSelectedMonth('all');
                      setFocusToday(false);
                    }}
                    className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                </div>
              )
            )}

            {reports.length === 0 && canEdit && (
              <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-slate-300">
                  <p className="text-sm font-semibold text-white">Comienza cargando tus archivos INFODIA</p>
                  <p className="mt-0.5 text-slate-400">
                    Sube archivos PDF o Excel (2025, 2026 o actuales) para activar el Resumen Operativo, Flota y Descargas.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Subir PDF o Excel INFODIA
                  </button>
                  <button
                    type="button"
                    disabled={loadingSample}
                    onClick={handleLoadSample}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-100 bg-[#112B4E] border border-[#1E3A5F] rounded-lg hover:bg-[#173866] transition-colors cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-300" />
                    {loadingSample ? 'Cargando...' : 'Cargar INFODIA de muestra (13-12-2026)'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : reports.length === 0 ? (
          <div className="max-w-2xl mx-auto bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-8 text-center">
            <Upload className="w-10 h-10 mx-auto text-slate-300" />
            <h1 className="mt-4 text-xl font-semibold text-white">
              Aún no hay reportes INFODIA acumulados
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              Sube tus archivos diarios en PDF o Excel (de 2025, 2026 o actuales) para generar el dashboard operativo y construir tu histórico.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    Subir PDF o Excel INFODIA
                  </button>
                  <button
                    type="button"
                    disabled={loadingSample}
                    onClick={handleLoadSample}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-100 bg-[#112B4E] border border-[#1E3A5F] rounded-lg hover:bg-[#173866] transition-colors cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-slate-300" />
                    {loadingSample ? 'Cargando...' : 'Cargar INFODIA de muestra (13-12-2026)'}
                  </button>
                </>
              )}
            </div>
          </div>
        ) : !activeReport ? (
          <div className="bg-[#0C213D] border border-[#1E3A5F] rounded-xl p-8 text-center">
            <p className="text-sm text-slate-300">
              No existen reportes INFODIA para el filtro seleccionado ({selectedYear === 'all' ? 'Todos los años' : selectedYear}{' '}
              {selectedMonth === 'all' ? '' : `· ${MONTH_NAMES_ES[selectedMonth - 1]}`}).
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedYear('all');
                setSelectedMonth('all');
              }}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 cursor-pointer"
            >
              Limpiar filtros
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'annual' && (
              <AnnualGlobalView
                activeReport={activeReport}
                allReports={reports}
                selectedYear={selectedYear}
              />
            )}
            {activeTab === 'archive' && (
              <HistoricalArchiveView
                workspaceId={activeWsId}
                reports={filteredReports}
                activeReportId={activeReport.reportId}
                canEdit={canEdit}
                onSelectReport={handleSelectHistoricalReport}
                onDeleteReport={handleDeleteReport}
                onOpenUpload={() => setUploadOpen(true)}
              />
            )}
          </>
        )}
      </main>

      <footer className="no-print relative z-10 border-t border-[#1E3A5F] bg-[#0C213D]/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8 py-4 text-xs text-slate-400">
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <span>INFODIA Analytics · Plataforma de Gestión de Capturas y Flota</span>
          <span className="text-slate-300">
            {reports.length} {reports.length === 1 ? 'reporte acumulado' : 'reportes acumulados'}
          </span>
        </div>
      </footer>

      {activeWorkspace && (
        <>
          {user && (
            <UploadModal
              open={uploadOpen}
              onClose={() => setUploadOpen(false)}
              workspaceId={activeWorkspace.workspaceId}
              user={user}
              onReportSaved={(reportDate) => {
                setSelectedYear('all');
                setSelectedMonth('all');
                setSelectedReportId(reportDate);
                setFocusToday(reportDate === todayIso);
                setActiveTab('infodia');
              }}
            />
          )}
          <ShareModal
            open={shareOpen}
            onClose={() => setShareOpen(false)}
            workspace={activeWorkspace}
            user={user}
            filteredReports={filteredReports}
            onPublicAccessChanged={handlePublicAccessChanged}
          />
        </>
      )}

      <OfflineIndicator />
    </div>
  );
}
