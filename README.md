# KLASH

A small, mobile-first companion app for the KLASH tabletop RPG: roll a character by the rules, keep a roster, and read and track their sheet (HP, Wounds, Magic Dice).

Public app: https://felusiani.github.io/klash/

It's a static progressive web app: plain HTML, CSS and JavaScript, no build step. Characters are stored in the browser (localStorage). Add it to your home screen to use it offline.

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Play together on the home network

On a computer on the same Wi-Fi as the players:

```sh
python3 server.py
```

It prints an address. Players open it in a browser, or tap **Join game** in the installed app to bring their characters along. Everyone sees and changes the same party, and each other's rolls; **Save to my app** carries a player's characters back home. The party is kept in `session.json`, or the file given with `--session` (`--new` starts an empty one).

On arrival each player gives a name and picks who they play: characters from their app, or ones already in the game. The game master can send characters to the bench with `gm.py unseat` (`bench.json`, kept across games) and bring them back with `gm.py seat`; players can also pick their own from the bench. The game master changes sheets from the terminal with `gm.py` (`python3 gm.py --help`).

Add `--password WORD` to ask players for a password: the printed links carry it, and anyone opening the bare address is asked once.

## Play together over the internet

```sh
brew install cloudflared   # once
python3 server.py --public
```

It also prints a public `https://…trycloudflare.com` link, new every time, that works from anywhere. A public game always has a password (a random one unless you give `--password`); the printed links carry it, so share the whole link. Over this link, changes reach the phones within a second rather than at once.

## Deploy

Every push to `main` publishes the repository to the `gh-pages` branch (see `.github/workflows/deploy.yml`).

The previous React version of the app is preserved on the `legacy-react` branch.
