import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MONTH_NAMES,
  MONTH_SHORT,
  formatRs,
  type HistoryEntry,
} from '../types';
import { exportHistoryToCsv } from '../utils/csv';

type SortKey = 'createdAt' | 'month' | 'household_size' | 'predicted_kwh' | 'estimated_cost';

interface PastChecksTabProps {
  entries: HistoryEntry[];
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onLoadEntry: (entry: HistoryEntry) => void;
  onGoToCheck: () => void;
}

export function PastChecksTab({
  entries,
  onDelete,
  onClearAll,
  onLoadEntry,
  onGoToCheck,
}: PastChecksTabProps) {
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('all');
  const [minUnits, setMinUnits] = useState('');
  const [maxUnits, setMaxUnits] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [confirmClear, setConfirmClear] = useState(false);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'month' ? 'asc' : 'desc');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minVal = minUnits.trim() === '' ? null : Number(minUnits);
    const maxVal = maxUnits.trim() === '' ? null : Number(maxUnits);

    const list = entries.filter((entry) => {
      if (monthFilter !== 'all' && entry.inputs.month !== Number(monthFilter)) return false;
      if (minVal !== null && Number.isFinite(minVal) && entry.predicted_kwh < minVal) return false;
      if (maxVal !== null && Number.isFinite(maxVal) && entry.predicted_kwh > maxVal) return false;
      if (q) {
        const mName = MONTH_NAMES[(entry.inputs.month - 1) % 12]?.toLowerCase() ?? '';
        const acWord =
          entry.inputs.ac_units === 0
            ? 'no ac none'
            : entry.inputs.inverter_ac === 1
              ? 'inverter ac'
              : 'regular ac';
        const hay = `${mName} ${acWord} ${Math.round(entry.predicted_kwh)} ${entry.inputs.household_size}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const getVal = (e: HistoryEntry): number => {
        switch (sortKey) {
          case 'createdAt':
            return new Date(e.createdAt).getTime();
          case 'month':
            return e.inputs.month;
          case 'household_size':
            return e.inputs.household_size;
          case 'predicted_kwh':
            return e.predicted_kwh;
          case 'estimated_cost':
            return e.estimated_cost ?? -1;
        }
      };
      return sortDir === 'asc' ? getVal(a) - getVal(b) : getVal(b) - getVal(a);
    });
  }, [entries, search, monthFilter, minUnits, maxUnits, sortKey, sortDir]);

  const hasFilters =
    search.trim() !== '' || monthFilter !== 'all' || minUnits.trim() !== '' || maxUnits.trim() !== '';

  const resetFilters = () => {
    setSearch('');
    setMonthFilter('all');
    setMinUnits('');
    setMaxUnits('');
  };

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-2 sm:py-6 panel-enter">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
            Past checks
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300">
            Saved on this device · {entries.length} check{entries.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => exportHistoryToCsv(filtered)}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-white dark:bg-[#152025] px-4 text-sm font-semibold text-[#111C1B] dark:text-[#F1F5F4] hover:bg-slate-50 dark:hover:bg-[#1C2A30] disabled:opacity-45 whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download list</span>
          </button>

          {entries.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-[#E3EAE6] dark:border-[#24343B] px-4 text-sm font-medium text-slate-600 dark:text-slate-300 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Clear all</span>
            </button>
          )}

          {confirmClear && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5">
              <span className="text-sm font-medium text-rose-800 dark:text-rose-200">
                Remove all?
              </span>
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                No
              </button>
            </div>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-6 py-16 text-center space-y-4">
          <p className="text-xl font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
            No past checks yet
          </p>
          <p className="mx-auto max-w-md text-base text-slate-500 dark:text-slate-400">
            Once you check your home, your results are saved here automatically so you can look back anytime.
          </p>
          <button
            type="button"
            onClick={onGoToCheck}
            className="mt-2 inline-flex h-13 items-center justify-center rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-7 text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59]"
          >
            Check my home
          </button>
        </section>
      ) : (
        <>
          {/* Filter bar */}
          <section className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-5">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search month or units..."
                  aria-label="Search past checks"
                  className="h-11 w-full rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] pr-3 pl-10 text-base text-[#111C1B] dark:text-[#F1F5F4] placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div className="lg:col-span-3">
                <select
                  aria-label="Filter by month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-3 text-base text-[#111C1B] dark:text-[#F1F5F4]"
                >
                  <option value="all">All months</option>
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 lg:col-span-4">
                <input
                  type="number"
                  min={0}
                  value={minUnits}
                  onChange={(e) => setMinUnits(e.target.value)}
                  placeholder="Min units"
                  aria-label="Minimum units"
                  className="h-11 w-full min-w-0 rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-3 font-mono text-sm tabular-nums text-[#111C1B] dark:text-[#F1F5F4] placeholder:font-sans placeholder:text-slate-400"
                />
                <span className="text-sm text-slate-400">–</span>
                <input
                  type="number"
                  min={0}
                  value={maxUnits}
                  onChange={(e) => setMaxUnits(e.target.value)}
                  placeholder="Max units"
                  aria-label="Maximum units"
                  className="h-11 w-full min-w-0 rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-3 font-mono text-sm tabular-nums text-[#111C1B] dark:text-[#F1F5F4] placeholder:font-sans placeholder:text-slate-400"
                />
                {hasFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    aria-label="Reset filters"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] text-slate-500 hover:bg-slate-50 dark:hover:bg-[#1C2A30] shrink-0"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Table */}
          <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] overflow-hidden">
            {filtered.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <p className="text-base font-medium text-[#111C1B] dark:text-[#F1F5F4]">
                  No checks match your search
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-sm font-semibold text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                >
                  Show all checks
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm sm:text-base">
                  <thead className="border-b border-[#E3EAE6] dark:border-[#24343B] bg-[#FAFBF9] dark:bg-[#10191D] text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleSort('createdAt')}
                          className="inline-flex items-center gap-1"
                        >
                          <span>Date</span>
                          {sortIcon('createdAt')}
                        </button>
                      </th>
                      <th className="px-4 py-3.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleSort('month')}
                          className="inline-flex items-center gap-1"
                        >
                          <span>Month</span>
                          {sortIcon('month')}
                        </button>
                      </th>
                      <th className="px-4 py-3.5 whitespace-nowrap hidden sm:table-cell">
                        <button
                          type="button"
                          onClick={() => toggleSort('household_size')}
                          className="inline-flex items-center gap-1"
                        >
                          <span>Home</span>
                          {sortIcon('household_size')}
                        </button>
                      </th>
                      <th className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleSort('predicted_kwh')}
                          className="inline-flex items-center gap-1"
                        >
                          <span>Units</span>
                          {sortIcon('predicted_kwh')}
                        </button>
                      </th>
                      <th className="px-4 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleSort('estimated_cost')}
                          className="inline-flex items-center gap-1"
                        >
                          <span>Rough cost</span>
                          {sortIcon('estimated_cost')}
                        </button>
                      </th>
                      <th className="px-4 py-3.5 text-right whitespace-nowrap">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF3F0] dark:divide-[#1E2C32]">
                    {filtered.map((entry) => {
                      const d = new Date(entry.createdAt);
                      const homeSummary = `${entry.inputs.household_size} people · ${
                        entry.inputs.ac_units === 0
                          ? 'No AC'
                          : `${entry.inputs.ac_units} ${entry.inputs.inverter_ac ? 'inverter' : 'regular'} AC`
                      }`;

                      return (
                        <tr
                          key={entry.id}
                          className="hover:bg-[#FAFBF9] dark:hover:bg-[#19262C] transition-colors"
                        >
                          <td className="px-5 py-4 text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono tabular-nums">
                            {d.toLocaleDateString([], { month: 'short', day: 'numeric' })}
                          </td>
                          <td className="px-4 py-4 font-semibold text-[#111C1B] dark:text-[#F1F5F4] whitespace-nowrap">
                            {MONTH_SHORT[(entry.inputs.month - 1) % 12]}
                          </td>
                          <td className="px-4 py-4 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap hidden sm:table-cell">
                            {homeSummary}
                          </td>
                          <td className="px-4 py-4 text-right font-mono font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4] whitespace-nowrap">
                            ~{Math.round(entry.predicted_kwh)}
                          </td>
                          <td className="px-4 py-4 text-right font-mono tabular-nums text-[#0F766E] dark:text-[#2DD4BF] whitespace-nowrap">
                            {entry.estimated_cost !== null ? formatRs(entry.estimated_cost) : '—'}
                          </td>
                          <td className="px-4 py-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onLoadEntry(entry)}
                                title="Open these answers again"
                                aria-label="Open check"
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-[#111C1B] dark:hover:bg-[#223138]"
                              >
                                <Upload className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(entry.id)}
                                title="Delete"
                                aria-label="Delete check"
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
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
