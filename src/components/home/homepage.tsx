import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import {
  BookOpen,
  Brain,
  CircleCheckBig,
  Drama,
  Globe,
  GraduationCap,
  MessageCircle,
  Mic,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Timer,
  type LucideIcon,
} from 'lucide-react';

import { HomeCtas } from '@/components/home/home-ctas';
import { LocaleSwitcher } from '@/components/locale/locale-switcher';
import { examsFor, factFor, miniProgramFor, pickHomeCover, type HomepageSite } from '@/lib/homepage-site';
import { cn } from '@/lib/utils';

/**
 * KAZI-1245: the public homepage (kazispace-ui Homepage pattern, decision D30); KAZI-1562 redraws
 * it to Homepage 0.5 (D58). Not a chat and no product functions: what KaziSpace is, the way in, and the company,
 * contact and legal facts for the site it is served on.
 */
export async function Homepage({
  locale,
  site,
  production,
}: {
  locale: string;
  site: HomepageSite;
  /** Production leaves a missing fact out; a preview shows its placeholder (Homepage 0.2). */
  production: boolean;
}) {
  const t = await getTranslations({ locale, namespace: 'home' });
  const mini = miniProgramFor(site);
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
  const qr = fact('miniProgramQr');

  // KAZI-1562 (kazispace-ui Homepage 0.5, D58): few words, much information. Every tile is a
  // title and one line.
  const features = [
    { id: 'micro', Icon: Timer },
    { id: 'adaptive', Icon: SlidersHorizontal },
    { id: 'feedback', Icon: CircleCheckBig },
  ] as const;
  const tech = [
    { id: 'native', Icon: Sparkles },
    { id: 'memory', Icon: Brain },
    { id: 'react', Icon: RefreshCw },
  ] as const;
  // KAZI-1733 (Homepage 0.8; D70, D71): the China site has no personal radio, so three ways to practise there,
  // with Live Room as Buddy Dialogue and no easy stories; the international site keeps all four.
  const modes =
    site === 'cn'
      ? ([
          { id: 'exam', Icon: GraduationCap },
          { id: 'buddy', Icon: Mic },
          { id: 'scenes', Icon: Drama },
        ] as const)
      : ([
          { id: 'exam', Icon: GraduationCap },
          { id: 'live', Icon: Mic },
          { id: 'stories', Icon: BookOpen },
          { id: 'scenes', Icon: Drama },
        ] as const);
  const exams = examsFor(site);
  const cover = pickHomeCover();

  return (
    <div className="min-h-screen bg-white text-workspace-text" data-testid="homepage" data-site={site}>
      <header className="sticky top-0 z-30 border-b border-workspace-border bg-white">
        <div className="mx-auto flex max-w-[1120px] items-center gap-6 px-4 py-2 md:py-3">
          {/* The horizontal logo, light-background variant (kazispace-ui D10, Assets — Logo). */}
          <Link href={`/${locale}`} className="shrink-0" data-testid="home-logo">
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
          </Link>
          <nav aria-label="KaziSpace" className="ml-auto hidden items-center gap-6 text-sm font-medium text-workspace-secondary md:flex">
            <a href="#features" className="hover:text-workspace-text">
              {t('nav.features')}
            </a>
            <a href="#tech" className="hover:text-workspace-text">
              {t('nav.tech')}
            </a>
            <a href="#modes" className="hover:text-workspace-text">
              {t('nav.modes')}
            </a>
            <LocaleSwitcher locale={locale} variant="compact" />
          </nav>
          <div className="ml-auto md:ml-0">
            <HomeCtas locale={locale} placement="bar" />
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 py-10 md:flex-row md:items-center md:gap-16 md:py-16">
          <div className="flex flex-1 flex-col gap-5">
            <span className="text-sm font-medium text-primary" data-testid="home-eyebrow">
              {t('hero.eyebrow')}
            </span>
            <h1 className="text-[30px] font-semibold leading-tight">{t('hero.title')}</h1>
            <p className="max-w-[480px] text-base text-workspace-secondary">{t('hero.body')}</p>
            <HomeCtas locale={locale} placement="hero" />
            <div className="flex flex-wrap items-center gap-2" data-testid="home-exams">
              <span className="text-[13px] font-medium text-workspace-muted">{t('exams.title')}</span>
              {exams.map((id) => (
                <span
                  key={id}
                  data-exam={id}
                  className="rounded-full border border-workspace-border bg-white px-3 py-1.5 text-[13px] font-medium text-workspace-secondary"
                >
                  {t(`exams.${id}`)}
                </span>
              ))}
            </div>
          </div>
          <div className="flex justify-center md:w-[400px]">
            {/* KAZI-1250: one of three covers, chosen per request (the page renders per request). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={cover}
              alt={t('hero.imageAlt')}
              width={640}
              height={640}
              fetchPriority="high"
              data-testid="home-cover"
              className="aspect-square h-auto w-full max-w-[400px] rounded-xl"
            />
          </div>
        </section>

        <section id="features" className="scroll-mt-20 bg-workspace-bg">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
            <h2 className="text-2xl font-semibold">{t('features.title')}</h2>
            <ul className="grid gap-3 md:grid-cols-3 md:gap-6">
              {features.map(({ id, Icon }) => (
                <HomeTile key={id} Icon={Icon} title={t(`features.${id}.title`)} body={t(`features.${id}.body`)} />
              ))}
            </ul>
          </div>
        </section>

        {/* Radio's dark look (kazispace-ui D48), as on the tab bar, Radio and Scenes. */}
        <section
          id="tech"
          className="scroll-mt-20 bg-gradient-to-b from-radio-bg-top to-radio-bg-bottom text-radio-text"
          data-testid="home-tech"
        >
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
            <h2 className="text-2xl font-semibold">{t('tech.title')}</h2>
            <ul className="grid gap-3 md:grid-cols-3 md:gap-6">
              {tech.map(({ id, Icon }) => (
                <HomeTile key={id} Icon={Icon} title={t(`tech.${id}.title`)} body={t(`tech.${id}.body`)} dark />
              ))}
            </ul>
          </div>
        </section>

        <section id="modes" className="scroll-mt-20">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
            <h2 className="text-2xl font-semibold">{t(site === 'cn' ? 'modes.titleThree' : 'modes.title')}</h2>
            {/* Two by two on a phone, one row on desktop. Three tiles (China site) sit two then one on a phone,
                the third across the whole row (Homepage 0.8). */}
            <ul
              className={cn(
                'grid grid-cols-2 gap-3 md:gap-6',
                modes.length === 3 ? '[&>li:last-child]:col-span-2 md:grid-cols-3 md:[&>li:last-child]:col-span-1' : 'md:grid-cols-4',
              )}
            >
              {modes.map(({ id, Icon }) => (
                <HomeTile key={id} Icon={Icon} title={t(`modes.${id}.title`)} body={t(`modes.${id}.body`)} stacked />
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-workspace-bg">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
            <h2 className="text-2xl font-semibold">{t('platforms.title')}</h2>
            <ul className="grid gap-4 md:grid-cols-2 md:gap-6" data-testid="home-platforms">
              <li className="flex flex-col gap-2 rounded-xl border border-workspace-border bg-white p-4 md:p-6">
                <Globe className="h-6 w-6" aria-hidden />
                <span className="text-base font-semibold">{t('platforms.web')}</span>
                <span className="text-sm text-workspace-secondary">{t('platforms.webBody')}</span>
              </li>
              <li className="flex items-center gap-6 rounded-xl border border-workspace-border bg-white p-4 md:p-6">
                <span className="flex flex-1 flex-col gap-2">
                  <MessageCircle className="h-6 w-6" aria-hidden />
                  <span className="text-base font-semibold">{t(`platforms.${mini}`)}</span>
                  <span className="text-sm text-workspace-secondary">{t('platforms.miniBody')}</span>
                </span>
                {/* A QR code on desktop; on a phone the mini program opens in its own app. */}
                {qr && (
                  <span className="hidden flex-col items-center gap-2 md:flex">
                    {qr.startsWith('/') ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={qr} alt="" width={96} height={96} className="rounded-md" />
                    ) : (
                      <span className="flex h-24 w-24 items-center justify-center rounded-md bg-gray-100 px-1 text-center text-xs text-workspace-secondary">
                        {qr}
                      </span>
                    )}
                    <span className="text-xs text-workspace-secondary">{t('platforms.scan')}</span>
                  </span>
                )}
              </li>
            </ul>
          </div>
        </section>

        <section>
          <div className="mx-auto flex max-w-[1120px] flex-col items-center gap-6 px-4 py-10 text-center md:py-16">
            <h2 className="text-2xl font-semibold">{t('closing.title')}</h2>
            <HomeCtas locale={locale} placement="closing" />
          </div>
        </section>
      </main>

      <footer className="border-t border-workspace-border bg-workspace-bg" data-testid="home-footer">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 py-10 md:py-12">
          <div className="flex flex-col gap-6 md:flex-row md:gap-12">
            <div className="flex flex-1 flex-col gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/kazispace-logo-horizontal.png"
                alt="KaziSpace"
                width={117}
                height={40}
                loading="lazy"
                className="h-10 w-auto self-start"
              />
              <div className="flex items-center gap-1 text-sm text-workspace-secondary">
                <Globe className="h-4 w-4" aria-hidden />
                <span className="sr-only">{t('footer.language')}</span>
                <LocaleSwitcher locale={locale} variant="compact" />
              </div>
            </div>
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
              {t('footer.copyright', { year: new Date().getFullYear(), company: company ?? 'KaziSpace' })}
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
    </div>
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

/** One tile: an icon, a title and one line (kazispace-ui Homepage 0.5). */
function HomeTile({
  Icon,
  title,
  body,
  dark = false,
  stacked = false,
}: {
  Icon: LucideIcon;
  title: string;
  body: string;
  /** On the technology section's dark background. */
  dark?: boolean;
  /** Icon above the text (the two-by-two mode tiles); otherwise beside it on a phone. */
  stacked?: boolean;
}) {
  return (
    <li
      className={
        (dark
          ? 'border-transparent bg-radio-surface '
          : 'border-workspace-border bg-white ') +
        (stacked ? 'flex flex-col gap-3 ' : 'flex gap-4 md:flex-col md:gap-3 ') +
        'rounded-xl border p-4 md:p-5'
      }
    >
      <span
        className={
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full ' +
          (dark ? 'bg-white/10 text-radio-secondary' : 'bg-blue-50 text-workspace-secondary')
        }
      >
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="flex flex-col gap-1">
        <span className={'text-base font-semibold ' + (dark ? 'text-radio-text' : '')}>{title}</span>
        <span className={'text-sm ' + (dark ? 'text-radio-secondary' : 'text-workspace-secondary')}>{body}</span>
      </span>
    </li>
  );
}
