// Everybody's own space: between two people who stand or sit close there is an invisible wall half way, and no hand, elbow or thing in a hand goes through it.
import * as THREE from 'three';
import type { Person } from './people.ts';

/** One such wall in somebody's own space: the place p is on their side when x * p.x + z * p.z < d. */
export interface Wall { x: number; z: number; d: number; /** how firmly it stands, from 0 to 1 */ k: number; on: boolean }
const FAR = 1.8, A = new THREE.Vector3();
/** Half as wide as somebody is. */
const wide = (p: Person) => [0.2, 0.19, 0.225, 0.25][p.look.build]! * p.tall;
/** Puts up the walls between all of these people, and lets the ones that are not needed any more fade. */
export function giveRoom(all: { id: number; p: Person }[], dt: number) {
  const at = all.map(({ p }) => { p.floor(A); return { x: A.x, z: A.z }; });
  for (const { p } of all) for (const w of p.walls.values()) w.on = false;
  for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) {
    const dx = at[j]!.x - at[i]!.x, dz = at[j]!.z - at[i]!.z, l = Math.hypot(dx, dz); if (l > FAR || l < 0.05) continue;
    const a = all[i]!, b = all[j]!; if (a.p.pose === 'sit' && b.p.pose === 'sit' && (a.p.up || b.p.up)) for (const [s, o, k] of [[a, b, i], [b, a, j]] as const) { // the glass and the ashtray of somebody who went to dance are still on the table, for whoever sits next to them or is just coming back
      const p = s.p.root.position; if (!o.p.up || Math.hypot(at[k]!.x - p.x, at[k]!.z - p.z) > 0.15) continue;
      const x = o.p.root.position.x - p.x, z = o.p.root.position.z - p.z, m = Math.hypot(x, z) || 1; put(s.p, -o.id, p, x / m, z / m, m / 2, dt);
    }
    const own = (p: Person) => (p.pose === 'sit' && (p.smoke || p.drink) ? 0 : 0.05), half = l / 2 + Math.max(-own(a.p), Math.min(own(b.p), (wide(a.p) - wide(b.p)) / 2)); /* a big neighbour gets a little more room, but not where a glass or an ashtray stands */ put(a.p, b.id, at[i]!, dx / l, dz / l, half, dt); put(b.p, a.id, at[j]!, -dx / l, -dz / l, l - half, dt);
  }
  for (const { p } of all) for (const [id, w] of p.walls) if (!w.on && (w.k -= dt * 3) <= 0) p.walls.delete(id);
}
function put(p: Person, id: number, at: { x: number; z: number }, nx: number, nz: number, half: number, dt: number) {
  const r = p.root, c = Math.cos(r.rotation.y), s = Math.sin(r.rotation.y); let w = p.walls.get(id); if (!w) p.walls.set(id, (w = { x: 0, z: 0, d: 0, k: p.fresh || id < 0 ? 1 : 0, on: true }));
  w.x = nx * c - nz * s; w.z = nx * s + nz * c; w.d = half + (at.x - r.position.x) * nx + (at.z - r.position.z) * nz; w.on = true; w.k = Math.min(1, w.k + dt * 3);
}
/** How far somebody who stands at x, z steps aside for a player who gets up from a chair to dance at `at`, looking along `ry`: away from the table. */
export function makeWay(x: number, z: number, at: { x: number; z: number }, ry: number): [number, number] {
  const ox = -Math.sin(ry), oz = -Math.cos(ry), dx = x - at.x, dz = z - at.z, deep = dx * ox + dz * oz, across = Math.abs(dx * oz - dz * ox); if (across > 0.8 || deep < -0.6 || deep > 0.85) return [0, 0]; const k = 0.85 - deep; return [ox * k, oz * k];
}
