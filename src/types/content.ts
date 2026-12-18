export type VerificationStatus = 'verified' | 'approximate' | 'review-required' | 'disputed' | 'unavailable';

export interface ContentPackMetadata {
  id: string;
  version: number;
  schemaVersion: number;
  placeId: string;
  contentType: 'country-reference' | 'city-pack' | 'layer-pack';
  sizeBytes: number;
  contentHash?: string;
  assets: string[];
  installed: boolean;
}

export interface SourceRecord {
  id: string;
  publisher: string;
  title: string;
  url: string | null;
  referenceYear: number | null;
  accessedAt: string | null;
  license: string | null;
  verification: VerificationStatus;
  note?: string;
}

export interface PopulationRecord {
  placeId: string;
  iso3: string | null;
  value: number | null;
  year: number | null;
  unit: 'people';
  measure: 'population_total';
  method: 'world-bank-estimate' | 'census' | 'unavailable';
  coverageNote: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface PopulationBin {
  id: string;
  label: string;
  shortLabel: string;
  minInclusive: number;
  maxExclusive: number | null;
  color: string;
}

export type CityRole =
  | 'national-capital'
  | 'federal-capital'
  | 'provincial-capital'
  | 'major-city'
  | 'cultural-center'
  | 'port-city';

export interface CityRecord {
  id: string;
  placeId: string;
  name: string;
  nativeName?: string;
  nativeDir?: 'ltr' | 'rtl';
  lat: number;
  lng: number;
  roles: CityRole[];
  importance: number;
  population: number | null;
  populationYear: number | null;
  fact: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface LanguageRecord {
  id: string;
  languageId: string;
  name: string;
  nativeName: string;
  roles: ('national' | 'official' | 'regional')[];
  script: string;
  direction: 'ltr' | 'rtl';
  note: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface CurrencyRecord {
  id: string;
  code: string;
  symbol: string;
  name: string;
  status: 'current' | 'historical';
  note: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface CurrencyHistoryRecord {
  id: string;
  year: number;
  title: string;
  description: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface LeadershipRecord {
  id: string;
  personId: string;
  name: string;
  office: 'Governor-General' | 'Prime Minister' | 'President' | 'Acting President';
  startDate: string;
  endDate: string;
  datePrecision: 'day' | 'month' | 'year';
  acting: boolean;
  note: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export type FactCategory =
  | 'geography'
  | 'culture'
  | 'nature'
  | 'surprising'
  | 'positive'
  | 'history'
  | 'science';

export interface FactRecord {
  id: string;
  category: FactCategory;
  title: string;
  text: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface FoodRecord {
  id: string;
  name: string;
  region: string;
  description: string;
  sharedHeritageNote: string;
  recipeIds: string[];
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface RecipeRecord {
  id: string;
  foodId: string;
  title: string;
  servings: number;
  prepSummary: string;
  ingredients: string[];
  steps: string[];
  allergens: string[];
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface LandmarkRecord {
  id: string;
  placeId: string;
  cityId?: string;
  name: string;
  category: 'architecture' | 'natural' | 'heritage';
  lat: number;
  lng: number;
  coordNote: string;
  elevationOrYear?: string;
  presentation: 'icon';
  summary: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export type HistoryScope = 'regional-history' | 'earlier-polity' | 'modern-state';
export type HistoryEventType =
  | 'regional-milestone'
  | 'constitutional'
  | 'independence'
  | 'name-change'
  | 'currency-change'
  | 'capital-change';

export interface CountryHistoryEvent {
  id: string;
  year: number;
  date: string;
  precision: 'day' | 'year' | 'approximate';
  type: HistoryEventType;
  scope: HistoryScope;
  title: string;
  summary: string;
  sourceIds: string[];
  verification: VerificationStatus;
}

export interface CountryReferenceContent {
  schemaVersion: 1;
  id: string;
  placeId: string;
  iso2: string;
  iso3: string;
  overview: {
    lat: number;
    lng: number;
    coordinateType: 'visual-overview';
    regionLabel: string;
    officialCensusPopulation2023: {
      value: number;
      year: number;
      unit: 'people';
      method: 'census';
      sourceIds: string[];
      verification: VerificationStatus;
    };
    worldBankPopulation2023Id: string;
    independenceDate: string;
    summary: string;
  };
  cityIds: string[];
  languages: LanguageRecord[];
  currencies: CurrencyRecord[];
  currencyHistory: CurrencyHistoryRecord[];
  leadership: LeadershipRecord[];
  facts: FactRecord[];
  foods: FoodRecord[];
  recipes: RecipeRecord[];
  landmarks: LandmarkRecord[];
  historyEvents: CountryHistoryEvent[];
}
