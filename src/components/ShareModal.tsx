import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Globe,
  MonitorDown,
  Printer,
  Settings,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { InfodiaReportDoc, WorkspaceInfo } from '../types/infodia';
import { ensureWorkspaceInvite, setWorkspacePublicSitesAccess } from '../lib/firebase';
import { exportReportsToExcel } from '../utils/formatters';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  workspace: WorkspaceInfo;
  user: User | null;
  filteredReports: InfodiaReportDoc[];
  onPublicAccessChanged?: (workspaceId: string, enabled: boolean) => void;
}

const CUSTOM_SITE_URL_KEY = 'infodia_public_site_url';

function normalizeBaseAppUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    const cleanPath = url.pathname.replace(/\/index\.html$/i, '').replace(/\/+$/, '');
    return `${url.origin}${cleanPath}`;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export const ShareModal: React.FC<ShareModalProps> = ({
  open,
  onClose,
  workspace,
  user,
  filteredReports,
  onPublicAccessChanged,
}) => {
  const [role, setRole] = useState<'viewer' | 'editor'>('viewer');
  const [shareUrl, setShareUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copiedSitesUrl, setCopiedSitesUrl] = useState(false);
  const [copiedIframe, setCopiedIframe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [togglingPublic, setTogglingPublic] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { isInstallable, isInstalled, install } = usePWAInstall();

  const isEmbedded = useMemo(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  const isAiStudioHost = useMemo(() => {
    const host = window.location.hostname;
    return host.endsWith('.run.app') && (host.includes('ais-dev-') || host.includes('ais-pre-'));
  }, []);

  const currentAppBase = useMemo(() => {
    const cleanPath = window.location.pathname.replace(/\/index\.html$/i, '').replace(/\/+$/, '');
    return `${window.location.origin}${cleanPath}`;
  }, []);

  const [customSiteBase, setCustomSiteBase] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(CUSTOM_SITE_URL_KEY) || '';
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
    return '';
  });

  if (!open) return null;

  const isOwner = Boolean(user && workspace.role === 'owner' && workspace.ownerId === user.uid);
  const isPublic = Boolean(workspace.publicRead);

  const effectiveBase = isAiStudioHost
    ? normalizeBaseAppUrl(customSiteBase) || currentAppBase.replace('ais-dev-', 'ais-pre-')
    : normalizeBaseAppUrl(customSiteBase) || currentAppBase;

  const hasValidPublicHost = !effectiveBase.includes('ais-dev-') && !effectiveBase.includes('ais-pre-');
  const sitesTargetUrl = `${effectiveBase}/?ws=${encodeURIComponent(workspace.workspaceId)}`;
  const iframeCode = `<iframe src="${sitesTargetUrl}" width="100%" height="900" style="border:0;border-radius:8px;" allow="clipboard-write"></iframe>`;

  const handleCustomBaseChange = (val: string) => {
    setCustomSiteBase(val);
    try {
      if (val.trim()) {
        localStorage.setItem(CUSTOM_SITE_URL_KEY, val.trim());
      } else {
        localStorage.removeItem(CUSTOM_SITE_URL_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleTogglePublic = async () => {
    if (!user || !isOwner) return;
    setTogglingPublic(true);
    setErrorMsg(null);
    const nextState = !isPublic;
    try {
      await setWorkspacePublicSitesAccess(workspace, user, nextState);
      onPublicAccessChanged?.(workspace.workspaceId, nextState);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el acceso público.');
    } finally {
      setTogglingPublic(false);
    }
  };

  const handleGenerateLink = async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const code = await ensureWorkspaceInvite(workspace, user, role);
      const url = `${effectiveBase}/?ws=${encodeURIComponent(workspace.workspaceId)}&code=${encodeURIComponent(code)}`;
      setShareUrl(url);
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo generar el enlace.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopySitesUrl = async () => {
    await navigator.clipboard.writeText(sitesTargetUrl);
    setCopiedSitesUrl(true);
    setTimeout(() => setCopiedSitesUrl(false), 2500);
  };

  const handleCopyIframe = async () => {
    await navigator.clipboard.writeText(iframeCode);
    setCopiedIframe(true);
    setTimeout(() => setCopiedIframe(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl bg-zinc-950/92 backdrop-blur-md border border-zinc-800/90 rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800/80 shrink-0">
          <div className="flex items-center gap-2.5">
            <Settings className="w-4 h-4 text-zinc-300" />
            <h2 className="text-base font-semibold text-white">
              Configuración
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Google Sites Public Access & Embed Section */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-zinc-300" />
                <h3 className="text-sm font-semibold text-white">
                  Publicar en Google Sites (Acceso para visitantes)
                </h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                  isPublic
                    ? 'bg-zinc-700 text-white border-zinc-500'
                    : 'bg-zinc-900/80 text-zinc-300 border-zinc-800'
                }`}
              >
                {isPublic ? 'Público · Solo lectura' : 'Privado'}
              </span>
            </div>

            <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
              Activa el acceso abierto de solo lectura para que cualquier persona con acceso a tu página de <strong className="text-zinc-200">Google Sites</strong> pueda ver el dashboard, gráficos y tablas sin iniciar sesión. Solo tú o editores autorizados pueden subir o eliminar archivos.
            </p>

            {!hasValidPublicHost && (
              <div className="mt-3 p-3 rounded-lg bg-zinc-900/75 border border-amber-600/50 text-xs text-zinc-200 space-y-1.5 leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Por qué este enlace temporal se ve en blanco en Google Sites
                </div>
                <p className="text-zinc-300">
                  Los enlaces temporales de vista previa (<code className="text-zinc-100">ais-pre-</code>) exigen autenticación de Google que bloquea los marcos en Google Sites.
                </p>
                <p className="text-zinc-300">
                  <strong className="text-white">Solución gratuita (GitHub Pages):</strong> cambia la visibilidad de tu repositorio en GitHub a <strong className="text-white">Público (Public)</strong> (GitHub Pages es gratis en repos públicos; solo cobra suscripción en repos privados), activa <strong className="text-white">Settings → Pages → Source: GitHub Actions</strong> y pega aquí tu URL pública (ej. <code className="text-zinc-100">https://usuario.github.io/mi-repo</code>).
                </p>
              </div>
            )}

            {isOwner && (
              <div className="mt-3">
                <button
                  type="button"
                  disabled={togglingPublic}
                  onClick={handleTogglePublic}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    isPublic
                      ? 'bg-zinc-900/80 border-zinc-700/80 text-zinc-200 hover:bg-zinc-800'
                      : 'bg-zinc-800 border-zinc-600/70 text-white hover:bg-zinc-700'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  {togglingPublic
                    ? 'Actualizando...'
                    : isPublic
                    ? 'Desactivar acceso público en Sites'
                    : 'Activar acceso para todos en Google Sites'}
                </button>
              </div>
            )}

            <div className="mt-3 space-y-1.5">
              <label className="block text-[11px] font-medium text-zinc-300">
                URL pública donde alojaste la app (GitHub Pages / Firebase Hosting)
              </label>
              <input
                type="url"
                value={customSiteBase}
                onChange={(e) => handleCustomBaseChange(e.target.value)}
                placeholder={isAiStudioHost ? 'https://tu-usuario.github.io/tu-repositorio' : currentAppBase}
                className="w-full px-3 py-2 text-xs font-mono bg-black/70 border border-zinc-800 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div className="mt-2.5 p-2.5 bg-black/70 border border-zinc-800 rounded-lg text-[11px] font-mono text-zinc-300 break-all">
              {sitesTargetUrl}
            </div>

            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleCopySitesUrl}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-zinc-700/80 bg-zinc-900/80 text-xs font-medium text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                {copiedSitesUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-300" />
                )}
                {copiedSitesUrl ? 'URL copiada' : 'Copiar URL para Google Sites'}
              </button>

              <button
                type="button"
                onClick={handleCopyIframe}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-zinc-700/80 bg-zinc-900/80 text-xs font-medium text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                {copiedIframe ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Code2 className="w-3.5 h-3.5 text-zinc-300" />
                )}
                {copiedIframe ? 'Código iframe copiado' : 'Copiar código iframe'}
              </button>
            </div>
          </div>

          {/* Authenticated Invite Link Section */}
          {isOwner && (
            <div className="border-t border-zinc-800/80 pt-5">
              <h3 className="text-sm font-semibold text-white">
                Invitación para editores o acceso privado
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                Genera un enlace con permisos de edición para colaboradores que subirán archivos INFODIA con su cuenta Google.
              </p>

              <div className="mt-3 space-y-3">
                <div className="flex items-center gap-2 p-1 bg-zinc-900/80 border border-zinc-800 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setRole('viewer')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      role === 'viewer'
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Solo lectura
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('editor')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      role === 'editor'
                        ? 'bg-zinc-700 text-white'
                        : 'text-zinc-300 hover:text-white'
                    }`}
                  >
                    Editor (puede subir INFODIA)
                  </button>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGenerateLink}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-800 border border-zinc-600/70 text-white text-xs font-medium rounded-lg hover:bg-zinc-700 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {loading
                    ? 'Generando enlace...'
                    : copied
                    ? 'Enlace copiado al portapapeles'
                    : 'Generar y copiar enlace de invitación'}
                </button>

                {shareUrl && (
                  <div className="p-2.5 bg-black/70 border border-zinc-800 rounded-lg text-xs font-mono text-zinc-300 break-all">
                    {shareUrl}
                  </div>
                )}

                {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
              </div>
            </div>
          )}

          <div className="border-t border-zinc-800/80 pt-5">
            <h3 className="text-sm font-semibold text-white">
              Exportación de datos acumulados
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Descarga el consolidado filtrado ({filteredReports.length} reportes) o imprime una vista ejecutiva.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={filteredReports.length === 0}
                onClick={() => exportReportsToExcel(filteredReports)}
                className="inline-flex items-center gap-2 px-3.5 py-2 border border-zinc-700/80 bg-zinc-900/80 text-xs font-medium text-zinc-100 rounded-lg hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Exportar Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-3.5 py-2 border border-zinc-700/80 bg-zinc-900/80 text-xs font-medium text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-zinc-300" />
                Imprimir / Guardar PDF
              </button>
              {!isEmbedded && isInstallable && !isInstalled && (
                <button
                  type="button"
                  onClick={() => install()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 border border-zinc-700/80 bg-zinc-900/80 text-xs font-medium text-zinc-100 rounded-lg hover:bg-zinc-800 cursor-pointer"
                >
                  <MonitorDown className="w-3.5 h-3.5 text-zinc-300" />
                  Instalar en PC
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
