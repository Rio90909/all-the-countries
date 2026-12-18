import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  MapPin,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { OfflineStatusState } from '../hooks/useOfflineStatus';
import { Place, UserProgress } from '../types/earthquest';
import { OfflineStatus } from './OfflineStatus';
import {
  applyProgressImportWithRecovery,
  BackupValidationSuccess,
  buildExportFilename,
  hasRecoverySnapshot,
  MAX_BACKUP_BYTES,
  parseAndValidateBackup,
  serializeBackupJson,
  triggerJsonDownload,
  undoLastProgressImport,
} from '../utils/progressBackup';

interface LearnViewProps {
  allPlaces: Place[];
  progress: UserProgress;
  offline: OfflineStatusState;
  storageNotice?: { kind: 'corrupted' | 'unavailable' | 'quota'; message: string } | null;
  rawCorruptedProgress?: string | null;
  onReplaceCorruptedStorage?: () => void;
  onToggleLearned: (id: string) => void;
  onCompleteDailyPlace: (id: string) => void;
  onClearWeakPlace: (id: string) => void;
  onFocusGlobe: (place: Place) => void;
  onStartQuizTab: () => void;
  onReplaceProgress: (nextProgress: UserProgress) => void;
}

export function LearnView({
  allPlaces,
  progress,
  offline,
  storageNotice,
  rawCorruptedProgress,
  onReplaceCorruptedStorage,
  onToggleLearned,
  onCompleteDailyPlace,
  onClearWeakPlace,
  onFocusGlobe,
  onStartQuizTab,
  onReplaceProgress,
}: LearnViewProps) {
  const { learnedIds, weakIds, dailyIds, dailyCompletedIds } = progress;
  const [revealedCardId, setRevealedCardId] = useState<string | null>(null);
  const [learnTab, setLearnTab] = useState<'daily' | 'weak' | 'memorized'>('daily');

  // Feature A: Progress Export & Import states
  const [backupNotice, setBackupNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [fallbackJson, setFallbackJson] = useState<string | null>(null);
  const [copiedFallback, setCopiedFallback] = useState(false);
  const [pendingImport, setPendingImport] = useState<BackupValidationSuccess | null>(null);
  const [recoveryAvailable, setRecoveryAvailable] = useState<boolean>(() => hasRecoverySnapshot());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelDialogBtnRef = useRef<HTMLButtonElement>(null);
  const confirmDialogBtnRef = useRef<HTMLButtonElement>(null);

  const placeMap = useMemo(() => new Map(allPlaces.map((p) => [p.id, p])), [allPlaces]);
  const learnedSet = useMemo(() => new Set(learnedIds), [learnedIds]);
  const dailyCompletedSet = useMemo(() => new Set(dailyCompletedIds), [dailyCompletedIds]);

  const dailyPlaces = useMemo(
    () => dailyIds.map((id) => placeMap.get(id)).filter((p): p is Place => Boolean(p)),
    [dailyIds, placeMap],
  );

  const weakPlaces = useMemo(
    () => weakIds.map((id) => placeMap.get(id)).filter((p): p is Place => Boolean(p)),
    [weakIds, placeMap],
  );

  const learnedPlaces = useMemo(
    () => learnedIds.map((id) => placeMap.get(id)).filter((p): p is Place => Boolean(p)),
    [learnedIds, placeMap],
  );

  const dailyDoneCount = dailyCompletedIds.length;
  const overallPct = allPlaces.length > 0 ? Math.round((learnedIds.length / allPlaces.length) * 100) : 0;

  // Sync recovery availability indicator whenever progress updates
  useEffect(() => {
    setRecoveryAvailable(hasRecoverySnapshot());
  }, [progress]);

  // Accessible keyboard handling for import confirmation dialog (Escape + focus trap + focus restore)
  useEffect(() => {
    if (!pendingImport) return;
    cancelDialogBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPendingImport(null);
        window.setTimeout(() => importTriggerRef.current?.focus(), 0);
        return;
      }
      if (e.key === 'Tab') {
        const cancelEl = cancelDialogBtnRef.current;
        const confirmEl = confirmDialogBtnRef.current;
        if (!cancelEl || !confirmEl) return;
        if (e.shiftKey) {
          if (document.activeElement === cancelEl) {
            e.preventDefault();
            confirmEl.focus();
          }
        } else if (document.activeElement === confirmEl) {
          e.preventDefault();
          cancelEl.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingImport]);

  const handleExportProgress = () => {
    const now = new Date();
    const jsonText = serializeBackupJson(progress, now);
    const filename = buildExportFilename(now);
    const { downloaded } = triggerJsonDownload(jsonText, filename);

    setCopiedFallback(false);
    if (downloaded) {
      setFallbackJson(null);
      setBackupNotice({
        kind: 'success',
        text: 'Your progress backup is ready.',
      });
    } else {
      setFallbackJson(jsonText);
      setBackupNotice({
        kind: 'success',
        text: 'Automatic download is unavailable here. Copy the backup text below to save it.',
      });
    }
  };

  const handleCopyFallback = async () => {
    if (!fallbackJson) return;
    try {
      await navigator.clipboard.writeText(fallbackJson);
      setCopiedFallback(true);
    } catch {
      setBackupNotice({
        kind: 'error',
        text: 'Could not copy automatically. Select the text box below and copy it manually.',
      });
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value immediately so user can re-select the exact same file after error/cancel
    e.target.value = '';
    if (!file) return;

    setFallbackJson(null);

    if (file.size > MAX_BACKUP_BYTES) {
      setBackupNotice({
        kind: 'error',
        text: 'This backup file is too large. Maximum supported size is 1 MB.',
      });
      return;
    }

    try {
      const rawText = await file.text();
      const validation = parseAndValidateBackup(rawText, allPlaces, file.size);
      if (!validation.ok) {
        setBackupNotice({ kind: 'error', text: validation.error });
        return;
      }
      setBackupNotice(null);
      setPendingImport(validation);
    } catch {
      setBackupNotice({
        kind: 'error',
        text: 'Could not read the selected file on this device.',
      });
    }
  };

  const handleCancelImport = () => {
    setPendingImport(null);
    window.setTimeout(() => importTriggerRef.current?.focus(), 0);
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const result = applyProgressImportWithRecovery(progress, pendingImport.payload.progress, allPlaces);
    setPendingImport(null);

    if (!result.ok || !result.progress) {
      setRecoveryAvailable(result.hasRecoverySnapshot);
      setBackupNotice({
        kind: 'error',
        text: result.error ?? 'Could not save the imported backup.',
      });
      window.setTimeout(() => importTriggerRef.current?.focus(), 0);
      return;
    }

    onReplaceProgress(result.progress);
    setRecoveryAvailable(result.hasRecoverySnapshot);
    setBackupNotice({
      kind: 'success',
      text: result.warning
        ? `Progress imported successfully. (${result.warning})`
        : 'Progress imported successfully.',
    });
    window.setTimeout(() => importTriggerRef.current?.focus(), 0);
  };

  const handleUndoImport = () => {
    const result = undoLastProgressImport(allPlaces);
    if (!result.ok || !result.progress) {
      setRecoveryAvailable(result.hasRecoverySnapshot);
      setBackupNotice({
        kind: 'error',
        text: result.error ?? 'Could not undo the last import.',
      });
      return;
    }

    onReplaceProgress(result.progress);
    setRecoveryAvailable(false);
    setBackupNotice({
      kind: 'success',
      text: 'Previous progress restored.',
    });
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Storage Safety / Corrupted Data Recovery Card */}
      {storageNotice && (
        <div
          role="alert"
          data-testid="learn-storage-recovery-card"
          className="rounded-2xl border border-amber-500/45 bg-amber-500/12 p-3.5 text-xs text-amber-100 space-y-2"
        >
          <p className="font-semibold text-amber-200">{storageNotice.message}</p>
          {storageNotice.kind === 'corrupted' && (
            <div className="flex flex-wrap gap-2">
              {rawCorruptedProgress && (
                <button
                  type="button"
                  onClick={() => {
                    const filename = `earthquest-corrupted-${Date.now()}.txt`;
                    const res = triggerJsonDownload(rawCorruptedProgress, filename);
                    if (!res.downloaded) {
                      setFallbackJson(rawCorruptedProgress);
                    }
                  }}
                  data-testid="download-corrupted-copy-btn"
                  className="min-h-[40px] rounded-xl border border-amber-400/50 bg-[#0B1228] px-3 text-xs font-semibold text-amber-200 hover:bg-slate-800"
                >
                  Download Corrupted Copy
                </button>
              )}
              {onReplaceCorruptedStorage && (
                <button
                  type="button"
                  onClick={onReplaceCorruptedStorage}
                  data-testid="replace-corrupted-storage-btn"
                  className="min-h-[40px] rounded-xl bg-amber-400 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  Start Fresh Save Here
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Progress Overview Card */}
      <div className="rounded-2xl border border-slate-700/60 bg-[#0C142B] p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Daily 10 &amp; Mastery</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Memorize 10 places a day and review your weak spots.
            </p>
          </div>
          <div className="text-right tabular-nums">
            <div className="font-mono text-xl font-bold text-emerald-300">
              {learnedIds.length}/{allPlaces.length}
            </div>
            <div className="text-[11px] text-slate-400">{overallPct}% learned</div>
          </div>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-400 transition-all duration-300"
            style={{ width: `${overallPct}%` }}
          />
        </div>
      </div>

      {/* Offline PWA Readiness & Storage Usage Card */}
      <OfflineStatus offline={offline} />

      {/* Compact Progress Backup Card (Feature A) */}
      <section
        aria-label="Progress Backup"
        data-testid="progress-backup-section"
        className="rounded-2xl border border-slate-800/90 bg-[#0A1125] p-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-white">Progress Backup</h3>
            <p className="text-[11px] text-slate-400">
              Save or restore your learned countries, streaks, and Daily 10.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          aria-label="Choose EarthQuest progress backup JSON file"
          data-testid="import-file-input"
          className="sr-only"
        />

        <div className="mt-2.5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportProgress}
            data-testid="export-progress-btn"
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1631] px-3 py-2 text-xs font-semibold text-sky-300 hover:border-sky-400/60 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Export Progress</span>
          </button>

          <button
            ref={importTriggerRef}
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-testid="import-progress-btn"
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0D1631] px-3 py-2 text-xs font-semibold text-slate-100 hover:border-sky-400/60 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Import Progress</span>
          </button>
        </div>

        {recoveryAvailable && (
          <button
            type="button"
            onClick={handleUndoImport}
            data-testid="undo-import-btn"
            className="mt-2 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Undo last import</span>
          </button>
        )}

        {backupNotice && (
          <div
            role={backupNotice.kind === 'error' ? 'alert' : 'status'}
            data-testid="backup-status-message"
            className={`mt-2.5 rounded-xl border px-3 py-2 text-xs font-medium ${
              backupNotice.kind === 'error'
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {backupNotice.text}
          </div>
        )}

        {fallbackJson && (
          <div className="mt-2.5 rounded-xl border border-slate-700 bg-[#070C1D] p-2.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[11px] font-semibold text-slate-300">Backup JSON</span>
              <button
                type="button"
                onClick={handleCopyFallback}
                className="flex min-h-[34px] items-center gap-1 rounded-lg bg-sky-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-sky-400"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>{copiedFallback ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <textarea
              readOnly
              value={fallbackJson}
              rows={4}
              aria-label="Backup JSON text"
              className="w-full rounded-lg border border-slate-800 bg-[#050814] p-2 font-mono text-[11px] text-slate-300"
            />
          </div>
        )}
      </section>

      {/* Sub-navigation */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#080E20] p-1">
        <button
          type="button"
          onClick={() => setLearnTab('daily')}
          aria-pressed={learnTab === 'daily'}
          className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
            learnTab === 'daily' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          Daily 10 ({dailyDoneCount}/10)
        </button>
        <button
          type="button"
          onClick={() => setLearnTab('weak')}
          aria-pressed={learnTab === 'weak'}
          className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
            learnTab === 'weak' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          Weak ({weakPlaces.length})
        </button>
        <button
          type="button"
          onClick={() => setLearnTab('memorized')}
          aria-pressed={learnTab === 'memorized'}
          className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
            learnTab === 'memorized' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          Memorized ({learnedPlaces.length})
        </button>
      </div>

      {/* DAILY 10 CHALLENGE */}
      {learnTab === 'daily' && (
        <div className="flex flex-col gap-2.5">
          {dailyDoneCount === 10 && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
              <Sparkles className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>Daily 10 Challenge complete! Great memory work today.</span>
            </div>
          )}

          {dailyPlaces.map((place, index) => {
            const done = dailyCompletedSet.has(place.id);
            const revealed = revealedCardId === place.id;
            return (
              <div
                key={place.id}
                className={`rounded-2xl border p-3.5 transition-colors ${
                  done
                    ? 'border-emerald-500/35 bg-emerald-500/8'
                    : 'border-slate-800/90 bg-[#0A1024]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onFocusGlobe(place);
                      setRevealedCardId(revealed ? null : place.id);
                    }}
                    className="flex flex-1 items-center gap-3 text-left min-w-0"
                  >
                    <span className="font-mono text-xs text-slate-500 tabular-nums w-5 shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="text-3xl leading-none shrink-0" aria-hidden="true">
                      {place.flag}
                    </span>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-white truncate">
                        {place.name}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {revealed ? `${place.capital} · ${place.language}` : `${place.continent} · Tap to reveal`}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRevealedCardId(revealed ? null : place.id)}
                      aria-label={revealed ? `Hide ${place.name} capital` : `Reveal ${place.name} capital`}
                      className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-800 bg-[#0D152E] text-slate-300 hover:text-white"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onCompleteDailyPlace(place.id)}
                      aria-label={done ? `${place.name} completed` : `Mark ${place.name} memorized`}
                      className={`flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                        done
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                      <span>{done ? 'Done' : 'Got it'}</span>
                    </button>
                  </div>
                </div>

                {revealed && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-xs text-slate-300">
                    <span>
                      Capital: <strong className="text-white">{place.capital}</strong> · Currency:{' '}
                      <strong className="text-white">{place.currency}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onFocusGlobe(place)}
                      className="flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      <span>Show on Globe</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* WEAK COUNTRIES REVIEW */}
      {learnTab === 'weak' && (
        <div className="flex flex-col gap-2.5">
          {weakPlaces.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0A1024] p-5 text-center">
              <p className="text-sm font-medium text-slate-200">No weak countries right now</p>
              <p className="text-xs text-slate-400 mt-1">
                Play Quiz mode—any missed answers automatically appear here so you can drill them.
              </p>
              <button
                type="button"
                onClick={onStartQuizTab}
                className="mt-3 min-h-[44px] rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                Go to Quiz
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  Review these places, then quiz again to clear them.
                </p>
                <button
                  type="button"
                  onClick={onStartQuizTab}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Drill in Quiz</span>
                </button>
              </div>
              {weakPlaces.map((place) => (
                <div
                  key={place.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-[#0A1024] p-3.5"
                >
                  <button
                    type="button"
                    onClick={() => onFocusGlobe(place)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <span className="text-3xl leading-none shrink-0">{place.flag}</span>
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-white truncate">
                        {place.name}
                      </div>
                      <div className="text-xs text-slate-300 truncate">
                        Capital: {place.capital} · {place.continent}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onClearWeakPlace(place.id)}
                    className="min-h-[40px] shrink-0 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-slate-700"
                  >
                    Mastered
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* MEMORIZED COUNTRIES */}
      {learnTab === 'memorized' && (
        <div className="flex flex-col gap-2">
          {learnedPlaces.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0A1024] p-5 text-center">
              <p className="text-sm font-medium text-slate-200">No memorized countries yet</p>
              <p className="text-xs text-slate-400 mt-1">
                Tap "Got it" on Daily 10 cards or "Mark Learned" when exploring any country.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 rounded-2xl border border-slate-800/90 bg-[#0A1024] overflow-hidden">
              {learnedPlaces.map((place) => (
                <div
                  key={place.id}
                  className="flex min-h-[54px] items-center justify-between gap-3 px-3.5 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onFocusGlobe(place)}
                    className="flex flex-1 items-center gap-3 text-left min-w-0"
                  >
                    <span className="text-2xl leading-none shrink-0">{place.flag}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{place.name}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {place.capital} · {place.continent}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleLearned(place.id)}
                    aria-label={`Remove ${place.name} from memorized`}
                    className="flex min-h-[40px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-emerald-300 hover:bg-slate-800"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{learnedSet.has(place.id) ? 'Learned' : ''}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Accessible Import Preview & Confirmation Modal */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-confirm-title"
          data-testid="import-confirm-dialog"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#0C142B] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 id="import-confirm-title" className="font-display text-lg font-bold text-white">
                  Replace Current Progress?
                </h3>
                <p className="mt-1 text-xs text-amber-200">
                  Importing will replace your current progress.
                </p>
              </div>
            </div>

            <dl className="mt-4 space-y-2 rounded-xl border border-slate-800 bg-[#080E20] p-3 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Current progress</dt>
                <dd className="font-mono font-bold text-white">
                  {learnedIds.length}/{allPlaces.length}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Backup progress</dt>
                <dd className="font-mono font-bold text-emerald-300">
                  {pendingImport.summary.learnedCount}/{pendingImport.summary.totalPlaces}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-400">Backup date</dt>
                <dd className="font-medium text-slate-200">
                  {pendingImport.summary.formattedDate}
                </dd>
              </div>
            </dl>

            <div className="mt-4 flex gap-2.5">
              <button
                ref={cancelDialogBtnRef}
                type="button"
                onClick={handleCancelImport}
                data-testid="import-cancel-btn"
                className="flex-1 min-h-[44px] rounded-xl border border-slate-700 bg-slate-800/85 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                ref={confirmDialogBtnRef}
                type="button"
                onClick={handleConfirmImport}
                data-testid="import-confirm-btn"
                className="flex-1 min-h-[44px] rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400"
              >
                Import Backup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
