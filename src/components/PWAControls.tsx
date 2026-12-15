import React, { useMemo, useState } from 'react';
import { ExternalLink, MonitorDown, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const isEmbedded = useMemo(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  if (isInstalled) {
    return null;
  }

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : './';

  const handleClick = async () => {
    if (!isEmbedded && isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 rounded-lg border border-[#1E3A5F] bg-[#112B4E] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#173866] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <MonitorDown className="w-3.5 h-3.5 text-slate-300" />
        Instalar en PC
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B16]/80 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#0C213D] border border-[#1E3A5F] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Instalar INFODIA Analytics en tu PC
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Acceso directo de escritorio independiente (sin barra de navegador)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Cerrar guía de instalación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isEmbedded ? (
              <div className="mt-4 space-y-3 text-xs text-slate-300 leading-relaxed">
                <div className="p-3 rounded-lg bg-[#091A31] border border-[#264975] text-slate-200">
                  Estás viendo la aplicación dentro del marco de Google AI Studio. Si instalas desde esta pestaña, el navegador guardará la página de Google AI Studio en lugar de <strong className="text-white">INFODIA Analytics</strong>.
                </div>
                <ol className="space-y-2 text-sm list-decimal list-inside">
                  <li>
                    Pulsa <strong className="text-white">Abrir app en ventana independiente</strong> abajo (o usa tu URL pública de GitHub Pages).
                  </li>
                  <li>
                    En esa nueva pestaña dedicada, haz clic nuevamente en <strong className="text-white">Instalar en PC</strong> o en el icono de instalación de la barra de direcciones.
                  </li>
                </ol>
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowGuide(false)}
                  className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-600 border border-slate-500/60 py-2.5 px-4 text-xs font-medium text-white hover:bg-slate-500 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir app en ventana independiente
                </a>
              </div>
            ) : isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-slate-300 list-decimal list-inside">
                <li>Pulsa el botón <strong className="text-white">Compartir</strong> en la barra de Safari.</li>
                <li>Desplázate y selecciona <strong className="text-white">Agregar a inicio</strong>.</li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-300">
                <p>
                  Para instalar <strong className="text-white">INFODIA Analytics</strong> como aplicación de escritorio en Windows o Mac:
                </p>
                <ol className="space-y-2 list-decimal list-inside">
                  <li>
                    En <strong className="text-white">Google Chrome</strong>: haz clic en el icono de <strong className="text-white">Instalar</strong> en el extremo derecho de la barra de direcciones o ve a <strong className="text-white">⋮ → Enviar y compartir → Instalar INFODIA Analytics</strong>.
                  </li>
                  <li>
                    En <strong className="text-white">Microsoft Edge</strong>: abre <strong className="text-white">⋯ → Aplicaciones → Instalar este sitio como una aplicación</strong>.
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-lg bg-[#112B4E] border border-[#1E3A5F] py-2 text-xs font-medium text-slate-200 hover:bg-[#173866] transition-colors cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white border border-amber-700">
      <WifiOff className="w-3.5 h-3.5" />
      Sin conexión — Mostrando datos en caché local
    </div>
  );
};
