// Form fields. Labels sit above, hints below the label, errors below the field with an icon,
// so an error is never shown by colour alone (QUA-3). Errors name the field (REP-2).
import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { CheckIcon, WarningIcon } from './icons.tsx';

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-2 flex items-start gap-2 text-sm text-ember">
      <WarningIcon size={18} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function FieldFrame({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-haze">
          {hint}
        </p>
      ) : null}
      <div className="mt-2">{children}</div>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

const inputClass =
  'block w-full min-h-12 rounded-field border-2 bg-night px-4 py-2.5 text-frost placeholder:text-haze/70 outline-none transition-colors focus:border-lamp';

function describedBy(id: string, hint?: string, error?: string): string | undefined {
  const ids = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

export function TextField({
  label,
  hint,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={`${inputClass} ${error ? 'border-ember' : 'border-mist'}`}
        {...props}
      />
    </FieldFrame>
  );
}

export function TextArea({
  label,
  hint,
  error,
  footer,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  hint?: string;
  error?: string | undefined;
  footer?: ReactNode;
}) {
  const id = useId();
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        rows={4}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={`${inputClass} resize-y ${error ? 'border-ember' : 'border-mist'}`}
        {...props}
      />
      {footer ? <div className="mt-1.5 text-sm text-haze">{footer}</div> : null}
    </FieldFrame>
  );
}

/**
 * Big, glove-sized single choice. Native radios underneath, so arrow keys and screen readers
 * work as expected.
 */
export function ChoiceGroup<V extends string>({
  label,
  hint,
  error,
  options,
  value,
  onChange,
  columns = 3,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  options: { value: V; label: string }[];
  value: V | undefined;
  onChange: (value: V) => void;
  columns?: 2 | 3 | 4;
}) {
  const id = useId();
  const grid = { 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4' }[columns];
  return (
    <fieldset aria-describedby={describedBy(id, hint, error)}>
      <legend className="font-semibold">{label}</legend>
      {hint ? (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-haze">
          {hint}
        </p>
      ) : null}
      <div className={`mt-2 grid gap-2 ${grid}`}>
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              className={`relative flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-field border-2 px-3 py-2 text-center font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-lamp ${
                checked
                  ? 'border-frost bg-frost text-night'
                  : 'border-mist bg-night hover:border-haze'
              }`}
            >
              <input
                type="radio"
                name={id}
                value={option.value}
                checked={checked}
                onChange={() => {
                  onChange(option.value);
                }}
                className="sr-only"
              />
              {checked ? <CheckIcon size={18} /> : null}
              {option.label}
            </label>
          );
        })}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

/** Several choices, e.g. job types. */
export function CheckGroup<V extends string>({
  label,
  hint,
  error,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  options: { value: V; label: string }[];
  value: V[];
  onChange: (value: V[]) => void;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={describedBy(id, hint, error)}>
      <legend className="font-semibold">{label}</legend>
      {hint ? (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-haze">
          {hint}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = value.includes(option.value);
          return (
            <label
              key={option.value}
              className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-full border-2 px-4 font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-lamp ${
                checked ? 'border-frost bg-frost text-night' : 'border-mist hover:border-haze'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => {
                  onChange(
                    checked
                      ? value.filter((item) => item !== option.value)
                      : [...value, option.value],
                  );
                }}
                className="sr-only"
              />
              {checked ? <CheckIcon size={18} /> : null}
              {option.label}
            </label>
          );
        })}
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </fieldset>
  );
}

/** One checkbox with a sentence, for confirmations like "I am 18 or older". */
export function ConfirmBox({
  label,
  checked,
  onChange,
  error,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div>
      <label
        htmlFor={id}
        className="flex min-h-12 cursor-pointer items-center gap-3 rounded-field py-1"
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => {
            onChange(event.target.checked);
          }}
          className="peer sr-only"
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <span
          aria-hidden="true"
          className={`grid size-7 shrink-0 place-items-center rounded-md border-2 peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-lamp ${
            checked ? 'border-frost bg-frost text-night' : 'border-haze'
          }`}
        >
          {checked ? <CheckIcon size={18} /> : null}
        </span>
        <span className="font-semibold">{label}</span>
      </label>
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
