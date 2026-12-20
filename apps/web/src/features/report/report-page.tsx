// Report (REP-1…REP-6, QUA-1, QUA-2): type → category → details → location → check and send.
// Every change is saved to IndexedDB with the report's Idempotency-Key, so a dropped network
// or a closed tab loses nothing and resending can never create a second report.
import {
  CreateReportRequestSchema,
  HAZARD_DESCRIPTION_MIN,
  REPORT_CATEGORIES,
  REPORT_TYPES,
  ROUGH_FIX_M,
  YES_NO_UNSURE,
  needsEmergencyCall,
  type LatLng,
  type ReportLocation,
  type ReportReceipt,
  type ReportType,
  type YesNoUnsure,
} from '@frostlink/shared';
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { LocationFixDial, formatAccuracy } from '../../components/location-fix.tsx';
import { ReportPlate, TypeSign } from '../../components/report-plate.tsx';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { ChoiceGroup, TextArea, TextField } from '../../components/ui/fields.tsx';
import { CheckIcon, PhoneIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { config } from '../../config.ts';
import { ApiError, api, errorKey } from '../../lib/api.ts';
import { clearDraft, loadDraft, saveDraft } from '../../lib/drafts.ts';
import { useAreas } from '../../lib/queries.ts';
import { fixQuality, useLocationFix } from '../../lib/use-location-fix.ts';

// MapLibre is large: load it only when the location step shows the map.
const LocationMap = lazy(() => import('../../components/location-map.tsx'));

// ------------------------------------------------------------------ draft shape

interface Values {
  type?: ReportType;
  category?: string;
  quantity: number;
  people: number;
  needByHours: '1' | '3' | '12' | '24';
  description: string;
  hurtOrTrapped?: YesNoUnsure;
  stillHappening?: YesNoUnsure;
  sensitive?: YesNoUnsure;
  reporterStaying?: boolean;
  meetingPoint: string;
  location: ReportLocation;
}

const EMPTY: Values = {
  quantity: 1,
  people: 1,
  needByHours: '3',
  description: '',
  meetingPoint: '',
  location: { source: 'NONE', landmark: '' },
};

type Step = 'type' | 'category' | 'details' | 'location' | 'review';
const STEPS: Step[] = ['category', 'details', 'location', 'review'];

/** Fields checked before leaving each step; the shared schema does the checking (rule 8). */
const STEP_FIELDS: Record<Step, string[]> = {
  type: ['type'],
  category: ['category'],
  details: [
    'quantity',
    'people',
    'needBy',
    'description',
    'hurtOrTrapped',
    'stillHappening',
    'sensitive',
    'reporterStaying',
    'meetingPoint',
  ],
  location: ['location'],
  review: [],
};

function toRequest(values: Values, now = new Date()): Record<string, unknown> {
  const description = values.description.trim();
  const base = {
    type: values.type,
    category: values.category,
    location: {
      ...values.location,
      landmark: values.location.landmark.trim(),
    },
  };
  if (values.type === 'HELP') {
    const meetingPoint = values.meetingPoint.trim();
    return {
      ...base,
      quantity: values.quantity,
      people: values.people,
      needBy: new Date(now.getTime() + Number(values.needByHours) * 3_600_000).toISOString(),
      sensitive: values.sensitive,
      reporterStaying: values.reporterStaying,
      ...(description ? { description } : {}),
      ...(meetingPoint ? { meetingPoint } : {}),
    };
  }
  return {
    ...base,
    description,
    hurtOrTrapped: values.hurtOrTrapped,
    stillHappening: values.stillHappening,
  };
}

/** Issues from the shared schema, keyed by their top-level field (or `location.landmark`). */
function issuesFor(values: Values): Map<string, string> {
  const result = CreateReportRequestSchema.safeParse(toRequest(values));
  const issues = new Map<string, string>();
  if (result.success) return issues;
  for (const issue of result.error.issues) {
    const key = issue.path.slice(0, issue.path[0] === 'location' ? 2 : 1).join('.');
    if (!issues.has(key)) issues.set(key, issue.message);
  }
  return issues;
}

// ------------------------------------------------------------------ small pieces

function Stepper({
  label,
  value,
  onChange,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max: number;
}) {
  const { t } = useTranslation();
  return (
    <div>
      <p className="font-semibold" id={`${label}-label`}>
        {label}
      </p>
      <div className="mt-2 flex items-center gap-3" role="group" aria-labelledby={`${label}-label`}>
        <Button
          aria-label={t('report.decrease')}
          disabled={value <= 1}
          onClick={() => {
            onChange(Math.max(1, value - 1));
          }}
          className="size-14 text-2xl"
        >
          −
        </Button>
        <output className="sign w-16 text-center text-2xl" aria-live="polite">
          {value}
        </output>
        <Button
          aria-label={t('report.increase')}
          disabled={value >= max}
          onClick={() => {
            onChange(Math.min(max, value + 1));
          }}
          className="size-14 text-2xl"
        >
          +
        </Button>
      </div>
    </div>
  );
}

/** REP-4: shown before the rest of the form. */
function Call112() {
  const { t } = useTranslation();
  return (
    <div className="mb-6 rounded-plate bg-ember/12 p-4 ring-2 ring-ember/60">
      <a
        href="tel:112"
        className="flex min-h-14 items-center justify-center gap-3 rounded-field bg-ember px-5 text-lg font-bold text-night"
      >
        <PhoneIcon />
        {t('report.call112')}
      </a>
      <p className="mt-3 text-sm">{t('report.call112Hint')}</p>
    </div>
  );
}

function SummaryRow({
  label,
  onEdit,
  children,
}: {
  label: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-haze">{label}</p>
        <div className="mt-0.5">{children}</div>
      </div>
      <TextButton onClick={onEdit} className="shrink-0">
        {t('report.edit')}
      </TextButton>
    </div>
  );
}

// ------------------------------------------------------------------ page

export function ReportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const gps = useLocationFix();
  const areas = useAreas();

  const [loaded, setLoaded] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [values, setValues] = useState<Values>(EMPTY);
  const [step, setStep] = useState<Step>('type');
  const [showErrors, setShowErrors] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Load a saved draft, or start from the type in the link (Home's plates).
  useEffect(() => {
    void loadDraft().then((draft) => {
      const linkType = params.get('type') as ReportType | null;
      const validLinkType = linkType && REPORT_TYPES.includes(linkType) ? linkType : undefined;
      if (draft && (!validLinkType || draft.values.type === validLinkType)) {
        setValues({ ...EMPTY, ...(draft.values as Partial<Values>) });
        setIdempotencyKey(draft.idempotencyKey);
        setStep((draft.values.step as Step | undefined) ?? 'category');
      } else if (validLinkType) {
        setValues({ ...EMPTY, type: validLinkType });
        setStep('category');
      }
      setLoaded(true);
    });
  }, [params]);

  // Save on every change (QUA-2).
  useEffect(() => {
    if (!loaded || !values.type) return;
    void saveDraft({
      idempotencyKey,
      updatedAt: new Date().toISOString(),
      values: { ...values, step },
    });
  }, [loaded, values, step, idempotencyKey]);

  // Copy a GPS fix into the form as it improves.
  useEffect(() => {
    if (!gps.fix) return;
    const fix = gps.fix;
    setValues((current) => ({
      ...current,
      location: {
        ...current.location,
        point: fix.point,
        accuracyM: fix.accuracyM,
        source: 'GPS',
      },
    }));
  }, [gps.fix]);

  const issues = useMemo(() => issuesFor(values), [values]);
  const stepIssues = [...issues.entries()].filter(([key]) =>
    STEP_FIELDS[step].some((field) => key === field || key.startsWith(`${field}.`)),
  );
  // Schema messages are for developers; people see en.json text for the field (QUA-4).
  const errorFor = (key: string) =>
    showErrors && issues.has(key)
      ? t(`report.errors.${key}`, { defaultValue: t('report.errors.generic') })
      : undefined;

  const update = (change: Partial<Values>) => {
    setValues((current) => ({ ...current, ...change }));
    setSendError(null);
  };
  const updateLocation = (change: Partial<ReportLocation>) => {
    setValues((current) => ({ ...current, location: { ...current.location, ...change } }));
  };

  const index = STEPS.indexOf(step);
  const goTo = (next: Step) => {
    setShowErrors(false);
    setStep(next);
    window.scrollTo({ top: 0 });
  };
  const next = () => {
    if (stepIssues.length > 0) {
      setShowErrors(true);
      return;
    }
    const following = STEPS[index + 1];
    if (following) goTo(following);
  };
  const back = () => {
    const previous = STEPS[index - 1];
    if (previous) goTo(previous);
    else void navigate('/');
  };

  async function send() {
    const parsed = CreateReportRequestSchema.safeParse(toRequest(values));
    if (!parsed.success) {
      setShowErrors(true);
      return;
    }
    if (!config.reportsLive) {
      setSendError(t('report.notLive'));
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const sent = await api.post<ReportReceipt>('/reports', parsed.data, idempotencyKey);
      await clearDraft();
      toast(t('report.sent'));
      // The reporter lands on the status page, so they can see someone is coming (STA-1).
      await navigate(`/incidents/${sent.body.incident.incidentId}`);
    } catch (error) {
      setSendError(
        error instanceof ApiError && error.code === 'NETWORK'
          ? t('report.sendFailed')
          : t(errorKey(error), { defaultValue: t('report.sendFailed') }),
      );
    } finally {
      setSending(false);
    }
  }

  async function startOver() {
    gps.stop();
    await clearDraft();
    setValues(EMPTY);
    setIdempotencyKey(crypto.randomUUID());
    setStep('type');
  }

  if (!loaded) return <Screen back="/">{null}</Screen>;

  // ---------------------------------------------------------------- step: type
  if (step === 'type' || !values.type) {
    return (
      <Screen back="/" title={t('report.stepType')}>
        <div className="space-y-2.5">
          {REPORT_TYPES.map((type) => (
            <ReportPlate key={type} type={type} />
          ))}
        </div>
      </Screen>
    );
  }

  const type = values.type;
  const isHelp = type === 'HELP';
  const emergency = needsEmergencyCall(type, values.hurtOrTrapped);
  const answers = YES_NO_UNSURE.map((value) => ({ value, label: t(`answer.${value}`) }));
  const titles: Record<Step, string> = {
    type: t('report.stepType'),
    category: t('report.stepCategory'),
    details: t('report.stepDetails'),
    location: t('report.stepLocation'),
    review: t('report.stepReview'),
  };

  const progress = (
    <div className="mb-6">
      <div className="flex items-center gap-3">
        <TypeSign type={type} size="sm" />
        <p className="text-sm text-haze">
          {t(`reportType.${type}`)}
          <br />
          {t('report.progress', { step: index + 1, total: STEPS.length })}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden="true">
        {STEPS.map((item, itemIndex) => (
          <span
            key={item}
            className={`h-1.5 rounded-full ${itemIndex <= index ? 'bg-frost' : 'bg-mist'}`}
          />
        ))}
      </div>
    </div>
  );

  const nextButton = (
    <Button variant="lit" wide onClick={next}>
      {t('report.next')}
    </Button>
  );

  // ---------------------------------------------------------------- step: category
  if (step === 'category') {
    return (
      <Screen back={back} title={titles.category} dock={nextButton}>
        {progress}
        {type === 'DISASTER' ? <Call112 /> : null}
        <fieldset>
          <legend className="sr-only">{titles.category}</legend>
          <div className="divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
            {REPORT_CATEGORIES[type].map((category) => {
              const checked = values.category === category;
              return (
                <label
                  key={category}
                  className={`flex min-h-16 cursor-pointer items-start gap-3 px-4 py-3.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:-outline-offset-3 has-[:focus-visible]:outline-lamp ${
                    checked ? 'bg-mist' : 'hover:bg-mist/40'
                  }`}
                >
                  <input
                    type="radio"
                    name="category"
                    value={category}
                    checked={checked}
                    onChange={() => {
                      update({ category });
                    }}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border-2 ${
                      checked ? 'border-frost bg-frost text-night' : 'border-haze'
                    }`}
                  >
                    {checked ? <CheckIcon size={16} /> : null}
                  </span>
                  <span>
                    <span className="block font-semibold">{t(`category.${category}`)}</span>
                    <span className="block text-sm text-haze">
                      {t(`category.${category}_hint`)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {showErrors && issues.has('category') ? (
            <p role="alert" className="mt-2 flex items-center gap-2 text-sm text-ember">
              <WarningIcon size={18} />
              {errorFor('category')}
            </p>
          ) : null}
        </fieldset>
      </Screen>
    );
  }

  // ---------------------------------------------------------------- step: details
  if (step === 'details') {
    return (
      <Screen back={back} title={titles.details} dock={nextButton}>
        {progress}
        {emergency ? <Call112 /> : null}
        <div className="space-y-7">
          {isHelp ? (
            <>
              <Stepper
                label={t('report.quantity')}
                value={values.quantity}
                max={200}
                onChange={(quantity) => {
                  update({ quantity });
                }}
              />
              <Stepper
                label={t('report.people')}
                value={values.people}
                max={200}
                onChange={(people) => {
                  update({ people });
                }}
              />
              <ChoiceGroup
                label={t('report.needBy')}
                columns={2}
                value={values.needByHours}
                onChange={(needByHours) => {
                  update({ needByHours });
                }}
                options={(['1', '3', '12', '24'] as const).map((value) => ({
                  value,
                  label: t(`report.needByOptions.${value}`),
                }))}
              />
              <ChoiceGroup
                label={t('report.sensitive')}
                hint={t('report.sensitiveHint')}
                value={values.sensitive}
                onChange={(sensitive) => {
                  update({ sensitive });
                }}
                options={answers}
                error={errorFor('sensitive')}
              />
              <ChoiceGroup
                label={t('report.staying')}
                columns={2}
                value={
                  values.reporterStaying === undefined
                    ? undefined
                    : values.reporterStaying
                      ? 'YES'
                      : 'NO'
                }
                onChange={(answer) => {
                  update({ reporterStaying: answer === 'YES' });
                }}
                options={[
                  { value: 'YES', label: t('report.stayingYes') },
                  { value: 'NO', label: t('report.stayingNo') },
                ]}
                error={errorFor('reporterStaying')}
              />
              {values.sensitive && values.sensitive !== 'NO' ? (
                <TextField
                  label={t('report.meetingPoint')}
                  hint={t('report.meetingPointHint')}
                  value={values.meetingPoint}
                  onChange={(event) => {
                    update({ meetingPoint: event.target.value });
                  }}
                  error={errorFor('meetingPoint')}
                />
              ) : null}
              <TextArea
                label={t('report.description')}
                hint={t('report.descriptionHelp')}
                value={values.description}
                onChange={(event) => {
                  update({ description: event.target.value });
                }}
                error={errorFor('description')}
              />
            </>
          ) : (
            <>
              <ChoiceGroup
                label={t('report.hurtOrTrapped')}
                value={values.hurtOrTrapped}
                onChange={(hurtOrTrapped) => {
                  update({ hurtOrTrapped });
                }}
                options={answers}
                error={errorFor('hurtOrTrapped')}
              />
              <ChoiceGroup
                label={t('report.stillHappening')}
                value={values.stillHappening}
                onChange={(stillHappening) => {
                  update({ stillHappening });
                }}
                options={answers}
                error={errorFor('stillHappening')}
              />
              <TextArea
                label={t('report.description')}
                hint={t('report.descriptionHazard')}
                value={values.description}
                onChange={(event) => {
                  update({ description: event.target.value });
                }}
                error={errorFor('description')}
                footer={
                  values.description.trim().length < HAZARD_DESCRIPTION_MIN
                    ? t('report.descriptionCount', { count: values.description.trim().length })
                    : null
                }
              />
            </>
          )}
        </div>
      </Screen>
    );
  }

  // ---------------------------------------------------------------- step: location
  if (step === 'location') {
    const fix = gps.fix;
    const rough = !values.location.point || (values.location.accuracyM ?? 0) > ROUGH_FIX_M;
    const pinned = values.location.source === 'PIN' && values.location.point !== undefined;
    const showMap =
      config.mapKey !== '' && (values.location.point !== undefined || gps.state !== 'IDLE');
    const placePin = (point: LatLng) => {
      gps.stop();
      setValues((current) => ({
        ...current,
        location: { point, source: 'PIN', landmark: current.location.landmark },
      }));
    };
    const dock =
      gps.state === 'IDLE' && !values.location.point ? (
        <Button variant="lit" wide onClick={gps.start}>
          {t('location.use')}
        </Button>
      ) : gps.state === 'LOCATING' && !fix ? (
        <Button variant="lit" wide disabled>
          {t('location.locating')}
        </Button>
      ) : (
        <Button variant="lit" wide onClick={next}>
          {values.location.point ? t('location.useThis') : t('report.next')}
        </Button>
      );

    return (
      <Screen back={back} title={titles.location} dock={dock}>
        {progress}
        {pinned ? (
          <div className="mb-4">
            <p className="sign flex items-center gap-2 text-xl text-frost">
              <CheckIcon size={22} />
              {t('location.pinPlaced')}
            </p>
            <p className="mt-1 text-haze">{t('location.pinPlacedHint')}</p>
          </div>
        ) : (
          <LocationFixDial
            state={gps.state}
            fix={
              fix ??
              (values.location.point && values.location.accuracyM !== undefined
                ? { point: values.location.point, accuracyM: values.location.accuracyM }
                : null)
            }
            readings={gps.readings}
            compact={showMap}
          />
        )}

        {showMap ? (
          <div className="mt-4">
            <Suspense fallback={<div className="h-64 rounded-group bg-fog" />}>
              <LocationMap
                point={values.location.point ?? null}
                accuracyM={pinned ? undefined : values.location.accuracyM}
                fallbackCentre={areas.data?.items[0]?.centre ?? null}
                onPin={placePin}
              />
            </Suspense>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap justify-center gap-x-6">
          {pinned || gps.state === 'FIXED' || (gps.state === 'IDLE' && values.location.point) ? (
            <TextButton onClick={gps.start}>{t('location.tryAgain')}</TextButton>
          ) : null}
          {gps.state !== 'DENIED' && values.location.source !== 'NONE' ? (
            <TextButton
              onClick={() => {
                gps.stop();
                setValues((current) => ({
                  ...current,
                  location: { source: 'NONE', landmark: current.location.landmark },
                }));
              }}
            >
              {t('location.skip')}
            </TextButton>
          ) : null}
        </div>

        <div className="mt-6 space-y-4">
          {gps.state === 'DENIED' ? (
            <Notice tone="danger" icon={<WarningIcon />}>
              {t('location.denied')}
            </Notice>
          ) : gps.state === 'UNAVAILABLE' ? (
            <Notice tone="danger" icon={<WarningIcon />}>
              {t('location.unavailable')}
            </Notice>
          ) : !values.location.point && gps.state === 'IDLE' && values.location.landmark ? (
            <Notice icon={<WarningIcon />}>{t('report.noLocation')}</Notice>
          ) : null}

          <TextField
            label={t('report.landmark')}
            hint={rough ? t('report.landmarkRequired') : t('report.landmarkHint')}
            value={values.location.landmark}
            onChange={(event) => {
              updateLocation({ landmark: event.target.value });
            }}
            error={errorFor('location.landmark')}
          />
        </div>
      </Screen>
    );
  }

  // ---------------------------------------------------------------- step: review
  const point = values.location.point;
  const accuracy = values.location.accuracyM;
  return (
    <Screen
      back={back}
      title={titles.review}
      dock={
        <Button variant="lit" wide disabled={sending} onClick={() => void send()}>
          {sending ? t('report.sending') : t('report.send')}
        </Button>
      }
    >
      {progress}
      {emergency ? <Call112 /> : null}
      <div className="divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
        <SummaryRow
          label={t('report.summaryCategory')}
          onEdit={() => {
            goTo('category');
          }}
        >
          <p className="font-semibold">
            {values.category ? t(`category.${values.category}`) : null}
          </p>
        </SummaryRow>
        <SummaryRow
          label={t('report.summaryDetails')}
          onEdit={() => {
            goTo('details');
          }}
        >
          {isHelp ? (
            <p>
              {t('report.quantity')} <strong>{values.quantity}</strong>
              <br />
              {t('report.people')} <strong>{values.people}</strong>
              <br />
              {t('report.needBy')}{' '}
              <strong>{t(`report.needByOptions.${values.needByHours}`)}</strong>
            </p>
          ) : (
            <p>
              {t('report.hurtOrTrapped')}{' '}
              <strong>{values.hurtOrTrapped ? t(`answer.${values.hurtOrTrapped}`) : ''}</strong>
              <br />
              {t('report.stillHappening')}{' '}
              <strong>{values.stillHappening ? t(`answer.${values.stillHappening}`) : ''}</strong>
            </p>
          )}
          {values.description.trim() ? (
            <p className="mt-1 text-haze">{values.description.trim()}</p>
          ) : null}
        </SummaryRow>
        <SummaryRow
          label={t('report.summaryLocation')}
          onEdit={() => {
            goTo('location');
          }}
        >
          {point && accuracy === undefined ? (
            <p className="font-semibold">{t('location.pinPlaced')}</p>
          ) : point && accuracy !== undefined ? (
            <p className="flex items-center gap-2 font-semibold">
              <span className="sign">{formatAccuracy(t, accuracy)}</span>
              <span className="text-haze">{t(`location.quality.${fixQuality(accuracy)}`)}</span>
            </p>
          ) : (
            <p className="text-haze">{t('report.noLocation')}</p>
          )}
          {values.location.landmark.trim() ? <p>{values.location.landmark.trim()}</p> : null}
        </SummaryRow>
      </div>

      {sendError ? (
        <div className="mt-6">
          <Notice tone="danger" icon={<WarningIcon />}>
            {sendError}
          </Notice>
        </div>
      ) : null}

      <p className="mt-6 flex items-center gap-2 text-sm text-haze">
        <CheckIcon size={18} />
        {t('report.draftSaved')}
      </p>
      <div className="mt-2">
        <TextButton onClick={() => void startOver()}>{t('report.discard')}</TextButton>
      </div>
    </Screen>
  );
}
