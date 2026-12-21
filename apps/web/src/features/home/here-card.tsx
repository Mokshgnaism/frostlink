// "Where are you?" asked once after sign-in, then a one-line bar at the top of Home.
// GPS is read once and rounded to about 100 m before it is kept (lib/here.ts); a place inside a
// FrostLink area also switches the feed to that area.
import { useEffect, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { TextField } from '../../components/ui/fields.tsx';
import { CrosshairIcon, WarningIcon } from '../../components/ui/icons.tsx';
import type { useCurrentArea } from '../../lib/area.ts';
import { areaAt, saveGpsHere, saveTypedHere, setHerePlaceName, useHere } from '../../lib/here.ts';
import { placeNameAt } from '../../lib/place-name.ts';
import { useLocationFix } from '../../lib/use-location-fix.ts';

type CurrentArea = ReturnType<typeof useCurrentArea>;

/** Worse than this, say so and suggest typing a landmark. */
const ROUGH_M = 1000;

function LocationPrompt({ current, onDone }: { current: CurrentArea; onDone: () => void }) {
  const { t } = useTranslation();
  const gps = useLocationFix();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { state, fix, stop } = gps;

  // One good reading is enough: keep it (rounded), pick the area, stop the GPS.
  useEffect(() => {
    if (state !== 'FIXED' || !fix) return;
    stop();
    const area = areaAt(fix.point, current.areas);
    if (area) current.choose(area.areaId);
    const rounded = saveGpsHere(fix.point, fix.accuracyM, area?.areaId ?? null);
    void placeNameAt(rounded).then((name) => {
      if (name) setHerePlaceName(rounded, name);
    });
    onDone();
  }, [state, fix, stop, current, onDone]);

  function onTyped(event: SyntheticEvent) {
    event.preventDefault();
    if (text.trim().length < 2) {
      setError(t('home.typedTooShort'));
      return;
    }
    saveTypedHere(text);
    onDone();
  }

  return (
    <section className="max-w-2xl rounded-group border border-mist p-5">
      <h2 className="sign text-xl">{t('home.whereTitle')}</h2>
      <p className="mt-1 text-haze">{t('home.whereBody')}</p>
      <Button
        variant="lit"
        className="mt-4"
        disabled={state === 'LOCATING'}
        onClick={() => {
          setError(null);
          gps.start();
        }}
      >
        <CrosshairIcon size={20} />
        {state === 'LOCATING' ? t('home.locating') : t('home.useLocation')}
      </Button>
      {state === 'DENIED' || state === 'UNAVAILABLE' ? (
        <p className="mt-3 text-sm text-ember">{t('home.locationOff')}</p>
      ) : null}
      <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={onTyped} noValidate>
        <div className="min-w-0 flex-1">
          <TextField
            label={t('home.typeLabel')}
            placeholder={t('home.typePlaceholder')}
            value={text}
            maxLength={80}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
            error={error ?? undefined}
          />
        </div>
        <Button type="submit">{t('home.saveTyped')}</Button>
      </form>
      <p className="mt-3 text-sm text-haze">{t('home.wherePrivacy')}</p>
    </section>
  );
}

export function HereCard({ current }: { current: CurrentArea }) {
  const { t } = useTranslation();
  const here = useHere();
  const [editing, setEditing] = useState(false);
  if (!here || editing) {
    return (
      <LocationPrompt
        current={current}
        onDone={() => {
          setEditing(false);
        }}
      />
    );
  }
  const areaName =
    here.kind === 'GPS' ? current.areas.find((a) => a.areaId === here.areaId)?.name : null;
  const label =
    here.kind === 'TYPED'
      ? here.text
      : here.placeName
        ? here.placeName
        : areaName
          ? t('home.nearArea', { area: areaName })
          : t('home.outsideAreas');
  // Laptops often guess from Wi-Fi or the internet connection, which can be kilometres off.
  const rough = here.kind === 'GPS' && here.accuracyM > ROUGH_M;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <CrosshairIcon size={20} className="shrink-0 text-lamp" />
        <p className="min-w-0 font-semibold">
          <span className="sr-only">{t('home.youAre')} </span>
          {label}
        </p>
        {here.kind === 'GPS' ? (
          <span className="text-sm text-haze">
            {t('home.accuracy', { metres: Math.round(here.accuracyM) })}
          </span>
        ) : null}
        <TextButton
          onClick={() => {
            setEditing(true);
          }}
        >
          {t('home.change')}
        </TextButton>
      </div>
      {rough ? (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-haze">
          <WarningIcon size={16} className="shrink-0" />
          {t('home.roughLocation', { km: (here.accuracyM / 1000).toFixed(1) })}
        </p>
      ) : null}
    </div>
  );
}
