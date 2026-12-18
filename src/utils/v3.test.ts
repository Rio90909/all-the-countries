import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES } from '../data/countries';
import { HIDDEN_PLACES, SPECIAL_PLACES } from '../data/hiddenPlaces';
import { PAKISTAN_JOURNEY } from '../data/pakistanJourneyData';
import { Place, UserProgress } from '../types/earthquest';
import {
  circularMeanLongitude,
  computeTargetCameraDistance,
  createCameraFlightSnapshot,
  isValidCoordinates,
  sampleCameraFlightPosition,
  shortestLongitudeDelta,
  slerpUnitDirection,
  smoothstep01,
} from './globeCameraController';
import {
  advanceJourneyTickState,
  createInitialJourneyState,
  exitJourneyState,
  nextChallengeQuestionState,
  nextStepState,
  pauseJourneyState,
  prevStepState,
  replayJourneyState,
  resumeJourneyState,
  startChallengeState,
  startJourneyState,
  submitChallengeAnswerState,
} from './journeyController';
import {
  applyProgressImportWithRecovery,
  buildExportBackupObject,
  MAX_BACKUP_BYTES,
  parseAndValidateBackup,
  serializeBackupJson,
  undoLastProgressImport,
} from './progressBackup';
import { getTodayKey, loadProgress, RECOVERY_KEY, STORAGE_KEY } from './storage';

const ALL_PLACES: Place[] = [...COUNTRIES, ...HIDDEN_PLACES, ...SPECIAL_PLACES];

function installMockLocalStorage(initial: Record<string, string> = {}, failKey?: string) {
  const store = new Map<string, string>(Object.entries(initial));
  (globalThis as unknown as { window: { localStorage: Storage } }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (failKey && k === failKey) {
          throw new Error('QuotaExceededError');
        }
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    },
  };
  return store;
}

test('globeCameraController handles date line longitudes, spherical SLERP, antipodal arcs, and invalid coords', () => {
  // Fiji (178.4) to Samoa (-171.8) across 180° date line is +9.8°, not -350.2°
  const fijiToSamoa = shortestLongitudeDelta(178.4, -171.8);
  assert.ok(Math.abs(fijiToSamoa - 9.8) < 1e-6);

  const samoaToFiji = shortestLongitudeDelta(-171.8, 178.4);
  assert.ok(Math.abs(samoaToFiji + 9.8) < 1e-6);

  const meanPacificLng = circularMeanLongitude([178.4, -171.8]);
  assert.ok(Math.abs(meanPacificLng) > 170, `Expected Pacific date-line mean near ±180, got ${meanPacificLng}`);

  // Antipodal direction slerp stays unit length without NaN or passing through center
  const a = { x: 1, y: 0, z: 0 };
  const b = { x: -1, y: 0, z: 0 };
  const mid = slerpUnitDirection(a, b, 0.5);
  assert.ok(Math.abs(Math.hypot(mid.x, mid.y, mid.z) - 1) < 1e-6);

  // Nearly identical directions
  const same = slerpUnitDirection(a, { x: 0.99999, y: 0.0001, z: 0 }, 0.5);
  assert.ok(Number.isFinite(same.x) && Math.abs(Math.hypot(same.x, same.y, same.z) - 1) < 1e-6);

  assert.equal(smoothstep01(0), 0);
  assert.equal(smoothstep01(0.5), 0.5);
  assert.equal(smoothstep01(1), 1);

  const bounds = {
    globeRadius: 1.58,
    fovDeg: 42,
    aspect: 1.2,
    minDistance: 2.65,
    maxDistance: 8.4,
  };
  const dFull = computeTargetCameraDistance('full', bounds);
  const dCountry = computeTargetCameraDistance('country', bounds);
  const dLandmark = computeTargetCameraDistance('landmark', bounds);
  assert.ok(dFull > dCountry && dCountry >= dLandmark && dLandmark >= bounds.minDistance);

  // Invalid coords safely rejected
  assert.equal(isValidCoordinates(NaN, 73), false);
  assert.equal(
    createCameraFlightSnapshot({ x: 0, y: 0, z: 5.5 }, { lat: 95, lng: 0 }, bounds, false),
    null,
  );

  // Reduced motion snaps immediately
  const instantFlight = createCameraFlightSnapshot(
    { x: 0, y: 0, z: 5.5 },
    { lat: 30.3753, lng: 69.3451, view: 'country', durationMs: 2000 },
    bounds,
    true,
  );
  assert.ok(instantFlight !== null);
  assert.equal(instantFlight.durationMs, 0);
  const finalSample = sampleCameraFlightPosition(instantFlight, 0, bounds.globeRadius);
  assert.equal(finalSample.done, true);
  assert.ok(Math.hypot(finalSample.position.x, finalSample.position.y, finalSample.position.z) >= bounds.minDistance);
});

test('progressBackup round-trips valid data, preserves V2 idempotently, rejects invalid backups, and supports atomic undo', () => {
  const today = getTodayKey();
  const sampleProgress: UserProgress = {
    learnedIds: ['pakistan', 'japan'],
    weakIds: ['fiji'],
    highScore: 120,
    totalCorrect: 14,
    totalAnswered: 18,
    currentStreak: 3,
    bestStreak: 7,
    dailyDate: today,
    dailyIds: ALL_PLACES.slice(0, 10).map((p) => p.id),
    dailyCompletedIds: [ALL_PLACES[0].id],
  };

  // V2 idempotency check
  const store = installMockLocalStorage({
    [STORAGE_KEY]: JSON.stringify(sampleProgress),
  });
  const loaded1 = loadProgress(ALL_PLACES, today);
  const loaded2 = loadProgress(ALL_PLACES, today);
  assert.deepEqual(loaded1, sampleProgress);
  assert.deepEqual(loaded2, sampleProgress);

  // Export & re-import validation
  const jsonText = serializeBackupJson(sampleProgress, new Date('2026-12-17T10:00:00.000Z'));
  const parsed = parseAndValidateBackup(jsonText, ALL_PLACES);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.payload.app, 'EarthQuest');
    assert.equal(parsed.payload.schemaVersion, 1);
    assert.equal(parsed.payload.appVersion, '4.0');
    assert.deepEqual(parsed.payload.progress, sampleProgress);
    assert.equal(parsed.summary.learnedCount, 2);
  }

  // Reject wrong app identifier
  const wrongApp = JSON.stringify({
    ...buildExportBackupObject(sampleProgress),
    app: 'OtherApp',
  });
  const wrongAppRes = parseAndValidateBackup(wrongApp, ALL_PLACES);
  assert.equal(wrongAppRes.ok, false);
  if (!wrongAppRes.ok) {
    assert.equal(wrongAppRes.error, 'This is not an EarthQuest backup.');
  }

  // Reject unsupported newer schemaVersion
  const newerSchema = JSON.stringify({
    ...buildExportBackupObject(sampleProgress),
    schemaVersion: 2,
  });
  const newerRes = parseAndValidateBackup(newerSchema, ALL_PLACES);
  assert.equal(newerRes.ok, false);
  if (!newerRes.ok) {
    assert.equal(newerRes.error, 'This backup uses a newer version of EarthQuest.');
  }

  // Reject corrupted JSON
  const corruptRes = parseAndValidateBackup('{not-valid-json', ALL_PLACES);
  assert.equal(corruptRes.ok, false);
  if (!corruptRes.ok) {
    assert.equal(corruptRes.error, 'This backup is damaged or incomplete.');
  }

  // Reject unknown country ID explicitly rather than dropping silently
  const unknownIdObj = buildExportBackupObject(sampleProgress);
  unknownIdObj.progress.learnedIds.push('atlantis_unknown');
  const unknownRes = parseAndValidateBackup(JSON.stringify(unknownIdObj), ALL_PLACES);
  assert.equal(unknownRes.ok, false);

  // Reject > 1 MB file
  const oversizeRes = parseAndValidateBackup('{}', ALL_PLACES, MAX_BACKUP_BYTES + 10);
  assert.equal(oversizeRes.ok, false);

  // Deduplicate duplicate valid IDs cleanly
  const dupObj = buildExportBackupObject({
    ...sampleProgress,
    learnedIds: ['pakistan', 'pakistan', 'japan'],
  });
  const dupRaw = JSON.stringify({
    ...dupObj,
    progress: { ...dupObj.progress, learnedIds: ['pakistan', 'pakistan', 'japan'] },
  });
  const dupRes = parseAndValidateBackup(dupRaw, ALL_PLACES);
  assert.equal(dupRes.ok, true);
  if (dupRes.ok) {
    assert.deepEqual(dupRes.payload.progress.learnedIds, ['pakistan', 'japan']);
  }

  // Atomic import + recovery snapshot + Undo
  const replacement: UserProgress = {
    ...sampleProgress,
    learnedIds: ['france', 'italy', 'spain'],
    weakIds: [],
    highScore: 220,
  };
  const applyRes = applyProgressImportWithRecovery(sampleProgress, replacement);
  assert.equal(applyRes.ok, true);
  assert.equal(applyRes.hasRecoverySnapshot, true);
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)!), replacement);

  const undoRes = undoLastProgressImport(ALL_PLACES);
  assert.equal(undoRes.ok, true);
  assert.equal(undoRes.hasRecoverySnapshot, false);
  assert.deepEqual(undoRes.progress, sampleProgress);
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)!), sampleProgress);

  // Snapshot write failure must abort cleanly without overwriting STORAGE_KEY
  installMockLocalStorage({ [STORAGE_KEY]: JSON.stringify(sampleProgress) }, RECOVERY_KEY);
  const abortRes = applyProgressImportWithRecovery(sampleProgress, replacement);
  assert.equal(abortRes.ok, false);
  const untouched = loadProgress(ALL_PLACES, today);
  assert.deepEqual(untouched.learnedIds, ['pakistan', 'japan']);
});

test('Pakistan Earth Cinema has 5 steps (~45s), preserves paused navigation, and guards challenge scoring', () => {
  assert.equal(PAKISTAN_JOURNEY.steps.length, 5);
  assert.equal(PAKISTAN_JOURNEY.questions.length, 3);

  const totalDurationMs = PAKISTAN_JOURNEY.steps.reduce((acc, s) => acc + s.durationMs, 0);
  assert.ok(totalDurationMs >= 30000 && totalDurationMs <= 60000, `Unexpected duration ${totalDurationMs}`);

  let s = createInitialJourneyState();
  s = startJourneyState(s);
  assert.equal(s.status, 'playing');
  assert.equal(s.stepIndex, 0);
  assert.equal(s.narrationEnabled, false);

  // Back on Step 0 is a no-op
  assert.equal(prevStepState(s).stepIndex, 0);

  // Pause -> Next stays paused and advances to Step 1 (Islamabad)
  s = pauseJourneyState(s);
  assert.equal(s.status, 'paused');
  s = nextStepState(s, 5);
  assert.equal(s.status, 'paused');
  assert.equal(s.stepIndex, 1);

  // Resume + advance to step 4 (last step) + Next opens completion screen
  s = resumeJourneyState(s);
  assert.equal(s.status, 'playing');
  s = { ...s, stepIndex: 4 };
  s = nextStepState(s, 5);
  assert.equal(s.status, 'completed');

  // Monotonic tick check: large delta advances at most 1 step
  const playing = startJourneyState(createInitialJourneyState());
  const ticked = advanceJourneyTickState(playing, 25000, 8000, 5);
  assert.equal(ticked.stepChanged, true);
  assert.equal(ticked.nextState.stepIndex, 1);

  // Challenge scoring & duplicate-tap guard
  s = startChallengeState(s);
  assert.equal(s.status, 'challenge');
  assert.equal(s.questions.length, 3);

  const q0 = s.questions[0];
  const r1 = submitChallengeAnswerState(s, q0.correctAnswer);
  assert.equal(r1.recorded, true);
  assert.equal(r1.isCorrect, true);
  assert.equal(r1.nextState.score, 1);

  // Rapid second tap on same question must be ignored
  const duplicateTap = submitChallengeAnswerState(r1.nextState, q0.correctAnswer);
  assert.equal(duplicateTap.recorded, false);
  assert.equal(duplicateTap.nextState.score, 1);

  // Advance through remaining 2 questions with 1 wrong + 1 right -> final 2/3
  s = nextChallengeQuestionState(r1.nextState);
  const q1 = s.questions[1];
  const wrongOpt = q1.shuffledOptions.find((o) => o !== q1.correctAnswer)!;
  const r2 = submitChallengeAnswerState(s, wrongOpt);
  assert.equal(r2.recorded, true);
  assert.equal(r2.isCorrect, false);
  assert.equal(r2.nextState.score, 1);

  s = nextChallengeQuestionState(r2.nextState);
  const q2 = s.questions[2];
  const r3 = submitChallengeAnswerState(s, q2.correctAnswer);
  assert.equal(r3.recorded, true);
  assert.equal(r3.isCorrect, true);
  assert.equal(r3.nextState.score, 2);

  s = nextChallengeQuestionState(r3.nextState);
  assert.equal(s.status, 'results');

  // Replay resets cleanly to Step 0
  s = replayJourneyState(s);
  assert.equal(s.status, 'playing');
  assert.equal(s.stepIndex, 0);
  assert.equal(s.score, 0);

  // Exit returns to idle
  s = exitJourneyState(s);
  assert.equal(s.status, 'idle');
});
