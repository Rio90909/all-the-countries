import { isFlagQuizEligible } from '../data/flagMetadata';
import { ContinentFilter, Difficulty, Place, QuizMode, QuizQuestion } from '../types/earthquest';

export function filterPlaces(
  places: Place[],
  searchQuery: string,
  continent: ContinentFilter,
): Place[] {
  const q = searchQuery.trim().toLowerCase();
  return places.filter((p) => {
    const matchesContinent =
      continent === 'All' ||
      p.continent === continent ||
      p.continent.split('/').map((c) => c.trim()).includes(continent);
    if (!matchesContinent) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.capital.toLowerCase().includes(q) ||
      p.continent.toLowerCase().includes(q) ||
      p.language.toLowerCase().includes(q) ||
      p.status.toLowerCase().includes(q)
    );
  });
}

export function shuffleWithRng<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function getDifficultyPool(places: Place[], difficulty: Difficulty): Place[] {
  if (difficulty === 'easy') {
    const easy = places.filter((p) => p.difficulty === 'easy');
    return easy.length >= 4 ? easy : places;
  }
  if (difficulty === 'medium') {
    const med = places.filter((p) => p.difficulty === 'easy' || p.difficulty === 'medium');
    return med.length >= 4 ? med : places;
  }
  return places;
}

export function createQuestionForPlace(
  target: Place,
  allPlaces: Place[],
  mode: QuizMode,
  isReview = false,
  rng: () => number = Math.random,
): QuizQuestion {
  const eligible =
    mode === 'flag'
      ? allPlaces.filter((p) => isFlagQuizEligible(p.id) && p.flag !== target.flag)
      : allPlaces.filter((p) => p.capital !== 'None');
  const sameContinent = eligible.filter((p) => p.id !== target.id && p.continent === target.continent);
  const others = eligible.filter((p) => p.id !== target.id && p.continent !== target.continent);
  const orderedPool = [
    ...shuffleWithRng(sameContinent, rng),
    ...shuffleWithRng(others, rng),
  ];

  const distractors: Place[] = [];
  const usedVisualClues = new Set<string>(mode === 'flag' ? [target.flag] : []);
  for (const candidate of orderedPool) {
    if (distractors.length >= 3) break;
    if (mode === 'flag' && usedVisualClues.has(candidate.flag)) continue;
    if (mode === 'flag') usedVisualClues.add(candidate.flag);
    distractors.push(candidate);
  }

  const options = shuffleWithRng([target, ...distractors], rng);

  let prompt = '';
  if (mode === 'flag') {
    prompt = 'Which country or place matches this flag?';
  } else if (mode === 'capital') {
    prompt = `What is the capital of ${target.name}?`;
  } else {
    prompt = `Which country has the capital ${target.capital}?`;
  }

  return {
    id: `${target.id}-${mode}-${isReview ? 'rev' : 'std'}-${Math.floor(rng() * 1e6)}`,
    place: target,
    mode,
    prompt,
    options,
    correctId: target.id,
    isReview,
  };
}

export function buildQuizDeck(
  places: Place[],
  difficulty: Difficulty,
  mode: QuizMode,
  weakIds: string[],
  count = 8,
  rng: () => number = Math.random,
): QuizQuestion[] {
  const modePlaces =
    mode === 'flag'
      ? places.filter((p) => isFlagQuizEligible(p.id))
      : places.filter((p) => p.capital !== 'None');
  const pool = getDifficultyPool(modePlaces, difficulty);
  const weakSet = new Set(weakIds);
  const weakCandidates = shuffleWithRng(
    pool.filter((p) => weakSet.has(p.id)),
    rng,
  );
  const freshCandidates = shuffleWithRng(
    pool.filter((p) => !weakSet.has(p.id)),
    rng,
  );

  const chosen = [...weakCandidates, ...freshCandidates].slice(0, Math.min(count, pool.length));
  return chosen.map((place) => createQuestionForPlace(place, modePlaces, mode, weakSet.has(place.id), rng));
}

export interface QuizSessionState {
  deck: QuizQuestion[];
  currentIndex: number;
  score: number;
  streak: number;
  bestSessionStreak: number;
  correctCount: number;
  answeredCount: number;
  wrongPlaceIds: string[];
  finished: boolean;
}

export function createQuizSession(deck: QuizQuestion[]): QuizSessionState {
  return {
    deck,
    currentIndex: 0,
    score: 0,
    streak: 0,
    bestSessionStreak: 0,
    correctCount: 0,
    answeredCount: 0,
    wrongPlaceIds: [],
    finished: deck.length === 0,
  };
}

/**
 * Applies a player's answer, calculates streak-weighted points from the
 * authoritative current streak (preventing stale session streaks when switching
 * between normal Quiz and Pakistan Challenge), and schedules wrong answers to repeat.
 */
export function submitQuizAnswer(
  session: QuizSessionState,
  selectedId: string,
  allPlaces: Place[],
  rng: () => number = Math.random,
  authoritativeStreak?: number,
): { nextSession: QuizSessionState; isCorrect: boolean } {
  const current = session.deck[session.currentIndex];
  if (!current || session.finished) {
    return { nextSession: session, isCorrect: false };
  }

  const baseStreak =
    typeof authoritativeStreak === 'number' && Number.isFinite(authoritativeStreak)
      ? Math.max(0, Math.trunc(authoritativeStreak))
      : session.streak;

  const isCorrect = selectedId === current.correctId;
  const nextStreak = isCorrect ? baseStreak + 1 : 0;
  const pointsEarned = isCorrect ? 10 + Math.min(baseStreak, 5) * 2 : 0;
  const nextDeck = [...session.deck];
  const nextWrongIds = [...session.wrongPlaceIds];

  if (!isCorrect) {
    if (!nextWrongIds.includes(current.place.id)) {
      nextWrongIds.push(current.place.id);
    }
    const existingReviewsForPlace = nextDeck
      .slice(session.currentIndex + 1)
      .filter((q) => q.place.id === current.place.id && q.isReview).length;
    if (existingReviewsForPlace === 0 && nextDeck.length < 18) {
      const insertAt = Math.min(session.currentIndex + 3, nextDeck.length);
      const reviewCard = createQuestionForPlace(
        current.place,
        allPlaces,
        current.mode,
        true,
        rng,
      );
      nextDeck.splice(insertAt, 0, reviewCard);
    }
  }

  return {
    isCorrect,
    nextSession: {
      ...session,
      deck: nextDeck,
      score: session.score + pointsEarned,
      streak: nextStreak,
      bestSessionStreak: Math.max(session.bestSessionStreak, nextStreak),
      correctCount: session.correctCount + (isCorrect ? 1 : 0),
      answeredCount: session.answeredCount + 1,
      wrongPlaceIds: nextWrongIds,
    },
  };
}

export function advanceQuizQuestion(session: QuizSessionState): QuizSessionState {
  const nextIndex = session.currentIndex + 1;
  if (nextIndex >= session.deck.length) {
    return { ...session, finished: true };
  }
  return { ...session, currentIndex: nextIndex };
}

export function selectDailyChallengeIds(
  places: Place[],
  dateKey: string,
  learnedIds: string[],
  count = 10,
): string[] {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rng = () => {
    hash = (hash + 0x6d2b79f5) | 0;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const learnedSet = new Set(learnedIds);
  const unlearned = shuffleWithRng(
    places.filter((p) => !learnedSet.has(p.id)),
    rng,
  );
  const learned = shuffleWithRng(
    places.filter((p) => learnedSet.has(p.id)),
    rng,
  );

  return [...unlearned, ...learned].slice(0, Math.min(count, places.length)).map((p) => p.id);
}
