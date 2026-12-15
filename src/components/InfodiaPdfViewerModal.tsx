import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { InfodiaReportDoc, InfodiaReportFileDoc } from '../types/infodia';
import { loadInfodiaReportFile } from '../lib/firebase';
import {
  base64ToUint8Array,
  downloadBinaryFile,
  generateInfodiaPdfBytes,
} from '../utils/infodiaPdfGenerator';
import { exportReportsToExcel, formatDateEs } from '../utils/formatters';

interface InfodiaPdfViewerModalProps {
  open: boolean;
  workspaceId: string;
  report: InfodiaReportDoc | null;
  onClose: () => void;
  onOpenInDashboard?: (reportId: string) => void;
}

export const InfodiaPdfViewerModal: React.FC<InfodiaPdfViewerModalProps> = ({
  open,
  workspaceId,
  report,
  onClose,
  onOpenInDashboard,
}) => {
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [originalFile, setOriginalFile] = useState<InfodiaReportFileDoc | null>(null);
  const [viewMode, setViewMode] = useState<'auto' | 'generated'>('auto');
  const [zoom, setZoom] = useState(1.2);
  const [pageCount, setPageCount] = useState(0);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);

  // Load original stored file if present
  useEffect(() => {
    if (!open || !report || !workspaceId) {
      setOriginalFile(null);
      setPageCount(0);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setViewMode('auto');

    loadInfodiaReportFile(workspaceId, report.reportId)
      .then((fileDoc) => {
        if (!cancelled) {
          setOriginalFile(fileDoc);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOriginalFile(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, report, workspaceId]);

  const activePdfPayload = useMemo(() => {
    if (!report) return null;

    if (
      viewMode === 'auto' &&
      originalFile &&
      originalFile.sourceFormat === 'pdf' &&
      originalFile.base64Data
    ) {
      return {
        isOriginalPdf: true,
        fileName: originalFile.fileName,
        bytes: base64ToUint8Array(originalFile.base64Data),
      };
    }

    return {
      isOriginalPdf: false,
      fileName: `INFODIA_${report.reportDate}.pdf`,
      bytes: generateInfodiaPdfBytes(report),
    };
  }, [report, originalFile, viewMode]);

  // Render PDF pages to canvases using pdfjs-dist (works inside Google Sites iframes and PWA)
  useEffect(() => {
    if (!open || loading || !activePdfPayload || !canvasContainerRef.current) return;

    let cancelled = false;
    const container = canvasContainerRef.current;
    container.innerHTML = '';
    setRendering(true);
    setErrorMsg(null);

    const renderAllPages = async () => {
      try {
        const [pdfjs, workerMod] = await Promise.all([
          import('pdfjs-dist/legacy/build/pdf.mjs'),
          import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
        ]);
        if (pdfjs.GlobalWorkerOptions && workerMod?.default) {
          pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
        }

        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(activePdfPayload.bytes) });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        setPageCount(pdfDoc.numPages);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNum);
          const viewport = page.getViewport({ scale: zoom * (window.devicePixelRatio > 1 ? 1.35 : 1.15) });

          const wrapper = document.createElement('div');
          wrapper.className = 'bg-white rounded-lg shadow-xl overflow-hidden border border-slate-700 mx-auto';
          wrapper.style.width = `${Math.round(viewport.width / (window.devicePixelRatio > 1 ? 1.35 : 1.15))}px`;
          wrapper.style.maxWidth = '100%';

          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          }

          if (!cancelled) {
            wrapper.appendChild(canvas);
            container.appendChild(wrapper);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'No se pudo renderizar la vista previa del PDF.'
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    renderAllPages();

    return () => {
      cancelled = true;
    };
  }, [open, loading, activePdfPayload, zoom]);

  if (!open || !report) return null;

  const hasOriginalPdf = Boolean(originalFile && originalFile.sourceFormat === 'pdf');
  const hasOriginalExcel = Boolean(originalFile && originalFile.sourceFormat === 'excel');

  const handleDownloadPdf = () => {
    if (!activePdfPayload) return;
    downloadBinaryFile(activePdfPayload.bytes, activePdfPayload.fileName, 'application/pdf');
  };

  const handleDownloadOriginalExcel = () => {
    if (!originalFile) return;
    const bytes = base64ToUint8Array(originalFile.base64Data);
    downloadBinaryFile(bytes, originalFile.fileName, originalFile.mimeType);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B16]/85 p-3 sm:p-5">
      <div className="w-full max-w-5xl h-[92vh] bg-[#0C213D] border border-[#1E3A5F] rounded-xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1E3A5F] bg-[#0A1B33] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-rose-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                Visualizador PDF · INFODIA {formatDateEs(report.reportDate)}
              </h2>
              <span className="hidden sm:inline-block px-2 py-0.5 text-[11px] rounded bg-[#112B4E] border border-[#1E3A5F] text-slate-300">
                {activePdfPayload?.isOriginalPdf
                  ? 'PDF Original Publicado'
                  : 'Documento PDF Generado'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate mt-0.5">
              {report.sourceFileName} · {pageCount > 0 ? `${pageCount} páginas` : 'Cargando páginas...'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-[#112B4E] cursor-pointer"
            aria-label="Cerrar visualizador PDF"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewer Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-[#1E3A5F] bg-[#0C213D] shrink-0 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-200 hover:bg-[#173866] cursor-pointer"
              title="Reducir zoom"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-slate-200 min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-200 hover:bg-[#173866] cursor-pointer"
              title="Aumentar zoom"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            {hasOriginalPdf && (
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'auto' ? 'generated' : 'auto'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-200 hover:bg-[#173866] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {viewMode === 'auto' ? 'Ver ficha PDF resumida' : 'Ver PDF original'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenInDashboard && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInDashboard(report.reportId);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-100 hover:bg-[#173866] cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-sky-300" />
                Abrir en INFODIA
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!activePdfPayload}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-600 border border-slate-500/60 text-white font-medium hover:bg-slate-500 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Descargar PDF
            </button>

            {hasOriginalExcel && (
              <button
                type="button"
                onClick={handleDownloadOriginalExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-100 hover:bg-[#173866] cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                Original Excel
              </button>
            )}

            <button
              type="button"
              onClick={() => exportReportsToExcel([report], `INFODIA_${report.reportDate}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-100 hover:bg-[#173866] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              Exportar Excel
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112B4E] border border-[#1E3A5F] text-slate-100 hover:bg-[#173866] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-300" />
              Imprimir
            </button>
          </div>
        </div>

        {/* Scrollable PDF Canvas Pages */}
        <div className="flex-1 overflow-y-auto bg-[#071426] p-4 sm:p-6">
          {(loading || rendering) && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{loading ? 'Cargando documento...' : 'Renderizando páginas PDF...'}</span>
            </div>
          )}

          {errorMsg && (
            <div className="max-w-lg mx-auto p-4 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200 text-center">
              {errorMsg}
            </div>
          )}

          <div ref={canvasContainerRef} className="space-y-5" />
        </div>
      </div>
    </div>
  );
};
