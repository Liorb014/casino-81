// Where everything stands in the casino. The server and the browser both use this file,
// so a table's place is worked out from its game and number and never has to be sent.

export type Game = 'blackjack' | 'poker' | 'roulette' | 'wheel' | 'crash' | 'slots';
export const GAMES: Game[] = ['blackjack', 'poker', 'roulette', 'wheel', 'crash', 'slots'];

export interface Pose { x: number; z: number; ry: number }

/** Half the length (x) and half the depth (z) of the hall in the middle of the casino. */
export const PLAZA_X = 23.375, PLAZA_Z = 11;
/** The lobby, between the wings of crash and slots: half its width, where the street is, half the width of its doors to the casino, and where the guards stand. */
export const LOBBY_X = 4.05, LOBBY_Z = 21, DOOR_W = 1.45;
export const GUARDS: Pose[] = [{ x: -1.95, z: PLAZA_Z + 1, ry: 0.1 }, { x: 1.95, z: PLAZA_Z + 1, ry: -0.1 }];
/** Where a player comes in from the street. */
export const entrance = (r = Math.random): Pose => ({ x: +((r() - 0.5) * 1.6).toFixed(2), z: +(18.6 + r() * 1.2).toFixed(2), ry: Math.PI });
/** Half the width of each wing. */
export const WING_HALF = 9;
/** Radius around the middle of the plaza that nobody can walk into. */
export const CENTER_R = 2.6;

interface Wing { cx: number; cz: number; dx: number; dz: number; pitch: number; first: number; lateral: number; minTables: number }
const WX = 13.05;
/** One wing per game: (cx, cz) is the middle of its opening, (dx, dz) where it leads. A wing gets longer when tables are added to it. */
export const WINGS: Record<Game, Wing> = {
  blackjack: { cx: -WX, cz: -PLAZA_Z, dx: 0, dz: -1, pitch: 7, first: 4, lateral: 5.5, minTables: 4 },
  poker: { cx: WX, cz: -PLAZA_Z, dx: 0, dz: -1, pitch: 7.4, first: 4.2, lateral: 5.4, minTables: 2 },
  roulette: { cx: PLAZA_X, cz: 0, dx: 1, dz: 0, pitch: 7.6, first: 4.4, lateral: 5.7, minTables: 2 },
  wheel: { cx: -PLAZA_X, cz: 0, dx: -1, dz: 0, pitch: 8.4, first: 4.8, lateral: 5.3, minTables: 2 },
  crash: { cx: -WX, cz: PLAZA_Z, dx: 0, dz: 1, pitch: 8.4, first: 4.8, lateral: 5.3, minTables: 2 },
  slots: { cx: WX, cz: PLAZA_Z, dx: 0, dz: 1, pitch: 5.6, first: 3.4, lateral: 6.6, minTables: 4 },
};
/** Metres into the wing (0 at its opening), and to the right of its middle line. */
export function inWing(g: Game, x: number, z: number) {
  const w = WINGS[g], a = x - w.cx, b = z - w.cz;
  return { along: a * w.dx + b * w.dz, lat: a * -w.dz + b * w.dx };
}
export function fromWing(g: Game, along: number, lat: number) {
  const w = WINGS[g];
  return { x: w.cx + w.dx * along - w.dz * lat, z: w.cz + w.dz * along + w.dx * lat };
}

/** A table's own +z looks at the aisle, where the players are. The dealer is on its -z side. */
export function tablePose(game: Game, idx: number): Pose {
  const w = WINGS[game], side = idx & 1 ? 1 : -1;
  const p = fromWing(game, w.first + (idx >> 1) * w.pitch, side * w.lateral);
  return { ...p, ry: Math.atan2(side * w.dz, -side * w.dx) };
}

export function toWorld(p: Pose, lx: number, lz: number, lry = 0): Pose {
  const c = Math.cos(p.ry), s = Math.sin(p.ry);
  return { x: p.x + lx * c + lz * s, z: p.z - lx * s + lz * c, ry: p.ry + lry };
}
export function toLocal(p: Pose, x: number, z: number) {
  const c = Math.cos(p.ry), s = Math.sin(p.ry), dx = x - p.x, dz = z - p.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** How long a wing is, for this many table places. */
export function wingLength(game: Game, places: number): number {
  const w = WINGS[game], rows = Math.max(1, Math.ceil(Math.max(places, w.minTables) / 2));
  return w.first + (rows - 1) * w.pitch + w.pitch * 0.5 + 0.6;
}

// ---- Blackjack table: half a circle around (0, BJ.cz), flat side to the dealer.
export const BJ = { cz: -0.62, r: 1.58, seatR: 1.98, betR: 1.13, cardR: 0.79, seats: 5, step: (33 * Math.PI) / 180 };
export function bjAngle(seat: number) { return (seat - (BJ.seats - 1) / 2) * BJ.step; }
export function bjPoint(seat: number, r: number, off = 0) {
  const a = bjAngle(seat);
  return { x: Math.sin(a) * r + Math.cos(a) * off, z: BJ.cz + Math.cos(a) * r - Math.sin(a) * off, a };
}

// ---- Poker table: an oval. Seats go around it from the dealer's right to the dealer's left.
export const PK = { a: 1.72, b: 0.96, seats: 6, at: [-118, -72, -24, 24, 72, 118].map((d) => (d * Math.PI) / 180) };
/** A point `inset` metres inside the edge in front of a seat (outside it when negative); seat 6 is the dealer. */
export function pkPoint(seat: number, inset: number, off = 0) {
  const t = seat === 6 ? Math.PI : PK.at[seat]!, ex = PK.a * Math.sin(t), ez = PK.b * Math.cos(t);
  let nx = Math.sin(t) / PK.a, nz = Math.cos(t) / PK.b; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
  return { x: ex - nx * inset + nz * off, z: ez - nz * inset - nx * off, a: Math.atan2(nx, nz) };
}
// ---- Slot machines: four in a row
export const SL = { n: 4, step: 0.96, z: -0.42, ledge: 0.14 };
export const slotX = (i: number) => (i - (SL.n - 1) / 2) * SL.step;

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
  poker: PK.at.map((_, i) => { const p = pkPoint(i, -0.42); return { x: p.x, z: p.z, ry: p.a + Math.PI }; }),
  slots: Array.from({ length: SL.n }, (_, i) => ({ x: slotX(i), z: SL.ledge + 0.42, ry: Math.PI })),
};
/** The side of a chair with more room, for turning round on it: 1 for the side its player has on the left, -1 for the right. */
export function freeSide(game: Game, seat: number): 1 | -1 {
  const S = SEATS[game], s = S[seat]!, near = [9, 9]; S.forEach((o, i) => { if (i === seat) return; const dx = o.x - s.x, dz = o.z - s.z, x = dx * Math.cos(s.ry) - dz * Math.sin(s.ry), d = Math.hypot(dx, dz), k = x > 0 ? 0 : 1; near[k] = Math.min(near[k]!, d); });
  return near[0]! > near[1]! - 0.02 ? 1 : -1;
}
/** How far a dancer moves along the table, seen from the chair to its left, so that neighbours who dance too don't touch. */
export const danceShift = (game: Game, seat: number) => (game === 'roulette' ? (seat < 4 ? (1.5 - seat) * 0.19 : (4.5 - seat) * 0.16) : game === 'slots' ? (1.5 - seat) * 0.09 : 0);
/** How far behind the place of a chair its player gets up, dances and sits down. */
export const BEHIND = 0.71;
/** The place on the floor, in the table's own space, from which a chair is taken. */
export function besideChair(game: Game, seat: number): Pose { const s = SEATS[game][seat]!, a = danceShift(game, seat); return { x: s.x - Math.sin(s.ry) * BEHIND + Math.cos(s.ry) * a, z: s.z - Math.cos(s.ry) * BEHIND - Math.sin(s.ry) * a, ry: s.ry }; }
/** How far to the side of a player a glass and an ashtray may stand on the table, `deep` metres in front of them, without being in a neighbour's way. */
export function sideRoom(game: Game, seat: number, deep: number): number {
  const s = SEATS[game][seat]!, fx = Math.sin(s.ry), fz = Math.cos(s.ry); let best = 0.34;
  SEATS[game].forEach((o, i) => { if (i === seat) return; const dx = o.x - s.x, dz = o.z - s.z, l = Math.hypot(dx, dz), across = Math.abs(dx * fz - dz * fx) / l; if (l > 1.6 || across < 0.2) return; best = Math.min(best, (l / 2 - ((dx * fx + dz * fz) / l) * deep) / across - 0.1); });
  return Math.max(0.19, best);
}
/** Places to stand behind the chairs, for people who only bet on other people's hands. */
export const STANDS: Pose[] = arc(6, 2.72, BJ.cz, 21).map((p) => p);
export const DEALER: Record<Game, Pose> = {
  blackjack: { x: 0, z: -1.12, ry: 0 },
  roulette: { x: 0.35, z: -1.34, ry: 0 },
  wheel: { x: 1.75, z: -1.75, ry: -0.35 },
  crash: { x: 1.95, z: -1.75, ry: -0.35 },
  poker: { x: 0, z: -1.42, ry: 0 },
  slots: { x: 2.38, z: 0.1, ry: 0.25 },
};

/** The posts of the rope around a private table; it is open between the second and the third. */
export function ropePosts(game: Game): { x: number; z: number }[] {
  const R = { blackjack: 3.15, poker: 3.45, roulette: 3.45, wheel: 3.35, crash: 3.35, slots: 3.05 }[game], cz = game === 'blackjack' ? BJ.cz : -0.6;
  return Array.from({ length: 5 }, (_, k) => { const a = ((k / 4) * 2 - 1) * 1.05; return { x: Math.sin(a) * R * (game === 'roulette' ? 1.15 : 1), z: cz + Math.cos(a) * R }; });
}
/** The pillars of the hall, one in each quarter, and how thick they are at the foot. */
export const PILLARS = [[3.5, PLAZA_Z - 0.62], [PLAZA_X - 0.75, PLAZA_Z - 0.62], [PLAZA_X - 0.55, WING_HALF + 0.42]] as const, PILLAR_R = 0.62;
export const byPillar = (x: number, z: number, r: number) => PILLARS.some(([a, b]) => Math.hypot(Math.abs(x) - a, Math.abs(z) - b) < r);
/** Can a character stand here? `places` is how many table places each wing has. */
export function walkable(x: number, z: number, places: Record<Game, number>): boolean {
  if (Math.hypot(x, z) < CENTER_R || (Math.abs(x) < 2.9 && z < -PLAZA_Z + 1.3)) return false;
  if (Math.abs(x) < PLAZA_X - 0.6 && Math.abs(z) < PLAZA_Z - 0.6) return !byPillar(x, z, PILLAR_R + 0.12);
  if (z > PLAZA_Z - 0.7 && z < LOBBY_Z - 0.6 && Math.abs(x) < LOBBY_X - 0.5) {
    if (z < PLAZA_Z + 0.45) return Math.abs(x) < DOOR_W - 0.35; const a = z - PLAZA_Z;
    if (GUARDS.some((g) => Math.hypot(x - g.x, z - g.z) < 0.5)) return false; if (a > 1.8 && a < 6.9 && Math.abs(Math.abs(x) - 1.5) < 0.2) return false; return !(a > 2.4 && a < 7.2 && Math.abs(x) > 2.05);
  }
  for (const g of GAMES) {
    const w = WINGS[g], { along, lat } = inWing(g, x, z);
    if (along > -0.7 && along < wingLength(g, places[g]) - 0.6 && Math.abs(lat) < WING_HALF - 0.5) {
      if (Math.abs(lat) < 2.7 || along < 0.9) return true;
      const c = w.first + Math.round((along - w.first) / w.pitch) * w.pitch;
      return Math.abs(along - c) > w.pitch * 0.5 - 0.65; // the gaps between tables
    }
  }
  return false;
}

/** The place nearest to this one where a character can stand. */
export function nearWalk(x: number, z: number, places: Record<Game, number>): { x: number; z: number } {
  if (walkable(x, z, places)) return { x, z };
  for (let r = 0.1; r < 60; r += r < 3 ? 0.1 : 0.4) for (let i = 0; i < 32; i++) { const a = (i * Math.PI) / 16, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (walkable(X, Z, places)) return { x: X, z: Z }; }
  return { x: 0, z: 6 };
}
/** The place in the aisle in front of a chair of this table, looking at the table. */
export function aisleOf(game: Game, idx: number, x: number, z: number): Pose {
  const tp = tablePose(game, idx), side = inWing(game, tp.x, tp.z).lat > 0 ? 1.7 : -1.7, q = fromWing(game, inWing(game, x, z).along, side); return { x: q.x, z: q.z, ry: tp.ry + Math.PI };
}
