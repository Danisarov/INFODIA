import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Globe, Printer, Share2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { InfodiaReportDoc, WorkspaceInfo } from '../types/infodia';
import { ensureWorkspaceInvite, setWorkspacePublicSitesAccess } from '../lib/firebase';
import { exportReportsToExcel } from '../utils/formatters';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  workspace: WorkspaceInfo;
  user: User | null;
  filteredReports: InfodiaReportDoc[];
  onPublicAccessChanged?: (workspaceId: string, enabled: boolean) => void;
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

  const publishedOrigin = useMemo(() => {
    const origin = window.location.origin;
    if (origin.includes('ais-dev-')) {
      return origin.replace('ais-dev-', 'ais-pre-');
    }
    return origin;
  }, []);

  if (!open) return null;

  const isOwner = Boolean(user && workspace.role === 'owner' && workspace.ownerId === user.uid);
  const isPublic = Boolean(workspace.publicRead);

  const sitesTargetUrl = `${publishedOrigin}/?ws=${encodeURIComponent(workspace.workspaceId)}`;
  const iframeCode = `<iframe src="${sitesTargetUrl}" width="100%" height="900" style="border:0;border-radius:8px;" allow="clipboard-write"></iframe>`;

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
      const url = `${publishedOrigin}/?ws=${encodeURIComponent(workspace.workspaceId)}&code=${encodeURIComponent(code)}`;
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B16]/80 p-4">
      <div className="w-full max-w-xl bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E3A5F] shrink-0">
          <div className="flex items-center gap-2.5">
            <Share2 className="w-4 h-4 text-slate-300" />
            <h2 className="text-base font-semibold text-white">
              Compartir vía Web, Google Sites y Exportar
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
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
                <Globe className="w-4 h-4 text-slate-300" />
                <h3 className="text-sm font-semibold text-white">
                  Publicar en Google Sites (Acceso para visitantes)
                </h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                  isPublic
                    ? 'bg-slate-600 text-white border-slate-400'
                    : 'bg-[#112B4E] text-slate-300 border-[#1E3A5F]'
                }`}
              >
                {isPublic ? 'Público · Solo lectura' : 'Privado'}
              </span>
            </div>

            <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
              Activa el acceso abierto de solo lectura para que cualquier persona con acceso a tu página de <strong className="text-slate-200">Google Sites</strong> pueda ver el dashboard, gráficos y tablas sin iniciar sesión. Solo tú o editores autorizados pueden subir o eliminar archivos.
            </p>

            {isOwner && (
              <div className="mt-3">
                <button
                  type="button"
                  disabled={togglingPublic}
                  onClick={handleTogglePublic}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    isPublic
                      ? 'bg-[#112B4E] border-[#1E3A5F] text-slate-200 hover:bg-[#173866]'
                      : 'bg-slate-600 border-slate-500/60 text-white hover:bg-slate-500'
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

            <div className="mt-3 p-2.5 bg-[#071426] border border-[#1E3A5F] rounded-lg text-[11px] font-mono text-slate-300 break-all">
              {sitesTargetUrl}
            </div>

            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleCopySitesUrl}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#1E3A5F] bg-[#112B4E] text-xs font-medium text-slate-100 rounded-lg hover:bg-[#173866] cursor-pointer"
              >
                {copiedSitesUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-300" />
                )}
                {copiedSitesUrl ? 'URL copiada' : 'Copiar URL para Google Sites'}
              </button>

              <button
                type="button"
                onClick={handleCopyIframe}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#1E3A5F] bg-[#112B4E] text-xs font-medium text-slate-100 rounded-lg hover:bg-[#173866] cursor-pointer"
              >
                {copiedIframe ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Code2 className="w-3.5 h-3.5 text-slate-300" />
                )}
                {copiedIframe ? 'Código iframe copiado' : 'Copiar código iframe'}
              </button>
            </div>
          </div>

          {/* Authenticated Invite Link Section */}
          {isOwner && (
            <div className="border-t border-[#1E3A5F] pt-5">
              <h3 className="text-sm font-semibold text-white">
                Invitación para editores o acceso privado
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Genera un enlace con permisos de edición para colaboradores que subirán archivos INFODIA con su cuenta Google.
              </p>

              <div className="mt-3 space-y-3">
                <div className="flex items-center gap-2 p-1 bg-[#112B4E] rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setRole('viewer')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      role === 'viewer'
                        ? 'bg-slate-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Solo lectura
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('editor')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      role === 'editor'
                        ? 'bg-slate-600 text-white'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Editor (puede subir INFODIA)
                  </button>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGenerateLink}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-600 border border-slate-500/60 text-white text-xs font-medium rounded-lg hover:bg-slate-500 transition-colors cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {loading
                    ? 'Generando enlace...'
                    : copied
                    ? 'Enlace copiado al portapapeles'
                    : 'Generar y copiar enlace de invitación'}
                </button>

                {shareUrl && (
                  <div className="p-2.5 bg-[#071426] border border-[#1E3A5F] rounded-lg text-xs font-mono text-slate-300 break-all">
                    {shareUrl}
                  </div>
                )}

                {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
              </div>
            </div>
          )}

          <div className="border-t border-[#1E3A5F] pt-5">
            <h3 className="text-sm font-semibold text-white">
              Exportación de datos acumulados
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Descarga el consolidado filtrado ({filteredReports.length} reportes) o imprime una vista ejecutiva.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={filteredReports.length === 0}
                onClick={() => exportReportsToExcel(filteredReports)}
                className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#1E3A5F] bg-[#112B4E] text-xs font-medium text-slate-100 rounded-lg hover:bg-[#173866] disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Exportar Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#1E3A5F] bg-[#112B4E] text-xs font-medium text-slate-100 rounded-lg hover:bg-[#173866] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-300" />
                Imprimir / Guardar PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
