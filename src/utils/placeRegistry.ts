import { COUNTRIES } from '../data/countries';
import { HIDDEN_PLACES, SPECIAL_PLACES } from '../data/hiddenPlaces';
import { ContinentFilter, Place } from '../types/earthquest';
import { LearningFilterMode } from '../types/layers';

export const ALL_PLACES: Place[] = [...COUNTRIES, ...HIDDEN_PLACES, ...SPECIAL_PLACES];

export const PLACE_MAP = new Map<string, Place>(ALL_PLACES.map((p) => [p.id, p]));

export function matchesContinentFilter(place: Place, continent: ContinentFilter): boolean {
  if (continent === 'All') return true;
  return (
    place.continent === continent ||
    place.continent
      .split('/')
      .map((part) => part.trim())
      .includes(continent)
  );
}

export function filterPlacesByLayer(
  places: Place[],
  continent: ContinentFilter,
  learningFilter: LearningFilterMode,
  learnedSet: Set<string>,
  weakSet: Set<string>,
): Place[] {
  return places.filter((place) => {
    if (!matchesContinentFilter(place, continent)) return false;
    if (learningFilter === 'learned') return learnedSet.has(place.id);
    if (learningFilter === 'weak') return weakSet.has(place.id);
    return true;
  });
}
