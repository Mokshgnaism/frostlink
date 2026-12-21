// "FrostLink" as a wordmark. In the winter theme "Link" is light blue, as in the picture the
// humans chose (21 Dec); otherwise one colour.
import { useTranslation } from 'react-i18next';
import { WINTER } from '../../theme.ts';

export function BrandName({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  const name = t('app.name');
  const split = name.indexOf('Link');
  if (!WINTER || split <= 0) return <span className={`sign ${className}`}>{name}</span>;
  return (
    <span className={`sign font-bold tracking-tight ${className}`}>
      {name.slice(0, split)}
      <span className="text-sky">{name.slice(split)}</span>
    </span>
  );
}
