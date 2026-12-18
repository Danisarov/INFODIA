import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { InfodiaReportPayload, WorkspaceRole } from '../types/infodia';
import { saveInfodiaReport, saveInfodiaReportFile } from '../lib/firebase';
import { parseInfodiaFileInBrowser } from '../utils/infodiaBrowserParser';
import { DriveFileBrowser } from './DriveFileBrowser';

export type UploadSourceMode = 'local' | 'drive';

interface UploadQueueItem {
  id: string;
  file: File;
  fileName: string;
  format: 'pdf' | 'excel';
  origin: UploadSourceMode;
  status: 'pending' | 'extracting' | 'saving' | 'done' | 'error';
  reportDate?: string;
  yearNote?: string;
  error?: string;
}

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  user: User;
  actorRole: WorkspaceRole;
  initialYear?: number | 'all';
  initialSource?: UploadSourceMode;
  onReportSaved: (reportDate: string) => void;
}

const LOAD_YEAR_TABS: Array<number | 'all'> = ['all', 2025, 2026, 2027];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function formatServerError(rawText: string, status: number): string {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('<')) {
    return `El servidor demoró o devolvió una respuesta HTML (${status}). Intenta nuevamente.`;
  }
  try {
    const parsed = JSON.parse(trimmed) as { error?: string | { message?: string } };
    if (typeof parsed.error === 'string') return parsed.error;
    if (parsed.error && typeof parsed.error === 'object' && parsed.error.message) {
      return parsed.error.message;
    }
  } catch {
    // ignore parse error
  }
  return trimmed.slice(0, 180) || `Error HTTP ${status}`;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  open,
  onClose,
  workspaceId,
  user,
  actorRole,
  initialYear = 'all',
  initialSource = 'local',
  onReportSaved,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [sourceMode, setSourceMode] = useState<UploadSourceMode>(initialSource);
  const [targetYear, setTargetYear] = useState<number | 'all'>(initialYear);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (open) {
      setTargetYear(initialYear);
      setSourceMode(initialSource);
    }
  }, [open, initialYear, initialSource]);

  if (!open) return null;

  const extractReport = async (file: File): Promise<InfodiaReportPayload> => {
    try {
      const base64Data = await readFileAsBase64(file);
      const resp = await fetch('/api/extract-infodia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || '',
          base64Data,
        }),
      });

      const rawText = await resp.text();
      const trimmed = rawText.trim();

      // On static hosts (e.g. GitHub Pages / Firebase Hosting), /api/* returns 404/405 or HTML
      if (resp.status === 404 || resp.status === 405 || trimmed.startsWith('<')) {
        return await parseInfodiaFileInBrowser(file);
      }

      let body: { report?: InfodiaReportPayload; error?: string } = {};
      try {
        body = JSON.parse(rawText);
      } catch {
        return await parseInfodiaFileInBrowser(file);
      }

      if (!resp.ok || !body.report) {
        try {
          return await parseInfodiaFileInBrowser(file);
        } catch {
          throw new Error(body.error || formatServerError(rawText, resp.status));
        }
      }

      return body.report;
    } catch (err) {
      // Network error or static host without backend API
      if (err instanceof TypeError || (err instanceof Error && err.message.includes('Failed to fetch'))) {
        return await parseInfodiaFileInBrowser(file);
      }
      throw err;
    }
  };

  const runExtractionQueue = async (items: UploadQueueItem[]) => {
    setIsProcessing(true);
    let lastSavedDate: string | null = null;

    for (const item of items) {
      setQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'extracting', error: undefined } : q))
      );

      try {
        const extractedReport = await extractReport(item.file);
        const yearNote =
          targetYear !== 'all' && extractedReport.year !== targetYear
            ? `Archivado en su año real (${extractedReport.year})`
            : undefined;

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'saving', reportDate: extractedReport.reportDate, yearNote }
              : q
          )
        );

        await saveInfodiaReport(workspaceId, extractedReport, user, actorRole);

        // Store original uploaded file for on-demand historical download / PDF viewing when within size limit
        if (item.file.size > 0 && item.file.size <= 680000) {
          try {
            const base64Data = await readFileAsBase64(item.file);
            if (base64Data.length <= 950000) {
              const fallbackMime =
                item.format === 'pdf'
                  ? 'application/pdf'
                  : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
              await saveInfodiaReportFile(
                workspaceId,
                {
                  reportId: extractedReport.reportId,
                  fileName: item.file.name,
                  sourceFormat: item.format,
                  mimeType: item.file.type || fallbackMime,
                  byteSize: item.file.size,
                  base64Data,
                },
                user
              );
            }
          } catch {
            // Do not block report accumulation if optional binary attachment fails
          }
        }

        lastSavedDate = extractedReport.reportDate;

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'done', reportDate: extractedReport.reportDate, yearNote }
              : q
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error inesperado al procesar.';
        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'error', error: msg } : q))
        );
      }
    }

    setIsProcessing(false);
    if (lastSavedDate) {
      onReportSaved(lastSavedDate);
    }
  };

  const processFiles = async (files: FileList | File[], origin: UploadSourceMode = 'local') => {
    const fileArray = Array.from(files).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        lower.endsWith('.pdf') ||
        lower.endsWith('.xlsx') ||
        lower.endsWith('.xls') ||
        lower.endsWith('.xlsm') ||
        lower.endsWith('.csv')
      );
    });

    if (fileArray.length === 0) return;

    const initialItems: UploadQueueItem[] = fileArray.map((f, idx) => ({
      id: `${Date.now()}_${idx}_${f.name}`,
      file: f,
      fileName: f.name,
      format: f.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'excel',
      origin,
      status: 'pending',
    }));

    setQueue((prev) => [...initialItems, ...prev]);
    await runExtractionQueue(initialItems);
  };

  const failedItems = queue.filter((q) => q.status === 'error');

  const handleRetryFailed = async () => {
    if (failedItems.length === 0 || isProcessing) return;
    await runExtractionQueue(failedItems);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl bg-zinc-950/92 backdrop-blur-md border border-zinc-800/90 rounded-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800/80 shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Cargar reportes diarios INFODIA
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Carga individual o masiva para 2025, 2026 y 2027 desde tu equipo o Google Drive
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-900 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Year Loading Tabs + Source Switcher */}
        <div className="px-6 pt-3 pb-0 border-b border-zinc-800/80 bg-black/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4 text-xs" role="tablist" aria-label="Año de carga">
            {LOAD_YEAR_TABS.map((yr) => {
              const isActive = targetYear === yr;
              return (
                <button
                  key={String(yr)}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setTargetYear(yr)}
                  className={`pb-2.5 font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isActive
                      ? 'border-white text-white'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {yr === 'all' ? 'Todos / Auto' : `Carga ${yr}`}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 p-1 mb-2 bg-zinc-900/85 border border-zinc-800 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setSourceMode('local')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sourceMode === 'local'
                  ? 'bg-zinc-700 text-white font-medium'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              Desde mi PC
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('drive')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sourceMode === 'drive'
                  ? 'bg-zinc-700 text-white font-medium'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Cloud className="w-3.5 h-3.5" />
              Desde Google Drive
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {sourceMode === 'local' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) {
                  processFiles(e.dataTransfer.files, 'local');
                }
              }}
              onClick={() => inputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                isDragging
                  ? 'border-zinc-300 bg-zinc-900/85'
                  : 'border-zinc-700 bg-black/60 hover:border-zinc-500 hover:bg-zinc-900/65'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                multiple
                accept=".pdf,.xlsx,.xls,.xlsm,.csv"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    processFiles(e.target.files, 'local');
                    e.target.value = '';
                  }
                }}
              />
              <Upload className="w-8 h-8 mx-auto text-zinc-300" />
              <p className="mt-3 text-sm font-medium text-white">
                {targetYear === 'all'
                  ? 'Arrastra archivos INFODIA aquí o haz clic para seleccionar'
                  : `Arrastra archivos INFODIA ${targetYear} aquí o haz clic para seleccionar`}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Formatos compatibles: PDF (.pdf) y Excel (.xlsx, .xls, .xlsm, .csv) · Carga masiva habilitada
              </p>
            </div>
          ) : (
            <DriveFileBrowser
              selectedYear={targetYear}
              disabled={isProcessing}
              onImportFiles={(files) => processFiles(files, 'drive')}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {failedItems.length > 0 && !isProcessing && (
                <button
                  type="button"
                  onClick={handleRetryFailed}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-200 bg-amber-950/60 border border-amber-700/60 rounded-lg hover:bg-amber-900/60 transition-colors cursor-pointer"
                >
                  Reintentar fallidos ({failedItems.length})
                </button>
              )}
            </div>
            <span className="text-xs text-zinc-400">
              {targetYear === 'all'
                ? 'Cada archivo se archiva en su año y fecha real sin duplicarse.'
                : `Pestaña ${targetYear} activa · Si un archivo contiene otra fecha, se guarda en su año real.`}
            </span>
          </div>

          {queue.length > 0 && (
            <div className="border border-zinc-800/80 bg-black/60 rounded-lg divide-y divide-zinc-800/80 max-h-60 overflow-y-auto">
              {queue.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.format === 'pdf' ? (
                      <FileText className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate">{item.fileName}</p>
                      <p className="text-[11px] text-zinc-400 tabular-nums">
                        {item.origin === 'drive' ? 'Google Drive' : 'Equipo local'}
                        {item.reportDate ? ` · ${item.reportDate}` : ''}
                        {item.yearNote ? ` · ${item.yearNote}` : ''}
                      </p>
                      {item.error && (
                        <p className="text-rose-400 truncate" title={item.error}>
                          {item.error}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5 font-medium">
                    {item.status === 'pending' && (
                      <span className="text-zinc-400">En cola</span>
                    )}
                    {item.status === 'extracting' && (
                      <span className="inline-flex items-center gap-1 text-zinc-200">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Extrayendo datos
                      </span>
                    )}
                    {item.status === 'saving' && (
                      <span className="inline-flex items-center gap-1 text-zinc-200">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Guardando
                      </span>
                    )}
                    {item.status === 'done' && (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Acumulado
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span className="inline-flex items-center gap-1 text-rose-400">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Error
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-zinc-900/75 border-t border-zinc-800/80 flex justify-end shrink-0">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-zinc-800 border border-zinc-600/70 rounded-lg hover:bg-zinc-700 disabled:opacity-50 cursor-pointer"
          >
            {isProcessing ? 'Procesando archivos...' : 'Listo'}
          </button>
        </div>
      </div>
    </div>
  );
};
