// Where everything stands in the casino. The server and the browser both use this file,
// so a table's place is worked out from its game and number and never has to be sent.

export type Game = 'blackjack' | 'roulette' | 'wheel' | 'crash';
export const GAMES: Game[] = ['blackjack', 'roulette', 'wheel', 'crash'];

export interface Pose { x: number; z: number; ry: number }

/** Half the side of the square in the middle of the casino. */
export const PLAZA = 11;
/** Half the width of each wing. */
export const WING_HALF = 9;
/** Radius around the middle of the plaza that nobody can walk into. */
export const CENTER_R = 2.6;

interface Wing { dx: number; dz: number; pitch: number; first: number; lateral: number; minTables: number }
/** One wing per game. A wing gets longer when tables are added to it. */
export const WINGS: Record<Game, Wing> = {
  blackjack: { dx: 0, dz: -1, pitch: 7, first: 4, lateral: 5.5, minTables: 4 },
  roulette: { dx: 1, dz: 0, pitch: 7.6, first: 4.4, lateral: 5.7, minTables: 2 },
  wheel: { dx: -1, dz: 0, pitch: 8.4, first: 4.8, lateral: 5.3, minTables: 2 },
  crash: { dx: 0, dz: 1, pitch: 8.4, first: 4.8, lateral: 5.3, minTables: 2 },
};

/** A table's own +z looks at the aisle, where the players are. The dealer is on its -z side. */
export function tablePose(game: Game, idx: number): Pose {
  const w = WINGS[game];
  const row = idx >> 1;
  const side = idx & 1 ? 1 : -1;
  const along = PLAZA + w.first + row * w.pitch;
  const px = -w.dz, pz = w.dx; // to the right of the wing's direction
  const vx = -side * px, vz = -side * pz;
  return {
    x: w.dx * along + px * side * w.lateral,
    z: w.dz * along + pz * side * w.lateral,
    ry: Math.atan2(vx, vz),
  };
}

export function toWorld(p: Pose, lx: number, lz: number, lry = 0): Pose {
  const c = Math.cos(p.ry), s = Math.sin(p.ry);
  return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, ry: p.ry + lry };
}
export function toLocal(p: Pose, x: number, z: number) {
  const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** How far a wing reaches from the middle of the casino, for this many table places. */
export function wingLength(game: Game, places: number): number {
  const w = WINGS[game];
  const rows = Math.max(1, Math.ceil(Math.max(places, w.minTables) / 2));
  return PLAZA + w.first + (rows - 1) * w.pitch + w.pitch * 0.5 + 0.6;
}

// ---- Blackjack table: half a circle around (0, BJ.cz), flat side to the dealer.
export const BJ = { cz: -0.62, r: 1.58, seatR: 1.98, betR: 1.13, cardR: 0.79, seats: 5, step: (33 * Math.PI) / 180 };
export function bjAngle(seat: number) { return (seat - (BJ.seats - 1) / 2) * BJ.step; }
export function bjPoint(seat: number, r: number, off = 0) {
  const a = bjAngle(seat);
  return { x: Math.sin(a) * r + Math.cos(a) * off, z: BJ.cz + Math.cos(a) * r - Math.sin(a) * off, a };
}

// ---- Roulette table
export const RL = { halfL: 2.05, halfW: 0.92, wheelX: -1.32, wheelR: 0.6, gridX: -0.5, cell: 0.168, cellH: 0.2, gridZ: -0.47 };

const arc = (n: number, r: number, cz: number, stepDeg: number): Pose[] =>
  Array.from({ length: n }, (_, i) => {
    const a = ((i - (n - 1) / 2) * stepDeg * Math.PI) / 180;
    return { x: Math.sin(a) * r, z: cz + Math.cos(a) * r, ry: a + Math.PI };
  });

/** Chairs around each kind of table, in the table's own space. ry is where the player looks. */
export const SEATS: Record<Game, Pose[]> = {
  blackjack: arc(BJ.seats, BJ.seatR, BJ.cz, 33),
  roulette: [
    ...[-0.62, 0.06, 0.74, 1.42].map((x) => ({ x, z: 1.34, ry: Math.PI })),
    { x: 2.5, z: 0.36, ry: -Math.PI / 2 },
    { x: 2.5, z: -0.4, ry: -Math.PI / 2 },
  ],
  wheel: arc(7, 2.5, -1.15, 17.5),
  crash: arc(7, 2.5, -1.15, 17.5),
};
/** Places to stand behind the chairs, for people who only bet on other people's hands. */
export const STANDS: Pose[] = arc(6, 2.72, BJ.cz, 21).map((p) => p);
export const DEALER: Record<Game, Pose> = {
  blackjack: { x: 0, z: -1.12, ry: 0 },
  roulette: { x: 0.35, z: -1.34, ry: 0 },
  wheel: { x: 1.75, z: -1.75, ry: -0.35 },
  crash: { x: 1.95, z: -1.75, ry: -0.35 },
};

/** Can a character stand here? `places` is how many table places each wing has. */
export function walkable(x: number, z: number, places: Record<Game, number>): boolean {
  if (Math.hypot(x, z) < CENTER_R) return false;
  if (Math.abs(x) < PLAZA - 0.6 && Math.abs(z) < PLAZA - 0.6) return true;
  for (const g of GAMES) {
    const w = WINGS[g];
    const along = x * w.dx + z * w.dz;
    const lat = x * -w.dz + z * w.dx;
    if (along > 0 && along < wingLength(g, places[g]) - 0.6 && Math.abs(lat) < WING_HALF - 0.5) {
      if (Math.abs(lat) < 2.7) return true;
      if (along < PLAZA + 0.9) return true;
      const row = Math.round((along - PLAZA - w.first) / w.pitch);
      const c = PLAZA + w.first + row * w.pitch;
      return Math.abs(along - c) > w.pitch * 0.5 - 0.65; // the gaps between tables
    }
  }
  return false;
}

/** The way a character walks from where it is to a seat, along the aisles. */
export function walkPath(from: Pose, game: Game, idx: number, seat: Pose): { x: number; z: number }[] {
  const w = WINGS[game];
  const tp = tablePose(game, idx);
  const along = tp.x * w.dx + tp.z * w.dz;
  const pts: { x: number; z: number }[] = [];
  // Which wing is the character in now? Leave it by its own aisle first.
  for (const g of GAMES) {
    const o = WINGS[g];
    const a = from.x * o.dx + from.z * o.dz;
    if (a > PLAZA) {
      pts.push({ x: o.dx * a, z: o.dz * a });
      if (g !== game) pts.push({ x: o.dx * (PLAZA - 2.5), z: o.dz * (PLAZA - 2.5) });
    }
  }
  const last = pts.length ? pts[pts.length - 1]! : from;
  if (last.x * w.dx + last.z * w.dz < PLAZA) {
    // Go around the middle of the plaza when the straight line would cross it.
    const gx = w.dx * (PLAZA - 2.5), gz = w.dz * (PLAZA - 2.5);
    const t = Math.max(0, Math.min(1, -(last.x * (gx - last.x) + last.z * (gz - last.z)) / ((gx - last.x) ** 2 + (gz - last.z) ** 2 || 1)));
    const nx = last.x + (gx - last.x) * t, nz = last.z + (gz - last.z) * t;
    if (Math.hypot(nx, nz) < CENTER_R + 0.6) {
      let sx = -w.dz, sz = w.dx;
      if (nx * sx + nz * sz < 0) { sx = -sx; sz = -sz; }
      pts.push({ x: sx * (CENTER_R + 1.6), z: sz * (CENTER_R + 1.6) });
    }
    pts.push({ x: gx, z: gz });
  }
  const s = toWorld(tp, seat.x, seat.z);
  pts.push({ x: w.dx * along, z: w.dz * along }, { x: s.x, z: s.z });
  return pts;
}
