'use client';
import { useEffect, useState } from 'react';

/** Remembers the nickname on this device. Falls back to the account name. */
export function useNickname(accountName: string | null) {
  const [name, setName] = useState(accountName?.slice(0, 16) ?? '');
  useEffect(() => {
    const saved = localStorage.getItem('nickname');
    if (saved) setName(saved);
  }, []);
  return [name, (value: string) => {
    setName(value);
    localStorage.setItem('nickname', value);
  }] as const;
}
