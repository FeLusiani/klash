# KLASH

A small, mobile-first companion app for the KLASH tabletop RPG: roll a character by the rules, keep a roster, and read and track their sheet (HP, Wounds, Magic Dice).

Public app: https://felusiani.github.io/klash/

It's a static progressive web app: plain HTML, CSS and JavaScript, no build step. Characters are stored in the browser (localStorage). Add it to your home screen to use it offline.

## Run locally

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Deploy

Every push to `main` publishes the repository to the `gh-pages` branch (see `.github/workflows/deploy.yml`).

The previous React version of the app is preserved on the `legacy-react` branch.
