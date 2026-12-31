import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { AppleHealthSource } from '@/data/health/appleHealth';
import { DemoSource } from '@/data/demo';
import { GoogleHealthSource } from '@/data/googleHealth';
import type { HealthSource } from '@/data/HealthSource';
import { mergeRaw } from '@/data/merge';
import { coach, type Directive } from '@/domain/coach';
import { addDays, dayKey, startOfDay } from '@/domain/dates';
import { buildDailyMetrics } from '@/domain/metrics';
import { NO_CHARACTERISTICS, type HealthCharacteristics } from '@/domain/onboarding';
import { scoreHistory } from '@/domain/score';
import { DEFAULT_SETTINGS, type DailyTotal, type DayMetrics, type RecoveryResult, type Settings } from '@/domain/types';

import { loadSettings, saveSettings } from '@/data/settings';

/** 30-day baseline + 28-day load window + a margin for the trends screen. */
const HISTORY_DAYS = 60;

type Status = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error';

/** Imported data that is not part of recovery scoring. */
export interface HealthExtras {
  /** Newest body weight reading, if any. */
  readonly latestWeight: { readonly kg: number; readonly at: Date } | null;
  /** Food logged by other apps into Apple Health, per day. */
  readonly dietaryKcal: readonly DailyTotal[];
  readonly dietaryProteinG: readonly DailyTotal[];
}

const NO_EXTRAS: HealthExtras = { latestWeight: null, dietaryKcal: [], dietaryProteinG: [] };

interface HealthState {
  /** False until saved settings are read; screens that depend on onboarding wait for this only. */
  settingsReady: boolean;
  status: Status;
  error: string | null;
  settings: Settings;
  sources: readonly HealthSource[];
  days: readonly DayMetrics[];
  extras: HealthExtras;
  characteristics: HealthCharacteristics;
  results: readonly RecoveryResult[];
  directive: Directive | null;
  refresh: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
  /** Onboarding: shows the Health sheet, reads everything once, and keeps reading from then on. */
  connectHealth: () => Promise<LoadResult>;
}

const Ctx = createContext<HealthState | null>(null);

const apple = new AppleHealthSource();
const google = new GoogleHealthSource();
const demo = new DemoSource();

async function activeSources(settings: Settings): Promise<HealthSource[]> {
  if (settings.useDemoData || Platform.OS === 'web') return [demo];
  const candidates = [apple, google];
  const available = await Promise.all(candidates.map((s) => s.isAvailable()));
  return candidates.filter((_, i) => available[i]);
}

export interface LoadResult {
  status: Status;
  error: string | null;
  sources: HealthSource[];
  days: DayMetrics[];
  extras: HealthExtras;
  characteristics: HealthCharacteristics;
}

async function fetchAll(useDemoData: boolean): Promise<LoadResult> {
  let sources: HealthSource[] = [];
  try {
    sources = await activeSources({ ...DEFAULT_SETTINGS, useDemoData });
    if (sources.length === 0)
      return { status: 'unavailable', error: null, sources, days: [], extras: NO_EXTRAS, characteristics: NO_CHARACTERISTICS };
    // HealthKit only shows the permission sheet the first time; later calls return immediately.
    await Promise.all(sources.map((s) => s.requestAccess()));
    const today = dayKey(new Date());
    const from = addDays(today, -(HISTORY_DAYS - 1));
    const range = { start: startOfDay(addDays(from, -1)), end: new Date() };
    const raw = mergeRaw(await Promise.all(sources.map((s) => s.fetch(range))));
    const mass = raw.bodyMassKg ?? [];
    const last = mass[mass.length - 1];
    const extras: HealthExtras = {
      latestWeight: last ? { kg: last.value, at: last.at } : null,
      dietaryKcal: raw.dietaryKcal ?? [],
      dietaryProteinG: raw.dietaryProteinG ?? [],
    };
    const readers = sources.filter((s) => s.readCharacteristics);
    const characteristics = readers.length ? await readers[0]!.readCharacteristics!() : NO_CHARACTERISTICS;
    return { status: 'ready', error: null, sources, days: buildDailyMetrics(raw, from, today), extras, characteristics };
  } catch (e) {
    return {
      status: 'error',
      error: e instanceof Error ? e.message : String(e),
      sources,
      days: [],
      extras: NO_EXTRAS,
      characteristics: NO_CHARACTERISTICS,
    };
  }
}

export function HealthProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  /** What is stored right now. A Health answer can take minutes, and must not write back older settings. */
  const latest = useRef<Settings | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState<HealthSource[]>([]);
  const [days, setDays] = useState<DayMetrics[]>([]);
  const [extras, setExtras] = useState<HealthExtras>(NO_EXTRAS);
  const [characteristics, setCharacteristics] = useState<HealthCharacteristics>(NO_CHARACTERISTICS);

  useEffect(() => {
    loadSettings().then((s) => {
      latest.current = s;
      setSettings(s);
    });
  }, []);

  // Only these two settings change what is fetched. Changing the sleep target
  // just re-scores in memory (see useMemo below), it does not re-query HealthKit.
  const loaded = settings !== null;
  const useDemoData = settings?.useDemoData ?? false;
  // No Health read (and no permission sheet) before onboarding asks for it.
  const mayRead = useDemoData || (settings?.healthConnected ?? false);

  const apply = useCallback((res: LoadResult) => {
    setSources(res.sources);
    setDays(res.days);
    setExtras(res.extras);
    setCharacteristics(res.characteristics);
    setError(res.error);
    setStatus(res.status);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    if (!mayRead) return;
    let cancelled = false;
    fetchAll(useDemoData).then((res) => {
      // A newer load (e.g. demo data toggled mid-fetch) wins.
      if (!cancelled) apply(res);
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, mayRead, useDemoData, apply]);

  /** User-triggered (pull to refresh): show the spinner, then load. */
  const refresh = useCallback(async () => {
    if (!mayRead) return;
    setStatus('loading');
    apply(await fetchAll(useDemoData));
  }, [mayRead, useDemoData, apply]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = { ...(latest.current ?? DEFAULT_SETTINGS), ...patch };
    latest.current = next;
    setSettings(next);
    await saveSettings(next);
  }, []);

  const connectHealth = useCallback(async () => {
    setStatus('loading');
    const res = await fetchAll(useDemoData);
    apply(res);
    // Mark connected even when nothing came back: HealthKit never says whether reads were denied.
    await updateSettings({ healthConnected: true });
    return res;
  }, [useDemoData, apply, updateSettings]);

  const effective = settings ?? DEFAULT_SETTINGS;
  const results = useMemo(() => (days.length ? scoreHistory(days, effective) : []), [days, effective]);
  const directive = useMemo(() => (days.length ? coach(days, results, effective) : null), [days, results, effective]);

  // Before onboarding allows Health there is nothing to read; once it does, idle means a read is starting.
  const shownStatus: Status = !loaded ? 'idle' : !mayRead ? 'unavailable' : status === 'idle' ? 'loading' : status;

  const value: HealthState = {
    settingsReady: loaded,
    status: shownStatus,
    error,
    settings: effective,
    sources,
    days,
    extras,
    characteristics,
    results,
    directive,
    refresh,
    updateSettings,
    connectHealth,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHealth(): HealthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useHealth must be used inside HealthProvider');
  return v;
}
