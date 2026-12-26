import type { ExplorerMapping, ExplorerRow, HistoryEntry } from '../types';
import { MONTH_NAMES } from '../types';

/**
 * Neutralizes spreadsheet formula injection for exported CSV values.
 */
function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportHistoryToCsv(entries: HistoryEntry[]): void {
  const headers = [
    'Saved At',
    'Month',
    'Month Name',
    'Avg Temp (C)',
    'Household Size',
    'Rooms',
    'AC Units',
    'Inverter AC',
    'AC Hours/Day',
    'Fans',
    'Refrigerators',
    'Water Pump Hours/Day',
    'Rate per Unit (Rs)',
    'Predicted kWh',
    'Estimated Cost (Rs)',
  ];

  const rows = entries.map((e) => {
    const i = e.inputs;
    return [
      e.createdAt,
      i.month,
      MONTH_NAMES[(i.month - 1) % 12] ?? '',
      i.avg_temp_c,
      i.household_size,
      i.rooms,
      i.ac_units,
      i.inverter_ac,
      i.ac_hours_per_day,
      i.fans,
      i.refrigerators,
      i.water_pump_hours_per_day,
      i.rate_per_unit ?? '',
      Number(e.predicted_kwh.toFixed(2)),
      e.estimated_cost === null ? '' : Number(e.estimated_cost.toFixed(2)),
    ].map(sanitizeCsvCell);
  });

  const csvContent = [headers.map(sanitizeCsvCell).join(','), ...rows.map((r) => r.join(','))].join(
    '\r\n',
  );

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.setAttribute('href', url);
  link.setAttribute('download', `bijli-predictor-history-${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * RFC 4180 compliant CSV parser for browser-side uploads.
 * Handles UTF-8 BOM, quoted fields, escaped quotes, and CRLF/LF newlines.
 */
export function parseCsvText(rawText: string): { headers: string[]; rows: ExplorerRow[] } {
  const text = rawText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (char === '\r' && nextChar === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell !== '')) {
          records.push(currentRow);
        }
        currentRow = [];
        currentField = '';
        i++;
      } else if (char === '\n' || char === '\r') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell !== '')) {
          records.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }
  }

  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== '')) {
      records.push(currentRow);
    }
  }

  if (records.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = records[0].map((h, idx) => h || `column_${idx + 1}`);
  const rows: ExplorerRow[] = [];

  for (let r = 1; r < records.length; r++) {
    const vals = records[r];
    const row: ExplorerRow = {};
    for (let c = 0; c < headers.length; c++) {
      const rawVal = vals[c] ?? '';
      if (rawVal === '') {
        row[headers[c]] = null;
      } else {
        const asNum = Number(rawVal);
        row[headers[c]] = Number.isFinite(asNum) && rawVal.trim() !== '' ? asNum : rawVal;
      }
    }
    rows.push(row);
  }

  return { headers, rows };
}

function findColumn(headers: string[], candidates: string[]): string | null {
  const normalized = headers.map((h) => ({
    raw: h,
    clean: h.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));

  for (const cand of candidates) {
    const cleanCand = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = normalized.find((n) => n.clean === cleanCand);
    if (exact) return exact.raw;
  }

  for (const cand of candidates) {
    const cleanCand = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = normalized.find((n) => n.clean.includes(cleanCand));
    if (partial) return partial.raw;
  }

  return null;
}

export function detectExplorerMapping(headers: string[]): ExplorerMapping {
  return {
    kwh: findColumn(headers, [
      'electricity_kwh',
      'monthly_kwh',
      'consumption_kwh',
      'predicted_kwh',
      'kwh',
      'units_consumed',
      'electricity_consumption',
      'consumption',
      'units',
    ]),
    month: findColumn(headers, ['month', 'month_num', 'month_number']),
    avg_temp_c: findColumn(headers, ['avg_temp_c', 'avg_temp', 'temperature_c', 'temperature', 'temp']),
    household_size: findColumn(headers, ['household_size', 'house_size', 'members', 'family_size', 'occupants']),
    ac_units: findColumn(headers, ['ac_units', 'acs', 'air_conditioners', 'num_ac']),
    inverter_ac: findColumn(headers, ['inverter_ac', 'inverter', 'is_inverter']),
    ac_hours_per_day: findColumn(headers, ['ac_hours_per_day', 'ac_hours', 'ac_hrs']),
    fans: findColumn(headers, ['fans', 'fan_count', 'num_fans']),
    refrigerators: findColumn(headers, ['refrigerators', 'fridges', 'fridge_count']),
    water_pump_hours_per_day: findColumn(headers, ['water_pump_hours_per_day', 'pump_hours', 'water_pump']),
    rooms: findColumn(headers, ['rooms', 'num_rooms']),
  };
}
