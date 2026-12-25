import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { siteOrigin } from '@/lib/site-seo';

/**
 * The login page is a client component, which cannot export metadata, so without this it
 * showed the root layout's English title in every language.
 */
export async function generateMetadata({ params }: { params: { locale: string } }): Promise<Metadata> {
  const { locale } = params;
  const login = await getTranslations({ locale, namespace: 'login' });
  const home = await getTranslations({ locale, namespace: 'home' });
  const origin = siteOrigin(headers().get('host'));
  return {
    title: `${login('title')} | KaziSpace`,
    description: home('meta.description'),
    // `?redirect=` and `?mode=` variants are the same page to a search engine.
    alternates: origin ? { canonical: `${origin}/${locale}/login` } : undefined,
  };
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
