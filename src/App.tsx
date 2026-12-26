import { useEffect, useMemo, useRef, useState } from 'react';
import { ChatTab } from './components/ChatTab';
import { CheckTab, type CheckStage, type SavingOption } from './components/CheckTab';
import { DataExplorerTab } from './components/DataExplorerTab';
import { Header } from './components/Header';
import { McpChatTab } from './components/McpChatTab';
import { MyYearTab } from './components/MyYearTab';
import { PastChecksTab } from './components/PastChecksTab';
import { SaveMoneyTab } from './components/SaveMoneyTab';
import { SettingsDrawer } from './components/SettingsDrawer';
import {
  DEFAULT_INPUTS,
  USER_OFFLINE_MESSAGE,
  buildPayload,
  getDefaultTempForMonth,
  type ApiSettings,
  type ConnectionStatus,
  type HistoryEntry,
  type PredictionInputs,
  type PredictionPayload,
  type PredictionResponse,
  type TabId,
} from './types';
import { predictElectricity } from './utils/api';
import {
  clearApiSettings,
  loadApiSettings,
  loadChatUrl,
  loadHistory,
  loadTheme,
  saveApiSettings,
  saveChatUrl,
  saveHistory,
  saveTheme,
} from './utils/storage';

interface SavingCandidate {
  id: string;
  title: string;
  subtitle: string;
  kind: SavingOption['kind'];
  payload: PredictionPayload;
}

function buildSavingCandidates(base: PredictionPayload): SavingCandidate[] {
  const candidates: SavingCandidate[] = [];

  if (base.ac_units > 0 && base.inverter_ac === 0) {
    candidates.push({
      id: 'switch-inverter',
      title: 'Switch to an inverter AC',
      subtitle: 'Uses less power to keep the room cool',
      kind: 'ac',
      payload: { ...base, inverter_ac: 1 },
    });
  }

  if (base.ac_units > 0 && base.ac_hours_per_day >= 2) {
    const nextHours = Math.max(0, base.ac_hours_per_day - 2);
    candidates.push({
      id: 'ac-minus-2h',
      title: 'Run your AC 2 hours less a day',
      subtitle: `From ${base.ac_hours_per_day} down to ${nextHours} hrs each day`,
      kind: 'ac',
      payload: { ...base, ac_hours_per_day: nextHours },
    });
  } else if (base.ac_units > 0 && base.ac_hours_per_day >= 1) {
    const nextHours = Math.max(0, base.ac_hours_per_day - 1);
    candidates.push({
      id: 'ac-minus-1h',
      title: 'Run your AC 1 hour less a day',
      subtitle: `From ${base.ac_hours_per_day} down to ${nextHours} hrs each day`,
      kind: 'ac',
      payload: { ...base, ac_hours_per_day: nextHours },
    });
  }

  if (base.ac_units >= 2) {
    const nextAc = base.ac_units - 1;
    candidates.push({
      id: 'ac-minus-1-unit',
      title: `Use ${nextAc} AC${nextAc > 1 ? 's' : ''} instead of ${base.ac_units}`,
      subtitle: 'Cool only the room you are sitting in',
      kind: 'ac',
      payload: { ...base, ac_units: nextAc },
    });
  }

  if (base.water_pump_hours_per_day >= 0.5) {
    const nextPump = Number(Math.max(0, base.water_pump_hours_per_day - 0.5).toFixed(2));
    candidates.push({
      id: 'pump-minus-30m',
      title: 'Run the water pump 30 min less',
      subtitle: `From ${base.water_pump_hours_per_day} hrs down to ${nextPump} hrs a day`,
      kind: 'pump',
      payload: { ...base, water_pump_hours_per_day: nextPump },
    });
  }

  if (base.refrigerators === 2) {
    candidates.push({
      id: 'one-fridge',
      title: 'Use 1 fridge instead of 2',
      subtitle: 'Switch off a spare fridge when you do not need it',
      kind: 'fridge',
      payload: { ...base, refrigerators: 1 },
    });
  }

  if (base.fans >= 2) {
    const nextFans = base.fans - 1;
    candidates.push({
      id: 'fan-minus-1',
      title: 'Keep 1 extra fan turned off',
      subtitle: `Down from ${base.fans} to ${nextFans} fans running`,
      kind: 'fan',
      payload: { ...base, fans: nextFans },
    });
  }

  if (base.fans >= 4 && candidates.length < 5) {
    const nextFans = base.fans - 2;
    candidates.push({
      id: 'fan-minus-2',
      title: 'Switch off 2 unused fans',
      subtitle: `Down from ${base.fans} to ${nextFans} fans running`,
      kind: 'fan',
      payload: { ...base, fans: nextFans },
    });
  }

  return candidates.slice(0, 6);
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [activeTab, setActiveTab] = useState<TabId>('check');
  const [checkStage, setCheckStage] = useState<CheckStage>('home');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [settings, setSettings] = useState<ApiSettings>(() => loadApiSettings());
  const [chatUrl, setChatUrl] = useState<string>(() => loadChatUrl());
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('idle');
  const [connectionMessage, setConnectionMessage] = useState('');

  const [inputs, setInputs] = useState<PredictionInputs>(() => ({
    ...DEFAULT_INPUTS,
    avg_temp_c: getDefaultTempForMonth(DEFAULT_INPUTS.month),
  }));
  const [tempOverridden, setTempOverridden] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

  const [checkLoading, setCheckLoading] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<{
    response: PredictionResponse;
    payload: PredictionPayload;
    savedAt: string;
  } | null>(null);

  const [savingsLoading, setSavingsLoading] = useState(false);
  const [savings, setSavings] = useState<SavingOption[]>([]);
  const savingsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  useEffect(() => {
    saveChatUrl(chatUrl);
  }, [chatUrl]);

  useEffect(() => {
    return () => {
      savingsAbortRef.current?.abort();
    };
  }, []);

  const payload = useMemo(() => buildPayload(inputs), [inputs]);
  const hasApiConfig = settings.apiUrl.trim() !== '' && settings.apiKey.trim() !== '';

  const handleInputChange = <K extends keyof PredictionInputs>(
    key: K,
    value: PredictionInputs[K],
  ) => {
    setInputs((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectMonth = (month: number) => {
    setInputs((prev) => ({
      ...prev,
      month,
      avg_temp_c: tempOverridden ? prev.avg_temp_c : getDefaultTempForMonth(month),
    }));
  };

  const handleOverrideTemp = (temp: number) => {
    setTempOverridden(true);
    setInputs((prev) => ({ ...prev, avg_temp_c: temp }));
  };

  const handleResetTempToMonth = () => {
    setTempOverridden(false);
    setInputs((prev) => ({
      ...prev,
      avg_temp_c: getDefaultTempForMonth(prev.month),
    }));
  };

  const handleSaveSettings = (next: ApiSettings) => {
    setSettings(next);
    saveApiSettings(next);
  };

  const handleClearSettings = () => {
    setSettings({ apiUrl: '', apiKey: '' });
    clearApiSettings();
  };

  const computeRealSavings = async (
    basePayload: PredictionPayload,
    baseResponse: PredictionResponse,
  ) => {
    savingsAbortRef.current?.abort();
    const controller = new AbortController();
    savingsAbortRef.current = controller;

    const candidates = buildSavingCandidates(basePayload);
    if (candidates.length === 0) {
      setSavings([]);
      setSavingsLoading(false);
      return;
    }

    setSavingsLoading(true);
    setSavings([]);

    const settled = await Promise.allSettled(
      candidates.map(async (cand) => {
        const res = await predictElectricity(
          settings.apiUrl,
          settings.apiKey,
          cand.payload,
          controller.signal,
        );
        return { cand, res };
      }),
    );

    if (controller.signal.aborted) return;

    const validSavings: SavingOption[] = [];
    for (const item of settled) {
      if (item.status !== 'fulfilled') continue;
      const { cand, res } = item.value;
      const unitsSaved = baseResponse.predicted_kwh - res.predicted_kwh;
      if (unitsSaved > 0.1) {
        const costSaved =
          baseResponse.estimated_cost !== null && res.estimated_cost !== null
            ? Math.max(0, baseResponse.estimated_cost - res.estimated_cost)
            : null;
        validSavings.push({
          id: cand.id,
          title: cand.title,
          subtitle: cand.subtitle,
          kind: cand.kind,
          unitsSaved,
          newUnits: res.predicted_kwh,
          costSaved,
        });
      }
    }

    validSavings.sort((a, b) => b.unitsSaved - a.unitsSaved);
    setSavings(validSavings.slice(0, 3));
    setSavingsLoading(false);
  };

  const handleRunCheck = async () => {
    if (checkLoading) return;
    savingsAbortRef.current?.abort();
    setCheckStage('result');
    setCheckError(null);
    setSavings([]);
    setCheckLoading(true);

    const requestPayload = buildPayload(inputs);

    try {
      const response = await predictElectricity(
        settings.apiUrl,
        settings.apiKey,
        requestPayload,
      );
      const savedAt = new Date().toISOString();
      setCheckResult({ response, payload: requestPayload, savedAt });

      const entry: HistoryEntry = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: savedAt,
        inputs: requestPayload,
        predicted_kwh: response.predicted_kwh,
        estimated_cost: response.estimated_cost,
      };
      setHistory((prev) => [entry, ...prev]);

      // Calculate up to 3 real saving options in the background
      void computeRealSavings(requestPayload, response);
    } catch {
      setCheckError(USER_OFFLINE_MESSAGE);
      setCheckResult(null);
    } finally {
      setCheckLoading(false);
    }
  };

  const handleLoadHistoryEntry = (entry: HistoryEntry) => {
    const p = entry.inputs;
    const usual = getDefaultTempForMonth(p.month);
    setTempOverridden(p.avg_temp_c !== usual);
    setInputs({
      month: p.month,
      avg_temp_c: p.avg_temp_c,
      household_size: p.household_size,
      rooms: p.rooms,
      ac_units: p.ac_units,
      inverter_ac: p.ac_units === 0 ? 0 : p.inverter_ac,
      ac_hours_per_day: p.ac_units === 0 ? 0 : p.ac_hours_per_day,
      fans: p.fans,
      refrigerators: p.refrigerators,
      water_pump_hours_per_day: p.water_pump_hours_per_day,
      rate_per_unit: p.rate_per_unit !== undefined ? String(p.rate_per_unit) : '',
    });
    setCheckResult({
      response: {
        predicted_kwh: entry.predicted_kwh,
        estimated_cost: entry.estimated_cost,
      },
      payload: p,
      savedAt: entry.createdAt,
    });
    setCheckError(null);
    setSavings([]);
    setActiveTab('check');
    setCheckStage('result');
    if (hasApiConfig) {
      void computeRealSavings(p, {
        predicted_kwh: entry.predicted_kwh,
        estimated_cost: entry.estimated_cost,
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFBF9] text-[#111C1B] dark:bg-[#0D1518] dark:text-[#F1F5F4] transition-colors duration-200">
      <Header
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'check' && activeTab === 'check') {
            setCheckStage('home');
          }
        }}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenSettings={() => setSettingsOpen(true)}
        connectionStatus={connectionStatus}
        hasConfig={hasApiConfig}
        historyCount={history.length}
        chatUrl={chatUrl}
        onChangeChatUrl={setChatUrl}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-10 lg:px-8 lg:pt-8">
        {activeTab === 'check' && (
          <CheckTab
            stage={checkStage}
            onSetStage={setCheckStage}
            inputs={inputs}
            tempOverridden={tempOverridden}
            onChangeInput={handleInputChange}
            onSelectMonth={handleSelectMonth}
            onOverrideTemp={handleOverrideTemp}
            onResetTempToMonth={handleResetTempToMonth}
            onRunCheck={() => void handleRunCheck()}
            onGoToYear={() => setActiveTab('my-year')}
            onGoToSaveMoney={() => setActiveTab('save-money')}
            loading={checkLoading}
            error={checkError}
            result={checkResult}
            savingsLoading={savingsLoading}
            savings={savings}
          />
        )}

        {activeTab === 'chat' && <ChatTab chatUrl={chatUrl} />}

        {activeTab === 'save-money' && (
          <SaveMoneyTab basePayload={payload} settings={settings} theme={theme} />
        )}

        {activeTab === 'my-year' && (
          <MyYearTab basePayload={payload} settings={settings} theme={theme} />
        )}

        {activeTab === 'past-checks' && (
          <PastChecksTab
            entries={history}
            onDelete={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
            onClearAll={() => setHistory([])}
            onLoadEntry={handleLoadHistoryEntry}
            onGoToCheck={() => {
              setActiveTab('check');
              setCheckStage(1);
            }}
          />
        )}

        {activeTab === 'data-explorer' && <DataExplorerTab theme={theme} />}

        {activeTab === 'mcp-chat' && (
          <McpChatTab
            apiSettings={settings}
            householdPayload={payload}
            hasApiConfig={hasApiConfig}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}
      </main>

      <footer className="hidden md:block border-t border-[#E3EAE6] dark:border-[#1E2C32] py-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-6 lg:px-8 text-xs text-slate-500 dark:text-slate-400">
          <span>Bijli Predictor · Simple monthly electricity estimate</span>
          <span>Saved checks stay on your device</span>
        </div>
      </footer>

      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        onClearSettings={handleClearSettings}
        connectionStatus={connectionStatus}
        connectionMessage={connectionMessage}
        onConnectionResult={(status, message) => {
          setConnectionStatus(status);
          setConnectionMessage(message);
        }}
      />
    </div>
  );
}
