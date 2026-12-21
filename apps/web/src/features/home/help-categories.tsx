// Home's four ways to help, like a delivery app's categories: tap one to choose what to give.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { localPrice, useMyMoney } from '../../lib/money.ts';
import { CategoryIcon, HELP_CATEGORIES, lowestPrice } from './catalogue.tsx';

export function HelpCategories() {
  const { t } = useTranslation();
  const money = useMyMoney();
  return (
    <section aria-labelledby="help-categories" className="mt-7">
      <h2 id="help-categories" className="sign text-xl">
        {t('home.giveTitle')}
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {HELP_CATEGORIES.map((category) => (
          <li key={category}>
            <Link
              to={`/help/${category}`}
              className="group flex h-full flex-col gap-3 rounded-group border border-mist bg-fog p-4 transition-colors hover:border-lamp/60 hover:bg-mist/50"
            >
              <span className="grid size-12 place-items-center rounded-field bg-night text-lamp">
                <CategoryIcon category={category} />
              </span>
              <span>
                <span className="block font-semibold">{t(`category.${category}`)}</span>
                <span className="mt-0.5 block text-sm text-haze">
                  {t('help.fromPrice', { price: localPrice(lowestPrice(category), money) })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
