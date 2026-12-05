import { MessagesPage } from '@/components/destinations/messages-page';

/** The Messages destination (KAZI-1485, kazispace-ui D36; three tabs since D62, KAZI-1603). */
export default function MessagesRoutePage({ params }: { params: { locale: string } }) {
  return <MessagesPage locale={params.locale} />;
}
