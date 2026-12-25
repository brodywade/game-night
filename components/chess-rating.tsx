'use client';
import { useEffect, useState } from 'react';
import type { ChessView } from '@/lib/games/chess.ts';
import type { Rating } from '@/lib/games/chess-rating.ts';
import type { RoomView } from '@/lib/rooms.ts';

type Review = { white: Rating | null; black: Rating | null };

/** Reviews the finished game in the browser, so it costs the server nothing. */
function useReview(moves: string) {
  const [review, setReview] = useState<Review | null>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false;
    setReview(null);
    setProgress(0);
    setFailed(false);
    (async () => {
      const engine = await import('@/lib/games/chess-rating.ts');
      const run = engine.review(moves ? moves.split(' ') : []);
      while (!stopped) {
        const step = run.next();
        if (step.done) return setReview({ white: engine.rate(step.value, 'white'), black: engine.rate(step.value, 'black') });
        setProgress(step.value);
        await new Promise((resolve) => setTimeout(resolve));
      }
    })().catch((error) => {
      console.error(error);
      if (!stopped) setFailed(true);
    });
    return () => { stopped = true; };
  }, [moves]);
  return { review, progress, failed };
}

const likely = ({ low, high }: Rating) => (low === high ? `around ${low}` : low <= 100 ? `${high} or lower` : high >= 2000 ? `${low} or higher` : `${low} to ${high}`);

/** The rating each person played at. Bots are left out, since theirs is known. */
export function ChessRating({ room }: { room: RoomView }) {
  const s = room.state as ChessView;
  const { review, progress, failed } = useReview(s.moves.join(' '));
  const people = (['white', 'black'] as const)
    .map((side) => ({ side, seat: room.seats.find((p) => p.id === s[side]) }))
    .filter(({ seat }) => !seat?.bot)
    .sort((a, b) => Number(b.seat?.id === room.you) - Number(a.seat?.id === room.you));
  if (failed) return <p className="played muted">The moves couldn’t be reviewed this time.</p>;
  return (
    <section className="played" aria-label="Rating for this game" aria-busy={!review}>
      {!review ? (
        <><p className="muted">Reviewing the moves…</p><progress value={progress} aria-label="Reviewing the moves" /></>
      ) : people.map(({ side, seat }) => {
        const r = review[side], you = seat?.id === room.you;
        return (
          <div key={side}>
            <span>{you ? 'You' : seat?.name ?? 'Player'} played at</span>
            <strong>{r ? r.rating : '–'}</strong>
            <span className="muted">{r ? `Likely ${likely(r)}, from ${r.moves} moves` : 'Too few moves to tell'}</span>
          </div>
        );
      })}
    </section>
  );
}
