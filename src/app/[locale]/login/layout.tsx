import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { LoginSite } from '@/components/login-site';
import { BRAND, siteForRequest } from '@/lib/homepage-site';
import { homeMetaKeys, siteOrigin } from '@/lib/site-seo';

/**
 * The login page is a client component, which cannot export metadata, so without this it
 * showed the root layout's English title in every language.
 */
export async function generateMetadata({ params }: { params: { locale: string } }): Promise<Metadata> {
  const { locale } = params;
  const home = await getTranslations({ locale, namespace: 'home' });
  const host = headers().get('host');
  const { site } = siteForRequest(host);
  const origin = siteOrigin(host);
  return {
    // The plain word: `login.title` is the page's greeting, which does not say what the page is.
    title: `${home('logIn')} | ${site === 'cn' ? home('china.siteName') : BRAND}`,
    description: home(homeMetaKeys(site).description),
    // `?redirect=` and `?mode=` variants are the same page to a search engine.
    alternates: origin ? { canonical: `${origin}/${locale}/login` } : undefined,
  };
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <LoginSite china={siteForRequest(headers().get('host')).site === 'cn'}>{children}</LoginSite>;
}
