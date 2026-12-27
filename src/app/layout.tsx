import type { Metadata } from 'next';
import { APP_TITLE } from '@/lib/homepage-site';
import './globals.css';

export const metadata: Metadata = {
  title: APP_TITLE,
  description:
    'Level Sprint: practice that adapts to your level, with instant feedback. For Cambridge English and IELTS.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
