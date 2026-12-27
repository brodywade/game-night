import { Chess } from 'chess.js';

/** Well-known opening lines. Every position along the way counts as book. */
const LINES = `
Italian Game|e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O
Italian Game|e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+
Evans Gambit|e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5
Two Knights Defense|e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5
Two Knights Defense|e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O
Ruy Lopez|e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3
Ruy Lopez, Exchange|e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6
Ruy Lopez, Berlin Defense|e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5
Scotch Game|e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7
Scotch Game|e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7
Four Knights Game|e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6
Petrov Defense|e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3
Philidor Defense|e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7
Vienna Game|e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4
Vienna Game|e4 e5 Nc3 Nc6 Bc4 Nf6 d3
King's Gambit|e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5
King's Gambit Declined|e4 e5 f4 Bc5 Nf3 d6
Bishop's Opening|e4 e5 Bc4 Nf6 d3 Nc6 Nf3
Center Game|e4 e5 d4 exd4 Qxd4 Nc6 Qe3 Nf6
Sicilian, Najdorf|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6
Sicilian, Najdorf|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Be7
Sicilian, Dragon|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6
Sicilian, Classical|e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 Nc6 Bg5 e6
Sicilian, Sveshnikov|e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6
Sicilian, Taimanov|e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6
Sicilian, Accelerated Dragon|e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6 c4 Bg7 Be3 Nf6
Sicilian, Rossolimo|e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7
Sicilian, Moscow|e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O
Sicilian, Alapin|e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6
Sicilian, Alapin|e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3
Sicilian, Closed|e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6
Smith-Morra Gambit|e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6
French Defense, Advance|e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6
French Defense, Winawer|e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7
French Defense, Classical|e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7
French Defense, Tarrasch|e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6
French Defense, Exchange|e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3
Caro-Kann, Advance|e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5
Caro-Kann, Classical|e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6
Caro-Kann, Exchange|e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6
Scandinavian Defense|e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6
Scandinavian Defense|e4 d5 exd5 Nf6 d4 Nxd5 Nf3
Pirc Defense|e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O
Modern Defense|e4 g6 d4 Bg7 Nc3 d6
Alekhine's Defense|e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4
Queen's Gambit Declined|d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6
Queen's Gambit Declined, Exchange|d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3 Be7
Queen's Gambit Accepted|d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6
Slav Defense|d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5
Semi-Slav Defense|d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5
Tarrasch Defense|d4 d5 c4 e6 Nc3 c5 cxd5 exd5 Nf3 Nc6 g3
Catalan Opening|d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4
London System|d4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6
London System|d4 Nf6 Bf4 e6 e3 d5 Nf3 Bd6 Bg3 O-O
London System|d4 d5 Nf3 Nf6 Bf4 c5 e3 Nc6
Colle System|d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3
Trompowsky Attack|d4 Nf6 Bg5 e6 e4 h6 Bxf6 Qxf6
Blackmar-Diemer Gambit|d4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3
Nimzo-Indian Defense|d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O
Nimzo-Indian Defense|d4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3
Queen's Indian Defense|d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7 O-O O-O
Bogo-Indian Defense|d4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7
King's Indian Defense|d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7
Grünfeld Defense|d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5
Modern Benoni|d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6
Benko Gambit|d4 Nf6 c4 c5 d5 b5 cxb5 a6
Budapest Gambit|d4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6
Dutch Defense|d4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4
Englund Gambit|d4 e5 dxe5 Nc6 Nf3 Qe7
English Opening|c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5
English Opening|c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6
English Opening|c4 Nf6 Nc3 e6 e4 d5
Réti Opening|Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7 O-O O-O
King's Indian Attack|Nf3 d5 g3 Nf6 Bg2 c6 O-O Bg4 d3
Bird's Opening|f4 d5 Nf3 Nf6 e3 g6
Nimzo-Larsen Attack|b3 e5 Bb2 Nc6 e3 Nf6
`;

/** A position without its move counters, so different move orders meet. */
export const keyOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

let book: Map<string, string> | undefined;
/** Position to opening name. Where several lines share a position, the first one names it. */
export function openings(): Map<string, string> {
  if (book) return book;
  book = new Map();
  for (const line of LINES.trim().split('\n')) {
    const [name, moves] = line.split('|'), game = new Chess();
    moves.split(' ').forEach((san, i) => {
      game.move(san);
      const key = keyOf(game.fen());
      // The first moves belong to too many openings to name just one.
      if (!book!.get(key)) book!.set(key, i > 2 ? name : '');
    });
  }
  return book;
}
