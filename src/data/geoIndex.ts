import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { Place } from '../types/earthquest';
import { GeoIndexAuditReport, GeoIndexEntry, GeoRepresentationType } from '../types/layers';
import { ALL_PLACES } from '../utils/placeRegistry';
import { POPULATION_MAP } from './population';

// Explicit reviewed overrides where world-atlas feature names differ from EarthQuest place IDs.
const ATLAS_NAME_TO_PLACE_ID: Record<string, string> = {
  'W. Sahara': 'western_sahara',
  'United States of America': 'usa',
  'Dem. Rep. Congo': 'congo_dr',
  'Dominican Rep.': 'dominican_republic',
  'Central African Rep.': 'central_african_republic',
  Congo: 'congo_republic',
  'Eq. Guinea': 'equatorial_guinea',
  'Solomon Is.': 'solomon_islands',
  'N. Cyprus': 'northern_cyprus',
  'Bosnia and Herz.': 'bosnia_and_herzegovina',
  Macedonia: 'north_macedonia',
  'S. Sudan': 'south_sudan',
};

// Small islands / territories where an offset leader label improves readability.
const SMALL_ISLAND_OFFSETS: Record<string, { dx: number; dy: number }> = {
  malta: { dx: 14, dy: -10 },
  singapore: { dx: 16, dy: 10 },
  bahrain: { dx: 16, dy: -8 },
  qatar: { dx: 16, dy: 6 },
  maldives: { dx: 16, dy: 8 },
  mauritius: { dx: 16, dy: 8 },
  seychelles: { dx: 16, dy: -8 },
  comoros: { dx: 16, dy: 8 },
  sao_tome_and_principe: { dx: -40, dy: 8 },
  cabo_verde: { dx: -40, dy: -8 },
  barbados: { dx: 16, dy: -8 },
  grenada: { dx: 16, dy: 10 },
  saint_lucia: { dx: 16, dy: -6 },
  saint_vincent_and_the_grenadines: { dx: 16, dy: 6 },
  dominica: { dx: 16, dy: -10 },
  antigua_and_barbuda: { dx: 16, dy: -12 },
  saint_kitts_and_nevis: { dx: 16, dy: -14 },
  bahamas: { dx: 18, dy: -12 },
  fiji: { dx: 16, dy: 8 },
  tonga: { dx: 16, dy: 8 },
  samoa: { dx: 16, dy: -8 },
  vanuatu: { dx: 16, dy: 8 },
  kiribati: { dx: 16, dy: -8 },
  nauru: { dx: 16, dy: -8 },
  tuvalu: { dx: 16, dy: 8 },
  palau: { dx: 16, dy: -8 },
  micronesia: { dx: 16, dy: -10 },
  marshall_islands: { dx: 16, dy: -10 },
  cyprus: { dx: 14, dy: -10 },
  hong_kong: { dx: 16, dy: 10 },
  taiwan: { dx: 16, dy: 6 },
};

const topology = worldAtlas as unknown as Topology<{
  countries: GeometryCollection<{ name?: string }>;
}>;
const ATLAS_FEATURES = feature(topology, topology.objects.countries).features;

const PLACE_BY_LOWER_NAME = new Map<string, Place>(
  ALL_PLACES.map((p) => [p.name.toLowerCase(), p]),
);

const MATCHED_ATLAS_BY_PLACE_ID = new Map<
  string,
  { atlasIds: string[]; atlasNames: string[]; representation: GeoRepresentationType }
>();

for (const feat of ATLAS_FEATURES) {
  if (!feat.geometry) continue;
  const rawName = typeof feat.properties?.name === 'string' ? feat.properties.name : '';
  const overrideId = ATLAS_NAME_TO_PLACE_ID[rawName];
  const matchedPlace = overrideId
    ? ALL_PLACES.find((p) => p.id === overrideId)
    : PLACE_BY_LOWER_NAME.get(rawName.toLowerCase());
  if (!matchedPlace) continue;

  const hasNumericId = feat.id != null && String(feat.id).trim().length > 0;
  const representation: GeoRepresentationType = !hasNumericId
    ? 'reviewed-name-exception'
    : feat.geometry.type === 'MultiPolygon'
      ? 'multipolygon'
      : 'polygon';

  const existing = MATCHED_ATLAS_BY_PLACE_ID.get(matchedPlace.id);
  const atlasIdList = hasNumericId ? [String(feat.id)] : [];
  const atlasNameList = rawName ? [rawName] : [];

  if (existing) {
    for (const id of atlasIdList) {
      if (!existing.atlasIds.includes(id)) existing.atlasIds.push(id);
    }
    for (const nm of atlasNameList) {
      if (!existing.atlasNames.includes(nm)) existing.atlasNames.push(nm);
    }
  } else {
    MATCHED_ATLAS_BY_PLACE_ID.set(matchedPlace.id, {
      atlasIds: atlasIdList,
      atlasNames: atlasNameList,
      representation,
    });
  }
}

function toEntry(place: Place): GeoIndexEntry {
  const matched = MATCHED_ATLAS_BY_PLACE_ID.get(place.id);
  const pop = POPULATION_MAP.get(place.id);

  return {
    placeId: place.id,
    atlasIds: matched ? matched.atlasIds : [],
    atlasNames: matched ? matched.atlasNames : [place.name],
    iso2: null,
    iso3: pop?.iso3 ?? null,
    representation: matched ? matched.representation : 'marker-only',
    labelAnchor: { lat: place.lat, lng: place.lng },
    overview: { lat: place.lat, lng: place.lng },
    smallIslandOffset: SMALL_ISLAND_OFFSETS[place.id],
  };
}

export const GEO_INDEX: GeoIndexEntry[] = ALL_PLACES.map(toEntry);

export const GEO_INDEX_MAP: Map<string, GeoIndexEntry> = new Map(
  GEO_INDEX.map((entry) => [entry.placeId, entry]),
);

export function auditGeoIndex(places: Place[] = ALL_PLACES): GeoIndexAuditReport {
  const ids = new Set<string>();
  const atlasOwners = new Map<string, string>();
  const duplicateAtlasAssignments: string[] = [];

  let mappedPolygonCount = 0;
  let mappedMultiPolygonCount = 0;
  let reviewedNameExceptionCount = 0;
  let markerOnlyCount = 0;
  let ambiguousCount = 0;
  let missingGeometryCount = 0;

  for (const place of places) {
    ids.add(place.id);
    const entry = GEO_INDEX_MAP.get(place.id);
    if (!entry) {
      missingGeometryCount += 1;
      continue;
    }

    switch (entry.representation) {
      case 'polygon':
        mappedPolygonCount += 1;
        break;
      case 'multipolygon':
        mappedMultiPolygonCount += 1;
        break;
      case 'reviewed-name-exception':
        reviewedNameExceptionCount += 1;
        break;
      case 'marker-only':
        markerOnlyCount += 1;
        break;
      case 'ambiguous-geometry':
        ambiguousCount += 1;
        break;
      case 'missing-geometry':
        missingGeometryCount += 1;
        break;
    }

    for (const atlasId of entry.atlasIds) {
      const owner = atlasOwners.get(atlasId);
      if (owner && owner !== place.id && !duplicateAtlasAssignments.includes(atlasId)) {
        duplicateAtlasAssignments.push(atlasId);
      }
      atlasOwners.set(atlasId, place.id);
    }
  }

  const assignedSet = new Set<string>(atlasOwners.keys());
  const unassignedAtlasGeometries = ATLAS_FEATURES.filter((f) => f.id != null)
    .map((f) => String(f.id))
    .filter((id) => !assignedSet.has(id))
    .sort();

  const totalMappedGeometries =
    mappedPolygonCount + mappedMultiPolygonCount + reviewedNameExceptionCount;

  return {
    totalPlaceCount: places.length,
    uniquePlaceIds: ids.size,
    mappedPolygonCount,
    mappedMultiPolygonCount,
    reviewedNameExceptionCount,
    totalMappedGeometries,
    markerOnlyCount,
    ambiguousCount,
    missingGeometryCount,
    duplicateAtlasAssignments,
    unassignedAtlasGeometries,
  };
}
