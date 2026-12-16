const $ = id => document.getElementById(id);
const usd = cents => `$${(Number(cents || 0) / 100).toFixed(2)}`;
let loading = false;

async function getCsrf() {
  const s = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
  const a = await s.json();
  if (!s.ok || !a.authenticated || !a.csrfToken) throw new Error('Sign in required');
  return a.csrfToken;
}

async function postAdmin(endpoint, payload) {
  const csrf = await getCsrf();
  const res = await fetch(`/api/${endpoint}`, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Action failed');
  return data;
}

function makeBtn(label, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  return b;
}

function renderPayouts(payouts) {
  const host = $('aff-payouts-list');
  if (!host) return;
  const pending = payouts.filter(p => p.status === 'pending');
  const recent = payouts.filter(p => p.status !== 'pending').slice(0, 10);
  const badge = $('aff-pending-badge');
  if (badge) {
    if (pending.length) {
      badge.textContent = `${pending.length} PENDING`;
      badge.className = 'badge expiring';
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }
  const nodes = [];
  if (!pending.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No pending payout requests.';
    nodes.push(empty);
  } else {
    for (const p of pending) {
      const card = document.createElement('div');
      card.className = 'row drawer-actions';
      const info = document.createElement('span');
      info.textContent = `${p.code} · ${usd(p.amountCents)} USDC · ${p.wallet}`;
      card.append(
        info,
        makeBtn('Copy Wallet', 'quiet', async () => {
          try { await navigator.clipboard.writeText(p.wallet); $('aff-status').textContent = `Copied ${p.wallet}`; } catch { /* ignore */ }
        }),
        makeBtn(`Mark Paid (${usd(p.amountCents)})`, '', async () => {
          const rawNote = window.prompt(`Optional TX hash / note for ${p.code} (${usd(p.amountCents)} USDC):`, '');
          if (rawNote === null) return;
          const txNote = rawNote.trim();
          try {
            await postAdmin('affiliate-payout', { payoutId: p.id, action: 'paid', txNote });
            $('aff-status').textContent = `Marked ${p.code} (${usd(p.amountCents)}) PAID and notified affiliate in Telegram.`;
            await load();
          } catch (e) { $('aff-status').textContent = e.message; }
        }),
        makeBtn('Reject & Refund', 'quiet', async () => {
          if (!window.confirm(`Reject payout ${p.id} (${usd(p.amountCents)}) and refund balance to ${p.code}?`)) return;
          try {
            await postAdmin('affiliate-payout', { payoutId: p.id, action: 'rejected', refund: true });
            $('aff-status').textContent = `Rejected ${p.code} payout and refunded balance.`;
            await load();
          } catch (e) { $('aff-status').textContent = e.message; }
        })
      );
      nodes.push(card);
    }
  }
  if (recent.length) {
    const hist = document.createElement('p');
    hist.className = 'muted';
    hist.textContent = 'Recent resolved: ' + recent.map(p => `${p.code} ${usd(p.amountCents)} (${p.status})`).join(' · ');
    nodes.push(hist);
  }
  host.replaceChildren(...nodes);
}

function renderAffiliates(affiliates) {
  const host = $('aff-users-list');
  if (!host) return;
  if (!affiliates.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'No affiliates registered yet. Users can join anytime via @sctweaksbot → Become Affiliate.';
    host.replaceChildren(p);
    return;
  }
  const nodes = [];
  for (const a of affiliates) {
    const row = document.createElement('div');
    row.className = 'row drawer-actions';
    const walletShort = a.wallet ? `${a.wallet.slice(0, 8)}…${a.wallet.slice(-4)}` : 'no wallet';
    const info = document.createElement('span');
    info.textContent = `${a.code} (${a.status}) · Pool ${a.budgetPct}% (${a.buyerDiscountPct}% off / ${a.commissionPct}% comm) · Sales: ${a.salesCount} · Bal: ${usd(a.balanceCents)} · Earned: ${usd(a.totalEarnedCents)} · ${walletShort}`;
    row.append(
      info,
      makeBtn('Set Pool %', 'quiet', async () => {
        const raw = window.prompt(`Total affiliate pool % for ${a.code} (multiple of 5, 5–50):`, String(a.budgetPct));
        if (raw === null) return;
        const pct = Number(raw.trim());
        try {
          await postAdmin('affiliate-update', { chatId: a.chatId, budgetPct: pct });
          $('aff-status').textContent = `Updated ${a.code} pool to ${pct}%.`;
          await load();
        } catch (e) { $('aff-status').textContent = e.message; }
      }),
      makeBtn(a.status === 'active' ? 'Pause' : 'Resume', 'quiet', async () => {
        const next = a.status === 'active' ? 'paused' : 'active';
        try {
          await postAdmin('affiliate-update', { chatId: a.chatId, status: next });
          $('aff-status').textContent = `${a.code} is now ${next}.`;
          await load();
        } catch (e) { $('aff-status').textContent = e.message; }
      })
    );
    nodes.push(row);
  }
  host.replaceChildren(...nodes);
}

async function load() {
  if (loading || !$('dashboard') || $('dashboard').hidden) return;
  loading = true;
  try {
    const res = await fetch('/api/affiliates', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error();
    const data = await res.json();
    const s = data.settings;
    if ($('aff-enabled')) $('aff-enabled').value = String(Boolean(s.enabled));
    if ($('aff-budget')) $('aff-budget').value = String(s.defaultBudgetPct);
    if ($('aff-min-payout')) $('aff-min-payout').value = String(s.minPayoutUSD);
    if ($('aff-renewals')) $('aff-renewals').value = String(Boolean(s.allowRenewalCommissions));
    const sum = data.summary;
    if ($('aff-summary')) {
      $('aff-summary').textContent = `Affiliates: ${sum.affiliateCount} · Sales: ${sum.totalSales} · Total Earned: ${usd(sum.totalEarnedCents)} · Unpaid Balance: ${usd(sum.totalUnpaidCents)} · Pending Payouts: ${sum.pendingPayoutCount} (${usd(sum.pendingPayoutCents)})`;
    }
    renderPayouts(data.payouts || []);
    renderAffiliates(data.affiliates || []);
  } catch {
    if ($('aff-summary')) $('aff-summary').textContent = 'Unable to load affiliate data. Try refreshing.';
  } finally {
    loading = false;
  }
}

function clearAffiliatesUI() {
  if ($('aff-summary')) $('aff-summary').textContent = '';
  if ($('aff-status')) $('aff-status').textContent = '';
  if ($('aff-payouts-list')) $('aff-payouts-list').replaceChildren();
  if ($('aff-users-list')) $('aff-users-list').replaceChildren();
  if ($('aff-pending-badge')) $('aff-pending-badge').hidden = true;
}

if ($('dashboard')) {
  new MutationObserver(() => {
    if ($('dashboard').hidden) clearAffiliatesUI();
    else load();
  }).observe($('dashboard'), { attributes: true, attributeFilter: ['hidden'] });
}

if ($('aff-settings-form')) {
  $('aff-settings-form').addEventListener('submit', async event => {
    event.preventDefault();
    const btn = $('aff-settings-save');
    btn.disabled = true;
    try {
      await postAdmin('affiliate-settings', {
        enabled: $('aff-enabled').value === 'true',
        defaultBudgetPct: Number($('aff-budget').value),
        minPayoutUSD: Number($('aff-min-payout').value),
        allowRenewalCommissions: $('aff-renewals').value === 'true',
      });
      $('aff-status').textContent = 'Affiliate settings saved.';
      await load();
    } catch (e) {
      $('aff-status').textContent = e.message || 'Could not save settings.';
    } finally {
      btn.disabled = false;
    }
  });
}

if ($('aff-refresh')) $('aff-refresh').addEventListener('click', load);
await load();
