// Skeleton loading: grey shapes where the content will be, with one soft sweep (styles.css).
// Screen readers hear "Loading" once, not every block.
import { useTranslation } from 'react-i18next';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton rounded-md ${className}`} />;
}

/** Generic page body: a title line and a few text lines. */
export function PageSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('app.loading')} className="space-y-3 py-6">
      <Skeleton className="h-7 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="mt-6 h-40 w-full rounded-group" />
    </div>
  );
}

/** One feed post: avatar and name, the media block, a caption. */
export function PostSkeleton() {
  return (
    <div aria-hidden="true" className="border-b border-mist py-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3 w-1/4" />
        </div>
      </div>
      <Skeleton className="mt-4 aspect-[16/9] w-full rounded-group" />
      <Skeleton className="mt-4 h-4 w-3/4" />
      <Skeleton className="mt-2 h-3.5 w-1/2" />
    </div>
  );
}

export function FeedSkeleton({ posts = 3 }: { posts?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('app.loading')}>
      <div className="flex gap-4 overflow-hidden py-2">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex w-16 shrink-0 flex-col items-center gap-2">
            <Skeleton className="size-16 rounded-full" />
            <Skeleton className="h-2.5 w-12" />
          </div>
        ))}
      </div>
      {Array.from({ length: posts }, (_, index) => (
        <PostSkeleton key={index} />
      ))}
    </div>
  );
}

/** A list of rows: icon, two lines, a badge. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t('app.loading')}
      className="divide-y divide-mist overflow-hidden rounded-group bg-fog"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 px-4 py-4">
          <Skeleton className="size-10 rounded-lg bg-mist" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2 bg-mist" />
            <Skeleton className="h-3 w-1/3 bg-mist" />
          </div>
        </div>
      ))}
    </div>
  );
}
