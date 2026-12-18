import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Folder,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  clearDriveAccessToken,
  connectGoogleDriveToken,
  getDriveAccessToken,
} from '../lib/firebase';
import {
  downloadDriveFileAsBrowserFile,
  DriveAuthError,
  formatDriveFileSize,
  getDriveFileKind,
  listDriveFiles,
  type DriveBrowseScope,
  type DriveFileItem,
} from '../utils/googleDriveClient';

interface DriveFileBrowserProps {
  selectedYear: number | 'all';
  disabled?: boolean;
  onImportFiles: (files: File[]) => Promise<void>;
}

interface BreadcrumbEntry {
  id: string | null;
  name: string;
}

const GoogleMark: React.FC = () => (
  <svg
    version="1.1"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className="w-4 h-4 shrink-0"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const DriveFileBrowser: React.FC<DriveFileBrowserProps> = ({
  selectedYear,
  disabled = false,
  onImportFiles,
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(() => getDriveAccessToken());
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [scope, setScope] = useState<DriveBrowseScope>('recent');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([
    { id: null, name: 'Mi Unidad' },
  ]);
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [filterByYear, setFilterByYear] = useState<boolean>(selectedYear !== 'all');
  const [items, setItems] = useState<DriveFileItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Keep year filter toggle responsive when user switches the parent year tab
  useEffect(() => {
    setFilterByYear(selectedYear !== 'all');
    setSelectedIds(new Set());
  }, [selectedYear]);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];
  const effectiveYearFilter = filterByYear && selectedYear !== 'all' ? selectedYear : null;

  const fetchFiles = useCallback(
    async (token: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const files = await listDriveFiles(token, {
          scope,
          folderId: scope === 'recent' ? null : currentFolder?.id || null,
          search: activeSearch,
          yearFilter: effectiveYearFilter,
        });
        setItems(files);
        setSelectedIds(new Set());
      } catch (err) {
        if (err instanceof DriveAuthError) {
          clearDriveAccessToken();
          setAccessToken(null);
          setErrorMsg(err.message);
        } else {
          setErrorMsg(
            err instanceof Error ? err.message : 'No se pudo consultar Google Drive.'
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [scope, currentFolder?.id, activeSearch, effectiveYearFilter]
  );

  useEffect(() => {
    if (!accessToken) return;
    fetchFiles(accessToken);
  }, [accessToken, fetchFiles]);

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg(null);
    try {
      const token = await connectGoogleDriveToken();
      setAccessToken(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo conectar Google Drive.';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled')) {
        setErrorMsg('Se cerró la ventana de autorización antes de conectar Google Drive.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleSwitchScope = (nextScope: DriveBrowseScope) => {
    setScope(nextScope);
    setBreadcrumbs([
      {
        id: null,
        name: nextScope === 'shared' ? 'Compartidos' : 'Mi Unidad',
      },
    ]);
    setSelectedIds(new Set());
  };

  const handleOpenFolder = (folder: DriveFileItem) => {
    setActiveSearch('');
    setSearchInput('');
    setFilterByYear(false);
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleBreadcrumbClick = (idx: number) => {
    setBreadcrumbs((prev) => prev.slice(0, idx + 1));
  };

  const selectableItems = useMemo(
    () => items.filter((item) => getDriveFileKind(item) !== 'folder'),
    [items]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allSelectableChecked =
    selectableItems.length > 0 && selectableItems.every((i) => selectedIds.has(i.id));

  const handleToggleAll = () => {
    if (allSelectableChecked) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableItems.map((i) => i.id)));
    }
  };

  const handleImportSelected = async () => {
    if (!accessToken || selectedIds.size === 0 || importing || disabled) return;
    const chosen = selectableItems.filter((item) => selectedIds.has(item.id));
    if (chosen.length === 0) return;

    setImporting(true);
    setErrorMsg(null);
    const downloadedFiles: File[] = [];

    try {
      for (const item of chosen) {
        const file = await downloadDriveFileAsBrowserFile(accessToken, item);
        downloadedFiles.push(file);
      }
      setSelectedIds(new Set());
      await onImportFiles(downloadedFiles);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        clearDriveAccessToken();
        setAccessToken(null);
      }
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Error al descargar archivos seleccionados desde Google Drive.'
      );
    } finally {
      setImporting(false);
    }
  };

  if (!accessToken) {
    return (
      <div className="border border-zinc-800/90 bg-black/55 rounded-xl p-6 text-center space-y-4">
        <div className="max-w-md mx-auto space-y-2">
          <h3 className="text-sm font-semibold text-white">
            Conectar con Google Drive
          </h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Explora carpetas, unidades compartidas y selecciona uno o varios archivos INFODIA en PDF, Excel o Hojas de Cálculo de Google para importarlos directamente. Acceso de solo lectura.
          </p>
        </div>

        {errorMsg && (
          <div className="max-w-md mx-auto flex items-start gap-2 text-left p-3 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-center">
          <button
            type="button"
            disabled={connecting}
            onClick={handleConnect}
            className="inline-flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-zinc-900 bg-white hover:bg-zinc-100 rounded-lg border border-zinc-300 transition-colors cursor-pointer disabled:opacity-60"
          >
            {connecting ? (
              <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
            ) : (
              <GoogleMark />
            )}
            <span>
              {connecting ? 'Conectando Google Drive...' : 'Conectar Google Drive con Google'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Scope & Search Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-zinc-900/80 border border-zinc-800 rounded-lg text-xs">
          {(
            [
              { id: 'recent', label: 'Recientes' },
              { id: 'myDrive', label: 'Mi Unidad' },
              { id: 'shared', label: 'Compartidos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleSwitchScope(tab.id)}
              className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scope === tab.id
                  ? 'bg-zinc-700 text-white font-medium'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveSearch(searchInput.trim());
          }}
          className="flex items-center gap-1.5 flex-1 min-w-[200px] max-w-sm"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (e.target.value === '') setActiveSearch('');
              }}
              placeholder="Buscar INFODIA en Drive..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-zinc-900/80 border border-zinc-700/80 rounded-lg text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-800 border border-zinc-700 rounded-lg hover:bg-zinc-700 cursor-pointer whitespace-nowrap shrink-0"
          >
            Buscar
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => fetchFiles(accessToken)}
            title="Actualizar lista"
            className="p-1.5 text-zinc-300 bg-zinc-900/80 border border-zinc-700/80 rounded-lg hover:bg-zinc-800 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </form>
      </div>

      {/* Breadcrumbs + Year Filter Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <div className="flex items-center gap-1.5 min-w-0">
          {scope !== 'recent' && breadcrumbs.length > 1 && (
            <button
              type="button"
              onClick={() => handleBreadcrumbClick(breadcrumbs.length - 2)}
              className="inline-flex items-center gap-1 text-zinc-300 hover:text-white cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {scope !== 'recent' && !activeSearch && !effectiveYearFilter ? (
            <div className="flex items-center gap-1 flex-wrap">
              {breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.id || `root_${idx}`}>
                  {idx > 0 && <span className="text-zinc-600">/</span>}
                  <button
                    type="button"
                    onClick={() => handleBreadcrumbClick(idx)}
                    className={`hover:text-white cursor-pointer ${
                      idx === breadcrumbs.length - 1 ? 'text-zinc-200 font-medium' : 'text-zinc-400'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>
          ) : (
            <span>
              {activeSearch
                ? `Resultados para "${activeSearch}"`
                : effectiveYearFilter
                ? `Archivos cuyo nombre contiene ${effectiveYearFilter}`
                : 'Mostrando PDF, Excel y Hojas de Cálculo recientes'}
            </span>
          )}
        </div>

        {selectedYear !== 'all' && (
          <button
            type="button"
            onClick={() => setFilterByYear((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              filterByYear
                ? 'bg-zinc-700/90 border-zinc-500 text-white'
                : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {filterByYear ? `Filtro activo: ${selectedYear}` : `Filtrar por ${selectedYear}`}
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Drive File List */}
      <div className="border border-zinc-800/90 bg-black/55 rounded-xl overflow-hidden">
        {selectableItems.length > 0 && !loading && (
          <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/65 flex items-center justify-between text-[11px] text-zinc-300">
            <button
              type="button"
              onClick={handleToggleAll}
              className="inline-flex items-center gap-2 hover:text-white cursor-pointer"
            >
              <span
                className={`w-3.5 h-3.5 rounded border flex items-center justify-center ${
                  allSelectableChecked
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'border-zinc-600 bg-zinc-950'
                }`}
              >
                {allSelectableChecked && <Check className="w-2.5 h-2.5" />}
              </span>
              <span>
                {allSelectableChecked ? 'Quitar selección' : `Seleccionar todos (${selectableItems.length})`}
              </span>
            </button>
            <span className="tabular-nums text-zinc-400">
              {selectedIds.size} seleccionados
            </span>
          </div>
        )}

        <div className="max-h-60 overflow-y-auto divide-y divide-zinc-800/75">
          {loading ? (
            <div className="p-4 space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-9 bg-zinc-900/80 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-xs text-zinc-300">
                {effectiveYearFilter
                  ? `No se encontraron archivos INFODIA de ${effectiveYearFilter} con ese filtro.`
                  : 'No se encontraron carpetas ni archivos PDF / Excel / Sheets en esta vista.'}
              </p>
              {effectiveYearFilter && (
                <button
                  type="button"
                  onClick={() => setFilterByYear(false)}
                  className="text-xs font-medium text-zinc-200 underline hover:text-white cursor-pointer"
                >
                  Mostrar todos los años en Drive
                </button>
              )}
            </div>
          ) : (
            items.map((item) => {
              const kind = getDriveFileKind(item);
              const isSelected = selectedIds.has(item.id);
              const modifiedLabel = item.modifiedTime
                ? new Intl.DateTimeFormat('es-CL', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  }).format(new Date(item.modifiedTime))
                : '—';

              if (kind === 'folder') {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenFolder(item)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-xs hover:bg-zinc-900/75 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="w-4 h-4 text-amber-300 shrink-0" />
                      <span className="font-medium text-zinc-100 truncate">{item.name}</span>
                    </div>
                    <span className="text-[11px] text-zinc-500 shrink-0">Carpeta</span>
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleSelect(item.id)}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                    isSelected ? 'bg-zinc-800/75' : 'hover:bg-zinc-900/65'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'border-zinc-600 bg-zinc-950'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5" />}
                    </span>
                    {kind === 'pdf' ? (
                      <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{item.name}</p>
                      <p className="text-[11px] text-zinc-400 tabular-nums">
                        {kind === 'gsheet' ? 'Google Sheets → .xlsx' : kind === 'pdf' ? 'PDF' : 'Excel'}
                        {' · '}
                        {modifiedLabel}
                        {kind !== 'gsheet' && item.size ? ` · ${formatDriveFileSize(item.size)}` : ''}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-[11px] text-zinc-400">
          Solo lectura desde Google Drive · Puedes seleccionar múltiples archivos a la vez.
        </span>
        <button
          type="button"
          disabled={selectedIds.size === 0 || importing || disabled}
          onClick={handleImportSelected}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700/85 hover:bg-emerald-600 border border-emerald-500/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          {importing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>
            {importing
              ? 'Descargando de Drive...'
              : `Importar seleccionados (${selectedIds.size})`}
          </span>
        </button>
      </div>
    </div>
  );
};
