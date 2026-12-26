import 'dotenv/config';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_TOOL_ROUNDS = 6;
const MAX_TOOL_RESULT_CHARS = 16_000;
const MCP_TIMEOUT_MS = 15_000;
const MCP_PROTOCOL_VERSION = '2025-03-26';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type AuthMode = 'none' | 'bearer' | 'api-key';

interface McpServerConfig {
  url: string;
  authMode?: AuthMode;
  authToken?: string;
  sessionId?: string | null;
}

interface BijliApiConfig {
  apiUrl: string;
  apiKey: string;
}

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ToolTrace {
  id: string;
  name: string;
  displayName: string;
  source: 'mcp' | 'bijli-api';
  arguments: Record<string, unknown>;
  result: string;
  isError: boolean;
  durationMs: number;
}

// ---------------------------------------------------------------------------
// Shared Gemini client (server-side only)
// ---------------------------------------------------------------------------

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable MCP chat.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// ---------------------------------------------------------------------------
// URL validation & SSRF protection
// ---------------------------------------------------------------------------

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    (parts[3] >>> 0)
  );
}

function inCidr4(ip: string, base: string, prefix: number): boolean {
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();

  if (net.isIPv4(ip)) {
    return (
      inCidr4(ip, '0.0.0.0', 8) ||
      inCidr4(ip, '10.0.0.0', 8) ||
      inCidr4(ip, '100.64.0.0', 10) ||
      inCidr4(ip, '127.0.0.0', 8) ||
      inCidr4(ip, '169.254.0.0', 16) ||
      inCidr4(ip, '172.16.0.0', 12) ||
      inCidr4(ip, '192.0.0.0', 24) ||
      inCidr4(ip, '192.0.2.0', 24) ||
      inCidr4(ip, '192.168.0.0', 16) ||
      inCidr4(ip, '198.18.0.0', 15) ||
      inCidr4(ip, '198.51.100.0', 24) ||
      inCidr4(ip, '203.0.113.0', 24) ||
      inCidr4(ip, '224.0.0.0', 4) ||
      inCidr4(ip, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
    if (ip.startsWith('::ffff:')) {
      const tail = ip.slice(7);
      if (net.isIPv4(tail)) return isPrivateOrReservedIp(tail);
    }
    const firstSegment = parseInt(ip.split(':')[0] || '0', 16);
    if ((firstSegment & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
    if ((firstSegment & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstSegment & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }

  return true;
}

async function validateExternalUrl(raw: string): Promise<URL> {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Server URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('Invalid URL format. Include https:// or http://.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not allowed.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === 'metadata' ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Local and internal metadata hostnames are not allowed.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private, loopback, and reserved IP addresses are not allowed.');
    }
    return parsed;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve hostname "${host}".`);
  }

  if (!addresses.length) {
    throw new Error(`Hostname "${host}" did not resolve to any IP address.`);
  }

  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error(
        `Hostname "${host}" resolves to a private or restricted IP address.`,
      );
    }
  }

  return parsed;
}

function normalizeBijliBaseUrl(raw: string): string {
  let cleaned = raw.trim().replace(/\/+$/, '');
  while (/\/predict$/i.test(cleaned)) {
    cleaned = cleaned.replace(/\/predict$/i, '').replace(/\/+$/, '');
  }
  return cleaned;
}

// ---------------------------------------------------------------------------
// MCP Streamable HTTP Client (JSON-RPC 2.0 + SSE frame support)
// ---------------------------------------------------------------------------

function buildMcpHeaders(config: McpServerConfig, sessionId?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };

  const token = typeof config.authToken === 'string' ? config.authToken.trim() : '';
  if (token) {
    if (config.authMode === 'bearer') {
      headers.Authorization = token.toLowerCase().startsWith('bearer ')
        ? token
        : `Bearer ${token}`;
    } else if (config.authMode === 'api-key') {
      headers['X-API-Key'] = token;
    }
  }

  if (sessionId) {
    headers['mcp-session-id'] = sessionId;
  }

  return headers;
}

function extractJsonRpcFromSse(sseText: string, expectedId: number | string): Record<string, unknown> | null {
  const events = sseText.split(/\r?\n\r?\n/);
  let lastParsed: Record<string, unknown> | null = null;

  for (const event of events) {
    const dataLines = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart());

    if (dataLines.length === 0) continue;
    const payload = dataLines.join('\n').trim();
    if (!payload || payload === '[DONE]') continue;

    try {
      const parsed = JSON.parse(payload) as Record<string, unknown>;
      lastParsed = parsed;
      if (parsed && parsed.id === expectedId) {
        return parsed;
      }
    } catch {
      // Skip non-JSON SSE event
    }
  }

  return lastParsed;
}

async function mcpJsonRpc(
  config: McpServerConfig,
  method: string,
  params: Record<string, unknown> | undefined,
  sessionId: string | null,
  options?: { isNotification?: boolean; id?: number },
): Promise<{ result: Record<string, unknown> | null; sessionId: string | null }> {
  const validatedUrl = await validateExternalUrl(config.url);
  const rpcId = options?.id ?? Date.now();
  const body: Record<string, unknown> = {
    jsonrpc: '2.0',
    method,
    ...(params !== undefined ? { params } : {}),
  };
  if (!options?.isNotification) {
    body.id = rpcId;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MCP_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(validatedUrl.toString(), {
      method: 'POST',
      headers: buildMcpHeaders(config, sessionId),
      body: JSON.stringify(body),
      redirect: 'error',
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`MCP server timed out after ${MCP_TIMEOUT_MS / 1000}s calling "${method}".`);
    }
    throw new Error(
      `Unable to connect to MCP server: ${err instanceof Error ? err.message : 'Network error'}`,
    );
  } finally {
    clearTimeout(timeout);
  }

  const nextSessionId = response.headers.get('mcp-session-id') ?? sessionId;

  if (options?.isNotification) {
    return { result: null, sessionId: nextSessionId };
  }

  if (!response.ok) {
    let detail = '';
    try {
      const txt = (await response.text()).slice(0, 400);
      if (txt) detail = ` — ${txt}`;
    } catch {
      // ignore
    }
    throw new Error(`MCP server returned HTTP ${response.status}${detail}`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  if (rawText.length > 2_000_000) {
    throw new Error('MCP server response exceeded 2 MB safety limit.');
  }

  let jsonRpcPayload: Record<string, unknown> | null = null;
  if (contentType.includes('text/event-stream')) {
    jsonRpcPayload = extractJsonRpcFromSse(rawText, rpcId);
  } else if (rawText.trim()) {
    try {
      jsonRpcPayload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new Error('MCP server returned invalid JSON.');
    }
  }

  if (!jsonRpcPayload) {
    throw new Error(`MCP server returned an empty response for "${method}".`);
  }

  if (jsonRpcPayload.error && typeof jsonRpcPayload.error === 'object') {
    const errObj = jsonRpcPayload.error as Record<string, unknown>;
    const msg = typeof errObj.message === 'string' ? errObj.message : 'JSON-RPC error';
    const code = errObj.code !== undefined ? ` (${String(errObj.code)})` : '';
    throw new Error(`MCP error${code}: ${msg}`);
  }

  const result =
    jsonRpcPayload.result && typeof jsonRpcPayload.result === 'object'
      ? (jsonRpcPayload.result as Record<string, unknown>)
      : null;

  return { result, sessionId: nextSessionId };
}

async function connectAndListMcpTools(config: McpServerConfig) {
  // 1. Initialize handshake
  const initRes = await mcpJsonRpc(
    config,
    'initialize',
    {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: { tools: {} },
      clientInfo: { name: 'bijli-predictor-web', version: '1.0.0' },
    },
    null,
    { id: 1 },
  );

  const sessionId = initRes.sessionId;
  const serverInfo =
    initRes.result?.serverInfo && typeof initRes.result.serverInfo === 'object'
      ? (initRes.result.serverInfo as { name?: string; version?: string })
      : null;
  const protocolVersion =
    typeof initRes.result?.protocolVersion === 'string'
      ? initRes.result.protocolVersion
      : MCP_PROTOCOL_VERSION;

  // 2. Best-effort notifications/initialized (some stateless servers accept or ignore)
  try {
    await mcpJsonRpc(config, 'notifications/initialized', undefined, sessionId, {
      isNotification: true,
    });
  } catch {
    // Non-fatal for stateless MCP HTTP endpoints
  }

  // 3. List tools
  const listRes = await mcpJsonRpc(config, 'tools/list', {}, sessionId, { id: 2 });
  const rawTools = Array.isArray(listRes.result?.tools) ? listRes.result.tools : [];
  const tools: McpTool[] = rawTools
    .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object' && typeof (t as Record<string, unknown>).name === 'string')
    .map((t) => ({
      name: String(t.name),
      description: typeof t.description === 'string' ? t.description : '',
      inputSchema:
        t.inputSchema && typeof t.inputSchema === 'object'
          ? (t.inputSchema as Record<string, unknown>)
          : undefined,
    }));

  return {
    connected: true,
    sessionId: listRes.sessionId ?? sessionId,
    protocolVersion,
    serverInfo: {
      name: serverInfo?.name || 'MCP Server',
      version: serverInfo?.version || '',
    },
    tools,
  };
}

function formatMcpToolResult(result: Record<string, unknown> | null): { text: string; isError: boolean } {
  if (!result) return { text: 'Tool completed with no output.', isError: false };
  const isError = Boolean(result.isError);

  if (Array.isArray(result.content)) {
    const parts: string[] = [];
    for (const item of result.content) {
      if (item && typeof item === 'object') {
        const block = item as Record<string, unknown>;
        if (block.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        } else {
          parts.push(JSON.stringify(block));
        }
      }
    }
    if (parts.length > 0) {
      return { text: truncateText(parts.join('\n')), isError };
    }
  }

  if (result.structuredContent !== undefined) {
    return { text: truncateText(JSON.stringify(result.structuredContent, null, 2)), isError };
  }

  return { text: truncateText(JSON.stringify(result, null, 2)), isError };
}

function truncateText(text: string): string {
  if (text.length <= MAX_TOOL_RESULT_CHARS) return text;
  return `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n... [truncated ${text.length - MAX_TOOL_RESULT_CHARS} chars]`;
}

// ---------------------------------------------------------------------------
// Schema sanitization & built-in Bijli API tool bridge
// ---------------------------------------------------------------------------

function sanitizeJsonSchema(node: unknown): Record<string, unknown> | undefined {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return undefined;
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  const allowedTypes = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean']);
  if (typeof src.type === 'string' && allowedTypes.has(src.type)) {
    out.type = src.type;
  } else if (Array.isArray(src.type)) {
    const firstValid = src.type.find((t) => typeof t === 'string' && allowedTypes.has(t));
    if (typeof firstValid === 'string') out.type = firstValid;
  }

  if (typeof src.description === 'string') {
    out.description = src.description.slice(0, 500);
  }

  if (Array.isArray(src.enum) && src.enum.length > 0) {
    out.enum = src.enum.filter(
      (v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean',
    );
  }

  if (src.type === 'array' || out.type === 'array') {
    const itemSchema = sanitizeJsonSchema(src.items);
    out.items = itemSchema ?? { type: 'string' };
  }

  if (src.properties && typeof src.properties === 'object' && !Array.isArray(src.properties)) {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(src.properties as Record<string, unknown>)) {
      const sanitizedChild = sanitizeJsonSchema(v);
      if (sanitizedChild) {
        props[k] = sanitizedChild;
      }
    }
    if (Object.keys(props).length > 0) {
      out.type = 'object';
      out.properties = props;
      if (Array.isArray(src.required)) {
        const req = src.required.filter(
          (name): name is string => typeof name === 'string' && name in props,
        );
        if (req.length > 0) out.required = req;
      }
    }
  }

  if (out.type === 'object' && !out.properties) {
    // Interactions API requires non-empty properties on object schemas
    return undefined;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeFunctionName(raw: string, used: Set<string>): string {
  let clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 56);
  if (!clean) clean = 'tool';
  if (/^[0-9-]/.test(clean)) clean = `t_${clean}`;
  let candidate = clean;
  let counter = 2;
  while (used.has(candidate)) {
    candidate = `${clean}_${counter++}`;
  }
  used.add(candidate);
  return candidate;
}

async function callBijliPredictApi(
  bijliApi: BijliApiConfig,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const baseUrl = normalizeBijliBaseUrl(bijliApi.apiUrl);
  const validated = await validateExternalUrl(baseUrl);
  const apiKey = bijliApi.apiKey.trim();
  if (!apiKey) {
    throw new Error('Bijli API key is empty.');
  }

  const acUnits = Number(payload.ac_units ?? 0);
  const sanitizedPayload: Record<string, number> = {
    month: Number(payload.month),
    avg_temp_c: Number(payload.avg_temp_c),
    household_size: Number(payload.household_size),
    rooms: Number(payload.rooms),
    ac_units: acUnits,
    inverter_ac: acUnits === 0 ? 0 : Number(payload.inverter_ac ? 1 : 0),
    ac_hours_per_day: acUnits === 0 ? 0 : Number(payload.ac_hours_per_day ?? 0),
    fans: Number(payload.fans),
    refrigerators: Number(payload.refrigerators),
    water_pump_hours_per_day: Number(payload.water_pump_hours_per_day),
  };

  if (payload.rate_per_unit !== undefined && payload.rate_per_unit !== null && payload.rate_per_unit !== '') {
    const rate = Number(payload.rate_per_unit);
    if (Number.isFinite(rate) && rate > 0) {
      sanitizedPayload.rate_per_unit = rate;
    }
  }

  const endpoint = `${validated.toString().replace(/\/+$/, '')}/predict`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MCP_TIMEOUT_MS);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
      },
      body: JSON.stringify(sanitizedPayload),
      redirect: 'error',
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Bijli API returned HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    return JSON.parse(text) as Record<string, unknown>;
  } finally {
    clearTimeout(timeout);
  }
}

const BIJLI_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'predict_electricity',
    description:
      'Predict monthly household electricity usage (predicted_kwh) and optional cost in Rs (estimated_cost) using the user-configured Bijli Predictor API.',
    parameters: {
      type: 'object',
      properties: {
        month: { type: 'integer', description: 'Month number 1 to 12.' },
        avg_temp_c: { type: 'number', description: 'Average temperature in Celsius (-5 to 50).' },
        household_size: { type: 'integer', description: 'Number of household members (1 to 10).' },
        rooms: { type: 'integer', description: 'Number of rooms (1 to 8).' },
        ac_units: { type: 'integer', description: 'Number of AC units (0 to 4). If 0, inverter_ac and ac_hours_per_day are forced to 0.' },
        inverter_ac: { type: 'integer', description: '1 for inverter AC, 0 for non-inverter AC.' },
        ac_hours_per_day: { type: 'number', description: 'Daily AC hours (0 to 16).' },
        fans: { type: 'integer', description: 'Number of fans (1 to 12).' },
        refrigerators: { type: 'integer', description: 'Number of refrigerators (0 to 2).' },
        water_pump_hours_per_day: { type: 'number', description: 'Daily water pump hours (0 to 3).' },
        rate_per_unit: { type: 'number', description: 'Optional electricity tariff rate in Rs/kWh (> 0).' },
      },
      required: [
        'month',
        'avg_temp_c',
        'household_size',
        'rooms',
        'ac_units',
        'inverter_ac',
        'ac_hours_per_day',
        'fans',
        'refrigerators',
        'water_pump_hours_per_day',
      ],
    },
  },
  {
    type: 'function' as const,
    name: 'compare_ac_types',
    description:
      'Compare monthly electricity use between inverter AC (1) and non-inverter AC (0) using two real calls to the user-configured Bijli Predictor API.',
    parameters: {
      type: 'object',
      properties: {
        month: { type: 'integer', description: 'Month number 1 to 12.' },
        avg_temp_c: { type: 'number', description: 'Average temperature in Celsius (-5 to 50).' },
        household_size: { type: 'integer', description: 'Number of household members (1 to 10).' },
        rooms: { type: 'integer', description: 'Number of rooms (1 to 8).' },
        ac_units: { type: 'integer', description: 'Number of AC units to compare (1 to 4).' },
        ac_hours_per_day: { type: 'number', description: 'Daily AC hours (0 to 16).' },
        fans: { type: 'integer', description: 'Number of fans (1 to 12).' },
        refrigerators: { type: 'integer', description: 'Number of refrigerators (0 to 2).' },
        water_pump_hours_per_day: { type: 'number', description: 'Daily water pump hours (0 to 3).' },
        rate_per_unit: { type: 'number', description: 'Optional tariff rate in Rs/kWh (> 0).' },
      },
      required: [
        'month',
        'avg_temp_c',
        'household_size',
        'rooms',
        'ac_units',
        'ac_hours_per_day',
        'fans',
        'refrigerators',
        'water_pump_hours_per_day',
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Connect & discover tools on a remote MCP server
  app.post('/api/mcp/connect', async (req: ExpressRequest, res: ExpressResponse) => {
    try {
      const body = req.body as Partial<McpServerConfig>;
      if (!body?.url || typeof body.url !== 'string') {
        res.status(400).json({ error: 'MCP server URL is required.' });
        return;
      }
      const config: McpServerConfig = {
        url: body.url.trim(),
        authMode:
          body.authMode === 'bearer' || body.authMode === 'api-key' ? body.authMode : 'none',
        authToken: typeof body.authToken === 'string' ? body.authToken : '',
      };
      const result = await connectAndListMcpTools(config);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to connect to MCP server.',
      });
    }
  });

  // Directly execute a single MCP tool (manual tool tester)
  app.post('/api/mcp/call-tool', async (req: ExpressRequest, res: ExpressResponse) => {
    const start = Date.now();
    try {
      const { mcpConfig, toolName, arguments: args } = req.body as {
        mcpConfig?: Partial<McpServerConfig>;
        toolName?: string;
        arguments?: Record<string, unknown>;
      };

      if (!mcpConfig?.url || typeof mcpConfig.url !== 'string') {
        res.status(400).json({ error: 'MCP server URL is required.' });
        return;
      }
      if (!toolName || typeof toolName !== 'string') {
        res.status(400).json({ error: 'Tool name is required.' });
        return;
      }

      const config: McpServerConfig = {
        url: mcpConfig.url.trim(),
        authMode:
          mcpConfig.authMode === 'bearer' || mcpConfig.authMode === 'api-key'
            ? mcpConfig.authMode
            : 'none',
        authToken: typeof mcpConfig.authToken === 'string' ? mcpConfig.authToken : '',
        sessionId: typeof mcpConfig.sessionId === 'string' ? mcpConfig.sessionId : null,
      };

      const callRes = await mcpJsonRpc(
        config,
        'tools/call',
        {
          name: toolName,
          arguments: args && typeof args === 'object' ? args : {},
        },
        config.sessionId ?? null,
      );

      const formatted = formatMcpToolResult(callRes.result);
      res.json({
        result: formatted.text,
        isError: formatted.isError,
        sessionId: callRes.sessionId,
        durationMs: Date.now() - start,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Tool call failed.',
        durationMs: Date.now() - start,
      });
    }
  });

  // Streaming SSE MCP Client Chat powered by Gemini Interactions API
  app.post('/api/mcp/chat', async (req: ExpressRequest, res: ExpressResponse) => {
    const writeEvent = (event: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    };

    try {
      const {
        messages,
        mcpConfig,
        mcpTools,
        includeBijliApi,
        bijliApiConfig,
        householdContext,
      } = req.body as {
        messages?: ChatHistoryMessage[];
        mcpConfig?: Partial<McpServerConfig> | null;
        mcpTools?: McpTool[];
        includeBijliApi?: boolean;
        bijliApiConfig?: Partial<BijliApiConfig> | null;
        householdContext?: Record<string, unknown> | null;
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Messages array is required.' });
        return;
      }

      const cleanMessages = messages
        .slice(-20)
        .filter(
          (m): m is ChatHistoryMessage =>
            Boolean(m) &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0,
        )
        .map((m) => ({
          role: m.role,
          content: m.content.slice(0, 8000),
        }));

      if (cleanMessages.length === 0 || cleanMessages[cleanMessages.length - 1].role !== 'user') {
        res.status(400).json({ error: 'The latest message must be a non-empty user message.' });
        return;
      }

      const ai = createGeminiClient();

      // Build unified tool registry
      const usedNames = new Set<string>();
      const toolRegistry = new Map<
        string,
        {
          source: 'mcp' | 'bijli-api';
          originalName: string;
        }
      >();
      const geminiTools: Array<Record<string, unknown>> = [];

      const hasBijliTools =
        Boolean(includeBijliApi) &&
        typeof bijliApiConfig?.apiUrl === 'string' &&
        bijliApiConfig.apiUrl.trim() !== '' &&
        typeof bijliApiConfig?.apiKey === 'string' &&
        bijliApiConfig.apiKey.trim() !== '';

      if (hasBijliTools) {
        for (const decl of BIJLI_TOOL_DECLARATIONS) {
          const safeName = sanitizeFunctionName(decl.name, usedNames);
          toolRegistry.set(safeName, { source: 'bijli-api', originalName: decl.name });
          geminiTools.push({ ...decl, name: safeName });
        }
      }

      const activeMcpConfig: McpServerConfig | null =
        mcpConfig?.url && typeof mcpConfig.url === 'string' && mcpConfig.url.trim()
          ? {
              url: mcpConfig.url.trim(),
              authMode:
                mcpConfig.authMode === 'bearer' || mcpConfig.authMode === 'api-key'
                  ? mcpConfig.authMode
                  : 'none',
              authToken: typeof mcpConfig.authToken === 'string' ? mcpConfig.authToken : '',
              sessionId: typeof mcpConfig.sessionId === 'string' ? mcpConfig.sessionId : null,
            }
          : null;

      if (activeMcpConfig && Array.isArray(mcpTools)) {
        for (const t of mcpTools.slice(0, 50)) {
          if (!t || typeof t.name !== 'string') continue;
          const safeName = sanitizeFunctionName(t.name, usedNames);
          toolRegistry.set(safeName, { source: 'mcp', originalName: t.name });
          const sanitizedSchema = sanitizeJsonSchema(t.inputSchema);
          const decl: Record<string, unknown> = {
            type: 'function',
            name: safeName,
            description: (t.description || `MCP tool: ${t.name}`).slice(0, 1000),
          };
          if (sanitizedSchema && sanitizedSchema.type === 'object') {
            decl.parameters = sanitizedSchema;
          }
          geminiTools.push(decl);
        }
      }

      // Start SSE response stream
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const contextLine =
        householdContext && typeof householdContext === 'object'
          ? `\nCurrent Household Inputs from the user's sidebar (use when relevant): ${JSON.stringify(householdContext)}`
          : '';

      const systemInstruction = [
        'You are the MCP Client Assistant inside Bijli Predictor, a monthly household electricity estimator.',
        'Use the connected MCP or Bijli API tools whenever the user asks for predictions, comparisons, calculations, or live data.',
        'CRITICAL: Never fabricate, estimate, or guess predicted kWh or Rs electricity costs yourself. Only report numerical predictions returned by a real tool call. If no prediction tool is connected, explain clearly that they need to connect an MCP server or enable the configured Bijli API tools.',
        'Keep responses clear, concise, well-structured, and formatted cleanly with Markdown.',
        contextLine,
      ]
        .filter(Boolean)
        .join('\n');

      // Convert conversation history to stateless Interactions API steps
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let conversationInput: any[] = cleanMessages.map((m) =>
        m.role === 'user'
          ? { type: 'user_input', content: [{ type: 'text', text: m.content }] }
          : { type: 'model_output', content: [{ type: 'text', text: m.content }] },
      );

      let currentSessionId = activeMcpConfig?.sessionId ?? null;
      const executedTraces: ToolTrace[] = [];
      let finalAnswer = '';

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        writeEvent({
          type: 'status',
          message: round === 0 ? 'Thinking...' : 'Analyzing tool output...',
        });

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: conversationInput,
          system_instruction: systemInstruction,
          ...(geminiTools.length > 0 ? { tools: geminiTools as never } : {}),
          store: false,
        });

        const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
        const functionCalls = steps.filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call',
        );

        if (functionCalls.length === 0) {
          finalAnswer = interaction.output_text?.trim() || 'No response text was returned.';
          break;
        }

        // Preserve full interaction steps (including thought signatures) for stateless continuation
        conversationInput = [...conversationInput, ...steps];

        const functionResultSteps: Array<{
          type: 'function_result';
          call_id: string;
          name: string;
          result: string;
        }> = [];

        for (const call of functionCalls) {
          const entry = toolRegistry.get(call.name);
          const args =
            call.arguments && typeof call.arguments === 'object' ? call.arguments : {};
          const displayName = entry?.originalName ?? call.name;
          const source = entry?.source ?? 'mcp';
          const start = Date.now();

          writeEvent({
            type: 'tool_start',
            id: call.id,
            name: displayName,
            source,
            arguments: args,
          });

          let resultText = '';
          let isError = false;

          try {
            if (!entry) {
              throw new Error(`Unknown tool "${call.name}".`);
            }
            if (entry.source === 'bijli-api') {
              if (!bijliApiConfig?.apiUrl || !bijliApiConfig?.apiKey) {
                throw new Error('Bijli API URL or key is not configured.');
              }
              if (entry.originalName === 'predict_electricity') {
                const out = await callBijliPredictApi(
                  { apiUrl: bijliApiConfig.apiUrl, apiKey: bijliApiConfig.apiKey },
                  args,
                );
                resultText = truncateText(JSON.stringify(out, null, 2));
              } else if (entry.originalName === 'compare_ac_types') {
                const units = Math.max(1, Number(args.ac_units ?? 1));
                const [inv, nonInv] = await Promise.all([
                  callBijliPredictApi(
                    { apiUrl: bijliApiConfig.apiUrl, apiKey: bijliApiConfig.apiKey },
                    { ...args, ac_units: units, inverter_ac: 1 },
                  ),
                  callBijliPredictApi(
                    { apiUrl: bijliApiConfig.apiUrl, apiKey: bijliApiConfig.apiKey },
                    { ...args, ac_units: units, inverter_ac: 0 },
                  ),
                ]);
                const invKwh = Number(inv.predicted_kwh);
                const nonKwh = Number(nonInv.predicted_kwh);
                const savedKwh =
                  Number.isFinite(nonKwh) && Number.isFinite(invKwh)
                    ? Number((nonKwh - invKwh).toFixed(2))
                    : null;
                resultText = truncateText(
                  JSON.stringify(
                    {
                      ac_units: units,
                      ac_hours_per_day: Number(args.ac_hours_per_day ?? 0),
                      inverter: inv,
                      non_inverter: nonInv,
                      saved_kwh_per_month: savedKwh,
                    },
                    null,
                    2,
                  ),
                );
              } else {
                throw new Error(`Unsupported Bijli API tool "${entry.originalName}".`);
              }
            } else {
              if (!activeMcpConfig) {
                throw new Error('MCP server is not connected.');
              }
              const callRes = await mcpJsonRpc(
                activeMcpConfig,
                'tools/call',
                { name: entry.originalName, arguments: args },
                currentSessionId,
              );
              currentSessionId = callRes.sessionId ?? currentSessionId;
              const formatted = formatMcpToolResult(callRes.result);
              resultText = formatted.text;
              isError = formatted.isError;
            }
          } catch (toolErr) {
            isError = true;
            resultText =
              toolErr instanceof Error ? toolErr.message : 'Tool execution failed.';
          }

          const durationMs = Date.now() - start;
          const trace: ToolTrace = {
            id: call.id,
            name: call.name,
            displayName,
            source,
            arguments: args,
            result: resultText,
            isError,
            durationMs,
          };
          executedTraces.push(trace);

          writeEvent({ type: 'tool_done', trace });

          functionResultSteps.push({
            type: 'function_result',
            call_id: call.id,
            name: call.name,
            result: isError ? JSON.stringify({ error: resultText }) : resultText,
          });
        }

        conversationInput = [...conversationInput, ...functionResultSteps];

        if (round === MAX_TOOL_ROUNDS - 1) {
          finalAnswer =
            'Reached the maximum number of tool calls for this turn. Here are the tool outputs gathered above.';
        }
      }

      writeEvent({
        type: 'done',
        reply: finalAnswer,
        toolTraces: executedTraces,
        sessionId: currentSessionId,
      });
      res.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected server error.';
      if (!res.headersSent) {
        res.status(500).json({ error: msg });
      } else {
        writeEvent({ type: 'error', error: msg });
        res.end();
      }
    }
  });

  // Mount Vite middleware in dev, or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Bijli Predictor server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
