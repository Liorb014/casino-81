"""Models the casino's characters from code and writes public/people.bin.
Every part (head, hair, jacket, ...) is a signed distance field turned into a mesh, thinned, and tied to bones.
Run: python3 tools/make_people.py, or with ONLY='hair|brd' to make just the parts whose names match, after one full run.
     (needs numpy, scipy, scikit-image, fast-simplification)
"""
import json, os, pickle, re, struct, sys
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification as fs

V = lambda *a: np.array(a, float)
# ---------- distance functions, all take P (N,3)
def ell(P, c, r):
    q = (P - c) / r; k0 = np.linalg.norm(q, axis=1); k1 = np.linalg.norm(q / r, axis=1)
    return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -min(r))
def sph(P, c, r): return np.linalg.norm(P - c, axis=1) - r
def cone(P, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
def box(P, c, h, r=0.0):
    q = np.abs(P - c) - (np.array(h) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
def U(k, *d):
    o = d[0]
    for e in d[1:]:
        if k <= 0: o = np.minimum(o, e); continue
        h = np.maximum(k - np.abs(o - e), 0) / k; o = np.minimum(o, e) - h * h * k * 0.25
    return o
def I(k, *d): return -U(k, *[-e for e in d])
def S(k, a, b): return I(k, a, -b)
def mir(P): Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0]); return Q

# ---------- skeleton
A = np.radians(38)
def bones(f):
    sx = 0.150 if f else 0.178
    sh = V(sx, 1.392, -0.012); d = V(np.sin(A), -np.cos(A), 0)
    el = sh + d * 0.275; wr = el + d * 0.25; hx = 0.092
    J = {'hips': V(0, .95, 0), 'spine': V(0, 1.10, 0), 'chest': V(0, 1.28, 0), 'neck': V(0, 1.475, -.018), 'head': V(0, 1.565, -.008),
         'armL': sh, 'foreL': el, 'handL': wr, 'thighL': V(hx, .925, 0), 'shinL': V(hx + .004, .50, .008), 'footL': V(hx + .006, .085, -.012)}
    for n in ('arm', 'fore', 'hand', 'thigh', 'shin', 'foot'): J[n + 'R'] = J[n + 'L'] * V(-1, 1, 1)
    return J
ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']
PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15]
SKIN, HAIR, WHITE, IRIS, LIP, MAIN, SHIRT, TIE, TROUS, SHOE, BROW, METAL, LENS, HAT, LAPEL, PUPIL, MOUTH = range(17)
HC = V(0, 1.668, 0.002); HS = 1.13   # middle of the head, and how big it is

def seg_weights(P, J, names, f, power=7.0):
    """Closest bones get the weight; the falloff keeps elbows and knees smooth."""
    ends = {'hips': ('hips', V(0, 1.02, 0)), 'spine': (V(0, 1.06, 0), V(0, 1.2, 0)), 'chest': (V(0, 1.26, 0), V(0, 1.40, 0)), 'neck': ('neck', 'head'), 'head': (HC, HC + V(0, .05, 0)),
            'armL': ('armL', 'foreL'), 'foreL': ('foreL', 'handL'), 'handL': ('handL', J['handL'] + V(np.sin(A), -np.cos(A), 0) * .14),
            'thighL': (V(.092, .86, 0), 'shinL'), 'shinL': ('shinL', 'footL'), 'footL': ('footL', V(.1, .04, .12))}
    W = np.zeros((len(P), 17))
    rad = {'hips': .12, 'spine': .11, 'chest': .13, 'neck': .05, 'head': .08}
    for n in names:
        b = n[:-1] + 'L' if n[-1] in 'LR' and n not in ORDER[:5] else n
        a, e = ends[b]; a = J[a] if isinstance(a, str) else a; e = J[e] if isinstance(e, str) else e
        if n.endswith('R') and n not in ORDER[:5]: a = a * V(-1, 1, 1); e = e * V(-1, 1, 1)
        d = np.maximum(cone(P, a, e, rad.get(n, 0.03)), 0.004)
        W[:, ORDER.index(n)] = d ** -power
    return top4(W)
def top4(W):
    idx = np.argsort(-W, axis=1)[:, :4]; w = np.take_along_axis(W, idx, 1); w /= w.sum(1, keepdims=True)
    return idx, w
def one(P, n): i = np.zeros((len(P), 4), int); i[:, 0] = ORDER.index(n); w = np.zeros((len(P), 4)); w[:, 0] = 1; return i, w

def mesh(f, lo, hi, step, tris, tris_lo):
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * step for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    D = np.concatenate([f(c) for c in np.array_split(G, max(1, len(G) // 200000))]).reshape(n)
    v, t, _, _ = marching_cubes(D, 0, spacing=(step,) * 3); v = v + lo
    out = []
    for want in (tris, tris_lo):
        a, b = (v, t)
        if len(t) > want: a, b = fs.simplify(v.astype(np.float32), t.astype(np.int32), target_reduction=1 - want / len(t), agg=4)
        a = a.astype(float); e = 0.0012
        g = np.stack([f(a + V(e, 0, 0)) - f(a - V(e, 0, 0)), f(a + V(0, e, 0)) - f(a - V(0, e, 0)), f(a + V(0, 0, e)) - f(a - V(0, 0, e))], 1)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        # make the faces look outwards
        fn = np.cross(a[b[:, 1]] - a[b[:, 0]], a[b[:, 2]] - a[b[:, 0]])
        if (np.einsum('ij,ij->i', fn, g[b].mean(1)) > 0).mean() < .5: b = b[:, ::-1]
        out.append((a, g, b))
    return out

PARTS = {}; KEEP = '/tmp/people_parts.pkl'; ONLY = os.environ.get('ONLY'); MADE = pickle.load(open(KEEP, 'rb')) if ONLY else {}; COUNT = {}
def add(name, f, lo, hi, step, tris, region, w, lod=.24, head=False):
    k = COUNT[name] = COUNT.get(name, -1) + 1
    if ONLY and not re.search(ONLY, name) and (name, k) in MADE: PARTS.setdefault(name, []).append(MADE[name, k]); return
    hi_, lo_ = mesh(f, lo, hi, step, tris, max(24, int(tris * lod)))
    PARTS.setdefault(name, []).append([(v, n, t, np.full(len(v), region), w(v), head) for v, n, t in (hi_, lo_)])
    MADE[name, k] = PARTS[name][-1]
    print(f'{name:14s} region {region:2d} tris {len(hi_[2])}/{len(lo_[2])}', file=sys.stderr)

# ---------- head
def H(P): return (P - HC) / HS
def cranium(q): return U(.03, ell(q, V(0, .032, -.014), V(.0745, .088, .092)), ell(q, V(0, .05, .02), V(.062, .06, .068)))
def headf(f):
    def g(P):
        q = mir(H(P)); j = .92 if f else 1
        d = U(.05, cranium(q), ell(q, V(0, -.036, .016), V(.058 * j, .074, .070)))
        d = U(.03, d, sph(q, V(0, -.093 + (.005 if f else 0), .058), .017 if f else .022))
        if not f: d = U(.035, d, sph(q, V(.043, -.062, .008), .021))
        d = U(.03, d, sph(q, V(.036, -.024, .054), .023))
        d = U(.02, d, cone(q, V(.012, .023, .080), V(.043, .024, .066), .007 if f else .0095))
        d = S(.018, d, ell(q, V(.0325, .003, .0985), V(.0215, .0155, .021)))
        nose = U(.012, cone(q, V(0, .010, .083), V(0, -.026, .099), .0062, .0085), sph(q, V(0, -.030, .1005), .0098 if f else .0118), sph(q, V(.0095, -.0335, .091), .0066))
        d = U(.014, d, nose)
        e = V(.0315, .003, .0690)
        lid = I(.002, sph(q, e, .0204), -(q[:, 1] - e[1] - .0080 + (q[:, 0] - e[0]) ** 2 * 14))
        low = I(.002, sph(q, e, .0197), q[:, 1] - e[1] + .0098 - (q[:, 0] - e[0]) ** 2 * 10)
        d = U(.004, d, lid, low)
        ear = S(.004, ell(q, V(.079, -.004, -.006), V(.0085, .027, .017)), ell(q, V(.089, -.003, -.002), V(.007, .017, .0095)))
        d = U(.008, d, ear)
        d = U(.03, d, cone(q, V(0, -.07, -.022), V(0, -.205, -.028), .039 if f else .047, .043 if f else .053))
        return d * HS
    return g
def headw(J):
    def w(P):
        W = np.zeros((len(P), 17)); t = np.clip((P[:, 1] - 1.50) / .07, 0, 1); u = np.clip((P[:, 1] - 1.42) / .05, 0, 1)
        W[:, 4] = t * u; W[:, 3] = (1 - t) * u; W[:, 2] = 1 - u + 1e-6
        return top4(W)
    return w
def on_face(f, q, m, th): # a thin raised patch of the face, inside the outline m
    return np.maximum(HEADS[f](q * HS + HC) / HS - th, m) * HS
def lipmask(f, q, part):
    w = .0225 if f else .0235; u = np.clip(np.abs(q[:, 0]) / w, 0, 1.2); mid = -.0605 + .0022 * u ** 2
    e = np.maximum(1 - u ** 2, 0)
    if part == 'line': return np.maximum(np.abs(q[:, 1] - mid) - .0011 * np.sqrt(e), np.maximum(u - 1, .03 - q[:, 2]))
    up = (.0062 if f else .0040) * e ** .7 * (1 - .22 * np.exp(-(q[:, 0] / .004) ** 2)); lo = (.0075 if f else .0056) * e ** .6
    return np.maximum(np.maximum(q[:, 1] - mid - up, mid - lo - q[:, 1]) * .9, np.maximum(u - 1, .03 - q[:, 2]) * .5)
def lips(f):
    def g(P):
        q = mir(H(P)); u = np.clip(q[:, 0] / .024, 0, 1); return on_face(f, q, lipmask(f, q, 'lip'), (.0030 if f else .0020) * (1.15 - u * u) - .0016 * np.exp(-((q[:, 1] + .0605) / .0014) ** 2))
    return g
def mouthline(f): return lambda P: on_face(f, mir(H(P)), lipmask(f, mir(H(P)), 'line'), .0021 if f else .0016)
def brows(f):
    def g(P):
        q = mir(H(P)); x = np.clip((q[:, 0] - .012) / .038, 0, 1); y = .0245 + .0055 * np.sin(x * 2.5) + (.0015 if f else 0); h = (.0024 if f else .0040) * (1 - .65 * x ** 2)
        return on_face(f, q, np.maximum(np.maximum(np.abs(q[:, 1] - y) - h, np.abs(q[:, 0] - .031) - .0195), .03 - q[:, 2]) * .9, .0022 if f else .0030)
    return g
def eyes(name, w):
    """Eyeballs made ring by ring so the iris and pupil have clean edges."""
    r = .0191 * HS
    for hi in (True, False):
        seg = 14 if hi else 8; vs, ns, ts, rs = [], [], [], []
        bands = [(0, .27, PUPIL), (.27, .58, IRIS), (.58, 1.0, WHITE), (1.0, 1.6, WHITE)]
        for sx in (1, -1):
            c = HC + V(sx * .0315, .003, .0690) * HS
            for a, b, reg in bands:
                k = len(vs)
                for th in (a, b):
                    for i in range(seg):
                        p = 2 * np.pi * i / seg; n = V(np.sin(th) * np.cos(p), np.sin(th) * np.sin(p), np.cos(th)); vs.append(c + n * r); ns.append(n); rs.append(reg)
                for i in range(seg):
                    j = (i + 1) % seg; ts += [[k + i, k + seg + i, k + seg + j], [k + i, k + seg + j, k + j]]
        P = np.array(vs)
        PARTS.setdefault(name, [[None, None]]) if name not in PARTS else None
        yield (P, np.array(ns), np.array(ts), np.array(rs), one(P, 'head'), True)

# ---------- hair
def hairline(z, short):
    return np.interp(z, [-.12, -.06, -.02, .02, .045, .068, .1], [-.075, -.06, -.03, .0, .03, .057, .062] if short else [-.09, -.085, -.05, -.01, .03, .060, .064])
def capf(q, off, short=True, k=.005):
    # thin at the hairline and full further in, so the edge lies on the skin; single hairs grow over it in the game
    h = q[:, 1] - hairline(q[:, 2] - .25 * np.maximum(0, np.abs(q[:, 0]) - .045), short); t = np.clip(h / .034, 0, 1); t = t * t * (3 - 2 * t)
    return I(k, cranium(q) - (.0016 + (off - .0016) * t if off > .003 else off), -h * .8)
def hair(style, f):
    rnd = np.random.default_rng(5)
    i = np.arange(150); ph = np.arccos(1 - 2 * (i + .5) / 150); th = np.pi * (1 + 5 ** .5) * i
    sp = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1) * V(.082, .096, .1) + V(0, .034, -.014)
    lim = np.array([hairline(np.array([p[2]]), not f)[0] for p in sp]); curls = sp[sp[:, 1] > lim + (.012 if not f else -.0)]
    if f: curls = np.concatenate([curls, [[s * x, y, z] for s in (1, -1) for x, y, z in [(.082, -.03, -.02), (.086, -.06, -.025), (.08, -.085, -.03), (.06, -.09, -.06), (.03, -.09, -.08), (.085, -.0, -.0), (0, -.09, -.085), (.075, -.05, -.055)]]])
    rr = rnd.uniform(.017, .024, len(curls))
    def g(P):
        q0 = H(P); q = mir(q0)
        if style == 1:
            top = ell(q, V(0, .098, .012), V(.058, .034, .076)); d = U(.03, capf(q, .009), top)
            d = d - .0016 * np.sin(q0[:, 0] * 260 + q0[:, 2] * 60) * np.clip((q[:, 1] - .05) * 20, 0, 1)
        elif style == 2:
            top = ell(q0, V(-.012, .096, .022), V(.066, .036, .078)); fr = cone(q0, V(.036, .092, .062), V(-.052, .078, .066), .018, .021)
            d = U(.02, capf(q, .009), top, fr)
            d = S(.012, d, cone(q0, V(.041, .128, .09), V(.043, .135, -.06), .010))
            a = np.arctan2(q0[:, 2], q0[:, 0] + .1); d = d - .0014 * np.sin(a * 60) * np.clip((q[:, 1] - .05) * 20, 0, 1)
        elif style == 3:
            d = capf(q, .010)
            for c, r in zip(curls, rr): d = U(.008, d, sph(q0, c, r))
        elif style == 4:
            d = capf(q, .013, False)
            back = I(.02, ell(q, V(0, -.07, -.052), V(.092, .19, .062)), -(-(q[:, 2] - .012)))
            back = S(.02, back, ell(q, V(0, -.06, .03), V(.066, .13, .075)))
            side = U(.02, cone(q, V(.055, .075, .055), V(.083, .0, .028), .017, .020), cone(q, V(.083, .0, .028), V(.082, -.13, .022), .020, .017), cone(q, V(.082, -.13, .022), V(.07, -.205, .034), .017, .006))
            d = U(.025, d, back, side); d = S(.008, d, cone(q, V(0, .131, .10), V(0, .142, -.04), .007))
            d = d - .0016 * np.sin(np.arctan2(q[:, 0], q[:, 2] + .3) * 90)
        elif style == 5:
            d = U(.012, capf(q, .010, False), sph(q, V(0, .072, -.128), .042)); a = np.arctan2(q0[:, 1] - .072, q0[:, 0]); d = d - .0014 * np.sin(np.arctan2(q[:, 0], q[:, 1] + .05) * 46)
        elif style == 7: # bob, with a fringe
            d = capf(q, .013, False); back = I(.02, ell(q, V(0, -.022, -.044), V(.095, .120, .072)), q[:, 2] - .022); back = S(.02, back, ell(q, V(0, -.06, .035), V(.066, .13, .078)))
            side = U(.02, cone(q, V(.058, .070, .052), V(.084, .0, .034), .017, .020), cone(q, V(.084, .0, .034), V(.080, -.078, .042), .020, .017)); fr = I(.006, ell(q, V(0, .066, .062), V(.070, .040, .040)), .036 + .25 * q[:, 0] ** 2 * 10 - q[:, 1])
            d = U(.02, d, back, side, fr); d = I(.01, d, -.088 - .12 * q[:, 2] - q[:, 1]); d = d - .0015 * np.sin(np.arctan2(q[:, 0], q[:, 2] + .3) * 90) - .0008 * np.sin(q0[:, 0] * 420) * (q[:, 2] > .07)
        elif style == 8: # afro
            b = .0030 * (np.sin(q0[:, 0] * 190) * np.sin(q0[:, 1] * 170 + 1) * np.sin(q0[:, 2] * 180 + 2)) + .0015 * np.sin(q0[:, 0] * 410 + 1) * np.sin(q0[:, 1] * 390) * np.sin(q0[:, 2] * 400)
            d = U(.03, capf(q, .010, not f), ell(q, V(0, .062, -.022), V(.124, .112, .112)) - b); d = S(.022, d, ell(q, V(0, -.030, .105), V(.070, .094, .078))); d = S(.02, d, ell(q, V(0, -.12, .02), V(.09, .07, .13)))
        elif style == 9: # mohawk
            a = np.arctan2(q[:, 1] - .03, q[:, 2] + .012); ro = np.sqrt((q[:, 1] - .03) ** 2 + (q[:, 2] + .012) ** 2); R = .152 + .013 * np.abs(((a * 3.4) % 1) * 2 - 1) - .020 * np.clip((a - 2.2) / .9, 0, 1) - .030 * np.clip((.75 - a) / .5, 0, 1)
            crest = np.maximum(np.maximum(q[:, 0] - np.clip(.021 - .22 * (ro - .085), .003, .024), ro - R), np.maximum(.42 - a, a - 3.75) * .09) * .8; crest = np.where((a < -1.2), np.maximum(np.maximum(q[:, 0] - .018, ro - .118), -q[:, 1] - .06), crest)
            d = U(.008, capf(q, .0026), crest - .0010 * np.sin(a * 85))
        elif style == 10: # shaved sides and a knot on top
            top = I(.012, capf(q, .0125), np.maximum(q[:, 0] - .052, .045 - q[:, 1])); d = U(.006, capf(q, .0028), top - .0012 * np.sin(q0[:, 0] * 330)); bun = ell(q, V(0, .143, -.045), V(.034, .029, .033))
            d = U(.010, d, bun - .0016 * np.sin(np.arctan2(q0[:, 0], q0[:, 2] + .045) * 7 + q[:, 1] * 260))
        elif style == 11: # two braids
            d = capf(q, .012, False); d = S(.006, d, np.maximum(np.abs(q0[:, 0]) - .0012, .03 - q[:, 1])); d = d - .0013 * np.sin(np.arctan2(q[:, 0], q[:, 1] + .05) * 46)
            c = [V(.074, -.030, -.030)]; 
            for i in range(1, 15): c.append(V(.078 + .010 * np.sin(i / 14 * np.pi * .9) - .004 * i / 14, -.030 - i * .0165, -.030 + .070 * min(1, i / 9)))
            for i, m in enumerate(c): d = U(.004, d, ell(q, m + V((.0052 if i % 2 else -.0052), 0, .002), V(.0145, .0135, .0135) * (1 - .022 * i)), ell(q, m + V((-.0052 if i % 2 else .0052), -.008, -.001), V(.0135, .0125, .0125) * (1 - .022 * i)))
            d = U(.004, d, cone(q, c[-1] + V(0, -.012, 0), c[-1] + V(0, -.040, .002), .009, .003))
        elif style == 12: # dreadlocks
            d = capf(q, .012, not f)
            for i in range(11):
                a = np.pi * (.30 + .70 * i / 10); s0 = V(np.sin(a) * .076, .030 + .012 * (i % 3), -.014 + np.cos(a) * .080); m = s0 * V(1.14, 1, 1.14) + V(0, -.062, -.002); L = .125 + .030 * ((i * 7) % 4) / 3
                e = m + V(.004 * ((i % 3) - 1), -L * .72, .004 * ((i * 5) % 3 - 1)); d = U(.004, d, cone(q, s0, m, .0125, .0118), cone(q, m, e, .0118, .0082))
            for i, (x, z) in enumerate([(.018, .048), (.045, .030), (.020, .012), (.048, -.012), (.018, -.030), (.044, -.052), (.016, -.072)]):
                h = V(x, .122 - x * .35 - max(0, abs(z) - .03) * .35, z); m = V(min(x * .8 + .062, .094), .052 - .010 * (i % 2), z * .92 - .016); d = U(.004, d, cone(q, h, m, .0115, .0112), cone(q, m, m + V(.004, -.075 - .018 * (i % 3), -.004), .0112, .0080))
            y2 = q0[:, 1] * 330; d = d - .0011 * np.sin(y2 + np.sin(q0[:, 0] * 90) * 2)
        elif style == 13: # spikes
            d = capf(q, .008)
            for p in sp[(sp[:, 1] > .062)][::2]:
                n = (p - V(0, .0, -.02)) / V(.082, .096, .1); n = n / np.linalg.norm(n); n = n + V(0, .35, .12); n /= np.linalg.norm(n); d = U(.006, d, cone(q0, p * V(.93, .97, .93), p + n * .046, .0170, .0012))
        elif style == 14: # long and wavy
            w = q.copy(); k = np.clip((.05 - q[:, 1]) / .08, 0, 1); w[:, 0] += .0075 * np.sin(q[:, 1] * 62) * k; w[:, 2] += .0055 * np.sin(q[:, 1] * 62 + 1.6) * k
            d = capf(q, .016, False); back = I(.02, ell(w, V(0, -.075, -.055), V(.104, .200, .068)), w[:, 2] - .010); back = S(.02, back, ell(w, V(0, -.06, .03), V(.068, .13, .075)))
            side = U(.02, cone(w, V(.054, .078, .055), V(.088, .0, .028), .019, .023), cone(w, V(.088, .0, .028), V(.090, -.13, .026), .023, .022), cone(w, V(.090, -.13, .026), V(.078, -.215, .038), .022, .007))
            d = U(.025, d, back, side); d = S(.008, d, cone(q0, V(.020, .134, .10), V(.018, .146, -.04), .008)); d = d - .0020 * np.sin(np.arctan2(w[:, 0], w[:, 2] + .3) * 64)
        elif style == 15: # bald on top
            d = I(.010, capf(q, .0058), q[:, 1] - .026 + .10 * np.minimum(0, q[:, 2] + .03) + 1.1 * np.maximum(0, q[:, 2] + .012));  d = d - .0013 * np.sin(np.arctan2(q0[:, 0], q0[:, 2] + .014) * 70)
        elif style == 16: # combed back
            top = ell(q, V(0, .092, .004), V(.066, .040, .086)); nape = ell(q, V(0, -.036, -.066), V(.056, .036, .021)); d = U(.03, capf(q, .010), top); d = U(.02, d, nape); d = d - .0019 * np.sin(q0[:, 0] * 250) * np.clip((q[:, 1] + .02) * 14, 0, 1)
        elif style == 17: # close to the skin: cut by machine, and rows of thin braids
            d = capf(q, .0028)
        elif style == 18: # short on top, faded sides
            top = I(.014, capf(q, .0135), np.maximum(q[:, 0] - .056, .050 - q[:, 1])); d = U(.008, capf(q, .0026), top)
        elif style == 19: # swept up over the forehead
            top = U(.03, ell(q, V(0, .098, .006), V(.060, .040, .080)), ell(q, V(0, .112, .058), V(.052, .036, .036))); top = I(.010, top, .070 - q[:, 1]); d = U(.022, capf(q, .008), top); d = d - .0018 * np.sin(q0[:, 0] * 240) * np.clip((q[:, 1] - .06) * 20, 0, 1)
        elif style in (22, 23): # long, with a fringe; long, with the top tied up
            d = capf(q, .013, False); back = I(.02, ell(q, V(0, -.07, -.052), V(.092, .19, .062)), q[:, 2] - .012); back = S(.02, back, ell(q, V(0, -.06, .03), V(.066, .13, .075)))
            side = U(.02, cone(q, V(.055, .075, .055 if style == 22 else .035), V(.083, .0, .028), .017, .020), cone(q, V(.083, .0, .028), V(.082, -.13, .022), .020, .017), cone(q, V(.082, -.13, .022), V(.07, -.205, .034), .017, .006), cone(q, V(.080, .0, -.004), V(.082, -.170, -.002), .020, .014)); d = U(.025, d, back, side)
            if style == 22: d = U(.012, d, I(.006, ell(q, V(0, .066, .062), V(.070, .040, .040)), .036 + 2.5 * q[:, 0] ** 2 - q[:, 1]))
            else: d = U(.010, d, ell(q, V(0, .126, -.092), V(.031, .029, .030)) - .0014 * np.sin(np.arctan2(q0[:, 0], q0[:, 2] + .092) * 7 + q[:, 1] * 260))
            d = d - .0016 * np.sin(np.arctan2(q[:, 0], q[:, 2] + .3) * 90)
        elif style == 24: # a ponytail high up
            d = capf(q, .010, False); d = d - .0014 * np.sin(np.arctan2(q[:, 0], q[:, 1] + .05) * 46)
            tail = U(.02, sph(q, V(0, .110, -.094), .021), cone(q, V(0, .118, -.108), V(0, .092, -.160), .022, .029), cone(q, V(0, .092, -.160), V(0, -.02, -.178), .029, .028), cone(q, V(0, -.02, -.178), V(0, -.150, -.150), .027, .004)); d = U(.010, d, tail)
        elif style == 25: # one braid over the shoulder
            d = capf(q, .012, False); d = d - .0013 * np.sin(np.arctan2(q[:, 0], q[:, 1] + .05) * 46); K = np.array([[.030, -.050, -.088], [.062, -.072, -.066], [.082, -.098, -.030], [.086, -.128, .004], [.080, -.162, .032], [.074, -.200, .050], [.070, -.238, .058], [.068, -.272, .062]]); u = np.linspace(0, 7, 21); c = np.stack([np.interp(u, range(8), K[:, j]) for j in range(3)], 1); d = U(.02, d, sph(q0, V(.022, -.040, -.090), .022))
            for i, m in enumerate(c): d = U(.004, d, ell(q0, m + V((.0052 if i % 2 else -.0052), 0, .002), V(.0155, .0140, .0140) * (1 - .019 * i)), ell(q0, m + V((-.0052 if i % 2 else .0052), -.007, -.001), V(.0140, .0130, .0130) * (1 - .019 * i)))
            d = U(.004, d, cone(q0, c[-1] + V(0, -.010, 0), c[-1] + V(0, -.038, .002), .008, .003))
        elif style == 27: # short in front, long down the neck
            top = ell(q, V(0, .098, .012), V(.058, .036, .076)); nape = I(.014, ell(q, V(0, -.055, -.068), V(.068, .092, .032)), q[:, 2] + .030); d = U(.03, capf(q, .010), top); d = U(.02, d, nape); d = d - .0016 * np.sin(np.arctan2(q[:, 0], q[:, 2] + .3) * 80)
        else:
            d = capf(q, .010, False); d = d - .0014 * np.sin(np.arctan2(q[:, 0], q[:, 1] + .05) * 46)
            tail = U(.02, sph(q, V(0, .05, -.118), .022), cone(q, V(0, .045, -.13), V(0, -.03, -.165), .024, .030), cone(q, V(0, -.03, -.165), V(0, -.13, -.150), .030, .022), cone(q, V(0, -.13, -.15), V(0, -.215, -.12), .022, .004))
            d = U(.010, d, tail)
        return d * HS
    return g

def braid(P): # the braid of a beard: grown hair leads into it
    q = H(P); s = [ell(q, V((.0052 if i % 2 else -.0052), -.124 - i * .0125, .0765 + i * .0010), V(.0118, .0108, .0100) * (1 - .055 * i)) for i in range(8)]; s2 = [ell(q, V((-.0048 if i % 2 else .0048), -.130 - i * .0125, .0740 + i * .0010), V(.0108, .0098, .0095) * (1 - .055 * i)) for i in range(8)]
    d = U(.002, *s, *s2, cone(q, V(0, -.224, .083), V(0, -.246, .0835), .0060, .0072), cone(q, V(0, -.246, .0835), V(0, -.262, .0835), .0072, .0012))
    return (d - .0008 * np.sin(q[:, 1] * 560 + np.abs(q[:, 0]) * 420) - .0004 * np.sin(np.arctan2(q[:, 0], q[:, 2] - .08) * 14)) * HS
def bead(P): q = H(P); r = np.sqrt(q[:, 0] ** 2 + (q[:, 2] - .0830) ** 2); return np.maximum(r - .0088, np.abs(q[:, 1] + .2255) - .0042) * HS

# ---------- body
def torso(P, f):
    q = mir(P)
    if f:
        d = U(.09, ell(q, V(0, 1.305, -.004), V(.126, .14, .086)), ell(q, V(0, 1.13, .0), V(.104, .15, .078)), ell(q, V(0, .955, -.006), V(.15, .115, .104)))
        d = U(.07, d, ell(q, V(.046, 1.300, .040), V(.066, .058, .050)), sph(q, V(.136, 1.388, -.012), .038), cone(q, V(.02, 1.452, -.02), V(.125, 1.398, -.014), .034, .030))
    else:
        d = U(.09, ell(q, V(0, 1.315, -.004), V(.158, .155, .101)), ell(q, V(0, 1.13, .004), V(.135, .16, .097)), ell(q, V(0, .96, 0), V(.143, .11, .101)))
        d = U(.05, d, ell(q, V(.066, 1.340, .022), V(.088, .085, .060)), sph(q, V(.160, 1.384, -.012), .048), cone(q, V(.02, 1.452, -.02), V(.15, 1.398, -.014), .046, .040))
    return U(.05, d, cone(q, V(0, 1.42, -.016), V(0, 1.50, -.02), .06 if f else .068, .045 if f else .054))
def arm(P, J, f, off=0.0, end=1.0, k=.02):
    q = mir(P); r = (.038, .031, .023) if f else (.047, .038, .028)
    e = J['foreL'] + (J['handL'] - J['foreL']) * end
    return U(k, cone(q, J['armL'], J['foreL'], r[0] + off, r[1] + off), cone(q, J['foreL'], e, r[1] + off, r[1] + (r[2] - r[1]) * end + off))
def upperarm(P, J, f, off, end):
    q = mir(P); r = (.038, .031) if f else (.047, .038); e = J['armL'] + (J['foreL'] - J['armL']) * end
    c = cone(q, J['armL'], e, r[0] + off, r[0] + (r[1] - r[0]) * end + off * 1.3); d = (e - J['armL']) / np.linalg.norm(e - J['armL'])
    return I(.006, c, (q - e) @ d)
def leg(P, J, f, off, wide=0.0):
    q = mir(P); r = (.083, .052, .036) if f else (.085, .056, .041)
    return U(.03, cone(q, J['thighL'] + V(-.004, .0, 0), J['shinL'], r[0] + off, r[1] + off + wide * .5), cone(q, J['shinL'], J['footL'] + V(0, -.0, 0), r[1] + off + wide * .5, r[2] + off + wide), cone(q, J['shinL'] + V(0, -.07, -.012), J['shinL'] + V(0, -.17, -.016), .035, .03))
def front(P): return -(P[:, 2])
def vee(P, top, bot, w): # negative inside an opening that narrows downwards, on the front
    y = np.clip((P[:, 1] - bot) / (top - bot), 0, 1.3); return np.maximum(np.maximum((np.abs(P[:, 0]) - w * y) * .95, bot - P[:, 1]), .0 - P[:, 2])
def hand(side):
    def g(P):
        Q = P.copy(); Q[:, 0] *= side
        d = V(np.sin(A), -np.cos(A), 0); n = V(-np.cos(A), -np.sin(A), 0); z = V(0, 0, 1)   # along the fingers, out of the palm, to the thumb
        q = Q - ORG; l = np.stack([q @ z, q @ d, q @ n], 1)
        p = U(.012, cone(l, V(0, -.012, 0), V(0, .02, 0), .021), box(l, V(-.001, .048, .0), (.036, .038, .0135), .013), ell(l, V(.026, .032, .008), V(.018, .03, .016)))
        for i, (x, L) in enumerate([(.0275, .068), (.0095, .077), (-.0085, .071), (-.0255, .056)]):
            a = V(x, .078 - abs(x - .005) * .15, .0); b = a + V(x * .10, L * .5, .004); c = b + V(x * .04, L * .47, .016)
            p = U(.007, p, U(.003, cone(l, a, b, .0092, .0085), cone(l, b, c, .0085, .0068)))
        p = U(.012, p, U(.003, cone(l, V(.03, .024, .008), V(.056, .056, .017), .0115, .0098), cone(l, V(.056, .056, .017), V(.063, .085, .021), .0098, .0078)))
        return p
    return g

HEADS = [headf(0), headf(1)]
for f in (0, 1):
    s = 'f' if f else 'm'; J = bones(f)
    ORG = J['handL']
    HB = ([-.13, 1.40, -.13], [.13, 1.81, .15])
    add(f'{s}_head', headf(f), *HB, .0028, 3600, SKIN, headw(J), head=True)
    add(f'{s}_head', lips(f), [-.05, 1.57, .05], [.05, 1.63, .125], .0009, 420, LIP, lambda P: one(P, 'head'), .3, True)
    add(f'{s}_head', mouthline(f), [-.05, 1.58, .05], [.05, 1.62, .125], .0007, 120, MOUTH, lambda P: one(P, 'head'), .4, True)
    add(f'{s}_head', brows(f), [-.08, 1.66, .03], [.08, 1.73, .125], .0011, 260, BROW, lambda P: one(P, 'head'), .3, True)
    if not f:
        add('m_braid', braid, [-.03, 1.36, .05], [.03, 1.55, .13], .0013, 1500, HAIR, lambda P: one(P, 'head'), .3, True); add('m_braid', bead, [-.02, 1.40, .07], [.02, 1.43, .12], .0012, 140, METAL, lambda P: one(P, 'head'), .4, True)
    hi, lo = list(eyes('_e', J)); PARTS.pop('_e', None); PARTS[f'{s}_head'].append([hi, lo])
    for st in [*range(1, 20), 22, 23, 24, 25, 27]: # the other styles are combed over one of these
        lo_y = {4: 1.38, 6: 1.38, 3: 1.50, 7: 1.54, 11: 1.32, 12: 1.38, 14: 1.36, 22: 1.38, 23: 1.38, 24: 1.44, 25: 1.30, 27: 1.42}.get(st, 1.56)
        add(f'{s}_hair{st}', hair(st, f), [-.165, lo_y, -.24], [.165, 1.93 if st in (8, 9, 10, 13) else 1.87, .15], .0036, 2600 if st in (11, 12, 13, 25) else 1700 if st in (3, 4, 7, 8, 14, 22, 23) else 1100, HAIR, lambda P: one(P, 'head'), .25, True)
    HW = lambda P: seg_weights(P, J, ['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'], f, 9)
    for sd in (1, -1):
        c = ORG * V(sd, 1, 1); add(f'{s}_hands', hand(sd), c - V(.09, .19, .06) - V(max(0, -sd) * .1, 0, 0), c + V(.09, .05, .09) + V(max(0, sd) * .1, 0, 0), .0027, 1100, SKIN, HW, .16)
    UP = ['hips', 'spine', 'chest', 'neck', 'armL', 'foreL', 'armR', 'foreR']; LEG = ['hips', 'thighL', 'shinL', 'thighR', 'shinR']
    uw = lambda P: seg_weights(P, J, UP, f); lw = lambda P: seg_weights(P, J, LEG, f, 6)
    B = ([-.52, .80, -.17], [.52, 1.56, .2]); L = ([-.24, .04, -.17], [.24, 1.12, .17])
    neckcut = lambda P: sph(P, V(0, 1.535, .012), .070 if f else .078)
    shirt = lambda P, o=.007: S(.006, I(.01, U(.035, torso(P, f) - o, arm(P, J, f, o, .97)), .93 - P[:, 1]), neckcut(P))
    def collar(P):
        q = mir(P); c = cone(q, V(0, 1.44, -.024), V(0, 1.56, -.012), .058 if f else .066, .053 if f else .061)
        b = np.maximum(np.abs(c) - .0045, np.maximum(1.468 - .16 * q[:, 2] - q[:, 1], q[:, 1] - (1.508 - .30 * np.maximum(q[:, 2], 0))))
        return np.maximum(b, -(np.maximum(q[:, 0] - (1.52 - q[:, 1]) * .25, -q[:, 2])))
    def trousers(P, wide=.012):
        d = U(.035, I(.012, torso(P, f) - .010, P[:, 1] - 1.035), leg(P, J, f, .010, wide)); return I(.004, d, .055 - P[:, 1])
    belt = lambda P: np.maximum(np.maximum(torso(P, f) - .0155, np.abs(P[:, 1] - 1.028) - .015), -(torso(P, f) - .004))
    def shoes(P):
        q = mir(P); x = J['footL'][0]
        d = U(.03, cone(q, V(x, .052, -.03), V(x + .006, .046, .05), .036, .037), cone(q, V(x + .006, .043, .05), V(x + .011, .036, .125), .037, .029), cone(q, V(x, .06, -.022), V(x, .10, -.014), .034, .034))
        return np.maximum(d, .004 - q[:, 1])
    fw = lambda P: seg_weights(P, J, ['footL', 'footR', 'shinL', 'shinR'], f, 9)
    def shell(P, a, b, m): t = torso(P, f); return np.maximum(np.maximum(t - b, a - t), m)
    for o in range(4):
        n = f'{s}_out{o}'
        dress = o == 3 and f
        if not dress: add(n, trousers, *L, .0065, 1700, TROUS, lw)
        add(n, shoes, [-.2, -.0, -.1], [.2, .16, .18], .005, 700, SHOE, fw)
        if o in (0, 1, 2):
            cuffs = lambda P: I(.002, arm(P, J, f, .0095, 1.04), np.abs((mir(P) - J['handL']) @ V(np.sin(A), -np.cos(A), 0) + .0145) - .0105)
            chest = lambda P: np.maximum(shirt(P), np.maximum(np.maximum(np.abs(P[:, 0]) - .095, 1.08 - P[:, 1]), -P[:, 2] - .03 * (P[:, 1] > 1.44)))
            add(n, shirt if o else (lambda P: np.minimum(chest(P), cuffs(P))), *B, .0065 if o else .005, 2300 if o else 1300, SHIRT, uw)
            add(n, collar, [-.1, 1.42, -.12], [.1, 1.56, .1], .003, 500, SHIRT, uw)
        if o == 0:
            hem = .800 if not f else .842; jw = lambda P: np.where((P[:, 1] < 1.0)[:, None] & (np.abs(P[:, 0]) < .235)[:, None], seg_weights(P, J, ['hips', 'spine', 'thighL', 'thighR'], f, 4), seg_weights(P, J, UP, f)); SD = V(np.sin(A), -np.cos(A), 0)
            def jacket(P):
                q = mir(P); y = np.clip((1.035 - P[:, 1]) / .235, 0, 1.1); rx = (.150 if not f else .126) + (.049 if not f else .072) * y ** (.8 if not f else .62); rz = (.108 if not f else .100) + (.029 if not f else .038) * y ** .7; zc = -.002 - .006 * y
                sk = np.maximum((np.sqrt((P[:, 0] / rx) ** 2 + ((P[:, 2] - zc) / rz) ** 2) - 1) * .12, P[:, 1] - 1.035); t = U(.055, torso(P, f) - .019, sk) if f else U(.055, torso(P, f) - .019, sk, ell(q, V(0, 1.12, 0), V(.158, .17, .092))) # the skirt of the jacket covers the hips
                sl = I(.003, arm(P, J, f, .0145, 1.02), (q - J['handL']) @ SD + .017); d = U(.035, t, sl); d = I(.003, d, hem - .016 * np.clip(np.abs(P[:, 0]) / .2, 0, 1) - P[:, 1]);
                d = S(.002, d, np.maximum(np.maximum(np.abs(P[:, 0]) - .0022 - .05 * np.maximum(.945 - P[:, 1], 0), P[:, 1] - .95), P[:, 2] + .03)) # the vent at the back
                d = S(.006, d, neckcut(P) - .010)
                d = S(.004, d, vee(P, 1.47, 1.135, .072)); return np.maximum(S(.004, d, np.maximum(np.maximum(np.abs(P[:, 0]) - .13 * np.maximum(1.005 - P[:, 1], 0) - 1.5 * np.maximum(hem + .075 - P[:, 1], 0) ** 1.6, P[:, 1] - 1.005), -P[:, 2])), -(torso(P, f) - .009) * .0 - 1)
            add(n, jacket, [-.55, .76, -.18], [.55, 1.56, .2], .0052, 4600, MAIN, jw)
            def lapel(P):
                y = np.clip((P[:, 1] - 1.135) / (1.47 - 1.135), 0, 1.2); x = np.abs(P[:, 0]); w = .018 + .034 * np.clip(y * 1.6, 0, 1); w = np.where(y > .72, w - (y - .72) * .07, w)
                m = np.maximum(np.maximum(.072 * y - .001 - x, x - .072 * y - w), np.maximum(1.14 - P[:, 1], np.maximum(P[:, 1] - 1.462, -P[:, 2])))
                m = np.maximum(m, -np.maximum(np.abs(y - .765 - (x - .072 * y - w) * 1.2) - .010 - (x - .072 * y - w * .55) * .55, .072 * y + w * .55 - x)) # the notch between collar and lapel
                return shell(P, .014, .0245, m * .9)
            add(n, lapel, [-.16, 1.12, .0], [.16, 1.49, .17], .0023, 2300, LAPEL, uw)
            ZB = [max(z for z in np.arange(.06, .16, .0005) if jacket(np.array([[.006, y, z]]))[0] < 0) for y in (1.10, 1.02)]
            add(n, lambda P: np.minimum(ell(P, V(0, 1.10, ZB[0] + .001), V(.0085, .0085, .0042)), ell(P, V(0, 1.02, ZB[1] + .001), V(.0085, .0085, .0042))), [-.03, .98, .08], [.03, 1.13, .15], .003, 120, LAPEL, uw)
        if o == 0:
            def tie(P):
                y = P[:, 1]; w = np.interp(y, [1.10, 1.14, 1.40, 1.425, 1.445, 1.465], [.0, .034, .016, .013, .020, .017]); return U(.004, shell(P, .004, .0145, np.maximum(np.maximum(np.abs(P[:, 0]) - w, 1.10 - y), y - 1.462) * .9), np.maximum(sph(P, V(0, 1.462, .064 if not f else .054), .0165), -P[:, 2]))
            add(n, tie, [-.05, 1.08, .02], [.05, 1.50, .17], .0024, 900, TIE, uw)
        if o == 1:
            def vest(P):
                d = I(.008, torso(P, f) - .0185, .985 - .02 * np.cos(P[:, 0] * 22) - P[:, 1]); d = S(.006, d, neckcut(P) - .012); d = S(.006, d, cone(mir(P), J['armL'] + V(.03, .03, 0), J['armL'] + V(.02, -.09, 0), .068, .055))
                return S(.004, d, vee(P, 1.48, 1.21, .068))
            add(n, vest, *B, .0055, 2400, MAIN, uw)
            zf = .125 if not f else .105
            def bow(P):
                q = mir(P); z = .068 if not f else .058; return U(.004, np.maximum(cone(q, V(.004, 1.457, z), V(.04, 1.457, z - .008), .009, .0215), np.abs(q[:, 2] - z + q[:, 0] * .2) - .009), sph(q, V(0, 1.457, z + .002), .0105))
            add(n, bow, [-.08, 1.42, .02], [.08, 1.50, .10], .003, 360, TIE, uw)
        if o == 2: add(n, belt, [-.2, 1.0, -.15], [.2, 1.06, .15], .004, 500, SHOE, uw)
        if o == 3:
            aw = lambda P: seg_weights(P, J, ['chest', 'armL', 'foreL', 'armR', 'foreR'], f)
            if not f:
                add(n, lambda P: S(.006, I(.008, U(.03, torso(P, f) - .011 - .012 * np.clip((1.15 - P[:, 1]) / .15, 0, 1), upperarm(P, J, f, .014, .62)), .915 - P[:, 1]), neckcut(P) - .004), *B, .0065, 2000, MAIN, uw)
                add(n, lambda P: arm(P, J, f, 0, 1.0), *B, .006, 1100, SKIN, aw)
            else:
                skin = lambda P: np.minimum(I(.004, U(.035, torso(P, f), arm(P, J, f, 0, 1.0)), 1.24 - P[:, 1]), np.maximum(arm(P, J, f, 0, 1.0), P[:, 1] - 1.26))
                add(n, skin, *B, .006, 1900, SKIN, uw)
                def gown(P):
                    q = mir(P); y = np.clip((.96 - P[:, 1]) / .46, 0, 1); rx = .156 + .045 * y; rz = .110 + .074 * y
                    sk = (np.sqrt((P[:, 0] / rx) ** 2 + (P[:, 2] / rz) ** 2) - 1) * .105 - .004 * np.sin(np.arctan2(P[:, 2], P[:, 0]) * 14) * y
                    sk = np.maximum(sk, np.maximum(.50 - P[:, 1], P[:, 1] - .955)); top = I(.006, torso(P, f) - .008, P[:, 1] - 1.375 + .22 * np.sqrt((q[:, 0] - .06) ** 2 + .0006) + .25 * np.maximum(-P[:, 2], 0))
                    top = I(.004, top, .90 - P[:, 1]); st = np.maximum(shellst(P), np.maximum(np.abs(q[:, 0] - .068) - .009, 1.33 - P[:, 1]))
                    return U(.012, U(.018, sk, top), st)
                shellst = lambda P: np.maximum(torso(P, f) - .006, -(torso(P, f) + .004))
                gw = lambda P: seg_weights(P, J, ['hips', 'spine', 'chest', 'thighL', 'thighR'], f, 4)
                add(n, gown, [-.25, .48, -.22], [.25, 1.50, .22], .0065, 2600, MAIN, gw)
                add(n, lambda P: I(.004, leg(P, J, f, 0, 0), P[:, 1] - .72), *L, .006, 1000, SKIN, lw)
# ---------- extras, the same for everyone
hd = lambda P: one(P, 'head')
def ring(P, sun):
    q = mir(H(P)); c = V(.031, .0025, .0985); l = q - c; l = np.stack([l[:, 0], l[:, 1], l[:, 2] + .45 * np.maximum(l[:, 0], 0) + .0], 1)
    rr = np.sqrt((l[:, 0] / 1.12) ** 2 + (l[:, 1] / .92) ** 2) - .0205; d = np.sqrt(rr ** 2 + l[:, 2] ** 2) - .0019
    return U(.002, d, cone(q, V(0, .006, .1025), V(.010, .006, .0995), .0017), cone(q, V(.0525, .006, .0885), V(.084, .006, .02), .0019), cone(q, V(.084, .006, .02), V(.086, -.004, -.018), .0019)) * HS
def lens(P):
    q = mir(H(P)); l = q - V(.031, .0025, .0985); return np.maximum(np.sqrt((l[:, 0] / 1.12) ** 2 + (l[:, 1] / .92) ** 2) - .0205, np.abs(l[:, 2] + .45 * np.maximum(l[:, 0], 0)) - .0014) * HS
G = ([-.11, 1.62, -.04], [.11, 1.71, .13])
add('x1', lambda P: ring(P, 0), *G, .0016, 900, METAL, hd, .3, True)
add('x2', lambda P: ring(P, 1), *G, .0016, 900, METAL, hd, .3, True); add('x2', lens, *G, .0016, 260, LENS, hd, .3, True)
def hat(P):
    q = H(P); r = np.sqrt((q[:, 0] / .98) ** 2 + ((q[:, 2] + .006) / 1.12) ** 2); y = q[:, 1] - .070 - .5 * np.maximum(r - .10, 0) ** 1 * .12 + .18 * q[:, 2] * 0
    brim = np.maximum(np.maximum(r - .152, np.abs(y) - .0032), .075 - r); cr = np.maximum(r - (.099 - .12 * np.clip(q[:, 1] - .07, 0, .1)), np.maximum(.066 - q[:, 1], q[:, 1] - .158)) - .0
    cr = S(.02, cr, ell(q, V(0, .172, 0), V(.022, .026, .09))); return U(.008, brim, cr) * HS
add('x3', hat, [-.2, 1.71, -.22], [.2, 1.87, .22], .0042, 1300, HAT, hd, .3, True)
add('x3', lambda P: (lambda q: np.maximum(np.sqrt((q[:, 0] / .98) ** 2 + ((q[:, 2] + .006) / 1.12) ** 2) - .1015, np.maximum(.075 - q[:, 1], q[:, 1] - .094)) * HS)(H(P)), [-.2, 1.71, -.2], [.2, 1.80, .2], .004, 300, TIE, hd, .3, True)

pickle.dump(MADE, open(KEEP, 'wb'))

# ---------- pack: positions as 16 bit, normals and weights as 8 bit
blob = bytearray(); meta = {'bones': ORDER, 'parent': PARENT, 'rest': {('f' if f else 'm'): [bones(f)[n].round(5).tolist() for n in ORDER] for f in (0, 1)}, 'scale': 2.2 / 32767, 'parts': {}}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
tot = 0
for name, pieces in PARTS.items():
    lods = []
    for l in range(2):
        vs, ns, ts, rs, ii, ww, hh = [], [], [], [], [], [], []; k = 0
        for pc in pieces:
            v, n, t, r, (i, w), h = pc[l]; vs.append(v); ns.append(n); ts.append(t + k); rs.append(r); ii.append(i); ww.append(w); hh.append(np.full(len(v), int(h))); k += len(v)
        v = np.concatenate(vs); w = np.concatenate(ww); wi = np.round(w * 255).astype(int); wi[:, 0] += 255 - wi.sum(1); wi = np.clip(wi, 0, 255)
        t = np.concatenate(ts)
        lods.append({'v': len(v), 't': len(t), 'pos': put(np.round(v / (2.2 / 32767)).astype('<i2')), 'nor': put(np.round(np.concatenate(ns) * 127).astype('i1')),
                     'reg': put((np.concatenate(rs) + 128 * np.concatenate(hh)).astype('u1')), 'bi': put(np.concatenate(ii).astype('u1')), 'bw': put(wi.astype('u1')), 'idx': put(t.astype('<u2'))})
        if l == 0: tot += len(t)
    meta['parts'][name] = lods
js = json.dumps(meta, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'people.bin')
open(out, 'wb').write(struct.pack('<I', len(js)) + js + blob)
print('people.bin', os.path.getsize(out) // 1024, 'KB', tot, 'triangles in all parts')
