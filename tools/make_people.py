"""Models the casino's characters from code and writes public/people.bin.
Every part (head, hair, jacket, ...) is a signed distance field turned into a mesh, thinned, and tied to bones.
Run: python3 tools/make_people.py   (needs numpy, scipy, scikit-image, fast-simplification)
"""
import json, os, struct, sys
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

PARTS = {}
def add(name, f, lo, hi, step, tris, region, w, lod=.24, head=False):
    hi_, lo_ = mesh(f, lo, hi, step, tris, max(24, int(tris * lod)))
    PARTS.setdefault(name, []).append([(v, n, t, np.full(len(v), region), w(v), head) for v, n, t in (hi_, lo_)])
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
def capf(q, off, short=True, k=.012):
    return I(k, cranium(q) - off, -(q[:, 1] - hairline(q[:, 2] - .25 * np.maximum(0, np.abs(q[:, 0]) - .045), short)))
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
        else:
            d = capf(q, .010, False); d = d - .0014 * np.sin(np.arctan2(q[:, 0], q[:, 1] + .05) * 46)
            tail = U(.02, sph(q, V(0, .05, -.118), .022), cone(q, V(0, .045, -.13), V(0, -.03, -.165), .024, .030), cone(q, V(0, -.03, -.165), V(0, -.13, -.150), .030, .022), cone(q, V(0, -.13, -.15), V(0, -.215, -.12), .022, .004))
            d = U(.010, d, tail)
        return d * HS
    return g

def moustache(P):
    q = mir(H(P)); q0 = H(P); x = q[:, 0]; u = np.clip(x / .033, 0, 1.3)
    c = -.0503 - .0135 * u ** 2.2; h = .0066 * np.clip(1 - .72 * u ** 2.5, .05, 1) - .0016 * np.exp(-(x / .0035) ** 2)
    m = np.maximum(np.maximum(np.abs(q[:, 1] - c) - h, x - .033), .03 - q[:, 2])
    return on_face(0, q, m * .9, .0058 + .0007 * np.sin(q0[:, 0] * 900 + q[:, 1] * 500 * np.sign(q0[:, 0])))
def beard(P):
    q = mir(H(P)); q0 = H(P); x, y, z = q.T
    top = np.interp(z, [-.02, .01, .035, .06, .080, .092, .11], [.022, .008, -.030, -.050, -.0585, -.0725, -.0735])
    m = np.maximum(np.maximum(y - top, -.012 - z), -.128 - y); chin = np.clip((-.058 - y) / .05, 0, 1); edge = np.clip((top - y) / .014, 0, 1)
    th = (.0028 + .0042 * edge + .0085 * chin * edge) + .0009 * np.sin(np.arctan2(q0[:, 0], z + .02) * 95 + y * 60)
    return on_face(0, q, m * .8, th)

def full(q, y0=None): # the outline of a full beard, and how far each point is from its upper edge
    x, y, z = q.T; top = np.interp(z, [-.02, .01, .035, .06, .080, .092, .11], [.022, .008, -.030, -.050, -.0585, -.0725, -.0735])
    return np.maximum(np.maximum(y - top, -.012 - z), -.128 - y), top
def ridges(P, a=95, b=60, h=.0009): q0 = H(P); return h * np.sin(np.arctan2(q0[:, 0], q0[:, 2] + .02) * a + np.abs(q0[:, 1]) * b)
def mus(style):
    def g(P):
        q = mir(H(P)); q0 = H(P); x, y, z = q.T; front = .03 - z; hairs = .0007 * np.sin(q0[:, 0] * 900 + y * 500 * np.sign(q0[:, 0]))
        if style == 1: return moustache(P)
        if style == 2: # handlebar: full in the middle, the ends curl up
            u = np.clip(x / .030, 0, 1.3); d = on_face(0, q, np.maximum(np.maximum(np.abs(y + .0503 + .0075 * u ** 2) - .0062 * np.clip(1 - .45 * u ** 2, .2, 1), x - .030), front) * .9, .0058 + hairs) / HS
            return U(.004, d, cone(q, V(.022, -.0555, .0935), V(.039, -.0600, .0850), .0048, .0036), cone(q, V(.039, -.0600, .0850), V(.050, -.0530, .0790), .0036, .0026), cone(q, V(.050, -.0530, .0790), V(.0515, -.0430, .0785), .0026, .0018), cone(q, V(.0515, -.0430, .0785), V(.0455, -.0400, .0800), .0018, .0012)) * HS
        if style == 3: # pencil
            u = np.clip(x / .026, 0, 1.3); return on_face(0, q, np.maximum(np.maximum(np.abs(y + .0520 + .0035 * u ** 1.5) - .0019 * np.clip(1.1 - .7 * u ** 2, .1, 1), np.maximum(x - .026, .0016 - x)), front) * .9, .0030)
        if style == 4: # thick and straight
            u = np.clip(x / .031, 0, 1.3); return on_face(0, q, np.maximum(np.maximum(np.abs(y + .0505 + .0055 * u ** 2) - .0082 * np.clip(1 - .3 * u ** 3, .2, 1), x - .031), front) * .9, .0078 + hairs * 1.3)
        if style == 5: # horseshoe: down both sides of the mouth
            u = np.clip(x / .034, 0, 1.3); a = np.maximum(np.maximum(np.abs(y + .0500 + .006 * u ** 2) - .0058, x - .0345), front); b = np.maximum(np.maximum(np.abs(x - .0300) - .0058, y + .050), -.112 - y)
            return on_face(0, q, np.maximum(U(.004, a, b), front) * .9, .0060 + hairs)
        if style == 6: # walrus: hangs over the mouth
            u = np.clip(x / .038, 0, 1.3); return on_face(0, q, np.maximum(np.maximum(np.abs(y + .0555 + .0125 * u ** 2) - .0118 * np.clip(1 - .5 * u ** 2.5, .1, 1), x - .038), front) * .8, .0112 - .004 * u ** 2 + hairs * 1.8)
        return U(.003, cone(q, V(.003, -.0505, .0960), V(.022, -.0535, .0935), .0036, .0036), cone(q, V(.022, -.0535, .0935), V(.044, -.0520, .0830), .0034, .0024), cone(q, V(.044, -.0520, .0830), V(.0585, -.0330, .0790), .0024, .0016), cone(q, V(.0585, -.0330, .0790), V(.0600, -.0080, .0800), .0016, .0008)) * HS # thin, waxed upwards
    return g
def brd(style):
    def g(P):
        q = mir(H(P)); x, y, z = q.T; m, top = full(q); chin = np.clip((-.058 - y) / .05, 0, 1); edge = np.clip((top - y) / .014, 0, 1); front = .035 - z
        if style == 1: return beard(P)
        if style == 2: # trimmed close, with a clean line
            t2 = np.interp(z, [-.02, .01, .035, .06, .080, .092, .11], [.022, -.006, -.043, -.060, -.0665, -.0740, -.0750]); return on_face(0, q, np.maximum(m, y - t2) * .8, .0026 + .0012 * chin + ridges(P, 95, 60, .0004))
        if style == 3: # chin only, to a point
            w = np.interp(y, [-.135, -.115, -.085, -.076, -.070], [.008, .020, .022, .010, .005]); d = on_face(0, q, np.maximum(np.maximum(x - w, np.maximum(y + .0705, -.122 - y)), front) * .8, .0055 + .006 * chin + ridges(P)) / HS
            return U(.012, d, cone(q, V(0, -.105, .076), V(0, -.142, .080), .0125, .003)) * HS
        if style == 4: # round the mouth
            a = np.maximum(np.maximum(np.abs(x - .0300) - .0056, y + .048), -.100 - y); b = np.maximum(np.maximum(x - .0350, y + .0760), -.124 - y); c = np.maximum(x - .0045, np.maximum(y + .0700, -.080 - y))
            return on_face(0, q, np.maximum(U(.006, a, b, c), front) * .8, .0048 + .0045 * chin * np.clip((-.076 - y) / .01, 0, 1) + ridges(P, 95, 60, .0006))
        if style == 5: # long
            d = beard(P) / HS; r = q * V(1, 1, 1.35); l = U(.03, cone(r, V(0, -.095, .058 * 1.35), V(0, -.165, .066 * 1.35), .047, .040), cone(r, V(0, -.165, .066 * 1.35), V(0, -.245, .070 * 1.35), .040, .007))
            return (U(.02, d, l) - .0016 * np.sin(np.arctan2(H(P)[:, 0], .10 + y * .2) * 44 + np.sin(y * 70) * .8) * np.clip((-.08 - y) / .04, 0, 1)) * HS
        if style == 6: # whiskers on the cheeks, the chin bare
            return on_face(0, q, np.maximum(m, np.maximum(.0315 - x, z - .083)) * .8, .0045 + .0060 * edge + ridges(P))
        if style == 7: # a line along the jaw
            low = np.interp(z, [-.02, .01, .035, .06, .080, .11], [.022, -.034, -.066, -.082, -.0905, -.0940]); return on_face(0, q, np.maximum(m, y - low) * .8, .0040 + ridges(P, 95, 60, .0004))
        d = beard(P) / HS; q0 = H(P); s = [sph(q0, V((.0055 if i % 2 else -.0055), -.128 - i * .0155, .074 + i * .0012), .0150 - i * .0011) for i in range(6)] # a braid
        s2 = [sph(q0, V((-.0050 if i % 2 else .0050), -.134 - i * .0155, .078 + i * .0012), .0125 - i * .0010) for i in range(6)]
        return U(.012, d, U(.003, *s, *s2, cone(q0, V(0, -.215, .082), V(0, -.244, .083), .0085, .0095), cone(q0, V(0, -.244, .083), V(0, -.262, .083), .0095, .002))) * HS
    return g
def bead(P): q = H(P); r = np.sqrt(q[:, 0] ** 2 + (q[:, 2] - .0815) ** 2); return np.maximum(r - .0125, np.abs(q[:, 1] + .2165) - .0050) * HS

# ---------- body
def torso(P, f):
    q = mir(P)
    if f:
        d = U(.09, ell(q, V(0, 1.305, -.004), V(.126, .14, .086)), ell(q, V(0, 1.13, .0), V(.104, .15, .078)), ell(q, V(0, .955, -.006), V(.15, .115, .104)))
        d = U(.07, d, ell(q, V(.046, 1.300, .040), V(.066, .058, .050)), sph(q, V(.136, 1.388, -.012), .038), cone(q, V(.02, 1.452, -.02), V(.125, 1.398, -.014), .034, .030))
    else:
        d = U(.09, ell(q, V(0, 1.315, -.004), V(.158, .155, .101)), ell(q, V(0, 1.13, .004), V(.135, .16, .097)), ell(q, V(0, .96, 0), V(.143, .11, .101)))
        d = U(.05, d, ell(q, V(.07, 1.355, .048), V(.075, .055, .05)), sph(q, V(.160, 1.384, -.012), .048), cone(q, V(.02, 1.452, -.02), V(.15, 1.398, -.014), .046, .040))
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
        for st in range(1, 8): add(f'm_mus{st}', mus(st), [-.078, 1.525, .05], [.078, 1.675, .145], .0011 if st in (2, 3, 7) else .0012, 900 if st in (2, 5, 7) else 700, HAIR, lambda P: one(P, 'head'), .3, True)
        for st in range(1, 9): add(f'm_brd{st}', brd(st), [-.105, {5: 1.36, 8: 1.35, 3: 1.49}.get(st, 1.505), -.03], [.105, 1.705, .145], .0020, 2300 if st in (5, 8) else 1700 if st in (1, 6) else 1200, HAIR, (lambda P: one(P, 'head')) if st in (3, 5, 8) else headw(J), .25, True)
        add('m_brd8', bead, [-.03, 1.39, .06], [.03, 1.46, .13], .0014, 160, METAL, lambda P: one(P, 'head'), .4, True)
    hi, lo = list(eyes('_e', J)); PARTS.pop('_e', None); PARTS[f'{s}_head'].append([hi, lo])
    for st in range(1, 7):
        lo_y = {4: 1.38, 6: 1.38, 3: 1.50}.get(st, 1.56)
        add(f'{s}_hair{st}', hair(st, f), [-.15, lo_y, -.24], [.15, 1.87, .15], .0036, 1700 if st in (3, 4) else 1100, HAIR, lambda P: one(P, 'head'), .25, True)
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
            cuffs = lambda P: np.maximum(arm(P, J, f, .0085, .985), -((mir(P) - J['handL']) @ V(np.sin(A), -np.cos(A), 0) + .03))
            chest = lambda P: np.maximum(shirt(P), np.maximum(np.maximum(np.abs(P[:, 0]) - .095, 1.08 - P[:, 1]), -P[:, 2] - .03 * (P[:, 1] > 1.44)))
            add(n, shirt if o else (lambda P: np.minimum(chest(P), cuffs(P))), *B, .0065 if o else .005, 2300 if o else 1300, SHIRT, uw)
            add(n, collar, [-.1, 1.42, -.12], [.1, 1.56, .1], .003, 500, SHIRT, uw)
        if o == 0:
            hem = .845 if not f else .875
            def jacket(P):
                q = mir(P); t = U(.05, torso(P, f) - .019, ell(q, V(0, .93, -.002), V(.163 if not f else .172, .15, .119 if not f else .124)))
                d = U(.035, t, arm(P, J, f, .013, .93)); d = I(.008, d, hem - P[:, 1]); d = S(.006, d, neckcut(P) - .010)
                d = S(.004, d, vee(P, 1.47, 1.135, .072)); return np.maximum(S(.004, d, np.maximum(np.maximum(np.abs(P[:, 0]) - .25 * np.maximum(1.0 - P[:, 1], 0), P[:, 1] - 1.0), -P[:, 2])), -(torso(P, f) - .009) * .0 - 1)
            add(n, jacket, *B, .0065, 2700, MAIN, uw)
            def lapel(P):
                y = np.clip((P[:, 1] - 1.135) / (1.47 - 1.135), 0, 1.2); x = np.abs(P[:, 0]); w = .018 + .034 * np.clip(y * 1.6, 0, 1); w = np.where(y > .72, w - (y - .72) * .07, w)
                m = np.maximum(np.maximum(.072 * y - .001 - x, x - .072 * y - w), np.maximum(1.14 - P[:, 1], np.maximum(P[:, 1] - 1.462, -P[:, 2])))
                return shell(P, .014, .0250, m * .9)
            add(n, lapel, [-.16, 1.12, .0], [.16, 1.49, .17], .0028, 1500, LAPEL, uw)
            add(n, lambda P: np.minimum(sph(P, V(0, 1.10, (.118 if not f else .098) + .008), .008), sph(P, V(0, 1.02, (.119 if not f else .109) + .010), .008)), [-.03, .98, .08], [.03, 1.13, .15], .003, 120, LAPEL, uw)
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
