import React, { useState } from 'react';
import { MonitorDown, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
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
                  Instalar INFODIA en tu computador o dispositivo
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Aplicación Web Progresiva (PWA) para acceso directo desde el escritorio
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

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-slate-300 list-decimal list-inside">
                <li>Pulsa el botón <strong className="text-white">Compartir</strong> en la barra de Safari.</li>
                <li>Desplázate y selecciona <strong className="text-white">Agregar a inicio</strong>.</li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-sm text-slate-300">
                <p>
                  Si abres la aplicación directamente en su pestaña dedicada de Google Chrome o Microsoft Edge:
                </p>
                <ol className="space-y-2 list-decimal list-inside">
                  <li>Haz clic en el icono de <strong className="text-white">Instalar aplicación</strong> en el extremo derecho de la barra de direcciones.</li>
                  <li>O abre el menú del navegador (<strong className="text-white">⋮</strong>) y elige <strong className="text-white">Guardar y compartir → Instalar INFODIA Analytics</strong>.</li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-slate-600 border border-slate-500/60 py-2 text-xs font-medium text-white hover:bg-slate-500 transition-colors cursor-pointer"
            >
              Entendido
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
