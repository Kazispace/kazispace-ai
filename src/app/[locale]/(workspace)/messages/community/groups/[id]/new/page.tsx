'use client';

import { PostForm } from '@/components/messages/post-form';
import { messageIdOf } from '@/lib/messages/routes';

/** KAZI-1603: writing a post in a group (kazispace-ui messages.md, Writing a post). */
export default function PostFormPage({ params }: { params: { locale: string; id: string } }) {
  return <PostForm locale={params.locale} groupId={messageIdOf(params.id)} />;
}
