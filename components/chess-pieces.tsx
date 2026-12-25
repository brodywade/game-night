const paths: Record<string, React.ReactNode> = {
  p: <path d="M22.5 9a5.5 5.5 0 0 1 3.6 9.7c2.7 1.4 4.4 3.9 4.4 6.3h-4c.4 4.5 2.5 7.5 6 10V38h-20v-3c3.5-2.5 5.6-5.5 6-10h-4c0-2.4 1.7-4.9 4.4-6.3A5.5 5.5 0 0 1 22.5 9z" />,
  r: <path d="M11 8h5v4h4V8h5v4h4V8h5v9l-4 3.5V30l3 3v5H12v-5l3-3v-9.5L11 17z" />,
  n: <path d="M20 7l3 4c7 1.5 11 8 11 17v10H13v-3c0-6 6-8.5 7-14l-7 4.5-4-4L15 13z" />,
  b: <><path d="M22.5 6a3 3 0 0 1 2.2 5c4.3 3.5 6.8 7 6.8 11.5 0 3.3-1.7 6-4 7.5h-10c-2.3-1.5-4-4.2-4-7.5 0-4.5 2.5-8 6.8-11.5a3 3 0 0 1 2.2-5zM14 33h17l3 5H11z" /><path d="M22.5 16v9M18.5 20h8" fill="none" /></>,
  q: <path d="M8 13l7 8 2-12 5.5 11L28 9l2 12 7-8-4 17H12zM12 33h21l1.5 5h-24z" />,
  k: <><path d="M21 5h3v3.5h3.5v3H24V15h-3v-3.5h-3.5v-3H21z" /><path d="M22.5 17c2.5-3 13-3.5 13 4 0 4-3 6.5-4.5 9H14c-1.5-2.5-4.5-5-4.5-9 0-7.5 10.5-7 13-4zM13 33h19l1.5 5h-22z" /></>,
};
export const pieceName: Record<string, string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };

/** code is color then type, such as "wn" for a white knight. */
export function Piece({ code }: { code: string }) {
  return <svg className={`piece ${code[0] === 'w' ? 'white' : 'black'}`} viewBox="0 0 45 45" aria-hidden="true">{paths[code[1]]}</svg>;
}
