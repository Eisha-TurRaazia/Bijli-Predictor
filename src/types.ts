export type TabId =
  | 'check'
  | 'chat'
  | 'save-money'
  | 'my-year'
  | 'past-checks'
  | 'data-explorer'
  | 'mcp-chat';

export type ConnectionStatus = 'idle' | 'checking' | 'connected' | 'offline';

export type McpAuthMode = 'none' | 'bearer' | 'api-key';

export interface McpConnectionSettings {
  url: string;
  authMode: McpAuthMode;
  authToken: string;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpServerInfo {
  name: string;
  version: string;
  protocolVersion: string;
}

export interface McpToolTrace {
  id: string;
  name: string;
  displayName: string;
  source: 'mcp' | 'bijli-api';
  arguments: Record<string, unknown>;
  result: string;
  isError: boolean;
  durationMs: number;
}

export interface McpChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  toolTraces?: McpToolTrace[];
  isError?: boolean;
}

export interface ApiSettings {
  apiUrl: string;
  apiKey: string;
}

export interface PredictionInputs {
  month: number;
  avg_temp_c: number;
  household_size: number;
  rooms: number;
  ac_units: number;
  inverter_ac: 0 | 1;
  ac_hours_per_day: number;
  fans: number;
  refrigerators: number;
  water_pump_hours_per_day: number;
  /** Stored as string so empty state is unambiguous and omitted from payload */
  rate_per_unit: string;
}

export interface PredictionPayload {
  month: number;
  avg_temp_c: number;
  household_size: number;
  rooms: number;
  ac_units: number;
  inverter_ac: 0 | 1;
  ac_hours_per_day: number;
  fans: number;
  refrigerators: number;
  water_pump_hours_per_day: number;
  rate_per_unit?: number;
}

export interface PredictionResponse {
  predicted_kwh: number;
  estimated_cost: number | null;
}

export interface HistoryEntry {
  id: string;
  createdAt: string;
  inputs: PredictionPayload;
  predicted_kwh: number;
  estimated_cost: number | null;
}

export interface WhatIfPoint {
  ac_hours: number;
  inverter_kwh: number | null;
  non_inverter_kwh: number | null;
  inverter_cost: number | null;
  non_inverter_cost: number | null;
}

export interface YearMonthResult {
  month: number;
  avg_temp_c: number;
  predicted_kwh: number;
  estimated_cost: number | null;
}

export interface ExplorerRow {
  [key: string]: string | number | null;
}

export interface ExplorerMapping {
  kwh: string | null;
  month: string | null;
  avg_temp_c: string | null;
  household_size: string | null;
  ac_units: string | null;
  inverter_ac: string | null;
  ac_hours_per_day: string | null;
  fans: string | null;
  refrigerators: string | null;
  water_pump_hours_per_day: string | null;
  rooms: string | null;
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const FIELD_LIMITS = {
  month: { min: 1, max: 12, step: 1, integer: true },
  avg_temp_c: { min: -5, max: 50, step: 0.5, integer: false },
  household_size: { min: 1, max: 10, step: 1, integer: true },
  rooms: { min: 1, max: 8, step: 1, integer: true },
  ac_units: { min: 0, max: 4, step: 1, integer: true },
  ac_hours_per_day: { min: 0, max: 16, step: 0.5, integer: false },
  fans: { min: 1, max: 12, step: 1, integer: true },
  refrigerators: { min: 0, max: 2, step: 1, integer: true },
  water_pump_hours_per_day: { min: 0, max: 3, step: 0.25, integer: false },
} as const;

export const DEFAULT_INPUTS: PredictionInputs = {
  month: 6,
  avg_temp_c: 34,
  household_size: 4,
  rooms: 3,
  ac_units: 1,
  inverter_ac: 1,
  ac_hours_per_day: 6,
  fans: 4,
  refrigerators: 1,
  water_pump_hours_per_day: 1,
  rate_per_unit: '',
};

export const USER_OFFLINE_MESSAGE = 'Service is unavailable, please try later';

export const CHAT_UNAVAILABLE_MESSAGE = 'Chat is unavailable, please try later';

export const DEFAULT_CHAT_URL =
  'https://eishaaa.app.n8n.cloud/webhook/1f5aa970-683e-4b44-b5be-230636471c78/chat';

/** Monthly typical temperatures (°C) Jan to Dec */
export const DEFAULT_YEAR_TEMPS: number[] = [
  12, 15, 21, 27, 32, 34, 32, 31, 30, 26, 19, 14,
];

export function getDefaultTempForMonth(month: number): number {
  const idx = Math.max(0, Math.min(11, Math.round(month) - 1));
  return DEFAULT_YEAR_TEMPS[idx] ?? 26;
}

export type FieldErrors = Partial<Record<keyof PredictionInputs, string>>;

export function validateInputs(inputs: PredictionInputs): FieldErrors {
  const errors: FieldErrors = {};

  const checkRange = (
    key: keyof typeof FIELD_LIMITS,
    label: string,
  ) => {
    const val = inputs[key];
    const rule = FIELD_LIMITS[key];
    if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) {
      errors[key] = `${label} must be a valid number.`;
      return;
    }
    if (val < rule.min || val > rule.max) {
      errors[key] = `${label} must be between ${rule.min} and ${rule.max}.`;
      return;
    }
    if (rule.integer && !Number.isInteger(val)) {
      errors[key] = `${label} must be a whole number.`;
    }
  };

  checkRange('month', 'Month');
  checkRange('avg_temp_c', 'Average temperature');
  checkRange('household_size', 'Household size');
  checkRange('rooms', 'Rooms');
  checkRange('ac_units', 'AC units');
  checkRange('fans', 'Fans');
  checkRange('refrigerators', 'Refrigerators');
  checkRange('water_pump_hours_per_day', 'Water pump hours');

  if (inputs.ac_units > 0) {
    checkRange('ac_hours_per_day', 'AC hours per day');
    if (inputs.inverter_ac !== 0 && inputs.inverter_ac !== 1) {
      errors.inverter_ac = 'Inverter AC must be 0 or 1.';
    }
  }

  const trimmedRate = inputs.rate_per_unit.trim();
  if (trimmedRate !== '') {
    const parsedRate = Number(trimmedRate);
    if (Number.isNaN(parsedRate) || !Number.isFinite(parsedRate)) {
      errors.rate_per_unit = 'Rate per unit must be a valid number.';
    } else if (parsedRate <= 0) {
      errors.rate_per_unit = 'Rate per unit must be greater than 0.';
    }
  }

  return errors;
}

export function buildPayload(inputs: PredictionInputs): PredictionPayload {
  const acDisabled = inputs.ac_units === 0;
  const payload: PredictionPayload = {
    month: Number(inputs.month),
    avg_temp_c: Number(inputs.avg_temp_c),
    household_size: Number(inputs.household_size),
    rooms: Number(inputs.rooms),
    ac_units: Number(inputs.ac_units),
    inverter_ac: acDisabled ? 0 : inputs.inverter_ac,
    ac_hours_per_day: acDisabled ? 0 : Number(inputs.ac_hours_per_day),
    fans: Number(inputs.fans),
    refrigerators: Number(inputs.refrigerators),
    water_pump_hours_per_day: Number(inputs.water_pump_hours_per_day),
  };

  const trimmedRate = inputs.rate_per_unit.trim();
  if (trimmedRate !== '') {
    const parsed = Number(trimmedRate);
    if (Number.isFinite(parsed) && parsed > 0) {
      payload.rate_per_unit = parsed;
    }
  }

  return payload;
}

export function formatKwh(val: number, decimals = 1): string {
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatRs(val: number): string {
  if (!Number.isFinite(val)) return '—';
  return `Rs ${val.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: val >= 100 ? 0 : 2,
  })}`;
}
