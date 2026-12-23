/** What can float over a character's head. Only these: the server passes on nothing else. */
export const EMOJI = ['😂', '😍', '😎', '🤑', '🥳', '😘', '😈', '😭', '😡', '🤬', '😱', '🤔', '🙄', '😴', '🤡', '💩', '👍', '👎', '👏', '🙏', '💪', '❤️', '💔', '🔥', '🍀', '💰', '🎲', '🍻'];
/** Gestures and how many seconds each takes. */
export const EMOTES = { wave: 2.4, clap: 2.6, cheer: 1.8, laugh: 2.8, facepalm: 2.8, kiss: 2.2, bow: 2.2, bang: 2.1, rage: 2.9, disco: 9, dance: 8, mizrahi: 9, trance: 8, jump: 7, twist: 8, robot: 8, salsa: 7.8 };
export type Emote = keyof typeof EMOTES;
export const EMOTE_LIST = Object.keys(EMOTES) as Emote[];
/** A mug of beer has this many sips. It is gone after the last one, or when it has stood too long. */
export const SIPS = 8, BEER_MS = 300_000, SHOT_MS = 3400;
/** How long a cigarette and a cigar last, in milliseconds. */
export const SMOKE_MS = [0, 150_000, 360_000];
