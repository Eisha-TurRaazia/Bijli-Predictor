import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  Database,
  History,
  Home,
  MessageCircle,
  MessageSquare,
  Moon,
  PiggyBank,
  Settings,
  SlidersHorizontal,
  Sun,
  Zap,
} from 'lucide-react';
import { DEFAULT_CHAT_URL, type ConnectionStatus, type TabId } from '../types';

interface HeaderProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  connectionStatus: ConnectionStatus;
  hasConfig: boolean;
  historyCount: number;
  chatUrl: string;
  onChangeChatUrl: (url: string) => void;
}

const MAIN_TABS: Array<{
  id: 'check' | 'chat' | 'save-money' | 'my-year' | 'past-checks';
  label: string;
  mobileLabel: string;
  icon: typeof Home;
}> = [
  { id: 'check', label: 'Check', mobileLabel: 'Check', icon: Home },
  { id: 'chat', label: 'Chat', mobileLabel: 'Chat', icon: MessageCircle },
  { id: 'save-money', label: 'Save money', mobileLabel: 'Save', icon: PiggyBank },
  { id: 'my-year', label: 'My year', mobileLabel: 'Year', icon: CalendarDays },
  { id: 'past-checks', label: 'Past checks', mobileLabel: 'Past', icon: History },
];

export function Header({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  onOpenSettings,
  connectionStatus,
  hasConfig,
  historyCount,
  chatUrl,
  onChangeChatUrl,
}: HeaderProps) {
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!devMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDevMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDevMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [devMenuOpen]);

  const isDevTab = activeTab === 'data-explorer' || activeTab === 'mcp-chat';

  const statusDotClass =
    connectionStatus === 'connected'
      ? 'bg-emerald-500'
      : connectionStatus === 'offline'
        ? 'bg-rose-500'
        : connectionStatus === 'checking'
          ? 'bg-amber-500'
          : '';

  return (
    <>
      <header className="sticky top-0 z-30 h-14 md:h-16 border-b border-[#E3EAE6] dark:border-[#223138] bg-white/95 dark:bg-[#131E22]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <button
            type="button"
            onClick={() => onSelectTab('check')}
            className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] dark:focus-visible:ring-[#2DD4BF]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F766E]/10 dark:bg-[#2DD4BF]/15 text-[#0F766E] dark:text-[#2DD4BF]">
              <Zap className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="text-base sm:text-lg font-bold tracking-tight text-[#111C1B] dark:text-[#F1F5F4]">
              Bijli Predictor
            </span>
          </button>

          {/* Desktop 5 plain-English tabs */}
          <nav
            aria-label="Main navigation"
            className="hidden md:flex h-full items-center gap-2 lg:gap-6"
          >
            {MAIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex h-full items-center gap-1.5 px-2 text-sm sm:text-[15px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:text-[#0F766E] dark:focus-visible:text-[#2DD4BF] ${
                    isActive
                      ? 'text-[#0F766E] dark:text-[#2DD4BF] font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111C1B] dark:hover:text-[#F1F5F4]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.id === 'past-checks' && historyCount > 0 && (
                    <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                      {historyCount}
                    </span>
                  )}
                  <span
                    className={`absolute right-1 bottom-0 left-1 h-0.5 rounded-full transition-opacity ${
                      isActive ? 'bg-[#0F766E] dark:bg-[#2DD4BF] opacity-100' : 'opacity-0'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </nav>

          {/* Right controls: Theme toggle + compact "For developer" gear menu */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E3EAE6] dark:border-[#263840] bg-white dark:bg-[#19262B] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#203036] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-expanded={devMenuOpen}
                aria-haspopup="menu"
                onClick={() => setDevMenuOpen((v) => !v)}
                className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  isDevTab || devMenuOpen
                    ? 'border-[#0F766E]/40 bg-[#0F766E]/10 text-[#0F766E] dark:border-[#2DD4BF]/40 dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]'
                    : 'border-[#E3EAE6] dark:border-[#263840] bg-slate-50/80 dark:bg-[#19262B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#203036]'
                }`}
              >
                {statusDotClass && (
                  <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass}`} aria-hidden="true" />
                )}
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>For developer</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
              </button>

              {devMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl border border-[#E3EAE6] dark:border-[#263840] bg-white dark:bg-[#152025] p-1.5 shadow-lg panel-enter z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDevMenuOpen(false);
                      onOpenSettings();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2E35] transition-colors"
                  >
                    <SlidersHorizontal className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-tight">API settings</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {connectionStatus === 'connected'
                          ? 'Connected'
                          : connectionStatus === 'offline'
                            ? 'Offline'
                            : hasConfig
                              ? 'Configured'
                              : 'Not set up'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDevMenuOpen(false);
                      onSelectTab('data-explorer');
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                      activeTab === 'data-explorer'
                        ? 'bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2E35]'
                    }`}
                  >
                    <Database className="h-4 w-4 opacity-70 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-tight">Data explorer</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Upload CSV dataset
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDevMenuOpen(false);
                      onSelectTab('mcp-chat');
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                      activeTab === 'mcp-chat'
                        ? 'bg-[#0F766E]/10 text-[#0F766E] dark:bg-[#2DD4BF]/15 dark:text-[#2DD4BF]'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2E35]'
                    }`}
                  >
                    <MessageSquare className="h-4 w-4 opacity-70 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium leading-tight">MCP chat</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Tools & server chat
                      </p>
                    </div>
                  </button>

                  <div
                    className="mt-1.5 border-t border-[#E3EAE6] dark:border-[#24343B] px-3 pt-3 pb-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="dev-chat-url"
                        className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Chat URL
                      </label>
                      {chatUrl.trim() !== DEFAULT_CHAT_URL && (
                        <button
                          type="button"
                          onClick={() => onChangeChatUrl(DEFAULT_CHAT_URL)}
                          className="text-[11px] font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      id="dev-chat-url"
                      type="url"
                      value={chatUrl}
                      onChange={(e) => onChangeChatUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Escape') e.stopPropagation();
                      }}
                      placeholder="https://.../chat"
                      className="w-full rounded-xl border border-[#DCE5E0] dark:border-[#2B3E47] bg-[#FAFBF9] dark:bg-[#10191D] px-2.5 py-2 font-mono text-[11px] text-[#111C1B] dark:text-[#F1F5F4] placeholder:text-slate-400 focus:border-[#0F766E] dark:focus:border-[#2DD4BF] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile bottom tab bar (thumb-friendly 5 main tabs) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed right-0 bottom-0 left-0 z-40 h-16 border-t border-[#E3EAE6] dark:border-[#223138] bg-white/95 dark:bg-[#131E22]/95 backdrop-blur-md"
      >
        <div className="grid h-full grid-cols-5 items-center">
          {MAIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={tab.label}
                className={`flex h-full flex-col items-center justify-center gap-1 transition-colors ${
                  isActive
                    ? 'text-[#0F766E] dark:text-[#2DD4BF]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon
                  className="h-5 w-5"
                  strokeWidth={isActive ? 2.4 : 1.9}
                  aria-hidden="true"
                />
                <span className="text-[11px] font-medium leading-none whitespace-nowrap">
                  {tab.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
