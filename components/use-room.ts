'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomView } from '@/lib/rooms.ts';

export type Act = (action: Record<string, unknown>) => Promise<boolean>;

/** Keeps a room in sync: live updates in, actions out. */
export function useRoom(code: string) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<'connecting' | 'live' | 'gone'>('connecting');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState(0);
  const source = useRef<EventSource | null>(null);

  // Responses and live updates can cross paths, so never step backwards.
  const receive = useCallback((next: RoomView) => setRoom((now) => (now && now.version > next.version ? now : next)), []);

  useEffect(() => {
    const events = new EventSource(`/api/rooms/${code}/stream`);
    source.current = events;
    events.onmessage = (e) => {
      setStatus('live');
      receive(JSON.parse(e.data));
    };
    events.addEventListener('gone', () => {
      events.close();
      setStatus('gone');
    });
    events.onerror = () => {
      if (events.readyState !== EventSource.CLOSED) return setStatus('connecting');
      // A refused connection is not retried by the browser. Find out why, then retry ourselves.
      setStatus('connecting');
      setTimeout(() => source.current === events && setSession((n) => n + 1), 3000);
    };
    return () => {
      events.close();
      if (source.current === events) source.current = null;
    };
  }, [code, session, receive]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(timer);
  }, [error]);

  const act: Act = useCallback(async (action) => {
    // The first join sets the cookie that identifies this browser, so the stream must restart with it.
    const joining = action.type === 'join';
    if (joining) source.current?.close();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/rooms/${code}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
      });
      const data = await response.json();
      if (response.status === 404) setStatus('gone');
      if (!response.ok) {
        setError(data.error);
        return false;
      }
      receive(data);
      return true;
    } catch {
      setError('Could not reach the server. Check your connection and try again.');
      return false;
    } finally {
      setBusy(false);
      if (joining) setSession((n) => n + 1);
    }
  }, [code, receive]);

  return { room, status, error, busy, act };
}
