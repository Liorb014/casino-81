"""Human heads and hands for the characters, written to public/faces.bin.

The shapes come from the MakeHuman base mesh and its targets, which are CC0 (public domain). Get the data with
  git clone --depth 1 https://github.com/makehumancommunity/makehuman
and run:  MH=<that folder>/makehuman/data python3 tools/make_faces.py
Every head is moved so that its eyes and the line between its lips are where the game's rules expect them.
"""
import json, os, struct
import numpy as np
import fast_simplification as fs
from scipy.spatial import cKDTree
D = os.environ.get('MH', '/home/claude/mh2/makehuman/makehuman/data') + '/'
SKIN, HAIR, WHITE, IRIS, BROW, PUPIL = 0, 1, 2, 3, 10, 15
HC, HS, A = np.array([0, 1.668, .002]), 1.13, np.radians(38)
EYE, LINE = np.array([0, 1.6714, .0800]), 1.5996
LID, OLD = .016, .032 # how far a byte of a movement reaches
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def ss(a, b, v): k = np.clip((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k)

# ---------- the source
def read():
    v, G, g = [], {}, None
    for l in open(D + '3dobjs/base.obj'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f': G.setdefault(g, []).append([int(x.split('/')[0]) - 1 for x in p[1:]])
    return np.array(v) / 10, {k: [q for q in f if len(q) == 4] for k, f in G.items()}
BASE, G = read(); IDX = {g: np.unique([a for q in f for a in q]) for g, f in G.items() if f}
def target(name):
    d = np.zeros_like(BASE)
    for l in open(D + 'targets/' + name + '.target'):
        p = l.split()
        if p and p[0] != '#' and len(p) == 4: d[int(p[0])] = [float(x) for x in p[1:]]
    return d / 10
def human(sex, race, age, extra=()):
    d = BASE.copy()
    for r, k in race: d += k * ((1 - age) * target(f'macrodetails/{r}-{sex}-young') + (age * target(f'macrodetails/{r}-{sex}-old') if age else 0))
    d += (1 - age) * target(f'macrodetails/universal-{sex}-young-averagemuscle-averageweight') + (age * target(f'macrodetails/universal-{sex}-old-averagemuscle-averageweight') if age else 0)
    for n, k in extra: d += k * target(n)
    return d
REF = None
def marks(v):
    global REF
    if REF is None:
        d = human('male', (('caucasian', .75), ('asian', .25)), 0); b = IDX['body']; near = lambda x, y, z: b[np.argmin(np.linalg.norm(d[b] - [x, y, z], axis=1))]
        REF = dict(up=near(0, .7290, .1594), ulow=near(0, .7213, .1536), llow=near(0, .7201, .1534), lo=near(0, .7092, .1500), corner=b[np.argmin(np.abs(d[b][:, 1] - .7205) * 3 + np.abs(d[b][:, 0] - .0262) + np.abs(d[b][:, 2] - .1330))])
    e = v[IDX['helper-l-eye']]; return dict(eye=(e.max(0) + e.min(0)) / 2, mouth=(v[REF['ulow']][1] + v[REF['llow']][1]) / 2, **{k: v[i] for k, i in REF.items()})
def place(v):
    m = marks(v); v = v + (EYE - m['eye']) * [0, 1, 1]; k = (EYE[1] - LINE) / (m['eye'][1] - m['mouth']); y = v[:, 1].copy(); low = np.maximum(0, EYE[1] - y)
    v[:, 1] = y - low * (k - 1) * np.clip(1 - (low - .12) / .10, 0, 1); return v

# ---------- surfaces
def refine(Q, n):
    """One Catmull-Clark step: gives a function for any values on the points, the fine quads, and which fine points belong to which quad."""
    Q = np.asarray(Q); E = {}; ef = []
    for i, q in enumerate(Q):
        for a, b in zip(q, np.roll(q, -1)):
            j = E.setdefault((min(a, b), max(a, b)), len(E))
            if j == len(ef): ef.append([])
            ef[j].append(i)
    ev = np.array(list(E)); inner = np.array([len(x) == 2 for x in ef]); f0 = np.array([x[0] for x in ef]); f1 = np.array([x[-1] for x in ef])
    val = np.bincount(Q.ravel(), minlength=n).astype(float); ec = np.bincount(ev.ravel(), minlength=n).astype(float); be = ev[~inner]; bc = np.bincount(be.ravel(), minlength=n)
    def fine(P):
        fp = P[Q].mean(1); em = P[ev].mean(1); ep = np.where(inner[:, None], (em * 2 + fp[f0] + fp[f1]) / 4, em); s = np.zeros_like(P); es = np.zeros_like(P); bs = np.zeros_like(P)
        np.add.at(s, Q.ravel(), np.repeat(fp, 4, 0))
        for k in (0, 1): np.add.at(es, ev[:, k], em); np.add.at(bs, be[:, k], em[~inner])
        v = np.maximum(val, 1)[:, None]; N = (s / v + 2 * es / np.maximum(ec, 1)[:, None] + (v - 3) * P) / v; b = bc > 0; N[b] = (P[b] * 2 + bs[b] / bc[b][:, None] * 2) / 4
        return np.concatenate([N, fp, ep])
    edge = np.array([[E[(min(a, b), max(a, b))] for a, b in zip(q, np.roll(q, -1))] for q in Q]) + n + len(Q); face = np.arange(len(Q)) + n
    q2 = np.concatenate([np.stack([Q[:, t], edge[:, t], face, edge[:, t - 1]], 1) for t in range(4)])
    return fine, q2, edge, face, f0, f1, inner
def normals(P, T):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); N = np.zeros_like(P)
    for k in range(3): np.add.at(N, T[:, k], n)
    return unit(N)
tri = lambda Q: np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
def cavity(P, N, rays=48):
    """How open each point is to the light, 0 to 1."""
    r = np.random.default_rng(3); d = unit(r.normal(size=(rays, 3))); out = np.zeros(len(P)); w = np.zeros(len(P)); tree = cKDTree(P)
    for k in range(rays):
        x = N @ d[k]; m = x > .05; o = P[m] + N[m] * .0012; free = np.ones(m.sum(), bool)
        for s in (.002, .004, .007, .011, .016, .023, .032, .045, .06, .08):
            q = o + d[k] * s; dist, i = tree.query(q); free &= ~((((q - P[i]) * N[i]).sum(1) < -.0002) & (dist < .012))
        out[m] += x[m] * free; w[m] += x[m]
    return out / np.maximum(w, 1e-6)
def neck(P, K):
    """The shoulders belong to the clothes: they are folded down inside the collar. And the lips close."""
    P = P.copy(); zc = -.020; x, y, z = P.T.copy(); r = np.hypot(x, z - zc); n = np.abs(x) / np.maximum(r, 1e-6); lim = .0615 - .0035 * n; m = (y < 1.60) & ~((z > 0) & (y > 1.512)); t = ss(0, 1, (1.60 - y) / .055)
    ex = np.where(m, np.maximum(0, r - lim), 0); k = np.where(m & (r > lim), (lim + ex * (1 - t)) / np.maximum(r, 1e-6), 1); P[:, 0] *= k; P[:, 2] = (z - zc) * k + zc; P[:, 1] = y - ex * t * 1.15 * np.clip((1.545 - y) / .03, 0, 1)
    L = K['mouth']; w = K['corner'][0]; u = np.clip(1 - (P[:, 0] / w) ** 2, 0, 1) * (P[:, 2] > K['corner'][2] - .012); y = P[:, 1] - L; P[:, 1] += np.where(y <= 0, .0021 * np.exp(-(y / .006) ** 2), -.0012 * np.exp(-(y / .005) ** 2)) * u ** .5
    return P
def bigger(P, c0, k):
    P = P.copy()
    for s in (1, -1): c = c0 * [s, 1, 1]; d = np.linalg.norm((P - c) * [1, 1.15, .8], axis=1); P += (P - c) * (k * np.exp(-(d / .024) ** 2))[:, None] * [1, 1.1, .25]
    return P

# ---------- pieces: every one has the same fields
FIELDS = ('P', 'N', 'reg', 'I', 'W', 'ex', 'lid', 'smi', 'old', 'oldN')
def headw(P): t = ss(1.475, 1.565, P[:, 1]); u = np.clip((P[:, 1] - 1.42) / .05, 0, 1); return np.tile([4, 3, 2, 0], (len(P), 1)), np.stack([t * u, (1 - t) * u, 1 - u, 0 * u], 1)
def piece(P, N, T, reg, w=None, ao=1., lip=0., cav=0., jaw=0., lid=None, smi=None, old=None, oldN=None, h=1):
    n = len(P); f = lambda x: np.broadcast_to(np.asarray(x, float), (n,)); z = np.zeros((n, 3)); I, W = w or headw(P); g = lambda x, d: d if x is None else x
    return dict(P=P, N=unit(N), T=T, reg=np.broadcast_to(np.asarray(reg), (n,)) + 128 * h, I=I, W=W, ex=np.stack([f(ao), f(lip), f(cav), f(jaw)], 1), lid=g(lid, z), smi=g(smi, z), old=g(old, z), oldN=unit(g(oldN, N)))
def merge(ps):
    o = {k: np.concatenate([p[k] for p in ps]) for k in FIELDS}; k = 0; T = []
    for p in ps: T.append(p['T'] + k); k += len(p['P'])
    o['T'] = np.concatenate(T); return o
def eyeball(c, c1, seg, rings, r=.0138):
    out = []
    for s in (1, -1):
        P, N, T, R = [], [], [], []; o = c * [s, 1, 1] + [0, 0, .001]; o1 = c1 * [s, 1, 1] + [0, 0, .001]
        for a, b, reg, m in ((0, .155, PUPIL, 1), (.155, .44, IRIS, rings[0]), (.44, 1.75, WHITE, rings[1])):
            k = len(P)
            for th in np.linspace(a, b, m + 1):
                for i in range(seg): p = 2 * np.pi * i / seg; n = np.array([np.sin(th) * np.cos(p), np.sin(th) * np.sin(p), np.cos(th)]); P.append(o + n * (r + .0011 * max(0, 1 - (th / .5) ** 2))); N.append(n); R.append(reg)
            for j in range(m):
                for i in range(seg): q = (i + 1) % seg; a0 = k + j * seg; T += [[a0 + i, a0 + seg + i, a0 + seg + q], [a0 + i, a0 + seg + q, a0 + q]]
        P = np.array(P); out.append(piece(P, np.array(N), np.array(T), np.array(R), ao=.45 + .55 * ss(.004, -.004, P[:, 1] - o[1] - .0017), old=np.tile(o1 - o, (len(P), 1))))
    return out
def strips(rows, up, width, reg, ao, lid=None, old=None, smi=None):
    """Single hairs, each three points long, seen from both sides."""
    P, N, T, L, O = [], [], [], [], []
    for i, pts in enumerate(rows):
        a, m, t = pts; sd = unit(np.cross(t - a, up(i)))
        k = len(P)
        for q, w in zip(pts, (1, .8, .1)):
            for s in (-1, 1): P.append(q + sd * w * s * width); N.append(up(i) + sd * s * .3)
        for j in (0, 2): T += [[k + j, k + j + 1, k + j + 2], [k + j + 1, k + j + 3, k + j + 2]]
        for q in range(3): L += [lid[i][q] if lid is not None else np.zeros(3)] * 2; O += [old[i][q] if old is not None else np.zeros(3)] * 2
    T += [x[::-1] for x in T]; return piece(np.array(P), np.array(N), np.array(T), reg, ao=ao, lid=np.array(L), old=np.array(O))
def lashes(v, dl, do, n, width, long, lower):
    r = np.random.default_rng(2); out = []
    for side in 'lr':
        e = v[IDX[f'helper-{side}-eye']]; e = (e.max(0) + e.min(0)) / 2
        for g, m in ((2, n), (1, int(n * lower))):
            if not m: continue
            ix = IDX[f'helper-{side}-eyelashes-{g}']; p = v[ix]; d = np.linalg.norm(p - e, axis=1); x = p[:, 0]; bins = np.linspace(x.min(), x.max() + 1e-6, 14); R, O = [], []
            for i in range(13):
                k = np.where((x >= bins[i]) & (x < bins[i + 1]))[0]
                if len(k) > 1: k = k[np.argsort(d[k])]; R.append(ix[k[0]]); O.append(ix[k[-1]])
            t = np.linspace(0, 1, len(R)); at = lambda A, I, k: np.array([np.interp(k, t, A[I][:, j]) for j in range(3)]); rows, L, Od = [], [], []
            for i in range(m):
                k = r.uniform(.03, .97); k2 = np.clip(k + (k - .5) * .12 + r.normal() * .02, 0, 1); a = at(v, R, k) - [0, .0012 * (g == 2), 0]; c = at(v, O, k2); l = r.uniform(.45, .78) * long
                tip = a + (c - a) * l + [0, .0030 * l if g == 2 else -.0012, .0004]; rows.append((a, a + (c - a) * l * .55 + [0, .0002 * (g == 2), 0], tip)); da, dc = at(dl, R, k), at(dl, O, k2); L.append((da, da * .5 + dc * .5, da * .3 + dc * .7)); oa = at(do, R, k); Od.append((oa, oa, oa))
            out.append(strips(rows, lambda i: np.array([0, .4 if g == 2 else -.4, 1.]), width if g == 2 else width * .75, HAIR, .45, L, Od))
    return out
def brows(P, N, old, sex, n, width):
    r = np.random.default_rng(4); m = P[:, 2] > .05; Z, Nz, Oz = P[m], N[m], old[m]; tree = cKDTree(Z[:, :2]); rows, ups, O = [], [], []; w = sex == 'female'
    for s in (1, -1):
        for i in range(n):
            u = r.uniform(); x = .0085 + u * .043; h = (.0036 if w else .0058) * (1 - .62 * u ** 1.6) * (.75 + .25 * min(1, u * 8)); c = EYE[1] + (.0162 if w else .0155) + (.0082 if w else .0074) * np.sin(u * (1.9 if w else 2.15)) - .0012 * u; y = c + np.clip(r.normal() * .5, -1.2, 1.2) * h * .8
            _, j = tree.query([s * x, y], k=4); nn = unit(Nz[j].mean(0)); o = np.array([s * x, y, Z[j][:, 2].mean()]) + nn * .0002; d = np.array([s, np.clip(1.25 - u * 3.2, -.35, 1.1) + r.normal() * .18 - (y - c) * 36, 0.]); d = unit(d - nn * (d @ nn) * .95); L = (.0082 if u > .12 else .0062) * r.uniform(.7, 1.15) * (.85 if w else 1)
            rows.append([o + d * L * t + nn * .0018 * t * (1 - .35 * t) for t in (0, .5, 1)]); ups.append(nn); O.append([Oz[j].mean(0)] * 3)
    return strips(rows, lambda i: ups[i], width, BROW, 1., None, O)

def coarse(P, fine_quads, Q, edge, face, f_of_edge):
    """Triangles: quads that need it keep their middle points, the others are drawn flat. No gaps between them."""
    split = np.zeros(edge.max() + 1, bool); split[edge[fine_quads]] = True; T = []
    for i, q in enumerate(Q):
        ring = []
        for t in range(4):
            ring.append(q[t])
            if split[edge[i, t]]: ring.append(edge[i, t])
        if len(ring) == 4: T += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
        else: T += [[face[i], ring[k], ring[(k + 1) % len(ring)]] for k in range(len(ring))]
    return np.array(T)
def head(sex):
    f = sex == 'female'; race = (('caucasian', .8), ('african', .2 if not f else .1), ('asian', 0 if not f else .1)); more = [('head/head-fat-decr', .2 if f else .25), ('eyes/l-eye-height2-incr', .05 if f else .35), ('eyes/r-eye-height2-incr', .05 if f else .35), ('expression/units/caucasian/mouth-corner-puller', .3)] + ([] if f else [('chin/chin-width-incr', .25)])
    race = [x for x in race if x[1]]; raw = {a: human(sex, race, a, more) for a in (0., 1.)}; v, w = place(raw[0.]), place(raw[1.]); K, K1 = marks(v), marks(w); big = .10 if f else 0
    i = IDX['helper-tongue']; q = tri(np.searchsorted(i, np.array(G['helper-tongue']))); tv = v[i] + [0, -.002, -.004]; tongue = piece(tv, normals(tv, q), q, SKIN, ao=.55, lip=1., jaw=.92, old=(w - v)[i])
    lidB = sum(target(f'expression/units/caucasian/eye-{s}-closure') for s in ('left', 'right')); jawB = target('expression/units/caucasian/mouth-open'); smB = target('expression/units/caucasian/mouth-corner-puller') + .55 * target('expression/units/caucasian/mouth-upward-retraction')
    keep = np.zeros(len(v), bool); keep[IDX['body']] = True; keep &= (v[:, 1] > 1.40) & (np.abs(v[:, 0]) < .105); Q0 = np.array([q for q in G['body'] if all(keep[q])]); u, inv = np.unique(Q0, return_inverse=True); Q0 = inv.reshape(Q0.shape)
    # quads that end up below the collar go
    low = neck(v[u], K)[:, 1] < 1.435; Q0 = Q0[~low[Q0].all(1)]; u2, inv = np.unique(Q0, return_inverse=True); u, Q0 = u[u2], inv.reshape(Q0.shape)
    fine, q2, edge, face, *_ = refine(Q0, len(u)); T2 = tri(q2); shape = lambda b, k: neck(bigger(fine(b[u]), k['eye'], big) if big else fine(b[u]), k)
    P, P1 = shape(v, K), shape(w, K1); N, N1 = normals(P, T2), normals(P1, T2); lid, smi, jd = fine(lidB[u]), fine(smB[u]), fine(jawB[u]); ao = cavity(P, N); ao1 = cavity(P1, N1)
    x, y, z = P.T; a = np.abs(x); L = K['mouth']; cw, cz = K['corner'][0], K['corner'][2]; r = np.clip(a / cw, 0, 1.3); h1, h2 = K['up'][1] - L, L - K['lo'][1]
    up = L + h1 * (1 - r ** 1.7) * (1 + .10 * np.exp(-((r - .22) / .14) ** 2) - .14 * np.exp(-(r / .10) ** 2)); lo = L - h2 * (1 - r ** 2.3); lip = ss(-.0009, .0009, up - y) * ss(-.0009, .0011, y - lo) * ss(1.02, .93, r) * ss(cz - .012, cz - .004, z)
    cav = ((np.abs(y - L) < .05) & (a < .040) & (z < cz - .004 + .010 * (1 - np.minimum(r, 1) ** 2)) & (z > -.02) & (ao < .5)).astype(float)
    jaw = np.clip(-jd[:, 1] / np.abs(jd[:, 1]).max() * 1.15, 0, 1); print(sex, 'jaw', np.abs(jd[:, 1]).max().round(4), 'lid', np.abs(lid).max().round(4), 'smile', np.abs(smi).max().round(4), 'old', np.abs(P1 - P).max().round(4))
    # which quads are bent enough to need their middle points
    bend = np.linalg.norm(P[face] - P[Q0].mean(1), axis=1) + .5 * np.linalg.norm(P[edge] - (P[Q0] + P[np.roll(Q0, -1, 1)]) / 2, axis=2).max(1); hidden = cav[Q0].min(1) > .5
    moves = (np.linalg.norm(lid[Q0], axis=2).max(1) > .001) | ((np.linalg.norm(smi[Q0], axis=2).max(1) > .003) & (P[Q0][:, :, 2].mean(1) > .04)); eyes = [np.array(e) for e in ((K['eye'] * [1, 1, 1]), (K1['eye']))]; out = []
    P1 = P + (P1 - P) * ss(1.50, 1.545, P[:, 1])[:, None]; raws = dict(P=P, N=N, ao=.7 * ao + .3 * ao1, lip=lip, cav=cav, jaw=jaw, lid=lid, smi=smi, old=P1 - P, oldN=N1); helper = lambda g, dv, j, sh, k: teeth(g, dv, j, sh)
    def teeth(g, dv, j, sh):
        i = IDX[g]; q = np.searchsorted(i, np.array(G[g])); fn, q3, *_ = refine(q, len(i)) ; X = fn(v[i] + dv); return piece(X, normals(X, tri(q3)), tri(q3), WHITE, ao=sh, jaw=j, old=fn((w - v)[i]))
    wide = P + smi * .8 - jaw[:, None] * [0, .03, .008]; openN = normals(wide, T2) # simplified with an open mouth, so that the lips stay apart
    for eps, seg, rings, lash, br in ((.00055, 18, (2, 5), (44, .00013 if not f else .00014, 1. if not f else 1.35, .5), (260, .00022)), (.0019, 10, (1, 3), (12, .00036, 1. if not f else 1.35, 0), (56, .00052))):
        if eps < .001: T = coarse(P, np.where(((bend > eps) | moves) & ~hidden)[0], Q0, edge, face, None); i, t = np.unique(T, return_inverse=True); at = P[i]
        else: # the heads of the others: fewer triangles, and every point takes after the nearest one that looks the same way, and
            at, t = fs.simplify(wide.astype(np.float32), T2.astype(np.int32), target_reduction=1 - 5600 / len(T2), agg=3); near = cKDTree(wide).query(at, k=8)[1]; own = normals(at.astype(float), t); good = (openN[near] * own[:, None]).sum(2) > .3; i = near[np.arange(len(at)), np.where(good.any(1), good.argmax(1), 0)]; at = P[i]
        s = {k: x[i] for k, x in raws.items()}; s['P'] = at
        if eps > .001: # a point that belongs to both sides of the lips looks the way its largest triangles do
            out0 = normals(at.astype(float), t); wrong = np.abs(at[:, 1] - L) < .012; wrong &= (np.abs(at[:, 0]) > cw * .7) & (at[:, 2] > cz - .008) & ((s['N'] * out0).sum(1) < .45); s['N'] = np.where(wrong[:, None], out0, s['N']); s['oldN'] = np.where(wrong[:, None], out0, s['oldN'])
            far = np.abs(at[:, 0]) > cw * .88; s['cav'] = np.where(far, 0, s['cav']); s['ao'] = np.where(far & (np.abs(at[:, 1] - L) < .012) & (at[:, 2] > cz - .02), np.maximum(s['ao'], .8), s['ao']) # no dark spots beside the mouth
        ps = [piece(s['P'], s['N'], t.reshape(-1, 3), SKIN, **{k: s[k] for k in ('ao', 'lip', 'cav', 'jaw', 'lid', 'smi', 'old', 'oldN')}), *eyeball(*eyes, seg, rings), helper('helper-upper-teeth', [0, -.0042, -.0012], 0, .8, 0), helper('helper-lower-teeth', [0, -.003, -.005], 1, .6, 0), tongue]
        lv = v if not big else bigger(v, K['eye'], big); ps += lashes(lv, lidB, w - v, *lash) + [brows(P, N, P1 - P, sex, *br)]; out.append(merge(ps)); print('  ', len(t) // 3 if t.ndim == 1 else len(t), 'skin', len(out[-1]['T']), 'in all')
    # from far away: a few triangles
    b, t = fs.simplify(wide.astype(np.float32), T2.astype(np.int32), target_reduction=1 - 1500 / len(T2), agg=4); _, j = cKDTree(wide).query(b); b = P[j]; s = {k: x[j] for k, x in raws.items()}
    out.append(merge([piece(b.astype(float), s['N'], t, SKIN, ao=s['ao'], lip=s['lip'], jaw=s['jaw'], old=s['old'], oldN=s['oldN']), *eyeball(*eyes, 8, (1, 2)), brows(P, N, P1 - P, sex, 22, .0010)])); return out

def hands(sex):
    v = human(sex, (('caucasian', 1),), 0); J = lambda n: v[IDX[n]].mean(0); w = J('joint-l-hand'); k = {i: J(f'joint-l-finger-{i}-1') for i in range(1, 6)}
    f = unit(k[3] - w); t = k[2] - k[5]; t = unit(t - f * (t @ f)); M = np.stack([f, t, np.cross(f, t)]); size = .0905 / ((k[3] - w) @ f) # along the fingers, to the thumb, out of the palm
    keep = np.zeros(len(v), bool); keep[IDX['body']] = True; keep &= (np.linalg.norm(v - w, axis=1) < .27) & ((v - w) @ f > -.034 / size) & (v[:, 0] > .2); Q = np.array([q for q in G['body'] if all(keep[q])]); u, inv = np.unique(Q, return_inverse=True); Q = inv.reshape(Q.shape)
    # Each finger is turned at its knuckle until it lies where the game's rules for closing a hand look for it.
    p = (v[u] - w) @ M.T * size; jo = {(i, s): (J(f'joint-l-finger-{i}-{s}') - w) @ M.T * size for i in range(1, 6) for s in range(1, 5)}; seg = [(i, s) for i in range(1, 6) for s in range(1, 4)]; best = np.full(len(p), 9.); who = np.zeros(len(p), int); al = np.zeros(len(p))
    for i, s in seg:
        a, b = jo[i, s], jo[i, s + 1]; h = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1.4 if s == 3 else 1); d = np.linalg.norm(p - a - h[:, None] * (b - a), axis=1); m = d < best; best[m] = d[m]; who[m] = i
    slot = {2: (.0290, .0315), 3: (.0085, .0085), 4: (-.0110, -.0125), 5: (-.0290, -.0330)}; q = p.copy()
    for i in range(1, 6):
        a, b = jo[i, 1], jo[i, 4]; ax = unit(b[:2] - a[:2]); al = (p[:, :2] - a[:2]) @ ax; wt = np.where(who == i, ss(-.012 if i > 1 else -.004, .012 if i > 1 else .026, al), 0)
        an = -.42 * wt if i == 1 else (np.arctan2(slot[i][1] - slot[i][0], .08) - np.arctan2(ax[1], ax[0])) * wt; r = p[:, :2] - a[:2]; q[:, 0] += wt * 0 + (r[:, 0] * np.cos(an) - r[:, 1] * np.sin(an) - r[:, 0]); q[:, 1] += r[:, 0] * np.sin(an) + r[:, 1] * np.cos(an) - r[:, 1] + (wt * (slot[i][0] - a[1]) if i > 1 else 0)
    fid, tw = np.zeros(len(p)), np.zeros(len(p)); a = jo[1, 1]; ax = unit(jo[1, 4][:2] - a[:2]); fid[:] = who; tw = np.where(who == 1, ss(-.004, .026, (p[:, :2] - a[:2]) @ ax), 0)
    c = 1 - .4 * ss(.004, -.026, q[:, 0]); m0 = q[np.abs(q[:, 0]) < .012].mean(0); q[:, 1:] = m0[1:] * (1 - c)[:, None] * 0 + (q[:, 1:] - m0[1:]) * c[:, None] + m0[1:] * c[:, None]
    p = q; d = np.array([np.sin(A), -np.cos(A), 0]); R = np.stack([d, [0, 0, 1.], [-np.cos(A), -np.sin(A), 0]]); at = np.array([.150 if sex == 'female' else .178, 1.392, -.012]) + d * .525
    fine, q2, edge, face, *_ = refine(Q, len(u)); P = fine(p); fing = fine(np.repeat(fid[:, None], 3, 1))[:, 0]; thumb = fine(np.repeat(tw[:, None], 3, 1))[:, 0]; print([np.round(jo[i, 1], 4).tolist() for i in range(1, 6)]); T2 = tri(q2); N = normals(P, T2); ao = .35 + .65 * cavity(P, N); print(sex, 'hand', size.round(3), 'length', P[:, 0].max().round(4)); bend = np.linalg.norm(P[face] - P[Q].mean(1), axis=1); outs = []
    for T in (coarse(P, np.where(bend > .0010)[0], Q, edge, face, None), None):
        if T is None: b, T = fs.simplify(P.astype(np.float32), T2.astype(np.int32), target_reduction=1 - 420 / len(T2), agg=4); _, i = cKDTree(P).query(b); X = b.astype(float); t = T
        else: i, t = np.unique(T, return_inverse=True); t = t.reshape(-1, 3); X = P[i]
        X, n = at + X @ R, N[i] @ R; fa = np.clip((-P[i][:, 0] + .005) / .04, 0, 1); W = np.stack([1 - fa, fa, 0 * fa, 0 * fa], 1); fn = np.cross(X[t[:, 1]] - X[t[:, 0]], X[t[:, 2]] - X[t[:, 0]]); t = t if ((fn * n[t[:, 0]]).sum(1) > 0).mean() > .5 else t[:, ::-1]
        outs.append(merge([piece(X * [s, 1, 1], n * [s, 1, 1], t if s > 0 else t[:, ::-1], SKIN, (np.tile([7, 6, 0, 0] if s > 0 else [10, 9, 0, 0], (len(X), 1)), W), ao=ao[i], h=0, lid=np.stack([fing[i] / 10, thumb[i], 0 * thumb[i]], 1) * LID) for s in (1, -1)]))
    return outs

# ---------- pack
blob = bytearray(); parts = {}
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
def store(name, m, face):
    w = np.round(m['W'] * 255).astype(int); w[:, 0] += 255 - w.sum(1); i8 = lambda x, s=1.: np.clip(np.round(x / s * 127), -127, 127).astype('i1')
    e = dict(v=len(m['P']), t=len(m['T']), pos=put(np.round(m['P'] / (2.2 / 32767)).astype('<i2')), nor=put(i8(m['N'])), reg=put(m['reg'].astype('u1')), bi=put(m['I'].astype('u1')), bw=put(np.clip(w, 0, 255).astype('u1')), idx=put(m['T'].astype('<u2')), ex=put(np.clip(np.round(m['ex'] * 255), 0, 255).astype('u1')))
    if face: e.update(lid=put(i8(m['lid'], LID)), smi=put(i8(m['smi'], LID)), old=put(i8(m['old'], OLD)), oldN=put(i8(m['oldN'])))
    parts.setdefault(name, []).append(e); print(name, e['v'], e['t'])
def one(j): return head(j[1]) if j[0] == 'head' else hands(j[1])
if __name__ == '__main__':
    from multiprocessing import Pool
    jobs = [(a, s) for s in ('male', 'female') for a in ('head', 'hands')]
    with Pool(4) as pool: res = pool.map(one, jobs)
    for (a, s), r in zip(jobs, res):
        c = s[0]
        if a == 'head': full, half, far = r; store(c + '_face', full, 1); store(c + '_face', far, 1); store(c + '_face2', half, 1); store(c + '_face2', far, 1)
        else: store(c + '_hands', r[0], 1); store(c + '_hands', r[1], 1)
    js = json.dumps({'scale': 2.2 / 32767, 'parts': parts}, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'faces.bin')
    open(out, 'wb').write(struct.pack('<I', len(js)) + js + blob); print('faces.bin', os.path.getsize(out) // 1024, 'KB')
