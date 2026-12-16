# Squiddy Ecosystem — Complete UI Redesign Handoff (for Fable)

Copy-paste everything below this line directly to Fable (along with access to the files listed in Section 2).

---

## Prompt for Fable

You already redesigned the main Squiddy marketing landing (`index.html`, `marketing.css`, `landing.js`) with our dark glass violet/indigo/blue visual system. Now we need you to bring **every remaining web & desktop UI surface across the entire Squiddy ecosystem** up to the exact same studio-grade visual polish so nothing looks like an old/chopped template.

### 1. Design System (Source of Truth — Match `marketing.css`)
Keep the exact palette, typography, borders, and polish from `marketing.css`:
- **Backgrounds:** `--bg: #05060b`, `--bg-2: #0a0d18`
- **Surfaces:** `--surface: rgba(255, 255, 255, 0.025)`, `--surface-2: rgba(255, 255, 255, 0.05)`
- **Text:** `--text: #f5f7ff`, `--text-2: #a5b0d4`, `--text-3: #8a95bd`
- **Accents:** `--violet: #8b5cf6`, `--violet-soft: #a78bfa`, `--indigo: #6366f1`, `--blue: #3b82f6`, `--sky: #60a5fa`, `--green: #4ade80` (plus clean amber `#fbbf24` / red `#f87171` for status badges)
- **Brand gradient:** `--grad-brand: linear-gradient(135deg, #8b5cf6 0%, #5b6cff 52%, #3b82f6 100%)`
- **Borders:** `--line: rgba(148, 163, 255, 0.14)`, `--line-strong: rgba(167, 139, 250, 0.38)`
- **Font:** `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", sans-serif` + `ui-monospace, "SF Mono", Menlo, monospace`
- **Scrollbars:** Custom sleek dark scrollbars (`::-webkit-scrollbar`, `scrollbar-color`) everywhere — especially critical for Windows Electron and side panels!
- **Tone:** High-density, crisp, functional pro-tool aesthetics (think Linear / Raycast / Vercel Dashboard) for `/dashboard`, `/admin`, and **Squiddy Desktop**. No marketing fluff inside workspaces; clean visual hierarchy, crisp spacing, zero cluttered cards.
- **Supported apps (7 total — ZERO Gmail mentions anywhere!):** Instagram, Threads, TikTok, Reddit, Facebook, X, Private Browser.

---

### 2. Exact Scope — Every Surface to Redesign (HTML + CSS)

> **What is ALREADY done:** `index.html` tabs `#overview`, `#pricing`, `#jailbreak` (already has your device/iOS picker + 2 HD videos), and `#contacts`.
> **Optional quick polish on `index.html`:** Review the `#app` (**Squiddy App · Beta**) tab we added to `index.html` + `#jailbreak` to ensure visual harmony with the rest of the landing page.

#### Surface A — Client Fleet Studio (`/dashboard`) — **HIGHEST PRIORITY**
- **Files:** `license-admin/public/dashboard.html` + `license-admin/public/dashboard.css`
- **Wired JS (DO NOT BREAK):** `license-admin/public/dashboard.js` (~4,300 lines, **216 DOM IDs**)
- **Views inside `dashboard.html`:**
  1. **Owner & VA Login Gate (`#auth-view`)**: Owner License Key tab + VA Email/Password tab (with first-time VA password creation box `#va-setup-pw-box`).
  2. **Admin Preview Switcher Bar (`#admin-preview-bar`)**: Compact top ribbon for switching live between Owner / VA (Restricted) / VA (Full).
  3. **Main App Shell (`#app-view`)**: Left sidebar (brand, linked iPhone list with Online/Pro/Standard status, `+ Pair` form, workspace nav: `Live Studio`, `Multi-Phone Wall`, `Content Drive`, `VA Team`, `AI Agent / MCP`).
  4. **Live Studio (`#phone-workspace`)**:
     - **Left column (Live iPhone Stage):** Stream status pill (`35 fps · H.264`), stream quality segmented control (`Lite | 45fps | Auto | HD`), `Pause`, `Wake`, `Wi-Fi ↗`, sleek iPhone bezel (`#phone-bezel`, `#canvas-stage`, `#phone-canvas`, drag-drop overlay `#canvas-drop-overlay`, tap ripple), compact **PC Keyboard Status Bar** (`#kb-status-bar`: live green pill `#kb-focus-pill` + `US | QWERTZ` layout switch `#kb-layout-switch`), and hardware button dock (`Home | Apps | Lock | Shot | Vol− | Vol+`).
     - **Right column (Tabbed Inspector):** Header (device name, version, Pro/Plan pills, pairing code, `Share`, `Unlink`), Pro upgrade banner, Offline notice, and **4 Inspector Tabs**:
       - `Containers` (`#panel-containers`): search + app filter pills (`All | Active | IG | TH | FB | X | TT | RD | Direct`) + container cards with 1-click app launch chips, proxy dropdown, shield badge, and `Activate`.
       - `Gallery` (`#panel-gallery`): inline folder pills + `+ Folder` form, compact upload/dropzone + Photos Album input + Strip EXIF toggle + `Send Folder → Phone` / `Send Selected`, live transfer job chips, compact photo/video grid with 1-click `→ Phone` button.
       - `Proxies` (`#panel-proxies`): proxy cards with status/latency/exit IP/geo + `Check Speed & IP` & `Rotate IP`.
       - `Apps & Tools` (`#panel-control`): Quick Launch Apps grid (`#studio-app-launch-grid`), Keyboard & Clipboard form + key strip (`Enter`, `Bksp`, `Select All`, `Tab`, `Esc`, arrows), Open URL form, Quick Switch containers.
  5. **Multi-Phone Wall (`#wall-workspace`)**: Column selector (`Auto | 2× | 3× | 4×`), Online-only toggle, Wake All, live side-by-side iPhone tiles.
  6. **VA Team Manager (`#va-workspace`)**: Invite VA form (assign phones + 4 granular permissions) + invite credentials box + active VA cards with save/reset-pw/revoke.
  7. **Full Content Drive (`#media-workspace`)**: Folder sidebar, drag-drop upload zone, file grid, multi-phone push drawer (`#media-push-drawer`), transfer job history.
  8. **AI Agent / MCP Panel (`#mcp-workspace`)**: Pro banner, endpoint + Bearer token reveal/regenerate/revoke, Full vs Read-Only scope toggle, config snippet tabs (`JSON | HTTP | cURL`), 16 MCP tool chips.
  9. **Instant Share Links Modal (`#share-modal`)** & **Guest Shared Phone View (`#share-guest-view`)** (`?share=shr_...`): Clean single-phone guest control view with live expiry countdown pill, stream, dock, text input, and optional container switcher.

#### Surface B — Admin Panel (`/admin`)
- **Files:** `license-admin/public/admin.html` + `license-admin/public/style.css`
- **Wired JS (DO NOT BREAK):** `app.js`, `admin-release-settings.js`, `admin-operations.js`, `admin-affiliates.js`, `admin-portal-preview.js`, `admin-diagnostics.js`, `admin-support.js`
- **Sections inside `admin.html`:**
  - Private Login + 2FA card (`#login-panel`)
  - 5 KPI summary cards (`Active Subscriptions`, `Active Lifetime`, `Grace / Expired`, `Paused / Unused`, `Revoked`)
  - Create License Keys card (`#generate-form`, quantity, duration, Pro days, agency group, note) + Newly Created Keys panel (`#new-keys`)
  - **Churn Radar & Agency Bar** (`#radar-panel`: Due ≤ 7d, MRR, Agencies, bulk `+30d` renew)
  - **Client Portal Preview** (`#portal-preview-panel`: 1-click Buyer vs VA live preview launch)
  - **License Table** (`#table-panel`: view tabs, search, sort, selection bar, clean dark table rows, action menus)
  - **Manage License Modal** & **Subscription History Modal**
  - **Drawers / Panels:** Release Settings, System Operations & Health (`#ops-drawer`), Affiliates & USDC Payouts, Diagnostics & Support, VIP Private Chat & Telegram Sale Alerts config.

#### Surface C — Squiddy Desktop App (Mac & Windows Electron)
- **Files:** `squiddy-desktop/src/renderer/index.html` + `squiddy-desktop/src/renderer/styles.css`
- **Wired JS (DO NOT BREAK):** `squiddy-desktop/src/renderer/renderer.js`
- **Screens inside `squiddy-desktop/src/renderer/index.html`:**
  - **Full-Window Auth Gate (`#auth-gate`)**: Draggable top bar, Owner License Key tab + VA Email/Password tab (with first-time password creation), Buy Key & Support footer links.
  - **Main App Shell (`#app-shell`)**:
    - Left sidebar: macOS/Windows draggable region, brand badge, 4 nav tabs (`1-Click Jailbreak`, `Fleet Studio` with `PRO 🔒` pill, `Connected iPhones` with count badge, `Video Guides`), Pro Upgrade callout card (`#sidebar-pro-card`), Windows Apple USB Driver alert (`#win-driver-alert`), Account & Sign Out footer.
    - **`#page-jailbreak`**: Live USB iPhone detection hero (`#jb-hero-title`), method cards (`1-Click iPhone 8/X macOS palera1n` with visual 2-button DFU countdown, `Create Squiddy Boot USB Windows`, `1-Click Dopamine iPhone XS–14`, `Install Squiddy on Jailbroken iPhone`), live terminal/progress output box.
    - **`#page-devices`**: Connected USB iPhones list with model/iOS/UDID/JB state + 0ms USB tunnel toggle.
    - **`#page-upgrade`**: Clean Pro Upgrade paywall card shown when Standard user clicks `Fleet Studio`.
    - **`#page-webview-placeholder`**: Embedded Fleet Studio frame wrapper.
    - **Custom dark scrollbars** so Windows never shows ugly default light scrollbars!

#### Surface D — Secondary Customer Pages (`/renew`, `/transfer`, `/jb`)
1. **Renew & Pro Upgrade (`/renew`)** — `license-admin/public/renew.html` + `style.css` (`renew.js`)
   - License key lookup, Standard Renewal (1m / 3m / Lifetime) + Squiddy Pro Upgrade/Downgrade ($15 / $10 / $8 volume pricing), Stripe Auto-Renew & Crypto checkout cards, paid confirmation state.
2. **Encrypted Cloud Transfer (`/transfer`)** — `license-admin/public/transfer.html` + `style.css`
   - Zero-knowledge Phone A → Phone B container transfer explanation + active transfers manager.
3. **1-Tap iPhone Setup Helper (`/jb`)** — `license-admin/public/jb.html` + `jb.css` (`jb.js`)
   - Mobile-first page opened directly in iPhone Safari: 1-tap Sileo repo install buttons (`palera1n` & `Dopamine`), TrollStore/Dopamine steps, Windows Boot USB note, Squiddy Desktop download CTA.

#### Optional Surface E — Native iOS Squiddy App (Design Spec Only)
- The iOS Squiddy app is native Objective-C/UIKit (compiled via Theos). Do **not** output HTML for it unless creating a static visual reference mockup of the Containers / Proxy / Location / Settings screens so our iOS engineer can mirror the same visual tokens in UIKit.

---

### 3. Non-Negotiable Technical Guardrails (Automated CI Will Reject Violations!)

1. **DO NOT RENAME OR DELETE ANY `id="..."`, `data-*`, OR `name="..."` ATTRIBUTE!**
   - Every JavaScript handler binds by exact DOM ID (e.g., `dashboard.js` binds 216 IDs, `app.js` binds all admin IDs, `renderer.js` binds all desktop IDs).
   - You MAY restructure wrapper `<div>`/`<section>` containers, add styling classes, improve spacing/typography/layout, and replace ugly emoji bullets with crisp inline `<svg>` icons (without breaking any IDs or button `textContent` expected by JS!).
2. **Strict Content-Security-Policy (CSP) — ZERO exceptions:**
   - **NO inline event handlers** (`onclick=`, `onchange=`, `onsubmit=`, `onload=`).
   - **NO inline `<script>` tags** and **NO inline `<style>` tags** in HTML files.
   - **NO `.innerHTML`, `.outerHTML`, `.insertAdjacentHTML`, or `document.write`** anywhere in JS.
3. **Preserve `[hidden] { display: none !important; }`:**
   - Must stay present verbatim in `dashboard.css`, `style.css`, `jb.css`, and `squiddy-desktop/src/renderer/styles.css` (asserted by unit tests + prevents flex/grid rules from showing hidden modals/tabs!).
4. **Keep `style.css` shared cleanly across `admin.html`, `renew.html`, and `transfer.html`** (or split cleanly with `<link rel="stylesheet">` without breaking CSP or `/style.css` routes).
5. **Do NOT alter API endpoints, fetch logic, or business logic** inside `dashboard.js`, `app.js`, `renew.js`, `jb.js`, or `renderer.js` — focus 100% on HTML structure + CSS styling!

---

### 4. Delivery Format
Push ONLY the updated HTML & CSS files (and any pure-UI SVGs/assets) to a clean branch or `https://github.com/typekpaco2002/squiddy-web` organized by folder:
- `public/dashboard.html`, `public/dashboard.css`
- `public/admin.html`, `public/style.css`
- `public/renew.html`, `public/transfer.html`
- `public/jb.html`, `public/jb.css`
- `squiddy-desktop/src/renderer/index.html`, `squiddy-desktop/src/renderer/styles.css`
- *(optional polish)* `public/index.html`, `public/marketing.css`

When you deliver, include a short changelog of what changed and confirm:
- Zero removed/renamed `id` or `data-*` attributes
- Zero inline `<script>`, `<style>`, or `on*=` handlers
- `[hidden] { display: none !important; }` intact in all stylesheets
- Tested cleanly at desktop (`1440px`, `1280px`) and mobile (`390px`) viewports (plus `1100×720` Electron window for Squiddy Desktop).
