import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ExternalLink,
  LogIn,
  LogOut,
  Plus,
  Settings,
  Upload,
} from 'lucide-react';
import {
  MONTH_NAMES_ES,
  type InfodiaReportDoc,
  type WorkspaceActivityLogDoc,
  type WorkspaceInfo,
  type WorkspaceMemberDoc,
  type WorkspacePresenceDoc,
} from './types/infodia';
import {
  getRoleLabelEs,
  getSafeUserDisplayName,
  initializeUserWorkspaces,
  loadPublicSiteWorkspace,
  loginWithGoogle,
  logoutUser,
  recordWorkspaceActivity,
  removeInfodiaReport,
  subscribeAuth,
  subscribeCurrentMemberRole,
  subscribeWorkspaceActivityLogs,
  subscribeWorkspaceMembers,
  subscribeWorkspacePresence,
  subscribeWorkspaceReports,
  upsertWorkspacePresence,
} from './lib/firebase';
import { DashboardOverview } from './components/DashboardOverview';
import { AnnualGlobalView } from './components/AnnualGlobalView';
import { HistoricalArchiveView } from './components/HistoricalArchiveView';
import { TodayInfodiaView } from './components/TodayInfodiaView';
import { DateWheelSidebar } from './components/DateWheelSidebar';
import { UploadModal, type UploadSourceMode } from './components/UploadModal';
import { ShareModal, type SettingsTab } from './components/ShareModal';
import { ConnectedUsersBadge } from './components/ConnectedUsersBadge';
import { OfflineIndicator } from './components/PWAControls';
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
  const [members, setMembers] = useState<WorkspaceMemberDoc[]>([]);
  const [presenceList, setPresenceList] = useState<WorkspacePresenceDoc[]>([]);
  const [activityLogs, setActivityLogs] = useState<WorkspaceActivityLogDoc[]>([]);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('infodia');
  const [focusToday, setFocusToday] = useState<boolean>(true);
  const [selectedYear, setSelectedYear] = useState<number | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [selectedReportId, setSelectedReportId] = useState<string>('');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadInitialYear, setUploadInitialYear] = useState<number | 'all'>('all');
  const [uploadInitialSource, setUploadInitialSource] = useState<UploadSourceMode>('local');
  const [shareOpen, setShareOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('users');
  const [signingIn, setSigningIn] = useState(false);

  const openUploadModal = (year: number | 'all' = 'all', source: UploadSourceMode = 'local') => {
    setUploadInitialYear(year);
    setUploadInitialSource(source);
    setUploadOpen(true);
  };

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

    initializeUserWorkspaces(user, inviteParams || undefined, urlWsParam)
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
  const activeRole = activeWorkspace?.role || 'viewer';
  const currentUserUid = user?.uid || '';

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

  // Keep current user's workspace role synced in real time
  useEffect(() => {
    if (!authReady || !activeWsId || !currentUserUid) return;
    return subscribeCurrentMemberRole(activeWsId, currentUserUid, (liveRole) => {
      if (!liveRole) return;
      setWorkspaces((prev) =>
        prev.map((w) => (w.workspaceId === activeWsId ? { ...w, role: liveRole } : w))
      );
      setActiveWorkspace((prev) =>
        prev && prev.workspaceId === activeWsId && prev.role !== liveRole
          ? { ...prev, role: liveRole }
          : prev
      );
    });
  }, [authReady, activeWsId, currentUserUid]);

  // Subscribe to workspace members, live connected presence, and audit history
  useEffect(() => {
    if (!authReady || !activeWsId || !currentUserUid) {
      setMembers([]);
      setPresenceList([]);
      setActivityLogs([]);
      return;
    }

    const unsubMembers = subscribeWorkspaceMembers(
      activeWsId,
      setMembers,
      (err) => setAsyncError(err)
    );
    const unsubPresence = subscribeWorkspacePresence(
      activeWsId,
      setPresenceList,
      (err) => setAsyncError(err)
    );
    const unsubLogs = subscribeWorkspaceActivityLogs(
      activeWsId,
      setActivityLogs,
      (err) => setAsyncError(err)
    );

    return () => {
      unsubMembers();
      unsubPresence();
      unsubLogs();
    };
  }, [authReady, activeWsId, currentUserUid]);

  // Record login event once per browser session per workspace
  useEffect(() => {
    if (!authReady || !user || !activeWsId || !activeWorkspace) return;
    const sessionKey = `infodia_login_logged_${activeWsId}_${user.uid}`;
    try {
      if (sessionStorage.getItem(sessionKey)) return;
      sessionStorage.setItem(sessionKey, '1');
    } catch {
      // ignore storage errors
    }

    recordWorkspaceActivity(
      activeWsId,
      user,
      activeWorkspace.role,
      'login',
      activeWorkspace.name,
      `Ingresó a la plataforma INFODIA (${getRoleLabelEs(activeWorkspace.role)})`
    ).catch(() => {});
  }, [authReady, user, activeWsId, activeWorkspace?.role, activeWorkspace?.name]);

  // Real-time presence heartbeat (every 45s while visible + pagehide offline)
  const currentViewLabel = shareOpen
    ? 'Configuración'
    : activeTab === 'infodia'
    ? 'INFODIA'
    : activeTab === 'annual'
    ? 'Análisis Anual'
    : 'Histórico';

  useEffect(() => {
    if (!authReady || !user || !activeWsId) return;

    const sendHeartbeat = (online: boolean) => {
      upsertWorkspacePresence(activeWsId, user, activeRole, currentViewLabel, online).catch(
        () => {}
      );
    };

    sendHeartbeat(true);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat(true);
      }
    }, 45_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat(true);
      }
    };

    const handlePageHide = () => {
      sendHeartbeat(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authReady, user, activeWsId, activeRole, currentViewLabel]);

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const availableYears = useMemo(() => {
    const yearSet = new Set<number>([2025, 2026, 2027]);
    reports.forEach((r) => yearSet.add(r.year));
    return Array.from(yearSet).sort((a, b) => b - a);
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

  const canEdit = Boolean(
    user && (activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'editor')
  );
  const canDelete = Boolean(user && activeWorkspace?.role === 'owner');
  const canPrint = Boolean(
    user && (activeWorkspace?.role === 'owner' || activeWorkspace?.role === 'editor')
  );

  const handleRecordPrint = (targetLabel: string, details: string) => {
    if (!user || !activeWorkspace) return;
    recordWorkspaceActivity(
      activeWorkspace.workspaceId,
      user,
      activeWorkspace.role,
      'report_print',
      targetLabel,
      details
    ).catch(() => {});
  };

  const handlePublicAccessChanged = (workspaceId: string, enabled: boolean) => {
    setWorkspaces((prev) =>
      prev.map((w) => (w.workspaceId === workspaceId ? { ...w, publicRead: enabled } : w))
    );
    setActiveWorkspace((prev) =>
      prev && prev.workspaceId === workspaceId ? { ...prev, publicRead: enabled } : prev
    );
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

  const handleLogout = async () => {
    if (user && activeWsId) {
      await upsertWorkspacePresence(
        activeWsId,
        user,
        activeRole,
        currentViewLabel,
        false
      ).catch(() => {});
      try {
        sessionStorage.removeItem(`infodia_login_logged_${activeWsId}_${user.uid}`);
      } catch {
        // ignore
      }
    }
    await logoutUser();
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!activeWorkspace || !canDelete) return;
    await removeInfodiaReport(
      activeWorkspace.workspaceId,
      reportId,
      user,
      activeWorkspace.role
    );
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
    <div className="relative min-h-screen bg-[#09090B] text-white flex flex-col">
      <RotatingBackground variant={isWelcomeView ? 'hero' : 'ambient'} />

      {/* Top Bar Contract: strictly 3 zones */}
      <header className="no-print relative z-10 bg-black/80 backdrop-blur-md border-b border-zinc-800/80 px-4 sm:px-6 lg:px-8 py-3.5">
        <div className="w-full flex items-center justify-between gap-6">
          <a
            href="./"
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display"
          >
            <img
              src="./assets/logos/alimar_white_emblem.png"
              alt="ALIMAR"
              className="h-6 w-auto object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <span>INFODIA Analytics</span>
          </a>

          {user || activeWorkspace ? (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400">
              <button
                type="button"
                onClick={() => setActiveTab('infodia')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === 'infodia'
                    ? 'text-white border-b-2 border-zinc-300'
                    : 'hover:text-zinc-200'
                }`}
              >
                INFODIA
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('annual')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === 'annual'
                    ? 'text-white border-b-2 border-zinc-300'
                    : 'hover:text-zinc-200'
                }`}
              >
                Análisis Anual
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('archive')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeTab === 'archive'
                    ? 'text-white border-b-2 border-zinc-300'
                    : 'hover:text-zinc-200'
                }`}
              >
                Histórico
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('users');
                  setShareOpen(true);
                }}
                className="whitespace-nowrap shrink-0 pb-0.5 hover:text-zinc-200 transition-colors cursor-pointer"
              >
                Configuración
              </button>
            </nav>
          ) : (
            <div />
          )}

          <div className="shrink-0 flex items-center gap-2.5">
            {activeWorkspace && workspaces.length > 1 && (
              <select
                aria-label="Espacio de trabajo"
                value={activeWorkspace.workspaceId}
                onChange={(e) => {
                  const next = workspaces.find((w) => w.workspaceId === e.target.value);
                  if (next) setActiveWorkspace(next);
                }}
                className="hidden md:block px-2.5 py-1.5 text-xs border border-zinc-700/75 rounded-lg bg-zinc-900/80 text-zinc-100 max-w-[160px] truncate"
              >
                {workspaces.map((w) => (
                  <option key={w.workspaceId} value={w.workspaceId}>
                    {w.name}
                  </option>
                ))}
              </select>
            )}

            {user ? (
              <>
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => openUploadModal(selectedYear, 'local')}
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-600/70 rounded-lg hover:bg-zinc-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Subir INFODIA
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('users');
                      setShareOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-white bg-zinc-900/80 border border-zinc-700/75 rounded-lg hover:bg-zinc-800/85 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5 text-zinc-300" />
                    Configuración
                  </button>
                )}

                {activeWorkspace && (
                  <div className="hidden md:flex items-center gap-2 pl-2.5 border-l border-zinc-800 text-xs text-zinc-300">
                    <span className="truncate max-w-[140px]">
                      {getSafeUserDisplayName(user)}
                    </span>
                    <span className="hidden xl:inline text-[11px] text-zinc-400">
                      {getRoleLabelEs(activeWorkspace.role)}
                    </span>
                    <button
                      type="button"
                      onClick={handleLogout}
                      title={`Cerrar sesión (${getSafeUserDisplayName(user)})`}
                      className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800/80 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={!authReady || signingIn}
                onClick={handleSignIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-600/70 rounded-lg hover:bg-zinc-600 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Conectando...' : 'Ingresar con Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Compact Header Right Controls moved inline above for infodia */}
      {activeWorkspace && (
        <div
          className={`no-print relative z-10 bg-zinc-950/60 backdrop-blur-md border-b border-zinc-800/70 px-4 sm:px-6 lg:px-8 py-2 ${
            activeTab === 'infodia' ? 'md:hidden' : ''
          }`}
        >
          <div className="w-full flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Mobile Tab Switcher */}
              <div className="flex md:hidden items-center gap-1 p-1 bg-zinc-900/80 rounded-lg">
                {(['infodia', 'annual', 'archive'] as ActiveTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                      activeTab === tab ? 'bg-zinc-700 text-white' : 'text-zinc-300'
                    }`}
                  >
                    {tab === 'infodia' ? 'INFODIA' : tab === 'annual' ? 'Anual' : 'Histórico'}
                  </button>
                ))}
              </div>

              {/* Year / Month Filter strictly for Annual & Archive tabs */}
              {activeTab !== 'infodia' && (
                <>
                  <select
                    aria-label="Filtrar por año"
                    value={selectedYear}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedYear(val === 'all' ? 'all' : Number(val));
                      setSelectedReportId('');
                      setFocusToday(false);
                    }}
                    className="px-2.5 py-1.5 text-xs border border-zinc-700/75 rounded-lg bg-zinc-900/80 text-zinc-100"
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
                    className="px-2.5 py-1.5 text-xs border border-zinc-700/75 rounded-lg bg-zinc-900/80 text-zinc-100"
                  >
                    <option value="all">Todos los meses</option>
                    {MONTH_NAMES_ES.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <div className="flex md:hidden items-center gap-2">
              {workspaces.length > 1 && (
                <select
                  aria-label="Espacio de trabajo"
                  value={activeWorkspace.workspaceId}
                  onChange={(e) => {
                    const next = workspaces.find((w) => w.workspaceId === e.target.value);
                    if (next) setActiveWorkspace(next);
                  }}
                  className="px-2.5 py-1.5 text-xs border border-zinc-700/75 rounded-lg bg-zinc-900/80 text-zinc-100 max-w-[180px] truncate"
                >
                  {workspaces.map((w) => (
                    <option key={w.workspaceId} value={w.workspaceId}>
                      {w.name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => {
                  setSettingsTab('users');
                  setShareOpen(true);
                }}
                title="Configuración de usuarios, historial, Google Sites y exportación"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-zinc-100 bg-zinc-900/80 border border-zinc-700/75 rounded-lg hover:bg-zinc-800/85 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-zinc-300" />
                <span className="hidden sm:inline">Configuración</span>
              </button>

              {user && (
                <div className="flex items-center gap-2 pl-2 border-l border-zinc-700/75 text-xs text-zinc-300">
                  <span className="hidden sm:inline truncate max-w-[150px]">
                    {getSafeUserDisplayName(user)}
                  </span>
                  <span className="hidden md:inline px-1.5 py-0.5 rounded text-[10px] font-medium bg-zinc-900 border border-zinc-700/80 text-zinc-300">
                    {getRoleLabelEs(activeWorkspace.role)}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Cerrar sesión"
                    className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800/80 cursor-pointer"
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
      <main
        className={`relative z-10 flex-1 w-full px-4 sm:px-6 lg:px-8 ${
          activeTab === 'infodia' ? 'py-4 sm:py-5' : 'py-6 sm:py-8'
        }`}
      >
        {!authReady || workspaceLoading ? (
          <div className="space-y-6">
            <div className="h-8 w-72 bg-zinc-800/70 rounded animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 bg-zinc-900/70 border border-zinc-800/80 rounded-xl animate-pulse" />
              ))}
            </div>
            <div className="h-80 bg-zinc-900/70 border border-zinc-800/80 rounded-xl animate-pulse" />
          </div>
        ) : !user && !activeWorkspace ? (
          <div className="max-w-3xl mx-auto py-12">
            <div className="bg-black/75 backdrop-blur-md border border-zinc-700/70 rounded-xl p-8 md:p-10 shadow-2xl">
              <p className="text-xs font-medium text-zinc-300">
                Control Operativo Pesquero · 2025 – 2027+
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white leading-tight">
                Digitaliza, acumula y analiza tus reportes diarios INFODIA en un solo lugar
              </h1>
              <p className="mt-4 text-sm text-zinc-300 leading-relaxed max-w-2xl">
                Sube archivos INFODIA en PDF o Excel de forma individual o masiva. La plataforma extrae automáticamente las capturas industriales y artesanales, producción de harina y aceite, saldos de cuotas, descargas PAM y flota externa, permitiendo filtrar por año, mes y día, instalar la app en tu PC y compartirla vía web con tu equipo.
              </p>

              {inviteParams && (
                <div className="mt-5 p-4 bg-zinc-900/80 border border-zinc-700/70 rounded-lg text-xs text-zinc-200">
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
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-zinc-700/90 border border-zinc-500/70 rounded-lg hover:bg-zinc-600 transition-colors cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {signingIn ? 'Conectando...' : 'Ingresar con Google para comenzar'}
                </button>
                {isEmbedded && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-zinc-200 bg-zinc-900/80 border border-zinc-700/75 rounded-lg hover:bg-zinc-800/85 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-zinc-300" />
                    Abrir en pestaña nueva
                  </a>
                )}
              </div>

              <div className="mt-8 pt-6 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
                <div>
                  <h3 className="font-semibold text-white">Extracción PDF y Excel</h3>
                  <p className="mt-1 text-zinc-400">
                    Soporta PDF, Excel y Google Drive para ingesta diaria o masiva de 2025, 2026 y 2027.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white">Filtros Año, Mes y Día</h3>
                  <p className="mt-1 text-zinc-400">
                    Navega día a día, revisa la cobertura anual y compara la evolución mensual.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-white">Instalable en PC y Web</h3>
                  <p className="mt-1 text-zinc-400">
                    Funciona como app de escritorio PWA y genera enlaces seguros para tu equipo.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : workspaceError ? (
          <div className="bg-zinc-950/75 backdrop-blur-md border border-rose-700/60 rounded-xl p-6 text-sm text-rose-200">
            {workspaceError}
          </div>
        ) : reportsLoading ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 bg-zinc-900/70 border border-zinc-800/80 rounded-xl animate-pulse" />
              ))}
            </div>
          </div>
        ) : activeTab === 'infodia' ? (
          <div className="flex flex-col lg:flex-row gap-5 items-start">
            {reports.length > 0 && (
              <DateWheelSidebar
                allReports={reports}
                filteredReports={filteredReports}
                activeReport={activeReport}
                availableYears={availableYears}
                selectedYear={selectedYear}
                selectedMonth={selectedMonth}
                todayIso={todayIso}
                focusToday={focusToday}
                onSelectYear={(yr) => {
                  setSelectedYear(yr);
                  setSelectedReportId('');
                  setFocusToday(false);
                }}
                onSelectMonth={(m) => {
                  setSelectedMonth(m);
                  setSelectedReportId('');
                  setFocusToday(false);
                }}
                onSelectReport={(reportId) => {
                  setSelectedReportId(reportId);
                  setFocusToday(reportId === todayIso);
                }}
                onSelectToday={handleSelectToday}
              />
            )}

            <div className="flex-1 min-w-0 w-full space-y-8">
              <TodayInfodiaView
                workspaceId={activeWsId}
                targetIso={targetDailyIso}
                todayIso={todayIso}
                isViewingToday={focusToday}
                allReports={reports}
                canEdit={canEdit}
                canPrint={canPrint}
                onRecordPrint={handleRecordPrint}
                onOpenUpload={() => openUploadModal(selectedYear, 'local')}
                onSelectToday={handleSelectToday}
                onSelectReport={handleSelectHistoricalReport}
              />

              {activeReport ? (
                <div className="pt-6 border-t border-zinc-800/80 space-y-4">
                  {focusToday && targetDailyIso !== activeReport.reportDate && (
                    <div className="px-4 py-2.5 rounded-lg bg-zinc-950/75 backdrop-blur-md border border-zinc-800/80 text-xs text-zinc-300 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Resumen Operativo, Flota y Descargas correspondiente al último reporte publicado:{' '}
                        <strong className="text-white">{formatDateEs(activeReport.reportDate)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSelectHistoricalReport(activeReport.reportId)}
                        className="text-xs font-medium text-zinc-200 hover:text-white underline cursor-pointer"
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
                    canPrint={canPrint}
                    onRecordPrint={handleRecordPrint}
                    onNavigateTab={setActiveTab}
                  />
                </div>
              ) : (
              reports.length > 0 && (
                <div className="bg-zinc-950/75 backdrop-blur-md border border-zinc-800/80 rounded-xl p-8 text-center">
                  <p className="text-sm text-zinc-300">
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
                    className="mt-4 px-4 py-2 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-600/70 rounded-lg hover:bg-zinc-600 cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                  {canEdit && selectedYear !== 'all' && (
                    <button
                      type="button"
                      onClick={() => openUploadModal(selectedYear, 'local')}
                      className="mt-4 ml-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700/85 border border-emerald-500/60 rounded-lg hover:bg-emerald-600 cursor-pointer"
                    >
                      Cargar INFODIA {selectedYear}
                    </button>
                  )}
                </div>
              )
            )}

            {reports.length === 0 && canEdit && (
              <div className="bg-zinc-950/75 backdrop-blur-md border border-zinc-800/80 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="text-xs text-zinc-300">
                  <p className="text-sm font-semibold text-white">Comienza cargando tus archivos INFODIA</p>
                  <p className="mt-0.5 text-zinc-400">
                    Sube archivos PDF o Excel (2025, 2026 o 2027) desde tu PC o Google Drive para activar el Resumen Operativo, Flota y Descargas.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openUploadModal('all', 'local')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-600/70 rounded-lg hover:bg-zinc-600 transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Subir PDF o Excel INFODIA
                  </button>
                </div>
              </div>
            )}
            </div>
          </div>
        ) : reports.length === 0 ? (
          <div className="max-w-2xl mx-auto bg-zinc-950/75 backdrop-blur-md border border-zinc-800/80 rounded-xl p-8 text-center">
            <Upload className="w-10 h-10 mx-auto text-zinc-300" />
            <h1 className="mt-4 text-xl font-semibold text-white">
              Aún no hay reportes INFODIA acumulados
            </h1>
            <p className="mt-2 text-sm text-zinc-300">
              Sube tus archivos diarios en PDF o Excel (2025, 2026 o 2027) desde tu PC o Google Drive para generar el dashboard operativo y construir tu histórico.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openUploadModal('all', 'local')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-600/70 rounded-lg hover:bg-zinc-600 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Subir PDF o Excel INFODIA
                </button>
              )}
            </div>
          </div>
        ) : !activeReport ? (
          <div className="bg-zinc-950/75 backdrop-blur-md border border-zinc-800/80 rounded-xl p-8 text-center">
            <p className="text-sm text-zinc-300">
              No existen reportes INFODIA para el filtro seleccionado ({selectedYear === 'all' ? 'Todos los años' : selectedYear}{' '}
              {selectedMonth === 'all' ? '' : `· ${MONTH_NAMES_ES[selectedMonth - 1]}`}).
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setSelectedYear('all');
                  setSelectedMonth('all');
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-zinc-700/85 border border-zinc-600/70 rounded-lg hover:bg-zinc-600 cursor-pointer"
              >
                Limpiar filtros
              </button>
              {canEdit && selectedYear !== 'all' && (
                <button
                  type="button"
                  onClick={() => openUploadModal(selectedYear, 'local')}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-700/85 border border-emerald-500/60 rounded-lg hover:bg-emerald-600 cursor-pointer"
                >
                  Cargar INFODIA {selectedYear}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'annual' && (
              <AnnualGlobalView
                workspaceId={activeWsId}
                activeReport={activeReport}
                allReports={reports}
                selectedYear={selectedYear}
                canEdit={canEdit}
                canPrint={canPrint}
                onRecordPrint={handleRecordPrint}
                onSelectReport={handleSelectHistoricalReport}
              />
            )}
            {activeTab === 'archive' && (
              <HistoricalArchiveView
                workspaceId={activeWsId}
                reports={filteredReports}
                allReports={reports}
                activeReportId={activeReport.reportId}
                canEdit={canEdit}
                canDelete={canDelete}
                canPrint={canPrint}
                onRecordPrint={handleRecordPrint}
                onSelectReport={handleSelectHistoricalReport}
                onDeleteReport={handleDeleteReport}
                onOpenUpload={(yr, source) => openUploadModal(yr ?? selectedYear, source ?? 'local')}
              />
            )}
          </>
        )}
      </main>

      <footer className="no-print relative z-10 border-t border-zinc-800/80 bg-black/80 backdrop-blur-md px-4 sm:px-6 lg:px-8 py-4 text-xs text-zinc-400">
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <span>INFODIA Analytics · Plataforma de Gestión de Capturas y Flota</span>
          <span className="text-zinc-300">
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
              actorRole={activeWorkspace.role}
              initialYear={uploadInitialYear}
              initialSource={uploadInitialSource}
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
            initialTab={settingsTab}
            onClose={() => setShareOpen(false)}
            workspace={activeWorkspace}
            user={user}
            filteredReports={filteredReports}
            members={members}
            presenceList={presenceList}
            activityLogs={activityLogs}
            canPrint={canPrint}
            onPublicAccessChanged={handlePublicAccessChanged}
            onRecordPrint={handleRecordPrint}
          />
          {user && (
            <ConnectedUsersBadge
              presenceList={presenceList}
              currentUserUid={user.uid}
              totalMembersCount={members.length}
            />
          )}
        </>
      )}

      <OfflineIndicator />
    </div>
  );
}
