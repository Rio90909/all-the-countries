import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_CITIES } from '../data/cities';
import { PAKISTAN_REFERENCE_CONTENT } from '../data/countries/pakistan';
import { getFlagMetadata, isFlagQuizEligible, shouldShowOnFlagLayer } from '../data/flagMetadata';
import { auditGeoIndex, GEO_INDEX } from '../data/geoIndex';
import { PAKISTAN_JOURNEY } from '../data/pakistanJourneyData';
import {
  getPopulationColor,
  POPULATION_BINS,
  POPULATION_MAP,
  POPULATION_RECORDS,
  POPULATION_SERIES_META,
} from '../data/population';
import { SOURCE_REGISTRY } from '../data/sources';
import { UserProgress } from '../types/earthquest';
import {
  calculateYearsSinceDate,
  validateCitiesRegistry,
  validateCountryReferenceContent,
  validateSourceRegistry,
} from './contentValidation';
import { latLngToVector3 } from './geoMath';
import { createInitialJourneyState, nextChallengeQuestionState, startChallengeState, startJourneyState, submitChallengeAnswerState } from './journeyController';
import { getZoomLabelBudget, resolveScreenLabels, ScreenLabelCandidate } from './labelCollision';
import { buildReservedGlobeRects, isSurfacePointHorizonVisible } from './labelProjection';
import { ALL_PLACES, filterPlacesByLayer, PLACE_MAP } from './placeRegistry';
import {
  applyProgressImportWithRecovery,
  buildExportBackupObject,
  parseAndValidateBackup,
  undoLastProgressImport,
} from './progressBackup';
import {
  buildQuizDeck,
  createQuizSession,
  submitQuizAnswer,
} from './quizEngine';
import { getStorageAvailability, safeGetItem, safeSetItem } from './safeStorage';
import {
  loadProgressWithStatus,
  RECOVERY_KEY,
  saveProgressResult,
  STORAGE_KEY,
} from './storage';

function installMockStorage(options: {
  initial?: Record<string, string>;
  throwOnGetter?: boolean;
  quotaOnSetKey?: string;
  throwOnRemoveKey?: string;
} = {}) {
  const store = new Map<string, string>(Object.entries(options.initial ?? {}));
  let cleared = false;

  if (options.throwOnGetter) {
    (globalThis as unknown as { window: Record<string, unknown> }).window = Object.defineProperty(
      {},
      'localStorage',
      {
        get() {
          throw new DOMException('Blocked by sandbox', 'SecurityError');
        },
        configurable: true,
      },
    );
    return { store, wasCleared: () => cleared };
  }

  (globalThis as unknown as { window: { localStorage: Storage } }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (options.quotaOnSetKey && k === options.quotaOnSetKey) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        store.set(k, v);
      },
      removeItem: (k: string) => {
        if (options.throwOnRemoveKey && k === options.throwOnRemoveKey) {
          throw new Error('Remove failure');
        }
        store.delete(k);
      },
      clear: () => {
        cleared = true;
        store.clear();
      },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    },
  };

  return { store, wasCleared: () => cleared };
}

test('4.1 Safe storage handles SecurityError getter, quota errors, and preserves corrupted JSON', () => {
  installMockStorage({ throwOnGetter: true });
  const avail = getStorageAvailability();
  assert.equal(avail, 'unavailable');
  assert.equal(safeGetItem(STORAGE_KEY).ok, false);
  assert.equal(safeSetItem(STORAGE_KEY, '{}').errorKind, 'security');

  const loadUnavailable = loadProgressWithStatus(ALL_PLACES, '2026-12-17');
  assert.equal(loadUnavailable.status, 'unavailable');
  assert.equal(loadUnavailable.progress.dailyIds.length, 10);

  // Corrupted JSON is preserved verbatim and never triggers localStorage.clear()
  const corruptedRaw = '{"learnedIds": ["pakistan"';
  const mockCorrupt = installMockStorage({ initial: { [STORAGE_KEY]: corruptedRaw, unrelated_key: 'keep' } });
  const loadCorrupt = loadProgressWithStatus(ALL_PLACES, '2026-12-17');
  assert.equal(loadCorrupt.status, 'corrupted');
  assert.equal(loadCorrupt.rawCorruptedValue, corruptedRaw);
  assert.equal(mockCorrupt.store.get(STORAGE_KEY), corruptedRaw);
  assert.equal(mockCorrupt.store.get('unrelated_key'), 'keep');
  assert.equal(mockCorrupt.wasCleared(), false);

  // Quota error reports exact errorKind without claiming success
  installMockStorage({ quotaOnSetKey: STORAGE_KEY });
  const quotaRes = saveProgressResult(loadCorrupt.progress);
  assert.equal(quotaRes.ok, false);
  assert.equal(quotaRes.errorKind, 'quota');
});

test('4.2 Backup validation rejects impossible stats/daily subsets and preserves V3 compatibility', () => {
  const validProgress: UserProgress = {
    learnedIds: ['pakistan', 'japan'],
    weakIds: ['fiji'],
    highScore: 140,
    totalCorrect: 12,
    totalAnswered: 15,
    currentStreak: 3,
    bestStreak: 5,
    dailyDate: '2026-11-01', // older date must still import cleanly and rollover
    dailyIds: ['pakistan', 'japan', 'fiji'],
    dailyCompletedIds: ['pakistan'],
  };

  // V3 backup format compatibility (appVersion: '3.0', schemaVersion: 1)
  const v3Backup = JSON.stringify({
    app: 'EarthQuest',
    schemaVersion: 1,
    appVersion: '3.0',
    exportedAt: '2026-11-01T10:00:00.000Z',
    progress: validProgress,
  });
  const parsedV3 = parseAndValidateBackup(v3Backup, ALL_PLACES, v3Backup.length);
  assert.equal(parsedV3.ok, true);
  if (parsedV3.ok) {
    assert.deepEqual(parsedV3.payload.progress.learnedIds, ['pakistan', 'japan']);
  }

  // Reject impossible counter: 20 correct out of 0 answered
  const impossibleCorrect = JSON.stringify({
    app: 'EarthQuest',
    schemaVersion: 1,
    appVersion: '4.0',
    exportedAt: '2026-12-17T10:00:00.000Z',
    progress: { ...validProgress, totalCorrect: 20, totalAnswered: 0 },
  });
  assert.equal(parseAndValidateBackup(impossibleCorrect, ALL_PLACES, impossibleCorrect.length).ok, false);

  // Reject currentStreak > bestStreak
  const impossibleStreak = JSON.stringify({
    app: 'EarthQuest',
    schemaVersion: 1,
    appVersion: '4.0',
    exportedAt: '2026-12-17T10:00:00.000Z',
    progress: { ...validProgress, currentStreak: 8, bestStreak: 4 },
  });
  assert.equal(parseAndValidateBackup(impossibleStreak, ALL_PLACES, impossibleStreak.length).ok, false);

  // Reject dailyCompletedIds outside dailyIds
  const badDailySubset = JSON.stringify({
    app: 'EarthQuest',
    schemaVersion: 1,
    appVersion: '4.0',
    exportedAt: '2026-12-17T10:00:00.000Z',
    progress: { ...validProgress, dailyIds: ['japan'], dailyCompletedIds: ['brazil'] },
  });
  assert.equal(parseAndValidateBackup(badDailySubset, ALL_PLACES, badDailySubset.length).ok, false);

  // Verify V4 export version, rollover on import, and undo recovery cleanup isolation
  const v4Obj = buildExportBackupObject(validProgress);
  assert.equal(v4Obj.appVersion, '4.0');
  assert.equal(v4Obj.schemaVersion, 1);

  const mockUndo = installMockStorage({
    initial: { [STORAGE_KEY]: JSON.stringify(validProgress) },
    throwOnRemoveKey: RECOVERY_KEY,
  });
  const imported: UserProgress = { ...validProgress, learnedIds: ['pakistan', 'japan', 'brazil'] };
  const applyRes = applyProgressImportWithRecovery(validProgress, imported, ALL_PLACES, '2026-12-17');
  assert.equal(applyRes.ok, true);
  assert.equal(applyRes.progress?.dailyCompletedIds.length, 0);
  assert.equal(applyRes.progress?.dailyDate, '2026-12-17');
  assert.equal(applyRes.progress?.learnedIds.length, 3);

  const undoRes = undoLastProgressImport(ALL_PLACES);
  assert.equal(undoRes.ok, true);
  assert.ok(undoRes.warning, 'Recovery cleanup failure emits warning without falsely failing restore');
  assert.equal(JSON.parse(mockUndo.store.get(STORAGE_KEY)!).learnedIds.length, 2);
});

test('4.3 Cross-session streak sync & Pakistan challenge weak tracking', () => {
  // Simulate leaving normal quiz unfinished, getting 3 Pakistan Challenge answers right,
  // then answering normal quiz correctly with authoritative streak 3 -> 4.
  const deck = buildQuizDeck(ALL_PLACES, 'easy', 'capital', [], 4, () => 0.25);
  const quizSession = createQuizSession(deck);
  assert.equal(quizSession.streak, 0);

  let j = createInitialJourneyState();
  j = startJourneyState(j, () => 0.5);
  j = startChallengeState(j, () => 0.5);
  assert.equal(j.status, 'challenge');

  let persistentStreak = 0;
  for (let i = 0; i < PAKISTAN_JOURNEY.questions.length; i++) {
    const q = j.questions[j.questionIndex];
    const res = submitChallengeAnswerState(j, q.correctAnswer);
    assert.equal(res.recorded, true);
    assert.equal(res.isCorrect, true);
    j = res.nextState;
    persistentStreak += 1;
    j = nextChallengeQuestionState(j);
  }
  assert.equal(persistentStreak, 3);
  assert.equal(j.status, 'results');

  // Return to unfinished normal Quiz with stale quizSession.streak === 0, pass authoritativeStreak = 3
  const targetId = quizSession.deck[0].correctId;
  const quizSubmit = submitQuizAnswer(quizSession, targetId, ALL_PLACES, () => 0.5, persistentStreak);
  assert.equal(quizSubmit.isCorrect, true);
  assert.equal(quizSubmit.nextSession.streak, 4);
});

test('4.6 Flag quiz excludes 5 duplicate proxy flags & enforces distinct visual options', () => {
  const proxyIds = ['northern_cyprus', 'somaliland', 'transnistria', 'abkhazia', 'south_ossetia'];
  for (const pid of proxyIds) {
    assert.equal(isFlagQuizEligible(pid), false);
    assert.equal(shouldShowOnFlagLayer(pid), false);
    assert.equal(getFlagMetadata(pid).representation, 'proxy-fallback');
  }

  // Flag quiz deck across full pool never contains proxy flags as questions or duplicate flag emojis in 4 options
  const hardFlagDeck = buildQuizDeck(ALL_PLACES, 'hard', 'flag', proxyIds, 40, () => 0.42);
  assert.equal(hardFlagDeck.length, 40);
  for (const q of hardFlagDeck) {
    assert.equal(isFlagQuizEligible(q.place.id), true, `Proxy flag leaked into quiz: ${q.place.id}`);
    const optionFlags = q.options.map((o) => o.flag);
    assert.equal(new Set(optionFlags).size, q.options.length, `Duplicate flag option in question ${q.place.id}`);
  }
});

test('7.1 & 7.2 Geographic mapping covers all 209 places cleanly without duplicates', () => {
  assert.equal(ALL_PLACES.length, 209);
  assert.equal(PLACE_MAP.size, 209);
  const report = auditGeoIndex(ALL_PLACES);
  assert.equal(report.totalPlaceCount, 209);
  assert.equal(report.uniquePlaceIds, 209);
  assert.equal(report.duplicateAtlasAssignments.length, 0);
  assert.equal(report.ambiguousCount, 0);
  assert.equal(report.missingGeometryCount, 0);
  assert.equal(report.totalMappedGeometries + report.markerOnlyCount, 209);
  assert.equal(GEO_INDEX.length, 209);
});

test('7.7 Population 2023 dataset distinguishes verified World Bank values from neutral missing entries', () => {
  assert.equal(POPULATION_RECORDS.length, 209);
  const verifiedCount = POPULATION_RECORDS.filter((r) => r.verification === 'verified' && r.value !== null).length;
  const unavailableCount = POPULATION_RECORDS.filter((r) => r.verification === 'unavailable' && r.value === null).length;
  assert.equal(verifiedCount, 199);
  assert.equal(unavailableCount, 10);

  const pakistanPop = POPULATION_MAP.get('pakistan');
  assert.ok(pakistanPop && pakistanPop.value && pakistanPop.value > 240_000_000);
  assert.equal(pakistanPop?.year, 2023);
  assert.equal(getPopulationColor(pakistanPop), '#08733C');

  const antarcticaPop = POPULATION_MAP.get('antarctica');
  assert.equal(antarcticaPop?.value, null);
  assert.equal(getPopulationColor(antarcticaPop), POPULATION_SERIES_META.missingColor);
  assert.equal(POPULATION_BINS[0].color, '#D9FBE5');
  assert.equal(POPULATION_BINS[POPULATION_BINS.length - 1].color, '#034B2B');
});

test('7.8 & 8 Starter cities, central source registry & Pakistan reference content validate cleanly', () => {
  const sourceAudit = validateSourceRegistry(SOURCE_REGISTRY);
  assert.equal(sourceAudit.ok, true, JSON.stringify(sourceAudit.issues));

  const cityAudit = validateCitiesRegistry(STARTER_CITIES, ALL_PLACES, SOURCE_REGISTRY);
  assert.equal(cityAudit.ok, true, JSON.stringify(cityAudit.issues));

  const pkCities = STARTER_CITIES.filter((c) => c.placeId === 'pakistan');
  assert.equal(pkCities.length, 5);
  assert.ok(STARTER_CITIES.length >= 10);

  const pkAudit = validateCountryReferenceContent(
    PAKISTAN_REFERENCE_CONTENT,
    ALL_PLACES,
    STARTER_CITIES,
    SOURCE_REGISTRY,
  );
  assert.equal(pkAudit.ok, true, JSON.stringify(pkAudit.issues));

  // Verify Badshahi Mosque uses distinct monument coordinates from Lahore city center
  const lahore = STARTER_CITIES.find((c) => c.id === 'city-pk-lahore')!;
  const badshahi = PAKISTAN_REFERENCE_CONTENT.landmarks.find(
    (l) => l.id === 'landmark-pk-badshahi-mosque',
  )!;
  assert.ok(
    Math.abs(lahore.lat - badshahi.lat) > 0.01 || Math.abs(lahore.lng - badshahi.lng) > 0.01,
  );

  // Verify independence duration math and 1026–2026 history separation
  assert.equal(calculateYearsSinceDate('1947-08-14', new Date('2026-12-17T00:00:00Z')), 79);
  assert.equal(calculateYearsSinceDate('1947-08-14', new Date('2026-08-13T00:00:00Z')), 78);
  assert.ok(
    PAKISTAN_REFERENCE_CONTENT.historyEvents.some((e) => e.scope === 'earlier-polity') &&
      PAKISTAN_REFERENCE_CONTENT.historyEvents.some((e) => e.scope === 'modern-state'),
  );
});

test('7.4 & 7.5 Horizon visibility, mobile label budgets, and padded collision rejection', () => {
  const R = 1.58;
  const cameraPos = { x: 0, y: 0, z: 4.5 };
  const center = { x: 0, y: 0, z: 0 };

  // In Three.js SphereGeometry theta = (lng + 180) deg => lng -90 points toward +Z, +90 toward -Z
  const frontPt = latLngToVector3(0, -90, R); // +Z facing camera
  const backPt = latLngToVector3(0, 90, R); // -Z opposite side of Earth
  const edgePt = latLngToVector3(0, 0, R); // Grazing horizon

  assert.equal(
    isSurfacePointHorizonVisible({
      worldPoint: frontPt,
      globeCenter: center,
      cameraPosition: cameraPos,
      effectiveRadius: R,
    }),
    true,
  );
  assert.equal(
    isSurfacePointHorizonVisible({
      worldPoint: backPt,
      globeCenter: center,
      cameraPosition: cameraPos,
      effectiveRadius: R,
    }),
    false,
  );
  assert.equal(
    isSurfacePointHorizonVisible({
      worldPoint: edgePt,
      globeCenter: center,
      cameraPosition: cameraPos,
      effectiveRadius: R,
    }),
    false,
  );

  // Grazing near-limb point at close zoom (53 deg off center where tangent horizon is 55.6 deg) must be culled
  const closeCamPos = { x: 0, y: 0, z: 2.8 };
  const nearLimbPt = latLngToVector3(0, -37, R); // 53 deg off -90 (+Z)
  assert.equal(
    isSurfacePointHorizonVisible({
      worldPoint: nearLimbPt,
      globeCenter: center,
      cameraPosition: closeCamPos,
      effectiveRadius: R,
      horizonMargin: 0.1,
    }),
    false,
  );

  // Mobile budget strictly stays <= 24 labels on 390px phone across zoom tiers
  assert.ok(getZoomLabelBudget(6.2, 390, 320).maxTotalCombined <= 24);
  assert.ok(getZoomLabelBudget(2.7, 390, 320).maxTotalCombined <= 24);
  assert.ok(getZoomLabelBudget(2.7, 900, 680).maxTotalCombined <= 28);

  // Collision & reserved zone rejection
  const budget = getZoomLabelBudget(3.0, 390, 320);
  const reserved = buildReservedGlobeRects(390, 320, false);
  const candidates: ScreenLabelCandidate[] = [
    {
      id: 'pk',
      kind: 'country-name',
      text: 'Pakistan',
      x: 200,
      y: 160,
      anchorX: 200,
      anchorY: 160,
      boxWidth: 70,
      boxHeight: 20,
      priority: 500,
    },
    {
      id: 'overlapping',
      kind: 'country-name',
      text: 'India',
      x: 205,
      y: 162,
      anchorX: 205,
      anchorY: 162,
      boxWidth: 60,
      boxHeight: 20,
      priority: 400,
    },
    {
      id: 'in-top-hud',
      kind: 'country-name',
      text: 'Iceland',
      x: 150,
      y: 20,
      anchorX: 150,
      anchorY: 20,
      boxWidth: 64,
      boxHeight: 20,
      priority: 900,
    },
  ];
  const resolved = resolveScreenLabels(candidates, budget, reserved, 390, 320, new Set(), 6);
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].id, 'pk');

  // Desktop left-column viewport (e.g. 906x690 on 1366x768) still reserves Reset & bottom-center caption
  const desktopReserved = buildReservedGlobeRects(906, 690, true);
  const desktopCandidates: ScreenLabelCandidate[] = [
    {
      id: 'under-reset',
      kind: 'combined',
      text: "Côte d'Ivoire",
      flag: '🇨🇮',
      x: 55,
      y: 590,
      anchorX: 55,
      anchorY: 590,
      boxWidth: 96,
      boxHeight: 20,
      priority: 600,
    },
    {
      id: 'under-caption',
      kind: 'country-name',
      text: 'Gabon',
      x: 453,
      y: 595,
      anchorX: 453,
      anchorY: 595,
      boxWidth: 58,
      boxHeight: 20,
      priority: 600,
    },
    {
      id: 'clear-europe',
      kind: 'combined',
      text: 'Germany',
      flag: '🇩🇪',
      x: 340,
      y: 190,
      anchorX: 340,
      anchorY: 190,
      boxWidth: 86,
      boxHeight: 20,
      priority: 1000,
    },
  ];
  const desktopResolved = resolveScreenLabels(
    desktopCandidates,
    getZoomLabelBudget(3.0, 906, 690),
    desktopReserved,
    906,
    690,
    new Set(),
    16,
  );
  assert.deepEqual(
    desktopResolved.map((l) => l.id),
    ['clear-europe'],
  );

  // Learning filter utility
  const asiaLearned = filterPlacesByLayer(
    ALL_PLACES,
    'Asia',
    'learned',
    new Set(['pakistan']),
    new Set(),
  );
  assert.equal(asiaLearned.length, 1);
  assert.equal(asiaLearned[0].id, 'pakistan');
});
