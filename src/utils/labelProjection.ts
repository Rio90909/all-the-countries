import * as THREE from 'three';
import { Vector3Like } from './globeCameraController';
import { Rect2D } from '../types/layers';

export interface HorizonVisibilityInput {
  worldPoint: Vector3Like;
  globeCenter: Vector3Like;
  cameraPosition: Vector3Like;
  effectiveRadius: number;
  horizonMargin?: number;
}

/**
 * Checks whether a point on a sphere of radius R centered at C is strictly visible
 * from camera K using the geometric horizon plane test:
 *   dot(N, K - C) > R + margin
 * where N is the unit outward normal (P - C) / |P - C|.
 * Uses world-space distances calibrated for camera distance rather than a constant threshold.
 */
export function isSurfacePointHorizonVisible({
  worldPoint,
  globeCenter,
  cameraPosition,
  effectiveRadius,
  horizonMargin = 0.08,
}: HorizonVisibilityInput): boolean {
  const nx = worldPoint.x - globeCenter.x;
  const ny = worldPoint.y - globeCenter.y;
  const nz = worldPoint.z - globeCenter.z;
  const nLen = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(nLen) || nLen < 1e-6) return false;

  const ux = nx / nLen;
  const uy = ny / nLen;
  const uz = nz / nLen;

  const kx = cameraPosition.x - globeCenter.x;
  const ky = cameraPosition.y - globeCenter.y;
  const kz = cameraPosition.z - globeCenter.z;

  const camDist = Math.hypot(kx, ky, kz);
  // Dynamic margin prevents grazing horizon / limb-overhanging labels across all zoom distances
  const adaptiveMargin = Math.max(horizonMargin, camDist * 0.17);
  const dot = ux * kx + uy * ky + uz * kz;
  return dot > effectiveRadius + adaptiveMargin;
}

const _projVec = new THREE.Vector3();

export function projectWorldPointToCssPixels(
  worldPoint: Vector3Like,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number; inViewport: boolean } {
  _projVec.set(worldPoint.x, worldPoint.y, worldPoint.z).project(camera);
  const x = (_projVec.x * 0.5 + 0.5) * viewportWidth;
  const y = (-_projVec.y * 0.5 + 0.5) * viewportHeight;
  const inViewport =
    _projVec.z >= -1 &&
    _projVec.z <= 1 &&
    x >= -24 &&
    x <= viewportWidth + 24 &&
    y >= -20 &&
    y <= viewportHeight + 20;

  return { x, y, inViewport };
}

export function rectsIntersect(a: Rect2D, b: Rect2D, padding = 0): boolean {
  return !(
    a.x + a.width + padding <= b.x ||
    b.x + b.width + padding <= a.x ||
    a.y + a.height + padding <= b.y ||
    b.y + b.height + padding <= a.y
  );
}

/**
 * Reserved UI zones inside the globe viewport (HUD clearance, reset, zoom controls, caption).
 */
export function buildReservedGlobeRects(
  viewportWidth: number,
  viewportHeight: number,
  isDesktop: boolean,
): Rect2D[] {
  const rects: Rect2D[] = [];
  // Top HUD clearance inside globe section
  rects.push({ x: 0, y: 0, width: viewportWidth, height: isDesktop ? 62 : 52 });

  if (isDesktop) {
    // Bottom-left Reset button, bottom-center caption, & bottom-right +/- zoom buttons above BottomNav
    rects.push({ x: 8, y: Math.max(0, viewportHeight - 134), width: 114, height: 126 });
    rects.push({
      x: Math.max(0, viewportWidth / 2 - 115),
      y: Math.max(0, viewportHeight - 116),
      width: 230,
      height: 38,
    });
    rects.push({
      x: Math.max(0, viewportWidth - 74),
      y: Math.max(0, viewportHeight - 180),
      width: 70,
      height: 172,
    });
  } else {
    // Mobile bottom-left Reset, bottom-right Zoom pair, bottom-center caption
    rects.push({ x: 4, y: Math.max(0, viewportHeight - 58), width: 64, height: 54 });
    rects.push({
      x: Math.max(0, viewportWidth - 110),
      y: Math.max(0, viewportHeight - 58),
      width: 106,
      height: 54,
    });
    rects.push({
      x: Math.max(0, viewportWidth / 2 - 80),
      y: Math.max(0, viewportHeight - 36),
      width: 160,
      height: 36,
    });
  }
  return rects;
}
