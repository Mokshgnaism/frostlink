// Reads the phone's GPS for a few seconds and keeps the best fix, so the person sees how
// accurate it is before using it (REP-3). Read only while the screen asks; never tracked (SAF-8).
import { ROUGH_FIX_M, type LatLng } from '@frostlink/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

export type FixQuality = 'GOOD' | 'FAIR' | 'ROUGH';
export type FixState = 'IDLE' | 'LOCATING' | 'FIXED' | 'DENIED' | 'UNAVAILABLE';

export interface LocationFix {
  point: LatLng;
  accuracyM: number;
}

/** Stop early once the fix is this good. */
const GOOD_ENOUGH_M = 15;
/**
 * Never watch longer than this. A phone browser's first GPS fix can take 30–60 s from cold
 * (Google Maps keeps GPS warm, a web page can't), and until then only a Wi-Fi/cell fix of
 * ±100–200 m arrives. 20 s often stopped on that rough fix, so give GPS time to arrive.
 */
const MAX_WATCH_MS = 60_000;
const GOOD_FIX_M = 25;

export function fixQuality(accuracyM: number): FixQuality {
  if (accuracyM <= GOOD_FIX_M) return 'GOOD';
  if (accuracyM <= ROUGH_FIX_M) return 'FAIR';
  return 'ROUGH';
}

export function useLocationFix() {
  const [state, setState] = useState<FixState>('IDLE');
  const [fix, setFix] = useState<LocationFix | null>(null);
  const [readings, setReadings] = useState(0);
  const watchId = useRef<number | null>(null);
  const timer = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    if (timer.current !== null) window.clearTimeout(timer.current);
    watchId.current = null;
    timer.current = null;
  }, []);

  const start = useCallback(() => {
    stop();
    if (!('geolocation' in navigator)) {
      setState('UNAVAILABLE');
      return;
    }
    setState('LOCATING');
    setReadings(0);
    setFix(null);
    let best: LocationFix | null = null;

    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        setReadings((count) => count + 1);
        const reading: LocationFix = {
          point: { lat: position.coords.latitude, lng: position.coords.longitude },
          accuracyM: Math.max(1, Math.round(position.coords.accuracy)),
        };
        if (!best || reading.accuracyM <= best.accuracyM) {
          best = reading;
          setFix(reading);
        }
        if (reading.accuracyM <= GOOD_ENOUGH_M) {
          stop();
          setState('FIXED');
        }
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          stop();
          setState('DENIED');
        } else if (!best) {
          stop();
          setState('UNAVAILABLE');
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: MAX_WATCH_MS },
    );

    timer.current = window.setTimeout(() => {
      stop();
      setState(best ? 'FIXED' : 'UNAVAILABLE');
    }, MAX_WATCH_MS);
  }, [stop]);

  /** Stop and forget the fix, back to the idle screen. */
  const reset = useCallback(() => {
    stop();
    setState('IDLE');
    setFix(null);
    setReadings(0);
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { state, fix, readings, start, stop, reset };
}
