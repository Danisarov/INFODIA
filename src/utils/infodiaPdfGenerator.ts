import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InfodiaReportDoc, InfodiaReportFileDoc } from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from './formatters';

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function downloadBinaryFile(bytes: Uint8Array, fileName: string, mimeType: string): void {
  const safeCopy = new Uint8Array(bytes);
  const blob = new Blob([safeCopy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function generateInfodiaPdfBytes(report: InfodiaReportDoc): Uint8Array {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const navy: [number, number, number] = [12, 33, 61];
  const slateHeader: [number, number, number] = [17, 43, 78];
  const mutedText: [number, number, number] = [71, 85, 105];

  // Header band
  doc.setFillColor(...navy);
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('INFODIA — Reporte Operativo Diario', 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${report.companyName} · Fecha: ${formatDateEs(report.reportDate)} (${report.reportDate})`,
    14,
    17.5
  );
  doc.setFontSize(8.5);
  doc.text(
    `Archivo origen: ${report.sourceFileName} (${report.sourceFormat.toUpperCase()})`,
    14,
    22.5
  );

  let cursorY = 32;

  // 1. Resumen Ejecutivo
  doc.setTextColor(...navy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Resumen Operativo y Producción', 14, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    theme: 'grid',
    headStyles: { fillColor: slateHeader, textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: 30 },
    margin: { left: 14, right: 14 },
    head: [['Indicador', 'Mes Actual', 'Acumulado Año', 'Detalle / Saldo']],
    body: [
      [
        'Captura Industrial (ton)',
        formatTon(report.summary.totalIndustrialMes, 1),
        formatTon(report.summary.totalIndustrialAnual, 1),
        `Avance cuota: ${formatPct(report.summary.avanceCuotaIndustrialPct, 0)}`,
      ],
      [
        'Captura Artesanal (ton)',
        formatTon(report.summary.totalArtesanalMes, 1),
        formatTon(report.summary.totalArtesanalAnual, 1),
        `Saldo art.: ${formatTon(report.cuotas.porPescarArtesanal, 1)} t`,
      ],
      [
        'Total General (ton)',
        formatTon(report.summary.totalGeneralMes, 1),
        formatTon(report.summary.totalGeneralAnual, 1),
        `Saldo Jurel: ${formatTon(report.cuotas.porPescarJurel, 1)} t`,
      ],
      [
        'Producción Harina (ton / %)',
        `${formatTon(report.summary.harinaTonMes, 2)} (${formatPct(report.summary.harinaPctMes)})`,
        `${formatTon(report.summary.harinaTonAno, 2)} (${formatPct(report.summary.harinaPctAno)})`,
        'Rendimiento planta',
      ],
      [
        'Producción Aceite (ton / %)',
        `${formatTon(report.summary.aceiteTonMes, 2)} (${formatPct(report.summary.aceitePctMes)})`,
        `${formatTon(report.summary.aceiteTonAno, 2)} (${formatPct(report.summary.aceitePctAno)})`,
        'Rendimiento planta',
      ],
      [
        'Congelado (ton)',
        formatTon(report.summary.congeladoMes, 2),
        formatTon(report.summary.congeladoAnual, 2),
        'Proceso congelado',
      ],
    ],
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  // 2. Cuotas y Saldos
  doc.setTextColor(...navy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('2. Estado de Cuotas y Saldos por Pescar', 14, cursorY);
  cursorY += 2.5;

  autoTable(doc, {
    startY: cursorY,
    theme: 'grid',
    headStyles: { fillColor: slateHeader, textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: 30 },
    margin: { left: 14, right: 14 },
    head: [['Cuota / Segmento', 'Autorizado (ton)', 'Capturado Año (ton)', 'Por Pescar (ton)']],
    body: [
      [
        'Jurel Industrial (LTP + OROP-PS)',
        formatTon(report.cuotas.totalJurelCuota, 1),
        formatTon(report.capturasAnuales.jurel, 1),
        formatTon(report.cuotas.porPescarJurel, 1),
      ],
      [
        'Artesanal S/A (RAE + Cesión + Compra)',
        formatTon(report.cuotas.totalArtesanalSA, 1),
        formatTon(report.capturasAnuales.artesanalAS, 1),
        formatTon(report.cuotas.porPescarArtesanal, 1),
      ],
      [
        'Cuota A/S V-X y III-IV LTP',
        formatTon(report.cuotas.cuotaAsVX + report.cuotas.cuotaAIIIIV, 1),
        formatTon(
          Math.max(0, report.cuotas.cuotaAsVX + report.cuotas.cuotaAIIIIV - report.cuotas.porPescarAs),
          1
        ),
        formatTon(report.cuotas.porPescarAs, 1),
      ],
    ],
  });

  cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;

  // 3. Flota PAM Propia
  if (report.pamFleet.length > 0) {
    doc.setTextColor(...navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('3. Situación y Capturas Flota PAM Propia', 14, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      headStyles: { fillColor: slateHeader, textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.8, textColor: 30 },
      margin: { left: 14, right: 14 },
      head: [['PAM', 'Patrón', 'QTH', 'Condición', 'Jurel Mes', 'Total Año', 'Mareas']],
      body: report.pamFleet.map((v) => [
        v.pam,
        v.patron || '—',
        v.qth || '—',
        v.condicion || '—',
        formatTon(v.jurelMensual, 1),
        formatTon(v.totalAnual, 1),
        String(formatInt(v.mareasAnuales)),
      ]),
    });

    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  // 4. Descargas PAM
  if (report.descargasPam.length > 0) {
    if (cursorY > 225) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setTextColor(...navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('4. Destino por Descarga PAM', 14, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      headStyles: { fillColor: slateHeader, textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.8, textColor: 30 },
      margin: { left: 14, right: 14 },
      head: [['Barco', 'Fecha / Hora', 'Anunc.', 'Captura (t)', 'Isla Quihua', 'Congelado', 'Otros']],
      body: report.descargasPam.map((d) => [
        d.barco,
        `${d.fecha} ${d.hora}`.trim(),
        String(d.anunciado),
        formatTon(d.capturaTon, 1),
        formatTon(d.islaQuihua, 1),
        formatTon(d.congelado, 1),
        formatTon(d.foodCorp + d.landes, 1),
      ]),
    });

    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  // 5. Desembarques Artesanales Diarios (solo días con registro > 0 o últimos 15 días)
  const activeArt = report.artesanalesDiarios.filter(
    (a) => a.total > 0 || a.lota > 0 || a.sVicente > 0 || a.ttp > 0 || a.jibia > 0
  );
  if (activeArt.length > 0) {
    if (cursorY > 220) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setTextColor(...navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('5. Descarga Diaria Artesanales (Puertos)', 14, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      headStyles: { fillColor: slateHeader, textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.8, textColor: 30 },
      margin: { left: 14, right: 14 },
      head: [['Fecha', 'Lota (t)', 'San Vicente (t)', 'TTP (t)', 'Jibia (t)', 'Total Día (t)']],
      body: [
        ...activeArt.map((a) => [
          a.fecha,
          formatTon(a.lota, 1),
          formatTon(a.sVicente, 1),
          formatTon(a.ttp, 1),
          formatTon(a.jibia, 1),
          formatTon(a.total, 1),
        ]),
        [
          'TOTAL AÑO',
          formatTon(report.artesanalesTotales.anoLota, 1),
          formatTon(report.artesanalesTotales.anoSVicente, 1),
          formatTon(report.artesanalesTotales.anoTtp, 1),
          formatTon(report.artesanalesTotales.anoJibia, 1),
          formatTon(report.artesanalesTotales.anoTotal, 1),
        ],
      ],
    });

    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  // 6. Flota Terceros
  if (report.flotaTerceros.length > 0) {
    if (cursorY > 220) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setTextColor(...navy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('6. Situación Flota Terceros', 14, cursorY);
    cursorY += 2.5;

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      headStyles: { fillColor: slateHeader, textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: 30 },
      margin: { left: 14, right: 14 },
      head: [['Empresa', 'Embarcación', 'Estado / Puerto', 'CIT / ETA']],
      body: report.flotaTerceros.map((f) => [
        f.empresa,
        f.barco,
        f.estadoPuerto || '—',
        f.citOFecha || '—',
      ]),
    });
  }

  // Page footer numbering
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(...mutedText);
    doc.text(
      `INFODIA Analytics · ${report.reportDate} · Página ${p} de ${totalPages}`,
      14,
      doc.internal.pageSize.getHeight() - 8
    );
  }

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}

export function downloadPublishedInfodia(
  report: InfodiaReportDoc,
  originalFile?: InfodiaReportFileDoc | null
): void {
  if (originalFile && originalFile.base64Data) {
    const bytes = base64ToUint8Array(originalFile.base64Data);
    downloadBinaryFile(bytes, originalFile.fileName, originalFile.mimeType);
    return;
  }

  const pdfBytes = generateInfodiaPdfBytes(report);
  const safeName = `INFODIA_${report.reportDate}.pdf`;
  downloadBinaryFile(pdfBytes, safeName, 'application/pdf');
}
