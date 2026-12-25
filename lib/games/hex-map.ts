/**
 * The fixed shape of a 19-tile board: which corners and edges each tile touches.
 * Positions use whole numbers (x in half tile widths, y in half tile sides) so shared corners match exactly.
 */
type Point = { x: number; y: number };
export type Edge = { a: number; b: number; tiles: number[] };

const CORNERS = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]];
export const TILES: (Point & { corners: number[] })[] = [];
export const SPOTS: (Point & { tiles: number[]; edges: number[]; next: number[] })[] = [];
export const EDGES: Edge[] = [];

const spotAt = new Map<string, number>(), edgeAt = new Map<string, number>();
for (let r = -2; r <= 2; r++)
  for (let q = Math.max(-2, -r - 2); q <= Math.min(2, 2 - r); q++) {
    const x = 2 * q + r, y = 3 * r, tile = TILES.length;
    const corners = CORNERS.map(([dx, dy]) => {
      const key = `${x + dx},${y + dy}`;
      if (!spotAt.has(key)) {
        spotAt.set(key, SPOTS.length);
        SPOTS.push({ x: x + dx, y: y + dy, tiles: [], edges: [], next: [] });
      }
      const spot = spotAt.get(key)!;
      SPOTS[spot].tiles.push(tile);
      return spot;
    });
    TILES.push({ x, y, corners });
    corners.forEach((c, i) => {
      const a = Math.min(c, corners[(i + 1) % 6]), b = Math.max(c, corners[(i + 1) % 6]), key = `${a}-${b}`;
      if (!edgeAt.has(key)) {
        edgeAt.set(key, EDGES.length);
        SPOTS[a].edges.push(EDGES.length); SPOTS[b].edges.push(EDGES.length);
        SPOTS[a].next.push(b); SPOTS[b].next.push(a);
        EDGES.push({ a, b, tiles: [] });
      }
      EDGES[edgeAt.get(key)!].tiles.push(tile);
    });
  }

const angle = (e: Edge) => Math.atan2((SPOTS[e.a].y + SPOTS[e.b].y) / Math.sqrt(3), SPOTS[e.a].x + SPOTS[e.b].x);
/** The 30 edges along the shore, in order around the island. */
export const SHORE = EDGES.map((_, i) => i).filter((i) => EDGES[i].tiles.length === 1).sort((a, b) => angle(EDGES[a]) - angle(EDGES[b]));

export const neighbors = (tile: number) =>
  TILES.flatMap((t, i) => (i !== tile && t.corners.filter((c) => TILES[tile].corners.includes(c)).length === 2 ? [i] : []));

/** All tiles in a counterclockwise spiral: around the outside from one of the 6 corners, then the inner ring, then the middle. */
export function spiral(corner: number): number[] {
  const turn = (i: number) => Math.atan2(TILES[i].y * 30, TILES[i].x * 52), full = Math.PI * 2;
  const rings: number[][] = [[], [], []];
  TILES.forEach((t, i) => rings[2 - Math.max(Math.abs(t.y / 3), Math.abs((t.x - t.y / 3) / 2), Math.abs((t.x + t.y / 3) / 2))].push(i));
  const from = (corner * full) / 6;
  const steps = (i: number) => Math.round((((from - turn(i)) % full + full) % full) * 1000) % Math.round(full * 1000);
  return rings.flatMap((ring) => ring.sort((a, b) => steps(a) - steps(b)));
}
