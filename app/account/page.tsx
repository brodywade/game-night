import type { Metadata } from 'next';
import { AccountForm, SignOut } from '@/components/account-form.tsx';
import { Header } from '@/components/header.tsx';
import { catalog, type GameId } from '@/lib/games/catalog.ts';
import { getStats } from '@/lib/rooms.ts';
import { getUser } from '@/lib/user.ts';

export const metadata: Metadata = { title: 'Account' };

export default async function Page() {
  const user = await getUser();
  if (!user) return <><Header user={null} /><main className="account"><AccountForm /></main></>;
  const stats = await getStats(user.id);
  return (
    <><Header user={user.name} />
      <main className="account">
        <h1>{user.name}</h1>
        <p className="muted">{user.email}</p>
        <table className="stats">
          <thead><tr><th scope="col">Game</th><th scope="col">Won</th><th scope="col">Lost</th><th scope="col">Drawn</th></tr></thead>
          <tbody>
            {(Object.keys(catalog) as GameId[]).map((id) => {
              const row = stats.find((s) => s.game === id);
              return <tr key={id}><th scope="row">{catalog[id].name}</th><td>{row?.wins ?? 0}</td><td>{row?.losses ?? 0}</td><td>{row?.draws ?? 0}</td></tr>;
            })}
          </tbody>
        </table>
        <SignOut />
      </main></>
  );
}
