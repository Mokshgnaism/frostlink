// The stories row at the top of Nearby: what is happening now, one tap away. A lit ring (the
// accent) means you can act on it: your open request, an offer for you, a mission with places.
// Never someone else's request or anyone's location (plan §4).
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export interface Story {
  key: string;
  to: string;
  label: string;
  lit: boolean;
  icon: ReactNode;
}

export function Stories({ label, stories }: { label: string; stories: Story[] }) {
  return (
    <nav aria-label={label} className="border-b border-mist pb-4">
      <ul className="flex gap-4 overflow-x-auto pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {stories.map((story) => (
          <li key={story.key} className="shrink-0">
            <Link
              to={story.to}
              className="group flex w-[4.75rem] flex-col items-center gap-1.5 rounded-field"
            >
              <span className="story-ring" data-lit={story.lit}>
                <span className="block rounded-full bg-night p-[3px]">
                  <span className="grid size-16 place-items-center rounded-full bg-fog transition-colors group-hover:bg-mist">
                    {story.icon}
                  </span>
                </span>
              </span>
              <span
                className={`w-full truncate text-center text-xs ${story.lit ? 'text-frost' : 'text-haze'}`}
              >
                {story.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
