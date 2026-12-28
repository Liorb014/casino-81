import * as THREE from 'three';
import { nameTag } from './textures.ts';

/** The name tag on somebody's clothes: a plate on the chest and a larger one between the shoulders. Each is laid over the clothes like something stiff, over lapels, tie and buttons and not into the gaps between them, so the name is whole from every side, and it moves with the cloth under it. */
interface Plate { y: number; w: number; front: boolean }
const RATIO = 200 / 512, NX = 16, NY = 6, UP = 0.006, made = new Map<string, THREE.BufferGeometry>();

/** The outline over a row of heights, without any hollow in it. */
function over(z: number[]) {
  const h: number[] = []; for (let i = 0; i < z.length; i++) { while (h.length > 1) { const a = h.at(-2)!, b = h.at(-1)!; if ((z[b]! - z[a]!) * (i - a) <= (z[i]! - z[a]!) * (b - a)) h.pop(); else break; } h.push(i); }
  for (let k = 1; k < h.length; k++) { const a = h[k - 1]!, b = h[k]!; for (let i = a; i <= b; i++) z[i] = z[a]! + ((z[b]! - z[a]!) * (i - a)) / (b - a); }
  return z;
}
export function plates(body: THREE.BufferGeometry, key: string, woman: boolean, dress: boolean): THREE.BufferGeometry {
  const old = made.get(key); if (old) return old;
  const P = body.attributes['position']!.array as Float32Array, R = body.attributes['reg']!.array as Float32Array, I = body.index!.array, bi = body.attributes['skinIndex']!.array as Uint8Array, bw = body.attributes['skinWeight']!.array as Uint8Array;
  const pos: number[] = [], uv: number[] = [], si: number[] = [], sw: number[] = [], ix: number[] = [];
  const list: Plate[] = woman ? [{ y: 1.235, w: 0.25, front: true }, { y: dress ? 1.25 : 1.275, w: 0.28, front: false }] : [{ y: 1.25, w: 0.29, front: true }, { y: 1.305, w: 0.315, front: false }];
  for (const { y: cy, w, front } of list) {
    const s = front ? 1 : -1, H = w * RATIO, X = (i: number) => (i / NX - 0.5) * w, Y = (j: number) => cy + (j / NY - 0.5) * H, z = Array.from({ length: NY + 1 }, () => new Array<number>(NX + 1).fill(-9)), v = Array.from({ length: NY + 1 }, () => new Array<number>(NX + 1).fill(-1));
    // how far the clothes come out behind each point of the plate
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t]!, b = I[t + 1]!, c = I[t + 2]!; if (R[a]! > 14 || R[b]! > 14 || R[c]! > 14) continue; const ay = P[a * 3 + 1]!, by = P[b * 3 + 1]!, y2 = P[c * 3 + 1]!; if (Math.max(ay, by, y2) < cy - H || Math.min(ay, by, y2) > cy + H) continue;
      const ax = P[a * 3]!, bx = P[b * 3]!, cx = P[c * 3]!, az = P[a * 3 + 2]! * s, bz = P[b * 3 + 2]! * s, cz = P[c * 3 + 2]! * s; if (Math.max(az, bz, cz) < 0) continue; const D = (by - y2) * (ax - cx) + (cx - bx) * (ay - y2); if (Math.abs(D) < 1e-9) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) / w + 0.5) * NX)), i1 = Math.min(NX, Math.floor((Math.max(ax, bx, cx) / w + 0.5) * NX)), j0 = Math.max(0, Math.ceil(((Math.min(ay, by, y2) - cy) / H + 0.5) * NY)), j1 = Math.min(NY, Math.floor(((Math.max(ay, by, y2) - cy) / H + 0.5) * NY));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const x = X(i), y = Y(j), p = ((by - y2) * (x - cx) + (cx - bx) * (y - y2)) / D, q = ((y2 - ay) * (x - cx) + (ax - cx) * (y - y2)) / D, r = 1 - p - q; if (p < -1e-4 || q < -1e-4 || r < -1e-4) continue; const h = p * az + q * bz + r * cz; if (h > z[j]![i]!) { z[j]![i] = h; v[j]![i] = p > q ? (p > r ? a : c) : q > r ? b : c; } }
    }
    // where there is nothing behind it, it goes on as beside that
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) if (v[j]![i]! < 0) { let bd = 1e9; for (let q = 0; q <= NY; q++) for (let k = 0; k <= NX; k++) { const d = (q - j) ** 2 * 0.25 + (k - i) ** 2; if (v[q]![k]! >= 0 && z[q]![k]! > -8 && d < bd) { bd = d; z[j]![i] = z[q]![k]! - 1e-6; v[j]![i] = -2 - v[q]![k]!; } } }
    for (let round = 0; round < 2; round++) { for (let i = 0; i <= NX; i++) { const c = over(z.map((r) => r[i]!)); c.forEach((h, j) => (z[j]![i] = h)); } for (const r of z) over(r); }
    // its ends go along with the cloth a little further in, so that a raised arm doesn't pull them out of shape
    const at = pos.length / 3, edge: number[] = [], add = (i: number, j: number, back: number) => {
      const o = pos.length / 3; pos.push(X(i), Y(j), (z[j]![i]! + UP - back) * s); uv.push(front ? i / NX : 1 - i / NX, j / NY); const q = v[j]![Math.min(NX - 3, Math.max(3, i))]!, src = q < -1 ? -2 - q : q; for (let k = 0; k < 4; k++) { si.push(bi[src * 4 + k]!); sw.push(bw[src * 4 + k]! / 255); } return o;
    };
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) add(i, j, 0);
    const n = NX + 1; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = at + j * n + i; if (front) ix.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); else ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    // its edge, a few millimetres down to the cloth
    for (let i = 0; i <= NX; i++) edge.push(i); for (let j = 1; j <= NY; j++) edge.push(j * n + NX); for (let i = NX - 1; i >= 0; i--) edge.push(NY * n + i); for (let j = NY - 1; j > 0; j--) edge.push(j * n);
    const rim = edge.map((e) => [add(e % n, Math.floor(e / n), 0), add(e % n, Math.floor(e / n), 0.012)] as const); rim.forEach(([a, b], k) => { const [c, d] = rim[(k + 1) % rim.length]!; if (front) ix.push(a, b, c, c, b, d); else ix.push(a, c, b, c, d, b); });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4)); g.setIndex(ix); g.computeVertexNormals(); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
  made.set(key, g); return g;
}
/** The tag of one person. The picture belongs to them alone. */
export class Badge {
  mesh: THREE.SkinnedMesh | null = null; private tex: THREE.CanvasTexture; private mat: THREE.MeshStandardMaterial;
  constructor(readonly name: string) { this.tex = nameTag(name); this.mat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.5, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 0.16 }); }
  put(g: THREE.BufferGeometry, sk: THREE.Skeleton) { this.mesh?.removeFromParent(); const m = (this.mesh = new THREE.SkinnedMesh(g, this.mat)); m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; return m; }
  dispose() { this.mesh?.removeFromParent(); this.tex.dispose(); this.mat.dispose(); }
}
