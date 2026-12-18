import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import worldAtlas from 'world-atlas/countries-110m.json';
import { shouldShowOnFlagLayer } from '../data/flagMetadata';
import { GEO_INDEX_MAP } from '../data/geoIndex';
import { POPULATION_MAP } from '../data/population';
import { DEFAULT_GLOBE_LAYERS } from '../hooks/useGlobeLayers';
import { CityRecord } from '../types/content';
import { Place } from '../types/earthquest';
import { GlobeLayersState } from '../types/layers';
import { createEarthAlbedoTexture, createEarthRoughnessTexture } from '../utils/earthTextures';
import { latLngToVector3 } from '../utils/geoMath';
import {
  CameraFlightSnapshot,
  CameraFlyRequest,
  CameraPose,
  CameraViewMode,
  computeTargetCameraDistance,
  createCameraFlightSnapshot,
  DEFAULT_FULL_VIEW_TARGET,
  GlobeCameraBounds,
  GlobeCameraController,
  sampleCameraFlightPosition,
} from '../utils/globeCameraController';
import {
  getZoomLabelBudget,
  resolveScreenLabels,
  ScreenLabelCandidate,
} from '../utils/labelCollision';
import {
  buildReservedGlobeRects,
  isSurfacePointHorizonVisible,
  projectWorldPointToCssPixels,
} from '../utils/labelProjection';
import { renderProjectedLabelsCanvas } from '../utils/layerRenderer';
import { filterPlacesByLayer, PLACE_MAP } from '../utils/placeRegistry';

export interface GlobeFocusTarget {
  lat: number;
  lng: number;
  label?: string;
  view?: CameraViewMode;
  durationMs?: number;
  markerMode?: 'beacon' | 'mountain';
  nonce: number;
}

interface GlobeCanvasProps {
  places: Place[];
  cities?: CityRecord[];
  selectedPlaceId: string | null;
  selectedCityId?: string | null;
  highlightedCountryId?: string | null;
  learnedIds: string[];
  weakIds?: string[];
  layers?: GlobeLayersState;
  suppressQuizLabels?: boolean;
  focusTarget: GlobeFocusTarget | null;
  onSelectPlace: (place: Place) => void;
  onSelectCity?: (city: CityRecord) => void;
  onCameraInterrupt?: () => void;
  onResetView?: () => void;
  onFlightError?: (message: string) => void;
  onWebglStatusChange?: (available: boolean) => void;
  autoRotateEnabled?: boolean;
  pauseCameraFlight?: boolean;
  controllerRef?: MutableRefObject<GlobeCameraController | null>;
}

const GLOBE_RADIUS = 1.58;
const CAMERA_FOV = 42;
const MIN_CAMERA_DIST = 2.65;
const MAX_CAMERA_DIST = 8.4;

const _origin = { x: 0, y: 0, z: 0 };
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function buildCountryBorderLineGeometry(countryNumericId: string, radius: number): THREE.BufferGeometry | null {
  try {
    const topology = worldAtlas as unknown as Topology<{
      countries: GeometryCollection;
    }>;
    const countriesGeo = feature(topology, topology.objects.countries);
    const match = countriesGeo.features.find(
      (f) => String(f.id) === countryNumericId,
    );
    if (!match || !match.geometry) return null;

    const vertices: number[] = [];
    const pushRing = (ring: number[][]) => {
      for (let i = 0; i < ring.length - 1; i++) {
        const [lngA, latA] = ring[i];
        const [lngB, latB] = ring[i + 1];
        if (Math.abs(lngB - lngA) > 180) continue;
        const a = latLngToVector3(latA, lngA, radius);
        const b = latLngToVector3(latB, lngB, radius);
        vertices.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    };

    if (match.geometry.type === 'Polygon') {
      for (const ring of match.geometry.coordinates) {
        pushRing(ring);
      }
    } else if (match.geometry.type === 'MultiPolygon') {
      for (const poly of match.geometry.coordinates) {
        for (const ring of poly) {
          pushRing(ring);
        }
      }
    }

    if (vertices.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    return geo;
  } catch {
    return null;
  }
}

interface ActiveFlightState {
  snapshot: CameraFlightSnapshot;
  startTimeMs: number;
  onComplete?: () => void;
}

function computePlaceLabelPriority(place: Place, isSelected: boolean, isLearned: boolean, isWeak: boolean): number {
  if (isSelected) return 1000;
  const pop = POPULATION_MAP.get(place.id)?.value ?? 0;
  let base = 110;
  if (pop >= 100_000_000) base = 430;
  else if (pop >= 40_000_000) base = 370;
  else if (pop >= 10_000_000) base = 300;
  else if (pop >= 1_000_000) base = 225;
  else if (place.id === 'antarctica') base = 345;
  else if (place.difficulty === 'easy') base = 265;

  if (place.status === 'Recognized') base += 30;
  if (isWeak) base += 35;
  if (isLearned) base += 10;
  return base;
}

export function GlobeCanvas({
  places,
  cities = [],
  selectedPlaceId,
  selectedCityId = null,
  highlightedCountryId = null,
  learnedIds,
  weakIds = [],
  layers = DEFAULT_GLOBE_LAYERS,
  suppressQuizLabels = false,
  focusTarget,
  onSelectPlace,
  onSelectCity,
  onCameraInterrupt,
  onResetView,
  onFlightError,
  onWebglStatusChange,
  autoRotateEnabled = true,
  pauseCameraFlight = false,
  controllerRef,
}: GlobeCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelCanvasRef = useRef<HTMLCanvasElement>(null);
  const [webglError, setWebglError] = useState(false);

  const placesRef = useRef(places);
  placesRef.current = places;

  const citiesRef = useRef(cities);
  citiesRef.current = cities;

  const visiblePlacesRef = useRef<Place[]>(places);
  const visibleCitiesRef = useRef<CityRecord[]>(cities);

  const onSelectPlaceRef = useRef(onSelectPlace);
  onSelectPlaceRef.current = onSelectPlace;

  const onSelectCityRef = useRef(onSelectCity);
  onSelectCityRef.current = onSelectCity;

  const onCameraInterruptRef = useRef(onCameraInterrupt);
  onCameraInterruptRef.current = onCameraInterrupt;

  const onResetViewRef = useRef(onResetView);
  onResetViewRef.current = onResetView;

  const onFlightErrorRef = useRef(onFlightError);
  onFlightErrorRef.current = onFlightError;

  const onWebglStatusChangeRef = useRef(onWebglStatusChange);
  onWebglStatusChangeRef.current = onWebglStatusChange;

  const selectedIdRef = useRef(selectedPlaceId);
  selectedIdRef.current = selectedPlaceId;

  const selectedCityIdRef = useRef(selectedCityId);
  selectedCityIdRef.current = selectedCityId;

  const highlightedIdRef = useRef(highlightedCountryId);
  highlightedIdRef.current = highlightedCountryId;

  const learnedIdsRef = useRef(learnedIds);
  learnedIdsRef.current = learnedIds;

  const weakIdsRef = useRef(weakIds);
  weakIdsRef.current = weakIds;

  const layersRef = useRef(layers);
  layersRef.current = layers;

  const suppressQuizLabelsRef = useRef(suppressQuizLabels);
  suppressQuizLabelsRef.current = suppressQuizLabels;

  const autoRotateRef = useRef(autoRotateEnabled);
  autoRotateRef.current = autoRotateEnabled;

  const pauseFlightRef = useRef(pauseCameraFlight);
  pauseFlightRef.current = pauseCameraFlight;

  const updateMarkersRef = useRef<(() => void) | null>(null);
  const updateCitiesRef = useRef<(() => void) | null>(null);
  const updateHighlightRef = useRef<(() => void) | null>(null);
  const updateTextureRef = useRef<(() => void) | null>(null);
  const updateLabelsRef = useRef<((force?: boolean) => void) | null>(null);
  const zoomByRef = useRef<((factor: number) => void) | null>(null);
  const localControllerRef = useRef<GlobeCameraController | null>(null);
  const cancelFlightFnRef = useRef<(() => void) | null>(null);
  const lastTextureKeyRef = useRef<string>(`${layers.mapStyle}:${layers.borders ? '1' : '0'}`);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
        preserveDrawingBuffer: isSoftwareGl,
      });
    } catch {
      setWebglError(true);
      onWebglStatusChangeRef.current?.(false);
      return;
    }

    onWebglStatusChangeRef.current?.(true);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer.setSize(width, height);
    // Cap pixel ratio cleanly on mobile/high-DPI screens
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x050814, 1);

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050814);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, width / height, 0.1, 100);
    const getBounds = (): GlobeCameraBounds => ({
      globeRadius: GLOBE_RADIUS,
      fovDeg: CAMERA_FOV,
      aspect: camera.aspect || width / Math.max(1, height),
      minDistance: MIN_CAMERA_DIST,
      maxDistance: MAX_CAMERA_DIST,
    });

    const initialDist = computeTargetCameraDistance('full', getBounds());
    const initPos = latLngToVector3(
      DEFAULT_FULL_VIEW_TARGET.lat,
      DEFAULT_FULL_VIEW_TARGET.lng,
      initialDist,
    );
    camera.position.set(initPos.x, initPos.y, initPos.z);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };
    controls.minDistance = MIN_CAMERA_DIST;
    controls.maxDistance = MAX_CAMERA_DIST;
    controls.rotateSpeed = 0.65;
    controls.zoomSpeed = 0.85;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.autoRotate = !isSoftwareGl && !prefersReducedMotion() && autoRotateRef.current;
    controls.autoRotateSpeed = 0.4;

    // 3-Point Space Lighting
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x0b132b, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    keyLight.position.set(8, 5, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-7, -3, -6);
    scene.add(rimLight);

    // Starfield Background
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 22 + Math.random() * 28;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = 0.72 + Math.random() * 0.28;
      starColors[i * 3] = tint;
      starColors[i * 3 + 1] = tint + (Math.random() > 0.7 ? 0.05 : 0);
      starColors[i * 3 + 2] = Math.min(1, tint + 0.14);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.11,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const globeGroup = new THREE.Group();
    scene.add(globeGroup);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    let currentAlbedoMap = createEarthAlbedoTexture(maxAnisotropy, isSoftwareGl, {
      mapStyle: layersRef.current.mapStyle,
      borders: layersRef.current.borders,
    });
    const roughnessMap = createEarthRoughnessTexture(maxAnisotropy, isSoftwareGl);

    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
    const earthMat = new THREE.MeshStandardMaterial({
      map: currentAlbedoMap,
      roughnessMap,
      roughness: 1,
      metalness: 0.04,
      envMapIntensity: 0.18,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    globeGroup.add(earthMesh);

    // Atmospheric Fresnel Glow Shell
    const atmosGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.055, 48, 32);
    const atmosMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        glowColor: { value: new THREE.Color(0x38bdf8) },
      },
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        uniform vec3 glowColor;
        void main() {
          float intensity = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(glowColor, clamp(intensity, 0.0, 0.65));
        }
      `,
    });
    const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
    globeGroup.add(atmosMesh);

    // Subtle Celestial Orbital Ring
    const orbitRingGeo = new THREE.TorusGeometry(GLOBE_RADIUS * 1.18, 0.0045, 8, 128);
    const orbitRingMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.4,
      transparent: true,
      opacity: 0.28,
      roughness: 0.3,
      metalness: 0.8,
    });
    const orbitRing = new THREE.Mesh(orbitRingGeo, orbitRingMat);
    orbitRing.rotation.x = Math.PI / 2 - 0.32;
    orbitRing.rotation.y = 0.2;
    globeGroup.add(orbitRing);

    // V3: Lightweight Pakistan border highlight mesh
    const pakistanBorderGeo = buildCountryBorderLineGeometry('586', GLOBE_RADIUS + 0.01);
    const pakistanBorderMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.95,
    });
    const pakistanBorderMesh = pakistanBorderGeo
      ? new THREE.LineSegments(pakistanBorderGeo, pakistanBorderMat)
      : null;
    if (pakistanBorderMesh) {
      pakistanBorderMesh.visible = highlightedIdRef.current === 'pakistan';
      globeGroup.add(pakistanBorderMesh);
    }

    // Instanced Country / Place Markers (Layer 1 for raycasting)
    const maxMarkers = 256;
    const markerGeo = new THREE.SphereGeometry(0.019, 12, 10);
    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.05,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const markersInstanced = new THREE.InstancedMesh(markerGeo, markerMat, maxMarkers);
    markersInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    markersInstanced.layers.enable(1);
    markersInstanced.frustumCulled = false;
    globeGroup.add(markersInstanced);

    // V4: Independent bounded InstancedMesh for Starter Cities Layer
    const maxCities = 64;
    const cityGeo = new THREE.SphereGeometry(0.014, 10, 8);
    const cityMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.68,
      metalness: 0.05,
      envMapIntensity: 0.05,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const citiesInstanced = new THREE.InstancedMesh(cityGeo, cityMat, maxCities);
    citiesInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    citiesInstanced.layers.enable(1);
    citiesInstanced.frustumCulled = false;
    citiesInstanced.visible = false;
    globeGroup.add(citiesInstanced);

    // 3-Part Selected / Focus Beacon Group
    const beaconGroup = new THREE.Group();
    beaconGroup.visible = false;
    const beaconStemGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8);
    const beaconStemMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });
    const beaconStem = new THREE.Mesh(beaconStemGeo, beaconStemMat);
    beaconStem.position.y = 0.08;

    const beaconOrbGeo = new THREE.SphereGeometry(0.036, 14, 12);
    const beaconOrbMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    });
    const beaconOrb = new THREE.Mesh(beaconOrbGeo, beaconOrbMat);
    beaconOrb.position.y = 0.17;

    const beaconRingGeo = new THREE.RingGeometry(0.042, 0.068, 24);
    const beaconRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const beaconRing = new THREE.Mesh(beaconRingGeo, beaconRingMat);
    beaconRing.rotation.x = -Math.PI / 2;
    beaconRing.position.y = 0.015;

    beaconGroup.add(beaconStem, beaconOrb, beaconRing);
    globeGroup.add(beaconGroup);

    // V3: Lightweight Mountain Summit Marker (used for K2)
    const mountainMarkerGroup = new THREE.Group();
    mountainMarkerGroup.visible = false;
    const peakBaseGeo = new THREE.ConeGeometry(0.055, 0.15, 4);
    const peakBaseMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.85,
      metalness: 0.08,
    });
    const peakBase = new THREE.Mesh(peakBaseGeo, peakBaseMat);
    peakBase.position.y = 0.075;

    const peakSnowGeo = new THREE.ConeGeometry(0.025, 0.065, 4);
    const peakSnowMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    const peakSnow = new THREE.Mesh(peakSnowGeo, peakSnowMat);
    peakSnow.position.y = 0.125;

    const peakRingGeo = new THREE.RingGeometry(0.058, 0.082, 24);
    const peakRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const peakRing = new THREE.Mesh(peakRingGeo, peakRingMat);
    peakRing.rotation.x = -Math.PI / 2;
    peakRing.position.y = 0.012;

    mountainMarkerGroup.add(peakBase, peakSnow, peakRing);
    globeGroup.add(mountainMarkerGroup);

    const placeSurfaceMarker = (
      lat: number,
      lng: number,
      mode: 'beacon' | 'mountain',
    ) => {
      const bPos = latLngToVector3(lat, lng, GLOBE_RADIUS);
      _vec3A.set(bPos.x, bPos.y, bPos.z);
      _vec3B.copy(_vec3A).normalize();

      if (mode === 'mountain') {
        beaconGroup.visible = false;
        mountainMarkerGroup.position.copy(_vec3A);
        mountainMarkerGroup.quaternion.setFromUnitVectors(_upAxis, _vec3B);
        mountainMarkerGroup.visible = true;
      } else {
        mountainMarkerGroup.visible = false;
        beaconGroup.position.copy(_vec3A);
        beaconGroup.quaternion.setFromUnitVectors(_upAxis, _vec3B);
        beaconGroup.visible = true;
      }
    };

    let lastMarkerZoomDist = camera.position.length();

    const getMarkerZoomScale = () => {
      const camDist = camera.position.length();
      return THREE.MathUtils.clamp((camDist - 1.65) / 3.85, 0.42, 1.0);
    };

    const syncMarkers = () => {
      const learnedSet = new Set(learnedIdsRef.current);
      const weakSet = new Set(weakIdsRef.current);
      const activeLayers = layersRef.current;
      const filteredPlaces = filterPlacesByLayer(
        placesRef.current,
        activeLayers.continent,
        activeLayers.learningFilter,
        learnedSet,
        weakSet,
      );
      visiblePlacesRef.current = filteredPlaces;

      const camDist = camera.position.length();
      lastMarkerZoomDist = camDist;
      const zoomScale = getMarkerZoomScale();
      const hasOverlayLayers = activeLayers.countryNames || activeLayers.flags || activeLayers.cities;
      const layerDampen = hasOverlayLayers && camDist < 4.9 ? 0.78 : 1.0;

      const selectedId = selectedIdRef.current;
      const highlightedId = highlightedIdRef.current;
      const count = Math.min(filteredPlaces.length, maxMarkers);
      markersInstanced.count = count;

      let selectedPlace: Place | null = null;

      for (let i = 0; i < count; i++) {
        const p = filteredPlaces[i];
        const pos = latLngToVector3(p.lat, p.lng, GLOBE_RADIUS + 0.008);
        const isSelected = p.id === selectedId || p.id === highlightedId;
        if (p.id === selectedId) selectedPlace = p;

        const isLearned = learnedSet.has(p.id);
        const isWeak = weakSet.has(p.id);
        const isHidden = p.status !== 'Recognized';

        const baseScale = isSelected ? 1.38 : isWeak ? 1.1 : isHidden ? 1.04 : 0.92;
        const scaleFactor = baseScale * zoomScale * (isSelected ? 1.0 : layerDampen);
        _vec3A.set(pos.x, pos.y, pos.z);
        _quat.identity();
        _scale.set(scaleFactor, scaleFactor, scaleFactor);
        _mat4.compose(_vec3A, _quat, _scale);
        markersInstanced.setMatrixAt(i, _mat4);

        if (isSelected) {
          _color.setHex(0xf59e0b);
        } else if (isWeak) {
          _color.setHex(0xd97706);
        } else if (isLearned) {
          _color.setHex(0x10b981);
        } else if (isHidden) {
          _color.setHex(0x6366f1);
        } else {
          _color.setHex(0x0284c7);
        }
        markersInstanced.setColorAt(i, _color);
      }

      markersInstanced.instanceMatrix.needsUpdate = true;
      if (markersInstanced.instanceColor) {
        markersInstanced.instanceColor.needsUpdate = true;
      }

      if (selectedPlace && !selectedCityIdRef.current) {
        placeSurfaceMarker(selectedPlace.lat, selectedPlace.lng, 'beacon');
      } else if (!highlightedId && !selectedCityIdRef.current) {
        beaconGroup.visible = false;
        mountainMarkerGroup.visible = false;
      }
    };

    const syncCities = () => {
      const activeLayers = layersRef.current;
      if (!activeLayers.cities || suppressQuizLabelsRef.current) {
        citiesInstanced.visible = false;
        citiesInstanced.count = 0;
        visibleCitiesRef.current = [];
        return;
      }

      const learnedSet = new Set(learnedIdsRef.current);
      const weakSet = new Set(weakIdsRef.current);
      const filteredCities = citiesRef.current.filter((city) => {
        const parent = PLACE_MAP.get(city.placeId);
        if (!parent) return false;
        return filterPlacesByLayer(
          [parent],
          activeLayers.continent,
          activeLayers.learningFilter,
          learnedSet,
          weakSet,
        ).length > 0;
      });

      const count = Math.min(filteredCities.length, maxCities);
      visibleCitiesRef.current = filteredCities.slice(0, count);
      citiesInstanced.visible = count > 0;
      citiesInstanced.count = count;

      const zoomScale = getMarkerZoomScale();
      const selectedCityIdVal = selectedCityIdRef.current;
      let selectedCityObj: CityRecord | null = null;

      for (let i = 0; i < count; i++) {
        const city = filteredCities[i];
        const isSelected = city.id === selectedCityIdVal;
        if (isSelected) selectedCityObj = city;
        const pos = latLngToVector3(city.lat, city.lng, GLOBE_RADIUS + 0.011);
        const baseScale = isSelected ? 1.4 : city.importance >= 95 ? 1.08 : 0.92;
        const s = baseScale * zoomScale;
        _vec3A.set(pos.x, pos.y, pos.z);
        _quat.identity();
        _scale.set(s, s, s);
        _mat4.compose(_vec3A, _quat, _scale);
        citiesInstanced.setMatrixAt(i, _mat4);

        _color.setHex(isSelected ? 0xfbbf24 : 0x059669);
        citiesInstanced.setColorAt(i, _color);
      }

      citiesInstanced.instanceMatrix.needsUpdate = true;
      if (citiesInstanced.instanceColor) {
        citiesInstanced.instanceColor.needsUpdate = true;
      }

      if (selectedCityObj) {
        placeSurfaceMarker(selectedCityObj.lat, selectedCityObj.lng, 'beacon');
      }
    };

    const syncMarkersForZoomIfNeeded = () => {
      const dist = camera.position.length();
      if (Math.abs(dist - lastMarkerZoomDist) > 0.14) {
        syncMarkers();
        syncCities();
      }
    };

    const syncHighlight = () => {
      if (pakistanBorderMesh) {
        pakistanBorderMesh.visible = highlightedIdRef.current === 'pakistan';
      }
    };

    // Synchronized 2D Canvas Overlay for Country Names, Flags, and Cities
    let labelSettleTimer: number | null = null;
    let prevAcceptedLabelIds = new Set<string>();
    const lastLabelCamPos = new THREE.Vector3(NaN, NaN, NaN);

    const drawLabelsOverlay = () => {
      const labelCanvas = labelCanvasRef.current;
      if (!labelCanvas) return;
      const ctx = labelCanvas.getContext('2d');
      if (!ctx) return;

      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      if (w <= 0 || h <= 0) return;

      const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(w * dpr);
      const targetH = Math.round(h * dpr);
      if (labelCanvas.width !== targetW || labelCanvas.height !== targetH) {
        labelCanvas.width = targetW;
        labelCanvas.height = targetH;
      }

      lastLabelCamPos.copy(camera.position);

      if (suppressQuizLabelsRef.current) {
        labelCanvas.width = targetW;
        labelCanvas.height = targetH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        prevAcceptedLabelIds.clear();
        return;
      }

      const { countryNames, flags, cities: showCities } = layersRef.current;
      if (!countryNames && !flags && !showCities) {
        labelCanvas.width = targetW;
        labelCanvas.height = targetH;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        prevAcceptedLabelIds.clear();
        return;
      }

      camera.updateMatrixWorld();
      const camDist = camera.position.length();
      const sphereTan = GLOBE_RADIUS / Math.sqrt(Math.max(0.04, camDist * camDist - GLOBE_RADIUS * GLOBE_RADIUS));
      const fovTan = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
      const globeScreenRadius = (sphereTan / fovTan) * (h * 0.5);
      const budget = getZoomLabelBudget(camDist, w, h);
      const isDesktopLayout =
        typeof window !== 'undefined' ? window.innerWidth >= 1024 : w >= 1024;
      const reservedRects = buildReservedGlobeRects(w, h, isDesktopLayout);

      const candidates: ScreenLabelCandidate[] = [];
      const learnedSet = new Set(learnedIdsRef.current);
      const weakSet = new Set(weakIdsRef.current);
      const selectedPlaceVal = selectedIdRef.current;
      const selectedCityVal = selectedCityIdRef.current;

      if (countryNames || flags) {
        for (const place of visiblePlacesRef.current) {
          const allowFlag = flags && shouldShowOnFlagLayer(place.id);
          if (!countryNames && !allowFlag) continue;

          const geoEntry = GEO_INDEX_MAP.get(place.id);
          const anchorLat = geoEntry?.labelAnchor.lat ?? place.lat;
          const anchorLng = geoEntry?.labelAnchor.lng ?? place.lng;
          const worldPt = latLngToVector3(anchorLat, anchorLng, GLOBE_RADIUS + 0.015);

          if (
            !isSurfacePointHorizonVisible({
              worldPoint: worldPt,
              globeCenter: _origin,
              cameraPosition: camera.position,
              effectiveRadius: GLOBE_RADIUS,
              horizonMargin: 0.1,
            })
          ) {
            continue;
          }

          const projected = projectWorldPointToCssPixels(worldPt, camera, w, h);
          if (!projected.inViewport) continue;

          const isSelected = place.id === selectedPlaceVal;
          const offset = geoEntry?.smallIslandOffset;
          const labelX = projected.x + (offset ? offset.dx : 0);
          const labelY = projected.y + (offset ? offset.dy : 0);
          const kind: ScreenLabelCandidate['kind'] =
            countryNames && allowFlag
              ? 'combined'
              : countryNames
                ? 'country-name'
                : 'flag';

          ctx.font = isSelected
            ? '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif'
            : '500 11.5px ui-sans-serif, system-ui, -apple-system, sans-serif';

          const displayText =
            kind === 'combined'
              ? `${place.flag} ${place.name}`
              : kind === 'country-name'
                ? place.name
                : place.flag;
          const boxWidth =
            kind === 'flag' ? 24 : Math.ceil(ctx.measureText(displayText).width + 14);
          const boxHeight = 20;

          if (!isSelected && camDist > 3.9) {
            const outerDx = Math.abs(labelX - w * 0.5) + boxWidth * 0.42;
            const outerDy = Math.abs(labelY - h * 0.5) + boxHeight * 0.35;
            if (Math.hypot(outerDx, outerDy) > globeScreenRadius * 0.97) {
              continue;
            }
          }

          candidates.push({
            id: `place:${place.id}:${kind}`,
            kind,
            text: place.name,
            flag: allowFlag ? place.flag : undefined,
            x: labelX,
            y: labelY,
            anchorX: projected.x,
            anchorY: projected.y,
            boxWidth,
            boxHeight,
            priority: computePlaceLabelPriority(
              place,
              isSelected,
              learnedSet.has(place.id),
              weakSet.has(place.id),
            ),
            selected: isSelected,
            isIslandLeader: Boolean(offset),
          });
        }
      }

      if (showCities) {
        for (const city of visibleCitiesRef.current) {
          const worldPt = latLngToVector3(city.lat, city.lng, GLOBE_RADIUS + 0.015);
          if (
            !isSurfacePointHorizonVisible({
              worldPoint: worldPt,
              globeCenter: _origin,
              cameraPosition: camera.position,
              effectiveRadius: GLOBE_RADIUS,
              horizonMargin: 0.1,
            })
          ) {
            continue;
          }
          const projected = projectWorldPointToCssPixels(worldPt, camera, w, h);
          if (!projected.inViewport) continue;

          const isSelected = city.id === selectedCityVal;
          ctx.font = isSelected
            ? '600 12px ui-sans-serif, system-ui, -apple-system, sans-serif'
            : '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
          const boxWidth = Math.ceil(ctx.measureText(`• ${city.name}`).width + 14);

          candidates.push({
            id: `city:${city.id}`,
            kind: 'city',
            text: city.name,
            x: projected.x,
            y: projected.y - 12,
            anchorX: projected.x,
            anchorY: projected.y,
            boxWidth,
            boxHeight: 18,
            priority: isSelected ? 1100 : 480 + city.importance,
            selected: isSelected,
            cityImportance: city.importance,
          });
        }
      }

      const accepted = resolveScreenLabels(
        candidates,
        budget,
        reservedRects,
        w,
        h,
        prevAcceptedLabelIds,
        16,
      );
      prevAcceptedLabelIds = new Set(accepted.map((l) => l.id));
      renderProjectedLabelsCanvas(ctx, w, h, dpr, accepted);
    };

    const scheduleLabelDraw = (force = false) => {
      const moved =
        !Number.isFinite(lastLabelCamPos.x) ||
        camera.position.distanceToSquared(lastLabelCamPos) > 1e-6;
      if (force || moved) {
        drawLabelsOverlay();
      }
      if (labelSettleTimer !== null) {
        window.clearTimeout(labelSettleTimer);
      }
      labelSettleTimer = window.setTimeout(() => {
        labelSettleTimer = null;
        if (!disposed) {
          drawLabelsOverlay();
        }
      }, 90);
    };

    syncMarkers();
    syncCities();
    syncHighlight();

    // Reusable Spherical Camera Flight State
    let activeFlight: ActiveFlightState | null = null;
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    const savedDampingEnabled = !isSoftwareGl;

    const cancelFlight = () => {
      if (activeFlight) {
        activeFlight = null;
        controls.enableDamping = savedDampingEnabled;
      }
    };
    cancelFlightFnRef.current = cancelFlight;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 65);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 65);
      }
    }

    function applyFlightStep() {
      if (!activeFlight || pauseFlightRef.current) return;
      const elapsed = performance.now() - activeFlight.startTimeMs;
      const sample = sampleCameraFlightPosition(activeFlight.snapshot, elapsed, GLOBE_RADIUS);
      camera.position.set(sample.position.x, sample.position.y, sample.position.z);
      camera.lookAt(0, 0, 0);

      if (sample.done) {
        const cb = activeFlight.onComplete;
        activeFlight = null;
        controls.enableDamping = savedDampingEnabled;
        controls.update();
        scheduleLabelDraw(true);
        cb?.();
      }
    }

    function requestRender() {
      if (disposed) return;
      if (!isSoftwareGl) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        applyFlightStep();
        controls.update();
        syncMarkersForZoomIfNeeded();
        renderer.render(scene, camera);
        scheduleLabelDraw();
        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || (activeFlight && !pauseFlightRef.current))) {
            requestRender();
          }
        };
        afterDraw(done);
      });
    }

    const flyToLocation = (req: CameraFlyRequest): boolean => {
      const snapshot = createCameraFlightSnapshot(
        camera.position,
        req,
        getBounds(),
        prefersReducedMotion(),
      );

      if (!snapshot) {
        onFlightErrorRef.current?.('This place does not have valid globe coordinates.');
        return false;
      }

      // Replace any active flight immediately (zero overlapping flights)
      activeFlight = {
        snapshot,
        startTimeMs: performance.now(),
        onComplete: req.onComplete,
      };
      // Prevent OrbitControls damping from fighting scripted movement
      controls.enableDamping = false;
      controls.autoRotate = false;

      if (snapshot.durationMs <= 0) {
        applyFlightStep();
      }

      requestRender();
      scheduleLabelDraw(true);
      return true;
    };

    const resetGlobeView = () => {
      selectedIdRef.current = null;
      selectedCityIdRef.current = null;
      beaconGroup.visible = false;
      mountainMarkerGroup.visible = false;
      flyToLocation({
        lat: DEFAULT_FULL_VIEW_TARGET.lat,
        lng: DEFAULT_FULL_VIEW_TARGET.lng,
        view: 'full',
        durationMs: 1200,
      });
    };

    const getCameraPose = (): CameraPose => ({
      position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
    });

    const restoreCameraPose = (pose: CameraPose) => {
      cancelFlight();
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      controls.target.set(pose.target.x, pose.target.y, pose.target.z);
      camera.lookAt(controls.target);
      controls.update();
      requestRender();
      scheduleLabelDraw(true);
    };

    const cameraController: GlobeCameraController = {
      flyToLocation,
      cancelFlight,
      resetGlobeView,
      getCameraPose,
      restoreCameraPose,
    };
    localControllerRef.current = cameraController;
    if (controllerRef) {
      controllerRef.current = cameraController;
    }

    updateMarkersRef.current = () => {
      syncMarkers();
      requestRender();
      scheduleLabelDraw(true);
    };
    updateCitiesRef.current = () => {
      syncCities();
      requestRender();
      scheduleLabelDraw(true);
    };
    updateHighlightRef.current = () => {
      syncHighlight();
      requestRender();
    };
    updateTextureRef.current = () => {
      const nextMap = createEarthAlbedoTexture(maxAnisotropy, isSoftwareGl, {
        mapStyle: layersRef.current.mapStyle,
        borders: layersRef.current.borders,
      });
      const oldMap = currentAlbedoMap;
      currentAlbedoMap = nextMap;
      earthMat.map = nextMap;
      earthMat.needsUpdate = true;
      oldMap.dispose();
      requestRender();
    };
    updateLabelsRef.current = (force = true) => {
      scheduleLabelDraw(force);
    };
    zoomByRef.current = (factor: number) => {
      const wasFlying = activeFlight !== null;
      cancelFlight();
      if (wasFlying || highlightedIdRef.current) {
        onCameraInterruptRef.current?.();
      }
      const dist = camera.position.length();
      const nextDist = THREE.MathUtils.clamp(dist * factor, controls.minDistance, controls.maxDistance);
      camera.position.normalize().multiplyScalar(nextDist);
      camera.lookAt(0, 0, 0);
      controls.update();
      syncMarkersForZoomIfNeeded();
      requestRender();
      scheduleLabelDraw(true);
    };

    controls.addEventListener('start', () => {
      const wasFlying = activeFlight !== null;
      cancelFlight();
      if (wasFlying || highlightedIdRef.current) {
        onCameraInterruptRef.current?.();
      }
    });
    controls.addEventListener('change', () => {
      syncMarkersForZoomIfNeeded();
      if (isSoftwareGl) requestRender();
      else scheduleLabelDraw(false);
    });
    controls.addEventListener('end', () => {
      syncMarkersForZoomIfNeeded();
      scheduleLabelDraw(true);
    });

    // GPU Continuous Loop (pauses cleanly when document.hidden is true)
    let gpuLoopActive = false;
    function tick() {
      if (disposed || document.hidden) {
        gpuLoopActive = false;
        return;
      }

      if (activeFlight && !pauseFlightRef.current) {
        controls.autoRotate = false;
        applyFlightStep();
      } else {
        controls.autoRotate =
          autoRotateRef.current &&
          !prefersReducedMotion() &&
          !activeFlight &&
          !selectedIdRef.current &&
          !selectedCityIdRef.current &&
          !highlightedIdRef.current;
      }

      controls.update();
      syncMarkersForZoomIfNeeded();
      renderer.render(scene, camera);
      scheduleLabelDraw(false);
      frameId = requestAnimationFrame(tick);
    }

    const startGpuLoopIfNeeded = () => {
      if (disposed || isSoftwareGl || gpuLoopActive || document.hidden) return;
      gpuLoopActive = true;
      frameId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl) {
      requestRender();
      scheduleLabelDraw(true);
    } else {
      renderer.compile(scene, camera);
      startGpuLoopIfNeeded();
      scheduleLabelDraw(true);
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        gpuLoopActive = false;
        cancelAnimationFrame(frameId);
      } else if (isSoftwareGl) {
        requestRender();
      } else {
        startGpuLoopIfNeeded();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Focus marker placement helper
    const syncMarkerForFocusTarget = (target: GlobeFocusTarget) => {
      if (!Number.isFinite(target.lat) || !Number.isFinite(target.lng)) return;
      if (target.view === 'full') {
        beaconGroup.visible = false;
        mountainMarkerGroup.visible = false;
        return;
      }
      if (target.markerMode === 'mountain') {
        placeSurfaceMarker(target.lat, target.lng, 'mountain');
      } else if (!selectedIdRef.current || target.view === 'city' || target.view === 'landmark') {
        placeSurfaceMarker(target.lat, target.lng, 'beacon');
      }
    };

    const wrappedFocusTarget = (target: GlobeFocusTarget) => {
      syncMarkerForFocusTarget(target);
      flyToLocation({
        lat: target.lat,
        lng: target.lng,
        view: target.view ?? 'country',
        durationMs: target.durationMs,
      });
    };
    focusHandlerRef.current = wrappedFocusTarget;

    // Earth-occluded Raycasting on tap/click (never pick behind-planet pins or empty ocean jumps)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (dist > 10) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const tapX = e.clientX - rect.left;
      const tapY = e.clientY - rect.top;
      pointerNdc.x = (tapX / rect.width) * 2 - 1;
      pointerNdc.y = -(tapY / rect.height) * 2 + 1;

      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointerNdc, camera);

      // Measure Earth depth first so back-of-Earth markers cannot be clicked
      raycaster.layers.set(0);
      const earthHits = raycaster.intersectObject(earthMesh, false);
      const maxValidDist = earthHits.length > 0 ? earthHits[0].distance + 0.04 : Infinity;

      raycaster.layers.set(1);

      const cityHits = citiesInstanced.visible
        ? raycaster
            .intersectObject(citiesInstanced, false)
            .filter((h) => h.distance <= maxValidDist)
        : [];
      const markerHits = raycaster
        .intersectObject(markersInstanced, false)
        .filter((h) => h.distance <= maxValidDist);

      if (cityHits.length > 0 && typeof cityHits[0].instanceId === 'number') {
        const markerCloser = markerHits.length > 0 && markerHits[0].distance + 0.02 < cityHits[0].distance;
        if (!markerCloser) {
          const city = visibleCitiesRef.current[cityHits[0].instanceId];
          if (city && onSelectCityRef.current) {
            onSelectCityRef.current(city);
            return;
          }
        }
      }

      if (markerHits.length > 0 && typeof markerHits[0].instanceId === 'number') {
        const place = visiblePlacesRef.current[markerHits[0].instanceId];
        if (place) {
          onSelectPlaceRef.current(place);
          return;
        }
      }

      // Generous front-hemisphere screen-space touch fallback (28px) for small islands & thumb taps
      if (citiesInstanced.visible) {
        let closestCity: CityRecord | null = null;
        let closestCityPx = 26;
        for (const city of visibleCitiesRef.current) {
          const cv = latLngToVector3(city.lat, city.lng, GLOBE_RADIUS + 0.024);
          if (
            !isSurfacePointHorizonVisible({
              worldPoint: cv,
              globeCenter: _origin,
              cameraPosition: camera.position,
              effectiveRadius: GLOBE_RADIUS,
              horizonMargin: 0.06,
            })
          ) {
            continue;
          }
          _vec3A.set(cv.x, cv.y, cv.z).project(camera);
          const px = (_vec3A.x * 0.5 + 0.5) * rect.width;
          const py = (-_vec3A.y * 0.5 + 0.5) * rect.height;
          const d = Math.hypot(px - tapX, py - tapY);
          if (d < closestCityPx) {
            closestCityPx = d;
            closestCity = city;
          }
        }
        if (closestCity && onSelectCityRef.current) {
          onSelectCityRef.current(closestCity);
          return;
        }
      }

      let closestScreenPlace: Place | null = null;
      let closestPx = 28;
      for (const p of visiblePlacesRef.current) {
        const pv = latLngToVector3(p.lat, p.lng, GLOBE_RADIUS + 0.02);
        if (
          !isSurfacePointHorizonVisible({
            worldPoint: pv,
            globeCenter: _origin,
            cameraPosition: camera.position,
            effectiveRadius: GLOBE_RADIUS,
            horizonMargin: 0.06,
          })
        ) {
          continue;
        }
        _vec3A.set(pv.x, pv.y, pv.z).project(camera);
        const px = (_vec3A.x * 0.5 + 0.5) * rect.width;
        const py = (-_vec3A.y * 0.5 + 0.5) * rect.height;
        const d = Math.hypot(px - tapX, py - tapY);
        if (d < closestPx) {
          closestPx = d;
          closestScreenPlace = p;
        }
      }
      if (closestScreenPlace) {
        onSelectPlaceRef.current(closestScreenPlace);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      cancelFlight();
      setWebglError(true);
      onWebglStatusChangeRef.current?.(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed || !entries.length) return;
      const { width: w, height: h } = entries[0].contentRect;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
      if (isSoftwareGl) requestRender();
      scheduleLabelDraw(true);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      activeFlight = null;
      focusHandlerRef.current = null;
      cancelFlightFnRef.current = null;
      localControllerRef.current = null;
      if (controllerRef) {
        controllerRef.current = null;
      }
      if (labelSettleTimer !== null) {
        window.clearTimeout(labelSettleTimer);
      }
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      earthGeo.dispose();
      earthMat.dispose();
      currentAlbedoMap.dispose();
      roughnessMap.dispose();
      atmosGeo.dispose();
      atmosMat.dispose();
      orbitRingGeo.dispose();
      orbitRingMat.dispose();
      pakistanBorderGeo?.dispose();
      pakistanBorderMat.dispose();
      markerGeo.dispose();
      markerMat.dispose();
      cityGeo.dispose();
      cityMat.dispose();
      beaconStemGeo.dispose();
      beaconStemMat.dispose();
      beaconOrbGeo.dispose();
      beaconOrbMat.dispose();
      beaconRingGeo.dispose();
      beaconRingMat.dispose();
      peakBaseGeo.dispose();
      peakBaseMat.dispose();
      peakSnowGeo.dispose();
      peakSnowMat.dispose();
      peakRingGeo.dispose();
      peakRingMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [controllerRef]);

  const focusHandlerRef = useRef<((target: GlobeFocusTarget) => void) | null>(null);

  useEffect(() => {
    updateMarkersRef.current?.();
    updateCitiesRef.current?.();
  }, [
    places,
    cities,
    selectedPlaceId,
    selectedCityId,
    learnedIds,
    weakIds,
    highlightedCountryId,
    layers.continent,
    layers.learningFilter,
    layers.countryNames,
    layers.flags,
    layers.cities,
    suppressQuizLabels,
  ]);

  useEffect(() => {
    updateHighlightRef.current?.();
  }, [highlightedCountryId]);

  useEffect(() => {
    const nextKey = `${layers.mapStyle}:${layers.borders ? '1' : '0'}`;
    if (lastTextureKeyRef.current !== nextKey) {
      lastTextureKeyRef.current = nextKey;
      updateTextureRef.current?.();
    }
  }, [layers.mapStyle, layers.borders]);

  useEffect(() => {
    const labelLayersOff = !layers.countryNames && !layers.flags && !layers.cities;
    if ((suppressQuizLabels || labelLayersOff) && labelCanvasRef.current) {
      const lc = labelCanvasRef.current;
      const lctx = lc.getContext('2d');
      lc.width = lc.width;
      lctx?.clearRect(0, 0, lc.width, lc.height);
    }
    updateLabelsRef.current?.(true);
  }, [
    layers.countryNames,
    layers.flags,
    layers.cities,
    layers.continent,
    layers.learningFilter,
    suppressQuizLabels,
    selectedPlaceId,
    selectedCityId,
  ]);

  useEffect(() => {
    if (pauseCameraFlight) {
      cancelFlightFnRef.current?.();
    }
  }, [pauseCameraFlight]);

  useEffect(() => {
    if (focusTarget) {
      focusHandlerRef.current?.(focusTarget);
    }
  }, [focusTarget]);

  if (webglError) {
    return (
      <div
        data-testid="globe-fallback"
        className="w-full h-full flex items-center justify-center bg-[#050814] px-4"
      >
        <div className="max-w-xs rounded-3xl bg-gradient-to-br from-sky-900/40 via-slate-900 to-indigo-950 border border-sky-400/30 flex flex-col items-center justify-center text-center p-5">
          <p className="text-sm font-semibold text-sky-200 mb-1">Globe Display Unavailable</p>
          <p className="text-xs text-slate-300 leading-relaxed">
            Interactive 3D globe rendering is unavailable right now. All countries, quizzes, backups, and Pakistan Earth Cinema remain fully usable in text mode.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={mountRef}
        data-testid="earth-globe-canvas"
        aria-label="Interactive 3D Earth Globe"
        className="h-full w-full touch-none select-none cursor-grab active:cursor-grabbing"
      />

      {/* Non-blocking 2D Label Overlay (Country Names, Flags, Starter Cities) */}
      <canvas
        ref={labelCanvasRef}
        data-testid="globe-label-overlay"
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-[5] h-full w-full ${
          suppressQuizLabels || (!layers.countryNames && !layers.flags && !layers.cities)
            ? 'opacity-0'
            : 'opacity-100'
        }`}
      />

      {/* Reset View Control (bottom-left of globe viewport) */}
      <div
        className="absolute bottom-2 left-2.5 z-10 lg:bottom-20 lg:left-4"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => {
            localControllerRef.current?.resetGlobeView();
            onResetViewRef.current?.();
          }}
          aria-label="Reset globe view"
          data-testid="globe-reset-view"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/75 bg-[#090F24]/92 px-2.5 text-xs font-semibold text-slate-100 shadow-lg hover:border-sky-400/70 hover:text-sky-300 active:scale-95 transition-all"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      {/* Zoom Controls (bottom-right of globe viewport) */}
      <div
        className="absolute bottom-2 right-2.5 z-10 flex flex-row gap-1.5 lg:bottom-20 lg:right-4 lg:flex-col"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => zoomByRef.current?.(0.82)}
          aria-label="Zoom in globe"
          data-testid="globe-zoom-in"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700/75 bg-[#090F24]/92 text-slate-100 shadow-lg hover:border-sky-400/70 hover:text-sky-300 active:scale-95 transition-all"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => zoomByRef.current?.(1.22)}
          aria-label="Zoom out globe"
          data-testid="globe-zoom-out"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700/75 bg-[#090F24]/92 text-slate-100 shadow-lg hover:border-sky-400/70 hover:text-sky-300 active:scale-95 transition-all"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
