import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Plug,
  Send,
  Settings,
  Square,
  Trash2,
  Unplug,
  Wrench,
} from 'lucide-react';
import type {
  ApiSettings,
  McpAuthMode,
  McpChatMessage,
  McpConnectionSettings,
  McpServerInfo,
  McpToolInfo,
  McpToolTrace,
  PredictionPayload,
} from '../types';
import {
  clearMcpSettings,
  loadMcpSettings,
  saveMcpSettings,
} from '../utils/storage';
import { SafeMarkdown } from './SafeMarkdown';

interface McpChatTabProps {
  apiSettings: ApiSettings;
  householdPayload: PredictionPayload;
  hasApiConfig: boolean;
  onOpenSettings: () => void;
}

const BIJLI_TOOL_NAMES = [
  {
    name: 'predict_electricity',
    description: 'Calls POST /predict with household parameters.',
  },
  {
    name: 'compare_ac_types',
    description: 'Compares inverter (1) vs non-inverter (0) AC via two real /predict calls.',
  },
];

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function ToolTraceRow({ trace }: { trace: McpToolTrace }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-[#243444] bg-slate-50/70 dark:bg-[#0B1117] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-100/80 dark:hover:bg-[#131E29] transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Wrench
            className="h-3.5 w-3.5 shrink-0 text-slate-400"
            aria-hidden="true"
          />
          <span className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
            {trace.displayName}
          </span>
          <span className="text-slate-400 shrink-0">·</span>
          <span className="text-slate-500 dark:text-slate-400 shrink-0">
            {trace.source === 'bijli-api' ? 'Bijli API' : 'MCP'}
          </span>
          <span className="text-slate-400 shrink-0">·</span>
          <span
            className={`font-medium shrink-0 ${
              trace.isError
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {trace.isError ? 'Error' : 'OK'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="font-mono tabular-nums text-[11px] text-slate-400">
            {trace.durationMs} ms
          </span>
          {open ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          )}
        </div>
      </button>

      {open && (
        <div className="border-t border-slate-200 dark:border-[#243444] p-3 space-y-2.5 text-xs">
          <div>
            <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Arguments
            </p>
            <pre className="overflow-x-auto rounded border border-slate-200/80 dark:border-[#1E2C3A] bg-white dark:bg-[#0F1720] p-2 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
              {JSON.stringify(trace.arguments, null, 2)}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Output
            </p>
            <pre className="max-h-56 overflow-auto rounded border border-slate-200/80 dark:border-[#1E2C3A] bg-white dark:bg-[#0F1720] p-2 font-mono text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
              {trace.result}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

export function McpChatTab({
  apiSettings,
  householdPayload,
  hasApiConfig,
  onOpenSettings,
}: McpChatTabProps) {
  const [mcpConfig, setMcpConfig] = useState<McpConnectionSettings>(() => loadMcpSettings());
  const [showAuthToken, setShowAuthToken] = useState(false);

  const [connecting, setConnecting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [serverInfo, setServerInfo] = useState<McpServerInfo | null>(null);
  const [tools, setTools] = useState<McpToolInfo[]>([]);

  const [includeBijliApi, setIncludeBijliApi] = useState<boolean>(hasApiConfig);
  const [shareContext, setShareContext] = useState<boolean>(true);

  const [expandedTool, setExpandedTool] = useState<string | null>(null);
  const [manualArgs, setManualArgs] = useState<string>('{}');
  const [manualRunning, setManualRunning] = useState(false);
  const [manualOutput, setManualOutput] = useState<{ text: string; isError: boolean; durationMs?: number } | null>(null);

  const [messages, setMessages] = useState<McpChatMessage[]>([]);
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [liveTraces, setLiveTraces] = useState<McpToolTrace[]>([]);
  const [livePendingCalls, setLivePendingCalls] = useState<Array<{ id: string; name: string; source: 'mcp' | 'bijli-api' }>>([]);
  const [chatError, setChatError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveMcpSettings(mcpConfig);
  }, [mcpConfig]);

  useEffect(() => {
    if (hasApiConfig && !includeBijliApi && !connected) {
      setIncludeBijliApi(true);
    }
  }, [hasApiConfig, includeBijliApi, connected]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending, liveTraces.length, livePendingCalls.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const activeToolCount = useMemo(() => {
    let count = connected ? tools.length : 0;
    if (includeBijliApi && hasApiConfig) count += BIJLI_TOOL_NAMES.length;
    return count;
  }, [connected, tools.length, includeBijliApi, hasApiConfig]);

  const handleConnect = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const url = mcpConfig.url.trim();
    if (!url) {
      setConnectError('Enter a remote MCP server URL first.');
      return;
    }

    setConnecting(true);
    setConnectError(null);
    try {
      const res = await fetch('/api/mcp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          authMode: mcpConfig.authMode,
          authToken: mcpConfig.authToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Connection failed (HTTP ${res.status}).`);
      }

      setConnected(true);
      setSessionId(data.sessionId ?? null);
      setServerInfo({
        name: data.serverInfo?.name || 'MCP Server',
        version: data.serverInfo?.version || '',
        protocolVersion: data.protocolVersion || '',
      });
      setTools(Array.isArray(data.tools) ? data.tools : []);
      setExpandedTool(null);
      setManualOutput(null);
    } catch (err) {
      setConnected(false);
      setServerInfo(null);
      setTools([]);
      setSessionId(null);
      setConnectError(err instanceof Error ? err.message : 'Unable to connect to MCP server.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setConnected(false);
    setSessionId(null);
    setServerInfo(null);
    setTools([]);
    setConnectError(null);
    setExpandedTool(null);
    setManualOutput(null);
  };

  const handleClearMcpConfig = () => {
    handleDisconnect();
    setMcpConfig({ url: '', authMode: 'none', authToken: '' });
    clearMcpSettings();
  };

  const handleToggleToolExpand = (tool: McpToolInfo) => {
    if (expandedTool === tool.name) {
      setExpandedTool(null);
      setManualOutput(null);
      return;
    }
    setExpandedTool(tool.name);
    setManualOutput(null);
    // Pre-fill JSON skeleton from schema required properties if available
    const schema = tool.inputSchema;
    if (schema && typeof schema.properties === 'object' && schema.properties) {
      const sample: Record<string, string | number | boolean> = {};
      const req = Array.isArray(schema.required) ? schema.required : [];
      for (const [key, def] of Object.entries(schema.properties as Record<string, { type?: string }>)) {
        if (!req.includes(key) && Object.keys(sample).length >= 5) continue;
        if (def?.type === 'number' || def?.type === 'integer') sample[key] = 0;
        else if (def?.type === 'boolean') sample[key] = false;
        else sample[key] = '';
      }
      setManualArgs(JSON.stringify(sample, null, 2));
    } else {
      setManualArgs('{}');
    }
  };

  const handleRunManualTool = async (toolName: string) => {
    let parsedArgs: Record<string, unknown> = {};
    try {
      const val = manualArgs.trim() ? JSON.parse(manualArgs) : {};
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        setManualOutput({ text: 'Arguments must be a JSON object.', isError: true });
        return;
      }
      parsedArgs = val as Record<string, unknown>;
    } catch {
      setManualOutput({ text: 'Invalid JSON in arguments box.', isError: true });
      return;
    }

    setManualRunning(true);
    setManualOutput(null);
    try {
      const res = await fetch('/api/mcp/call-tool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mcpConfig: {
            url: mcpConfig.url.trim(),
            authMode: mcpConfig.authMode,
            authToken: mcpConfig.authToken,
            sessionId,
          },
          toolName,
          arguments: parsedArgs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setManualOutput({
          text: data?.error || `HTTP ${res.status}`,
          isError: true,
          durationMs: data?.durationMs,
        });
        return;
      }
      if (data.sessionId) setSessionId(data.sessionId);
      setManualOutput({
        text: String(data.result ?? ''),
        isError: Boolean(data.isError),
        durationMs: data.durationMs,
      });
    } catch (err) {
      setManualOutput({
        text: err instanceof Error ? err.message : 'Network error calling tool.',
        isError: true,
      });
    } finally {
      setManualRunning(false);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? composer).trim();
    if (!text || sending) return;

    setChatError(null);
    const userMsg: McpChatMessage = {
      id: makeId(),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setComposer('');
    setSending(true);
    setLiveStatus('Thinking...');
    setLiveTraces([]);
    setLivePendingCalls([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/mcp/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          mcpConfig: connected
            ? {
                url: mcpConfig.url.trim(),
                authMode: mcpConfig.authMode,
                authToken: mcpConfig.authToken,
                sessionId,
              }
            : null,
          mcpTools: connected ? tools : [],
          includeBijliApi: includeBijliApi && hasApiConfig,
          bijliApiConfig: includeBijliApi && hasApiConfig ? apiSettings : null,
          householdContext: shareContext ? householdPayload : null,
        }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok) {
        const errData = contentType.includes('application/json') ? await res.json() : null;
        throw new Error(errData?.error || `Chat request failed (HTTP ${res.status}).`);
      }

      if (!res.body) {
        throw new Error('Streaming response body unavailable.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalReply = '';
      let collectedTraces: McpToolTrace[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame
            .split('\n')
            .find((l) => l.startsWith('data:'));
          if (!line) continue;
          const rawJson = line.slice(5).trim();
          if (!rawJson) continue;

          let evt: Record<string, unknown>;
          try {
            evt = JSON.parse(rawJson) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (evt.type === 'status' && typeof evt.message === 'string') {
            setLiveStatus(evt.message);
          } else if (evt.type === 'tool_start') {
            const id = String(evt.id ?? makeId());
            const name = String(evt.name ?? 'tool');
            const source = evt.source === 'bijli-api' ? 'bijli-api' : 'mcp';
            setLiveStatus(`Calling ${name}...`);
            setLivePendingCalls((prev) => [...prev, { id, name, source }]);
          } else if (evt.type === 'tool_done' && evt.trace) {
            const trace = evt.trace as McpToolTrace;
            collectedTraces = [...collectedTraces, trace];
            setLiveTraces(collectedTraces);
            setLivePendingCalls((prev) => prev.filter((c) => c.id !== trace.id));
          } else if (evt.type === 'done') {
            finalReply = typeof evt.reply === 'string' ? evt.reply : '';
            if (Array.isArray(evt.toolTraces)) {
              collectedTraces = evt.toolTraces as McpToolTrace[];
            }
            if (typeof evt.sessionId === 'string') {
              setSessionId(evt.sessionId);
            }
          } else if (evt.type === 'error') {
            throw new Error(typeof evt.error === 'string' ? evt.error : 'Server error.');
          }
        }
      }

      const assistantMsg: McpChatMessage = {
        id: makeId(),
        role: 'assistant',
        content: finalReply || 'Completed without text output.',
        createdAt: new Date().toISOString(),
        toolTraces: collectedTraces,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      if (controller.signal.aborted) {
        setChatError('Request cancelled.');
      } else {
        const msg = err instanceof Error ? err.message : 'Unexpected chat error.';
        setChatError(msg);
      }
    } finally {
      setSending(false);
      setLiveStatus('');
      setLivePendingCalls([]);
      setLiveTraces([]);
      abortRef.current = null;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const starterPrompts = connected
    ? [
        'List the connected MCP tools and explain what each one does.',
        'Predict my monthly electricity usage using my current household inputs.',
        'Compare inverter vs non-inverter AC for my current inputs.',
      ]
    : [
        'Predict my monthly electricity bill for the current household inputs.',
        'Compare inverter vs non-inverter AC savings per month.',
        'What are practical ways to cut consumption for my current household profile?',
      ];

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[330px_minmax(0,1fr)] xl:grid-cols-[350px_minmax(0,1fr)] lg:gap-8 items-start panel-enter">
      {/* Left pane: MCP Server connection & discovered tools */}
      <aside className="rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] overflow-hidden lg:sticky lg:top-[88px]">
        <div className="border-b border-slate-200 dark:border-[#22303E] px-5 py-3.5 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              MCP Client Connection
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Streamable HTTP · JSON-RPC 2.0
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              connected
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {connected && (
              <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
            )}
            <span>{connected ? 'Connected' : 'Idle'}</span>
          </span>
        </div>

        <div className="p-5 space-y-5 lg:max-h-[calc(100vh-165px)] lg:overflow-y-auto">
          {/* Remote MCP server form */}
          <form onSubmit={handleConnect} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="mcp-server-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                MCP Server URL
              </label>
              <input
                id="mcp-server-url"
                type="text"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="https://your-mcp-server.example.com/mcp"
                value={mcpConfig.url}
                disabled={connected || connecting}
                onChange={(e) => {
                  setMcpConfig((prev) => ({ ...prev, url: e.target.value }));
                  setConnectError(null);
                }}
                className="h-9 w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] px-3 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-1 gap-2">
              <label
                htmlFor="mcp-auth-mode"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Authentication header
              </label>
              <select
                id="mcp-auth-mode"
                value={mcpConfig.authMode}
                disabled={connected || connecting}
                onChange={(e) =>
                  setMcpConfig((prev) => ({
                    ...prev,
                    authMode: e.target.value as McpAuthMode,
                  }))
                }
                className="h-9 w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] px-2.5 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <option value="none">None</option>
                <option value="bearer">Authorization: Bearer</option>
                <option value="api-key">X-API-Key</option>
              </select>

              {mcpConfig.authMode !== 'none' && (
                <div className="relative">
                  <input
                    type={showAuthToken ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={
                      mcpConfig.authMode === 'bearer'
                        ? 'Bearer token'
                        : 'API key value'
                    }
                    value={mcpConfig.authToken}
                    disabled={connected || connecting}
                    onChange={(e) =>
                      setMcpConfig((prev) => ({ ...prev, authToken: e.target.value }))
                    }
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] py-2 pr-9 pl-3 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthToken((s) => !s)}
                    aria-label={showAuthToken ? 'Hide token' : 'Show token'}
                    className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showAuthToken ? (
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {connectError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                {connectError}
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5">
              {connected ? (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#17222D] px-3 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E2C3A] transition-colors"
                >
                  <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Disconnect</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={connecting}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-[#0F766E] dark:bg-[#14B8A6] px-3 text-xs font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] disabled:opacity-60 transition-colors"
                >
                  {connecting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>Connecting...</span>
                    </>
                  ) : (
                    <>
                      <Plug className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Connect server</span>
                    </>
                  )}
                </button>
              )}

              {(mcpConfig.url || mcpConfig.authToken) && !connected && (
                <button
                  type="button"
                  onClick={handleClearMcpConfig}
                  title="Clear saved MCP settings"
                  aria-label="Clear saved MCP settings"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-[#22303E] text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {connected && serverInfo && (
              <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 px-3 py-2 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {serverInfo.name}
                    {serverInfo.version ? ` v${serverInfo.version}` : ''}
                  </span>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-emerald-700/80 dark:text-emerald-400/80">
                  Protocol {serverInfo.protocolVersion} · {tools.length} tool{tools.length === 1 ? '' : 's'}
                </p>
              </div>
            )}
          </form>

          {/* Built-in options */}
          <div className="border-t border-slate-200 dark:border-[#22303E] pt-4 space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBijliApi && hasApiConfig}
                disabled={!hasApiConfig}
                onChange={(e) => setIncludeBijliApi(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E] disabled:opacity-50"
              />
              <div className="text-xs leading-snug">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Include configured Bijli API tools
                </span>
                {hasApiConfig ? (
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Lets chat call <span className="font-mono">predict_electricity</span> and <span className="font-mono">compare_ac_types</span> on your configured endpoint.
                  </p>
                ) : (
                  <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                    Configure API URL & key in{' '}
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                    >
                      Settings
                    </button>{' '}
                    to enable.
                  </p>
                )}
              </div>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={shareContext}
                onChange={(e) => setShareContext(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <div className="text-xs leading-snug">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  Share current household inputs
                </span>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                  Month {householdPayload.month} · {householdPayload.avg_temp_c} °C · {householdPayload.household_size} members · {householdPayload.ac_units} AC
                </p>
              </div>
            </label>
          </div>

          {/* Tools inspector */}
          <div className="border-t border-slate-200 dark:border-[#22303E] pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Active tools ({activeToolCount})
              </p>
            </div>

            {activeToolCount === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Connect a remote MCP server above or configure your Bijli Predictor API in Settings to expose tools to the chat.
              </p>
            ) : (
              <div className="space-y-2">
                {includeBijliApi && hasApiConfig && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Bijli API bridge
                    </p>
                    {BIJLI_TOOL_NAMES.map((t) => (
                      <div
                        key={t.name}
                        className="rounded-lg border border-slate-200 dark:border-[#243444] bg-slate-50/70 dark:bg-[#0B1117] px-3 py-2"
                      >
                        <p className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                          {t.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {t.description}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {connected && tools.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Remote MCP server
                    </p>
                    {tools.map((tool) => {
                      const isExpanded = expandedTool === tool.name;
                      return (
                        <div
                          key={tool.name}
                          className="rounded-lg border border-slate-200 dark:border-[#243444] bg-slate-50/70 dark:bg-[#0B1117] overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleToolExpand(tool)}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100/80 dark:hover:bg-[#131E29] transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                                {tool.name}
                              </p>
                              {tool.description && (
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                                  {tool.description}
                                </p>
                              )}
                            </div>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            )}
                          </button>

                          {isExpanded && (
                            <div className="border-t border-slate-200 dark:border-[#243444] p-3 space-y-2">
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                Test arguments (JSON)
                              </label>
                              <textarea
                                rows={4}
                                value={manualArgs}
                                onChange={(e) => setManualArgs(e.target.value)}
                                spellCheck={false}
                                className="w-full rounded border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0F1720] p-2 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:border-[#0F766E] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={manualRunning}
                                onClick={() => void handleRunManualTool(tool.name)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-slate-900 dark:bg-slate-100 px-3 text-[11px] font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50"
                              >
                                {manualRunning ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                )}
                                <span>Run tool</span>
                              </button>

                              {manualOutput && (
                                <div
                                  className={`rounded border p-2 font-mono text-[11px] whitespace-pre-wrap break-words max-h-40 overflow-auto ${
                                    manualOutput.isError
                                      ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/35 text-rose-800 dark:text-rose-200'
                                      : 'border-slate-200 dark:border-[#1E2C3A] bg-white dark:bg-[#0F1720] text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {manualOutput.durationMs !== undefined && (
                                    <div className="mb-1 text-[10px] text-slate-400">
                                      {manualOutput.durationMs} ms
                                    </div>
                                  )}
                                  {manualOutput.text}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Right pane: Chat workspace */}
      <section className="flex flex-col rounded-xl border border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] min-h-[580px] lg:h-[calc(100vh-140px)] overflow-hidden">
        {/* Chat header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-[#22303E] px-5 py-3.5 shrink-0">
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              MCP Client Chat
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeToolCount} tool{activeToolCount === 1 ? '' : 's'} active · Real tool execution trace shown per reply
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!hasApiConfig && !connected && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#2A3B4C] px-3 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#17222D] whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>API Settings</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  setMessages([]);
                  setChatError(null);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#22303E] px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-[#17222D] dark:hover:text-slate-100 disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear chat</span>
              </button>
            )}
          </div>
        </div>

        {/* Transcript */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {messages.length === 0 && !sending ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4 py-8">
              <div className="max-w-lg space-y-2">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Chat with your MCP server & prediction tools
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Connect any remote Streamable HTTP MCP server on the left, or enable your configured Bijli Predictor API tools to ask natural-language questions backed by real tool calls.
                </p>
              </div>

              <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2.5 text-left">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-lg border border-slate-200 dark:border-[#243444] bg-slate-50/70 dark:bg-[#0B1117] px-4 py-3 text-sm text-slate-700 dark:text-slate-300 hover:border-[#0F766E] dark:hover:border-[#2DD4BF] hover:bg-white dark:hover:bg-[#131E29] transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#0F766E] dark:bg-[#14B8A6] px-4 py-2.5 text-sm leading-relaxed text-white dark:text-[#042F2E] whitespace-pre-wrap">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="flex flex-col items-start gap-2 max-w-[92%]">
                    {msg.toolTraces && msg.toolTraces.length > 0 && (
                      <div className="w-full space-y-1.5">
                        {msg.toolTraces.map((trace) => (
                          <ToolTraceRow key={trace.id} trace={trace} />
                        ))}
                      </div>
                    )}
                    <div className="rounded-2xl rounded-bl-sm border border-slate-200 dark:border-[#22303E] bg-slate-50/80 dark:bg-[#0E161E] px-4 py-3 text-slate-800 dark:text-slate-200 w-full">
                      <SafeMarkdown content={msg.content} />
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 px-1">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ),
              )}

              {/* Live streaming tool activity */}
              {sending && (
                <div className="flex flex-col items-start gap-2 max-w-[92%]">
                  {liveTraces.length > 0 && (
                    <div className="w-full space-y-1.5">
                      {liveTraces.map((trace) => (
                        <ToolTraceRow key={trace.id} trace={trace} />
                      ))}
                    </div>
                  )}

                  {livePendingCalls.map((call) => (
                    <div
                      key={call.id}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-[#243444] bg-slate-50 dark:bg-[#0B1117] px-3 py-2 text-xs text-slate-600 dark:text-slate-300"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
                      <span className="font-mono">{call.name}</span>
                      <span className="text-slate-400">· Running</span>
                    </div>
                  ))}

                  <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#22303E] bg-slate-50 dark:bg-[#0E161E] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" aria-hidden="true" />
                    <span>{liveStatus || 'Thinking...'}</span>
                  </div>
                </div>
              )}
            </>
          )}

          {chatError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs leading-relaxed text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{chatError}</span>
            </div>
          )}

          <div ref={transcriptEndRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-slate-200 dark:border-[#22303E] p-4 bg-white dark:bg-[#121B24] shrink-0">
          <div className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about your electricity usage or invoke an MCP tool... (Enter to send)"
              aria-label="Message"
              className="flex-1 resize-none rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-slate-50/60 dark:bg-[#0B1117] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:bg-white dark:focus:bg-[#0B1117] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />

            {sending ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                aria-label="Stop response"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 text-sm font-medium text-rose-800 dark:text-rose-200 hover:bg-rose-100 shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span className="hidden sm:inline">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!composer.trim()}
                onClick={() => void sendMessage()}
                aria-label="Send message"
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] dark:bg-[#14B8A6] px-4 text-sm font-semibold text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] disabled:cursor-not-allowed disabled:opacity-50 transition-colors shrink-0"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
