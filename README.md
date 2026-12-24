# Casino 81

A 3D casino for phones and computers that people play together, with play chips only. There is no real money in it: no deposits, no withdrawals, no prizes.

- **Players** sign in with a name and a password and choose how their 3D character looks. "Remember me" keeps the device signed in for 90 days.
- **Games:** blackjack, poker (no-limit Texas Hold'em), roulette, wheel of fortune, "81x on crash" (a multiplier that climbs from 1.00 and stops somewhere, at 81 at the most) and slot machines.
- **Friends:** requests by user name or by tapping a character, groups, a group chat and a voice call for each group.
- **Settings:** Hebrew or English, music, game sounds, friends' voices, picture quality, look speed and more. They stay on the device.
- **18+:** simulated gambling, and a fictional drug animation that changes nothing in any game and can be hidden in the settings.
- **Three views:** through the character's eyes, close to the game, and floating eyes that tour the casino while the character stays where it is.
- **Tables:** there is no limit in the code on how many people can be in. When the last free chair in a game is taken, another table opens and the wing gets longer. Anyone can open a table of their own against the dealer.
- **Blackjack together:** anyone at the table can put chips on a hand whose player has already bet. They win or lose with it and never see its cards.

## Run it

```
npm install
npm run build
npm run server      # http://localhost:8081, accounts in data/db.json
```
For work on the client, keep `npm run server` running and open `npm run dev`. `npm test` runs the rules and the server.

With `DATABASE_URL` set, accounts live in Postgres. The tables are made on the first start.

## How it is built

| Folder | What is in it |
| --- | --- |
| `shared/` | Rules both sides need: where every table stands, cards, roulette bets, the wheel's slices, the crash curve |
| `server/` | Node and `ws`. Accounts (`auth.ts`), storage (`store.ts`), people and tables (`casino.ts`), friends, groups and calls (`social.ts`), one file per game in `tables/` |
| `src/` | The client: `three/` draws the casino with three.js, `main.ts` is the screens and controls, `social.ts` and `voice.ts` the friends, chat and calls, `i18n.ts` the English text |
| `android/` | The Android app: a full-screen window on the game's address |
| `tools/` | `make_people.py` models the clothes and the hair, `make_faces.py` makes the human heads and hands (from the CC0 MakeHuman base) into `public/faces.bin`, `make_icons.py` draws the icon |
| `tests/` | Rules, payouts, privacy of the cards, accounts, tables that open by themselves |

**Nothing hidden is ever sent.** The server deals, spins and pays. Each viewer gets their own picture of a table from `view()`, and a card, a hand's total, the dealer's face-down card, the roulette number before betting closes or the point where the rocket stops are simply not in it. The client draws other people's cards face down because it doesn't know them.

**Chips on a table are written to the database only when the bet ends**, as a difference. If the server stops in the middle of a round, the stake is still there.

**Group messages** go only to the group's members; the last 500 of each group are kept. **Speech** is passed on by the server to the people in the same call, so nobody learns anyone's address, and it isn't kept.

**Passwords** are kept as scrypt hashes, sessions as SHA-256 of a random key in an HttpOnly cookie. Signing out ends the session on the server; "sign out everywhere" ends all of them.

## Put it online

`render.yaml` describes the service. It needs `DATABASE_URL`.

**The loading page.** A free server sleeps after 15 minutes with nobody in, and the next visitor waits up to a minute. `loading/site/index.html` is what they see meanwhile, instead of the host's page: one file, in the game's look, in Hebrew and English. It asks `/api/health` every 2.5 seconds, opens the game by itself the moment it answers, and offers **Try again** after 75 seconds. It is shown in two places:

- **At the game's own address**, by the service worker `loading/sw.js` (served as `/sw.js`), in every browser that has been in the game before. It steps in only when the server doesn't answer as the game: the game marks its answers with `X-Game`.
- **At `https://play-casino-81.onrender.com`**, a free static site that is always up, so it also covers someone's first visit. It wakes the game and hands over to `https://casino-81.onrender.com`, with everything after the `?`.

A first visit straight to `https://casino-81.onrender.com` while it sleeps still gets the host's page: nothing of ours is running then.

On an iPhone: open the address in Safari, Share, Add to Home Screen. On Android: the APK from `android/build.sh`, or Install app in Chrome's menu.

## What a character does
`shared/emotes.ts` lists the emojis and gestures, and how long a cigarette, a cigar and a beer last. The menu opens with a long press on the player's own character or with the round button. Everything there is for show only and changes nothing in a game. Lines, smoking and alcohol can each be hidden in the settings.

New players come in through the lobby (`src/three/lobby.ts`) and walk to the plaza by themselves until a finger takes over. Beards are parts of `public/people.bin`; styles 20, 21 and 26 of the hair are combed over the under-layer of another style (`UNDER` in `src/three/hair.ts`); faces, chins and shapes of eyes are numbers in `src/three/face.ts` that move the points of one head; the builds (thin, muscular, fat) are made in the browser by `shape()` in `src/three/people.ts`. Heads and hands are in `public/faces.bin`, where every point also knows where it goes when the eyes close, in a smile, with the jaw and in old age; skin, eyes and lips are drawn by `src/three/real.ts`. When either file changes, raise its `?v=` in `loadPeople()`.

A look has an age (grown-ups only, from about twenty five to seventy), a height and a colour of eyes. The skin tone changes the skin alone.

In 81x on crash the size of the bet decides how far it can fly (`TIERS` in `shared/crash.ts`).
