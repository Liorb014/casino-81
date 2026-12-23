/** How a character looks. Every field is a number into a list, so nothing free-form goes to other players. */
export interface Look { body: 0 | 1; age: number; height: number; eyes: number; /** the shape of the eyes */ shape: number; skin: number; hair: number; hairColor: number; outfit: number; color: number; extra: number; beard: number; stache: number; face: number; chin: number; build: number }

/** New tones go at the end, since saved looks hold the number. Going round the list, the light ones come just before the first. */
export const SKINS = ['#efc0a0', '#e2a983', '#cf9068', '#ad6f47', '#7f4b2d', '#51301e', '#fbe4d8', '#f8d9cb', '#f6cdbc', '#f5d6b6', '#efcdaa', '#f2c2a8'];
export const HAIR_COLORS = ['#17120f', '#3a2418', '#6b4226', '#b98a4a', '#8d2f1b', '#b9b9bd', '#e7d9b5'];
export const COLORS = ['#1d2433', '#7c1430', '#0f4c3a', '#1e3f78', '#5a2a78', '#c58b1b', '#d8d3c8', '#2b2b2e', '#b5305f', '#0f7486'];
/** Colours of eyes: dark brown, brown, hazel, amber, green, grey green, blue, light blue, grey. */
export const EYES = ['#2c1810', '#5a3820', '#7a5a30', '#94682a', '#4f7040', '#6b7d63', '#3d6794', '#7ba4c6', '#7d8890'];
/** Age: 0 about twenty five, 1 the thirties, 2 the fifties, 3 seventy. Everyone is grown up: this is a casino. */
export const AGES = 4;
/** Height: 0 regular, 1 short, 2 tall, 3 very tall, and how much of the regular one each is. All are heights of grown people. */
export const HEIGHTS = [1, 0.94, 1.05, 1.1];
/** Hair: 0 none, 1 short, 2 side part, 3 curly, 4 long, 5 bun, 6 ponytail, 7 bob, 8 afro, 9 mohawk, 10 top knot, 11 braids, 12 dreadlocks, 13 spikes, 14 wavy, 15 bald on top, 16 combed back, 17 cut by machine, 18 faded sides, 19 swept up, 20 combed forward, 21 long and curly, 22 long with a fringe, 23 long with the top tied up, 24 high ponytail, 25 one braid over the shoulder, 26 rows of braids, 27 long at the back. */
export const HAIRS = 28;
/** Outfit: 0 suit and tie, 1 waistcoat, 2 shirt, 3 dress or T-shirt. */
export const OUTFITS = 4;
/** Extra: 0 none, 1 glasses, 2 sunglasses, 3 hat. */
export const EXTRAS = 4;
/** On a man. Beard: 0 none, 1 full, 2 trimmed, 3 chin, 4 round the mouth, 5 long, 6 whiskers, 7 along the jaw, 8 braided, 9 stubble, 10 pointed, 11 an anchor, 12 a duck's tail, 13 full and round, 14 a strip on the chin, 15 forked, 16 heavy stubble. Moustache: 0 none, 1 classic, 2 handlebar, 3 thin, 4 thick, 5 horseshoe, 6 walrus, 7 waxed up, 8 broad, 9 a pyramid, 10 hanging, 11 English, 12 parted, 13 stubble, 14 high and thin. */
export const BEARDS = 17, STACHES = 15;
/** Face: 0 regular, 1 round, 2 square, 3 long, 4 pointed, 5 big nose, 6 full, 7 gentle, 8 tough, 9 oval, 10 a heart, 11 a diamond, 12 hooked nose, 13 turned up nose, 14 broad nose, 15 hollow cheeks, 16 full lips, 17 broken nose, 18 high forehead, 19 strong jaw. */
export const FACES = 20;
/** Shape of the eyes: 0 as the face has it, 1 almond, 2 round, 3 narrow, 4 turned up, 5 turned down, 6 hooded, 7 big, 8 small, 9 deep, 10 wide apart, 11 close together, 12 with no fold. */
export const EYE_SHAPES = 13;
/** Chin: 0 as the face has it, 1 pointed, 2 broad, 3 forward, 4 set back, 5 long, 6 short, 7 with a dimple, 8 double, 9 split, 10 square, 11 round, 12 narrow, 13 long and pointed, 14 broad with a dimple, 15 turned up. */
export const CHINS = 16;
/** Build: 0 regular, 1 thin, 2 muscular, 3 fat. */
export const BUILDS = 4;

const pick = (v: unknown, n: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : 0);
export function cleanLook(v: any): Look {
  // Looks saved when there was one list for both: 1 was a moustache, 2 a beard and 3 both.
  if (v && v.stache === undefined) { const old = pick(v.beard, 4); v = { ...v, stache: old & 1, beard: old >> 1 }; }
  // Before eyes had a colour of their own, it came from the skin, the hair and the clothes: a saved look keeps the eyes it had.
  const eyes = v && v.eyes === undefined ? (pick(v.skin, SKINS.length) > 3 ? 0 : [6, 1, 4][(pick(v.hairColor, HAIR_COLORS.length) + pick(v.color, COLORS.length)) % 3]!) : pick(v?.eyes, EYES.length);
  return {
    body: pick(v?.body, 2) as 0 | 1, age: pick(v?.age, AGES), height: pick(v?.height, HEIGHTS.length), eyes, shape: pick(v?.shape, EYE_SHAPES), skin: pick(v?.skin, SKINS.length), hair: pick(v?.hair, HAIRS),
    hairColor: pick(v?.hairColor, HAIR_COLORS.length), outfit: pick(v?.outfit, OUTFITS), color: pick(v?.color, COLORS.length), extra: pick(v?.extra, EXTRAS), beard: pick(v?.beard, BEARDS), stache: pick(v?.stache, STACHES), face: pick(v?.face, FACES), chin: pick(v?.chin, CHINS), build: pick(v?.build, BUILDS),
  };
}
/** Hair that chance gives to a man and to a woman. Anyone may choose any of them. */
const HIS = [1, 2, 3, 1, 2, 3, 4, 8, 9, 10, 12, 13, 15, 16, 16, 17, 17, 18, 18, 19, 19, 20, 20, 26, 27], HERS = [3, 4, 5, 6, 4, 6, 7, 7, 8, 11, 12, 14, 14, 21, 21, 22, 22, 23, 23, 24, 24, 25, 25, 26];
export function randomLook(r: () => number = Math.random): Look {
  const body = (r() < 0.5 ? 0 : 1) as 0 | 1;
  const f = (n: number) => Math.floor(r() * n);
  const hairy = !body && r() < 0.6, chin = hairy ? f(BEARDS) : 0, lip = hairy ? (chin && r() < 0.4 ? 0 : chin ? f(STACHES) : 1 + f(STACHES - 1)) : 0;
  return { body, age: r() < 0.55 ? 0 : f(AGES), height: r() < 0.4 ? 0 : f(HEIGHTS.length), eyes: f(EYES.length), shape: r() < 0.35 ? 0 : f(EYE_SHAPES), skin: f(SKINS.length), hair: body ? HERS[f(HERS.length)]! : HIS[f(HIS.length)]!, hairColor: f(5), outfit: f(OUTFITS), color: f(COLORS.length), extra: r() < 0.25 ? 1 + f(3) : 0, beard: chin, stache: lip, face: r() < 0.25 ? 0 : f(FACES), chin: r() < 0.5 ? 0 : f(CHINS), build: f(BUILDS) };
}
