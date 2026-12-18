import test from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES } from '../data/countries';
import { HIDDEN_PLACES, SPECIAL_PLACES } from '../data/hiddenPlaces';
import { CONTINENT_ORIGINS, OLD_COUNTRIES, TIMELINE_MILESTONES } from '../data/history';
import { getMilestoneForYear, latLngToVector3 } from './geoMath';
import {
  advanceQuizQuestion,
  buildQuizDeck,
  createQuizSession,
  filterPlaces,
  selectDailyChallengeIds,
  submitQuizAnswer,
} from './quizEngine';
import { loadProgress } from './storage';

const ALL_PLACES = [...COUNTRIES, ...HIDDEN_PLACES, ...SPECIAL_PLACES];

test('dataset includes all 195 recognized countries, 14 hidden places, Antarctica, and zero duplicates', () => {
  const recognized195 = ALL_PLACES.filter((p) => p.isUnRecognized195);
  assert.equal(recognized195.length, 195, `Expected 195 recognized countries, got ${recognized195.length}`);
  assert.equal(COUNTRIES.length, 194, 'Expected 193 UN members + Vatican City in COUNTRIES');
  assert.equal(ALL_PLACES.length, 209, 'Expected 209 total unique places');

  const ids = ALL_PLACES.map((p) => p.id);
  const names = ALL_PLACES.map((p) => p.name);
  assert.equal(new Set(ids).size, ALL_PLACES.length, 'Duplicate place ID detected');
  assert.equal(new Set(names).size, ALL_PLACES.length, 'Duplicate place name detected');

  const hiddenNames = new Set(HIDDEN_PLACES.map((p) => p.name));
  assert.equal(HIDDEN_PLACES.length, 14);
  for (const required of [
    'Taiwan',
    'Kosovo',
    'Palestine',
    'Somaliland',
    'Northern Cyprus',
    'Western Sahara',
    'Abkhazia',
    'South Ossetia',
    'Transnistria',
    'Greenland',
    'Puerto Rico',
    'Hong Kong',
    'Gibraltar',
    'French Guiana',
  ]) {
    assert.ok(hiddenNames.has(required), `Missing hidden place or territory: ${required}`);
  }
});

test('V2 place labels and search/filter targets are accurate', () => {
  const byId = new Map(ALL_PLACES.map((p) => [p.id, p]));
  assert.equal(byId.get('russia')?.continent, 'Europe / Asia');
  assert.equal(byId.get('turkey')?.continent, 'Asia / Europe');
  assert.equal(byId.get('hong_kong')?.status, 'Special Administrative Region');
  assert.equal(byId.get('south_africa')?.capital, 'Pretoria, Cape Town, Bloemfontein');
  assert.equal(byId.get('switzerland')?.capital, 'Bern (de facto)');
  assert.equal(byId.get('antarctica')?.status, 'Special Continent');
  assert.equal(byId.get('antarctica')?.capital, 'None');
  assert.equal(byId.get('vatican_city')?.isUnRecognized195, true);
  assert.equal(byId.get('palestine')?.isUnRecognized195, true);

  for (const query of ['Pakistan', 'Afghanistan', 'Fiji', 'Antarctica']) {
    const matches = filterPlaces(ALL_PLACES, query, 'All');
    assert.ok(
      matches.some((m) => m.name === query),
      `Expected search for ${query} to find ${query}`,
    );
  }

  const asiaIds = new Set(filterPlaces(ALL_PLACES, '', 'Asia').map((p) => p.id));
  const europeIds = new Set(filterPlaces(ALL_PLACES, '', 'Europe').map((p) => p.id));
  assert.ok(asiaIds.has('russia') && europeIds.has('russia'), 'Russia should match both Asia and Europe');
  assert.ok(asiaIds.has('turkey') && europeIds.has('turkey'), 'Turkey should match both Asia and Europe');

  const antarcticaMatches = filterPlaces(ALL_PLACES, '', 'Antarctica');
  assert.equal(antarcticaMatches.length, 1);
  assert.equal(antarcticaMatches[0].id, 'antarctica');
});

test('history dataset includes all required milestones, old countries, and continent origins', () => {
  const milestoneYears = new Set(TIMELINE_MILESTONES.map((m) => m.year));
  for (const yr of [1026, 1200, 1453, 1492, 1648, 1776, 1947, 1991, 2026]) {
    assert.ok(milestoneYears.has(yr), `Missing milestone year ${yr}`);
  }

  assert.equal(OLD_COUNTRIES.length, 10);
  assert.equal(CONTINENT_ORIGINS.length, 7);

  const milestone1947 = getMilestoneForYear(1950, TIMELINE_MILESTONES);
  assert.equal(milestone1947.year, 1947);
});

test('latLngToVector3 places points on sphere radius matching equirectangular orientation', () => {
  const r = 2;
  const p = latLngToVector3(0, 0, r);
  assert.ok(Math.abs(Math.hypot(p.x, p.y, p.z) - r) < 1e-6);
  assert.ok(Math.abs(p.x - r) < 1e-6);
  assert.ok(Math.abs(p.y) < 1e-6);
  assert.ok(Math.abs(p.z) < 1e-6);

  const northPole = latLngToVector3(90, 0, r);
  assert.ok(Math.abs(northPole.y - r) < 1e-6);
});

test('quiz deck repeats wrong answers, resets streak on wrong answer, and awards points on repeated review question', () => {
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const deck = buildQuizDeck(ALL_PLACES, 'easy', 'capital', [], 5, rng);
  assert.equal(deck.length, 5);
  for (const q of deck) {
    assert.equal(q.options.length, 4);
    const uniqueIds = new Set(q.options.map((o) => o.id));
    assert.equal(uniqueIds.size, 4);
    assert.ok(uniqueIds.has(q.correctId));
    assert.notEqual(q.place.capital, 'None');
  }

  let session = createQuizSession(deck);
  // Start with a correct answer on Q1 -> streak 1, score 10
  const q1 = session.deck[0];
  session = submitQuizAnswer(session, q1.correctId, ALL_PLACES, rng).nextSession;
  assert.equal(session.streak, 1);
  assert.equal(session.score, 10);

  // Answer wrong on Q2 -> streak resets to 0, repeat review card scheduled
  session = advanceQuizQuestion(session);
  const q2 = session.deck[session.currentIndex];
  const wrongOption = q2.options.find((o) => o.id !== q2.correctId)!;
  const wrongResult = submitQuizAnswer(session, wrongOption.id, ALL_PLACES, rng);
  assert.equal(wrongResult.isCorrect, false);
  assert.equal(wrongResult.nextSession.streak, 0);
  assert.equal(wrongResult.nextSession.deck.length, 6);
  assert.ok(wrongResult.nextSession.wrongPlaceIds.includes(q2.place.id));

  session = wrongResult.nextSession;
  // Advance until the repeat review question and answer it correctly -> must award points!
  while (!session.finished) {
    session = advanceQuizQuestion(session);
    if (session.finished) break;
    const cur = session.deck[session.currentIndex];
    const scoreBefore = session.score;
    const res = submitQuizAnswer(session, cur.correctId, ALL_PLACES, rng);
    session = res.nextSession;
    if (cur.isReview) {
      assert.equal(cur.place.id, q2.place.id);
      assert.ok(session.score > scoreBefore, 'Repeated weak review question must award points');
    }
  }
});

test('selectDailyChallengeIds deterministically returns 10 unique place IDs per day', () => {
  const dayA1 = selectDailyChallengeIds(ALL_PLACES, '2026-12-17', [], 10);
  const dayA2 = selectDailyChallengeIds(ALL_PLACES, '2026-12-17', [], 10);
  const dayB = selectDailyChallengeIds(ALL_PLACES, '2026-12-18', [], 10);

  assert.equal(dayA1.length, 10);
  assert.equal(new Set(dayA1).size, 10);
  assert.deepEqual(dayA1, dayA2);
  assert.notDeepEqual(dayA1, dayB);
});

test('loadProgress safely migrates V1 localStorage progress without losing learned or weak IDs', () => {
  const v1Snapshot = JSON.stringify({
    learnedIds: ['japan', 'pakistan'],
    weakIds: ['fiji'],
    highScore: 80,
    totalCorrect: 12,
    totalAnswered: 15,
    bestStreak: 6,
    dailyDate: '2026-12-16',
    dailyIds: ['usa'],
    dailyCompletedIds: ['usa'],
  });
  (globalThis as unknown as { window: { localStorage: Storage } }).window = {
    localStorage: {
      getItem: () => v1Snapshot,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
      key: () => null,
      length: 1,
    },
  };

  const migrated = loadProgress(ALL_PLACES, '2026-12-17');
  assert.deepEqual(migrated.learnedIds, ['japan', 'pakistan']);
  assert.deepEqual(migrated.weakIds, ['fiji']);
  assert.equal(migrated.highScore, 80);
  assert.equal(migrated.bestStreak, 6);
  assert.equal(migrated.currentStreak, 0);
});
