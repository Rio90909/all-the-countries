import {
  CountryJourneyData,
  JourneyChallengeQuestion,
  PAKISTAN_JOURNEY,
} from '../data/pakistanJourneyData';
import { shuffleWithRng } from './quizEngine';

export type JourneyStatus =
  | 'idle'
  | 'playing'
  | 'paused'
  | 'completed'
  | 'challenge'
  | 'results';

export interface ShuffledChallengeQuestion {
  id: string;
  prompt: string;
  correctAnswer: string;
  shuffledOptions: string[];
}

export interface JourneyAnswerRecord {
  questionId: string;
  selectedOption: string;
  isCorrect: boolean;
}

export interface JourneyState {
  status: JourneyStatus;
  journeyId: 'pakistan';
  stepIndex: number;
  elapsedMs: number;
  narrationEnabled: boolean;
  sessionId: number;
  questionIndex: number;
  questions: ShuffledChallengeQuestion[];
  answers: (JourneyAnswerRecord | null)[];
  score: number;
}

export function createInitialJourneyState(): JourneyState {
  return {
    status: 'idle',
    journeyId: 'pakistan',
    stepIndex: 0,
    elapsedMs: 0,
    narrationEnabled: false,
    sessionId: 0,
    questionIndex: 0,
    questions: [],
    answers: [],
    score: 0,
  };
}

export function shuffleChallengeQuestions(
  questions: JourneyChallengeQuestion[],
  rng: () => number = Math.random,
): ShuffledChallengeQuestion[] {
  return questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    correctAnswer: q.correctAnswer,
    shuffledOptions: shuffleWithRng([...q.options], rng),
  }));
}

export function startJourneyState(
  prev: JourneyState,
  rng: () => number = Math.random,
  journey: CountryJourneyData = PAKISTAN_JOURNEY,
): JourneyState {
  return {
    status: 'playing',
    journeyId: journey.id,
    stepIndex: 0,
    elapsedMs: 0,
    narrationEnabled: false, // Always OFF by default
    sessionId: prev.sessionId + 1,
    questionIndex: 0,
    questions: shuffleChallengeQuestions(journey.questions, rng),
    answers: journey.questions.map(() => null),
    score: 0,
  };
}

export function pauseJourneyState(state: JourneyState): JourneyState {
  if (state.status !== 'playing') return state;
  return { ...state, status: 'paused' };
}

export function resumeJourneyState(state: JourneyState): JourneyState {
  if (state.status !== 'paused') return state;
  return { ...state, status: 'playing' };
}

export function toggleNarrationState(state: JourneyState): JourneyState {
  if (state.status === 'idle') return state;
  return { ...state, narrationEnabled: !state.narrationEnabled };
}

export function nextStepState(
  state: JourneyState,
  totalSteps: number = PAKISTAN_JOURNEY.steps.length,
): JourneyState {
  if (state.status !== 'playing' && state.status !== 'paused') return state;
  if (state.stepIndex + 1 >= totalSteps) {
    return {
      ...state,
      status: 'completed',
      elapsedMs: 0,
    };
  }
  return {
    ...state,
    stepIndex: state.stepIndex + 1,
    elapsedMs: 0,
  };
}

export function prevStepState(state: JourneyState): JourneyState {
  if (state.status !== 'playing' && state.status !== 'paused') return state;
  if (state.stepIndex <= 0) return state;
  return {
    ...state,
    stepIndex: state.stepIndex - 1,
    elapsedMs: 0,
  };
}

export function advanceJourneyTickState(
  state: JourneyState,
  deltaMs: number,
  stepDurationMs: number,
  totalSteps: number = PAKISTAN_JOURNEY.steps.length,
): { nextState: JourneyState; stepChanged: boolean } {
  if (state.status !== 'playing' || deltaMs <= 0) {
    return { nextState: state, stepChanged: false };
  }
  const safeDuration = Math.max(1000, stepDurationMs);
  const nextElapsed = state.elapsedMs + deltaMs;
  if (nextElapsed >= safeDuration) {
    return {
      nextState: nextStepState(state, totalSteps),
      stepChanged: true,
    };
  }
  return {
    nextState: { ...state, elapsedMs: nextElapsed },
    stepChanged: false,
  };
}

export function replayJourneyState(
  state: JourneyState,
  rng: () => number = Math.random,
  journey: CountryJourneyData = PAKISTAN_JOURNEY,
): JourneyState {
  return startJourneyState(state, rng, journey);
}

export function startChallengeState(
  state: JourneyState,
  rng: () => number = Math.random,
  journey: CountryJourneyData = PAKISTAN_JOURNEY,
): JourneyState {
  return {
    ...state,
    status: 'challenge',
    narrationEnabled: false,
    questionIndex: 0,
    questions: shuffleChallengeQuestions(journey.questions, rng),
    answers: journey.questions.map(() => null),
    score: 0,
  };
}

export function submitChallengeAnswerState(
  state: JourneyState,
  selectedOption: string,
): { nextState: JourneyState; recorded: boolean; isCorrect: boolean } {
  if (state.status !== 'challenge') {
    return { nextState: state, recorded: false, isCorrect: false };
  }
  const idx = state.questionIndex;
  const question = state.questions[idx];
  if (!question || state.answers[idx] !== null) {
    // Guard against duplicate/rapid submissions for the same question
    return { nextState: state, recorded: false, isCorrect: false };
  }

  const isCorrect = selectedOption === question.correctAnswer;
  const nextAnswers = [...state.answers];
  nextAnswers[idx] = {
    questionId: question.id,
    selectedOption,
    isCorrect,
  };

  return {
    recorded: true,
    isCorrect,
    nextState: {
      ...state,
      answers: nextAnswers,
      score: state.score + (isCorrect ? 1 : 0),
    },
  };
}

export function nextChallengeQuestionState(state: JourneyState): JourneyState {
  if (state.status !== 'challenge') return state;
  if (state.answers[state.questionIndex] === null) return state;

  if (state.questionIndex + 1 >= state.questions.length) {
    return { ...state, status: 'results' };
  }
  return {
    ...state,
    questionIndex: state.questionIndex + 1,
  };
}

export function exitJourneyState(state: JourneyState): JourneyState {
  return {
    ...createInitialJourneyState(),
    sessionId: state.sessionId + 1,
  };
}
