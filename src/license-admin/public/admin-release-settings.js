const form = document.getElementById('release-settings-form');
const status = document.getElementById('release-settings-status');
const minimum = document.getElementById('release-minimum');
const message = document.getElementById('release-message');
let loading = false;
async function load() {
  if (loading || document.getElementById('dashboard').hidden) return;
  loading = true;
  try {
    const response = await fetch('/api/release-settings', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) throw new Error();
    const data = await response.json();
    minimum.value = data.minimumVersion || ''; message.value = data.minimumMessage || '';
    status.textContent = 'Empty minimum disables the stronger message. Updates remain optional.';
  } catch { status.textContent = 'Unable to load update recommendation. Try refreshing.'; }
  finally { loading = false; }
}
new MutationObserver(load).observe(document.getElementById('dashboard'), { attributes: true, attributeFilter: ['hidden'] });
form.addEventListener('submit', async event => {
  event.preventDefault(); const button = document.getElementById('release-settings-save'); button.disabled = true;
  try {
    const session = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' });
    const auth = await session.json(); if (!session.ok || !auth.authenticated || !auth.csrfToken) throw new Error('Sign in again to save this setting.');
    const response = await fetch('/api/release-settings', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': auth.csrfToken }, body: JSON.stringify({ minimumVersion: minimum.value.trim() || null, minimumMessage: message.value }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Unable to save recommendation.');
    status.textContent = 'Recommendation saved. Licensed users can continue using Squiddy.';
  } catch (error) { status.textContent = error.message || 'Unable to save recommendation.'; }
  finally { button.disabled = false; }
});
await load();
