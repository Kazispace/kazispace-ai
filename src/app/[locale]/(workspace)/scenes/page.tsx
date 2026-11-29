import { ScenesPage } from '@/components/destinations/scenes-page';

/** The Scenes destination (KAZI-1485, kazispace-ui D36; KAZI-1502: Scenario English's scene list). */
export default function ScenesRoutePage({ params }: { params: { locale: string } }) {
  return <ScenesPage locale={params.locale} />;
}
