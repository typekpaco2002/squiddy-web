const $ = id => document.getElementById(id);

async function getCsrf() {
  const s = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
  const a = await s.json();
  if (!s.ok || !a.authenticated || !a.csrfToken) throw new Error('Sign in required');
  return a.csrfToken;
}

async function populateLicenseSources() {
  const select = $('portal-preview-source');
  const status = $('portal-preview-status');
  if (!select) return;
  try {
    const [devRes, licRes] = await Promise.all([
      fetch('/api/admin-portal-devices', { credentials: 'same-origin', cache: 'no-store' }),
      fetch('/api/licenses?status=all&limit=50&offset=0', { credentials: 'same-origin', cache: 'no-store' }),
    ]);
    const devData = devRes.ok ? await devRes.json() : { devices: [] };
    const licData = licRes.ok ? await licRes.json() : { licenses: [] };
    const devices = Array.isArray(devData.devices) ? devData.devices : [];
    const list = Array.isArray(licData.licenses) ? licData.licenses : [];
    const current = select.value || 'live';
    select.textContent = '';

    const liveOpt = document.createElement('option');
    liveOpt.value = 'live';
    const onlineCount = devices.filter(d => d.online).length;
    liveOpt.textContent = devices.length
      ? `Live Connected iPhones (${onlineCount} online: ${devices.map(d => d.deviceLabel).join(', ')})`
      : 'Live Connected iPhones (Auto — falls back to Demo if none online)';
    select.appendChild(liveOpt);

    for (const d of devices) {
      const opt = document.createElement('option');
      opt.value = d.licenseId;
      opt.textContent = `● ${d.online ? 'ONLINE' : 'RECENT'}: ${d.deviceLabel} (${d.pairingCode || d.maskedKey} · ${d.containersCount} containers)`;
      select.appendChild(opt);
    }

    const demoOpt = document.createElement('option');
    demoOpt.value = 'demo';
    demoOpt.textContent = 'Demo Fleet (Sample 2 iPhones, Containers, Proxies & VAs)';
    select.appendChild(demoOpt);

    const seen = new Set(devices.map(d => d.licenseId));
    for (const lic of list) {
      if (lic.status === 'revoked' || seen.has(lic.id)) continue;
      const opt = document.createElement('option');
      opt.value = lic.id;
      const label = lic.note ? `${lic.note} · ${lic.maskedKey}` : lic.maskedKey;
      opt.textContent = `License: ${label} (${lic.status})`;
      select.appendChild(opt);
    }
    if (Array.from(select.options).some(o => o.value === current)) {
      select.value = current;
    }
    if (status && devices.length) {
      status.textContent = `Connected now: ${devices.map(d => `${d.deviceLabel} (${d.pairingCode || 'live'})`).join(' · ')}`;
    }
  } catch { /* ignore when not signed in */ }
}

async function launchPreview(role, permissions) {
  const status = $('portal-preview-status');
  const select = $('portal-preview-source');
  const sourceVal = select ? select.value : 'live';
  const mode = (sourceVal === 'demo' || sourceVal === 'live') ? sourceVal : 'license';
  const licenseId = mode === 'license' ? sourceVal : null;
  if (status) status.textContent = `Opening ${role === 'va' ? 'VA' : 'Buyer'} view…`;
  try {
    const csrf = await getCsrf();
    const res = await fetch('/api/admin-portal-preview', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ role, mode, licenseId, permissions }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not start preview');
    if (status) status.textContent = '';
    window.location.href = data.redirect || '/dashboard';
  } catch (err) {
    if (status) status.textContent = err.message || 'Preview failed';
  }
}

function wire() {
  const btnBuyer = $('preview-buyer-btn');
  const btnVaRestr = $('preview-va-restricted-btn');
  const btnVaFull = $('preview-va-full-btn');
  if (btnBuyer) {
    btnBuyer.addEventListener('click', () => launchPreview('owner', { control: true, switchContainer: true, rotateProxy: true }));
  }
  if (btnVaRestr) {
    btnVaRestr.addEventListener('click', () => launchPreview('va', { control: true, switchContainer: true, rotateProxy: false }));
  }
  if (btnVaFull) {
    btnVaFull.addEventListener('click', () => launchPreview('va', { control: true, switchContainer: true, rotateProxy: true }));
  }

  const dash = $('dashboard');
  if (dash) {
    const check = () => { if (!dash.hidden) populateLicenseSources(); };
    check();
    new MutationObserver(check).observe(dash, { attributes: true, attributeFilter: ['hidden'] });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wire);
} else {
  wire();
}
