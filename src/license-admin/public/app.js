import { clearDiagnosticHistory, presentDiagnosticHistory } from './admin-diagnostics.js';
import { clearRemoteSupport, presentRemoteSupport } from './admin-support.js';

const $ = id => document.getElementById(id);

const VIEWS = {
  'active-subs': { title: 'Active Subscriptions', status: 'active', plan: 'subscription' },
  grace: { title: '24-Hour Grace Period', status: 'grace', plan: 'all' },
  expiring: { title: 'Expiring ≤ 3 days', status: 'expiring', plan: 'all' },
  expiring7d: { title: 'Churn Radar · Due ≤ 7 days', status: 'expiring7d', plan: 'all' },
  'active-lifetime': { title: 'Active Lifetime', status: 'active', plan: 'lifetime' },
  pro: { title: 'Squiddy Pro Keys', status: 'pro', plan: 'all' },
  expired: { title: 'Expired Subscriptions', status: 'expired', plan: 'all' },
  suspended: { title: 'Paused Subscriptions', status: 'suspended', plan: 'all' },
  unactivated: { title: 'Unactivated Keys', status: 'unactivated', plan: 'all' },
  revoked: { title: 'Revoked Keys', status: 'revoked', plan: 'all' },
  all: { title: 'All Licenses', status: 'all', plan: 'all' },
};

let csrfToken = '', offset = 0, total = 0, records = [], summary = null, groups = [], newKeys = [], lastCreatedMeta = null;
let requestPending = false, activeView = 'active-subs', activeGroup = '', searchQuery = '', searchTimer, noticeTimer;
let activeManageId = null, totpRequired = false;
let monthlyPrice = Number(localStorage.getItem('squiddy.mrr.price') || 69);
if (!Number.isFinite(monthlyPrice) || monthlyPrice <= 0) monthlyPrice = 69;

function notify(message, error = false) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  $('notice').classList.toggle('error', error);
  $('notice').hidden = false;
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, error ? 10000 : 5000);
}

function clearKeys() {
  newKeys = [];
  lastCreatedMeta = null;
  $('keys-output').value = '';
  $('new-keys').hidden = true;
}

function closeHistory() {
  const dlg = $('history-dialog');
  if (dlg && dlg.open) dlg.close();
}

function closeManage() {
  activeManageId = null;
  const dlg = $('manage-dialog');
  if (dlg && dlg.open) dlg.close();
}

function showLogin() {
  clearRemoteSupport();
  clearDiagnosticHistory();
  closeHistory();
  closeManage();
  csrfToken = '';
  clearKeys();
  records = [];
  summary = null;
  $('license-rows').replaceChildren();
  $('dashboard').hidden = true;
  $('login-panel').hidden = false;
  $('logout').hidden = true;
  $('refresh').hidden = true;
  $('loading').hidden = true;
  if ($('totp-label')) {
    $('totp-label').hidden = !totpRequired;
    $('totp').required = totpRequired;
    $('totp').value = '';
  }
}

async function api(path, body) {
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== 'login') showLogin();
    const retry = response.status === 429 ? ` Try again in ${response.headers.get('retry-after') || '60'} seconds.` : '';
    throw new Error((data.error || 'Request failed') + retry);
  }
  return data;
}

function dateLabel(value) {
  return value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

function shortDate(value) {
  return value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
}

function planLabel(record) {
  if (record.lifetime) return 'Lifetime';
  const map = { monthly: 'Monthly', weekly: 'Weekly', quarterly: 'Quarterly', yearly: 'Yearly', custom: `${record.days}d plan` };
  return map[record.plan] || `${record.days}d plan`;
}

function formatDurationShort(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d >= 1) return `${d}d ${h}h`;
  if (h >= 1) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

function statusLabel(record) {
  if (record.status === 'grace' || record.inGracePeriod) return 'Grace 24h';
  if (record.expiringSoon) return 'Expiring soon';
  if (record.status === 'suspended') return 'Paused';
  return record.status;
}

function remainingText(record) {
  if (record.lifetime) return 'Never expires';
  if (record.status === 'unactivated') return `${record.days}d starts on first activation`;
  if (record.status === 'grace' || record.inGracePeriod) {
    const left = record.graceEndsAt ? Math.max(0, Math.floor((Date.parse(record.graceEndsAt) - Date.now()) / 1000)) : (record.graceSecondsRemaining || 0);
    return `Turns off in ${formatDurationShort(left)}${record.renewalCount ? ` · Renewals: ${record.renewalCount}` : ''}`;
  }
  if (record.status === 'expired') return `Expired · Renewals: ${record.renewalCount || 0}`;
  if (record.status === 'revoked') return 'Access revoked';
  if (record.status === 'suspended') return `Paused (${record.daysRemaining}d saved)`;
  if (record.expiringSoon && record.expiresAt) {
    const left = Math.max(0, Math.floor((Date.parse(record.expiresAt) - Date.now()) / 1000));
    return `${formatDurationShort(left)} left${record.renewalCount ? ` · Renewals: ${record.renewalCount}` : ''}`;
  }
  return `${record.daysRemaining} day${record.daysRemaining === 1 ? '' : 's'} left${record.renewalCount ? ` · Renewals: ${record.renewalCount}` : ''}`;
}

function showHistory(record) {
  closeManage();
  $('history-title').textContent = `History · ${record.note || record.maskedKey}`;
  $('history-subtitle').textContent = `${record.maskedKey} · Created ${dateLabel(record.createdAt)} · Renewals: ${record.renewalCount || 0}`;
  const lines = (record.history || []).map(ev => `${dateLabel(ev.date)}  [${ev.type}]  ${ev.detail}`);
  $('history-body').textContent = lines.length ? lines.join('\n') : 'No subscription changes recorded yet.';
  $('history-dialog').showModal();
}

function makeButton(label, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  if (className) btn.className = className;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function buildTelegramMessage(key, record) {
  const planDesc = record.lifetime ? 'Lifetime access' : `${record.days || 30}-day subscription (starts on first activation)`;
  return `Your Squiddy License (${planDesc}):\n\n${key}\n\nInstall guide (Palera1n & Dopamine):\nhttps://sctweaks.com/repo/\n\nOpen Squiddy and paste this key to activate. One key per device.`;
}

async function copyKeyText(key, label = 'License key copied ✓') {
  try {
    await navigator.clipboard.writeText(key);
    notify(label);
  } catch {
    prompt('Copy license key:', key);
  }
}

async function reissueKey(record) {
  if (requestPending) return;
  const boundWarn = record.installationHash
    ? '\n\nNote: This license was already bound to a device — issuing a new key replaces the old key so the customer will need to paste the new key into Squiddy.'
    : '\n\nThis generates & saves a fresh full key for this customer while keeping their note, plan, and duration intact.';
  if (!confirm(`Generate a new full license key for "${record.note || record.maskedKey}"?${boundWarn}`)) return;
  await guarded($('refresh'), async () => {
    const res = await api('reissue', { id: record.id });
    activeManageId = res.id;
    await loadLicenses();
    try {
      await navigator.clipboard.writeText(res.key);
      notify(`New key generated & copied: ${res.key}`);
    } catch {
      notify(`New key generated: ${res.key}`);
    }
  });
}

function openManage(record) {
  activeManageId = record.id;
  $('manage-status-label').textContent = `${statusLabel(record).toUpperCase()} · ${planLabel(record).toUpperCase()}`;
  $('manage-title').textContent = record.note || record.maskedKey;
  $('manage-subtitle').textContent = `${record.key || record.maskedKey} · ${remainingText(record)}`;

  const metaItems = [
    ['License Key', record.key || `${record.maskedKey} (older key — click Reissue full key below)`],
    ['Agency / Group', record.group || 'Unassigned (individual)'],
    ['Status', statusLabel(record)],
    ['Plan', `${planLabel(record)} (${remainingText(record)})`],
    ['Squiddy Pro', record.proPaidActive
      ? (record.proState === 'unactivated'
          ? `Queued (${record.proDays}d starts on first activation)`
          : record.proInGrace
            ? `24h Grace (ends ${dateLabel(record.proGraceEndsAt)})`
            : `Active (${record.proDaysRemaining}d left · ${dateLabel(record.proExpiresAt)}${record.proAutoRenew ? ' · Card Auto-Renew' : ''})`)
      : record.proTrial ? 'Global Free Preview active' : 'Standard (No Pro)'],
    ['Bound Device', record.installationHash || 'Not bound yet'],
    ['Expires', record.lifetime ? 'Never' : dateLabel(record.expiresAt)],
    ...(record.inGracePeriod && record.graceEndsAt ? [['24h Grace Ends', dateLabel(record.graceEndsAt)]] : []),
    ['Activated', dateLabel(record.activatedAt)],
    ['Last Check-in', dateLabel(record.lastCheckIn)],
  ];
  const metaNodes = metaItems.map(([label, value]) => {
    const box = document.createElement('div');
    const dt = document.createElement('dt'); dt.textContent = label;
    const dd = document.createElement('dd'); dd.textContent = value;
    box.append(dt, dd);
    return box;
  });
  $('manage-meta').replaceChildren(...metaNodes);

  const groups = [];
  const makeGroup = (title, buttons) => {
    if (!buttons.length) return;
    const section = document.createElement('div'); section.className = 'manage-group';
    const h3 = document.createElement('h3'); h3.textContent = title;
    const row = document.createElement('div'); row.className = 'manage-btn-row';
    row.append(...buttons);
    section.append(h3, row);
    groups.push(section);
  };

  const keyButtons = [];
  if (record.key) {
    keyButtons.push(makeButton('Copy full key', 'btn-success', () => copyKeyText(record.key)));
    keyButtons.push(makeButton('Copy Telegram message', 'quiet', () => copyKeyText(buildTelegramMessage(record.key, record), 'Customer Telegram message copied ✓')));
    keyButtons.push(makeButton('Reissue / replace key', 'quiet', () => reissueKey(record)));
  } else {
    keyButtons.push(makeButton('Reissue full key (generate & save)', 'btn-success', () => reissueKey(record)));
  }
  makeGroup('License Key', keyButtons);

  const planButtons = [];
  if (record.status !== 'revoked' && !record.lifetime) {
    planButtons.push(makeButton(record.status === 'expired' || record.status === 'grace' ? 'Renew +30 days' : 'Add +30 days', 'btn-success', () => extendKey(record, 30)));
    planButtons.push(makeButton('± Custom days', 'quiet', () => customDays(record)));
  }
  if (record.status !== 'revoked') {
    const paused = record.status === 'suspended';
    planButtons.push(makeButton(paused ? 'Resume subscription' : 'Pause subscription', 'quiet', () => toggleSuspend(record, !paused)));
    planButtons.push(makeButton(record.lifetime ? 'Convert to 30d Sub' : 'Upgrade to Lifetime', 'quiet', () => switchPlan(record)));
  }
  makeGroup('Subscription & Plan', planButtons);

  if (record.status !== 'revoked') {
    const proButtons = [
      makeButton(record.proPaidActive ? '+30d Pro' : 'Enable Pro (+30d)', 'btn-pro', () => extendProKey(record, 30)),
      makeButton('± Custom Pro days', 'quiet', () => customProDays(record)),
    ];
    if (record.proPaidActive || (record.proStripeSubStatus && record.proStripeSubStatus !== 'canceled')) {
      proButtons.push(makeButton('Remove Pro (Keep Base)', 'btn-danger', () => revokeProKey(record)));
    }
    makeGroup('Squiddy Pro ($15/$10/$8/$6 · Cloud & Studio)', proButtons);
  }

  const deviceButtons = [
    makeButton('Edit customer note', 'quiet', () => editNote(record)),
    makeButton('Assign agency / group', 'quiet', () => editGroup(record)),
  ];
  if (record.installationHash) {
    deviceButtons.push(makeButton('Unbind device (transfer key)', 'quiet', () => unbindKey(record)));
  }
  if (record.deniedDeviceAttempts > 0) {
    deviceButtons.push(makeButton(`Denied devices (${record.deniedDeviceAttempts})`, 'quiet', () => {
      alert((record.deniedDeviceEvents || []).map(ev => `${dateLabel(ev.date)} · ${ev.type} · ${ev.installationHash.slice(0, 12)}…`).join('\n') || `Last denied: ${dateLabel(record.lastDeniedDeviceAt)}`);
    }));
  }
  makeGroup('Customer & Device', deviceButtons);

  const diagButtons = [
    makeButton(`Subscription history (${(record.history || []).length})`, 'quiet', () => showHistory(record)),
    makeButton(`Crash reports (${record.diagnosticCount || 0})`, 'quiet', () => guarded(null, async () => {
      closeManage();
      const data = await api(`license-diagnostics?id=${encodeURIComponent(record.id)}`);
      presentDiagnosticHistory(record, data);
    })),
    makeButton('Remote support', 'quiet', () => {
      closeManage();
      presentRemoteSupport(record, api);
    }),
  ];
  makeGroup('Diagnostics & Support', diagButtons);

  const dangerButtons = record.status === 'revoked'
    ? [makeButton('Restore key', 'btn-success', () => restoreKey(record))]
    : [makeButton('Revoke key', 'btn-danger', () => revokeKey(record))];
  makeGroup('Access Control', dangerButtons);

  $('manage-actions').replaceChildren(...groups);
  const dlg = $('manage-dialog');
  if (!dlg.open) dlg.showModal();
}

function updateStatsAndTabs() {
  if (!summary) return;
  $('stat-subs').textContent = (summary.activeSubscriptions || 0).toLocaleString();
  $('stat-expiring').textContent = `Expiring ≤ 3d: ${(summary.expiringSoon || 0).toLocaleString()}`;
  $('stat-lifetime').textContent = (summary.activeLifetime || 0).toLocaleString();
  const graceCount = Number(summary.grace || 0);
  const expiredCount = Number(summary.expired || 0);
  $('stat-expired').textContent = (graceCount + expiredCount).toLocaleString();
  if ($('stat-grace')) {
    $('stat-grace').textContent = graceCount > 0 ? `In 24h Grace: ${graceCount.toLocaleString()} · Expired: ${expiredCount.toLocaleString()}` : `24h Grace: 0 · Expired: ${expiredCount.toLocaleString()}`;
    $('stat-grace').classList.toggle('danger-text', graceCount > 0);
  }
  $('stat-paused').textContent = (summary.suspended || 0).toLocaleString();
  $('stat-unactivated').textContent = `Unactivated: ${(summary.unactivated || 0).toLocaleString()}`;
  $('stat-revoked').textContent = (summary.revoked || 0).toLocaleString();
  $('total').textContent = (summary.total || 0).toLocaleString();

  for (const badge of document.querySelectorAll('[data-count]')) {
    const key = badge.dataset.count;
    const val = Number(summary[key] || 0);
    badge.textContent = val.toLocaleString();
    badge.classList.toggle('has-items', val > 0);
  }
  for (const card of document.querySelectorAll('.kpi-card[data-jump]')) {
    card.classList.toggle('is-selected', card.dataset.jump === activeView);
  }
  for (const tab of $('filter-bar').querySelectorAll('button[data-view]')) {
    const selected = tab.dataset.view === activeView;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', selected ? 'true' : 'false');
  }
  $('view-title').textContent = (activeGroup ? `${activeGroup} · ` : '') + (VIEWS[activeView]?.title || 'Licenses');

  // Churn Radar & Agency Groups
  const due7d = Number(summary.renewalsDue7d || 0);
  const subs = Number(summary.activeSubscriptions || 0);
  if ($('radar-due7d')) {
    $('radar-due7d').textContent = `${due7d.toLocaleString()} phone${due7d === 1 ? '' : 's'}`;
    $('radar-due7d').classList.toggle('danger-text', graceCount > 0);
    $('radar-due-sub').textContent = `Grace: ${graceCount} · ≤ 3d: ${summary.expiringSoon || 0} · ≤ 7d: ${summary.expiring7d || 0}`;
    $('radar-mrr').textContent = `$${(subs * monthlyPrice).toLocaleString()}/mo`;
    $('mrr-price-btn').textContent = `Price/phone: $${monthlyPrice} (edit)`;
    $('radar-due-rev').textContent = `$${(due7d * monthlyPrice).toLocaleString()}`;
    $('radar-agencies').textContent = `Agencies: ${summary.agencyCount || 0} · Total renewals: ${summary.totalRenewals || 0}`;
  }
  const datalist = $('agency-groups-list');
  if (datalist) {
    datalist.replaceChildren(...groups.map(g => { const opt = document.createElement('option'); opt.value = g.name; return opt; }));
  }
  const agencyBar = $('agency-bar');
  if (agencyBar) {
    agencyBar.hidden = groups.length === 0 && !activeGroup;
    const pills = groups.map(g => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = activeGroup && activeGroup.toLowerCase() === g.name.toLowerCase();
      btn.className = `agency-pill${isSelected ? ' active' : ''}${g.grace > 0 ? ' has-grace' : g.expiringSoon > 0 ? ' has-warn' : ''}`;
      const label = document.createElement('span');
      label.textContent = g.name;
      const cnt = document.createElement('span');
      cnt.className = 'agency-count';
      cnt.textContent = g.grace > 0 ? `${g.total} · ${g.grace} grace` : g.expiringSoon > 0 ? `${g.total} · ${g.expiringSoon} due` : String(g.total);
      btn.append(label, cnt);
      btn.addEventListener('click', () => {
        activeGroup = isSelected ? '' : g.name;
        if (activeGroup) activeView = 'all';
        offset = 0;
        guarded($('refresh'), loadLicenses);
      });
      return btn;
    });
    $('agency-pills').replaceChildren(...pills);
    const selectedObj = activeGroup ? groups.find(g => g.name.toLowerCase() === activeGroup.toLowerCase()) : null;
    $('agency-bulk-bar').hidden = !activeGroup;
    if (activeGroup) {
      const renewable = selectedObj ? selectedObj.renewable : 0;
      $('agency-selected-label').textContent = `Agency "${activeGroup}" · ${selectedObj ? selectedObj.total : total} phone(s) (${renewable} timed)`;
      $('agency-bulk-renew').disabled = renewable === 0;
      $('agency-bulk-renew').textContent = `Renew all ${renewable} phone${renewable === 1 ? '' : 's'} (+30d)`;
    }
  }
}

function renderRows() {
  updateStatsAndTabs();
  const rows = records.map(record => {
    const tr = document.createElement('tr');

    const custTd = document.createElement('td');
    const nameRow = document.createElement('div'); nameRow.className = 'customer-row';
    const name = document.createElement('span');
    name.className = record.note ? 'customer-name' : 'customer-name empty-note';
    name.textContent = record.note || 'No customer note';
    nameRow.append(name);
    if (record.telegramHandle) {
      if (/^@[a-zA-Z0-9_]{3,32}$/.test(record.telegramHandle)) {
        const tgLink = document.createElement('a');
        tgLink.className = 'tg-chip';
        tgLink.href = `https://t.me/${record.telegramHandle.slice(1)}`;
        tgLink.target = '_blank';
        tgLink.rel = 'noopener noreferrer';
        tgLink.textContent = `TG ${record.telegramHandle}`;
        tgLink.title = `Open ${record.telegramHandle} on Telegram`;
        nameRow.append(tgLink);
      } else {
        const tgSpan = document.createElement('span');
        tgSpan.className = 'tg-chip';
        tgSpan.textContent = `TG: ${record.telegramHandle}`;
        nameRow.append(tgSpan);
      }
    } else if (record.telegramLinked) {
      const tgSpan = document.createElement('span');
      tgSpan.className = 'tg-chip tg-chip-muted';
      tgSpan.textContent = 'TG linked';
      nameRow.append(tgSpan);
    }
    if (record.proPaidActive) {
      const proChip = document.createElement('span');
      proChip.className = `pro-chip${record.proInGrace ? ' pro-chip-warn' : ''}`;
      proChip.textContent = record.proState === 'unactivated'
        ? `PRO (${record.proDays}d)`
        : record.proInGrace
          ? 'PRO GRACE'
          : `PRO · ${record.proDaysRemaining}d`;
      nameRow.append(proChip);
    } else if (record.proTrial) {
      const proChip = document.createElement('span');
      proChip.className = 'pro-chip pro-chip-trial';
      proChip.textContent = 'PRO PREVIEW';
      nameRow.append(proChip);
    }
    if (record.stripeAutoRenew) {
      const autoChip = document.createElement('span');
      autoChip.className = 'auto-chip';
      autoChip.textContent = 'Card Auto-Renew';
      nameRow.append(autoChip);
    }
    if (record.group) {
      const grpBtn = makeButton(record.group, 'agency-chip', () => {
        activeGroup = record.group;
        activeView = 'all';
        offset = 0;
        guarded($('refresh'), loadLicenses);
      });
      nameRow.append(grpBtn);
    }
    const meta = document.createElement('div'); meta.className = 'key-meta';
    const key = document.createElement('span');
    key.className = record.key ? 'key-value' : 'key-value key-masked';
    key.textContent = record.key || record.maskedKey;
    meta.append(key);
    if (record.key) {
      meta.append(makeButton('Copy key', 'quiet key-inline-btn', () => copyKeyText(record.key)));
      meta.append(makeButton('Copy msg', 'quiet key-inline-btn', () => copyKeyText(buildTelegramMessage(record.key, record), 'Customer Telegram message copied ✓')));
    } else {
      meta.append(makeButton('Reissue full key', 'renew-btn key-inline-btn', () => reissueKey(record)));
    }
    const dev = document.createElement('span'); dev.className = 'device-tag';
    dev.textContent = record.installationHash ? `Device ${record.installationHash.slice(0, 10)}…` : 'Unbound';
    if (record.installationHash) dev.title = record.installationHash;
    meta.append(dev);
    if (record.deniedDeviceAttempts > 0) {
      const alertChip = document.createElement('span');
      alertChip.className = 'alert-chip';
      alertChip.textContent = `${record.deniedDeviceAttempts} denied`;
      meta.append(alertChip);
    }
    custTd.append(nameRow, meta);
    tr.append(custTd);

    const statusTd = document.createElement('td');
    const badge = document.createElement('span');
    const isGrace = record.status === 'grace' || record.inGracePeriod;
    badge.className = `badge ${isGrace ? 'grace' : record.expiringSoon ? 'expiring' : record.status}`;
    badge.textContent = statusLabel(record);
    statusTd.append(badge);
    tr.append(statusTd);

    const planTd = document.createElement('td');
    const planMain = document.createElement('span'); planMain.className = 'plan-title';
    planMain.textContent = planLabel(record);
    const planSub = document.createElement('span');
    planSub.className = `plan-sub${isGrace ? ' danger-text' : record.expiringSoon ? ' warn-text' : ''}`;
    planSub.textContent = remainingText(record);
    planTd.append(planMain, planSub);
    tr.append(planTd);

    const dateTd = document.createElement('td');
    const dMain = document.createElement('span');
    dMain.className = `date-main${isGrace ? ' danger-text' : record.expiringSoon ? ' warn-text' : ''}`;
    dMain.textContent = record.lifetime ? 'Expires: Never' : isGrace && record.graceEndsAt ? `Cutoff: ${dateLabel(record.graceEndsAt)}` : record.expiresAt ? `Expires: ${shortDate(record.expiresAt)}` : `Created: ${shortDate(record.createdAt)}`;
    const dSub = document.createElement('span'); dSub.className = 'date-sub';
    dSub.textContent = record.lastCheckIn ? `Last seen: ${dateLabel(record.lastCheckIn)}` : record.activatedAt ? `Activated: ${shortDate(record.activatedAt)}` : 'Not activated yet';
    dateTd.append(dMain, dSub);
    tr.append(dateTd);

    const actionsTd = document.createElement('td');
    const actions = document.createElement('div'); actions.className = 'actions';
    if (record.status === 'revoked') {
      actions.append(makeButton('Restore', 'quiet restore-btn', () => restoreKey(record)));
    } else if (record.status === 'suspended') {
      actions.append(makeButton('Resume', 'quiet resume-btn', () => toggleSuspend(record, false)));
    } else if (!record.lifetime) {
      actions.append(makeButton(isGrace || record.status === 'expired' ? 'Renew +30d' : '+30d', 'renew-btn', () => extendKey(record, 30)));
    }
    actions.append(makeButton('Manage', 'quiet', () => openManage(record)));
    actionsTd.append(actions);
    tr.append(actionsTd);

    return tr;
  });

  $('license-rows').replaceChildren(...rows);
  $('empty').hidden = total > 0;
  $('page-info').textContent = total ? `${offset + 1}–${Math.min(offset + records.length, total)} of ${total}` : '0 licenses';
  $('previous').disabled = offset === 0;
  $('next').disabled = offset + 50 >= total;

  if (activeManageId) {
    const refreshed = records.find(r => r.id === activeManageId);
    if (refreshed && $('manage-dialog').open) openManage(refreshed);
    else closeManage();
  }
}

function buildListQuery() {
  const view = VIEWS[activeView] || VIEWS.all;
  const params = new URLSearchParams({ offset: String(offset) });
  if (searchQuery) params.set('q', searchQuery);
  if (activeGroup) params.set('group', activeGroup);
  if (view.status !== 'all') params.set('status', view.status);
  if (view.plan !== 'all') params.set('plan', view.plan);
  return `licenses?${params.toString()}`;
}

function selectView(viewName) {
  if (!VIEWS[viewName]) return;
  activeView = viewName;
  offset = 0;
  guarded($('refresh'), loadLicenses);
}

async function loadLicenses() {
  const data = await api(buildListQuery());
  records = data.licenses;
  total = data.total;
  summary = data.summary || null;
  groups = Array.isArray(data.groups) ? data.groups : [];
  renderRows();
}

async function showDashboard() {
  $('loading').hidden = true;
  $('login-panel').hidden = true;
  $('dashboard').hidden = false;
  $('logout').hidden = false;
  $('refresh').hidden = false;
  await loadLicenses();
  refreshProSettings();
  refreshAdminAlerts();
  refreshVipSettings();
  // If there are no active subscriptions yet, auto-switch to All so the dashboard isn't empty on first load.
  if (activeView === 'active-subs' && summary && summary.activeSubscriptions === 0 && summary.total > 0) {
    activeView = 'all';
    await loadLicenses();
  }
}

async function guarded(button, action) {
  if (requestPending) return;
  requestPending = true;
  const wasDisabled = button ? button.disabled : false;
  if (button) button.disabled = true;
  try { await action(); }
  catch (error) { notify(error.message || 'Service unavailable', true); }
  finally { requestPending = false; if (button && button.isConnected) button.disabled = wasDisabled; }
}

$('login-form').addEventListener('submit', event => {
  event.preventDefault();
  guarded(event.submitter, async () => {
    try {
      const payload = { password: $('password').value };
      if (totpRequired && $('totp')) payload.totp = $('totp').value.trim();
      const data = await api('login', payload);
      csrfToken = data.csrfToken;
      await showDashboard();
    } finally {
      $('password').value = '';
      if ($('totp')) $('totp').value = '';
    }
  });
});

$('duration').addEventListener('change', () => {
  const custom = $('duration').value === 'custom';
  $('custom-days-label').hidden = !custom;
  $('custom-days').required = custom;
});

$('generate-form').addEventListener('submit', event => {
  event.preventDefault();
  guarded(event.submitter, async () => {
    const raw = $('duration').value;
    const lifetime = raw === 'lifetime';
    const days = lifetime ? null : Number(raw === 'custom' ? $('custom-days').value : raw);
    const proDays = Number($('pro-days')?.value || 0);
    const plan = lifetime ? 'lifetime' : (raw === '30' ? 'monthly' : raw === '7' ? 'weekly' : raw === '90' ? 'quarterly' : raw === '365' ? 'yearly' : 'custom');
    const data = await api('generate', { count: Number($('count').value), days, lifetime, plan, proDays, note: $('note').value, group: $('group')?.value || '' });
    newKeys = data.licenses.map(item => item.key);
    lastCreatedMeta = { lifetime, days, plan, proDays };
    $('keys-output').value = newKeys.join('\n');
    $('new-keys').hidden = false;
    $('new-keys').scrollIntoView({ behavior: 'smooth', block: 'center' });
    notify(`${newKeys.length} ${lifetime ? 'lifetime' : `${days}-day`}${proDays > 0 ? ` + ${proDays}d Pro` : ''} key${newKeys.length === 1 ? '' : 's'} created & saved.`);
    activeView = 'unactivated';
    offset = 0;
    await loadLicenses();
  });
});

$('copy-keys').addEventListener('click', () => guarded($('copy-keys'), async () => {
  try { await navigator.clipboard.writeText(newKeys.join('\n')); notify('Keys copied.'); }
  catch { $('keys-output').select(); notify('Select and copy the keys from the text area.', true); }
}));

$('copy-message').addEventListener('click', () => guarded($('copy-message'), async () => {
  if (!newKeys.length) return;
  const planDesc = lastCreatedMeta?.lifetime ? 'Lifetime access' : `${lastCreatedMeta?.days || 30}-day subscription (starts on first activation)`;
  const msg = `Your Squiddy License (${planDesc}):\n\n${newKeys.join('\n')}\n\nInstall guide (Palera1n & Dopamine):\nhttps://sctweaks.com/repo/\n\nOpen Squiddy and paste this key to activate. One key per device.`;
  try { await navigator.clipboard.writeText(msg); notify('Customer Telegram message copied.'); }
  catch { notify('Copy failed — use Copy key(s).', true); }
}));

$('download-keys').addEventListener('click', () => {
  const blob = new Blob([newKeys.join('\n') + '\n'], { type: 'text/plain' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = `squiddy-licenses-${new Date().toISOString().slice(0, 10)}.txt`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('close-keys').addEventListener('click', clearKeys);
$('history-close').addEventListener('click', closeHistory);
$('manage-close').addEventListener('click', closeManage);

let searchQueued = false;
function runSearchReload() {
  if (requestPending) {
    searchQueued = true;
    return;
  }
  guarded($('refresh'), async () => {
    searchQueued = false;
    await loadLicenses();
  }).finally(() => {
    if (searchQueued) {
      searchQueued = false;
      runSearchReload();
    }
  });
}

$('search-input').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    searchQuery = $('search-input').value.trim();
    if (searchQuery && activeView !== 'all') activeView = 'all';
    offset = 0;
    runSearchReload();
  }, 250);
});

$('filter-bar').addEventListener('click', event => {
  const tab = event.target.closest('button[data-view]');
  if (!tab) return;
  selectView(tab.dataset.view);
});

for (const card of document.querySelectorAll('.kpi-card[data-jump]')) {
  card.addEventListener('click', () => {
    const jump = card.dataset.jump;
    if (jump === 'expired' && summary && summary.grace > 0 && activeView !== 'grace') {
      selectView('grace');
      return;
    }
    selectView(jump);
  });
}

async function extendKey(record, days) {
  if (requestPending) return;
  const isLapsed = record.status === 'expired' || record.status === 'grace' || record.inGracePeriod;
  const verb = days > 0 ? (isLapsed ? `Renew ${record.maskedKey} for +${days} days from today` : `Add +${days} days to ${record.maskedKey}`) : `Subtract ${Math.abs(days)} days from ${record.maskedKey}`;
  if (!confirm(`${verb} (${record.note || 'no note'})?`)) return;
  await guarded($('refresh'), async () => {
    const res = await api('extend', { id: record.id, days });
    await loadLicenses();
    notify(res.expiresAt ? `Updated! New expiry: ${dateLabel(res.expiresAt)}` : `Updated! Duration is now ${res.days} days.`);
  });
}

async function customDays(record) {
  if (requestPending) return;
  const raw = prompt(`Add or subtract days for ${record.maskedKey} (${record.note || 'no note'}).\nExamples: 30 (add 30d), 90 (add 90d), -7 (subtract 7d)`, '30');
  if (raw === null) return;
  const days = Number(raw.trim());
  if (!Number.isInteger(days) || days === 0 || days < -3650 || days > 3650) {
    notify('Enter a non-zero whole number between -3650 and 3650.', true);
    return;
  }
  await extendKey(record, days);
}

async function toggleSuspend(record, suspended) {
  if (requestPending) return;
  const msg = suspended
    ? `Pause ${record.maskedKey}? Their app will lock safely on next check-in without deleting any containers or accounts.`
    : `Resume ${record.maskedKey}? Their same key will unlock immediately.`;
  if (!confirm(msg)) return;
  await guarded($('refresh'), async () => {
    await api('suspend', { id: record.id, suspended });
    await loadLicenses();
    notify(suspended ? 'Subscription paused.' : 'Subscription resumed.');
  });
}

async function switchPlan(record) {
  if (requestPending) return;
  if (record.lifetime) {
    const raw = prompt(`Convert Lifetime key ${record.maskedKey} to a timed subscription. Enter days (e.g. 30):`, '30');
    if (raw === null) return;
    const days = Number(raw.trim());
    if (!Number.isInteger(days) || days < 1 || days > 3650) { notify('Enter 1–3650 days.', true); return; }
    await guarded($('refresh'), async () => {
      await api('plan', { id: record.id, lifetime: false, days });
      await loadLicenses();
      notify(`Converted to ${days}-day subscription.`);
    });
  } else {
    if (!confirm(`Upgrade ${record.maskedKey} (${record.note || 'no note'}) to Lifetime? Their same key will never expire.`)) return;
    await guarded($('refresh'), async () => {
      await api('plan', { id: record.id, lifetime: true });
      await loadLicenses();
      notify('Upgraded to Lifetime license.');
    });
  }
}

async function unbindKey(record) {
  if (requestPending || !confirm(`Unbind ${record.maskedKey} from device ${record.installationHash.slice(0, 12)}…? Remaining subscription time is preserved and the key can activate on a new iPhone.`)) return;
  await guarded($('refresh'), async () => {
    await api('unbind', { id: record.id });
    await loadLicenses();
    notify('Device binding reset.');
  });
}

async function editNote(record) {
  if (requestPending) return;
  const note = prompt('Customer / Telegram note (maximum 240 characters)', record.note);
  if (note === null) return;
  if (note.length > 240) { notify('Note must be at most 240 characters.', true); return; }
  await guarded($('refresh'), async () => {
    await api('note', { id: record.id, note });
    await loadLicenses();
    notify('Note saved.');
  });
}

async function editGroup(record) {
  if (requestPending) return;
  const group = prompt('Agency / Client group (leave blank to unassign, max 64 chars)', record.group || '');
  if (group === null) return;
  if (group.trim().length > 64) { notify('Group name must be at most 64 characters.', true); return; }
  await guarded($('refresh'), async () => {
    await api('group', { id: record.id, group: group.trim() });
    await loadLicenses();
    notify(group.trim() ? `Assigned to agency "${group.trim()}".` : 'Removed from agency group.');
  });
}

async function bulkRenewAgency() {
  if (requestPending || !activeGroup) return;
  const grp = groups.find(g => g.name.toLowerCase() === activeGroup.toLowerCase());
  const count = grp ? grp.renewable : 0;
  if (!count) { notify('No eligible timed subscriptions in this agency.', true); return; }
  if (!confirm(`Add +30 days to ALL ${count} timed phone(s) in agency "${activeGroup}"?\n\nExpired/grace phones get 30 fresh days from today; active phones extend +30d on top.`)) return;
  await guarded($('agency-bulk-renew'), async () => {
    const res = await api('bulk-extend', { group: activeGroup, days: 30 });
    await loadLicenses();
    notify(`Renewed ${res.extendedCount} phone(s) in "${activeGroup}" (+30 days)${res.skippedCount ? ` · ${res.skippedCount} skipped` : ''}.`);
  });
}

if ($('agency-bulk-renew')) $('agency-bulk-renew').addEventListener('click', bulkRenewAgency);
if ($('agency-clear')) $('agency-clear').addEventListener('click', () => { activeGroup = ''; offset = 0; guarded($('refresh'), loadLicenses); });
if ($('radar-view-7d')) $('radar-view-7d').addEventListener('click', () => { activeGroup = ''; selectView('expiring7d'); });
if ($('mrr-price-btn')) $('mrr-price-btn').addEventListener('click', () => {
  const raw = prompt('Monthly subscription price per phone (USD) for MRR calculation:', String(monthlyPrice));
  if (raw === null) return;
  const val = Number(raw.trim());
  if (!Number.isFinite(val) || val <= 0 || val > 10000) { notify('Enter a valid price.', true); return; }
  monthlyPrice = Math.round(val * 100) / 100;
  localStorage.setItem('squiddy.mrr.price', String(monthlyPrice));
  updateStatsAndTabs();
});

async function extendProKey(record, days) {
  if (requestPending) return;
  const verb = days > 0 ? `Add +${days} days of Squiddy Pro to ${record.maskedKey}` : `Subtract ${Math.abs(days)} days of Squiddy Pro from ${record.maskedKey}`;
  if (!confirm(`${verb} (${record.note || 'no note'})?`)) return;
  await guarded($('refresh'), async () => {
    const res = await api('pro-extend', { id: record.id, days });
    await loadLicenses();
    notify(res.proExpiresAt ? `Squiddy Pro updated! Active until ${dateLabel(res.proExpiresAt)}` : `Squiddy Pro updated (${res.proDays}d queued for activation).`);
  });
}

async function customProDays(record) {
  if (requestPending) return;
  const raw = prompt(`Add or subtract Squiddy Pro days for ${record.maskedKey}.\nExamples: 30, 90, -15`, '30');
  if (raw === null) return;
  const days = Number(raw.trim());
  if (!Number.isInteger(days) || days === 0 || days < -3650 || days > 3650) {
    notify('Enter a non-zero whole number between -3650 and 3650.', true);
    return;
  }
  await extendProKey(record, days);
}

async function revokeProKey(record) {
  if (requestPending) return;
  if (!confirm(`Remove Squiddy Pro from ${record.maskedKey} immediately?\n\nTheir base ${record.lifetime ? 'Lifetime' : 'Monthly'} iOS license and containers stay 100% untouched.`)) return;
  await guarded($('refresh'), async () => {
    await api('pro-revoke', { id: record.id });
    await loadLicenses();
    notify('Squiddy Pro removed (base license untouched).');
  });
}

async function refreshProSettings() {
  if (!$('pro-settings-status')) return;
  try {
    const s = await api('pro-settings');
    const badge = $('pro-trial-badge');
    if (s.trialActive && s.freeTrialUntilISO) {
      $('pro-settings-status').textContent = `Global Free Pro Preview is ACTIVE for all valid licenses until ${dateLabel(s.freeTrialUntilISO)}.`;
      if (badge) { badge.textContent = 'FREE PREVIEW'; badge.className = 'badge active'; badge.hidden = false; }
    } else {
      $('pro-settings-status').textContent = 'Paid Squiddy Pro ($15/mo · $10 for 2–3 · $8 for 4–9 · $6 for 10+ Pro phones) is strictly enforced on Cloud Transfer, PC Studio, AI / MCP, VA Team & Drive.';
      if (badge) { badge.textContent = 'PAID'; badge.className = 'badge'; badge.hidden = false; }
    }
  } catch { /* ignore */ }
}

async function setProTrialDays(trialDays) {
  const label = trialDays === 0 ? 'enforce Paid Squiddy Pro ($15/$10/$8/$6) immediately' : `open Global Free Pro Preview for ${trialDays} days for all active clients`;
  if (!confirm(`Are you sure you want to ${label}?`)) return;
  await guarded($('refresh'), async () => {
    await api('pro-settings', { trialDays });
    await refreshProSettings();
    await loadLicenses();
    notify(trialDays === 0 ? 'Paid Squiddy Pro enforcement active.' : `Global Free Pro Preview enabled for ${trialDays} days.`);
  });
}

$('pro-trial-off')?.addEventListener('click', () => setProTrialDays(0));
$('pro-trial-7')?.addEventListener('click', () => setProTrialDays(7));
$('pro-trial-14')?.addEventListener('click', () => setProTrialDays(14));
$('pro-trial-30')?.addEventListener('click', () => setProTrialDays(30));

let activeAlertPairLink = '';

function renderAdminAlerts(data) {
  const statusEl = $('alerts-status');
  const listEl = $('alerts-list');
  const badgeEl = $('alerts-badge');
  if (!statusEl || !listEl) return;
  const connected = Array.isArray(data?.connectedChats) ? data.connectedChats : [];
  const envChats = Array.isArray(data?.envChats) ? data.envChats : [];
  const total = Number(data?.totalCount || 0);
  if (badgeEl) {
    badgeEl.textContent = total > 0 ? `${total} ACTIVE` : 'NOT SET';
    badgeEl.className = total > 0 ? 'badge active' : 'badge';
    badgeEl.hidden = false;
  }
  if (!data?.botConfigured) {
    statusEl.textContent = 'Telegram bot token is not configured on the server yet.';
  } else if (total === 0) {
    statusEl.textContent = 'No Telegram account connected yet. Click "Connect Telegram (1-Click Link)" and press Start in @sctweaksbot to receive instant Stripe & Crypto sale alerts.';
  } else {
    statusEl.textContent = `Sending live Stripe & Crypto sale, renewal, Squiddy Pro & payout alerts to ${total} Telegram chat${total === 1 ? '' : 's'}.`;
  }
  const rows = [];
  for (const c of connected) {
    const row = document.createElement('div');
    row.className = 'row row-wrap';
    const info = document.createElement('span');
    const who = [c.handle, c.label].filter(Boolean).join(' · ') || 'Connected Telegram';
    info.textContent = `${who} (Chat ID: ${c.chatId})`;
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'quiet';
    rmBtn.textContent = 'Remove';
    rmBtn.addEventListener('click', () => removeAdminAlertChat(c.chatId));
    row.append(info, rmBtn);
    rows.push(row);
  }
  for (const e of envChats) {
    if (connected.some(c => c.chatId === e.chatId)) continue;
    const row = document.createElement('div');
    row.className = 'row row-wrap';
    const info = document.createElement('span');
    info.className = 'muted';
    info.textContent = `Server Env Chat ID: ${e.chatId} (SQUIDDY_ADMIN_TELEGRAM_CHAT_ID)`;
    row.append(info);
    rows.push(row);
  }
  listEl.replaceChildren(...rows);
}

async function refreshAdminAlerts() {
  if (!$('alerts-status')) return;
  try {
    const data = await api('admin-alerts');
    renderAdminAlerts(data);
  } catch { /* ignore */ }
}

async function removeAdminAlertChat(chatId) {
  if (!confirm(`Stop sending sale notifications to Chat ID ${chatId}?`)) return;
  await guarded($('alerts-connect-btn') || $('refresh'), async () => {
    const data = await api('admin-alerts', { action: 'remove', chatId });
    renderAdminAlerts(data);
    notify('Removed Telegram alert account.');
  });
}

$('alerts-connect-btn')?.addEventListener('click', () => guarded($('alerts-connect-btn'), async () => {
  const label = $('alerts-label')?.value?.trim() || '';
  const res = await api('admin-alerts', { action: 'pair', label });
  activeAlertPairLink = res.deepLink || '';
  const box = $('alerts-pair-box');
  const link = $('alerts-pair-link');
  const hint = $('alerts-pair-hint');
  if (link && activeAlertPairLink) link.href = activeAlertPairLink;
  if (hint) hint.textContent = `Tap the link below from your Telegram account and press Start (or send ${res.command} to @sctweaksbot · valid 15 min):`;
  if (box) box.hidden = false;
  notify('1-click Telegram connect link ready — open it from your Telegram account and tap Start!');
}));

$('alerts-pair-copy')?.addEventListener('click', async () => {
  if (!activeAlertPairLink) return;
  try {
    await navigator.clipboard.writeText(activeAlertPairLink);
    notify('Copied 1-click Telegram connect link!');
  } catch {
    notify(activeAlertPairLink);
  }
});

$('alerts-pair-refresh')?.addEventListener('click', () => guarded($('alerts-pair-refresh'), async () => {
  const data = await api('admin-alerts');
  renderAdminAlerts(data);
  if (data.connectedChats?.length > 0 && $('alerts-pair-box')) {
    $('alerts-pair-box').hidden = true;
    notify(`Connected! ${data.totalCount} Telegram alert account(s) active.`);
  } else {
    notify('Not connected yet — open the link in Telegram and press Start in @sctweaksbot.');
  }
}));

$('alerts-test-btn')?.addEventListener('click', () => guarded($('alerts-test-btn'), async () => {
  const res = await api('admin-alerts', { action: 'test' });
  notify(`Test sale alert sent to ${res.sent} Telegram chat(s)!`);
}));

$('alerts-add-form')?.addEventListener('submit', e => {
  e.preventDefault();
  const chatId = $('alerts-chat-id')?.value?.trim() || '';
  const label = $('alerts-label')?.value?.trim() || '';
  if (!chatId) return notify('Enter a numeric Telegram Chat ID first.', true);
  guarded($('alerts-add-btn'), async () => {
    const data = await api('admin-alerts', { action: 'add', chatId, label });
    renderAdminAlerts(data);
    if ($('alerts-chat-id')) $('alerts-chat-id').value = '';
    if ($('alerts-label')) $('alerts-label').value = '';
    notify('Added Telegram Chat ID for live sale notifications!');
  });
});

async function refreshVipSettings() {
  if (!$('vip-settings-status')) return;
  try {
    const data = await api('vip-settings');
    const url = data?.inviteUrl || '';
    if ($('vip-invite-url')) $('vip-invite-url').value = url;
    const badge = $('vip-badge');
    if (badge) {
      badge.textContent = url ? 'AUTO-DELIVER ON' : 'MANUAL (@sctweaksinfo)';
      badge.className = url ? 'badge active' : 'badge';
      badge.hidden = false;
    }
    $('vip-settings-status').textContent = url
      ? 'Active — @sctweaksbot automatically delivers your private 7-Figure Agency Chat invite to every buyer with 2+ Lifetime keys (after checkout and via /vip or /myplan).'
      : 'No invite link saved yet — qualified 2+ Lifetime buyers are told to message @sctweaksinfo and you get a 🏆 VIP alert. Paste your private https://t.me/+... invite link below to auto-deliver it!';
  } catch { /* ignore */ }
}

$('vip-settings-form')?.addEventListener('submit', e => {
  e.preventDefault();
  const inviteUrl = $('vip-invite-url')?.value?.trim() || '';
  guarded($('vip-settings-save'), async () => {
    await api('vip-settings', { inviteUrl });
    await refreshVipSettings();
    notify(inviteUrl ? 'Saved VIP Private Agency Chat invite link — auto-delivery is LIVE!' : 'Cleared VIP invite link (reverted to manual @sctweaksinfo invite).');
  });
});

async function revokeKey(record) {
  if (requestPending || !confirm(`Revoke ${record.maskedKey}? Access will be locked (data stays preserved). You can restore it later if needed.`)) return;
  await guarded($('refresh'), async () => {
    await api('revoke', { id: record.id });
    await loadLicenses();
    notify('License revoked.');
  });
}

async function restoreKey(record) {
  if (requestPending || !confirm(`Restore revoked key ${record.maskedKey}?`)) return;
  await guarded($('refresh'), async () => {
    await api('restore', { id: record.id });
    await loadLicenses();
    notify('License restored.');
  });
}

$('refresh').addEventListener('click', () => guarded($('refresh'), loadLicenses));
$('previous').addEventListener('click', () => guarded($('refresh'), async () => { offset = Math.max(0, offset - 50); await loadLicenses(); }));
$('next').addEventListener('click', () => guarded($('refresh'), async () => { offset += 50; await loadLicenses(); }));
$('logout').addEventListener('click', () => guarded($('logout'), async () => { await api('logout', {}); showLogin(); }));

try {
  const session = await api('session');
  totpRequired = Boolean(session.totpRequired);
  if (session.authenticated) { csrfToken = session.csrfToken; await showDashboard(); }
  else showLogin();
} catch (error) { showLogin(); notify(error.message || 'Unable to connect. Try refreshing.', true); }
