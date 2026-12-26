import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, Play, Square } from 'lucide-react';
import {
  USER_OFFLINE_MESSAGE,
  formatRs,
  type ApiSettings,
  type PredictionPayload,
  type WhatIfPoint,
} from '../types';
import { predictElectricity, runWithConcurrency } from '../utils/api';

interface SaveMoneyTabProps {
  basePayload: PredictionPayload;
  settings: ApiSettings;
  theme: 'light' | 'dark';
}

export function SaveMoneyTab({ basePayload, settings, theme }: SaveMoneyTabProps) {
  const [acCount, setAcCount] = useState<number>(
    basePayload.ac_units > 0 ? basePayload.ac_units : 1,
  );
  const [points, setPoints] = useState<WhatIfPoint[]>([]);
  const [selectedHours, setSelectedHours] = useState<number>(
    basePayload.ac_hours_per_day > 0 ? basePayload.ac_hours_per_day : 8,
  );
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const effectiveAcUnits = basePayload.ac_units > 0 ? basePayload.ac_units : acCount;
  const hoursList = useMemo(() => [0, 2, 4, 6, 8, 10, 12, 14, 16], []);

  const handleRun = async () => {
    if (running) return;
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;

    const total = hoursList.length * 2;
    setProgress({ done: 0, total });
    setRunning(true);

    const map = new Map<number, WhatIfPoint>();
    for (const h of hoursList) {
      map.set(h, {
        ac_hours: h,
        inverter_kwh: null,
        non_inverter_kwh: null,
        inverter_cost: null,
        non_inverter_cost: null,
      });
    }

    let completed = 0;
    const tasks = hoursList.flatMap((h) => [
      async () => {
        const res = await predictElectricity(
          settings.apiUrl,
          settings.apiKey,
          {
            ...basePayload,
            ac_units: effectiveAcUnits,
            inverter_ac: 1,
            ac_hours_per_day: h,
          },
          controller.signal,
        );
        const row = map.get(h)!;
        row.inverter_kwh = res.predicted_kwh;
        row.inverter_cost = res.estimated_cost;
        completed += 1;
        setProgress({ done: completed, total });
      },
      async () => {
        const res = await predictElectricity(
          settings.apiUrl,
          settings.apiKey,
          {
            ...basePayload,
            ac_units: effectiveAcUnits,
            inverter_ac: 0,
            ac_hours_per_day: h,
          },
          controller.signal,
        );
        const row = map.get(h)!;
        row.non_inverter_kwh = res.predicted_kwh;
        row.non_inverter_cost = res.estimated_cost;
        completed += 1;
        setProgress({ done: completed, total });
      },
    ]);

    try {
      await runWithConcurrency(tasks, 4, controller.signal);
      const sorted = hoursList.map((h) => map.get(h)!);
      setPoints(sorted);
      const closest = sorted.reduce((prev, curr) =>
        Math.abs(curr.ac_hours - basePayload.ac_hours_per_day) <
        Math.abs(prev.ac_hours - basePayload.ac_hours_per_day)
          ? curr
          : prev,
      );
      if (closest) setSelectedHours(closest.ac_hours);
    } catch {
      if (!controller.signal.aborted) {
        setError(USER_OFFLINE_MESSAGE);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const selectedPoint = useMemo(() => {
    if (points.length === 0) return null;
    return points.reduce((prev, curr) =>
      Math.abs(curr.ac_hours - selectedHours) < Math.abs(prev.ac_hours - selectedHours)
        ? curr
        : prev,
    );
  }, [points, selectedHours]);

  const diff = useMemo(() => {
    if (
      !selectedPoint ||
      selectedPoint.inverter_kwh === null ||
      selectedPoint.non_inverter_kwh === null
    ) {
      return null;
    }
    const savedUnits = selectedPoint.non_inverter_kwh - selectedPoint.inverter_kwh;
    const savedCost =
      selectedPoint.non_inverter_cost !== null && selectedPoint.inverter_cost !== null
        ? selectedPoint.non_inverter_cost - selectedPoint.inverter_cost
        : null;
    return { savedUnits, savedCost };
  }, [selectedPoint]);

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#203036' : '#E3EAE6';
  const inverterColor = theme === 'dark' ? '#2DD4BF' : '#0F766E';
  const regularColor = theme === 'dark' ? '#FBBF24' : '#D97706';

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2 sm:py-6 panel-enter">
      {/* Heading */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
            Save money on cooling
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300">
            See how much your monthly units change by daily AC hours and inverter vs regular AC.
          </p>
        </div>

        {running ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-6 text-base font-semibold text-rose-800 dark:text-rose-200 whitespace-nowrap shrink-0"
          >
            <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRun}
            className="inline-flex h-13 items-center justify-center gap-2 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-7 text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] active:scale-95 transition-all whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            <span>Compare AC options</span>
          </button>
        )}
      </div>

      {/* AC count selector if main home has 0 ACs */}
      {basePayload.ac_units === 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-base text-slate-700 dark:text-slate-300">
            You picked 0 ACs for your home. Try how many ACs you want to compare:
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                disabled={running}
                onClick={() => setAcCount(n)}
                className={`h-11 w-11 rounded-xl text-base font-bold font-mono tabular-nums transition-all ${
                  acCount === n
                    ? 'bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#042F2E]'
                    : 'border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] text-slate-700 dark:text-slate-200'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Progress */}
      {running && progress.total > 0 && (
        <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-5 py-4 space-y-2.5">
          <div className="flex items-center justify-between text-base text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-2.5 font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
              Checking hours 0 to 16...
            </span>
            <span className="font-mono text-sm tabular-nums text-slate-500">
              {Math.round((progress.done / progress.total) * 100)}%
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E3EAE6] dark:bg-[#223138]">
            <div
              className="h-full rounded-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-150"
              style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-6 py-5 text-base font-medium text-rose-900 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Chart */}
      <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 sm:p-7">
        <div className="mb-5">
          <h2 className="text-lg font-bold text-[#111C1B] dark:text-[#F1F5F4]">
            Monthly units by AC hours per day
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            For {effectiveAcUnits} AC{effectiveAcUnits > 1 ? 's' : ''} · tap any point to compare side by side
          </p>
        </div>

        {points.length === 0 ? (
          <div className="flex h-[300px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#DCE5E0] dark:border-[#263840] px-6 text-center">
            <p className="text-lg font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              Ready to compare
            </p>
            <p className="mt-1.5 max-w-md text-base text-slate-500 dark:text-slate-400">
              Tap <span className="font-semibold text-[#111C1B] dark:text-[#F1F5F4]">Compare AC options</span> to see the difference between inverter and regular ACs from 0 to 16 hours a day.
            </p>
          </div>
        ) : (
          <div className="h-[340px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={points}
                margin={{ top: 10, right: 16, left: 0, bottom: 18 }}
                onClick={(state) => {
                  const lbl = state?.activeLabel;
                  if (typeof lbl === 'number') setSelectedHours(lbl);
                  else if (typeof lbl === 'string' && !Number.isNaN(Number(lbl))) setSelectedHours(Number(lbl));
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="ac_hours"
                  stroke={axisColor}
                  tick={{ fill: axisColor, fontSize: 13 }}
                  tickLine={false}
                  axisLine={{ stroke: gridColor }}
                  label={{
                    value: 'Hours of AC per day',
                    position: 'insideBottom',
                    offset: -10,
                    fill: axisColor,
                    fontSize: 13,
                  }}
                />
                <YAxis
                  stroke={axisColor}
                  tick={{ fill: axisColor, fontSize: 13 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Math.round(v)}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#121D21' : '#FFFFFF',
                    borderColor: theme === 'dark' ? '#263840' : '#DCE5E0',
                    borderRadius: '14px',
                    fontSize: '14px',
                    color: theme === 'dark' ? '#F1F5F4' : '#111C1B',
                  }}
                  labelFormatter={(label) => `${label} hrs a day`}
                  formatter={(value: unknown, name: unknown) => [
                    typeof value === 'number' ? `About ${Math.round(value)} units` : '—',
                    String(name),
                  ]}
                />
                <Legend wrapperStyle={{ paddingTop: '14px', fontSize: '14px' }} />
                {selectedPoint && (
                  <ReferenceLine
                    x={selectedPoint.ac_hours}
                    stroke={theme === 'dark' ? '#475569' : '#94A3B8'}
                    strokeDasharray="4 4"
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="non_inverter_kwh"
                  name="Regular AC"
                  stroke={regularColor}
                  strokeWidth={3}
                  strokeDasharray="6 4"
                  dot={{ r: 4, fill: regularColor }}
                  activeDot={{ r: 7 }}
                />
                <Line
                  type="monotone"
                  dataKey="inverter_kwh"
                  name="Inverter AC"
                  stroke={inverterColor}
                  strokeWidth={3}
                  dot={{ r: 4, fill: inverterColor }}
                  activeDot={{ r: 7 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Side-by-side comparison */}
      {selectedPoint && (
        <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-6 sm:p-7 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-bold text-[#111C1B] dark:text-[#F1F5F4]">
              At {selectedPoint.ac_hours} hours a day
            </h2>
            <select
              aria-label="Choose hours per day"
              value={selectedPoint.ac_hours}
              onChange={(e) => setSelectedHours(Number(e.target.value))}
              className="h-11 rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-3 text-base font-medium text-[#111C1B] dark:text-[#F1F5F4]"
            >
              {points.map((pt) => (
                <option key={pt.ac_hours} value={pt.ac_hours}>
                  {pt.ac_hours} hrs / day
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/25 p-5 space-y-1">
              <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                Regular AC
              </p>
              <p className="font-mono text-3xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
                {selectedPoint.non_inverter_kwh !== null
                  ? Math.round(selectedPoint.non_inverter_kwh)
                  : '—'}
                <span className="ml-1.5 text-base font-normal text-slate-500">units</span>
              </p>
              {selectedPoint.non_inverter_cost !== null && (
                <p className="text-sm font-mono tabular-nums text-amber-800/80 dark:text-amber-300/80">
                  {formatRs(selectedPoint.non_inverter_cost)} / mo
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 p-5 space-y-1">
              <p className="text-sm font-medium text-[#0F766E] dark:text-[#2DD4BF]">
                Inverter AC
              </p>
              <p className="font-mono text-3xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
                {selectedPoint.inverter_kwh !== null
                  ? Math.round(selectedPoint.inverter_kwh)
                  : '—'}
                <span className="ml-1.5 text-base font-normal text-slate-500">units</span>
              </p>
              {selectedPoint.inverter_cost !== null && (
                <p className="text-sm font-mono tabular-nums text-[#0F766E]/90 dark:text-[#2DD4BF]/90">
                  {formatRs(selectedPoint.inverter_cost)} / mo
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 p-5 space-y-1">
              <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">
                {diff && diff.savedUnits >= 0 ? 'Inverter saves' : 'Difference'}
              </p>
              <p className="font-mono text-3xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {diff ? `~${Math.round(Math.abs(diff.savedUnits))}` : '—'}
                <span className="ml-1.5 text-base font-normal text-emerald-700/70 dark:text-emerald-300/70">
                  units
                </span>
              </p>
              {diff && diff.savedCost !== null && (
                <p className="text-sm font-mono tabular-nums text-emerald-800/80 dark:text-emerald-300/80">
                  {formatRs(Math.abs(diff.savedCost))} / mo
                </p>
              )}
            </div>
          </div>

          {selectedPoint.inverter_cost !== null && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Cost figures are simple estimates, not the actual bill.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
