// Shimmy Splat Scan: the shared page chrome. Adds the page links, the settings button (lower right) and its
// drawer, and the notes form, to every page that loads it. Plain DOM code, no build step.
(() => {
  'use strict';
  const M = window.MakeScan;
  const cfg = window.MakeScanConfig || {};
  const PAGES = [
    ['index.html', 'Load and check'],
    ['viewer.html', 'Viewer'],
    ['instructions.html', 'Instructions'],
  ];
  const here = location.pathname.split('/').pop() || 'index.html';
  const NOTES_KEY = 'makescan.notes.v1';
  const NOTES_TABLE = 'makescan_notes';   // prefixed with the app name (Supabase registry rule)
  const GEAR = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" ' +
    'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>' +
    '<circle cx="12" cy="12" r="3"/></svg>';

  // ---------- page links
  function buildNav() {
    const nav = document.createElement('nav');
    nav.className = 'site-nav';
    nav.setAttribute('aria-label', 'Pages');
    for (const [href, label] of PAGES) {
      const a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      if (href === here) a.setAttribute('aria-current', 'page');
      nav.appendChild(a);
    }
    document.body.prepend(nav);
  }

  // ---------- settings drawer
  const DRAWER = `
    <div class="drawer-head">
      <h2 id="settings-title">Settings</h2>
      <button type="button" id="settings-close">Close</button>
    </div>
    <fieldset class="setting">
      <legend>Units</legend>
      <label><input type="radio" name="units" value="imperial"> Feet and inches (US)</label>
      <label><input type="radio" name="units" value="metric"> Metres</label>
    </fieldset>
    <fieldset class="setting">
      <legend>Walk eye height</legend>
      <label>Eyes above the floor, in inches
        <input type="number" id="eye-in" min="36" max="90" step="1"></label>
      <p class="how" id="eye-text"></p>
    </fieldset>
    <section class="setting">
      <h3>Leave a note</h3>
      <p class="how">Notes help us improve the tool. Do not put room scans, names or client details in a note.</p>
      <label>Page <select id="note-page"></select></label>
      <label>Note <textarea id="note-text" rows="4" maxlength="1000"></textarea></label>
      <div class="row"><button type="button" id="note-send" class="primary">Save note</button></div>
      <p class="how" id="note-status" role="status"></p>
    </section>
    <p class="how">Settings and notes stay in this browser. A note is sent only when the notes table is set up
      (see config.js). Nothing else leaves this computer.</p>`;

  let drawer, gear;

  function buildDrawer() {
    gear = document.createElement('button');
    gear.type = 'button';
    gear.id = 'settings-button';
    gear.className = 'gear';
    gear.setAttribute('aria-label', 'Settings');
    gear.setAttribute('aria-controls', 'settings-drawer');
    gear.setAttribute('aria-expanded', 'false');
    gear.innerHTML = GEAR;
    document.body.appendChild(gear);

    drawer = document.createElement('aside');
    drawer.id = 'settings-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-labelledby', 'settings-title');
    drawer.hidden = true;
    drawer.innerHTML = DRAWER;
    document.body.appendChild(drawer);

    const sel = drawer.querySelector('#note-page');
    for (const [href, label] of PAGES) {
      const o = document.createElement('option');
      o.value = href;
      o.textContent = label;
      o.selected = href === here;
      sel.appendChild(o);
    }

    gear.addEventListener('click', () => (drawer.hidden ? openDrawer() : closeDrawer()));
    drawer.querySelector('#settings-close').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !drawer.hidden) closeDrawer(); });

    for (const radio of drawer.querySelectorAll('input[name="units"]')) {
      radio.addEventListener('change', () => { if (radio.checked) M.settings.set({ units: radio.value }); });
    }
    const eye = drawer.querySelector('#eye-in');
    eye.addEventListener('change', () => {
      const v = Number(eye.value);
      if (Number.isFinite(v)) M.settings.set({ eyeHeightIn: v });
      eye.value = String(M.settings.get().eyeHeightIn);
    });
    drawer.querySelector('#note-send').addEventListener('click', saveNote);
    M.settings.onChange(syncDrawer);
    syncDrawer(M.settings.get());
  }

  function syncDrawer(s) {
    if (!drawer) return;
    for (const radio of drawer.querySelectorAll('input[name="units"]')) radio.checked = radio.value === s.units;
    drawer.querySelector('#eye-in').value = String(s.eyeHeightIn);
    drawer.querySelector('#eye-text').textContent = `That is ${M.settings.length(M.settings.eyeHeightM())}.`;
  }

  function openDrawer() {
    drawer.hidden = false;
    gear.setAttribute('aria-expanded', 'true');
    drawer.querySelector('#settings-close').focus();
  }

  function closeDrawer() {
    drawer.hidden = true;
    gear.setAttribute('aria-expanded', 'false');
    gear.focus();
  }

  // ---------- notes (queued on this computer, sent when config.js has a notes table)
  const configured = !!(cfg.notesUrl && cfg.notesKey);

  function loadNotes() {
    try {
      return JSON.parse(localStorage.getItem(NOTES_KEY) || '[]');
    } catch (e) {
      return [];
    }
  }

  function saveNotes(list) {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(list));
    } catch (e) {
      // Storage blocked: the note is sent now or lost.
    }
  }

  async function sendOne(note) {
    const res = await fetch(`${cfg.notesUrl}/rest/v1/${NOTES_TABLE}`, {
      method: 'POST',
      headers: {
        apikey: cfg.notesKey,
        Authorization: `Bearer ${cfg.notesKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({ page: note.page, note: note.text, noted_at: note.at }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }

  // Sends every queued note. Stops at the first failure and keeps the rest on this computer.
  async function flush() {
    const list = loadNotes();
    let sent = 0;
    let failure = null;
    for (const note of list) {
      try {
        await sendOne(note);
        note.sent = true;
        sent++;
      } catch (e) {
        failure = e.message;
        break;
      }
    }
    const left = list.filter((n) => !n.sent);
    saveNotes(left);
    return { sent, left: left.length, failure };
  }

  function setNoteStatus(text, isError) {
    const el = drawer.querySelector('#note-status');
    el.textContent = text;
    el.style.color = isError ? 'var(--accent)' : '';
  }

  async function saveNote() {
    const text = drawer.querySelector('#note-text').value.trim();
    if (!text) {
      setNoteStatus('Write a note first.', true);
      return;
    }
    const page = drawer.querySelector('#note-page').value;
    const list = loadNotes();
    list.push({ page, text, at: new Date().toISOString(), sent: false });
    saveNotes(list);
    drawer.querySelector('#note-text').value = '';
    if (!configured) {
      setNoteStatus('Saved on this computer. It will be sent once the notes table is set up in config.js.', false);
      return;
    }
    const r = await flush();
    if (r.failure) setNoteStatus(`Could not send (${r.failure}). ${r.left} note(s) are kept here and will be sent later.`, true);
    else setNoteStatus(`Sent. ${r.sent} note(s) sent in total from this computer.`, false);
  }

  function init() {
    buildNav();
    buildDrawer();
    if (configured && loadNotes().some((n) => !n.sent)) flush();
  }

  M.chrome = { init, openDrawer, closeDrawer };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
