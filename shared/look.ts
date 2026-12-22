/** How a character looks. Every field is a number into a list, so nothing free-form goes to other players. */
export interface Look { body: 0 | 1; skin: number; hair: number; hairColor: number; outfit: number; color: number; extra: number; beard: number; build: number }

export const SKINS = ['#efc0a0', '#e2a983', '#cf9068', '#ad6f47', '#7f4b2d', '#51301e'];
export const HAIR_COLORS = ['#17120f', '#3a2418', '#6b4226', '#b98a4a', '#8d2f1b', '#b9b9bd', '#e7d9b5'];
export const COLORS = ['#1d2433', '#7c1430', '#0f4c3a', '#1e3f78', '#5a2a78', '#c58b1b', '#d8d3c8', '#2b2b2e', '#b5305f', '#0f7486'];
/** Hair: 0 none, 1 short, 2 side part, 3 curly, 4 long, 5 bun, 6 ponytail. */
export const HAIRS = 7;
/** Outfit: 0 suit and tie, 1 waistcoat, 2 shirt, 3 dress or T-shirt. */
export const OUTFITS = 4;
/** Extra: 0 none, 1 glasses, 2 sunglasses, 3 hat. */
export const EXTRAS = 4;
/** Beard, on a man: 0 none, 1 moustache, 2 beard, 3 both. */
export const BEARDS = 4;
/** Build: 0 regular, 1 thin, 2 muscular, 3 fat. */
export const BUILDS = 4;

const pick = (v: unknown, n: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < n ? (v as number) : 0);
export function cleanLook(v: any): Look {
  return {
    body: pick(v?.body, 2) as 0 | 1, skin: pick(v?.skin, SKINS.length), hair: pick(v?.hair, HAIRS),
    hairColor: pick(v?.hairColor, HAIR_COLORS.length), outfit: pick(v?.outfit, OUTFITS), color: pick(v?.color, COLORS.length), extra: pick(v?.extra, EXTRAS), beard: pick(v?.beard, BEARDS), build: pick(v?.build, BUILDS),
  };
}
export function randomLook(r: () => number = Math.random): Look {
  const body = (r() < 0.5 ? 0 : 1) as 0 | 1;
  const f = (n: number) => Math.floor(r() * n);
  return { body, skin: f(SKINS.length), hair: body ? 3 + f(4) : 1 + f(3), hairColor: f(5), outfit: f(OUTFITS), color: f(COLORS.length), extra: r() < 0.25 ? 1 + f(3) : 0, beard: !body && r() < 0.55 ? 1 + f(3) : 0, build: f(BUILDS) };
}
