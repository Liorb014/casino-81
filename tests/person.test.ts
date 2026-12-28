import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/ui.ts', () => ({ el: () => ({ addEventListener() {} }), esc: (s: string) => s, ui: null })); vi.mock('../src/sound.ts', () => ({ sound: {} }));
const { offer, place } = await import('../src/person.ts');

describe('the card over a tapped player', () => {
  const box = { l: 8, r: 404, t: 70, b: 600 };
  it('offers what fits how things stand between the two', () => {
    expect(offer(undefined).k).toBe('add'); expect(offer('sent').k).toBeUndefined(); expect(offer('sent').note).toBeTruthy();
    expect(offer('asked').k).toBe('ok'); expect(offer('ok').k).toBe('more'); expect(offer('block').k).toBe('no');
  });
  it('sits right over the head', () => expect(place(200, 300, 160, 100, box)).toEqual({ x: 200, y: 200 }));
  it('never leaves the screen', () => {
    for (const [x, y] of [[-50, -80], [0, 0], [412, 40], [900, 2000], [200, 90]] as const) { const p = place(x, y, 180, 110, box); expect(p.x - 90).toBeGreaterThanOrEqual(box.l); expect(p.x + 90).toBeLessThanOrEqual(box.r); expect(p.y).toBeGreaterThanOrEqual(box.t); expect(p.y + 110).toBeLessThanOrEqual(box.b); }
  });
});
