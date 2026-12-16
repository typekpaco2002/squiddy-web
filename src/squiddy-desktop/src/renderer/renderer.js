'use strict';

(function () {
  const api = window.squiddyDesktop;
  const $ = (id) => document.getElementById(id);

  let appInfo = { isMac: true, isWin: false, version: '1.3.0', platform: 'darwin' };
  let auth = { authenticated: false, workspaceHasPro: false, role: 'owner', proPricePerPhone: 15, phones: [] };
  let devices = [];
  let usbModes = [];
  let activeTab = 'jailbreak';
  let activeMethod = null;
  let userPickedMethod = false;
  let activeUsbUdid = '';
  let lastWinUsbDrives = [];
  let dopamineUseTrollStore = true;
  let squiddyEdition = 'palerain';
  let lastDopamineIpaPath = '';
  let modalTargetUdid = '';
  let proPollTimer = null;

  function resetVaSetupUi() {
    const setupBox = $('auth-va-setup-box');
    if (setupBox) setupBox.hidden = true;
    if ($('auth-va-new-pw')) $('auth-va-new-pw').value = '';
    if ($('auth-va-confirm-pw')) $('auth-va-confirm-pw').value = '';
    if ($('auth-va-cred-label')) $('auth-va-cred-label').textContent = 'Password (or First-Time Invite Code)';
    if ($('btn-auth-va')) $('btn-auth-va').textContent = 'Sign in as VA';
  }

  function setAuthMode(mode) {
    const isOwner = mode !== 'va';
    $('auth-tab-owner').classList.toggle('active', isOwner);
    $('auth-tab-va').classList.toggle('active', !isOwner);
    $('auth-tab-owner').setAttribute('aria-selected', String(isOwner));
    $('auth-tab-va').setAttribute('aria-selected', String(!isOwner));
    $('auth-owner-form').hidden = !isOwner;
    $('auth-va-form').hidden = isOwner;
    $('auth-error').hidden = true;
    resetVaSetupUi();
  }

  function applyAuthUi(nextAuth) {
    auth = nextAuth || { authenticated: false, workspaceHasPro: false, phones: [] };
    const authed = Boolean(auth.authenticated);
    $('auth-gate').hidden = authed;
    $('app-shell').hidden = !authed;
    $('auth-checking').hidden = true;

    if (!authed) {
      stopProPolling();
      activeTab = 'jailbreak';
      userPickedMethod = false;
      activeUsbUdid = '';
      modalTargetUdid = '';
      devices = [];
      usbModes = [];
      $('token-modal').hidden = true;
      document.querySelectorAll('.nav-btn').forEach((btn) => {
        btn.hidden = false;
        btn.classList.toggle('active', btn.dataset.tab === 'jailbreak');
      });
      $('page-jailbreak').classList.add('active');
      $('page-devices').classList.remove('active');
      $('page-upgrade').classList.remove('active');
      $('page-webview-placeholder').classList.remove('active');
      $('webview-controls').hidden = true;
      $('usb-studio-controls').hidden = true;
      $('btn-refresh-usb').hidden = false;
      resetVaSetupUi();
      updateTopBar();
      updateHero();
      renderDevicesList();
      return;
    }

    const hasPro = Boolean(auth.workspaceHasPro);
    const isVa = auth.role === 'va';
    $('nav-pro-lock').hidden = hasPro;
    $('sidebar-pro-card').hidden = hasPro || isVa;

    // VA-first experience: hide Owner Jailbreak setup clutter for VAs and land straight in Fleet Studio!
    const jbNavBtn = document.querySelector('.nav-btn[data-tab="jailbreak"]');
    if (jbNavBtn) jbNavBtn.hidden = isVa;

    const primary = (auth.phones || [])[0];
    $('acct-label').textContent = isVa ? (auth.email || 'VA Seat') : (primary?.maskedKey || auth.name || 'Licensed');
    const tierEl = $('acct-tier');
    if (hasPro) {
      const days = primary?.proDaysRemaining;
      tierEl.textContent = isVa ? 'VA Seat · Pro Active' : (days ? `Squiddy Pro · ${days}d left` : 'Squiddy Pro Active');
      tierEl.className = 'account-tier pro';
      stopProPolling();
    } else {
      tierEl.textContent = isVa ? 'VA Seat · Standard' : (primary?.lifetime ? 'Lifetime · Standard' : 'Squiddy Standard');
      tierEl.className = 'account-tier';
    }

    // Update dynamic volume pricing on Pro Upgrade page
    const price = Number(auth.proPricePerPhone || 15);
    const tiers = auth.proTiers || { single: 15, starter: 10, fleet: 8, enterprise: 6 };
    const priceEl = $('pro-price-big');
    priceEl.replaceChildren(
      document.createTextNode(`$${price}`),
      Object.assign(document.createElement('span'), { textContent: '/mo per iPhone' })
    );
    const starterRate = tiers.starter ?? 10;
    const fleetRate = tiers.fleet ?? 8;
    const entRate = tiers.enterprise ?? 6;
    $('pro-price-tiers').textContent = `Volume pricing: $${tiers.single}/mo (1 Pro phone) · $${starterRate} (2–3) · $${fleetRate} (4–9) · $${entRate} (10+)`;
    $('pro-checkout-owner').hidden = isVa;
    $('pro-checkout-va').hidden = !isVa;

    // Land VAs directly in Fleet Studio (or Pro locked notice if workspace is Standard)
    if (isVa && activeTab === 'jailbreak') {
      setActiveTab(hasPro ? 'dashboard' : 'upgrade');
    } else if (hasPro && activeTab === 'upgrade') {
      setActiveTab('dashboard');
    }

    updateHero();
    renderDevicesList();
  }

  function stopProPolling() {
    if (proPollTimer) {
      clearInterval(proPollTimer);
      proPollTimer = null;
    }
  }

  function startProPolling() {
    stopProPolling();
    let tries = 0;
    proPollTimer = setInterval(async () => {
      tries++;
      if (tries > 45 || !auth.authenticated || auth.workspaceHasPro) {
        stopProPolling();
        return;
      }
      const st = await api.getAuthStatus().catch(() => null);
      if (st && st.workspaceHasPro) {
        $('pro-upgrade-status').textContent = 'Squiddy Pro activated! Unlocking Studio...';
        applyAuthUi(st);
      }
    }, 4000);
  }

  function setActiveTab(tab) {
    if (!auth.authenticated) return;
    // Redirect Standard users clicking Studio directly to the in-app Pro Upgrade view
    if ((tab === 'dashboard' || tab === 'usb-studio') && !auth.workspaceHasPro) {
      tab = 'upgrade';
    }
    activeTab = tab;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const target = btn.dataset.tab;
      btn.classList.toggle('active', target === tab || (tab === 'upgrade' && target === 'dashboard'));
    });

    const isWebView = tab === 'dashboard' || tab === 'guides' || tab === 'usb-studio';
    $('page-jailbreak').classList.toggle('active', tab === 'jailbreak');
    $('page-devices').classList.toggle('active', tab === 'devices');
    $('page-upgrade').classList.toggle('active', tab === 'upgrade');
    $('page-webview-placeholder').classList.toggle('active', isWebView);

    $('webview-controls').hidden = !(tab === 'dashboard' || tab === 'guides');
    $('btn-wv-home').hidden = tab === 'guides' || !auth.workspaceHasPro;
    $('usb-studio-controls').hidden = tab !== 'usb-studio';
    $('btn-refresh-usb').hidden = isWebView;

    if (tab === 'dashboard') {
      $('wv-loading-text').textContent = 'Loading Squiddy Studio & Fleet Dashboard...';
      api.setViewMode('dashboard');
    } else if (tab === 'guides') {
      $('wv-loading-text').textContent = 'Loading Squiddy Jailbreak Video Guides...';
      api.setViewMode('guides');
    } else if (tab === 'usb-studio') {
      $('wv-loading-text').textContent = 'Opening Direct USB Turbo Control...';
    } else {
      api.setViewMode(tab);
    }
  }

  // Hook for automated visual smoke test
  window.__smokeSwitchTab = (tab) => setActiveTab(tab);

  function selectMethod(method, { userAction = false } = {}) {
    if (userAction) userPickedMethod = true;
    activeMethod = method;
    document.querySelectorAll('.method-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.method === method);
    });
    const panels = ['palerain-mac', 'palerain-win-usb', 'dopamine-sideload', 'install-squiddy'];
    for (const p of panels) {
      const el = $(`panel-${p}`);
      if (el) el.hidden = p !== method;
    }
    if (method === 'palerain-win-usb') refreshWindowsUsbDrives();
    if (method === 'install-squiddy') updateSquiddyQr();
  }

  async function renderQrInto(imgId, url) {
    try {
      const res = await api.makeQr(url);
      if (res && res.ok && $(imgId)) $(imgId).src = res.dataUri;
    } catch {}
  }

  function updateSquiddyQr() {
    const url = `https://sctweaks.com/jb?edition=${encodeURIComponent(squiddyEdition)}`;
    $('sq-ed-palerain').classList.toggle('active', squiddyEdition === 'palerain');
    $('sq-ed-dopamine').classList.toggle('active', squiddyEdition === 'dopamine');
    $('sq-qr-url').textContent = url;
    renderQrInto('qr-install-squiddy', url);
  }

  function updateTopBar() {
    const dot = $('usb-status-dot');
    const txt = $('usb-status-text');
    const badge = $('nav-dev-count');
    const modePill = $('usb-mode-pill');

    badge.textContent = String(devices.length);
    badge.classList.toggle('online', devices.length > 0);

    const specialMode = usbModes.find((m) => m.mode === 'dfu' || m.mode === 'recovery' || m.mode === 'pongo');
    if (specialMode) {
      modePill.hidden = false;
      modePill.textContent = `● ${specialMode.label}`;
      dot.className = 'status-dot dfu';
    } else {
      modePill.hidden = true;
    }

    if (devices.length > 0) {
      const d = devices[0];
      if (!specialMode) dot.className = 'status-dot connected';
      txt.textContent =
        devices.length === 1
          ? `${d.modelName} · iOS ${d.iosVersion || '?'}`
          : `${devices.length} iPhones Connected · ${d.modelName}`;
    } else if (specialMode) {
      txt.textContent = `iPhone in ${specialMode.label}`;
    } else {
      dot.className = 'status-dot';
      txt.textContent = 'Plug in an iPhone via USB...';
    }
  }

  function makeBtn(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function updateHero() {
    const hero = $('jb-hero');
    const badge = $('jb-hero-badge');
    const title = $('jb-hero-title');
    const desc = $('jb-hero-desc');
    const actions = $('jb-hero-actions');
    const pLabel = $('hero-phone-label');
    const pSub = $('hero-phone-sub');
    actions.replaceChildren();

    const hasPro = Boolean(auth.workspaceHasPro);

    if (devices.length === 0) {
      hero.className = 'hero-card';
      badge.className = 'badge badge-purple';
      badge.textContent = 'Plug & Play Auto-Detect';
      title.textContent = 'Plug in your iPhone to start';
      desc.textContent =
        'Connect any iPhone with a USB cable, unlock it, and tap Trust. Squiddy Desktop detects your exact model & iOS and picks the easiest 1-click setup automatically.';
      pLabel.textContent = 'Waiting for USB';
      pSub.textContent = appInfo.isWin ? 'Windows Ready' : 'macOS Ready';
      actions.appendChild(
        makeBtn(
          hasPro ? 'Open Studio & Dashboard' : '🔒 Upgrade to Pro for PC Studio',
          hasPro ? 'btn btn-ghost' : 'btn btn-amber',
          () => setActiveTab(hasPro ? 'dashboard' : 'upgrade')
        )
      );
      return;
    }

    const d = devices[0];
    const c = d.compat;
    pLabel.textContent = d.modelName;
    pSub.textContent = `iOS ${d.iosVersion || '?'} · ${d.chip}`;

    if (d.hasSquiddyRemote) {
      hero.className = 'hero-card supported';
      badge.className = 'badge badge-green';
      badge.textContent = '● Squiddy Active & Connected';
      title.textContent = `${d.modelName} (iOS ${d.iosVersion}) — Ready!`;
      desc.textContent = hasPro
        ? 'Squiddy is already running on this iPhone! Launch 0ms Direct USB Turbo Control right over your cable, or open the Cloud Fleet Dashboard.'
        : 'Squiddy is running on this iPhone! Upgrade to Squiddy Pro to unlock 0ms Direct USB Control, 45 FPS PC Studio, Multi-Wall & Cloud Container Transfer.';

      if (hasPro) {
        actions.appendChild(makeBtn('⚡ Open Direct USB Control (0ms)', 'btn btn-green btn-lg', () => launchUsbTurbo(d)));
        actions.appendChild(makeBtn('Open Cloud Dashboard', 'btn btn-primary', () => setActiveTab('dashboard')));
      } else {
        actions.appendChild(makeBtn('🔒 Upgrade to Pro — Unlock PC & USB Control', 'btn btn-amber btn-lg', () => setActiveTab('upgrade')));
      }
      actions.appendChild(
        makeBtn('Re-Jailbreak / Update', 'btn btn-ghost', () => selectMethod(c.route === 'unsupported' ? 'install-squiddy' : c.route))
      );
      return;
    }

    if (c.compatible) {
      hero.className = 'hero-card supported';
      badge.className = c.status === 'beta' ? 'badge badge-amber' : 'badge badge-green';
      badge.textContent = c.badge;
      title.textContent = c.headline;
      desc.textContent = c.summary;

      const primaryLabel =
        c.route === 'palerain-mac'
          ? '⚡ Start 1-Click palera1n Jailbreak'
          : c.route === 'palerain-win-usb'
            ? '⚡ Create 1-Click Squiddy Boot USB'
            : '⚡ Start 1-Click Dopamine + TrollStore';

      actions.appendChild(
        makeBtn(primaryLabel, 'btn btn-primary btn-lg', () => {
          if (c.squiddyEdition) squiddyEdition = c.squiddyEdition;
          if (c.route === 'dopamine-sideload') setDopamineMode(Boolean(c.canTrollStore));
          selectMethod(c.route);
          $(`panel-${c.route}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        })
      );
      actions.appendChild(
        makeBtn('Already Jailbroken? Install Squiddy →', 'btn btn-ghost', () => {
          if (c.squiddyEdition) squiddyEdition = c.squiddyEdition;
          selectMethod('install-squiddy');
        })
      );

      if (!userPickedMethod) {
        if (c.squiddyEdition) squiddyEdition = c.squiddyEdition;
        if (c.route === 'dopamine-sideload') setDopamineMode(Boolean(c.canTrollStore));
        if (activeMethod !== c.route) selectMethod(c.route);
      }
    } else {
      hero.className = 'hero-card unsupported';
      badge.className = 'badge badge-red';
      badge.textContent = c.badge;
      title.textContent = c.headline;
      desc.textContent = c.summary;
      actions.appendChild(makeBtn('See Recommended iPhones & Guides', 'btn btn-ghost', () => setActiveTab('guides')));
    }
  }

  function renderDevicesList() {
    const box = $('devices-list');
    box.replaceChildren();

    if (devices.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const h = document.createElement('h3');
      h.textContent = 'No USB iPhones detected yet';
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = appInfo.isWin
        ? 'Plug in an iPhone with a USB cable, unlock it, tap Trust, and make sure Apple Devices / iTunes USB driver is installed.'
        : 'Plug in an iPhone with a USB cable, unlock the screen, and tap Trust This Computer.';
      empty.append(h, p);
      box.appendChild(empty);
      return;
    }

    const hasPro = Boolean(auth.workspaceHasPro);

    for (const d of devices) {
      const card = document.createElement('div');
      card.className = 'device-card';

      const head = document.createElement('div');
      head.className = 'device-card-head';
      const title = document.createElement('div');
      title.className = 'device-title';
      title.textContent = `${d.modelName} (${d.deviceName})`;
      const badge = document.createElement('span');
      badge.className = d.hasSquiddyRemote
        ? 'badge badge-green'
        : d.compat.compatible
          ? 'badge badge-purple'
          : 'badge badge-red';
      badge.textContent = d.hasSquiddyRemote ? 'Squiddy Ready' : d.compat.badge;
      head.append(title, badge);

      const meta = document.createElement('div');
      meta.className = 'device-meta';
      const parts = [
        `iOS ${d.iosVersion || 'Unknown'}`,
        d.chip,
        d.arch,
        d.battery != null ? `Battery ${d.battery}%` : null,
        `UDID ${d.udid.slice(0, 10)}…`,
      ].filter(Boolean);
      for (const txt of parts) {
        const span = document.createElement('span');
        span.textContent = txt;
        meta.appendChild(span);
      }

      const pills = document.createElement('div');
      pills.className = 'device-pills';
      if (d.hasSquiddyRemote) {
        const s = document.createElement('span');
        s.className = 'method-tag tag-green';
        s.textContent = '⚡ USB Turbo Port 8765 Open';
        pills.appendChild(s);
      }
      if (d.hasSsh) {
        const s = document.createElement('span');
        s.className = 'method-tag tag-blue';
        s.textContent = 'Jailbroken (SSH Active)';
        pills.appendChild(s);
      }
      if (d.trustRequired) {
        const s = document.createElement('span');
        s.className = 'method-tag tag-amber';
        s.textContent = 'Tap "Trust" on iPhone';
        pills.appendChild(s);
      }

      const actions = document.createElement('div');
      actions.className = 'device-actions';
      if (d.hasSquiddyRemote) {
        if (hasPro) {
          actions.appendChild(makeBtn('⚡ Direct USB Control', 'btn btn-green btn-sm', () => launchUsbTurbo(d)));
        } else {
          actions.appendChild(makeBtn('🔒 Pro · USB Control', 'btn btn-amber btn-sm', () => setActiveTab('upgrade')));
        }
      }
      if (d.compat.compatible) {
        actions.appendChild(
          makeBtn('1-Click Jailbreak', 'btn btn-primary btn-sm', () => {
            if (d.compat.squiddyEdition) squiddyEdition = d.compat.squiddyEdition;
            setActiveTab('jailbreak');
            selectMethod(d.compat.route);
          })
        );
      }
      actions.appendChild(
        makeBtn('Install Squiddy QR', 'btn btn-ghost btn-sm', () => {
          if (d.compat.squiddyEdition) squiddyEdition = d.compat.squiddyEdition;
          setActiveTab('jailbreak');
          selectMethod('install-squiddy');
        })
      );

      card.append(head, meta, pills, actions);
      box.appendChild(card);
    }
  }

  function extractToken(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    try {
      const u = new URL(val);
      const t = u.searchParams.get('token');
      if (t) return t.trim();
    } catch {}
    return val;
  }

  async function openModal(show) {
    $('token-modal').hidden = !show;
    await api.setModalOpen(show);
  }

  async function launchUsbTurbo(device) {
    if (!auth.workspaceHasPro) {
      setActiveTab('upgrade');
      return;
    }
    if (device.savedToken) {
      const res = await api.openUsbTurbo(device.udid, device.savedToken);
      if (res && res.ok) {
        activeUsbUdid = device.udid;
        setActiveTab('usb-studio');
        return;
      }
    }
    modalTargetUdid = device.udid;
    $('token-input').value = device.savedToken || '';
    $('token-error').hidden = true;
    await openModal(true);
    $('token-input').focus();
  }

  // ---- Windows Boot USB Helpers ----
  async function refreshWindowsUsbDrives() {
    const sel = $('win-usb-select');
    const status = $('win-usb-status');
    const btnFlash = $('btn-win-usb-flash');
    sel.replaceChildren();

    const res = await api.listUsbDrives();
    if (!res.supported) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Windows-only feature (you are on macOS — use Visual palera1n!)';
      sel.appendChild(opt);
      btnFlash.disabled = true;
      status.textContent = res.note || '';
      return;
    }

    if (!res.drives.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No removable USB flash drive detected — plug one in & click Refresh';
      sel.appendChild(opt);
      btnFlash.disabled = true;
      status.textContent = 'Plug in any 1 GB+ USB stick (all data on that USB stick will be erased).';
      return;
    }

    lastWinUsbDrives = res.drives || [];
    for (const d of lastWinUsbDrives) {
      const opt = document.createElement('option');
      opt.value = String(d.diskNumber);
      const letterPart = d.letters ? ` (${d.letters})` : '';
      const largeWarn = d.isLargeExternal ? ' [LARGE EXTERNAL DRIVE]' : '';
      opt.textContent = `Disk ${d.diskNumber}: ${d.friendlyName} — ${d.sizeGB} GB${letterPart}${largeWarn}`;
      sel.appendChild(opt);
    }
    btnFlash.disabled = false;
    status.textContent = 'Ready! Click the purple button to create your Squiddy Jailbreak USB.';
  }

  function setDopamineMode(useTroll) {
    dopamineUseTrollStore = useTroll;
    $('dop-mode-troll').classList.toggle('active', useTroll);
    $('dop-mode-direct').classList.toggle('active', !useTroll);
  }

  function applyPalerainState(st) {
    if (!st) return;
    if (typeof st.progress === 'number') $('palerain-progress').style.width = `${st.progress}%`;
    if (st.headline) $('palerain-headline').textContent = st.headline;
    if (st.instruction) $('palerain-instruction').textContent = st.instruction;

    const btns = Array.isArray(st.buttons) ? st.buttons : [];
    $('dfu-btn-side').classList.toggle('lit', btns.includes('side'));
    $('dfu-btn-vol').classList.toggle('lit', btns.includes('vol_down'));

    if (typeof st.countdown === 'number' && st.countdown > 0) {
      $('dfu-countdown').textContent = String(st.countdown);
    } else if (['dfu_entered', 'exploiting', 'pongo', 'booting'].includes(st.stage)) {
      $('dfu-countdown').textContent = '⚡';
    } else {
      $('dfu-countdown').textContent = '•';
    }

    $('btn-palerain-enter').hidden = !st.canSendEnter;
    $('btn-palerain-next-squiddy').hidden = st.stage !== 'booting';
  }

  async function startPalerainRun(opts = {}) {
    $('palerain-log').textContent = '';
    $('btn-palerain-start').disabled = true;
    $('btn-palerain-cancel').hidden = false;
    $('btn-palerain-next-squiddy').hidden = true;
    try {
      await api.startPalerain(opts);
    } catch (err) {
      $('palerain-headline').textContent = 'Could not start palera1n';
      $('palerain-instruction').textContent = err.message || String(err);
      $('btn-palerain-start').disabled = false;
      $('btn-palerain-cancel').hidden = true;
    }
  }

  // ---- Wire Auth Gate Events ----
  $('auth-tab-owner').addEventListener('click', () => setAuthMode('owner'));
  $('auth-tab-va').addEventListener('click', () => setAuthMode('va'));
  $('auth-va-email')?.addEventListener('input', () => {
    if ($('auth-va-setup-box') && !$('auth-va-setup-box').hidden) resetVaSetupUi();
  });
  $('auth-va-code')?.addEventListener('input', () => {
    if ($('auth-va-setup-box') && !$('auth-va-setup-box').hidden) resetVaSetupUi();
  });
  $('btn-auth-buy').addEventListener('click', () => api.openExternal('https://sctweaks.com/#pricing'));
  $('btn-auth-support').addEventListener('click', () => api.openExternal('https://t.me/sctweaksinfo'));

  $('auth-owner-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('auth-error').hidden = true;
    const btn = $('btn-auth-owner');
    btn.disabled = true;
    btn.textContent = 'Verifying Squiddy Key...';
    const res = await api.loginOwner($('auth-key-input').value.trim());
    btn.disabled = false;
    btn.textContent = '⚡ Activate Squiddy Desktop';
    if (res && res.ok) {
      $('auth-key-input').value = '';
      applyAuthUi(res.auth);
      api.listDevices();
    } else {
      $('auth-error').textContent = res?.error || 'Could not activate key.';
      $('auth-error').hidden = false;
    }
  });

  $('auth-va-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('auth-error').hidden = true;
    const setupBox = $('auth-va-setup-box');
    const settingPassword = setupBox && !setupBox.hidden;
    const newPassword = settingPassword ? $('auth-va-new-pw').value : '';
    const confirmPassword = settingPassword ? $('auth-va-confirm-pw').value : '';
    if (settingPassword) {
      if (newPassword.length < 8) {
        $('auth-error').textContent = 'Choose a password with at least 8 characters.';
        $('auth-error').hidden = false;
        return;
      }
      if (newPassword !== confirmPassword) {
        $('auth-error').textContent = 'Passwords do not match.';
        $('auth-error').hidden = false;
        return;
      }
    }

    const btn = $('btn-auth-va');
    btn.disabled = true;
    btn.textContent = settingPassword ? 'Saving Password...' : 'Signing in...';
    const res = await api.loginVa({
      email: $('auth-va-email').value.trim(),
      password: $('auth-va-code').value,
      newPassword: settingPassword ? newPassword : '',
      promptPasswordSetup: !settingPassword,
    });
    btn.disabled = false;

    if (res && res.needsPasswordSetup) {
      if (setupBox) setupBox.hidden = false;
      $('auth-va-cred-label').textContent = 'Invite Code (Verified ✓)';
      btn.textContent = 'Save Password & Sign In';
      $('auth-va-new-pw')?.focus();
      return;
    }

    if (res && res.ok) {
      $('auth-va-code').value = '';
      resetVaSetupUi();
      applyAuthUi(res.auth);
      api.listDevices();
    } else {
      btn.textContent = settingPassword ? 'Save Password & Sign In' : 'Sign in as VA';
      $('auth-error').textContent = res?.error || 'Invalid VA email or password.';
      $('auth-error').hidden = false;
    }
  });

  // ---- Wire Account & Upgrade Events ----
  $('btn-sidebar-upgrade').addEventListener('click', () => setActiveTab('upgrade'));
  $('btn-acct-refresh').addEventListener('click', async () => {
    const st = await api.getAuthStatus();
    applyAuthUi(st);
    api.listDevices();
  });
  $('btn-acct-logout').addEventListener('click', async () => {
    await api.logout();
    applyAuthUi({ authenticated: false });
  });

  async function handleUpgradeClick(method) {
    const months = Number($('pro-months-select').value || 1);
    const status = $('pro-upgrade-status');
    const bStripe = $('btn-upgrade-stripe');
    const bCrypto = $('btn-upgrade-crypto');
    if (bStripe) bStripe.disabled = true;
    if (bCrypto) bCrypto.disabled = true;
    status.textContent = method === 'stripe' ? 'Opening secure Stripe Checkout...' : 'Opening Crypto Checkout...';
    try {
      const res = await api.startProUpgrade({ method, months });
      if (res && res.ok) {
        status.textContent = 'Checkout opened in your browser! Complete payment and Pro will unlock here automatically (or click Unlock Pro).';
        startProPolling();
      } else {
        status.textContent = `Error: ${res?.error || 'Checkout unavailable.'}`;
      }
    } catch (err) {
      status.textContent = `Error: ${err?.message || 'Checkout unavailable.'}`;
    } finally {
      if (bStripe) bStripe.disabled = false;
      if (bCrypto) bCrypto.disabled = false;
    }
  }

  $('btn-upgrade-stripe').addEventListener('click', () => handleUpgradeClick('stripe'));
  $('btn-upgrade-crypto').addEventListener('click', () => handleUpgradeClick('crypto'));
  $('btn-upgrade-recheck').addEventListener('click', async () => {
    $('pro-upgrade-status').textContent = 'Checking live Squiddy Pro status...';
    const st = await api.getAuthStatus();
    applyAuthUi(st);
    if (st && st.workspaceHasPro) {
      $('pro-upgrade-status').textContent = 'Squiddy Pro is now unlocked!';
      setActiveTab('dashboard');
    } else {
      $('pro-upgrade-status').textContent = 'Still showing Standard — if you just paid, wait 5 seconds and click again.';
    }
  });

  // ---- Wire Main App Events ----
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  document.querySelectorAll('.method-card').forEach((card) => {
    card.addEventListener('click', () => selectMethod(card.dataset.method, { userAction: true }));
  });

  $('btn-refresh-usb').addEventListener('click', () => api.listDevices());
  $('btn-devices-rescan').addEventListener('click', () => api.listDevices());
  $('btn-wv-back').addEventListener('click', () => api.webviewAction('back', 'dashboard'));
  $('btn-wv-reload').addEventListener('click', () => api.webviewAction('reload', 'dashboard'));
  $('btn-wv-home').addEventListener('click', () => api.webviewAction('home', 'dashboard'));
  $('btn-wv-ext').addEventListener('click', () => api.webviewAction('open-external', 'dashboard'));
  $('btn-usb-reload').addEventListener('click', () => api.webviewAction('reload', 'usb-studio'));
  $('btn-usb-exit').addEventListener('click', () => setActiveTab('devices'));
  $('btn-support-tg').addEventListener('click', () => api.openExternal('https://t.me/sctweaksinfo'));

  $('btn-install-apple-driver').addEventListener('click', () => {
    const url = appInfo?.appleDriver?.msStoreUrl || 'https://www.apple.com/itunes/download/win64';
    api.openExternal(url);
  });

  $('btn-palerain-start').addEventListener('click', () => startPalerainRun());
  $('btn-palerain-safemode').addEventListener('click', () => startPalerainRun({ safeMode: true }));
  $('btn-palerain-revert').addEventListener('click', () => {
    if (window.confirm('Remove palera1n jailbreak from this iPhone? Your iOS data stays intact, but tweaks/Sileo are removed.')) {
      startPalerainRun({ forceRevert: true });
    }
  });

  $('btn-palerain-enter').addEventListener('click', async () => {
    $('btn-palerain-enter').hidden = true;
    await api.sendPalerainEnter();
  });

  $('btn-palerain-cancel').addEventListener('click', async () => {
    await api.cancelPalerain();
    $('btn-palerain-start').disabled = false;
    $('btn-palerain-cancel').hidden = true;
    $('btn-palerain-enter').hidden = true;
    $('dfu-btn-side').classList.remove('lit');
    $('dfu-btn-vol').classList.remove('lit');
    $('palerain-headline').textContent = 'Cancelled — Ready whenever you are';
  });

  $('btn-palerain-next-squiddy').addEventListener('click', () => {
    squiddyEdition = 'palerain';
    selectMethod('install-squiddy');
  });

  $('btn-usb-drives-refresh').addEventListener('click', refreshWindowsUsbDrives);
  $('btn-win-usb-flash').addEventListener('click', async () => {
    const diskNumber = $('win-usb-select').value;
    if (diskNumber === '') return;
    const drive = lastWinUsbDrives.find((d) => String(d.diskNumber) === String(diskNumber));
    const driveDesc = drive
      ? `Disk ${drive.diskNumber}: ${drive.friendlyName} (${drive.sizeGB} GB${drive.letters ? ` · ${drive.letters}` : ''})`
      : `Disk ${diskNumber}`;
    const extraWarn = drive?.isLargeExternal
      ? '\n\n⚠️ WARNING: This is a LARGE external drive (>128 GB)! Double-check that it does NOT hold personal backups.'
      : '';
    if (!window.confirm(`ALL DATA on ${driveDesc} will be permanently erased to create the Squiddy Jailbreak Boot USB.${extraWarn}\n\nContinue?`)) {
      return;
    }
    $('btn-win-usb-flash').disabled = true;
    $('win-usb-progress-wrap').hidden = false;
    $('win-usb-progress').style.width = '5%';
    $('win-usb-status').textContent = 'Starting...';
    try {
      await api.flashWindowsUsb(Number(diskNumber));
      $('btn-win-usb-reboot').hidden = false;
    } catch (err) {
      $('win-usb-status').textContent = `Error: ${err.message || err}`;
    } finally {
      $('btn-win-usb-flash').disabled = false;
    }
  });

  $('btn-win-usb-reboot').addEventListener('click', async () => {
    const res = await api.rebootToBootMenu();
    $('win-usb-status').textContent = res.ok ? res.message : res.error;
  });

  $('dop-mode-troll').addEventListener('click', () => setDopamineMode(true));
  $('dop-mode-direct').addEventListener('click', () => setDopamineMode(false));

  $('btn-dopamine-start').addEventListener('click', async () => {
    $('btn-dopamine-start').disabled = true;
    $('dopamine-progress-wrap').hidden = false;
    $('dopamine-progress').style.width = '5%';
    $('dopamine-status').textContent = 'Preparing Dopamine sideload package...';
    try {
      const res = await api.startDopamine({ useTrollStore: dopamineUseTrollStore });
      lastDopamineIpaPath = res.ipaPath || '';
      $('btn-dopamine-reveal').hidden = !lastDopamineIpaPath;
      $('dopamine-status').textContent = `Impactor is open! Select ${res.ipaName} and click Install.`;
    } catch (err) {
      $('dopamine-status').textContent = `Error: ${err.message || err}`;
    } finally {
      $('btn-dopamine-start').disabled = false;
    }
  });

  $('btn-dopamine-reveal').addEventListener('click', () => {
    if (lastDopamineIpaPath) api.revealPath(lastDopamineIpaPath);
  });

  $('btn-dopamine-next-squiddy').addEventListener('click', () => {
    squiddyEdition = 'dopamine';
    selectMethod('install-squiddy');
  });

  $('sq-ed-palerain').addEventListener('click', () => { squiddyEdition = 'palerain'; updateSquiddyQr(); });
  $('sq-ed-dopamine').addEventListener('click', () => { squiddyEdition = 'dopamine'; updateSquiddyQr(); });
  $('btn-open-dashboard-after-jb').addEventListener('click', () => setActiveTab('dashboard'));
  $('btn-copy-jb-link').addEventListener('click', async () => {
    const url = `https://sctweaks.com/jb?edition=${encodeURIComponent(squiddyEdition)}`;
    try {
      await navigator.clipboard.writeText(url);
      $('btn-copy-jb-link').textContent = 'Copied ✓';
      setTimeout(() => { $('btn-copy-jb-link').textContent = 'Copy 1-Tap Setup Link'; }, 2200);
    } catch {}
  });

  // Token Modal buttons
  $('btn-token-cancel').addEventListener('click', () => openModal(false));
  $('btn-token-connect').addEventListener('click', async () => {
    const token = extractToken($('token-input').value);
    if (!token) {
      $('token-error').textContent = 'Paste your LAN/USB token or URL first.';
      $('token-error').hidden = false;
      return;
    }
    $('btn-token-connect').disabled = true;
    $('token-error').hidden = true;
    const res = await api.openUsbTurbo(modalTargetUdid, token);
    $('btn-token-connect').disabled = false;
    if (res && res.ok) {
      activeUsbUdid = modalTargetUdid;
      await openModal(false);
      setActiveTab('usb-studio');
    } else if (res && res.proRequired) {
      await openModal(false);
      setActiveTab('upgrade');
    } else {
      $('token-error').textContent = res?.error || 'Connection failed.';
      $('token-error').hidden = false;
    }
  });

  // ---- Live Main Process Subscriptions ----
  api.onAuthUpdated((nextAuth) => applyAuthUi(nextAuth));

  api.onDevicesUpdated((payload) => {
    devices = Array.isArray(payload?.devices) ? payload.devices : [];
    usbModes = Array.isArray(payload?.usbModes) ? payload.usbModes : [];
    // Dynamically hide Windows driver alert the moment usbmuxd responds!
    if (appInfo.isWin && payload?.muxService?.available) {
      $('win-driver-alert').hidden = true;
    }
    if (activeTab === 'usb-studio' && activeUsbUdid && !devices.some((d) => d.udid === activeUsbUdid)) {
      activeUsbUdid = '';
      setActiveTab('devices');
    }
    updateTopBar();
    updateHero();
    renderDevicesList();
  });

  api.onPalerainState(applyPalerainState);
  api.onPalerainLog((line) => {
    const el = $('palerain-log');
    el.textContent += `${line}\n`;
    el.scrollTop = el.scrollHeight;
  });
  api.onPalerainUsbModes((modes) => {
    const special = (modes || []).find((m) => m.mode === 'dfu' || m.mode === 'recovery' || m.mode === 'pongo');
    $('dfu-hw-mode').textContent = special ? special.label : 'Normal USB';
  });
  api.onPalerainExit((info) => {
    $('btn-palerain-start').disabled = false;
    $('btn-palerain-cancel').hidden = true;
    $('btn-palerain-enter').hidden = true;
    $('dfu-btn-side').classList.remove('lit');
    $('dfu-btn-vol').classList.remove('lit');
    if (info && info.success) {
      $('palerain-progress').style.width = '100%';
      $('palerain-headline').textContent = 'Jailbreak Complete! Wait ~20s for iPhone to boot.';
      $('palerain-instruction').textContent =
        'Open the palera1n app on your iPhone Home Screen, tap Install Sileo, then click "Next: Install Squiddy" below!';
      $('btn-palerain-next-squiddy').hidden = false;
    } else if (info) {
      $('palerain-headline').textContent = `palera1n stopped (exit ${info.code ?? '?'})`;
      $('palerain-instruction').textContent =
        'Did not finish — unplug & replug the USB cable (USB-A cable works best on iPhone X) and click Start again.';
    }
  });
  api.onPalerainError((msg) => {
    $('palerain-headline').textContent = 'Error starting palera1n';
    $('palerain-instruction').textContent = String(msg || 'Unknown error');
    $('btn-palerain-start').disabled = false;
    $('btn-palerain-cancel').hidden = true;
  });

  api.onUsbFlashProgress((p) => {
    $('win-usb-progress-wrap').hidden = false;
    $('win-usb-progress').style.width = `${p.percent || 0}%`;
    $('win-usb-status').textContent = p.message || '';
  });

  api.onDopamineProgress((p) => {
    $('dopamine-progress-wrap').hidden = false;
    $('dopamine-progress').style.width = `${p.percent || 0}%`;
    $('dopamine-status').textContent = p.message || '';
  });

  // ---- Init ----
  (async () => {
    appInfo = await api.getAppInfo();
    document.body.classList.add(appInfo.isWin ? 'os-win' : 'os-mac');
    const osLabel = appInfo.isMac ? 'macOS' : appInfo.isWin ? 'Windows' : appInfo.platform;
    $('app-meta').textContent = `v${appInfo.version} · ${osLabel} (${appInfo.arch})`;

    if (appInfo.isWin && appInfo.appleDriver && !appInfo.appleDriver.running) {
      $('win-driver-alert').hidden = false;
    }

    renderQrInto('qr-palen1x-guide', 'https://sctweaks.com/jb#palen1x-guide');
    renderQrInto('qr-dopamine-jb', 'https://sctweaks.com/jb?edition=dopamine');
    updateSquiddyQr();
    selectMethod(appInfo.isWin ? 'palerain-win-usb' : 'palerain-mac');

    $('auth-checking').hidden = false;
    const st = await api.getAuthStatus();
    applyAuthUi(st);

    if (st && st.authenticated) {
      const initial = await api.listDevices();
      devices = Array.isArray(initial?.devices) ? initial.devices : [];
      usbModes = Array.isArray(initial?.usbModes) ? initial.usbModes : [];
      updateTopBar();
      updateHero();
      renderDevicesList();
    }
  })();
})();
