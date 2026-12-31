/**
 * A small chess engine. Squares are numbered rank * 16 + file, so any step off
 * the board sets a bit in 0x88. White pieces are positive, black negative.
 */
export const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const LETTERS = ' pnbrqk';
const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14], DIAGONAL = [17, 15, -17, -15], STRAIGHT = [16, 1, -16, -1];
const ROYAL = [...DIAGONAL, ...STRAIGHT];
const STEPS = [[], [], KNIGHT, DIAGONAL, STRAIGHT, ROYAL, ROYAL];
const SQUARES = Array.from({ length: 64 }, (_, i) => (i >> 3) * 16 + (i & 7));

// A move packs from, to, the promotion piece and a kind into one number.
export const EN_PASSANT = 1, CASTLE = 2, DOUBLE = 3;
const pack = (from: number, to: number, promotion = 0, kind = 0) => from | (to << 7) | (promotion << 14) | (kind << 17);
export const fromOf = (m: number) => m & 127, toOf = (m: number) => (m >> 7) & 127, promotionOf = (m: number) => (m >> 14) & 7, kindOf = (m: number) => m >> 17;

export const squareName = (sq: number) => 'abcdefgh'[sq & 7] + ((sq >> 4) + 1);
const squareAt = (name: string) => (Number(name[1]) - 1) * 16 + 'abcdefgh'.indexOf(name[0]);
/** Finds a legal move by its squares. */
export const identify = (moves: number[], from: string, to: string, promotion?: string) =>
  moves.find((m) => fromOf(m) === squareAt(from) && toOf(m) === squareAt(to) && (promotionOf(m) ? LETTERS[promotionOf(m)] : undefined) === promotion)!;
export const describe = (m: number) => ({
  from: squareName(fromOf(m)), to: squareName(toOf(m)), ...(promotionOf(m) && { promotion: LETTERS[promotionOf(m)] }),
});

// Random numbers that identify positions, from a fixed seed so searches repeat exactly.
let seed = 0x9e3779b9;
const random = () => {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return seed | 0;
};
const keys = (n: number) => Int32Array.from({ length: n }, random);
const PIECE_LO = keys(13 * 128), PIECE_HI = keys(13 * 128), CASTLE_LO = keys(16), CASTLE_HI = keys(16), EP_LO = keys(129), EP_HI = keys(129);
const SIDE_LO = random(), SIDE_HI = random();

/** Castling rights that survive a move touching each square. */
const KEEPS = new Uint8Array(128).fill(15);
KEEPS[0] = 13; KEEPS[7] = 14; KEEPS[4] = 12; KEEPS[112] = 7; KEEPS[119] = 11; KEEPS[116] = 3;

/** Bonus for each piece on each square, seen from white's side, for the middlegame and the endgame. */
const MIDDLE = new Int16Array(7 * 128), END = new Int16Array(7 * 128);
for (const sq of SQUARES) {
  const file = sq & 7, rank = sq >> 4, f = Math.min(file, 7 - file), r = Math.min(rank, 7 - rank);
  const set = (piece: number, middle: number, end: number) => { MIDDLE[piece * 128 + sq] = middle; END[piece * 128 + sq] = end; };
  set(P, 85 + [0, 0, 2, 8, 20, 40, 80, 0][rank] + (f === 3 ? (rank === 1 ? -18 : rank >= 3 ? 20 : 8) : f === 2 && rank === 3 ? 10 : 0), 110 + [0, 0, 3, 10, 22, 45, 80, 0][rank]);
  set(N, 330 - 42 + 11 * f + 11 * r + (rank >= 3 && rank <= 5 && f >= 2 ? 10 : 0), 300 - 40 + 10 * f + 10 * r);
  set(B, 345 - 14 + 4 * f + 5 * r - (rank === 0 ? 8 : 0), 315 - 10 + 3 * f + 3 * r);
  set(R, 470 + 3 * f + (rank === 6 ? 20 : 0), 540 + (rank === 6 ? 15 : 0));
  set(Q, 980 - 4 + 2 * f + 2 * r, 1000 - 20 + 8 * f + 8 * r);
  set(K, rank === 0 ? [22, 32, 12, -8, 0, -4, 34, 24][file] : -25 - 25 * Math.min(rank, 4), -35 + 11 * f + 11 * r);
}
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const PASSED_MIDDLE = [0, 0, 5, 10, 25, 50, 80, 0], PASSED_END = [0, 8, 14, 30, 55, 95, 150, 0];
const MOBILITY = [0, 0, 4, 4, 2, 1, 0], MOBILITY_END = [0, 0, 3, 4, 4, 3, 0], USUAL = [0, 0, 4, 6, 7, 13, 0];
export const WORTH = [0, 100, 325, 335, 500, 975, 10_000];

export const MATE = 30_000;
/** From here on a game is simply won. */
export const WON = 1500;
/** Moves scoring no more than this only have a rough score, which may flatter them. */
export const cutoff = (top: number, margin: number) => Math.min(top, WON) - margin;

export class Position {
  board = new Int8Array(128); side = 1; castling = 0; ep = 128; quiet = 0; lo = 0; hi = 0;
  kings = [0, 0]; // white, black
  private undos: number[] = [];

  constructor(fen: string) {
    const [rows, side, castling, ep, quiet] = fen.split(' ');
    rows.split('/').forEach((row, i) => {
      let sq = (7 - i) * 16;
      for (const ch of row) {
        if (ch >= '1' && ch <= '8') sq += Number(ch);
        else this.put(sq++, LETTERS.indexOf(ch.toLowerCase()) * (ch === ch.toLowerCase() ? -1 : 1));
      }
    });
    this.side = side === 'w' ? 1 : -1;
    for (const ch of castling) this.castling |= { K: 1, Q: 2, k: 4, q: 8 }[ch] ?? 0;
    // Only kept when a pawn can use it, so equal positions always get equal keys.
    if (ep !== '-' && this.epUsable(squareAt(ep), this.side)) this.ep = squareAt(ep);
    this.quiet = Number(quiet);
    this.lo ^= CASTLE_LO[this.castling] ^ EP_LO[this.ep] ^ (this.side < 0 ? SIDE_LO : 0);
    this.hi ^= CASTLE_HI[this.castling] ^ EP_HI[this.ep] ^ (this.side < 0 ? SIDE_HI : 0);
  }

  private epUsable(ep: number, side: number) {
    return [ep - 16 * side - 1, ep - 16 * side + 1].some((sq) => !(sq & 0x88) && this.board[sq] === P * side);
  }

  private put(sq: number, piece: number) {
    this.board[sq] = piece;
    this.lo ^= PIECE_LO[(piece + 6) * 128 + sq];
    this.hi ^= PIECE_HI[(piece + 6) * 128 + sq];
    if (piece === K) this.kings[0] = sq;
    else if (piece === -K) this.kings[1] = sq;
  }
  private lift(sq: number) {
    const piece = this.board[sq];
    this.lo ^= PIECE_LO[(piece + 6) * 128 + sq];
    this.hi ^= PIECE_HI[(piece + 6) * 128 + sq];
    this.board[sq] = 0;
  }

  attacked(sq: number, by: number): boolean {
    const b = this.board, back = sq - 16 * by;
    if (!((back - 1) & 0x88) && b[back - 1] === P * by) return true;
    if (!((back + 1) & 0x88) && b[back + 1] === P * by) return true;
    for (let i = 0; i < 8; i++) {
      const n = sq + KNIGHT[i];
      if (!(n & 0x88) && b[n] === N * by) return true;
      const step = ROYAL[i], slider = i < 4 ? B : R;
      let to = sq + step;
      if (!(to & 0x88) && b[to] === K * by) return true;
      for (; !(to & 0x88); to += step) {
        const piece = b[to] * by;
        if (piece === slider || piece === Q) return true;
        if (b[to]) break;
      }
    }
    return false;
  }
  inCheck(side = this.side) { return this.attacked(this.kings[side > 0 ? 0 : 1], -side); }

  /** Moves that follow the pieces' rules. Some may leave the king in check, which `make` refuses. */
  moves(capturesOnly = false): number[] {
    const b = this.board, side = this.side, list: number[] = [];
    for (let i = 0; i < 64; i++) {
      const from = SQUARES[i], piece = b[from] * side;
      if (piece <= 0) continue;
      if (piece === P) {
        const last = side > 0 ? 7 : 0, home = side > 0 ? 1 : 6, one = from + 16 * side;
        const add = (to: number, kind = 0) => {
          if (to >> 4 !== last) return void list.push(pack(from, to, 0, kind));
          list.push(pack(from, to, Q));
          if (!capturesOnly) list.push(pack(from, to, N), pack(from, to, R), pack(from, to, B));
        };
        if (!b[one] && (!capturesOnly || one >> 4 === last)) {
          add(one);
          if (from >> 4 === home && !b[one + 16 * side]) list.push(pack(from, one + 16 * side, 0, DOUBLE));
        }
        for (let to = one - 1; to <= one + 1; to += 2) {
          if (to & 0x88) continue;
          if (b[to] * side < 0) add(to);
          else if (to === this.ep) add(to, EN_PASSANT);
        }
        continue;
      }
      const steps = STEPS[piece], slides = piece >= B && piece <= Q;
      for (let j = 0; j < steps.length; j++) {
        for (let to = from + steps[j]; !(to & 0x88); to += steps[j]) {
          const there = b[to] * side;
          if (there > 0) break;
          if (there < 0 || !capturesOnly) list.push(pack(from, to));
          if (there || !slides) break;
        }
      }
      if (piece === K && !capturesOnly) {
        const rights = side > 0 ? this.castling : this.castling >> 2;
        if (rights & 1 && !b[from + 1] && !b[from + 2] && !this.attacked(from, -side) && !this.attacked(from + 1, -side)) list.push(pack(from, from + 2, 0, CASTLE));
        if (rights & 2 && !b[from - 1] && !b[from - 2] && !b[from - 3] && !this.attacked(from, -side) && !this.attacked(from - 1, -side)) list.push(pack(from, from - 2, 0, CASTLE));
      }
    }
    return list;
  }

  /** Plays a move, or returns false and changes nothing when it leaves the king in check. */
  make(m: number): boolean {
    const from = fromOf(m), to = toOf(m), kind = kindOf(m), side = this.side, piece = this.board[from], taken = this.board[to];
    this.undos.push(m, taken, this.castling, this.ep, this.quiet, this.lo, this.hi);
    if (taken) this.lift(to);
    this.lift(from);
    this.put(to, promotionOf(m) ? promotionOf(m) * side : piece);
    if (kind === EN_PASSANT) this.lift(to - 16 * side);
    else if (kind === CASTLE) {
      const right = to > from;
      this.lift(right ? to + 1 : to - 2);
      this.put(right ? to - 1 : to + 1, R * side);
    }
    this.quiet = taken || piece === P * side ? 0 : this.quiet + 1;
    this.turnOver(this.castling & KEEPS[from] & KEEPS[to], kind === DOUBLE && this.epUsable(to - 16 * side, -side) ? to - 16 * side : 128);
    if (!this.inCheck(side)) return true;
    this.unmake();
    return false;
  }
  private turnOver(castling: number, ep: number) {
    this.lo ^= CASTLE_LO[this.castling] ^ CASTLE_LO[castling] ^ EP_LO[this.ep] ^ EP_LO[ep] ^ SIDE_LO;
    this.hi ^= CASTLE_HI[this.castling] ^ CASTLE_HI[castling] ^ EP_HI[this.ep] ^ EP_HI[ep] ^ SIDE_HI;
    this.castling = castling;
    this.ep = ep;
    this.side = -this.side;
  }
  unmake() {
    const u = this.undos, hi = u.pop()!, lo = u.pop()!, quiet = u.pop()!, ep = u.pop()!, castling = u.pop()!, taken = u.pop()!, m = u.pop()!;
    const from = fromOf(m), to = toOf(m), side = (this.side = -this.side), kind = kindOf(m);
    const piece = promotionOf(m) ? P * side : this.board[to];
    this.put(from, piece);
    this.board[to] = taken;
    if (kind === EN_PASSANT) this.board[to - 16 * side] = -P * side;
    else if (kind === CASTLE) {
      const right = to > from;
      this.board[right ? to - 1 : to + 1] = 0;
      this.board[right ? to + 1 : to - 2] = R * side;
    }
    this.castling = castling; this.ep = ep; this.quiet = quiet; this.lo = lo; this.hi = hi;
  }
  pass() {
    this.undos.push(this.castling, this.ep, this.quiet, this.lo, this.hi);
    this.quiet++;
    this.turnOver(this.castling, 128);
  }
  unpass() {
    const u = this.undos;
    this.hi = u.pop()!; this.lo = u.pop()!; this.quiet = u.pop()!; this.ep = u.pop()!; this.castling = u.pop()!;
    this.side = -this.side;
  }

  copy() {
    const { board, kings, side, castling, ep, quiet, lo, hi } = this;
    return { board: board.slice(), kings: [...kings], side, castling, ep, quiet, lo, hi, played: this.undos.length };
  }
  /** Goes back to an earlier copy, however many moves were played since. */
  restore({ played, ...copy }: ReturnType<Position['copy']>) {
    Object.assign(this, copy);
    // Moves from before the copy can still be taken back.
    this.undos.length = played;
  }

  legal(): number[] {
    return this.moves().filter((m) => this.make(m) && (this.unmake(), true));
  }

  /** What the side to move wins by capturing on a square, if both sides keep recapturing with their cheapest piece. */
  exchange(sq: number, recaptures?: number[]): number {
    const taken = WORTH[Math.abs(this.board[sq])];
    let first = 0;
    for (const m of recaptures ?? this.moves(true)) {
      if (toOf(m) !== sq || (first && WORTH[Math.abs(this.board[fromOf(m)])] >= WORTH[Math.abs(this.board[fromOf(first)])])) continue;
      if (this.make(m)) { this.unmake(); first = m; }
    }
    if (!first) return 0;
    this.make(first);
    const gain = taken - this.exchange(sq);
    this.unmake();
    return Math.max(0, gain);
  }
  /** The most the side to move can win by capturing a piece better than a pawn. */
  hanging(): number {
    const captures = this.moves(true), squares = new Set(captures.map(toOf));
    let most = 0;
    for (const sq of squares) if (Math.abs(this.board[sq]) > P) most = Math.max(most, this.exchange(sq, captures));
    return most;
  }
  worthOf(m: number) { return WORTH[Math.abs(this.board[toOf(m)])]; }

  /** Pieces other than pawns, which decide whether passing is a safe test. */
  hasPieces(side: number) {
    for (let i = 0; i < 64; i++) {
      const piece = this.board[SQUARES[i]] * side;
      if (piece > P && piece < K) return true;
    }
    return false;
  }

  /** How good the position looks for the side to move, in hundredths of a pawn, without looking ahead. */
  evaluate(): number {
    const b = this.board;
    let middle = 0, end = 0, phase = 0, bishops = 0, blackBishops = 0, white = 0, black = 0, pawns = 0;
    // Per file: how many pawns, and the ones furthest back, for passed and isolated pawns.
    const count = FILES.fill(0), whiteBack = WHITE_BACK.fill(7), blackBack = BLACK_BACK.fill(0);
    for (let i = 0; i < 64; i++) {
      const piece = b[SQUARES[i]];
      if (piece === P) { const f = (i & 7) + 1; count[f]++; pawns++; if (i >> 3 < whiteBack[f]) whiteBack[f] = i >> 3; }
      else if (piece === -P) { const f = (i & 7) + 1; count[f + 10]++; pawns++; if (i >> 3 > blackBack[f]) blackBack[f] = i >> 3; }
    }
    for (let i = 0; i < 64; i++) {
      const sq = SQUARES[i], piece = b[sq];
      if (!piece) continue;
      const side = piece > 0 ? 1 : -1, type = piece * side, own = side > 0 ? 0 : 10, f = (sq & 7) + 1;
      const at = type * 128 + (side > 0 ? sq : sq ^ 112);
      let m = MIDDLE[at], e = END[at];
      phase += PHASE[type];
      if (type !== K) { if (side > 0) white += WORTH[type]; else black += WORTH[type]; }
      if (type === P) {
        const rank = sq >> 4, ahead = side > 0 ? rank : 7 - rank;
        if (!count[own + f - 1] && !count[own + f + 1]) { m -= 12; e -= 14; }
        if (count[own + f] > 1) { m -= 6; e -= 12; }
        const passed = side > 0
          ? !(count[10 + f] && blackBack[f] > rank) && !(count[9 + f] && blackBack[f - 1] > rank) && !(count[11 + f] && blackBack[f + 1] > rank)
          : !(count[f] && whiteBack[f] < rank) && !(count[f - 1] && whiteBack[f - 1] < rank) && !(count[f + 1] && whiteBack[f + 1] < rank);
        if (passed) { m += PASSED_MIDDLE[ahead]; e += PASSED_END[ahead]; }
      } else if (type === K) {
        // Pawns sheltering the king only matter while there is something to hide from.
        const front = sq + 16 * side;
        for (let to = front - 1; to <= front + 1; to++) {
          if (to & 0x88) continue;
          if (b[to] === P * side) m += 12;
          else if (!((to + 16 * side) & 0x88) && b[to + 16 * side] === P * side) m += 6;
          else if (!count[own + (to & 7) + 1]) m -= 14;
        }
      } else {
        const steps = STEPS[type], slides = type !== N;
        let reach = 0;
        for (let j = 0; j < steps.length; j++) {
          for (let to = sq + steps[j]; !(to & 0x88); to += steps[j]) {
            if (b[to] * side > 0) break;
            reach++;
            if (b[to] || !slides) break;
          }
        }
        m += (reach - USUAL[type]) * MOBILITY[type];
        e += (reach - USUAL[type]) * MOBILITY_END[type];
        if (type === B) { if (side > 0) bishops++; else blackBishops++; }
        if (type === R && !count[own + f]) { m += count[10 - own + f] ? 10 : 22; e += 8; }
      }
      middle += m * side;
      end += e * side;
    }
    if (bishops > 1) { middle += 28; end += 45; }
    if (blackBishops > 1) { middle -= 28; end -= 45; }
    // Against a bare king, drive it to the edge and bring your own king closer.
    if (!white !== !black) {
      const winner = white ? 1 : -1, lost = this.kings[white ? 1 : 0], mine = this.kings[white ? 0 : 1], f = lost & 7, r = lost >> 4;
      const apart = Math.abs(f - (mine & 7)) + Math.abs(r - (mine >> 4));
      end += winner * (20 * (6 - Math.min(f, 7 - f) - Math.min(r, 7 - r)) + 8 * (14 - apart));
    }
    // A lone minor piece cannot win.
    if (!pawns && Math.abs(white - black) < 400 && white < 1000 && black < 1000) { middle /= 8; end /= 8; }
    phase = Math.min(phase, 24);
    return Math.trunc((middle * phase + end * (24 - phase)) / 24) * this.side + 10;
  }
}
const FILES = new Uint8Array(20), WHITE_BACK = new Uint8Array(10), BLACK_BACK = new Uint8Array(10);

export type Limits = {
  /** Full moves of lookahead by either side. 0 only looks at the board right after its own move. */
  depth: number;
  /** Positions to look at before settling for the last finished depth. */
  nodes: number;
  /** Moves this much worse than the best still get an exact score. */
  margin: number;
  /** Looks only at these first moves, to compare particular ones. */
  only?: number[];
};
export type Scored = { move: number; score: number };

const RANKS = new Float64Array(256);
const TABLE = 1 << 16, EXACT = 0, AT_LEAST = 1, AT_MOST = 2;
class OutOfNodes {}

export class Search {
  nodes = 0; private limit = 0;
  private lock = new Int32Array(TABLE); private best = new Int32Array(TABLE); private info = new Int32Array(TABLE);
  private killers = new Int32Array(256); private history = new Int32Array(13 * 128);
  private path: number[]; private position: Position; private limits: Limits;

  /** `past` holds every earlier position of the game, so the search knows what would be a repetition. */
  constructor(position: Position, past: Position[], limits: Limits) {
    this.position = position;
    this.limits = limits;
    this.path = past.flatMap((p) => [p.lo, p.hi]);
  }

  /** Scores every legal move, best first. It pauses between moves so a server can do other work. */
  *run(): Generator<void, Scored[]> {
    const p = this.position, { depth: deepest, margin } = this.limits;
    let moves: Scored[] = (this.limits.only ?? p.legal()).map((move) => ({ move, score: 0 }));
    const start = this.path.length, root = p.copy();
    this.path.push(p.lo, p.hi);
    // The shallowest look always finishes, so there is an answer however few nodes are allowed.
    for (let depth = Math.min(1, deepest); depth <= deepest; depth++) {
      const scores: Scored[] = [];
      this.limit = depth > 1 ? this.limits.nodes : Infinity;
      let top = -MATE;
      try {
        for (const { move } of moves) {
          p.make(move);
          const score = deepest ? -this.look(depth - 1, -MATE, -Math.max(-MATE, cutoff(top, margin)), 1, true)
            : p.legal().length ? -p.evaluate() : p.inCheck() ? MATE - 1 : 0;
          p.unmake();
          scores.push({ move, score });
          top = Math.max(top, score);
          yield;
        }
      } catch (error) {
        if (!(error instanceof OutOfNodes)) throw error;
        p.restore(root);
        break;
      }
      moves = scores.sort((a, b) => b.score - a.score);
      if ((moves.length < 2 && !this.limits.only) || Math.abs(top) > MATE - 200) break;
    }
    this.path.length = start;
    return moves;
  }

  /** After a run, the moves it expects to follow `first`, as far as it remembers them. */
  line(first: number, most = 8): number[] {
    const p = this.position, line = [first];
    p.make(first);
    while (line.length < most) {
      const slot = p.lo & (TABLE - 1), next = this.best[slot];
      if (this.lock[slot] !== p.hi || (this.info[slot] & 3) === AT_MOST || !p.legal().includes(next)) break;
      p.make(next);
      line.push(next);
    }
    for (let i = line.length; i--;) p.unmake();
    return line;
  }

  private repeated() {
    const { lo, hi, quiet } = this.position, path = this.path;
    for (let i = path.length - 4, left = quiet - 1; i >= 0 && left > 0; i -= 4, left -= 2) if (path[i] === lo && path[i + 1] === hi) return true;
    return false;
  }

  private order(moves: number[], first: number, ply: number) {
    const b = this.position.board;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i], taken = Math.abs(b[toOf(m)]), mover = b[fromOf(m)];
      const rank = m === first ? 1e9 : taken || promotionOf(m) === Q ? 1e8 + WORTH[taken] * 16 - WORTH[Math.abs(mover)] / 16 + (promotionOf(m) ? 9000 : 0)
        : m === this.killers[ply * 2] ? 9e7 : m === this.killers[ply * 2 + 1] ? 8e7 : this.history[(mover + 6) * 128 + toOf(m)];
      let j = i;
      for (; j && RANKS[j - 1] < rank; j--) { RANKS[j] = RANKS[j - 1]; moves[j] = moves[j - 1]; }
      RANKS[j] = rank;
      moves[j] = m;
    }
    return moves;
  }

  private look(depth: number, alpha: number, beta: number, ply: number, mayPass: boolean): number {
    const p = this.position;
    if (p.quiet >= 100 || this.repeated()) return 0;
    const check = p.inCheck();
    if (check) depth++;
    if (depth <= 0 || ply > 60) return this.settle(alpha, beta, ply);
    if (++this.nodes > this.limit) throw new OutOfNodes();

    const slot = p.lo & (TABLE - 1);
    let first = 0;
    if (this.lock[slot] === p.hi && this.best[slot]) {
      first = this.best[slot];
      const info = this.info[slot], stored = info >> 10, kind = info & 3;
      if (((info >> 2) & 255) >= depth && Math.abs(stored) < MATE - 200
        && (kind === EXACT || (kind === AT_LEAST && stored >= beta) || (kind === AT_MOST && stored <= alpha))) return stored;
    }

    const wide = beta - alpha > 1;
    if (mayPass && !check && !wide && depth >= 3 && p.hasPieces(p.side) && p.evaluate() >= beta) {
      p.pass();
      this.path.push(p.lo, p.hi);
      const score = -this.look(depth - 3, -beta, -beta + 1, ply + 1, false);
      this.path.length -= 2;
      p.unpass();
      if (score >= beta) return beta;
    }

    this.path.push(p.lo, p.hi);
    let best = -MATE, bestMove = 0, tried = 0;
    const before = alpha;
    for (const m of this.order(p.moves(), first, ply)) {
      const quiet = !p.board[toOf(m)] && !promotionOf(m), mover = p.board[fromOf(m)];
      if (!p.make(m)) continue;
      tried++;
      let score: number;
      if (tried === 1) score = -this.look(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        // Later moves are usually worse, so check them quickly and look again only if one surprises.
        const less = quiet && !check && depth >= 3 && tried > 4 ? (tried > 14 ? 2 : 1) : 0;
        score = -this.look(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
        if (score > alpha && (less || score < beta)) score = -this.look(depth - 1, -beta, -alpha, ply + 1, true);
      }
      p.unmake();
      if (score > best) { best = score; bestMove = m; }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        if (quiet) {
          if (this.killers[ply * 2] !== m) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
          this.history[(mover + 6) * 128 + toOf(m)] += depth * depth;
        }
        break;
      }
    }
    this.path.length -= 2;
    if (!tried) return check ? ply - MATE : 0;
    this.lock[slot] = p.hi;
    this.best[slot] = bestMove;
    this.info[slot] = (best << 10) | (Math.min(depth, 255) << 2) | (best >= beta ? AT_LEAST : best <= before ? AT_MOST : EXACT);
    return best;
  }

  /** Plays out captures until things calm down, so no exchange is judged halfway through. */
  private settle(alpha: number, beta: number, ply: number): number {
    const p = this.position;
    if (++this.nodes > this.limit) throw new OutOfNodes();
    const now = p.evaluate();
    if (now >= beta || ply > 90) return now;
    if (now > alpha) alpha = now;
    let best = now;
    for (const m of this.order(p.moves(true), 0, 127)) {
      if (!promotionOf(m) && now + WORTH[Math.abs(p.board[toOf(m)]) || P] + 150 < alpha) continue;
      if (!p.make(m)) continue;
      const score = -this.settle(-beta, -alpha, ply + 1);
      p.unmake();
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }
}
