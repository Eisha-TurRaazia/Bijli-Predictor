import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  MONTH_NAMES,
  MONTH_SHORT,
  formatKwh,
  type ExplorerMapping,
  type ExplorerRow,
} from '../types';
import { detectExplorerMapping, parseCsvText } from '../utils/csv';

interface DataExplorerTabProps {
  theme: 'light' | 'dark';
}

const PAGE_SIZE = 20;

export function DataExplorerTab({ theme }: DataExplorerTabProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<ExplorerRow[]>([]);
  const [mapping, setMapping] = useState<ExplorerMapping | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [householdFilter, setHouseholdFilter] = useState<string>('all');
  const [acUnitsFilter, setAcUnitsFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const processFile = (file: File) => {
    setParseError(null);
    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv')) {
      setParseError('Please upload a .csv file (for example, electricity_consumption.csv).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const parsed = parseCsvText(text);
        if (parsed.headers.length === 0 || parsed.rows.length === 0) {
          setParseError('The CSV file appears empty or contains no data rows.');
          return;
        }
        const detected = detectExplorerMapping(parsed.headers);
        setFileName(file.name);
        setHeaders(parsed.headers);
        setRows(parsed.rows);
        setMapping(detected);
        setMonthFilter('all');
        setHouseholdFilter('all');
        setAcUnitsFilter('all');
        setPage(1);
      } catch {
        setParseError('Failed to parse the CSV file. Check formatting and encoding.');
      }
    };
    reader.onerror = () => {
      setParseError('Unable to read the selected file.');
    };
    reader.readAsText(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const clearDataset = () => {
    setFileName(null);
    setHeaders([]);
    setRows([]);
    setMapping(null);
    setParseError(null);
    setMonthFilter('all');
    setHouseholdFilter('all');
    setAcUnitsFilter('all');
    setPage(1);
  };

  const uniqueOptions = useMemo(() => {
    const getUniqueSorted = (col: string | null): number[] => {
      if (!col) return [];
      const set = new Set<number>();
      for (const r of rows) {
        const v = r[col];
        if (typeof v === 'number' && Number.isFinite(v)) set.add(v);
      }
      return Array.from(set).sort((a, b) => a - b);
    };
    return {
      months: getUniqueSorted(mapping?.month ?? null),
      households: getUniqueSorted(mapping?.household_size ?? null),
      acUnits: getUniqueSorted(mapping?.ac_units ?? null),
    };
  }, [rows, mapping]);

  const filteredRows = useMemo(() => {
    if (!mapping) return [];
    return rows.filter((r) => {
      if (monthFilter !== 'all' && mapping.month) {
        if (String(r[mapping.month]) !== monthFilter) return false;
      }
      if (householdFilter !== 'all' && mapping.household_size) {
        if (String(r[mapping.household_size]) !== householdFilter) return false;
      }
      if (acUnitsFilter !== 'all' && mapping.ac_units) {
        if (String(r[mapping.ac_units]) !== acUnitsFilter) return false;
      }
      return true;
    });
  }, [rows, mapping, monthFilter, householdFilter, acUnitsFilter]);

  const stats = useMemo(() => {
    const kwhCol = mapping?.kwh;
    if (!kwhCol || filteredRows.length === 0) return null;
    const nums = filteredRows
      .map((r) => r[kwhCol])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      .sort((a, b) => a - b);
    if (nums.length === 0) return null;
    const sum = nums.reduce((a, b) => a + b, 0);
    const mid = Math.floor(nums.length / 2);
    const median = nums.length % 2 === 0 ? (nums[mid - 1] + nums[mid]) / 2 : nums[mid];
    return {
      count: nums.length,
      mean: sum / nums.length,
      median,
      min: nums[0],
      max: nums[nums.length - 1],
    };
  }, [filteredRows, mapping]);

  const monthlyAvgData = useMemo(() => {
    const mCol = mapping?.month;
    const kCol = mapping?.kwh;
    if (!mCol || !kCol) return [];
    const buckets = new Map<number, { sum: number; count: number }>();
    for (const r of filteredRows) {
      const m = r[mCol];
      const k = r[kCol];
      if (typeof m === 'number' && typeof k === 'number' && m >= 1 && m <= 12) {
        const b = buckets.get(m) ?? { sum: 0, count: 0 };
        b.sum += k;
        b.count += 1;
        buckets.set(m, b);
      }
    }
    return Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([month, { sum, count }]) => ({
        month,
        label: MONTH_SHORT[month - 1] ?? `M${month}`,
        avgKwh: sum / count,
        count,
      }));
  }, [filteredRows, mapping]);

  const acBreakdownData = useMemo(() => {
    const acCol = mapping?.ac_units;
    const kCol = mapping?.kwh;
    const invCol = mapping?.inverter_ac;
    if (!acCol || !kCol) return [];

    const buckets = new Map<
      number,
      { allSum: number; allCount: number; invSum: number; invCount: number; nonSum: number; nonCount: number }
    >();
    for (const r of filteredRows) {
      const ac = r[acCol];
      const k = r[kCol];
      if (typeof ac !== 'number' || typeof k !== 'number') continue;
      const b = buckets.get(ac) ?? {
        allSum: 0,
        allCount: 0,
        invSum: 0,
        invCount: 0,
        nonSum: 0,
        nonCount: 0,
      };
      b.allSum += k;
      b.allCount += 1;
      if (invCol) {
        const inv = r[invCol];
        if (inv === 1 || inv === '1' || String(inv).toLowerCase() === 'true') {
          b.invSum += k;
          b.invCount += 1;
        } else if (inv === 0 || inv === '0' || String(inv).toLowerCase() === 'false') {
          b.nonSum += k;
          b.nonCount += 1;
        }
      }
      buckets.set(ac, b);
    }

    return Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([acUnits, b]) => ({
        label: `${acUnits} AC`,
        avgKwh: b.allCount > 0 ? b.allSum / b.allCount : null,
        inverterAvg: b.invCount > 0 ? b.invSum / b.invCount : null,
        nonInverterAvg: b.nonCount > 0 ? b.nonSum / b.nonCount : null,
      }));
  }, [filteredRows, mapping]);

  const scatterData = useMemo(() => {
    const tCol = mapping?.avg_temp_c;
    const kCol = mapping?.kwh;
    if (!tCol || !kCol) return { points: [], sampled: false };

    const allPoints: Array<{ temp: number; kwh: number }> = [];
    for (const r of filteredRows) {
      const t = r[tCol];
      const k = r[kCol];
      if (typeof t === 'number' && typeof k === 'number' && Number.isFinite(t) && Number.isFinite(k)) {
        allPoints.push({ temp: t, kwh: k });
      }
    }

    const maxPts = 800;
    if (allPoints.length <= maxPts) {
      return { points: allPoints, sampled: false };
    }
    const stride = allPoints.length / maxPts;
    const sampledPoints: Array<{ temp: number; kwh: number }> = [];
    for (let i = 0; i < maxPts; i++) {
      sampledPoints.push(allPoints[Math.floor(i * stride)]);
    }
    return { points: sampledPoints, sampled: true };
  }, [filteredRows, mapping]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () => filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredRows, safePage],
  );

  const hasFilters = monthFilter !== 'all' || householdFilter !== 'all' || acUnitsFilter !== 'all';
  const resetFilters = () => {
    setMonthFilter('all');
    setHouseholdFilter('all');
    setAcUnitsFilter('all');
    setPage(1);
  };

  const axisColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const gridColor = theme === 'dark' ? '#1E2C3A' : '#E2E8F0';
  const primaryColor = theme === 'dark' ? '#2DD4BF' : '#0F766E';
  const secondaryColor = theme === 'dark' ? '#F59E0B' : '#D97706';

  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0F1720' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#2A3B4C' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
    color: theme === 'dark' ? '#F1F5F9' : '#0F172A',
  };

  const hasInverterSplit =
    Boolean(mapping?.inverter_ac) &&
    acBreakdownData.some((d) => d.inverterAvg !== null || d.nonInverterAvg !== null);

  return (
    <div className="space-y-6 panel-enter">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Data Explorer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload <span className="font-mono text-xs">electricity_consumption.csv</span> · Dataset type: <span className="font-medium text-slate-800 dark:text-slate-200">synthetic</span> · Processed locally in your browser
          </p>
        </div>

        {fileName && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#17222D] px-3.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E2C3A] whitespace-nowrap"
            >
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Replace CSV</span>
            </button>
            <button
              type="button"
              onClick={clearDataset}
              aria-label="Remove dataset"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-[#22303E] text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleFileInput}
        className="hidden"
      />

      {parseError && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-5 py-3.5 text-sm text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{parseError}</span>
        </div>
      )}

      {/* Empty upload dropzone */}
      {!fileName && (
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
            isDragging
              ? 'border-[#0F766E] bg-[#0F766E]/5 dark:border-[#2DD4BF] dark:bg-[#2DD4BF]/10'
              : 'border-slate-300 dark:border-[#2A3B4C] bg-white dark:bg-[#121B24]'
          }`}
        >
          <FileSpreadsheet
            className="h-9 w-9 text-[#0F766E] dark:text-[#2DD4BF]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
            Upload your synthetic electricity CSV
          </h2>
          <p className="mt-1.5 max-w-lg text-sm text-slate-500 dark:text-slate-400">
            Drop <span className="font-mono text-xs text-slate-700 dark:text-slate-300">electricity_consumption.csv</span> here or browse from your device. No data leaves your browser and no sample data is preloaded.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[#0F766E] dark:bg-[#14B8A6] px-5 text-sm font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] transition-colors"
          >
            <UploadCloud className="h-4 w-4" aria-hidden="true" />
            <span>Choose CSV file</span>
          </button>
          <p className="mt-5 text-xs text-slate-500 dark:text-slate-400 font-mono max-w-xl">
            Expected columns: month, avg_temp_c, household_size, ac_units, inverter_ac, electricity_kwh (or consumption / kwh)
          </p>
        </section>
      )}

      {fileName && mapping && (
        <>
          {/* File info & Filters */}
          <section className="rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 dark:border-[#1D2935] pb-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100 break-all">
                  {fileName}
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Synthetic data
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {filteredRows.length.toLocaleString()} / {rows.length.toLocaleString()} rows
                </span>
              </div>

              {hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset filters</span>
                </button>
              )}
            </div>

            {/* Filters: Month, Household Size, AC Units */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label
                  htmlFor="exp-month"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Month
                </label>
                <select
                  id="exp-month"
                  disabled={!mapping.month}
                  value={monthFilter}
                  onChange={(e) => {
                    setMonthFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="all">{mapping.month ? 'All months' : 'Column not found'}</option>
                  {uniqueOptions.months.map((m) => (
                    <option key={m} value={String(m)}>
                      {m >= 1 && m <= 12 ? `${MONTH_NAMES[m - 1]} (${m})` : m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="exp-household"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Household size
                </label>
                <select
                  id="exp-household"
                  disabled={!mapping.household_size}
                  value={householdFilter}
                  onChange={(e) => {
                    setHouseholdFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="all">
                    {mapping.household_size ? 'All sizes' : 'Column not found'}
                  </option>
                  {uniqueOptions.households.map((h) => (
                    <option key={h} value={String(h)}>
                      {h} member{h === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="exp-ac"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  AC units
                </label>
                <select
                  id="exp-ac"
                  disabled={!mapping.ac_units}
                  value={acUnitsFilter}
                  onChange={(e) => {
                    setAcUnitsFilter(e.target.value);
                    setPage(1);
                  }}
                  className="h-9 w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] px-3 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value="all">
                    {mapping.ac_units ? 'All AC counts' : 'Column not found'}
                  </option>
                  {uniqueOptions.acUnits.map((ac) => (
                    <option key={ac} value={String(ac)}>
                      {ac} AC unit{ac === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Target column selector if auto-detect missed kWh */}
            {!mapping.kwh && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                <span>Select the numeric electricity (kWh) column to build charts:</span>
                <select
                  value={mapping.kwh ?? ''}
                  onChange={(e) =>
                    setMapping((prev) => (prev ? { ...prev, kwh: e.target.value || null } : prev))
                  }
                  className="h-8 rounded border border-amber-300 dark:border-amber-800 bg-white dark:bg-[#17222D] px-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Choose column...</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </section>

          {/* Filtered KPI summary */}
          {stats && (
            <section className="grid grid-cols-2 divide-y divide-slate-200 dark:divide-[#22303E] rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
              <div className="p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Filtered rows
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                  {stats.count.toLocaleString()}
                </p>
              </div>
              <div className="p-5 border-l border-slate-200 dark:border-[#22303E] lg:border-l-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Mean kWh
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                  {formatKwh(stats.mean, 1)}
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Median kWh
                </p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                  {formatKwh(stats.median, 1)}
                </p>
              </div>
              <div className="p-5 border-l border-slate-200 dark:border-[#22303E] lg:border-l-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Range (min – max)
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                  {formatKwh(stats.min, 0)} – {formatKwh(stats.max, 0)}
                </p>
              </div>
            </section>
          )}

          {/* Charts Grid */}
          {mapping.kwh && filteredRows.length > 0 && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              {/* Avg kWh by Month */}
              {monthlyAvgData.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] p-5">
                  <div className="mb-4">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Average kWh by month
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Synthetic dataset · updates with active filters
                    </p>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={monthlyAvgData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis
                          dataKey="label"
                          stroke={axisColor}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          tickLine={false}
                          axisLine={{ stroke: gridColor }}
                        />
                        <YAxis
                          stroke={axisColor}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(val: unknown) => [
                            typeof val === 'number' ? `${formatKwh(val, 1)} kWh` : '—',
                            'Avg kWh',
                          ]}
                        />
                        <Bar dataKey="avgKwh" fill={primaryColor} radius={[4, 4, 0, 0]} maxBarSize={36} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

              {/* Avg kWh by AC units */}
              {acBreakdownData.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] p-5">
                  <div className="mb-4">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Average kWh by AC units
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Synthetic dataset{hasInverterSplit ? ' · split by inverter AC' : ''}
                    </p>
                  </div>
                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={acBreakdownData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                        <XAxis
                          dataKey="label"
                          stroke={axisColor}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          tickLine={false}
                          axisLine={{ stroke: gridColor }}
                        />
                        <YAxis
                          stroke={axisColor}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(val: unknown, name: unknown) => [
                            typeof val === 'number' ? `${formatKwh(val, 1)} kWh` : '—',
                            String(name),
                          ]}
                        />
                        {hasInverterSplit ? (
                          <>
                            <Legend wrapperStyle={{ fontSize: '12px' }} />
                            <Bar
                              dataKey="nonInverterAvg"
                              name="Non-inverter"
                              fill={secondaryColor}
                              radius={[4, 4, 0, 0]}
                              maxBarSize={28}
                            />
                            <Bar
                              dataKey="inverterAvg"
                              name="Inverter"
                              fill={primaryColor}
                              radius={[4, 4, 0, 0]}
                              maxBarSize={28}
                            />
                          </>
                        ) : (
                          <Bar
                            dataKey="avgKwh"
                            name="Avg kWh"
                            fill={primaryColor}
                            radius={[4, 4, 0, 0]}
                            maxBarSize={42}
                          />
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

              {/* Scatter: kWh vs Temp */}
              {scatterData.points.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] p-5 xl:col-span-2">
                  <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Consumption vs average temperature
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Synthetic dataset
                        {scatterData.sampled ? ' · evenly sampled to 800 points for smooth display' : ''}
                      </p>
                    </div>
                  </div>
                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 8, right: 20, left: 0, bottom: 16 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                        <XAxis
                          type="number"
                          dataKey="temp"
                          name="Avg temp"
                          unit=" °C"
                          stroke={axisColor}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          tickLine={false}
                          axisLine={{ stroke: gridColor }}
                          label={{
                            value: 'Average temperature (°C)',
                            position: 'insideBottom',
                            offset: -10,
                            fill: axisColor,
                            fontSize: 11,
                          }}
                        />
                        <YAxis
                          type="number"
                          dataKey="kwh"
                          name="Consumption"
                          unit=" kWh"
                          stroke={axisColor}
                          tick={{ fill: axisColor, fontSize: 11 }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <ZAxis range={[22, 22]} />
                        <Tooltip
                          cursor={{ strokeDasharray: '3 3' }}
                          contentStyle={tooltipStyle}
                          formatter={(val: unknown, name: unknown) => [
                            typeof val === 'number'
                              ? name === 'Avg temp'
                                ? `${val} °C`
                                : `${formatKwh(val, 1)} kWh`
                              : '—',
                            String(name),
                          ]}
                        />
                        <Scatter
                          data={scatterData.points}
                          fill={primaryColor}
                          fillOpacity={0.55}
                        />
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Filtered preview table */}
          <section className="rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#22303E] px-5 py-3.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Synthetic data preview
              </p>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-[#2A3B4C] disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#17222D]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-[#2A3B4C] disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-[#17222D]"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {filteredRows.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No rows match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 dark:border-[#22303E] bg-slate-50/70 dark:bg-[#0F1720] font-medium text-slate-600 dark:text-slate-400">
                    <tr>
                      {headers.map((h) => (
                        <th key={h} className="px-4 py-2.5 whitespace-nowrap font-mono">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1D2935]">
                    {pageRows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="hover:bg-slate-50/80 dark:hover:bg-[#17222D]/60 transition-colors"
                      >
                        {headers.map((h) => {
                          const v = row[h];
                          const isNum = typeof v === 'number';
                          return (
                            <td
                              key={h}
                              className={`px-4 py-2 whitespace-nowrap font-mono tabular-nums ${
                                isNum
                                  ? 'text-slate-900 dark:text-slate-100'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {v === null ? '—' : isNum ? Number.isInteger(v) ? v : v.toFixed(2) : v}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
