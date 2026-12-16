(() => {
  'use strict';

  const state = {
    authenticated: false,
    role: 'owner',
    name: '',
    email: '',
    csrf: '',
    permissions: { control: false, switchContainer: false, rotateProxy: false, pushMedia: false },
    adminPreview: false,
    previewMode: null,
    workspaceHasPro: false,
    proPricePerPhone: 15,
    demoLastAction: 'Tap, swipe, or switch containers to test live view',
    phones: [],
    selectedPhoneId: null,
    mainMode: 'phone', // 'phone' | 'wall' | 'vas' | 'media' | 'mcp'
    phoneTab: 'containers', // 'containers' | 'gallery' | 'proxies' | 'control'
    kbLayout: (typeof window !== 'undefined' && window.localStorage && localStorage.getItem('sq_kb_layout') === 'qwertz') ? 'qwertz' : 'us',
    mcp: {
      loaded: false,
      configured: false,
      endpointUrl: `${window.location.origin}/api/mcp`,
      scope: 'full',
      maskedToken: '',
      createdAt: 0,
      lastUsedAt: 0,
      callCount: 0,
      revealedToken: '',
      clientTab: 'json',
    },
    wallCols: 'auto', // 'auto' | '2' | '3' | '4'
    wallOnlineOnly: false,
    wallFocusedId: null,
    shareModalPhoneId: null,
    shareLinks: [],
    lastShareCreated: null,
    filter: 'all',
    search: '',
    vas: [],
    lastInvite: null,
    media: {
      r2Enabled: false,
      maxUploadBytes: 4 * 1024 * 1024,
      folders: [],
      files: [],
      jobs: [],
      selectedFolderId: 'all',
      selectedFileIds: new Set(),
      pushMode: 'folder',
      loaded: false,
    },
    streaming: false,
    streamPaused: false,
    streamSeq: 0,
    streamTransport: 'http', // 'ws-h264' | 'ws-jpeg' | 'http'
    streamFpsSamples: [],
    streamRttMs: null,
    streamQuality: 'balanced',
    streamW: 360,
    streamH: 780,
    refreshTimer: null,
    mediaJobTimer: null,
  };

  const $ = id => document.getElementById(id);

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden') node[k] = Boolean(v);
      else node.setAttribute(k, String(v));
    }
    for (const c of (Array.isArray(children) ? children : [children])) {
      if (c === null || c === undefined) continue;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return node;
  }

  let toastTimer = null;
  function showToast(msg, kind = 'info') {
    const bar = $('toast-bar');
    bar.textContent = msg;
    bar.className = 'toast' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
    bar.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { bar.hidden = true; }, 3800);
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.json);
      delete options.json;
    }
    if (options.method && options.method !== 'GET' && state.csrf) {
      headers['X-CSRF-Token'] = state.csrf;
    }
    const res = await fetch(path, { credentials: 'same-origin', ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function selectedPhone() {
    if (!state.phones.length) return null;
    const hit = state.phones.find(p => p.licenseId === state.selectedPhoneId);
    if (hit) return hit;
    state.selectedPhoneId = state.phones[0].licenseId;
    return state.phones[0];
  }

  function isEditableElement(node) {
    if (!node || node === document.body || node === document.documentElement) return false;
    const tag = node.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return Boolean(node.isContentEditable);
  }

  function mapTextForKbLayout(str) {
    if (typeof str !== 'string' || !str || state.kbLayout !== 'qwertz') return str;
    return str.replace(/[yzYZ]/g, ch => {
      if (ch === 'y') return 'z';
      if (ch === 'z') return 'y';
      if (ch === 'Y') return 'Z';
      return 'Y';
    });
  }

  function canSendPhoneKeyboard() {
    if (!state.authenticated || state.mainMode !== 'phone' || !state.permissions.control) return false;
    const shareModal = $('share-modal');
    if (shareModal && !shareModal.hidden) return false;
    const addPhonePanel = $('add-phone-panel');
    if (addPhonePanel && !addPhonePanel.hidden) return false;
    const p = selectedPhone();
    if (!p) return false;
    return Boolean(p.proActive || state.previewMode === 'demo');
  }

  function updateKbStatusUI() {
    const bezel = $('phone-bezel');
    const pill = $('kb-focus-pill');
    const lbl = $('kb-status-label');
    const sw = $('kb-layout-switch');
    if (sw) {
      for (const b of sw.querySelectorAll('[data-kb-layout]')) {
        b.classList.toggle('is-active', b.getAttribute('data-kb-layout') === state.kbLayout);
      }
    }
    const ready = canSendPhoneKeyboard() && !isEditableElement(document.activeElement);
    if (bezel) bezel.classList.toggle('is-kb-focused', ready);
    if (pill) {
      pill.classList.toggle('is-live', ready);
      pill.disabled = !state.permissions.control;
    }
    if (lbl) {
      if (!state.permissions.control) {
        lbl.textContent = 'View-only mode';
      } else if (ready) {
        lbl.textContent = state.kbLayout === 'qwertz' ? 'PC Keyboard Live · QWERTZ' : 'PC Keyboard Live';
      } else {
        lbl.textContent = 'Click phone to type';
      }
    }
  }

  function blurAndFocusPhone(btn) {
    try { btn?.blur?.(); } catch { /* ignore */ }
    const canvas = $('phone-canvas');
    if (canvas && state.mainMode === 'phone') {
      try { canvas.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    updateKbStatusUI();
  }

  function applyAuthState(data) {
    state.authenticated = Boolean(data?.authenticated);
    if (!state.authenticated) {
      stopStream();
      stopWallStreams();
      clearInterval(state.refreshTimer);
      state.refreshTimer = null;
      $('auth-view').hidden = false;
      $('app-view').hidden = true;
      return;
    }
    state.role = data.role || 'owner';
    state.name = data.name || '';
    state.email = data.email || '';
    state.csrf = data.csrf || '';
    state.permissions = data.permissions || { control: false, switchContainer: false, rotateProxy: false, pushMedia: false };
    state.adminPreview = Boolean(data.adminPreview);
    state.previewMode = data.previewMode || null;
    state.workspaceHasPro = Boolean(data.workspaceHasPro);
    state.proPricePerPhone = Number(data.proPricePerPhone || 15);
    state.phones = Array.isArray(data.phones) ? data.phones : [];
    if (!state.phones.some(p => p.licenseId === state.selectedPhoneId)) {
      state.selectedPhoneId = state.phones[0]?.licenseId || null;
    }

    $('auth-view').hidden = true;
    $('app-view').hidden = false;
    $('role-badge').textContent = state.role === 'owner' ? 'Owner' : 'VA';
    $('user-label').textContent = state.role === 'owner' ? state.name : `${state.name} (${state.email})`;
    $('open-add-phone-btn').hidden = state.role !== 'owner';
    $('owner-nav-extra').hidden = state.role !== 'owner';
    const canGallery = state.role === 'owner' || Boolean(state.permissions.pushMedia);
    if ($('media-nav-box')) $('media-nav-box').hidden = !canGallery;
    if ($('view-tab-gallery')) $('view-tab-gallery').hidden = !canGallery;
    if (state.role !== 'owner' && (state.mainMode === 'vas' || state.mainMode === 'mcp')) state.mainMode = 'phone';
    if (!canGallery && state.mainMode === 'media') state.mainMode = 'phone';
    if (!canGallery && state.phoneTab === 'gallery') state.phoneTab = 'containers';

    const pvBar = $('admin-preview-bar');
    if (pvBar) {
      pvBar.hidden = !state.adminPreview;
      if (state.adminPreview) {
        $('preview-mode-label').textContent = state.previewMode === 'demo'
          ? 'Demo Fleet (Interactive)'
          : (state.previewMode === 'live' ? 'Live Connected iPhone(s)' : 'Real License');
        const isOwner = state.role === 'owner';
        const isVaFull = state.role === 'va' && Boolean(state.permissions.rotateProxy);
        const isVaRestr = state.role === 'va' && !isVaFull;
        $('pv-btn-owner').classList.toggle('is-active', isOwner);
        $('pv-btn-va-restricted').classList.toggle('is-active', isVaRestr);
        $('pv-btn-va-full').classList.toggle('is-active', isVaFull);
      }
    }

    renderAll();

    if (!state.refreshTimer && state.previewMode !== 'demo') {
      state.refreshTimer = setInterval(() => {
        if (!document.hidden && state.authenticated && !dragStart) refreshState(true);
      }, 6000);
    }
  }

  let lastSilentSig = '';
  function authStateSig(data) {
    try {
      return JSON.stringify({
        role: data?.role,
        name: data?.name,
        perms: data?.permissions,
        pv: data?.previewMode,
        phones: (data?.phones || []).map(p => ({
          id: p.licenseId, on: p.online, lbl: p.deviceLabel, v: p.squiddyVersion,
          q: p.quality, ac: p.activeContainer, lan: p.lanURL, d: p.daysLeft, g: p.inGrace,
          pro: p.proActive, ps: p.proState, pd: p.proDaysRemaining,
          c: (p.containers || []).map(c => `${c.cid}:${c.active ? 1 : 0}:${c.proxyID}:${c.shieldLevel}:${c.exitIP}:${c.name}`),
          pr: (p.proxies || []).map(x => `${x.id}:${x.online ? 1 : 0}:${x.exitIP}:${x.latencyMS}:${x.assignedCount}`),
        })),
      });
    } catch { return ''; }
  }

  async function refreshState(silent = false) {
    try {
      const data = await api('/api/client-auth');
      if (silent && data?.authenticated && state.authenticated) {
        if (data.csrf) state.csrf = data.csrf;
        const sig = authStateSig(data);
        if (sig && sig === lastSilentSig) {
          return;
        }
        lastSilentSig = sig;
      } else {
        lastSilentSig = authStateSig(data);
      }
      applyAuthState(data);
      if (state.role === 'owner' && state.mainMode === 'vas') {
        await loadVAs();
      }
      if (!silent) showToast('Synced with fleet', 'ok');
    } catch (err) {
      if (!silent) showToast(err.message, 'error');
    }
  }

  /* ---- Renderers ---- */

  function renderAll() {
    renderPhoneList();
    const isVAView = state.mainMode === 'vas' && state.role === 'owner';
    const isMcpView = state.mainMode === 'mcp' && state.role === 'owner';
    const isMediaView = state.mainMode === 'media';
    const isWallView = state.mainMode === 'wall';
    const isPhoneView = !isVAView && !isMcpView && !isMediaView && !isWallView;
    $('phone-workspace').hidden = !isPhoneView;
    $('va-workspace').hidden = !isVAView;
    if ($('mcp-workspace')) $('mcp-workspace').hidden = !isMcpView;
    if ($('media-workspace')) $('media-workspace').hidden = !isMediaView;
    if ($('wall-workspace')) $('wall-workspace').hidden = !isWallView;
    if ($('nav-studio-btn')) $('nav-studio-btn').classList.toggle('is-active', isPhoneView);
    $('nav-vas-btn').classList.toggle('is-active', isVAView);
    if ($('nav-mcp-btn')) $('nav-mcp-btn').classList.toggle('is-active', isMcpView);
    if ($('nav-media-btn')) $('nav-media-btn').classList.toggle('is-active', isMediaView);
    if ($('nav-wall-btn')) $('nav-wall-btn').classList.toggle('is-active', isWallView);

    if (isWallView) {
      stopStream();
      renderWallWorkspace();
      return;
    }
    stopWallStreams();

    if (isVAView) {
      stopStream();
      renderVACheckboxes();
      renderVAList();
      return;
    }
    if (isMcpView) {
      stopStream();
      renderMcpWorkspace();
      return;
    }
    if (isMediaView) {
      stopStream();
      renderMediaWorkspace();
      return;
    }

    renderPhoneHeader();
    $('view-tab-containers').classList.toggle('is-active', state.phoneTab === 'containers');
    if ($('view-tab-gallery')) $('view-tab-gallery').classList.toggle('is-active', state.phoneTab === 'gallery');
    $('view-tab-control').classList.toggle('is-active', state.phoneTab === 'control');
    $('view-tab-proxies').classList.toggle('is-active', state.phoneTab === 'proxies');
    $('panel-containers').hidden = state.phoneTab !== 'containers';
    if ($('panel-gallery')) $('panel-gallery').hidden = state.phoneTab !== 'gallery';
    $('panel-control').hidden = state.phoneTab !== 'control';
    $('panel-proxies').hidden = state.phoneTab !== 'proxies';

    renderContainers();
    renderQuickContainers();
    renderProxies();
    if (state.phoneTab === 'gallery') {
      renderStudioGallery();
      if (!state.media.loaded) loadMedia(true);
    }
    updateKbStatusUI();

    // Unified Studio: iPhone live screen stays active alongside Containers, Gallery, Proxies & Apps tabs!
    if (!state.streamPaused) {
      startStream();
    } else {
      stopStream();
    }
  }

  function renderPhoneList() {
    const box = $('phone-list');
    box.textContent = '';
    if (!state.phones.length) {
      box.appendChild(el('div', { class: 'empty-state', text: 'No iPhones assigned yet.' }));
      return;
    }
    const cur = selectedPhone();
    for (const p of state.phones) {
      const activeC = (p.containers || []).find(c => c.active);
      const item = el('button', {
        type: 'button',
        class: 'phone-item' + (state.mainMode === 'phone' && cur?.licenseId === p.licenseId ? ' is-selected' : ''),
        onclick: () => {
          const changed = state.selectedPhoneId !== p.licenseId;
          state.selectedPhoneId = p.licenseId;
          state.mainMode = 'phone';
          if (changed) {
            stopStream();
            state.streamSeq = 0;
            clearCanvas('Switching phone…');
          }
          renderAll();
        },
      }, [
        el('div', { class: 'phone-item-top' }, [
          el('div', { class: 'phone-item-name' }, [
            el('span', { class: 'status-dot' + (p.online ? ' is-online' : '') }),
            p.deviceLabel || p.model || 'iPhone',
          ]),
          el('span', { class: 'pill ' + (p.online ? 'pill-green' : 'pill-muted'), text: p.online ? 'Online' : 'Offline' }),
        ]),
        el('div', {
          class: 'phone-item-sub',
          text: `${p.proActive ? 'PRO · ' : 'Standard · '}${p.containers.length} containers · ${activeC ? 'Active: ' + activeC.name : p.maskedKey}`,
        }),
      ]);
      box.appendChild(item);
    }
  }

  function renderPhoneHeader() {
    const p = selectedPhone();
    if (!p) {
      $('phone-name').textContent = 'No iPhone assigned';
      $('phone-meta').textContent = '';
      $('offline-banner').hidden = true;
      return;
    }
    $('phone-dot').className = 'status-dot' + (p.online ? ' is-online' : '');
    $('phone-name').textContent = p.deviceLabel || p.model || 'iPhone';
    $('phone-version').textContent = p.squiddyVersion ? `Squiddy ${p.squiddyVersion}` : p.maskedKey;
    const parts = [p.model, p.iosVersion, `${p.containers.length} containers`, `${p.proxies.length} proxies`].filter(Boolean);
    $('phone-meta').textContent = parts.join(' · ');

    const planPill = $('phone-plan-pill');
    if (p.lifetime) {
      planPill.className = 'pill pill-green';
      planPill.textContent = 'Lifetime';
    } else if (p.inGrace) {
      planPill.className = 'pill pill-red';
      planPill.textContent = 'Grace period · Renew';
    } else if (p.daysLeft !== null && p.daysLeft !== undefined) {
      planPill.className = 'pill ' + (p.daysLeft <= 3 ? 'pill-amber' : 'pill-muted');
      planPill.textContent = `${p.daysLeft}d left`;
    } else {
      planPill.className = 'pill pill-muted';
      planPill.textContent = p.plan || 'Active';
    }

    const proPill = $('phone-pro-pill');
    if (proPill) {
      proPill.hidden = false;
      if (p.proActive) {
        proPill.className = 'pill pill-pro';
        proPill.textContent = p.proTrial
          ? 'PRO Preview'
          : p.proInGrace
            ? 'PRO Grace'
            : p.proDaysRemaining > 0
              ? `PRO · ${p.proDaysRemaining}d`
              : 'PRO';
      } else {
        proPill.className = 'pill pill-muted';
        proPill.textContent = 'Standard';
      }
    }

    const proBanner = $('pro-upgrade-banner');
    if (proBanner) {
      const locked = !p.proActive;
      proBanner.hidden = !locked;
      if (locked) {
        const priceTxt = `$${state.proPricePerPhone || 15}/mo`;
        const titleEl = $('pro-banner-title');
        const textEl = $('pro-banner-text');
        const ctaEl = $('pro-upgrade-cta');
        if (titleEl) titleEl.textContent = `Squiddy Pro Required (+${priceTxt} per iPhone)`;
        if (textEl) {
          textEl.textContent = state.role === 'owner'
            ? 'Upgrade this iPhone key to unlock 30–45 FPS PC Remote Control, Multi-Wall, Share Links, VA Team, Content Drive & Cloud Container Transfer. Your base iOS app stays 100% active on Standard.'
            : `This iPhone is currently on Squiddy Standard. Ask your workspace owner to enable Squiddy Pro (${priceTxt}) on this key.`;
        }
        if (ctaEl) ctaEl.hidden = state.role !== 'owner';
      }
    }

    const pairPill = $('phone-pair-pill');
    if (state.role === 'owner' && p.pairingCode) {
      pairPill.textContent = `Code: ${p.pairingCode}`;
      pairPill.hidden = false;
    } else {
      pairPill.hidden = true;
    }
    $('unlink-phone-btn').hidden = !(state.role === 'owner' && !p.isPrimary);
    const canShare = state.role === 'owner' && state.previewMode !== 'demo' && Boolean(p.proActive);
    if ($('open-share-btn')) $('open-share-btn').hidden = !canShare;
    if ($('control-share-btn')) $('control-share-btn').hidden = true;
    const qBox = $('quality-switch');
    if (qBox) {
      qBox.hidden = !state.permissions.control;
      if (p.quality && ['eco', 'speed', 'balanced', 'crisp'].includes(p.quality)) {
        state.streamQuality = p.quality;
      }
      for (const b of qBox.querySelectorAll('[data-quality]')) {
        b.classList.toggle('is-active', b.getAttribute('data-quality') === state.streamQuality);
      }
    }
    $('offline-banner').hidden = p.online;

    const lanBtn = $('lan-turbo-btn');
    if (lanBtn) {
      if (p.lanURL && p.online) {
        lanBtn.href = p.lanURL;
        lanBtn.hidden = false;
      } else {
        lanBtn.hidden = true;
      }
    }
  }

  const APP_LABELS = { instagram: 'IG', threads: 'Threads', facebook: 'FB', twitter: 'X', tiktok: 'TikTok', reddit: 'Reddit', browser: 'Browser' };

  function renderContainers() {
    const grid = $('container-grid');
    grid.textContent = '';
    const p = selectedPhone();
    if (!p) return;
    const q = state.search.trim().toLowerCase();
    const list = (p.containers || []).filter(c => {
      if (state.filter === 'active' && !c.active) return false;
      if (state.filter === 'noproxy' && c.proxyID) return false;
      if (['instagram', 'threads', 'facebook', 'twitter', 'tiktok', 'reddit', 'browser'].includes(state.filter)) {
        if (!(c.appKinds || []).includes(state.filter)) return false;
      }
      if (q) {
        const hay = `${c.name} ${c.cid} ${c.model} ${c.proxyName} ${c.exitIP} ${c.city} ${c.countryCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!list.length) {
      grid.appendChild(el('div', {
        class: 'empty-state',
        text: p.online ? 'No containers match this filter.' : 'Connect this iPhone to PC inside Squiddy to view and control containers.',
      }));
      return;
    }

    const canSwitch = state.permissions.switchContainer;
    for (const c of list) {
      const shieldClass = c.shieldLevel === 'green' ? 'pill-green' : c.shieldLevel === 'red' ? 'pill-red' : 'pill-amber';
      const proxyLine = c.proxyName
        ? `${c.proxyName}${c.proxyKind ? ' (' + c.proxyKind.toUpperCase() + ')' : ''}${c.exitIP ? ' · ' + c.exitIP : ''}${c.countryCode ? ' · ' + c.countryCode + (c.city ? ' ' + c.city : '') : ''}`
        : 'No Proxy Assigned (Direct)';

      const appLaunchBar = el('div', { class: 'c-apps-row' },
        Object.entries(APP_LABELS).map(([k, lbl]) => el('button', {
          type: 'button',
          class: 'app-launch-btn',
          disabled: !canSwitch || !p.online,
          title: `Open ${lbl} in ${c.name}`,
          text: lbl === 'TikTok' ? 'TT' : lbl === 'Reddit' ? 'RD' : lbl === 'Browser' ? 'Web' : lbl,
          onclick: () => sendCmd({ type: 'squiddy_launch', cid: c.cid, appKind: k }, `Opening ${lbl} in ${c.name}…`),
        }))
      );

      const proxySelect = el('select', { class: 'c-select', disabled: !canSwitch || !p.online }, [
        el('option', { value: '', text: c.proxyID ? 'Change proxy…' : 'Assign proxy…' }),
        el('option', { value: '__none__', text: 'Direct (No Proxy)' }),
        ...(p.proxies || []).map(pr => el('option', {
          value: pr.id,
          text: `${pr.name}${pr.countryCode ? ' · ' + pr.countryCode : ''}`,
          selected: pr.id === c.proxyID,
        })),
      ]);
      proxySelect.addEventListener('change', async () => {
        const val = proxySelect.value;
        if (!val) return;
        await sendCmd({ type: 'squiddy_assign_proxy', cid: c.cid, proxyId: val === '__none__' ? '' : val }, `Updating proxy for ${c.name}…`);
      });

      const card = el('article', { class: 'c-card' + (c.active ? ' is-active' : '') }, [
        el('div', { class: 'c-head' }, [
          el('div', {}, [
            el('div', { class: 'c-name', text: c.name }),
            el('div', { class: 'c-sub', text: `#${c.cid} · ${c.model || 'Virtual'}${c.ios ? ' · iOS ' + c.ios : ''} · ${c.lang}` }),
          ]),
          el('span', { class: 'pill ' + shieldClass, text: c.active ? 'ACTIVE' : (c.shieldLevel || 'check').toUpperCase() }),
        ]),
        el('div', { class: 'c-proxy' }, [el('span', { text: proxyLine })]),
        appLaunchBar,
        el('div', { class: 'c-actions' }, [
          el('button', {
            type: 'button',
            class: 'btn btn-xs ' + (c.active ? 'btn-secondary' : 'btn-primary'),
            disabled: !canSwitch || !p.online || c.active,
            text: c.active ? 'Active' : 'Activate',
            onclick: () => sendCmd({ type: 'squiddy_activate', cid: c.cid }, `Activating ${c.name}…`),
          }),
          proxySelect,
        ]),
      ]);
      grid.appendChild(card);
    }
  }

  function renderQuickContainers() {
    const box = $('quick-containers');
    box.textContent = '';
    const p = selectedPhone();
    if (!p || !(p.containers || []).length) {
      box.appendChild(el('div', { class: 'tiny-muted', text: 'No containers synced yet.' }));
      return;
    }
    const canSwitch = state.permissions.switchContainer && p.online;
    for (const c of p.containers.slice(0, 30)) {
      box.appendChild(el('div', { class: 'quick-row' + (c.active ? ' is-active' : '') }, [
        el('div', {}, [
          el('div', { text: c.name }),
          el('div', { class: 'tiny-muted', text: c.proxyName || 'Direct' }),
        ]),
        el('button', {
          type: 'button',
          class: 'btn btn-xs ' + (c.active ? 'btn-secondary' : 'btn-primary'),
          disabled: !canSwitch || c.active,
          text: c.active ? 'Active' : 'Switch',
          onclick: () => sendCmd({ type: 'squiddy_activate', cid: c.cid }, `Switching to ${c.name}…`),
        }),
      ]));
    }
  }

  function renderProxies() {
    const box = $('proxy-list');
    box.textContent = '';
    const p = selectedPhone();
    if (!p || !(p.proxies || []).length) {
      box.appendChild(el('div', { class: 'empty-state', text: 'No proxies configured on this iPhone yet.' }));
      return;
    }
    const canRotate = state.permissions.rotateProxy && p.online;
    for (const pr of p.proxies) {
      const statusClass = !pr.tested ? 'pill-muted' : pr.online ? 'pill-green' : 'pill-red';
      const statusText = !pr.tested ? 'Untested' : pr.online ? `Online · ${pr.latencyMS}ms` : 'Offline';
      const geo = [pr.countryCode, pr.city].filter(Boolean).join(' ');
      box.appendChild(el('div', { class: 'proxy-card' }, [
        el('div', { class: 'c-head' }, [
          el('div', {}, [
            el('div', { class: 'c-name', text: pr.name }),
            el('div', { class: 'c-sub', text: `${pr.kind.toUpperCase()} · ${pr.proto.toUpperCase()} · ${pr.host}:${pr.port}` }),
          ]),
          el('span', { class: 'pill ' + statusClass, text: statusText }),
        ]),
        el('div', {
          class: 'tiny-muted',
          text: `${pr.exitIP ? 'Exit IP: ' + pr.exitIP : 'IP not checked yet'}${geo ? ' · ' + geo : ''} · Assigned to ${pr.assignedCount} container(s)`,
        }),
        el('div', { class: 'row-gap' }, [
          el('button', {
            type: 'button',
            class: 'btn btn-xs btn-secondary',
            disabled: !canRotate,
            text: 'Check Speed & IP',
            onclick: () => sendCmd({ type: 'squiddy_test_proxy', proxyId: pr.id }, `Checking ${pr.name}…`),
          }),
          pr.hasRotationURL ? el('button', {
            type: 'button',
            class: 'btn btn-xs btn-primary',
            disabled: !canRotate,
            text: 'Rotate IP',
            onclick: () => sendCmd({ type: 'squiddy_rotate_proxy', proxyId: pr.id }, `Rotating ${pr.name}…`),
          }) : null,
        ]),
      ]));
    }
  }

  /* ---- Remote command dispatch ---- */

  async function sendCmd(cmd, toastMsg) {
    const p = selectedPhone();
    if (!p) return;
    if (state.previewMode !== 'demo' && relayWs && relayWs.readyState === WebSocket.OPEN && relayWsPhoneId === p.licenseId) {
      try {
        relayWs.send(JSON.stringify({ type: 'cmd', cmd }));
        if (toastMsg) showToast(toastMsg, 'ok');
        return;
      } catch { /* fall through to HTTP */ }
    }
    try {
      const res = await api('/api/remote-cmd', {
        method: 'POST',
        json: { licenseId: p.licenseId, cmd },
      });
      if (res && res.previewDemo) {
        if (cmd.type === 'squiddy_activate' || cmd.type === 'squiddy_launch') {
          for (const c of (p.containers || [])) c.active = (c.cid === cmd.cid);
          p.activeContainer = cmd.cid || p.activeContainer;
          state.demoLastAction = cmd.type === 'squiddy_launch'
            ? `Opened ${APP_LABELS[cmd.appKind] || cmd.appKind} on Container #${cmd.cid}`
            : `Activated Container #${cmd.cid}`;
          renderAll();
        } else {
          state.demoLastAction = cmd.type === 'tap'
            ? `Tap at (${Math.round(cmd.x * 100)}%, ${Math.round(cmd.y * 100)}%)`
            : cmd.type === 'swipe'
              ? `Swipe ${Math.round(cmd.y1 * 100)}% → ${Math.round(cmd.y2 * 100)}%`
              : cmd.type === 'button'
                ? `Hardware button: ${cmd.button}`
                : cmd.type === 'text'
                  ? `Typed: "${cmd.text.slice(0, 24)}"`
                  : `Command: ${cmd.type}`;
          drawDemoScreen();
        }
      }
      if (toastMsg) showToast(toastMsg, 'ok');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  /* ---- Zero-lag WebCodecs H.264 Edge WebSocket + HTTP JPEG Fallback Streamer ---- */

  let streamAbort = null;
  let streamLoopActive = false;
  let latestBlob = null;
  let decoding = false;
  let relayWs = null;
  let relayWsPhoneId = null;
  let h264Decoder = null;
  let h264DecoderConfigKey = '';
  let h264AwaitingKey = true;
  let h264LastTsUs = 0;
  let h264LastIdrReqAt = 0;
  let h264PendingFrame = null;
  let h264RafId = 0;
  let cachedPhoneCtx = null;

  function getPhoneCtx() {
    const canvas = $('phone-canvas');
    if (!canvas) return null;
    if (!cachedPhoneCtx || cachedPhoneCtx.canvas !== canvas) {
      cachedPhoneCtx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
    }
    return cachedPhoneCtx;
  }

  function parseAnnexBNalus(bytes) {
    const nalus = [];
    if (!(bytes instanceof Uint8Array) || bytes.length < 4) return nalus;
    let i = 0;
    const len = bytes.length;
    const findStart = pos => {
      for (let p = pos; p <= len - 3; p++) {
        if (bytes[p] === 0 && bytes[p + 1] === 0) {
          if (bytes[p + 2] === 1) return { idx: p, scLen: 3 };
          if (p <= len - 4 && bytes[p + 2] === 0 && bytes[p + 3] === 1) return { idx: p, scLen: 4 };
        }
      }
      return null;
    };
    let cur = findStart(0);
    while (cur) {
      const start = cur.idx + cur.scLen;
      const next = findStart(start);
      const end = next ? next.idx : len;
      if (end > start) nalus.push(bytes.subarray(start, end));
      cur = next;
    }
    return nalus;
  }

  function buildAvcCFromAnnexB(bytes) {
    const nalus = parseAnnexBNalus(bytes);
    let sps = null;
    let pps = null;
    const sliceNalus = [];
    for (const n of nalus) {
      const t = n[0] & 0x1f;
      if (t === 7) sps = n;
      else if (t === 8) pps = n;
      else if (t !== 9) sliceNalus.push(n);
    }
    let avcC = null;
    let codec = 'avc1.4D401F';
    let configKey = '';
    if (sps && sps.length >= 4 && pps && pps.length >= 1) {
      const hex = v => v.toString(16).toUpperCase().padStart(2, '0');
      codec = `avc1.${hex(sps[1])}${hex(sps[2])}${hex(sps[3])}`;
      avcC = new Uint8Array(11 + sps.length + pps.length);
      avcC[0] = 1;
      avcC[1] = sps[1];
      avcC[2] = sps[2];
      avcC[3] = sps[3];
      avcC[4] = 0xff;
      avcC[5] = 0xe1;
      avcC[6] = (sps.length >> 8) & 0xff;
      avcC[7] = sps.length & 0xff;
      avcC.set(sps, 8);
      let off = 8 + sps.length;
      avcC[off++] = 1;
      avcC[off++] = (pps.length >> 8) & 0xff;
      avcC[off++] = pps.length & 0xff;
      avcC.set(pps, off);
      const toHex = u8 => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('');
      configKey = `${codec}:${toHex(sps)}:${toHex(pps)}`;
    }
    let totalAvcc = 0;
    for (const n of sliceNalus) totalAvcc += 4 + n.length;
    let avccPayload = null;
    if (totalAvcc > 0) {
      avccPayload = new Uint8Array(totalAvcc);
      const dv = new DataView(avccPayload.buffer);
      let off = 0;
      for (const n of sliceNalus) {
        dv.setUint32(off, n.length, false);
        avccPayload.set(n, off + 4);
        off += 4 + n.length;
      }
    }
    return { codec, avcC, configKey, avccPayload };
  }

  const browserLacksWebCodecs = (typeof window.VideoDecoder !== 'function' || typeof window.EncodedVideoChunk !== 'function');
  let h264DecodeErrors = 0;
  let mainConnFallbackToJpeg = browserLacksWebCodecs;
  let mainJpegFallbackSentWs = null;

  function sendThrottledIdr(ws, trackerRef, force = false) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - trackerRef.at < 1200) return;
    trackerRef.at = now;
    try { ws.send(JSON.stringify({ type: 'request_idr' })); } catch { /* ignore */ }
  }

  const mainIdrTracker = { at: 0 };

  function requestEdgeJpegFallback(ws) {
    mainConnFallbackToJpeg = true;
    closeH264Decoder();
    if (ws && ws.readyState === WebSocket.OPEN && mainJpegFallbackSentWs !== ws) {
      mainJpegFallbackSentWs = ws;
      try { ws.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_codec', codec: 'jpeg' } })); } catch { /* ignore */ }
    }
  }

  function flushPendingH264Frame() {
    h264RafId = 0;
    const frame = h264PendingFrame;
    h264PendingFrame = null;
    if (!frame) return;
    try {
      const canvas = $('phone-canvas');
      if (canvas && frame.displayWidth > 0 && frame.displayHeight > 0) {
        if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
          canvas.width = frame.displayWidth;
          canvas.height = frame.displayHeight;
          state.streamW = frame.displayWidth;
          state.streamH = frame.displayHeight;
        }
        const ctx = getPhoneCtx();
        if (ctx) ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
        $('canvas-overlay').hidden = true;
        recordFrameMetrics(frame.displayWidth, frame.displayHeight);
      }
    } finally {
      try { frame.close(); } catch { /* ignore */ }
    }
  }

  function closeH264Decoder() {
    if (h264RafId) {
      cancelAnimationFrame(h264RafId);
      h264RafId = 0;
    }
    if (h264PendingFrame) {
      try { h264PendingFrame.close(); } catch { /* ignore */ }
      h264PendingFrame = null;
    }
    if (h264Decoder) {
      try { h264Decoder.close(); } catch { /* ignore */ }
      h264Decoder = null;
    }
    h264DecoderConfigKey = '';
    h264AwaitingKey = true;
  }

  function ensureH264Decoder(codecStr, avcC, configKey) {
    if (mainConnFallbackToJpeg || browserLacksWebCodecs) return null;
    if (h264Decoder && h264Decoder.state === 'configured' && (!configKey || h264DecoderConfigKey === configKey)) {
      return h264Decoder;
    }
    if (!avcC || !configKey) return null;
    closeH264Decoder();
    try {
      h264Decoder = new window.VideoDecoder({
        output(frame) {
          h264DecodeErrors = 0;
          if (h264PendingFrame) {
            try { h264PendingFrame.close(); } catch { /* ignore */ }
          }
          h264PendingFrame = frame;
          if (!h264RafId) h264RafId = requestAnimationFrame(flushPendingH264Frame);
        },
        error() {
          closeH264Decoder();
          h264DecodeErrors++;
          if (h264DecodeErrors >= 6) {
            requestEdgeJpegFallback(relayWs);
            return;
          }
          sendThrottledIdr(relayWs, mainIdrTracker, false);
        },
      });
      const chosen = codecStr || 'avc1.4D401F';
      h264Decoder.configure({
        codec: chosen,
        description: avcC,
        optimizeForLatency: true,
        hardwareAcceleration: 'prefer-hardware',
      });
      h264DecoderConfigKey = configKey;
      h264AwaitingKey = true;
      return h264Decoder;
    } catch {
      closeH264Decoder();
      h264DecodeErrors++;
      if (h264DecodeErrors >= 6) requestEdgeJpegFallback(relayWs);
      return null;
    }
  }

  function handleSQV1Frame(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 17) return;
    const dv = new DataView(buffer);
    if (dv.getUint32(0, false) !== 0x53515631) return; // 'SQV1'
    const codec = dv.getUint8(4);
    const flags = dv.getUint8(5);
    const w = dv.getUint16(6, false);
    const h = dv.getUint16(8, false);
    const seq = dv.getUint32(12, false);
    const payload = new Uint8Array(buffer, 16);
    if (seq > 0) state.streamSeq = seq;

    if (codec === 1) {
      if (mainConnFallbackToJpeg) {
        requestEdgeJpegFallback(relayWs);
        return;
      }
      const isKey = (flags & 1) !== 0;
      state.streamTransport = 'ws-h264';
      const parsed = buildAvcCFromAnnexB(payload);
      if (!parsed.avccPayload) return;
      if (isKey) {
        const dec = ensureH264Decoder(parsed.codec, parsed.avcC, parsed.configKey);
        if (!dec) return;
      } else if (!h264Decoder || h264Decoder.state !== 'configured' || h264AwaitingKey) {
        sendThrottledIdr(relayWs, mainIdrTracker, false);
        return;
      }
      const dec = h264Decoder;
      if (!dec || dec.state !== 'configured') return;
      if (dec.decodeQueueSize > 6 && !isKey) {
        h264AwaitingKey = true;
        sendThrottledIdr(relayWs, mainIdrTracker, false);
        return;
      }
      try {
        h264AwaitingKey = false;
        let tsUs = Math.round(performance.now() * 1000);
        if (tsUs <= h264LastTsUs) tsUs = h264LastTsUs + 1000;
        h264LastTsUs = tsUs;
        dec.decode(new window.EncodedVideoChunk({
          type: isKey ? 'key' : 'delta',
          timestamp: tsUs,
          data: parsed.avccPayload,
        }));
      } catch {
        closeH264Decoder();
        h264DecodeErrors++;
        if (h264DecodeErrors >= 6) {
          requestEdgeJpegFallback(relayWs);
          return;
        }
        sendThrottledIdr(relayWs, mainIdrTracker, false);
      }
      return;
    }

    if (codec === 2) {
      state.streamTransport = 'ws-jpeg';
      latestBlob = new Blob([payload], { type: 'image/jpeg' });
      renderNextFrame();
      recordFrameMetrics(w, h);
    }
  }

  let lastMainFrameRenderedAt = 0;

  function markPhoneLiveOnline(phoneId) {
    if (!phoneId) return;
    const p = state.phones.find(x => x.licenseId === phoneId);
    if (p && !p.online) {
      p.online = true;
      if (state.selectedPhoneId === phoneId) {
        $('phone-dot').className = 'status-dot is-online';
        $('offline-banner').hidden = true;
      }
      renderPhoneList();
    } else if (state.selectedPhoneId === phoneId && $('offline-banner') && !$('offline-banner').hidden) {
      $('phone-dot').className = 'status-dot is-online';
      $('offline-banner').hidden = true;
    }
  }

  async function tryEdgeWebSocketStream(phoneId) {
    try {
      const cfg = await api(`/api/remote-relay-token?licenseId=${encodeURIComponent(phoneId)}`);
      if (!streamLoopActive || !cfg?.configured || !cfg.wsUrl) return false;
      return await new Promise(resolve => {
        let settled = false;
        let everOpened = false;
        let openedAt = 0;
        let lastPhonePongAt = 0;
        let phoneOnlineOnEdge = false;
        let stallStep = 0;
        const finish = ok => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const ws = new WebSocket(cfg.wsUrl);
        ws.binaryType = 'arraybuffer';
        relayWs = ws;
        relayWsPhoneId = phoneId;

        const openTimer = setTimeout(() => {
          if (!everOpened) {
            try { ws.close(); } catch { /* ignore */ }
            finish(false);
          }
        }, 4000);

        let pingTimer = null;
        let watchdogTimer = null;
        const sendPing = () => {
          if (ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'ping_phone', ts: Math.round(performance.now()) })); } catch { /* ignore */ }
          }
        };
        const sendWake = () => {
          if (ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ type: 'wake_phone' })); } catch { /* ignore */ }
          }
        };

        ws.onopen = () => {
          everOpened = true;
          openedAt = performance.now();
          stallStep = 0;
          clearTimeout(openTimer);
          state.streamRttMs = null;
          mainIdrTracker.at = 0;
          h264DecodeErrors = 0;
          mainConnFallbackToJpeg = browserLacksWebCodecs;
          mainJpegFallbackSentWs = null;
          $('stream-dot').className = 'status-dot is-warn';
          $('stream-status-text').textContent = 'Edge live · waiting for iPhone…';
          if (mainConnFallbackToJpeg) {
            requestEdgeJpegFallback(ws);
          } else {
            sendThrottledIdr(ws, mainIdrTracker, true);
          }
          sendPing();
          pingTimer = setInterval(sendPing, 4000);
          watchdogTimer = setInterval(() => {
            if (!streamLoopActive || ws.readyState !== WebSocket.OPEN) return;
            const now = performance.now();
            if (lastMainFrameRenderedAt > openedAt) {
              stallStep = 0;
              // Already received frames on this connection; check for silent mid-stream freeze (>14s without pong or frame)
              const frameSilence = now - lastMainFrameRenderedAt;
              const pongSilence = lastPhonePongAt > 0 ? (now - lastPhonePongAt) : frameSilence;
              if (frameSilence >= 14000 && pongSilence >= 12000) {
                $('stream-dot').className = 'status-dot is-warn';
                $('stream-status-text').textContent = 'Auto-reconnecting stream…';
                try { ws.close(4000, 'Mid-stream stall recovery'); } catch { /* ignore */ }
              }
              return;
            }
            const waited = now - openedAt;
            if (waited >= 3200 && stallStep < 1) {
              stallStep = 1;
              sendWake();
              sendThrottledIdr(ws, mainIdrTracker, true);
              sendPing();
            } else if (waited >= 6500 && stallStep < 2) {
              stallStep = 2;
              sendWake();
              if (phoneOnlineOnEdge && !mainConnFallbackToJpeg) {
                requestEdgeJpegFallback(ws);
              }
              $('stream-dot').className = 'status-dot is-warn';
              $('stream-status-text').textContent = phoneOnlineOnEdge ? 'Waking iPhone display…' : 'Auto-reconnecting iPhone…';
            } else if (waited >= 11000 && stallStep < 3) {
              stallStep = 3;
              // Cycle via HTTP fallback + fresh Edge WS token so VA never gets stuck on a black screen!
              $('stream-dot').className = 'status-dot is-warn';
              $('stream-status-text').textContent = 'Reconnecting live stream…';
              try { ws.close(4000, 'Initial frame timeout'); } catch { /* ignore */ }
            }
          }, 1800);
        };

        ws.onmessage = ev => {
          if (ev.data instanceof ArrayBuffer) {
            phoneOnlineOnEdge = true;
            markPhoneLiveOnline(phoneId);
            handleSQV1Frame(ev.data);
            return;
          }
          if (typeof ev.data === 'string') {
            try {
              const msg = JSON.parse(ev.data);
              if (msg.type === 'hello') {
                phoneOnlineOnEdge = Boolean(msg.phoneOnline);
                if (phoneOnlineOnEdge) {
                  markPhoneLiveOnline(phoneId);
                  $('stream-dot').className = 'status-dot is-warn';
                  $('stream-status-text').textContent = 'Connected · loading screen…';
                  sendThrottledIdr(ws, mainIdrTracker, true);
                } else {
                  $('stream-dot').className = 'status-dot is-warn';
                  $('stream-status-text').textContent = 'Phone reconnecting to Edge…';
                }
              } else if (msg.type === 'pong' && typeof msg.ts === 'number' && msg.ts > 0) {
                if (!msg.edge) {
                  lastPhonePongAt = performance.now();
                  phoneOnlineOnEdge = true;
                  markPhoneLiveOnline(phoneId);
                }
                const rtt = Math.round(performance.now() - msg.ts);
                if (rtt >= 1 && rtt < 5000) state.streamRttMs = rtt;
              } else if (msg.type === 'phone_status') {
                phoneOnlineOnEdge = Boolean(msg.online);
                if (phoneOnlineOnEdge) {
                  markPhoneLiveOnline(phoneId);
                  openedAt = performance.now();
                  stallStep = 0;
                  $('stream-dot').className = 'status-dot is-warn';
                  $('stream-status-text').textContent = 'Phone online · loading screen…';
                  if (mainConnFallbackToJpeg) requestEdgeJpegFallback(ws);
                  else sendThrottledIdr(ws, mainIdrTracker, true);
                } else {
                  $('stream-dot').className = 'status-dot is-warn';
                  $('stream-status-text').textContent = 'Phone reconnecting…';
                }
              } else if (msg.type === 'error' && msg.error) {
                showToast(msg.error, 'error');
              }
            } catch { /* ignore */ }
          }
        };

        ws.onerror = () => {
          clearTimeout(openTimer);
          clearInterval(pingTimer);
          clearInterval(watchdogTimer);
          finish(false);
        };

        ws.onclose = ev => {
          clearTimeout(openTimer);
          clearInterval(pingTimer);
          clearInterval(watchdogTimer);
          if (relayWs === ws) {
            relayWs = null;
            relayWsPhoneId = null;
          }
          closeH264Decoder();
          finish(ev && ev.code === 4000 ? false : everOpened);
        };
      });
    } catch {
      return false;
    }
  }

  function clearCanvas(message) {
    const canvas = $('phone-canvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#090a10';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    $('canvas-overlay-msg').textContent = message;
    $('canvas-overlay').hidden = false;
  }

  function renderNextFrame() {
    if (decoding || !latestBlob) return;
    const blob = latestBlob;
    latestBlob = null;
    decoding = true;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = $('phone-canvas');
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          state.streamW = img.naturalWidth;
          state.streamH = img.naturalHeight;
        }
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        $('canvas-overlay').hidden = true;
      }
      URL.revokeObjectURL(url);
      decoding = false;
      if (latestBlob) renderNextFrame();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      decoding = false;
      if (latestBlob) renderNextFrame();
    };
    img.src = url;
  }

  function drawDemoScreen() {
    const p = selectedPhone();
    const canvas = $('phone-canvas');
    if (!canvas || !p) return;
    if (canvas.width !== 360 || canvas.height !== 780) {
      canvas.width = 360;
      canvas.height = 780;
    }
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 360, 780);
    grad.addColorStop(0, '#0f1630');
    grad.addColorStop(0.5, '#131326');
    grad.addColorStop(1, '#08090f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 360, 780);

    // Status bar
    ctx.fillStyle = '#f3f5fa';
    ctx.font = '600 14px -apple-system, sans-serif';
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    ctx.fillText(`${hh}:${mm}`, 24, 34);
    ctx.fillStyle = '#30d158';
    ctx.fillText('5G · 94%', 272, 34);

    // Active container card
    const active = (p.containers || []).find(c => c.active) || p.containers?.[0];
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(20, 68, 320, 126);
    ctx.strokeStyle = 'rgba(108,123,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 68, 320, 126);

    ctx.fillStyle = '#7ef09b';
    ctx.font = '700 11px -apple-system, sans-serif';
    ctx.fillText('ACTIVE SQUIDDY IDENTITY', 36, 94);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 19px -apple-system, sans-serif';
    ctx.fillText(active ? active.name : p.deviceLabel, 36, 124);
    ctx.fillStyle = '#a7b0ce';
    ctx.font = '500 12.5px -apple-system, sans-serif';
    ctx.fillText(active ? `${active.model} · iOS ${active.ios} · ${active.lang}` : p.model, 36, 148);
    ctx.fillStyle = '#8ef5aa';
    ctx.fillText(active?.proxyName ? `${active.proxyName} · ${active.exitIP}` : 'Direct / No Proxy', 36, 174);

    // App grid preview
    const apps = [
      { label: 'Instagram', bg: '#d62976', glyph: 'IG' },
      { label: 'Facebook', bg: '#1877f2', glyph: 'f' },
      { label: 'X', bg: '#16181f', glyph: 'X' },
      { label: 'TikTok', bg: '#111118', glyph: 'TT' },
      { label: 'Reddit', bg: '#ff4500', glyph: 'r/' },
      { label: 'Browser', bg: '#0a84ff', glyph: 'BR' },
    ];
    apps.forEach((app, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 36 + col * 102;
      const y = 242 + row * 118;
      ctx.fillStyle = app.bg;
      ctx.fillRect(x, y, 76, 76);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.strokeRect(x, y, 76, 76);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 24px -apple-system, sans-serif';
      ctx.fillText(app.glyph, x + 22, y + 48);
      ctx.fillStyle = '#cfd5ec';
      ctx.font = '500 12px -apple-system, sans-serif';
      ctx.fillText(app.label, x + 6, y + 96);
    });

    // Interactive preview telemetry pill
    ctx.fillStyle = 'rgba(108,123,255,0.2)';
    ctx.fillRect(20, 520, 320, 96);
    ctx.strokeStyle = 'rgba(108,123,255,0.5)';
    ctx.strokeRect(20, 520, 320, 96);
    ctx.fillStyle = '#b7c0ff';
    ctx.font = '700 11px -apple-system, sans-serif';
    ctx.fillText(`INTERACTIVE PREVIEW (${state.role.toUpperCase()} VIEW)`, 36, 546);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 13px -apple-system, sans-serif';
    ctx.fillText(state.demoLastAction.slice(0, 38), 36, 574);
    ctx.fillStyle = '#9aa3c2';
    ctx.font = '500 11.5px -apple-system, sans-serif';
    ctx.fillText('Real phones stream live JPEG frames here', 36, 598);

    // Home indicator
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(118, 760, 124, 5);
    $('canvas-overlay').hidden = true;
    $('stream-dot').className = 'status-dot is-online';
    $('stream-status-text').textContent = `Demo Preview · ${p.deviceLabel}`;
  }

  let streamRunId = 0;

  function startStream() {
    const p = selectedPhone();
    if (!p || !state.authenticated) return;
    if (state.previewMode === 'demo') {
      drawDemoScreen();
      return;
    }
    if (!p.proActive) {
      stopStream();
      $('stream-dot').className = 'status-dot is-warn';
      $('stream-status-text').textContent = 'Squiddy Pro Required';
      clearCanvas(`Squiddy Pro (+$${state.proPricePerPhone || 15}/mo) is required for Live Screen & Remote Control.`);
      return;
    }
    if (streamLoopActive && relayWsPhoneId && relayWsPhoneId !== p.licenseId) {
      stopStream();
    }
    if (streamLoopActive) return;
    const myRunId = ++streamRunId;
    streamLoopActive = true;
    state.streaming = true;
    $('stream-toggle-btn').textContent = 'Pause';
    $('stream-dot').className = 'status-dot is-warn';
    $('stream-status-text').textContent = p.online ? 'Starting live stream…' : 'Waiting for phone to connect…';
    if (!state.streamSeq) clearCanvas(p.online ? 'Waking phone stream…' : 'Turn on Connect to PC in Squiddy on your iPhone.');
    pollFramesLoop(myRunId);
  }

  function stopStream() {
    streamRunId += 1;
    streamLoopActive = false;
    state.streaming = false;
    if (relayWs) {
      const ws = relayWs;
      relayWs = null;
      relayWsPhoneId = null;
      try { ws.close(); } catch { /* ignore */ }
    }
    closeH264Decoder();
    if (streamAbort) {
      streamAbort.abort();
      streamAbort = null;
    }
    latestBlob = null;
    $('stream-dot').className = 'status-dot';
    $('stream-status-text').textContent = state.streamPaused ? 'Paused' : 'Standby';
  }

  function recordFrameMetrics(w, h) {
    if (w > 0 && h > 0) {
      state.streamW = w;
      state.streamH = h;
    }
    const now = performance.now();
    lastMainFrameRenderedAt = now;
    if (state.selectedPhoneId) markPhoneLiveOnline(state.selectedPhoneId);
    state.streamFpsSamples.push(now);
    while (state.streamFpsSamples.length && now - state.streamFpsSamples[0] > 3000) {
      state.streamFpsSamples.shift();
    }
    const fps = (state.streamFpsSamples.length / 3).toFixed(0);
    const modeTag = state.streamTransport === 'ws-h264'
      ? 'H.264'
      : state.streamTransport === 'ws-jpeg'
        ? 'WS'
        : 'HTTP';
    const rttPart = state.streamRttMs ? ` · ${state.streamRttMs}ms` : '';
    $('stream-dot').className = 'status-dot is-online';
    $('stream-status-text').textContent = `${fps} fps${rttPart} · ${modeTag}`;
  }

  async function pollFramesLoop(myRunId) {
    while (streamLoopActive && myRunId === streamRunId && state.authenticated && state.mainMode === 'phone') {
      const p = selectedPhone();
      if (!p) break;
      const phoneId = p.licenseId;

      // 1. Prefer global Cloudflare Edge WebSocket (30 FPS Hardware H.264) when configured
      const wsHandled = await tryEdgeWebSocketStream(phoneId);
      if (!streamLoopActive || myRunId !== streamRunId) break;
      if (wsHandled) {
        await new Promise(r => setTimeout(r, 400));
        continue;
      }

      // 2. Automatic fallback: Vercel HTTP binary frame stream
      state.streamTransport = 'http';
      streamAbort = new AbortController();
      try {
        const res = await fetch(
          `/api/remote-stream?licenseId=${encodeURIComponent(phoneId)}&afterSeq=${state.streamSeq}`,
          { credentials: 'same-origin', signal: streamAbort.signal }
        );
        if (!streamLoopActive || myRunId !== streamRunId) break;
        if (res.status === 401 || res.status === 402 || res.status === 403) {
          stopStream();
          await refreshState(true);
          break;
        }
        if (res.ok && res.body) {
          const reader = res.body.getReader();
          let buf = new Uint8Array(0);
          while (streamLoopActive && myRunId === streamRunId) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value || !value.byteLength) continue;
            const merged = new Uint8Array(buf.length + value.byteLength);
            merged.set(buf, 0);
            merged.set(value, buf.length);
            buf = merged;

            while (buf.length >= 12) {
              const dv = new DataView(buf.buffer, buf.byteOffset, 12);
              const seq = dv.getUint32(0, false);
              const w = dv.getUint16(4, false);
              const h = dv.getUint16(6, false);
              const len = dv.getUint32(8, false);
              if (len < 64 || len > 500000) { buf = new Uint8Array(0); break; }
              if (buf.length < 12 + len) break;
              const jpg = buf.slice(12, 12 + len);
              buf = buf.slice(12 + len);
              if (seq > 0) state.streamSeq = seq;
              latestBlob = new Blob([jpg], { type: 'image/jpeg' });
              renderNextFrame();
              recordFrameMetrics(w, h);
            }
          }
          continue;
        }
        await new Promise(r => setTimeout(r, 250));
      } catch (err) {
        if (!streamLoopActive) break;
        await new Promise(r => setTimeout(r, 250));
      }
    }
  }

  /* ---- Pointer touch/swipe/long-press/wheel on canvas ---- */

  function normalizedCoords(ev) {
    const canvas = $('phone-canvas');
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    return { x, y, px: ev.clientX - rect.left, py: ev.clientY - rect.top };
  }

  function showTouchDot(px, py) {
    const r = $('tap-ripple');
    if (!r) return;
    r.style.left = `${px}px`;
    r.style.top = `${py}px`;
    r.hidden = false;
  }

  function hideTouchDot() {
    const r = $('tap-ripple');
    if (r) r.hidden = true;
  }

  function flashRipple(px, py) {
    showTouchDot(px, py);
    setTimeout(hideTouchDot, 180);
  }

  function isLiveStudioWsReady() {
    const p = selectedPhone();
    return Boolean(
      p &&
      state.previewMode !== 'demo' &&
      relayWs &&
      relayWs.readyState === WebSocket.OPEN &&
      relayWsPhoneId === p.licenseId
    );
  }

  let dragStart = null;
  let lastTapAt = 0;

  function setupCanvasInput() {
    const canvas = $('phone-canvas');
    let lastMoveSentAt = 0;

    canvas.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (!state.permissions.control) { showToast('Touch control is disabled for your VA role', 'error'); return; }
      canvas.focus();
      try { canvas.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
      const pt = normalizedCoords(ev);
      const liveWs = isLiveStudioWsReady();
      dragStart = { ...pt, time: performance.now(), id: ev.pointerId, liveWs };
      showTouchDot(pt.px, pt.py);
      if (liveWs) {
        lastMoveSentAt = performance.now();
        sendCmd({ type: 'touch_down', x: Number(pt.x.toFixed(4)), y: Number(pt.y.toFixed(4)) });
      }
    });

    canvas.addEventListener('pointermove', ev => {
      if (!dragStart || dragStart.id !== ev.pointerId) return;
      const pt = normalizedCoords(ev);
      showTouchDot(pt.px, pt.py);
      if (!dragStart.liveWs) return;
      const now = performance.now();
      if (now - lastMoveSentAt < 16) return; // 60Hz real-time finger streaming
      lastMoveSentAt = now;
      sendCmd({ type: 'touch_move', x: Number(pt.x.toFixed(4)), y: Number(pt.y.toFixed(4)) });
    });

    const finishDrag = (ev, cancelled) => {
      if (!dragStart || dragStart.id !== ev.pointerId) return;
      const end = normalizedCoords(ev);
      const dt = Math.round(performance.now() - dragStart.time);
      const dist = Math.hypot(end.px - dragStart.px, end.py - dragStart.py);
      const start = dragStart;
      dragStart = null;

      if (start.liveWs) {
        sendCmd({ type: 'touch_up', x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) });
        hideTouchDot();
        return;
      }

      if (cancelled) { hideTouchDot(); return; }
      flashRipple(end.px, end.py);
      if (dist >= 12) {
        sendCmd({
          type: 'swipe',
          x1: Number(start.x.toFixed(4)),
          y1: Number(start.y.toFixed(4)),
          x2: Number(end.x.toFixed(4)),
          y2: Number(end.y.toFixed(4)),
          ms: Math.max(90, Math.min(800, dt)),
        });
      } else if (dt >= 450) {
        sendCmd({
          type: 'long_press',
          x: Number(end.x.toFixed(4)),
          y: Number(end.y.toFixed(4)),
          ms: Math.min(2500, dt),
        });
      } else {
        const now = performance.now();
        if (now - lastTapAt < 280) {
          lastTapAt = 0;
          sendCmd({ type: 'double_tap', x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) });
        } else {
          lastTapAt = now;
          sendCmd({ type: 'tap', x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) });
        }
      }
    };

    canvas.addEventListener('pointerup', ev => finishDrag(ev, false));
    canvas.addEventListener('pointercancel', ev => finishDrag(ev, true));

    let wheelCool = 0;
    canvas.addEventListener('wheel', ev => {
      if (!state.permissions.control) return;
      ev.preventDefault();
      const now = performance.now();
      if (now - wheelCool < 110) return;
      wheelCool = now;
      const down = ev.deltaY > 0;
      const mag = Math.max(0.18, Math.min(0.42, Math.abs(ev.deltaY) / 320));
      const y1 = down ? (0.5 + mag / 2) : (0.5 - mag / 2);
      const y2 = down ? (0.5 - mag / 2) : (0.5 + mag / 2);
      sendCmd({ type: 'swipe', x1: 0.5, y1: Number(y1.toFixed(4)), x2: 0.5, y2: Number(y2.toFixed(4)), ms: 95 });
    }, { passive: false });

    canvas.addEventListener('focus', updateKbStatusUI);
    canvas.addEventListener('blur', updateKbStatusUI);
    document.addEventListener('focusin', updateKbStatusUI);
    document.addEventListener('focusout', () => setTimeout(updateKbStatusUI, 0));

    window.addEventListener('keydown', ev => {
      if (!canSendPhoneKeyboard() || isEditableElement(document.activeElement) || ev.isComposing) return;
      const lower = (ev.key || '').toLowerCase();
      if (ev.metaKey || ev.ctrlKey) {
        if (ev.altKey || ev.shiftKey) return;
        if (lower === 'a') {
          ev.preventDefault();
          sendCmd({ type: 'key', key: 'select_all' });
          return;
        }
        if (lower === 'c') {
          const sel = window.getSelection ? window.getSelection().toString() : '';
          if (!sel) {
            ev.preventDefault();
            sendCmd({ type: 'key', key: 'copy' });
          }
          return;
        }
        if (lower === 'x') {
          const sel = window.getSelection ? window.getSelection().toString() : '';
          if (!sel) {
            ev.preventDefault();
            sendCmd({ type: 'key', key: 'cut' });
          }
          return;
        }
        if (lower === 'z') {
          ev.preventDefault();
          sendCmd({ type: 'key', key: 'undo' });
          return;
        }
        // Let Cmd/Ctrl+V trigger the native `paste` event cleanly without clipboard permission prompts
        return;
      }
      if (ev.altKey) return;
      const keyMap = {
        Enter: 'return',
        Backspace: 'backspace',
        Delete: 'forward_delete',
        Tab: 'tab',
        Escape: 'escape',
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      if (keyMap[ev.key]) {
        ev.preventDefault();
        sendCmd({ type: 'key', key: keyMap[ev.key] });
        return;
      }
      if (ev.key && ev.key.length === 1) {
        ev.preventDefault();
        if (/^[\x20-\x7E]$/.test(ev.key)) {
          sendCmd({ type: 'text', text: mapTextForKbLayout(ev.key) });
        } else {
          sendCmd({ type: 'set_clipboard', text: ev.key });
          sendCmd({ type: 'key', key: 'paste' });
        }
      }
    });

    window.addEventListener('paste', async ev => {
      if (!canSendPhoneKeyboard() || isEditableElement(document.activeElement)) return;
      const clip = ev.clipboardData?.getData('text/plain') || '';
      if (!clip) return;
      ev.preventDefault();
      const norm = clip.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      await sendCmd({ type: 'set_clipboard', text: norm });
      if (/^[\x20-\x7E\n\t]+$/.test(norm) && norm.length <= 512) {
        await sendCmd({ type: 'text', text: mapTextForKbLayout(norm) }, 'Pasted into iPhone');
      } else {
        await sendCmd({ type: 'key', key: 'paste' });
        showToast('Copied to iPhone clipboard — tap Paste if iOS prompts', 'ok');
      }
    });

    // Drag & drop photos or videos directly onto the live iPhone screen -> upload & send to Photos!
    const bezel = $('phone-bezel');
    const dropOverlay = $('canvas-drop-overlay');
    if (bezel) {
      let dragDepth = 0;
      const hasFiles = ev => {
        const types = ev.dataTransfer?.types;
        if (!types) return false;
        for (let i = 0; i < types.length; i++) {
          if (types[i] === 'Files') return true;
        }
        return false;
      };
      const canDrop = () => state.authenticated && state.mainMode === 'phone' && (state.role === 'owner' || state.permissions.pushMedia);
      bezel.addEventListener('dragenter', ev => {
        if (!canDrop() || !hasFiles(ev)) return;
        ev.preventDefault();
        dragDepth += 1;
        bezel.classList.add('is-dragover');
        if (dropOverlay) dropOverlay.hidden = false;
      });
      bezel.addEventListener('dragover', ev => {
        if (!canDrop() || !hasFiles(ev)) return;
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
      });
      bezel.addEventListener('dragleave', ev => {
        if (!hasFiles(ev)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
          bezel.classList.remove('is-dragover');
          if (dropOverlay) dropOverlay.hidden = true;
        }
      });
      bezel.addEventListener('drop', async ev => {
        dragDepth = 0;
        bezel.classList.remove('is-dragover');
        if (dropOverlay) dropOverlay.hidden = true;
        if (!canDrop() || !ev.dataTransfer?.files?.length) return;
        ev.preventDefault();
        const p = selectedPhone();
        if (!p) return;
        if (!p.proActive && state.previewMode !== 'demo') {
          showToast('Squiddy Pro is required to send media to this iPhone.', 'error');
          return;
        }
        if (!state.media.loaded) await loadMedia(true);
        const ids = await uploadMediaFiles(ev.dataTransfer.files);
        if (ids.length) {
          await pushFilesToCurrentPhone(ids);
        }
      });
    }
  }

  /* ---- VA Team Management (Owner only) ---- */

  async function loadVAs() {
    if (state.role !== 'owner') return;
    try {
      const data = await api('/api/client-vas');
      state.vas = Array.isArray(data.vas) ? data.vas : [];
      renderVAList();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderVACheckboxes() {
    const box = $('va-phone-checkboxes');
    box.textContent = '';
    for (const p of state.phones) {
      const cb = el('input', { type: 'checkbox', value: p.licenseId, checked: true });
      box.appendChild(el('label', { class: 'check-row' }, [
        cb,
        el('span', { text: `${p.deviceLabel} (${p.maskedKey})` }),
      ]));
    }
  }

  function renderVAList() {
    const box = $('va-list');
    box.textContent = '';
    if (!state.vas.length) {
      box.appendChild(el('div', { class: 'empty-state', text: 'No VAs invited yet. Create an invite on the left to share access.' }));
      return;
    }
    for (const va of state.vas) {
      const phoneChecks = state.phones.map(p => {
        const cb = el('input', { type: 'checkbox', value: p.licenseId, checked: (va.licenseIds || []).includes(p.licenseId) });
        return el('label', { class: 'check-row' }, [cb, el('span', { text: p.deviceLabel || p.maskedKey })]);
      });
      const permCtrl = el('input', { type: 'checkbox', checked: Boolean(va.permissions?.control) });
      const permSw = el('input', { type: 'checkbox', checked: Boolean(va.permissions?.switchContainer) });
      const permPr = el('input', { type: 'checkbox', checked: Boolean(va.permissions?.rotateProxy) });
      const permMed = el('input', { type: 'checkbox', checked: va.permissions?.pushMedia !== false });

      const card = el('div', { class: 'va-card' }, [
        el('div', { class: 'va-card-top' }, [
          el('div', {}, [
            el('div', { class: 'c-name', text: va.name || va.email }),
            el('div', { class: 'c-sub', text: `${va.email}${va.lastActiveAt ? ' · Last active ' + new Date(va.lastActiveAt * 1000).toLocaleString() : ' · Invited'}` }),
          ]),
          el('div', { class: 'row-gap' }, [
            el('button', {
              type: 'button',
              class: 'btn btn-xs btn-secondary',
              text: 'Save Changes',
              onclick: async () => {
                const selectedIds = phoneChecks.map(l => l.querySelector('input')).filter(i => i.checked).map(i => i.value);
                try {
                  await api('/api/client-vas', {
                    method: 'PATCH',
                    json: {
                      id: va.id,
                      licenseIds: selectedIds,
                      permissions: {
                        control: permCtrl.checked,
                        switchContainer: permSw.checked,
                        rotateProxy: permPr.checked,
                        pushMedia: permMed.checked,
                      },
                    },
                  });
                  showToast(`Updated permissions for ${va.email}`, 'ok');
                  await loadVAs();
                } catch (err) {
                  showToast(err.message, 'error');
                }
              },
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-xs btn-ghost',
              text: va.hasPassword ? 'Reset PW' : 'New Code',
              onclick: async () => {
                try {
                  const res = await api('/api/client-vas', { method: 'PATCH', json: { id: va.id, resetPassword: true } });
                  const code = res?.accessCode || '';
                  const inviteUrl = res?.inviteUrl || `${location.origin}/dashboard?va=${encodeURIComponent(va.email)}&code=${encodeURIComponent(code)}`;
                  if (code && $('va-invite-result')) {
                    state.lastInvite = { va: { email: va.email, name: va.name }, accessCode: code, inviteUrl };
                    $('inv-res-email').textContent = va.email;
                    $('inv-res-code').textContent = code;
                    $('inv-res-url').textContent = inviteUrl;
                    $('inv-res-mail-note').textContent = 'Password reset & previous sessions revoked. Send this new 1-time code or sign-in link to your VA.';
                    $('va-invite-result').hidden = false;
                  }
                  showToast(code ? `New 1-time reset code for ${va.email}: ${code}` : `Password reset for ${va.email}`, 'ok');
                  if (code) {
                    try { await navigator.clipboard.writeText(code); } catch {}
                  }
                  await loadVAs();
                } catch (err) {
                  showToast(err.message, 'error');
                }
              },
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-xs btn-danger-ghost',
              text: 'Revoke',
              onclick: async () => {
                try {
                  await api('/api/client-vas', { method: 'DELETE', json: { id: va.id } });
                  showToast(`Revoked access for ${va.email}`, 'ok');
                  await loadVAs();
                } catch (err) {
                  showToast(err.message, 'error');
                }
              },
            }),
          ]),
        ]),
        el('div', { class: 'check-list' }, [
          el('div', { class: 'tiny-muted', text: 'Assigned iPhones:' }),
          ...phoneChecks,
          el('div', { class: 'tiny-muted', text: 'Permissions:' }),
          el('label', { class: 'check-row' }, [permCtrl, el('span', { text: 'Live Screen & Touch Control' })]),
          el('label', { class: 'check-row' }, [permSw, el('span', { text: 'Switch Containers & Launch Apps' })]),
          el('label', { class: 'check-row' }, [permPr, el('span', { text: 'Test & Rotate Proxies' })]),
          el('label', { class: 'check-row' }, [permMed, el('span', { text: 'Push Content Library to iPhone Photos' })]),
        ]),
      ]);
      box.appendChild(card);
    }
  }

  /* ---- Drive Content Library & iPhone Photos Album Sync ---- */

  function formatBytes(n) {
    const v = Number(n || 0);
    if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`;
    if (v >= 1024) return `${Math.round(v / 1024)} KB`;
    return `${v} B`;
  }

  async function loadMedia(silent = false) {
    try {
      const data = await api('/api/media-folders');
      state.media.r2Enabled = Boolean(data.r2Enabled);
      state.media.maxUploadBytes = Number(data.maxUploadBytes || 4 * 1024 * 1024);
      state.media.folders = Array.isArray(data.folders) ? data.folders : [];
      state.media.files = Array.isArray(data.files) ? data.files : [];
      state.media.jobs = Array.isArray(data.jobs) ? data.jobs : [];
      state.media.loaded = true;
      if (state.media.selectedFolderId !== 'all' && state.media.selectedFolderId !== 'root' &&
          !state.media.folders.some(f => f.id === state.media.selectedFolderId)) {
        state.media.selectedFolderId = 'all';
      }
      renderMediaWorkspace();
      renderStudioGallery();
      scheduleMediaJobPoll();
      if (!silent) showToast('Content Library synced', 'ok');
    } catch (err) {
      if (!silent) showToast(err.message, 'error');
    }
  }

  function scheduleMediaJobPoll() {
    clearTimeout(state.mediaJobTimer);
    const active = state.media.jobs.some(j => ['queued', 'downloading', 'importing'].includes(j.status));
    if (active && state.authenticated && (state.mainMode === 'media' || state.mainMode === 'phone')) {
      state.mediaJobTimer = setTimeout(() => loadMedia(true), 2500);
    }
  }

  function visibleMediaFiles() {
    if (state.media.selectedFolderId === 'all') return state.media.files;
    return state.media.files.filter(f => (f.folderId || 'root') === state.media.selectedFolderId);
  }

  function currentFolderName() {
    if (state.media.selectedFolderId === 'all') return 'All Content';
    if (state.media.selectedFolderId === 'root') return 'Unsorted';
    return state.media.folders.find(f => f.id === state.media.selectedFolderId)?.name || 'Folder';
  }

  function renderMediaWorkspace() {
    const pill = $('media-storage-pill');
    if (pill) {
      pill.className = 'pill ' + (state.media.r2Enabled ? 'pill-green' : 'pill-accent');
      pill.textContent = state.media.r2Enabled ? 'Cloudflare R2 · Up to 120 MB' : 'Instant Cloud · Up to 4 MB/file';
    }
    $('media-current-folder-title').textContent = currentFolderName();
    $('media-upload-hint').textContent = `Drop JPG, PNG, WEBP, HEIC, MP4 or MOV here (max ${Math.round(state.media.maxUploadBytes / (1024 * 1024))} MB per file).`;

    // Folder sidebar
    const fBox = $('media-folder-list');
    fBox.textContent = '';
    const allRow = el('div', { class: 'folder-row' + (state.media.selectedFolderId === 'all' ? ' is-active' : '') }, [
      el('button', {
        type: 'button',
        class: 'folder-row-main',
        onclick: () => { state.media.selectedFolderId = 'all'; state.media.selectedFileIds.clear(); renderMediaWorkspace(); },
      }, [el('span', { class: 'folder-name', text: 'All Content' })]),
      el('span', { class: 'pill pill-muted', text: String(state.media.files.length) }),
    ]);
    fBox.appendChild(allRow);

    for (const fl of state.media.folders) {
      const row = el('div', { class: 'folder-row' + (state.media.selectedFolderId === fl.id ? ' is-active' : '') }, [
        el('button', {
          type: 'button',
          class: 'folder-row-main',
          onclick: () => { state.media.selectedFolderId = fl.id; state.media.selectedFileIds.clear(); renderMediaWorkspace(); },
        }, [el('span', { class: 'folder-name', text: fl.name })]),
        el('div', { class: 'row-gap' }, [
          el('span', { class: 'pill pill-muted', text: String(fl.itemCount || 0) }),
          state.role === 'owner' ? el('button', {
            type: 'button',
            class: 'btn btn-xs btn-danger-ghost',
            text: '×',
            title: 'Delete folder',
            onclick: async ev => {
              ev.stopPropagation();
              try {
                await api('/api/media-folders', { method: 'DELETE', json: { id: fl.id } });
                showToast(`Deleted folder "${fl.name}"`, 'ok');
                await loadMedia(true);
              } catch (err) {
                showToast(err.message, 'error');
              }
            },
          }) : null,
        ]),
      ]);
      fBox.appendChild(row);
    }

    // Selected button state
    const selCount = state.media.selectedFileIds.size;
    const selBtn = $('media-push-selected-btn');
    selBtn.hidden = selCount === 0;
    selBtn.textContent = `Push Selected (${selCount})`;

    // File grid
    const grid = $('media-file-grid');
    grid.textContent = '';
    const files = visibleMediaFiles();
    if (!files.length) {
      grid.appendChild(el('div', { class: 'empty-state', text: 'No photos or videos in this folder yet. Drop files above to upload.' }));
    } else {
      for (const f of files) {
        const selected = state.media.selectedFileIds.has(f.id);
        const cb = el('input', {
          type: 'checkbox',
          checked: selected,
          onchange: () => {
            if (cb.checked) state.media.selectedFileIds.add(f.id);
            else state.media.selectedFileIds.delete(f.id);
            renderMediaWorkspace();
          },
        });
        const thumb = f.isVideo || !f.previewUrl
          ? el('div', { class: 'media-thumb' }, [
              el('span', { class: 'media-video-badge', text: f.isVideo ? 'VIDEO · MP4/MOV' : (f.mime.split('/')[1] || 'IMG').toUpperCase() }),
            ])
          : el('div', { class: 'media-thumb' }, [
              el('img', { src: f.previewUrl, alt: f.name, loading: 'lazy' }),
            ]);
        const card = el('article', { class: 'media-card' + (selected ? ' is-selected' : '') }, [
          thumb,
          el('div', { class: 'media-meta' }, [
            el('div', { class: 'media-fname', text: f.name, title: f.name }),
            el('div', { class: 'media-sub' }, [
              el('span', { text: formatBytes(f.size) }),
              el('span', { text: f.isVideo ? 'Video' : 'Photo' }),
            ]),
            el('div', { class: 'media-actions' }, [
              el('label', { class: 'check-row' }, [cb, el('span', { text: 'Select' })]),
              el('button', {
                type: 'button',
                class: 'btn btn-xs btn-danger-ghost',
                text: 'Delete',
                onclick: async () => {
                  try {
                    await api('/api/media-files', { method: 'DELETE', json: { id: f.id } });
                    state.media.selectedFileIds.delete(f.id);
                    await loadMedia(true);
                  } catch (err) {
                    showToast(err.message, 'error');
                  }
                },
              }),
            ]),
          ]),
        ]);
        grid.appendChild(card);
      }
    }

    // Recent push jobs
    const jBox = $('media-job-list');
    jBox.textContent = '';
    if (!state.media.jobs.length) {
      jBox.appendChild(el('div', { class: 'tiny-muted', text: 'No gallery transfers yet.' }));
    } else {
      for (const j of state.media.jobs.slice(0, 12)) {
        const cls = j.status === 'done' ? 'pill-green' : j.status === 'failed' ? 'pill-red' : 'pill-amber';
        jBox.appendChild(el('div', { class: 'job-item' }, [
          el('div', { class: 'c-head' }, [
            el('strong', { text: j.albumName || 'Photos' }),
            el('span', { class: 'pill ' + cls, text: `${j.status.toUpperCase()} ${j.completedFiles}/${j.totalFiles}` }),
          ]),
          el('div', { class: 'tiny-muted', text: `${j.deviceLabel || 'iPhone'}${j.error ? ' · ' + j.error : ''}` }),
        ]));
      }
    }
  }

  async function pushFilesToCurrentPhone(fileIds, albumOverride = '') {
    const p = selectedPhone();
    if (!p) { showToast('Select an iPhone first', 'error'); return; }
    if (state.role !== 'owner' && !state.permissions.pushMedia) {
      showToast('Gallery upload is disabled for your VA role', 'error');
      return;
    }
    if (!p.proActive && state.previewMode !== 'demo') {
      showToast('Squiddy Pro is required to sync photos/videos to this iPhone.', 'error');
      return;
    }
    const ids = Array.isArray(fileIds) ? fileIds.filter(Boolean) : [];
    if (!ids.length) {
      showToast('Add at least one photo or video first', 'error');
      return;
    }
    const fallbackAlbum = currentFolderName() === 'All Content' ? 'Squiddy Imports' : currentFolderName();
    const albumName = (albumOverride || $('studio-gallery-album-input')?.value?.trim() || fallbackAlbum).slice(0, 64);
    const stripExif = $('studio-gallery-strip-exif') ? Boolean($('studio-gallery-strip-exif').checked) : true;
    try {
      await api('/api/media-push', {
        method: 'POST',
        json: {
          folderId: state.media.selectedFolderId === 'all' ? '' : state.media.selectedFolderId,
          fileIds: ids,
          licenseIds: [p.licenseId],
          albumName,
          stripExif,
        },
      });
      state.media.selectedFileIds.clear();
      showToast(`Sending ${ids.length} item(s) → ${p.deviceLabel || 'iPhone'} Photos ("${albumName}")`, 'ok');
      await loadMedia(true);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderStudioGallery() {
    const grid = $('studio-gallery-grid');
    if (!grid) return;
    const p = selectedPhone();
    const canPush = Boolean(p && (p.proActive || state.previewMode === 'demo') && (state.role === 'owner' || state.permissions.pushMedia));
    const maxMB = Math.round((state.media.maxUploadBytes || 4 * 1024 * 1024) / (1024 * 1024));
    const folderLabel = currentFolderName();
    if ($('studio-gallery-folder-title')) $('studio-gallery-folder-title').textContent = folderLabel;
    if ($('studio-gallery-hint')) {
      $('studio-gallery-hint').textContent = `Drop photos/videos here or onto the iPhone screen · Max ${maxMB} MB/file · EXIF auto-stripped`;
    }
    const albumInp = $('studio-gallery-album-input');
    if (albumInp) {
      albumInp.placeholder = folderLabel === 'All Content' ? 'Squiddy Imports' : folderLabel;
    }

    // Folder filter pills
    const fBox = $('studio-gallery-folders');
    if (fBox) {
      fBox.textContent = '';
      fBox.appendChild(el('button', {
        type: 'button',
        class: 'filter-pill' + (state.media.selectedFolderId === 'all' ? ' is-active' : ''),
        text: `All (${state.media.files.length})`,
        onclick: () => {
          state.media.selectedFolderId = 'all';
          state.media.selectedFileIds.clear();
          renderStudioGallery();
          renderMediaWorkspace();
        },
      }));
      for (const fl of state.media.folders) {
        fBox.appendChild(el('button', {
          type: 'button',
          class: 'filter-pill' + (state.media.selectedFolderId === fl.id ? ' is-active' : ''),
          text: `${fl.name} (${fl.itemCount || 0})`,
          onclick: () => {
            state.media.selectedFolderId = fl.id;
            state.media.selectedFileIds.clear();
            renderStudioGallery();
            renderMediaWorkspace();
          },
        }));
      }
    }

    // Push buttons state
    const files = visibleMediaFiles();
    const selCount = state.media.selectedFileIds.size;
    const pushAllBtn = $('studio-gallery-push-all-btn');
    if (pushAllBtn) {
      pushAllBtn.disabled = !canPush || !files.length;
      pushAllBtn.textContent = p ? `Send Folder → ${p.deviceLabel || 'Phone'}` : 'Send Folder → Phone';
    }
    const pushSelBtn = $('studio-gallery-push-sel-btn');
    if (pushSelBtn) {
      pushSelBtn.hidden = selCount === 0;
      pushSelBtn.disabled = !canPush;
      pushSelBtn.textContent = `Send Selected (${selCount})`;
    }

    // Live transfer chips for current phone
    const jBox = $('studio-gallery-jobs');
    if (jBox) {
      const phoneJobs = p ? state.media.jobs.filter(j => j.licenseId === p.licenseId).slice(0, 4) : [];
      jBox.textContent = '';
      jBox.hidden = phoneJobs.length === 0;
      for (const j of phoneJobs) {
        const cls = j.status === 'done' ? 'pill-green' : j.status === 'failed' ? 'pill-red' : 'pill-amber';
        jBox.appendChild(el('div', { class: 'studio-job-chip' }, [
          el('span', { class: 'studio-job-name', text: j.albumName || 'Photos' }),
          el('span', { class: 'pill ' + cls, text: `${j.status.toUpperCase()} ${j.completedFiles}/${j.totalFiles}` }),
        ]));
      }
    }

    // Compact media cards with 1-click "→ Phone"
    grid.textContent = '';
    if (!files.length) {
      grid.appendChild(el('div', {
        class: 'empty-state',
        text: 'No photos or videos here yet. Click "+ Upload" or drag files onto the live iPhone screen.',
      }));
      return;
    }

    for (const f of files) {
      const selected = state.media.selectedFileIds.has(f.id);
      const cb = el('input', {
        type: 'checkbox',
        checked: selected,
        onchange: () => {
          if (cb.checked) state.media.selectedFileIds.add(f.id);
          else state.media.selectedFileIds.delete(f.id);
          renderStudioGallery();
          renderMediaWorkspace();
        },
      });
      const thumb = f.isVideo || !f.previewUrl
        ? el('div', { class: 'media-thumb' }, [
            el('span', { class: 'media-video-badge', text: f.isVideo ? 'VIDEO' : (f.mime.split('/')[1] || 'IMG').toUpperCase() }),
          ])
        : el('div', { class: 'media-thumb' }, [
            el('img', { src: f.previewUrl, alt: f.name, loading: 'lazy' }),
          ]);
      grid.appendChild(el('article', { class: 'media-card' + (selected ? ' is-selected' : '') }, [
        thumb,
        el('div', { class: 'media-meta' }, [
          el('div', { class: 'media-fname', text: f.name, title: f.name }),
          el('div', { class: 'media-sub' }, [
            el('span', { text: formatBytes(f.size) }),
            el('span', { text: f.isVideo ? 'Video' : 'Photo' }),
          ]),
          el('div', { class: 'media-actions' }, [
            el('label', { class: 'check-row', title: 'Select for batch send' }, [cb]),
            el('button', {
              type: 'button',
              class: 'btn btn-xs btn-primary',
              disabled: !canPush,
              text: '→ Phone',
              title: `Send "${f.name}" to iPhone Photos`,
              onclick: () => pushFilesToCurrentPhone([f.id]),
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-xs btn-danger-ghost',
              text: '×',
              title: 'Delete file',
              onclick: async () => {
                try {
                  await api('/api/media-files', { method: 'DELETE', json: { id: f.id } });
                  state.media.selectedFileIds.delete(f.id);
                  await loadMedia(true);
                } catch (err) {
                  showToast(err.message, 'error');
                }
              },
            }),
          ]),
        ]),
      ]));
    }
  }

  async function uploadMediaFiles(fileList) {
    const arr = Array.from(fileList || []);
    if (!arr.length) return [];
    const folderId = state.media.selectedFolderId === 'all' ? 'root' : state.media.selectedFolderId;
    const progs = [$('media-upload-progress'), $('studio-gallery-progress')].filter(Boolean);
    for (const pEl of progs) pEl.hidden = false;
    const uploadedIds = [];
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      for (const pEl of progs) pEl.textContent = `Uploading ${i + 1}/${arr.length}: ${f.name}…`;
      try {
        if (state.media.r2Enabled) {
          const init = await api('/api/media-files?mode=r2-init', {
            method: 'POST',
            json: { folderId, name: f.name, mime: f.type, size: f.size },
          });
          const putRes = await fetch(init.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': init.mime },
            body: f,
          });
          if (!putRes.ok) throw new Error(`Edge storage upload failed (${putRes.status})`);
          const doneRes = await api('/api/media-files?mode=r2-complete', {
            method: 'POST',
            json: { fileId: init.fileId, folderId, name: init.name, mime: init.mime, size: f.size, r2Key: init.r2Key },
          });
          uploadedIds.push(doneRes?.file?.id || init.fileId);
        } else {
          if (f.size > state.media.maxUploadBytes) {
            throw new Error(`${f.name} exceeds ${Math.round(state.media.maxUploadBytes / (1024 * 1024))} MB limit (enable Cloudflare R2 for up to 120 MB videos).`);
          }
          const qs = new URLSearchParams({ folderId, name: f.name, mime: f.type || '' });
          const upRes = await api(`/api/media-files?${qs.toString()}`, {
            method: 'POST',
            headers: { 'Content-Type': f.type || 'application/octet-stream' },
            body: f,
          });
          if (upRes?.file?.id) uploadedIds.push(upRes.file.id);
        }
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
    for (const pEl of progs) pEl.hidden = true;
    if (uploadedIds.length > 0) {
      showToast(`Uploaded ${uploadedIds.length} file(s) to ${currentFolderName()}`, 'ok');
      await loadMedia(true);
    }
    return uploadedIds;
  }

  function openMediaPushDrawer(mode) {
    state.media.pushMode = mode;
    const targetFiles = mode === 'selected'
      ? state.media.files.filter(f => state.media.selectedFileIds.has(f.id))
      : visibleMediaFiles();
    if (!targetFiles.length) {
      showToast('Add at least one photo or video to this folder first', 'error');
      return;
    }
    $('media-push-album').value = currentFolderName() === 'All Content' ? 'Squiddy Imports' : currentFolderName();
    $('media-push-summary').textContent = `${targetFiles.length} file(s) ready to sync into Photos Album`;
    const box = $('media-push-phones');
    box.textContent = '';
    const cur = selectedPhone();
    for (const p of state.phones) {
      const cb = el('input', { type: 'checkbox', value: p.licenseId, checked: cur ? p.licenseId === cur.licenseId : true });
      box.appendChild(el('label', { class: 'check-row' }, [
        cb,
        el('span', { text: `${p.deviceLabel || p.model} · ${p.online ? 'Online' : 'Offline (queues on connect)'}` }),
      ]));
    }
    $('media-push-drawer').hidden = false;
  }

  /* ---- Event Wiring ---- */

  function resetVASetupUI() {
    const setupBox = $('va-setup-pw-box');
    if (setupBox) setupBox.hidden = true;
    if ($('va-new-pw-input')) $('va-new-pw-input').value = '';
    if ($('va-confirm-pw-input')) $('va-confirm-pw-input').value = '';
    if ($('va-cred-label')) $('va-cred-label').textContent = 'Password (or First-Time Invite Code)';
    if ($('va-login-btn')) $('va-login-btn').textContent = 'Sign in as VA';
  }

  function setAuthMode(mode) {
    const isVA = mode === 'va';
    $('tab-owner').classList.toggle('is-active', !isVA);
    $('tab-va').classList.toggle('is-active', isVA);
    $('tab-owner').setAttribute('aria-selected', String(!isVA));
    $('tab-va').setAttribute('aria-selected', String(isVA));
    $('owner-login-form').hidden = isVA;
    $('va-login-form').hidden = !isVA;
    $('auth-error').hidden = true;
    resetVASetupUI();
  }

  function showAuthError(msg) {
    $('auth-error').textContent = msg;
    $('auth-error').hidden = false;
  }

  $('tab-owner').addEventListener('click', () => setAuthMode('owner'));
  $('tab-va').addEventListener('click', () => setAuthMode('va'));
  $('va-email-input')?.addEventListener('input', () => {
    if ($('va-setup-pw-box') && !$('va-setup-pw-box').hidden) resetVASetupUI();
  });
  $('va-code-input')?.addEventListener('input', () => {
    if ($('va-setup-pw-box') && !$('va-setup-pw-box').hidden) resetVASetupUI();
  });

  $('owner-login-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    $('auth-error').hidden = true;
    const btn = $('owner-login-btn');
    btn.disabled = true;
    try {
      const data = await api('/api/client-auth', {
        method: 'POST',
        json: { mode: 'owner', licenseKey: $('owner-key-input').value.trim() },
      });
      $('owner-key-input').value = '';
      applyAuthState(data);
    } catch (err) {
      showAuthError(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  $('va-login-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    $('auth-error').hidden = true;
    const setupBox = $('va-setup-pw-box');
    const settingPassword = setupBox && !setupBox.hidden;
    const newPassword = settingPassword ? $('va-new-pw-input').value : '';
    const confirmPassword = settingPassword ? $('va-confirm-pw-input').value : '';
    if (settingPassword) {
      if (newPassword.length < 8) {
        showAuthError('Choose a password with at least 8 characters.');
        return;
      }
      if (newPassword !== confirmPassword) {
        showAuthError('Passwords do not match.');
        return;
      }
    }
    const btn = $('va-login-btn');
    btn.disabled = true;
    try {
      const payload = {
        mode: 'va',
        email: $('va-email-input').value.trim(),
        password: $('va-code-input').value,
        promptPasswordSetup: !settingPassword,
      };
      if (settingPassword) payload.newPassword = newPassword;
      const data = await api('/api/client-auth', {
        method: 'POST',
        json: payload,
      });
      if (data && data.needsPasswordSetup) {
        if (setupBox) setupBox.hidden = false;
        $('va-cred-label').textContent = 'Invite Code (Verified ✓)';
        $('va-login-btn').textContent = 'Save Password & Sign In';
        $('va-new-pw-input')?.focus();
        return;
      }
      $('va-code-input').value = '';
      if ($('va-new-pw-input')) $('va-new-pw-input').value = '';
      if ($('va-confirm-pw-input')) $('va-confirm-pw-input').value = '';
      if (setupBox) setupBox.hidden = true;
      $('va-cred-label').textContent = 'Password (or First-Time Invite Code)';
      $('va-login-btn').textContent = 'Sign in as VA';
      applyAuthState(data);
    } catch (err) {
      showAuthError(err.message);
    } finally {
      btn.disabled = false;
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    stopStream();
    await api('/api/client-auth', { method: 'DELETE' }).catch(() => {});
    applyAuthState({ authenticated: false });
  });

  async function switchPreviewRole(role, permissions) {
    try {
      const data = await api('/api/client-preview-switch', {
        method: 'POST',
        json: { role, permissions },
      });
      state.streamSeq = 0;
      applyAuthState(data);
      const label = role === 'owner' ? 'Buyer (Owner)' : (permissions.rotateProxy ? 'VA (Full)' : 'VA (Restricted)');
      showToast(`Switched preview to ${label} view`, 'ok');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  if ($('pv-btn-owner')) {
    $('pv-btn-owner').addEventListener('click', () => switchPreviewRole('owner', { control: true, switchContainer: true, rotateProxy: true }));
  }
  if ($('pv-btn-va-restricted')) {
    $('pv-btn-va-restricted').addEventListener('click', () => switchPreviewRole('va', { control: true, switchContainer: true, rotateProxy: false }));
  }
  if ($('pv-btn-va-full')) {
    $('pv-btn-va-full').addEventListener('click', () => switchPreviewRole('va', { control: true, switchContainer: true, rotateProxy: true }));
  }
  if ($('pv-btn-exit')) {
    $('pv-btn-exit').addEventListener('click', async () => {
      stopStream();
      await api('/api/client-auth', { method: 'DELETE' }).catch(() => {});
      window.location.href = '/admin';
    });
  }

  $('refresh-btn').addEventListener('click', () => refreshState(false));

  $('open-add-phone-btn').addEventListener('click', () => {
    $('add-phone-panel').hidden = !$('add-phone-panel').hidden;
    if (!$('add-phone-panel').hidden) $('add-phone-input').focus();
  });
  $('cancel-add-phone-btn').addEventListener('click', () => { $('add-phone-panel').hidden = true; });
  $('add-phone-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const val = $('add-phone-input').value.trim();
    if (!val) return;
    const payload = val.toUpperCase().startsWith('SBX-') ? { licenseKey: val } : { pairingCode: val };
    try {
      const data = await api('/api/client-phones', { method: 'POST', json: payload });
      $('add-phone-input').value = '';
      $('add-phone-panel').hidden = true;
      applyAuthState(data);
      showToast('iPhone linked to your workspace!', 'ok');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('unlink-phone-btn').addEventListener('click', async () => {
    const p = selectedPhone();
    if (!p || p.isPrimary) return;
    try {
      const data = await api('/api/client-phones', { method: 'DELETE', json: { licenseId: p.licenseId } });
      applyAuthState(data);
      showToast('iPhone unlinked from workspace', 'ok');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('nav-vas-btn').addEventListener('click', async () => {
    state.mainMode = 'vas';
    renderAll();
    await loadVAs();
  });
  $('va-back-btn').addEventListener('click', () => {
    state.mainMode = 'phone';
    renderAll();
  });

  if ($('nav-media-btn')) {
    $('nav-media-btn').addEventListener('click', async () => {
      state.mainMode = 'media';
      renderAll();
      await loadMedia(true);
    });
  }
  if ($('media-back-btn')) {
    $('media-back-btn').addEventListener('click', () => {
      state.mainMode = 'phone';
      renderAll();
    });
  }
  if ($('media-refresh-btn')) {
    $('media-refresh-btn').addEventListener('click', () => loadMedia(false));
  }
  if ($('media-folder-form')) {
    $('media-folder-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const inp = $('media-folder-input');
      const name = inp.value.trim();
      if (!name) return;
      try {
        const res = await api('/api/media-folders', { method: 'POST', json: { name } });
        inp.value = '';
        if (res.folder?.id) state.media.selectedFolderId = res.folder.id;
        showToast(`Created folder "${name}"`, 'ok');
        await loadMedia(true);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
  if ($('media-file-input')) {
    $('media-file-input').addEventListener('change', async ev => {
      await uploadMediaFiles(ev.target.files);
      ev.target.value = '';
    });
  }
  if ($('media-dropzone')) {
    const dz = $('media-dropzone');
    dz.addEventListener('dragover', ev => { ev.preventDefault(); dz.classList.add('is-dragover'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('is-dragover'));
    dz.addEventListener('drop', async ev => {
      ev.preventDefault();
      dz.classList.remove('is-dragover');
      await uploadMediaFiles(ev.dataTransfer?.files);
    });
  }
  if ($('media-push-folder-btn')) {
    $('media-push-folder-btn').addEventListener('click', () => openMediaPushDrawer('folder'));
  }
  if ($('media-push-selected-btn')) {
    $('media-push-selected-btn').addEventListener('click', () => openMediaPushDrawer('selected'));
  }
  if ($('media-push-close')) {
    $('media-push-close').addEventListener('click', () => { $('media-push-drawer').hidden = true; });
  }
  if ($('media-push-form')) {
    $('media-push-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const licenseIds = Array.from($('media-push-phones').querySelectorAll('input:checked')).map(i => i.value);
      if (!licenseIds.length) { showToast('Select at least one iPhone', 'error'); return; }
      const albumName = $('media-push-album').value.trim();
      const stripExif = $('media-push-strip-exif').checked;
      const targetFiles = state.media.pushMode === 'selected'
        ? Array.from(state.media.selectedFileIds)
        : visibleMediaFiles().map(f => f.id);
      const btn = $('media-push-submit');
      btn.disabled = true;
      try {
        await api('/api/media-push', {
          method: 'POST',
          json: {
            folderId: state.media.selectedFolderId === 'all' ? '' : state.media.selectedFolderId,
            fileIds: targetFiles,
            licenseIds,
            albumName,
            stripExif,
          },
        });
        $('media-push-drawer').hidden = true;
        state.media.selectedFileIds.clear();
        showToast(`Queued ${targetFiles.length} file(s) → "${albumName}" Album on ${licenseIds.length} iPhone(s)!`, 'ok');
        await loadMedia(true);
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  $('view-tab-containers').addEventListener('click', ev => { state.phoneTab = 'containers'; renderAll(); blurAndFocusPhone(ev.currentTarget); });
  if ($('view-tab-gallery')) {
    $('view-tab-gallery').addEventListener('click', ev => { state.phoneTab = 'gallery'; renderAll(); blurAndFocusPhone(ev.currentTarget); });
  }
  $('view-tab-control').addEventListener('click', ev => { state.phoneTab = 'control'; renderAll(); blurAndFocusPhone(ev.currentTarget); });
  $('view-tab-proxies').addEventListener('click', ev => { state.phoneTab = 'proxies'; renderAll(); blurAndFocusPhone(ev.currentTarget); });

  // Side-by-side Live Gallery controls (right beside the live iPhone)
  if ($('studio-gallery-sync-btn')) {
    $('studio-gallery-sync-btn').addEventListener('click', ev => { loadMedia(false); blurAndFocusPhone(ev.currentTarget); });
  }
  if ($('studio-gallery-folder-form')) {
    $('studio-gallery-folder-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const inp = $('studio-gallery-folder-input');
      const name = inp.value.trim();
      if (!name) return;
      try {
        const res = await api('/api/media-folders', { method: 'POST', json: { name } });
        inp.value = '';
        if (res.folder?.id) state.media.selectedFolderId = res.folder.id;
        showToast(`Created folder "${name}"`, 'ok');
        await loadMedia(true);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
  if ($('studio-gallery-file-input')) {
    $('studio-gallery-file-input').addEventListener('change', async ev => {
      await uploadMediaFiles(ev.target.files);
      ev.target.value = '';
    });
  }
  if ($('studio-gallery-dropzone')) {
    const sdz = $('studio-gallery-dropzone');
    sdz.addEventListener('dragover', ev => { ev.preventDefault(); sdz.classList.add('is-dragover'); });
    sdz.addEventListener('dragleave', () => sdz.classList.remove('is-dragover'));
    sdz.addEventListener('drop', async ev => {
      ev.preventDefault();
      sdz.classList.remove('is-dragover');
      await uploadMediaFiles(ev.dataTransfer?.files);
    });
  }
  if ($('studio-gallery-push-all-btn')) {
    $('studio-gallery-push-all-btn').addEventListener('click', async ev => {
      const ids = visibleMediaFiles().map(f => f.id);
      await pushFilesToCurrentPhone(ids);
      blurAndFocusPhone(ev.currentTarget);
    });
  }
  if ($('studio-gallery-push-sel-btn')) {
    $('studio-gallery-push-sel-btn').addEventListener('click', async ev => {
      const ids = Array.from(state.media.selectedFileIds);
      await pushFilesToCurrentPhone(ids);
      blurAndFocusPhone(ev.currentTarget);
    });
  }

  // Quick Launch Apps grid (1-click open inside live iPhone)
  if ($('studio-app-launch-grid')) {
    $('studio-app-launch-grid').addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const kind = btn.getAttribute('data-launch-kind');
      const bundleId = btn.getAttribute('data-launch-bundle');
      const label = btn.textContent || 'app';
      if (kind) {
        if (!state.permissions.switchContainer) {
          showToast('Container/app launch is disabled for your VA role', 'error');
          return;
        }
        sendCmd({ type: 'squiddy_launch', appKind: kind }, `Opening ${label}…`);
      } else if (bundleId) {
        if (!state.permissions.control) {
          showToast('Remote control is disabled for your VA role', 'error');
          return;
        }
        sendCmd({ type: 'launch_app', bundleId }, `Opening ${label}…`);
      }
      blurAndFocusPhone(btn);
    });
  }

  // Live PC Keyboard Focus Pill & US / QWERTZ Layout Switch
  if ($('kb-focus-pill')) {
    $('kb-focus-pill').addEventListener('click', ev => {
      blurAndFocusPhone(ev.currentTarget);
      if (state.permissions.control) {
        showToast('PC keyboard ready — tap any iPhone field & type directly', 'ok');
      }
    });
  }
  if ($('kb-layout-switch')) {
    $('kb-layout-switch').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-kb-layout]');
      if (!btn) return;
      const next = btn.getAttribute('data-kb-layout') === 'qwertz' ? 'qwertz' : 'us';
      state.kbLayout = next;
      try { localStorage.setItem('sq_kb_layout', next); } catch { /* ignore */ }
      updateKbStatusUI();
      blurAndFocusPhone(btn);
      showToast(next === 'qwertz' ? 'iPhone keyboard: QWERTZ (Y/Z mapped)' : 'iPhone keyboard: US QWERTY', 'ok');
    });
  }

  $('container-filters').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-filter]');
    if (!btn) return;
    state.filter = btn.getAttribute('data-filter');
    for (const b of $('container-filters').querySelectorAll('.filter-pill')) {
      b.classList.toggle('is-active', b === btn);
    }
    renderContainers();
    blurAndFocusPhone(btn);
  });

  $('container-search').addEventListener('input', ev => {
    state.search = ev.target.value || '';
    renderContainers();
  });

  $('stream-toggle-btn').addEventListener('click', ev => {
    state.streamPaused = !state.streamPaused;
    if (state.streamPaused) {
      stopStream();
      $('stream-toggle-btn').textContent = 'Resume';
    } else {
      startStream();
      $('stream-toggle-btn').textContent = 'Pause';
    }
    blurAndFocusPhone(ev.currentTarget);
  });

  $('btn-wake').addEventListener('click', ev => { sendCmd({ type: 'button', button: 'wake' }, 'Wake signal sent'); blurAndFocusPhone(ev.currentTarget); });
  $('btn-screenshot').addEventListener('click', ev => { sendCmd({ type: 'button', button: 'screenshot' }, 'Screenshot saved to Photos'); blurAndFocusPhone(ev.currentTarget); });

  for (const btn of document.querySelectorAll('[data-hw]')) {
    btn.addEventListener('click', () => { sendCmd({ type: 'button', button: btn.getAttribute('data-hw') }); blurAndFocusPhone(btn); });
  }
  for (const btn of document.querySelectorAll('[data-key]')) {
    btn.addEventListener('click', () => { sendCmd({ type: 'key', key: btn.getAttribute('data-key') }); blurAndFocusPhone(btn); });
  }

  $('text-input-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const txt = $('remote-text-input').value;
    if (!txt) return;
    const norm = txt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (/^[\x20-\x7E\n\t]+$/.test(norm) && norm.length <= 512) {
      await sendCmd({ type: 'text', text: mapTextForKbLayout(norm) }, 'Typed text on iPhone');
    } else {
      await sendCmd({ type: 'set_clipboard', text: norm });
      await sendCmd({ type: 'key', key: 'paste' }, 'Sent to iPhone clipboard');
    }
    $('remote-text-input').value = '';
    blurAndFocusPhone($('remote-text-input'));
  });

  $('send-clipboard-btn').addEventListener('click', async () => {
    const txt = $('remote-text-input').value;
    if (!txt) return;
    await sendCmd({ type: 'set_clipboard', text: txt }, 'Copied to iPhone clipboard');
  });

  $('open-url-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const u = $('remote-url-input').value.trim();
    if (!u) return;
    await sendCmd({ type: 'open_url', url: u }, 'Opening URL on iPhone');
    $('remote-url-input').value = '';
  });

  $('va-invite-form').addEventListener('submit', async ev => {
    ev.preventDefault();
    const licenseIds = Array.from($('va-phone-checkboxes').querySelectorAll('input:checked')).map(i => i.value);
    try {
      const res = await api('/api/client-vas', {
        method: 'POST',
        json: {
          name: $('va-new-name').value.trim(),
          email: $('va-new-email').value.trim(),
          licenseIds,
          permissions: {
            control: $('va-perm-control').checked,
            switchContainer: $('va-perm-switch').checked,
            rotateProxy: $('va-perm-proxy').checked,
            pushMedia: $('va-perm-media') ? $('va-perm-media').checked : true,
          },
        },
      });
      state.lastInvite = res;
      $('inv-res-email').textContent = res.va.email;
      $('inv-res-code').textContent = res.accessCode;
      $('inv-res-url').textContent = res.inviteUrl;
      $('inv-res-mail-note').textContent = res.emailSent
        ? 'Invite email sent automatically.'
        : 'Copy the invite link or full message below and send it to your VA.';
      $('va-invite-result').hidden = false;
      $('va-new-name').value = '';
      $('va-new-email').value = '';
      await loadVAs();
      showToast(`Invited ${res.va.email}`, 'ok');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('copy-invite-link-btn').addEventListener('click', async () => {
    if (!state.lastInvite?.inviteUrl) return;
    await navigator.clipboard?.writeText(state.lastInvite.inviteUrl).catch(() => {});
    showToast('Invite link copied!', 'ok');
  });

  $('copy-invite-msg-btn').addEventListener('click', async () => {
    if (!state.lastInvite) return;
    const msg = `Squiddy Portal VA Access\nLogin: ${state.lastInvite.inviteUrl}\nEmail: ${state.lastInvite.va.email}\nAccess Code: ${state.lastInvite.accessCode}`;
    await navigator.clipboard?.writeText(msg).catch(() => {});
    showToast('Full invite message copied!', 'ok');
  });

  /* ---- Reusable 30 FPS Edge H.264 Streamer + Interactive Canvas (Wall & Guest Share) ---- */

  function formatCountdown(expiresAtSec, nowSec = Math.floor(Date.now() / 1000)) {
    const exp = Number(expiresAtSec || 0);
    if (!exp) return 'No expiry';
    const rem = exp - nowSec;
    if (rem <= 0) return 'Expired';
    if (rem < 60) return `${rem}s left`;
    if (rem < 3600) {
      const m = Math.floor(rem / 60);
      const s = rem % 60;
      return `${m}m ${String(s).padStart(2, '0')}s left`;
    }
    if (rem < 86400) {
      const h = Math.floor(rem / 3600);
      const m = Math.floor((rem % 3600) / 60);
      return `${h}h ${m}m left`;
    }
    const d = Math.floor(rem / 86400);
    const h = Math.floor((rem % 86400) / 3600);
    return `${d}d ${h}h left`;
  }

  function bindInteractiveCanvas(canvas, ripple, canControlFn, sendCmdFn, onFocusFn, isLiveWsFn) {
    let localDrag = null;
    let localLastTap = 0;
    let localWheelCool = 0;
    let lastMoveAt = 0;

    function norm(ev) {
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      return { x, y, px: ev.clientX - rect.left, py: ev.clientY - rect.top };
    }
    function showDot(px, py) {
      if (!ripple) return;
      ripple.style.left = `${px}px`;
      ripple.style.top = `${py}px`;
      ripple.hidden = false;
    }
    function hideDot() {
      if (ripple) ripple.hidden = true;
    }
    function rippleAt(px, py) {
      showDot(px, py);
      setTimeout(hideDot, 180);
    }

    canvas.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (onFocusFn) onFocusFn();
      if (!canControlFn()) return;
      canvas.focus();
      try { canvas.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
      const pt = norm(ev);
      const liveWs = Boolean(isLiveWsFn && isLiveWsFn());
      localDrag = { ...pt, time: performance.now(), id: ev.pointerId, liveWs };
      showDot(pt.px, pt.py);
      if (liveWs) {
        lastMoveAt = performance.now();
        sendCmdFn({ type: 'touch_down', x: Number(pt.x.toFixed(4)), y: Number(pt.y.toFixed(4)) });
      }
    });

    canvas.addEventListener('pointermove', ev => {
      if (!localDrag || localDrag.id !== ev.pointerId) return;
      const pt = norm(ev);
      showDot(pt.px, pt.py);
      if (!localDrag.liveWs) return;
      const now = performance.now();
      if (now - lastMoveAt < 16) return;
      lastMoveAt = now;
      sendCmdFn({ type: 'touch_move', x: Number(pt.x.toFixed(4)), y: Number(pt.y.toFixed(4)) });
    });

    const finishLocal = (ev, cancelled) => {
      if (!localDrag || localDrag.id !== ev.pointerId) return;
      const end = norm(ev);
      const dt = Math.round(performance.now() - localDrag.time);
      const dist = Math.hypot(end.px - localDrag.px, end.py - localDrag.py);
      const start = localDrag;
      localDrag = null;
      if (start.liveWs) {
        sendCmdFn({ type: 'touch_up', x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) });
        hideDot();
        return;
      }
      if (cancelled) { hideDot(); return; }
      rippleAt(end.px, end.py);
      if (dist >= 12) {
        sendCmdFn({
          type: 'swipe',
          x1: Number(start.x.toFixed(4)),
          y1: Number(start.y.toFixed(4)),
          x2: Number(end.x.toFixed(4)),
          y2: Number(end.y.toFixed(4)),
          ms: Math.max(90, Math.min(800, dt)),
        });
      } else if (dt >= 450) {
        sendCmdFn({
          type: 'long_press',
          x: Number(end.x.toFixed(4)),
          y: Number(end.y.toFixed(4)),
          ms: Math.min(2500, dt),
        });
      } else {
        const now = performance.now();
        if (now - localLastTap < 280) {
          localLastTap = 0;
          sendCmdFn({ type: 'double_tap', x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) });
        } else {
          localLastTap = now;
          sendCmdFn({ type: 'tap', x: Number(end.x.toFixed(4)), y: Number(end.y.toFixed(4)) });
        }
      }
    };

    canvas.addEventListener('pointerup', ev => finishLocal(ev, false));
    canvas.addEventListener('pointercancel', ev => finishLocal(ev, true));

    canvas.addEventListener('wheel', ev => {
      if (!canControlFn()) return;
      ev.preventDefault();
      const now = performance.now();
      if (now - localWheelCool < 110) return;
      localWheelCool = now;
      const down = ev.deltaY > 0;
      const mag = Math.max(0.18, Math.min(0.42, Math.abs(ev.deltaY) / 320));
      const y1 = down ? (0.5 + mag / 2) : (0.5 - mag / 2);
      const y2 = down ? (0.5 - mag / 2) : (0.5 + mag / 2);
      sendCmdFn({ type: 'swipe', x1: 0.5, y1: Number(y1.toFixed(4)), x2: 0.5, y2: Number(y2.toFixed(4)), ms: 95 });
    }, { passive: false });

    canvas.addEventListener('keydown', async ev => {
      if (!canControlFn() || ev.isComposing) return;
      const lower = (ev.key || '').toLowerCase();
      if (ev.metaKey || ev.ctrlKey) {
        if (ev.altKey || ev.shiftKey) return;
        if (lower === 'a') { ev.preventDefault(); sendCmdFn({ type: 'key', key: 'select_all' }); return; }
        if (lower === 'c') { ev.preventDefault(); sendCmdFn({ type: 'key', key: 'copy' }); return; }
        if (lower === 'x') { ev.preventDefault(); sendCmdFn({ type: 'key', key: 'cut' }); return; }
        if (lower === 'z') { ev.preventDefault(); sendCmdFn({ type: 'key', key: 'undo' }); return; }
        if (lower === 'v') {
          ev.preventDefault();
          try {
            const clip = await navigator.clipboard?.readText();
            if (clip) {
              const norm = clip.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
              sendCmdFn({ type: 'set_clipboard', text: norm });
              if (/^[\x20-\x7E\n\t]+$/.test(norm) && norm.length <= 512) {
                sendCmdFn({ type: 'text', text: mapTextForKbLayout(norm) });
              } else {
                sendCmdFn({ type: 'key', key: 'paste' });
              }
            }
          } catch { /* ignore */ }
          return;
        }
        return;
      }
      if (ev.altKey) return;
      const keyMap = {
        Enter: 'return',
        Backspace: 'backspace',
        Delete: 'forward_delete',
        Tab: 'tab',
        Escape: 'escape',
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      if (keyMap[ev.key]) {
        ev.preventDefault();
        sendCmdFn({ type: 'key', key: keyMap[ev.key] });
      } else if (ev.key && ev.key.length === 1) {
        ev.preventDefault();
        if (/^[\x20-\x7E]$/.test(ev.key)) {
          sendCmdFn({ type: 'text', text: mapTextForKbLayout(ev.key) });
        } else {
          sendCmdFn({ type: 'set_clipboard', text: ev.key });
          sendCmdFn({ type: 'key', key: 'paste' });
        }
      }
    });
  }

  function createPhoneStreamer({ canvas, overlay, overlayMsg, getRelayConfig, getHttpStreamUrl, onMetrics, onStatus, onRevoked }) {
    let active = false;
    let ws = null;
    let dec = null;
    let decConfigKey = '';
    let awaitingKey = true;
    let lastTsUs = 0;
    let pendingFrame = null;
    let rafId = 0;
    const idrTracker = { at: 0 };
    let abortCtrl = null;
    let seq = 0;
    let blobPending = null;
    let blobBusy = false;
    let fpsSamples = [];
    let transport = 'ws-h264';
    let lastW = 360;
    let lastH = 780;
    let decErrors = 0;
    let localWebCodecsBroken = browserLacksWebCodecs;
    let localJpegFallbackSentWs = null;

    function requestWsJpegFallback() {
      localWebCodecsBroken = true;
      closeDec();
      if (ws && ws.readyState === WebSocket.OPEN && localJpegFallbackSentWs !== ws) {
        localJpegFallbackSentWs = ws;
        try { ws.send(JSON.stringify({ type: 'cmd', cmd: { type: 'set_codec', codec: 'jpeg' } })); } catch { /* ignore */ }
      }
    }

    function flushPendingFrame() {
      rafId = 0;
      const frame = pendingFrame;
      pendingFrame = null;
      if (!frame) return;
      try {
        if (canvas && frame.displayWidth > 0 && frame.displayHeight > 0) {
          if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
            canvas.width = frame.displayWidth;
            canvas.height = frame.displayHeight;
            lastW = frame.displayWidth;
            lastH = frame.displayHeight;
          }
          const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
          ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
          if (overlay) overlay.hidden = true;
          record(frame.displayWidth, frame.displayHeight);
        }
      } finally {
        try { frame.close(); } catch { /* ignore */ }
      }
    }

    function closeDec() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (pendingFrame) { try { pendingFrame.close(); } catch {} pendingFrame = null; }
      if (dec) {
        try { dec.close(); } catch { /* ignore */ }
        dec = null;
      }
      decConfigKey = '';
      awaitingKey = true;
    }

    function ensureDec(codecStr, avcC, configKey) {
      if (localWebCodecsBroken || typeof window.VideoDecoder !== 'function' || typeof window.EncodedVideoChunk !== 'function') return null;
      if (dec && dec.state === 'configured' && (!configKey || decConfigKey === configKey)) return dec;
      if (!avcC || !configKey) return null;
      closeDec();
      try {
        dec = new window.VideoDecoder({
          output(frame) {
            decErrors = 0;
            if (pendingFrame) { try { pendingFrame.close(); } catch {} }
            pendingFrame = frame;
            if (!rafId) rafId = requestAnimationFrame(flushPendingFrame);
          },
          error() {
            closeDec();
            decErrors++;
            if (decErrors >= 6) {
              requestWsJpegFallback();
              return;
            }
            sendThrottledIdr(ws, idrTracker, false);
          },
        });
        const chosen = codecStr || 'avc1.4D401F';
        dec.configure({ codec: chosen, description: avcC, optimizeForLatency: true, hardwareAcceleration: 'prefer-hardware' });
        decConfigKey = configKey;
        awaitingKey = true;
        return dec;
      } catch {
        closeDec();
        decErrors++;
        if (decErrors >= 6) requestWsJpegFallback();
        return null;
      }
    }

    function record(w, h) {
      if (w > 0 && h > 0) { lastW = w; lastH = h; }
      const now = performance.now();
      fpsSamples.push(now);
      while (fpsSamples.length && now - fpsSamples[0] > 3000) fpsSamples.shift();
      const fps = (fpsSamples.length / 3).toFixed(1);
      if (onMetrics) onMetrics({ fps, transport, w: lastW, h: lastH });
    }

    function drainBlob() {
      if (blobBusy || !blobPending) return;
      const b = blobPending;
      blobPending = null;
      blobBusy = true;
      const u = URL.createObjectURL(b);
      const img = new Image();
      img.onload = () => {
        if (canvas && img.naturalWidth > 0 && img.naturalHeight > 0) {
          if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
          }
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          if (overlay) overlay.hidden = true;
          record(img.naturalWidth, img.naturalHeight);
        }
        URL.revokeObjectURL(u);
        blobBusy = false;
        if (blobPending) drainBlob();
      };
      img.onerror = () => {
        URL.revokeObjectURL(u);
        blobBusy = false;
        if (blobPending) drainBlob();
      };
      img.src = u;
    }

    function handleSQV1(buffer) {
      if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 17) return;
      const dv = new DataView(buffer);
      if (dv.getUint32(0, false) !== 0x53515631) return;
      const codec = dv.getUint8(4);
      const flags = dv.getUint8(5);
      const w = dv.getUint16(6, false);
      const h = dv.getUint16(8, false);
      const fSeq = dv.getUint32(12, false);
      const payload = new Uint8Array(buffer, 16);
      if (fSeq > 0) seq = fSeq;

      if (codec === 1) {
        if (localWebCodecsBroken) {
          requestWsJpegFallback();
          return;
        }
        const isKey = (flags & 1) !== 0;
        transport = 'ws-h264';
        const parsed = buildAvcCFromAnnexB(payload);
        if (!parsed.avccPayload) return;
        if (isKey) {
          const d = ensureDec(parsed.codec, parsed.avcC, parsed.configKey);
          if (!d) return;
        } else if (!dec || dec.state !== 'configured' || awaitingKey) {
          sendThrottledIdr(ws, idrTracker, false);
          return;
        }
        if (!dec || dec.state !== 'configured') return;
        if (dec.decodeQueueSize > 6 && !isKey) {
          awaitingKey = true;
          sendThrottledIdr(ws, idrTracker, false);
          return;
        }
        try {
          awaitingKey = false;
          let tsUs = Math.round(performance.now() * 1000);
          if (tsUs <= lastTsUs) tsUs = lastTsUs + 1000;
          lastTsUs = tsUs;
          dec.decode(new window.EncodedVideoChunk({ type: isKey ? 'key' : 'delta', timestamp: tsUs, data: parsed.avccPayload }));
        } catch {
          closeDec();
          decErrors++;
          if (decErrors >= 6) {
            requestWsJpegFallback();
            return;
          }
          sendThrottledIdr(ws, idrTracker, false);
        }
        return;
      }
      if (codec === 2) {
        transport = 'ws-jpeg';
        blobPending = new Blob([payload], { type: 'image/jpeg' });
        drainBlob();
      }
    }

    async function tryWsOnce() {
      let cfg = null;
      try { cfg = await getRelayConfig(); } catch (err) {
        if (err && err.revoked) {
          active = false;
          if (onRevoked) onRevoked(err.message || 'Link revoked or expired.');
          return 'revoked';
        }
        return false;
      }
      if (!active || !cfg?.configured || !cfg.wsUrl) return false;
      return await new Promise(resolve => {
        let settled = false;
        let everOpened = false;
        let wasRevoked = false;
        let openedAt = 0;
        let lastFrameAt = 0;
        let lastPongAt = 0;
        let phoneOnline = false;
        let stallStep = 0;
        const done = val => { if (!settled) { settled = true; resolve(val); } };
        const sock = new WebSocket(cfg.wsUrl);
        sock.binaryType = 'arraybuffer';
        ws = sock;
        const t = setTimeout(() => { if (!everOpened) { try { sock.close(); } catch {} done(false); } }, 4500);
        let pingT = null;
        let watchT = null;
        const sendPing = () => {
          if (sock.readyState === WebSocket.OPEN) {
            try { sock.send(JSON.stringify({ type: 'ping_phone', ts: Math.round(performance.now()) })); } catch { /* ignore */ }
          }
        };
        const sendWake = () => {
          if (sock.readyState === WebSocket.OPEN) {
            try { sock.send(JSON.stringify({ type: 'wake_phone' })); } catch { /* ignore */ }
          }
        };
        sock.onopen = () => {
          everOpened = true;
          openedAt = performance.now();
          stallStep = 0;
          clearTimeout(t);
          idrTracker.at = 0;
          decErrors = 0;
          localWebCodecsBroken = browserLacksWebCodecs;
          localJpegFallbackSentWs = null;
          if (onStatus) onStatus('warn', 'Edge connected · waiting for frame…');
          if (localWebCodecsBroken) {
            requestWsJpegFallback();
          } else {
            sendThrottledIdr(sock, idrTracker, true);
          }
          sendPing();
          pingT = setInterval(sendPing, 4500);
          watchT = setInterval(() => {
            if (!active || sock.readyState !== WebSocket.OPEN) return;
            const now = performance.now();
            if (lastFrameAt > openedAt) {
              stallStep = 0;
              const fSil = now - lastFrameAt;
              const pSil = lastPongAt > 0 ? (now - lastPongAt) : fSil;
              if (fSil >= 14000 && pSil >= 12000) {
                if (onStatus) onStatus('warn', 'Auto-reconnecting…');
                try { sock.close(4000, 'Stall recovery'); } catch { /* ignore */ }
              }
              return;
            }
            const waited = now - openedAt;
            if (waited >= 3200 && stallStep < 1) {
              stallStep = 1;
              sendWake();
              sendThrottledIdr(sock, idrTracker, true);
              sendPing();
            } else if (waited >= 6500 && stallStep < 2) {
              stallStep = 2;
              sendWake();
              if (phoneOnline && !localWebCodecsBroken) requestWsJpegFallback();
              if (onStatus) onStatus('warn', phoneOnline ? 'Waking iPhone display…' : 'Auto-reconnecting iPhone…');
            } else if (waited >= 11000 && stallStep < 3) {
              stallStep = 3;
              if (onStatus) onStatus('warn', 'Reconnecting stream…');
              try { sock.close(4000, 'Initial frame timeout'); } catch { /* ignore */ }
            }
          }, 1800);
        };
        sock.onmessage = ev => {
          if (ev.data instanceof ArrayBuffer) {
            lastFrameAt = performance.now();
            phoneOnline = true;
            handleSQV1(ev.data);
            return;
          }
          if (typeof ev.data === 'string') {
            try {
              const msg = JSON.parse(ev.data);
              if (msg.type === 'revoked') {
                wasRevoked = true;
                active = false;
                if (onRevoked) onRevoked(msg.error || 'This share link has been revoked.');
                try { sock.close(); } catch { /* ignore */ }
              } else if (msg.type === 'hello') {
                phoneOnline = Boolean(msg.phoneOnline);
                if (onStatus) onStatus('warn', phoneOnline ? 'Connected · loading screen…' : 'Phone reconnecting to Edge…');
                if (phoneOnline) sendThrottledIdr(sock, idrTracker, true);
              } else if (msg.type === 'pong' && !msg.edge) {
                lastPongAt = performance.now();
                phoneOnline = true;
              } else if (msg.type === 'phone_status') {
                phoneOnline = Boolean(msg.online);
                if (phoneOnline) {
                  openedAt = performance.now();
                  stallStep = 0;
                  if (onStatus) onStatus('warn', 'Phone online · loading screen…');
                  if (localWebCodecsBroken) requestWsJpegFallback();
                  else sendThrottledIdr(sock, idrTracker, true);
                } else if (onStatus) {
                  onStatus('warn', 'Phone reconnecting…');
                }
              } else if (msg.type === 'error' && msg.error) {
                if (onStatus) onStatus('warn', msg.error);
              }
            } catch { /* ignore */ }
          }
        };
        sock.onerror = () => { clearTimeout(t); clearInterval(pingT); clearInterval(watchT); done(false); };
        sock.onclose = ev => {
          clearTimeout(t);
          clearInterval(pingT);
          clearInterval(watchT);
          if (ws === sock) ws = null;
          closeDec();
          if (ev && ev.code === 4003) {
            wasRevoked = true;
            active = false;
            if (onRevoked) onRevoked('This share link has been revoked.');
            done('revoked');
            return;
          }
          done(wasRevoked ? 'revoked' : (ev && ev.code === 4000 ? false : everOpened));
        };
      });
    }

    let loopRunId = 0;

    async function loop(myRunId) {
      while (active && myRunId === loopRunId) {
        const res = await tryWsOnce();
        if (!active || myRunId !== loopRunId || res === 'revoked') break;
        if (res === true) {
          await new Promise(r => setTimeout(r, 400));
          continue;
        }
        // Fallback HTTP stream
        const httpUrl = getHttpStreamUrl ? getHttpStreamUrl(seq) : null;
        if (!httpUrl) {
          await new Promise(r => setTimeout(r, 1500));
          continue;
        }
        transport = 'http';
        abortCtrl = new AbortController();
        try {
          const resp = await fetch(httpUrl, { credentials: 'same-origin', signal: abortCtrl.signal });
          if (resp.status === 402) {
            active = false;
            if (onStatus) onStatus('warn', 'Squiddy Pro required');
            if (overlay && overlayMsg) {
              overlayMsg.textContent = `Squiddy Pro (+$${state.proPricePerPhone || 15}/mo) required for live screen.`;
              overlay.hidden = false;
            }
            break;
          }
          if (resp.status === 403 || resp.status === 401) {
            active = false;
            if (onRevoked) onRevoked('Access expired or revoked.');
            break;
          }
          if (resp.ok && resp.body) {
            const reader = resp.body.getReader();
            let buf = new Uint8Array(0);
            while (active && myRunId === loopRunId) {
              const { done, value } = await reader.read();
              if (done) break;
              if (!value?.byteLength) continue;
              const merged = new Uint8Array(buf.length + value.byteLength);
              merged.set(buf, 0);
              merged.set(value, buf.length);
              buf = merged;
              while (buf.length >= 12) {
                const dv = new DataView(buf.buffer, buf.byteOffset, 12);
                const s2 = dv.getUint32(0, false);
                const w2 = dv.getUint16(4, false);
                const h2 = dv.getUint16(6, false);
                const l2 = dv.getUint32(8, false);
                if (l2 < 64 || l2 > 500000) { buf = new Uint8Array(0); break; }
                if (buf.length < 12 + l2) break;
                const jpg = buf.slice(12, 12 + l2);
                buf = buf.slice(12 + l2);
                if (s2 > 0) seq = s2;
                if (w2 > 0 && h2 > 0) { lastW = w2; lastH = h2; }
                blobPending = new Blob([jpg], { type: 'image/jpeg' });
                drainBlob();
              }
            }
            continue;
          }
        } catch { /* retry */ }
        if (!active || myRunId !== loopRunId) break;
        await new Promise(r => setTimeout(r, 500));
      }
    }

    return {
      start() {
        if (active) return;
        active = true;
        const myRunId = ++loopRunId;
        if (overlay && overlayMsg) {
          overlayMsg.textContent = 'Connecting to 30 FPS Edge…';
          overlay.hidden = false;
        }
        loop(myRunId);
      },
      stop() {
        active = false;
        loopRunId += 1;
        if (ws) { try { ws.close(); } catch {} ws = null; }
        closeDec();
        if (abortCtrl) { try { abortCtrl.abort(); } catch {} abortCtrl = null; }
        blobPending = null;
      },
      isLiveWs() {
        return Boolean(ws && ws.readyState === WebSocket.OPEN);
      },
      sendCmd(cmd) {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify({ type: 'cmd', cmd })); return true; } catch { /* fallback */ }
        }
        return false;
      },
    };
  }

  /* ---- Multi-Phone Side-by-Side Wall (30 FPS Grid) ---- */

  const wallTiles = new Map(); // licenseId -> { root, streamer, phone, selectEl, fpsEl, dotEl }

  function stopWallStreams() {
    for (const entry of wallTiles.values()) {
      entry.streamer.stop();
    }
    wallTiles.clear();
    const grid = $('wall-grid');
    if (grid) grid.textContent = '';
  }

  async function sendPhoneCmd(phoneId, cmd, toastMsg, tileStreamer = null) {
    if (state.previewMode === 'demo') {
      showToast(toastMsg || `Demo: ${cmd.type}`, 'ok');
      return;
    }
    if (tileStreamer && tileStreamer.sendCmd(cmd)) {
      if (toastMsg) showToast(toastMsg, 'ok');
      return;
    }
    try {
      await api('/api/remote-cmd', { method: 'POST', json: { licenseId: phoneId, cmd } });
      if (toastMsg) showToast(toastMsg, 'ok');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderWallWorkspace() {
    const grid = $('wall-grid');
    if (!grid) return;
    grid.className = `wall-grid wall-cols-${state.wallCols}`;
    const visiblePhones = state.phones.filter(p => !state.wallOnlineOnly || p.online);
    if ($('wall-count-pill')) {
      const onlineCnt = visiblePhones.filter(p => p.online).length;
      $('wall-count-pill').textContent = `${visiblePhones.length} phone${visiblePhones.length === 1 ? '' : 's'} · ${onlineCnt} online`;
    }

    const visibleIds = new Set(visiblePhones.map(p => p.licenseId));
    for (const [id, entry] of wallTiles.entries()) {
      if (!visibleIds.has(id)) {
        entry.streamer.stop();
        entry.root.remove();
        wallTiles.delete(id);
      }
    }

    if (!visiblePhones.length) {
      grid.textContent = '';
      grid.appendChild(el('div', {
        class: 'empty-state',
        text: state.wallOnlineOnly ? 'No online iPhones right now. Turn off "Online only" or enable Connect to PC in Squiddy.' : 'No iPhones linked yet. Click "+ Pair" in the sidebar to link multiple iPhones.',
      }));
      return;
    }
    // Remove empty-state placeholder if tiles exist
    const emptyNode = grid.querySelector('.empty-state');
    if (emptyNode) emptyNode.remove();

    for (const p of visiblePhones) {
      const existing = wallTiles.get(p.licenseId);
      if (existing) {
        existing.phone = p;
        existing.dotEl.className = 'status-dot' + (p.online ? ' is-online' : '');
        existing.root.classList.toggle('is-focused', state.wallFocusedId === p.licenseId);
        if (p.online && p.proActive && state.previewMode !== 'demo') existing.streamer.start();
        else if (state.previewMode !== 'demo') existing.streamer.stop();
        // Keep active container select in sync without killing live stream
        const curActive = (p.containers || []).find(c => c.active)?.cid || '';
        if (existing.selectEl && existing.selectEl.dataset.sig !== `${(p.containers || []).length}:${curActive}`) {
          existing.selectEl.textContent = '';
          existing.selectEl.appendChild(el('option', { value: '', text: curActive ? 'Switch container…' : 'No active container' }));
          for (const c of (p.containers || [])) {
            const opt = el('option', { value: c.cid, text: `${c.active ? '● ' : ''}${c.name}` });
            if (c.active) opt.selected = true;
            existing.selectEl.appendChild(opt);
          }
          existing.selectEl.dataset.sig = `${(p.containers || []).length}:${curActive}`;
        }
        continue;
      }

      const canvas = el('canvas', { class: 'wall-canvas', width: '360', height: '780', tabindex: '0', 'aria-label': `Live screen ${p.deviceLabel}` });
      const overlayMsg = el('div', { class: 'overlay-msg', text: p.online ? 'Connecting 30 FPS Edge…' : 'Offline · turn on Connect to PC' });
      const overlay = el('div', { class: 'canvas-overlay' }, [overlayMsg]);
      const ripple = el('div', { class: 'tap-ripple', hidden: true });
      const dotEl = el('span', { class: 'status-dot' + (p.online ? ' is-online' : '') });
      const fpsEl = el('span', { class: 'wall-tile-fps', text: p.online ? 'Connecting…' : 'Offline' });

      const streamer = createPhoneStreamer({
        canvas,
        overlay,
        overlayMsg,
        getRelayConfig: async () => {
          if (state.previewMode === 'demo') return { configured: false };
          return await api(`/api/remote-relay-token?licenseId=${encodeURIComponent(p.licenseId)}`);
        },
        getHttpStreamUrl: afterSeq => `/api/remote-stream?licenseId=${encodeURIComponent(p.licenseId)}&afterSeq=${afterSeq}`,
        onMetrics: ({ fps, transport }) => {
          dotEl.className = 'status-dot is-online';
          const tag = transport === 'ws-h264' ? 'H.264' : (transport === 'ws-jpeg' ? 'WS' : 'HTTP');
          fpsEl.textContent = `${fps} fps · ${tag}`;
        },
        onStatus: (kind, txt) => {
          dotEl.className = 'status-dot' + (kind === 'warn' ? ' is-warn' : '');
          fpsEl.textContent = txt;
        },
      });

      const selectEl = el('select', { class: 'wall-container-select', 'aria-label': `Container for ${p.deviceLabel}` });
      const curActive = (p.containers || []).find(c => c.active)?.cid || '';
      selectEl.appendChild(el('option', { value: '', text: curActive ? 'Switch container…' : 'No active container' }));
      for (const c of (p.containers || [])) {
        const opt = el('option', { value: c.cid, text: `${c.active ? '● ' : ''}${c.name}` });
        if (c.active) opt.selected = true;
        selectEl.appendChild(opt);
      }
      selectEl.dataset.sig = `${(p.containers || []).length}:${curActive}`;
      selectEl.disabled = !state.permissions.switchContainer;
      selectEl.addEventListener('change', () => {
        const cid = selectEl.value;
        if (!cid) return;
        sendPhoneCmd(p.licenseId, { type: 'squiddy_activate', cid }, `Switching ${p.deviceLabel}…`, streamer);
      });

      const shareBtn = state.role === 'owner' && state.previewMode !== 'demo' && Boolean(p.proActive)
        ? el('button', { type: 'button', class: 'btn btn-ghost btn-xs', text: 'Share', onclick: () => openShareModal(p) })
        : null;

      const root = el('article', { class: 'wall-tile' + (state.wallFocusedId === p.licenseId ? ' is-focused' : '') }, [
        el('div', { class: 'wall-tile-head' }, [
          el('div', { class: 'wall-tile-title' }, [dotEl, el('span', { text: p.deviceLabel || p.model || 'iPhone' })]),
          fpsEl,
        ]),
        el('div', { class: 'wall-bezel' }, [
          el('div', { class: 'wall-canvas-stage' }, [canvas, overlay, ripple]),
        ]),
        el('div', { class: 'wall-tile-bar' }, [
          selectEl,
          el('div', { class: 'wall-tile-btns' }, [
            el('button', { type: 'button', class: 'btn btn-ghost btn-xs', text: 'Home', onclick: () => sendPhoneCmd(p.licenseId, { type: 'button', button: 'home' }, null, streamer) }),
            el('button', { type: 'button', class: 'btn btn-ghost btn-xs', text: 'Wake', onclick: () => sendPhoneCmd(p.licenseId, { type: 'button', button: 'wake' }, null, streamer) }),
            shareBtn,
            el('button', {
              type: 'button',
              class: 'btn btn-secondary btn-xs',
              text: 'Expand',
              onclick: () => {
                state.selectedPhoneId = p.licenseId;
                state.mainMode = 'phone';
                state.phoneTab = 'control';
                renderAll();
              },
            }),
          ]),
        ]),
      ]);

      bindInteractiveCanvas(
        canvas,
        ripple,
        () => {
          if (!state.permissions.control) { showToast('Touch control is disabled for your VA role', 'error'); return false; }
          return true;
        },
        cmd => sendPhoneCmd(p.licenseId, cmd, null, streamer),
        () => {
          state.wallFocusedId = p.licenseId;
          for (const [id, ent] of wallTiles.entries()) {
            ent.root.classList.toggle('is-focused', id === p.licenseId);
          }
        },
        () => state.previewMode !== 'demo' && streamer.isLiveWs()
      );

      grid.appendChild(root);
      wallTiles.set(p.licenseId, { root, streamer, phone: p, selectEl, fpsEl, dotEl });
      if (state.previewMode === 'demo') {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#11162a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 18px -apple-system, sans-serif';
        ctx.fillText(p.deviceLabel || 'Demo iPhone', 24, 60);
        ctx.fillStyle = '#8ef5aa';
        ctx.font = '500 13px -apple-system, sans-serif';
        ctx.fillText('Live phones stream 30 FPS H.264 here', 24, 92);
        overlay.hidden = true;
        fpsEl.textContent = 'Demo · 30 fps';
      } else if (!p.proActive) {
        overlayMsg.textContent = `Squiddy Pro (+$${state.proPricePerPhone || 15}/mo) required`;
        overlay.hidden = false;
        fpsEl.textContent = 'Standard';
      } else if (p.online) {
        streamer.start();
      }
    }
  }

  /* ---- Instant Share Links Manager (Owner only) ---- */

  let shareCountdownTimer = null;

  function openShareModal(phone) {
    if (!phone) return;
    state.shareModalPhoneId = phone.licenseId;
    state.lastShareCreated = null;
    $('share-modal-phone').textContent = `${phone.deviceLabel || phone.model || 'iPhone'} — anyone with the link can control this phone until expiry or revoke.`;
    $('share-created-box').hidden = true;
    $('share-label-input').value = '';
    $('share-modal').hidden = false;
    updateKbStatusUI();
    loadShareLinks(phone.licenseId);
    clearInterval(shareCountdownTimer);
    shareCountdownTimer = setInterval(() => {
      if (!$('share-modal').hidden) renderShareLinksList();
    }, 1000);
  }

  function closeShareModal() {
    $('share-modal').hidden = true;
    clearInterval(shareCountdownTimer);
    shareCountdownTimer = null;
    updateKbStatusUI();
  }

  async function loadShareLinks(licenseId) {
    try {
      const data = await api(`/api/share-links?licenseId=${encodeURIComponent(licenseId)}`);
      state.shareLinks = Array.isArray(data.shares) ? data.shares : [];
      renderShareLinksList();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderShareLinksList() {
    const box = $('share-links-list');
    if (!box) return;
    box.textContent = '';
    if (!state.shareLinks.length) {
      box.appendChild(el('div', { class: 'empty-state', text: 'No active share links for this iPhone yet.' }));
      return;
    }
    const now = Math.floor(Date.now() / 1000);
    for (const s of state.shareLinks) {
      const perms = [];
      if (s.permissions?.control) perms.push('Control');
      if (s.permissions?.switchContainer) perms.push('Switch Containers');
      const countdown = formatCountdown(s.expiresAt, now);
      box.appendChild(el('div', { class: 'share-link-row' }, [
        el('div', { class: 'share-link-info' }, [
          el('div', { class: 'share-link-title' }, [
            el('span', { text: s.label || 'Shared Link' }),
            el('code', { text: s.tokenPreview }),
            el('span', { class: 'pill ' + (countdown === 'Expired' ? 'pill-red' : 'pill-green'), text: countdown }),
          ]),
          el('div', { class: 'share-link-sub', text: `${perms.join(' · ') || 'View only'} · Opened ${s.accessCount || 0}×` }),
        ]),
        el('button', {
          type: 'button',
          class: 'btn btn-danger-ghost btn-xs',
          text: 'Revoke Now',
          onclick: async () => {
            try {
              const res = await api('/api/share-links', { method: 'DELETE', json: { id: s.id } });
              showToast(res.kickedViewers > 0 ? `Link revoked & disconnected ${res.kickedViewers} live viewer(s)` : 'Share link revoked', 'ok');
              await loadShareLinks(state.shareModalPhoneId);
            } catch (err) {
              showToast(err.message, 'error');
            }
          },
        }),
      ]));
    }
  }

  /* ---- Guest Shared Phone Mode (?share=shr_...) ---- */

  async function startGuestShareMode(shareToken) {
    $('auth-view').hidden = true;
    $('app-view').hidden = true;
    $('share-guest-view').hidden = false;

    const guestToast = (msg, kind = 'info') => {
      const bar = $('guest-toast-bar');
      bar.textContent = msg;
      bar.className = 'toast' + (kind === 'error' ? ' is-error' : kind === 'ok' ? ' is-ok' : '');
      bar.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { bar.hidden = true; }, 3500);
    };

    const showRevokedState = (title, msg) => {
      $('guest-control-layout').hidden = true;
      $('guest-error-card').hidden = false;
      $('guest-error-title').textContent = title;
      $('guest-error-msg').textContent = msg;
      $('guest-expiry-pill').className = 'pill pill-red';
      $('guest-expiry-pill').textContent = 'Revoked / Expired';
    };

    let guestData = null;
    let guestStreamer = null;
    let guestTimer = null;

    async function fetchGuestSession(isRefresh = false) {
      const q = `/api/share-session?token=${encodeURIComponent(shareToken)}${isRefresh ? '&refresh=1' : ''}`;
      const res = await fetch(q, { credentials: 'omit' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || 'This share link is invalid, expired, or has been revoked.');
        err.revoked = true;
        throw err;
      }
      return data;
    }

    async function sendGuestCmd(cmd, toastMsg) {
      if (guestStreamer && guestStreamer.sendCmd(cmd)) {
        if (toastMsg) guestToast(toastMsg, 'ok');
        return;
      }
      try {
        const res = await fetch('/api/share-cmd', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: shareToken, cmd }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 403 && /revoked|expired|invalid/i.test(data.error || '')) {
            if (guestStreamer) guestStreamer.stop();
            showRevokedState('Share Link Ended', data.error);
            return;
          }
          throw new Error(data.error || 'Command failed');
        }
        if (toastMsg) guestToast(toastMsg, 'ok');
      } catch (err) {
        guestToast(err.message, 'error');
      }
    }

    try {
      guestData = await fetchGuestSession();
    } catch (err) {
      showRevokedState('Share Link Unavailable', err.message);
      return;
    }

    const perms = guestData.share?.permissions || { control: true, switchContainer: false };
    $('guest-phone-name').textContent = guestData.phone?.deviceLabel || 'Shared iPhone';
    $('guest-share-label').textContent = guestData.share?.label ? `· ${guestData.share.label}` : '';
    $('guest-kb-box').hidden = !perms.control;
    $('guest-containers-box').hidden = !perms.switchContainer;
    if ($('guest-wake-btn')) $('guest-wake-btn').hidden = !perms.control;
    for (const btn of document.querySelectorAll('[data-guest-hw]')) {
      btn.hidden = !perms.control;
    }

    const refreshGuestContainersSoon = () => {
      for (const delay of [1600, 4500]) {
        setTimeout(async () => {
          try {
            const latest = await fetchGuestSession(true);
            if (latest && latest.phone) {
              guestData = latest;
              renderGuestContainers();
            }
          } catch { /* ignore transient refresh errors */ }
        }, delay);
      }
    };

    const renderGuestContainers = () => {
      if (!perms.switchContainer) return;
      const box = $('guest-containers-list');
      box.textContent = '';
      for (const c of (guestData.phone?.containers || [])) {
        box.appendChild(el('div', { class: 'quick-row' + (c.active ? ' is-active' : '') }, [
          el('span', { text: `${c.active ? '● ' : ''}${c.name}` }),
          el('button', {
            type: 'button',
            class: 'btn btn-xs ' + (c.active ? 'btn-secondary' : 'btn-primary'),
            text: c.active ? 'Active' : 'Activate',
            onclick: async ev => {
              const btn = ev.currentTarget;
              if (btn) { btn.disabled = true; btn.textContent = 'Switching…'; }
              await sendGuestCmd({ type: 'squiddy_activate', cid: c.cid }, `Activating ${c.name}…`);
              refreshGuestContainersSoon();
            },
          }),
        ]));
      }
    };
    renderGuestContainers();

    const expAt = Number(guestData.share?.expiresAt || 0);
    const updateExpiryPill = () => {
      const now = Math.floor(Date.now() / 1000);
      const text = formatCountdown(expAt, now);
      $('guest-expiry-pill').textContent = text;
      $('guest-expiry-pill').className = 'pill ' + (text === 'Expired' ? 'pill-red' : 'pill-green');
      if (expAt > 0 && now >= expAt) {
        clearInterval(guestTimer);
        if (guestStreamer) guestStreamer.stop();
        showRevokedState('Share Link Expired', 'The timer for this shared phone link has ended.');
      }
    };
    updateExpiryPill();
    if (expAt > 0) guestTimer = setInterval(updateExpiryPill, 1000);

    let initialRelay = guestData.relay || null;
    guestStreamer = createPhoneStreamer({
      canvas: $('guest-canvas'),
      overlay: $('guest-canvas-overlay'),
      overlayMsg: $('guest-canvas-overlay-msg'),
      getRelayConfig: async () => {
        if (initialRelay) {
          const r = initialRelay;
          initialRelay = null;
          return r;
        }
        const fresh = await fetchGuestSession(true);
        guestData = fresh;
        renderGuestContainers();
        return fresh.relay;
      },
      getHttpStreamUrl: afterSeq => `/api/share-stream?token=${encodeURIComponent(shareToken)}&afterSeq=${afterSeq}`,
      onMetrics: ({ fps, transport, w, h }) => {
        $('guest-stream-dot').className = 'status-dot is-online';
        const tag = transport === 'ws-h264' ? 'H.264 Edge' : (transport === 'ws-jpeg' ? 'WS Edge' : 'HTTP');
        $('guest-stream-status').textContent = `Live · ${fps} fps · ${tag} · ${w}×${h}`;
      },
      onStatus: (kind, txt) => {
        $('guest-stream-dot').className = 'status-dot' + (kind === 'warn' ? ' is-warn' : '');
        $('guest-stream-status').textContent = txt;
      },
      onRevoked: msg => {
        clearInterval(guestTimer);
        showRevokedState('Access Revoked', msg || 'The owner revoked this share link.');
      },
    });

    bindInteractiveCanvas(
      $('guest-canvas'),
      $('guest-tap-ripple'),
      () => {
        if (!perms.control) { guestToast('This share link is view-only.', 'error'); return false; }
        return true;
      },
      cmd => sendGuestCmd(cmd),
      null,
      () => Boolean(guestStreamer && guestStreamer.isLiveWs())
    );

    $('guest-wake-btn').addEventListener('click', () => sendGuestCmd({ type: 'button', button: 'wake' }, 'Wake sent'));
    $('guest-reconnect-btn').addEventListener('click', () => { guestStreamer.stop(); guestStreamer.start(); });
    for (const btn of document.querySelectorAll('[data-guest-hw]')) {
      btn.addEventListener('click', () => sendGuestCmd({ type: 'button', button: btn.getAttribute('data-guest-hw') }));
    }
    for (const btn of document.querySelectorAll('[data-guest-key]')) {
      btn.addEventListener('click', () => sendGuestCmd({ type: 'key', key: btn.getAttribute('data-guest-key') }));
    }
    $('guest-text-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const txt = $('guest-text-input').value;
      if (!txt) return;
      const norm = txt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      if (/^[\x20-\x7E\n\t]+$/.test(norm) && norm.length <= 512) {
        await sendGuestCmd({ type: 'text', text: mapTextForKbLayout(norm) }, 'Typed on iPhone');
      } else {
        await sendGuestCmd({ type: 'set_clipboard', text: norm });
        await sendGuestCmd({ type: 'key', key: 'paste' }, 'Sent to iPhone clipboard');
      }
      $('guest-text-input').value = '';
    });
    $('guest-clipboard-btn').addEventListener('click', async () => {
      const txt = $('guest-text-input').value;
      if (!txt) return;
      await sendGuestCmd({ type: 'set_clipboard', text: txt }, 'Copied to iPhone clipboard');
    });

    guestStreamer.start();
  }

  /* ---- Multi-Phone Wall & Share Modal Listeners ---- */

  if ($('nav-studio-btn')) {
    $('nav-studio-btn').addEventListener('click', () => {
      state.mainMode = 'phone';
      renderAll();
    });
  }
  if ($('quality-switch')) {
    $('quality-switch').addEventListener('click', ev => {
      if (!state.permissions.control) {
        showToast('Read-only permission — cannot change stream quality', 'error');
        return;
      }
      const btn = ev.target.closest('[data-quality]');
      if (!btn) return;
      const q = btn.getAttribute('data-quality');
      if (!['eco', 'speed', 'balanced', 'crisp'].includes(q)) return;
      state.streamQuality = q;
      const cur = selectedPhone();
      if (cur) cur.quality = q;
      for (const b of $('quality-switch').querySelectorAll('[data-quality]')) {
        b.classList.toggle('is-active', b === btn);
      }
      const label = q === 'eco'
        ? 'Lite 360p (Ultra-Low Bandwidth)'
        : q === 'speed'
          ? '45 FPS Ultra-Smooth Low-Latency'
          : q === 'crisp'
            ? '720p Crisp HD'
            : 'Auto 35 FPS Adaptive';
      sendCmd({ type: 'set_quality', quality: q }, label);
      blurAndFocusPhone(btn);
    });
  }
  if ($('phone-pair-pill')) {
    $('phone-pair-pill').style.cursor = 'pointer';
    $('phone-pair-pill').title = 'Click to copy pairing code';
    $('phone-pair-pill').addEventListener('click', async () => {
      const p = selectedPhone();
      if (!p?.pairingCode) return;
      await navigator.clipboard?.writeText(p.pairingCode).catch(() => {});
      showToast(`Copied ${p.pairingCode}`, 'ok');
    });
  }
  if ($('nav-wall-btn')) {
    $('nav-wall-btn').addEventListener('click', () => {
      state.mainMode = 'wall';
      renderAll();
    });
  }
  if ($('wall-back-btn')) {
    $('wall-back-btn').addEventListener('click', () => {
      state.mainMode = 'phone';
      renderAll();
    });
  }
  if ($('wall-cols-group')) {
    $('wall-cols-group').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-wall-cols]');
      if (!btn) return;
      state.wallCols = btn.getAttribute('data-wall-cols') || 'auto';
      for (const b of $('wall-cols-group').querySelectorAll('[data-wall-cols]')) {
        b.classList.toggle('is-active', b === btn);
      }
      renderWallWorkspace();
    });
  }
  if ($('wall-online-only')) {
    $('wall-online-only').addEventListener('change', ev => {
      state.wallOnlineOnly = Boolean(ev.target.checked);
      renderWallWorkspace();
    });
  }
  if ($('wall-wake-all-btn')) {
    $('wall-wake-all-btn').addEventListener('click', () => {
      let sent = 0;
      for (const [id, ent] of wallTiles.entries()) {
        if (ent.phone?.online) {
          sendPhoneCmd(id, { type: 'button', button: 'wake' }, null, ent.streamer);
          sent++;
        }
      }
      showToast(sent ? `Wake sent to ${sent} iPhone(s)` : 'No online iPhones to wake', sent ? 'ok' : 'info');
    });
  }
  if ($('open-share-btn')) {
    $('open-share-btn').addEventListener('click', () => openShareModal(selectedPhone()));
  }
  if ($('control-share-btn')) {
    $('control-share-btn').addEventListener('click', () => openShareModal(selectedPhone()));
  }
  if ($('share-modal-close')) {
    $('share-modal-close').addEventListener('click', closeShareModal);
  }
  if ($('share-modal')) {
    $('share-modal').addEventListener('click', ev => {
      if (ev.target === $('share-modal')) closeShareModal();
    });
  }
  if ($('share-create-form')) {
    $('share-create-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      if (!state.shareModalPhoneId) return;
      const btn = $('share-create-submit');
      btn.disabled = true;
      try {
        const ttlSeconds = Number($('share-ttl-select').value || '3600');
        const res = await api('/api/share-links', {
          method: 'POST',
          json: {
            licenseId: state.shareModalPhoneId,
            label: $('share-label-input').value.trim(),
            ttlSeconds,
            permissions: {
              control: $('share-perm-control').checked,
              switchContainer: $('share-perm-switch').checked,
            },
          },
        });
        state.lastShareCreated = res;
        $('share-created-url').textContent = res.shareUrl;
        $('share-open-created-btn').href = res.shareUrl;
        $('share-created-meta').textContent = res.share.expiresAt
          ? `Expires: ${new Date(res.share.expiresAt * 1000).toLocaleString()} (${formatCountdown(res.share.expiresAt)})`
          : 'No expiry — valid until you click Revoke Now.';
        $('share-created-box').hidden = false;
        $('share-label-input').value = '';
        await loadShareLinks(state.shareModalPhoneId);
        showToast('Share link created!', 'ok');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }
  if ($('share-copy-created-btn')) {
    $('share-copy-created-btn').addEventListener('click', async () => {
      if (!state.lastShareCreated?.shareUrl) return;
      await navigator.clipboard?.writeText(state.lastShareCreated.shareUrl).catch(() => {});
      showToast('Share link copied to clipboard!', 'ok');
    });
  }

  /* ---- AI Agent / MCP Panel (Squiddy Pro · Owner only) ---- */

  const MCP_TOOL_CATALOG = [
    { name: 'list_phones', readOnly: true, desc: 'List linked iPhones, online & Pro status, active container' },
    { name: 'list_containers', readOnly: true, desc: 'Inspect containers, spoofed device, proxy IP & Anti-Ban Shield' },
    { name: 'screenshot', readOnly: true, desc: 'Wake stream & return live JPEG screen image to AI vision' },
    { name: 'list_media', readOnly: true, desc: 'Browse Content Drive folders, photos, videos & transfer jobs' },
    { name: 'wait', readOnly: true, desc: 'Safe 1–15s pacing pause while apps open or videos upload' },
    { name: 'activate_container', readOnly: false, desc: 'Switch active container (optional requireGreenShield guard)' },
    { name: 'launch_app', readOnly: false, desc: 'Open IG, Threads, TikTok, Reddit, FB, X or Private Browser' },
    { name: 'rotate_proxy', readOnly: false, desc: 'Rotate mobile proxy IP + sync GPS/timezone between accounts' },
    { name: 'tap', readOnly: false, desc: 'Tap, double-tap or long-press normalized (x, y) coordinates' },
    { name: 'swipe', readOnly: false, desc: 'Swipe / scroll feeds across normalized (x1, y1 → x2, y2)' },
    { name: 'type_text', readOnly: false, desc: 'Type text straight into the focused iOS input field' },
    { name: 'press_key', readOnly: false, desc: 'Press Return, Backspace, Tab, Escape or arrow keys' },
    { name: 'press_button', readOnly: false, desc: 'Hardware buttons: Home, App Switcher, Wake, Lock, Volume' },
    { name: 'set_clipboard', readOnly: false, desc: 'Send long captions/hashtags straight to iPhone clipboard' },
    { name: 'open_url', readOnly: false, desc: 'Open any https:// link directly on the iPhone' },
    { name: 'push_media_to_phone', readOnly: false, desc: 'Push Drive folder/files into iOS Photos album (EXIF stripped)' },
  ];

  async function loadMcpConfig() {
    if (state.role !== 'owner') return;
    try {
      const data = await api('/api/mcp-config');
      state.mcp.loaded = true;
      state.mcp.configured = Boolean(data.configured);
      state.mcp.endpointUrl = data.endpointUrl || `${window.location.origin}/api/mcp`;
      state.mcp.scope = data.scope === 'read_only' ? 'read_only' : 'full';
      state.mcp.maskedToken = data.maskedToken || '';
      state.mcp.createdAt = Number(data.createdAt || 0);
      state.mcp.lastUsedAt = Number(data.lastUsedAt || 0);
      state.mcp.callCount = Number(data.callCount || 0);
      if (typeof data.workspaceHasPro === 'boolean') state.workspaceHasPro = data.workspaceHasPro;
      renderMcpWorkspace();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function buildMcpSnippet(kind) {
    const endpoint = state.mcp.endpointUrl || `${window.location.origin}/api/mcp`;
    const tok = state.mcp.revealedToken || 'sqmcp_YOUR_TOKEN_HERE';
    if (kind === 'http') {
      return [
        `Server URL:  ${endpoint}`,
        'Transport:   Streamable HTTP (MCP 2025-03-26)',
        'Auth Type:   Bearer Token',
        `Header:      Authorization: Bearer ${tok}`,
      ].join('\n');
    }
    if (kind === 'curl') {
      return [
        `curl -sS -X POST "${endpoint}" \\`,
        '  -H "Content-Type: application/json" \\',
        `  -H "Authorization: Bearer ${tok}" \\`,
        '  -d \'{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_phones","arguments":{}}}\'',
      ].join('\n');
    }
    return JSON.stringify({
      mcpServers: {
        squiddy: {
          url: endpoint,
          headers: {
            Authorization: `Bearer ${tok}`,
          },
        },
      },
    }, null, 2);
  }

  function renderMcpWorkspace() {
    if (!$('mcp-workspace')) return;
    const hasPro = Boolean(state.workspaceHasPro || state.adminPreview);
    const configured = Boolean(state.mcp.configured);
    const isReadOnly = state.mcp.scope === 'read_only';

    $('mcp-pro-banner').hidden = hasPro;
    $('mcp-endpoint-code').textContent = state.mcp.endpointUrl || `${window.location.origin}/api/mcp`;
    $('mcp-masked-token').textContent = configured ? (state.mcp.maskedToken || 'sqmcp_••••') : 'No active token';

    const statusPill = $('mcp-status-pill');
    if (configured && hasPro) {
      statusPill.className = 'pill pill-green';
      statusPill.textContent = isReadOnly ? 'Active · Read-Only' : 'Active · Full Control';
    } else if (!hasPro) {
      statusPill.className = 'pill pill-amber';
      statusPill.textContent = 'Squiddy Pro Required';
    } else {
      statusPill.className = 'pill pill-muted';
      statusPill.textContent = 'Not Configured';
    }

    const scopePill = $('mcp-scope-pill');
    scopePill.className = 'pill ' + (isReadOnly ? 'pill-amber' : 'pill-accent');
    scopePill.textContent = isReadOnly ? 'Read-Only' : 'Full Control';

    const usageMeta = $('mcp-usage-meta');
    if (configured && state.mcp.callCount > 0) {
      const ago = state.mcp.lastUsedAt ? Math.max(0, Math.floor(Date.now() / 1000) - state.mcp.lastUsedAt) : 0;
      const agoTxt = ago < 60 ? `${ago}s ago` : ago < 3600 ? `${Math.floor(ago / 60)}m ago` : `${Math.floor(ago / 3600)}h ago`;
      usageMeta.textContent = `${state.mcp.callCount} calls · last ${agoTxt}`;
    } else if (configured) {
      usageMeta.textContent = 'Ready for first AI call';
    } else {
      usageMeta.textContent = '';
    }

    $('mcp-scope-full').classList.toggle('is-active', !isReadOnly);
    $('mcp-scope-readonly').classList.toggle('is-active', isReadOnly);
    $('mcp-scope-full').disabled = !hasPro;
    $('mcp-scope-readonly').disabled = !hasPro;

    const genBtn = $('mcp-generate-btn');
    genBtn.textContent = configured ? 'Regenerate Token' : 'Generate Token';
    genBtn.disabled = !hasPro;
    $('mcp-revoke-btn').hidden = !configured;

    $('mcp-token-reveal').hidden = !state.mcp.revealedToken;
    if (state.mcp.revealedToken) {
      $('mcp-revealed-token').textContent = state.mcp.revealedToken;
    }

    const hints = {
      json: 'Paste into Claude Desktop (claude_desktop_config.json), Claude Code, Cursor, Windsurf, or Antigravity MCP settings.',
      http: 'Use in Claude.ai Custom Connectors, ChatGPT Developer Mode MCP, n8n MCP Client, or any HTTP agent framework.',
      curl: 'Verify connectivity from your terminal or wire straight into Grok / xAI / OpenAI Python agents.',
    };
    $('mcp-snippet-hint').textContent = hints[state.mcp.clientTab] || hints.json;
    $('mcp-snippet-code').textContent = buildMcpSnippet(state.mcp.clientTab);
    for (const b of document.querySelectorAll('[data-mcp-client]')) {
      b.classList.toggle('is-active', b.getAttribute('data-mcp-client') === state.mcp.clientTab);
    }

    const list = $('mcp-tools-list');
    list.textContent = '';
    for (const t of MCP_TOOL_CATALOG) {
      const locked = isReadOnly && !t.readOnly;
      list.appendChild(el('div', { class: 'mcp-tool-chip' + (locked ? ' is-locked' : '') }, [
        el('div', { class: 'mcp-tool-head' }, [
          el('span', { class: 'mcp-tool-name', text: t.name }),
          el('span', {
            class: 'pill ' + (t.readOnly ? 'pill-green' : (locked ? 'pill-muted' : 'pill-accent')),
            text: t.readOnly ? 'Read' : (locked ? 'Blocked' : 'Control'),
          }),
        ]),
        el('div', { class: 'mcp-tool-desc', text: t.desc }),
      ]));
    }
  }

  if ($('nav-mcp-btn')) {
    $('nav-mcp-btn').addEventListener('click', async () => {
      state.mainMode = 'mcp';
      renderAll();
      await loadMcpConfig();
    });
  }
  if ($('mcp-back-btn')) {
    $('mcp-back-btn').addEventListener('click', () => {
      state.mainMode = 'phone';
      renderAll();
    });
  }
  if ($('mcp-generate-btn')) {
    $('mcp-generate-btn').addEventListener('click', async () => {
      if (state.mcp.configured && !window.confirm('Regenerate your MCP token? Any existing Claude/Cursor/n8n connection using the old token will disconnect immediately.')) {
        return;
      }
      const btn = $('mcp-generate-btn');
      btn.disabled = true;
      try {
        const res = await api('/api/mcp-token', { method: 'POST', json: { scope: state.mcp.scope } });
        state.mcp.revealedToken = res.token || '';
        if (res.config) {
          state.mcp.configured = Boolean(res.config.configured);
          state.mcp.maskedToken = res.config.maskedToken || '';
          state.mcp.scope = res.config.scope || state.mcp.scope;
          state.mcp.callCount = 0;
          state.mcp.lastUsedAt = 0;
        }
        renderMcpWorkspace();
        showToast('MCP Bearer token generated — copy it now!', 'ok');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = !Boolean(state.workspaceHasPro || state.adminPreview);
      }
    });
  }
  if ($('mcp-revoke-btn')) {
    $('mcp-revoke-btn').addEventListener('click', async () => {
      if (!window.confirm('Revoke your MCP token now? Connected AI agents will immediately lose access.')) return;
      try {
        await api('/api/mcp-token', { method: 'DELETE' });
        state.mcp.configured = false;
        state.mcp.maskedToken = '';
        state.mcp.revealedToken = '';
        state.mcp.callCount = 0;
        state.mcp.lastUsedAt = 0;
        renderMcpWorkspace();
        showToast('MCP token revoked', 'ok');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
  if ($('mcp-scope-group')) {
    $('mcp-scope-group').addEventListener('click', async ev => {
      const btn = ev.target.closest('[data-mcp-scope]');
      if (!btn || btn.disabled) return;
      const nextScope = btn.getAttribute('data-mcp-scope');
      if (!['full', 'read_only'].includes(nextScope) || nextScope === state.mcp.scope) return;
      if (!state.mcp.configured) {
        state.mcp.scope = nextScope;
        renderMcpWorkspace();
        return;
      }
      try {
        const res = await api('/api/mcp-token', { method: 'PATCH', json: { scope: nextScope } });
        state.mcp.scope = res.config?.scope || nextScope;
        renderMcpWorkspace();
        showToast(`MCP scope switched to ${state.mcp.scope === 'read_only' ? 'Read-Only' : 'Full Control'}`, 'ok');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }
  if ($('mcp-client-tabs')) {
    $('mcp-client-tabs').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-mcp-client]');
      if (!btn) return;
      state.mcp.clientTab = btn.getAttribute('data-mcp-client') || 'json';
      renderMcpWorkspace();
    });
  }
  if ($('mcp-copy-token-btn')) {
    $('mcp-copy-token-btn').addEventListener('click', async () => {
      if (!state.mcp.revealedToken) return;
      await navigator.clipboard?.writeText(state.mcp.revealedToken).catch(() => {});
      showToast('MCP token copied!', 'ok');
    });
  }
  if ($('mcp-dismiss-reveal-btn')) {
    $('mcp-dismiss-reveal-btn').addEventListener('click', () => {
      state.mcp.revealedToken = '';
      renderMcpWorkspace();
    });
  }
  if ($('mcp-copy-endpoint-btn')) {
    $('mcp-copy-endpoint-btn').addEventListener('click', async () => {
      await navigator.clipboard?.writeText(state.mcp.endpointUrl || `${window.location.origin}/api/mcp`).catch(() => {});
      showToast('MCP endpoint copied!', 'ok');
    });
  }
  if ($('mcp-copy-snippet-btn')) {
    $('mcp-copy-snippet-btn').addEventListener('click', async () => {
      await navigator.clipboard?.writeText(buildMcpSnippet(state.mcp.clientTab)).catch(() => {});
      showToast('MCP config copied to clipboard!', 'ok');
    });
  }

  /* ---- Automatic network / wake / tab-return self-healing ---- */
  function healLiveStreamsOnResume() {
    if (!state.authenticated || state.previewMode === 'demo' || state.streamPaused) return;
    if (state.mainMode === 'phone') {
      const p = selectedPhone();
      if (!p || !p.proActive) return;
      if (!streamLoopActive) {
        startStream();
        return;
      }
      if (relayWs && relayWs.readyState === WebSocket.OPEN) {
        try { relayWs.send(JSON.stringify({ type: 'wake_phone' })); } catch { /* ignore */ }
        sendThrottledIdr(relayWs, mainIdrTracker, true);
      } else if (relayWs && relayWs.readyState !== WebSocket.CONNECTING) {
        try { relayWs.close(4000, 'Resume reconnect'); } catch { /* ignore */ }
      }
    }
    refreshState(true).catch(() => {});
  }
  window.addEventListener('online', healLiveStreamsOnResume);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') healLiveStreamsOnResume();
  });

  /* ---- Init ---- */
  setupCanvasInput();
  const params = new URLSearchParams(window.location.search);
  const shareTokenParam = params.get('share');
  if (shareTokenParam && shareTokenParam.startsWith('shr_')) {
    startGuestShareMode(shareTokenParam);
    return;
  }
  const preEmail = params.get('vaEmail');
  const preCode = params.get('vaCode');
  if (preEmail || preCode) {
    setAuthMode('va');
    if (preEmail) $('va-email-input').value = preEmail;
    if (preCode) $('va-code-input').value = preCode;
  }

  refreshState(true);
})();
