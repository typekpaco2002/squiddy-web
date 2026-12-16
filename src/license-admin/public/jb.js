'use strict';

(function () {
  const $ = (id) => document.getElementById(id);

  const REPOS = {
    palerain: 'https://sctweaks.com/repo/',
    dopamine: 'https://sctweaks.com/repo-dopamine/',
  };

  let edition = 'palerain';
  try {
    const q = new URLSearchParams(window.location.search);
    const req = (q.get('edition') || q.get('jb') || '').toLowerCase();
    if (req === 'dopamine') edition = 'dopamine';
  } catch {}

  function detectIosBanner() {
    const ua = navigator.userAgent || '';
    const m = /iPhone OS (\d+)[_.](\d+)(?:[_.](\d+))?/i.exec(ua);
    const badge = $('jb-device-badge');
    if (!badge) return;
    if (m) {
      const ver = m[3] ? `${m[1]}.${m[2]}.${m[3]}` : `${m[1]}.${m[2]}`;
      badge.textContent = `Detected iPhone · iOS ${ver}`;
    } else if (/Macintosh|Windows/i.test(ua)) {
      badge.textContent = 'Open on your iPhone Safari for 1-Tap Sileo';
    }
  }

  function applyEdition(next) {
    edition = next === 'dopamine' ? 'dopamine' : 'palerain';
    const url = REPOS[edition];
    $('ed-palerain').classList.toggle('active', edition === 'palerain');
    $('ed-dopamine').classList.toggle('active', edition === 'dopamine');
    $('ed-palerain').setAttribute('aria-selected', String(edition === 'palerain'));
    $('ed-dopamine').setAttribute('aria-selected', String(edition === 'dopamine'));
    $('repo-url-display').textContent = url;
    $('btn-add-sileo').href = `sileo://source/${url}`;
    $('btn-add-zebra').href = `zbra://sources/add/${url}`;
  }

  $('ed-palerain')?.addEventListener('click', () => applyEdition('palerain'));
  $('ed-dopamine')?.addEventListener('click', () => applyEdition('dopamine'));

  $('btn-copy-repo')?.addEventListener('click', async () => {
    const url = REPOS[edition];
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {}
    const notice = $('jb-notice');
    if (notice) {
      notice.textContent = ok ? 'Repository URL copied ✓ — paste it in Sileo Sources.' : `Copy this URL: ${url}`;
      notice.hidden = false;
      setTimeout(() => { notice.hidden = true; }, 4500);
    }
  });

  detectIosBanner();
  applyEdition(edition);
})();
