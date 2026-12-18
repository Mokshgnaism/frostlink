// A group is one fog surface with rows inside, separated by a line: not a stack of cards.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronIcon } from './icons.tsx';

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      {title ? <h2 className="mb-2 px-1 text-sm font-semibold text-haze">{title}</h2> : null}
      <div className="divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">{children}</div>
    </section>
  );
}

export function RowLink({
  to,
  icon,
  label,
  value,
}: {
  to: string;
  icon?: ReactNode;
  label: string;
  value?: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-mist/40 focus-visible:-outline-offset-3"
    >
      {icon ? <span className="text-haze">{icon}</span> : null}
      <span className="flex-1 font-semibold">{label}</span>
      {value ? <span className="text-right text-haze">{value}</span> : null}
      <ChevronIcon size={20} className="text-haze" />
    </Link>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="px-4 py-4">{children}</div>;
}
