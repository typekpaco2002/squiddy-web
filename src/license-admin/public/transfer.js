const $ = id => document.getElementById(id);

function formatBytes(n) {
  const v = Number(n || 0);
  if (v >= 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`;
  if (v >= 1024) return `${(v / 1024).toFixed(0)} KB`;
  return `${v} B`;
}

function formatExpiry(iso) {
  if (!iso) return '—';
  const leftSec = Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000));
  const h = Math.floor(leftSec / 3600);
  const m = Math.floor((leftSec % 3600) / 60);
  return h >= 1 ? `${h}h ${m}m left` : `${m}m left`;
}

$('lookup-form').addEventListener('submit', async event => {
  event.preventDefault();
  const code = $('code-input').value.trim().toUpperCase();
  if (!code) return;
  $('lookup-result').textContent = 'Checking transfer code…';
  try {
    const res = await fetch(`/api/cloud-meta?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Transfer code not found or expired.');
    const apps = (data.apps || []).join(', ') || 'Isolated apps';
    const statePrefix = data.status === 'ready' ? 'Ready' : (data.status === 'uploading' ? 'Uploading (not ready yet)' : String(data.status || 'Pending'));
    $('lookup-result').textContent = `${statePrefix} · "${data.label}" (${data.modelSummary || 'Virtual identity'}) · ${apps} · ${formatBytes(data.totalBytes)} · ${data.downloadsRemaining} download(s) left · ${formatExpiry(data.expiresAt)}. Open Squiddy on Phone B → Cloud Import and enter this code + secret key.`;
  } catch (err) {
    $('lookup-result').textContent = err.message || 'Transfer code not found.';
  }
});

let lastKey = '';

async function loadVault(key) {
  $('vault-status').textContent = 'Loading encrypted transfers…';
  $('vault-list').replaceChildren();
  try {
    const res = await fetch('/api/cloud-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Unable to load transfers.');
    const items = data.transfers || [];
    $('vault-status').textContent = items.length ? `${items.length} active encrypted transfer(s) in cloud.` : 'No active cloud transfers for this license.';
    const nodes = items.map(item => {
      const row = document.createElement('div');
      row.className = 'transfer-item';
      const meta = document.createElement('div');
      meta.className = 'transfer-meta';
      const strong = document.createElement('strong');
      strong.textContent = `${item.code} · ${item.label}`;
      const small = document.createElement('small');
      small.textContent = `${item.modelSummary || 'Identity'} · ${formatBytes(item.totalBytes)} · ${item.status} · ${item.downloadsRemaining} dl left · ${formatExpiry(item.expiresAt)}`;
      meta.append(strong, small);

      const actions = document.createElement('div');
      actions.className = 'row';
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'quiet';
      copyBtn.textContent = 'Copy code';
      copyBtn.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(item.code); $('vault-status').textContent = `Copied ${item.code}`; }
        catch { prompt('Transfer code:', item.code); }
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-danger';
      delBtn.textContent = 'Burn now';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`Permanently delete ${item.code} (${item.label}) from Squiddy Cloud?`)) return;
        const dRes = await fetch('/api/cloud-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: lastKey, code: item.code }),
        });
        if (dRes.ok) await loadVault(lastKey);
      });
      actions.append(copyBtn, delBtn);
      row.append(meta, actions);
      return row;
    });
    $('vault-list').replaceChildren(...nodes);
  } catch (err) {
    $('vault-status').textContent = err.message || 'Unable to load transfers.';
  }
}

$('vault-form').addEventListener('submit', async event => {
  event.preventDefault();
  lastKey = $('vault-key').value.trim();
  if (!lastKey) return;
  await loadVault(lastKey);
});

const urlCode = new URLSearchParams(location.search).get('code');
if (urlCode) {
  $('code-input').value = urlCode.trim().toUpperCase();
  $('lookup-form').requestSubmit();
}
