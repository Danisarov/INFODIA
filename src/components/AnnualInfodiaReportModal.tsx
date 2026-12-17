import React from 'react';
import { ExternalLink, FileText, X } from 'lucide-react';
import type { InfodiaReportDoc } from '../types/infodia';
import { formatDateEs } from '../utils/formatters';
import { formatInfodiaFolioLabel } from '../utils/folio';
import { InfodiaCorporateSheet } from './InfodiaCorporateSheet';

interface AnnualInfodiaReportModalProps {
  open: boolean;
  report: InfodiaReportDoc | null;
  allReports: InfodiaReportDoc[];
  canPrint?: boolean;
  onRecordPrint?: (targetLabel: string, details: string) => void;
  onOpenPdfViewer?: (report: InfodiaReportDoc) => void;
  onOpenInDashboard?: (reportId: string) => void;
  onClose: () => void;
}

export const AnnualInfodiaReportModal: React.FC<AnnualInfodiaReportModalProps> = ({
  open,
  report,
  allReports,
  canPrint = true,
  onRecordPrint,
  onOpenPdfViewer,
  onOpenInDashboard,
  onClose,
}) => {
  if (!open || !report) return null;

  const folioLabel = formatInfodiaFolioLabel(report, allReports);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-2 sm:p-5">
      <div className="w-full max-w-[1380px] h-[94vh] bg-zinc-950/95 backdrop-blur-md border border-zinc-800/90 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        {/* Top Modal Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-zinc-800/80 bg-black/80 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="font-mono font-semibold text-zinc-200">{folioLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{report.sourceFileName}</span>
              <span aria-hidden="true">·</span>
              <span className="uppercase">{report.sourceFormat}</span>
            </div>
            <h2 className="mt-0.5 text-sm sm:text-base font-semibold text-white truncate">
              Informe Completo INFODIA — {formatDateEs(report.reportDate)}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenPdfViewer && (
              <button
                type="button"
                onClick={() => onOpenPdfViewer(report)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-100 bg-zinc-900 border border-zinc-700/80 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-zinc-300" />
                Ver PDF INFODIA
              </button>
            )}
            {onOpenInDashboard && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInDashboard(report.reportId);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-100 bg-zinc-900 border border-zinc-700/80 rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-zinc-300" />
                Abrir en INFODIA
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-900 cursor-pointer"
              aria-label="Cerrar informe completo INFODIA"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Full Corporate Sheet Scroll Container */}
        <div className="flex-1 overflow-y-auto bg-[#09090B] p-4 sm:p-6">
          <InfodiaCorporateSheet
            activeReport={report}
            allReports={allReports}
            canPrint={canPrint}
            onRecordPrint={onRecordPrint}
            onNavigateTab={() => {
              if (onOpenInDashboard) {
                onClose();
                onOpenInDashboard(report.reportId);
              }
            }}
          />
        </div>
      </div>
    </div>
  );
};
