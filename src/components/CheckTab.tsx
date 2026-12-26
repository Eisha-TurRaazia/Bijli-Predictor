import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  DoorOpen,
  Droplets,
  Fan,
  Lightbulb,
  Loader2,
  Minus,
  Plus,
  Refrigerator,
  RotateCcw,
  Snowflake,
  Sparkles,
  Thermometer,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  MONTH_NAMES,
  MONTH_SHORT,
  USER_OFFLINE_MESSAGE,
  formatRs,
  getDefaultTempForMonth,
  type PredictionInputs,
  type PredictionPayload,
  type PredictionResponse,
} from '../types';

export interface SavingOption {
  id: string;
  title: string;
  subtitle: string;
  unitsSaved: number;
  newUnits: number;
  costSaved: number | null;
  kind: 'ac' | 'pump' | 'fridge' | 'fan';
}

export type CheckStage = 'home' | 1 | 2 | 3 | 'result';

interface CheckTabProps {
  stage: CheckStage;
  onSetStage: (stage: CheckStage) => void;
  inputs: PredictionInputs;
  tempOverridden: boolean;
  onChangeInput: <K extends keyof PredictionInputs>(key: K, value: PredictionInputs[K]) => void;
  onSelectMonth: (month: number) => void;
  onOverrideTemp: (temp: number) => void;
  onResetTempToMonth: () => void;
  onRunCheck: () => void;
  onGoToYear: () => void;
  onGoToSaveMoney: () => void;
  loading: boolean;
  error: string | null;
  result: {
    response: PredictionResponse;
    payload: PredictionPayload;
    savedAt: string;
  } | null;
  savingsLoading: boolean;
  savings: SavingOption[];
}

interface BigStepperProps {
  icon: typeof Users;
  label: string;
  helper?: string;
  value: number;
  displayValue?: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  accent?: 'teal' | 'amber';
}

function BigStepper({
  icon: Icon,
  label,
  helper,
  value,
  displayValue,
  min,
  max,
  step = 1,
  onChange,
  accent = 'teal',
}: BigStepperProps) {
  const canDec = value > min;
  const canInc = value < max;

  const roundStep = (n: number) => Number(n.toFixed(2));

  const iconBg =
    accent === 'amber'
      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
      : 'bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]';

  return (
    <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3.5 min-w-0">
        <span className={`flex h-12 w-12 items-center justify-center rounded-2xl shrink-0 ${iconBg}`}>
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-lg font-semibold text-[#111C1B] dark:text-[#F1F5F4] leading-snug">
            {label}
          </p>
          {helper && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {helper}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          disabled={!canDec}
          onClick={() => onChange(Math.max(min, roundStep(value - step)))}
          className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#DCE5E0] dark:border-[#2B3E47] bg-[#F7FAF8] dark:bg-[#1C2A30] text-[#111C1B] dark:text-[#F1F5F4] hover:border-[#0F766E] hover:bg-[#0F766E]/5 dark:hover:border-[#2DD4BF] active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all"
        >
          <Minus className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
        </button>

        <span className="min-w-[84px] text-center font-mono text-2xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
          {displayValue ?? value}
        </span>

        <button
          type="button"
          aria-label={`Increase ${label}`}
          disabled={!canInc}
          onClick={() => onChange(Math.min(max, roundStep(value + step)))}
          className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#0F766E]/30 dark:border-[#2DD4BF]/35 bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF] hover:bg-[#0F766E] hover:text-white dark:hover:bg-[#2DD4BF] dark:hover:text-[#042F2E] active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition-all"
        >
          <Plus className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function formatPumpDuration(hours: number): string {
  if (hours <= 0) return 'Off';
  if (hours === 0.5) return '30 min';
  if (hours === 1) return '1 hr';
  return `${hours} hrs`;
}

function SavingIcon({ kind }: { kind: SavingOption['kind'] }) {
  const Icon =
    kind === 'ac'
      ? Snowflake
      : kind === 'pump'
        ? Droplets
        : kind === 'fridge'
          ? Refrigerator
          : Fan;
  return (
    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shrink-0">
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

export function CheckTab({
  stage,
  onSetStage,
  inputs,
  tempOverridden,
  onChangeInput,
  onSelectMonth,
  onOverrideTemp,
  onResetTempToMonth,
  onRunCheck,
  onGoToYear,
  onGoToSaveMoney,
  loading,
  error,
  result,
  savingsLoading,
  savings,
}: CheckTabProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const monthName = MONTH_NAMES[(inputs.month - 1) % 12] ?? 'June';
  const usualTemp = getDefaultTempForMonth(inputs.month);

  // -------------------------------------------------------------------------
  // Home hero screen
  // -------------------------------------------------------------------------
  if (stage === 'home') {
    return (
      <div className="mx-auto max-w-3xl py-6 sm:py-14 space-y-10 panel-enter">
        <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-6 py-12 sm:px-12 sm:py-16 text-center space-y-6">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]">
            <Zap className="h-8 w-8" strokeWidth={2.2} aria-hidden="true" />
          </div>

          <h1 className="mx-auto max-w-2xl text-3xl sm:text-5xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4] leading-[1.15] [text-wrap:balance]">
            Know your electricity use before the bill arrives
          </h1>

          <p className="mx-auto max-w-lg text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Answer 3 quick questions about your home and see about how many units you might use this month — plus real ways to save.
          </p>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => onSetStage(1)}
              className="inline-flex h-14 sm:h-16 w-full sm:w-auto items-center justify-center gap-3 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-10 text-lg font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] active:scale-[0.98] transition-all shadow-sm"
            >
              <span>Check my home</span>
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 text-center">
          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white/80 dark:bg-[#152025]/70 px-5 py-4">
            <p className="text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              3 short steps
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Big buttons, takes under a minute
            </p>
          </div>
          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white/80 dark:bg-[#152025]/70 px-5 py-4">
            <p className="text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              Simple estimate
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              See units and rough cost in Rs
            </p>
          </div>
          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white/80 dark:bg-[#152025]/70 px-5 py-4">
            <p className="text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              Real ways to save
            </p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Only tips that truly cut units
            </p>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Result screen
  // -------------------------------------------------------------------------
  if (stage === 'result') {
    const unitsRounded = result ? Math.round(result.response.predicted_kwh) : 0;
    const resMonthName = result
      ? MONTH_NAMES[(result.payload.month - 1) % 12]
      : monthName;

    return (
      <div className="mx-auto max-w-2xl space-y-6 py-2 sm:py-6 panel-enter">
        {loading ? (
          <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-6 py-16 text-center space-y-4">
            <Loader2
              className="mx-auto h-10 w-10 animate-spin text-[#0F766E] dark:text-[#2DD4BF]"
              aria-hidden="true"
            />
            <p className="text-xl font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              Checking your home...
            </p>
            <p className="text-base text-slate-500 dark:text-slate-400">
              This takes just a moment.
            </p>
          </section>
        ) : error ? (
          <section
            role="alert"
            className="rounded-3xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-[#152025] px-6 py-12 text-center space-y-4"
          >
            <p className="text-2xl font-bold text-[#111C1B] dark:text-[#F1F5F4]">
              {USER_OFFLINE_MESSAGE}
            </p>
            <p className="mx-auto max-w-md text-base text-slate-600 dark:text-slate-400">
              We could not check your electricity use right now. Your answers are saved so you can try again soon.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onRunCheck}
                className="inline-flex h-13 w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-7 text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Try again</span>
              </button>
              <button
                type="button"
                onClick={() => onSetStage(1)}
                className="inline-flex h-13 w-full sm:w-auto items-center justify-center rounded-2xl border border-[#DCE5E0] dark:border-[#2B3E47] px-6 text-base font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1D2B31]"
              >
                Change answers
              </button>
            </div>
          </section>
        ) : result ? (
          <>
            {/* Main Result Card */}
            <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] px-6 py-10 sm:px-10 sm:py-12 text-center space-y-5">
              <p className="text-sm sm:text-base font-medium text-slate-500 dark:text-slate-400">
                {resMonthName} · {result.payload.household_size}{' '}
                {result.payload.household_size === 1 ? 'person' : 'people'} ·{' '}
                {result.payload.rooms} {result.payload.rooms === 1 ? 'room' : 'rooms'}
                {result.payload.ac_units > 0
                  ? ` · ${result.payload.ac_units} ${result.payload.inverter_ac ? 'inverter' : 'regular'} AC`
                  : ' · No AC'}
              </p>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4] leading-tight [text-wrap:balance]">
                About{' '}
                <span className="font-mono tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                  {unitsRounded.toLocaleString('en-US')}
                </span>{' '}
                units this month
              </h1>

              {result.response.estimated_cost !== null && (
                <div className="mx-auto max-w-md rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/60 px-6 py-4 space-y-1">
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                    Rough monthly cost
                  </p>
                  <p className="font-mono text-3xl sm:text-4xl font-bold tabular-nums text-amber-900 dark:text-amber-200">
                    {formatRs(result.response.estimated_cost)}
                  </p>
                  <p className="text-sm text-amber-800/80 dark:text-amber-300/80">
                    This is a simple estimate, not the actual bill.
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onSetStage(1)}
                  className="inline-flex h-13 w-full sm:w-auto items-center justify-center gap-2 rounded-2xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#F7FAF8] dark:bg-[#1C2A30] px-6 text-base font-medium text-[#111C1B] dark:text-[#F1F5F4] hover:border-[#0F766E]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Change answers</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToYear}
                  className="inline-flex h-13 w-full sm:w-auto items-center justify-center gap-2 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-6 text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF]"
                >
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                  <span>See my whole year</span>
                </button>
              </div>
            </section>

            {/* 3 real ways to save */}
            <section className="rounded-3xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-6 sm:p-8 space-y-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-300">
                  <Lightbulb className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-xl font-bold text-[#111C1B] dark:text-[#F1F5F4]">
                    Ways to save
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Each tip is checked for your home and shown only if units go down.
                  </p>
                </div>
              </div>

              {savingsLoading ? (
                <div className="flex items-center gap-3 rounded-2xl bg-[#F7FAF8] dark:bg-[#1B282E] px-5 py-5 text-base text-slate-600 dark:text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-[#0F766E] dark:text-[#2DD4BF] shrink-0" aria-hidden="true" />
                  <span>Checking the best ways to save for your home...</span>
                </div>
              ) : savings.length > 0 ? (
                <div className="space-y-3">
                  {savings.map((opt) => (
                    <div
                      key={opt.id}
                      className="flex flex-col gap-3 rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-[#FAFBF9] dark:bg-[#10191D] p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <SavingIcon kind={opt.kind} />
                        <div className="min-w-0">
                          <p className="text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
                            {opt.title}
                          </p>
                          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                            {opt.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0 pl-14 sm:pl-0">
                        <p className="font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          Save ~{Math.round(opt.unitsSaved)} units
                        </p>
                        {opt.costSaved !== null && opt.costSaved > 0 && (
                          <p className="font-mono text-sm tabular-nums text-slate-500 dark:text-slate-400">
                            about {formatRs(opt.costSaved)} / mo
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-2xl bg-[#F7FAF8] dark:bg-[#1B282E] px-5 py-4 text-base text-slate-600 dark:text-slate-300">
                  Your setup is already light — no single small change lowered the monthly estimate further.
                </p>
              )}

              {result.payload.ac_units > 0 && (
                <button
                  type="button"
                  onClick={onGoToSaveMoney}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-[#0F766E]/25 dark:border-[#2DD4BF]/30 text-base font-semibold text-[#0F766E] dark:text-[#2DD4BF] hover:bg-[#0F766E]/5 dark:hover:bg-[#2DD4BF]/10 transition-colors"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Compare AC hours and inverter savings</span>
                </button>
              )}
            </section>
          </>
        ) : null}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 3-Step Wizard
  // -------------------------------------------------------------------------
  const stepNum = stage;
  const progressPct = (stepNum / 3) * 100;

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-2 sm:py-6 panel-enter">
      {/* Progress bar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm font-medium text-slate-600 dark:text-slate-400">
          <span>Step {stepNum} of 3</span>
          <span>
            {stepNum === 1
              ? 'Month & home'
              : stepNum === 2
                ? 'Air conditioning'
                : 'Other appliances'}
          </span>
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E3EAE6] dark:bg-[#223138]">
          <div
            className="h-full rounded-full bg-[#0F766E] dark:bg-[#2DD4BF] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Step 1: Month, people, rooms */}
      {stepNum === 1 && (
        <div className="space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
              Which month? How many people and rooms?
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400">
              Tap the month you want to check and adjust your home size.
            </p>
          </div>

          <section className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 space-y-3">
            <div className="flex items-center gap-2.5 text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
              <Calendar className="h-5 w-5 text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
              <span>Month</span>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {MONTH_SHORT.map((label, idx) => {
                const m = idx + 1;
                const active = inputs.month === m;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onSelectMonth(m)}
                    className={`h-12 rounded-xl text-base font-semibold transition-all active:scale-95 ${
                      active
                        ? 'bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#042F2E] shadow-xs'
                        : 'border border-[#E3EAE6] dark:border-[#263840] bg-[#FAFBF9] dark:bg-[#10191D] text-slate-700 dark:text-slate-200 hover:border-[#0F766E]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </section>

          <BigStepper
            icon={Users}
            label="People living in your home"
            value={inputs.household_size}
            min={FIELD_LIMITS.household_size.min}
            max={FIELD_LIMITS.household_size.max}
            onChange={(v) => onChangeInput('household_size', v)}
          />

          <BigStepper
            icon={DoorOpen}
            label="Rooms"
            value={inputs.rooms}
            min={FIELD_LIMITS.rooms.min}
            max={FIELD_LIMITS.rooms.max}
            onChange={(v) => onChangeInput('rooms', v)}
          />
        </div>
      )}

      {/* Step 2: ACs, Inverter, Hours */}
      {stepNum === 2 && (
        <div className="space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
              {inputs.ac_units > 0
                ? 'How many ACs? Inverter? How many hours a day?'
                : 'Do you use an AC at home?'}
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400">
              {inputs.ac_units > 0
                ? 'ACs are usually the biggest part of the monthly bill.'
                : 'Leave this at 0 if you do not use air conditioning.'}
            </p>
          </div>

          <BigStepper
            icon={Snowflake}
            label="Number of ACs"
            helper="Set to 0 if you have no AC"
            value={inputs.ac_units}
            min={FIELD_LIMITS.ac_units.min}
            max={FIELD_LIMITS.ac_units.max}
            onChange={(v) => onChangeInput('ac_units', v)}
          />

          {inputs.ac_units === 0 ? (
            <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-[#F2F7F4] dark:bg-[#132024] px-5 py-5 text-base text-slate-700 dark:text-slate-300">
              No AC selected — you can go straight to the next step.
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 space-y-4">
                <div>
                  <p className="text-lg font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
                    Is it an inverter AC?
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                    Inverter ACs usually use less electricity than regular ones.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { val: 1 as const, label: 'Yes' },
                    { val: 0 as const, label: 'No' },
                  ].map((opt) => {
                    const selected = inputs.inverter_ac === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => onChangeInput('inverter_ac', opt.val)}
                        aria-pressed={selected}
                        className={`h-14 rounded-2xl text-lg font-semibold transition-all active:scale-95 ${
                          selected
                            ? 'bg-[#0F766E] text-white dark:bg-[#2DD4BF] dark:text-[#042F2E]'
                            : 'border-2 border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] text-slate-700 dark:text-slate-200 hover:border-[#0F766E]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              <BigStepper
                icon={Clock}
                label="Hours a day"
                helper="Average time the AC runs each day"
                value={inputs.ac_hours_per_day}
                displayValue={`${inputs.ac_hours_per_day} hr${inputs.ac_hours_per_day === 1 ? '' : 's'}`}
                min={FIELD_LIMITS.ac_hours_per_day.min}
                max={FIELD_LIMITS.ac_hours_per_day.max}
                step={1}
                accent="amber"
                onChange={(v) => onChangeInput('ac_hours_per_day', v)}
              />
            </>
          )}
        </div>
      )}

      {/* Step 3: Fans, fridges, water pump + optional price + Advanced temp */}
      {stepNum === 3 && (
        <div className="space-y-5">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
              How many fans and fridges? How long does the water pump run?
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-400">
              Almost done — just these everyday items.
            </p>
          </div>

          <BigStepper
            icon={Fan}
            label="Fans"
            value={inputs.fans}
            min={FIELD_LIMITS.fans.min}
            max={FIELD_LIMITS.fans.max}
            onChange={(v) => onChangeInput('fans', v)}
          />

          <BigStepper
            icon={Refrigerator}
            label="Fridges"
            value={inputs.refrigerators}
            min={FIELD_LIMITS.refrigerators.min}
            max={FIELD_LIMITS.refrigerators.max}
            onChange={(v) => onChangeInput('refrigerators', v)}
          />

          <BigStepper
            icon={Droplets}
            label="Water pump per day"
            helper="In hours or half-hours"
            value={inputs.water_pump_hours_per_day}
            displayValue={formatPumpDuration(inputs.water_pump_hours_per_day)}
            min={FIELD_LIMITS.water_pump_hours_per_day.min}
            max={FIELD_LIMITS.water_pump_hours_per_day.max}
            step={0.5}
            accent="amber"
            onChange={(v) => onChangeInput('water_pump_hours_per_day', v)}
          />

          {/* Optional price per unit */}
          <section className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] p-5 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="price-per-unit"
                className="text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]"
              >
                Price per unit (Rs)
              </label>
              <span className="text-sm text-slate-500 dark:text-slate-400">Optional</span>
            </div>
            <div className="relative flex items-center">
              <input
                id="price-per-unit"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="any"
                placeholder="Example: 45"
                value={inputs.rate_per_unit}
                onChange={(e) => onChangeInput('rate_per_unit', e.target.value)}
                className="h-12 w-full rounded-xl border-2 border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-4 pr-11 font-mono text-lg tabular-nums text-[#111C1B] dark:text-[#F1F5F4] placeholder:font-sans placeholder:text-base placeholder:text-slate-400 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none"
              />
              {inputs.rate_per_unit && (
                <button
                  type="button"
                  aria-label="Clear price per unit"
                  onClick={() => onChangeInput('rate_per_unit', '')}
                  className="absolute right-2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2E35]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Add your rate if you also want a rough cost in Rs. Leave blank to see units only.
            </p>
          </section>

          {/* Advanced collapsible for temperature */}
          <div className="rounded-2xl border border-[#E3EAE6] dark:border-[#24343B] bg-white dark:bg-[#152025] overflow-hidden">
            <button
              type="button"
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-4 text-left text-base font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B282E] transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Thermometer className="h-4 w-4 text-slate-400" aria-hidden="true" />
                <span>Advanced</span>
              </span>
              {advancedOpen ? (
                <ChevronUp className="h-5 w-5 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-5 w-5 text-slate-400" aria-hidden="true" />
              )}
            </button>

            {advancedOpen && (
              <div className="border-t border-[#E3EAE6] dark:border-[#24343B] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold text-[#111C1B] dark:text-[#F1F5F4]">
                      Average outside temperature (°C)
                    </p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Filled automatically for {monthName} ({usualTemp} °C).
                    </p>
                  </div>
                  {tempOverridden && (
                    <button
                      type="button"
                      onClick={onResetTempToMonth}
                      className="text-sm font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                    >
                      Use {usualTemp} °C
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Decrease temperature"
                    disabled={inputs.avg_temp_c <= FIELD_LIMITS.avg_temp_c.min}
                    onClick={() => onOverrideTemp(Math.max(-5, inputs.avg_temp_c - 1))}
                    className="inline-flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#DCE5E0] dark:border-[#2B3E47] bg-[#F7FAF8] dark:bg-[#1C2A30] text-[#111C1B] dark:text-[#F1F5F4] disabled:opacity-35"
                  >
                    <Minus className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <span className="min-w-[80px] text-center font-mono text-2xl font-bold tabular-nums text-[#111C1B] dark:text-[#F1F5F4]">
                    {inputs.avg_temp_c} °C
                  </span>
                  <button
                    type="button"
                    aria-label="Increase temperature"
                    disabled={inputs.avg_temp_c >= FIELD_LIMITS.avg_temp_c.max}
                    onClick={() => onOverrideTemp(Math.min(50, inputs.avg_temp_c + 1))}
                    className="inline-flex h-12 w-12 items-center justify-center rounded-xl border-2 border-[#0F766E]/30 dark:border-[#2DD4BF]/35 bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF] disabled:opacity-35"
                  >
                    <Plus className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Wizard Navigation Row */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={() => onSetStage(stepNum === 1 ? 'home' : ((stepNum - 1) as 1 | 2))}
          className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-[#DCE5E0] dark:border-[#2B3E47] bg-white dark:bg-[#152025] px-6 text-base font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C2A30] active:scale-95 transition-all"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          <span>Back</span>
        </button>

        {stepNum < 3 ? (
          <button
            type="button"
            onClick={() => onSetStage((stepNum + 1) as 2 | 3)}
            className="inline-flex h-14 flex-1 sm:flex-none sm:min-w-[180px] items-center justify-center gap-2 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-8 text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] active:scale-95 transition-all"
          >
            <span>Next</span>
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={onRunCheck}
            className="inline-flex h-14 flex-1 sm:flex-none sm:min-w-[210px] items-center justify-center gap-2 rounded-2xl bg-[#0F766E] dark:bg-[#14B8A6] px-8 text-base font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] active:scale-95 disabled:opacity-60 transition-all"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="h-5 w-5" aria-hidden="true" />
            )}
            <span>See my units</span>
          </button>
        )}
      </div>
    </div>
  );
}
