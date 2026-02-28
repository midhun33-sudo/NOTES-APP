/**
 * Inkwell Notes — main.js
 * All frontend logic: API calls, rendering, editor, TOC, stats.
 * Source of truth: .md files on disk via Flask API.
 */

// ── State ─────────────────────────────────────────────────────────────────
let notes       = [];       // in-memory cache loaded from API
let activeId    = null;     // currently open note id
let mode        = 'edit';   // 'edit' | 'preview' | 'split'
let saveTimer   = null;
let searchQuery = '';

// ── DOM refs ──────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const notesList   = $('notes-list');
const mdEditor    = $('md-editor');
const previewPane = $('preview-pane');
const titleInput  = $('title-input');
const saveDot     = $('save-dot');
const tocEl       = $('toc');
const statsPanel  = $('stats-panel');
const emptyState  = $('empty-state');
const noteCount   = $('note-count');

// ── API ───────────────────────────────────────────────────────────────────
const API = {
  async list() {
    const r = await fetch('/api/notes');
    return r.json();
  },
  async save(id, content) {
    const r = await fetch(`/api/notes/${id}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ content })
    });
    return r.json();
  },
  async remove(id) {
    const r = await fetch(`/api/notes/${id}`, { method: 'DELETE' });
    return r.json();
  },
  async rename(oldId, newTitle) {
    const r = await fetch(`/api/notes/${oldId}/rename`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ title: newTitle })
    });
    return r.json();
  }
};

// ── Toast ─────────────────────────────────────────────────────────────────
function toast(msg, type = 'default') {
  const el = $('toast');
  el.textContent = msg;
  el.className = `show ${type}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.className = ''; }, 2500);
}

// ── Sidebar render ────────────────────────────────────────────────────────
function renderSidebar() {
  const q = searchQuery.toLowerCase();
  const visible = notes.filter(n =>
    n.title.toLowerCase().includes(q) ||
    n.content.toLowerCase().includes(q)
  );

  noteCount.textContent = notes.length;

  if (visible.length === 0) {
    notesList.innerHTML = `<p class="notes-empty">${q ? 'No matches found.' : 'No notes yet.'}</p>`;
    return;
  }

  notesList.innerHTML = visible.map(n => `
    <div class="note-card ${n.id === activeId ? 'active' : ''}"
         onclick="openNote('${n.id}')">
      <div class="note-card-bar"></div>
      <button class="note-card-del"
              onclick="confirmDelete(event,'${n.id}')"
              title="Delete note">✕</button>
      <div class="note-card-title">${esc(n.title || 'Untitled')}</div>
      <div class="note-card-date">${n.updated_human || ''}</div>
      <div class="note-card-preview">${esc(stripMd(n.content).slice(0, 70))}…</div>
    </div>
  `).join('');
}

function stripMd(s) {
  return s.replace(/[#*`_>\-\[\]()!]/g, '').replace(/\s+/g, ' ').trim();
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ── Open note ─────────────────────────────────────────────────────────────
function openNote(id) {
  activeId = id;
  const note = notes.find(n => n.id === id);
  if (!note) return;

  titleInput.value  = note.title;
  mdEditor.value    = note.content;

  emptyState.style.display = 'none';
  statsPanel.style.display = 'block';
  mdEditor.style.display   = 'block';

  setMode(mode);
  renderSidebar();
  updateTOC(note.content);
  updateStats(note.content);
}

// ── Create note ───────────────────────────────────────────────────────────
function showNewNoteModal() {
  const overlay = $('modal-overlay');
  const input   = $('modal-input');
  overlay.classList.add('show');
  input.value = '';
  setTimeout(() => input.focus(), 50);
}

function closeModal() {
  $('modal-overlay').classList.remove('show');
}

async function createNote() {
  const input = $('modal-input');
  const title = input.value.trim() || 'Untitled';
  closeModal();

  const id      = slugify(title);
  const content = `# ${title}\n\nStart writing here…\n`;

  const res = await API.save(id, content);
  if (res.error) { toast('Failed to create note', 'error'); return; }

  // Add to local cache and open
  const newNote = {
    id,
    title,
    content,
    updated: Date.now() / 1000,
    updated_human: new Date().toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  };
  notes.unshift(newNote);
  openNote(id);
  toast('Note created ✦', 'success');
}

// ── Delete note ───────────────────────────────────────────────────────────
function confirmDelete(e, id) {
  e.stopPropagation();
  if (!confirm('Delete this note from disk?')) return;
  deleteNote(id);
}

async function deleteNote(id) {
  const res = await API.remove(id);
  if (res.error) { toast('Delete failed', 'error'); return; }

  notes = notes.filter(n => n.id !== id);

  if (activeId === id) {
    activeId = null;
    titleInput.value          = '';
    mdEditor.value            = '';
    mdEditor.style.display    = 'none';
    previewPane.style.display = 'none';
    emptyState.style.display  = 'flex';
    statsPanel.style.display  = 'none';
    tocEl.innerHTML           = '<p class="toc-empty">Open a note to see its outline…</p>';
  }

  renderSidebar();
  toast('Note deleted');
}

// ── Save (auto, debounced) ────────────────────────────────────────────────
function scheduleSave() {
  saveDot.classList.add('active');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const note = notes.find(n => n.id === activeId);
    if (!note) return;
    const res = await API.save(note.id, note.content);
    if (res.error) {
      toast('Save failed', 'error');
    } else {
      // Update sidebar preview after save
      note.updated_human = new Date().toLocaleString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
      renderSidebar();
    }
    saveDot.classList.remove('active');
  }, 700);
}

// ── Editor input ──────────────────────────────────────────────────────────
function onEditorInput() {
  if (!activeId) return;
  const content = mdEditor.value;
  const note    = notes.find(n => n.id === activeId);
  if (!note) return;

  note.content = content;
  if (mode !== 'edit') refreshPreview(content);
  updateTOC(content);
  updateStats(content);
  scheduleSave();
}

// ── Title change ──────────────────────────────────────────────────────────
let titleTimer = null;
function onTitleInput() {
  if (!activeId) return;
  const note = notes.find(n => n.id === activeId);
  if (!note) return;
  note.title = titleInput.value;

  // Debounce the rename API call (it renames the file)
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => renameNote(note), 1000);
}

async function renameNote(note) {
  if (!note.title.trim()) return;
  saveDot.classList.add('active');
  const res = await API.rename(note.id, note.title);
  if (res.error) {
    toast('Rename failed', 'error');
  } else if (res.status === 'renamed') {
    // Update id in local cache
    note.id = res.new_id;
    activeId = res.new_id;
    renderSidebar();
    toast('Renamed ✦', 'success');
  }
  saveDot.classList.remove('active');
}

// ── Mode switching ────────────────────────────────────────────────────────
function setMode(m) {
  mode = m;
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
  $(`btn-${m}`).classList.add('active');

  if (!activeId) return;

  if (m === 'edit') {
    mdEditor.style.display    = 'block';
    mdEditor.style.flex       = '1';
    previewPane.style.display = 'none';
  } else if (m === 'preview') {
    mdEditor.style.display    = 'none';
    previewPane.style.display = 'block';
    previewPane.style.flex    = '1';
    refreshPreview(mdEditor.value);
  } else { // split
    mdEditor.style.display    = 'block';
    mdEditor.style.flex       = '1';
    previewPane.style.display = 'block';
    previewPane.style.flex    = '1';
    refreshPreview(mdEditor.value);
  }
}

function refreshPreview(md) {
  previewPane.innerHTML = marked.parse(md || '');
}

// Sync scroll in split mode
function onEditorScroll() {
  if (mode !== 'split') return;
  const ratio = mdEditor.scrollTop / (mdEditor.scrollHeight - mdEditor.clientHeight || 1);
  previewPane.scrollTop = ratio * (previewPane.scrollHeight - previewPane.clientHeight);
}

// ── TOC ───────────────────────────────────────────────────────────────────
function updateTOC(md) {
  const headings = [];
  md.split('\n').forEach(line => {
    const m = line.match(/^(#{1,3})\s+(.+)/);
    if (m) headings.push({ level: m[1].length, text: m[2].replace(/[*_`]/g, '') });
  });
  if (!headings.length) {
    tocEl.innerHTML = '<p class="toc-empty">No headings yet…</p>';
    return;
  }
  tocEl.innerHTML = headings.map(h =>
    `<div class="toc-item toc-h${h.level}" title="${esc(h.text)}">${esc(h.text)}</div>`
  ).join('');
}

// ── Stats ─────────────────────────────────────────────────────────────────
function updateStats(md) {
  const plain = md.replace(/[#*`_\[\]()>~\-!]/g, ' ');
  const words = plain.trim().split(/\s+/).filter(Boolean).length;
  $('st-words').textContent = words;
  $('st-lines').textContent = md.split('\n').length;
  $('st-chars').textContent = md.length;
  $('st-bar').style.width   = Math.min(100, (words / 1500) * 100) + '%';
}

// ── Search ────────────────────────────────────────────────────────────────
function onSearch(val) {
  searchQuery = val;
  renderSidebar();
}

// ── Helpers ───────────────────────────────────────────────────────────────
function slugify(text) {
  return text.toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    || 'untitled';
}

// ── Keyboard shortcuts ────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  // Ctrl/Cmd + N → new note
  if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
    e.preventDefault();
    showNewNoteModal();
  }
  // Escape → close modal
  if (e.key === 'Escape') closeModal();
  // Ctrl/Cmd + 1/2/3 → switch mode
  if ((e.ctrlKey || e.metaKey) && e.key === '1') { e.preventDefault(); setMode('edit'); }
  if ((e.ctrlKey || e.metaKey) && e.key === '2') { e.preventDefault(); setMode('preview'); }
  if ((e.ctrlKey || e.metaKey) && e.key === '3') { e.preventDefault(); setMode('split'); }
});

// Enter in modal = create
$('modal-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') createNote();
});

// ── Boot ──────────────────────────────────────────────────────────────────
async function boot() {
  try {
    notes = await API.list();
    renderSidebar();
    if (notes.length > 0) openNote(notes[0].id);
  } catch (err) {
    toast('Cannot connect to server', 'error');
    console.error('Boot error:', err);
  }
}

boot();
