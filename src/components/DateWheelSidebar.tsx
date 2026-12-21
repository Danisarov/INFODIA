import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import {
  MONTH_NAMES_ES,
  MONTH_SHORT_ES,
  type InfodiaReportDoc,
} from '../types/infodia';

interface DateWheelSidebarProps {
  allReports: InfodiaReportDoc[];
  filteredReports: InfodiaReportDoc[];
  activeReport: InfodiaReportDoc | null;
  availableYears: number[];
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  todayIso: string;
  focusToday: boolean;
  onSelectYear: (year: number | 'all') => void;
  onSelectMonth: (month: number | 'all') => void;
  onSelectReport: (reportId: string) => void;
  onSelectToday: () => void;
}

const VERTICAL_TEXT_STYLE: React.CSSProperties = {
  writingMode: 'vertical-rl',
  transform: 'rotate(180deg)',
};

function getRulerTickTextClass(offset: number): string {
  const abs = Math.abs(offset);
  if (abs === 0) return 'text-white font-semibold opacity-100';
  if (abs === 1) return 'text-zinc-100 opacity-85';
  if (abs === 2) return 'text-zinc-300 opacity-65';
  if (abs === 3) return 'text-zinc-400 opacity-45';
  return 'text-zinc-500 opacity-30';
}

function getRulerTickMarkClass(offset: number): string {
  const abs = Math.abs(offset);
  if (abs === 0) return 'w-3 h-[2px] bg-white rounded-full';
  if (abs === 1) return 'w-2 h-px bg-zinc-300/75';
  if (abs === 2) return 'w-1.5 h-px bg-zinc-400/55';
  return 'w-1 h-px bg-zinc-500/35';
}

export const DateWheelSidebar: React.FC<DateWheelSidebarProps> = ({
  allReports,
  filteredReports,
  activeReport,
  availableYears,
  selectedYear,
  selectedMonth,
  todayIso,
  focusToday,
  onSelectYear,
  onSelectMonth,
  onSelectReport,
  onSelectToday,
}) => {
  const dayWheelRef = useRef<HTMLDivElement | null>(null);
  const rulerSlotsRef = useRef<HTMLDivElement | null>(null);
  const monthWheelRef = useRef<HTMLDivElement | null>(null);
  const dayWheelAccumRef = useRef(0);
  const monthWheelAccumRef = useRef(0);
  const [windowRadius, setWindowRadius] = useState(5);

  const yearScopedReports = useMemo(() => {
    if (selectedYear === 'all') return allReports;
    return allReports.filter((r) => r.year === selectedYear);
  }, [allReports, selectedYear]);

  const monthCounts = useMemo(() => {
    const counts = new Array<number>(12).fill(0);
    yearScopedReports.forEach((r) => {
      if (r.month >= 1 && r.month <= 12) {
        counts[r.month - 1] += 1;
      }
    });
    return counts;
  }, [yearScopedReports]);

  const activeIndex = useMemo(() => {
    if (!activeReport || filteredReports.length === 0) return -1;
    const found = filteredReports.findIndex((r) => r.reportId === activeReport.reportId);
    return found >= 0 ? found : 0;
  }, [filteredReports, activeReport]);

  const orderedYearsDesc = useMemo(
    () => availableYears.slice().sort((a, b) => b - a),
    [availableYears]
  );

  // Ordered pool of months for the vertical month wheel
  const monthWheelPool = useMemo<Array<number | 'all'>>(() => {
    const withData = MONTH_SHORT_ES.map((_, idx) => idx + 1).filter(
      (mNum) => monthCounts[mNum - 1] > 0
    );
    const months =
      withData.length > 0 ? withData : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    return ['all', ...months];
  }, [monthCounts]);

  const activeMonthPoolIdx = useMemo(() => {
    const idx = monthWheelPool.indexOf(selectedMonth);
    return idx >= 0 ? idx : 0;
  }, [monthWheelPool, selectedMonth]);

  // Dynamically adapt how many date ticks fill the full height of the ruler
  useEffect(() => {
    const el = rulerSlotsRef.current;
    if (!el) return;

    const measure = () => {
      const h = el.clientHeight;
      if (h <= 0) return;
      const slotHeight = 56;
      const totalSlots = Math.max(5, Math.min(17, Math.floor(h / slotHeight)));
      const oddSlots = totalSlots % 2 === 0 ? totalSlots - 1 : totalSlots;
      setWindowRadius(Math.max(2, Math.floor((oddSlots - 1) / 2)));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Step handlers kept in refs so native non-passive wheel listeners stay fresh
  const stepDayRef = useRef<(delta: number) => void>(() => {});
  stepDayRef.current = (delta: number) => {
    if (filteredReports.length === 0) return;
    const baseIdx = activeIndex >= 0 ? activeIndex : 0;
    const nextIdx = Math.max(0, Math.min(filteredReports.length - 1, baseIdx + delta));
    if (nextIdx !== baseIdx) {
      onSelectReport(filteredReports[nextIdx].reportId);
    }
  };

  const stepMonthRef = useRef<(delta: number) => void>(() => {});
  stepMonthRef.current = (delta: number) => {
    if (monthWheelPool.length <= 1) return;
    const nextIdx = Math.max(
      0,
      Math.min(monthWheelPool.length - 1, activeMonthPoolIdx + delta)
    );
    if (nextIdx !== activeMonthPoolIdx) {
      onSelectMonth(monthWheelPool[nextIdx]);
    }
  };

  // Non-passive wheel listener for Days
  useEffect(() => {
    const el = dayWheelRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (filteredReports.length <= 1) return;
      e.preventDefault();
      e.stopPropagation();

      dayWheelAccumRef.current += e.deltaY;
      if (Math.abs(dayWheelAccumRef.current) >= 24) {
        const direction = dayWheelAccumRef.current > 0 ? 1 : -1;
        dayWheelAccumRef.current = 0;
        stepDayRef.current(direction);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [filteredReports.length]);

  // Non-passive wheel listener for Months
  useEffect(() => {
    const el = monthWheelRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (monthWheelPool.length <= 1) return;
      e.preventDefault();
      e.stopPropagation();

      monthWheelAccumRef.current += e.deltaY;
      if (Math.abs(monthWheelAccumRef.current) >= 32) {
        const direction = monthWheelAccumRef.current > 0 ? 1 : -1;
        monthWheelAccumRef.current = 0;
        stepMonthRef.current(direction);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [monthWheelPool.length]);

  const handleDayKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      stepDayRef.current(1);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      stepDayRef.current(-1);
    }
  };

  // Centered window around activeIndex sized to fill the full vertical ruler height
  const wheelSlots = useMemo(() => {
    if (filteredReports.length === 0) return [];
    const center = activeIndex >= 0 ? activeIndex : 0;
    const slots: Array<{ offset: number; report: InfodiaReportDoc | null; key: string }> = [];
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const idx = center + offset;
      if (idx >= 0 && idx < filteredReports.length) {
        slots.push({ offset, report: filteredReports[idx], key: filteredReports[idx].reportId });
      } else {
        slots.push({ offset, report: null, key: `empty_${offset}` });
      }
    }
    return slots;
  }, [filteredReports, activeIndex, windowRadius]);

  // Visible 3-slot vertical month wheel
  const monthSlots = useMemo(() => {
    return [-1, 0, 1].map((offset) => {
      const idx = activeMonthPoolIdx + offset;
      const value = idx >= 0 && idx < monthWheelPool.length ? monthWheelPool[idx] : null;
      return { offset, value, key: `m_${offset}_${String(value)}` };
    });
  }, [activeMonthPoolIdx, monthWheelPool]);

  const sliderMax = Math.max(0, filteredReports.length - 1);
  const sliderValue = activeIndex >= 0 ? sliderMax - activeIndex : 0;
  const progressPct = sliderMax > 0 ? (activeIndex / sliderMax) * 100 : 0;
  const isDefaultToday = focusToday && selectedYear === 'all' && selectedMonth === 'all';

  return (
    <>
      {/* Mobile / Tablet Compact Horizontal Date Strip */}
      <div className="no-print lg:hidden mb-4 bg-zinc-950/50 backdrop-blur-md border border-zinc-700/50 rounded-xl px-3 py-2.5 space-y-2 w-full">
        <div className="flex items-center justify-between gap-2 text-xs">
          {activeReport ? (
            <span className="font-mono tabular-nums font-medium text-white">
              {String(activeReport.day).padStart(2, '0')} {MONTH_SHORT_ES[activeReport.month - 1]}{' '}
              {activeReport.year}
            </span>
          ) : (
            <span className="text-zinc-400">—</span>
          )}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSelectToday}
              className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                isDefaultToday
                  ? 'bg-zinc-700/90 border-zinc-500 text-white'
                  : 'bg-zinc-900/75 border-zinc-700/75 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              Hoy
            </button>
            <select
              aria-label="Año"
              value={selectedYear}
              onChange={(e) => {
                const v = e.target.value;
                onSelectYear(v === 'all' ? 'all' : Number(v));
              }}
              className="px-2 py-1 text-[11px] bg-zinc-900/80 border border-zinc-700/75 rounded-md text-zinc-100"
            >
              <option value="all">Años</option>
              {orderedYearsDesc.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select
              aria-label="Mes"
              value={selectedMonth}
              onChange={(e) => {
                const v = e.target.value;
                onSelectMonth(v === 'all' ? 'all' : Number(v));
              }}
              className="px-2 py-1 text-[11px] bg-zinc-900/80 border border-zinc-700/75 rounded-md text-zinc-100"
            >
              <option value="all">Meses</option>
              {MONTH_NAMES_ES.map((mName, idx) => (
                <option key={mName} value={idx + 1}>
                  {MONTH_SHORT_ES[idx]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredReports.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={activeIndex >= filteredReports.length - 1}
              onClick={() => stepDayRef.current(1)}
              aria-label="Día anterior"
              className="p-1.5 bg-zinc-900/80 border border-zinc-700/75 rounded-md text-zinc-200 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              aria-label="Deslizador de fechas"
              min={0}
              max={sliderMax}
              value={sliderValue}
              disabled={filteredReports.length <= 1}
              onChange={(e) => {
                const nextIdx = sliderMax - Number(e.target.value);
                const next = filteredReports[nextIdx];
                if (next) onSelectReport(next.reportId);
              }}
              className="w-full accent-zinc-200 h-1 bg-zinc-800 rounded-lg cursor-pointer"
            />
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => stepDayRef.current(-1)}
              aria-label="Día siguiente"
              className="p-1.5 bg-zinc-900/80 border border-zinc-700/75 rounded-md text-zinc-200 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Desktop Full-Height Translucent Vertical Date Ruler (Non-collapsible, All Vertical Text) */}
      <aside
        aria-label="Regla vertical de fechas y meses"
        className="no-print hidden lg:flex flex-col items-center sticky top-3 h-[calc(100vh-1.5rem)] w-[48px] xl:w-[54px] shrink-0 bg-zinc-950/25 hover:bg-zinc-950/40 transition-colors backdrop-blur-sm border border-zinc-700/35 rounded-xl py-2.5 px-1 select-none"
      >
        {/* Hoy Button (Vertical) */}
        <button
          type="button"
          onClick={onSelectToday}
          title={`Volver a hoy (${todayIso})`}
          className={`w-full py-2 flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
            isDefaultToday
              ? 'bg-zinc-800/70 border-zinc-500/60 text-white'
              : 'bg-transparent border-transparent text-zinc-400 hover:text-white hover:bg-zinc-900/40'
          }`}
        >
          <span
            className="text-[10px] uppercase tracking-[0.16em] font-medium leading-none"
            style={VERTICAL_TEXT_STYLE}
          >
            Hoy
          </span>
        </button>

        <div className="w-5 border-t border-zinc-700/45 my-2 shrink-0" />

        {/* Year Selector (All Vertical) */}
        <div className="w-full flex flex-col items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSelectYear('all')}
            title="Todos los años"
            className={`w-full py-1.5 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
              selectedYear === 'all'
                ? 'bg-zinc-800/65 text-white border border-zinc-600/50'
                : 'text-zinc-500 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <span
              className="text-[9px] uppercase tracking-[0.14em] leading-none"
              style={VERTICAL_TEXT_STYLE}
            >
              Todo
            </span>
          </button>
          {orderedYearsDesc.slice(0, 3).map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => onSelectYear(yr)}
              title={`Año ${yr}`}
              className={`w-full py-1.5 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                selectedYear === yr
                  ? 'bg-zinc-800/65 text-white border border-zinc-600/50 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <span
                className="font-mono tabular-nums text-[10px] tracking-[0.1em] leading-none"
                style={VERTICAL_TEXT_STYLE}
              >
                {yr}
              </span>
            </button>
          ))}
        </div>

        <div className="w-5 border-t border-zinc-700/45 my-2 shrink-0" />

        {/* Vertical Month Wheel (All Vertical) */}
        <div
          ref={monthWheelRef}
          className="w-full flex flex-col items-center gap-0.5 shrink-0"
          title="Gira la rueda del mouse aquí para cambiar de mes"
        >
          <button
            type="button"
            disabled={activeMonthPoolIdx <= 0}
            onClick={() => stepMonthRef.current(-1)}
            aria-label="Mes anterior"
            className="w-full py-0.5 flex justify-center text-zinc-500 hover:text-white disabled:opacity-20 cursor-pointer"
          >
            <ChevronUp className="w-3 h-3" />
          </button>

          {monthSlots.map((slot) => {
            if (slot.value === null) {
              return <div key={slot.key} className="h-8" />;
            }
            const isCenter = slot.offset === 0;
            const label =
              slot.value === 'all' ? 'Mes' : MONTH_SHORT_ES[slot.value - 1];
            return (
              <button
                key={slot.key}
                type="button"
                onClick={() => onSelectMonth(slot.value!)}
                title={
                  slot.value === 'all'
                    ? 'Todos los meses'
                    : MONTH_NAMES_ES[slot.value - 1]
                }
                className={`w-full h-8 flex items-center justify-center rounded-md transition-colors cursor-pointer ${
                  isCenter
                    ? 'bg-zinc-800/65 border border-zinc-600/50 text-white'
                    : 'text-zinc-500 hover:text-zinc-200 border border-transparent'
                }`}
              >
                <span
                  className="text-[10px] uppercase tracking-[0.12em] leading-none"
                  style={VERTICAL_TEXT_STYLE}
                >
                  {label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={activeMonthPoolIdx >= monthWheelPool.length - 1}
            onClick={() => stepMonthRef.current(1)}
            aria-label="Mes siguiente"
            className="w-full py-0.5 flex justify-center text-zinc-500 hover:text-white disabled:opacity-20 cursor-pointer"
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>

        <div className="w-5 border-t border-zinc-700/45 my-2 shrink-0" />

        {/* Full-Height Vertical Day Ruler (All Vertical Date Labels + Ruler Ticks) */}
        <div
          ref={dayWheelRef}
          tabIndex={0}
          onKeyDown={handleDayKeyDown}
          className="flex-1 min-h-0 w-full flex flex-col items-center gap-1 outline-none focus-visible:ring-1 focus-visible:ring-zinc-500/70 rounded-lg"
          title="Gira la rueda del mouse aquí para cambiar de fecha"
        >
          {filteredReports.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-zinc-500 text-xs">—</div>
          ) : (
            <>
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => stepDayRef.current(-1)}
                aria-label="Fecha más reciente"
                className="w-full py-0.5 flex justify-center text-zinc-400 hover:text-white disabled:opacity-20 cursor-pointer shrink-0"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>

              <div
                ref={rulerSlotsRef}
                className="flex-1 min-h-0 w-full flex items-stretch gap-0.5 overflow-hidden"
              >
                {/* Distributed Vertical Date Ticks */}
                <div className="flex-1 flex flex-col justify-between items-center min-w-0 py-1">
                  {wheelSlots.map((slot) => {
                    if (!slot.report) {
                      return <div key={slot.key} className="flex-1 w-full" />;
                    }

                    const r = slot.report;
                    const isCurrent = slot.offset === 0;
                    const label = `${String(r.day).padStart(2, '0')} ${MONTH_SHORT_ES[r.month - 1]}`;

                    return (
                      <button
                        key={slot.key}
                        type="button"
                        onClick={() => onSelectReport(r.reportId)}
                        title={`${String(r.day).padStart(2, '0')} ${MONTH_NAMES_ES[r.month - 1]} ${r.year}`}
                        className={`flex-1 w-full min-h-[46px] max-h-[68px] flex items-center justify-end gap-1 pr-0.5 rounded transition-all duration-150 cursor-pointer ${
                          isCurrent
                            ? 'bg-zinc-800/55 border border-zinc-500/50'
                            : 'border border-transparent hover:bg-zinc-900/35'
                        }`}
                      >
                        <span
                          className={`font-mono tabular-nums text-[10px] tracking-[0.08em] uppercase leading-none whitespace-nowrap transition-opacity ${getRulerTickTextClass(
                            slot.offset
                          )}`}
                          style={VERTICAL_TEXT_STYLE}
                        >
                          {label}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`shrink-0 ${getRulerTickMarkClass(slot.offset)}`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Full-Height Hairline Ruler Progress Track */}
                {filteredReports.length > 1 && (
                  <div
                    className="w-[2px] rounded-full bg-zinc-700/40 relative my-2 shrink-0"
                    aria-hidden="true"
                  >
                    <div
                      className="w-[2px] h-5 rounded-full bg-zinc-200/90 absolute left-0 transition-[top] duration-150"
                      style={{
                        top: `calc(${progressPct}% - ${(progressPct / 100) * 20}px)`,
                      }}
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={activeIndex >= filteredReports.length - 1}
                onClick={() => stepDayRef.current(1)}
                aria-label="Fecha anterior"
                className="w-full py-0.5 flex justify-center text-zinc-400 hover:text-white disabled:opacity-20 cursor-pointer shrink-0"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Bottom Vertical Footer Label */}
        <div className="pt-2 mt-1 border-t border-zinc-700/45 w-full flex justify-center shrink-0">
          <span
            className="text-[9px] uppercase tracking-[0.2em] text-zinc-400/80 font-mono tabular-nums leading-none"
            style={VERTICAL_TEXT_STYLE}
          >
            {activeReport ? activeReport.year : 'Fechas'}
          </span>
        </div>
      </aside>
    </>
  );
};
