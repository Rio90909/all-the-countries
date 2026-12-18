import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { STARTER_CITIES } from './data/cities';
import { COUNTRIES } from './data/countries';
import { HIDDEN_PLACES, SPECIAL_PLACES } from './data/hiddenPlaces';
import { PAKISTAN_JOURNEY } from './data/pakistanJourneyData';
import { useGlobeLayers } from './hooks/useGlobeLayers';
import { useOfflineStatus } from './hooks/useOfflineStatus';
import { CityRecord } from './types/content';
import { Difficulty, NavTab, Place, QuizMode, UserProgress } from './types/earthquest';
import {
  clearCorruptedProgressRecord,
  createInitialProgress,
  loadProgressWithStatus,
  saveProgressResult,
} from './utils/storage';
import {
  CameraPose,
  CameraViewMode,
  GlobeCameraController,
  isValidCoordinates,
} from './utils/globeCameraController';
import {
  advanceJourneyTickState,
  createInitialJourneyState,
  exitJourneyState,
  JourneyState,
  nextChallengeQuestionState,
  nextStepState,
  pauseJourneyState,
  prevStepState,
  replayJourneyState,
  resumeJourneyState,
  startChallengeState,
  startJourneyState,
  submitChallengeAnswerState,
  toggleNarrationState,
} from './utils/journeyController';
import {
  QuizSessionState,
  advanceQuizQuestion,
  buildQuizDeck,
  createQuizSession,
  submitQuizAnswer,
} from './utils/quizEngine';
import { GlobeCanvas, GlobeFocusTarget } from './components/GlobeCanvas';
import { TopHud } from './components/TopHud';
import { BottomNav } from './components/BottomNav';
import { ExploreView } from './components/ExploreView';
import { QuizView } from './components/QuizView';
import { HiddenWorldView } from './components/HiddenWorldView';
import { HistoryView } from './components/HistoryView';
import { LearnView } from './components/LearnView';
import { PakistanJourneyUI } from './components/PakistanJourneyUI';

const ALL_PLACES: Place[] = [...COUNTRIES, ...HIDDEN_PLACES, ...SPECIAL_PLACES];

interface PreJourneySnapshot {
  activeTab: NavTab;
  selectedPlace: Place | null;
  selectedCity: CityRecord | null;
  focusTarget: GlobeFocusTarget | null;
  cameraPose: CameraPose | null;
  mobileSheetExpanded: boolean;
}

type AppStorageNotice = {
  kind: 'corrupted' | 'unavailable' | 'quota';
  message: string;
} | null;

export default function App() {
  const initialLoadRef = useRef<ReturnType<typeof loadProgressWithStatus> | null>(null);
  if (!initialLoadRef.current) {
    initialLoadRef.current = loadProgressWithStatus(ALL_PLACES);
  }

  const [activeTab, setActiveTab] = useState<NavTab>('explore');
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [selectedCity, setSelectedCity] = useState<CityRecord | null>(null);
  const [focusTarget, setFocusTarget] = useState<GlobeFocusTarget | null>(null);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState<boolean>(true);
  const [progress, setProgress] = useState<UserProgress>(() => initialLoadRef.current!.progress);
  const [rawCorruptedProgress, setRawCorruptedProgress] = useState<string | null>(() =>
    initialLoadRef.current!.status === 'corrupted'
      ? initialLoadRef.current!.rawCorruptedValue ?? null
      : null,
  );
  const [storageNotice, setStorageNotice] = useState<AppStorageNotice>(() => {
    const status = initialLoadRef.current!.status;
    if (status === 'corrupted') {
      return {
        kind: 'corrupted',
        message:
          'Saved progress looks damaged. Original browser data was preserved—open Learn to download a copy or start fresh.',
      };
    }
    if (status === 'unavailable') {
      return {
        kind: 'unavailable',
        message:
          'Browser storage is blocked. EarthQuest still works in memory, but progress may disappear when you close.',
      };
    }
    return null;
  });

  const [webglAvailable, setWebglAvailable] = useState<boolean>(true);
  const [globeNotice, setGlobeNotice] = useState<string | null>(null);

  // Persistent Quiz state lifted to App so settings/session survive tab switching
  const [quizMode, setQuizMode] = useState<QuizMode>('flag');
  const [quizDifficulty, setQuizDifficulty] = useState<Difficulty>('easy');
  const [quizSession, setQuizSession] = useState<QuizSessionState | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [feedbackState, setFeedbackState] = useState<'idle' | 'correct' | 'wrong'>('idle');

  // Authoritative Pakistan Earth Cinema journey state
  const [journeyState, setJourneyState] = useState<JourneyState>(() => createInitialJourneyState());
  const journeyStateRef = useRef(journeyState);
  journeyStateRef.current = journeyState;

  // V4 Offline PWA & Globe Layers hooks
  const offline = useOfflineStatus();
  const { layers, updateLayers, resetLayers } = useGlobeLayers();

  const panelScrollRef = useRef<HTMLDivElement>(null);
  const cameraControllerRef = useRef<GlobeCameraController | null>(null);
  const preJourneyRef = useRef<PreJourneySnapshot | null>(null);
  const hasMountedRef = useRef(false);
  const skipNextAutoSaveRef = useRef(false);
  const quizAnswerLockRef = useRef(false);
  const challengeAnswerLockRef = useRef(false);
  const unresolvedCorruptionRef = useRef(initialLoadRef.current!.status === 'corrupted');

  // Safe auto-save: skip initial mount, skip single tick after atomic import/undo,
  // and NEVER overwrite unresolved corrupted progress until explicit replacement.
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    if (unresolvedCorruptionRef.current) {
      return;
    }

    const res = saveProgressResult(progress);
    if (!res.ok) {
      if (res.errorKind === 'quota') {
        setStorageNotice({
          kind: 'quota',
          message:
            'Storage space is full so this save failed. Export your progress in Learn to avoid losing data.',
        });
      } else {
        setStorageNotice({
          kind: 'unavailable',
          message:
            'Browser storage is unavailable right now. Export your progress in Learn to keep a safe copy.',
        });
      }
    } else {
      setStorageNotice((prev) => (prev && prev.kind === 'quota' ? null : prev));
    }
  }, [progress]);

  const handleReplaceProgress = useCallback((nextProgress: UserProgress) => {
    unresolvedCorruptionRef.current = false;
    setRawCorruptedProgress(null);
    setStorageNotice(null);
    skipNextAutoSaveRef.current = true;
    quizAnswerLockRef.current = false;
    challengeAnswerLockRef.current = false;
    setProgress(nextProgress);
  }, []);

  const handleReplaceCorruptedStorage = useCallback(() => {
    clearCorruptedProgressRecord();
    unresolvedCorruptionRef.current = false;
    setRawCorruptedProgress(null);
    const fresh = createInitialProgress(ALL_PLACES);
    const saved = saveProgressResult(fresh);
    if (!saved.ok) {
      setStorageNotice({
        kind: saved.errorKind === 'quota' ? 'quota' : 'unavailable',
        message: 'Could not write fresh save to browser storage. You can keep playing and export a backup.',
      });
    } else {
      setStorageNotice(null);
    }
    skipNextAutoSaveRef.current = true;
    setProgress(fresh);
  }, []);

  const focusOnCoords = useCallback(
    (
      lat: number,
      lng: number,
      label?: string,
      options?: { view?: CameraViewMode; durationMs?: number; markerMode?: 'beacon' | 'mountain' },
    ) => {
      if (!isValidCoordinates(lat, lng)) {
        setGlobeNotice('Location coordinates are missing or invalid for this entry.');
        return;
      }
      setGlobeNotice(null);
      setFocusTarget({
        lat,
        lng,
        label,
        view: options?.view ?? 'country',
        durationMs: options?.durationMs,
        markerMode: options?.markerMode,
        nonce: Date.now() + Math.random(),
      });
    },
    [],
  );

  const focusOnPlace = useCallback(
    (place: Place) => {
      focusOnCoords(place.lat, place.lng, place.name, { view: 'country' });
    },
    [focusOnCoords],
  );

  // Sync camera smoothly to current step whenever active step changes in Pakistan Earth Cinema
  const flyToJourneyStep = useCallback(
    (stepIdx: number) => {
      const step = PAKISTAN_JOURNEY.steps[stepIdx];
      if (!step) return;
      focusOnCoords(step.lat, step.lng, step.title, {
        view: step.view,
        durationMs: step.flyDurationMs,
        markerMode: step.id === 'k2' ? 'mountain' : 'beacon',
      });
    },
    [focusOnCoords],
  );

  const handleStartPakistanJourney = useCallback(() => {
    const pose = cameraControllerRef.current?.getCameraPose?.() ?? null;
    preJourneyRef.current = {
      activeTab,
      selectedPlace,
      selectedCity,
      focusTarget,
      cameraPose: pose,
      mobileSheetExpanded,
    };
    setMobileSheetExpanded(true);
    challengeAnswerLockRef.current = false;
    setJourneyState((prev) => startJourneyState(prev));
    flyToJourneyStep(0);
    panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab, selectedPlace, selectedCity, focusTarget, mobileSheetExpanded, flyToJourneyStep]);

  const handlePauseJourney = useCallback(() => {
    cameraControllerRef.current?.cancelFlight();
    setJourneyState((prev) => pauseJourneyState(prev));
  }, []);

  const handleResumeJourney = useCallback(() => {
    const prev = journeyStateRef.current;
    const next = resumeJourneyState(prev);
    setJourneyState(next);
    if (next.status === 'playing') {
      flyToJourneyStep(next.stepIndex);
    }
  }, [flyToJourneyStep]);

  const handleNextJourneyStep = useCallback(() => {
    cameraControllerRef.current?.cancelFlight();
    const prev = journeyStateRef.current;
    const next = nextStepState(prev, PAKISTAN_JOURNEY.steps.length);
    setJourneyState(next);
    if (next.status === 'playing' || next.status === 'paused') {
      flyToJourneyStep(next.stepIndex);
    }
  }, [flyToJourneyStep]);

  const handlePrevJourneyStep = useCallback(() => {
    cameraControllerRef.current?.cancelFlight();
    const prev = journeyStateRef.current;
    const next = prevStepState(prev);
    setJourneyState(next);
    if (next.stepIndex !== prev.stepIndex) {
      flyToJourneyStep(next.stepIndex);
    }
  }, [flyToJourneyStep]);

  const handleAutoAdvanceStep = useCallback(() => {
    const prev = journeyStateRef.current;
    if (prev.status !== 'playing') return;
    const currentStep = PAKISTAN_JOURNEY.steps[prev.stepIndex];
    const { nextState, stepChanged } = advanceJourneyTickState(
      prev,
      currentStep?.durationMs ?? 8000,
      currentStep?.durationMs ?? 8000,
      PAKISTAN_JOURNEY.steps.length,
    );
    setJourneyState(nextState);
    if (stepChanged && nextState.status === 'playing') {
      flyToJourneyStep(nextState.stepIndex);
    }
  }, [flyToJourneyStep]);

  const handleReplayJourney = useCallback(() => {
    cameraControllerRef.current?.cancelFlight();
    challengeAnswerLockRef.current = false;
    setJourneyState((prev) => replayJourneyState(prev));
    flyToJourneyStep(0);
    panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [flyToJourneyStep]);

  const handleStartChallenge = useCallback(() => {
    cameraControllerRef.current?.cancelFlight();
    challengeAnswerLockRef.current = false;
    setJourneyState((prev) => startChallengeState(prev));
    setMobileSheetExpanded(true);
    focusOnCoords(30.3753, 69.3451, '🇵🇰 Pakistan', {
      view: 'full',
      durationMs: 650,
    });
    panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [focusOnCoords]);

  const handleSelectChallengeAnswer = useCallback((selectedOption: string) => {
    if (challengeAnswerLockRef.current) return;
    const prevJourney = journeyStateRef.current;
    const { nextState, recorded, isCorrect } = submitChallengeAnswerState(
      prevJourney,
      selectedOption,
    );
    if (!recorded) return;

    challengeAnswerLockRef.current = true;
    setJourneyState(nextState);

    // Update persistent stats & weak tracking without altering learnedIds or Quiz/Daily 10
    setProgress((prev) => {
      const nextStreak = isCorrect ? prev.currentStreak + 1 : 0;
      const weakIds = isCorrect
        ? prev.weakIds
        : prev.weakIds.includes(PAKISTAN_JOURNEY.countryId)
          ? prev.weakIds
          : [...prev.weakIds, PAKISTAN_JOURNEY.countryId];

      return {
        ...prev,
        weakIds,
        currentStreak: nextStreak,
        bestStreak: Math.max(prev.bestStreak, nextStreak),
        totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
        totalAnswered: prev.totalAnswered + 1,
      };
    });
  }, []);

  const handleNextChallengeQuestion = useCallback(() => {
    challengeAnswerLockRef.current = false;
    setJourneyState((prev) => nextChallengeQuestionState(prev));
  }, []);

  const handleToggleNarration = useCallback(() => {
    setJourneyState((prev) => toggleNarrationState(prev));
  }, []);

  const handleExitJourney = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel errors
      }
    }
    challengeAnswerLockRef.current = false;
    cameraControllerRef.current?.cancelFlight();
    setJourneyState((prev) => exitJourneyState(prev));

    const pre = preJourneyRef.current;
    preJourneyRef.current = null;
    if (pre) {
      setActiveTab(pre.activeTab);
      setSelectedPlace(pre.selectedPlace);
      setSelectedCity(pre.selectedCity);
      setMobileSheetExpanded(pre.mobileSheetExpanded);
      if (pre.cameraPose && cameraControllerRef.current?.restoreCameraPose) {
        cameraControllerRef.current.restoreCameraPose(pre.cameraPose);
      } else if (pre.selectedPlace) {
        focusOnPlace(pre.selectedPlace);
      } else if (pre.focusTarget) {
        setFocusTarget({ ...pre.focusTarget, nonce: Date.now() + Math.random() });
      } else {
        setFocusTarget(null);
        cameraControllerRef.current?.resetGlobeView();
      }
    } else {
      setFocusTarget(null);
      cameraControllerRef.current?.resetGlobeView();
    }
  }, [focusOnPlace]);

  const handleCameraInterrupt = useCallback(() => {
    // During Pakistan Earth Cinema playback, deliberate user drag/zoom pauses cleanly without snap-back
    setJourneyState((prev) => (prev.status === 'playing' ? pauseJourneyState(prev) : prev));
  }, []);

  const handleSelectPlaceFromGlobe = (place: Place) => {
    if (journeyState.status !== 'idle') return;
    setSelectedCity(null);
    setSelectedPlace(place);
    focusOnPlace(place);
    if (
      (place.status === 'Partly Recognized' ||
        place.status === 'Territory' ||
        place.status === 'Special Administrative Region' ||
        place.status === 'Disputed') &&
      activeTab !== 'explore' &&
      activeTab !== 'hidden'
    ) {
      setActiveTab('hidden');
    } else if (activeTab !== 'explore' && activeTab !== 'hidden') {
      setActiveTab('explore');
    }
    setMobileSheetExpanded(true);
    panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCityFromGlobe = (city: CityRecord) => {
    if (journeyState.status !== 'idle') return;
    setSelectedPlace(null);
    setSelectedCity(city);
    focusOnCoords(city.lat, city.lng, city.name, { view: 'city' });
    if (activeTab !== 'explore') {
      setActiveTab('explore');
    }
    setMobileSheetExpanded(true);
    panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleLearned = (placeId: string) => {
    setProgress((prev) => {
      const exists = prev.learnedIds.includes(placeId);
      const learnedIds = exists
        ? prev.learnedIds.filter((id) => id !== placeId)
        : [...prev.learnedIds, placeId];
      const weakIds = exists ? prev.weakIds : prev.weakIds.filter((id) => id !== placeId);
      return { ...prev, learnedIds, weakIds };
    });
  };

  const handleStartQuiz = () => {
    quizAnswerLockRef.current = false;
    const deck = buildQuizDeck(ALL_PLACES, quizDifficulty, quizMode, progress.weakIds, 8);
    const next = {
      ...createQuizSession(deck),
      streak: progress.currentStreak,
    };
    setSelectedCity(null);
    setQuizSession(next);
    setSelectedOptionId(null);
    setFeedbackState('idle');
    setMobileSheetExpanded(true);
    if (deck[0] && quizMode === 'capital') {
      focusOnPlace(deck[0].place);
    }
  };

  const handleSelectQuizOption = (option: Place) => {
    if (
      !quizSession ||
      selectedOptionId !== null ||
      quizSession.finished ||
      quizAnswerLockRef.current
    ) {
      return;
    }
    quizAnswerLockRef.current = true;
    const current = quizSession.deck[quizSession.currentIndex];
    const { nextSession, isCorrect } = submitQuizAnswer(
      quizSession,
      option.id,
      ALL_PLACES,
      Math.random,
      progress.currentStreak,
    );
    setSelectedOptionId(option.id);
    setFeedbackState(isCorrect ? 'correct' : 'wrong');
    setQuizSession(nextSession);
    focusOnPlace(current.place);

    setProgress((prev) => {
      const weakIds = isCorrect
        ? prev.weakIds.filter((id) => id !== current.place.id)
        : prev.weakIds.includes(current.place.id)
          ? prev.weakIds
          : [...prev.weakIds, current.place.id];

      return {
        ...prev,
        weakIds,
        currentStreak: nextSession.streak,
        highScore: Math.max(prev.highScore, nextSession.score),
        bestStreak: Math.max(prev.bestStreak, nextSession.streak),
        totalCorrect: prev.totalCorrect + (isCorrect ? 1 : 0),
        totalAnswered: prev.totalAnswered + 1,
      };
    });
  };

  const handleNextQuizQuestion = () => {
    if (!quizSession) return;
    quizAnswerLockRef.current = false;
    const next = advanceQuizQuestion(quizSession);
    setQuizSession(next);
    setSelectedOptionId(null);
    setFeedbackState('idle');
    const upcoming = next.deck[next.currentIndex];
    if (upcoming && !next.finished && upcoming.mode === 'capital') {
      focusOnPlace(upcoming.place);
    }
  };

  const handleQuitQuiz = () => {
    quizAnswerLockRef.current = false;
    setQuizSession(null);
    setSelectedOptionId(null);
    setFeedbackState('idle');
  };

  const handleCompleteDailyPlace = (placeId: string) => {
    setProgress((prev) => {
      const dailyDone = prev.dailyCompletedIds.includes(placeId);
      const dailyCompletedIds = dailyDone
        ? prev.dailyCompletedIds.filter((id) => id !== placeId)
        : [...prev.dailyCompletedIds, placeId];
      const learnedIds =
        !dailyDone && !prev.learnedIds.includes(placeId)
          ? [...prev.learnedIds, placeId]
          : prev.learnedIds;
      const weakIds = !dailyDone ? prev.weakIds.filter((id) => id !== placeId) : prev.weakIds;
      return { ...prev, dailyCompletedIds, learnedIds, weakIds };
    });
  };

  const handleClearWeakPlace = (placeId: string) => {
    setProgress((prev) => ({
      ...prev,
      weakIds: prev.weakIds.filter((id) => id !== placeId),
      learnedIds: prev.learnedIds.includes(placeId)
        ? prev.learnedIds
        : [...prev.learnedIds, placeId],
    }));
  };

  const isJourneyActive = journeyState.status !== 'idle';
  const isJourneyChallenge = journeyState.status === 'challenge';
  const isJourneyPlayback =
    journeyState.status === 'playing' || journeyState.status === 'paused';
  const isQuizActivelyPlaying = !isJourneyActive && Boolean(quizSession && !quizSession.finished);

  // Never reveal country names, flags, or cities during active Quiz or Pakistan Challenge
  const suppressQuizLabels = (activeTab === 'quiz' && isQuizActivelyPlaying) || isJourneyChallenge;

  const activeFocusLabel = useMemo(() => {
    if (isJourneyActive) {
      if (journeyState.status === 'challenge' || journeyState.status === 'results') {
        return '🇵🇰 Pakistan Challenge';
      }
      if (journeyState.status === 'completed') {
        return '🇵🇰 Journey Complete';
      }
      const step = PAKISTAN_JOURNEY.steps[journeyState.stepIndex];
      return step ? `🇵🇰 ${step.title}` : '🇵🇰 Pakistan';
    }
    if (activeTab === 'quiz' && isQuizActivelyPlaying) return 'Quiz active · Tap an answer';
    if (selectedCity) return `${selectedCity.name}`;
    if (selectedPlace) return `${selectedPlace.flag} ${selectedPlace.name}`;
    if (focusTarget?.label) return focusTarget.label;
    return 'Drag to spin · Tap a pin';
  }, [
    isJourneyActive,
    journeyState.status,
    journeyState.stepIndex,
    activeTab,
    isQuizActivelyPlaying,
    selectedCity,
    selectedPlace,
    focusTarget,
  ]);

  // §4.5: Compact mobile globe activates only when Quiz tab is playing or Pakistan Challenge is active
  const compactGlobeOnMobile =
    (activeTab === 'quiz' && isQuizActivelyPlaying) || isJourneyChallenge;

  const mobileGlobeHeightClass = !mobileSheetExpanded
    ? 'h-[82dvh]'
    : compactGlobeOnMobile
      ? 'h-[22dvh]'
      : 'h-[40dvh]';

  const mobileAsideHeightClass = !mobileSheetExpanded
    ? 'h-[18dvh]'
    : compactGlobeOnMobile
      ? 'h-[78dvh]'
      : 'h-[60dvh]';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#050814] text-slate-100">
      <TopHud
        learnedCount={progress.learnedIds.length}
        totalCount={ALL_PLACES.length}
        currentStreak={progress.currentStreak}
        highScore={progress.highScore}
      />

      {/* Responsive Stage: 3D Globe on Left/Center (desktop) or Upper Region (mobile) */}
      <main className="relative flex h-full w-full flex-col overflow-hidden lg:flex-row">
        {/* 3D Globe Viewport */}
        <section
          aria-label="3D Interactive Earth"
          className={`relative w-full min-w-0 pt-12 lg:h-full lg:flex-1 lg:pt-14 lg:pb-16 ${mobileGlobeHeightClass}`}
        >
          <GlobeCanvas
            places={ALL_PLACES}
            cities={STARTER_CITIES}
            selectedPlaceId={
              isJourneyActive || activeTab === 'quiz' ? null : (selectedPlace?.id ?? null)
            }
            selectedCityId={
              isJourneyActive || activeTab === 'quiz' ? null : (selectedCity?.id ?? null)
            }
            highlightedCountryId={isJourneyActive ? 'pakistan' : null}
            learnedIds={progress.learnedIds}
            weakIds={progress.weakIds}
            layers={layers}
            suppressQuizLabels={suppressQuizLabels}
            focusTarget={focusTarget}
            onSelectPlace={handleSelectPlaceFromGlobe}
            onSelectCity={handleSelectCityFromGlobe}
            onCameraInterrupt={handleCameraInterrupt}
            onResetView={() => {
              setSelectedPlace(null);
              setSelectedCity(null);
              setFocusTarget(null);
              setGlobeNotice(null);
            }}
            onFlightError={(msg) => setGlobeNotice(msg)}
            onWebglStatusChange={(ok) => setWebglAvailable(ok)}
            autoRotateEnabled={!(isJourneyActive || (activeTab === 'quiz' && isQuizActivelyPlaying))}
            pauseCameraFlight={journeyState.status === 'paused'}
            controllerRef={cameraControllerRef}
          />

          {/* Non-blocking Floating SW Update Notice (never pushes Quiz options down) */}
          {offline.updateAvailable && !offline.updateDismissed && (
            <div
              role="status"
              data-testid="floating-update-banner"
              className="absolute top-13 left-2.5 right-2.5 lg:left-4 lg:right-auto lg:max-w-sm z-30 flex items-center justify-between gap-2 rounded-xl border border-sky-500/45 bg-[#091229]/95 px-3 py-2 text-xs shadow-lg"
            >
              <span className="flex items-center gap-1.5 font-semibold text-sky-200 truncate">
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">EarthQuest update available</span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={offline.applyUpdateNow}
                  className="min-h-[32px] rounded-lg bg-sky-400 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-sky-300"
                >
                  Update when ready
                </button>
                <button
                  type="button"
                  onClick={offline.dismissUpdateNotice}
                  className="min-h-[32px] rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] text-slate-200 hover:bg-slate-800"
                >
                  Later
                </button>
              </div>
            </div>
          )}

          {/* Non-blocking Storage Notice (never pushes Quiz options off-screen) */}
          {storageNotice && !compactGlobeOnMobile && activeTab !== 'learn' && (
            <div
              role="alert"
              data-testid="floating-storage-notice"
              className="absolute top-13 left-2.5 right-2.5 lg:left-4 lg:right-auto lg:max-w-md z-25 flex items-center justify-between gap-2 rounded-xl border border-amber-500/45 bg-[#0B1228]/95 px-3 py-2 text-[11px] text-amber-100 shadow-lg"
            >
              <span className="truncate">{storageNotice.message}</span>
              <button
                type="button"
                onClick={() => setActiveTab('learn')}
                className="min-h-[30px] shrink-0 rounded-lg bg-amber-400 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
              >
                Recover
              </button>
            </div>
          )}

          {/* Invalid Coordinate / Flight Error Banner */}
          {globeNotice && (
            <div
              role="status"
              className="absolute top-14 left-1/2 -translate-x-1/2 z-20 rounded-xl border border-amber-500/40 bg-[#0A1125] px-3 py-1.5 text-xs text-amber-200 shadow-lg"
            >
              {globeNotice}
            </div>
          )}

          {/* Subtle Globe Context Caption */}
          <div
            className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[145px] sm:max-w-[260px] truncate lg:bottom-20 ${
              compactGlobeOnMobile ? 'hidden lg:block' : ''
            }`}
          >
            <span className="text-[11px] font-medium tracking-wide text-slate-300/85 whitespace-nowrap drop-shadow">
              {activeFocusLabel}
            </span>
          </div>
        </section>

        {/* Interactive Mode Panel: Bottom Sheet on Mobile, Docked Right Panel on Desktop */}
        <aside
          aria-label="Game Controls and Details"
          className={`relative z-20 flex w-full shrink-0 min-w-0 min-h-0 flex-col overflow-x-hidden border-t border-slate-800/90 bg-[#070C1D]/96 pb-[68px] lg:h-full lg:w-[440px] xl:w-[460px] lg:border-t-0 lg:border-l lg:pt-16 lg:pb-20 ${mobileAsideHeightClass}`}
        >
          {/* Mobile Sheet Expand / Collapse Handle */}
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-1.5 lg:hidden shrink-0">
            <span className="text-xs font-semibold text-slate-300 capitalize">
              {isJourneyActive
                ? 'Pakistan Earth Cinema'
                : `${activeTab === 'hidden' ? 'Hidden World' : activeTab} Mode`}
            </span>
            <button
              type="button"
              onClick={() => setMobileSheetExpanded((v) => !v)}
              aria-expanded={mobileSheetExpanded}
              className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700/70 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-sky-300"
            >
              <span>{mobileSheetExpanded ? 'Globe View' : 'Open Panel'}</span>
              {mobileSheetExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {/* Panel Content Area */}
          <div
            ref={panelScrollRef}
            className={`min-h-0 flex-1 ${
              isJourneyPlayback
                ? 'overflow-hidden px-4 py-2.5'
                : 'overflow-y-auto overflow-x-hidden px-4 py-3 eq-scroll'
            } ${mobileSheetExpanded ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}
          >
            {isJourneyActive ? (
              <PakistanJourneyUI
                journeyState={journeyState}
                webglAvailable={webglAvailable}
                onPause={handlePauseJourney}
                onResume={handleResumeJourney}
                onNextStep={handleNextJourneyStep}
                onPrevStep={handlePrevJourneyStep}
                onAutoAdvanceStep={handleAutoAdvanceStep}
                onReplay={handleReplayJourney}
                onStartChallenge={handleStartChallenge}
                onSelectAnswer={handleSelectChallengeAnswer}
                onNextQuestion={handleNextChallengeQuestion}
                onToggleNarration={handleToggleNarration}
                onExit={handleExitJourney}
              />
            ) : (
              <>
                {activeTab === 'explore' && (
                  <ExploreView
                    places={ALL_PLACES}
                    selectedPlace={selectedPlace}
                    selectedCity={selectedCity}
                    learnedIds={progress.learnedIds}
                    weakIds={progress.weakIds}
                    layers={layers}
                    onUpdateLayers={updateLayers}
                    onResetLayers={resetLayers}
                    onSelectPlace={(p) => {
                      setSelectedPlace(p);
                      if (p) panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onSelectCity={(c) => {
                      setSelectedCity(c);
                      if (c) panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onToggleLearned={handleToggleLearned}
                    onFocusGlobe={focusOnPlace}
                    onFocusCoords={focusOnCoords}
                    onStartPakistanJourney={handleStartPakistanJourney}
                  />
                )}

                {activeTab === 'quiz' && (
                  <QuizView
                    weakIds={progress.weakIds}
                    mode={quizMode}
                    difficulty={quizDifficulty}
                    session={quizSession}
                    selectedOptionId={selectedOptionId}
                    feedbackState={feedbackState}
                    currentStreak={progress.currentStreak}
                    onChangeMode={setQuizMode}
                    onChangeDifficulty={setQuizDifficulty}
                    onStartQuiz={handleStartQuiz}
                    onSelectOption={handleSelectQuizOption}
                    onNextQuestion={handleNextQuizQuestion}
                    onQuitQuiz={handleQuitQuiz}
                  />
                )}

                {activeTab === 'hidden' && (
                  <HiddenWorldView
                    hiddenPlaces={HIDDEN_PLACES}
                    selectedPlace={selectedPlace}
                    learnedIds={progress.learnedIds}
                    onSelectPlace={(p) => {
                      setSelectedPlace(p);
                      if (p) panelScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onToggleLearned={handleToggleLearned}
                    onFocusGlobe={focusOnPlace}
                  />
                )}

                {activeTab === 'history' && (
                  <HistoryView onFocusCoords={focusOnCoords} />
                )}

                {activeTab === 'learn' && (
                  <LearnView
                    allPlaces={ALL_PLACES}
                    progress={progress}
                    offline={offline}
                    storageNotice={storageNotice}
                    rawCorruptedProgress={rawCorruptedProgress}
                    onReplaceCorruptedStorage={handleReplaceCorruptedStorage}
                    onToggleLearned={handleToggleLearned}
                    onCompleteDailyPlace={handleCompleteDailyPlace}
                    onClearWeakPlace={handleClearWeakPlace}
                    onFocusGlobe={focusOnPlace}
                    onStartQuizTab={() => setActiveTab('quiz')}
                    onReplaceProgress={handleReplaceProgress}
                  />
                )}
              </>
            )}
          </div>
        </aside>
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={(tab) => {
          if (isJourneyActive) {
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
              try {
                window.speechSynthesis.cancel();
              } catch {
                // Ignore speech errors
              }
            }
            challengeAnswerLockRef.current = false;
            cameraControllerRef.current?.cancelFlight();
            setJourneyState((prev) => exitJourneyState(prev));
            preJourneyRef.current = null;
          }
          setActiveTab(tab);
          if (tab === 'quiz') {
            setSelectedPlace(null);
            setSelectedCity(null);
          }
          setMobileSheetExpanded(true);
        }}
      />
    </div>
  );
}
