import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import {
  BookOpen,
  Brain,
  ChartNoAxesColumnIncreasing,
  CircleCheckBig,
  Drama,
  Globe,
  GraduationCap,
  Headphones,
  MessageCircle,
  Mic,
  RefreshCw,
  Repeat,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';

import { HomeCtas } from '@/components/home/home-ctas';
import { HomeFooter, HomeLogo } from '@/components/home/home-frame';
import { SamplePassport } from '@/components/home/sample-passport';
import { LatestUpdates } from '@/components/home/latest-updates';
import { LocaleSwitcher } from '@/components/locale/locale-switcher';
import { BRAND, CHINA_HERO_PHOTO, examsFor, factFor, miniProgramFor, pickHomeCover, webAddressFor, type HomepageSite } from '@/lib/homepage-site';
import { GUIDE_PATH, type ArticleCard } from '@/lib/guide';
import { cn } from '@/lib/utils';

type HomeItem = { id: string; Icon: LucideIcon };

const NAV = [
  { href: '#features', key: 'nav.features' },
  { href: '#tech', key: 'nav.tech' },
  { href: '#modes', key: 'nav.modes' },
] as const;
const CHINA_NAV = [
  { href: '#features', key: 'china.nav.agent' },
  { href: '#modes', key: 'china.nav.modes' },
  { href: '#progress', key: 'china.nav.progress' },
  { href: '#tech', key: 'china.nav.tech' },
] as const;

/**
 * KAZI-1245: the public homepage (kazispace-ui Homepage pattern, decision D30); KAZI-1562 redraws
 * it to Homepage 0.5 (D58). Not a chat and no product functions: what KaziSpace is, the way in, and the company,
 * contact and legal facts for the site it is served on.
 * Homepage 0.12 (D89): the China site leads with the learning agent, before that with levels (D79) (`home.china.*`), with sections of its own for the
 * Ability passport and the founder, six ways to practise, and no drawn cover.
 */
export async function Homepage({
  locale,
  site,
  production,
  articles = [],
}: {
  locale: string;
  site: HomepageSite;
  /** Production leaves a missing fact out; a preview shows its placeholder (Homepage 0.2). */
  production: boolean;
  /** The China site's published articles, newest first (Homepage 0.11). With none, there is no section and no link. */
  articles?: ArticleCard[];
}) {
  const t = await getTranslations({ locale, namespace: 'home' });
  // The example passport uses the app's own names (China site).
  const tExam = await getTranslations({ locale, namespace: 'exam' });
  const tAbility = await getTranslations({ locale, namespace: 'english.ability' });
  const mini = miniProgramFor(site);
  const fact = (key: Parameters<typeof factFor>[1]) => factFor(site, key, production);
  const qr = fact('miniProgramQr');
  const web = webAddressFor(site);

  const china = site === 'cn';
  /** Copy the China site words its own way. */
  const own = (key: string) => t(china ? `china.${key}` : key);

  // The China site's Chinese pages put the Chinese name beside the logo, which says KAZI SPACE (Homepage 0.10, D85).
  const brand = china ? t('china.brand') : BRAND;

  // KAZI-1562 (kazispace-ui Homepage 0.5, D58): few words, much information.
  const features: HomeItem[] = china
    ? [
        { id: 'memory', Icon: Brain },
        { id: 'progress', Icon: TrendingUp },
        { id: 'adaptive', Icon: SlidersHorizontal },
      ]
    : [
        { id: 'micro', Icon: Timer },
        { id: 'adaptive', Icon: SlidersHorizontal },
        { id: 'feedback', Icon: CircleCheckBig },
      ];
  const featuresKey = china ? 'china.agent' : 'features';
  const tech: HomeItem[] = china
    ? [
        { id: 'review', Icon: Repeat },
        { id: 'ladder', Icon: ChartNoAxesColumnIncreasing },
        { id: 'control', Icon: ShieldCheck },
      ]
    : [
        { id: 'native', Icon: Sparkles },
        { id: 'memory', Icon: Brain },
        { id: 'react', Icon: RefreshCw },
      ];
  // The China site has no personal radio (D70), so no host and no easy stories: Buddy Dialogue (D71) instead,
  // and since Homepage 0.9 Level Sprint, Easy Listening and English search too.
  const modes: HomeItem[] = china
    ? [
        { id: 'sprint', Icon: Timer },
        { id: 'exam', Icon: GraduationCap },
        { id: 'buddy', Icon: Mic },
        { id: 'scenes', Icon: Drama },
        { id: 'listening', Icon: Headphones },
        { id: 'search', Icon: Search },
      ]
    : [
        { id: 'exam', Icon: GraduationCap },
        { id: 'live', Icon: Mic },
        { id: 'stories', Icon: BookOpen },
        { id: 'scenes', Icon: Drama },
      ];
  const exams = examsFor(site);
  const cover = china ? CHINA_HERO_PHOTO : pickHomeCover();

  // Radio's dark look (kazispace-ui D48), as on the tab bar, Radio and Scenes.
  const techSection = (
    <section
      id="tech"
      className="scroll-mt-20 bg-gradient-to-b from-radio-bg-top to-radio-bg-bottom text-radio-text"
      data-testid="home-tech"
    >
      <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
        <h2 className="text-2xl font-semibold">{own('tech.title')}</h2>
        <ul className="grid gap-3 md:grid-cols-3 md:gap-6">
          {tech.map(({ id, Icon }) => (
            <HomeTile key={id} Icon={Icon} title={own(`tech.${id}.title`)} body={own(`tech.${id}.body`)} dark />
          ))}
        </ul>
      </div>
    </section>
  );

  const modesSection = (
    <section id="modes" className="scroll-mt-20">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
        <h2 className="text-2xl font-semibold">{own('modes.title')}</h2>
        {/* Two by two on a phone. On desktop four in one row, or six in two rows of three (China site). */}
        <ul className={cn('grid grid-cols-2 gap-3 md:gap-6', china ? 'md:grid-cols-3' : 'md:grid-cols-4')}>
          {modes.map(({ id, Icon }) => (
            <HomeTile key={id} Icon={Icon} title={own(`modes.${id}.title`)} body={own(`modes.${id}.body`)} stacked />
          ))}
        </ul>
      </div>
    </section>
  );

  return (
    <div className="min-h-screen bg-white text-workspace-text" data-testid="homepage" data-site={site}>
      <header className="sticky top-0 z-30 border-b border-workspace-border bg-white">
        <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-4 py-2 md:gap-6 md:py-3">
          <HomeLogo locale={locale} brand={brand} />
          <nav aria-label={brand} className="ml-auto hidden items-center gap-6 text-sm font-medium text-workspace-secondary md:flex">
            {(china ? CHINA_NAV : NAV).map(({ href, key }) => (
              <a key={href} href={href} className="hover:text-workspace-text">
                {t(key)}
              </a>
            ))}
            <LocaleSwitcher locale={locale} variant="compact" />
          </nav>
          <div className="ml-auto md:ml-0">
            <HomeCtas locale={locale} placement="bar" site={site} />
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 py-10 md:flex-row md:items-center md:gap-16 md:py-16">
          <div className="flex flex-1 flex-col gap-5">
            <span className="text-sm font-medium text-primary" data-testid="home-eyebrow">
              {own('hero.eyebrow')}
            </span>
            <h1 className="text-[30px] font-semibold leading-tight">{own('hero.title')}</h1>
            <p className="max-w-[480px] text-base text-workspace-secondary">{own('hero.body')}</p>
            <HomeCtas locale={locale} placement="hero" site={site} />
            <div className="flex flex-wrap items-center gap-2" data-testid="home-exams">
              <span className="text-[13px] font-medium text-workspace-muted">{own('exams.title')}</span>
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
            {/* KAZI-1250: one of three covers, chosen per request; the China site has one photo of its own. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={cover}
              alt={own('hero.imageAlt')}
              width={640}
              height={640}
              fetchPriority="high"
              data-testid="home-cover"
              className="aspect-square h-auto w-full max-w-[400px] rounded-xl"
            />
          </div>
        </section>

        {articles.length > 0 && <LatestUpdates articles={articles} t={t} />}

        <section id="features" className="scroll-mt-20 bg-workspace-bg">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
            <h2 className="text-2xl font-semibold">{t(`${featuresKey}.title`)}</h2>
            <ul className="grid gap-3 md:grid-cols-3 md:gap-6">
              {features.map(({ id, Icon }) => (
                <HomeTile key={id} Icon={Icon} title={t(`${featuresKey}.${id}.title`)} body={t(`${featuresKey}.${id}.body`)} />
              ))}
            </ul>
          </div>
        </section>

        {/* The China site shows what a level looks like before the technology behind it (Homepage 0.9). */}
        {china ? (
          <>
            {modesSection}
            <section id="progress" className="scroll-mt-20 bg-workspace-bg" data-testid="home-progress">
              <div className="mx-auto flex max-w-[1120px] flex-col gap-8 px-4 py-10 md:flex-row md:items-center md:gap-16 md:py-16">
                <div className="flex flex-1 flex-col gap-4">
                  <h2 className="text-2xl font-semibold">{t('china.progress.title')}</h2>
                  <p className="max-w-[480px] text-base text-workspace-secondary">{t('china.progress.body')}</p>
                  <p className="text-sm text-workspace-secondary">{t('china.progress.note')}</p>
                </div>
                <SamplePassport
                  text={{
                    title: tExam('mode.passport'),
                    sample: t('china.progress.sample'),
                    overall: tAbility('overall'),
                    level: (level) => tAbility('level', { level }),
                    levelNote: tAbility('levelNote'),
                    skill: (id) => tAbility(`modality.${id}`),
                  }}
                />
              </div>
            </section>
            {techSection}
            <section data-testid="home-founder">
              <div className="mx-auto flex max-w-[720px] flex-col gap-4 px-4 py-10 md:py-16 md:text-center">
                <h2 className="text-2xl font-semibold">{t('china.founder.title')}</h2>
                <p className="text-base text-workspace-secondary">{t('china.founder.body')}</p>
              </div>
            </section>
          </>
        ) : (
          <>
            {techSection}
            {modesSection}
          </>
        )}

        <section className="bg-workspace-bg">
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-4 py-10 md:py-16">
            <h2 className="text-2xl font-semibold">{own('platforms.title')}</h2>
            <ul className="grid gap-4 md:grid-cols-2 md:gap-6" data-testid="home-platforms">
              <li className="flex items-center gap-6 rounded-xl border border-workspace-border bg-white p-4 md:p-6">
                <span className="flex flex-1 flex-col gap-2">
                  <Globe className="h-6 w-6" aria-hidden />
                  <span className="text-base font-semibold">{t('platforms.web')}</span>
                  <span className="text-sm text-workspace-secondary">{own('platforms.webBody')}</span>
                  {/* KAZI-1816 (Homepage 0.11.1, row 6): the site's own address, never translated, on every width. */}
                  <a href={web.url} className="text-sm font-medium text-primary hover:underline" data-testid="home-web-address">
                    {web.label}
                  </a>
                </span>
                {/* On desktop, a QR code of that address, so a visitor at a computer can carry the site to their phone. */}
                <span className="hidden flex-col items-center gap-2 md:flex" data-testid="home-web-qr">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={web.qr} alt="" width={96} height={96} className="rounded-md" />
                  <span className="text-xs text-workspace-secondary">{t('platforms.scan')}</span>
                </span>
              </li>
              <li className="flex items-center gap-6 rounded-xl border border-workspace-border bg-white p-4 md:p-6">
                <span className="flex flex-1 flex-col gap-2">
                  <MessageCircle className="h-6 w-6" aria-hidden />
                  <span className="text-base font-semibold">{t(`platforms.${mini}`)}</span>
                  <span className="text-sm text-workspace-secondary">{own('platforms.miniBody')}</span>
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
            <h2 className="text-2xl font-semibold">{own('closing.title')}</h2>
            <HomeCtas locale={locale} placement="closing" site={site} />
          </div>
        </section>
      </main>

      {await HomeFooter({ locale, site, production, column: articles.length > 0 })}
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
