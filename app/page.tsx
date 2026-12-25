import { Header } from '@/components/header.tsx';
import { Home } from '@/components/home.tsx';
import { getUser } from '@/lib/user.ts';

export default async function Page() {
  const user = await getUser();
  return <><Header user={user?.name ?? null} /><Home accountName={user?.name ?? null} /></>;
}
