import * as THREE from 'three';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { GEO_INDEX } from '../data/geoIndex';
import { getPopulationColor, POPULATION_MAP, POPULATION_SERIES_META } from '../data/population';
import { MapStyleMode } from '../types/layers';

interface RingCoord {
  lng: number;
  lat: number;
}

function drawProjectedRing(
  ctx: CanvasRenderingContext2D,
  ring: number[][],
  width: number,
  height: number,
): void {
  if (ring.length < 2) return;

  const toXY = (lng: number, lat: number): [number, number] => [
    ((lng + 180) / 360) * width,
    ((90 - lat) / 180) * height,
  ];

  let prev: RingCoord = { lng: ring[0][0], lat: ring[0][1] };
  const [startX, startY] = toXY(prev.lng, prev.lat);
  ctx.moveTo(startX, startY);

  for (let i = 1; i < ring.length; i++) {
    const lng = ring[i][0];
    const lat = ring[i][1];
    const [x, y] = toXY(lng, lat);

    // Avoid horizontal wrap streaks across the antimeridian (±180 deg)
    if (Math.abs(lng - prev.lng) > 180) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prev = { lng, lat };
  }
}

function drawPolygonCoords(
  ctx: CanvasRenderingContext2D,
  coords: number[][][],
  width: number,
  height: number,
): void {
  for (const ring of coords) {
    drawProjectedRing(ctx, ring, width, height);
  }
}

function buildFeatureToPlaceIdLookup(): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of GEO_INDEX) {
    for (const aid of entry.atlasIds) {
      map.set(`id:${aid}`, entry.placeId);
    }
    for (const aname of entry.atlasNames ?? []) {
      map.set(`name:${aname}`, entry.placeId);
    }
  }
  return map;
}

const FEATURE_TO_PLACE_ID = buildFeatureToPlaceIdLookup();

export interface EarthAlbedoOptions {
  mapStyle: MapStyleMode;
  borders: boolean;
}

export interface EarthTextureSet {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates high-resolution equirectangular Earth albedo texture on demand when
 * map style (classic vs population) or toggleable political borders change.
 * Separates base geographical/choropleth fills from internal political borders.
 */
export function createEarthAlbedoTexture(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  options: EarthAlbedoOptions = { mapStyle: 'classic', borders: true },
): THREE.CanvasTexture {
  const width = isSoftwareGl ? 1024 : 2048;
  const height = isSoftwareGl ? 512 : 1024;
  const { mapStyle, borders } = options;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const ctx = albedoCanvas.getContext('2d')!;

  // 1. Ocean Backdrop (readable neutral deep navy in population mode, classic gradient otherwise)
  if (mapStyle === 'population') {
    ctx.fillStyle = '#09152b';
    ctx.fillRect(0, 0, width, height);
  } else {
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
    oceanGrad.addColorStop(0.0, '#102447');
    oceanGrad.addColorStop(0.16, '#0a1c3b');
    oceanGrad.addColorStop(0.5, '#0d2b57');
    oceanGrad.addColorStop(0.84, '#0a1c3b');
    oceanGrad.addColorStop(1.0, '#13284b');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle latitude/longitude graticule
  ctx.strokeStyle =
    mapStyle === 'population' ? 'rgba(148, 163, 184, 0.06)' : 'rgba(125, 211, 252, 0.075)';
  ctx.lineWidth = Math.max(1, width / 2048);
  ctx.beginPath();
  for (let lon = -150; lon <= 150; lon += 30) {
    const x = ((lon + 180) / 360) * width;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * height;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  // Equator subtle accent
  ctx.strokeStyle =
    mapStyle === 'population' ? 'rgba(148, 163, 184, 0.11)' : 'rgba(56, 189, 248, 0.14)';
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  const topology = worldAtlas as unknown as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const countriesGeo = feature(topology, topology.objects.countries);

  // Coastal shallow-water halo pass (Classic style only so choropleth edges stay crisp)
  if (mapStyle === 'classic') {
    ctx.save();
    ctx.beginPath();
    for (const feat of countriesGeo.features) {
      if (!feat.geometry) continue;
      if (feat.geometry.type === 'Polygon') {
        drawPolygonCoords(ctx, feat.geometry.coordinates, width, height);
      } else if (feat.geometry.type === 'MultiPolygon') {
        for (const poly of feat.geometry.coordinates) {
          drawPolygonCoords(ctx, poly, width, height);
        }
      }
    }
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.lineWidth = (width / 1024) * 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // 2. Fill Landmasses (Biome gradient for Classic vs Data-Driven Population Choropleth)
  if (mapStyle === 'population') {
    for (const feat of countriesGeo.features) {
      if (!feat.geometry) continue;
      const key =
        feat.id != null
          ? `id:${String(feat.id)}`
          : feat.properties?.name
            ? `name:${String(feat.properties.name)}`
            : '';
      const placeId = FEATURE_TO_PLACE_ID.get(key);
      const popRecord = placeId ? POPULATION_MAP.get(placeId) : undefined;
      const fillHex = placeId
        ? getPopulationColor(popRecord)
        : POPULATION_SERIES_META.missingColor;

      ctx.beginPath();
      if (feat.geometry.type === 'Polygon') {
        drawPolygonCoords(ctx, feat.geometry.coordinates, width, height);
      } else if (feat.geometry.type === 'MultiPolygon') {
        for (const poly of feat.geometry.coordinates) {
          drawPolygonCoords(ctx, poly, width, height);
        }
      }
      ctx.fillStyle = fillHex;
      ctx.fill('evenodd');
    }
  } else {
    const landGrad = ctx.createLinearGradient(0, 0, 0, height);
    landGrad.addColorStop(0.0, '#dceaf7'); // High Arctic ice
    landGrad.addColorStop(0.13, '#3b6e61'); // Boreal
    landGrad.addColorStop(0.28, '#2d6a4f'); // Temperate north
    landGrad.addColorStop(0.39, '#6a7846'); // Subtropical / arid belt
    landGrad.addColorStop(0.5, '#256c4c'); // Equatorial forest
    landGrad.addColorStop(0.64, '#5a7448'); // Southern savanna
    landGrad.addColorStop(0.84, '#366858'); // Temperate south
    landGrad.addColorStop(0.9, '#e2eef8'); // Antarctic ice sheet
    landGrad.addColorStop(1.0, '#eef5fc');

    ctx.beginPath();
    for (const feat of countriesGeo.features) {
      if (!feat.geometry) continue;
      if (feat.geometry.type === 'Polygon') {
        drawPolygonCoords(ctx, feat.geometry.coordinates, width, height);
      } else if (feat.geometry.type === 'MultiPolygon') {
        for (const poly of feat.geometry.coordinates) {
          drawPolygonCoords(ctx, poly, width, height);
        }
      }
    }
    ctx.fillStyle = landGrad;
    ctx.fill('evenodd');
  }

  // 3. Toggleable Political Country Borders (strictly separated from coastline contours)
  if (borders) {
    const bordersGeo = mesh(topology, topology.objects.countries, (a, b) => a !== b);
    ctx.beginPath();
    if (bordersGeo.type === 'MultiLineString') {
      for (const line of bordersGeo.coordinates) {
        drawProjectedRing(ctx, line, width, height);
      }
    }
    ctx.strokeStyle =
      mapStyle === 'population' ? 'rgba(15, 23, 42, 0.72)' : 'rgba(186, 230, 253, 0.34)';
    ctx.lineWidth = Math.max(0.85, width / 1700);
    ctx.stroke();
  }

  // 4. Outer coastline contour (land-water edge only, never internal country boundaries)
  const coastlinesGeo = mesh(topology, topology.objects.countries, (a, b) => a === b);
  ctx.beginPath();
  if (coastlinesGeo.type === 'MultiLineString') {
    for (const line of coastlinesGeo.coordinates) {
      drawProjectedRing(ctx, line, width, height);
    }
  }
  ctx.strokeStyle =
    mapStyle === 'population' ? 'rgba(148, 163, 184, 0.35)' : 'rgba(125, 211, 252, 0.42)';
  ctx.lineWidth = Math.max(0.9, width / 1700);
  ctx.stroke();

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = maxAnisotropy;
  albedoMap.needsUpdate = true;
  return albedoMap;
}

export function createEarthRoughnessTexture(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): THREE.CanvasTexture {
  const width = isSoftwareGl ? 512 : 1024;
  const height = isSoftwareGl ? 256 : 512;

  const topology = worldAtlas as unknown as Topology<{
    countries: GeometryCollection;
  }>;
  const countriesGeo = feature(topology, topology.objects.countries);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#9e9e9e'; // ~0.62 ocean roughness
  rCtx.fillRect(0, 0, roughCanvas.width, roughCanvas.height);

  rCtx.beginPath();
  for (const feat of countriesGeo.features) {
    if (!feat.geometry) continue;
    if (feat.geometry.type === 'Polygon') {
      drawPolygonCoords(rCtx, feat.geometry.coordinates, roughCanvas.width, roughCanvas.height);
    } else if (feat.geometry.type === 'MultiPolygon') {
      for (const poly of feat.geometry.coordinates) {
        drawPolygonCoords(rCtx, poly, roughCanvas.width, roughCanvas.height);
      }
    }
  }
  rCtx.fillStyle = '#d9d9d9'; // ~0.85 land matte roughness
  rCtx.fill();

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.needsUpdate = true;
  return roughnessMap;
}

export function createEarthTextures(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  options: EarthAlbedoOptions = { mapStyle: 'classic', borders: true },
): EarthTextureSet {
  return {
    albedoMap: createEarthAlbedoTexture(maxAnisotropy, isSoftwareGl, options),
    roughnessMap: createEarthRoughnessTexture(maxAnisotropy, isSoftwareGl),
  };
}
