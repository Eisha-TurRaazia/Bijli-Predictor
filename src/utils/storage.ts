import {
  DEFAULT_CHAT_URL,
  type ApiSettings,
  type HistoryEntry,
  type McpConnectionSettings,
} from '../types';

const KEYS = {
  apiSettings: 'bijli_api_settings',
  chatUrl: 'bijli_chat_url',
  mcpSettings: 'bijli_mcp_settings',
  history: 'bijli_prediction_history',
  theme: 'bijli_theme',
} as const;

export function loadChatUrl(): string {
  try {
    const stored = localStorage.getItem(KEYS.chatUrl);
    if (stored !== null && stored.trim() !== '') {
      return stored.trim();
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_CHAT_URL;
}

export function saveChatUrl(url: string): void {
  try {
    localStorage.setItem(KEYS.chatUrl, url.trim());
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMcpSettings(): McpConnectionSettings {
  try {
    const raw = localStorage.getItem(KEYS.mcpSettings);
    if (!raw) return { url: '', authMode: 'none', authToken: '' };
    const parsed = JSON.parse(raw) as Partial<McpConnectionSettings>;
    const authMode =
      parsed.authMode === 'bearer' || parsed.authMode === 'api-key'
        ? parsed.authMode
        : 'none';
    return {
      url: typeof parsed.url === 'string' ? parsed.url : '',
      authMode,
      authToken: typeof parsed.authToken === 'string' ? parsed.authToken : '',
    };
  } catch {
    return { url: '', authMode: 'none', authToken: '' };
  }
}

export function saveMcpSettings(settings: McpConnectionSettings): void {
  try {
    localStorage.setItem(KEYS.mcpSettings, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearMcpSettings(): void {
  try {
    localStorage.removeItem(KEYS.mcpSettings);
  } catch {
    // Ignore storage errors
  }
}

export function loadApiSettings(): ApiSettings {
  try {
    const raw = localStorage.getItem(KEYS.apiSettings);
    if (!raw) return { apiUrl: '', apiKey: '' };
    const parsed = JSON.parse(raw) as Partial<ApiSettings>;
    return {
      apiUrl: typeof parsed.apiUrl === 'string' ? parsed.apiUrl : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return { apiUrl: '', apiKey: '' };
  }
}

export function saveApiSettings(settings: ApiSettings): void {
  try {
    localStorage.setItem(KEYS.apiSettings, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearApiSettings(): void {
  try {
    localStorage.removeItem(KEYS.apiSettings);
  } catch {
    // Ignore storage errors
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.history);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is HistoryEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.createdAt === 'string' &&
        typeof item.predicted_kwh === 'number' &&
        item.inputs &&
        typeof item.inputs === 'object',
    );
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(KEYS.history, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem(KEYS.theme);
    if (stored === 'dark' || stored === 'light') return stored;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Ignore
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // Ignore
  }
}
