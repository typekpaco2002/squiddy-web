let current;
const date = seconds => Number.isFinite(seconds) && Math.abs(seconds) < 8640000000000 ? new Date(seconds * 1000).toISOString() : 'unavailable';
const actions = { inspect: 'Inspect container', repair_filter: 'Repair QA injection filter',
  close_apps: 'Close container apps', reconnect_proxy: 'Reconnect assigned proxy' };
export function clearRemoteSupport() {
  if (!current) return;
  const old = current; current = null;
  if (old.timer) clearInterval(old.timer);
  old.dialog.replaceChildren(); old.dialog.remove();
}
export function supportActivityText(data) {
  const session = data?.session;
  if (!session) return 'No support session. The customer must tap Start support in Squiddy.';
  const o = session.overview || {}, lines = [
    `Session: ${session.id}`, `State: ${session.status}`, `Expires: ${date(session.expiresAt)}`,
    `Squiddy: ${o.client?.packageVersion || 'unavailable'}`, `Device: ${o.hardwareModel || 'unavailable'} · iOS ${o.systemVersion || 'unavailable'}`,
    `Helper: ${o.helper || 'unknown'} · Active container: ${o.activeContainer || 'none'}`,
    '', 'Customer-reported diagnostic signals; successful checks are limited to their stated scope.',
  ];
  if(session.telegram)lines.push(`Telegram: linked · delivery ${session.telegram.delivery} · owner review ${session.telegram.needsReview?'requested':'not requested'}`);
  for (const job of (session.commands || []).slice(0, 20)) {
    lines.push('', `${actions[job.operation] || 'Unsupported action'} · Container ${job.container} · ${job.status}`);
    if (job.result) {
      lines.push(`Result: ${job.result.status} · ${job.result.stage} · code ${job.result.code}`);
      if (job.result.inspection) lines.push(JSON.stringify(job.result.inspection, null, 2));
    }
  }
  return lines.join('\n');
}
export function presentRemoteSupport(record, api, doc = document) {
  clearRemoteSupport();
  const dialog = doc.createElement('dialog'), heading = doc.createElement('h2'), detail = doc.createElement('p'),
    status = doc.createElement('p'), output = doc.createElement('pre'), container = doc.createElement('select'),
    operation = doc.createElement('select'), execute = doc.createElement('button'), refresh = doc.createElement('button'),
    stop = doc.createElement('button'), close = doc.createElement('button');
  dialog.className = 'diagnostic-dialog'; heading.textContent = `Squiddy support · ${record.note || record.maskedKey || 'License'}`;
  detail.className = 'muted'; detail.textContent = 'Only a customer-started 15-minute session accepts actions. No screen, account content, passwords or arbitrary commands are available. Technical activity expires from storage within one hour.';
  container.setAttribute('aria-label', 'Container'); operation.setAttribute('aria-label', 'Support action');
  for (const [value, label] of Object.entries(actions)) { const option = doc.createElement('option'); option.value = value; option.textContent = label; operation.append(option); }
  execute.type = refresh.type = stop.type = close.type = 'button'; execute.textContent = 'Run action'; refresh.textContent = 'Refresh'; stop.textContent = 'End session'; close.textContent = 'Close';
  execute.disabled = stop.disabled = true; output.tabIndex = 0;
  dialog.append(heading, detail, status, container, operation, execute, refresh, stop, output, close);
  doc.body.append(dialog);
  const view = { dialog, session: null, busy: false, pending: null, timer: null }; current = view;
  const visible = () => current === view;
  function controls() {
    const active = view.session?.status === 'active' && view.session.expiresAt * 1000 > Date.now();
    execute.disabled = view.busy || !active || !container.value;
    stop.disabled = view.busy || !active; refresh.disabled = view.busy;
    container.disabled = operation.disabled = view.busy || !active || !!view.pending;
    execute.textContent = view.pending ? 'Retry same request' : 'Run action';
  }
  function render(data) {
    view.session = data.session; output.textContent = supportActivityText(data);
    if (view.pending && (view.session?.commands || []).some(row => row.id === view.pending.commandID)) view.pending = null;
    if (view.pending && view.session?.id !== view.pending.sessionID) view.pending = null;
    const selected = container.value; container.replaceChildren();
    for (const row of view.session?.overview?.containers || []) {
      const option = doc.createElement('option'); option.value = row.id; option.textContent = `Container ${row.id}${row.ready ? '' : ' · not ready'}`; container.append(option);
    }
    if ((view.session?.overview?.containers || []).some(row => row.id === selected)) container.value = selected;
    status.textContent = view.session ? `Session ${view.session.status}. Last device contact: ${date(view.session.lastSeen)}` : 'Waiting for the customer to start support.';
    controls();
  }
  async function load() {
    if (!visible() || view.busy) return;
    view.busy = true; controls();
    try { const data = await api(`license-support?id=${encodeURIComponent(record.id)}`); if (visible()) render(data); }
    catch (error) { if (visible()) status.textContent = error.message || 'Support unavailable.'; }
    finally { if (visible()) { view.busy = false; controls(); } }
  }
  execute.addEventListener('click', async () => {
    if (!visible() || view.busy || execute.disabled) return;
    // Keep the same ID after an ambiguous network failure. A retry cannot
    // enqueue the same repair twice, even if the first response was lost.
    view.pending ||= { action: 'queue', id: record.id, sessionID: view.session.id,
      commandID: crypto.randomUUID(), operation: operation.value, container: container.value };
    view.busy = true; controls();
    try { const data = await api('license-support', view.pending); if (visible()) { view.pending = null; render(data); } }
    catch (error) { if (visible()) status.textContent = `${error.message || 'Request outcome unknown.'} Refresh or retry the same request.`; }
    finally { if (visible()) { view.busy = false; controls(); } }
  });
  stop.addEventListener('click', async () => {
    if (!visible() || view.busy || stop.disabled) return;
    const id = view.session.id; view.busy = true; controls();
    try { const data = await api('license-support', { action: 'stop', id: record.id, sessionID: id }); if (visible()) render(data); }
    catch (error) { if (visible()) status.textContent = error.message || 'End-session status unknown. Refresh to verify.'; }
    finally { if (visible()) { view.busy = false; controls(); } }
  });
  refresh.addEventListener('click', load); close.addEventListener('click', clearRemoteSupport);
  dialog.addEventListener('cancel', event => { event.preventDefault(); clearRemoteSupport(); });
  dialog.showModal(); close.focus(); load(); view.timer = setInterval(load, 5000);
  return dialog;
}
