# Casino 81

A 3D casino for phones and computers that people play together, with play chips only. There is no real money in it: no deposits, no withdrawals, no prizes.

- **Players** sign in with a name and a password and choose how their 3D character looks. "Remember me" keeps the device signed in for 90 days.
- **Games:** blackjack, roulette, wheel of fortune and "81x on crash" (a multiplier that climbs from 1.00 and stops somewhere, at 81 at the most).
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
| `server/` | Node and `ws`. Accounts (`auth.ts`), storage (`store.ts`), people and tables (`casino.ts`), one file per game in `tables/` |
| `src/` | The client: `three/` draws the casino with three.js, `main.ts` is the screens and controls |
| `android/` | The Android app: a full-screen window on the game's address |
| `tools/` | `make_people.py` models the characters, `make_icons.py` draws the icon |
| `tests/` | Rules, payouts, privacy of the cards, accounts, tables that open by themselves |

**Nothing hidden is ever sent.** The server deals, spins and pays. Each viewer gets their own picture of a table from `view()`, and a card, a hand's total, the dealer's face-down card, the roulette number before betting closes or the point where the rocket stops are simply not in it. The client draws other people's cards face down because it doesn't know them.

**Chips on a table are written to the database only when the bet ends**, as a difference. If the server stops in the middle of a round, the stake is still there.

**Passwords** are kept as scrypt hashes, sessions as SHA-256 of a random key in an HttpOnly cookie. Signing out ends the session on the server; "sign out everywhere" ends all of them.

## Put it online

`render.yaml` describes the service. It needs `DATABASE_URL`. On Render's free plan the server sleeps after 15 minutes with nobody in, and the next visitor waits about a minute.

On an iPhone: open the address in Safari, Share, Add to Home Screen. On Android: the APK from `android/build.sh`, or Install app in Chrome's menu.
