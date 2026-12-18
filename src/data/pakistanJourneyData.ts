import type { CameraViewMode } from '../utils/globeCameraController';

export type JourneyStepIconKind =
  | 'globe'
  | 'capital'
  | 'culture'
  | 'mountain'
  | 'faisal_mosque';

export interface JourneyStep {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  lat: number;
  lng: number;
  view: CameraViewMode;
  durationMs: number;
  flyDurationMs: number;
  facts: string[];
  description: string;
  narration: string;
  iconKind: JourneyStepIconKind;
  coordNote?: string;
}

export interface JourneyChallengeQuestion {
  id: string;
  prompt: string;
  correctAnswer: string;
  options: [string, string, string, string];
}

export interface CountryJourneyData {
  id: 'pakistan';
  countryId: 'pakistan';
  title: string;
  flag: string;
  steps: JourneyStep[];
  questions: JourneyChallengeQuestion[];
}

export const PAKISTAN_JOURNEY: CountryJourneyData = {
  id: 'pakistan',
  countryId: 'pakistan',
  title: 'Discover Pakistan',
  flag: '🇵🇰',
  steps: [
    {
      id: 'intro',
      title: 'Welcome to Pakistan',
      subtitle: '🇵🇰 Pakistan · South Asia',
      badge: 'Country Overview',
      lat: 30.3753,
      lng: 69.3451,
      view: 'country',
      durationMs: 8000,
      flyDurationMs: 2400,
      facts: [
        '🇵🇰 Pakistan',
        'Region: South Asia',
        'Coastline on the Arabian Sea to 8,000 m+ Himalayan peaks',
      ],
      description:
        'From the warm Arabian Sea beaches and fertile Indus River plains to towering glaciers in the north, Pakistan blends dramatic landscapes into one country.',
      narration:
        'Welcome to Pakistan in South Asia. From the Arabian Sea coast across the Indus plains to snow-covered northern peaks, its geography is extraordinarily diverse.',
      iconKind: 'globe',
    },
    {
      id: 'islamabad',
      title: 'Islamabad',
      subtitle: 'Capital City of Pakistan',
      badge: 'Capital & Essentials',
      lat: 33.7007,
      lng: 73.0071,
      view: 'city',
      durationMs: 9000,
      flyDurationMs: 2000,
      facts: [
        'Capital: Islamabad',
        'National language: Urdu',
        'English is also used officially.',
        'Currency: Pakistani rupee (PKR)',
      ],
      description:
        'Built in the 1960s beside the green Margalla Hills, Islamabad was designed from the ground up with wide tree-lined avenues and hillside parks.',
      narration:
        'Our first stop is Islamabad, the planned capital of Pakistan. Urdu is the national language, English is also used officially, and the currency is the Pakistani rupee.',
      iconKind: 'capital',
    },
    {
      id: 'lahore',
      title: 'Lahore',
      subtitle: 'Lahore City · Cultural Heart',
      badge: 'Culture & Heritage',
      lat: 31.5497,
      lng: 74.3436,
      view: 'city',
      durationMs: 10000,
      flyDurationMs: 2000,
      coordNote: 'Focused on Lahore city center',
      facts: [
        'Famous for Mughal architecture & art',
        'Celebrated street food & culinary traditions',
        'Badshahi Mosque, completed in 1673',
      ],
      description:
        'Often called Pakistan’s cultural capital, Lahore charms visitors with lively food streets, centuries-old walled bazaars, and the grand Badshahi Mosque completed in 1673.',
      narration:
        'Next we visit Lahore, celebrated for its food traditions and Mughal architecture, including the famous Badshahi Mosque completed in 1673.',
      iconKind: 'culture',
    },
    {
      id: 'k2',
      title: 'K2',
      subtitle: 'Karakoram Range · Pakistan–China Border',
      badge: 'Mountain Summit',
      lat: 35.8825,
      lng: 76.5133,
      view: 'landmark',
      durationMs: 9000,
      flyDurationMs: 2200,
      facts: [
        'K2',
        'Elevation: 8,611 metres',
        'Second-highest mountain in the world',
      ],
      description:
        'Rising along the Pakistan–China border in the Karakoram range, K2 climbs 8,611 metres into the sky as the second-highest mountain on Earth.',
      narration:
        'Farther north in the Karakoram range on the Pakistan and China border stands K2. At 8,611 metres, it is the second-highest mountain in the world.',
      iconKind: 'mountain',
    },
    {
      id: 'faisal_mosque',
      title: 'Faisal Mosque',
      subtitle: 'Islamabad · Iconic Architecture',
      badge: 'Landmark',
      lat: 33.7297,
      lng: 73.0372,
      view: 'landmark',
      durationMs: 9000,
      flyDurationMs: 2000,
      facts: [
        'Location: Islamabad',
        'Distinctive tent-inspired design',
        'Set at the foot of the Margalla Hills',
      ],
      description:
        'Set beneath Islamabad’s Margalla Hills, Faisal Mosque trades a classic dome for a sweeping eight-sided roof inspired by a desert Bedouin tent.',
      narration:
        'Our final stop is Faisal Mosque in Islamabad, known worldwide for its distinctive tent-inspired geometric roof below the Margalla Hills.',
      iconKind: 'faisal_mosque',
    },
  ],
  questions: [
    {
      id: 'pk-q1',
      prompt: 'What is the capital of Pakistan?',
      correctAnswer: 'Islamabad',
      options: ['Islamabad', 'Lahore', 'Karachi', 'Peshawar'],
    },
    {
      id: 'pk-q2',
      prompt: 'What is the currency of Pakistan?',
      correctAnswer: 'Pakistani rupee',
      options: ['Pakistani rupee', 'Taka', 'Yen', 'Dirham'],
    },
    {
      id: 'pk-q3',
      prompt: 'Which mountain is the second-highest in the world?',
      correctAnswer: 'K2',
      options: ['K2', 'Mount Everest', 'Nanga Parbat', 'Makalu'],
    },
  ],
};
