import Link from 'next/link';

export function Header({ user }: { user: string | null }) {
  return (
    <header className="site-header">
      <Link href="/" className="brand">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="6" cy="6" r="4" fill="var(--green)" /><rect x="14" y="2" width="8" height="8" rx="1" fill="var(--blue)" />
          <path d="M6 14l4.5 8h-9z" fill="var(--yellow)" /><path d="M18 13l5 5-5 5-5-5z" fill="var(--red)" />
        </svg>
        Game Night
      </Link>
      <Link href="/account" className="quiet-link">{user ?? 'Sign in'}</Link>
    </header>
  );
}
