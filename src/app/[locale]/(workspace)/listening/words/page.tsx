'use client';

import { ListeningWordList } from '@/components/listening/listening-word-list';

/** KAZI-1737: the word list, opened from the word count on History (kazispace-ui easy-listening.md, "Word list"). */
export default function ListeningWordsPage({ params }: { params: { locale: string } }) {
  return <ListeningWordList locale={params.locale} />;
}
