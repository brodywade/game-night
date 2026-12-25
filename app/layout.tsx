import type { Metadata, Viewport } from 'next';
import { Red_Hat_Display } from 'next/font/google';
import './globals.css';

const font = Red_Hat_Display({ subsets: ['latin'], variable: '--font' });

export const metadata: Metadata = {
  title: { default: 'Game Night', template: '%s | Game Night' },
  description: 'Board and card games to play online with friends. Create a room, share the link, play.',
};
export const viewport: Viewport = { themeColor: '#0a0b10', colorScheme: 'dark' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={font.variable}><body>{children}</body></html>;
}
