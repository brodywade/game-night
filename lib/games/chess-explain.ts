import { CASTLE, EN_PASSANT, fromOf, K, kindOf, MATE, N, P, type Position, promotionOf, Q, R, squareName, toOf, WORTH } from './chess-engine.ts';

/** One move and what the engine expects after it. */
export type Idea = {
  move: number;
  /** The move itself, then the replies the engine expects. */
  line: number[];
  /** Whether captures have died down by the end of the line, so material can be counted. */
  settled: boolean;
  /** For the side playing the move, in hundredths of a pawn. */
  score: number;
};
export type Case = {
  before: Position; played: Idea; best: Idea;
  /** How far the move fell short, as a share of the winning chances. */
  loss: number;
  /** Winning chances with the best move, and with the one played. */
  top: number; left: number;
  /** Where the opponent has just captured something. */
  retake: number | null;
  /** Something only the label knows, such as the trap a tricky move sets. */
  note: string | null;
  /** The move ended the game in a draw. */
  drawn: boolean;
  san: (moves: number[]) => string[];
};

const NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const PAWN = 80; // the least that counts as winning something
const and = (list: string[]) => (list.length < 3 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const color = (side: number) => (side > 0 ? 'White' : 'Black');
const on = (p: Position, sq: number) => `the ${NAMES[Math.abs(p.board[sq])]} on ${squareName(sq)}`;
const isMate = (score: number) => Math.abs(score) > MATE - 200;
const movesToMate = (score: number) => Math.ceil((MATE - Math.abs(score)) / 2);
const inMoves = (n: number) => (n === 1 ? 'in one move' : `in ${n} moves`);

function after<T>(p: Position, moves: number[], look: () => T): T {
  for (const m of moves) p.make(m);
  const found = look();
  for (const _ of moves) p.unmake();
  return found;
}

/** What the side to move could win by capturing right now, by square. */
export function targets(p: Position): Map<number, number> {
  const captures = p.moves(true).filter((m) => p.board[toOf(m)]), found = new Map<number, number>();
  for (const sq of new Set(captures.map(toOf))) {
    if (Math.abs(p.board[sq]) === K) continue;
    const gain = p.exchange(sq, captures);
    if (gain >= PAWN) found.set(sq, gain);
  }
  return found;
}
/** The same for the side that is not to move. Meaningless in check, so it finds nothing then. */
function threats(p: Position): Map<number, number> {
  if (p.inCheck()) return new Map();
  p.pass();
  const found = targets(p);
  p.unpass();
  return found;
}
function mateNow(p: Position): number | null {
  return p.legal().find((m) => after(p, [m], () => p.inCheck() && !p.legal().length)) ?? null;
}
function mateThreat(p: Position): number | null {
  if (p.inCheck()) return null;
  p.pass();
  const found = mateNow(p);
  p.unpass();
  return found;
}

const count = (p: Position, side: number) => {
  const n = [0, 0, 0, 0, 0, 0, 0];
  for (const piece of p.board) if (piece * side > 0) n[piece * side]++;
  return n;
};
type Trade = { swing: number; won: string[]; lost: string[]; took: number[] };
/** What changes hands over a line, for the side that starts it. Equal trades cancel out. */
function trade(p: Position, idea: Idea): Trade | null {
  if (!idea.settled) return null;
  const side = p.side, mine = count(p, side), theirs = count(p, -side);
  const [mineLeft, theirsLeft] = after(p, idea.line, () => [count(p, side), count(p, -side)]);
  let swing = 0;
  const won: string[] = [], lost: string[] = [], took: number[] = [];
  const gone = [P, N, 3, R, Q].map((type) => ({ type, won: theirs[type] - theirsLeft[type], lost: mine[type] - mineLeft[type] }));
  for (const g of gone) {
    swing += (g.won - g.lost) * WORTH[g.type];
    const even = Math.min(Math.max(0, g.won), Math.max(0, g.lost));
    g.won -= even; g.lost -= even;
  }
  // Knights and bishops are worth much the same.
  const [, n, b] = gone;
  for (const [x, y] of [[n, b], [b, n]]) {
    const even = Math.min(Math.max(0, x.won), Math.max(0, y.lost));
    x.won -= even; y.lost -= even;
  }
  const say = (type: number, n: number) => (n === 1 ? `a ${NAMES[type]}` : `${n} ${NAMES[type]}s`);
  for (const { type, won: w, lost: l } of gone.reverse()) {
    if (w > 0) { won.push(say(type, w)); took.push(...Array(w).fill(type)); }
    if (l > 0) lost.push(say(type, l));
    // A pawn that became something else.
    if (l < 0) won.push(`a new ${NAMES[type]}`);
    if (w < 0) lost.push(`a new ${NAMES[type]} for the other side`);
  }
  return { swing, won, lost, took };
}
const deal = (got: string[], gave: string[]) => (got.length + gave.length > 3 || !got.length ? 'material' : `${and(got)}${gave.length ? ` for ${and(gave)}` : ''}`);

/** Only believes a change in material that the engine's score agrees with. */
function believable(p: Position, idea: Idea, t: Trade | null): t is Trade {
  return !!t && Math.abs(t.swing) >= PAWN && (isMate(idea.score) || (idea.score - p.evaluate()) * Math.sign(t.swing) > Math.abs(t.swing) * 0.4);
}

const material = (p: Position, side: number) => count(p, side).reduce((sum, n, type) => sum + (type < K ? n * WORTH[type] : 0), 0);

/**
 * What a move does for the side playing it, most important first. Each reads on from "It".
 * `sharp` keeps only what wins something or threatens to.
 */
function merits(p: Position, idea: Idea, retake: number | null, sharp = false): string[] {
  const { move } = idea, side = p.side, foe = color(-side), from = fromOf(move), to = toOf(move);
  const piece = Math.abs(p.board[from]), name = NAMES[piece], found: string[] = [];
  const taken = kindOf(move) === EN_PASSANT ? P : Math.abs(p.board[to]);
  const endgame = [...p.board].reduce((sum, x) => sum + (Math.abs(x) > P && Math.abs(x) < K ? WORTH[Math.abs(x)] : 0), 0) < 2700;
  const wasChecked = p.inCheck(), inDanger = threats(p), couldWin = wasChecked ? new Map<number, number>() : targets(p), mateFear = mateThreat(p);
  const t = trade(p, idea), mate = isMate(idea.score) && idea.score > 0;

  p.make(move);
  const checks = p.inCheck(), over = !p.legal().length;
  const stillInDanger = targets(p), wins = threats(p), mateNext = checks ? null : mateThreat(p), answered = mateFear !== null && mateNow(p) === null;
  p.unmake();

  if (over && checks) return ['is checkmate'];
  if (mate) found.push(`forces checkmate ${inMoves(movesToMate(idea.score))}`);
  if (answered) found.push(`stops the threat of checkmate on ${squareName(toOf(mateFear))}`);
  if (promotionOf(move)) found.push(`turns the pawn into a ${NAMES[promotionOf(move)]}`);

  if (!mate) {
    const behind = material(p, side) - material(p, -side), gain = t?.swing ?? 0;
    const wins = behind <= -PAWN && behind + gain < PAWN ? 'win back' : 'win', winsNow = wins.replace('win', 'wins');
    if (taken && retake === to) { if (!sharp) found.push(`takes back on ${squareName(to)}`); }
    else if (believable(p, idea, t) && t.swing > 0 && !promotionOf(move)) {
      if (taken && t.took.length === 1 && t.took[0] === taken && !t.lost.length) found.push(`${winsNow} the ${NAMES[taken]} on ${squareName(to)}`);
      else found.push(taken ? `${winsNow} ${deal(t.won, t.lost)}` : `should ${wins} ${deal(t.won, t.lost)} within a few moves`);
    } else if (taken && !sharp) {
      const level = t && Math.abs(t.swing) < PAWN && stillInDanger.has(to) && Math.abs(WORTH[piece] - WORTH[taken]) < 50;
      found.push(`${level ? 'trades off' : 'takes'} a ${NAMES[taken]}`);
    }
    // Only a sacrifice if nothing that big was about to be lost anyway.
    if (t && !sharp && !wasChecked && t.swing <= -2 * PAWN && idea.score > 50 && t.lost.length && Math.max(0, ...inDanger.values()) < PAWN && Math.max(0, ...stillInDanger.values()) >= 2 * PAWN) found.push(`gives up ${deal(t.lost, t.won)} in return for a strong position`);
  }

  if (sharp) { /* Escapes don't win anything. */ }
  else if (wasChecked && taken && retake === to) { /* Already said. */ }
  else if (wasChecked) found.push(piece === K ? 'gets the king out of check' : taken ? 'captures the checking piece' : 'blocks the check');
  else if (!taken && inDanger.has(from) && !stillInDanger.has(to)) found.push(`moves the ${name} out of danger`);
  const saved = [...inDanger.keys()].filter((sq) => sq !== from && !stillInDanger.has(sq) && Math.abs(p.board[sq]) > P);
  if (saved.length && !sharp && !wasChecked && !(taken && saved.length > 2)) found.push(`protects ${and(saved.slice(0, 2).map((sq) => on(p, sq)))}`);

  if (!mate && mateNext !== null) found.push(`threatens checkmate on ${squareName(toOf(mateNext))}`);
  const fresh = [...wins].filter(([sq, gain]) => gain > (couldWin.get(sq) ?? 0) + PAWN).sort((a, b) => b[1] - a[1]).map(([sq]) => sq);
  const big = fresh.filter((sq) => Math.abs(p.board[sq]) > P);
  if (!mate && big.length > 1) found.push(`attacks ${and(big.slice(0, 2).map((sq) => on(p, sq)))} at the same time`);
  else if (!mate && fresh.length) found.push(`attacks ${on(p, fresh[0])}`);
  if (checks && !mate && !sharp) found.push('gives check');
  if (sharp) return found;

  if (kindOf(move) === CASTLE) found.push('moves the king to safety and brings a rook into play');
  if (found.length > 1) return found;

  const home = side > 0 ? 0 : 7, rank = side > 0 ? to >> 4 : 7 - (to >> 4), file = to & 7;
  if ((piece === N || piece === 3) && from >> 4 === home && to >> 4 !== home) found.push(`brings the ${name} into play`);
  if (piece === P && !taken) {
    if ((file === 3 || file === 4) && rank === 3) found.push('claims space in the center');
    else if (passed(p, from, side)) found.push('pushes a pawn no enemy pawn can stop');
    else if (!endgame) {
      const opened = after(p, [move], () => reach(p, side)) - reach(p, side);
      if (opened >= 4) found.push('opens lines for the pieces behind it');
    }
  }
  if (piece === R && from % 16 !== file) {
    const pawns = [0, 1, 2, 3, 4, 5, 6, 7].map((r) => p.board[r * 16 + file]);
    if (!pawns.includes(P) && !pawns.includes(-P)) found.push('puts the rook on an open file');
    else if (!pawns.includes(P * side)) found.push('puts the rook on a file with none of its own pawns in the way');
  }
  if (piece === K && endgame && Math.min(file, 7 - file) + Math.min(to >> 4, 7 - (to >> 4)) > Math.min(from & 7, 7 - (from & 7)) + Math.min(from >> 4, 7 - (from >> 4))) found.push('brings the king toward the center, where it is strong in an endgame');
  if (piece > P && piece < K && !found.length) {
    const more = after(p, [move], () => reachFrom(p, to)) - reachFrom(p, from);
    if (more >= 3) found.push(`gives the ${name} more squares to work with`);
  }
  if (!found.length) {
    const less = reach(p, -side) - after(p, [move], () => reach(p, -side));
    if (less >= 4) found.push(`takes squares away from ${foe}’s pieces`);
  }
  return found;
}

function passed(p: Position, sq: number, side: number) {
  for (let at = sq + 16 * side; !(at & 0x88); at += 16 * side)
    for (const next of [at - 1, at, at + 1]) if (!(next & 0x88) && p.board[next] === -P * side) return false;
  return true;
}
const JUMPS: Record<number, number[]> = { 2: [33, 31, 18, 14, -33, -31, -18, -14], 3: [17, 15, -17, -15], 4: [16, 1, -16, -1], 5: [17, 15, -17, -15, 16, 1, -16, -1] };
/** How many squares a piece can go to. */
function reachFrom(p: Position, from: number) {
  const type = Math.abs(p.board[from]), side = Math.sign(p.board[from]);
  let n = 0;
  for (const step of JUMPS[type] ?? []) {
    for (let to = from + step; !(to & 0x88); to += step) {
      if (p.board[to] * side > 0) break;
      n++;
      if (p.board[to] || type === N) break;
    }
  }
  return n;
}
function reach(p: Position, side: number) {
  let n = 0;
  for (let sq = 0; sq < 128; sq++) if (!(sq & 0x88) && p.board[sq] * side > P) n += reachFrom(p, sq);
  return n;
}

/** What went wrong with a move, as whole sentences. Null when nothing definite shows. */
function fault({ before: p, played, best, loss, top, drawn, san }: Case): string | null {
  const me = color(p.side), foe = color(-p.side), sans = san(played.line), reply = played.line[1], from = fromOf(played.move), to = toOf(played.move);
  if (drawn) return top > 0.6 ? `It ends the game in a draw, when ${me} was winning.` : 'It ends the game in a draw.';
  if (isMate(played.score) && played.score < 0) {
    const n = movesToMate(played.score);
    const inevitable = isMate(best.score) && best.score < 0;
    return `${n === 1 ? `It allows checkmate next move${sans[1] ? ` with ${sans[1]}` : ''}.` : `It lets ${foe} force checkmate ${inMoves(n)}${sans[1] ? `, starting with ${sans[1]}` : ''}.`}${inevitable ? ` ${me} couldn’t avoid checkmate, only delay it.` : ''}`;
  }
  if (isMate(best.score) && best.score > 0 && !(isMate(played.score) && played.score > 0)) return `${me} had a forced checkmate ${inMoves(movesToMate(best.score))}, and this lets it slip.`;

  const mine = trade(p, played), other = trade(p, best);
  if (believable(p, played, mine) && mine.swing < 0 && reply && (!other || other.swing - mine.swing >= PAWN)) {
    const cost = deal(mine.lost, mine.won);
    const at = toOf(reply), taken = after(p, [played.move], () => Math.abs(p.board[at]));
    if (taken) {
      const hit = NAMES[taken], sq = squareName(at), danger = threats(p);
      const whole = mine.lost.length === 1 && !mine.won.length && mine.lost[0] === `a ${hit}`;
      const end = whole ? '.' : `, which costs ${me} ${cost}.`;
      if (at === to) return `It puts the ${hit} where ${foe} can take it with ${sans[1]}${end}`;
      if (danger.has(at)) return `The ${hit} on ${sq} was already under attack, and this leaves it there for ${sans[1]}${end}`;
      return `It leaves the ${hit} on ${sq} open to ${sans[1]}${end}`;
    }
    return `After ${sans[1]}, ${me} soon loses ${cost}.`;
  }
  if (believable(p, best, other) && other.swing > 0 && (!mine || other.swing - mine.swing >= PAWN)) return `It passes up a chance to win ${deal(other.won, other.lost)}.`;

  const took = !!p.board[to], rights = p.side > 0 ? 3 : 12;
  const lostCastling = kindOf(played.move) !== CASTLE && p.castling & rights && Math.abs(p.board[from]) === K && !p.inCheck();
  const parts: string[] = [];
  if (lostCastling) parts.push(`It gives up the right to castle, so the king stays exposed.`);
  if (reply && loss > 0.02) {
    const answer = { move: reply, line: played.line.slice(1), settled: played.settled, score: -played.score };
    const gains = after(p, [played.move], () => merits(p, answer, took ? to : null, true)).slice(0, 2);
    if (gains.length) {
      // If the same move did the same before, this one only failed to stop it.
      let already = false;
      if (!p.inCheck()) {
        p.pass();
        already = p.legal().includes(reply) && merits(p, answer, null, true).includes(gains[0]);
        p.unpass();
      }
      parts.push(`It ${already ? `doesn’t stop ${sans[1]}` : `lets ${foe} play ${sans[1]}`}, which ${and(gains)}.`);
    }
  }
  const edge = (sq: number) => (sq & 7) % 7 === 0;
  if (!parts.length && Math.abs(p.board[from]) === N && edge(to) && !took && loss > 0.02) parts.push('It puts the knight on the edge of the board, where it reaches fewer squares.');
  return parts.join(' ') || null;
}
/** Something one move has over another that shows on the board straight away. */
function compare(p: Position, better: number, worse: number): string | null {
  const side = p.side, look = (m: number) => after(p, [m], () => ({ mine: reach(p, side), theirs: reach(p, -side), loose: targets(p).size }));
  const a = look(better), b = look(worse);
  if (a.loose < b.loose) return 'leaves less for the opponent to attack';
  if (a.mine - b.mine >= 3) return `leaves ${color(side)}’s pieces more room to move`;
  if (b.theirs - a.theirs >= 3) return `leaves ${color(-side)}’s pieces less room to move`;
  return null;
}

export type Why = { played: string; best: string | null };

/** Says in plain words why a move was or wasn't the right one, and what the best move does. */
export function explain(c: Case): Why {
  const { before: p, played, best, loss, top, left, retake } = c, me = color(p.side);
  const same = played.move === best.move, does = (list: string[]) => `It ${and(list.slice(0, 3))}.`;
  const mine = merits(p, played, retake), extraNote = c.note ? ` ${c.note}` : '';
  if (p.legal().length === 1) return { played: `It was the only legal move.`, best: null };
  if (same && c.drawn) return { played: `It ends the game in a draw${top > 0.4 ? '' : `, the best ${me} could get`}.`, best: null };
  if (same) {
    const text = mine.length ? does(mine) : 'It improves the position slightly, and nothing else does it better.';
    return { played: top < 0.2 && !isMate(best.score) ? `${text} ${me} is losing whatever they play, and this holds out best.` : text + extraNote, best: null };
  }
  const theirs = merits(p, best, retake), edge = compare(p, best.move, played.move);
  const wrong = loss > 0.02 || c.drawn ? fault(c) : null;
  let text: string;
  if (loss <= 0.05 && !(wrong && isMate(played.score))) {
    text = mine.length ? does(mine) : 'It is a quiet move.';
    if (loss > 0.02 && wrong) text += ` ${wrong}`;
    else text += loss > 0.02 ? ` ${c.san([best.move])[0]} was a little better.` : ` It is about as good as ${c.san([best.move])[0]}.`;
    text += extraNote;
  } else {
    text = wrong ?? (edge ? `It does less than ${c.san([best.move])[0]}, which ${edge}.` : `Nothing is lost right away, but ${c.san([best.move])[0]} leads to better chances a few moves later.`);
    if (left > 0.85) text += ` ${me} is still winning.`;
  }
  // Leave out anything the played move does too, unless that is all there is.
  const extra = theirs.filter((x) => !mine.includes(x));
  const points = [...(extra.length ? extra : theirs).slice(0, 3)];
  if (points.length < 2 && edge) points.push(edge);
  let why = points.length ? does(points) : 'Its advantage only shows a few moves later.';
  if (isMate(best.score) && best.score < 0) why = `${me} gets checkmated either way, but this lasts longest.`;
  else if (top < 0.2) why += ` ${me} is losing either way, but this holds out best.`;
  return { played: text, best: why };
}
