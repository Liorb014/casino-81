/** Tailoring, drawn on the clothes: seams, stitches, pockets, buttons, creases, folds and the weave. Everything is placed in metres on the body as it stands in the model, so it moves with the cloth.
 * cloth() gives: x how high the cloth lies (metres), y how light it is (1 as it is), z what is there instead of cloth: 1 a button, 2 the handkerchief. */
export const CLOTH = `
float hn(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hn(i), hn(i + vec3(1, 0, 0)), f.x), mix(hn(i + vec3(0, 1, 0)), hn(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hn(i + vec3(0, 0, 1)), hn(i + vec3(1, 0, 1)), f.x), mix(hn(i + vec3(0, 1, 1)), hn(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float bx(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float gm(float m, float w, float v) { return exp(-pow((v - m) / w, 2.)); }
// A seam: a thin dip with a soft light edge. d: distance from it. on: where it is.
void seam(inout vec3 c, float d, float on, float px) { if (on < .01) return; float w = max(.0014, px * .75), k = (1. - smoothstep(0., w, abs(d))) * mix(1., .7, smoothstep(.0014, .0055, px)); c.x -= .0011 * on * (1. - smoothstep(0., .0042, abs(d))); c.y *= 1. - .62 * k * on; c.y *= 1. + .34 * on * (1. - smoothstep(0., w, abs(d - w * 2.))); }
// A row of stitches beside a seam.
void stitch(inout vec3 c, float d, float along, float on, float px) { if (on < .01 || px > .0022) return; float k = (1. - smoothstep(.0003, .0004 + px, abs(d))) * smoothstep(.25, .4, abs(fract(along * 300.) - .5)); c.y *= 1. + .38 * k * on * (1. - smoothstep(.0009, .0022, px)); }
void button(inout vec3 c, vec2 p, float r, float px) { float l = length(p); if (l > r * 1.7) return; float in_ = 1. - smoothstep(r - px * .7, r + px * .7, l); c.y *= mix(1., .55, (1. - in_) * (1. - smoothstep(r, r * 1.7, l))); if (in_ > .5) { c.z = 1.; vec2 h = abs(p) - r * .26; c.y = 1. + .5 * gm(r * .8, r * .14, l) - .75 * (1. - smoothstep(r * .1, r * .16 + px * .5, length(h))); c.x += .0016 * (1. - pow(l / r, 4.)); } }
vec3 cloth(vec3 P, int ri, int fit, vec3 hand, bool woman) {
  vec3 c = vec3(0., 1., 0.), q = vec3(abs(P.x), P.yz); float px = max(length(dFdx(P)), length(dFdy(P))), sx = hand.x - .3232, x = q.x * .178 / sx, y = P.y, z = P.z, side = P.x > 0. ? 1. : -1.; bool back = z < -.012;
  vec3 D = vec3(.6157, -.788, 0.), a = q - hand; float s = dot(a, D), e = dot(a, vec3(.788, .6157, 0.)), an = atan(z + .012, e), hole = y > 1.26 ? .150 + (y - 1.26) * .2 : .150 + (1.26 - y) * .45; bool arm = x > hole && s < .02; if (px > .0055) return c; float n = n3(P * 26.), ia = smoothstep(.004, .035, abs(x - hole));
  if (ri == 5 && fit == 0 || ri == 6 && fit != 3 && fit != 0 || ri == 5 && fit == 3 && !woman) { // what has sleeves
    bool suit = ri == 5 && fit == 0;
    if (y > 1.2 || arm) seam(c, x - hole, smoothstep(1.245, 1.27, y), px); c.x += .0009 * gm(.012, .009, x - hole) * smoothstep(1.3, 1.4, y) * (1. + .5 * sin(atan(z + .012, y - 1.35) * 34.)); // the sleeve is set in with a little fullness
    if (arm) {
      float el = s + .25; c.x += ia * (.0024 * gm(0., .05, el) * sin(el * 165. + sin(an * 2. + n * 3.) * 1.5) * (.35 + .65 * smoothstep(-.6, .8, cos(an - 2.4))) + .0013 * smoothstep(-.33, -.46, s) * sin((s * .8 + e * 1.4) * 120. + n * 4.) + .0012 * sin(s * 70. + an * 1.5 + n * 5.) * smoothstep(-.12, -.05, s));
      if (fit != 3) { float r = .045 * sx / .178, arc = r * (an + 2.2); if (arc > r * 3.1416) arc -= r * 6.2832; seam(c, arc, 1., px);
        if (suit) { for (int i = 0; i < 4; i++) button(c, vec2(s + .034 + float(i) * .0135, arc - .0085), .0052, px); seam(c, arc - .0165, smoothstep(-.105, -.10, s) * .7, px); stitch(c, s + .024, arc, 1., px); }
        else { seam(c, s + .062, 1., px); stitch(c, s + .058, arc, 1., px); stitch(c, s + .009, arc, 1., px); button(c, vec2(s + .034, arc - .010), .0048, px); } }
      else { stitch(c, s + .376, an * .05, 1., px); stitch(c, s + .379, an * .05 + .002, 1., px); }
    } else {
      seam(c, z + .014 - .02 * (x - .1), step(1.395, y) * smoothstep(.06, .07, x), px); // the shoulder
      c.x += ia * (.0016 * gm(.135, .045, x) * gm(1.24, .07, y) * sin((y * .75 + x) * 150. + n * 5.) + .0011 * sin(y * 105. + sin(P.x * 22.) * 1.6 + n * 4.) * gm(1.07, .07, y) * (back ? 1. : .45));
    }
  }
  if (ri == 5 && fit == 0 && !arm) { // the jacket
    float r = length(P - vec3(0., 1.535, .012)) - (woman ? .080 : .088), u = atan(q.x, z + .02) * (woman ? .155 : .17), hem = (woman ? .842 : .8);
    if (back) {
      seam(c, P.x, smoothstep(.945, .955, y) * step(.036, r), px); stitch(c, abs(P.x) - .0022 - .05 * max(.945 - y, 0.) - .006, y, step(y, .945), px); stitch(c, y - .95 - (P.x + .008) * .6, P.x, step(abs(P.x), .012), px);
      float b = .084 + .052 * pow(smoothstep(1.06, 1.31, y), 1.4) + .02 * smoothstep(1., .8, y); seam(c, x - b, step(y, 1.31), px); c.x += .0014 * gm(.03, .05, r) * sin(P.x * 60. + n * 5.) * .4 + .002 * gm(.07, .05, x) * gm(1.33, .07, y);
    } else {
      float d = abs(x - .083 - .012 * smoothstep(1.12, 1.25, y)); seam(c, d, smoothstep(.992, 1., y) * smoothstep(1.25, 1.2, y), px);
      float ed = P.x + .0165; float on = smoothstep(1.142, 1.134, y) * smoothstep(.998, 1.006, y); seam(c, ed, on, px); stitch(c, ed - .005, y, on, px); c.x += .0012 * smoothstep(-.001, .001, ed) * smoothstep(.034, .004, ed) * on; if (y <= 1.) { float cut = q.x - .13 * (1.005 - y) - 1.5 * pow(max(hem + .075 - y, 0.), 1.6); stitch(c, cut - .006, y, 1., px); }
      for (int i = 0; i < 2; i++) { vec2 b = vec2(P.x + .006, y - (i == 0 ? 1.10 : 1.02)); c.y *= 1. - .5 * (1. - smoothstep(.0006, .0008 + px, abs(b.y))) * step(abs(b.x), .009); }
      vec2 o = vec2(P.x, y - 1.10); float ro = length(o); c.x += .0017 * sin(atan(o.y, abs(o.x)) * 11. + n * 3.) * smoothstep(.02, .05, ro) * smoothstep(.15, .06, ro);
      if (P.x > 0.) { vec2 w = vec2(P.x * .178 / sx - .118, y - 1.288 - (P.x - .118) * .16); float bw = bx(w, vec2(.0265, .0095)); seam(c, bw, step(-.030, w.x), px); c.x += .0012 * smoothstep(.0005, -.0005, bw); // the breast pocket and its handkerchief
        float t = w.y - .0095, pk = min(.017 - abs(w.x + .010) * 1.15, .013 - abs(w.x - .008) * 1.0); pk = max(pk, .008 - .02 * abs(w.x)); if (t > 0. && t < pk && abs(w.x) < .024) { c.z = 2.; c.y = .82 + .3 * smoothstep(0., .004, pk - t) - .25 * gm(0., .0012, w.x + .001) - .2 * smoothstep(.004, 0., t); c.x += .001; } }
    }
    vec2 f = vec2(u - .152, y - .962 + .10 * (u - .152)); float bf = bx(f, vec2(.056, .017)) - .005; if (z > -.09) { seam(c, bf, 1., px); stitch(c, bf + .0045, u + y, step(-.0215, f.y), px); c.x += .0014 * smoothstep(.001, -.001, bf); c.y *= 1. - .3 * smoothstep(.012, 0., bf) * step(0., bf) * step(f.y, -.015); }
    if (z < .045) { seam(c, r - .034, 1., px); c.x += .0016 * smoothstep(.035, .033, r); stitch(c, r - .029, atan(P.x, z) * .1, 1., px); } stitch(c, y - hem - .008, u, .8, px);
  }
  if (ri == 14) { // the lapels
    float v = clamp((y - 1.135) / .335, 0., 1.2), w = .018 + .034 * clamp(v * 1.6, 0., 1.); if (v > .72) w -= (v - .72) * .07; float o = q.x - .072 * v; if (y > 1.137) { stitch(c, o - w + .0048, y, 1., px); seam(c, v - .785 - (o - w) * 1.2, step(w * .1, o) * .8, px * 3.); if (P.x > 0.) c.y *= 1. - .5 * step(abs(v - .665 - (o - w) * .6), .004) * step(abs(o - w + .016), .008); c.x += .0009 * gm(0., .006, o); } else c.z = 1.;
  }
  if (ri == 5 && fit == 1) { // the waistcoat
    float u = atan(q.x, z + .02) * .15; seam(c, z + .016, step(.09, q.x), px); if (back) { seam(c, P.x, 1., px); seam(c, x - .07 - .03 * smoothstep(1.05, 1.3, y), 1., px); float st = abs(y - 1.075) - .009; seam(c, st, step(q.x, .085), px); if (bx(vec2(P.x, y - 1.075), vec2(.011, .0125)) < 0. && bx(vec2(P.x, y - 1.075), vec2(.0075, .009)) > 0.) c.z = 1.; }
    else { seam(c, x - .075 - .01 * smoothstep(1.1, 1.3, y), step(y, 1.26), px); float ed = P.x + .013; float on = smoothstep(1.22, 1.212, y); seam(c, ed, on, px); stitch(c, ed - .004, y, on, px); if (y < 1.215) { for (int i = 0; i < 4; i++) button(c, vec2(P.x, y - 1.19 + float(i) * .052), .0056, px); }
      for (int i = 0; i < 2; i++) { vec2 f = vec2(u - .088, y - (i == 0 ? 1.055 : 1.20) - (u - .088) * .22); if (i == 1 && P.x < 0.) continue; float b = bx(f, vec2(i == 0 ? .034 : .026, .0065)); seam(c, b, 1., px); c.x += .001 * smoothstep(.0005, -.0005, b); } }
    c.x += .0012 * sin(y * 120. + sin(P.x * 26.) + n * 4.) * gm(1.09, .06, y);
  }
  if (ri == 6 && y < 1.455 && fit != 0 && !arm) { // the shirt
    if (back) { seam(c, y - 1.365 + .1 * q.x * q.x, 1., px); seam(c, q.x - .012, step(y, 1.365) * .7, px); c.x += .0012 * sin(P.x * 150.) * smoothstep(1.37, 1.2, y) * .5; }
    else { float w = q.x - .0155; seam(c, w, 1., px); stitch(c, w + .004, y, 1., px); c.x += .0008 * smoothstep(.0005, -.0005, w); float k = (y - 1.415) / .083; button(c, vec2(P.x, (fract(k + .5) - .5) * .083), .0046, px); if (fit == 2 && P.x > 0.) { vec2 f = vec2(x - .088, y - 1.285); float b = bx(f, vec2(.036, .042)) - .003; if (f.y < -.03) b = max(b, dot(abs(vec2(f.x, 0.)), vec2(.35, 0.)) - f.y - .052); seam(c, b, 1., px); stitch(c, b + .003, f.x + f.y, 1., px); seam(c, f.y - .027, step(b, 0.) * .8, px); } }
    c.x += .0016 * sin((y * 1.0 + q.x * .5) * 85. + n * 6.) * smoothstep(1.2, 1.03, y);
  }
  if (ri == 5 && fit == 3) { if (!woman) { float r = length(P - vec3(0., 1.535, .012)) - .082; seam(c, r - .017, 1., px); if (r < .016 && px < .002) c.y *= .93 + .07 * sin(atan(P.x, z) * 260.); stitch(c, y - .932, P.x, 1., px); stitch(c, y - .936, P.x + .002, 1., px); if (!arm) c.x += .0018 * sin((y + q.x * .6) * 75. + n * 6.) * smoothstep(1.3, 1.0, y); } else { seam(c, y - .957, .8, px); seam(c, z, step(.08, q.x), px); c.x += .0022 * sin(atan(P.x, z) * 22. + n * 2.) * smoothstep(.96, .7, y); if (!back) seam(c, x - .075, smoothstep(.96, .98, y) * smoothstep(1.28, 1.22, y), px); stitch(c, y - .512, P.x, 1., px); } }
  if (ri == 8) { // the trousers
    float lx = .092 + .006 * smoothstep(.92, .1, y), d = q.x - lx, u = atan(q.x, z + .01) * .15; c.x += .0016 * (1. - smoothstep(0., .007, abs(d))) * smoothstep(.93, .8, y); c.y *= 1. + .28 * (1. - smoothstep(0., max(.0015, px), abs(d))) * smoothstep(.93, .8, y); // the ironed crease
    seam(c, z + .004, step(.03, abs(d)), px); seam(c, y - .985, 1., px); seam(c, P.x, step(.80, y) * (back ? 1. : 0.), px); if (!back) { seam(c, P.x - .004, smoothstep(.84, .86, y), px); stitch(c, length(vec2(P.x - .004, min(y - .885, 0.))) - .026, y, step(.004, P.x) * step(y, .985), px); }
    if (back) { vec2 f = vec2(q.x - .083, y - .945); float b = bx(f, vec2(.042, .0045)); seam(c, b, 1., px); button(c, f - vec2(0., -.012), .0046, px); } else seam(c, u - .125 - (.985 - y) * .55, step(.845, y), px);
    for (int i = 0; i < 3; i++) if (y > .985) { float b = abs(u - (i == 0 ? .10 : i == 1 ? .26 : .44)) - .005; seam(c, b, .8, px); }
    stitch(c, y - .092, u, .9, px); float an2 = atan(z, d);
    c.x += .0024 * gm(.50, .075, y) * sin(y * 125. + sin(an2 * 2.) * 1.3 + n * 4.) * (.4 + .6 * step(z, 0.)) + .003 * smoothstep(.24, .09, y) * sin(y * 105. + an2 * .9 + n * 4.) + .0022 * gm(.86, .055, y) * sin((y * .8 + q.x * (back ? -.7 : .9)) * 115. + n * 4.) * smoothstep(.15, .05, q.x);
  }
  if (ri == 9 && fit != 2 || ri == 9 && y < .2) { vec2 f = vec2(q.x - .1, z); seam(c, y - .0175, 1., px); if (y < .017) c.y *= .6; seam(c, z - .088 + f.x * f.x * 6., step(.02, y), px); for (int i = 0; i < 4; i++) { float l = z - .020 - float(i) * .0115; c.y *= 1. + .5 * (1. - smoothstep(.0014, .0022 + px * .5, abs(l))) * step(abs(f.x), .014) * step(.05, y); } }
  if (c.z < .5 && ri != 9 && ri != 14) { float f = 1. - smoothstep(.0004, .0014, px); if (f > 0.) { float k = ri == 6 ? sin(P.x * 5200.) * sin(y * 5200.) : sin((P.x + P.y * .6 + P.z) * 3600.); c.y *= 1. + .085 * f * k; } c.y *= .955 + .09 * n3(P * 9.); }
  return c;
}
// Tilts the light by the height of the cloth.
vec3 tilt(vec3 pos, vec3 n, float h) { vec3 X = dFdx(pos), Y = dFdy(pos), a = cross(Y, n), b = cross(n, X); float det = dot(X, a); vec3 g = sign(det) * (dFdx(h) * a + dFdy(h) * b); float d = abs(det), l = length(g); if (!(d > 1e-12) || !(l < 1e6)) return n; g *= min(1., 1.4 * d / max(l, 1e-12)); return normalize(d * n - g); }
`;
