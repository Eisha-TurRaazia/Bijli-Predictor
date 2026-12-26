import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  RotateCcw,
  Square,
  Thermometer,
} from 'lucide-react';
import {
  DEFAULT_YEAR_TEMPS,
  FIELD_LIMITS,
  MONTH_NAMES,
  MONTH_SHORT,
  USER_OFFLINE_MESSAGE,
  formatRs,
  type ApiSettings,
  type PredictionPayload,
  type YearMonthResult,
} from '../types';
import { predictElectricity, runWithConcurrency } from '../utils/api';

interface MyYearTabProps {
  basePayload: PredictionPayload;
  settings: ApiSettings;
  theme: 'light' | 'dark';
}

export function MyYearTab({ basePayload, settings, theme }: MyYearTabProps) {
  const [monthlyTemps, setMonthlyTemps] = useState<number[]>(() => [...DEFAULT_YEAR_TEMPS]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [results, setResults] = useState<YearMonthResult[]>([]);
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleRun = async () => {
    if (running) return;
    setError(null);
    setDoneCount(0);

    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);

    let completed = 0;
    const tasks = monthlyTemps.map((temp, idx) => async () => {
      const month = idx + 1;
      const safeTemp = Number.isFinite(temp)
        ? Math.min(FIELD_LIMITS.avg_temp_c.max, Math.max(FIELD_LIMITS.avg_temp_c.min, temp))
        : DEFAULT_YEAR_TEMPS[idx];
      const res = await predictElectricity(
        settings.apiUrl,
        settings.apiKey,
        {
          ...basePayload,
          month,
          avg_temp_c: safeTemp,
        },
        controller.signal,
      );
      completed += 1;
      setDoneCount(completed);
      return {
        month,
        avg_temp_c: safeTemp,
        predicted_kwh: res.predicted_kwh,
        estimated_cost: res.estimated_cost,
      } satisfies YearMonthResult;
    });

    try {
      const list = await runWithConcurrency(tasks, 4, controller.signal);
      setResults(list.sort((a, b) => a.month - b.month));
    } catch {
      if (!controller.signal.aborted) {
        setError(USER_OFFLINE_MESSAGE);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const summary = useMemo(() => {
    if (results.length === 0) return null;
    const totalUnits = results.reduce((sum, r) => sum + r.predicted_kwh, 0);
    const highest = results.reduce((max, r) => (r.predicted_kwh > max.predicted_kwh ? r : max));
    const lowest = results.reduce((min, r) => (r.predicted_kwh < min.predicted_kwh ? r : min));
    const hasCosts = results.every((r) => r.estimated_cost !== null);
    const totalCost = hasCosts
      ? results.reduce((sum, r) => sum + (r.estimated_cost ?? 0), 0)
      : null;
    return { totalUnits, highest, lowest, totalCost };
  }, [results]);

  const chartData = useMemo(
    () =>
      results.map((r) => ({
        ...r,
        label: MONTH_SHORT[r.month - 1],
      })),
    [results],
  );

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#203036' : '#E3EAE6';
  const barDefault = theme === 'dark' ? '#14B8A6' : '#0F766E';
  const barHighest = theme === 'dark' ? '#FBBF24' : '#D97706';
  const barLowest = theme === 'dark' ? '#38BDF8' : '#0284C7';

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2 sm:py-6 panel-enter">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
            My year at a glance
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300">
            See which months use the most electricity for your home.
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
            <span>Show my year</span>
          </button>
        )}
      </div>

      {/* Progress */}
      {running && (
        <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-5 py-4 space-y-2.5">
          <div className="flex items-center justify-between text-base text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-2.5 font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
              Checking January through December...
            </span>
            <span className="font-mono text-sm tabular-nums text-slate-500">
              {doneCount} / 12
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E3EAE6] dark:bg-[#223138]">
            <div
              className="h-full rounded-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-150"
              style={{ width: `${Math.round((doneCount / 12) * 100)}%` }}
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

      {/* Summary cards */}
      {summary && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 space-y-1">
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Whole year total
            </p>
            <p className="font-mono text-3xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
              ~{Math.round(summary.totalUnits).toLocaleString('en-US')}
              <span className="ml-1.5 text-base font-normal text-slate-500">units</span>
            </p>
            {summary.totalCost !== null && (
              <p className="text-sm font-mono tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                {formatRs(summary.totalCost)} rough total
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 space-y-1">
            <p className="text-sm font-medium text-amber-700 dark:text-amber-300">
              Highest month
            </p>
            <p className="font-mono text-3xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
              ~{Math.round(summary.highest.predicted_kwh)}
              <span className="ml-1.5 text-base font-normal text-slate-500">units</span>
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {MONTH_NAMES[summary.highest.month - 1]}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 space-y-1">
            <p className="text-sm font-medium text-sky-700 dark:text-sky-300">
              Lowest month
            </p>
            <p className="font-mono text-3xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
              ~{Math.round(summary.lowest.predicted_kwh)}
              <span className="ml-1.5 text-base font-normal text-slate-500">units</span>
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {MONTH_NAMES[summary.lowest.month - 1]}
            </p>
          </div>
        </section>
      )}

      {/* Bar chart */}
      <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 sm:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-[#111C1B] dark:text-[#F1F5F4]">
            Units each month
          </h2>
          {summary && (
            <div className="flex items-center gap-4 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs" style={{ backgroundColor: barHighest }} />
                Highest
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs" style={{ backgroundColor: barLowest }} />
                Lowest
              </span>
            </div>
          )}
        </div>

        {chartData.length === 0 ? (
          <div className="flex h-[300px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#DCE5E0] dark:border-[#263840] px-6 text-center">
            <p className="text-lg font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              No year chart yet
            </p>
            <p className="mt-1.5 max-w-md text-base text-slate-500 dark:text-slate-400">
              Tap <span className="font-semibold text-[#111C1B] dark:text-[#F1F5F4]">Show my year</span> to see all 12 months side by side using your current home answers.
            </p>
          </div>
        ) : (
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  stroke={axisColor}
                  tick={{ fill: axisColor, fontSize: 13 }}
                  tickLine={false}
                  axisLine={{ stroke: gridColor }}
                />
                <YAxis
                  stroke={axisColor}
                  tick={{ fill: axisColor, fontSize: 13 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Math.round(v)}`}
                />
                <Tooltip
                  cursor={{ fill: theme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)' }}
                  contentStyle={{
                    backgroundColor: theme === 'dark' ? '#121D21' : '#FFFFFF',
                    borderColor: theme === 'dark' ? '#263840' : '#DCE5E0',
                    borderRadius: '14px',
                    fontSize: '14px',
                    color: theme === 'dark' ? '#F1F5F4' : '#111C1B',
                  }}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as YearMonthResult | undefined;
                    return row ? MONTH_NAMES[row.month - 1] : '';
                  }}
                  formatter={(value: unknown) => [
                    typeof value === 'number' ? `About ${Math.round(value)} units` : '—',
                    'Estimate',
                  ]}
                />
                <Bar dataKey="predicted_kwh" radius={[8, 8, 0, 0]} maxBarSize={44}>
                  {chartData.map((entry) => {
                    const fill =
                      summary && entry.month === summary.highest.month
                        ? barHighest
                        : summary && entry.month === summary.lowest.month
                          ? barLowest
                          : barDefault;
                    return <Cell key={entry.month} fill={fill} />;
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {summary && summary.totalCost !== null && (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            Cost numbers are simple estimates, not the actual bill.
          </p>
        )}
      </section>

      {/* Advanced: change monthly temperatures */}
      <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-4 text-left text-base font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B282E] transition-colors"
        >
          <span className="inline-flex items-center gap-2">
            <Thermometer className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span>Advanced: adjust monthly weather</span>
          </span>
          {advancedOpen ? (
            <ChevronUp className="h-5 w-5 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-5 w-5 text-slate-400" aria-hidden="true" />
          )}
        </button>

        {advancedOpen && (
          <div className="border-t border-[#E3EAE6] dark:border-[#24343B] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Typical temperatures (°C) are filled in for you. Change them for your city if needed.
              </p>
              <button
                type="button"
                onClick={() => setMonthlyTemps([...DEFAULT_YEAR_TEMPS])}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset defaults</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {monthlyTemps.map((t, idx) => (
                <div key={MONTH_SHORT[idx]} className="space-y-1">
                  <label
                    htmlFor={`my-year-temp-${idx}`}
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    {MONTH_SHORT[idx]}
                  </label>
                  <input
                    id={`my-year-temp-${idx}`}
                    type="number"
                    min={FIELD_LIMITS.avg_temp_c.min}
                    max={FIELD_LIMITS.avg_temp_c.max}
                    step={1}
                    value={Number.isNaN(t) ? '' : t}
                    onChange={(e) => {
                      const val = e.target.value === '' ? Number.NaN : Number(e.target.value);
                      setMonthlyTemps((prev) => {
                        const next = [...prev];
                        next[idx] = val;
                        return next;
                      });
                    }}
                    className="h-10 w-full rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-2.5 font-mono text-sm tabular-nums text-[#111C1B] dark:text-[#F1F5F4]"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
