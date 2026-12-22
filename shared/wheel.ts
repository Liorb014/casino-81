/** The wheel of fortune: 54 slices. Each symbol pays its own number to one. */
export const SYMBOLS = ['1', '2', '5', '10', '20', 'star', 'crown'] as const;
export type Sym = (typeof SYMBOLS)[number];
export const PAYS: Record<Sym, number> = { '1': 1, '2': 2, '5': 5, '10': 10, '20': 20, star: 40, crown: 40 };
export const SYM_COLOR: Record<Sym, string> = {
  '1': '#c9a227', '2': '#1f6fb2', '5': '#7a2fa0', '10': '#1e8a4c', '20': '#c0392b', star: '#111827', crown: '#e8e2d0',
};
/** 24 ones, 15 twos, 7 fives, 4 tens, 2 twenties, 1 star, 1 crown. */
export const SLICES: Sym[] = [
  'star', '1', '2', '1', '5', '1', '2', '1', '10', '1', '2', '1', '5', '1', '2', '1', '20', '1', '2', '1', '5', '2', '1', '10', '1', '2', '1',
  'crown', '1', '2', '1', '5', '2', '1', '2', '10', '1', '2', '1', '5', '1', '2', '1', '20', '1', '2', '5', '1', '2', '1', '10', '1', '2', '5',
];
