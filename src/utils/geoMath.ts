import { TimelineMilestone } from '../types/earthquest';

const DEG_TO_RAD = Math.PI / 180;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Converts latitude/longitude (degrees) to 3D Cartesian coordinates
 * aligned exactly with Three.js SphereGeometry + equirectangular CanvasTexture.
 */
export function latLngToVector3(lat: number, lng: number, radius: number): Vec3 {
  const phi = (90 - lat) * DEG_TO_RAD;
  const theta = (lng + 180) * DEG_TO_RAD;

  return {
    x: -radius * Math.sin(phi) * Math.cos(theta),
    y: radius * Math.cos(phi),
    z: radius * Math.sin(phi) * Math.sin(theta),
  };
}

/**
 * Finds the nearest historical milestone for a given timeline year (1026 - 2026).
 */
export function getMilestoneForYear(
  year: number,
  milestones: TimelineMilestone[],
): TimelineMilestone {
  if (milestones.length === 0) {
    throw new Error('Milestones list cannot be empty');
  }

  let closest = milestones[0];
  let bestDiff = Math.abs(year - closest.year);

  for (let i = 1; i < milestones.length; i++) {
    const diff = Math.abs(year - milestones[i].year);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = milestones[i];
    }
  }

  return closest;
}
