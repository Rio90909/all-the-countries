import { useCallback, useEffect, useState } from 'react';
import { ContinentFilter } from '../types/earthquest';
import { GlobeLayersState, LearningFilterMode, MapStyleMode } from '../types/layers';
import { safeGetItem, safeSetItem } from '../utils/safeStorage';
import { LAYERS_STORAGE_KEY, PREFERENCES_STORAGE_KEY } from '../utils/storage';

const VALID_CONTINENTS: ContinentFilter[] = [
  'All',
  'Asia',
  'Europe',
  'Africa',
  'North America',
  'South America',
  'Oceania',
  'Antarctica',
];

export const DEFAULT_GLOBE_LAYERS: GlobeLayersState = {
  schemaVersion: 1,
  mapContext: 'modern-world',
  mapStyle: 'classic',
  borders: true,
  countryNames: false,
  flags: false,
  cities: false,
  continent: 'All',
  learningFilter: 'all',
};

export interface AppPreferencesState {
  schemaVersion: 1;
  reducedMotionOverride: boolean | null;
}

export const DEFAULT_APP_PREFERENCES: AppPreferencesState = {
  schemaVersion: 1,
  reducedMotionOverride: null,
};

export function sanitizeGlobeLayersState(raw: unknown): GlobeLayersState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_GLOBE_LAYERS };
  }
  const obj = raw as Partial<GlobeLayersState>;
  const mapStyle: MapStyleMode = obj.mapStyle === 'population' ? 'population' : 'classic';
  const learningFilter: LearningFilterMode =
    obj.learningFilter === 'learned' || obj.learningFilter === 'weak' ? obj.learningFilter : 'all';
  const continent: ContinentFilter = VALID_CONTINENTS.includes(obj.continent as ContinentFilter)
    ? (obj.continent as ContinentFilter)
    : 'All';

  return {
    schemaVersion: 1,
    mapContext: 'modern-world',
    mapStyle,
    borders: typeof obj.borders === 'boolean' ? obj.borders : true,
    countryNames: typeof obj.countryNames === 'boolean' ? obj.countryNames : false,
    flags: typeof obj.flags === 'boolean' ? obj.flags : false,
    cities: typeof obj.cities === 'boolean' ? obj.cities : false,
    continent,
    learningFilter,
  };
}

export function loadGlobeLayersFromStorage(): GlobeLayersState {
  const res = safeGetItem(LAYERS_STORAGE_KEY);
  if (!res.ok || !res.value) return { ...DEFAULT_GLOBE_LAYERS };
  try {
    return sanitizeGlobeLayersState(JSON.parse(res.value));
  } catch {
    return { ...DEFAULT_GLOBE_LAYERS };
  }
}

export function saveGlobeLayersToStorage(layers: GlobeLayersState): boolean {
  try {
    return safeSetItem(LAYERS_STORAGE_KEY, JSON.stringify(layers)).ok;
  } catch {
    return false;
  }
}

export function ensureDefaultPreferencesStored(): void {
  const existing = safeGetItem(PREFERENCES_STORAGE_KEY);
  if (existing.ok && !existing.value) {
    safeSetItem(PREFERENCES_STORAGE_KEY, JSON.stringify(DEFAULT_APP_PREFERENCES));
  }
}

export function useGlobeLayers() {
  const [layers, setLayers] = useState<GlobeLayersState>(() => loadGlobeLayersFromStorage());

  useEffect(() => {
    ensureDefaultPreferencesStored();
  }, []);

  const updateLayers = useCallback((updater: (prev: GlobeLayersState) => GlobeLayersState) => {
    setLayers((prev) => {
      const next = sanitizeGlobeLayersState(updater(prev));
      saveGlobeLayersToStorage(next);
      return next;
    });
  }, []);

  const resetLayers = useCallback(() => {
    const fresh = { ...DEFAULT_GLOBE_LAYERS };
    setLayers(fresh);
    saveGlobeLayersToStorage(fresh);
  }, []);

  return {
    layers,
    updateLayers,
    resetLayers,
  };
}
