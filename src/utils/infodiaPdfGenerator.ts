import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { CHILE_REGIONS_GEO } from '../data/chileRegionsGeo';
import type { InfodiaReportDoc, InfodiaReportFileDoc } from '../types/infodia';
import { formatDateEs, formatInt, formatPct, formatTon } from './formatters';
import { computeInfodiaFolioCode } from './folio';
import { getPamPdfFillRgb, normalizePamCanonicalName } from './pamColors';
import { groupThirdPartyFleet } from './pesqueraLogos';
import {
  CHILE_COASTAL_LANDMARKS,
  CHILE_ISLAND_POLYGONS,
  analyzePamQth,
  normalizePamQthCode,
} from './chileCoastQth';

export interface PdfBrandingOptions {
  alimarLogoDataUrl?: string | null;
  brandLogos?: Record<string, string>;
  allReports?: InfodiaReportDoc[];
}

const REGION_PDF_COLORS: Record<number, [number, number, number]> = {
  15: [140, 108, 78],
  1: [154, 120, 84],
  2: [130, 97, 70],
  3: [159, 128, 89],
  4: [121, 129, 83],
  5: [91, 128, 88],
  13: [123, 118, 83],
  6: [99, 136, 94],
  7: [76, 120, 89],
  16: [115, 138, 83],
  8: [59, 114, 97],
  9: [94, 127, 81],
  14: [69, 109, 102],
  10: [60, 101, 84],
  11: [77, 107, 114],
  12: [91, 114, 128],
};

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

function drawCapturasBarChart(
  doc: jsPDF,
  report: InfodiaReportDoc,
  startX: number,
  startY: number,
  width: number,
  height: number
) {
  const indDenom = Math.max(1, report.capturasAnuales.totalIndustrial);
  const artDenom = Math.max(1, report.capturasAnuales.totalArtesanal);

  const compact = width < 65;

  const items: Array<{
    label: string;
    ton: number;
    pct: number;
    color: [number, number, number];
  }> = [
    {
      label: compact ? 'J.I' : 'JR IND.',
      ton: report.capturasAnuales.jurel,
      pct: Math.round((report.capturasAnuales.jurel / indDenom) * 100),
      color: [14, 165, 233], // #0EA5E9
    },
    {
      label: compact ? 'CAB' : 'CAB.',
      ton: report.capturasAnuales.caballa,
      pct: Math.round((report.capturasAnuales.caballa / indDenom) * 100),
      color: [20, 184, 166], // #14B8A6
    },
    {
      label: compact ? 'CON' : 'CONG.',
      ton: report.summary.congeladoAnual,
      pct: Math.round((report.summary.congeladoAnual / indDenom) * 100),
      color: [99, 102, 241], // #6366F1
    },
    {
      label: compact ? 'J.A' : 'JR ART.',
      ton: report.capturasAnuales.artesanalJurel,
      pct: Math.round((report.capturasAnuales.artesanalJurel / artDenom) * 100),
      color: [56, 189, 248], // #38BDF8
    },
    {
      label: compact ? 'A/S' : 'A/S ART.',
      ton: report.capturasAnuales.artesanalAS,
      pct: Math.round((report.capturasAnuales.artesanalAS / artDenom) * 100),
      color: [245, 158, 11], // #F59E0B
    },
    {
      label: compact ? 'F/A' : 'F/A ART.',
      ton: report.capturasAnuales.artesanalFA + report.capturasAnuales.artesanalMote,
      pct: Math.round(
        ((report.capturasAnuales.artesanalFA + report.capturasAnuales.artesanalMote) / artDenom) * 100
      ),
      color: [16, 185, 129], // #10B981
    },
  ];

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 212, 216);
  doc.roundedRect(startX, startY, width, height, 1.5, 1.5, 'FD');

  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 5.9 : 7.5);
  doc.text(
    compact ? `CAPTURAS ${report.year} (%)` : `CAPTURAS ${report.year} — MIX ANUAL (t / %)`,
    startX + 2.5,
    startY + 4.4
  );

  const plotX = startX + 2.5;
  const plotY = startY + (compact ? 8.2 : 9.5);
  const plotW = width - 5;
  const plotH = height - (compact ? 13.5 : 15.5);
  const maxVal = Math.max(1, ...items.map((i) => i.ton));

  doc.setDrawColor(212, 212, 216);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);

  const slotW = plotW / items.length;
  const barW = Math.min(compact ? 4.4 : 9.5, slotW * 0.56);

  items.forEach((item, idx) => {
    const barH = Math.max(1.2, (item.ton / maxVal) * (plotH - 4));
    const bx = plotX + idx * slotW + (slotW - barW) / 2;
    const by = plotY + plotH - barH;

    doc.setFillColor(...item.color);
    doc.rect(bx, by, barW, barH, 'F');

    doc.setTextColor(39, 39, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(compact ? 4.7 : 5.8);
    doc.text(`${item.pct}%`, bx + barW / 2, by - 0.9, { align: 'center' });

    doc.setTextColor(82, 82, 91);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(compact ? 4.6 : 5.4);
    doc.text(item.label, bx + barW / 2, plotY + plotH + 2.9, { align: 'center' });
  });
}

function drawMonthlyChart(
  doc: jsPDF,
  report: InfodiaReportDoc,
  startX: number,
  startY: number,
  width: number,
  height: number
) {
  const compact = width < 65;
  const months = report.resumenAnual.slice(0, 12);
  const series = months.map((m) => ({
    label: compact ? m.mes.slice(0, 1) : m.mes.slice(0, 3),
    ind: m.industrialJurel + m.industrialCaballa + m.otrosFA,
    art: m.artesanalJibia + m.artesanalJurel + m.artesanalMote + m.artesanalFA + m.artesanalSA,
  }));

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 212, 216);
  doc.roundedRect(startX, startY, width, height, 1.5, 1.5, 'FD');

  doc.setTextColor(24, 24, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(compact ? 5.9 : 7.5);
  doc.text(
    compact ? `MENSUAL ${report.year}` : `EVOLUCIÓN MENSUAL ${report.year} (IND. vs ART.)`,
    startX + 2.5,
    startY + 4.4
  );

  // Corporate color legend
  const leg1X = startX + width - (compact ? 19 : 31);
  const leg2X = startX + width - (compact ? 10 : 17);
  doc.setFillColor(14, 165, 233);
  doc.rect(leg1X, startY + 2.3, 2, 2, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(compact ? 4.8 : 6);
  doc.setTextColor(63, 63, 70);
  doc.text('Ind.', leg1X + 2.6, startY + 4.1);

  doc.setFillColor(20, 184, 166);
  doc.rect(leg2X, startY + 2.3, 2, 2, 'F');
  doc.text('Art.', leg2X + 2.6, startY + 4.1);

  const plotX = startX + 2.5;
  const plotY = startY + (compact ? 8.2 : 9.5);
  const plotW = width - 5;
  const plotH = height - (compact ? 13.5 : 15.5);
  const maxVal = Math.max(1, ...series.flatMap((s) => [s.ind, s.art]));

  doc.setDrawColor(212, 212, 216);
  doc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH);

  if (series.length > 0) {
    const slotW = plotW / series.length;
    const subBarW = Math.min(compact ? 1.45 : 3.2, slotW * 0.36);

    series.forEach((item, idx) => {
      const cx = plotX + idx * slotW + slotW / 2;
      const hInd = item.ind > 0 ? Math.max(0.8, (item.ind / maxVal) * (plotH - 2)) : 0;
      const hArt = item.art > 0 ? Math.max(0.8, (item.art / maxVal) * (plotH - 2)) : 0;

      if (hInd > 0) {
        doc.setFillColor(14, 165, 233);
        doc.rect(cx - subBarW - 0.2, plotY + plotH - hInd, subBarW, hInd, 'F');
      }
      if (hArt > 0) {
        doc.setFillColor(20, 184, 166);
        doc.rect(cx + 0.2, plotY + plotH - hArt, subBarW, hArt, 'F');
      }

      doc.setTextColor(82, 82, 91);
      doc.setFontSize(compact ? 4.5 : 5.4);
      doc.text(item.label, cx, plotY + plotH + 2.9, { align: 'center' });
    });
  }
}

function drawPdfPolygon(
  doc: jsPDF,
  points: Array<[number, number]>,
  fillRgb: [number, number, number],
  strokeRgb: [number, number, number] | null,
  lineWidth = 0.2
) {
  if (points.length < 3) return;
  doc.setFillColor(...fillRgb);
  if (strokeRgb) {
    doc.setDrawColor(...strokeRgb);
    doc.setLineWidth(lineWidth);
  }
  doc.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    doc.lineTo(points[i][0], points[i][1]);
  }
  doc.close();
  if (strokeRgb) {
    doc.fillStroke();
  } else {
    doc.fill();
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
  doc.setFillColor(12, 33, 61);
  doc.setDrawColor(30, 58, 95);
  doc.roundedRect(startX, startY, width, height, 1.5, 1.5, 'FD');

  doc.setFillColor(10, 27, 51);
  doc.rect(startX, startY, width, 6.2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('MAPA COSTA QTH — FLOTA PAM PROPIA', startX + 2.8, startY + 4.3);

  const fleetGeo = report.pamFleet.map((v) => {
    const canonicalPam = normalizePamCanonicalName(v.pam);
    const geo = analyzePamQth(canonicalPam, v.qth, v.condicion);
    return {
      vessel: { ...v, pam: canonicalPam, qth: geo.rawQth },
      geo,
    };
  });

  const pts: Array<{ lat: number; lon: number }> = [];
  fleetGeo.forEach(({ geo }) => {
    if (geo.lat !== null && geo.lon !== null) pts.push({ lat: geo.lat, lon: geo.lon });
    if (geo.nearestCoastPoint) pts.push(geo.nearestCoastPoint);
  });

  let minLat = pts.length ? Math.min(...pts.map((p) => p.lat)) - 0.35 : -37.55;
  let maxLat = pts.length ? Math.max(...pts.map((p) => p.lat)) + 0.35 : -36.35;
  let minLon = pts.length ? Math.min(...pts.map((p) => p.lon)) - 0.45 : -74.0;
  let maxLon = pts.length ? Math.max(...pts.map((p) => p.lon)) + 0.45 : -72.85;

  const mapX = startX + 1.5;
  const mapY = startY + 7.2;
  const mapW = width - 3;
  const mapH = height - 8.7;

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

  // Clip all map drawing cleanly inside the map box
  doc.saveGraphicsState();
  doc.rect(mapX, mapY, mapW, mapH, null);
  doc.clip();
  doc.discardPath();

  // Pacific Ocean bathymetry background
  doc.setFillColor(7, 27, 52); // #071B34
  doc.rect(mapX, mapY, mapW, mapH, 'F');

  // Subtle graticule grid
  doc.setDrawColor(20, 50, 87);
  doc.setLineWidth(0.15);
  for (let i = 1; i < 4; i++) {
    const gx = mapX + (mapW * i) / 4;
    const gy = mapY + (mapH * i) / 4;
    doc.line(gx, mapY, gx, mapY + mapH);
    doc.line(mapX, gy, mapX + mapW, gy);
  }

  // Colored Chilean regional polygons matching main page cartography
  CHILE_REGIONS_GEO.forEach((region) => {
    const fillRgb = REGION_PDF_COLORS[region.codregion] || [59, 114, 97];
    region.rings.forEach((ring) => {
      let rMinLat = Infinity;
      let rMaxLat = -Infinity;
      let rMinLon = Infinity;
      let rMaxLon = -Infinity;
      for (const [lat, lon] of ring) {
        if (lat < rMinLat) rMinLat = lat;
        if (lat > rMaxLat) rMaxLat = lat;
        if (lon < rMinLon) rMinLon = lon;
        if (lon > rMaxLon) rMaxLon = lon;
      }
      if (rMaxLat < minLat - 0.5 || rMinLat > maxLat + 0.5 || rMaxLon < minLon - 0.5 || rMinLon > maxLon + 0.5) {
        return;
      }
      const projectedPts = ring.map(([lat, lon]) => project(lat, lon));
      drawPdfPolygon(doc, projectedPts, fillRgb, [203, 213, 225], 0.2);
    });
  });

  // Nearshore islands
  CHILE_ISLAND_POLYGONS.forEach((isl) => {
    const fillRgb: [number, number, number] =
      isl.name === 'Isla Quiriquina' ? [59, 114, 97] : [60, 101, 84];
    const projectedPts = isl.points.map((pt) => project(pt.lat, pt.lon));
    drawPdfPolygon(doc, projectedPts, fillRgb, [203, 213, 225], 0.2);
  });

  // Coastal ports/landmarks
  CHILE_COASTAL_LANDMARKS.filter((lm) => lm.isPort || (lm.priority || 9) <= 2).forEach((lm) => {
    const [lx, ly] = project(lm.lat, lm.lon);
    if (lx >= mapX + 2 && lx <= mapX + mapW - 14 && ly >= mapY + 3 && ly <= mapY + mapH - 3) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(6, 20, 38);
      doc.setLineWidth(0.18);
      doc.circle(lx, ly, 0.75, 'FD');
      doc.setTextColor(241, 245, 249);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.9);
      doc.text(lm.shortName, lx + 1.4, ly + 1);
    }
  });

  // PAM vessels with exact identifying PAM colors
  fleetGeo.forEach(({ vessel, geo }) => {
    if (geo.lat === null || geo.lon === null) return;
    const [vx, vy] = project(geo.lat, geo.lon);
    const pamRgb = getPamPdfFillRgb(vessel.pam);

    if (geo.nearestCoastPoint) {
      const [cx, cy] = project(geo.nearestCoastPoint.lat, geo.nearestCoastPoint.lon);
      doc.setDrawColor(...pamRgb);
      doc.setLineWidth(0.28);
      doc.line(vx, vy, cx, cy);
    }

    doc.setFillColor(...pamRgb);
    doc.setDrawColor(7, 20, 38);
    doc.setLineWidth(0.3);
    doc.circle(vx, vy, 1.55, 'FD');

    const label = `${vessel.pam}${geo.distanceNm !== null ? ` (${geo.distanceNm.toFixed(0)}mn)` : ''}`;
    const labelW = Math.min(34, label.length * 1.15 + 2.5);
    const boxX = vx > mapX + mapW - labelW - 3 ? vx - labelW - 1.8 : vx + 1.8;
    const boxY = Math.max(mapY + 1, Math.min(mapY + mapH - 4.5, vy - 2.3));

    doc.setFillColor(7, 20, 38);
    doc.setDrawColor(...pamRgb);
    doc.setLineWidth(0.22);
    doc.roundedRect(boxX, boxY, labelW, 3.8, 0.7, 0.7, 'FD');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.8);
    doc.text(label, boxX + labelW / 2, boxY + 2.65, { align: 'center' });
  });

  doc.restoreGraphicsState();

  doc.setDrawColor(30, 58, 95);
  doc.setLineWidth(0.28);
  doc.rect(mapX, mapY, mapW, mapH, 'S');
}

export function generateInfodiaPdfBytes(
  report: InfodiaReportDoc,
  options?: PdfBrandingOptions
): Uint8Array {
  // Horizontal (Landscape) Letter: 279.4mm x 215.9mm, strictly packed onto 2 pages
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
  // PAGE 1: White-to-Charcoal Header + Sections 1–5 + Map + Dual Color Charts
  // =========================================================================
  const headerH = 19;
  doc.setFillColor(...darkCharcoal);
  doc.rect(0, 0, pageWidth, headerH, 'F');

  // Smooth horizontal gradient starting from PURE WHITE (#FFFFFF) behind the ALIMAR emblem
  const solidWhiteEnd = 30;
  const fadeEnd = 65;
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, solidWhiteEnd, headerH, 'F');
  const fadeSteps = 76;
  const stepW = (fadeEnd - solidWhiteEnd) / fadeSteps;
  for (let s = 0; s < fadeSteps; s++) {
    const t = s / (fadeSteps - 1);
    const r = Math.round(255 + (darkCharcoal[0] - 255) * t);
    const g = Math.round(255 + (darkCharcoal[1] - 255) * t);
    const b = Math.round(255 + (darkCharcoal[2] - 255) * t);
    doc.setFillColor(r, g, b);
    doc.rect(solidWhiteEnd + s * stepW, 0, stepW + 0.25, headerH, 'F');
  }

  const textStartX = 66;
  if (alimarLogo) {
    try {
      const props = doc.getImageProperties(alimarLogo);
      const maxW = 23;
      const maxH = 13.8;
      const ratio = props.width && props.height ? props.width / props.height : 1.97;
      let drawW = maxW;
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }
      const imgX = 7 + (maxW - drawW) / 2;
      const imgY = (headerH - drawH) / 2;
      doc.addImage(alimarLogo, 'PNG', imgX, imgY, drawW, drawH);
    } catch {
      // ignore logo error
    }
  } else {
    doc.setTextColor(...darkCharcoal);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('ALIMAR S.A.', 18.5, 11, { align: 'center' });
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.2);
  doc.text('INFODIA — Reporte Operativo Diario', textStartX, 8.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(212, 212, 216);
  doc.text(
    `${report.companyName} · Fecha: ${formatDateEs(report.reportDate)} (${report.reportDate}) · Avance Cuota Ind.: ${formatPct(report.summary.avanceCuotaIndustrialPct, 0)}`,
    textStartX,
    14.1
  );

  // Folio Box on Top Right
  doc.setFillColor(39, 39, 42);
  doc.setDrawColor(113, 113, 122);
  doc.roundedRect(pageWidth - 54, 2.8, 44, 13.4, 1.5, 1.5, 'FD');
  doc.setTextColor(161, 161, 170);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.text('DOCUMENTO OFICIAL', pageWidth - 32, 7.1, { align: 'center' });
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.text(folioLabel, pageWidth - 32, 13.1, { align: 'center' });

  // Band 1: Left = Flota PAM Propia (x=10..172), Right = Coast QTH Map (x=175..269.4)
  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('1. Flota PAM Propia — Situación y Capturas', 10, 24);

  autoTable(doc, {
    startY: 25.5,
    theme: 'grid',
    pageBreak: 'avoid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 0.78,
      fontSize: 6.1,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.2, fontStyle: 'bold' },
    margin: { left: 10, right: pageWidth - 172 },
    head: [['PAM', 'Patrón', 'QTH', 'Condición', 'Jurel Mes', 'Total Año', 'Mar.']],
    body: report.pamFleet.length
      ? report.pamFleet.slice(0, 8).map((v) => [
          normalizePamCanonicalName(v.pam),
          v.patron || '—',
          normalizePamQthCode(v.qth, v.condicion) || '—',
          v.condicion || '—',
          formatTon(v.jurelMensual, 1),
          formatTon(v.totalAnual, 1),
          String(formatInt(v.mareasAnuales)),
        ])
      : [['Sin flota PAM registrada', '—', '—', '—', '0', '0', '0']],
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 0 && report.pamFleet.length > 0) {
        const vesselName = String(data.cell.raw || '');
        data.cell.styles.fillColor = getPamPdfFillRgb(vesselName);
        data.cell.styles.textColor = [7, 20, 38];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const pamFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const mapHeight = Math.max(44, Math.min(54, pamFinalY - 22));
  drawPamCoastMap(doc, report, 175, 22, pageWidth - 185, mapHeight);

  // Band 2: Resumen Operativo (10..89) + Cuotas (92..172) + Dual Side-by-Side Color Charts (175..269.4)
  const row2Y = Math.max(pamFinalY, 22 + mapHeight) + 3.5;

  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`2. Resumen Operativo ${report.year}`, 10, row2Y);

  autoTable(doc, {
    startY: row2Y + 1.6,
    theme: 'grid',
    pageBreak: 'avoid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 0.72,
      fontSize: 6,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.1 },
    margin: { left: 10, right: pageWidth - 89 },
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
  const resumenFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('3. Cuotas y Saldos por Pescar', 92, row2Y);

  autoTable(doc, {
    startY: row2Y + 1.6,
    theme: 'grid',
    pageBreak: 'avoid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 0.72,
      fontSize: 6,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.1 },
    margin: { left: 92, right: pageWidth - 172 },
    head: [['Segmento', 'Autoriz.', 'Capt.', 'Por Pescar']],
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
        'A/S V-X/III-IV',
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
  const cuotasFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  const chartsH = Math.max(38, Math.min(44, Math.max(resumenFinalY, cuotasFinalY) - (row2Y + 1.6)));
  const halfChartW = (pageWidth - 185 - 2.4) / 2;
  drawCapturasBarChart(doc, report, 175, row2Y + 1.6, halfChartW, chartsH);
  drawMonthlyChart(doc, report, 175 + halfChartW + 2.4, row2Y + 1.6, halfChartW, chartsH);

  // Band 3 (Page 1 Bottom): 4. Destino por Descarga PAM & 5. Descarga Diaria Artesanales
  const row3Y = Math.max(resumenFinalY, cuotasFinalY, row2Y + 1.6 + chartsH) + 4;
  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('4. Destino por Descarga PAM', 10, row3Y);
  doc.text('5. Descarga Diaria Artesanales (Puertos)', 141, row3Y);

  autoTable(doc, {
    startY: row3Y + 1.6,
    theme: 'grid',
    pageBreak: 'avoid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 0.68,
      fontSize: 5.9,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6 },
    margin: { left: 10, right: pageWidth - 138 },
    head: [['Barco', 'Fecha / Hora', 'Anunc.', 'Captura (t)', 'I. Quihua', 'Cong.', 'Otros']],
    body: report.descargasPam.length
      ? report.descargasPam.slice(0, 12).map((d) => [
          normalizePamCanonicalName(d.barco),
          `${d.fecha} ${d.hora}`.trim(),
          String(d.anunciado),
          formatTon(d.capturaTon, 1),
          formatTon(d.islaQuihua, 1),
          formatTon(d.congelado, 1),
          formatTon(d.foodCorp + d.landes, 1),
        ])
      : [['Sin descargas PAM registradas', '—', '0', '0', '0', '0', '0']],
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 0 && report.descargasPam.length > 0) {
        const vesselName = String(data.cell.raw || '');
        data.cell.styles.fillColor = getPamPdfFillRgb(vesselName);
        data.cell.styles.textColor = [7, 20, 38];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const activeArt = report.artesanalesDiarios.filter(
    (a) => a.total > 0 || a.lota > 0 || a.sVicente > 0 || a.ttp > 0 || a.jibia > 0
  );
  const artRows = activeArt.slice(0, 10);
  autoTable(doc, {
    startY: row3Y + 1.6,
    theme: 'grid',
    pageBreak: 'avoid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 0.68,
      fontSize: 5.9,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6 },
    margin: { left: 141, right: 10 },
    head: [['Fecha', 'Lota (t)', 'S. Vic. (t)', 'TTP (t)', 'Jibia (t)', 'Total (t)']],
    body: [
      ...artRows.map((a) => [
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
      if (data.section === 'body' && data.row.index >= artRows.length) {
        data.cell.styles.fillColor = subtleTotalGray;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // =========================================================================
  // PAGE 2 (Final Page - Strictly 2 pages): Section 6 (Matriz Anual) + Section 7 (Flota Otras Pesqueras)
  // =========================================================================
  doc.addPage('letter', 'landscape');
  doc.setFillColor(...darkCharcoal);
  doc.rect(0, 0, pageWidth, 10.5, 'F');

  const alimarWhiteLogo = options?.brandLogos?.alimar_white || null;
  let page2TitleX = 10;
  if (alimarWhiteLogo) {
    try {
      const props = doc.getImageProperties(alimarWhiteLogo);
      const maxW = 13.5;
      const maxH = 7.2;
      const ratio = props.width && props.height ? props.width / props.height : 1.97;
      let drawW = maxW;
      let drawH = drawW / ratio;
      if (drawH > maxH) {
        drawH = maxH;
        drawW = drawH * ratio;
      }
      doc.addImage(alimarWhiteLogo, 'PNG', 10, (10.5 - drawH) / 2, drawW, drawH);
      page2TitleX = 10 + drawW + 3.5;
    } catch {
      // ignore logo error
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`INFODIA ${formatDateEs(report.reportDate)} — Resumen Anual y Situación Flota Otras Pesqueras`, page2TitleX, 7);
  doc.setFontSize(8.2);
  doc.text(folioLabel, pageWidth - 10, 7, { align: 'right' });

  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`6. Resumen Anual ${report.year} (Matriz Mensual)`, 10, 14.5);

  autoTable(doc, {
    startY: 16,
    theme: 'grid',
    pageBreak: 'avoid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: bodyText,
      lineColor: neutralBorder,
      lineWidth: 0.2,
      cellPadding: 0.62,
      fontSize: 5.95,
    },
    headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.05 },
    margin: { left: 10, right: 10 },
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

  const matrixFinalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const fleetTitleY = matrixFinalY + 4;

  doc.setTextColor(...darkCharcoal);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`7. Situación Flota Otras Pesqueras — ${formatDateEs(report.reportDate)}`, 10, fleetTitleY);

  const grouped = groupThirdPartyFleet(report.flotaTerceros);
  const leftGroups = grouped.slice(0, 4);
  const rightGroups = grouped.slice(4);

  const renderCompanyColumn = (
    groupsToRender: typeof grouped,
    marginLeft: number,
    marginRight: number
  ) => {
    const mergedGroupByRow = new Map<number, { key: string; label: string; hasLogo: boolean }>();
    const tableBody: RowInput[] = [];

    groupsToRender.forEach((group) => {
      const hasLogo = Boolean(options?.brandLogos?.[group.key]);
      const vesselList =
        group.vessels.length > 0
          ? group.vessels
          : [{ empresa: group.label, barco: 'Sin reporte en fecha', estadoPuerto: '—', citOFecha: '—' }];

      const startRowIdx = tableBody.length;
      mergedGroupByRow.set(startRowIdx, {
        key: group.key,
        label: group.label,
        hasLogo,
      });

      vesselList.forEach((v, idx) => {
        if (idx === 0) {
          tableBody.push([
            {
              content: hasLogo ? '' : group.label,
              rowSpan: vesselList.length,
              styles: { valign: 'middle', halign: 'center', fontStyle: 'bold' },
            },
            v.barco,
            v.estadoPuerto || '—',
            v.citOFecha || '—',
          ]);
        } else {
          tableBody.push([
            v.barco,
            v.estadoPuerto || '—',
            v.citOFecha || '—',
          ]);
        }
      });
    });

    autoTable(doc, {
      startY: fleetTitleY + 1.6,
      theme: 'grid',
      pageBreak: 'avoid',
      styles: {
        fillColor: [255, 255, 255],
        textColor: bodyText,
        lineColor: neutralBorder,
        lineWidth: 0.2,
        cellPadding: 0.56,
        fontSize: 5.8,
        minCellHeight: 4.3,
      },
      headStyles: { fillColor: headerSlateGray, textColor: 255, fontSize: 6.0 },
      margin: { left: marginLeft, right: marginRight },
      columnStyles: {
        0: { cellWidth: 25, fontStyle: 'bold' },
      },
      head: [['Pesquera', 'Embarcación', 'Estado', 'Sector / CIT']],
      body: tableBody,
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) {
          const meta = mergedGroupByRow.get(data.row.index);
          const logoData = meta?.hasLogo ? options?.brandLogos?.[meta.key] : undefined;
          if (logoData) {
            try {
              const props = doc.getImageProperties(logoData);
              const maxW = data.cell.width - 3;
              const maxH = Math.min(11.5, data.cell.height - 1.2);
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
  renderCompanyColumn(leftGroups, 10, pageWidth - 138);
  renderCompanyColumn(rightGroups, 141, 10);

  // Strictly enforce max 2 pages
  while (doc.getNumberOfPages() > 2) {
    doc.deletePage(doc.getNumberOfPages());
  }

  // Page footer numbering with Folio across both pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.2);
    doc.setTextColor(...mutedGray);
    doc.text(
      `ALIMAR S.A. · INFODIA · ${report.reportDate} · ${folioLabel} · Página ${p} de ${totalPages}`,
      10,
      pageHeight - 5.5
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
