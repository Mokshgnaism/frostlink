// The live delivery map (21 Dec, at the humans' request, Swiggy-style): the delivery partner's
// last position and, for the reporter, their own spot. Read-only; positions come from
// GET /incidents/{id}/tracking. The exact destination is shown only to the person it belongs to
// (the server sends it to the reporter only, rule 2). Loaded lazily: MapLibre is large.
import type { LatLng } from '@frostlink/shared';
import { Map as MapLibreMap, Marker, setWorkerUrl, LngLatBounds } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { config } from '../config.ts';

setWorkerUrl(workerUrl);

const STYLE_URL = `https://maps.geo.${config.mapRegion}.amazonaws.com/v2/styles/Standard/descriptor?key=${config.mapKey}&color-scheme=Dark`;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
}

/** The partner: a round marker with a scooter-ish arrow; the destination: a lamp pin. */
function markerElement(kind: 'partner' | 'home', label: string): HTMLElement {
  const element = document.createElement('div');
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  element.innerHTML =
    kind === 'partner'
      ? `<svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
          <circle cx="19" cy="19" r="16" fill="var(--color-ice)" stroke="var(--color-night)" stroke-width="3"/>
          <path d="M19 9 L26 27 L19 23 L12 27 Z" fill="var(--color-night)"/>
        </svg>`
      : `<svg width="32" height="42" viewBox="0 0 36 46" aria-hidden="true">
          <path d="M18 44C18 44 33 28.5 33 17.5C33 9.2 26.3 2.5 18 2.5S3 9.2 3 17.5C3 28.5 18 44 18 44Z"
            fill="var(--color-lamp)" stroke="var(--color-night)" stroke-width="2.5" stroke-linejoin="round"/>
          <circle cx="18" cy="17.5" r="5.5" fill="var(--color-night)"/>
        </svg>`;
  return element;
}

export default function TrackingMap({
  partner,
  destination,
}: {
  partner: LatLng | null;
  destination: LatLng | null;
}) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const partnerMarker = useRef<Marker | null>(null);
  const homeMarker = useRef<Marker | null>(null);
  const framed = useRef(false);
  const [ready, setReady] = useState(false);
  const partnerLabel = t('tracking.partnerPin');
  const homeLabel = t('tracking.homePin');

  useEffect(() => {
    if (!container.current) return;
    const start = partner ?? destination ?? { lat: 23.8143, lng: 86.4412 };
    const instance = new MapLibreMap({
      container: container.current,
      style: STYLE_URL,
      center: [start.lng, start.lat],
      zoom: 14,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    instance.touchZoomRotate.disableRotation();
    instance.on('load', () => {
      instance.setPaintProperty('land', 'background-color', token('night'));
      setReady(true);
    });
    partnerMarker.current = new Marker({ element: markerElement('partner', partnerLabel) });
    homeMarker.current = new Marker({
      element: markerElement('home', homeLabel),
      anchor: 'bottom',
    });
    map.current = instance;
    return () => {
      setReady(false);
      partnerMarker.current?.remove();
      homeMarker.current?.remove();
      instance.remove();
      map.current = null;
      framed.current = false;
    };
    // Created once; positions move the markers below.
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance || !ready) return;
    if (partner) partnerMarker.current?.setLngLat([partner.lng, partner.lat]).addTo(instance);
    else partnerMarker.current?.remove();
    if (destination) {
      homeMarker.current?.setLngLat([destination.lng, destination.lat]).addTo(instance);
    } else homeMarker.current?.remove();

    // Frame both once; afterwards just follow the partner gently, without fighting the hand.
    const points = [partner, destination].filter((point): point is LatLng => point !== null);
    if (points.length === 0) return;
    if (!framed.current) {
      const bounds = new LngLatBounds();
      for (const point of points) bounds.extend([point.lng, point.lat]);
      instance.fitBounds(bounds, { padding: 56, maxZoom: 16, duration: 0 });
      framed.current = true;
    } else if (partner && !destination) {
      instance.easeTo({ center: [partner.lng, partner.lat], duration: 800 });
    }
  }, [ready, partner, destination]);

  return (
    <div
      ref={container}
      className="h-72 w-full overflow-hidden rounded-group border-2 border-mist bg-night"
      role="application"
      aria-label={t('tracking.mapLabel')}
    />
  );
}
