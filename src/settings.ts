/** What the player chose for this device. */
export interface Settings { lang: 'he' | 'en'; music: number; fx: number; quality: 'auto' | 'low' | 'high'; look: number; vibrate: boolean; names: boolean; lines: boolean; smoke: boolean; drink: boolean; autoClose: boolean; voice: number }
const first: Settings = { lang: /^(he|iw)/i.test(navigator.language) ? 'he' : 'en', music: 0.35, fx: 0.8, quality: 'auto', look: 1, vibrate: true, names: true, lines: true, smoke: true, drink: true, autoClose: true, voice: 1 };
function load(): Settings { try { return { ...first, ...JSON.parse(localStorage.getItem('settings') ?? '{}') }; } catch { return { ...first }; } }
export const settings = load();
export function save<K extends keyof Settings>(k: K, v: Settings[K]) { settings[k] = v; localStorage.setItem('settings', JSON.stringify(settings)); }
