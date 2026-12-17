import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  MousePointer2,
  Printer,
  RefreshCw,
  RotateCcw,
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
import { computeInfodiaFolioCode, formatInfodiaFolioLabel } from '../utils/folio';
import { preloadAllBrandLogos } from '../utils/pesqueraLogos';
import {
  printCanvasElementsBorderless,
  printPdfBytesBorderless,
} from '../utils/printPdfDocument';

interface InfodiaPdfViewerModalProps {
  open: boolean;
  workspaceId: string;
  report: InfodiaReportDoc | null;
  allReports?: InfodiaReportDoc[];
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onClose: () => void;
  onOpenInDashboard?: (reportId: string) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3.0;
const DEFAULT_ZOOM = 1.15;

export const InfodiaPdfViewerModal: React.FC<InfodiaPdfViewerModalProps> = ({
  open,
  workspaceId,
  report,
  allReports,
  canPrint = true,
  onRecordPrint,
  onClose,
  onOpenInDashboard,
}) => {
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [originalFile, setOriginalFile] = useState<InfodiaReportFileDoc | null>(null);
  const [brandLogos, setBrandLogos] = useState<Record<string, string>>({});
  const [viewMode, setViewMode] = useState<'auto' | 'generated'>('auto');
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [wheelMode, setWheelMode] = useState<'zoom' | 'scroll'>('zoom');
  const [pageCount, setPageCount] = useState(0);
  const [isPanning, setIsPanning] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(DEFAULT_ZOOM);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    let cancelled = false;
    preloadAllBrandLogos().then((logos) => {
      if (!cancelled) setBrandLogos(logos);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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
    setZoom(DEFAULT_ZOOM);
    zoomRef.current = DEFAULT_ZOOM;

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

  const folioCode = useMemo(
    () => (report ? computeInfodiaFolioCode(report, allReports) : ''),
    [report, allReports]
  );

  const folioLabel = useMemo(
    () => (report ? formatInfodiaFolioLabel(report, allReports) : ''),
    [report, allReports]
  );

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
      fileName: `INFODIA_${folioCode || report.reportDate}_${report.reportDate}.pdf`,
      bytes: generateInfodiaPdfBytes(report, {
        alimarLogoDataUrl: brandLogos.alimar || null,
        brandLogos,
        allReports,
      }),
    };
  }, [report, originalFile, viewMode, brandLogos, allReports, folioCode]);

  // Apply zoom smoothly to already-rendered page wrappers without re-parsing PDF
  const applyZoomToPages = (targetZoom: number) => {
    const container = canvasContainerRef.current;
    if (!container) return;
    const wrappers = container.querySelectorAll<HTMLDivElement>('[data-base-width]');
    wrappers.forEach((wrapper) => {
      const baseWidth = Number(wrapper.dataset.baseWidth || '0');
      if (baseWidth > 0) {
        wrapper.style.width = `${Math.round(baseWidth * targetZoom)}px`;
      }
    });
  };

  useEffect(() => {
    applyZoomToPages(zoom);
  }, [zoom]);

  // Render PDF pages once per document at crisp high-DPI resolution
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

        // Render at high resolution so zooming up to 300% remains razor-sharp with zero flicker
        const renderScale = Math.min(3.0, Math.max(2.2, (window.devicePixelRatio || 1) * 1.65));

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled) return;
          const page = await pdfDoc.getPage(pageNum);
          const baseViewport = page.getViewport({ scale: 1 });
          const hiResViewport = page.getViewport({ scale: renderScale });

          const wrapper = document.createElement('div');
          wrapper.className = 'bg-white rounded-lg shadow-xl overflow-hidden border border-slate-700 shrink-0';
          wrapper.dataset.baseWidth = String(baseViewport.width);
          wrapper.style.width = `${Math.round(baseViewport.width * zoomRef.current)}px`;

          const canvas = document.createElement('canvas');
          canvas.width = hiResViewport.width;
          canvas.height = hiResViewport.height;
          canvas.style.width = '100%';
          canvas.style.height = 'auto';
          canvas.style.display = 'block';

          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport: hiResViewport, canvas }).promise;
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
  }, [open, loading, activePdfPayload]);

  // Mouse wheel zoom centered around cursor
  useEffect(() => {
    const scrollEl = scrollContainerRef.current;
    if (!open || !scrollEl || wheelMode !== 'zoom') return;

    const handleWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();

      const oldZoom = zoomRef.current;
      const step = Math.abs(e.deltaY) < 40 ? 0.08 : 0.14;
      const delta = e.deltaY < 0 ? step : -step;
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, Number((oldZoom + delta).toFixed(2)))
      );

      if (nextZoom === oldZoom) return;

      const rect = scrollEl.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;
      const contentX = pointerX + scrollEl.scrollLeft;
      const contentY = pointerY + scrollEl.scrollTop;
      const ratio = nextZoom / oldZoom;

      zoomRef.current = nextZoom;
      applyZoomToPages(nextZoom);
      setZoom(nextZoom);

      scrollEl.scrollLeft = Math.max(0, contentX * ratio - pointerX);
      scrollEl.scrollTop = Math.max(0, contentY * ratio - pointerY);
    };

    scrollEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      scrollEl.removeEventListener('wheel', handleWheel);
    };
  }, [open, wheelMode]);

  if (!open || !report) return null;

  const hasOriginalPdf = Boolean(originalFile && originalFile.sourceFormat === 'pdf');
  const hasOriginalExcel = Boolean(originalFile && originalFile.sourceFormat === 'excel');

  const handleDownloadPdf = () => {
    if (!activePdfPayload || !canPrint) return;
    onRecordPrint?.(
      `${report.reportDate} · ${activePdfPayload.fileName}`,
      'Descargó PDF INFODIA desde visor'
    );
    downloadBinaryFile(activePdfPayload.bytes, activePdfPayload.fileName, 'application/pdf');
  };

  const handleDownloadOriginalExcel = () => {
    if (!originalFile || !canPrint) return;
    onRecordPrint?.(
      `${report.reportDate} · ${originalFile.fileName}`,
      'Descargó Excel original INFODIA'
    );
    const bytes = base64ToUint8Array(originalFile.base64Data);
    downloadBinaryFile(bytes, originalFile.fileName, originalFile.mimeType);
  };

  const handlePrintDocumentOnly = async () => {
    if (!activePdfPayload || printing || !canPrint) return;
    setPrinting(true);
    try {
      onRecordPrint?.(
        `${report.reportDate} (Folio N° ${folioCode || report.reportDate})`,
        'Imprimió documento PDF INFODIA'
      );
      const renderedCanvases = Array.from(
        canvasContainerRef.current?.querySelectorAll('canvas') || []
      );
      if (renderedCanvases.length > 0 && !rendering) {
        await printCanvasElementsBorderless(
          renderedCanvases,
          `INFODIA_${folioCode || report.reportDate}`
        );
      } else {
        await printPdfBytesBorderless(
          activePdfPayload.bytes,
          `INFODIA_${folioCode || report.reportDate}`
        );
      }
    } finally {
      setPrinting(false);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !scrollContainerRef.current) return;
    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollContainerRef.current.scrollLeft,
      scrollTop: scrollContainerRef.current.scrollTop,
    };
    setIsPanning(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active || !scrollContainerRef.current) return;
    const dx = e.clientX - panStateRef.current.startX;
    const dy = e.clientY - panStateRef.current.startY;
    scrollContainerRef.current.scrollLeft = panStateRef.current.scrollLeft - dx;
    scrollContainerRef.current.scrollTop = panStateRef.current.scrollTop - dy;
  };

  const stopPanning = () => {
    if (panStateRef.current.active) {
      panStateRef.current.active = false;
      setIsPanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-3 sm:p-5">
      <div className="w-full max-w-5xl h-[92vh] bg-zinc-950/95 backdrop-blur-md border border-zinc-800/90 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-800/80 bg-black/75 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="w-4 h-4 text-rose-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-white truncate">
                Visualizador PDF · INFODIA {formatDateEs(report.reportDate)}
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-zinc-800 border border-zinc-600 text-zinc-100">
                {folioLabel}
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 text-[11px] rounded bg-zinc-900/90 border border-zinc-700/80 text-zinc-300">
                {activePdfPayload?.isOriginalPdf
                  ? 'PDF Original Publicado'
                  : 'Resumen Horizontal (2 págs.)'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
              {report.sourceFileName} · {pageCount > 0 ? `${pageCount} páginas` : 'Cargando páginas...'} ·{' '}
              {wheelMode === 'zoom'
                ? 'Rueda del mouse para zoom · Arrastra para mover'
                : 'Rueda del mouse para desplazar · Arrastra para mover'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-900 cursor-pointer"
            aria-label="Cerrar visualizador PDF"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewer Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-zinc-800/80 bg-zinc-950/90 shrink-0 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              title="Reducir zoom"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-zinc-200 min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              title="Aumentar zoom"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setZoom(DEFAULT_ZOOM)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              title="Restablecer zoom"
            >
              <RotateCcw className="w-3 h-3" />
              Ajustar
            </button>

            <button
              type="button"
              onClick={() => setWheelMode((m) => (m === 'zoom' ? 'scroll' : 'zoom'))}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                wheelMode === 'zoom'
                  ? 'bg-zinc-700 border-zinc-400 text-white'
                  : 'bg-zinc-900/85 border-zinc-700/80 text-zinc-200 hover:bg-zinc-800'
              }`}
              title="Alternar función de la rueda del mouse entre Zoom y Desplazar"
            >
              <MousePointer2 className="w-3 h-3" />
              {wheelMode === 'zoom' ? 'Rueda: Zoom' : 'Rueda: Desplazar'}
            </button>

            {hasOriginalPdf && (
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'auto' ? 'generated' : 'auto'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-zinc-300" />
                Abrir en INFODIA
              </button>
            )}

            {canPrint && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={!activePdfPayload}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-800 border border-zinc-600/70 text-white font-medium hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar PDF
                </button>

                {hasOriginalExcel && (
                  <button
                    type="button"
                    onClick={handleDownloadOriginalExcel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    Original Excel
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onRecordPrint?.(
                      `${report.reportDate} (Excel)`,
                      'Exportó reporte INFODIA a Excel'
                    );
                    exportReportsToExcel([report], `INFODIA_${report.reportDate}`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900/85 border border-zinc-700/80 text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                  Exportar Excel
                </button>

                <button
                  type="button"
                  onClick={handlePrintDocumentOnly}
                  disabled={!activePdfPayload || printing}
                  title="Imprimir solo el documento completo sin bordes (horizontal, 2 páginas)"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-700 border border-zinc-500 text-white font-medium hover:bg-zinc-600 disabled:opacity-50 cursor-pointer"
                >
                  {printing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-200" />
                  ) : (
                    <Printer className="w-3.5 h-3.5 text-zinc-200" />
                  )}
                  {printing ? 'Preparando...' : 'Imprimir'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Scrollable & Zoomable PDF Canvas Pages */}
        <div
          ref={scrollContainerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopPanning}
          onMouseLeave={stopPanning}
          className={`flex-1 overflow-auto bg-black/80 p-4 sm:p-6 select-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {(loading || rendering) && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{loading ? 'Cargando documento...' : 'Renderizando páginas PDF...'}</span>
            </div>
          )}

          {errorMsg && (
            <div className="max-w-lg mx-auto p-4 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200 text-center">
              {errorMsg}
            </div>
          )}

          <div
            ref={canvasContainerRef}
            className="w-fit min-w-full flex flex-col items-center gap-5"
          />
        </div>
      </div>
    </div>
  );
};
