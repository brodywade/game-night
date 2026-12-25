import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Header } from '@/components/header.tsx';
import { RoomScreen } from '@/components/room-screen.tsx';
import { catalog } from '@/lib/games/catalog.ts';
import { getRoomInfo, normalizeCode } from '@/lib/rooms.ts';
import { getUser } from '@/lib/user.ts';

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const code = normalizeCode((await params).code);
  const info = await getRoomInfo(code);
  if (!info) return { title: 'Room not found' };
  const title = `${catalog[info.game].name} room ${code}`;
  return { title, robots: { index: false }, openGraph: { title: `Join my ${catalog[info.game].name} game`, description: `Room ${code} on Game Night` } };
}

export default async function Page({ params }: Props) {
  const code = normalizeCode((await params).code);
  if (!(await getRoomInfo(code))) notFound();
  const user = await getUser();
  return <><Header user={user?.name ?? null} /><RoomScreen key={code} code={code} accountName={user?.name ?? null} /></>;
}
