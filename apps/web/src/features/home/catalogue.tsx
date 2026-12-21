// What a helper can pay for, per help category (21 Dec). Prices are in rupees' worth and shown in
// each person's own currency (lib/money.ts); food starts at the ₹100-worth minimum. Items come
// from the FrostLink/NGO stock. Item names and notes live in locales/en.json under help.items.
import type { ReactNode } from 'react';
import { BlanketIcon, BowlIcon, RideIcon, SweaterIcon } from '../../components/ui/icons.tsx';

export const HELP_CATEGORIES = ['BLANKETS', 'WARM_CLOTHES', 'FOOD', 'TRANSPORT'] as const;
export type HelpCategory = (typeof HELP_CATEGORIES)[number];

export interface CatalogueItem {
  id: string;
  /** Rupees' worth, low and high. 0 and 0 means free. */
  inr: readonly [number, number];
}

export const CATALOGUE: Record<HelpCategory, readonly CatalogueItem[]> = {
  BLANKETS: [
    { id: 'FLEECE', inr: [250, 400] },
    { id: 'WOOL', inr: [600, 1000] },
    { id: 'QUILT', inr: [900, 1500] },
  ],
  WARM_CLOTHES: [
    { id: 'SOCKS_CAP', inr: [100, 200] },
    { id: 'SWEATER', inr: [300, 600] },
    { id: 'JACKET', inr: [700, 1500] },
  ],
  FOOD: [
    { id: 'SNACKS', inr: [100, 150] },
    { id: 'MEAL', inr: [120, 200] },
    { id: 'RATION', inr: [300, 500] },
  ],
  TRANSPORT: [
    { id: 'WALK', inr: [0, 0] },
    { id: 'AUTO', inr: [50, 150] },
    { id: 'CAR', inr: [100, 300] },
  ],
};

/** The cheapest paid item in a category, for "From ₹250" on Home. */
export function lowestPrice(category: HelpCategory): number {
  return Math.min(...CATALOGUE[category].map((item) => item.inr[0]).filter((inr) => inr > 0));
}

export function isHelpCategory(value: string | undefined): value is HelpCategory {
  return HELP_CATEGORIES.includes(value as HelpCategory);
}

export function CategoryIcon({ category, size = 28 }: { category: HelpCategory; size?: number }) {
  const icons: Record<HelpCategory, ReactNode> = {
    BLANKETS: <BlanketIcon size={size} />,
    WARM_CLOTHES: <SweaterIcon size={size} />,
    FOOD: <BowlIcon size={size} />,
    TRANSPORT: <RideIcon size={size} />,
  };
  return icons[category];
}
