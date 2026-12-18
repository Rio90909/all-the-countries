import { ProjectedLabel, Rect2D } from '../types/layers';
import { rectsIntersect } from './labelProjection';

export type ZoomTier = 'full' | 'regional' | 'close';

export interface LabelBudgetLimits {
  tier: ZoomTier;
  maxCountryNames: number;
  maxFlags: number;
  maxCities: number;
  maxTotalCombined: number;
  minCityImportance: number;
}

export interface ScreenLabelCandidate {
  id: string;
  kind: ProjectedLabel['kind'];
  text: string;
  flag?: string;
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  boxWidth: number;
  boxHeight: number;
  priority: number;
  selected?: boolean;
  isIslandLeader?: boolean;
  cityImportance?: number;
}

export function getZoomTierFromCameraDistance(
  cameraDistance: number,
  minDistance = 2.65,
  maxDistance = 8.4,
): ZoomTier {
  const clamped = Math.min(maxDistance, Math.max(minDistance, cameraDistance));
  if (clamped >= 4.45) return 'full';
  if (clamped >= 3.35) return 'regional';
  return 'close';
}

export function getZoomLabelBudget(
  cameraDistance: number,
  viewportWidth: number,
  viewportHeight: number,
): LabelBudgetLimits {
  const tier = getZoomTierFromCameraDistance(cameraDistance);
  const compactViewport = viewportWidth < 480 || viewportHeight < 280;

  if (compactViewport) {
    if (tier === 'full') {
      return {
        tier,
        maxCountryNames: 8,
        maxFlags: 4,
        maxCities: 0, // Selected city handled explicitly with priority
        maxTotalCombined: 12,
        minCityImportance: 95,
      };
    }
    if (tier === 'regional') {
      return {
        tier,
        maxCountryNames: 12,
        maxFlags: 6,
        maxCities: 5,
        maxTotalCombined: 17,
        minCityImportance: 88,
      };
    }
    return {
      tier,
      maxCountryNames: 14,
      maxFlags: 8,
      maxCities: 7,
      maxTotalCombined: 20,
      minCityImportance: 70,
    };
  }

  // Desktop viewport supports crisp, well-spaced labels without crowding dense regions like Europe
  if (tier === 'full') {
    return {
      tier,
      maxCountryNames: 12,
      maxFlags: 6,
      maxCities: 2,
      maxTotalCombined: 18,
      minCityImportance: 96,
    };
  }
  if (tier === 'regional') {
    return {
      tier,
      maxCountryNames: 16,
      maxFlags: 10,
      maxCities: 6,
      maxTotalCombined: 24,
      minCityImportance: 86,
    };
  }
  return {
    tier,
    maxCountryNames: 20,
    maxFlags: 12,
    maxCities: 8,
    maxTotalCombined: 28,
    minCityImportance: 72,
  };
}

/**
 * Resolves visible label candidates with deterministic priority, padded AABB collision
 * avoidance (6 CSS px padding), reserved HUD zone exclusion, hysteresis bonus,
 * and strict zoom-calibrated density caps.
 */
export function resolveScreenLabels(
  candidates: ScreenLabelCandidate[],
  budget: LabelBudgetLimits,
  reservedRects: Rect2D[],
  viewportWidth: number,
  viewportHeight: number,
  previousAcceptedIds: Set<string>,
  collisionPadding = 6,
): ProjectedLabel[] {
  const scored = candidates
    .map((c) => ({
      ...c,
      effectivePriority: c.priority + (previousAcceptedIds.has(c.id) ? 6 : 0),
    }))
    .sort((a, b) => b.effectivePriority - a.effectivePriority);

  const accepted: ProjectedLabel[] = [];
  const occupied: Rect2D[] = [];

  let countryCount = 0;
  let flagCount = 0;
  let cityCount = 0;

  for (const item of scored) {
    if (accepted.length >= budget.maxTotalCombined && !item.selected) {
      continue;
    }

    if (item.kind === 'city') {
      const imp = item.cityImportance ?? 80;
      if (!item.selected && (cityCount >= budget.maxCities || imp < budget.minCityImportance)) {
        continue;
      }
    } else if (item.kind === 'flag') {
      if (!item.selected && flagCount >= budget.maxFlags) continue;
    } else if (item.kind === 'combined') {
      if (!item.selected && (countryCount >= budget.maxCountryNames || flagCount >= budget.maxFlags)) {
        continue;
      }
    } else {
      if (!item.selected && countryCount >= budget.maxCountryNames) continue;
    }

    const rect: Rect2D = {
      x: item.x - item.boxWidth / 2,
      y: item.y - item.boxHeight / 2,
      width: item.boxWidth,
      height: item.boxHeight,
    };

    // Keep labels strictly inside globe container edges
    if (
      rect.x < 4 ||
      rect.y < 4 ||
      rect.x + rect.width > viewportWidth - 4 ||
      rect.y + rect.height > viewportHeight - 4
    ) {
      continue;
    }

    // Never draw underneath TopHud, Reset View, Zoom, or mobile caption
    if (reservedRects.some((r) => rectsIntersect(rect, r, 2))) {
      continue;
    }

    // Never overlap another accepted label
    if (occupied.some((r) => rectsIntersect(rect, r, collisionPadding))) {
      continue;
    }

    occupied.push(rect);
    if (item.kind === 'city') cityCount++;
    else if (item.kind === 'flag') flagCount++;
    else if (item.kind === 'combined') {
      countryCount++;
      flagCount++;
    } else {
      countryCount++;
    }

    accepted.push({
      id: item.id,
      kind: item.kind,
      text: item.text,
      flag: item.flag,
      x: item.x,
      y: item.y,
      anchorX: item.anchorX,
      anchorY: item.anchorY,
      priority: item.effectivePriority,
      selected: item.selected,
      isIslandLeader: item.isIslandLeader,
    });
  }

  return accepted;
}
