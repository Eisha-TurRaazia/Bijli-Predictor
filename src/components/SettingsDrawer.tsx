import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import type { ApiSettings, ConnectionStatus } from '../types';
import { checkApiHealth, normalizeApiUrl, validateApiUrl } from '../utils/api';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ApiSettings;
  onSaveSettings: (settings: ApiSettings) => void;
  onClearSettings: () => void;
  connectionStatus: ConnectionStatus;
  connectionMessage: string;
  onConnectionResult: (status: ConnectionStatus, message: string) => void;
}

export function SettingsDrawer({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  onClearSettings,
  connectionStatus,
  connectionMessage,
  onConnectionResult,
}: SettingsDrawerProps) {
  const [urlInput, setUrlInput] = useState(settings.apiUrl);
  const [keyInput, setKeyInput] = useState(settings.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(settings.apiUrl);
      setKeyInput(settings.apiKey);
      setSavedFeedback(false);
      setLocalError(null);
    }
  }, [isOpen, settings.apiUrl, settings.apiKey]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const normalizedPreview = normalizeApiUrl(urlInput);
  const urlChangedByNormalization =
    urlInput.trim() !== '' && normalizedPreview !== urlInput.trim();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const { normalized, error } = validateApiUrl(urlInput);
    if (urlInput.trim() !== '' && error) {
      setLocalError(error);
      return;
    }
    setLocalError(null);
    setUrlInput(normalized);
    onSaveSettings({
      apiUrl: normalized,
      apiKey: keyInput.trim(),
    });
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2200);
  };

  const handleTestConnection = async () => {
    const { normalized, error } = validateApiUrl(urlInput);
    if (error) {
      setLocalError(error);
      onConnectionResult('offline', error);
      return;
    }
    setLocalError(null);
    setUrlInput(normalized);
    // Persist normalized URL along with current key so immediate Predict calls use it
    onSaveSettings({
      apiUrl: normalized,
      apiKey: keyInput.trim(),
    });
    onConnectionResult('checking', `Checking ${normalized}/health...`);
    const result = await checkApiHealth(normalized);
    onConnectionResult(result.ok ? 'connected' : 'offline', result.detail);
  };

  const handleClear = () => {
    setUrlInput('');
    setKeyInput('');
    setLocalError(null);
    onClearSettings();
    onConnectionResult('idle', '');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-drawer-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close API settings"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 dark:bg-black/60 backdrop-blur-[1px] transition-opacity"
      />

      {/* Drawer panel */}
      <div className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 dark:border-[#22303E] bg-white dark:bg-[#121B24] shadow-xl panel-enter">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#22303E] px-6 py-4">
          <div>
            <h2
              id="settings-drawer-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              API Settings
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Stored locally in your browser · never hardcoded
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1C2834] dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex flex-1 flex-col overflow-y-auto px-6 py-6 gap-6">
          <div className="space-y-2">
            <label
              htmlFor="api-url-input"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              API URL
            </label>
            <input
              id="api-url-input"
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://your-service.example.com"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setLocalError(null);
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 dark:focus:ring-[#2DD4BF]/25"
            />
            {urlChangedByNormalization && normalizedPreview && (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Normalized base URL:{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200 break-all">
                  {normalizedPreview}
                </span>
              </p>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Any trailing slash or <span className="font-mono">/predict</span> suffix is removed automatically.
            </p>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="api-key-input"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              API Key (<span className="font-mono text-xs">X-API-Key</span>)
            </label>
            <div className="relative">
              <input
                id="api-key-input"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste your API key"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#0B1117] py-2.5 pr-11 pl-3.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 dark:focus:ring-[#2DD4BF]/25"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sent directly from your browser as the <span className="font-mono">X-API-Key</span> request header to <span className="font-mono">/predict</span>.
            </p>
          </div>

          {localError && (
            <div className="rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200">
              {localError}
            </div>
          )}

          {/* Health Check */}
          <div className="border-t border-slate-200 dark:border-[#22303E] pt-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Connection status
              </span>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={connectionStatus === 'checking'}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 dark:border-[#2C3E50] bg-white dark:bg-[#17222D] px-3.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1E2C3A] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {connectionStatus === 'checking' && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>Test connection</span>
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#22303E] bg-slate-50 dark:bg-[#0B1117] px-3.5 py-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                {connectionStatus === 'connected' && (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-400">Connected</span>
                  </>
                )}
                {connectionStatus === 'offline' && (
                  <>
                    <WifiOff className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                    <span className="text-rose-700 dark:text-rose-400">Offline</span>
                  </>
                )}
                {connectionStatus === 'checking' && (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                    <span className="text-amber-700 dark:text-amber-400">Checking health endpoint...</span>
                  </>
                )}
                {connectionStatus === 'idle' && (
                  <span className="text-slate-500 dark:text-slate-400 font-normal">
                    Not tested yet
                  </span>
                )}
              </div>
              {connectionMessage && (
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400 break-words">
                  {connectionMessage}
                </p>
              )}
              {!connectionMessage && (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Calls <span className="font-mono">GET {'{API URL}'}/health</span> directly from your browser.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200/80 dark:border-[#22303E] bg-slate-50/70 dark:bg-[#0F1720] px-4 py-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-800 dark:text-slate-200">
              Browser request note
            </p>
            <p>
              Requests go directly from this browser to your API without a proxy. Ensure your backend enables CORS for this origin and permits the <span className="font-mono">X-API-Key</span> and <span className="font-mono">Content-Type</span> headers.
            </p>
          </div>

          <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-200 dark:border-[#22303E] pt-5">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 transition-colors"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Clear</span>
            </button>

            <div className="flex items-center gap-2.5">
              {savedFeedback && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Saved
                </span>
              )}
              <button
                type="submit"
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#0F766E] dark:bg-[#14B8A6] px-5 text-sm font-medium text-white dark:text-[#042F2E] hover:bg-[#115E59] dark:hover:bg-[#2DD4BF] transition-colors whitespace-nowrap"
              >
                Save settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
