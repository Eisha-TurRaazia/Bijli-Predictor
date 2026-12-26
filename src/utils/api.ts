import type { PredictionPayload, PredictionResponse } from '../types';

export class ApiError extends Error {
  public readonly status?: number;
  public readonly isConfigError: boolean;
  public readonly isNetworkError: boolean;

  constructor(
    message: string,
    options?: { status?: number; isConfigError?: boolean; isNetworkError?: boolean },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.isConfigError = Boolean(options?.isConfigError);
    this.isNetworkError = Boolean(options?.isNetworkError);
  }
}

/**
 * Normalizes a user-supplied API base URL:
 * - trims whitespace
 * - strips trailing slashes
 * - strips a trailing `/predict` (case-insensitive) and any remaining trailing slashes
 */
export function normalizeApiUrl(raw: string): string {
  let cleaned = raw.trim();
  if (!cleaned) return '';
  // Remove trailing slashes first
  cleaned = cleaned.replace(/\/+$/, '');
  // Remove trailing /predict (possibly repeated or followed by slash)
  while (/\/predict$/i.test(cleaned)) {
    cleaned = cleaned.replace(/\/predict$/i, '').replace(/\/+$/, '');
  }
  return cleaned;
}

export function validateApiUrl(raw: string): { normalized: string; error: string | null } {
  const normalized = normalizeApiUrl(raw);
  if (!normalized) {
    return { normalized: '', error: 'Enter your API base URL in Settings.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      normalized,
      error: 'API URL is not valid. Include http:// or https:// (for example, https://api.example.com).',
    };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      normalized,
      error: 'Only http:// and https:// URLs are supported.',
    };
  }
  return { normalized, error: null };
}

export interface HealthCheckResult {
  ok: boolean;
  status?: number;
  detail: string;
}

export async function checkApiHealth(rawUrl: string, signal?: AbortSignal): Promise<HealthCheckResult> {
  const { normalized, error } = validateApiUrl(rawUrl);
  if (error) {
    return { ok: false, detail: error };
  }

  const endpoint = `${normalized}/health`;
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 8000);

  const onAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      signal: timeoutController.signal,
    });
    if (res.ok) {
      return {
        ok: true,
        status: res.status,
        detail: `GET ${endpoint} responded with HTTP ${res.status}.`,
      };
    }
    return {
      ok: false,
      status: res.status,
      detail: `GET ${endpoint} returned HTTP ${res.status} (${res.statusText || 'Error'}).`,
    };
  } catch (err) {
    if (signal?.aborted) {
      return { ok: false, detail: 'Connection check cancelled.' };
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        detail: `Timed out after 8 seconds waiting for ${endpoint}.`,
      };
    }
    return {
      ok: false,
      detail: `Unable to reach ${endpoint}. Verify the server is running and allows CORS from this origin.`,
    };
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function predictElectricity(
  rawUrl: string,
  apiKey: string,
  payload: PredictionPayload,
  signal?: AbortSignal,
): Promise<PredictionResponse> {
  const { normalized, error } = validateApiUrl(rawUrl);
  if (error) {
    throw new ApiError(error, { isConfigError: true });
  }

  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new ApiError('Enter your API key in Settings before running predictions.', {
      isConfigError: true,
    });
  }

  const endpoint = `${normalized}/predict`;
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 15000);

  const onAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': trimmedKey,
      },
      body: JSON.stringify(payload),
      signal: timeoutController.signal,
    });
  } catch (err) {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
    if (signal?.aborted) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError(`Request to ${endpoint} timed out after 15 seconds.`, {
        isNetworkError: true,
      });
    }
    throw new ApiError(
      `Network error reaching ${endpoint}. Check that the API is online, uses HTTPS if this page is HTTPS, and allows CORS requests with the X-API-Key header.`,
      { isNetworkError: true },
    );
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }

  if (!response.ok) {
    let serverDetail = '';
    try {
      const errBody = await response.json();
      if (errBody && typeof errBody === 'object') {
        if (typeof errBody.detail === 'string') {
          serverDetail = errBody.detail;
        } else if (Array.isArray(errBody.detail)) {
          serverDetail = errBody.detail
            .map((d: { msg?: string; loc?: unknown[] }) =>
              d?.msg ? `${Array.isArray(d.loc) ? `${d.loc.slice(1).join('.')}: ` : ''}${d.msg}` : '',
            )
            .filter(Boolean)
            .join('; ');
        } else if (typeof errBody.error === 'string') {
          serverDetail = errBody.error;
        } else if (typeof errBody.message === 'string') {
          serverDetail = errBody.message;
        }
      }
    } catch {
      // Ignore non-JSON error body
    }

    if (response.status === 401 || response.status === 403) {
      throw new ApiError(
        `Authentication failed (HTTP ${response.status}). Check your X-API-Key in Settings.${serverDetail ? ` (${serverDetail})` : ''}`,
        { status: response.status, isConfigError: true },
      );
    }
    if (response.status === 404) {
      throw new ApiError(
        `Endpoint not found (HTTP 404) at ${endpoint}. Verify your base API URL in Settings.`,
        { status: response.status, isConfigError: true },
      );
    }
    if (response.status === 422) {
      throw new ApiError(
        `The API rejected the input values (HTTP 422).${serverDetail ? ` ${serverDetail}` : ''}`,
        { status: response.status },
      );
    }
    throw new ApiError(
      `API returned HTTP ${response.status}.${serverDetail ? ` ${serverDetail}` : ''}`,
      { status: response.status },
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('The API response was not valid JSON.');
  }

  if (!data || typeof data !== 'object') {
    throw new ApiError('Unexpected API response format. Expected a JSON object.');
  }

  const record = data as Record<string, unknown>;
  const predictedKwh = record.predicted_kwh;
  const estimatedCost = record.estimated_cost;

  if (typeof predictedKwh !== 'number' || !Number.isFinite(predictedKwh)) {
    throw new ApiError('Response is missing a valid numeric "predicted_kwh" field.');
  }

  if (
    estimatedCost !== null &&
    estimatedCost !== undefined &&
    (typeof estimatedCost !== 'number' || !Number.isFinite(estimatedCost))
  ) {
    throw new ApiError('Response field "estimated_cost" must be a number or null.');
  }

  return {
    predicted_kwh: predictedKwh,
    estimated_cost: estimatedCost === undefined ? null : (estimatedCost as number | null),
  };
}

/**
 * Runs async tasks with bounded concurrency while supporting cancellation.
 */
export async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  concurrency: number,
  signal?: AbortSignal,
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let nextIndex = 0;
  let failed = false;

  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, tasks.length)) }, async () => {
    while (nextIndex < tasks.length && !failed) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const current = nextIndex++;
      try {
        results[current] = await tasks[current]();
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  });

  await Promise.all(workers);
  return results;
}
