import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';

type Variant = 'lit' | 'quiet' | 'danger';

const base =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-field px-5 font-semibold transition-colors disabled:cursor-not-allowed';

const variants: Record<Variant, string> = {
  // The only lit thing on a screen: its primary action (DESIGN.md, principle 1).
  lit: 'lit text-base',
  quiet: 'bg-mist/60 text-frost hover:bg-mist disabled:text-haze',
  danger: 'bg-ember text-night hover:bg-[#ff9d8a]',
};

export function Button({
  variant = 'quiet',
  wide = false,
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`${base} ${variants[variant]} ${wide ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = 'quiet',
  wide = false,
  className = '',
  children,
  ...props
}: LinkProps & { variant?: Variant; wide?: boolean; children: ReactNode }) {
  return (
    <Link
      className={`${base} ${variants[variant]} ${wide ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </Link>
  );
}

/** A text-only action, for secondary things like "Use a different email". */
export function TextButton({
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button
      type="button"
      className={`min-h-12 px-1 text-left font-semibold text-frost underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp disabled:text-haze disabled:no-underline ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
