import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'KaziSpace — your AI partner for learning English',
  description:
    'Level Sprint: practice that adapts to your level, with instant feedback. For Cambridge English, IELTS, Gaokao, CET-4 and CET-6, and the postgraduate entrance exam.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
