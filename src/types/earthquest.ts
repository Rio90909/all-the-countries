export type NavTab = 'explore' | 'quiz' | 'hidden' | 'history' | 'learn';

export type Continent =
  | 'Africa'
  | 'Asia'
  | 'Europe'
  | 'North America'
  | 'South America'
  | 'Oceania'
  | 'Antarctica'
  | 'Asia / Europe'
  | 'Europe / Asia';

export type ContinentFilter =
  | 'All'
  | 'Africa'
  | 'Asia'
  | 'Europe'
  | 'North America'
  | 'South America'
  | 'Oceania'
  | 'Antarctica';

export type RecognitionStatus =
  | 'Recognized'
  | 'Partly Recognized'
  | 'Territory'
  | 'Disputed'
  | 'Special Administrative Region'
  | 'Special Continent';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type QuizMode = 'flag' | 'capital' | 'country';

export interface Place {
  id: string;
  name: string;
  flag: string;
  capital: string;
  continent: Continent;
  language: string;
  currency: string;
  population: string;
  lat: number;
  lng: number;
  status: RecognitionStatus;
  difficulty: Difficulty;
  funFact: string;
  isUnRecognized195?: boolean;
  whyHidden?: string;
  sovereigntyNote?: string;
}

export interface TimelineMilestone {
  year: number;
  label: string;
  title: string;
  fact: string;
  lat: number;
  lng: number;
  focusPlace: string;
}

export interface OldCountry {
  id: string;
  name: string;
  era: string;
  startYear: number;
  endYear: number;
  region: string;
  capital: string;
  fact: string;
  lat: number;
  lng: number;
  symbol: string;
}

export interface ContinentOrigin {
  id: string;
  name: string;
  originLanguage: string;
  rootWord: string;
  meaning: string;
  fact: string;
  lat: number;
  lng: number;
}

export interface QuizQuestion {
  id: string;
  place: Place;
  mode: QuizMode;
  prompt: string;
  options: Place[];
  correctId: string;
  isReview?: boolean;
}

export interface UserProgress {
  learnedIds: string[];
  weakIds: string[];
  highScore: number;
  totalCorrect: number;
  totalAnswered: number;
  currentStreak: number;
  bestStreak: number;
  dailyDate: string;
  dailyIds: string[];
  dailyCompletedIds: string[];
}
