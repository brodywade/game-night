'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { createAuthClient } from 'better-auth/react';

const client = createAuthClient();

export function AccountForm() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email')), password = String(data.get('password'));
    setBusy(true);
    setError('');
    const result = creating
      ? await client.signUp.email({ email, password, name: String(data.get('name')).trim() })
      : await client.signIn.email({ email, password });
    setBusy(false);
    if (result.error) return setError(result.error.message ?? 'That did not work. Try again.');
    router.refresh();
  }

  return (
    <form className="account-form" onSubmit={submit}>
      <h1>{creating ? 'Create an account' : 'Sign in'}</h1>
      <p className="muted">Accounts are optional. They keep track of your wins on any device.</p>
      {creating && <label className="field"><span>Name</span><input name="name" required maxLength={16} autoComplete="nickname" /></label>}
      <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
      <label className="field"><span>Password{creating && ' (8 characters or more)'}</span>
        <input name="password" type="password" required minLength={8} autoComplete={creating ? 'new-password' : 'current-password'} /></label>
      <p className="form-error" role="alert">{error}</p>
      <button className="btn primary" disabled={busy}>{creating ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="text-btn" onClick={() => { setCreating(!creating); setError(''); }}>
        {creating ? 'I already have an account' : 'Create an account instead'}
      </button>
    </form>
  );
}

export function SignOut() {
  const router = useRouter();
  return <button className="btn" onClick={async () => { await client.signOut(); router.refresh(); }}>Sign out</button>;
}
