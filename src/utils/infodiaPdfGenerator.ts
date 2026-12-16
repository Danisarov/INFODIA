import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { InfodiaReportDoc, InfodiaReportFileDoc } from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from './formatters';
import { computeInfodiaFolioCode } from './folio';
import { groupThirdPartyFleet } from './pesqueraLogos';
import {
  CHILE_COASTAL_LANDMARKS,
  CHILE_COASTLINE_POINTS,
  CHILE_ISLAND_POLYGONS,
  analyzePamQth,
} from './chileCoastQth';

export interface PdfBrandingOptions {
  alimarLogoDataUrl?: string | null;
  brandLogos?: Record<string, string>;
  allReports?: InfodiaReportDoc[];
}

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

function drawGrayscaleCapturasBarChart(
  doc: jsPDF,
  report: InfodiaReportDoc,
  startX: number,
  startY: number,
  width: number,
  height: number
) {
  const indDenom = Math.max(1, report.capturasAnuales.totalIndustrial);
  const artDenom = Math.max(1, report.capturasAnuales.totalArtesanal);

  const items: Array<{
    label: string;
    ton: number;
    pct: number;
    color: [number, number, number];
  }> = [
    {
      label: 'JR IND.',
      ton: report.capturasAnuales.jurel,
      pct: Math.round((report.capturasAnuales.jurel / indDenom) * 100),
      color: [39, 39, 42],
    },
    {
      label: 'CAB.',
      ton: report.capturasAnuales.caballa,
      pct: Math.round((report.capturasAnuales.caballa / indDenom) * 100),
      color: [63, 63, 70],
    },
    {
      label: 'CONG.',
      ton: report.summary.congeladoAnual,
      pct: Math.round((report.summary.congeladoAnual / indDenom) * 100),
      color: [82, 82, 91],
    },
    {
      label: 'JR ART.',
      ton: report.capturasAnuales.artesanalJurel,
      pct: Math.round((report.capturasAnuales.artesanalJurel / artDenom) * 100),
      color: [113, 113, 122],
    },
    {
      label: 'A/S ART.',
      ton: report.capturasAnuales.artesanalAS,
      pct: Math.round((report.capturasAnuales.artesanalAS / artDenom) * 100),
      color: [161, 161, 170],
    },
    {
      label: 'F/A ART.',
      ton: report.capturasAnuales.artesanalFA + report.capturasAnuales.artesanalMote,
      pct: Math.round(
        ((report.capturasAnuales.artesanalFA + report.capturasAnuales.artesanalMote) / artDenom) * 100
      ),
      color: [212, 212, 216],
    },
  ];

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 212, 216);
  doc.roundedRect(startX, startY, width, height, 1.5, 1.5, 'FD');

  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`CAPTURAS ${report.year} — MIX ANUAL (t / %)`, startX + 3, startY + 4.8);

  const plotX = startX + 3.5;
  const plotY = startY + 9.5;
  const plotW = width - 7;
  const plotH = height - 15.5;
  const maxVal = Math.max(1, ...items.map((i) => i.ton));

  doc.setDrawColor(212, 212, 216);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);

  const slotW = plotW / items.length;
  const barW = Math.min(9.5, slotW * 0.56);

  items.forEach((item, idx) => {
    const barH = Math.max(1.2, (item.ton / maxVal) * (plotH - 4.5));
    const bx = plotX + idx * slotW + (slotW - barW) / 2;
    const by = plotY + plotH - barH;

    doc.setFillColor(...item.color);
    doc.rect(bx, by, barW, barH, 'F');

    doc.setTextColor(39, 39, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.text(`${item.pct}%`, bx + barW / 2, by - 1, { align: 'center' });

    doc.setTextColor(82, 82, 91);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.4);
    doc.text(item.label, bx + barW / 2, plotY + plotH + 3.2, { align: 'center' });
  });
}

function drawGrayscaleMonthlyChart(
  doc: jsPDF,
  report: InfodiaReportDoc,
  startX: number,
  startY: number,
  width: number,
  height: number
) {
  const months = report.resumenAnual.slice(0, 12);
  const series = months.map((m) => ({
    label: m.mes.slice(0, 3),
    ind: m.industrialJurel + m.industrialCaballa + m.otrosFA,
    art: m.artesanalJibia + m.artesanalJurel + m.artesanalMote + m.artesanalFA + m.artesanalSA,
  }));

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 212, 216);
  doc.roundedRect(startX, startY, width, height, 1.5, 1.5, 'FD');

  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`EVOLUCIÓN MENSUAL ${report.year} (IND. vs ART.)`, startX + 3, startY + 4.8);

  // Monochrome legend
  doc.setFillColor(39, 39, 42);
  doc.rect(startX + width - 31, startY + 2.6, 2.2, 2.2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(63, 63, 70);
  doc.text('Ind.', startX + width - 27.8, startY + 4.6);

  doc.setFillColor(161, 161, 170);
  doc.rect(startX + width - 17, startY + 2.6, 2.2, 2.2, 'F');
  doc.text('Art.', startX + width - 13.8, startY + 4.6);

  const plotX = startX + 3.5;
  const plotY = startY + 9.5;
  const plotW = width - 7;
  const plotH = height - 15.5;
  const maxVal = Math.max(1, ...series.flatMap((s) => [s.ind, s.art]));

  doc.setDrawColor(212, 212, 216);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);

  if (series.length > 0) {
    const slotW = plotW / series.length;
    const subBarW = Math.min(3.2, slotW * 0.36);

    series.forEach((item, idx) => {
      const cx = plotX + idx * slotW + slotW / 2;
      const hInd = item.ind > 0 ? Math.max(0.8, (item.ind / maxVal) * (plotH - 2)) : 0;
      const hArt = item.art > 0 ? Math.max(0.8, (item.art / maxVal) * (plotH - 2)) : 0;

      if (hInd > 0) {
        doc.setFillColor(39, 39, 42);
        doc.rect(cx - subBarW - 0.3, plotY + plotH - hInd, subBarW, hInd, 'F');
      }
      if (hArt > 0) {
        doc.setFillColor(161, 161, 170);
        doc.rect(cx + 0.3, plotY + plotH - hArt, subBarW, hArt, 'F');
      }

      doc.setTextColor(82, 82, 91);
      doc.setFontSize(5.4);
      doc.text(item.label, cx, plotY + plotH + 3.2, { align: 'center' });
    });
  }
}

function drawPamCoastMap(
  doc: jsPDF,
  report: InfodiaReportDoc,
  startX: number,
  startY: number,
  width: number,
  height: number
) {
  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(212, 212, 216);
  doc.roundedRect(startX, startY, width, height, 1.5, 1.5, 'FD');

  doc.setFillColor(39, 39, 42);
  doc.rect(startX, startY, width, 6.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('MAPA COSTA QTH — FLOTA PAM PROPIA', startX + 2.8, startY + 4.3);

  const fleetGeo = report.pamFleet.map((v) => ({
    vessel: v,
    geo: analyzePamQth(v.pam, v.qth, v.condicion),
  }));

  const pts: Array<{ lat: number; lon: number }> = [];
  fleetGeo.forEach(({ geo }) => {
    if (geo.lat !== null && geo.lon !== null) pts.push({ lat: geo.lat, lon: geo.lon });
    if (geo.nearestCoastPoint) pts.push(geo.nearestCoastPoint);
  });

  // Bounds auto-framed to vessels + nearby coast (fallback Biobío)
  let minLat = pts.length ? Math.min(...pts.map((p) => p.lat)) - 0.35 : -37.55;
  let maxLat = pts.length ? Math.max(...pts.map((p) => p.lat)) + 0.35 : -36.35;
  let minLon = pts.length ? Math.min(...pts.map((p) => p.lon)) - 0.45 : -74.0;
  let maxLon = pts.length ? Math.max(...pts.map((p) => p.lon)) + 0.45 : -72.85;

  const mapX = startX + 2;
  const mapY = startY + 7.5;
  const mapW = width - 4;
  const mapH = height - 9.5;

  // Match aspect ratio with cos(lat)
  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.cos((midLat * Math.PI) / 180);
  const spanLat = Math.max(0.45, maxLat - minLat);
  const spanLon = Math.max(0.55, maxLon - minLon);
  const targetRatio = mapW / mapH;
  const geoRatio = (spanLon * cosLat) / spanLat;

  if (geoRatio < targetRatio) {
    const newLonSpan = (spanLat * targetRatio) / cosLat;
    const centerLon = (minLon + maxLon) / 2;
    minLon = centerLon - newLonSpan / 2;
    maxLon = centerLon + newLonSpan / 2;
  } else {
    const newLatSpan = (spanLon * cosLat) / targetRatio;
    const centerLat = (minLat + maxLat) / 2;
    minLat = centerLat - newLatSpan / 2;
    maxLat = centerLat + newLatSpan / 2;
  }

  const project = (lat: number, lon: number): [number, number] => {
    const px = mapX + ((lon - minLon) / (maxLon - minLon)) * mapW;
    const py = mapY + ((maxLat - lat) / (maxLat - minLat)) * mapH;
    return [px, py];
  };

  // Ocean light gray wash
  doc.setFillColor(244, 244, 245);
  doc.rect(mapX, mapY, mapW, mapH, 'F');

  // Subtle lat/lon grid
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.15);
  for (let i = 1; i < 4; i++) {
    const gx = mapX + (mapW * i) / 4;
    const gy = mapY + (mapH * i) / 4;
    doc.line(gx, mapY, gx, mapY + mapH);
    doc.line(mapX, gy, mapX + mapW, gy);
  }

  // Draw land fill polygon east of Chile coastline clipped to map box
  const visibleCoast = CHILE_COASTLINE_POINTS.filter(
    (p) => p.lat >= minLat - 1.2 && p.lat <= maxLat + 1.2
  );
  if (visibleCoast.length >= 2) {
    const landPoly: Array<[number, number]> = visibleCoast.map((p) => {
      const [px, py] = project(p.lat, p.lon);
      return [Math.max(mapX, Math.min(mapX + mapW, px)), Math.max(mapY, Math.min(mapY + mapH, py))];
    });
    const lastPt = landPoly[landPoly.length - 1];
    const firstPt = landPoly[0];
    landPoly.push([mapX + mapW, lastPt[1]]);
    landPoly.push([mapX + mapW, firstPt[1]]);

    doc.setFillColor(212, 212, 216);
    doc.setDrawColor(113, 113, 122);
    doc.setLineWidth(0.3);
    // Draw coastline polyline cleanly
    for (let i = 1; i < visibleCoast.length; i++) {
      const [x1, y1] = project(visibleCoast[i - 1].lat, visibleCoast[i - 1].lon);
      const [x2, y2] = project(visibleCoast[i].lat, visibleCoast[i].lon);
      if (
        Math.min(x1, x2) >= mapX - 2 &&
        Math.max(x1, x2) <= mapX + mapW + 2 &&
        Math.min(y1, y2) >= mapY - 2 &&
        Math.max(y1, y2) <= mapY + mapH + 2
      ) {
        doc.line(
          Math.max(mapX, Math.min(mapX + mapW, x1)),
          Math.max(mapY, Math.min(mapY + mapH, y1)),
          Math.max(mapX, Math.min(mapX + mapW, x2)),
          Math.max(mapY, Math.min(mapY + mapH, y2))
        );
      }
    }
  }

  // Draw major islands in bounds
  CHILE_ISLAND_POLYGONS.forEach((isl) => {
    for (let i = 0; i < isl.points.length; i++) {
      const a = isl.points[i];
      const b = isl.points[(i + 1) % isl.points.length];
      const [x1, y1] = project(a.lat, a.lon);
      const [x2, y2] = project(b.lat, b.lon);
      if (
        x1 >= mapX &&
        x1 <= mapX + mapW &&
        y1 >= mapY &&
        y1 <= mapY + mapH &&
        x2 >= mapX &&
        x2 <= mapX + mapW &&
        y2 >= mapY &&
        y2 <= mapY + mapH
      ) {
        doc.setDrawColor(113, 113, 122);
        doc.setLineWidth(0.25);
        doc.line(x1, y1, x2, y2);
      }
    }
  });

  // Draw coastal ports/landmarks
  CHILE_COASTAL_LANDMARKS.filter((lm) => lm.isPort || (lm.priority || 9) <= 2).forEach((lm) => {
    const [lx, ly] = project(lm.lat, lm.lon);
    if (lx >= mapX + 2 && lx <= mapX + mapW - 14 && ly >= mapY + 3 && ly <= mapY + mapH - 3) {
      doc.setFillColor(113, 113, 122);
      doc.circle(lx, ly, 0.7, 'F');
      doc.setTextColor(82, 82, 91);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.text(lm.shortName, lx + 1.3, ly + 1);
    }
  });

  // Draw PAM vessels
  fleetGeo.forEach(({ vessel, geo }) => {
    if (geo.lat === null || geo.lon === null) return;
    const [vx, vy] = project(geo.lat, geo.lon);
    if (vx < mapX + 1 || vx > mapX + mapW - 1 || vy < mapY + 1 || vy > mapY + mapH - 1) return;

    if (geo.nearestCoastPoint) {
      const [cx, cy] = project(geo.nearestCoastPoint.lat, geo.nearestCoastPoint.lon);
      if (cx >= mapX && cx <= mapX + mapW && cy >= mapY && cy <= mapY + mapH) {
        doc.setDrawColor(161, 161, 170);
        doc.setLineWidth(0.2);
        doc.line(vx, vy, cx, cy);
      }
    }

    doc.setFillColor(24, 24, 27);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.25);
    doc.circle(vx, vy, 1.4, 'FD');

    const label = `${vessel.pam}${geo.distanceNm !== null ? ` (${geo.distanceNm.toFixed(0)}mn)` : ''}`;
    const labelX = vx > mapX + mapW - 26 ? vx - 1.8 : vx + 1.8;
    const align = vx > mapX + mapW - 26 ? 'right' : 'left';
    doc.setTextColor(24, 24, 27);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.text(label, labelX, vy - 1.2, { align });
  });

  doc.setDrawColor(212, 212, 216);
  doc.setLineWidth(0.25);
  doc.rect(mapX, mapY, mapW, mapH, 'S');
}

export function generateInfodiaPdfBytes(
  report: InfodiaReportDoc,
  options?: PdfBrandingOptions
): Uint8Array {
  // Horizontal (Landscape) Letter: 279.4mm x 215.9mm, strictly max 3 pages
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'letter',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 279.4
  const pageHeight = doc.internal.pageSize.getHeight(); // 215.9
  const folioCode = computeInfodiaFolioCode(report, options?.allReports);
  const folioLabel = `FOLIO N° ${folioCode}`;

  // Minimalist Grayscale Palette (Dark & Light Grays only, NO color between cells, NO cyan line)
  const darkCharcoal: [number, number, number] = [24, 24, 27]; // #18181B
  const headerSlateGray: [number, number, number] = [48, 48, 54]; // #303036
  const neutralBorder: [number, number, number] = [212, 212, 216]; // #D4D4D8
  const subtleTotalGray: [number, number, number] = [244, 244, 245]; // #F4F4F5
  const bodyText: [number, number, number] = [39, 39, 42]; // #27272A
  const mutedGray: [number, number, number] = [113, 113, 122]; // #71717A

  const alimarLogo = options?.brandLogos?.alimar || options?.alimarLogoDataUrl || null;

  // =========================================================================
  // PAGE 1: Header + Folio + Flota PAM Propia + Mapa Costa QTH + Resumen + Cuotas + Gráficos
  // =========================================================================
  doc.setFillColor(...darkCharcoal);
  doc.rect(0, 0, pageWidth, 21, 'F');

  let textStartX = 12;
  if (alimarLogo) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(12, 3, 24, 15, 1.5, 1.5, 'F');
      const props = doc.getImageProperties(alimarLogo);
      const maxW = 21.6;
      const maxH = 13;
      const ratio = props.width && props.height ? props.width / props.height : 1.6;
      let drawW = maxW;
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }
      const imgX = 12 + (24 - drawW) / 2;
      const imgY = 3 + (15 - drawH) / 2;
      doc.addImage(alimarLogo, 'PNG', imgX, imgY, drawW, drawH);
      textStartX = 40;
    } catch {
      textStartX = 12;
    }
  } else {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(12, 3.5, 22, 14, 1.5, 1.5, 'F');
    doc.setTextColor(...darkCharcoal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('ALIMAR S.A.', 23, 11.8, { align: 'center' });
    textStartX = 38;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('INFODIA — Reporte Operativo Diario', textStartX, 9.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(212, 212, 216);
  doc.text(
    `${report.companyName} · Fecha: ${formatDateEs(report.reportDate)} (${report.reportDate}) · Avance Cuota Ind.: ${formatPct(report.summary.avanceCuotaIndustrialPct, 0)}`,
    textStartX,
    15.5
  );

  // Folio Box on Top Right
  doc.setFillColor(39, 39, 42);
  doc.setDrawColor(113, 113, 122);
  doc.roundedRect(pageWidth - 56, 3.5, 44, 14, 1.5, 1.5, 'FD');
  doc.setTextColor(161, 161, 170);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text('DOCUMENTO OFICIAL', pageWidth - 34, 8, { align: 'center' });
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(folioLabel, pageWidth - 34, 14.2, { align: 'center' });

  // Row 1 (y=25): Left = Flota PAM Propia (162mm), Right = Coast QTH Map (89mm)
  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('1. Flota PAM Propia — Situación y Capturas', 12, 27);

  autoTable(doc, {
    startY: 29,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 1.2,
      fontSize: 6.7,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.8, fontStyle: 'bold' },
    margin: { left: 12, right: 105 },
    head: [['PAM', 'Patrón', 'QTH', 'Condición', 'Jurel Mes', 'Total Año', 'Mar.']],
    body: report.pamFleet.length
      ? report.pamFleet.map((v) => [
          v.pam,
          v.patron || '—',
          v.qth || '—',
          v.condicion || '—',
          formatTon(v.jurelMensual, 1),
          formatTon(v.totalAnual, 1),
          String(formatInt(v.mareasAnuales)),
        ])
      : [['Sin flota PAM registrada', '—', '—', '—', '0', '0', '0']],
  });

  const pamFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const mapHeight = Math.max(52, pamFinalY - 25);
  drawPamCoastMap(doc, report, 178, 25, pageWidth - 190, mapHeight);

  // Row 2: Resumen Operativo + Cuotas + Gráficos (all crisp grayscale, zero color between cells)
  const row2Y = Math.max(pamFinalY, 25 + mapHeight) + 5;

  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`2. Resumen Operativo ${report.year}`, 12, row2Y);

  autoTable(doc, {
    startY: row2Y + 2,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 1.2,
      fontSize: 6.8,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.8 },
    margin: { left: 12, right: 190 },
    head: [['Indicador', 'Mes', 'Año']],
    body: [
      ['Industrial (t)', formatTon(report.summary.totalIndustrialMes, 1), formatTon(report.summary.totalIndustrialAnual, 1)],
      ['Artesanal (t)', formatTon(report.summary.totalArtesanalMes, 1), formatTon(report.summary.totalArtesanalAnual, 1)],
      ['Total General (t)', formatTon(report.summary.totalGeneralMes, 1), formatTon(report.summary.totalGeneralAnual, 1)],
      ['Harina (t / %)', `${formatTon(report.summary.harinaTonMes, 1)} (${formatPct(report.summary.harinaPctMes)})`, `${formatTon(report.summary.harinaTonAno, 1)} (${formatPct(report.summary.harinaPctAno)})`],
      ['Aceite (t / %)', `${formatTon(report.summary.aceiteTonMes, 1)} (${formatPct(report.summary.aceitePctMes)})`, `${formatTon(report.summary.aceiteTonAno, 1)} (${formatPct(report.summary.aceitePctAno)})`],
      ['Congelado (t)', formatTon(report.summary.congeladoMes, 1), formatTon(report.summary.congeladoAnual, 1)],
    ],
  });

  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`3. Cuotas y Saldos por Pescar`, 93, row2Y);

  autoTable(doc, {
    startY: row2Y + 2,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 1.2,
      fontSize: 6.8,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.8 },
    margin: { left: 93, right: 105 },
    head: [['Segmento', 'Autorizado', 'Capturado', 'Por Pescar']],
    body: [
      [
        'Jurel Ind.',
        formatTon(report.cuotas.totalJurelCuota, 1),
        formatTon(report.capturasAnuales.jurel, 1),
        formatTon(report.cuotas.porPescarJurel, 1),
      ],
      [
        'Art. S/A',
        formatTon(report.cuotas.totalArtesanalSA, 1),
        formatTon(report.capturasAnuales.artesanalAS, 1),
        formatTon(report.cuotas.porPescarArtesanal, 1),
      ],
      [
        'A/S V-X / III-IV',
        formatTon(report.cuotas.cuotaAsVX + report.cuotas.cuotaAIIIIV, 1),
        formatTon(Math.max(0, report.cuotas.cuotaAsVX + report.cuotas.cuotaAIIIIV - report.cuotas.porPescarAs), 1),
        formatTon(report.cuotas.porPescarAs, 1),
      ],
      ['Avance Ind.', formatPct(report.summary.avanceCuotaIndustrialPct, 0), '—', '—'],
    ],
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Two Monochrome Vector Charts on bottom right of Page 1
  const chartAreaX = 178;
  const chartAreaW = pageWidth - 190;
  const remainingH = pageHeight - 14 - (row2Y + 2);
  const singleChartH = Math.max(30, Math.min(44, (remainingH - 4) / 2));
  drawGrayscaleCapturasBarChart(doc, report, chartAreaX, row2Y + 2, chartAreaW, singleChartH);
  drawGrayscaleMonthlyChart(doc, report, chartAreaX, row2Y + 2 + singleChartH + 3, chartAreaW, singleChartH);

  // =========================================================================
  // PAGE 2: Destino Descarga PAM + Descarga Diaria Artesanales + Resumen Anual
  // =========================================================================
  doc.addPage('letter', 'landscape');
  doc.setFillColor(...darkCharcoal);
  doc.rect(0, 0, pageWidth, 12, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`INFODIA ${formatDateEs(report.reportDate)} — Descargas PAM, Artesanales y Matriz Anual`, 12, 8);
  doc.setFontSize(8.5);
  doc.text(folioLabel, pageWidth - 12, 8, { align: 'right' });

  let p2Y = 17;
  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('4. Destino por Descarga PAM', 12, p2Y);
  doc.text('5. Descarga Diaria Artesanales (Puertos)', 146, p2Y);

  autoTable(doc, {
    startY: p2Y + 2,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 1.1,
      fontSize: 6.5,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.6 },
    margin: { left: 12, right: pageWidth - 142 },
    head: [['Barco', 'Fecha / Hora', 'Anunc.', 'Captura (t)', 'I. Quihua', 'Cong.', 'Otros']],
    body: report.descargasPam.length
      ? report.descargasPam.slice(0, 12).map((d) => [
          d.barco,
          `${d.fecha} ${d.hora}`.trim(),
          String(d.anunciado),
          formatTon(d.capturaTon, 1),
          formatTon(d.islaQuihua, 1),
          formatTon(d.congelado, 1),
          formatTon(d.foodCorp + d.landes, 1),
        ])
      : [['Sin descargas PAM registradas', '—', '0', '0', '0', '0', '0']],
  });
  const leftEndP2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const activeArt = report.artesanalesDiarios.filter(
    (a) => a.total > 0 || a.lota > 0 || a.sVicente > 0 || a.ttp > 0 || a.jibia > 0
  );
  autoTable(doc, {
    startY: p2Y + 2,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 1.1,
      fontSize: 6.5,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.6 },
    margin: { left: 146, right: 12 },
    head: [['Fecha', 'Lota (t)', 'S. Vic. (t)', 'TTP (t)', 'Jibia (t)', 'Total (t)']],
    body: [
      ...activeArt.slice(0, 10).map((a) => [
        a.fecha,
        formatTon(a.lota, 1),
        formatTon(a.sVicente, 1),
        formatTon(a.ttp, 1),
        formatTon(a.jibia, 1),
        formatTon(a.total, 1),
      ]),
      [
        'TOTAL MES',
        formatTon(report.artesanalesTotales.mesLota, 1),
        formatTon(report.artesanalesTotales.mesSVicente, 1),
        formatTon(report.artesanalesTotales.mesTtp, 1),
        formatTon(report.artesanalesTotales.mesJibia, 1),
        formatTon(report.artesanalesTotales.mesTotal, 1),
      ],
      [
        'TOTAL AÑO',
        formatTon(report.artesanalesTotales.anoLota, 1),
        formatTon(report.artesanalesTotales.anoSVicente, 1),
        formatTon(report.artesanalesTotales.anoTtp, 1),
        formatTon(report.artesanalesTotales.anoJibia, 1),
        formatTon(report.artesanalesTotales.anoTotal, 1),
      ],
    ],
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index >= activeArt.slice(0, 10).length) {
        data.cell.styles.fillColor = subtleTotalGray;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });
  const rightEndP2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const matrixY = Math.max(leftEndP2, rightEndP2) + 6;
  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`6. Resumen Anual ${report.year} (Matriz Mensual)`, 12, matrixY);

  autoTable(doc, {
    startY: matrixY + 2,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 1.05,
      fontSize: 6.4,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.5 },
    margin: { left: 12, right: 12 },
    head: [[
      'MES',
      'Ind. Jurel',
      'Ind. Caballa',
      'Ind. Cong.',
      'Otros F/A',
      'Art. Jibia',
      'Art. Jurel',
      'Art. Mote',
      'Art. F/A',
      'Art. S/A',
    ]],
    body: report.resumenAnual.slice(0, 12).map((r) => [
      r.mes,
      formatTon(r.industrialJurel, 1),
      formatTon(r.industrialCaballa, 1),
      formatTon(r.industrialCongProcesado, 1),
      formatTon(r.otrosFA, 1),
      formatTon(r.artesanalJibia, 1),
      formatTon(r.artesanalJurel, 1),
      formatTon(r.artesanalMote, 1),
      formatTon(r.artesanalFA, 1),
      formatTon(r.artesanalSA, 1),
    ]),
  });

  // =========================================================================
  // PAGE 3 (Final Page - Strictly max 3 pages): Flota Otras Pesqueras with Logos
  // =========================================================================
  doc.addPage('letter', 'landscape');
  doc.setFillColor(...darkCharcoal);
  doc.rect(0, 0, pageWidth, 12, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`7. Situación Flota Otras Pesqueras — ${formatDateEs(report.reportDate)}`, 12, 8);
  doc.setFontSize(8.5);
  doc.text(folioLabel, pageWidth - 12, 8, { align: 'right' });

  const grouped = groupThirdPartyFleet(report.flotaTerceros);
  const leftGroups = grouped.slice(0, 4);
  const rightGroups = grouped.slice(4);

  const renderCompanyColumn = (
    groupsToRender: typeof grouped,
    marginLeft: number,
    marginRight: number
  ) => {
    const rowsMeta: Array<{ key: string; label: string; hasLogo: boolean }> = [];
    const tableBody: string[][] = [];

    groupsToRender.forEach((group) => {
      const hasLogo = Boolean(options?.brandLogos?.[group.key]);
      const vesselList =
        group.vessels.length > 0
          ? group.vessels
          : [{ empresa: group.label, barco: 'Sin reporte en fecha', estadoPuerto: '—', citOFecha: '—' }];

      vesselList.forEach((v, idx) => {
        rowsMeta.push({
          key: group.key,
          label: idx === 0 ? group.label : '',
          hasLogo: idx === 0 && hasLogo,
        });
        tableBody.push([
          idx === 0 && !hasLogo ? group.label : '',
          v.barco,
          v.estadoPuerto || '—',
          v.citOFecha || '—',
        ]);
      });
    });

    autoTable(doc, {
      startY: 16,
      theme: 'grid',
      pageBreak: 'avoid',
      styles: {
        fillColor: [255, 255, 255],
        textColor: bodyText,
        lineColor: neutralBorder,
        lineWidth: 0.2,
        cellPadding: 0.85,
        fontSize: 6.3,
        minCellHeight: 5.8,
      },
      headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.6 },
      margin: { left: marginLeft, right: marginRight },
      columnStyles: {
        0: { cellWidth: 26, fontStyle: 'bold' },
      },
      head: [['Pesquera', 'Embarcación', 'Estado', 'Sector / CIT']],
      body: tableBody,
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) {
          const meta = rowsMeta[data.row.index];
          const logoData = meta?.hasLogo ? options?.brandLogos?.[meta.key] : undefined;
          if (logoData) {
            try {
              const props = doc.getImageProperties(logoData);
              const maxW = data.cell.width - 3;
              const maxH = data.cell.height - 1.0;
              const ratio = props.width && props.height ? props.width / props.height : 2.2;
              let drawW = maxW;
              let drawH = drawW / ratio;
              if (drawH > maxH) {
                drawH = maxH;
                drawW = drawH * ratio;
              }
              const imgX = data.cell.x + (data.cell.width - drawW) / 2;
              const imgY = data.cell.y + (data.cell.height - drawH) / 2;
              doc.addImage(logoData, 'PNG', imgX, imgY, drawW, drawH);
            } catch {
              // ignore image draw error
            }
          }
        }
      },
    });
  };

  // Left half (Camanchaca, Landes, Blumar, Litoral) & Right half (Orizon, Lota Protein, FoodCorp, San Lázaro)
  renderCompanyColumn(leftGroups, 12, pageWidth - 137);
  renderCompanyColumn(rightGroups, 143, 12);

  // Strictly enforce max 3 pages
  while (doc.getNumberOfPages() > 3) {
    doc.deletePage(doc.getNumberOfPages());
  }

  // Page footer numbering with Folio across all pages (max 3 pages)
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedGray);
    doc.text(
      `ALIMAR S.A. · INFODIA · ${report.reportDate} · ${folioLabel} · Página ${p} de ${totalPages}`,
      12,
      pageHeight - 6
    );
  }

  const arrayBuffer = doc.output('arraybuffer');
  return new Uint8Array(arrayBuffer);
}

export function downloadPublishedInfodia(
  report: InfodiaReportDoc,
  originalFile?: InfodiaReportFileDoc | null,
  options?: PdfBrandingOptions
): void {
  if (originalFile && originalFile.base64Data) {
    const bytes = base64ToUint8Array(originalFile.base64Data);
    downloadBinaryFile(bytes, originalFile.fileName, originalFile.mimeType);
    return;
  }

  const pdfBytes = generateInfodiaPdfBytes(report, options);
  const folioCode = computeInfodiaFolioCode(report, options?.allReports);
  const safeName = `INFODIA_${folioCode}_${report.reportDate}.pdf`;
  downloadBinaryFile(pdfBytes, safeName, 'application/pdf');
}
