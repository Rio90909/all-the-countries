import { Place } from '../types/earthquest';

export type FlagRepresentation = 'distinct-emoji' | 'proxy-fallback';

export interface FlagMetadataRecord {
  placeId: string;
  representation: FlagRepresentation;
  quizEligible: boolean;
  showOnFlagLayer: boolean;
  note?: string;
}

/**
 * Hidden/disputed entries that reuse another state's emoji in the V2/V3 dataset.
 * Retained on Explore/Hidden/Detail cards for user familiarity, but excluded from
 * Guess Flag visual quizzes and the Flag globe layer so identical clues never collide.
 */
const PROXY_FALLBACK_IDS: Record<string, string> = {
  northern_cyprus: 'Shares Cyprus emoji in dataset; excluded from flag quiz clues.',
  somaliland: 'Shares Somalia emoji in dataset; excluded from flag quiz clues.',
  transnistria: 'Shares Moldova emoji in dataset; excluded from flag quiz clues.',
  abkhazia: 'Shares Georgia emoji in dataset; excluded from flag quiz clues.',
  south_ossetia: 'Shares Georgia emoji in dataset; excluded from flag quiz clues.',
};

export function getFlagMetadata(placeId: string): FlagMetadataRecord {
  const note = PROXY_FALLBACK_IDS[placeId];
  if (note) {
    return {
      placeId,
      representation: 'proxy-fallback',
      quizEligible: false,
      showOnFlagLayer: false,
      note,
    };
  }

  return {
    placeId,
    representation: 'distinct-emoji',
    quizEligible: true,
    showOnFlagLayer: true,
  };
}

export function isFlagQuizEligible(placeId: string): boolean {
  return getFlagMetadata(placeId).quizEligible;
}

export function shouldShowOnFlagLayer(placeId: string): boolean {
  return getFlagMetadata(placeId).showOnFlagLayer;
}

export function buildFlagMetadataMap(places: Place[]): Map<string, FlagMetadataRecord> {
  const map = new Map<string, FlagMetadataRecord>();
  for (const p of places) {
    map.set(p.id, getFlagMetadata(p.id));
  }
  return map;
}
