import { Place, UserProgress } from '../types/earthquest';
import { safeGetItem, safeRemoveItem, safeSetItem } from './safeStorage';
import { applyDailyRollover, getTodayKey, RECOVERY_KEY, STORAGE_KEY } from './storage';

export const MAX_BACKUP_BYTES = 1_048_576; // 1 MB limit
export const CURRENT_BACKUP_SCHEMA_VERSION = 1;
export const EARTHQUEST_APP_VERSION = '4.0';

export interface EarthQuestBackupPayload {
  app: 'EarthQuest';
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  progress: UserProgress;
}

export interface BackupValidationSuccess {
  ok: true;
  payload: EarthQuestBackupPayload;
  summary: {
    learnedCount: number;
    weakCount: number;
    totalPlaces: number;
    exportedAt: string;
    formattedDate: string;
  };
}

export interface BackupValidationFailure {
  ok: false;
  error: string;
}

export type BackupValidationResult = BackupValidationSuccess | BackupValidationFailure;

export interface ImportApplyResult {
  ok: boolean;
  progress?: UserProgress;
  error?: string;
  warning?: string;
  hasRecoverySnapshot: boolean;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isSafeNonNegativeInt(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 1_000_000_000
  );
}

function isValidIsoDateString(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 8 || value.length > 64) return false;
  return !Number.isNaN(Date.parse(value));
}

function isValidDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validatePlaceIdArray(
  raw: unknown,
  fieldLabel: string,
  validIds: Set<string>,
): { ok: true; ids: string[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.length > 80) {
      return { ok: false, error: 'This backup is damaged or incomplete.' };
    }
    if (!validIds.has(item)) {
      return {
        ok: false,
        error: `This backup contains an unknown country ID (${item}) in ${fieldLabel} and cannot be imported.`,
      };
    }
    if (!seen.has(item)) {
      seen.add(item);
      deduped.push(item);
    }
  }
  return { ok: true, ids: deduped };
}

export function formatBackupDate(isoString: string): string {
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return 'Unknown date';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(ts));
}

export function buildExportBackupObject(
  progress: UserProgress,
  now: Date = new Date(),
): EarthQuestBackupPayload {
  const totalAnswered = Math.max(0, Math.trunc(progress.totalAnswered));
  const totalCorrect = Math.min(Math.max(0, Math.trunc(progress.totalCorrect)), totalAnswered);
  const currentStreak = Math.max(0, Math.trunc(progress.currentStreak));
  const bestStreak = Math.max(Math.max(0, Math.trunc(progress.bestStreak)), currentStreak);
  const dailyIds = Array.from(new Set(progress.dailyIds));
  const dailySet = new Set(dailyIds);
  const dailyCompletedIds = Array.from(new Set(progress.dailyCompletedIds)).filter((id) =>
    dailySet.has(id),
  );

  return {
    app: 'EarthQuest',
    schemaVersion: CURRENT_BACKUP_SCHEMA_VERSION,
    appVersion: EARTHQUEST_APP_VERSION,
    exportedAt: now.toISOString(),
    progress: {
      learnedIds: Array.from(new Set(progress.learnedIds)),
      weakIds: Array.from(new Set(progress.weakIds)),
      highScore: Math.max(0, Math.trunc(progress.highScore)),
      totalCorrect,
      totalAnswered,
      currentStreak,
      bestStreak,
      dailyDate: progress.dailyDate,
      dailyIds,
      dailyCompletedIds,
    },
  };
}

export function buildExportFilename(now: Date = new Date()): string {
  return `earthquest-progress-${getTodayKey(now)}.json`;
}

export function serializeBackupJson(
  progress: UserProgress,
  now: Date = new Date(),
): string {
  return JSON.stringify(buildExportBackupObject(progress, now), null, 2);
}

/**
 * Triggers a client-side file download via Blob + ObjectURL.
 */
export function triggerJsonDownload(
  jsonText: string,
  filename: string,
): { downloaded: boolean } {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return { downloaded: false };
  }

  let url: string | null = null;
  try {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    const revokeTarget = url;
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(revokeTarget);
      } catch {
        // Ignore cleanup errors
      }
    }, 1500);
    return { downloaded: true };
  } catch {
    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
    return { downloaded: false };
  }
}

export function parseAndValidateBackup(
  rawText: string,
  allPlaces: Place[],
  byteLength?: number,
): BackupValidationResult {
  const actualBytes =
    typeof byteLength === 'number'
      ? byteLength
      : typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(rawText).length
        : rawText.length * 2;

  if (actualBytes > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'This backup file is too large. Maximum supported size is 1 MB.' };
  }

  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'This is not an EarthQuest backup.' };
  }

  if (parsed.app !== 'EarthQuest') {
    return { ok: false, error: 'This is not an EarthQuest backup.' };
  }

  if (typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion)) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  if (parsed.schemaVersion > CURRENT_BACKUP_SCHEMA_VERSION) {
    return { ok: false, error: 'This backup uses a newer version of EarthQuest.' };
  }

  if (parsed.schemaVersion < 1) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  if (!isValidIsoDateString(parsed.exportedAt)) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  if (typeof parsed.appVersion !== 'string' || parsed.appVersion.length > 32) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  const prog = parsed.progress;
  if (!isPlainObject(prog)) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  const validIds = new Set(allPlaces.map((p) => p.id));

  const learnedRes = validatePlaceIdArray(prog.learnedIds, 'learned places', validIds);
  if (!learnedRes.ok) return { ok: false, error: learnedRes.error };

  const weakRes = validatePlaceIdArray(prog.weakIds, 'weak places', validIds);
  if (!weakRes.ok) return { ok: false, error: weakRes.error };

  const dailyIdsRes = validatePlaceIdArray(prog.dailyIds, 'Daily 10', validIds);
  if (!dailyIdsRes.ok) return { ok: false, error: dailyIdsRes.error };

  if (dailyIdsRes.ids.length > 10) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  const dailyCompletedRes = validatePlaceIdArray(
    prog.dailyCompletedIds,
    'Daily 10 completed items',
    validIds,
  );
  if (!dailyCompletedRes.ok) return { ok: false, error: dailyCompletedRes.error };

  const dailyIdSet = new Set(dailyIdsRes.ids);
  for (const completedId of dailyCompletedRes.ids) {
    if (!dailyIdSet.has(completedId)) {
      return { ok: false, error: 'This backup is damaged or incomplete.' };
    }
  }

  if (
    !isSafeNonNegativeInt(prog.highScore) ||
    !isSafeNonNegativeInt(prog.totalCorrect) ||
    !isSafeNonNegativeInt(prog.totalAnswered) ||
    !isSafeNonNegativeInt(prog.currentStreak) ||
    !isSafeNonNegativeInt(prog.bestStreak)
  ) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  // V4 regression guards: reject impossible statistical counters
  if (prog.totalCorrect > prog.totalAnswered) {
    return { ok: false, error: 'This backup contains impossible answer statistics and was rejected.' };
  }
  if (prog.currentStreak > prog.bestStreak) {
    return { ok: false, error: 'This backup contains impossible streak statistics and was rejected.' };
  }

  if (!isValidDayKey(prog.dailyDate)) {
    return { ok: false, error: 'This backup is damaged or incomplete.' };
  }

  const cleanProgress: UserProgress = {
    learnedIds: learnedRes.ids,
    weakIds: weakRes.ids,
    highScore: prog.highScore,
    totalCorrect: prog.totalCorrect,
    totalAnswered: prog.totalAnswered,
    currentStreak: prog.currentStreak,
    bestStreak: prog.bestStreak,
    dailyDate: prog.dailyDate,
    dailyIds: dailyIdsRes.ids,
    dailyCompletedIds: dailyCompletedRes.ids,
  };

  return {
    ok: true,
    payload: {
      app: 'EarthQuest',
      schemaVersion: parsed.schemaVersion,
      appVersion: parsed.appVersion,
      exportedAt: parsed.exportedAt,
      progress: cleanProgress,
    },
    summary: {
      learnedCount: cleanProgress.learnedIds.length,
      weakCount: cleanProgress.weakIds.length,
      totalPlaces: allPlaces.length,
      exportedAt: parsed.exportedAt,
      formattedDate: formatBackupDate(parsed.exportedAt),
    },
  };
}

export function hasRecoverySnapshot(): boolean {
  const res = safeGetItem(RECOVERY_KEY);
  return res.ok && Boolean(res.value);
}

export function applyProgressImportWithRecovery(
  currentProgress: UserProgress,
  importedProgress: UserProgress,
  allPlaces?: Place[],
  todayKey: string = getTodayKey(),
): ImportApplyResult {
  const finalProgress = allPlaces
    ? applyDailyRollover(importedProgress, allPlaces, todayKey)
    : importedProgress;

  const serializedCurrent = JSON.stringify(currentProgress);
  const serializedImported = JSON.stringify(finalProgress);

  // Step 1: Write & verify recovery snapshot before mutating STORAGE_KEY
  const snapWrite = safeSetItem(RECOVERY_KEY, serializedCurrent);
  const snapVerify = snapWrite.ok ? safeGetItem(RECOVERY_KEY) : null;
  if (!snapWrite.ok || !snapVerify?.ok || snapVerify.value !== serializedCurrent) {
    return {
      ok: false,
      error: 'Could not save a safety backup before importing. Your current progress is unchanged.',
      hasRecoverySnapshot: hasRecoverySnapshot(),
    };
  }

  // Step 2: Write & verify imported progress; rollback on failure
  const mainWrite = safeSetItem(STORAGE_KEY, serializedImported);
  const mainVerify = mainWrite.ok ? safeGetItem(STORAGE_KEY) : null;

  if (!mainWrite.ok || !mainVerify?.ok || mainVerify.value !== serializedImported) {
    const rollbackWrite = safeSetItem(STORAGE_KEY, serializedCurrent);
    const rollbackCheck = rollbackWrite.ok ? safeGetItem(STORAGE_KEY) : null;
    const rollbackOk = Boolean(rollbackWrite.ok && rollbackCheck?.ok && rollbackCheck.value === serializedCurrent);
    return {
      ok: false,
      error: rollbackOk
        ? 'Storage is full or blocked. Your previous progress was verified safe.'
        : 'Storage write failed and rollback could not be verified. Please export your progress.',
      hasRecoverySnapshot: hasRecoverySnapshot(),
    };
  }

  return {
    ok: true,
    progress: finalProgress,
    hasRecoverySnapshot: true,
  };
}

export function undoLastProgressImport(
  allPlaces: Place[],
  todayKey: string = getTodayKey(),
): ImportApplyResult {
  const read = safeGetItem(RECOVERY_KEY);
  if (!read.ok) {
    return {
      ok: false,
      error: 'Could not read the recovery backup from browser storage.',
      hasRecoverySnapshot: hasRecoverySnapshot(),
    };
  }

  if (!read.value) {
    return {
      ok: false,
      error: 'No recent import backup is available to undo.',
      hasRecoverySnapshot: false,
    };
  }

  try {
    const parsed = JSON.parse(read.value) as unknown;
    if (!isPlainObject(parsed)) {
      return {
        ok: false,
        error: 'The saved undo backup is damaged.',
        hasRecoverySnapshot: true,
      };
    }

    const validIds = new Set(allPlaces.map((p) => p.id));
    const learnedRes = validatePlaceIdArray(parsed.learnedIds, 'learned places', validIds);
    const weakRes = validatePlaceIdArray(parsed.weakIds, 'weak places', validIds);
    const dailyIdsRes = validatePlaceIdArray(parsed.dailyIds, 'Daily 10', validIds);
    const dailyCompletedRes = validatePlaceIdArray(
      parsed.dailyCompletedIds,
      'Daily 10 completed items',
      validIds,
    );

    if (
      !learnedRes.ok ||
      !weakRes.ok ||
      !dailyIdsRes.ok ||
      !dailyCompletedRes.ok ||
      dailyIdsRes.ids.length > 10 ||
      !isSafeNonNegativeInt(parsed.highScore) ||
      !isSafeNonNegativeInt(parsed.totalCorrect) ||
      !isSafeNonNegativeInt(parsed.totalAnswered) ||
      !isSafeNonNegativeInt(parsed.currentStreak) ||
      !isSafeNonNegativeInt(parsed.bestStreak) ||
      parsed.totalCorrect > parsed.totalAnswered ||
      parsed.currentStreak > parsed.bestStreak ||
      !isValidDayKey(parsed.dailyDate)
    ) {
      return {
        ok: false,
        error: 'The saved undo backup is incomplete and could not be restored.',
        hasRecoverySnapshot: true,
      };
    }

    const dailySet = new Set(dailyIdsRes.ids);
    const validCompleted = dailyCompletedRes.ids.filter((id) => dailySet.has(id));

    const restored = applyDailyRollover(
      {
        learnedIds: learnedRes.ids,
        weakIds: weakRes.ids,
        highScore: parsed.highScore,
        totalCorrect: parsed.totalCorrect,
        totalAnswered: parsed.totalAnswered,
        currentStreak: parsed.currentStreak,
        bestStreak: parsed.bestStreak,
        dailyDate: parsed.dailyDate,
        dailyIds: dailyIdsRes.ids,
        dailyCompletedIds: validCompleted,
      },
      allPlaces,
      todayKey,
    );

    const serializedRestored = JSON.stringify(restored);
    const writeRes = safeSetItem(STORAGE_KEY, serializedRestored);
    const verifyRes = writeRes.ok ? safeGetItem(STORAGE_KEY) : null;
    if (!writeRes.ok || !verifyRes?.ok || verifyRes.value !== serializedRestored) {
      return {
        ok: false,
        error: 'Could not restore the previous progress backup to browser storage.',
        hasRecoverySnapshot: hasRecoverySnapshot(),
      };
    }

    // Recovery cleanup failure must NOT falsely fail a verified successful progress restore
    const cleanupRes = safeRemoveItem(RECOVERY_KEY);
    return {
      ok: true,
      progress: restored,
      warning: cleanupRes.ok
        ? undefined
        : 'Progress restored, though the temporary undo snapshot could not be cleared.',
      hasRecoverySnapshot: !cleanupRes.ok,
    };
  } catch {
    return {
      ok: false,
      error: 'Could not restore the previous progress backup.',
      hasRecoverySnapshot: hasRecoverySnapshot(),
    };
  }
}
