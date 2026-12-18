import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Globe2,
  Landmark,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { JourneyStepIconKind, PAKISTAN_JOURNEY } from '../data/pakistanJourneyData';
import { JourneyState } from '../utils/journeyController';
import { PakistanChallenge } from './PakistanChallenge';

interface PakistanJourneyUIProps {
  journeyState: JourneyState;
  webglAvailable: boolean;
  onPause: () => void;
  onResume: () => void;
  onNextStep: () => void;
  onPrevStep: () => void;
  onAutoAdvanceStep: () => void;
  onReplay: () => void;
  onStartChallenge: () => void;
  onSelectAnswer: (option: string) => void;
  onNextQuestion: () => void;
  onToggleNarration: () => void;
  onExit: () => void;
}

function StepArtwork({ kind }: { kind: JourneyStepIconKind }) {
  if (kind === 'mountain') {
    return (
      <svg
        viewBox="0 0 88 56"
        className="h-14 w-22 shrink-0 rounded-xl border border-slate-700/70 bg-[#081228]"
        aria-hidden="true"
      >
        <path d="M4 50 L30 18 L48 50 Z" fill="#334155" />
        <path d="M26 50 L54 10 L82 50 Z" fill="#475569" />
        <path d="M54 10 L44 25 L50 22 L54 27 L58 21 L64 25 Z" fill="#f8fafc" />
        <path d="M30 18 L24 27 L29 25 L35 28 Z" fill="#cbd5e1" />
        <circle cx="16" cy="14" r="3" fill="#38bdf8" opacity="0.55" />
      </svg>
    );
  }

  if (kind === 'faisal_mosque') {
    return (
      <svg
        viewBox="0 0 88 56"
        className="h-14 w-22 shrink-0 rounded-xl border border-emerald-500/35 bg-[#081426]"
        aria-hidden="true"
      >
        {/* Margalla Hills backdrop */}
        <path d="M0 44 Q20 30 42 38 Q64 26 88 42 L88 56 L0 56 Z" fill="#0f293a" />
        {/* Four slender minarets */}
        <rect x="17" y="10" width="2.5" height="36" fill="#cbd5e1" />
        <polygon points="17,10 18.25,5 19.5,10" fill="#fde047" />
        <rect x="68.5" y="10" width="2.5" height="36" fill="#cbd5e1" />
        <polygon points="68.5,10 69.75,5 71,10" fill="#fde047" />
        <rect x="26" y="16" width="2" height="28" fill="#94a3b8" />
        <rect x="60" y="16" width="2" height="28" fill="#94a3b8" />
        {/* Iconic Bedouin-tent inspired sloped concrete roof */}
        <polygon points="22,46 44,15 66,46" fill="#f8fafc" />
        <polygon points="33,46 44,15 55,46" fill="#e2e8f0" />
        <line x1="44" y1="15" x2="44" y2="9" stroke="#fde047" strokeWidth="1.5" />
      </svg>
    );
  }

  if (kind === 'capital') {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
        <Landmark className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  }

  if (kind === 'culture') {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/15 text-sky-300">
      <Globe2 className="h-6 w-6" aria-hidden="true" />
    </div>
  );
}

export function PakistanJourneyUI({
  journeyState,
  webglAvailable,
  onPause,
  onResume,
  onNextStep,
  onPrevStep,
  onAutoAdvanceStep,
  onReplay,
  onStartChallenge,
  onSelectAnswer,
  onNextQuestion,
  onToggleNarration,
  onExit,
}: PakistanJourneyUIProps) {
  const steps = PAKISTAN_JOURNEY.steps;
  const currentStep = steps[journeyState.stepIndex] ?? steps[0];
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  const speechSupported = useMemo(() => {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance !== 'undefined'
    );
  }, []);

  const progressFillRef = useRef<HTMLDivElement>(null);
  const stepElapsedRef = useRef<number>(0);
  const lastStepIdentityRef = useRef<string>('');
  const onAutoAdvanceRef = useRef(onAutoAdvanceStep);
  onAutoAdvanceRef.current = onAutoAdvanceStep;
  const onPauseRef = useRef(onPause);
  onPauseRef.current = onPause;

  // Escape key exits journey cleanly from any stage
  useEffect(() => {
    if (journeyState.status === 'idle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [journeyState.status, onExit]);

  // Reset elapsed counter whenever stepIndex or sessionId changes
  useEffect(() => {
    const identity = `${journeyState.sessionId}:${journeyState.stepIndex}`;
    if (lastStepIdentityRef.current !== identity) {
      lastStepIdentityRef.current = identity;
      stepElapsedRef.current = 0;
      if (progressFillRef.current) {
        progressFillRef.current.style.width = '0%';
      }
    }
  }, [journeyState.sessionId, journeyState.stepIndex]);

  // Single authoritative monotonic animation loop using performance.now()
  useEffect(() => {
    if (journeyState.status !== 'playing') return;

    const stepDuration = currentStep.durationMs;
    let rafId = 0;
    let lastTs = performance.now();
    let cancelled = false;

    const tick = (now: number) => {
      if (cancelled) return;
      // Clamp frame delta so stalls never skip multiple steps
      const dt = Math.min(Math.max(now - lastTs, 0), 100);
      lastTs = now;
      stepElapsedRef.current += dt;

      const pct = Math.min(100, (stepElapsedRef.current / stepDuration) * 100);
      if (progressFillRef.current) {
        progressFillRef.current.style.width = `${pct.toFixed(2)}%`;
      }

      if (stepElapsedRef.current >= stepDuration) {
        onAutoAdvanceRef.current();
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [journeyState.status, journeyState.stepIndex, journeyState.sessionId, currentStep.durationMs]);

  // Pause automatically when browser tab becomes hidden (require intentional Resume)
  useEffect(() => {
    if (journeyState.status !== 'playing') return;

    const handleVisibility = () => {
      if (document.hidden) {
        if (speechSupported) {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // Ignore speech synthesis errors
          }
        }
        onPauseRef.current();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [journeyState.status, speechSupported]);

  // Optional English narration lifecycle (OFF by default, checks local voices when offline)
  useEffect(() => {
    if (!speechSupported) return;

    try {
      window.speechSynthesis.cancel();
    } catch {
      return;
    }

    if (!journeyState.narrationEnabled) {
      setSpeechNotice(null);
      return;
    }

    if (
      journeyState.status !== 'playing' ||
      (typeof document !== 'undefined' && document.hidden)
    ) {
      return;
    }

    try {
      const voices =
        typeof window.speechSynthesis.getVoices === 'function'
          ? window.speechSynthesis.getVoices()
          : [];
      const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
      const localEnglishVoice = voices.find(
        (v) => v.localService && v.lang.toLowerCase().startsWith('en'),
      );

      if (isOffline && !localEnglishVoice) {
        setSpeechNotice(
          'Offline speech voice unavailable on this browser — reading text remains available.',
        );
        return;
      }

      setSpeechNotice(null);
      const utterance = new window.SpeechSynthesisUtterance(currentStep.narration);
      if (localEnglishVoice) {
        utterance.voice = localEnglishVoice;
      }
      utterance.lang = 'en-US';
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      setSpeechNotice('Speech narration is unavailable on this browser.');
    }

    return () => {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [
    speechSupported,
    journeyState.status,
    journeyState.narrationEnabled,
    journeyState.stepIndex,
    journeyState.sessionId,
    currentStep.narration,
  ]);

  if (journeyState.status === 'idle') return null;

  // Challenge & Final Score Screen
  if (journeyState.status === 'challenge' || journeyState.status === 'results') {
    return (
      <PakistanChallenge
        journeyState={journeyState}
        onSelectAnswer={onSelectAnswer}
        onNextQuestion={onNextQuestion}
        onReplayJourney={onReplay}
        onExit={onExit}
      />
    );
  }

  // Journey Completion Screen
  if (journeyState.status === 'completed') {
    return (
      <div
        data-testid="pakistan-journey-complete"
        className="flex flex-col gap-4 rounded-2xl border border-emerald-500/35 bg-[#0C142B] p-5 text-center min-w-0"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-3xl">
          <span role="img" aria-label="Pakistan flag">
            {PAKISTAN_JOURNEY.flag}
          </span>
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold text-white">You visited Pakistan!</h2>
          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
            You traveled across Islamabad, Lahore, K2 in the Karakoram range, and Faisal Mosque. Test what you noticed with 3 quick questions.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-1.5 text-[11px] text-slate-300">
          <span className="rounded-lg border border-slate-800 bg-[#080E20] px-2.5 py-1">Islamabad</span>
          <span className="rounded-lg border border-slate-800 bg-[#080E20] px-2.5 py-1">Lahore</span>
          <span className="rounded-lg border border-slate-800 bg-[#080E20] px-2.5 py-1">K2 · 8,611 m</span>
          <span className="rounded-lg border border-slate-800 bg-[#080E20] px-2.5 py-1">Faisal Mosque</span>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onStartChallenge}
            data-testid="pakistan-take-challenge"
            className="min-h-[46px] w-full rounded-xl bg-emerald-400 px-4 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-emerald-300"
          >
            Take the Challenge
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onReplay}
              data-testid="pakistan-replay-journey"
              className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Replay Journey</span>
            </button>
            <button
              type="button"
              onClick={onExit}
              data-testid="pakistan-complete-exit"
              className="flex-1 min-h-[44px] rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              Exit
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active Step Playback (playing | paused)
  const isPaused = journeyState.status === 'paused';
  const isFirstStep = journeyState.stepIndex === 0;
  const isLastStep = journeyState.stepIndex >= steps.length - 1;

  return (
    <div
      data-testid="pakistan-journey-player"
      className="flex h-full min-h-0 flex-col gap-2 min-w-0"
    >
      {/* Top Progress + Exit + Optional Speaker */}
      <div className="flex shrink-0 items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg leading-none" aria-hidden="true">
            {PAKISTAN_JOURNEY.flag}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{PAKISTAN_JOURNEY.title}</p>
            <p
              data-testid="pakistan-step-counter"
              className="text-[11px] font-mono text-emerald-300 tabular-nums"
            >
              {journeyState.stepIndex + 1} of {steps.length}
              {isPaused ? ' · Paused' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {speechSupported && (
            <button
              type="button"
              onClick={onToggleNarration}
              aria-pressed={journeyState.narrationEnabled}
              aria-label={journeyState.narrationEnabled ? 'Mute narration' : 'Enable narration'}
              data-testid="pakistan-narration-toggle"
              className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border transition-colors ${
                journeyState.narrationEnabled
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-700 bg-[#0B1228] text-slate-300 hover:text-white'
              }`}
            >
              {journeyState.narrationEnabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            aria-label="Exit Pakistan journey"
            data-testid="pakistan-journey-exit"
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-700 bg-[#0B1228] px-3 text-xs font-semibold text-slate-200 hover:border-slate-600 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Multi-Step Segment + Active Smooth Progress Bar */}
      <div className="grid shrink-0 grid-cols-5 gap-1.5" aria-hidden="true">
        {steps.map((step, idx) => {
          const isCompleted = idx < journeyState.stepIndex;
          const isCurrent = idx === journeyState.stepIndex;
          return (
            <div key={step.id} className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              {isCompleted ? (
                <div className="h-full w-full bg-emerald-400" />
              ) : isCurrent ? (
                <div ref={progressFillRef} className="h-full bg-sky-400" style={{ width: '0%' }} />
              ) : null}
            </div>
          );
        })}
      </div>

      {!webglAvailable && (
        <div className="shrink-0 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-200">
          3D globe unavailable on this device — showing full guided text documentary mode.
        </div>
      )}

      {speechNotice && (
        <div
          role="status"
          className="shrink-0 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-1.5 text-[11px] text-amber-200"
        >
          {speechNotice}
        </div>
      )}

      {/* Scrollable Middle Step Card */}
      <div className="min-h-0 flex-1 overflow-y-auto eq-scroll rounded-2xl border border-slate-700/65 bg-[#0C142B] p-3.5">
        <div className="flex items-start gap-3">
          <StepArtwork kind={currentStep.iconKind} />
          <div className="min-w-0 flex-1">
            <span className="inline-block rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              {currentStep.badge}
            </span>
            <h2
              data-testid="pakistan-step-title"
              className="font-display text-lg font-bold text-white leading-tight mt-1"
            >
              {currentStep.title}
            </h2>
            <p className="text-xs text-sky-300 mt-0.5">{currentStep.subtitle}</p>
          </div>
        </div>

        <ul className="mt-2.5 space-y-1 border-t border-slate-800/90 pt-2 text-xs text-slate-200">
          {currentStep.facts.map((fact) => (
            <li key={fact} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>{fact}</span>
            </li>
          ))}
        </ul>

        <p className="mt-2 text-xs leading-relaxed text-slate-300">
          {currentStep.description}
        </p>

        {currentStep.coordNote && (
          <p className="mt-1.5 text-[11px] text-slate-400">{currentStep.coordNote}</p>
        )}
      </div>

      {/* Pinned Transport Controls Footer (Always visible above BottomNav) */}
      <div
        data-testid="pakistan-journey-footer"
        className="grid shrink-0 grid-cols-3 gap-2 pt-0.5"
      >
        <button
          type="button"
          onClick={onPrevStep}
          disabled={isFirstStep}
          data-testid="pakistan-btn-back"
          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold transition-colors ${
            isFirstStep
              ? 'border-slate-800/70 bg-[#090F22] text-slate-600 cursor-not-allowed opacity-50'
              : 'border-slate-700 bg-[#0B1228] text-slate-200 hover:bg-slate-800'
          }`}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={isPaused ? onResume : onPause}
          data-testid="pakistan-btn-pause-resume"
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors ${
            isPaused
              ? 'border-emerald-400 bg-emerald-400 text-slate-950 hover:bg-emerald-300'
              : 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
          }`}
        >
          {isPaused ? (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume</span>
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pause</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onNextStep}
          data-testid="pakistan-btn-next"
          className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400"
        >
          <span>{isLastStep ? 'Finish' : 'Next'}</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
