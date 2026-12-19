// The map under the location dial (REP-3: "GPS or a pin"). It shows the person's own fix and
// how far off it could be, and lets them drag the pin or tap the exact spot. Only the person
// sees it; nothing here is sent anywhere until they send the report (SAF-3).
// Loaded lazily: MapLibre is large, and most screens never need it.
import type { LatLng } from '@frostlink/shared';
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre finds its worker next to its own file, which Vite's bundling moves; point at it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { config } from '../config.ts';
import { fixQuality } from '../lib/use-location-fix.ts';

setWorkerUrl(workerUrl);

const STYLE_URL = `https://maps.geo.${config.mapRegion}.amazonaws.com/v2/styles/Standard/descriptor?key=${config.mapKey}&color-scheme=Dark`;
const CIRCLE_SOURCE = 'fix-accuracy';
/** Without any fix, show the whole area around the fallback centre. */
const AREA_ZOOM = 13;
const PIN_ZOOM = 17;

interface AccuracyCircle {
  feature: {
    type: 'Feature';
    properties: Record<string, never>;
    geometry: { type: 'Polygon'; coordinates: [number, number][][] };
  };
  bounds: [[number, number], [number, number]];
}

/** A polygon approximating `metres` around `centre`, good enough at city scale. */
function accuracyCircle(centre: LatLng, metres: number): AccuracyCircle {
  const steps = 64;
  const dLat = metres / 111_320;
  const dLng = metres / (111_320 * Math.cos((centre.lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let step = 0; step <= steps; step += 1) {
    const angle = (step / steps) * 2 * Math.PI;
    ring.push([centre.lng + dLng * Math.cos(angle), centre.lat + dLat * Math.sin(angle)]);
  }
  return {
    feature: {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [ring] },
    },
    bounds: [
      [centre.lng - dLng, centre.lat - dLat],
      [centre.lng + dLng, centre.lat + dLat],
    ],
  };
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
}

const QUALITY_TOKEN = { GOOD: 'ice', FAIR: 'frost', ROUGH: 'ember' } as const;

/** The pin: a lamp-coloured marker, the one amber thing on the map because it's the action. */
function pinElement(label: string): HTMLElement {
  const element = document.createElement('div');
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  element.className = 'cursor-grab active:cursor-grabbing';
  element.innerHTML = `<svg width="36" height="46" viewBox="0 0 36 46" aria-hidden="true">
    <path d="M18 44C18 44 33 28.5 33 17.5C33 9.2 26.3 2.5 18 2.5S3 9.2 3 17.5C3 28.5 18 44 18 44Z"
      fill="var(--color-lamp)" stroke="var(--color-night)" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="18" cy="17.5" r="5.5" fill="var(--color-night)"/>
  </svg>`;
  return element;
}

export default function LocationMap({
  point,
  accuracyM,
  fallbackCentre,
  onPin,
}: {
  point: LatLng | null;
  /** Undefined when the person placed the pin themselves. */
  accuracyM: number | undefined;
  /** Where to start when there is no fix at all, e.g. the area's centre. */
  fallbackCentre: LatLng | null;
  onPin: (point: LatLng) => void;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const [ready, setReady] = useState(false);
  const onPinRef = useRef(onPin);
  onPinRef.current = onPin;
  const pinLabel = t('location.pinLabel');

  // Create the map once.
  useEffect(() => {
    if (!container.current) return;
    const start = point ?? fallbackCentre ?? { lat: 23.8143, lng: 86.4412 };
    const instance = new MapLibreMap({
      container: container.current,
      style: STYLE_URL,
      center: [start.lng, start.lat],
      zoom: point ? PIN_ZOOM : AREA_ZOOM,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    instance.touchZoomRotate.disableRotation();

    const pin = new Marker({ element: pinElement(pinLabel), draggable: true, anchor: 'bottom' });
    pin.on('dragend', () => {
      const { lat, lng } = pin.getLngLat();
      onPinRef.current({ lat, lng });
    });
    instance.on('click', (event) => {
      onPinRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });

    instance.on('load', () => {
      // The night of the rest of the app, not the style's neutral grey.
      instance.setPaintProperty('land', 'background-color', token('night'));
      instance.addSource(CIRCLE_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      instance.addLayer({
        id: 'fix-accuracy-fill',
        type: 'fill',
        source: CIRCLE_SOURCE,
        paint: { 'fill-color': token('frost'), 'fill-opacity': 0.14 },
      });
      instance.addLayer({
        id: 'fix-accuracy-edge',
        type: 'line',
        source: CIRCLE_SOURCE,
        paint: { 'line-color': token('frost'), 'line-width': 2, 'line-opacity': 0.8 },
      });
      setReady(true);
    });

    map.current = instance;
    marker.current = pin;
    return () => {
      setReady(false);
      pin.remove();
      instance.remove();
      map.current = null;
      marker.current = null;
    };
    // Created once; later fixes move it in the effect below.
  }, []);

  // Follow the fix: move the pin, redraw the circle, and frame it.
  useEffect(() => {
    const instance = map.current;
    const pin = marker.current;
    if (!instance || !pin || !ready) return;

    const source = instance.getSource<GeoJSONSource>(CIRCLE_SOURCE);
    if (!point) {
      pin.remove();
      void source?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    pin.setLngLat([point.lng, point.lat]).addTo(instance);
    if (accuracyM === undefined) {
      // The person placed it: don't fight their hand by moving the camera.
      void source?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    const circle = accuracyCircle(point, accuracyM);
    const colour = token(QUALITY_TOKEN[fixQuality(accuracyM)]);
    void source?.setData(circle.feature);
    if (source) {
      instance.setPaintProperty('fix-accuracy-fill', 'fill-color', colour);
      instance.setPaintProperty('fix-accuracy-edge', 'line-color', colour);
    }
    instance.fitBounds(circle.bounds, { padding: 36, maxZoom: PIN_ZOOM, duration: 600 });
  }, [ready, point, accuracyM]);

  return (
    <figure className="overflow-hidden rounded-group border-2 border-mist bg-night">
      <div
        ref={container}
        className="h-64 w-full"
        role="application"
        aria-label={t('location.mapLabel')}
      />
      <figcaption className="px-4 py-3 text-sm text-haze">{t('location.mapHint')}</figcaption>
    </figure>
  );
}
