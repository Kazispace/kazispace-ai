'use client';

import { PostScreen } from '@/components/messages/post-screen';
import { messageIdOf } from '@/lib/messages/routes';

/** KAZI-1603: a post and its comments (kazispace-ui messages.md, A post). */
export default function PostPage({ params }: { params: { locale: string; id: string } }) {
  return <PostScreen locale={params.locale} id={messageIdOf(params.id)} />;
}
