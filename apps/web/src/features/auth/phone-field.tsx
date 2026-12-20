// Phone number with a country code picker (sign-up, 21 Dec): the arrow opens a list you can
// search by country name or calling code ("india", "91", "+44"). Names come from the browser in
// the app's language; India is first chosen. No flags: Windows shows flag emoji as letters.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/ui/fields.tsx';
import { ChevronIcon } from '../../components/ui/icons.tsx';
import { DIAL_CODES } from '../../lib/dial-codes.ts';

export interface Country {
  iso: string;
  dial: string;
  name: string;
}

export function useCountries(): Country[] {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const names = new Intl.DisplayNames([i18n.language || 'en'], { type: 'region' });
    return DIAL_CODES.map(([iso, dial]) => ({ iso, dial, name: names.of(iso) ?? iso })).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
  }, [i18n.language]);
}

/** The searchable list under a country button: type a name or a code ("india", "91", "+44"). */
export function CountryMenu({
  listId,
  label,
  value,
  onPick,
  showDial = true,
}: {
  listId: string;
  label: string;
  value: string | null;
  onPick: (iso: string) => void;
  showDial?: boolean;
}) {
  const { t } = useTranslation();
  const countries = useCountries();
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    search.current?.focus();
  }, []);
  const q = query.trim().toLowerCase().replace(/^\+/, '');
  const matches = q
    ? countries.filter((item) => item.name.toLowerCase().includes(q) || item.dial.startsWith(q))
    : countries;
  return (
    <div className="absolute top-full left-0 z-30 mt-2 w-full overflow-hidden rounded-group border border-mist bg-[#13204a] shadow-2xl">
      <div className="border-b border-mist p-2">
        <input
          ref={search}
          type="search"
          autoComplete="off"
          value={query}
          placeholder={t('signIn.countrySearch')}
          aria-label={t('signIn.countrySearch')}
          aria-controls={listId}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              const first = matches[0];
              if (first) onPick(first.iso);
            }
          }}
          className="block min-h-11 w-full rounded-field border-2 border-mist bg-night px-3 text-frost outline-none placeholder:text-haze/70 focus:border-lamp"
        />
      </div>
      <ul id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto py-1">
        {matches.length === 0 ? (
          <li className="px-4 py-3 text-sm text-haze">{t('signIn.countryNone')}</li>
        ) : (
          matches.map((item) => (
            <li key={item.iso} role="option" aria-selected={item.iso === value}>
              <button
                type="button"
                onClick={() => {
                  onPick(item.iso);
                }}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-fog ${
                  item.iso === value ? 'bg-fog font-semibold' : ''
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {showDial ? <span className="text-haze">+{item.dial}</span> : null}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

/** Close a dropdown on a click outside its box, or Escape. */
export function useDismiss(
  open: boolean,
  box: React.RefObject<HTMLElement | null>,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, box, close]);
}

/** A country, chosen from a searchable list (Profile, 21 Dec). */
export function CountrySelect({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string | null;
  onChange: (iso: string) => void;
}) {
  const id = useId();
  const countries = useCountries();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(open, box, () => {
    setOpen(false);
  });
  const chosen = countries.find((item) => item.iso === value);
  return (
    <div>
      <p id={`${id}-label`} className="font-semibold">
        {label}
      </p>
      <div ref={box} className="relative mt-2">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={`${id}-label`}
          onClick={() => {
            setOpen((current) => !current);
          }}
          className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-field border-2 bg-night px-4 text-left transition-colors focus:border-lamp ${
            open ? 'border-lamp' : 'border-mist'
          }`}
        >
          <span className={chosen ? '' : 'text-haze/70'}>{chosen?.name ?? placeholder}</span>
          <ChevronIcon
            size={18}
            className={`shrink-0 text-haze transition-transform ${open ? '-rotate-90' : 'rotate-90'}`}
          />
        </button>
        {open ? (
          <CountryMenu
            listId={`${id}-list`}
            label={label}
            value={value}
            showDial={false}
            onPick={(iso) => {
              onChange(iso);
              setOpen(false);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

export function PhoneField({
  label,
  placeholder,
  country,
  onCountry,
  value,
  onChange,
  error,
}: {
  label: string;
  placeholder: string;
  country: string;
  onCountry: (iso: string) => void;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  const id = useId();
  const listId = `${id}-countries`;
  const countries = useCountries();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const chosen = countries.find((item) => item.iso === country) ?? countries[0];

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function pick(iso: string) {
    onCountry(iso);
    setOpen(false);
  }

  return (
    <div>
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <div ref={box} className="relative mt-2 flex gap-2">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={t('signIn.countryCode', {
            country: chosen?.name ?? '',
            dial: chosen?.dial ?? '',
          })}
          onClick={() => {
            setOpen((value) => !value);
          }}
          className={`flex min-h-12 shrink-0 items-center gap-1.5 rounded-field border-2 bg-night px-3 font-semibold transition-colors focus:border-lamp ${
            open ? 'border-lamp' : 'border-mist'
          }`}
        >
          <span>+{chosen?.dial}</span>
          <ChevronIcon
            size={18}
            className={`text-haze transition-transform ${open ? '-rotate-90' : 'rotate-90'}`}
          />
        </button>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          name="fl-phone"
          maxLength={16}
          placeholder={placeholder}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => {
            onChange(event.target.value.replace(/[^\d\s-]/g, ''));
          }}
          className={`block min-h-12 w-full min-w-0 rounded-field border-2 bg-night px-4 py-2.5 text-frost outline-none transition-colors placeholder:text-haze/70 focus:border-lamp ${
            error ? 'border-ember' : 'border-mist'
          }`}
        />

        {open ? <CountryMenu listId={listId} label={label} value={country} onPick={pick} /> : null}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
