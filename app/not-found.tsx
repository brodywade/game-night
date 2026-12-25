import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="notice"><h1>Nothing here</h1><p>Check the room code, or start a new room.</p><Link className="btn primary" href="/">Go to Game Night</Link></main>
  );
}
