import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Globe } from 'lucide-react';

import { LocaleSwitcher } from '@/components/locale/locale-switcher';
import { GUIDE_PATH } from '@/lib/guide';
import { BRAND, factFor, type HomepageSite } from '@/lib/homepage-site';

/**
 * The logo and the footer of the pages that open without an account: the homepage and the China site's
 * articles. Moved here from the homepage unchanged, but for the footer's link to the articles (Homepage 0.11).
 */
export function HomeLogo({ locale, brand }: { locale: string; brand: string }) {
  // The China site's Chinese pages put the Chinese name beside the logo, which says KAZI SPACE (Homepage 0.10, D85).
  const name =
    brand === BRAND ? null : (
      <span className="whitespace-nowrap text-base font-semibold text-workspace-text max-[350px]:text-sm md:text-lg" data-testid="home-brand">
        {brand}
      </span>
    );
  return (
    <>
          {/* The horizontal logo, light-background variant (kazispace-ui D10, Assets — Logo). */}
          <Link href={`/${locale}`} className="flex shrink-0 items-center gap-2 max-[350px]:gap-1" data-testid="home-logo">
            {/* A plain <img>, as the app's other brand images: served straight from /public, so it
                never depends on the Next.js image optimizer, which the China image (SAE) lacks.
                The file is the kazispace-ui master resized to 120px tall (3× the 40px slot), as
                the on-dark logo in the chat header is. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/kazispace-logo-horizontal.png"
              alt="KaziSpace"
              width={117}
              height={40}
              fetchPriority="high"
              className="h-9 w-auto md:h-10"
            />
            {name}
          </Link>
    </>
  );
}

/** Async, and awaited by its caller: `{await HomeFooter(...)}`. */
export async function HomeFooter({
  locale,
  site,
  production,
  column,
  languages = true,
}: {
  locale: string;
  site: HomepageSite;
  production: boolean;
  /** Whether to link to the articles: only while one is published. */
  column: boolean;
  /** The language switch: not on a page that has one language. */
  languages?: boolean;
}) {
  const t = await getTranslations({ locale, namespace: 'home' });
  const fact = (key: Parameters<typeof factFor>[1]) => factFor(site, key, production);
  const company = fact('companyName');
  const address = fact('address');
  const email = fact('email');
  const phone = fact('phone');
  const terms = fact('termsUrl');
  const privacy = fact('privacyUrl');
  const icp = fact('icpNumber');
  const psb = fact('psbNumber');
  const psbIcon = fact('psbIcon');
  const aiFiling = fact('aiFilingNumber');
  const chineseName = site === 'cn' && t('china.brand') !== BRAND;

  return (
    <footer className="border-t border-workspace-border bg-workspace-bg" data-testid="home-footer">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 py-10 md:py-12">
        <div className="flex flex-col gap-6 md:flex-row md:gap-12">
          <div className="flex flex-1 flex-col gap-3">
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/kazispace-logo-horizontal.png"
                alt="KaziSpace"
                width={117}
                height={40}
                loading="lazy"
                className="h-10 w-auto"
              />
              {/* Contains 卡兹空间, the name on the site's ICP filing, in full: the filing check compares it with the site. */}
              {chineseName && <span className="text-base font-semibold" data-testid="home-site-name">{t('china.siteName')}</span>}
            </div>
            {languages && (
              <div className="flex items-center gap-1 text-sm text-workspace-secondary">
                <Globe className="h-4 w-4" aria-hidden />
                <span className="sr-only">{t('footer.language')}</span>
                <LocaleSwitcher locale={locale} variant="compact" />
              </div>
            )}
          </div>
          {column && (
            <Link href={GUIDE_PATH} className="text-sm text-workspace-secondary hover:text-workspace-text" data-testid="home-articles-link">
              {t('china.articles.name1')}
            </Link>
          )}
          {/* A column, link or line whose fact is still missing is left out (Homepage 0.2). */}
          {(company || address) && (
            <FooterColumn title={t('footer.company')}>
              {company && <span>{company}</span>}
              {address && <span>{address}</span>}
            </FooterColumn>
          )}
          {(email || phone) && (
            <FooterColumn title={t('footer.contact')}>
              {email && <a href={`mailto:${email}`}>{email}</a>}
              {phone && <span>{phone}</span>}
            </FooterColumn>
          )}
          {(terms || privacy) && (
            <FooterColumn title={t('footer.legal')}>
              {terms && <a href={terms}>{t('footer.terms')}</a>}
              {privacy && <a href={privacy}>{t('footer.privacy')}</a>}
            </FooterColumn>
          )}
        </div>
        <div className="flex flex-col gap-1 text-xs text-workspace-secondary">
          <span>
            {/* A name ending in "." before the sentence's own full stop: "Kazispace Inc.. All" → one stop. */}
            {t('footer.copyright', { year: new Date().getFullYear(), company: company ?? 'KaziSpace' }).replace('..', '.')}
          </span>
          {site === 'cn' && icp && (
            <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer" data-testid="home-icp">
              {icp}
            </a>
          )}
          {site === 'cn' && psb && (
            <a
              href={fact('psbUrl') ?? 'https://beian.mps.gov.cn/'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1"
              data-testid="home-psb"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {psbIcon && <img src={psbIcon} alt="" width={16} height={16} />}
              {psb}
            </a>
          )}
          {site === 'cn' && aiFiling && <span data-testid="home-ai-filing">{aiFiling}</span>}
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 text-sm text-workspace-secondary">
      <span className="text-xs font-medium text-workspace-text">{title}</span>
      {children}
    </div>
  );
}
