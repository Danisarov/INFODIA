import React, { useRef, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileText, Loader2, Upload, X, AlertCircle } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { InfodiaReportPayload } from '../types/infodia';
import { SAMPLE_INFODIA_2026_12_13 } from '../data/sampleInfodia';
import { saveInfodiaReport, saveInfodiaReportFile } from '../lib/firebase';
import { parseInfodiaFileInBrowser } from '../utils/infodiaBrowserParser';

interface UploadQueueItem {
  id: string;
  file: File;
  fileName: string;
  format: 'pdf' | 'excel';
  status: 'pending' | 'extracting' | 'saving' | 'done' | 'error';
  reportDate?: string;
  error?: string;
}

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  user: User;
  onReportSaved: (reportDate: string) => void;
}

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
  onReportSaved,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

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

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, status: 'saving', reportDate: extractedReport.reportDate }
              : q
          )
        );

        await saveInfodiaReport(workspaceId, extractedReport, user);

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
              ? { ...q, status: 'done', reportDate: extractedReport.reportDate }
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

  const processFiles = async (files: FileList | File[]) => {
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

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      await saveInfodiaReport(workspaceId, SAMPLE_INFODIA_2026_12_13, user);
      const dummyFile = new File([], SAMPLE_INFODIA_2026_12_13.sourceFileName);
      setQueue((prev) => [
        {
          id: `sample_${Date.now()}`,
          file: dummyFile,
          fileName: SAMPLE_INFODIA_2026_12_13.sourceFileName,
          format: 'pdf',
          status: 'done',
          reportDate: SAMPLE_INFODIA_2026_12_13.reportDate,
        },
        ...prev,
      ]);
      onReportSaved(SAMPLE_INFODIA_2026_12_13.reportDate);
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B16]/80 p-4">
      <div className="w-full max-w-2xl bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E3A5F]">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Cargar reportes diarios INFODIA
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Sube uno o múltiples archivos PDF o Excel de 2025, 2026 y años siguientes para acumularlos automáticamente
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-[#112B4E] cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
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
                processFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => inputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-slate-300 bg-[#112B4E]'
                : 'border-[#264975] bg-[#091A31] hover:border-slate-400 hover:bg-[#112B4E]/60'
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
                  processFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <Upload className="w-8 h-8 mx-auto text-slate-300" />
            <p className="mt-3 text-sm font-medium text-white">
              Arrastra archivos INFODIA aquí o haz clic para seleccionar
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Formatos compatibles: PDF (.pdf) y Excel (.xlsx, .xls, .xlsm, .csv) · Carga masiva habilitada
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={loadingSample || isProcessing}
                onClick={handleLoadSample}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#112B4E] border border-[#1E3A5F] rounded-lg hover:bg-[#173866] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {loadingSample ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-slate-300" />
                )}
                Cargar INFODIA de muestra (13-12-2026)
              </button>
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
            <span className="text-xs text-slate-400">
              Si subes una fecha ya existente, se actualizará sin duplicarse.
            </span>
          </div>

          {queue.length > 0 && (
            <div className="border border-[#1E3A5F] bg-[#091A31] rounded-lg divide-y divide-[#183153] max-h-60 overflow-y-auto">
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
                      {item.reportDate && (
                        <p className="text-slate-400 font-mono">{item.reportDate}</p>
                      )}
                      {item.error && (
                        <p className="text-rose-400 truncate" title={item.error}>
                          {item.error}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5 font-medium">
                    {item.status === 'pending' && (
                      <span className="text-slate-400">En cola</span>
                    )}
                    {item.status === 'extracting' && (
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Extrayendo datos
                      </span>
                    )}
                    {item.status === 'saving' && (
                      <span className="inline-flex items-center gap-1 text-slate-200">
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

        <div className="px-6 py-3.5 bg-[#0A1B33] border-t border-[#1E3A5F] flex justify-end">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-600 border border-slate-500/60 rounded-lg hover:bg-slate-500 disabled:opacity-50 cursor-pointer"
          >
            {isProcessing ? 'Procesando archivos...' : 'Listo'}
          </button>
        </div>
      </div>
    </div>
  );
};
