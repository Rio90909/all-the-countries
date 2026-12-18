import { ContinentFilter } from './earthquest';

export type MapStyleMode = 'classic' | 'population';
export type LearningFilterMode = 'all' | 'learned' | 'weak';

export interface GlobeLayersState {
  schemaVersion: 1;
  mapContext: 'modern-world';
  mapStyle: MapStyleMode;
  borders: boolean;
  countryNames: boolean;
  flags: boolean;
  cities: boolean;
  continent: ContinentFilter;
  learningFilter: LearningFilterMode;
}

export type GeoRepresentationType =
  | 'polygon'
  | 'multipolygon'
  | 'marker-only'
  | 'missing-geometry'
  | 'ambiguous-geometry'
  | 'reviewed-name-exception';

export interface GeoIndexEntry {
  placeId: string;
  atlasIds: string[];
  atlasNames?: string[];
  iso2: string | null;
  iso3: string | null;
  representation: GeoRepresentationType;
  labelAnchor: { lat: number; lng: number };
  overview: { lat: number; lng: number };
  smallIslandOffset?: { dx: number; dy: number };
  note?: string;
}

export interface GeoIndexAuditReport {
  totalPlaceCount: number;
  uniquePlaceIds: number;
  mappedPolygonCount: number;
  mappedMultiPolygonCount: number;
  reviewedNameExceptionCount: number;
  totalMappedGeometries: number;
  markerOnlyCount: number;
  ambiguousCount: number;
  missingGeometryCount: number;
  duplicateAtlasAssignments: string[];
  unassignedAtlasGeometries: string[];
}

export interface ProjectedLabel {
  id: string;
  kind: 'country-name' | 'flag' | 'combined' | 'city';
  text: string;
  flag?: string;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  priority: number;
  selected?: boolean;
  isIslandLeader?: boolean;
}

export interface Rect2D {
  x: number;
  y: number;
  width: number;
  height: number;
}
