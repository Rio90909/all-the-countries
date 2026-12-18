import { Place, UserProgress } from '../types/earthquest';
import { selectDailyChallengeIds } from './quizEngine';
import { safeGetItem, safeRemoveItem, safeSetItem, StorageWriteResult } from './safeStorage';

export const STORAGE_KEY = 'earthquest_progress_v1';
export const RECOVERY_KEY = 'earthquest_import_recovery_v1';
export const LAYERS_STORAGE_KEY = 'earthquest_layers_v1';
export const PREFERENCES_STORAGE_KEY = 'earthquest_preferences_v1';

export type ProgressStorageStatus = 'missing' | 'valid' | 'corrupted' | 'unavailable';

export interface LoadProgressStateResult {
  progress: UserProgress;
  status: ProgressStorageStatus;
  rawCorruptedValue?: string;
}

export function getTodayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialProgress(allPlaces: Place[], todayKey: string = getTodayKey()): UserProgress {
  return {
    learnedIds: [],
    weakIds: [],
    highScore: 0,
    totalCorrect: 0,
    totalAnswered: 0,
    currentStreak: 0,
    bestStreak: 0,
    dailyDate: todayKey,
    dailyIds: selectDailyChallengeIds(allPlaces, todayKey, [], 10),
    dailyCompletedIds: [],
  };
}

function safeNonNegInt(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? Math.trunc(val) : 0;
}

function dedupeValidIds(raw: unknown, validIds: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function applyDailyRollover(
  progress: UserProgress,
  allPlaces: Place[],
  todayKey: string = getTodayKey(),
): UserProgress {
  const validIds = new Set(allPlaces.map((p) => p.id));
  const learnedIds = dedupeValidIds(progress.learnedIds, validIds);
  const weakIds = dedupeValidIds(progress.weakIds, validIds);
  const parsedDailyIds = dedupeValidIds(progress.dailyIds, validIds).slice(0, 10);

  const isSameDay = progress.dailyDate === todayKey && parsedDailyIds.length > 0;
  const dailyIds = isSameDay
    ? parsedDailyIds
    : selectDailyChallengeIds(allPlaces, todayKey, learnedIds, 10);

  const dailySet = new Set(dailyIds);
  const dailyCompletedIds = isSameDay
    ? dedupeValidIds(progress.dailyCompletedIds, validIds).filter((id) => dailySet.has(id))
    : [];

  const totalAnswered = safeNonNegInt(progress.totalAnswered);
  const totalCorrect = Math.min(safeNonNegInt(progress.totalCorrect), totalAnswered);
  const bestStreak = safeNonNegInt(progress.bestStreak);
  const currentStreak = Math.min(safeNonNegInt(progress.currentStreak), bestStreak || safeNonNegInt(progress.currentStreak));

  return {
    learnedIds,
    weakIds,
    highScore: safeNonNegInt(progress.highScore),
    totalCorrect,
    totalAnswered,
    currentStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    dailyDate: todayKey,
    dailyIds,
    dailyCompletedIds,
  };
}

export function loadProgressWithStatus(
  allPlaces: Place[],
  todayKey: string = getTodayKey(),
): LoadProgressStateResult {
  const fallback = createInitialProgress(allPlaces, todayKey);
  const read = safeGetItem(STORAGE_KEY);

  if (!read.ok) {
    return { progress: fallback, status: 'unavailable' };
  }

  if (!read.value) {
    return { progress: fallback, status: 'missing' };
  }

  try {
    const parsed = JSON.parse(read.value) as Partial<UserProgress>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        progress: fallback,
        status: 'corrupted',
        rawCorruptedValue: read.value,
      };
    }

    const validIds = new Set(allPlaces.map((p) => p.id));
    const learnedIds = dedupeValidIds(parsed.learnedIds, validIds);
    const weakIds = dedupeValidIds(parsed.weakIds, validIds);

    const parsedDailyIds = dedupeValidIds(parsed.dailyIds, validIds).slice(0, 10);
    const isSameDay = parsed.dailyDate === todayKey && parsedDailyIds.length > 0;
    const dailyIds = isSameDay
      ? parsedDailyIds
      : selectDailyChallengeIds(allPlaces, todayKey, learnedIds, 10);

    const dailySet = new Set(dailyIds);
    const dailyCompletedIds = isSameDay
      ? dedupeValidIds(parsed.dailyCompletedIds, validIds).filter((id) => dailySet.has(id))
      : [];

    const totalAnswered = safeNonNegInt(parsed.totalAnswered);
    const totalCorrect = Math.min(safeNonNegInt(parsed.totalCorrect), totalAnswered);
    const currentStreak = safeNonNegInt(parsed.currentStreak);
    const bestStreak = Math.max(safeNonNegInt(parsed.bestStreak), currentStreak);

    return {
      status: 'valid',
      progress: {
        learnedIds,
        weakIds,
        highScore: safeNonNegInt(parsed.highScore),
        totalCorrect,
        totalAnswered,
        currentStreak,
        bestStreak,
        dailyDate: todayKey,
        dailyIds,
        dailyCompletedIds,
      },
    };
  } catch {
    // Preserve corrupted storage verbatim rather than overwriting or wiping it
    return {
      progress: fallback,
      status: 'corrupted',
      rawCorruptedValue: read.value,
    };
  }
}

export function loadProgress(allPlaces: Place[], todayKey: string = getTodayKey()): UserProgress {
  return loadProgressWithStatus(allPlaces, todayKey).progress;
}

export function saveProgressResult(progress: UserProgress): StorageWriteResult {
  try {
    return safeSetItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    return { ok: false, errorKind: 'unknown' };
  }
}

export function saveProgress(progress: UserProgress): boolean {
  return saveProgressResult(progress).ok;
}

export function clearCorruptedProgressRecord(): StorageWriteResult {
  return safeRemoveItem(STORAGE_KEY);
}
