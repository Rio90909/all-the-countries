import { latLngToVector3 } from './geoMath';

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export type CameraViewMode = 'full' | 'country' | 'city' | 'landmark';

export interface CameraFlyRequest {
  lat: number;
  lng: number;
  view?: CameraViewMode;
  durationMs?: number;
  spanDeg?: number;
  onComplete?: () => void;
}

export interface GlobeCameraBounds {
  globeRadius: number;
  fovDeg: number;
  aspect: number;
  minDistance: number;
  maxDistance: number;
}

export interface CameraFlightSnapshot {
  startDir: Vector3Like;
  targetDir: Vector3Like;
  startDistance: number;
  targetDistance: number;
  durationMs: number;
}

export interface CameraPose {
  position: Vector3Like;
  target: Vector3Like;
}

export interface GlobeCameraController {
  flyToLocation: (request: CameraFlyRequest) => boolean;
  cancelFlight: () => void;
  resetGlobeView: () => void;
  getCameraPose?: () => CameraPose;
  restoreCameraPose?: (pose: CameraPose) => void;
}

export const DEFAULT_FULL_VIEW_TARGET = {
  lat: 24,
  lng: 22,
  view: 'full' as CameraViewMode,
};

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function smoothstep01(t: number): number {
  const c = clampNumber(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Normalizes any longitude into [-180, 180) degrees.
 */
export function normalizeLongitude(lng: number): number {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180;
  return wrapped === 180 ? -180 : wrapped;
}

/**
 * Shortest signed angular difference from `fromLng` to `toLng` in [-180, 180).
 * Correctly handles crossings over the International Date Line (±180°).
 */
export function shortestLongitudeDelta(fromLng: number, toLng: number): number {
  const delta = ((((toLng - fromLng + 540) % 360) + 360) % 360) - 180;
  return delta;
}

export function isValidCoordinates(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -360 &&
    lng <= 360
  );
}

/**
 * Computes great-circle average/midpoint for a set of longitudes without
 * breaking across the International Date Line (±180°).
 */
export function circularMeanLongitude(longitudes: number[]): number {
  if (longitudes.length === 0) return 0;
  let sumSin = 0;
  let sumCos = 0;
  for (const lng of longitudes) {
    const rad = (lng * Math.PI) / 180;
    sumSin += Math.sin(rad);
    sumCos += Math.cos(rad);
  }
  if (Math.hypot(sumSin, sumCos) < 1e-8) return 0;
  return (Math.atan2(sumSin, sumCos) * 180) / Math.PI;
}

/**
 * Computes a comfortable camera distance using the active sphere radius,
 * perspective FOV, viewport aspect ratio, and zoom limits.
 */
export function computeTargetCameraDistance(
  view: CameraViewMode,
  bounds: GlobeCameraBounds,
  spanDeg?: number,
): number {
  const safeRadius = Number.isFinite(bounds.globeRadius) && bounds.globeRadius > 0 ? bounds.globeRadius : 1.58;
  const safeFov = clampNumber(Number.isFinite(bounds.fovDeg) ? bounds.fovDeg : 42, 20, 90);
  const safeAspect = clampNumber(Number.isFinite(bounds.aspect) && bounds.aspect > 0 ? bounds.aspect : 1, 0.45, 3);
  const safeMin = Math.max(bounds.minDistance, safeRadius * 1.55);
  const safeMax = Math.max(bounds.maxDistance, safeMin + 1);

  const halfVerticalFovRad = (safeFov * Math.PI) / 360;
  const effectiveHalfFovRad =
    safeAspect < 1
      ? Math.atan(Math.tan(halfVerticalFovRad) * safeAspect)
      : halfVerticalFovRad;

  if (view === 'full') {
    // Frame the full globe sphere with breathing room for floating HUD & zoom controls
    const fillFraction = safeAspect < 1 ? 0.72 : 0.76;
    const raw = safeRadius / Math.sin(effectiveHalfFovRad * fillFraction);
    return clampNumber(raw, safeMin, safeMax);
  }

  let halfAngleDeg = 13.5;
  let fillRatio = 0.62;
  if (view === 'city') {
    halfAngleDeg = 8.2;
    fillRatio = 0.56;
  } else if (view === 'landmark') {
    halfAngleDeg = 6.2;
    fillRatio = 0.52;
  } else if (typeof spanDeg === 'number' && Number.isFinite(spanDeg)) {
    halfAngleDeg = clampNumber(spanDeg / 2, 9.5, 25);
  }

  const alpha = (halfAngleDeg * Math.PI) / 180;
  const targetHalfFov = Math.max(0.08, effectiveHalfFovRad * fillRatio);
  const raw = safeRadius * (Math.cos(alpha) + Math.sin(alpha) / Math.tan(targetHalfFov));
  return clampNumber(raw, safeMin, safeMax);
}

export function normalizeVec3(v: Vector3Like): Vector3Like {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-8) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Spherical linear interpolation (SLERP) between two unit outward directions.
 * Never passes through the origin, and safely handles nearly identical and
 * opposite (antipodal) vectors without division by zero or NaN.
 */
export function slerpUnitDirection(
  from: Vector3Like,
  to: Vector3Like,
  t: number,
): Vector3Like {
  const a = normalizeVec3(from);
  const b = normalizeVec3(to);
  const clampedT = clampNumber(t, 0, 1);

  if (clampedT <= 0) return a;
  if (clampedT >= 1) return b;

  const dot = clampNumber(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1);

  // Nearly identical directions: normalized linear interpolation
  if (dot > 0.99995) {
    return normalizeVec3({
      x: a.x + (b.x - a.x) * clampedT,
      y: a.y + (b.y - a.y) * clampedT,
      z: a.z + (b.z - a.z) * clampedT,
    });
  }

  // Opposite (antipodal) directions: rotate around an orthogonal tangent axis
  if (dot < -0.99995) {
    const ref = Math.abs(a.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const axis = normalizeVec3({
      x: a.y * ref.z - a.z * ref.y,
      y: a.z * ref.x - a.x * ref.z,
      z: a.x * ref.y - a.y * ref.x,
    });
    const theta = Math.PI * clampedT;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    // Rodrigues rotation formula for unit axis perpendicular to `a`
    const cross = {
      x: axis.y * a.z - axis.z * a.y,
      y: axis.z * a.x - axis.x * a.z,
      z: axis.x * a.y - axis.y * a.x,
    };
    return normalizeVec3({
      x: a.x * cosT + cross.x * sinT,
      y: a.y * cosT + cross.y * sinT,
      z: a.z * cosT + cross.z * sinT,
    });
  }

  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const w0 = Math.sin((1 - clampedT) * omega) / sinOmega;
  const w1 = Math.sin(clampedT * omega) / sinOmega;

  return normalizeVec3({
    x: a.x * w0 + b.x * w1,
    y: a.y * w0 + b.y * w1,
    z: a.z * w0 + b.z * w1,
  });
}

export function createCameraFlightSnapshot(
  currentPos: Vector3Like,
  request: CameraFlyRequest,
  bounds: GlobeCameraBounds,
  reducedMotion: boolean,
): CameraFlightSnapshot | null {
  if (!isValidCoordinates(request.lat, request.lng)) {
    return null;
  }

  const safeLat = clampNumber(request.lat, -89.5, 89.5);
  const safeLng = normalizeLongitude(request.lng);
  const view: CameraViewMode = request.view ?? 'country';

  const startDistRaw = Math.hypot(currentPos.x, currentPos.y, currentPos.z);
  const startDistance = Number.isFinite(startDistRaw) && startDistRaw > bounds.globeRadius
    ? startDistRaw
    : computeTargetCameraDistance('full', bounds);

  const startDir = normalizeVec3(currentPos);
  const targetDir = normalizeVec3(latLngToVector3(safeLat, safeLng, 1));
  const targetDistance = computeTargetCameraDistance(view, bounds, request.spanDeg);

  const defaultDuration =
    view === 'full' ? 1400 : view === 'country' ? 1700 : view === 'city' ? 1850 : 1950;
  const requestedDuration =
    typeof request.durationMs === 'number' && Number.isFinite(request.durationMs)
      ? Math.max(0, request.durationMs)
      : defaultDuration;

  const durationMs = reducedMotion ? 0 : requestedDuration;

  return {
    startDir,
    targetDir,
    startDistance,
    targetDistance,
    durationMs,
  };
}

export function sampleCameraFlightPosition(
  flight: CameraFlightSnapshot,
  elapsedMs: number,
  globeRadius: number,
): { position: Vector3Like; progress: number; done: boolean } {
  const progress =
    flight.durationMs <= 0 ? 1 : clampNumber(elapsedMs / flight.durationMs, 0, 1);
  const eased = smoothstep01(progress);
  const dir =
    progress >= 1 ? flight.targetDir : slerpUnitDirection(flight.startDir, flight.targetDir, eased);
  const rawDist = flight.startDistance + (flight.targetDistance - flight.startDistance) * eased;
  // Extra arc lift mid-flight if distance goes from close to another close spot far away
  const chordDot = clampNumber(
    flight.startDir.x * flight.targetDir.x +
      flight.startDir.y * flight.targetDir.y +
      flight.startDir.z * flight.targetDir.z,
    -1,
    1,
  );
  const angularDist = Math.acos(chordDot);
  const arcLift =
    angularDist > 0.65 && progress > 0 && progress < 1
      ? Math.sin(Math.PI * eased) * globeRadius * 0.42 * (angularDist / Math.PI)
      : 0;

  const dist = Math.max(globeRadius * 1.55, rawDist + arcLift);

  return {
    position: {
      x: dir.x * dist,
      y: dir.y * dist,
      z: dir.z * dist,
    },
    progress,
    done: progress >= 1,
  };
}
