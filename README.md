# SC tweaks — Squiddy 4.0 landing page

Static marketing page for https://sctweaks.com. No build step.

## Files
- `index.html`, `marketing.css`, `landing.js` — the whole page (exactly these three files).
- `squiddy-icon.png`, `squiddy-app-screen.png`, `squiddy-promo-poster.jpg` — placeholder assets; replace with the real ones.
- `squiddy-promo.mp4` is not included; drop the real promo video next to the other files.

## Deploy
Copy everything to the web root of the site. The page references its assets by absolute path from the root:
`/squiddy-icon.png`, `/squiddy-app-screen.png`, `/squiddy-promo.mp4`, `/squiddy-promo-poster.jpg`.

Serve it with this Content-Security-Policy header (the page has no inline scripts or styles and loads nothing external):

```
default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:
```

## Local preview
Any static server works, for example `python -m http.server 8080` in this folder, then open http://localhost:8080/.
