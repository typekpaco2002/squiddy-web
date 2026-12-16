# Squiddy UI restyle: changelog (branch `ui-redesign`)

Scope: every remaining surface restyled to the `marketing.css` design system. HTML + CSS only; no `.js` file was touched.

## Shared base
- The same base block (tokens, reset, dark scrollbars, focus ring, `[hidden] { display: none !important; }`, reduced-motion) now opens `dashboard.css`, `style.css`, `jb.css` and `squiddy-desktop/src/renderer/styles.css`. Component specs (36px controls in tools, 44px+ on phone pages, 10px control radius, 14/16px cards, 22px uppercase pills, brand-gradient primary buttons, violet underline tabs, bg-2 sidebars/drawers/modals) are documented in the comment at the top of that block.

## Surface A: `/dashboard` (`dashboard.html`, `dashboard.css`)
- Full restyle of the login gate, admin preview ribbon, sidebar (phone list, pair form, workspace nav), Live Studio (bezel stage, quality segmented control, keyboard status bar, hardware dock, tabbed inspector), Multi-Phone Wall, VA Team, Content Drive + push drawer, MCP panel, share modal and guest view.
- Every runtime class the JS creates (container/proxy/VA/media cards, pills, status dots, toasts, wall tiles, MCP chips, empty states) has a finished rule.
- Layout: 248px sidebar + content from 1080px; stacked at 390px with no horizontal overflow. `backdrop-filter` removed; only transform/opacity transitions.
- HTML: 5 em dashes in copy replaced with plain punctuation. Nothing else changed in the markup.

## Surface B + D1/D2: `/admin`, `/renew`, `/transfer` (`admin.html`, `renew.html`, `transfer.html`, shared `style.css`)
- `style.css` rewritten: sticky topbar, 5-column KPI grid (3 at 1040px, 2 at 680px), create-keys form grid, churn radar + agency pill bar, tabbed license table, manage/history dialogs, details-based drawers, toast with accent bar.
- Renew and Transfer are phone-first (15px body, 44px controls, stacked buttons, segmented renew tabs, mono keys and codes).
- `admin.html`: 4 em dashes replaced. `renew.html`, `transfer.html`: untouched.

## Surface C: Squiddy Desktop (`squiddy-desktop/src/renderer/index.html`, `styles.css`)
- Restyled auth gate, app shell sidebar (nav with SVG icons, PRO pill, device count badge, Pro callout, Windows driver alert, account box), topbar, jailbreak hero + method cards + wizard panels + terminal log, devices list, Pro paywall, webview placeholder, token modal. All `-webkit-app-region` rules kept.
- Emoji in the markup replaced with inline SVG (bolt, phone, USB, play, lock, power, refresh, feature icons). The one inline `style=""` attribute moved to class `.auth-setup-note`.
- Note: `renderer.js` still writes a few emoji into runtime strings (USB Turbo pill, countdown); JS was out of scope.

## Surface D3 + landing: `/jb` (`jb.html`, `jb.css`) and the `#app` tab (`index.html`, `marketing.css`)
- `/jb` restyled as a sctweaks.com page: hairline cards, 48px buttons, segmented edition switcher, mono repo box. Lightning emoji replaced with SVG; every repo/sileo/zbra link and button text kept exactly.
- Landing `#app` tab: `.app-callout`, `.app-dl*` cards and badges aligned with the landing's cards, pills and chips; download buttons wrap at 390px; hrefs unchanged; every other tab untouched.

## Verification
- Contract check (`id`, `name`, `data-*`, initial `hidden` state of every element with an id, JS-bound ids and classes): 855 entries, 0 removed or renamed.
- Zero inline `<script>`, `<style>` or `on*=` handlers; no external fonts/scripts/styles; zero "Gmail".
- `[hidden] { display: none !important; }` present verbatim in `dashboard.css`, `style.css`, `jb.css` and the desktop `styles.css`.
- Playwright audit: no horizontal overflow at 1280 and 390 (`/dashboard` all workspaces and panels, `/admin`, `/renew`, `/transfer`, `/jb`, landing `#app`) and at 1100x720 and 1440x900 for the desktop renderer.
