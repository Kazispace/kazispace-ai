'use client';

import { SavedPosts } from '@/components/messages/saved-posts';

/** KAZI-1603: the posts the user saved (kazispace-ui messages.md, Saved posts). */
export default function SavedPostsPage({ params }: { params: { locale: string } }) {
  return <SavedPosts locale={params.locale} />;
}
