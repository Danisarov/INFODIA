import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatPct, formatTon } from '../utils/formatters';

export interface Bar3DSeries {
  key: string;
  label: string;
  frontColor: string;
  topColor: string;
  sideColor: string;
}

export interface Bar3DItem {
  label: string;
  subLabel?: string;
  values: Record<string, number>;
  /** Optional per-bar override palette (e.g., for PAM vessel colors) */
  customColors?: Record<
    string,
    {
      frontColor: string;
      topColor: string;
      sideColor: string;
    }
  >;
}

interface BarChart3DProps {
  items: Bar3DItem[];
  series: Bar3DSeries[];
  unit?: string;
  height?: number;
  showLegend?: boolean;
  compact?: boolean;
}

function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.44;
}

function useContainerWidth(defaultWidth = 720) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState<number>(defaultWidth);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    update();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.floor(entry.contentRect.width);
          if (w > 0) setWidth(w);
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return { ref, width };
}

export const BarChart3D: React.FC<BarChart3DProps> = ({
  items,
  series,
  unit = 'ton',
  height = 220,
  showLegend = true,
  compact = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { ref: containerRef, width: measuredWidth } = useContainerWidth(compact ? 340 : 720);

  const svgWidth = Math.max(compact ? 250 : 360, measuredWidth);
  const svgHeight = height;
  const padLeft = compact ? 36 : measuredWidth < 480 ? 44 : 54;
  const padRight = compact ? 12 : 20;
  const padTop = compact ? 14 : 20;
  const padBottom = compact ? 26 : 34;
  const plotW = Math.max(160, svgWidth - padLeft - padRight);
  const plotH = svgHeight - padTop - padBottom;

  const maxValue = useMemo(() => {
    let max = 0;
    items.forEach((item) => {
      series.forEach((s) => {
        const val = item.values[s.key] || 0;
        if (val > max) max = val;
      });
    });
    if (max <= 0) return 100;
    const magnitude = Math.pow(10, Math.floor(Math.log10(max)));
    return Math.ceil(max / magnitude) * magnitude;
  }, [items, series]);

  const ticks = useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((t) => maxValue * t);
  }, [maxValue]);

  const groupCount = Math.max(1, items.length);
  const rawGroupW = plotW / groupCount;
  const groupW = compact && groupCount <= 6 ? Math.min(rawGroupW, 64) : rawGroupW;
  const clusterOffset = (plotW - groupW * groupCount) / 2;
  const seriesCount = Math.max(1, series.length);
  const barGap = seriesCount > 1 ? Math.max(3, Math.min(7, groupW * 0.08)) : 0;
  const maxGroupBarsW = groupW * (compact ? 0.62 : 0.72);
  const barW = Math.max(
    8,
    Math.min(compact ? 24 : 38, (maxGroupBarsW - barGap * (seriesCount - 1)) / seriesCount)
  );
  const dx = Math.max(4, Math.min(compact ? 7 : 10, barW * 0.32));
  const dy = Math.max(3, Math.min(compact ? 5.5 : 8, dx * 0.75));

  const formatAxisVal = (val: number) => {
    if (val >= 1000) return `${Math.round(val / 1000)}k`;
    return `${Math.round(val)}`;
  };

  const abbreviateMonths = svgWidth < 540 && items.length >= 10;
  const smallFont = abbreviateMonths || compact;

  return (
    <div ref={containerRef} className="relative w-full">
      {showLegend && series.length > 1 && (
        <div className="flex flex-wrap items-center gap-4 mb-2.5 text-xs text-slate-300">
          {series.map((s) => (
            <div key={s.key} className="inline-flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-sm inline-block border border-white/15"
                style={{ backgroundColor: s.frontColor }}
              />
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}

      <div className="w-full overflow-hidden">
        <svg
          width="100%"
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full block select-none"
          role="img"
          aria-label="Gráfico de barras en 3D"
        >
          {/* 3D Isometric Back Plane & Grid */}
          <polygon
            points={`${padLeft},${padTop} ${padLeft + dx},${padTop - dy} ${padLeft + plotW + dx},${padTop - dy} ${padLeft + plotW},${padTop}`}
            fill="rgba(24, 24, 27, 0.72)"
          />
          <polygon
            points={`${padLeft},${padTop} ${padLeft + dx},${padTop - dy} ${padLeft + dx},${padTop + plotH - dy} ${padLeft},${padTop + plotH}`}
            fill="rgba(15, 15, 18, 0.8)"
          />
          <polygon
            points={`${padLeft},${padTop + plotH} ${padLeft + dx},${padTop + plotH - dy} ${padLeft + plotW + dx},${padTop + plotH - dy} ${padLeft + plotW},${padTop + plotH}`}
            fill="rgba(39, 39, 42, 0.72)"
          />

          {ticks.map((tickVal, idx) => {
            const y = padTop + plotH - (tickVal / maxValue) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={padLeft + dx}
                  y2={y - dy}
                  stroke="#3F3F46"
                  strokeWidth={1}
                />
                <line
                  x1={padLeft + dx}
                  y1={y - dy}
                  x2={padLeft + plotW + dx}
                  y2={y - dy}
                  stroke="#3F3F46"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#A1A1AA"
                  fontSize="10"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {formatAxisVal(tickVal)}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {items.map((item, idx) => {
            const groupCenterX = padLeft + clusterOffset + groupW * idx + groupW / 2;
            const totalBarsW = seriesCount * barW + (seriesCount - 1) * barGap;
            const startX = groupCenterX - totalBarsW / 2;
            const isHovered = hoveredIdx === idx;
            const labelText =
              abbreviateMonths && item.label.length > 3
                ? item.label.slice(0, 3)
                : compact && item.label.length > 7
                ? `${item.label.slice(0, 6)}.`
                : groupW < 76 && item.label.length > 10
                ? `${item.label.slice(0, 9)}…`
                : item.label;

            return (
              <g
                key={`${item.label}_${idx}`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + clusterOffset + groupW * idx}
                  y={padTop - dy}
                  width={groupW}
                  height={plotH + dy + 22}
                  fill={isHovered ? 'rgba(161, 161, 170, 0.1)' : 'transparent'}
                  rx={4}
                />

                {series.map((s, sIdx) => {
                  const val = Math.max(0, item.values[s.key] || 0);
                  const barH = val > 0 ? Math.max(3, (val / maxValue) * plotH) : 0;
                  const bx = startX + sIdx * (barW + barGap);
                  const byTop = padTop + plotH - barH;
                  const byBottom = padTop + plotH;

                  const palette = item.customColors?.[s.key] || s;

                  if (barH <= 0) {
                    return (
                      <polygon
                        key={s.key}
                        points={`${bx},${byBottom} ${bx + dx},${byBottom - dy} ${bx + barW + dx},${byBottom - dy} ${bx + barW},${byBottom}`}
                        fill="#3F3F46"
                        opacity={0.55}
                      />
                    );
                  }

                  return (
                    <g
                      key={s.key}
                      style={{
                        opacity: hoveredIdx !== null && !isHovered ? 0.72 : 1,
                        transition: 'opacity 150ms ease',
                      }}
                    >
                      <rect x={bx} y={byTop} width={barW} height={barH} fill={palette.frontColor} />
                      <polygon
                        points={`${bx},${byTop} ${bx + dx},${byTop - dy} ${bx + barW + dx},${byTop - dy} ${bx + barW},${byTop}`}
                        fill={palette.topColor}
                      />
                      <polygon
                        points={`${bx + barW},${byTop} ${bx + barW + dx},${byTop - dy} ${bx + barW + dx},${byBottom - dy} ${bx + barW},${byBottom}`}
                        fill={palette.sideColor}
                      />
                      <line
                        x1={bx}
                        y1={byTop}
                        x2={bx + barW}
                        y2={byTop}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth={0.8}
                      />
                    </g>
                  );
                })}

                <text
                  x={groupCenterX}
                  y={padTop + plotH + 16}
                  textAnchor="middle"
                  fill={isHovered ? '#FFFFFF' : '#CBD5E1'}
                  fontSize={smallFont ? '9.5' : '11'}
                  fontWeight={isHovered ? 600 : 500}
                >
                  {labelText}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Hover detail bar */}
      <div
        className={`${
          compact ? 'mt-1.5 min-h-[24px] px-2.5 py-1 text-[11px]' : 'mt-2 min-h-[26px] px-3 py-1 text-xs'
        } flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/60 border border-zinc-800/80`}
      >
        {hoveredIdx !== null && items[hoveredIdx] ? (
          <>
            <span className="font-semibold text-white truncate">
              {items[hoveredIdx].subLabel || items[hoveredIdx].label}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {series.map((s) => (
                <span key={s.key} className="text-zinc-300">
                  {s.label}:{' '}
                  <strong className="font-oswald text-xs sm:text-sm text-white">
                    {formatTon(items[hoveredIdx].values[s.key] || 0, 1)} {unit}
                  </strong>
                </span>
              ))}
            </div>
          </>
        ) : (
          <span className="text-zinc-400 truncate">
            {compact ? 'Pasa el cursor sobre una barra 3D.' : 'Pasa el cursor sobre cualquier barra 3D para inspeccionar el tonelaje exacto.'}
          </span>
        )}
      </div>
    </div>
  );
};

export interface Pie3DSlice {
  label: string;
  value: number;
  topColor: string;
  sideColor: string;
}

interface PieChart3DProps {
  slices: Pie3DSlice[];
  unit?: string;
  emptyText?: string;
  compact?: boolean;
}

interface ArcSegment {
  sliceIndex: number;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  topColor: string;
  sideColor: string;
  isFront: boolean;
}

export const PieChart3D: React.FC<PieChart3DProps> = ({
  slices,
  unit = 'ton',
  emptyText = 'Sin datos suficientes para graficar.',
  compact = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const { ref: containerRef, width: measuredWidth } = useContainerWidth(560);

  const validSlices = useMemo(
    () => slices.filter((s) => Number.isFinite(s.value) && s.value > 0),
    [slices]
  );

  const total = useMemo(
    () => validSlices.reduce((acc, s) => acc + s.value, 0),
    [validSlices]
  );

  const isWide = measuredWidth >= 500;
  const cx = 160;
  const cy = 88;
  const rx = 108;
  const ry = 58;
  const depth = 20;

  const computed = useMemo(() => {
    if (total <= 0) return { tops: [], frontWalls: [] };

    let currentAngle = -Math.PI * 0.5;
    const tops: Array<{
      index: number;
      slice: Pie3DSlice;
      pct: number;
      startAngle: number;
      endAngle: number;
      midAngle: number;
      isFullCircle: boolean;
    }> = [];

    const frontWalls: ArcSegment[] = [];

    validSlices.forEach((slice, index) => {
      const pct = (slice.value / total) * 100;
      const sweep = (slice.value / total) * Math.PI * 2;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      const midAngle = (startAngle + endAngle) / 2;
      const isFullCircle = validSlices.length === 1 || sweep >= Math.PI * 1.999;

      tops.push({
        index,
        slice,
        pct,
        startAngle,
        endAngle,
        midAngle,
        isFullCircle,
      });

      const frontIntervals: Array<[number, number]> = [
        [0, Math.PI],
        [Math.PI * 2, Math.PI * 3],
        [-Math.PI * 2, -Math.PI],
      ];

      frontIntervals.forEach(([fStart, fEnd]) => {
        const s = Math.max(startAngle, fStart);
        const e = Math.min(endAngle, fEnd);
        if (e - s > 0.001) {
          frontWalls.push({
            sliceIndex: index,
            startAngle: s,
            endAngle: e,
            midAngle: (s + e) / 2,
            topColor: slice.topColor,
            sideColor: slice.sideColor,
            isFront: true,
          });
        }
      });

      currentAngle = endAngle;
    });

    frontWalls.sort((a, b) => Math.sin(a.midAngle) - Math.sin(b.midAngle));

    return { tops, frontWalls };
  }, [validSlices, total]);

  if (total <= 0) {
    return (
      <div ref={containerRef} className="py-10 text-center text-xs text-slate-400">
        {emptyText}
      </div>
    );
  }

  const getOffset = (idx: number, midAngle: number) => {
    if (hoveredIdx !== idx) return { ox: 0, oy: 0 };
    return {
      ox: Math.cos(midAngle) * 6,
      oy: Math.sin(midAngle) * 4,
    };
  };

  const buildTopPath = (
    startA: number,
    endA: number,
    ox: number,
    oy: number,
    isFullCircle: boolean
  ) => {
    const xCenter = cx + ox;
    const yCenter = cy + oy;
    if (isFullCircle) {
      return `M ${xCenter - rx} ${yCenter} A ${rx} ${ry} 0 1 0 ${xCenter + rx} ${yCenter} A ${rx} ${ry} 0 1 0 ${xCenter - rx} ${yCenter} Z`;
    }
    const x1 = xCenter + rx * Math.cos(startA);
    const y1 = yCenter + ry * Math.sin(startA);
    const x2 = xCenter + rx * Math.cos(endA);
    const y2 = yCenter + ry * Math.sin(endA);
    const largeArc = endA - startA > Math.PI ? 1 : 0;
    return `M ${xCenter} ${yCenter} L ${x1} ${y1} A ${rx} ${ry} 0 ${largeArc} 1 ${x2} ${y2} Z`;
  };

  const buildWallPath = (seg: ArcSegment, ox: number, oy: number) => {
    const xCenter = cx + ox;
    const yCenter = cy + oy;
    const x1 = xCenter + rx * Math.cos(seg.startAngle);
    const y1 = yCenter + ry * Math.sin(seg.startAngle);
    const x2 = xCenter + rx * Math.cos(seg.endAngle);
    const y2 = yCenter + ry * Math.sin(seg.endAngle);
    const largeArc = seg.endAngle - seg.startAngle > Math.PI ? 1 : 0;
    return `M ${x1} ${y1} A ${rx} ${ry} 0 ${largeArc} 1 ${x2} ${y2} L ${x2} ${y2 + depth} A ${rx} ${ry} 0 ${largeArc} 0 ${x1} ${y1 + depth} Z`;
  };

  return (
    <div
      ref={containerRef}
      className={isWide ? 'grid grid-cols-5 gap-3 items-center' : 'flex flex-col gap-2.5'}
    >
      <div className={isWide ? 'col-span-3 flex flex-col items-center' : 'flex flex-col items-center'}>
        <svg
          viewBox="0 0 320 192"
          className={`w-full ${compact ? 'max-w-[215px]' : 'max-w-[300px]'} h-auto select-none`}
          role="img"
          aria-label="Gráfico circular en 3D"
        >
          <ellipse
            cx={cx}
            cy={cy + depth + 5}
            rx={rx + 3}
            ry={ry + 3}
            fill="rgba(9, 9, 11, 0.6)"
          />

          {computed.frontWalls.map((seg, wIdx) => {
            const topItem = computed.tops.find((t) => t.index === seg.sliceIndex);
            const { ox, oy } = getOffset(seg.sliceIndex, topItem?.midAngle ?? seg.midAngle);
            return (
              <path
                key={`wall_${seg.sliceIndex}_${wIdx}`}
                d={buildWallPath(seg, ox, oy)}
                fill={seg.sideColor}
                stroke="#09090B"
                strokeWidth={0.7}
                onMouseEnter={() => setHoveredIdx(seg.sliceIndex)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer transition-opacity duration-150"
                style={{
                  opacity: hoveredIdx !== null && hoveredIdx !== seg.sliceIndex ? 0.68 : 1,
                }}
              />
            );
          })}

          {computed.tops.map((t) => {
            const { ox, oy } = getOffset(t.index, t.midAngle);
            return (
              <path
                key={`top_${t.index}`}
                d={buildTopPath(t.startAngle, t.endAngle, ox, oy, t.isFullCircle)}
                fill={t.slice.topColor}
                stroke="#09090B"
                strokeWidth={1.1}
                onMouseEnter={() => setHoveredIdx(t.index)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer transition-opacity duration-150"
                style={{
                  opacity: hoveredIdx !== null && hoveredIdx !== t.index ? 0.72 : 1,
                }}
              />
            );
          })}

          {/* Percentage labels inside each slice */}
          {computed.tops.map((t) => {
            if (t.pct < 4) return null;
            const { ox, oy } = getOffset(t.index, t.midAngle);
            const rFactor = t.isFullCircle ? 0 : t.pct < 10 ? 0.7 : 0.6;
            const lx = cx + ox + rx * rFactor * Math.cos(t.midAngle);
            const ly = cy + oy + ry * rFactor * Math.sin(t.midAngle);
            const textColor = isLightHexColor(t.slice.topColor) ? '#09090B' : '#FFFFFF';
            const labelStr = t.pct >= 10 ? `${t.pct.toFixed(0)}%` : `${t.pct.toFixed(1).replace('.', ',')}%`;

            return (
              <text
                key={`pct_${t.index}`}
                x={lx}
                y={ly + 3.5}
                textAnchor="middle"
                fill={textColor}
                fontSize={t.pct < 10 ? '9.5' : '11'}
                fontWeight={700}
                className="pointer-events-none select-none"
                style={{
                  opacity: hoveredIdx !== null && hoveredIdx !== t.index ? 0.75 : 1,
                }}
              >
                {labelStr}
              </text>
            );
          })}
        </svg>

        <div className="w-full px-3 py-1 rounded-lg bg-black/60 border border-zinc-800/80 text-xs flex items-center justify-between gap-2">
          {hoveredIdx !== null && computed.tops[hoveredIdx] ? (
            <>
              <span className="font-medium text-white truncate">
                {computed.tops[hoveredIdx].slice.label}
              </span>
              <span className="font-oswald text-sm text-white shrink-0">
                {formatTon(computed.tops[hoveredIdx].slice.value, 1)} {unit} ·{' '}
                {formatPct(computed.tops[hoveredIdx].pct, 1)}
              </span>
            </>
          ) : (
            <>
              <span className="text-zinc-400">Total analizado</span>
              <span className="font-oswald text-sm text-white">
                {formatTon(total, 1)} {unit}
              </span>
            </>
          )}
        </div>
      </div>

      <div className={isWide ? 'col-span-2 space-y-1.5 text-xs' : 'space-y-1.5 text-xs'}>
        {computed.tops.map((t) => {
          const isHovered = hoveredIdx === t.index;
          return (
            <div
              key={t.slice.label}
              onMouseEnter={() => setHoveredIdx(t.index)}
              onMouseLeave={() => setHoveredIdx(null)}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                isHovered
                  ? 'bg-zinc-800/80 border-zinc-500'
                  : 'bg-zinc-900/70 border-zinc-800/80'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/20"
                  style={{ backgroundColor: t.slice.topColor }}
                />
                <span className="text-zinc-200 truncate font-medium">{t.slice.label}</span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-oswald text-sm text-white block leading-none">
                  {formatTon(t.slice.value, 0)}
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {formatPct(t.pct, 1)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
